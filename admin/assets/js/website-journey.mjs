const root = document.getElementById('websiteJourney');
const names = new Map(Object.entries({
  page_view: 'Page view', scroll_depth: 'Scroll milestone',
  booking_click: 'Booking link click', contact_click: 'Contact link click',
  recommendation_map_use: 'Lodging map use', lodging_profile_view: 'Lodging profile view',
  partner_booking_click: 'Lodging booking link click', partner_website_click: 'Lodging website click',
  tour_inquiry_completed: 'Completed tour enquiry', mbw_lodging_partner: 'Lodging partner',
  provider_receipt: 'Provider receipt', confirmed_booking: 'Confirmed booking',
  email_form: 'Email form', email_link: 'Email link', whatsapp: 'WhatsApp',
  google_business_profile: 'Google Business Profile', chatgpt: 'ChatGPT', meta: 'Meta',
  ai_referral: 'AI referral', paid_social: 'Paid social', paid_search: 'Paid search'
}));
const number = new Intl.NumberFormat('en-US');
const percent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 });
const date = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', year: 'numeric' });
let currentRequest;

function node(tag, text, classes) {
  const element = document.createElement(tag);
  if (text != null) element.textContent = text;
  if (classes) element.className = classes;
  return element;
}

function label(value) {
  const key = String(value || 'unknown');
  return names.get(key) || key.replaceAll('_', ' ').replace(/^./, char => char.toUpperCase());
}

function count(rows) {
  return rows.reduce((total, row) => total + Number(row.count || 0), 0);
}

function group(rows, getKey) {
  const counts = new Map();
  for (const row of rows) {
    const key = getKey(row);
    counts.set(key, (counts.get(key) || 0) + Number(row.count || 0));
  }
  return Array.from(counts, ([key, total]) => ({ key, count: total })).sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}

function channel(row) {
  if (row.source === 'mbw_lodging_partner') return 'Lodging partner referrals';
  if (row.source === 'google_business_profile') return 'Google Business Profile';
  if (row.medium === 'ai_referral') return 'AI referrals';
  if (row.medium === 'organic') return 'Organic search';
  if (row.medium === 'paid_social') return 'Paid social';
  if (['paid_search', 'cpc', 'ppc'].includes(row.medium)) return 'Paid search';
  if (['organic_social', 'social'].includes(row.medium)) return 'Organic social';
  if (row.medium === 'email') return 'Email';
  if (row.medium === 'referral') return 'Other referrals';
  return 'Other known sources';
}

function ranked(rows, total) {
  const list = node('ol', null, 'journeyRank');
  for (const row of rows) {
    const item = node('li');
    const line = node('div', null, 'journeyRankLabel');
    const share = total ? row.count / total : 0;
    line.append(node('span', row.key), node('strong', `${number.format(row.count)} · ${percent.format(share)}`));
    const track = node('div', null, 'journeyTrack');
    track.setAttribute('aria-hidden', 'true');
    const bar = node('span');
    bar.style.width = `${Math.min(100, share * 100)}%`;
    track.append(bar);
    item.append(line, track);
    list.append(item);
  }
  return list;
}

function metric(title, value, detail) {
  const item = node('div');
  item.append(node('dt', title), node('dd', value));
  if (detail) item.append(node('small', detail));
  return item;
}

function table(title, columns, rows) {
  const wrapper = node('div', null, 'tableWrap');
  const table = node('table', null, 'table');
  const heading = node('thead');
  const titles = node('tr');
  for (const column of columns) {
    const cell = node('th', column);
    cell.scope = 'col';
    titles.append(cell);
  }
  heading.append(titles);
  const body = node('tbody');
  for (const values of rows) {
    const row = node('tr');
    row.append(...values.map(value => node('td', value)));
    body.append(row);
  }
  if (!rows.length) {
    const empty = node('tr');
    const cell = node('td', 'No records in this period.');
    cell.colSpan = columns.length;
    empty.append(cell);
    body.append(empty);
  }
  table.append(node('caption', title), heading, body);
  wrapper.append(table);
  return wrapper;
}

