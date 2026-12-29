import test from "node:test";
import assert from "node:assert/strict";
import {createRequire} from "node:module";

const require=createRequire(import.meta.url);
const analytics=require("../admin/assets/js/media-analytics.js");

const posts=[
  {content_id:"a",platform:"Instagram",type:"reel",published_date:"2026-10-20",publish_day:"Tuesday",publish_hour:7,result:100,engagements:10,denominator:100,engagement_rate:10,tags:[{key:"species:yellow-throated-toucan",label:"Yellow-throated Toucan",category:"species"}]},
  {content_id:"b",platform:"Instagram",type:"reel",published_date:"2026-10-20",publish_day:"Tuesday",publish_hour:7,result:300,engagements:15,denominator:300,engagement_rate:5,tags:[{key:"species:yellow-throated-toucan",label:"Yellow-throated Toucan",category:"species"}]},
  {content_id:"c",platform:"YouTube",type:"carousel",published_date:"2026-10-21",publish_day:"Wednesday",publish_hour:16,result:200,engagements:20,denominator:200,engagement_rate:10,tags:[{key:"activity:night-walk",label:"Night walk",category:"activity"}]},
];

test("post trends bucket by publish date and leave missing same-age captures blank",()=>{
  const measured = (id, platform, date, day, week, age=12) => ({
    content_id:id, platform, published_date:date, type:"reel", timing_eligible:true,
    normalized_24h_total:day, normalized_7d_total:week, measurement_age_days:age, result:9999
  });
  const rows=[
    measured("a","Instagram","2027-01-03",0,40),
    measured("b","Instagram","2027-01-03",20,null),
    measured("c","Instagram","2027-01-05",8,100,3),
    measured("a","Facebook","2027-01-03",300,400),
    measured("a","Instagram","2027-01-03",800,900),
    measured("d","Instagram","2027-01-06",null,null),
    measured("e","Reddit","2027-01-06",12,19),
  ];
  const [instagram,facebook,youtube] = analytics.visibilityTrends(rows,"2027-01-03","2027-01-09","week");
  assert.deepEqual(instagram.points.map(point=>[point.start,point.end]),[
    ["2027-01-03","2027-01-03"],["2027-01-04","2027-01-09"]
  ]);
  assert.equal(instagram.points[0].day.median,10);
  assert.equal(instagram.points[0].week.median,40);
  assert.equal(instagram.points[0].week.measured,1);
  assert.equal(instagram.points[0].week.eligible,2);
  assert.equal(instagram.points[1].week.median,null);
  assert.equal(instagram.points[1].week.eligible,1);
  assert.equal(facebook.points[0].day.median,300);
  assert.equal(youtube.points[0].week.median,null);
  const daily=analytics.visibilityTrends(rows,"2027-01-03","2027-01-09","day")[0].points;
  assert.equal(daily.length,7);
  assert.equal(daily[1].day.median,null);
  assert.equal(daily[2].day.median,8);
  assert.equal(daily[3].day.eligible,1);
  assert.equal(daily[3].day.measured,0);
});

test("date groups retain contributing posts and aggregate rates",()=>{
  const rows=analytics.dateGroups(posts,"engagement_rate");
  assert.equal(rows[0].posts.length,2);
  assert.equal(rows[0].value,6.25);
});

test("heatmap reports sample confidence separately from performance",()=>{
  const rows=analytics.heatmapGroups(posts,"result");
  const tuesday=rows.find(row=>row.day==="Tuesday");
  assert.equal(tuesday.value,200);
  assert.equal(tuesday.confidence,"early");
  assert.equal(tuesday.count,2);
});

test("tag performance uses canonical keys and exposes median",()=>{
  const tag=analytics.tagPerformance(posts,"result").find(row=>row.key==="species:yellow-throated-toucan");
  assert.equal(tag.count,2);
  assert.equal(tag.median,200);
  assert.equal(tag.average,200);
});

test("zero expected IDs are N/A rather than a false 100 percent",()=>{
  const health=analytics.health({data_health:{platforms:{facebook:{expected:0,matched:0}}}},posts);
  const facebook=health.platforms.find(row=>row.key==="facebook");
  assert.equal(facebook.rate,null);
  assert.equal(facebook.status,"unknown");
});

test("duplicate rows and tag coverage are auditable",()=>{
  const duplicate={...posts[0]};
  const health=analytics.health({data_health:{platforms:{}}},posts.concat(duplicate));
  assert.equal(health.duplicates,1);
  assert.equal(health.tag_coverage,100);
});

test("observed winners require a real comparison group",()=>{
  const oneEligibleGroup=analytics.observedPatterns(posts.filter(post=>post.platform==="Instagram"),"result");
  assert.equal(oneEligibleGroup.some(row=>row.kind==="format"),false);
  const comparison=posts.filter(post=>post.platform==="Instagram").concat(
    {content_id:"c",platform:"Instagram",type:"carousel",published_date:"2026-10-21",publish_day:"Wednesday",publish_hour:16,result:200,engagements:20,denominator:200,engagement_rate:10,tags:[]},
    {content_id:"d",platform:"Instagram",type:"carousel",published_date:"2026-10-22",publish_day:"Wednesday",publish_hour:16,result:250,engagements:20,denominator:250,engagement_rate:8,tags:[]}
  );
  assert.equal(analytics.observedPatterns(comparison,"result").some(row=>row.kind==="format"),true);
});

test("views and reach are not compared across platforms",()=>{
  assert.deepEqual(analytics.observedPatterns(posts,"result"),[]);
});

