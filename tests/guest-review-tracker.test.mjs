import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { addGuestTrackerReconciliation, guestTrackerUpdates } from '../n8n/guest-review-carousels.mjs';

const row = (id, changes = {}) => ({source:'guest_review:'+id,...changes});
const tracked = (id, Status = 'Draft', changes = {}) => ({'Review ID':id,Status,...changes});
const schedule = {approval_status:'APPROVED',scheduled_date:'12/15/2026',scheduled_time:'3:10 PM'};
const posted = {
  ...schedule,status:'Published',post_to_instagram:true,post_to_facebook:true,
  instagram_post_id:'ig-1',instagram_permalink:'https://www.instagram.com/p/example/',
  facebook_post_id:'fb-1',instagram_published_date:'2026-12-15T20:11:00Z',
};

test('matches by Review ID and distinguishes drafted, scheduled and posted', () => {
  const result = guestTrackerUpdates([
    row('guest-draft'),row('guest-schedule',schedule),row('guest-posted',posted),
    row('guest-partial',{...posted,status:'Partial',facebook_post_id:''}),
    {source:'admin_carousel_studio',...schedule},
  ],[
    tracked('guest-schedule'),tracked('guest-draft'),tracked('guest-posted'),
    tracked('guest-partial'),tracked('unused-review'),
  ]);
  assert.deepEqual(result.stages,[
    {'Review ID':'guest-schedule',Status:'Scheduled'},
    {'Review ID':'guest-draft',Status:'Drafted'},
    {'Review ID':'guest-partial',Status:'Scheduled'},
  ]);
  assert.deepEqual(result.posted,[{
    'Review ID':'guest-posted',Status:'Posted','Posted on':'2026-12-15T20:11:00Z',
    'Instagram link':'https://www.instagram.com/p/example/','Facebook link':'https://www.facebook.com/fb-1',
  }]);
});

test('skips ambiguous IDs, leaves existing posts intact and writes only changes', () => {
  const result = guestTrackerUpdates([
    row('duplicated'),row('duplicated',schedule),row('duplicate-sheet'),
    row('saved-post',schedule),row('already-drafted'),
    row('needs-reapproval',{...schedule,approval_status:'NEEDS_REVIEW'}),
  ],[
    tracked('duplicated'),tracked('duplicate-sheet'),tracked('duplicate-sheet'),
    tracked('saved-post','Posted'),tracked('already-drafted','Drafted'),tracked('needs-reapproval','Scheduled'),
  ]);
  assert.deepEqual(result,{stages:[{'Review ID':'needs-reapproval',Status:'Drafted'}],posted:[]});
  const verified = tracked('published-on-ig','Posted',{
    'Posted on':'2026-12-15','Instagram link':'https://www.instagram.com/p/saved-link/',
  });
  assert.deepEqual(guestTrackerUpdates([row('published-on-ig',{
    status:'Published',post_to_instagram:true,instagram_post_id:'ig-1',
  })],[verified]),{stages:[],posted:[]});
});

test('publisher reconciliation keeps the existing publication path and writes only status on stage changes', () => {
  const original = {
    id:'amJSB6Fws5BQozYM',
    nodes:[
      {name:'[CORE] Scheduled Trigger'},
      {name:'[CORE] Load ai_carousels',position:[0,0]},
      {name:'[GUEST] Update Published Tracker Row',type:'n8n-nodes-base.googleSheets',typeVersion:4.7,parameters:{
        operation:'update',sheetName:{value:'carousels'},documentId:{value:'tracker-id'},
        columns:{matchingColumns:['Review ID'],schema:[],value:Object.fromEntries(
          ['Review ID','Status','Posted on','Instagram link','Facebook link'].map(field=>[field,field])),
        },
      },credentials:{googleSheetsOAuth2Api:{id:'fixture'}}},
    ],
    connections:{
      '[CORE] Load ai_carousels':{main:[[{node:'Classify Carousel'}]]},
      '[CORE] Attach Final Status':{main:[[{node:'[GUEST] Update Published Tracker Row'}]]},
    },
  };
  const upgraded = addGuestTrackerReconciliation(original);
  assert.deepEqual(upgraded.connections['[CORE] Attach Final Status'],original.connections['[CORE] Attach Final Status']);
  assert.equal(upgraded.connections['[CORE] Load ai_carousels'].main[0][0].node,'Classify Carousel');
  const writer = upgraded.nodes.find(n=>n.name==='[GUEST] Update Tracker Stages');
  assert.deepEqual(Object.keys(writer.parameters.columns.value),['Review ID','Status']);
  assert.deepEqual(writer.parameters.columns.matchingColumns,['Review ID']);
  const gate = upgraded.nodes.find(n=>n.name==='[GUEST] Collect Reviews for Reconciliation');
  const run = vm.runInNewContext('(function($,$input){'+gate.parameters.jsCode+'})');
  assert.equal(run(()=>({isExecuted:false}),{all(){throw Error('Unexpected lookup');}}).length,0);
  assert.equal(run(()=>({isExecuted:true}),{all:()=>[{json:row('review-id')}]}).length,1);
});

test('calendar and agenda use story-first names for Guest Reviews only', () => {
  const script = readFileSync(new URL('../admin/assets/js/media-studio-v49.js',import.meta.url),'utf8');
  const source = script.slice(script.indexOf('  function calendarItemTitle('),script.indexOf('  function eventHtml('));
  const title = vm.runInNewContext(source+'\ncalendarItemTitle',{clean:v=>String(v??'').trim()});
  assert.equal(title({guestReview:true,title:'Guest Notes · Quest for Five Toucans'}),'Five Toucans');
  assert.equal(title({guestReview:true,title:'Guest Notes · Mindo Night Walk'}),'Night Walk');
  assert.equal(title({guestReview:true,title:'Guest Notes · Tour de oso de anteojos'}),'Osos de anteojos');
  assert.equal(title({guestReview:true,title:'Hummingbird Breakfast'}),'Hummingbird Breakfast');
  assert.equal(title({guestReview:false,title:'Guest Notes · Night Walk'}),'Guest Notes · Night Walk');
  assert.equal((script.match(/calendarItemTitle\(item\)/g)||[]).length,4);
});
