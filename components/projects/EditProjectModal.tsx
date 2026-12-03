"use client";

import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import ImageUpload from "@/components/ui/image-upload";
import { createClient } from "@/lib/supabase/client";
import type { Brand, Project, ProjectStatus, User } from "@/types";
import { PrivacyChoice } from "@/components/projects/PrivacyChoice";
import { ProjectManagerPicker } from "@/components/projects/ProjectManagerPicker";
import { loadScope, type Scope } from "@/lib/scope";

const PROJECT_STATUSES = [
  { value: "active",    label: "Active" },
  { value: "on_hold",   label: "On Hold" },
  { value: "completed", label: "Completed" },
];

interface EditProjectModalProps {
  open: boolean;
  project: Project | null;
  onClose: () => void;
  onUpdated: (updated: Project) => void;
}

export default function EditProjectModal({ open, project, onClose, onUpdated }: EditProjectModalProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [teamLeadId, setTeamLeadId] = useState("");
  const [brandId, setBrandId] = useState("");
  const [status, setStatus] = useState<ProjectStatus>("active");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);
  const [members, setMembers] = useState<User[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [scope, setScope] = useState<Scope | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!project || !open) return;
    setName(project.name);
    setDescription(project.description ?? "");
    setTeamLeadId(project.team_lead_id ?? "");
    setBrandId(project.brand_id ?? "");
    setStatus(project.status ?? "active");
    setAvatarUrl(project.avatar_url ?? "");
    setIsPrivate(!!project.is_private);
    setError("");

    async function fetchData() {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      const [{ data: membersData }, { data: brandsData }, myScope] = await Promise.all([
        supabase.from("users").select("*").order("name"),
        supabase.from("brands").select("*").order("name"),
        user ? loadScope(supabase, user.id) : Promise.resolve(null),
      ]);
      if (membersData) setMembers(membersData as User[]);
      if (brandsData) setBrands(brandsData as Brand[]);
      setScope(myScope);
    }
    fetchData();
  }, [project, open]);

  // Only projects under a sensitive SBU (Operations, Finance) can be private
  const sbu = brands.find(b => b.id === brandId);
  const canBePrivate = !!sbu?.private_projects;
  // Super admins and the SBU's leaders change the SBU, privacy and manager; project managers edit the rest
  const isAdminFor = !!scope && !!project && (scope.isSuperAdmin
    || (scope.role === "admin" && !!project.brand_id && scope.sbuIds.includes(project.brand_id)));
  const privateSbuId = canBePrivate && isPrivate ? brandId : null;
  const managerId = members.some(u => u.id === teamLeadId && u.role === "member" && (!privateSbuId || u.brand_id === privateSbuId))
    ? teamLeadId : "";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!project) return;
    setError(""); setLoading(true);

    const supabase = createClient();
    const { data, error: updateError } = await supabase
      .from("projects")
      .update({
        name,
        description: description || null,
        avatar_url: avatarUrl || null,
        status,
        ...(isAdminFor ? {
          team_lead_id: managerId || null,
          brand_id: brandId || null,
          // Moving it out of a sensitive SBU makes it public again
          ...(project && "is_private" in project ? { is_private: canBePrivate && isPrivate } : {}),
        } : {}),
      })
      .eq("id", project.id)
      .select("*, team_lead:users!team_lead_id(name)")
      .single();

    setLoading(false);
    if (updateError) { setError(updateError.message); return; }
    if (data) onUpdated(data as Project);
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Edit Project</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4 mt-2">
          <div className="flex justify-center">
            <ImageUpload
              currentUrl={avatarUrl || null}
              bucket="project-avatars"
              shape="square"
              size="md"
              onUploaded={setAvatarUrl}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="edit-proj-name">Project name *</Label>
            <Input
              id="edit-proj-name"
              value={name}
              onChange={e => setName(e.target.value)}
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="edit-proj-desc">Description <span className="text-muted-foreground">(optional)</span></Label>
            <Textarea
              id="edit-proj-desc"
              placeholder="What is this project about?"
              value={description}
              onChange={e => setDescription(e.target.value)}
              rows={3}
              className="resize-none"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="edit-proj-brand">SBU <span className="text-muted-foreground">(optional)</span></Label>
            <Select value={brandId || "none"} onValueChange={(v) => setBrandId(!v || v === "none" ? "" : v)} disabled={!isAdminFor}>
              <SelectTrigger id="edit-proj-brand" className="w-full" disabled={!isAdminFor}>
                <SelectValue placeholder="No SBU">
                  {brandId ? brands.find(b => b.id === brandId)?.name : "No SBU"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">— No SBU —</SelectItem>
                {brands.map(b => (
                  <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {canBePrivate && sbu && isAdminFor && (
            <div className="space-y-2">
              <Label>Who can see it</Label>
              <PrivacyChoice value={isPrivate} onChange={setIsPrivate} sbuName={sbu.name} />
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="edit-proj-status">Status</Label>
            <Select value={status} onValueChange={(v) => v && setStatus(v as ProjectStatus)}>
              <SelectTrigger id="edit-proj-status" className="w-full">
                <SelectValue>{PROJECT_STATUSES.find(s => s.value === status)?.label}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {PROJECT_STATUSES.map(s => (
                  <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {isAdminFor && (
            <ProjectManagerPicker id="edit-team-lead" users={members} value={managerId} onChange={setTeamLeadId} privateSbuId={privateSbuId} />
          )}

          {error && <p className="text-sm text-status-overdue">{error}</p>}

          <div className="flex gap-2 pt-1">
            <Button type="button" variant="outline" className="flex-1" onClick={onClose}>Cancel</Button>
            <Button type="submit" className="flex-1 bg-brand hover:bg-brand/90 text-white" disabled={loading}>
              {loading ? "Saving…" : "Save changes"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
