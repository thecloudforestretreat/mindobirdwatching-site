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

test("the Spanish form restores a failed checklist and issues a receipt only after verified retry", async () => {
  const source = readFileSync(new URL("../assets/js/guide-tour-recap.js",import.meta.url),"utf8");
  const draftKey = "mbw-guide-recap-draft-v3";
  const disk = new Map([[draftKey,JSON.stringify({
    contributor_number:"997", tour_date:tourDate, tour_type:"half_day", route_cluster:"other",
    other_route:"Test", species:[bird],
  })]]);
  const requests = [];
  const replies = [Response.json({ok:true}),Response.json(receipt)];
  function openForm() {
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
        });
      }
      return elements.get(id);
    };
    vm.runInNewContext(source, {
      document:{
        documentElement:{lang:"es"}, getElementById:element, querySelectorAll:()=>[],
        querySelector:selector=>selector==="[name=\"cf-turnstile-response\"]" ? {value:"synthetic"} : null,
      },
      localStorage:{
        getItem:key=>disk.get(key),setItem:(key,value)=>disk.set(key,value),removeItem:key=>disk.delete(key),
      },
      URLSearchParams, location:{search:""}, window:{scrollTo(){},turnstile:{reset(){}}},
      crypto:{randomUUID:()=>reference.slice("recap_".length)},
      fetch:async (url,options)=>{
        if (url.endsWith("bird-species")) return Response.json({birds:[bird]});
        requests.push(JSON.parse(options.body));
        return replies.shift();
      },
    });
    return element;
  }
  let byId = openForm();
  await byId("recapForm").dispatch("submit");
  assert.equal(byId("successPanel").classList.contains("hidden"),true);
  assert.match(byId("submitStatus").textContent,/Conservamos tu lista/);
  assert.equal(JSON.parse(disk.get(draftKey)).recap_id,reference);
  assert.deepEqual(JSON.parse(disk.get(draftKey)).species,[bird]);

  byId = openForm();
  await byId("recapForm").dispatch("submit");
  assert.equal(byId("successPanel").classList.contains("hidden"),false);
  assert.equal(byId("successDate").textContent,tourDate);
  assert.equal(byId("successSpeciesCount").textContent,1);
  assert.equal(byId("successReference").textContent,reference);
  assert.equal(disk.has(draftKey),false);
  assert.deepEqual(requests,[requests[0],requests[0]]);
});
