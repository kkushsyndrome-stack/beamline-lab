// Tests of the water tank: node tools/t_tank.mjs
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/a_beams.js', 'mods/tank.js'] });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, T = BL.tank;
let bad = 0;
const check = (name, ok, info) => { console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (info ? '   ' + info : '')); if (!ok) bad++; };
const f = (v, d) => (isFinite(v) ? v.toFixed(d === undefined ? 3 : d) : String(v));
const sd = a => { const m = a.reduce((p, q) => p + q, 0) / a.length; return Math.sqrt(a.reduce((p, q) => p + (q - m) * (q - m), 0) / (a.length - 1)); };
const m6 = BL.beams.get('x6');

// ---- 1. an ideal detector with no noise returns the beam model exactly
{
  let worst = 0;
  const cases = [[{ type: 'pdd' }, (x, c) => m6.dose(0, 0, x, { fx: 10, fy: 10, ssd: 100 })], [{ type: 'cross', depth: 7 }, (x) => m6.dose(x, 0, 7, { fx: 10, fy: 10, ssd: 100 })], [{ type: 'inline', depth: 7 }, (x) => m6.dose(0, x, 7, { fx: 10, fy: 10, ssd: 100 })],
    [{ type: 'diag', depth: 7 }, (x) => m6.dose(x * Math.SQRT1_2, x * Math.SQRT1_2, 7, { fx: 10, fy: 10, ssd: 100 })], [{ type: 'tpr' }, (x) => m6.dose(0, 0, x, { fx: 10, fy: 10, ssd: 100 - x + 0 })],
    [{ type: 'point', depth: 10 }, null]];
  for (const [c, fn] of cases) {
    const r = T.scan(Object.assign({ det: 'ideal', mode: 'step', step: 0.37, shift: true, ref: false }, c), { noise: false });
    r.x.forEach((x, i) => {
      let want;
      if (c.type === 'point') want = m6.dose(0, 0, 10, { fx: x, fy: x, ssd: 100 });
      else if (c.type === 'tpr') want = m6.dose(0, 0, x, { fx: 10, fy: 10, ssd: 100 - x });
      else want = fn(x);
      worst = Math.max(worst, Math.abs(r.raw[i] - want));
    });
  }
  check('ideal detector, no noise: pdd, three profiles, TPR and field sizes equal the beam model', worst < 1e-9, 'largest difference ' + worst.toExponential(1) + ' cGy/MU');
}

// ---- 2. volume averaging against an independent convolution
{
  T.DET.testcyl = Object.assign({}, T.DET.farmer, { id: 'testcyl', gap: 0, stem: 0, pol0: 0, leak: 0, epom: false });
  const cfg = { det: 'testcyl', orient: 'perp', fx: 4, fy: 20, depth: 10, type: 'cross', mode: 'step', step: 0.1, ref: false, range: 12 };
  const r = T.scan(cfg, { noise: false, raw: true }), id = T.scan(Object.assign({}, cfg, { det: 'ideal' }), { noise: false });
  // independent: a fine disc in (x, z), a line along y
  const o = { fx: 4, fy: 20, ssd: 100 }, rr = 0.3, L = 2.3, conv = x0 => {
    let s = 0, n = 0;
    for (let i = -30; i <= 30; i++) for (let j = -30; j <= 30; j++) { const a = i * rr / 30, b = j * rr / 30; if (a * a + b * b > rr * rr) continue; for (let k = 0; k < 15; k++) { s += m6.dose(x0 + a, ((k + 0.5) / 15 - 0.5) * L, 10 + b, o); n++; } }
    return s / n;
  };
  let worst = 0; const ref = [];
  for (let i = 0; i < r.x.length; i += 3) { const v = conv(r.x[i]); ref.push([r.x[i], v]); worst = Math.max(worst, Math.abs(r.raw[i] - v) / r.raw[Math.floor(r.x.length / 2)] * 100); }
  check('volume averaging equals a fine convolution over the chamber volume', worst < 0.4, 'largest difference ' + f(worst, 3) + ' % of the axis value');
  const penConv = T.analyse({ kind: 'prof', beam: m6, e: {} }, ref.map(p => p[0]), (() => { const c0 = ref.reduce((a, p) => (Math.abs(p[0]) < Math.abs(a[0]) ? p : a), ref[0])[1]; return ref.map(p => p[1] / c0 * 100); })()).pen;
  const penPt = id.analysis.pen, penM = r.analysis.pen;
  check('penumbra: the chamber scan matches the convolution, and is wider than a point', Math.abs(penM - penConv) < 0.05 && penM > penPt + 0.04, 'point ' + f(penPt) + ', convolution ' + f(penConv) + ', scan ' + f(penM) + ' cm');
  check('field width of a 4 cm field: a chamber of 6 mm diameter reads the same width at 50%', Math.abs(r.analysis.width50 - id.analysis.width50) < 0.04, f(id.analysis.width50) + ' point, ' + f(r.analysis.width50) + ' chamber cm');
}

