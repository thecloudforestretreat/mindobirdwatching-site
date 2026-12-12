import {authorize} from '../whatsapp/index.js';
const reply=(status,body)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
export async function onRequestPost({request,env}) {
 const denied=await authorize(request);if(denied)return denied;
 if(new URL(request.url).origin !== request.headers.get('Origin'))return reply(403,{ok:false,error:'Same-origin request required.'});
 let id,invoiceRef='',lookup=false;try{const body=await request.json();lookup=body.action==='lookup';id=body.inquiry_id;invoiceRef=String(body.invoice_ref||'').trim();if(!lookup&&!/^INQ-[A-Za-z0-9_-]{1,100}$/.test(id||''))throw Error();if((lookup||invoiceRef)&&!/^(?:MBW-[0-9]{1,12}|in_[A-Za-z0-9]{1,100})$/.test(invoiceRef))throw Error();}catch{return reply(400,{ok:false,error:lookup?'Enter a valid invoice number or Stripe invoice ID.':'Select a saved inquiry and enter a valid invoice reference.'});}
 if(!env.CF_SHARED_SECRET)return reply(503,{ok:false,error:'Invoice reconciliation is not configured.'});
 try{
  const r=await fetch('https://mbw-stripe-checkout.thecloudforestretreat.workers.dev/api/invoices/'+(lookup?'lookup':'reconcile'),{method:'POST',headers:{Authorization:'Bearer '+env.CF_SHARED_SECRET,'Content-Type':'application/json'},body:JSON.stringify(lookup?{invoice_ref:invoiceRef}:{inquiry_id:id,...(invoiceRef?{invoice_ref:invoiceRef}:{})}),signal:AbortSignal.timeout(20000)});
  const data=await r.json();if(!r.ok||!data.ok)return reply(r.status,data&&data.error?data:{ok:false,error:'Invoice reconciliation incomplete. Retry safely; no invoice was created or sent.'});return reply(200,data);
 }catch{return reply(503,{ok:false,error:'Invoice reconciliation incomplete. Retry safely; no invoice was created or sent.'});}
}
