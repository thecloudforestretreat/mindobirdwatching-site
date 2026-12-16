export function dateBoundary(day, nextDay = false) {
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

export const realSessions = `substr(s.session_id, 1, 3) <> 'qa_'
    AND lower(COALESCE(s.utm_content, s.last_touch_content, s.first_touch_content, '')) NOT GLOB 'qa_*'
    AND lower(COALESCE(s.utm_campaign, s.last_touch_campaign, s.first_touch_campaign, '')) NOT GLOB 'qa_*'
    AND lower(COALESCE(s.utm_source, '')) <> 'qa'
    AND 'internal-booking-router-verification' NOT IN (lower(COALESCE(s.utm_campaign,'')), lower(COALESCE(s.first_touch_campaign,'')), lower(COALESCE(s.last_touch_campaign,'')))`;
