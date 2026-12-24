// Tests for the Detector lab (src/mods/detectors.js): the pure functions in BL.detectors and a walk through every page.
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/a_beams.js', 'mods/detectors.js'] });
const mine = () => app.errors.filter(e => /detectors/.test(e.file));   // other people's files may be mid-edit
if (mine().length) { console.log(mine()); process.exit(1); }
if (app.errors.length) console.log('note: errors in other files, ignored:', app.errors.map(e => e.file).join(', '));
const BL = app.BL, D = BL.detectors;
let fails = 0, checks = 0;
function check(name, ok, info) { checks++; if (!ok) fails++; console.log((ok ? 'ok    ' : 'FAIL  ') + name + (info !== undefined ? '  [' + info + ']' : '')); }
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const farmer = D.CHAMBERS.farmer, small = D.CHAMBERS.small;
const pulsed = dpp => ({ kind: 'pulsed', dpp: dpp * 1e-3 });
const pion = (ch, beam, V) => 1 / D.efficiency(ch, beam, V).total;

// ---- 1. recombination (Boag) ----
check('Boag pulsed f(u) = ln(1+u)/u; f(1) = ln 2', near(D.fPulsed(1), Math.LN2, 1e-12));
check('Boag f tends to 1 as u tends to 0', D.fPulsed(1e-9) > 1 - 1e-8, D.fPulsed(1e-9));
{ const f = [100, 300, 1000, 1e4, 1e5].map(v => D.efficiency(farmer, pulsed(0.3), v).fg);
  check('collection efficiency of the pulsed model rises to 1 at high voltage', f.every((x, i) => i === 0 || x >= f[i - 1]) && f[4] > 1 - 5e-5, f.map(x => x.toFixed(6)).join(' ')); }
{ const u1 = D.boagU(farmer, pulsed(0.3), 150), u2 = D.boagU(farmer, pulsed(0.3), 300); check('u falls as 1/V', near(u1 / u2, 2, 1e-9)); }
{ const c = { kind: 'cont', rate: 6 / 60 }, a = 1 - D.efficiency(farmer, c, 150).fg, b = 1 - D.efficiency(farmer, c, 300).fg;
  check('continuous beam: general recombination loss falls as 1/V^2', near(a / b, 4, 0.02), (a / b).toFixed(3)); }
