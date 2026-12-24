// Tests of the planning system (src/mods/tps.js) against the real dose engines (src/mods/tps_calc.js).
//   node tools/t_tps.mjs            everything
//   node tools/t_tps.mjs --fast     skip the Monte Carlo scenarios and the commissioning run
import { boot } from './dom.mjs';
import { readFileSync } from 'node:fs';
const fast = process.argv.includes('--fast');
const app = boot({ mods: ['mods/a_beams.js', 'mods/tps_calc.js', 'mods/tps.js'], quiet: true });
let fails = 0, checks = 0;
const ok = (c, msg) => { checks++; if (!c) { fails++; console.log('FAIL  ' + msg); } else console.log('ok    ' + msg); };
const near = (a, b, tol, msg) => ok(Math.abs(a - b) <= tol, msg + ' (' + (+a).toPrecision(5) + ' vs ' + (+b).toPrecision(5) + ', tol ' + tol + ')');
const mine = app.errors.filter(e => /tps/.test(e.file));
if (mine.length) { console.log(mine); process.exit(1); }
const BL = app.BL, T = BL.tps;
ok(!!BL.tpscalc && !T.isStandIn(), 'the real dose engine file is loaded (no stand-in)');

// ---- phantom masks have the right areas (1 mm cells) ----
const area = (G, id) => G.structs.find(s => s.id === id).area;
{
  const tank = T.build('tank', { h: 0.1 }), thorax = T.build('thorax', { h: 0.1 }), pelvis = T.build('pelvis', { h: 0.1 }), slab = T.build('slab', { h: 0.1 }), head = T.build('head', { h: 0.1 });
  near(area(tank, 'water'), 34 * 24, 3, 'tank: body area 34 x 24 cm');
  near(area(tank, 'target'), Math.PI * 2 * 2, 0.4, 'tank: target disc of 2 cm radius');
  near(area(slab, 'lung'), 10 * 8, 1, 'slab: lung insert 10 x 8 cm');
  near(area(slab, 'bone'), 10 * 3, 0.6, 'slab: bone insert 10 x 3 cm');
  near(area(thorax, 'gtv'), Math.PI * 1.5 * 1.5, 0.3, 'thorax: tumour disc of 1.5 cm radius');
  ok(area(thorax, 'lungr') > 100 && area(thorax, 'lungl') > 90, 'thorax: both lungs have area (' + area(thorax, 'lungr').toFixed(1) + ', ' + area(thorax, 'lungl').toFixed(1) + ' cm2)');
  { const a = thorax.structs.find(q => q.id === 'lungr').mask, b = thorax.structs.find(q => q.id === 'gtv').mask; let both = 0; for (let i = 0; i < a.length; i++) if (a[i] && b[i]) both++; ok(both === 0 && area(thorax, 'lungr') > 90, 'thorax: the right lung mask does not contain the tumour (' + area(thorax, 'lungr').toFixed(1) + ' cm2)'); }
  near(area(pelvis, 'prostate'), Math.PI * 2.2 * 1.9, 0.4, 'pelvis: prostate ellipse');
  ok(pelvis.structs.every(s => s.id !== 'hip'), 'pelvis without the option has no prosthesis');
  const hip = T.build('pelvis', { h: 0.1, opts: { hip: true } });
  near(area(hip, 'hip'), Math.PI * 2.3 * 2.3, 0.4, 'pelvis with the option: metal head of 2.3 cm radius');
  const mxr = a => { let m = 0; for (const v of a) if (v > m) m = v; return m; };
  ok(mxr(hip.rho) > 2.5 && mxr(pelvis.rho) < 2.0, 'the metal prosthesis is the densest object (CT numbers saturate)');
  near(area(head, 'target'), Math.PI * 1.2 * 1.2, 0.3, 'head: target disc of 1.2 cm radius');
  // density from the CT curve: water 1, lung about 0.26
  near(T.redOf(0, T.curve()), 1, 1e-9, 'CT curve: 0 HU is water');
  near(T.redOf(-740, T.curve()), 0.26, 0.02, 'CT curve: lung density near 0.26');
  const lungCell = slab.structs.find(s => s.id === 'lung');
  near(lungCell.red, 0.26, 0.02, 'slab lung insert has the lung density');
  // editing a density and moving a structure
  const mv = T.build('thorax', { h: 0.1, edits: { gtv: { dx: 2, dy: 0, s: 2 } }, red: { gtv: 0.5 } });
  near(area(mv, 'gtv'), Math.PI * 3 * 3, 0.8, 'thorax: tumour resized by a factor of 2 has 4 times the area');
  near(mv.structs.find(s => s.id === 'gtv').red, 0.5, 1e-6, 'a density override is applied to the structure');
  // a saved calibration is used
  BL.store.set('ctcal', { points: [[-1000, 0], [0, 1], [1000, 2]] });
  near(T.build('tank', { h: 0.5 }).rho[0], 0, 0.01, 'the saved CT calibration (BL.store ctcal) is used when present');
  BL.store.set('ctcal', null);
}

