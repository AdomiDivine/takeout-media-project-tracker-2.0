"use client";

import { useState, useEffect, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft, Building2, FolderOpen, Plus, Pencil, Trash2, Users, CheckSquare, ChevronDown, UserPlus, Lock,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { format } from "date-fns";
import NewProjectModal from "@/components/projects/NewProjectModal";
import EditBrandModal from "@/components/brands/EditBrandModal";
import InviteMemberDialog from "@/components/members/InviteMemberDialog";
import { loadScope, canManageSbu, type Scope } from "@/lib/scope";
import { fetchLeaders, type Leader } from "@/lib/sbu-leaders";
import { cn } from "@/lib/utils";
import type { Brand, Project, Task, User } from "@/types";
import { PrivateTag } from "@/components/projects/PrivacyChoice";

const STATUS_STYLE: Record<string, string> = {
  scheduled: "text-muted-foreground",
  pending: "text-muted-foreground",
  in_progress: "text-status-in-progress",
  completed: "text-status-completed",
  overdue: "text-status-overdue",
};

// A task as /api/tasks/mine returns it (with its people and project)
type SbuTask = Omit<Task, "members" | "project"> & {
  members?: { user: User | null }[];
  creator?: { id: string; name: string } | null;
  project?: Project | null;
};

type Counts = { total: number; pending: number; in_progress: number; overdue: number; completed: number };

function countTasks(tasks: SbuTask[]): Counts {
  const counted = tasks.filter(t => t.status !== "scheduled"); // not started yet
  return {
    total: counted.length,
    pending: counted.filter(t => t.status === "pending").length,
    in_progress: counted.filter(t => t.status === "in_progress").length,
    overdue: counted.filter(t => t.status === "overdue").length,
    completed: counted.filter(t => t.status === "completed").length,
  };
}

export default function BrandPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [brand, setBrand] = useState<Brand | null>(null);
  const [scope, setScope] = useState<Scope | null>(null);
  const [leaders, setLeaders] = useState<Leader[]>([]);
  const [sbuNames, setSbuNames] = useState<Record<string, string>>({});
  const [projects, setProjects] = useState<Project[]>([]);
  const [people, setPeople] = useState<User[]>([]);
  const [tasks, setTasks] = useState<SbuTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [editBrandOpen, setEditBrandOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteSentTo, setInviteSentTo] = useState("");
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const fetchData = useCallback(async () => {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const [{ data: brandData }, { data: projectsData }, myScope, sbuLeaders, { data: allSbus }] = await Promise.all([
      supabase.from("brands").select("*").eq("id", id).single(),
      supabase.from("projects").select("*, team_lead:users!team_lead_id(name)").eq("brand_id", id).eq("status", "active").order("name"),
      loadScope(supabase, user.id),
      fetchLeaders(supabase, id),
      supabase.from("brands").select("id, name"),
    ]);
    setSbuNames(Object.fromEntries((allSbus ?? []).map(b => [b.id, b.name])));
    setBrand((brandData as Brand) ?? null);
    setLeaders(sbuLeaders);
    setScope(myScope);
    setProjects((projectsData ?? []) as Project[]);

    // Only super admins and this SBU's manager see who is in it and their work
    if (canManageSbu(myScope, id)) {
      const [{ data: peopleData }, tasksRes] = await Promise.all([
        supabase.from("users").select("*").eq("brand_id", id).order("name"),
        fetch("/api/tasks/mine"),
      ]);
      const sbuPeople = (peopleData ?? []) as User[];
      const peopleIds = new Set(sbuPeople.map(p => p.id));
      const all: SbuTask[] = tasksRes.ok ? await tasksRes.json() : [];
      // This SBU's work: made by its people or with its people on it (whatever SBU the project is under)
      setPeople(sbuPeople);
      setTasks(all.filter(t =>
        peopleIds.has(t.created_by)
        || (t.members ?? []).some(m => m.user && peopleIds.has(m.user.id))
      ));
    }
    setLoading(false);
  }, [id]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // Clear the "invite sent" note after a few seconds
  useEffect(() => {
    if (!inviteSentTo) return;
    const t = setTimeout(() => setInviteSentTo(""), 6000);
    return () => clearTimeout(t);
  }, [inviteSentTo]);

  async function handleDeleteBrand() {
    setDeleting(true);
    const supabase = createClient();
    await supabase.from("brands").delete().eq("id", id);
    router.push("/brands");
  }

  if (loading) {
    return (
      <div className="space-y-5">
        <div className="h-8 w-48 bg-muted rounded animate-pulse" />
        <div className="h-40 bg-muted rounded-xl animate-pulse" />
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[1, 2, 3, 4, 5].map(i => <div key={i} className="bg-muted rounded-xl h-20 animate-pulse" />)}
        </div>
      </div>
    );
  }

  if (!brand || !scope) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-3 text-muted-foreground">
        <Building2 size={40} className="opacity-30" />
        <p className="text-sm">SBU not found.</p>
        <button onClick={() => router.push("/brands")} className="text-sm text-brand hover:underline">
          Back to SBUs
        </button>
      </div>
    );
  }

  const canManage = canManageSbu(scope, id);          // super admins + this SBU's manager
  const isMine = scope.ownSbuId === id;               // the SBU they belong to
  const canSeeInside = canManage || isMine;
  const stats = countTasks(tasks);
  const looseTasks = tasks.filter(t => !t.project_id && people.some(p => p.id === t.created_by));
  // This SBU's projects, then other SBUs' projects its people have tasks in
  const ownIds = new Set(projects.map(p => p.id));
  const otherProjects = new Map<string, Project>();
  tasks.forEach(t => { if (t.project && !ownIds.has(t.project.id)) otherProjects.set(t.project.id, t.project); });
  const shownProjects = [
    ...projects,
    ...[...otherProjects.values()].sort((a, b) => a.name.localeCompare(b.name)),
  ];
  const nameOf = (t: SbuTask) => t.creator?.name ?? people.find(p => p.id === t.created_by)?.name ?? "";

  return (
    <div className="space-y-6">
      <button
        onClick={() => router.push("/brands")}
        className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
      >
        <ArrowLeft size={15} /> Back to SBUs
      </button>

      {/* Header */}
      <div className="bg-card border border-border rounded-xl p-5 flex items-center gap-4">
        <div className="w-16 h-16 rounded-xl overflow-hidden flex-shrink-0 border border-border bg-brand/10">
          {brand.avatar_url ? (
            <img src={brand.avatar_url} alt={brand.name} className="w-full h-full object-cover" />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <Building2 size={24} className="text-brand/30" />
            </div>
          )}
        </div>

        <div className="flex-1 min-w-0 flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-0.5 min-w-0">
            <h2 className="text-xl font-bold leading-tight">{brand.name}</h2>
            {brand.description && (
              <p className="text-sm text-muted-foreground leading-relaxed">{brand.description}</p>
            )}
            <p className="text-xs text-muted-foreground pt-1">
              {leaders.length > 0 && `${leaders.length === 1 ? "Leader" : "Leaders"}: ${leaders.map(l => l.name).join(", ")} · `}
              Created {format(new Date(brand.created_at), "MMM d, yyyy")}
            </p>
          </div>

          {canManage && (
            <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
              <Button size="sm" className="gap-1.5 text-xs h-7 bg-brand hover:bg-brand/90 text-white" onClick={() => setInviteOpen(true)}>
                <UserPlus size={12} /> Invite member
              </Button>
              <Button size="sm" variant="outline" className="gap-1.5 text-xs h-7" onClick={() => setEditBrandOpen(true)}>
                <Pencil size={12} /> Edit
              </Button>
              {scope.isSuperAdmin && (!deleteConfirm ? (
                <Button size="sm" variant="outline" className="gap-1.5 text-xs h-7 text-status-overdue border-status-overdue/30 hover:bg-status-overdue/10" onClick={() => setDeleteConfirm(true)}>
                  <Trash2 size={12} /> Delete
                </Button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-muted-foreground">Sure?</span>
                  <Button size="sm" className="h-7 text-xs bg-status-overdue hover:bg-status-overdue/90 text-white" onClick={handleDeleteBrand} disabled={deleting}>
                    {deleting ? "Deleting…" : "Yes, delete"}
                  </Button>
                  <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setDeleteConfirm(false)}>Cancel</Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {inviteSentTo && (
        <div role="status" className="rounded-lg border border-green-500/30 bg-green-500/10 px-4 py-2.5 text-sm text-green-400">
          Invite sent to {inviteSentTo}. They&apos;ll join {brand.name} when they accept it.
        </div>
      )}

      {!canSeeInside && (
        <div className="flex flex-col items-center justify-center py-14 text-muted-foreground gap-2 bg-card border border-border rounded-xl">
          <Lock size={28} className="opacity-30" />
          <p className="text-sm">Not available for you</p>
        </div>
      )}

      {/* Overview: the SBU's tasks at a glance. Each number opens those tasks. */}
      {canManage && (
        <div className="space-y-3">
          <h3 className="font-semibold text-sm">Overview</h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <StatTile label="People" value={people.length} href="#people" />
            <StatTile label="Total tasks" value={stats.total} href={`/tasks?sbu=${id}`} />
            <StatTile label="Pending" value={stats.pending} href={`/tasks?sbu=${id}&status=pending`} />
            <StatTile label="In progress" value={stats.in_progress} className="text-status-in-progress" href={`/tasks?sbu=${id}&status=in_progress`} />
            <StatTile label="Overdue" value={stats.overdue} className="text-status-overdue" href={`/tasks?sbu=${id}&status=overdue`} />
            <StatTile label="Completed" value={stats.completed} className="text-status-completed" href={`/tasks?sbu=${id}&status=completed`}
              hint={stats.total > 0 ? `${Math.round((stats.completed / stats.total) * 100)}% done` : undefined} />
          </div>
        </div>
      )}

      {/* Projects: click one to see its tasks */}
      {canSeeInside && (
        <Section
          title="Projects"
          count={shownProjects.length}
          action={canManage && (
            <Button size="sm" variant="outline" className="gap-1.5 h-7 text-xs" onClick={() => setNewProjectOpen(true)}>
              <Plus size={12} /> New project
            </Button>
          )}
        >
          {shownProjects.length === 0 ? (
            <Empty icon={<FolderOpen size={28} className="opacity-30" />} text="No projects under this SBU yet." />
          ) : (
            <div className="bg-card border border-border rounded-xl divide-y divide-border/50">
              {shownProjects.map(project => {
                const pTasks = tasks.filter(t => t.project_id === project.id);
                const fromOtherSbu = !ownIds.has(project.id);
                const c = countTasks(pTasks);
                return (
                  <Expandable
                    key={project.id}
                    head={
                      <>
                        <div className="w-7 h-7 rounded-md bg-brand/10 flex items-center justify-center flex-shrink-0 overflow-hidden">
                          {project.avatar_url
                            ? <img src={project.avatar_url} alt="" className="w-full h-full object-cover" />
                            : <FolderOpen size={14} className="text-brand/60" />}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium truncate">{project.name}{project.is_private && <PrivateTag className="ml-1.5 align-middle" />}</p>
                          {fromOtherSbu ? (
                            <p className="text-[11px] text-muted-foreground truncate">
                              {project.brand_id && sbuNames[project.brand_id] ? `${sbuNames[project.brand_id]} project` : "Another SBU's project"} · {brand.name}&apos;s tasks only
                            </p>
                          ) : (project as any).team_lead?.name && (
                            <p className="text-[11px] text-muted-foreground truncate">Lead: {(project as any).team_lead.name}</p>
                          )}
                        </div>
                        {canManage && <MiniCounts c={c} />}
                      </>
                    }
                  >
                    {canManage ? (
                      <TaskList tasks={pTasks} nameOf={nameOf} empty="No tasks in this project yet." />
                    ) : (
                      <p className="text-xs text-muted-foreground px-1">Open the project to see your tasks in it.</p>
                    )}
                    <Link href={`/projects/${project.id}`} className="inline-block text-xs text-brand hover:underline mt-2 px-1">
                      Open project →
                    </Link>
                  </Expandable>
                );
              })}
            </div>
          )}
        </Section>
      )}

      {/* People: click someone to see their tasks */}
      {canManage && (
        <Section id="people" title="People" count={people.length}>
          {people.length === 0 ? (
            <Empty icon={<Users size={28} className="opacity-30" />} text="Nobody is in this SBU yet. Use Invite member to add people." />
          ) : (
            <div className="bg-card border border-border rounded-xl divide-y divide-border/50">
              {people.map(p => {
                const pTasks = tasks.filter(t =>
                  t.created_by === p.id || (t.members ?? []).some(m => m.user?.id === p.id));
                return (
                  <Link key={p.id} href={`/members/${p.id}`}
                    className="flex items-center gap-3 px-4 py-2.5 hover:bg-muted/20 transition-colors">
                        <div className="w-7 h-7 rounded-full bg-brand/20 flex items-center justify-center flex-shrink-0 overflow-hidden">
                          {p.avatar_url
                            ? <img src={p.avatar_url} alt={p.name} className="w-full h-full object-cover" />
                            : <span className="text-[11px] font-bold text-brand">{p.name[0]}</span>}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium truncate">{p.name}</p>
                          <p className="text-[11px] text-muted-foreground truncate">
                            {p.role === "admin" ? "Admin" : p.role === "super_admin" ? "Super Admin" : (p.job_title || "Member")}
                          </p>
                        </div>
                        <MiniCounts c={countTasks(pTasks)} />
                  </Link>
                );
              })}
            </div>
          )}
        </Section>
      )}

      {/* Tasks with no project (People Ops, Finance...) */}
      {canManage && (brand.projects_optional || looseTasks.length > 0) && (
        <Section title="Tasks without a project" count={looseTasks.length}>
          {looseTasks.length === 0 ? (
            <Empty icon={<CheckSquare size={28} className="opacity-30" />} text="No tasks without a project yet." />
          ) : (
            <div className="bg-card border border-border rounded-xl p-3">
              <TaskList tasks={looseTasks} nameOf={nameOf} empty="" />
            </div>
          )}
        </Section>
      )}

      <NewProjectModal
        open={newProjectOpen}
        onClose={() => setNewProjectOpen(false)}
        onCreated={() => { setNewProjectOpen(false); fetchData(); router.refresh(); }}
        defaultBrandId={id}
      />

      <EditBrandModal
        open={editBrandOpen}
        brand={brand}
        canChangeManager={scope.isSuperAdmin}
        onClose={() => setEditBrandOpen(false)}
        onUpdated={(updated) => { setBrand(updated); setEditBrandOpen(false); fetchData(); }}
      />

      {canManage && (
        <InviteMemberDialog
          open={inviteOpen}
          canInviteAdmins={scope.isSuperAdmin}
          sbuOptions={[{ id: brand.id, name: brand.name }]}
          defaultSbuId={brand.id}
          lockSbu
          onClose={() => setInviteOpen(false)}
          onInvited={(email) => { setInviteOpen(false); setInviteSentTo(email); fetchData(); }}
        />
      )}
    </div>
  );
}

function StatTile({ label, value, className, hint, href }: {
  label: string; value: number; className?: string; hint?: string; href: string;
}) {
  return (
    <Link href={href} title={`See ${label.toLowerCase()}`}
      className="bg-card border border-border rounded-xl p-4 hover:border-brand/40 transition-colors block">
      <p className="text-[11px] text-muted-foreground uppercase tracking-wider font-semibold">{label}</p>
      <p className={cn("text-2xl font-bold mt-1 tabular-nums", className)}>{value}</p>
      {hint && <p className="text-[11px] text-muted-foreground mt-0.5">{hint}</p>}
    </Link>
  );
}

// A section whose list can be folded away
function Section({ id, title, count, action, children }: {
  id?: string; title: string; count: number; action?: React.ReactNode; children: React.ReactNode;
}) {
  const [open, setOpen] = useState(true);
  return (
    <div id={id} className="space-y-3 scroll-mt-4">
      <div className="flex items-center justify-between gap-2">
        <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open}
          className="flex items-center gap-1.5 font-semibold text-sm hover:text-brand transition-colors">
          <ChevronDown size={15} className={cn("transition-transform", !open && "-rotate-90")} />
          {title} <span className="text-muted-foreground font-normal">({count})</span>
        </button>
        {action}
      </div>
      {open && children}
    </div>
  );
}

// A row that opens to show what's under it
function Expandable({ head, children }: { head: React.ReactNode; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open}
        className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-muted/20 transition-colors">
        <ChevronDown size={14} className={cn("text-muted-foreground flex-shrink-0 transition-transform", !open && "-rotate-90")} />
        {head}
      </button>
      {open && <div className="px-4 pb-3 pl-11">{children}</div>}
    </div>
  );
}

function MiniCounts({ c }: { c: Counts }) {
  return (
    <div className="hidden sm:flex items-center gap-3 text-[11px] tabular-nums flex-shrink-0">
      <span className="text-muted-foreground">{c.total} tasks</span>
      <span className="text-status-in-progress">{c.in_progress} active</span>
      <span className="text-status-overdue">{c.overdue} overdue</span>
      <span className="text-status-completed">{c.completed} done</span>
    </div>
  );
}

function TaskList({ tasks, nameOf, showProject = false, empty }: {
  tasks: SbuTask[]; nameOf: (t: SbuTask) => string; showProject?: boolean; empty: string;
}) {
  if (tasks.length === 0) return empty ? <p className="text-xs text-muted-foreground px-1">{empty}</p> : null;
  const sorted = [...tasks].sort((a, b) => a.deadline.localeCompare(b.deadline));
  return (
    <div className="rounded-lg border border-border/60 divide-y divide-border/40">
      {sorted.map(task => (
        <div key={task.id} className="flex items-center gap-3 px-3 py-2">
          <div className="min-w-0 flex-1">
            <p className="text-sm truncate">{task.name}</p>
            <p className="text-[11px] text-muted-foreground truncate">
              {nameOf(task)}
              {showProject && ` · ${task.project?.name ?? "No project"}`}
            </p>
          </div>
          <p className="text-[11px] text-muted-foreground whitespace-nowrap">Due {format(new Date(task.deadline + "T00:00:00"), "MMM d")}</p>
          <p className={cn("text-[11px] font-medium capitalize whitespace-nowrap w-20 text-right", STATUS_STYLE[task.status] ?? "text-muted-foreground")}>
            {task.status.replace("_", " ")}
          </p>
        </div>
      ))}
    </div>
  );
}

function Empty({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-10 text-muted-foreground gap-2 bg-card border border-border rounded-xl">
      {icon}
      <p className="text-sm text-center px-4">{text}</p>
    </div>
  );
}
