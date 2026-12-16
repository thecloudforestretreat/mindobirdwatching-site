import { distanceFromSign, lodgingPins, mindoSign } from './recommendation-map-pins.mjs';

const spanish = document.documentElement.lang.startsWith('es');
const locale = spanish ? 'es-EC' : 'en';
const labels = spanish ? {
  sign: 'Letras de Mindo · Parque Central',
  distance: 'en línea recta desde las letras de Mindo',
  view: 'Ver alojamiento',
  missing: 'Distancia por confirmar',
  approximate: 'ubicación aproximada',
  zoomIn: 'Acercar',
  zoomOut: 'Alejar',
  pan: 'Mover el mapa',
  unavailable: 'El mapa no está disponible en este momento.',
  mapped: (count, total) => `${count} de ${total} alojamientos en el mapa`,
} : {
  sign: 'MINDO sign · Central Park',
  distance: 'straight-line from the MINDO sign',
  view: 'View lodging',
  missing: 'Distance pending',
  approximate: 'approximate location',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  pan: 'Drag the map',
  unavailable: 'The map is currently unavailable.',
  mapped: (count, total) => `${count} of ${total} stays on the map`,
};

const metersFormat = new Intl.NumberFormat(locale, { style: 'unit', unit: 'meter' });
const kilometersFormat = new Intl.NumberFormat(locale, { style: 'unit', unit: 'kilometer', maximumFractionDigits: 1 });
const formatDistance = (meters) => meters < 1000
  ? metersFormat.format(Math.round(meters / 10) * 10)
  : kilometersFormat.format(meters / 1000);

function distanceLabel(entry) {
  if (!entry.pin) return labels.missing;
  const qualifier = entry.pin.approximate ? ` · ${entry.pin.landmark} (${labels.approximate})` : '';
  return `${formatDistance(entry.distance)} ${labels.distance}${qualifier}`;
}

function lodgingEntry(id, name, url) {
  const pin = lodgingPins[id];
  return { name, url, pin, distance: pin ? distanceFromSign(pin.point) : Infinity };
}

function popup(entry) {
  const box = document.createElement('div');
  const name = document.createElement('strong');
  name.textContent = entry.name;
  const distance = document.createElement('p');
  distance.textContent = distanceLabel(entry);
  box.append(name, distance);
  if (entry.url) {
    const link = document.createElement('a');
    link.href = entry.url;
    link.textContent = labels.view;
    box.append(link);
  }
  return box;
}

function mountMap(root, getEntries, isHub) {
  const canvas = root.querySelector('[data-map-canvas]');
  const status = root.querySelector('[data-map-status]');
  const reset = root.querySelector('[data-map-reset]');
  const entries = getEntries().filter(entry => entry.pin);
  const leaflet = window.L;
  if (!leaflet || (!isHub && !entries.length)) {
    status.textContent = labels.unavailable;
    return () => {};
  }

  const map = leaflet.map(canvas, {
    scrollWheelZoom: false,
    dragging: !leaflet.Browser.touch,
    zoomControl: false,
  });
  leaflet.control.zoom({ zoomInTitle: labels.zoomIn, zoomOutTitle: labels.zoomOut }).addTo(map);
  if (leaflet.Browser.touch) {
    const pan = document.createElement('button');
    pan.type = 'button';
    pan.className = 'btn secondary recMapPan';
    pan.textContent = labels.pan;
    pan.setAttribute('aria-pressed', 'false');
    pan.addEventListener('click', () => {
      const enabled = map.dragging.enabled();
      if (enabled) map.dragging.disable();
      else map.dragging.enable();
      pan.setAttribute('aria-pressed', String(!enabled));
    });
    reset.after(pan);
  }
  leaflet.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19,
    referrerPolicy: 'strict-origin-when-cross-origin',
  }).addTo(map);

  const signIcon = leaflet.divIcon({ className: 'recMapSignPin', html: 'M', iconSize: [34, 34], iconAnchor: [17, 17] });
  const lodgingIcon = leaflet.divIcon({ className: 'recMapStayPin', iconSize: [26, 26], iconAnchor: [13, 13] });
  function addMarker(point, name, icon, layer, content, zIndexOffset = 0) {
    const marker = leaflet.marker(point, { icon, title: name, zIndexOffset });
    marker.on('add', () => marker.getElement().setAttribute('aria-label', name));
    marker.bindPopup(content).addTo(layer);
  }
  addMarker(mindoSign, labels.sign, signIcon, map, labels.sign, 400);

  const markers = leaflet.layerGroup().addTo(map);
  const resetView = () => {
    const points = [mindoSign, ...getEntries().filter(entry => entry.pin).map(entry => entry.pin.point)];
    map.fitBounds(points, { padding: [42, 42], maxZoom: 16, animate: false });
  };
  const update = () => {
    markers.clearLayers();
    const visible = getEntries();
    const mapped = visible.filter(entry => entry.pin);
    for (const entry of mapped) {
      const name = entry.pin.approximate ? `${entry.pin.landmark} (${labels.approximate})` : entry.name;
      addMarker(entry.pin.point, name, lodgingIcon, markers, popup(entry));
    }
    if (!isHub) {
      leaflet.polyline([mindoSign, mapped[0].pin.point], {
        color: '#0d5925', dashArray: '5 8', weight: 3, interactive: false,
      }).addTo(markers);
    }
    status.textContent = isHub ? labels.mapped(mapped.length, visible.length) : '';
    resetView();
  };
  reset.hidden = false;
  reset.addEventListener('click', resetView);
  update();
  return update;
}

