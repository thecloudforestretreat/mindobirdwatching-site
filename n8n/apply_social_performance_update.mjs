import fs from 'node:fs';
import { patchJanuaryInstagramReach } from './january-instagram-reach.mjs';
const [input,output]=process.argv.slice(2);
if(!input||!output)throw new Error('Usage: node n8n/apply_social_performance_update.mjs input.json output.json');
const patches=JSON.parse(fs.readFileSync(new URL('./social-performance-patches.json',import.meta.url)));
const parsed=JSON.parse(fs.readFileSync(input)),flows=Array.isArray(parsed)?parsed:[parsed];
for (const flow of flows) {
  const patch = patches[flow.id];
  if (!patch) continue;
  for (const [name, parameters] of Object.entries(patch)) {
    const node = flow.nodes.find(candidate => candidate.name === name);
    if (!node) throw new Error('Missing node '+name);
    if (flow.id === '1aXsKx5WtUiHdEVC' && name === '[REPORT] Build Dashboard Payload') {
      const currentCode = node.parameters.jsCode;
      const hasDurableTiming = currentCode?.includes('state.report_attempts_v1') &&
        currentCode.includes('timing_24h_samples_v1') && currentCode.includes('post.measurement_captures');
      node.parameters = { ...parameters, ...node.parameters,
        jsCode: patchJanuaryInstagramReach(hasDurableTiming ? currentCode : parameters.jsCode) };
    } else {
      node.parameters = parameters;
    }
  }
}
fs.writeFileSync(output,JSON.stringify(parsed,null,2)+'\n');
