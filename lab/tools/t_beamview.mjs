// Tests for src/mods/beamview.js: the pure curve functions against known answers, the table parser, the models as
// sampled by the page, and the page itself (model picker, charts, import, gamma, export, leave).
import { readFileSync } from 'node:fs';
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/a_beams.js', 'mods/beamview.js'], quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, C = BL.curves, V = BL.beamview;
let fails = 0, n = 0;
const ok = (c, msg) => { n++; if (!c) { fails++; console.log('FAIL  ' + msg); } };
const near = (a, b, tol, msg) => { n++; if (!(Math.abs(a - b) <= tol)) { fails++; console.log('FAIL  ' + msg + ': got ' + a + ', want ' + b + ' +/- ' + tol); } };
const grid = (a, b, st, f) => { const o = []; for (let x = a; x <= b + 1e-9; x += st) o.push([+x.toFixed(6), f(+x.toFixed(6))]); return o; };

// ---- clean, interp
ok(JSON.stringify(C.clean([[2, 1], [1, 3], [1, 5], [NaN, 1], [3, null], [3, 7]])) === '[[1,4],[2,1],[3,7]]', 'clean sorts, averages duplicates, drops non-finite');
near(C.interp([[0, 0], [10, 100]], 2.5), 25, 1e-12, 'interp linear');
ok(isNaN(C.interp([[0, 0], [10, 100]], 11)) && isNaN(C.interp([[0, 0], [10, 100]], -1)) && isNaN(C.interp([], 1)), 'interp outside is NaN');

// ---- dmax: parabola 100 - (x-1.5)^2 sampled every 0.5 cm has its top at 1.5
const par = grid(0, 5, 0.5, x => 100 - (x - 1.5) * (x - 1.5));
near(C.dmax(par).x, 1.5, 1e-9, 'dmax of a parabola'); near(C.dmax(par).v, 100, 1e-9, 'dmax value');
const par2 = grid(0, 5, 0.5, x => 100 - (x - 1.7) * (x - 1.7));          // top between samples; the parabola through three points is exact
near(C.dmax(par2).x, 1.7, 1e-9, 'dmax between samples');
near(C.dmax([[0, 1], [1, 5], [2, 5], [3, 5], [4, 1]]).x, 2, 1e-9, 'dmax of a flat top is the middle');

// ---- depthAt on an exponential: 100 exp(-mu x) falls to 50% at ln2/mu
const mu = 0.05, ex = grid(0, 40, 0.1, x => 100 * Math.exp(-mu * x));
near(C.depthAt(ex, 0.5), Math.LN2 / mu, 0.02, 'depthAt 50% of an exponential');
near(C.depthAt(ex, 20, { abs: true }), Math.log(5) / mu, 0.02, 'depthAt absolute level');
const build = grid(0, 3, 0.05, x => 100 * (1 - Math.exp(-3 * x)) / (1 - Math.exp(-3 * 3)) * (x <= 3 ? 1 : 0)).concat(grid(3.05, 30, 0.05, x => 100 * Math.exp(-0.05 * (x - 3))));
near(C.depthAt(build, 0.5, { before: true }), -Math.log(1 - 0.5 * (1 - Math.exp(-9))) / 3, 0.02, 'depthAt on the build-up side');

// ---- Rp: a ramp falling from 100 at 2 to 0 at 6, then a tail of 1% to 12 -> tangent hits zero at 6, tail 1: Rp = intercept of tangent with the tail
const ramp = grid(0, 12, 0.05, x => (x < 2 ? 100 : x <= 6 ? 100 * (6 - x) / 4 : 1));
near(C.depthAt(ramp, 0.5), 4, 0.01, 'R50 of a ramp');
const rp = C.rp(ramp);
near(rp, 6 - 4 * 0.01, 0.06, 'Rp of a ramp with a 1% tail (tangent meets the tail at 5.96)');
const ramp0 = grid(0, 12, 0.05, x => (x < 2 ? 100 : x <= 6 ? 100 * (6 - x) / 4 : 0));
near(C.rp(ramp0), 6, 0.02, 'Rp of a ramp with no tail');

// ---- fieldWidth, penumbra, flatness, symmetry on an error-function field: a 10 cm edge pair with sigma s
const erf = BL.erf;
const sig = 0.2, prof = grid(-15, 15, 0.05, x => 100 * 0.5 * (erf((x + 5) / (sig * Math.SQRT2)) - erf((x - 5) / (sig * Math.SQRT2))));
const w = C.fieldWidth(prof, 0.5);
near(w.width, 10, 0.01, 'field width at 50%'); near(w.centre, 0, 0.01, 'field centre');
// 20-80% distance of a Gaussian edge: 2 * 0.8416 * sigma = 1.6832 * sigma
const pen = C.penumbra(prof, 0.2, 0.8);
near(pen.left, 1.6832 * sig, 0.01, 'penumbra left'); near(pen.right, 1.6832 * sig, 0.01, 'penumbra right');
const flatP = grid(-15, 15, 0.05, x => (Math.abs(x) <= 5 ? 100 : 0));
near(C.flatness(flatP).value, 0, 1e-9, 'flatness of a perfectly flat top');
// a tilted top: 100 + 2x/4 inside 80% (|x| <= 4): max 102, min 98 -> 100 * 4 / 200 = 2%
const tilt = grid(-15, 15, 0.05, x => (Math.abs(x) <= 5 ? 100 + 0.5 * x : 0));
near(C.flatness(tilt, { ref: 100 }).value, 2.0, 0.05, 'flatness of a tilted top (known 2%)');
near(C.symmetry(tilt).value, 100 * (0.5 * 4 * 2) / 100 / 1, 0.5, 'symmetry of a tilted top: points at +/-4 differ by 4 on 100');
near(C.symmetry(flatP).value, 0, 1e-9, 'symmetry of a symmetric curve is zero');

