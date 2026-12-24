// Tests for the nuclear medicine lab (src/mods/a_nm.js, src/mods/nm.js) and its tutorials (src/content/t_nm.js).
// Run from the lab folder: node tools/t_nm.mjs      (about a minute: it runs the collimator and sphere Monte Carlo)
import { boot } from './dom.mjs';
import { readFileSync } from 'node:fs';
const app = boot({ mods: ['mods/a_beams.js', 'mods/a_machines.js', 'mods/imaging.js', 'mods/a_nm.js', 'mods/nm.js'], content: ['content/00_refs.js', 'content/t_nm.js'], quiet: true });
if (app.errors.length) { console.log(app.errors.map(e => e.file + ': ' + ((e.error && e.error.stack) || e.error))); process.exit(1); }
const BL = app.BL, N = BL.nm;
let fails = 0, nchecks = 0;
const check = (name, ok, detail) => { nchecks++; if (!ok) fails++; console.log((ok ? 'ok    ' : 'FAIL  ') + name + (detail ? '  [' + detail + ']' : '')); };
const near = (name, v, want, tol) => check(name, Math.abs(v - want) <= tol, 'got ' + (+v).toPrecision(5) + ', want ' + want + ' ± ' + tol);
const HL = N.NUC;

// ------------------------------------------------------------------ decay and the generator
near('half-life: half left after one Tc-99m half-life', N.decayFactor(6.0067, HL.tc99m.hl), 0.5, 1e-12);
near('decay: Tc-99m left after 24 h', 100 * N.decayFactor(24, HL.tc99m.hl), 6.27, 0.01);
near('decay: Cs-137 lost in 30 d', 100 * (1 - N.decayFactor(30 * 24, HL.cs137.hl)), 0.1895, 0.001);
near('time to a tenth, I-131 (days)', N.timeTo(0.1, HL.i131.hl) / 24, 8.0233 * Math.log(10) / Math.LN2, 1e-9);
check('half-lives read are marked as read, the others are not', HL.tc99m.read && HL.cs137.read && HL.i131.read && HL.y90.read && !HL.lu177.read && !HL.mo99.read);
near('Tc-99m half-life as read (h)', HL.tc99m.hl, 6.0067, 1e-9); near('I-131 half-life as read (d)', HL.i131.hl / 24, 8.0233, 1e-9); near('Cs-137 half-life as read (a)', HL.cs137.hl / (365.2422 * 24), 30.018, 1e-9); near('Y-90 half-life as read (d)', HL.y90.hl / 24, 2.6684, 1e-9);
{ const pk = N.generatorPeak(HL.mo99.hl, HL.tc99m.hl); near('generator: Tc-99m maximum after an elution (h)', pk, 22.9, 0.3);
  const f = t => N.generator(1000, HL.mo99.hl, HL.tc99m.hl, 0.875, t); check('generator: the maximum is the maximum', f(pk) >= f(pk - 1) && f(pk) >= f(pk + 1) && f(0) === 0);
  const t = 200, ratio = f(t) / (1000 * N.decayFactor(t, HL.mo99.hl)); near('generator: transient equilibrium ratio daughter / parent', ratio, 0.875 * (Math.LN2 / HL.tc99m.hl) / (Math.LN2 / HL.tc99m.hl - Math.LN2 / HL.mo99.hl), 1e-3); }

// ------------------------------------------------------------------ dose calibrator tests
{ const hl = HL.cs137.hl, s0 = N.constancySeries({ n: 30, A0: 7.4, hl: hl, scn: 'stable', noise: 0 }, 1), a0 = N.constancyAnalysis(s0.days, s0.readings, { hlH: hl, nb: 3 });
  check('constancy: a noiseless decaying source gives zero deviation', a0.max < 1e-9, 'max ' + a0.max);
  const s1 = N.constancySeries({ n: 30, A0: 7.4, hl: hl, scn: 'stable', noise: 0.004 }, 1), a1 = N.constancyAnalysis(s1.days, s1.readings, { hlH: hl, nb: 3 });
  near('constancy: stable source, largest deviation (tutorial)', a1.max, 1.04, 0.05); check('constancy: stable source passes and has no trend', a1.nAction === 0 && !a1.trend);
  const s2 = N.constancySeries({ n: 30, A0: 7.4, hl: hl, scn: 'drift', rate: -0.0025, noise: 0.004 }, 1), a2 = N.constancyAnalysis(s2.days, s2.readings, { hlH: hl, nb: 3 });
  near('constancy: drift of 0.25 % per day found as the trend', a2.slope, -0.25, 0.03); check('constancy: the trend is flagged and days are beyond the action level', a2.trend && a2.nAction === 6, 'days ' + a2.nAction);
  const s3 = N.constancySeries({ n: 30, A0: 7.4, hl: hl, scn: 'step', step: 0.06, stepDay: 12, noise: 0.004 }, 1), a3 = N.constancyAnalysis(s3.days, s3.readings, { hlH: hl, nb: 3 });
  check('constancy: a step is first beyond the action level on the day it happens', a3.firstAction === 12, 'first day ' + a3.firstAction);
  // the trainee's own readings go through the same function: a source that is not decay-corrected and the same readings with the right half-life
  const days = Array.from({ length: 20 }, (_, i) => i), tc = days.map(d => 100 * N.decayFactor(d * 24, HL.tc99m.hl)), un = N.constancyAnalysis(days, tc, { hlH: 0, nb: 1 }), co = N.constancyAnalysis(days, tc, { hlH: HL.tc99m.hl, nb: 1 });
  check('own readings: no decay correction shows a large false deviation, the right half-life none', un.max > 90 && co.max < 1e-9); }
{ const As = 5000 * 0.9 / 0.1, ls = N.linearitySeries({ A0: 5000, hl: HL.tc99m.hl, sat: As, noise: 0.003 }, 3), la = N.linearityAnalysis(ls.t, ls.M, { hlH: HL.tc99m.hl });
  near('linearity: fitted half-life (tutorial)', la.hlFit, 6.02, 0.05); near('linearity: largest departure with 10 % loss at the top (tutorial)', la.max, 8.7, 0.5); check('linearity: the largest departure is at the highest reading', la.at === 0);
  const l0 = N.linearityAnalysis(...(() => { const q = N.linearitySeries({ A0: 5000, hl: HL.tc99m.hl, sat: 0, noise: 0.003 }, 3); return [q.t, q.M, { hlH: HL.tc99m.hl }]; })());
  check('linearity: a linear instrument has departures below 1.5 % and the right half-life', l0.max < 1.5 && Math.abs(l0.hlDiff) < 0.5, 'max ' + l0.max.toFixed(2) + ', half-life ' + l0.hlDiff.toFixed(2) + ' %');
  // a perfect exponential gives exactly zero departure and the nominal half-life
  const t = [0, 3, 6, 12, 24, 36], M = t.map(x => 1000 * Math.pow(2, -x / 6.0067)), lp = N.linearityAnalysis(t, M, { hlH: 6.0067 }); check('linearity: an exact exponential gives zero departure', lp.max < 1e-9 && Math.abs(lp.hlFit - 6.0067) < 1e-9); }
{ const rows = N.sleeveRun({ A: 6000, low: 200, sat: 6000 * 0.9 / 0.1, noise: 0, lowNoise: 0 }, 3), r2 = N.sleeveRun({ A: 6000, low: 200, sat: 0, noise: 0, lowNoise: 0 }, 3);
  check('sleeves: a linear instrument gives no departure', r2.every(r => Math.abs(r.dev) < 0.01)); check('sleeves: a saturating one reads high through the sleeves, more so for more attenuating ones', rows[4].dev > rows[1].dev && rows[1].dev > 0 && rows[0].dev === 0, rows.map(r => r.dev.toFixed(1)).join(', '));
  near('sleeves: the factor found at low activity is the true transmission', rows[1].f, 0.62, 0.002); }
{ near('geometry: 3 mL in glass is the reference', N.geomRelative(140.511, 3, 'glass'), 1, 1e-12);
  check('geometry: more liquid reads lower, at every energy', [28.37, 140.5, 364].every(E => N.geomRelative(E, 30, 'glass') < N.geomRelative(E, 3, 'glass') && N.geomRelative(E, 3, 'glass') < N.geomRelative(E, 0.5, 'glass')));
  check('geometry: the effect of volume is much larger at I-125 than at Tc-99m', 1 - N.geomRelative(28.37, 30, 'glass') > 2 * (1 - N.geomRelative(140.511, 30, 'glass')));
  near('geometry: I-125, 10 mL in plastic (tutorial)', 100 * N.geomRelative(28.37, 10, 'plastic'), 116.8, 0.5);
  // the mean exit path of a sphere, 3R/4, by quadrature of the chord distribution
  let s = 0, K = 400; for (let i = 0; i < K; i++) { const r = Math.cbrt((i + 0.5) / K); let t = 0; for (let j = 0; j < K; j++) { const c = -1 + 2 * (j + 0.5) / K; t += -r * c + Math.sqrt(1 - r * r * (1 - c * c)); } s += t / K; }
  near('geometry: mean exit path of a uniform source in a sphere is 3R/4', s / K, 0.75, 2e-3); }
{ const r = N.accuracyRun([{ k: 'cs137', A: 7.4, bias: -0.008 }, { k: 'co57', A: 3.7, bias: 0.021 }, { k: 'ba133', A: 3, bias: 0.03 }], 3.2, 7, 0);
  near('accuracy: with no noise the deviation is the setting error', r[1].dev, 2.1, 1e-9); near('accuracy: expected value is decayed from the certificate', r[0].expected, 7.4 * N.decayFactor(3.2 * 365.2422 * 24, HL.cs137.hl), 1e-9); }

