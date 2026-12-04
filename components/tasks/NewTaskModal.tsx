"use client";

import { useState, useEffect, useMemo } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { X } from "lucide-react";
import { format } from "date-fns";
import { createClient } from "@/lib/supabase/client";
import { logActivity } from "@/lib/activity";
import type { Project, TaskPriority, TaskStatus, User } from "@/types";
import { initialStatusFor, SCHEDULED } from "@/lib/task-scheduling";
import { loadScope, canSeePerson } from "@/lib/scope";
import { ProjectSearch } from "@/components/projects/ProjectSearch";
import { suggestProjects } from "@/lib/project-suggest";

const todayStr = () => format(new Date(), "yyyy-MM-dd");

interface NewTaskModalProps {
  open: boolean;
  defaultStatus?: TaskStatus;
  defaultProjectId?: string;
  onClose: () => void;
  onCreated: () => void;
}

export default function NewTaskModal({ open, defaultStatus = "pending", defaultProjectId, onClose, onCreated }: NewTaskModalProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [projectId, setProjectId] = useState("");
  const [startDate, setStartDate] = useState(todayStr());
  const [deadline, setDeadline] = useState(todayStr());
  const [priority, setPriority] = useState<TaskPriority>("medium");
  const [blocker, setBlocker] = useState("");
  const [attachmentUrl, setAttachmentUrl] = useState("");
  const [projects, setProjects] = useState<(Project & { brand?: { name: string } | null })[]>([]);
  const [triedSubmit, setTriedSubmit] = useState(false);
  // Projects this person filed tasks under most recently (newest first)
  const [recentProjectIds, setRecentProjectIds] = useState<string[]>([]);
  const [allUsers, setAllUsers] = useState<User[]>([]);
  const [assignedMembers, setAssignedMembers] = useState<User[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [userRole, setUserRole] = useState("");
  // People Ops / Finance (SBUs with "tasks don't need a project") and super admins can skip the project
  const [projectOptional, setProjectOptional] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (defaultProjectId) setProjectId(defaultProjectId);
    async function fetchData() {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      const [{ data: users }, { data: proj }, { data: profile }] = await Promise.all([
        supabase.from("users").select("*").order("name"),
        // Every active project, whichever SBU it's under: people often work on other SBUs' projects
        defaultProjectId
          ? supabase.from("projects").select("*, brand:brands(name)").eq("id", defaultProjectId)
          : supabase.from("projects").select("*, brand:brands(name)").eq("status", "active").order("name"),
        user ? supabase.from("users").select("*").eq("id", user.id).single() : Promise.resolve({ data: null }),
      ]);
      // Only members can be put on a task (super admins: anyone).
      // Admins only see the members of their own SBU(s).
      if (users) {
        const scope = profile?.role === "admin" && user ? await loadScope(supabase, user.id) : null;
        setAllUsers((users as User[]).filter(u =>
          (profile?.role === "super_admin" || u.role === "member") && (!scope || canSeePerson(scope, u.id))));
      }
      if (proj) setProjects(proj as Project[]);
      if (user && !defaultProjectId) {
        const { data: mine } = await supabase.from("tasks").select("project_id")
          .eq("created_by", user.id).not("project_id", "is", null)
          .order("created_at", { ascending: false }).limit(60);
        setRecentProjectIds([...new Set((mine ?? []).map(t => t.project_id as string))]);
      }
      if (profile) {
        setUserRole(profile.role);
        let optional = profile.role === "super_admin";
        if (!optional && profile.brand_id) {
          const { data: sbu } = await supabase.from("brands").select("*").eq("id", profile.brand_id).maybeSingle();
          optional = !!sbu?.projects_optional;
        }
        setProjectOptional(optional);
      }
    }
    fetchData();
  }, [open, defaultProjectId]);

  // A private project's tasks can only include people from its SBU
  const selectedProject = projects.find(p => p.id === (defaultProjectId ?? projectId));
  const allowedOn = (proj: typeof selectedProject) => (u: User) =>
    !proj?.is_private || u.brand_id === proj.brand_id;
  const assignable = allUsers.filter(allowedOn(selectedProject));

  // Suggestions under the Project box: projects whose name matches the task name, then recent ones
  const matchedProjects = useMemo(() => suggestProjects(name, projects, 3), [name, projects]);
  const recentProjects = useMemo(() => recentProjectIds
    .map(id => projects.find(p => p.id === id))
    .filter((p): p is (typeof projects)[number] => !!p && !matchedProjects.some(m => m.id === p.id))
    .slice(0, 4), [recentProjectIds, projects, matchedProjects]);

  function chooseProject(id: string) {
    setProjectId(id);
    const proj = projects.find(p => p.id === id);
    setAssignedMembers(prev => prev.filter(allowedOn(proj)));
  }

  function reset() {
    setName(""); setDescription(""); setProjectId(""); setStartDate(todayStr()); setDeadline(todayStr()); setPriority("medium");
    setBlocker(""); setAttachmentUrl(""); setAssignedMembers([]); setError(""); setTriedSubmit(false);
    setRecentProjectIds([]);
    setUserRole("");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setTriedSubmit(true);
    if (!projectId && !projectOptional) { setError("Please choose a project: type its name and pick it from the list."); return; }
    setError(""); setLoading(true);

    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    // A future start date makes it "Scheduled": private until the start date arrives
    const status = defaultStatus === "pending" ? initialStatusFor(startDate, "pending") : defaultStatus;
    const row = {
      name,
      description: description || null,
      project_id: projectId || null, // empty only for People Ops / Finance / super admins
      start_date: startDate,
      deadline,
      priority,
      blocker: blocker || null,
      attachment_url: attachmentUrl || null,
      status,
      created_by: user.id,
    };
    let { data: newTask, error: insertError } = await supabase.from("tasks").insert(row).select("id").single();
    if (insertError && status === SCHEDULED) {
      // Database not updated for scheduled tasks yet (migration 029) — save as Pending instead
      ({ data: newTask, error: insertError } = await supabase.from("tasks").insert({ ...row, status: "pending" }).select("id").single());
    }

    setLoading(false);
    if (insertError) { setError(insertError.message); return; }

    // Assign selected members via service-role API (bypasses RLS)
    if (assignedMembers.length > 0 && newTask) {
      const taskId = (newTask as any).id;
      const assignRes = await fetch("/api/tasks/assign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ taskId, userIds: assignedMembers.map(m => m.id) }),
      });
      if (!assignRes.ok) {
        // Task was created but assignment failed — don't email people about a task they can't see
        const data = await assignRes.json().catch(() => ({}));
        window.alert(`The task was created, but assigning members failed: ${data.error ?? "unknown error"}.\nOpen the task and assign them again.`);
        reset();
        onCreated();
        return;
      }
      assignedMembers.forEach(m => {
        fetch("/api/email/task-assigned", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ taskId, assignedUserId: m.id, assignedById: user.id }),
        }).catch(() => {});
      });
    }

    if (status !== SCHEDULED) logActivity({ action: `Created task "${name}"`, projectId: projectId || undefined });
    reset();
    onCreated();
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) { reset(); onClose(); } }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New Task</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4 mt-2">
          <div className="space-y-2">
            <Label htmlFor="task-name">Task name *</Label>
            <Input id="task-name" placeholder="What needs to be done?" value={name} onChange={e => setName(e.target.value)} required />
          </div>

          <div className="space-y-2">
            <Label htmlFor="task-desc">Description *</Label>
            <Textarea
              id="task-desc"
              placeholder="Describe the task in detail — what needs to happen, any context, expected outcome…"
              value={description}
              onChange={e => setDescription(e.target.value)}
              rows={3}
              className="resize-none"
              required
            />
          </div>

          {!defaultProjectId && (
            <div className="space-y-2">
              <Label htmlFor="project">
                Project {projectOptional ? <span className="text-muted-foreground font-normal">(optional)</span> : "*"}
              </Label>
              <ProjectSearch id="project" projects={projects} value={projectId} onChange={chooseProject}
                optional={projectOptional} invalid={triedSubmit && !projectId && !projectOptional} />
              {!projectId && (
                <div className="space-y-1.5 pt-0.5">
                  {[
                    { label: "Matches your task:", items: matchedProjects },
                    { label: "Recent:", items: recentProjects },
                  ].filter(row => row.items.length > 0).map(row => (
                    <div key={row.label} className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-muted-foreground">{row.label}</span>
                      {row.items.map(p => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => chooseProject(p.id)}
                          className="text-[11px] px-2 py-0.5 rounded-full bg-brand/10 text-brand hover:bg-brand/20 transition-colors"
                        >
                          {p.name}
                        </button>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="start-date">Start date *</Label>
              <Input id="start-date" type="date" value={startDate} onChange={e => setStartDate(e.target.value)} required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="deadline">Due date *</Label>
              <Input id="deadline" type="date" value={deadline} min={startDate} onChange={e => setDeadline(e.target.value)} required />
            </div>
          </div>

          <div className="space-y-2">
              <Label htmlFor="priority">Priority *</Label>
              <Select value={priority} onValueChange={(v) => setPriority((v ?? "medium") as TaskPriority)}>
                <SelectTrigger id="priority">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="high">High</SelectItem>
                  <SelectItem value="medium">Medium</SelectItem>
                  <SelectItem value="low">Low</SelectItem>
                </SelectContent>
              </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="blocker">Blocker <span className="text-muted-foreground">(optional)</span></Label>
            <Input id="blocker" placeholder="Any blockers preventing progress?" value={blocker} onChange={e => setBlocker(e.target.value)} />
          </div>

          <div className="space-y-2">
            <Label htmlFor="attachment">Attachment link <span className="text-muted-foreground">(optional)</span></Label>
            <Input id="attachment" type="url" placeholder="Google Drive, Figma, Docs link…" value={attachmentUrl} onChange={e => setAttachmentUrl(e.target.value)} />
          </div>

          {/* Member assignment — available to all roles once role has loaded */}
          {userRole !== "" && <div className="space-y-3 pt-2 border-t border-border">
            <Label>Assign members <span className="text-muted-foreground">(optional)</span></Label>

            {assignedMembers.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {assignedMembers.map(member => (
                  <div key={member.id} className="flex items-center gap-1.5 bg-muted rounded-full px-3 py-1 text-sm">
                    <span>{member.name}</span>
                    <button
                      type="button"
                      onClick={() => setAssignedMembers(prev => prev.filter(m => m.id !== member.id))}
                      className="text-muted-foreground hover:text-foreground transition-colors"
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {assignable.filter(u => !assignedMembers.some(m => m.id === u.id)).length > 0 && (
              <div className="flex gap-2">
                <Select
                  value=""
                  onValueChange={(v) => {
                    if (!v) return;
                    const user = assignable.find(u => u.id === v);
                    if (user && !assignedMembers.some(m => m.id === v)) {
                      setAssignedMembers(prev => [...prev, user]);
                    }
                  }}
                >
                  <SelectTrigger className="flex-1 h-9">
                    <SelectValue placeholder="Select a member to add…" />
                  </SelectTrigger>
                  <SelectContent>
                    {assignable.filter(u => !assignedMembers.some(m => m.id === u.id)).map(u => (
                      <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>}

          {error && <p className="text-sm text-status-overdue">{error}</p>}

          <div className="flex gap-2 pt-1">
            <Button type="button" variant="outline" className="flex-1" onClick={() => { reset(); onClose(); }}>Cancel</Button>
            <Button type="submit" className="flex-1 bg-brand hover:bg-brand/90 text-white" disabled={loading}>
              {loading ? "Creating…" : "Create task"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