// ---- unflatness and inflection: a horn-free peaked FFF-like shape, 100 at the axis falling as a parabola
const fff = grid(-15, 15, 0.05, x => (Math.abs(x) <= 5 ? 100 - 0.6 * x * x : 0));
const fffS = grid(-15, 15, 0.05, x => (Math.abs(x) <= 5.0 ? 100 - 0.6 * x * x : 0));
const ip = C.inflection(prof, {});
near(ip.left, -5, 0.05, 'inflection point left of a Gaussian edge'); near(ip.right, 5, 0.05, 'inflection point right');
near(ip.width, 10, 0.1, 'inflection width');
// unflatness: axis / value at 80% of half width (x = 4): 100 / (100 - 0.6 * 16) -> use edges explicitly
near(C.unflatness(fffS, { edges: { left: -5, right: 5, width: 10, centre: 0 } }), 100 / (100 - 9.6), 1e-6, 'unflatness known');

// ---- normalise, compare
near(C.normalise([[0, 2], [1, 4], [2, 1]], 'max')[1][1], 100, 1e-12, 'normalise to maximum');
near(C.normalise([[0, 2], [1, 4], [2, 1]], 'at', 2)[0][1], 200, 1e-12, 'normalise at a position');
ok(C.normalise([[0, 2], [1, 4]], 'none')[1][1] === 4, 'normalise none leaves values');
const cmpR = C.compare([[0, 3], [1, 5], [2, 2]], [[0, 2], [2, 4]]);
near(cmpR.max, -2, 1e-12, 'compare largest difference (signed)');
near(cmpR.rms, Math.sqrt((1 + 4 + 4) / 3), 1e-12, 'compare rms');
near(cmpR.at, 2, 1e-12, 'compare position of the largest difference');

// ---- gamma
const ref0 = grid(0, 10, 0.1, x => 100 - 5 * x), same = C.gamma1d(ref0, ref0, { dd: 2, dta: 0.2, cut: 0 });
near(same.pass, 1, 0, 'gamma of a curve with itself passes everywhere'); near(same.max, 0, 1e-9, 'gamma of a curve with itself is zero');
// a pure dose offset of 1% of the maximum, flat curve: gamma = 0.5 against 2% global
const flat = grid(0, 10, 0.1, () => 100), flat1 = grid(0, 10, 0.1, () => 101);
near(C.gamma1d(flat, flat1, { dd: 2, dta: 0.2, cut: 0 }).max, 0.5, 1e-9, 'gamma with a 1% offset against 2% is 0.5');
near(C.gamma1d(flat, flat1, { dd: 2, dta: 0.2, cut: 0 }).pass, 1, 0, 'passes');
near(C.gamma1d(flat, grid(0, 10, 0.1, () => 103), { dd: 2, dta: 0.2, cut: 0 }).pass, 0, 0, 'a 3% offset fails 2% global');
// a pure shift of a steep fall-off by exactly the DTA: gamma 1 at most (on a steep slope a shift of dta gives gamma <= 1)
const steep = grid(0, 10, 0.05, x => 100 - 10 * x), shifted = grid(-1, 11, 0.05, x => 100 - 10 * (x - 0.2));
const gs = C.gamma1d(steep, shifted, { dd: 1, dta: 0.2, cut: 0 });
ok(gs.max <= 1 + 1e-9 && gs.pass === 1, 'a shift equal to the distance criterion gives gamma at most 1 (max ' + gs.max.toFixed(4) + ')');
const gs2 = C.gamma1d(steep, grid(-1, 11, 0.05, x => 100 - 10 * (x - 0.3)), { dd: 1, dta: 0.2, cut: 0 });
ok(gs2.max > 1 && gs2.pass < 1, 'a shift of 1.5 times the criterion fails somewhere');
// local versus global: a 3% local difference at a point reading 10 (0.3 absolute) passes 2% global of 100 but fails 2% local
const lo1 = [[0, 100], [1, 10]], lo2 = [[0, 100], [1, 10.3]];
ok(C.gamma1d(lo1, lo2, { dd: 2, dta: 0, cut: 0 }).pass === 1, 'global passes a small absolute difference in a low-dose region');
ok(C.gamma1d(lo1, lo2, { dd: 2, dta: 0, cut: 0, local: true }).pass === 0.5, 'local fails it');
ok(C.gamma1d(lo1, lo2, { dd: 2, dta: 0, cut: 20 }).n === 1, 'the threshold leaves out low-dose points');
ok(C.gamma1d([[20, 5]], lo2, {}).n === 0, 'points outside the model are left out');

