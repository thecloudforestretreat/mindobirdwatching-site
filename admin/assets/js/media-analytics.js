(function(root,factory){
  var api=factory();
  if(typeof module==="object"&&module.exports)module.exports=api;
  root.MBWMediaAnalytics=api;
})(typeof globalThis!=="undefined"?globalThis:this,function(){
  "use strict";
  function clean(value){return String(value==null?"":value).trim()}
  function number(value){var n=Number(value);return Number.isFinite(n)?n:0}
  function visibility(post){return number(post&&post.denominator||post&&post.reach||post&&post.views)}
  function visibilityLabel(platform){var key=clean(platform).toLowerCase();return key==="instagram"?"Reach":key==="facebook"?"Media views":key==="youtube"?"Views":key==="reddit"?"Views":"Platform visibility"}
  function metric(post,key){if(key==="engagement_rate")return number(post.engagement_rate);if(key==="engagements")return number(post.engagements);return number(post.result||post.views||post.reach)}
  function median(values){var rows=values.map(number).sort(function(a,b){return a-b}),middle=Math.floor(rows.length/2);return rows.length?(rows.length%2?rows[middle]:(rows[middle-1]+rows[middle])/2):0}
  function confidence(count){return count>=10?"reliable":count>=5?"developing":"early"}
  function dateGroups(posts,key){var groups={};(posts||[]).forEach(function(post){var date=clean(post.published_date||post.scheduled_date);if(!date)return;var item=groups[date]||(groups[date]={date:date,posts:[],total:0,engagements:0,denominator:0});item.posts.push(post);item.total+=metric(post,key);item.engagements+=number(post.engagements);item.denominator+=number(post.denominator||post.reach||post.views)});return Object.values(groups).sort(function(a,b){return a.date.localeCompare(b.date)}).map(function(item){item.value=key==="engagement_rate"?(item.denominator?item.engagements/item.denominator*100:0):item.total;return item})}
  function heatmapGroups(posts,key){var groups={};(posts||[]).forEach(function(post){var day=clean(post.publish_day),hour=Number(post.publish_hour);if(!day||!Number.isFinite(hour))return;var id=day+"|"+hour,item=groups[id]||(groups[id]={id:id,day:day,hour:hour,posts:[],total:0,engagements:0,denominator:0});item.posts.push(post);item.total+=metric(post,key);item.engagements+=number(post.engagements);item.denominator+=number(post.denominator||post.reach||post.views)});var rows=Object.values(groups);rows.forEach(function(item){item.count=item.posts.length;item.value=key==="engagement_rate"?(item.denominator?item.engagements/item.denominator*100:0):item.total/item.count;item.confidence=confidence(item.count)});var ranked=rows.slice().sort(function(a,b){return a.value-b.value});rows.forEach(function(item){item.percentile=ranked.length<2?1:ranked.indexOf(item)/(ranked.length-1)});return rows}
  function responseMap(posts){var eligible=(posts||[]).filter(function(post){return number(post.denominator||post.reach||post.views)>0&&number(post.result||post.views||post.reach)>0}),groups={};eligible.forEach(function(post){var platform=clean(post.platform)||"Unknown";(groups[platform]||(groups[platform]=[])).push(post)});var summaries=Object.keys(groups).sort().map(function(platform){var rows=groups[platform],visibility=rows.map(function(post){return metric(post,"result")}),rates=rows.map(function(post){return number(post.engagement_rate)});return{platform:platform,count:rows.length,median_visibility:median(visibility),median_engagement_rate:median(rates),posts:rows}});if(summaries.length!==1)return{comparable:false,points:[],summaries:summaries};var rows=summaries[0].posts,maxVisibility=Math.max.apply(null,rows.map(function(post){return metric(post,"result")}).concat([1])),maxRate=Math.max.apply(null,rows.map(function(post){return number(post.engagement_rate)}).concat([1])),points=rows.map(function(post){var visibility=metric(post,"result"),rate=number(post.engagement_rate);return{post:post,visibility:visibility,engagement_rate:rate,x:Math.max(3,Math.min(97,visibility/maxVisibility*94)),y:Math.max(3,Math.min(97,rate/maxRate*94)),type:clean(post.type).toLowerCase()||"other"}});return{comparable:true,platform:summaries[0].platform,points:points,summaries:summaries,max_visibility:maxVisibility,max_engagement_rate:maxRate,median_visibility:median(rows.map(function(post){return metric(post,"result")})),median_engagement_rate:median(rows.map(function(post){return number(post.engagement_rate)}))}}
  function tagObjects(post){var out=[],raw=post.tags||post.search_tags||[];if(!Array.isArray(raw))raw=clean(raw).split(/[,;|]+/);raw.forEach(function(tag){var object=tag&&typeof tag==="object"?tag:{label:tag},label=clean(object.label||object.name||object.value),category=clean(object.category||"topic").toLowerCase();if(!label)return;out.push({key:clean(object.key)||(category+":"+label.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")),label:label,category:category})});var seen={};return out.filter(function(tag){var key=tag.key.toLowerCase();if(seen[key])return false;seen[key]=true;return true})}
  function tagPerformance(posts,key){var groups={};(posts||[]).forEach(function(post){tagObjects(post).forEach(function(tag){var item=groups[tag.key]||(groups[tag.key]={key:tag.key,label:tag.label,category:tag.category,posts:[],values:[],engagements:0,denominator:0});item.posts.push(post);item.values.push(metric(post,key));item.engagements+=number(post.engagements);item.denominator+=number(post.denominator||post.reach||post.views)})});return Object.values(groups).map(function(item){item.count=item.posts.length;item.average=key==="engagement_rate"?(item.denominator?item.engagements/item.denominator*100:0):item.values.reduce(function(a,b){return a+b},0)/item.count;item.median=median(item.values);item.total=item.values.reduce(function(a,b){return a+b},0);item.confidence=confidence(item.count);return item}).sort(function(a,b){return b.count-a.count||b.average-a.average})}
  function observedPatterns(posts,key){if(!(posts||[]).length)return[];var platformCount=new Set(posts.map(function(post){return clean(post.platform).toLowerCase()}).filter(Boolean)).size;if(key==="result"&&platformCount>1)return[];var overall=(posts||[]).map(function(post){return metric(post,key)}),baseline=median(overall),collections=[{kind:"format",field:"type"}],patterns=[];if(key!=="result")collections.push({kind:"platform",field:"platform"});collections.forEach(function(collection){var groups={};posts.forEach(function(post){var label=clean(post[collection.field]);if(!label)return;(groups[label]||(groups[label]=[])).push(post)});var eligible=Object.keys(groups).map(function(label){var values=groups[label].map(function(post){return metric(post,key)});return{label:label,posts:groups[label],value:median(values),count:values.length}}).filter(function(group){return group.count>=2}).sort(function(a,b){return b.value-a.value});if(eligible.length>=2)patterns.push({id:collection.kind+":"+eligible[0].label.toLowerCase(),kind:collection.kind,label:eligible[0].label,value:eligible[0].value,baseline:baseline,delta_percent:baseline?(eligible[0].value-baseline)/baseline*100:null,sample_size:eligible[0].count,confidence:confidence(eligible[0].count),posts:eligible[0].posts})});var slots=heatmapGroups(posts,key).filter(function(item){return item.count>=3}).sort(function(a,b){return b.value-a.value});if(slots.length>=2){var slot=slots[0];patterns.push({id:"timing:"+slot.id,kind:"timing",label:slot.day+" · "+String(slot.hour%12||12)+(slot.hour>=12?" PM":" AM"),value:slot.value,baseline:baseline,delta_percent:baseline?(slot.value-baseline)/baseline*100:null,sample_size:slot.count,confidence:confidence(slot.count),posts:slot.posts})}return patterns}
  function duplicateCount(posts){var seen={},duplicates=0;(posts||[]).forEach(function(post){var key=[clean(post.platform).toLowerCase(),clean(post.content_id||post.id),clean(post.published_date)].join("|");if(!key)return;if(seen[key])duplicates++;seen[key]=true});return duplicates}
  function summary(posts,platform){var rows=posts||[],visible=rows.filter(function(post){return visibility(post)>0}),platforms=new Set(rows.map(function(post){return clean(post.platform).toLowerCase()}).filter(Boolean)),comparable=clean(platform).toLowerCase()!=="all"&&platforms.size<=1,ids=new Set(rows.map(function(post){return clean(post.content_id||post.id||[post.title,post.published_date].join("|"))})),denominator=visible.reduce(function(total,post){return total+visibility(post)},0),visibleEngagements=visible.reduce(function(total,post){return total+number(post.engagements)},0);return{posts:ids.size,records:rows.length,visible_records:visible.length,visibility_coverage:rows.length?Math.round(visible.length/rows.length*100):null,result_total:visible.reduce(function(total,post){return total+metric(post,"result")},0),engagements:rows.reduce(function(total,post){return total+number(post.engagements)},0),engagement_rate:denominator?visibleEngagements/denominator*100:null,comparable:comparable,visibility_label:visibilityLabel(platform)}}
  function health(data,posts){var supplied=data&&data.data_health||{},platforms=supplied.platforms||{},platformRows=["instagram","facebook","youtube","reddit"].map(function(key){var row=platforms[key]||{},expected=Number(row.expected),matched=Number(row.matched),known=Number.isFinite(expected)&&expected>0,rate=known?Math.round(Math.max(0,Math.min(1,matched/expected))*100):null;return{key:key,expected:Number.isFinite(expected)?expected:0,matched:Number.isFinite(matched)?matched:0,unmatched:Number(row.unmatched)||0,matched_with_visibility:Number(row.matched_with_visibility)||0,visibility_missing:Number(row.visibility_missing)||0,visibility_coverage_percent:Number.isFinite(Number(row.visibility_coverage_percent))?Number(row.visibility_coverage_percent):null,connection_reason:clean(row.connection_reason),rate:rate,status:known?(rate>=95?"ready":rate>=75?"warning":"error"):"unknown",match_methods:row.match_methods&&typeof row.match_methods==="object"?row.match_methods:{},unmatched_reasons:row.unmatched_reasons&&typeof row.unmatched_reasons==="object"?row.unmatched_reasons:{},unresolved:Array.isArray(row.unresolved)?row.unresolved:[]}}),tagged=(posts||[]).filter(function(post){return tagObjects(post).length>0}).length,total=(posts||[]).length;return{stale:supplied.stale===true,note:clean(supplied.note),measurement:supplied.measurement&&typeof supplied.measurement==="object"?supplied.measurement:{},last_successful_sync_at:clean(supplied.last_successful_sync_at||data&&data.last_successful_sync_at),last_sync_attempt_at:clean(supplied.last_sync_attempt_at||data&&data.updated_at),platforms:platformRows,tag_coverage:total?Math.round(tagged/total*100):null,tagged:tagged,total:total,duplicates:duplicateCount(posts),updated_at:clean(supplied.last_successful_sync_at||data&&data.last_successful_sync_at||data&&data.updated_at),sources:Array.isArray(data&&data.sources)?data.sources:[]}}
  var visibilityWindows=[
    {key:"day", label:"24 hours", minimumAge:1, field:"normalized_24h_total"},
    {key:"week", label:"7 days", minimumAge:7, field:"normalized_7d_total"}
  ];
  function measuredVisibility(post,window) {
    var value=post[window.field];
    return Number.isFinite(value)&&value>=0?value:null;
  }
  function calendarDay(value) {
    if(!/^\d{4}-\d{2}-\d{2}$/.test(value||""))return null;
    var day=Date.parse(value+"T00:00:00Z");
    return Number.isFinite(day)&&new Date(day).toISOString().slice(0,10)===value?day:null;
  }
  function visibilityTrends(posts,start,end,interval) {
    var dayMs=86400000, first=calendarDay(start), last=calendarDay(end);
    if(first===null||last===null||last<first)return [];
    var weekly=interval==="week", step=(weekly?7:1)*dayMs;
    var origin=weekly?first-((new Date(first).getUTCDay()+6)%7)*dayMs:first;
    var buckets=new Map();
    var seen=new Set();
    (posts||[]).forEach(function(post){
      var date=calendarDay(post.published_date), platform=clean(post.platform).toLowerCase();
      var id=clean(post.content_id||post.id);
      if(date===null||date<first||date>last||post.timing_eligible!==true||!id||
        !["instagram","facebook","youtube"].includes(platform)||!["reel","carousel"].includes(post.type)||
        (platform==="youtube"&&post.type!=="reel"))return;
      var identity=platform+"|"+id;
      if(seen.has(identity))return;
      seen.add(identity);
      var index=Math.floor((date-origin)/step), key=platform+"|"+index;
      if(!buckets.has(key))buckets.set(key,[]);
      buckets.get(key).push(post);
    });
    return ["instagram","facebook","youtube"].map(function(platform){
      var points=Array.from({length:1+Math.floor((last-origin)/step)},function(_,index){
        var boundary=origin+index*step, rows=buckets.get(platform+"|"+index)||[];
        var point={
          start:new Date(Math.max(first,boundary)).toISOString().slice(0,10),
          end:new Date(Math.min(last,boundary+step-dayMs)).toISOString().slice(0,10)
        };
        visibilityWindows.forEach(function(window){
          var eligible=rows.filter(function(post){return Number.isFinite(post.measurement_age_days)&&post.measurement_age_days>=window.minimumAge;});
          var measured=eligible.filter(function(post){return measuredVisibility(post,window)!==null;});
          point[window.key]={eligible:eligible.length,measured:measured.length,
            median:measured.length?median(measured.map(function(post){return measuredVisibility(post,window);})):null,posts:measured};
        });
        return point;
      });
      return {key:platform,metric:visibilityLabel(platform),points:points};
    });
  }
  function sameAgeFormats(posts,window,selectedPlatform) {
    var measurement=visibilityWindows[window==="24h"?0:1], day=measurement.minimumAge;
    return ["Instagram","Facebook","YouTube"].filter(function(platform){
      return !selectedPlatform||selectedPlatform==="all"||selectedPlatform===platform.toLowerCase();
    }).map(function(platform){
      var seen=new Set();
      var rows=(posts||[]).filter(function(post){
        if(clean(post.platform).toLowerCase()!==platform.toLowerCase()||post.timing_eligible!==true)return false;
        var id=clean(post.content_id), age=post.measurement_age_days;
        if(!id||seen.has(id)||typeof age!=="number"||age<day||!["reel","carousel"].includes(post.type))return false;
        seen.add(id);
        return true;
      });
      var types=platform==="YouTube"?["reel"]:["reel","carousel"];
      return {platform:platform,metric:visibilityLabel(platform),formats:types.map(function(type){
        var eligible=rows.filter(function(post){return post.type===type});
        var values=eligible.map(function(post){return measuredVisibility(post,measurement)}).filter(function(value){return value!==null});
        return {type:type,eligible:eligible.length,measured:values.length,median:values.length?median(values):null};
      })};
    });
  }
  function januaryComparison(baseline, current, age, interval, asOf) {
    const window = visibilityWindows[age === "24h" ? 0 : 1];
    const step = interval === "day" ? 1 : 7;
    const dayMs = 86400000;
    const cutoff = calendarDay(asOf);
    const platforms = ["instagram", "facebook", "youtube"];

    function bucketRows(posts, year, isBaseline) {
      const start = Date.UTC(year, 0, 1), end = Date.UTC(year, 1, 1);
      const rows = new Map();
      for (const post of posts) {
        const platform = clean(post.platform).toLowerCase();
        const date = calendarDay(post.published_date);
        const id = clean(post.content_id);
        if (!id || !platforms.includes(platform) || post.type !== "reel" || date === null ||
            date < start || date >= end || post.timing_eligible !== true) continue;
        if (!isBaseline && (!Number.isFinite(post.measurement_age_days) ||
            post.measurement_age_days < window.minimumAge)) continue;
        const rightMetric = isBaseline || clean(post.result_metric).toLowerCase() === visibilityLabel(platform).toLowerCase();
        const value = rightMetric ? measuredVisibility(post, window) : null;
        const key = platform + "|" + id;
        if (!rows.has(key) || (rows.get(key).value === null && value !== null)) {
          rows.set(key, { platform, bucket: Math.floor((date - start) / dayMs / step), value });
        }
      }
      const groups = new Map();
      for (const row of rows.values()) {
        const key = row.platform + "|" + row.bucket;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(row.value);
      }
      return groups;
    }

    const priorGroups = bucketRows(baseline, 2026, true);
    const currentGroups = bucketRows(current, 2027, false);
    const summarize = rows => {
      const values = rows.filter(value => value !== null);
      return { median: values.length ? median(values) : null, eligible: rows.length, measured: values.length };
    };

    return platforms.map(key => ({
      key, metric: visibilityLabel(key),
      points: Array.from({ length: Math.ceil(31 / step) }, (_, bucket) => {
        const firstDay = 1 + bucket * step, lastDay = Math.min(firstDay + step - 1, 31);
        const lookup = key + "|" + bucket;
        const prior = summarize(priorGroups.get(lookup) || []);
        const latest = summarize(currentGroups.get(lookup) || []);
        const complete = cutoff !== null && cutoff > Date.UTC(2027, 0, lastDay + window.minimumAge);
        const delta = complete && prior.median > 0 && latest.median !== null
          ? (latest.median - prior.median) / prior.median : null;
        return {
          start: `2026-01-${String(firstDay).padStart(2, "0")}`,
          end: `2026-01-${String(lastDay).padStart(2, "0")}`,
          prior, latest, complete, delta
        };
      })
    }));
  }
  return{januaryComparison:januaryComparison,sameAgeFormats:sameAgeFormats,visibilityTrends:visibilityTrends,visibilityWindows:visibilityWindows,metric:metric,visibility:visibility,visibilityLabel:visibilityLabel,summary:summary,median:median,confidence:confidence,dateGroups:dateGroups,heatmapGroups:heatmapGroups,responseMap:responseMap,tagObjects:tagObjects,tagPerformance:tagPerformance,observedPatterns:observedPatterns,health:health};
});
