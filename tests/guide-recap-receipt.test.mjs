import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { onRequestPost } from "../functions/api/guide-tour-recap/index.js";

const reference = "recap_9d3d2b5e-3df7-4963-bfa9-2bb8ba2d195c";
const tourDate = "2026-12-18";
const bird = { speciesCode: "test-bird", englishName: "Test bird", seen_or_heard: "heard", quantity: 2 };
const receipt = { ok:true, saved:true, recap_id:reference, tour_date:tourDate, species_count:1 };

test("the API rejects generic success and forwards the same reference on retry", async (t) => {
  const requests = [];
  const replies = [{ok:true}, receipt];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (String(url).includes("siteverify")) return Response.json({success:true});
    requests.push(JSON.parse(options.body));
    return Response.json(replies.shift());
  });
  const post = () => onRequestPost({
    env:{TURNSTILE_SECRET_KEY:"synthetic"},
    request:new Request("https://mindobirdwatching.com/api/guide-tour-recap", {
      method:"POST",
      body:JSON.stringify({
        turnstile_token:"synthetic", recap_id:reference, contributor_number:"997",
        tour_date:tourDate, tour_type:"half_day", route_name:"Test", species:[bird],
      }),
    }),
  });
  const failure = await post();
  assert.equal(failure.status, 502);
  assert.equal((await failure.json()).recap_id, reference);
  const success = await post();
  assert.equal(success.status, 200);
  assert.deepEqual(await success.json(),receipt);
  assert.deepEqual(requests.map(request => request.recap_id),[reference,reference]);
});

const source = readFileSync(new URL("../assets/js/guide-tour-recap.js",import.meta.url),"utf8");
const draftKey = "mbw-guide-recap-draft-v3";
const draft = {
  contributor_number:"997", tour_date:tourDate, tour_type:"half_day", route_cluster:"other",
  other_route:"Test", species:[bird],
};
const secondReference = "recap_17de58d3-f097-45a8-bf27-90e71821f4ea";

function openForm({disk, requests, reply, uuid, search="", lang="es"}) {
  const elements = new Map();
  const element = id => {
    if (!elements.has(id)) {
      const classes = new Set(id === "successPanel" ? ["hidden"] : []);
      const handlers = {};
      elements.set(id,{
        value:"", textContent:"", dataset:{}, disabled:false, options:[{value:"other"}],
        classList:{
          add:key=>classes.add(key),remove:key=>classes.delete(key),contains:key=>classes.has(key),
          toggle:(key,on)=>on?classes.add(key):classes.delete(key),
        },
        addEventListener:(type,callback)=>{ handlers[type]=callback; },
        dispatch:type=>handlers[type]({preventDefault(){}}),
        reportValidity:()=>true, querySelectorAll:()=>[], focus(){},
        reset(){ for(const el of elements.values())el.value=""; },
      });
    }
    return elements.get(id);
  };
  vm.runInNewContext(source, {
    document:{
      documentElement:{lang}, getElementById:element, querySelectorAll:()=>[],
      querySelector:selector=>selector==="[name=\"cf-turnstile-response\"]" ? {value:"synthetic"} : null,
    },
    localStorage:{
      getItem:key=>disk.get(key),setItem:(key,value)=>disk.set(key,value),removeItem:key=>disk.delete(key),
    },
    URLSearchParams, location:{search}, window:{scrollTo(){},confirm:()=>true,turnstile:{reset(){}}},
    crypto:{randomUUID:uuid},
    fetch:async (url,options)=>{
      if (url.endsWith("bird-species")) return Response.json({birds:[bird]});
      requests.push(JSON.parse(options.body));
      return reply(requests.at(-1));
    },
  });
  return element;
}

