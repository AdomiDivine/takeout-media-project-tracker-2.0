"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, FolderOpen, Archive, Pencil, RotateCcw, Trash2, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { useTasks } from "@/lib/hooks/useTasks";
import ProjectKanban from "@/components/projects/ProjectKanban";
import EditProjectModal from "@/components/projects/EditProjectModal";
import { format } from "date-fns";
import type { Project, User } from "@/types";
import { loadScope, canManageProject, type Scope } from "@/lib/scope";
import { PrivateTag } from "@/components/projects/PrivacyChoice";
import { TaskList, type RowTask } from "@/components/projects/project-rows";
import { confirmAndDeleteProject } from "@/lib/projects";
import { cn } from "@/lib/utils";

const STATUS_BADGE: Record<string, { label: string; className: string }> = {
  active:    { label: "Active",    className: "text-status-completed border-status-completed/30 bg-status-completed/10" },
  on_hold:   { label: "On hold",   className: "text-status-in-progress border-status-in-progress/30 bg-status-in-progress/10" },
  completed: { label: "Completed", className: "text-status-completed border-status-completed/30 bg-status-completed/10" },
  archived:  { label: "Archived",  className: "text-muted-foreground" },
};

function StatCard({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="bg-card border border-border rounded-xl p-4 space-y-1">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`text-2xl font-bold ${color}`}>{value}</p>
    </div>
  );
}

