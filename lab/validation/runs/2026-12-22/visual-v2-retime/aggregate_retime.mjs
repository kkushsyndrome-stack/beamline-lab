// Side by side: the first run (tag t2, files local/visual-v2/*-timing-t2-throttle-*.json) and the re-run (tag t3), CPU 4x slower, hardware GPU.
// Run from lab: node validation/runs/2026-12-22/visual-v2-retime/aggregate_retime.mjs
import { readdirSync, readFileSync } from 'node:fs';
const dir = 'local/visual-v2/';
const med = a => { const s = a.filter(x => x != null).sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : NaN; };
const f = (x, d = 2) => Number.isFinite(x) ? x.toFixed(d) : 'n/a';
const get = (tag, scene, v) => readdirSync(dir).filter(n => new RegExp(`-timing-${tag}-throttle-${scene}-${v}-\\d\\.json$`).test(n)).sort().map(n => JSON.parse(readFileSync(dir + n, 'utf8')));
const cell = (tag, scene, v) => {
  const js = get(tag, scene, v), rs = js.map(j => j.runs[0]).filter(Boolean); if (!rs.length) return null;
  const draw = v === 'open' ? rs.map(r => r.replayDraw) : rs.map(r => r.benchDraw);
  return { n: rs.length, hash: js[0].fileHash, task: med(rs.map(r => r.browser.taskMsPerFrame)), tasks: rs.map(r => r.browser.taskMsPerFrame), script: med(rs.map(r => r.browser.scriptMsPerFrame)),
    lay: med(rs.map(r => r.browser.layoutMsPerFrame)), sty: med(rs.map(r => r.browser.styleMsPerFrame)), p95: med(rs.map(r => r.interval.p95)), p95s: rs.map(r => r.interval.p95),
    frames: med(rs.map(r => r.frames)), drawing: med(rs.map(r => r.drawingFrames)), draw: `${f(med(draw.map(d => d?.median)), 1)} / ${f(med(draw.map(d => d?.p95)), 1)}`, busy: rs.map(r => r.busyProcessesAtStart ?? 'n/a').join(', ') };
};
let out = '| Scene | Build | Run | Task ms/frame (3 runs; median) | Script ms/frame | Layout ms/frame | Style ms/frame | Interval p95 ms (3 runs; median) | Frames in 30 s | Frames that draw | Draw median / p95 ms | Busy processes at start |\n|---|---|---|---|---|---|---|---|---|---|---|---|\n';
const names = { base: 'Baseline (release, no replay)', closed: 'Candidate, replay closed', open: 'Candidate, replay open' };
const sum = [], hashes = {};
for (const scene of ['shower', 'orbits', 'ere']) {
  const s = {};
  for (const v of ['base', 'closed', 'open']) for (const tag of ['t2', 't3']) {
    if (tag === 't3' && v === 'base') { /* the baseline is re-measured in the re-run too */ }
    const c = cell(tag, scene, v); if (!c) continue; s[tag + v] = c; hashes[tag + v] = c.hash;
    out += `| ${scene} | ${names[v]} | ${tag === 't2' ? 'first' : 're-run'} | ${c.tasks.map(x => f(x)).join(', ')} (${f(c.task)}) | ${f(c.script)} | ${f(c.lay)} | ${f(c.sty)} | ${c.p95s.map(x => f(x, 1)).join(', ')} (${f(c.p95, 1)}) | ${f(c.frames, 0)} | ${f(c.drawing, 0)} | ${c.draw} | ${c.busy} |\n`;
  }
  const row = (tag) => { const b = s[tag + 'base'], o = s[tag + 'open']; return b && o ? { task: o.task, tc: (o.task / b.task - 1) * 100, p95: o.p95, pc: (o.p95 / b.p95 - 1) * 100, bp: b.p95, bt: b.task, ls: o.lay + o.sty } : null; };
  const a = row('t2'), z = row('t3');
  sum.push(`| ${scene} | ${a ? `${f(a.bt)} / ${f(a.task)} (${f(a.tc, 1)} %)` : 'n/a'} | ${z ? `${f(z.bt)} / ${f(z.task)} (${f(z.tc, 1)} %)` : 'n/a'} | ${a ? `${f(a.bp, 1)} / ${f(a.p95, 1)} (${f(a.pc, 1)} %)` : 'n/a'} | ${z ? `${f(z.bp, 1)} / ${f(z.p95, 1)} (${f(z.pc, 1)} %)` : 'n/a'} | ${a ? f(a.ls) : 'n/a'} | ${z ? f(z.ls) : 'n/a'} |`);
}
console.log(out + '\n| Scene | First: baseline / open task ms (change) | Re-run: baseline / open task ms (change) | First: baseline / open p95 ms (change) | Re-run: baseline / open p95 ms (change) | First: layout + style ms/frame, open | Re-run: layout + style ms/frame, open |\n|---|---|---|---|---|---|---|\n' + sum.join('\n'));
console.error(JSON.stringify(hashes));
