import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html=fs.readFileSync(new URL('../admin/guest-crm/index.html',import.meta.url),'utf8');
const script=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).find(s=>s.includes('const CRM_API_DEFAULT'));
const workflow=JSON.parse(fs.readFileSync(new URL('../deployment/multi-invoice-ledger/MBW-CRM-Admin-API-multi-invoice.json',import.meta.url),'utf8'));
const processor=workflow.nodes.find(n=>n.name==='Update Inquiry - Prepare Row').parameters.jsCode;

function harness(record={}){
  const nodes=new Map();
  function node(id){if(!nodes.has(id))nodes.set(id,{value:'',style:{},dataset:{},textContent:'',innerHTML:'',disabled:false,options:[],checked:false,focus(){},showModal(){this.open=true;},classList:{add(){},remove(){},toggle(){}},addEventListener(){},querySelectorAll(){return[];}});return nodes.get(id);}
  const base={inquiry_id:'QA-QUOTE-DATE',guest_id:'QA-GUEST',status:'new',quote_status:'not_sent',quote_sent_at:'',is_archived:'No',source_page:'/book-tour/',created_at:'2026-10-20T10:00:00Z',...record};
  const rows=[structuredClone(base)],calls=[];
  const backend=payload=>new Function('$','$input',processor)(()=>({first:()=>({json:payload})}),{all:()=>rows.map(json=>({json}))})[0].json;
  const context={console,URL,URLSearchParams,Date,Intl,setTimeout:()=>0,clearTimeout:()=>{},location:{hostname:'localhost',search:''},localStorage:{getItem(){return null;},setItem(){}},document:{getElementById:node,addEventListener(){},querySelectorAll(){return[];}},window:{addEventListener(){},scrollTo(){},location:{search:''}},persist:async(action,payload)=>{assert.equal(action,'update_inquiry');calls.push(structuredClone(payload));const saved=backend(payload);assert.notEqual(saved.ok,false);Object.assign(rows[0],saved.record);return saved;}};
  vm.createContext(context);
  vm.runInContext(script.replace('    })();',`globalThis.qa={cache,state,els,fillForm,fillQuoteOptions,formRecord,saveRecord,normalizeCrmRecord,primaryTourItemFromRecord,additionalTourItemsForForm,normalizeTourItems,assignmentTourItems,renderAssignmentTourItems,savedInquiryFromResponse,setApi(fn){api=fn},setOperations(fn){loadGlobalOperationsData=fn},tourFormSnapshot,hasUnsavedTourChanges,refreshCrm,startNewRecord,getFiltered,install(){api=persist;resolveReference=async()=>null;render=()=>{};saveLocalRecords=()=>{};showToast=()=>{};upsert=record=>{state.records=[normalizeCrmRecord(record)]}}};})();`),context);
  const q=context.qa;q.cache();q.install();Object.assign(base,q.normalizeCrmRecord(base));q.state.records=[base];q.state.selectedId=base.inquiry_id;
  for(const [id,value] of Object.entries({modeInput:'update',guestIdInput:base.guest_id,firstNameInput:'QA',fullNameInput:'QA Guest',emailInput:'qa@example.invalid',countryInput:'US',sourceInput:'site_book_tour',tourInput:'Birdwatching',guestCountInput:'2',dateInput:'2099-11-26',recordStatusInput:base.status,quoteStatusInput:base.quote_status,paymentStatusInput:'unpaid',serviceTypeInput:'Birdwatching',priorityInput:'normal',followupInput:'2099-11-01'}))node(id).value=value;
  function load(){
    const current=q.state.records[0];
    const primary=q.primaryTourItemFromRecord(current);
    node('productSelectedInput').value=current.product_selected||primary.product_selected;
    node('durationInput').value=current.duration_preference||primary.duration;
    const extras=q.additionalTourItemsForForm(current);
    q.state.tourItems=extras;
    node('tourItemsList').querySelectorAll=()=>extras.map(item=>({dataset:{id:item.id},querySelector:selector=>{
      const key=selector.match(/data-tour-field="([^"]+)"/)?.[1];
      return {value:({product:item.product_selected,service:item.service_type,date:item.date,guests:item.guests,price:item.price,duration:item.duration,status:item.status,pickup:item.pickup_location,notes:item.notes,tour:item.tour})[key]||''};
    }}));
    return {primary,extras};
  }
  return {q,node,base,rows,calls,load};
}


