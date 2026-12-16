import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { lodgingPartners } from '../admin/assets/js/lodging-performance-model.mjs';
import { validLodgingDate, lodgingSheetDate } from './lodging-partner-sheet.mjs';
import { historySheetRequest, stayHistoryRow, prepareStayHistory, verifyStayHistoryChange } from './lodging-stay-history.mjs';

const estimates = JSON.parse(readFileSync(new URL('MBW_Recommendation_Guest_Estimates.json', import.meta.url)));
const credentials = estimates.nodes.find(node => node.credentials?.googleSheetsOAuth2Api).credentials;
const values = 'https://sheets.googleapis.com/v4/spreadsheets/1Zu4nJISRAHbI3DcPBWeiNOVug0PV9pCeDT49vH_KJ-8/values';
const ranges = ['partner_details!A2:B', 'referral_log!A1:H', 'referral_log!K1:K'];
const render = 'valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER';
const keys = JSON.stringify(lodgingPartners.map(partner => partner.locationId));
const dateHelpers = [validLodgingDate, lodgingSheetDate, stayHistoryRow].join('\n');

function node(type, name, typeVersion, position, parameters, extra = {}) {
  return { type: 'n8n-nodes-base.' + type, name, typeVersion, position, parameters, id: randomUUID(), ...extra };
}

function code(name, position, jsCode) {
  return node('code', name, 2, position, { jsCode });
}

function google(name, position, url, extra = {}) {
  return node('httpRequest', name, 4.2, position, {
    authentication: 'predefinedCredentialType', nodeCredentialType: 'googleSheetsOAuth2Api',
    url, options: { timeout: 3700 }, ...extra,
  }, { credentials });
}

const nodes = [
  node('webhook', 'Authenticated history request', 2, [0, 0], {
    httpMethod: 'POST', path: 'mbw-lodging-stay-history', authentication: 'headerAuth', responseMode: 'lastNode', options: {},
  }, { webhookId: randomUUID(), credentials: {
    httpHeaderAuth: { name: 'Header Auth account 2', ...(process.env.MBW_N8N_HEADER_CREDENTIAL_ID ? { id: process.env.MBW_N8N_HEADER_CREDENTIAL_ID } : {}) },
  } }),
  code('Validate history request', [240, 0], `${validLodgingDate}\n${historySheetRequest}
return [{ json: historySheetRequest($input.first().json.body, ${keys}) }];`),
  google('Read lodging stay history', [480, 0],
    values + ':batchGet?' + render + ranges.map(range => '&ranges=' + encodeURIComponent(range)).join('')),
  code('Plan verified stay change', [720, 0], `${dateHelpers}\n${prepareStayHistory}
return [{ json: prepareStayHistory($input.first().json.valueRanges, $('Validate history request').first().json, ${keys}) }];`),
  node('if', 'Write stay changes?', 2.2, [960, 0], {
    conditions: { options: { caseSensitive: true, typeValidation: 'strict', version: 2 }, combinator: 'and',
      conditions: [{ id: randomUUID(), leftValue: '={{ $json.state }}', rightValue: 'write', operator: { type: 'string', operation: 'equals' } }] },
  }),
  google('Write selected referral cells', [1200, -120], values + ':batchUpdate', {
    method: 'POST', sendBody: true, specifyBody: 'json',
    jsonBody: "={{ JSON.stringify({ valueInputOption: 'RAW', data: $json.data }) }}",
  }),
  google('Read back changed stay', [1440, -120],
    `={{ '${values}:batchGet?${render}&ranges=referral_log!A' + $('Plan verified stay change').first().json.row + ':H' + $('Plan verified stay change').first().json.row + '&ranges=referral_log!K' + $('Plan verified stay change').first().json.row }}`),
  code('Return verified stay change', [1680, -120], `${dateHelpers}\n${verifyStayHistoryChange}
return [{ json: verifyStayHistoryChange($input.first().json.valueRanges, $('Plan verified stay change').first().json.expected) }];`),
  code('Return history result', [1200, 120], 'return $input.all();'),
];

const connections = Object.fromEntries([
  ['Authenticated history request', 'Validate history request'],
  ['Validate history request', 'Read lodging stay history'],
  ['Read lodging stay history', 'Plan verified stay change'],
  ['Plan verified stay change', 'Write stay changes?'],
  ['Write stay changes?', 'Write selected referral cells', 'Return history result'],
  ['Write selected referral cells', 'Read back changed stay'],
  ['Read back changed stay', 'Return verified stay change'],
].map(([from, ...targets]) => [from, { main: targets.map(target => [{ node: target, type: 'main', index: 0 }]) }]));

writeFileSync(process.argv[2] || '/private/tmp/mbw-lodging-stay-history-gateway.json', JSON.stringify({
  name: 'MBW - Lodging Stay History and Changes', nodes, connections, active: false,
  settings: { executionOrder: 'v1', saveDataSuccessExecution: 'none', saveDataErrorExecution: 'none',
    saveManualExecutions: false, saveExecutionProgress: false },
}, null, 2));
