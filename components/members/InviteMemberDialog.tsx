"use client";

import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

interface InviteMemberDialogProps {
  open: boolean;
  canInviteAdmins: boolean;
  /** SBUs they can be invited into (admins: the ones they manage; super admins: all) */
  sbuOptions?: { id: string; name: string }[];
  /** Pre-selected SBU (e.g. when inviting from an SBU's page) */
  defaultSbuId?: string;
  /** Don't let the SBU be changed (inviting from an SBU's page) */
  lockSbu?: boolean;
  /** Super admins may leave the SBU empty: the person picks it when they join */
  sbuOptional?: boolean;
  onClose: () => void;
  // Called after a successful invite; the dialog has already cleared itself
  onInvited: (email: string) => void;
}

export default function InviteMemberDialog({
  open, canInviteAdmins, sbuOptions = [], defaultSbuId = "", lockSbu = false, sbuOptional = false, onClose, onInvited,
}: InviteMemberDialogProps) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"member" | "admin">("member");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  // Second step: show the email back so a typo is caught before anything is sent
  const [confirming, setConfirming] = useState(false);
  // Only one choice? Use it.
  const initialSbu = defaultSbuId || (sbuOptions.length === 1 ? sbuOptions[0].id : "");
  // null until they choose (then "" means "let them pick when they join")
  const [pickedSbu, setSbuId] = useState<string | null>(null);
  const sbuId = pickedSbu ?? initialSbu;
  const sbuName = sbuOptions.find(s => s.id === sbuId)?.name;
  const showSbu = role === "member" && sbuOptions.length > 0;

  function reset() {
    setName(""); setEmail(""); setRole("member"); setError(""); setConfirming(false); setSbuId(null);
  }

  function handleReview(e: React.FormEvent) {
    e.preventDefault();
    if (showSbu && !sbuId && !sbuOptional) { setError("Choose which SBU they're joining."); return; }
    setError("");
    setConfirming(true);
  }

  async function handleSend() {
    setSending(true); setError("");
    const res = await fetch("/api/users/invite", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, email, role, sbuId: role === "member" && sbuId ? sbuId : undefined }),
    });
    setSending(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? "Failed to send invite");
      return;
    }
    const sentTo = email.trim();
    reset();
    onInvited(sentTo);
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && !sending) { reset(); onClose(); } }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{confirming ? "Is this email right?" : "Invite a team member"}</DialogTitle>
          <DialogDescription>
            {confirming
              ? "Check it letter by letter. A typo means the invite never arrives."
              : "They'll get an email with a link to set their password and join TM Workroom."}
          </DialogDescription>
        </DialogHeader>

        {confirming ? (
          <div className="space-y-4">
            <div className="rounded-lg border border-border bg-muted/40 px-4 py-3 space-y-1">
              <p className="text-xs text-muted-foreground">
                Sending an invite to {name.trim()}{canInviteAdmins ? ` as ${role === "admin" ? "an admin" : "a member"}` : ""}
                {showSbu && sbuName ? ` in ${sbuName}` : ""} at
              </p>
              <p className="text-lg font-semibold break-all">{email.trim()}</p>
            </div>

            {error && <p className="text-sm text-status-overdue">{error}</p>}

            <div className="flex gap-2 pt-1">
              <Button type="button" variant="outline" className="flex-1" disabled={sending}
                onClick={() => { setConfirming(false); setError(""); }}>
                No, edit it
              </Button>
              <Button type="button" className="flex-1 bg-brand hover:bg-brand/90 text-white" disabled={sending}
                onClick={handleSend}>
                {sending ? "Sending…" : "Yes, send invite"}
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleReview} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="invite-name">Name</Label>
              <Input id="invite-name" value={name} onChange={e => setName(e.target.value)} placeholder="Their full name" required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="invite-email">Email</Label>
              <Input id="invite-email" type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="name@takeoutmedia.com" required />
            </div>
            {showSbu && (
              <div className="space-y-2">
                <Label>SBU</Label>
                {lockSbu || sbuOptions.length === 1 ? (
                  <p className="text-sm rounded-md border border-input bg-muted/40 px-3 py-2">{sbuName ?? "—"}</p>
                ) : (
                  <Select value={sbuId || "none"} onValueChange={(v) => setSbuId(!v || v === "none" ? "" : v)}>
                    <SelectTrigger>
                      <SelectValue>{sbuName ?? (sbuOptional ? "Let them pick when they join" : "Choose an SBU")}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {sbuOptional && <SelectItem value="none" label="Let them pick when they join">Let them pick when they join</SelectItem>}
                      {sbuOptions.map(s => <SelectItem key={s.id} value={s.id} label={s.name}>{s.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                )}
              </div>
            )}
            {canInviteAdmins && (
              <div className="space-y-2">
                <Label>Role</Label>
                <Select value={role} onValueChange={(v) => v && setRole(v as "member" | "admin")}>
                  <SelectTrigger><SelectValue>{role === "admin" ? "Admin" : "Member"}</SelectValue></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="member" label="Member">Member</SelectItem>
                    <SelectItem value="admin" label="Admin">Admin</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}

            {error && <p className="text-sm text-status-overdue">{error}</p>}

            <div className="flex gap-2 pt-1">
              <Button type="button" variant="outline" className="flex-1"
                onClick={() => { reset(); onClose(); }}>
                Cancel
              </Button>
              <Button type="submit" className="flex-1 bg-brand hover:bg-brand/90 text-white">
                Next
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
