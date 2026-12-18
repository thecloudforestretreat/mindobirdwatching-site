import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("../deployment/multi-invoice-ledger/amazon-inquiry-intake.gs", import.meta.url), "utf8");

test("The Amazon importer skips only reserved staff tests and still imports genuine authenticated receipts", () => {
  const message = (id, first, last, email, authenticated = true) => ({
    getId: () => id,
    getDate: () => new Date("2026-12-18T17:00:00Z"),
    isInTrash: () => false,
    getFrom: () => "Experience The Amazon <info@experiencetheamazon.com>",
    getSubject: () => "Amazon trip inquiry · Ecuador",
    getPlainBody: () => `First name: ${first}\nLast name: ${last}\nEmail: ${email}\nLanguage: es\nCountry: Ecuador\nTravelers: 1\nPhone: \nStart date: 2027-01-14\nEnd date: 2027-01-15\n\nRainforest trip\n\nConsent: inquiry response only`,
    getRawContent: () => `Authentication-Results: mx.google.com; dkim=${authenticated ? "pass" : "fail"} header.i=@experiencetheamazon.com; dmarc=pass header.from=experiencetheamazon.com\nReply-To: ${email}\n\nbody`
  });
  const messages = [
    message("qa", "Internal", "Test", "mindobirdwatching+amazonqa-live-es@gmail.com"),
    message("legacy", "GA4 QA", "ES", "mindobirdwatching@gmail.com"),
    message("guest", "GA4 QA", "ES", "guest@example.test"),
    message("owner", "Office", "Planner", "mindobirdwatching@gmail.com"),
    message("unverified", "Ordinary", "Guest", "guest2@example.test", false)
  ];
  const routed = [];
  const logs = [];
  const stats = { skipped: 0, imported: 0 };
  const context = {
    console: {info: text => logs.push(text), error: error => assert.fail(error)},
    LockService: {getScriptLock: () => ({tryLock: () => true, releaseLock: () => {}})},
    GmailApp: {search: () => ["thread"], getMessagesForThreads: () => [messages]},
    routeSubmissionToCrm_: record => routed.push(record), stats
  };
  vm.runInNewContext(source + "\nrouteAmazonFormReceipts_({}, {}, Date.now(), 90000, stats);", context);
  assert.deepEqual(routed.map(record => record.sourceRecordId), ["amazon-gmail:guest", "amazon-gmail:owner"]);
  assert.deepEqual(stats, { skipped: 1, imported: 2 });
  assert.deepEqual(logs, ["Amazon QA receipts excluded: 2"]);
});
