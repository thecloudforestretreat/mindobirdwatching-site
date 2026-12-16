import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { lodgingProof, monthlyBookingsCsv } from '../admin/assets/js/lodging-performance-model.mjs';
import { onRequestGet, onRequestPatch, onRequestPost } from '../functions/api/admin/lodging-stays.js';
import { changeLodgingStay, listLodgingStays, saveConfirmedStay, stayInput } from '../functions/lib/lodging-stays.mjs';
import { masterStayRequest, planMasterStay, verifyMasterStay } from '../n8n/mindo-tours-stays.mjs';
import { masterLodgingCounts } from '../n8n/monthly-lodging-master.mjs';

const today = '2026-12-16';
const selected = { brand: 'MT', partnerId: 'OFF-0022', date: '2026-11-06', checkIn: '2027-02-09',
  reference: 'MBR-2026', guests: 1, evidence: lodgingProof[0] };
const listRequest = { action: 'list', page: 1, status: '', location_id: '' };
const verified = 'Verified Mindo Tours booking';
const headings = ['booking_id', 'booking_date', 'service_date', 'brand_id', 'partner_id', 'offering_id', '', '', 'guests',
  '', '', '', '', '', 'booking_status', 'attribution_method', 'confirmation_reference', '', '', 'inquiry_id', '', '', '',
  'verified_at', 'evidence_reference', 'qa_test', 'referral_verification'];
const offers = [
  ['offering_id', 'partner_id', 'location_id', 'offering_name', 'offering_type'],
  ['OFF-0022', 'ORG-0022', 'LOC-0022', 'Accommodation', 'Lodging'],
  ['OFF-0068', 'ORG-0068', 'LOC-0068', 'Accommodation', 'Lodging'],
  ['OFF-1111', 'ORG-0068', 'LOC-0068', 'Transport', 'Transport'],
];
const partnerIds = [['partner_id'], ['ORG-0022'], ['ORG-0068']];
const partnerNames = [['public_name'], ['Mindo Glambird'], ['El Refugio de Intag']];
const slice = (records, start, stop) => [headings, ...records].map(row => row.slice(start, stop));
const serial = date => Date.parse(date + 'T00:00:00Z') / 86400000 + 25569;

function workbook(rows) {
  return [slice(rows, 0, 6), slice(rows, 8, 9), slice(rows, 14, 17), slice(rows, 19, 20), slice(rows, 23, 27),
    offers, partnerIds, partnerNames].map(values => ({ values }));
}

function counts(rows, month) {
  const period = { month, start: month + '-01', end: month + (month.endsWith('-11') ? '-30' : '-31') };
  const result = masterLodgingCounts([slice(rows, 0, 2), slice(rows, 3, 6), slice(rows, 14, 15), slice(rows, 25, 27),
    offers, partnerIds, partnerNames].map(values => ({ values })), period);
  return { brand: result.brand, period, rows: result.rows, total: result.rows.reduce((sum, row) => sum + row.confirmedStays, 0) };
}

function fixture() {
  const db = new DatabaseSync(':memory:');
  const env = { N8N_CRM_ADMIN_TOKEN: 'fixture', MBW_ATTRIBUTION_DB: {
    prepare: sql => ({ run: async () => db.prepare(sql).run(),
      bind: (...args) => ({ first: async () => db.prepare(sql).get(...args), run: async () => db.prepare(sql).run(...args) }) }),
  } };
  const rows = [];
  async function send(url, init) {
    assert.match(url, /\/mbw-mindo-tours-stays$/);
    const request = masterStayRequest(JSON.parse(init.body), lodgingProof);
    const plan = planMasterStay(workbook(rows), request, today);
    if (plan.state === 'append') {
      rows.push([...plan.values[0], verified]);
    } else if (plan.state === 'write') {
      for (const { range, values: [cells] } of plan.data) {
        const match = /!([A-Z]+)(\d+)/.exec(range);
        const offset = { B: 1, E: 4, I: 8, O: 14, Q: 16 }[match[1]];
        const row = rows[Number(match[2]) - 2];
        row.splice(offset, cells.length, ...cells);
        if (row[14] === 'Cancelled') row[26] = 'Needs verification';
      }
    } else {
      return Response.json(plan);
    }
    return Response.json(verifyMasterStay(workbook(rows), plan.expected));
  }
  return { db, env, rows, send };
}