for(const field of ['tour_add_ons','optional_additions','add_ons']){
  test(field+' keeps legacy night walk, transport and accommodation through repeated actual backend saves',async()=>{
    const h=harness({tour_type:'Birdwatching',requested_date:'2099-11-26',guest_count:'2',[field]:'Tour Format: Either Private or Small Group | Night Walk | Transportation | Accommodation Assistance',contact_intent_id:'ci_qa_preserve',utm_source:'qa_internal'});
    for(let cycle=0;cycle<3;cycle++){
      const {primary,extras}=h.load();
      assert.equal(primary.tour,'Birdwatching');assert.notEqual(primary.product_selected,'MBW016');
      assert.deepEqual(Array.from(extras,i=>i.tour),['Night Walk','Transportation Requested','Accommodation Assistance']);
      assert.deepEqual(Array.from(extras,i=>i.id),['addon-2','addon-3','addon-4']);
      assert.equal(await h.q.saveRecord(),true);
      const saved=JSON.parse(h.rows[0].tour_items_json);
      assert.equal(saved.length,4);assert.equal(saved.filter(i=>i.product_selected==='MBW016').length,1);
      assert.equal(h.rows[0].contact_intent_id,'ci_qa_preserve');assert.equal(h.rows[0].utm_source,'qa_internal');
    }
  });
}
test('structured add-on-only rows remain additional rather than becoming primary',()=>{
  const h=harness({tour_type:'Birdwatching',requested_date:'2099-11-26',tour_items_json:JSON.stringify([{id:'addon-1',tour:'Night Walk',product_selected:'MBW016',status:'new'}])});
  const {primary,extras}=h.load();assert.equal(primary.tour,'Birdwatching');assert.equal(extras.length,1);assert.equal(extras[0].id,'addon-1');
});
test('an explicit primary is selected even when additional rows precede it',async()=>{
  const items=[{id:'night',tour:'Night Walk',product_selected:'MBW016',date:'2099-11-26',price:'35',status:'quoted',custom_ref:'keep-night'},{id:'primary',tour:'Jewels',product_selected:'MBW004',date:'2099-11-26',price:'60',status:'quoted'},{id:'next-day',tour:'Night Walk',product_selected:'MBW016',date:'2099-11-27',price:'35',status:'booked',custom_ref:'keep-next'}];
  const h=harness({tour_type:'Birdwatching',requested_date:'2099-11-26',tour_items_json:JSON.stringify(items)});
  const {primary,extras}=h.load();assert.equal(primary.product_selected,'MBW004');assert.deepEqual(Array.from(extras,i=>i.id),['night','next-day']);
  assert.equal(await h.q.saveRecord(),true);const saved=JSON.parse(h.rows[0].tour_items_json);
  assert.equal(saved.length,3);assert.equal(saved.find(i=>i.id==='next-day').date,'2099-11-27');assert.equal(saved.find(i=>i.id==='next-day').custom_ref,'keep-next');assert.equal(saved.find(i=>i.id==='next-day').status,'booked');assert.equal(saved[0].price,'60');
});
test('explicit legacy primary product remains authoritative and is not duplicated as an add-on',()=>{
  const h=harness({tour_type:'Activity',product_selected:'MBW016',tour_add_ons:'Night Walk'});const {primary,extras}=h.load();assert.equal(primary.product_selected,'MBW016');assert.equal(extras.length,0);
});
test('opening an archived legacy request preserves archive and activity state',()=>{
  const h=harness({tour_type:'Birdwatching',tour_add_ons:'Night Walk',is_archived:'Yes',status:'did_not_book',archived_at:'2026-10-21T10:00:00Z'});const before=JSON.stringify(h.base);const {extras}=h.load();assert.equal(extras.length,1);assert.equal(extras[0].status,'new');assert.equal(JSON.stringify(h.base),before);
});
for(const status of ['deposit_pending','payment_pending','deposit_paid','booked']) test('legacy extras do not prevent direct '+status+' saves',async()=>{
  const h=harness({tour_type:'Birdwatching',tour_add_ons:'Night Walk',status});h.load();h.node('followupInput').value='';assert.equal(await h.q.saveRecord(),true);assert.equal(h.rows[0].status,status);assert.equal(JSON.parse(h.rows[0].tour_items_json).length,2);
});

