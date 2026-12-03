import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("../assets/js/mbw-attribution.js", import.meta.url), "utf8");
const whatsapp = "https://wa.me/15550123456?text=Hello";
const attributionKey = "mbw_attribution_v1";
const contactEndpoint = "/api/attribution/contact-intent";
const sessionEndpoint = "/api/attribution/session";

function loadAttribution({ choice, savedChoice, storedAttribution, landingUrl, referrer = "", gpc = false } = {}) {
  const calls = [];
  const listeners = new Map();
  const storage = new Map();
  if (savedChoice) storage.set("mbw_consent_v1", JSON.stringify({ version: 1, choice: savedChoice }));
  if (storedAttribution) storage.set(attributionKey, JSON.stringify(storedAttribution));
  const document = {
    referrer,
    cookie: "",
    documentElement: { lang: "en" },
    addEventListener(name, callback) { listeners.set(name, callback); },
    createElement(tag) {
      const attributes = new Map();
      return {
        tagName: tag.toUpperCase(),
        getAttribute(name) { return attributes.get(name) || null; },
        hasAttribute(name) { return attributes.has(name); },
        setAttribute(name, value) { attributes.set(name, value); },
      };
    },
  };
  const location = new URL(landingUrl || "https://mindobirdwatching.com/book-tour/");
  const window = {
    document,
    location,
    navigator: { globalPrivacyControl: gpc },
    __mbwConsentStatus: choice,
    localStorage: {
      getItem: key => storage.get(key) || null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: key => storage.delete(key),
    },
    fetch(path, options) {
      calls.push({ path, method: options.method, body: JSON.parse(options.body) });
      return window.respond(path);
    },
    respond: async () => Response.json({ ok: true }),
  };
  window.top = window.self = window;
  vm.runInNewContext(source, { window, document, URL, URLSearchParams });
  const attribution = window.MBWAttribution;
  function choose(status) {
    window.__mbwConsentStatus = status;
    listeners.get("mbw:consent-update")({ detail: { status } });
  }
  return { attribution, calls, choose, document, listeners, storage, window };
}

for (const choice of [undefined, "unknown", "rejected"]) {
  test(`attribution stays off before opt-in (${choice || "no stored choice"})`, async () => {
    const { attribution, calls, listeners, storage } = loadAttribution({ choice });
    assert.equal(attribution.getIds().visitor_id, null);
    assert.equal(attribution.getAttribution(), null);
    const handoff = attribution.prepareContactUrl(whatsapp);
    assert.equal(handoff.url, whatsapp);
    assert.equal(handoff.contact_intent_id, null);
    assert.equal((await attribution.refresh()).ok, false);
    listeners.get("submit")({ target: { tagName: "FORM" } });
    assert.deepEqual(calls, []);
    assert.equal(storage.has(attributionKey), false);
  });
}

test("opt-in enables contact attribution; withdrawal clears stored identifiers", () => {
  const { attribution, calls, choose, storage } = loadAttribution();
  choose("accepted");
  const initialId = attribution.getIds().visitor_id;
  assert.ok(initialId);
  assert.equal(calls[0].body.visitor.consent_status, "accepted");
  const handoff = attribution.prepareContactUrl(whatsapp);
  assert.match(new URL(handoff.url).searchParams.get("text"), /Reference: ci_/);
  assert.deepEqual(calls.map(call => call.path), [sessionEndpoint, contactEndpoint]);
  choose("rejected");
  assert.equal(storage.has(attributionKey), false);
  assert.equal(attribution.prepareContactUrl(whatsapp).url, whatsapp);
  assert.equal(calls.length, 3);
  assert.equal(calls[2].method, "DELETE");
  choose("accepted");
  assert.notEqual(attribution.getIds().visitor_id, initialId);
  assert.equal(calls[3].path, sessionEndpoint);
});

test("early script load respects saved opt-in and clears old storage after decline", () => {
  assert.equal(loadAttribution({ savedChoice: "accepted" }).calls[0].path, sessionEndpoint);
  const rejected = loadAttribution({ savedChoice: "rejected", storedAttribution: { visitor_id: "v_old" } });
  assert.equal(rejected.storage.has(attributionKey), false);
  assert.deepEqual(rejected.calls, []);
});