test("response map refuses to combine platform visibility measures",()=>{
  const map=analytics.responseMap(posts);
  assert.equal(map.comparable,false);
  assert.equal(map.summaries.length,2);
});

test("response map positions posts only after one platform is selected",()=>{
  const map=analytics.responseMap(posts.filter(post=>post.platform==="Instagram"));
  assert.equal(map.comparable,true);
  assert.equal(map.platform,"Instagram");
  assert.equal(map.points.length,2);
  assert.equal(map.median_visibility,200);
  assert.equal(map.median_engagement_rate,7.5);
  assert.ok(map.points.every(point=>point.x>=3&&point.x<=97&&point.y>=3&&point.y<=97));
});

test("facebook reconciliation evidence remains available to data health",()=>{
  const health=analytics.health({data_health:{platforms:{facebook:{expected:10,matched:8,unmatched:2,matched_with_visibility:6,visibility_missing:2,connection_reason:"Reconnect Page access.",match_methods:{exact_id:5,permalink:2,caption_date:1},unmatched_reasons:{not_returned_or_ambiguous:2}}}}},posts);
  const facebook=health.platforms.find(row=>row.key==="facebook");
  assert.equal(facebook.rate,80);
  assert.equal(facebook.matched_with_visibility,6);
  assert.equal(facebook.visibility_missing,2);
  assert.equal(facebook.connection_reason,"Reconnect Page access.");
  assert.equal(facebook.match_methods.caption_date,1);
  assert.equal(facebook.unmatched_reasons.not_returned_or_ambiguous,2);
});

test("youtube reconciliation evidence preserves URL recoveries and unresolved records",()=>{
  const unresolved=[{content_id:"10",title:"Birdwatching",youtube_post_id:"stale-id",youtube_url_id:"054zC8gpmvI"}];
  const health=analytics.health({data_health:{platforms:{youtube:{expected:28,matched:25,unmatched:3,matched_with_visibility:25,visibility_missing:0,match_methods:{exact_id:24,url_fallback:1},unmatched_reasons:{not_returned_by_api:3},unresolved}}}},posts);
  const youtube=health.platforms.find(row=>row.key==="youtube");
  assert.equal(youtube.rate,89);
  assert.equal(youtube.matched_with_visibility,25);
  assert.equal(youtube.match_methods.url_fallback,1);
  assert.deepEqual(youtube.unresolved,unresolved);
});

test("cross-platform visibility is never totaled as one comparable metric",()=>{
  const result=analytics.summary(posts,"all");
  assert.equal(result.comparable,false);
  assert.equal(result.visibility_label,"Platform visibility");
  assert.equal(result.posts,3);
  assert.equal(result.engagements,45);
});

test("engagement rate excludes engagement-only rows without visibility",()=>{
  const facebook=[
    {content_id:"fb-1",platform:"Facebook",result:0,denominator:0,engagements:40},
    {content_id:"fb-2",platform:"Facebook",result:100,denominator:100,engagements:10},
  ];
  const result=analytics.summary(facebook,"facebook");
  assert.equal(result.comparable,true);
  assert.equal(result.visibility_label,"Media views");
  assert.equal(result.visible_records,1);
  assert.equal(result.visibility_coverage,50);
  assert.equal(result.engagements,50);
  assert.equal(result.engagement_rate,10);
});

test("data health preserves measurement provenance and successful-sync time",()=>{
  const measurement={fair_comparison_window:"7-day growth snapshots",qualified_recommendation_samples:4};
  const health=analytics.health({updated_at:"2026-10-28T12:00:00Z",last_successful_sync_at:"2026-10-28T11:00:00Z",data_health:{stale:true,measurement,last_sync_attempt_at:"2026-10-28T12:00:00Z",platforms:{}}},posts);
  assert.equal(health.stale,true);
  assert.deepEqual(health.measurement,measurement);
  assert.equal(health.updated_at,"2026-10-28T11:00:00Z");
  assert.equal(health.last_sync_attempt_at,"2026-10-28T12:00:00Z");
});

test("same-age format comparison uses saved platform measurements and reports coverage", () => {
  const base = { timing_eligible:true, measurement_age_days:8, result:900 };
  const rows = [
    {...base, platform:"Instagram", type:"reel", content_id:"a", normalized_24h_total:0, normalized_7d_total:80},
    {...base, platform:"Instagram", type:"reel", content_id:"b", normalized_24h_total:30},
    {...base, platform:"Instagram", type:"carousel", content_id:"c", normalized_24h_total:20},
    {...base, platform:"Instagram", type:"carousel", content_id:"d", measurement_age_days:0.5, normalized_24h_total:500},
    {...base, platform:"Instagram", type:"carousel", content_id:"e", timing_eligible:false, normalized_24h_total:500},
    {...base, platform:"Facebook", type:"carousel", content_id:"c", normalized_24h_total:220},
    {...base, platform:"YouTube", type:"reel", content_id:"a", normalized_24h_total:200},
  ];
  const daily = analytics.sameAgeFormats(rows.concat(rows[0]), "24h", "all");
  assert.deepEqual(daily[0].formats, [
    {type:"reel",eligible:2,measured:2,median:15}, {type:"carousel",eligible:1,measured:1,median:20}
  ]);
  assert.equal(daily[1].formats[1].median,220);
  assert.deepEqual(daily[2].formats.map(format => format.type), ["reel"]);
  assert.deepEqual(analytics.sameAgeFormats(rows, "7d", "instagram")[0].formats, [
    {type:"reel",eligible:2,measured:1,median:80}, {type:"carousel",eligible:1,measured:0,median:null}
  ]);
});
