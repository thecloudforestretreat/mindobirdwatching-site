import { authorize } from '../whatsapp/index.js';
import { saveConfirmedStay, stayInput } from '../../lib/lodging-stays.mjs';

const reply = (data, status = 200) => Response.json(data, {
  status, headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow' },
});

export async function onRequestPost({ request, env }) {
  const denied = await authorize(request);
  if (denied) return denied;
  if (request.headers.get('Origin') !== new URL(request.url).origin) {
    return reply({ error: 'Open Admin Recommendations to log a stay.' }, 403);
  }
  if (!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type') || '')) {
    return reply({ error: 'Expected a JSON request.' }, 415);
  }
  if (Number(request.headers.get('Content-Length')) > 1024) {
    return reply({ error: 'Confirmed-stay entry is too large.' }, 413);
  }
  let body;
  try {
    const raw = await request.text();
    if (raw.length > 1024) return reply({ error: 'Confirmed-stay entry is too large.' }, 413);
    body = JSON.parse(raw);
  } catch {
    return reply({ error: 'Confirmed-stay entry is invalid.' }, 400);
  }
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
