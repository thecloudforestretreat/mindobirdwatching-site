import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const source = await readFile(new URL('../functions/api/admin/crm-read.js', import.meta.url), 'utf8');
const moduleSource = source.replace(/^import .*;$/m, 'const authorize = request => request.headers.has("Cf-Access-Jwt-Assertion") ? undefined : new Response(null,{status:401});');
const { onRequestPost } = await import('data:text/javascript;base64,' + Buffer.from(moduleSource).toString('base64'));
const origin = 'https://admin.mindobirdwatching.com';

test('CRM read proxy verifies origin and staff identity, permits only reads, and preserves upstream retry behavior', async t => {
  let calls = 0;
  let status = 200;
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async (url, options) => {
    calls++;
    assert.equal(new URL(url).hostname, 'n8n.mindobirdwatching.com');
    assert.equal(options.redirect, 'error');
    assert.deepEqual(JSON.parse(new URLSearchParams(options.body).get('payload')), { action: 'list_inquiries' });
    return status === 200 ? Response.json({ records: [{ inquiry_id: 'INQ-FIXTURE' }] }) : new Response(null, { status });
  };
  const request = (action, auth = true, from = origin) => onRequestPost({
    request: new Request(origin + '/api/admin/crm-read', {
      method: 'POST',
      headers: { Origin: from, ...(auth ? { 'Cf-Access-Jwt-Assertion': 'fixture' } : {}) },
      body: new URLSearchParams({ payload: JSON.stringify({ action }) })
    })
  });
  assert.equal((await request('list_inquiries', false)).status, 401);
  assert.equal((await request('list_inquiries', true, 'https://other.invalid')).status, 403);
  assert.equal((await request('update_inquiry')).status, 400);
  assert.equal(calls, 0);
  const result = await request('list_inquiries');
  assert.equal(result.headers.get('Cache-Control'), 'private, no-store');
  assert.equal((await result.json()).records[0].inquiry_id, 'INQ-FIXTURE');
  for (const code of [204, 429, 503]) {
    status = code;
    assert.equal((await request('list_inquiries')).status, code === 503 ? 502 : code);
  }
});
