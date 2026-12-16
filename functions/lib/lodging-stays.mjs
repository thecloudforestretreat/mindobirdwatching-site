import { lodgingPartners } from '../../admin/assets/js/lodging-performance-model.mjs';
import { lodgingPeriod, lodgingSheetCall } from './lodging-performance.mjs';

const endpoint = 'https://n8n.mindobirdwatching.com/webhook/mbw-confirmed-stays';
const historyEndpoint = 'https://n8n.mindobirdwatching.com/webhook/mbw-lodging-stay-history';
const leaseMs = 60000;

export function stayInput(body, today = lodgingPeriod(null).end) {
  const partner = lodgingPartners.find(item => item.id === body?.partnerId);
  if (!partner) return { error: 'Choose a lodging partner.' };
  const date = body.date;
  if (typeof date !== 'string' || !/^20\d{2}-\d{2}-\d{2}$/.test(date)
      || new Date(date + 'T00:00:00Z').toJSON()?.slice(0, 10) !== date || date > today) {
    return { error: 'Choose a valid booking confirmation date up to today.' };
  }
  const reference = typeof body.reference === 'string' ? body.reference.normalize('NFKC').trim().replace(/\s+/gu, ' ') : '';
  if (!/^[\p{L}\p{N}][\p{L}\p{N} ._/#-]{0,79}$/u.test(reference)
      || /^(qa|test|synthetic|demo)([-_ :]|$)/i.test(reference)) {
    return { error: 'Enter the booking reference using letters, numbers, spaces or . _ / # -.' };
  }
  const guests = body.guests ?? null;
  if (guests !== null && (!Number.isInteger(guests) || guests < 1 || guests > 1000)) {
    return { error: 'Guest count must be a whole number from 1 to 1,000.' };
  }
  return { location_id: partner.locationId, date, reference, guests };
}

async function withStayLease(env, now, action) {
  const db = env.MBW_ATTRIBUTION_DB;
  if (!db) throw new Error('stay_lock_unavailable');
  const key = 'referral_log';
  const token = crypto.randomUUID();
  await db.prepare('CREATE TABLE IF NOT EXISTS lodging_stay_leases (booking_key TEXT PRIMARY KEY, lease_token TEXT NOT NULL, lease_until INTEGER NOT NULL)').run();
  const claim = await db.prepare(`INSERT INTO lodging_stay_leases VALUES (?, ?, ?)
    ON CONFLICT(booking_key) DO UPDATE SET lease_token=excluded.lease_token, lease_until=excluded.lease_until
    WHERE lease_until <= ? RETURNING booking_key`).bind(key, token, now + leaseMs, now).first();
  if (!claim) return { state: 'busy' };

  try {
    const result = await action();
    await db.prepare('DELETE FROM lodging_stay_leases WHERE booking_key = ? AND lease_token = ?').bind(key, token).run().catch(() => {});
    return result;
  } catch {
    // Leave the lease in place while an unconfirmed write settles.
    throw new Error('stay_write_unconfirmed');
  }
}

export async function saveConfirmedStay(env, stay, { now = Date.now(), send = fetch } = {}) {
  return withStayLease(env, now, async () => {
    const payload = { ...stay, referral_id: 'MBW-STAY-' + crypto.randomUUID() };
    const result = await lodgingSheetCall(env, payload, send, endpoint);
    if (result.location_id !== stay.location_id || !['saved', 'existing', 'conflict'].includes(result.state)
        || (result.state !== 'conflict' && (result.date !== stay.date || !result.referral_id))
        || (result.state === 'saved' && result.referral_id !== payload.referral_id)) {
      throw new Error('unverified_stay_write');
    }
    return { state: result.state };
  });
}

export async function listLodgingStays(env, filters, send = fetch) {
  const result = await lodgingSheetCall(env, { action: 'list', ...filters }, send, historyEndpoint);
  if (!Array.isArray(result.rows) || !Number.isSafeInteger(result.total) || result.total < result.rows.length) {
    throw new Error('invalid_stay_list');
  }
  const partnerIds = new Map(lodgingPartners.map(partner => [partner.locationId, partner.id]));
  return {
    total: result.total,
    page: filters.page,
    rows: result.rows.map(({ location_id, ...row }) => ({ ...row, partnerId: partnerIds.get(location_id) })),
  };
}

export async function changeLodgingStay(env, change, { now = Date.now(), send = fetch } = {}) {
  return withStayLease(env, now, async () => {
    const result = await lodgingSheetCall(env, change, send, historyEndpoint);
    if (result.referral_id !== change.referral_id
        || !['saved', 'unchanged', 'stale', 'conflict', 'not_found', 'locked'].includes(result.state)) {
      throw new Error('unverified_stay_change');
    }
    if (['saved', 'unchanged'].includes(result.state)) {
      const expected = change.action === 'cancel'
        ? result.status === 'Canceled'
        : result.date === change.date && result.location_id === change.location_id
          && result.reference === change.reference && result.guests === change.guests;
      if (!expected) throw new Error('unverified_stay_change');
    }
    return { state: result.state };
  });
}
