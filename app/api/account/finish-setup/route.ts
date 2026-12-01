import { NextResponse } from "next/server";
import { createClient as createServiceClient } from "@supabase/supabase-js";
import { createClient as createUserClient } from "@/lib/supabase/server";

// POST — an invited person has set their password and profile on /accept-invite.
// Clears the "setup pending" mark so the app stops sending them back there.
// (The mark lives in app_metadata, which only the server can change.)
export async function POST() {
  try {
    const userSupabase = await createUserClient();
    const { data: { user }, error } = await userSupabase.auth.getUser();
    if (error || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const admin = createServiceClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );
    const { error: updateError } = await admin.auth.admin.updateUserById(user.id, {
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
