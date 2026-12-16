import assert from 'node:assert/strict';
import { test } from 'node:test';
import { monthlyBookingsCsv } from '../admin/assets/js/lodging-performance-model.mjs';
import { onRequestGet } from '../functions/api/admin/lodging-monthly.js';
import { monthlyLodgingBookings } from '../functions/lib/lodging-monthly.mjs';
import { masterLodgingCounts } from '../n8n/monthly-lodging-master.mjs';

const period = { month: '2026-11', start: '2026-11-01', end: '2026-11-30' };
const verified = 'Verified Mindo Tours booking';

test('master accepts only verified, in-month Mindo Tours lodging bookings', () => {
  const rows = [
    ['one', 46332, 'MT', 'P1', 'O1', 'Confirmed', false, verified],
    ['two', '2026-11-30', 'MT', 'P1', 'O1', 'Completed', false, verified],
    ['other-brand', '2026-11-10', 'MBW', 'P1', 'O1', 'Confirmed', false, verified],
    ['other-month', '2026-12-01', 'MT', 'P1', 'O1', 'Confirmed', false, verified],
    ['test', '2026-11-06', 'MT', 'P1', 'O1', 'Confirmed', true, verified],
    ['canceled', '2026-11-06', 'MT', 'P1', 'O1', 'Cancelled', false, verified],
    ['unverified', '2026-11-06', 'MT', 'P1', 'O1', 'Confirmed', false, 'Needs verification'],
    ['activity', '2026-11-06', 'MT', 'P2', 'O2', 'Confirmed', false, verified],
    ['different-property', '2026-11-06', 'MT', 'P2', 'O1', 'Confirmed', false, verified],
  ];
  const series = (headers, first, last = first + 1) => [headers, ...rows.map(row => row.slice(first, last))];
  const result = masterLodgingCounts([
    series(['booking_id', 'booking_date'], 0, 2), series(['brand_id', 'partner_id', 'offering_id'], 2, 5),
    series(['booking_status'], 5), series(['qa_test', 'referral_verification'], 6, 8),
    [['offering_id'], ['O1', 'P1', '', '', 'Lodging'], ['O2', 'P2', '', '', 'Activity']],
    [['partner_id'], ['P1'], ['P2']], [['public_name'], ['First lodge'], ['Second business']],
  ].map(values => ({ values })), period);
  assert.deepEqual(result, {
    ok: true, brand: 'MT', start: period.start, end: period.end,
    rows: [{ id: 'P1', name: 'First lodge', confirmedStays: 2 }],
  });
});

test('routes the same request to distinct brand sources and validates the master period', async () => {
  const env = { N8N_CRM_ADMIN_TOKEN: 'fixture' };
  const mbw = await monthlyLodgingBookings(env, 'MBW', period, async (url, options) => {
    assert.match(url, /\/mbw-lodging-partners$/);
    assert.deepEqual(JSON.parse(options.body), { action: 'read', start: period.start, end: period.end });
    return Response.json({ ok: true, partners: [{ location_id: 'PP-023', confirmed_stays: 1 }] });
  });
  const custom = { id: 'ORG-0001', name: '= Lodge', confirmedStays: 3, booking_reference: 'private' };
  const mt = await monthlyLodgingBookings(env, 'MT', period, async url => {
    assert.match(url, /\/mbw-monthly-lodging-master$/);
    return Response.json({ ok: true, brand: 'MT', start: period.start, end: period.end, rows: [custom] });
  });
  assert.equal(mbw.total, 1);
  assert.equal(mt.total, 3);
  assert.equal(mt.rows[0].booking_reference, undefined);
  await assert.rejects(monthlyLodgingBookings(env, 'MT', period, async () =>
    Response.json({ ok: true, brand: 'MBW', start: period.start, end: period.end, rows: [] })), /does not match/);
  const csv = monthlyBookingsCsv({ ...mt, brand: 'MT', period });
  assert.match(csv, /"Mindo Tours","2026-11","2026-11-01","2026-11-30","'= Lodge","3"/);
  assert.doesNotMatch(csv, /Mindo Bird Watching|private/);
});

test('monthly route requires admin access, a supported brand and a valid month', async () => {
  const route = '/api/admin/lodging-monthly?brand=MT&month=2026-11';
  assert.equal((await onRequestGet({ request: new Request('https://admin.mindobirdwatching.com' + route), env: {} })).status, 401);
  for (const search of ['brand=CAT&month=2026-11', 'brand=MT&month=2026-13', 'brand=MT']) {
    const result = await onRequestGet({ request: new Request('http://localhost/api/admin/lodging-monthly?' + search), env: {} });
    assert.equal(result.status, 400);
  }
});
