import {activityBookingCount, buildGuestReply, calculateGroupTotal, excerpt, groupMoney, groupRateFor,
  groupTotalText, matchesSearch, normalizeLibrary, whatsAppPreviewParts} from './staff-library-model.mjs?v=20261211-faq-social';

import {saveStaffHandoff, STAFF_WHATSAPP_HANDOFF_PATH, WHATSAPP_REPLY_LIMIT} from './staff-whatsapp-handoff.mjs?v=20261211-workspace';

const FEED_URL = 'https://script.google.com/macros/s/AKfycbzPORSX9WyGwLkBs3BIrkSmdHSPpmPTSQg1CtpGw-8Ak2q9vBEbx8qQ9UdRBCSyrDg/exec';
const FALLBACK_URL = '/assets/data/staff-content.json';
const APPROVED_PHOTOS_URL = '/api/admin/staff-photos';
const SETTINGS_KEY = 'mbwStaffLibrarySettings';
const DRAFT_KEY = 'mbwStaffLibraryDrafts';
const RECENT_KEY = 'mbwStaffRecent';
const mobile = matchMedia('(max-width: 800px)');
const byId = id => document.getElementById(id);
const ui = {
  search: byId('staffSearch'), category: byId('staffCategory'), language: byId('staffLanguage'),
  categoryFilters: byId('staffCategoryFilters'),
  items: byId('staffItems'), resultsState: byId('staffResultsState'),
  sort: byId('staffSort'), bookingMeta: byId('staffBookingMeta'),
  bookingStatus: byId('staffBookingStatus'), bookingRetry: byId('staffBookingRetry'),
  retry: byId('staffRetry'), desktopDraft: byId('staffDesktopDraft'), composer: byId('staffComposer'),
  draftDialog: byId('staffDraftDialog'), details: byId('staffDetails'), detailsBody: byId('staffDetailBody'),
  guest: byId('staffGuestName'), subject: byId('staffSubject'), body: byId('staffPreview'),
  draftPreview: byId('staffDraftPreview'), draftBubble: byId('staffDraftBubble'),
  photoDialog: byId('staffPhotoDialog'), photoItems: byId('staffPhotoItems'), photoStatus: byId('staffPhotoStatus'),
  draftQuote: byId('staffDraftQuote'),
  notice: byId('staffDraftNotice'), openDraft: byId('openDraft'), toast: byId('staffToast'),
  clipboard: byId('staffClipboard'), clipboardText: byId('staffClipboardText'),
};

