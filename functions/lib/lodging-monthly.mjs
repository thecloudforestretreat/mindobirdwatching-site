import { lodgingPartners } from '../../admin/assets/js/lodging-performance-model.mjs';
import { lodgingSheetCall } from './lodging-performance.mjs';

const masterEndpoint = 'https://n8n.mindobirdwatching.com/webhook/mbw-monthly-lodging-master';

export async function monthlyLodgingBookings(env, brand, period, send = fetch) {
  const { start, end } = period;
  let rows;
  if (brand === 'MBW') {
    const data = await lodgingSheetCall(env, { action: 'read', start, end }, send);
    if (!Array.isArray(data.partners)) throw new Error('Missing MBW booking counts');
    const counts = new Map(data.partners.map(row => [row.location_id, row.confirmed_stays]));
    rows = lodgingPartners.filter(partner => counts.has(partner.locationId)).map(({ locationId, name }) => ({
      id: locationId, name, confirmedStays: counts.get(locationId),
    }));
  } else if (brand === 'MT') {
    const data = await lodgingSheetCall(env, { action: 'read', start, end }, send, masterEndpoint);
    if (data.brand !== brand || data.start !== start || data.end !== end || !Array.isArray(data.rows)) {
      throw new Error('Mindo Tours booking report does not match the request');
    }
    rows = data.rows.map(({ id, name, confirmedStays }) => ({ id, name, confirmedStays }));
  } else {
    throw new Error('Unsupported brand');
  }

  const ids = new Set();
  for (const { id, name, confirmedStays } of rows) {
    if (typeof id !== 'string' || !id || ids.has(id) || typeof name !== 'string' || !name
        || !Number.isSafeInteger(confirmedStays) || confirmedStays < 0) {
      throw new Error('Invalid lodging report row');
    }
    ids.add(id);
  }
  rows = rows.filter(row => row.confirmedStays > 0).sort((a, b) => a.name.localeCompare(b.name));
  return { rows, total: rows.reduce((total, row) => total + row.confirmedStays, 0) };
}