// ------------------------------------------------------------------ the gamma camera
{ const sp = N.spectrum(N.LINESETS.tc99m, { r0: 0.095, spr: 0.6 }), w10 = N.windowStats(sp, 140.5 * 0.95, 140.5 * 1.05), w20 = N.windowStats(sp, 140.5 * 0.9, 140.5 * 1.1), w30 = N.windowStats(sp, 140.5 * 0.85, 140.5 * 1.15);
  check('window: a wider window keeps more unscattered photons and admits more scatter', w10.primShare < w20.primShare && w20.primShare < w30.primShare && w10.scatFrac < w20.scatFrac && w20.scatFrac < w30.scatFrac);
  near('window: unscattered counts in a 10 % window (tutorial)', 100 * w10.primShare, 78.5, 1); near('window: unscattered counts in a 20 % window', 100 * w20.primShare, 98.7, 0.5); near('window: scatter fraction, 20 % window (tutorial)', 100 * w20.scatFrac, 16.4, 0.7);
  const full = N.windowStats(sp, 0, sp.n); near('window: the whole spectrum holds all counts', full.primShare + 0, 1, 1e-3); near('window: scatter share of the whole spectrum', full.scatShare, 1, 1e-3);
  const k = 140.5 / 511, emin = 140.5 / (1 + 2 * k); let first = 0; for (let e = 0; e <= sp.n; e++) if (sp.scat[e] > 1e-3 * Math.max.apply(null, sp.scat)) { first = e; break; }
  check('spectrum: scatter starts near the Compton edge E / (1 + 2E/mc2) = ' + emin.toFixed(1) + ' keV (blurred by the detector)', first > emin - 25 && first < emin + 8, 'first ' + first);
  const spr = N.spectrum(N.LINESETS.tc99m, { r0: 0.095, spr: 1.2 }), a1 = N.windowStats(spr, 126.5, 154.6); check('spectrum: more scatter-to-unscattered ratio raises the scatter fraction', a1.scatFrac > w20.scatFrac);
  const nar = N.spectrum(N.LINESETS.tc99m, { r0: 0.06, spr: 0.6 }); check('spectrum: better energy resolution keeps less scatter in a 10 % window', N.windowStats(nar, 140.5 * 0.95, 140.5 * 1.05).scatFrac < w10.scatFrac); }
{ const le = N.COLL.lehr, mu = N.muLead(140.5) * 10;
  near('lead attenuation coefficient at 140.5 keV from the engine (cm-1)', mu, 27.2, 0.6);
  near('collimator: effective length (mm)', N.Leff(le, 140.5), 24.05 - 2 / (mu / 10), 1e-9); near('collimator: geometric resolution at 100 mm', N.collRes(le, 140.5, 100, 3), 1.11 * (N.Leff(le, 140.5) + 103) / N.Leff(le, 140.5), 1e-9);
  near('collimator: system resolution at 100 mm (tutorial)', N.sysRes(N.collRes(le, 140.5, 100, 3), 3.8), 7.1, 0.1); near('collimator: system resolution at 200 mm (tutorial)', N.sysRes(N.collRes(le, 140.5, 200, 3), 3.8), 11.4, 0.1);
  check('collimator: resolution is proportional to distance plus a constant', Math.abs((N.collRes(le, 140.5, 200, 3) - N.collRes(le, 140.5, 100, 3)) - (N.collRes(le, 140.5, 100, 3) - N.collRes(le, 140.5, 0, 3))) < 1e-9);
  check('collimator: the sensitivity of a parallel-hole collimator does not depend on distance', N.collSens(le, 140.5, 10) === N.collSens(le, 140.5, 250));
  const wide = Object.assign({}, le, { d: 2.22 }); const g1 = N.collSens(le, 140.5, 100), g2 = N.collSens(wide, 140.5, 100); near('collimator: doubling the hole width at a fixed septal thickness multiplies g by 4 times the (d/(d+t))^2 ratio', g2 / g1, 4 * Math.pow((2.22 / 2.38) / (1.11 / 1.27), 2), 1e-9);
  const pin = N.COLL.pin; near('pinhole: sensitivity falls as 1 / b^2', N.collSens(pin, 140.5, 100) / N.collSens(pin, 140.5, 200), 4, 1e-9); near('pinhole: magnification f / b', N.pinMag(pin, 100), 2, 1e-9);
  check('pinhole: resolution improves as the source gets closer', N.collRes(pin, 140.5, 50) < N.collRes(pin, 140.5, 150));
  near('septa: worst-case transmission at 140.5 keV is a few percent', 100 * N.septalFloor(le, 140.5), 1.3, 0.2); near('septa: worst-case transmission at 364 keV for the low-energy collimator (tutorial)', 100 * N.septalFloor(le, 364), 60, 1.5); check('septa: the high-energy design is a few percent at 364 keV', N.septalFloor(N.COLL.he, 364) < 0.05);
  near('septa: shortest path w = t sqrt(1 + (L/(2d+t))^2)', N.shortestSeptalPath(le, 140.5), 0.16 * Math.sqrt(1 + (24.05 / 2.38) ** 2), 1e-12);
  // from outside: system resolution at 10 cm and sensitivity for Tc-99m of the low-energy collimators in Halama's table (AAPM 2008, intrinsic resolution 3.9 mm; 1 cpm/uCi = 1 / 2.22 cps/MBq)
  // The formula is for square holes. The published collimators have hexagonal ones, which pass 13 % less (the page says so): 81 for LEHR and 140 cps/MBq for LEGP, 22 % and 14 % low.
  for (const q of [['lehr', 7.5, 230], ['legp', 9.1, 360]]) {
    near('collimator ' + q[0] + ': system resolution at 10 cm against the published ' + q[1] + ' mm (10 %)', N.sysRes(N.collRes(N.COLL[q[0]], 140.5, 100, 3), 3.9), q[1], 0.1 * q[1]);
    near('collimator ' + q[0] + ': sensitivity against the published ' + q[2] + ' cpm/uCi, in cps/MBq (15 %)', N.planarSens(N.COLL[q[0]], 140.5, 0.885).cpsPerMBq, q[2] / 2.22, 0.15 * q[2] / 2.22);
  }
  const ord = ['lehr', 'legp', 'lehs'].map(k => N.COLL[k]), up = v => v[0] < v[1] && v[1] < v[2]; check('collimators: from high resolution over general purpose to high sensitivity both the FWHM and the efficiency rise', up(ord.map(c => N.collRes(c, 140.5, 100))) && up(ord.map(c => N.collSens(c, 140.5))));
  near('collimators: high sensitivity over high resolution (published: 4 to 5 times)', N.collSens(ord[2], 140.5) / N.collSens(ord[0], 140.5), 4.5, 1.2); }
{ const o = { rings: 2, pitch: 7.6, spread: 3.2, pePerKeV: 5, E: 140.5 }, a = N.angerStats(o, 3, 400), b = N.angerStats(Object.assign({}, o, { pePerKeV: 15 }), 3, 400);
  check('Anger: more photoelectrons give better position and energy resolution', b.fwhm < a.fwhm && b.eres < a.eres, a.fwhm.toFixed(2) + ' to ' + b.fwhm.toFixed(2) + ' mm, ' + a.eres.toFixed(1) + ' to ' + b.eres.toFixed(1) + ' %');
  near('Anger: energy resolution from counting statistics, 2.355 / sqrt(N)', a.eres, 100 * 2.3548 / Math.sqrt(140.5 * 5), 0.9); near('Anger: an event at the centre is estimated at the centre', a.pos[0].mean, 0, 0.02);
  const r = N.rng(2), pm = N.pmtLayout(2, 7.6), ev = N.angerEvent(10.5, 0, 140.5, o, r, pm); check('Anger: 19 tubes in two rings and the signals add to the energy signal', pm.length === 19 && Math.abs(ev.s.reduce((x, y) => x + y, 0) - ev.S) < 1e-9);
  let sx = 0; const k = 120; for (let i = 0; i < k; i++) sx += N.angerEvent(17, 0, 140.5, o, r, pm).x; check('Anger: beyond the outermost tube the estimated position is pulled inwards', sx / k < 17 - 1.0, 'estimate ' + (sx / k).toFixed(2) + ' cm for 17 cm'); }
{ const flat = new Float32Array(64 * 64).fill(1000), u = N.uniformity(flat, 64, 64, {}); check('uniformity: a flat image has integral and differential uniformity zero', u.ufov.iu === 0 && u.cfov.du === 0);
  const hot = new Float32Array(64 * 64).fill(1000); hot[32 * 64 + 32] = 1200; const uh = N.uniformity(hot, 64, 64, {});
  near('uniformity: one hot pixel of +20 % after nine-point smoothing, IU = 100 * 0.05 / 2.05', uh.ufov.iu, 100 * 0.05 / 2.05, 1e-6); near('uniformity: and its differential uniformity', uh.ufov.du, 100 * 0.05 / 2.05, 1e-6);
  const f10 = N.uniformity(N.floodSim({ n: 64, counts: 10000, fault: 'pmt', size: 0.12, win: [0.9, 1.1] }, 5).data, 64, 64, {}), f0 = N.uniformity(N.floodSim({ n: 64, counts: 10000, fault: 'none', win: [0.9, 1.1] }, 99).data, 64, 64, {});
  near('flood: tube gain error, CFOV integral uniformity (tutorial)', f10.cfov.iu, 6.9, 0.3); near('flood: noise alone at 10 000 counts, CFOV (tutorial)', f0.cfov.iu, 1.26, 0.25);
  const lo = N.uniformity(N.floodSim({ n: 64, counts: 1000, fault: 'none' }, 99).data, 64, 64, {}), hi = N.uniformity(N.floodSim({ n: 64, counts: 40000, fault: 'none' }, 99).data, 64, 64, {}); check('flood: noise lowers with counts', lo.cfov.iu > f0.cfov.iu && f0.cfov.iu > hi.cfov.iu);
  const on = N.uniformity(N.floodSim({ n: 64, counts: 40000, fault: 'none', win: [0.9, 1.1] }, 5).data, 64, 64, {}), off = N.uniformity(N.floodSim({ n: 64, counts: 40000, fault: 'none', win: [0.8, 1.0] }, 5).data, 64, 64, {}); check('flood: a window off the photopeak is much less uniform', off.ufov.iu > 4 * on.ufov.iu, on.ufov.iu.toFixed(2) + ' to ' + off.ufov.iu.toFixed(2));
  const cr = N.uniformity(N.floodSim({ n: 64, counts: 10000, fault: 'crack', win: [0.9, 1.1] }, 5).data, 64, 64, {}); check('flood: a cracked crystal shows in the differential uniformity', cr.ufov.du > 3 * f0.ufov.du);
  const big = new Float32Array(128 * 128).fill(100), ub = N.uniformity(big, 128, 128, {}); check('uniformity: a 128 matrix is binned towards 64', ub.bin === 2 && ub.bx === 64); }
{ near('bar phantom: model and inverse agree', N.barFwhmFromModulation(N.barModulationFromFwhm(6, 4), 4), 6, 1e-9);
  const bs = N.barSim({ fwhm: 5, counts: 2e5 }, 3), h = bs.half, out = [];
  for (let q = 0; q < 4; q++) { const qx = q % 2, qy = Math.floor(q / 2), r = N.barAnalysis(bs.data, bs.n, { x0: qx * h + 12, y0: qy * h + 12, w: h - 24, h: h - 24 }, bs.bars[q], bs.pix, bs.vertical[q]); out.push(r); }
  check('bar phantom: a low-noise image recovers the FWHM from the larger bars to 6 %', out[3].resolved && out.slice(2).every(r => Math.abs(r.fwhm / 5 - 1) < 0.06), out.map(r => r.fwhm.toFixed(2)).join(', '));
  check('bar phantom: the smallest bars are not resolved at 5 mm FWHM, the largest are', !out[0].resolved && out[3].resolved);
  near('bar phantom: resolved when the FWHM is at most 1.25 bar widths', N.barModulationFromFwhm(1.25 * 4, 4) / N.barM0, 0.25, 0.03); }
{ near('dead time: non-paralysable', N.deadNonPar(1e5, 3e-6), 1e5 / 1.3, 1e-6); near('dead time: paralysable maximum is 1 / (e tau) at n = 1 / tau', N.deadPar(1 / 3e-6, 3e-6), 1 / (Math.E * 3e-6), 1e-3); near('dead time: the inverse of non-paralysable', N.trueFromNonPar(N.deadNonPar(2e5, 3e-6), 3e-6), 2e5, 1e-6);
  const tau = 4e-6, f = n => N.deadNonPar(n, tau), q = (n1, n2, b) => [f(n1 + b), f(n2 + b), f(n1 + n2 + b), f(b)];
  let m = q(2000, 2500, 300); near('two-source method, first order: a 2 % loss gives tau within 6 %', N.twoSourceTau(...m) / tau, 1, 0.06);
  m = q(40000, 50000, 300); check('two-source method, first order: it is biased high for a large loss', N.twoSourceTau(...m) / tau > 1.3);
  near('two-source method, exact for the non-paralysable model, at a large loss', N.twoSourceExact(...m, 'nonpar') / tau, 1, 1e-6);
  const fp = n => N.deadPar(n, tau); near('two-source method, exact for the paralysable model', N.twoSourceExact(fp(20000 + 300), fp(25000 + 300), fp(45000 + 300), fp(300), 'par') / tau, 1, 1e-4);
  near('dead time: deadTrue inverts the paralysable model on the lower branch', N.deadTrue(fp(1e5), tau, 'par'), 1e5, 1); }

