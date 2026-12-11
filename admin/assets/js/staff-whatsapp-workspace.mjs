import {clearStaffHandoff, fetchStaffHandoffPhoto, readStaffHandoff, splitStaffHandoff} from './staff-whatsapp-handoff.mjs?v=20261211-workspace';

const COPY = {
  en: {
    title: 'Staff Info draft', recipient: 'Test conversation', choose: 'Choose a conversation',
    import: 'Use this draft', back: 'Back to Staff Info', close: 'Close',
    test: 'Review the reply before adding it to a test conversation.',
    caption: 'The reply will go into the photo caption.',
    long: 'The reply is too long for a caption. It will go into the reply field and the photo will be attached separately.',
    photoUnavailable: 'The approved photo is unavailable. Retry or return to Staff Info to remove or replace it.',
    noDraft: 'This handoff expired or is unavailable. Open it again from Staff Info.',
    ready: 'Staff Info draft added for review.',
    busy: 'Preparing draft…',
    conflict: 'This conversation already has an image draft. Choose another conversation or review the existing draft first.',
    changed: 'The conversation, staff profile, or image draft changed. Review it and try again.',
    owner: 'Take over this test conversation before using a text draft, or choose a conversation you own.',
    tooLong: 'The combined reply exceeds 4,000 characters. Shorten the existing draft first.',
    offline: 'Connect the shared test inbox and try again.',
  },
  es: {
    title: 'Borrador de la biblioteca', recipient: 'Conversación de prueba', choose: 'Elige una conversación',
    import: 'Usar este borrador', back: 'Volver a la biblioteca', close: 'Cerrar',
    test: 'Revisa la respuesta antes de añadirla a una conversación de prueba.',
    caption: 'La respuesta quedará como texto de la foto.',
    long: 'La respuesta es demasiado larga para el texto de la foto. Se añadirá al campo de respuesta y la foto quedará como adjunto aparte.',
    photoUnavailable: 'La foto aprobada no está disponible. Reintenta o vuelve a la biblioteca para quitarla o cambiarla.',
    noDraft: 'El borrador caducó o no está disponible. Vuelve a abrirlo desde la biblioteca.',
    ready: 'Borrador de la biblioteca añadido para revisión.',
    busy: 'Preparando el borrador…',
    conflict: 'Esta conversación ya tiene un borrador con imágenes. Elige otra conversación o revisa el borrador existente.',
    changed: 'La conversación, el perfil o el borrador con imágenes cambió. Revísalo y vuelve a intentarlo.',
    owner: 'Asígnate esta conversación de prueba antes de usar un borrador de texto o elige una que ya tengas asignada.',
    tooLong: 'La respuesta combinada supera los 4.000 caracteres. Acorta primero el borrador existente.',
    offline: 'Abre la bandeja de prueba compartida y vuelve a intentarlo.',
  },
};

export function mountStaffWhatsAppHandoff({threads, apply, notice}) {
  const transfer = readStaffHandoff(sessionStorage);
  const language = transfer?.language || document.documentElement.lang;
  const labels = COPY[language] || COPY.en;
  if (!transfer) {
    notice(labels.noDraft);
    return;
  }
  const dialog = document.createElement('dialog');
  dialog.className = 'staffWaHandoff';
  dialog.lang = language;
  dialog.setAttribute('aria-labelledby', 'staffWaHandoffTitle');
  // The dialog structure is static. Draft text and names are assigned as text.
  dialog.innerHTML = `
    <form>
      <h2 id="staffWaHandoffTitle"></h2>
      <p data-intro></p>
      <p data-placement hidden></p>
      <div class="staffWaHandoffPreview">
        <img hidden>
        <p data-reply></p>
      </div>
      <label><span data-recipient></span><select required></select></label>
      <p role="status" data-feedback></p>
      <div class="staffWaHandoffActions">
        <button type="submit" class="primary"></button>
        <a href="/staff-info/"></a>
        <button type="button" data-close></button>
      </div>
    </form>`;
  const field = selector => dialog.querySelector(selector);
  field('h2').textContent = labels.title;
  field('[data-intro]').textContent = labels.test;
  field('[data-reply]').textContent = transfer.reply;
  field('[data-recipient]').textContent = labels.recipient;
  field('button[type="submit"]').textContent = labels.import;
  field('a').textContent = labels.back;
  field('[data-close]').textContent = labels.close;
  const form = field('form');
  const choose = field('select');
  const submit = field('button[type="submit"]');
  const feedback = field('[data-feedback]');
  const img = field('img');
  const initialOption = new Option(labels.choose, '', true, true);
  initialOption.disabled = true;
  choose.append(initialOption, ...threads().map(thread => new Option(thread.name, thread.id)));
  const {reply, caption} = splitStaffHandoff(transfer);
  let previewUrl;
  if (transfer.photoId) {
    field('[data-placement]').textContent = caption ? labels.caption : labels.long;
    field('[data-placement]').hidden = false;
  }

  async function preparePhoto() {
    try {
      const picked = await fetchStaffHandoffPhoto(transfer.photoId);
      if (!dialog.open) return null;
      if (!previewUrl) {
        previewUrl = URL.createObjectURL(picked);
        img.src = previewUrl;
        img.alt = transfer.photoName;
        img.hidden = false;
      }
      return picked;
    } catch {
      if (dialog.open) feedback.textContent = labels.photoUnavailable;
      return null;
    }
  }

  field('[data-close]').onclick = () => dialog.close();
  dialog.addEventListener('close', () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    dialog.remove();
  }, {once: true});
  dialog.addEventListener('cancel', event => { if (submit.disabled) event.preventDefault(); });
  form.onsubmit = async event => {
    event.preventDefault();
    if (submit.disabled) return;
    if (readStaffHandoff(sessionStorage)?.expires !== transfer.expires) {
      feedback.textContent = labels.noDraft;
      return;
    }
    const thread = choose.value;
    submit.disabled = choose.disabled = field('[data-close]').disabled = true;
    feedback.textContent = labels.busy;
    try {
      // Recheck approval immediately before importing, even when the preview
      // was already loaded. The photo route denies withdrawn album assets.
      const file = transfer.photoId ? await preparePhoto() : null;
      if (transfer.photoId && !file) return;
      await apply({thread, reply, caption, file}, labels);
      clearStaffHandoff(sessionStorage);
      dialog.close();
      notice(labels.ready);
    } catch (error) {
      feedback.textContent = error.message;
    } finally {
      submit.disabled = choose.disabled = field('[data-close]').disabled = false;
    }
  };

  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = new URL('../css/staff-whatsapp-workspace.css?v=20261211-workspace', import.meta.url);
  document.head.append(css);
  document.body.append(dialog);
  dialog.showModal();
  if (transfer.photoId) void preparePhoto();
}
