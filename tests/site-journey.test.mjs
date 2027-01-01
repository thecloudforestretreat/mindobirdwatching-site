import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
function assertPlanningChoices(src, locale) {
 const cards=[...src.matchAll(/<article class="journeyCompareCard"[^>]*>([\s\S]*?)<\/article>/g)];
 const hrefs=cards.map(([,body]) => body.match(/href="([^"]+)"/)?.[1]);
 const prefix=locale.startsWith('es/')?'/es/':'/';
 assert.ok(hrefs.every(url=>url?.startsWith(prefix)));
 assert.equal(new Set(hrefs).size,5);
 assert.equal(hrefs.filter(z=>z.startsWith(prefix+'tours/')).length,3);
 const activities=prefix==='/es/'?['caminata-nocturna','tour-de-chocolate']:['night-walk','chocolate-tour'];
 for(const key of activities)assert.ok(hrefs.some(link=>link.endsWith('/'+key+'/')),key);
}
test('paired tour comparisons use owner-confirmed Jewels schedule and preserve language/canonical declarations',()=>{
 for(const [p,time] of [['tours/index.html','6–9 AM'],['es/tours/index.html','6–9 a. m.']]){
 const s=read(p);assert.ok(s.includes(time));assertPlanningChoices(s,p);assert.match(s,/rel="canonical"/);assert.match(s,/hreflang="es"/);
 }
 assert.match(read('tours/jewels-morning-forest-birding/index.html'),/6:00am to 9:00am/);
 assert.match(read('es/tours/joyas-del-bosque-matutino/index.html'),/>3 horas</);
});
test('paired activity hubs expose progressive category filtering and keep unavailable rafting status',()=>{
 for(const p of ['activities/index.html','es/actividades/index.html']){const s=read(p);assert.equal((s.match(/data-activity-filter=/g)||[]).length,5);assert.ok((s.match(/data-activity-categories=/g)||[]).length>=20);assert.match(s,/activity-filter.js/);assert.match(s,/rafting|rafting/);}
});
test('condensed tour collections retain practical guides, FAQs and all main tour formats',()=>{
 for(const p of ['tours/index.html','es/tours/index.html']){const s=read(p);assert.match(s,/journeyFormats/);assert.match(s,/FAQPage/);assert.match(s,/birdwatching-itineraries|itinerarios/);assert.match(s,/night-walk|caminata-nocturna/);assert.match(s,/target-bird|constructor-tour|birds-you-can|aves-que-puedes/);assertPlanningChoices(s,p);}
});
test('footer retains social and WhatsApp controls and exposes paired practical/policy links',()=>{
 const s=read('assets/includes/footer.html');assert.match(s,/footerExploreGrid/);assert.match(s,/mbwWaQuestions/);assert.match(s,/privacy-policy/);assert.match(s,/data-href-es="\/es\/politica-de-privacidad\//);assert.match(s,/data-booking-link/);
});
import vm from 'node:vm';
test('selection analytics emit only known experience labels and ignore private form fields',()=>{
 const source=read('assets/js/site.js'),start=source.indexOf('  function initExperienceSelectionTracking()'),end=source.indexOf('  function initFormTracking()',start);
 const listeners={},events=[];const form={};
 const context={document:{addEventListener:(name,fn)=>listeners[name]=fn},window:{MBWExperienceCatalog:[{en:'Chocolate Tour'}]},sendEvent:(name,data)=>events.push({name,data})};
 vm.runInNewContext(source.slice(start,end)+'\ninitExperienceSelectionTracking();',context);
 const change=field=>listeners.change({target:{closest:()=>form,tagName:'INPUT',checked:true,...field}});
 change({name:'email',value:'private@example.invalid'});change({name:'special_interests',value:'private note'});change({name:'preferred_tour_type',value:'unexpected user text'});assert.equal(events.length,0);
 change({name:'preferred_tour_type',value:'Full-Day Tour'});change({name:'activity_choice',value:'Chocolate Tour',disabled:false});change({name:'activity_choice',value:'private@example.invalid',disabled:false});assert.equal(events.length,2);assert.equal(events[0].name,'tour_selection');assert.equal(events[1].name,'activity_selection');assert.ok(!JSON.stringify(events).includes('private@'));
});
test('edited core pages keep valid JSON-LD, paired languages and canonical targets',()=>{
 for(const p of ['index.html','es/index.html','tours/index.html','es/tours/index.html','activities/index.html','es/actividades/index.html','book-tour/index.html','es/reservar-tour/index.html']){
 const s=read(p);assert.match(s,/rel="canonical"/);assert.match(s,/hreflang="en"/);assert.match(s,/hreflang="es"/);
 for(const m of s.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g))assert.doesNotThrow(()=>JSON.parse(m[1]),p);
 }
});