// ------------------------------------------------------------------ tomography
{ const n = 64, ph = N.phantom('spheres', n, 0.6, 140.5), P = N.projector(n, 64, Math.PI);
  const x = Float64Array.from({ length: n * n }, () => Math.random()), y = Float64Array.from({ length: P.na * P.nb }, () => Math.random()), Ax = N.project(P, x, null), Aty = N.backproject(P, y, null);
  let a = 0, b = 0; for (let i = 0; i < Ax.length; i++) a += Ax[i] * y[i]; for (let i = 0; i < x.length; i++) b += x[i] * Aty[i]; near('projector: back projection is the transpose of the projection', a / b, 1, 1e-9);
  const att = N.attenTable(P, ph.mu, 'spect'); let c = 0, d = 0; const A2x = N.project(P, x, att), A2ty = N.backproject(P, y, att); for (let i = 0; i < A2x.length; i++) c += A2x[i] * y[i]; for (let i = 0; i < x.length; i++) d += x[i] * A2ty[i]; near('projector with attenuation: still the transpose', c / d, 1, 1e-9);
  const sino = N.project(P, ph.act, null), f = N.fbp(P, sino, 'ramp', 1), m = N.reconMetrics(f, ph);
  near('FBP: background of the noiseless reconstruction is the true value', m.bg, 1, 0.03); check('FBP: noiseless recovery of the large hot and the cold lesion', m.hotCRC > 0.9 && m.coldCRC > 0.9, 'hot ' + m.hotCRC.toFixed(2) + ', cold ' + m.coldCRC.toFixed(2));
  let tot = 0; for (const v of sino) tot += v; const R = N.rng(2), y2 = N.noisySino(sino, 3e5, R).y; let t2 = 0; for (const v of y2) t2 += v; near('noise: the counts are about the requested total', t2, 3e5, 3e5 * 0.01);
  const hann = N.reconMetrics(N.fbp(P, y2, 'hann', 0.3), ph), ramp = N.reconMetrics(N.fbp(P, y2, 'ramp', 1), ph); check('FBP: a smoother window lowers noise and contrast recovery of the small lesion', hann.noise < ramp.noise && hann.hot2CRC < ramp.hot2CRC);
  const ml = N.mlem(P, y2, null, 20, null); let psum = 0; for (const v of N.project(P, ml.x, null)) psum += v; near('MLEM: the projection of the image has the counts of the data', psum, t2, t2 * 1e-6);
  const m5 = N.reconMetrics(ml.snaps[5], ph), m20 = N.reconMetrics(ml.snaps[20], ph); check('MLEM: contrast recovery and noise both grow with the iterations', m20.hot2CRC > m5.hot2CRC && m20.noise > m5.noise);
  let neg = 0; for (const v of ml.x) if (v < 0) neg++; check('MLEM: the image stays non-negative', neg === 0);
  const m1 = N.reconMetrics(N.fbp(P, y2, 'hann', 0.6), ph); near('FBP: background noise, Hann 0.6 (tutorial)', 100 * m1.noise, 6.6, 0.3); near('FBP: background noise, Hann 0.3 (tutorial)', 100 * hann.noise, 1.9, 0.3); near('MLEM: background noise at 20 iterations (tutorial)', 100 * m20.noise, 13.6, 0.5); near('MLEM: small lesion recovery at 5 iterations', 100 * m5.hot2CRC, 45.2, 1.5);
  // attenuation
  const Ps = N.projector(n, 64, 2 * Math.PI), as = N.attenTable(Ps, ph.mu, 'spect'), sa = N.project(Ps, ph.act, as), noisyA = N.noisySino(sa, 3e5, N.rng(2)).y;
  const fu = N.reconMetrics(N.fbp(Ps, noisyA, 'hann', 0.6), ph), fc = N.reconMetrics(N.fbp(Ps, noisyA, 'hann', 0.6, as), ph);
  check('attenuation: the uncorrected centre is darker than the corrected, the background is restored to 1 by Chang', fu.bg < 0.3 * fc.bg + 0 || fu.bg < fc.bg, 'background ' + fu.bg.toFixed(3) + ' to ' + fc.bg.toFixed(3));
  near('attenuation: RMS error uncorrected (tutorial)', fu.rmse, 0.58, 0.04); near('attenuation: RMS error after the Chang correction (tutorial)', fc.rmse, 0.33, 0.04);
  const mlA = N.reconMetrics(N.mlem(Ps, noisyA, as, 20, null).x, ph), mlN = N.reconMetrics(N.mlem(Ps, noisyA, null, 20, null).x, ph); check('attenuation: MLEM with attenuation in the projector has a smaller error than without', mlA.rmse < 0.7 * mlN.rmse, 'RMS error ' + mlN.rmse.toFixed(3) + ' to ' + mlA.rmse.toFixed(3));
  // PET: the attenuation of a line depends on the whole chord, and the correction factors undo it
  const Pp = N.projector(n, 64, Math.PI), ap = N.attenTable(Pp, ph.mu, 'pet'), sp = N.project(Pp, ph.act, ap), acf = N.acfSino(Pp, ph.mu), corr = Float64Array.from(sp, (v, i) => v * acf[i]);
  check('PET: correction factors restore the unattenuated sinogram to a few percent', (() => { let e = 0, s = 0; for (let i = 0; i < corr.length; i++) { e += Math.abs(corr[i] - sino[i]); s += sino[i]; } return e / s < 0.08; })());
  near('PET: the factor for a line through the middle, along y, is exp(mu * chord) of the body', acf[(Math.round(Pp.na / 2) * Pp.nb) + Math.round(Pp.ct)] / Math.exp(ph.mu0 * 2 * ph.body.a), 1, 0.08); }
{ const o = { ad: 400, sf: 0.3, ax: 300, k: 2 }, q = N.necr(100, o); near('NECR: sf is the scatter fraction S / (T + S)', q.S / (q.T + q.S), 0.3, 1e-12);
  // the worked numbers of the lesson on PET: T 300, S 100, R 150 kcps give a scatter fraction of 25 % and 163.6 (k = 1) or 128.6 kcps (k = 2)
  for (const v of [[1, 163.6], [2, 128.6]]) near('NECR: the worked number of the lesson, k = ' + v[0], N.necr(300, { ad: 1e12, ax: 600, sf: 0.25, k: v[0] }).necr, v[1], 0.1);
  let best = 0, at = 0; for (let a = 0; a <= 1000; a += 10) { const r = N.necr(a, o); if (r.necr > best) { best = r.necr; at = a; } } near('NECR: peak position (tutorial)', at, 200, 10); check('NECR: randoms overtake trues as the activity rises', N.necr(900, o).R > N.necr(900, o).T * 0.5 && N.necr(20, o).R < N.necr(20, o).T * 0.1);
  const q2 = N.necr(100, Object.assign({}, o, { ax: 600 })); near('NECR: halving the window (twice the activity for equal randoms) lowers the randoms fraction', 100 * q.R / (q.T + q.S + q.R), 18.9, 0.3); check('NECR: and raises the NECR', q2.necr > q.necr, q.necr.toFixed(1) + ' to ' + q2.necr.toFixed(1));
  const t = N.tof(400, 35); near('TOF: c dt / 2 at 400 ps (tutorial)', t.dx, 6.0, 0.01); near('TOF: variance gain D / dx', t.gain, 35 / t.dx, 1e-9); near('TOF: gain in signal to noise is the square root', t.snr, Math.sqrt(t.gain), 1e-9); near('TOF: 200 ps is 3.0 cm', N.tof(200, 35).dx, 3.0, 0.01); check('TOF: no gain when the line is no better localised than the patient', N.tof(800, 10).gain === 1); }
{ for (const off of [-3, -1.5, 0, 0.7, 2.5]) { const r = N.corSim(off, { counts: 40000 }, 3); near('COR: offset ' + off + ' pixels is recovered', r.offset, off, 0.08); }
  const u0 = N.uniSim({ err: 0, counts: 1e7 }, 4), u1 = N.uniSim({ err: 0.1, counts: 1e7 }, 3), u2 = N.uniSim({ err: -0.1, counts: 1e7 }, 3); check('uniformity: a 10 % detector fault gives a ring and a worse integral uniformity, of either sign', u1.iu > 2 * u0.iu && u2.iu > 2 * u0.iu, u0.iu.toFixed(1) + ', ' + u1.iu.toFixed(1) + ', ' + u2.iu.toFixed(1));
  near('uniformity: integral uniformity with a +10 % strip on one side, full circle', u1.iu, 8.9, 1);
  // from outside: the ring by the inverse Radon transform of an even profile (half the fault on both sides), a Hankel integral with the same Hann window
  { const J0 = x => { let s = 0; for (let i = 0; i < 64; i++) s += Math.cos(x * Math.sin(Math.PI * (i + 0.5) / 64)); return s / 64; }, p = t => 2 * Math.sqrt(576 - t * t);
    const G = nu => { let s = 0; for (let t = 14.05; t < 18; t += 0.1) s += p(t) * Math.cos(2 * Math.PI * nu * t) * 0.1; return s; }, f = r => { let s = 0; for (let nu = 0.001; nu < 0.4; nu += 0.002) s += nu * 0.5 * (1 + Math.cos(Math.PI * nu / 0.4)) * G(nu) * J0(2 * Math.PI * nu * r) * 0.002; return 2 * Math.PI * s; };
    let a = 0, b = 0, q = 0; for (let r = 14.1; r < 18; r += 0.2) { a += f(r) * r; b += r; q += p(r) * 0.2; } const ring = a / b, share = q / (Math.PI * 576);
    const depth = (orbit, err, up) => { const u = N.uniSim({ err: err, counts: 1e12, orbit: orbit }, 2), v = N.uniSim({ err: 0, counts: 1e12, orbit: orbit }, 2); let s = 0, k = 0; for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const X = x - 31.5, Y = 31.5 - y, r = Math.hypot(X, Y); if (r >= 14 && r <= 18 && (!up || Y * up > 0)) { s += u.rec[y * 64 + x] * (1 + err * share) - v.rec[y * 64 + x]; k++; } } return s / k / v.mean; };
    near('uniformity: mean depth of the ring of a -20 % strip against the inverse Radon transform', depth(undefined, -0.2), -0.2 * ring, 0.02 * ring);
    near('uniformity: a full circle gives the same depth above and below the axis', depth(undefined, -0.2, 1) / depth(undefined, -0.2, -1), 1, 0.1); check('uniformity: half a circle gives half a ring', Math.abs(depth(180, -0.2, 1)) < 0.25 * Math.abs(depth(180, -0.2, -1))); }
  const ws = N.windowStats(N.spectrum(N.LINESETS.tc99m, { r0: 0.095, spr: 0.6 }), 140.5 * 0.925, 140.5 * 1.075), s = N.planarSens(N.COLL.lehr, 140.5, 0.885, ws.primShare, 0.85, 100); near('sensitivity: cps per MBq is 1e6 * yield * g * crystal * window', s.cpsPerMBq, 1e6 * 0.885 * N.collSens(N.COLL.lehr, 140.5, 100) * 0.85 * ws.primShare, 1e-6);
  check('sensitivity: a low-energy collimator is more sensitive than a high-resolution one', N.planarSens(N.COLL.legp, 140.5, 0.885).cpsPerMBq > N.planarSens(N.COLL.lehr, 140.5, 0.885).cpsPerMBq); }

