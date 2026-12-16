import { lodgingSheetDate, validLodgingDate } from './lodging-partner-sheet.mjs';

export function masterStayRequest(body, proofTypes) {
  const { action, page, status, location_id, referral_id, revision, date, check_in, reference, guests, evidence } = body || {};
  const property = typeof location_id === 'string' && /^OFF-[a-z0-9_-]{1,60}$/i.test(location_id);
  if (action === 'list' && Number.isSafeInteger(page) && page >= 1 && page <= 10000
      && ['', 'Confirmed', 'Completed', 'Canceled'].includes(status) && (location_id === '' || property)) {
    return { action, page, status, location_id };
  }
  const id = typeof referral_id === 'string' && /^[\p{L}\p{N}][\p{L}\p{N} ._/#-]{0,127}$/u.test(referral_id);
  const fresh = typeof revision === 'string' && revision.length > 0 && revision.length <= 768;
  if (action === 'cancel' && id && fresh) return { action, referral_id, revision };
  const allowed = action === 'create'
    ? id && /^MT-STAY-[a-f0-9-]{36}$/.test(referral_id) && proofTypes.includes(evidence)
    : action === 'edit' && id && fresh;
  if (!allowed || !property || !validLodgingDate(date) || !validLodgingDate(check_in)
      || typeof reference !== 'string' || !/^[\p{L}\p{N}][\p{L}\p{N} ._/#-]{0,79}$/u.test(reference)
      || /^(qa|test|synthetic|demo)([-_ :]|$)/i.test(reference)
      || (guests !== null && (!Number.isInteger(guests) || guests < 1 || guests > 1000))) {
    throw new Error('Invalid Mindo Tours stay request');
  }
  return { action, location_id, referral_id, revision, date, check_in, reference, guests, evidence };
}

export function masterStayRegister(ranges) {
  const [core, guests, refs, inquiry, evidence, offerings, partnerIds, partnerNames] = ranges.map(range => range.values || []);
  const headers = [core[0]?.[0], core[0]?.[5], guests[0]?.[0], refs[0]?.[2], inquiry[0]?.[0], evidence[0]?.[3],
    offerings[0]?.[4], partnerIds[0]?.[0], partnerNames[0]?.[0]];
  if (headers.join('|') !== 'booking_id|offering_id|guests|confirmation_reference|inquiry_id|referral_verification|offering_type|partner_id|public_name') {
    throw new Error('Master lodging register columns changed');
  }

  const names = new Map(partnerIds.slice(1).map(([id], i) => [id, partnerNames[i + 1]?.[0]]));
  const properties = new Map();
  for (const [id, partnerId,, label, kind] of offerings.slice(1)) {
    if (kind === 'Lodging' && names.get(partnerId) && /^OFF-[a-z0-9_-]{1,60}$/i.test(id || '')) {
      if (properties.has(id)) throw new Error('Duplicate lodging offering');
      properties.set(id, { id, partnerId, name: names.get(partnerId), label });
    }
  }
  const counts = new Map();
  for (const [id] of core.slice(1)) if (id) counts.set(id, (counts.get(id) || 0) + 1);
  const stays = [];
  for (let i = 1; i < core.length; i++) {
    const [referralId, confirmation, arrival, brand, partnerId, offering] = core[i];
    if (brand !== 'MT' || !referralId || /^(true|yes|1|test)$/i.test(String(evidence[i]?.[2] ?? '').trim())) continue;
    const property = properties.get(offering);
    if (!property || property.partnerId !== partnerId) continue;
    const [sheetStatus,, bookingRef] = refs[i] || [];
    const reference = String(bookingRef ?? '').trim();
    const date = lodgingSheetDate(confirmation);
    const checkIn = lodgingSheetDate(arrival);
    const status = sheetStatus === 'Cancelled' ? 'Canceled' : sheetStatus;
    const size = Number(guests[i]?.[0]);
    stays.push({
      row: i + 1, referral_id: referralId, location_id: offering, partner_id: partnerId,
      partner_name: property.name, date, check_in: checkIn, reference, status,
      guests: Number.isSafeInteger(size) && size > 0 ? size : null,
      evidence: evidence[i]?.[1] || '', verification: evidence[i]?.[3] || '', duplicateId: counts.get(referralId) !== 1,
      has_inquiry: Boolean(inquiry[i]?.[0]),
    });
  }
  return { stays, properties };
}

export function planMasterStay(ranges, request, today) {
  const { stays, properties } = masterStayRegister(ranges);
  const revision = stay => JSON.stringify([
    stay.referral_id, stay.location_id, stay.date, stay.check_in, stay.reference, stay.guests, stay.status, stay.has_inquiry,
  ]);
  const key = (partner, reference) => JSON.stringify([partner, reference.normalize('NFKC').trim().replace(/\s+/gu, ' ').toUpperCase()]);
  const siblings = (partner, reference) => stays.filter(stay => key(stay.partner_id, stay.reference) === key(partner, reference));
  const validStatus = status => ['Confirmed', 'Completed', 'Canceled'].includes(status);
  const editable = stay => !!(stay.date && stay.check_in && stay.reference) && stay.status !== 'Canceled'
    && validStatus(stay.status) && !stay.duplicateId && siblings(stay.partner_id, stay.reference).length === 1
    && stay.verification === 'Verified Mindo Tours booking';

  if (request.action === 'list') {
    const matches = stays.filter(stay => validStatus(stay.status)
      && (!request.location_id || stay.location_id === request.location_id)
      && (!request.status || stay.status === request.status));
    matches.sort((a, b) => b.date.localeCompare(a.date) || b.row - a.row);
    const start = (request.page - 1) * 25;
    const rows = matches.slice(start, start + 25).map(stay => ({
      referral_id: stay.referral_id, location_id: stay.location_id, partner_name: stay.partner_name,
      date: stay.date, check_in: stay.check_in, reference: stay.reference, guests: stay.guests, status: stay.status,
      fixed_property: stay.has_inquiry, editable: editable(stay), revision: editable(stay) ? revision(stay) : '',
    }));
    const countByName = new Map();
    for (const { name } of properties.values()) countByName.set(name, (countByName.get(name) || 0) + 1);
    const options = [...properties.values()].map(({ id, name, label }) => ({
      id, name: countByName.get(name) > 1 ? name + ' · ' + (label || id) + ' (' + id + ')' : name,
    }));
    return { ok: true, state: 'list', total: matches.length, rows, partners: options };
  }

  const result = (state, stay = {}) => ({
    ok: true, state, referral_id: stay.referral_id ?? request.referral_id, location_id: stay.location_id ?? request.location_id,
    date: stay.date, check_in: stay.check_in, reference: stay.reference, guests: stay.guests, status: stay.status,
  });
  const active = stays.find(stay => stay.referral_id === request.referral_id);
  if (request.action !== 'create') {
    if (!active) return result('not_found');
    if (active.duplicateId) return result('locked', active);
    if (request.action === 'cancel' && active.status === 'Canceled') return result('unchanged', active);
    if (!editable(active)) return result('locked', active);
    if (revision(active) !== request.revision) return result('stale', active);
  }

  const sheet = "'Bookings & Referrals'!";
  if (request.action === 'cancel') {
    return { state: 'write', expected: { ...active, status: 'Canceled' },
      data: [{ range: sheet + 'O' + active.row, values: [['Cancelled']] }] };
  }

  const property = properties.get(request.location_id);
  if (!property) return result('invalid_property');
  if (active?.has_inquiry && active.location_id !== property.id) return result('locked', active);
  const duplicates = siblings(property.partnerId, request.reference).filter(stay => stay !== active);
  const expected = {
    ...active, referral_id: request.referral_id, location_id: property.id, partner_id: property.partnerId,
    date: request.date, check_in: request.check_in, reference: request.reference, guests: request.guests,
    status: active?.status || 'Confirmed', evidence: active?.evidence || request.evidence,
  };
  if (duplicates.length) {
    const same = duplicates[0];
    if (request.action === 'create' && duplicates.length === 1 && !same.duplicateId && same.verification === 'Verified Mindo Tours booking'
        && ['Confirmed', 'Completed'].includes(same.status) && same.location_id === expected.location_id
        && same.date === expected.date && same.check_in === expected.check_in && same.guests === expected.guests) {
      return result('existing', same);
    }
    return result('conflict');
  }

  const serial = date => Date.parse(date + 'T00:00:00Z') / 86400000 + 25569;
  if (request.action === 'create') {
    const values = Array(26).fill('');
    const inputs = { 0: expected.referral_id, 1: serial(expected.date), 2: serial(expected.check_in), 3: 'MT',
      4: property.partnerId, 5: property.id, 8: expected.guests ?? '', 13: 'USD', 14: 'Confirmed', 15: 'Manual',
      16: expected.reference, 23: serial(today), 24: expected.evidence, 25: false };
    for (const [column, value] of Object.entries(inputs)) values[column] = value;
    return { state: 'append', expected, values: [values] };
  }

  if (revision(active) === revision(expected)) return result('unchanged', active);
  const n = active.row;
  return { state: 'write', expected, data: [
    { range: sheet + 'B' + n + ':C' + n, values: [[serial(expected.date), serial(expected.check_in)]] },
    { range: sheet + 'E' + n + ':F' + n, values: [[expected.partner_id, expected.location_id]] },
    { range: sheet + 'I' + n, values: [[expected.guests ?? '']] },
    { range: sheet + 'Q' + n, values: [[expected.reference]] },
  ] };
}

export function verifyMasterStay(ranges, expected) {
  const matches = masterStayRegister(ranges).stays.filter(stay => stay.referral_id === expected.referral_id);
  const [stay] = matches;
  const fields = ['location_id', 'partner_id', 'date', 'check_in', 'reference', 'guests', 'status', 'evidence'];
  if (matches.length !== 1 || stay.duplicateId || fields.some(field => stay[field] !== expected[field])
      || (stay.status !== 'Canceled' && stay.verification !== 'Verified Mindo Tours booking')) {
    throw new Error('Could not verify the Mindo Tours booking');
  }
  return { ok: true, state: 'saved', referral_id: stay.referral_id, location_id: stay.location_id,
    date: stay.date, check_in: stay.check_in, reference: stay.reference, guests: stay.guests, status: stay.status };
}
