// Shared project actions

import { createClient } from "@/lib/supabase/client";
import { logActivity } from "@/lib/activity";

/**
 * Ask, then permanently delete a project and every task in it (their comments
 * and assignments go too). Returns true when it was deleted.
 */
export async function confirmAndDeleteProject(project: { id: string; name: string }): Promise<boolean> {
  const ok = window.confirm(
    `Delete "${project.name}" for good?\n\n` +
    `This deletes the project and every task in it, with their comments. It can't be undone.\n\n` +
    `To keep its history instead, archive it.`
  );
  if (!ok) return false;

  const supabase = createClient();
  const { data, error } = await supabase.from("projects").delete().eq("id", project.id).select("id");
  if (error || !data || data.length === 0) {
    window.alert(error?.message ?? "You can't delete this project. Only super admins, its SBU's leaders and the person who created it can.");
    return false;
  }
  logActivity({ action: `Deleted project "${project.name}"` });
  return true;
}
