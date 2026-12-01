// Runs tools/en_fano.mjs for several seeds as parallel processes and prints the gas/wall dose ratio with its
// standard error from the spread between seeds.
// node tools/en_par.mjs [label=<text>] [procs=6] [seeds=6] [sd0=1] <arguments for en_fano.mjs, n per seed>
import { spawn } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2), own = {}, pass = [];
for (const s of args) { const i = s.indexOf('='), k = s.slice(0, i); if (['label', 'procs', 'seeds', 'sd0', 'quiet'].includes(k)) own[k] = s.slice(i + 1); else pass.push(s); }
const procs = +(own.procs || 6), seeds = +(own.seeds || 6), sd0 = +(own.sd0 || 1);
const queue = []; for (let i = 0; i < seeds; i++) queue.push(sd0 + i);
const res = [];
const t0 = Date.now();
function next() {
  if (!queue.length) return Promise.resolve();
  const sd = queue.shift();
  return new Promise(done => {
    const c = spawn(process.execPath, [join(here, 'en_fano.mjs'), ...pass, 'sd=' + sd], { stdio: ['ignore', 'pipe', 'inherit'] });
    let buf = '';
    c.stdout.on('data', d => { buf += d; });
    c.on('close', code => { if (code === 0) { try { res.push(JSON.parse(buf)); } catch (e) { console.error('bad output for seed', sd, buf.slice(0, 200)); } } else console.error('seed', sd, 'exit', code); done(); });
  }).then(next);
}
await Promise.all(Array.from({ length: procs }, next));
const N = res.length;
if (!N) { console.error('no results'); process.exit(1); }
const mean = v => v.reduce((x, y) => x + y, 0) / v.length;
const se = v => { const m = mean(v); return v.length > 1 ? Math.sqrt(v.reduce((x, y) => x + (y - m) * (y - m), 0) / (v.length - 1) / v.length) : NaN; };
const r = res.map(o => o.gas / o.wallDose);
const pooled = mean(res.map(o => o.gas)) / mean(res.map(o => o.wallDose));
const nTot = res.reduce((x, o) => x + o.n, 0), cpu = res.reduce((x, o) => x + o.secs, 0);
// the error expected from the batches inside each run, to compare with the spread between seeds
const inner = pooled * Math.sqrt(mean(res.map(o => o.gasRel * o.gasRel + o.wallRel * o.wallRel)) / N);
const sum = { label: own.label || '', args: pass.join(' '), seeds: N, nTot, ratio: +pooled.toFixed(5), se: +se(r).toFixed(5), inner: +inner.toFixed(5), rate: Math.round(nTot / cpu), wallSecs: +((Date.now() - t0) / 1000).toFixed(0) };
if (res[0].steps !== undefined) { sum.steps = +mean(res.map(o => o.steps)).toFixed(1); sum.cut = +mean(res.map(o => o.cut)).toFixed(2); sum.kicks = +mean(res.map(o => o.kicks || 0)).toFixed(1); }
if (res[0].gasU) {
  const nu = res[0].gasU.length, col = k => Array.from({ length: nu }, (_, i) => mean(res.map(o => o[k][i])));
  const gU = col('gasU'), wU = col('wallU'), gL = col('gasL'), wL = col('wallL');
  sum.doseRatioByU = gU.map((v, i) => +(v / wU[i]).toFixed(4));
  sum.lenRatioByU = gL.map((v, i) => +(v / wL[i]).toFixed(4));
  sum.gasShareByU = gU.map(v => +(v / mean(res.map(o => o.gas))).toFixed(4));
  sum.locRatio = +(mean(res.map(o => o.gasLoc)) / mean(res.map(o => o.wallLoc))).toFixed(4);
  sum.locShare = +(mean(res.map(o => o.gasLoc)) / mean(res.map(o => o.gas))).toFixed(4);
}
if (res[0].prof) { const np = res[0].prof.length, wd = mean(res.map(o => o.wallDose)); sum.prof = Array.from({ length: np }, (_, i) => +(mean(res.map(o => o.prof[i])) / wd).toFixed(4)); }
console.log(JSON.stringify(sum));
appendFileSync(join(here, 'en_results.jsonl'), JSON.stringify(sum) + '\n');
