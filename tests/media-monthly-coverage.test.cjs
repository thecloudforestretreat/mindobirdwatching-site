const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const plan=require('../admin/assets/js/media-weekly-plan.js'),loaded={reels:true,carousels:true};
function slots(month,kind,status='upcoming'){const count=new Date(Number(month.slice(0,4)),Number(month.slice(5)),0).getDate();return Array.from({length:count},(_,i)=>month+'-'+String(i+1).padStart(2,'0')).filter(d=>plan.assess(d,[],loaded).kind===kind).map(date=>({date,type:kind==='reel'?'reel':'carousel',guestReview:kind==='review',status,title:kind+' '+date,id:date}));}
const group=(month,items,kind,today='2026-12-01',data=loaded)=>plan.monthly(month,items,data,today).groups.find(g=>g.kind===kind);
test('targets use actual weekday dates, including leap years and month boundaries',()=>{assert.deepEqual(plan.monthly('2026-12',[],loaded,'2026-12-01').groups.map(g=>g.target),[13,8,10]);assert.deepEqual(plan.monthly('2027-02',[],loaded,'2027-02-01').groups.map(g=>g.target),[14,8,8]);assert.equal(plan.monthly('2028-02',[],loaded,'2028-02-01').groups.reduce((n,g)=>n+g.target,0),29);assert.throws(()=>plan.monthly('2026-13',[],loaded,'2026-12-01'));});
test('published plus approved scheduled slots cover the month exactly once',()=>{let rows=slots('2026-12','reel');rows[0].status='published';rows.push({...rows[0],id:'duplicate'});const g=group('2026-12',rows,'reel');assert.equal(g.target,13);assert.equal(g.covered,13);assert.equal(g.loaded,14);assert.equal(g.published,2);assert.equal(g.scheduled,12);assert.equal(g.extras,1);assert.equal(g.needed,0);assert.equal(g.status,'full');});
test('guest reviews, merchandise extras and duplicate dates do not fill other required slots',()=>{const guest={date:'2026-12-01',type:'carousel',guestReview:true,status:'upcoming'},merch={date:'2026-12-01',type:'carousel',status:'published'};assert.equal(group('2026-12',[guest,merch],'review').covered,1);const c=group('2026-12',[guest,merch],'carousel');assert.equal(c.covered,0);assert.equal(c.extras,1);});
test('drafts stay needed, are counted separately, and failed readiness never inflates coverage',()=>{let rows=slots('2026-12','review');rows[0].status='review';rows[1].coverageReady=false;const g=group('2026-12',rows,'review');assert.equal(g.covered,8);assert.equal(g.needed,2);assert.equal(g.awaitingApproval,1);assert.equal(g.gaps[0].status,'approval');assert.equal(g.gaps[1].status,'attention');});
test('colors reflect the next planning week, later gaps, and overdue publications',()=>{let rows=slots('2026-12','reel');rows.pop();assert.equal(group('2026-12',rows,'reel').status,'range');rows=rows.slice(1);assert.equal(group('2026-12',rows,'reel').status,'low');rows=slots('2026-12','reel');rows[0].coverageOverdue=true;assert.equal(group('2026-12',rows,'reel').covered,12);assert.equal(group('2026-12',rows,'reel').gaps[0].status,'overdue');assert.equal(group('2026-12',rows,'reel').status,'low');});
test('earlier unposted slots are not counted as scheduled; published history remains covered',()=>{let rows=slots('2026-12','reel');let g=group('2026-12',rows,'reel','2026-12-15');assert.equal(g.earlier,6);assert.equal(g.status,'full');assert.equal(g.needed,0);rows.forEach(r=>{if(r.date<'2026-12-15')r.status='published'});g=group('2026-12',rows,'reel','2026-12-15');assert.equal(g.covered,13);assert.equal(g.status,'full');});
test('future months use their opening week and incomplete refreshes stay neutral',()=>{assert.equal(group('2027-01',[],'reel','2026-12-15').status,'low');const g=group('2026-12',slots('2026-12','reel'),'reel','2026-12-01',{reels:false,carousels:true});assert.equal(g.known,false);assert.equal(g.status,'unknown');assert.equal(g.statusLabel,'Refresh needed');});
test('monthly cards are above search, follow month navigation, and reveal review links',()=>{const html=fs.readFileSync('admin/media/index.html','utf8'),js=fs.readFileSync('admin/assets/js/media-studio-v49.js','utf8');assert(html.indexOf('id="monthlyCoverageTitle"')<html.indexOf('class="publishedSearch"'));assert(js.includes('renderMonthlyCoverage();renderMobileDayAgenda()'));assert(js.includes('state.coverageKind===coverage.dataset.coverageKind'));assert(js.includes('window.MBWWeeklyPlan.monthly(month,monthlyCoverageItems(),state.loaded,todayKey())'));assert(js.includes('editorUrl(item)'));assert(html.includes('type="month" id="coverageMonth"'));});

