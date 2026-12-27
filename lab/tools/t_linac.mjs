// The linac walk-through (src/linac.js): every set-up opens and puts back all it shows, the part list and the stage bar work, the mode,
// the beam and the three topics change what is on the page, the bench is loaded with what the controls say, going back keeps a set-up, and
// a topic or a page that is left leaves nothing behind.
import { readFileSync } from 'node:fs';
import { boot } from './dom.mjs';
const app = boot({ mods: [] });
let bad = 0;
const ok = (name, cond, extra) => { console.log((cond ? 'ok   ' : 'FAIL ') + name + (extra ? '  [' + extra + ']' : '')); if (!cond) bad++; };
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, doc = app.document, el = id => doc.getElementById(id), pressed = id => !!el(id) && el(id).getAttribute('aria-pressed') === 'true';
const field = () => ['10', '20', '30', '40'].filter(v => el('head-field-' + v) && el('head-field-' + v).getAttribute('aria-checked') === 'true').join();
const errs = () => app.errors.length;
for (const p of ['x6', 'x18', 'fff', 'electron']) { app.visit('linac-' + p); app.pump(3); ok('preset #linac-' + p + ' opens', errs() === 0 && app.text('#linac-info').length > 200); }
ok('four presets are registered', (BL.PRESETS.linac || []).length === 4);
app.visit('linac'); app.pump(2);
app.click('#linac-mode-x'); app.pump(1);
ok('mode, energy and filter controls exist', ['linac-mode-x', 'linac-mode-e', 'linac-beam-mv6', 'linac-beam-mv10', 'linac-beam-mv15', 'linac-beam-mv18', 'linac-fff-in', 'linac-fff-out'].every(id => !!el(id)));
const num = id => { const e = doc.querySelector('#' + id + ' .ui-tile-num'); return e ? e.textContent.trim() : ''; };
for (const [b, d, t] of [['mv6', '1.5', '67'], ['mv10', '2.5', '74'], ['mv15', 'about 3', 'about 77'], ['mv18', '3.5', '80']]) { app.click('#linac-beam-' + b); app.pump(1); ok('the typical values of ' + b, num('linac-t-dmax') === d && num('linac-t-d10') === t, num('linac-t-dmax') + ' ' + num('linac-t-d10')); }
app.click('#linac-beam-mv18'); app.pump(2); ok('energy 18 MV shows in the beam tile', /18 MV/.test(app.text('#linac-t-beam')));
app.click('#linac-fff-out'); app.pump(2); ok('filter out is noted', /out/.test(app.text('#linac-t-beam')));
ok('the drawing says that the filter is out', /No filter \(thin plate\)/.test(app.text('#linac-head')) && !/Flattening filter/.test(app.text('#linac-head')));
app.click('#linac-stage-5'); app.pump(1); ok('stage 6 selects the target', /X-ray target/.test(app.text('#linac-part-name')), app.text('#linac-part-name'));
{ const on = Array.from(doc.querySelectorAll('.linac-now-one')).filter(e => !e.hasAttribute('aria-hidden')); ok('beside the drawing stand the name and the first sentence of the chosen part, and of no other', on.length === 1 && /X-ray target/.test(app.text(on[0])) && /Stage 6 of 10: X-rays/.test(app.text(on[0])) && /\.\s*$/.test(app.text(on[0])), on.length && app.text(on[0])); }
ok('only the bar’s step of the chosen part is pressed', Array.from(doc.querySelectorAll('.linac-step')).filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.id).join() === 'linac-stage-5');
app.input('#linac-part', 'bend'); app.pump(1); ok('the part selector chooses the bending magnet', /Bending magnet/.test(app.text('#linac-part-name')), app.text('#linac-part-name'));
ok('the bending magnet page links to the Treatment machines section', /machines-bending/.test(JSON.stringify(Array.from(doc.querySelectorAll('a')).map(a => a.getAttribute('href')))));
app.click('#linac-mode-e'); app.pump(2); ok('electron mode shows R90', !!el('linac-t-r90') && /R90/.test(app.text('#linac-t-r90')));
ok('one wording for the target that moved', /Target \(moved aside\)/.test(app.text('#linac-head')) && !/\(aside\)/.test(app.text('#linac-head') + app.text('#linac-machine')));
const now = () => Array.from(doc.querySelectorAll('.linac-now-one')).filter(e => !e.hasAttribute('aria-hidden')).map(e => app.text(e)).join(' | ');
const said = []; const say0 = BL.ui.announce; BL.ui.announce = function (t) { said.push(String(t)); return say0.apply(this, arguments); };
app.click('#linac-stage-5'); app.pump(1); ok('with electrons the words say that the target is out of the beam, on the page and spoken', /target moves out of the way/.test(now()) && !/in the path of the electron beam/.test(now()) && /moves out of the way/.test(said.join()), now());
app.input('#linac-part', 'filter'); app.pump(1); ok('with electrons the words are about the foils', /For electrons: a thin scattering foil/.test(now()) && !/cone of metal/.test(now()) && /scattering foil/.test(said.join()), now());
app.click('#linac-mode-x'); app.click('#linac-fff-out'); app.pump(2); ok('with the filter out the words are not about the cone', /filter removed/.test(now()) && !/cone of metal/.test(now()), now());
app.click('#linac-fff-in'); app.pump(1); ok('with the filter in they are', /cone of metal/.test(now()) && !/removed/.test(now()), now()); BL.ui.announce = say0;
// the Tab stop of each drawing follows a part chosen on the bar
{ const stop = id => Array.from(doc.querySelectorAll('#' + id + ' [role="button"]')).filter(g => g.getAttribute('tabindex') === '0').map(g => g.getAttribute('data-part') || 'headall').join(); if (doc.activeElement && doc.activeElement.blur) doc.activeElement.blur();
  app.click('#linac-stage-7'); app.pump(1); ok('the Tab stop of the drawings is the part chosen on the bar', stop('linac-head') === 'chamber' && stop('linac-machine') === 'headall', stop('linac-head') + ' ' + stop('linac-machine'));
  app.click('#linac-stage-4'); app.pump(1); ok('and in the whole machine too', stop('linac-machine') === 'bend', stop('linac-machine')); }
