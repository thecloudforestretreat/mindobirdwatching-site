const ttlMs = 30000;
const chunkSize = 512000;
export const inquiryIndexDb = env => env?.MBW_CRM_INDEX_DB;

export async function initializeInquiryIndex(db) {
  await db.batch([
    db.prepare("CREATE TABLE IF NOT EXISTS crm_inquiry_index_state (id INTEGER PRIMARY KEY, revision TEXT NOT NULL, refreshed_at INTEGER NOT NULL)"),
    db.prepare("CREATE TABLE IF NOT EXISTS crm_inquiry_index_chunks (snapshot TEXT NOT NULL, position INTEGER NOT NULL, payload TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (snapshot, position))"),
    db.prepare("CREATE TABLE IF NOT EXISTS crm_inquiry_gateway_samples (id INTEGER PRIMARY KEY, duration_ms INTEGER NOT NULL)"),
    db.prepare("INSERT OR IGNORE INTO crm_inquiry_index_state VALUES (1, 'initial', 0)"),
  ]);
}

export async function readInquiryIndex(db) {
  const { results } = await db.prepare(`
    SELECT revision, refreshed_at, payload FROM crm_inquiry_index_state
    LEFT JOIN crm_inquiry_index_chunks ON snapshot = revision AND refreshed_at >= ?
    WHERE id = 1 ORDER BY position
  `).bind(Date.now() - ttlMs).all();
  const state = results[0];
  const fresh = state.refreshed_at >= Date.now() - ttlMs;
  const encoded = fresh ? results.map(row => row.payload || "").join("") : "";
  let records = null;
  if (fresh && state.revision.startsWith("gzip:") && encoded) {
    const bytes = Uint8Array.from(atob(encoded), character => character.charCodeAt(0));
    records = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).json();
  }
  return { revision: state.revision, records };
}

export async function replaceInquiryIndex(db, revision, records) {
  const next = "gzip:" + crypto.randomUUID();
  const bytes = new Uint8Array(await new Response(
    new Blob([JSON.stringify(records)]).stream().pipeThrough(new CompressionStream("gzip"))
  ).arrayBuffer());
  const encoded = typeof bytes.toBase64 === "function"
    ? bytes.toBase64()
    : btoa(bytes.reduce((output, value) => output + String.fromCharCode(value), ""));
  const createdAt = Date.now();
  const chunks = [];
  for (let offset = 0; offset < encoded.length; offset += chunkSize) {
    chunks.push(db.prepare("INSERT INTO crm_inquiry_index_chunks VALUES (?, ?, ?, ?)")
      .bind(next, offset, encoded.slice(offset, offset + chunkSize), createdAt));
  }
  // Commit bounded requests, then switch the active snapshot only after every
  // chunk exists. A concurrent refresh or write changes the expected revision.
  for (let start = 0; start < chunks.length; start += 4) {
    await db.batch(chunks.slice(start, start + 4));
  }
  await db.prepare("UPDATE crm_inquiry_index_state SET revision = ?, refreshed_at = ? WHERE id = 1 AND revision = ?")
    .bind(next, Date.now(), revision).run();
  // Cleanup is independent of publication. Failed cleanup is retried on the next fill.
  await Promise.resolve(db.prepare("DELETE FROM crm_inquiry_index_chunks WHERE created_at < ? AND snapshot != (SELECT revision FROM crm_inquiry_index_state WHERE id = 1)")
    .bind(createdAt - 120000).run()).catch(() => {});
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
