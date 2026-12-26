import {readFileSync,writeFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const here=resolve(dirname(fileURLToPath(import.meta.url)),process.argv[2]==='normalized'?'normalized':'.'), read=n=>JSON.parse(readFileSync(resolve(here,n),'utf8').replace(/^\uFEFF/,''));
const frozen=read('frozen.json'), summaries=[], hashes={},symmetry={};
for(const beam of ['co60','mrl7']) {
 const result=read(beam+'.json');assert.equal(result.seed,frozen.seeds[beam]);assert.equal(result.histories,frozen.histories);assert.equal(result.rows.length,frozen.widths.length*frozen.depths.length);
 hashes[beam]=createHash('sha256').update(readFileSync(resolve(here,beam+'.json'))).digest('hex');
 symmetry[beam]=result.symmetry===null?null:{count:result.symmetry.length,outside:result.symmetry.filter(r=>r.outside)};
 for(const d of frozen.depths){const rows=result.rows.filter(r=>r.depthCm===d), worst=rows.reduce((a,b)=>Math.abs(a.errorPercent)>Math.abs(b.errorPercent)?a:b);assert(rows.every(r=>Number.isFinite(r.errorPercent)&&Number.isFinite(r.sePercent)&&r.limitPercent===(d===10?0.5:2.5)));summaries.push({beam,depthCm:d,count:rows.length,outsideCount:rows.filter(r=>r.outside).length,...Object.fromEntries(['widthCm','errorPercent','sePercent','limitPercent'].map(k=>[k,worst[k]])),maxAbsPlus196SE:Math.max(...rows.map(r=>Math.abs(r.errorPercent)+1.96*r.sePercent))});}
}
writeFileSync(resolve(here,'summary.json'),JSON.stringify({hashes,summaries,symmetry,allCentralGatesPass:summaries.every(s=>s.outsideCount===0),allSymmetryGatesPass:Object.values(symmetry).every(s=>s===null||s.outside.length===0)},null,2)+'\n');
console.table(summaries);
