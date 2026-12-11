const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const p=JSON.parse(fs.readFileSync('n8n/social-performance-patches.json')),s=p['1aXsKx5WtUiHdEVC']['[REPORT] Build Dashboard Payload'].jsCode;
const block=s.slice(s.indexOf('const fbById ='),s.indexOf('const ytById ='));
const parse=new Function('fbRaw','fbDirectRaw','fbReelRaw','$getWorkflowStaticData','num','insightMap',block+';return fbById;');
const post=(id,target)=>({id,views:20,attachments:{data:[{target:{id:target}}]}});
test('Facebook attachment IDs link video receipts to Page post metrics exactly',()=>{const index=parse({data:[post('753092067877601_123','456')]},{},{},()=>({}),Number,()=>({}));assert.equal(index['456'].id,'753092067877601_123');assert.equal(index['456'].views,20);});
test('conflicting Facebook attachment targets remain ambiguous',()=>{const index=parse({data:[post('753092067877601_123','456'),post('753092067877601_124','456')]},{},{},()=>({}),Number,()=>({}));assert(!index['456']);});
