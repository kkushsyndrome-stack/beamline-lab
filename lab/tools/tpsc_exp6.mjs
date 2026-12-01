import { load, phantom, job, axisAt, rowOf, pen } from './tpsc_lib.mjs';
const BL = load(), T = BL.tpscalc;
const g = phantom(0.25, [{ y0: 5, y1: 15, rho: 0.26 }], [], {});
const out = {};
for (const a of ['epl', 'pbc', 'ccc', 'mc']) {
  const j = job(g, a, { width: 3, isoDepth: 10, settings: a === 'mc' ? { mcHist: 300000, mcUnc: 1 } : null });
  const t0 = performance.now(); const r = T.compute(j); out[a] = r.dose;
  console.log(a, ((performance.now() - t0) / 1000).toFixed(1) + ' s', r.histories || '', r.meanUnc ? (100 * r.meanUnc).toFixed(1) + '%' : '');
}
const j0 = job(phantom(0.25, [], [], {}), 'ccc', { width: 3, isoDepth: 10 });
const w = {}; for (const a of ['epl','pbc','ccc']) w[a] = T.compute(Object.assign({}, j0, { algo: a })).dose;
const g0 = phantom(0.25, [], [], {});
for (const d of [2, 4, 6, 8, 10, 12, 14, 16, 18, 20]) console.log('depth', d, ['epl', 'pbc', 'ccc', 'mc'].map(a => a + ' ' + axisAt(g, out[a], d, 0.25).toFixed(1)).join('  '), '| water ccc', axisAt(g0, w.ccc, d, 0.25).toFixed(1));
for (const a of ['epl', 'pbc', 'ccc', 'mc']) console.log(a, 'pen at 10 cm', (pen(rowOf(g, out[a], 10)) * 10).toFixed(1), 'mm');
process.exit(0);
