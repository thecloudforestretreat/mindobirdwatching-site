import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { partnerLocations, partnerPerformanceCsv } from '../admin/assets/js/lodging-performance-model.mjs';
import { onRequestGet, onRequestPatch } from '../functions/api/admin/lodging-performance.js';
import { lodgingPerformance, lodgingPeriod, lodgingSheetCall } from '../functions/lib/lodging-performance.mjs';
import { dateBoundary } from '../functions/lib/website-journey-report.mjs';
import { lodgingSheetDate, prepareLodgingSheetResult, validateLodgingRequest } from '../n8n/lodging-partner-sheet.mjs';

const allowed = [...partnerLocations.values()];

test('computes inclusive calendar ranges in Eastern time across midnight and DST', () => {
  const now = new Date('2026-12-16T03:00:00Z');
  assert.deepEqual(lodgingPeriod(null, now), { start: '2026-11-16', end: '2026-12-15', month: null });
  assert.deepEqual(lodgingPeriod('2026-12', now), { start: '2026-12-01', end: '2026-12-15', month: '2026-12' });
  assert.equal(lodgingPeriod('2024-02', now).end, '2024-02-29');
  assert.equal(lodgingPeriod('2027-01', now), null);
  assert.equal(dateBoundary('2026-11-01'), '2026-11-01T04:00:00.000Z');
  assert.equal(dateBoundary('2026-11-01', true), '2026-11-02T05:00:00.000Z');
});

