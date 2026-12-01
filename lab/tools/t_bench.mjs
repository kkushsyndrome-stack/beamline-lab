// The rebuilt bench (src/bench.js, panels.js, labs.js): the workbench page, its toolbar and tiles, the instruments with
// their uncertainty bands, the own-data overlay on the depth and profile panels, building, undo, and the old ids.
//   node tools/t_bench.mjs
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/scenes2.js'], quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, B = BL.B, bench = BL.bench, M = BL.metrics;
let bad = 0, n = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('FAIL  ' + m + (x ? ' (' + x + ')' : '')); } else console.log('ok    ' + m + (x ? ' (' + x + ')' : '')); };
app.visit('bench-pdd'); app.pump(3);
ok(app.errors.length === 0, 'the page opens without errors', JSON.stringify(app.errors).slice(0, 200));
for (const id of ['bench', 'scene-select', 'bench-run', 'bench-clear', 'bench-show-tracks', 'bench-show-dose', 'bench-show-iso', 'bench-show-live', 'bench-scale', 'bench-canvas', 'bench-legend', 'bench-guide', 'bench-tile-n', 'palette', 'mat-water', 'tool-erase', 'seg-brush', 'btn-undo', 'btn-redo', 'btn-reset-bench', 'tg-mirror', 'bench-ins-depth', 'bench-ins-profile', 'profile-depth'])
  ok(!!app.$('#' + id), '#' + id + ' exists');
ok(BL.PRESETS.bench && BL.PRESETS.bench.some(p => p.id === 'pdd') && BL.PRESETS.bench.some(p => p.id === 'lung-field'), 'every experiment is a set-up (base and second catalogue)');
// run a measurement through the real run button and wait for it
B.seed(5);
app.click('#bench-run');
ok(bench.running, 'Run starts the beam');
app.click('#bench-run'); ok(!bench.running, 'Stop stops it');
bench.run(100000);
await app.until(() => !bench.running, 120000);
const W = bench.W;
ok(W.nPrim >= 100000, 'the run finished', String(W.nPrim));
app.pump(6);
ok(/^\d/.test(app.text('#bench-tile-n-value').replace(/[\s,]/g, '')), 'the histories tile shows a count', app.text('#bench-tile-n-value'));
// the depth curve: dmax of 6 MV and the uncertainty band
const c = bench.depthCurve(), pk = M.peak(c.dose);
ok(pk.x > 1 && pk.x < 2.4, 'the 6 MV depth of maximum is about 1.5 cm', pk.x.toFixed(2));
const un = bench.uncert('depth');
ok(un && un.length === c.dose.length, 'the depth curve has a batch uncertainty');
const i1 = c.dose.findIndex(p => p[0] > 3), u1 = un[i1];
ok(u1 > 0.0005 && u1 < 0.2, 'relative uncertainty at 3 cm is plausible for the count', (100 * u1).toFixed(2) + '%');
// the batch uncertainty against the real scatter: six independent runs of 25,000 histories, one bin at 5 cm
{ const vals = [], us = [], iz = c.dose.findIndex(p => p[0] > 5);
  for (let seed = 11; seed <= 16; seed++) {
    bench.clearTallies(); B.seed(seed);
    for (let k = 0; k < 10; k++) { B.run(bench.W, bench.beams, 2500); bench.statTick(); }
    vals.push(bench.depthCurve().dose[iz][1]); us.push(bench.uncert('depth')[iz]);
  }
  const m = vals.reduce((p, q) => p + q, 0) / vals.length, sd = Math.sqrt(vals.reduce((p, q) => p + (q - m) * (q - m), 0) / (vals.length - 1)), um = us.reduce((p, q) => p + q, 0) / us.length;
  ok(sd / m > 0.5 * um && sd / m < 2 * um, 'the batch uncertainty matches the scatter of independent runs', 'scatter ' + (100 * sd / m).toFixed(2) + '% against estimate ' + (100 * um).toFixed(2) + '%'); }
// own data: the sample is made from the bench, loaded, and compared
const smp = BL.benchOwn.makeSample(bench, 'depth'), own = BL.benchOwn.fromTable(smp);
ok(own.n > 40 && smp.fromSample, 'the sample depth curve has readings and says it is synthetic', String(own.n));
const R = BL.benchOwn.depthRows(own.pts, 0, bench.scene, true), R0 = BL.benchOwn.depthRows(bench.depthCurve().dose, 0, bench.scene, true);
const d10 = R.rows.find(r => r.key === 'd10').v, d10m = R0.rows.find(r => r.key === 'd10').v;
ok(Math.abs(d10 - d10m) < 3, 'the same analysis on the sample gives the bench dose at 10 cm to within the noise', d10.toFixed(1) + ' against ' + d10m.toFixed(1));
app.click('#bench-depth-own-load'); app.pump(2);
ok(!!app.$('#imp-sample'), 'the importer opens with a sample button');
app.click('#imp-sample'); app.pump(1); app.click('#imp-use'); app.pump(4);
ok(!!app.$('#bench-depth-own-table') && !!app.$('#imp-clear-bench-depth'), 'the comparison table and the clear button appear');
ok(/differs from it by/.test(app.text('#bench-depth-own-rms')), 'the root mean square difference is shown', app.text('#bench-depth-own-rms'));
app.click('#imp-clear-bench-depth'); app.pump(2);
ok(!app.$('#bench-depth-own-table') && !BL.importer.recall('bench-depth'), 'clear my data removes the curve and forgets it');
// the profile overlay
const ps = BL.benchOwn.makeSample(bench, 'profile'); ok(ps.rows.some(r => r[0] < 0) && ps.rows.some(r => r[0] > 0), 'the sample profile is centred on zero (negative and positive positions)');
// building and undo
bench.load(BL.resolveScene(BL.sceneById('free'))); app.pump(2);
const cellsBefore = bench.W.mat.slice();
bench.tool = { kind: 'mat', key: 'lead' };
bench.pointer('down', [5, 5], { button: 0, preventDefault() {} }); bench.pointer('move', [6, 5], {}); bench.pointer('up', [6, 5], {});
let diff = 0; for (let i = 0; i < cellsBefore.length; i++) if (bench.W.mat[i] !== cellsBefore[i]) diff++;
ok(diff > 20, 'dragging paints lead cells', String(diff));
bench.worldChanged();
app.click('#btn-undo'); app.pump(2);
let diff2 = 0; for (let i = 0; i < cellsBefore.length; i++) if (bench.W.mat[i] !== cellsBefore[i]) diff2++;
ok(diff2 === 0, 'undo puts it back');
// toggles
{ const t0 = bench.show.tracks; app.click('#bench-show-tracks'); ok(bench.show.tracks === !t0, 'the tracks toggle works'); app.click('#bench-show-tracks'); }
app.click('#bench-scale-lin'); ok(bench.show.lin === true, 'the linear scale button works'); app.click('#bench-scale-log');
// every scene opens
for (const s of BL.SCENES.slice(0, 12)) { try { app.visit('bench-' + s.id); app.pump(2); } catch (e) { ok(false, s.id + ' threw ' + e.message); } }
ok(app.errors.length === 0, 'twelve scenes open without errors');
console.log(n + ' checks, ' + bad + ' failed');
process.exit(bad ? 1 : 0);
