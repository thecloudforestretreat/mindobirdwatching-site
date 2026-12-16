import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { partnerLocations } from '../admin/assets/js/lodging-performance-model.mjs';
import { validLodgingDate, validateLodgingRequest, lodgingSheetDate, prepareLodgingSheetResult } from './lodging-partner-sheet.mjs';

const estimates = JSON.parse(readFileSync(new URL('MBW_Recommendation_Guest_Estimates.json', import.meta.url)));
const credentials = estimates.nodes.find(node => node.credentials?.googleSheetsOAuth2Api).credentials;
const sheetValues = 'https://sheets.googleapis.com/v4/spreadsheets/1Zu4nJISRAHbI3DcPBWeiNOVug0PV9pCeDT49vH_KJ-8/values';
const ranges = ['partner_details!A2:A', 'partner_details!BT1:BT',
  'referral_log!A2:C', 'referral_log!E2:E', 'referral_log!G2:G', 'referral_log!K2:K'];
const render = 'valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER';
const locations = JSON.stringify([...partnerLocations.values()]);

function node(type, name, typeVersion, position, parameters, extra = {}) {
  return { type: 'n8n-nodes-base.' + type, name, typeVersion, position, parameters, id: randomUUID(), ...extra };
}

function code(name, position, jsCode) {
  return node('code', name, 2, position, { jsCode });
}

function google(name, position, url, extras = {}) {
  return node('httpRequest', name, 4.2, position, {
    authentication: 'predefinedCredentialType', nodeCredentialType: 'googleSheetsOAuth2Api',
    url, options: { timeout: 5500 }, ...extras,
  }, { credentials });
}

const workflow = {
  name: 'MBW - Lodging Partner Performance',
  nodes: [
    node('webhook', 'Authenticated lodging request', 2, [0, 0], {
      httpMethod: 'POST', path: 'mbw-lodging-partners', authentication: 'headerAuth', responseMode: 'lastNode', options: {},
    }, { webhookId: randomUUID(), credentials: {
      httpHeaderAuth: { name: 'Header Auth account 2', ...(process.env.MBW_N8N_HEADER_CREDENTIAL_ID ? { id: process.env.MBW_N8N_HEADER_CREDENTIAL_ID } : {}) },
    } }),
    code('Validate request', [240, 0], `${validLodgingDate}\n${validateLodgingRequest}
return [{ json: validateLodgingRequest($input.first().json.body, ${locations}) }];`),
    google('Read lodging register', [480, 0], sheetValues + ':batchGet?' + render + ranges.map(range => '&ranges=' + encodeURIComponent(range)).join('')),
    code('Prepare lodging result', [720, 0], `${validLodgingDate}\n${lodgingSheetDate}\n${prepareLodgingSheetResult}
return [{ json: prepareLodgingSheetResult($input.first().json.valueRanges, $('Validate request').first().json, ${locations}) }];`),
    node('if', 'Save Preferred?', 2.2, [960, 0], {
      conditions: { options: { caseSensitive: true, typeValidation: 'strict', version: 2 }, combinator: 'and',
        conditions: [{ id: randomUUID(), leftValue: "={{ $json.action || 'read' }}", rightValue: 'set_preferred', operator: { type: 'string', operation: 'equals' } }] },
    }),
    google('Write Preferred checkbox', [1200, -120], `={{ '${sheetValues}/' + encodeURIComponent('partner_details!BT' + $json.row) + '?valueInputOption=RAW' }}`, {
      method: 'PUT', sendBody: true, specifyBody: 'json', jsonBody: '={{ JSON.stringify({ values: [[$json.preferred]] }) }}',
    }),
    google('Verify Partner and Preferred', [1440, -120],
      `={{ '${sheetValues}:batchGet?${render}&ranges=partner_details!A' + $('Prepare lodging result').first().json.row + '&ranges=partner_details!BT' + $('Prepare lodging result').first().json.row }}`),
    code('Return verified preference', [1680, -120], `const expected = $('Prepare lodging result').first().json;
const [location, checkbox] = $input.first().json.valueRanges;
if (location?.values?.[0]?.[0] !== expected.location_id || checkbox?.values?.[0]?.[0] !== expected.preferred) {
  throw new Error('Preferred checkbox could not be verified');
}
return [{ json: { ok: true, location_id: expected.location_id, preferred: expected.preferred } }];`),
    code('Return lodging report', [1200, 120], 'return $input.all();'),
  ],
  connections: {},
  settings: {
    executionOrder: 'v1', saveDataSuccessExecution: 'none', saveDataErrorExecution: 'none',
    saveManualExecutions: false, saveExecutionProgress: false,
  },
  active: false,
};

function connect(from, ...targets) {
  workflow.connections[from] = { main: targets.map(name => [{ node: name, type: 'main', index: 0 }]) };
}

connect('Authenticated lodging request', 'Validate request');
connect('Validate request', 'Read lodging register');
connect('Read lodging register', 'Prepare lodging result');
connect('Prepare lodging result', 'Save Preferred?');
connect('Save Preferred?', 'Write Preferred checkbox', 'Return lodging report');
connect('Write Preferred checkbox', 'Verify Partner and Preferred');
connect('Verify Partner and Preferred', 'Return verified preference');
writeFileSync(process.argv[2] || '/private/tmp/mbw-lodging-partner-gateway.json', JSON.stringify(workflow, null, 2));
