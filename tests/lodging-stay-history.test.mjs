import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { lodgingPartners, partnerLocations, partnerPerformanceCsv } from '../admin/assets/js/lodging-performance-model.mjs';
import { onRequestGet, onRequestPatch } from '../functions/api/admin/lodging-stays.js';
import { changeLodgingStay, listLodgingStays } from '../functions/lib/lodging-stays.mjs';
import { prepareLodgingSheetResult } from '../n8n/lodging-partner-sheet.mjs';
import { historySheetRequest, prepareStayHistory, verifyStayHistoryChange } from '../n8n/lodging-stay-history.mjs';

const lodging = lodgingPartners.map(({ locationId, name }) => [locationId, name]);
const fields = ['Referral ID', 'Date', 'Location ID', 'Partner name', 'Brand', 'Attribution method', 'Booking reference', 'Guests'];
const allowed = lodging.map(row => row[0]);
const first = ['Stay-001', '2026-11-21', 'PP-023', 'Mindo Glambird', 'Mindo Bird Watching', 'Other', 'MG-321', 2, '100', '10', 'Confirmed', 'keep original notes'];
const fixtures = [first, ['Stay-002', '2026-12-05', 'PP-070', 'Mindo Eco', 'Mindo Bird Watching', 'Other', 'ECO-221', '', '', '', 'Completed'],
  ['External-001', '2026-12-05', 'PP-070', 'Mindo Eco', 'Experience Ecuador', 'Other', 'OTHER-52', 2, '', '', 'Confirmed']];
const filter = { action: 'list', page: 1, status: '', location_id: '' };

function workbook(rows = fixtures) {
  return [lodging, [fields, ...rows.map(row => row.slice(0, 8))], [['Booking status'], ...rows.map(row => [row[10]])]]
    .map(values => ({ values }));
}

function report(rows, start, end, id) {
  const ranges = [[[id]], [['Preferred'], [true]], rows.map(row => row.slice(0, 3)),
    rows.map(row => [row[4]]), rows.map(row => [row[6]]), rows.map(row => [row[10]])].map(values => ({ values }));
  return prepareLodgingSheetResult(ranges, { action: 'read', start, end }, [...partnerLocations.values()]).partners[0].confirmed_stays;
}

function fixtureDb() {
  const db = new DatabaseSync(':memory:');
  return { close: () => db.close(), prepare: sql => ({
    run: async () => db.prepare(sql).run(),
    bind: (...args) => ({ first: async () => db.prepare(sql).get(...args), run: async () => db.prepare(sql).run(...args) }),
  }) };
}

test('lists scoped stays by date, supports filters, and rejects unsafe history parameters', () => {
  const history = prepareStayHistory(workbook(), filter, allowed);
  assert.deepEqual(history.rows.map(row => row.referral_id), ['Stay-002', 'Stay-001']);
  assert.equal(history.rows[1].editable, true);
  assert.equal(history.rows[0].guests, null);
  assert.equal(Object.hasOwn(history.rows[1], 'row'), false);
  assert.equal(Object.hasOwn(history.rows[1], 'notes'), false);
  assert.equal(prepareStayHistory(workbook(), { ...filter, location_id: 'PP-070', status: 'Confirmed' }, allowed).total, 0);
  const canceled = [...first];
  canceled[10] = 'Canceled';
  assert.equal(prepareStayHistory(workbook([canceled]), { ...filter, status: 'Canceled' }, allowed).rows[0].editable, false);
  assert.throws(() => historySheetRequest({ ...filter, location_id: 'PP-025' }, allowed));
});

