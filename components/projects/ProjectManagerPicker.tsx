"use client";

import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { User } from "@/types";

// Pick a project's manager. Only members can manage projects (not admins);
// for a private project, only members of its SBU.
export function ProjectManagerPicker({ id, users, value, onChange, privateSbuId }: {
  id: string;
  users: User[];
  value: string;
  onChange: (userId: string) => void;
  /** Set when the project is private: only that SBU's members */
  privateSbuId?: string | null;
}) {
  const options = users.filter(u => u.role === "member" && (!privateSbuId || u.brand_id === privateSbuId));
  const current = options.find(u => u.id === value);
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>Project manager <span className="text-muted-foreground">(optional)</span></Label>
      <Select value={current ? value : "none"} onValueChange={(v) => v && onChange(v === "none" ? "" : v)}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue placeholder="No project manager">{current?.name ?? "No project manager"}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="none">— No project manager —</SelectItem>
          {options.map(u => <SelectItem key={u.id} value={u.id} label={u.name}>{u.name}</SelectItem>)}
        </SelectContent>
      </Select>
      <p className="text-[11px] text-muted-foreground">
        They can edit and archive this project and see every task in it, but not the people&apos;s other details.
      </p>
    </div>
  );
}
