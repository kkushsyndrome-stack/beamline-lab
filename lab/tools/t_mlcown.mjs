// Tests for the own-data features of the MLC lab (src/mods/mlc.js): gamma between two dose planes, measured against calculated fluence,
// named machines, and the numbers quoted in src/content/t_upg_tps_mlc.js. node tools/t_mlcown.mjs
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/a_beams.js', 'mods/a_machines.js', 'mods/mlc.js'], content: 'all', quiet: true });
if (app.errors.length) { console.log(app.errors.map(e => (e.error && e.error.stack) || e.error)); process.exit(1); }
const BL = app.BL, M = BL.mlc;
let bad = 0;
const ok = (c, msg, extra) => { if (!c) bad++; console.log((c ? 'ok    ' : 'FAIL  ') + msg + (extra !== undefined ? '   ' + extra : '')); };
const f = (x, d = 2) => Number(x).toFixed(d);
const $ = s => app.document.querySelector(s);
const tut = id => BL.TUTORIALS.find(t => t.id === id);

// ---- pure functions ----
const s = M.samplePlanes(), pa = M.planeFromResult(s.a), pb = M.planeFromResult(s.b);
ok(pa.nx === 64 && Math.abs(pa.dx - 0.25) < 1e-9, 'sample planes: 64 x 64 points of 2.5 mm');
let mxa = 0; for (const v of pa.v) mxa = Math.max(mxa, v);
ok(Math.abs(mxa - 2) < 0.01, 'sample plane A peaks at 2 Gy', f(mxa, 3));
const same = M.resamplePlane(pb, pa); ok(same.same && same.outside === 0, 'two planes on one grid are not interpolated');
const c32 = M.comparePlanes(pa, same.v, { dd: 3, dta: 2, thr: 10, global: true });
const c33 = M.comparePlanes(pa, same.v, { dd: 3, dta: 3, thr: 10, global: true });
const c11 = M.comparePlanes(pa, same.v, { dd: 1, dta: 1, thr: 10, global: true });
const cself = M.comparePlanes(pa, pa.v, { dd: 3, dta: 2 });
ok(cself.pass === 1 && cself.max < 1e-6, 'a plane against itself: every point passes, gamma 0');
console.log('info  A vs B: 3/2 ' + f(100 * c32.pass, 1) + ' %, 3/3 ' + f(100 * c33.pass, 1) + ' %, 1/1 ' + f(100 * c11.pass, 1) + ' %, points ' + c32.n + ', max diff ' + f(c32.maxDiff, 3) + ' Gy');
ok(c33.pass >= c32.pass && c32.pass >= c11.pass, 'a looser criterion never gives a lower pass rate');
ok(c32.maxDiff > 0 && c32.maxDiff < 1, 'largest dose difference is below 1 Gy');
// a plane on another grid is interpolated onto the reference grid
const tg = { nx: 32, ny: 32, dx: 0.5, dy: 0.5, x0: pa.x0 + 0.125, y0: pa.y0 + 0.125 };
const rc = M.resamplePlane(pa, tg), cdata = Float32Array.from(rc.v);
const coarse = { kind: 'dose', name: 'c', nx: 32, ny: 32, nz: 1, spacing: [5, 5, 1], origin: [tg.x0 * 10, tg.y0 * 10, 0], data: cdata, meta: { spacingGiven: true } };
const rs2 = M.resamplePlane(M.planeFromResult(coarse), pa); ok(!rs2.same, 'a plane on another grid is interpolated');
// a table without spacing is taken as 1 mm
const tab = BL.importer.gridFromTable({ name: 't', columns: [{ name: 'a' }, { name: 'b' }, { name: 'c' }], rows: [[1, 2, 3], [4, 5, 6], [7, 8, 9]] }, 'dose');
ok(tab.kind === 'dose' && tab.nx === 3 && Math.abs(M.planeFromResult(tab).dx - 0.1) < 1e-12, 'a matrix table is read as a dose plane of 1 mm spacing');
ok(Math.abs(M.normFactor(Float64Array.from([1, 2, 4]), Float64Array.from([2, 4, 8]), 'max') - 0.5) < 1e-12, 'normalisation by the maximum');
ok(M.normFactor([1, 2], [3, 4], 'none') === 1, 'no normalisation leaves the scale alone');

