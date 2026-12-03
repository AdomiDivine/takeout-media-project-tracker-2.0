"use client";

import { useState } from "react";
import { AlertTriangle, Calendar, CheckSquare, Plus } from "lucide-react";
import { format, isPast, isToday } from "date-fns";
import { Button } from "@/components/ui/button";
import NewTaskModal from "@/components/tasks/NewTaskModal";
import EditTaskModal from "@/components/tasks/EditTaskModal";
import { cn } from "@/lib/utils";
import type { Task, TaskStatus } from "@/types";

type Filter = TaskStatus | "all";

const STATUS_LABEL: Record<string, string> = {
  scheduled: "Scheduled", pending: "Pending", in_progress: "In Progress", overdue: "Overdue", completed: "Completed",
};
const STATUS_STYLE: Record<string, string> = {
  scheduled:   "bg-muted/40 text-muted-foreground border-dashed border-muted-foreground/30",
  pending:     "bg-muted-foreground/15 text-muted-foreground border-muted-foreground/30",
  in_progress: "bg-blue-500/10 text-blue-500 border-blue-500/30",
  completed:   "bg-green-500/10 text-green-600 border-green-500/30",
  overdue:     "bg-red-500/10 text-red-500 border-red-500/30",
};
const PRIORITY_STYLE: Record<string, string> = {
  high:   "bg-red-500/10 text-red-500 border-red-500/30",
  medium: "bg-yellow-500/10 text-yellow-500 border-yellow-500/30",
  low:    "bg-green-500/10 text-green-500 border-green-500/30",
};

type ListTask = Omit<Task, "members"> & {
  members?: { user?: { id: string; name: string } | null }[];
  creator?: { id: string; name: string } | null;
};

// A project's tasks as a list. Click a task to open it. Read-only for archived projects.
export default function ProjectTaskList({ projectId, tasks, loading, onChanged, readOnly = false, canOpen }: {
  projectId: string;
  tasks: Task[];
  loading: boolean;
  onChanged: () => void;
  readOnly?: boolean;
  /** Which tasks can be opened (default: all) */
  canOpen?: (task: Task) => boolean;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [newTaskOpen, setNewTaskOpen] = useState(false);
  const [editTask, setEditTask] = useState<Task | null>(null);

  const list = tasks as unknown as ListTask[];
  const tabs: Filter[] = ["all", ...(list.some(t => t.status === "scheduled") ? ["scheduled" as Filter] : []),
    "pending", "in_progress", "overdue", "completed"];
  const count = (f: Filter) => f === "all" ? list.length : list.filter(t => t.status === f).length;
  const shown = filter === "all" ? list : list.filter(t => t.status === filter);

  return (
    <div className="bg-card border border-border rounded-xl overflow-hidden">
      {/* Header: filters + add */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3 border-b border-border">
        <div className="flex gap-1 overflow-x-auto">
          {tabs.map(f => (
            <button key={f} type="button" onClick={() => setFilter(f)}
              className={cn("px-3 py-2 text-sm font-medium whitespace-nowrap border-b-2 -mb-px transition-colors",
                filter === f ? "border-brand text-brand" : "border-transparent text-muted-foreground hover:text-foreground")}>
              {f === "all" ? "All" : STATUS_LABEL[f]}
              <span className="ml-1.5 text-xs opacity-60">{count(f)}</span>
            </button>
          ))}
        </div>
        {!readOnly && (
          <Button size="sm" className="bg-brand hover:bg-brand/90 text-white gap-1.5 h-7 text-xs mb-2" onClick={() => setNewTaskOpen(true)}>
            <Plus size={13} /> New task
          </Button>
        )}
      </div>

      {loading ? (
        <div className="divide-y divide-border/50">
          {[1, 2, 3].map(i => <div key={i} className="h-14 animate-pulse bg-muted/20" />)}
        </div>
      ) : shown.length === 0 ? (
        <div className="flex flex-col items-center py-12 gap-2 text-muted-foreground">
          <CheckSquare size={32} className="opacity-30" />
          <p className="text-sm">{list.length === 0 ? "No tasks in this project yet." : "No tasks with this status."}</p>
        </div>
      ) : (
        <div className="divide-y divide-border/50">
          {shown.map(task => {
            const people = [task.creator?.name, ...(task.members ?? []).map(m => m.user?.name)]
              .filter((n, i, all): n is string => !!n && all.indexOf(n) === i);
            const due = new Date(task.deadline + "T00:00:00");
            const dueSoon = (isPast(due) || isToday(due)) && task.status !== "completed";
            const opens = !readOnly && (!canOpen || canOpen(task as unknown as Task));
            return (
              <div
                key={task.id}
                onClick={opens ? () => setEditTask(task as unknown as Task) : undefined}
                className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3",
                  opens && "cursor-pointer hover:bg-muted/30 transition-colors")}
              >
                <div className="min-w-0 flex-1 basis-60">
                  <p className="text-sm font-medium truncate">{task.name}</p>
                  {people.length > 0 && <p className="text-xs text-muted-foreground truncate">{people.join(", ")}</p>}
                  {task.blocker && (
                    <p className="flex items-center gap-1 text-xs text-red-500 mt-0.5"><AlertTriangle size={11} /> {task.blocker}</p>
                  )}
                </div>
                <div className="flex items-center gap-1.5 w-28">
                  <Calendar size={12} className={dueSoon ? "text-red-500" : "text-muted-foreground"} />
                  <span className={cn("text-xs", dueSoon ? "text-red-500 font-medium" : "text-muted-foreground")}>{format(due, "MMM d, yyyy")}</span>
                </div>
                <span className={cn("text-[11px] border rounded-full px-2 py-0.5 capitalize", PRIORITY_STYLE[task.priority] ?? "")}>{task.priority}</span>
                <span className={cn("text-[11px] border rounded-full px-2 py-0.5 w-24 text-center", STATUS_STYLE[task.status] ?? "")}>
                  {STATUS_LABEL[task.status] ?? task.status}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {!readOnly && (
        <>
          <NewTaskModal
            open={newTaskOpen}
            defaultProjectId={projectId}
            onClose={() => setNewTaskOpen(false)}
            onCreated={() => { setNewTaskOpen(false); onChanged(); }}
          />
          <EditTaskModal
            open={!!editTask}
            task={editTask}
            onClose={() => setEditTask(null)}
            onUpdated={() => { setEditTask(null); onChanged(); }}
          />
        </>
      )}
    </div>
  );
}