// ---- 3. the effective point of measurement
{
  T.DET.testshift = Object.assign({}, T.DET.farmer, { id: 'testshift', gap: 0, stem: 0, pol0: 0, leak: 0, ion: false });
  const base = { det: 'testshift', orient: 'perp', type: 'pdd', mode: 'step', step: 0.5, ref: false, range: 28 };
  const off = T.scan(Object.assign({ shift: false }, base), { noise: false, raw: true }), on = T.scan(Object.assign({ shift: true }, base), { noise: false, raw: true });
  const dz = 0.6 * 0.3; let worstOff = 0, worstOn = 0;
  off.x.forEach((x, i) => { if (x >= 4 && x <= 25) worstOff = Math.max(worstOff, Math.abs(off.raw[i] / m6.dose(0, 0, x - dz, { fx: 10, fy: 10, ssd: 100 }) - 1)); });
  on.x.forEach((x, i) => { if (x >= 4 && x <= 25) worstOn = Math.max(worstOn, Math.abs(on.raw[i] / m6.dose(0, 0, x, { fx: 10, fy: 10, ssd: 100 }) - 1)); });
  check('without the shift a cylindrical chamber reads the dose 0.6 r upstream of its centre (photons)', worstOff < 0.003, 'largest difference ' + f(worstOff * 100, 3) + ' % over 4 to 25 cm; shift ' + f(dz, 2) + ' cm');
  check('with the shift applied the reading belongs to the plotted depth', worstOn < 0.003, 'largest difference ' + f(worstOn * 100, 3) + ' %');
  const e12 = BL.beams.get('e12'), eo = T.scan({ beam: 'e12', det: 'testshift', orient: 'perp', type: 'pdd', mode: 'step', step: 0.05, shift: false, ref: false }, { noise: false }), tr = eo.truthAnalysis.i50, ms = eo.analysis.i50;
  check('electron beam: the depth of 50% reads deeper by 0.5 r without the shift', Math.abs((ms - tr) - 0.15) < 0.04, 'measured minus true R50 = ' + f(ms - tr) + ' cm (expect 0.15)');
  check('the shift is 0 for end-on use, plane-parallel and diodes', T.epomShift(T.DET.farmer, 'end', 'photon') === 0 && T.epomShift(T.DET.pp, 'end', 'photon') === 0 && T.epomShift(T.DET.diode, 'perp', 'photon') === 0);
}

