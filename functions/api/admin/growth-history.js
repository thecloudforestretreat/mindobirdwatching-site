import { authorize } from '../whatsapp/index.js';

const reply = (status, body) => Response.json(body, {
  status, headers: {'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}
});

export async function onRequestGet({request,env}) {
  const denied = await authorize(request);
  if (denied) return denied;
  if (!env.CRM_SUMMARY_TOKEN) return reply(503,{ok:false});
  try {
    const response = await fetch('https://n8n.mindobirdwatching.com/webhook/mbw-growth-history-v1',{
      method:'POST',body:'{}',
      headers:{'Content-Type':'application/json','X-CRM-Summary-Key':env.CRM_SUMMARY_TOKEN.trim(),'User-Agent':'Mozilla/5.0 CRM Summary'},
      redirect:'manual',signal:AbortSignal.timeout(15000)
    });
    if (!response.ok) return reply(424,{ok:false,error:'upstream_'+response.status});
    const result = await response.json().catch(()=>null);
    const body = Array.isArray(result)?result[0]:result;
    if (body?.ok!==true || !Array.isArray(body.entries) ||
        body.entries.some(s=>!/^20\d\d-(0[1-9]|1[012])-(initial|revised)$/.test(s.slot) ||
          s.month!==s.slot.slice(0,7) || !Number.isFinite(Date.parse(s.asOf)) ||
          !Number.isInteger(s.guest?.Inquiries))) return reply(424,{ok:false,error:'archive_format'});
    return reply(200,{ok:true,entries:body.entries});
  } catch {return reply(424,{ok:false,error:'connection'});}
}