const EN = {
  title: 'Staff Info Library', intro: 'Find tour facts and quick answers to share with guests.',
  copyBooking: 'Copy booking link', filters: 'Library filters', search: 'Search',
  searchHint: 'Tour, price…', category: 'Category', all: 'All', moreCategories: 'More categories', moreCategoryPrompt: 'More',
  language: 'Reply language', view: 'Results view', list: 'List', cards: 'Cards',
  channel: 'Format', length: 'Length', whatsapp: 'WhatsApp', email: 'Email', short: 'Short', detailed: 'Detailed',
  recent: 'Recently used', clearRecent: 'Clear history', results: 'Library results',
  sort: 'Sort', libraryOrder: 'Library order', mostBooked: 'Most booked',
  bookingLoading: 'Loading confirmed activity bookings…',
  bookingError: 'Booking counts are unavailable. Showing library order.',
  bookingEmpty: 'No confirmed activity bookings linked to this library in the last 90 days.',
  bookingPeriod: dates => `Confirmed in CRM by activity date · ${dates}`,
  bookings: n => `${n} ${n === 1 ? 'booking' : 'bookings'}`,
  loading: 'Loading library…', loadError: 'Couldn’t load the library.', retry: 'Try again',
  noResults: 'No matching items. Try a different search or category.',
  cached: 'Showing the saved library. Check rates and schedules before sharing.',
  copyReply: 'Copy reply', previewReply: 'Preview', details: 'Details', openLink: 'Open link', add: 'Add to draft', added: 'Added',
  remove: 'Remove', draft: 'Reply draft', draftCount: 'Draft', back: 'Back to library',
  emptyDraft: 'Add items to build a reply for a guest.', guest: 'Guest name (optional)',
  emailSubject: 'Email subject', copySubject: 'Copy subject', preview: 'Edit reply',
  copyWhatsApp: 'Copy WhatsApp reply', copyEmail: 'Copy email body', openWhatsApp: 'Open WhatsApp',
  rebuild: 'Rebuild reply', clearDraft: 'Clear draft', close: 'Close',
  manualCopy: 'Copy manually', clipboardHelp: 'Select the text and use your device’s Copy command.',
  copied: 'Copied to clipboard', rate: 'Library rate', confirmRate: 'Confirm admission',
  rateReview: 'Verify the rate before quoting it to a guest.', updated: 'Record updated',
  page: 'Page', video: 'Video', image: 'Image', link: 'Link',
  copyImage: 'Copy image link', staffNotes: 'Staff notes', guestPreview: 'Guest preview', whatsAppPreview: 'WhatsApp preview',
  edited: 'Your edits are kept in this draft. Rebuild to use the current items and format.',
  missingTranslations: 'Some selected items have no linked translation. Your original draft is still saved in its language.',
  savedReply: 'Reply copied', count: n => `${n} ${n === 1 ? 'result' : 'results'}`,
  draftPhoto: 'Draft photo', choosePhoto: 'Choose approved photo', replacePhoto: 'Replace photo', removePhoto: 'Remove photo',
  copyReplyText: 'Copy reply text', sharePhoto: 'Share photo and reply', downloadPhoto: 'Download photo',
  openWhatsAppText: 'Open WhatsApp with text',
  openWhatsAppWorkspace: 'Open in WhatsApp workspace',
  workspaceTooLong: 'Shorten the reply to 4,000 characters before opening the WhatsApp workspace.',
  workspaceUnavailable: 'Couldn’t open the draft in the workspace. Try again.',

  photosLoading: 'Loading approved Immich photos…', photosFailed: 'Immich photos couldn’t be loaded.',
  photosEmpty: 'There are no WhatsApp-approved photos for this selection.',
  photoLoading: 'Preparing photo…', photoFailed: 'The photo couldn’t be prepared. Choose it again to retry.',
  photoShareFailed: 'Download the photo and attach it in WhatsApp.',
  photoShareNote: 'Choose WhatsApp in the share menu. If it leaves out the reply, paste the copied text.',
  photoAttachNote: 'Download and attach the photo in WhatsApp, then paste the reply text.',
  groupTotal: 'Group total', confirmedGuests: 'Confirmed guests', confirmedQuads: 'Confirmed quads',
  confirmQuoteRate: 'I’ve confirmed the rate', confirmQuoteRates: 'I’ve confirmed these rates',
  personRate: 'per person', quadRate: 'per quad', minimumGuests: n => `Minimum ${n} guests`,
  quoteProblems: {
    guests: () => 'Enter the confirmed number of guests as a whole number.',
    quads: () => 'Enter the confirmed number of quads.',
    capacity: rate => `The selected quads fit up to ${rate.seats} guests each. Confirm enough vehicles for the group.`,
    minimum: rate => `This rate requires at least ${rate.minGuests} guests.`,
    maximum: rate => `This rate covers up to ${rate.maxGuests} ${rate.maxGuests === 1 ? 'guest' : 'guests'}.`,
    quantity: () => 'Check the entered quantity.',
  },
  categories: {tours: 'Tours', activities: 'Activities', questions: 'FAQs', transportation: 'Transportation',
    accommodation: 'Accommodation', social: 'Social & reviews', media: 'Promo images', general: 'General'},
};
const ES = {
  title: 'Biblioteca del equipo', intro: 'Encuentra datos de los tours y respuestas para compartir con los visitantes.',
  copyBooking: 'Copiar enlace de reserva', filters: 'Filtros de la biblioteca', search: 'Buscar',
  searchHint: 'Tour, precio…', category: 'Categoría', all: 'Todas', moreCategories: 'Más categorías', moreCategoryPrompt: 'Más',
  language: 'Idioma de la respuesta', view: 'Vista de resultados', list: 'Lista', cards: 'Tarjetas',
  channel: 'Formato', length: 'Extensión', whatsapp: 'WhatsApp', email: 'Correo', short: 'Breve', detailed: 'Detallada',
  recent: 'Usados recientemente', clearRecent: 'Borrar historial', results: 'Resultados de la biblioteca',
  sort: 'Orden', libraryOrder: 'Orden de la biblioteca', mostBooked: 'Más reservadas',
  bookingLoading: 'Cargando las reservas confirmadas de actividades…',
  bookingError: 'No se pudieron cargar las reservas. Se muestra el orden de la biblioteca.',
  bookingEmpty: 'No hay reservas confirmadas vinculadas a actividades de esta biblioteca en los últimos 90 días.',
  bookingPeriod: dates => `Reservas confirmadas en el CRM por fecha de actividad · ${dates}`,
  bookings: n => `${n} ${n === 1 ? 'reserva' : 'reservas'}`,
  loading: 'Cargando la biblioteca…', loadError: 'No se pudo cargar la biblioteca.', retry: 'Reintentar',
  noResults: 'No hay coincidencias. Prueba otra búsqueda u otra categoría.',
  cached: 'Mostrando la biblioteca guardada. Verifica las tarifas y los horarios antes de compartir.',
  copyReply: 'Copiar respuesta', previewReply: 'Vista previa', details: 'Detalles', openLink: 'Abrir enlace', add: 'Añadir al borrador', added: 'En el borrador',
  remove: 'Quitar', draft: 'Borrador de respuesta', draftCount: 'Borrador', back: 'Volver a la biblioteca',
  emptyDraft: 'Añade información para preparar una respuesta.', guest: 'Nombre del visitante (opcional)',
  emailSubject: 'Asunto del correo', copySubject: 'Copiar asunto', preview: 'Editar respuesta',
  copyWhatsApp: 'Copiar respuesta para WhatsApp', copyEmail: 'Copiar cuerpo del correo', openWhatsApp: 'Abrir WhatsApp',
  rebuild: 'Volver a generar', clearDraft: 'Borrar borrador', close: 'Cerrar',
  manualCopy: 'Copiar manualmente', clipboardHelp: 'Selecciona el texto y usa la opción Copiar de tu dispositivo.',
  copied: 'Copiado al portapapeles', rate: 'Tarifa de referencia', confirmRate: 'Confirmar precio de entrada',
  rateReview: 'Verifica la tarifa antes de indicársela a un visitante.', updated: 'Registro actualizado',
  page: 'Página', video: 'Video', image: 'Imagen', link: 'Enlace',
  copyImage: 'Copiar enlace de imagen', staffNotes: 'Notas internas', guestPreview: 'Vista previa para el visitante', whatsAppPreview: 'Vista previa de WhatsApp',
  edited: 'El borrador conserva tus cambios. Vuelve a generar la respuesta para aplicar la selección y el formato actuales.',
  missingTranslations: 'Algunos elementos no tienen una traducción vinculada. El borrador original se conserva en su idioma.',
  savedReply: 'Respuesta copiada', count: n => `${n} ${n === 1 ? 'resultado' : 'resultados'}`,
  draftPhoto: 'Foto del borrador', choosePhoto: 'Elegir foto aprobada', replacePhoto: 'Cambiar foto', removePhoto: 'Quitar foto',
  copyReplyText: 'Copiar texto de la respuesta', sharePhoto: 'Compartir foto y respuesta', downloadPhoto: 'Descargar foto',
  openWhatsAppText: 'Abrir WhatsApp con el texto',
  openWhatsAppWorkspace: 'Abrir en el espacio de WhatsApp',
  workspaceTooLong: 'Acorta la respuesta a 4.000 caracteres antes de abrir el espacio de WhatsApp.',
  workspaceUnavailable: 'No se pudo abrir el borrador en el espacio de WhatsApp. Reintenta.',

  photosLoading: 'Cargando las fotos aprobadas de Immich…', photosFailed: 'No se pudieron cargar las fotos de Immich.',
  photosEmpty: 'No hay fotos aprobadas para WhatsApp para esta selección.',
  photoLoading: 'Preparando la foto…', photoFailed: 'No se pudo preparar la foto. Vuelve a seleccionarla para reintentar.',
  photoShareFailed: 'Descarga la foto y adjúntala en WhatsApp.',
  photoShareNote: 'Elige WhatsApp en el menú para compartir. Si falta la respuesta, pega el texto copiado.',
  photoAttachNote: 'Descarga la foto y adjúntala en WhatsApp. Luego pega el texto de la respuesta.',
  groupTotal: 'Total del grupo', confirmedGuests: 'Personas confirmadas', confirmedQuads: 'Cuadrones confirmados',
  confirmQuoteRate: 'Confirmé la tarifa', confirmQuoteRates: 'Confirmé estas tarifas',
  personRate: 'por persona', quadRate: 'por cuadrón', minimumGuests: n => `Mínimo ${n} personas`,
  quoteProblems: {
    guests: () => 'Ingresa el número confirmado de personas como un número entero.',
    quads: () => 'Ingresa el número confirmado de cuadrones.',
    capacity: rate => `En cada cuadrón pueden ir hasta ${rate.seats} personas. Confirma los vehículos necesarios para el grupo.`,
    minimum: rate => `Esta tarifa requiere al menos ${rate.minGuests} personas.`,
    maximum: rate => `Esta tarifa cubre hasta ${rate.maxGuests} ${rate.maxGuests === 1 ? 'persona' : 'personas'}.`,
    quantity: () => 'Verifica la cantidad ingresada.',
  },
  categories: {tours: 'Tours', activities: 'Actividades', questions: 'Preguntas frecuentes', transportation: 'Transporte',
    accommodation: 'Alojamiento', social: 'Redes y reseñas', media: 'Imágenes promocionales', general: 'General'},
};

