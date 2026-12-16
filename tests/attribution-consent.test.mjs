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
      return Promise.resolve(window.respond(path));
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

for (const [name, response] of [
 ['HTTP 500',()=>Response.json({ok:false},{status:500})],
 ['HTTP 403',()=>Response.json({ok:false},{status:403})],
 ['negative receipt',()=>Response.json({ok:false})],
 ['wrong reference',()=>Response.json({ok:true,contact_intent_id:'ci_other12345'})],
 ['invalid JSON',()=>new Response('<html>failure</html>')],
 ['network rejection',()=>Promise.reject(Error('offline'))],
]) test(`contact save does not claim success: ${name}`,async()=>{
 const h=loadAttribution({choice:'accepted'});h.window.respond=response;
 assert.notEqual(await h.attribution.prepareContactUrl(whatsapp).saved,true);
});
test('contact save requires an exact positive server receipt',async()=>{
 const h=loadAttribution({choice:'accepted'});h.window.respond=()=>Response.json({ok:true,contact_intent_id:h.calls.at(-1).body.contact_intent_id});
 const a=h.attribution.prepareContactUrl(whatsapp),b=h.attribution.prepareContactUrl(whatsapp);
 assert.equal(await a.saved,true);assert.equal(await b.saved,true);assert.notEqual(a.contact_intent_id,b.contact_intent_id);
});
test('session race retries once using the same reference and frozen snapshot',async()=>{
 const h=loadAttribution({choice:'accepted',landingUrl:'https://mindobirdwatching.com/?utm_source=meta&utm_medium=paid_social'});let attempts=0;
 h.window.respond=path=>path===contactEndpoint?(++attempts===1?Response.json({}, {status:409}):Response.json({ok:true,contact_intent_id:h.calls.at(-1).body.contact_intent_id})):Response.json({ok:true});
 assert.equal(await h.attribution.prepareContactUrl(whatsapp).saved,true);
 const sends=h.calls.filter(c=>c.path===contactEndpoint);assert.equal(sends.length,2);assert.deepEqual(sends[0].body,sends[1].body);
});
test('persistent session conflicts stop after one retry',async()=>{
 const h=loadAttribution({choice:'accepted'});h.window.respond=path=>Response.json({}, {status:path===contactEndpoint?409:200});
 assert.notEqual(await h.attribution.prepareContactUrl(whatsapp).saved,true);assert.equal(h.calls.filter(c=>c.path===contactEndpoint).length,2);
});
test('consent withdrawal invalidates an in-flight successful receipt',async()=>{
 const h=loadAttribution({choice:'accepted'});let finish;h.window.respond=path=>path===contactEndpoint?new Promise(r=>finish=r):Response.json({ok:true});
 const p=h.attribution.prepareContactUrl(whatsapp);h.choose('rejected');finish(Response.json({ok:true,contact_intent_id:p.contact_intent_id}));assert.equal(await p.saved,false);
});
test('known source with unknown medium is partial, not captured',()=>{
 const h=loadAttribution({choice:'accepted',landingUrl:'https://mindobirdwatching.com/?utm_source=meta'});
 assert.equal(h.calls[0].body.session.attribution_status,'partial');
 h.attribution.prepareContactUrl(whatsapp);assert.equal(h.calls.at(-1).body.attribution_quality,'partial');
});

for(const failure of [false,true])test(`real collector and WhatsApp handler integrate with ${failure?'failed':'successful'} persistence`,async()=>{
 const h=loadAttribution({choice:'accepted',landingUrl:'https://mindobirdwatching.com/?utm_source=meta&utm_medium=paid_social'});
 const {webcrypto}=await import('node:crypto');h.window.crypto=webcrypto;h.window.setTimeout=()=>0;
 h.document.readyState='loading';h.document.body={getAttribute:()=> 'en'};h.document.documentElement.getAttribute=()=> 'en';h.document.querySelector=()=>null;h.document.querySelectorAll=()=>[];
 h.window.respond=()=>Response.json({ok:!failure,contact_intent_id:h.calls.at(-1).body.contact_intent_id},{status:failure?503:200});
 vm.runInNewContext(readFileSync(new URL('../assets/js/site-config.js',import.meta.url),'utf8'),{window:h.window,document:h.document,URL,Promise,Blob,Uint8Array});
 const r=await h.window.MBW_SITE_CONFIG.prepareAttributedWhatsAppUrl(whatsapp);
 if(failure)assert.match(r.contact_intent_id,/^ci_o_/);else {assert.ok(!r.contact_intent_id.startsWith('ci_o_'));assert.equal(r.contact_intent_id,h.calls.at(-1).body.contact_intent_id);}
 assert.ok(new URL(r.url).searchParams.get('text').includes(r.contact_intent_id));
});

test("isolated Contact campaign QA submits synthetic fields only after consent", () => {
  const landingUrl = "https://mindobirdwatching.com/contact/?mbw_qa=1&utm_source=qa_contact&utm_medium=referral&utm_campaign=internal-contact-router-verification";
  for (const gpc of [false, true]) {
    const { calls, choose, listeners, storage } = loadAttribution({ landingUrl, gpc });
    const fields = new Map();
    const form = {
      tagName: "FORM",
      getAttribute: () => "/api/contact",
      querySelector: selector => fields.get(selector.split('"')[3]),
      appendChild: field => fields.set(field.name, field),
    };
    choose("accepted");
    listeners.get("submit")({ target: form });
    assert.equal(fields.get("consent_status").value, gpc ? "rejected" : "accepted");
    assert.equal(fields.get("utm_campaign").value, gpc ? "" : "internal-contact-router-verification");
    assert.match(fields.get("contact_intent_id").value, gpc ? /^$/ : /^ci_[a-z0-9]+$/);
    assert.equal(fields.has("website_visitor_id"), false);
    choose("rejected");
    listeners.get("submit")({ target: form });
    assert.equal(fields.get("consent_status").value, "rejected");
    for (const name of ["utm_source", "utm_medium", "utm_campaign", "contact_intent_id"]) {
      assert.equal(fields.get(name).value, "");
    }
    assert.equal(storage.has(attributionKey), false);
    assert.deepEqual(calls, []);
  }
});

test("lodging partner campaign requires opt-in, a verified lodging ID, and an external or direct entry", () => {
  const base = "https://mindobirdwatching.com/recommendations/";
  const tags = new URLSearchParams({ utm_source: "mbw_lodging_partner", utm_medium: "partner",
    utm_campaign: "mindo_lodging_guide", utm_content: "mindo-glambird", email: "private@example.invalid" });
  const { calls } = loadAttribution({ choice: "accepted", landingUrl: base + "?" + tags });
  const touch = calls[0].body.session.last_touch;
  assert.equal(touch.source, "mbw_lodging_partner");
  assert.equal(touch.content, "mindo-glambird");
  assert.equal(new URL(touch.landing_page).searchParams.has("email"), false);
  const internal = loadAttribution({ choice: "accepted", landingUrl: base + "?" + tags, referrer: base });
  assert.notEqual(internal.calls[0].body.session.last_touch.source, "mbw_lodging_partner");
  const rejected = loadAttribution({ choice: "rejected", landingUrl: base + "?" + tags });
  assert.deepEqual(rejected.calls, []);

  tags.set("utm_content", "unknown-lodging");
  const unknown = loadAttribution({ choice: "accepted", landingUrl: base + "?" + tags });
  assert.notEqual(unknown.calls[0].body.session.last_touch.source, "mbw_lodging_partner");
  assert.equal(new URL(unknown.calls[0].body.session.last_touch.landing_page).searchParams.has("utm_medium"), false);
});
