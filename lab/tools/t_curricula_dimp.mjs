// Checks src/content/00_curricula_dimp.js against coverage_dimp.md.   node tools/t_curricula_dimp.mjs
import { boot } from './dom.mjs';
import { readFileSync } from 'node:fs';
const app = boot({ mods: [], content: ['content/00_curricula.js', 'content/00_curricula_dimp.js'], quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL; let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok    ' : 'FAIL  ') + m); if (!c) fails++; };
const t = readFileSync(new URL('../../research_notes/Radiotherapy physics trainer curricula/coverage_dimp.md', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const sec = (a, b) => t.slice(t.indexOf(a), t.indexOf(b));
const A = sec('\n## A.', '\n## B.'), B0 = sec('\n## B.', '\n## C.'), C = sec('\n## C.', '\n## D.'), D = sec('\n## D.', '\n## E.');
const B = B0.slice(0, B0.indexOf('Part 1 headings not listed'));
const defA = new Set([...A.matchAll(/^(\d+\.\d+\.\d+)\[/gm)].map(m => m[1]));
const defB = new Set([...B.matchAll(/(?<![\w.])((?:[MQ][1-5]\.[1-5])|(?:G\d(?:\.\d+)?)|(?:C\d))(?=[ ;:])/g)].map(m => m[1]));
let rc = new Set([...C.matchAll(/\bR3\.(?:1\.3[a-l]|3[a-n]\d?|4[a-s])\b/g)].map(m => m[0]).concat([...C.matchAll(/\bT2\.(?:1|3|2[a-h]|4[a-j]|5\.\d[a-z])\b/g)].map(m => m[0])));
rc = new Set([...rc].filter(c => ![...rc].some(o => o !== c && o.startsWith(c) && /^\d+$/.test(o.slice(c.length)))));
const items = k => BL.CURRICULA[k].areas.flatMap(a => a.topics.flatMap(tp => tp.los.map(l => l.id)));
const once = (k, def, name) => { const ids = items(k), s = new Set(ids); ok(ids.length === s.size, name + ': no id twice (' + ids.length + ')'); ok(ids.length === def.size && ids.every(i => def.has(i)) && [...def].every(i => s.has(i)), name + ': ids equal the file (' + def.size + ')'); };
once('dimp_teap', defA, 'dimp_teap'); once('dimp_abr', defB, 'dimp_abr'); once('dimp_aapm', rc, 'dimp_aapm');
ok(BL.CURRICULA.dimp_teap.areas.reduce((s, a) => s + a.topics.reduce((x, tp) => x + tp.los.reduce((y, l) => y + l.els.length, 0), 0), 0) === 264, 'dimp_teap: 264 Elements');
const mods = [...D.matchAll(/^`([a-z]+)` \*\*/gm)].map(m => m[1]), re = [...D.matchAll(/^`([a-z]+)` \(existing\)/gm)].map(m => m[1]);
ok(mods.length === 29 && mods.every(m => BL.CURRICULA_PLAN[m] && BL.CURRICULA_PLAN[m].title && BL.CURRICULA_PLAN[m].area && BL.CURRICULA_PLAN[m].roles[0] === 'dimp'), 'every new module of section D is in the plan with id, title, area, roles');
ok(re.length === 19 && re.every(m => BL.CURRICULA_PLAN[m] && BL.CURRICULA_PLAN[m].dimp_teap), 'the 19 reused modules carry dimp lists');
const cited = k => new Set([...mods, ...re].flatMap(m => BL.CURRICULA_PLAN[m]['dimp_' + k.split('_')[1]] || []));
for (const k of ['dimp_teap', 'dimp_abr', 'dimp_aapm']) { const c = cited(k); ok(items(k).filter(i => !c.has(i)).length === 0 && [...c].every(i => items(k).includes(i)), k + ': plan cites every item and only defined items'); }
ok(BL.CURRICULA.teap && BL.CURRICULA.abr && BL.CURRICULA.aapm && BL.CURRICULA.dimp_teap.roles[0] === 'dimp', 'ROMP curricula still present; dimp roles set');
process.exit(fails ? 1 : 0);
