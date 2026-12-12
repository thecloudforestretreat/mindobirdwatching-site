const activityCodes = new Set([
  'MBW011', 'MBW012', 'MBW014', 'MBW015', 'MBW016',
  'ACT003', 'ACT004', 'ACT009', 'ACT010', 'ACT011', 'ACT011-L1', 'ACT011-L2', 'ACT011-L3',
  'ACT013', 'ACT015', 'ACT016', 'ACT017', 'ACT017-R2', 'ACT017-BF', 'ACT018', 'ACT019', 'ACT020', 'ACT021',
]);
const tourCodes = new Set([
  'MBW002', 'MBW004', 'MBW005', 'MBW006', 'MBW007', 'MBW008', 'MBW009', 'MBW010',
  'MBW017', 'MBW019', 'OSO001', 'OSO002', 'TOUR001', 'TOUR002',
]);
const confirmed = new Set(['booked', 'confirmed', 'completed']);
const excluded = new Set(['cancelled', 'canceled', 'closed', 'did_not_book', 'duplicate', 'spam', 'archived']);
const datePattern = /^\d{4}-\d{2}-\d{2}(?=$|T| )/;
const ecuadorDay = new Intl.DateTimeFormat('en-CA', {timeZone: 'America/Guayaquil'});

function status(value) {
  return String(value || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
}

function dateOnly(value) {
  return datePattern.exec(String(value || '').trim())?.[0] || '';
}

export function activityBookingWindow(now = new Date()) {
  const through = ecuadorDay.format(now);
  const start = new Date(`${through}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() - 89);
  return {from: start.toISOString().slice(0, 10), through};
}

function product(row, includeTours) {
  const selected = String(row.product_selected || row.product_code || '').trim();
  const code = /^(?:MBW|ACT|OSO|TOUR)\d{3}(?:-[A-Z0-9]+)?(?=$|\s)/i.exec(selected)?.[0].toUpperCase();
  if (!activityCodes.has(code) && !(includeTours && tourCodes.has(code))) return '';
  if (code !== 'ACT011') return code;
  // The CRM also uses ACT011 for tubing records with no specified level.
  const level = /\b(?:level|nivel)\s+(III|II|I)\b/i.exec(`${selected} ${row.tour || row.tour_type || ''}`)?.[1]?.length;
  return level ? `ACT011-L${level}` : 'ACT011';
}

function itineraryItems(row) {
  for (const raw of [row.tour_items_json, row.tour_items]) {
    if (!raw) continue;
    try {
      const items = Array.isArray(raw) ? raw : JSON.parse(raw);
      if (Array.isArray(items)) return items.filter(item => item && typeof item === 'object');
    } catch {
      // Older inquiries may store their usable itinerary in the other column.
    }
  }
  return [];
}

export function countActivityBookings(records, window = activityBookingWindow(), {includeTours = false} = {}) {
  const parties = new Set();
  const counts = {};
  const count = (inquiry, code, day) => {
    if (!code || day < window.from || day > window.through) return;
    const key = JSON.stringify([inquiry, code, day]);
    if (parties.has(key)) return;
    parties.add(key);
    counts[code] = (counts[code] || 0) + 1;
  };

  for (const row of records) {
    const inquiry = String(row?.inquiry_id || '').trim();
    const parentStatus = status(row?.status);
    if (!inquiry || excluded.has(parentStatus) || row.superseded_by_inquiry_id
      || ['true', 'yes', '1'].includes(status(row.is_archived))) continue;

    const primaryCode = product(row, includeTours);
    const primaryDate = dateOnly(row.requested_date_start) || dateOnly(row.requested_date);
    let explicitPrimary = false;
    for (const item of itineraryItems(row)) {
      const code = product(item, includeTours);
      const itemDate = dateOnly(item.date) || dateOnly(item.tour_date);
      const primary = item.id === 'primary';
      const sameProduct = code && code === primaryCode;
      if (primary || (sameProduct && (!itemDate || itemDate === primaryDate))) explicitPrimary = true;
      const itemStatus = status(item.status || (primary ? row.status : ''));
      if (confirmed.has(itemStatus)) count(inquiry, code || (primary ? primaryCode : ''), itemDate || (primary ? primaryDate : ''));
    }

    if (!explicitPrimary && confirmed.has(parentStatus)) count(inquiry, primaryCode, primaryDate);
  }

  return {...window, counts};
}
