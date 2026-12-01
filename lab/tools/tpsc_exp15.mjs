import { load } from './tpsc_lib.mjs';
const T = load().tpscalc, X = T._, id = process.argv[2] || 'x7mrl', ph = X.phys(id), m = ph.m, ssd = ph.calSsd;
console.log(id, 'sad', m.sad, 'calSsd', ssd, 'wref', ph.wref, 'cal', JSON.stringify(m.cal), 'dmax', m.dmax(10), 'scp', [1,2,10].map(s=>m.scp(s).toFixed(3)));
for (const w of [0.5, 5]) {
  const ref = T.reference(id, 0.125, 10, w, ssd);
  for (const tune of [0, 1]) { const S = Object.assign(T.defaults(id), { tune }); const r = X.waterRaw(ph, S, 'ccc', w, ssd, 0.25); const nx = r.nx, iy = Math.round(10 / 0.25 - 0.5); console.log('w', w, 'tune', tune, 'calc', (0.5 * (r.d[iy * nx + nx / 2 - 1] + r.d[iy * nx + nx / 2])).toFixed(4), 'ref', ref.toFixed(4)); }
}
process.exit(0);