ok('the field says what it sets, for the drawings do not follow it', /Field of the chart/.test(app.text(doc.querySelector('.wb-rail') || doc.body)) && /drawn for a 21 cm field/.test(app.text(doc.querySelector('.wb-rail') || doc.body)));
app.click('#head-field-20'); app.pump(2); ok('field size control raises no error', errs() === 0);
// a set-up puts back everything the page shows, whatever was changed before it
app.click('#linac-beam-mv10'); app.click('#linac-fff-out'); app.click('#linac-stage-0'); app.click('#head-field-10'); app.pump(1);
app.visit('linac-x6'); app.pump(2);
ok('a set-up puts back the beam, the filter, the part and the field', /6 MV/.test(app.text('#linac-t-beam')) && /\bin\b/.test(app.text('#linac-t-beam')) && /Accelerating/.test(app.text('#linac-part-name')) && el('linac-part').value === 'guide' && field() === '40', app.text('#linac-t-beam') + ' ' + app.text('#linac-part-name') + ' ' + field());
// the topics: one picture at a time, and a topic that is left takes its tools with it
for (const [arg, there, gone] of [['pulses', 'linac-pulse-train', 'linac-machine'], ['bench', 'linac-bench-panel', 'linac-pulse-train'], ['head', 'linac-machine', 'linac-bench-panel']]) {
  app.click('#linac-low-' + arg); app.pump(2);
  ok('the topic ' + arg + ' shows its own picture and no other', !!el(there) && !el(gone) && pressed('linac-low-' + arg) && errs() === 0, JSON.stringify(app.errors).slice(0, 200)); if (arg === 'bench') { ok('the bench is mounted, with its Run', BL.bench.mounted === true && !!el('bench-run')); app.click('#bench-run'); app.pump(1); ok('a run starts', BL.bench.running === true); } }
