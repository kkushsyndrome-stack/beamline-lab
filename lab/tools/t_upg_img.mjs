// Own-data features of the CT simulator, MR and PET, and Motion and margins: checks against known answers, and the pages.
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/a_beams.js', 'mods/ct.js', 'mods/imaging.js', 'mods/motion.js', 'mods/learn.js'], content: ['content/00_refs.js', 'content/t_upg_img.js'], quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, C = BL.ct, M = BL.imaging, MO = BL.motion;
let fails = 0;
const ok = (name, cond, info) => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  [' + info + ']' : '')); if (!cond) fails++; };
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const O = C.own;

// ---- CT: sample phantom
const S = O.sample(5), img = O.image(S, 0), tr = S.truth;
ok('sample CT image is 384 x 384 at 0.7 mm', img && img.n === 384 && near(img.dx, 0.07, 1e-9));
const cen = O.autoCentre(img);
ok('phantom found: centre within 0.1 cm and radius within 0.1 cm of 10', near(cen.cx, 0, 0.1) && near(cen.cy, 0, 0.1) && near(cen.R, 10, 0.1), 'R ' + cen.R.toFixed(3));
const un = O.uniformity(img, { cx: cen.cx, cy: cen.cy, R: cen.R, rr: 1, inset: 1 });
ok('uniformity of the water sample: edge-to-centre difference below 3 HU', un.maxDiff < 3, un.maxDiff.toFixed(2) + ' HU');
ok('noise at the centre close to the 4 HU built in (3 to 5)', un.noise > 3 && un.noise < 5, un.noise.toFixed(2));
const wm = O.mtf(img, { kind: 'wire', x: tr.wire[0], y: tr.wire[1], half: 1.5, dia: 0.3 });
const f50true = Math.sqrt(Math.log(2) / 2) / (Math.PI * tr.sigmaMm / 10);
ok('wire MTF50 within 12% of the Gaussian answer', wm && near(wm.f50 / f50true, 1, 0.12), (wm ? wm.f50.toFixed(2) : 'none') + ' vs ' + f50true.toFixed(2) + ' lp/cm');
const em = O.mtf(img, { kind: 'edge', x: 10, y: 0, half: 0.8 });
ok('edge MTF50 within 20% of the Gaussian answer', em && near(em.f50 / f50true, 1, 0.20), (em ? em.f50.toFixed(2) : 'none') + ' vs ' + f50true.toFixed(2) + ' lp/cm; edge angle ' + (em ? em.edgeAngle.toFixed(1) : '') + ' deg');
const rows = tr.inserts.map(q => ({ mean: C.hu(img, q.x, q.y, 0.8).mean, red: q.red }));
const cal = O.calibrate(rows);
ok('calibration from the sample inserts: fit within 0.06 and bone point close', cal && cal.fit.resid < 0.06 && near(C.redOf(cal.fit.points, rows[6].mean), C.red('bone'), 0.08), cal ? 'resid ' + cal.fit.resid.toFixed(3) : 'none');
ok('measured insert HU within 12 HU of the nominal values', tr.inserts.every((q, i) => near(rows[i].mean, q.hu, 12)), tr.inserts.map((q, i) => (rows[i].mean - q.hu).toFixed(1)).join(' '));
ok('missing nominal values are left out of the fit', O.calibrate([{ mean: 0, red: null }, { mean: -1000, red: 0 }, { mean: 50, red: 1.05 }]) === null);

