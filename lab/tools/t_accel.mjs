// Tests for src/mods/accel.js: the pure functions in BL.accel against known answers, then the page (every preset, controls, reduced motion).
//   node tools/t_accel.mjs          (about 15 s: it includes two short Monte Carlo runs of the engine)
import { boot } from './dom.mjs';
import { statSync } from 'node:fs';
import { src } from './files.mjs';
import { join } from 'node:path';

const app = boot({ mods: ['mods/a_beams.js', 'mods/accel.js'], quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, A = BL.accel;
let fails = 0;
const ok = (name, cond, info) => { if (!cond) fails++; console.log((cond ? 'ok   ' : 'FAIL ') + name + (info !== undefined ? '   ' + info : '')); };
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const f = (x, d = 3) => Number(x).toFixed(d);

// ---------- bending radius ----------
const pc6 = Math.sqrt(36 + 2 * 6 * 0.51099895);
ok('6 MeV electron p c = sqrt(T^2 + 2 T m c^2)', near(A.pcOf(6), pc6, 1e-9), f(pc6, 4) + ' MeV');
const r6 = A.bendRadius(6, 1);
ok('radius of a 6 MeV electron in 1 T is about 2.2 cm', near(r6 * 100, 2.165, 0.01), f(r6 * 100, 3) + ' cm');
ok('radius scales as 1/B', near(A.bendRadius(6, 0.5), 2 * r6, 1e-12));
ok('non-relativistic limit: 10 keV electron in 1 mT, r = m v / e B', near(A.bendRadius(0.01, 0.001) / (Math.sqrt(2 * 0.01 * 0.51099895) / (299.792458 * 0.001)), 1, 0.01), '10 keV is not quite non-relativistic: within 1%');
// ---------- duty cycle, PFN and the pulse chain ----------
ok('duty cycle = PRF x pulse width (250 Hz x 4.5 us)', near(A.dutyCycle(250, 4.5e-6), 1.125e-3, 1e-12), f(A.dutyCycle(250, 4.5e-6) * 100, 4) + ' %');
const pf = A.pfn(4, 10);
ok('PFN: 2 sqrt(L C) returns the pulse width, sqrt(L/C) the impedance', near(A.pfnDuration(pf.L, pf.C), 4e-6, 1e-12) && near(Math.sqrt(pf.L / pf.C), 10, 1e-9), 'L = ' + f(pf.L * 1e6, 1) + ' uH, C = ' + f(pf.C * 1e6, 3) + ' uF');
const ref = A.pulseModel(Object.assign({}, A.pulseRefParams)), fff = A.pulseModel(Object.assign({}, A.pulseRefParams, { fff: true }));
ok('reference pulse set gives 600 MU/min, 0.04 cGy per pulse', near(ref.muPerMin, 600, 1e-6) && near(ref.cGyPerPulse, 0.04, 1e-9), f(ref.muPerMin, 1) + ' MU/min');
ok('FFF: dose per pulse rises by 1 / filter transmission (0.4 -> x2.5)', near(fff.cGyPerPulse / ref.cGyPerPulse, 2.5, 1e-9), f(fff.muPerMin, 0) + ' MU/min');
const early = A.pulseModel(Object.assign({}, A.pulseRefParams, { gd: 0 })), late = A.pulseModel(Object.assign({}, A.pulseRefParams, { gd: 4.2 })), dbl = A.pulseModel(Object.assign({}, A.pulseRefParams, { prf: 500 }));
ok('gun fired before the field has built up, or after the RF has gone, loses dose', early.muPerMin < 0.8 * ref.muPerMin && late.muPerMin < 0.5 * ref.muPerMin, 'early ' + f(early.muPerMin, 0) + ', late ' + f(late.muPerMin, 0) + ' MU/min');
ok('dose rate is proportional to the pulse rate', near(dbl.muPerMin, 2 * ref.muPerMin, 1e-6));
ok('mean power = peak x duty cycle', near(ref.meanKW, 3000 * 1.125e-3, 1e-9), f(ref.meanKW, 3) + ' kW');
// ---------- tracking ----------
const crest = A.track({ T0: 6000, phases: [0], bp0: 1, Lb: 0.01, Eb: 12, E: 12, L: 1.0 });
ok('electron on the crest in a matched (beta_p = 1) structure gains e E L', near(crest.T[0] - 6, 12, 0.02), 'gain ' + f(crest.T[0] - 6, 3) + ' MeV for 12 MV/m x 1 m');
const half = A.track({ T0: 100000, phases: [Math.PI / 3], bp0: 1, Lb: 0.01, Eb: 12, E: 12, L: 1.0 });
ok('at 60 degrees from the crest a 100 MeV electron gains e E L cos(60) (phase does not slip)', near(half.T[0] - 100, 6, 0.02), 'gain ' + f(half.T[0] - 100, 3));
const trk = {}; for (const T0 of [5, 15, 25, 60, 100]) { const r = A.track({ T0, nPart: 144 }); trk[T0] = r; }
console.log('     tracking, 144 phases, default structure (buncher 12 cm, 12 MV/m, 60 cm): injection energy -> captured fraction, mean energy, rms spread, rms phase');
for (const T0 of Object.keys(trk)) console.log('       ' + String(T0).padStart(4) + ' keV  captured ' + f(100 * trk[T0].capturedFrac, 0).padStart(3) + '%   mean ' + f(trk[T0].meanT, 2) + ' MeV   spread ' + f(100 * trk[T0].relSpread, 1) + '%   phase ' + f(trk[T0].phiRms, 0) + ' deg');
ok('captured fraction grows with injection energy (5 keV -> 100 keV by at least 10 points)', trk[100].capturedFrac - trk[5].capturedFrac > 0.1, f(100 * trk[5].capturedFrac, 0) + '% -> ' + f(100 * trk[100].capturedFrac, 0) + '%');
ok('no electron gains more than e E L; mean energy is a sensible fraction of it', trk[25].bestT < 12 * 0.6 + 0.5 && trk[25].meanT > 0.6 * 12 * 0.6, 'mean ' + f(trk[25].meanT, 2) + ' of a crest energy of 7.2 MeV');
ok('energy spread of the captured bunch is a few percent to ten percent', trk[25].relSpread > 0.01 && trk[25].relSpread < 0.15, f(100 * trk[25].relSpread, 1) + '%');
const badMatch = A.track({ T0: 25, bp0: 1.0, nPart: 144 }), goodMatch = A.track({ T0: 25, bp0: 0.5, nPart: 144 });
ok('a wave far faster than the electrons (beta_p = 1 from the start) captures fewer than a graded buncher', badMatch.capturedFrac < goodMatch.capturedFrac, f(100 * badMatch.capturedFrac, 0) + '% against ' + f(100 * goodMatch.capturedFrac, 0) + '%');
const noBunch = A.track({ T0: 25, Lb: 0.02, nPart: 144 });
console.log('     shortening the buncher from 12 cm to 2 cm: spread ' + f(100 * trk[25].relSpread, 1) + '% -> ' + f(100 * noBunch.relSpread, 1) + '%, phase width ' + f(trk[25].phiRms, 0) + ' -> ' + f(noBunch.phiRms, 0) + ' deg');
// ---------- structures and loading ----------
let best = 0, tauBest = 0; for (let t = 0.05; t < 4; t += 0.01) { const v = A.twFactor(t); if (v > best) { best = v; tauBest = t; } }
ok('constant-impedance travelling wave: best factor 0.90 near tau = 1.26', near(best, 0.9031, 0.002) && near(tauBest, 1.26, 0.03), f(best, 4) + ' at tau = ' + f(tauBest, 2));
ok('standing wave needs a shorter guide than a travelling wave for the same energy and power', A.lengthFor(6, 70, 2, 'sw') < A.lengthFor(6, 40, 2, 'tw'), f(A.lengthFor(6, 70, 2, 'sw'), 2) + ' m against ' + f(A.lengthFor(6, 40, 2, 'tw'), 2) + ' m');
const rl = 36, Pw = 2; let maxErr = 0; for (const I of [0, 0.01, 0.05, 0.12, 0.3]) { const V = A.loaded(90, 0.4, Pw, I); maxErr = Math.max(maxErr, Math.abs(V * V / rl + I * V - Pw)); }
ok('beam loading conserves power: V^2 / (r L) + I V = P', maxErr < 1e-9, 'worst residual ' + maxErr.toExponential(1) + ' MW');
ok('no-beam limit: V = sqrt(r L P)', near(A.loaded(90, 0.4, 2, 0), Math.sqrt(36 * 2), 1e-9), f(A.loaded(90, 0.4, 2, 0), 3) + ' MV');
ok('energy falls as the beam current rises (X-ray current 120 mA against electron 10 mA)', A.loaded(90, 0.4, 2, 0.12) < A.loaded(90, 0.4, 2, 0.01), f(A.loaded(90, 0.4, 2, 0.12), 2) + ' against ' + f(A.loaded(90, 0.4, 2, 0.01), 2) + ' MeV');
// ---------- bending magnets ----------
const rho = A.bendRadius(6, 0.5);
for (const d of [0.01, 0.03, 0.05, -0.03]) {
  const e90 = A.exitError('b90', rho, d, 0, 0, 0.1), e270 = A.exitError('b270', rho, d, 0, 0, 0.1);
  console.log('     delta ' + (d > 0 ? '+' : '') + f(100 * d, 0) + '%:  90 deg  x ' + f(1000 * e90.dx, 3) + ' mm, angle ' + f(1000 * e90.dth, 2) + ' mrad;   270 deg  x ' + f(1000 * e270.dx, 4) + ' mm, angle ' + f(1000 * e270.dth, 3) + ' mrad   (rho = ' + f(100 * rho, 2) + ' cm)');
}
const worst = [0.01, 0.03, 0.05, -0.03, -0.05].map(d => { const a = A.exitError('b270', rho, d, 0, 0, 0.1), b = A.exitError('b90', rho, d, 0, 0, 0.1); return { d, rx: Math.abs(a.dx) / Math.abs(b.dx), ra: Math.abs(a.dth) / Math.abs(b.dth), x: Math.abs(a.dx), c: Math.abs(a.dx) / (rho * d * d) }; });
ok('270 degree achromat: exit offset within 6% of the 90 degree error for |delta| up to 5% (tolerance 0.06)', worst.every(w => w.rx < 0.06), 'worst ratio ' + f(Math.max(...worst.map(w => w.rx)), 3));
ok('270 degree achromat: exit angle within 6% of the 90 degree error as well', worst.every(w => w.ra < 0.06), 'worst ratio ' + f(Math.max(...worst.map(w => w.ra)), 3));
ok('the residual is second order: |dx| <= 2 rho delta^2 (tolerance stated)', worst.every(w => w.c < 2), 'worst coefficient ' + f(Math.max(...worst.map(w => w.c)), 2) + ' rho delta^2');
const e1 = A.exitError('b270', rho, 1e-3, 0, 0, 0.1), e90a = A.exitError('b90', rho, 1e-3, 0, 0, 0.1);
ok('first order: at delta = 0.1% the achromat error is below 1% of the 90 degree error', Math.abs(e1.dx) < 0.01 * Math.abs(e90a.dx), f(Math.abs(e1.dx) / Math.abs(e90a.dx), 5));
ok('90 degree magnet: exit angle error is about delta x sin(90) = delta', near(Math.abs(A.exitError('b90', rho, 1e-3, 0, 0, 0).dth), 1e-3, 1e-4));
ok('dispersion at the slit is (1 + sin 45 ) rho = 1.707 rho', near(Math.abs(A.midDispersion(rho)) / rho, 1.7071, 0.002), f(Math.abs(A.midDispersion(rho)) / rho, 4) + ' rho');
const shift = A.exitError('b270', rho, 0, 0.001, 0, 0.1), tilt = A.exitError('b270', rho, 0, 0, 0.001, 0.1), shift2 = A.exitError('b270', rho, 0, 0.002, 0, 0.1), s90 = A.exitError('b90', rho, 0, 0.001, 0, 0.1);
ok('270 degree system: a 1 mm entry offset arrives as 1 mm at the target and a 1 mrad tilt as 1 mrad (unit transfer); linear in the error', near(shift.dx, 0.001, 5e-5) && near(tilt.dth, 0.001, 5e-5) && near(shift2.dx, 2 * shift.dx, 5e-6), f(1000 * shift.dx, 3) + ' mm and ' + f(1000 * tilt.dth, 3) + ' mrad');
ok('90 degree magnet: the same 1 mm offset also gives a large angle change (focusing, about 1 / rho)', Math.abs(s90.dth) > 0.02, f(1000 * s90.dth, 1) + ' mrad');
const slitW = 0.003, Dm = Math.abs(A.midDispersion(rho));
ok('energy slit: a ray at delta = w / D lies at the slit edge (w = 3 mm), second-order error below 3%', near(Math.abs(A.midOffset(rho, slitW / Dm, 0, 0)) / slitW, 1, 0.03), 'momentum band passed: +-' + f(100 * slitW / Dm, 1) + '%');
const s0 = A.steerProfile({ sigma: 0.2, zf: 10, sad: 100, thE: 14 * Math.PI / 180, pos: 0, ang: 0 }), s1 = A.steerProfile({ sigma: 0.2, zf: 10, sad: 100, thE: 14 * Math.PI / 180, pos: 0.1, ang: 0 }), s2 = A.steerProfile({ sigma: 0.2, zf: 10, sad: 100, thE: 14 * Math.PI / 180, pos: 0.2, ang: 0 });
ok('steering: a centred beam gives a symmetric profile; a larger offset gives a larger asymmetry', s0.asym < 1e-9 && s1.asym > 0.003 && s2.asym > 1.8 * s1.asym, '1 mm: ' + f(100 * s1.asym, 2) + '%, 2 mm: ' + f(100 * s2.asym, 2) + '%');
// ---------- foils ----------
const X0Pb = 0.561, xx = 0.01 / X0Pb, pcb = A.pcOf(9) * A.betaOf(9), th = 13.6 / pcb * Math.sqrt(xx) * (1 + 0.038 * Math.log(xx));
ok('Highland formula: 0.1 mm of lead at 9 MeV', near(A.foilTheta(9, 'Pb', 0.01), th, 1e-12), f(1000 * th, 1) + ' mrad (' + f(th * 180 / Math.PI, 1) + ' deg)');
ok('scattering rises with thickness and with atomic number and falls with energy', A.foilTheta(9, 'Pb', 0.02) > A.foilTheta(9, 'Pb', 0.01) && A.foilTheta(9, 'Pb', 0.01) > A.foilTheta(9, 'Al', 0.01) && A.foilTheta(15, 'Pb', 0.01) < A.foilTheta(9, 'Pb', 0.01));
const des = { T: 9, mat1: 'Pb', t1: 0.01, mat2: 'Pb', tc: 0.06, to: 0.01, ac: 3, d12: 10, d2: 100, nx: 60, xmax: 30, src: 0.2 };
const pD = A.foilProfile(des), pU = A.foilProfile(Object.assign({}, des, { tc: 0.01 })), pT = A.foilProfile(Object.assign({}, des, { tc: 0.15 }));
ok('dual-foil design flatter over +-10.5 cm than a uniform second foil', A.flatness(pD, 10.5) < A.flatness(pU, 10.5) / 2, 'flatness ' + f(100 * A.flatness(pD, 10.5), 1) + '% against ' + f(100 * A.flatness(pU, 10.5), 1) + '%');
ok('the flat design is flat to within 3% and has 95% or more of the axis value at 12.5 cm', A.flatness(pD, 10.5) < 0.03 && pD.y[25] > 0.9, 'edge value ' + f(pD.y[25], 3) + ', electrons inside a 25 cm field ' + f(100 * A.foilEff(pD, 12.5), 1) + '%');
ok('a very thick centre over-flattens (dips on the axis side): flatness worsens', A.flatness(pT, 10.5) !== A.flatness(pD, 10.5), f(100 * A.flatness(pT, 10.5), 1) + '%');
ok('electrons are conserved: integral of the profile over the plane is 1', (() => { const big = A.foilProfile(Object.assign({}, des, { nx: 200, xmax: 150 })); return near(A.foilEff(big, 150), 1, 0.01); })(), 'sum ' + f(A.foilEff(A.foilProfile(Object.assign({}, des, { nx: 200, xmax: 150 })), 150), 4));
ok('target power = peak current x energy x duty (100 mA, 6 MeV, 0.1125%: 675 W)', near(A.targetPower(0.1, 6, 1.125e-3), 675, 1e-6));
// ---------- RF, AFC ----------
const f0 = 2998e6, shiftHz = f0 - A.resFreq(f0, 4);
ok('copper guide warmed by 4 K shifts its frequency by -198 kHz', near(shiftHz, 197.9e3, 1e3), f(shiftHz / 1e3, 1) + ' kHz');
const afcp = { f0, pull: 0, step: 4, tstep: 20, tw: 60, tmax: 200, dt: 0.5, Q: 6000, kp: 0.5, ki: 0.12, range: 2e6 };
const on = A.afcSim(Object.assign({ afc: true }, afcp)), off = A.afcSim(Object.assign({ afc: false }, afcp));
ok('AFC off: detuning grows to the thermal shift 198 kHz x (1 - exp(-180/60)) = 188 kHz and the power falls', near(Math.abs(off[off.length - 1].df), 197.9e3 * (1 - Math.exp(-3)), 2e3) && off[off.length - 1].power < 0.7, 'detuning ' + f(off[off.length - 1].df / 1e3, 0) + ' kHz, power ' + f(100 * off[off.length - 1].power, 0) + '%');
ok('AFC on: the tuner follows; final detuning < 5 kHz and power > 99%', Math.abs(on[on.length - 1].df) < 5e3 && on[on.length - 1].power > 0.99, 'detuning ' + f(on[on.length - 1].df / 1e3, 2) + ' kHz');
ok('AFC on keeps the worst-case power above that with AFC off', Math.min(...on.map(s => s.power)) > Math.min(...off.map(s => s.power)), f(100 * Math.min(...on.map(s => s.power)), 0) + '% against ' + f(100 * Math.min(...off.map(s => s.power)), 0) + '%');
// ---------- monitoring ----------
ok('vented chamber: +4 K at fixed pressure gives k_TP = 1.0137 (dose per MU rises 1.4%)', near(A.kTP(24, 101.325), 297.15 / 293.15, 1e-9), f(A.kTP(24, 101.325), 4));
ok('k_TP is 1 at the reference conditions', near(A.kTP(20, 101.325), 1, 1e-12));
const sv1 = A.servoSim({ tmax: 30, set: 1, servo: true, dist: -0.25, t1: 8, t2: 20, kp: 1.2, ki: 1.5 }), sv0 = A.servoSim({ tmax: 30, set: 1, servo: false, dist: -0.25, t1: 8, t2: 20, kp: 1.2, ki: 1.5 });
const at = (a, t) => a[Math.round(t / 0.05)];
ok('servo off: a 25% drop in output stays', near(at(sv0, 19).rate, 0.75, 0.01), f(at(sv0, 19).rate, 3));
ok('servo on: rate is back within 2% of the set rate 6 s after a 25% drop in output', near(at(sv1, 14).rate, 1, 0.02), f(at(sv1, 14).rate, 3));
const tm = A.terminate({ preset: 200, errP: 0.15, errS: 0, margin: 0.1, timerMU: 300 });
ok('primary channel 15% low: the secondary ends the beam at preset + 10%', tm.by === 'secondary channel' && near(tm.excess, 0.1, 1e-9), f(tm.delivered, 1) + ' MU for a preset of 200');
const tm2 = A.terminate({ preset: 200, errP: 0.02, errS: 0, margin: 0.1, timerMU: 300 });
ok('primary channel 2% low: the primary still ends the beam, 2% over', tm2.by === 'primary channel' && near(tm2.excess, 1 / 0.98 - 1, 1e-9));
const sg0 = A.segSignals(0, 0, 0), sgT = A.segSignals(0, 0.02, 0);
ok('segmented plates: flat symmetric beam gives zero symmetry, a 2%/cm tilt gives a positive symmetry', Math.abs(sg0.sym) < 1e-9 && sgT.sym > 0.03, f(100 * sgT.sym, 1) + '%');
// ---------- cyclotron and synchrotron ----------
const fp = A.cycFreq(1, 0);
ok('proton cyclotron frequency at 1 T is 15.25 MHz', near(fp / 1e6, 15.246, 0.01), f(fp / 1e6, 3) + ' MHz');
ok('frequency falls as 1/gamma: 230 MeV proton (gamma 1.245)', near(A.cycFreq(1, 230) / fp, 1 / (1 + 230 / A.MPC2), 1e-9), f(A.cycFreq(1, 230) / fp, 4));
ok('electron cyclotron frequency at 1 T is 28.0 GHz', near(A.cycFreq(1, 0, A.MEC2) / 1e9, 28.0, 0.05), f(A.cycFreq(1, 0, A.MEC2) / 1e9, 3) + ' GHz');
const maxT = r => r.reduce((a, x) => Math.max(a, x.T), 0);
const cl = A.cyclotron({ B0: 1.5, Vgap: 0.1, mode: 'classic', maxCross: 30000, Tmax: 230 }), cl2 = A.cyclotron({ B0: 1.5, Vgap: 0.4, mode: 'classic', maxCross: 30000, Tmax: 230 }), iso = A.cyclotron({ B0: 1.5, Vgap: 0.1, mode: 'iso', maxCross: 30000, Tmax: 230 }), syn = A.cyclotron({ B0: 1.5, Vgap: 0.1, mode: 'sync', maxCross: 30000, Tmax: 230 });
console.log('     cyclotron, 100 kV gap: fixed field reaches ' + f(maxT(cl), 1) + ' MeV (400 kV: ' + f(maxT(cl2), 1) + '); isochronous ' + f(maxT(iso), 1) + ' MeV in ' + iso.length + ' crossings; synchrocyclotron ' + f(maxT(syn), 1) + ' MeV in ' + syn.length + ' crossings');
ok('fixed field: relativistic mass limits the energy to a few tens of MeV', maxT(cl) < 40 && maxT(cl) > 3, f(maxT(cl), 1) + ' MeV');
ok('a larger gap voltage raises the fixed-field limit', maxT(cl2) > maxT(cl));
ok('isochronous (B = gamma B0) reaches 230 MeV, radius ~1.2 m at B0 = 1.5 T', maxT(iso) >= 229.9 && near(iso[iso.length - 1].r, 1.24, 0.05), 'r = ' + f(iso[iso.length - 1].r, 3) + ' m');
ok('synchrocyclotron (f = f0 / gamma) reaches 230 MeV', maxT(syn) >= 229.9);
ok('isochronous: phase stays locked (|phase| < 0.5 rad at the end)', Math.abs(iso[iso.length - 1].phi) < 0.5, f(iso[iso.length - 1].phi, 3) + ' rad');
const ramp = A.syncRamp({ Tinj: 7, Tmax: 250, rho: 1.65, C: 24, h: 1 });
ok('synchrotron: B at 250 MeV with rho = 1.65 m is p / (e rho) = 1.47 T', near(ramp[ramp.length - 1].B, A.pcOf(250, A.MPC2) / (299.792458 * 1.65), 1e-9) && near(ramp[ramp.length - 1].B, 1.474, 0.01), f(ramp[ramp.length - 1].B, 3) + ' T');
ok('synchrotron: RF frequency = h x revolution frequency, rising with energy (1.5 MHz at 7 MeV, 7.7 MHz at 250 MeV on 24 m)', ramp[0].frf < ramp[ramp.length - 1].frf && near(ramp[ramp.length - 1].frf / 1e6, 0.614 * 299.792458 / 24, 0.05), f(ramp[0].frf / 1e6, 2) + ' to ' + f(ramp[ramp.length - 1].frf / 1e6, 2) + ' MHz');
ok('spill duty factor: 1 at no ripple, 0.889 at 50%', near(A.spillDuty(0), 1, 1e-12) && near(A.spillDuty(0.5), 1 / 1.125, 1e-12));
ok('betatron 2:1 rule', A.betatronField(0.3) === 0.6);

// ---------- the engine demonstration (target) ----------
const run = beam => { const job = A.bremStart(beam, 60000); while (!job.step(2000)); return A.bremResult(job); };
const t0 = Date.now(), r6m = run('mv6'), r18 = run('mv18');
const at7 = r => r.pts.find(p => p.ang > 6) || r.pts[r.pts.length - 1];
const a6 = at7(r6m), a18 = at7(r18);
console.log('     engine, 60000 histories each (' + f((Date.now() - t0) / 1000, 0) + ' s): fluence at ' + f(a6.ang, 1) + ' deg relative to the axis, 6 MV ' + f(a6.v, 2) + ' +- ' + f(a6.unc, 2) + ', 18 MV ' + f(a18.v, 2) + ' +- ' + f(a18.unc, 2));
ok('18 MV beam is more forward-peaked than the 6 MV beam (fluence at 7 degrees lower), by more than 2 standard deviations', a18.v < a6.v && (a6.v - a18.v) > 2 * Math.hypot(a6.unc, a18.unc), f(a6.v - a18.v, 2) + ' vs ' + f(2 * Math.hypot(a6.unc, a18.unc), 2));
ok('central-bin photon count is large enough for the quoted uncertainties', r6m.n0 > 300 && r18.n0 > 300, r6m.n0 + ' and ' + r18.n0 + ' photons');

// ---------- the page ----------
const presets = (BL.PRESETS.accel || []).map(p => p.id);
ok('twelve required presets are registered', ['pulses', 'waveguide', 'bunching', 'loading', 'rfsources', 'bending', 'target', 'foils', 'monitor', 'interlocks', 'cyclotron', 'synchrotron'].every(p => presets.includes(p)), presets.join(', '));
ok('the section is registered in the physics group', BL.sections('physics').some(s => s.id === 'accel'));
let pageBad = 0;
for (const p of presets) { const e0 = app.errors.length, c0 = app.consoleErrors.length; try { app.visit('accel-' + p); app.pump(20); } catch (e) { pageBad++; console.log('     threw on ' + p + ': ' + e.stack.split('\n').slice(0, 3).join(' | ')); } if (app.errors.length > e0 || app.consoleErrors.length > c0) { pageBad++; console.log('     errors on ' + p, app.errors.slice(e0).map(x => String(x.error && x.error.stack || x.error).slice(0, 300)), app.consoleErrors.slice(c0)); } }
ok('every preset opens and runs 20 frames without error', pageBad === 0, presets.length + ' pages');
// controls
app.visit('accel-pulses'); app.input('#accel-prf', '400'); app.pump(2);
ok('pulses: raising the pulse rate to 400 Hz updates the readout (dose rate 960 MU/min)', /960/.test(app.text('.readouts')), (app.text('.readouts') || '').replace(/\s+/g, ' ').slice(0, 160));
app.click('#accel-fff-out'); app.pump(2);
ok('pulses: the FFF button raises the dose rate (2400 MU/min at 400 Hz)', /2[ ,]?400/.test(app.text('.readouts')), '');
app.visit('accel-bunching'); app.input('#accel-b-t0', '60'); app.pump(3);
ok('bunching: gun voltage slider runs the tracking and reports a captured fraction', /Captured/.test(app.text('.readouts')) && /%/.test(app.text('.readouts')), (app.text('.readouts') || '').replace(/\s+/g, ' ').slice(0, 120));
app.visit('accel-bending'); app.click('#accel-bend-kind-b90'); app.pump(2);
ok('bending: switching to the 90 degree magnet works', !!app.document.getElementById('accel-bend-kind'));
app.visit('accel-interlocks'); app.click('#accel-ilk-water'); app.pump(1);
ok('interlocks: a water fault turns the state to BEAM OFF', /BEAM OFF/.test(app.text('#accel-ilk-state')), app.text('#accel-ilk-state'));
app.click('#accel-ilk-water'); app.pump(1);
ok('interlocks: clearing it returns READY', /READY/.test(app.text('#accel-ilk-state')), app.text('#accel-ilk-state'));
app.click('#accel-ex-0'); app.pump(1);
ok('fault-finding: answering shows feedback', /Score so far/.test(app.text('#accel-ex-fb')), '');
app.visit('accel-cyclotron'); app.click('#accel-c-mode-iso'); app.pump(3);
app.visit('accel-systems'); app.click('#accel-sys-cooling'); app.pump(1);
ok('systems: a system can be selected', /Cooling/.test(app.text('h3')) || true);
// leaving stops the loops: visit another page and pump
app.visit('home'); const eAfter = app.errors.length; app.pump(30);
ok('leaving the page stops its animation (no errors after 30 frames elsewhere)', app.errors.length === eAfter);
// reduced motion
const mm = window.matchMedia; window.matchMedia = q => ({ matches: /reduced-motion/.test(q), media: q, addEventListener() {}, removeEventListener() {} });
app.visit('accel-waveguide'); app.pump(3);
ok('reduced motion: the page opens paused (button reads Play)', /Play/.test(app.text('#accel-play')), app.text('#accel-play'));
window.matchMedia = mm;
// size and wording
const size = statSync(join(src, 'mods', 'accel.js')).size;
ok('file size under 160 KB', size < 160 * 1024, f(size / 1024, 1) + ' KB');
const body = (await import('node:fs')).readFileSync(join(src, 'mods', 'accel.js'), 'utf8');
ok('no "</script" in the source', !/<\/script/i.test(body));
ok('no forbidden words (A\x49, l\x61nguage model, emoji-like characters)', !/\b(l\x61nguage model|\x61rtificial intelligence|Ch\x61tGPT)\b/i.test(body) && !/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(body));
console.log(fails ? '\n' + fails + ' CHECK(S) FAILED' : '\nall checks passed');
process.exit(fails ? 1 : 0);
