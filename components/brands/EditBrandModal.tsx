"use client";

import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import ImageUpload from "@/components/ui/image-upload";
import { createClient } from "@/lib/supabase/client";
import { LeaderPicker } from "@/components/brands/LeaderPicker";
import { fetchLeaderIds, saveLeaders } from "@/lib/sbu-leaders";
import type { Brand, User } from "@/types";

interface EditBrandModalProps {
  open: boolean;
  brand: Brand | null;
  onClose: () => void;
  onUpdated: (updated: Brand) => void;
  /** Only super admins choose who leads an SBU */
  canChangeManager?: boolean;
}

export default function EditBrandModal({ open, brand, onClose, onUpdated, canChangeManager = true }: EditBrandModalProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [leaderIds, setLeaderIds] = useState<string[]>([]);
  // People Ops / Finance style SBUs: tasks don't have to be under a project
  const [projectsOptional, setProjectsOptional] = useState(false);
  // Sensitive SBUs (Operations, Finance) can make their projects private
  const [privateProjects, setPrivateProjects] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState("");
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!brand || !open) return;
    setName(brand.name);
    setDescription(brand.description ?? "");
    setProjectsOptional(!!brand.projects_optional);
    setPrivateProjects(!!brand.private_projects);
    setAvatarUrl(brand.avatar_url ?? "");
    setError("");

    const sbuId = brand.id;
    async function fetchUsers() {
      const supabase = createClient();
      const [{ data }, leaders] = await Promise.all([
        supabase.from("users").select("*").order("name"),
        fetchLeaderIds(supabase, sbuId),
      ]);
      if (data) setUsers(data as User[]);
      setLeaderIds(leaders);
    }
    fetchUsers();
  }, [brand, open]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!brand) return;
    setError(""); setLoading(true);

    const supabase = createClient();
    const { data, error: updateError } = await supabase
      .from("brands")
      .update({
        name,
        description: description || null,
        avatar_url: avatarUrl || null,
        // Only send it once the database has the column (migration 033)
        ...("projects_optional" in brand ? { projects_optional: projectsOptional } : {}),
        // Only super admins decide which SBUs are sensitive (and only once migration 038 is run)
        ...(canChangeManager && "private_projects" in brand ? { private_projects: privateProjects } : {}),
      })
      .eq("id", brand.id)
      .select("*, brand_manager:users!brand_manager_id(id,name,email,role,avatar_url,created_at)")
      .single();

    if (updateError) { setLoading(false); setError(updateError.message); return; }

    if (canChangeManager) {
      const leaderError = await saveLeaders(supabase, brand.id, leaderIds);
      if (leaderError) { setLoading(false); setError(leaderError); return; }
    }
    setLoading(false);
    if (data) onUpdated(data as Brand);
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Edit SBU</DialogTitle>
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
            <Label htmlFor="edit-brand-name">SBU name *</Label>
            <Input
              id="edit-brand-name"
              value={name}
              onChange={e => setName(e.target.value)}
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="edit-brand-desc">Description <span className="text-muted-foreground">(optional)</span></Label>
            <Textarea
              id="edit-brand-desc"
              placeholder="What does this SBU do?"
              value={description}
              onChange={e => setDescription(e.target.value)}
              rows={3}
              className="resize-none"
            />
          </div>

          {canChangeManager && <div className="space-y-2">
            <Label htmlFor="edit-brand-leaders">SBU leaders</Label>
            <LeaderPicker id="edit-brand-leaders" users={users} value={leaderIds} onChange={setLeaderIds} />
          </div>}

          {brand && "projects_optional" in brand && (
            <label className="flex items-start gap-2.5 text-sm cursor-pointer">
              <input type="checkbox" className="mt-0.5 accent-brand" checked={projectsOptional}
                onChange={e => setProjectsOptional(e.target.checked)} />
              <span>
                Tasks don&apos;t need a project
                <span className="block text-xs text-muted-foreground">For teams like People Ops and Finance. People in this SBU can add tasks with or without a project.</span>
              </span>
            </label>
          )}

          {canChangeManager && brand && "private_projects" in brand && (
            <label className="flex items-start gap-2.5 text-sm cursor-pointer">
              <input type="checkbox" className="mt-0.5 accent-brand" checked={privateProjects}
                onChange={e => setPrivateProjects(e.target.checked)} />
              <span>
                Sensitive SBU
                <span className="block text-xs text-muted-foreground">Its projects can be made private: only this SBU&apos;s people, its leaders and super admins see them and their tasks.</span>
              </span>
            </label>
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
