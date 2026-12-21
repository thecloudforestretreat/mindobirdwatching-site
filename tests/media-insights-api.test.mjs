import test from "node:test";
import assert from "node:assert/strict";
import {onRequestGet} from "../functions/api/admin/media-insights/index.js";

test("media insights proxy preserves measured patterns and validated AI guidance",async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async()=>new Response(JSON.stringify({
    updated_at:"2026-10-22T22:18:32Z",
    post_results:[{content_id:"one",tags:[{key:"species:toucan",label:"Toucan",category:"species"}]}],
    observed_patterns:[{id:"format:carousel",metric:"views_or_reach",sample_size:8}],
    ai_guidance:{available:true,metric:"result",items:[{evidence_id:"format:carousel",interpretation:"Measured interpretation",experiment:"Controlled experiment"}]},
    data_health:{stale:false,platforms:{}},
    youtube_audience:{available:true,europe_share_percent:18.4,geographies:[{country:"DE",views:44}]},
    recommendations:{slots:[],experiments:[{id:"youtube:europe:midday",target:"Europe"}]},
    last_successful_sync_at:"2026-10-22T22:18:32Z",
    reddit:{overall:{username:"MindoBirdWatching",followers:58,posts_published:100},retention:{note:"Retained permanently."}},
    platforms:{instagram:{connected:true,metrics:{reach:288}},reddit:{connected:true,metrics:{views:991221},coverage_percent:100}},
  }),{status:200,headers:{"content-type":"application/json"}});
  try{
    const request=new Request("https://mindobirdwatching.com/api/admin/media-insights?period=28d",{headers:{origin:"https://admin.mindobirdwatching.com"}});
    const response=await onRequestGet({request,env:{N8N_ADMIN_MEDIA_INSIGHTS_WEBHOOK_URL:"https://example.test/insights"}});
    const body=await response.json();
    assert.equal(body.observed_patterns[0].id,"format:carousel");
    assert.equal(body.ai_guidance.metric,"result");
    assert.equal(body.post_results[0].tags[0].label,"Toucan");
    assert.equal(body.platforms.reddit.connected,true);
    assert.equal(body.platforms.reddit.metrics.views,991221);
    assert.equal(body.reddit.overall.username,"MindoBirdWatching");
    assert.equal(body.reddit.overall.posts_published,100);
    assert.equal(body.last_successful_sync_at,"2026-10-22T22:18:32Z");
    assert.equal(body.youtube_audience.geographies[0].country,"DE");
    assert.equal(body.recommendations.experiments[0].target,"Europe");
  }finally{globalThis.fetch=original}
});

test("media insights proxy allows the analytics workflow to complete",async()=>{
  const original=globalThis.fetch;
  let timeout;
  globalThis.fetch=async(_url,options)=>{timeout=options.signal;return new Response("{}",{status:200})};
  try{
    const request=new Request("https://mindobirdwatching.com/api/admin/media-insights?period=28d");
    const response=await onRequestGet({request,env:{N8N_ADMIN_MEDIA_INSIGHTS_WEBHOOK_URL:"https://example.test/insights"}});
    assert.equal((await response.json()).reporting_status,"unavailable");
    assert.ok(timeout instanceof AbortSignal);
    assert.equal(timeout.aborted,false);
  }finally{globalThis.fetch=original}
});

test("historical Meta backfills require the expected missing receipt and never replace a live metric", async () => {
  const {applyMetaBackfill} = await import("../functions/_shared/media-insights-backfill.js");
  const source = {content_id:"10",published_date:"2026-10-03",cohort:"current",platform:"Facebook",type:"reel"};
  const expected = {...source,instagram_post_id:"18030268826902480"};
  const data = {
    summary:{instagram_reach:100,total_engagements:10},
    platforms:{instagram:{connected:true,metrics:{views:100,reach:100,engagements:10}}},
    data_health:{platforms:{instagram:{expected:2,matched:1,matched_with_visibility:1,unmatched:1,unresolved:[expected]}}},
    post_results:[source]
  };
  const result = applyMetaBackfill(data);
  assert.equal(result.post_results.length,2);
  assert.equal(result.post_results[1].views,471);
  assert.equal(result.post_results[1].timing_eligible,false);
  assert.equal(result.post_results[1].normalized_24h_total,undefined);
  assert.equal(result.platforms.instagram.metrics.views,571);
  assert.equal(result.data_health.platforms.instagram.unmatched,0);
  assert.equal(applyMetaBackfill(result),result);
  const live = {...data,post_results:[source,{...source,platform:"Instagram",views:900}]};
  assert.equal(applyMetaBackfill(live),live);
  const wrong = {...data,data_health:{platforms:{instagram:{unresolved:[{...expected,instagram_post_id:"other"}]}}}};
  assert.equal(applyMetaBackfill(wrong),wrong);
});
