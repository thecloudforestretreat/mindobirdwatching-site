import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { initializeInquiryIndex, readInquiryIndex, replaceInquiryIndex, invalidateInquiryIndex, recordInquiryGatewaySample, inquiryGatewayP95 } from "../functions/lib/crm-inquiry-index.mjs";

function d1() {
  const sql = new DatabaseSync(":memory:");
  const prepare = query => {
    let args = [];
    return {
      bind(...values) { args = values; return this; },
      run() { return sql.prepare(query).run(...args); },
      all() { return { results: sql.prepare(query).all(...args) }; },
      first() { return sql.prepare(query).get(...args); },
    };
  };
  return {
    prepare,
    async batch(statements) {
      sql.exec("BEGIN");
      try {
        const result = statements.map(statement => statement.run());
        sql.exec("COMMIT");
        return result;
      } catch (error) {
        sql.exec("ROLLBACK");
        throw error;
      }
    },
  };
}

test("CRM index replaces rows atomically, rejects an in-flight pre-write snapshot and expires", async () => {
  const db = d1();
  await initializeInquiryIndex(db);
  const initial = await readInquiryIndex(db);
  assert.equal(initial.records, null);
  const records = Array.from({length: 32}, (_, position) => ({ inquiry_id: "INQ-" + position, position }));
  await replaceInquiryIndex(db, initial.revision, records);
  const saved = await readInquiryIndex(db);
  assert.deepEqual(saved.records, records);
  await invalidateInquiryIndex({ MBW_CRM_INDEX_DB: db });
  await replaceInquiryIndex(db, saved.revision, [{ inquiry_id: "INQ-STALE" }]);
  const invalid = await readInquiryIndex(db);
  assert.equal(invalid.records, null);
  await replaceInquiryIndex(db, invalid.revision, []);
  assert.deepEqual((await readInquiryIndex(db)).records, []);
  db.prepare("UPDATE crm_inquiry_index_state SET refreshed_at = 1").run();
  assert.equal((await readInquiryIndex(db)).records, null);
});

test("gateway timing retains 200 samples and computes nearest-rank p95", async () => {
  const db = d1();
  await initializeInquiryIndex(db);
  for (let duration = 1; duration <= 210; duration++) await recordInquiryGatewaySample(db, duration);
  const result = await inquiryGatewayP95(db);
  assert.equal(result.samples, 200);
  assert.equal(result.duration_ms, 200);
});
