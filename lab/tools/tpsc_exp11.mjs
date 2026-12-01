import { load, phantom, job } from './tpsc_lib.mjs';
const T = load().tpscalc;
console.log('warm ms', T.warm('x6') | 0);
const g = phantom(0.5, [], [], {}); const j = job(g, 'mc', { width: 5, isoDepth: 10, settings: { mcHist: 100000, mcUnc: 5 } });
const t0 = performance.now(); const h = T.mcStart(j); let r, n = 0, tc = null; do { const t1 = performance.now(); r = h.step(40); n++; if (tc === null && r.phase !== 'calibrating') tc = performance.now() - t0; if (performance.now() - t1 > 200) console.log('slow slice', (performance.now() - t1) | 0); } while (!r.done);
console.log('slices', n, 'calibration done at', (tc / 1000).toFixed(1), 's total', ((performance.now() - t0) / 1000).toFixed(1), 's hist', r.histories, 'unc', (100 * r.meanUnc).toFixed(1));
console.log('cal rel', Object.values(T._.mcCal).map(c => [c.n, c.rel.toFixed(4), c.k]));
const dm = T.reference('x6', 0, 10, 5, 100);
let s = 0, c = 0; const iy = Math.round((10 + g.ys) / g.h - 0.5); for (let ix = 0; ix < g.nx; ix++) if (Math.abs((ix + 0.5) * g.h - g.W / 2) < 0.5) { s += r.dose[iy * g.nx + ix]; c++; }
console.log('mc axis @10cm (100 MU) per cGy/MU', (s / c / 100).toFixed(4), 'beam model', dm.toFixed(4));
process.exit(0);