check('cylinder to plates: K tends to 1 as a/b tends to 1', near(D.kCyl(1.001, 1), 1, 1e-3), D.kCyl(1.001, 1).toFixed(5));
// two-voltage method against the model's true correction (flattened beam, FFF, high dose per pulse)
const tv = (ch, dpp, kind) => { const b = { kind: kind || 'pulsed', dpp: dpp * 1e-3 }, t = pion(ch, b, 300), mh = D.efficiency(ch, b, 300).total, ml = D.efficiency(ch, b, 150).total;
  return { t: t, lin: D.twoVoltagePulsed(mh, ml, 300, 150), quad: D.twoVoltageQuadratic(mh, ml, 2, kind === 'scanned'), boag: D.twoVoltageBoag(mh, ml, 300, 150) }; };
{ const r = tv(farmer, 0.3); check('two-voltage, flattened beam 0.3 mGy/pulse: linear formula within 0.05% of the model', near(r.lin / r.t, 1, 5e-4), 'true ' + r.t.toFixed(4) + ' linear ' + r.lin.toFixed(4)); }
{ const r = tv(farmer, 1); check('two-voltage, 1 mGy/pulse (FFF): linear within 0.1%, quadratic within 0.1%', near(r.lin / r.t, 1, 1e-3) && near(r.quad / r.t, 1, 1e-3), 'true ' + r.t.toFixed(4) + ' linear ' + r.lin.toFixed(4) + ' quad ' + r.quad.toFixed(4)); }
{ const r = tv(farmer, 3); check('two-voltage, 3 mGy/pulse: linear within 0.5% (and the correction passes 3%)', near(r.lin / r.t, 1, 5e-3) && r.t > 1.03, 'true ' + r.t.toFixed(4) + ' linear ' + r.lin.toFixed(4)); }
{ const r = tv(farmer, 30); check('two-voltage FAILS at 30 mGy/pulse: the linear formula under-corrects by more than 3%', r.lin / r.t < 0.97, 'true ' + r.t.toFixed(3) + ' linear ' + r.lin.toFixed(3) + ' quad ' + r.quad.toFixed(3)); }
{ const r = tv(farmer, 10); check('at 10 mGy/pulse Boag-exact two-voltage tracks the true value better than the linear formula', Math.abs(r.boag / r.t - 1) < Math.abs(r.lin / r.t - 1) && Math.abs(r.boag / r.t - 1) < 0.01, 'true ' + r.t.toFixed(4) + ' Boag ' + r.boag.toFixed(4) + ' linear ' + r.lin.toFixed(4)); }
{ const b = { kind: 'cont', rate: 6 / 60 }, t = pion(farmer, b, 300), mh = D.efficiency(farmer, b, 300).total, ml = D.efficiency(farmer, b, 150).total, c = D.twoVoltageContinuous(mh, ml, 300, 150);
  check('continuous beam: the TG-51 two-voltage formula (squared voltage ratio) is within 0.1% (the rest is initial recombination, which it ignores)', near(c, t, 1e-3), 'true ' + t.toFixed(5) + ' two-voltage ' + c.toFixed(5)); }
{ const qs = 1, vs = [100, 150, 200, 300, 400], q = vs.map(v => qs * D.efficiency(farmer, pulsed(0.3), v).total), j = D.jaffeFit(vs, q, 1);
  check('Jaffe plot (1/Q against 1/V) recovers the saturation charge of the initial-recombination-plus-pulsed model within 0.1%', near(j.qsat / qs, 1, 1e-3), j.qsat.toFixed(5)); }
{ const vs = [100, 150, 200, 300], q = vs.map(v => D.efficiency(farmer, { kind: 'cont', rate: 0.1 }, v).total), j = D.jaffeFit(vs, q, 2);
  check('Jaffe plot of 1/Q against 1/V^2 for a continuous beam, general recombination alone, is straight', j.qsat > 0.99 && j.qsat < 1.01, j.qsat.toFixed(5)); }
{ const r = (a, b) => Math.abs(a / b - 1); const e = D.efficiency(small, pulsed(0.3), 600), e2 = D.efficiency(small, pulsed(0.3), 200);
  check('charge multiplication: the small chamber gains above its onset voltage and not below', e.gain > 1.01 && e2.gain < 1.001, 'gain at 600 V ' + e.gain.toFixed(3)); }
{ const mh = 1.01, mm = -1.0; check('polarity: TG-51 signed formula and TRS-398 magnitude formula agree', near(D.pPolTG51(mh, mm, mh), D.kPol398(mh, mm, mh), 1e-12), D.kPol398(mh, mm, mh).toFixed(5)); }
check('kTP = 1 at 20 C and 101.325 kPa', near(D.kTP(20, 101.325), 1, 1e-12));
check('kTP at 22 C: (273.2 + 22) / (273.2 + 20)', near(D.kTP(22, 101.325), 295.2 / 293.2, 1e-9), D.kTP(22, 101.325).toFixed(5));
{ const rho = D.airDensity(20, 101.325); check('air density from the ideal gas law at 20 C, 101.325 kPa is 1.204 kg/m3', near(rho, 1.204, 0.002), rho.toFixed(4));
  const q = D.chargePerGrayAir(0.6) * 1e9, qw = q / D.SPR; check('cavity volume to calibration coefficient: 0.6 cm3 gives about 20 nC/Gy (21.3 to air, 18.8 to water)', q > 20 && q < 22.5 && qw > 18 && qw < 20, q.toFixed(2) + ' / ' + qw.toFixed(2)); }

