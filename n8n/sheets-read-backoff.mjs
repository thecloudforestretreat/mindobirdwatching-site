// Apply to a current export, preserving credentials, static data and unrelated nodes.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
export function protectSheetsReads(flow) {
 if (!['guq5d8gfb8kQVuvX','amJSB6Fws5BQozYM'].includes(flow.id)) return flow;
 const initial=flow.id==='guq5d8gfb8kQVuvX'?'[CORE] Sheet: Load “AI Reels”':'[CORE] Load ai_carousels';
 const reads=flow.nodes.filter(n=>n.name===initial && n.type==='n8n-nodes-base.googleSheets' && (!n.parameters.operation||n.parameters.operation==='read') && !n.onError);
 for(const read of reads) {
  const prefix='[Read quota] '+read.name;
  if(flow.nodes.some(n=>n.name===prefix+' Retry'))continue;
  const upstream=[];
  for(const [name,connection] of Object.entries(flow.connections)) for(const outputs of Object.values(connection)) for(const output of outputs) for(const edge of output||[]) if(edge.node===read.name) upstream.push(edge);
  if(!upstream.length)throw Error('Read has no input: '+read.name);
  // Preserve each invocation's input outside the retry loop; reloads must keep row filters.
  const preserve=prefix+' Input',retry=prefix+' Retry',wait=prefix+' Wait';
  const position=read.position||[0,0];
  const add=(name,type,parameters,offset,version)=>flow.nodes.push({id:'read-quota-'+flow.id+'-'+flow.nodes.length,name,type,typeVersion:version,position:[position[0]+offset,position[1]+200],parameters});
  add(preserve,'n8n-nodes-base.code',{mode:'runOnceForAllItems',jsCode:'return $input.all();'},-220,2);
  add(retry,'n8n-nodes-base.code',{mode:'runOnceForEachItem',jsCode:`const error=$json.error;\nconst message=typeof error==='string'?error:JSON.stringify(error||{});\nif(!/(\\b429\\b|quota.*exceed|too many requests|RESOURCE_EXHAUSTED)/i.test(message)) throw new Error('Google Sheets read failed with a non-quota error; inspect before retrying.');\nif($runIndex>=3)throw new Error('Google Sheets read quota retry budget exhausted after 65/130/260-second waits. No social call is retried by this handler.');\nconst original=$(${JSON.stringify(preserve)}).item.json;\nreturn {json:{...original,__sheets_read_delay_seconds:[65,130,260][$runIndex]}};`},220,2);
  add(wait,'n8n-nodes-base.wait',{resume:'timeInterval',amount:'={{ $json.__sheets_read_delay_seconds }}',unit:'seconds'},440,1.1);
  for(const edge of upstream)edge.node=preserve;
  const edge=node=>({node,type:'main',index:0});
  flow.connections[preserve]={main:[[edge(read.name)]]};
  flow.connections[retry]={main:[[edge(wait)]]};
  flow.connections[wait]={main:[[edge(read.name)]]};
  const success=flow.connections[read.name]?.main?.[0]||[];
  read.retryOnFail=false;delete read.maxTries;delete read.waitBetweenTries;read.onError='continueErrorOutput';
  flow.connections[read.name]={main:[success,[edge(retry)]]};
 }
 return flow;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){const [input,output]=process.argv.slice(2);if(!input||!output)throw Error('Usage: node n8n/sheets-read-backoff.mjs before.json after.json');const parsed=JSON.parse(fs.readFileSync(input));const flows=Array.isArray(parsed)?parsed:[parsed];flows.forEach(protectSheetsReads);fs.writeFileSync(output,JSON.stringify(parsed,null,2)+'\n');}
