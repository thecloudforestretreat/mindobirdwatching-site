import fs from 'node:fs';import vm from 'node:vm';import test from 'node:test';import assert from 'node:assert/strict';
const html=fs.readFileSync(new URL('../admin/guest-crm/index.html',import.meta.url),'utf8');
function source(name){const start=html.indexOf('      function '+name+'(');assert.ok(start>=0,name);const end=html.indexOf('\n      function ',start+1);return html.slice(start,end<0?undefined:end)}
function adapter(rows,items=[]){const c={normalizeTourItems:()=>items,calendarEntriesForRecord:()=>rows,primaryTourItemFromRecord:()=>({}),assignmentMatchedTourItem:a=>({id:a.service_item_id}),clean:v=>String(v??'').trim(),productCodeFromValue:v=>String(v||'').split(' ')[0],productTitle:v=>v||'',normalizeStatus:v=>v||'',isClosedStatus:v=>['completed','cancelled'].includes(v),isBookedCalendarService:r=>['booked','completed'].includes(r.status),isTransportItem:i=>String(i.product_selected||'').startsWith('TRANS'),toDateValue:v=>v||'',assignmentCalendarProvider:a=>a.provider||{}};vm.createContext(c);vm.runInContext(source('preparationServices'),c);return c;}
test('adapter preserves authoritative assignment route, times, provider and informed state without modifying source',()=>{const assignment={service_item_id:'bear',service_date:'2026-10-29',provider_name:'Other',provider_name_other:'QA Guide',provider_informed:'Yes',assignment_status:'confirmed',start_time:'5:00',end_time:'13:00',pickup_location:'Assigned lodge',dropoff_location:'Quito',provider:{phone_number:'QA Contact'}},item={id:'assignment',tour:'Bear tour',product_selected:'OSO001 - Bear tour',date:'2026-10-29',status:'booked'},rows=[{status:'booked',_calendar_item:item,_calendar_assignment:assignment}],before=JSON.stringify(rows);const c=adapter(rows,[{id:'bear',pickup_location:'Old pickup'}]),s=c.preparationServices({status:'booked',guest_count:'3',pickup_location:'Old pickup'})[0];assert.equal(s.pickup,'Assigned lodge');assert.equal(s.dropoff,'Quito');assert.equal(s.providerName,'QA Guide');assert.equal(s.providerPhone,'QA Contact');assert.equal(s.providerInformed,true);assert.equal(s.guests,'3');assert.equal(JSON.stringify(rows),before)});
test('adapter honors saved flexible activity mode while fixed birding products still require times',()=>{for(const [code,expected]of [['MBW012',true],['MBW004',false],['MBW016',false]]){const item={id:'service',product_selected:code+' - Tour',tour:'Tour',status:'booked',schedule_mode:'flexible'};const s=adapter([{status:'booked',_calendar_item:item}]).preparationServices({status:'booked'})[0];assert.equal(s.flexible,expected)}});
test('read-only overview hooks, guarded copying and preparation filters survive CRM restoration',()=>{assert.match(html,/data-view="preparation"/);assert.match(html,/id="preparationView"/);assert.match(source('render'),/renderPreparationOverview\(\)/);assert.match(source('renderPreparationOverview'),/refreshRetryAttempt===0/);assert.match(html,/if\(!preparationCanCopy\(model\)\)/);assert.match(html,/preparationShow=event.target.value/);assert.match(html,/preparationRep=event.target.value/)});

test('copying a previously ready draft is blocked during refresh and after a refresh failure',()=>{const c={state:{operationsStatus:'ready'},refreshInFlight:false,refreshRetryAttempt:0};vm.createContext(c);vm.runInContext(source('preparationCanCopy'),c);assert.equal(c.preparationCanCopy({ready:true}),true);c.refreshInFlight=true;assert.equal(c.preparationCanCopy({ready:true}),false);c.refreshInFlight=false;c.refreshRetryAttempt=1;assert.equal(c.preparationCanCopy({ready:true}),false);c.refreshRetryAttempt=0;c.state.operationsStatus='error';assert.equal(c.preparationCanCopy({ready:true}),false);assert.equal(c.preparationCanCopy(null),false)});

