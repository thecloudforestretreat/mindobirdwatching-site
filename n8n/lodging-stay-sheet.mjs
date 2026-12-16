import { lodgingSheetDate, validLodgingDate } from './lodging-partner-sheet.mjs';

export function staySheetRequest(input, locations) {
  const { location_id, date, reference, guests, referral_id } = input || {};
  const booking = typeof reference === 'string' ? reference : '';
  if (!locations.includes(location_id) || !validLodgingDate(date)
      || !/^MBW-STAY-[a-f0-9-]{36}$/.test(referral_id || '')
      || !/^[\p{L}\p{N}][\p{L}\p{N} ._/#-]{0,79}$/u.test(booking)
      || /^(qa|test|synthetic|demo)([-_ :]|$)/i.test(booking)
      || (guests !== null && (!Number.isInteger(guests) || guests < 1 || guests > 1000))) {
    throw new Error('Invalid confirmed stay');
  }
  return { location_id, date, reference, guests, referral_id };
}

export function prepareConfirmedStay(values, request) {
  const [locations, log, statuses] = values.map(range => range.values || []);
  const expected = ['Referral ID', 'Date', 'Location ID', 'Partner name', 'Brand', 'Attribution method', 'Booking reference'];
  if (!expected.every((title, i) => log[0]?.[i] === title) || statuses[0]?.[0] !== 'Booking status') {
    throw new Error('Unexpected referral log columns');
  }
  const partners = locations.filter(row => row[0] === request.location_id);
  if (partners.length !== 1 || !partners[0][1]) throw new Error('Lodging partner is missing or duplicated');
  const matchReference = value => String(value ?? '').normalize('NFKC').trim().replace(/\s+/gu, ' ').toUpperCase();
  const key = matchReference(request.reference);
  const matches = log.flatMap((row, i) => row[2] === request.location_id && row[4] === 'Mindo Bird Watching'
    && matchReference(row[6]) === key ? [{ row, status: statuses[i]?.[0] }] : []);
  if (matches.length) {
    const last = matches.at(-1);
    const earliestConfirmed = matches.filter(entry => ['Confirmed', 'Completed'].includes(entry.status))
      .map(entry => lodgingSheetDate(entry.row[1])).filter(Boolean).sort()[0];
    const same = last.row[0] && ['Confirmed', 'Completed'].includes(last.status) && earliestConfirmed === request.date;
    return { ok: true, state: same ? 'existing' : 'conflict', location_id: request.location_id,
      ...(same ? { referral_id: last.row[0], date: request.date } : {}) };
  }
  return { state: 'append', values: [request.referral_id, request.date, request.location_id, partners[0][1],
    'Mindo Bird Watching', 'Other', request.reference, request.guests ?? '', '', '', 'Confirmed'] };
}

export function confirmedStayReceipt(response, expected) {
  const row = response?.updates?.updatedData?.values?.[0];
  if (response?.updates?.updatedRows !== 1 || !row || row[0] !== expected[0] || row[1] !== expected[1]
      || row[2] !== expected[2] || row[4] !== expected[4] || row[6] !== expected[6] || row[10] !== 'Confirmed') {
    throw new Error('The Sheets response could not verify the saved stay');
  }
  return { ok: true, state: 'saved', referral_id: row[0], location_id: row[2], date: row[1] };
}