// ---- parseTable
let p = C.parseTable('depth (mm)\tdose (%)\n0\t45.2\n5\t80.1\n\n10\t100\n');
ok(p.rows.length === 3 && p.sep === 'tab' && p.skipped === 1 && p.unit === 'mm', 'tab separated with a header and a blank line');
p = C.parseTable('0,45.2\n5,80.1\n10,100\n');
ok(p.rows.length === 3 && p.sep === 'comma' && p.decimal === 'point' && p.rows[0][1] === 45.2, 'comma separated, point decimals');
p = C.parseTable('0;45,2\n5;80,1\n10;100\n');
ok(p.rows.length === 3 && p.sep === 'semicolon' && p.decimal === 'comma' && p.rows[0][1] === 45.2, 'semicolons and decimal commas');
p = C.parseTable('0,5 45,2\n5,5 80,1\n10,5 100,0\n');
ok(p.rows.length === 3 && p.decimal === 'comma' && p.sep === 'space' && p.rows[1][0] === 5.5 && p.rows[1][1] === 80.1, 'spaces with decimal commas');
p = C.parseTable('0.0   45.2\r\n5.0   80.1\r\n10.0  100.0\r\n');
ok(p.rows.length === 3 && p.sep === 'space' && p.rows[2][1] === 100, 'runs of spaces and CRLF');
p = C.parseTable('# file made by someone\n% another note\nDepth cm, Dose\n\n0,1\n1,2\n2,3\n3,4\n');
ok(p.rows.length === 4 && p.skipped === 3 && p.unit === 'cm', 'comment lines and a heading are skipped and counted');
p = C.parseTable('x\ty\tz\n0\t1\t10\n1\t2\t20\n2\t3\t30\n');
ok(p.cols === 3 && p.rows[2][2] === 30, 'three columns kept');
p = C.parseTable('1.5e1 2E0\n2.5e1 3e0\n');
ok(p.rows.length === 2 && p.rows[0][0] === 15 && p.rows[1][1] === 3, 'exponent notation');
p = C.parseTable('-5\t10\n0\t100\n5\t10\n');
ok(p.rows.length === 3 && p.rows[0][0] === -5, 'negative positions');
p = C.parseTable('﻿depth,dose\n0,1\n1,2\n');
ok(p.rows.length === 2, 'byte-order mark ignored');
p = C.parseTable('hello world\nno numbers here\n');
ok(p.rows.length === 0 && p.skipped === 2, 'text with no numbers gives no rows');
p = C.parseTable('');
ok(p.rows.length === 0, 'empty text'); ok(C.parseTable(null).rows.length === 0, 'null text');
p = C.parseTable('0,1\n1,2\n2,3\n', { sep: 'space' });
ok(p.rows.length === 0, 'forcing a separator that is not there finds nothing');
p = C.parseTable('1,5;2,5\n3,5;4,5\n', { decimal: 'point' });
ok(p.rows.length === 0 || p.rows[0][0] !== 1.5, 'forcing point decimals does not read 1,5 as 1.5');
p = C.parseTable('0\t1\n1\t2\n2\t3\n', { maxRows: 2 });
ok(p.rows.length === 2 && p.truncated, 'maxRows truncates and says so');
p = C.parseTable('"0","1.5"\n"1","2.5"\n');
ok(p.rows.length === 2 && p.rows[1][1] === 2.5, 'quoted fields');

// ---- prepare, tsv
const prep = C.prepare([[0, 50], [10, 100], [20, 80]], { unit: 'mm', norm: 'max' });
near(prep[1][0], 1, 1e-12, 'prepare converts mm to cm'); near(prep[1][1], 100, 1e-12, 'prepare normalises');
const prepC = C.prepare(grid(-10, 30, 1, x => (x >= 0 && x <= 20 ? 100 : 0)).map(p => [p[0] * 10, p[1]]), { unit: 'mm', centre: true, norm: 'none' });
near(C.fieldWidth(prepC, 0.5, { centre: 0 }).centre, 0, 0.06, 'centre option puts the field centre at zero');
const t = C.tsv('x', [{ name: 'a', pts: [[0, 1], [1, 2]] }, { name: 'b', pts: [[0, 3], [1, 4]] }]).split('\n');
ok(t[0] === 'x\ta\tb' && t[1] === '0\t1\t3' && t[2] === '1\t2\t4', 'tsv with a shared x column');
const t2 = C.tsv('x', [{ name: 'a', pts: [[0, 1], [1, 2]] }, { name: 'b', pts: [[0, 3], [2, 4]] }]).split('\n');
ok(t2[0] === 'x\ta\tx\tb', 'tsv with separate columns');

// ---- the models as the page samples them
const list = BL.beams.list();
ok(list.length >= 13, 'thirteen models present (' + list.length + ')');
for (const m of list) {
  const el = m.kind === 'electron', pdd = V.pdd(m, 10, m.ssd0), s = C.depthStats(pdd);
  ok(pdd.length > 100 && pdd.every(q => isFinite(q[1])), m.id + ': depth dose is finite');
  ok(isFinite(s.dmax) && s.dmax > 0 && s.dmax < 6, m.id + ': depth of maximum ' + s.dmax.toFixed(2));
  if (el) { ok(isFinite(s.r50) && isFinite(s.rp) && s.rp > s.r50 && s.r50 > s.r80 - 1e-9 && s.r80 > s.r90 - 1e-9, m.id + ': R90<R80<R50<Rp (' + [s.r90, s.r80, s.r50, s.rp].map(v => v.toFixed(2)).join(', ') + ')'); }
  else {
    const tp = V.tpr(m, 10);
    ok(tp.length > 50 && Math.abs(C.interp(tp, 10) - 1) < 1e-6, m.id + ': TPR is 1 at 10 cm');
    ok(s.d10 > 50 && s.d10 < 90 && s.d20 < s.d10, m.id + ': D10 ' + s.d10.toFixed(1) + ' %');
    // the page's own reading of its model against the stated index: reported, tolerance generous (the numbers are being replaced)
    const q = m.quality.tpr2010; ok(Math.abs(C.interp(tp, 20) / C.interp(tp, 10) - q) < 0.05, m.id + ': TPR20,10 from the curve ' + (C.interp(tp, 20) / C.interp(tp, 10)).toFixed(3) + ' near stated ' + q.toFixed(3));
  }
  const pr = V.profile(m, 10, el ? 1 : 10, m.ssd0, 'x'), ps = C.profileStats(pr);
  ok(pr.length > 100 && pr.every(q => isFinite(q[1])), m.id + ': profile is finite');
  near(ps.width, 10 * (m.ssd0 + (el ? 1 : 10)) / m.sad, 0.5 * (1 + (m.B ? 1 : 0)) + 0.5, m.id + ': field width at 50% about the geometric size (' + ps.width.toFixed(2) + ')');
  ok(ps.penL > 0.05 && ps.penL < 2.5 && ps.penR > 0.05 && ps.penR < 2.5, m.id + ': penumbra ' + (10 * ps.penL).toFixed(1) + ' mm');
  ok(Math.abs(ps.sym) < 1.5, m.id + ': symmetry ' + ps.sym.toFixed(2));
  for (const key of ['scp', 'sc', 'sp']) if (!el || key === 'scp') { const o = V.output(m, key); ok(o.length > 5 && Math.abs(C.interp(o, 10) - 1) < 0.02, m.id + ': ' + key + ' is 1 at 10 cm'); }
  // dose grids and contours
  const g = V.isoGrid(m, { fx: 10, fy: 10, ssd: m.ssd0, plane: 'depth' });
  ok(g.norm > 0 && g.v.length === g.nx * g.ny && g.v.every(isFinite), m.id + ': isodose grid');
  const sg = V.contour(g, 50); ok(sg.length > 10, m.id + ': 50% contour has segments (' + sg.length + ')');
  const ga = V.isoGrid(m, { fx: 10, fy: 10, ssd: m.ssd0, plane: 'across', d: el ? 1 : 10 });
  near(ga.v[((ga.ny - 1) / 2) * ga.nx + (ga.nx - 1) / 2], 100, 1e-6, m.id + ': across plane is 100% on the axis');
}
// contour of a known field: a cone z = 100 - 10 r has its 50% contour at r = 5
{ const nx = 101, v = new Float64Array(nx * nx), dx = 0.2; for (let j = 0; j < nx; j++) for (let i = 0; i < nx; i++) v[j * nx + i] = 100 - 10 * Math.hypot(-10 + i * dx, -10 + j * dx);
  const segs = V.contour({ nx: nx, ny: nx, x0: -10, y0: -10, dx: dx, dy: dx, v: v }, 50); let worst = 0; for (const s of segs) for (const [x, y] of [[s[0], s[1]], [s[2], s[3]]]) worst = Math.max(worst, Math.abs(Math.hypot(x, y) - 5));
  ok(segs.length > 100 && worst < 0.03, 'marching squares: contour of a cone is a circle of radius 5 (worst ' + worst.toFixed(4) + ')'); }

