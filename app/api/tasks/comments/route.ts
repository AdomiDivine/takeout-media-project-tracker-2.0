import { NextRequest, NextResponse } from "next/server";
import { taskAccess } from "@/lib/task-access";

// GET ?taskId= — a task's comments (only for people who can see the task)
export async function GET(req: NextRequest) {
  const taskId = req.nextUrl.searchParams.get("taskId");
  const access = await taskAccess(taskId);
  if (access instanceof NextResponse) return NextResponse.json([], { status: access.status });
  if (!access.canSee) return NextResponse.json([], { status: 403 });

  const { data, error } = await access.supabase
    .from("task_comments")
    .select("id, content, created_at, user:users(name)")
    .eq("task_id", taskId!)
    .order("created_at", { ascending: true });

  if (error) {
    console.error("[comments GET]", error);
    return NextResponse.json([], { status: 500 });
  }

  return NextResponse.json(data ?? []);
}

// POST { taskId, content } — add a comment (only on tasks you can see)
export async function POST(req: NextRequest) {
  try {
    const { taskId, content } = await req.json();
    if (!content?.trim()) return NextResponse.json({ error: "Missing fields" }, { status: 400 });

    const access = await taskAccess(taskId);
    if (access instanceof NextResponse) return access;
    if (!access.canSee) return NextResponse.json({ error: "You can't comment on this task" }, { status: 403 });

    const { error } = await access.supabase.from("task_comments").insert({
      task_id: taskId,
      user_id: access.userId,
      content: content.trim(),
    });

    if (error) {
      console.error("[comments POST]", error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    console.error("[comments POST]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
