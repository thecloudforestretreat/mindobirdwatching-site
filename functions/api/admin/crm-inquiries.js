import { authorize } from "../whatsapp/index.js";
import { extractRecords } from "../../lib/mobile-crm.mjs";

const CRM = "https://n8n.mindobirdwatching.com/webhook/mbw-crm-admin-api";
const idPattern = /^INQ-[A-Za-z0-9-]{3,70}$/i;
const largeFields = new Set([
  "notes", "message_questions", "special_interests", "internal_notes", "itinerary_json",
  "quote_notes", "quote_options_json", "raw_payload", "raw_data", "user_agent",
]);

function summary(row) {
  if (!idPattern.test(String(row.inquiry_id || ""))) return row;
  const result = Object.fromEntries(Object.entries(row).filter(([key]) => !largeFields.has(key)));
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

export async function onRequestGet({ request }) {
  const denied = await authorize(request);
  if (denied) return denied;
  const id = new URL(request.url).searchParams.get("inquiry_id");
  if (id !== null && !idPattern.test(id)) return reply(400, { ok: false, error: "Invalid inquiry ID." });
  const started = performance.now();
  try {
    const upstream = await fetch(CRM, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
      body: new URLSearchParams({ payload: JSON.stringify({
        action: "list_inquiries",
        filters: id ? { inquiry_id: id } : {},
        ...(id ? { verification_only: true } : {}),
      }) }),
      redirect: "error",
      signal: AbortSignal.timeout(25000),
    });
    if (!upstream.ok) throw Error("CRM read failed");
    const data = await upstream.json();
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
