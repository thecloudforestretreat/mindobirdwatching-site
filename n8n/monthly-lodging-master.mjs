import { lodgingSheetDate } from './lodging-partner-sheet.mjs';

export function masterLodgingCounts(valueRanges, request) {
  if (valueRanges?.length !== 7) throw new Error('Incomplete master lodging data');
  const [bookings, links, statuses, verification, offerings, partners, names] = valueRanges.map(range => range.values || []);
  if (bookings[0]?.[0] !== 'booking_id' || links[0]?.[0] !== 'brand_id'
      || statuses[0]?.[0] !== 'booking_status' || verification[0]?.[1] !== 'referral_verification'
      || offerings[0]?.[0] !== 'offering_id' || partners[0]?.[0] !== 'partner_id' || names[0]?.[0] !== 'public_name') {
    throw new Error('Master lodging column headers changed');
  }
  const lodging = new Map(offerings.slice(1).filter(row => row[4] === 'Lodging').map(row => [row[0], row[1]]));
  const partnerNames = new Map(partners.slice(1).map(([id], index) => [id, names[index + 1]?.[0]]));
  const totals = new Map();
  const ids = new Set();
  for (let i = 1; i < bookings.length; i++) {
    const [id, rawDate] = bookings[i];
    const [brand, partner, offering] = links[i] || [];
    const [qa, state] = verification[i] || [];
    if (!id || brand !== 'MT' || state !== 'Verified Mindo Tours booking'
        || /^(true|yes|1|test)$/i.test(String(qa ?? '').trim())
        || !['Confirmed', 'Completed'].includes(statuses[i]?.[0]) || lodging.get(offering) !== partner) continue;
    const date = lodgingSheetDate(rawDate);
    if (!date || date < request.start || date > request.end) continue;
    const name = partnerNames.get(partner);
    if (!name || ids.has(id)) throw new Error('Unresolved or duplicate verified lodging booking');
    ids.add(id);
    const row = totals.get(partner) || { id: partner, name, confirmedStays: 0 };
    row.confirmedStays++;
    totals.set(partner, row);
  }
  return { ok: true, brand: 'MT', start: request.start, end: request.end, rows: [...totals.values()] };
}
