import { lodgingBrands, monthlyBookingsCsv } from './lodging-performance-model.mjs';

export function mountMonthlyLodging({ maxMonth, defaultMonth, download }) {
  const details = document.getElementById('lodgingMonthlyReport');
  const form = document.getElementById('lodgingMonthlyForm');
  const brand = form.elements.namedItem('brand');
  const month = form.elements.namedItem('month');
  const table = document.getElementById('lodgingMonthlyTable');
  const status = document.getElementById('lodgingMonthlyStatus');
  const exportButton = document.getElementById('lodgingMonthlyDownload');
  let pending;
  let report;

  for (const [code, name] of lodgingBrands) brand.add(new Option(name, code));
  month.max = maxMonth;
  month.value = defaultMonth;

  function render() {
    table.hidden = !report?.rows.length;
    exportButton.disabled = !report;
    table.querySelector('tbody').replaceChildren(...(report?.rows || []).map(row => {
      const tr = document.createElement('tr');
      const name = document.createElement('th');
      name.scope = 'row';
      name.textContent = row.name;
      const count = document.createElement('td');
      count.textContent = row.confirmedStays.toLocaleString('en-US');
      tr.append(name, count);
      return tr;
    }));
  }

  async function load() {
    pending?.abort();
    pending = null;
    report = undefined;
    render();
    if (!form.checkValidity()) {
      status.textContent = 'Choose a brand and a valid month.';
      return;
    }
    const request = new AbortController();
    pending = request;
    const query = new URLSearchParams({ brand: brand.value, month: month.value });
    status.textContent = 'Loading confirmed stays…';
    try {
      const response = await fetch('/api/admin/lodging-monthly?' + query, { cache: 'no-store', signal: request.signal });
      const data = await response.json();
      if (!response.ok || !data.ok || data.brand !== query.get('brand') || data.period?.month !== query.get('month')) {
        throw new Error('Invalid month or report');
      }
      if (pending !== request) return;
      report = data;
      status.textContent = data.total === 0 ? 'No confirmed stays for this brand and month.'
        : `${data.total.toLocaleString('en-US')} confirmed ${data.total === 1 ? 'stay' : 'stays'}.`;
    } catch {
      if (pending !== request) return;
      status.textContent = 'The booking report could not load. Use View report to retry.';
    } finally {
      if (pending === request) {
        pending = null;
        render();
      }
    }
  }

  details.addEventListener('toggle', () => {
    if (details.open) load();
  });
  form.addEventListener('change', load);
  form.addEventListener('submit', event => {
    event.preventDefault();
    load();
  });
  exportButton.addEventListener('click', () => {
    if (report) download(monthlyBookingsCsv(report), report.brand.toLowerCase() + '-lodging-' + report.period.month + '.csv');
  });
  return { refresh: () => { if (details.open) load(); } };
}
