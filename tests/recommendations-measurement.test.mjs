import assert from 'node:assert/strict';
import test from 'node:test';
import { journeyEvent } from '../functions/lib/journey.mjs';

const now = '2026-12-16T14:00:00Z';
const db = {
  prepare(query) {
    assert.match(query, /consent_status = 'accepted'/);
    return { bind: (...args) => args };
  },
};
const base = {
  page_id: 'p_' + '1'.repeat(32),
  action_id: 'a_' + '2'.repeat(32),
  category: 'recommendations',
  language: 'es',
  occurred_at: now,
};
const insert = event => journeyEvent(db, { ...base, ...event }, 'visitor', 'session', now);

test('lodging events are stored independently and retain only approved detail', () => {
  const events = {
    recommendation_map_use: { surface: 'recommendations_hub', lodging_id: 'mindo-glambird',
      map_action: 'show_lodging', placement: 'recommendation_map' },
    lodging_profile_view: { surface: 'lodging_profile', lodging_id: 'mindo-glambird' },
    partner_booking_click: { surface: 'lodging_profile', lodging_id: 'mindo-eco',
      lodging_option: 'suite', booking_provider: 'airbnb', placement: 'recommendation_map' },
    partner_website_click: { surface: 'lodging_profile', lodging_id: 'terrabambu',
      booking_provider: 'direct', placement: 'lodging_content' },
  };
  const ids = new Set();
  for (const [name, detail] of Object.entries(events)) {
    const [id, savedName, data] = insert({ name, detail: { ...detail, payload: 'private' } });
    ids.add(id);
    assert.equal(savedName, name);
    assert.deepEqual(JSON.parse(data).detail, detail);
  }
  assert.equal(ids.size, 4);
  assert.equal(insert({ name: 'lodging_profile_view', detail: events.lodging_profile_view })[0],
    insert({ name: 'lodging_profile_view', action_id: '', detail: events.lodging_profile_view })[0]);
  assert.equal(insert({ name: 'recommendation_map_use', detail: { ...events.recommendation_map_use, map_action: 'untrusted' } }), null);
  assert.equal(insert({ name: 'partner_booking_click', action_id: '', detail: events.partner_booking_click }), null);
});

test('completed inquiries require a booking category and a valid recommendation assist', () => {
  const event = {
    name: 'tour_inquiry_completed',
    category: 'booking',
    detail: { surface: 'tour_request', recommendation_assist: 'profile', lodging_id: 'mindo-eco', reference: 'ci_private' },
  };
  const [, name, data] = insert(event);
  assert.equal(name, 'tour_inquiry_completed');
  assert.deepEqual(JSON.parse(data).detail, { surface: 'tour_request', lodging_id: 'mindo-eco', recommendation_assist: 'profile' });
  assert.equal(insert({ ...event, category: 'recommendations' }), null);
  assert.equal(insert({ ...event, detail: { ...event.detail, lodging_id: 'unknown' } }), null);
});

test('legacy page views and scroll milestones keep their identifiers', () => {
  assert.equal(insert({ name: 'page_view', category: 'other' })[0], `j_${base.page_id}_page_view_view`);
  assert.equal(insert({ name: 'scroll_depth', category: 'other', detail: 25 })[0], `j_${base.page_id}_scroll_depth_25`);
});
