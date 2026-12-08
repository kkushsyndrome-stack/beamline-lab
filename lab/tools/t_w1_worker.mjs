// Wave 1, platform item 1: the simulation runner's worker threads (src/core.js, BL.sim).   node tools/t_w1_worker.mjs
// The program runs with a Worker made from Node's worker_threads (tools/dom.mjs, workers: true), so the page's own worker
// source and the page's own BL.sim.start and BL.sim.frame are what run. Checked:
//   - the seeds sent to the workers are base + i * 7919 (the precedence of the seed expression);
//   - every message from a worker carries only whole batches (nPrim = batches x B.BATCH, nothing left in the open batch),
//     so the page never closes a "batch" that holds several workers' leftovers;
//   - the uncertainty the engine reports for a threaded run agrees with the spread of repeated runs.
// W1_WORKER_CONTROL=1 removes the flush from the worker source first, to show that the checks fail without it.
import { boot } from './dom.mjs';

const CONTROL = process.env.W1_WORKER_CONTROL === '1';
if (CONTROL) {
  const Real = globalThis.Blob;
  globalThis.Blob = class extends Real { constructor(parts, o) { super((parts || []).map(p => (typeof p === 'string' ? p.replace(/if \(W\.bCount\) B\.run\(W, beams, B\.BATCH - W\.bCount\);/, '') : p)), o); } };
}
const app = boot({ workers: true, quiet: true });
let failures = 0;
const check = (name, ok, detail) => { if (!ok) failures++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (detail ? '  ' + detail : '')); };
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, B = BL.B, sleep = ms => new Promise(r => setTimeout(r, ms));
const M = Object.fromEntries(B.MATS.map(m => [m.key, m]));
if (CONTROL) console.log('CONTROL RUN: the worker source has no flush before it posts');

// a 20 x 10 cm water slab, 6 MeV photons along x; region 1 is most of the water
function scene() {
  const W = B.createWorld(80, 40, 0.25);
  W.mat.fill(M.water.index);
  for (let iy = 4; iy < 36; iy++) for (let ix = 4; ix < 76; ix++) W.reg[iy * 80 + ix] = 1;
  return W;
}
const beams = { q: 0, E: 6, x: 0.01, y: 5, width: 1 };
// one run to the target, the page's way: BL.sim.frame once a "frame" (4 ms of work on this thread, then 12 ms idle)
async function runOnce(target) {
  const W = scene();
  let done = false;
  const c = BL.sim.start({ W, beams, target, onDone: () => { done = true; } }), job = BL.sim.job;
  const t0 = Date.now();
  while (!done && Date.now() - t0 < 120000) { BL.sim.frame(); await sleep(12); }
  return { W, threaded: !!c.threaded, done, job };
}

console.log('--- the threaded path is the one that runs ---');
// nine workers, as the page makes on a computer with ten or more threads (the effect grows with the number of workers)
app.window.navigator.hardwareConcurrency = 10;
const warm = await runOnce(20000);
check('workers were made and the run used them', BL.sim.ok === true && BL.sim.threads === 9 && warm.threaded && warm.done, BL.sim.threads + ' workers');

// record what goes to and comes from the workers
const sent = [], posts = [];
BL.sim.workers.forEach((w, i) => {
  const send = w.postMessage.bind(w); w.postMessage = m => { if (m && m.seed !== undefined) sent.push({ i, seed: m.seed, job: m.job }); send(m); };
  const recv = w.onmessage; w.onmessage = ev => { posts.push(ev.data); recv(ev); };
});

console.log('\n--- seeds ---');
{
  const realRandom = Math.random; Math.random = () => 0.5;
  const W = scene(); BL.sim.start({ W, beams, target: 1e9 }); BL.sim.stop();
  Math.random = realRandom;
  const seeds = sent.slice(-9).map(s => s.seed);
  check('worker i gets base + i x 7919', seeds.length === 9 && seeds.every((s, i) => s === 500000000 + i * 7919), seeds.join(', '));
  check('the seeds differ', new Set(seeds).size === 9);
}

console.log('\n--- what each worker sends ---');
const K = 20, N = 300000, rows = [];
posts.length = 0;
const t0 = Date.now();
for (let k = 0; k < K; k++) {
  const r = await runOnce(N);
  if (!r.done) { check('run ' + k + ' finished', false); break; }
  const rd = B.reading(r.W, 1, 0);
  rows.push({ mean: rd.mean, err: rd.err, nb: rd.batches, n: r.W.nPrim, job: r.job });
}
const secs = (Date.now() - t0) / 1000;
const mine = posts.filter(p => p && p.t && rows.some(r => r.job === p.job));
const whole = mine.filter(p => p.t.nPrim === p.t.nb * B.BATCH && p.t.cur.every(v => v === 0));
check('messages arrived from the workers', mine.length >= 9 * K, mine.length + ' messages over ' + K + ' runs');
check('every message holds whole batches only (nPrim = batches x ' + B.BATCH + ', open batch empty)', whole.length === mine.length,
  whole.length + ' of ' + mine.length + (mine.length > whole.length ? '; e.g. nPrim ' + mine.find(p => !whole.includes(p)).t.nPrim + ' with ' + mine.find(p => !whole.includes(p)).t.nb + ' batches' : ''));

console.log('\n--- the stated uncertainty against the spread of repeated runs ---');
{
  const m = rows.map(r => r.mean), avg = m.reduce((a, b) => a + b, 0) / m.length;
  const sd = Math.sqrt(m.reduce((a, b) => a + (b - avg) * (b - avg), 0) / (m.length - 1));
  const stated = rows.reduce((a, r) => a + r.err, 0) / rows.length;
  const ratio = stated / sd, hist = rows.reduce((a, r) => a + r.n, 0) / rows.length, nb = rows.reduce((a, r) => a + r.nb, 0) / rows.length;
  console.log('     ' + K + ' runs of ' + Math.round(hist) + ' histories (' + Math.round(nb) + ' batches each), ' + secs.toFixed(0) + ' s');
  console.log('     stated standard error ' + (100 * stated / avg).toFixed(3) + ' %, spread of the runs ' + (100 * sd / avg).toFixed(3) + ' % (k = 1), ratio ' + ratio.toFixed(2));
  // With 20 runs the spread itself is known to about 16 % (k = 1); an honest error gives a ratio above 1.8 about once in a
  // thousand runs of this test. Before the fix (W1_WORKER_CONTROL=1) the ratio is well above 2.
  check('stated uncertainty within 0.55 to 1.8 times the true spread', ratio > 0.55 && ratio < 1.8, 'ratio ' + ratio.toFixed(2));
}
app.stopWorkers();
console.log(failures ? '\n' + failures + ' FAILED' : '\nall checks passed');
process.exit(failures ? 1 : 0);