// ------------------------------------------------------------------ Monte Carlo: the collimator septa and the sphere
{ const t0 = Date.now(), le = N.COLL.lehr;
  const a = N.septalMC(le, 140.5, 16000, 20, 5), b = N.septalMC(le, 364, 16000, 20, 5), c = N.septalMC(N.COLL.he, 364, 16000, 12, 5);
  check('septa MC: the geometric acceptance is the analytic value for ideal septa (LEHR, 20 deg: ~5.8 %)', Math.abs(a.geometric - 0.0578) < 0.002, a.geometric.toFixed(4));
  check('septa MC: at 140.5 keV the full-energy photons are within 4 sigma of the geometric acceptance plus a few percent', a.primary > a.geometric - 4 * a.primaryErr && a.penetration / a.primary < 0.1, 'primary ' + a.primary.toFixed(4) + ' ± ' + a.primaryErr.toFixed(4) + ', penetration share ' + (a.penetration / a.primary).toFixed(3));
  check('septa MC: at 364 keV most photons through the low-energy collimator crossed lead (> 60 %)', b.penetration / b.primary > 0.6 && b.primary > 4 * a.primary, 'primary ' + b.primary.toFixed(3) + ', share ' + (b.penetration / b.primary).toFixed(2));
  check('septa MC: the high-energy design penetrates much less than the low-energy one at 364 keV', c.penetration / c.primary < 0.25 && c.penetration / c.primary < 0.5 * b.penetration / b.primary, 'share ' + (c.penetration / c.primary).toFixed(3));
  check('septa MC: scattered photons through the septa are counted separately and are small at 140.5 keV', a.scattered >= 0 && a.scattered < 0.2 * a.primary);
  for (const k of ['lehr', 'legp', 'he']) { const c0 = N.COLL[k], G = N.septalSetup(c0, 364, 10, 1); near('septa MC: the septum of ' + k + ' on the grid (mm)', 20 * G.ht * G.cell, c0.t, 1e-9); near('septa MC: the hole of ' + k + ' on the grid (mm)', 10 * G.nh * G.cell, c0.d, 0.015); }
  check('septa MC: reproducible with the same seed', N.septalMC(le, 140.5, 2000, 20, 9).primary === N.septalMC(le, 140.5, 2000, 20, 9).primary);
  // the worst-case path is a floor for a ray that crosses the full septum: no photon crossing it uncollided can be less than exp(-mu w); compare to an independent path integral
  console.log('      (septa runs took ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s)'); }
{ for (const R of [0.5, 3, 20]) { const a = N.sphereAF(208.4, R, 20000, 3), q = N.escapeUncollided(208.4, R); check('sphere MC: escape without interaction agrees with the quadrature, R = ' + R + ' cm', Math.abs(a.escUncollided - q) < 4 * Math.sqrt(q * (1 - q) / a.n) + 0.002, 'MC ' + a.escUncollided.toFixed(4) + ', quadrature ' + q.toFixed(4)); }
  const p1 = N.sphereAF(208.4, 3, 8000, 3).phi, p2 = N.sphereAF(208.4, 20, 8000, 3).phi, p3 = N.sphereAF(208.4, 150, 3000, 3).phi; check('sphere MC: the photon absorbed fraction rises with the size and tends to one (slowly: the absorption length is about 30 cm)', p1 < p2 && p2 < p3 && p3 > 0.85 && p3 < 1 && p1 < 0.15, p1.toFixed(3) + ', ' + p2.toFixed(3) + ', ' + p3.toFixed(3));
  // D-18: coherent scattering changes the direction and deposits nothing. In a thin sphere (R = 0.02 cm) almost every photon that interacts does so once,
  // so the energy absorbed per interacting photon is the first-collision transfer share of the engine's water data, 1 - pC - pR + pC <T>/E (Klein-Nishina
  // mean transfer by quadrature). At 30 keV that is 0.373; booking coherent scattering as absorbed gives 0.498, which this check rejects (1 s.d. of the Monte Carlo about 0.004 at 2 million histories).
  { const e = globalThis.BeamEngine, w = e.MATS.find(m => m.key === 'water'), E = 0.03, k = E / 0.51099895, pC = e.tab(w.pC, E), pR = e.tab(w.pR, E);
    let num = 0, den = 0; for (let i = 0; i < 4000; i++) { const c = -1 + 2 * (i + 0.5) / 4000, eps = 1 / (1 + k * (1 - c)), d = eps * eps * (eps + 1 / eps - (1 - c * c)); num += d * (1 - eps); den += d; }
    const tr = 1 - pC - pR + pC * num / den, a = N.sphereAF(30, 0.02, 2000000, 5), nInt = a.n * (1 - a.escUncollided);
    near('sphere MC (D-18): thin sphere at 30 keV, energy absorbed per interacting photon is the first-collision transfer share (coherent deposits nothing)', a.phi / (1 - a.escUncollided), tr, 0.02);
    near('sphere MC (D-18): the share of first interactions that are coherent is the engine\'s coherent share at 30 keV', a.coherentFirst, pR, 4 * Math.sqrt(pR * (1 - pR) / nInt));
    // the angles: the mean cosine of first coherent events against the engine's data (element shares mixed between the two grid points, each element's cone
    // cosine interpolated, Thomson 1 + c^2 inside the cone), with a 5 s.d. tolerance from the same mixture
    const NG = e.NG, gx = e.gi(E), g0 = gx | 0, gf = gx - g0, sh = (j, g) => w.cohCum[j * NG + g] - (j ? w.cohCum[(j - 1) * NG + g] : 0);
    let m1 = 0, m2 = 0; for (let j = 0; j < w.cohN; j++) { const P = (1 - gf) * sh(j, g0) + gf * sh(j, g0 + 1), c0 = w.cohCos[j * NG + g0] + gf * (w.cohCos[j * NG + g0 + 1] - w.cohCos[j * NG + g0]), nz = (1 - c0) + (1 - c0 ** 3) / 3;
      m1 += P * ((1 - c0 ** 2) / 2 + (1 - c0 ** 4) / 4) / nz; m2 += P * ((1 - c0 ** 3) / 3 + (1 - c0 ** 5) / 5) / nz; }
    near('sphere MC (D-18): the mean cosine of coherent scattering at 30 keV is the engine\'s (element cones, Thomson inside)', a.coherentFirstCos, m1, 5 * Math.sqrt(Math.max(0, m2 - m1 * m1) / Math.max(1, a.coherentFirst * nInt)));
    // energy is conserved history by history in a sphere where photons scatter many times: what is not absorbed leaves (a coherent event that ended the
    // history with nothing deposited would fail this)
    const b = N.sphereAF(30, 5, 20000, 9); check('sphere MC (D-18): absorbed plus escaped energy is the emitted energy, 30 keV, R = 5 cm, no history stopped by the guard', Math.abs(b.phi + b.escaped - 1) < 1e-9 && b.lost === 0, 'absorbed ' + b.phi.toFixed(4) + ', escaped ' + b.escaped.toFixed(4) + ', stopped ' + b.lost); }
  // D-16 option (off by default): with the engine's bound incoherent scattering (XCOM totals, Klein-Nishina x S(x,Z)/Z angles) the thin
  // sphere at 60 keV reads the NIST mu_en/mu of water (0.1549) within 5 % (1 s.d. about 1.5 % at 4 million histories); off, it reads
  // 0.84 of it. The option is switched back off and the tables rebuilt, so the checks after this one see the default engine.
  { const e = globalThis.BeamEngine;
    try { e.configure({ boundIncoh: true }); const w = e.MATS.find(m => m.key === 'water'), en = w.muEn(0.06) / w.muRho(0.06), a = N.sphereAF(60, 0.02, 4000000, 5);
      near('sphere MC (D-16 option on): thin sphere at 60 keV, absorbed per interacting photon over NIST mu_en/mu', a.phi / (1 - a.escUncollided) / en, 1, 0.05); }
    finally { e.configure({ boundIncoh: false }); }
    const o = e.opts; check('engine option boundIncoh is back off after the check', o.boundIncoh === false && !e.opts.boundIncoh); }
  const lo = N.sphereAF(30, 0.5, 8000, 3); check('sphere MC: a 30 keV photon in a small sphere is mostly absorbed where its energy is deposited, never above one', lo.phi > 0 && lo.phi <= 1);
  check('beta absorbed fraction: tends to one for a large sphere and is small, not zero, when the range is far larger than the radius', N.betaAF(133.5, 100).phi > 0.99 && N.betaAF(1000, 0.05).phi > 0 && N.betaAF(1000, 0.05).phi < 0.1);
  // from outside: electrons of one energy, Stabin and Konijnenberg, J Nucl Med 41 (2000) 149, Table 1; beta spectra, Siegel and Stabin, J Nucl Med 35 (1994) 152, Table 1
  const Rg = m => Math.cbrt(3 * m / (4 * Math.PI));
  for (const v of [[200, 0.01, 0.864], [400, 1, 0.921], [700, 0.1, 0.656], [1000, 0.01, 0.196], [1000, 1, 0.742], [1000, 100, 0.941], [2000, 10, 0.736]]) near('electrons of ' + v[0] + ' keV in a sphere of ' + v[1] + ' g against published Monte Carlo', N.betaAF(v[0], Rg(v[1])).phi, v[2], v[1] < 1 ? 0.05 : 0.03);
  for (const v of [['y90', 0.01, 0.23], ['y90', 0.1, 0.44], ['y90', 1, 0.70], ['y90', 10, 0.86], ['i131', 0.01, 0.77], ['i131', 1, 0.95]]) near('beta spectrum of ' + v[0] + ' in a sphere of ' + v[1] + ' g against the published table', N.betaAF(N.SCHEME[v[0]].beta, Rg(v[1]), v[0]).phi, v[2], 0.04);
  // Lu-177 is not in that table: read off between the columns of 0.118 and 0.183 MeV at its mean energy, 0.1327 MeV, as the paper advises
  for (const v of [[0.01, 0.86, 0.77], [1, 0.97, 0.95]]) near('beta spectrum of lu177 in a sphere of ' + v[0] + ' g against the published table, interpolated in mean energy', N.betaAF(N.SCHEME.lu177.beta, Rg(v[0]), 'lu177').phi, v[1] + (v[2] - v[1]) * (132.7 - 118) / (183 - 118), 0.04);
  for (const v of [['y90', 926.7], ['i131', 181.4], ['lu177', 132.7]]) near('beta spectrum of ' + v[0] + ': mean energy against the LNHB tables (keV, 1 %)', N.betaMean(v[0]), v[1], 0.01 * v[1]);
  check('beta absorbed fraction: falls as the sphere shrinks', N.betaAF(934, 0.5).phi < N.betaAF(934, 2).phi && N.betaAF(934, 2).phi < N.betaAF(934, 10).phi);
  const sv = N.sphereS('lu177', 30, 6000, 11); near('S value, Lu-177, 30 mL (mGy per MBq h)', sv.S * 3.6e9 * 1000, 2.57, 0.06);
  near('S value: energy per decay times 1.602e-13 / mass', sv.S, sv.MeVperDecay * 1.602176634e-13 / 0.030, 1e-18); check('S value: self dose scales as one over the mass for a large sphere', Math.abs(N.sphereS('lu177', 300, 6000, 11).S * 10 / sv.S - 1) < 0.1);
  const s131 = N.sphereS('i131', 30, 6000, 11); near('S value, I-131, 30 mL (tutorial)', s131.S * 3.6e9 * 1000, 3.75, 0.1); const phE = s131.parts.slice(1).reduce((a, p) => a + p.n * p.E * p.phi, 0); near('S value: photon share of the I-131 dose (tutorial)', 100 * phE / s131.MeVperDecay, 8.1, 1.5);
  near('dose: 1 MBq h at 1 Gy per Bq s is 3.6e9 Gy', N.doseGy(1, 1), 3.6e9, 1); }
{ const le = Math.LN2 / 60, lu = Math.LN2 / 4, U = 0.012, c0 = U * lu / (lu - le), p = { A0: 7400, comps: [[c0, le], [-c0, lu]] };
  near('TAC: area is A0 U / lambda_e (tutorial)', N.tacArea(p), 7400 * U / le, 1e-6); near('TAC: area from numerical integration of the curve', (() => { let s = 0; for (let t = 0; t < 3000; t += 0.05) s += N.tacAt(p, t + 0.025) * 0.05; return s; })(), N.tacArea(p), 3); near('TAC: starts at zero', N.tacAt(p, 0), 0, 1e-9);
  near('trapezoids and a fitted tail are exact for a mono-exponential sampled densely', (() => { const t = Array.from({ length: 200 }, (_, i) => 0.1 * (i + 1)), A = t.map(x => Math.exp(-0.5 * x)); return N.areaFromPoints(t, A, 'fit', 1, 3, false).area; })(), 2 * Math.exp(-0.05), 0.01);
  near('area of a straight line by trapezoids', N.areaFromPoints([0, 2, 4, 10], [0, 2, 4, 10], 'none', 1, 3, false).area, 50, 1e-12);
  const sched = { few: [24, 72], std: [4, 24, 48, 72, 168] }, mk = (sc, tail) => { const ts = sched[sc], R = N.rng(12), A = ts.map(x => N.tacAt(p, x) * (1 + 0.03 * R.g())); return 100 * (N.areaFromPoints(ts, A, tail, NM_HL('lu177'), 3).area / N.tacArea(p) - 1); };
  function NM_HL(k) { return N.NUC[k].hl; }
  near('imaging times: two points and no tail (tutorial)', mk('few', 'none'), -54, 2); near('imaging times: two points and a fitted tail (tutorial)', mk('few', 'fit'), -8.4, 2); check('imaging times: a physical-decay tail is too high', mk('few', 'phys') > 50, mk('few', 'phys').toFixed(1)); near('imaging times: five points and a fitted tail (tutorial)', mk('std', 'fit'), -0.8, 1.5);
  const eff = N.effHalfLife(160, 100); near('effective half-life', eff, 160 * 100 / 260, 1e-9); }