// ---- probe, profile, histogram, isolines, comparison on synthetic doses ----
{
  const G = T.build('tank', { h: 0.25 }), N = G.nx * G.ny, d = new Float32Array(N);
  for (let iy = 0; iy < G.ny; iy++) for (let ix = 0; ix < G.nx; ix++) d[iy * G.nx + ix] = 10 * (ix + 0.5) * G.h + 100 * (iy + 0.5) * G.h;   // a plane
  const x = 12.37, y = 9.81, want = 10 * x + 100 * y;
  near(T.sample(d, G, x, y), want, 1e-3, 'sample: bilinear reading of a plane dose is exact');
  const p = T.probe(G, d, 22.125, 14.125);
  near(p.dose, 10 * 22.125 + 100 * 14.125, 1e-3, 'probe: dose of the cell under the pointer');
  ok(p.mat === 'water' && Math.abs(p.red - 1) < 1e-6 && p.struct === 'Target (drawn in water)', 'probe: density, material and structure under the pointer');
  ok(T.probe(G, d, -1, 5) === null, 'probe: outside the phantom is null');
  const pf = T.profile(d, G, [10, 10], [20, 10], 0.1);
  near(pf[0][1], 10 * 10 + 1000, 1e-3, 'profile: first point');
  near(pf[pf.length - 1][1], 10 * 20 + 1000, 1e-3, 'profile: last point');
  near(pf[pf.length - 1][0], 10, 1e-9, 'profile: length of the line');
  const mid = pf[Math.floor(pf.length / 2)]; near(mid[1], 10 * (10 + mid[0]) + 1000, 1e-3, 'profile: an interior point lies on the plane');
  // histogram of a uniform dose is a step
  const u = new Float32Array(N).fill(100), tgt = G.structs.find(s => s.id === 'target').mask, hh = T.dvh(u, tgt, { max: 120, bins: 120 });
  ok(hh.every(q => (q[0] <= 100 ? q[1] === 100 : q[1] === 0)), 'DVH of a uniform dose is a step from 100% to 0% at 100 cGy');
  const st2 = T.stats(u, tgt); near(st2.mean, 100, 1e-6, 'stats: mean of a uniform dose'); near(st2.d(95), 100, 1e-6, 'stats: D95 of a uniform dose');
  near(T.stats(d, tgt).v(T.stats(d, tgt).mean), 50, 8, 'stats: half the area receives at least the mean of a plane dose');
  // isolines of a plane: every segment point lies on the level
  const segs = T.isolines(d, G, 1500); let worst = 0;
  for (let i = 0; i < segs.length; i += 2) worst = Math.max(worst, Math.abs(10 * segs[i] + 100 * segs[i + 1] - 1500));
  ok(segs.length > 40 && worst < 0.5, 'isolines: points of the 1500 level lie on it (worst error ' + worst.toFixed(3) + ')');
  // identical runs compare as zero difference, gamma 100%
  const A = { dose: d, grid: G, k: 1 }, c = T.compare(A, { dose: Float32Array.from(d), grid: G, k: 1 }, { dd: 3, dta: 3 });
  ok(c.maxDiff === 0 && c.meanDiff === 0, 'compare: identical results have zero difference');
  near(c.gamma.pass, 1, 1e-9, 'compare: gamma pass rate of identical results is 100% (engine gamma, fraction ' + c.gamma.pass + ')');
  const e = T.engine().gamma(d, d, G, { dd: 3, dta: 3 }); near(e.pass, 100, 1e-9, 'engine gamma reports percent (100 for identical)');
  const g2 = T.compare(A, { dose: d.map(v => v * 1.05), grid: G, k: 1 }, { dd: 3, dta: 3, cut: 10 });
  ok(g2.gamma.pass < 1 && g2.gamma.pass > 0.3, 'compare: a 5% scaling fails some points at 3%/3 mm (pass ' + g2.gamma.pass.toFixed(3) + ')');
  near(g2.meanDiff, 0.05 * T.stats(d, G.body).mean, 0.05 * T.stats(d, G.body).mean * 0.2 + 0.5, 'compare: mean difference of a 5% scaling');
  // the page's own gamma agrees with the engine on identical doses and a small shift
  const own = T.gamma(d, d, G, { dd: 3, dta: 3, cut: 10 }); near(own.pass, 1, 1e-9, 'own gamma: identical doses pass everywhere');
  // resample on another grid
  const G2 = T.build('tank', { h: 0.5 }), r = T.resample(d, G, G2);
  near(r[10 * G2.nx + 20], 10 * (20.5 * 0.5) + 100 * (10.5 * 0.5), 1e-2, 'resample: a plane survives a change of grid');
  // edges of a flat-topped profile
  const prof = []; for (let x = 0; x <= 20; x += 0.1) prof.push([x, 100 / (1 + Math.exp(-(x - 5) / 0.5)) * (1 / (1 + Math.exp((x - 15) / 0.5)))]);
  const ed = T.edges(prof); near(ed.width, 10, 0.1, 'edges: width at 50% of a symmetric profile'); near(ed.penL, ed.penR, 0.05, 'edges: equal penumbra on both sides');
}

