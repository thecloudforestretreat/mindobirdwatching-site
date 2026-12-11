import {STAFF_WHATSAPP_PHOTOS} from '../../lib/staff-whatsapp-photos.mjs';

const ADMIN_ORIGIN = 'https://admin.mindobirdwatching.com';
const MEDIA_PHOTOS = 'https://n8n.mindobirdwatching.com/media-delivery/staff-photos';
const privateHeaders = {'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff'};

// The shared Admin middleware verifies the signed staff identity.
export async function onRequestGet({request, env}) {
  const url = new URL(request.url);
  if (url.origin !== ADMIN_ORIGIN) return new Response(null, {status: 404, headers: privateHeaders});
  const id = url.searchParams.get('id');
  if (id !== null && !STAFF_WHATSAPP_PHOTOS.some(photo => photo.id === id)) {
    return new Response(null, {status: 404, headers: privateHeaders});
  }
  try {
    if (!env.MBW_MEDIA_DELIVERY_KEY) throw new Error('Photo service unavailable');
    const response = await fetch(id ? `${MEDIA_PHOTOS}/${id}` : MEDIA_PHOTOS, {
      method: 'POST',
      headers: {'x-mbw-media-key': env.MBW_MEDIA_DELIVERY_KEY, 'user-agent': 'MBW-Staff-Info/1.0'},
      redirect: 'manual',
      signal: AbortSignal.timeout(20000),
    });
    if (id && response.status === 404) return new Response(null, {status: 404, headers: privateHeaders});
    if (!response.ok) throw new Error('Photo service unavailable');
    if (id) {
      const length = Number(response.headers.get('content-length'));
      if (response.headers.get('content-type') !== 'image/jpeg' || !length || length > 4 * 1024 * 1024) {
        throw new Error('Invalid photo');
      }
      return new Response(response.body, {
        headers: {...privateHeaders, 'Content-Type': 'image/jpeg', 'Content-Length': String(length)},
      });
    }
    const {ids} = await response.json();
    if (!Array.isArray(ids)) throw new Error('Invalid photo catalog');
    return Response.json({photos: STAFF_WHATSAPP_PHOTOS.filter(photo => ids.includes(photo.id))}, {headers: privateHeaders});
  } catch {
    return Response.json({error: 'Approved photos unavailable'}, {status: 503, headers: privateHeaders});
  }
}