// ---- 4. noise
{
  const resid = (det, tint, seeds, extra) => {
    const out = [];
    for (let s = 1; s <= seeds; s++) {
      const cfg = Object.assign({ det: det, type: 'cross', depth: 10, mode: 'step', step: 0.3, tint: tint, ref: false, range: 40, seed: s }, extra), n = T.scan(cfg, { fluct: false }), q = T.scan(cfg, { noise: false });
      n.x.forEach((x, i) => { if (Math.abs(x) > 9) out.push(n.raw[i] - q.raw[i]); });
    }
    return out;
  };
  const a = sd(resid('diode', 0.1, 6)), b = sd(resid('diode', 0.4, 6));
  check('noise falls as the square root of the integration time', Math.abs(a / b - 2) < 0.25, 'sd at 0.1 s / sd at 0.4 s = ' + f(a / b, 2) + ' (expect 2)');
  const fm = sd(resid('farmer', 0.2, 6)), mi = sd(resid('micro', 0.2, 6));
  check('noise falls with the size of the signal: a micro chamber is far noisier than a Farmer-type chamber', mi / fm > 20, 'ratio ' + f(mi / fm, 1) + ' (expect about 36)');
  // the reference detector removes the machine's fluctuation
  const spread = refOn => { const v = []; for (let s = 1; s <= 8; s++) { const r = T.scan({ det: 'farmer', type: 'cross', depth: 10, mode: 'cont', speed: 0.5, tint: 0.5, ref: refOn, range: 6, seed: s }); r.x.forEach((x, i) => { if (Math.abs(x) < 2) v.push(r.y[i]); }); } return sd(v); };
  const off = spread(false), on = spread(true);
  check('the reference detector removes the output fluctuation', on < off / 2.5, 'sd of the central readings, reference off ' + f(off, 3) + ' %, on ' + f(on, 3) + ' %');
  const nref = (() => { const v = []; for (let s = 1; s <= 8; s++) { const r = T.scan({ det: 'farmer', type: 'cross', depth: 10, mode: 'cont', speed: 0.5, tint: 0.5, ref: true, range: 6, seed: s, hidden: { refNoise: 0.012 } }); r.x.forEach((x, i) => { if (Math.abs(x) < 2) v.push(r.y[i]); }); } return sd(v); })();
  check('a noisy reference makes the scan noisier than no reference', nref > off, 'sd with a noisy reference ' + f(nref, 3) + ' %');
}

// ---- 5. continuous scan: lag and smoothing
{
  const c = d => T.scan({ det: 'thimble', type: 'cross', depth: 10, mode: 'cont', speed: 3, tau: 0.3, tint: 0.1, dir: d, ref: false }, { noise: false });
  const dn = c('down'), up = c('up'), v = 3 * 0.3;
  check('a fast continuous scan lags the detector: the two directions disagree by about 2 ln2 v tau', Math.abs((dn.analysis.centre50 - up.analysis.centre50) - 2 * Math.LN2 * v) < 0.3, 'centre shifts ' + f(dn.analysis.centre50, 2) + ' and ' + f(up.analysis.centre50, 2) + ' cm; 2 ln2 v tau = ' + f(2 * Math.LN2 * v, 2) + ' cm (the 50% point of an exponentially smoothed edge lags by ln2 v tau)');
  const slow = T.scan({ det: 'thimble', type: 'cross', depth: 10, mode: 'cont', speed: 0.3, tau: 0.05, tint: 0.2, ref: false }, { noise: false }), fast = T.scan({ det: 'thimble', type: 'cross', depth: 10, mode: 'cont', speed: 3, tau: 0.05, tint: 0.2, ref: false }, { noise: false });
  check('a fast scan widens the penumbra', fast.analysis.pen > slow.analysis.pen + 0.1, 'penumbra ' + f(slow.analysis.pen, 2) + ' cm slow, ' + f(fast.analysis.pen, 2) + ' cm fast');
}

