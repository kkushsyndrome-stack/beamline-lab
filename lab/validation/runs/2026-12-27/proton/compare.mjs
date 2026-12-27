// Run from lab: node validation/runs/2026-12-27/proton/compare.mjs
// Bench loader/instruments are the same public path as tools/truth.mjs.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const here = new URL('./', import.meta.url);
globalThis.window = globalThis;
await import('../../../../src/engine.js');
const B = globalThis.BeamEngine;
window.BL = { B, views: {}, h() {}, fmt: { sig: (x,n=3)=>Number(x).toPrecision(n), fix:(x,n)=>Number(x).toFixed(n), int:x=>String(Math.round(x)), pct:x=>(100*x).toFixed(2)+'%' }, store:{ get:(k,d)=>d,set(){} } };
for(const k of ['addStyle','addPresets','registerBenchPresets','clear','css','toast','go','save','addSection','addModule','addScene','alias']) BL[k]=()=>'';
BL.ui={reduced:()=>true}; BL.s2=new Proxy({},{get:()=>()=>''});
await import('../../../../src/spectra.js');
await import('../../../../src/bench.js');
await import('../../../../src/labs.js');
const {bench, metrics:M}=BL, water=B.MATS.find(m=>m.key==='water');
const ref=JSON.parse(readFileSync(new URL('references.json',here),'utf8'));
const nist=ref.nist.map(r=>({...r,engine:B.ptab(water.pRange,r.energy_MeV)})).map(r=>({...r,difference_pct:100*(r.engine/r.csda_g_cm2-1),pass_1_5pct:Math.abs(r.engine/r.csda_g_cm2-1)<0.015}));
const runs=[];
const hArg=process.argv.find(x=>x.startsWith('--h='));
const h=hArg?Number(hArg.split('=')[1]):0.25;
const n=Number(process.env.PROTON_N||50000);
const energies=h===0.25?ref.measured:ref.measured.filter(r=>[70.2,150.2,228.7].includes(r.energy_MeV));
for(const r of energies) for(const seed of [5,17,29]) {
 const sc=BL.resolveScene(BL.sceneById('bragg'));
 bench.load({...sc,grid:[Math.round(40/h),Math.round(25/h),h],source:{...sc.source,E:r.energy_MeV}});
 B.seed(seed); B.run(bench.W,bench.beams,n);
 const curve=bench.depthCurve().dose,pk=M.peak(curve),r80=M.fall(curve,0.8,pk),r90=M.fall(curve,0.9,pk);
 const row={...r,seed,h_cm:h,histories:n,peak_cm:pk.x,r80_cm:r80,r90_cm:r90,delta_r80_mm:10*(r80-r.r80_cm),delta_r90_mm:10*(r90-r.r90_cm),csda_cm:B.ptab(water.pRange,r.energy_MeV)};
 runs.push(row); console.log(JSON.stringify(row));
}
writeFileSync(new URL(h===0.25?'comparison.json':'comparison-fine.json',here),JSON.stringify({created_utc:new Date().toISOString(),nist,runs},null,2)+'\n');
