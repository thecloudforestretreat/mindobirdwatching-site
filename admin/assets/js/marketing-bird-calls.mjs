const REPORT_URL = 'https://n8n.mindobirdwatching.com/webhook/mbw-ga4-acquisition';
const NAMES_URL = '/assets/data/bird-call-names.json?v=1';
const TOP_BIRDS = 10;
const integer = new Intl.NumberFormat('en-US');

function recordingKey(url) {
  const source = String(url || '');
  const xc = /^https:\/\/xeno-canto\.org\/(\d{1,10})$/i.exec(source);
  if (xc) return 'XC' + xc[1];
  const ebird = /^https:\/\/media\.ebird\.org\/catalog\?taxonCode=([a-z0-9]{1,20})&mediaType=audio$/i.exec(source);
  return ebird?.[1] || '';
}

function count(value) {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error('Invalid count');
  return value;
}

export function summarizeBirdCalls(payload, names, selection) {
  const totals = payload?.reports?.bird_call_totals;
  const recordings = payload?.reports?.bird_calls;
  if (payload?.ok !== true || payload.start !== selection.start || payload.end !== selection.end ||
      !Array.isArray(totals?.rows) || totals.rows.length > 1 || totals.truncated ||
      !Array.isArray(recordings?.rows) || recordings.truncated) throw new Error('Incomplete GA4 report');

  const total = totals.rows.length ? count(totals.rows[0].eventCount) : 0;
  const groups = new Map();
  let en = 0, es = 0, counted = 0, unassigned = 0;
  for (const row of recordings.rows) {
    const requests = count(row.eventCount);
    counted += requests;
    if (row.pageLanguage === 'en') en += requests;
    if (row.pageLanguage === 'es') es += requests;
    const key = recordingKey(row.linkUrl);
    if (!key || !['en', 'es'].includes(row.pageLanguage)) {
      unassigned += requests;
      continue;
    }
    const [code, english, spanish] = Object.hasOwn(names, key)
      ? names[key]
      : [key, 'Recording ' + key, 'Grabación ' + key];
    const bird = groups.get(code) || { english, spanish, en: 0, es: 0 };
    bird[row.pageLanguage] += requests;
    groups.set(code, bird);
  }
  if (counted > total) throw new Error('GA4 counts do not reconcile');
  const limited = [totals, recordings].some(({ metadata }) =>
    metadata?.subjectToThresholding || metadata?.dataLossFromOtherRow || metadata?.samplingMetadatas?.length);
  return {
    total, en, es, unassigned: unassigned + total - counted, limited,
    birds: Array.from(groups.values())
  };
}

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function render(report, language, results, status) {
  const total = language === 'all' ? report.total : report[language];
  const top = report.birds.map(bird => ({
    ...bird, requests: language === 'all' ? bird.en + bird.es : bird[language]
  })).filter(bird => bird.requests > 0)
    .sort((a, b) => b.requests - a.requests || a.english.localeCompare(b.english))
    .slice(0, TOP_BIRDS);

  results.replaceChildren();
  if (!total) {
    status.textContent = report.limited
      ? 'GA4 withheld or grouped some data for this selection.'
      : 'No bird call requests are reported for this selection.';
    return;
  }

  const metrics = node('dl', undefined, 'birdCallTotals');
  for (const [label, value] of [['Requests in view', total], ['English pages', report.en], ['Spanish pages', report.es]]) {
    const item = node('div');
    item.append(node('dt', label), node('dd', integer.format(value)));
    metrics.append(item);
  }
  results.append(metrics);

  status.textContent = top.length ? '' : 'GA4 has requests for this selection, but none can be assigned to a bird and page language.';
  if (top.length) {
    const list = node('ol', undefined, 'birdCallRanking');
    list.setAttribute('aria-label', 'Top ' + top.length + ' birds by requests');
    for (const bird of top) {
      const row = node('li');
      const name = node('div', undefined, 'birdCallName');
      const spanish = node('span', bird.spanish);
      spanish.lang = 'es';
      name.append(node('strong', bird.english), spanish);

      const activity = node('div', undefined, 'birdCallActivity');
      const bar = node('div', undefined, 'birdCallBar');
      bar.setAttribute('aria-hidden', 'true');
      const englishBar = node('span', undefined, 'birdCallBarEnglish');
      const spanishBar = node('span', undefined, 'birdCallBarSpanish');
      englishBar.style.width = (language === 'es' ? 0 : bird.en / top[0].requests * 100) + '%';
      spanishBar.style.width = (language === 'en' ? 0 : bird.es / top[0].requests * 100) + '%';
      bar.append(englishBar, spanishBar);
      const breakdown = language === 'all'
        ? 'EN ' + integer.format(bird.en) + ' · ES ' + integer.format(bird.es)
        : (language === 'en' ? 'English pages' : 'Spanish pages');
      activity.append(bar, node('small', breakdown));
      row.append(name, activity, node('strong', integer.format(bird.requests), 'birdCallCount'));
      list.append(row);
    }
    results.append(list);
  }
  if (report.unassigned) {
    const noun = report.unassigned === 1 ? ' request' : ' requests';
    results.append(node('p', integer.format(report.unassigned) + noun + ' across all pages could not be assigned to a recording and page language.', 'reportNote'));
  }
  if (report.limited) {
    results.append(node('p', 'GA4 reports sampling, grouped data, or privacy thresholding for this period.', 'reportNote'));
  }
}