test('edits a single row, preserves internal terms, and moves its report attribution to the new property and month', async () => {
  const db = fixtureDb();
  const env = { N8N_CRM_ADMIN_TOKEN: 'fixture', MBW_ATTRIBUTION_DB: db };
  const rows = fixtures.map(row => [...row]);
  const revision = prepareStayHistory(workbook(rows), filter, allowed).rows.at(-1).revision;
  const sent = new Set();
  const send = async (url, init) => {
    assert.match(url, /mbw-lodging-stay-history$/);
    assert.equal(init.headers['X-MBW-CRM-Key'], 'fixture');
    const request = historySheetRequest(JSON.parse(init.body), allowed);
    const result = prepareStayHistory(workbook(rows), request, allowed);
    if (result.state !== 'write') return Response.json(result);
    const row = rows[result.row - 2];
    for (const edit of result.data) {
      sent.add(edit.range);
      const col = { B: 1, G: 6, K: 10 }[edit.range.split('!')[1][0]];
      row.splice(col, edit.values[0].length, ...edit.values[0]);
    }
    return Response.json(verifyStayHistoryChange([{ values: [row.slice(0, 8)] }, { values: [[row[10]]] }], result.expected));
  };
  try {
    const edit = { action: 'edit', referral_id: 'Stay-001', revision, location_id: 'PP-070', date: '2026-12-01', reference: 'MG-321-UPDATED', guests: null };
    assert.equal(report(rows, '2026-11-01', '2026-11-30', 'PP-023'), 1);
    assert.equal((await changeLodgingStay(env, edit, { send })).state, 'saved');
    assert.deepEqual([...sent], ['referral_log!B2:D2', 'referral_log!G2:H2']);
    assert.deepEqual(rows[0].slice(8), ['100', '10', 'Confirmed', 'keep original notes']);
    assert.equal(report(rows, '2026-11-01', '2026-11-30', 'PP-023'), 0);
    assert.equal(report(rows, '2026-12-01', '2026-12-31', 'PP-070'), 2);
    assert.equal((await changeLodgingStay(env, { ...edit, guests: 4 }, { send })).state, 'stale');

    const { rows: stayed } = await listLodgingStays(env, { page: 1, status: '', location_id: '' }, send);
    const changed = stayed.find(stay => stay.referral_id === 'Stay-001');
    assert.equal(changed.partnerId, 'mindo-eco');
    assert.equal(changed.guests, null);
    const cancel = { action: 'cancel', referral_id: 'Stay-001', revision: changed.revision };
    assert.equal((await changeLodgingStay(env, cancel, { send })).state, 'saved');
    assert.equal((await changeLodgingStay(env, cancel, { send })).state, 'unchanged');
    assert.equal(rows[0][1], '2026-12-01');
    assert.equal(rows[0][10], 'Canceled');
    const count = report(rows, '2026-12-01', '2026-12-31', 'PP-070');
    assert.equal(count, 1);
    const csv = partnerPerformanceCsv({ month: '2026-12', start: '2026-12-01', end: '2026-12-31' }, { name: 'Mindo Eco', confirmedStays: count });
    assert.match(csv, /"Mindo Eco","2026-12","2026-12-01","2026-12-31","Unavailable","Unavailable","Unavailable","1"/);
  } finally {
    db.close();
  }
});

test('refuses conflicting references, historical duplicates and unverified writes', () => {
  const sheet = workbook();
  const row = prepareStayHistory(sheet, filter, allowed).rows.at(-1);
  const edit = {
    action: 'edit', referral_id: row.referral_id, location_id: 'PP-070',
    reference: 'eco-221', guests: 3, date: row.date, revision: row.revision,
  };
  assert.equal(prepareStayHistory(sheet, edit, allowed).state, 'conflict');
  const older = [...first];
  older[0] = 'Stay-Historical';
  older[1] = '2026-11-15';
  const history = workbook([older, first]);
  assert.equal(prepareStayHistory(history, filter, allowed).rows[0].editable, false);
  assert.equal(prepareStayHistory(history, { action: 'cancel', referral_id: row.referral_id, revision: row.revision }, allowed).state, 'locked');
  assert.throws(() => verifyStayHistoryChange([{ values: [first] }, { values: [['Confirmed']] }], { ...row, status: 'Canceled' }));
});

test('requires staff authorization for history and same origin for changes', async () => {
  const href = '/api/admin/lodging-stays';
  assert.equal((await onRequestGet({ request: new Request('https://admin.mindobirdwatching.com' + href), env: {} })).status, 401);
  assert.equal((await onRequestGet({ request: new Request('http://localhost' + href + '?status=Inquiry'), env: {} })).status, 400);
  const request = new Request('http://localhost' + href, { method: 'PATCH', body: '{}' });
  assert.equal((await onRequestPatch({ request, env: {} })).status, 403);
});
