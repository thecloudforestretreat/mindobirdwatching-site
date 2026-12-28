import { authorize } from './ee-referrals/index.js'
const response=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store','X-Robots-Tag':'noindex'}})
export async function onRequest({request,env}) {
  const auth=await authorize(request,env)
  if(auth.denied)return auth.denied
  if(request.method!=='GET')return response({ok:false},405)
  const db=env.MTC_SUBSCRIBERS
  if(!db)return response({ok:false},503)
  const q=new URL(request.url).searchParams
  const status=q.get('status')||'confirmed'
  if(!['confirmed','pending','unsubscribed','all'].includes(status))return response({ok:false},400)
  const offset=Math.max(0,Math.min(100000,parseInt(q.get('offset'),10)||0))
  try{
    const [totals,rows]=await db.batch([
      db.prepare('SELECT status,count(*) AS total FROM mtc_subscribers GROUP BY status'),
      db.prepare(`SELECT id,email,
        CASE WHEN status='pending' THEN json_extract(pending_data,'$.first') ELSE first_name END AS first_name,
        CASE WHEN status='pending' THEN json_extract(pending_data,'$.last') ELSE last_name END AS last_name,
        CASE WHEN status='pending' THEN json_extract(pending_data,'$.country') ELSE country_code END AS country_code,
        CASE WHEN status='pending' THEN json_extract(pending_data,'$.phone') ELSE phone_number END AS phone_number,
        language,COALESCE(CASE WHEN status='pending' THEN json_extract(pending_data,'$.interests') ELSE interests END,'[]') AS interests,
        status,created_at,confirmed_at,withdrawn_at,user_delivery,admin_delivery,
        CASE WHEN status='pending' THEN json_extract(pending_data,'$.firstSource') ELSE first_source END AS first_source,
        CASE WHEN status='pending' THEN json_extract(pending_data,'$.latestSource') ELSE latest_source END AS latest_source,
        consent_at,consent_version
        FROM mtc_subscribers WHERE (?='all' OR status=?) ORDER BY created_at DESC,id LIMIT 51 OFFSET ?`).bind(status,status,offset)
    ])
    return response({ok:true,counts:Object.fromEntries(totals.results.map(r=>[r.status,r.total])),records:rows.results.slice(0,50),more:rows.results.length>50})
  }catch{return response({ok:false},503)}
}