function readStored(storage, key, fallback) {
  try { return JSON.parse(window[storage].getItem(key)) ?? fallback; }
  catch { return fallback; }
}
function writeStored(storage, key, value) {
  try { window[storage].setItem(key, JSON.stringify(value)); }
  catch { /* The library is still usable with storage disabled. */ }
}
function storedIds(value) {
  return Array.isArray(value) ? value.filter(id => typeof id === 'string' || typeof id === 'number').map(String) : [];
}

const categoryButtons = [...ui.categoryFilters.querySelectorAll('button[data-category]')];
const quickCategories = new Set(categoryButtons.map(button => button.dataset.category));

const settings = readStored('localStorage', SETTINGS_KEY, {});
const savedDrafts = readStored('sessionStorage', DRAFT_KEY, null);
const olderDraft = !savedDrafts ? readStored('localStorage', 'mbwStaffMessageDraft', {}) : {};
const drafts = savedDrafts || { en: {
  selected: storedIds(olderDraft.selected), links: olderDraft.linkPrefs,
  guest: olderDraft.guestName, body: olderDraft.manualDraft ? olderDraft.message : null,
} };
let recent = storedIds(readStored('localStorage', RECENT_KEY, []));
const emptyQuote = () => ({guests: '', quads: '', rateKey: ''});
const state = {
  language: settings.language === 'es' ? 'es' : 'en',
  view: settings.view === 'cards' ? 'cards' : 'list',
  channel: settings.channel === 'email' ? 'email' : 'whatsapp',
  length: (settings.length || olderDraft.length) === 'detailed' ? 'detailed' : 'short',
  items: [], category: '', query: '', selected: [], links: {}, detailsId: '',
  sort: 'library', bookingData: null, bookingLoading: false,
  editedBody: null, editedSubject: null, loading: true, loadError: false, cached: false,
  draftQuote: emptyQuote(), itemQuote: emptyQuote(),
  photoId: '',
};
let approvedPhotos;
let photoCatalogRequest;
let photoPicker;
let draftAttachment;
const text = () => state.language === 'es' ? ES : EN;
const languageItems = () => state.items.filter(item => item.language === state.language);
const recordFor = id => state.items.find(item => item.language === state.language && item.id === id);
const selectedItems = () => state.selected.map(recordFor).filter(item => item && !item.mediaOnly);
const currentOptions = () => ({
  language: state.language, channel: state.channel, length: state.length, guest: ui.guest.value, links: state.links,
});

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[char]);
}

function button(label, action, {primary = false, pressed} = {}) {
  return `<button type="button" class="staffButton${primary ? ' staffPrimary' : ''}" data-action="${action}"${pressed === undefined ? '' : ` aria-pressed="${pressed}"`}>${escapeHtml(label)}</button>`;
}

function showToast(message) {
  ui.toast.textContent = message;
  // Modal dialogs are in the browser's top layer and need their own feedback.
  const openDialog = [ui.clipboard, ui.details, ui.draftDialog].find(dialog => dialog.open);
  if (openDialog) {
    let feedback = openDialog.querySelector('.staffDialogFeedback');
    if (!feedback) {
      feedback = document.createElement('p');
      feedback.className = 'staffDialogFeedback';
      feedback.setAttribute('role', 'status');
      openDialog.append(feedback);
    }
    feedback.textContent = message;
  }
  clearTimeout(showToast.timeout);
  showToast.timeout = setTimeout(() => {
    ui.toast.textContent = '';
    for (const feedback of document.querySelectorAll('.staffDialogFeedback')) feedback.textContent = '';
  }, 2500);
}

async function copy(value, message = text().copied) {
  if (!value.trim()) return;
  try {
    await navigator.clipboard.writeText(value);
    showToast(message);
  } catch {
    ui.clipboardText.value = value;
    if (!ui.clipboard.open) ui.clipboard.showModal();
    ui.clipboardText.select();
  }
}

function saveSettings() {
  const {language, view, channel, length} = state;
  writeStored('localStorage', SETTINGS_KEY, {language, view, channel, length});
}

function saveDraft() {
  drafts[state.language] = {
    selected: state.selected, links: state.links, guest: ui.guest.value,
    body: state.editedBody, subject: state.editedSubject, quote: state.draftQuote, photoId: state.photoId,
  };
  writeStored('sessionStorage', DRAFT_KEY, drafts);
}

function restoreDraft(draft = {}) {
  state.selected = storedIds(draft.selected);
  state.links = draft.links && typeof draft.links === 'object' ? draft.links : {};
  state.editedBody = typeof draft.body === 'string' ? draft.body : null;
  state.editedSubject = typeof draft.subject === 'string' ? draft.subject : null;
  state.photoId = typeof draft.photoId === 'string' ? draft.photoId : '';
  state.draftQuote = emptyQuote();
  for (const key of Object.keys(state.draftQuote)) {
    if (typeof draft.quote?.[key] === 'string') state.draftQuote[key] = draft.quote[key];
  }
  ui.guest.value = typeof draft.guest === 'string' ? draft.guest : '';
}

function renderFormatControl(container) {
  const label = text();
  const formats = {channel: ['whatsapp', 'email'], length: ['short', 'detailed']};
  for (const [format, choices] of Object.entries(formats)) {
    let select = container.querySelector(`[data-format="${format}"]`);
    if (!select) {
      const field = document.createElement('label');
      field.innerHTML = `<span></span><select data-format="${format}">${choices.map(choice => `<option value="${choice}"></option>`).join('')}</select>`;
      container.append(field);
      select = field.querySelector('select');
    }
    select.previousElementSibling.textContent = label[format];
    for (const option of select.options) option.textContent = label[option.value];
    select.value = state[format];
  }
}

function translate() {
  document.documentElement.lang = state.language;
  document.title = `${text().title} | MBW Admin`;
  ui.language.value = state.language;
  ui.search.placeholder = text().searchHint;
  for (const node of document.querySelectorAll('[data-label]')) node.textContent = text()[node.dataset.label];
  for (const node of document.querySelectorAll('[data-aria]')) node.setAttribute('aria-label', text()[node.dataset.aria]);
  syncFormats();
}

function syncFormats() {
  for (const container of document.querySelectorAll('[data-formats]')) renderFormatControl(container);
}

function categoryLabel(item) {
  return Object.hasOwn(text().categories, item.category) ? text().categories[item.category] : item.subject;
}

function syncCategoryFilters() {
  for (const button of categoryButtons) {
    button.setAttribute('aria-pressed', String(button.dataset.category === state.category));
  }
  ui.category.value = quickCategories.has(state.category) ? '' : state.category;
  ui.category.classList.toggle('staffCategorySelectActive', Boolean(ui.category.value));
}

