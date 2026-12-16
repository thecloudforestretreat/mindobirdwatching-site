import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { lodgingPartners, partnerLocations, partnerPerformanceCsv } from '../admin/assets/js/lodging-performance-model.mjs';
import { onRequestPost } from '../functions/api/admin/lodging-stays.js';
import { saveConfirmedStay, stayInput } from '../functions/lib/lodging-stays.mjs';
import { prepareLodgingSheetResult } from '../n8n/lodging-partner-sheet.mjs';
import { confirmedStayReceipt, prepareConfirmedStay, staySheetRequest } from '../n8n/lodging-stay-sheet.mjs';

const header = ['Referral ID', 'Date', 'Location ID', 'Partner name', 'Brand', 'Attribution method', 'Booking reference'];
const input = { partnerId: 'mindo-glambird', date: '2026-11-15', reference: 'MG-001', guests: 2 };
const clock = new Date('2026-12-16T16:00:00Z').valueOf();
const locationId = 'PP-023';
const locations = lodgingPartners.map(item => item.locationId);

function simulatedDb() {
  const db = new DatabaseSync(':memory:');
  return {
    close: () => db.close(),
    prepare(sql) {
      return {
        run: async () => db.prepare(sql).run(),
        bind: (...args) => ({
          first: async () => db.prepare(sql).get(...args),
          run: async () => db.prepare(sql).run(...args),
        }),
      };
    },
  };
}

function simulateSheet() {
  const bookings = [];
  return {
    bookings,
    request(init) {
      assert.equal(init.headers['X-MBW-CRM-Key'], 'fixture');
      const request = staySheetRequest(JSON.parse(init.body), locations);
      const ranges = [
        [[locationId, 'Mindo Glambird']],
        [header, ...bookings.map(row => row.slice(0, 7))],
        [['Booking status'], ...bookings.map(row => [row[10]])],
      ].map(values => ({ values }));
      const result = prepareConfirmedStay(ranges, request);
      if (result.state !== 'append') return Response.json(result);
      bookings.push(result.values);
      return Response.json(confirmedStayReceipt({
        updates: { updatedRows: 1, updatedData: { values: [result.values] } },
      }, result.values));
    },
  };
}

test('validates actual booking dates, business-only references, and optional guest count', () => {
  const today = '2026-12-16';
  assert.deepEqual(stayInput({ ...input, reference: '  MG-01 /  23 ' }, today), {
    location_id: locationId, date: input.date, reference: 'MG-01 / 23', guests: 2,
  });
  for (const invalid of [{ date: '2026-02-30' }, { date: '2026-12-17' }, { reference: 'qa_fixture' },
    { reference: '=FORMULA()' }, { reference: 'guest@example.test' }, { guests: 0 }, { partnerId: 'mindo-green' }]) {
    assert.ok(stayInput({ ...input, ...invalid }, today).error);
  }
});

test('refuses unauthenticated, cross-origin and invalid production writes', async () => {
  const href = '/api/admin/lodging-stays';
  const body = JSON.stringify(input);
  const opts = { method: 'POST', body, headers: { 'Content-Type': 'application/json' } };
  assert.equal((await onRequestPost({ request: new Request('https://admin.mindobirdwatching.com' + href, opts), env: {} })).status, 401);
  assert.equal((await onRequestPost({ request: new Request('http://localhost' + href, opts), env: {} })).status, 403);
  const invalid = { ...opts, body: '{}', headers: { ...opts.headers, Origin: 'http://localhost' } };
  assert.equal((await onRequestPost({ request: new Request('http://localhost' + href, invalid), env: {} })).status, 400);
});

test('a verified write reaches the correct property and monthly report exactly once', async () => {
  const db = simulatedDb();
  const env = { MBW_ATTRIBUTION_DB: db, N8N_CRM_ADMIN_TOKEN: 'fixture' };
  const sheet = simulateSheet();
  const stay = stayInput(input, '2026-12-16');
  try {
    const send = async (url, init) => {
      assert.match(url, /\/mbw-confirmed-stays$/);
      return sheet.request(init);
    };
    assert.deepEqual(await saveConfirmedStay(env, stay, { now: clock, send }), { state: 'saved' });
    assert.deepEqual(await saveConfirmedStay(env, { ...stay, reference: 'mg-001' }, { now: clock, send }), { state: 'existing' });
    assert.deepEqual(await saveConfirmedStay(env, { ...stay, date: '2026-12-01' }, { now: clock, send }), { state: 'conflict' });
    assert.equal(sheet.bookings.length, 1);
    const [row] = sheet.bookings;
    assert.deepEqual(row.slice(1), ['2026-11-15', locationId, 'Mindo Glambird', 'Mindo Bird Watching', 'Other', 'MG-001', 2, '', '', 'Confirmed']);
    const savedValues = [[[locationId]], [['Preferred'], [true]], [row.slice(0, 3)], [[row[4]]], [[row[6]]], [[row[10]]]]
      .map(values => ({ values }));
    const month = { month: '2026-11', start: '2026-11-01', end: '2026-11-30' };
    const recent = { month: null, start: '2026-11-17', end: '2026-12-16' };
    const counts = period => prepareLodgingSheetResult(savedValues,
      { action: 'read', ...period }, [...partnerLocations.values()]).partners[0].confirmed_stays;
    assert.equal(counts(month), 1);
    assert.equal(counts(recent), 0);
    assert.match(partnerPerformanceCsv(month, {
      name: row[3], views: 0, bookingClicks: 0, assistedInquiries: 0, confirmedStays: counts(month),
    }), /"Mindo Glambird","2026-11","2026-11-01","2026-11-30","0","0","0","1"/);
  } finally {
    db.close();
  }
});

test('serializes concurrent writes and safely retries a lost receipt', async () => {
  const db = simulatedDb();
  const env = { MBW_ATTRIBUTION_DB: db, N8N_CRM_ADMIN_TOKEN: 'fixture' };
  const sheet = simulateSheet();
  const stay = stayInput(input, '2026-12-16');
  const ready = Promise.withResolvers();
  const release = Promise.withResolvers();
  try {
    const active = saveConfirmedStay(env, stay, { now: clock, send: async (url, init) => {
      sheet.request(init);
      ready.resolve();
      await release.promise;
      throw new Error('simulated response loss');
    } });
    const rejected = assert.rejects(active, /stay_write_unconfirmed/);
    await ready.promise;
    const send = async (_, init) => sheet.request(init);
    assert.deepEqual(await saveConfirmedStay(env, stay, { now: clock, send }), { state: 'busy' });
    release.resolve();
    await rejected;
    assert.deepEqual(await saveConfirmedStay(env, stay, { now: clock + 60001, send }), { state: 'existing' });
    assert.equal(sheet.bookings.length, 1);
  } finally {
    db.close();
  }
});