ok('a bench that is left while it runs is stopped and taken down', !BL.bench.running && BL.bench.mounted === false && !el('bench-run') && !el('linac-more') && !el('linac-more-menu'));
ok('no id of the page is a route of the page', ['pulses', 'bench', 'x6', 'x18', 'fff', 'electron'].every(a => { app.visit('linac-' + a); app.pump(1); return ['pulses', 'bench', 'head', 'x6', 'x18', 'fff', 'electron'].every(b => !el('linac-' + b) || b === 'head'); }));
// the bench holds the head that the controls describe
{ const got = [], load0 = BL.bench.load; BL.bench.load = function (s) { got.push(JSON.stringify(s)); return load0.apply(this, arguments); };
  const want = (beam, filter, field) => JSON.stringify(BL.headScene({ beam, filter, field })), last = () => got[got.length - 1];
  BL.store.set('linac', {}); app.visit('linac-bench'); app.pump(2); ok('the bench opens with 6 MV, filter in, 40 cm', last() === want('mv6', true, 40));
  app.click('#head-field-10'); app.pump(1); ok('another field is on the bench', last() === want('mv6', true, 10)); app.click('#linac-fff-out'); app.pump(1); ok('the filter out is on the bench', last() === want('mv6', false, 10));
  app.click('#linac-beam-mv18'); app.pump(1); ok('another energy is on the bench', last() === want('mv18', false, 10)); BL.bench.load = load0;
  // finished runs: each under its own filter, and side by side only for the field that is set
  const plane0 = BL.benchPlane; let flat = 0.044; BL.benchPlane = () => ({ f: { flat }, pts: [] }); const run = v => { flat = v; BL.bench.W.nPrim = 2e6; BL.bench.emit('done'); app.pump(1); }, tile = id => num(id) + ' ' + app.text('#' + id);
  app.click('#linac-beam-mv6'); app.click('#linac-fff-in'); app.click('#head-field-40'); app.pump(1); run(0.044); ok('a finished run stands with its field', num('linac-t-in') === '4.4' && /40 cm field/.test(tile('linac-t-in')) && num('linac-t-out') === '–', tile('linac-t-in') + ' / ' + tile('linac-t-out'));
  app.click('#head-field-10'); app.click('#linac-fff-out'); app.pump(1); run(0.179); ok('a run of another field is not set beside it', num('linac-t-in') === '–' && /no finished run with a 10 cm field/.test(tile('linac-t-in')) && num('linac-t-out') === '17.9', tile('linac-t-in') + ' / ' + tile('linac-t-out'));
  app.click('#head-field-40'); app.pump(1); { const W = BL.bench.W; W.mat[0] = W.mat[0] ? 0 : 1; } run(0.2); ok('two runs of one field stand together, a head rebuilt by hand is named', num('linac-t-in') === '4.4' && num('linac-t-out') === '20.0' && /rebuilt by you/.test(tile('linac-t-out')) && !/rebuilt/.test(tile('linac-t-in')), tile('linac-t-in') + ' / ' + tile('linac-t-out'));
  ok('on the bench the field stands under the name of the bench', /Head on the bench/.test(app.text(doc.querySelector('.wb-rail')))); BL.benchPlane = plane0; }
