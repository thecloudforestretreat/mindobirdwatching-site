import { authorize } from "../whatsapp/index.js";
import { crmCall, extractRecords } from "../../lib/mobile-crm.mjs";

const idPattern = /^INQ-[A-Za-z0-9-]{3,70}$/i;
const largeFields = new Set([
  "notes", "message_questions", "special_interests", "internal_notes", "itinerary_json",
  "quote_notes", "quote_options_json", "raw_payload", "raw_data", "user_agent",
  "website_visitor_id", "website_session_id", "visitor_id", "session_id",
  "first_touch_landing_page", "last_touch_landing_page", "first_landing_page", "last_landing_page",
  "first_touch_referrer", "last_touch_referrer", "first_referrer", "last_referrer",
  "first_touch_content", "last_touch_content", "first_touch_term", "last_touch_term",
  "utm_content", "utm_term", "gclid", "gbraid", "wbraid", "fbclid",
]);

function summary(row) {
  if (!idPattern.test(String(row.inquiry_id || ""))) return row;
  const result = Object.fromEntries(Object.entries(row).filter(([key, value]) => value != null && value !== "" && !largeFields.has(key)));
  result._crmSummary = true;
  result._crmHasTripNotes = Boolean(row.notes || row.message_questions || row.special_interests);
  // The legacy sheet may store the same itinerary services in both columns.
  if (result.tour_items_json && result.tour_items_json === result.tour_items) delete result.tour_items;
  return result;
}

function reply(status, body, timing) {
  const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
  if (timing) headers["Server-Timing"] = timing;
  return Response.json(body, { status, headers });
}

export async function onRequestGet({ request, env }) {
  const denied = await authorize(request);
  if (denied) return denied;
  const id = new URL(request.url).searchParams.get("inquiry_id");
  if (id !== null && !idPattern.test(id)) return reply(400, { ok: false, error: "Invalid inquiry ID." });
  const started = performance.now();
  try {
    const data = await crmCall(env, "list_inquiries", {
      filters: id ? { inquiry_id: id } : {},
      ...(id ? { verification_only: true } : {}),
    });
    if (!data || data.ok === false || data.success === false || (!Array.isArray(data) && !["body","records","data","rows","items"].some(key => Object.hasOwn(data,key)))) throw Error("CRM read failed");
    const rows = extractRecords(data);
    const upstreamMs = performance.now() - started;
    const timing = "crm_upstream;dur=" + upstreamMs.toFixed(1);
    if (!id) return reply(200, { ok: true, summary: true, records: rows.map(summary) }, timing);
    const matching = rows.filter(row => String(row.inquiry_id).trim() === id);
    if (matching.length !== 1) return reply(matching.length ? 409 : 404, { ok: false, error: "Could not identify a single saved inquiry." }, timing);
    return reply(200, { ok: true, record: matching[0] }, timing);
  } catch {
    return reply(503, { ok: false, error: "CRM inquiries are temporarily unavailable." });
  }
}
