// Member gender, stored in public.user_private (migration 030).
// Only members are asked; only the member and admins can read it.

import { createClient } from "@/lib/supabase/client";

export type Gender = "male" | "female" | "non_binary" | "other" | "prefer_not_to_say";

// The database only accepts these values (migration 034)
export const GENDER_OPTIONS: { value: Gender; label: string }[] = [
  { value: "male", label: "Male" },
  { value: "female", label: "Female" },
  { value: "non_binary", label: "Non-binary" },
  { value: "other", label: "Other" },
  { value: "prefer_not_to_say", label: "Prefer not to say" },
];

export function genderLabel(g: string | null | undefined) {
  return GENDER_OPTIONS.find(o => o.value === g)?.label ?? "—";
}

// Save the signed-in user's gender
export async function saveMyGender(gender: Gender) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Not signed in");
  const { error } = await supabase
    .from("user_private")
    .upsert({ user_id: user.id, gender, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
  if (error) throw error;
}

// user id → gender for the given people (admins can read everyone's; members only their own)
export async function fetchGenders(userIds?: string[]): Promise<Record<string, Gender>> {
  const supabase = createClient();
  let query = supabase.from("user_private").select("user_id, gender");
  if (userIds) query = query.in("user_id", userIds);
  const { data, error } = await query;
  if (error || !data) return {}; // table not created yet, or no access
  return Object.fromEntries(
    data.filter(r => r.gender).map(r => [r.user_id as string, r.gender as Gender])
  );
}
