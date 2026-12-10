import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../functions/api/admin/carousels/index.js',import.meta.url),'utf8');
const {onRequestPost}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
const originalFetch=globalThis.fetch;
function request(){const form=new FormData();form.append('action','upload_images');form.append('images',new Blob(['image'],{type:'image/jpeg'}),'test.jpg');return new Request('https://admin.mindobirdwatching.com/api/admin/carousels',{method:'POST',headers:{origin:'https://admin.mindobirdwatching.com'},body:form})}
try{
 for(const [name,mock,status,fragment] of [
  ['network',async()=>{throw new TypeError('fetch failed')},503,'unavailable'],
  ['timeout',async()=>{throw new DOMException('timeout','TimeoutError')},504,'timed out'],
  ['server unavailable',async()=>Response.json({ok:false,message:'Primary media drive unavailable'},{status:503}),503,'Primary media drive unavailable'],
  ['invalid JSON',async()=>new Response('<html>bad gateway</html>',{status:502}),503,'unavailable']
 ]){globalThis.fetch=mock;const response=await onRequestPost({request:request(),env:{MBW_MEDIA_DELIVERY_KEY:'test-server-only-key'}});assert.equal(response.status,status,name);assert.equal(response.headers.get('access-control-allow-origin'),'https://admin.mindobirdwatching.com');assert.match((await response.json()).message,new RegExp(fragment));}
 const js=readFileSync(new URL('../admin/assets/js/carousel-studio.js',import.meta.url),'utf8');
 function composerFunction(name,fetch){
  const start=js.indexOf('  async function '+name+'(');
  const end=js.indexOf('\n  }',start)+4;
  return vm.runInNewContext(js.slice(start,end)+';'+name,{API:'https://example.test/upload',FormData,AbortSignal,fetch});
 }
 let calls=0;
 const progress=[];
 const upload=composerFunction('uploadFiles',async(url,options)=>{
  calls++;
  assert.equal(options.body.getAll('images').length,1);
  if(calls===2)return new Response('<html>bad gateway</html>',{status:502});
  return Response.json({ok:true,images:[{secure_url:'https://res.cloudinary.com/test/'+calls}]});
 });
 const files=[new File(['a'],'a.jpg',{type:'image/jpeg'}),new File(['b'],'b.jpg',{type:'image/jpeg'})],cache=new WeakMap();
 const report=(index,total)=>progress.push([index,total]);
 await assert.rejects(upload(files,report,cache),/Slide 2.*HTTP 502/);
 const images=await upload(files,report,cache);
 assert.equal(calls,3);
 assert.deepEqual(progress,[[1,2],[2,2],[2,2]]);
 assert.equal(images[0].order,1);
 assert.equal(images[1].order,2);
 assert.equal(images[0].secure_url,'https://res.cloudinary.com/test/1');
 const save=composerFunction('api',async()=>new Response('<!DOCTYPE html>',{status:502}));
 await assert.rejects(save('create_carousel',{}),error=>error.saveOutcomeUnknown&&/could not confirm the save \(HTTP 502\)/.test(error.message));
 const denied=await onRequestPost({request:new Request('https://mindobirdwatching.com/api/admin/carousels',{method:'POST',body:await request().formData()}),env:{MBW_MEDIA_DELIVERY_KEY:'test'}});assert.equal(denied.status,403);
 console.log('PASS: local upload error handling, same-origin upload boundary and slide ordering.');
}finally{globalThis.fetch=originalFetch}