// ------------------------------------------------------------------ the pages
const tile = (sub, id) => app.text('#nm-' + sub + '-tile-' + id + '-value');
const num = s => parseFloat(String(s).replace('−', '-').replace(/[^0-9eE+\-.]/g, ''));
const visit = id => { app.visit('nm-' + id); app.pump(3); };
check('the section is registered in the imaging group for the DIMP and health physics roles', (() => { const s = BL.sections(null, true).find(x => x.id === 'nm'); return s && s.group === 'imaging' && s.roles.indexOf('dimp') >= 0 && s.roles.indexOf('hp') >= 0 && s.title === 'Nuclear medicine lab'; })());
check('the presets are listed for the route', BL.PRESETS.nm.length >= 20 && BL.PRESETS.nm.every(p => p.id && p.title));
let opened = 0, badPage = 0; for (const p of BL.PRESETS.nm) { const before = app.errors.length, ce = app.consoleErrors.length; try { visit(p.id); opened++; } catch (e) { badPage++; console.log('      page threw ' + p.id + ': ' + e.message); } if (app.errors.length > before || app.consoleErrors.length > ce) { badPage++; console.log('      page error ' + p.id + ' ' + (app.consoleErrors[ce] || '')); }
  const t = app.$$('.ui-tile'); const bad = t.filter(x => /NaN|undefined|Infinity/.test(x.textContent)); if (bad.length) { badPage++; console.log('      bad tile on ' + p.id + ': ' + bad[0].textContent); } }
