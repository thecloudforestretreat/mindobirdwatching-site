import { configuredRole, verifyIdentity } from "../../_middleware.js";

const adminOrigin = "https://admin.mindobirdwatching.com";
const response = (status, body) => Response.json(body, {
  status, headers: { "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
});

function departureKey(date, kind, id) {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const day = new Date(date);
  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== date) return null;
  if (typeof id !== "string" || !/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(id)) return null;
  if (kind !== "departure" && (kind !== "inquiry" || !/^INQ-/i.test(id))) return null;
  return JSON.stringify([date, kind, id]);
}

async function handle({ request, env }) {
  const url = new URL(request.url);
  if (url.origin !== adminOrigin || (request.method === "POST" && request.headers.get("origin") !== adminOrigin)) {
    return response(403, { error: "Open through MBW Admin." });
  }
  let email;
  try { email = await verifyIdentity(request.headers.get("Cf-Access-Jwt-Assertion")); }
  catch { return response(401, { error: "Sign in through MBW Admin." }); }
  if (!["owner", "agent"].includes(configuredRole(env, email))) return response(403, { error: "Admin access required." });
  const db = env.MBW_CRM_INDEX_DB;
  if (!db) return response(503, { error: "Shared capacity is temporarily unavailable." });

  let body;
  if (request.method === "POST") {
    if (!/^application\/json(?:;|$)/i.test(request.headers.get("content-type") || "")) {
      return response(415, { error: "JSON required." });
    }
    const raw = await request.text();
    if (raw.length > 1024) return response(413, { error: "Request too large." });
    try { body = JSON.parse(raw); } catch { return response(400, { error: "Invalid capacity request." }); }
  } else {
    body = Object.fromEntries(url.searchParams);
  }
  const key = departureKey(body?.date, body?.kind, body?.id);
  if (!key) return response(400, { error: "Invalid departure." });
  const read = () => db.prepare("SELECT capacity, revision FROM crm_departure_capacity WHERE departure_key = ?")
    .bind(key).first().then(row => row ?? { capacity: null, revision: 0 });

  try {
    if (request.method === "GET") return response(200, await read());
    const { capacity, revision } = body;
    if ((capacity !== null && (!Number.isSafeInteger(capacity) || capacity < 1 || capacity > 999))
        || !Number.isSafeInteger(revision) || revision < 0) {
      return response(400, { error: "Invalid capacity or revision." });
    }
    const result = revision === 0
      ? await db.prepare(`INSERT INTO crm_departure_capacity (departure_key, capacity, revision, updated_at, updated_by)
          VALUES (?, ?, 1, CURRENT_TIMESTAMP, ?) ON CONFLICT(departure_key) DO NOTHING`).bind(key, capacity, email).run()
      : await db.prepare(`UPDATE crm_departure_capacity SET capacity = ?, revision = revision + 1, updated_at = CURRENT_TIMESTAMP,
          updated_by = ? WHERE departure_key = ? AND revision = ?`).bind(capacity, email, key, revision).run();
    if (result.meta.changes !== 1) {
      return response(409, { ...await read(), error: "Another admin updated capacity. Review the latest value before changing it." });
    }
    return response(200, { capacity, revision: revision + 1 });
  } catch {
    return response(503, { error: "Shared capacity is temporarily unavailable." });
  }
}

export const onRequestGet = handle;
export const onRequestPost = handle;