test('readiness requires a scheduled status and coverage date navigation moves the active week',()=>{const s=fs.readFileSync('admin/assets/js/media-studio-v49.js','utf8'),a=s.indexOf('  function monthlyCoverageItems()'),b=s.indexOf('  function renderMonthlyCoverage()',a);const items=[{status:'review',raw:{}},{status:'upcoming',raw:{}}];const run=new Function('state','publishingAssurance',s.slice(a,b)+'return monthlyCoverageItems;')({items},()=>({ready:true,verified:false,verification_overdue:false}));assert.equal(run()[0].coverageReady,false);assert.equal(run()[1].coverageReady,true);assert(s.includes('state.month=dateFromKey(state.calendarSelectedDate);state.calendarType="all"'));});
test('unchanged refreshes preserve expanded coverage details instead of rebuilding them',()=>{const s=fs.readFileSync('admin/assets/js/media-studio-v49.js','utf8'),a=s.indexOf('  var monthlyCoverageMarkup'),b=s.indexOf('  function weeklyPlanFor',a),state={month:'2026-12',coverageKind:'reel'},nodes={monthlyCoverageCards:{writes:0,set innerHTML(v){this.value=v;this.writes++;}},monthlyCoverageDetails:{writes:0,set innerHTML(v){this.value=v;this.writes++;}},monthlyCoverageTitle:{},coverageMonth:{}};const report=plan.monthly('2026-12',[],loaded,'2026-12-15');const run=new Function('state','window','$','monthKey','monthlyCoverageItems','todayKey','formatMonth','dateFromKey','esc','dateLabel','editorUrl',s.slice(a,b)+'return renderMonthlyCoverage;')(state,{MBWWeeklyPlan:{monthly:()=>report}},id=>nodes[id],x=>x,()=>[] ,()=> '2026-12-15',x=>x,x=>x,x=>String(x),x=>x,()=>'/editor/');run();nodes.monthlyCoverageDetails.value='native expanded details';run();assert.equal(nodes.monthlyCoverageCards.writes,1);assert.equal(nodes.monthlyCoverageDetails.writes,1);assert.equal(nodes.monthlyCoverageDetails.value,'native expanded details');report.groups[0].needed--;run();assert.equal(nodes.monthlyCoverageCards.writes,2);assert.equal(nodes.monthlyCoverageDetails.writes,2);});

test('inventory includes off-weekday posts while gaps and colors only use upcoming dates',()=>{
 const reels=Array.from({length:14},(_,i)=>({date:'2026-12-'+String(i+1).padStart(2,'0'),type:'reel',status:'published',id:'r'+i})).concat([16,19,20,23].map(d=>({date:'2026-12-'+d,type:'reel',status:'upcoming',id:'r'+d})));
 const carousels=[2,6,8,12,13,14,15].map(d=>({date:'2026-12-'+String(d).padStart(2,'0'),type:'carousel',status:'published'})).concat([18,21,25,28].map(d=>({date:'2026-12-'+d,type:'carousel',status:'upcoming'})));
 const reviews=[10,15,17,22].map(d=>({date:'2026-12-'+d,type:'carousel',guestReview:true,status:d<=15?'published':'upcoming'}));
 const gs=plan.monthly('2026-12',[...reels,...carousels,...reviews],loaded,'2026-12-15').groups;
 assert.deepEqual(gs.map(g=>[g.loaded,g.published,g.scheduled,g.needed,g.status]),[[18,14,4,3,'range'],[11,7,4,0,'full'],[4,2,2,3,'range']]);
 assert.deepEqual(gs.map(g=>g.upcomingGaps.map(x=>x.date)),[['2026-12-26','2026-12-27','2026-12-30'],[],['2026-12-24','2026-12-29','2026-12-31']]);
 assert.equal(gs[1].earlier,3);assert.equal(gs[2].earlier,3);
});
test('past months are historical and monthly inventory includes drafts and failed posts',()=>{
 const rows=[{date:'2026-11-01',type:'reel',status:'review'},{date:'2026-11-02',type:'reel',status:'failed'}];
 const g=group('2026-11',rows,'reel','2026-12-15');assert.equal(g.loaded,2);assert.equal(g.awaitingApproval,1);assert.equal(g.needsAttention,1);assert.equal(g.needed,0);assert.equal(g.statusLabel,'Month complete');
});

test('the Monday pilot adds reel coverage only at 1 PM alongside regular carousel coverage',()=>{
 const date='2027-01-04';
 const reel={date,type:'reel',time:'1:00 PM',status:'upcoming'};
 const carousel={date,type:'carousel',time:'4:10 PM',status:'upcoming'};
 const rows=[reel,carousel,{...reel,date:'2027-01-18',time:'2:00 PM'}];
 const report=plan.monthly('2027-01',rows,loaded,'2027-01-01');
 assert.equal(report.groups[0].target,16);
 assert.equal(report.groups[0].covered,1);
 assert.equal(report.groups[0].extras,1);
 assert.equal(report.groups[1].covered,1);
 assert.equal(plan.assess(date,rows,loaded).offPlan,0);
 assert.equal(plan.assess('2027-01-11',[{...reel,date:'2027-01-11'}],loaded).offPlan,1);
});