function activityDetails(data, selectedSource) {
  const sources = node('details', null, 'journeyDetails');
  sources.append(node('summary', 'Sources and contact placement'));
  const sourceTables = node('div', null, 'journeyTables');
  const sourceTable = table('First source', ['Source', 'Medium', 'Sessions'], []);
  const updateSources = () => {
    const touch = selectedSource.value;
    sourceTable.replaceChildren(...table(touch === 'first' ? 'First source' : 'Latest source', ['Source', 'Medium', 'Sessions'],
      data[touch].map(row => [label(row.source), label(row.medium), number.format(row.count)])).childNodes);
  };
  selectedSource.addEventListener('change', updateSources);
  updateSources();
  sourceTables.append(sourceTable);
  sourceTables.append(table('Contact actions by placement', ['Channel', 'Placement', 'Actions'],
    data.contacts.slice().sort((a, b) => Number(b.count) - Number(a.count))
      .map(row => [label(row.channel), label(row.placement), number.format(row.count)])));
  sources.append(sourceTables);

  const activity = node('details', null, 'journeyDetails');
  activity.append(node('summary', 'Page activity and Stripe matches'));
  const activityTables = node('div', null, 'journeyTables');
  activityTables.append(table('Page activity', ['Event', 'Page type', 'Language', 'Detail', 'Count'],
    data.journey.map(row => [label(row.name), label(row.category), row.language.toUpperCase(),
      typeof row.detail === 'number' ? `${row.detail}%` : row.detail ? label(row.detail) : '—', number.format(row.count)])));
  activityTables.append(table('Matched Stripe outcomes by source', ['Outcome', 'Source', 'Count'],
    data.outcomes.map(row => [label(row.name), label(row.source), number.format(row.count)])));
  activity.append(activityTables);
  const lodging = node('details', null, 'journeyDetails');
  lodging.append(node('summary', 'Lodging recommendations'));
  const lodgingTables = node('div', null, 'journeyTables');
  const lodgingEvents = new Set(['recommendation_map_use', 'lodging_profile_view', 'partner_booking_click',
    'partner_website_click', 'tour_inquiry_completed']);
  const lodgingRows = data.journey.filter(row => lodgingEvents.has(row.name));
  lodgingTables.append(
    table('Lodging activity totals', ['Event', 'Count'],
      group(lodgingRows, row => label(row.name)).map(row => [row.key, number.format(row.count)])),
    table('Lodging activity by property', ['Event', 'Lodging', 'Stay option', 'Language', 'Action or placement', 'Count'],
      lodgingRows.map(row => [label(row.name), row.lodging_id || '—', row.lodging_option || '—', row.language.toUpperCase(),
        [row.detail, row.placement].filter(Boolean).map(label).join(' · ') || '—', number.format(row.count)])),
    table('Sessions from tagged lodging partner links', ['Lodging', 'Sessions'],
      (data.lodging_partner_referrals || []).map(row => [row.lodging_id, number.format(row.count)]))
  );
  lodging.append(lodgingTables);
  return [sources, activity, lodging];
}

