const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const root = 'n8n/reels-caption-parity/';
const candidate = {post_id:87,reel_description:'A morning birdwatching tour in Mindo, Ecuador. Request tour dates.',blurb:'Saved tour description.',instagram_caption_raw:'Saved caption',instagram_caption_final:'Saved caption\n\n#one #two #three #four #five',instagram_hashtags:'#one #two #three #four #five',youtube_title:'Saved title',tiktok_caption:'Saved TikTok text',x_caption:'Saved X text',admin_mode:'auto'};
for(const file of ['finalize-editorial-review.js','finalize-targeted-repair.js']) {
 for(const result of [{message:{content:'{"blurb":"unfinished"'},done_reason:'length'},{message:{content:''}},{error:{message:'request timeout'}},{message:{content:'{}'},done_reason:'length'}]) {
  const got=vm.runInNewContext('(function(){'+fs.readFileSync(root+file,'utf8')+'})()',{$json:result,$:()=>({item:{json:candidate}})}).json;
  for(const key of ['blurb','instagram_caption_raw','instagram_caption_final','instagram_hashtags','youtube_title','tiktok_caption','x_caption']) assert.equal(got[key],candidate[key],file+': '+key);
  assert.equal(got.status,'Draft');assert.equal(got.approval_status,'NEEDS_REVIEW');assert.equal(got.quality_score,0);assert.equal(got.copy_review_status,'HUMAN_REVIEW');assert.equal(got.approval_timestamp,'');
  assert(!got.local_validation_flags.includes('instagram_length'));assert(got.error_message.includes('Saved draft preserved'));
 }
}
for(const file of ['build-editorial-review.js','build-targeted-repair.js']) assert.match(fs.readFileSync(root+file,'utf8'),/num_predict: 4096/);
console.log('PASS: 8 truncated/empty/transport failure cases preserve copy and block approval, including auto mode; bounded reviewer budgets.');

// A complete response still undergoes factual checks; model PASS is advisory.
const review={featured_birds:[],activity_name:'Morning Birding',blurb:'A morning birdwatching tour in Mindo, Ecuador.',instagram_caption:'Planning a birding trip to Ecuador? Spend a morning in the Mindo cloud forest with a local guide. Share your travel dates to check tour availability and discuss a guided birdwatching tour. Use the link in bio to request your dates.',instagram_primary_hashtags:['EcuadorBirding','CloudForest'],youtube_title:'A Morning Birding in Mindo, Ecuador',tiktok_caption:'Planning a birding trip to Ecuador? Request guided tour dates in Mindo.',tiktok_primary_hashtags:['EcuadorBirding','CloudForest'],tiktok_additional_hashtags:['Birdwatching','EcuadorTravel','NeotropicalBirding','BirdingTours','CloudForestBirding'],x_caption:'Planning a birding trip to Ecuador? Request guided tour dates in Mindo.',x_hashtags:['Birding'],review_verdict:'PASS',review_notes:[]};
for(const file of ['finalize-editorial-review.js','finalize-targeted-repair.js']) {
 for(const invented of [false,true]) {
  const body={...review,instagram_caption:review.instagram_caption+(invented?' At dawn.':'')};
  const out=vm.runInNewContext('(function(){'+fs.readFileSync(root+file,'utf8')+'})()',{$json:{message:{content:JSON.stringify(body)},done_reason:'stop'},$:()=>({item:{json:{...candidate,location:'Mindo, Ecuador'}}})}).json;
  if(invented) {assert.equal(out.approval_status,'NEEDS_REVIEW');assert.match(out.local_validation_flags,/unsupported_details:dawn/);}
  else {assert.equal(out.local_validation_status,'PASS',out.local_validation_flags);assert.equal(out.approval_status,'APPROVED');}
 }
}
console.log('PASS: complete factual copy passes, unsupported dawn stays blocked despite model PASS.');
