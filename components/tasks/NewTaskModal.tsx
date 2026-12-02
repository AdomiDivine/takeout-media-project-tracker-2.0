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
  const [projects, setProjects] = useState<Project[]>([]);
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
        defaultProjectId ? { data: null } : supabase.from("projects").select("*").eq("status", "active").order("name"),
        user ? supabase.from("users").select("*").eq("id", user.id).single() : Promise.resolve({ data: null }),
      ]);
      // Admins can only add people from their own SBU(s); members and super admins anyone
      if (users) {
        const scope = profile?.role === "admin" && user ? await loadScope(supabase, user.id) : null;
        setAllUsers((users as User[]).filter(u => !scope || canSeePerson(scope, u.id)));
      }
      if (proj) setProjects(proj as Project[]);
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

  // Project keyword suggestions based on task name
  const suggestedProjects = useMemo(() => {
    if (name.length < 3 || projects.length === 0 || defaultProjectId) return [];
    const words = name.toLowerCase().split(/\s+/).filter(w => w.length > 2);
    if (words.length === 0) return [];
    return projects
      .filter(p => words.some(w => p.name.toLowerCase().includes(w)))
      .slice(0, 3);
  }, [name, projects, defaultProjectId]);

  function reset() {
    setName(""); setDescription(""); setProjectId(""); setStartDate(todayStr()); setDeadline(todayStr()); setPriority("medium");
    setBlocker(""); setAttachmentUrl(""); setAssignedMembers([]); setError("");
    setUserRole("");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!projectId && !projectOptional) { setError("Please select a project."); return; }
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
            {suggestedProjects.length > 0 && !projectId && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <span className="text-[11px] text-muted-foreground">Suggested:</span>
                {suggestedProjects.map(p => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setProjectId(p.id)}
                    className="text-[11px] px-2 py-0.5 rounded-full bg-brand/10 text-brand hover:bg-brand/20 transition-colors"
                  >
                    {p.name}
                  </button>
                ))}
              </div>
            )}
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
              <Select value={projectId} onValueChange={(v) => setProjectId(!v || v === "none" ? "" : v)}>
                <SelectTrigger id="project" className="w-full">
                  <SelectValue placeholder={projectOptional ? "No project" : "Select a project"}>
                    {projectId ? projects.find(p => p.id === projectId)?.name : undefined}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {projectOptional && <SelectItem value="none" label="No project">No project</SelectItem>}
                  {projects.map(p => (
                    <SelectItem key={p.id} value={p.id} label={p.name}>{p.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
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

            {allUsers.filter(u => !assignedMembers.some(m => m.id === u.id)).length > 0 && (
              <div className="flex gap-2">
                <Select
                  value=""
                  onValueChange={(v) => {
                    if (!v) return;
                    const user = allUsers.find(u => u.id === v);
                    if (user && !assignedMembers.some(m => m.id === v)) {
                      setAssignedMembers(prev => [...prev, user]);
                    }
                  }}
                >
                  <SelectTrigger className="flex-1 h-9">
                    <SelectValue placeholder="Select a member to add…" />
                  </SelectTrigger>
                  <SelectContent>
                    {allUsers.filter(u => !assignedMembers.some(m => m.id === u.id)).map(u => (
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