// ---- the page: dose planes ----
BL.store.set('mlc', {}); app.visit('mlc-owngamma'); app.pump(3);
ok(!!$('#mlc-own-load-a') && !!$('#mlc-own-load-b') && !!$('#mlc-own-clear') && !!$('#mlc-own-sample'), 'own dose planes page: load buttons, samples and clear button exist');
ok(!!$('#mlc-own-emptynote'), 'before any data it says what to load');
ok(/stay in this browser/.test(app.text('#mlc-body')), 'the privacy note is shown');
app.click('#mlc-own-sample'); app.pump(5);
ok(/Pass|Fail/.test(app.text('#mlc-own-chip')), 'with the samples there is a result: ' + app.text('#mlc-own-chip').slice(0, 70));
const L = BL.mlc.ui.tab.last;
ok(L.cmp && Math.abs(L.cmp.pass - c32.pass) < 1e-9, 'the page runs the same analysis as the pure function', f(100 * L.cmp.pass, 1) + ' %');
ok(/3 % \/ 2 mm/.test(app.text('#mlc-own-chip')), 'the result names the criteria');
ok(!!$('#mlc-own-crit') && /gray/.test(app.text('#mlc-own-assume')), 'the assumptions are stated (units in gray)');
app.input('#mlc-own-dta', '1'); app.input('#mlc-own-dd', '1'); app.pump(3);
ok(Math.abs(BL.mlc.ui.tab.last.cmp.pass - c11.pass) < 1e-9, 'changing the criteria re-runs the analysis (1 % / 1 mm)');
app.click('#mlc-own-clear'); app.pump(3);
ok(!!$('#mlc-own-emptynote') && !BL.importer.recall('mlc-own-plane-a'), 'Clear my data removes both planes');

// ---- the page: fluence ----
BL.store.set('mlc', {}); app.visit('mlc-ownfluence'); app.pump(3);
ok(!!$('#mlc-own-load-f') && !!$('#mlc-fl-sx') && !!$('#mlc-fl-norm'), 'own fluence page has its controls');
ok(!!$('#mlc-fl-emptynote'), 'no measured fluence yet: the page says what to load');
const geo = M.mkGeo({ R: 8, T: 6, tIntra: 0.012, tInter: 0.004, tg: 0.1, leafW: 0.5 }), G = M.mkGrid(20, 0.5, 10, 0.5), dlgv = M.dlg(geo);
const target = Float64Array.from(M.targetMap('parotid', 10, 20), v => v * 60), r = 600 / 60 / 2.5, plan = M.slidingPlan(target, 10, 20, 0.5, r, G.mapX0);
const F = M.deliverSliding(plan, geo, G, { dlgCorr: true, dlgValue: dlgv, err: { gap: 0 } });
const img = M.sampleMeasured(F, G);
ok(img.width === 120 && img.height === 50 && img.spacing[0] === 1, 'sample measured fluence: 120 x 50 pixels of 1 mm');
BL.importer.remember('mlc-own-fluence', img); BL.mlc.ui.show('fl'); app.pump(3);
const Lf = BL.mlc.ui.tab.last;
ok(Lf.cmp && Lf.cmp.n > 100, 'fluence comparison runs on the sample (' + (Lf.cmp && Lf.cmp.n) + ' points)');
const pf = (dd, dta, sx) => { const st = BL.mlc.ui.state.fl; st.sx = sx; st.dd = dd; st.dta = dta; BL.mlc.ui.show('fl'); app.pump(3); return BL.mlc.ui.tab.last.cmp; };
const a2 = pf(2, 1, 0), a3 = pf(2, 1, -0.7), a1 = pf(3, 3, 0);
console.log('info  fluence: 2/1 no shift ' + f(100 * a2.pass, 1) + ', 2/1 shifted -0.7 mm ' + f(100 * a3.pass, 1) + ', 3/3 no shift ' + f(100 * a1.pass, 1));
ok(a3.pass > a2.pass, 'moving the measured map by the 0.7 mm setup error raises the pass rate at 2 % / 1 mm');
ok(/multiplied by 0\.9/.test(BL.mlc.ui.tab.last.notes.join(' ')), 'the normalisation factor (about 1/1.02) is stated');
app.click('#mlc-own-clear'); app.pump(3);
ok(!BL.importer.recall('mlc-own-fluence'), 'Clear my data removes the measured fluence');