// ---- CT page
{
  app.visit('ct-own'); await app.until(() => { const v = C.state(); return v && !v.job && v.img; }, 90000);
  BL.store.set('ctcal', null);
  app.click('#ct-own-sample'); app.pump(2);
  ok('sample loads on the page and the image source switches', C.own.data.img && C.state().src === 'own');
  app.click('#ct-own-unif'); app.pump(2);
  ok('uniformity result shows', /Largest edge-to-centre/.test(app.text('#ct-own-unif-out')), app.text('#ct-own-unif-out').slice(0, 80));
  const st = C.state().st;
  for (const q of tr.inserts) { st.rx = +q.x.toFixed(2); st.ry = +q.y.toFixed(2); st.rr = 0.8; app.click('#ct-own-addroi'); }
  ok('eight regions added', C.own.data.rois.length === 8);
  C.own.data.rois.forEach((q, i) => { q.red = tr.inserts[i].red; });
  app.click('#ct-tab-own'); app.pump(1);
  st.rx = tr.wire[0]; st.ry = tr.wire[1]; app.click('#ct-own-mtf'); app.pump(2);
  ok('MTF result shows on the page', C.own.data.last.mtf && C.own.data.last.mtf.f50 > 2, app.text('#ct-own-mtf-out').slice(0, 80));
  app.click('#ct-own-cal-save'); const sv = BL.store.get('ctcal', null);
  ok('calibration from my phantom is saved to BL.store ctcal like the simulator does', sv && sv.points && sv.points.length === 3 && sv.kvp === 120 && sv.source === 'own phantom', JSON.stringify(sv && sv.points));
  app.click('#imp-clear-ct'); app.pump(1);
  ok('Clear my data empties the phantom', !C.own.data.img && C.own.data.slices.length === 0);
  ok('no errors on the CT page', app.errors.length === 0, JSON.stringify(app.errors).slice(0, 200));
}

// ---- MR
const I = M.own;
{
  const A = I.square(I.sampleUniform(3), 0), B = I.square(I.sampleUniform(4), 0), U = I.piu(A);
  ok('uniform sample: integral uniformity between 96 and 100.5%', U && U.piu > 96 && U.piu < 100.5, U && U.piu.toFixed(2));
  const s1 = I.snrSingle(A), s2 = I.snrSub(A, B);
  ok('SNR single image within 12% of 52 (1000 x 1.05 / 20)', near(s1.snr / 52.5, 1, 0.12), s1.snr.toFixed(1));
  ok('SNR by difference within 12% of 52', near(s2.snr / 52.5, 1, 0.12), s2.snr.toFixed(1));
  ok('the two methods agree within 15%', near(s1.snr / s2.snr, 1, 0.15), s1.snr.toFixed(1) + ' vs ' + s2.snr.toFixed(1));
  const g = I.sampleGrid(4), G = I.square(g, 0), D = I.distortion(G, { pitch: 20 });
  ok('grid sample: markers found and matched (more than 150)', D.ok && D.used > 150, D.found + ' found, ' + (D.used || 0) + ' used');
  ok('largest distortion within 0.6 mm of the truth', D.ok && near(D.max, g.truth.maxD, 0.6), D.max.toFixed(2) + ' vs ' + g.truth.maxD.toFixed(2) + ' mm');
  ok('distortion within 100 mm is below 1.5 mm (cubic law: about 1 mm at 100 mm)', D.ok && D.max100 < 1.5 && D.max100 > 0.4, D.max100.toFixed(2));
  ok('pitch scale close to 1', near(D.scale, 1, 0.02), D.scale.toFixed(4));
  app.visit('imaging-own'); app.click('#mr-own-sample-unif'); app.pump(2); app.click('#mr-own-run'); await app.until(() => /Integral uniformity/.test(app.text('#mr-own-unif-out')), 30000);
  ok('MR page: uniformity and SNR shown', /Integral uniformity/.test(app.text('#mr-own-unif-out')), app.text('#mr-own-unif-out').slice(0, 60));
  app.click('#mr-own-sample-grid'); app.pump(2); app.click('#mr-own-dist'); await app.until(() => /Largest distortion/.test(app.text('#mr-own-dist-out')), 30000);
  ok('MR page: distortion shown', /Largest distortion/.test(app.text('#mr-own-dist-out')), app.text('#mr-own-dist-out').slice(0, 60));
  app.click('#imp-clear-mr'); app.pump(1);
  ok('MR page: no errors after clearing', app.errors.length === 0, JSON.stringify(app.errors).slice(0, 160));
}