test('legacy combined activity is expanded identically in the editor and assignment selector',()=>{
 const h=harness({product_selected:'MBW006',tour_type:'Birdwatching',requested_date:'2099-11-26',tour_add_ons:'Other: chocolate tour, orchid garden tour. Both would be nice depending on price and convenience.'});
 const {extras}=h.load();const options=h.q.assignmentTourItems(h.q.state.records[0]);
 for(const item of extras){const option=options.find(row=>row.id===item.id);assert.ok(option,item.id);assert.equal(option.tour,item.tour);assert.equal(option.product_selected,item.product_selected)}
});
test('edited chocolate and orchid dates, rates, statuses and IDs survive three backend saves and selector rebuilds',async()=>{
 const h=harness({product_selected:'MBW006',tour_type:'Birdwatching',requested_date:'2099-11-26',tour_add_ons:'Other: chocolate tour, orchid garden tour'});
 let originalIds;
 for(let cycle=0;cycle<3;cycle++){
  const {extras}=h.load();if(!originalIds)originalIds=extras.map(item=>item.id);
  for(const item of extras){item.date='2099-11-30';item.tour_date='2099-11-30';item.status='booked';item.price=item.tour==='Chocolate Tour'?'15':'10'}
  assert.equal(await h.q.saveRecord(),true);
  const saved=JSON.parse(h.rows[0].tour_items_json);assert.equal(saved.length,3);
  const options=h.q.assignmentTourItems(h.q.state.records[0]);
  for(const id of originalIds){const item=options.find(row=>row.id===id);assert.ok(item);assert.equal(item.date,'2099-11-30');assert.equal(item.status,'booked');assert.ok(['15','10'].includes(item.price))}
  h.q.renderAssignmentTourItems(originalIds[0]);assert.equal(h.node('assignmentTourItem').value,originalIds[0]);assert.match(h.node('assignmentTourItem').innerHTML,/Chocolate Tour/);assert.match(h.node('assignmentTourItem').innerHTML,/Orchid Garden Tour/);
 }
});
test('selector rebuild preserves the assignment being edited and does not reset its schedule or provider',()=>{
 const h=harness({product_selected:'MBW006',tour_add_ons:'Night Walk'});const {extras}=h.load();
 for(const [id,value]of Object.entries({assignmentTime:'09:00',assignmentEndTime:'10:00',assignmentProvider:'QA Provider',assignmentDate:'2099-11-30',assignmentNote:'Keep me'}))h.node(id).value=value;
 h.q.renderAssignmentTourItems(extras[0].id);
 assert.equal(h.node('assignmentTourItem').value,extras[0].id);assert.equal(h.node('assignmentTime').value,'09:00');assert.equal(h.node('assignmentProvider').value,'QA Provider');assert.equal(h.node('assignmentDate').value,'2099-11-30');assert.equal(h.node('assignmentNote').value,'Keep me');
});
for(const background of [false,true])test((background?'background':'manual')+' refresh cannot discard unsaved activity edits',async()=>{
 const h=harness({product_selected:'MBW006',tour_add_ons:'Night Walk'});const {extras}=h.load();h.q.state.tourFormSnapshot=h.q.tourFormSnapshot();
 extras[0].date='2099-11-30';assert.equal(h.q.hasUnsavedTourChanges(),true);
 // The actual refresh function must stop before invoking the backend or rebuilding the form.
 await h.q.refreshCrm(background);assert.equal(h.calls.length,0);assert.equal(h.q.hasUnsavedTourChanges(),true);assert.equal(h.q.tourFormSnapshot().includes('2099-11-30'),true);
});

test('refresh protection covers ordinary CRM fields, not only activity rows',async()=>{
 const h=harness({product_selected:'MBW006',notes:'Saved note'});h.load();h.q.state.tourFormSnapshot=h.q.tourFormSnapshot();
 h.node('notesInput').value='Unsaved operational note';
 assert.equal(h.q.hasUnsavedTourChanges(),true);
 await h.q.refreshCrm(false);
 assert.equal(h.calls.length,0);
 assert.equal(h.node('notesInput').value,'Unsaved operational note');
});


