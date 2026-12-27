import {writeFileSync,existsSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {normalizedSource,wideSource,sha,transport} from '../reproduce.mjs';
const here=dirname(fileURLToPath(import.meta.url));
const {source,spec:recorded}=wideSource();
if(process.argv[2]==='freeze'){
 const reconstructed=normalizedSource('co60');
 assert(!existsSync(resolve(here,'frozen.json')),'refuse overwrite frozen specification');
 const spec={frozenAt:new Date().toISOString(),beam:'co60',geometry:{depthCm:40,widthYCm:200,sourceYCm:100,cellCm:0.25,z:'unbounded'},intervention:'only NY400 to800 and YC50 to100 relative to saved normalized scorer; tracked engine and spectrum bytes unchanged',batches:20,widths:reconstructed.rule.widths,depths:reconstructed.rule.depths,gates:{symmetry:'all17 absolute parallel stripY/stripZ minus1 percent <=3 paired delete-one-batch jackknife SE; no floor',dose:'all119 absolute central residuals <=0.5% at10cm and <=2.5% elsewhere; same normalized mapping and anchors'},runs:{independent:{seed:6261331,histories:5000000},prior_seed:{seed:6261311,histories:1000000}},sourceSha256:sha(source),reconstructedNormalizedSourceSha256:sha(reconstructed.source),priorEvidence:'symmetry5m/co60.json remains failed; same-seed6261321 widened diagnostic is not independent confirmation',freshSeedPrecheck:'6261331 had no matches in lab/validation json/txt/md before this specification was created'};
 writeFileSync(resolve(here,'frozen.json'),JSON.stringify(spec,null,2)+'\n');console.log('Frozen independent and prior-seed wide-geometry runs');
}else{
 const which=process.argv[2];
 assert(Object.hasOwn(recorded.runs,which),'run must be independent or prior_seed');
 const run=recorded.runs[which];
 if(process.argv.includes('--dry-run')){
  console.log(JSON.stringify({beam:'co60',...run,scorerSha256:sha(source),transport:false}));
 }else await transport(source,'co60',run,{wide:true});
}