// ---- Motion
{
  const tab = MO.own.sample(9), t = MO.own.fromTable(tab, {});
  ok('sample trace has 1200 rows and loads at 25 Hz over 120 s', tab.rows.length >= 1200 && t && near(t.t[t.t.length - 1], 120, 0.2));
  ok('about 28 breaths found, period near 4.2 s', t.cycles >= 25 && t.cycles <= 31 && near(t.period, 4.2, 0.5), t.cycles + ' breaths, ' + (t.period || 0).toFixed(2) + ' s');
  const A = MO.own.analyse(t, { R: 15, sigp: 3, win: 0.3, mode: 'phase' });
  ok('range (5th to 95th percentile) within 12% of 14 mm', near((A.p95 - A.p5) / 14, 1, 0.12), (A.p95 - A.p5).toFixed(2));
  ok('mean sits below mid-range (time near exhale)', A.mean < 0.5 * A.range[1], A.mean.toFixed(2) + ' of ' + A.range[1].toFixed(1));
  ok('ITV margin (half the range) exceeds the mid-ventilation margin', (A.range[1] - A.range[0]) / 2 > A.mid.M95, ((A.range[1] - A.range[0]) / 2).toFixed(2) + ' vs ' + A.mid.M95.toFixed(2));
  ok('gating at 30% window: duty near 30% and residual SD below half the free SD', near(A.gate.duty, 0.3, 0.1) && A.gate.sd < 0.5 * A.sd, 'duty ' + A.gate.duty.toFixed(2) + ' sd ' + A.gate.sd.toFixed(2) + ' vs ' + A.sd.toFixed(2));
  const sw = MO.own.sweepGate(t, { mode: 'phase', sigp: 3 });
  ok('sweep: duty rises and residual SD rises with the window', sw[0].duty < sw[4].duty && sw[0].sd < sw[7].sd && near(sw[7].duty, 1, 1e-9));
  const D = MO.own.density(t, { boot: 100 });
  ok('density integrates to 100%', near(D.pts.reduce((s, p) => s + p[1] * D.bw, 0), 100, 0.5));
  ok('band brackets the density at most bins', D.band.filter((b, i) => b[1] <= D.pts[i][1] + 1e-9 && b[2] >= D.pts[i][1] - 1e-9).length >= 0.6 * D.pts.length);
  ok('a table with too few rows is refused', MO.own.fromTable({ columns: [{ name: 't', unit: 's' }, { name: 'p', unit: 'mm' }], rows: [[0, 1], [1, 2]] }, {}) === null);
  const ms = MO.own.fromTable({ columns: [{ name: 't', unit: 'ms' }, { name: 'p', unit: 'cm' }], rows: tab.rows.map(r => [r[0] * 1000, r[1] / 10]) }, {});
  ok('milliseconds and centimetres are converted', ms && near(ms.t[ms.t.length - 1], 120, 0.2) && near(Math.max.apply(null, ms.p), Math.max.apply(null, t.p), 0.05));
  app.visit('motion-own'); app.click('#mo-own-sample'); app.pump(2);
  ok('motion page shows the tiles and the table', /Duty cycle/.test(app.text('#mo-own-table')) && app.text('#mo-own-tiles').length > 20, app.text('#mo-own-tiles').slice(0, 60));
  app.input('#mo-own-win', '50'); app.pump(2); app.click('#mo-own-mode-amp'); app.pump(2);
  ok('window and mode change redraw without error', app.errors.length === 0, JSON.stringify(app.errors).slice(0, 160));
  app.click('#imp-clear-motion'); app.pump(1);
  ok('Motion Clear my data', !MO.own.data.tr);
}
// ---- the tutorials: every numeric answer reproduced from the functions, structure, wording
{
  const T = BL.TUTORIALS.filter(t => /^upg(ct|mr|mot)/.test(t.id));
  ok('seven tutorials registered', T.length === 7, T.map(t => t.id).join(' '));
  const wire2 = O.mtf(img, { kind: 'wire', x: 0, y: -3, half: 1.5, dia: 0.3 }), edge2 = O.mtf(img, { kind: 'edge', x: 10, y: 0, half: 0.8 });
  const rr = tr.inserts.map(q => ({ mean: C.hu(img, q.x, q.y, 0.8).mean, red: q.red })), cal2 = O.calibrate(rr);
  const A = I.square(I.sampleUniform(3), 0), B = I.square(I.sampleUniform(4), 0), g = I.sampleGrid(4), D = I.distortion(I.square(g, 0), { pitch: 20 });
  const t = MO.own.fromTable(MO.own.sample(9), {}), An = MO.own.analyse(t, { R: 15, sigp: 3, win: 0.3, mode: 'phase' });
  const first1 = D.res.filter(q => q.d > 1).sort((a, b) => a.r - b.r)[0].r;
  const V = {
    'upgctnoise.1.0': () => cen.R, 'upgctnoise.1.1': () => un.maxDiff, 'upgctnoise.1.2': () => un.noise, 'upgctnoise.2.0': () => 4,
    'upgctmtf.1.0': () => wire2.f50, 'upgctmtf.1.1': () => wire2.nyq, 'upgctmtf.2.0': () => edge2.f50, 'upgctmtf.3.0': () => 10 / (2 * 3.46),
    'upgctcal.0.0': () => rr[6].mean, 'upgctcal.1.0': () => C.redOf(cal2.fit.points, 0), 'upgctcal.1.1': () => cal2.fit.resid, 'upgctcal.1.2': () => 1000 * cal2.fit.upper.b,
    'upgmruni.1.0': () => I.piu(A).piu, 'upgmruni.1.1': () => I.snrSingle(A).snr, 'upgmruni.1.2': () => I.snrSub(A, B).snr, 'upgmruni.2.0': () => Math.sqrt(4),
    'upgmrdist.1.0': () => D.max, 'upgmrdist.1.1': () => D.max100, 'upgmrdist.1.2': () => first1, 'upgmrdist.2.0': () => 3 * Math.pow(120 / 150, 3),
    'upgmotpdf.0.0': () => An.period, 'upgmotpdf.0.1': () => An.p95 - An.p5, 'upgmotpdf.1.0': () => An.mean, 'upgmotpdf.2.0': () => 100 * An.gate.duty, 'upgmotpdf.2.1': () => An.gate.sd,
    'upgmotitv.1.0': () => (An.range[1] - An.range[0]) / 2, 'upgmotitv.1.1': () => An.mid.M95, 'upgmotitv.1.2': () => (An.range[1] - An.range[0]) / 2 - An.mid.M95,
  };
  const asks = [];
  for (const tu of T) tu.steps.forEach((st, si) => { const a = st.ask ? (Array.isArray(st.ask) ? st.ask : [st.ask]) : []; a.forEach((q, qi) => { if (q.ans !== undefined) asks.push([tu.id + '.' + si + '.' + qi, q]); }); });
  let k = 0;
  for (const [key, q] of asks) { const f = V[key]; if (!f) { ok(key + ' has a reproduction', false); continue; } const v = f(); k++; ok(key + ' answer ' + q.ans + ' (+-' + q.tol + ') against ' + v.toFixed(3), Math.abs(v - q.ans) <= q.tol); }
  ok('every reproduction belongs to a numeric ask', Object.keys(V).every(key => asks.some(a => a[0] === key)), asks.length + ' asks, ' + Object.keys(V).length + ' reproductions');
  for (const tu of T) {
    ok(tu.id + ': has a go link to a real preset', tu.steps.some(st => st.go && (BL.PRESETS[st.go[0].split('-')[0]] || []).some(p => p.id === st.go[0].split('-').slice(1).join('-'))) , tu.steps.filter(st => st.go).map(st => st.go[0]).join(','));
    ok(tu.id + ': has an open question with a model answer', tu.steps.some(st => (Array.isArray(st.ask) ? st.ask : [st.ask]).some(q => q && q.model)));
  }
  const all = JSON.stringify(T);
  ok('no mention of A\x49', !/(A\x49|\x61rtificial intelligence|l\x61nguage model|chatbot|Ch\x61tGPT|Cl\x61ude|\x41nthropic)/.test(all));
  ok('no vendor or product names', !/(Varian|Elekta|Accuray|Brainlab|Siemens|Philips|ViewRay|Sun Nuclear|TrueBeam|Halcyon|Monaco|Eclipse|RayStation|PTW|IBA|Hitachi|GE Healthcare|Canon|Toshiba)/.test(all));
  const us = (all.match(/w*(ization|izations|ize[sd]?|izing|center(ed|s)?|color|analyzw*|behavior|neighbor|artifact)/gi) || []).filter(w => !/^sizes?$/i.test(w));
  ok('Australian spelling', us.length === 0, JSON.stringify(us));
  for (const tu of T) { app.visit('tutorial-' + tu.id); app.pump(2); let guard = 0; while (app.document.getElementById('tut-next') && guard++ < 12) { app.click('#tut-next'); app.pump(1); } ok(tu.id + ' opens and steps to the end without error', app.errors.length === 0, JSON.stringify(app.errors).slice(0, 120)); }
}
console.log('failures ' + fails);
process.exit(fails ? 1 : 0);
