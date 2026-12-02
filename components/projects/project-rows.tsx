"use client";

// The project list used on SBU pages and the All Projects page: one row per
// project that opens to show its tasks.

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, FolderOpen } from "lucide-react";
import { format } from "date-fns";
import { cn } from "@/lib/utils";
import type { Project, Task, User } from "@/types";

const STATUS_STYLE: Record<string, string> = {
  scheduled: "text-muted-foreground",
  pending: "text-muted-foreground",
  in_progress: "text-status-in-progress",
  completed: "text-status-completed",
  overdue: "text-status-overdue",
};

/** A task as /api/tasks/mine returns it (with its people and project) */
export type RowTask = Omit<Task, "members" | "project"> & {
  members?: { user: User | null }[];
  creator?: { id: string; name: string } | null;
  project?: Project | null;
};

export type Counts = { total: number; pending: number; in_progress: number; overdue: number; completed: number };

export function countTasks(tasks: RowTask[]): Counts {
  const counted = tasks.filter(t => t.status !== "scheduled"); // not started yet
  return {
    total: counted.length,
    pending: counted.filter(t => t.status === "pending").length,
    in_progress: counted.filter(t => t.status === "in_progress").length,
    overdue: counted.filter(t => t.status === "overdue").length,
    completed: counted.filter(t => t.status === "completed").length,
  };
}

/**
 * A row that opens to show what's under it. With href, clicking the row goes
 * there and only the arrow opens it.
 */
export function Expandable({ head, href, children }: { head: React.ReactNode; href?: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const arrow = <ChevronDown size={14} className={cn("text-muted-foreground flex-shrink-0 transition-transform", !open && "-rotate-90")} />;
  return (
    <div>
      {href ? (
        <div className="flex items-center gap-3 px-4 py-2.5 hover:bg-muted/20 transition-colors">
          <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open}
            aria-label={open ? "Hide tasks" : "Show tasks"} title={open ? "Hide tasks" : "Show tasks"}
            className="p-1 -m-1 rounded hover:bg-muted flex-shrink-0">
            {arrow}
          </button>
          <Link href={href} className="flex flex-1 min-w-0 items-center gap-3">{head}</Link>
        </div>
      ) : (
        <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open}
          className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-muted/20 transition-colors">
          {arrow}
          {head}
        </button>
      )}
      {open && <div className="px-4 pb-3 pl-11">{children}</div>}
    </div>
  );
}

/** The project's picture (or a folder icon) */
export function ProjectThumb({ project }: { project: Pick<Project, "avatar_url"> }) {
  return (
    <div className="w-7 h-7 rounded-md bg-brand/10 flex items-center justify-center flex-shrink-0 overflow-hidden">
      {project.avatar_url
        ? <img src={project.avatar_url} alt="" className="w-full h-full object-cover" />
        : <FolderOpen size={14} className="text-brand/60" />}
    </div>
  );
}

export function MiniCounts({ c }: { c: Counts }) {
  return (
    <div className="hidden sm:flex items-center gap-3 text-[11px] tabular-nums flex-shrink-0">
      <span className="text-muted-foreground">{c.total} tasks</span>
      <span className="text-status-in-progress">{c.in_progress} active</span>
      <span className="text-status-overdue">{c.overdue} overdue</span>
      <span className="text-status-completed">{c.completed} done</span>
    </div>
  );
}

export function TaskList({ tasks, nameOf, showProject = false, empty }: {
  tasks: RowTask[]; nameOf: (t: RowTask) => string; showProject?: boolean; empty: string;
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