// ---- calculations with the real engine ----
const s0 = T.state();
{
  const r = T.calcNow();
  ok(r.done && !r.error && r.dose.length === r.grid.nx * r.grid.ny, 'default plan calculates (' + r.label + ', ' + r.ms.toFixed(0) + ' ms)');
  let mx = 0; for (const v of r.dose) { if (!isFinite(v)) { mx = NaN; break; } if (v > mx) mx = v; }
  ok(mx > 50 && mx < 1000, 'dose maximum for 100 MU is plausible: ' + mx.toFixed(1) + ' cGy');
  ok(T.status() === 'current', 'status is "current" right after a calculation');
  T.state().beams[0].mu = 120; T.touch();
  ok(T.status() === 'stale', 'changing a beam makes the result stale');
  T.state().beams[0].mu = 100; T.touch();
  ok(T.status() === 'current', 'undoing the change makes it current again');
  T.setOver('srcSize', 3); ok(T.status() === 'stale' && T.changes().length === 1, 'changing a physics setting makes the result stale and is listed as a change');
  T.setOver('srcSize', T.commissioned(T.state().beams[0].beam).srcSize); ok(T.changes().length === 0 && T.status() === 'current', 'typing the commissioned value back clears the change');
  // normalisation to a point: the dose there equals the prescription
  const st = T.state(); st.rx.mode = 'point'; st.rx.dose = 200; st.rx.pt = st.beams[0].iso.slice();
  const k = T.normK(r); near(T.sample(r.dose, r.grid, st.rx.pt[0], st.rx.pt[1]) * k, 200, 0.5, 'normalisation to a point gives the prescription there');
  st.rx.mode = 'min'; st.rx.struct = 'gtv'; const k2 = T.normK(r); near(T.stats(r.dose, r.grid.structs.find(s => s.id === 'gtv').mask).min * k2, 200, 0.5, 'normalisation to the minimum of a structure');
  st.rx.mode = 'mean'; const k3 = T.normK(r); near(T.stats(r.dose, r.grid.structs.find(s => s.id === 'gtv').mask).mean * k3, 200, 0.5, 'normalisation to the mean of a structure');
  // compare two calculations of the same plan
  const r2 = T.calcNow(), cA = T.compare({ dose: r.dose, grid: r.grid, k: 1 }, { dose: r2.dose, grid: r2.grid, k: 1 }, { dd: 3, dta: 3 });
  ok(cA.maxDiff === 0 && cA.gamma.pass === 1, 'compare: two calculations of the same plan differ by exactly zero, gamma 100%');
  // a real difference: pencil beam against superposition in lung
  st.algo = 'pbc'; T.touch(); const rp = T.calcNow(); st.algo = 'ccc'; T.touch(); const rc = T.calcNow();
  const cc = T.compare({ dose: rp.dose, grid: rp.grid, k: 1 }, { dose: rc.dose, grid: rc.grid, k: 1 }, { dd: 3, dta: 3 });
  ok(Math.abs(cc.maxDiff) > 0 && cc.gamma.pass < 1, 'pencil beam and superposition differ in lung: max difference ' + cc.maxDiff.toFixed(2) + ' cGy, gamma ' + (100 * cc.gamma.pass).toFixed(1) + '%');
  ok(T.results().length >= 4, 'results are kept for comparison (' + T.results().length + ')');
  ok(/Planning system|Beams:|Teaching model/.test(T.summary()) && T.summary().indexOf('Teaching model. Not for clinical use.') > 0, 'plan summary text carries the teaching-model mark');
  T.setOver('srcSize', 3); ok(/srcSize|source size/i.test(T.summary()), 'plan summary lists a setting that differs from the commissioned model'); T.setOver('srcSize', T.commissioned(st.beams[0].beam).srcSize);
}

// ---- every preset loads, opens as a route and calculates ----
const ids = BL.PRESETS.tps.map(p => p.id);
ok(ids.length === 10 && ['lung', 'hip', 'grid', 'contamination', 'ctcal', 'medium', 'sourcesize', 'wedge', 'opposed', 'mcnoise'].every(i => ids.indexOf(i) >= 0), 'ten scenarios are registered as presets');
for (const id of ids) {
  const t0 = Date.now();
  app.visit('tps-' + id);
  ok(!!app.document.getElementById('tps-task') && T.state().preset === id, 'scenario "' + id + '" opens from its route with its task');
  const p = T.presets.find(q => q.id === id);
  ok(p.task.length === 2 && p.task.every(s => s.length > 40), '  ' + id + ': two-line task');
  if (id === 'mcnoise' || id === 'medium' || fast && T.state().algo === 'mc') {
    if (fast) continue;
    T.setOver('mcHist', 60000); T.setOver('mcUnc', 6);
  }
  const r = T.calcNow();
  let mx = 0, bad = 0; for (const v of r.dose) { if (!isFinite(v)) bad++; else if (v > mx) mx = v; }
  ok(r.done && !r.error && bad === 0 && mx > 10, '  ' + id + ': ' + r.label + ' calculates, max ' + mx.toFixed(0) + ' cGy, ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s' + (r.algo === 'mc' ? ', ' + r.histories + ' histories, noise ' + (100 * (r.unc && r.unc.length ? r.unc.reduce((a, b, i) => (r.dose[i] > mx / 2 ? a + b : a), 0) / r.unc.reduce((a, b, i) => (r.dose[i] > mx / 2 ? a + 1 : a), 0) : r.unc)).toFixed(1) + '%' : ''));
  app.pump(3);
}


