import { createHash, randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

// The live Google Sheets order is significant to deployed Sheets node versions.
const carouselHeaders = ["carousel_id","image_1_url","image_2_url","image_3_url","image_4_url","image_5_url","image_6_url","image_7_url","image_8_url","image_9_url","carousel_description","slide_notes","featured_birds","activity_name","location","verified_details","input_status","scheduled_date","scheduled_time","status","media_type","post_to_instagram","post_to_facebook","local_brief","copy_review_status","caption_generation_status","caption","instagram_hashtags","facebook_caption","copy_generated_at","ai_model","gemini_input_tokens","gemini_output_tokens","gemini_total_tokens","posting_defaults_applied_at","publishing_lock","instagram_container_id","instagram_published_date","instagram_post_id","facebook_photo_ids","facebook_published_date","facebook_post_id","error_message","telegram_sent_date","image_10_url","images_json","scientific_name","instagram_permalink","facebook_permalink","approval_status","quality_score","submitted_at","source","timezone","admin_mode","_route","carousel_title","facebook_hashtags","reddit_title","reddit_caption","reddit_hashtags"];
const trackerHeaders = ["Reviewer","Tour","Status","Posted on","Instagram link","Adobe draft","Google review","Review ID","Facebook link"];
const trackerTab = "carousels";
const route = "[GUEST] Route Tracker Requests";
const lookup = "[GUEST] Load Guest Notes Tracker";
const prepare = "[GUEST] Prepare Review";
const plan = "Plan Carousel Action";
const writeGuest = "[GUEST] Append Review Draft";
const publishTracker = "[GUEST] Update Published Tracker Row";
const webhook = "Admin Carousels Webhook";

function node(workflow, name) {
  const result = workflow.nodes.find(item => item.name === name);
  if (!result) throw new Error("Missing workflow node "+name);
  return result;
}

function code(workflow, name, previous, updated) {
  const target = node(workflow,name);
  if (!target.parameters.jsCode.includes(previous)) throw new Error("Unexpected code in "+name);
  target.parameters.jsCode = target.parameters.jsCode.replace(previous, () => updated);
}

function add(workflow, name, type, version, position, parameters, extra = {}) {
  workflow.nodes.push({id:randomUUID(), name, type:"n8n-nodes-base."+type, typeVersion:version, position, parameters, ...extra});
}

function main(workflow, from, ...outputs) {
  workflow.connections[from] = {main:outputs.map(output => output.map(name => ({node:name,type:"main",index:0})))};
}

function trackerParams(tracker) {
  if (!/^[A-Za-z0-9_-]{30,100}$/.test(tracker)) throw new Error("A Google Sheets document ID is required.");
  return {
    documentId:{__rl:true, mode:"id", value:tracker},
    sheetName:{__rl:true, mode:"name", value:trackerTab},
  };
}

function alignMapper(target, headers) {
  const columns=target.parameters.columns;
  const original=new Map(columns.schema.map(field=>[field.id,field]));
  const missingValues=Object.keys(columns.value||{}).filter(field=>field!=="row_number"&&!headers.includes(field));
  if(missingValues.length)throw new Error(target.name+" maps unknown Sheet fields: "+missingValues.join(", "));
  columns.schema=headers.map(id=>original.get(id)||{
    id,displayName:id,type:"string",canBeUsedToMatch:true,display:true,required:false,
  });
  if(original.has("row_number"))columns.schema.push(original.get("row_number"));
}

export function refreshCarouselSheetMappings(original) {
  if (!["xP3kSBPPyK2ZxjlL","amJSB6Fws5BQozYM"].includes(original.id)) throw new Error("Expected a live carousel workflow export.");
  const workflow=structuredClone(original);
  for(const target of workflow.nodes){
    if(target.type!=="n8n-nodes-base.googleSheets"||!target.parameters.columns?.schema)continue;
    if(target.parameters.sheetName?.value==="ai_carousels")alignMapper(target,carouselHeaders);
    if(target.parameters.sheetName?.value===trackerTab)alignMapper(target,trackerHeaders);
  }
  return workflow;
}

const cleanTrackerRows = String.raw`
const clean = value => String(value ?? '').trim();
const entries = $input.all().map(({json:row}) => ({
  id:clean(row['Review ID']), byline:clean(row.Reviewer), tour:clean(row.Tour),
  status:clean(row.Status).toLowerCase()
})).filter(row=>/^[A-Za-z0-9_-]{5,110}$/.test(row.id)&&row.byline&&row.tour);
const ready = entries.filter(row=>['draft','ready'].includes(row.status));
`.trim();

const guestCopy = `
if (guest) {
  const byline=clean(selectedReview.byline).slice(0,80);
  const tour=clean(selectedReview.tour).slice(0,120);
  const intro='Guest Notes from Mindo, Ecuador. Thank you, '+byline+', for sharing your Google review after joining us for '+tour+'.';
  const story=' Swipe through for a few moments from the outing. The slides tell the story of this particular visit to Mindo, from time in the field to the birds that made it memorable.';
  const tourUrl=tour.toLowerCase()==='quest for five toucans'
    ? 'https://mindobirdwatching.com/tours/quest-five-toucans-guide/'
    : 'https://mindobirdwatching.com/tours/';
  Object.assign(row, {
    source:'guest_review:'+reviewId, featured_birds:'', activity_name:tour,
    carousel_title:'Guest Notes · '+tour,
    caption:intro+story+' Find tour details at the link in our bio.',
    instagram_hashtags:'#MindoBirdWatching #MindoEcuador #BirdingEcuador #GuestNotes #Birdwatching',
    facebook_caption:intro+story+' Explore tour details at '+tourUrl,
    facebook_hashtags:'#MindoBirdWatching #MindoEcuador #BirdingEcuador',
    reddit_title:('Guest Notes from Mindo · '+tour).slice(0,120),
    reddit_caption:'A guest shared a Google review after joining us for '+tour+' in Mindo, Ecuador. These three slides bring together a few moments from that outing, with a look at the places and birds that made this visit memorable.',
    reddit_hashtags:'#MindoEcuador #BirdingEcuador #Birdwatching',
    status:'Needs Review', input_status:'READY', admin_mode:'review',
    approval_status:'NEEDS_REVIEW', copy_review_status:'HUMAN_EDITED', caption_generation_status:'HUMAN_EDITED'
  });
}
`.trim();

export function upgradeGateway(original, tracker, token) {
  if (original.id !== "xP3kSBPPyK2ZxjlL" || !/^[a-f0-9]{64}$/.test(token)) throw new Error("Expected the live gateway export and a deployment token.");
  const workflow = structuredClone(original);
  const sheet = node(workflow,"Load AI Carousels");
  const [x,y] = sheet.position;
  add(workflow,route,"code",2,[x-120,y-240],{jsCode:`
const request=$input.first().json;
const body=request.body||{};
const guest=body.action==='list_guest_reviews'||(body.action==='create_carousel'&&Boolean(body.carousel?.guest_review_id));
return [{json:{guest}}];
`.trim()});
  const gate = "[GUEST] Guests Only";
  const allowed = "[GUEST] Check Tracker Token";
  const denied = "[GUEST] Respond Unauthorized";
  const verify = field => ({conditions:{options:{caseSensitive:true,leftValue:"",typeValidation:"strict",version:2},conditions:[{id:randomUUID(),leftValue:"={{ $json."+field+" }}",rightValue:"",operator:{type:"boolean",operation:"true",singleValue:true}}],combinator:"and"},options:{}});
  add(workflow,gate,"if",2.2,[x+190,y-240],verify("guest"));
  const hash = "[GUEST] Hash Tracker Token";
  add(workflow,hash,"crypto",1,[x+365,y-240],{
    action:"hash", type:"SHA256", encoding:"hex", dataPropertyName:"guest_token_hash",
    value:"={{ $('Admin Carousels Webhook').first().json.headers['x-mbw-guest-review-token'] || '-' }}",
  });
  const checkToken=verify("allowed");
  checkToken.conditions.conditions[0].leftValue="={{ $json.guest_token_hash === '"+createHash("sha256").update(token).digest("hex")+"' }}";
  add(workflow,allowed,"if",2.2,[x+550,y-240],checkToken);
  add(workflow,denied,"respondToWebhook",1.1,[x+190,y-420],{respondWith:"json",responseBody:"={{ {ok:false,message:'Guest Notes authorization failed.'} }}",options:{responseCode:403}});
  add(workflow,lookup,"googleSheets",sheet.typeVersion,[x+735,y-240],{...trackerParams(tracker),options:{}},{credentials:structuredClone(sheet.credentials),alwaysOutputData:true});
  add(workflow,prepare,"code",2,[x+915,y-240],{jsCode:cleanTrackerRows+`
const body=$('${webhook}').first().json.body;
if(body.action==='list_guest_reviews'){
  return [{json:{is_list:true,ok:true,tracker_url:${JSON.stringify("https://docs.google.com/spreadsheets/d/"+tracker+"/edit?gid=20261209#gid=20261209")},reviews:ready.slice(0,150).map(({id,byline,tour})=>({id,byline,tour}))}}];
}
const selected=ready.find(row=>row.id===body.carousel.guest_review_id);
return [{json:{is_list:false,selected_review:selected||null}}];
`});
  main(workflow,webhook,[route]);
  main(workflow,route,[gate]);
  main(workflow,gate,[hash],[sheet.name]);
  main(workflow,hash,[allowed]);
  main(workflow,allowed,[lookup],[denied]);
  main(workflow,lookup,[prepare]);
  main(workflow,prepare,[sheet.name]);

  code(workflow,plan,"if (action === 'list_carousels') {",`
if (action==='list_guest_reviews') {
  const prepared=$(${JSON.stringify(prepare)}).first().json;
  const used=new Set(rows.map(row=>clean(row.source)));
  return response(true,'',{tracker_url:prepared.tracker_url,reviews:prepared.reviews.filter(row=>!used.has('guest_review:'+row.id))});
}

if (action === 'list_carousels') {`);

  code(workflow,plan,"  const images=Array.isArray(c.images)?c.images:[];",`
  const reviewId=clean(c.guest_review_id);
  const guest=Boolean(reviewId);
  const selectedReview=guest?$(${JSON.stringify(prepare)}).first().json.selected_review:null;
  if(guest){
    const existing=rows.find(row=>clean(row.source)==='guest_review:'+reviewId);
    if(existing) return response(false,'This review already has a carousel. Open its existing draft.');
    if(!selectedReview) return response(false,'Choose a Draft from the Guest Notes tracker.');
    if(!Array.isArray(c.images)||c.images.length!==3) return response(false,'A Guest Review requires exactly three slides.');
  }
  const images=Array.isArray(c.images)?c.images:[];
`.trimStart());
  code(workflow,plan,"    carousel_id:clean(c.carousel_id)||('CAR-'+crypto.randomUUID()),",
    "    carousel_id:guest?'CAR-GUEST-'+reviewId:clean(c.carousel_id)||('CAR-'+crypto.randomUUID()),");
  code(workflow,plan,"  urls.forEach((url,index)=>{row['image_'+(index+1)+'_url']=url;});",
    "  "+guestCopy+"\n  urls.forEach((url,index)=>{row['image_'+(index+1)+'_url']=url;});");
  code(workflow,plan,"_route:'append_trigger'","_route:guest?'append_guest':'append_trigger'");
  code(workflow,plan,"  if (count<2 || count>10)","  if (clean(row.source).startsWith('guest_review:') && count!==3) errors.push('A Guest Review requires three slides.');\n  if (count<2 || count>10)");
  code(workflow,plan,"  const images=Array.isArray(body.images)?body.images:[];",
    "  const images=Array.isArray(body.images)?body.images:[];\n  if(clean(row.source).startsWith('guest_review:')&&images.length!==3) return response(false,'A Guest Review requires exactly three slides.');");
  code(workflow,plan,"if (action === 'regenerate_carousel') {",
    "if (action === 'regenerate_carousel') {\n  if(clean(row.source).startsWith('guest_review:')) return response(false,'Edit the Guest Notes copy in the review panel.');");
  const switcher = node(workflow,"Route Carousel Action");
  const newRule = structuredClone(switcher.parameters.rules.values[1]);
  newRule.conditions.conditions[0].id = randomUUID();
  newRule.conditions.conditions[0].rightValue = "append_guest";
  newRule.outputKey = "append_guest";
  const append = node(workflow,"Append Carousel");
  const update = node(workflow,"Update Carousel Only");
  const index = switcher.parameters.rules.values.length;
  switcher.parameters.rules.values.push(newRule);
  workflow.connections[switcher.name].main.splice(index,0,[{node:writeGuest,type:"main",index:0}]);
  const columns = structuredClone(update.parameters.columns);
  columns.matchingColumns = ["carousel_id"];
  add(workflow,writeGuest,"googleSheets",append.typeVersion,[append.position[0],append.position[1]+680],{
    ...structuredClone(append.parameters),operation:"appendOrUpdate",columns,
  },{credentials:structuredClone(append.credentials)});
  main(workflow,writeGuest,["Build Carousel Success"]);
  return refreshCarouselSheetMappings(workflow);
}

export function upgradePublisher(original, tracker) {
  if (original.id !== "amJSB6Fws5BQozYM") throw new Error("Expected the live carousel publisher export.");
  const workflow = structuredClone(original);
  const attach = node(workflow,"[CORE] Attach Final Status");
  const existingSheet = node(workflow,"[CORE] Load ai_carousels");
  const [x,y] = attach.position;
  const publishData = "[GUEST] Build Published Tracker Update";
  add(workflow,publishData,"code",2,[x,y+360],{jsCode:String.raw`
const row=$input.first().json;
const source=String(row.source||'');
const prefix='guest_review:';
if(!source.startsWith(prefix)||String(row.status||'').toLowerCase()!=='published') return [];
const published=[row.instagram_published_date,row.facebook_published_date].filter(Boolean).sort()[0];
return [{json:{
  'Review ID':source.slice(prefix.length), Status:'Posted',
  'Posted on':published||DateTime.now().setZone('America/New_York').toFormat('M/d/yyyy'),
  'Instagram link':row.instagram_permalink||'',
  'Facebook link':row.facebook_permalink||(row.facebook_post_id?'https://www.facebook.com/'+row.facebook_post_id:'')
}}];
`.trim()});
  const fields = ["Review ID","Status","Posted on","Instagram link","Facebook link"];
  add(workflow,publishTracker,"googleSheets",existingSheet.typeVersion,[x+240,y+360],{
    operation:"update",...trackerParams(tracker), columns:{
      mappingMode:"defineBelow", matchingColumns:["Review ID"],
      value:Object.fromEntries(fields.map(field=>[field,"={{ $json["+JSON.stringify(field)+"] }}"])),
      schema:fields.map(id=>({id,displayName:id,type:"string",canBeUsedToMatch:id==="Review ID",display:true,required:false})),
      attemptToConvertTypes:false,convertFieldsToString:false,
    },options:{},
  },{credentials:structuredClone(existingSheet.credentials),retryOnFail:true,maxTries:3,waitBetweenTries:1500,onError:"continueRegularOutput"});
  workflow.connections[attach.name].main[0].push({node:publishData,type:"main",index:0});
  main(workflow,publishData,[publishTracker]);
  return refreshCarouselSheetMappings(workflow);
}

export function guestTrackerUpdates(carousels, trackerRows) {
  const clean = value => String(value ?? '').trim();
  const enabled = value => ['true','1','yes','on'].includes(clean(value).toLowerCase());
  const prefix = 'guest_review:';
  const carouselById = new Map();
  const duplicateIds = new Set();
  for (const row of carousels) {
    const source = clean(row.source);
    if (!source.startsWith(prefix)) continue;
    const id = source.slice(prefix.length);
    if (!/^[A-Za-z0-9_-]{5,110}$/.test(id)) continue;
    if (carouselById.has(id)) duplicateIds.add(id);
    carouselById.set(id,row);
  }
  const trackerIds = new Set();
  for (const row of trackerRows) {
    const id = clean(row['Review ID']);
    if (trackerIds.has(id)) duplicateIds.add(id);
    trackerIds.add(id);
  }
  const updates = {stages:[],posted:[]};
  for (const tracked of trackerRows) {
    const id = clean(tracked['Review ID']);
    const row = carouselById.get(id);
    if (!row || duplicateIds.has(id)) continue;
    const status = clean(row.status).toLowerCase();
    const instagram = enabled(row.post_to_instagram);
    const facebook = enabled(row.post_to_facebook);
    const complete = (instagram || facebook)
      && (!instagram || Boolean(clean(row.instagram_post_id || row.instagram_permalink)))
      && (!facebook || Boolean(clean(row.facebook_post_id || row.facebook_permalink)));
    if (complete && status === 'published') {
      const next = {
        'Review ID':id,
        Status:'Posted',
        'Posted on':clean(tracked['Posted on']) || [row.instagram_published_date,row.facebook_published_date].map(clean).filter(Boolean).sort()[0] || '',
        'Instagram link':clean(row.instagram_permalink) || clean(tracked['Instagram link']),
        'Facebook link':clean(row.facebook_permalink) || clean(tracked['Facebook link'])
          || (clean(row.facebook_post_id) ? 'https://www.facebook.com/'+clean(row.facebook_post_id) : ''),
      };
      if (Object.entries(next).some(([field,value])=>clean(tracked[field])!==value)) updates.posted.push(next);
    } else if (clean(tracked.Status).toLowerCase() !== 'posted') {
      const scheduled = clean(row.approval_status).toUpperCase() === 'APPROVED'
        && Boolean(clean(row.scheduled_date) && clean(row.scheduled_time));
      const stage = scheduled ? 'Scheduled' : 'Drafted';
      if (clean(tracked.Status) !== stage) updates.stages.push({'Review ID':id,Status:stage});
    }
  }
  return updates;
}

export function addGuestTrackerReconciliation(original) {
  if (original.id !== 'amJSB6Fws5BQozYM') throw new Error('Expected the live carousel publisher export.');
  const workflow = structuredClone(original);
  const load = node(workflow,'[CORE] Load ai_carousels');
  const existing = node(workflow,publishTracker);
  const scheduled = '[CORE] Scheduled Trigger';
  node(workflow,scheduled);
  const gate = '[GUEST] Collect Reviews for Reconciliation';
  const sheet = '[GUEST] Read Current Tracker for Reconciliation';
  const planStage = '[GUEST] Plan Tracker Stage Updates';
  const planPosted = '[GUEST] Plan Missing Publication Updates';
  const updateStage = '[GUEST] Update Tracker Stages';
  const updatePosted = '[GUEST] Repair Posted Tracker Rows';
  if (workflow.nodes.some(target=>target.name===gate)) throw new Error('Tracker reconciliation is already installed.');
  const [x,y] = load.position;
  add(workflow,gate,'code',2,[x+240,y+560],{jsCode:
    "if (!$("+JSON.stringify(scheduled)+").isExecuted) return [];\n"+
    "const carousels=$input.all().map(item=>item.json).filter(row=>String(row.source||'').startsWith('guest_review:'));\n"+
    "return carousels.length?[{json:{carousels}}]:[];"
  });
  const {documentId,sheetName}=existing.parameters;
  add(workflow,sheet,'googleSheets',existing.typeVersion,[x+480,y+560],{documentId,sheetName,options:{}},{
    credentials:structuredClone(existing.credentials),retryOnFail:true,maxTries:3,waitBetweenTries:1500,onError:'continueErrorOutput'
  });
  for (const [planner,writer,key,fields,dy] of [
    [planStage,updateStage,'stages',['Review ID','Status'],0],
    [planPosted,updatePosted,'posted',['Review ID','Status','Posted on','Instagram link','Facebook link'],200],
  ]) {
    add(workflow,planner,'code',2,[x+720,y+560+dy],{jsCode:
      'const reconcile='+guestTrackerUpdates.toString()+';\n'+
      'return reconcile($('+JSON.stringify(gate)+').first().json.carousels,$input.all().map(item=>item.json)).'+key+'.map(json=>({json}));'
    });
    const parameters=structuredClone(existing.parameters);
    parameters.columns.value=Object.fromEntries(fields.map(field=>[field,parameters.columns.value[field]]));
    add(workflow,writer,'googleSheets',existing.typeVersion,[x+960,y+560+dy],parameters,{
      credentials:structuredClone(existing.credentials),retryOnFail:true,maxTries:3,waitBetweenTries:1500,onError:'continueErrorOutput'
    });
    main(workflow,planner,[writer]);
  }
  workflow.connections[load.name].main[0].push({node:gate,type:'main',index:0});
  main(workflow,gate,[sheet]);
  main(workflow,sheet,[planStage,planPosted]);
  return refreshCarouselSheetMappings(workflow);
}

if (process.argv[1]?.endsWith("/guest-review-carousels.mjs")) {
  const [kind,input,output,tracker,tokenPath] = process.argv.slice(2);
  const original = JSON.parse(readFileSync(input,"utf8"));
  const result = kind==="reconcile" ? addGuestTrackerReconciliation(original) : kind==="refresh" ? refreshCarouselSheetMappings(original) : kind==="gateway"
    ? upgradeGateway(original,tracker,readFileSync(tokenPath,"utf8").trim())
    : upgradePublisher(original,tracker);
  writeFileSync(output,JSON.stringify(result,null,2)+"\n",{mode:0o600,flag:"wx"});
}
