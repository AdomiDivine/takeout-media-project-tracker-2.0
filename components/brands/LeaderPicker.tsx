"use client";

import { X } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { User } from "@/types";

// Choose an SBU's leaders. Only admins and super admins can lead an SBU.
export function LeaderPicker({ id, users, value, onChange }: {
  id?: string;
  users: User[];
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  const byId = new Map(users.map(u => [u.id, u]));
  const options = users.filter(u => (u.role === "admin" || u.role === "super_admin") && !value.includes(u.id));

  return (
    <div className="space-y-2">
      {value.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {value.map(uid => {
            const u = byId.get(uid);
            return (
              <span key={uid} className="flex items-center gap-1.5 bg-muted rounded-full pl-3 pr-2 py-1 text-sm">
                {u?.name ?? "Unknown"}
                {u?.role === "member" && <span className="text-[10px] text-status-overdue">(not an admin)</span>}
                <button type="button" aria-label={`Remove ${u?.name ?? "leader"}`}
                  onClick={() => onChange(value.filter(v => v !== uid))}
                  className="text-muted-foreground hover:text-foreground transition-colors">
                  <X size={12} />
                </button>
              </span>
            );
          })}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">No leaders yet.</p>
      )}
      {options.length > 0 && (
        <Select value="" onValueChange={(v) => { if (v) onChange([...value, v]); }}>
          <SelectTrigger id={id} className="w-full">
            <SelectValue placeholder="Add a leader…" />
          </SelectTrigger>
          <SelectContent>
            {options.map(u => (
              <SelectItem key={u.id} value={u.id} label={u.name}>
                {u.name}{u.role === "super_admin" ? " (Super Admin)" : ""}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      <p className="text-[11px] text-muted-foreground">
        Only admins can lead an SBU. To add someone else, first make them an admin in Settings → Team.
      </p>
    </div>
  );
}
