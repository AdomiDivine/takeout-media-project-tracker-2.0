"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { GENDER_OPTIONS, saveMyGender, type Gender } from "@/lib/gender";
import { cn } from "@/lib/utils";

// One-time, required question for members who haven't given their gender yet.
// Can't be dismissed; it goes away once they answer.
export default function GenderPrompt({ initiallyOpen }: { initiallyOpen: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(initiallyOpen);
  const [choice, setChoice] = useState<Gender | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function handleSave() {
    if (!choice) return;
    setSaving(true); setError("");
    try {
      await saveMyGender(choice);
      setOpen(false);
      router.refresh();
    } catch {
      setError("Couldn't save that. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    // onOpenChange is ignored: clicking outside or pressing Esc doesn't close it
    <Dialog open={open} onOpenChange={() => {}} disablePointerDismissal>
      <DialogContent className="sm:max-w-sm" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>One quick question</DialogTitle>
          <DialogDescription>
            Help us keep your reports accurate. What&apos;s your gender? You&apos;ll only be asked once, and you can change it later in Settings.
          </DialogDescription>
        </DialogHeader>

        <div role="radiogroup" aria-label="Gender" className="grid grid-cols-2 gap-2">
          {GENDER_OPTIONS.map(o => (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={choice === o.value}
              onClick={() => setChoice(o.value)}
              className={cn(
                "rounded-lg border px-4 py-3 text-sm font-medium transition-colors",
                choice === o.value
                  ? "border-brand bg-brand/10 text-brand"
                  : "border-border hover:bg-muted"
              )}
            >
              {o.label}
            </button>
          ))}
        </div>

        {error && <p className="text-sm text-status-overdue">{error}</p>}

        <Button type="button" className="w-full bg-brand hover:bg-brand/90 text-white" disabled={!choice || saving} onClick={handleSave}>
          {saving ? "Saving…" : "Continue"}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
