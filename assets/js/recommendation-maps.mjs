import { distanceFromSign, lodgingDetailPins, lodgingPins, mindoSign } from './recommendation-map-pins.mjs?v=4';
import { trackMapUse } from './recommendation-measurement.mjs?v=1';

const radiusMeters = 4000;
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
  unavailable: 'El mapa no está disponible en este momento.',
  mapped: (count, total) => `${count} en esta vista · ${total} en la lista`,
  cluster: count => `${count} alojamientos en esta zona`,
  show: name => `Ver ${name} en el mapa`,
  showShort: 'Ver en el mapa',
  walkTime: minutes => `Unos ${minutes} min a pie`,
  walkDistance: distance => `Recorrido de ${distance}`,
  resetOverview: 'Volver a la vista de 4 km',
  resetRoute: 'Centrar en la ruta a pie',
  resetLocation: 'Volver a ver el alojamiento y las letras de Mindo',
  expand: 'Ampliar',
  collapse: 'Reducir',
  closePhoto: 'Cerrar foto',
} : {
  sign: 'MINDO sign · Central Park',
  distance: 'straight-line from the MINDO sign',
  view: 'View lodging',
  missing: 'Distance pending',
  approximate: 'approximate location',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  unavailable: 'The map is currently unavailable.',
  mapped: (count, total) => `${count} in this view · ${total} in the list`,
  cluster: count => `${count} stays in this area`,
  show: name => `Show ${name} on map`,
  showShort: 'Show on map',
  walkTime: minutes => `About ${minutes} min on foot`,
  walkDistance: distance => `${distance} by route`,
  resetOverview: 'Reset to the 4 km view',
  resetRoute: 'Reset to the walking route',
  resetLocation: 'Show the lodging and the MINDO sign again',
  expand: 'Expand',
  collapse: 'Shrink',
  closePhoto: 'Close photo',
};

const metersFormat = new Intl.NumberFormat(locale, { style: 'unit', unit: 'meter' });
const kilometerNumber = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
const kilometersFormat = new Intl.NumberFormat(locale, { style: 'unit', unit: 'kilometer', maximumFractionDigits: 1 });
const formatDistance = meters => meters < 1000
  ? metersFormat.format(Math.round(meters / 10) * 10)
  : kilometersFormat.format(meters / 1000);

function distanceLabel(entry) {
  if (!entry.pin) return labels.missing;
  const qualifier = entry.pin.approximate ? ` · ${entry.pin.landmark} (${labels.approximate})` : '';
  return `${formatDistance(entry.distance)} ${labels.distance}${qualifier}`;
}

function lodgingEntry(pin, name, url = pin?.url, id) {
  return { id, name, url, pin, distance: pin ? distanceFromSign(pin.point) : Infinity };
}

function popup(entry) {
  const box = document.createElement('div');
  const name = document.createElement('strong');
  name.textContent = entry.pin.landmark || entry.name;
  const distance = document.createElement('p');
  distance.textContent = distanceLabel(entry);
  box.append(name, distance);
  if (entry.url) {
    const link = document.createElement('a');
    link.href = entry.url;
    link.textContent = labels.view;
    if (entry.id === 'mindo-eco' && /^https:\/\/(?:www\.)?airbnb\.com\/rooms\//.test(entry.url)) {
      link.dataset.lodgingLink = 'booking';
      link.dataset.lodgingOption = entry.url.includes('/6013792') ? 'chalet' : 'suite';
    }
    box.append(link);
  }
  return box;
}

function clusterEntries(map, entries, selected) {
  const groups = [];
  for (const entry of entries) {
    const point = map.project(entry.pin.point);
    const nearby = entry === selected ? null : groups.find(group =>
      group.entries[0] !== selected && group.point.distanceTo(point) < 36);
    if (nearby) nearby.entries.push(entry);
    else groups.push({ point, entries: [entry] });
  }
  return groups.map(group => group.entries);
}