test('save uses the returned persisted row and rejects an acknowledgement without it',async()=>{
 const h=harness({tour_add_ons:'Night Walk'});h.load();
 h.q.setApi(async()=>({ok:true}));assert.equal(await h.q.saveRecord(),false);
 assert.equal(h.node('crmSaveRecovery').hidden,false);
 assert.match(h.node('crmSaveRecoveryMessage').textContent,/QA-QUOTE-DATE/);
 h.q.setApi(async(action,payload)=>({...payload.record,updated_at:'2099-12-01T00:00:00Z'}));
 assert.equal(await h.q.saveRecord(),true);assert.equal(h.q.state.records[0].updated_at,'2099-12-01T00:00:00Z');
});
test('save verifies a committed write by canonical readback when the write returns only an acknowledgement',async()=>{
 const h=harness({tour_add_ons:'Night Walk'});h.load();let committed;
 h.q.setApi(async(action,payload)=>{
  if(action==='update_inquiry'){committed={...payload.record,updated_at:'2099-12-02T00:00:00Z'};return {ok:true};}
  if(action==='list_inquiries')return {ok:true,records:[committed]};
  throw new Error('Unexpected action '+action);
 });
 assert.equal(await h.q.saveRecord(),true);assert.equal(h.q.state.records[0].updated_at,'2099-12-02T00:00:00Z');
});
test('save verifies a committed write by canonical readback after an uncertain write response',async()=>{
 const h=harness({tour_add_ons:'Night Walk'});h.load();let committed;
 h.q.setApi(async(action,payload)=>{
  if(action==='update_inquiry'){committed={...payload.record,updated_at:'2099-12-03T00:00:00Z'};throw new Error('Live CRM save failed: CRM did not confirm the save');}
  if(action==='list_inquiries')return {ok:true,records:[committed]};
  throw new Error('Unexpected action '+action);
 });
 assert.equal(await h.q.saveRecord(),true);assert.equal(h.q.state.records[0].updated_at,'2099-12-03T00:00:00Z');
});
test('save rejects a readback whose record fields do not match the requested edit',async()=>{
 const h=harness({tour_add_ons:'Night Walk',status:'quoted'});h.load();h.node('recordStatusInput').value='booked';
 h.q.setApi(async action=>action==='update_inquiry'?{ok:true}:{ok:true,records:[{...h.base,status:'quoted'}]});
 assert.equal(await h.q.saveRecord(),false);assert.equal(h.node('recordStatusInput').value,'booked');
});
test('save rejects stale returned activity rows and preserves the edited form',async()=>{
 const h=harness({tour_add_ons:'Night Walk'});const {extras}=h.load();extras[0].date='2099-11-30';extras[0].status='booked';
 h.q.setApi(async()=>({record:h.base}));assert.equal(await h.q.saveRecord(),false);
 assert.equal(extras[0].date,'2099-11-30');assert.equal(extras[0].status,'booked');
});
test('a refresh started before a save cannot overwrite the saved activity rows',async()=>{
 const h=harness({tour_add_ons:'Night Walk'});const {extras}=h.load();h.q.state.tourFormSnapshot=h.q.tourFormSnapshot();
 let completeRead;const old=structuredClone(h.base);
 h.q.setApi((action,payload)=>action==='list_inquiries'?new Promise(resolve=>completeRead=resolve):Promise.resolve({record:payload.record}));h.q.setOperations(async()=>{});
 const refreshing=h.q.refreshCrm();extras[0].date='2099-11-30';extras[0].status='booked';
 assert.equal(await h.q.saveRecord(),true);completeRead({records:[old]});await refreshing;
 const saved=JSON.parse(h.q.state.records[0].tour_items_json);assert.equal(saved[1].date,'2099-11-30');assert.equal(saved[1].status,'booked');
});
test('a failed refresh cannot discard activity edits made during the request',async()=>{
 const h=harness({tour_add_ons:'Night Walk'});const {extras}=h.load();h.q.state.tourFormSnapshot=h.q.tourFormSnapshot();let failRead;
 h.q.setApi(()=>new Promise((resolve,reject)=>failRead=reject));
 const refreshing=h.q.refreshCrm();extras[0].date='2099-11-30';failRead(new Error('Offline'));await refreshing;
 assert.equal(extras[0].date,'2099-11-30');assert.equal(h.q.hasUnsavedTourChanges(),true);
});