// ---- 6. detector physics
{
  const rat = (fs, d, det) => { const a = T.scan({ det: det || 'diode', type: 'pdd', fx: fs, fy: fs, mode: 'step', step: 1, ref: false, range: 24 }, { noise: false }), b = T.scan({ det: 'ideal', type: 'pdd', fx: fs, fy: fs, mode: 'step', step: 1, ref: false, range: 24 }, { noise: false }), i = a.x.findIndex(x => Math.abs(x - d) < 0.01); return a.raw[i] / b.raw[i]; };
  const r10_5 = rat(10, 5), r10_20 = rat(10, 20), r30_20 = rat(30, 20), s30 = rat(30, 20, 'sdiode');
  check('unshielded silicon over-responds more at depth and in a larger field', r10_5 > 1 && r10_20 > r10_5 && r30_20 > r10_20, '10×10 at 5 cm ' + f(r10_5, 4) + ', 10×10 at 20 cm ' + f(r10_20, 4) + ', 30×30 at 20 cm ' + f(r30_20, 4));
  check('a shielded diode over-responds less', s30 - 1 < 0.5 * (r30_20 - 1), '30×30 at 20 cm: shielded ' + f(s30, 4) + ' against unshielded ' + f(r30_20, 4));
  const rd = bias => T.scan({ det: 'farmer', type: 'pdd', mode: 'step', step: 5, bias: bias, ref: false, range: 5 }, { noise: false }).raw[0] + 0;
  const at = (bias, beam) => { const r = T.scan({ beam: beam || 'x6', det: 'farmer', type: 'point', depth: 10, bias: bias, ref: false }, { noise: false }), i = r.x.indexOf(10); return r.raw[i]; };
  const q = at(100) / at(300), qf = at(100, 'x6fff') / at(300, 'x6fff');
  check('recombination: a lower bias voltage loses more charge, and more at a higher dose per pulse', q < 1 && qf < q, 'reading at 100 V / 300 V: 6 MV ' + f(q, 4) + ', 6 MV FFF ' + f(qf, 4));
  const pp = T.scan({ det: 'micro', type: 'point', depth: 10, pol: 1, ref: false }, { noise: false }), pn = T.scan({ det: 'micro', type: 'point', depth: 10, pol: -1, ref: false }, { noise: false }), ip = pp.x.indexOf(10);
  const ratio = pp.raw[ip] / pn.raw[ip];
  check('polarity: the reading depends on the sign of the bias, more for a micro chamber than a Farmer-type chamber', ratio > 1.002 && (() => { const a = T.scan({ det: 'farmer', type: 'point', depth: 10, pol: 1, ref: false }, { noise: false }), b = T.scan({ det: 'farmer', type: 'point', depth: 10, pol: -1, ref: false }, { noise: false }); return Math.abs(a.raw[ip] / b.raw[ip] - 1) < Math.abs(ratio - 1); })(), 'micro chamber M+/M- = ' + f(ratio, 4));
  // output factors: a large chamber under-reads a small field
  const of = det => { const r = T.scan({ det: det, type: 'point', depth: 10, ref: false }, { noise: false }), i1 = r.x.indexOf(1), i10 = r.x.indexOf(10); return r.raw[i1] / r.raw[i10]; };
  const o0 = of('ideal'), oF = of('farmer'), oD = of('diode');
  check('a Farmer-type chamber under-reads the 1 × 1 cm² output factor; a diode does not', oF < 0.9 * o0 && Math.abs(oD / o0 - 1) < 0.05, 'ideal ' + f(o0) + ', Farmer ' + f(oF) + ', diode ' + f(oD));
}