export function renderJourney(root, data, selection) {
  const content = root.querySelector('[data-journey-rows]');
  const status = root.querySelector('[data-journey-status]');
  const metrics = node('dl', null, 'journeyMetrics');
  const summaries = node('div', null, 'journeyColumns');
  const actionCount = count(data.contacts);
  const clickCount = count(data.journey.filter(row => row.name === 'booking_click'));
  const receipts = count(data.outcomes.filter(row => row.name === 'provider_receipt'));
  const confirmations = count(data.outcomes.filter(row => row.name === 'confirmed_booking'));

  const acquisition = node('section', null, 'journeyCard');
  const header = node('div', null, 'journeyCardHeader');
  const heading = node('h3', 'How visitors found the site');
  const touch = node('select');
  touch.setAttribute('aria-label', 'Website acquisition source model');
  for (const [key, title] of [['first', 'First source'], ['latest', 'Latest source']]) {
    const option = node('option', title);
    option.value = key;
    touch.append(option);
  }
  const chart = node('div');
  header.append(heading, touch);
  acquisition.append(header, chart);
  const updateAcquisition = () => {
    const rows = data[touch.value];
    const total = count(rows);
    const known = rows.filter(row => row.source !== 'unknown');
    const knownCount = count(known);
    const unknown = total - knownCount;
    metrics.replaceChildren(
      metric('Tracked sessions', number.format(total), touch.value === 'first' ? 'First source view' : 'Latest source view'),
      metric('Known source', total ? percent.format(knownCount / total) : '—', total ? `${number.format(unknown)} sessions with unknown source` : 'No sessions in this period'),
      metric('Booking link clicks', number.format(clickCount), 'Tracked website clicks'),
      metric('Contact actions', number.format(actionCount), 'WhatsApp, email link, or form activity')
    );
    chart.replaceChildren(knownCount
      ? ranked(group(known, channel), knownCount)
      : node('p', 'No known acquisition sources in this period.', 'journeyNote'));
    if (knownCount) chart.append(node('p', 'Share of sessions with a known source', 'journeyNote'));
  };
  touch.addEventListener('change', updateAcquisition);
  updateAcquisition();

  const contacts = node('section', null, 'journeyCard');
  contacts.append(node('h3', 'How visitors tried to contact you'));
  contacts.append(actionCount ? ranked(group(data.contacts, row => label(row.channel)), actionCount)
    : node('p', 'No contact actions in this period.', 'journeyNote'));
  contacts.append(node('p', 'The CRM counts incoming inquiries. This panel counts actions on the site.', 'journeyNote'));

  const outcome = node('p', null, 'journeyOutcome');
  outcome.append(node('span', `Matched Stripe receipts ${number.format(receipts)}`),
    node('span', `Website-matched confirmations ${number.format(confirmations)}`));

  summaries.append(acquisition, contacts);
  const since = data.journey_since;
  const coverage = node('p', since ? `Page, scroll, and booking-click data available from ${date.format(new Date(since))}.` : 'Page and booking-click tracking has no recorded events yet.', 'journeyNote');
  content.replaceChildren(metrics, summaries, outcome, coverage, ...activityDetails(data, touch));

  const { start, end } = selection;
  const boundary = day => date.format(new Date(`${day}T12:00:00Z`));
  const period = start && end ? `${boundary(start)} – ${boundary(end)}` : start ? `From ${boundary(start)}` : end ? `Through ${boundary(end)}` : 'All available dates';
  status.textContent = `${period} · All markets · ET`;
}

export async function loadWebsiteJourney(selection) {
  if (!root) return;
  currentRequest?.abort();
  const request = new AbortController();
  currentRequest = request;
  const status = root.querySelector('[data-journey-status]');
  const content = root.querySelector('[data-journey-rows]');
  status.textContent = 'Loading website attribution…';
  content.replaceChildren();
  const params = new URLSearchParams();
  if (selection.start) params.set('start', selection.start);
  if (selection.end) params.set('end', selection.end);
  if (!selection.start && !selection.end) params.set('range', 'all');
  try {
    if (selection.start && selection.end && selection.start > selection.end) throw new Error('Choose an end date on or after the start date.');
    const response = await fetch(`/api/attribution/journey?${params}`, { cache: 'no-store', signal: request.signal });
    if (!response.ok) throw new Error(`Website attribution unavailable (HTTP ${response.status}).`);
    const data = await response.json();
    if (request.signal.aborted) return;
    renderJourney(root, data, selection);
    window.dispatchEvent(new CustomEvent('mbw:website-journey', {
      detail: {
        confirmedInquiries: data.confirmed_inquiries || [],
        stripeInvoiceLinks: data.stripe_invoice_links || [],
        available: true,
        sources: { known: count(data.first.filter(row => row.source !== 'unknown')), total: count(data.first) }
      }
    }));
  } catch (error) {
    if (request.signal.aborted) return;
    status.textContent = error.message;
    window.dispatchEvent(new CustomEvent('mbw:website-journey', {
      detail: { confirmedInquiries: [], available: false }
    }));
  }
}

document.addEventListener('mbw:marketing-period', event => loadWebsiteJourney(event.detail));
