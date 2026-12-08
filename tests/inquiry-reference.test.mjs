import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
import {onRequestPost} from '../functions/api/attribution/crm-contact.js';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
const href='https://wa.me/15550123456?text=Hello%0APage%3A%20https%3A%2F%2Fmindobirdwatching.com%2Ftours%2Ffull-day%2F';
function config(choice,gpc=false,mode='success',lang='en'){
 const network=[],listeners={},timers=[];
 const document={readyState:'loading',body:{getAttribute:()=>lang},documentElement:{getAttribute:()=>lang},querySelector:()=>null,querySelectorAll:()=>[],addEventListener:(k,v)=>listeners[k]=v,head:{appendChild(){}},createElement:()=>({addEventListener(){},setAttribute(){}})};
 const window={__mbwConsentStatus:choice,crypto:webcrypto,navigator:{globalPrivacyControl:gpc,sendBeacon:(...args)=>{network.push(args);return true;}},location:new URL('https://mindobirdwatching.com/tours/full-day/?utm_source=meta'),setTimeout:f=>{timers.push(f);},MBWAttribution:{prepareContactUrl:url=>{if(mode==='failure')throw Error('reference unavailable');return {url:url+'&prepared=1',contact_intent_id:'ci_testaccepted12345',saved:Promise.resolve(true)};}},console:{error(){}},open:()=>null};
 vm.runInNewContext(read('assets/js/site-config.js'),{window,document,URL,Promise,Blob,Uint8Array,MutationObserver:class{observe(){}}});
 return {api:window.MBW_SITE_CONFIG,network,listeners,window,timers};
}
for(const choice of ['unknown','rejected',undefined])test(`message reference with ${choice} consent sends no attribution`,async()=>{
 const h=config(choice),result=await h.api.prepareAttributedWhatsAppUrl(href);
 assert.match(result.contact_intent_id,/^ci_o_[a-f0-9]{32}$/);assert.match(new URL(result.url).searchParams.get('text'),/Page: https:.*Reference: ci_o_/s);assert.equal(h.network.length,0);
 const again=await h.api.prepareAttributedWhatsAppUrl(result.url);assert.equal(again.contact_intent_id,result.contact_intent_id);
 assert.notEqual((await h.api.prepareAttributedWhatsAppUrl(href)).contact_intent_id,result.contact_intent_id);
});
test('GPC overrides acceptance; Spanish reference remains operational',async()=>{const h=config('accepted',true,'success','es'),r=await h.api.prepareAttributedWhatsAppUrl(href);assert.match(new URL(r.url).searchParams.get('text'),/Referencia: ci_o_/);assert.equal(h.network.length,0);});
test('accepted consent retains attributed reference',async()=>{const h=config('accepted');assert.equal((await h.api.prepareAttributedWhatsAppUrl(href)).contact_intent_id,'ci_testaccepted12345');});
test('script failure yields message reference and one technical report',async()=>{const h=config('accepted',false,'failure');assert.match((await h.api.prepareAttributedWhatsAppUrl(href)).contact_intent_id,/^ci_o_/);assert.equal(h.network.length,1);});
test('timeout yields message reference',async()=>{const h=config('accepted');delete h.window.MBWAttribution;h.window.MBWAttributionReady=new Promise(()=>{});const result=h.api.prepareAttributedWhatsAppUrl(href);h.timers.forEach(f=>f());assert.match((await result).contact_intent_id,/^ci_o_/);});
const context={window:{},document:{addEventListener(){}},URL};vm.runInNewContext(read('admin/assets/js/inquiry-attribution.js'),context);const evidence=context.window.MBWInquiryEvidence;
test('unknown fields are one evidence gap, not inferred Direct',()=>{const d=evidence.describe({contact_intent_id:'ci_example123',first_touch_source:'unknown',last_touch_source:'unknown',utm_source:'unknown',attribution_quality:'partial'});assert.equal(d.source,'');assert.equal(d.verified,false);assert.match(d.explanation,/no external referrer/);});
test('guest evidence round trips separately and strips query data',()=>{const notes=evidence.saveEvidence('Existing note','Google','https://mindobirdwatching.com/tours/?secret=value',{});const r={internal_notes:notes};assert.equal(evidence.reported(r).source,'Google');assert.equal(evidence.reported(r).page,'https://mindobirdwatching.com/tours/');assert.equal(evidence.describe(r).source,'');assert.equal(evidence.describe(r).verified,false);assert.equal(evidence.saveEvidence(notes,'Google','https://mindobirdwatching.com/tours/',r),notes);assert.equal(evidence.saveEvidence(notes,'','',r),'Existing note');});
test('unverified is never verified',()=>{assert.equal(evidence.describe({utm_source:'google',contact_intent_id:'ci_example123',attribution_quality:'unverified'}).verified,false);});
test('campaign builder validates tags and removes stale click identifiers',()=>{const url=new URL(evidence.buildCampaignLink('https://mindobirdwatching.com/tours/?fbclid=old&gtm_debug=old','meta','paid_social','december_2026','video'));assert.equal(url.searchParams.get('utm_campaign'),'december_2026');assert.equal(url.searchParams.has('fbclid'),false);assert.throws(()=>evidence.buildCampaignLink('https://example.com','meta','paid_social','x',''));assert.throws(()=>evidence.buildCampaignLink('https://mindobirdwatching.com','meta','paid_social','Bad name',''));});
const id='ci_o_'+'a'.repeat(32);const req=payload=>new Request('https://mindobirdwatching.com/api/attribution/crm-contact',{method:'POST',headers:{authorization:'Bearer test-only','content-type':'application/json'},body:JSON.stringify(payload)});
test('message-only lookup reads no visitor data and never claims verification',async()=>{const env={CF_SHARED_SECRET:'test-only',MBW_ATTRIBUTION_DB:{prepare(){throw Error('no database access expected');}}};const response=await onRequestPost({request:req({action:'lookup_reference',contact_intent_id:id}),env});const body=await response.json();assert.equal(response.status,200);assert.equal(body.attribution.attribution_quality,'unverified');assert.equal(body.reference_kind,'message_only');assert.equal(body.attribution.website_visitor_id,undefined);});
test('received message reference links idempotently; cannot attach to another inquiry',async()=>{const rows=new Map();const db={prepare(sql){return {values:[],bind(...v){this.values=v;return this;},async run(){if(sql.startsWith('INSERT')&&!rows.has(this.values[0]))rows.set(this.values[0],this.values[1]);},async first(){return {inquiry_id:rows.get(this.values[0])};}};}};const env={CF_SHARED_SECRET:'test-only',MBW_ATTRIBUTION_DB:db};for(let i=0;i<2;i++){const r=await onRequestPost({request:req({action:'link_reference',contact_intent_id:id,inquiry_id:'INQ-test123'}),env});assert.equal(r.status,200);assert.equal((await r.json()).meta_capi.skipped,true);}const r=await onRequestPost({request:req({action:'link_reference',contact_intent_id:id,inquiry_id:'INQ-other123'}),env});assert.equal(r.status,409);assert.equal(rows.size,1);});
test('new endpoint branch still requires authentication',async()=>{const r=await onRequestPost({request:new Request('https://example.test',{method:'POST',body:'{}'}),env:{CF_SHARED_SECRET:'secret',MBW_ATTRIBUTION_DB:{}}});assert.equal(r.status,401);});
test('editing source evidence alone marks the CRM form dirty',()=>{const html=read('admin/guest-crm/index.html');const declaration=html.match(/const recordDirtyFieldIds=(\[[^;]+\]);/)[1];const ids=JSON.parse(declaration);assert.ok(ids.includes('guestReportedSourceInput'));assert.ok(ids.includes('inquiryPageInput'));});
for(const outcome of [false,null,undefined])test(`unconfirmed save ${outcome} becomes message-only`,async()=>{
 const h=config('accepted');h.window.MBWAttribution.prepareContactUrl=()=>({url:href,contact_intent_id:'ci_unsaved12345',saved:Promise.resolve(outcome)});
 const r=await h.api.prepareAttributedWhatsAppUrl(href);assert.match(r.contact_intent_id,/^ci_o_/);assert.equal(h.network.length,1);
});
test('pending server save is covered by the same handoff deadline',async()=>{
 const h=config('accepted');h.window.MBWAttribution.prepareContactUrl=()=>({url:href,contact_intent_id:'ci_unsaved12345',saved:new Promise(()=>{})});
 const p=h.api.prepareAttributedWhatsAppUrl(href);await Promise.resolve();h.timers.forEach(f=>f());assert.match((await p).contact_intent_id,/^ci_o_/);
});
test('unconfirmed existing reference is replaced, never duplicated',async()=>{
 const h=config('accepted');h.window.MBWAttribution.prepareContactUrl=()=>({url:href,contact_intent_id:'ci_unsaved12345',saved:Promise.resolve(false)});
 const u=new URL(href);u.searchParams.set('text',u.searchParams.get('text')+'\nReference: ci_unsaved12345');
 const r=await h.api.prepareAttributedWhatsAppUrl(u.toString());const text=new URL(r.url).searchParams.get('text');assert.equal((text.match(/Reference:/g)||[]).length,1);assert.ok(!text.includes('ci_unsaved12345'));assert.ok(text.includes('Hello'));
});
test('withdrawal while waiting uses message-only without error telemetry',async()=>{
 const h=config('accepted');let finish;h.window.MBWAttribution.prepareContactUrl=()=>({url:href,contact_intent_id:'ci_saved12345',saved:new Promise(r=>finish=r)});
 const p=h.api.prepareAttributedWhatsAppUrl(href);await Promise.resolve();h.window.__mbwConsentStatus='rejected';finish(true);assert.match((await p).contact_intent_id,/^ci_o_/);assert.equal(h.network.length,0);
});
test('late collector load after deadline does not create an orphan contact',async()=>{
 const h=config('accepted');delete h.window.MBWAttribution;let load,attempts=0;h.window.MBWAttributionReady=new Promise(r=>load=r);
 const p=h.api.prepareAttributedWhatsAppUrl(href);h.timers.forEach(f=>f());assert.match((await p).contact_intent_id,/^ci_o_/);
 load({prepareContactUrl(){attempts++;}});await new Promise(r=>setImmediate(r));assert.equal(attempts,0);assert.equal(h.network.length,1);
});
test('missing crypto rejects asynchronously so the click handler can still open WhatsApp',async()=>{
 const h=config('rejected');delete h.window.crypto;let result;assert.doesNotThrow(()=>{result=h.api.prepareAttributedWhatsAppUrl(href);});await assert.rejects(result);assert.equal(h.network.length,0);
});
test('failed receipt reports a save failure, without query or message contents',async()=>{
 const h=config('accepted');h.window.MBWAttribution.prepareContactUrl=()=>({url:href,contact_intent_id:'ci_failed12345',saved:Promise.resolve(false)});
 await h.api.prepareAttributedWhatsAppUrl(href);const payload=JSON.parse(await h.network[0][1].text());assert.equal(payload.error_type,'reference_save_failure');assert.equal(payload.page_url,'https://mindobirdwatching.com/tours/full-day/');assert.equal(payload.contact_intent_id,undefined);
});
for(const mode of ['saved','failed','timeout'])test(`floating widget without config checks receipt: ${mode}`,async()=>{
 const source=read('assets/js/site.js'),start=source.indexOf('    function prepareAttributedWhatsAppLink('),end=source.indexOf('    function reportAttributionFailure(',start);const timers=[];
 const window={__mbwConsentStatus:'accepted',setTimeout:f=>timers.push(f),MBWAttribution:{prepareContactUrl:()=>({url:href,contact_intent_id:'ci_testreceipt',saved:mode==='timeout'?new Promise(()=>{}):Promise.resolve(mode==='saved')})}};
 const c={window,Promise};vm.runInNewContext(source.slice(start,end),c);const pending=c.prepareAttributedWhatsAppLink(href);if(mode==='timeout')timers.forEach(f=>f());
 if(mode==='saved')assert.equal((await pending).url,href);else await assert.rejects(pending);
});