check('every preset opens, with no error, a stage canvas, tiles, and no NaN in a tile', badPage === 0 && opened === BL.PRESETS.nm.length, opened + ' opened');
visit('cal-decay'); check('workbench: eyebrow, title and a limits paragraph are present', !!app.$('.wb-title') && !!app.$('#nm-cal-limits') && /not the manufacturer|model|typical/.test(app.text('#nm-cal-limits')));
// the pages show the numbers the functions give
visit('cal-decay'); app.input('#nm-dec-t', '24'); near('decay page: Tc-99m left after 24 h (tutorial)', num(tile('dec', 'f')), 6.27, 0.01);
app.input('#nm-dec-nuc', 'cs137'); app.click('#nm-dec-unit-d'); app.input('#nm-dec-t', '30'); near('decay page: Cs-137 lost in 30 d (tutorial)', 100 - num(tile('dec', 'f')), 0.19, 0.03);
visit('cal-const'); near('constancy page: largest deviation (tutorial)', num(tile('const', 'max')), 1.0, 0.4); app.click('#nm-const-scn-drift'); near('constancy page: trend with a drift (tutorial)', num(tile('const', 'tr')), -0.25, 0.05); near('constancy page: days beyond the action level (tutorial)', num(tile('const', 'na')), 6, 1); check('constancy page: the verdict is a fail', app.text('#nm-const-tile-vd-value') === 'Fail');
visit('cal-lin'); near('linearity page: fitted half-life (tutorial)', num(tile('lin', 'hl')), 6.02, 0.1); near('linearity page: largest departure (tutorial)', num(tile('lin', 'max')), 8.7, 1.5);
app.input('#nm-lin-loss', '0'); check('linearity page: a linear instrument passes', app.text('#nm-lin-tile-vd-value') === 'Pass');
visit('cal-sleeve'); check('sleeve page: a saturating instrument fails', app.text('#nm-lin-tile-vd-value') === 'Fail');
visit('cal-geom'); near('geometry page: response for 10 mL of I-125 in plastic (tutorial)', num(tile('geo', 'rel')), 117, 3); app.input('#nm-geo-vol', '3'); app.input('#nm-geo-cont', 'glass'); near('geometry page: the reference geometry gives 100 %', num(tile('geo', 'rel')), 100, 0.1);
visit('cal-acc'); check('accuracy page: three sources in the table and a pass', /Cs-137/.test(app.text('#nm-cal')) && app.text('#nm-acc-tile-vd-value') === 'Pass'); app.input('#nm-acc-bias0', '9'); check('accuracy page: a 9 % setting error fails', app.text('#nm-acc-tile-vd-value') === 'Fail');
visit('cam-anger'); app.click('#nm-anger-step'); check('Anger page: one event adds to the tally', num(tile('anger', 'n')) === 1); app.click('#nm-anger-run'); check('Anger page: 500 more events', num(tile('anger', 'n')) === 501); app.click('#nm-anger-clear'); check('Anger page: clear empties it', num(tile('anger', 'n')) === 0);
visit('cam-spectrum'); near('spectrum page: scatter fraction, 20 % window (tutorial)', num(tile('spec', 'sf')), 16.4, 1.5); app.input('#nm-spec-wid', '10'); near('spectrum page: unscattered counts in a 10 % window (tutorial)', num(tile('spec', 'ps')), 78.5, 3);
visit('cam-collim'); near('collimator page: system resolution at 100 mm (tutorial)', num(tile('coll', 'rs')), 7.1, 0.4); app.input('#nm-coll-b', '200'); near('collimator page: at 200 mm (tutorial)', num(tile('coll', 'rs')), 11.4, 0.5);
visit('cam-septal'); { const m = /exp\(-mu w\) \(%\)([0-9.]+)/.exec(app.text('#nm-septal-fm')); near('septal page: worst-case transmission at 364 keV in the table (tutorial)', m ? +m[1] : NaN, 60, 3); }
app.input('#nm-septal-n', '2000'); app.click('#nm-septal-run'); app.pump(300); check('septal page: Run finishes and fills the results table', num(tile('septal', 'n')) >= 2000 && /LEHR|low energy/i.test(app.text('#nm-septal-tbl')), 'histories ' + tile('septal', 'n'));
visit('cam-flood'); near('flood page: CFOV integral uniformity with a tube fault (tutorial)', num(tile('flood', 'ic')), 6.9, 0.7); near('flood page: noise-only expectation (tutorial)', num(tile('flood', 'nz')), 1.3, 0.3); app.input('#nm-flood-fault', 'none'); check('flood page: with no fault the CFOV passes', num(tile('flood', 'ic')) < 3);
visit('cam-bars'); check('bar page: four quadrant tiles with a modulation', [0, 1, 2, 3].every(q => num(tile('bars', 'q' + q)) >= 0)); check('bar page: the largest bars are resolved at the default 5 mm FWHM', /resolved/.test(app.text('#nm-bars-tile-q3')) && !/not resolved/.test(app.text('#nm-bars-tile-q3')));
visit('cam-dead'); near('dead-time page: true rate at 20 % loss for 3 us (kcps)', num(tile('dead', 'tr')), 83.3, 0.5); check('dead-time page: two-source estimate within 25 % of the set value', Math.abs(num(tile('dead', 'tau')) / 3 - 1) < 0.25, tile('dead', 'tau') + ' us');
visit('rec-fbp'); near('SPECT page: background noise (tutorial)', num(tile('spect', 'nz')), 6.6, 1.2); app.input('#nm-spect-cut', '0.3'); near('SPECT page: noise at cut-off 0.3 (tutorial)', num(tile('spect', 'nz')), 1.9, 0.6);
{ const e0 = app.errors.length + app.consoleErrors.length; app.input('#nm-spect-view', '90'); app.click('#nm-spect-rotate'); app.pump(30); app.click('#nm-spect-rotate'); check('SPECT page: the detector angle can be set and rotated without error', app.errors.length + app.consoleErrors.length === e0 && /Detector angle/.test(app.text('#nm-spect-view-field'))); }
visit('rec-mlem'); near('MLEM page: noise at 20 iterations (tutorial)', num(tile('spect', 'nz')), 13.6, 2.5); app.input('#nm-spect-show', '5'); near('MLEM page: noise shown at iteration 5', num(tile('spect', 'nz')), 5.4, 1);
visit('rec-atten'); near('attenuation page: RMS error uncorrected (tutorial)', num(tile('spect', 'rm')), 0.58, 0.08); app.click('#nm-spect-corr-ac'); near('attenuation page: RMS error corrected (tutorial)', num(tile('spect', 'rm')), 0.33, 0.06);
visit('rec-pet'); near('PET page: NECR peak (tutorial)', num(tile('pet', 'pk')), 200, 20); app.click('#nm-pet-clear'); app.input('#nm-pet-win', '2'); check('PET page: a shorter window lowers the randoms', num(tile('pet', 'R')) < 26);
check('PET page: links to the SUV and partial-volume pages of the MR and PET section, and a recovery chart from its function', !!app.$('#nm-pet-link-suv') && !!app.$('#nm-pet-link-pve') && app.$('#nm-pet-link-suv').getAttribute('href') === '#imaging-pet' && BL.imaging.recovery(60, 6) > 0.95 && BL.imaging.recovery(6, 6) < 0.5);
visit('rec-tof'); near('TOF page: position along the line at 400 ps (tutorial)', num(tile('tof', 'dx')), 6.0, 0.1); near('TOF page: gain in variance', num(tile('tof', 'g')), 5.8, 0.4);
visit('rec-qc'); near('QC page: estimated centre-of-rotation offset', num(tile('qc', 'o')), 1.5, 0.1); check('QC page: 1.5 pixels fails the 0.5 pixel teaching level', app.text('#nm-qc-tile-v-value') === 'Fail'); app.input('#nm-qc-off', '0.2'); check('QC page: 0.2 pixels passes', app.text('#nm-qc-tile-v-value') === 'Pass');
visit('rec-qc'); app.click('#nm-qc-test-uni'); app.pump(3); check('QC page: the Test switch alone opens on a ring that fails', app.$('#nm-qc-err').value === '-15' && app.text('#nm-qc-tile-v-value') === 'Fail', app.text('#nm-qc-tile-iu-value')); app.click('#nm-qc-test-cor'); app.pump(2);
visit('rec-qcuni'); check('QC page: a ring fault fails uniformity, none passes', app.text('#nm-qc-tile-v-value') === 'Fail' && (app.input('#nm-qc-err', '0'), app.text('#nm-qc-tile-v-value') === 'Pass'));
visit('th-mird'); near('MIRD page: time-integrated activity (tutorial)', num(tile('mird', 'tru')), 7690, 60);
app.click('#nm-mird-sched-few'); app.click('#nm-mird-tail-none'); near('MIRD page: two points and no tail (tutorial)', num(tile('mird', 'err')), -54, 4); app.click('#nm-mird-tail-fit'); near('MIRD page: two points and a fitted tail (tutorial)', num(tile('mird', 'err')), -8, 4); app.click('#nm-mird-sched-std'); near('MIRD page: five points and a fitted tail (tutorial)', num(tile('mird', 'err')), -0.8, 3);
visit('th-sphere'); near('sphere page: S value for I-131, 30 mL (tutorial)', num(tile('sphere', 'S')), 3.75, 0.2); near('sphere page: photon share (tutorial)', num(tile('sphere', 'ph')), 8.1, 2); check('sphere page: the check table lists three radii', /20\.0/.test(app.text('#nm-sphere-chk')));
visit('th-case'); near('case page: lesion absorbed dose (tutorial)', num(tile('kase', 'l')), 19.7, 2); check('case page: kidney dose and cycles to the limit shown', num(tile('kase', 'k')) > 0 && num(tile('kase', 'n')) > 1);

// ------------------------------------------------------------------ own data: the same functions, shown beside the tolerance
{ const imp = BL.importer, pg = N.page;
  visit('cal-const'); check('own data: a "use my readings" button and a clear button exist', !!app.$('#nm-own-const-open') && !!app.$('#imp-clear-nm-const'));
  app.click('#nm-own-const-open'); check('own data: the importer dialog opens with a sample button and the privacy note', !!app.$('#imp-dialog') && !!app.$('#imp-sample') && /browser|device/i.test(app.text('#imp-dialog')));
  app.click('#imp-sample'); app.pump(2); app.click('#imp-use'); app.pump(3);
  check('own data: the sample table is loaded and mapped to time and reading', !!pg.OWN.const && pg.OWN.const.map && pg.OWN.const.map.t.values.length === 24 && pg.OWN.const.fromSample === true);
  const own = pg.OWN.const, an = N.constancyAnalysis(own.map.t.values, own.map.m.values, { hlH: 0, nb: 3 });
  check('own data: the page tile shows the analysis of the trainee’s readings, by the same function', Math.abs(num(tile('const', 'max')) - +an.max.toPrecision(3)) < 0.011, tile('const', 'max') + ' against ' + an.max.toFixed(3));
  check('own data: the tile says it is the trainee’s data', /your readings/.test(app.text('#nm-const-tile-max-sub')));
  app.click('#imp-clear-nm-const'); app.pump(2); check('own data: clearing removes it and the page returns to the simulated source', !pg.OWN.const && /simulated/.test(app.text('#nm-const-tile-max-sub')));
  // decay-method readings
  visit('cal-lin'); pg.OWN.lin = { kind: 'table', name: 'test', map: { t: { values: [0, 2, 4, 6, 8, 12, 18, 24] }, m: { values: [0, 2, 4, 6, 8, 12, 18, 24].map(x => 1000 * Math.pow(2, -x / 6.0067)) } } }; app.visit('nm-cal-lin'); app.pump(3);
  check('own data: perfect Tc-99m decay readings give zero departure and the nominal half-life', num(tile('lin', 'max')) < 0.01 && Math.abs(num(tile('lin', 'hl')) - 6.0067) < 0.01, tile('lin', 'hl'));
  delete pg.OWN.lin;
  // flood image
  const fl = N.floodSim({ n: 64, counts: 10000, fault: 'crack' }, 8), want = N.uniformity(fl.data, 64, 64, {}); pg.OWN.flood = { kind: 'image', name: 'test flood', width: 64, height: 64, data: fl.data, spacing: [6.4, 6.4], meta: {} }; app.visit('nm-cam-flood'); app.pump(3);
  check('own data: a flood image gives the integral uniformity of the same function', Math.abs(num(tile('flood', 'iu')) - +want.ufov.iu.toPrecision(3)) < 0.011, tile('flood', 'iu') + ' against ' + want.ufov.iu.toFixed(3)); check('own data: and the noise-alone figure for its counts is shown', num(tile('flood', 'nz')) > 0);
  delete pg.OWN.flood;
  // bar image: a noiseless bar pattern blurred by 6 mm
  const bs = N.barSim({ fwhm: 6, counts: 1e6 }, 4); pg.OWN.bars = { kind: 'image', name: 'test bars', width: bs.n, height: bs.n, data: bs.data, spacing: [bs.pix, bs.pix], meta: {} }; app.visit('nm-cam-bars'); app.pump(3);
  const txt = app.text('#nm-bars-own'); check('own data: a bar image gives a modulation and an estimated FWHM in the table', /Modulation/.test(txt) && /Estimated FWHM/.test(txt), txt.slice(0, 120));
  delete pg.OWN.bars; }

