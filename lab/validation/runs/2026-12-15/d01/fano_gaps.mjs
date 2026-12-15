// D-01: Fano ratios at 2, 4, 6 and 8 mm for src/engine.js as it stands, with the 14 December study's own
// one-batch mode (tools/fano_study.mjs one ...: 1 MeV, water walls 0.7 cm, vapour gap, cells 0.025 cm, 40 rows,
// mirrorY, scoring 0.15 cm of water each side). The study's driver cannot be used: it builds every variant at
// start and the noPLC / pk anchors no longer exist in the changed engine. Seeds 25..32, one batch per seed,
// two worker threads of one process at a time. Ratio = mean of the batch ratios +- standard error from their spread.
// Run from lab:  node validation/runs/2026-12-15/d01/fano_gaps.mjs [n=500000]
import { Worker } from 'node:worker_threads';
const n = +(process.argv.find(a => a.startsWith('n=')) || 'n=500000').slice(2);
const jobs = [];
for (const gap of [0.2, 0.4, 0.6, 0.8]) for (let sd = 25; sd < 33; sd++) jobs.push({ gap, sd });
const res = [];
const runOne = j => new Promise((ok, bad) => {
  const w = new Worker(new URL('../../../../tools/fano_study.mjs', import.meta.url), { argv: ['one', 'eng=src/engine.js', 'gap=' + j.gap, 'h=0.025', 'n=' + n, 'sd=' + j.sd] });
  let got = false;
  w.on('message', r => { got = true; res.push({ ...j, ...r }); });
  w.on('error', bad); w.on('exit', () => { if (got) ok(); else bad(new Error('no result for ' + JSON.stringify(j))); });
});
const t0 = Date.now();
let k = 0;
await Promise.all([0, 1].map(async () => { while (k < jobs.length) await runOne(jobs[k++]); }));
for (const gap of [0.2, 0.4, 0.6, 0.8]) {
  const r = res.filter(x => x.gap === gap).sort((a, b) => a.sd - b.sd), q = r.map(x => x.ratio), m = q.reduce((a, b) => a + b) / q.length;
  const se = Math.sqrt(q.reduce((a, b) => a + (b - m) ** 2, 0) / (q.length - 1) / q.length), cpu = r.reduce((a, b) => a + b.secs, 0);
  console.log(`gap ${gap * 10} mm  ratio ${m.toFixed(4)} +- ${se.toFixed(4)}  ${r.length} batches x ${n}  ${Math.round(r.length * n / cpu)} histories/s/process  batch ratios: ${q.map(v => v.toFixed(4)).join(' ')}`);
}
console.log(`wall ${Math.round((Date.now() - t0) / 1000)} s`);
