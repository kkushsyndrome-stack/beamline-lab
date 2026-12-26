// Frozen before holdout transport; instrument the existing scorer without production edits.
import {readFileSync, writeFileSync, existsSync} from 'node:fs';
import {resolve, dirname} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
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
const rule=JSON.parse(readFileSync(resolve(here,'frozen.json'))), beam=process.argv[2];assert(['co60','mrl7'].includes(beam));
let source=readFileSync(resolve(local,'strip_square.source.txt'),'utf8');assert.equal(sha(source),rule.inputs.strip_square);
for(const n of ['engine.js','spectra.js'])assert.equal(sha(readFileSync(resolve(local,n))),rule.inputs[n]);
const swap=(a,b)=>{assert.equal(source.split(a).length,2,'instrumentation marker '+a);source=source.replace(a,b);};
swap("from './files.mjs'",`from '${pathToFileURL(resolve(root,'lab/tools/files.mjs')).href}'`);
swap("from './dom.mjs'",`from '${pathToFileURL(resolve(root,'lab/tools/dom.mjs')).href}'`);
swap("join(src, 'engine.js')",JSON.stringify(resolve(local,'engine.js')));
swap("join(src, 'spectra.js')",JSON.stringify(resolve(local,'spectra.js')));
const rowLine=source.split('\n').find(l=>l.startsWith('const NR = 83,'));swap(rowLine,'const NR = 220, rowOf = x => x >= 0 && x < 22 ? Math.floor(x * 10) : -1;');
const atLine=source.split('\n').find(l=>l.startsWith('const at = (c, d, w) =>'));swap(atLine,'const at = (c,d,w) => {let s=0;for(let r=Math.round((d-1)*10);r<Math.round((d+1)*10);r++)s+=cell(c,r,w);return s/2;};');
source=source.slice(0,source.indexOf('const show = (q, n, plus)'));
source+=`\nconst RULE=${JSON.stringify(rule)};
const logAt=(p,x)=>{if(x<p[0][0]||x>p.at(-1)[0])throw Error('domain');let i=0;while(i<p.length-2&&x>p[i+1][0])i++;let [a,b]=[p[i],p[i+1]],f=Math.log(x/a[0])/Math.log(b[0]/a[0]);return Math.exp(Math.log(a[1])+f*Math.log(b[1]/a[1]));};
const map=RULE.mapping[name==='co60'?'a_co60':'a_mrl7'];
const side=(d,w)=>{let a=d<=10?5:10,b=d<=10?10:20;let sa=logAt(map[a].map(p=>[p.widthCm,p.sideCm]),w),sb=logAt(map[b].map(p=>[p.widthCm,p.sideCm]),w);return Math.exp(Math.log(sa)+(d-a)/(b-a)*Math.log(sb/sa));};
const rows=[];for(const d of RULE.depths)for(const w of RULE.widths){let s=side(d,w),q=est(v=>100*(at(v.squareD,d,s)/at(v.stripD,d,w)-1)),limit=d===10?0.5:2.5;rows.push({depthCm:d,widthCm:w,sideCm:s,errorPercent:q[0],sePercent:q[1],limitPercent:limit,outside:Math.abs(q[0])>limit});}
const symmetry=name==='co60'?RULE.widths.map(w=>{let q=est(v=>100*(at(v.stripY,10,w)/at(v.stripZ,10,w)-1));return {widthCm:w,errorPercent:q[0],sePercent:q[1],outside:Math.abs(q[0])>3*q[1]};}):null;
console.log(JSON.stringify({beam:name,seed,histories:per*NB,engineSha256:createHash('sha256').update(original).digest('hex'),cpuSeconds:(cpu.user+cpu.system)/1e6,rows,symmetry}));\n`;
process.argv=[process.argv[0],process.argv[1],beam,String(rule.histories),String(rule.seeds[beam])];
const generated=resolve(local,beam+'.mjs');writeFileSync(generated,source);
await import(pathToFileURL(generated).href);