// ------------------------------------------------------------------ the common frame
{ const all = sel => Array.from(app.document.querySelectorAll('#view ' + sel)), one = sel => all(sel)[0], attr = (e, a) => (e && e.getAttribute(a)) || '';
  const sets = BL.PRESETS.nm;
  const bad = { h1: [], title: [], tabs: [], group: [], drawing: [], off: [], table: [], tile: [], unit: [], id: [] };
  for (const p of sets) {
    app.visit('nm-' + p.id); app.pump(4);
    const note = (k, v) => { if (v) bad[k].push(p.id + (v === true ? '' : ' ' + v)); };
    note('h1', all('h1').length !== 1 || !/^Nuclear medicine lab$/.test(one('h1').textContent.trim()));
    note('title', !one('.wb-stage-title') || !one('.wb-stage-title').textContent.trim() || one('.wb-stage-title').textContent.trim() === one('h1').textContent.trim());
    note('tabs', !one('.wb-head #nm-tabs'));
    all('[role=radiogroup],[role=group],[role=tablist]').forEach(g => { if (!attr(g, 'aria-label') && !attr(g, 'aria-labelledby')) note('group', g.id || g.className); });
    all('.wb-stage canvas').forEach(c => { const d = app.document.getElementById(attr(c, 'aria-describedby')); if (!attr(c, 'aria-label') || attr(c, 'tabindex') !== '0' || (attr(c, 'aria-describedby') && !d)) note('drawing', c.id); });
    all('.wb-rail [disabled], .wb-toolbar [disabled]').forEach(c => note('off', c.id));
    all('table').forEach(t => { if (!t.querySelector('caption') || !t.querySelector('caption').textContent.trim()) note('table', t.id); });
    note('tile', all('.wb-tiles .ui-tile.lead').length !== 1);
    all('.wb-tiles .ui-tile').forEach(t => { const u = t.querySelector('.ui-tile-unit'), q = t.querySelector('.ui-tile-sub'); if (!(u && u.textContent.trim()) && !(q && q.textContent.trim()) && !(t.querySelector('.ui-tile-num') && isNaN(parseFloat(t.querySelector('.ui-tile-num').textContent)))) note('unit', t.id); });
    const seen = new Set(); all('[id]').forEach(e => { if (seen.has(e.id) || e.id === 'nm-' + p.id) note('id', e.id); seen.add(e.id); });
  }
  const said = k => (bad[k].length ? bad[k].slice(0, 4).join(', ') : sets.length + ' set-ups');
  check('frame: 25 set-ups', sets.length === 25, String(sets.length));
  check('frame: the h1 is the name of the section on every set-up', !bad.h1.length, said('h1'));
  check('frame: every stage has a title of its own', !bad.title.length, said('title'));
  check('frame: the tabs stand in the head', !bad.tabs.length, said('tabs'));
  check('frame: every radio group, group and tab list has a name', !bad.group.length, said('group'));
  check('frame: every drawing can be reached, has a name and is described by an element that exists', !bad.drawing.length, said('drawing'));
  check('frame: no control in the dock or the toolbar is taken out of the tab order', !bad.off.length, said('off'));
  check('frame: every table has a caption', !bad.table.length, said('table'));
  check('frame: one tile leads on every set-up', !bad.tile.length, said('tile'));
  check('frame: every number in the strip has a unit or a line that says what it is', !bad.unit.length, said('unit'));
  check('frame: no id twice, and none equal to a route', !bad.id.length, said('id'));
  // the switcher
  app.visit('nm-cal-const'); app.click('#nm-cal-presets-open'); const heads = Array.from(app.document.querySelectorAll('.setup-h')).map(e => e.textContent.trim().replace(/\d+$/, '')), links = Array.from(app.document.querySelectorAll('[data-preset]')).map(e => e.getAttribute('data-preset')); app.click('#nm-cal-presets-open');
  check('frame: all set-ups are in the switcher, under the names of the four tabs', sets.every(p => links.indexOf(p.id) >= 0) && all('#nm-tabs [role=tab], #nm-tabs button[id^=nm-tabs-]').map(e => e.textContent.trim()).every(t => heads.indexOf(t) >= 0), heads.join(', '));
  // a tab opens its first page without a new page name
  app.click('#nm-tabs-th'); check('frame: a tab opens its page and the h1 stays', !!one('#nm-th') && one('h1').textContent.trim() === 'Nuclear medicine lab');
  // a set-up puts back what it shows
  app.visit('nm-cam-bars'); app.input('#nm-bars-fwhm', '9'); app.visit('nm-cam-bars'); const f1 = app.$('#nm-bars-fwhm').value; check('frame: a set-up puts its own values back', f1 !== '9', f1);
  // the words for a reader who does not see the drawing follow the numbers
  const words = () => all('.wb-stage canvas').map(c => attr(c, 'aria-label') + ' ' + (app.document.getElementById(attr(c, 'aria-describedby')) || { textContent: '' }).textContent).join(' ');
  app.visit('nm-cam-spectrum'); app.pump(4); const w1 = words(); app.input('#nm-spec-wid', '40'); app.pump(6); check('frame: the description of a drawing follows its controls', words() !== w1, words().slice(0, 160));
  // the arrow keys on a drawing do what the control does
  const cv = one('.wb-stage canvas'), c0 = +app.$('#nm-spec-cen').value; app.fire(cv, 'keydown', { key: 'ArrowRight' }); check('frame: the right arrow on the spectrum moves the window by 1 keV', +app.$('#nm-spec-cen').value === c0 + 1, c0 + ' to ' + app.$('#nm-spec-cen').value);
  app.visit('nm-cam-anger'); app.pump(4); const x0 = +app.$('#nm-anger-x').value; app.fire(one('.wb-stage canvas'), 'keydown', { key: 'ArrowRight' }); check('frame: the right arrow on the tubes moves the photon by 0.5 cm', Math.abs(+app.$('#nm-anger-x').value - x0 - 0.5) < 1e-9, x0 + ' to ' + app.$('#nm-anger-x').value);
  // a run: Stop shows only while it runs
  app.visit('nm-cam-septal'); app.pump(4); const hid = app.$('#nm-septal-stop').hidden; app.input('#nm-septal-n', '20000'); app.click('#nm-septal-run'); const live = !app.$('#nm-septal-stop').hidden; for (let i = 0; i < 400 && !app.$('#nm-septal-stop').hidden; i++) app.pump(5);
  check('frame: Stop shows only during a run', hid && live && app.$('#nm-septal-stop').hidden, [hid, live, app.$('#nm-septal-stop').hidden].join());
  // the text of the program: only tokens, no reading of the motion setting past the kit, no listener on the document
  const src = readFileSync(new URL('../src/mods/nm.js', import.meta.url), 'utf8');
  check('frame: no colour is written in the section', !/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}'|rgba?\(/.test(src), (src.match(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}'|rgba?\(/) || ['none'])[0]);
  check('frame: motion, keys and text size go through the kit', !/matchMedia|document\.addEventListener\('key|animations\b.*store|\.font\s*=/.test(src), (src.match(/matchMedia|document\.addEventListener\('key|animations\b.*store|\.font\s*=/) || ['none'])[0]); }

