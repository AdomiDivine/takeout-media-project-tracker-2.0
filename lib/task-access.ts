// Server-side checks for task routes that use the service-role client (which skips RLS).

import { NextResponse } from "next/server";
import { createClient as createServiceClient, type SupabaseClient } from "@supabase/supabase-js";
import { createClient as createUserClient } from "@/lib/supabase/server";
import { loadScope, loadScopedTask, taskInScope, type Scope } from "@/lib/scope";

export function serviceClient() {
  return createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

type Access = {
  supabase: SupabaseClient;
  userId: string;
  scope: Scope;
  /** created it, is on it, or (admins) it's in their SBUs */
  canSee: boolean;
  /** created it, or (admins) it's in their SBUs: can change who is on it */
  canManage: boolean;
};

// Who is calling, and what they may do with this task. Returns a response to send back on failure.
export async function taskAccess(taskId: string | null | undefined): Promise<Access | NextResponse> {
  const userSupabase = await createUserClient();
  const { data: { user }, error } = await userSupabase.auth.getUser();
  if (error || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!taskId) return NextResponse.json({ error: "Missing taskId" }, { status: 400 });

  const supabase = serviceClient();
  const [scope, task] = await Promise.all([loadScope(supabase, user.id), loadScopedTask(supabase, taskId)]);
  if (!task) return NextResponse.json({ error: "Task not found" }, { status: 404 });

  const isCreator = task.created_by === user.id;
  const isOnIt = (task.members ?? []).some(m => m.user?.id === user.id);
  const adminInScope = scope.isAdmin && taskInScope(scope, task);
  return {
    supabase, userId: user.id, scope,
    canSee: isCreator || isOnIt || adminInScope,
    canManage: isCreator || adminInScope,
  };
}
