// The app's public web address, for links in emails.
// Set APP_URL in Vercel (e.g. https://workroom.yourdomain.com) once the app has
// its own domain; until then links use the address the request came in on.

export function appUrl(requestOrigin?: string): string {
  const fromSettings = process.env.APP_URL?.trim().replace(/\/+$/, "");
  return fromSettings || requestOrigin || "https://tm-slate.vercel.app";
}
