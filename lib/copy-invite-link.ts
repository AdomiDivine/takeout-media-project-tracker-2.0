// "Copy invite link": get a fresh setup link for someone still joining and put
// it on the clipboard, so an admin can send it themselves (e.g. on WhatsApp).

/** Returns true when the link was copied (or shown to copy by hand). */
export async function copyInviteLink(person: { id: string; name: string }): Promise<boolean> {
  const res = await fetch("/api/users/invite-link", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId: person.id }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.url) {
    window.alert(data.error ?? "Couldn't make an invite link. Please try again.");
    return false;
  }
  try {
    await navigator.clipboard.writeText(data.url);
  } catch {
    // Clipboard blocked: show it so they can copy it by hand
    window.prompt(`Copy this link and send it to ${person.name}:`, data.url);
  }
  return true;
}

export const COPY_LINK_HINT =
  "Makes a new setup link for you to send them yourself (e.g. on WhatsApp). Only they should open it. Any earlier invite link stops working.";
