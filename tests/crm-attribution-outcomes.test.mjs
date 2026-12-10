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

test('page report uses separate landing and contact evidence and counts each inquiry once',()=>{
  const scope={URL,window:{},document:{addEventListener(){}}};
  vm.createContext(scope);
  vm.runInContext(fs.readFileSync(new URL('../admin/assets/js/inquiry-attribution.js',import.meta.url),'utf8'),scope);
  const report=scope.window.MBWInquiryEvidence.outcomesByPage([
    {inquiry_id:'1',status:'booked',quote_sent_at:'2026-12-09',
      first_touch_landing_page:'https://www.mindobirdwatching.com/birding?utm_source=google',
      source_page:'https://mindobirdwatching.com/book-tour/'},
    {inquiry_id:'2',status:'quoted',first_touch_landing_page:'https://mindobirdwatching.com/birding/#top',
      internal_notes:'[MBW_SOURCE_EVIDENCE] {"page":"https://mindobirdwatching.com/tours/mindo-hummingbird-tour/"}'},
    {inquiry_id:'1',status:'booked'},
    {status:'new',first_touch_landing_page:'https://example.com/',source_page:'invalid'},
    {status:'booked',last_touch_campaign:'internal-booking-router-verification'},
    {status:'booked',is_archived:'Yes'},
    {status:'quoted',source_tab:'book_tour',source_row:'22'},
    {status:'duplicate'}
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(report)),{
    landing:[
      {source:'mindobirdwatching.com/birding/',inquiries:2,quotes:2,bookings:1},
      {source:'Unknown',inquiries:2,quotes:1,bookings:0}
    ],
    contact:[
      {source:'mindobirdwatching.com/book-tour/',inquiries:1,quotes:1,bookings:1},
      {source:'Book a Tour form (exact URL unavailable)',inquiries:1,quotes:1,bookings:0},
      {source:'mindobirdwatching.com/tours/mindo-hummingbird-tour/',inquiries:1,quotes:1,bookings:0},
      {source:'Unknown',inquiries:1,quotes:0,bookings:0}
    ]
  });
});
