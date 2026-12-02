// "Scheduled" tasks: logged ahead of time with a future start date and not
// yet touched. They're private to the people on the task (not admins or super
// admins) until the start date arrives (then they move to In Progress) or
// someone moves them. See supabase/migrations/029 and 041.

import { format } from "date-fns";

export const SCHEDULED = "scheduled";

// Today's date in Lagos (where the team works), as "yyyy-MM-dd"
export function todayInLagos(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

// Status a brand-new task should get: Scheduled if it starts after today
export function initialStatusFor(startDate: string | null | undefined, fallback: string): string {
  return startDate && startDate > todayInLagos() ? SCHEDULED : fallback;
}

type TaskLike = {
  status: string;
  created_by: string;
  members?: { user?: { id: string } | null }[] | unknown;
};

// Is this person the creator or an assignee of the task?
export function isOnTask(task: TaskLike, userId: string) {
  if (task.created_by === userId) return true;
  const members = Array.isArray(task.members) ? task.members as { user?: { id: string } | null }[] : [];
  return members.some(m => m?.user?.id === userId);
}

// Drop other people's scheduled tasks (what admins and reports should see)
export function withoutOthersScheduled<T extends TaskLike>(tasks: T[], viewerId: string): T[] {
  return tasks.filter(t => t.status !== SCHEDULED || isOnTask(t, viewerId));
}

// Drop every scheduled task (team-wide numbers and reports)
export function withoutScheduled<T extends { status: string }>(tasks: T[]): T[] {
  return tasks.filter(t => t.status !== SCHEDULED);
}

export function startsLabel(startDate: string | null | undefined) {
  return startDate ? `Starts ${format(new Date(startDate + "T00:00:00"), "MMM d")}` : "Scheduled";
}