test("the generic collector leaves WhatsApp clicks to the site's routing handler", () => {
  const { calls, document, listeners, window } = loadAttribution({ choice: "accepted" });
  window.MBW_SITE_CONFIG = { prepareAttributedWhatsAppUrl() {} };
  const anchor = document.createElement("a");
  anchor.setAttribute("href", whatsapp);
  listeners.get("click")({ target: { closest: () => anchor } });
  assert.equal(anchor.getAttribute("href"), whatsapp);
  assert.deepEqual(calls.map(call => call.path), [sessionEndpoint]);
});

test("an in-flight contact request cannot retry after consent is withdrawn", async () => {
  const { attribution, calls, choose, window } = loadAttribution({ choice: "accepted" });
  let finish;
  window.respond = path => path === contactEndpoint ? new Promise(resolve => { finish = resolve; }) : Promise.resolve(Response.json({ ok: true }));
  attribution.prepareContactUrl(whatsapp);
  choose("rejected");
  finish(Response.json({}, { status: 409 }));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls.map(call => call.path), [sessionEndpoint, contactEndpoint, sessionEndpoint]);
});

for (const [lang, profile] of [["en", "/recommendations/members/andes/mindo/mindo-bird-watching/"], ["es", "/es/recomendados/miembros/andes/mindo/mindo-bird-watching/"]]) {
  test(`EE ${lang} profile context survives sanitized attribution without copying private query values`, () => {
    const query = new URLSearchParams({utm_source:"experienceecuador",ee_partner:"mindo-bird-watching",ee_profile:profile,ee_language:lang,email:"private@example.invalid"});
    const {calls} = loadAttribution({choice:"accepted",landingUrl:"https://mindobirdwatching.com/?"+query});
    const landing = new URL(calls[0].body.session.first_touch.landing_page);
    assert.equal(landing.searchParams.get("ee_profile"),profile);
    assert.equal(landing.searchParams.get("ee_language"),lang);
    assert.equal(landing.searchParams.has("email"),false);
  });
}
test("unapproved EE profile values are discarded", () => {
  const query=new URLSearchParams({utm_source:"experienceecuador",ee_partner:"mindo-bird-watching",ee_profile:"https://evil.example/private",ee_language:"en"});
  const {calls}=loadAttribution({choice:"accepted",landingUrl:"https://mindobirdwatching.com/?"+query});
  assert.equal(new URL(calls[0].body.session.first_touch.landing_page).searchParams.has("ee_profile"),false);
});

test("GPC overrides a stored acceptance", () => {
  const { attribution, calls } = loadAttribution({ savedChoice: "accepted", gpc: true });
  assert.equal(attribution.getAttribution(), null);
  assert.equal(calls.length, 0);
});

test("known AI, search and social referrers use canonical labels; unknown stays unknown", () => {
  const sources = [
    ["chatgpt.com", "chatgpt", "ai_referral"], ["perplexity.ai", "perplexity", "ai_referral"],
    ["claude.ai", "claude", "ai_referral"], ["gemini.google.com", "gemini", "ai_referral"],
    ["copilot.microsoft.com", "copilot", "ai_referral"], ["www.google.com", "google", "organic"],
    ["l.instagram.com", "instagram", "social"], ["chatgpt.com.example.net", "unknown", "referral"],
  ];
  for (const [host, source, medium] of sources) {
    const { calls } = loadAttribution({ savedChoice: "accepted", landingUrl: "https://mindobirdwatching.com/", referrer: `https://${host}/private?q=private` });
    const touch = calls[0].body.session.first_touch;
    assert.equal(touch.source, source);
    assert.equal(touch.medium, medium);
    assert.equal(touch.referrer, `https://${host}`);
  }
  const { calls } = loadAttribution({ savedChoice: "accepted", landingUrl: "https://mindobirdwatching.com/" });
  assert.equal(calls[0].body.session.first_touch.source, "unknown");
});
