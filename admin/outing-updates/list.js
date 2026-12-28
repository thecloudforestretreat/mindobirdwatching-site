const byId=id=>document.getElementById(id)
const filter=document.querySelector('select')
const list=byId('records'),notice=byId('notice'),more=byId('more')
const date=t=>t?new Date(t*1000).toISOString().slice(0,10):'—'
function source(s){
  if(!s)return 'Unavailable'
  const x=JSON.parse(s)
  return [x.source,x.medium,x.campaign,x.landing,x.placement].filter(Boolean).join(' · ')||'Unknown'
}
async function refresh(append=false){
  filter.disabled=byId('refresh').disabled=more.disabled=true
  if(!append)list.replaceChildren()
  notice.textContent='Loading…'
  try{
    const r=await fetch('/api/outing-updates?status='+filter.value+'&offset='+list.children.length,{cache:'no-store'})
    if(!r.ok)throw Error()
    const data=await r.json()
    for(const k of ['pending','confirmed','unsubscribed'])byId(k).textContent=data.counts[k]??0
    for(const row of data.records){
      const card=document.createElement('article')
      for(const [title,detail] of [
        [[row.first_name,row.last_name].filter(Boolean).join(' ')||'Subscriber',row.email],
        ['Phone / WhatsApp',[row.country_code,row.phone_number].filter(Boolean).join(' ')||'Unavailable'],
        [row.status+' · '+row.language.toUpperCase(),JSON.parse(row.interests).map(i=>({walk:'Walks',run:'Trail runs',events:'Events'})[i]).join(', ')||'All updates'],
        ['Emails · user / admin',[row.user_delivery,row.admin_delivery].map(x=>x||'—').join(' / ')],
        ['First source',source(row.first_source)],['Latest source',source(row.latest_source)],
        ['Requested (UTC)',date(row.created_at)],[row.status==='unsubscribed'?'Unsubscribed (UTC)':'Confirmed (UTC)',date(row.withdrawn_at||row.confirmed_at)]
      ]){
        const field=document.createElement('div'),label=document.createElement('small')
        label.textContent=title
        field.append(label,detail)
        card.append(field)
      }
      list.append(card)
    }
    more.hidden=!data.more
    notice.textContent=list.children.length+' records shown'
  }catch{
    for(const k of ['pending','confirmed','unsubscribed'])byId(k).textContent='—'
    more.hidden=true
    notice.textContent='Subscriber list unavailable. Check admin access and the database connection.'
  }finally{filter.disabled=byId('refresh').disabled=more.disabled=false}
}
filter.onchange=byId('refresh').onclick=()=>refresh()
more.onclick=()=>refresh(true)
refresh()
