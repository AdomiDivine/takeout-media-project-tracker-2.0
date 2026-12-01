// The "You're invited to TM Workroom" email, used for first invites and resends.

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}

export function inviteEmail({ name, inviterName, acceptUrl, resend = false }: {
  name: string;
  inviterName: string | null;
  acceptUrl: string;
  resend?: boolean;
}) {
  const inviter = inviterName ?? "An admin";
  const safeInviter = escapeHtml(inviter);
  const safeName = escapeHtml(name);
  const lead = resend
    ? `sent you a fresh link to join the team on TM Workroom. Your earlier link no longer works.`
    : `has invited you to join the team on TM Workroom.`;

  return {
    subject: resend ? `Your new TM Workroom invite link` : `${inviter} invited you to TM Workroom`,
    text: resend
      ? `Hi ${name},\n\n${inviter} sent you a new link to join TM Workroom. Set your password to get started:\n${acceptUrl}\n\nThis link can only be used once. Any earlier invite link no longer works.`
      : `Hi ${name},\n\n${inviter} has invited you to TM Workroom. Set your password to get started:\n${acceptUrl}\n\nThis link can only be used once.`,
    html: `<!DOCTYPE html>
<html><body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px;"><tr><td align="center">
    <table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.08);">
      <tr><td style="background:linear-gradient(135deg,#e8460a,#ff6b35);padding:32px 40px;">
        <p style="margin:0;font-size:13px;color:rgba(255,255,255,0.75);letter-spacing:1.5px;text-transform:uppercase;font-weight:600;">TM Workroom</p>
        <h1 style="margin:8px 0 0;font-size:26px;color:#ffffff;font-weight:700;line-height:1.2;">${resend ? "Your new invite link" : "You're invited"}</h1>
      </td></tr>
      <tr><td style="padding:36px 40px 8px;">
        <p style="margin:0;font-size:16px;color:#111827;font-weight:600;">Hi ${safeName},</p>
        <p style="margin:12px 0 0;font-size:15px;color:#6b7280;line-height:1.6;">
          <strong style="color:#e8460a;">${safeInviter}</strong> ${lead}
          Set your password to get started.
        </p>
      </td></tr>
      <tr><td style="padding:24px 40px 36px;">
        <a href="${acceptUrl}" style="display:inline-block;background:#e8460a;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 28px;border-radius:10px;">Accept invite</a>
        <p style="margin:20px 0 0;font-size:12px;color:#9ca3af;line-height:1.5;">This link can only be used once. If it has expired, ask an admin to resend your invite.</p>
      </td></tr>
    </table>
  </td></tr></table>
</body></html>`,
  };
}