// ---- named machines ----
BL.store.set('mlc', {}); app.visit('mlc-leaf'); app.pump(3);
const grp = app.document.getElementById('mlc-machine-group');
const vendorGroups = Array.from(($('#mlc-machine') || { querySelectorAll: () => [] }).querySelectorAll('optgroup')).map(g => g.getAttribute('label') || '');
ok(!!$('#mlc-machine') && !!grp && vendorGroups.some(l => /Varian/.test(l)) && vendorGroups.some(l => /Elekta/.test(l)), 'machine picker is grouped by vendor', vendorGroups.join(' | '));
ok(/not affiliated/.test(app.text('#mlc-machine-notice')), 'the independence notice is shown with the picker');
const tb = BL.machines.get('truebeam').mlc;
app.input('#mlc-machine', 'truebeam'); app.click('#mlc-machine-load'); app.pump(3);
const g = BL.mlc.ui.state.geo;
ok(g.tIntra === tb.transmission && g.R === tb.endRadius && g.leafW === tb.widthAtIso, 'loading a machine sets transmission, end radius and leaf width from its record');
ok(/Loaded/.test(app.text('#mlc-machine-note')), 'the loaded values are listed');
// an opening made for other leaves is not the trainee's own, and a value the page cannot use is listed with the one it uses
app.input('#mlc-machine', 'generic'); app.click('#mlc-machine-load'); app.pump(3); app.fire('#mlc-bev', 'keydown', { key: 'ArrowLeft', code: 'ArrowLeft' });
{ const mine = !!BL.mlc.ui.state.bev; app.input('#mlc-machine', 'halcyon'); app.click('#mlc-machine-load'); app.pump(3); ok(mine && BL.mlc.ui.state.geo.leafW === 1 && BL.mlc.ui.state.bev === null && !/Your opening/.test(app.text('#mlc-bev-state')), 'another leaf width brings the example opening back and calls it so', app.text('#mlc-bev-state').slice(0, 60)); }
ok(/transmission 0\.01% \(this page takes 0\.3.* 0\.30% is used\)/.test(app.text('#mlc-machine-note')), 'a published value outside the range of the page is listed with the value used', app.text('#mlc-machine-note').slice(0, 330));
app.input('#mlc-machine', 'unity'); app.click('#mlc-machine-load'); app.pump(3);
ok(/Not published/.test(app.text('#mlc-machine-note')), 'a field that is not published is named, not invented');
app.input('#mlc-machine', 'generic'); app.click('#mlc-machine-load'); app.pump(3);
ok(BL.mlc.ui.state.geo.R === 8 && BL.mlc.ui.state.geo.tIntra === 1.2, 'the generic choice restores the page defaults');

// ---- tutorials ----
{
  const t1 = tut('upgmlcgamma'), t2 = tut('upgmlcfluence');
  ok(!!t1 && !!t2, 'both own-data tutorials are registered');
  if (t1 && t2) {
    const asks = t => t.steps.filter(s => s.ask && s.ask.ans !== undefined).map(s => s.ask);
    const want1 = [100 * c32.pass, 100 * c11.pass, c32.maxDiff], want2 = [100 * a2.pass, 100 * a3.pass];
    asks(t1).forEach((q, i) => ok(Math.abs(q.ans - want1[i]) <= q.tol && q.tol > 0, 'tutorial 1, question ' + (i + 1) + ': answer ' + q.ans + ' reproduced (' + f(want1[i], 3) + ')'));
    asks(t2).forEach((q, i) => ok(Math.abs(q.ans - want2[i]) <= q.tol && q.tol > 0, 'tutorial 2, question ' + (i + 1) + ': answer ' + q.ans + ' reproduced (' + f(want2[i], 3) + ')'));
    ok(asks(t1).length === 3 && asks(t2).length === 2, 'the numeric questions are all checked');
    ok(t1.steps.some(s => s.ask && s.ask.model) && t2.steps.some(s => s.ask && s.ask.model), 'each tutorial has an open question with a model answer');
    for (const t of [t1, t2]) for (const st of t.steps) if (st.go) { app.visit(st.go[0]); ok(app.errors.length === 0, t.id + ': route ' + st.go[0] + ' opens'); }
  }
}

