const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');

(async()=>{
  const root=path.resolve(__dirname,'..');
  const browser=await chromium.launch({headless:true,...(process.env.CHROME_EXECUTABLE?{executablePath:process.env.CHROME_EXECUTABLE}:{})});
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await page.addInitScript(()=>localStorage.setItem('mbwCrmRecords',JSON.stringify([
    {inquiry_id:'INQ-DEMO-001',guest_id:'G-DEMO',full_name:'Demo Fixture',status:'new'}
  ])));
  let liveAvailable=false;
  let allowInquiryRead;
  const delayedInquiryRead=new Promise(resolve=>{allowInquiryRead=resolve;});
  let delayNextInquiry=false;
  let savedStatus='new';
  let savedItinerary='';
  let returnFullRow=false;
  let revision='2026-12-05T15:26:24.453Z';
  page.setDefaultTimeout(8000);
  const actions=[];
  const updates=[];
  const errors=[];
  const requests=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('requestfailed',request=>errors.push(`${request.url()}: ${request.failure()?.errorText||'request failed'}`));
  await page.route('**/*',async route=>{
    const request=route.request();
    const url=new URL(request.url());
    requests.push(`${request.method()} ${url.pathname}`);
    if(url.pathname==='/webhook/mbw-crm-admin-api'){
      const payload=JSON.parse(new URLSearchParams(request.postData()).get('payload'));
      actions.push(payload.action);
      if(payload.action==='list_inquiries'&&delayNextInquiry){
        delayNextInquiry=false;
        await delayedInquiryRead;
      }
      if(payload.action==='list_inquiries'&&!liveAvailable)return route.fulfill({status:503,json:{ok:false}});
      if(payload.action==='list_inquiries'&&returnFullRow)return route.fulfill({json:{ok:true,records:[{...updates.at(-1),updated_at:revision,itinerary_json:savedItinerary}]}});
      if(payload.action==='list_inquiries')return route.fulfill({json:{ok:true,records:[{
        inquiry_id:'INQ-REFERENCE-QA',guest_id:'G-REFERENCE-QA',full_name:'Robert QA',first_name:'Robert',last_name:'QA',
        updated_at:revision,itinerary_json:savedItinerary,attribution_quality:'partial',utm_source:'unknown',status:savedStatus,source_type:'site_book_tour',contact_intent_id:'ci_missing_reference_qa',requested_date:'2027-02-09',
        tour_type:'Other',service_type:'Custom',guest_count:'1',email:'robert@example.test'
      }]}});
      if(payload.action==='lookup_reference')return route.fulfill({json:{ok:false,error:'reference_ineligible'}});
      if(payload.action==='update_inquiry'){
        assert.equal(payload.record.contact_intent_id,'ci_missing_reference_qa');
        assert.equal(payload.record.attribution_quality,'partial');
        assert.equal(payload.record.utm_source,'unknown');
        updates.push(payload.record);
        assert.equal(payload.expected_updated_at,revision);
        revision=payload.record.updated_at;
        savedStatus=payload.record.status;
        return route.fulfill({json:{ok:true,record:payload.record}});
      }
      return route.fulfill({json:{ok:true,records:[]}});
    }
    const file=url.pathname==='/guest-crm/'?'admin/guest-crm/index.html':url.pathname.startsWith('/assets/')?'admin'+url.pathname:url.pathname.slice(1);
    const full=path.join(root,file);
    if(!fs.existsSync(full)||fs.statSync(full).isDirectory())return route.fulfill({status:404,body:''});
    return route.fulfill({body:fs.readFileSync(full),contentType:file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'text/html'});
  });

  await page.goto('http://localhost/guest-crm/?inquiry_id=INQ-REFERENCE-QA');
  await page.waitForFunction(()=>document.querySelector('#toast')?.textContent.includes('API returned 503'));
  assert.equal(await page.getByText('Demo Fixture',{exact:true}).count(),0);
  assert.equal(await page.evaluate(()=>localStorage.getItem('mbwCrmRecords')),'[]');
  assert.equal(updates.length,0);

  assert.match(await page.locator('#crmConnectionStatus').textContent(),/Live CRM unavailable/);
  await page.evaluate(()=>{
    const write=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value){
      if(this===localStorage&&key==='mbwCrmRecords') throw new DOMException('Storage is full','QuotaExceededError');
      return write.call(this,key,value);
    };
  });
  liveAvailable=true;
  delayNextInquiry=true;
  await page.locator('#refreshBtn').click();
  assert.match(await page.locator('#crmConnectionStatus').textContent(),/Connecting to live CRM/);
  assert.equal(actions.includes('list_assignments'),false);
  assert.equal(requests.some(request=>request.includes('/api/mobile/plans')),false);
  allowInquiryRead();
  await page.waitForFunction(()=>document.querySelector('#fullNameInput')?.value==='Robert QA');
  assert.match(await page.locator('#crmConnectionStatus').textContent(),/Live data loaded/);
  await page.locator('[data-view="intake"]').click();
  await page.locator('#assignedToInput').selectOption('JPG');
  await page.locator('#saveBtn').click();
  await page.waitForFunction(()=>document.querySelector('#toast')?.textContent.includes('Guest and service details saved')).catch(async error=>{
    throw new Error(`${error.message} · actions ${actions.join(',')} · ${await page.locator('#toast').textContent()} · ${await page.locator('#crmSaveRecovery').textContent()}`);
  });
  assert.match(await page.locator('#crmRecordSaveStatus').textContent(),/Inquiry saved to live CRM/);
  assert.equal(updates.length,1);
  assert.equal(updates[0].assigned_to,'JPG');
  assert.equal(actions.filter(action=>action==='lookup_reference'||action==='link_reference').length,0);

  await page.locator('#referenceIdInput').fill('ci_ineligible_fixture');
  await page.locator('#recordStatusInput').selectOption('contacted');
  await page.locator('#saveBtn').click();
  await page.getByText(/new reference was ineligible.*saved attribution was retained/i).first().waitFor({state:'attached'});
  assert.equal(updates.length,2);
  assert.equal(updates[1].status,'contacted');
  assert.equal(await page.locator('#referenceIdInput').inputValue(),'ci_missing_reference_qa');

  revision='2099-12-05T16:26:24.453Z';
  await page.locator('#recordStatusInput').selectOption('planning');
  await page.locator('#saveBtn').click();
  await page.getByText(/The saved inquiry is different from the version in your editor/).waitFor();
  assert.equal(updates.length,2);
  await page.getByRole('button',{name:'View saved version'}).click();
  const reload=page.getByRole('button',{name:'Load saved version'});
  await reload.waitFor();
  page.once('dialog',dialog=>dialog.dismiss());
  await reload.click();
  assert.equal(await page.locator('#recordStatusInput').inputValue(),'planning');
  page.once('dialog',dialog=>dialog.accept());
  await reload.click();
  assert.equal(await page.locator('#recordStatusInput').inputValue(),'contacted');
  assert.equal(updates.length,2);
  await page.locator('#recordStatusInput').selectOption('planning');
  await page.locator('#saveBtn').click();
  await page.waitForFunction(()=>document.querySelector('#toast')?.textContent.includes('Guest and service details saved'));
  assert.equal(updates.length,3);
  assert.equal(updates[2].status,'planning');

  returnFullRow=true;
  await page.locator('#refreshBtn').click();
  await page.waitForFunction(()=>document.querySelector('#toast')?.textContent.includes('CRM refreshed'));
  revision='2099-12-06T16:26:24.453Z';
  savedItinerary='{"itineraryVersion":2}';
  await page.locator('#recordStatusInput').selectOption('quoted');
  await page.locator('#saveBtn').click();
  await page.waitForFunction(()=>document.querySelector('#toast')?.textContent.includes('Guest and service details saved'));
  assert.equal(updates.length,4);
  assert.equal(updates[3].status,'quoted');
  assert.equal(updates[3].itinerary_json,savedItinerary);
  await page.locator('[data-view="reports"]').click();
  await page.getByText('Quotes and bookings by source',{exact:true}).click();
  const report=page.locator('#attributionOutcomeReport');
  await report.getByRole('heading',{name:'Captured marketing source'}).waitFor();
  await report.getByRole('heading',{name:'Guest-reported source'}).waitFor();
  await report.getByRole('cell',{name:'Unknown',exact:true}).waitFor();
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('Mobile CRM strips cached demo records, saves Juan without changing attribution, and recovers from a revision conflict before saving again.');
  await browser.close();
})().catch(error=>{console.error(error);process.exit(1);});
