import test from 'node:test';
import assert from 'node:assert/strict';
import {buildGuestReply, matchesSearch, normalizeLibrary} from '../admin/assets/js/staff-library-model.mjs';

const row = {
  content_id: 'en-test', language: 'en', subject: 'Tours', title: 'Morning birdwatching',
  copy_short: '*Morning birdwatching*\n$85 per person, minimum 2 guests.',
  copy_long: '*Morning birdwatching*\n\nIncludes reserve entry and transportation.',
  source_full_url: 'https://mindobirdwatching.com/tours/half-day/',
  youtube_url: 'https://youtu.be/abcdefghijk',
  image_full_url: 'assets/images/tours/test.webp',
  staff_notes: 'Internal partner notes only.',
  search_keywords: 'amanecer Gallo de Peña',
};
const [tour] = normalizeLibrary({items: [row]});

test('short replies keep price conditions and email output removes WhatsApp syntax', () => {
  const whatsApp = buildGuestReply([tour]);
  const email = buildGuestReply([tour], {channel: 'email', length: 'detailed'});
  assert.match(whatsApp.body, /\*Morning birdwatching\*/);
  assert.match(whatsApp.body, /\$85 per person, minimum 2 guests\./);
  assert.doesNotMatch(whatsApp.body, /Internal partner notes|youtu.be|test.webp/);
  assert.match(email.body, /Includes reserve entry and transportation/);
  assert.doesNotMatch(email.body, /\*|Internal partner notes/);
  assert.equal(email.subject, 'Morning birdwatching | Mindo Bird Watching');
});

test('search is accent-insensitive, and media and page links have distinct roles', () => {
  assert.equal(matchesSearch(tour, 'peNa amanecer'), true);
  assert.equal(tour.image, 'https://mindobirdwatching.com/assets/images/tours/test.webp');
  const videoOnly = buildGuestReply([tour], {links: { [tour.id]: {page: false, video: true} }});
  assert.match(videoOnly.body, /youtu.be/);
  assert.doesNotMatch(videoOnly.body, /\/tours\/half-day\/|test.webp/);
});

test('legacy library format and duplicate links work without accepting inactive or unsafe sources', () => {
  const {language, subject, ...legacy} = row;
  const items = normalizeLibrary({languages: {en: {Tours: [
    {...legacy, id: 'old-tour', content_id: '', source_full_url: 'javascript:alert(1)'},
    {...legacy, content_id: 'off', is_active: 'No'},
    {...legacy, content_id: 'second', source_full_url: 'https://mindobirdwatching.com/tours/half-day/'},
    {...legacy, content_id: 'third', source_full_url: 'https://mindobirdwatching.com/tours/half-day/'},
  ]}}});
  assert.deepEqual(items.map(item => item.id), ['old-tour', 'second', 'third']);
  const {body} = buildGuestReply(items);
  assert.doesNotMatch(body, /javascript:/);
  assert.equal(body.match(/\/tours\/half-day\//g).length, 1);
});

test('the butterfly reply uses the published bilingual admission guidance', () => {
  const items = normalizeLibrary({items: [
    {...row, cost: '$10/person', content_id: 'en-0027'},
    {...row, cost: '$10/person', content_id: 'es-0028', language: 'es'},
  ]});
  assert.equal(items[0].translationKey, items[1].translationKey);
  for (const item of items) {
    assert.equal(item.rateNeedsReview, true);
    for (const length of ['short', 'detailed']) {
      const {body} = buildGuestReply([item], {language: item.language, length});
      assert.match(body, /varían según el lugar|vary by venue/i);
      assert.doesNotMatch(body, /\$10|\$85|Internal partner notes/);
    }
  }
});

test('comparing multiple picks keeps a repeated availability question only once', () => {
  const question = 'What date and group size are you considering?';
  const items = normalizeLibrary({items: [
    {...row, title: 'Morning tour', copy_short: `Morning tour\n$85 per person, minimum 2 guests.\n${question}`},
    {...row, title: 'Full day tour', content_id: 'en-other', copy_short: `Full day tour\n$115 per person, minimum 2 guests.\n${question}`},
  ]});
  const {body} = buildGuestReply(items);
  assert.equal(body.split(question).length, 2);
  assert.ok(body.endsWith(question));
  assert.match(body, /\$85 per person, minimum 2 guests/);
  assert.match(body, /\$115 per person, minimum 2 guests/);
});

test('the old macro activity image URL resolves to the existing circular artwork', () => {
  const artwork = 'https://mindobirdwatching.com/assets/images/pages/activities/MBW-Activities-21-Insect-Macro-Wildlife';
  const [item] = normalizeLibrary({items: [{...row, image_full_url: `${artwork}-green.png`}]});
  assert.equal(item.image, `${artwork}.jpg`);
});
