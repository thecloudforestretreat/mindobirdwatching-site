const DAY = 86400000;
const MATCH_TRACKING_START = '2026-12-03';
const count = new Intl.NumberFormat('en-US');
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const percent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 0 });
const labels = {
  inquiries: { id: 'periodInquiries', label: 'CRM inquiries' },
  bookings: { id: 'periodBookings', label: 'Booked or completed' },
  matched: { id: 'periodMatched', label: 'Website-matched bookings' },
  spend: { id: 'periodSpend', label: 'Current campaign spend' }
};
const measure = document.getElementById('trendMeasure');
const chart = document.getElementById('performanceTrend');
let report;

function node(tag, text, style) {
  const element = document.createElement(tag);
  if (text != null) element.textContent = text;
  if (style) element.className = style;
  return element;
}

function offset(day, days) {
  return new Date(Date.parse(day) + days * DAY).toISOString().slice(0, 10);
}

function daysBetween(from, to) {
  return (Date.parse(to) - Date.parse(from)) / DAY + 1;
}

function shortDate(day) {
  return new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

function dateLabel(start, end) {
  return start === end ? shortDate(start) : `${shortDate(start)} – ${shortDate(end)}`;
}

function previousPeriod({ start, end }) {
  if (!start || !end || start > end) return null;
  const duration = daysBetween(start, end);
  return { start: offset(start, -duration), end: offset(start, -1) };
}

function metricRows(key, data) {
  if (key === 'spend') return data.spend;
  const rows = key === 'bookings' ? data.leads.filter(row => row.booked)
    : key === 'matched' ? data.leads.filter(row => row.matched) : data.leads;
  return rows.map(row => ({ day: row.day, value: 1 }));
}

function total(rows, start, end) {
  return rows.reduce((sum, row) => sum + ((!start || row.day >= start) && (!end || row.day <= end) ? row.value : 0), 0);
}

function availableSince(key, data) {
  if (!data.ready) return '';
  if (key === 'spend') return data.campaignSince;
  if (key === 'matched' && !data.matchReady) return '';
  return data.crmSince;
}

function hasComparison(key, since, prior) {
  return Boolean(prior && since && prior.start >= since && (key !== 'matched' || prior.start >= MATCH_TRACKING_START));
}

function format(key, value) {
  return (key === 'spend' ? currency : count).format(value);
}

function updateMetrics(data) {
  const prior = previousPeriod(data);
  for (const [key, config] of Object.entries(labels)) {
    const metric = document.getElementById(config.id);
    const existing = metric.parentElement.querySelector('.metricDelta');
    existing?.remove();
    const since = availableSince(key, data);
    const visible = data.ready && (key === 'matched' ? data.matchReady : key === 'spend' ? Boolean(data.campaignSince) : true);
    const rows = metricRows(key, data);
    const now = total(rows, data.start, data.end);
    const valid = !data.start || !data.end || data.start <= data.end;
    metric.textContent = visible && valid ? format(key, now) : '—';
    if (!visible || !valid) continue;
    const note = node('small', 'Choose a date range to compare', 'metricDelta');
    if (prior) note.textContent = 'Earlier comparison unavailable';
    if (hasComparison(key, since, prior)) {
      const before = total(rows, prior.start, prior.end);
      const delta = now - before;
      const size = key === 'spend' ? currency.format(Math.abs(delta)) : count.format(Math.abs(delta));
      const label = delta === 0 ? 'No change' : `${delta > 0 ? '+' : '−'}${size}`;
      note.textContent = `${label} vs prior period · ${format(key, before)} prior`;
      if (delta && key !== 'spend') note.dataset.direction = delta > 0 ? 'up' : 'down';
    }
    metric.parentElement.append(note);
  }
}

function addOpportunity(root, label, numerator, denominator, action, href) {
  const item = node('section', null, 'opportunity');
  const title = node('div', null, 'opportunityTitle');
  title.append(node('span', label), node('strong', denominator ? percent.format(numerator / denominator) : '—'));
  item.append(title);
  if (denominator) {
    const coverage = node('meter');
    coverage.min = 0;
    coverage.max = denominator;
    coverage.value = numerator;
    coverage.setAttribute('aria-label', label);
    item.append(coverage);
  }
  item.append(node('p', action));
  if (href) {
    const link = node('a', href === '#websiteJourney' ? 'Review website sources' : 'Review CRM inquiries');
    link.href = href;
    link.addEventListener('click', () => {
      const panel = document.querySelector(href);
      if (panel) panel.open = true;
    });
    item.append(link);
  }
  root.append(item);
}

function updateOpportunities(data) {
  const root = document.getElementById('performanceOpportunities');
  root.replaceChildren();
  const inRange = (row, start, end) => (!start || row.day >= start) && (!end || row.day <= end);
  const cohort = data.leads.filter(row => inRange(row, data.start, data.end));
  const booked = cohort.filter(row => row.booked);
  const prior = previousPeriod(data);
  const priorCohort = prior && data.crmSince && prior.start >= data.crmSince
    ? data.leads.filter(row => inRange(row, prior.start, prior.end)) : [];
  const priorRate = priorCohort.length ? percent.format(priorCohort.filter(row => row.booked).length / priorCohort.length) : null;
  addOpportunity(root, 'Inquiry-to-booking rate', booked.length, cohort.length,
    cohort.length
      ? `${booked.length} of ${cohort.length} inquiries are booked or completed.${priorRate ? ` Prior period: ${priorRate}.` : ''} Recent inquiries may still convert.`
      : data.ready ? 'No CRM inquiries in this selection.' : 'CRM data is loading or unavailable.', '#crmPipeline');
  const known = cohort.filter(row => row.sourceKnown).length;
  const reported = cohort.filter(row => row.guestReported && !row.sourceKnown).length;
  addOpportunity(root, 'CRM marketing source coverage', known, cohort.length,
    data.ready ? `${cohort.length - known} of ${cohort.length} received inquiries have no captured source (${cohort.length ? Math.round((cohort.length-known)/cohort.length*100) : 0}%). ${reported} have a separate guest-reported answer. WhatsApp clicks are contact attempts, not received inquiries.` : 'CRM source coverage is unavailable.', '#crmPipeline');
  const sources = data.sources;
  addOpportunity(root, 'Website source coverage', sources?.known, sources?.total,
    sources?.total
      ? `${count.format(sources.total - sources.known)} sessions across all markets had an unknown first source. Add approved UTMs to campaign and partner links you control.`
      : 'Source coverage is unavailable for this selection.',
    '#websiteJourney');
  const matches = booked.filter(row => row.matched).length;
  const gap = data.matchReady && booked.length
    ? `${matches} of ${booked.length} booked CRM inquiries have an exact website match.`
    : data.matchReady ? 'No booked CRM inquiries in this period.' : 'Booking match data is unavailable.';
  const linked = booked.filter(row => row.stripeInvoiceLinked);
  const withoutConsent = linked.filter(row => !row.consentAccepted).length;
  const detail = linked.length
    ? ` ${linked.length} have an exact Stripe invoice link. ${withoutConsent} of those lack recorded analytics consent.`
    : '';
  addOpportunity(root, 'Exact booking match coverage', matches, data.matchReady ? booked.length : 0,
    data.matchReady ? gap + detail : gap);
}

function valuesTable(key, bins, comparison) {
  const details = node('details', null, 'progressTable');
  details.append(node('summary', 'Exact trend values'));
  const width = node('div', null, 'tableWrap');
  const table = node('table', null, 'table');
  const header = node('thead');
  const headerRow = node('tr');
  const titles = comparison ? ['Selected dates', 'Selected value', 'Prior dates', 'Prior value'] : ['Dates', 'Value'];
  for (const title of titles) {
    const cell = node('th', title);
    cell.scope = 'col';
    headerRow.append(cell);
  }
  header.append(headerRow);
  const body = node('tbody');
  for (const bin of bins) {
    const row = node('tr');
    row.append(node('th', dateLabel(bin.start, bin.end)), node('td', format(key, bin.now)));
    row.firstChild.scope = 'row';
    if (comparison) row.append(node('td', dateLabel(bin.priorStart, bin.priorEnd)), node('td', format(key, bin.before)));
    body.append(row);
  }
  table.append(header, body);
  width.append(table);
  details.append(width);
  return details;
}

function updateTrend(data) {
  const key = measure.value;
  const since = availableSince(key, data);
  const end = data.end || data.today;
  const requestedStart = data.start || offset(end, -55);
  const start = requestedStart < since ? since : requestedStart;
  if (!since || start > end) {
    chart.replaceChildren(node('p', data.ready ? 'No recorded coverage for this metric in the selected dates.' : 'Loading performance data…', 'trendContext'));
    return;
  }

  const prior = previousPeriod(data);
  const comparison = hasComparison(key, since, prior);
  const duration = daysBetween(start, end);
  const binSize = Math.ceil(duration / 8);
  const rows = metricRows(key, data);
  const bins = [];
  for (let index = 0; index < duration; index += binSize) {
    const first = offset(start, index);
    const last = offset(start, Math.min(index + binSize, duration) - 1);
    const priorStart = comparison ? offset(prior.start, index) : '';
    const priorEnd = comparison ? offset(prior.start, Math.min(index + binSize, duration) - 1) : '';
    bins.push({
      start: first, end: last, now: total(rows, first, last), priorStart, priorEnd,
      before: comparison ? total(rows, priorStart, priorEnd) : 0
    });
  }

  const max = Math.max(2, Math.ceil(Math.max(...bins.flatMap(bin => [bin.now, bin.before])) / 2) * 2);
  const keyLine = node('p', null, 'trendCompare');
  keyLine.append(node('span', dateLabel(start, end), 'trendKey'));
  if (comparison) keyLine.append(node('span', `Prior ${dateLabel(prior.start, prior.end)}`, 'trendKey trendKey--prior'));
  else if (!data.start) keyLine.append(node('span', 'Most recent 8 weeks'));
  else if (prior) keyLine.append(node('span', 'Earlier comparison unavailable'));

  const plot = node('div', null, 'progressPlot');
  plot.setAttribute('role', 'img');
  plot.setAttribute('aria-label', `${labels[key].label} over ${dateLabel(start, end)}${comparison ? ' compared with the preceding period' : ''}`);
  const axis = node('div', null, 'progressAxis');
  const axisValue = value => key === 'spend' ? `$${count.format(value)}` : count.format(value);
  for (const value of [max, max / 2, 0]) axis.append(node('span', axisValue(value)));
  const binsView = node('div', null, 'progressBins');
  binsView.style.setProperty('--bins', bins.length);
  bins.forEach((bin, index) => {
    const cell = node('div', null, 'progressBin');
    const pair = node('div', null, 'progressBars');
    for (const [value, earlier] of [[bin.now, false], [bin.before, true]]) {
      if (earlier && !comparison) continue;
      const bar = node('span', null, earlier ? 'progressBar progressBar--prior' : 'progressBar');
      bar.style.setProperty('--height', percent.format(value / max));
      pair.append(bar);
    }
    pair.title = `${dateLabel(bin.start, bin.end)}: ${format(key, bin.now)}${comparison ? ` · Prior: ${format(key, bin.before)}` : ''}`;
    const show = index === 0 || index === bins.length - 1 || index % 2 === 0;
    const tick = node('span', show ? shortDate(bin.start) : '', 'progressTick');
    if (index !== 0 && index !== bins.length - 1) tick.dataset.minor = 'true';
    cell.append(pair, tick);
    binsView.append(cell);
  });
  plot.append(axis, binsView);

  const context = node('p', [
    key === 'spend' ? 'Meta campaign spend' : 'Grouped by inquiry date',
    binSize === 1 ? 'Daily' : `${binSize}-day groups`,
    end === data.today ? 'Includes today so far' : ''
  ].filter(Boolean).join(' · '), 'trendContext');
  chart.replaceChildren(keyLine, plot, context, valuesTable(key, bins, comparison));
}

measure.addEventListener('change', () => {
  if (report) updateTrend(report);
});

document.addEventListener('mbw:marketing-progress', event => {
  report = event.detail;
  updateMetrics(report);
  updateTrend(report);
  updateOpportunities(report);
});

const dashboard = chart.closest('main');
let scrollCheck;
function updateScrollableTables() {
  cancelAnimationFrame(scrollCheck);
  scrollCheck = requestAnimationFrame(() => {
    dashboard.querySelectorAll('.tableWrap').forEach(wrapper => {
      const wide = wrapper.clientWidth > 0 && wrapper.scrollWidth > wrapper.clientWidth + 1;
      wrapper.toggleAttribute('data-scrollable', wide);
      if (wide) {
        const title = wrapper.querySelector('caption')?.textContent ||
          wrapper.closest('article, section')?.querySelector('h2, h3')?.textContent || 'Report table';
        wrapper.setAttribute('role', 'region');
        wrapper.setAttribute('aria-label', title.trim());
        wrapper.tabIndex = 0;
      } else {
        wrapper.removeAttribute('role');
        wrapper.removeAttribute('aria-label');
        wrapper.removeAttribute('tabindex');
      }
    });
  });
}
new MutationObserver(updateScrollableTables).observe(dashboard, { subtree: true, childList: true });
dashboard.addEventListener('toggle', updateScrollableTables, true);
window.addEventListener('resize', updateScrollableTables);
