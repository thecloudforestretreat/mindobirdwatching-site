import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import {
  amazonCrmProjections, linkAmazonReferral, matchingCrmInquiry, projectAmazonLead,
  referralCrmRecord, visibleAmazonCrmLead,
} from "../../functions/lib/ee-amazon-crm.mjs";
import { createLead, schema } from "../../functions/lib/ee-referrals.mjs";
import { amazonLinkSchema } from "../../functions/lib/ee-amazon-crm.mjs";

const referral = {
  reference: "ETA-d01eadf0-12ab-4111-8111-000000000001", name: "QA Example",
  email: "qa@example.test", phone: "+1 202 555 0141", request: "A rainforest trip",
  travel_dates: "2027-01-15 to 2027-01-19; must include January 17", guest_count: "1",
};
const amazon = {
  inquiry_id: "INQ-AMAZON-12345", marketing_brand_id: "experience-the-amazon", status: "new",
  requested_date_start: "2027-01-15", requested_date_end: "2027-01-19", email: referral.email,
};

function database() {
  const sqlite = new DatabaseSync(":memory:");
  const db = {
    prepare(sql) {
      let args = [];
      return {
        bind(...params) { args = params; return this; },
        first() { return sqlite.prepare(sql).get(...args); },
        all() { return { results: sqlite.prepare(sql).all(...args) }; },
        run() { return { meta: sqlite.prepare(sql).run(...args) }; },
      };
    },
    batch(statements) { return statements.map(stmt => stmt.run()); },
  };
  return db;
}

test("Amazon display uses one CRM identity and hides archived test leads", () => {
  const projected = projectAmazonLead({ ...amazon, message_questions: referral.request });
  assert.equal(projected.id, "crm:" + amazon.inquiry_id);
  assert.equal(projected.crm_inquiry_id, amazon.inquiry_id);
  assert.equal(projected.brand, "experience_the_amazon");
  assert.equal(projected.travel_dates, "2027-01-15 to 2027-01-19");
  assert.equal(visibleAmazonCrmLead({ ...amazon, status: "duplicate" }), false);
  assert.equal(visibleAmazonCrmLead({ ...amazon, is_archived: "Yes" }), false);
  assert.equal(visibleAmazonCrmLead({ ...amazon, marketing_brand_id: "mindo-tours" }), false);
});

test("link finds the same Amazon trip without merging another brand or another date", () => {
  assert.equal(matchingCrmInquiry(referral, [amazon], "unassigned"), amazon);
  assert.equal(matchingCrmInquiry(referral, [{ ...amazon, marketing_brand_id: "mindo-tours" }], "unassigned"), null);
  assert.equal(matchingCrmInquiry(referral, [{ ...amazon, requested_date_end: "2027-01-20" }], "unassigned"), null);
  assert.throws(() => matchingCrmInquiry(referral, [amazon, { ...amazon, inquiry_id: "INQ-ANOTHER-123" }], "unassigned"), /Multiple/);
  assert.equal(referralCrmRecord(referral, amazon.inquiry_id, "G-1").source_record_id, referral.reference);
});

test("a referral link persists across retries and only standalone CRM inquiries are projected", async t => {
  const db = database();
  await schema(db);
  await amazonLinkSchema(db);
  const longRequest = "A rainforest trip\n".repeat(295).slice(0, 5000).trim();
  const lead = await createLead(db, { ...referral, brand: "experience_the_amazon", request: longRequest }, "staff@example.test");
  const rows = [];
  let creates = 0;
  let verificationAttempts = 0;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "https://crm.example.test");
    assert.equal(options.headers["X-MBW-CRM-Key"], "test");
    const payload = JSON.parse(new URLSearchParams(options.body).get("payload"));
    if (payload.verification_only && verificationAttempts++ === 0) throw Error("transient read failure");
    if (payload.action === "create_guest_and_inquiry") {
      creates++;
      assert.ok(new URLSearchParams(options.body).get("payload").length < 16000);
      assert.equal(payload.inquiry_row, undefined);
      assert.equal(payload.record.message_questions, longRequest);
      assert.equal(payload.guest_row.status, "active");
      assert.equal(payload.guest_row.inquiry_id, undefined);
      rows.push(payload.record);
    }
    return Response.json({ ok: true, records: rows });
  });
  const env = { N8N_CRM_ADMIN_URL: "https://crm.example.test", N8N_CRM_ADMIN_TOKEN: "test", MBW_CRM_VERIFIED_SAVE_ENABLED: "false", MBW_PORTFOLIO_DB: db };
  const first = await linkAmazonReferral(db, env, lead.id, "staff@example.test");
  assert.equal(first, "INQ-" + referral.reference);
  assert.equal(await linkAmazonReferral(db, env, lead.id, "staff@example.test"), first);
  assert.equal(creates, 1);
  assert.equal(verificationAttempts, 2);
  rows.push(amazon, { ...amazon, inquiry_id: "INQ-QA-ARCHIVED", status: "duplicate" });
  assert.deepEqual((await amazonCrmProjections(db, env)).map(row => row.crm_inquiry_id), [amazon.inquiry_id]);
});

const gatewayRequest = new Function("$input", readFileSync(new URL("../../deployment/mobile-app/crm-gateway-request.js", import.meta.url), "utf8"));

test("the protected gateway permits only branded, reference-bound Amazon creates", () => {
  const request = body => gatewayRequest({ first: () => ({ json: { body: { payload: JSON.stringify(body) } } }) });
  const record = referralCrmRecord(referral, "INQ-" + referral.reference, "G-" + referral.reference);
  const payload = { action: "create_guest_and_inquiry", request_id: referral.reference.slice(4), record, guest_row: { guest_id: record.guest_id } };
  const [result] = request({ ...payload, inquiry_row: { inquiry_id: "INQ-UNRELATED", payment_status: "paid" } });
  assert.deepEqual(JSON.parse(result.json.payload).inquiry_row, record);
  for (const patch of [{ marketing_brand_id: "mbw" }, { inquiry_id: "INQ-UNRELATED" }, { payment_status: "paid" }]) {
    assert.throws(() => request({ ...payload, record: { ...record, ...patch } }), /Invalid Amazon referral/);
  }
  assert.equal(request({ action: "list_inquiries" })[0].json.action, "list_inquiries");
});
