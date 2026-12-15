const ttlMs = 30000;
export const inquiryIndexDb = env => env?.MBW_CRM_INDEX_DB;

export async function initializeInquiryIndex(db) {
  await db.batch([
    db.prepare("CREATE TABLE IF NOT EXISTS crm_inquiry_index_state (id INTEGER PRIMARY KEY, revision TEXT NOT NULL, refreshed_at INTEGER NOT NULL)"),
    db.prepare("CREATE TABLE IF NOT EXISTS crm_inquiry_index_rows (position INTEGER PRIMARY KEY, payload TEXT NOT NULL)"),
    db.prepare("CREATE TABLE IF NOT EXISTS crm_inquiry_gateway_samples (id INTEGER PRIMARY KEY, duration_ms INTEGER NOT NULL)"),
    db.prepare("INSERT OR IGNORE INTO crm_inquiry_index_state VALUES (1, 'initial', 0)"),
  ]);
}

export async function readInquiryIndex(db) {
  const { results } = await db.prepare(`
    SELECT revision, refreshed_at, payload FROM crm_inquiry_index_state
    LEFT JOIN crm_inquiry_index_rows ON refreshed_at >= ?
    WHERE id = 1 ORDER BY position
  `).bind(Date.now() - ttlMs).all();
  const state = results[0];
  return {
    revision: state.revision,
    records: state.refreshed_at >= Date.now() - ttlMs
      ? results.filter(row => row.payload !== null).map(row => JSON.parse(row.payload))
      : null,
  };
}

export async function replaceInquiryIndex(db, revision, records) {
  const next = crypto.randomUUID();
  const statements = [
    db.prepare("UPDATE crm_inquiry_index_state SET revision = ?, refreshed_at = ? WHERE id = 1 AND revision = ?")
      .bind(next, Date.now(), revision),
    db.prepare("DELETE FROM crm_inquiry_index_rows WHERE (SELECT revision FROM crm_inquiry_index_state WHERE id = 1) = ?").bind(next),
  ];
  // One bind holds each small JSON batch. The transaction publishes all rows together.
  const encoder = new TextEncoder();
  let offset = 0;
  while (offset < records.length) {
    const chunk = [];
    let bytes = 2;
    for (const record of records.slice(offset)) {
      const item = JSON.stringify(record);
      const size = encoder.encode(item).length + 1;
      if (chunk.length && bytes + size > 90000) break;
      chunk.push(item);
      bytes += size;
    }
    statements.push(db.prepare(`
      INSERT INTO crm_inquiry_index_rows (position, payload)
      SELECT ? + CAST(key AS INTEGER), value FROM json_each(?)
      WHERE (SELECT revision FROM crm_inquiry_index_state WHERE id = 1) = ?
    `).bind(offset, "[" + chunk.join(",") + "]", next));
    offset += chunk.length;
  }
  await db.batch(statements);
}

export async function invalidateInquiryIndex(env) {
  const db = inquiryIndexDb(env);
  if (!db) return;
  try {
    await db.prepare("UPDATE crm_inquiry_index_state SET revision = ?, refreshed_at = 0 WHERE id = 1")
      .bind(crypto.randomUUID()).run();
  } catch { /* An unavailable index falls back to the gateway and expires independently. */ }
}

export async function recordInquiryGatewaySample(db, durationMs) {
  await db.batch([
    db.prepare("INSERT INTO crm_inquiry_gateway_samples (duration_ms) VALUES (?)").bind(Math.round(durationMs)),
    db.prepare("DELETE FROM crm_inquiry_gateway_samples WHERE id <= (SELECT MAX(id) - 200 FROM crm_inquiry_gateway_samples)"),
  ]);
}

export async function inquiryGatewayP95(db) {
  return db.prepare(`
    WITH ranked AS (
      SELECT duration_ms, ROW_NUMBER() OVER (ORDER BY duration_ms) AS rank,
        COUNT(*) OVER () AS samples FROM crm_inquiry_gateway_samples
    )
    SELECT duration_ms, samples FROM ranked WHERE rank = (95 * samples + 99) / 100
  `).first();
}
