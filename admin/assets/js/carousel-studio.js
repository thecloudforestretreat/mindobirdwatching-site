(function(){
  "use strict";
  var API="/api/admin/carousels";
  var state={rows:[],slides:[],activeStatus:"upcoming",query:"",selected:null,reviewImages:null,draggedIndex:null,reviewDraggedIndex:null,replaceIndex:null,reviewTimer:null,reviewPolls:0,pollMode:"",recoveryActive:false,actionBusy:false,scheduleNotice:"",showSafeGuide:true,showProfileGuide:false};
  var routeParams=new URLSearchParams(location.search),pendingOpenId=cleanRoute(routeParams.get("id"));
  var demo=/^(localhost|127\.0\.0\.1)$/.test(location.hostname)&&routeParams.get("demo")==="1";
  function cleanRoute(v){return String(v==null?"":v).trim()}
  function $(id){return document.getElementById(id)} function clean(v){return String(v==null?"":v).trim()} function esc(v){return clean(v).replace(/[&<>'"]/g,function(c){return({"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#39;",'"':"&quot;"})[c]})} function truthy(v){return v===true||["true","1","yes","on"].includes(clean(v).toLowerCase())}
  function today(){var p=new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());var m={};p.forEach(function(x){m[x.type]=x.value});return m.year+"-"+m.month+"-"+m.day}
  function addDays(dateString,offset){var d=new Date(dateString+"T12:00:00Z");d.setUTCDate(d.getUTCDate()+offset);return d.toISOString().slice(0,10)}
  var reelScheduleRows=[];
  function carouselDefaultTime(date){if(reelScheduleRows.some(function(row){return isoDate(row.scheduled_date)===date&&!['published','rejected'].includes(clean(row.status).toLowerCase());}))return"16:10";var testTime=window.MBWMediaTimingExperiments?.assignedTime("carousel",date);if(testTime)return testTime;return[0,6].includes(new Date(date+"T12:00:00Z").getUTCDay())?"11:10":"15:10";}
  function defaultSchedule(){var date=addDays(today(),1);return{date:date,time:carouselDefaultTime(date)}}
  async function loadReelSchedule(){try{var response=await fetch('/api/admin/reels?limit=150',{cache:'no-store'}),data=await response.json();if(response.ok)reelScheduleRows=data.reels||data.data||[];}catch(_){}if(!isGuestComposer()&&!$("scheduledTime").dataset.userEdited)$("scheduledTime").value=carouselDefaultTime($("scheduledDate").value);}

  function isGuestComposer(){return $("carouselKind").value==="guest_review"}
  function isGuestReview(row){return clean(row.source).startsWith("guest_review:")}
  function guestSchedule(){
    var start=today(), occupied=new Set(state.rows.filter(function(row){
      return ["upcoming","review","failed"].includes(bucket(row));
    }).map(function(row){return isoDate(row.scheduled_date)+"T"+isoTime(row.scheduled_time)}));
    for(var offset=0;offset<=occupied.size*7+7;offset++){
      var date=addDays(start,offset),day=new Date(date+"T12:00:00Z").getUTCDay();
      var time=day===2?"15:10":day===4?"17:10":"";
      if(time&&scheduledMinute({scheduled_date:date,scheduled_time:time})>easternMinuteNow()&&!occupied.has(date+"T"+time))return{date:date,time:time};
    }
    return defaultSchedule();
  }
  var guestReviews=[], selectedGuestReview=null, guestReviewRequest=0;
  function guestReviewCopy(tour,highlight){
    var name=clean(tour),night=/night walk/i.test(name),toucans=/quest for five toucans/i.test(name);
    var opening=clean(highlight)||(night?"After dark, even familiar trails feel different.":toucans?"The first calls of the morning are a good reason to get up early.":"A day out in Mindo looks a little different through each guest’s eyes.");
    if(!/[.!?…]$/.test(opening))opening+=".";
    var context=night
      ?"On the Mindo Night Walk, we slow down and let our flashlights pick out the small details along the trail. This guest review is one glimpse of what a walk through the cloud forest can feel like after sunset."
      :toucans
      ?"Our Quest for Five Toucans takes us into Mindo’s cloud forest to listen, watch the canopy and look for toucans. This guest review gives a sense of how much can happen in a morning when you take the time to look."
      :"A guest shared their experience of "+name+" in Mindo, Ecuador. Swipe through for a glimpse of the outing, and see what caught their attention. Each visit has its own moments, shaped by what’s active that day and what you notice along the way.";
    if(copyWordCount(opening)+copyWordCount(context)>105){
      context="Swipe through for a guest’s view of a guided outing in Mindo.";
    }
    var base="#MindoBirdWatching #MindoEcuador";
    var topic=night?"#MindoNightWalk":toucans?"#BirdingEcuador":"#MindoTours";
    var instagramExtras=toucans?"#Toucans #CloudForest":"#CloudForest #EcuadorWildlife";
    var path=night?"/activities/night-walk/":toucans?"/tours/quest-five-toucans-guide/":"/tours/";
    var story=opening+"\n\n"+context;
    return {caption:story+"\n\nSee what the tour includes and how to join at the link in our bio.",instagram_hashtags:base+" "+topic+" "+instagramExtras,
      facebook_caption:story+"\n\nFind out what the tour includes and plan your visit at https://mindobirdwatching.com"+path,facebook_hashtags:base+" "+topic,
      reddit_caption:story,reddit_hashtags:"#MindoEcuador #CloudForest "+topic};
  }
  function guestReviewDraft(row){
    // Leave saved edits and approved or published captions as they are.
    if(!isGuestReview(row)||clean(row.approval_status)!=="NEEDS_REVIEW"
      ||!clean(row.caption).startsWith("Guest Notes from Mindo, Ecuador. Thank you,")
      ||!clean(row.caption).includes("The slides tell the story of this particular visit to Mindo"))return row;
    var tour=clean(row.activity_name)||clean(row.carousel_title).replace(/^Guest Notes · /,"");
    return tour?Object.assign({},row,guestReviewCopy(tour,row.carousel_description)):row;
  }
  function refreshGuestCopy(){
    if(!selectedGuestReview)return;
    var copy=guestReviewCopy(selectedGuestReview.tour,$("guestReviewHighlight").value);
    $("guestInstagramPreview").textContent=copy.caption+"\n\n"+copy.instagram_hashtags;
    $("guestFacebookPreview").textContent=copy.facebook_caption+"\n\n"+copy.facebook_hashtags;
  }
  function renderGuestReviewChoices(){
    var query=clean($("guestReviewSearch").value).toLowerCase();
    var matches=guestReviews.filter(function(review){return query.split(/\s+/).every(function(word){return [review.byline,review.tour].join(" ").toLowerCase().includes(word)})});
    var results=$("guestReviewResults");
    results.hidden=Boolean(selectedGuestReview);
    $("guestReviewSelection").hidden=!selectedGuestReview;
    $("guestCopyInputs").hidden=!selectedGuestReview;
    $("guestReviewSearch").disabled=Boolean(selectedGuestReview)||!guestReviews.length;
    $("guestReviewHint").textContent=selectedGuestReview?"":!guestReviews.length?"No available reviews. Add a Draft or Ready review with an ID to the tracker.":!matches.length?"No available reviews match this search.":matches.length>3?"Showing 3 of "+matches.length+" available drafts. Narrow your search to find another.":"Select an available review from the Guest Notes tracker.";
    $("guestReviewSelected").textContent=selectedGuestReview?selectedGuestReview.byline+" · "+selectedGuestReview.tour:"";
    results.replaceChildren.apply(results,matches.slice(0,3).map(function(review){
      var button=document.createElement("button");
      button.type="button";button.className="guestReviewResult";
      var reviewer=document.createElement("strong"),tour=document.createElement("span");
      reviewer.textContent=review.byline;tour.textContent=review.tour;button.append(reviewer,tour);
      button.onclick=function(){selectedGuestReview=review;renderGuestReviewChoices();refreshGuestCopy();$("changeGuestReview").focus()};
      return button;
    }));
  }
  async function loadGuestReviewChoices(){
    var request=++guestReviewRequest;
    guestReviews=[];selectedGuestReview=null;
    $("guestReviewSearch").value="";$("guestReviewHighlight").value="";
    renderGuestReviewChoices();
    $("guestReviewHint").textContent="Loading available Guest Notes drafts…";
    try{
      var data=demo?{reviews:[{id:"demo-guest-review",byline:"Guest A.",tour:"Mindo Night Walk"}]}:await fetch(API+"/guest-reviews",{cache:"no-store"}).then(function(response){return response.json()});
      if(request!==guestReviewRequest||!isGuestComposer())return;
      if(!Array.isArray(data.reviews))throw new Error(data.message||"Reviews are unavailable.");
      if(/^https:\/\/docs\.google\.com\/spreadsheets\/d\//.test(data.tracker_url||"")){
        $("guestTrackerLink").href=data.tracker_url;
        $("guestTrackerLink").hidden=false;
      }
      guestReviews=data.reviews;
      renderGuestReviewChoices();
    }catch(error){if(request===guestReviewRequest&&isGuestComposer())$("guestReviewHint").textContent=error.message+" Switch carousel type and back to retry."}
  }
  function setComposerKind(loadReviews){
    var guest=isGuestComposer();
    $("carouselSubject").hidden=guest;
    $("birdName").required=!guest;
    $("guestReviewPicker").hidden=!guest;
    $("guestReviewDetails").hidden=!guest;
    $("submitCarousel").textContent=guest?"Upload & create draft":"Upload & generate copy";
    $("carouselSlideHint").textContent=guest?"Upload three individual JPG, PNG, or WebP slides. The first slide is the cover.":"Upload 2–10 JPG, PNG, or WebP files. Every published slide is normalized to 1080 × 1350 (4:5).";
    $("carouselScheduleHint").textContent=guest?"Suggested Guest Notes slots are Tuesday at 3:10 PM and Thursday at 5:10 PM ET. You can change the date and time.":"Publishing runs hourly at :10 ET. Other times move forward to the next :10 pass.";
    if(guest&&loadReviews)loadGuestReviewChoices();
  }
  function isoDate(v){var s=clean(v),m;if(/^\d{4}-\d{2}-\d{2}$/.test(s))return s;m=s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);return m?m[3]+"-"+m[1].padStart(2,"0")+"-"+m[2].padStart(2,"0"):""}
  function isoTime(v){var s=clean(v),m;if(/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s))return s;m=s.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);if(!m)return"";var h=Number(m[1])%12+(m[3].toUpperCase()==="PM"?12:0);return String(h).padStart(2,"0")+":"+m[2]}
  function alignPublisherSlot(dateValue,timeValue){var date=isoDate(dateValue),time=isoTime(timeValue),m=time.match(/^(\d{2}):(\d{2})$/);if(!date||!m)return{date:date,time:time,changed:false};var hour=Number(m[1]),minute=Number(m[2]),dayOffset=0;if(minute>10){hour+=1;if(hour===24){hour=0;dayOffset=1}}var aligned={date:dayOffset?addDays(date,dayOffset):date,time:String(hour).padStart(2,"0")+":10"};aligned.changed=aligned.date!==date||aligned.time!==time;return aligned}
  function urls(row){if(Array.isArray(row.images)&&row.images.length)return row.images;try{var a=JSON.parse(row.images_json||"[]");if(Array.isArray(a)&&a.length)return a}catch(e){}return Array.from({length:10},function(_,i){var u=clean(row["image_"+(i+1)+"_url"]);return u?{delivery_url:u,order:i+1}:null}).filter(Boolean)}
  function id(row){return clean(row.carousel_id||row.row_number)}
  function copyState(row){return clean(row.copy_review_status).toUpperCase()}
  function reviewWarning(row){return clean(row.error_message).toUpperCase().startsWith("COPY REVIEW REQUIRED")}
  function stalePublishing(row){if(clean(row.status).toLowerCase()!=="publishing")return false;var m=clean(row.publishing_lock).match(/(20\d\d-\d\d-\d\dT[^\s]+)$/),stamp=m&&Date.parse(m[1]);return!!stamp&&Date.now()-stamp>15*60*1000}
  function easternMinuteNow(){var p=new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date()),m={};p.forEach(function(x){m[x.type]=x.value});return Date.UTC(Number(m.year),Number(m.month)-1,Number(m.day),Number(m.hour),Number(m.minute))/60000}
  function scheduledMinute(row){var d=isoDate(row.scheduled_date),t=isoTime(row.scheduled_time),m=(d+"T"+t).match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);return m?Date.UTC(Number(m[1]),Number(m[2])-1,Number(m[3]),Number(m[4]),Number(m[5]))/60000:NaN}
  function publishReady(row){var approval=clean(row.approval_status).toUpperCase(),review=copyState(row);return approval==="APPROVED"&&["PASS","HUMAN_EDITED"].includes(review)&&(review==="HUMAN_EDITED"||Number(row.quality_score||0)>=92)}
  function missingPlatform(row){return truthy(row.post_to_instagram)&&!clean(row.instagram_post_id)||truthy(row.post_to_facebook)&&!clean(row.facebook_post_id)}
  function platformComplete(row){return !missingPlatform(row)&&(truthy(row.post_to_instagram)||truthy(row.post_to_facebook))}
  function pastDue(row){if(!publishReady(row)||!missingPlatform(row))return false;var due=scheduledMinute(row);return Number.isFinite(due)&&easternMinuteNow()-due>10}
  function bucket(row){var s=clean(row.status).toLowerCase(),a=clean(row.approval_status||row.copy_review_status).toUpperCase();if(pastDue(row)||stalePublishing(row)||["failed","partial","error","recovery_required"].includes(s)||clean(row.error_message)&&s!=="draft"&&!reviewWarning(row))return"failed";if(s==="published"&&platformComplete(row)||platformComplete(row))return"published";if(["scheduled","publishing","ready"].includes(s)&&["APPROVED","PASS","FINAL","HUMAN_EDITED"].some(function(x){return a.includes(x)}))return"upcoming";return"review"}
  function status(row){var b=bucket(row),c=copyState(row),low=c==="PASS"&&Number(row.quality_score||0)<92;return b==="published"?["Published","live"]:pastDue(row)?["Past due — not posted","error"]:b==="failed"?[clean(row.status)||"Attention","error"]:b==="upcoming"?[clean(row.status)||"Scheduled","scheduled"]:c==="PENDING_LOCAL_REVIEW"||!c?["AI reviewing","pending"]:c==="REVISE"||low?["Needs rewrite","error"]:c==="HUMAN_EDITED"?["Edited — ready to approve","scheduled"]:[c==="PASS"?"Copy ready":"Needs review","pending"]}
  function generationMessage(row){var c=copyState(row),score=clean(row.quality_score),s=clean(row.status).toLowerCase();if(isGuestReview(row)&&c==="HUMAN_EDITED"&&bucket(row)==="review")return"Guest Notes captions are ready to review.";if(state.recoveryActive&&s==="publishing")return"The publisher is working on the missing platform. This panel is checking the saved post IDs automatically.";if(state.recoveryActive)return"Recovery was accepted and is waiting for the publisher. If the immediate handoff is unavailable, the hourly publishing check will pick it up.";if(pastDue(row))return"The scheduled time passed without a saved platform post ID. Safe recovery is available after the system checks for an active lock and unfinished platform uploads.";if(c==="PENDING_LOCAL_REVIEW"||!c)return"Local writer and repair editor are working now. This view refreshes automatically.";if(c==="REVISE")return"The editor found issues that still need a rewrite. You can regenerate or edit the copy yourself.";if(c==="PASS"&&Number(row.quality_score||0)<92)return"This legacy draft scored "+(score||"below 92")+". Regenerate it with the improved two-pass editor, or revise it yourself.";if(c==="HUMAN_EDITED"&&clean(row.approval_status).toUpperCase()==="APPROVED")return"Your manual edits are approved and will be preserved for publishing.";if(c==="HUMAN_EDITED")return"Your manual edits are saved. Review them, then approve when ready.";if(c==="PASS")return"Two-pass local review complete"+(score?" with a quality score of "+score:" ")+".";return clean(row.caption_generation_status)||"Copy review is required before scheduling."}
  function platformState(row,label,selected,postId){var stateLabel=!selected?"Not selected":postId?"Published":clean(row.status).toLowerCase()==="publishing"?"Publishing":"Waiting";var tone=postId?"done":!selected?"muted":"working";return '<span class="platformProgress" data-tone="'+tone+'"><strong>'+label+'</strong><small>'+stateLabel+'</small></span>'}
  function publishingProgress(row){if(!state.recoveryActive&&clean(row.status).toLowerCase()!=="publishing"&&!pastDue(row)&&bucket(row)!=="failed")return"";return '<section class="publishingProgress" aria-live="polite"><div><strong>Publishing recovery</strong><span>Only platforms without a saved post ID are eligible.</span></div><div class="platformProgressList">'+platformState(row,"Instagram",truthy(row.post_to_instagram),clean(row.instagram_post_id))+platformState(row,"Facebook",truthy(row.post_to_facebook),clean(row.facebook_post_id))+'</div></section>'}
  function demoRows(){return[{carousel_id:"CAR-DEMO-24",featured_birds:"Rufous Motmot",carousel_title:"Rufous Motmot: A Closer Look",scheduled_date:"10/15/2026",scheduled_time:"7:00 AM",status:"Needs Review",copy_review_status:"PASS",approval_status:"NEEDS_REVIEW",quality_score:85,caption:"Meet the Rufous Motmot through this three-slide visual story from Mindo, Ecuador. Each image offers another way to look closely at the featured bird while keeping the submitted visual details at the center of the story. Swipe through the complete carousel, choose the frame that stands out to you, and save the post for another look. Follow Mindo Bird Watching for more bird-focused visual stories from Ecuador.",instagram_hashtags:"#mindobirdwatching #mindo #ecuador #RufousMotmot #BirdingEcuador",facebook_caption:"A closer look at the Rufous Motmot through three submitted images from Mindo, Ecuador. This carousel keeps the focus on the photographs and educational artwork provided for the post. Browse the complete set, tell us which slide caught your attention, and follow Mindo Bird Watching for more visual stories featuring birds from Ecuador.",facebook_hashtags:"#mindobirdwatching #RufousMotmot #EcuadorBirds",reddit_title:"Rufous Motmot from Mindo, Ecuador — three images",reddit_caption:"Sharing a three-image carousel featuring the Rufous Motmot from Mindo, Ecuador. The set brings the submitted photographs and educational visuals together without adding details that were not supplied with the images. Which slide stands out most to you?",reddit_hashtags:"#RufousMotmot #BirdPhotography #Ecuador",image_1_url:"https://res.cloudinary.com/dd25hpdx3/image/upload/c_fill,g_auto,h_1350,w_1080,q_auto/sample.jpg",image_2_url:"https://res.cloudinary.com/dd25hpdx3/image/upload/c_pad,b_rgb:f7f4e8,h_1350,w_1080,q_auto/sample.jpg",image_3_url:"https://res.cloudinary.com/dd25hpdx3/image/upload/c_pad,b_rgb:f7f4e8,h_1350,w_1080,q_auto/sample.jpg",post_to_instagram:true,post_to_facebook:true}]}
  async function api(action,payload){
    var response,data;
    try{
      response=await fetch(API,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(Object.assign({action:action},payload||{})),signal:AbortSignal.timeout(50000)});
      data=await response.json();
    }catch(error){
      var signIn=response&&(response.redirected||[401,403].includes(response.status));
      var message=signIn
        ?"Your admin session needs to be refreshed. Sign in in another tab to keep your selections here."
        :"Carousel Studio could not confirm the save"+(response?" (HTTP "+response.status+")":"")+". Your selections are still here.";
      var requestError=new Error(message);
      requestError.saveOutcomeUnknown=!signIn;
      throw requestError;
    }
    if(!response.ok||data.ok===false){
      var requestError=new Error(data.message||"Carousel request failed.");
      requestError.saveOutcomeUnknown=response.status>=500;
      throw requestError;
    }
    return data;
  }
  async function findSavedGuestDraft(reviewId){
    try{
      var key="CAR-GUEST-"+reviewId;
      var response=await fetch(API+"?query="+encodeURIComponent(key)+"&limit=3",{cache:"no-store",signal:AbortSignal.timeout(10000)});
      if(!response.ok)return null;
      var result=await response.json();
      return (result.carousels||[]).find(function(row){return row.carousel_id===key})||null;
    }catch(error){return null}
  }
  async function load(){$("queueStatus").textContent="Loading carousels…";try{if(demo)state.rows=demoRows();else{var r=await fetch(API+"?limit=150",{cache:"no-store"}),d=await r.json();if(!r.ok)throw new Error(d.message||"Unable to load carousels.");state.rows=(d.carousels||[]).map(guestReviewDraft)}$("queueStatus").textContent="Live queue updated · "+state.rows.length+" carousels";render();if(pendingOpenId){var openId=pendingOpenId;pendingOpenId="";openReview(openId)}}catch(e){$("queueStatus").dataset.tone="error";$("queueStatus").textContent=e.message;state.rows=[];render()}}
  function counts(){var c={review:0,upcoming:0,published:0,failed:0};state.rows.forEach(function(r){c[bucket(r)]++});Object.keys(c).forEach(function(k){var cap=k[0].toUpperCase()+k.slice(1);var el=$("count"+cap);if(el)el.textContent=c[k]});$("countAll").textContent=state.rows.length;$("statReview").textContent=c.review;$("statUpcoming").textContent=c.upcoming;$("statPublished").textContent=c.published;$("statAttention").textContent=c.failed}
  function card(row){var imgs=urls(row),st=status(row),cover=imgs[0]&&clean(imgs[0].delivery_url||imgs[0].url||imgs[0]),c=copyState(row),score=c==="HUMAN_EDITED"?"Human edited":row.quality_score?"Quality "+esc(row.quality_score):c==="PENDING_LOCAL_REVIEW"||!c?"Two-pass review running…":"Not scored";return '<article class="reelCard carouselCard"><div class="carouselCover">'+(cover?'<img src="'+esc(cover)+'" alt="" loading="lazy" />':'')+'<span class="slideStack">'+imgs.length+' slides</span></div><div class="reelBody"><header class="reelHeader"><div><h3>'+esc(row.carousel_title||row.featured_birds||"Copy generating…")+'</h3><span class="reelId">'+esc(row.featured_birds||"")+' · #'+esc(id(row))+'</span></div><span class="statusBadge" data-tone="'+st[1]+'">'+esc(st[0])+'</span></header><div class="reelSummary"><div class="scheduleLine">'+esc([row.scheduled_date,row.scheduled_time].filter(Boolean).join(" · "))+' ET</div><p class="descriptionClamp">'+esc(row.caption||generationMessage(row))+'</p><div class="platformRow"><span class="platformPill">IG</span>'+(truthy(row.post_to_facebook)?'<span class="platformPill">FB</span>':'')+'<span class="platformPill">Reddit copy</span></div></div><footer class="reelFooter"><span class="qualityScore">'+score+'</span><button class="smallButton primary" data-review="'+esc(id(row))+'">Review & copy</button></footer></div></article>'}
  function render(){counts();document.querySelectorAll(".statusTab").forEach(function(b){b.classList.toggle("isActive",b.dataset.status===state.activeStatus)});var q=clean(state.query).toLowerCase(),rows=state.rows.filter(function(r){return(state.activeStatus==="all"||bucket(r)===state.activeStatus)&&(!q||[id(r),r.featured_birds,r.carousel_title,r.carousel_description,r.caption,r.reddit_title].join(" ").toLowerCase().includes(q))});$("carouselGrid").innerHTML=rows.length?rows.map(card).join(""):'<div class="emptyState"><div><strong>No carousels here</strong>Add a carousel or choose another status.</div></div>'}
  function dimensions(file){return new Promise(function(resolve){var img=new Image(),u=URL.createObjectURL(file);img.onload=function(){resolve({width:img.naturalWidth,height:img.naturalHeight,url:u})};img.onerror=function(){URL.revokeObjectURL(u);resolve({width:0,height:0,url:u})};img.src=u})}
  async function addFiles(files){var incoming=Array.from(files);var maximum=isGuestComposer()?3:10;if(state.slides.length+incoming.length>maximum){$("composerStatus").textContent="Choose at most "+maximum+" slides.";return}for(var i=0;i<incoming.length;i++){var f=incoming[i];if(!/^image\/(jpeg|png|webp)$/.test(f.type)||f.size>12*1024*1024){alert(f.name+" must be JPG, PNG, or WebP and no larger than 12 MB.");continue}var d=await dimensions(f),xray=/x[-_ ]?ray/i.test(f.name),graphic=isGuestComposer()||xray||/sticky|graphic|infographic|notes/i.test(f.name);state.slides.push({file:f,preview:d.url,width:d.width,height:d.height,fit:graphic?"fit":"fill",gravity:graphic?"center":"auto",type:xray?"xray":graphic?"infographic":"photo"})}renderSlides()}
  function guideMarkup(){return '<span class="editorialSafeGuide" aria-hidden="true"><em>Text safe area</em></span><span class="profileCropGuide" aria-hidden="true"><em>Profile 3:4</em></span>'}
  function syncGuideClasses(root){if(!root)return;root.classList.toggle("showSafeGuide",state.showSafeGuide);root.classList.toggle("showProfileGuide",state.showProfileGuide)}
  function renderSlides(){var editor=$("slideEditor");editor.innerHTML=state.slides.map(function(s,i){var ratio=s.width&&s.height?(s.width/s.height).toFixed(3):"?",warn=s.width<1080||s.height<1350,position={auto:"50% 50%",center:"50% 50%",north:"50% 0%",south:"50% 100%",east:"100% 50%",west:"0% 50%"}[s.gravity]||"50% 50%",role=i===0?"Cover":"Slide "+(i+1);return '<article class="slideItem" data-index="'+i+'"><div class="slidePreview guideCanvas" data-fit="'+s.fit+'" style="--object-position:'+position+'"><img src="'+s.preview+'" alt="'+role+' preview" /><span class="slideRole">'+role+'</span>'+guideMarkup()+(warn?'<span class="slideWarning">Will upscale</span>':'')+'</div><div class="slideControls"><p class="fieldHint">'+esc(s.file.name)+' · '+s.width+'×'+s.height+' · '+ratio+'</p><div class="slideSelects"><label><span>Content type</span><select data-type><option value="photo"'+(s.type==="photo"?" selected":"")+'>Photograph</option><option value="infographic"'+(s.type==="infographic"?" selected":"")+'>Infographic / text</option><option value="xray"'+(s.type==="xray"?" selected":"")+'>X-ray / educational</option><option value="guest"'+(s.type==="guest"?" selected":"")+'>Guest</option><option value="other"'+(s.type==="other"?" selected":"")+'>Other</option></select></label><label><span>4:5 treatment</span><select data-fit><option value="fill"'+(s.fit==="fill"?" selected":"")+'>Fill canvas</option><option value="fit"'+(s.fit==="fit"?" selected":"")+'>Fit with padding</option></select></label>'+(s.fit==="fill"?'<label><span>Crop focus</span><select data-gravity><option value="auto"'+(s.gravity==="auto"?" selected":"")+'>Center (default)</option><option value="center"'+(s.gravity==="center"?" selected":"")+'>Center</option><option value="north"'+(s.gravity==="north"?" selected":"")+'>Top</option><option value="south"'+(s.gravity==="south"?" selected":"")+'>Bottom</option><option value="west"'+(s.gravity==="west"?" selected":"")+'>Left</option><option value="east"'+(s.gravity==="east"?" selected":"")+'>Right</option></select></label>':'')+'</div>'+(s.fit==="fill"&&s.gravity==="auto"?'<p class="cropNote">Default focus uses the center; the review screen shows the exact processed crop.</p>':'')+'<div class="slideControlRow"><button type="button" class="dragHandle" draggable="true" data-drag-handle aria-label="Drag '+role+' to reorder">⋮⋮ Drag</button><button type="button" data-move="-1" aria-label="Move '+role+' left">←</button><button type="button" data-move="1" aria-label="Move '+role+' right">→</button><button type="button" class="removeSlide" data-remove>Remove</button></div></div></article>'}).join("");syncGuideClasses(editor)}
  function move(i,delta){var j=i+delta;if(j<0||j>=state.slides.length)return;var x=state.slides.splice(i,1)[0];state.slides.splice(j,0,x);renderSlides();$("composerStatus").textContent="Slide order updated. "+(state.slides[0]?state.slides[0].file.name+" is now the cover.":"")}
  async function uploadFiles(files,progress,cache){
    var list=Array.from(files),images=[];
    for(var i=0;i<list.length;i++){
      if(cache&&cache.has(list[i])){
        images.push(Object.assign({},cache.get(list[i]),{order:i+1}));
        continue;
      }
      if(progress)progress(i+1,list.length);
      var fd=new FormData();fd.append("action","upload_images");fd.append("images",list[i],list[i].name);var r;try{r=await fetch(API,{method:"POST",body:fd,signal:AbortSignal.timeout(95000)})}catch(e){throw new Error("Connection interrupted while uploading slide "+(i+1)+" of "+list.length+". Keep this window open; the carousel has not been submitted.")}var d;try{d=await r.json()}catch(e){throw new Error("Slide "+(i+1)+": the upload service returned an unreadable response (HTTP "+r.status+"). The carousel has not been submitted.")}if(!r.ok||d.ok===false)throw new Error("Slide "+(i+1)+" of "+list.length+": "+(d.message||"Image upload failed."));if(!Array.isArray(d.images)||d.images.length!==1)throw new Error("Slide "+(i+1)+": incomplete upload response. The carousel has not been submitted.");if(cache)cache.set(list[i],d.images[0]);
      images.push(Object.assign({},d.images[0],{order:i+1}));
    }
    return images;
  }
  var uploadedComposerFiles=new WeakMap();
  async function waitForCopy(key,attempt){await load();var row=state.rows.find(function(r){return id(r)===key});if(row&&!["","PENDING_LOCAL_REVIEW"].includes(copyState(row)))return;if(attempt<24)setTimeout(function(){waitForCopy(key,attempt+1)},5000)}
  async function submit(e){
    e.preventDefault();
    var guest=isGuestComposer(),reviewId=guest&&selectedGuestReview?selectedGuestReview.id:"",highlight=guest?clean($("guestReviewHighlight").value):"",statusEl=$("composerStatus");
    if(guest&&!reviewId){statusEl.textContent="Choose a guest review.";return}
    if(!guest&&!clean($("birdName").value)){statusEl.textContent="Enter the carousel subject.";return}
    if(guest?state.slides.length!==3:state.slides.length<2||state.slides.length>10){
      statusEl.textContent=guest?"Choose exactly three Guest Review slides.":"Upload between 2 and 10 slides.";return
    }
    var slot=alignPublisherSlot($("scheduledDate").value,$("scheduledTime").value);
    if(!slot.date||!slot.time||scheduledMinute({scheduled_date:slot.date,scheduled_time:slot.time})<=easternMinuteNow()){
      statusEl.textContent="Choose a future Eastern date and time.";return
    }
    $("scheduledDate").value=slot.date;
    $("scheduledTime").value=slot.time;
    $("submitCarousel").disabled=true;
    $("carouselKind").disabled=true;
    statusEl.className="uploadProgress";
    try{
      statusEl.textContent=guest?"Uploading three slides and creating your review draft…":"Uploading slides and starting local copy generation…";
      var slides=state.slides.slice();
      var uploaded=demo?slides.map(function(s){return{original_url:s.preview}}):await uploadFiles(slides.map(function(s){return s.file}),function(index,total){
        statusEl.textContent="Uploading slide "+index+" of "+total+"…";
      },uploadedComposerFiles);
      var images=uploaded.map(function(img,i){
        var slide=slides[i];
        return {order:i+1,original_url:img.secure_url||img.original_url,fit_mode:slide.fit,crop_gravity:slide.gravity,content_type:slide.type,width:slide.width,height:slide.height,file_name:slide.file.name};
      });
      statusEl.textContent=guest?"Saving your Guest Review draft…":"Saving your carousel and starting copy generation…";
      var result;
      try{
        result=demo?null:await api("create_carousel",{mode:"review",timezone:"America/New_York",carousel:{guest_review_id:reviewId,carousel_description:highlight,featured_birds:$("birdName").value,location:"Mindo, Ecuador",scheduled_date:slot.date,scheduled_time:slot.time,post_to_instagram:true,post_to_facebook:true,images:images}});
      }catch(error){
        var saved=guest&&error.saveOutcomeUnknown?await findSavedGuestDraft(reviewId):null;
        if(!saved)throw error;
        result={carousel:saved};
      }
      var key=result&&result.carousel&&result.carousel.carousel_id;
      state.slides.forEach(function(slide){URL.revokeObjectURL(slide.preview)});
      state.slides=[];
      $("carouselForm").reset();
      setComposerKind(false);
      syncSubjectCount();
      setComposerSchedule();
      state.showSafeGuide=true;
      state.showProfileGuide=false;
      renderSlides();
      closeComposer();
      state.activeStatus="review";
      await load();
      if(key&&guest)openReview(key);
      if(key&&!guest)waitForCopy(key,0);
    }catch(error){statusEl.textContent=error.message}
    finally{$("submitCarousel").disabled=false;$("carouselKind").disabled=false}
  }
  function setComposerSchedule(){delete $("scheduledTime").dataset.userEdited;loadReelSchedule();var slot=isGuestComposer()?guestSchedule():defaultSchedule();$("scheduledDate").min=today();$("scheduledDate").value=slot.date;$("scheduledTime").value=slot.time}
  function openComposer(){if(!$("scheduledDate").value||$("scheduledDate").value<today())setComposerSchedule();$("composerBackdrop").hidden=false;document.body.style.overflow="hidden"}function closeComposer(){$("composerBackdrop").hidden=true;document.body.style.overflow=""}
  var COPY_LIMITS={caption:{label:"Instagram caption",min:50,max:120},facebook_caption:{label:"Facebook caption",min:50,max:140},reddit_caption:{label:"Reddit body",min:35,max:120}};
  function copyWordCount(value){return clean(value).split(/\s+/).filter(Boolean).length}
  function copyLengthErrors(edits){return Object.keys(COPY_LIMITS).map(function(field){var rule=COPY_LIMITS[field],count=copyWordCount(edits[field]);return count<rule.min||count>rule.max?{field:field,message:rule.label+" has "+count+" words; it needs "+rule.min+"–"+rule.max+" words."}:null}).filter(Boolean)}
  function copyField(label,field,value,kind){var rule=COPY_LIMITS[field],hintId="copy-count-"+field,described=rule?' aria-describedby="'+hintId+'"':"",tag=kind==="input"?'<input data-field="'+field+'" value="'+esc(value||"")+'" />':'<textarea data-field="'+field+'"'+described+'>'+esc(value||"")+'</textarea>',count=rule?'<small class="copyCount" id="'+hintId+'" data-copy-count="'+field+'"></small>':"";return '<label class="copyField platformCopy"><span>'+label+' <button type="button" class="copyButton" data-copy="'+field+'">Copy</button></span>'+tag+count+'</label>'}
  function syncCopyCounts(){var content=$("reviewContent");if(!content)return;content.querySelectorAll("[data-copy-count]").forEach(function(hint){var field=hint.dataset.copyCount,rule=COPY_LIMITS[field],input=content.querySelector('[data-field="'+field+'"]');if(!input)return;var count=copyWordCount(input.value),valid=count>=rule.min&&count<=rule.max;hint.textContent=count+" words · "+rule.min+"–"+rule.max+" required";hint.dataset.valid=String(valid);input.setAttribute("aria-invalid",String(!valid))})}
  function showCopyLengthErrors(errors){var content=$("reviewContent"),box=content.querySelector(".copyValidationStatus");if(!box){box=document.createElement("div");box.className="copyValidationStatus warningBox";box.setAttribute("role","alert");content.prepend(box)}box.textContent=errors.map(function(e){return e.message}).join(" ")+" Edit the captions below or regenerate the copy. Your draft has not been approved.";var field=content.querySelector('[data-field="'+errors[0].field+'"]');if(field){field.focus();field.scrollIntoView({block:"center",behavior:"smooth"})}syncCopyCounts()}
  function syncSubjectCount(){var input=$("birdName"),hint=$("subjectCount");if(input&&hint)hint.textContent=input.value.length+" / "+input.maxLength+" characters · subject only, not the finished caption"}
  function mayReplace(row){return bucket(row)!=="published"&&!row.instagram_post_id&&!row.facebook_post_id}
  function reviewHtml(row){var imgs=state.reviewImages||urls(row),replace=mayReplace(row),c=copyState(row),tone=c==="PASS"||c==="HUMAN_EDITED"?"ready":c==="REVISE"?"warning":"working",quality=c==="HUMAN_EDITED"?"Human edited":row.quality_score||"Not scored yet";return '<div class="generationBanner" data-tone="'+tone+'"><strong>'+esc(status(row)[0])+'</strong><span>'+esc(generationMessage(row))+'</span>'+(row.reviewer_notes?'<small>'+esc(row.reviewer_notes)+'</small>':'')+'</div><section class="reviewPreview"><div class="reviewPreviewHeader"><div><strong>Published-output preview</strong><span>Exact 1080 × 1350 crops in posting order.'+(replace?' Drag a slide or use the arrows to change the order; the first slide is the cover. Copy will not regenerate.':' Published slides are locked.')+'</span></div><label><input type="checkbox" data-review-guide="safe"'+(state.showSafeGuide?' checked':'')+' /> Text safe area</label><label><input type="checkbox" data-review-guide="profile"'+(state.showProfileGuide?' checked':'')+' /> Profile 3:4 check</label></div><div class="carouselReviewStrip guideCanvasGroup">'+imgs.map(function(x,i){var role=i===0?'Cover':'Slide '+(i+1);return'<article class="reviewSlideCard" data-review-index="'+i+'"><figure class="reviewSlideFrame guideCanvas"><img src="'+esc(x.delivery_url||x.url||x)+'" alt="'+(i===0?'Carousel cover':'Carousel slide '+(i+1))+'" /><figcaption>'+role+'</figcaption>'+guideMarkup()+'</figure>'+(replace?'<div class="reviewSlideControls"><button type="button" class="reviewDragHandle" draggable="true" data-review-drag aria-label="Drag '+role+' to reorder">⋮⋮ Drag</button><button type="button" data-review-move="-1" aria-label="Move '+role+' left"'+(i===0?' disabled':'')+'>←</button><button type="button" data-review-move="1" aria-label="Move '+role+' right"'+(i===imgs.length-1?' disabled':'')+'>→</button></div><button type="button" class="replaceImageButton" data-replace-image="'+i+'">Replace image</button>':'')+'</article>'}).join("")+'</div></section><div class="reviewMeta"><article><small>Scheduled</small><strong>'+esc([row.scheduled_date,row.scheduled_time].filter(Boolean).join(" · "))+' ET</strong></article><article><small>Slides</small><strong>'+imgs.length+'</strong></article><article><small>Copy validation</small><strong>'+esc(quality)+'</strong></article></div><div class="scheduleFields scheduleFieldsTop"><label class="copyField"><span>Scheduled date</span><input type="date" min="'+today()+'" data-field="scheduled_date" value="'+isoDate(row.scheduled_date)+'" /></label><label class="copyField"><span>Scheduled time (ET)</span><input type="time" step="3600" data-field="scheduled_time" value="'+isoTime(row.scheduled_time)+'" /></label><small class="scheduleCadenceNote">Carousels publish hourly at :10. Other times move forward to the next :10 pass when saved.</small></div>'+copyField("Carousel title","carousel_title",row.carousel_title,"input")+'<section class="platformCopyGroup"><h3>Instagram</h3>'+copyField("Caption","caption",row.caption)+copyField("Hashtags","instagram_hashtags",row.instagram_hashtags)+'</section><section class="platformCopyGroup"><h3>Facebook</h3>'+copyField("Caption","facebook_caption",row.facebook_caption)+copyField("Hashtags","facebook_hashtags",row.facebook_hashtags)+'</section><section class="platformCopyGroup"><h3>Reddit copy package</h3>'+copyField("Post title","reddit_title",row.reddit_title,"input")+copyField("Post body","reddit_caption",row.reddit_caption)+copyField("Hashtags","reddit_hashtags",row.reddit_hashtags)+'</section><fieldset class="reviewDestinations"><legend>Publish automatically when approved</legend><label><input type="checkbox" data-field="post_to_instagram"'+(truthy(row.post_to_instagram)?" checked":"")+' /> Instagram</label><label><input type="checkbox" data-field="post_to_facebook"'+(truthy(row.post_to_facebook)?" checked":"")+' /> Facebook</label><span>Reddit remains copy-only.</span></fieldset>'+(row.error_message?'<div class="warningBox">'+esc(row.error_message)+'</div>':'')}
  function reviewActions(row){var b=bucket(row),c=copyState(row),passed=c==="PASS"&&Number(row.quality_score||0)>=92,generating=c==="PENDING_LOCAL_REVIEW"||!c,disabled=state.actionBusy?' disabled':'',links=row.instagram_permalink?'<a class="button buttonGhost" target="_blank" rel="noopener" href="'+esc(row.instagram_permalink)+'">Open Instagram</a>':'';if(row.facebook_permalink)links+='<a class="button buttonGhost" target="_blank" rel="noopener" href="'+esc(row.facebook_permalink)+'">Open Facebook</a>';var editable=b!=="published"&&!state.recoveryActive?'<button class="button buttonGhost" data-action="save"'+disabled+'>Save edits</button>':'';var regenerate=!isGuestReview(row)&&mayReplace(row)&&!generating&&!state.recoveryActive?'<button class="button buttonGhost" data-action="regenerate"'+disabled+'>Regenerate copy</button>':'';var approve=b==="review"&&(passed||c==="HUMAN_EDITED")?'<button class="button buttonPrimary" data-action="approve"'+disabled+'>Approve & schedule</button>':'';var pending=b==="review"&&generating?'<button class="button buttonPrimary" disabled>AI review in progress</button>':'';var retry=b==="failed"?'<button class="button buttonPrimary" data-action="retry"'+(state.recoveryActive||state.actionBusy?' disabled':'')+'>'+(state.recoveryActive?'Recovery running…':'Recover missing platform')+'</button>':'';return links+editable+regenerate+approve+pending+retry}
  function renderReview(preserveScroll){if(!state.selected)return;var content=$("reviewContent"),top=preserveScroll?content.scrollTop:0;content.innerHTML=reviewHtml(state.selected);syncCopyCounts();var schedule=content.querySelector(".scheduleFieldsTop");if(schedule){schedule.insertAdjacentHTML("beforeend",'<div class="scheduleSaveRow"><button type="button" class="button buttonPrimary" data-save-schedule'+(state.actionBusy?' disabled':'')+'>Save date &amp; time</button><span role="status" aria-live="polite">'+esc(state.scheduleNotice||"Changes are not saved until you use this button.")+'</span></div>');var scheduleButton=schedule.querySelector("[data-save-schedule]");if(scheduleButton)scheduleButton.onclick=function(){act("schedule")}}var progress=publishingProgress(state.selected);if(progress)content.insertAdjacentHTML("afterbegin",progress);syncGuideClasses(content.querySelector(".guideCanvasGroup"));$("reviewActions").innerHTML=reviewActions(state.selected);if(preserveScroll)content.scrollTop=top}
  function stopReviewPolling(){if(state.reviewTimer)clearInterval(state.reviewTimer);state.reviewTimer=null;state.reviewPolls=0;state.pollMode=""}
  async function refreshSelected(){if(!state.selected)return;var key=id(state.selected);try{var r=await fetch(API+"?limit=150",{cache:"no-store"}),d=await r.json();if(!r.ok)throw new Error(d.message||"Unable to refresh carousel.");state.rows=(d.carousels||[]).map(guestReviewDraft);var row=state.rows.find(function(x){return id(x)===key});if(row){state.selected=row;state.reviewImages=urls(row).map(function(x){return typeof x==="string"?x:Object.assign({},x)});render();renderReview(true)}state.reviewPolls++;if(state.pollMode==="recovery"){var finished=!row||bucket(row)==="published"||["partial","failed","error","recovery_required"].includes(clean(row.status).toLowerCase())||state.reviewPolls>=45;if(finished){state.recoveryActive=false;stopReviewPolling();if(row)renderReview(true)}}else if(!row||!["","PENDING_LOCAL_REVIEW"].includes(copyState(row))||state.reviewPolls>=24)stopReviewPolling()}catch(e){state.recoveryActive=false;stopReviewPolling();if(state.selected)renderReview(true)}}
  function startReviewPolling(){stopReviewPolling();if(!state.selected||!["","PENDING_LOCAL_REVIEW"].includes(copyState(state.selected)))return;state.pollMode="review";state.reviewTimer=setInterval(refreshSelected,5000)}
  function startRecoveryPolling(){stopReviewPolling();state.recoveryActive=true;state.pollMode="recovery";state.reviewTimer=setInterval(refreshSelected,4000)}
  function openReview(key){state.selected=state.rows.find(function(r){return id(r)===key});if(!state.selected)return;state.recoveryActive=false;state.actionBusy=false;state.scheduleNotice="";state.reviewImages=urls(state.selected).map(function(x){return typeof x==="string"?x:Object.assign({},x)});renderReview(false);$("reviewBackdrop").hidden=false;document.body.style.overflow="hidden";startReviewPolling()}
  function closeReview(){stopReviewPolling();state.recoveryActive=false;state.actionBusy=false;$("reviewBackdrop").hidden=true;document.body.style.overflow="";state.selected=null;state.reviewImages=null;state.reviewDraggedIndex=null;state.replaceIndex=null}
  function originalUrl(image){var u=clean(typeof image==="string"?image:image.original_url||image.secure_url||image.delivery_url||image.url);return u.replace(/\/upload\/(?:c_fill,g_[^/]+|c_pad,b_rgb:f7f4e8),h_1350,w_1080,q_auto(?:,f_auto)?\//,"/upload/")}
  function keepReviewEdits(){if(!state.selected)return;var edits=currentEdits();Object.keys(edits).forEach(function(key){state.selected[key]=edits[key]})}
  function orderedReviewImages(){return(state.reviewImages||[]).map(function(x,i){var item=typeof x==="string"?{}:Object.assign({},x),base=originalUrl(x);item.order=i+1;item.original_url=base;delete item.url;if(!item.fit_mode)item.fit_mode="fill";if(!item.crop_gravity)item.crop_gravity=item.fit_mode==="fit"?"center":"auto";if(!item.content_type)item.content_type="photo";return item})}
  async function reorderReview(from,to){if(!state.selected||!mayReplace(state.selected)||from===to||from<0||to<0||from>=state.reviewImages.length||to>=state.reviewImages.length)return;keepReviewEdits();var before=state.reviewImages.slice(),item=state.reviewImages.splice(from,1)[0];state.reviewImages.splice(to,0,item);renderReview(true);var banner=$("reviewContent").querySelector(".generationBanner");if(banner){banner.dataset.tone="working";banner.innerHTML="<strong>Saving slide order…</strong><span>Slide "+(from+1)+" moved to position "+(to+1)+". Your captions and schedule are unchanged.</span>"}try{var images=orderedReviewImages();if(demo){state.selected.images=images}else await api("update_carousel_images",{carousel_id:id(state.selected),images:images});state.reviewImages=images;state.selected.images=images;render();renderReview(true);banner=$("reviewContent").querySelector(".generationBanner");if(banner){banner.dataset.tone="ready";banner.innerHTML="<strong>Slide order saved</strong><span>"+(to===0?"The selected image is now the cover. ":"")+"Your title, captions, hashtags, quality score, approval, date, and time were kept unchanged.</span>"}}catch(e){state.reviewImages=before;renderReview(true);alert(e.message)}}
  async function replaceImage(file){if(!state.selected||state.replaceIndex===null)return;if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>12*1024*1024){alert("Choose a JPG, PNG, or WebP image no larger than 12 MB.");return}var index=state.replaceIndex,row=state.selected,current=state.reviewImages||urls(row);if(index<0||index>=current.length||!mayReplace(row))return;var banner=$("reviewContent").querySelector(".generationBanner");if(banner){banner.dataset.tone="working";banner.innerHTML="<strong>Replacing slide "+(index+1)+"…</strong><span>Uploading the new image and rebuilding the exact 4:5 preview.</span>"}try{var d=await dimensions(file),uploaded=(await uploadFiles([file]))[0],images=current.map(function(x,i){var item=typeof x==="string"?{}:Object.assign({},x),base=originalUrl(x);item.order=i+1;item.original_url=base;delete item.url;if(!item.fit_mode)item.fit_mode="fill";if(!item.crop_gravity)item.crop_gravity=item.fit_mode==="fit"?"center":"auto";if(!item.content_type)item.content_type="photo";if(i===index){base=clean(uploaded.secure_url||uploaded.original_url);item.original_url=base;item.delivery_url=base;item.width=d.width;item.height=d.height;item.file_name=file.name}return item});if(demo)row.images=images;else await api("update_carousel_images",{carousel_id:id(row),images:images});state.replaceIndex=null;await refreshSelected();banner=$("reviewContent").querySelector(".generationBanner");if(banner){banner.dataset.tone="ready";banner.innerHTML="<strong>Image replaced</strong><span>Your title, captions, hashtags, quality score, approval, date, and time were kept unchanged. Choose Regenerate copy only if you want new wording.</span>"}}catch(e){alert(e.message);renderReview(true)}}
  function currentEdits(){var edits={};document.querySelectorAll("[data-field]").forEach(function(e){edits[e.dataset.field]=e.type==="checkbox"?e.checked:clean(e.value)});return edits}
  async function act(action){if(state.actionBusy||!state.selected)return;var payload={carousel_id:id(state.selected)},edits,updateResult,alignment;if(action==="save"||action==="approve"||action==="schedule"){var captured=currentEdits();if(action==="approve"){var lengthErrors=copyLengthErrors(captured);if(lengthErrors.length){showCopyLengthErrors(lengthErrors);return}}alignment=alignPublisherSlot(captured.scheduled_date,captured.scheduled_time);captured.scheduled_date=alignment.date;captured.scheduled_time=alignment.time;edits=action==="schedule"?{scheduled_date:captured.scheduled_date,scheduled_time:captured.scheduled_time}:captured;if(scheduledMinute({scheduled_date:edits.scheduled_date,scheduled_time:edits.scheduled_time})<=easternMinuteNow()){alert("Choose a future Eastern date and time. Today is available when the selected time has not passed.");return}var sameDay=state.rows.filter(function(r){return id(r)!==payload.carousel_id&&isoDate(r.scheduled_date)===edits.scheduled_date&&bucket(r)!=="published"});if(sameDay.length&&!confirm("There "+(sameDay.length===1?"is already 1 carousel":"are already "+sameDay.length+" carousels")+" scheduled for this date. Continue?"))return}if(edits)state.selected=Object.assign({},state.selected,edits);state.actionBusy=true;state.scheduleNotice=action==="schedule"?alignment.changed?"Aligning to the next hourly :10 publishing pass…":"Saving…":"";renderReview(true);try{if(!demo){if(edits)updateResult=await api("update_carousel",{carousel_id:payload.carousel_id,edits:edits});if(action!=="save"&&action!=="schedule"){var result=await api(action+"_carousel",payload);if(action==="retry"){if(result.carousel)state.selected=Object.assign({},state.selected,result.carousel);state.actionBusy=false;startRecoveryPolling();renderReview(true);setTimeout(refreshSelected,1200);return}}}if(action==="schedule"){state.selected=Object.assign({},state.selected,updateResult&&updateResult.carousel||{},edits);state.rows=state.rows.map(function(row){return id(row)===payload.carousel_id?Object.assign({},row,state.selected):row});state.scheduleNotice="Saved for "+isoDate(edits.scheduled_date)+" at "+isoTime(edits.scheduled_time)+" ET"+(alignment.changed?" to match the publisher.":".");state.actionBusy=false;render();renderReview(true);return}closeReview();await load()}catch(e){state.actionBusy=false;state.recoveryActive=false;state.scheduleNotice="Not saved.";renderReview(true);alert(e.message)}finally{state.actionBusy=false}}
  async function copyValue(field,button){var el=document.querySelector('[data-field="'+field+'"]');if(!el)return;try{await navigator.clipboard.writeText(el.value);var old=button.textContent;button.textContent="Copied";setTimeout(function(){button.textContent=old},1200)}catch(e){el.focus();el.select();document.execCommand("copy")}}
  function bind(){
    $("scheduledTime").addEventListener("change",function(){this.dataset.userEdited="true"});
    $("scheduledDate").addEventListener("change",function(){if(!isGuestComposer()&&!$("scheduledTime").dataset.userEdited)$("scheduledTime").value=carouselDefaultTime(this.value);});$("openComposer").onclick=openComposer;
    $("guestReviewSearch").oninput=renderGuestReviewChoices;
    $("guestReviewSearch").onkeydown=function(event){if(event.key==="Enter")event.preventDefault()};
    $("guestReviewHighlight").oninput=refreshGuestCopy;
    $("changeGuestReview").onclick=function(){
      selectedGuestReview=null;
      $("guestReviewSearch").value="";
      $("guestReviewHighlight").value="";
      renderGuestReviewChoices();
      $("guestReviewSearch").focus();
    };
    $("carouselKind").onchange=function(){
      setComposerKind(true);
      setComposerSchedule();
      $("composerStatus").textContent="";
      if(isGuestComposer()){
        state.slides.forEach(function(slide){slide.fit="fit";slide.gravity="center"});
        renderSlides();
      }
    };
document.querySelectorAll("[data-close-composer]").forEach(function(x){x.onclick=closeComposer});document.querySelectorAll("[data-close-review]").forEach(function(x){x.onclick=closeReview});$("imageFiles").onchange=function(e){addFiles(e.target.files);e.target.value=""};$("replaceImageFile").onchange=function(e){var file=e.target.files&&e.target.files[0];e.target.value="";if(file)replaceImage(file)};$("showSafeGuide").onchange=function(e){state.showSafeGuide=e.target.checked;syncGuideClasses($("slideEditor"))};$("showProfileGuide").onchange=function(e){state.showProfileGuide=e.target.checked;syncGuideClasses($("slideEditor"))};$("slideEditor").onchange=function(e){var card=e.target.closest("[data-index]");if(!card)return;var s=state.slides[Number(card.dataset.index)];if(e.target.matches("[data-fit]"))s.fit=e.target.value;if(e.target.matches("[data-type]"))s.type=e.target.value;if(e.target.matches("[data-gravity]"))s.gravity=e.target.value;renderSlides()};$("slideEditor").onclick=function(e){var card=e.target.closest("[data-index]");if(!card)return;var i=Number(card.dataset.index);if(e.target.matches("[data-move]"))move(i,Number(e.target.dataset.move));if(e.target.matches("[data-remove]")){URL.revokeObjectURL(state.slides[i].preview);state.slides.splice(i,1);renderSlides()}};$("slideEditor").ondragstart=function(e){var handle=e.target.closest("[data-drag-handle]"),card=handle&&handle.closest("[data-index]");if(!card){e.preventDefault();return}state.draggedIndex=Number(card.dataset.index);card.classList.add("isDragging");e.dataTransfer.effectAllowed="move"};$("slideEditor").ondragover=function(e){var card=e.target.closest("[data-index]");if(card&&state.draggedIndex!==null){e.preventDefault();card.classList.add("isDropTarget")}};$("slideEditor").ondragleave=function(e){var card=e.target.closest("[data-index]");if(card)card.classList.remove("isDropTarget")};$("slideEditor").ondrop=function(e){var card=e.target.closest("[data-index]");if(!card||state.draggedIndex===null)return;e.preventDefault();var to=Number(card.dataset.index),from=state.draggedIndex;state.draggedIndex=null;if(from!==to){var item=state.slides.splice(from,1)[0];state.slides.splice(to,0,item);renderSlides();$("composerStatus").textContent="Slide order updated. "+(state.slides[0]?state.slides[0].file.name+" is now the cover.":"")}};$("slideEditor").ondragend=function(){state.draggedIndex=null;document.querySelectorAll(".slideItem").forEach(function(x){x.classList.remove("isDragging","isDropTarget")})};$("reviewContent").addEventListener("input",function(e){if(e.target.matches("[data-field]")){syncCopyCounts();var notice=$("reviewContent").querySelector(".copyValidationStatus");if(notice)notice.remove()}});$("birdName").addEventListener("input",syncSubjectCount);syncSubjectCount();$("carouselForm").onsubmit=submit;$("searchInput").oninput=function(e){state.query=e.target.value;render()};$("refreshQueue").onclick=load;document.querySelectorAll(".statusTab").forEach(function(b){b.onclick=function(){state.activeStatus=b.dataset.status;render()}});$("carouselGrid").onclick=function(e){var b=e.target.closest("[data-review]");if(b)openReview(b.dataset.review)};$("reviewContent").onclick=function(e){var copy=e.target.closest("[data-copy]");if(copy)copyValue(copy.dataset.copy,copy);var replace=e.target.closest("[data-replace-image]");if(replace){state.replaceIndex=Number(replace.dataset.replaceImage);$("replaceImageFile").click()}var moveButton=e.target.closest("[data-review-move]");if(moveButton){var card=moveButton.closest("[data-review-index]"),from=Number(card.dataset.reviewIndex);reorderReview(from,from+Number(moveButton.dataset.reviewMove))}};$("reviewContent").ondragstart=function(e){var handle=e.target.closest("[data-review-drag]"),card=handle&&handle.closest("[data-review-index]");if(!card){e.preventDefault();return}state.reviewDraggedIndex=Number(card.dataset.reviewIndex);card.classList.add("isDragging");e.dataTransfer.effectAllowed="move"};$("reviewContent").ondragover=function(e){var card=e.target.closest("[data-review-index]");if(card&&state.reviewDraggedIndex!==null){e.preventDefault();card.classList.add("isDropTarget")}};$("reviewContent").ondragleave=function(e){var card=e.target.closest("[data-review-index]");if(card)card.classList.remove("isDropTarget")};$("reviewContent").ondrop=function(e){var card=e.target.closest("[data-review-index]");if(!card||state.reviewDraggedIndex===null)return;e.preventDefault();var from=state.reviewDraggedIndex,to=Number(card.dataset.reviewIndex);state.reviewDraggedIndex=null;reorderReview(from,to)};$("reviewContent").ondragend=function(){state.reviewDraggedIndex=null;document.querySelectorAll(".reviewSlideCard").forEach(function(x){x.classList.remove("isDragging","isDropTarget")})};$("reviewContent").onchange=function(e){if(!e.target.matches("[data-review-guide]"))return;var key=e.target.dataset.reviewGuide;if(key==="safe")state.showSafeGuide=e.target.checked;if(key==="profile")state.showProfileGuide=e.target.checked;syncGuideClasses($("reviewContent").querySelector(".guideCanvasGroup"))};$("reviewActions").onclick=function(e){var b=e.target.closest("[data-action]");if(b)act(b.dataset.action)}}
  function init(){var returnPath=clean(routeParams.get("return"));if(returnPath.indexOf("/media/")===0){$("backToMedia").href=returnPath;$("backToMedia").textContent=returnPath.includes("view=queue")?"← Back to queue":returnPath.includes("view=analytics")?"← Back to analytics":"← Back to calendar"}setComposerSchedule();bind();if(routeParams.get("kind")==="guest-review"){
      $("carouselKind").value="guest_review";
      setComposerKind(true);
      setComposerSchedule();
    }
    var initialComposerSlot=$("scheduledDate").value+"T"+$("scheduledTime").value;
    if(routeParams.get("new")==="1")openComposer();
    load().then(function(){
      if(isGuestComposer()&&$("scheduledDate").value+"T"+$("scheduledTime").value===initialComposerSlot)setComposerSchedule();
    })}if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();
