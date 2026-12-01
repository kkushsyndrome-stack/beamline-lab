import { readFileSync } from 'node:fs';
import { load, phantom, job, axisAt, rowOf, pen } from './tpsc_lib.mjs';
const BL = load(), T = BL.tpscalc;
const rd = n => { try { const o = JSON.parse(readFileSync(new URL('./tpsc_out/' + n + '_mc.json', import.meta.url))); o.dose = Float32Array.from(o.dose); return o; } catch (e) { return null; } };
const mcL = rd('lung'), mcW = rd('lungwater');
const gL = phantom(0.25, [{ y0: 5, y1: 15, rho: 0.26 }], [], {}), gW = phantom(0.25, [], [], {});
const A = {}, W = {};
for (const a of ['epl', 'pbc', 'ccc']) { A[a] = T.compute(job(gL, a, { width: 3, isoDepth: 10 })).dose; W[a] = T.compute(job(gW, a, { width: 3, isoDepth: 10 })).dose; }
const blk = (g, d, z0, z1, hw) => { let s = 0, c = 0; for (let iy = Math.round((z0 + g.ys) / g.h); iy < Math.round((z1 + g.ys) / g.h); iy++) for (let ix = 0; ix < g.nx; ix++) if (Math.abs((ix + 0.5) * g.h - g.W / 2) <= hw) { s += d[iy * g.nx + ix]; c++; } return s / c; };
console.log('MC lung unc', mcL && mcL.meanUnc, 'water', mcW && mcW.meanUnc);
for (const [z0, z1] of [[2, 4], [4, 5], [5.5, 6.5], [7, 9], [10, 12], [13, 14.5], [15.5, 16.5], [17, 19], [20, 22]]) {
  const f = a => blk(gL, A[a], z0, z1, 0.5).toFixed(1);
  console.log(`z ${z0}-${z1}: epl ${f('epl')} pbc ${f('pbc')} ccc ${f('ccc')} mc ${mcL ? blk(gL, mcL.dose, z0, z1, 0.5).toFixed(1) : '-'} | water: ccc ${blk(gW, W.ccc, z0, z1, 0.5).toFixed(1)} mc ${mcW ? blk(gW, mcW.dose, z0, z1, 0.5).toFixed(1) : '-'}`);
}
// lateral: profile at z 9..11 in lung: width at 50 and 20% / 80% (smoothed by averaging 2 cm in depth)
const prof = (g, d, z0, z1) => { const o = []; for (let ix = 0; ix < g.nx; ix++) { let s = 0, c = 0; for (let iy = Math.round((z0 + g.ys) / g.h); iy < Math.round((z1 + g.ys) / g.h); iy++) { s += d[iy * g.nx + ix]; c++; } o.push([(ix + 0.5) * g.h - g.W / 2, s / c]); } return o; };
const pn = r => { const c = Math.max(...r.map(p => p[1])); const rt = r.filter(p => p[0] >= 0); const x = lv => { for (let i = 0; i < rt.length - 1; i++) if (rt[i][1] / c >= lv && rt[i + 1][1] / c < lv) return rt[i][0] + (rt[i][1] / c - lv) / ((rt[i][1] - rt[i + 1][1]) / c) * (rt[i + 1][0] - rt[i][0]); return NaN; }; return [x(0.8), x(0.5), x(0.2)]; };
for (const [nm, d, g] of [['epl', A.epl, gL], ['pbc', A.pbc, gL], ['ccc', A.ccc, gL], ['mc', mcL && mcL.dose, gL], ['water ccc', W.ccc, gW], ['water mc', mcW && mcW.dose, gW]]) if (d) { const p = pn(prof(g, d, 9, 11)); console.log('lateral 80/50/20% (cm) 9-11 cm:', nm.padEnd(10), p.map(v => v.toFixed(2)).join(' '), ' 20-80 penumbra', (p[2] - p[0]).toFixed(2)); }
process.exit(0);
