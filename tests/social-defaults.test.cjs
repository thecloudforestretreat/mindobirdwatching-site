const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const browser={MBWMediaTimingExperiments:require('../admin/assets/js/media-timing-experiments.js')};
const clean=v=>String(v??'').trim(),iso=v=>{let s=clean(v),m=s.match(/^(\d+)\/(\d+)\/(\d{4})$/);return m?m[3]+'-'+m[1].padStart(2,'0')+'-'+m[2].padStart(2,'0'):s;};
test('new single-format and same-day defaults use the actual publisher passes',()=>{
 const reel=fs.readFileSync('admin/assets/js/reels-studio.js','utf8'),carousel=fs.readFileSync('admin/assets/js/carousel-studio.js','utf8');
 const rcode=reel.slice(reel.indexOf('function reelExperimentTime'),reel.indexOf('function useTimingRecommendation'));
 const ccode=carousel.slice(carousel.indexOf('function carouselDefaultTime'),carousel.indexOf('function defaultSchedule'));
 const r=rows=>new Function('carouselScheduleRows','isoDate','clean','window',rcode+';return reelDefaultTime;')(rows,iso,clean,browser);
 const c=rows=>new Function('reelScheduleRows','isoDate','clean','window',ccode+';return carouselDefaultTime;')(rows,iso,clean,browser);
 assert.equal(r([])('2026-12-14'),'14:00');assert.equal(c([])('2026-12-14'),'15:10');assert.equal(c([])('2026-12-13'),'11:10');
 assert.equal(r([{scheduled_date:'12/14/2026',status:'Scheduled'}])('2026-12-14'),'12:00');assert.equal(c([{scheduled_date:'12/14/2026',status:'Scheduled'}])('2026-12-14'),'16:10');
 assert.equal(r([])('2027-01-06'),'12:00');assert.equal(r([])('2027-01-13'),'14:00');
 assert.equal(c([])('2027-01-04'),'16:10');assert.equal(c([])('2027-01-11'),'15:10');
 assert.equal(r([{scheduled_date:'12/14/2026',status:'Published'}])('2026-12-14'),'14:00');
});
test('experiment assignments are stable, alternate within weekdays, and exclude existing approvals',()=>{
 const patches=JSON.parse(fs.readFileSync('n8n/social-performance-patches.json')),s=patches.hanQYh1kxgtgIemQ['Plan Reels Action'].jsCode;
 const block=s.slice(s.indexOf('  // Enrol only new approvals'),s.indexOf('  // Approval only changes'));
 const state={},DateTime={fromFormat(value,format){if(format==='h:mm a'){let m=value.match(/^(\d+):(\d+) (AM|PM)$/);return{hour:m?(+m[1]%12+(m[3]==='PM'?12:0)):NaN,minute:m?+m[2]:NaN};}const d=iso(value),n=new Date(d+'T12:00:00Z');return{isValid:!isNaN(n),toISODate:()=>d,weekdayLong:new Intl.DateTimeFormat('en-US',{weekday:'long'}).format(n)};}};
 const run=new Function('row','timingWasApproved','selected','now','DateTime','$getWorkflowStaticData','clean',block);
 const row=id=>({post_id:String(id),reel_id:'test-'+id,scheduled_date:'12/14/2026',scheduled_time:'2:00 PM',supervision_notes:'Reviewed'});
 let a=row(82),b=row(83);for(const r of [a,b])run(r,false,[true,true,true],new Date().toISOString(),DateTime,()=>state,clean);
 assert.equal(a.facebook_publish_state,'TIMING_TEST_PENDING_14');assert.equal(b.facebook_publish_state,'TIMING_TEST_PENDING_17');
 run(a,false,[true,true,true],'now',DateTime,()=>state,clean);assert.equal(Object.keys(state.facebook_timing_test_v1.assignments).length,2);
 let old=row(84);run(old,true,[true,true,true],'now',DateTime,()=>state,clean);assert(!old.facebook_publish_state);
 let explicit={...row(85),scheduled_time:'12:00 PM'};run(explicit,false,[true,true,true],'now',DateTime,()=>state,clean);assert(!explicit.facebook_publish_state);
});

test('automatic approvals remain eligible while prior human approvals stay exempt',()=>{
 const s=JSON.parse(fs.readFileSync('n8n/social-performance-patches.json')).hanQYh1kxgtgIemQ['Plan Reels Action'].jsCode;
 const expression=s.match(/const timingWasApproved=(.*);/)[1];
 const approved=row=>new Function('row','clean','return '+expression)(row,clean);
 assert.equal(approved({approval_status:'APPROVED',final_copy_source:'LOCAL_DOUBLE_PASS_VALIDATED'}),false);
 assert.equal(approved({approval_status:'APPROVED',final_copy_source:'LOCAL_AI_AUTO'}),false);
 assert.equal(approved({approval_status:'APPROVED',final_copy_source:'HUMAN_REVIEWED'}),true);
 assert.equal(approved({approval_status:'APPROVED',final_copy_source:''}),true);
});
test('unpublished test rescheduling retains its arm and updates weekday counts; noon exits cleanly',()=>{
 const s=JSON.parse(fs.readFileSync('n8n/social-performance-patches.json')).hanQYh1kxgtgIemQ['Plan Reels Action'].jsCode;
 const block=s.slice(s.indexOf('const syncTimingSchedule'),s.indexOf("if (action === 'update_reel')"));
 const state={facebook_timing_test_v1:{assignments:{r:{arm:14,weekday:'Thursday',scheduled_date:'12/17/2026'}},weekday_counts:{Thursday:{14:1,17:0}}}};
 const DateTime={fromFormat(v,f){return f==='h:mm a'?{hour:v==='2:00 PM'?14:12,minute:0}:{isValid:true,toISODate:()=>iso(v),weekdayLong:'Wednesday'};}};
 const run=new Function('$getWorkflowStaticData','DateTime','clean','truthy',block+'return syncTimingSchedule;')(()=>state,DateTime,clean,v=>v===true);
 const row={reel_id:'r',scheduled_date:'12/23/2026',scheduled_time:'2:00 PM',post_to_instagram:true,post_to_facebook:true,post_on_youtube:true,supervision_notes:'Reviewed [FB_TIMING_V1 arm=14 weekday=Thursday]'};
 run(row);run(row);assert.equal(state.facebook_timing_test_v1.weekday_counts.Thursday[14],0);assert.equal(state.facebook_timing_test_v1.weekday_counts.Wednesday[14],1);assert.match(row.supervision_notes,/weekday=Wednesday/);assert.equal(row.facebook_publish_state,'TIMING_TEST_PENDING_14');
 assert.throws(()=>run({...row,instagram_publish_claim_id:'ambiguous'}),/Reconcile/);
 row.scheduled_time='12:00 PM';run(row);assert.equal(row.facebook_publish_state,'');assert(!state.facebook_timing_test_v1.assignments.r);assert.equal(state.facebook_timing_test_v1.weekday_counts.Wednesday[14],0);assert(!row.supervision_notes.includes('FB_TIMING'));
});
