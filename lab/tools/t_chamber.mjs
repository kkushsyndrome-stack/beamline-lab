// The rebuilt chamber lab and challenges pages: ids kept, tiles filled, the Fano test through the page, a reference-dosimetry
// session through the page (readings, worksheet check), and a challenge tested through its own button.
//   node tools/t_chamber.mjs
import { boot } from './dom.mjs';
const app = boot({ quiet: true });
if (app.errors.length) { console.log(app.errors.slice(0, 3)); process.exit(1); }
const BL = app.BL, B = BL.B, bench = BL.bench;
let bad = 0, n = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('FAIL  ' + m + (x ? ' (' + x + ')' : '')); } else console.log('ok    ' + m + (x ? ' (' + x + ')' : '')); };
const pick = (g, v) => app.click('#' + g + ' button[data-v=' + JSON.stringify(String(v)) + ']');
BL.store.set('chamberTab', 'cav'); BL.store.set('cavity', {});
app.visit('chamber'); app.pump(3);
ok(app.errors.length === 0, 'the chamber page opens', JSON.stringify(app.errors).slice(0, 200));
for (const id of ['chamber-lab', 'chamber-tab-cav', 'chamber-tab-ref', 'cav-kind', 'cav-beam', 'cav-gas', 'cav-wall', 'cav-gap', 'cav-tile-main', 'cav-theory', 'bench-run']) ok(!!app.$('#' + id), '#' + id);
pick('cav-kind', 'fano'); pick('cav-e', 1); pick('cav-gap', 0.2);
ok(bench.scene.id === 'fano', 'the Fano scene is on the bench');
B.resetTallies(bench.W); B.seed(3); B.run(bench.W, bench.beams, 400000); bench.dirty = true; bench.emit('update'); app.pump(2);
const g = bench.regionReading(1), a = bench.regionReading(2), b = bench.regionReading(3), r = g.dose / ((a.dose + b.dose) / 2);
ok(Math.abs(r - 1) < 0.03, 'the gas-to-wall ratio is 1 within 3% at 400,000 histories', r.toFixed(4));
ok(/^[01]\.\d{3}/.test(app.text('#cav-tile-main-value')), 'the main tile shows the ratio', app.text('#cav-tile-main-value') + ' ' + app.text('#cav-tile-main-sub'));
pick('cav-kind', 'slab'); pick('cav-beam', 'co60'); pick('cav-gas', 'air'); pick('cav-wall', 'water'); pick('cav-gap', 0.2);
ok(bench.scene.id === 'slab' && bench.W.nPrim < 5000, 'pressing a choice again restarts the count', String(bench.W.nPrim));
B.resetTallies(bench.W); B.seed(4); B.run(bench.W, bench.beams, 300000); bench.dirty = true; bench.emit('update'); app.pump(2);
ok(!!app.$('#cav-spr-sa') && /^1\.\d{3}/.test(app.text('#cav-spr-sa-value')), 'the approximate restricted stopping-power ratio is shown', app.text('#cav-spr-sa-value'));
// Region identities, source edits and mass-normalised ratio propagation.
ok(app.text('#cav-source-sampling').includes('uniform parallel strip'), 'source sampling is explicit');
ok(app.text('#cav-geometry').includes('the same shape at every depth into the screen') && app.text('#cav-geometry').includes('no chamber length') && app.text('#cav-geometry').includes('no end caps'), 'the page says that the slice is the same at every depth, with no chamber length and no end caps');
ok(app.text('#cav-spr-sa-label').includes('Restricted') && app.text('#cav-spr-sa-label').includes('approximate'), 'restricted integral is labelled as approximate');
pick('cav-wall', 'graphite');
ok(bench.regionReading(4).cells === 80 && bench.regionReading(5).cells === 80, 'each 0.5 mm slab wall owns two grid columns');
ok(bench.W.nPrim < 5000 && !/^1\.\d{3}/.test(app.text('#cav-tile-main-value')), 'wall edit clears old ratio');
pick('cav-beam', 'mv18');
ok(bench.src.spec === 'mv18' && app.text('#cav-source-sampling').includes('mv18'), 'beam edit updates real source and audit');
pick('cav-kind', 'farmer');
ok(bench.regionReading(4).cells > 0 && bench.regionReading(5).cells > 0, 'Farmer wall and electrode have separate scores');
pick('cav-cwall', 'none'); pick('cav-el', 'none');
ok(bench.regionReading(4).cells === 0 && bench.regionReading(5).cells === 0, 'removed hardware has no score cells');
ok(!!app.$('#cav-section-region') && !!app.$('#cav-run-0'), 'actual cell section exposes native keyboard controls');
app.click('#cav-run-0');
ok(app.text('#cav-section-detail').includes('cells') && app.text('#cav-section-detail').includes('Density'), 'cell-run selection reports transported bounds and density');
// Unequal masses detect arithmetic averaging; covariance cannot be assumed zero.
const originalReading = bench.regionReading, priorNb = bench.W.nb;
bench.W.nb = 4;
bench.regionReading = id => ({ dose: id === 1 ? 2 : id === 2 ? 2 : 6, mass: id === 3 ? 3 : 1, rel: id === 1 ? 0.05 : id === 2 ? 0.1 : 0.2 });
bench.emit('update');
ok(app.text('#cav-tile-main-value') === '2.500', 'reference pools scored energy by mass');
ok(app.text('#cav-tile-main-sub').includes('0.600') && app.text('#cav-tile-main-sub').includes('conservative'), 'ratio uncertainty uses covariance-safe triangle bound');
ok(!app.text('#cav-spr-ratio-label').includes('perturbation'), 'diagnostic does not claim clinical correction');
bench.regionReading = originalReading; bench.W.nb = priorNb;
app.visit('chamber-fano'); app.pump(2);
ok(bench.scene.id === 'fano' && app.text('#cav-source-sampling').includes('isotropic directions in 3D'), 'Fano route uses mass-sampled isotropic electrons');
pick('cav-e', 3); const size3 = bench.W.nx;
pick('cav-e', 0.3);
ok(bench.beams[0].E === 0.3 && bench.W.nx < size3 && bench.W.nPrim < 5000, 'energy edit rebuilds grid and source with fresh scores');
// the reference-dosimetry session
app.click('#chamber-tab-ref'); app.pump(2);
ok(!!app.$('#rd-fire-p300') && !!app.$('#rd-protocol') && !!app.$('#rd-beam') && !!app.$('#rd-newday') && !!app.$('#ws-check'), 'the session page has its controls');
for (let i = 0; i < 2; i++) { app.click('#rd-fire-p300'); app.click('#rd-fire-n300'); app.click('#rd-fire-p150'); }
ok(/\d\.\d{3}/.test(app.text('#rd-last')), 'the electrometer shows a reading', app.text('#rd-last'));
const day = BL.store.get('refdos', {}).day;
ok(day && day.log.length === 6, 'six readings were logged', String(day && day.log.length));
app.click('#ws-check'); app.pump(1);
ok(!!app.$('#rd-sheet'), 'the worksheet stays after Check');
app.click('#rd-newday'); app.pump(1);
app.click('#chamber-tab-cav'); app.pump(2);
ok(app.errors.length === 0, 'switching tabs leaves no errors', JSON.stringify(app.errors).slice(0, 200));
// every page of the lab has an address: a tab and an experiment write it, and no selected control is amber
{ const link = BL.link; let wrote = ''; BL.link = (r, name) => { if (link(r, name) !== false) wrote = r; }; const hash = () => wrote;
  app.visit('chamber-slab'); app.pump(2); app.click('#chamber-tab-ref'); app.pump(2); ok(hash() === 'chamber-worksheet', 'the session tab writes its address', hash());
  app.click('#chamber-tab-cav'); app.pump(2); ok(hash() === 'chamber-slab', 'the cavity tab writes the address of the last experiment', hash());
  pick('cav-kind', 'farmer'); app.pump(2); ok(hash() === 'chamber-farmer' && bench.scene.id === 'farmer', 'an experiment writes its address', hash());
  pick('cav-kind', 'slab'); app.pump(2); ok(bench.show.lin === true, 'the slab opens on the linear dose scale');
  const shown = () => (app.$('#cav-apparatus-tools').hidden ? 'transport' : 'apparatus'), first = shown();
  app.click('#chamber-lab-pane-switch-1'); app.pump(2); pick('cav-beam', 'mv6'); app.pump(2);
  ok(first === 'apparatus' && shown() === 'transport', 'the apparatus is the first picture, and a changed set-up keeps the one on show', first + ' ' + shown());
  ok(!!app.$('.wb-stage-body #cav-apparatus-canvas') && !!app.$('.wb-stage-body #bench-canvas'), 'the apparatus and the transport picture are both on the stage');
  const { readFileSync } = await import('node:fs'), src = readFileSync(new URL('../src/chamber.js', import.meta.url), 'utf8'), css = src.slice(src.indexOf("BL.addStyle('chamber'"), src.indexOf("BL.addPresets('chamber'"));
  ok(!/--lamp/.test(css) && (src.match(/--lamp/g) || []).length === 1, 'amber is the beam alone: not the selection, not a read-out'); }