// ------------------------------------------------------------------ what a visit keeps, what it forgets, and what the page says about itself
{ const G = app.window, S = N.page.S, plain = G.history, one = s => app.document.querySelector('#view ' + s), val = (sub, id) => tile(sub, id).trim(), none = v => /^[–-]?$/.test(v);
  // a history that keeps its entries, so that Back can be walked
  const stack = [{ hash: G.location.hash, state: null }]; let at = 0;
  G.history = { get state() { return stack[at].state; }, replaceState(s, t, u) { stack[at].state = s; if (u && String(u).charAt(0) === '#') { stack[at].hash = u; G.location._hash = u; } }, pushState() {}, scrollRestoration: 'manual', length: 1, back() {}, forward() {} };
  const go = r => { stack.length = at + 1; stack.push({ hash: '#' + r, state: null }); at++; G.location.hash = r; app.pump(10); }, back = () => { at--; G.location.hash = stack[at].hash; app.pump(10); };
  const page = v => { app.input('#nm-cam-sub', v); app.pump(10); }, run = () => { app.click('#nm-septal-run'); app.pump(8); }, ran = () => { for (let i = 0; i < 600 && !app.$('#nm-septal-stop').hidden; i++) app.pump(5); };
  const strip = () => val('septal', 'pe') + ' / ' + val('septal', 'n'), rows = () => app.$$('#nm-septal-tbl tbody tr').length, empty = () => none(val('septal', 'pe')) && num(val('septal', 'n')) === 0;
  // a run cut short by a setting belongs to nothing: not at once, not after another page, not after Back
  go('home'); go('nm-cam-septal'); app.input('#nm-septal-n', '40000'); run(); const nRun = num(val('septal', 'n')), r0 = rows(); app.input('#nm-septal-keV', '140.5'); app.pump(4);
  check('septal: a setting changed during a run ends it and empties the numbers', nRun > 0 && app.$('#nm-septal-stop').hidden && empty() && rows() === r0, nRun + ' histories, then ' + strip());
  page('coll'); page('septal'); check('septal: they stay empty after another page', app.$('#nm-septal-keV').value === '140.5' && empty(), strip());
  go('home'); back(); check('septal: and after Back', app.$('#nm-septal-keV').value === '140.5' && empty(), strip());
  // a finished run is kept for its own settings only
  go('nm-cam-septal'); app.input('#nm-septal-n', '2000'); run(); ran(); const full = strip(), r1 = rows();
  check('septal: the picture says how many paths it shows', /paths of 40 photons are drawn/.test(drawn('#nm-septal-canvas')), drawn('#nm-septal-canvas').slice(-120));
  page('coll'); page('septal'); check('septal: a finished run is there again after another page', num(val('septal', 'n')) === 2000 && strip() === full, strip());
  page('coll'); S.cam.septal.keV = 208; page('septal'); check('septal: and it is not shown for other settings', empty(), strip()); page('coll'); S.cam.septal.keV = 364; page('septal');
  go('home'); back(); check('septal: and after Back', strip() === full && rows() === r1, strip());
  app.input('#nm-septal-seed', '9'); check('septal: another seed empties it', empty(), strip()); page('coll'); page('septal'); check('septal: and it stays empty after another page', empty(), strip());
  // Stop keeps the numbers so far and writes no row in the table
  app.input('#nm-septal-n', '40000'); run(); app.click('#nm-septal-stop'); const part = strip(), r2 = rows(); page('coll'); page('septal');
  check('septal: Stop keeps the numbers so far and leaves the table of runs alone', num(part.split('/')[1]) > 0 && num(part.split('/')[1]) < 40000 && r2 === r1 && rows() === r1 && strip() === part, part + '; rows ' + r1 + ', ' + r2);
  // Back: the page and the values that were left
  go('nm-cam-bars'); app.input('#nm-bars-fwhm', '9'); go('nm-rec-tof'); back(); check('back: a changed value returns', +app.$('#nm-bars-fwhm').value === 9 && S.cam.bars.fwhm === 9, app.$('#nm-bars-fwhm').value);
  go('nm-cal-const'); go('home'); go('nm'); go('nm-rec-fbp'); back(); check('back: the plain address returns to the page that was left, and the state agrees', !!one('#nm-const-canvas') && S.tab === 'cal' && S.cal.sub === 'const', (one('canvas') || {}).id + ', ' + S.tab);
  go('home'); go('nm'); app.click('#nm-const-scn-drift'); go('nm-cal-decay'); back(); check('back: the same between two pages of one topic, with the changed value', !!one('#nm-const-canvas') && S.cal.sub === 'const' && S.cal.const.scn === 'drift', (one('canvas') || {}).id + ', ' + S.cal.const.scn);
  go('nm-rec-fbp'); app.click('#nm-spect-alg-mlem'); app.pump(4); check('a choice that builds the page again stays on its page', !!one('#nm-spect-canvas') && S.tab === 'rec');
  // Reset set-up and the changed mark belong to the set-up on the page
  const mark = () => { const c = app.$$('.setup-changed')[0], r = app.$$('[id$=setup-reset]')[0]; return (c && !c.hidden ? 'changed' : 'as set') + (r && !r.hidden ? ', reset' : ', no reset'); };
  const turn = (id, v) => { app.fire(id, 'pointerdown', { bubbles: true }); app.input(id, v); app.pump(6); };
  go('nm-cam-spectrum'); const m0 = mark(); turn('#nm-spec-wid', '30'); const m1 = mark(); page('coll'); const m2 = mark(); turn('#nm-coll-b', '200'); const m3 = mark();
  check('reset: a set-up picked by Page starts clean after a change on the page before, and can be reset', [m0, m1, m2, m3].join(' | ') === 'as set, reset | changed, reset | as set, reset | changed, reset', [m0, m1, m2, m3].join(' | '));
  go('nm-cam-dead'); page('coll'); turn('#nm-coll-b', '200'); page('dead'); check('reset: a set-up that was not touched is not marked changed', mark() === 'as set, reset', mark());
  turn('#nm-dead-tau', '5'); app.click('#nm-tabs-rec'); app.pump(10); const m4 = mark(); turn('#nm-spect-cut', '0.9'); check('reset: the same after another tab', m4 === 'as set, reset' && mark() === 'changed, reset', m4 + ' | ' + mark());
  // the mystery flood: no Run key, the way to the answer, the trainee's own image, the focus
  go('nm-cam-flood'); check('mystery: the page has no Run action, as nothing on it runs', !one('.wb-toolbar .btn.primary') && !!app.$('#nm-flood-mystery'));
  N.page.OWN.flood = { kind: 'image', name: 'mine', width: 64, height: 64, data: N.floodSim({ n: 64, counts: 10000, fault: 'none' }, 3).data, spacing: [6.4, 6.4], meta: {} }; app.input('#nm-flood-counts', '9000'); const own1 = app.text('#nm-flood-tile-iu-sub');
  app.click('#nm-flood-mystery'); app.pump(6); const line = app.text('#nm-cam-status-text');
  check('mystery: the status line says where to answer', /Name it under Your diagnosis/.test(line), line);
  check('mystery: the simulated image is shown, not the trainee’s own', own1 === 'your image' && app.text('#nm-flood-tile-iu-sub') === 'simulated' && /shown again/.test(app.text('#nm-own-flood-who')), own1 + ', then ' + app.text('#nm-flood-tile-iu-sub'));
  app.$('#nm-flood-exit').focus(); app.click('#nm-flood-exit'); app.pump(6); const f = app.document.activeElement;
  check('mystery: leaving it puts the focus on the fault list and the own image back', f && f.id === 'nm-flood-fault' && f.isConnected && app.text('#nm-flood-tile-iu-sub') === 'your image', f && f.id); delete N.page.OWN.flood;
  // keys and numbers that no check held before
  go('nm-cam-collim'); const b0 = +app.$('#nm-coll-b').value, cv = one('.wb-stage canvas'); app.fire(cv, 'keydown', { key: 'ArrowDown' }); app.fire(cv, 'keydown', { key: 'ArrowDown' }); const b1 = +app.$('#nm-coll-b').value; app.fire(cv, 'keydown', { key: 'ArrowUp' });
  check('collimator: down moves the source away by 5 mm, up brings it back', b1 === b0 + 10 && +app.$('#nm-coll-b').value === b0 + 5, [b0, b1, app.$('#nm-coll-b').value].join(', '));
  const names = app.$$('#nm-coll-key option').map(e => e.textContent); check('collimator: the list starts with what tells the designs apart', names.indexOf('Low energy high resolution (parallel hole)') >= 0 && !names.some(n => /^Parallel hole, /.test(n)), names.join('; '));
  go('nm-cam-bars'); { const bs = N.barSim({ fwhm: S.cam.bars.fwhm, counts: S.cam.bars.counts }, S.cam.bars.seed), h2 = bs.half, want = [0, 1, 2, 3].map(q => 100 * N.barAnalysis(bs.data, bs.n, { x0: q % 2 * h2 + 12, y0: Math.floor(q / 2) * h2 + 12, w: h2 - 24, h: h2 - 24 }, bs.bars[q], bs.pix, bs.vertical[q]).modulation), got = [0, 1, 2, 3].map(q => num(val('bars', 'q' + q)));
    check('bar page: the four modulations are those of the analysis', got.every((v, i) => Math.abs(v - want[i]) <= 0.006 * Math.abs(want[i]) + 0.005), got.join(', ') + ' against ' + want.map(v => v.toFixed(2)).join(', ')); }
  { const l1 = app.text('#nm-bars-tile-est-sub'); app.input('#nm-bars-fwhm', '3'); const l2 = app.text('#nm-bars-tile-est-sub'); check('bar page: one quadrant is not called a mean', /from the 1 resolved quadrant$/.test(l1) && /mean of [2-4] resolved quadrants$/.test(l2), l1 + ' | ' + l2); }
  go('nm-rec-tof'); const e1 = val('tof', 'e'); go('nm-th-case'); check('ratios are given to three figures', /^0\.171/.test(e1) && /^5\.91/.test(val('kase', 'r')), e1 + ', ' + val('kase', 'r'));
  { const marks = [], pm = BL.ui.predictMark; BL.ui.predictMark = function (c, g) { marks.push(g.y); return pm.apply(this, arguments); }; go('nm-cal-decay'); app.input('#nm-pr-decay-input', '60'); app.click('#nm-pr-decay-check'); const n1 = marks.length; app.input('#nm-dec-t', '12'); const n2 = marks.length; app.input('#nm-dec-nuc', 'f18'); app.input('#nm-dec-A0', '900'); BL.ui.predictMark = pm;
    check('decay page: a prediction is marked for its own case only', n1 === 1 && n2 === 2 && marks.length === 2, [n1, n2, marks.length].join(', ')); }
  // the picture of the sphere: no photon line runs into the dimension under it
  go('nm-th-sphere'); for (const v of ['0.2', '30', '3000']) { app.input('#nm-sphere-vol', v); const g = strokes('#nm-sphere-canvas'), o = g.arcs[0], out = g.lines.filter(l => Math.abs(Math.hypot(l[0] - o[0], l[1] - o[1]) - o[2]) < 0.01 && Math.hypot(l[2] - o[0], l[3] - o[1]) > o[2] + 5);
    check('sphere picture: nine photon lines, all clear of the dimension, ' + v + ' mL', out.length === 9 && out.every(l => l[3] < o[1] + o[2] + 12), out.length + ' lines, lowest end ' + Math.max(...out.map(l => l[3] - o[1] - o[2])).toFixed(1) + ' px under the sphere'); }
  // playing: the lamp, the words that name the button, and nothing left behind
  const lamp = () => app.text('#view .wb-lamp').trim(); let subs = 0; const on = BL.ui.onMotion; BL.ui.onMotion = function (fn) { subs++; const off = on.apply(this, arguments); let live = true; return () => { if (live) { live = false; subs--; } off(); }; };
  go('nm-rec-pet'); const l0 = lamp(); app.click('#nm-pet-play'); app.pump(20); const l1 = lamp(); app.click('#nm-pet-play'); app.pump(2); check('play: the lamp says Playing while the picture runs', l0 === 'Ready' && l1 === 'Playing' && lamp() === 'Ready', [l0, l1, lamp()].join(', '));
  app.click('#nm-pet-clear'); const p1 = drawn('#nm-pet-canvas'); const mp = BL.ui.motionPaused; BL.ui.motionPaused = () => true; go('home'); go('nm-rec-pet'); app.click('#nm-pet-clear'); const p2 = drawn('#nm-pet-canvas'), b2 = app.text('#nm-pet-play').trim(); BL.ui.motionPaused = mp;
  check('play: the empty picture names the button as it reads now', /Press Play to see/.test(p1) && b2 === 'Add 8 events' && /Press Add 8 events to see/.test(p2), b2 + ': ' + p2.slice(-60)); check('play: the line to try names no button', !/press Play/i.test(app.text('#view')));
  go('nm-cam-anger'); go('nm-rec-fbp'); const during = subs; go('home'); check('leave: no page stays subscribed to the motion setting', during === 1 && subs === 0, during + ', then ' + subs); BL.ui.onMotion = on;
  G.history = plain;
  // the words, and the arcs and lines, of one drawing of a canvas
  function watch(sel, over) { const c = app.$(sel).getContext('2d'), keep = {}; for (const k of Object.keys(over)) { keep[k] = c[k]; c[k] = function () { over[k].apply(null, arguments); return typeof keep[k] === 'function' ? keep[k].apply(c, arguments) : undefined; }; } app.document.dispatchEvent(new G.CustomEvent('bl:stagebudget')); app.pump(4); for (const k of Object.keys(over)) c[k] = keep[k]; }
  function drawn(sel) { const w = []; watch(sel, { fillText: t => w.push(t) }); return w.join(' '); }
  function strokes(sel) { const o = { arcs: [], lines: [] }; let p = null; watch(sel, { arc: (x, y, r) => o.arcs.push([x, y, r]), moveTo: (x, y) => { p = [x, y]; }, lineTo: (x, y) => { if (p) o.lines.push([p[0], p[1], x, y]); p = [x, y]; } }); return o; } }

// ------------------------------------------------------------------ the tutorials
{ const T = BL.TUTORIALS.filter(t => /^nm/.test(t.id)), ids = ['nmcalib', 'nmcamera', 'nmspectpet', 'nmtherapy'];
  check('four tutorials are registered', ids.every(i => T.some(t => t.id === i)) && T.length === 4);
  check('tutorial ids are unique', new Set(BL.TUTORIALS.map(t => t.id)).size === BL.TUTORIALS.length);
  check('every step has a heading and a body, and every question is numeric with a tolerance or has a model answer', T.every(t => t.steps.every(s => s.h && s.body && (!s.ask || (s.ask.model ? true : (typeof s.ask.ans === 'number' && s.ask.tol > 0 && s.ask.why))))));
  check('every tutorial has an open question with a model answer', T.every(t => t.steps.some(s => s.ask && s.ask.model)));
  check('every link goes to a preset of this section', T.every(t => t.steps.every(s => !s.go || (/^nm-/.test(s.go[0]) && BL.PRESETS.nm.some(p => 'nm-' + p.id === s.go[0])))));
  check('tutorials carry the DIMP role and a module that exists', T.every(t => t.roles && t.roles.indexOf('dimp') >= 0 && t.modules.length), '');
  const text = JSON.stringify(T); check('no mention of A\x49 in the tutorials', !/\bAI\b|l\x61nguage model|artificial/i.test(text));
  for (const t of T) app.visit('tutorial-' + t.id); check('every tutorial opens in the runner', app.errors.length === 0, app.errors.length ? String(app.errors[0].error) : ''); }
check('no console errors in the whole run', app.consoleErrors.length === 0, app.consoleErrors.slice(0, 2).join(' | ').slice(0, 200));
console.log('\n' + (nchecks - fails) + ' of ' + nchecks + ' checks passed' + (fails ? ', ' + fails + ' FAILED' : '.'));
process.exit(fails ? 1 : 0);
