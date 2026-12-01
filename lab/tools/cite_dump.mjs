// Lists every BL.REFS entry (key, cite, kind, free, checked, defining file and line) and every key cited by a
// module, tutorial or assignment that has no entry.  Usage: node tools/cite_dump.mjs [--json out.json]
import { boot } from './dom.mjs';
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = boot({ mods: 'all', content: 'all', quiet: true });
const BL = globalThis.BL || (globalThis.window && globalThis.window.BL);
const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
const files = [];
(function walk(d) { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else if (/\.js$/.test(n)) files.push(p); } })(root);
const text = new Map(files.map(f => [f, readFileSync(f, 'utf8').split('\n')]));

function where(key) {
  const re = new RegExp(String.raw`^\s*['"]?` + key + String.raw`['"]?\s*:\s*\{`);
  const hits = [];
  for (const [f, lines] of text) if (lines.some(l => /addRefs/.test(l)) || /00_refs/.test(f)) lines.forEach((l, i) => { if (re.test(l)) hits.push(relative(join(root, '..'), f).split(String.fromCharCode(92)).join('/') + ':' + (i + 1)); });
  return hits;
}
const rows = Object.keys(BL.REFS).map(k => { const e = BL.REFS[k]; return { key: k, kind: e.kind, free: !!e.free, checked: e.checked, cite: e.cite, file: where(k) }; });

const cited = new Map();
const add = (key, who) => { if (!cited.has(key)) cited.set(key, []); cited.get(key).push(who); };
for (const m of BL.MODULES || []) for (const x of m.refs || []) add(x[0], 'module ' + m.id);
for (const t of BL.TUTORIALS || []) for (const x of t.refs || []) add(x[0], 'tutorial ' + t.id);
for (const a of BL.ASSIGNMENTS || []) for (const x of a.refs || []) if (Array.isArray(x)) add(x[0], 'assignment ' + a.id);
const missing = [...cited].filter(([k]) => !BL.REFS[k]).map(([key, by]) => ({ key, citedBy: by }));

const ji = process.argv.indexOf('--json');
if (ji > 0) writeFileSync(process.argv[ji + 1], JSON.stringify({ rows, missing }, null, 1));
console.log('Entries: ' + rows.length + ', checked true: ' + rows.filter(r => r.checked === true).length + ', checked false: ' + rows.filter(r => r.checked === false).length + ', checked unset: ' + rows.filter(r => r.checked === undefined).length);
for (const r of rows) console.log([r.key, r.kind, r.free ? 'free' : '-', String(r.checked), r.file.join(','), r.cite].join(' | '));
console.log('\nCited but with no entry (' + missing.length + '):');
for (const m of missing) console.log('  ' + m.key + '  <- ' + m.citedBy.join(', '));
if (app.errors && app.errors.length) console.log('\nLoad errors: ' + app.errors.length);