for(const fail of [false,true]){
  test(`an initial CRM refresh ${fail?'failure':'success'} preserves an inquiry opened with Add New`,async()=>{
    const h=harness();
    let finish;
    h.q.setApi(()=>new Promise((resolve,reject)=>{
      finish=()=>fail?reject(new Error('Offline')):resolve({records:[h.base]});
    }));
    h.q.setOperations(async()=>{});
    const refresh=h.q.refreshCrm();
    h.q.startNewRecord();
    h.node('firstNameInput').value='Draft guest';
    h.node('emailInput').value='draft@example.invalid';
    finish();
    await refresh;
    assert.equal(h.q.state.selectedId,'');
    assert.equal(h.node('inquiryIdDisplay').value,'');
    assert.equal(h.node('modeInput').value,'create');
    assert.equal(h.node('firstNameInput').value,'Draft guest');
    assert.equal(h.node('emailInput').value,'draft@example.invalid');
    if(!fail) assert.equal(h.q.state.records[0].inquiry_id,h.base.inquiry_id);
  });
}

test('an unverified save names its inquiry and leaves an unrelated search usable',async()=>{
  assert.match(html,/<section id="crmSaveRecovery" hidden/);
  const h=harness({full_name:'Robert QA',status:'planning'});
  h.load();
  h.node('firstNameInput').value='Robert';
  h.node('fullNameInput').value='Robert QA';
  h.node('priorityInput').value='high';
  h.q.state.records.push(h.q.normalizeCrmRecord({inquiry_id:'QA-SEARCH-GUEST',full_name:'Search Guest',status:'planning'}));
  const actions=[];
  let saved;
  h.q.setApi(async(action,payload)=>{
    actions.push(action);
    if(action==='update_inquiry'){
      saved={...payload.record,priority:'normal',is_archived:'Yes'};
      return {record:saved};
    }
    assert.equal(action,'list_inquiries');
    assert.equal(payload.filters.inquiry_id,'QA-QUOTE-DATE');
    return {records:[saved]};
  });
  assert.equal(await h.q.saveRecord(),false);
  assert.match(h.node('crmSaveRecoveryMessage').textContent,/Robert QA · QA-QUOTE-DATE/);
  assert.match(h.node('crmSaveRecoveryDetails').textContent,/priority, is_archived/);
  h.node('searchInput').value='Search Guest';
  assert.deepEqual(Array.from(h.q.getFiltered(),row=>row.inquiry_id),['QA-SEARCH-GUEST']);
  assert.deepEqual(actions,['update_inquiry','list_inquiries']);
  await h.node('crmSaveRecoveryRead').onclick();
  assert.match(h.node('crmSaveRecoverySaved').textContent,/QA-QUOTE-DATE.*Priority: normal · Archived: Yes/);
  h.node('crmSaveRecoveryDismiss').onclick();
  assert.equal(h.node('crmSaveRecovery').hidden,true);
  assert.equal(h.node('priorityInput').value,'high');
});

test('loading saved records establishes the baseline after record type defaults are populated',()=>{
  const h=harness({assigned_to:'SS'});
  h.q.fillForm(h.base);
  assert.equal(h.node('assignedToInput').value,'SS');
  assert.equal(h.node('pricingModelInput').value,'retail');
  assert.equal(h.q.hasUnsavedTourChanges(),false);
  h.node('notesInput').value='A real edit';
  assert.equal(h.q.hasUnsavedTourChanges(),true);
});

test('saving an unchanged loaded inquiry makes no API requests',async()=>{
  const h=harness({updated_at:'2099-11-01T00:00:00Z'});
  h.q.fillForm(h.base);
  const actions=[];
  h.q.setApi(async action=>{actions.push(action);return {};});
  assert.equal(await h.q.saveRecord(),true);
  assert.deepEqual(actions,[]);
});

