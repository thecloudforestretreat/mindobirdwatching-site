import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { lodgingProof } from '../admin/assets/js/lodging-performance-model.mjs';
import { validLodgingDate, lodgingSheetDate } from './lodging-partner-sheet.mjs';
import { masterStayRequest, masterStayRegister, planMasterStay, verifyMasterStay } from './mindo-tours-stays.mjs';

const credentials = JSON.parse(readFileSync(new URL('MBW_Recommendation_Guest_Estimates.json', import.meta.url)))
  .nodes.find(node => node.credentials?.googleSheetsOAuth2Api).credentials;
const api = 'https://sheets.googleapis.com/v4/spreadsheets/16f49OwH2lKFlipenOnTtjWUCOk-XVpKpfFRcWUj3Am8/values';
const tab = "'Bookings & Referrals'!";
const query = new URLSearchParams({ valueRenderOption: 'UNFORMATTED_VALUE', dateTimeRenderOption: 'SERIAL_NUMBER' });
for (const range of ['A1:F', 'I1:I', 'O1:Q', 'T1:T', 'X1:AA'].map(cols => tab + cols)
  .concat(['Offerings!A1:E', 'Partners!A1:A', 'Partners!C1:C'])) query.append('ranges', range);
const read = api + ':batchGet?' + query;
const append = api + '/' + encodeURIComponent(tab + 'A1:Z') + ':append?valueInputOption=RAW&insertDataOption=OVERWRITE';

function node(type, name, typeVersion, position, parameters, extra = {}) {
  return { type: 'n8n-nodes-base.' + type, name, typeVersion, position, parameters, id: randomUUID(), ...extra };
}
function code(name, x, y, jsCode) {
  return node('code', name, 2, [x, y], { jsCode });
}
function google(name, x, y, url, extra = {}) {
  return node('httpRequest', name, 4.2, [x, y], {
    authentication: 'predefinedCredentialType', nodeCredentialType: 'googleSheetsOAuth2Api',
    url, options: { timeout: 3300 }, ...extra,
  }, { credentials });
}
const helpers = [validLodgingDate, lodgingSheetDate, masterStayRegister].join('\n');

const nodes = [
  node('webhook', 'Authenticated Mindo Tours stay request', 2, [0, 0], {
    httpMethod: 'POST', path: 'mbw-mindo-tours-stays', authentication: 'headerAuth', responseMode: 'lastNode', options: {},
  }, { webhookId: randomUUID(), credentials: { httpHeaderAuth: {
    name: 'Header Auth account 2',
    ...(process.env.MBW_N8N_HEADER_CREDENTIAL_ID ? { id: process.env.MBW_N8N_HEADER_CREDENTIAL_ID } : {}),
  } } }),
  code('Validate Mindo Tours stay request', 240, 0, `${validLodgingDate}\n${masterStayRequest}
return [{ json: masterStayRequest($input.first().json.body, ${JSON.stringify(lodgingProof)}) }];`),
  google('Read master lodging register', 480, 0, read),
  code('Plan Mindo Tours stay change', 720, 0, `${helpers}\n${planMasterStay}
const day = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Guayaquil', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).map(part => [part.type, part.value]));
const today = [day.year, day.month, day.day].join('-');
return [{ json: planMasterStay($input.first().json.valueRanges, $('Validate Mindo Tours stay request').first().json, today) }];`),
  node('if', 'Write Mindo Tours stay?', 2.2, [960, 0], {
    conditions: { options: { caseSensitive: true, typeValidation: 'strict', version: 2 }, combinator: 'and',
      conditions: [{ id: randomUUID(), leftValue: "={{ ['append','write'].includes($json.state) }}", operator: { type: 'boolean', operation: 'true', singleValue: true } }] },
  }),
  google('Write master booking cells', 1200, -120, `={{ $json.state === 'append' ? '${append}' : '${api}:batchUpdate' }}`, {
    method: 'POST', sendBody: true, specifyBody: 'json',
    jsonBody: "={{ JSON.stringify($json.state === 'append' ? { values: $json.values } : { valueInputOption: 'RAW', data: $json.data }) }}",
  }),
  google('Read back master lodging register', 1440, -120, read),
  code('Verify saved Mindo Tours stay', 1680, -120, `${helpers}\n${verifyMasterStay}
return [{ json: verifyMasterStay($input.first().json.valueRanges, $('Plan Mindo Tours stay change').first().json.expected) }];`),
  code('Return Mindo Tours stay history', 1200, 120, 'return $input.all();'),
];

const connections = Object.fromEntries([
  ['Authenticated Mindo Tours stay request', 'Validate Mindo Tours stay request'],
  ['Validate Mindo Tours stay request', 'Read master lodging register'],
  ['Read master lodging register', 'Plan Mindo Tours stay change'],
  ['Plan Mindo Tours stay change', 'Write Mindo Tours stay?'],
  ['Write Mindo Tours stay?', 'Write master booking cells', 'Return Mindo Tours stay history'],
  ['Write master booking cells', 'Read back master lodging register'],
  ['Read back master lodging register', 'Verify saved Mindo Tours stay'],
].map(([from, ...targets]) => [from, { main: targets.map(name => [{ node: name, type: 'main', index: 0 }]) }]));

writeFileSync(process.argv[2] || '/private/tmp/mbw-mindo-tours-stays.json', JSON.stringify({
  name: 'MBW - Mindo Tours Stay Management', nodes, connections, active: false, settings: { executionOrder: 'v1' },
}, null, 2));