test('preparation card styles and mobile stacking are included in the CRM stylesheet',()=>{const style=html.match(/<style[^>]*>([\s\S]*?)<\/style>/)[1];assert.match(style,/\.prepCard\{display:grid/);assert.match(style,/@media\(max-width:1100px\).*\.prepCard\{grid-template-columns:minmax\(0,1fr\)/)});

test('adapter carries the linked saved itinerary date separately from the assignment date',()=>{
 const assignment={service_item_id:'primary',service_date:'2026-11-20'},item={id:'assignment',date:'2026-11-20',product_selected:'MBW006 - Tour',status:'booked'};
 const s=adapter([{status:'booked',_calendar_item:item,_calendar_assignment:assignment}],[{id:'primary',date:'2026-11-22'}]).preparationServices({status:'booked'})[0];
 assert.equal(s.date,'2026-11-20');assert.equal(s.itineraryDate,'2026-11-22');
 const unlinked=adapter([{status:'booked',_calendar_item:item,_calendar_assignment:{service_date:'2026-11-20'}}]).preparationServices({status:'booked'})[0];assert.equal(unlinked.itineraryDate,'');
});

test('confirmation handoff stops before creating a snapshot when an active linked date conflicts',()=>{
 const c={state:{operationsStatus:'ready'},hasUnsavedTourChanges:()=>false,getSelected:()=>({}),preparationServices:()=>[{date:'2026-11-20',itineraryDate:'2026-11-22',status:'booked'}],showToast:message=>c.message=message};
 vm.createContext(c);vm.runInContext(source('openConfirmationTool'),c);c.openConfirmationTool();assert.match(c.message,/Review assignment dates/);
});

test('live refresh renders records when Safari cannot persist settings, snapshot, or timestamp', async () => {
 const refresh=html.slice(html.indexOf('      async function refreshCrm('),html.indexOf('      async function loadGlobalOperationsData('));
 const record={inquiry_id:'sample'};
 const status={textContent:'',dataset:{}};
 for(const blocked of ['mbwCrmApiUrl','mbwCrmRecords','mbwCrmLastRefresh']){
  const state={records:[],operationsStatus:'ready'};
  const identity=value=>value;
  const writes=new Map();
  let rendered,requested;
  const context={
   state,document:{getElementById:()=>status},formatDateTime:()=>"today",els:{modeInput:{value:'update'},apiUrlInput:{value:'/crm'}},
   refreshInFlight:false,recordSaveInFlight:false,recordSaveGeneration:0,refreshRetryTimer:0,refreshRetryAttempt:0,
   localStorage:{setItem(key,value){if(key===blocked)throw new DOMException('The quota has been exceeded.','QuotaExceededError');writes.set(key,value);}},
   clean:identity,hasUnsavedTourChanges:()=>false,renderPreparationOverview(){},
   async api(action){requested=action;return [record];},
   applyDuplicateFamilyArchives:identity,extractRecords:identity,hasMeaningfulCrmData:()=>true,
   normalizeCrmRecord:identity,dedupeRecords:identity,mergeLiveWithLocal:identity,
   async loadGlobalOperationsData(){},fillForm(){},getSelected:()=>record,
   loadLocalRecords(){assert.fail('A successful refresh must not fall back to the cached snapshot');},
   isArchivedStatus:()=>false,render(){rendered=state.records[0];},clearTimeout(){},showToast(){},
  };
  await vm.runInNewContext(source('writeLocalCache')+source('saveLocalRecords')+source('setCrmStatus')+source('needsGlobalOperations')+refresh+'\nrefreshCrm(false)',context);
  assert.equal(requested,'list_inquiries');
  assert.equal(rendered,record);
  assert.ok(state.lastRefresh);
  assert.equal(status.textContent,'Live data loaded · today');
  assert.equal(writes.has('mbwCrmLastRefresh'),blocked==='mbwCrmApiUrl');
 }
});
