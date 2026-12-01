"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { GenderChoice } from "@/components/ui/gender-choice";
import { SbuSelect } from "@/components/ui/sbu-select";
import { saveMyGender, type Gender } from "@/lib/gender";
import { fetchSbus, saveMySbu, type Sbu } from "@/lib/sbu";

// One-time, required questions for members: which SBU they're in, and their gender.
// Only asks what's missing. Can't be dismissed; it goes away once answered.
export default function OnboardingPrompt({ askSbu, askGender }: { askSbu: boolean; askGender: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(askSbu || askGender);
  const [sbus, setSbus] = useState<Sbu[]>([]);
  const [sbuId, setSbuId] = useState("");
  const [gender, setGender] = useState<Gender | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (askSbu) fetchSbus().then(setSbus).catch(() => {});
  }, [askSbu]);

  const ready = (!askSbu || !!sbuId) && (!askGender || !!gender);

  async function handleSave() {
    if (!ready) return;
    setSaving(true); setError("");
    try {
      if (askSbu) await saveMySbu(sbuId);
      if (askGender && gender) await saveMyGender(gender);
      setOpen(false);
      router.refresh();
    } catch {
      setError("Couldn't save that. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  const title = askSbu && askGender ? "A couple of quick questions" : "One quick question";
  const description = askSbu
    ? "Tell us which SBU you work in so your tasks and reports go to the right team. You'll only be asked once, and you can change it later in Settings."
    : "Help us keep your reports accurate. You'll only be asked once, and you can change it later in Settings.";

  return (
    // onOpenChange is ignored: clicking outside or pressing Esc doesn't close it
    <Dialog open={open} onOpenChange={() => {}} disablePointerDismissal>
      <DialogContent className="sm:max-w-sm" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        {askSbu && (
          <div className="space-y-2">
            <Label htmlFor="onboarding-sbu">Which SBU are you in?</Label>
            <SbuSelect id="onboarding-sbu" value={sbuId} onChange={setSbuId} sbus={sbus} />
          </div>
        )}

        {askGender && (
          <div className="space-y-2">
            <Label>What&apos;s your gender?</Label>
            <GenderChoice value={gender} onChange={setGender} />
          </div>
        )}

        {error && <p className="text-sm text-status-overdue">{error}</p>}

        <Button type="button" className="w-full bg-brand hover:bg-brand/90 text-white" disabled={!ready || saving} onClick={handleSave}>
          {saving ? "Saving…" : "Continue"}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
