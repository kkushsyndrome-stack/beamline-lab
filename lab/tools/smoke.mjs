// Loads the program in Node and opens every page once.
//   node tools/smoke.mjs                       everything
//   node tools/smoke.mjs mods/tank.js          the base program plus the named plug-in files (and no others)
//   node tools/smoke.mjs --content mods/x.js   ... plus all content files
//   node tools/smoke.mjs --loose               broken cross-links between registries are printed as notes only
// Exits with code 1 if a file fails to load, a page fails to open, or (unless --loose) a cross-link is broken.
// (--strict, the old switch for the strict check, is still accepted; strict is now the default.)
import { boot } from './dom.mjs';
const args = process.argv.slice(2), withContent = args.includes('--content'), only = args.filter(a => !a.startsWith('--'));
const app = boot({ mods: only.length ? only.filter(f => f.startsWith('mods/')) : 'all', content: only.length ? (withContent ? 'all' : only.filter(f => f.startsWith('content/'))) : 'all', quiet: true });
const BL = app.BL;
const routes = new Set();
for (const s of BL.sections()) if (BL.views[s.id]) routes.add(s.id);
for (const v of Object.keys(BL.PRESETS || {})) for (const p of BL.PRESETS[v]) routes.add(v + '-' + p.id);
for (const m of BL.MODULES || []) routes.add('module-' + m.id);
if (BL.views.tutorial) for (const t of BL.TUTORIALS || []) routes.add('tutorial-' + t.id);
for (const a of BL.ASSIGNMENTS || []) routes.add('assignment-' + a.id);
for (const s of BL.SCENES || []) routes.add('bench-' + s.id);
let bad = 0;
for (const e of app.errors) { bad++; console.log('LOAD FAILED  ' + e.file + '\n    ' + ((e.error && e.error.stack) || e.error).toString().split('\n').slice(0, 4).join('\n    ')); }
const seen = app.errors.length;
let opened = 0;
for (const r of routes) {
  const before = app.errors.length, cBefore = app.consoleErrors.length;
  if (!/^[a-z]+(-[a-z0-9-]+)?$/.test(r)) { bad++; console.log('BAD ROUTE    #' + r + ' (letters only before the first hyphen; then a-z, 0-9 and hyphens)'); continue; }
  try { app.visit(r); app.pump(3); opened++; } catch (e) { bad++; console.log('PAGE THREW   #' + r + '\n    ' + ((e && e.stack) || e).toString().split('\n').slice(0, 4).join('\n    ')); continue; }
  for (const e of app.errors.slice(before)) { bad++; console.log('PAGE FAILED  #' + r + '\n    ' + ((e.error && e.error.stack) || e.error).toString().split('\n').slice(0, 4).join('\n    ')); }
  if (!app.errors.slice(before).length && app.consoleErrors.length > cBefore) { bad++; console.log('PAGE LOGGED AN ERROR  #' + r + '\n    ' + app.consoleErrors.slice(cBefore).join('\n').split('\n').slice(0, 4).join('\n    ')); }
  const view = app.document.getElementById('view');
  if (!view.childNodes.length) { bad++; console.log('PAGE EMPTY   #' + r); }
}
try { app.visit('home'); } catch (e) { bad++; console.log('home failed after the tour: ' + e.message); }
// checks on the registries
const ids = (list, what) => { const s = new Set(); for (const x of list || []) { if (s.has(x.id)) { bad++; console.log('DUPLICATE ' + what + ' id ' + x.id); } s.add(x.id); } };
ids(BL.MODULES, 'module'); ids(BL.TUTORIALS, 'tutorial'); ids(BL.SCENES, 'scene'); ids(BL.ASSIGNMENTS, 'assignment');
// cross-references between registries: problems by default, notes only with --loose
const strict = !args.includes('--loose');
console.log('cross-links: ' + (strict ? 'strict (a broken link fails the smoke test)' : 'loose (broken links are notes)'));
const note = msg => { if (strict) { bad++; console.log('BROKEN LINK  ' + msg); } else console.log('note: ' + msg); };
const routeOk = r => { const m = /^([a-z]+)(?:-([a-z0-9-]+))?$/.exec(r || ''); if (!m || !BL.views[m[1]]) return false; if (!m[2]) return true; const pre = BL.PRESETS[m[1]]; if (m[1] === 'bench') return (BL.SCENES || []).some(s => s.id === m[2]); if (m[1] === 'module') return (BL.MODULES || []).some(s => s.id === m[2]); if (m[1] === 'tutorial') return (BL.TUTORIALS || []).some(s => s.id === m[2]); if (m[1] === 'assignment') return (BL.ASSIGNMENTS || []).some(s => s.id === m[2]); return !pre || pre.some(p => p.id === m[2]) || ['about', 'questions', 'chamber', 'challenge', 'geom'].includes(m[1]); };
const bankTopics = new Set((BL.BANK || []).map(q => q.t));
for (const m of BL.MODULES || []) {
  for (const l of m.links || []) if (!routeOk(l[0])) note('module ' + m.id + ' links to #' + l[0] + ', which does not open');
  for (const s of m.scenes || []) if (!(BL.SCENES || []).some(x => x.id === s)) note('module ' + m.id + ' names bench experiment ' + s + ', which does not exist');
  for (const a of m.assign || []) if (!(BL.ASSIGNMENTS || []).some(x => x.id === a)) note('module ' + m.id + ' names assignment ' + a + ', which does not exist');
  for (const r of m.refs || []) if (!BL.REFS[r[0]]) note('module ' + m.id + ' cites unknown reference key ' + r[0]);
  for (const t of m.tutorials || []) if (!(BL.TUTORIALS || []).some(x => x.id === t)) note('module ' + m.id + ' names tutorial ' + t + ', which does not exist');
  for (const t of m.topics || []) if (!bankTopics.has(t)) note('module ' + m.id + ' has no questions for topic ' + t);
  if (!m.area || !(BL.AREAS || []).some(a => a[0] === m.area)) note('module ' + m.id + ' has no valid area');
}
for (const t of BL.TUTORIALS || []) {
  for (const s of t.steps || []) if (s.go && !routeOk(s.go[0])) note('tutorial ' + t.id + ' sends the trainee to #' + s.go[0] + ', which does not open');
  for (const r of t.refs || []) if (!BL.REFS[r[0]]) note('tutorial ' + t.id + ' cites unknown reference key ' + r[0]);
  for (const m of t.modules || []) if (!(BL.MODULES || []).some(x => x.id === m)) note('tutorial ' + t.id + ' names module ' + m + ', which does not exist');
}
const topics = new Set((BL.TOPICS || []).map(t => t[0]));
const unknown = new Set(); for (const q of BL.BANK || []) if (!topics.has(q.t)) unknown.add(q.t);
if (unknown.size) console.log('note: question topics with no BL.addTopic entry: ' + [...unknown].join(', '));
console.log((bad ? 'SMOKE FAILED: ' + bad + ' problem(s). ' : 'smoke ok. ') + app.files.length + ' files, ' + opened + ' of ' + routes.size + ' pages opened, ' + (BL.MODULES || []).length + ' modules, ' + (BL.TUTORIALS || []).length + ' tutorials, ' + (BL.BANK || []).length + ' questions.');
process.exit(bad ? 1 : 0);
