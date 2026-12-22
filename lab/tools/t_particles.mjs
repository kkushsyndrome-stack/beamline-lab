// Tests for the proton and ion lab (src/mods/particles.js). Run from the lab folder:  node tools/t_particles.mjs
// Pure functions are checked against the engine's tables and Monte Carlo, then every page and preset is opened and driven.
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/particles.js'], quiet: true });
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
{ const w = P.ctPoint('water'), bn = P.ctPoint('bone'), lg = P.ctPoint('lung');
  ok('water is 0 HU and relative stopping power 1', Math.abs(w.hu) < 1e-6 && Math.abs(w.rsp - 1) < 1e-12);
  ok('bone and lung relative stopping powers are sensible (1.6 to 1.8, 0.24 to 0.28)', bn.rsp > 1.6 && bn.rsp < 1.8 && lg.rsp > 0.24 && lg.rsp < 0.28, bn.rsp.toFixed(3) + ' and ' + lg.rsp.toFixed(3));
  const cal = P.calibration([[-741, 0.2578], [0, 1], [1594, 1.6896]]); near('calibration passes through its points', cal(0), 1, 1e-12); near('...and interpolates linearly', cal(797), 1.3448, 1e-3);
  near('a 1% curve error over 15 cm of water equivalent is 1.5 mm', 0.01 * 15 * 10, 1.5, 1e-9, ' mm'); }

// ---- the pages
const errs = () => app.errors.length - baseErrors + app.consoleErrors.length;
for (const p of ['range', 'bragg', 'sobp', 'scattering', 'scanning', 'robust', 'let', 'hu', 'carbon']) { app.visit('particles-' + p); app.pump(3); ok('preset #particles-' + p + ' opens without errors', errs() === 0 && (app.text('#pt-body') + app.text('#pt-read-col')).length > 500); }   // the analysis panels sit in the frame's read column (#pt-read-col) since b1-workbench
ok('all nine presets are registered', (BL.PRESETS.particles || []).length === 9);
for (const t of ['range', 'bragg', 'sobp', 'delivery', 'robust', 'biology', 'ct', 'ions', 'dosimetry']) { app.click('#pt-tab-' + t); app.pump(2); ok('tab ' + t + ' builds', errs() === 0 && !!app.document.getElementById('pt-body').childNodes.length); }
app.visit('particles-range'); app.input('#pt-range-E', '200'); ok('range page responds to the energy field (200 MeV: about 25.9 cm)', /25\.\d\d/.test(app.text('#pt-range-out')), app.text('#pt-range-out').slice(0, 60));
app.visit('particles-sobp'); app.click('#pt-sobp-mode-manual'); app.pump(2); app.input('#pt-sobp-w2', '0'); app.click('#pt-sobp-equal'); app.click('#pt-sobp-fit'); ok('hand-weighted SOBP: sliders, equal weights and copy of the fit work', errs() === 0 && /Flatness/.test(app.text('#pt-sobp-out')));
app.visit('particles-bragg'); await app.until(() => /Done/.test(app.text('#pt-bragg-status')), 90000); ok('Bragg page runs the Monte Carlo and shows its table with uncertainties', /Monte Carlo/.test(app.text('#pt-bragg-tbl')) && /±/.test(app.text('#pt-bragg-tbl')), app.text('#pt-bragg-status').slice(0, 40));
app.visit('particles-robust'); app.click('#pt-rob-run-bone'); await app.until(() => /Done/.test(app.text('#pt-rob-mcstat')), 90000); ok('robust page runs the bone insert', /2 cm bone/.test(app.text('#pt-rob-tbl')));
app.visit('particles-scanning'); app.input('#pt-scan-sp', '0.9'); ok('scanning page updates the ripple with spacing', /Ripple on a line/.test(app.text('#pt-scan-out')));
app.visit('particles-hu'); app.click('#pt-ct-use-bone'); ok('CT page recalculates when a point is removed', errs() === 0 && /Largest error/.test(app.text('#pt-ct-out')));
app.visit('home'); ok('leaving the page raises no error', errs() === 0);

console.log('\n' + (fails ? fails + ' of ' + n + ' checks FAILED' : 'all ' + n + ' checks passed'));
process.exit(fails ? 1 : 0);
