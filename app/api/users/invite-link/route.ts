import { NextRequest, NextResponse } from "next/server";
import { createClient as createServiceClient } from "@supabase/supabase-js";
import { createClient as createUserClient } from "@/lib/supabase/server";
import { pendingInviteFor, freshInviteLink } from "@/lib/invite-link";
import { appUrl } from "@/lib/app-url";

// POST { userId } — make a fresh invite link and give it to the admin to send
// themselves (e.g. on WhatsApp) when the invite email isn't arriving.
// Same rules as "Resend invite". Any earlier link for this person stops working.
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
    const { target } = check;

    const link = await freshInviteLink(supabase, target, appUrl(req.nextUrl.origin));
    if ("error" in link) return NextResponse.json({ error: link.error }, { status: 500 });

    await supabase.from("activity_log").insert({
      user_id: user.id,
      action: `Copied an invite link for ${target.name} (${target.email})`,
    });

    return NextResponse.json({ url: link.url });
  } catch (err: unknown) {
    console.error("[users/invite-link]", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "Unexpected error" }, { status: 500 });
  }
}
