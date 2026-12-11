import assert from 'node:assert/strict';
import test from 'node:test';
import {onRequestGet} from '../functions/api/admin/staff-photos.js';
import {STAFF_WHATSAPP_PHOTOS} from '../functions/lib/staff-whatsapp-photos.mjs';

const site = 'https://admin.mindobirdwatching.com/api/admin/staff-photos';
const approved = STAFF_WHATSAPP_PHOTOS[0];
const env = {MBW_MEDIA_DELIVERY_KEY: 'fixture-key'};

test('Staff Info lists only mapped photos still in the Immich WhatsApp album', async t => {
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    assert.equal(options.method, 'POST');
    assert.equal(options.redirect, 'manual');
    return Response.json({ids: [approved.id, 'unmapped', 'another-asset']});
  });
  const response = await onRequestGet({request: new Request(site), env});
  assert.deepEqual(await response.json(), {photos: [approved]});
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
});

test('photo reads require the Admin host and a mapped asset', async t => {
  t.mock.method(globalThis, 'fetch', async () => assert.fail('Unexpected upstream request'));
  for (const url of [site.replace('admin.', ''), site + '?id=unapproved']) {
    assert.equal((await onRequestGet({request: new Request(url), env})).status, 404);
  }
});

test('Immich photo bytes stay behind the Admin route and withdrawn photos are unavailable', async t => {
  const url = site + '?id=' + approved.id;
  const payload = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
  t.mock.method(globalThis, 'fetch', async () => new Response(payload, {
    headers: {'Content-Type': 'image/jpeg', 'Content-Length': String(payload.length)},
  }));
  const response = await onRequestGet({request: new Request(url), env});
  assert.equal(response.headers.get('Content-Type'), 'image/jpeg');
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), payload);
  globalThis.fetch.mock.mockImplementation(async () => new Response(null, {status: 404}));
  assert.equal((await onRequestGet({request: new Request(url), env})).status, 404);
});
