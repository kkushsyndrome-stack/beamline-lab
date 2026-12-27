// Frozen before holdout transport; instrument the existing scorer without production edits.
import {readFileSync, writeFileSync, existsSync} from 'node:fs';
import {resolve, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {frozenRule,normalizedSource,transport} from './reproduce.mjs';
const here=dirname(fileURLToPath(import.meta.url)), root=resolve(here,'../../../../..'), local=resolve(root,'lab/local/finish/depth');
const sha=x=>createHash('sha256').update(x).digest('hex');
const widths=[2,2.25,2.5,2.75,3,3.5,4,4.5,5,6,7,8.5,10,12.5,15,17.5,20], depths=[5,7.5,10,12.5,15,17.5,20];
if(process.argv[2]==='freeze') {
  assert(!existsSync(resolve(here,'frozen.json')), 'already frozen; do not overwrite after transport');
  const historical=readFileSync(resolve(here,'../depth_mapping/results.json'));
  const inputs={};
  for(const name of ['engine.js','spectra.js']) {const bytes=readFileSync(resolve(root,'lab/src',name));writeFileSync(resolve(local,name),bytes);inputs[name]=sha(bytes);}
  const source=readFileSync(resolve(root,'lab/tools/strip_square.mjs'),'utf8');writeFileSync(resolve(local,'strip_square.source.txt'),source);inputs.strip_square=sha(source);
  const prior=JSON.parse(historical);
  const rule={frozenAt:new Date().toISOString(),widths,depths,histories:1000000,seeds:{co60:6261301,mrl7:6261302},interpolation:'log(side) linear in log(width) within each depth row; log(side) linear in depth between frozen 5/10/20 cm rows; no extrapolation',gates:'central absolute residual <=0.5% at 10 cm and <=2.5% elsewhere; do not substitute confidence limits for central-value gates',bands:'mean dose over depth +/-1 cm; 0.1 cm scoring rows; same bands at 5/10/20 as strip_square',mapping:prior.mapping,trainingProvenance:prior.provenance,trainingResultsSha256:sha(historical),inputs};
  writeFileSync(resolve(here,'frozen.json'),JSON.stringify(rule,null,2)+'\n');console.log('FROZEN',sha(JSON.stringify(rule)));process.exit(0);
}
const beam=process.argv[2],{base}=normalizedSource(beam);
const run={histories:frozenRule.histories,seed:frozenRule.seeds[beam]};
if(process.argv.includes('--dry-run')){
 console.log(JSON.stringify({beam,...run,scorerSha256:sha(base),transport:false}));
}else await transport(base,beam,run);