function renderCategories() {
  const label = text();
  const options = new Map(languageItems().map(item => [item.category, categoryLabel(item)]));
  if (state.category && !options.has(state.category)) {
    state.category = '';
    ui.sort.value = state.sort = 'library';
  }
  for (const button of categoryButtons) {
    const key = button.dataset.category;
    button.textContent = key ? label.categories[key] : label.all;
    button.disabled = Boolean(key && !options.has(key));
  }
  const remaining = [...options].filter(([key]) => !quickCategories.has(key))
    .sort((a, b) => a[1].localeCompare(b[1], state.language));
  ui.category.replaceChildren(new Option(label.moreCategoryPrompt, ''), ...remaining.map(([key, name]) => new Option(name, key)));
  ui.category.options[0].disabled = true;
  ui.category.hidden = !remaining.length;
  syncCategoryFilters();
}

function setCategory(category) {
  state.category = category;
  if (category !== 'activities') ui.sort.value = state.sort = 'library';
  syncCategoryFilters();
}

function toggleItem(id, {addOnly = false, quote} = {}) {
  const isSelected = state.selected.includes(id);
  if (isSelected && addOnly) return;
  if (!state.selected.length && quote) state.draftQuote = {...quote};
  state.selected = isSelected ? state.selected.filter(itemId => itemId !== id) : [...state.selected, id];
  if (!state.selected.length) {
    state.draftQuote = emptyQuote();
    state.photoId = '';
  }
  if (!isSelected) remember(id);
  saveDraft();
  renderResults();
  renderDraft();
  if (ui.details.open) renderDetails();
}

function remember(id) {
  recent = [id, ...recent.filter(itemId => itemId !== id)].slice(0, 6);
  writeStored('localStorage', RECENT_KEY, recent);
  renderRecent();
}

function renderRecent() {
  const items = recent.map(recordFor).filter(Boolean);
  byId('staffRecent').hidden = !items.length;
  byId('staffRecentCount').textContent = items.length;
  byId('staffRecentItems').innerHTML = items.map(item => `<div class="staffRecentRow" data-id="${escapeHtml(item.id)}">
    <strong>${escapeHtml(item.title)}</strong>${item.mediaOnly ? button(text().copyImage, 'image') : button(text().copyReply, 'copy')}</div>`).join('')
    + (items.length ? `<div>${button(text().clearRecent, 'clear-recent')}</div>` : '');
}

function itemImage(item) {
  return `<img class="staffItemImage" src="${escapeHtml(item.image)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`;
}

function renderResults() {
  const label = text();
  const active = document.activeElement;
  const focusId = active?.closest('#staffItems [data-id]')?.dataset.id;
  const focusAction = active?.dataset.action;
  const items = languageItems().filter(item => (!state.category || item.category === state.category) && matchesSearch(item, state.query));
  const showBookings = state.sort === 'booked';
  const bookingCounts = showBookings ? state.bookingData?.counts : null;
  const ranked = item => bookingCounts ? activityBookingCount(item, bookingCounts) : 0;
  if (bookingCounts) items.sort((a, b) => ranked(b) - ranked(a));
  ui.bookingMeta.hidden = !showBookings;
  ui.bookingRetry.hidden = !showBookings || state.bookingLoading || Boolean(state.bookingData);
  if (showBookings) {
    const hasRankedActivity = languageItems().some(item => ranked(item) > 0);
    const format = new Intl.DateTimeFormat(state.language, {dateStyle: 'medium', timeZone: 'UTC'});
    ui.bookingStatus.textContent = state.bookingLoading ? label.bookingLoading
      : !state.bookingData ? label.bookingError
        : !hasRankedActivity ? label.bookingEmpty
          : label.bookingPeriod(`${format.format(new Date(state.bookingData.from))} – ${format.format(new Date(state.bookingData.through))}`);
  } else ui.bookingStatus.textContent = '';
  const status = state.loading ? label.loading : state.loadError ? label.loadError : !items.length ? label.noResults : state.cached ? label.cached : '';
  ui.resultsState.textContent = status;
  ui.resultsState.hidden = !status;
  ui.retry.hidden = !state.loadError;
  byId('staffResultCount').textContent = state.loading || state.loadError ? '' : label.count(items.length);
  for (const control of document.querySelectorAll('[data-view]')) control.setAttribute('aria-pressed', String(control.dataset.view === state.view));
  ui.items.dataset.layout = state.view;
  ui.items.innerHTML = items.map(item => {
    const added = !item.mediaOnly && state.selected.includes(item.id);
    const categoryName = categoryLabel(item);
    const topic = !item.mediaOnly && item.topic !== categoryName && !['questions', 'social'].includes(item.category) ? item.topic : '';
    const bookingCount = ranked(item);
    const reference = item.category === 'questions' || item.category === 'social';
    const rate = reference ? '' : item.rateNeedsReview ? label.confirmRate : item.price;
    const shortLines = item.short.split('\n').map(line => line.trim());
    const timing = reference ? '' : shortLines.find(line => line.length <= 85
      && /\b\d+(?:(?::\d{2})?\s*[ap]\.?m\b|(?:\s*[–-]\s*\d+)?\s+(?:hours?|horas?)\b)/i.test(line) && !/[$?]/.test(line));
    const summary = reference ? excerpt(item.short) : excerpt(shortLines.filter(line => line !== timing && excerpt(line) !== item.title
      && !/^\*?(?:price|precio):/i.test(line)
      && !/^(?:What date and group size are you considering\?|¿Qué fecha y cuántas personas tienen en mente\?)$/i.test(line)).join('\n'));
    // This series has a circular illustration on a square canvas.
    const roundArtwork = item.category === 'activities'
      && /\/assets\/images\/pages\/activities\/MBW-Activities-\d+[-_]/i.test(item.image);
    const image = state.view === 'cards' && item.image
      ? `<span class="staffCardMedia${roundArtwork ? ' staffCardMedia--artwork' : ''}">${itemImage(item)}</span>` : '';
    const experience = item.category === 'tours' || item.category === 'activities';
    const icon = experience && window.MBW_PRODUCT_EMOJI?.[item.productCode.split('-')[0]];
    const mobileIcon = icon ? `<span class="staffProductEmoji" aria-hidden="true">${escapeHtml(icon)}</span>` : '';
    const socialLink = item.category === 'social' && item.page
      ? `<a href="${escapeHtml(item.page)}" target="_blank" rel="noopener noreferrer" aria-label="${label.openLink} · ${escapeHtml(item.title)}">${label.openLink} <span aria-hidden="true">↗</span></a>`
      : '';
    return `<li class="staffItem" data-category="${escapeHtml(item.category)}" data-id="${escapeHtml(item.id)}" data-added="${added}">
      <div class="staffItemText">
        <div class="staffItemHeader">
          <div>
            <p class="staffKicker">
              <span class="staffCategoryTag">${escapeHtml(categoryName)}</span>
              ${topic ? `<span>${escapeHtml(topic)}</span>` : ''}
              ${bookingCount ? `<span class="staffBookingCount">${label.bookings(bookingCount)}</span>` : ''}
            </p>
            <h3>${escapeHtml(item.title)}</h3>
          </div>
          ${image}${mobileIcon}
        </div>
        ${rate || timing || socialLink ? `<p class="staffFacts">
          ${rate ? `<span class="staffRate${item.rateNeedsReview ? ' staffRateNeedsReview' : ''}">${escapeHtml(rate)}</span>` : ''}
          ${timing ? `<span>${escapeHtml(excerpt(timing))}</span>` : ''}
          ${socialLink}
        </p>` : ''}
        ${(state.view === 'cards' || reference) && !item.mediaOnly && summary && summary !== item.title ? `<p class="staffCardSummary">${escapeHtml(summary)}</p>` : ''}
      </div>
      <div class="staffItemActions${item.mediaOnly ? ' staffMediaActions' : ''}">
        ${item.mediaOnly
          ? (item.image ? button(label.copyImage, 'image', {primary: true}) : '')
          : button(label.copyReply, 'copy', {primary: true}) + button(added ? label.added : label.add, 'add', {pressed: added})}
        ${button(item.mediaOnly ? label.details : label.previewReply, 'details')}
      </div>
    </li>`;
  }).join('');
  if (focusId && focusAction) {
    const row = [...ui.items.children].find(item => item.dataset.id === focusId);
    row?.querySelector(`[data-action="${focusAction}"]`)?.focus({preventScroll: true});
  }
}

