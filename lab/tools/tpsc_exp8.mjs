import { load, phantom, job, axisAt, rowOf, pen } from './tpsc_lib.mjs';
const BL = load(), T = BL.tpscalc;
const gW = phantom(0.25, [], [], {});
for (const a of ['epl', 'pbc', 'ccc']) for (const wd of [0, 30, 60]) {
  const j = job(gW, a, { width: 10, isoDepth: 10 }); j.beams[0].wedge = wd; j.beams[0].wedgeDir = 1;
  const d = T.compute(j).dose, r = rowOf(gW, d, 10), at = x => r.find(p => p[0] > x)[1];
  let nn = 0; for (const v of d) if (!isFinite(v)) nn++;
  console.log(a, 'wedge', wd, 'axis', axisAt(gW, d, 10, 0.2).toFixed(1), 'x=-3:', at(-3).toFixed(1), 'x=+3:', at(3).toFixed(1), 'nan', nn);
}
{ const j = job(gW, 'ccc', { width: 6, isoDepth: 10 }); j.beams[0].offset = 4; const d = T.compute(j).dose, r = rowOf(gW, d, 10); const mx = r.reduce((a, b) => b[1] > a[1] ? b : a); console.log('offset 4: max at x', mx[0], 'half-pts', r.filter(p => p[1] > 0.5 * mx[1]).map(p => p[0]).filter((x, i, a) => i === 0 || i === a.length - 1)); }
{ const j = job(gW, 'ccc', { width: 6, isoDepth: 10 }); j.beams[0].bolus = 1; const d = T.compute(j); console.log('bolus 1 cm: dose at 0.3 cm depth', axisAt(gW, d.dose, 0.3, 0.3).toFixed(1), 'vs no bolus', axisAt(gW, T.compute(job(gW,'ccc',{width:6,isoDepth:10})).dose, 0.3, 0.3).toFixed(1), 'dose in air above surface y=4.5', d.dose[Math.round((4.6)/0.25)*gW.nx + gW.nx/2]); }
try { T.compute({ grid: { nx: 2, ny: 2, h: 1, rho: new Float32Array(4) }, beams: [{ beam: 'nope' }], algo: 'ccc' }); } catch (e) { console.log('err ok:', e.message); }
const h = T.mcStart(job(phantom(0.5, [], [], {}), 'mc', { width: 5, isoDepth: 10, settings: { mcHist: 20000, mcUnc: 5 } })); let n = 0, r; do { r = h.step(30); n++; } while (!r.done && n < 400); console.log('mcStart slices', n, 'hist', r.histories, 'done', r.done, 'phase', r.phase);
console.log(JSON.stringify(T.dvh(Float32Array.from([1,2,3,4,5,6,7,8,9,10]), null, 5).pts), T.dvh(Float32Array.from([1,2,3,4]), null, 4).dAt(50));
const A = new Float32Array(gW.nx*gW.ny), B = new Float32Array(gW.nx*gW.ny); const d1 = T.compute(job(gW,'ccc',{width:5,isoDepth:10})).dose; for (let i=0;i<A.length;i++){A[i]=d1[i];B[i]=d1[i]*1.02;}
console.log('gamma 2% scale 3/2', T.gamma(A,B,gW,{dd:3,dta:2}).pass.toFixed(1), 'gamma 1/1 global', T.gamma(A,B,gW,{dd:1,dta:1}).pass.toFixed(1));
process.exit(0);
