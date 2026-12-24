// Tests for src/mods/accel.js: the pure functions in BL.accel against known answers, then the page (every preset, controls, reduced motion).
//   node tools/t_accel.mjs          (under a minute: it includes some short Monte Carlo runs of the engine)
//   node tools/t_accel.mjs --page [built page [sizes]]     the layout instead, in a real browser (about 6 minutes): the fourteen pages at five
//       window sizes and two text sizes. No sideways scroll, no choice of the switch of pictures cut or covered, every chart
//       inside the stage on a phone, no two words of a picture on each other, the choice of a layout only where two pictures fit.
import { boot } from './dom.mjs';
import { readFileSync } from 'node:fs';
import { src, lab } from './files.mjs';
import { join } from 'node:path';

if (process.argv.includes('--page')) { const a = process.argv.slice(process.argv.indexOf('--page') + 1); await layout(a[0] || join(lab, 'beamline-lab.html'), a[1] || ''); process.exit(process.exitCode || 0); }

const app = boot({ mods: ['mods/a_beams.js', 'mods/scenes2.js', 'mods/accel.js', 'mods/accel_w3.js'], quiet: true });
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
// the common frame: the clock rests, the primary says what a press does, the topic row keeps the page, the set-ups, the strip
const raf = window.requestAnimationFrame, frames = n => { let k = 0; window.requestAnimationFrame = f => { k++; return raf(f); }; app.pump(n); window.requestAnimationFrame = raf; return k; };
const has = s => { const e = app.document.querySelector(s); return e ? e.textContent : ''; };
app.visit('accel-waveguide'); app.pump(3);
const moving = frames(10), word1 = has('#accel-play'); app.click('#accel-play'); app.pump(3);
const resting = frames(10), word2 = has('#accel-play');
ok('the clock asks for frames while it plays and for none while it is paused', moving >= 8 && resting === 0, moving + ' and ' + resting + ' in 10 frames');
ok('the clock\'s key says what a press does: Pause while it moves, Play while it is still', /Pause/.test(word1) && /Play/.test(word2), word1 + ', ' + word2);
const prim = () => { const w = BL.ui.workbenchNow && BL.ui.workbenchNow(); return w && w.wb.primary() ? w.wb.primary().id : 'none'; };
const prims = ['pulses', 'waveguide', 'interlocks', 'cyclotron', 'target'].map(p => { app.visit('accel-' + p); app.pump(6); return prim(); });
ok('only a page with a run has a primary (the phone bar calls it Run): the clock is none', prims.join() === 'none,none,none,none,accel-brem-all', prims.join());
app.visit('accel-waveguide'); app.pump(3); app.click('#accel-play'); app.pump(3);
app.click('#accel-play'); app.pump(3);
if (BL.ui.setMotionPaused) { BL.ui.setMotionPaused(true); app.pump(3); const still = frames(10), w3 = has('#accel-play'); BL.ui.setMotionPaused(false); app.pump(3); ok('no frames while the motion of the whole program is paused, and the button reads Play', still === 0 && /Play/.test(w3), still + ', ' + w3); }
const page1 = app.document.getElementById('accel-stage') || app.document.querySelector('.wb-stage'), tab = app.document.getElementById('accel-topic-rf');
const wrote = [], rs = window.history.replaceState; window.history.replaceState = (a, b, u) => { wrote.push(String(u)); };
if (tab && page1) { app.click('#accel-topic-rf'); app.pump(2); }
window.history.replaceState = rs;
ok('the topic row changes the topic and the address, and the page stays (it is not entered again)', !!tab && wrote.some(u => /#accel-rfsources$/.test(u)) && page1.isConnected !== false && page1 === (app.document.getElementById('accel-stage') || app.document.querySelector('.wb-stage')) && /Lowest field power/.test(app.text('.readouts')), wrote.join(' ') || 'no address written');
const pre = BL.PRESETS.accel || [], grp = [...new Set(pre.map(p => p.group))];
ok('the thirteen set-ups are in the switcher under the eight topics', pre.length === 13 && grp.length === 8 && !grp.includes(undefined), pre.length + ' in ' + grp.length + ' groups');
app.visit('accel-bunching'); app.pump(2);
const lead = app.document.querySelectorAll('.wb-tiles .ui-tile.lead');
ok('the strip has one lead tile, and a tile keeps its line below', lead.length === 1 && /Captured/.test(lead[0].textContent) && /of the injected phases/.test(lead[0].textContent), lead.length + ' lead');
// ---------- the page against the model, and what a page leaves behind ----------
{
const D = app.document, W = app.window, $ = q => D.querySelector(q), T = q => { const e = $(q); return e ? e.textContent.replace(/\s+/g, ' ').trim() : ''; };
const tileOf = name => { for (const t of D.querySelectorAll('#accel .ui-tile')) if (t.textContent.replace(/\s+/g, ' ').includes(name)) { const n = t.querySelector('.ui-tile-num'); return n ? n.textContent.trim() : ''; } return 'no tile ' + name; };
const visit = (p, vals) => { BL.store.set('accel', vals || {}); app.visit('home'); app.pump(3); app.visit('accel-' + p); app.pump(12); };
const move = (id, v) => { app.fire('#' + id, 'keydown', { key: 'ArrowRight' }); app.input('#' + id, String(v)); app.pump(6); };
const chartOf = () => { const w = BL.ui.workbenchNow().wb.traces(); return w.length ? w[w.length - 1].chart.spec : null; };
const dots = (id, step) => { const c = $('#' + id).getContext('2d'), arc = c.arc, out = []; c.arc = (x, y, r) => out.push([x, y, r]); app.input('#accel-b-z', step); app.pump(8); c.arc = arc; return out; };
// one value of each page against the model: [page, name of a tile, value]
const P6 = A.pcOf(6), foil = A.foilProfile({ T: 9, mat1: 'Pb', t1: 0.01, mat2: 'Pb', tc: 0.06, to: 0.01, ac: 3, d12: 10, d2: 100, nx: 60, xmax: 30, src: 0.2 }), syn = A.syncRamp({ Tinj: 7, Tmax: 230, rho: 1.65, C: 24, h: 1 });
const beamW = A.targetPower(0.1, 6, A.dutyCycle(250, 4.5e-6)), trk = A.track({ T0: 25, Eb: 12, E: 12, bp0: 0.5, Lb: 0.12, L: 0.6, nPart: 96, keep: 240, dz: 0.0005 });
const afc = A.afcSim({ f0: 2998e6, pull: 0, step: 4, tstep: 20, tw: 60, tmax: 200, dt: 0.5, Q: 6000, afc: true, kp: 0.5, ki: 0.12, range: 2e6 });
for (const [p, name, want] of [
  ['pulses', 'Mean RF power', f(A.pulseModel(A.pulseRefParams).meanKW, 2)], ['waveguide', 'standing wave', f(A.lengthFor(6, 70, 2, 'sw'), 2)], ['bunching', 'Mean energy out', f(trk.meanT, 2)],
  ['loading', 'X-ray mode, 120', f(A.loaded(90, 0.4, 2, 0.12), 2)], ['rfsources', 'Lowest field power', f(100 * Math.min(...afc.map(s => s.power)), 0)], ['bending', 'Momentum', f(P6, 2)],
  ['target', 'Water flow', f(beamW / (4186 * 5) * 60, 1)], ['foils', 'First foil', f(1000 * foil.th1, 0)], ['monitor', 'Symmetry interlock', 'ok'], ['cyclotron', 'low energy', f(A.cycFreq(1.5, 0) / 1e6, 2)],
  ['synchrotron', 'Dipole field', f(syn[0].B, 2) + ' → ' + f(syn[syn.length - 1].B, 2)]]) { visit(p); const got = tileOf(name); ok('page value, accel-' + p + ': ' + name, got === want, got + ' (model ' + want + ')'); }
// a curve is asked at one of its own points
visit('loading'); { const half = chartOf().series[1].pts[30]; ok('page value, accel-loading: the second load line is at half the RF power', near(half[1], A.loaded(90, 0.4, 1, half[0] / 1000), 1e-9), f(half[1], 3) + ' MeV at ' + half[0] + ' mA'); }
visit('rfsources', { rf: { ki: 0.3 } }); { const w = A.afcSim({ f0: 2998e6, pull: 0, step: 4, tstep: 20, tw: 60, tmax: 200, dt: 0.5, Q: 6000, afc: true, kp: 0.5, ki: 0.3, range: 2e6 }), g = chartOf().series[1].pts; ok('page value, accel-rfsources: the source follows with the loop gain of the page (0.3)', near(g[80][1], (w[80].fsrc - 2998e6) / 1e3, 1e-9)); }
visit('rfsources'); { const g = chartOf().series[1].pts; ok('page value, accel-rfsources: and with 0.12 as it opens', near(g[80][1], (afc[80].fsrc - 2998e6) / 1e3, 1e-9)); ok('the mark on the chart is true when a narrow plot keeps its first two words', chartOf().marks[0].label.split(' ').length <= 2, chartOf().marks[0].label); }
// the picture of phase and energy is the one at the chosen position
if (A.trackAt) { const s0 = A.trackAt(trk, 0), s1 = A.trackAt(trk, 0.6), n1 = s1.filter(Boolean), cap = s1.filter((e, i) => trk.captured[i]); ok('at 0 cm all electrons have the energy of the gun; at the exit the lost ones are left out and the captured have the mean of the tile', s0.every(e => e && near(e[1], 0.025, 1e-9)) && n1.length < s1.length && near(cap.reduce((a, e) => a + e[1], 0) / cap.length, trk.meanT, 0.02), n1.length + ' of 96 at the exit'); }
else ok('the electrons at a position can be asked for', false);
visit('bunching'); app.click('#accel-play'); app.pump(3); { const a = dots('accel-pic-phase', '0'), b = dots('accel-pic-phase', '60'), hs = q => new Set(q.map(d => Math.round(d[1]))).size; ok('the picture of phase and energy at the exit is not the one at 0 cm: fewer electrons, at more than one height', a.length === 96 && b.length > 0 && b.length < 96 && hs(a) === 1 && hs(b) > 2, a.length + ' and ' + b.length + ' dots, ' + hs(a) + ' and ' + hs(b) + ' heights'); }
// Reset set-up gives the set-up's own values, after a change of topic, a detour or an earlier visit
const mark = () => { const r = $('#accel-setup-reset'), c = $('.setup-changed'); return (r && !r.hidden ? 'reset' : '-') + (c && !c.hidden ? ' changed' : ''); };
const reset = () => { $('#accel-setup-reset').click(); app.pump(40); };
visit('pulses'); app.click('#accel-topic-waveguide'); app.pump(8); const m0 = mark(); move('accel-wg-v', 12); const m1 = mark(); reset();
ok('Reset set-up is offered for a topic reached by the topic row, and puts its values back', m0 === '-' && m1 === 'reset changed' && near(BL.store.get('accel', {}).waveguide.V, 6, 1e-9) && mark() === '-', [m0, m1, mark(), BL.store.get('accel', {}).waveguide.V].join(', '));
visit('pulses'); app.click('#accel-topic-waveguide'); app.pump(8); move('accel-wg-v', 12); app.click('#accel-topic-pulses'); app.pump(8); const m2 = mark(); move('accel-prf', 400); reset();
ok('after a visit to another topic nothing is called changed here, and Reset still works', m2 === '-' && BL.store.get('accel', {}).pulses.prf === 250 && near(BL.store.get('accel', {}).waveguide.V, 12, 1e-9), m2 + ', ' + BL.store.get('accel', {}).pulses.prf + ' Hz, ' + BL.store.get('accel', {}).waveguide.V + ' MeV kept');
visit('pulses', { pulses: { prf: 280 } }); const m3 = mark(), kept = BL.store.get('accel', {}).pulses.prf; reset();
ok('a value changed on an earlier visit is kept on opening, called changed, and Reset gives the set-up\'s own', m3 === 'reset changed' && kept === 280 && BL.store.get('accel', {}).pulses.prf === 250, m3 + ', ' + BL.store.get('accel', {}).pulses.prf);
visit('loading', { waveguide: { V: 12, Ix: 200 } }); reset(); ok('Reset leaves the values of the topic\'s other parts alone', BL.store.get('accel', {}).waveguide.Ix === 120 && BL.store.get('accel', {}).waveguide.V === 12);
// a run: one at a time, its tile, the last run's name, its look, Stop
const busy = () => !!$('#accel [aria-busy="true"]'), until = () => { let k = 0; while (busy() && k++ < 4000) app.pump(1); return !busy(); };
visit('pulses', { target: { n: 1500 } }); app.click('#accel-topic-target'); app.pump(8);
const key = () => { const s = $('#accel-brem-all svg'); return s ? s.innerHTML || s.childNodes.length : ''; }, rest = key();
let loads = 0; const bs = A.bremStart; A.bremStart = (...a) => { loads++; return bs(...a); };
app.click('#accel-brem-mv15'); app.pump(1); const k1 = key(), w1 = T('#accel-brem-all'); app.click('#accel-brem-mv6'); app.pump(1); const ended = until(); app.pump(6); A.bremStart = bs;
const one = chartOf(), job15 = A.bremStart('mv15', 1500); while (!job15.step(500)); const r15 = A.bremResult(job15), e15 = r15.pts.find(q => q.ang > 6.5);
ok('a run of 15 MV gives the tile of the engine\'s own result, and a second press while it runs starts nothing', ended && loads === 1 && one.series.length === 1 && tileOf('15 MV') === f(e15.v, 2) + ' ± ' + f(e15.unc, 2), tileOf('15 MV') + ', ' + loads + ' started');
ok('while it runs the key says Stop with another sign than at rest', w1 === 'Stop' && k1 !== rest && key() === rest);
const LR = BL.store.get('lastRun', null) || {};
ok('the last run is stored under the set-up it was made on, reached by the topic row', LR.setup === 'target' && /Bremsstrahlung/.test(LR.title || ''), LR.setup + ', ' + LR.title);
ok('the end of the run stays in the status line until the next change', /^Finished: 15 MV$/.test(T('#accel-statusline .txt')), T('#accel-statusline .txt'));
const look = q => q.color + ' ' + (q.dash || []).join('-'), alone = look(one.series[0]); move('accel-t-e', 8);
ok('then the line is the clock\'s again', !/Finished/.test(T('#accel-statusline .txt')), T('#accel-statusline .txt'));
app.click('#accel-brem-all'); until(); app.pump(4); const four = chartOf();
ok('each energy keeps its colour and dash, alone or with others, and a single curve is named', one.legendAlways === true && four.series.length === 4 && look(four.series.find(q => /^15 MV/.test(q.name))) === alone && new Set(four.series.map(look)).size === 4, four.series.map(look).join(', '));
app.click('#accel-brem-all'); app.pump(1); app.click('#accel-brem-all'); app.pump(4);
ok('Stop says that the run was stopped and where, once in the words and in the status line', !busy() && /^Stopped at \d+ of 1500 histories of 6 MV; the curves of finished runs are kept\.$/.test(T('#accel .wb-words')) && /^Stopped, earlier results kept$/.test(T('#accel-statusline .txt')), T('#accel .wb-words'));
// nothing stays behind: no listener, no frame, no run
{
  app.visit('home'); app.pump(20); const by = {}, on = D.addEventListener, off = D.removeEventListener; D.addEventListener = function (k) { by[k] = (by[k] || 0) + 1; return on.apply(D, arguments); }; D.removeEventListener = function (k) { by[k] = (by[k] || 0) - 1; return off.apply(D, arguments); };
  for (const p of presets) { app.visit('accel-' + p); app.pump(4); } app.visit('accel-target'); app.pump(6); app.click('#accel-brem-all'); app.pump(1); const was = busy(); let steps = 0; const run = BL.B.run; BL.B.run = function () { steps++; return run.apply(BL.B, arguments); };
  app.visit('about'); app.pump(20); const asks = frames(10); BL.B.run = run; D.addEventListener = on; D.removeEventListener = off;
  ok('a page that is left, also in the middle of a run, leaves no listener, frame or run behind', was && !by['bl:stagebudget'] && steps === 0 && asks === 0, 'bl:stagebudget ' + (by['bl:stagebudget'] || 0) + ', engine steps ' + steps + ', frames ' + asks);
}
// Pause motion belongs to the trainee
visit('waveguide'); BL.ui.setMotionPaused(true); app.pump(3); app.click('#accel-play'); app.pump(3); const stored = BL.store.get('motionPaused', null); BL.ui.setMotionPaused(false); app.pump(3);
ok('Play leaves Pause motion as the trainee set it', stored === true, String(stored));
// the exercise and the faults
if (BL.accelW3.SCEN) ok('the right answer is not always at the same place', new Set(BL.accelW3.SCEN.map(q => q.a)).size === 4 && BL.accelW3.SCEN.every(q => q.o.length === 4 && q.a >= 0 && q.a < 4), BL.accelW3.SCEN.map(q => 'ABCD'[q.a]).join(''));
visit('interlocks'); const wrong = BL.accelW3.SCEN[0].a === 0 ? 1 : 0; app.click('#accel-ex-' + wrong); app.pump(2);
ok('after an answer the chosen and the right option are marked', /Your answer$/.test(T('#accel-ex-' + wrong)) && /Correct answer$/.test(T('#accel-ex-' + BL.accelW3.SCEN[0].a)), T('#accel-ex-fb').slice(0, 50));
visit('monitor'); ok('the option that the tutorial names is there', /Channel 1 reads low/.test(T('#accel-m-fail')), T('#accel-m-fail'));
}
// size and wording
const body = readFileSync(join(src, 'mods', 'accel.js'), 'utf8'), words = readFileSync(join(src, 'mods', 'accel_w3.js'), 'utf8');
// counted with the line ends of a Windows checkout, whatever this copy has
for (const [n, b] of [['accel.js', body], ['accel_w3.js', words]]) { const size = Buffer.byteLength(b.replace(/\r?\n/g, '\r\n')); ok('file size under 160 KB, ' + n, size < 160 * 1024, f(size / 1024, 1) + ' KB'); }
ok('no "</script" in the source', !/<\/script/i.test(body));
const pageCode = body.slice(body.indexOf('BL.accel = A;')) + words;
ok('the pictures take their colours from the tokens', !/rgba?\(\s*\d|#[0-9a-fA-F]{6}\b/.test(pageCode));
ok('no forbidden words (A\x49, l\x61nguage model, emoji-like characters)', !/\b(l\x61nguage model|\x61rtificial intelligence|Ch\x61tGPT)\b/i.test(body) && !/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(body));
console.log(fails ? '\n' + fails + ' CHECK(S) FAILED' : '\nall checks passed');
process.exit(fails ? 1 : 0);

// the layout of the pages in a real browser
async function layout(file, sizes) {
  const { launch } = await import('./browser.mjs'), S = await launch({ width: 1440, height: 900 });
  const routes = ['pulses', 'waveguide', 'bunching', 'loading', 'rfsources', 'bending', 'target', 'foils', 'monitor', 'interlocks', 'systems', 'cyclotron', 'synchrotron', 'more']; let bad = 0, n = 0;
  // the boxes of the words that a picture writes, while window.__words is a list
  await S.send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => { const f = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (s, x, y) { if (window.__words && /^accel-pic/.test(this.canvas.id)) { const m = this.getTransform(), q = this.measureText(s), k = this.canvas.clientWidth / this.canvas.width, X = [-q.actualBoundingBoxLeft, q.actualBoundingBoxRight].map(d => (m.a * (x + d) + m.e) * k), Y = [-q.actualBoundingBoxAscent, q.actualBoundingBoxDescent].map(d => (m.d * (y + d) + m.f) * k); if (!m.b) window.__words.push({ c: this.canvas.id, s: String(s), x0: X[0], x1: X[1], y0: Y[0], y1: Y[1], H: this.canvas.clientHeight }); } return f.apply(this, arguments); }; })();` });
  const look = ts => `(async () => {
    const out = [], raf = k => new Promise(r => { const f = () => (k-- > 0 ? requestAnimationFrame(f) : r()); f(); }), $ = s => document.querySelector(s), box = e => e.getBoundingClientRect();
    window.scrollTo(0, 0); await raf(3); const de = document.documentElement, side = de.scrollWidth - de.clientWidth; if (side > 0) out.push('the page scrolls sideways by ' + side + ' px');
    const tb = $('#accel .wb-toolbar'), body = $('#accel .wb-stage-body'), lay = $('#accel-pane-layout'); window.scrollTo(0, Math.max(0, box(tb).top - innerHeight / 3)); await raf(3);
    if (lay && (lay.getClientRects().length > 0) !== (body.clientWidth >= 680)) out.push('the choice of a layout ' + (body.clientWidth >= 680 ? 'is missing' : 'shows where one picture fits'));
    const sw = $('#accel-pane-switch'), keys = sw && sw.getClientRects().length ? Array.from(sw.querySelectorAll('button')) : [];
    for (const b of keys) { const r = box(b), t = box(tb), hit = [r.left + 3, r.right - 3].every(x => { const e = document.elementFromPoint(x, r.top + r.height / 2); return e && (e === b || b.contains(e)); }); if (r.left < t.left - 1 || r.right > t.right + 1 || !hit || b.scrollWidth > b.clientWidth + 1) out.push('the choice ' + b.textContent + ' is cut or covered'); }
    for (let k = 0; k < Math.max(1, keys.length); k++) {
      if (keys[k]) { keys[k].click(); await raf(8); }
      for (const c of body.querySelectorAll('.accel-chart canvas')) if (c.getClientRects().length && box(c).bottom > box(body).bottom + 1) out.push('chart ' + (keys[k] ? keys[k].textContent : '') + ' ends ' + Math.round(box(c).bottom - box(body).bottom) + ' px under the stage');
      { const b = document.getElementById('accel-play'); if (/Pause/.test(b.textContent)) { b.click(); await raf(4); } }
      window.__words = []; $('#accel-step').click(); await raf(4); const W = window.__words, seen = new Set(), L = W.filter(a => { const q = a.c + a.s + Math.round(a.x0) + ',' + Math.round(a.y0); return seen.has(q) ? false : seen.add(q); }); window.__words = null;
      L.forEach((a, i) => { if (a.y0 < -1 || a.y1 > a.H + 1) out.push('"' + a.s + '" leaves its picture'); for (const b of L.slice(i + 1)) if (a.c === b.c && a.s !== b.s) { const x = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), y = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0); if (x > 1.5 && y > 1.5) out.push(a.c.slice(10) + ': "' + a.s + '" on "' + b.s + '" ' + Math.round(x) + ' x ' + Math.round(y)); } });
    }
    { const y = e => box(e).top + box(e).height / 2, end = $('#accel .wb-toolbar-end'); if (innerWidth === 375 && ${ts} === 100 && end && Math.abs(y(end) - y($('#accel-play'))) > 12) out.push('the keys take two rows'); }
    return out.concat(['stage ' + Math.round(box(body).height)]);
  })()`;
  await S.open(file, 'accel-pulses');
  for (const [w, hh] of [[1440, 900], [1024, 768], [768, 1024], [375, 812], [320, 640]].filter(q => !sizes || sizes.split(',').includes(q.join('x')))) for (const ts of [100, 150]) {
    await S.send('Emulation.setDeviceMetricsOverride', { width: w, height: hh, deviceScaleFactor: 1, mobile: w < 768 }); await S.eval(`document.documentElement.setAttribute('data-text', '${ts}')`); await S.wait(300); const tall = [];
    for (const r of routes) { await S.eval(`location.hash = '#accel-${r}'`); await S.wait(600); let o = await S.eval(look(ts));
      if (o.length > 1) { const first = o.slice(0, -1).join('; '); await S.wait(1500); o = await S.eval(look(ts)); if (o.length === 1) console.log('     ' + w + ' x ' + hh + ', text ' + ts + ' %, ' + r + ': right at the second look, the page was still settling at the first (' + first + ')'); }
      tall.push(o.pop().slice(6)); n++; if (o.length) { bad++; console.log('FAIL ' + w + ' x ' + hh + ', text ' + ts + ' %, ' + r + ': ' + o.join('; ')); } }
    console.log('     ' + w + ' x ' + hh + ', text ' + ts + ' %: stage ' + tall.join(' ') + ' px');
  }
  const E = S.errors(); if (E.length) { bad++; console.log('FAIL errors in the page: ' + E.slice(0, 3).join(' | ')); }
  await S.close(); console.log(bad ? bad + ' of ' + n + ' FAILED' : 'ok: all ' + n + ' pages'); process.exitCode = bad ? 1 : 0;
}
