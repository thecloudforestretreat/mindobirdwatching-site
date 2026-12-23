import {readFileSync, writeFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';

export function decideGuideInvitation({assignment, provider, event, request}) {
  const normalize = value => String(value ?? '').trim().toLowerCase();
  const status = normalize(assignment.calendar_sync_status);
  const response = (record, outcome) => ({
    ok: true, action: request.action, record, reconciliation: outcome,
    guide_invited: /^guide_(invited|accepted|declined|tentative)(?:_end_tbd)?$/.test(record.calendar_sync_status)
  });
  if (event.error || event.id !== provider.calendar_event_id || event.status === 'cancelled' || event.attendeesOmitted) {
    return {route:'respond', response:{ok:false, error:'Calendar could not verify the existing event and guest list.'}};
  }

  const attendees = (event.attendees || []).filter(attendee => normalize(attendee.email));
  const matching = attendees.find(attendee => normalize(attendee.email) === normalize(provider.guide_email));
  const otherGuests = attendees.some(attendee => attendee !== matching && !attendee.organizer && !attendee.self);
  const reconcile = request.action === 'reconcile_assignment_invite';
  if (!matching && !reconcile && (!otherGuests || request.replace_existing_guest === true)) return {route:'send'};

  const next = matching
    ? ({accepted:'guide_accepted',declined:'guide_declined',tentative:'guide_tentative'})[matching.responseStatus] || 'guide_invited'
    : otherGuests ? 'guide_invitation_review' : 'synced';
  const calendar_sync_status = next + (status.endsWith('_end_tbd') ? '_end_tbd' : '');
  const outcome = matching ? 'existing_guest' : otherGuests ? 'different_guest' : 'guest_absent';
  if (status === calendar_sync_status && !assignment.calendar_sync_error) {
    return {route:'respond', response:response(assignment,outcome)};
  }
  const record = {...assignment, calendar_sync_status, calendar_sync_error:''};
  return {route:'write', record, response:response(record,outcome)};
}

export function patchWorkflow(workflow, auth) {
  const nodes = workflow.nodes;
  const links = workflow.connections;
  const node = name => {
    const result = nodes.find(item => item.name === name);
    if (!result) throw new Error('Missing workflow node: '+name);
    return result;
  };
  function add(name, template, position, parameters, overrides = {}) {
    if (nodes.some(item => item.name === name)) throw new Error('Workflow already has '+name);
    nodes.push({...structuredClone(node(template)), id:randomUUID(), name, position, parameters, ...overrides});
  }
  function wire(source,...targets) {
    links[source]={main:targets.map(target=>[{node:target,type:'main',index:0}])};
  }
  const webhook='Webhook - Reconcile Guide Invite';
  const calendar='Google Calendar - Verify Assigned Guide';
  const decide='Decide Existing Guide Invite';
  const route='Route Existing Guide Invite';
  const write='Write Reconciled Guide Status';
  const finish='Finalize Existing Guide Invite';
  const respond='Respond to Admin Page';
  const code=(name,position,jsCode)=>add(name,'Prepare Guide Calendar Invite',position,{jsCode});
  const action='reconcile_assignment_invite';
  const normal=node('Normalize Request').parameters;
  const actionLine="const action = String(body.action || '').trim();";
  if(!normal.jsCode.includes(actionLine))throw new Error('Unexpected Normalize Request structure');
  normal.jsCode=normal.jsCode.replace(actionLine,actionLine+`
const reconciliationWebhook = $('${webhook}').isExecuted;
if (reconciliationWebhook !== (action === '${action}')) throw new Error('Unsupported action for this webhook.');`);
  add(webhook,'Webhook - CRM Admin API',[-528,1320],{
    httpMethod:'POST',path:'mbw-crm-reconcile-guide-invite',authentication:'headerAuth',responseMode:'responseNode',options:{}
  },{webhookId:randomUUID(),credentials:auth});
  wire(webhook,'Normalize Request');

  const actions=node('Switch - Action').parameters.rules.values;
  const inviteIndex=actions.findIndex(rule=>rule.conditions.conditions.some(item=>item.rightValue==='invite_assignment_provider'));
  if(inviteIndex<0)throw new Error('Missing invite action');
  const rule=structuredClone(actions[inviteIndex]);
  rule.conditions.conditions[0].rightValue=action;
  actions.splice(inviteIndex+1,0,rule);
  links['Switch - Action'].main.splice(inviteIndex+1,0,[{node:'Read CRM Assignments',type:'main',index:0}]);

  const processor=node('Process CRM Assignments').parameters;
  const branch="if (action === 'invite_assignment_provider') {";
  if(!processor.jsCode.includes(branch))throw new Error('Unexpected assignment processor');
  processor.jsCode=processor.jsCode.replace(branch,`if (action === 'invite_assignment_provider' || action === '${action}') {`);
  const mealRule=node('Route Guide Invite Meal Lookup').parameters.rules.values[0].conditions.conditions[0];
  mealRule.leftValue=mealRule.leftValue.replace("return !!String(a.inquiry_id", "return a._action !== 'reconcile_assignment_invite' && !!String(a.inquiry_id");

  const readParams=structuredClone(node('Google Calendar - Check Assignment Event').parameters);
  readParams.calendar.value='={{ $json.calendar_id }}';
  readParams.eventId='={{ $json.calendar_event_id }}';
  add(calendar,'Google Calendar - Check Assignment Event',[1504,2420],readParams,{onError:'continueRegularOutput',alwaysOutputData:true});
  code(decide,[1720,2420],`
const decide = ${decideGuideInvitation.toString()};
const provider = $('Prepare Guide Calendar Invite').item.json;
const assignment = $('Process CRM Assignments').item.json;
const request = $('Normalize Request').first().json;
const decision = decide({assignment,provider,event:$json || {},request});
return [{json:{...provider,...decision.record,route:decision.route,reconciliationResponse:decision.response}}];
`);
  const switchRule=value=>({conditions:{options:{caseSensitive:true,leftValue:'',typeValidation:'strict'},conditions:[{
    leftValue:'={{$json.route}}',rightValue:value,operator:{type:'string',operation:'equals'}
  }],combinator:'and'}});
  add(route,'Route CRM Assignments',[1936,2420],{rules:{values:['send','write'].map(switchRule)},options:{fallbackOutput:'extra'}});
  const writeParams=structuredClone(node('Write Guide Invite State').parameters);
  writeParams.operation='update';
  writeParams.columns.value={
    assignment_id:'={{ $json.assignment_id }}',
    calendar_sync_status:'={{ $json.calendar_sync_status }}',
    calendar_sync_error:'={{ $json.calendar_sync_error }}'
  };
  add(write,'Write Guide Invite State',[2152,2464],writeParams,{onError:'continueRegularOutput',alwaysOutputData:true,retryOnFail:false});
  code(finish,[2368,2420],`
const decision = $('Decide Existing Guide Invite').item.json;
const result = decision.reconciliationResponse;
if (decision.route !== 'write') return [{json:result}];
const saved = $json || {};
if (!saved.error && saved.assignment_id === result.record.assignment_id && saved.calendar_sync_status === result.record.calendar_sync_status) return [{json:result}];
return [{json:{...result,status_saved:false}}];
`);
  wire('Prepare Guide Calendar Invite',calendar);
  wire(calendar,decide);
  wire(decide,route);
  wire(route,'Google Calendar - Invite Assigned Guide',write,finish);
  wire(write,finish);
  wire(finish,respond);

  // The calendar mutation is never retried. A temporary Sheets refusal can be
  // retried only on the idempotent status-write step.
  const inviteWrite=node('Write Guide Invite State');
  inviteWrite.onError='continueRegularOutput';
  inviteWrite.alwaysOutputData=true;
  const finalize=node('Finalize Guide Calendar Invite').parameters;
  finalize.jsCode=`
const assignment = $('Process CRM Assignments').item.json;
const expected = $('Build Guide Invite State').item.json;
const saved = $json || {};
const {_route,_action,...record} = {...assignment,...expected};
const verified = !saved.error && saved.assignment_id === expected.assignment_id && saved.calendar_sync_status === expected.calendar_sync_status;
return [{json:{ok:verified && !expected.calendar_sync_error,action:_action,record,
  guide_invited:verified && !expected.calendar_sync_error,
  error:expected.calendar_sync_error || (verified ? '' : 'Calendar updated but CRM could not confirm the invite status.')}}];
`;
  return workflow;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , source, destination, authPath] = process.argv;
  const workflow=JSON.parse(readFileSync(source,'utf8'));
  const auth=JSON.parse(readFileSync(authPath,'utf8'));
  writeFileSync(destination,JSON.stringify(patchWorkflow(workflow,auth)));
}
