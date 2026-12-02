import { NextRequest, NextResponse } from "next/server";
import { createClient as createServiceClient } from "@supabase/supabase-js";
import { createClient as createUserClient } from "@/lib/supabase/server";
import { loadScope, canSeePerson } from "@/lib/scope";

// POST { userId } — cancel an invite that hasn't been accepted (e.g. a mistyped email).
// Removes the account completely, so the email can be invited again.
// Admins can cancel members' invites; super admins anyone's.
export async function POST(req: NextRequest) {
  try {
    const userSupabase = await createUserClient();
    const { data: { user }, error: authError } = await userSupabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const supabase = createServiceClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const body = await req.json().catch(() => ({}));
    const userId = typeof body.userId === "string" ? body.userId : "";
    if (!userId) return NextResponse.json({ error: "Missing userId" }, { status: 400 });
    if (userId === user.id) return NextResponse.json({ error: "You can't cancel your own account" }, { status: 400 });

    const [{ data: caller }, { data: target }] = await Promise.all([
      supabase.from("users").select("role").eq("id", user.id).single(),
      supabase.from("users").select("id, name, email, role").eq("id", userId).single(),
    ]);
    if (!target) return NextResponse.json({ error: "User not found" }, { status: 404 });
    const allowed = caller?.role === "super_admin"
      || (caller?.role === "admin" && target.role === "member" && canSeePerson(await loadScope(supabase, user.id), target.id));
    if (!allowed) return NextResponse.json({ error: "You can't cancel this invite" }, { status: 403 });

    // Only for people who never finished joining: never removes a real, working account
    const { data: authData, error: getError } = await supabase.auth.admin.getUserById(userId);
    if (getError || !authData?.user) return NextResponse.json({ error: "Account not found" }, { status: 404 });
    const account = authData.user;
    const pending = !!account.invited_at && (account.app_metadata?.setup_pending === true || !account.last_sign_in_at);
    if (!pending) {
      return NextResponse.json({ error: `${target.name} has already joined, so their invite can't be cancelled.` }, { status: 400 });
    }

    const { error: deleteError } = await supabase.auth.admin.deleteUser(userId);
    if (deleteError) {
      console.error("[users/cancel-invite]", deleteError);
      return NextResponse.json({ error: deleteError.message }, { status: 500 });
    }

    await supabase.from("activity_log").insert({
      user_id: user.id,
      action: `Cancelled the invite to ${target.name} (${target.email})`,
    });

    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    console.error("[users/cancel-invite]", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "Unexpected error" }, { status: 500 });
  }
}
