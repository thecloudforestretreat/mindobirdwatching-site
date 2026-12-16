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

test('AI platform outcomes keep captured touch and guest answers independent',()=>{
  const scope={URL,window:{},document:{addEventListener(){}}};
  vm.createContext(scope);
  vm.runInContext(fs.readFileSync(new URL('../admin/assets/js/inquiry-attribution.js',import.meta.url),'utf8'),scope);
  const {outcomesByAiPlatform,saveEvidence}=scope.window.MBWInquiryEvidence;
  const answer=source=>saveEvidence('',source,'');
  const report=outcomesByAiPlatform([
    {inquiry_id:'1',status:'booked',quote_status:'accepted',website_session_id:'s1',
      first_touch_referrer:'https://chat.openai.com/search',last_touch_source:'Gemini',internal_notes:answer('Perplexity AI')},
    {inquiry_id:'1',status:'booked',website_session_id:'s1',last_touch_source:'Claude'},
    {inquiry_id:'2',status:'quoted',consent_status:'declined',website_session_id:'s2',
      last_touch_source:'Claude',internal_notes:answer('ChatGPT recommended you')},
    {inquiry_id:'3',status:'new',how_did_you_hear_about_us:'AI'},
    {inquiry_id:'4',status:'new',website_session_id:'s4',utm_medium:'ai_referral'},
    {inquiry_id:'5',status:'new',utm_source:'Gemini',lead_source:'manual_email',internal_notes:answer('')},
    {inquiry_id:'6',status:'booked',website_session_id:'s6',last_touch_source:'Claude',
      contact_intent_id:'ci_o_0123456789abcdef0123456789abcdef'},
    {inquiry_id:'7',status:'booked',website_session_id:'s7',last_touch_source:'Claude',
      utm_campaign:'internal-contact-router-verification',internal_notes:answer('Claude')},
    {inquiry_id:'8',status:'new',website_session_id:'s8',last_touch_referrer:'https://chatgpt.com.example.org/'},
    {inquiry_id:'9',status:'archived',is_archived:true,internal_notes:answer('Gemini')}
  ]);
  assert.deepEqual(JSON.parse(JSON.stringify(report)),{
    captured:[{source:'ChatGPT',inquiries:1,quotes:1,bookings:1},{source:'AI · platform unknown',inquiries:1,quotes:0,bookings:0}],
    guestReported:[{source:'Perplexity',inquiries:1,quotes:1,bookings:1},{source:'ChatGPT',inquiries:1,quotes:1,bookings:0},{source:'AI · platform unknown',inquiries:1,quotes:0,bookings:0}]
  });
});
