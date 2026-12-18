import assert from "node:assert/strict";
import test from "node:test";
import { onRequestGet, summarizeContactSecurity } from "../functions/api/admin/contact-security.js";

const now = new Date("2026-12-18T15:00:00.000Z");
const accepted = { spam_filter: "clear", turnstile: "passed", delivery: "acknowledged" };
const rejected = { spam_filter: "clear", turnstile: "missing_token", delivery: "not_attempted" };
const spam = { spam_filter: "gambling_promotion", turnstile: "not_run", delivery: "not_attempted" };
const key = (time, id) => `contact/${time}/00000000-0000-4000-a000-${id.toString().padStart(12, "0")}`;

test("Contact security summarizes Eastern dates and includes legacy logs without exposing their data", async () => {
  const legacy = key("2026-12-12T05:00:00.000Z", 1);
  const pages = [
    { keys: [{ name: key("2026-12-12T04:59:59.999Z", 2), metadata: accepted }, { name: legacy }], list_complete: false, cursor: "more" },
    { keys: [{ name: key("2026-12-18T12:00:00.000Z", 3), metadata: rejected },
      { name: key("2026-12-18T14:00:00.000Z", 4), metadata: spam },
      { name: key("2026-12-18T15:01:00.000Z", 5), metadata: spam }], list_complete: true }
  ];
  const report = await summarizeContactSecurity({
    async list({ prefix, cursor }) {
      assert.equal(prefix, "contact/");
      return pages[cursor ? 1 : 0];
    },
    async get(names, type) {
      assert.deepEqual(names, [legacy]);
      assert.equal(type, "json");
      return new Map([[legacy, { ...accepted, received_at: "hidden", request_id: "hidden", receipt_fingerprint: "hidden" }]]);
    }
  }, now);
  assert.deepEqual(report.daily.map(day => day.date), ["2026-12-18", "2026-12-17", "2026-12-16", "2026-12-15", "2026-12-14", "2026-12-13", "2026-12-12"]);
  assert.deepEqual(report.totals, { recorded: 3, spamBlocked: 1, turnstileStopped: 1, delivered: 1 });
  assert.equal(report.daily.at(-1).delivered, 1);
  assert.equal(report.breakdown.turnstile.not_run, 1);
  assert.equal(report.breakdown.turnstile.missing_token, 1);
  assert.equal(report.complete, true);
  assert.doesNotMatch(JSON.stringify(report), /hidden|request_id|receipt_fingerprint|contact\//);
});

test("Contact security reports partial counts when previous records or pages are unavailable", async () => {
  const legacy = key("2026-12-18T14:00:00.000Z", 1);
  let pages = 0;
  const report = await summarizeContactSecurity({
    async list() {
      pages++;
      return { keys: [{ name: legacy }], list_complete: false, cursor: "more" };
    },
    async get() { throw new Error("private storage error"); }
  }, now);
  assert.equal(pages, 8);
  assert.equal(report.complete, false);
  assert.equal(report.totals.recorded, 1);
  assert.equal(report.breakdown.spam_filter.unknown, 1);
  assert.doesNotMatch(JSON.stringify(report), /private storage error/);
});

test("Verified QA is excluded from totals, date rows, and all decision breakdowns", async () => {
  const legacyQa = key("2026-12-17T14:00:00.000Z", 10);
  const report = await summarizeContactSecurity({
    async list() {
      return { list_complete: true, keys: [
        { name: legacyQa },
        { name: key("2026-12-18T12:00:00.000Z", 11), metadata: { ...spam, traffic: "qa" } },
        { name: key("2026-12-18T12:01:00.000Z", 12), metadata: { ...rejected, traffic: "qa" } },
        { name: key("2026-12-18T13:00:00.000Z", 13), metadata: spam },
        { name: key("2026-12-18T13:01:00.000Z", 14), metadata: rejected },
        { name: key("2026-12-18T13:02:00.000Z", 15), metadata: accepted }
      ] };
    },
    async get() { return new Map([[legacyQa, { ...accepted, traffic: "qa" }]]); }
  }, now);
  assert.deepEqual(report.totals, { recorded: 3, spamBlocked: 1, turnstileStopped: 1, delivered: 1 });
  assert.deepEqual(report.daily[0], { date: "2026-12-18", ...report.totals });
  assert.equal(report.daily[1].recorded, 0);
  assert.equal(report.breakdown.spam_filter.gambling_promotion, 1);
  assert.equal(report.breakdown.turnstile.missing_token, 1);
  assert.equal(report.breakdown.turnstile.passed, 1);
  assert.equal(report.breakdown.delivery.acknowledged, 1);
  assert.equal(report.complete, true);
  assert.doesNotMatch(JSON.stringify(report), /"traffic"|"qa"|request_id/);
});

test("The endpoint denies public access without reading storage and reports admin storage failures", async () => {
  let reads = 0;
  const env = { MBW_CONTACT_SECURITY_AUDIT: { async list() { reads++; throw new Error("private"); } } };
  const publicResponse = await onRequestGet({ request: new Request("https://mindobirdwatching.com/api/admin/contact-security"), env });
  assert.equal(publicResponse.status, 404);
  assert.equal(reads, 0);
  const adminResponse = await onRequestGet({ request: new Request("https://admin.mindobirdwatching.com/api/admin/contact-security"), env });
  assert.equal(adminResponse.status, 503);
  assert.equal(adminResponse.headers.get("Cache-Control"), "private, no-store");
  assert.deepEqual(await adminResponse.json(), { error: "Contact security counts unavailable" });
});
