import { createClient } from "@/lib/supabase/client";

// SBU = what the database calls a "brand" (Takeout Media, TM Labs, People Ops, ...)
export interface Sbu {
  id: string;
  name: string;
  projects_optional: boolean;
}

// All SBUs, for pickers. Works before login (sign-up page) through list_sbus();
// falls back to reading the table when signed in and migration 033 isn't run yet.
export async function fetchSbus(): Promise<Sbu[]> {
  const supabase = createClient();
  const { data, error } = await supabase.rpc("list_sbus");
  if (!error && data) return data as Sbu[];
  const { data: rows } = await supabase.from("brands").select("*").order("name");
  return (rows ?? []).map(b => ({ id: b.id, name: b.name, projects_optional: !!b.projects_optional }));
}

// Puts the signed-in person in an SBU
export async function saveMySbu(sbuId: string) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Not signed in");
  const { error } = await supabase.from("users").update({ brand_id: sbuId }).eq("id", user.id);
  if (error) throw error;
}
