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
import { saveLeaders } from "@/lib/sbu-leaders";
import { logActivity } from "@/lib/activity";
import type { User } from "@/types";

interface NewBrandModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}

export default function NewBrandModal({ open, onClose, onCreated }: NewBrandModalProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [leaderIds, setLeaderIds] = useState<string[]>([]);
  const [avatarUrl, setAvatarUrl] = useState("");
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [tempPath] = useState(() => `temp-brand-${Date.now()}`);

  useEffect(() => {
    if (!open) return;
    async function fetchUsers() {
      const supabase = createClient();
      const { data } = await supabase.from("users").select("*").order("name");
      if (data) setUsers(data as User[]);
    }
    fetchUsers();
  }, [open]);

  function reset() {
    setName(""); setDescription(""); setLeaderIds([]); setAvatarUrl(""); setError("");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(""); setLoading(true);

    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const { data: created, error: insertError } = await supabase.from("brands").insert({
      name,
      description: description || null,
      avatar_url: avatarUrl || null,
      created_by: user.id,
      brand_manager_id: leaderIds[0] ?? null,
    }).select("id").single();

    if (insertError) { setLoading(false); setError(insertError.message); return; }
    if (created && leaderIds.length > 0) {
      const leaderError = await saveLeaders(supabase, created.id, leaderIds);
      if (leaderError) { setLoading(false); setError("The SBU was created, but its leaders weren't saved: " + leaderError); return; }
    }
    setLoading(false);
    logActivity({ action: `Created SBU "${name}"` });
    reset(); onCreated();
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) { reset(); onClose(); } }}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>New SBU</DialogTitle>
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
            <Label htmlFor="brand-name">SBU name *</Label>
            <Input
              id="brand-name"
              placeholder="e.g. TM Foundation"
              value={name}
              onChange={e => setName(e.target.value)}
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="brand-desc">Description <span className="text-muted-foreground">(optional)</span></Label>
            <Textarea
              id="brand-desc"
              placeholder="What does this SBU do?"
              value={description}
              onChange={e => setDescription(e.target.value)}
              rows={3}
              className="resize-none"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="brand-leaders">SBU leaders <span className="text-muted-foreground">(optional)</span></Label>
            <LeaderPicker id="brand-leaders" users={users} value={leaderIds} onChange={setLeaderIds} />
          </div>

          {error && <p className="text-sm text-status-overdue">{error}</p>}

          <div className="flex gap-2 pt-1">
            <Button type="button" variant="outline" className="flex-1" onClick={() => { reset(); onClose(); }}>Cancel</Button>
            <Button type="submit" className="flex-1 bg-brand hover:bg-brand/90 text-white" disabled={loading}>
              {loading ? "Creating…" : "Create SBU"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
