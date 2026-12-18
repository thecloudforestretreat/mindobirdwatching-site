import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const html=fs.readFileSync(new URL("../admin/guest-crm/index.html",import.meta.url),"utf8");
const workflow=JSON.parse(fs.readFileSync(new URL("../deployment/multi-invoice-ledger/MBW-CRM-Admin-API-multi-invoice.json",import.meta.url),"utf8"));

test("save verification reads once and quota errors pause subsequent reads", async()=>{
  const start=html.indexOf("let crmReadCooldownUntil=0;");
  const end=html.indexOf("\n      }",html.indexOf('const prefix=isRead?',start))+8;
  let calls=0, status=200;
  const context={clean:String,els:{apiUrlInput:{value:"qa"}},CRM_API_DEFAULT:"qa",
    location:{origin:"http://localhost"},AbortController,URLSearchParams,Date,setTimeout,clearTimeout,
    fetch:async()=>{calls++;return {ok:status===200,status,text:async()=>""};},
    wait:async()=>{throw new Error("Unexpected retry");}};
  vm.createContext(context);
  vm.runInContext(html.slice(start,end),context);
  await assert.rejects(context.api("list_inquiries",{verification_only:true}),/empty response/);
  assert.equal(calls,1);
  status=429;
  await assert.rejects(context.api("list_inquiries",{}),/temporarily limiting/);
  await assert.rejects(context.api("list_assignments",{}),/temporarily limited/);
  assert.equal(calls,2);
});

test("blank write responses are never replayed by the CRM",()=>{
  assert.match(html,/if\(isRead&&res\.ok&&!text&&!data\?\.verification_only\)/);
  assert.match(html,/CRM did not confirm the save\. Do not retry yet/);
  assert.doesNotMatch(html,/if\(res\.ok&&!text\)/);
});

test("staff create actions both call the locked writer without a direct sheet append",()=>{
  const name="Save Inquiry With Guest Identity Lock";
  const connections=workflow.connections;
  assert.equal(connections["Switch - Action"].main[1][0].node,name);
  assert.equal(connections["Switch - Action"].main[2][0].node,name);
  assert.equal(connections[name].main[0][0].node,"Respond to Admin Page");
  const node=workflow.nodes.find(candidate=>candidate.name===name);
  assert.equal(node.parameters.options.timeout,15000);
  assert.match(node.parameters.jsonBody,/create_staff_inquiry/);
  assert.ok(!workflow.nodes.some(candidate=>candidate.name==="Append CRM Guest Profile"));
});

test("CRM inquiry updates still target unique IDs with a complete schema",()=>{
  const node=workflow.nodes.find(item=>item.name==="Update CRM Inquiry - Google Sheets");
  const columns=node.parameters.columns;
  assert.deepEqual(columns.matchingColumns,["inquiry_id"]);
  assert.equal(columns.mappingMode,"defineBelow");
  assert.equal(new Set(columns.schema.map(col=>col.id)).size,columns.schema.length);
  for (const key of ["guest_id", "email", "requested_date_start"]) assert.ok(Object.hasOwn(columns.value,key),key);
});

test("only itinerary and revision changes can be rebased automatically",()=>{
  const start=html.indexOf("const ITINERARY_SAVE_FIELDS");
  const end=html.indexOf("async function saveRecord()",start);
  const scope=vm.createContext({});
  vm.runInContext(html.slice(start,end),scope);
  const baseline={status:"quoted",product_selected:"MBW005",is_archived:"No",updated_at:"old",itinerary_version:"1"};
  const newer={...baseline,updated_at:"new",itinerary_version:"2",itinerary_json:"{}"};
  assert.equal(scope.canRebaseInquirySave(baseline,newer),true);
  assert.equal(scope.canRebaseInquirySave(baseline,{...newer,product_selected:"MBW006"}),false);
  assert.equal(scope.canRebaseInquirySave(baseline,{...newer,is_archived:"Yes"}),false);
});
