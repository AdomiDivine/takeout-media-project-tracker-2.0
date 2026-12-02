"use client";

import { useMemo, useState } from "react";
import { FolderOpen, Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export interface SearchableProject { id: string; name: string; brand?: { name: string } | null }

// Best matches first: name starts with what they typed, then a word in it does, then anywhere
function rank(name: string, q: string) {
  const n = name.toLowerCase();
  if (n.startsWith(q)) return 0;
  if (n.split(/[\s\-_/]+/).some(w => w.startsWith(q))) return 1;
  return n.includes(q) ? 2 : -1;
}

// Type part of a project's name and pick it from the matches (e.g. "hey" → Hey Elijah)
export function ProjectSearch({ id, projects, value, onChange, optional = false, invalid = false }: {
  id?: string;
  projects: SearchableProject[];
  value: string;
  onChange: (projectId: string) => void;
  optional?: boolean;
  invalid?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const selected = projects.find(p => p.id === value);

  const q = query.trim().toLowerCase();
  const matches = useMemo(() => {
    if (!q) return [];
    return projects
      .map(p => ({ p, r: rank(p.name, q) }))
      .filter(x => x.r >= 0)
      .sort((a, b) => a.r - b.r || a.p.name.localeCompare(b.p.name))
      .slice(0, 8)
      .map(x => x.p);
  }, [projects, q]);

  function pick(p: SearchableProject) {
    onChange(p.id);
    setQuery("");
    setActive(0);
  }

  if (selected) {
    return (
      <div className="flex items-center gap-2 rounded-md border border-input bg-muted/30 px-3 py-2">
        <FolderOpen size={14} className="text-brand flex-shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium truncate">{selected.name}</p>
          {selected.brand?.name && <p className="text-[11px] text-muted-foreground truncate">{selected.brand.name}</p>}
        </div>
        <button type="button" onClick={() => onChange("")} aria-label="Choose a different project"
          className="text-muted-foreground hover:text-foreground transition-colors">
          <X size={14} />
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-1">
      <div className="relative">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
        <Input
          id={id}
          value={query}
          autoComplete="off"
          placeholder={optional ? "Type to search, or leave empty for no project" : "Type the project's name…"}
          className={cn("pl-8", invalid && "border-status-overdue")}
          role="combobox"
          aria-expanded={matches.length > 0}
          aria-autocomplete="list"
          onChange={e => { setQuery(e.target.value); setActive(0); }}
          onKeyDown={e => {
            if (e.key === "ArrowDown") { e.preventDefault(); setActive(a => Math.min(a + 1, matches.length - 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setActive(a => Math.max(a - 1, 0)); }
            else if (e.key === "Enter") {
              // Pick the highlighted match instead of submitting the form
              if (matches[active]) { e.preventDefault(); pick(matches[active]); }
              else if (q) e.preventDefault();
            }
            else if (e.key === "Escape" && query) { e.preventDefault(); e.stopPropagation(); setQuery(""); }
          }}
        />
      </div>

      {q && (
        matches.length > 0 ? (
          <div role="listbox" className="rounded-md border border-border bg-popover shadow-sm overflow-hidden">
            {matches.map((p, i) => (
              <button
                key={p.id}
                type="button"
                role="option"
                aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(p)}
                className={cn("w-full flex items-center gap-2 px-3 py-2 text-left text-sm transition-colors",
                  i === active ? "bg-muted" : "hover:bg-muted/60")}
              >
                <FolderOpen size={13} className="text-muted-foreground flex-shrink-0" />
                <span className="truncate flex-1">{p.name}</span>
                {p.brand?.name && <span className="text-[11px] text-muted-foreground truncate max-w-[40%]">{p.brand.name}</span>}
              </button>
            ))}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground px-1">No project matches &ldquo;{query.trim()}&rdquo;.</p>
        )
      )}
    </div>
  );
}
