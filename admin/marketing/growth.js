function guestCohort(rows) {
 const seen=new Set(), reasons={}, guests=[];
 for(const r of rows){
  const id=String(r.inquiry_id||'').trim(), status=String(r.status||'').toLowerCase();
  let date=String(r.created_at||'').slice(0,10);
  if(/T.*(Z|[+-]\d\d:?\d\d)$/.test(r.created_at)&&Number.isFinite(Date.parse(r.created_at)))
   date=new Date(Date.parse(r.created_at)-5*3600000).toISOString().slice(0,10);
  const reason=/^(yes|true|1|archived)$/i.test(r.is_archived||r.archived)?'Archived':
   !id||!/^\d{4}-\d\d-\d\d$/.test(date)||!Number.isFinite(Date.parse(date))?'Missing ID or date':
   /^(duplicate|spam)$/.test(status)?'Spam or duplicate':
   r.record_type&&!/^guest$/i.test(r.record_type)?'Non-guest':
   /^mindobirdwatching\+(canada-qa|bookingqa\w*|contactqa\w*)@gmail\.com$/i.test(r.email||r.email_normalized)||
   /^test\b/i.test(r.full_name)||/(^|[+._-])test(?:[+._-]|@)|\+1111111@/i.test(r.email)||
   /^INTERNAL QA ONLY/i.test(r.message_questions||r.notes)||id==='INQ-20261207134234-5336'||
   [r.utm_campaign,r.first_touch_campaign,r.last_touch_campaign].some(v=>/^internal-(booking|contact)-router-verification$/i.test(v))?'Internal test':
   seen.has(id)?'Repeated ID':'';
  if(reason){reasons[reason]=(reasons[reason]||0)+1;continue}
  seen.add(id);
  guests.push({...r,created_at:date});
 }
 return {guests,reasons}
}
function growthTotals(rows){
 const n=rows.length, count=f=>rows.filter(f).length;
 const wins=count(r=>['booked','deposit_paid','completed'].includes(r.status));
 const verified=count(r=>r.attribution_quality==='verified');
 return {Inquiries:n,Wins:wins,'Win rate':n?wins/n:null,'Open inquiries':count(r=>['new','planning','contacted','quoted','payment_pending','follow_up'].includes(r.status)),Completed:count(r=>r.status==='completed'),Lost:count(r=>['did_not_book','cancelled'].includes(r.status)),Verified:verified,'Verified rate':n?verified/n:null,'Reference present':count(r=>!!r.contact_intent_id)}
}
function mountGrowth(raw,feed,today,stamp){
 const panel=document.getElementById('growthView');
 const {guests,reasons}=guestCohort(raw);
 const el=k=>panel.querySelector('#'+k);
 const year=Number(today.slice(0,4)), month=Number(today.slice(5,7));
 const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
 const fmt=(x,k)=>x==null?'—':k.endsWith('rate')?(100*x).toFixed(1)+'%':x.toLocaleString('en-US',{maximumFractionDigits:2});
 const change=(x,y,k)=>x==null||y==null?'—':k.endsWith('rate')?((y-x)*100).toFixed(1)+' pp':x?((y/x-1)*100).toFixed(1)+'%':y?'New':'—';
 const table=(heads,rows)=>'<div style="overflow:auto"><table style="width:100%;white-space:nowrap;text-align:left"><thead><tr>'+heads.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(v=>'<td style="padding:7px 10px 7px 0;border-bottom:1px solid #ddd">'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
 if(!el('gYear').options.length){
  for(let y=Math.max(2027,year);y>=2027;y--)el('gYear').add(new Option(y+' vs '+(y-1),y));
  for(let m=1;m<=12;m++)el('gPeriod').add(new Option(new Date(2000,m-1,1).toLocaleString('en',{month:'long'}),m));
  if(year===2026)el('gPeriod').value='full';
 }
 function draw(){
  const y=+el('gYear').value,p=el('gPeriod').value,k=el('gGroup').value;
  const start=+p||({fall:9,Q2:4,Q3:7,Q4:10}[p]||1),end=+p||(p.startsWith('Q')?start+2:p==='ytd'?month:12);
  const cutoff=p==='ytd'?today.slice(5):String(end).padStart(2,'0')+'-31';
  const pending=y>year||y===year&&start>month;
  const partial=y===year&&(p==='ytd'||end>=month);
  const last=partial&&!pending?today.slice(5):cutoff;
  const pick=(a,b=start,e=last)=>guests.filter(r=>r.created_at.startsWith(a+'-')&&+r.created_at.slice(5,7)>=b&&r.created_at.slice(5)<=e);
  const A=pick(y-1),B=pending?[]:pick(y),a=growthTotals(A),b=pending?{}:growthTotals(B);
  const label=m=>new Date(2000,m-1,1).toLocaleString('en',{month:'short'});
  let out='<p>All markets · Ecuador dates · '+label(start)+' 1 through '+(partial&&!pending?label(month)+' '+Number(today.slice(8)):label(end)+' '+new Date(y,end,0).getDate())+' · '+(pending?'Comparison pending':partial?'Matched through today, current day provisional':'Closed dates, live booking statuses')+' · CRM read '+esc(new Date(stamp).toLocaleString('en-US',{timeZone:'America/Guayaquil'}))+'</p>';
  const pair=(key,x,z)=>[key,fmt(x,key),fmt(z,key),x==null||z==null?'—':key.endsWith('rate')?change(x,z,key):fmt(z-x,key),key.endsWith('rate')?'—':change(x,z,key)];
  if(k==='Results'){
   let totals=Object.keys(a).map(key=>pair(key,a[key],b[key]));
   if((!partial||pending)&&!(pending&&p==='ytd')){
    for(const field of ['spend','impressions','link_clicks','landing_page_views']){
     const value=yy=>{
      const items=(feed.meta_rows||[]).filter(r=>r.date_start.startsWith(yy+'-')&&+r.date_start.slice(5,7)>=start&&+r.date_start.slice(5,7)<=end);
      return items.length?items.reduce((s,r)=>s+Number(r[field]||0),0):null
     };
     totals.push(pair('Meta '+field.replaceAll('_',' '),value(y-1),pending?null:value(y)));
    }
    for(const field of ['paid_invoices','amount_received','refunds','mbw_gross_actual','mbw_profit_accrual']){
     const value=yy=>{
      const items=(feed.accounting_monthly||[]).filter(r=>r.month.startsWith(yy+'-')&&+r.month.slice(5)>=start&&+r.month.slice(5)<=end);
      return items.length===end-start+1&&items.every(r=>r[field]!=null&&Number.isFinite(+r[field]))?items.reduce((s,r)=>s+Number(r[field]),0):null
     };
     totals.push(pair(field.replaceAll('_',' '),value(y-1),pending?null:value(y)));
    }
   }
   out+=table(['Business measure',y-1,y,'Change','Growth'],totals);
   out+='<p>Financials use USD. Meta delivery history begins April 5, 2026. Financial and ad rows appear for full months only. See Website acquisition for GA4 and Investment for campaign costs.</p>';
  }else{
   const group=r=>k==='Month'?r.created_at.slice(5,7):String(r[k]||'Unresolved').replace(/^google\.com$/,'google').replace(/^(unknown|com|tagassistant.google.com)$/i,'Unresolved');
   const groups=[...new Set([...A,...B].map(group))].map(g=>[g,growthTotals(A.filter(r=>group(r)===g)),pending?{}:growthTotals(B.filter(r=>group(r)===g))]);
   groups.sort(([i,u],[j,v])=>k==='Month'?i.localeCompare(j):v.Inquiries-u.Inquiries);
   out+=table([el('gGroup').selectedOptions[0].text,y-1,y,'Growth','Wins '+(y-1),'Wins '+y,'Rate '+(y-1),'Rate '+y],groups.map(([g,u,v])=>[g,u.Inquiries,v.Inquiries??'—',change(u.Inquiries,v.Inquiries,''),u.Wins,v.Wins??'—',fmt(u['Win rate'],'rate'),fmt(v['Win rate'],'rate')]));
  }
  el('gOutput').innerHTML=out;
  const audit=[];
  for(let m=1;m<=12;m++){
   const key='2026-'+String(m).padStart(2,'0'),n=feed.crm_monthly?.find(r=>r.month===key)?.inquiries;
   const live=guests.filter(r=>r.created_at.startsWith(key)).length;
   audit.push([key,n??'—',live,n==null?'—':n-live])
  }
  el('gAudit').innerHTML=table(['2026 audit','Feed','Guests','Difference'],audit)+'<p>All years · '+raw.length+' rows → '+guests.length+' guests. '+Object.entries(reasons).map(([r,n])=>r+' '+n).join(' · ')+'. Feed refreshed '+esc(feed.updated_at)+'</p>'
 }
 panel.querySelectorAll('select').forEach(s=>s.onchange=draw);draw()
}