// ---- 7. geometry: a tilted tank, a wrong SSD
{
  const prof = (tilt, d) => T.scan({ det: 'ideal', type: 'cross', depth: d, tilt: tilt, mode: 'step', step: 0.1, ref: false }, { noise: false }).analysis;
  const dc = tilt => prof(tilt, 20).centre - prof(tilt, 5).centre;
  check('a tank tilted by 1 degree: the centre of a crossline profile drifts by tan(1 deg) per unit depth; a level tank does not', Math.abs(dc(0)) < 0.01 && Math.abs(Math.abs(dc(1)) - 15 * Math.tan(Math.PI / 180)) < 0.04, 'centre at 20 cm minus centre at 5 cm: level ' + f(dc(0), 3) + ', tilted ' + f(dc(1), 3) + ' cm (expect ' + f(15 * Math.tan(Math.PI / 180), 3) + ')');
  const p = ssd => T.scan({ det: 'ideal', type: 'pdd', ssd: 100, hidden: { ssd: ssd }, mode: 'step', step: 0.5, ref: false }, { noise: false }).analysis;
  const s0 = p(0), s1 = p(1);
  check('SSD 1 cm too long raises the depth dose at 20 cm by a few tenths of a per cent', s1.d20 > s0.d20 + 0.1 && s1.d20 < s0.d20 + 0.6, 'D20 ' + f(s0.d20, 2) + ' to ' + f(s1.d20, 2) + ' %');
  const o = T.scan({ det: 'ideal', type: 'cross', depth: 10, hidden: { ox: 0.2 }, mode: 'step', step: 0.1, ref: false }, { noise: false }).analysis;
  check('a detector 2 mm off axis shifts the profile by 2 mm', Math.abs(Math.abs(o.centre) - 0.2) < 0.03, 'centre offset ' + f(o.centre, 3) + ' cm');
  const wl = T.scan({ det: 'ideal', type: 'pdd', hidden: { wl: 0.3 }, mode: 'step', step: 0.05, ref: false }, { noise: false }).analysis;
  check('a depth origin wrong by 3 mm moves the depth of maximum by 3 mm', Math.abs(wl.dmax - (T.scan({ det: 'ideal', type: 'pdd', mode: 'step', step: 0.05, ref: false }, { noise: false }).analysis.dmax - 0.3)) < 0.06, 'dmax ' + f(wl.dmax, 2) + ' cm');
}

// ---- 8. electron beams: ionisation, dose, and TG-51 R50
{
  for (const id of ['e6', 'e12', 'e20']) {
    const q = BL.beams.get(id).quality, r = T.scan({ beam: id, det: 'pp', type: 'pdd', mode: 'step', step: 0.05, ref: false }, { noise: false });
    const A = r.analysis, D = r.doseAnalysis, Tt = r.truthAnalysis;
    check(id + ': R50 from I50 (TG-51) agrees with the beam model', Math.abs(A.r50 - q.R50) < 0.25, 'quality R50 ' + f(q.R50, 2) + ', R50 = 1.029 I50 - 0.06 = ' + f(A.r50, 2) + ' (I50 ' + f(A.i50, 2) + ') cm');
    check(id + ': the ionisation maximum is shallower than the dose maximum, and the conversion restores it', A.dmax < Tt.dmax && Math.abs(D.dmax - Tt.dmax) < 0.15, 'dmax ionisation ' + f(A.dmax, 2) + ', dose true ' + f(Tt.dmax, 2) + ', converted ' + f(D.dmax, 2) + ' cm; swAir at 0 and Rp ' + f(T.swAir(q, 0), 3) + ', ' + f(T.swAir(q, q.Rp), 3));
  }
}

// ---- 9. faults: each leaves the signature that its hint describes
{
  for (const F of T.FAULTS) {
    const mk = F.make(1), cfg = Object.assign({ det: 'thimble', type: 'pdd', mode: 'cont', speed: 1, tint: 0.2 }, mk.cfg, { hidden: mk.hidden });
    const r = T.scan(cfg), clean = T.scan(Object.assign({}, cfg, { hidden: null }));
    check('fault ' + F.id + ' runs and differs from a clean scan', r.x.length > 20 && r.y.some((v, i) => Math.abs(v - (clean.y[i] === undefined ? v : clean.y[i])) > 1e-6) || F.id === 'wrongdet', r.kind + ', ' + r.x.length + ' readings');
  }
}

