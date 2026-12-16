import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { lodgingPartners } from '../admin/assets/js/lodging-performance-model.mjs';
import { validLodgingDate, lodgingSheetDate } from './lodging-partner-sheet.mjs';
import { staySheetRequest, prepareConfirmedStay, confirmedStayReceipt } from './lodging-stay-sheet.mjs';

const estimates = JSON.parse(readFileSync(new URL('MBW_Recommendation_Guest_Estimates.json', import.meta.url)));
const credentials = estimates.nodes.find(node => node.credentials?.googleSheetsOAuth2Api).credentials;
const workbook = '1Zu4nJISRAHbI3DcPBWeiNOVug0PV9pCeDT49vH_KJ-8';
const values = 'https://sheets.googleapis.com/v4/spreadsheets/' + workbook + '/values';
const ranges = ['partner_details!A2:B', 'referral_log!A1:G', 'referral_log!K1:K'];
const keys = JSON.stringify(lodgingPartners.map(partner => partner.locationId));

function node(type, name, typeVersion, position, parameters, extra = {}) {
  return { type: 'n8n-nodes-base.' + type, name, typeVersion, position, parameters, id: randomUUID(), ...extra };
}

function code(name, position, jsCode) {
  return node('code', name, 2, position, { jsCode });
}

function google(name, position, url, extra = {}) {
  return node('httpRequest', name, 4.2, position, {
    authentication: 'predefinedCredentialType', nodeCredentialType: 'googleSheetsOAuth2Api',
    url, options: { timeout: 5000 }, ...extra,
  }, { credentials });
}

const nodes = [
  node('webhook', 'Authenticated stay request', 2, [0, 0], {
    httpMethod: 'POST', path: 'mbw-confirmed-stays', authentication: 'headerAuth', responseMode: 'lastNode', options: {},
  }, { webhookId: randomUUID(), credentials: {
    httpHeaderAuth: { name: 'Header Auth account 2', ...(process.env.MBW_N8N_HEADER_CREDENTIAL_ID ? { id: process.env.MBW_N8N_HEADER_CREDENTIAL_ID } : {}) },
  } }),
  code('Validate stay request', [240, 0], `${validLodgingDate}\n${staySheetRequest}
return [{ json: staySheetRequest($input.first().json.body, ${keys}) }];`),
  google('Read partners and booking references', [480, 0],
    values + ':batchGet?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER'
      + ranges.map(range => '&ranges=' + encodeURIComponent(range)).join('')),
  code('Check for an existing booking', [720, 0], `${validLodgingDate}\n${lodgingSheetDate}\n${prepareConfirmedStay}
return [{ json: prepareConfirmedStay($input.first().json.valueRanges, $('Validate stay request').first().json) }];`),
  node('if', 'Append this confirmation?', 2.2, [960, 0], {
    conditions: { options: { caseSensitive: true, typeValidation: 'strict', version: 2 }, combinator: 'and',
      conditions: [{ id: randomUUID(), leftValue: '={{ $json.state }}', rightValue: 'append', operator: { type: 'string', operation: 'equals' } }] },
  }),
  google('Append confirmed stay', [1200, -120], values + '/referral_log!A1%3AK:append?valueInputOption=RAW&insertDataOption=OVERWRITE&includeValuesInResponse=true&responseValueRenderOption=UNFORMATTED_VALUE', {
    method: 'POST', sendBody: true, specifyBody: 'json', jsonBody: '={{ JSON.stringify({ values: [$json.values] }) }}',
  }),
  code('Return confirmation', [1440, -120], `${confirmedStayReceipt}
return [{ json: confirmedStayReceipt($input.first().json, $('Check for an existing booking').first().json.values) }];`),
  code('Return existing booking result', [1200, 120], 'return $input.all();'),
];

const connections = Object.fromEntries([
  ['Authenticated stay request', 'Validate stay request'],
  ['Validate stay request', 'Read partners and booking references'],
  ['Read partners and booking references', 'Check for an existing booking'],
  ['Check for an existing booking', 'Append this confirmation?'],
  ['Append this confirmation?', 'Append confirmed stay', 'Return existing booking result'],
  ['Append confirmed stay', 'Return confirmation'],
].map(([from, ...targets]) => [from, { main: targets.map(target => [{ node: target, type: 'main', index: 0 }]) }]));

const workflow = {
  name: 'MBW - Confirmed Lodging Stays',
  nodes, connections, active: false,
  settings: { executionOrder: 'v1', saveDataSuccessExecution: 'none', saveDataErrorExecution: 'none',
    saveManualExecutions: false, saveExecutionProgress: false },
};

writeFileSync(process.argv[2] || '/private/tmp/mbw-confirmed-stay-gateway.json', JSON.stringify(workflow, null, 2));
