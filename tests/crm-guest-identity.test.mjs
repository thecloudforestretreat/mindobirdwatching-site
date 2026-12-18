import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("../deployment/multi-invoice-ledger/crm-router.gs", import.meta.url), "utf8");

function database() {
  const tables = { crm_inquiries: [], crm_guests: [] };
  let locked = false;
  let failInquiry = false;
  let sequence = 0;
  const context = vm.createContext({
    Utilities: { formatDate: date => date.toISOString().slice(0, 19) },
    Session: { getScriptTimeZone: () => "America/New_York" },
    LockService: { getScriptLock: () => ({
      tryLock: () => {
        assert.equal(locked, false);
        locked = true;
        return true;
      },
      releaseLock: () => { locked = false; },
    }) },
    SpreadsheetApp: { flush: () => assert.equal(locked, true) },
  });
  vm.runInContext(source, context);
  Object.assign(context, {
    makeId_: prefix => prefix + "-QA-" + ++sequence,
    nowIso_: () => "2026-12-16T07:00:00",
    getObjects_: table => {
      assert.equal(locked, true);
      return tables[table].filter(Boolean);
    },
    getObjectsWithRowNumbers_: table => {
      assert.equal(locked, true);
      return tables[table].flatMap((row, i) => row ? [{ row, rowNumber: i + 2 }] : []);
    },
    writeObjectToRow_: (table, row, value) => {
      assert.equal(locked, true);
      tables[table][row - 2] = value;
    },
    appendObject_: (table, value) => {
      assert.equal(locked, true);
      if (table === "crm_inquiries" && failInquiry) {
        failInquiry = false;
        throw new Error("simulated inquiry write failure");
      }
      tables[table].push({ ...value });
    },
  });
  return {
    tables, context,
    ss: { getSheetByName: name => name },
    failNextInquiry: () => { failInquiry = true; },
  };
}

function request(db, { id = "INQ-QA-001", guestId = "G-QA-001", date = "2027-02-09",
  email = "test@example.invalid", phone = "12025550104", returning = false, ...extra } = {}) {
  const guest = { guest_id: guestId, full_name: "QA Traveler", email, phone_raw: phone };
  return db.context.createStaffInquiry_({
    mode: returning ? "create_returning_inquiry" : "create_guest_and_inquiry",
    guest_row: guest,
    inquiry_row: {
      ...guest, inquiry_id: id, requested_date_start: date, status: "new",
      service_type: "Private tour", ...extra,
    },
  }, db.ss);
}

test("same guest and trip replay do not create a duplicate profile or inquiry", () => {
  const db = database();
  const first = request(db);
  assert.equal(first.ok, true);
  assert.equal(request(db).replayed, true);
  assert.match(request(db, { id: "INQ-QA-002", guestId: "G-QA-002", email: "TEST@EXAMPLE.INVALID" }).error, /Duplicate trip/);
  assert.equal(db.tables.crm_guests.length, 1);
  assert.equal(db.tables.crm_inquiries.length, 1);
});

test("staff and intake share a profile, and returning trips keep separate inquiries", () => {
  const db = database();
  db.tables.crm_guests.push(null);
  const intake = db.context.upsertGuest_(db.ss, {
    email: "test@example.invalid", emailNormalized: "test@example.invalid",
    phoneNormalized: "12025550104", fullName: "QA Traveler",
  }, "2026-12-16T07:00:00");
  const first = request(db);
  const later = request(db, { id: "INQ-QA-002", guestId: "G-QA-002", date: "2027-03-10" });
  const explicit = request(db, { id: "INQ-QA-003", guestId: intake.guest_id, date: "2027-06-01", returning: true });
  assert.equal(first.record.guest_id, intake.guest_id);
  assert.equal(later.record.guest_id, intake.guest_id);
  assert.equal(explicit.record.guest_id, intake.guest_id);
  assert.deepEqual(db.tables.crm_inquiries.map(row => row.return_sequence), ["1", "2", "3"]);
  assert.equal(db.tables.crm_guests.filter(Boolean).length, 1);
  assert.equal(db.tables.crm_guests[0], null);
});

test("an inquiry write retry reuses the profile even after a partial failure", () => {
  const db = database();
  db.failNextInquiry();
  assert.throws(() => request(db), /simulated inquiry write failure/);
  assert.equal(db.tables.crm_guests.length, 1);
  assert.equal(request(db).ok, true);
  assert.equal(db.tables.crm_guests.length, 1);
  assert.equal(db.tables.crm_inquiries.length, 1);
});

test("matching a pre-existing profile does not overwrite its real data across blank sheet rows", () => {
  const db = database();
  const unrelated = { guest_id: "G-QA-OTHER", email: "other@example.invalid", full_name: "Other Traveler" };
  db.tables.crm_guests.push(null, unrelated, { guest_id: "G-QA-ORIGINAL", email: "test@example.invalid" });
  const match = db.context.upsertGuest_(db.ss, {
    email: "TEST@EXAMPLE.INVALID", emailNormalized: "test@example.invalid", fullName: "QA Traveler",
  }, "2026-12-16T07:00:00");
  assert.equal(match.guest_id, "G-QA-ORIGINAL");
  assert.deepEqual(db.tables.crm_guests[1], unrelated);
  assert.equal(db.tables.crm_guests[2].full_name, "QA Traveler");
});

test("a shared telephone does not merge different email identities", () => {
  const db = database();
  request(db);
  const second = request(db, { id: "INQ-QA-002", guestId: "G-QA-002", email: "second@example.invalid" });
  assert.equal(second.record.guest_id, "G-QA-002");
  assert.throws(() => request(db, { id: "INQ-QA-003", guestId: "G-QA-003", email: "" }), /identity_ambiguous/);
  assert.equal(db.tables.crm_guests.length, 2);
});

test("ambiguous historic duplicate rows and contradictory quotes produce no writes", () => {
  const db = database();
  request(db);
  db.tables.crm_guests.push({ ...db.tables.crm_guests[0] });
  assert.throws(() => request(db, { id: "INQ-QA-002", guestId: "G-QA-002" }), /identity_ambiguous/);
  assert.equal(db.tables.crm_inquiries.length, 1);
  assert.throws(() => request(db, { quote_sent_at: "2026-12-16", quote_status: "not_sent" }), /Not Sent/);
});
