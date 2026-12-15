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
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  }
  const encoded = btoa(binary);
  const statements = [
    db.prepare("UPDATE crm_inquiry_index_state SET revision = ?, refreshed_at = ? WHERE id = 1 AND revision = ?")
      .bind(next, Date.now(), revision),
    db.prepare("DELETE FROM crm_inquiry_index_rows WHERE (SELECT revision FROM crm_inquiry_index_state WHERE id = 1) = ?").bind(next),
  ];
  for (let offset = 0; offset < encoded.length; offset += 60000) {
    statements.push(db.prepare(`
      INSERT INTO crm_inquiry_index_rows (position, payload)
      SELECT ?, ? WHERE (SELECT revision FROM crm_inquiry_index_state WHERE id = 1) = ?
    `).bind(offset, encoded.slice(offset, offset + 60000), next));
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
