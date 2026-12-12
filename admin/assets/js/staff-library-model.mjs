import {questionHeading, staffReferenceReply} from './staff-reference-replies.mjs?v=20261211-faq-social';

const SITE = 'https://mindobirdwatching.com';
const MACRO_ART = `${SITE}/assets/images/pages/activities/MBW-Activities-21-Insect-Macro-Wildlife`;
const IMAGE_EXTENSION = /\.(?:avif|gif|jpe?g|png|svg|webp)(?:[?#]|$)/i;
const LINK = /https?:\/\/[^\s<>]+/gi;
const CATEGORY_KEYS = new Map([
  ['tours', 'tours'], ['activities', 'activities'], ['actividades', 'activities'],
  ['questions', 'questions'], ['preguntas', 'questions'], ['transportation', 'transportation'],
  ['transporte', 'transportation'], ['accommodation', 'accommodation'], ['alojamiento', 'accommodation'],
  ['social', 'social'], ['social & reviews', 'social'], ['redes y resenas', 'social'],
]);

// Older catalog rows predate product codes. These IDs are the verified locale pairs.
const LEGACY_PRODUCTS = new Map([
  ['MBW006', ['en-0001', 'es-0002']], ['MBW005', ['en-0003', 'es-0004']],
  ['MBW004', ['en-0005', 'es-0006']], ['ACT003', ['en-0017', 'es-0018']],
  ['ACT004', ['en-0019', 'es-0020']], ['MBW014', ['en-0021', 'es-0022']],
  ['MBW011', ['en-0023', 'es-0024']], ['MBW012', ['en-0025', 'es-0026']],
  ['MBW015', ['en-0027', 'es-0028']], ['ACT009', ['en-0029', 'es-0030']],
  ['ACT010', ['en-0031', 'es-0032']],
  ['ACT011', ['en-0033', 'es-0034', 'en-0035', 'es-0036', 'en-0037', 'es-0038']],
  ['ACT013', ['en-0041', 'es-0042']], ['MBW016', ['en-0043', 'es-0043']],
  ['ACT015', ['en-0045', 'es-0046']], ['ACT016', ['en-0047', 'es-0048']],
  ['ACT017', ['en-0049', 'es-0050']], ['ACT018', ['en-0051', 'es-0052']],
  ['ACT019', ['en-0053', 'es-0054']], ['ACT020', ['en-0055', 'es-0056']],
  ['OSO001', ['en-0113', 'es-0114']], ['OSO002', ['en-0115', 'es-0116']],
].flatMap(([code, ids]) => ids.map((id, index) => [id, {
  code, pair: ids[index - index % 2],
}])));

// Published EN and ES Five Toucans logistics and the Staff Info transport scope.
const FIVE_TOUCANS_INCLUDES = {
  en: 'Local birding guide, transportation from Mindo, reserve entrance fees, and use of binoculars.',
  es: 'Guía local de avistamiento de aves, transporte desde Mindo, entradas a las reservas y uso de binoculares.',
};
const AVAILABILITY_QUESTIONS = {
  en: 'What date and group size are you considering?',
  es: '¿Qué fecha y cuántas personas tienen en mente?',
};
const PICKUP_QUESTIONS = {
  en: 'Where would you like us to pick you up?',
  es: '¿En qué lugar les gustaría que los recojamos?',
};
const INCLUSION_HEADING = /(?:^|[ \t\n])\*?(?:included|includes|incluye|incluid[oa]s?):\*?[ \t]*(?:\n[ \t]*)?/i;

// The visitor guide says admission varies by venue. Keep the legacy rate visible to
// staff with its review status and use the published visitor guidance in replies.
const BUTTERFLY_GUIDANCE = {
  'en-0027': {
    short: 'The butterfly garden is an easy family outing in Mindo. Allow about 1–2 hours. Admission and opening hours vary by venue.',
    detailed: 'Allow about 1–2 hours at the butterfly garden in Mindo. You can see butterflies in flight and learn how they develop from caterpillars into adults. Wear comfortable shoes and avoid touching the butterflies. Admission and opening hours vary by venue.',
  },
  'es-0028': {
    short: 'El mariposario es un paseo tranquilo para toda la familia en Mindo. Calcula entre una y dos horas. La entrada y los horarios varían según el lugar.',
    detailed: 'Calcula entre una y dos horas para visitar el mariposario en Mindo. Puedes ver mariposas en vuelo y aprender cómo pasan de orugas a adultas. Usa zapatos cómodos y evita tocar las mariposas. La entrada y los horarios varían según el lugar.',
  },
};

// Localize source paragraphs that were carried over from the English catalog.
const SPANISH_DETAIL_LOCALIZATION = {
  'es-0043': [
    'Discover the cloud forest after dark on this guided night walk in Mindo. As the forest changes at night, many fascinating creatures become active.',
    'Explora el bosque nublado de Mindo en una caminata nocturna guiada. Al caer la noche, muchos animales salen de sus refugios y se vuelven activos.',
  ],
  // The following Spanish paragraphs already carry the same terms.
  'es-mbw002': ['Cloud Forest Icons Tour. Confirm availability and final itinerary with staff.'],
  'es-mbw009': ['Half-day Flora Excursion. Base price $50 per person\n• final quote depends on duration confirmed by staff.'],
};

export function searchText(value) {
  return String(value ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
}

function categoryKey(subject) {
  const key = searchText(subject);
  return CATEGORY_KEYS.get(key) || key || 'general';
}

export function httpUrl(value) {
  const raw = String(value ?? '').trim();
  if (!/^(?:https?:\/\/|\/?assets\/)/i.test(raw)) return '';
  try {
    const url = new URL(raw.replace(/^assets\//, '/assets/'), SITE);
    return /^(?:http|https):$/.test(url.protocol) && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
}

function firstPage(value) {
  return (value.match(LINK) || []).map(link => httpUrl(link.replace(/[),.!*]+$/, '')))
    .find(link => link && !IMAGE_EXTENSION.test(link) && !/youtu(?:be\.com|\.be)\//i.test(link)) || '';
}

function faqAnswer(source, title) {
  const heading = questionHeading(source);
  if (!heading.endsWith('?') || searchText(heading).replace(/^¿/, '') !== searchText(title).replace(/^¿/, '')) {
    return source;
  }
  return source.slice(heading.length).trim();
}

function normalizedItem(row, language, subject) {
  const sourceTitle = String(row.title || row.subtopic || row.topic || '').trim();
  const id = String(row.content_id || row.id || row.original_id || [language, subject, row.topic, sourceTitle].join('|'));
  const mediaOnly = ['promo images', 'imagenes promocionales'].includes(searchText(row.topic));
  const category = mediaOnly ? 'media' : categoryKey(subject);
  const reference = staffReferenceReply(category, language, id, sourceTitle);
  const title = reference?.title || (category === 'questions' ? questionHeading(sourceTitle) : sourceTitle);
  const source = httpUrl(row.source_full_url || row.source_url);
  const legacy = LEGACY_PRODUCTS.get(id);
  const explicitCode = String(row.product_code || row.productCode || row.original_id || '').trim().toUpperCase();
  const productCode = /^(?:MBW|TOUR|ACT|OSO|TRANS|ACCOM)\d{2,3}(?:-[A-Z0-9]+)?$/.test(explicitCode)
    ? explicitCode : legacy?.code || '';
  const price = String(row.cost ?? '').trim();
  const guidance = Object.hasOwn(BUTTERFLY_GUIDANCE, id) ? BUTTERFLY_GUIDANCE[id] : null;
  // These Level II rows have a legacy Level I template in the copy fields.
  const cintoReply = ['en-0035', 'es-0036'].includes(id) && /cinto/i.test(row.whatsapp_ready || '') ? row.whatsapp_ready : '';
  const short = reference?.short || guidance?.short || String(cintoReply || row.copy_short || row.message_short || row.whatsapp_ready || '').trim();
  const longSource = productCode === 'MBW019' && row.message_long
    ? String(row.message_long).replace(/[ \t]+\|[ \t]+/g, '\n')
    : row.copy_long || row.message_long;
  const detailedSource = reference?.detailed || guidance?.detailed || String(cintoReply || longSource || short).trim();
  const localized = SPANISH_DETAIL_LOCALIZATION[id];
  const detailed = localized ? detailedSource.replace(localized[0], localized[1] || '')
    : productCode === 'ACT021' ? detailedSource.replace(/^Private insect and macro wildlife search\. \$110 per person per private session\.\n+/m, '')
    : detailedSource;
  const social = category === 'social';
  const image = httpUrl(row.image_full_url || row.image_url) || (IMAGE_EXTENSION.test(source) ? source : '');
  const page = reference ? (reference.path ? new URL(reference.path, SITE).href : '')
    : httpUrl(social ? row.social_url : '') || (IMAGE_EXTENSION.test(source) ? '' : source) || firstPage(short) || firstPage(detailed);
  return {
    id, language, category, subject, title, productCode, mediaOnly,
    translationKey: reference?.translationKey || (social && page ? page : legacy?.pair || String(row.original_id || productCode)),
    inclusions: productCode === 'MBW006' ? FIVE_TOUCANS_INCLUDES[language] : String(row.inclusions || '').trim(),
    topic: String(row.topic || '').trim(),
    subtopic: String(row.subtopic || '').trim(),
    price: /^\d+(?:\.\d+)?$/.test(price) ? `$${price}` : price,
    rateNeedsReview: Boolean(guidance || row.price_status === 'needs_review'),
    short: category === 'questions' ? faqAnswer(short, questionHeading(sourceTitle)) : short,
    detailed: category === 'questions' ? faqAnswer(detailed, questionHeading(sourceTitle)) : detailed,
    page,
    video: httpUrl(row.youtube_url || row.instagram_url),
    image: image === `${MACRO_ART}-green.png` ? `${MACRO_ART}.jpg` : image,
    staffNotes: String(row.staff_notes || '').trim(),
    updated: String(row.last_updated || '').trim(),
    priority: Number(row.priority) || 0,
    sortOrder: Number(row.sort_order) || 0,
    keywords: String([reference && sourceTitle, row.search_keywords, row.tags].filter(Boolean).join(' ')),
  };
}

export function normalizeLibrary(payload) {
  const rows = Array.isArray(payload?.items) ? payload.items
    : Object.entries(payload?.languages || {}).flatMap(([language, groups]) =>
      Object.entries(groups).flatMap(([subject, items]) => Array.isArray(items)
        ? items.map(item => ({...item, language, subject})) : []));
  return rows.filter(row => row && ['en', 'es'].includes(row.language) && searchText(row.is_active) !== 'no')
    .map(row => normalizedItem(row, row.language, row.subject || 'General'))
    .filter(item => item.title)
    .sort((a, b) => b.priority - a.priority || a.sortOrder - b.sortOrder || a.title.localeCompare(b.title, a.language));
}

const TUBING_BOOKING_KEYS = {
  'en-0033': 'ACT011-L1', 'es-0034': 'ACT011-L1',
  'en-0035': 'ACT011-L2', 'es-0036': 'ACT011-L2',
  'en-0037': 'ACT011-L3', 'es-0038': 'ACT011-L3',
};

export function productBookingCount(item, counts) {
  if (!['tours', 'activities'].includes(item.category)) return 0;
  const code = item.productCode === 'ACT011' ? TUBING_BOOKING_KEYS[item.id] : item.productCode;
  return Object.hasOwn(counts, code) ? counts[code] : 0;
}

export function activityBookingCount(item, counts) {
  return item.category === 'activities' ? productBookingCount(item, counts) : 0;
}

export function matchesSearch(item, query) {
  const words = searchText(query).split(/\s+/).filter(Boolean);
  const haystack = searchText([item.title, item.subject, item.topic, item.subtopic, item.price, item.short,
    item.detailed, item.productCode, item.keywords, item.staffNotes].join(' '));
  return words.every(word => haystack.includes(word));
}

function plainText(value) {
  return value.replace(/(^|[\s(])([*_~])([^\n]+?)\2(?=$|[\s.,:;!?…)])/g, '$1$3');
}

const WHATSAPP_INLINE_ELEMENTS = {'*': 'strong', _: 'em', '~': 's'};

export function whatsAppPreviewParts(value) {
  const parts = [];
  const inline = /(^|[\s([¿¡])([*_~])(?=\S)([^\r\n]*?\S)\2(?=$|[\s.,:;!?…)\]])/g;
  let offset = 0;
  for (const match of value.matchAll(inline)) {
    const [, boundary, marker, content] = match;
    const start = match.index + boundary.length;
    if (offset < start) parts.push({text: value.slice(offset, start)});
    parts.push({element: WHATSAPP_INLINE_ELEMENTS[marker], text: content});
    offset = match.index + match[0].length;
  }
  if (offset < value.length) parts.push({text: value.slice(offset)});
  return parts;
}

export function excerpt(value) {
  return plainText(value.replace(LINK, '')).split('\n').map(line => line.trim()).filter(Boolean).join(' ');
}

function bodyFor(item, length, channel) {
  const source = (length === 'detailed' ? item.detailed : item.short) || item.title;
  const clean = source
    .replace(/\*?(?:more info|details|m[aá]s info(?:rmaci[oó]n)?|detalles|enlace)[ \t]*:[ \t]*\*?[ \t]*https?:\/\/[^\s<>]+[ \t]*/gi, '')
    .replace(LINK, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/[ \t]+(?=•[ \t])/g, '\n')
    .replace(/\n{3,}/g, '\n\n').trim();
  // A rate flagged for review may only appear in a reviewed guest template.
  if (item.rateNeedsReview && !Object.hasOwn(BUTTERFLY_GUIDANCE, item.id)) return item.title;
  return channel === 'email' ? plainText(clean) : clean;
}

function takeInclusions(body) {
  const heading = INCLUSION_HEADING.exec(body);
  if (!heading) return {body, value: ''};
  const start = heading.index + heading[0].length;
  const value = body.slice(start)
    .split(/\n\s*\n|[ \t]+(?=\*?(?:price|precio|more info|details|m[aá]s info):)|\n(?=[^\n]*\?)/i)[0].trim();
  const end = start + value.length;
  const before = body.slice(0, heading.index).trimEnd();
  const after = body.slice(end).trimStart();
  return {body: [before, after].filter(Boolean).join('\n'), value};
}

function takeIncludedSentence(body) {
  const sentence = /(^|[.!?][ \t]+|\n)(?:(?:includes|incluye)[ \t]+([^\n]+?)|(Transportation from Mindo, entrance fees, and guide) (?:are )?included)(?=\.(?:[ \t]|$)|\n|$)/i.exec(body);
  if (!sentence) return {body, value: ''};
  const end = sentence.index + sentence[0].length;
  const before = body.slice(0, sentence.index) + sentence[1];
  const after = body.slice(end).replace(/^\.[ \t]*/, '');
  return {body: (before + after).trim(), value: (sentence[2] || sentence[3]).trim()};
}

function takePrice(body, title) {
  const label = /(?:^|[ \t\n])[-–]?[ \t]*\*?(?:price|precio):\*?[ \t]*(?:\n[ \t]*)?/i.exec(body);
  const escapedTitle = title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const titledAmount = new RegExp(`(?:^|\\n)${escapedTitle}(?: / Ziplining)?(?: (?:in|en) Mindo)?:[ \\t]+(?=\\$\\d)`, 'i').exec(body);
  const openingAmount = /^\$\d/.test(body);
  const marker = label || titledAmount;
  if (marker || openingAmount) {
    const start = marker ? marker.index + marker[0].length : 0;
    const source = body.slice(start);
    const value = source.split(/\.(?=[ \t]|$)|\n/)[0].trim();
    if (value) {
      const before = marker ? body.slice(0, marker.index).trimEnd() : '';
      const after = source.slice(value.length).replace(/^\.?[ \t]*/, '').trimStart();
      return {body: [before, after].filter(Boolean).join('\n'), value};
    }
  }
  const options = /^(?:Two guided Mountain Biking options: |Mountain Biking in Mindo offers |Dos opciones guiadas de ciclismo de montaña: |El ciclismo de montaña en Mindo ofrece )(.+\$\d[^\n]+)$/i.exec(body);
  if (options) {
    const spanish = /^(?:Dos|El )/.test(body);
    return {
      body: spanish ? 'Hay dos rutas guiadas de ciclismo de montaña en Mindo.' : 'There are two guided mountain biking routes in Mindo.',
      value: options[1].charAt(0).toUpperCase() + options[1].slice(1),
    };
  }
  // Older descriptions sometimes price each option in place. Keep each such
  // paragraph intact so rates stay with the route and any add-on terms.
  const paragraphs = body.split(/\n\s*\n/);
  const priced = paragraphs.filter(paragraph => /\$\d/.test(paragraph));
  return {
    body: paragraphs.filter(paragraph => !priced.includes(paragraph)).join('\n\n'),
    value: priced.join('\n'),
  };
}

const MANUAL_GROUP_QUOTES = new Set(['MBW007', 'MBW008', 'MBW009', 'MBW017', 'ACT017-BF']);

function readGroupRate(value) {
  const match = /^\$(\d+(?:\.\d{1,2})?)(?:\s*(?:\/\s*|(?:per|por)\s+)(pers(?:on(?:a)?)?|quad|cuadron))?(.*)$/.exec(searchText(value).replace(/\.$/, ''));
  if (!match) return null;
  const [, amount, unit, terms] = match;
  const bounds = /^[,;]?\s+(?:with a |con )?min(?:imum|imo)?(?: of| de)?\s+(\d+)(?:\s+(?:guests?|people|persons?|personas?|participants?|participantes?))?(?:, (?:or|o) \$(\d+(?:\.\d{1,2})?) (?:group minimum|minimo por grupo))?$/.exec(terms);
  if (terms && !bounds) return null;
  const [, minimum, groupMinimum] = bounds || [];
  const cents = Math.round(Number(amount) * 100);
  const minGuests = Number(minimum || 1);
  if (!Number.isSafeInteger(cents) || cents <= 0 || !Number.isSafeInteger(minGuests) || minGuests <= 0
    || (groupMinimum && Math.round(Number(groupMinimum) * 100) !== cents * minGuests)) return null;
  return {cents, unit: unit ? (unit.startsWith('pers') ? 'person' : 'quad') : '', minGuests};
}

function verifiedGroupRate(item, price) {
  if (item.rateNeedsReview || MANUAL_GROUP_QUOTES.has(item.productCode)) return null;
  const reply = readGroupRate(price);
  const catalog = readGroupRate(item.price);
  if (!reply?.unit || !catalog || reply.cents !== catalog.cents || (catalog.unit && catalog.unit !== reply.unit)) return null;
  const copy = searchText(`${item.short}\n${item.detailed}`);
  const seats = /(?:up to|hasta) (\d+) (?:guests can ride on one quad|personas en un cuadron)/.exec(copy);
  if (reply.unit === 'quad' && !seats) return null;
  const horses = /(?:maximum|maximo) (\d+) (?:horses|caballos)/.exec(copy);
  return {
    ...reply,
    minGuests: Math.max(reply.minGuests, catalog.minGuests),
    maxGuests: item.productCode === 'MBW010' ? 1 : horses ? Number(horses[1]) : null,
    seats: seats ? Number(seats[1]) : null,
  };
}

function wholeCount(value) {
  const count = /^\d+$/.test(String(value ?? '')) ? Number(value) : 0;
  return Number.isSafeInteger(count) && count > 0 ? count : 0;
}

export function calculateGroupTotal(rate, {guests: guestCount, quads: quadCount, confirmed} = {}) {
  if (!rate || !confirmed) return {problem: 'rate'};
  const guests = wholeCount(guestCount);
  if (!guests) return {problem: 'guests'};
  if (guests < rate.minGuests) return {problem: 'minimum'};
  if (rate.maxGuests && guests > rate.maxGuests) return {problem: 'maximum'};
  const quantity = rate.unit === 'quad' ? wholeCount(quadCount) : guests;
  if (!quantity) return {problem: 'quads'};
  if (rate.unit === 'quad' && quantity < Math.ceil(guests / rate.seats)) return {problem: 'capacity'};
  const totalCents = quantity * rate.cents;
  if (!Number.isSafeInteger(totalCents)) return {problem: 'quantity'};
  return {totalCents, guests, quantity, unit: rate.unit};
}

export function groupMoney(cents, language) {
  return '$' + new Intl.NumberFormat(language === 'es' ? 'es-EC' : 'en-US', {
    minimumFractionDigits: cents % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(cents / 100);
}

export function groupTotalText(total, language) {
  const es = language === 'es';
  const people = es ? `${total.guests} ${total.guests === 1 ? 'persona' : 'personas'}`
    : `${total.guests} ${total.guests === 1 ? 'guest' : 'guests'}`;
  const quads = es ? (total.quantity === 1 ? 'cuadrón' : 'cuadrones') : (total.quantity === 1 ? 'quad' : 'quads');
  const units = total.unit === 'quad' ? `${total.quantity} ${quads} (${people})` : people;
  return `${groupMoney(total.totalCents, language)} ${es ? 'para' : 'for'} ${units}`;
}

export function groupRateFor(item, length, channel) {
  if (item.category !== 'tours' && item.category !== 'activities') return null;
  const {rateText} = experienceParts(item, bodyFor(item, length, channel), length, channel);
  return verifiedGroupRate(item, rateText);
}

function experienceParts(item, content, length, channel, quote) {
  const en = item.language !== 'es';
  let lines = content.split('\n');
  const closing = AVAILABILITY_QUESTIONS[item.language];
  const hasClosing = searchText(plainText(lines.at(-1) || '')) === searchText(closing);
  if (hasClosing) lines.pop();

  const first = plainText(lines[0] || '').trim();
  if (searchText(first) === searchText(item.title)) {
    lines.shift();
  } else if (searchText(first).startsWith(`${searchText(item.title)}:`)) {
    const rest = first.slice(first.indexOf(':') + 1).trim();
    lines[0] = rest.charAt(0).toLocaleUpperCase(item.language) + rest.slice(1);
  }

  const source = lines.join('\n').trim();
  const labeled = takeInclusions(source);
  const parsed = labeled.value || item.rateNeedsReview ? labeled : takeIncludedSentence(source);
  const reference = takeInclusions(bodyFor(item, 'detailed', 'email')).value;
  // If the short text already describes inclusions in prose, keep those words
  // with their qualifications. The structured line can draw from a labeled source.
  const alreadyExplained = /\b(?:includ(?:e|es|ed)|incluye|incluid[oa]s?)\b/i.test(source);
  const inclusions = item.rateNeedsReview ? '' : item.inclusions || parsed.value || (!alreadyExplained ? reference : '');
  const askAvailability = hasClosing || Boolean(item.productCode);
  const pickup = item.category === 'tours' && (item.productCode === 'MBW019'
    || /transportation from mindo|transporte desde mindo/i.test([item.inclusions, reference, parsed.value].join(' ')));
  const main = (parsed.value ? parsed.body : source).trim();
  const {body, value: price} = item.rateNeedsReview ? {body: main, value: ''} : takePrice(main, item.title);
  const title = channel === 'whatsapp' ? `*${item.title}*` : item.title;
  const quoteOnly = ['TOUR001', 'TOUR002'].includes(item.productCode);
  const displayedPrice = price || (quoteOnly ? (en ? 'Based on the approved quote' : 'Según la cotización aprobada') : '');
  const formatLabel = label => channel === 'whatsapp' ? `*${label}:*` : `-${label}:`;
  const rate = displayedPrice ? `${formatLabel(en ? 'Price' : 'Precio')} ${displayedPrice}` : '';
  const total = quote?.confirmed ? calculateGroupTotal(verifiedGroupRate(item, displayedPrice), quote) : null;
  const groupLine = total?.totalCents
    ? `${formatLabel(en ? 'Group total' : 'Total del grupo')} ${groupTotalText(total, item.language)}`
    : '';
  const included = inclusions
    ? `${formatLabel(en ? 'Included' : 'Incluye')} ${inclusions}${/[.!?]$/.test(inclusions) ? '' : '.'}` : '';
  const details = [body, rate, groupLine, included].filter(Boolean).join('\n');
  return {content: [title, details].filter(Boolean).join('\n\n'), askAvailability, pickup, rateText: displayedPrice, hasTotal: Boolean(groupLine)};
}

export function buildGuestReply(items, {language = 'en', channel = 'whatsapp', length = 'short', guest = '', links = {}, quote} = {}) {
  const es = language === 'es';
  const selected = items.filter(item => !item.mediaOnly);
  const sections = [];
  const urls = new Set();
  let askAvailability = false;
  let pickup = false;
  let quotedGroup = false;
  const inlineUrls = new Set();
  for (const item of selected) {
    const pref = Object.hasOwn(links, item.id) ? links[item.id] || {} : {};
    const text = bodyFor(item, length, channel);
    const keepLinkWithReply = item.category === 'questions' || item.category === 'social';
    const experience = item.category === 'tours' || item.category === 'activities';
    if (experience) {
      const parts = experienceParts(item, text, length, channel, quote);
      sections.push(parts.content);
      askAvailability ||= parts.askAvailability;
      pickup ||= parts.pickup;
      quotedGroup ||= parts.hasTotal;
    } else {
      const heading = channel === 'whatsapp' ? `*${item.title}*` : item.title;
      const needsHeading = selected.length > 1 && !searchText(plainText(text)).startsWith(searchText(item.title));
      const inlinePage = keepLinkWithReply && pref.page !== false && item.page && !inlineUrls.has(item.page)
        ? item.page : '';
      if (inlinePage) inlineUrls.add(inlinePage);
      sections.push([needsHeading && item.category !== 'social' ? heading : '', text].filter(Boolean).join('\n')
        + (inlinePage ? `\n${item.category === 'questions' ? '\n' : ''}${inlinePage}` : ''));
    }
    if (!keepLinkWithReply && pref.page !== false && item.page) urls.add(item.page);
    if (pref.video === true && item.video) urls.add(item.video);
  }
  const greeting = guest.trim() ? (es ? `Hola, ${guest.trim()}.` : `Hi ${guest.trim()},`) : '';
  const availability = quotedGroup ? (es ? '¿Qué fecha tienen en mente?' : 'What date are you considering?') : AVAILABILITY_QUESTIONS[language];
  const question = [askAvailability || pickup ? availability : '', pickup ? PICKUP_QUESTIONS[language] : '']
    .filter(Boolean).join(' ');
  for (const url of inlineUrls) urls.delete(url);
  const tail = [question, ...urls].filter(Boolean).join('\n');
  const subject = selected.length === 1 ? `${selected[0].title.split(/[?!¡¿]/).find(Boolean) || selected[0].title} | Mindo Bird Watching`
    : es ? 'Información para tu visita a Mindo' : 'Information for your visit to Mindo';
  return {body: selected.length ? [greeting, ...sections, tail].filter(Boolean).join('\n\n') : '', subject: selected.length ? subject : ''};
}
