// Tests for the proton and ion lab (src/mods/particles.js). Run from the lab folder:  node tools/t_particles.mjs
// Pure functions are checked against the engine's tables and Monte Carlo, then every page and preset is opened and driven.
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/workspace.js', 'mods/particles.js'], quiet: true });
// Load errors in other people's files are reported but do not stop this test; an error in particles.js does.
if (app.errors.some(e => /particles/.test(e.file))) { console.log(app.errors); process.exit(1); }
for (const e of app.errors) console.log('note: ' + e.file + ' failed to load (not this module): ' + String(e.error).slice(0, 80));
const baseErrors = app.errors.length;
const BL = app.BL, P = BL.particles;
let fails = 0, n = 0;
const ok = (name, cond, detail) => { n++; if (!cond) fails++; console.log((cond ? 'ok    ' : 'FAIL  ') + name + (detail ? '  [' + detail + ']' : '')); };
const near = (name, v, ref, tol, unit) => ok(name, Math.abs(v - ref) <= tol, v.toFixed(4) + ' vs ' + ref + ' (tol ' + tol + (unit || '') + ')');

// ---- range, energy, tables
const Rw = P.rangeOf(150, 'water');
near('range of 150 MeV protons in water, cm', Rw, 15.8, 0.1);
near('range equals the engine table (ptab)', Rw, BL.B.ptab(BL.B.MATS.find(m => m.key === 'water').pRange, 150), 1e-9);
near('energyFor inverts rangeOf (the engine inverse table is good to a few keV)', P.energyFor(Rw, 'water'), 150, 0.01, ' MeV');
const fit = P.fitPower(10, 250, 'water');
ok('power law exponent between 1.7 and 1.9', fit.p > 1.7 && fit.p < 1.9, 'p = ' + fit.p.toFixed(3) + ', alpha = ' + fit.alpha.toFixed(5) + ', max deviation ' + (100 * fit.maxDev).toFixed(2) + '%');
ok('power law within 5% of the table over 10 to 250 MeV', fit.maxDev < 0.05);
near('straggling is about 1.1% of range at 150 MeV', 100 * P.straggling(150, 'water') / Rw, 1.1, 0.15, '%');
ok('residual energy beyond the range is zero', P.residualEnergy(150, Rw + 0.1, 'water') === 0);
{ const k = P.IONS.c.M / P.IONS.p.M; near('carbon range at the same speed: R_C = (M_C / M_p) / 36 R_p', P.rangeOf(150 * k, 'water', 'c') / P.rangeOf(150, 'water'), k / 36, 1e-6); }
ok('carbon straggling / range is about 1/3.5 of the proton value', (() => { const r = (P.straggling(P.energyFor(15, 'water', 'c'), 'water', 'c') / 15) / (P.straggling(P.energyFor(15, 'water'), 'water') / 15); return r > 0.22 && r < 0.34; })());

// ---- Highland and scattering
{ const pv = 150 * (150 + 2 * 938.272) / (150 + 938.272), b2 = pv / (150 + 938.272) * pv / (150 + 938.272) * 0 + 150 * (150 + 2 * 938.272) / Math.pow(150 + 938.272, 2), x = 1 / 36.08, by = 13.6 / pv * Math.sqrt(x) * (1 + 0.038 * Math.log(x / b2)); near('Highland: 150 MeV proton, 1 cm of water, agrees with the formula worked by hand (' + (1000 * by).toFixed(2) + ' mrad)', P.highland(150, x), by, 1e-6, ' rad'); }
ok('Highland grows with thickness', P.highland(150, 0.05) > P.highland(150, 0.02));
const mcs = P.mcSpread({ E: 150, h: 0.1, n: 30000, seed: 3, depths: [8, 12] });
for (const q of mcs) { const m = P.spreadAt(150, q.depth, 'water'); ok('pencil width at ' + q.depth.toFixed(1) + ' cm: Fermi-Eyges with the engine scattering vs engine Monte Carlo within 15%', Math.abs(m / q.sig - 1) < 0.15, 'model ' + m.toFixed(3) + ' cm, MC ' + q.sig.toFixed(3) + ' cm'); }

// ---- water-equivalent thickness
const wb = P.wet('bone', 2, 150), wl = P.wet('lung', 6, 150);
ok('WET of 2 cm of bone is its thickness times about 1.69', Math.abs(wb / 2 - 1.69) < 0.03, 'WET ' + wb.toFixed(3) + ' cm');
ok('WET of 6 cm of lung is about 1.55 cm', Math.abs(wl - 1.55) < 0.05, wl.toFixed(3) + ' cm');
near('rangeThrough bone + water gives the table range less the WET shift', P.rangeThrough(150, [['water', 4], ['bone', 2]]).depth, Rw - (wb - 2), 0.02);   // 4 cm of water first lowers the energy, so the slab's WET is slightly different there
ok('energyToReach inverts rangeThrough', Math.abs(P.energyToReach(P.rangeThrough(130, [['pmma', 3]]).depth, [['pmma', 3]]) - 130) < 1e-3);

