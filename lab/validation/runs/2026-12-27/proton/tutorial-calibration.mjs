// Run from lab using the ordinary source loader. No generated-page rebuild is needed.
import { boot } from '../../../../tools/dom.mjs';
import { writeFileSync } from 'node:fs';
const app=boot({mods:['mods/particles.js'],quiet:true});
if(app.errors.length) throw new Error(JSON.stringify(app.errors));
const P=app.BL.particles;
const runs=[];
for(const [E,spread,histories,seed] of [[150,0,60000,7],[150,0,20000,7],[150,1,60000,7],[150,1,20000,7],[100,0,60000,7]]) {
 const spec={E,sigE:E*spread/100,h:0.1,tune:true,seed};
 const job=P.mcJob(spec);job.run(histories);const r=job.result();
 runs.push({spec,histories,Erun:r.Erun,metrics:r.m,standard_errors:r.se});
 console.log(JSON.stringify(runs.at(-1)));
}
app.visit('particles-bragg');
await app.until(()=>/Done/.test(app.text('#pt-bragg-status')),90000);
app.input('#pt-bragg-E','150');app.input('#pt-bragg-spread','0');app.input('#pt-bragg-n','60000');
app.click('#pt-bragg-run');
await app.until(()=>/Done/.test(app.text('#pt-bragg-status'))&&/60[   ,]?000/.test(app.text('#pt-bragg-status')),90000);
const pick=a=>Object.fromEntries(['r80','r90','r50','ratio','falloff','width80','sig','sigStrag','sigSpread'].map(k=>[k,a[k]]));
const slabs=[];
const wetShift=P.rangeThrough(150,[['water',4],['lung',6]]).depth-P.rangeOf(150,'water');
for(const seed of [11,12]) {
 const one=slab=>{const j=P.mcJob({E:150,h:0.1,tune:true,slabs:slab,seed});j.run(20000);return j.result().m.r80;};
 const water=one([]),bone=one([['bone',4,6]]),lung=one([['lung',4,10]]);
 slabs.push({seed,histories:20000,water_r80_cm:water,bone_r80_cm:bone,lung_r80_cm:lung,bone_shift_cm:water-bone,lung_shift_cm:lung-water,wet_lung_shift_cm:wetShift,lung_difference_mm:10*(lung-water-wetShift)});
}
const result={runs,slabs,page:{initial_energy_MeV:150,initial_spread_pct:0,histories:60000,seed:7,grid_cm:0.1,status:app.text('#pt-bragg-status'),table:app.text('#pt-bragg-tbl')},analytic:{zero:pick(P.braggCurve(150,0)),one_percent:pick(P.braggCurve(150,1.5))}};
writeFileSync(new URL('tutorial-calibration.json',import.meta.url),JSON.stringify(result,null,2)+'\n');
console.log(result.page.status);console.log(result.page.table);
