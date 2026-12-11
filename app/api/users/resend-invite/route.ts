import { NextRequest, NextResponse } from "next/server";
import { createClient as createServiceClient } from "@supabase/supabase-js";
import { createClient as createUserClient } from "@/lib/supabase/server";
import { sendEmail } from "@/lib/email";
import { inviteEmail } from "@/lib/invite-email";
import { pendingInviteFor, freshInviteLink } from "@/lib/invite-link";
import { appUrl } from "@/lib/app-url";

// POST { userId } — email a fresh invite link to someone who hasn't finished joining
// (their old link expired, was already used, or got lost).
// Admins can resend to members of their SBU(s); super admins to anyone.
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
    const check = await pendingInviteFor(supabase, user.id, typeof body.userId === "string" ? body.userId : "");
    if (check instanceof NextResponse) return check;
    const { caller, target } = check;

    const link = await freshInviteLink(supabase, target, appUrl(req.nextUrl.origin));
    if ("error" in link) return NextResponse.json({ error: link.error }, { status: 500 });

    try {
      await sendEmail({ to: target.email, ...inviteEmail({ name: target.name, inviterName: caller?.name ?? null, acceptUrl: link.url, resend: true }) });
    } catch (mailErr) {
      console.error("[users/resend-invite] email failed", mailErr);
      return NextResponse.json({ error: "Couldn't send the email. Check the email settings in Vercel and try again." }, { status: 500 });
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