// ---- Monte Carlo against the fast curve
function mcCompare(E, hist, tolR, tolRatio, tolFall) {
  const t0 = Date.now(), job = P.mcJob({ E: E, h: 0.1, tune: true, seed: 5 }); job.run(hist);
  const r = job.result(), a = P.braggCurve(E, 0);
  near('fast curve R80 vs Monte Carlo at ' + E + ' MeV (' + hist + ' histories, SE ' + r.se.r80.toFixed(4) + ' cm)', a.r80, r.m.r80, tolR, ' cm');
  ok('peak to entrance at ' + E + ' MeV within ' + (100 * tolRatio) + '%', Math.abs(a.ratio / r.m.ratio - 1) < tolRatio, 'fast ' + a.ratio.toFixed(2) + ', MC ' + r.m.ratio.toFixed(2) + ' +- ' + r.se.ratio.toFixed(2));
  ok('fall-off 80-20 at ' + E + ' MeV within ' + (100 * tolFall) + '%', Math.abs(a.falloff / r.m.falloff - 1) < tolFall, 'fast ' + (a.falloff * 10).toFixed(2) + ' mm, MC ' + (r.m.falloff * 10).toFixed(2) + ' mm; ' + (Date.now() - t0) + ' ms');
  return r;
}
mcCompare(150, 60000, 0.1, 0.05, 0.12);
mcCompare(70, 40000, 0.1, 0.09, 0.30);
mcCompare(230, 30000, 0.1, 0.05, 0.12);
{ const j = P.mcJob({ E: 150, sigE: 1.5, h: 0.1, tune: true, seed: 5 }); j.run(30000); const r = j.result(), a = P.braggCurve(150, 1.5);
  near('with 1% energy spread: R80', a.r80, r.m.r80, 0.1, ' cm'); ok('with 1% energy spread: fall-off within 12%', Math.abs(a.falloff / r.m.falloff - 1) < 0.12, (a.falloff * 10).toFixed(2) + ' vs ' + (r.m.falloff * 10).toFixed(2) + ' mm');
  ok('energy spread widens the fall-off', a.falloff > P.braggCurve(150, 0).falloff * 1.5); }

// ---- the two engine insert cases
const mcRun = (key, a, b) => { const j = P.mcJob({ E: 150, h: 0.1, tune: true, seed: 11, slabs: [[key, a, b]] }); j.run(30000); return j.result(); };
const rb = mcRun('bone', 4, 6), rl = mcRun('lung', 4, 10);
near('150 MeV behind 2 cm of bone: R80, the engine bench gave 14.43 cm', rb.m.r80, 14.43, 0.1, ' cm');
near('150 MeV behind 6 cm of lung: R80, the engine bench gave 20.28 cm', rl.m.r80, 20.28, 0.1, ' cm');
near('bone: Monte Carlo range shift equals the WET prediction', Rw - rb.m.r80, wb - 2, 0.06, ' cm');
near('lung: Monte Carlo range shift equals the WET prediction', Rw - rl.m.r80, wl - 6, 0.08, ' cm');
console.log('      bone R80 ' + rb.m.r80.toFixed(3) + ' +- ' + rb.se.r80.toFixed(3) + ' cm, WET predicts ' + (Rw - (wb - 2)).toFixed(3) + '; lung R80 ' + rl.m.r80.toFixed(3) + ' +- ' + rl.se.r80.toFixed(3) + ' cm, WET predicts ' + (Rw - (wl - 6)).toFixed(3));

// ---- non-negative least squares
{ const cols = [[1, 0, 0], [0, 1, 0], [1, 1, 1], [0, 0, 1]], x = P.nnls(cols, [2, 3, 1]);
  ok('NNLS returns non-negative weights and a residual no larger than the obvious solution', x.every(v => v >= 0) && (() => { const r = [0, 1, 2].map(k => cols.reduce((s, c, j) => s + c[k] * x[j], 0) - [2, 3, 1][k]); return Math.hypot.apply(null, r) <= Math.hypot(0, 0, 1) + 1e-9; })(), x.map(v => v.toFixed(3)).join(' '));
  const e = P.nnls([[1, 0, 1], [0, 1, 1]], [2, 3, 5]); ok('NNLS solves a consistent problem exactly', Math.abs(e[0] - 2) < 1e-6 && Math.abs(e[1] - 3) < 1e-6, e.join(' '));
  const y = P.nnls([[1, 1, 1], [1, 2, 3]], [-1, -2, -3]); ok('NNLS never returns a negative weight (all-negative target gives zeros)', y.every(v => v >= 0 && v < 1e-9)); }

// ---- the spread-out peak
for (const [range, mod] of [[12, 5], [15, 8], [20, 10], [25, 12], [10, 3]]) {
  const w = P.sobpWeights({ range: range, mod: mod });
  ok('SOBP range ' + range + ' cm, modulation ' + mod + ' cm: flat within 2% of the plateau mean', w.flatness <= 0.02, 'flatness ' + (100 * w.flatness).toFixed(2) + '%, entrance ' + (100 * w.entrance).toFixed(0) + '%, p90 to d90 ' + (w.d90 - w.p90).toFixed(2) + ' cm, ' + w.weights.filter(v => v > 0).length + ' peaks');
  ok('   weights non-negative and the distal 90% at the range (+-0.1 cm)', w.weights.every(v => v >= 0) && Math.abs(w.d90 - range) < 0.1, 'd90 ' + w.d90.toFixed(3));
}
{ const a = P.sobpWeights({ range: 15, mod: 3 }), b = P.sobpWeights({ range: 15, mod: 12 });
  ok('entrance dose rises with modulation width', b.entrance > a.entrance + 0.1, (100 * a.entrance).toFixed(0) + '% -> ' + (100 * b.entrance).toFixed(0) + '%');
  ok('SOBP entrance dose is far above a pristine peak entrance dose', a.entrance > 2 * (1 / P.braggCurve(P.energyFor(15, 'water'), 0).ratio)); }
{ const coarse = P.sobpWeights(P.sobpBasis({ range: 12, mod: 5, n: 5, ext: 0 })); ok('five peaks leave a plateau ripple of more than 5%', coarse.flatness > 0.05, (100 * coarse.flatness).toFixed(1) + '%'); }