test('Mindo Tours writes once to the master, edits across months, and cancels from the report', async () => {
  const { db, env, rows, send } = fixture();
  const options = { send, brand: 'MT' };
  const stay = stayInput(selected, today, options);
  try {
    assert.equal((await saveConfirmedStay(env, stay, options)).state, 'saved');
    assert.equal((await saveConfirmedStay(env, { ...stay, reference: 'mbr-2026' }, options)).state, 'existing');
    assert.equal((await saveConfirmedStay(env, { ...stay, guests: 3 }, options)).state, 'conflict');
    assert.equal(rows.length, 1);
    assert.equal(rows[0][3], 'MT');
    assert.equal(rows[0][2], serial('2027-02-09'));
    assert.equal(rows[0][24], lodgingProof[0]);
    assert.equal(counts(rows, '2026-11').total, 1);

    let history = await listLodgingStays(env, listRequest, send, 'MT');
    assert.deepEqual(history.partners.map(row => row.id), ['OFF-0022', 'OFF-0068']);
    const first = history.rows[0];
    assert.equal(first.partnerId, 'OFF-0022');
    const edit = { ...stay, action: 'edit', referral_id: first.referral_id, revision: first.revision,
      date: '2026-12-01', location_id: 'OFF-0068', guests: 2 };
    assert.equal((await changeLodgingStay(env, edit, options)).state, 'saved');
    assert.equal((await changeLodgingStay(env, { ...edit, guests: 4 }, options)).state, 'stale');
    assert.equal(counts(rows, '2026-11').total, 0);
    const december = counts(rows, '2026-12');
    assert.equal(december.total, 1);
    assert.match(monthlyBookingsCsv(december), /"Mindo Tours".*"El Refugio de Intag","1"/);

    history = await listLodgingStays(env, listRequest, send, 'MT');
    const updated = history.rows[0];
    const cancel = { action: 'cancel', referral_id: updated.referral_id, revision: updated.revision };
    assert.equal((await changeLodgingStay(env, cancel, options)).state, 'saved');
    assert.equal((await changeLodgingStay(env, cancel, options)).state, 'unchanged');
    assert.equal(rows[0][14], 'Cancelled');
    assert.equal(rows[0][24], lodgingProof[0]);
    assert.equal(counts(rows, '2026-12').total, 0);
    history = await listLodgingStays(env, { ...listRequest, status: 'Canceled' }, send, 'MT');
    assert.equal(history.rows[0].editable, false);
    assert.equal(history.rows[0].status, 'Canceled');
  } finally { db.close(); }
});

test('protects linked Mindo Tours properties and keeps other brands and test rows out of history', () => {
  const data = Array(27).fill('');
  Object.assign(data, { 0: 'Backfill-1', 1: serial('2026-11-06'), 2: serial('2027-02-11'), 3: 'MT',
    4: 'ORG-0068', 5: 'OFF-0068', 8: 1, 14: 'Confirmed', 16: 'SUPPLIER-1', 19: 'INQUIRY-1',
    23: serial(today), 24: 'CRM receipt', 25: false, 26: verified });
  const other = [...data]; other[0] = 'Other-1'; other[3] = 'MBW';
  const test = [...data]; test[0] = 'Fixture'; test[25] = true;
  const sheet = workbook([data, other, test]);
  const history = planMasterStay(sheet, listRequest, today);
  assert.equal(history.total, 1);
  assert.equal(history.rows[0].fixed_property, true);
  assert.equal(history.rows[0].editable, true);
  const edit = { action: 'edit', referral_id: 'Backfill-1', revision: history.rows[0].revision,
    location_id: 'OFF-0022', date: '2026-12-01', check_in: '2027-02-11', reference: 'SUPPLIER-1', guests: 1 };
  assert.equal(planMasterStay(sheet, edit, today).state, 'locked');
  const proposed = planMasterStay(sheet, { ...edit, location_id: 'OFF-0068' }, today);
  assert.ok(proposed.data.every(item => !/!(?:D|T|X|Y|AA)/.test(item.range)));
  assert.throws(() => verifyMasterStay(sheet, proposed.expected));
});

test('checks brand, required proof, check-in, and request authorization', async () => {
  assert.ok(stayInput({ ...selected, checkIn: '2027-02-30' }, today, { brand: 'MT' }).error);
  assert.ok(stayInput({ ...selected, evidence: '' }, today, { brand: 'MT' }).error);
  assert.ok(stayInput(selected, today, { brand: 'MBW' }).error);
  assert.equal((await onRequestGet({ request: new Request('http://localhost/api/admin/lodging-stays?brand=EE'), env: {} })).status, 400);
  for (const [method, run] of [['POST', onRequestPost], ['PATCH', onRequestPatch]]) {
    const request = new Request('https://admin.mindobirdwatching.com/api/admin/lodging-stays', {
      method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(selected),
    });
    assert.equal((await run({ request, env: {} })).status, 401);
  }
});