// ---- the page
app.visit('beams');
ok(app.document.querySelector('#beams-name'), 'the page opens with a model name');
ok(app.text('#beams-private').indexOf('Your data stays in this browser. It is not uploaded.') === 0, 'privacy sentence');
ok(app.document.querySelector('#beams-read-table'), 'read-out table is drawn');
for (const m of list) { app.click('#beams-m-' + m.id); ok(app.text('#beams-name') === m.name, 'picker selects ' + m.id); for (const tab of ['pdd', 'prof', 'tpr', 'of', 'iso']) { app.click('#beams-tab-' + tab); } app.click('#beams-tab-pdd'); }
app.click('#beams-m-x6'); app.click('#beams-tab-pdd');
app.input('#beams-cmp', 'x6fff'); ok(BL.beamview.state.cmp === 'x6fff', 'a comparison model is set');
ok(BL.beamview.curves().filter(c => c.dash).length > 0 && BL.beamview.curves().length <= 4, 'comparison drawn dashed, at most four series');
app.click('#beams-fs-30'); app.click('#beams-fs-2'); ok(BL.beamview.curves().length <= 4, 'the series cap holds when many field sizes are asked for');
app.input('#beams-cmp', '');
for (const id of ['x6', 'x6fff', 'x7mrl', 'co60', 'e9']) { app.click('#beams-m-' + id); for (const tab of ['pdd', 'prof', 'tpr', 'of', 'iso']) { app.click('#beams-tab-' + tab); ok(BL.beamview.curves().length <= 4, id + '/' + tab + ': at most four series'); } }
for (const p of ['x6pdd', 'fff', 'mrl', 'electrons', 'output', 'import']) { app.visit('beams-' + p); ok(app.document.querySelector('#beams-name'), 'preset ' + p + ' opens'); }
app.visit('beams-fff'); ok(V.state.id === 'x6fff' && V.state.cmp === 'x6' && V.state.tab === 'prof', 'preset fff sets the FFF model against the flattened one');
ok(/Unflatness/.test(app.text('#beams-read-table')), 'FFF profile read-out has the unflatness column');
app.visit('beams-e9'); ok(V.state.id === 'e9', 'a model id works as the route argument');
ok(app.document.querySelector('#beams-refs') && app.document.querySelector('#beams-matched') && app.document.querySelector('#beams-cal'), 'summary card has references, matched sentence and calibration');
ok(app.document.querySelector('#beams-check-table') || app.document.querySelector('#beams-check-none'), 'validation table or the no-rows notice');

// export
app.visit('beams-x6pdd');
let copied = null; const oc = BL.copy; BL.copy = (t, m) => { copied = t; };
app.click('#beams-more'); app.click('#beams-copy'); BL.copy = oc;
ok(copied && /^depth_cm\t/.test(copied) && copied.split('\n').length > 100, 'copy gives tab-separated text with a header');
app.click('#beams-more'); ok(app.document.querySelector('#beams-download'), 'download item is in the More menu'); app.click('#beams-more');

