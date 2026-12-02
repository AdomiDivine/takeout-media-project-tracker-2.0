import { NextRequest, NextResponse } from "next/server";
import { taskAccess } from "@/lib/task-access";
import { canSeePerson } from "@/lib/scope";
import { fetchLeaderIds } from "@/lib/sbu-leaders";

// POST { taskId, userIds } — put people on a task.
// The task's creator, admins (for tasks in their SBUs) and super admins can do this.
// Only members can be put on a task (super admins can add anyone). Admins can only add
// people in their own SBU(s). Tasks in a private project: only that SBU's people.
export async function POST(req: NextRequest) {
  try {
    const { taskId, userIds } = await req.json();
    if (!Array.isArray(userIds) || userIds.length === 0) {
      return NextResponse.json({ error: "Missing userIds" }, { status: 400 });
    }

    const access = await taskAccess(taskId);
    if (access instanceof NextResponse) return access;
    if (!access.canManage) return NextResponse.json({ error: "You can't change who is on this task" }, { status: 403 });

    const { scope, supabase, project } = access;
    if (scope.role === "admin") {
      const outside = (userIds as string[]).filter(id => !canSeePerson(scope, id));
      if (outside.length > 0) {
        return NextResponse.json({ error: "Admins can only add people from their own SBU" }, { status: 403 });
      }
    }

    const { data: targets } = await supabase.from("users").select("*").in("id", userIds as string[]);
    if (!scope.isSuperAdmin && (targets ?? []).some(u => u.role !== "member")) {
      return NextResponse.json({ error: "Only members can be added to a task" }, { status: 403 });
    }
    if (project?.is_private && project.brand_id) {
      const leaderIds = await fetchLeaderIds(supabase, project.brand_id);
      const outsiders = (targets ?? []).filter(u => u.brand_id !== project.brand_id && !leaderIds.includes(u.id));
      if (outsiders.length > 0) {
        return NextResponse.json({
          error: `This task is in a private project, so only people in its SBU can be added (not ${outsiders.map(u => u.name).join(", ")}).`,
        }, { status: 403 });
      }
    }

    const rows = (userIds as string[]).map((userId: string) => ({ task_id: taskId, user_id: userId }));
    const { error } = await supabase
      .from("task_members")
      .upsert(rows, { onConflict: "task_id,user_id", ignoreDuplicates: true });

    if (error) {
      console.error("[assign]", error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

// DELETE { taskId, userId } — take someone off a task (same people as above, or yourself)
export async function DELETE(req: NextRequest) {
  try {
    const { taskId, userId } = await req.json();
    if (!userId) return NextResponse.json({ error: "Missing userId" }, { status: 400 });

    const access = await taskAccess(taskId);
    if (access instanceof NextResponse) return access;
    if (!access.canManage && userId !== access.userId) {
      return NextResponse.json({ error: "You can't change who is on this task" }, { status: 403 });
    }

    const { error } = await access.supabase
      .from("task_members")
      .delete()
      .eq("task_id", taskId)
      .eq("user_id", userId);

    if (error) {
      console.error("[unassign]", error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