export default function ProjectPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [project, setProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState(true);
  const [scope, setScope] = useState<Scope | null>(null);
  const [busy, setBusy] = useState<"" | "archive" | "restore" | "delete">("");
  const [editOpen, setEditOpen] = useState(false);
  const [people, setPeople] = useState<User[]>([]);
  const { tasks } = useTasks(id);

  useEffect(() => {
    async function fetchProject() {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      const [{ data }, myScope] = await Promise.all([
        supabase.from("projects").select("*, team_lead:users!team_lead_id(name)").eq("id", id).single(),
        user ? loadScope(supabase, user.id) : Promise.resolve(null),
      ]);
      if (data) setProject(data as Project);
      setScope(myScope);
      setLoading(false);
    }
    fetchProject();
  }, [id]);

  // Everyone who made or is on a task in this project
  const personIds = useMemo(() => {
    const ids = new Set<string>();
    (tasks as unknown as RowTask[]).forEach(t => {
      if (t.created_by) ids.add(t.created_by);
      (t.members ?? []).forEach(m => { if (m.user) ids.add(m.user.id); });
    });
    return [...ids].sort();
  }, [tasks]);
  const personKey = personIds.join(",");
  useEffect(() => {
    if (!personKey) return;
    createClient().from("users").select("*").in("id", personKey.split(",")).order("name")
      .then(({ data }) => setPeople((data ?? []) as User[]));
  }, [personKey]);

  const shownPeople = personKey ? people : [];
  const archived = project?.status === "archived";
  // Super admins, the SBU's leaders and whoever created it (same as the database rules)
  const canManage = !!scope && !!project && canManageProject(scope, project);
  const backHref = archived ? "/archive" : "/projects";

  async function setStatus(status: "archived" | "active") {
    if (!project) return;
    setBusy(status === "archived" ? "archive" : "restore");
    const supabase = createClient();
    const { error } = await supabase.from("projects").update({ status }).eq("id", project.id);
    setBusy("");
    if (error) { window.alert(error.message); return; }
    setProject({ ...project, status });
    router.refresh();
  }

  async function handleDelete() {
    if (!project) return;
    setBusy("delete");
    const deleted = await confirmAndDeleteProject(project);
    setBusy("");
    if (deleted) { router.push(backHref); router.refresh(); }
  }

  const stats = {
    total:       tasks.length,
    completed:   tasks.filter(t => t.status === "completed").length,
    in_progress: tasks.filter(t => t.status === "in_progress").length,
    pending:     tasks.filter(t => t.status === "pending").length,
    overdue:     tasks.filter(t => t.status === "overdue").length,
  };

  if (loading) {
    return (
      <div className="space-y-5">
        <div className="h-8 w-48 bg-muted rounded animate-pulse" />
        <div className="h-40 bg-muted rounded-xl animate-pulse" />
        <div className="grid grid-cols-5 gap-4">
          {[1,2,3,4,5].map(i => <div key={i} className="h-20 bg-muted rounded-xl animate-pulse" />)}
        </div>
      </div>
    );
  }

  if (!project) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-3 text-muted-foreground">
        <FolderOpen size={40} className="opacity-30" />
        <p className="text-sm">Project not found.</p>
        <button onClick={() => router.push("/projects")} className="text-sm text-brand hover:underline">
          Back to Projects
        </button>
      </div>
    );
  }

  const badge = STATUS_BADGE[project.status] ?? STATUS_BADGE.active;

  return (
    <div className="space-y-6">
      {/* Back */}
      <button
        onClick={() => router.push(backHref)}
        className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
      >
        <ArrowLeft size={15} /> Back to {archived ? "Archive" : "Projects"}
      </button>

      {archived && (
        <div className="rounded-lg border border-border bg-muted/30 px-4 py-2.5 text-sm text-muted-foreground flex items-center gap-2">
          <Archive size={14} className="flex-shrink-0" />
          This project is archived. Its tasks and people are kept here for reference{canManage ? ". Restore it to work on it again." : "."}
        </div>
      )}

      {/* Project header card */}
      <div className={cn("bg-card border border-border rounded-xl p-5 flex items-center gap-4", archived && "opacity-90")}>
        {/* Avatar */}
        <div className="w-16 h-16 rounded-xl overflow-hidden flex-shrink-0 border border-border bg-brand/10">
          {project.avatar_url ? (
            <img src={project.avatar_url} alt={project.name} className="w-full h-full object-cover" />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <FolderOpen size={24} className="text-brand/30" />
            </div>
          )}
        </div>

        {/* Info */}
        <div className="flex-1 min-w-0 flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-0.5 min-w-0">
            <h2 className="text-xl font-bold leading-tight">{project.name}{project.is_private && <PrivateTag className="ml-2 align-middle" />}</h2>
            {project.description && (
              <p className="text-sm text-muted-foreground leading-relaxed">{project.description}</p>
            )}
            <p className="text-xs text-muted-foreground pt-1">
              {(project as any).team_lead?.name && `Lead: ${(project as any).team_lead.name} · `}
              Created {format(new Date(project.created_at), "MMM d, yyyy")}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
            <Badge variant="outline" className={cn("text-[10px]", badge.className)}>{badge.label}</Badge>
            {canManage && !archived && (
              <>
                <Button size="sm" variant="outline" className="gap-1.5 text-xs h-7" onClick={() => setEditOpen(true)}>
                  <Pencil size={12} /> Edit
                </Button>
                <Button size="sm" variant="outline" className="gap-1.5 text-xs h-7"
                  disabled={!!busy} onClick={() => setStatus("archived")}>
                  <Archive size={12} />
                  {busy === "archive" ? "Archiving…" : "Archive"}
                </Button>
              </>
            )}
            {canManage && archived && (
              <Button size="sm" variant="outline" className="gap-1.5 text-xs h-7"
                disabled={!!busy} onClick={() => setStatus("active")}>
                <RotateCcw size={12} />
                {busy === "restore" ? "Restoring…" : "Restore"}
              </Button>
            )}
            {canManage && (
              <Button size="sm" variant="outline"
                className="gap-1.5 text-xs h-7 text-status-overdue border-status-overdue/30 hover:bg-status-overdue/10"
                disabled={!!busy} onClick={handleDelete}>
                <Trash2 size={12} />
                {busy === "delete" ? "Deleting…" : "Delete"}
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <StatCard label="Total Tasks"  value={stats.total}       color="text-foreground" />
        <StatCard label="Completed"    value={stats.completed}   color="text-status-completed" />
        <StatCard label="In Progress"  value={stats.in_progress} color="text-status-in-progress" />
        <StatCard label="Pending"      value={stats.pending}     color="text-muted-foreground" />
        <StatCard label="Overdue"      value={stats.overdue}     color="text-status-overdue" />
      </div>

      {/* People who worked on it */}
      <div className="space-y-3">
        <h3 className="font-semibold text-sm flex items-center gap-1.5">
          <Users size={14} /> People <span className="text-muted-foreground font-normal">({shownPeople.length})</span>
        </h3>
        {shownPeople.length === 0 ? (
          <p className="text-xs text-muted-foreground">Nobody has a task in this project yet.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {shownPeople.map(p => {
              const chip = (
                <>
                  <span className="w-6 h-6 rounded-full bg-brand/20 flex items-center justify-center overflow-hidden flex-shrink-0">
                    {p.avatar_url
                      ? <img src={p.avatar_url} alt="" className="w-full h-full object-cover" />
                      : <span className="text-[10px] font-bold text-brand">{p.name[0]}</span>}
                  </span>
                  <span className="truncate">{p.name}</span>
                </>
              );
              const cls = "flex items-center gap-2 bg-card border border-border rounded-full pl-1 pr-3 py-1 text-sm max-w-[220px]";
              // Admins open the profiles of people they look after
              return scope?.isAdmin ? (
                <Link key={p.id} href={`/members/${p.id}`} className={cn(cls, "hover:border-brand/40 transition-colors")}>{chip}</Link>
              ) : (
                <span key={p.id} className={cls}>{chip}</span>
              );
            })}
          </div>
        )}
      </div>

      {/* Tasks: the board while active, a read-only list once archived */}
      {archived ? (
        <div className="space-y-3">
          <h3 className="font-semibold text-sm">Tasks <span className="text-muted-foreground font-normal">({tasks.length})</span></h3>
          <TaskList
            tasks={tasks as unknown as RowTask[]}
            nameOf={t => t.creator?.name ?? ""}
            empty="No tasks in this project."
          />
        </div>
      ) : (
        <div className="bg-card border border-border rounded-xl p-5">
          <ProjectKanban projectId={id} />
        </div>
      )}

      <EditProjectModal
        open={editOpen}
        project={project}
        onClose={() => setEditOpen(false)}
        onUpdated={(updated) => { setProject(updated); setEditOpen(false); }}
      />
    </div>
  );
}
