// Business Suite, verified on December 21, 2026 by caption, publication date, and permalink.
const snapshots = [
  {content_id:"10", published_date:"2026-10-03", instagram_post_id:"18030268826902480", canonical_id:"18108688094602782", href:"https://www.instagram.com/reel/DeCLp03BY3J/", views:471, reach:337, engagements:20, likes:17, comments:0, shares:1, saves:0},
  {content_id:"reel_50b8da54-f80c-4781-9f7f-0915726e71ae", published_date:"2026-10-10", instagram_post_id:"18117680411048645", canonical_id:"18560940277079630", href:"https://www.instagram.com/reel/DeT7wdFDtFN/", views:275, reach:182, engagements:16, likes:12, comments:0, shares:1, saves:1},
  {content_id:"reel_retro_20261104_NVAvM2jGp7c", published_date:"2026-11-04", instagram_post_id:"17944077345377856", href:"https://www.instagram.com/reel/DfUzI4ZHHUL/", views:344, reach:246, engagements:20}
];

export function applyMetaBackfill(data) {
  const health = data.data_health?.platforms?.instagram;
  const instagram = data.platforms?.instagram;
  if (!instagram?.connected || !health?.unresolved?.length || !Array.isArray(data.post_results)) return data;

  const {post_results:posts} = data;
  const recovered = snapshots.flatMap(snapshot => {
    const samePost = row => row.content_id === snapshot.content_id && row.published_date === snapshot.published_date;
    const missing = health.unresolved.find(row => samePost(row) && row.instagram_post_id === snapshot.instagram_post_id);
    if (!missing || posts.some(row => samePost(row) && row.platform === "Instagram")) return [];
    const source = posts.find(row => samePost(row) && row.cohort === "current" && row.type === "reel");
    if (!source) return [];
    const {content_id,published_date,href,views,reach,engagements,likes,comments,shares,saves,canonical_id} = snapshot;
    return [{
      content_id, published_date, href, views, reach, engagements, likes, comments, shares, saves,
      title:source.title, type:source.type, cohort:"current", platform:"Instagram", thumbnail:source.thumbnail, tags:source.tags,
      result:reach, result_metric:"Reach", denominator:reach, engagement_rate:100*engagements/reach,
      instagram_canonical_media_id:canonical_id, instagram_match_method:"business_suite_backfill",
      measurement_basis:"Meta Business Suite lifetime snapshot", metrics_observed_date:"2026-12-21",
      visibility_available:true, timing_eligible:false
    }];
  });
  if (!recovered.length) return data;

  const ids = new Set(recovered.map(row => row.content_id));
  const total = key => recovered.reduce((sum,row) => sum+row[key],0);
  const count = recovered.length;
  const matches = (Number(health.matched)||0)+count;
  const withVisibility = (Number(health.matched_with_visibility)||0)+count;
  const expected = Number(health.expected)||0;
  const metrics = instagram.metrics||{};
  return {
    ...data,
    post_results:posts.concat(recovered),
    summary:{...data.summary,instagram_reach:(Number(data.summary?.instagram_reach)||0)+total("reach"),total_engagements:(Number(data.summary?.total_engagements)||0)+total("engagements")},
    platforms:{...data.platforms,instagram:{...instagram,matched:matches,visible:withVisibility,
      coverage_percent:expected?100*matches/expected:null,
      visibility_coverage_percent:matches?100*withVisibility/matches:null,
      metrics:{...metrics,reach:(Number(metrics.reach)||0)+total("reach"),views:(Number(metrics.views)||0)+total("views"),
        engagements:(Number(metrics.engagements)||0)+total("engagements"),matched_posts:matches}}},
    data_health:{...data.data_health,
      note:[data.data_health.note,"Historical Instagram backfills use verified Meta Business Suite totals observed December 21, 2026 when the API does not return them."].filter(Boolean).join(" "),
      platforms:{...data.data_health.platforms,instagram:{...health,
      matched:matches,matched_with_visibility:withVisibility,visibility_coverage_percent:matches?100*withVisibility/matches:null,
      unmatched:Math.max(0,(Number(health.unmatched)||0)-count),
      match_methods:{...health.match_methods,business_suite_backfill:count},
      unmatched_reasons:{...health.unmatched_reasons,not_returned_by_api:Math.max(0,(Number(health.unmatched_reasons?.not_returned_by_api)||0)-count)},
      unresolved:health.unresolved.filter(row=>!ids.has(row.content_id))
    }}}
  };
}
