"use client";

import { useState, useEffect } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { format, parseISO, formatDistanceToNow } from "date-fns";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { useUserStatuses } from "@/lib/hooks/useUserStatuses";
import { withoutScheduled } from "@/lib/task-scheduling";
import { loadScope, canSeePerson } from "@/lib/scope";
import { fetchGenders, genderLabel } from "@/lib/gender";
import type { User, Task } from "@/types";

const ROLE_STYLES: Record<string, string> = {
  super_admin: "bg-purple-500/10 text-purple-400 border-purple-500/30",
  admin:       "bg-blue-500/10 text-blue-400 border-blue-500/30",
  member:      "bg-muted text-muted-foreground border-border",
};

const ROLE_LABELS: Record<string, string> = {
  super_admin: "Super Admin",
  admin:       "Admin",
  member:      "Member",
};

const STATUS_LABELS: Record<string, string> = {
  completed:   "Completed",
  in_progress: "In Progress",
  pending:     "Pending",
  overdue:     "Overdue",
};

const STATUS_BADGE_STYLES: Record<string, string> = {
  pending:     "bg-muted text-muted-foreground border-border",
  in_progress: "bg-blue-500/10 text-blue-400 border-blue-500/30",
  completed:   "bg-green-500/10 text-green-400 border-green-500/30",
  overdue:     "bg-red-500/10 text-red-400 border-red-500/30",
};

const PRIORITY_STYLES: Record<string, string> = {
  high:   "bg-red-500/10 text-red-400 border-red-500/30",
  medium: "bg-amber-500/10 text-amber-400 border-amber-500/30",
  low:    "bg-green-500/10 text-green-400 border-green-500/30",
};

