import { lodgingBrands } from './lodging-performance-model.mjs';

const endpoint = '/api/admin/lodging-stays';
const pageSize = 25;
const dateFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

export function stayFormData(form) {
  const fields = new FormData(form);
  return {
    partnerId: fields.get('partnerId'), date: fields.get('date'), reference: fields.get('reference'),
    guests: fields.get('guests') ? Number(fields.get('guests')) : null,
    ...(fields.has('brand') ? { brand: fields.get('brand') } : {}),
    ...(fields.has('checkIn') ? { checkIn: fields.get('checkIn') } : {}),
    ...(fields.has('evidence') ? { evidence: fields.get('evidence') } : {}),
  };
}

function text(tag, value, className) {
  const node = document.createElement(tag);
  node.textContent = value;
  if (className) node.className = className;
  return node;
}

export function brandOptions(select) {
  for (const [code, label] of lodgingBrands) select.add(new Option(label, code));
}

export function stayPartners(select, partners, placeholder = 'Choose a property') {
  select.replaceChildren(new Option(placeholder, ''), ...[...partners]
    .sort((a, b) => a.name.localeCompare(b.name)).map(({ id, name }) => new Option(name, id)));
}

export async function fetchStayHistory(brand, filters = {}) {
  const query = new URLSearchParams({ brand, ...filters });
  const response = await fetch(endpoint + '?' + query, { cache: 'no-store' });
  const data = await response.json();
  if (!response.ok || !data.ok || data.brand !== brand) throw new Error('History unavailable');
  return data;
}

