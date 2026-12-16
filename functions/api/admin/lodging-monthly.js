import { lodgingBrands } from '../../../admin/assets/js/lodging-performance-model.mjs';
import { authorize } from '../whatsapp/index.js';
import { monthlyLodgingBookings } from '../../lib/lodging-monthly.mjs';
import { lodgingPeriod } from '../../lib/lodging-performance.mjs';

function reply(body, status = 200) {
  return Response.json(body, {
    status,
    headers: { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow' },
  });
}

export async function onRequestGet({ request, env }) {
  const denied = await authorize(request);
  if (denied) return denied;
  const search = new URL(request.url).searchParams;
  const brand = search.get('brand');
  const month = search.get('month');
  const period = month && lodgingPeriod(month);
  if (!lodgingBrands.has(brand) || !period) return reply({ ok: false, error: 'Choose a brand and a valid month.' }, 400);
  try {
    const { rows, total } = await monthlyLodgingBookings(env, brand, period);
    return reply({ ok: true, brand, period, total, rows });
  } catch {
    return reply({ ok: false, error: 'The booking sheet is temporarily unavailable for this brand.' }, 503);
  }
}
