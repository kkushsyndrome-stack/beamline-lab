// Summarise the runs of run_timing_matrix.sh (files local/visual-v2/*-timing-t2-*.json) as a Markdown table.
// Run from lab: node validation/runs/2026-12-22/visual-v2/aggregate_timing.mjs
import { readdirSync, readFileSync } from 'node:fs';
const dir = 'local/visual-v2/';
const med = a => { const s = a.filter(x => x != null).sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : NaN; };
const f = (x, d = 2) => Number.isFinite(x) ? x.toFixed(d) : 'n/a';
const cells = {}; let browser, gpu = {}; const hashes = {};
for (const file of readdirSync(dir).filter(n => /-timing-t2-.*\.json$/.test(n))) {
  const m = /-timing-t2-(throttle|swift)-(\w+)-(base|closed|open)-(\d)\.json$/.exec(file); if (!m) continue;
  const j = JSON.parse(readFileSync(dir + file, 'utf8')), r = j.runs[0]; if (!r) continue;
  browser = j.browser; gpu[m[1]] = j.gpu; hashes[m[3] === 'base' ? 'baseline' : 'candidate'] = j.fileHash;
  (cells[[m[1], m[2], m[3]].join('|')] = cells[[m[1], m[2], m[3]].join('|')] || []).push({ pass: +m[4], r, errors: j.errors.length });
}
const names = { base: 'Baseline (release, no replay)', closed: 'Candidate, replay closed', open: 'Candidate, replay open' };
let out = '| Condition | Scene | Build | Runs | Task ms per frame (3 runs; median) | Script ms per frame (median) | Frames in 30 s (median) | Frames that draw (median) | Interval p95 ms (median) | Draw median / p95 ms | Busy processes at start |\n|---|---|---|---|---|---|---|---|---|---|---|\n';
const ratio = [];
for (const cond of ['throttle', 'swift']) for (const scene of ['shower', 'orbits', 'ere']) {
  const sums = {};
  for (const v of ['base', 'closed', 'open']) {
    const rs = (cells[[cond, scene, v].join('|')] || []).sort((a, b) => a.pass - b.pass).map(x => x.r); if (!rs.length) continue;
    const draw = v === 'open' ? rs.map(r => r.replayDraw) : rs.map(r => r.benchDraw);
    sums[v] = { task: med(rs.map(r => r.browser.taskMsPerFrame)), p95: med(rs.map(r => r.interval.p95)) };
    out += `| ${cond === 'throttle' ? 'CPU 4x slower, hardware GPU' : 'SwiftShader'} | ${scene} | ${names[v]} | ${rs.length} | ${rs.map(r => f(r.browser.taskMsPerFrame)).join(', ')} (${f(sums[v].task)}) | ${f(med(rs.map(r => r.browser.scriptMsPerFrame)))} | ${f(med(rs.map(r => r.frames)), 0)} | ${f(med(rs.map(r => r.drawingFrames)), 0)} | ${f(sums[v].p95, 1)} | ${f(med(draw.map(d => d?.median)), 1)} / ${f(med(draw.map(d => d?.p95)), 1)} | ${rs.map(r => r.busyProcessesAtStart ?? 'n/a').join(', ')} |\n`;
  }
  if (sums.base) ratio.push(`| ${cond === 'throttle' ? 'CPU 4x slower' : 'SwiftShader'} | ${scene} | ${f(sums.base.task)} | ${sums.closed ? f(sums.closed.task) + ' (' + f((sums.closed.task / sums.base.task - 1) * 100, 1) + ' %)' : 'n/a'} | ${sums.open ? f(sums.open.task) + ' (' + f((sums.open.task / sums.base.task - 1) * 100, 1) + ' %)' : 'n/a'} | ${f(sums.base.p95, 1)} | ${sums.closed ? f(sums.closed.p95, 1) : 'n/a'} | ${sums.open ? f(sums.open.p95, 1) : 'n/a'} |`);
}
console.log(out + '\n| Condition | Scene | Baseline task ms/frame | Candidate closed (change) | Candidate open (change) | Baseline p95 ms | Closed p95 ms | Open p95 ms |\n|---|---|---|---|---|---|---|---|\n' + ratio.join('\n'));
console.error(JSON.stringify({ browser, gpu, hashes }));