// ---- the lung scenario: tumour fully inside lung, and the three algorithms ----
{
  app.visit('tps-lung');
  const st = T.state(), G = T.build('thorax', { h: 0.1, edits: st.edits }), g = T.build('thorax', { h: 0.1 });
  const gtv = G.structs.find(s => s.id === 'gtv');
  let minLung = 1e9, bad = 0;      // distance from the tumour edge to the first cell that is not lung, in every direction
  const cx = st.beams[0].iso[0], cy = st.beams[0].iso[1];
  for (let a = 0; a < 360; a += 5) {
    const ux = Math.cos(a * Math.PI / 180), uy = Math.sin(a * Math.PI / 180);
    let t = 0; while (t < 12) { const x = cx + ux * t, y = cy + uy * t, i = Math.floor(y / G.h) * G.nx + Math.floor(x / G.h); if (!gtv.mask[i]) break; t += 0.05; }
    const t0 = t; while (t < 15) { const x = cx + ux * t, y = cy + uy * t, i = Math.floor(y / G.h) * G.nx + Math.floor(x / G.h); if (G.rho[i] >= 0.4) break; t += 0.05; }
    minLung = Math.min(minLung, t - t0);
  }
  ok(minLung >= 2.5, 'lung scenario: at least 2.5 cm of lung (density below 0.4) all round the tumour edge (minimum ' + minLung.toFixed(2) + ' cm)');
  for (const b of st.beams) {
    const a = T.beamGeom ? null : null; const ang = b.gantry * Math.PI / 180, ux = -Math.sin(ang), uy = Math.cos(ang);
    for (const sgn of [1, -1]) { let t = 0; while (t < 20) { const x = cx + sgn * ux * t, y = cy + sgn * uy * t, i = Math.floor(y / G.h) * G.nx + Math.floor(x / G.h); if (!gtv.mask[i]) break; t += 0.05; } const t0 = t; while (t < 25) { const x = cx + sgn * ux * t, y = cy + sgn * uy * t, i = Math.floor(y / G.h) * G.nx + Math.floor(x / G.h); if (G.rho[i] >= 0.4) break; t += 0.05; } if (t - t0 < 2) bad++; ok(t - t0 >= 2, '  beam at gantry ' + b.gantry + ': ' + (t - t0).toFixed(1) + ' cm of lung ' + (sgn > 0 ? 'beyond' : 'before') + ' the tumour on the axis'); }
  }
  const out = {};
  for (const algo of ['pbc', 'ccc', 'mc']) {
    st.algo = algo; T.touch();
    if (algo === 'mc') { T.setOver('mcHist', 400000); T.setOver('mcUnc', 2); }
    const r = T.calcNow(), G2 = r.grid, tm = G2.structs.find(s => s.id === 'gtv').mask, ts = T.stats(r.dose, tm);
    const pf = T.profile(r.dose, G2, st.prof.slice(0, 2), st.prof.slice(2)), e = T.edges(pf);
    out[algo] = { r, min: ts.min, mean: ts.mean, pen: (e.penL + e.penR) / 2 * 10, histories: r.histories };
    console.log('   lung ' + algo + ': tumour min ' + ts.min.toFixed(1) + ', mean ' + ts.mean.toFixed(1) + ', max ' + ts.max.toFixed(1) + ' cGy; penumbra in lung ' + ((e.penL + e.penR) / 2 * 10).toFixed(1) + ' mm' + (algo === 'mc' ? '; ' + r.histories + ' histories' : ''));
  }
  ok(out.pbc.min > out.ccc.min && out.pbc.min > out.mc.min, 'pencil beam overestimates the minimum dose to the tumour edge against superposition and Monte Carlo');
  ok(out.pbc.pen < out.ccc.pen && out.pbc.pen < out.mc.pen, 'pencil beam gives a narrower penumbra in lung than superposition and Monte Carlo');
  T.setOver('mcHist', T.commissioned(st.beams[0].beam).mcHist); T.setOver('mcUnc', T.commissioned(st.beams[0].beam).mcUnc);
}