// ---- 2. diodes ----
check('diode sensitivity falls with accumulated dose, the p-type less than the n-type', D.diodeDamage(5, D.DIODES.n) < D.diodeDamage(5, D.DIODES.p) && D.diodeDamage(5, D.DIODES.p) < 1);
check('diode sensitivity rises with dose per pulse', D.diodePulse(2, D.DIODES.n) > D.diodePulse(0.2, D.DIODES.n) && D.diodePulse(0, D.DIODES.n) === 1);
{ const ref = D.diodeSetup({ ssd: 100, fs: 10, wedge: 'none', angle: 0, diode: 'p', kGy: 2 }), near_ = D.diodeSetup({ ssd: 80, fs: 10, wedge: 'none', angle: 0, diode: 'p', kGy: 2 }), ang = D.diodeSetup({ ssd: 100, fs: 10, wedge: 'none', angle: 40, diode: 'p', kGy: 2 });
  check('diode set-up: shorter SSD gives more dose per pulse and a higher sensitivity; oblique incidence lowers it', near_.dpp > ref.dpp && near_.sens > ref.sens && ang.sens < ref.sens, near_.sens.toFixed(4) + ' ' + ang.sens.toFixed(4)); }
check('diode energy response: unshielded over-reads at low energy and a tungsten filter reduces that', D.diodeEnergy(0.05, 0) > 3 && D.diodeEnergy(0.1, 100) < D.diodeEnergy(0.1, 0), D.diodeEnergy(0.05, 0).toFixed(2) + ' ' + D.diodeEnergy(0.1, 0).toFixed(2) + ' ' + D.diodeEnergy(0.1, 100).toFixed(2));

// ---- 3. TLD and OSL ----
{ const pk = D.tlPeaks(), betas = [1, 2, 5, 10, 20];
  for (const p of [pk[3], pk[4]]) { const t = betas.map(b => D.tlPeakTemp(p.E, p.s, b)); check('peak ' + p.no + ': glow-peak temperature rises with heating rate', t.every((x, i) => i === 0 || x > t[i - 1]), t.map(x => x.toFixed(1)).join(' ')); }
  check('peak 5 sits at its target, 210 C at 1 K/s, within 0.5 C', near(D.tlPeakTemp(pk[4].E, pk[4].s, 1), 210, 0.5), D.tlPeakTemp(pk[4].E, pk[4].s, 1).toFixed(2));
  check('peak half-lives at 20 C match the targets within 1%', pk.every(p => near(D.trapHalfLife(p, 20) / p.half, 1, 0.01)));
  const g = betas.slice(0, 3).map(b => D.glowCurve({ beta: b }).peakT); check('the highest point of the whole glow curve rises with heating rate (1, 5, 10 K/s)', g[0] < g[1] && g[1] < g[2], g.join(' '));
  const a = D.glowCurve({ beta: 5 }), b = D.glowCurve({ beta: 5, store: 365 * 86400, storeT: 20 }), c = D.glowCurve({ beta: 5, preT: 100, preTime: 600 });
  check('one year of storage removes the shallow peaks 1 and 2 and leaves most of peak 5', b.left[1] / a.left[1] < 1e-3 && b.left[4] / a.left[4] > 0.99, (b.left[4] / a.left[4]).toFixed(4));
  check('a 100 C, 10 min pre-heat removes peaks 1 and 2 and leaves more than 95% of peaks 4 and 5', c.left[0] / a.left[0] < 1e-3 && c.left[1] / a.left[1] < 0.01 && c.main / a.main > 0.95, (c.main / a.main).toFixed(4));
  // integrated light is conserved by the ramp
  const sum = a.parts.map((y, i) => y.reduce((s, v) => s + v, 0) * 0.5 / 5), tot = sum.reduce((s, v) => s + v, 0), left = a.left.reduce((s, v) => s + v, 0);
  check('Randall-Wilkins: the area under the curve equals the trapped charge (within 2%)', near(tot / left, 1, 0.02), (tot / left).toFixed(4)); }
{ const r = D.rng(3), sens = D.tlBatch(5, 12, 0.04); const reps = 4, reads = []; for (let k = 0; k < reps; k++) reads.push(sens.map(s => D.tlRead(s, 1, r)));
  const m = sens.map((s, i) => D.mean(reads.map(x => x[i]))), ecc = D.tlEcc(m), N = D.mean(m), meas = sens.map(s => D.tlRead(s, 2, r));
  const raw = meas.map(v => v / N), cor = meas.map((v, i) => v * ecc[i] / N);
  check('element correction coefficients cut the chip-to-chip spread of a measurement', D.sd(cor) < D.sd(raw) * 0.6, (100 * D.sd(raw) / D.mean(raw)).toFixed(2) + '% to ' + (100 * D.sd(cor) / D.mean(cor)).toFixed(2) + '%'); }
