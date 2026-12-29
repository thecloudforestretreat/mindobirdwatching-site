import assert from "node:assert/strict";
import test from "node:test";
import {missingSightings, renderMissingDigest} from "../n8n/missing_sightings_digest.mjs";

const date="2026-12-29";
const inquiry="INQ-a";
const assignment="ASN-a";
const id="recap_a";
const item={id:"primary",tour_date:date,service_type:"Birdwatching",status:"completed",tour:"Full-day birdwatching",product_selected:"MBW006"};
const booking=(items=[item],props={})=>({inquiry_id:inquiry,status:"completed",tour_items_json:JSON.stringify(items),...props});
const assigned={inquiry_id:inquiry,assignment_id:assignment,service_date:date,end_time:"15:00",service_type:"Birdwatching",provider_name:"Chicho",assignment_status:"confirmed"};
const recap={recap_id:id,tour_id:assignment,tour_date:date,guide_name:"Chicho",guide_id:"contributor_qa",recap_status:"submitted"};
const species=[{recap_id:id,speciesCode:"torduc1"}];
const events=[{recap_id:id,tour_id:assignment,observed_at:date,guide_id:"contributor_qa",source:"guide",speciesCode:"torduc1"}];
const base={inquiries:[booking()],assignments:[assigned],recaps:[],species:[],sightings:[],now:Date.parse("2026-12-30T15:00:00-05:00")};

test("24-hour threshold uses Ecuador tour end, then formats date, guide and booking link",()=>{
  assert.equal(missingSightings({...base,now:base.now-1}).length,0);
  const overdue=missingSightings(base);
  assert.deepEqual(overdue,[{date,inquiry,tour:item.tour,guide:"Chicho",bookingUrl:"https://admin.mindobirdwatching.com/guest-crm/?inquiry_id=INQ-a"}]);
  assert.match(renderMissingDigest(overdue)[0],/2026-12-29.*Chicho/);
  assert.match(renderMissingDigest(overdue)[0],/href="https:\/\/admin\.mindobirdwatching\.com\/guest-crm\/\?inquiry_id=INQ-a"/);
  assert.deepEqual(renderMissingDigest([]),[]);
});

test("a verified saved checklist clears only its exact completed assignment",()=>{
  assert.equal(missingSightings({...base,recaps:[recap],species,sightings:events}).length,0);
  for (const bad of [
    {recaps:[{...recap,tour_date:"2026-12-28"}],species,sightings:events},
    {recaps:[{...recap,guide_name:"Another Guide"}],species,sightings:events},
    {recaps:[{...recap,tour_id:"ASN-b"}],species,sightings:events},
    {recaps:[recap],species,sightings:[]},
    {recaps:[recap],species,sightings:[{...events[0],speciesCode:"another"}]},
    {recaps:[recap],species,sightings:[{...events[0],guide_id:"another"}]},
    {recaps:[recap,recap],species,sightings:events},
  ]) assert.equal(missingSightings({...base,...bad}).length,1);
});

test("completed transport and night walks, incomplete birding, cancelled bookings and pre-cutoff tours are excluded",()=>{
  const noReports=[
    booking([{...item,service_type:"Night Walk",product_selected:"MBW016",tour:"Night walk"}]),
    booking([{...item,service_type:"Transportation",product_selected:"",tour:"Transport"}]),
    booking([{...item,status:"booked"}]),
    booking([item],{status:"did_not_book"}),
    booking([{...item,tour_date:"2026-12-26"}]),
  ];
  for (const b of noReports) assert.equal(missingSightings({...base,inquiries:[b]}).length,0);
});

test("an unassigned tour uses Ecuador end-of-day when no end time is recorded",()=>{
  assert.equal(missingSightings({...base,assignments:[]}).length,0);
  const overdue=missingSightings({...base,assignments:[],now:Date.parse("2026-12-31T00:00:00-05:00")});
  assert.equal(overdue.length,1);
  assert.equal(overdue[0].guide,"Unassigned");
});

test("two services on the same day keep their own checklist and duration",()=>{
  const second={...item,id:"extra",product_selected:"MBW002",tour:"Half-day birdwatching"};
  const a={...assigned,tour_item_id:"primary"};
  const b={...assigned,assignment_id:"ASN-b",tour_item_id:"extra",provider_name:"Another Guide",end_time:"10:00"};
  const overdue=missingSightings({...base,inquiries:[booking([item,second])],assignments:[a,b],recaps:[recap],species,sightings:events});
  assert.deepEqual(overdue.map(x=>[x.guide,x.tour]),[["Another Guide","Half-day birdwatching"]]);
});

test("long digests split at tours, leaving a booking link for every entry",()=>{
  const overdue=Array.from({length:60},(_,j)=>({...missingSightings(base)[0],inquiry:"INQ-"+j,tour:"Birdwatching & Forest"}));
  const messages=renderMissingDigest(overdue);
  assert.ok(messages.length>1);
  assert.ok(messages.every(x=>x.length<4096&&x.includes("overdue")));
  assert.equal(messages.join("\n").match(/Open booking/g).length,60);
  assert.match(messages[0],/Birdwatching &amp; Forest/);
});
