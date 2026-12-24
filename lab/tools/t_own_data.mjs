// Own data in the two reference sections (DEV.md 4b): node tools/t_own_data.mjs
// Water tank: an imported table runs through exactly the same analysis as a simulated scan. Beam models: a file from the
// importer becomes a curve over the model. Both go through the real importer dialog (src/import.js) with its sample.
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/a_beams.js', 'mods/tank.js', 'mods/beamview.js'], quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, T = BL.tank, O = T.own;
let bad = 0, n = 0;
const ok = (c, msg, info) => { n++; console.log((c ? 'ok    ' : 'FAIL  ') + msg + (info !== undefined ? '   ' + info : '')); if (!c) bad++; };
const f = (v, d) => (isFinite(v) ? (+v).toFixed(d === undefined ? 3 : d) : String(v));
const table = (r, unit, names) => ({ kind: 'table', name: 'test.csv', columns: [{ name: (names || ['depth'])[0], unit: unit }, { name: 'dose', unit: '%' }], rows: r });
app.window.matchMedia = q => ({ matches: /reduce/.test(q), media: q, addEventListener() {}, removeEventListener() {} });

// ---- 1. the same analysis: a noiseless ideal scan, written out as a table in mm, analysed as own data, gives the scan's own numbers
for (const [cfg, keys] of [[{ type: 'pdd' }, ['dmax', 'd10', 'd20', 'pdd2010', 'tpr2010']], [{ type: 'cross', depth: 10 }, ['width', 'pen', 'flat', 'symPoint']], [{ beam: 'x6fff', fx: 20, fy: 20, type: 'cross', depth: 10 }, ['width', 'pen', 'penRenorm']], [{ beam: 'e12', type: 'pdd', det: 'pp' }, ['dmax', 'i50', 'r80', 'rp']]]) {
  const c = Object.assign({}, T.DEF, { det: 'ideal', mode: 'step', step: 0.1, ref: false, seed: 3 }, cfg), r = T.scan(c, { noise: false });
  const cur = O.fromTable(table(r.x.map((x, i) => [10 * x, r.y[i] * 0.937]), 'mm'), { centre: false }), an = O.analyse(cur, c);
  let worst = 0; for (const k of keys) worst = Math.max(worst, Math.abs(an.A[k] - r.analysis[k]));
  ok(cur.kind === (cfg.type === 'pdd' ? 'pdd' : 'prof') && worst < 1e-9, 'same analysis as a scan (' + (cfg.beam || 'x6') + ', ' + cfg.type + '): ' + keys.join(', '), 'largest difference ' + worst.toExponential(1));
  ok(Math.abs(an.MA[keys[0]] - r.truthAnalysis[keys[0]]) < 1e-9, 'the model column is the same analysis of the beam model (' + keys[0] + ' ' + f(an.MA[keys[0]], 3) + ')');
}
// ---- 2. reading tables: units, order, duplicates, profiles, centring, errors
{
  const a = O.fromTable(table([[30, 50], [10, 100], [20, 80], [10, 98], [40, 30], [50, 20]], 'mm'));
  ok(a.kind === 'pdd' && a.x[0] === 1 && a.n === 5 && Math.abs(a.y[0] / a.y[1] - 99 / 80) < 1e-9 && Math.max.apply(null, a.y) > 90, 'mm become cm, rows are sorted, duplicate positions averaged and the curve normalised', JSON.stringify(a.x));
  const mapped = O.fromTable({ kind: 'table', name: 'm', columns: [], rows: [], map: { pos: { values: [0, 1, 2, 3, 4, 5] }, dose: { values: [40, 100, 90, 80, 70, 60] } } });
  ok(mapped.x[5] === 5 && mapped.kind === 'pdd', 'a table with mapped columns (the importer converts units) is used as it is');
  const pr = []; for (let x = -100; x <= 120; x += 2) pr.push([x, 100 / (1 + Math.exp((Math.abs(x - 10) - 50) / 3))]);
  const p = O.fromTable(table(pr, 'mm', ['position'])), p0 = O.fromTable(table(pr, 'mm', ['position']), { centre: false });
  ok(p.kind === 'prof' && Math.abs(p.shift - 1) < 0.02 && Math.abs(O.analyse(p, T.DEF).A.centre) < 0.02 && Math.abs(O.analyse(p0, T.DEF).A.centre - 1) < 0.02, 'negative positions make a profile; it is centred on its 50% points (shift ' + f(p.shift, 3) + ' cm) unless asked not to');
  let threw = ''; try { O.fromTable(table([[0, 1], [1, 2]], 'cm')); } catch (e) { threw = e.message; } ok(/five/.test(threw), 'too few readings are refused with a reason', threw);
  threw = ''; try { O.fromTable({ kind: 'image' }); } catch (e) { threw = e.message; } ok(/table/.test(threw), 'an image is refused');
  const e = O.fromTable(table(T.scan(Object.assign({}, T.DEF, { beam: 'e12', det: 'pp', type: 'pdd', mode: 'step', step: 0.1, ref: false }), { noise: false }).x.map((x, i, arr) => [10 * x, 100 - i]), 'mm'), { quantity: 'ionisation' });
  ok(e.quantity === 'ionisation', 'the electron curve can be marked as ionisation');
}
// ---- 3. the sample: a realistic noisy scan from this page's own simulation, labelled synthetic
{
  app.visit('tank-pdd6');
  const s = O.sample(), s2 = O.sample();
  ok(s.kind === 'table' && /not a measurement/.test(s.name) && s.columns[0].unit === 'mm' && s.rows.length > 40 && s.fromSample, 'sample: a synthetic table in mm, labelled', s.rows.length + ' rows');
  ok(s.rows.some((r, i) => i && r[1] !== s2.rows[i][1]), 'sample: two samples differ (noise and a new seed each time)');
  const cur = O.fromTable(s), an = O.analyse(cur, BL.tank.state.cfg);
  ok(Math.abs(an.A.dmax - an.MA.dmax) < 0.4 && Math.abs(an.A.d10 - an.MA.d10) < 2, 'sample: close to the model, as a real scan of this beam would be', 'dmax ' + f(an.A.dmax, 2) + ' against ' + f(an.MA.dmax, 2) + ' cm, D10 ' + f(an.A.d10, 1) + ' against ' + f(an.MA.d10, 1) + '%');
}
// ---- 4. through the page and the real importer dialog
{
  ok(!!BL.importer && typeof BL.importer.open === 'function', 'the importer is part of the build');
  app.visit('tank-pdd6'); app.click('#tank-run'); await app.until(() => BL.tank.state.done, 40000);   // the page no longer scans on entry: scan first, then compare my data with that scan
  ok(!!app.$('#tank-own-panel') && !!app.$('#tank-own-open') && !!app.$('#tank-own-panel .imp-privacy'), 'the tank shows the own-data panel with the privacy note');
  app.click('#tank-more'); app.click('#tank-own-load');   // in the More menu
  ok(!!app.$('#imp-dialog') && !!app.$('#imp-sample'), 'Load my own scans opens the importer with a sample button');
  app.click('#imp-sample'); await app.sleep(5); app.pump(2);
  ok(!!app.$('#imp-map-pos') && app.$('#imp-map-pos').value === '0' && app.$('#imp-unit-pos').value === 'mm', 'the importer maps the position column and reads its unit', app.$('#imp-map-pos') && app.$('#imp-unit-pos').value);
  app.click('#imp-use'); app.pump(2);
  const S = BL.tank.state;
  ok(S.own && S.own.kind === 'pdd' && S.own.n > 40 && !app.$('#imp-dialog'), 'the sample is loaded as my data and the dialog closes', S.own && S.own.n + ' readings');
  ok(!!app.$('#tank-own-table') && /\d/.test(app.text('#tank-own-m-dmax')) && /\d/.test(app.text('#tank-own-m-d10')), 'the own-data table shows dmax and D10', app.text('#tank-own-m-dmax') + ', ' + app.text('#tank-own-m-d10'));
  ok(/Within|Outside/.test(app.text('#tank-own-table')) && /Last scan/.test(app.text('#tank-own-table')), 'each number stands beside the model, the last scan and a tolerance');
  ok(BL.tank.state.last && app.$$('#tank-chart .chart-legend button').some(b => /My data/.test(b.textContent)), 'my data is drawn on the chart with the simulated scan');
  app.click('#tank-own-kind-prof'); ok(S.own.kind === 'prof' || /profile/i.test(app.text('#tank-own-panel')), 'the curve type can be changed');
  app.click('#tank-own-kind-pdd');
  app.click('#imp-clear-tank'); ok(S.own === null && !app.$('#tank-own-table') && !BL.importer.recall('tank'), 'Clear my data removes it from the page and from memory');
}
// ---- 4b. the column of the last scan says that scan's own numbers, whatever my curve is measured as
{
  const S = BL.tank.state, num = s => (/(\d+\.\d+)/.exec(s) || [])[1], col = () => num(app.$('#tank-own-m-r50').parentNode.children[3].textContent), m = () => num(app.text('#tank-m-r50'));
  app.visit('tank-electrons'); app.click('#tank-run'); await app.until(() => S.done, 40000);
  const r = S.last, q0 = S.ownOpts.quantity, conv = S.convert, got = [];
  O.add(table(r.x.map((x, i) => [10 * x, r.y[i]]), 'mm'));
  for (const on of [false, true]) { if (S.convert !== on) app.click('#tank-convert'); for (const q of ['ionisation', 'dose']) { app.click('#tank-own-quantity-' + q); got.push([on ? 'converted' : 'as read', q, col(), m()]); } }
  ok(r.quantity === 'ionisation' && got.every(g => g[2] && g[2] === g[3]) && got[0][2] === got[1][2] && got[2][2] === got[3][2], 'R50 of the last scan in my table is the R50 of its own analysis, for my curve as ionisation or as dose', got.map(g => g.join(' ')).join('; '));
  if (S.convert !== conv) app.click('#tank-convert'); S.ownOpts.quantity = q0; app.click('#imp-clear-tank');
}
// ---- 5. beam models: a file from the importer becomes a curve over the model
{
  app.visit('beams-import');
  const V = BL.beamview;
  V.session.curves.length = 0; V.session.active = null; V.redraw();
  ok(!!app.$('#beams-imp-load') && !!app.$('#beams-imp-drop') && !!app.$('#beams-import .imp-privacy') && /Your data stays in this browser/.test(app.text('#beams-private')), 'the beam models import panel uses the importer: a load button, a drop zone, the privacy note');
  app.click('#beams-imp-load'); app.click('#imp-sample'); await app.sleep(5); app.pump(2); app.click('#imp-use'); app.pump(2);
  ok(V.session.curves.length === 1 && V.session.curves[0].unit === 'cm' && /synthetic/.test(V.session.curves[0].name), 'the importer sample is added as a curve, positions in cm', V.session.curves[0] && V.session.curves[0].name);
  ok(/%/.test(app.text('#beams-gam-pass')) && !!app.$('#beams-imp-table'), 'the gamma test and the read-out run on it', app.text('#beams-gam-pass').slice(0, 60));
  V.addResult({ kind: 'table', name: 'dropped.csv', columns: [{ name: 'x', unit: 'mm' }, { name: 'd', unit: '' }], rows: [[-60, 5], [-50, 20], [-40, 90], [0, 100], [40, 90], [50, 20], [60, 5]] });
  ok(V.session.curves.length === 2 && V.session.curves[1].kind === 'prof' && V.session.curves[1].unit === 'mm', 'a dropped table without a mapping keeps its unit; negative positions make a profile');
  app.click('#beams-imp-clear'); ok(V.session.curves.length === 0, 'Clear my data removes the curves');
}
ok(app.errors.length === 0 && app.consoleErrors.length === 0, 'no errors collected', JSON.stringify(app.errors.slice(0, 2)) + ' ' + app.consoleErrors.slice(0, 2).join(' | '));
console.log(bad ? 'FAILED ' + bad + ' of ' + n + ' checks' : 'all ' + n + ' checks passed');
process.exit(bad ? 1 : 0);