// ---- 9b. fault signatures, as the hints describe them
{
  const pd = (det, hid) => T.scan({ det: det, type: 'pdd', mode: 'step', step: 0.05, range: 6, ref: false, hidden: hid || null }, { noise: false }).analysis.dmax;
  const ns = pd('thimble', { noShift: true }) - pd('thimble'), nd = pd('diode', { noShift: true }) - pd('diode'), og1 = pd('thimble', { wl: 0.3 }) - pd('thimble'), og2 = pd('diode', { wl: 0.3 }) - pd('diode');
  check('shift not applied: dmax is deeper by 0.6 r for a chamber and unchanged for a diode', Math.abs(ns - 0.165) < 0.08 && Math.abs(nd) < 0.05, 'thimble ' + f(ns, 3) + ' cm (0.6 r = 0.165), diode ' + f(nd, 3) + ' cm');
  check('depth origin wrong: the displacement is the same for a chamber and a diode', Math.abs(og1 + 0.3) < 0.08 && Math.abs(og2 + 0.3) < 0.08, 'thimble ' + f(og1, 3) + ', diode ' + f(og2, 3) + ' cm');
  const dirc = hid => { const g = d => T.scan({ det: 'thimble', type: 'cross', depth: 10, mode: 'cont', speed: 1, tint: 0.2, dir: d, ref: false, hidden: hid }, { noise: false }).analysis.centre; return g('down') - g('up'); };
  const d0 = dirc(null), d1 = dirc({ speedMult: 3, tau: 0.25 });
  check('scanning too fast: the two directions disagree, and they agree at the set speed', Math.abs(d0) < 0.1 && Math.abs(d1) > 0.4, 'centre(left to right) - centre(right to left): ' + f(d0, 2) + ' cm set speed, ' + f(d1, 2) + ' cm with the fault');
  const wd = det => { const r = T.scan({ det: det, fx: 1.5, fy: 1.5, type: 'cross', depth: 10, mode: 'step', step: 0.05, range: 6, ref: false }, { noise: false }); return r.raw[Math.floor(r.raw.length / 2)]; };
  check('wrong detector: a Farmer-type chamber in a 1.5 cm field reads well below a diode on the axis', wd('farmer') < 0.85 * wd('diode'), 'axis reading ' + f(wd('farmer'), 3) + ' against ' + f(wd('diode'), 3) + ' cGy/MU');
  const nf = T.FAULTS.map(F => F.id).join(',');
  check('eight faults are defined', T.FAULTS.length === 8, nf);
}

