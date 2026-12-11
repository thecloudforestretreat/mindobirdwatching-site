export const WHATSAPP_REPLY_LIMIT = 4000;
export const WHATSAPP_CAPTION_LIMIT = 1024;
export const STAFF_WHATSAPP_HANDOFF_PATH = '/whatsapp-staging/?from=staff-info';
const KEY = 'mbwStaffWhatsAppHandoff';
const TTL = 30 * 60 * 1000;
const PHOTO_ID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export function createStaffHandoff({reply, language, photoId = '', photoName = ''}, now = Date.now()) {
  if (typeof reply !== 'string' || !reply.trim() || reply.length > WHATSAPP_REPLY_LIMIT) {
    throw new RangeError('Invalid reply length');
  }
  if (!['en', 'es'].includes(language) || (photoId && !PHOTO_ID.test(photoId))) {
    throw new TypeError('Invalid draft');
  }
  return {
    reply, language, photoId, photoName: photoId ? String(photoName).slice(0, 200) : '',
    expires: now + TTL,
  };
}

export function saveStaffHandoff(storage, draft) {
  storage.setItem(KEY, JSON.stringify(createStaffHandoff(draft)));
}

export function readStaffHandoff(storage, now = Date.now()) {
  try {
    const data = JSON.parse(storage.getItem(KEY));
    if (!data || !Number.isFinite(data.expires) || data.expires <= now || data.expires > now + TTL) return null;
    return createStaffHandoff(data, data.expires - TTL);
  } catch {
    return null;
  }
}

export function clearStaffHandoff(storage) {
  try { storage.removeItem(KEY); } catch { /* The draft will expire. */ }
}

export function splitStaffHandoff({reply, photoId}) {
  const fitsCaption = photoId && reply.length <= WHATSAPP_CAPTION_LIMIT;
  return {reply: fitsCaption ? '' : reply, caption: fitsCaption ? reply : ''};
}

export async function fetchStaffHandoffPhoto(id) {
  if (!PHOTO_ID.test(id)) throw new TypeError('Invalid approved photo');
  const url = '/api/admin/staff-photos?' + new URLSearchParams({id});
  const response = await fetch(url, {cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(22000)});
  if (!response.ok || response.headers.get('content-type') !== 'image/jpeg') throw new Error('Photo unavailable');
  const blob = await response.blob();
  if (!blob.size || blob.size > 4 * 1024 * 1024) throw new Error('Photo unavailable');
  return new File([blob], 'mbw-tour-photo.jpg', {type: 'image/jpeg'});
}
