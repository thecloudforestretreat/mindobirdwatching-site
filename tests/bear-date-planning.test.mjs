import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import vm from "node:vm";

const js = readFileSync(new URL("../assets/js/site.js", import.meta.url), "utf8");
const from = js.indexOf("  var bearHandoffKey =");
const until = js.indexOf("  function trackAttributedClick(", from);
assert.ok(from > 0 && until > from);
const code = new vm.Script(js.slice(from, until));
const origin = "https://mindobirdwatching.com";

function harness() {
  const events = [];
  const storage = new Map();
  let consent = true;
  const window = {location: new URL(origin), sessionStorage: {
    setItem: (k, v) => storage.set(k, v),
    getItem: k => storage.get(k),
    removeItem: k => storage.delete(k)
  }};
  const ctx = vm.createContext({window, analyticsAllowed: () => consent,
    sendEvent: (...args) => events.push(args)});
  code.runInContext(ctx);
  const click = (source, flags = {}) => {
    window.location = new URL(source, origin);
    const el = {href: origin + ctx.bearDestinations[window.location.pathname], matches: () => true};
    return ctx.queueBearHandoff({button: 0, ...flags}, el, ctx.bearClickName(source), {cta_location:"date_planning"});
  };
  return {events, storage, ctx, window, click, deny: () => { consent = false; }};
}

for (const [source, destination] of Object.entries(harness().ctx.bearDestinations)) {
  test('Once per consented navigation from ' + source, () => {
    const {ctx, window, click, events, storage} = harness();
    const markup = readFileSync(new URL('..' + source + 'index.html', import.meta.url), "utf8");
    const links = markup.match(/<a [^>]*data-analytics-location="date_planning"[^>]*>/g);
    assert.equal(links.length, 1);
    assert.ok(links[0].includes('href="' + destination + '"'));
    const name = links[0].match(/data-analytics-event="([^"]+)"/)[1];
    assert.equal(click(source + '?private=value'), true);
    assert.equal(events.length, 0);
    assert.equal(storage.size, 1);
    assert.ok(!JSON.stringify([...storage]).includes("private"));
    window.location = new URL(destination, origin);
    ctx.consumeBearHandoff();
    ctx.consumeBearHandoff();
    assert.equal(storage.size, 0);
    assert.equal(events.length, 1);
    assert.equal(events[0][0], name);
    assert.equal(events[0][1].cta_location, 'date_planning');
    assert.equal(events[0][2], source);
  });
}
test('Alternate clicks, denied consent and unavailable storage keep native behavior', () => {
  const {ctx, click, storage, deny, window} = harness();
  const source = Object.keys(ctx.bearDestinations)[0];
  for (const opts of [{button:1},{ctrlKey:true},{metaKey:true},{altKey:true},{shiftKey:true},{defaultPrevented:true}]) {
    assert.equal(click(source, opts), false);
  }
  assert.equal(storage.size, 0);
  window.sessionStorage.setItem = () => { throw new Error("storage blocked"); };
  assert.equal(click(source), false);
  deny();
  assert.equal(click(source), false);
});
test('Drop malformed, expired, wrong-destination or revoked clicks', () => {
  for (const mode of ['malformed','expired','mismatch','withdrawn']) {
    const {ctx, window, storage, click, events, deny} = harness();
    const source = Object.keys(ctx.bearDestinations)[0];
    click(source);
    const key = ctx.bearHandoffKey;
    window.location = new URL(ctx.bearDestinations[source], origin);
    if (mode === 'malformed') storage.set(key, 'invalid');
    if (mode === 'expired') storage.set(key, JSON.stringify({source,at:Date.now()-16000}));
    if (mode === 'mismatch') window.location.hash = '#different';
    if (mode === 'withdrawn') deny();
    ctx.consumeBearHandoff();
    assert.equal(storage.size, 0);
    assert.equal(events.length, 0);
  }
});
