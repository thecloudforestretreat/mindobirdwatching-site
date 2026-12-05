import { authorize } from "../whatsapp/index.js";

const admin = "https://admin.mindobirdwatching.com";
const crm = "https://n8n.mindobirdwatching.com/webhook/mbw-crm-admin-api";
const actions = new Set(["list_assignments", "list_bookings", "list_inquiries", "list_interactions", "list_payments", "list_providers"]);
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const error = (status, message) => Response.json({ ok: false, error: message }, { status, headers });

export async function onRequestPost({ request }) {
  if (new URL(request.url).origin !== admin || request.headers.get("Origin") !== admin) {
    return error(403, "Open Guest CRM through MBW Admin.");
  }
  const denied = await authorize(request);
  if (denied) return denied;

  const raw = await request.text();
  if (raw.length > 16384) return error(413, "CRM read request is too large.");
  const formEncoded = request.headers.get("Content-Type")?.startsWith("application/x-www-form-urlencoded");
  let payload;
  try { payload = JSON.parse(formEncoded ? new URLSearchParams(raw).get("payload") : raw); }
  catch { return error(400, "Invalid CRM read request."); }
  if (!actions.has(payload?.action)) return error(400, "Unsupported CRM read.");

  try {
    const upstream = await fetch(crm, {
      method: "POST",
      headers: { "Content-Type": formEncoded ? "application/x-www-form-urlencoded;charset=UTF-8" : "application/json" },
      body: raw,
      redirect: "error",
      signal: AbortSignal.timeout(25000)
    });
    if (upstream.status === 429) return error(429, "CRM is temporarily rate limited.");
    if (!upstream.ok) return error(502, "The CRM service did not complete the request.");
    if (upstream.status === 204) return new Response(null, { status: 204, headers });
    if (upstream.headers.get("Content-Type")?.includes("text/html")) return error(502, "The CRM service returned an unexpected page.");
    return new Response(upstream.body, { headers: { ...headers, "Content-Type": "application/json" } });
  } catch (cause) {
    return error(cause.name === "TimeoutError" ? 504 : 502, "The CRM service could not be reached.");
  }
}
