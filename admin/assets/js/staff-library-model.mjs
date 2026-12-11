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

// The visitor guide says admission varies by venue. Keep the legacy rate visible to
// staff with its review status and use the published visitor guidance in replies.
const BUTTERFLY_GUIDANCE = {
  'en-0027': {
    short: 'The butterfly garden is an easy family outing in Mindo. Allow about 1–2 hours. Admission and opening hours vary by venue.',
    detailed: 'Allow about 1–2 hours at the butterfly garden in Mindo. You can see butterflies in flight and learn how they develop from caterpillars into adults. Wear comfortable shoes and avoid touching the butterflies. Admission and opening hours vary by venue. What day would you like to visit?',
  },
  'es-0028': {
    short: 'El mariposario es un paseo tranquilo para toda la familia en Mindo. Calcula entre una y dos horas. La entrada y los horarios varían según el lugar.',
    detailed: 'Calcula entre una y dos horas para visitar el mariposario en Mindo. Puedes ver mariposas en vuelo y aprender cómo pasan de orugas a adultas. Usa zapatos cómodos y evita tocar las mariposas. La entrada y los horarios varían según el lugar. ¿Qué día te gustaría ir?',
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
  const category = categoryKey(subject);
  const source = httpUrl(row.source_full_url || row.source_url);
  const price = String(row.cost ?? '').trim();
  const guidance = Object.hasOwn(BUTTERFLY_GUIDANCE, id) ? BUTTERFLY_GUIDANCE[id] : null;
  const short = guidance?.short || String(row.copy_short || row.message_short || row.whatsapp_ready || '').trim();
  const detailed = guidance?.detailed || String(row.copy_long || row.message_long || short).trim();
  const social = category === 'social';
  const image = httpUrl(row.image_full_url || row.image_url) || (IMAGE_EXTENSION.test(source) ? source : '');
  const page = httpUrl(social ? row.social_url : '') || (IMAGE_EXTENSION.test(source) ? '' : source) || firstPage(short) || firstPage(detailed);
  return {
    id, language, category, subject, title,
    translationKey: guidance ? 'butterfly-garden' : social && page ? page : String(row.original_id || ''),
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
    item.detailed, item.keywords, item.staffNotes].join(' '));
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

export function buildGuestReply(items, {language = 'en', channel = 'whatsapp', length = 'short', guest = '', links = {}} = {}) {
  const es = language === 'es';
  const sections = [];
  const seenLinks = new Set();
  const titles = items.map(item => item.title);
  const bodies = items.map(item => bodyFor(item, length, channel));
  const repeatedQuestions = new Set();
  const closingLines = new Set();
  for (const body of bodies) {
    const last = body.split('\n').at(-1);
    if (!last?.endsWith('?') || last === body) continue;
    if (closingLines.has(last)) repeatedQuestions.add(last);
    closingLines.add(last);
  }
  const formatHeading = title => channel === 'whatsapp' ? `*${title}*` : title;
  for (const [index, item] of items.entries()) {
    const lines = bodies[index].split('\n');
    if (repeatedQuestions.has(lines.at(-1))) lines.pop();
    const text = lines.join('\n').trim();
    const pref = Object.hasOwn(links, item.id) ? links[item.id] || {} : {};
    const urls = [pref.page === false ? '' : item.page, pref.video === true ? item.video : '']
      .filter(url => {
        if (!url || seenLinks.has(url)) return false;
        seenLinks.add(url);
        return true;
      });
    const heading = items.length > 1 && !searchText(plainText(text)).startsWith(searchText(item.title)) ? formatHeading(item.title) : '';
    sections.push([heading, text, ...urls].filter(Boolean).join('\n'));
  }
  const greeting = guest.trim() ? (es ? `Hola, ${guest.trim()}.` : `Hi ${guest.trim()},`) : '';
  const subject = titles.length === 1 ? `${titles[0].split(/[?!¡¿]/).find(Boolean) || titles[0]} | Mindo Bird Watching`
    : es ? 'Información para tu visita a Mindo' : 'Information for your visit to Mindo';
  return { body: items.length ? [greeting, ...sections, ...repeatedQuestions].filter(Boolean).join('\n\n') : '', subject: items.length ? subject : '' };
}
