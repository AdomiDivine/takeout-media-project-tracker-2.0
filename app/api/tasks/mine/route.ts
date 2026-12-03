import { NextRequest, NextResponse } from "next/server";
import { createClient as createServiceClient } from "@supabase/supabase-js";
import { createClient as createUserClient } from "@/lib/supabase/server";
import { withoutOthersScheduled } from "@/lib/task-scheduling";
import { loadScope, taskInScope, canSeeProject } from "@/lib/scope";

export async function GET(req: NextRequest) {
  try {
    // Identify the calling user via their session cookie
    const userSupabase = await createUserClient();
    const { data: { user }, error: authError } = await userSupabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json([], { status: 401 });
    }

    // Service role client — bypasses all RLS
    const supabase = createServiceClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    // Scheduled tasks whose start date has arrived move to In Progress (backup for the nightly job;
    // harmless if migration 029 has not been run yet)
    await supabase.rpc("activate_scheduled_tasks");

    const projectId = req.nextUrl.searchParams.get("projectId");

    // Super admins: everything. Admins: their own work + their SBUs. Members: their own work.
    const scope = await loadScope(supabase, user.id);
    const isAdmin = scope.isAdmin;

    // A project's manager sees every task in it (on that project's page)
    let managesProject = false;
    if (projectId) {
      const { data: proj } = await supabase.from("projects").select("team_lead_id").eq("id", projectId).maybeSingle();
      managesProject = !!proj?.team_lead_id && proj.team_lead_id === user.id;
    }

    let query = supabase
      .from("tasks")
      .select("*, members:task_members(user:users(*)), project:projects(*), creator:users!created_by(id,name)")
      .is("deleted_at", null)
      .order("created_at", { ascending: false });

    if (projectId) {
      query = query.eq("project_id", projectId);
    }

    // Non-admins only see tasks they created or are assigned to (except their own project's page)
    if (!isAdmin && !managesProject) {
      const { data: assignments } = await supabase
        .from("task_members")
        .select("task_id")
        .eq("user_id", user.id);

      const assignedIds = (assignments ?? []).map((a: any) => a.task_id);

      if (assignedIds.length > 0) {
        query = query.or(`created_by.eq.${user.id},id.in.(${assignedIds.join(",")})`);
      } else {
        query = query.eq("created_by", user.id);
      }
    }

    const { data, error } = await query;
    if (error) {
      console.error("[tasks/mine]", error);
      return NextResponse.json([], { status: 500 });
    }

    // Private projects' tasks stay inside their SBU
    const allowed = (data ?? []).filter(t => canSeeProject(scope, t.project));
    // Admins only see their SBUs (plus tasks they're on). Nobody sees someone else's
    // scheduled task: only the people on it, until its start date.
    const visible = withoutOthersScheduled(
      isAdmin && !managesProject ? allowed.filter(t => taskInScope(scope, t)) : allowed,
      user.id,
    );
    return NextResponse.json(visible);
  } catch (err: any) {
    console.error("[tasks/mine] unexpected error:", err);
    return NextResponse.json([], { status: 500 });
  }
}
