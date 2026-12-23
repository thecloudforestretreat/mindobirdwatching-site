import test from 'node:test';
import assert from 'node:assert/strict';
import {decideGuideInvitation} from '../scripts/patch-crm-guide-invite-reconciliation.mjs';

const assignment={assignment_id:'assignment',calendar_sync_status:'synced'};
const provider={calendar_event_id:'event',guide_email:'guide@example.invalid'};
const decide=(event, action='reconcile_assignment_invite', changes={})=>decideGuideInvitation({
  assignment,provider,event:{id:'event',...event},request:{action,...changes}
});

test('existing matching guest is reconciled even for an explicit invite request',()=>{
  for(const action of ['reconcile_assignment_invite','invite_assignment_provider']){
    const result=decide({attendees:[{email:'GUIDE@example.invalid',responseStatus:'needsAction'}]},action);
    assert.equal(result.route,'write');
    assert.equal(result.record.calendar_sync_status,'guide_invited');
  }
});

test('reconciliation cannot send or replace an invitation',()=>{
  assert.equal(decide({attendees:[]}).route,'respond');
  const mismatch=decide({attendees:[{email:'other@example.invalid'}]},'reconcile_assignment_invite',{replace_existing_guest:true});
  assert.equal(mismatch.route,'write');
  assert.equal(mismatch.record.calendar_sync_status,'guide_invitation_review');
});

test('unverified Calendar responses cannot send or overwrite the status',()=>{
  for(const event of [{id:'wrong'}, {attendeesOmitted:true}, {error:{message:'quota'}}, {status:'cancelled'}]){
    const result=decide(event,'invite_assignment_provider');
    assert.equal(result.route,'respond');
    assert.equal(result.response.ok,false);
  }
});

test('a matching current RSVP avoids a redundant Sheet write',()=>{
  const result=decideGuideInvitation({
    assignment:{...assignment,calendar_sync_status:'guide_accepted_end_tbd'},provider,
    event:{id:'event',attendees:[{email:provider.guide_email,responseStatus:'accepted'}]},
    request:{action:'reconcile_assignment_invite'}
  });
  assert.equal(result.route,'respond');
  assert.equal(result.response.record.calendar_sync_status,'guide_accepted_end_tbd');
});

test('a verified absent guest only goes to send on explicit invite',()=>{
  assert.equal(decide({},'invite_assignment_provider').route,'send');
  assert.equal(decide({attendees:[{email:'other@example.invalid'}]},'invite_assignment_provider').route,'write');
});