check('TLD supralinearity: about linear at 1 Gy, clearly supralinear at 100 Gy', near(D.tlSupra(1) / D.tlSupra(1e-6), 1, 0.03) && D.tlSupra(100) / D.tlSupra(1e-6) > 2);
check('OSL: n read-outs leave (1 - f)^n; bleaching falls monotonically and leaves a deep-trap residual', near(D.oslAfterReads(100, 0.003), Math.pow(0.997, 100), 1e-12) && D.oslBleach(1e5, D.OSLP) > 0.0099 && D.oslBleach(100, D.OSLP) < D.oslBleach(10, D.OSLP));

// ---- 4. film ----
{ const ch = D.FILM.red, doses = D.FILM_SETS.b, X = doses.map(d => D.filmX(d, ch)), f = D.fitRational(doses, X);
  check('film: noise-free rational fit recovers a, b and c (a = ' + ch.a + ', b = ' + ((1 - ch.a) * ch.C).toFixed(3) + ', c = ' + (-ch.C) + ')', near(f.a, ch.a, 1e-4) && near(f.b, (1 - ch.a) * ch.C, 1e-3) && near(f.c, -ch.C, 1e-3), 'a ' + f.a.toFixed(5) + ' b ' + f.b.toFixed(4) + ' c ' + f.c.toFixed(4));
  for (const k of ['green', 'blue']) { const g = D.FILM[k], f2 = D.fitRational(doses, doses.map(d => D.filmX(d, g))); check('film: noise-free fit recovers the ' + k + ' channel', near(f2.a, g.a, 1e-3) && near(f2.c, -g.C, 0.02), 'a ' + f2.a.toFixed(4) + ' c ' + f2.c.toFixed(3)); }
  const n = D.filmCalSim(doses, ch, D.rng(9), 0.002, 1), fn = D.fitRational(n.doses, n.X);
  check('film: with 0.2% scanner noise the fitted curve returns the dose to 0.15 Gy rms over 0.5 to 10 Gy', Math.sqrt([0.5, 1, 2, 4, 6, 8, 10].map(d => Math.pow(fn.dose(D.filmX(d, ch)) - d, 2)).reduce((s, v) => s + v, 0) / 7) < 0.15, 'a ' + fn.a.toFixed(3) + ' c ' + fn.c.toFixed(2));
  const od = [0.02, 0.05, 0.1, 0.15, 0.2, 0.3, 0.4, 0.5], P = 6, Q = 25, nn = 2.4, dd = od.map(u => P * u + Q * Math.pow(u, nn)), fp = D.fitPower(od, dd);
  check('film: the power-law fit recovers its own generating p, q, n', near(fp.p, P, 0.05) && near(fp.q, Q, 0.5) && near(fp.n, nn, 0.02), 'p ' + fp.p.toFixed(3) + ' q ' + fp.q.toFixed(2) + ' n ' + fp.n.toFixed(3));
  const e1 = D.filmEstimate(4, D.FILM_SETS.b, ch, 60, 1, 0.004, 1), e3 = D.filmEstimate(4, D.FILM_SETS.b, ch, 60, 1, 0.004, 3);
  check('film: unknown-dose estimate is unbiased and its uncertainty falls with more scans per piece', near(e1.mean, 4, 3 * e1.sd / Math.sqrt(60) + 0.01) && e3.sd < e1.sd, e1.mean.toFixed(3) + ' +/- ' + e1.sd.toFixed(3) + '; three scans ' + e3.sd.toFixed(3));
  const u = [0.5, 2, 8, 30].map(d => [D.filmRelUnc(d, D.FILM.red), D.filmRelUnc(d, D.FILM.blue)]);
  check('film channels: red resolves low dose better and blue high dose better', u[0][0] < u[0][1] && u[3][1] < u[3][0], 'at 0.5 Gy red ' + (100 * u[0][0]).toFixed(1) + '% blue ' + (100 * u[0][1]).toFixed(1) + '%; at 30 Gy red ' + (100 * u[3][0]).toFixed(1) + '% blue ' + (100 * u[3][1]).toFixed(1) + '%');
  check('film lateral response: error is zero on the axis and grows with distance and with dose', near(D.filmApparent(2, 0, ch), 2, 1e-9) && D.filmApparent(2, 10, ch) > D.filmApparent(2, 5, ch) && D.filmApparent(2, 5, ch) > 2 && Math.abs(D.filmApparent(8, 8, ch) / 8 - 1) > Math.abs(D.filmApparent(1, 8, ch) / 1 - 1));
  check('film growth: the scan at 24 h is the reference; an earlier scan reads low', near(D.filmGrowthDose(2, 24, ch) / 2, 1, 1e-9) && D.filmGrowthDose(2, 2, ch) < 2); }

