import { lodgingSheetDate, validLodgingDate } from './lodging-partner-sheet.mjs';

export function historySheetRequest(body, locations) {
  const { action, page, status, location_id, referral_id, revision, date, reference, guests } = body || {};
  const stayStatuses = ['', 'Confirmed', 'Completed', 'Canceled'];
  if (action === 'list' && Number.isSafeInteger(page) && page >= 1 && page <= 10000
      && stayStatuses.includes(status) && (location_id === '' || locations.includes(location_id))) {
    return { action, page, status, location_id };
  }
  if (!['edit', 'cancel'].includes(action) || typeof referral_id !== 'string'
      || !/^[\p{L}\p{N}][\p{L}\p{N} ._/#-]{0,127}$/u.test(referral_id)
      || typeof revision !== 'string' || !revision || revision.length > 768) throw new Error('Invalid stay history request');
  if (action === 'cancel') return { action, referral_id, revision };
  if (!locations.includes(location_id) || !validLodgingDate(date)
      || typeof reference !== 'string' || !/^[\p{L}\p{N}][\p{L}\p{N} ._/#-]{0,79}$/u.test(reference)
      || /^(qa|test|synthetic|demo)([-_ :]|$)/i.test(reference)
      || (guests !== null && (!Number.isInteger(guests) || guests < 1 || guests > 1000))) throw new Error('Invalid stay changes');
  return { action, referral_id, revision, location_id, date, reference, guests };
}

export function stayHistoryRow(row, status) {
  const guests = Number(row?.[7]);
  return {
    referral_id: String(row?.[0] ?? ''), date: lodgingSheetDate(row?.[1]),
    location_id: String(row?.[2] ?? ''), partner_name: String(row?.[3] ?? ''),
    reference: String(row?.[6] ?? ''),
    guests: Number.isSafeInteger(guests) && guests > 0 ? guests : null, status,
  };
}

export function prepareStayHistory(values, request, allowed) {
  const [partners, log, statuses] = values.map(range => range.values || []);
  const header = ['Referral ID', 'Date', 'Location ID', 'Partner name', 'Brand', 'Attribution method', 'Booking reference', 'Guests'];
  if (!header.every((title, index) => log[0]?.[index] === title) || statuses[0]?.[0] !== 'Booking status') {
    throw new Error('Unexpected referral log columns');
  }
  const normalize = text => text.normalize('NFKC').trim().replace(/\s+/gu, ' ').toUpperCase();
  const groupKey = (location, reference) => JSON.stringify([location, normalize(reference)]);
  const byId = new Map();
  const groups = new Map();

  for (const [index, cells] of log.entries()) {
    if (index === 0 || cells[4] !== 'Mindo Bird Watching' || !allowed.includes(cells[2])) continue;
    const stay = stayHistoryRow(cells, statuses[index]?.[0]);
    if (!stay.reference.trim() || [stay.referral_id, stay.reference].some(value => /^(qa|test|synthetic|demo)([-_ :]|$)/i.test(value.trim()))) continue;
    if (stay.referral_id) byId.set(stay.referral_id, (byId.get(stay.referral_id) || 0) + 1);
    const key = groupKey(stay.location_id, stay.reference);
    const group = groups.get(key) || [];
    group.push({ ...stay, row: index + 1, groupKey: key });
    groups.set(key, group);
  }

  function revision(stay) {
    return JSON.stringify([stay.referral_id, stay.location_id, stay.date, stay.reference, stay.guests, stay.status]);
  }

  function editable(stay) {
    return !!stay.date && ['Confirmed', 'Completed'].includes(stay.status)
      && /^[\p{L}\p{N}][\p{L}\p{N} ._/#-]{0,127}$/u.test(stay.referral_id)
      && byId.get(stay.referral_id) === 1 && groups.get(stay.groupKey).length === 1;
  }

  const latest = [...groups.values()].map(group => group.reduce((current, item) =>
    item.date >= current.date ? item : current));
  if (request.action === 'list') {
    const matching = latest.filter(stay => ['Confirmed', 'Completed', 'Canceled'].includes(stay.status)
      && (!request.location_id || stay.location_id === request.location_id)
      && (!request.status || stay.status === request.status));
    matching.sort((a, b) => b.date.localeCompare(a.date) || b.row - a.row);
    const pageSize = 25;
    const start = (request.page - 1) * pageSize;
    return { ok: true, state: 'list', total: matching.length, rows: matching.slice(start, start + pageSize)
      .map(({ row, groupKey: key, ...stay }) => {
        const canEdit = editable({ ...stay, groupKey: key });
        return { ...stay, editable: canEdit, revision: canEdit ? revision(stay) : '' };
      }) };
  }

  const result = state => ({ ok: true, state, referral_id: request.referral_id });
  const stay = latest.find(item => item.referral_id === request.referral_id);
  if (!stay) return result('not_found');
  if (byId.get(stay.referral_id) !== 1) return result('locked');
  if (request.action === 'cancel' && stay.status === 'Canceled') return { ...result('unchanged'), status: 'Canceled' };
  if (!editable(stay)) return result('locked');
  if (revision(stay) !== request.revision) return result('stale');
  const row = stay.row;
  if (request.action === 'cancel') {
    return { state: 'write', row, expected: { ...stay, status: 'Canceled' },
      data: [{ range: 'referral_log!K' + row, values: [['Canceled']] }] };
  }

  const nextKey = groupKey(request.location_id, request.reference);
  if (nextKey !== stay.groupKey && groups.has(nextKey)) return result('conflict');
  const partner = partners.filter(item => item[0] === request.location_id);
  if (partner.length !== 1 || !partner[0][1]) throw new Error('Lodging partner is missing or duplicated');
  const expected = { ...stay, location_id: request.location_id, partner_name: partner[0][1],
    date: request.date, reference: request.reference, guests: request.guests };
  if (revision(stay) === revision(expected)) {
    return { ...result('unchanged'), location_id: stay.location_id, date: stay.date, reference: stay.reference, guests: stay.guests };
  }
  return { state: 'write', row, expected, data: [
    { range: 'referral_log!B' + row + ':D' + row, values: [[expected.date, expected.location_id, expected.partner_name]] },
    { range: 'referral_log!G' + row + ':H' + row, values: [[expected.reference, expected.guests ?? '']] },
  ] };
}

export function verifyStayHistoryChange(values, expected) {
  const [booking, status] = values;
  const raw = booking?.values?.[0];
  const result = stayHistoryRow(raw, status?.values?.[0]?.[0]);
  const fields = ['referral_id', 'date', 'location_id', 'partner_name', 'reference', 'guests', 'status'];
  if (raw?.[4] !== 'Mindo Bird Watching' || fields.some(field => result[field] !== expected[field])) {
    throw new Error('Could not verify the changed lodging stay');
  }
  return { ok: true, state: 'saved', ...result };
}
