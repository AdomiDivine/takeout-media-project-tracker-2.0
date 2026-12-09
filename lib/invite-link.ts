// Shared by "Resend invite" and "Copy invite link": who may do it, and a fresh link.

import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadScope, canSeePerson } from "@/lib/scope";

type Target = { id: string; name: string; email: string; role: string; brand_id?: string | null };

/**
 * The person must still be joining, and the caller must be allowed:
 * super admins for anyone, admins for members of their own SBU(s).
 * Returns the caller and the person, or a response to send back.
 */
export async function pendingInviteFor(supabase: SupabaseClient, callerId: string, userId: string)
  : Promise<{ caller: { role: string; name: string } | null; target: Target } | NextResponse> {
  if (!userId) return NextResponse.json({ error: "Missing userId" }, { status: 400 });

  const [{ data: caller }, { data: target }] = await Promise.all([
    supabase.from("users").select("role, name").eq("id", callerId).single(),
    supabase.from("users").select("*").eq("id", userId).single(),
  ]);
  if (!target) return NextResponse.json({ error: "User not found" }, { status: 404 });
  const allowed = caller?.role === "super_admin"
    || (caller?.role === "admin" && target.role === "member" && canSeePerson(await loadScope(supabase, callerId), target.id));
  if (!allowed) return NextResponse.json({ error: "You can't do this for this person's invite" }, { status: 403 });

  const { data: authData, error: getError } = await supabase.auth.admin.getUserById(userId);
  if (getError || !authData?.user) return NextResponse.json({ error: "Account not found" }, { status: 404 });
  const account = authData.user;
  const pending = !!account.invited_at && (account.app_metadata?.setup_pending === true || !account.last_sign_in_at);
  if (!pending) {
    return NextResponse.json({ error: `${target.name} has already joined. They can log in, or use "Forgot password".` }, { status: 400 });
  }
  return { caller, target: target as Target };
}

/**
 * A fresh one-time link to the setup page. Any earlier link for this person stops working.
 * Returns the link, or an error message.
 */
export async function freshInviteLink(supabase: SupabaseClient, target: Target, origin: string)
  : Promise<{ url: string } | { error: string }> {
  // "invite" works while they've never opened a link; once their email is
  // confirmed Supabase refuses it, so fall back to a sign-in link.
  let otpType: "invite" | "email" = "invite";
  let { data: link, error: linkError } = await supabase.auth.admin.generateLink({ type: "invite", email: target.email });
  if (linkError || !link?.properties?.hashed_token) {
    otpType = "email";
    ({ data: link, error: linkError } = await supabase.auth.admin.generateLink({ type: "magiclink", email: target.email }));
  }
  if (linkError || !link?.properties?.hashed_token) {
    console.error("[invite-link]", linkError);
    return { error: linkError?.message ?? "Could not create a new link" };
  }

  // Keep sending them to the setup page until they finish it
  await supabase.auth.admin.updateUserById(target.id, { app_metadata: { setup_pending: true } });

  const url = `${origin}/accept-invite?token_hash=${encodeURIComponent(link.properties.hashed_token)}`
    + (otpType === "email" ? "&type=email" : "")
    + (target.role === "member" ? "&member=1" : "")
    + (target.brand_id ? "&placed=1" : "");
  return { url };
}