// ---- 5. solid state and others ----
{ const p = D.MOSFETS.std; check('MOSFET: shift inverts to dose, slope falls with accumulated dose', near(D.mosfetDose(D.mosfetShift(1234, p.s0, p.vSat), p.s0, p.vSat), 1234, 1e-6) && D.mosfetSlope(5000, p.s0, p.vSat) < D.mosfetSlope(0, p.s0, p.vSat)); }
{ const m1 = D.scintLight(1, 0), m2 = D.scintLight(1, 25), c = D.scintCalibrate(m1, m2, 1), m = D.scintLight(1, 12), est = c[0] * m[0] + c[1] * m[1];
  check('scintillator: two-band method removes the Cerenkov signal exactly without noise; blue alone over-reads', near(est, 1, 1e-9) && m[0] > 1.1, 'blue alone ' + m[0].toFixed(3) + ', two-band ' + est.toFixed(6)); }
{ const amp = d => { let hi = -1e9, lo = 1e9; for (let b = -3; b <= 3; b += 0.01) { const v = D.eprSpectrum(b, d); hi = Math.max(hi, v); lo = Math.min(lo, v); } return hi - lo; };
  check('alanine EPR amplitude is proportional to dose', near(amp(40) / amp(10), 4, 1e-9)); }
check('gel: the 20 to 80% edge width grows as the square root of time', near(D.gelWidth(4, 1.5) / D.gelWidth(1, 1.5), 2, 1e-6), D.gelWidth(1, 1.5).toFixed(2) + ' mm at 1 h');
check('erf(0.5) = 0.5205', near(D.erf(0.5), 0.5205, 1e-4));

