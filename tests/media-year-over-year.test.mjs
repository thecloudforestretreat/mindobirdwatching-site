import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import analytics from "../admin/assets/js/media-analytics.js";
import { onRequestGet, validateBaseline } from "../functions/api/admin/media-year-over-year.js";
import { readJanuaryArchive, saveJanuaryArchive } from "../functions/_shared/media-year-archive.js";

const baseline = { platform: "youtube", content_id: "u19TxaDCfG8", type: "reel", timing_eligible: true,
  published_date: "2026-01-04", normalized_24h_total: 10, normalized_7d_total: 100 };
const current = { ...baseline, content_id: "aJb5k1YDaER", result_metric: "Views", published_date: "2027-01-05",
  measurement_age_days: 8, normalized_24h_total: 20, normalized_7d_total: 110 };

test("January compares equal calendar-date bands, preserves missing results, and suppresses partial-period change", () => {
  const compare = (report, age, interval, date) => analytics.januaryComparison([baseline], report, age, interval, date)[2].points;
  const first = compare([current, current], "24h", "week", "2027-01-09")[0];
  assert.deepEqual([first.start, first.end, first.prior.median, first.latest.median, first.latest.measured, first.delta],
    ["2026-01-01", "2026-01-07", 10, 20, 1, 1]);
  const pending = compare([current], "7d", "week", "2027-01-14")[0];
  assert.equal(pending.latest.median, 110);
  assert.equal(pending.delta, null);
  assert.equal(compare([current], "7d", "week", "2027-01-15")[0].delta, .1);
  assert.equal(compare([current], "7d", "day", "2027-01-15")[4].prior.median, null);
  assert.equal(compare([{ ...current, result_metric: "Reach" }], "7d", "week", "2027-01-15")[0].latest.median, null);
  assert.equal(compare([{ ...current, normalized_24h_total: 0 }], "24h", "week", "2027-01-15")[0].delta, -1);
});

test("only verified January-shaped records are importable, and the public host cannot read the baseline", async () => {
  const wrap = (...posts) => ({ month: "2026-01", posts });
  assert.equal(validateBaseline(wrap(baseline)).length, 1);
  assert.equal(validateBaseline(wrap(baseline, baseline)), null);
  assert.equal(validateBaseline(wrap({ ...baseline, normalized_7d_total: 1 })), null);
  assert.equal(validateBaseline(wrap({ ...baseline, published_date: "2026-02-01" })), null);
  assert.equal(validateBaseline(wrap({ ...baseline, normalized_24h_total: "10" })), null);
  const denied = await onRequestGet({ request: new Request("https://mindobirdwatching.com/api/admin/media-year-over-year"), env: {} });
  assert.equal(denied.status, 404);
});

test("the January archive survives a shorter or stale report and a later missing milestone", async () => {
  const sqlite = new DatabaseSync(":memory:");
  const db = { prepare(sql) {
    const stmt = sqlite.prepare(sql);
    return { run: () => stmt.run(), all: () => ({ results: stmt.all() }), bind: (...params) => ({ run: () => stmt.run(...params) }) };
  }, batch(statements) { return statements.map(statement => statement.run()); } };
  try {
    await saveJanuaryArchive(db, { post_results: [current] });
    await saveJanuaryArchive(db, { post_results: [{ ...current, normalized_24h_total: null, normalized_7d_total: null }] });
    await saveJanuaryArchive(db, { data_health: { stale: true }, post_results: [{ ...current, normalized_24h_total: 400 }] });
    await saveJanuaryArchive(db, { post_results: [{ ...current, published_date: "2027-02-01", content_id: "later" }] });
    const archive = await readJanuaryArchive(db);
    assert.equal(archive.length, 1);
    assert.equal(archive[0].normalized_24h_total, 20);
    assert.equal(archive[0].normalized_7d_total, 110);
  } finally { sqlite.close(); }
});

test("the private baseline stays readable when the current-year archive hits its database limit", async t => {
  t.mock.method(console, "error", () => {});
  const importedAt = "2027-01-01T02:00:00.000Z";
  const env = {
    MBW_MEDIA_STUDIO_STORE: { get(key, format) {
      assert.equal(key, "year-over-year:baseline:2026-01");
      assert.equal(format, "json");
      return { posts: [baseline], imported_at: importedAt };
    } },
    MBW_ATTRIBUTION_DB: { prepare() { throw new Error("Daily row read limit exceeded"); } }
  };
  const request = new Request("https://admin.mindobirdwatching.com/api/admin/media-year-over-year");
  const response = await onRequestGet({ request, env });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, posts: [baseline], current_posts: [], imported_at: importedAt });
});
