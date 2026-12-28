export const RECAP_ID = /^recap_[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const TOUR_DATE = /^\d{4}-\d{2}-\d{2}$/;

export const AUDIT_ERRORS = {
  invalid_json: "Invalid JSON or missing submission details",
  invalid_contributor_number: "Contributor number must have three digits",
  invalid_tour: "Tour date, type or route missing or invalid",
  invalid_species_count: "Checklist must contain 1–300 species",
  invalid_species: "Invalid or duplicate species code",
  invalid_reference: "Invalid recap reference",
  security_check_failed: "Security check missing, expired or rejected",
  security_service_unavailable: "Security verification service unavailable",
  contributor_not_recognized: "Contributor number not recognised by n8n",
  reference_conflict: "Reference already belongs to a different saved checklist",
  workflow_http_error: "n8n returned an HTTP error",
  workflow_unconfirmed: "n8n did not verify a saved checklist",
  workflow_timeout: "Timed out waiting for n8n",
  workflow_unavailable: "Could not reach n8n",
  unexpected_error: "Unexpected error while handling the attempt",
};

const schema = new WeakMap();

export function auditDatabase(env) {
  const db = env.MBW_GUIDE_AUDIT_DB || env.MBW_ATTRIBUTION_DB;
  if (!db) throw new Error("guide_audit_binding_unavailable");
  return db;
}

async function ensureSchema(db) {
  if (!schema.has(db)) {
    const ready = db.batch([
      db.prepare(`CREATE TABLE IF NOT EXISTS guide_submission_attempts (
        attempt_id TEXT PRIMARY KEY,
        received_at TEXT NOT NULL,
        tour_date TEXT,
        recap_id TEXT,
        status TEXT NOT NULL CHECK (status IN ('received', 'saved', 'failed')),
        error_code TEXT,
        http_status INTEGER,
        workflow_status INTEGER,
        finished_at TEXT
      )`),
      db.prepare("CREATE INDEX IF NOT EXISTS guide_attempts_received ON guide_submission_attempts (received_at DESC, attempt_id DESC)"),
      db.prepare("CREATE INDEX IF NOT EXISTS guide_attempts_tour ON guide_submission_attempts (tour_date, received_at DESC, attempt_id DESC)"),
      db.prepare("CREATE INDEX IF NOT EXISTS guide_attempts_recap ON guide_submission_attempts (recap_id, received_at DESC, attempt_id DESC)"),
    ]).catch(error => {
      schema.delete(db);
      throw error;
    });
    schema.set(db, ready);
  }
  await schema.get(db);
}

export async function recordGuideAttempt(db, {id, receivedAt, tourDate, recapId}) {
  await ensureSchema(db);
  await db.prepare(`INSERT INTO guide_submission_attempts
    (attempt_id, received_at, tour_date, recap_id, status) VALUES (?, ?, ?, ?, 'received')`)
    .bind(id, receivedAt, tourDate, recapId).run();
}

export async function finishGuideAttempt(db, id, {status, errorCode, httpStatus, workflowStatus}) {
  const result = await db.prepare(`UPDATE guide_submission_attempts
    SET status=?, error_code=?, http_status=?, workflow_status=?, finished_at=?
    WHERE attempt_id=? AND status='received'`)
    .bind(status, errorCode, httpStatus, workflowStatus, new Date().toISOString(), id).run();
  if (result.meta?.changes !== 1) throw new Error("guide_audit_update_missing");
}

export async function listGuideAttempts(db, {tourDate, recapId, page}) {
  await ensureSchema(db);
  const conditions = [];
  const values = [];
  if (tourDate) { conditions.push("tour_date=?"); values.push(tourDate); }
  if (recapId) { conditions.push("recap_id=?"); values.push(recapId); }
  const where = conditions.length ? "WHERE " + conditions.join(" AND ") : "";
  const {results} = await db.prepare(`SELECT attempt_id, received_at, tour_date, recap_id, status,
    error_code, http_status, workflow_status, finished_at FROM guide_submission_attempts
    ${where} ORDER BY received_at DESC, attempt_id DESC LIMIT 51 OFFSET ?`)
    .bind(...values, (page - 1) * 50).all();
  return {rows:results.slice(0, 50), hasNext:results.length > 50};
}
