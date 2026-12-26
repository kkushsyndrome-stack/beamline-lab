import {readFileSync,writeFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const here=dirname(fileURLToPath(import.meta.url)),read=n=>JSON.parse(readFileSync(resolve(here,n),'utf8').replace(/^\uFEFF/,'')),out=[];
for(const beam of ['co60','mrl7']){
 const a=read(beam+'.json'),b=read(beam+'_parity.json');let err=0,se=0;
 for(const r of b.rows){const s=a.rows.find(x=>x.depthCm===r.depthCm&&x.widthCm===r.widthCm);err=Math.max(err,Math.abs(r.errorPercent-s.errorPercent));se=Math.max(se,Math.abs(r.sePercent-s.sePercent));}
 assert(err<1e-8&&se<1e-8,'dense/sparse scorer mismatch');out.push({beam,count:b.rows.length,maxResidualDifferencePercent:err,maxSEDifferencePercent:se});
}
writeFileSync(resolve(here,'parity_results.json'),JSON.stringify(out,null,2)+'\n');console.log(out);
