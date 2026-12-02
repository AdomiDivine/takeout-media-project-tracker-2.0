"use client";

import { GENDER_OPTIONS, type Gender } from "@/lib/gender";
import { cn } from "@/lib/utils";

// Gender picker for forms (sign-up, accept invite, onboarding pop-up)
export function GenderChoice({ value, onChange, invalid }: {
  value: Gender | null;
  onChange: (g: Gender) => void;
  invalid?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label="Gender" className="grid grid-cols-2 gap-2">
      {GENDER_OPTIONS.map((o, i) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "rounded-md border px-3 py-2 text-sm transition-colors",
            // An odd one out at the end takes the full row
            GENDER_OPTIONS.length % 2 === 1 && i === GENDER_OPTIONS.length - 1 && "col-span-2",
            value === o.value
              ? "border-brand bg-brand/10 text-brand font-medium"
              : invalid && !value ? "border-status-overdue" : "border-input hover:bg-muted"
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