// ---- 6. absolute standards ----
{ const w = D.calRise(1, 4181) * 1000, w4 = D.calRise(1, 4205) * 1000; check('calorimetry: 1 Gy in water warms it by about 0.24 mK (computed from c)', near(w, 0.24, 0.005), w.toFixed(4) + ' mK at 4181, ' + w4.toFixed(4) + ' mK at 4205 J/(kg K)'); }
check('calorimetry: graphite warms about six times as much per gray as water', near(D.calRise(1, 710) / D.calRise(1, 4182), 5.89, 0.05));
{ const tr = D.calTrace({ rate: 2 / 60, tOn: 60, c: 4205, drift: 5e-6, noise: 0, tau: 1e9, pre: 90, post: 120 }, D.rng(1)), an = D.calAnalyse(tr, 5); check('calorimeter analysis: the extrapolated rise equals D/c with drift and no heat loss', near(an.rise / (2 / 4205), 1, 1e-3), (an.rise * 1000).toFixed(4) + ' mK against ' + (2 / 4205 * 1000).toFixed(4));
  const tr2 = D.calTrace({ rate: 2 / 60, tOn: 60, c: 4205, drift: 5e-6, noise: 0, tau: 400, pre: 90, post: 120 }, D.rng(1)), an2 = D.calAnalyse(tr2, 5); check('calorimeter analysis with heat loss (tau 400 s) reads 0.5 to 3% low, as the page says (about 2%)', an2.rise / (2 / 4205) < 0.995 && an2.rise / (2 / 4205) > 0.97, (an2.rise / (2 / 4205)).toFixed(4));
  const tr3 = D.calTrace({ rate: 2 / 60, tOn: 60, c: 4205, heatDefect: 0.005, tau: 1e9, pre: 90, post: 120 }, D.rng(1)), an3 = D.calAnalyse(tr3, 5); check('a heat defect of 0.5% lowers the rise by 0.5%', near(an3.rise / an.rise, 0.995, 2e-3)); }
{ const G = 15.5 / (100 * 1.602176634e-19 * 6.02214076e23), od = D.frickeOD(40, G, 2200, 1, 1.024); check('Fricke: 40 Gy with G = 15.5 per 100 eV, eps = 2200 gives an absorbance change of about 0.14', near(od, 0.145, 0.005), od.toFixed(4)); }
{ const A = 7.85e-5, L = 0.1, rho = D.airDensity(20, 101.325), Q = 1 * rho * A * L / D.W_E, K = D.facKerma(Q, A, L, 20, 101.325, 0, 1); check('free-air chamber: the charge made by 1 Gy in the collecting volume returns 1 Gy', near(K, 1, 1e-9), K.toFixed(9)); }
{ const t = D.comptonTmax(1.25), r = D.rangeInAir(t); check('Compton electron from 1.25 MeV: T max = 1.04 MeV, range in air is metres (engine tables)', near(t, 1.0386, 0.01) && r > 300 && r < 500, t.toFixed(3) + ' MeV, ' + r.toFixed(0) + ' cm'); }
check('quadrature of the calibration chain (0.3, 0.3, 0.4, 0.6, 0.5, 0.3) is 1.0%', near(D.quadrature([0.3, 0.3, 0.4, 0.6, 0.5, 0.3]), 1.0, 0.02), D.quadrature([0.3, 0.3, 0.4, 0.6, 0.5, 0.3]).toFixed(3));

