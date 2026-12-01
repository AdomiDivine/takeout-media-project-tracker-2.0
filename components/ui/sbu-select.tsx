"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type { Sbu } from "@/lib/sbu";

// Dropdown for picking an SBU (sign-up, accept invite, onboarding prompt, settings)
export function SbuSelect({ id, value, onChange, sbus, invalid }: {
  id?: string;
  value: string;
  onChange: (id: string) => void;
  sbus: Sbu[];
  invalid?: boolean;
}) {
  return (
    <Select value={value} onValueChange={(v) => v && onChange(v)}>
      <SelectTrigger id={id} className={cn("w-full", invalid && !value && "border-status-overdue")}>
        <SelectValue placeholder="Choose your SBU">
          {value ? sbus.find(s => s.id === value)?.name : undefined}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {sbus.map(s => (
          <SelectItem key={s.id} value={s.id} label={s.name}>{s.name}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
