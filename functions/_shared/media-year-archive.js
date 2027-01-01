const PLATFORM_METRICS = { instagram: "Reach", facebook: "Media views", youtube: "Views" };

export function mediaYearDatabase(env) {
  return env.MBW_PORTFOLIO_DB || env.MBW_ATTRIBUTION_DB;
}

function setup(db) {
  return db.prepare(`CREATE TABLE IF NOT EXISTS media_january_2027_insights (
    platform TEXT NOT NULL, content_id TEXT NOT NULL, published_date TEXT NOT NULL,
    age INTEGER NOT NULL, day_views INTEGER, week_views INTEGER,
    PRIMARY KEY (platform, content_id)
  )`).run();
}

function valueForAge(value, age, minimum) {
  return age >= minimum && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

export function januaryArchiveRows(report) {
  if (report?.data_health?.stale || report?.reporting_status === "saved") return [];
  return (report?.post_results || []).flatMap(post => {
    const platform = String(post.platform || "").toLowerCase();
    const metric = Object.hasOwn(PLATFORM_METRICS, platform) && PLATFORM_METRICS[platform];
    const id = String(post.content_id || "");
    const age = post.measurement_age_days >= 7 ? 7 : post.measurement_age_days >= 1 ? 1 : 0;
    if (!metric || !/^[\w-]{1,150}$/.test(id) || !/^2027-01-(0[1-9]|[12]\d|3[01])$/.test(post.published_date || "") ||
        post.type !== "reel" || post.timing_eligible !== true || !Number.isFinite(post.measurement_age_days) || !age) return [];
    const comparable = metric.toLowerCase() === String(post.result_metric || "").toLowerCase();
    return [{ platform, id, date: post.published_date, age,
      day: comparable ? valueForAge(post.normalized_24h_total, age, 1) : null,
      week: comparable ? valueForAge(post.normalized_7d_total, age, 7) : null }];
  });
}

export async function saveJanuaryArchive(db, report) {
  const rows = januaryArchiveRows(report);
  if (!rows.length) return;
  await setup(db);
  const query = db.prepare(`INSERT INTO media_january_2027_insights
    (platform, content_id, published_date, age, day_views, week_views) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(platform, content_id) DO UPDATE SET
      published_date = excluded.published_date,
      age = MAX(excluded.age, age),
      day_views = COALESCE(excluded.day_views, day_views),
      week_views = COALESCE(excluded.week_views, week_views)
    WHERE excluded.published_date <> published_date OR excluded.age > age OR
      (excluded.day_views IS NOT NULL AND excluded.day_views IS NOT day_views) OR
      (excluded.week_views IS NOT NULL AND excluded.week_views IS NOT week_views)`);
  for (let i = 0; i < rows.length; i += 80) {
    await db.batch(rows.slice(i, i + 80).map(row => query.bind(row.platform, row.id, row.date, row.age, row.day, row.week)));
  }
}

export async function readJanuaryArchive(db) {
  await setup(db);
  const { results } = await db.prepare("SELECT * FROM media_january_2027_insights ORDER BY published_date, platform, content_id").all();
  return results.map(row => ({
    platform: row.platform, content_id: row.content_id, published_date: row.published_date,
    type: "reel", timing_eligible: true, measurement_age_days: row.age,
    result_metric: PLATFORM_METRICS[row.platform], normalized_24h_total: row.day_views, normalized_7d_total: row.week_views
  }));
}
