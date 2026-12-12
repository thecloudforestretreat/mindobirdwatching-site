import {activityBookingWindow, countActivityBookings} from '../../lib/activity-bookings.mjs';

const ADMIN = 'https://admin.mindobirdwatching.com';
const CRM = 'https://n8n.mindobirdwatching.com/webhook/mbw-crm-admin-api';
const headers = {'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff'};

export async function onRequestGet({request, waitUntil}) {
  // The shared Admin middleware verifies the staff session before reading the aggregate.
  const url = new URL(request.url);
  if (url.origin !== ADMIN) return new Response(null, {status: 404, headers});

  const includeTours = url.searchParams.get('scope') === 'products';
  const window = activityBookingWindow();
  const cache = globalThis.caches?.default;
  const cacheKey = new Request(`${ADMIN}/api/admin/staff-activity-bookings?aggregate=v1-${includeTours ? 'products' : 'activities'}-${window.through}`);
  try {
    const cached = await cache?.match(cacheKey).catch(() => undefined);
    if (cached) return Response.json(await cached.json(), {headers});

    const upstream = await fetch(CRM, {
      method: 'POST',
      body: new URLSearchParams({payload: JSON.stringify({action: 'list_inquiries', filters: {}})}),
      signal: AbortSignal.timeout(15000),
    });
    if (!upstream.ok) throw new Error('CRM read failed');
    const result = await upstream.json();
    const payload = result.body || result;
    if (payload.ok !== true || !Array.isArray(payload.records)) throw new Error('Invalid CRM response');
    const aggregate = countActivityBookings(payload.records, window, {includeTours});
    if (cache) {
      waitUntil(cache.put(cacheKey, Response.json(aggregate, {headers: {'Cache-Control': 'public, max-age=1800'}})).catch(() => {}));
    }
    return Response.json(aggregate, {headers});
  } catch {
    return Response.json({error: 'Activity booking counts unavailable'}, {status: 503, headers});
  }
}
