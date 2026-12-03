const root = document.getElementById('websiteJourney');
const heading = { first: 'First source', latest: 'Latest source', journey: 'Page and CTA activity', contacts: 'Contact intents', outcomes: 'Matched provider outcomes' };
const name = { page_view: 'Page view', scroll_depth: 'Scroll', booking_click: 'Booking click', contact_click: 'Contact click', provider_receipt: 'Provider receipt', confirmed_booking: 'Confirmed booking' };

function rowLabel(key, row) {
  if (key === 'first' || key === 'latest') return `${row.source} / ${row.medium}`;
  if (key === 'contacts') return `${row.channel.replaceAll('_', ' ')} · ${row.placement}`;
  if (key === 'outcomes') return `${name[row.name] || row.name} · ${row.source}`;
  const detail = Number.isInteger(row.detail) ? `${row.detail}%` : row.detail;
  return [name[row.name] || row.name, row.category, row.language?.toUpperCase(), detail].filter(Boolean).join(' · ');
}

export function renderJourney(root, data) {
  const content = root.querySelector('[data-journey-rows]');
  const status = root.querySelector('[data-journey-status]');
  content.replaceChildren();
  for (const [key, title] of Object.entries(heading)) {
    const section = document.createElement('section');
    const label = document.createElement('h3');
    label.textContent = title;
    section.append(label);
    const rows = data[key] || [];
    const list = document.createElement('ul');
    for (const row of rows) {
      const item = document.createElement('li');
      item.textContent = `${rowLabel(key, row)} · ${Number(row.count).toLocaleString()}`;
      list.append(item);
    }
    if (!rows.length) {
      const empty = document.createElement('p');
      empty.textContent = 'No recorded activity in this period.';
      section.append(empty);
    } else section.append(list);
    content.append(section);
  }
  status.textContent = 'Production attribution database · last 30 days';
}

export async function loadWebsiteJourney() {
  if (!root) return;
  const status = root.querySelector('[data-journey-status]');
  status.textContent = 'Loading website attribution…';
  try {
    const response = await fetch('/api/attribution/journey', { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    renderJourney(root, data);
    window.dispatchEvent(new CustomEvent('mbw:website-journey', {
      detail: { confirmedInquiries: data.confirmed_inquiries || [] }
    }));
  } catch (error) {
    root.querySelector('[data-journey-rows]').replaceChildren();
    status.textContent = `Website attribution unavailable (${error.message}).`;
    window.dispatchEvent(new CustomEvent('mbw:website-journey', { detail: { confirmedInquiries: [] } }));
  }
}

root?.querySelector('button').addEventListener('click', loadWebsiteJourney);
loadWebsiteJourney();