export default function MemberDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [member, setMember] = useState<User | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [activity, setActivity] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"all" | "in_progress" | "completed" | "overdue">("all");
  const { statuses } = useUserStatuses();
  const [gender, setGender] = useState<string | null>(null);
  const [outsideScope, setOutsideScope] = useState(false);

  useEffect(() => {
    async function fetchData() {
      const supabase = createClient();

      // Admins can only open people in the SBU(s) they manage
      const { data: { user } } = await supabase.auth.getUser();
      const scope = user ? await loadScope(supabase, user.id) : null;
      if (!scope || !canSeePerson(scope, id)) { setOutsideScope(true); setLoading(false); return; }

      const [{ data: memberData }, { data: createdTasks }, { data: memberTaskIds }, { data: activityData }] =
        await Promise.all([
          supabase.from("users").select("*").eq("id", id).single(),
          supabase.from("tasks").select("*, project:projects(id, name, brand:brands(id, name))").eq("created_by", id).is("deleted_at", null),
          supabase.from("task_members").select("task_id").eq("user_id", id),
          supabase.from("activity_log")
            .select("*, task:tasks(name), project:projects(name)")
            .eq("user_id", id)
            .order("created_at", { ascending: false })
            .limit(50),
        ]);

      const assignedIds = (memberTaskIds ?? []).map((m: any) => m.task_id);
      const { data: assignedTasks } = assignedIds.length > 0
        ? await supabase.from("tasks").select("*, project:projects(id, name, brand:brands(id, name))").is("deleted_at", null).in("id", assignedIds)
        : { data: [] };

      const allTasksMap = new Map<string, Task>();
      [...(createdTasks ?? []), ...(assignedTasks ?? [])].forEach(t => allTasksMap.set(t.id, t as Task));

      if (memberData) setMember(memberData as User);
      setGender((await fetchGenders([id]))[id] ?? null);
      // Scheduled tasks stay private until their start date
      setTasks(withoutScheduled(Array.from(allTasksMap.values())));
      setActivity(activityData ?? []);
      setLoading(false);
    }
    fetchData();
  }, [id]);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-32 bg-muted rounded animate-pulse" />
        <div className="h-28 bg-muted rounded-xl animate-pulse" />
        <div className="grid grid-cols-5 gap-3">
          {[1,2,3,4,5].map(i => <div key={i} className="h-20 bg-muted rounded-xl animate-pulse" />)}
        </div>
      </div>
    );
  }

  if (outsideScope) {
    return (
      <div className="space-y-3">
        <Link href="/members" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft size={14} /> Members
        </Link>
        <p className="text-muted-foreground">This person isn&apos;t in an SBU you manage, so you can&apos;t see their work.</p>
      </div>
    );
  }

  if (!member) return <p className="text-muted-foreground">Member not found.</p>;

  const stats = {
    total:       tasks.length,
    pending:     tasks.filter(t => t.status === "pending").length,
    in_progress: tasks.filter(t => t.status === "in_progress").length,
    completed:   tasks.filter(t => t.status === "completed").length,
    overdue:     tasks.filter(t => t.status === "overdue").length,
  };

  const filtered = activeTab === "all" ? tasks : tasks.filter(t => t.status === activeTab);

  const status = statuses[member.id];
  const deactivated = !!status?.deactivated;

  // Work summary / handover report: brands and projects this person worked on
  type ProjRef = { id: string; name: string; brand?: { id: string; name: string } | null } | null;
  const brandMap = new Map<string, { id: string; name: string; tasks: number; done: number }>();
  const projectMap = new Map<string, { id: string; name: string; brand: string | null; tasks: number; done: number }>();
  for (const t of tasks) {
    const p = t.project as unknown as ProjRef;
    if (!p) continue;
    const isDone = t.status === "completed" ? 1 : 0;
    const proj = projectMap.get(p.id) ?? { id: p.id, name: p.name, brand: p.brand?.name ?? null, tasks: 0, done: 0 };
    proj.tasks++; proj.done += isDone;
    projectMap.set(p.id, proj);
    if (p.brand) {
      const b = brandMap.get(p.brand.id) ?? { id: p.brand.id, name: p.brand.name, tasks: 0, done: 0 };
      b.tasks++; b.done += isDone;
      brandMap.set(p.brand.id, b);
    }
  }
  const brandsWorkedOn = [...brandMap.values()].sort((a, b) => b.tasks - a.tasks);
  const projectsWorkedOn = [...projectMap.values()].sort((a, b) => b.tasks - a.tasks);
  const unfinished = tasks
    .filter(t => t.status !== "completed")
    .sort((a, b) => new Date(a.deadline).getTime() - new Date(b.deadline).getTime());

  const tabs: { key: typeof activeTab; label: string; count: number }[] = [
    { key: "all",         label: "All",         count: stats.total },
    { key: "in_progress", label: "In Progress",  count: stats.in_progress },
    { key: "completed",   label: "Completed",    count: stats.completed },
    { key: "overdue",     label: "Overdue",      count: stats.overdue },
  ];

  return (
    <div className="space-y-5">
      {/* Back */}
      <Link href="/members" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors">
        <ArrowLeft size={14} /> Back to Members
      </Link>

      {/* Profile card */}
      <div className="bg-card border border-border rounded-xl p-5 flex items-start gap-4">
        <div className={cn("w-16 h-16 rounded-full bg-brand/20 flex items-center justify-center flex-shrink-0 overflow-hidden", deactivated && "opacity-50 grayscale")}>
          {member.avatar_url ? (
            <img src={member.avatar_url} alt={member.name} className="w-full h-full object-cover" />
          ) : (
            <span className="text-2xl font-bold text-brand">{member.name[0]}</span>
          )}
        </div>
        <div>
          <h2 className="text-xl font-bold">{member.name}</h2>
          {member.job_title && (
            <p className="text-sm font-medium text-brand mt-0.5">{member.job_title}</p>
          )}
          <p className="text-sm text-muted-foreground mt-0.5">{member.email}</p>
          <div className="flex items-center gap-2 mt-2 flex-wrap">
            <Badge variant="outline" className={cn("text-xs", ROLE_STYLES[member.role])}>
              {ROLE_LABELS[member.role]}
            </Badge>
            {deactivated && (
              <Badge variant="outline" className="text-xs bg-muted text-muted-foreground border-border">
                Deactivated
              </Badge>
            )}
            {member.role === "member" && gender && (
              <span className="text-xs text-muted-foreground">{genderLabel(gender)}</span>
            )}
            <span className="text-xs text-muted-foreground">
              Member since {format(parseISO(member.created_at), "MMMM yyyy")}
            </span>
            {status && (
              <span className="text-xs text-muted-foreground">
                · {status.last_active
                    ? `Last active ${formatDistanceToNow(parseISO(status.last_active), { addSuffix: true })}`
                    : "Not joined yet"}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Work summary — becomes the handover report once someone is deactivated */}
      <div className={cn("bg-card border rounded-xl p-5 space-y-4", deactivated ? "border-brand/40" : "border-border")}>
        <div>
          <h3 className="text-sm font-semibold">{deactivated ? "Handover report" : "Work summary"}</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            {deactivated
              ? `What ${member.name.split(" ")[0]} worked on before their account was deactivated.`
              : "SBUs and projects this person has worked on."}
          </p>
        </div>

        <div className="grid sm:grid-cols-2 gap-5">
          <div className="space-y-2">
            <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
              SBUs worked on ({brandsWorkedOn.length})
            </p>
            {brandsWorkedOn.length === 0 && <p className="text-xs text-muted-foreground">No SBUs yet</p>}
            <div className="flex flex-wrap gap-1.5">
              {brandsWorkedOn.map(b => (
                <Link key={b.id} href={`/brands/${b.id}`}
                  className="text-xs px-2.5 py-1 rounded-full bg-brand/10 text-brand hover:bg-brand/20 transition-colors">
                  {b.name} <span className="opacity-70">· {b.done}/{b.tasks} done</span>
                </Link>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
              Projects worked on ({projectsWorkedOn.length})
            </p>
            {projectsWorkedOn.length === 0 && <p className="text-xs text-muted-foreground">No projects yet</p>}
            <div className="space-y-1 max-h-40 overflow-y-auto">
              {projectsWorkedOn.map(p => (
                <Link key={p.id} href={`/projects/${p.id}`}
                  className="flex items-center justify-between gap-3 text-xs px-2 py-1.5 rounded-md hover:bg-muted/40 transition-colors">
                  <span className="truncate">
                    {p.name}{p.brand && <span className="text-muted-foreground"> · {p.brand}</span>}
                  </span>
                  <span className="text-muted-foreground flex-shrink-0">{p.done}/{p.tasks} done</span>
                </Link>
              ))}
            </div>
          </div>
        </div>

        {unfinished.length > 0 && (
          <div className="space-y-2 pt-3 border-t border-border">
            <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
              {deactivated ? "Unfinished tasks to hand over" : "Unfinished tasks"} ({unfinished.length})
            </p>
            <div className="divide-y divide-border/40 max-h-56 overflow-y-auto">
              {unfinished.map(t => (
                <div key={t.id} className="py-2 flex items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm truncate">{t.name}</p>
                    <p className="text-xs text-muted-foreground truncate">
                      {(t.project as unknown as ProjRef)?.name ?? "—"} · Due {format(parseISO(t.deadline), "MMM d, yyyy")}
                    </p>
                  </div>
                  <Badge variant="outline" className={cn("text-[10px] whitespace-nowrap", STATUS_BADGE_STYLES[t.status])}>
                    {STATUS_LABELS[t.status]}
                  </Badge>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Stats */}
      <div className="grid grid-cols-5 gap-3">
        {[
          { label: "Total Tasks",   value: stats.total,       color: "text-foreground"    },
          { label: "Pending",       value: stats.pending,     color: "text-muted-foreground" },
          { label: "In Progress",   value: stats.in_progress, color: "text-blue-400"      },
          { label: "Completed",     value: stats.completed,   color: "text-green-400"     },
          { label: "Overdue",       value: stats.overdue,     color: "text-red-400"       },
        ].map(s => (
          <div key={s.label} className="bg-card border border-border rounded-xl p-4 text-center">
            <p className={cn("text-2xl font-bold", s.color)}>{s.value}</p>
            <p className="text-xs text-muted-foreground mt-1">{s.label}</p>
          </div>
        ))}
      </div>

      {/* Tasks + Activity */}
      <div className="grid grid-cols-2 gap-5">
        {/* Tasks */}
        <div className="bg-card border border-border rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-border">
            <h3 className="text-sm font-semibold mb-2">Tasks</h3>
            <div className="flex gap-1 flex-wrap">
              {tabs.map(t => (
                <button
                  key={t.key}
                  onClick={() => setActiveTab(t.key)}
                  className={cn(
                    "flex items-center gap-1 px-2.5 py-1 rounded-md text-xs transition-colors",
                    activeTab === t.key
                      ? "bg-brand text-white font-medium"
                      : "text-muted-foreground hover:text-foreground hover:bg-muted"
                  )}
                >
                  {t.label}
                  <span className={cn(
                    "text-[10px] font-semibold px-1 rounded",
                    activeTab === t.key ? "bg-white/20" : "bg-muted"
                  )}>
                    {t.count}
                  </span>
                </button>
              ))}
            </div>
          </div>
          <div className="divide-y divide-border/40 max-h-96 overflow-y-auto">
            {filtered.length === 0 && (
              <p className="text-xs text-muted-foreground text-center py-10">No tasks</p>
            )}
            {filtered.map(t => (
              <div key={t.id} className="px-5 py-3 flex items-center gap-3 hover:bg-muted/10 transition-colors">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{t.name}</p>
                  <p className="text-xs text-muted-foreground truncate mt-0.5">
                    {(t.project as any)?.name ?? "—"} · Due {format(parseISO(t.deadline), "MMM d, yyyy")}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 flex-shrink-0">
                  <Badge variant="outline" className={cn("text-[10px] whitespace-nowrap", STATUS_BADGE_STYLES[t.status])}>
                    {STATUS_LABELS[t.status]}
                  </Badge>
                  <Badge variant="outline" className={cn("text-[10px] capitalize", PRIORITY_STYLES[t.priority])}>
                    {t.priority}
                  </Badge>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Activity */}
        <div className="bg-card border border-border rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-border">
            <h3 className="text-sm font-semibold">Recent Activity</h3>
          </div>
          <div className="divide-y divide-border/40 max-h-96 overflow-y-auto">
            {activity.length === 0 && (
              <p className="text-xs text-muted-foreground text-center py-10">No activity yet</p>
            )}
            {activity.map((a: any) => (
              <div key={a.id} className="px-5 py-3">
                <p className="text-xs">{a.action}</p>
                <p className="text-[10px] text-muted-foreground mt-1">
                  {formatDistanceToNow(parseISO(a.created_at), { addSuffix: true })}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