function init() {
  const panel = document.getElementById('birdCallInterest');
  if (!panel) return;
  const start = document.getElementById('startInput');
  const end = document.getElementById('endInput');
  const locale = panel.querySelector('[data-bird-call-language]');
  const period = panel.querySelector('[data-bird-call-period]');
  const status = panel.querySelector('[data-bird-call-status]');
  const results = panel.querySelector('[data-bird-call-results]');
  let selectionKey = '', report = null, pending = null, catalog = null;

  const refresh = async (force = false) => {
    if (!panel.open) return;
    const selection = { start: start.value, end: end.value };
    const key = selection.start + '|' + selection.end;
    if (!force && selectionKey === key) return;

    pending?.abort();
    selectionKey = key;
    report = null;
    results.replaceChildren();
    period.textContent = selection.start && selection.end
      ? selection.start + ' through ' + selection.end + ' · All markets'
      : 'Uses the dashboard dates across all markets.';
    if (!selection.start || !selection.end || selection.start > selection.end) {
      status.textContent = 'Select a valid start and end date.';
      return;
    }

    const controller = new AbortController();
    pending = controller;
    const timeout = setTimeout(() => controller.abort(), 40000);
    status.textContent = 'Loading GA4 requests…';
    try {
      catalog ||= fetch(NAMES_URL).then(response => {
        if (!response.ok) throw new Error('Bird names unavailable');
        return response.json();
      }).catch(error => { catalog = null; throw error; });
      const query = new URLSearchParams({ ...selection, view: 'bird_calls' });
      const [response, names] = await Promise.all([
        fetch(REPORT_URL + '?' + query, { cache: 'no-store', signal: controller.signal }),
        catalog
      ]);
      if (!response.ok) throw new Error('GA4 request failed');
      const data = await response.json();
      if (pending !== controller) return;
      report = summarizeBirdCalls(data, names, selection);
      render(report, locale.value, results, status);
    } catch {
      if (pending !== controller) return;
      selectionKey = '';
      status.textContent = 'Bird call requests are unavailable. Use Refresh live data to try again.';
    } finally {
      clearTimeout(timeout);
    }
  };

  panel.addEventListener('toggle', () => refresh());
  locale.addEventListener('change', () => { if (report) render(report, locale.value, results, status); });
  document.addEventListener('mbw:marketing-period', () => refresh());
  document.getElementById('refreshBtn')?.addEventListener('click', () => refresh(true));
  refresh();
}

if (typeof document !== 'undefined') init();