// ---- delivery
near('80-20 penumbra of a Gaussian edge is 1.683 sigma', P.penumbra(1), 1.683, 0.001);
ok('spot sigma in air falls with energy (constant emittance)', P.spotSigmaAir(230, 0.4, 40) < P.spotSigmaAir(100, 0.4, 40));
ok('a range shifter and gap widen the spot and shorten the range', (() => { const a = P.pencil(150, { sig0: 0.4 }), b = P.pencil(150, { sig0: 0.4, shifter: ['pmma', 4], gap: 10 }); return b.sig[0] > a.sig[0] && b.R < a.R; })());
ok('a longer air gap widens the spot more', P.pencil(150, { sig0: 0.4, shifter: ['pmma', 4], gap: 30 }).sig[0] > P.pencil(150, { sig0: 0.4, shifter: ['pmma', 4], gap: 5 }).sig[0]);
ok('ripple is tiny at 1.5 sigma and 2% at the spacing the function returns', P.ripple(1, 1.5).line < 0.002 && Math.abs(P.ripple(1, P.spacingFor(0.02)).line - 0.02) < 1e-4, 'spacing for 2% = ' + P.spacingFor(0.02).toFixed(2) + ' sigma');
ok('ripple on a square grid is about twice the line value', (() => { const r = P.ripple(1, 2.2); return r.grid > 1.9 * r.line && r.grid < 2.2 * r.line; })());
{ const xs = [], D = []; for (let i = 0; i <= 20; i++) { xs.push(-5 + 0.5 * i); D.push(8 + 0.4 * 0.5 * i); }
  const c0 = P.compensator(xs, D, 12, 'pmma', 150, 0), c1 = P.compensator(xs, D, 12, 'pmma', 150, 1);
  ok('compensator without smearing: zero overshoot and the exact water equivalent', c0.overshoot.every(v => Math.abs(v) < 1e-9) && Math.abs(P.wet('pmma', c0.t[0], 150) - c0.need[0]) < 1e-4);
  ok('smearing: overshoot is never negative and at most slope x radius', c1.overshoot.every(v => v >= -1e-9 && v <= 0.4 * 1 + 1e-6) && Math.max.apply(null, c1.overshoot) > 0.3); }

// ---- uncertainty
near('range uncertainty 3.5% + 1 mm of 15 cm', P.rangeUnc(15, 3.5, 1), 0.625, 1e-9, ' cm');
{ const rd = P.robustDepth({ z2: 12, mod: 4, margin: 0.5 });
  ok('under-range lowers the dose at the end of the target and over-range raises the dose beyond it', rd.f(12, -0.4) < rd.f(12, 0) && rd.f(12.8, 0.4) > rd.f(12.8, 0)); }

// ---- LET and the CT calibration
{ const l = P.letCurve(150, 0), v = l.letD.filter(isFinite);
  ok('dose-averaged LET rises toward the peak (entrance < 1, maximum > 5 keV/um)', v[0] < 1 && Math.max.apply(null, v) > 5, v[0].toFixed(2) + ' -> ' + Math.max.apply(null, v).toFixed(1) + ' keV/um'); }
// the spread of ranges summed in 4000 even steps from where a proton just stops, written out here on its own, is what the page's shorter sum must give
for (const E of [100, 150, 200]) { const l = P.letCurve(E, 0), c = P.braggCurve(E, 0, {}), sig = Math.hypot(c.sigStrag, c.sigSpread); let worst = 0, falls = 0;
  l.z.forEach((z, i) => { if (z < c.R - 2 || z > c.R + 3 * sig || !isFinite(l.letD[i])) return; const lo = Math.max(-4, (z - c.Rmean) / sig); let a = 0, b = 0;
    for (let q = 0; q < 4000; q++) { const u = lo + (4 - lo) * (q + 0.5) / 4000, r = (c.Rmean + u * sig - z) * c.R / c.Rmean, g = Math.exp(-0.5 * u * u), S = P.stopping(P.energyFor(r, 'water', P.IONS.p), 'water', P.IONS.p); a += g * S; b += g * S * S; }
    worst = Math.max(worst, Math.abs(l.letD[i] / (0.1 * b / a) - 1)); if (i && l.letD[i] < l.letD[i - 1]) falls++; });
  ok('LET of ' + E + ' MeV protons over the last 2 cm: within 0.5% of a fine sum, and it only rises', worst < 0.005 && falls === 0, (100 * worst).toFixed(2) + '%, ' + falls + ' steps down'); }
{ const w = P.ctPoint('water'), bn = P.ctPoint('bone'), lg = P.ctPoint('lung');
  ok('water is 0 HU and relative stopping power 1', Math.abs(w.hu) < 1e-6 && Math.abs(w.rsp - 1) < 1e-12);
  ok('bone and lung relative stopping powers are sensible (1.6 to 1.8, 0.24 to 0.28)', bn.rsp > 1.6 && bn.rsp < 1.8 && lg.rsp > 0.24 && lg.rsp < 0.28, bn.rsp.toFixed(3) + ' and ' + lg.rsp.toFixed(3));
  const cal = P.calibration([[-741, 0.2578], [0, 1], [1594, 1.6896]]); near('calibration passes through its points', cal(0), 1, 1e-12); near('...and interpolates linearly', cal(797), 1.3448, 1e-3);
  near('a 1% curve error over 15 cm of water equivalent is 1.5 mm', 0.01 * 15 * 10, 1.5, 1e-9, ' mm'); }

