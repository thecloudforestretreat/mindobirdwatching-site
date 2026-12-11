import test from 'node:test';
import assert from 'node:assert/strict';
import {buildGuestReply, matchesSearch, normalizeLibrary, whatsAppPreviewParts} from '../admin/assets/js/staff-library-model.mjs';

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
  assert.match(whatsApp.body, /\*Price:\* \$85 per person, minimum 2 guests/);
  assert.doesNotMatch(whatsApp.body, /Internal partner notes|youtu.be|test.webp/);
  assert.match(email.body, /Included: reserve entry and transportation/);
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
  assert.ok(body.endsWith(`${question}\n${row.source_full_url}`));
  assert.match(body, /\$85 per person, minimum 2 guests/);
  assert.match(body, /\$115 per person, minimum 2 guests/);
});

test('the old macro activity image URL resolves to the existing circular artwork', () => {
  const artwork = 'https://mindobirdwatching.com/assets/images/pages/activities/MBW-Activities-21-Insect-Macro-Wildlife';
  const [item] = normalizeLibrary({items: [{...row, image_full_url: `${artwork}-green.png`}]});
  assert.equal(item.image, `${artwork}.jpg`);
});

test('the Five Toucans short copy keeps the itinerary and price with verified inclusions and a single closing', () => {
  const [item] = normalizeLibrary({items: [{
    ...row,
    content_id: 'en-0001',
    title: 'Full Day Tour - Quest for Five Toucans & the Andean Cock-of-the-Rock',
    copy_short: '*Full Day Tour - Quest for Five Toucans & the Andean Cock-of-the-Rock*\nFull Day (5 AM - 3 PM)\nPrice: $115/person minimum 2 guests\nCock-of-the-rock viewing at dawn and a search for five toucan species.\nWhat date and group size are you considering?',
    source_full_url: 'https://mindobirdwatching.com/tours/quest-five-toucans-guide/',
  }]});
  assert.equal(item.productCode, 'MBW006');
  assert.equal(buildGuestReply([item]).body, [
    '*Full Day Tour - Quest for Five Toucans & the Andean Cock-of-the-Rock*', '',
    'Full Day (5 AM - 3 PM)',
    'Cock-of-the-rock viewing at dawn and a search for five toucan species.',
    '*Price:* $115/person minimum 2 guests',
    '*Included:* Local birding guide, transportation from Mindo, reserve entrance fees, and use of binoculars.', '',
    'What date and group size are you considering? Where would you like us to pick you up?',
    'https://mindobirdwatching.com/tours/quest-five-toucans-guide/',
  ].join('\n'));
});

test('bilingual tour reply keeps pickup localized and never adds it to admission-only options', () => {
  const items = normalizeLibrary({items: [
    {...row, content_id: 'en-0001'},
    {...row, content_id: 'es-0002', language: 'es', title: 'Búsqueda de cinco tucanes',
      copy_short: 'Búsqueda de cinco tucanes\nPrecio: $115/persona mínimo 2 personas\n¿Qué fecha y cuántas personas tienen en mente?'},
    {...row, content_id: 'es-0028', language: 'es', subject: 'Actividades', title: 'Tour de mariposas'},
  ]});
  const spanish = items.find(item => item.id === 'es-0002');
  const admission = items.find(item => item.id === 'es-0028');
  assert.equal(spanish.translationKey, items.find(item => item.id === 'en-0001').translationKey);
  const {body} = buildGuestReply([spanish, admission], {language: 'es'});
  assert.match(body, /\n\*Precio:\* \$115\/persona mínimo 2 personas\n\*Incluye:\* Guía local/);
  assert.match(buildGuestReply([spanish], {channel: 'email', language: 'es'}).body, /\n-Precio: \$115\/persona mínimo 2 personas\n-Incluye: Guía local/);
  assert.equal(body.match(/¿Qué fecha y cuántas personas tienen en mente\?/g).length, 1);
  assert.equal(body.match(/les gustaría que los recojamos/g).length, 1);
  assert.doesNotMatch(buildGuestReply([admission], {language: 'es'}).body, /recojamos|Incluye:|\$10/);
});

test('inline inclusions and qualified prices keep their terms and move to their own lines', () => {
  const [item] = normalizeLibrary({items: [{
    ...row, content_id: 'en-0017', subject: 'Activities', title: 'Nambillo Waterfall',
    copy_short: 'Nambillo Waterfall: $10.50 per person, minimum 2. Includes transport when coordinated with our team. Confirm timing.',
  }]});
  const {body} = buildGuestReply([item]);
  assert.match(body, /Confirm timing\.\n\*Price:\* \$10\.50 per person, minimum 2/);
  assert.match(body, /\n\*Included:\* transport when coordinated with our team\./);
  assert.doesNotMatch(body, /pick you up/i);
});

test('promo images have a media action and cannot enter the reply payload', () => {
  const [item] = normalizeLibrary({items: [{
    ...row, topic: 'Imagenes promocionales', source_full_url: 'https://mindobirdwatching.com/assets/promo.jpg',
  }]});
  assert.equal(item.category, 'media');
  assert.equal(item.mediaOnly, true);
  assert.deepEqual(buildGuestReply([item]), {body: '', subject: ''});
});

