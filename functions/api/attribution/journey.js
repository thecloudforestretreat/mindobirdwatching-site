import { lodgingIds } from "../../../assets/js/recommendation-event-data.mjs";

const headers = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'private, no-store' };
const reply = (body, status = 200) => Response.json(body, { status, headers });

const aliases = new Map(Object.entries({
  'chatgpt.com': 'chatgpt', 'chat.openai.com': 'chatgpt', 'perplexity.ai': 'perplexity',
  'claude.ai': 'claude', 'gemini.google.com': 'gemini', 'copilot.microsoft.com': 'copilot',
  'google.com': 'google', 'bing.com': 'bing', 'duckduckgo.com': 'duckduckgo', 'ecosia.org': 'ecosia',
  'facebook.com': 'facebook', 'instagram.com': 'instagram', 'tiktok.com': 'tiktok', 't.co': 'x',
  fb: 'facebook', ig: 'instagram', twitter: 'x', 'twitter.com': 'x', 'x.com': 'x',
}));
const ai = new Set(['chatgpt', 'perplexity', 'claude', 'gemini', 'copilot']);
const sources = new Set([...ai, 'google', 'google_business_profile', 'bing', 'yahoo', 'duckduckgo', 'ecosia',
  'facebook', 'instagram', 'meta', 'x', 'linkedin', 'tiktok', 'youtube', 'reddit', 'pinterest',
  'whatsapp', 'experienceecuador', 'mindobirdwatching', 'mbw_guide', 'mbw_lodging_partner', 'newsletter', 'email', 'tripadvisor', 'viator']);

function normalizeSource(value) {
  const key = String(value || '').toLowerCase().trim().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/$/, '');
  const source = aliases.get(key) || key;
  return sources.has(source) ? source : 'unknown';
}

function rollupSources(rows) {
  const counts = new Map();
  for (const row of rows) {
    const source = normalizeSource(row.source);
    const medium = ai.has(source) ? 'ai_referral' : source === 'unknown' && row.medium !== 'referral' ? 'unknown' : row.medium;
    const key = `${source}/${medium}`;
    const existing = counts.get(key) || { source, medium, count: 0 };
    existing.count += Number(row.count) || 0;
    counts.set(key, existing);
  }
  return Array.from(counts.values()).sort((a, b) => b.count - a.count || a.source.localeCompare(b.source));
}

function dateBoundary(day, nextDay = false) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const utc = new Date(`${day}T00:00:00Z`);
  if (!Number.isFinite(+utc) || utc.toISOString().slice(0, 10) !== day) return null;
  if (nextDay) utc.setUTCDate(utc.getUTCDate() + 1);
  const offset = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', timeZoneName: 'longOffset' })
    .formatToParts(new Date(+utc + 5 * 3600000)).find(part => part.type === 'timeZoneName').value;
  const [, sign, hours, minutes, seconds = '0'] = offset.match(/^GMT([+-])(\d{2}):(\d{2})(?::(\d{2}))?$/);
  const offsetMs = (Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds)) * 1000;
  return new Date(+utc + (sign === '-' ? offsetMs : -offsetMs)).toISOString();
}

