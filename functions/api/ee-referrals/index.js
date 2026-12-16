import {verifyIdentity,configuredRole} from '../../_middleware.js';
import {schema,intent,createLead,updateLead,handoff,decodeLead,text,REF} from '../../lib/ee-referrals.mjs';
import {PARTNERS} from '../../lib/ee-partners.mjs';
import {amazonLinkSchema, amazonCrmProjections, CRM_ID, linkAmazonReferral, linkedCrmInquiry, linkedReferral, projectAmazonLead, visibleAmazonCrmLead} from '../../lib/ee-amazon-crm.mjs';
import {listRecords} from '../../lib/mobile-crm.mjs';
const reply=(status,data)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'}});
export const LIST_SQL=`SELECT l.*, (SELECT h.data_json FROM ee_referral_handoffs h WHERE h.lead_id=l.id ORDER BY json_extract(h.data_json,'$.handed_at') DESC, h.created_at DESC LIMIT 1) latest_handoff_json FROM ee_referral_leads l ORDER BY l.updated_at DESC LIMIT 101 OFFSET ?`;
export async function authorize(request,env){const u=new URL(request.url);if(u.hostname!=='admin.mindobirdwatching.com')return {denied:reply(403,{ok:false,error:'Open through MBW Admin.'})};try{const email=await verifyIdentity(request.headers.get('Cf-Access-Jwt-Assertion'));if(!['owner','agent'].includes(configuredRole(env,email)))throw Error();return {email};}catch{return {denied:reply(401,{ok:false,error:'Authorized admin sign-in required.'})};}}
export async function onRequest({request,env}){
 const auth=await authorize(request,env);if(auth.denied)return auth.denied;
 try{await schema(env.EE_REFERRALS_DB);const db=env.EE_REFERRALS_DB,u=new URL(request.url);await amazonLinkSchema(db);
 if(request.method==='GET'){
 const ref=u.searchParams.get('reference');if(ref){if(!REF.test(ref))return reply(400,{ok:false,error:'Paste a complete inquiry reference.'});return reply(200,{ok:true,intent:await intent(db,ref)});}
 let id=u.searchParams.get('id');
 const crmId=u.searchParams.get('crm_inquiry_id')||(id?.startsWith('crm:')?id.slice(4):'');
 if(crmId){
   if(!CRM_ID.test(crmId))return reply(400,{ok:false,error:'Invalid CRM inquiry.'});
   id=await linkedReferral(db,crmId);
   if(!id){
     const rows=await listRecords(env,'list_inquiries',{inquiry_id:crmId});
     const match=rows.find(row=>row.inquiry_id===crmId&&visibleAmazonCrmLead(row));
     if(!match)return reply(404,{ok:false,error:'Amazon CRM inquiry not found.'});
     return reply(200,{ok:true,record:projectAmazonLead(match),handoffs:[],activity:[]});
   }
 }
 if(id){const r=await db.prepare('SELECT * FROM ee_referral_leads WHERE id=?').bind(id).first();if(!r)return reply(404,{ok:false,error:'Inquiry not found.'});const hs=await db.prepare('SELECT * FROM ee_referral_handoffs WHERE lead_id=? ORDER BY created_at DESC').bind(id).all(),es=await db.prepare('SELECT * FROM ee_referral_activity WHERE lead_id=? ORDER BY created_at DESC LIMIT 100').bind(id).all();return reply(200,{ok:true,record:{...decodeLead(r),crm_inquiry_id:await linkedCrmInquiry(db,id)},handoffs:hs.results.map(h=>({id:h.id,created_at:h.created_at,...JSON.parse(h.data_json)})),activity:es.results.map(e=>({at:e.created_at,actor:e.actor,action:e.action,details:JSON.parse(e.detail_json)}))});}
 const offset=Math.max(0,Math.min(100000,Number(u.searchParams.get('offset'))||0));const rs=await db.prepare(LIST_SQL).bind(offset).all();const counts=await db.prepare("SELECT (SELECT COUNT(*) FROM ee_contact_intents) contact_attempts, (SELECT COUNT(*) FROM ee_referral_leads) inquiries, (SELECT COUNT(*) FROM ee_referral_handoffs) handoffs").first();
 const native=rs.results.slice(0,100).map(r=>({...decodeLead(r),latest_handoff:r.latest_handoff_json?JSON.parse(r.latest_handoff_json):null}));
 // Only the first page includes live CRM rows. Native pagination advances independently.
 let projections=[], crmUnavailable=false;
 if(!offset)try{projections=await amazonCrmProjections(db,env);}catch{crmUnavailable=true;}
 const records=[...native,...projections].sort((a,b)=>String(b.updated_at).localeCompare(String(a.updated_at)));
 return reply(200,{ok:true,records,more:rs.results.length>100,offset,nextOffset:offset+native.length,counts:{...counts,inquiries:Number(counts.inquiries)+projections.length},crmUnavailable,partners:PARTNERS});}

 if(request.method!=='POST')return reply(405,{ok:false});if(request.headers.get('Origin')!==u.origin||!request.headers.get('Content-Type')?.includes('application/json'))return reply(403,{ok:false});const raw=await request.text();if(raw.length>24000)return reply(413,{ok:false});const p=JSON.parse(raw);if(p.action==='create')return reply(200,{ok:true,record:await createLead(db,p.record,auth.email)});if(p.action==='link_crm')return reply(200,{ok:true,inquiry_id:await linkAmazonReferral(db,env,text(p.id,100),auth.email)});if(p.action==='update')return reply(200,{ok:true,record:await updateLead(db,text(p.id,100),p.record,auth.email)});if(p.action==='handoff')return reply(200,{ok:true,handoff:await handoff(db,text(p.id,100),p.handoff,auth.email)});return reply(400,{ok:false,error:'Unknown action.'});
 }catch(e){return reply(/not connected/.test(e.message)?503:400,{ok:false,error:env.EE_REFERRALS_DB?e.message:'Experience Ecuador storage is not connected. No record was changed.'});}
}
