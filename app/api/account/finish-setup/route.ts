import { NextRequest, NextResponse } from "next/server";
import { createClient as createServiceClient } from "@supabase/supabase-js";
import { createClient as createUserClient } from "@/lib/supabase/server";

// Same rule as components/ui/password-field.tsx
const MIN_PASSWORD_LENGTH = 8;

// POST { password? } — an invited person has filled in /accept-invite.
// Saves their password and clears the "setup pending" mark so the app stops
// sending them back there. (The mark lives in app_metadata, which only the
// server can change.) The password is saved here rather than from the browser
// because Supabase's own password-change call can time out after saving.
export async function POST(req: NextRequest) {
  try {
    const userSupabase = await createUserClient();
    const { data: { user }, error } = await userSupabase.auth.getUser();
    if (error || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const password = typeof body.password === "string" ? body.password : undefined;
    if (password !== undefined) {
      // Only while they're still setting up (otherwise use Settings → change password)
      if (user.app_metadata?.setup_pending !== true) {
        return NextResponse.json({ error: "Your account is already set up." }, { status: 400 });
      }
      if (password.length < MIN_PASSWORD_LENGTH || password.length > 72) {
        return NextResponse.json({ error: `Password must be ${MIN_PASSWORD_LENGTH} to 72 characters.` }, { status: 400 });
      }
    }

    const admin = createServiceClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );
    const { error: updateError } = await admin.auth.admin.updateUserById(user.id, {
      ...(password !== undefined ? { password } : {}),
      app_metadata: { setup_pending: false },
    });
    if (updateError) {
      console.error("[account/finish-setup]", updateError);
      return NextResponse.json({ error: updateError.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    console.error("[account/finish-setup]", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "Unexpected error" }, { status: 500 });
  }
}
