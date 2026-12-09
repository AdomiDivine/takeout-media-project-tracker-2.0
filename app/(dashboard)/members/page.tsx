"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { formatDistanceToNow, parseISO } from "date-fns";
import { UserPlus } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import InviteMemberDialog from "@/components/members/InviteMemberDialog";
import { useUserStatuses, activeFirst } from "@/lib/hooks/useUserStatuses";
import { cn } from "@/lib/utils";
import { withoutScheduled } from "@/lib/task-scheduling";
import { fetchGenders, genderLabel, type Gender } from "@/lib/gender";
import type { User } from "@/types";
import { loadScope, canSeePerson, type Scope } from "@/lib/scope";
import { copyInviteLink, COPY_LINK_HINT } from "@/lib/copy-invite-link";

type Counts = { total: number; in_progress: number; overdue: number; completed: number };

export default function MembersPage() {
  const [members, setMembers] = useState<User[]>([]);
  const [taskCounts, setTaskCounts] = useState<Record<string, Counts>>({});
  const [loading, setLoading] = useState(true);
  const [viewerRole, setViewerRole] = useState("");
  const [inviteOpen, setInviteOpen] = useState(false);
  // "Invite sent to ..." note shown on the page for a few seconds after inviting
  const [inviteSentTo, setInviteSentTo] = useState("");
  useEffect(() => {
    if (!inviteSentTo) return;
    const t = setTimeout(() => setInviteSentTo(""), 6000);
    return () => clearTimeout(t);
  }, [inviteSentTo]);
  const [genders, setGenders] = useState<Record<string, Gender>>({});
  const [sbuNames, setSbuNames] = useState<Record<string, string>>({});
  const [scope, setScope] = useState<Scope | null>(null);
  const { statuses, refresh: refreshStatuses } = useUserStatuses();
  // Resend invite: who is being sent right now, and who was just sent one
  const [resending, setResending] = useState<string | null>(null);
  const [resent, setResent] = useState<Set<string>>(new Set());

  // Cancel invite: removes an unaccepted invite (e.g. a mistyped email)
  const [cancelling, setCancelling] = useState<string | null>(null);
  async function cancelInvite(e: React.MouseEvent, m: User) {
    e.preventDefault(); e.stopPropagation(); // the row is a link to their profile
    if (!window.confirm(`Cancel the invite to ${m.name} (${m.email})?

Their invite link will stop working and they'll be removed from the team list. You can invite them again afterwards.`)) return;
    setCancelling(m.id);
    const res = await fetch("/api/users/cancel-invite", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: m.id }),
    });
    setCancelling(null);
    if (res.ok) { setMembers(prev => prev.filter(x => x.id !== m.id)); return; }
    const data = await res.json().catch(() => ({}));
    window.alert(data.error ?? "Couldn't cancel the invite. Please try again.");
  }

  // Copy invite link: for when the email isn't arriving
  const [copying, setCopying] = useState<string | null>(null);
  const [copied, setCopied] = useState<Set<string>>(new Set());
  async function copyLink(e: React.MouseEvent, m: User) {
    e.preventDefault(); e.stopPropagation(); // the row is a link to their profile
    setCopying(m.id);
    const ok = await copyInviteLink(m);
    setCopying(null);
    if (ok) setCopied(prev => new Set(prev).add(m.id));
  }

  async function resendInvite(e: React.MouseEvent, m: User) {
    e.preventDefault(); e.stopPropagation(); // the row is a link to their profile
    setResending(m.id);
    const res = await fetch("/api/users/resend-invite", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: m.id }),
    });
    setResending(null);
    if (res.ok) { setResent(prev => new Set(prev).add(m.id)); return; }
    const data = await res.json().catch(() => ({}));
    window.alert(data.error ?? "Couldn't resend the invite. Please try again.");
  }

  const fetchData = useCallback(async () => {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    const [{ data: users }, { data: taskRows }, { data: me }, { data: sbuRows }, myScope] = await Promise.all([
      supabase.from("users").select("*").in("role", ["member"]).order("name"),
      supabase.from("tasks").select("id, created_by, status").is("deleted_at", null),
      user ? supabase.from("users").select("role").eq("id", user.id).single() : Promise.resolve({ data: null }),
      supabase.from("brands").select("id, name").order("name"),
      user ? loadScope(supabase, user.id) : Promise.resolve(null),
    ]);
    setSbuNames(Object.fromEntries((sbuRows ?? []).map(b => [b.id, b.name])));
    setScope(myScope);

    let tasks = taskRows;
    // Admins only see the people in the SBU(s) they manage
    if (users) setMembers((users as User[]).filter(u => !myScope || canSeePerson(myScope, u.id)));
    setGenders(await fetchGenders());
    setViewerRole(me?.role ?? "");

    if (tasks) {
      // Members' scheduled tasks stay private until their start date
      tasks = withoutScheduled(tasks);
      const counts: Record<string, Counts> = {};
      tasks.forEach(t => {
        if (!counts[t.created_by]) counts[t.created_by] = { total: 0, in_progress: 0, overdue: 0, completed: 0 };
        counts[t.created_by].total++;
        if (t.status === "in_progress") counts[t.created_by].in_progress++;
        if (t.status === "overdue")     counts[t.created_by].overdue++;
        if (t.status === "completed")   counts[t.created_by].completed++;
      });
      setTaskCounts(counts);
    }

    setLoading(false);
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-32 bg-muted rounded animate-pulse" />
        <div className="bg-card border border-border rounded-xl overflow-hidden">
          {[1,2,3,4,5].map(i => (
            <div key={i} className="h-14 border-b border-border/50 animate-pulse bg-muted/20" />
          ))}
        </div>
      </div>
    );
  }

  const isAdmin = ["super_admin", "admin"].includes(viewerRole);
  const sorted = activeFirst(members, statuses);
  const deactivatedCount = members.filter(m => statuses[m.id]?.deactivated).length;
  const cols = "grid-cols-[2fr_1fr_1fr_0.7fr_1fr_0.6fr_0.6fr_0.6fr_0.6fr]";
  const unplaced = members.filter(m => "brand_id" in m && !m.brand_id && !statuses[m.id]?.deactivated).length;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold">Members</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            {members.length - deactivatedCount} active team member{members.length - deactivatedCount !== 1 ? "s" : ""}
            {deactivatedCount > 0 && ` · ${deactivatedCount} deactivated`}
            {unplaced > 0 && <span className="text-status-overdue"> · {unplaced} not in an SBU yet</span>}
          </p>
        </div>
        {isAdmin && (
          <Button onClick={() => setInviteOpen(true)} size="sm" className="bg-brand hover:bg-brand/90 text-white gap-1.5">
            <UserPlus size={15} />
            Invite member
          </Button>
        )}
      </div>

      {inviteSentTo && (
        <div role="status" className="rounded-lg border border-green-500/30 bg-green-500/10 px-4 py-2.5 text-sm text-green-400">
          Invite sent to {inviteSentTo}.
        </div>
      )}

      <div className="bg-card border border-border rounded-xl overflow-x-auto">
        <div className="min-w-[960px]">
          {/* Table header */}
          <div className={cn("grid gap-4 px-5 py-3 border-b border-border bg-muted/30", cols)}>
            {["Member", "Job Title", "SBU", "Gender", "Last Active"].map(h => (
              <p key={h} className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">{h}</p>
            ))}
            {["Total", "Active", "Done", "Overdue"].map(h => (
              <p key={h} className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider text-center">{h}</p>
            ))}
          </div>

          {members.length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-10">No members found.</p>
          )}

          {sorted.map(m => {
            const c = taskCounts[m.id] ?? { total: 0, in_progress: 0, overdue: 0, completed: 0 };
            const status = statuses[m.id];
            const deactivated = !!status?.deactivated;
            return (
              <Link
                key={m.id}
                href={`/members/${m.id}`}
                className={cn(
                  "grid gap-4 px-5 py-3.5 border-b border-border/40 last:border-0 hover:bg-muted/10 transition-colors items-center",
                  cols,
                  deactivated && "opacity-50"
                )}
              >
                {/* Name + email + avatar */}
                <div className="flex items-center gap-3 min-w-0">
                  <div className={cn("w-8 h-8 rounded-full bg-brand/20 flex items-center justify-center flex-shrink-0 overflow-hidden", deactivated && "grayscale")}>
                    {m.avatar_url ? (
                      <img src={m.avatar_url} alt={m.name} className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-xs font-bold text-brand">{m.name[0]}</span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">
                      {m.name}
                      {deactivated && (
                        <span className="ml-2 text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground border border-border align-middle">
                          Deactivated
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground truncate">{m.email}</p>
                  </div>
                </div>

                {/* Job title */}
                <p className="text-sm text-muted-foreground truncate">{m.job_title || "—"}</p>

                {/* SBU */}
                <p className={cn("text-sm truncate", m.brand_id ? "text-muted-foreground" : "text-muted-foreground/50 italic")}>
                  {m.brand_id ? (sbuNames[m.brand_id] ?? "—") : "brand_id" in m ? "Not picked yet" : "—"}
                </p>

                {/* Gender */}
                <p className="text-sm text-muted-foreground">{genderLabel(genders[m.id])}</p>

                {/* Last active */}
                {status?.pending_invite && !deactivated ? (
                  <div className="min-w-0">
                    <p className="text-xs text-muted-foreground truncate">Invite not accepted</p>
                    <div className="flex flex-wrap items-center gap-x-2">
                      {resent.has(m.id) ? (
                        <p className="text-[11px] text-status-completed">New link sent</p>
                      ) : (
                        <button type="button" onClick={(e) => resendInvite(e, m)} disabled={resending === m.id || cancelling === m.id}
                          className="text-[11px] text-brand hover:underline disabled:opacity-60">
                          {resending === m.id ? "Sending…" : "Resend"}
                        </button>
                      )}
                      <button type="button" onClick={(e) => copyLink(e, m)} disabled={copying === m.id || cancelling === m.id}
                        title={COPY_LINK_HINT}
                        className={copied.has(m.id) ? "text-[11px] text-status-completed" : "text-[11px] text-brand hover:underline disabled:opacity-60"}>
                        {copying === m.id ? "Copying…" : copied.has(m.id) ? "Link copied" : "Copy link"}
                      </button>
                      <button type="button" onClick={(e) => cancelInvite(e, m)} disabled={resending === m.id || cancelling === m.id}
                        className="text-[11px] text-muted-foreground hover:text-status-overdue hover:underline disabled:opacity-60">
                        {cancelling === m.id ? "Cancelling…" : "Cancel"}
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground truncate"
                    title={status?.last_active ? new Date(status.last_active).toLocaleString("en-GB") : undefined}>
                    {!status ? "—"
                      : status.last_active ? formatDistanceToNow(parseISO(status.last_active), { addSuffix: true })
                      : "Not joined yet"}
                  </p>
                )}

                {/* Task counts */}
                <p className="text-sm font-semibold text-center">{c.total}</p>
                <p className="text-sm font-semibold text-center text-blue-400">{c.in_progress}</p>
                <p className="text-sm font-semibold text-center text-green-400">{c.completed}</p>
                <p className="text-sm font-semibold text-center text-red-400">{c.overdue}</p>
              </Link>
            );
          })}
        </div>
      </div>

      <InviteMemberDialog
        open={inviteOpen}
        canInviteAdmins={viewerRole === "super_admin"}
        sbuOptions={Object.entries(sbuNames)
          .filter(([id]) => !scope || scope.isSuperAdmin || scope.sbuIds.includes(id))
          .map(([id, name]) => ({ id, name }))}
        sbuOptional={viewerRole === "super_admin"}
        onClose={() => setInviteOpen(false)}
        onInvited={(email) => { setInviteOpen(false); setInviteSentTo(email); fetchData(); refreshStatuses(); }}
      />
    </div>
  );
}