// ---- 10. every preset runs to completion in the page
{
  const t0 = Date.now();
  for (const p of BL.PRESETS.tank) {
    const before = app.errors.length;
    app.visit('tank-' + p.id);
    check('preset ' + p.id + ' opens without scanning by itself', !BL.tank.state.running && !BL.tank.state.done && BL.tank.state.log.length === 0 && !BL.tank.state.last, 'log ' + BL.tank.state.log.length);
    app.click('#tank-run');
    const ok = await app.until(() => BL.tank.state.done, 30000);
    const L = BL.tank.state.last;
    check('preset ' + p.id + ' runs to completion when the trainee presses Run scan', ok && L && L.x.length > 5 && app.errors.length === before && BL.tank.state.log.length === 1, (L ? L.kind + ', ' + L.x.length + ' readings, ' + BL.tank.state.log.length + ' in the log' : 'no result'));
  }
  app.visit('tank-fault');
  app.click('#tank-run'); await app.until(() => BL.tank.state.done, 30000);
  check('the fault page offers a diagnosis', !!app.$('#tank-fault-dx') && !!BL.tank.state.fault, 'hidden fault: ' + BL.tank.state.fault.id);
  app.input('#tank-fault-dx', BL.tank.state.fault.id); app.click('#tank-fault-check');
  check('the right diagnosis is accepted', /Correct/.test(app.text('#tank-fault-msg')));
  app.visit('tank-electrons'); app.click('#tank-run'); await app.until(() => BL.tank.state.done, 30000);
  check('electron page shows the conversion option and the R50 row', !!app.$('#tank-convert') && !!app.$('#tank-m-r50'), 'R50 ' + app.text('#tank-m-r50'));
  app.visit('tank-pdd6'); app.click('#tank-run'); await app.until(() => BL.tank.state.done, 30000);
  app.input('#tank-fx', '15'); app.input('#tank-det', 'diode'); app.click('#tank-run'); await app.until(() => BL.tank.state.done, 30000);
  check('changing the controls and running again works; the log has two scans', BL.tank.state.log.length === 2 && BL.tank.state.cfg.fx === 15 && BL.tank.state.cfg.det === 'diode', 'orientation now ' + T.effective(BL.tank.state.cfg).orient);
  app.window.matchMedia = q => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} });
  app.visit('tank-pdd6'); app.click('#tank-run');
  check('prefers-reduced-motion: the result appears at once', BL.tank.state.done === true && !BL.tank.state.running);
  console.log('presets took ' + (Date.now() - t0) + ' ms');
}
// ---- 11. one list of limits: a read-out, the table and the words beside them never disagree
{
  app.window.matchMedia = q => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} });
  const S = BL.tank.state, L = T.LIMITS, out = k => / ?out$/i.test(app.$('#tank-m-' + k).parentNode.textContent.trim()), tile = k => app.text('#tank-tile-' + k), again = () => { app.click('#tank-truth'); app.click('#tank-truth'); };
  const scanned = () => { app.click('#tank-run'); if (!S.showTruth) app.click('#tank-truth'); };
  const agree = keys => keys.filter(k => app.$('#tank-tile-' + k)).filter(k => /Differs/.test(tile(k)) !== out(k)), rule = () => app.text('#tank-analysis-rule');
  app.visit('tank-pdd6'); scanned();
  const A = S.last.analysis, R = S.last.truthAnalysis;
  A.dmax = R.dmax + 0.15; again();
  check('a depth 0.15 cm away (' + f(15 / R.dmax, 1) + '%) agrees in the read-out and is not out in the table', /Agrees/.test(tile('dmax')) && !out('dmax'));
  A.dmax = R.dmax + 0.25; again();
  check('a depth 0.25 cm away differs in the read-out and is out in the table', /Differs/.test(tile('dmax')) && out('dmax'));
  let wrong = []; const seen = new Set();
  for (const k of ['dmax', 'd10', 'd20', 'pdd2010', 'tpr2010', 'surface']) for (const q of [0.9, 1.1, -0.9, -1.1]) { A[k] = R[k] + q * L[k].limit; again(); seen.add(k); if (out(k) !== (Math.abs(q) > 1) || agree(['dmax', 'd10', 'd20', 'pdd2010', 'tpr2010']).length) wrong.push(k + ' ' + q); A[k] = R[k]; }
  check('photon depth dose: each quantity turns at its own limit, in both places', !wrong.length, wrong.join(', '));
  check('photon depth dose: the words name the limits of the list', /0\.2 cm for a depth; 1% of the maximum for the dose at 10 or 20 cm; 0\.01 for PDD 20,10 or TPR 20,10; 2% of the maximum for the dose at 0\.5 cm depth/.test(rule()), rule());
  wrong = [];
  app.visit('tank-electrons'); scanned(); { const a = S.last.analysis, t = S.last.truthAnalysis; for (const k of ['dmax', 'r80', 'r90', 'rp', 'tail']) for (const q of [0.9, k === 'tail' ? 1.3 : 1.1]) { a[k] = t[k] + q * L[k].limit; again(); seen.add(k); if (out(k) !== (q > 1) || agree(['dmax', 'r50', 'r80', 'rp']).length) wrong.push(k + ' ' + q); }
    for (const q of [0.9, 1.1]) { a.i50 = (t.i50 + q * L.r50.limit + 0.06) / 1.029; again(); seen.add('r50'); if (out('r50') !== (q > 1) || /Differs/.test(tile('r50')) !== (q > 1)) wrong.push('r50 ' + q); } }
  console.log('      ' + rule());
  for (const p of ['tank-prof6', 'tank-fff']) { app.visit(p); scanned(); const a = S.last.analysis, t = S.last.truthAnalysis; for (const k of ['width', 'centre', 'pen', 'penRenorm', 'flat', 'symArea', 'symPoint']) { if (!app.$('#tank-m-' + k)) continue; for (const q of [0.9, 1.1]) { a[k] = t[k] + q * L[k].limit; again(); seen.add(k); if (out(k) !== (q > 1) || agree(['width', 'centre', 'pen', 'flat', 'symPoint']).length) wrong.push(p + ' ' + k + ' ' + q); } } console.log('      ' + rule()); }
  check('electron depth dose and profiles: each quantity turns at its own limit, in both places', !wrong.length, wrong.join(', '));
  check('every limit of the list was tried, but for I50 (no true value stands beside it) and the output factor', Object.keys(L).filter(k => !seen.has(k)).join() === 'i50,of', Object.keys(L).filter(k => !seen.has(k)).join());
  app.visit('tank'); app.click('#tank-type-point'); scanned();
  { const a = S.last.analysis.of, t = S.last.truthAnalysis.of; let good = true; for (const q of [0.9, 1.1]) { a[0][1] = t[0][1] + q * 0.03; again(); good = good && out('of' + a[0][0]) === (q > 1) && /Differs/.test(tile('of')) === (q > 1); } check('field sizes: the output factor turns at 0.03, in both places', good && /3% of the true value \(0\.03 for a value under 1\) for an output factor/.test(rule()), rule()); }
}
// ---- 11b. the verdict is taken on the difference shown; the scan log says the R50 of the read-out and the table
{
  const S = BL.tank.state, tile = k => app.text('#tank-tile-' + k), row = () => app.$('#tank-m-dmax').parentNode.textContent.trim(), again = () => { app.click('#tank-truth'); app.click('#tank-truth'); };
  app.visit('tank-pdd6'); app.click('#tank-run'); if (!S.showTruth) app.click('#tank-truth');
  const A = S.last.analysis, R = S.last.truthAnalysis;
  A.dmax = 1.604; R.dmax = 1.402; again();
  check('a difference shown as 0.20 cm is not larger than the limit of 0.2 cm', /\+0\.20/.test(row()) && !/out$/i.test(row()) && /Agrees/.test(tile('dmax')), row());
  A.dmax = 1.606; again();
  check('a difference shown as 0.21 cm is', /\+0\.21/.test(row()) && /out$/i.test(row()) && /Differs/.test(tile('dmax')), row());
  const num = s => (/(\d+\.\d+)/.exec(s) || [])[1], r50 = () => { const log = (/R50 (\d+\.\d+) cm/.exec(app.$('#tank-del-' + S.last.id).closest('tr').textContent) || [])[1]; return [log, num(app.text('#tank-m-r50')), num(tile('r50').replace(/^R50( from I50)?/, ''))]; }, one = a => !!a[0] && a[0] === a[1] && a[0] === a[2];
  app.visit('tank-electrons'); app.click('#tank-run'); const conv = S.convert, c1 = r50(); app.click('#tank-convert'); const c2 = r50(); if (S.convert !== conv) app.click('#tank-convert');
  check('electrons, a chamber: the log, the table and the read-out say one R50, with Convert off and on', one(c1) && one(c2), c1.join(', ') + ' | ' + c2.join(', '));
  app.input('#tank-det', 'diode'); app.click('#tank-run'); const d1 = r50();
  check('electrons, a diode: the log says the depth of 50% dose, as the table and the read-out do', S.last.quantity === 'dose' && one(d1), d1.join(', '));
}
// ---- 12. the picture: text is drawn at a fixed size in CSS pixels, whatever the width of the canvas
{
  app.window.matchMedia = q => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} });
  app.window.devicePixelRatio = 2;
  app.visit('tank'); const cv = app.$('.tank-cv');
  for (const w of [375, 800, 1280]) {
    Object.defineProperty(cv, 'clientWidth', { value: w, configurable: true });
    app.click('#tank-more'); app.click('#tank-clear');   // the quiet actions are in the More menu
    const fonts = BL.tank.fonts;
    check('picture at ' + w + ' px: all text is 11 CSS px or more, captions 12; backing store = width x pixel ratio', fonts.length >= 3 && Math.min.apply(null, fonts) >= 11 && fonts.indexOf(12) >= 0 && cv.width === w * 2, 'sizes ' + [...new Set(fonts)].join(', ') + ' px; backing ' + cv.width + ' x ' + cv.height);
  }
}

console.log(bad ? bad + ' check(s) failed' : 'all checks passed');
process.exit(bad ? 1 : 0);