function renderWhatsAppPreview(bubble, value) {
  const nodes = whatsAppPreviewParts(value).map(({element, text}) => {
    if (!element) return document.createTextNode(text);
    const formatted = document.createElement(element);
    formatted.textContent = text;
    return formatted;
  });
  bubble.replaceChildren(...nodes);
}

function quoteRates(items) {
  if (state.cached) return [];
  return items.flatMap(item => {
    const rate = groupRateFor(item, state.length, state.channel);
    return rate ? [{item, rate}] : [];
  });
}

function rateKey(entries) {
  return entries.length ? JSON.stringify(entries.map(({item, rate}) => [item.id, rate])) : '';
}

function confirmedQuote(values, entries) {
  return {...values, confirmed: Boolean(values.rateKey && values.rateKey === rateKey(entries))};
}

function renderQuotePanel(panel, entries, quote) {
  panel.hidden = !entries.length;
  if (!entries.length) return;
  if (!panel.firstElementChild) panel.append(byId('staffQuoteTemplate').content.cloneNode(true));

  const label = text();
  const plural = entries.length > 1;
  for (const node of panel.querySelectorAll('[data-label]')) node.textContent = label[node.dataset.label];
  const confirmation = panel.querySelector('[data-quote-field="confirmed"]');
  confirmation.checked = quote.confirmed;
  confirmation.nextElementSibling.textContent = plural ? label.confirmQuoteRates : label.confirmQuoteRate;
  panel.querySelector('[data-quad-count]').hidden = entries.every(({rate}) => rate.unit !== 'quad');
  for (const key of ['guests', 'quads']) {
    const input = panel.querySelector(`[data-quote-field="${key}"]`);
    if (input.value !== quote[key]) input.value = quote[key];
  }

  const prefix = item => plural ? `${item.title} · ` : '';
  panel.querySelector('.staffQuoteRates').innerHTML = entries.map(({item, rate}) => {
    const unit = rate.unit === 'quad' ? label.quadRate : label.personRate;
    const minimum = rate.minGuests > 1 ? ` · ${label.minimumGuests(rate.minGuests)}` : '';
    return `<li>${escapeHtml(`${prefix(item)}${groupMoney(rate.cents, state.language)} ${unit}${minimum}`)}</li>`;
  }).join('');
  const results = panel.querySelector('.staffQuoteResults');
  results.hidden = !quote.confirmed;
  const messages = quote.confirmed ? entries.map(({item, rate}) => {
    const total = calculateGroupTotal(rate, quote);
    const message = total.problem ? label.quoteProblems[total.problem](rate) : groupTotalText(total, state.language);
    return `<li${total.problem ? ' class="staffQuoteProblem"' : ''}>${escapeHtml(prefix(item) + message)}</li>`;
  }).join('') : '';
  if (results.innerHTML !== messages) results.innerHTML = messages;
}

function isPhotoExperience(item) {
  return item.category === 'tours' || item.category === 'activities';
}

function photosFor(items) {
  return (approvedPhotos || []).filter(photo => items.some(item =>
    isPhotoExperience(item) && (photo.items.includes(item.id) || photo.products.includes(item.productCode))));
}

function photoUrl(id) {
  return `${APPROVED_PHOTOS_URL}?id=${encodeURIComponent(id)}`;
}

function loadApprovedPhotos() {
  if (!photoCatalogRequest) {
    approvedPhotos ??= null;
    photoCatalogRequest = (async () => {
      try {
        const response = await fetch(APPROVED_PHOTOS_URL, {cache: 'no-store', signal: AbortSignal.timeout(22000)});
        if (!response.ok) throw new Error('Approved photos unavailable');
        const {photos} = await response.json();
        if (!Array.isArray(photos)) throw new Error('Invalid photo catalog');
        approvedPhotos = photos;
      } catch {
        approvedPhotos = null;
      } finally {
        photoCatalogRequest = null;
        renderDraftPhoto();
      }
    })();
  }
  return photoCatalogRequest;
}

function clearAttachment() {
  draftAttachment?.controller.abort();
  if (draftAttachment?.url) URL.revokeObjectURL(draftAttachment.url);
  draftAttachment = null;
}

async function prepareAttachment(id) {
  clearAttachment();
  const attachment = {id, controller: new AbortController()};
  draftAttachment = attachment;
  try {
    const response = await fetch(photoUrl(id), {cache: 'no-store', signal: attachment.controller.signal});
    if (!response.ok || response.headers.get('content-type') !== 'image/jpeg') throw new Error('Photo unavailable');
    const blob = await response.blob();
    if (draftAttachment !== attachment) return;
    attachment.file = new File([blob], 'mbw-tour-photo.jpg', {type: 'image/jpeg'});
    attachment.url = URL.createObjectURL(blob);
  } catch {
    attachment.failed = true;
  } finally {
    if (draftAttachment === attachment) renderDraftPhoto();
  }
}

