import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { validLodgingDate, validateLodgingRequest, lodgingSheetDate } from './lodging-partner-sheet.mjs';
import { masterLodgingCounts } from './monthly-lodging-master.mjs';

const estimates = JSON.parse(readFileSync(new URL('MBW_Recommendation_Guest_Estimates.json', import.meta.url)));
const credentials = estimates.nodes.find(node => node.credentials?.googleSheetsOAuth2Api).credentials;
const base = 'https://sheets.googleapis.com/v4/spreadsheets/16f49OwH2lKFlipenOnTtjWUCOk-XVpKpfFRcWUj3Am8/values:batchGet';
const ranges = [
  "'Bookings & Referrals'!A1:B", "'Bookings & Referrals'!D1:F", "'Bookings & Referrals'!O1:O",
  "'Bookings & Referrals'!Z1:AA", 'Offerings!A1:E', 'Partners!A1:A', 'Partners!C1:C',
];
const query = new URLSearchParams({
  valueRenderOption: 'UNFORMATTED_VALUE', dateTimeRenderOption: 'SERIAL_NUMBER',
});
for (const range of ranges) query.append('ranges', range);

function node(type, name, version, x, parameters, extra = {}) {
  return { type: 'n8n-nodes-base.' + type, name, typeVersion: version, position: [x, 0], parameters, id: randomUUID(), ...extra };
}

const nodes = [
  node('webhook', 'Authenticated report request', 2, 0, {
    httpMethod: 'POST', path: 'mbw-monthly-lodging-master', authentication: 'headerAuth', responseMode: 'lastNode', options: {},
  }, { webhookId: randomUUID(), credentials: { httpHeaderAuth: {
    name: 'Header Auth account 2',
    ...(process.env.MBW_N8N_HEADER_CREDENTIAL_ID ? { id: process.env.MBW_N8N_HEADER_CREDENTIAL_ID } : {}),
  } } }),
  node('code', 'Validate month range', 2, 240, {
    jsCode: `${validLodgingDate}\n${validateLodgingRequest}
const request = validateLodgingRequest($input.first().json.body, []);
return [{ json: request }];`,
  }),
  node('httpRequest', 'Read master lodging columns', 4.2, 480, {
    authentication: 'predefinedCredentialType', nodeCredentialType: 'googleSheetsOAuth2Api',
    url: base + '?' + query, options: { timeout: 5500 },
  }, { credentials }),
  node('code', 'Return aggregate booking counts', 2, 720, {
    jsCode: `${validLodgingDate}\n${lodgingSheetDate}\n${masterLodgingCounts}
return [{ json: masterLodgingCounts($input.first().json.valueRanges, $('Validate month range').first().json) }];`,
  }),
];
const connections = Object.fromEntries(nodes.slice(0, -1).map(({ name }, i) => [
  name, { main: [[{ node: nodes[i + 1].name, type: 'main', index: 0 }]] },
]));
const workflow = {
  name: 'MBW - Monthly Lodging Bookings by Brand', nodes, connections, active: false,
  settings: { executionOrder: 'v1', saveDataSuccessExecution: 'none', saveDataErrorExecution: 'none',
    saveManualExecutions: false, saveExecutionProgress: false },
};
writeFileSync(process.argv[2] || '/private/tmp/mbw-monthly-lodging-master.json', JSON.stringify(workflow, null, 2));