// ---- the page itself ----
{
  app.visit('tps');
  const $ = s => app.document.querySelector(s);
  ok(!!$('#tps-mark') && /Not for clinical use/.test(app.text('#tps-mark')), 'the permanent teaching-model mark is on the page');
  app.visit('tps-lung');
  ok(!!$('#tps-calc') && !!$('#tps-stage'), 'stage and calculate button exist');
  app.click('#tps-calc'); ok(T.status() === 'calculating' || T.status() === 'current', 'pressing Calculate starts a calculation (' + T.status() + ')');
  await app.until(() => T.status() === 'current', 20000);
  ok(T.status() === 'current', 'the page shows the result as current');
  ok(/Up to date/.test(app.text('#tps-status')), 'status text reads "Up to date"');
  // beams
  const n0 = T.state().beams.length; app.click('#tps-beam-add'); ok(T.state().beams.length === n0 + 1, 'Add beam adds a beam');
  app.input('#tps-b-gantry', '123'); ok(T.state().beams[T.state().sel].gantry === 123, 'typing a gantry angle sets it');
  ok(T.status() === 'stale', 'adding and editing a beam makes the result stale');
  app.click('#tps-beam-rm-' + (T.state().beams.length - 1)); ok(T.state().beams.length === n0, 'Remove beam removes it');
  // dragging the gantry handle on the picture
  const cv = $('#tps-stage'), st = T.state(), b = st.beams[0];
  app.input('#tps-b-gantry', '0');
  const px = x => T.stage().toScreen(x, 0)[0], py = y => T.stage().toScreen(0, y)[1];      // where the slice stands in its canvas (the colour bar may lie under it)
  const ev = (type, x, y) => { const e = new app.window.Event(type); e.clientX = px(x); e.clientY = py(y); e.pointerId = 1; cv.dispatchEvent(e); };
  ev('pointerdown', b.iso[0], b.iso[1] - 9); ev('pointermove', b.iso[0] + 9, b.iso[1]); ev('pointerup', 0, 0);
  near(b.gantry, 90, 1.5, 'dragging the gantry handle to the right of the isocentre gives gantry 90');
  // administrator panel
  app.click('#tps-tab-admin'); ok(!!$('#tps-admin') && /unlocked/i.test(app.text('#tps-admin')), 'the physics settings panel is shown as an unlocked administrator area');
  const sets = T.engine().SETTINGS; ok(sets.every(s => !!$('#tps-s-' + s.key)), 'every setting of the engine list has a control (' + sets.length + ')');
  for (const s of sets) if (s.help) app.click('#tps-s-' + s.key + '-help');   // the help is a popover: open each one
  ok(sets.every(s => !s.help || app.text('#tps-row-' + s.key).indexOf(s.help.slice(0, 30)) >= 0), 'every setting shows its help text (in its popover)');
  ok(!$('#tps-modelbanner'), 'no banner while the model is as commissioned');
  app.input('#tps-s-srcSize', '4'); ok(!!$('#tps-modelbanner') && T.changes().length === 1, 'changing a setting shows the banner');
  ok(/Commissioned: /.test(app.text('#tps-com-srcSize')), 'the commissioned value is shown beside the setting');
  app.click('#tps-r-srcSize'); ok(!$('#tps-modelbanner') && T.changes().length === 0, 'reset per setting clears the banner');
  app.input('#tps-s-srcSize', '4'); app.input('#tps-s-jawT', '3'); ok(T.changes().length === 2, 'two settings changed');
  app.click('#tps-reset-all'); ok(T.changes().length === 0 && !$('#tps-modelbanner'), 'reset all restores the commissioned model');
  app.input('#tps-ct-red-1', '0.5'); ok(!!$('#tps-modelbanner'), 'an edited CT calibration curve also shows the banner'); app.click('#tps-ct-reset'); ok(!$('#tps-modelbanner'), 'resetting the CT curve clears it');
  // patient tab: edit the tumour
  app.click('#tps-tab-patient');
  app.input('#tps-sz-gtv', '2'); ok(Math.abs(T.state().edits.gtv.s - 2) < 1e-9, 'the tumour can be resized in the patient tab');
  app.input('#tps-red-gtv', '0.3'); ok(T.state().red.gtv === 0.3, 'the tumour density can be changed'); app.click('#tps-reset-gtv'); ok(!T.state().red.gtv && !T.state().edits.gtv, 'reset restores the tumour');
  // compare tab
  app.click('#tps-tab-compare'); ok(T.results().length >= 2 ? !!$('#tps-cmp-a') : !!$('#tps-cmp-none'), 'compare tab opens');
  app.click('#tps-tab-plan'); app.click('#tps-calc'); await app.until(() => T.status() === 'current', 20000);
  app.input('#tps-algo', 'pbc'); app.click('#tps-calc'); await app.until(() => T.status() === 'current', 20000);
  app.click('#tps-tab-compare');
  ok(!!$('#tps-cmp-gamma') && /\d/.test(app.text('#tps-cmp-gamma')), 'compare tab reports a gamma pass rate: ' + app.text('#tps-cmp-gamma') + '%');
  app.input('#tps-cmp-dd', '1'); ok(T.state().cmp.dd === 1, 'gamma criteria are editable');
  app.click('#tps-tab-summary'); ok(/Beams:/.test($('#tps-summary').value), 'summary tab shows the plan text');
  if (!fast) {
    app.click('#tps-tab-comm'); app.click('#tps-cm-run');
    await app.until(() => !!$('#tps-cm-table'), 120000);
    ok(!!$('#tps-cm-table') && /tests pass/.test(app.text('#tps-cm-summary')), 'commissioning check runs: ' + app.text('#tps-cm-summary'));
    app.click('#tps-tab-admin'); app.input('#tps-s-srcSize', '5'); app.click('#tps-tab-comm'); app.click('#tps-cm-run');
    await app.until(() => !!$('#tps-cm-base-summary'), 120000);
    ok(!!$('#tps-cm-base-summary'), 'with a changed setting the check also shows the commissioned model: ' + app.text('#tps-cm-summary') + ' / ' + app.text('#tps-cm-base-summary'));
    app.click('#tps-tab-admin'); app.click('#tps-reset-all');
  }
  app.visit('home');
}