function renderDraftPhoto() {
  const label = text();
  const items = selectedItems();
  const section = byId('staffDraftPhoto');
  section.hidden = state.channel !== 'whatsapp' || !items.some(isPhotoExperience);
  const photo = section.hidden ? null : photosFor(items).find(entry => entry.id === state.photoId);
  if (!section.hidden && state.photoId && approvedPhotos === undefined) void loadApprovedPhotos();
  if (!section.hidden && state.photoId && approvedPhotos && !photo) {
    state.photoId = '';
    saveDraft();
  }
  if (photo && draftAttachment?.id !== photo.id) void prepareAttachment(photo.id);
  if (!photo && draftAttachment) clearAttachment();

  const image = byId('staffDraftPhotoPreview');
  const name = byId('staffDraftPhotoName');
  image.hidden = !draftAttachment?.url;
  if (image.hidden) image.removeAttribute('src');
  else if (image.getAttribute('src') !== draftAttachment.url) image.src = draftAttachment.url;
  image.alt = name.textContent = photo?.title[state.language] || '';
  name.hidden = !photo;
  byId('chooseDraftPhoto').textContent = photo ? label.replacePhoto : label.choosePhoto;
  byId('removeDraftPhoto').hidden = !photo;

  const download = byId('downloadDraftPhoto');
  download.hidden = !draftAttachment?.url;
  if (!download.hidden) download.href = draftAttachment.url;
  else download.removeAttribute('href');
  download.download = 'mbw-tour-photo.jpg';

  const share = byId('shareDraftPhoto');
  const shareable = Boolean(draftAttachment?.file && navigator.canShare?.({files: [draftAttachment.file]}));
  share.hidden = !shareable;
  share.disabled = !ui.body.value.trim();
  byId('copyDraft').textContent = photo ? label.copyReplyText
    : state.channel === 'email' ? label.copyEmail : label.copyWhatsApp;
  byId('openWhatsApp').textContent = photo ? label.openWhatsAppText : label.openWhatsApp;
  const note = byId('staffPhotoNote');
  note.hidden = !photo;
  const message = !photo ? '' : draftAttachment?.failed ? label.photoFailed
    : !draftAttachment?.file ? label.photoLoading : shareable ? label.photoShareNote : label.photoAttachNote;
  if (note.textContent !== message) note.textContent = message;
}

async function openPhotoPicker(item) {
  const picker = {item, opener: document.activeElement};
  photoPicker = picker;
  if (!ui.photoDialog.open) ui.photoDialog.showModal();
  ui.photoItems.replaceChildren();
  ui.photoStatus.textContent = text().photosLoading;
  byId('retryStaffPhotos').hidden = true;
  await loadApprovedPhotos();
  if (photoPicker !== picker || !ui.photoDialog.open) return;

  const photos = photosFor(item ? [item] : selectedItems());
  ui.photoStatus.textContent = approvedPhotos ? (photos.length ? '' : text().photosEmpty) : text().photosFailed;
  byId('retryStaffPhotos').hidden = Boolean(approvedPhotos);
  ui.photoItems.innerHTML = photos.map(photo => {
    const title = escapeHtml(photo.title[state.language]);
    return `<li><button class="staffButton staffPhotoOption" type="button" data-photo-id="${escapeHtml(photo.id)}" aria-pressed="${photo.id === state.photoId}">
      <img src="${escapeHtml(photoUrl(photo.id))}" alt="" loading="lazy" decoding="async"><span>${title}</span>
    </button></li>`;
  }).join('');
}

function selectDraftPhoto(id) {
  const item = photoPicker?.item;
  if (!photosFor(item ? [item] : selectedItems()).some(photo => photo.id === id)) return;
  if (item) toggleItem(item.id, {addOnly: true, quote: state.itemQuote});
  if (draftAttachment?.failed) clearAttachment();
  state.photoId = id;
  saveDraft();
  renderDraftPhoto();
  ui.photoDialog.close();
  if (item && ui.details.open) ui.details.close();
  if (item && mobile.matches) openMobileDraft();
}

function renderDraft() {
  const label = text();
  const items = selectedItems();
  const rates = state.editedBody === null ? quoteRates(items) : [];
  const quote = confirmedQuote(state.draftQuote, rates);
  const generated = buildGuestReply(items, {...currentOptions(), quote});
  const hasDraft = items.length > 0 || Boolean(state.editedBody);
  const edited = state.editedBody !== null || state.editedSubject !== null;
  const isEmail = state.channel === 'email';
  const active = document.activeElement;
  const itemFocus = active?.closest('#staffDraftItems [data-id]')?.dataset.id;
  const linkFocus = active?.dataset.link;

  byId('staffMobileBar').hidden = !hasDraft;
  byId('staffEmptyDraft').hidden = hasDraft;
  byId('staffComposerBody').hidden = !hasDraft;
  byId('staffDraftCount').textContent = String(items.length);
  ui.openDraft.textContent = `${label.draftCount} (${items.length})`;
  byId('staffEmailSubject').hidden = !isEmail;
  byId('openWhatsApp').hidden = isEmail;
  byId('openWhatsAppWorkspace').hidden = isEmail;
  byId('copyDraft').textContent = isEmail ? label.copyEmail : label.copyWhatsApp;
  renderQuotePanel(ui.draftQuote, rates, quote);
  const body = state.editedBody ?? generated.body;
  const subject = state.editedSubject ?? generated.subject;
  if (ui.body.value !== body) ui.body.value = body;
  renderDraftPhoto();
  ui.draftPreview.hidden = isEmail || !ui.body.value.trim();
  renderWhatsAppPreview(ui.draftBubble, ui.draftPreview.hidden ? '' : ui.body.value);
  if (ui.subject.value !== subject) ui.subject.value = subject;
  byId('copyDraft').disabled = !ui.body.value.trim();
  byId('openWhatsApp').disabled = !ui.body.value.trim();
  byId('openWhatsAppWorkspace').disabled = !ui.body.value.trim();
  byId('copySubject').disabled = !ui.subject.value.trim();
  byId('rebuildDraft').hidden = !edited;
  ui.notice.hidden = !edited;
  ui.notice.textContent = edited ? label.edited : '';
  byId('staffDraftItems').innerHTML = items.map(item => {
    const options = Object.hasOwn(state.links, item.id) ? state.links[item.id] || {} : {};
    const toggle = (key, name, checked) => `<label><input type="checkbox" data-link="${key}" ${checked ? 'checked' : ''}> ${escapeHtml(name)}</label>`;
    return `<li class="staffDraftRow" data-category="${escapeHtml(item.category)}" data-id="${escapeHtml(item.id)}">
      <div><strong>${escapeHtml(item.title)}</strong><div class="staffLinkOptions">
        ${item.page ? toggle('page', item.category === 'social' ? label.link : label.page, options.page !== false) : ''}
        ${item.video ? toggle('video', label.video, options.video === true) : ''}
      </div></div>
      ${button(label.remove, 'remove')}
    </li>`;
  }).join('');
  if (itemFocus && linkFocus) {
    const row = [...byId('staffDraftItems').children].find(item => item.dataset.id === itemFocus);
    row?.querySelector(`[data-link="${linkFocus}"]`)?.focus({preventScroll: true});
  }
}

