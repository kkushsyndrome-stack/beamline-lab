// D-16 (adapted from d19): engine g_P(r) / TG-43U1 consensus g_P for I-125 and Pd-103, four tables. Run from lab/:
//   node validation/runs/2026-12-16/d16/compare.mjs     (writes compare.txt next to this file)
// Consensus: G125P and G103P in src/mods/brachy.js (TG-43U1 Tables II and III, point-source columns); t_brachy.mjs checks
// the I-125 table against the same values (its cons list) and gates 2 and 3 cm at 5 %.
import { readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
const here = f => new URL('./' + f, import.meta.url);
const root = f => new URL('../../../../' + f, import.meta.url);
const tables = src => { const o = {}; for (const id of ['i125', 'pd103']) o[id] = JSON.parse(src.match(new RegExp('\\b' + id + ': (\\{[^}]*\\})'))[1]); return o; };
const br = readFileSync(root('src/mods/brachy.js'), 'utf8');
const cons = { i125: eval(br.match(/const G125P = (\[[^;]+\]);/)[1]), pd103: eval(br.match(/const G103P = (\[[^;]+\]);/)[1]) };
const T = {
  'pre-D-03 (git 7099023)': tables(execSync('git show 7099023:lab/src/mods/brachy_data.js', { encoding: 'utf8' })),
  'brachy_data.js now': tables(readFileSync(root('src/mods/brachy_data.js'), 'utf8')),
  '3.0 rerun (d19, off)': JSON.parse(readFileSync(new URL('../../2026-12-15/d19/gen_off.json', import.meta.url), 'utf8')),
  'd19 KN angles': JSON.parse(readFileSync(new URL('../../2026-12-15/d19/gen_on.json', import.meta.url), 'utf8')),
  'd16 S(x,Z) angles': JSON.parse(readFileSync(here('gen_on.json'), 'utf8')),
};
const names = Object.keys(T), lines = [], out = s => { lines.push(s); console.log(s); };
const head = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim();
out(`# compare.mjs (d16)  ${new Date().toISOString()}  node ${process.version}  HEAD ${head} with uncommitted change`);
out('# engine g_P(r) / consensus g_P (TG-43U1 point-source column); in brackets the table standard error / consensus.');
out('# t_brachy gate (I-125 only): |ratio - 1| < 0.05 at 2 and 3 cm. No consensus gate on Pd-103 (only g(5 cm) Pd-103 < I-125 < Ir-192).');
for (const id of ['i125', 'pd103']) {
  out(`\n${id}   r(cm)  consensus | ` + names.map(n => n.padEnd(22)).join(' | '));
  for (const [r, c] of cons[id]) {
    const i = T[names[0]][id].r.indexOf(r); if (i < 0 || r === 1) continue;
    out(`        ${String(r).padEnd(5)} ${String(c).padEnd(9)} | ` + names.map(n => { const t = T[n][id]; return ((t.g[i] / c).toFixed(3) + ' (' + (t.se[i] / c).toFixed(3) + ')').padEnd(22); }).join(' | '));
  }
}
out('\nt_brachy gate on I-125 (2 and 3 cm within 5 %):');
for (const n of names) { const t = T[n].i125, rr = [2, 3].map(r => t.g[t.r.indexOf(r)] / cons.i125.find(c => c[0] === r)[1]); out(`  ${n.padEnd(24)} ${rr.map(v => v.toFixed(3)).join(' ')}  ${rr.every(v => Math.abs(v - 1) < 0.05) ? 'pass' : 'FAIL'}`); }
out('\nt_brachy ordering at 5 cm (Pd-103 < I-125; Ir-192 from the current table):');
const ir = JSON.parse(readFileSync(root('src/mods/brachy_data.js'), 'utf8').match(/ir192: (\{[^}]*\})/)[1]).g[8];
for (const n of names) { const p = T[n].pd103.g[8], i = T[n].i125.g[8]; out(`  ${n.padEnd(24)} ${p} < ${i} < ${ir}: ${p < i && i < ir ? 'pass' : 'FAIL'}`); }
out('\nD-19 adoption rule at 10 cm, limits as pre-registered in NOTES.md (smaller of brachy_data.js now and the 3.0 engine regeneration: I-125 0.263, Pd-103 0.151):');
for (const [id, lim] of [['i125', 0.263], ['pd103', 0.151]]) { const c = cons[id].find(q => q[0] === 10)[1], t = T['d16 S(x,Z) angles'][id], v = Math.abs(t.g[t.r.indexOf(10)] / c - 1); out(`  ${id}: |ratio - 1| = ${v.toFixed(3)} against ${lim}: ${v < lim ? 'pass' : 'FAIL'}`); }
writeFileSync(here('compare.txt'), lines.join('\n') + '\n');
