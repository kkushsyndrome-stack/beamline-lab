// node compare_repair.mjs   g_repair.jsonl over the consensus g_L (TG-43U1, the table in src/mods/brachy.js), as computed and divided by the closure of the inversion
import { readFileSync } from 'node:fs';
const rd = f => readFileSync(new URL(f, import.meta.url), 'utf8'), rows = rd('g_repair.jsonl').trim().split('\n').map(l => JSON.parse(l)), cl = rd('closure.txt').split('\n');
const G = { I: { 1.5: .908, 2: .814, 3: .632, 5: .364, 7: .199, 10: .0803 }, Pd: { 1.5: .749, 2: .555, 3: .302, 5: .0887, 7: .0262, 10: .00615 } }, RR = [1.5, 2, 3, 5, 7, 10];
const bias = p => { const l = cl.find(q => q.startsWith(p) && q.includes('cells')), o = {}; for (const m of l.matchAll(/([\d.]+): ([\d.]+)/g)) o[+m[1]] = +m[2]; return o; };
const C = { I: bias('I-125'), Pd: bias('Pd-103') };
console.log('# new engine, option boundIncoh on, point source, 12 million histories a case, seeds 20261224 and 20261225 (high lines); g / consensus g_L');
console.log('# "corrected": divided by what the same tally and inversion make of the consensus itself (closure.txt, cells). One standard error in brackets.');
console.log('# r (cm)'.padEnd(46) + RR.map(r => String(r).padEnd(15)).join(''));
for (const q of rows) { const k = q.id.startsWith('pd') ? 'Pd' : 'I', name = q.id + (q.esc ? ', soft escape ' + q.esc : '');
  for (const c of [0, 1]) console.log((c ? '   corrected' : name).padEnd(46) + RR.map(r => { const i = q.r.indexOf(r), d = G[k][r] * (c ? C[k][r] : 1); return ((q.g[i] / d).toFixed(3) + ' (' + (q.se[i] / d).toFixed(3) + ')').padEnd(15); }).join('')); }
