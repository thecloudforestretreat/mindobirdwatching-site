/* Guest statements are separate from captured marketing evidence. */
(function(root){
'use strict';
const clean=v=>String(v||'').trim();
const usable=v=>Boolean(clean(v))&&!/^(unknown|unavailable|unverified|none|n\/a|\(not set\))$/i.test(clean(v));
const marker=/^\[MBW_SOURCE_EVIDENCE\] (.+)$/gm;
function reported(r){const entries=[...clean(r?.internal_notes).matchAll(marker)];try{return JSON.parse(entries.at(-1)?.[1]||'{}');}catch{return {};}}
function saveEvidence(notes,source,page,previous){
 source=clean(source).slice(0,160);page=clean(page);
 if(page){try{const u=new URL(page);if(u.protocol==='https:'&&/^(www\.)?mindobirdwatching\.com$/.test(u.hostname))page=u.origin+u.pathname;}catch{}}
 const remaining=clean(notes).replace(marker,'').trim();if(!source&&!page)return remaining;
 const data={source,page,evidence:'guest_reported'};
 return [remaining,'[MBW_SOURCE_EVIDENCE] '+JSON.stringify(data)].filter(Boolean).join('\n');
}
const whatsappPageMarker=/^\[MBW_WHATSAPP_PAGE\] (.+)$/gm;
function whatsappPagePair(reference,value){
 if(!/^ci_[a-z0-9_-]{4,120}$/i.test(reference))return null;
 const page=websitePage(value);
 return page?{reference,page:"https://"+page}:null;
}
function saveWhatsappPage(notes,pair){
 const markerLine="[MBW_WHATSAPP_PAGE] "+JSON.stringify(pair);
 const remaining=clean(notes).replace(whatsappPageMarker,(line,json)=>{
  try{return JSON.parse(json).reference===pair.reference?"":line;}catch{return line;}
 }).trim();
 return [remaining,markerLine].filter(Boolean).join("\n");
}
function savedWhatsappPage(notes,pair){
 return [...String(notes||"").matchAll(whatsappPageMarker)].some(([,json])=>{
  try{const saved=JSON.parse(json);return saved.reference===pair.reference&&saved.page===pair.page;}catch{return false;}
 });
}
function whatsappPages(record){
 if(![record?.contact_channel,record?.source_type].some(channel=>/whatsapp/i.test(clean(channel))))return [];
 const primary=clean(record.contact_intent_id);
 const pages=new Map();
 function add(reference,value){
  if(!/^ci_[a-z0-9_-]{4,120}$/i.test(reference)||pages.has(reference))return;
  const page=websitePage(value);
  if(page)pages.set(reference,{reference,page,primary:reference===primary});
 }
 add(primary,reported(record).page);
 for(const [,json] of String(record.internal_notes||'').matchAll(whatsappPageMarker)){
  try{const {reference,page}=JSON.parse(json);add(reference,page);}catch{}
 }
 // Older follow-ups were recorded as explicit WhatsApp page/reference pairs in notes.
 for(const match of String(record.internal_notes||'').matchAll(/^WhatsApp follow-up[^:\r\n]*:\s*(https:\/\/[^\s]+)[^\r\n]*?,\s*reference\s+(ci_[a-z0-9_-]{4,120})\b/gim)){
  add(match[2],match[1]);
 }
 return [...pages.values()];
}
function describe(r){
 r=r||{};const source=[r.last_touch_source,r.utm_source,r.first_touch_source].find(usable)||'',guest=reported(r),id=clean(r.contact_intent_id),messageOnly=/^ci_o_[a-f0-9]{32}$/.test(id);
 const referrer=[r.first_touch_referrer,r.last_touch_referrer].find(usable),campaign=[r.utm_campaign,r.last_touch_campaign,r.gclid,r.fbclid].find(usable);
 const verified=Boolean(source)&&clean(r.attribution_quality).toLowerCase()==='verified'&&Boolean(id)&&!messageOnly;
 return {source,guest,messageOnly,verified,evidence:source?(verified?'Captured source · matched reference':'Captured source · partial evidence'):guest.source?'Guest-reported source · not verified':'Marketing source unknown',
 explanation:source?'Captured source data is shown below; guest-reported answers are kept separately.':messageOnly?'This message-only reference identifies the inquiry. It does not identify a visitor or establish marketing attribution.':id&&!referrer&&!campaign?'Reference received, but no external referrer or campaign signal was captured. The original source cannot be determined from this record.':id?'Reference received, but the available evidence does not identify a marketing source.':'No website reference is linked. Record the page and the guest’s answer if available; do not assume Direct.'};
}
const internalCampaign = 'internal-booking-router-verification';
function isQaBooking(record){
 return /^mindobirdwatching\+bookingqa(?:declined|accepted|tracked|campaign)@gmail\.com$/i.test(clean(record.email||record.email_normalized)) ||
  [record.utm_campaign,record.first_touch_campaign,record.last_touch_campaign].some(value=>clean(value).toLowerCase()===internalCampaign);
}
function isQaContact(record){
 return /^mindobirdwatching\+contactqa(?:declined|accepted)[a-z0-9]+@gmail\.com$/i.test(clean(record.email||record.email_normalized)) ||
  [record.utm_campaign,record.first_touch_campaign,record.last_touch_campaign].some(value=>clean(value).toLowerCase()==='internal-contact-router-verification');
}
function countOutcomes(records, dimensions, includeConfirmationDate = true){
 const tables=dimensions.map(()=>new Map()), seen=new Set();
 for(const record of records){
  const status=clean(record.status).toLowerCase(), id=clean(record.inquiry_id);
  if(isQaBooking(record)||isQaContact(record)||['spam','duplicate'].includes(status)||/^(yes|true|1)$/i.test(clean(record.is_archived))||(id&&seen.has(id)))continue;
  if(id)seen.add(id);
  const booked=['booked','completed'].includes(status)||(includeConfirmationDate&&Boolean(clean(record.confirmed_date)));
  const quoted=Boolean(clean(record.quote_sent_at))||status==='quoted'||['sent','accepted','declined','rejected'].includes(clean(record.quote_status).toLowerCase());
  dimensions.forEach((dimension,index)=>{
   const source=dimension(record), key=source.toLowerCase(), table=tables[index];
   const row=table.get(key)||{source,inquiries:0,quotes:0,bookings:0};
   row.inquiries++;
   if(quoted)row.quotes++;
   if(booked)row.bookings++;
   table.set(key,row);
  });
 }
 return tables.map(table=>[...table.values()].sort((a,b)=>b.bookings-a.bookings||b.quotes-a.quotes||b.inquiries-a.inquiries||a.source.localeCompare(b.source)));
}
function outcomesBySource(records){
 const [captured,guestReported]=countOutcomes(records,[record=>describe(record).source||'Unknown',record=>clean(reported(record).source)||'Not provided']);
 return {captured,guestReported};
}
const aiPlatforms = [
 ['ChatGPT', /\bchat[ ._-]*gpt\b/i, ['chatgpt.com','chat.openai.com']],
 ['Perplexity', /\bperplexity\b/i, ['perplexity.ai']],
 ['Claude', /\bclaude(?:\.ai)?\b/i, ['claude.ai']],
 ['Gemini', /\bgemini\b/i, ['gemini.google.com']],
 ['Microsoft Copilot', /\bcopilot\b/i, ['copilot.microsoft.com']],
 ['Grok', /\bgrok\b/i, ['grok.com']],
 ['DeepSeek', /\bdeep[ ._-]*seek\b/i, ['deepseek.com','chat.deepseek.com']],
 ['Meta AI', /\bmeta[ ._-]+ai\b/i, ['meta.ai']]
];
const unknownAi = 'AI · platform unknown';
function aiHost(value){
 try{return new URL(/^https?:\/\//i.test(value)?value:'https://'+value).hostname.toLowerCase().replace(/^www\./,'');}catch{return '';}
}
function capturedAiPlatform(record){
 const consent=clean(record.consent_status || record.analytics_consent).toLowerCase();
 if(/^(declined|denied|rejected|false|0)$/.test(consent)||describe(record).messageOnly)return '';
 // A message-only ID or free-text answer cannot establish a captured referral.
 if(!clean(record.website_session_id) && !describe(record).verified)return '';
 for(const prefix of ['first_touch','last_touch','utm']){
  const source=clean(record[prefix+'_source']);
  const referrer=aiHost(clean(record[prefix+'_referrer']));
  const platform=aiPlatforms.find(([,alias,hosts])=>{
   const match=source.match(alias);
   return (match?.[0]===source||hosts.includes(aiHost(source))||hosts.includes(referrer));
  });
  if(platform)return platform[0];
 }
 return ['first_touch_medium','last_touch_medium','utm_medium'].some(key=>/^ai[ _-]referral$/i.test(clean(record[key])))?unknownAi:'';
}
function guestAiPlatform(record){
 const answer=clean(reported(record).source || record.how_did_you_hear_about_us);
 const platforms=aiPlatforms.filter(([,alias])=>alias.test(answer));
 if(platforms.length>1)return 'Multiple AI platforms';
 if(platforms.length)return platforms[0][0];
 return /\b(?:ai|inteligencia artificial|artificial intelligence|chatbot|openai)\b/i.test(answer)?unknownAi:'';
}
function outcomesByAiPlatform(records){
 const [captured,guestReported]=countOutcomes(records,[capturedAiPlatform,guestAiPlatform]);
 return {captured:captured.filter(row=>row.source),guestReported:guestReported.filter(row=>row.source)};
}
function websitePage(value){
 try{
  const url=new URL(clean(value)), host=url.hostname.replace(/^www\./,'').toLowerCase();
  if(url.protocol!=='https:'||!['mindobirdwatching.com','mindotours.com','chocoandinotours.com'].includes(host))return '';
  return host+(url.pathname.replace(/\/+$/,'')||'')+'/';
 }catch{return '';}
}
function contactPage(record){
 const exactPage=websitePage(record.source_page)||websitePage(reported(record).page);
 if(exactPage)return exactPage;
 const sourceTab=clean(record.source_tab).toLowerCase();
 if(!/^\d+$/.test(clean(record.source_row)))return 'Unknown';
 if(sourceTab==='book_tour')return 'Book a Tour form (exact URL unavailable)';
 if(sourceTab==='contacts')return 'Contact form (exact URL unavailable)';
 return 'Unknown';
}
function outcomesByPage(records){
 const [landing,contact]=countOutcomes(records,[
  record=>websitePage(record.first_touch_landing_page)||'Unknown',
  contactPage
 ],false);
 return {landing,contact};
}
root.MBWInquiryEvidence={usable,reported,whatsappPages,whatsappPagePair,saveWhatsappPage,savedWhatsappPage,saveEvidence,describe,isQaBooking,outcomesBySource,outcomesByPage,outcomesByAiPlatform};
})(window);
(function(){
 function buildCampaignLink(page,source,medium,campaign,content){
  const u=new URL(page);if(u.protocol!=='https:'||!/^(www\.)?mindobirdwatching\.com$/.test(u.hostname))throw Error('Use a Mindo Bird Watching HTTPS page.');
  for(const [k,v] of Object.entries({utm_source:source,utm_medium:medium,utm_campaign:campaign,utm_content:content})){
   if(!v&&k==='utm_content'){u.searchParams.delete(k);continue;}
   if(!/^[a-z0-9_.-]{1,128}$/.test(v))throw Error('Use lowercase letters, numbers, underscores or hyphens for campaign values.');u.searchParams.set(k,v);
  }
  ['gtm_debug','mbw_qa','gclid','fbclid','gbraid','wbraid','utm_term','meta_ad_id','meta_adset_id','meta_campaign_id'].forEach(k=>u.searchParams.delete(k));
  return u.toString();
 }
 window.MBWInquiryEvidence.buildCampaignLink=buildCampaignLink;
 document.addEventListener('DOMContentLoaded',()=>{
  const button=document.getElementById('buildCampaignLink');if(!button)return;
  button.addEventListener('click',()=>{const get=id=>document.getElementById(id),status=get('campaignLinkStatus');try{get('campaignResult').value=buildCampaignLink(get('campaignDestination').value,get('campaignSource').value,get('campaignMedium').value,get('campaignName').value,get('campaignContent').value);status.textContent='Ready to copy. Source capture still depends on available signals and consent.';}catch(e){get('campaignResult').value='';status.textContent=e.message;}});
 });
})();