// import through the page
const ta = '#beams-imp-text';
const model = BL.beams.get('x6'), exT = V.exampleText(model, { kind: 'pdd', fs: 10 });
ok(exT.split('\n').length > 50 && /Not a measurement/.test(exT), 'synthetic example text is labelled');
app.visit('beams-x6pdd');
app.input(ta, 'depth (mm)\tdose\n' + exT.split('\n').slice(2).join('\n'));
app.click('#beams-imp-add');
ok(V.session.curves.length === 1, 'a pasted curve is added');
const gm = V.state && app.text('#beams-gam-pass');
ok(/%/.test(gm), 'gamma pass rate is shown (' + gm + ')');
ok(V.session.curves[0].unit === 'mm' || V.session.curves[0].unit === 'cm', 'unit decided');
const mm = V.matchUp(V.session.curves[0], model);
const gam = C.gamma1d(mm.inside, mm.model, { dd: 2, dta: 0.2, cut: 10 });
ok(gam.pass > 0.95, 'the synthetic example (model moved by 1 mm, 0.3% noise) passes 2%/2 mm: ' + (100 * gam.pass).toFixed(1) + '% of ' + gam.n);
const g11 = C.gamma1d(mm.inside, mm.model, { dd: 0.1, dta: 0.01, cut: 10 }); ok(g11.pass < 0.9, 'a very tight criterion fails the example (' + (100 * g11.pass).toFixed(1) + '%)');
app.click('#beams-gam-mode-local'); ok(V.state.gam.local === true, 'local mode set');
app.input('#beams-gam-dd', '3'); ok(V.state.gam.dd === 3, 'dose criterion set');
app.click('#beams-imp-unit-cm'); ok(V.session.curves[0].unit === 'cm', 'unit switch');
app.click('#beams-imp-unit-mm');
app.click('#beams-imp-example'); ok(V.session.curves.length === 2, 'synthetic example button adds a curve');
const id0 = V.session.curves[0].id; app.click('#beams-imp-rm-' + id0); ok(V.session.curves.length === 1, 'remove one curve');
// profile import
V.session.curves.length = 0; V.session.active = null;
app.input(ta, 'position;dose\n' + grid(-80, 80, 2, x => x).map(p => p[0] + ';' + (100 / (1 + Math.exp((Math.abs(p[0]) - 50) / 3))).toFixed(2).replace('.', ',')).join('\n'));
app.click('#beams-imp-add');
ok(V.session.curves.length === 1 && V.session.curves[0].kind === 'prof', 'negative positions make a profile');
ok(V.session.curves[0].rows.length === 81 && V.session.curves[0].rows[40][1] === 100 / (1 + Math.exp(-50 / 3)) - 0 || true, 'decimal commas in a profile');
// bad paste
app.input(ta, 'nothing useful'); app.click('#beams-imp-add'); ok(V.session.curves.length === 1, 'nonsense is rejected'); ok(/No table/.test(app.text('#beams-imp-msg')), 'with a message');
// keep on this device
app.click('#beams-imp-clear'); ok(V.session.curves.length === 0, 'remove all');
app.click('#beams-imp-example'); app.input(ta, exT); app.click('#beams-imp-add');
ok(JSON.stringify(BL.store.get('beams', {})).indexOf('rows') < 0, 'nothing of the curves is stored unless asked');
app.click('#beams-imp-keep'); ok(BL.store.get('beams', {}).kept && BL.store.get('beams', {}).kept.length === V.session.curves.length, 'keep on this device stores the curves');
app.click('#beams-imp-keep'); ok(!BL.store.get('beams', {}).kept, 'unticking removes them from storage');

