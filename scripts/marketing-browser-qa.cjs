const {chromium}=require('playwright');
const fs=require('node:fs'), assert=require('node:assert/strict');
const base='https://admin.mindobirdwatching.com';
const html=fs.readFileSync('admin/marketing/index.html','utf8');
const snapshot=(type,n)=>({slot:'2026-12-'+type,month:'2026-12',asOf:'2027-01-0'+(type==='initial'?1:4)+'T12:15:00Z',guest:{Inquiries:n,Wins:4,'Win rate':4/n},feedCount:n,website:{sessions:55},ads:{spend:22},accounting:{amount_received:123},...Object.fromEntries(['first_touch_source','last_touch_source','source_type'].map(k=>[k,[{label:'Sample channel',Inquiries:n,Wins:4}]]))});
(async()=>{
 const browser=await chromium.launch(process.env.LOCAL_CHROME?{channel:'chrome'}:{});
 try {
 fs.mkdirSync('visual-report',{recursive:true});
 for(const width of [390,1440]){
 const page=await browser.newPage({viewport:{width,height:900},serviceWorkers:'block'});
 let entries=[],failed=false;
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',route=>{
  const u=new URL(route.request().url());
  if(u.origin!==base)return route.abort();
  if(u.pathname==='/marketing/')return route.fulfill({contentType:'text/html',body:html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,s=>s.includes('src="/marketing/history.js')?s:'').replace('id="content" class="hidden"','id="content"')});
  if(u.pathname==='/api/admin/growth-history')return route.fulfill({status:failed?502:200,json:{ok:!failed,entries}});
  if(['/marketing/history.js','/assets/css/site.css','/assets/css/admin.css'].includes(u.pathname)&&fs.existsSync('admin'+u.pathname))return route.fulfill({path:'admin'+u.pathname});
  return route.abort();
 });
 page.setDefaultTimeout(7000);
 await page.goto(base+'/marketing/');
 await page.click('#growthArchive summary');
 await page.getByText(/No saved months/).waitFor();
 entries=[snapshot('initial',10),snapshot('revised',12)];
 await page.click('#archiveRefresh');
 await page.getByText(/2 saved/).waitFor();
 assert.equal(await page.inputValue('#archiveSelected'),'2026-12-revised');
 assert.equal(await page.inputValue('#archiveCompare'),'2026-12-initial');
 assert.match(await page.innerText('#archiveOutput'),/20\.0%/);
 for(const key of ['results','first_touch_source','last_touch_source','source_type']){
  await page.selectOption('#archiveView',key);
  const panel=page.locator('#growthArchive');
  const text=await panel.innerText();
  assert(!/NaN|Infinity/.test(text));
  assert(text.includes(key==='results'?'Inquiries':'Sample channel'));
  for(const id of ['archiveSelected','archiveCompare','archiveView','archiveRefresh','archiveOutput']){
   const box=await page.locator('#'+id).boundingBox();
   assert(box&&box.width>30&&box.height>10&&box.x>=0&&box.x+box.width<=width+1,JSON.stringify({id,box,width}));
  }
  await panel.screenshot({path:'visual-report/'+width+'-'+key+'.png'});
 }
 await page.selectOption('#archiveSelected','2026-12-initial');
 assert.equal(await page.inputValue('#archiveCompare'),'2026-12-revised');
 failed=true;await page.click('#archiveRefresh');await page.getByText(/Could not load snapshot history/).waitFor();
 failed=false;await page.click('#archiveRefresh');await page.getByText(/2 saved/).waitFor();
 assert.deepEqual(errors,[]);await page.close();console.log(width,'passed');
 }
 } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
