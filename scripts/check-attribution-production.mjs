import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const primary = 'https://mindobirdwatching.com';
const pages = 'https://mindobirdwatching-site.pages.dev';
const endpoint = '/api/attribution/session';
const key = prefix => `${prefix}_${randomUUID().replaceAll('-', '')}`;
const request = (origin, path, options) => fetch(origin + path, { signal: AbortSignal.timeout(15000), ...options });

let origin = primary;
const homepage = await request(origin, '/');
if (homepage.status === 403 && process.env.GITHUB_ACTIONS === 'true') {
  console.log(`::warning::The public custom domain returned HTTP 403 to the GitHub runner. Testing the production Pages origin ${pages}.`);
  console.log(`**Public hostname:** HTTP 403 from the GitHub runner. Checks below used ${pages}.`);
  origin = pages;
} else {
  assert.equal(homepage.status, 200, 'Public homepage');
}

console.log(`### Production attribution checks · ${new Date().toISOString()}`);
for (const path of ['/', '/es/', '/book-tour/', '/es/reservar-tour/', '/activities/butterfly-tour/', '/es/actividades/tour-de-mariposas/']) {
  const response = await request(origin, path);
  assert.equal(response.status, 200, path);
  const html = await response.text();
  assert.match(html, /(?:site-config|mbw-attribution)\.js/, path);
  assert.doesNotMatch(html, /<iframe\b[^>]*\ssrc=["']https:\/\/(?:www\.)?youtube(?:-nocookie)?\.com\/embed\//i, `${path} auto-loads a video before consent`);
  console.log(`- Wiring: ${path}`);
}

for (const modulePath of ['/assets/js/mbw-attribution.js', '/assets/js/site.js', '/assets/js/site-config.js']) {
  const response = await request(origin, modulePath, { cache: 'no-cache' });
  assert.equal(response.status, 200, modulePath);
  const expected = await readFile(new URL('..' + modulePath, import.meta.url), 'utf8');
  assert.equal((await response.text()).trim(), expected.trim(), `${modulePath} matches checked source`);
}

const post = (path, body, extraHeaders, method = 'POST') => request(origin, path, {
  method, headers: { Origin: origin, 'content-type': 'application/json', ...extraHeaders }, body: JSON.stringify(body)
});
for (const path of [endpoint, '/api/attribution/contact-intent']) {
  const result = await post(path, {}, { 'Sec-GPC': '1' });
  assert.equal(result.status, 403, `${path} must reject GPC`);
  assert.equal((await result.json()).error, 'privacy_signal');
}
assert.equal((await post(endpoint, {})).status, 403, 'session must require opt-in');
console.log('- Privacy wiring: GPC rejected, session opt-in required.');
if (process.argv.includes('--wiring-only')) process.exit(0);

const visitorId = key('qa_v');
const sessionId = key('qa_s');
const firstPage = key('p');
const secondPage = key('p');
const time = new Date();
const stamp = offset => new Date(time.getTime() + offset).toISOString();
const readPath = `${endpoint}?${new URLSearchParams({ qa_session: sessionId, qa_visitor: visitorId })}`;
const campaign = sessionId;
const first = { source: 'chatgpt', medium: 'ai_referral', date: stamp(0) };
const latest = { source: 'newsletter', medium: 'email', campaign, date: stamp(1) };
const page = (page_id, name, category, language, offset, fields) => ({ page_id, name, category, language, occurred_at: stamp(offset), ...fields });
const initial = { visitor: { visitor_id: visitorId, consent_status: 'accepted' }, session: {
  session_id: sessionId, session_started_at: stamp(0), last_activity_at: stamp(0), first_touch: first, last_touch: first
}, journey: [page(firstPage, 'page_view', 'tour', 'en', 0)] };
const subsequent = { ...initial, session: {
  ...initial.session, last_activity_at: stamp(1), last_touch: latest, utm: latest
}, journey: [page(secondPage, 'page_view', 'booking', 'es', 1), page(secondPage, 'scroll_depth', 'booking', 'es', 2, { detail: 50 }),
  page(secondPage, 'booking_click', 'booking', 'es', 3, { detail: 'hero', action_id: key('a') })] };
let savedFixture = false;
let checkFailure = null;
const assertSaved = async (body, phase) => {
  const result = await post(endpoint, body);
  assert.equal(result.status, 200, phase);
  savedFixture = true;
  assert.equal((await result.json()).session_id, sessionId, phase);
};
try {
  await assertSaved(initial, 'first page');
  await assertSaved(subsequent, 'subsequent page and CTA');
  await assertSaved(subsequent, 'retry');
  await assertSaved(initial, 'delayed request');
  const read = await request(origin, readPath);
  assert.equal(read.status, 200, 'production D1 readback');
  const body = await read.json();
  assert.deepEqual(body.session, { first_touch_source: 'chatgpt', last_touch_source: 'newsletter' });
  assert.deepEqual(body.events.map(row => [row.name, row.category, row.language, row.detail]), [
    ['page_view', 'tour', 'en', null], ['page_view', 'booking', 'es', null],
    ['scroll_depth', 'booking', 'es', 50], ['booking_click', 'booking', 'es', 'hero']
  ]);
  const day = stamp(0).slice(0, 10);
  const summary = await request(origin, `/api/attribution/report?campaign=${campaign}&start=${day}&end=${day}`);
  assert.equal(summary.status, 200, 'campaign report');
  assert.equal((await summary.json()).total_sessions, 0, 'QA excluded from totals');
  const revoke = await post(endpoint, { visitor_id: visitorId, session_id: sessionId }, {}, 'DELETE');
  assert.equal(revoke.status, 200, 'withdrawal');
  await assertSaved({ ...subsequent, journey: [page(key('p'), 'page_view', 'contact', 'es', 4)] }, 'post-withdrawal retry');
  assert.equal((await (await request(origin, readPath)).json()).events.length, 4, 'withdrawal blocks later writes');
  console.log('- Full collector persistence: D1 write and separate read verified first/latest, ordered EN/ES pages, scroll, CTA placement, retry deduplication, withdrawal and QA exclusion.');
  console.log('- Provider receipts, confirmed bookings and authenticated dashboard rendering are checked separately.');
} catch (error) {
  checkFailure = error;
  // A timeout could follow a committed first write. Only try to purge a known
  // fixture, and preserve the first failure if the database is unavailable.
  if (!savedFixture) {
    const probe = await request(origin, readPath).catch(() => null);
    savedFixture = probe?.status === 200;
    if (!probe || ![200, 404].includes(probe.status)) {
      console.warn('QA state unavailable. Verify fixture status when D1 is healthy.');
    }
  }
  throw error;
} finally {
  if (savedFixture) {
    try {
      const cleanup = await post(endpoint, { visitor_id: visitorId, session_id: sessionId, purge_fixture: true }, {}, 'DELETE');
      assert.equal(cleanup.status, 200, 'fixture cleanup');
      assert.equal((await request(origin, readPath)).status, 404, 'fixture no longer present');
    } catch (cleanupError) {
      if (!checkFailure) throw cleanupError;
      console.warn("Fixture cleanup also failed. Check the production database before another probe.");
    }
  }
}
