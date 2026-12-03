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
import { logActivity } from "@/lib/activity";
import type { Brand, User } from "@/types";
import { PrivacyChoice } from "@/components/projects/PrivacyChoice";
import { ProjectManagerPicker } from "@/components/projects/ProjectManagerPicker";
import { loadScope, type Scope } from "@/lib/scope";

interface NewProjectModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
  defaultBrandId?: string;
}

export default function NewProjectModal({ open, onClose, onCreated, defaultBrandId }: NewProjectModalProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [teamLeadId, setTeamLeadId] = useState("");
  const [brandId, setBrandId] = useState(defaultBrandId ?? "");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);
  const [members, setMembers] = useState<User[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [scope, setScope] = useState<Scope | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");


  useEffect(() => {
    if (!open) return;
    setBrandId(defaultBrandId ?? "");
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
  }, [open, defaultBrandId]);

  function reset() {
    setName(""); setDescription(""); setTeamLeadId("");
    setBrandId(defaultBrandId ?? ""); setAvatarUrl(""); setError(""); setIsPrivate(false);
  }

  // Only projects under a sensitive SBU (Operations, Finance) can be private
  const sbu = brands.find(b => b.id === brandId);
  const canBePrivate = !!sbu?.private_projects;
  // Only super admins, and the SBU's leaders for its projects, pick a project manager
  const canPickManager = !!scope && (scope.isSuperAdmin || (scope.role === "admin" && !!brandId && scope.sbuIds.includes(brandId)));
  const privateSbuId = canBePrivate && isPrivate ? brandId : null;
  // Drop a choice that no longer fits (e.g. the project was made private)
  const managerId = canPickManager && members.some(u => u.id === teamLeadId && u.role === "member" && (!privateSbuId || u.brand_id === privateSbuId))
    ? teamLeadId : "";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(""); setLoading(true);

    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const { error: insertError } = await supabase.from("projects").insert({
      name,
      description: description || null,
      created_by: user.id,
      team_lead_id: managerId || null,
      avatar_url: avatarUrl || null,
      brand_id: brandId || null,
      ...(canBePrivate && isPrivate ? { is_private: true } : {}),
    });

    setLoading(false);
    if (insertError) { setError(insertError.message); return; }
    logActivity({ action: `Created project "${name}"` });
    reset(); onCreated();
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) { reset(); onClose(); } }}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>New Project</DialogTitle>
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
            <Label htmlFor="proj-name">Project name *</Label>
            <Input
              id="proj-name"
              placeholder="e.g. Jaiz Bank Campaign"
              value={name}
              onChange={e => setName(e.target.value)}
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="proj-desc">Description <span className="text-muted-foreground">(optional)</span></Label>
            <Textarea
              id="proj-desc"
              placeholder="What is this project about?"
              value={description}
              onChange={e => setDescription(e.target.value)}
              rows={3}
              className="resize-none"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="proj-brand">SBU <span className="text-muted-foreground">(optional)</span></Label>
          
              <Select value={brandId || "none"} onValueChange={(v) => v && setBrandId(v === "none" ? "" : v)}>
              <SelectTrigger id="proj-brand" className="w-full">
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

          {canBePrivate && sbu && (
            <div className="space-y-2">
              <Label>Who can see it</Label>
              <PrivacyChoice value={isPrivate} onChange={setIsPrivate} sbuName={sbu.name} />
            </div>
          )}

          {canPickManager && (
            <ProjectManagerPicker id="team-lead" users={members} value={managerId} onChange={setTeamLeadId} privateSbuId={privateSbuId} />
          )}

          {error && <p className="text-sm text-status-overdue">{error}</p>}

          <div className="flex gap-2 pt-1">
            <Button type="button" variant="outline" className="flex-1" onClick={() => { reset(); onClose(); }}>Cancel</Button>
            <Button type="submit" className="flex-1 bg-brand hover:bg-brand/90 text-white" disabled={loading}>
              {loading ? "Creating…" : "Create project"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
