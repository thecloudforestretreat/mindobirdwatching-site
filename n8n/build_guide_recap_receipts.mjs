import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const [source, output, qaSpreadsheet, qaPath, qaWorkflowId, failWrite] = process.argv.slice(2);
if (!source || !output) throw new Error("Usage: node build_guide_recap_receipts.mjs input.json output.json [qaSpreadsheet qaPath qaWorkflowId [fail]]");

const workflow = JSON.parse(readFileSync(source, "utf8"));
const node = (name) => {
  const found = workflow.nodes.find((item) => item.name === name);
  if (!found) throw new Error("Missing workflow node: " + name);
  return found;
};
const webhook = node("Webhook • Guide Recap");
const contributors = node("Google Sheets • Read Contributors");
const normalize = node("Code • Normalize Recap");
const telegram = workflow.nodes.find((item) => item.name === "Telegram • Admin Confirmation");
const sheetCredentials = contributors.credentials;
const liveSpreadsheet = contributors.parameters.documentId.value;
const spreadsheet = qaSpreadsheet || liveSpreadsheet;

if (qaSpreadsheet) {
  if (qaSpreadsheet === liveSpreadsheet || !qaPath || !qaWorkflowId) throw new Error("Supply an isolated spreadsheet, webhook path and workflow ID for QA.");
  workflow.id = qaWorkflowId;
  workflow.name = "MBW - Guide Recap Receipt - QA";
  webhook.parameters.path = qaPath;
  webhook.webhookId = randomUUID();
  contributors.parameters.documentId = { __rl: true, mode: "id", value: qaSpreadsheet };
}

webhook.parameters.responseMode = "responseNode";
normalize.parameters.jsCode = `
const input = $('Webhook • Guide Recap').first().json.body || {};
const clean = (value, length) => String(value ?? '').trim().slice(0, length);
const contributorNumber = clean(input.contributor_number, 12);
const contributors = $('Google Sheets • Read Contributors').all();
const contributor = contributors.find(({json}) =>
  clean(json.contributor_number, 12).replace(/\\.0+$/, '').padStart(3, '0') === contributorNumber
  && ['true','yes','1','active'].includes(clean(json.active, 20).toLowerCase())
);
if (!/^\\d{3}$/.test(contributorNumber) || !contributor) return [{json:{ok:false,valid_contributor:false}}];

const recapId = clean(input.recap_id, 80);
const tourDate = clean(input.tour_date, 10);
const tourType = clean(input.tour_type, 30);
const routeName = clean(input.route_name, 160);
const notes = clean(input.general_notes, 3000);
const bookingReference = clean(input.booking_reference, 80);
if (!/^recap_[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(recapId)
  || !/^\\d{4}-\\d{2}-\\d{2}$/.test(tourDate) || !routeName
  || !['half_day','full_day','custom_private','multi_day'].includes(tourType)
  || !Array.isArray(input.species) || !input.species.length || input.species.length > 300) {
  return [{json:{ok:false,invalid_submission:true}}];
}
const allowed = ['seen','heard','seen_and_heard'];
const species = input.species.map(bird => ({
  speciesCode: clean(bird?.speciesCode, 24).toLowerCase(),
  englishName: clean(bird?.englishName, 120),
  spanishName: clean(bird?.spanishName, 120),
  seen_or_heard: allowed.includes(bird?.seen_or_heard) ? bird.seen_or_heard : 'seen',
  quantity: Math.max(1, Math.min(999, Math.trunc(Number(bird?.quantity)) || 1)),
})).sort((a,b) => a.speciesCode.localeCompare(b.speciesCode));
if (species.some(bird => !/^[a-z0-9-]{2,24}$/.test(bird.speciesCode))
  || new Set(species.map(bird => bird.speciesCode)).size !== species.length) {
  return [{json:{ok:false,invalid_submission:true}}];
}
return [{json:{
  ok:true, recapId, tourDate, tourType, routeName, bookingReference, notes, species,
  contributorId:'contributor_' + contributorNumber,
  guideName:clean(contributor.json.guide_name, 120),
  now:new Date().toISOString(),
}}];
`;