test("the Spanish form restores a failed checklist and issues a receipt only after verified retry", async () => {
  const disk = new Map([[draftKey,JSON.stringify(draft)]]);
  const requests = [];
  const replies = [Response.json({ok:true}),Response.json(receipt)];
  const open = () => openForm({disk,requests,reply:()=>replies.shift(),uuid:()=>reference.slice(6)});
  let byId = open();
  await byId("recapForm").dispatch("submit");
  assert.equal(byId("successPanel").classList.contains("hidden"),true);
  assert.match(byId("submitStatus").textContent,/Conservamos tu lista/);
  assert.equal(JSON.parse(disk.get(draftKey)).recap_id,reference);
  assert.deepEqual(JSON.parse(disk.get(draftKey)).species,[bird]);

  byId = open();
  await byId("recapForm").dispatch("submit");
  assert.equal(byId("successPanel").classList.contains("hidden"),false);
  assert.equal(byId("successDate").textContent,tourDate);
  assert.equal(byId("successSpeciesCount").textContent,1);
  assert.equal(byId("successReference").textContent,reference);
  assert.equal(disk.has(draftKey),false);
  assert.deepEqual(requests,[requests[0],requests[0]]);
});


test("a changed tour date gets a new reference and that tour keeps its reference across reload and retry", async () => {
  const disk = new Map([[draftKey,JSON.stringify({...draft,recap_id:reference})]]);
  const requests = [];
  const saved = new Map();
  const reply = payload => {
    if (!saved.has(payload.recap_id))saved.set(payload.recap_id,payload);
    const first = saved.get(payload.recap_id);
    if (first.tour_date!==payload.tour_date)return Response.json({ok:false,conflict:true},{status:409});
    if(requests.length===1)throw new Error("Connection lost after saving");
    return Response.json({ok:true,saved:true,recap_id:first.recap_id,tour_date:first.tour_date,species_count:first.species.length});
  };
  const open = () => openForm({disk,requests,reply,uuid:()=>secondReference.slice(6),lang:"en"});
  let byId=open();
  byId("tourDate").value="2026-12-19";
  await byId("recapForm").dispatch("submit");
  assert.equal(JSON.parse(disk.get(draftKey)).recap_id,secondReference);
  assert.equal(byId("successPanel").classList.contains("hidden"),true);
  byId=open();
  await byId("recapForm").dispatch("submit");
  assert.equal(byId("successReference").textContent,secondReference);
  assert.equal(byId("successDate").textContent,"2026-12-19");
  assert.equal(saved.size,1);
  assert.deepEqual(requests,[requests[0],requests[0]]);
});

test("a different linked tour opens without the previous reference or selected birds", () => {
  for (const search of ["?date=2026-12-19","?date=2026-12-18&booking=ASN-2"]) {
    const disk=new Map([[draftKey,JSON.stringify({...draft,recap_id:reference,booking_reference:"ASN-1"})]]);
    const byId=openForm({disk,search,requests:[],uuid:()=>secondReference.slice(6)});
    const fresh=JSON.parse(disk.get(draftKey));
    assert.equal(fresh.recap_id,"");
    assert.deepEqual(fresh.species,[]);
    assert.equal(byId("selectedCount").textContent,0);
  }
});

test("changing the booking or explicitly starting a second same-day report clears the previous reference", async () => {
  const disk=new Map([[draftKey,JSON.stringify({...draft,booking_reference:"ASN-1",recap_id:reference})]]);
  const requests=[];
  const byId=openForm({disk,requests,uuid:()=>secondReference.slice(6),reply:()=>Response.json({ok:false},{status:502})});
  byId("bookingReference").value="ASN-2";
  await byId("recapForm").dispatch("submit");
  assert.equal(requests[0].recap_id,secondReference);
  assert.equal(requests[0].booking_reference,"ASN-2");
  byId("startNewDraftButton").dispatch("click");
  const fresh=JSON.parse(disk.get(draftKey));
  assert.equal(fresh.recap_id,"");
  assert.equal(fresh.reference_tour,"");
  assert.deepEqual(fresh.species,[]);
});
