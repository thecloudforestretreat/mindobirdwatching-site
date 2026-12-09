const ADMIN_ORIGIN="https://admin.mindobirdwatching.com";
const REVIEW_ID=/^[A-Za-z0-9_-]{5,110}$/;
const ACTIONS=new Set(["create_carousel","update_carousel","update_carousel_images","approve_carousel","regenerate_carousel","retry_carousel"]);
const EDITABLE=new Set(["carousel_title","caption","instagram_hashtags","facebook_caption","facebook_hashtags","reddit_title","reddit_caption","reddit_hashtags","scheduled_date","scheduled_time","post_to_instagram","post_to_facebook"]);
function h(request){const o=request.headers.get("origin")||"";return{"content-type":"application/json; charset=utf-8","cache-control":"no-store","access-control-allow-origin":o===ADMIN_ORIGIN?o:ADMIN_ORIGIN,"access-control-allow-methods":"GET, POST, OPTIONS","access-control-allow-headers":"content-type",vary:"Origin"}}
function out(request,body,status=200){return new Response(JSON.stringify(body),{status,headers:h(request)})}function clean(v,n=5000){return String(v==null?"":v).trim().slice(0,n)}function bool(v){return v===true||["true","1","yes","on"].includes(clean(v,10).toLowerCase())}function date(v){return /^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v+"T12:00:00Z"))}function time(v){return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v)}
function nyToday(){const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date()),p={};for(const x of parts)p[x.type]=x.value;return `${p.year}-${p.month}-${p.day}`}
function futureEastern(dateValue,timeValue){const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date()),p={};for(const x of parts)p[x.type]=x.value;return `${dateValue}T${timeValue}`>`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`}
export function alignCarouselSchedule(dateValue,timeValue){if(!date(dateValue)||!time(timeValue))return{date:dateValue,time:timeValue};let[hour,minute]=timeValue.split(":").map(Number),dayOffset=0;if(minute>10){hour+=1;if(hour===24){hour=0;dayOffset=1}}let alignedDate=dateValue;if(dayOffset){const next=new Date(dateValue+"T12:00:00Z");next.setUTCDate(next.getUTCDate()+dayOffset);alignedDate=next.toISOString().slice(0,10)}return{date:alignedDate,time:String(hour).padStart(2,"0")+":10"}}
const LOCAL_MEDIA=/^https:\/\/n8n\.mindobirdwatching\.com\/media-delivery\/v1\/[a-f0-9]{32}\/original\.(?:jpg|png|webp)$/;
function cloudinaryDelivery(url,fit,gravity="auto"){if(LOCAL_MEDIA.test(url))return url.replace(/original\.(?:jpg|png|webp)$/,fit+"-"+gravity+".jpg");const safeGravity=["auto","center","north","south","east","west"].includes(gravity)?gravity:"auto";return url.replace("/upload/","/upload/"+(fit==="fill"?`c_fill,g_${safeGravity}`:"c_pad,b_rgb:f7f4e8")+",h_1350,w_1080,q_auto,f_auto/")}
async function workflow(request,env,payload){
  if(!env.N8N_ADMIN_CAROUSELS_WEBHOOK_URL)return{error:out(request,{ok:false,message:"N8N_ADMIN_CAROUSELS_WEBHOOK_URL is not configured."},503)};
  const headers={"content-type":"application/json","x-mbw-request-id":payload.request_id};
  if(payload.action==="list_guest_reviews"||payload.carousel?.guest_review_id){
    if(!env.MBW_GUEST_REVIEW_TOKEN)return{error:out(request,{ok:false,message:"The Guest Notes tracker is temporarily unavailable."},503)};
    headers["x-mbw-guest-review-token"]=env.MBW_GUEST_REVIEW_TOKEN;
  }
  try{
    const response=await fetch(env.N8N_ADMIN_CAROUSELS_WEBHOOK_URL,{method:"POST",headers,body:JSON.stringify(payload),signal:AbortSignal.timeout(45000)});
    if(!response.ok)throw new Error("Carousel workflow returned "+response.status);
    return {data:await response.json()};
  }catch(error){
    console.error("Carousel workflow failed",{action:payload.action,message:error.message});
    return {error:out(request,{ok:false,message:"The Carousel workflow is temporarily unavailable."},502)};
  }
}
async function upload(request,env,form){
  // Only the authenticated admin origin can reach the private upload bridge.
  if(new URL(request.url).origin!==ADMIN_ORIGIN)return out(request,{ok:false,message:"Use the signed-in Carousel Studio to upload images."},403);
  const files=form.getAll("images").filter(v=>v&&typeof v.arrayBuffer==="function");
  if(files.length<1||files.length>10)return out(request,{ok:false,message:"Upload between 1 and 10 images."},400);
  if(!env.MBW_MEDIA_DELIVERY_KEY)return out(request,{ok:false,message:"Local media delivery is not configured yet."},503);
  const images=[];
  for(let i=0;i<files.length;i++){
    const f=files[i];
    if(!["image/jpeg","image/png","image/webp"].includes(f.type)||f.size>12*1024*1024)return out(request,{ok:false,message:`${f.name} must be JPG, PNG, or WebP and no larger than 12 MB.`},400);
    try{
      const r=await fetch("https://n8n.mindobirdwatching.com/media-delivery/upload",{method:"POST",headers:{"content-type":f.type,"user-agent":"MBW-Carousel-Studio/1.0","x-mbw-media-key":env.MBW_MEDIA_DELIVERY_KEY},body:await f.arrayBuffer(),signal:AbortSignal.timeout(90000)});
      const d=await r.json();
      if(!r.ok||d.ok===false)return out(request,{ok:false,message:clean(d.message,240)||"The Mac mini could not prepare this image."},503);
      if(!LOCAL_MEDIA.test(d.secure_url)||!Number.isFinite(d.width)||!Number.isFinite(d.height))return out(request,{ok:false,message:"The media server returned an invalid upload response."},502);
      images.push({order:i+1,secure_url:d.secure_url,original_url:d.secure_url,width:d.width,height:d.height,public_id:d.public_id,sha256:d.sha256});
    }catch(error){
      const timeout=["TimeoutError","AbortError"].includes(error?.name);
      return out(request,{ok:false,message:timeout?`Image ${i+1} preparation timed out. Your carousel has not been submitted.`:"The Mac mini media server is unavailable. Check that the mini and primary 8 TB drive are online."},timeout?504:503);
    }
  }
  return out(request,{ok:true,images});
}
export async function onRequestGet({request,env}){const p=new URL(request.url).searchParams,request_id="carousel_list_"+crypto.randomUUID(),r=await workflow(request,env,{action:"list_carousels",request_id,limit:Math.min(250,Math.max(1,Number(p.get("limit"))||150)),query:clean(p.get("query"),160)});if(r.error)return r.error;const d=r.data,rows=Array.isArray(d)?d:Array.isArray(d.carousels)?d.carousels:[];return out(request,{ok:true,count:rows.length,carousels:rows,request_id})}
export async function guestReviewChoices({request,env}){
  if(new URL(request.url).origin!==ADMIN_ORIGIN)return out(request,{ok:false,message:"Open the signed-in Carousel Studio to choose a review."},403);
  const result=await workflow(request,env,{action:"list_guest_reviews",request_id:"carousel_reviews_"+crypto.randomUUID()});
  if(result.error)return result.error;
  if(!Array.isArray(result.data?.reviews))return out(request,{ok:false,message:"The Guest Notes tracker is temporarily unavailable."},503);
  return out(request,{ok:true,reviews:result.data.reviews,tracker_url:result.data.tracker_url});
}
export async function onRequestPost({request,env}){
  const type=request.headers.get("content-type")||"";
  if(type.includes("multipart/form-data")){
    let form;
    try{form=await request.formData()}catch{return out(request,{ok:false,message:"Invalid upload."},400)}
    if(clean(form.get("action"),40)!=="upload_images")return out(request,{ok:false,message:"Unsupported upload action."},400);
    return upload(request,env,form);
  }
  let input;
  try{input=await request.json()}catch{return out(request,{ok:false,message:"Invalid JSON body."},400)}
  const action=clean(input.action,40);
  if(!ACTIONS.has(action))return out(request,{ok:false,message:"Unsupported Carousel action."},400);
  const request_id="carousel_"+crypto.randomUUID();
  let payload={action,request_id};
  const normalizeImages=(source)=>{
    const images=Array.isArray(source)?source:[];
    if(images.length<2||images.length>10)return{error:out(request,{ok:false,message:"A carousel requires 2–10 images."},400)};
    const seen=new Set(),normalized=[];
    for(let i=0;i<images.length;i++){
      const image=images[i]||{},url=clean(image.original_url,1200),fit=["fill","fit"].includes(image.fit_mode)?image.fit_mode:"fit",gravity=["auto","center","north","south","east","west"].includes(image.crop_gravity)?image.crop_gravity:"auto";
      try{const parsed=new URL(url);if(parsed.protocol!=="https:"||(parsed.hostname!=="res.cloudinary.com"&&!LOCAL_MEDIA.test(url)))throw new Error("invalid")}catch{return{error:out(request,{ok:false,message:"Every image must come from the approved media delivery service."},400)}}
      if(seen.has(url))return{error:out(request,{ok:false,message:"Carousel images must be unique."},400)};
      seen.add(url);
      normalized.push({order:i+1,original_url:url,delivery_url:cloudinaryDelivery(url,fit,gravity),fit_mode:fit,crop_gravity:gravity,content_type:clean(image.content_type,40)||"other",width:Number(image.width)||0,height:Number(image.height)||0,file_name:clean(image.file_name,220)});
    }
    return{images:normalized};
  };
  if(action==="create_carousel"){
    const c=input.carousel||{},normalized=normalizeImages(c.images);
    if(normalized.error)return normalized.error;
    const reviewId=clean(c.guest_review_id);
    if(reviewId&&(new URL(request.url).origin!==ADMIN_ORIGIN||!REVIEW_ID.test(reviewId)))return out(request,{ok:false,message:"Select a review in the signed-in Carousel Studio."},400);
    if(reviewId&&normalized.images.length!==3)return out(request,{ok:false,message:"A Guest Review needs exactly three images."},400);
    if(!reviewId&&!clean(c.featured_birds,300))return out(request,{ok:false,message:"Carousel subject is required."},400);
    if(!date(clean(c.scheduled_date,10))||!time(clean(c.scheduled_time,5)))return out(request,{ok:false,message:"A valid date and time are required."},400);
    const schedule=alignCarouselSchedule(clean(c.scheduled_date,10),clean(c.scheduled_time,5));
    if(!futureEastern(schedule.date,schedule.time))return out(request,{ok:false,message:"Choose a future Eastern date and time."},400);
    if(!bool(c.post_to_instagram)&&!bool(c.post_to_facebook))return out(request,{ok:false,message:"Select Instagram or Facebook."},400);
    payload={...payload,mode:input.mode==="auto"?"auto":"review",timezone:"America/New_York",carousel:{carousel_id:"CAR-"+crypto.randomUUID(),submitted_at:new Date().toISOString(),source:"admin_carousel_studio",carousel_description:clean(c.carousel_description,1600),featured_birds:clean(c.featured_birds,300),scientific_name:clean(c.scientific_name,180),location:clean(c.location,120)||"Mindo, Ecuador",scheduled_date:schedule.date,scheduled_time:schedule.time,post_to_instagram:bool(c.post_to_instagram),post_to_facebook:bool(c.post_to_facebook),images:normalized.images}};
    if(reviewId){
      payload.mode="review";
      payload.carousel.guest_review_id=reviewId;
    }
  }else{
    const carousel_id=clean(input.carousel_id,100);
    if(!/^[A-Za-z0-9_-]{3,100}$/.test(carousel_id))return out(request,{ok:false,message:"A valid carousel_id is required."},400);
    payload.carousel_id=carousel_id;
    if(action==="update_carousel"){
      payload.edits={};
      for(const[key,value]of Object.entries(input.edits||{}))if(EDITABLE.has(key))payload.edits[key]=key==="post_to_instagram"||key==="post_to_facebook"?bool(value):clean(value,key.includes("caption")?5000:1000);
      if(payload.edits.scheduled_date&&!date(payload.edits.scheduled_date))return out(request,{ok:false,message:"Invalid scheduled date."},400);
      if(payload.edits.scheduled_date&&payload.edits.scheduled_date<nyToday())return out(request,{ok:false,message:"Choose today or a future date."},400);
      if(payload.edits.scheduled_time&&!time(payload.edits.scheduled_time))return out(request,{ok:false,message:"Invalid scheduled time."},400);
      if(Boolean(payload.edits.scheduled_date)!==Boolean(payload.edits.scheduled_time))return out(request,{ok:false,message:"Update the scheduled date and time together."},400);
      if(payload.edits.scheduled_date&&payload.edits.scheduled_time){const schedule=alignCarouselSchedule(payload.edits.scheduled_date,payload.edits.scheduled_time);payload.edits.scheduled_date=schedule.date;payload.edits.scheduled_time=schedule.time}
      if(payload.edits.scheduled_date&&payload.edits.scheduled_time&&!futureEastern(payload.edits.scheduled_date,payload.edits.scheduled_time))return out(request,{ok:false,message:"Choose a future Eastern date and time."},400);
    }
    if(action==="update_carousel_images"){
      const normalized=normalizeImages(input.images);
      if(normalized.error)return normalized.error;
      payload.images=normalized.images;
    }
  }
  const result=await workflow(request,env,payload);
  if(result.error)return result.error;
  return out(request,{ok:true,request_id,...(result.data&&typeof result.data==="object"?result.data:{})});
}
export async function onRequestOptions({request}){const x=h(request);delete x["content-type"];return new Response(null,{status:204,headers:x})}