function mountMap(root, getEntries, isHub) {
  const canvas = root.querySelector('[data-map-canvas]');
  const status = root.querySelector('[data-map-status]');
  const fitAll = root.querySelector('[data-map-fit-all]');
  const pan = root.querySelector('[data-map-pan]');
  const leaflet = window.L;
  const detail = isHub ? null : getEntries()[0];
  let selected = null;
  let activeMarker = null;
  const touchPan = window.matchMedia('(any-pointer: coarse)').matches;

  const map = leaflet.map(canvas, {
    scrollWheelZoom: false,
    dragging: !touchPan,
    zoomControl: false,
    zoomAnimation: false,
    zoomSnap: 0.5,
  }).setView(mindoSign, 13);
  const zoom = leaflet.control.zoom({ zoomInTitle: labels.zoomIn, zoomOutTitle: labels.zoomOut }).addTo(map);

  if (touchPan) {
    pan.hidden = false;
    pan.addEventListener('click', () => {
      trackMapUse('drag_toggle');
      const enabling = !map.dragging.enabled();
      if (enabling) map.dragging.enable();
      else map.dragging.disable();
      pan.setAttribute('aria-pressed', String(enabling));
    });
  }

  const signIcon = leaflet.divIcon({ className: 'recMapSignPin', html: 'M', iconSize: [34, 34], iconAnchor: [17, 39] });
  const lodgingIcon = leaflet.divIcon({ className: 'recMapStayPin', iconSize: [26, 26], iconAnchor: [13, 13] });
  const selectedIcon = leaflet.divIcon({ className: 'recMapStayPin recMapStayPin--selected', iconSize: [30, 30], iconAnchor: [15, 15] });
  function addMarker(point, name, icon, layer, zIndexOffset = 0) {
    const marker = leaflet.marker(point, { icon, title: name, zIndexOffset });
    marker.on('add', () => marker.getElement().setAttribute('aria-label', name));
    return marker.addTo(layer);
  }
  const figure = root.querySelector('[data-map-landmark]');
  const signMarker = addMarker(mindoSign, labels.sign, signIcon, map, 650);
  let photoDialog;
  function showLandmark() {
    if (photoDialog?.open) return;
    trackMapUse('landmark_photo');
    if (!photoDialog) {
      photoDialog = document.createElement('dialog');
      photoDialog.className = 'recMapLandmarkDialog';
      photoDialog.setAttribute('aria-label', labels.sign);
      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'btn secondary';
      close.textContent = labels.closePhoto;
      close.autofocus = true;
      close.addEventListener('click', () => photoDialog.close());
      photoDialog.append(figure.cloneNode(true), close);
      root.append(photoDialog);
    }
    photoDialog.showModal();
  }
  signMarker.on('click', showLandmark);
  signMarker.on('keydown', ({ originalEvent }) => {
    if (originalEvent.key === 'Enter' || originalEvent.key === ' ') {
      originalEvent.preventDefault();
      showLandmark();
    }
  });

  const ring = isHub ? leaflet.circle(mindoSign, {
    radius: radiusMeters, className: 'recMapRing', weight: 2, fillOpacity: 0.07, interactive: false,
  }).addTo(map) : null;
  const path = detail?.pin.walk?.route;
  if (path) leaflet.polyline(path, { className: 'recMapRoute', weight: 4, interactive: false }).addTo(map);

  const markers = leaflet.layerGroup().addTo(map);
  const options = { padding: [20, 20], maxZoom: 16, animate: false };
  const mapped = () => getEntries().filter(entry => entry.pin);
  let overview;
  const resetView = () => {
    selected = null;
    map.closePopup();
    const bounds = isHub ? ring.getBounds() : [mindoSign, ...mapped().map(entry => entry.pin.point), ...(path || [])];
    map.fitBounds(bounds, isHub ? { ...options, padding: [20, 10] } : {
      ...options,
      paddingTopLeft: [58, 54],
      paddingBottomRight: [24, 24],
    });
    overview = { center: map.getCenter(), zoom: map.getZoom() };
  };
  const updateStatus = () => {
    if (!isHub) return;
    const count = mapped().filter(entry => map.getBounds().contains(entry.pin.point)).length;
    status.textContent = labels.mapped(count, getEntries().length);
  };

  function renderMarkers() {
    markers.clearLayers();
    activeMarker = null;
    const visible = mapped();
    const groups = isHub ? clusterEntries(map, visible, selected) : visible.map(entry => [entry]);
    for (const group of groups) {
      const [entry] = group;
      if (group.length === 1) {
        const name = entry.pin.approximate ? `${entry.pin.landmark} (${labels.approximate})` : entry.name;
        const active = entry === selected;
        const marker = addMarker(entry.pin.point, name, active ? selectedIcon : lodgingIcon, markers, active ? 500 : 0);
        marker.bindPopup(popup(entry));
        marker.on('click', () => trackMapUse('lodging_pin', entry.id));
        if (active) activeMarker = marker;
        continue;
      }
      const bounds = leaflet.latLngBounds(group.map(stay => stay.pin.point));
      const name = labels.cluster(group.length);
      const icon = leaflet.divIcon({
        className: 'recMapCluster', html: String(group.length), iconSize: [34, 34], iconAnchor: [17, 17],
      });
      const marker = addMarker(bounds.getCenter(), name, icon, markers, 450);
      const openCluster = () => {
        trackMapUse('cluster');
        if (map.getZoom() < map.getMaxZoom()) {
          const zoom = Math.max(map.getZoom() + 1, map.getBoundsZoom(bounds, false, leaflet.point(72, 72)));
          map.setView(bounds.getCenter(), Math.min(zoom, map.getMaxZoom()), { animate: false });
          canvas.focus({ preventScroll: true });
        } else {
          const content = document.createElement('div');
          for (const stay of group) content.append(popup(stay));
          leaflet.popup().setLatLng(bounds.getCenter()).setContent(content).openOn(map);
        }
      };
      marker.on('click', openCluster);
      marker.on('keydown', ({ originalEvent }) => {
        if (originalEvent.key === 'Enter' || originalEvent.key === ' ') {
          originalEvent.preventDefault();
          openCluster();
        }
      });
    }
  }

  const refresh = () => {
    resetView();
    renderMarkers();
    updateStatus();
    if (fitAll) fitAll.disabled = mapped().length === 0;
  };
  const reset = leaflet.DomUtil.create('button', 'recMapReset', zoom.getContainer());
  reset.type = 'button';
  reset.dataset.mapReset = '';
  reset.title = isHub ? labels.resetOverview : path ? labels.resetRoute : labels.resetLocation;
  reset.setAttribute('aria-label', reset.title);
  reset.textContent = '↺';
  reset.addEventListener('click', () => {
    trackMapUse('reset');
    refresh();
  });
  for (const direction of ['in', 'out']) {
    const button = zoom.getContainer().querySelector(`.leaflet-control-zoom-${direction}`);
    button?.addEventListener('click', () => {
      if (!button.classList.contains('leaflet-disabled')) trackMapUse(`zoom_${direction}`);
    }, { capture: true });
  }

  const controls = leaflet.control({ position: 'topright' });
  controls.onAdd = () => {
    const toolbar = leaflet.DomUtil.create('div', 'recMapControls');
    const expand = leaflet.DomUtil.create('button', 'recMapExpand', toolbar);
    expand.type = 'button';
    expand.dataset.mapExpand = '';
    expand.textContent = labels.expand;
    expand.setAttribute('aria-controls', canvas.id);
    expand.setAttribute('aria-expanded', 'false');
    expand.addEventListener('click', () => {
      const expanded = canvas.classList.toggle('recMapCanvas--expanded');
      trackMapUse(expanded ? 'expand' : 'collapse');
      expand.setAttribute('aria-expanded', String(expanded));
      expand.textContent = expanded ? labels.collapse : labels.expand;
      map.invalidateSize({ animate: false });
    });

    leaflet.DomEvent.disableClickPropagation(toolbar);
    leaflet.DomEvent.disableScrollPropagation(toolbar);
    return toolbar;
  };
  controls.addTo(map);
  if (fitAll) {
    fitAll.hidden = false;
    fitAll.addEventListener('click', () => {
      trackMapUse('fit_all');
      selected = null;
      map.closePopup();
      map.fitBounds([mindoSign, ...mapped().map(entry => entry.pin.point)], options);
      renderMarkers();
    });
  }
  map.on('dragend', () => trackMapUse('drag'));
  map.on('zoomend', renderMarkers);
  map.on('moveend', updateStatus);
  refresh();
  leaflet.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19,
    referrerPolicy: 'strict-origin-when-cross-origin',
  }).addTo(map);
  if ('ResizeObserver' in window) {
    new ResizeObserver(() => {
      const { x, y } = map.getSize();
      if (!canvas.clientWidth || !canvas.clientHeight || (x === canvas.clientWidth && y === canvas.clientHeight)) return;
      const usingOverview = overview && map.getZoom() === overview.zoom && map.getCenter().equals(overview.center);
      map.invalidateSize({ animate: false });
      if (usingOverview) refresh();
    }).observe(canvas);
  }

  return {
    refresh,
    show(entry) {
      selected = entry;
      map.closePopup();
      map.fitBounds([mindoSign, entry.pin.point], {
        ...options,
        paddingTopLeft: [48, 104],
        paddingBottomRight: [36, 34],
      });
      renderMarkers();
      activeMarker?.getElement()?.focus({ preventScroll: true });
      activeMarker?.openPopup();
    },
  };
}

