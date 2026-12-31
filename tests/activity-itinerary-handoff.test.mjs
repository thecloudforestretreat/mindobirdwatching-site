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

const routes = fixture().ctx.activityItineraries;
assert.equal(Object.keys(routes).length, 4);

for (const [source, target] of Object.entries(routes)) {
  test(source + ' keeps the localized two-day handoff consented and single-use', () => {
    const page = readFileSync(new URL('..' + source + 'index.html', import.meta.url), 'utf8');
    const tags = page.match(/<a [^>]*class="activityItineraryLink"[^>]*>/g);
    assert.equal(tags.length, 1);
    assert.ok(tags[0].includes('href="' + target + '"'));
    assert.equal(source.startsWith('/es/'), target.startsWith('/es/'));
    const { ctx, events, storage, window } = fixture();
    window.location = new URL(source + '?utm_campaign=private', origin);
    const link = { href:origin + target, matches:() => true };
    const data = { cta_location:'activity_itinerary' };
    const click = (extra={}) => ctx.queueBearHandoff({button:0, ...extra}, link, 'internal_link_click', data);
    assert.equal(click({ctrlKey:true}), false);
    assert.equal(click({defaultPrevented:true}), false);
    ctx.analyticsAllowed = () => false;
    assert.equal(click(), false);
    assert.equal(storage.size, 0);
    ctx.analyticsAllowed = () => true;
    for (const hash of ['#day-3', '#day-2']) {
      window.location = new URL(source + '?utm_campaign=private', origin);
      assert.equal(click(), true);
      assert.ok(!JSON.stringify([...storage.values()]).includes('private'));
      window.location = new URL(target, origin);
      window.location.hash = hash;
      ctx.consumeBearHandoff();
      if (hash === '#day-3') assert.equal(events.length, 0);
      ctx.consumeBearHandoff();
    }
    assert.equal(storage.size, 0);
    assert.equal(events.length, 1);
    assert.equal(events[0][0], 'internal_link_click');
    assert.equal(events[0][1].cta_location, data.cta_location);
    assert.equal(events[0][2], source);
  });
}
