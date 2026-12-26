// Run from repository root: node lab/validation/runs/2026-12-26/layers/compare.mjs
import { boot } from '../../../../tools/dom.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
const out=fileURLToPath(new URL('.',import.meta.url));
const rows=f=>readFileSync(join(out,f),'utf8').trim().split(/\r?\n/).map(JSON.parse);
const {BL}=boot({mods:['mods/hpdose.js'],quiet:true}), H=BL.hpdose;
const hash=p=>createHash('sha256').update(readFileSync(p)).digest('hex');
const evaluated=[];
for(const [dataset,file] of [['historical16','original16.jsonl'],['fresh','fresh_mc.jsonl']]){
 for(const p of rows(file)){
  const concrete=p.concrete_cm??20, shields=[{mat:p.inner,cm:p.cm},{mat:'concrete',cm:concrete}];
  const current=H.lineT(p.E,shields,true);
  // The old product approximation uses today's single-material model, multiplying the two independent transmissions.
  const oldProduct=shields.reduce((v,s)=>v*H.lineT(p.E,[s],true),1);
  evaluated.push({...p,dataset,concrete_cm:concrete,current,oldProduct,currentOverMC:current/p.mean,oldProductOverMC:oldProduct/p.mean,currentRelativeError:current/p.mean-1,oldProductRelativeError:oldProduct/p.mean-1,currentResidualSE:(current-p.mean)/p.SE});
 }
}
const gates=[[.316,.5,.01158],[.468,2,.00291],[.661655,2,.01694],[1.25,4,.02542]].map(([E,cm,reference])=>{
 const actual=H.lineT(E,[{mat:'lead',cm},{mat:'concrete',cm:20}],true), ratio=actual/reference;
 return {E,cm,reference,actual,ratio,passed:ratio>1&&ratio<1.25,criterion:'strictly 1 < current/reference < 1.25',source:'lab/tools/t_hpdose.mjs:162'};
});
const result={evaluated_at:new Date().toISOString(),entry:'boot({mods:[mods/hpdose.js],quiet:true}).BL.hpdose.lineT(E,shields,true)',source_sha256:hash('lab/src/mods/hpdose.js'),harness_sha256:hash('lab/tools/dom.mjs'),oldProductDefinition:'lineT(E,[inner],true) * lineT(E,[concrete],true)',historical_regression_gates:gates,rows:evaluated};
writeFileSync(join(out,'comparison.json'),JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({source_sha256:result.source_sha256,rows:evaluated.map(p=>({dataset:p.dataset,inner:p.inner,E:p.E,cm:p.cm,concrete_cm:p.concrete_cm,MC:p.mean,SE:p.SE,currentOverMC:p.currentOverMC,oldProductOverMC:p.oldProductOverMC}))},null,2));
