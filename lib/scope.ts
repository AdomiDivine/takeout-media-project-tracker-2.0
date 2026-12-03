// Who a signed-in person can see and manage (SBU access, migration 035).
//   super_admin: everyone and everything.
//   admin: themselves + the people in the SBU(s) they are SBU Manager of.
//   member: themselves.
// Works with the browser client (users and brands are readable by everyone)
// and with the server's service-role client.

import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchLedSbuIds } from "@/lib/sbu-leaders";

export interface Scope {
  userId: string;
  role: string;
  isSuperAdmin: boolean;
  /** admin or super admin */
  isAdmin: boolean;
  /** SBUs this person leads (super admins: every SBU) */
  sbuIds: string[];
  /** The SBU this person belongs to */
  ownSbuId: string | null;
  /** People they can see; null means everyone (super admin) */
  peopleIds: Set<string> | null;
}

export async function loadScope(supabase: SupabaseClient, userId: string): Promise<Scope> {
  const { data: me } = await supabase.from("users").select("*").eq("id", userId).maybeSingle();
  const role: string = me?.role ?? "member";
  const ownSbuId: string | null = me?.brand_id ?? null;

  if (role === "super_admin") {
    const { data: all } = await supabase.from("brands").select("id");
    return { userId, role, isSuperAdmin: true, isAdmin: true, sbuIds: (all ?? []).map(b => b.id), ownSbuId, peopleIds: null };
  }

  if (role === "admin") {
    const sbuIds = await fetchLedSbuIds(supabase, userId);
    const peopleIds = new Set<string>([userId]);
    if (sbuIds.length > 0) {
      const { data: people } = await supabase.from("users").select("*").in("brand_id", sbuIds);
      (people ?? []).forEach(p => peopleIds.add(p.id));
    }
    return { userId, role, isSuperAdmin: false, isAdmin: true, sbuIds, ownSbuId, peopleIds };
  }

  return { userId, role, isSuperAdmin: false, isAdmin: false, sbuIds: [], ownSbuId, peopleIds: new Set([userId]) };
}

export function canSeePerson(scope: Scope, personId: string | null | undefined) {
  if (!personId) return false;
  return scope.peopleIds === null || scope.peopleIds.has(personId);
}

export function canManageSbu(scope: Scope, sbuId: string | null | undefined) {
  if (scope.isSuperAdmin) return true;
  return !!sbuId && scope.sbuIds.includes(sbuId);
}

/** A task as returned with its project and members joined */
interface ScopedTask {
  created_by: string;
  project?: { brand_id?: string | null; is_private?: boolean | null; created_by?: string | null; team_lead_id?: string | null } | null;
  members?: { user?: { id: string } | null }[] | null;
}

/**
 * Can this person see/manage the task? A task belongs to the SBUs of the people
 * doing it (who made it and who is on it), not to the SBU its project is under:
 * Divine (Design Teem) logging work on a Takeout Media project shows under Design Teem.
 */
export function taskInScope(scope: Scope, task: ScopedTask) {
  if (scope.isSuperAdmin) return true;
  if (canSeePerson(scope, task.created_by)) return true;
  return (task.members ?? []).some(m => canSeePerson(scope, m.user?.id));
}

/** Server: load a task with what taskInScope needs */
export async function loadScopedTask(supabase: SupabaseClient, taskId: string) {
  const { data } = await supabase
    .from("tasks")
    .select("id, created_by, deleted_at, project:projects(*), members:task_members(user:users(id))")
    .eq("id", taskId)
    .maybeSingle();
  return data as (ScopedTask & { id: string; deleted_at: string | null }) | null;
}

/** Projects shown on the Projects/Archive pages: their SBU(s), ones they made or lead, and ones in no SBU */
export function projectInScope(
  scope: Scope,
  project: { brand_id?: string | null; created_by?: string | null; team_lead_id?: string | null },
) {
  if (scope.isSuperAdmin) return true;
  if (!project.brand_id) return true;
  if (project.brand_id === scope.ownSbuId || scope.sbuIds.includes(project.brand_id)) return true;
  return project.created_by === scope.userId || project.team_lead_id === scope.userId;
}

/** Private projects (migration 038) are only visible inside their SBU, to its leaders and to super admins */
export function canSeeProject(
  scope: Scope,
  project: { is_private?: boolean | null; brand_id?: string | null; created_by?: string | null; team_lead_id?: string | null } | null | undefined,
) {
  if (!project || !project.is_private) return true;
  if (scope.isSuperAdmin || project.created_by === scope.userId || project.team_lead_id === scope.userId) return true;
  return !!project.brand_id && (project.brand_id === scope.ownSbuId || scope.sbuIds.includes(project.brand_id));
}

/** Super admins, or the leaders of the project's SBU (they also pick its project manager) */
export function isAdminForProject(scope: Scope, project: { brand_id?: string | null }) {
  if (scope.isSuperAdmin) return true;
  return scope.role === "admin" && !!project.brand_id && scope.sbuIds.includes(project.brand_id);
}

/** Edit, archive or restore a project: its admins and its project manager (matches the database rules) */
export function canEditProject(scope: Scope, project: { brand_id?: string | null; team_lead_id?: string | null }) {
  return isAdminForProject(scope, project) || (!!project.team_lead_id && project.team_lead_id === scope.userId);
}

/** Delete a project: super admins and the leaders of its SBU only */
export function canDeleteProject(scope: Scope, project: { brand_id?: string | null }) {
  return isAdminForProject(scope, project);
}
