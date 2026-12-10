const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),test=require('node:test');
const source=fs.readFileSync(__dirname+'/../admin/assets/js/carousel-studio.js','utf8');
function setup(){const captured={errors:null,requests:0,alerts:[]};const context={URLSearchParams,location:{search:'',hostname:'qa.invalid'},document:{readyState:'loading',addEventListener(){}},console,Intl,Date,alert:v=>captured.alerts.push(v),confirm:()=>true};vm.createContext(context);vm.runInContext(source.replace('  function init(){',`  globalThis.qa={copyWordCount,copyLengthErrors,copyField,guestReviewCopy,act,state}; showCopyLengthErrors=function(errors){globalThis.errors=errors}; renderReview=function(){}; currentEdits=function(){return globalThis.edits}; api=async function(){globalThis.requests++;throw new Error('Synthetic offline error')};\n  function init(){`),context);context.requests=0;return context;}
const words=n=>Array(n).fill('bird').join(' '),valid={caption:words(50),facebook_caption:words(50),reddit_caption:words(35),scheduled_date:'2099-11-10',scheduled_time:'09:00'};
for(const [field,min,max] of [['caption',50,120],['facebook_caption',50,140],['reddit_caption',35,120]]) for(const n of [0,min-1,min,max,max+1])test(field+' boundary '+n,()=>{const c=setup(),errors=c.qa.copyLengthErrors({...valid,[field]:words(n)});assert.equal(errors.some(e=>e.field===field),n<min||n>max);});
test('Whitespace handling matches backend word counting',()=>{const c=setup();assert.equal(c.qa.copyWordCount('  birds\n\n in\tMindo  '),3)});
test('Short subject is not a caption field',()=>{const c=setup();assert.equal(c.qa.copyLengthErrors({...valid,featured_birds:'Mindo tours'}).length,0)});
test('Caption field exposes accessible count hint',()=>{const c=setup();assert.match(c.qa.copyField('Caption','caption','Example'),/aria-describedby="copy-count-caption"/)});
test('Invalid approval performs no update or approval request',async()=>{const c=setup();c.qa.state.selected={carousel_id:'QA-ONLY'};c.edits={...valid,caption:words(49)};await c.qa.act('approve');assert.equal(c.requests,0);assert.match(c.errors[0].message,/49 words/);assert.equal(c.qa.state.actionBusy,false)});
test('Failed save keeps edited caption in local review state',async()=>{const c=setup();c.qa.state.selected={carousel_id:'QA-ONLY',caption:'Previous value'};c.edits={...valid,caption:words(60)};await c.qa.act('save');assert.equal(c.requests,1);assert.equal(c.qa.state.selected.caption,c.edits.caption);assert.equal(c.qa.state.actionBusy,false)});
test('Draft save remains allowed below approval minimum',async()=>{const c=setup();c.qa.state.selected={carousel_id:'QA-ONLY'};c.edits={...valid,caption:words(10)};await c.qa.act('save');assert.equal(c.requests,1);assert.equal(c.errors,undefined)});

test('Guest Review captions and hashtags meet the approval requirements',()=>{
 const {qa}=setup();
 for(const tour of ['Mindo Night Walk','Quest for Five Toucans','Half Day Tour']){
  for(const highlight of ['', 'Amazing', Array(90).fill('a').join(' ')]){
   const copy=qa.guestReviewCopy(tour,highlight);
   assert.equal(qa.copyLengthErrors(copy).length,0,tour);
   for(const [field,count] of [['instagram_hashtags',5],['facebook_hashtags',3],['reddit_hashtags',3]]){
    const tags=copy[field].trim().split(/\s+/);
    assert.equal(tags.length,count,field);
    assert.equal(new Set(tags).size,count,field);
    assert.ok(tags.every(tag=>/^#[A-Za-z0-9_]+$/.test(tag)),field);
   }
  }
 }
});
