import { NextRequest, NextResponse } from "next/server";
import { taskAccess } from "@/lib/task-access";

// GET ?taskId= — the people on a task (only for people who can see the task)
export async function GET(req: NextRequest) {
  const access = await taskAccess(req.nextUrl.searchParams.get("taskId"));
  if (access instanceof NextResponse) return NextResponse.json([], { status: access.status });
  if (!access.canSee) return NextResponse.json([], { status: 403 });

  const { data, error } = await access.supabase
    .from("task_members")
    .select("user:users(*)")
    .eq("task_id", req.nextUrl.searchParams.get("taskId")!);

  if (error) return NextResponse.json([], { status: 500 });

  const members = (data ?? []).map((r: any) => r.user).filter(Boolean);
  return NextResponse.json(members);
}
