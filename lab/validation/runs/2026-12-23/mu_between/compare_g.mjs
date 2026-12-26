// node compare_g.mjs <lab>   g(r) of gen.jsonl over the TG-43U1 consensus (tables in src/mods/brachy.js), one standard error in brackets
import { readFileSync } from 'node:fs';
const br = readFileSync(process.argv[2] + '/src/mods/brachy.js', 'utf8'), T = n => eval(br.match(new RegExp('const ' + n + ' = (\\[[^;]+\\]);'))[1]);
const C = { i125: [T('G125'), T('G125P')], pd103: [T('G103L'), T('G103P')] }, RR = [1.5, 2, 3, 5, 7, 10];
const rows = readFileSync(new URL('gen.jsonl', import.meta.url), 'utf8').trim().split('\n').map(JSON.parse);
console.log('engine g(r) / TG-43U1 consensus; seed ' + rows[0].seed + ', ' + rows[0].n + ' histories a case; inversion_fix.patch throughout');
for (const [k, name] of [[0, 'g_L'], [1, 'g_P']]) { console.log('\nagainst ' + name + '  r (cm)                 ' + RR.map(r => String(r).padEnd(14)).join(''));
  for (const q of rows) { const id = /125|6711/.test(q.id) ? 'i125' : 'pd103', c = C[id][k];
    console.log(('engine ' + q.tree + ', boundIncoh ' + q.opt + ', ' + q.id).padEnd(40), RR.map(r => { const v = (c.find(a => a[0] === r) || [])[1], i = q.r.indexOf(r); return v ? ((q.g[i] / v).toFixed(3) + ' (' + (q.se[i] / v).toFixed(4) + ')').padEnd(14) : '-'.padEnd(14); }).join('')); } }
