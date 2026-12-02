// SBU leaders (migration 036): an SBU can have several leaders, and a leader
// can lead several SBUs. Until 036 is run, this falls back to the single
// brands.brand_manager_id. Works with the browser or the server client.

import type { SupabaseClient } from "@supabase/supabase-js";

export interface Leader { id: string; name: string; avatar_url: string | null; role: string }

/** Leaders of one SBU */
export async function fetchLeaders(supabase: SupabaseClient, sbuId: string): Promise<Leader[]> {
  const { data, error } = await supabase
    .from("sbu_managers")
    .select("user:users(id, name, avatar_url, role)")
    .eq("brand_id", sbuId);
  if (!error) {
    return (data ?? [])
      .map(r => r.user as unknown as Leader | null)
      .filter((u): u is Leader => !!u)
      .sort((a, b) => a.name.localeCompare(b.name));
  }
  // Before migration 036: the single manager
  const { data: sbu } = await supabase
    .from("brands")
    .select("brand_manager:users!brand_manager_id(id, name, avatar_url, role)")
    .eq("id", sbuId)
    .maybeSingle();
  const one = sbu?.brand_manager as unknown as Leader | null;
  return one ? [one] : [];
}

/** User ids of the leaders of one SBU */
export async function fetchLeaderIds(supabase: SupabaseClient, sbuId: string): Promise<string[]> {
  return (await fetchLeaders(supabase, sbuId)).map(l => l.id);
}

/** SBUs a person leads */
export async function fetchLedSbuIds(supabase: SupabaseClient, userId: string): Promise<string[]> {
  const { data, error } = await supabase.from("sbu_managers").select("brand_id").eq("user_id", userId);
  if (!error) return (data ?? []).map(r => r.brand_id as string);
  const { data: old } = await supabase.from("brands").select("id").eq("brand_manager_id", userId);
  return (old ?? []).map(b => b.id as string);
}

/** Replace an SBU's leaders (super admins only). Returns an error message, or null. */
export async function saveLeaders(supabase: SupabaseClient, sbuId: string, userIds: string[]): Promise<string | null> {
  const current = await supabase.from("sbu_managers").select("user_id").eq("brand_id", sbuId);
  if (current.error) {
    // Before migration 036 there is room for one leader only
    if (userIds.length > 1) return "To give an SBU more than one leader, run the latest SQL in Supabase first.";
    const { error } = await supabase.from("brands").update({ brand_manager_id: userIds[0] ?? null }).eq("id", sbuId);
    return error?.message ?? null;
  }

  const had = new Set((current.data ?? []).map(r => r.user_id as string));
  const removed = [...had].filter(id => !userIds.includes(id));
  const added = userIds.filter(id => !had.has(id));
  if (removed.length > 0) {
    const { error } = await supabase.from("sbu_managers").delete().eq("brand_id", sbuId).in("user_id", removed);
    if (error) return error.message;
  }
  if (added.length > 0) {
    const { error } = await supabase.from("sbu_managers").insert(added.map(user_id => ({ brand_id: sbuId, user_id })));
    if (error) return error.message;
  }
  // Keep the old single field pointing at a current leader (for anything still reading it)
  await supabase.from("brands").update({ brand_manager_id: userIds[0] ?? null }).eq("id", sbuId);
  return null;
}