test('tubing variants keep their own translations while sharing the CRM product code', () => {
  const make = (id, language) => ({...row, content_id:id, language, subject:'Activities'});
  const items = normalizeLibrary({items: [make('en-0033','en'),make('es-0034','es'),make('en-0035','en'),make('es-0036','es')]});
  const index = new Map(items.map(item => [item.id,item]));
  assert.ok(items.every(item => item.productCode === 'ACT011'));
  assert.equal(index.get('en-0033').translationKey, index.get('es-0034').translationKey);
  assert.notEqual(index.get('en-0033').translationKey, index.get('es-0036').translationKey);
});

test('detailed tour and email replies keep the same price and inclusions order', () => {
  const [item] = normalizeLibrary({items: [{
    ...row, content_id: 'en-0001', title: 'Five Toucans',
    copy_long: '*Five Toucans*\n\n*Duration:*\nFull day (5 AM – 3 PM).\n\n*Highlights:*\nBirding at dawn.\n\n*Price:*\n$115/person minimum 2 guests.',
  }]});
  for (const channel of ['whatsapp', 'email']) {
    const {body} = buildGuestReply([item], {channel, length: 'detailed'});
    const title = channel === 'whatsapp' ? '*Five Toucans*' : 'Five Toucans';
    assert.ok(body.startsWith(title + '\n\n'));
    const details = channel === 'whatsapp'
      ? '*Price:* $115/person minimum 2 guests\n*Included:* Local birding guide'
      : '-Price: $115/person minimum 2 guests\n-Included: Local birding guide';
    assert.match(body, /Full day[^\n]+[\s\S]+Birding at dawn\./);
    assert.ok(body.includes(`Birding at dawn.\n${details}`));
    assert.match(body, /\n\nWhat date and group size.*pick you up\?\nhttps:/);
  }
});

test('Level II tubing copies the Cinto rate instead of the legacy Level I template', () => {
  const [item] = normalizeLibrary({items: [{
    ...row, content_id: 'es-0036', subject: 'Actividades', language: 'es', title: 'Tubing - Nivel II',
    copy_short: 'Río Mindo. Precio: $40 por grupo.',
    copy_long: 'Río Mindo. Precio: $40 por grupo.',
    whatsapp_ready: 'Tubing en el río Cinto. Precio: $35/persona min 4 Más info: https://mindobirdwatching.com/es/actividades/tubing/',
  }]});
  for (const length of ['short', 'detailed']) {
    const {body} = buildGuestReply([item], {language: 'es', length});
    assert.match(body, /río Cinto\.\n\*Precio:\* \$35\/persona min 4\n\n/);
    assert.doesNotMatch(body, /\$40|Más info:/);
  }
});

test('the detailed hummingbird template keeps its rate, inclusions, and sightings caveat', () => {
  const [item] = normalizeLibrary({items: [{
    ...row, product_code: 'MBW019', title: 'Hummingbird Tour',
    copy_long: 'Focused hummingbird tour.',
    message_long: '*Hummingbird Tour* | Three hours from 11:00 AM to 2:00 PM. Price: $60 per person, minimum 2 guests. Transportation from Mindo, entrance fees, and guide are included. Sightings are never guaranteed. | What date and group size are you considering?',
  }]});
  const {body} = buildGuestReply([item], {length: 'detailed'});
  assert.match(body, /11:00 AM to 2:00 PM\.\nSightings are never guaranteed\.\n\*Price:\* \$60 per person, minimum 2 guests\n\*Included:\* Transportation from Mindo, entrance fees, and guide\./);
});

test('WhatsApp previews format bilingual labels while preserving every line break', () => {
  const text = '*Tour de colibríes*\n\nDe 11:00 a 14:00\n*Precio:* $60 por persona\n*Incluye:* Guía local.\n\nBuscar actividad';
  const parts = whatsAppPreviewParts(text);
  assert.deepEqual(parts.filter(part => part.element === 'strong').map(part => part.text),
    ['Tour de colibríes', 'Precio:', 'Incluye:']);
  assert.equal(parts.map(part => part.text).join(''),
    'Tour de colibríes\n\nDe 11:00 a 14:00\nPrecio: $60 por persona\nIncluye: Guía local.\n\nBuscar actividad');
  assert.deepEqual(whatsAppPreviewParts('*Price:* $10\n*Included:* Admission.').filter(part => part.element),
    [{element: 'strong', text: 'Price:'}, {element: 'strong', text: 'Included:'}]);
});

test('the preview retains literal HTML, URLs, and unmatched markers in edited drafts', () => {
  const text = '*A* *B*\n_Italic_ ~Old~\nhttps://example.com/a_b_c\n<img src=x onerror=alert(1)>\n*Unfinished';
  const parts = whatsAppPreviewParts(text);
  assert.deepEqual(parts.filter(part => part.element), [
    {element: 'strong', text: 'A'}, {element: 'strong', text: 'B'},
    {element: 'em', text: 'Italic'}, {element: 's', text: 'Old'},
  ]);
  assert.equal(parts.map(part => part.text).join(''),
    'A B\nItalic Old\nhttps://example.com/a_b_c\n<img src=x onerror=alert(1)>\n*Unfinished');
});
