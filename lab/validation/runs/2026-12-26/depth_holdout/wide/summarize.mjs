import {readFileSync,writeFileSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {sha} from '../reproduce.mjs';
const here=dirname(fileURLToPath(import.meta.url)),spec=JSON.parse(readFileSync(resolve(here,'frozen.json')));
const brief=a=>({seed:a.seed,histories:a.histories,cpuSeconds:a.cpuSeconds,engineSha256:a.engineSha256,symmetryPassCount:a.symmetry.filter(p=>!p.outside).length,symmetryCount:a.symmetry.length,symmetryFailures:a.symmetry.filter(p=>p.outside),dosePassCount:a.rows.filter(p=>!p.outside).length,doseCount:a.rows.length,doseFailures:a.rows.filter(p=>p.outside),largestAbsSymmetry:a.symmetry.reduce((a,b)=>Math.abs(a.errorPercent)>Math.abs(b.errorPercent)?a:b),width20:a.symmetry.find(p=>p.widthCm===20)});
const rawHashes={},runs={};
for(const name of ['independent','prior_seed']){
 const bytes=readFileSync(resolve(here,name+'.json')),a=JSON.parse(bytes);assert.equal(a.seed,spec.runs[name].seed);assert.equal(a.histories,spec.runs[name].histories);assert.equal(a.symmetry.length,17);assert.equal(a.rows.length,119);assert.equal(a.engineSha256,'d1555465edcd8ca4f682613afc82f08cbeb527d220dae82919cdb21f76ee0084');
 for(const p of a.symmetry)assert.equal(p.outside,Math.abs(p.errorPercent)>3*p.sePercent);
 for(const p of a.rows)assert.equal(p.outside,Math.abs(p.errorPercent)>(p.depthCm===10?0.5:2.5));
 rawHashes[name]=sha(bytes);runs[name]=brief(a);
}
const prior=brief(JSON.parse(readFileSync(resolve(here,'../symmetry5m/co60.json'))));
const diagnosticBytes=readFileSync(resolve(here,'diagnostic.json'));rawHashes.diagnostic=sha(diagnosticBytes);
const result={specificationSha256:sha(readFileSync(resolve(here,'frozen.json'))),rawHashes,runs,original100cm5m:prior,diagnostic200cm5m:brief(JSON.parse(diagnosticBytes)),allFrozenGatesPass:Object.values(runs).every(a=>a.symmetryPassCount===17&&a.dosePassCount===119),interpretation:'Enlarged geometry confirmation does not erase original finite-y/infinite-z failure. Extent200cm remains finite and no independent transport-code or apparatus validation is supplied.'};
writeFileSync(resolve(here,'summary.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result,null,2));