// ---- the pages ----
const ids = { ion: ['sat', 'jaffe', 'pol', 'ktp', 'vol'], diode: ['char', 'invivo'], tl: ['glow', 'batch', 'supra', 'osl'], film: ['cal', 'chan', 'lat', 'grow', 'unk', 'rad'], solid: ['diamond', 'mosfet', 'scint', 'alanine', 'gel'], std: ['cal', 'fa', 'fricke', 'chain'], cmp: ['matrix', 'choose'] };
let walk = 0, errs = [];
const guard = (what, fn) => { try { fn(); } catch (e) { errs.push(what + ': ' + (e && e.message)); } };
for (const tab of Object.keys(ids)) for (const ex of ids[tab]) {
  guard(tab + '/' + ex, () => { app.visit('detectors'); app.click('#det-tab-' + tab); app.click('#det-' + tab + '-exp-' + ex); walk++; });
}
check('every experiment page builds without an error (' + walk + ' pages)', errs.length === 0 && walk === 28, errs.join(' | '));
const presets = ['saturation', 'jaffe', 'polarity', 'diode', 'tld', 'osl', 'film', 'mosfet', 'calorimeter', 'choose'];
{ const bad = []; for (const p of presets) guard('preset ' + p, () => { app.visit('detectors-' + p); if (!app.text('#view') && !app.text('.wrap')) bad.push(p); }); check('all ten presets open', bad.length === 0 && errs.length === 0, bad.join(',') + errs.join('|')); }
// every experiment is a set-up of its own: in the switcher, reached by its address, with a picture; its button and its tab write the address
{ const link = BL.link; let wrote = ''; BL.link = (r, name) => { if (link(r, name) !== false) wrote = r; }; const hash = () => wrote, X = BL.detectorsLab.experiments, set = BL.PRESETS.detectors || [], bad = [];
  check('each of the ' + X.length + ' experiments is a set-up with a title and a group', X.length === 31 && new Set(X.map(x => x.arg)).size === 31 && X.every(x => set.some(p => p.id === x.arg && p.title && p.group)));
  for (const x of X) guard('address ' + x.arg, () => {
    app.visit('detectors-' + x.arg); app.pump(3);
    const tab = app.$('#det-tab [aria-selected="true"]'), b = app.$('#det-' + x.tab + '-exp-' + x.id), body = app.$('.wb-stage-body'), pics = body ? body.querySelectorAll('canvas').length : 0;
    if (!tab || tab.id !== 'det-tab-' + x.tab || !b || b.getAttribute('aria-pressed') !== 'true' && b.getAttribute('aria-checked') !== 'true' || (x.surface ? pics > 0 : pics < 1)) bad.push(x.arg + ' ' + pics + ' ' + (tab && tab.id));
  });
  check('each address opens its experiment with its tab and button marked and a picture on the stage (none on the two comparison sheets)', !bad.length, bad.join('; '));
  { // the experiments open in place, one after another: "changed" stays with the one that was changed
    const mark = () => { const c = app.$('.setup-changed'); return !!c && !c.hidden; }, to = id => { app.click('#det-ion-exp-' + id); app.pump(6); return mark(); };
    history.state = { bl: 99 }; app.visit('detectors-saturation'); app.pump(6); const was = app.$('#det-ion-chamber').value, a = mark(); app.fire('#det-ion-chamber', 'keydown', { key: 'ArrowDown' }); app.input('#det-ion-chamber', 'small'); app.pump(6);
    const b = mark(), other = to('jaffe'), back = to('sat'), again = to('jaffe'); check('the changed mark stays with the experiment that was changed, and is not on the one opened beside it', was !== 'small' && !a && b && !other && back && !again, [was, a, b, other, back, again].join(', '));
    to('sat'); app.input('#det-ion-chamber', was); app.pump(6); history.state = null; }
  app.visit('detectors-saturation'); app.pump(2); app.click('#det-ion-exp-ktp'); app.pump(2); check('an experiment button writes the address', hash() === 'detectors-ktp', hash());
  app.click('#det-tab-film'); app.pump(2); check('a tab writes the address', (X.find(x => 'detectors-' + x.arg === hash()) || {}).tab === 'film', hash()); }
