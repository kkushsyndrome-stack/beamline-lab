// Tests of the wave 2 MR-linac tutorials: every numeric answer is reproduced from BL.mrl, and the go-links open.
import { boot } from './dom.mjs';
import { readdirSync } from 'node:fs';
const tFiles = readdirSync(new URL('../src/content', import.meta.url)).filter(f => /^t_.*\.js$/.test(f)).map(f => 'content/' + f);
const app = boot({ mods: ['mods/a_beams.js', 'mods/mrl.js', 'mods/learn.js'], content: ['content/00_refs.js'].concat(tFiles), quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, M = BL.mrl;
let bad = 0;
const ok = (name, c, info) => { console.log((c ? 'ok   ' : 'FAIL ') + name + (info ? '   ' + info : '')); if (!c) bad++; };
const T = id => BL.TUTORIALS.find(t => t.id === id);
const ids = ['w2mrlorbit', 'w2mrlere', 'w2mrldist'];
for (const id of ids) ok('tutorial ' + id + ' registered, id unique', !!T(id) && BL.TUTORIALS.filter(t => t.id === id).length === 1);
const asks = id => T(id).steps.flatMap(s => (s.ask ? [].concat(s.ask) : []));
const within = (a, v) => Math.abs(a.ans - v) <= a.tol;
let a = asks('w2mrlorbit');
ok('radius 1 MeV 1.5 T', within(a[0], M.gyroradiusMm(1, 1.5)), M.gyroradiusMm(1, 1.5).toFixed(3));
ok('radius 1 MeV 0.35 T', within(a[1], M.gyroradiusMm(1, 0.35)), M.gyroradiusMm(1, 0.35).toFixed(3));
ok('turns in air', within(a[2], M.spiral(1, 1.5, 'air').loops), M.spiral(1, 1.5, 'air').loops.toFixed(1));
ok('range in water', within(a[3], M.csdaRange(1, 'water')), M.csdaRange(1, 'water').toFixed(4));
a = asks('w2mrlere');
ok('radius 2 MeV 1.5 T', within(a[0], M.gyroradiusMm(2, 1.5)), M.gyroradiusMm(2, 1.5).toFixed(3));
a = asks('w2mrldist');
ok('3.5 ppm of 1.5 T', within(a[0], M.fieldError(3.5, 1.5)));
ok('1.05 mm at 5 mT/m', within(a[1], M.displacement(M.fieldError(3.5, 1.5), 5)));
ok('0.525 mm at 10 mT/m', within(a[2], M.displacement(M.fieldError(3.5, 1.5), 10)));
const presets = new Set((BL.PRESETS.mrl || []).map(p => p.id));
for (const id of ids) for (const s of T(id).steps) if (s.go) ok('go-link ' + s.go[0] + ' is a preset', presets.has(s.go[0].replace(/^mrl-/, '')));
app.visit('mrl-gyro'); app.pump(3);
app.input('#mrl-T', '1');
ok('tile shows the radius', /3\.16/.test(app.text('#mrl-tile-r')), app.text('#mrl-tile-r'));
ok('stage canvas present', !!app.document.getElementById('mrl-orbit'));
for (const r of ['mrl-gyro', 'mrl-ere', 'mrl-profile', 'mrl-chamber', 'mrl-distortion', 'mrl']) { app.visit(r); app.pump(3); }
// the page on the workbench: every set-up has its picture on the stage, one main button at most, a line under every number of the strip
for (const p of BL.PRESETS.mrl.map(q => q.id)) {
  app.visit('mrl-' + p); app.pump(3);
  const v = app.document.getElementById('view'), q = s => Array.from(v.querySelectorAll(s)), tiles = q('.wb-tiles .ui-tile');
  ok('mrl-' + p + ': the stage holds a picture', q('.wb-stage canvas').length > 0);
  ok('mrl-' + p + ': at most one main button in the toolbar and none in the dock', q('.wb-toolbar .btn.primary').filter(b => !b.closest('.wb-panels')).length <= 1 && q('.wb-rail .btn.primary').length === 0);
  ok('mrl-' + p + ': every number of the strip has its line', tiles.length > 0 && tiles.every(t => { const s = t.querySelector('.ui-tile-sub'); return s && s.textContent.trim().length > 0; }), tiles.map(t => (t.querySelector('.ui-tile-sub') || { textContent: '-' }).textContent).join(' | '));
  ok('mrl-' + p + ': the page named in the row is the page shown', q('#mrl-tab button').filter(b => b.getAttribute('aria-pressed') === 'true' || b.getAttribute('aria-selected') === 'true').length === 1);
}
app.visit('mrl-distortion'); app.input('#mrl-d-B', '7'); app.click('#mrl-tab-qa'); app.pump(3); app.click('#mrl-tab-mr'); app.pump(3);
ok('a page named in the row opens with the values left there', +app.document.getElementById('mrl-d-B').value === 7, app.document.getElementById('mrl-d-B').value);
app.visit('mrl-distortion'); ok('a link opens the page with its starting values', +app.document.getElementById('mrl-d-B').value === 3, app.document.getElementById('mrl-d-B').value);
app.visit('mrl-nothing'); ok('a set-up that does not exist opens the page and says so', !!app.document.getElementById('unknown-arg') && !!app.document.getElementById('mrl-tab'));
ok('no errors while visiting', app.errors.length === 0 && app.consoleErrors.length === 0);
console.log(bad ? 'FAILED: ' + bad : 'all checks passed');
process.exit(bad ? 1 : 0);
