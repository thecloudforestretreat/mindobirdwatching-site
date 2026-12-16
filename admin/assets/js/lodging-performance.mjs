import { lodgingBrands, lodgingPartners, lodgingProof, partnerPerformanceCsv, performanceColumns } from './lodging-performance-model.mjs';
import { mountMonthlyLodging } from './lodging-monthly.mjs';
import { brandOptions, fetchStayHistory, mountStayHistory, stayFormData, stayPartners } from './lodging-stay-history.mjs';

const endpoint = '/api/admin/lodging-performance';
const stayEndpoint = '/api/admin/lodging-stays';
const dateLabel = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const numberLabel = new Intl.NumberFormat('en-US');

async function fetchReport(query = '', init = {}) {
  const response = await fetch(endpoint + query, { cache: 'no-store', ...init });
  if (!response.ok) throw new Error('Lodging report unavailable');
  const result = await response.json();
  if (!result.ok) throw new Error('Lodging report unavailable');
  return result;
}

function element(tag, content) {
  const node = document.createElement(tag);
  node.textContent = content;
  return node;
}

function countLabel(value) {
  return value == null ? '—' : numberLabel.format(value);
}

function download(csv, filename) {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function mountLodgingPerformance({ onPreferred, showToast }) {
  const panel = document.getElementById('lodgingPerformance');
  const periodText = document.getElementById('lodgingPerformancePeriod');
  const totals = document.getElementById('lodgingPerformanceTotals');
  const status = document.getElementById('lodgingPerformanceStatus');
  const refreshButton = document.getElementById('lodgingPerformanceRefresh');
  const sort = document.getElementById('lodgingPerformanceSort');
  const tableBody = document.getElementById('lodgingPerformanceRows');
  const exportForm = document.getElementById('lodgingPerformanceExport');
  const exportPartner = document.getElementById('lodgingPerformanceExportPartner');
  const exportMonth = document.getElementById('lodgingPerformanceExportMonth');
  const exportStatus = document.getElementById('lodgingPerformanceExportStatus');
  const exportButton = exportForm.querySelector('button');
  const stayForm = document.getElementById('confirmedStayForm');
  const stayBrand = document.getElementById('confirmedStayBrand');
  const stayPartner = document.getElementById('confirmedStayPartner');
  const stayCheckIn = stayForm.elements.namedItem('checkIn');
  const stayEvidence = stayForm.elements.namedItem('evidence');
  const stayDate = document.getElementById('confirmedStayDate');
  const stayStatus = document.getElementById('confirmedStayStatus');
  const stayButton = stayForm.querySelector('button');
  const pending = new Set();
  let report;
  let refreshing = false;
  let savingStay = false;
  let exporting = false;
  let refreshRequested = false;
  let loadingStayPartners = false;
  let partnerRequest = 0;

  const now = new Date();
  const easternMonth = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const year = easternMonth.find(part => part.type === 'year').value;
  const month = easternMonth.find(part => part.type === 'month').value;
  const day = easternMonth.find(part => part.type === 'day').value;
  stayDate.max = stayDate.value = year + '-' + month + '-' + day;
  exportMonth.max = year + '-' + month;
  exportMonth.value = new Date(Date.UTC(Number(year), Number(month) - 2, 1)).toISOString().slice(0, 7);
  const partners = [...lodgingPartners].sort((a, b) => a.name.localeCompare(b.name));
  for (const partner of partners) exportPartner.add(new Option(partner.name, partner.id));
  brandOptions(stayBrand);
  stayPartners(stayPartner, partners);
  stayEvidence.add(new Option('Choose a source', ''));
  for (const proof of lodgingProof) stayEvidence.add(new Option(proof, proof));

  const monthly = mountMonthlyLodging({ maxMonth: exportMonth.max, defaultMonth: exportMonth.value, download });
  const history = mountStayHistory({ partners, today: stayDate.max, onChange: () => {
    monthly.refresh();
    refresh();
  } });

  function render() {
    const rows = report?.rows || [];
    totals.replaceChildren(...performanceColumns.map(([key, label]) => {
      const card = document.createElement('div');
      const values = rows.map(row => row[key]).filter(Number.isFinite);
      card.append(element('span', label), element('strong', countLabel(values.length ? values.reduce((sum, value) => sum + value, 0) : null)));
      return card;
    }));
    const key = sort.value;
    const sorted = [...rows].sort((a, b) => (
      key === 'name' ? 0 : (b[key] ?? -1) - (a[key] ?? -1)
    ) || a.name.localeCompare(b.name));
    tableBody.replaceChildren(...sorted.map(row => {
      const tr = document.createElement('tr');
      tr.setAttribute('role', 'row');
      const name = element('th', row.name);
      name.scope = 'row';
      name.setAttribute('role', 'rowheader');
      tr.append(name, ...performanceColumns.map(([column, label]) => {
        const cell = document.createElement('td');
        cell.setAttribute('role', 'cell');
        const smallLabel = element('span', label);
        smallLabel.className = 'lodgingPerformanceMobileLabel';
        smallLabel.setAttribute('aria-hidden', 'true');
        cell.append(smallLabel, element('span', countLabel(row[column])));
        return cell;
      }));
      const cell = document.createElement('td');
      cell.setAttribute('role', 'cell');
      cell.className = 'lodgingPerformancePreferredCell';
      if (typeof row.preferred === 'boolean') {
        const button = element('button', row.preferred ? '★ Preferred' : '☆ Prefer');
        button.className = 'lodgingPerformancePreference';
        button.type = 'button';
        button.dataset.lodgingPreferred = row.id;
        button.setAttribute('aria-label', 'Preferred status for ' + row.name);
        button.setAttribute('aria-pressed', String(row.preferred));
        button.disabled = refreshing || savingStay || pending.has(row.id);
        cell.append(button);
      } else {
        cell.textContent = '—';
      }
      tr.append(cell);
      return tr;
    }));
  }

  function refreshUI() {
    onPreferred(report?.preferred || {}, pending, refreshing || savingStay);
    refreshButton.disabled = refreshing || savingStay || pending.size > 0;
    stayBrand.disabled = savingStay;
    stayButton.disabled = refreshing || savingStay || exporting || loadingStayPartners || stayPartner.disabled || pending.size > 0;
    exportButton.disabled = savingStay || exporting;
    render();
  }

  async function refresh() {
    if (refreshing || pending.size) {
      refreshRequested = true;
      return;
    }
    refreshRequested = false;
    refreshing = true;
    refreshButton.disabled = true;
    status.textContent = 'Refreshing lodging activity and partner sheet…';
    refreshUI();
    try {
      report = await fetchReport();
      const format = day => dateLabel.format(new Date(day + 'T00:00:00Z'));
      periodText.textContent = 'Last 30 days · ' + format(report.period.start) + ' to ' + format(report.period.end);
      const messages = [];
      if (!report.websiteAvailable) messages.push('Website activity is temporarily unavailable.');
      if (!report.sheetAvailable) messages.push('Confirmed stays and Preferred are temporarily unavailable.');
      status.textContent = messages.join(' ');
    } catch {
      report = undefined;
      status.textContent = 'Lodging performance could not load. Use Refresh to try again.';
    } finally {
      refreshing = false;
      refreshButton.disabled = false;
      refreshUI();
      if (refreshRequested) refresh();
    }
  }

  async function toggle(id) {
    const active = report?.preferred?.[id];
    if (typeof active !== 'boolean' || refreshing || savingStay || pending.has(id)) return;
    const row = report.rows.find(item => item.id === id);
    pending.add(id);
    refreshButton.disabled = true;
    refreshUI();
    try {
      const saved = await fetchReport('', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ partnerId: id, preferred: !active }),
      });
      if (saved.partnerId !== id || saved.preferred !== !active) throw new Error('Preferred update was not confirmed');
      report.preferred[id] = saved.preferred;
      if (row) row.preferred = saved.preferred;
      showToast(saved.preferred ? 'Preferred saved to the partner sheet' : 'Preferred removed in the partner sheet');
    } catch {
      delete report.preferred[id];
      if (row) row.preferred = null;
      status.textContent = 'The partner sheet could not confirm a Preferred update. Refresh to check the saved value.';
      showToast('Preferred update could not be confirmed');
    } finally {
      pending.delete(id);
      refreshButton.disabled = pending.size > 0;
      refreshUI();
      if (refreshRequested && !pending.size) refresh();
    }
  }

  tableBody.addEventListener('click', event => {
    const button = event.target.closest('[data-lodging-preferred]');
    if (!button) return;
    const id = button.dataset.lodgingPreferred;
    toggle(id).then(() => [...tableBody.querySelectorAll('[data-lodging-preferred]')]
      .find(item => item.dataset.lodgingPreferred === id)?.focus());
  });
  refreshButton.addEventListener('click', refresh);
  sort.addEventListener('change', render);

  stayBrand.addEventListener('change', async () => {
    const token = ++partnerRequest;
    const master = stayBrand.value === 'MT';
    for (const field of [stayCheckIn, stayEvidence]) {
      field.disabled = !master;
      field.closest('label').hidden = !master;
    }
    loadingStayPartners = master;
    stayPartner.disabled = master;
    stayPartners(stayPartner, master ? [] : partners);
    stayStatus.textContent = master ? 'Loading Mindo Tours properties…' : '';
    refreshUI();
    if (!master) return;
    try {
      const result = await fetchStayHistory('MT');
      if (token !== partnerRequest) return;
      stayPartners(stayPartner, result.partners);
      stayPartner.disabled = false;
      stayStatus.textContent = '';
    } catch {
      if (token === partnerRequest) stayStatus.textContent = 'Mindo Tours properties could not load. Switch brands and try again.';
    } finally {
      if (token === partnerRequest) {
        loadingStayPartners = false;
        refreshUI();
      }
    }
  });

  stayForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (stayButton.disabled || !stayForm.reportValidity()) return;
    const body = stayFormData(stayForm);
    savingStay = true;
    stayStatus.textContent = 'Checking the partner sheet…';
    refreshUI();
    try {
      const response = await fetch(stayEndpoint, {
        method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.ok || result.date !== body.date || result.brand !== body.brand) {
        stayStatus.textContent = result?.error || 'The partner sheet did not confirm the save.';
        return;
      }
      stayForm.elements.namedItem('reference').value = '';
      stayForm.elements.namedItem('guests').value = '';
      stayEvidence.value = '';
      const monthName = new Intl.DateTimeFormat('en-US', {
        month: 'long', year: 'numeric', timeZone: 'UTC',
      }).format(new Date(result.date + 'T00:00:00Z'));
      stayStatus.textContent = result.existing
        ? 'This stay is already in the ' + lodgingBrands.get(body.brand) + ' report for ' + monthName + '.'
        : 'Confirmed stay saved for ' + lodgingBrands.get(body.brand) + ' · ' + monthName + '.';
      history.refresh();
      monthly.refresh();
      await refresh();
    } catch {
      stayStatus.textContent = 'Could not confirm the save. Try the same reference again in one minute.';
    } finally {
      savingStay = false;
      refreshUI();
    }
  });

  exportForm.addEventListener('submit', async event => {
    event.preventDefault();
    const selectedMonth = exportMonth.value;
    const id = exportPartner.value;
    if (exportButton.disabled || !exportForm.reportValidity()) return;
    exporting = true;
    refreshUI();
    exportStatus.textContent = 'Preparing report…';
    try {
      const monthly = await fetchReport('?month=' + encodeURIComponent(selectedMonth));
      const row = monthly.rows.find(item => item.id === id);
      if (!row || performanceColumns.every(([key]) => row[key] == null)) throw new Error('No metrics available');
      download(partnerPerformanceCsv(monthly.period, row), id + '-performance-' + selectedMonth + '.csv');
      exportStatus.textContent = 'Report downloaded.';
    } catch {
      exportStatus.textContent = 'This report could not be downloaded. Try again.';
    } finally {
      exporting = false;
      refreshUI();
    }
  });

  return { refresh, toggle, setVisible: visible => { panel.hidden = !visible; } };
}
