"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, FolderOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import NewProjectModal from "@/components/projects/NewProjectModal";
import type { Project } from "@/types";
import { loadScope, projectInScope } from "@/lib/scope";
import { PrivateTag } from "@/components/projects/PrivacyChoice";
import { countTasks, Expandable, MiniCounts, ProjectThumb, TaskList, type RowTask } from "@/components/projects/project-rows";

type ListProject = Project & { team_lead?: { name: string } | null; brand?: { name: string } | null };

export default function ProjectsPage() {
  const router = useRouter();
  const [projects, setProjects] = useState<ListProject[]>([]);
  const [tasks, setTasks] = useState<RowTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [userRole, setUserRole] = useState("");

  async function fetchProjects() {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const [{ data: proj }, { data: profile }, scope, tasksRes] = await Promise.all([
      supabase.from("projects").select("*, team_lead:users!team_lead_id(name), brand:brands(name)").eq("status", "active").order("name"),
      supabase.from("users").select("role").eq("id", user.id).single(),
      loadScope(supabase, user.id),
      fetch("/api/tasks/mine"),
    ]);

    // Their own SBU(s)' projects, plus any other project they (or, for admins, their people) have tasks in
    const myTasks: RowTask[] = tasksRes.ok ? await tasksRes.json() : [];
    const workedOn = new Set(myTasks.map(t => t.project_id).filter(Boolean));
    if (proj) setProjects((proj as ListProject[]).filter(p => projectInScope(scope, p) || workedOn.has(p.id)));
    setTasks(myTasks);
    if (profile) setUserRole(profile.role);
    setLoading(false);
  }

  useEffect(() => { fetchProjects(); }, []);

  const canCreate = userRole !== "";
  const isAdmin = userRole === "admin" || userRole === "super_admin";

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">All Projects <span className="text-muted-foreground font-normal text-sm">({projects.length})</span></h2>
        {canCreate && (
          <Button onClick={() => setModalOpen(true)} size="sm" className="bg-brand hover:bg-brand/90 text-white gap-1.5">
            <Plus size={16} /> New Project
          </Button>
        )}
      </div>

      {loading ? (
        <div className="bg-card border border-border rounded-xl divide-y divide-border/50">
          {[1, 2, 3, 4, 5, 6].map(i => <div key={i} className="h-12 animate-pulse bg-muted/20" />)}
        </div>
      ) : projects.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-muted-foreground gap-2">
          <FolderOpen size={40} className="opacity-30" />
          <p className="text-sm">No projects yet.</p>
          {canCreate && <Button size="sm" variant="outline" onClick={() => setModalOpen(true)}>Create your first project</Button>}
        </div>
      ) : (
        <div className="bg-card border border-border rounded-xl divide-y divide-border/50">
          {projects.map(project => {
            const pTasks = tasks.filter(t => t.project_id === project.id);
            const details = [project.brand?.name, project.team_lead?.name && `Project manager: ${project.team_lead.name}`].filter(Boolean).join(" · ");
            return (
              <Expandable
                key={project.id}
                href={`/projects/${project.id}`}
                head={
                  <>
                    <ProjectThumb project={project} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium truncate">
                        {project.name}{project.is_private && <PrivateTag className="ml-1.5 align-middle" />}
                      </p>
                      {details && <p className="text-[11px] text-muted-foreground truncate">{details}</p>}
                    </div>
                    {isAdmin && <MiniCounts c={countTasks(pTasks)} />}
                  </>
                }
              >
                <TaskList
                  tasks={pTasks}
                  nameOf={t => t.creator?.name ?? ""}
                  empty={isAdmin ? "No tasks in this project yet." : "You have no tasks in this project yet."}
                />
                <Link href={`/projects/${project.id}`} className="inline-block text-xs text-brand hover:underline mt-2 px-1">
                  Open project →
                </Link>
              </Expandable>
            );
          })}
        </div>
      )}

      <NewProjectModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onCreated={() => { setModalOpen(false); fetchProjects(); router.refresh(); }}
      />
    </div>
  );
}
