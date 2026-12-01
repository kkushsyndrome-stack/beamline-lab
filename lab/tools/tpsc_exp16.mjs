import { load } from './tpsc_lib.mjs';
const T = load().tpscalc, X = T._, id = 'x7mrl', ph = X.phys(id), m = ph.m, ssd = ph.calSsd, D = T.defaults(id);
console.log('dlg', D.dlg, 'srcSize', D.srcSize);
const C = X.corrTable(ph, 'ccc');
for (const w of [0.5, 5]) {
  const j = T.waterJob(id, w, ssd, {}); j.algo = 'ccc';
  const r = T.compute(j), nx = j.grid.nx, iy = Math.round(10 / 0.25 - 0.5), c = nx / 2;
  const calc = 0.5 * (r.dose[iy * nx + c - 1] + r.dose[iy * nx + c]) / 100;
  const raw = X.waterRaw(ph, Object.assign({}, D), 'ccc', w, ssd, 0.25);
  console.log('w', w, 'compute', calc.toFixed(4), 'ref', T.reference(id, 0.125, 10, w, ssd).toFixed(4), 'N', C.N.toFixed(3), 'raw axis', (0.5 * (raw.d[iy * nx + c - 1] + raw.d[iy * nx + c])).toFixed(4));
}
process.exit(0);
