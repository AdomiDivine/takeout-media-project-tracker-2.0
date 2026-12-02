import { NextRequest, NextResponse } from "next/server";
import { createClient as createServiceClient } from "@supabase/supabase-js";
import { createClient as createUserClient } from "@/lib/supabase/server";
import { loadScope, loadScopedTask, taskInScope } from "@/lib/scope";

export async function POST(req: NextRequest) {
  const userSupabase = await createUserClient();
  const { data: { user }, error: authError } = await userSupabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { taskId } = await req.json();
  if (!taskId) return NextResponse.json({ error: "taskId required" }, { status: 400 });

  const supabase = createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  const [task, scope] = await Promise.all([loadScopedTask(supabase, taskId), loadScope(supabase, user.id)]);
  if (!task) return NextResponse.json({ error: "Task not found" }, { status: 404 });

  // Admins can delete tasks in their SBUs; super admins any task
  const isAdmin = scope.isAdmin && taskInScope(scope, task);
  const isCreator = task.created_by === user.id;

  if (!isAdmin && !isCreator) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { error } = await supabase
    .from("tasks")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", taskId);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true });
}
