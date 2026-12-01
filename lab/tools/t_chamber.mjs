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
for (const id of ['chamber', 'chamber-tab-cav', 'chamber-tab-ref', 'cav-kind', 'cav-beam', 'cav-gas', 'cav-wall', 'cav-gap', 'cav-tile-main', 'cav-theory', 'bench-run']) ok(!!app.$('#' + id), '#' + id);
pick('cav-kind', 'fano'); pick('cav-e', 1); pick('cav-gap', 0.2);
ok(bench.scene.id === 'fano', 'the Fano scene is on the bench');
B.seed(3); B.run(bench.W, bench.beams, 400000); bench.dirty = true; bench.emit('update'); app.pump(2);
const g = bench.regionReading(1), a = bench.regionReading(2), b = bench.regionReading(3), r = g.dose / ((a.dose + b.dose) / 2);
ok(Math.abs(r - 1) < 0.03, 'the gas-to-wall ratio is 1 within 3% at 400,000 histories', r.toFixed(4));
ok(/^[01]\.\d{3}/.test(app.text('#cav-tile-main-value')), 'the main tile shows the ratio', app.text('#cav-tile-main-value') + ' ' + app.text('#cav-tile-main-sub'));
pick('cav-kind', 'slab'); pick('cav-beam', 'co60'); pick('cav-gas', 'air'); pick('cav-wall', 'water'); pick('cav-gap', 0.2);
ok(bench.scene.id === 'slab' && bench.W.nPrim < 5000, 'pressing a choice again restarts the count', String(bench.W.nPrim));
B.seed(4); B.run(bench.W, bench.beams, 300000); bench.dirty = true; bench.emit('update'); app.pump(2);
ok(!!app.$('#cav-spr-sa') && /^1\.\d{3}/.test(app.text('#cav-spr-sa-value')), 'the Spencer-Attix ratio is shown', app.text('#cav-spr-sa-value'));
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