function renderDetails() {
  const item = recordFor(state.detailsId);
  if (!item) return;
  const label = text();
  byId('staffDetailTitle').textContent = item.title;
  if (item.mediaOnly) {
    ui.detailsBody.innerHTML = item.image
      ? `<div class="staffImagePreview">${itemImage(item)}</div>${button(label.copyImage, 'image', {primary: true})}`
      : `<p class="staffState">${label.noResults}</p>`;
    return;
  }
  const facts = [
    item.price ? [label.rate, escapeHtml(item.price)] : null,
    item.updated ? [label.updated, escapeHtml(item.updated)] : null,
    ...[['page', item.page], ['video', item.video]].filter(([, url]) => url)
      .map(([type, url]) => [type === 'page' && item.category === 'social' ? label.link : label[type], `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(url)}</a>`]),
  ].filter(Boolean);
  const isEmail = state.channel === 'email';
  const selected = state.selected.includes(item.id);
  const internal = item.staffNotes
    ? `<details class="staffInternal"><summary>${label.staffNotes}</summary><p class="staffInternalNote">${escapeHtml(item.staffNotes)}</p></details>` : '';
  ui.detailsBody.innerHTML = `
    <div class="staffFormats" data-formats></div>
    <div id="staffItemQuote" hidden></div>
    <section class="staffPreviewSection" aria-labelledby="staffItemPreviewHeading">
      <h3 id="staffItemPreviewHeading">${isEmail ? label.guestPreview : label.whatsAppPreview}</h3>
      ${isEmail ? '<p class="staffGuestPreview"></p>'
        : '<div class="staffMessageStage"><p class="staffMessageBubble" dir="auto"></p></div>'}
    </section>
    <div class="staffDetailActions">
      ${button(label.copyReply, 'copy', {primary: true})}
      ${isEmail ? button(label.copySubject, 'subject') : ''}
      ${button(selected ? label.added : label.add, 'add', {pressed: selected})}
      ${!isEmail && isPhotoExperience(item) ? button(label.choosePhoto, 'choose-photo') : ''}
    </div>
    ${item.rateNeedsReview ? `<p class="staffNotice">${label.rateReview}</p>` : ''}
    <dl class="staffDetailFacts">${facts.map(([name, value]) => `<div><dt>${name}</dt><dd>${value}</dd></div>`).join('')}</dl>
    ${item.image ? `<section><h3>${label.image}</h3><div class="staffImagePreview">${itemImage(item)}</div>${button(label.copyImage, 'image')}</section>` : ''}
    ${internal}`;
  renderFormatControl(ui.detailsBody.querySelector('[data-formats]'));
  renderItemReply(item);
}

function renderItemReply(item) {
  const rates = quoteRates([item]);
  const quote = confirmedQuote(state.itemQuote, rates);
  renderQuotePanel(byId('staffItemQuote'), rates, quote);
  const {body} = replyForItem(item, quote);
  if (state.channel === 'email') ui.detailsBody.querySelector('.staffGuestPreview').textContent = body;
  else renderWhatsAppPreview(ui.detailsBody.querySelector('.staffMessageBubble'), body);
}

function openItem(id) {
  state.detailsId = id;
  state.itemQuote = emptyQuote();
  renderDetails();
  ui.details.showModal();
  ui.detailsBody.scrollTop = 0;
  remember(id);
}

function replyForItem(item, quote) {
  return buildGuestReply([item], {...currentOptions(), guest: '', links: {}, quote});
}

function copyItem(item, quote) {
  copy(replyForItem(item, quote).body, text().savedReply);
  remember(item.id);
}

function changeLanguage(language) {
  if (state.language === language) return;
  const previous = selectedItems();
  saveDraft();
  state.language = language;
  let missing = false;
  if (drafts[language]) {
    restoreDraft(drafts[language]);
  } else {
    const translations = previous.map(item => {
      const match = item.translationKey && languageItems().find(candidate => candidate.translationKey === item.translationKey);
      return [item, match];
    });
    const matched = translations.filter(([, item]) => item);
    missing = matched.length !== previous.length;
    restoreDraft({
      selected: matched.map(([, item]) => item.id), guest: ui.guest.value,
      links: Object.fromEntries(matched.map(([old, item]) => [item.id, state.links[old.id] || {}])),
      quote: {...state.draftQuote, rateKey: ''},
      photoId: state.photoId,
    });
  }
  saveSettings();
  saveDraft();
  translate();
  renderCategories();
  renderRecent();
  renderResults();
  renderDraft();
  if (missing) showToast(text().missingTranslations);
}

async function loadBookingCounts() {
  if (state.bookingLoading) return;
  state.bookingLoading = true;
  renderResults();
  try {
    const response = await fetch('/api/admin/staff-activity-bookings', {cache: 'no-store', signal: AbortSignal.timeout(17000)});
    if (!response.ok) throw new Error('Activity booking counts unavailable');
    const data = await response.json();
    const isDay = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
      && Number.isFinite(Date.parse(value));
    if (!isDay(data.from) || !isDay(data.through) || !data.counts || Array.isArray(data.counts)
      || typeof data.counts !== 'object' || Object.values(data.counts).some(n => !Number.isSafeInteger(n) || n < 1)) {
      throw new Error('Invalid activity booking counts');
    }
    state.bookingData = data;
  } catch {
    state.bookingData = null;
  } finally {
    state.bookingLoading = false;
    renderResults();
  }
}

async function requestLibrary(url) {
  const response = await fetch(url, {cache: 'no-store', signal: AbortSignal.timeout(10000)});
  if (!response.ok) throw new Error('Staff content unavailable');
  const items = normalizeLibrary(await response.json());
  if (!items.length) throw new Error('Staff content empty');
  return items;
}

async function loadLibrary() {
  state.loading = true;
  state.loadError = false;
  renderResults();
  try {
    state.items = await requestLibrary(FEED_URL);
    state.cached = false;
  } catch {
    try {
      state.items = await requestLibrary(FALLBACK_URL);
      state.cached = true;
    } catch {
      state.loadError = true;
    }
  }
  state.loading = false;
  renderCategories();
  renderRecent();
  renderResults();
  renderDraft();
}

function closeDraft() {
  if (ui.draftDialog.open) ui.draftDialog.close();
}

ui.draftDialog.addEventListener('close', () => {
  ui.desktopDraft.append(ui.composer);
  if (mobile.matches && !byId('staffMobileBar').hidden) ui.openDraft.focus({preventScroll: true});
});
mobile.addEventListener('change', () => { if (!mobile.matches) closeDraft(); });

function openMobileDraft() {
  if (ui.draftDialog.open) return;
  ui.draftDialog.append(ui.composer);
  ui.draftDialog.showModal();
  byId('closeDraft').focus();
}

