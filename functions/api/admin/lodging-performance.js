import { partnerLocations } from '../../../admin/assets/js/lodging-performance-model.mjs';
import { authorize } from '../whatsapp/index.js';
import { lodgingPerformance, lodgingPeriod, lodgingSheetCall } from '../../lib/lodging-performance.mjs';

const reply = (body, status = 200) => Response.json(body, {
  status, headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow' },
});

export async function onRequestGet({ request, env }) {
  const denied = await authorize(request);
  if (denied) return denied;
  const month = new URL(request.url).searchParams.get('month');
  const period = lodgingPeriod(month);
  if (!period) return reply({ ok: false, error: 'Choose a valid month.' }, 400);
  return reply(await lodgingPerformance(env, period));
}

export async function onRequestPatch({ request, env }) {
  const denied = await authorize(request);
  if (denied) return denied;
  if (request.headers.get('Origin') !== new URL(request.url).origin) {
    return reply({ ok: false, error: 'Open the Recommendations dashboard to save changes.' }, 403);
  }
  if (!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type') || '')) {
    return reply({ ok: false, error: 'Expected a JSON request.' }, 415);
  }
  if (Number(request.headers.get('Content-Length')) > 1024) {
    return reply({ ok: false, error: 'Preferred update is too large.' }, 413);
  }
  let body;
  try {
    const raw = await request.text();
    if (raw.length > 1024) return reply({ ok: false, error: 'Preferred update is too large.' }, 413);
    body = JSON.parse(raw);
  } catch {
    return reply({ ok: false, error: 'Preferred update is invalid.' }, 400);
  }
  const locationId = partnerLocations.get(body?.partnerId);
  if (!locationId || typeof body?.preferred !== 'boolean') {
    return reply({ ok: false, error: 'Choose a partner connected to the sheet.' }, 400);
  }
  try {
    const result = await lodgingSheetCall(env, { action: 'set_preferred', location_id: locationId, preferred: body.preferred });
    if (result.location_id !== locationId || result.preferred !== body.preferred) throw new Error('unverified_preferred_write');
    return reply({ ok: true, partnerId: body.partnerId, preferred: result.preferred });
  } catch {
    return reply({ ok: false, error: 'The partner sheet did not confirm the change. Refresh before retrying.' }, 503);
  }
}
