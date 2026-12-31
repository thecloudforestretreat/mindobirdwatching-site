import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const script = readFileSync(new URL('../assets/js/site.js', import.meta.url), 'utf8');
const start = script.indexOf('  var bearHandoffKey =');
const end = script.indexOf('  function trackAttributedClick(', start);
assert.ok(start > 0 && end > start);
const origin = 'https://mindobirdwatching.com';
function fixture() {
  const events = [], storage = new Map();
  const window = { location: new URL(origin), sessionStorage: {
    getItem: key => storage.get(key),
    setItem: (key,value) => storage.set(key,value),
    removeItem: key => storage.delete(key)
  }};
  const ctx = vm.createContext({window, analyticsAllowed: () => true, sendEvent: (...v) => events.push(v)});
  vm.runInContext(script.slice(start, end), ctx);
  return {ctx, events, storage, window};
}

for (const [source, target] of Object.entries(fixture().ctx.quitoDestinations)) {
  const page = readFileSync(new URL('..'+source+'index.html',import.meta.url),'utf8');
  const links = page.match(/<a [^>]+data-analytics-event="cta_click"[^>]*>/g).filter(x=>x.includes('href="'+target+'"'));
  assert.equal(links.length,2);
  for (const tag of links) {
    const placement = tag.match(/data-analytics-location="([^"]+)"/)[1];
    test(source+' '+placement+' records one consented navigation and drops expired or unrelated data',()=>{
      const {ctx,events,storage,window}=fixture();
      window.location = new URL(source+'?visitor=private',origin);
      const anchor = {href:origin+target,matches:()=>true};
      const click=(flags={})=>ctx.queueBearHandoff({button:0,...flags},anchor,'cta_click',{cta_location:placement});
      assert.equal(click({ctrlKey:true}),false);
      assert.equal(click({defaultPrevented:true}),false);
      assert.equal(storage.size,0);
      assert.equal(click(),true);
      assert.ok(!JSON.stringify([...storage.values()]).includes('private'));
      window.location=new URL(target,origin);
      ctx.consumeBearHandoff();
      ctx.consumeBearHandoff();
      assert.equal(events.length,1);
      assert.equal(events[0][0],'cta_click');
      assert.equal(events[0][1].cta_location,placement);
      assert.equal(events[0][2],source);
      assert.equal(storage.size,0);
      for(const record of [{at:Date.now()-20000,source,placement},{at:Date.now(),source,placement:'other'}]){
        storage.set(ctx.bearHandoffKey,JSON.stringify(record));
        ctx.consumeBearHandoff();
      }
      window.location=new URL(source,origin);
      ctx.analyticsAllowed=()=>false;
      assert.equal(click(),false);
      assert.equal(storage.size,0);
      ctx.analyticsAllowed=()=>true;
      assert.equal(click(),true);
      ctx.analyticsAllowed=()=>false;
      window.location=new URL(target,origin);
      ctx.consumeBearHandoff();
      assert.equal(storage.size,0);
      assert.equal(events.length,1);
    });
  }
}

for (const [source, destination] of Object.entries(fixture().ctx.itineraryDestinations)) {
  test('Planning continuation is one consented, localized step, not a lead: '+source,()=>{
    const {ctx,window,storage,events}=fixture();
    ctx.URLSearchParams=URLSearchParams;
    const doc=readFileSync(new URL('..'+source+'index.html',import.meta.url),'utf8');
    assert.ok(!doc.includes('form_submit_success'));
    assert.ok(doc.includes("source_page: location.pathname"));
    window.location=new URL(source,origin);
    ctx.storePlanningClick(source,'itinerary_builder');
    assert.equal([...storage.values()].some(s=>s.includes('visitor_notes')),false);
    window.location=new URL(destination+'?itinerary=1&source_page='+encodeURIComponent(source)+'&planning_notes=visitor_notes',origin);
    ctx.consumeBearHandoff();
    ctx.consumeBearHandoff();
    assert.equal(events.length,1);
    assert.equal(events[0][0],'itinerary_continue');
    assert.equal(events[0][1].cta_location,'itinerary_builder');
    assert.equal(events[0][2],source);
    assert.ok(!JSON.stringify(events).includes('visitor_notes'));
    for(const query of ['', '?itinerary=1&source_page=/elsewhere/', '?source_page='+source]) {
      ctx.storePlanningClick(source,'itinerary_builder');
      window.location=new URL(destination+query,origin);
      ctx.consumeBearHandoff();
      assert.equal(storage.size,0);
      assert.equal(events.length,1);
    }
    ctx.storePlanningClick(source,'itinerary_builder');
    ctx.analyticsAllowed=()=>false;
    window.location=new URL(destination+'?itinerary=1&source_page='+source,origin);
    ctx.consumeBearHandoff();
    assert.equal(storage.size,0);
    assert.equal(events.length,1);
  });
}
