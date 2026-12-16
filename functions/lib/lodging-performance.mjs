import { lodgingPartners, partnerLocations } from '../../admin/assets/js/lodging-performance-model.mjs';
import { dateBoundary, realSessions } from './website-journey-report.mjs';

const easternDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
});
const dayMs = 86400000;
const sheetEndpoint = 'https://n8n.mindobirdwatching.com/webhook/mbw-lodging-partners';

export function lodgingPeriod(month, now = new Date()) {
  const parts = Object.fromEntries(easternDate.formatToParts(now).map(part => [part.type, part.value]));
  const today = `${parts.year}-${parts.month}-${parts.day}`;
  if (!month) {
    const start = new Date(Date.parse(today + 'T00:00:00Z') - 29 * dayMs).toISOString().slice(0, 10);
    return { start, end: today, month: null };
  }
  if (!/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month) || month > today.slice(0, 7)) return null;
  const [year, number] = month.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, number, 0)).getUTCDate();
  return { start: month + '-01', end: month === today.slice(0, 7) ? today : `${month}-${lastDay}`, month };
}

async function readWebsiteActivity(db, period) {
  if (!db) throw new Error('website_source_unavailable');
  const lodgingId = "json_extract(e.event_data, '$.detail.lodging_id')";
  const { results } = await db.prepare(`SELECT ${lodgingId} AS lodging_id,
    SUM(e.event_name = 'lodging_profile_view') AS views,
    SUM(e.event_name = 'partner_booking_click') AS booking_clicks,
    SUM(e.event_name = 'tour_inquiry_completed') AS assisted_inquiries
    FROM attribution_events e JOIN sessions s ON s.session_id = e.session_id
    WHERE e.event_source = 'website_journey' AND e.occurred_at >= ? AND e.occurred_at < ?
      AND ${lodgingId} IS NOT NULL
      AND (e.event_name IN ('lodging_profile_view', 'partner_booking_click') OR
        (e.event_name = 'tour_inquiry_completed' AND json_extract(e.event_data, '$.detail.recommendation_assist') = 'profile'))
      AND ${realSessions}
    GROUP BY 1`).bind(dateBoundary(period.start), dateBoundary(period.end, true)).all();
  return new Map(results.map(row => [row.lodging_id, row]));
}

export async function lodgingSheetCall(env, body, send = fetch, endpoint = sheetEndpoint) {
  const token = String(env.N8N_CRM_ADMIN_TOKEN || '').trim();
  if (!token) throw new Error('lodging_sheet_not_configured');
  const response = await send(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-MBW-CRM-Key': token },
    body: JSON.stringify(body),
    // Reject redirects below without forwarding the Admin header to a different URL.
    redirect: 'manual',
    signal: AbortSignal.timeout(14000),
  });
  if (!response.ok) throw new Error('lodging_sheet_http_' + response.status);
  const result = await response.json();
  if (!result?.ok) throw new Error('lodging_sheet_invalid_response');
  return result;
}

function nonnegative(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

export async function lodgingPerformance(env, period) {
  const [activity, sheet] = await Promise.allSettled([
    readWebsiteActivity(env.MBW_ATTRIBUTION_DB, period),
    lodgingSheetCall(env, { action: 'read', start: period.start, end: period.end }),
  ]);
  const activities = activity.status === 'fulfilled' ? activity.value : null;
  const sheetData = sheet.status === 'fulfilled' && Array.isArray(sheet.value?.partners) ? sheet.value : null;
  const sheetError = sheetData ? undefined
    : /^lodging_sheet_[a-z0-9_]+$/.test(sheet.reason?.message || '')
      ? sheet.reason.message : 'lodging_sheet_unavailable';
  const locations = new Map([...partnerLocations].map(([id, locationId]) => [locationId, id]));
  const preferred = {};
  const connected = new Set();
  const stays = new Map();
  if (Array.isArray(sheetData?.partners)) {
    for (const row of sheetData.partners) {
      const id = locations.get(row.location_id);
      if (!id || typeof row.preferred !== 'boolean') continue;
      preferred[id] = row.preferred;
      connected.add(row.location_id);
      if (Number.isSafeInteger(row.confirmed_stays) && row.confirmed_stays >= 0) stays.set(row.location_id, row.confirmed_stays);
    }
  }
  const rows = lodgingPartners.map(({ id, locationId, name, lodgingId }) => {
    const activityRow = activities?.get(lodgingId);
    const tracked = activities && lodgingId;
    return {
      id, name, hasProfile: Boolean(lodgingId), preferred: preferred[id] ?? null,
      views: tracked ? nonnegative(activityRow?.views) : null,
      bookingClicks: tracked ? nonnegative(activityRow?.booking_clicks) : null,
      assistedInquiries: tracked ? nonnegative(activityRow?.assisted_inquiries) : null,
      confirmedStays: connected.has(locationId) ? stays.get(locationId) ?? null : null,
    };
  });
  return { ok: true, period, websiteAvailable: Boolean(activities), sheetAvailable: Boolean(sheetData), sheetError, preferred, rows };
}
