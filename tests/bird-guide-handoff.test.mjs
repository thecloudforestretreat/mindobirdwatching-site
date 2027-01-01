import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const script = readFileSync(new URL('../assets/js/site.js', import.meta.url), 'utf8');
const start = script.indexOf('  var bearHandoffKey =');
const end = script.indexOf('  function trackAttributedClick(', start);
assert.ok(start > 0 && end > start);
const origin = 'https://mindobirdwatching.com';
function fixture() {
  const events = [], storage = new Map();
  const window = { location: new URL(origin), sessionStorage: {
    getItem: key => storage.get(key),
    setItem: (key,value) => storage.set(key,value),
    removeItem: key => storage.delete(key)
  }};
  const ctx = vm.createContext({window, analyticsAllowed: () => true, sendEvent: (...v) => events.push(v)});
  vm.runInContext(script.slice(start, end), ctx);
  return {ctx, events, storage, window};
}


// These internal navigations must never inherit a query or fire with consent off.
for (const [place, table] of Object.entries(fixture().ctx.birdGuideRoutes)) {
  for (const [from, to] of Object.entries(table)) {
    test(place + ' ' + from + ' reports a single localized guide navigation', () => {
      const html = readFileSync(new URL('..' + from + 'index.html', import.meta.url), 'utf8');
      const links = html.match(/<a [^>]*data-analytics-location="[^"]+"[^>]*>/g);
      const guide = links.filter(a => a.includes('data-analytics-location="' + place + '"'));
      assert.equal(guide.length, 1);
      assert.ok(guide[0].includes('href="' + to + '"'));
      assert.ok(!guide[0].includes('data-analytics-event'));
      assert.equal(from.startsWith('/es/'), to.startsWith('/es/'));
      const { ctx, events, storage, window } = fixture();
      const details = { cta_location: place };
      const click = (opts={}, href=to) => ctx.queueBearHandoff(
        {button:0, ...opts}, {href: origin + href, matches:()=>true}, 'internal_link_click', details
      );
      window.location = new URL(from + '?utm_source=private', origin);
      ctx.analyticsAllowed = () => false;
      assert.equal(click(), false);
      assert.equal(storage.size, 0);
      ctx.analyticsAllowed = () => true;
      for (const opts of [{defaultPrevented:true},{ctrlKey:true},{metaKey:true},{shiftKey:true},{altKey:true},{button:1}]) {
        assert.equal(click(opts), false);
      }
      assert.equal(click({}, to + '?source=private'), false);
      assert.equal(click({}, '/'), false);
      assert.equal(storage.size, 0);
      for (const fragment of ['#other', '']) {
        window.location = new URL(from + '?utm_source=private', origin);
        assert.ok(click());
        assert.ok(!JSON.stringify([...storage.values()]).includes('private'));
        window.location = new URL(to + fragment, origin);
        ctx.consumeBearHandoff();
        if (fragment) assert.equal(events.length, 0);
        ctx.consumeBearHandoff();
      }
      assert.equal(events.length, 1);
      assert.equal(events[0][0], 'internal_link_click');
      assert.equal(events[0][1].cta_location, place);
      assert.equal(events[0][2], from);
      assert.equal(storage.size, 0);
    });
  }
}
