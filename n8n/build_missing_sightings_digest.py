"""Build a Telegram-only daily digest from the live sightings credentials."""
import copy
import json
import os
import re
import sys
import uuid
from pathlib import Path

template_path, verified_reader_path, output_path, qa_path = map(Path, sys.argv[1:])
template = json.loads(template_path.read_text())
logic = Path(__file__).with_name("missing_sightings_digest.mjs").read_text().replace("export function ", "function ")
nodes = {n["name"]: n for n in template["nodes"]}
verified_reader = json.loads(verified_reader_path.read_text())
nodes[verified_reader["name"]] = verified_reader
match = re.search(r"""chat_id\s*:\s*['"](-100\d+)['"]""", nodes["Code • Prepare Telegram Summary"]["parameters"]["jsCode"])
if not match:
    raise ValueError("Could not resolve the existing staff Telegram destination")
chat_id = match.group(1)

def create(name, kind, x, parameters, **options):
    return {"id":str(uuid.uuid4()),"name":name,"type":"n8n-nodes-base."+kind,"typeVersion":options.pop("typeVersion",1),
            "position":[x,0],"parameters":parameters,**options}

def clone(source, name, pos):
    result = copy.deepcopy(nodes[source])
    result.update(id=str(uuid.uuid4()),name=name,position=[pos,0])
    result.pop("webhookId",None)
    return result

def read(source,name,pos):
    result=clone(source,name,pos)
    result.update(executeOnce=True,alwaysOutputData=True,retryOnFail=True,maxTries=3,waitBetweenTries=5000)
    return result

def delay(name,pos):
    return create(name,"wait",pos,{"amount":10,"unit":"seconds"},typeVersion=1.1,webhookId=str(uuid.uuid4()))

def build(qa=False):
    trigger=create("Manual • Read-only digest QA","manualTrigger",0,{}) if qa else create(
        "Daily • 09:00 Ecuador","scheduleTrigger",0,{"rule":{"interval":[{"field":"cronExpression","expression":"0 9 * * *"}]}},typeVersion=1.2)
    crm=read("Google Sheets • Read CRM Inquiries","Read CRM Inquiries",220)
    assignments=read("HTTP • Read Guide Assignments","Read Guide Assignments",660)
    checklist=read("Google Sheets • Read Saved Checklist","Read Verified Checklist Data",880)
    checklist.pop("onError",None)
    code=logic+"""
const rows=name=>$items(name).map(item=>item.json||{}).filter(row=>Object.keys(row).length);
const responses=rows("Read Guide Assignments");
if (!responses.length || !responses.every(x=>Array.isArray(x.records)||Array.isArray(x.data))) throw new Error("Guide assignment response unavailable");
const assignments=responses.flatMap(x=>Array.isArray(x.records)?x.records:x.data);
const inquiries=rows("Read CRM Inquiries");
const valueRanges=$input.first().json.valueRanges;
if (!Array.isArray(valueRanges) || valueRanges.length!==3) throw new Error("Checklist verification data unavailable");
const readSheet=(index,expected,fields)=>{
  const range=valueRanges[index];
  const sheet=String(range.range||"").split("!")[0].replaceAll("'","");
  const [head,...data]=range.values||[];
  if (sheet!==expected || !head || !fields.every(key=>head.includes(key))) throw new Error("Missing checklist sheet: "+expected);
  return data.filter(row=>row[0]).map(row=>Object.fromEntries(head.map((key,i)=>[key,row[i]])));
};
const recaps=readSheet(0,"guide_tour_recap",["recap_id","tour_id","guide_id","guide_name","tour_date","recap_status"]);
const species=readSheet(1,"guide_tour_recap_species",["recap_id","speciesCode"]);
const sightings=readSheet(2,"sightings_events",["recap_id","speciesCode","guide_id","observed_at","source","tour_id"]);
const overdue=missingSightings({inquiries,assignments,recaps,species,sightings});
const digest=renderMissingDigest(overdue);
"""
    if qa:
        code+="return [{json:{overdue, message_count:digest.length, inquiry_count:inquiries.length, assignment_count:assignments.length, recap_count:recaps.length, species_count:species.length, sightings_count:sightings.length}}];"
    else:
        code+="return digest.map(text=>({json:{text}}));"
    plan=[trigger,crm,delay("Wait • CRM quota",440),assignments,checklist,
          create("Build Missing Checklist Digest","code",1100,{"jsCode":code},typeVersion=2)]
    if not qa:
        telegram=clone("Telegram • Queue Ready","Telegram • Staff Digest",1320)
        telegram["parameters"]["chatId"]=chat_id
        telegram["parameters"]["text"]="={{ $json.text }}"
        plan.append(telegram)
    connections={a["name"]:{"main":[[{"node":b["name"],"type":"main","index":0}]]} for a,b in zip(plan,plan[1:])}
    return {"id":"MBWMissingRecapQA" if qa else "MBWMissingRecapDaily",
            "name":"MBW - Missing Checklist Digest - Read-Only QA" if qa else "MBW - Daily Missing Birding Checklists",
            "active":False,"nodes":plan,"connections":connections,
            "settings":{"timezone":"America/Guayaquil","executionOrder":"v1","saveManualExecutions":True}}

for path,value in [(output_path,build()),(qa_path,build(qa=True))]:
    with os.fdopen(os.open(path,os.O_WRONLY|os.O_CREAT|os.O_TRUNC,0o600),"w") as f:
        json.dump([value],f,indent=2)