BL.views.detectors.leave && guard('leave', () => BL.views.detectors.leave());
// drive the controls
errs = [];
guard('ion', () => { app.visit('detectors-jaffe'); app.click('#det-jf-all'); app.click('#det-jf-v300'); app.click('#det-jf-v150'); app.click('#det-jf-v100'); app.input('#det-ion-dpp', '3'); app.click('#det-jf-all'); app.click('#det-jf-clear'); app.click('#det-ion-beam-cont'); app.click('#det-jf-all'); });
guard('pol', () => { app.visit('detectors-polarity'); app.click('#det-pol-pos'); app.click('#det-pol-neg'); app.input('#det-pol-ans', '1.001'); app.click('#det-pol-check'); app.click('#det-leak-read'); app.click('#det-stem-long'); app.click('#det-stem-short'); });
guard('diode', () => { app.visit('detectors-diode'); app.click('#det-iv-ref'); app.click('#det-iv-ref'); app.input('#det-iv-ssd', '90'); app.click('#det-iv-read'); app.input('#det-iv-ssd', '100'); app.input('#det-iv-fs', '15'); app.click('#det-iv-read'); app.input('#det-iv-fs', '10'); app.input('#det-iv-angle', '20'); app.click('#det-iv-read'); app.click('#det-iv-pat'); });
guard('tld', () => { app.visit('detectors-tld'); app.click('#det-tl-beta-10'); app.input('#det-tl-store', '30'); app.click('#det-tl-exp-batch'); app.click('#det-tl-cal'); app.click('#det-tl-cal'); app.click('#det-tl-meas'); app.click('#det-tl-reveal'); app.click('#det-tl-exp-osl'); app.click('#det-osl-read'); app.click('#det-osl-read'); });
guard('film', () => { app.visit('detectors-film'); app.click('#det-film-run'); app.click('#det-film-fit-power'); app.click('#det-film-ch-green'); app.click('#det-film-run'); app.click('#det-film-exp-unk'); app.click('#det-unk-run'); app.click('#det-unk-show'); });
guard('solid', () => { app.visit('detectors-mosfet'); app.click('#det-mos-100'); app.click('#det-mos-500'); app.click('#det-mos-bias-hi'); app.click('#det-mos-100'); app.click('#det-solid-exp-alanine'); app.click('#det-ala-add'); app.click('#det-ala-add'); });
guard('std', () => { app.visit('detectors-calorimeter'); app.click('#det-cal-run'); app.input('#det-cal-hd', '0.5'); app.click('#det-cal-run'); app.input('#det-cal-medium', 'gr'); app.click('#det-cal-run'); });
guard('choose', () => { app.visit('detectors-choose'); app.input('#det-ch-s1', 'Plastic scintillator'); app.input('#det-ch-s2', 'Farmer-type ion chamber'); });
check('buttons, inputs and selects in every experiment run without an error', errs.length === 0, errs.join(' | '));
check('scenario answers are scored (scintillator 2, Farmer chamber in the build-up region 0)', /Score 2 of 12/.test(app.text('#det-score') || ''), app.text('#det-score'));
check('no errors were logged by the views', mine().length === 0, mine().map(e => e.file + ': ' + (e.error && e.error.message)).join('; '));
// the main action of the saturation page: the box in the dock follows, and the page never leaves the box's range
{ BL.store.set('detectors', {}); app.visit('detectors-saturation'); app.pump(2); const V = () => app.$('#det-ion-v').value, seen = [V()];
  check('the saturation page has one main action, which lowers the voltage', app.document.querySelectorAll('.wb-toolbar .btn.primary').length === 1 && app.text('#det-ion-half') === 'Halve the voltage', app.text('#det-ion-half'));
  for (let i = 0; i < 4; i++) { app.click('#det-ion-half'); app.pump(1); seen.push(V()); }
  check('the voltage halves down to the end of its range and then goes back to 300 V', seen.join(' ') === '300 150 75 38 300', seen.join(' '));
  check('the status line says the correction at the voltage in use', app.text('.wb-statusline').includes('At 300') && app.text('.wb-statusline').includes('1.0051'), app.text('.wb-statusline')); }
{ const bad = []; for (const x of BL.detectorsLab.experiments.filter(x => x.id !== 'own' && !x.surface)) { app.visit('detectors-' + x.arg); app.pump(1); const t = app.text('.wb-statusline .txt') || ''; if (t.length < 20 || /undefined|NaN| {2}|^\s*[a-z]/.test(t)) bad.push(x.arg + ': ' + t); }
  check('every experiment says in one sentence what its first view shows or what to do first', !bad.length, bad.join(' | ')); }
{ app.visit('detectors-saturation'); app.pump(2); const syms = Array.from(app.document.querySelectorAll('.wb-tiles .ui-tile-label .sym')).map(e => e.textContent);
  check('symbols and units in the labels of the read-outs keep their own letters', ['u', '300 V', 'f'].every(s => syms.includes(s)), syms.join(', ')); }
{ app.visit('detectors-diode'); app.pump(2); app.click('#det-iv-clear'); app.pump(1); const lead = () => app.text('#det-out-1'); const none = lead(); app.click('#det-iv-ref'); app.pump(1);
  check('no product of the factors is shown before one of them is measured', /–/.test(none) && /–/.test(lead()) && /4 of 4 not measured/.test(lead()), none + ' | ' + lead()); }
check('the last pages logged no errors', mine().length === 0, mine().map(e => e.file + ': ' + (e.error && e.error.message)).join('; '));
console.log(fails ? '\n' + fails + ' of ' + checks + ' checks FAILED' : '\nall ' + checks + ' checks passed');
process.exit(fails ? 1 : 0);
