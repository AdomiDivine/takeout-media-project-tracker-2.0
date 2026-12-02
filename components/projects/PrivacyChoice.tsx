"use client";

import { Globe, Lock } from "lucide-react";
import { cn } from "@/lib/utils";

// Public / Private choice for projects under sensitive SBUs (Operations, Finance)
export function PrivacyChoice({ value, onChange, sbuName }: {
  value: boolean;               // true = private
  onChange: (isPrivate: boolean) => void;
  sbuName: string;
}) {
  const options = [
    { isPrivate: false, icon: Globe, label: "Public", hint: "Everyone can see it and file tasks under it." },
    { isPrivate: true, icon: Lock, label: "Private", hint: `Only ${sbuName}'s people, its leaders and super admins can see it.` },
  ];
  return (
    <div className="space-y-1.5">
      <div role="radiogroup" aria-label="Who can see this project" className="grid grid-cols-2 gap-2">
        {options.map(({ isPrivate, icon: Icon, label }) => (
          <button
            key={label}
            type="button"
            role="radio"
            aria-checked={value === isPrivate}
            onClick={() => onChange(isPrivate)}
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-md border px-3 py-2 text-sm transition-colors",
              value === isPrivate ? "border-brand bg-brand/10 text-brand font-medium" : "border-input hover:bg-muted"
            )}
          >
            <Icon size={14} /> {label}
          </button>
        ))}
      </div>
      <p className="text-[11px] text-muted-foreground">{options.find(o => o.isPrivate === value)?.hint}</p>
    </div>
  );
}

/** Small "Private" tag for project names */
export function PrivateTag({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 text-[10px] font-medium rounded-full px-1.5 py-0.5 bg-muted text-muted-foreground flex-shrink-0", className)}
      title="Private: only visible inside its SBU">
      <Lock size={9} /> Private
    </span>
  );
}