// ---- the pages
const errs = () => app.errors.length - baseErrors + app.consoleErrors.length;
for (const p of ['range', 'bragg', 'sobp', 'scattering', 'scanning', 'robust', 'let', 'hu', 'carbon']) { app.visit('particles-' + p); app.pump(3); ok('preset #particles-' + p + ' opens without errors', errs() === 0 && (app.text('#pt-main') + app.text('#pt-read-col')).length > 500); }   // the analysis panels sit in the frame's read column (#pt-read-col) since version 4
ok('all nine presets are registered', (BL.PRESETS.particles || []).length === 9);
for (const t of ['range', 'bragg', 'sobp', 'delivery', 'robust', 'biology', 'ct', 'ions', 'dosimetry']) { app.click('#pt-tab-' + t); app.pump(2); ok('tab ' + t + ' builds', errs() === 0 && !!app.document.getElementById('pt-main').childNodes.length); }
app.visit('particles-range'); app.input('#pt-range-E', '200'); ok('range page responds to the energy field (200 MeV: about 25.9 cm)', /25\.\d\d/.test(app.text('#pt-range-out')), app.text('#pt-range-out').slice(0, 60));
app.visit('particles-sobp'); app.click('#pt-sobp-mode-manual'); app.pump(2); app.input('#pt-sobp-w2', '0'); app.click('#pt-sobp-equal'); app.click('#pt-sobp-fit'); ok('hand-weighted SOBP: sliders, equal weights and copy of the fit work', errs() === 0 && /Flatness/.test(app.text('#pt-sobp-out')));
app.visit('particles-bragg'); await app.until(() => /Done/.test(app.text('#pt-bragg-status')), 90000); ok('Bragg page runs the Monte Carlo and shows its table with uncertainties', /Monte Carlo/.test(app.text('#pt-bragg-tbl')) && /±/.test(app.text('#pt-bragg-tbl')), app.text('#pt-bragg-status').slice(0, 40));
app.visit('particles-robust'); app.click('#pt-rob-run-bone'); await app.until(() => /Done/.test(app.text('#pt-rob-mcstat')), 90000); ok('robust page runs the bone insert', /2 cm bone/.test(app.text('#pt-rob-tbl')));
app.visit('particles-scanning'); app.input('#pt-scan-sp', '0.9'); ok('scanning page updates the ripple with spacing', /Ripple on a line/.test(app.text('#pt-scan-out')));
app.visit('particles-hu'); app.click('#pt-ct-use-bone'); ok('CT page recalculates when a point is removed', errs() === 0 && /Largest error/.test(app.text('#pt-ct-out')));

