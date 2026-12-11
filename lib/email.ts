import nodemailer from "nodemailer";

// How emails go out:
//  - With SMTP_HOST set in Vercel: through that service from your own verified
//    domain (Resend: SMTP_HOST=smtp.resend.com, SMTP_PORT=465, SMTP_USER=resend,
//    SMTP_PASS=<Resend API key>, EMAIL_FROM="TM Workroom <noreply@yourdomain.com>").
//  - Otherwise: through the Gmail account in GMAIL_USER / GMAIL_APP_PASSWORD.
function mailSettings() {
  if (process.env.SMTP_HOST) {
    const port = Number(process.env.SMTP_PORT ?? 465);
    if (!process.env.EMAIL_FROM) throw new Error("EMAIL_FROM is not set in Vercel (e.g. TM Workroom <noreply@yourdomain.com>)");
    return {
      transporter: nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port,
        secure: port === 465,
        auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      }),
      from: process.env.EMAIL_FROM,
    };
  }
  return {
    transporter: nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD },
    }),
    // Sender name matches the Gmail account it comes from: a branded name on a
    // personal Gmail address looks like phishing to spam filters
    from: `"Adomidivine" <${process.env.GMAIL_USER}>`,
  };
}

export async function sendEmail({
  to,
  subject,
  html,
  text,
}: {
  to: string;
  subject: string;
  html: string;
  text?: string;
}) {
  const { transporter, from } = mailSettings();

  const info = await transporter.sendMail({
    from,
    to,
    subject,
    html,
    ...(text ? { text } : {}),
  });

  console.log("[email] sent to", to, "messageId:", info.messageId);
  return info;
}
