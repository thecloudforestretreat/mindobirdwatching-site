import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const read = path => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
const html = read('../admin/itinerary-generator/index.html');
const start = html.indexOf('const SERVICE_REFERENCE_PATHS');
const end = html.indexOf('const $ =', start);
const scope = {
  URL,
  inferProductPreset: item => item.productPreset,
  productCodeFromPreset: preset => preset?.split(' - ')[0],
  productDisplayName: item => item.name,
  serviceTypeLabel: type => type,
  escapeHtml: value => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;'),
};
vm.createContext(scope);
vm.runInContext(html.match(/function validHttpsUrl[^\n]+/)[0] + '\n' + html.slice(start, end), scope);

test('all automatic reference links point to bilingual sitemap pages', () => {
  const sitemap = read('../sitemap.xml');
  for (const [english, spanish] of Object.values(vm.runInContext('SERVICE_REFERENCE_PATHS', scope))) {
    assert.ok(spanish.startsWith('/es/'));
    for (const path of [english, spanish]) {
      assert.ok(sitemap.includes(`<loc>https://mindobirdwatching.com${path}</loc>`), path);
      assert.ok(read(`..${path}index.html`).length, path);
    }
  }
});

test('preview and email link exact products and keep overrides language-specific', () => {
  const item = { productPreset: 'MBW016 - Night Walk', name: 'MBW016 - Night Walk' };
  assert.match(scope.guestServiceTitleMarkup(item, 'en'), /activities\/night-walk\/".*>Night Walk<\/a>/);
  assert.match(scope.guestServiceTitleMarkup(item, 'es'), /actividades\/caminata-nocturna\//);
  const custom = { productPreset: 'Other', name: '<Custom & tour>', referenceUrlEn: 'https://example.com/tour?a=1&b=2', referenceUrlEs: 'javascript:unsafe' };
  assert.match(scope.guestServiceTitleMarkup(custom, 'en'), /a=1&amp;b=2/);
  assert.equal(scope.guestServiceTitleMarkup(custom, 'es'), '&lt;Custom &amp; tour>');
  assert.equal((html.match(/\$\{guestServiceTitleMarkup\(item,data.language\)/g) || []).length, 2);
  for (const [, script] of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)) new vm.Script(script);
});
