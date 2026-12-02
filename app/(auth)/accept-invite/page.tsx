"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { CheckCircle } from "lucide-react";
import { AvatarPicker, uploadAvatarForCurrentUser } from "@/components/ui/avatar-picker";
import { PasswordInput, PasswordMatch, PasswordStrength, isPasswordAcceptable, MIN_PASSWORD_LENGTH } from "@/components/ui/password-field";
import { GenderChoice } from "@/components/ui/gender-choice";
import { saveMyGender, type Gender } from "@/lib/gender";
import { SbuSelect } from "@/components/ui/sbu-select";
import { fetchSbus, saveMySbu, type Sbu } from "@/lib/sbu";

// Landing page for the link in an invite email (/accept-invite?token_hash=...).
// The one-time token is only used when the person submits, so email link
// scanners that open the URL in advance can't use it up.
export default function AcceptInvitePage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [gender, setGender] = useState<Gender | null>(null);
  // Members pick their SBU here (admins are placed by being made an SBU's manager)
  const [sbus, setSbus] = useState<Sbu[]>([]);
  const [sbuId, setSbuId] = useState("");
  useEffect(() => { fetchSbus().then(setSbus).catch(() => {}); }, []);
  // Invite links for members carry ?member=1 (admins aren't asked for gender)
  const [isMemberInvite, setIsMemberInvite] = useState(false);
  // True when they already opened their invite (signed in) but haven't finished setting up
  const [resuming, setResuming] = useState(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setIsMemberInvite(params.get("member") === "1");
    (async () => {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      if (user.app_metadata?.setup_pending === true) {
        setResuming(true);
        const { data: profile } = await supabase.from("users").select("role").eq("id", user.id).maybeSingle();
        if (profile) setIsMemberInvite(profile.role === "member");
      } else if (!params.get("token_hash")) {
        // Already set up and no invite in the link: nothing to do here
        router.replace("/dashboard");
      }
    })();
  }, [router]);
  const [triedSubmit, setTriedSubmit] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setTriedSubmit(true);
    if (!photo) { setError("Please add a profile photo."); return; }
    if (isMemberInvite && sbus.length > 0 && !sbuId) { setError("Please choose your SBU."); return; }
    if (isMemberInvite && !gender) { setError("Please choose your gender."); return; }
    if (!isPasswordAcceptable(password)) { setError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`); return; }
    if (password !== confirm) { setError("Passwords do not match."); return; }

    const params = new URLSearchParams(window.location.search);
    const tokenHash = params.get("token_hash");
    // Resent invites for people whose email is already confirmed use a sign-in link
    const otpType = params.get("type") === "email" ? "email" : "invite";
    if (!resuming && !tokenHash) { setError("This invite link is incomplete. Open the link from your email again."); return; }

    setError("");
    setLoading(true);
    const supabase = createClient();

    // The one-time link signs them in; skip it if that already happened
    if (!resuming) {
      const { error: verifyError } = await supabase.auth.verifyOtp({ token_hash: tokenHash!, type: otpType });
      if (verifyError) {
        console.error("[accept-invite] link check failed:", verifyError.code, verifyError.message);
        setLoading(false);
        setError(
          "This invite link has expired or has already been used, so nothing was saved. " +
          "Invite links only work once and stop working after a while. " +
          "Ask an admin to click \"Resend invite\" next to your name on the Members page, then use the link in the new email."
        );
        return;
      }
      setResuming(true); // if a later step fails, trying again won't need the link
    }

    // Supabase's login server sometimes times out here (the error then reads "{}"): try once more
    let { data: updated, error: updateError } = await supabase.auth.updateUser({ password });
    if (updateError && isServerHiccup(updateError)) {
      console.error("[accept-invite] password save failed, retrying:", updateError.status, updateError.message);
      await new Promise(r => setTimeout(r, 1500));
      ({ data: updated, error: updateError } = await supabase.auth.updateUser({ password }));
    }
    if (updateError) {
      console.error("[accept-invite] password save failed:", updateError.status, updateError.code, updateError.message);
      setLoading(false);
      setError(isServerHiccup(updateError)
        ? "We couldn't save your password because the login server didn't respond. Your link still works: please press \"Create my account\" again in a minute."
        : updateError.message);
      return;
    }

    // Save their role and photo on the profile
    if (updated.user) await supabase.from("users").update({ job_title: jobTitle.trim() }).eq("id", updated.user.id);
    try { await uploadAvatarForCurrentUser(photo); } catch { /* they can add it later in Settings */ }
    if (isMemberInvite && gender) await saveMyGender(gender).catch(() => {});
    if (isMemberInvite && sbuId) await saveMySbu(sbuId).catch(() => {});

    // Setup finished: let them into the app
    const finish = await fetch("/api/account/finish-setup", { method: "POST" });
    if (!finish.ok) { setLoading(false); setError("Your password is saved, but we couldn't finish setting up. Please try again."); return; }
    await supabase.auth.refreshSession();
    setLoading(false);

    setDone(true);
    setTimeout(() => { router.push("/dashboard"); router.refresh(); }, 2000);
  }

  if (done) {
    return (
      <Card className="border-border bg-card">
        <CardHeader className="text-center">
          <div className="flex justify-center mb-3">
            <div className="w-12 h-12 rounded-full bg-green-500/10 flex items-center justify-center">
              <CheckCircle size={24} className="text-green-500" />
            </div>
          </div>
          <CardTitle className="text-xl">You&apos;re all set!</CardTitle>
          <CardDescription>Your account is ready. Taking you to your dashboard…</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <Card className="border-border bg-card">
      <CardHeader>
        <CardTitle className="text-xl">Welcome to TM Workroom</CardTitle>
        <CardDescription>
          {resuming
            ? "You're almost in. Finish setting up your account to continue."
            : "You've been invited to the team. Add a photo, your role and a password to finish setting up your account."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label>Profile photo</Label>
            <AvatarPicker value={photo} onChange={setPhoto} invalid={triedSubmit} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="job-title">Your role</Label>
            <Input id="job-title" placeholder="e.g. Graphic Designer" value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)} required autoComplete="organization-title" />
          </div>
          {isMemberInvite && sbus.length > 0 && (
            <div className="space-y-2">
              <Label htmlFor="sbu">SBU you&apos;re joining</Label>
              <SbuSelect id="sbu" value={sbuId} onChange={setSbuId} sbus={sbus} invalid={triedSubmit} />
            </div>
          )}
          {isMemberInvite && (
            <div className="space-y-2">
              <Label>Gender</Label>
              <GenderChoice value={gender} onChange={setGender} invalid={triedSubmit} />
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <PasswordInput id="password" placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
              value={password} onChange={(e) => setPassword(e.target.value)}
              required autoComplete="new-password" />
            <PasswordStrength password={password} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="confirm">Confirm password</Label>
            <PasswordInput id="confirm" placeholder="Repeat your password"
              value={confirm} onChange={(e) => setConfirm(e.target.value)}
              required autoComplete="new-password" />
            <PasswordMatch password={password} confirm={confirm} />
          </div>
          {error && <p className="text-sm text-status-overdue">{error}</p>}
          <Button type="submit" className="w-full bg-brand hover:bg-brand/90 text-white" disabled={loading}>
            {loading ? "Setting up…" : "Create my account"}
          </Button>
        </form>
      </CardContent>
      <CardFooter className="justify-center">
        {resuming ? (
          <p className="text-xs text-muted-foreground">
            Not you?{" "}
            <button type="button" className="text-brand hover:underline"
              onClick={async () => { await createClient().auth.signOut(); router.replace("/login"); router.refresh(); }}>
              Log out
            </button>
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">
            Already set up? <Link href="/login" className="text-brand hover:underline">Log in</Link>
          </p>
        )}
      </CardFooter>
    </Card>
  );
}

// A timeout or server error from Supabase's login server (not a problem with what they typed)
function isServerHiccup(err: { status?: number; message?: string }) {
  const msg = (err.message ?? "").trim();
  return !msg || msg === "{}" || (err.status ?? 0) >= 500 || err.status === 0;
}
