"""Patch exported live n8n workflows while preserving deployed credentials and routing."""
import copy
import json
import os
import sys
import uuid
from pathlib import Path

live, relay, dest = map(Path, sys.argv[1:])
workflows = json.loads(live.read_text())
relay = json.loads(relay.read_text())
queue = next(w for w in workflows if w["id"] == "IWqCj7NQnPWGniBl")
guide = next(w for w in workflows if w["id"] == "mONpNvbX048hf9Vw")

def node(workflow, name):
    return next(n for n in workflow["nodes"] if n["name"] == name)

def code(workflow, name):
    return node(workflow, name)["parameters"]

def replace(source, old, new):
    if old not in source:
        raise ValueError("Missing workflow fragment: " + old[:80])
    return source.replace(old, new, 1)

def attach(workflow, source, target):
    workflow["connections"][source] = {"main": [[{"node": target, "type": "main", "index": 0}]]}

def clone(workflow, source, name, position):
    assert not any(n["name"] == name for n in workflow["nodes"])
    result = copy.deepcopy(node(workflow, source))
    result.update(id=str(uuid.uuid4()), name=name, position=position)
    workflow["nodes"].append(result)

build = code(queue, "Code • Build Approval Queue")
s = build["jsCode"].replace("post_tour_sightings_v4", "post_tour_sightings_v5")
s = replace(s, "const recapsByGuideServiceDate = {};", "const recapsByAssignment = new Map();")
legacy = s[s.index("  let family='';"):s.index("const assignmentsFor")]
assert "recapsByGuideServiceDate" in legacy
s = replace(s, legacy, """  if (!anchor || !assignmentActive(anchor) || serviceFamily(anchor)!=='birdwatching') continue;
  if (isoDate(anchor.service_date || anchor.tour_date || anchor.date)!==date) continue;
  if (normalizeGuide(assignmentGuide(anchor))!==guideKey) continue;
  const prior=recapsByAssignment.get(recapAssignmentId);
  if (!prior || clean(recap.submitted_at || recap.updated_at) > clean(prior.submitted_at || prior.updated_at)) recapsByAssignment.set(recapAssignmentId, recap);
}
""")
s = replace(s, "  const sameGuest=(clean(assignment.inquiry_id) && clean(assignment.inquiry_id)===clean(guest.inquiry_id)) || (clean(assignment.guest_id) && clean(assignment.guest_id)===clean(guest.guest_id));", "  const sameGuest=clean(assignment.inquiry_id)===clean(guest.inquiry_id) && Boolean(clean(guest.inquiry_id));")
s = replace(s, "const recap=recapsByGuideServiceDate[date+'|'+guideKey+'|'+family];", "const recap=recapsByAssignment.get(clean(assignment.assignment_id));")
s = replace(s, "const reference=date+'_'+guestKey+'_'+guideKey+'_'+family;", "const reference=date+'_'+guestKey+'_'+clean(assignment.assignment_id)+'_'+family;")
s = replace(s, "  output.push({json:{queue_id:", "  if (existingVersion==='post_tour_sightings_v5' && status(existing.approval_status)==='pending_review' && clean(existing.source_hash)===sourceHash) continue;\n  output.push({json:{queue_id:")
build["jsCode"] = s

review = code(queue, "Code • Apply LLM Review")
review["jsCode"] = replace(review["jsCode"], "if (approved) return { json: { ...draft, approval_status: 'APPROVED', approved_at: new Date().toISOString() } };", "if (approved) return { json: { ...draft, approval_status: 'PENDING_REVIEW', approved_at: '', error: '' } };")
notice = code(queue, "Code • Prepare Telegram Summary")
# Preserve the deployed internal destination without placing it in source.
chat = notice["jsCode"].split("chat_id:'", 1)[1].split("'", 1)[0]
assert chat.lstrip("-").isdigit()
notice["jsCode"] = r"""
const esc = value => String(value ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
return $items('Code • Apply LLM Review').map(({json:r})=>({json:{chat_id:CHAT_ID,text:[
  '<b>Sightings report ready for staff review</b>',
  'Guest: '+esc(r.first_name), 'Completed tour: '+esc(r.tour_date), 'Guide: '+esc(r.guide_names),
  'Species: '+esc(r.species_count), 'Recap: <code>'+esc(r.recap_ids)+'</code>',
  'Queue ID: <code>'+esc(r.queue_id)+'</code>',
  r.error ? esc(r.error) : 'Date, guide and booking matched. Review the draft and set Approval to APPROVED when ready.',
  '<a href="https://docs.google.com/spreadsheets/d/1rdPmYmhCehx_3bI737dkg8NyiutwIu3NAav7B-mbwlw/edit#gid=804829256">Open the approval queue</a>'
].join('\n')}}));
""".replace("CHAT_ID", json.dumps(chat))

