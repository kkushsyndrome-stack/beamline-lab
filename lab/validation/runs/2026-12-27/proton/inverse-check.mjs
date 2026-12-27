// Read-only check of exported forward/inverse range interpolation.
import { writeFileSync } from 'node:fs';
globalThis.window=globalThis;
await import('../../../../src/engine.js');
const B=BeamEngine, w=B.MATS.find(m=>m.key==='water');
const rows=[70.2,150.2,228.7].map(E=>({E_MeV:E,zero_step_inverse_MeV:B.pinv(w.pRange,B.ptab(w.pRange,E)),energy_gain_MeV:B.pinv(w.pRange,B.ptab(w.pRange,E))-E}));
// Isolate interpolation only: constant residual-range decrements; no scattering/nuclear/straggling.
const deterministic=[];
for(const E0 of [70.2,150.2,228.7]) for(const h of [0.25,0.05,0.01]) {
 let E=E0,range=0,k=0;
 for(;k<200000&&E>B.HCUT;k++) {
  const R=B.ptab(w.pRange,E),t=Math.min(h,0.2*R+0.002,R);
  E=t>=R?0:Math.min(E,B.pinv(w.pRange,R-t));range+=t;
 }
 deterministic.push({E0_MeV:E0,step_cm:h,total_path_cm:range,reference_csda_cm:B.ptab(w.pRange,E0),steps:k});
}
const result={zero_step:rows,deterministic};
console.log(JSON.stringify(result,null,2));
writeFileSync(new URL('inverse-check.json',import.meta.url),JSON.stringify(result,null,2)+'\n');
