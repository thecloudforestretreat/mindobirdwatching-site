const context=$('Prepare GA4 Reports').first().json;
if($json.error||!Array.isArray($json.reports)||$json.reports.length!==context.labels.length)return [{json:{ok:false,error:'GA4 report unavailable. Check credential, property access and Analytics Data API enablement.'}}];
const result={ok:true,property_id:'474681565',schema_version:context.schema_version,exclusions:context.exclusions||[],start:context.start,end:context.end,updated_at:new Date().toISOString(),reports:{}};
$json.reports.forEach((report,i)=>{
 const rows=(report.rows||[]).map(row=>{const out={};(report.dimensionHeaders||[]).forEach((h,j)=>out[h.name]=row.dimensionValues[j].value);(report.metricHeaders||[]).forEach((h,j)=>out[h.name]=Number(row.metricValues[j].value));return out;});
 const label=context.labels[i];
 const formatted={metadata:report.metadata||{},rowCount:Number(report.rowCount||0),truncated:Number(report.rowCount||0)>rows.length,rows};
 if(label==='bird_calls'){
  const groups=new Map();
  for(const row of rows){
   const linkUrl=/^https:\/\/(?:xeno-canto\.org\/\d{1,10}|media\.ebird\.org\/catalog\?taxonCode=[a-z0-9]{1,20}&mediaType=audio)$/i.test(row.linkUrl||'')?row.linkUrl:'';
   const path=String(row.pagePath||'');
   const pageLanguage=path==='/es'||path.startsWith('/es/')?'es':path.startsWith('/')?'en':'';
   const key=linkUrl+'|'+pageLanguage;
   const group=groups.get(key)||{linkUrl,pageLanguage,eventCount:0};
   group.eventCount+=row.eventCount;groups.set(key,group);
  }
  formatted.rows=Array.from(groups.values());
 }
 result.reports[label]=formatted;
});
return [{json:result}];
