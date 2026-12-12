import assert from 'node:assert/strict';
import test from 'node:test';
import {activityBookingWindow, countActivityBookings} from '../functions/lib/activity-bookings.mjs';
import {activityBookingCount, productBookingCount} from '../admin/assets/js/staff-library-model.mjs';
import {onRequestGet} from '../functions/api/admin/staff-activity-bookings.js';

const window = {from: '2026-09-13', through: '2026-12-11'};
const day = '2026-10-20';
const record = {inquiry_id: 'a', status: 'booked', product_selected: 'MBW016 - Night Walk', requested_date_start: day};

test('the period covers 90 calendar dates in Ecuador', () => {
  assert.deepEqual(activityBookingWindow(new Date('2026-12-12T04:59:59Z')), window);
  assert.deepEqual(activityBookingWindow(new Date('2026-12-12T05:00:00Z')),
    {from: '2026-09-14', through: '2026-12-12'});
});

test('confirmed activity lines use their own date and count each inquiry, product, and day once', () => {
  const chocolate = {product_selected: 'MBW011 - Chocolate Tour', date: day, status: 'completed'};
  const records = [
    {...record, tour_items_json: JSON.stringify([
      {id: 'primary', product_selected: 'MBW016 - Night Walk', status: 'confirmed'},
      chocolate, chocolate,
      {...chocolate, date: '2026-10-21'},
      {product_selected: 'MBW015', date: day, status: 'quoted'},
      {product_selected: 'MBW012', date: day},
      {product_selected: 'MBW005', date: day, status: 'completed'},
      {...chocolate, date: '2026-12-12'},
    ])},
    record,
    {...record, inquiry_id: 'b', requested_date_start: window.from},
    {...record, inquiry_id: 'c', requested_date_start: window.through},
    {...record, inquiry_id: 'd', requested_date_start: '2026-09-12'},
    {...record, inquiry_id: 'e', is_archived: 'yes'},
    {...record, inquiry_id: 'f', status: 'cancelled', tour_items: [chocolate]},
    {...record, inquiry_id: 'g', status: 'deposit_paid'},
    {...record, inquiry_id: 'h', tour_items: [{product_selected: 'MBW016', date: day, status: 'cancelled'}]},
    {...record, inquiry_id: 'i', superseded_by_inquiry_id: 'g'},
  ];
  assert.deepEqual(countActivityBookings(records, window), {...window, counts: {MBW016: 3, MBW011: 2}});
});

test('an unspecified tubing booking does not count toward each tubing level', () => {
  const counts = countActivityBookings([
    {...record, product_selected: 'ACT011 - Mindo River Tubing'},
    {...record, inquiry_id: 'b', product_selected: 'ACT011', tour_type: 'Tubing - Nivel II (Rio Cinto)'},
  ], window).counts;
  assert.deepEqual(counts, {ACT011: 1, 'ACT011-L2': 1});
  const item = id => ({id, category: 'activities', productCode: 'ACT011'});
  assert.equal(activityBookingCount(item('en-0035'), counts), 1);
  assert.equal(activityBookingCount(item('es-0036'), counts), 1);
  assert.equal(activityBookingCount(item('en-0033'), counts), 0);
});

test('the activity count route only serves aggregates on the admin host', async (t) => {
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    assert.equal(JSON.parse(options.body.get('payload')).action, 'list_inquiries');
    const {through} = activityBookingWindow();
    return Response.json({ok: true, records: [{
      ...record, requested_date_start: through, guest_name: 'Private', email: 'private@example.test',
    }]});
  });
  const request = url => ({request: new Request(url)});
  assert.equal((await onRequestGet(request('https://mindobirdwatching.com/api/admin/staff-activity-bookings'))).status, 404);
  const response = await onRequestGet(request('https://admin.mindobirdwatching.com/api/admin/staff-activity-bookings'));
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  assert.deepEqual(await response.json(), {...activityBookingWindow(), counts: {MBW016: 1}});
  assert.equal(globalThis.fetch.mock.callCount(), 1);
});

test('product ranking counts confirmed tours with the existing activity rules', () => {
  const records = [
    record,
    {...record, inquiry_id: 'tour', product_selected: 'MBW005 - Dance of the Andean Cock-of-the-Rock'},
    {...record, inquiry_id: 'bear', product_selected: 'OSO001 - Spectacled Bear', status: 'completed'},
    {...record, inquiry_id: 'not-booked', product_selected: 'TOUR001 - Custom Half-Day Tour', status: 'quoted'},
  ];
  const {counts} = countActivityBookings(records, window, {includeTours: true});
  assert.deepEqual(counts, {MBW016: 1, MBW005: 1, OSO001: 1});
  assert.equal(productBookingCount({category: 'tours', productCode: 'MBW005'}, counts), 1);
  assert.equal(productBookingCount({category: 'questions', productCode: 'MBW005'}, counts), 0);
  assert.deepEqual(countActivityBookings(records, window).counts, {MBW016: 1});
});
