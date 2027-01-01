import { configuredRole, verifyIdentity } from "../../_middleware.js";
import { mediaYearDatabase, readJanuaryArchive } from "../../_shared/media-year-archive.js";

const ADMIN = "https://admin.mindobirdwatching.com";
const BASELINE_MONTH = "2026-01";
const MAX_RECORDS = 1200;
const SOURCES = {
  facebook: { id: /^\d{12,30}$/, source: "Facebook Business Suite" },
  youtube: { id: /^[\w-]{11}$/, source: "YouTube Studio" },
  instagram: { id: /^\d{12,30}$/, source: "Instagram Insights" }
};

function reply(body, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

function setup(db) {
  return db.prepare(`CREATE TABLE IF NOT EXISTS media_year_baselines (
    month TEXT PRIMARY KEY, payload TEXT NOT NULL, imported_at TEXT NOT NULL
  )`).run();
}

export function validateBaseline(input) {
  if (input?.month !== BASELINE_MONTH || !Array.isArray(input.posts) ||
      !input.posts.length || input.posts.length > MAX_RECORDS) return null;

  const seen = new Set();
  const posts = [];
  for (const post of input.posts) {
    const source = Object.hasOwn(SOURCES, post?.platform) ? SOURCES[post.platform] : null;
    const day = post?.published_date;
    const id = post?.content_id;
    const key = `${post?.platform}|${id}`;
    const validCount = value => value === null || Number.isSafeInteger(value) && value >= 0;
    if (!source || typeof id !== "string" || !source.id.test(id) || seen.has(key) ||
        !/^2026-01-(0[1-9]|[12]\d|3[01])$/.test(day || "") ||
        !validCount(post.normalized_24h_total) || !validCount(post.normalized_7d_total) ||
        (post.normalized_24h_total !== null && post.normalized_7d_total !== null &&
         post.normalized_7d_total < post.normalized_24h_total)) return null;

    seen.add(key);
    posts.push({ platform: post.platform, content_id: id, published_date: day,
      type: "reel", timing_eligible: true, source: source.source,
      normalized_24h_total: post.normalized_24h_total, normalized_7d_total: post.normalized_7d_total });
  }
  return posts;
}

export async function onRequestGet({ request, env }) {
  if (new URL(request.url).origin !== ADMIN) return reply({ ok: false }, 404);
  const db = mediaYearDatabase(env);
  if (!db) return reply({ ok: false, message: "The historical metrics store is unavailable." }, 503);
  await setup(db);
  const [row, currentPosts] = await Promise.all([
    db.prepare("SELECT payload, imported_at FROM media_year_baselines WHERE month = ?").bind(BASELINE_MONTH).first(),
    readJanuaryArchive(db)
  ]);
  return reply({ ok: true, posts: row ? JSON.parse(row.payload) : [], current_posts: currentPosts, imported_at: row?.imported_at || null });
}

export async function onRequestPut({ request, env }) {
  if (new URL(request.url).origin !== ADMIN || request.headers.get("Origin") !== ADMIN) return reply({ ok: false }, 404);
  let email;
  try { email = await verifyIdentity(request.headers.get("Cf-Access-Jwt-Assertion")); }
  catch { return reply({ ok: false, message: "Sign in to MBW Admin to import the baseline." }, 401); }
  if (configuredRole(env, email) !== "owner") return reply({ ok: false, message: "The MBW owner can import the baseline." }, 403);

  const db = mediaYearDatabase(env);
  if (!db) return reply({ ok: false, message: "The historical metrics store is unavailable." }, 503);
  const raw = await request.text();
  if (raw.length > 280000) return reply({ ok: false, message: "The January baseline file is too large." }, 413);
  let input;
  try { input = JSON.parse(raw); }
  catch { return reply({ ok: false, message: "Choose a valid January 2026 baseline JSON file." }, 400); }
  const posts = validateBaseline(input);
  if (!posts) return reply({ ok: false, message: "The January baseline contains invalid or duplicate measurements." }, 400);

  await setup(db);
  const importedAt = new Date().toISOString();
  await db.prepare(`INSERT INTO media_year_baselines(month, payload, imported_at) VALUES (?, ?, ?)
    ON CONFLICT(month) DO UPDATE SET payload = excluded.payload, imported_at = excluded.imported_at`)
    .bind(BASELINE_MONTH, JSON.stringify(posts), importedAt).run();
  return reply({ ok: true, posts, imported_at: importedAt });
}