function createNode(name, type, typeVersion, position, parameters, extra = {}) {
  return { id: randomUUID(), name, type: "n8n-nodes-base." + type, typeVersion, position, parameters, ...extra };
}
const verifyInput = createNode("If • Valid Checklist", "if", 2, [660, 200], {
  conditions: {
    options: { caseSensitive: true, leftValue: "", typeValidation: "strict", version: 2 },
    conditions: [{ id: randomUUID(), leftValue: "={{ $json.ok }}", rightValue: "", operator: { type: "boolean", operation: "true", singleValue: true } }],
    combinator: "and",
  },
});
const build = createNode("Code • Build Atomic Checklist Write", "code", 2, [900, 120], {jsCode: `
const x = $json;
const recap = [x.recapId,x.tourDate,x.tourType,'',x.routeName,x.contributorId,x.guideName,x.bookingReference,'','','','','submitted',x.notes,x.now,x.now];
const species = x.species.map((bird, i) => {
  const id = x.recapId+'_'+String(i+1).padStart(3,'0');
  return [id,x.recapId,bird.speciesCode,bird.seen_or_heard,bird.quantity,'FALSE','',x.routeName,'','',x.now];
});
const sightings = species.map(([id,,code,observation,quantity]) =>
  ['guide_'+id,'guide',code,x.tourDate,'',x.routeName,'','',quantity,'','',x.contributorId,x.bookingReference,x.recapId,observation,'FALSE','','contributor_reported','',x.notes,x.recapId+'_'+code,x.now,x.now,x.now]
);
const sheets = [[41409381, [recap]], [1305659636, species], [${failWrite ? 999999999 : qaSpreadsheet ? 7000 : 0}, sightings]];
const append = (sheetId, rows) => ({appendCells:{
  sheetId, fields:'userEnteredValue',
  rows:rows.map(row => ({values:row.map(value => ({
    userEnteredValue: typeof value === 'number' ? {numberValue:value} : {stringValue:value}
  }))})),
}});
// The named range ID is unique in Sheets. Its creation and the three appends commit together.
const marker = x.recapId.replace(/-/g,'_');
const requests = [{addNamedRange:{namedRange:{
  namedRangeId:marker, name:marker,
  range:{sheetId:41409381,startRowIndex:0,endRowIndex:1,startColumnIndex:0,endColumnIndex:1}
}}}, ...sheets.map(([id,rows]) => append(id,rows))];
return [{json:{requests,recap,species,sightings}}];
`});
const url = "https://sheets.googleapis.com/v4/spreadsheets/" + spreadsheet;
const http = {
  authentication: "predefinedCredentialType",
  nodeCredentialType: "googleSheetsOAuth2Api",
};
const write = createNode("Google Sheets • Save Checklist Atomically", "httpRequest", 4.2, [1140, 120], {
  ...http, method:"POST", url:url+":batchUpdate",
  sendBody:true, specifyBody:"json", jsonBody:"={{ {requests: $json.requests} }}",
  options:{timeout:12000, response:{response:{fullResponse:true,neverError:true,responseFormat:"json"}}},
}, {credentials:sheetCredentials,onError:"continueRegularOutput"});
const read = createNode("Google Sheets • Read Saved Checklist", "httpRequest", 4.2, [1380, 120], {
  ...http, url:url+"/values:batchGet?ranges=guide_tour_recap%21A%3AP&ranges=guide_tour_recap_species%21A%3AK&ranges=sightings_events%21A%3AX&valueRenderOption=UNFORMATTED_VALUE",
  options:{timeout:12000,response:{response:{responseFormat:"json"}}},
}, {credentials:sheetCredentials,onError:"continueRegularOutput"});
const receipt = createNode("Code • Verify Saved Checklist", "code", 2, [1620, 120], {jsCode: `
const x = $('Code • Normalize Recap').first().json;
const expected = $('Code • Build Atomic Checklist Write').first().json;
const result = $('Google Sheets • Save Checklist Atomically').first().json;
const [recaps,species,sightings] = ($json.valueRanges || []).map(range => (range.values || []).slice(1));
if (!recaps || !species || !sightings) return [{json:{ok:false}}];

const savedRecaps = recaps.filter(row => row[0] === x.recapId);
const savedSpecies = species.filter(row => row[1] === x.recapId);
const savedSightings = sightings.filter(row => row[13] === x.recapId);
const equals = (a,b,columns) => columns.every(index => String(a[index] ?? '') === String(b[index] ?? ''));
const covers = (saved, rows, columns) => saved.length === rows.length
  && new Set(saved.map(row => row[0])).size === rows.length
  && rows.every(row => saved.some(other => equals(other,row,columns)));

if (savedRecaps.length !== 1) return [{json:{ok:false}}];
const saved = savedRecaps[0];
const matches = equals(saved,expected.recap,[0,1,2,4,5,7,13])
  && covers(savedSpecies,expected.species,[0,1,2,3,4,7])
  && covers(savedSightings,expected.sightings,[0,1,2,3,5,8,11,12,13,14,19,20]);
if (!matches) return [{json:{ok:false,conflict:true}}];
return [{json:{
  ok:true, saved:true, recap_id:x.recapId, tour_date:saved[1], species_count:savedSpecies.length,
  new_write:result.statusCode >= 200 && result.statusCode < 300 && result.body?.replies?.length === 4,
}}];
`});
const respond = createNode("Respond • Checklist Receipt", "respondToWebhook", 1.4, [1860, 220], {
  respondWith:"json",
  responseBody:"={{ $json.ok ? { ok:true, saved:true, recap_id:$json.recap_id, tour_date:$json.tour_date, species_count:$json.species_count } : { ok:false, saved:false, valid_contributor:$json.valid_contributor, conflict:$json.conflict } }}",
  options:{responseCode:"={{ $json.ok ? 200 : $json.valid_contributor === false ? 403 : $json.invalid_submission ? 400 : $json.conflict ? 409 : 502 }}"},
});
const notify = createNode("Code • Notify for New Save", "code", 2, [2070, 220], {jsCode:
  "const receipt = $('Code • Verify Saved Checklist').isExecuted ? $('Code • Verify Saved Checklist').first().json : {}; return receipt.new_write ? [{json:receipt}] : [];"
});
webhook.position=[0,200]; contributors.position=[220,200]; normalize.position=[440,200];
workflow.nodes=[webhook,contributors,normalize,verifyInput,build,write,read,receipt,respond];
const connection = (target) => ({node:target.name,type:"main",index:0});
function join(from, ...outlets) {
  workflow.connections[from.name] = {main:outlets.map(target => [connection(target)])};
}
workflow.connections={};
join(webhook,contributors); join(contributors,normalize); join(normalize,verifyInput);
join(verifyInput,build,respond); join(build,write); join(write,read); join(read,receipt); join(receipt,respond);
if (telegram && !qaSpreadsheet) {
  telegram.position=[2280,220];
  workflow.nodes.push(notify,telegram);
  join(respond,notify);
  join(notify,telegram);
}
workflow.pinData={};
workflow.settings={...workflow.settings,executionOrder:"v1",saveDataErrorExecution:"all",saveDataSuccessExecution:"all"};
delete workflow.versionId;
delete workflow.activeVersionId;
workflow.active=false;
writeFileSync(output, JSON.stringify(workflow,null,2) + "\n");
