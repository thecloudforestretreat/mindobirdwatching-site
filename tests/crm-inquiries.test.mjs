import test from "node:test";
import assert from "node:assert/strict";
import { onRequestGet } from "../functions/api/admin/crm-inquiries.js";

const env = { N8N_CRM_ADMIN_URL: "https://gateway.example.test/crm", N8N_CRM_ADMIN_TOKEN: "synthetic" };
const endpoint = "http://localhost/api/admin/crm-inquiries";
const first = {
  inquiry_id: "INQ-QA-01", full_name: "Synthetic guest", status: "booked",
  notes: "Full guest notes", internal_notes: "Internal history",
  first_touch_referrer: "internal fixture referrer", last_touch_source: "google",
  optional_field: "", absent_field: null, fixture_zero: 0, fixture_false: false,
  itinerary_json: '{"internal":true}', tour_items: '[{"id":"primary"}]',
  tour_items_json: '[{"id":"primary"}]',
};
const second = { inquiry_id: "INQ-QA-02", notes: "Another guest" };

test("CRM startup returns compact summaries and details are scoped to one exact inquiry", async t => {
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ ok: true, records: [first, second, { row_number: 4, marketing_brand_id: "mbw", updated_at: "2026-12-15" }] })
  );

  const response = await onRequestGet({ env, request: new Request(endpoint) });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
  assert.match(response.headers.get("Server-Timing"), /^crm_upstream;dur=/);
  const list = await response.json();
  assert.equal(list.summary, true);
  assert.equal(list.records.length, 2);
  assert.deepEqual(list.records[0], {
    inquiry_id: first.inquiry_id, full_name: first.full_name, status: first.status,
    tour_items_json: first.tour_items_json, last_touch_source: "google",
    fixture_zero: 0, fixture_false: false, _crmSummary: true, _crmHasTripNotes: true,
  });

  const read = await onRequestGet({
    env, request: new Request(endpoint + "?inquiry_id=" + first.inquiry_id),
  });
  assert.deepEqual(await read.json(), { ok: true, record: first });
  assert.equal(fetch.mock.calls.at(-1).arguments[1].headers["X-MBW-CRM-Key"], env.N8N_CRM_ADMIN_TOKEN);
  assert.deepEqual(JSON.parse(new URLSearchParams(fetch.mock.calls.at(-1).arguments[1].body).get("payload")), {
    action: "list_inquiries", filters: { inquiry_id: first.inquiry_id }, verification_only: true,
  });

  const missing = await onRequestGet({ env, request: new Request(endpoint + "?inquiry_id=INQ-QA-99") });
  assert.equal(missing.status, 404);
  const invalid = await onRequestGet({ env, request: new Request(endpoint + "?inquiry_id=invalid") });
  assert.equal(invalid.status, 400);
  const unauthorized = await onRequestGet({
    env, request: new Request("https://admin.mindobirdwatching.com/api/admin/crm-inquiries"),
  });
  assert.equal(unauthorized.status, 401);
  assert.equal(fetch.mock.callCount(), 3);
});
