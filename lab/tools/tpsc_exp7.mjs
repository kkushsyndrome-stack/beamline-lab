import { load, phantom, job, axisAt, rowOf, pen } from './tpsc_lib.mjs';
const BL = load(), T = BL.tpscalc;
const run = (g, a, o) => T.compute(job(g, a, o)).dose;
const f1 = x => x.toFixed(1);
// air gap: 2 cm of air at 6 to 8 cm depth, 5 cm strip
const gAir = phantom(0.25, [{ y0: 6, y1: 8, rho: 0.001 }], [], {});
for (const a of ['epl', 'pbc', 'ccc']) { const d = run(gAir, a, { width: 5, isoDepth: 10 }); console.log('airgap', a, [5.5, 8.05, 8.3, 8.8, 9.5, 10.5, 12].map(z => z + ':' + f1(axisAt(gAir, d, z, 0.5))).join(' ')); }
const gW = phantom(0.25, [], [], {});
for (const a of ['epl', 'pbc', 'ccc']) { const d = run(gW, a, { width: 5, isoDepth: 10 }); console.log('water  ', a, [5.5, 8.05, 8.3, 8.8, 9.5, 10.5, 12].map(z => z + ':' + f1(axisAt(gW, d, z, 0.5))).join(' ')); }
// bone slab 3 cm at 5 to 8 depth rho 1.7
const gB = phantom(0.25, [{ y0: 5, y1: 8, rho: 1.7 }], [], {});
for (const a of ['epl', 'pbc', 'ccc']) { const d = run(gB, a, { width: 6, isoDepth: 10 }); console.log('bone   ', a, [3, 6, 9, 10, 12, 15].map(z => z + ':' + f1(axisAt(gB, d, z, 0.5))).join(' ')); }
// grid, src size, mlc T, hetero off
for (const gr of [1, 2.5, 5, 10]) { const d = run(gW, 'ccc', { width: 5, isoDepth: 10, settings: { grid: gr } }); console.log('grid', gr, 'pen mm', f1(10 * pen(rowOf(gW, d, 10)))); }
for (const ss of [0, 1.5, 4, 8]) for (const w of [5, 0.5]) { const d = run(gW, 'ccc', { width: w, isoDepth: 10, settings: { srcSize: ss, tune: 0 } }); console.log('src', ss, 'w', w, 'pen mm', f1(10 * pen(rowOf(gW, d, 10))), 'axis10', axisAt(gW, d, 10, 0.2).toFixed(2)); }
for (const mt of [0.5, 1.5, 5]) { const d = run(gW, 'ccc', { width: 5, isoDepth: 10, settings: { mlcT: mt } }); const r = rowOf(gW, d, 10); console.log('mlcT', mt, 'dose at x=6.5..8', r.filter(p => p[0] > 6.5 && p[0] < 8).map(p => p[1]).reduce((a, b) => a + b, 0) / 6, 'axis', f1(axisAt(gW, d, 10)), 'at 12cm out', f1(r.filter(p => p[0] > 12 && p[0] < 12.3)[0][1])); }
const gL = phantom(0.25, [{ y0: 5, y1: 15, rho: 0.26 }], [], {});
for (const het of [0, 1, 2]) for (const a of ['epl', 'ccc']) { const d = run(gL, a, { width: 3, isoDepth: 10, settings: { hetero: het } }); console.log('hetero', het, a, [8, 12, 18].map(z => z + ':' + f1(axisAt(gL, d, z, 0.5))).join(' ')); }
process.exit(0);