// challenges
app.visit('challenges'); app.pump(2);
const L0 = BL.G.LEVELS[0];
ok(!!app.$('#lvl-' + L0.id) && BL.G.LEVELS.every(L => !!app.$('#lvl-' + L.id)), 'the list has a card for each of the ' + BL.G.LEVELS.length + ' challenges');
app.visit('challenge-' + L0.id); app.pump(3);
for (const id of ['btn-test', 'lvl-next', 'chl-tile-cost', 'chl-meter', 'palette']) ok(!!app.$('#' + id), '#' + id);
app.click('#btn-test');
ok(BL.challenge.busy, 'Test the design starts a run');
await app.until(() => !BL.challenge.busy, 120000);
ok(BL.challenge.result && Array.isArray(BL.challenge.result.goals), 'the test finished with a result', JSON.stringify(BL.challenge.result && BL.challenge.result.goals.map(x => x.pass)));
app.pump(2);
ok(!!app.$('#chl-result'), 'the result callout is shown');
for (const L of BL.G.LEVELS.slice(0, 6)) { app.visit('challenge-' + L.id); app.pump(2); }
ok(app.errors.length === 0, 'six challenges open without errors', JSON.stringify(app.errors).slice(0, 200));
console.log(n + ' checks, ' + bad + ' failed');
process.exit(bad ? 1 : 0);
