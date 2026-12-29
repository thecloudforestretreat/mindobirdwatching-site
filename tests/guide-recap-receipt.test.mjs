import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { onRequestPost } from "../functions/api/guide-tour-recap/index.js";
import { onRequestGet as attemptLog } from "../functions/api/admin/guide-submission-attempts.js";

function testDatabase(t) {
  const sqlite = new DatabaseSync(":memory:");
  t.after(() => sqlite.close());
  const db = {
    prepare(sql) {
      const statement = (...values) => ({
        bind: (...args) => statement(...args),
        run: async () => ({meta:sqlite.prepare(sql).run(...values)}),
        all: async () => ({results:sqlite.prepare(sql).all(...values)}),
      });
      return statement();
    },
    batch: statements => Promise.all(statements.map(stmt => stmt.run())),
  };
  return {db,sqlite};
}

const reference = "recap_9d3d2b5e-3df7-4963-bfa9-2bb8ba2d195c";
const tourDate = "2026-12-18";
const bird = { speciesCode: "test-bird", englishName: "Test bird", seen_or_heard: "heard", quantity: 2 };
const receipt = { ok:true, saved:true, recap_id:reference, tour_date:tourDate, species_count:1 };

test("the API rejects generic success and forwards the same reference on retry", async (t) => {
  const {db,sqlite} = testDatabase(t);
  const requests = [];
  const replies = [{ok:true}, receipt];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (String(url).includes("siteverify")) return Response.json({success:true});
    requests.push(JSON.parse(options.body));
    return Response.json(replies.shift());
  });
  const post = () => onRequestPost({
    env:{TURNSTILE_SECRET_KEY:"synthetic", MBW_ATTRIBUTION_DB:db},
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
  const rows = sqlite.prepare("SELECT * FROM guide_submission_attempts ORDER BY rowid").all();
  assert.notEqual(rows[0].attempt_id, rows[1].attempt_id);
  assert.equal(failure.headers.get("x-mbw-guide-attempt-id"), rows[0].attempt_id);
  assert.deepEqual(rows.map(row => [row.recap_id,row.tour_date,row.status,row.error_code]),
    [[reference,tourDate,"failed","workflow_unconfirmed"],[reference,tourDate,"saved",null]]);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM guide_submission_attempts WHERE finished_at IS NULL").get().count, 0);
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


test("the audit records pre-n8n failures, contributor rejection, conflict and timeout without sensitive payloads", async t => {
  const {db,sqlite} = testDatabase(t);
  const outcomes = [
    Response.json({valid_contributor:false},{status:403}),
    Response.json({conflict:true},{status:409}),
    new DOMException("Private upstream value", "TimeoutError"),
  ];
  let upstreamCalls = 0;
  t.mock.method(globalThis,"fetch",async (url,options) => {
    if (String(url).includes("siteverify")) return Response.json({success:new URLSearchParams(options.body).get("response")==="approved"});
    upstreamCalls++;
    const row = sqlite.prepare("SELECT status FROM guide_submission_attempts ORDER BY rowid DESC LIMIT 1").get();
    assert.equal(row.status,"received");
    const next = outcomes.shift();
    if (next instanceof Error) throw next;
    return next;
  });
  const input = {recap_id:reference, tour_date:tourDate, tour_type:"full_day", contributor_number:"997",
    route_name:"Private route", booking_reference:"Private booking", general_notes:"Private guest notes", species:[bird]};
  const post = body => onRequestPost({
    request:new Request("https://mindobirdwatching.com/api/guide-tour-recap",{method:"POST",body}),
    env:{MBW_ATTRIBUTION_DB:db,TURNSTILE_SECRET_KEY:"secret"},
  });
  for (const [body, status] of [
    ["bad JSON",400],
    [JSON.stringify({...input,turnstile_token:"rejected"}),403],
    [JSON.stringify({...input,turnstile_token:"approved"}),403],
    [JSON.stringify({...input,turnstile_token:"approved"}),409],
    [JSON.stringify({...input,turnstile_token:"approved"}),502],
  ]) assert.equal((await post(body)).status,status);
  assert.equal(upstreamCalls,3);
  const rows = sqlite.prepare("SELECT * FROM guide_submission_attempts ORDER BY rowid").all();
  assert.deepEqual(rows.map(row => row.error_code),["invalid_json","security_check_failed","contributor_not_recognized","reference_conflict","workflow_timeout"]);
  assert.deepEqual(rows.map(row => row.workflow_status),[null,null,403,409,null]);
  assert.equal(rows[0].recap_id,null);
  for (const value of ["Private upstream value","Private guest notes","Private booking","test-bird","approved"]) assert.ok(!JSON.stringify(rows).includes(value));
  const request = url => new Request(url);
  const path = "/api/admin/guide-submission-attempts";
  assert.equal((await attemptLog({request:request("https://mindobirdwatching.com"+path),env:{MBW_ATTRIBUTION_DB:db}})).status,404);
  const html = await attemptLog({request:request("https://admin.mindobirdwatching.com"+path+"?reference="+reference),env:{MBW_ATTRIBUTION_DB:db}});
  assert.equal(html.status,200);
  assert.equal(html.headers.get("cache-control"),"private, no-store");
  const view = await html.text();
  assert.match(view,/Reference already belongs to a different saved checklist/);
  assert.doesNotMatch(view,/Invalid JSON|Private guest notes|Private upstream value/);
});

test("submissions stop before forwarding when the audit store is unavailable", async t => {
  const fetch = t.mock.method(globalThis,"fetch",async () => { throw new Error("should not call upstream"); });
  const reply = await onRequestPost({
    env:{},
    request:new Request("https://mindobirdwatching.com/api/guide-tour-recap",{
      method:"POST",body:JSON.stringify({recap_id:reference,tour_date:tourDate}),
    }),
  });
  assert.equal(reply.status,503);
  assert.equal((await reply.json()).recap_id,reference);
  assert.equal(fetch.mock.callCount(),0);
});

test("a failed submission sends the existing staff relay only an audit reference and failure code", async t => {
  const {db} = testDatabase(t);
  const calls = [], background = [];
  const relay = "https://n8n.mindobirdwatching.com/webhook/mbw-attribution-alert-17994a37-b9d4-4b5b-9170-ec5a615c67eb";
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (String(url).includes("siteverify")) return Response.json({success:true});
    if (String(url) === relay) {
      calls.push({headers:options.headers, body:JSON.parse(options.body)});
      return Response.json({ok:true});
    }
    return Response.json({ok:false,conflict:true},{status:409});
  });
  const response = await onRequestPost({
    env:{MBW_ATTRIBUTION_DB:db, TURNSTILE_SECRET_KEY:"test-only",
      MBW_ATTRIBUTION_ALERT_WEBHOOK_URL:relay, MBW_ATTRIBUTION_ALERT_WEBHOOK_SECRET:"test-only"},
    waitUntil:promise=>background.push(promise),
    request:new Request("https://mindobirdwatching.com/api/guide-tour-recap",{
      method:"POST",body:JSON.stringify({...draft,recap_id:reference,route_name:"Test",turnstile_token:"test-only"}),
    }),
  });
  await Promise.all(background);
  assert.equal(response.status,409);
  assert.equal(calls.length,1);
  assert.equal(calls[0].headers["x-mbw-alert-secret"],"test-only");
  assert.deepEqual(Object.keys(calls[0].body).sort(),
    ["attempt_id","error_code","http_status","recap_id","received_at","tour_date","type"]);
  assert.equal(calls[0].body.error_code,"reference_conflict");
  assert.equal(calls[0].body.recap_id,reference);
  assert.equal(calls[0].body.tour_date,tourDate);
  assert.equal(calls[0].body.attempt_id,response.headers.get("x-mbw-guide-attempt-id"));
});
