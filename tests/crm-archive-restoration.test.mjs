import fs from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';
const html=fs.readFileSync(new URL('../admin/guest-crm/index.html',import.meta.url),'utf8');
const workflow=JSON.parse(fs.readFileSync(new URL('../deployment/multi-invoice-ledger/MBW-CRM-Admin-API-multi-invoice.json',import.meta.url),'utf8'));
const prepare=workflow.nodes.find(n=>n.name==='Update Inquiry - Prepare Row').parameters.jsCode;
function source(name){const match=html.match(new RegExp('      (?:async )?function '+name+'\\('));assert.ok(match,name);const start=match.index;const next=html.slice(start+match[0].length).search(/\n      (?:async )?function /);return html.slice(start,next<0?undefined:start+match[0].length+next)}
const clean=v=>String(v??'').trim(),normalizeStatus=v=>clean(v).toLowerCase().replace(/[-\s]+/g,'_')||'new';
function harness(row,{fail=false,rejectRestore=false}={}){let current=structuredClone(row),backend=structuredClone(row),sent=null;const buttons=[{disabled:false},{disabled:false}];const c={clean,normalizeStatus,normalizePayment:normalizeStatus,isArchivedStatus:r=>typeof r==='object'?r.is_archived==='Yes'||r.status==='duplicate':r==='duplicate',normalizeTourItems:r=>JSON.parse(r.tour_items_json||'[]'),primaryTourItemFromRecord:r=>JSON.parse(r.tour_items_json||'[]').find(x=>x.id==='primary')||{},serializeTourItems:JSON.stringify,isClosedStatus:v=>["completed","cancelled","did_not_book","duplicate"].includes(v),extractRecords:v=>v.record?[v.record]:[],normalizePriority:v=>v,autoPriority:()=> 'normal',datePlusDays:()=> '2026-10-23',Date,getSelected:()=>current,els:{markDuplicateBtn:buttons[0],detailMarkDuplicateBtn:buttons[1]},state:{records:[current]},normalizeCrmRecord:r=>r,saveLocalRecords(){},fillForm(){},render(){},showToast(){},updateDuplicateActionButtons(){},api:async(action,payload)=>{sent=payload;if(fail)throw Error('test failure');if(rejectRestore)return {record:backend};const result=vm.runInNewContext('(function(){'+prepare+'})()',{ $:()=>({first:()=>({json:payload})}),$input:{all:()=>[{json:backend}]},Date});backend=structuredClone(result[0].json.record);return result[0].json;}};vm.createContext(c);for(const n of ['inferRestoredStatus','savedInquiryFromResponse','restoreDuplicateRecord','archiveDuplicateRecord'])vm.runInContext(source(n),c);return{c,buttons,get backend(){return backend},get sent(){return sent},get local(){return c.state.records[0]}};}
const row=(archive='No')=>({inquiry_id:'QA',status:'duplicate',is_archived:archive,payment_status:'payment_pending',tour_items_json:JSON.stringify([{id:'primary',status:'duplicate',duration:'Half Day',price:'65'},{id:'night',status:'new',duration:'Evening'},{id:'old',status:'cancelled'}]),internal_notes:'QA ONLY'});
for(const archive of ['Yes','No'])test('explicit restore persists through backend lifecycle guard when archive flag is '+archive,async()=>{const h=harness(row(archive));await h.c.restoreDuplicateRecord();assert.equal(h.backend.status,'payment_pending');assert.equal(h.backend.is_archived,'No');assert.equal(h.sent.record.lifecycle_override,'Yes');assert.equal(h.local.lifecycle_override,undefined);const items=JSON.parse(h.backend.tour_items_json);assert.equal(items[0].status,'payment_pending');assert.equal(items[0].price,'65');assert.equal(items[1].status,'new');assert.equal(items[2].status,'cancelled');assert.ok(h.buttons.every(b=>b.disabled===false));});
test('normal updates still cannot reopen terminal records',()=>{const existing=row('No'),payload={record:{inquiry_id:'QA',status:'payment_pending'}};const result=vm.runInNewContext('(function(){'+prepare+'})()',{ $:()=>({first:()=>({json:payload})}),$input:{all:()=>[{json:existing}]},Date});assert.equal(result[0].json.record.status,'duplicate')});
test('restore failures leave records archived and release both buttons',async()=>{const h=harness(row(),{fail:true});await h.c.restoreDuplicateRecord();assert.equal(h.local.status,'duplicate');assert.equal(h.backend.status,'duplicate');assert.ok(h.buttons.every(b=>b.disabled===false))});
test('active records cannot invoke the archive restore override',async()=>{const h=harness({...row(),status:'booked',is_archived:'No'});await h.c.restoreDuplicateRecord();assert.equal(h.sent,null)});
test('archive audit marker survives refresh and preserves exact prior stage including New and completed',()=>{const h=harness(row());for(const status of ['new','booked','payment_pending','completed','cancelled']){const archived=h.c.archiveDuplicateRecord({...row(),status,is_archived:'No'},'Archived for QA');delete archived.previous_status;assert.equal(h.c.inferRestoredStatus(archived),status)}});
test('previous inquiry stage takes precedence over an unconfirmed add-on',()=>{const h=harness(row());assert.equal(h.c.inferRestoredStatus({...row(),previous_status:'booked'}),'booked')});

