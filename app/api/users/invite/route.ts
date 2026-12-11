import { NextRequest, NextResponse } from "next/server";
import { createClient as createServiceClient, type SupabaseClient } from "@supabase/supabase-js";
import { createClient as createUserClient } from "@/lib/supabase/server";
import { sendEmail } from "@/lib/email";
import { inviteEmail } from "@/lib/invite-email";
import { loadScope } from "@/lib/scope";
import { appUrl } from "@/lib/app-url";

// POST { email, name, role, sbuId? } — invite someone to TM Workroom.
// Admins can invite members into the SBU(s) they manage; super admins can invite
// anyone into any SBU (or none) and can also invite admins.
// Creates the account (no password yet) and emails a link to /accept-invite,
// where they set their password.
export async function POST(req: NextRequest) {
  try {
    const userSupabase = await createUserClient();
    const { data: { user }, error: authError } = await userSupabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const supabase = createServiceClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const { data: caller } = await supabase.from("users").select("role, name").eq("id", user.id).single();
    const callerRole = caller?.role ?? "";
    if (!["super_admin", "admin"].includes(callerRole)) {
      return NextResponse.json({ error: "Only admins can invite people" }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const role = body.role === "admin" ? "admin" : "member";

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: "Enter a valid email address" }, { status: 400 });
    }
    if (!name) return NextResponse.json({ error: "Enter their name" }, { status: 400 });
    if (role === "admin" && callerRole !== "super_admin") {
      return NextResponse.json({ error: "Only super admins can invite admins" }, { status: 403 });
    }

    // Which SBU they join. Admins: one they manage (their only one if they have just one).
    let sbuId = typeof body.sbuId === "string" && body.sbuId ? body.sbuId : null;
    if (callerRole === "admin") {
      const scope = await loadScope(supabase, user.id);
      if (!sbuId && scope.sbuIds.length === 1) sbuId = scope.sbuIds[0];
      if (!sbuId) return NextResponse.json({ error: "Choose which SBU they're joining" }, { status: 400 });
      if (!scope.sbuIds.includes(sbuId)) {
        return NextResponse.json({ error: "You can only invite people into SBUs you manage" }, { status: 403 });
      }
    } else if (sbuId) {
      const { data: sbu } = await supabase.from("brands").select("id").eq("id", sbuId).maybeSingle();
      if (!sbu) return NextResponse.json({ error: "That SBU doesn't exist" }, { status: 400 });
    }

    const { data: existing } = await supabase.from("users").select("id").eq("email", email).maybeSingle();
    if (existing) {
      return NextResponse.json({ error: "Someone with this email already has an account" }, { status: 409 });
    }

    // Creates the auth user (which adds their public.users row) and returns a one-time token
    const createLink = () => supabase.auth.admin.generateLink({
      type: "invite",
      email,
      options: { data: { name } },
    });
    let { data: link, error: linkError } = await createLink();

    // A login left behind after someone's profile was deleted (e.g. in the Supabase
    // Table Editor) still holds the email. It can't be used without a profile, so
    // remove it and try again.
    if (linkError && /already (been )?registered|already exists/i.test(linkError.message)) {
      const leftover = await findAuthUserByEmail(supabase, email);
      if (leftover) {
        const { data: profile } = await supabase.from("users").select("id").eq("id", leftover.id).maybeSingle();
        if (!profile) {
          const { error: delError } = await supabase.auth.admin.deleteUser(leftover.id);
          if (!delError) ({ data: link, error: linkError } = await createLink());
        }
      }
    }
    if (linkError || !link?.user) {
      console.error("[users/invite]", linkError);
      return NextResponse.json({ error: linkError?.message ?? "Could not create invite" }, { status: 500 });
    }

    if (role === "admin") {
      await supabase.from("users").update({ role: "admin" }).eq("id", link.user.id);
    }
    if (sbuId) {
      // Placed in their SBU now, so they aren't asked to pick one when they join
      const { error: sbuError } = await supabase.from("users").update({ brand_id: sbuId }).eq("id", link.user.id);
      if (sbuError) console.error("[users/invite] couldn't set SBU", sbuError);
    }

    // Until they finish /accept-invite (password, photo...), the app keeps sending them back there
    await supabase.auth.admin.updateUserById(link.user.id, { app_metadata: { setup_pending: true } });

    // member=1 tells the page to ask for gender (admins aren't asked)
    const acceptUrl = `${appUrl(req.nextUrl.origin)}/accept-invite?token_hash=${encodeURIComponent(link.properties.hashed_token)}`
      + (role === "member" ? "&member=1" : "")
      + (sbuId ? "&placed=1" : ""); // already in an SBU: don't ask them to pick one
    try {
      await sendEmail({ to: email, ...inviteEmail({ name, inviterName: caller?.name ?? null, acceptUrl }) });
    } catch (mailErr) {
      // Don't leave a half-created account behind if the email couldn't be sent
      console.error("[users/invite] email failed", mailErr);
      await supabase.auth.admin.deleteUser(link.user.id);
      return NextResponse.json({ error: "Couldn't send the invite email. Check the email settings in Vercel and try again." }, { status: 500 });
    }

    await supabase.from("activity_log").insert({
      user_id: user.id,
      action: `Invited ${name} (${email}) as ${role === "admin" ? "an admin" : "a member"}`,
    });

    return NextResponse.json({ ok: true });
  } catch (err: unknown) {
    console.error("[users/invite]", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "Unexpected error" }, { status: 500 });
  }
}

// Look up a login by email (the admin API has no direct lookup, so page through)
async function findAuthUserByEmail(supabase: SupabaseClient, email: string) {
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error || !data) return null;
    const match = data.users.find(u => u.email?.toLowerCase() === email);
    if (match) return match;
    if (data.users.length < 200) return null;
  }
  return null;
}