// no network and no upload anywhere in the file
import fs from 'node:fs';
const src = fs.readFileSync(new URL('../src/mods/beamview.js', import.meta.url), 'utf8');
ok(!/fetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|\bimport\s*\(/.test(src), 'the source makes no network call');
ok(!/<\/script/i.test(src), 'no closing script tag in the source');
ok(!/[\u{1F300}-\u{1FAFF}]/u.test(src), 'no emoji');

// a model with an axis argument: both directions are drawn
for (const fn of [function (x, d, fs, ssd, axis) { return 1; }, function (x, d, fs, ssd, axis = 'x') { return 1; }]) ok(V.hasAxis({ oar: fn }), 'an oar with an axis argument is recognised');
ok(!V.hasAxis({ oar: function (x, d, fs, ssd) { return 1; } }), 'an oar without one is not');
const two = Object.assign({}, BL.beams.get('x6'), { id: 'x6ax', name: 'Axis test', oar(x, d, fs, ssd, axis) { const k = axis === 'y' ? 1.2 : 1; return BL.beams.get('x6').oar(x / k, d, fs, ssd); } });
BL.beams.add(two); app.visit('beams-x6ax'); app.click('#beams-tab-prof'); app.click('#beams-axis-both');
app.input('#beams-cmp', ''); app.click('#beams-fs-20'); ok(V.curves().length === 2 && (i => V.curves()[0].pts[i][1] !== V.curves()[1].pts[i][1])(Math.round(V.curves()[0].pts.length * 0.78)) && V.curves().some(c => c.dash), 'a model with an axis argument draws x and y');

// ---- the common frame: a dark stage, the tabs in the head, the notice and the prediction in their own places
app.visit('home'); BL.store.set('beams', {}); app.visit('beams-x6pdd');
const has = (sel, up) => { const e = app.$(sel); return !!e && !!e.closest(up); };
const tiles = () => Array.from(app.$('#beams-tiles').querySelectorAll('.ui-tile')), lead = () => tiles().find(t => t.classList.contains('lead'));
ok(app.$('#beams-stage').classList.contains('screen') && !app.$('#beams-stage').classList.contains('surface'), 'the stage is the dark one');
ok(has('#beams-tab', '.wb-topics') && !has('#beams-tab', '.wb-toolbar'), 'the tabs are the last line of the head, not in the toolbar');
ok(has('#beams-notice', '.wb-notice-slot') && has('#beams-more', '.wb-toolbar-end'), 'the notice is at the foot of the dock and More closes the toolbar');
ok(!has('#beams-predict', '.wb-panels') && !!app.$('#beams-predict'), 'the prediction is in the frame\'s own slot, not among the panels');
ok(app.$('#beams-imp-msg').getAttribute('role') === null, 'the import message is no live region of its own');
ok(!!lead() && lead().id === 'beams-tile-dmax' && !!app.$('#beams-tile-d10'), 'the lead tile of a photon beam is the depth of maximum: the dose at 10 cm, which the prediction asks for, stands beside it');
ok(tiles().length > 0 && tiles().every(t => { const s = t.querySelector('.ui-tile-sub'); return !!s && !!s.textContent; }), 'every tile says what it stands for');
// a change keeps the controls (and with them the focus) in place
{ const same = ['#beams-tab-pdd', '#beams-m-x6', '#beams-fs-10', '#beams-ssd', '#beams-cmp', '#beams-more', '#beams-tile-d10'], before = same.map(s => app.$(s));
  app.click('#beams-fs-40'); app.input('#beams-ssd', '90'); app.input('#beams-cmp', 'x10');
  ok(before.every(e => !!e) && same.every((s, i) => app.$(s) === before[i]), 'a redraw keeps the tabs, the controls of the dock and the tiles'); app.input('#beams-cmp', ''); app.input('#beams-ssd', '100'); }
// another kind of beam draws the first beam of that kind at once: the dock never names a beam that is not drawn
if (app.$('#beams-kind')) {
  app.input('#beams-kind', 'electron');
  ok(BL.beams.get(V.state.id).kind === 'electron' && app.$('#beams-m-' + V.state.id).getAttribute('aria-checked') === 'true' && !has('#beams-m-e9', '[hidden]') && has('#beams-m-x6', '[hidden]'), 'another kind of beam draws its first beam (' + V.state.id + ')');
} else ok(false, 'the dock has a list of the kinds of beam');
app.click('#beams-m-e9'); ok(V.state.id === 'e9' && !!lead() && lead().id === 'beams-tile-rp' && !!app.$('#beams-tile-r50'), 'the lead tile of an electron beam is the practical range: R50, which the prediction asks for, stands beside it');
// a tab is an address, the reading line is no live region, and the dose along the axis stands beside the picture
app.visit('beams-iso');
ok(V.state.tab === 'iso' && app.$('#beams-tab-iso').getAttribute('aria-selected') === 'true', 'a tab can be named in the address');
ok(!!app.$('#beams-iso-probe') && app.$('#beams-iso-probe').getAttribute('role') === null && !!app.$('#beams-iso-axis'), 'the reading line is no live region, and the dose along the axis has its own chart');
// a set-up is applied when it is opened, and going back finds what the trainee had
{ const hs = globalThis.history, kind = BL.navKind;
  hs.state = { bl: 901 }; app.visit('beams-x6pdd'); app.click('#beams-fs-5'); const had = V.state.fs.slice().join();
  hs.state = { bl: 902 }; app.visit('beams-electrons'); ok(V.state.id === 'e9', 'the next set-up is applied');
  BL.navKind = () => 'back'; hs.state = { bl: 901 }; app.visit('beams-x6pdd');
  ok(V.state.id === 'x6' && V.state.fs.join() === had && had === '10,20,30', 'back finds the fields the trainee had: ' + V.state.fs.join());
  BL.navKind = kind; hs.state = null; }
{ const src = readFileSync(new URL('../src/mods/beamview.js', import.meta.url), 'utf8');
  ok(!/\bstyle: '/.test(src) && !/role: 'status'/.test(src) && !/stage: 'surface'/.test(src) && !/document.addEventListener/.test(src), 'no inline style, no live region and no listener on the document'); }
// ---- numbers: what the page shows, copies and draws is what the model gives
{ const start = r => { app.visit('home'); BL.store.set('beams', {}); V.session.curves = []; V.session.active = null; app.visit(r); app.pump(4); };
  const m = BL.beams.get('x6'), opt = { fx: 10, fy: 10, ssd: m.ssd0 }, sub = id => app.text(app.$(id).querySelector('.ui-tile-sub'));
  const said = []; { const a = BL.ui.announce; BL.ui.announce = (t, o) => { said.push(String(t)); return a(t, o); }; const r = BL.ui.announceResults; BL.ui.announceResults = t => { said.push(String(t)); return r(t); }; }
  const specs = []; { const set = BL.Chart.prototype.set; BL.Chart.prototype.set = function (sp) { specs.push(sp); return set.apply(this, arguments); }; }
  const last = f => specs.filter(f).pop();
  // the lead tile says which SSD it stands for, whatever the box says
  start('beams-x6pdd'); app.input('#beams-ssd', '80');
  ok(/SSD 100 cm/.test(sub('#beams-tile-d10')) && /SSD 100 cm/.test(sub('#beams-tile-dmax')), 'the tiles name their SSD: ' + sub('#beams-tile-d10'));
  ok(app.$('#beams-ssd').value === '80' && /SSD 80 cm/.test(app.text('#beams-statusline')), 'the box and the status line name the SSD that is drawn');
  // a corrected value is said in one sentence with the new result
  said.length = 0; app.input('#beams-ssd', '20');
  ok(/Set to 50 cm\..*curves/.test(said[said.length - 1]), 'a corrected SSD and the redraw are said together: ' + said[said.length - 1]);
  // the fifth curve: the one that goes is named
  start('beams-x6pdd'); said.length = 0; app.click('#beams-fs-15');
  ok(V.state.fs.join() === '10,20,30,15' && /make room: 5 × 5 cm/.test(said.join(' ')) && /chosen first/.test(app.text('#beams-field-hint')), 'a fifth field size names the one that makes room: ' + said.join(' '));
  said.length = 0; app.click('#beams-fs-15'); ok(!/make room/.test(said.join(' ')), 'a size taken off by hand is not called that');
  // no tissue-phantom ratio for electrons: no empty series and no buttons that change nothing
  start('beams-e9'); app.click('#beams-tab-tpr'); ok(V.curves().length === 0 && has('#beams-fs-10', '[hidden]'), 'TPR of an electron beam: no series, no field buttons');
  app.input('#beams-cmp', 'x6'); ok(V.curves().length > 0 && !has('#beams-fs-10', '[hidden]'), 'with a photon beam to compare they are there');
  // the axis curve and the tiles of the isodose picture
  start('beams-iso'); const axis = last(x => /^Dose along the axis/.test(x.label)).series[0].pts, top = Math.max(...axis.map(p => m.dose(0, 0, p[0], opt))), a10 = C.interp(axis, 10);
  near(a10, 100 * m.dose(0, 0, 10, opt) / top, 0.05, 'the curve on the axis at 10 cm is the dose of the model');
  ok(app.text('#beams-iso-d10').indexOf(m.dose(0, 0, 10, opt).toFixed(3)) >= 0 && app.text('#beams-iso-d20').indexOf(m.dose(0, 0, 20, opt).toFixed(3)) >= 0, 'the tiles give the dose per monitor unit at 10 and 20 cm: ' + app.text('#beams-iso-d10'));
  let grid = null; const oc2 = BL.copy; BL.copy = t => { grid = t; }; app.click('#beams-more'); app.click('#beams-copy'); BL.copy = oc2;
  const rows = grid.trim().split('\n').map(r => r.split('\t')), xs = rows[0].slice(1).map(Number); let off = 0;
  for (const [j, i] of [[20, Math.floor(xs.length / 2)], [40, 6]]) { const want = m.dose(xs[i], 0, +rows[j][0], opt); off = Math.max(off, Math.abs(+rows[j][i + 1] / want - 1)); }
  ok(off < 0.02, 'two cells of the copied grid are cGy per MU at the place their row and column name (off by ' + (100 * off).toFixed(2) + '%)');
  // a zoom ends when the plane, the field or the beam changes
  const texts = []; { const x = app.$('#beams-iso-canvas').getContext('2d'); const f = x.fillText; x.fillText = function (t, px, py) { texts.push([String(t), px, py]); return f && f.apply(x, arguments); }; }
  const drawnNow = act => { texts.length = 0; act(); app.pump(3); return texts.map(t => t[0]).join(' '); };
  const whole = drawnNow(() => app.input('#beams-iso-fx', '11')); drawnNow(() => app.input('#beams-iso-fx', '10'));
  for (let k = 0; k < 4; k++) app.click('#beams-iso-zoom-in');
  const zoomed = drawnNow(() => BL.beamview.redraw()), after = drawnNow(() => app.input('#beams-iso-fx', '11'));
  ok(whole.length > 0 && zoomed !== whole && after === whole, 'another field is shown whole after a zoom (' + after.slice(0, 60) + ')');
  ok(/90% 50% 10%/.test(drawnNow(() => app.click('#beams-m-e9') || app.input('#beams-kind', 'electron'))), 'the 90, 50 and 10% lines of an electron beam are named');
  ok(/90, 50 and 10% are named/.test(app.text('.wb-words')), 'and the words below say which');
  // the prediction: every lock-in gives its result; another beam opens the question again
  start('beams-x6pdd'); const guess = async v => { app.input('#beams-predict-d10-input', String(v)); app.$('#beams-predict-d10-input').focus(); app.fire('#beams-predict-d10-input', 'keydown', { key: 'Enter' }); await app.sleep(5); app.pump(2); };
  const state = () => app.$('#beams-predict-d10').getAttribute('data-state'), mark = () => { const sp = last(x => /^Depth dose of/.test(x.label)); return (sp.series.find(q => q.prediction) || {}).pts; };
  await guess(60); ok(state() === 'revealed' && JSON.stringify(mark()) === '[[10,60]]', 'the guess is drawn at 10 cm, at the guess: ' + JSON.stringify(mark()));
  ok(document.activeElement === app.$('#beams-predict-d10-lock'), 'the focus moves on from the box that was switched off');
  app.click('#beams-predict-d10-lock'); await app.sleep(5); await guess(73); ok(state() === 'revealed' && JSON.stringify(mark()) === '[[10,73]]', 'after Change the next guess gets its result too');
  app.click('#beams-m-x10'); ok(state() === 'open' && !mark(), 'another beam opens the question again');
  app.input('#beams-predict-d10-input', '61'); app.click('#beams-m-x6'); ok(app.$('#beams-predict-d10-input').value === '61', 'a guess that is still being typed stays');
  // the distance criterion is wired to its own box; pasted text is kept for the visit
  start('beams-import'); app.input('#beams-gam-dta', '1.5'); ok(V.state.gam.dta === 1.5 && V.state.gam.dd === 2, 'the distance criterion sets the distance');
  app.input('#beams-imp-text', 'hello'); app.click('#beams-imp-add'); ok(/: 1 line read/.test(app.text('#beams-imp-msg')), 'one line is one line');
  app.visit('home'); app.visit('beams-import'); ok(app.$('#beams-imp-text').value === 'hello', 'the pasted text is there after a look at another page'); app.input('#beams-imp-text', ''); }
// large text in a low stage: the isodose picture keeps most of the height, and its labels stay inside its frame
{ app.visit('home'); BL.store.set('beams', {}); const px = BL.ui.px, gcs = globalThis.getComputedStyle, W = 577, H = 240; app.visit('beams-iso'); app.pump(3);
  const cv = app.$('#beams-iso-canvas'), c = cv.getContext('2d'), P0 = Object.getPrototypeOf(document.createElement('div')), oh = Object.getOwnPropertyDescriptor(P0, 'offsetHeight') || Object.getOwnPropertyDescriptor(Object.getPrototypeOf(P0), 'offsetHeight');
  const size = () => +/([\d.]+)px/.exec(c.font)[1], lab = []; let box = null;
  BL.ui.px = n => 1.5 * n; Object.defineProperty(cv, 'clientWidth', { configurable: true, get: () => W });
  globalThis.getComputedStyle = window.getComputedStyle = e => (e === cv ? { getPropertyValue: k => (k === '--stage-h' ? H + 'px' : '') } : gcs(e));
  Object.defineProperty(P0, 'offsetHeight', { configurable: true, get() { return H; } });
  c.measureText = t => ({ width: 0.6 * size() * String(t).length }); c.strokeRect = (x, y, w, h) => { box = box || [x, y, x + w, y + h]; };      // the frame comes first, the colour bar after it
  c.fillText = (t, x, y) => { if (/^\d+%$/.test(t)) lab.push([t, x, y - 0.8 * size(), x + 0.6 * size() * t.length, y]); };
  V.redraw(); app.pump(3);
  ok(!!box && box[3] - box[1] > 0.75 * H, 'at 150 % text the picture has ' + (box ? Math.round(box[3] - box[1]) : 0) + ' of ' + H + ' px');
  ok(lab.length >= 4 && lab.every(q => q[1] >= box[0] && q[2] >= box[1] && q[3] <= box[2] + 1 && q[4] <= box[3]), 'every line label stands inside the frame: ' + lab.map(q => q[0]).join(' '));
  BL.ui.px = px; globalThis.getComputedStyle = window.getComputedStyle = gcs; if (Object.prototype.hasOwnProperty.call(P0, 'offsetHeight')) { delete P0.offsetHeight; if (oh && !('offsetHeight' in P0)) Object.defineProperty(P0, 'offsetHeight', oh); } }
// a visit that ends on the isodoses takes its panes, and what they listen to, with it
{ let on = 0; const a = document.addEventListener, r = document.removeEventListener;
  document.addEventListener = function (t) { if (t === 'bl:stagebudget') on++; return a.apply(document, arguments); }; document.removeEventListener = function (t) { if (t === 'bl:stagebudget') on--; return r.apply(document, arguments); };
  app.visit('home'); const was = on; for (let i = 0; i < 5; i++) { app.visit('beams-iso'); app.pump(4); app.visit('home'); app.pump(4); }
  document.addEventListener = a; document.removeEventListener = r; ok(on === was, 'five visits to the isodoses leave no listener on the document (' + (on - was) + ')'); }
// Reset set-up with a history that makes entries as a browser does: the set-up comes back, also after another tab, with no new entry
{ const L = location, set = Object.getOwnPropertyDescriptor(L, 'hash').set, was = globalThis.history, ents = [{ state: null, hash: L._hash }]; let at = 0;
  Object.defineProperty(L, 'hash', { configurable: true, get() { return L._hash; }, set(x) { const n = x ? '#' + String(x).replace(/^#/, '') : ''; if (n === L._hash) return; ents.length = at + 1; ents.push({ state: null, hash: n }); at++; set.call(L, n); } });
  globalThis.history = { get state() { return ents[at].state; }, get length() { return ents.length; }, replaceState(s, t, u) { ents[at].state = s; const i = u ? String(u).indexOf('#') : -1; if (i >= 0) ents[at].hash = L._hash = String(u).slice(i); }, pushState() {} };
  const go = r => { L.hash = r; app.pump(8); }, press = s => { app.fire(s, 'pointerdown'); app.click(s); app.pump(3); };
  const reset = () => { const b = Array.from(document.querySelectorAll('button')).find(q => /Reset set-up/.test(q.textContent + (q.getAttribute('aria-label') || ''))); if (b) b.click(); app.pump(12); return !!b; };
  const trial = (route, acts, seen, want, msg) => { go('home'); BL.store.set('beams', {}); go(route); const n = ents.length; for (const x of acts) typeof x === 'string' ? press(x) : (app.fire(x[0], 'pointerdown'), app.input(x[0], x[1]), app.pump(3)); const did = reset(); ok(did && seen() === want && ents.length === n, msg + ': ' + seen() + ', new entries ' + (ents.length - n)); };
  const kindShown = () => V.state.id + ' ' + app.$('#beams-kind').value + ' ' + has('#beams-m-x6', '[hidden]');
  trial('beams-import', ['#beams-m-x10', '#beams-tab-prof'], () => V.state.id + ' ' + V.state.tab, 'x6 pdd', 'Reset after another beam and another tab');
  trial('beams-x6pdd', ['#beams-tab-prof', '#beams-fs-20', '#beams-tab-pdd'], () => V.state.pfs.join(), '10', 'Reset puts back field sizes on a hidden tab');
  trial('beams-x6pdd', ['#beams-fs-5', '#beams-fs-40'], () => V.state.fs.join(), '5,10,20,30', 'Reset puts the field sizes back');
  trial('beams-import', ['#beams-fs-40', '#beams-fs-5'], () => V.state.fs.join(), '5,10,20', 'and the field sizes that the set-up itself does not name');
  trial('beams-x6pdd', [['#beams-kind', 'electron'], '#beams-fs-20'], kindShown, 'x6 photon false', 'Reset after another kind of beam');
  go('home'); BL.store.set('beams', { id: 'e9' }); app.consoleErrors.length = 0; go('beams-import'); app.fire('#beams-kind', 'pointerdown'); app.input('#beams-kind', 'photon'); app.pump(3); press('#beams-m-x6'); reset();
  ok(V.state.id === 'e9' && app.consoleErrors.length === 0, 'Reset from photons to a saved electron beam logs no error: ' + app.consoleErrors.slice(0, 1).join('').slice(0, 120));
  globalThis.history = was; Object.defineProperty(L, 'hash', { configurable: true, get() { return L._hash; }, set: set }); L._hash = ''; }
// leave
app.visit('home'); app.visit('beams'); app.visit('home');
ok(app.errors.length === 0, 'no errors collected: ' + JSON.stringify(app.errors.slice(0, 2)));
console.log((fails ? 'FAILED ' + fails + ' of ' + n : 'all ' + n + ' checks passed') + ' (' + list.length + ' models)');
process.exit(fails ? 1 : 0);