test('reads real sessions, maps public and Admin IDs, and preserves unavailable metrics', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE attribution_events (event_name, session_id, event_source, occurred_at, event_data);
    CREATE TABLE sessions (session_id, utm_content, last_touch_content, first_touch_content,
      utm_campaign, last_touch_campaign, first_touch_campaign, utm_source);
    INSERT INTO sessions (session_id) VALUES ('real-en'), ('real-es'), ('qa_test');
    INSERT INTO sessions (session_id, utm_campaign) VALUES ('test-campaign', 'qa_booking');`);
  const insert = db.prepare('INSERT INTO attribution_events VALUES (?, ?, ?, ?, ?)');
  const add = (name, id, session, assist = null, time = '2026-12-08T10:00:00.000Z', source = 'website_journey') =>
    insert.run(name, session, source, time, JSON.stringify({ detail: { lodging_id: id, recommendation_assist: assist } }));
  add('lodging_profile_view', 'sachatamia', 'real-en');
  add('partner_booking_click', 'sachatamia', 'real-es');
  add('tour_inquiry_completed', 'sachatamia', 'real-en', 'profile');
  add('tour_inquiry_completed', 'sachatamia', 'real-es', 'profile');
  add('tour_inquiry_completed', 'sachatamia', 'real-en', 'hub');
  add('tour_inquiry_completed', 'sachatamia', 'real-en', 'profile', '2026-12-17T05:00:00.000Z');
  add('tour_inquiry_completed', 'sachatamia', 'qa_test', 'profile');
  add('lodging_profile_view', 'sachatamia', 'test-campaign');
  add('lodging_profile_view', 'sachatamia', 'real-en', null, undefined, 'other');
  add('lodging_profile_view', 'terrabambu', 'real-en');
  const d1 = { prepare: sql => ({ bind: (...args) => ({ all: async () => ({ results: db.prepare(sql).all(...args) }) }) }) };
  const result = await lodgingPerformance({ MBW_ATTRIBUTION_DB: d1 }, { start: '2026-12-01', end: '2026-12-16' });
  assert.equal(result.websiteAvailable, true);
  assert.equal(result.sheetAvailable, false);
  assert.deepEqual(result.rows.find(row => row.id === 'sachatamia-lodge'), {
    id: 'sachatamia-lodge', name: 'Sachatamia Lodge', hasProfile: true, preferred: null,
    views: 1, bookingClicks: 1, assistedInquiries: 2, confirmedStays: null,
  });
  assert.equal(result.rows.find(row => row.id === 'las-terrazas-de-dana').views, null);
  assert.equal(result.rows.find(row => row.id === 'terrabambu-lodge').views, 1);
  assert.equal(result.rows.find(row => row.id === 'mindo-eco').views, 0);
  db.close();
});

test('counts unique confirmed MBW bookings by date and reconciles later status', () => {
  const date = Date.UTC(2026, 11, 1) / 86400000 - Date.UTC(1899, 11, 30) / 86400000;
  const core = [
    ['R1', date, 'PP-039'], ['R2', '2026-12-12', 'PP-039'], ['R3', '2026-12-15', 'PP-039'],
    ['R4', date + 2, 'PP-070'], ['R5', date + 3, 'PP-070'], ['R6', date + 4, 'PP-070'],
    ['R7', date + 4, 'PP-070'], ['R8', '2026-02-30', 'PP-070'], ['qa_test', date + 4, 'PP-070'],
    ['R9', date - 2, 'PP-070'], ['R10', date + 7, 'PP-070'],
  ];
  const sheet = [
    [['PP-039'], [], ['PP-070']], [['Preferred'], [true], [], [false]], core,
    core.map((_, i) => [i === 2 ? 'Experience Ecuador' : 'Mindo Bird Watching']),
    ['Ref One', 'REF ONE', 'External', 'Second', 'Second', 'Third', '', 'Invalid', 'Testing', 'Previous', 'Previous'].map(ref => [ref]),
    ['Confirmed', 'Completed', 'Completed', 'Confirmed', 'Canceled', 'Inquiry', 'Confirmed', 'Confirmed', 'Confirmed', 'Confirmed', 'Completed'].map(status => [status]),
  ].map(values => ({ values }));
  const request = validateLodgingRequest({ action: 'read', start: '2026-12-01', end: '2026-12-31' }, allowed);
  assert.equal(lodgingSheetDate(date), '2026-12-01');
  assert.deepEqual(prepareLodgingSheetResult(sheet, request, allowed), { ok: true, partners: [
    { location_id: 'PP-039', preferred: true, confirmed_stays: 1 },
    { location_id: 'PP-070', preferred: false, confirmed_stays: 0 },
  ] });
  assert.deepEqual(prepareLodgingSheetResult(sheet, validateLodgingRequest({
    action: 'set_preferred', location_id: 'PP-070', preferred: true,
  }, allowed), allowed), { action: 'set_preferred', location_id: 'PP-070', preferred: true, row: 4 });
  assert.throws(() => validateLodgingRequest({ action: 'set_preferred', location_id: 'PP-000', preferred: true }, allowed));
});

test('authenticates requests, blocks cross-origin changes, and verifies the upstream contract', async () => {
  const path = '/api/admin/lodging-performance';
  const options = { method: 'PATCH', body: JSON.stringify({ partnerId: 'mindoloft', preferred: false }), headers: { 'Content-Type': 'application/json' } };
  assert.equal((await onRequestGet({ request: new Request('https://admin.mindobirdwatching.com' + path), env: {} })).status, 401);
  assert.equal((await onRequestGet({ request: new Request('https://mindobirdwatching.com' + path), env: {} })).status, 403);
  assert.equal((await onRequestPatch({ request: new Request('http://localhost' + path, options), env: {} })).status, 403);
  const upstream = await lodgingSheetCall({ N8N_CRM_ADMIN_TOKEN: 'fixture' }, { action: 'read' }, async (url, init) => {
    assert.ok(url.endsWith('/mbw-lodging-partners'));
    assert.equal(init.headers['X-MBW-CRM-Key'], 'fixture');
    assert.equal(init.redirect, 'manual');
    return Response.json({ ok: true, partners: [] });
  });
  assert.deepEqual(upstream, { ok: true, partners: [] });
  await assert.rejects(
    lodgingSheetCall({ N8N_CRM_ADMIN_TOKEN: 'fixture' }, { action: 'read' }, async () =>
      Response.redirect('https://example.com/', 302)),
    /lodging_sheet_http_302/,
  );
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async (url, init) => {
      assert.deepEqual(JSON.parse(init.body), { action: 'set_preferred', location_id: 'PP-078', preferred: false });
      return Response.json({ ok: true, location_id: 'PP-078', preferred: false });
    };
    const res = await onRequestPatch({
      request: new Request('http://localhost' + path, { ...options, headers: { ...options.headers, Origin: 'http://localhost' } }),
      env: { N8N_CRM_ADMIN_TOKEN: 'fixture' },
    });
    assert.deepEqual(await res.json(), { ok: true, partnerId: 'mindoloft', preferred: false });
    assert.equal(res.headers.get('cache-control'), 'private, no-store');
  } finally {
    globalThis.fetch = original;
  }
});

test('monthly exports contain only the selected property metrics and neutralize formulas', () => {
  const csv = partnerPerformanceCsv({ month: '2026-12', start: '2026-12-01', end: '2026-12-16' }, {
    name: '=Test', views: 7, bookingClicks: null, assistedInquiries: 0, confirmedStays: 2,
    preferred: true, guest: 'Private Name', booking_reference: 'PRIVATE-REF',
  });
  assert.match(csv, /"'=Test","2026-12","2026-12-01","2026-12-16","7","Unavailable","0","2"/);
  assert.doesNotMatch(csv, /preferred|private/i);
});
