import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const src = read('assets/js/site.js');
const callback = src.slice(src.indexOf('window.mbwAnalyticsFormSuccess ='), src.indexOf('window.mbwAnalyticsFormError ='));
const routes = ['/book-tour/', '/es/reservar-tour/', '/contact/', '/es/contacto/'];

test('unrelated notices and clicks are never inquiry confirmations', () => {
  assert.doesNotMatch(src, /successSelectors|mbw:form-success/);
  const events = [];
  const window = { location: { pathname: '/activities/' } };
  vm.runInNewContext(callback, { window, sendEvent: name => events.push(name) });
  for (const name of ['tour_request_form', 'contact_form', 'form']) window.mbwAnalyticsFormSuccess(name);
  assert.deepEqual(events, []);
});

for (const route of routes) {
  test('one acknowledged inquiry event on ' + route, () => {
    const html = read(route.slice(1) + 'index.html');
    const contact = route.includes('contact');
    const name = contact ? 'contact_form' : 'tour_request_form';
    assert.doesNotMatch(html, /data-analytics-event="(?:form_submit_success|contact_form_submit)"/);
    const ok = html.slice(html.indexOf('function completeOk('), html.indexOf('function completeError('));
    assert.match(ok, /if\(done\) return;[\s\S]*done = true;/);
    assert.equal(ok.split('window.mbwAnalyticsFormSuccess("'+name+'")').length - 1, 1);
    if (contact) assert.ok(ok.includes('if(!qaOnly &&'));
    assert.ok(ok.indexOf('.test(reference)') >= 0);
    assert.ok(ok.indexOf('.test(reference)') < ok.indexOf('window.mbwAnalyticsFormSuccess('));
    const events = [];
    const window = { location: { pathname: route } };
    vm.runInNewContext(callback, { window, sendEvent: (key, value) => events.push([key, value.form_name]) });
    window.mbwAnalyticsFormSuccess('unrelated');
    window.mbwAnalyticsFormSuccess(name, { email: 'discard@example.invalid' });
    const expected = [['form_submit_success', name]];
    if (contact) expected.push(['contact_form_submit', name]);
    assert.deepEqual(events, expected);
  });
}
