import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
// Use file URLs so endpoint-relative imports resolve as they do in production.
const load=async p=>import(new URL('../'+p,import.meta.url));
const intent=await load('functions/api/attribution/contact-intent.js');
const crm=await load('functions/api/attribution/crm-contact.js');
const visitor='v_testvisitor12345',session='s_testsession12345',id='ci_testintent12345';
function database(snapshot){return {event:snapshot?{attribution_snapshot:snapshot}:null,intent:{contact_intent_id:id,visitor_id:visitor,session_id:session,channel:'email_form',attribution_quality:'verified'},session:{consent_status:'accepted',visitor_id:visitor,session_id:session,attribution_status:'captured',utm_content:'later_conversion'},prepare(sql){const db=this;return {sql,values:[],bind(...values){this.values=values;return this;},async first(){if(sql.includes('FROM contact_intents'))return db.intent;if(sql.includes('FROM sessions'))return db.session;if(sql.includes('FROM attribution_events'))return db.event?{event_data:JSON.stringify(db.event)}:null;throw Error(sql);}};},async batch(statements){for(const s of statements)if(s.sql.includes('INSERT OR IGNORE INTO attribution_events')&&s.sql.includes('page_url'))this.event=JSON.parse(s.values[7]);}};}
function request(payload,secret=false){return new Request('https://example.test/api/attribution/test',{method:'POST',headers:{'content-type':'application/json',...(secret?{authorization:'Bearer test-only'}:{})},body:JSON.stringify(payload)});}
test('per-enquiry snapshot survives later session campaign changes',async()=>{
 const db=database();const r=await intent.onRequestPost({request:request({contact_intent_id:id,visitor_id:visitor,session_id:session,channel:'email_form',page_url:'https://example.test/book-tour/',attribution:{visitor:{visitor_id:visitor},session:{session_id:session,attribution_status:'captured',utm:{source:'qa_internal',content:'first_conversion'},first_touch:{source:'direct'},last_touch:{source:'qa_internal',content:'first_conversion'}}}}),env:{MBW_ATTRIBUTION_DB:db}});assert.equal(r.status,200);assert.equal(db.event.attribution_snapshot.utm_content,'first_conversion');
 const result=await crm.onRequestPost({request:request({inquiry_id:'INQ-test',contact_intent_id:id},true),env:{MBW_ATTRIBUTION_DB:db,CF_SHARED_SECRET:'test-only'}});const body=await result.json();assert.equal(body.attribution.utm_content,'first_conversion');assert.equal(body.attribution.last_touch_content,'first_conversion');assert.equal(body.attribution.website_session_id,session);
});
test('legacy email enquiry campaigns are never overwritten from mutable sessions',async()=>{const result=await crm.onRequestPost({request:request({inquiry_id:'INQ-test',contact_intent_id:id},true),env:{MBW_ATTRIBUTION_DB:database(),CF_SHARED_SECRET:'test-only'}});const body=await result.json();assert.equal(body.attribution.utm_content,undefined);assert.equal(body.attribution.website_visitor_id,visitor);});
test('raw contact and booking transport fields survive CRM mapping',()=>{const context={};vm.createContext(context);vm.runInContext(read('deployment/multi-invoice-ledger/crm-router.gs'),context);for(const mapper of ['mapContactRow_','mapBookTourRow_']){const row=context[mapper]({transportation_needed:'Yes'},123);assert.equal(row.transportationNeeded,'Yes');assert.equal(context.normalizeInput_(row).transportationNeeded,'Yes');}});

const {setInquiryReference} = await load('functions/_shared/form-attribution.js');
async function agentForm({es=false,failure=0,gpc=false,consent='accepted',badTag=false,invalid=false,other=false}={}) {
  const base='https://mindobirdwatching.com',page=base+(es?'/es/contacto/':'/contact/');
  const tags={utm_source:'chatgpt',utm_medium:'business_agent',utm_campaign:'mbw_business_agent',utm_content:es?'es_contacto':'contact'};
  const body=new URLSearchParams({...tags,utm_medium:'ai_referral',website_visitor_id:visitor,website_session_id:session,
    contact_intent_id:id,consent_status:consent,attribution_status:'captured',attribution_quality:'verified',
    first_touch_source:'google',last_touch_medium:'ai_referral',fbclid:'test',utm_term:'test'});
  const req=new Request(base+(other?'/api/book-tour':'/api/contact'),{method:'POST',headers:{origin:base,
    referer:page+'?'+new URLSearchParams(tags)+(badTag?'&utm_source=other':''),'Sec-GPC':gpc?'1':'0'}});
  let batches=0;
  const db={prepare(){return {bind(){return this},first(){return invalid?null:{visitor_id:visitor}}}},
    async batch(){if(++batches===failure)throw Error('storage unavailable')}};
  await setInquiryReference(body,req,{MBW_ATTRIBUTION_DB:db},page);
  return {fields:Object.fromEntries(body),tags,batches};
}
for(const es of [false,true]) {
  test('agent preserves raw medium and AI channel on successful save, es='+es,async()=>{
    const {fields,tags,batches}=await agentForm({es});
    assert.equal(batches,2); assert.equal(fields.contact_intent_id,id);
    assert.equal(fields.last_touch_medium,'ai_referral');
    for(const k in tags)assert.equal(fields[k],tags[k]);
  });
  for(const failure of [1,2])test('agent retains only unverified tags on storage failure '+failure+', es='+es,async()=>{
    const {fields,tags}=await agentForm({es,failure});
    assert.match(fields.contact_intent_id,/^ci_o_/);
    assert.deepEqual(fields,{...tags,consent_status:'accepted',contact_intent_id:fields.contact_intent_id,attribution_status:'partial',attribution_quality:'unverified'});
  });
}
for(const opt of [{consent:'rejected'},{consent:'unknown'},{gpc:true},{badTag:true},{other:true},{invalid:true}]){
  test('no campaign fallback '+JSON.stringify(opt),async()=>{
    const {fields}=await agentForm({failure:opt.invalid?0:1,...opt});
    assert.equal(fields.attribution_status,'message_only');
    assert.equal(fields.utm_source,undefined);
    assert.equal(fields.website_visitor_id,undefined);
  });
}