// --- the pages with the trainee's own data on the workbench: the sample is one press away, and a control keeps what was loaded ---
{
  const $ = q => app.document.querySelector(q), txt = q => ($(q) ? $(q).textContent.replace(/\s+/g, ' ').trim() : '');
  app.visit('home'); app.visit('mlc-owngamma'); if ($('#mlc-own-clear')) app.click('#mlc-own-clear');
  ok(/Load two dose planes/.test(txt('#mlc-own-emptynote')) && !!$('#mlc-own-img-gamma') && /no data yet/.test(txt('#mlc-own-img-gamma-state')), 'own planes: without data the stage says what to load');
  app.click('#mlc-own-sample'); app.pump(3);
  ok(/3 % \/ 2 mm/.test(txt('#mlc-own-chip')) && /Gamma pass rate/.test(txt('#mlc-tiles')) && !$('#mlc-own-emptynote'), 'own planes: "Use both samples" fills the page', txt('#mlc-own-chip'));
  app.visit('mlc-ownfluence'); app.click('#mlc-fl-sample'); app.pump(3); ok(/Gamma pass rate/.test(txt('#mlc-tiles')), 'own fluence: "Use the sample" fills the page');
  app.click('#mlc-own-clear'); app.pump(2); ok(!!$('#mlc-fl-emptynote'), 'Clear my data empties it again'); app.visit('home');
  // the row box names the row that is drawn
  app.visit('mlc-owngamma'); app.click('#mlc-own-sample'); app.pump(3); { const d = BL.mlc.ui.tab.last.ref; ok($('#mlc-own-row').value === String(Math.floor(d.ny / 2) + 1), 'own planes: the row box opens at the middle row, which is the one drawn', $('#mlc-own-row').value + ' of ' + d.ny); }
  // the tick in the load window keeps the data, for every plane loaded, and the switch says so after a reload
  const kept = () => BL.importer.kept().map(k => k.key).sort().join(), loadA = () => { app.click('#mlc-own-load-a'); app.click('#imp-sample'); app.pump(3); };
  ok(kept() === '' && !$('#mlc-own-keep').checked, 'own planes: the samples are not kept unless asked'); loadA(); { const e = $('#imp-keep'); e.checked = true; app.fire(e, 'change'); } app.click('#imp-use'); app.pump(3);
  ok(kept() === 'mlc-own-plane-a,mlc-own-plane-b' && $('#mlc-own-keep').checked, 'own planes: "Keep this data" in the load window keeps it and turns the switch on', kept());
  app.visit('home'); const again = boot({ mods: 'all', quiet: true }), B2 = again.BL; B2.store.set('owndata', BL.store.get('owndata', {})); again.visit('mlc-owngamma'); again.pump(3);
  ok(again.document.getElementById('mlc-own-keep').checked, 'own planes: after a reload the switch is on while a copy is kept'); again.click('#mlc-own-load-a'); again.click('#imp-sample'); again.pump(3); again.click('#imp-use'); again.pump(3); ok(B2.importer.kept().length === 2, 'and loading a plane again does not delete the kept copy', String(B2.importer.kept().length));
  app.visit('mlc-owngamma'); app.click('#mlc-own-clear'); app.pump(2); app.visit('home');
}
console.log(bad ? bad + ' FAILED' : 'all checks passed');
process.exit(bad ? 1 : 0);