// ---- the frame of the page: panes, one run line, one sentence, keys, names ----
{
  const file = f => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8'), src = file('mods/tps.js'), src3 = file('mods/tps_3d.js');
  // no key listener of its own, and no colour or size of its own beside the drawing's named ones
  ok(!/document\.addEventListener/.test(src) && !/addEventListener\(\s*['"]key/.test(src + src3), 'the planning system has no key listener on the document');
  ok(!/calmL2|aria-live|role: 'status'|role: 'alert'/.test(src), 'it makes no live region of its own: the workbench says what there is to say');
  const page = src.slice(src.indexOf('// ======================= the page')), hex = src.match(/#[0-9a-f]{6}\b/gi) || [], named = /const SC = \{([^}]*)\}/.exec(src)[1].match(/#[0-9a-f]{6}\b/gi);
  ok(hex.length === named.length && hex.every((c, i) => c === named[i]), 'the only colours written out are the named ones of the structures (' + named.length + '); the page takes its own from the stage');
  ok(!/rgba?\(/.test(page) && !/font-size:\s*[\d.]+px/.test(src + src3) && !/style:\s*'/.test(page), 'no rgba, no bare pixel text size and no inline style on the page');
  // item R: the words of the status line on its own ground, at least 4.5:1, in the light and the dark theme (the stage keeps its tokens in both)
  const css = file('styles/00-tokens.css').replace(/\/\*[\s\S]*?\*\//g, ''), chipCss = file('styles/35-stage.css'), lum = c => { const v = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255).map(x => (x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4))); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const values = n => Array.from(css.matchAll(new RegExp('--' + n + ':\\s*(#[0-9a-f]{6})\\b', 'gi')), m => m[1]);
  const grounds = values('screen-2');
  for (const n of ['screen-good', 'screen-ink', 'screen-bad', 'screen-dim']) { const all = values(n); let low = 99; for (const a of all) for (const g of grounds) low = Math.min(low, ratio(a, g)); ok(all.length > 0 && grounds.length > 0 && low >= 4.5, 'status words in --' + n + ' on --screen-2: at least 4.5:1 (' + low.toFixed(2) + ')'); }
  for (const k of ['good', 'warn', 'bad']) { const m = new RegExp('\\.screen \\.chip\\.' + k + ' \\{ color: var\\(--([a-z-]+)\\)').exec(chipCss); ok(m && /^screen-(good|ink|bad)$/.test(m[1]), 'a ' + k + ' chip on the stage takes a stage colour (' + (m && m[1]) + ')'); }

  BL.store.set('tps', null);
  app.visit('tps-lung'); const $ = s => app.document.querySelector(s), $$ = s => app.document.querySelectorAll(s), said = [], ann = BL.ui.announce;
  BL.ui.announce = (x, o) => { said.push(String(x)); return ann(x, o); };
  ok(!$('#tps-status') && /^No dose yet\. Press (Calculate|Run)\.$/.test($('#tps-info').textContent), 'before a run the status line says what to do, and no chip repeats the lamp: ' + $('#tps-info').textContent);
  ok(['slice', '3d', 'dvh', 'prof'].every(k => !!$('#tpsw-pane-' + k)) && !!$('#tpsw-pane-slice #tps-stage') && !!$('#tpsw-pane-dvh canvas') && !!$('#tpsw-pane-prof canvas') && !!$('#tpsw-pane-3d #tps-3d, #tpsw-pane-3d'), 'the views stand in four panes: slice, 3D dose, histogram, profile');
  ok(['single', 'two', 'four'].every(k => !!$('#tpsw-pane-layout-' + k)), 'the panes can be laid out one, two or four at a time');
  ok(!$('#tps-panel') && !$('#tpsw-tiles .tps-prof'), 'no second copy of a view below');
  // the run: the press marks the run and holds the button; the dose comes later; one sentence at the start and one at the end
  await new Promise(z => setTimeout(z, 500));                 // what the runs above still had to say
  T.results().length = 0; const n0 = T.results().length; said.length = 0;
  app.click('#tps-calc');
  ok(T.status() === 'calculating' && T.results().length === n0 && $('#tps-calc').getAttribute('aria-disabled') === 'true' && !$('#tps-calc').disabled, 'the press shows the run before the dose is calculated, and the button is held, not disabled');
  app.click('#tps-calc'); await app.until(() => T.status() === 'current', 20000); await new Promise(z => setTimeout(z, 400));
  ok(T.results().length === n0 + 1, 'a second press during the run starts nothing');
  ok(said.length === 2 && /^Calculation started/.test(said[0]) && /^Maximum dose .* D95 .*mm grid/.test(said[1]), 'a run says two sentences, one at each end: ' + said.join(' | '));
  ok($('#tps-calc').getAttribute('aria-disabled') !== 'true', 'and the button is free again');
  ok($$('#tps-legend .tps-lv').length === T.state().levels.length && /normalised ×/.test($('#tps-info').textContent), 'after the run the caption of the slice gives a swatch for each isodose level, and the status line the scale');
  ok(!!$('#tps-status').closest('.screen .wb-statusline.has-chip') && $('#tps-status').className.split(' ')[0] === 'chip' && !$('#tps-info').contains($('#tps-status')), 'the state of the result is the chip of the workbench, so the lamp gives way');
  ok(/^Width at 50% \d+\.\d\d.cm, penumbra \d+\.\d.mm at A, \d+\.\d.mm at B$/.test($('#tps-prof-now').textContent), 'after the run the caption of the profile gives the width and the penumbra: ' + $('#tps-prof-now').textContent);
  // the drawn histogram says what the tile says: 95% of the target area gets the D95 (within one bin of the axis)
  { const c = T.charts().dvh.spec.series[0].pts.map(p => (Array.isArray(p) ? p : [p.x, p.y])), at = c.filter(p => p[1] >= 95).pop()[0], d95 = 100 * parseFloat($('#tps-tile-d95 .ui-tile-num').textContent) / T.state().rx.dose, bin = c[1][0] - c[0][0]; near(at, d95, 1.01 * bin, 'the drawn histogram crosses 95% of the target area at the D95 of the tile (% of the prescription)'); }
  // every number keeps its line below it, before and after a run
  ok(Array.from($$('.wb-strip .ui-tile')).length === 5 && Array.from($$('.wb-strip .ui-tile-sub')).every(e => !e.hidden && e.textContent.trim()), 'each of the five tiles has its sub line');
  { const g = T.beamGeom(T.state().beams[0], T.build(T.state().phantom, { h: 0.1, opts: T.state().opts, edits: T.state().edits, red: T.state().red, curve: T.curve() })); near(+$('#tps-ssd').textContent, g.ssd, 0.06, 'the strip gives the SSD of the selected beam'); near(+$('#tps-depth').textContent, g.depth, 0.06, 'with the depth of the isocentre under it'); near(+$('#tps-rad').textContent, g.rad, 0.06, 'and its radiological depth'); }
  // a dose of an earlier plan carries no verdict
  ok($('#tps-tile-d95').getAttribute('data-state') === 'good', 'the target dose of the plan is judged');
  app.input('#tps-b-mu', '120'); app.pump(3); ok(T.status() === 'stale' && !$('#tps-tile-d95').getAttribute('data-state') && /before the last change/.test($('#tps-tile-calc').textContent) && /Out of date/.test($('#tps-status').textContent), 'after a change the verdict goes and the strip says that its numbers are older');
  T.load('lung'); app.click('#tps-calc'); await app.until(() => T.status() === 'current', 20000);

  // keys: Ctrl Enter is the kit's primary; Alt C and Alt R are gone, and the brackets step the set-ups as on every page
  const key = (o, el) => { const e = new app.window.Event('keydown', { bubbles: true, cancelable: true }); Object.assign(e, o); (el || app.document.body).dispatchEvent(e); app.pump(1); return e; };
  const tab0 = T.state().tab, g0 = T.state().beams[0].gantry; T.setOver('srcSize', 3);
  key({ key: 'c', altKey: true }); key({ key: 'r', altKey: true });
  ok(T.state().tab === tab0 && T.changes().length === 1 && T.state().beams[0].gantry === g0, 'Alt C and Alt R do nothing here'); T.state().over = {}; T.touch();
  key({ key: 'ArrowRight' }, $('#tps-stage')); ok(T.state().beams[0].gantry === g0 + 1, 'the right arrow on the picture turns the beam by 1 degree');
  key({ key: 'ArrowRight', shiftKey: true }, $('#tps-stage')); ok(T.state().beams[0].gantry === g0 + 6, 'with Shift by 5 degrees');
  // zoomed in, the plain arrows are the picture's and Shift with an arrow is the beam's
  { const S = T.stage(), g = T.state().beams[0].gantry; S.zoomAt(3); const x = S.view.x; key({ key: 'ArrowRight' }, $('#tps-stage')); ok(T.state().beams[0].gantry === g && S.view.x < x, 'zoomed in, the right arrow moves the picture'); key({ key: 'ArrowRight', shiftKey: true }, $('#tps-stage')); ok(T.state().beams[0].gantry === g + 5, 'and Shift with it still turns the beam'); S.fit(); }
  key({ key: 'Enter', ctrlKey: true }); ok(T.status() === 'calculating', 'Ctrl Enter runs the calculation'); await app.until(() => T.status() === 'current', 20000);
  const names = BL.ui.keys.list().map(k => k.label).join(' | '); ok(/Compare two calculations/.test(names) && /Reset the physics settings/.test(names) && /Turn the selected beam/.test(names), 'the keys dialog names Compare, Reset and the keys of the picture');
  // Compare is a button of the toolbar; with one result it says what is missing, and a second press goes back to the tab before it
  T.results().splice(0, T.results().length - 1); app.click('#tps-tab-admin'); said.length = 0;
  app.click('#tps-compare'); ok($('#tps-compare').getAttribute('aria-pressed') === 'true' && T.state().tab === 'compare' && /^Compare needs two calculations/.test($('#tps-info').textContent) && said.filter(x => /^Compare needs two/.test(x)).length === 1, 'with one result Compare says once, and in the status line, that it needs two');
  app.click('#tps-compare'); ok($('#tps-compare').getAttribute('aria-pressed') === 'false' && T.state().tab === 'admin', 'the second press goes back to the tab it came from');
  app.click('#tps-tab-summary'); app.input('#tps-algo', 'ccc'); T.calcNow(); T.touch(); app.click('#tps-compare'); app.pump(3);
  ok(!!$('#tps-cmp-map') && /^A: #\d+ .* \| {2}B: #\d+ .*monitor units as entered$/.test($('#tps-info').textContent) && /result #\d+, not the comparison/.test($('#tps-tile-calc').textContent), 'while two are compared the status line names both, and the strip says whose numbers it holds: ' + $('#tps-info').textContent);
  app.click('#tps-compare'); ok(T.state().tab === 'summary', 'and back to one result');
  // a Monte Carlo stopped before its first history leaves no result behind
  app.input('#tps-algo', 'mc'); { const k = T.results().length; app.click('#tps-calc'); await app.until(() => T.status() === 'running', 5000); if (!(T.current().histories > 0)) { said.length = 0; app.click('#tps-stop'); ok(T.results().length === k && T.status() === 'none' && said.some(x => /no dose to show/.test(x)), 'stopped before the first history: nothing is kept and the page says so'); } else { app.click('#tps-stop'); ok(T.results().length === k + 1, 'a stopped Monte Carlo keeps its result'); } ok($('#tps-stop').hidden && !$('#tps-calc').getAttribute('aria-disabled'), 'Stop goes away and Calculate is free again'); }
  // tabs: each is a tab with the panel it controls
  for (const k of ['compare', 'admin', 'comm', 'summary']) { app.click('#tps-tab-' + k); app.pump(2); const b = $('#tps-tab-' + k), p = b.getAttribute('aria-controls') && $('#' + b.getAttribute('aria-controls')); ok(b.getAttribute('role') === 'tab' && b.getAttribute('aria-selected') === 'true' && p && p.getAttribute('role') === 'tabpanel' && p.getAttribute('aria-labelledby') === b.id && p.textContent.trim(), 'tab ' + k + ' controls its panel'); }
  app.click('#tps-tab-compare');
  ok(Array.from($$('#view table')).every(x => x.querySelector('caption') && x.querySelector('caption').textContent.trim() && Array.from(x.querySelectorAll('thead th')).every(z => z.getAttribute('scope') === 'col')), 'every table has a caption and column headers with a scope (' + $$('#view table').length + ')');
  // every control of the dock is one the kit can set back, and has a name
  const ctl = Array.from($$('.wb-rail input, .wb-rail select, .wb-rail textarea')), bare = ctl.filter(e => !e.id || !(e.getAttribute('aria-label') || e.getAttribute('aria-labelledby') || $('label[for="' + e.id + '"]')));
  ok(ctl.length > 40 && bare.length === 0, 'every field of the dock has a name (' + ctl.length + (bare.length ? '; not ' + bare.slice(0, 5).map(e => e.id).join(', ') : '') + ')');
  // the profile line without a pointer
  app.click('#tps-line-across'); { const p = T.state().prof, b = T.state().beams[0], mid = [(p[0] + p[2]) / 2, (p[1] + p[3]) / 2]; near(Math.hypot(mid[0] - b.iso[0], mid[1] - b.iso[1]), 0, 0.2, 'Across the field: the line is centred on the isocentre'); near(Math.hypot(p[2] - p[0], p[3] - p[1]), b.width + 8, 0.3, 'and reaches 4 cm beyond each edge'); }
  app.input('#tps-pa-x', '5'); ok(T.state().prof[0] === 5, 'an end of the line can be typed');
  // isodose levels as number boxes: a box keeps its own level while it is typed in, and no other level changes
  { const lv = () => T.state().levels.join(), box = i => $('#tps-level-' + i).value, one = $('#tps-level-1');
    ok(lv() === '105,100,95,90,80,50,20', 'the levels of the set-up'); one.focus();
    app.input('#tps-level-1', '30'); ok(lv() === '100,95,90,80,50,30,20' && box(1) === '30' && box(2) === '100', '30 in the first box: only 105 has gone (' + lv() + ')');
    app.input('#tps-level-1', '35'); ok(lv() === '100,95,90,80,50,35,20', 'then 35 in the same box: only 30 has gone (' + lv() + ')');
    app.input('#tps-level-1', '105'); for (let i = 0; i < 4; i++) key({ key: 'ArrowDown' }, one);
    ok(lv() === '100,95,90,85,80,50,20', 'four presses of the down arrow in the first box take no other level away (' + lv() + ')');
    ok(box(1) === '85' && box(2) === '100', 'the boxes stay as typed while the focus is in them');
    $('#tps-calc').focus(); one.dispatchEvent(new app.window.Event('focusout', { bubbles: true })); await new Promise(z => setTimeout(z, 30)); app.pump(2);
    ok([1, 2, 3, 4, 5, 6, 7].map(box).join() === lv() && box(8) === '', 'and are put in order when it leaves them (' + [1, 2, 3, 4, 5, 6, 7, 8].map(box).join() + ')'); }
  app.input('#tps-level-1', '107'); ok(T.state().levels[0] === 107, 'an isodose level can be typed');
  // the lettering on the picture follows the text size
  const low = Math.min(...T.stage().fonts); app.document.documentElement.setAttribute('data-text', '150'); T.stage().drawNow(); const high = Math.min(...T.stage().fonts); near(high / low, 1.5, 1e-6, 'at text size 150 the smallest lettering on the picture is 1.5 times as tall (' + low + ' to ' + high + ' px)');
  app.document.documentElement.removeAttribute('data-text'); T.stage().drawNow();
  // Back keeps the trainee's values; a set-up opened again is the set-up
  T.state().beams[0].width = 7; T.touch(); app.visit('home'); const nk = BL.navKind; BL.navKind = () => 'back'; app.visit('tps-lung'); ok(T.state().beams[0].width === 7, 'Back keeps the values that were changed'); BL.navKind = nk;
  app.visit('home'); app.visit('tps-lung'); ok(T.state().beams[0].width === 4, 'opening the set-up again brings its own values');
  // only the last plan is kept: where another set-up was opened since, Back shows the plan of the set-up that the address names
  app.visit('home'); app.visit('tps-opposed'); const pair = T.state().beams.length; app.visit('tps-lung'); const lung = T.state().beams.length; app.visit('home'); BL.navKind = () => 'back'; app.visit('tps-opposed'); BL.navKind = nk;
  ok(pair === 2 && lung === 1 && T.state().beams.length === 2 && T.state().preset === 'opposed', 'Back to a set-up shows its own plan, not that of the set-up opened after it (' + [pair, lung, T.state().beams.length, T.state().preset].join(', ') + ')');
  BL.ui.announce = ann; app.visit('home');
}
console.log((fails ? 'T_TPS FAILED: ' + fails + ' of ' + checks : 'T_TPS passed: ' + checks + ' checks'));
process.exit(fails ? 1 : 0);