assignments = "HTTP • Recheck Guide Assignments Before Sending"
recaps = "Google Sheets • Recheck Recaps Before Sending"
clone(queue, "HTTP • Read Guide Assignments", assignments, [720,600])
clone(queue, "Google Sheets • Read Recaps", recaps, [940,600])
attach(queue, "Google Sheets • Recheck CRM Before Sending", assignments)
attach(queue, assignments, recaps)
attach(queue, recaps, "Code • Select Approved Emails")
select = code(queue, "Code • Select Approved Emails")
s = select["jsCode"].replace("post_tour_sightings_v4","post_tour_sightings_v5")
s = replace(s, "for (const {json: guest} of $input.all())", "for (const {json: guest} of $items('Google Sheets • Recheck CRM Before Sending'))")
s = replace(s, "const seen=new Set();", r"""
const normalizeGuide=value=>clean(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'');
const assignmentRows=$items('HTTP • Recheck Guide Assignments Before Sending').flatMap(({json:x})=>Array.isArray(x.records)?x.records:Array.isArray(x.data)?x.data:[]);
const savedRecaps=$items('Google Sheets • Recheck Recaps Before Sending').map(x=>x.json);
const seen=new Set();
""")
s = replace(s, "  if (stillCompleted) seen.add(queueId);\n  return stillCompleted;", """  if (!stillCompleted) return false;
  const found=savedRecaps.filter(x=>clean(x.recap_id)===clean(r.recap_ids));
  if (found.length!==1) return false;
  const recap=found[0], guideKey=normalizeGuide(recap.guide_name), assignmentId=clean(recap.tour_id || recap.assignment_id || recap.tour_reference);
  if (!assignmentId || !guideKey || ['other','otro','tbd','pending','unassigned'].includes(guideKey) || normalizeGuide(r.guide_names)!==guideKey || clean(recap.tour_date)!==date || status(recap.recap_status)!=='submitted') return false;
  const matches=assignmentRows.filter(x=>clean(x.assignment_id)===assignmentId);
  if (matches.length!==1) return false;
  const a=matches[0];
  const name=clean(a.provider_name)==='Other'?a.provider_name_other:a.provider_name;
  if (clean(a.inquiry_id)!==clean(r.inquiry_id) || clean(a.service_date || a.tour_date || a.date)!==date || normalizeGuide(name)!==guideKey ||
      ['yes','true','1'].includes(status(a.is_deleted)) || ['cancelled','canceled','deleted'].includes(status(a.assignment_status)) ||
      !isBirding(a) || !queueId.endsWith('_'+assignmentId+'_birdwatching')) return false;
  seen.add(queueId);
  return true;""")
select["jsCode"] = s

code(guide,"Telegram • Admin Confirmation")["text"] = r"""={{ (() => {
  const x=$('Code • Normalize Recap').first().json;
  const saved=$('Code • Verify Saved Checklist').first().json;
  const esc=v=>String(v??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  const wa=['Hola, '+esc(x.guideName)+'. Tu lista de avistamientos quedó guardada.',
    'Fecha del tour: '+esc(saved.tour_date),'Especies registradas: '+esc(saved.species_count),
    'Referencia: '+esc(saved.recap_id),'Gracias por enviarla.'].join('\n');
  return ['<b>Guide checklist saved</b>','Guide: '+esc(x.guideName),'Tour date: '+esc(saved.tour_date),
    'Species: '+esc(saved.species_count),'Recap: <code>'+esc(saved.recap_id)+'</code>',
    x.bookingReference ? 'Booking assignment: '+esc(x.bookingReference) : 'Booking assignment missing. Link the checklist before preparing a guest email.',
    'WhatsApp confirmation for the guide (Spanish)','<pre>'+wa+'</pre>'].join('\n');
})() }}"""

formatter = code(relay,"Validate and Format Alert")
marker = 'const data = input.body && typeof input.body === "object" ? input.body : input;'
formatter["jsCode"] = replace(formatter["jsCode"], marker, marker + r"""
if (data.type === "mbw_guide_submission_failure") {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data.tour_date) || !/^recap_[0-9a-f-]{36}$/.test(data.recap_id) || !/^[0-9a-f-]{36}$/.test(data.attempt_id) || !/^[a-z_]{1,45}$/.test(data.error_code)) throw new Error("Invalid guide alert");
  const reasons = {contributor_not_recognized:"Contributor number not recognised",reference_conflict:"Recap reference already belongs to another checklist",workflow_timeout:"n8n timed out",workflow_http_error:"n8n returned an error",workflow_unconfirmed:"n8n could not verify the save",workflow_unavailable:"Could not reach n8n"};
  const url = "https://admin.mindobirdwatching.com/api/admin/guide-submission-attempts?reference="+data.recap_id;
  return [{json:{telegram_text:["<b>Guide checklist submission failed</b>","Tour date: "+data.tour_date,
    "Recap: <code>"+data.recap_id+"</code>","Attempt: <code>"+data.attempt_id+"</code>",
    "Reason: "+(reasons[data.error_code] || data.error_code),'<a href="'+url+'">Open submission log</a>'].join("\n")}}];
}
""")

for workflow in [queue, guide, relay]:
    for key in ("versionId", "activeVersionId", "active"):
        workflow.pop(key, None)
with os.fdopen(os.open(dest, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as f:
    json.dump([queue, guide, relay], f, indent=2)
