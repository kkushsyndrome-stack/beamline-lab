import { load, phantom, job } from './tpsc_lib.mjs';
const T = load().tpscalc;
const g = phantom(0.25, [{ y0: 5, y1: 15, rho: 0.26 }], [], {});
const j = job(g, 'mc', { width: 5, isoDepth: 10, settings: { mcHist: 200000, mcUnc: 0.5 } }); j.beams.push({ ...j.beams[0], gantry: 270 });
let t0 = performance.now(); const h = T.mcStart(j, { local: true }); let r, tc = null, last = 0;
do { r = h.step(100); if (tc === null && r.phase !== 'calibrating') { tc = performance.now() - t0; t0 = performance.now(); } if (r.histories - last >= 40000) { console.log('hist', r.histories, 'unc', (100 * r.meanUnc).toFixed(1) + '%', ((performance.now() - t0) / 1000).toFixed(0) + ' s'); last = r.histories; } } while (!r.done);
console.log('cal s', (tc / 1000).toFixed(1), 'run hist', r.histories, 'rate /s', (r.histories / ((performance.now() - t0) / 1000)).toFixed(0), 'unc', (100 * r.meanUnc).toFixed(1), 'cal k', Object.values(T._.mcCal).map(c => c.k.toFixed(2)));
process.exit(0);