ui.openDraft.addEventListener('click', openMobileDraft);
byId('chooseDraftPhoto').addEventListener('click', () => void openPhotoPicker());
byId('closeStaffPhotos').addEventListener('click', () => ui.photoDialog.close());
byId('retryStaffPhotos').addEventListener('click', () => void openPhotoPicker(photoPicker?.item));
ui.photoDialog.addEventListener('close', () => {
  if (photoPicker?.opener?.isConnected && (!photoPicker.item || ui.details.open)) {
    photoPicker.opener.focus({preventScroll: true});
  }
  photoPicker = null;
});
byId('removeDraftPhoto').addEventListener('click', () => {
  state.photoId = '';
  saveDraft();
  renderDraftPhoto();
  byId('chooseDraftPhoto').focus({preventScroll: true});
});
byId('shareDraftPhoto').addEventListener('click', async () => {
  if (!draftAttachment?.file || !ui.body.value.trim()) return;
  try {
    await navigator.share({files: [draftAttachment.file], text: ui.body.value});
  } catch (error) {
    if (error.name !== 'AbortError') byId('staffPhotoNote').textContent = text().photoShareFailed;
  }
});
byId('closeDraft').addEventListener('click', closeDraft);
byId('closeDetails').addEventListener('click', () => ui.details.close());
ui.details.addEventListener('close', () => {
  ui.details.querySelector('.staffDialogFeedback')?.remove();
  const row = [...ui.items.children].find(item => item.dataset.id === state.detailsId);
  row?.querySelector('[data-action="details"]')?.focus({preventScroll: true});
  state.detailsId = '';
});
byId('closeClipboard').addEventListener('click', () => ui.clipboard.close());
ui.clipboard.addEventListener('close', () => { ui.clipboardText.value = ''; });
byId('copyBooking').addEventListener('click', () => copy(state.language === 'es'
  ? 'https://mindobirdwatching.com/es/reservar-tour/' : 'https://mindobirdwatching.com/book-tour/'));
ui.retry.addEventListener('click', loadLibrary);
document.querySelector('.staffLibrary').addEventListener('error', event => {
  if (event.target instanceof HTMLImageElement && event.target.classList.contains('staffItemImage')) event.target.hidden = true;
}, true);
ui.search.addEventListener('input', () => { state.query = ui.search.value; renderResults(); });
ui.category.addEventListener('change', () => {
  setCategory(ui.category.value);
  renderResults();
});
ui.categoryFilters.addEventListener('click', event => {
  const button = event.target.closest('button[data-category]');
  if (!button) return;
  setCategory(button.dataset.category);
  renderResults();
});
ui.sort.addEventListener('change', () => {
  state.sort = ui.sort.value;
  if (state.sort === 'booked') {
    setCategory('activities');
    if (!state.bookingData) void loadBookingCounts();
  }
  renderResults();
});
ui.bookingRetry.addEventListener('click', loadBookingCounts);
ui.language.addEventListener('change', () => changeLanguage(ui.language.value));

document.querySelector('.staffLibrary').addEventListener('click', event => {
  const target = event.target.closest('button');
  if (!target) return;
  if (target.dataset.photoId) {
    selectDraftPhoto(target.dataset.photoId);
    return;
  }
  if (target.dataset.view) {
    state.view = target.dataset.view;
    saveSettings();
    renderResults();
  }
  const action = target.dataset.action;
  if (action === 'clear-recent') {
    recent = [];
    writeStored('localStorage', RECENT_KEY, recent);
    renderRecent();
    ui.search.focus({preventScroll: true});
    return;
  }
  const item = recordFor(target.closest('[data-id]')?.dataset.id || state.detailsId);
  if (!item) return;
  const itemQuote = target.closest('#staffDetailBody') ? state.itemQuote : undefined;
  if (action === 'copy') copyItem(item, itemQuote && confirmedQuote(itemQuote, quoteRates([item])));
  if (action === 'details') openItem(item.id);
  if (action === 'choose-photo') void openPhotoPicker(item);
  if (action === 'image') { copy(item.image); remember(item.id); }
  if (action === 'subject') copy(replyForItem(item).subject);
  if (action === 'add' || action === 'remove') {
    toggleItem(item.id, {quote: itemQuote});
    if (action === 'remove') {
      const next = byId('staffDraftItems').querySelector('[data-action="remove"]');
      if (next) next.focus({preventScroll: true});
      else if (state.editedBody) ui.body.focus({preventScroll: true});
      else closeDraft();
    }
    if (ui.details.open) ui.detailsBody.querySelector('[data-action="add"]')?.focus({preventScroll: true});
  }
});

document.querySelector('.staffLibrary').addEventListener('change', event => {
  const target = event.target;
  if (target.dataset.format) {
    const format = target.dataset.format;
    state[format] = target.value;
    saveSettings();
    saveDraft();
    syncFormats();
    renderDraft();
    if (ui.details.open) {
      renderDetails();
      ui.detailsBody.querySelector(`[data-format="${format}"]`)?.focus({preventScroll: true});
    }
  }
  if (target.dataset.link) {
    const id = target.closest('[data-id]').dataset.id;
    state.links = {...state.links, [id]: {...state.links[id], [target.dataset.link]: target.checked}};
    saveDraft();
    renderDraft();
  }
});

document.querySelector('.staffLibrary').addEventListener('input', event => {
  const {target} = event;
  const field = target.dataset.quoteField;
  if (!field) return;
  const item = target.closest('#staffItemQuote') ? recordFor(state.detailsId) : null;
  const values = item ? state.itemQuote : state.draftQuote;
  if (field === 'confirmed') values.rateKey = target.checked ? rateKey(quoteRates(item ? [item] : selectedItems())) : '';
  else values[field] = target.value;
  if (item) renderItemReply(item);
  else { saveDraft(); renderDraft(); }
});

ui.guest.addEventListener('input', () => { saveDraft(); renderDraft(); });
ui.body.addEventListener('input', () => { state.editedBody = ui.body.value; saveDraft(); renderDraft(); });
ui.subject.addEventListener('input', () => { state.editedSubject = ui.subject.value; saveDraft(); renderDraft(); });
byId('copyDraft').addEventListener('click', () => copy(ui.body.value));
byId('copySubject').addEventListener('click', () => copy(ui.subject.value));
byId('openWhatsAppWorkspace').addEventListener('click', () => {
  if (state.channel !== 'whatsapp' || !ui.body.value.trim()) return;
  const label = text();
  if (ui.body.value.length > WHATSAPP_REPLY_LIMIT) return showToast(label.workspaceTooLong);
  try {
    saveDraft();
    saveStaffHandoff(sessionStorage, {
      reply: ui.body.value, language: state.language, photoId: state.photoId,
      photoName: byId('staffDraftPhotoName').textContent,
    });
    location.assign(STAFF_WHATSAPP_HANDOFF_PATH);
  } catch {
    showToast(label.workspaceUnavailable);
  }
});
byId('openWhatsApp').addEventListener('click', () => {
  if (ui.body.value.trim()) window.open(`https://wa.me/?text=${encodeURIComponent(ui.body.value)}`, '_blank', 'noopener,noreferrer');
});
byId('clearDraft').addEventListener('click', () => {
  restoreDraft();
  saveDraft();
  renderResults();
  renderDraft();
  closeDraft();
  if (!mobile.matches) ui.search.focus({preventScroll: true});
});
byId('rebuildDraft').addEventListener('click', () => {
  state.editedBody = null;
  state.editedSubject = null;
  saveDraft();
  renderDraft();
  ui.body.focus({preventScroll: true});
});
restoreDraft(drafts[state.language]);
translate();
renderCategories();
loadLibrary();