for (const a of ['pulses', 'bench']) { app.visit('linac-' + a); app.pump(2); ok('#linac-' + a + ' opens its topic', pressed('linac-low-' + a) && errs() === 0); }
ok('the bench names its lead read-out', /Flatness/.test(app.text('#linac-t-flat')));
{ const st = doc.querySelectorAll('.lab-run-status'); ok('the run line has no voice of its own', Array.from(st).every(e => !e.getAttribute('role') && !e.getAttribute('aria-live'))); }
app.click('#linac-mode-e'); app.pump(2); ok('with electrons the bench says that it has no run for them', /electrons/.test(app.text('#linac-bench-panel')) && !!doc.querySelector('.linac-none') && errs() === 0);
app.click('#linac-mode-x'); app.click('#linac-low-head'); app.pump(1);
ok('BL.headScene is still available', typeof BL.headScene === 'function' && BL.headScene({ beam: 'mv6', filter: true, field: 10 }).ops.length > 10);
{ const src = readFileSync(new URL('../src/linac.js', import.meta.url), 'utf8');
  ok('no key is taken from the whole page, no frame is asked for outside the kit’s loop, no colour or size in a style of the code', !/document\.addEventListener\(\s*['"]key/.test(src) && !/requestAnimationFrame|setInterval/.test(src) && !/style:\s*['"`]/.test(src)); }
// the address and the topic agree: a set-up shows the machine, and the topic of the last visit gets its own address
{ BL.store.set('linac', { low: 'bench' }); app.visit('linac-fff'); app.pump(2); ok('a set-up opens on the machine, where its part is', pressed('linac-low-head') && !!el('linac-machine') && /Flattening filter/.test(app.text('#linac-part-name')));
  app.click('#linac-head-view-exploded'); app.click('#linac-low-bench'); app.visit('about'); const linked = [], link0 = BL.link; BL.link = function (r) { const done = link0.apply(this, arguments); if (done) linked.push(r); return done; }; app.visit('linac'); app.pump(2); BL.link = link0; ok('the topic of the last visit opens under its own address', pressed('linac-low-bench') && linked.join() === 'linac-bench', linked.join());
  app.click('#linac-low-head'); app.pump(2); ok('the view of the head that was chosen comes back', el('linac-head-view').value === 'exploded', el('linac-head-view').value); app.visit('linac-x6'); app.pump(2); ok('and a set-up puts it back', el('linac-head-view').value === 'section', el('linac-head-view').value); }
// going back to a set-up shows it as it was left (a history that behaves as a browser's)
{ const G = globalThis, loc = G.location, L = [{ hash: loc.hash, state: null }], h0 = Object.getOwnPropertyDescriptor(G, 'history'); let i = 0;
  Object.defineProperty(G, 'history', { configurable: true, value: { get state() { return L[i].state; }, get length() { return L.length; }, pushState() {}, replaceState(s, t, u) { L[i].state = JSON.parse(JSON.stringify(s)); if (u && String(u).includes('#')) { L[i].hash = '#' + String(u).split('#')[1]; if ('_hash' in loc) loc._hash = L[i].hash; } } } });
  const go = r => { L.splice(i + 1); L.push({ hash: '#' + r, state: null }); i++; loc.hash = r; app.pump(4); }, back = () => { i--; loc.hash = L[i].hash; app.pump(4); };
  BL.store.set('linac', {}); go('about'); go('linac-x18'); const first = app.text('#linac-t-beam') + num('linac-t-dmax'); go('glossary'); back();
  ok('Back to #linac-x18 shows 18 MV', BL.navKind() === 'back' && /18 MV/.test(first) && app.text('#linac-t-beam') + num('linac-t-dmax') === first, BL.navKind() + ' ' + app.text('#linac-t-beam'));
  app.click('#head-field-10'); app.pump(1); go('glossary'); back(); ok('and what the trainee changed in it', /18 MV/.test(app.text('#linac-t-beam')) && field() === '10', field());
  const forward = () => { i++; loc.hash = L[i].hash; app.pump(4); };
  go('linac-x6'); app.click('#head-field-20'); app.pump(1); back();
  ok('Back across another edited set-up restores the 18 MV field', field() === '10' && /18 MV/.test(app.text('#linac-t-beam')), field());
  forward();
  ok('Forward restores the other visit and its own field', field() === '20' && /6 MV/.test(app.text('#linac-t-beam')), field());
  go('glossary'); go('linac-x6');
  ok('opening the same set-up afresh still starts with its defaults', field() === '40', field());
  app.click('#head-field-30'); app.pump(1); back(); back();
  ok('two visits to the same address keep separate edits', field() === '20', field());
  forward(); forward();
  ok('the later visit to the same address still has its own field', field() === '30', field());
  app.click('#linac-low-pulses'); app.pump(2); go('linac-electron'); back();
  ok('the linked topic comes back with the correct machine', pressed('linac-low-pulses') && !!el('linac-beam-mv6'));
  app.click('#linac-low-head'); app.pump(2);
  ok('returning from that topic keeps the originating set-up and field', /linac-x6$/.test(loc.hash) && field() === '30', loc.hash + ' ' + field());
  go('glossary'); BL.store.set('linac', {}); back();
  ok('clearing the machine retires the old entry before it can restore edits', field() === '40', field());
  go('linac-electron'); go('glossary'); back(); ok('Back to #linac-electron shows 9 MeV electrons', BL.navKind() === 'back' && !!el('linac-t-r90') && num('linac-t-beam') === '9', app.text('#linac-t-beam'));
  go('linac-fff'); go('linac-x18'); back(); ok('Back from another set-up shows the one the address names', BL.navKind() === 'back' && /6 MV/.test(app.text('#linac-t-beam')) && /filter out/.test(app.text('#linac-t-beam')) && app.text('#linac-t-beam').indexOf('18') < 0, app.text('#linac-t-beam'));
  go('linac-x18'); go('linac'); app.click('#linac-beam-mv6'); app.pump(1); back(); ok('and Back from the plain page, where another beam was chosen, too', BL.navKind() === 'back' && /18 MV/.test(app.text('#linac-t-beam')), app.text('#linac-t-beam'));
  go('linac-electron');
  go('linac-bench'); app.click('#linac-ebeam-12'); app.pump(1); back(); ok('Back from the bench to a set-up shows the machine, as the address says', BL.navKind() === 'back' && pressed('linac-low-head') && !!el('linac-machine'));
  if (h0) Object.defineProperty(G, 'history', h0); }
// a page that is left leaves no listener on the document and no observer more than before
{ const add = doc.addEventListener, rem = doc.removeEventListener, on = new Set(), key = (t, f) => { for (const x of on) if (x[0] === t && x[1] === f) return x; return null; };
  app.visit('about'); app.pump(2); doc.addEventListener = function (t, f) { if (!key(t, f)) on.add([t, f]); return add.apply(this, arguments); }; doc.removeEventListener = function (t, f) { const x = key(t, f); if (x) on.delete(x); return rem.apply(this, arguments); };
  for (const low of ['head', 'pulses', 'bench']) { for (let i = 0; i < 4; i++) { BL.store.set('linac', { low }); app.visit('linac'); app.pump(3); app.visit('about'); app.pump(3); } const left = Array.from(on).map(x => x[0]).filter(t => t === 'bl:stagebudget'); ok('four visits to the topic ' + low + ' leave no listener of the panes behind', left.length === 0, left.length); }
  doc.addEventListener = add; doc.removeEventListener = rem; }
app.visit('home'); ok('leaving raises no error', errs() === 0);
console.log(bad ? bad + ' check(s) failed' : 'all checks passed');
process.exit(bad ? 1 : 0);