export async function onRequestGet({ request, env }) {
  // Staff authorization is enforced by the admin host's root middleware.
  const url = new URL(request.url);
  if (url.hostname !== 'admin.mindobirdwatching.com') return reply({ error: 'not_found' }, 404);
  const db = env.MBW_ATTRIBUTION_DB;
  if (!db) return reply({ error: 'attribution_database_unavailable' }, 503);
  const start = url.searchParams.get('start');
  const end = url.searchParams.get('end');
  const all = url.searchParams.get('range') === 'all';
  const from = all || (end && !start) ? null : start ? dateBoundary(start) : new Date(Date.now() - 30 * 86400000).toISOString();
  const to = all || !end ? null : dateBoundary(end, true);
  if (!all && ((start && !from) || (end && !to) || (from && to && from >= to))) return reply({ error: 'invalid_date_range' }, 400);
  const windowFor = column => `${from ? `${column} >= ? AND ` : ''}${to ? `${column} < ? AND ` : ''}`;
  const dates = [from, to].filter(Boolean);
  const realSessions = `substr(s.session_id, 1, 3) <> 'qa_'
    AND lower(COALESCE(s.utm_content, s.last_touch_content, s.first_touch_content, '')) NOT GLOB 'qa_*'
    AND lower(COALESCE(s.utm_campaign, s.last_touch_campaign, s.first_touch_campaign, '')) NOT GLOB 'qa_*'
    AND lower(COALESCE(s.utm_source, '')) <> 'qa'
    AND 'internal-booking-router-verification' NOT IN (lower(COALESCE(s.utm_campaign,'')), lower(COALESCE(s.first_touch_campaign,'')), lower(COALESCE(s.last_touch_campaign,'')))`;
  try {
    const sourceCounts = prefix => db.prepare(`SELECT COALESCE(NULLIF(${prefix}_touch_source, ''), 'unknown') AS source,
      COALESCE(NULLIF(${prefix}_touch_medium, ''), 'unknown') AS medium, COUNT(*) AS count
      FROM sessions s WHERE ${windowFor('s.session_started_at')}${realSessions}
      GROUP BY 1, 2`).bind(...dates);
    const [first, latest, journey, contacts, outcomes, confirmed, linkedStripe, coverage, partnerReferrals] = await db.batch([
      sourceCounts('first'), sourceCounts('last'),
      db.prepare(`SELECT e.event_name AS name, json_extract(e.event_data, '$.category') AS category,
        json_extract(e.event_data, '$.language') AS language,
        CASE WHEN json_type(e.event_data, '$.detail') = 'object' THEN
          COALESCE(json_extract(e.event_data, '$.detail.map_action'), json_extract(e.event_data, '$.detail.booking_provider'),
            json_extract(e.event_data, '$.detail.recommendation_assist'), json_extract(e.event_data, '$.detail.surface'))
          ELSE json_extract(e.event_data, '$.detail') END AS detail,
        json_extract(e.event_data, '$.detail.lodging_id') AS lodging_id,
        json_extract(e.event_data, '$.detail.lodging_option') AS lodging_option,
        json_extract(e.event_data, '$.detail.placement') AS placement, COUNT(*) AS count
        FROM attribution_events e JOIN sessions s ON s.session_id = e.session_id
        WHERE e.event_source = 'website_journey' AND ${windowFor('e.occurred_at')}${realSessions}
        GROUP BY 1, 2, 3, 4, 5, 6, 7 ORDER BY name, category, language, detail`).bind(...dates),
      db.prepare(`SELECT ci.channel, CASE
        WHEN lower(ci.cta_location) LIKE '%float%' OR lower(ci.cta_location) LIKE '%sticky%' THEN 'floating'
        WHEN lower(ci.cta_location) LIKE '%hero%' THEN 'hero'
        WHEN lower(ci.cta_location) LIKE '%nav%' OR lower(ci.cta_location) LIKE '%header%' THEN 'header'
        WHEN lower(ci.cta_location) LIKE '%footer%' THEN 'footer'
        WHEN ci.channel = 'email_form' THEN 'form'
        WHEN ci.cta_location IS NOT NULL THEN 'content' ELSE 'unknown' END AS placement, COUNT(*) AS count
        FROM contact_intents ci JOIN sessions s ON s.session_id = ci.session_id
        WHERE ${windowFor('ci.occurred_at')}${realSessions} GROUP BY 1, 2 ORDER BY 1, 2`).bind(...dates),
      db.prepare(`SELECT e.event_name AS name, COALESCE(json_extract(e.event_data, '$.source'), 'unknown') AS source, COUNT(*) AS count
        FROM attribution_events e JOIN sessions s ON s.session_id = e.session_id
        WHERE e.event_source = 'crm_provider_outcome' AND ${windowFor('e.occurred_at')}${realSessions}
        GROUP BY 1, 2 ORDER BY 1, 2`).bind(...dates),
      db.prepare(`SELECT DISTINCT l.inquiry_id FROM attribution_events e
        JOIN attribution_links l ON l.attribution_link_id = e.attribution_link_id
        JOIN sessions s ON s.session_id = e.session_id
        WHERE e.event_source = 'crm_provider_outcome' AND e.event_name = 'confirmed_booking'
          AND l.link_status = 'active' AND ${realSessions}`).bind(),
      db.prepare(`SELECT DISTINCT l.inquiry_id, v.consent_status
        FROM attribution_links l
        JOIN crm_contacts c ON c.crm_contact_id = l.crm_contact_id AND c.inquiry_id = l.inquiry_id
        JOIN contact_intents i ON i.contact_intent_id = c.contact_intent_id
          AND i.session_id = c.session_id AND i.visitor_id = c.visitor_id
        JOIN visitors v ON v.visitor_id = c.visitor_id
        JOIN sessions s ON s.session_id = c.session_id AND s.visitor_id = c.visitor_id
        WHERE l.link_status = 'active' AND c.match_status = 'matched'
          AND l.payment_method = 'stripe' AND substr(l.invoice_id,1,3) = 'in_' AND ${realSessions}`).bind(),
      db.prepare(`SELECT MIN(e.occurred_at) AS since FROM attribution_events e JOIN sessions s ON s.session_id = e.session_id
        WHERE e.event_source = 'website_journey' AND ${realSessions}`).bind(),
      db.prepare(`SELECT s.last_touch_content AS lodging_id, COUNT(*) AS count FROM sessions s
        WHERE ${windowFor('s.session_started_at')}${realSessions}
          AND s.last_touch_source = 'mbw_lodging_partner' AND s.last_touch_medium = 'partner'
          AND s.last_touch_campaign = 'mindo_lodging_guide'
        GROUP BY 1 ORDER BY count DESC, lodging_id`).bind(...dates)
    ]);
    return reply({ ok: true, from, to, first: rollupSources(first.results), latest: rollupSources(latest.results),
      journey: journey.results, contacts: contacts.results, outcomes: outcomes.results,
      lodging_partner_referrals: partnerReferrals.results.filter(row => lodgingIds.includes(row.lodging_id)),
      journey_since: coverage.results[0]?.since, confirmed_inquiries: confirmed.results.map(row => row.inquiry_id),
      stripe_invoice_links: linkedStripe.results.map(row => ({ inquiry_id: row.inquiry_id, consent_accepted: row.consent_status === "accepted" })) });
  } catch (error) {
    console.error('Journey summary failed', error);
    return reply({ error: 'journey_report_failed' }, 500);
  }
}
