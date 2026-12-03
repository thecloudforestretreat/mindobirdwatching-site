const headers = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'private, no-store' };
const reply = (body, status = 200) => Response.json(body, { status, headers });

export async function onRequestGet({ request, env }) {
  // Staff authorization is enforced by the admin host's root middleware.
  if (new URL(request.url).hostname !== 'admin.mindobirdwatching.com') return reply({ error: 'not_found' }, 404);
  const db = env.MBW_ATTRIBUTION_DB;
  if (!db) return reply({ error: 'attribution_database_unavailable' }, 503);
  const from = new Date(Date.now() - 30 * 86400000).toISOString();
  const realSessions = `substr(s.session_id, 1, 3) <> 'qa_'
    AND lower(COALESCE(s.utm_content, s.last_touch_content, s.first_touch_content, '')) NOT GLOB 'qa_*'
    AND lower(COALESCE(s.utm_campaign, s.last_touch_campaign, s.first_touch_campaign, '')) NOT GLOB 'qa_*'
    AND lower(COALESCE(s.utm_source, '')) <> 'qa'`;
  try {
    const sources = prefix => db.prepare(`SELECT COALESCE(NULLIF(${prefix}_touch_source, ''), 'unknown') AS source,
      COALESCE(NULLIF(${prefix}_touch_medium, ''), 'unknown') AS medium, COUNT(*) AS count
      FROM sessions s WHERE s.session_started_at >= ? AND ${realSessions}
      GROUP BY 1, 2 ORDER BY count DESC, source LIMIT 50`).bind(from);
    const [first, latest, journey, contacts, outcomes] = await db.batch([
      sources('first'), sources('last'),
      db.prepare(`SELECT e.event_name AS name, json_extract(e.event_data, '$.category') AS category,
        json_extract(e.event_data, '$.language') AS language, json_extract(e.event_data, '$.detail') AS detail, COUNT(*) AS count
        FROM attribution_events e JOIN sessions s ON s.session_id = e.session_id
        WHERE e.event_source = 'website_journey' AND e.occurred_at >= ? AND ${realSessions}
        GROUP BY 1, 2, 3, 4 ORDER BY name, category, language, detail`).bind(from),
      db.prepare(`SELECT ci.channel, CASE
        WHEN lower(ci.cta_location) LIKE '%float%' OR lower(ci.cta_location) LIKE '%sticky%' THEN 'floating'
        WHEN lower(ci.cta_location) LIKE '%hero%' THEN 'hero'
        WHEN lower(ci.cta_location) LIKE '%nav%' OR lower(ci.cta_location) LIKE '%header%' THEN 'header'
        WHEN lower(ci.cta_location) LIKE '%footer%' THEN 'footer'
        WHEN ci.channel = 'email_form' THEN 'form'
        WHEN ci.cta_location IS NOT NULL THEN 'content' ELSE 'unknown' END AS placement, COUNT(*) AS count
        FROM contact_intents ci JOIN sessions s ON s.session_id = ci.session_id
        WHERE ci.occurred_at >= ? AND ${realSessions} GROUP BY 1, 2 ORDER BY 1, 2`).bind(from),
      db.prepare(`SELECT e.event_name AS name, COALESCE(json_extract(e.event_data, '$.source'), 'unknown') AS source, COUNT(*) AS count
        FROM attribution_events e JOIN sessions s ON s.session_id = e.session_id
        WHERE e.event_source = 'crm_provider_outcome' AND e.occurred_at >= ? AND ${realSessions}
        GROUP BY 1, 2 ORDER BY 1, 2`).bind(from)
    ]);
    return reply({ ok: true, from, first: first.results, latest: latest.results, journey: journey.results, contacts: contacts.results, outcomes: outcomes.results });
  } catch (error) {
    console.error('Journey summary failed', error);
    return reply({ error: 'journey_report_failed' }, 500);
  }
}