test('an unconfirmed server restore is never displayed as successful',async()=>{const h=harness(row(),{rejectRestore:true});await h.c.restoreDuplicateRecord();assert.equal(h.local.status,'duplicate');assert.ok(h.buttons.every(b=>b.disabled===false))});

test('blank previous status does not become New before payment evidence is checked',()=>{const h=harness(row());assert.equal(h.c.inferRestoredStatus({...row(),previous_status:'',_source_status:'duplicate'}),'payment_pending')});

function manualArchiveHarness(initial, {conflict = false, unsaved = false} = {}) {
  let backend = structuredClone(initial);
  const requests = [];
  const buttons = Array.from({length:4}, () => ({}));
  const c = {
    clean, normalizeStatus, Date,
    yesValue: value => clean(value).toLowerCase()==='yes',
    isArchivedStatus: record => record?.is_archived==='Yes'||record?.status==='duplicate',
    extractRecords: response => response.records,
    els: {
      modeInput:{value:'update'}, archiveRecordBtn:buttons[0], detailArchiveRecordBtn:buttons[1],
      markDuplicateBtn:buttons[2], detailMarkDuplicateBtn:buttons[3]
    },
    state:{records:[structuredClone(initial)]},
    recordSaveInFlight:false, recordSaveGeneration:0,
    window:{confirm:()=>true},
    hasUnsavedTourChanges:()=>unsaved,
    getSelected:()=>c.state.records[0],
    normalizeCrmRecord: record=>({...record,_source_status:record.status}),
    fillForm(){}, saveLocalRecords(){}, render(){}, showToast(){},
    async saveInquiryWithReadback(action,payload,followup,verify){
      requests.push({action,payload});
      if(conflict) throw new Error('inquiry_revision_conflict');
      const updated=vm.runInNewContext('(function(){'+prepare+'})()',{
        $:()=>({first:()=>({json:payload})}), $input:{all:()=>[{json:backend}]}, Date
      })[0].json.record;
      backend=structuredClone(updated);
      return verify({records:[backend]},payload.record);
    }
  };
  vm.createContext(c);
  for(const name of ['applyDuplicateFamilyArchives','savedArchiveFromResponse','handleArchiveAction','updateDuplicateActionButtons']) vm.runInContext(source(name),c);
  return {c,requests,buttons,get backend(){return backend;}};
}

test('manual archive and restore preserve the original stage, services and matching records',async()=>{
  const original={...row('No'),status:'completed',archive_reason:'',availability_status:'available',
    inquiry_id:'INQ-ARCHIVE-QA',updated_at:'2026-10-22T00:00:00.000Z'};
  const h=manualArchiveHarness(original);
  const other={inquiry_id:'INQ-OTHER-QA',status:'completed'};
  h.c.state.records.push(other);
  await h.c.handleArchiveAction();
  assert.equal(h.requests.length,1);
  const {payload}=h.requests[0];
  assert.equal(payload.expected_updated_at,original.updated_at);
  assert.equal(payload.expected_archived,false);
  assert.deepEqual(Object.keys(payload.record).sort(),['archive_reason','archived_at','inquiry_id','is_archived','status']);
  assert.equal(h.backend.is_archived,'Yes');
  assert.equal(h.backend.archive_reason,'manual');
  assert.equal(h.backend.status,'completed');
  assert.equal(h.backend.tour_items_json,original.tour_items_json);
  assert.equal(h.backend.availability_status,'available');
  assert.equal(h.c.state.records[1],other);
  assert.equal(h.buttons[0].textContent,'Restore Record');
  assert.equal(h.buttons[2].hidden,true);

  await h.c.handleArchiveAction();
  assert.equal(h.requests.length,2);
  assert.equal(h.requests[1].payload.expected_archived,true);
  assert.equal(h.backend.is_archived,'No');
  assert.equal(h.backend.archived_at,'');
  assert.equal(h.backend.archive_reason,'');
  assert.equal(h.backend.status,'completed');
  assert.equal(h.backend.tour_items_json,original.tour_items_json);
  assert.equal(h.backend.availability_status,'available');
  assert.equal(h.buttons[0].textContent,'Archive Record');
  assert.equal(h.buttons[2].hidden,false);
});

test('manual archive does not discard editor changes or apply an unverified write',async()=>{
  const original={...row('No'),status:'completed',inquiry_id:'INQ-ARCHIVE-QA'};
  const dirty=manualArchiveHarness(original,{unsaved:true});
  await dirty.c.handleArchiveAction();
  assert.equal(dirty.requests.length,0);
  const conflicted=manualArchiveHarness(original,{conflict:true});
  await conflicted.c.handleArchiveAction();
  assert.equal(conflicted.requests.length,1);
  assert.equal(conflicted.c.state.records[0].is_archived,'No');
  assert.equal(conflicted.buttons[0].disabled,false);
});
