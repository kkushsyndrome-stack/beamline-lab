// Monte Carlo through a pool of worker threads (Node worker_threads standing in for browser Workers):
// node tools/tpsc_pool.mjs <workers> <histories> [grid mm] [unc target %]
import { Worker } from 'node:worker_threads';
import { readFileSync } from 'node:fs';
import { load, phantom, job } from './tpsc_lib.mjs';
const BL = load(), T = BL.tpscalc, [nw = '4', hist = '1000000', gridmm = '5', unc = '0.5'] = process.argv.slice(2);
const engine = readFileSync(new URL('../src/engine.js', import.meta.url), 'utf8');
const code = `const { parentPort } = require('node:worker_threads'); globalThis.self = globalThis; self.postMessage = (m, t) => parentPort.postMessage(m, t); ${engine}\n${T._.WORKER_TPS}\nparentPort.on('message', m => self.onmessage({ data: m }));`;
T._.setPool(() => { const w = new Worker(code, { eval: true }), o = { postMessage: (m, t) => w.postMessage(m, t), set onmessage(f) { w.on('message', d => f({ data: d })); }, set onerror(f) { w.on('error', f); } }; w.unref(); return o; }, +nw);
const g = phantom(0.25, [{ y0: 5, y1: 15, rho: 0.26 }], [], {});
const j = job(g, 'mc', { width: 5, isoDepth: 10, settings: { mcHist: +hist, mcUnc: +unc, mcGrid: +gridmm } }); j.beams.push({ ...j.beams[0], gantry: 270 });
const t00 = performance.now(), h = T.mcStart(j); let r, tc = null, t0 = t00, nextLog = 0;
for (;;) {
  r = h.step(10);
  if (tc === null && r.phase !== 'calibrating') { tc = performance.now() - t00; t0 = performance.now(); }
  if (r.histories >= nextLog && r.phase !== 'calibrating') { console.log('  hist', r.histories, 'unc', (100 * r.meanUnc).toFixed(2) + '%', ((performance.now() - t0) / 1000).toFixed(1) + ' s'); nextLog = r.histories ? r.histories * 2 : 100000; }
  if (r.done) break;
  await new Promise(res => setTimeout(res, 5));
}
console.log(`${nw} workers, scoring grid ${gridmm} mm: calibration ${(tc / 1000).toFixed(1)} s; ${r.histories} histories in ${((performance.now() - t0) / 1000).toFixed(1)} s = ${(r.histories / ((performance.now() - t0) / 1000) / 1000).toFixed(0)}k/s; mean unc ${(100 * r.meanUnc).toFixed(2)}%`);
let mx = 0; for (const v of r.dose) mx = Math.max(mx, v); console.log('max dose', mx.toFixed(1), r.notes[r.notes.length - 1]);
process.exit(0);
