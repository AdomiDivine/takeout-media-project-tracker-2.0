"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { AvatarPicker, uploadAvatarForCurrentUser } from "@/components/ui/avatar-picker";
import { PasswordInput, PasswordStrength, isPasswordAcceptable, MIN_PASSWORD_LENGTH } from "@/components/ui/password-field";
import { GenderChoice } from "@/components/ui/gender-choice";
import { saveMyGender, type Gender } from "@/lib/gender";
import { SbuSelect } from "@/components/ui/sbu-select";
import { fetchSbus, saveMySbu, type Sbu } from "@/lib/sbu";

export default function SignupPage() {
  const router = useRouter();
  const [sbus, setSbus] = useState<Sbu[]>([]);
  const [sbuId, setSbuId] = useState("");
  useEffect(() => { fetchSbus().then(setSbus).catch(() => {}); }, []);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [gender, setGender] = useState<Gender | null>(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [triedSubmit, setTriedSubmit] = useState(false);

  async function handleSignup(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setTriedSubmit(true);

    if (!photo) { setError("Please add a profile photo."); return; }
    if (sbus.length > 0 && !sbuId) { setError("Please choose your SBU."); return; }
    if (!gender) { setError("Please choose your gender."); return; }
    if (!isPasswordAcceptable(password)) { setError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`); return; }

    setLoading(true);
    const supabase = createClient();

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { name, job_title: jobTitle.trim(), gender, sbu_id: sbuId || undefined } },
    });

    if (error) {
      setError(error.message);
      setLoading(false);
      return;
    }

    // Supabase answers "ok" for an email that already has an account (including people
    // who were invited) but creates nothing; it shows as a user with no identities.
    if (data.user && (data.user.identities?.length ?? 0) === 0) {
      setError("There's already an account with this email. If you were invited, open the link in your invite email to set your password. Otherwise, log in.");
      setLoading(false);
      return;
    }

    if (data.session && data.user) {
      // Save the job title and photo on the new profile
      await supabase.from("users").update({ job_title: jobTitle.trim() }).eq("id", data.user.id);
      await saveMyGender(gender).catch(() => {}); // also saved by the database on sign-up
      if (sbuId) await saveMySbu(sbuId).catch(() => {}); // same
      try {
        await uploadAvatarForCurrentUser(photo);
      } catch {
        // Account exists; they can add the photo in Settings if the upload failed
      }
    }

    router.push("/dashboard");
    router.refresh();
  }

  return (
    <Card className="border-border bg-card">
      <CardHeader>
        <CardTitle className="text-xl">Create your account</CardTitle>
        <CardDescription>Join your team on TM Workroom</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSignup} className="space-y-4">
          <div className="space-y-2">
            <Label>Profile photo</Label>
            <AvatarPicker value={photo} onChange={setPhoto} invalid={triedSubmit} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="name">Full name</Label>
            <Input
              id="name"
              type="text"
              placeholder="Innocent Agboma"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              autoComplete="name"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="job-title">Your role</Label>
            <Input
              id="job-title"
              type="text"
              placeholder="e.g. Graphic Designer"
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              required
              autoComplete="organization-title"
            />
          </div>
          {sbus.length > 0 && (
            <div className="space-y-2">
              <Label htmlFor="sbu">SBU you&apos;re joining</Label>
              <SbuSelect id="sbu" value={sbuId} onChange={setSbuId} sbus={sbus} invalid={triedSubmit} />
            </div>
          )}
          <div className="space-y-2">
            <Label>Gender</Label>
            <GenderChoice value={gender} onChange={setGender} invalid={triedSubmit} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              placeholder="you@takeoutmedia.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <PasswordInput
              id="password"
              placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="new-password"
            />
            <PasswordStrength password={password} />
          </div>
          {error && (
            <p className="text-sm text-status-overdue">{error}</p>
          )}
          <Button type="submit" className="w-full bg-brand hover:bg-brand/90 text-white" disabled={loading}>
            {loading ? "Creating account…" : "Create account"}
          </Button>
        </form>
      </CardContent>
      <CardFooter className="justify-center">
        <p className="text-sm text-muted-foreground">
          Already have an account?{" "}
          <Link href="/login" className="text-brand hover:underline font-medium">
            Sign in
          </Link>
        </p>
      </CardFooter>
    </Card>
  );
}
