"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Archive, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { format } from "date-fns";
import type { Project } from "@/types";
import { loadScope, projectInScope, canManageProject, type Scope } from "@/lib/scope";
import { PrivateTag } from "@/components/projects/PrivacyChoice";
import { ProjectThumb } from "@/components/projects/project-rows";
import { confirmAndDeleteProject } from "@/lib/projects";

type ArchivedProject = Project & { team_lead?: { name: string } | null; brand?: { name: string } | null };

export default function ArchivePage() {
  const router = useRouter();
  const [projects, setProjects] = useState<ArchivedProject[]>([]);
  const [scope, setScope] = useState<Scope | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  async function fetchData() {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const [{ data: proj }, myScope, tasksRes] = await Promise.all([
      supabase.from("projects").select("*, team_lead:users!team_lead_id(name), brand:brands(name)").eq("status", "archived").order("name"),
      loadScope(supabase, user.id),
      fetch("/api/tasks/mine"),
    ]);

    // Their own SBU(s)' archived projects, plus any they (or their people) had tasks in
    const myTasks: { project_id: string | null }[] = tasksRes.ok ? await tasksRes.json() : [];
    const workedOn = new Set(myTasks.map(t => t.project_id).filter(Boolean));
    if (proj) setProjects((proj as ArchivedProject[]).filter(p => projectInScope(myScope, p) || workedOn.has(p.id)));
    setScope(myScope);
    setLoading(false);
  }

  useEffect(() => { fetchData(); }, []);

  async function handleRestore(e: React.MouseEvent, project: ArchivedProject) {
    e.preventDefault(); e.stopPropagation(); // the row opens the project
    setBusy(project.id);
    const supabase = createClient();
    const { error } = await supabase.from("projects").update({ status: "active" }).eq("id", project.id);
    setBusy(null);
    if (error) { window.alert(error.message); return; }
    setProjects(prev => prev.filter(p => p.id !== project.id));
    router.refresh();
  }

  async function handleDelete(e: React.MouseEvent, project: ArchivedProject) {
    e.preventDefault(); e.stopPropagation();
    setBusy(project.id);
    const deleted = await confirmAndDeleteProject(project);
    setBusy(null);
    if (deleted) { setProjects(prev => prev.filter(p => p.id !== project.id)); router.refresh(); }
  }

  if (loading) {
    return (
      <div className="space-y-5">
        <div className="h-7 w-24 bg-muted rounded animate-pulse" />
        <div className="bg-card border border-border rounded-xl divide-y divide-border/50">
          {[1, 2, 3, 4].map(i => <div key={i} className="h-12 animate-pulse bg-muted/20" />)}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold">Archive <span className="text-muted-foreground font-normal text-sm">({projects.length})</span></h2>
        <p className="text-xs text-muted-foreground mt-0.5">Click a project to see its tasks and people.</p>
      </div>

      {projects.length === 0 ? (
        <div className="flex flex-col items-center py-16 gap-2 text-muted-foreground">
          <Archive size={40} className="opacity-30" />
          <p className="text-sm">No archived projects.</p>
        </div>
      ) : (
        <div className="bg-card border border-border rounded-xl divide-y divide-border/50">
          {projects.map(project => {
            const canManage = !!scope && canManageProject(scope, project);
            const details = [
              project.brand?.name,
              project.team_lead?.name && `Lead: ${project.team_lead.name}`,
              `Created ${format(new Date(project.created_at), "MMM d, yyyy")}`,
            ].filter(Boolean).join(" · ");
            return (
              <Link key={project.id} href={`/projects/${project.id}`}
                className="flex items-center gap-3 px-4 py-2.5 hover:bg-muted/20 transition-colors">
                <ProjectThumb project={project} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium truncate">
                    {project.name}{project.is_private && <PrivateTag className="ml-1.5 align-middle" />}
                  </p>
                  <p className="text-[11px] text-muted-foreground truncate">{details}</p>
                </div>
                {canManage && (
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <Button size="sm" variant="outline" className="gap-1.5 text-xs h-7"
                      disabled={busy === project.id} onClick={(e) => handleRestore(e, project)}>
                      <RotateCcw size={12} /> Restore
                    </Button>
                    <Button size="sm" variant="outline"
                      className="gap-1.5 text-xs h-7 text-status-overdue border-status-overdue/30 hover:bg-status-overdue/10"
                      disabled={busy === project.id} onClick={(e) => handleDelete(e, project)}>
                      <Trash2 size={12} /> Delete
                    </Button>
                  </div>
                )}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
