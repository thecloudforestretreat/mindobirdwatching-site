import { authorize } from '../whatsapp/index.js';
import { lodgingPartners } from '../../../admin/assets/js/lodging-performance-model.mjs';
import { changeLodgingStay, listLodgingStays, saveConfirmedStay, stayInput } from '../../lib/lodging-stays.mjs';

const reply = (data, status = 200) => Response.json(data, {
  status, headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow' },
});

export async function onRequestGet({ request, env }) {
  const denied = await authorize(request);
  if (denied) return denied;
  const query = new URL(request.url).searchParams;
  const page = Number(query.get('page') || 1);
  const status = query.get('status') || '';
  const partnerId = query.get('partner') || '';
  const location = lodgingPartners.find(partner => partner.id === partnerId)?.locationId;
  if (!Number.isSafeInteger(page) || page < 1 || page > 10000
      || !['', 'Confirmed', 'Completed', 'Canceled'].includes(status) || (partnerId && !location)) {
    return reply({ error: 'Choose a valid stay history filter.' }, 400);
  }
  try {
    return reply({ ok: true, ...await listLodgingStays(env, { page, status, location_id: location || '' }) });
  } catch {
    return reply({ error: 'Stay history could not load. Refresh to try again.' }, 503);
  }
}

export function onRequestPost({ request, env }) {
  return handleStayWrite(request, env, createStay);
}

export function onRequestPatch({ request, env }) {
  return handleStayWrite(request, env, updateStay);
}

async function handleStayWrite(request, env, write) {
  const denied = await authorize(request);
  if (denied) return denied;
  if (request.headers.get('Origin') !== new URL(request.url).origin) {
    return reply({ error: 'Open Admin Recommendations to manage stays.' }, 403);
  }
  if (!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type') || '')) {
    return reply({ error: 'Expected a JSON request.' }, 415);
  }
  if (Number(request.headers.get('Content-Length')) > 2048) {
    return reply({ error: 'Confirmed-stay entry is too large.' }, 413);
  }
  let body;
  try {
    const raw = await request.text();
    if (raw.length > 2048) return reply({ error: 'Confirmed-stay entry is too large.' }, 413);
    body = JSON.parse(raw);
  } catch {
    return reply({ error: 'Confirmed-stay entry is invalid.' }, 400);
  }
  return write(env, body);
}

async function createStay(env, body) {
  const stay = stayInput(body);
  if (stay.error) return reply(stay, 400);

  try {
    const { state } = await saveConfirmedStay(env, stay);
    if (state === 'busy') return reply({ error: 'A stay save is still being checked. Try again in one minute.' }, 409);
    if (state === 'conflict') return reply({ error: 'This reference already exists with different details. Review it in the partner referral log.' }, 409);
    return reply({ ok: true, existing: state === 'existing', date: stay.date }, state === 'saved' ? 201 : 200);
  } catch {
    return reply({ error: 'The sheet did not confirm the save. Try the same reference again in one minute.' }, 503);
  }
}

async function updateStay(env, body) {
  const { action, referralId, revision } = body || {};
  if (!['edit', 'cancel'].includes(action) || typeof referralId !== 'string'
      || !/^[\p{L}\p{N}][\p{L}\p{N} ._/#-]{0,127}$/u.test(referralId)
      || typeof revision !== 'string' || !revision || revision.length > 768) {
    return reply({ error: 'Open the stay from the current history before making changes.' }, 400);
  }
  const stay = action === 'edit' ? stayInput(body) : {};
  if (stay.error) return reply(stay, 400);

  const messages = {
    busy: 'Another stay update is still being checked. Try again in one minute.',
    stale: 'This stay changed in the sheet. Refresh history and try again.',
    conflict: 'That booking reference is already used for this property.',
    not_found: 'This stay could not be found. Refresh the history.',
    locked: 'This stay has linked records or is already canceled. Review it in the partner referral log.',
  };
  try {
    const { state } = await changeLodgingStay(env, { action, referral_id: referralId, revision, ...stay });
    if (messages[state]) return reply({ error: messages[state], state }, state === 'not_found' ? 404 : 409);
    return reply({ ok: true });
  } catch {
    return reply({ error: 'The sheet did not confirm the change. Refresh the stay history before retrying.' }, 503);
  }
}