function init(root) {
  const mapId = root.dataset.recommendationMap;
  const isHub = mapId === 'hub';
  const canvas = root.querySelector('[data-map-canvas]');
  const status = root.querySelector('[data-map-status]');
  const detail = isHub ? null : lodgingEntry(lodgingPins[mapId], root.dataset.mapName, undefined, mapId);
  let cardEntries = [];
  let map;
  let viewport;

  if (detail?.pin?.walk) {
    const { minutes, meters } = detail.pin.walk;
    const distance = meters.length === 1
      ? formatDistance(meters[0])
      : meters.map(value => kilometerNumber.format(value / 1000)).join('–') + '\u00a0km';
    root.querySelector('[data-map-walk-time]').textContent = labels.walkTime(minutes.join('–'));
    root.querySelector('[data-map-walk-distance]').textContent = labels.walkDistance(distance);
    root.querySelector('[data-map-walk]').hidden = false;
  }
  const locationDistance = root.querySelector('[data-map-location-distance]');
  if (locationDistance && detail?.pin) {
    locationDistance.textContent = `${formatDistance(detail.distance)} ${labels.distance}`;
    locationDistance.hidden = false;
  }

  const detailEntries = isHub ? [] : [detail, ...(lodgingDetailPins[mapId] || []).map(pin => lodgingEntry(pin, pin.landmark, undefined, mapId))];
  const entries = () => isHub ? cardEntries.filter(entry => !entry.card.hidden) : detailEntries;
  const mapAvailable = Boolean(window.L && (isHub || detail?.pin));
  function showMap() {
    viewport?.disconnect();
    map ??= mountMap(root, entries, isHub);
    return map;
  }

  if (isHub) {
    const sort = root.querySelector('[data-map-sort]');
    const radius = root.querySelector('[data-map-radius]');
    const empty = document.querySelector('[data-map-empty]');
    const filters = [...document.querySelectorAll('[data-stay-filter]')];
    let type = 'all';
    cardEntries = [...document.querySelectorAll('#lodges [data-stay-card]')].map(card => {
      const name = card.querySelector('.recTitle')?.textContent.trim() || card.id;
      const url = card.querySelector('.recBtns a[href]')?.getAttribute('href');
      const entry = { ...lodgingEntry(lodgingPins[card.id], name, url, card.id), card };
      const meta = document.createElement('div');
      meta.className = 'recMapCardMeta';
      const distance = document.createElement('p');
      distance.className = 'recMapCardDistance';
      distance.textContent = distanceLabel(entry);
      meta.append(distance);
      if (mapAvailable && entry.pin) {
        const show = document.createElement('button');
        show.type = 'button';
        show.className = 'recMapCardLink';
        show.textContent = labels.showShort;
        show.setAttribute('aria-label', labels.show(name));
        show.addEventListener('click', () => {
          trackMapUse('show_lodging', entry.id);
          root.closest('section').scrollIntoView({ block: 'start' });
          showMap().show(entry);
        });
        meta.append(show);
      }
      card.querySelector('.recTitleRow')?.after(meta);
      return entry;
    });

    const filterCards = () => {
      for (const { card, distance } of cardEntries) {
        const matchesType = type === 'all' || card.dataset.stayTypes.split(' ').includes(type);
        card.hidden = !matchesType || (radius.checked && distance > radiusMeters);
      }
      empty.hidden = entries().length > 0;
      map?.refresh();
    };
    radius.disabled = false;
    radius.addEventListener('change', () => {
      trackMapUse('filter_radius');
      filterCards();
    });
    for (const filter of filters) {
      filter.addEventListener('click', event => {
        event.preventDefault();
        trackMapUse('filter_type');
        type = filter.dataset.stayFilter;
        for (const link of filters) link.setAttribute('aria-pressed', String(link === filter));
        filterCards();
        root.closest('section').scrollIntoView({ block: 'start' });
      });
    }

    const grid = cardEntries[0]?.card.parentElement;
    if (grid) {
      sort.disabled = false;
      sort.addEventListener('change', () => {
        trackMapUse('sort');
        const ordered = [...cardEntries];
        if (sort.value === 'distance') ordered.sort((a, b) => (a.distance > b.distance) - (a.distance < b.distance));
        grid.append(...ordered.map(entry => entry.card));
      });
    }
    filterCards();
  }

  for (const link of root.querySelectorAll('.recMapDirections[href]')) {
    const mode = new URL(link.href).searchParams.get('travelmode');
    if (mode === 'walking' || mode === 'driving') {
      link.addEventListener('click', () => trackMapUse(`${mode}_directions`));
    }
  }
  if (!mapAvailable) {
    canvas.hidden = true;
    status.textContent = labels.unavailable;
    return;
  }
  if ('IntersectionObserver' in window) {
    viewport = new IntersectionObserver(items => {
      if (items.some(item => item.isIntersecting)) showMap();
    }, { rootMargin: '180px' });
    viewport.observe(canvas);
  } else {
    showMap();
  }
}

document.querySelectorAll('[data-recommendation-map]').forEach(init);
