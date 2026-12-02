import { NextRequest, NextResponse } from "next/server";
import { createClient as createServiceClient } from "@supabase/supabase-js";
import { createClient as createUserClient } from "@/lib/supabase/server";
import { loadScope, canSeePerson } from "@/lib/scope";
import { sendEmail } from "@/lib/email";
import { inviteEmail } from "@/lib/invite-email";

// POST { userId } — email a fresh invite link to someone who hasn't finished joining
// (their old link expired, was already used, or got lost).
// Admins can resend to members; super admins to anyone.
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

    const [{ data: caller }, { data: target }] = await Promise.all([
      supabase.from("users").select("role, name").eq("id", user.id).single(),
      supabase.from("users").select("*").eq("id", userId).single(),
    ]);
    if (!target) return NextResponse.json({ error: "User not found" }, { status: 404 });
    const allowed = caller?.role === "super_admin"
      || (caller?.role === "admin" && target.role === "member" && canSeePerson(await loadScope(supabase, user.id), target.id));
    if (!allowed) return NextResponse.json({ error: "You can't resend this invite" }, { status: 403 });

    // Only for people who haven't finished joining
    const { data: authData, error: getError } = await supabase.auth.admin.getUserById(userId);
    if (getError || !authData?.user) return NextResponse.json({ error: "Account not found" }, { status: 404 });
    const account = authData.user;
    const pending = !!account.invited_at && (account.app_metadata?.setup_pending === true || !account.last_sign_in_at);
    if (!pending) {
      return NextResponse.json({ error: `${target.name} has already joined. They can log in, or use "Forgot password".` }, { status: 400 });
    }

    // A fresh one-time link. "invite" works while they've never opened a link;
    // once their email is confirmed Supabase refuses it, so fall back to a sign-in link.
    let otpType: "invite" | "email" = "invite";
    let { data: link, error: linkError } = await supabase.auth.admin.generateLink({ type: "invite", email: target.email });
    if (linkError || !link?.properties?.hashed_token) {
      otpType = "email";
      ({ data: link, error: linkError } = await supabase.auth.admin.generateLink({ type: "magiclink", email: target.email }));
    }
    if (linkError || !link?.properties?.hashed_token) {
      console.error("[users/resend-invite]", linkError);
      return NextResponse.json({ error: linkError?.message ?? "Could not create a new link" }, { status: 500 });
    }

    // Keep sending them to the setup page until they finish it
    await supabase.auth.admin.updateUserById(userId, { app_metadata: { setup_pending: true } });

    const acceptUrl = `${req.nextUrl.origin}/accept-invite?token_hash=${encodeURIComponent(link.properties.hashed_token)}`
      + (otpType === "email" ? "&type=email" : "")
      + (target.role === "member" ? "&member=1" : "")
      + (target.brand_id ? "&placed=1" : "");

    try {
      await sendEmail({ to: target.email, ...inviteEmail({ name: target.name, inviterName: caller?.name ?? null, acceptUrl, resend: true }) });
    } catch (mailErr) {
      console.error("[users/resend-invite] email failed", mailErr);
      return NextResponse.json({ error: "Couldn't send the email. Check the Gmail settings and try again." }, { status: 500 });
    }

    await supabase.from("activity_log").insert({
      user_id: user.id,
      action: `Resent the invite to ${target.name} (${target.email})`,
    });

    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    console.error("[users/resend-invite]", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "Unexpected error" }, { status: 500 });
  }
}
