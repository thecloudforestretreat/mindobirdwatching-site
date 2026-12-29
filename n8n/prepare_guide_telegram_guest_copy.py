"""Prepare the targeted production workflow and isolated Telegram smoke test."""
import copy
import json
import os
import re
import sys
import uuid
from pathlib import Path

source, examples_file, production_file, qa_file = map(Path, sys.argv[1:])
workflows = {w["id"]: w for w in json.loads(source.read_text())}
guide = workflows["mONpNvbX048hf9Vw"]
queue = workflows["IWqCj7NQnPWGniBl"]
relay = workflows["WhqcuOMUchcBSXej"]
messages = Path(__file__).with_name("guide_telegram_messages.mjs").read_text().replace("export function ", "function ")
examples = json.loads(examples_file.read_text())

def node(workflow, name):
    return next(n for n in workflow["nodes"] if n["name"] == name)

def save(path, value):
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as f:
        json.dump(value, f, indent=2)

notify = node(guide, "Code • Notify for New Save")
notify["parameters"]["jsCode"] = messages + """
const verified = $('Code • Verify Saved Checklist');
if (!verified.isExecuted || !verified.first().json.new_write) return [];
const receipt = verified.first().json;
const checklist = $('Code • Normalize Recap').first().json;
return [guideReceiptMessage(checklist,receipt), ...guestChecklistMessages(checklist,receipt)].map(text=>({json:{text}}));
"""
telegram = node(guide, "Telegram • Admin Confirmation")
telegram["parameters"]["text"] = "={{ $json.text }}"
production = copy.deepcopy(guide)
for key in ("activeVersionId", "versionId", "active"):
    production.pop(key, None)
save(production_file, [production])

approval = node(queue, "Code • Prepare Telegram Summary")["parameters"]["jsCode"]
failure = node(relay, "Validate and Format Alert")["parameters"]["jsCode"]
# This isolated manual-trigger test has no webhook or external input. It exercises
# formatting and delivery without copying the production relay authentication secret.
failure, removed = re.subn(r'if \(provided !== "[^"]+"\) throw new Error\("Unauthorized attribution alert"\);',
                           "", failure)
if removed != 1:
    raise ValueError("Expected production relay authentication guard before building test")

fixture = {
    "guideName": "QA guide",
    "tourType": "half_day",
    "routeName": "Synthetic route",
    "bookingReference": "QA-ONLY",
    "species": [
        {"englishName": "Test bird A", "spanishName": "Ave de prueba A", "quantity": 1, "seen_or_heard": "seen"},
        {"englishName": "Test bird B", "spanishName": "Ave de prueba B", "quantity": 2, "seen_or_heard": "heard"},
    ],
}
receipt = {
    "new_write": True, "tour_date": "2099-12-30", "species_count": 2,
    "recap_id": "recap_eabe9633-865c-4755-9529-4660fd0bf916",
}
alert = {
    "type": "mbw_guide_submission_failure", "tour_date": receipt["tour_date"],
    "recap_id": receipt["recap_id"], "attempt_id": "e06736f0-1a93-479a-a0bc-49dbda79e15a",
    "error_code": "reference_conflict",
}
review = {
    "first_name": "QA guest", "tour_date": receipt["tour_date"], "guide_names": fixture["guideName"],
    "species_count": 2, "recap_ids": receipt["recap_id"], "queue_id": "QA-ONLY",
}

qa_source = "\n".join([
    "function approval($items) {", approval, "}",
    "function failure($input) {", failure, "}",
    "function notification($) {", notify["parameters"]["jsCode"], "}",
    "const fixture=" + json.dumps(fixture) + ", receipt=" + json.dumps(receipt) + ";",
    "const examples=" + json.dumps(examples) + ";",
    "const approvalText=approval(()=>[{json:" + json.dumps(review) + "}])[0].json.text;",
    "const failureText=failure({first:()=>({json:{headers:{},body:" + json.dumps(alert) + "}})})[0].json.telegram_text;",
    "const testMessages=notification(name=>({isExecuted:true,first:()=>({json:name==='Code • Verify Saved Checklist'?receipt:fixture})})).map(r=>r.json.text);",
    messages,
    "const prefix='<b>QA TEST · no guest message sent</b>\\n';",
    "return [approvalText,failureText,...testMessages].map(text=>({json:{text:prefix+text}}))",
    "  .concat(examples.flatMap(({checklist,receipt})=>guestChecklistMessages(checklist,receipt).map(text=>({json:{text:'<b>Verified tour example · copy below</b>\\n'+text}}))));",
])
# The formatter is defined once at the QA top level for real tour examples and
# separately inside the production notification wrapper to exercise that node.
telegram_test = copy.deepcopy(telegram)
telegram_test.update({"id":str(uuid.uuid4()),"name":"Telegram • Staff smoke test","position":[500,0]})
qa_id = "MBWGuideTgQaDec30"
qa = {
    "id": qa_id, "name": "MBW - Staff Telegram Sightings Smoke Test", "active": False,
    "settings":{"executionOrder":"v1","saveManualExecutions":True},
    "nodes":[
        {"id":str(uuid.uuid4()),"name":"Manual Trigger","type":"n8n-nodes-base.manualTrigger","typeVersion":1,"position":[0,0],"parameters":{}},
        {"id":str(uuid.uuid4()),"name":"Format safe Telegram fixtures","type":"n8n-nodes-base.code","typeVersion":2,"position":[250,0],"parameters":{"jsCode":qa_source}},
        telegram_test,
    ],
    "connections":{
        "Manual Trigger":{"main":[[{"node":"Format safe Telegram fixtures","type":"main","index":0}]]},
        "Format safe Telegram fixtures":{"main":[[{"node":telegram_test["name"],"type":"main","index":0}]]},
    },
}
save(qa_file, [qa])