for(const remoteChange of [
  {updated_at:'2099-11-02T00:00:00Z'},
  {is_archived:'Yes'}
]){
  test(`a stale editor preserves its draft without writing after ${Object.keys(remoteChange)[0]} changes`,async()=>{
    const h=harness({updated_at:'2099-11-01T00:00:00Z'});
    h.q.fillForm(h.base);
    h.node('notesInput').value='Keep this local draft';
    const actions=[];
    h.q.setApi(async(action,payload)=>{
      actions.push(action);
      assert.equal(payload.filters.inquiry_id,h.base.inquiry_id);
      return {records:[{...h.base,...remoteChange}]};
    });
    assert.equal(await h.q.saveRecord(),false);
    assert.deepEqual(actions,['list_inquiries']);
    assert.equal(h.node('notesInput').value,'Keep this local draft');
    assert.match(h.node('crmSaveRecoveryMessage').textContent,/changed since you opened it/);
  });
}

test('an edited inquiry with the same saved revision passes the pre-save check',async()=>{
  const h=harness({updated_at:'2099-11-01T00:00:00Z'});
  h.q.fillForm(h.base);
  h.node('notesInput').value='A real edit';
  const actions=[];
  h.q.setApi(async(action,payload)=>{
    actions.push(action);
    if(action==='list_inquiries')return {records:[{...h.base,updated_at:'2099-11-01T00:00:00.000Z'}]};
    return {record:payload.record};
  });
  assert.equal(await h.q.saveRecord(),true);
  assert.deepEqual(actions,['list_inquiries','update_inquiry']);
});

test('n8n routes revision and archive conflicts around the Sheets write',()=>{
  const stored={inquiry_id:'QA-CONFLICT',updated_at:'2099-11-01T00:00:00Z',is_archived:'Yes'};
  const prepare=(precondition)=>new Function('$','$input',processor)(
    ()=>({first:()=>({json:{record:{inquiry_id:stored.inquiry_id},...precondition}})}),
    {all:()=>[{json:stored}]}
  )[0].json;
  for(const precondition of [{expected_updated_at:'2099-10-31T00:00:00Z'},{expected_archived:false}]){
    assert.deepEqual(prepare(precondition),{ok:false,error:'inquiry_revision_conflict'});
  }
  assert.equal(prepare({expected_updated_at:'2099-11-01T00:00:00.000Z',expected_archived:true}).ok,true);
  assert.equal(prepare({}).ok,true);
  assert.equal(workflow.connections['Update Inquiry - Prepare Row'].main[0][0].node,'CRM Inquiry Revision Matched');
  assert.deepEqual(workflow.connections['CRM Inquiry Revision Matched'].main.map(branch=>branch[0].node),[
    'Update CRM Inquiry - Google Sheets','Respond to Admin Page'
  ]);
});

test('server conflict after a successful preflight keeps the draft and skips verification retry',async()=>{
  const h=harness({updated_at:'2099-11-01T00:00:00Z'});
  h.q.fillForm(h.base);
  h.node('notesInput').value='Draft after a concurrent update';
  const actions=[];
  h.q.setApi(async(action,payload)=>{
    actions.push(action);
    if(action==='list_inquiries')return {records:[h.base]};
    assert.equal(payload.expected_updated_at,h.base.updated_at);
    assert.equal(payload.expected_archived,false);
    throw new Error('inquiry_revision_conflict');
  });
  assert.equal(await h.q.saveRecord(),false);
  assert.deepEqual(actions,['list_inquiries','update_inquiry']);
  assert.equal(h.node('notesInput').value,'Draft after a concurrent update');
  assert.match(h.node('crmSaveRecoveryMessage').textContent,/changed while you were editing/);
});

test('custom birding intake never selects custom transportation',()=>{
  const recorded=harness({
    tour_type:'Birdwatching',service_type:'Custom',duration_preference:'Flexible',transportation_needed:'Unknown',
    message_questions:'Looking for half day. No transportation needed.',
    tour_items_json:JSON.stringify([{id:'primary',tour:'Custom / Private Tour',product_selected:'',service_type:'Custom',duration:'Flexible',status:'new'}])
  });
  recorded.node('serviceTypeInput').options=[{value:'Custom'}];
  recorded.q.fillForm(recorded.base);
  assert.equal(recorded.node('productSelectedInput').value,'');
  assert.equal(recorded.node('serviceTypeInput').value,'Custom');
  assert.match(recorded.node('requestedServicesSummary').textContent,/Half-day birdwatching preference/);
  assert.doesNotMatch(recorded.node('requestedServicesSummary').textContent,/Transportation requested/);
  assert.equal(recorded.q.state.tourItems.length,0);
});
