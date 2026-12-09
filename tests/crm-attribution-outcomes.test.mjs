import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

test('source report keeps captured and reported evidence separate and excludes QA',()=>{
  const scope={window:{},document:{addEventListener(){}}};
  vm.createContext(scope);
  vm.runInContext(fs.readFileSync(new URL('../admin/assets/js/inquiry-attribution.js',import.meta.url),'utf8'),scope);
  const {outcomesBySource}=scope.window.MBWInquiryEvidence;
  const report=outcomesBySource([
    {status:'booked',quote_sent_at:'2026-12-09',utm_source:'Google',internal_notes:'[MBW_SOURCE_EVIDENCE] {"source":"Hotel"}'},
    {status:'quoted',internal_notes:'[MBW_SOURCE_EVIDENCE] {"source":"Google"}'},
    {status:'booked',email:'mindobirdwatching+bookingqadeclined@gmail.com',utm_source:'Exclude me'},
    {status:'quoted',last_touch_campaign:'internal-booking-router-verification'},
    {status:'completed',is_archived:'Yes'}
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(report)),{
    captured:[{source:'Google',inquiries:1,quotes:1,bookings:1},{source:'Unknown',inquiries:1,quotes:1,bookings:0}],
    guestReported:[{source:'Hotel',inquiries:1,quotes:1,bookings:1},{source:'Google',inquiries:1,quotes:1,bookings:0}]
  });
});