function init(root) {
  const isHub = root.dataset.recommendationMap === 'hub';
  const sort = root.querySelector('[data-map-sort]');
  const cards = isHub ? [...document.querySelectorAll('#lodges [data-stay-card]')] : [];
  const cardEntries = cards.map(card => {
    const name = card.querySelector('.recTitle')?.textContent.trim() || card.id;
    const url = card.querySelector('.recBtns a[href]')?.getAttribute('href');
    const entry = lodgingEntry(card.id, name, url);
    const distance = document.createElement('p');
    distance.className = 'recMapCardDistance';
    distance.textContent = distanceLabel(entry);
    card.querySelector('.recTitleRow')?.after(distance);
    return { ...entry, card };
  });
  const detail = isHub ? null : lodgingEntry(root.dataset.recommendationMap, root.dataset.mapName);
  const entries = () => isHub ? cardEntries.filter(entry => !entry.card.hidden) : [detail];
  const status = root.querySelector('[data-map-status]');
  const detailDistance = root.querySelector('[data-map-distance]');
  if (detailDistance && detail.pin) {
    detailDistance.textContent = distanceLabel(detail);
    const directions = new URL('https://www.google.com/maps/dir/');
    directions.search = new URLSearchParams({ api: '1', origin: mindoSign.join(','), destination: detail.pin.point.join(',') });
    const link = root.querySelector('[data-map-directions]');
    link.href = directions.href;
    link.hidden = false;
  }
  if (sort && cards.length) {
    sort.disabled = false;
    sort.addEventListener('change', () => {
      const ordered = [...cardEntries];
      if (sort.value === 'distance') ordered.sort((a, b) => (a.distance > b.distance) - (a.distance < b.distance));
      cards[0].parentElement.append(...ordered.map(entry => entry.card));
    });
  }
  let refresh = () => {
    if (isHub) status.textContent = labels.mapped(entries().filter(entry => entry.pin).length, entries().length);
  };
  refresh();
  const observer = new MutationObserver(() => refresh());
  for (const card of cards) observer.observe(card, { attributes: true, attributeFilter: ['hidden'] });
  const showMap = () => { refresh = mountMap(root, entries, isHub); };
  if ('IntersectionObserver' in window) {
    const viewport = new IntersectionObserver(items => {
      if (items.some(item => item.isIntersecting)) {
        viewport.disconnect();
        showMap();
      }
    }, { rootMargin: '180px' });
    viewport.observe(root.querySelector('[data-map-canvas]'));
  } else {
    showMap();
  }
}

document.querySelectorAll('[data-recommendation-map]').forEach(init);
