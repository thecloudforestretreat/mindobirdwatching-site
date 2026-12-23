import {authorize} from "../whatsapp/index.js";

const webhook = "https://n8n.mindobirdwatching.com/webhook/mbw-crm-reconcile-guide-invite";
const statuses = /^(synced|guide_invitation_review|guide_invited|guide_accepted|guide_declined|guide_tentative)(?:_end_tbd)?$/;
const reply = (status, body) => Response.json(body, {status,headers:{"Cache-Control":"private, no-store"}});

export async function onRequestGet({request, env}) {
  const denied = await authorize(request);
  if (denied) return denied;
  return reply(200,{ok:Boolean(env.N8N_CRM_ADMIN_TOKEN)});
}

export async function onRequestPost({request, env}) {
  const denied = await authorize(request);
  if (denied) return denied;
  if (request.headers.get("Origin") !== new URL(request.url).origin) return reply(403,{ok:false,error:"origin_rejected"});
  if (!env.N8N_CRM_ADMIN_TOKEN) return reply(503,{ok:false,error:"gateway_not_configured"});
  const body = await request.json().catch(()=>null);
  const assignmentId = body?.assignment_id;
  if (typeof assignmentId !== "string" || !/^ASN-[a-z0-9-]{4,70}$/i.test(assignmentId)) return reply(400,{ok:false,error:"invalid_assignment"});
  const controller = new AbortController();
  const timeout = setTimeout(()=>controller.abort(),12000);
  try {
    const response = await fetch(webhook,{
      method:"POST",
      headers:{"Content-Type":"application/x-www-form-urlencoded;charset=UTF-8","X-MBW-CRM-Key":env.N8N_CRM_ADMIN_TOKEN.trim()},
      body:new URLSearchParams({payload:JSON.stringify({action:"reconcile_assignment_invite",assignment_id:assignmentId})}).toString(),
      redirect:"manual",
      signal:controller.signal
    });
    if(!response.ok)return reply(200,{ok:false,error:"calendar_gateway_"+response.status});
    const result = await response.json().catch(()=>null);
    const row = result?.record;
    if(!result?.ok||row?.assignment_id!==assignmentId||!statuses.test(row.calendar_sync_status))return reply(200,{ok:false,error:"calendar_status_unverified"});
    return reply(200,{ok:true,assignment_id:assignmentId,calendar_sync_status:row.calendar_sync_status,
      google_calendar_event_id:row.google_calendar_event_id,status_saved:result.status_saved!==false});
  } catch (error) {
    console.warn("Guide status upstream request failed",error.name,error.message);
    return reply(200,{ok:false,error:"calendar_gateway_unavailable"});
  } finally {
    clearTimeout(timeout);
  }
}