export function mountStayHistory({ partners, today, onChange }) {
  const history = document.getElementById('lodgingStayHistory');
  const brandFilter = document.getElementById('lodgingStayFilterBrand');
  const partnerFilter = document.getElementById('lodgingStayFilterPartner');
  const statusFilter = document.getElementById('lodgingStayFilterStatus');
  const refreshButton = document.getElementById('lodgingStayRefresh');
  const list = document.getElementById('lodgingStayRows');
  const status = document.getElementById('lodgingStayHistoryStatus');
  const pages = document.getElementById('lodgingStayPages');
  const previous = document.getElementById('lodgingStayPrevious');
  const next = document.getElementById('lodgingStayNext');
  const pageLabel = document.getElementById('lodgingStayPageLabel');
  const dialog = document.getElementById('lodgingStayDialog');
  const form = document.getElementById('lodgingStayChangeForm');
  const fields = document.getElementById('lodgingStayEditFields');
  const title = document.getElementById('lodgingStayDialogTitle');
  const context = document.getElementById('lodgingStayDialogContext');
  const cancelNote = document.getElementById('lodgingStayCancelNote');
  const checkInField = document.getElementById('lodgingStayCheckInField');
  const dialogStatus = document.getElementById('lodgingStayDialogStatus');
  const submit = form.querySelector('[type="submit"]');
  const dismiss = [...form.querySelectorAll('[data-stay-dialog-close]')];
  const input = name => form.elements.namedItem(name);
  let page = 1;
  let requestNo = 0;
  let changing = false;
  let current;
  let activeButton;

  input('date').max = today;
  let catalog = partners;
  brandOptions(brandFilter);
  stayPartners(partnerFilter, catalog, 'All properties');

  function showDialog(action, row, trigger) {
    current = { action, row, brand: brandFilter.value };
    activeButton = trigger;
    const editing = action === 'edit';
    fields.hidden = !editing;
    cancelNote.hidden = editing;
    [...fields.querySelectorAll('input, select')].forEach(field => { field.disabled = !editing; });
    title.textContent = editing ? 'Edit stay' : 'Cancel logged stay';
    context.textContent = lodgingBrands.get(current.brand) + ' · ' + row.partner_name + ' · ' + row.reference;
    checkInField.hidden = !editing || current.brand !== 'MT';
    input('checkIn').disabled = checkInField.hidden;
    submit.textContent = editing ? 'Save changes' : 'Mark canceled';
    submit.classList.toggle('lodgingStayDanger', !editing);
    dialogStatus.textContent = '';
    if (editing) {
      stayPartners(input('partnerId'), catalog);
      input('partnerId').value = row.partnerId;
      input('partnerId').disabled = Boolean(row.fixed_property);
      input('checkIn').value = row.check_in ?? '';
      input('date').value = row.date;
      input('reference').value = row.reference;
      input('guests').value = row.guests ?? '';
    }
    dialog.showModal();
    if (!editing) dismiss.at(-1).focus();
  }

  function createRow(row) {
    const item = text('li', '', 'lodgingStayRow');
    const property = text('div', '', 'lodgingStayProperty');
    property.append(text('strong', row.partner_name), text('span', row.reference));
    const details = text('div', '', 'lodgingStayFacts');
    const date = row.date ? dateFormat.format(new Date(row.date + 'T00:00:00Z')) : 'Date unavailable';
    const guests = row.guests == null ? '' : row.guests + (row.guests === 1 ? ' guest' : ' guests');
    details.append(text('span', row.status, 'lodgingStayBadge'), text('span', [date, guests].filter(Boolean).join(' · ')));
    if (row.check_in) details.append(text('span', 'Check-in ' + dateFormat.format(new Date(row.check_in + 'T00:00:00Z'))));
    const controls = text('div', '', 'lodgingStayRowActions');
    if (row.editable) {
      for (const [action, label] of [['edit', 'Edit'], ['cancel', 'Cancel stay']]) {
        const button = text('button', label, 'lodgingPerformanceButton');
        button.type = 'button';
        button.setAttribute('aria-label', label + ' ' + row.reference);
        button.addEventListener('click', () => showDialog(action, row, button));
        controls.append(button);
      }
    } else if (row.status !== 'Canceled') {
      controls.append(text('span', 'Review in sheet', 'lodgingPerformanceNote'));
    }
    item.append(property, details, controls);
    return item;
  }

  async function refresh(message = '') {
    if (!history.open) return;
    const id = ++requestNo;
    list.replaceChildren();
    pages.hidden = true;
    status.textContent = 'Loading stay history…';
    refreshButton.disabled = true;
    const brand = brandFilter.value;
    const partner = partnerFilter.value;
    try {
      const result = await fetchStayHistory(brand, { page, partner, status: statusFilter.value });
      if (id !== requestNo) return;
      catalog = brand === 'MT' ? result.partners : partners;
      stayPartners(partnerFilter, catalog, 'All properties');
      if (catalog.some(item => item.id === partner)) partnerFilter.value = partner;
      partnerFilter.disabled = false;
      const lastPage = Math.max(1, Math.ceil(result.total / pageSize));
      if (page > lastPage) {
        page = lastPage;
        await refresh(message);
        return;
      }
      list.replaceChildren(...result.rows.map(createRow));
      status.textContent = [message, result.total ? '' : 'No stays match these filters.'].filter(Boolean).join(' ');
      const first = (page - 1) * pageSize + 1;
      pageLabel.textContent = first + '–' + (first + result.rows.length - 1) + ' of ' + result.total;
      pages.hidden = lastPage < 2;
      previous.disabled = page === 1;
      next.disabled = page >= lastPage;
    } catch {
      if (id === requestNo) status.textContent = 'Stay history could not load. Refresh to try again.';
    } finally {
      if (id === requestNo) refreshButton.disabled = false;
    }
  }

  history.addEventListener('toggle', () => { if (history.open) refresh(); });
  refreshButton.addEventListener('click', () => refresh());
  brandFilter.addEventListener('change', () => {
    page = 1;
    stayPartners(partnerFilter, [], 'All properties');
    partnerFilter.disabled = true;
    refresh();
  });
  for (const field of [partnerFilter, statusFilter]) {
    field.addEventListener('change', () => { page = 1; refresh(); });
  }
  previous.addEventListener('click', () => { page--; refresh(); });
  next.addEventListener('click', () => { page++; refresh(); });
  dismiss.forEach(button => button.addEventListener('click', () => dialog.close()));
  dialog.addEventListener('cancel', event => { if (changing) event.preventDefault(); });
  dialog.addEventListener('close', () => {
    if (activeButton?.isConnected) activeButton.focus();
    else refreshButton.focus();
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (changing || !current) return;
    const { action, row, brand } = current;
    const body = { action, brand, referralId: row.referral_id, revision: row.revision,
      ...(action === 'edit' ? stayFormData(form) : {}) };
    if (action === 'edit' && row.fixed_property) body.partnerId = row.partnerId;
    changing = true;
    dialogStatus.textContent = 'Saving to the partner sheet…';
    submit.disabled = true;
    dismiss.forEach(button => { button.disabled = true; });
    try {
      const response = await fetch(endpoint, {
        method: 'PATCH', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.ok || result.brand !== brand) {
        dialogStatus.textContent = result?.error || 'Could not verify the change. Refresh before retrying.';
        return;
      }
      dialog.close();
      onChange();
      await refresh(action === 'cancel' ? 'Stay marked canceled.' : 'Stay changes saved.');
    } catch {
      dialogStatus.textContent = 'Could not verify the change. Refresh before retrying.';
    } finally {
      changing = false;
      submit.disabled = false;
      dismiss.forEach(button => { button.disabled = false; });
    }
  });

  return { refresh };
}
