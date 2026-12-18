import {issueContactQaMarker} from "../../_shared/contact-qa.js";

const pages = { en: "/contact/", es: "/es/contacto/" };
const privateHeaders = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };

export async function onRequestGet({request, env}) {
  // The shared admin middleware verifies the staff session and excludes guide-only users.
  const url = new URL(request.url);
  if (url.origin !== "https://admin.mindobirdwatching.com") return new Response(null, { status: 404, headers: privateHeaders });
  const language = url.searchParams.get("lang");
  if (!Object.hasOwn(pages, language)) return new Response("Choose an English or Spanish QA form.", { status: 400, headers: privateHeaders });
  const secret = env.MBW_CONTACT_QA_SIGNING_KEY;
  if (!secret) return new Response("Contact QA is unavailable.", { status: 503, headers: privateHeaders });
  const marker = await issueContactQaMarker(secret);
  return new Response(null, {
    status: 302,
    headers: { ...privateHeaders, Location: `https://mindobirdwatching.com${pages[language]}#contact-qa=${marker}` }
  });
}
