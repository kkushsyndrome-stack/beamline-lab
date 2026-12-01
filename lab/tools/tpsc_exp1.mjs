import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/a_beams.js', 'mods/tps_calc.js'], quiet: true });
const T = app.BL.tpscalc, BL = app.BL, X = T._;
const id = 'x6', ph = X.phys(id), m = ph.m, ssd = ph.calSsd;
const base = T.defaults(id);
function prof(S, w, d) {
  const mag = (ssd + d) / m.sad, half = w / 2 * mag, xs = [0, half * 0.5, half * 0.8, half - 0.5, half + 3];
  const v = X.pbcPlane(ph, S, w, ssd, d, xs); return xs.map((x, i) => (100 * v[i] / v[0]).toFixed(1) + '/' + (100 * m.oar(x, d, w, ssd) / m.oar(0, d, w, ssd)).toFixed(1));
}
for (const [sa, sr, kw] of [[1, 1, 1], [1, 0.5, 1], [0.5, 1, 1], [0.5, 0.5, 1], [1, 1, 0.5], [0.3,0.5,1]]) {
  const S = Object.assign({}, base, { scatA: sa, scatR: sr, kernW: kw, tune: 0 });
  console.log(sa, sr, kw, 'd10', prof(S, 10, 10).join(' '), '| d1.5', prof(S, 10, 1.5).join(' '));
}
process.exit(0);
