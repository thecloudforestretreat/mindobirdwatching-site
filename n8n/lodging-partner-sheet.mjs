export function validLodgingDate(date) {
  return typeof date === 'string' && /^[1-9]\d{3}-\d{2}-\d{2}$/.test(date)
    && new Date(Date.parse(date + 'T00:00:00Z')).toJSON()?.slice(0, 10) === date;
}

export function validateLodgingRequest(body, allowedLocations) {
  if (body?.action === 'read' && validLodgingDate(body.start) && validLodgingDate(body.end)
      && body.start <= body.end && Date.parse(body.end) - Date.parse(body.start) < 31 * 86400000) {
    return { action: 'read', start: body.start, end: body.end };
  }
  if (body?.action === 'set_preferred' && allowedLocations.includes(body.location_id)
      && typeof body.preferred === 'boolean') {
    return { action: 'set_preferred', location_id: body.location_id, preferred: body.preferred };
  }
  throw new Error('Invalid lodging request');
}

export function lodgingSheetDate(value) {
  if (typeof value === 'number' && value >= 1 && value <= 2958465) {
    return new Date(Date.UTC(1899, 11, 30) + Math.floor(value) * 86400000).toISOString().slice(0, 10);
  }
  const date = String(value ?? '').trim();
  return validLodgingDate(date) ? date : '';
}

export function prepareLodgingSheetResult(values, request, allowedLocations) {
  if (values?.length !== 6 || values[1].values?.[0]?.[0] !== 'Preferred') {
    throw new Error('The partner register is missing the Preferred column');
  }
  const [locations, preferred, core, brand, references, statuses] = values.map(range => range.values || []);
  const rows = new Map();
  for (const [index, [id]] of locations.entries()) {
    if (!allowedLocations.includes(id)) continue;
    if (rows.has(id)) throw new Error('Duplicate lodging location ID');
    rows.set(id, { index, location_id: id, preferred: preferred[index + 1]?.[0] === true, confirmed_stays: 0 });
  }
  if (request.action === 'set_preferred') {
    const row = rows.get(request.location_id);
    if (!row) throw new Error('Lodging location is missing from the register');
    return { action: request.action, location_id: request.location_id, preferred: request.preferred, row: row.index + 2 };
  }
  const bookings = new Map();
  for (const [index, [referral, value, id]] of core.entries()) {
    if (!rows.has(id) || brand[index]?.[0] !== 'Mindo Bird Watching') continue;
    const reference = String(references[index]?.[0] ?? '').trim().toLowerCase();
    if (!reference || [referral, reference].some(value => /^(?:qa|test|synthetic|demo)(?:[-_ :]|$)/i.test(String(value ?? '').trim()))) continue;
    const date = lodgingSheetDate(value);
    const status = statuses[index]?.[0];
    if (!date || !['Inquiry', 'Confirmed', 'Completed', 'Canceled'].includes(status)) continue;
    const key = JSON.stringify([id, reference]);
    const prior = bookings.get(key) || { id, latest: '', status: '', confirmedDate: '' };
    if (date >= prior.latest) {
      prior.latest = date;
      prior.status = status;
    }
    if (['Confirmed', 'Completed'].includes(status) && (!prior.confirmedDate || date < prior.confirmedDate)) {
      prior.confirmedDate = date;
    }
    bookings.set(key, prior);
  }
  for (const booking of bookings.values()) {
    if (['Confirmed', 'Completed'].includes(booking.status)
        && booking.confirmedDate >= request.start && booking.confirmedDate <= request.end) {
      rows.get(booking.id).confirmed_stays++;
    }
  }
  return { ok: true, partners: [...rows.values()].map(({ index, ...row }) => row) };
}