// ---- the frame: topics, stage, strip and runs belong to the workbench, and a change of topic keeps its parts
const $ = s => app.document.querySelector(s), all = s => Array.from(app.document.querySelectorAll(s)); let addr = '';
globalThis.history.replaceState = (s, title, url) => { addr = String(url); };      // BL.link writes the address without a page change
app.visit('particles-range');
ok('the topics are the topic row of the workbench', !!$('.wb-topics #pt-tab-bragg') && !$('.pt-tabs-row'));
ok('the stage is the dark one, not the page surface', !!$('.wb-stage.screen') && !$('.wb-stage.surface'));
const label = $('#pt-toolbar .wb-toolbar-label'), lost = [], leads = [], names = new Set();
for (const t of ['bragg', 'sobp', 'delivery', 'robust', 'biology', 'ct', 'ions', 'dosimetry', 'range']) {
  app.click('#pt-tab-' + t); app.pump(3);
  if (!label || $('#pt-toolbar .wb-toolbar-label') !== label) lost.push(t);
  const n = all('.wb-tiles .ui-tile.lead').length; if (n !== 1) leads.push(t + ' ' + n);
  if (label) names.add(label.textContent);
}
ok('a change of topic keeps the parts of the toolbar', !lost.length, lost.join(', '));
ok('each topic has one lead read-out', !leads.length, leads.join(', '));
ok('the toolbar names what each topic shows', names.size === 9, String(names.size));
app.click('#pt-tab-ct'); app.pump(2); ok('the address follows the topic', /#particles-hu$/.test(addr), addr);
app.click('#pt-tab-delivery'); app.click('#pt-del-mode-scanning'); app.pump(2); ok('...and the technique', /#particles-scanning$/.test(addr), addr);
app.visit('particles-hu'); const box = $('#pt-ct-use-bone'); app.click('#pt-ct-use-bone'); ok('a calibration point keeps its check box when the table is drawn again', $('#pt-ct-use-bone') === box);
app.visit('particles-range'); app.click('#pt-tab-bragg'); app.pump(2);
ok('a press on a topic starts no run', !/Running/.test(app.text('#pt-bragg-status')));
app.click('#pt-bragg-run'); app.pump(2); const running = /Running/.test(app.text('#pt-bragg-status')) && /Stop/.test(app.text('#pt-bragg-run'));
app.click('#pt-bragg-run'); app.pump(2); ok('Run becomes Stop, and Stop stops', running && /Stopped/.test(app.text('#pt-bragg-status')) && /Run Monte Carlo/.test(app.text('#pt-bragg-run')), app.text('#pt-bragg-status'));
app.click('#pt-bragg-run'); await app.until(() => /Done/.test(app.text('#pt-bragg-status')), 90000); const r90 = app.text('.wb-tiles .ui-tile.lead');
app.click('#pt-tab-sobp'); app.click('#pt-tab-bragg'); app.pump(2); ok('a finished run is still there after a look at another topic', /Done/.test(app.text('#pt-bragg-status')) && app.text('.wb-tiles .ui-tile.lead') === r90 && /±/.test(r90), r90);

// ---- the read-outs: each tile against the engine, at the defaults and at one other set-up. The ids #pt-sobp-out, #pt-rob-out and
// #pt-ct-out, which t_set2 reads, are the status line; the tiles are read here
const shown = id => parseFloat(app.text('#' + id + ' .ui-tile-num').replace(/\u2212/g, '-').replace(/[^0-9.eE-]/g, '')), dig = id => (/\.(\d+)/.exec(app.text('#' + id + ' .ui-tile-num')) || ['', ''])[1].length;
const tiles = (what, want) => { const bad = Object.keys(want).filter(id => !(Math.abs(shown(id) - want[id]) <= 0.5001 * Math.pow(10, -dig(id)))); ok('the tiles show the engine: ' + what, !bad.length, bad.map(id => id + ' ' + shown(id) + ' for ' + want[id]).join('; ')); };
const open = id => { app.visit('particles-' + id); app.pump(3); };
const wRange = (E, mat) => ({ 'pt-range-t-water': P.rangeOf(E, 'water'), 'pt-range-t-slab': P.rangeOf(E, mat), 'pt-range-t-strag': 10 * P.straggling(E, 'water'), 'pt-range-t-stop': P.stopping(E, 'water') });
open('range'); tiles('range at 150 MeV', wRange(150, 'bone')); app.input('#pt-range-E', '200'); tiles('range at 200 MeV', wRange(200, 'bone'));
app.visit('particles-range'); app.click('#pt-tab-bragg'); app.pump(2);
const wBragg = m => ({ 'pt-bragg-t-r90': m.r90, 'pt-bragg-t-r80': m.r80, 'pt-bragg-t-fall': 10 * m.falloff, 'pt-bragg-t-ratio': m.ratio });
tiles('Bragg peak, fast curve at 150 MeV', wBragg(P.braggCurve(150, 0))); app.input('#pt-bragg-E', '100'); tiles('Bragg peak, fast curve at 100 MeV', wBragg(P.braggCurve(100, 0)));
app.input('#pt-bragg-n', '5000'); app.click('#pt-bragg-run'); await app.until(() => /Done/.test(app.text('#pt-bragg-status')), 90000);
{ const j = P.mcJob({ E: 100, sigE: 0, h: 0.1, tune: true, seed: 7 }); j.run(5000); const r = j.result(), same = Math.abs(shown('pt-bragg-t-r80') - r.m.r80) < 0.05 && Math.abs(shown('pt-bragg-t-r90') - r.m.r90) < 0.05 && shown('pt-bragg-t-r90') < shown('pt-bragg-t-r80'); ok('the tiles show the Monte Carlo after a run', same, 'R90 ' + shown('pt-bragg-t-r90') + ', R80 ' + shown('pt-bragg-t-r80') + ' for ' + r.m.r90.toFixed(3) + ', ' + r.m.r80.toFixed(3)); }
ok('the table says the grid and the groups of the run', /1 mm grid; \d+ groups/.test(app.text('#pt-bragg-tbl')));
const wSobp = (r, m) => { const w = P.sobpWeights({ range: r, mod: m, spreadPct: 0 }); return { 'pt-sobp-t-flat': 100 * w.flatness, 'pt-sobp-t-ent': 100 * w.entrance, 'pt-sobp-t-mod': w.d90 - w.p90, 'pt-sobp-t-range': w.d90, 'pt-sobp-t-fall': 10 * (w.d20 - w.d80) }; };
open('sobp'); tiles('spread-out peak 12 and 5 cm', wSobp(12, 5)); app.input('#pt-sobp-range', '20'); app.input('#pt-sobp-mod', '8'); tiles('spread-out peak 20 and 8 cm', wSobp(20, 8));
const wPas = E => { const R = P.rangeOf(E, 'water'), p = z => 10 * P.penumbra(P.passiveSigma(E, z, { src: 0.4, La: 250, gap: 10 })); return { 'pt-del-t-pen': p(0.8 * R), 'pt-del-t-pen0': p(0), 'pt-del-t-range': R }; };
open('scattering'); tiles('passive scattering at 150 MeV', wPas(150)); app.input('#pt-del-E', '200'); tiles('passive scattering at 200 MeV', wPas(200));
const wScan = (E, sp) => { const s = P.pencil(E, { sig0: P.spotSigmaAir(E, 0.4, 40), shifter: ['pmma', 0.4], gap: 10 }).sig[0]; return { 'pt-scan-t-sig': 10 * s, 'pt-scan-t-line': 100 * P.ripple(s, sp).line, 'pt-scan-t-max': 10 * P.spacingFor(0.02) * s, 'pt-scan-t-n': Math.ceil(Math.PI * 9 / (sp * sp)), 'pt-scan-t-E': P.energyFor(P.rangeOf(E, 'water') - 4, 'water') }; };
open('scanning'); tiles('scanning at 0.5 cm', wScan(150, 0.5)); ok('a ripple under 0.01% is called flat', /is flat on a line/.test(app.text('#pt-del-status')), app.text('#pt-del-status')); app.input('#pt-scan-sp', '0.9'); tiles('scanning at 0.9 cm', wScan(150, 0.9));
const wRob = (z2, pct) => { const R = z2 + 0.5, u = P.rangeUnc(R, pct, 1), d = P.robustDepth({ z2: z2, mod: 4, margin: 0.5 }); let lo = 1e9, hi = 0; for (let z = z2 - 4; z <= z2 + 1e-9; z += 0.05) lo = Math.min(lo, d.f(z, -u)); for (let z = z2 + 0.5; z <= z2 + 2.5; z += 0.05) hi = Math.max(hi, d.f(z, u)); return { 'pt-rob-t-unc': 10 * u, 'pt-rob-t-min': 100 * lo, 'pt-rob-t-max': 100 * hi }; };
open('robust'); tiles('range error at 12 cm', wRob(12, 3.5)); app.input('#pt-rob-z2', '20'); app.input('#pt-rob-pct', '2'); tiles('range error at 20 cm and 2%', wRob(20, 2));
{ const g = z2 => P.passiveSigma(P.energyFor(z2, 'water'), z2 - 2, { src: 0.4, La: 250, gap: 10 }), dose = (x, s) => { let a = 0; const n = 4000, w = (8 - x / s) / n; for (let i = 0; i < n; i++) { const u = x / s + w * (i + 0.5); a += Math.exp(-0.5 * u * u); } return 100 * a * w / Math.sqrt(2 * Math.PI); }; tiles('the organ beside the edge, worst shift', { 'pt-rob-t-lat': dose(0.5 - 0.3, g(20)) }); }
const wLet = (E, a) => ({ 'pt-let-t-ent': P.letCurve(E, 0).letD[0], 'pt-let-t-rbe': 1 + a * shown('pt-let-t-mid'), 'pt-let-t-rbed': 1 + a * shown('pt-let-t-dist') });
open('let'); tiles('LET at the defaults', wLet(P.sobpWeights({ range: 12, mod: 5 }).basis.energies[0], 0.04)); ok('LET just beyond the peak is above that of the plateau', shown('pt-let-t-dist') > 2 * shown('pt-let-t-mid'), shown('pt-let-t-mid') + ' and ' + shown('pt-let-t-dist'));
app.input('#pt-let-range', '20'); app.input('#pt-let-a', '0.1'); { const w = wLet(P.sobpWeights({ range: 20, mod: 5 }).basis.energies[0], 0.1); ok('LET at 20 cm and a slope of 0.1', Math.abs(shown('pt-let-t-ent') - w['pt-let-t-ent']) < 0.006 && Math.abs(shown('pt-let-t-rbe') - w['pt-let-t-rbe']) < 0.006 && Math.abs(shown('pt-let-t-rbed') - w['pt-let-t-rbed']) < 0.006); }
const wCt = (use, err, path) => { const p = use.map(k => P.ctPoint(k, 150, 70)), cal = P.calibration(p.map(q => [q.hu, q.rsp])); let worst = 0; for (const [k, a, b] of [['lung', 0.15, 1.6], ['bone', 0.5, 1.2]]) for (let i = 0; i <= 24; i++) { const m = P.mixture([[k, 1]], 150, 70, a + (b - a) * i / 24), e = 100 * (cal(m.hu) / m.rsp - 1); if (Math.abs(e) > Math.abs(worst)) worst = e; } return { 'pt-ct-t-worst': worst, 'pt-ct-t-dr': err * path / 10, 'pt-ct-t-range': P.rangeOf(150, 'water') }; };
open('hu'); tiles('CT calibration at the defaults', wCt(['lung', 'plastic', 'water', 'graphite', 'bone'], 1, 15)); app.click('#pt-ct-use-bone'); app.input('#pt-ct-err', '2'); app.input('#pt-ct-path', '20'); tiles('CT calibration without bone, 2% over 20 cm', wCt(['lung', 'plastic', 'water', 'graphite'], 2, 20));
ok('the calibration points are chosen in the controls', BL.ui.workbenchNow().wb.railEl.contains($('#pt-ct-use-bone')));

// ---- words of the range topic: what a depth is measured from, and the limits of the fit
open('range'); ok('the depth behind a slab names the surface and the water', /14\.38 cm below the surface when the first 2\.0 cm are bone \(12\.38 cm of water behind it\)/.test(app.text('#pt-range-out')), app.text('#pt-range-out'));
app.input('#pt-range-E', '10'); app.input('#pt-range-th', '50'); ok('a beam that stops in the slab is said to', /stop inside the bone, at 0\.0\d cm/.test(app.text('#pt-range-out')), app.text('#pt-range-out'));
app.input('#pt-range-lo', '275'); ok('crossed fit limits: the other box is put right and the page says so', $('#pt-range-hi').value === '330' && /275 to 330 MeV/.test(app.text('#pt-range-note')) && /moved to 330 MeV/.test(app.text('#pt-range-out')), $('#pt-range-hi').value);
app.input('#pt-range-hi', '5'); ok('...and the lower one', $('#pt-range-lo').value === '4' && /4 to 5 MeV/.test(app.text('#pt-range-note')), $('#pt-range-lo').value);

// ---- Trace reads a chart that is in view
{ const real = BL.trace, calls = []; BL.trace = q => { calls.push(q ? q.chart : null); return q; };
  const inView = () => { const now = BL.ui.workbenchNow().wb.traces().slice(-1)[0]; if (!now) return 'none'; let e = now.chart.el; while (e && !(e.classList && e.classList.contains('wb-pane'))) e = e.parentNode; return e ? (e.hidden ? 'hidden ' : '') + e.id : 'no pane'; };
  BL.store.set('panes', {}); open('scanning'); ok('scanning: Trace reads the line of spots, not the hidden penumbra', inView() === 'pt-pane-line', inView());
  app.click('#pt-pane-switch-2'); app.pump(4); ok('...and the penumbra once that is chosen', inView() === 'pt-pane-edge', inView());
  if (!$('#pt-pane-line').hidden) { app.click('#pt-pane-switch-1'); ok('...and the line again, though both stay in view', inView() === 'pt-pane-line', inView()); } else ok('the line of spots stays in view beside the penumbra', false);
  open('robust'); ok('two panes: Trace reads the first', inView() === 'pt-pane-depth', inView());
  const cvs = id => document.querySelector('#pt-pane-' + id).querySelector('canvas'), fire = (id, type, o) => cvs(id).dispatchEvent(Object.assign(new Event(type, { bubbles: type !== 'focus' }), o || {}));
  for (const [t, a, b] of [['scattering', 'edge', 'comp'], ['robust', 'depth', 'lat'], ['let', 'let', 'rbe'], ['hu', 'cal', 'err']]) {
    open(t); fire(b, 'focus'); const x = inView(); fire(a, 'click'); const y = inView();
    ok(t + ': Trace reads the second chart once it has the focus, and the first again after a click there', x === 'pt-pane-' + b && y === 'pt-pane-' + a, x + ', ' + y); }
  { let opened = 0, isOpen = true; BL.trace.now = () => ({ open: isOpen, openIt: () => { opened++; } });
    open('robust'); fire('lat', 'focus'); ok('an open trace stays with its chart when the Tab key passes the other one', inView() === 'pt-pane-depth' && opened === 0, inView());
    fire('lat', 'click'); ok('...and moves there, still open, on a click', inView() === 'pt-pane-lat' && opened === 1, inView() + ', ' + opened);
    fire('depth', 'focus'); isOpen = false; fire('depth', 'keydown', { key: 't' }); ok('...closed, the next key on a chart takes that chart', inView() === 'pt-pane-depth' && opened === 1, inView()); delete BL.trace.now; }
  BL.store.set('panes', { particles: 'single' }); open('scanning'); ok('only the spot map in view: no Trace', inView() === 'none', inView()); app.click('#pt-pane-switch-1'); app.pump(4); ok('...and Trace comes with a curve', inView() === 'pt-pane-line', inView());
  BL.store.set('panes', {}); BL.trace = real; }

// ---- weights set by hand, and going back in the history
let entry = null; Object.defineProperty(globalThis.history, 'state', { configurable: true, get: () => entry }); globalThis.history.replaceState = s => { entry = s; };
const fresh = to => { entry = null; app.visit(to); app.pump(4); return entry; };
const flat = () => shown('pt-sobp-t-flat');
fresh('home'); let mine = fresh('particles-sobp'); app.click('#pt-sobp-mode-manual'); app.pump(2); const fitted = flat(); app.input('#pt-sobp-w3', '0.1'); const byHand = flat();
app.click('#pt-tab-range'); app.click('#pt-tab-sobp'); app.pump(2); ok('weights set by hand are kept over a look at another topic', byHand !== fitted && flat() === byHand && $('#pt-sobp-w3').value === '0.1', fitted + ', ' + byHand + ', ' + flat());
app.input('#pt-sobp-mod', '6'); ok('...and over another modulation', $('#pt-sobp-w3').value === '0.1'); app.input('#pt-sobp-mod', '5');
fresh('home'); entry = mine; globalThis.location.hash = 'particles-sobp'; app.pump(6); ok('...and Back brings them back', BL.navKind() === 'back' && !!$('#pt-sobp-w3') && $('#pt-sobp-w3').value === '0.1' && flat() === byHand, String(flat()));
app.input('#pt-sobp-n', '10'); ok('another number of peaks replaces them, and the page says so', /your weights were replaced/.test(app.text('#pt-sobp-out')));
fresh('home'); mine = fresh('particles-range'); app.input('#pt-range-E', '200'); app.click('#pt-tab-bragg'); app.input('#pt-bragg-E', '120'); fresh('home');
entry = mine; globalThis.location.hash = 'particles-bragg'; app.pump(6); const back = $('#pt-bragg-E').value; app.click('#pt-tab-range'); ok('Back restores the values of every topic', back === '120' && $('#pt-range-E').value === '200', back + ', ' + $('#pt-range-E').value);

// ---- "changed" and Reset set-up belong to the topic, also one opened from the row
{ const press = s => { for (const k of ['pointerdown', 'pointerup']) $(s).dispatchEvent(new Event(k, { bubbles: true })); }, mark = () => !$('.setup-changed').hidden, reset = () => !$('#pt-setup-reset').hidden;
  fresh('home'); fresh('particles-range'); app.pump(6); press('#pt-tab-sobp'); app.click('#pt-tab-sobp'); app.pump(6); const was = mark(); press('#pt-sobp-range'); app.input('#pt-sobp-range', '20'); app.pump(6);
  ok('a change on a topic opened from the row is marked, and Reset is there', !was && mark() && reset(), was + ', ' + mark() + ', ' + reset());
  app.click('#pt-sobp-mode-manual'); app.pump(4); press('#pt-sobp-w3'); app.input('#pt-sobp-w3', '0.1'); app.pump(6); ok('...weights set by hand count too', mark() && reset());
  app.input('#pt-sobp-range', '12'); app.pump(6);
  app.click('#pt-sobp-mode-fit'); app.pump(6);
  ok('inactive hand weights no longer mark a fitted curve', !mark() && !$('#pt-sobp-w3'));
  app.click('#pt-sobp-mode-manual'); app.pump(6);
  ok('switching back recovers the edited weights', mark() && $('#pt-sobp-w3').value === '0.1');
  app.click('#pt-setup-reset'); app.pump(12); ok('...and Reset puts the set-up back', $('#pt-sobp-range').value === '12' && !$('#pt-sobp-w3') && !mark(), $('#pt-sobp-range').value); }

// ---- a run belongs to its topic, its settings and its set-up
fresh('home'); fresh('particles-range'); app.click('#pt-tab-bragg'); app.pump(2); app.input('#pt-bragg-n', '5000'); app.click('#pt-bragg-run'); await app.until(() => /Done/.test(app.text('#pt-bragg-status')), 90000);
{ const r = BL.store.get('lastRun', null); ok('a run after a press on a topic is stored under that topic', !!r && r.setup === 'bragg' && /Bragg/.test(r.title), r && r.setup + ', ' + r.title); }
const before = app.text('#pt-bragg-t-r90'); app.click('#pt-bragg-run'); app.pump(1); app.click('#pt-bragg-run'); app.pump(2); ok('Stop brings the finished run of the same settings back', app.text('#pt-bragg-t-r90') === before && /^Stopped\. .*finished run before/.test(app.text('#pt-bragg-status')), app.text('#pt-bragg-status'));
app.input('#pt-bragg-E', '160'); app.click('#pt-tab-sobp'); app.click('#pt-tab-bragg'); app.pump(2); ok('a finished run is not shown for other settings', /not run yet/.test(app.text('#pt-bragg-status')) && !/\u00b1/.test(app.text('#pt-bragg-t-r90')), app.text('#pt-bragg-status'));
app.click('#pt-bragg-run'); app.pump(1); const busy = $('.wb-stage').getAttribute('aria-busy'); app.click('#pt-tab-range'); app.pump(3); ok('a press on another topic stops the run', busy === 'true' && $('.wb-stage').getAttribute('aria-busy') !== 'true', busy + ', ' + $('.wb-stage').getAttribute('aria-busy'));
{ const real = P.mcJob, noise = console.error; app.click('#pt-tab-bragg'); app.pump(2); P.mcJob = o => { const j = real(o); j.step = () => { throw new Error('test'); }; return j; }; console.error = () => {}; app.click('#pt-bragg-run'); app.pump(3); P.mcJob = real; console.error = noise;
  ok('a run that fails does not leave the stage busy', $('.wb-stage').getAttribute('aria-busy') !== 'true' && /error/.test(app.text('#pt-bragg-status')) && /Run Monte Carlo/.test(app.text('#pt-bragg-run')), app.text('#pt-bragg-status')); }
app.click('#pt-tab-robust'); app.pump(2); app.click('#pt-rob-run-none'); app.pump(1); ok('a density run leaves the lamp of the stage alone', /Running/.test(app.text('#pt-rob-mcstat')) && $('.wb-stage').getAttribute('aria-busy') !== 'true');
await app.until(() => /Done/.test(app.text('#pt-rob-mcstat')), 90000); app.click('#pt-rob-run-bone'); app.pump(1); app.click('#pt-rob-run-bone'); ok('...and after a stop the table is said to be older', /^Stopped\. The table below is from the runs before/.test(app.text('#pt-rob-mcstat')), app.text('#pt-rob-mcstat'));

// ---- leaving ends what the panes listen to
{ const doc = app.document, held = new Set(), a = doc.addEventListener, r = doc.removeEventListener;
  doc.addEventListener = function (k, f) { if (k === 'bl:stagebudget') held.add(f); return a.apply(this, arguments); }; doc.removeEventListener = function (k, f) { if (k === 'bl:stagebudget') held.delete(f); return r.apply(this, arguments); };
  for (const p of ['scattering', 'scanning', 'robust', 'let', 'hu']) { fresh('particles-' + p); fresh('home'); }
  doc.addEventListener = a; doc.removeEventListener = r; ok('a page that was left holds no listener on the document', held.size === 0, String(held.size)); }

app.visit('home'); ok('leaving the page raises no error', errs() === 0);

console.log('\n' + (fails ? fails + ' of ' + n + ' checks FAILED' : 'all ' + n + ' checks passed'));
process.exit(fails ? 1 : 0);
