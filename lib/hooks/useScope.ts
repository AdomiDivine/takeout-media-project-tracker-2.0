"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { loadScope, type Scope } from "@/lib/scope";

// The signed-in person's SBU access (see lib/scope.ts). null while loading.
export function useScope() {
  const [scope, setScope] = useState<Scope | null>(null);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const s = await loadScope(supabase, user.id);
      if (!cancelled) setScope(s);
    })();
    return () => { cancelled = true; };
  }, []);
  return scope;
}
