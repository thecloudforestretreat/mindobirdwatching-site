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

test("new guest creation persists the inquiry before the guest profile",()=>{
  const connections=workflow.connections;
  assert.equal(connections["Route Validated Create"].main[0][0].node,"Append CRM Inquiry - New Guest");
  assert.equal(connections["Append CRM Inquiry - New Guest"].main[0][0].node,"Restore Create Payload");
  assert.equal(connections["Restore Create Payload"].main[0][0].node,"Append CRM Guest Profile");
  assert.equal(connections["Append CRM Guest Profile"].main[0][0].node,"Respond to Admin Page");
});

test("both Google Sheets writes retain bounded retry handling",()=>{
  for(const name of ["Append CRM Inquiry - New Guest","Append CRM Guest Profile"]){
    const node=workflow.nodes.find(candidate=>candidate.name===name);
    assert.equal(node.retryOnFail,true,name);
    assert.equal(node.maxTries,3,name);
    assert.equal(node.waitBetweenTries,2000,name);
  }
});

test("every CRM inquiry write node uses the same current sheet schema",()=>{
  const writeNodeNames=[
    "Append CRM Inquiry - New Guest",
    "Append CRM Inquiry - Returning Guest",
    "Update CRM Inquiry - Google Sheets",
  ];
  const nodes=writeNodeNames.map(name=>{
    const node=workflow.nodes.find(item=>item.name===name);
    assert.ok(node,`Missing CRM write node: ${name}`);
    return node;
  });
  const expectedIds=nodes[2].parameters.columns.schema.map(column=>column.id);

  for(const node of nodes){
    const columns=node.parameters.columns;
    const ids=columns.schema.map(column=>column.id);
    assert.deepEqual(ids,expectedIds,`${node.name} has stale or reordered sheet columns`);
    assert.equal(new Set(ids).size,ids.length,`${node.name} contains duplicate sheet columns`);
    assert.equal(columns.mappingMode,"defineBelow");
  }

  assert.deepEqual(nodes[2].parameters.columns.matchingColumns,["inquiry_id"]);
});

test("CRM inquiry write mappings cover the same writable columns",()=>{
  const writeNodeNames=[
    "Append CRM Inquiry - New Guest",
    "Append CRM Inquiry - Returning Guest",
    "Update CRM Inquiry - Google Sheets",
  ];
  const nodes=writeNodeNames.map(name=>workflow.nodes.find(item=>item.name===name));
  const expectedKeys=Object.keys(nodes[2].parameters.columns.value).sort();

  for(const node of nodes){
    assert.deepEqual(
      Object.keys(node.parameters.columns.value).sort(),
      expectedKeys,
      `${node.name} is missing one or more CRM field mappings`,
    );
  }
});

test("only itinerary and revision changes can be rebased automatically",()=>{
  // Execute only the rebase helper. Its neighbors may register browser events.
  const source=html.match(/^      const ITINERARY_SAVE_FIELDS[^\n]*\n      function canRebaseInquirySave\([^\n]*\n[\s\S]*?^      \}/m)?.[0];
  assert.ok(source,"Could not find the inquiry save rebase helper");
  const scope=vm.createContext({});
  vm.runInContext(source,scope);
  const baseline={status:"quoted",product_selected:"MBW005",is_archived:"No",updated_at:"old",itinerary_version:"1"};
  const newer={...baseline,updated_at:"new",itinerary_version:"2",itinerary_json:"{}"};
  assert.equal(scope.canRebaseInquirySave(baseline,newer),true);
  assert.equal(scope.canRebaseInquirySave(baseline,{...newer,product_selected:"MBW006"}),false);
  assert.equal(scope.canRebaseInquirySave(baseline,{...newer,is_archived:"Yes"}),false);
});
