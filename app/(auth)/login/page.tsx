"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-field";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";

const DEACTIVATED_MESSAGE = "This account has been deactivated. Contact an admin if you think this is a mistake.";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  // After a wrong password, outline the box so they can check what they typed
  const [wrongPassword, setWrongPassword] = useState(false);

  // Shown when a deactivated user was signed out by the proxy
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("deactivated") === "1") {
      setError(DEACTIVATED_MESSAGE);
    }
  }, []);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    const supabase = createClient();
    const { error } = await supabase.auth.signInWithPassword({ email, password });

    if (error) {
      setError(
        /banned/i.test(error.message) ? DEACTIVATED_MESSAGE
        : /invalid login credentials/i.test(error.message)
          ? "Wrong email or password. Tap the eye in the password box to see what you typed, or use \"Forgot password?\"."
          : error.message
      );
      setWrongPassword(/invalid login credentials/i.test(error.message));
      setLoading(false);
      return;
    }

    // Some phone browsers (inside WhatsApp/Instagram, data-saving browsers, cookies blocked)
    // don't keep the sign-in, so the app would just send them back here without a word
    if (!document.cookie.includes("-auth-token")) {
      setError(
        "You signed in, but this browser didn't keep it, so the app can't open. " +
        `Open ${window.location.host} in Chrome or Safari (not inside WhatsApp, Instagram or a data-saving browser), ` +
        "make sure cookies are allowed and you're not in private mode, then sign in again."
      );
      setLoading(false);
      return;
    }

    // A full page load, so the app sees the new sign-in straight away
    window.location.assign("/dashboard");
  }

  return (
    <Card className="border-border bg-card">
      <CardHeader>
        <CardTitle className="text-xl">Welcome back</CardTitle>
        <CardDescription>Sign in to your TM Workroom account</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleLogin} className="space-y-4">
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
            <div className="flex items-center justify-between">
              <Label htmlFor="password">Password</Label>
              <Link href="/forgot-password" className="text-xs text-muted-foreground hover:text-brand transition-colors">
                Forgot password?
              </Link>
            </div>
            <PasswordInput
              id="password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => { setPassword(e.target.value); setWrongPassword(false); }}
              required
              autoComplete="current-password"
              invalid={wrongPassword}
              className={wrongPassword ? "border-status-overdue" : undefined}
            />
          </div>
          {error && (
            <p className="text-sm text-status-overdue">{error}</p>
          )}
          <Button type="submit" className="w-full bg-brand hover:bg-brand/90 text-white" disabled={loading}>
            {loading ? "Signing in…" : "Sign in"}
          </Button>
        </form>
      </CardContent>
      <CardFooter className="justify-center">
        <p className="text-sm text-muted-foreground">
          Don&apos;t have an account?{" "}
          <Link href="/signup" className="text-brand hover:underline font-medium">
            Sign up
          </Link>
        </p>
      </CardFooter>
    </Card>
  );
}
