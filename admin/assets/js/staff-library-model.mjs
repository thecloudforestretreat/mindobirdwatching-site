const SITE = 'https://mindobirdwatching.com';
const MACRO_ART = `${SITE}/assets/images/pages/activities/MBW-Activities-21-Insect-Macro-Wildlife`;
const IMAGE_EXTENSION = /\.(?:avif|gif|jpe?g|png|svg|webp)(?:[?#]|$)/i;
const LINK = /https?:\/\/[^\s<>]+/gi;
const CATEGORY_KEYS = new Map([
  ['tours', 'tours'], ['activities', 'activities'], ['actividades', 'activities'],
  ['questions', 'questions'], ['preguntas', 'questions'], ['transportation', 'transportation'],
  ['transporte', 'transportation'], ['accommodation', 'accommodation'], ['alojamiento', 'accommodation'],
  ['social', 'social'], ['social & reviews', 'social'],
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

function normalizedItem(row, language, subject) {
  const title = String(row.title || row.subtopic || row.topic || '').trim();
  const id = String(row.content_id || row.id || row.original_id || [language, subject, row.topic, title].join('|'));
  const mediaOnly = ['promo images', 'imagenes promocionales'].includes(searchText(row.topic));
  const category = mediaOnly ? 'media' : categoryKey(subject);
  const source = httpUrl(row.source_full_url || row.source_url);
  const legacy = LEGACY_PRODUCTS.get(id);
  const explicitCode = String(row.product_code || row.productCode || row.original_id || '').trim().toUpperCase();
  const productCode = /^(?:MBW|TOUR|ACT|OSO|TRANS|ACCOM)\d{2,3}(?:-[A-Z0-9]+)?$/.test(explicitCode)
    ? explicitCode : legacy?.code || '';
  const price = String(row.cost ?? '').trim();
  const guidance = Object.hasOwn(BUTTERFLY_GUIDANCE, id) ? BUTTERFLY_GUIDANCE[id] : null;
  const short = guidance?.short || String(row.copy_short || row.message_short || row.whatsapp_ready || '').trim();
  const detailedSource = guidance?.detailed || String(row.copy_long || row.message_long || short).trim();
  const detailed = id === 'es-act021'
    ? detailedSource.replace(/^Private insect and macro wildlife search\. \$110 per person per private session\.\n+/m, '')
    : detailedSource;
  const social = category === 'social';
  const image = httpUrl(row.image_full_url || row.image_url) || (IMAGE_EXTENSION.test(source) ? source : '');
  const page = httpUrl(social ? row.social_url : '') || (IMAGE_EXTENSION.test(source) ? '' : source) || firstPage(short) || firstPage(detailed);
  return {
    id, language, category, subject, title, productCode, mediaOnly,
    translationKey: social && page ? page : legacy?.pair || String(row.original_id || productCode),
    inclusions: productCode === 'MBW006' ? FIVE_TOUCANS_INCLUDES[language] : String(row.inclusions || '').trim(),
    topic: String(row.topic || '').trim(),
    subtopic: String(row.subtopic || '').trim(),
    price: /^\d+(?:\.\d+)?$/.test(price) ? `$${price}` : price,
    rateNeedsReview: Boolean(guidance || row.price_status === 'needs_review'),
    short, detailed, page,
    video: httpUrl(row.youtube_url || row.instagram_url),
    image: image === `${MACRO_ART}-green.png` ? `${MACRO_ART}.jpg` : image,
    staffNotes: String(row.staff_notes || '').trim(),
    updated: String(row.last_updated || '').trim(),
    priority: Number(row.priority) || 0,
    sortOrder: Number(row.sort_order) || 0,
    keywords: String([row.search_keywords, row.tags].filter(Boolean).join(' ')),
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

export function matchesSearch(item, query) {
  const words = searchText(query).split(/\s+/).filter(Boolean);
  const haystack = searchText([item.title, item.subject, item.topic, item.subtopic, item.price, item.short,
    item.detailed, item.productCode, item.keywords, item.staffNotes].join(' '));
  return words.every(word => haystack.includes(word));
}

function plainText(value) {
  return value.replace(/(^|[\s(])([*_~])([^\n]+?)\2(?=$|[\s.,:;!?…)])/g, '$1$3');
}

export function excerpt(value) {
  return plainText(value.replace(LINK, '')).split('\n').map(line => line.trim()).filter(Boolean).join(' ');
}

function bodyFor(item, length, channel) {
  const source = (length === 'detailed' ? item.detailed : item.short) || item.title;
  let clean = source.replace(LINK, '')
    .replace(/\s*\*?(?:more info|details|más información|detalles|enlace)[ \t]*:[ \t]*\*?[ \t]*(?=\n|$)/gi, '')
    .replace(/[ \t]+(?=•[ \t])/g, '\n')
    .replace(/\n{3,}/g, '\n\n').trim();
  if (item.category === 'questions') {
    const answer = clean.match(/^[^\n?]+\?[ \t]+(.+)/s)?.[1];
    if (answer) clean = answer.trim();
  }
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
  const sentence = /(^|[.!?][ \t]+|\n)(?:includes|incluye)[ \t]+([^\n]+?)(?=\.(?:[ \t]|$)|\n|$)/i.exec(body);
  if (!sentence) return {body, value: ''};
  const end = sentence.index + sentence[0].length;
  const before = body.slice(0, sentence.index) + sentence[1];
  const after = body.slice(end).replace(/^\.[ \t]*/, '');
  return {body: (before + after).trim(), value: sentence[2].trim()};
}

function moveShortPrice(body, label) {
  const inlineLabel = /[ \t]+(?:price|precio):[ \t]+([^\n]+)$/i.exec(body);
  if (inlineLabel) return `${label}: ${inlineLabel[1]}\n${body.slice(0, inlineLabel.index).trimEnd()}`;
  const firstAmount = /^(\$\d[^\n]+?)(?:\.(?=[ \t]|$)|(?=\n|$))/.exec(body);
  if (firstAmount) return [`${label}: ${firstAmount[1]}`, body.slice(firstAmount[0].length).trimStart()].filter(Boolean).join('\n');
  return body;
}

function shortWhatsAppDetails(body, included) {
  const description = [];
  const prices = [];
  for (const line of body.split('\n')) {
    const price = plainText(line).trim().replace(/^-[ \t]*/, '');
    if (/^(?:price|precio):[ \t]*\S/i.test(price)) prices.push(`-${price}`);
    else description.push(line);
  }
  return [description.join('\n').trim(), ...prices, included ? `-${included}` : ''].filter(Boolean).join('\n');
}

function experienceParts(item, content, length, channel) {
  const en = item.language !== 'es';
  let lines = content.split('\n');
  const closing = AVAILABILITY_QUESTIONS[item.language];
  const hasClosing = plainText(lines.at(-1) || '').trim() === closing;
  if (hasClosing) lines.pop();

  const first = plainText(lines[0] || '').trim();
  if (searchText(first) === searchText(item.title)) {
    lines.shift();
  } else if (searchText(first).startsWith(`${searchText(item.title)}:`)) {
    lines[0] = first.slice(first.indexOf(':') + 1).trim();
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
  const body = length === 'short' ? moveShortPrice(main, en ? 'Price' : 'Precio') : main;
  const title = channel === 'whatsapp' ? `*${item.title}*` : item.title;
  const included = inclusions
    ? `${en ? 'Included' : 'Incluye'}: ${inclusions}${/[.!?]$/.test(inclusions) ? '' : '.'}` : '';
  const details = length === 'short' && channel === 'whatsapp'
    ? shortWhatsAppDetails(body, included)
    : [body, included].filter(Boolean).join(length === 'detailed' ? '\n\n' : '\n');
  return {content: [title, details].filter(Boolean).join('\n\n'), askAvailability, pickup};
}

export function buildGuestReply(items, {language = 'en', channel = 'whatsapp', length = 'short', guest = '', links = {}} = {}) {
  const es = language === 'es';
  const selected = items.filter(item => !item.mediaOnly);
  const sections = [];
  const urls = new Set();
  let askAvailability = false;
  let pickup = false;
  for (const item of selected) {
    const text = bodyFor(item, length, channel);
    const experience = item.category === 'tours' || item.category === 'activities';
    if (experience) {
      const parts = experienceParts(item, text, length, channel);
      sections.push(parts.content);
      askAvailability ||= parts.askAvailability;
      pickup ||= parts.pickup;
    } else {
      const heading = channel === 'whatsapp' ? `*${item.title}*` : item.title;
      const needsHeading = selected.length > 1 && !searchText(plainText(text)).startsWith(searchText(item.title));
      sections.push([needsHeading ? heading : '', text].filter(Boolean).join('\n'));
    }
    const pref = Object.hasOwn(links, item.id) ? links[item.id] || {} : {};
    if (pref.page !== false && item.page) urls.add(item.page);
    if (pref.video === true && item.video) urls.add(item.video);
  }
  const greeting = guest.trim() ? (es ? `Hola, ${guest.trim()}.` : `Hi ${guest.trim()},`) : '';
  const question = [askAvailability || pickup ? AVAILABILITY_QUESTIONS[language] : '', pickup ? PICKUP_QUESTIONS[language] : '']
    .filter(Boolean).join(' ');
  const tail = [question, ...urls].filter(Boolean).join('\n');
  const subject = selected.length === 1 ? `${selected[0].title.split(/[?!¡¿]/).find(Boolean) || selected[0].title} | Mindo Bird Watching`
    : es ? 'Información para tu visita a Mindo' : 'Information for your visit to Mindo';
  return {body: selected.length ? [greeting, ...sections, tail].filter(Boolean).join('\n\n') : '', subject: selected.length ? subject : ''};
}
