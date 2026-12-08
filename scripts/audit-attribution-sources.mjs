import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("../assets/js/mbw-attribution.js", import.meta.url), "utf8");
const whatsapp = "https://wa.me/15550123456?text=Hello";
const attributionKey = "mbw_attribution_v1";
const contactEndpoint = "/api/attribution/contact-intent";
const sessionEndpoint = "/api/attribution/session";

function loadAttribution({ choice, savedChoice, storedAttribution, landingUrl, referrer = "", gpc = false, storageBlocked = false } = {}) {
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
      getItem: key => { if(storageBlocked) throw Error("blocked"); return storage.get(key) || null; },
      setItem: (key, value) => { if(storageBlocked) throw Error("blocked"); storage.set(key, value); },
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

const results=[];
const base='https://mindobirdwatching.com/es/viaje-de-un-dia-quito-mindo/';
function probe(name,options={},expected){
 const env=loadAttribution({choice:'accepted',landingUrl:base,...options});
 const s=env.calls.find(c=>c.path===sessionEndpoint)?.body.session;
 const t=s?.last_touch;
 results.push({name,source:t?.source||null,medium:t?.medium||null,referrer:t?.referrer||null,campaign:t?.campaign||null,requests:env.calls.length,expected,pass:expected?`${t?.source}/${t?.medium}`===expected:undefined});
 return env;
}
for(const [host,expected] of [
 ['www.google.com','google/organic'],['www.google.com.ar','google/organic'],['www.google.com.au','google/organic'],['www.google.de','google/organic'],['www.google.nl','google/organic'],['www.google.com.ec','google/organic'],['www.google.es','google/organic'],['www.bing.com','bing/organic'],['search.yahoo.com','yahoo/organic'],['duckduckgo.com','duckduckgo/organic'],['www.ecosia.org','ecosia/organic'],['l.facebook.com','facebook/social'],['m.facebook.com','facebook/social'],['l.instagram.com','instagram/social'],['t.co','x/social'],['www.linkedin.com','linkedin/social'],['www.tiktok.com','tiktok/social'],['www.youtube.com','youtube/social'],['www.reddit.com','reddit/social'],['www.pinterest.com','pinterest/social'],['chatgpt.com','chatgpt/ai_referral'],['perplexity.ai','perplexity/ai_referral'],['gemini.google.com','gemini/ai_referral'],['claude.ai','claude/ai_referral'],['copilot.microsoft.com','copilot/ai_referral'],['www.tripadvisor.com','tripadvisor/referral'],['www.viator.com','viator/referral'],['experienceecuador.com','experienceecuador/referral'],['web.whatsapp.com','whatsapp/social'],['google.com.attacker.example','unknown/referral']])probe(host,{referrer:'https://'+host+'/'},expected);
for(const [name,query,expected] of [
 ['Meta tagged','utm_source=meta&utm_medium=paid_social&utm_campaign=december_2026','meta/paid_social'],['Instagram tagged','utm_source=instagram&utm_medium=social','instagram/social'],['Google paid','gclid=abc_123','google/paid_search'],['Google braid','wbraid=abc_123','google/paid_search'],['Meta click only','fbclid=abc_123','meta/social'],['Meta paid IDs','fbclid=abc_123&meta_ad_id=1234567','meta/paid_social'],['GBP tagged','utm_source=google_business_profile&utm_medium=organic','google_business_profile/organic'],['WhatsApp tagged','utm_source=whatsapp&utm_medium=social','whatsapp/social'],['Email tagged','utm_source=newsletter&utm_medium=email','newsletter/email'],['Unknown partner tag','utm_source=hotel_partner&utm_medium=referral','unknown/unknown'],['Uppercase medium','utm_source=META&utm_medium=PAID_SOCIAL','meta/paid_social'],['Source-only tag','utm_source=meta','meta/unknown'],['Medium only','utm_medium=paid_social','unknown/unknown'],['Campaign with spaces','utm_source=meta&utm_medium=paid_social&utm_campaign=December%20Birding','meta/paid_social'],['Campaign with accents','utm_source=meta&utm_medium=paid_social&utm_campaign=excursi%C3%B3n','meta/paid_social'],['Dynamic unresolved tags','utm_source={{site_source_name}}&utm_medium=paid_social','unknown/unknown']])probe(name,{landingUrl:base+'?'+query},expected);
probe('No referrer / no tags',{},'unknown/unknown');
probe('Internal entry with no stored state',{referrer:'https://mindobirdwatching.com/'},'unknown/unknown');
probe('www internal entry',{referrer:'https://www.mindobirdwatching.com/'},'unknown/unknown');
probe('Storage blocked but consent accepted',{storageBlocked:true,referrer:'https://www.google.com/'},'google/organic');
for(const choice of ['rejected','unknown'])probe('Consent '+choice,{choice,referrer:'https://www.google.com/'});
probe('GPC overrides accepted',{gpc:true,referrer:'https://www.google.com/'});
const same=loadAttribution({landingUrl:base+'?utm_source=meta&utm_medium=paid_social'});same.choose('accepted');results.push({name:'Accept later on same page',source:same.calls[0].body.session.first_touch.source,medium:same.calls[0].body.session.first_touch.medium});
const first=loadAttribution({landingUrl:base+'?utm_source=meta&utm_medium=paid_social'});
const next=loadAttribution({choice:'accepted',landingUrl:'https://mindobirdwatching.com/tours/full-day/',referrer:base});results.push({name:'Accept only after internal navigation',source:next.calls[0].body.session.first_touch.source,medium:next.calls[0].body.session.first_touch.medium,firstPageStored:first.storage.has(attributionKey)});
const known=probe('Consented initial Meta',{landingUrl:base+'?utm_source=meta&utm_medium=paid_social'},'meta/paid_social');
probe('Consented internal navigation',{storedAttribution:JSON.parse(known.storage.get(attributionKey)),landingUrl:'https://mindobirdwatching.com/tours/full-day/',referrer:base},'meta/paid_social');
const expired=JSON.parse(known.storage.get(attributionKey));expired.last_activity_at=new Date(Date.now()-31*60*1000).toISOString();
probe('Later untagged return',{storedAttribution:expired},'unknown/unknown');
console.log(JSON.stringify(results,null,2));
assert.equal(results.filter(r=>r.pass===false).length,0,'Source classification regression');
assert.equal(results.find(r=>r.name==='www internal entry').referrer,null,'Canonical host alias is internal');
for(const name of ['Consent rejected','Consent unknown','GPC overrides accepted'])assert.equal(results.find(r=>r.name===name).requests,0);
