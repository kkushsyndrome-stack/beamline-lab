/* Beamline Lab reference dosimetry: an output calibration in a simulated bunker, with the IAEA TRS-398 and AAPM TG-51 worksheets.
   Pure calculations are in BL.dosimetry (no page needed); the page is at the bottom of the file.
   Protocol data: TRS-398 (2000 edition: Eqs. for k_TP, k_pol, k_s, Tables 9, 13, 14 NE 2571 row) and AAPM TG-51 (1999) with its
   2014 photon addendum, exactly as listed in the project's reference_checks.md (read on 1 December 2026). TRS-398 Rev. 1 (2024) is
   not used. Chamber radii and calibration factors are typical, not from any certificate.
   The simulated "bunker" is a model: it is for teaching the method, not for calibrating a machine. */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt;

  // wave 3: missions, predictions and the first-screen hint. Every call is guarded, so the page works without the framework.
  const W3 = {
    missions(list) { for (const m of list) { try { if (BL.addMission) BL.addMission(m); } catch (e) { /* the page works without missions */ } } },
    done(id, o) { try { if (BL.missions && BL.missions.complete) BL.missions.complete(id, o || {}); } catch (e) { /* ignore */ } },
    step(id, i) { try { if (BL.missions && BL.missions.step) BL.missions.step(id, i); } catch (e) { /* ignore */ } },
    progress(id, f, n) { try { if (BL.missions && BL.missions.progress) BL.missions.progress(id, f, n); } catch (e) { /* ignore */ } },
    predict(o) { try { return BL.ui && BL.ui.predict ? BL.ui.predict(o) : null; } catch (e) { return null; } },
    // a prediction about something the page can work out at once: it is revealed when the trainee locks the guess in (a click or Enter)
    predictNow(o, actualFn, onReveal) {
      const p = W3.predict(o); if (!p || !p.el || !p.el.addEventListener) return p;
      let shown = false; const reset0 = p.reset;
      p.reset = function () { shown = false; try { return reset0 ? reset0.apply(p, arguments) : undefined; } catch (e) { return undefined; } };
      const go = () => setTimeout(() => {
        if (shown) return; let g = null; try { g = W3.num(p.value()); } catch (e) { g = null; } if (g === null) return;
        let a = NaN; try { a = actualFn(); } catch (e) { a = NaN; }
        if (!isFinite(a)) return;
        try { p.reveal(a); shown = true; } catch (e) { return; }
        if (onReveal) { try { onReveal(g, a); } catch (e) { /* a mission never breaks a page */ } }
      }, 0);
      p.el.addEventListener('click', go); p.el.addEventListener('keydown', ev => { if (ev.key === 'Enter') go(); });
      return p;
    },
    celebrate(el, k) { try { if (el && BL.ui && BL.ui.celebrate) BL.ui.celebrate(el, k || 'small'); } catch (e) { /* ignore */ } },
    num(v) { return typeof v === 'number' && isFinite(v) ? v : null; },
    stars(n) { return Math.max(1, Math.min(3, n)); },
    // one short line above the picture: what to do now
    // one quiet line (the workbench's own hint line; a page of tabs has none, so the line goes under its tabs)
    hint(wb, id, text) { try { if (wb && typeof wb.hint === 'function') { const q = wb.hint('Try this: ' + text); if (q) { if (id) q.id = id; return q; } } } catch (e) { /* fall back to the plain line */ } return W3.hintLine(wb, id, text); },
    hintLine(wb, id, text) { try { const p = BL.ui.hint('Try this: ' + text, { id: id }); wb.stageEl.parentNode.insertBefore(p, wb.stageEl.nextSibling); return p; } catch (e) { return null; } },
  };
  const D = {};
  const RATE = 600;           // MU per minute, only used for the time over which leakage accumulates

  // ---------------------------------------------------------------- small numerics
  const rnd = (x, n) => { const m = Math.pow(10, n); return Math.round(x * m) / m; };
  function lerp(xs, ys, x) {
    if (x <= xs[0]) return { v: ys[0], out: x < xs[0] ? -1 : 0 };
    const n = xs.length - 1;
    if (x >= xs[n]) return { v: ys[n], out: x > xs[n] ? 1 : 0 };
    let i = 0; while (x > xs[i + 1]) i++;
    return { v: ys[i] + (ys[i + 1] - ys[i]) * (x - xs[i]) / (xs[i + 1] - xs[i]), out: 0 };
  }
  D.lerp = lerp;
  function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  D.rng = mulberry;
  const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
  const sdev = a => { if (a.length < 2) return 0; const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) * (x - m), 0) / (a.length - 1)); };

  // ---------------------------------------------------------------- protocol data and equations
  // TRS-398 (2000) Table 14 (printed as Table 6.III in the 2006 electronic update): NE 2571 Farmer row.
  const KQ_TRS = { x: [0.50, 0.53, 0.56, 0.59, 0.62, 0.65, 0.68, 0.70, 0.72, 0.74, 0.76, 0.78, 0.80, 0.82, 0.84], y: [1.005, 1.004, 1.002, 1.000, 0.998, 0.995, 0.993, 0.991, 0.989, 0.986, 0.982, 0.975, 0.969, 0.961, 0.949] };
  // TRS-398 (2000) Table 9: k_s = a0 + a1 (M1/M2) + a2 (M1/M2)^2, pulsed and pulsed-scanned beams
  const KS_R = [2.0, 2.5, 3.0, 3.5, 4.0, 5.0];
  const KS_PULSED = [[2.337, -3.636, 2.299], [1.474, -1.587, 1.114], [1.198, -0.875, 0.677], [1.080, -0.542, 0.463], [1.022, -0.363, 0.341], [0.975, -0.188, 0.214]];
  const KS_SCAN = [[4.711, -8.242, 4.533], [2.719, -3.977, 2.261], [2.001, -2.402, 1.404], [1.665, -1.647, 0.984], [1.468, -1.200, 0.734], [1.279, -0.750, 0.474]];
  // TG-51 addendum (2014) Table I: k_Q = A + B 1e-3 q + C 1e-5 q^2 for 63 < %dd(10)x < 86, with the tabulated value at 63
  const KQ_FIT = { ne2571: { A: 0.9882, B: 1.486, C: -2.140, k63: 0.997 }, ptw30013: { A: 0.9652, B: 2.141, C: -2.623, k63: 0.996 }, a12: { A: 1.0146, B: 0.777, C: -1.666, k63: 0.997 } };
  // TG-51 (1999) Table I, linear in %dd(10)x (older data; the addendum says to use its own values where it has them)
  const KQ_OLD = { q: [58, 63, 66, 71, 81, 93], ne2571: [1.000, 0.998, 0.995, 0.988, 0.972, 0.951], n30001: [1.000, 0.996, 0.992, 0.984, 0.967, 0.945], a12: [1.000, 0.999, 0.996, 0.990, 0.972, 0.948] };

  D.kTP = function (T, P, T0, P0) { T0 = T0 === undefined ? 20 : T0; P0 = P0 === undefined ? 101.3 : P0; return (273.2 + T) / (273.2 + T0) * (P0 / P); };
  D.toKPa = function (v, unit) { return unit === 'kPa' ? v : unit === 'hPa' ? v / 10 : unit === 'mmHg' ? v * 0.133322 : NaN; };
  D.kpolTRS = (Mp, Mm, M) => (Math.abs(Mp) + Math.abs(Mm)) / (2 * Math.abs(M));
  D.kpolTG = (Mp, Mm, M) => Math.abs((Mp - Mm) / (2 * M));          // signed readings, M the reading at the calibration polarity
  D.ksCoef = function (r, scanned) {
    const t = scanned ? KS_SCAN : KS_PULSED, c = [0, 1, 2].map(j => lerp(KS_R, t.map(row => row[j]), r).v);
    return c;
  };
  D.ksPulsed = function (M1, M2, r, scanned) { const c = D.ksCoef(r, scanned), x = M1 / M2; return c[0] + c[1] * x + c[2] * x * x; };
  D.ksApprox = (M1, M2, r) => 1 + (M1 / M2 - 1) / (r - 1);
  D.ksContinuous = (M1, M2, r) => (r * r - 1) / (r * r - M1 / M2);
  D.pionPulsedTG = (MH, ML, r) => (1 - r) / (MH / ML - r);          // TG-51 Eq. 12, r = VH/VL
  D.pionContinuousTG = (MH, ML, r) => (1 - r * r) / (MH / ML - r * r); // TG-51 Eq. 11
  D.kqTRS = function (tpr) { return lerp(KQ_TRS.x, KQ_TRS.y, tpr); };
  D.kqTG = function (chamber, q) {
    const f = KQ_FIT[chamber]; if (!f) return { v: NaN, out: 2 };
    if (q > 86) return { v: f.A + f.B * 1e-3 * q + f.C * 1e-5 * q * q, out: 1 };
    if (q >= 63) return { v: f.A + f.B * 1e-3 * q + f.C * 1e-5 * q * q, out: 0 };
    return { v: lerp([58, 63], [1, f.k63], q).v, out: q < 58 ? -1 : 0 };
  };
  D.kqTGold = (chamber, q) => lerp(KQ_OLD.q, KQ_OLD[chamber], q);
  D.dd10xFoil = function (y, dist) {
    if (dist === 30) return y >= 71 ? (0.8116 + 0.00264 * y) * y : y;
    return y >= 73 ? (0.8905 + 0.00150 * y) * y : y;
  };
  D.dd10PbFromX = function (x, dist) {                              // inverse of the foil equations (used to make the simulated foil reading)
    const a = dist === 30 ? 0.00264 : 0.00150, b = dist === 30 ? 0.8116 : 0.8905, lim = dist === 30 ? 71 : 73;
    const xl = (b + a * lim) * lim; if (x < xl) return x;
    return (-b + Math.sqrt(b * b + 4 * a * x)) / (2 * a);
  };
  D.dd10xInterim = y => 1.267 * y - 20.0;
  D.tprFromPdd = r => 1.2661 * r - 0.0595;
  D.R50fromI50 = I => (I <= 10 ? 1.029 * I - 0.06 : 1.059 * I - 0.37);
  D.I50fromR50 = R => (R <= 10 ? (R + 0.06) / 1.029 : (R + 0.37) / 1.059);
  D.zrefE = R50 => 0.6 * R50 - 0.1;
  D.kR50cyl = R => 0.9905 + 0.0710 * Math.exp(-R / 3.67);
  D.kR50pp = R => 1.2239 - 0.145 * Math.pow(R, 0.214);

  // ---------------------------------------------------------------- the chambers (typical values; radii and N_D,w are not from certificates)
  const CH = {
    ne2571: { id: 'ne2571', name: 'NE 2571 Farmer-type, 0.6 cm³', kind: 'cyl', rcav: 0.315, nd: 0.0540, pol: 0.0012, u0: 0.011, kecal: 0.903, tg: true, trs: true, tgfit: 'ne2571', note: 'Typical cavity radius 0.31 cm.' },
    ptw30013: { id: 'ptw30013', name: 'PTW 30013 Farmer-type, 0.6 cm³', kind: 'cyl', rcav: 0.275, nd: 0.0531, pol: 0.0012, u0: 0.011, kecal: NaN, tg: true, trs: false, tgfit: 'ptw30013', note: 'Typical cavity radius 0.28 cm. In the TG-51 addendum, not in the TRS-398 (2000) row that was read.' },
    a12: { id: 'a12', name: 'Exradin A12 Farmer-type, 0.65 cm³', kind: 'cyl', rcav: 0.305, nd: 0.0489, pol: 0.0012, u0: 0.012, kecal: 0.906, tg: true, trs: false, tgfit: 'a12', note: 'Typical cavity radius 0.31 cm. In the TG-51 addendum.' },
    proos: { id: 'proos', name: 'PTB/Roos-type plane-parallel', kind: 'pp', rcav: 0, nd: 0.0850, pol: 0.0040, u0: 0.016, kecal: 0.901, tg: true, trs: true, note: 'Plane-parallel, well guarded. k_ecal from TG-51 Table II.' },
    markus: { id: 'markus', name: 'Markus-type plane-parallel', kind: 'pp', rcav: 0, nd: 0.52, pol: 0.0060, u0: 0.020, kecal: 0.905, tg: true, trs: true, note: 'Plane-parallel, small guard. k_ecal from TG-51 Table II.' },
  };
  D.chambers = CH;
  D.chambersFor = function (protocol, radiation, role) {
    const tg = protocol === 'tg51';
    if (radiation === 'photon') return tg ? ['ne2571', 'ptw30013', 'a12'] : ['ne2571'];
    return role === 'pp' ? ['proos', 'markus'] : (tg ? ['ne2571', 'a12'] : ['ne2571']);
  };

  // ---------------------------------------------------------------- beam helpers (always through BL.beams)
  const bmOf = id => BL.beams.get(id);
  function doseAt(bm, geom, dist, depth, fs) {                   // cGy per MU for a model that gives 1 cGy/MU at its calibration point
    if (bm.kind === 'electron') return bm.dose(0, 0, depth, { fx: fs, fy: fs, ssd: dist });
    if (geom === 'SAD') return bm.dose(0, 0, depth, { fx: fs, fy: fs, ssd: dist - depth });
    const fx = fs * bm.sad / dist;
    return bm.dose(0, 0, depth, { fx: fx, fy: fx, ssd: dist });
  }
  D.doseAt = doseAt;
  function dmaxOf(bm, fs) { return bm.kind === 'electron' ? bm.cal.depth : bm.dmax(fs); }
  function trueR50(bm) {                                           // depth of the 50% dose point of the model, found numerically
    let lo = 0.2, hi = bm.quality.Rp * 1.3 + 2;
    if (bm.pdd(lo, 10, 100) < 50) return bm.quality.R50;
    for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (bm.pdd(m, 10, 100) > 50) lo = m; else hi = m; }
    return (lo + hi) / 2;
  }
  D.trueR50 = trueR50;
  const gmap = z => Math.max(0, (z <= 9.77 ? 1.029 * z - 0.06 : 1.059 * z - 0.37));
  function relCard(bm, geom, dist, depth, fs) {                    // the "beam data" line: dose at depth relative to dose at the point of maximum, per cent, to 0.1
    const a = doseAt(bm, geom, dist, depth, fs), b = doseAt(bm, geom, dist, dmaxOf(bm, fs), fs);
    return rnd(100 * a / b, 1);
  }
  D.relCard = relCard;
  function qualityTrue(S) {
    const bm = bmOf(S.beamId);
    if (S.radiation === 'electron') return { R50: trueR50(bm) };
    const ssd = bm.ssd0;
    return { tpr: bm.tpr(20, 10), dd10x: bm.pdd(10, 10, ssd) };
  }
  D.qualityTrue = qualityTrue;

  // ---------------------------------------------------------------- the session
  const isF = (S, k) => S.fault === k && !(S.fixed && S.fixed[k]);
  D.isFault = isF;
  const FAULTS = [['depth', 'The depth scale is wrong'], ['field', 'The field size is wrong'], ['temp', 'The thermometer is not measuring the water'], ['unit', 'A pressure unit is mislabelled'], ['pol', 'The polarity does not reverse']];
  D.FAULTS = FAULTS;
  D.makeSession = function (o) {
    o = o || {};
    const seed = (o.seed === undefined ? 1 : o.seed) >>> 0, R = mulberry(seed * 2654435761 + 12345);
    for (let i = 0; i < 8; i++) R();
    const g = () => { let u = 0, v = 0; while (u === 0) u = R(); v = R(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
    const S = { seed: seed, R: R, g: g, protocol: o.protocol === 'tg51' ? 'tg51' : 'trs398', radiation: o.radiation === 'electron' ? 'electron' : 'photon', mode: o.mode || 'study', fault: null, readings: [], log: [] };
    S.beamId = o.beam || (S.radiation === 'electron' ? 'e9' : 'x6');
    S.xcBeamId = bmOf('e20') ? 'e20' : 'e16';
    S.tg = S.protocol === 'tg51';
    S.T0 = S.tg ? 22.0 : 20.0; S.P0 = S.tg ? 101.33 : 101.3;
    const sgn = R() < 0.5 ? -1 : 1;
    S.f = rnd(1 + sgn * (0.005 + 0.015 * R()), 4);                // the hidden true output in cGy/MU at the calibration point
    if (S.mode === 'fault') S.fault = o.fault || FAULTS[Math.floor(R() * FAULTS.length)][0];
    // environment
    const Tw = rnd(S.fault === 'temp' ? 19.2 + 0.8 * R() : 20.0 + 2.8 * R(), 1), P = rnd(99.8 + 3.0 * R(), 2);
    const units = ['hPa', 'kPa', 'mmHg'], unit = o.baroUnit || units[Math.floor(R() * 3)];
    S.env = { Tw: Tw, P: P, unit: unit, thermoBias: rnd(0.05 * g(), 1), baroBias: rnd(0.04 * g(), 2) };
    S.env.thermoAir = rnd(Tw + 2.4 + 0.3 * R(), 1);
    S.thermoIn = S.fault === 'temp' ? 'console' : 'water'; S.fixed = {};
    S.env.baroUnitShown = S.fault === 'unit' ? 'kPa' : unit;      // the faceplate label; the fault leaves the wrong label on
    if (S.fault === 'unit' && unit === 'kPa') S.env.unit = 'hPa', S.env.baroUnitShown = 'kPa';
    // chambers, certificate and electrometer
    S.chp = {};
    for (const id of Object.keys(CH)) {
      const c = CH[id];
      const mag = (S.fault === 'pol' ? 0.016 : c.pol) * (0.6 + 0.8 * R()), sg = S.fault === 'pol' ? 1 : (R() < 0.5 ? -1 : 1);
      S.chp[id] = { nd: rnd(c.nd * (1 + 0.012 * g()), 4), p: sg * mag, u0: c.u0 * (0.8 + 0.4 * R()) };
    }
    S.cert = { V: 300, pol: '+', kelec: rnd(1 + 0.004 * g(), 3), T0: S.T0, P0: S.P0 };
    S.leak = rnd(0.01 + 0.08 * R(), 3);                           // nC per minute
    S.cond = 0;                                                   // 0 = unconditioned chamber, 1 = settled
    S.sigma = 0.0007;
    const bm = bmOf(S.beamId), el = S.radiation === 'electron';
    S.setup = { geom: 'SSD', dist: 100, depth: el ? 3 : 5, fs: 15, chamber: el ? 'proos' : 'ne2571', V: 300, pol: '+', mu: 100, foil: 0, scan: [] };
    if (o.refSetup || S.mode === 'fault') {
      S.setup.depth = el ? rnd(D.zrefE(trueR50(bm)), 1) : 10; S.setup.fs = 10; S.setup.dist = bm ? (bm.ssd0 || 100) : 100;
    }
    S.entries = {};
    return S;
  };
  // the depth and field that are really in the beam (the set-up panel shows only what was dialled)
  function truth(S, su) {
    const t = { depth: su.depth, fs: su.fs };
    if (isF(S, 'depth')) t.depth = su.depth - 1.0;
    if (isF(S, 'field')) t.fs = su.fs * 1.3;
    return t;
  }
  D.target = function (S, geom) {                                 // the hidden true output at the point of maximum, cGy/MU, for the reference geometry
    const bm = bmOf(S.beamId), fs = 10, gm = geom || S.setup.geom, dist = bm.kind === 'electron' ? 100 : (gm === 'SAD' ? bm.sad : bm.ssd0);
    return S.f * doseAt(bm, gm, dist, dmaxOf(bm, fs), fs);
  };
  function kqTrue(S, chamber, q, beamQ) {                         // the k_Q the "real" chamber has: the protocol value, so a correct worksheet recovers the truth
    const c = CH[chamber], bm = bmOf(S.beamId);
    if (S.radiation === 'electron') { const R = (beamQ || q).R50; return (c.kind === 'cyl' ? D.kR50cyl(R) : D.kR50pp(R)) * c.kecal; }
    if (bm.id === 'co60') return 1;
    return S.tg ? D.kqTG(c.tgfit, (beamQ || q).dd10x).v : D.kqTRS((beamQ || q).tpr).v;
  }
  function recomb(S, chamber, V) {                                // collection efficiency at bias V; 1/f(V1) is the true k_s
    const p = S.chp[chamber], bm = bmOf(S.beamId), cont = bm.id === 'co60';
    const u0 = p.u0 * (bm.fff ? 1.8 : 1) * (S.radiation === 'electron' ? 1.2 : 1);
    if (cont) return 1 / (1 + 3 * u0 * Math.pow(300 / V, 2));
    const u = u0 * 300 / V; return Math.log(1 + u) / u;
  }
  D.recomb = recomb;
  // one electrometer reading (nC, signed); phys is the part that depends on the beam, chamber and dose
  function electrometer(S, chamber, Dgy, kq, opt) {
    const su = S.setup, V = opt.V, pol = opt.pol, mu = opt.mu, c = CH[chamber], p = S.chp[chamber];
    const kTPt = D.kTP(S.env.Tw, S.env.P, S.T0, S.P0);
    const part = Dgy / (p.nd * kq * kTPt * S.cert.kelec);
    const effPol = isF(S, 'pol') ? '+' : pol;                // the stuck polarity switch
    let M = part * (1 + (effPol === '+' ? 1 : -1) * p.p) * recomb(S, chamber, V);
    const drift = 0.008 * (1 - S.cond);
    M = M * (1 + S.sigma * S.g()) * (1 - drift);
    M += S.leak * mu / RATE;
    S.cond = 1 - (1 - S.cond) * Math.exp(-mu / 1500);
    return (effPol === '+' ? 1 : -1) * rnd(M, 3);
  }
  D.preirradiate = function (S, mu) { S.cond = 1 - (1 - S.cond) * Math.exp(-(mu || 2000) / 1500); };
  D.changeBias = function (S) { S.cond = Math.min(S.cond, 0.5); };
  let uid = 0;
  function push(S, r) { r.id = ++uid; S.readings.push(r); return r; }
  D.snapKey = su => [su.chamber, su.geom, su.dist, su.depth, su.fs].join('|');
  function qualBeam(S) { return qualityTrue(S); }

  // take n readings of one kind. kinds: dose, leak, tpr, dd, ion, xc
  D.take = function (S, kind, o, n) {
    o = o || {}; n = n || 1; const su = S.setup, bm = bmOf(S.beamId), out = [], q = qualBeam(S);
    for (let i = 0; i < n; i++) {
      let r = null;
      if (kind === 'leak') {
        r = { kind: 'leak', val: rnd(S.leak * (1 + 0.04 * S.g()) + 0.002 * S.g(), 3), minutes: 1 };
      } else if (kind === 'dose') {
        const tr = truth(S, su), chamber = su.chamber, c = CH[chamber];
        const dist = su.dist;
        let Dpm = S.f * doseAt(bm, su.geom, dist, tr.depth, tr.fs);
        if (bm.kind === 'electron' && c.kind === 'cyl') Dpm = S.f * doseAt(bm, su.geom, dist, tr.depth - 0.5 * c.rcav, tr.fs);
        const kq = kqTrue(S, chamber, q);
        const val = electrometer(S, chamber, Dpm * su.mu / 100, kq, { V: su.V, pol: su.pol, mu: su.mu });   // cGy -> Gy
        r = { kind: 'dose', chamber: chamber, snap: D.snapKey(su), geom: su.geom, dist: su.dist, depth: su.depth, fs: su.fs, V: su.V, pol: su.pol, mu: su.mu, val: val };
      } else if (kind === 'tpr') {
        const c = CH[su.chamber], sad = bm.sad, dep = o.depth;
        const rel = bm.tpr(dep + (isF(S, 'depth') ? -1 : 0), 10);
        const base = S.f * doseAt(bm, 'SAD', sad, 10, 10) * rel;
        const val = electrometer(S, su.chamber, base * su.mu / 100, kqTrue(S, su.chamber, q), { V: su.V, pol: su.pol, mu: su.mu });
        r = { kind: 'tpr', chamber: su.chamber, depth: dep, V: su.V, pol: su.pol, mu: su.mu, val: val };
      } else if (kind === 'dd') {
        const c = CH[su.chamber], z = o.depth - 0.6 * c.rcav, foil = o.foil || 0, ssd = bm.ssd0;
        let Dpm = S.f * doseAt(bm, 'SSD', ssd, Math.max(0.05, z), 10);
        if (foil && z > dmaxOf(bm, 10) + 0.3) { const x = q.dd10x; Dpm *= D.dd10PbFromX(x, foil) / x; }
        if (!foil && bm.nominal >= 10 && z > dmaxOf(bm, 10) + 0.3) Dpm *= ((q.dd10x + 20) / 1.267) / q.dd10x;
        r = { kind: 'dd', chamber: su.chamber, depth: o.depth, foil: foil, V: su.V, pol: su.pol, mu: su.mu, val: electrometer(S, su.chamber, Dpm * su.mu / 100, kqTrue(S, su.chamber, q), { V: su.V, pol: su.pol, mu: su.mu }) };
      } else if (kind === 'ion') {
        const c = CH[su.chamber], z = o.depth - 0.5 * c.rcav;
        const Dpm = S.f * bm.pdd(gmap(Math.max(0, z)), 10, 100) / 100;
        r = { kind: 'ion', chamber: su.chamber, depth: o.depth, V: su.V, pol: su.pol, mu: su.mu, val: electrometer(S, su.chamber, Dpm * su.mu / 100, kqTrue(S, su.chamber, q), { V: su.V, pol: su.pol, mu: su.mu }) };
      } else if (kind === 'xc') {
        const xb = bmOf(S.xcBeamId), R50x = trueR50(xb), c = CH[o.chamber], p = S.chp[o.chamber];
        const z = o.depth - (c.kind === 'cyl' ? 0.5 * c.rcav : 0);
        const kq = (c.kind === 'cyl' ? D.kR50cyl(R50x) : D.kR50pp(R50x)) * c.kecal;
        const Dgy = S.f * doseAt(xb, 'SSD', 100, Math.max(0.05, z), 10);
        const val = Dgy / (p.nd * kq) * (1 + 0.0012 * S.g());
        r = { kind: 'xc', chamber: o.chamber, depth: o.depth, mu: 100, val: rnd(val, 3) };
      }
      if (r) out.push(push(S, r));
    }
    return out;
  };
  // the "beam data" card: what a physicist has from commissioning (to 0.1 %), at the dialled set-up
  D.card = function (S) {
    const su = S.setup, bm = bmOf(S.beamId);
    return { rel: relCard(bm, su.geom, su.dist, su.depth, su.fs), dmax: rnd(dmaxOf(bm, su.fs), 2) };
  };
  D.readEnv = function (S) {
    const e = S.env, shown = S.thermoIn === 'water' ? e.Tw + e.thermoBias : e.thermoAir;
    const T = rnd(shown, 1);
    const unitShown = isF(S, 'unit') ? 'kPa' : e.unit;
    const kPa = e.P + e.baroBias, val = e.unit === 'kPa' ? rnd(kPa, 2) : e.unit === 'hPa' ? rnd(kPa * 10, 1) : rnd(kPa / 0.133322, 1);
    return { T: T, P: val, unit: unitShown, realUnit: e.unit };
  };

  // ---------------------------------------------------------------- the worksheet: expected values from the trainee's own readings
  function lastN(arr, n) { return arr.slice(Math.max(0, arr.length - n)); }
  function leakRate(S) { const l = S.readings.filter(r => r.kind === 'leak'); return l.length ? mean(l.map(r => r.val / r.minutes)) : 0; }
  function corr(S, r) { return r.val - Math.sign(r.val) * leakRate(S) * r.mu / RATE; }
  function grpMean(S, pred, n) {
    const rs = lastN(S.readings.filter(pred), n || 3);
    if (!rs.length) return null;
    const v = rs.map(r => corr(S, r));
    return { m: mean(v), sd: sdev(v), n: v.length };
  }
  D.grpMean = grpMean;
  function sheetEnv(S) {
    const e = D.readEnv(S), Pk = D.toKPa(e.P, e.realUnit), ktp = D.kTP(e.T, Pk, S.T0, S.P0);
    return { T: e.T, Pshown: e.P, unitShown: e.unit, unit: e.realUnit, Pk: Pk, ktp: ktp };
  }
  const NA = (what) => ({ exp: NaN, work: 'Not available yet: ' + what });
  // a worksheet line
  function L(id, part, label, unit, exp, tol, work, extra) { return Object.assign({ id: id, part: part, label: label, unit: unit, exp: exp, tol: tol, work: work }, extra || {}); }
  const f3 = x => fmt.fix(x, 3), f4 = x => fmt.fix(x, 4), f1 = x => fmt.fix(x, 1);

  D.sheet = function (S) {
    return S.radiation === 'electron' ? sheetElectron(S) : (S.tg ? sheetPhotonTG(S) : sheetPhotonTRS(S));
  };

  // dose readings in the most recent set-up (same chamber, geometry, depth and field)
  function doseGroups(S) {
    const dr = S.readings.filter(r => r.kind === 'dose'); if (!dr.length) return null;
    const key = dr[dr.length - 1].snap, rs = dr.filter(r => r.snap === key), last = rs[rs.length - 1];
    const pols = { '+': rs.filter(r => r.pol === '+'), '-': rs.filter(r => r.pol === '-') };
    const calPol = S.cert.pol;
    const vs = [...new Set(rs.filter(r => r.pol === calPol).map(r => r.V))].sort((a, b) => b - a);
    const V1 = vs.length ? vs[0] : last.V, V2 = vs.length > 1 ? vs[vs.length - 1] : NaN;
    const m = (V, pol) => grpMean(S, r => r.kind === 'dose' && r.snap === key && r.V === V && r.pol === pol);
    return { key: key, last: last, V1: V1, V2: V2, M1: m(V1, calPol), Mopp: m(V1, calPol === '+' ? '-' : '+'), M2: isFinite(V2) ? m(V2, calPol) : null, chamber: last.chamber, geom: last.geom, dist: last.dist, depth: last.depth, fs: last.fs };
  }
  D.doseGroups = doseGroups;
  // corrections shared by the photon and electron dose sheets; returns lines and the numbers
  function correctionLines(S, G, e, tgNames, part, scanned) {
    const L1 = [], N = {}, tg = S.tg, c = CH[G ? G.chamber : S.setup.chamber], bm = bmOf(S.beamId), cont = bm.id === 'co60';
    const nm = (a, b) => tg ? a : b;
    N.ktp = e.ktp;
    L1.push(L('ktp', part, nm('P<sub>TP</sub>', 'k<sub>TP</sub>'), '', e.ktp, { abs: 0.0006 },
      'k<sub>TP</sub> = [(273.2 + T) / (273.2 + ' + S.T0 + ')] × [' + S.P0 + ' / P] = [' + f1(273.2 + e.T) + ' / ' + f1(273.2 + S.T0) + '] × [' + S.P0 + ' / ' + fmt.fix(e.Pk, 2) + '] = ' + f4(e.ktp),
      { traps: [[1 / e.ktp, 'That is the inverse. The factor multiplies the reading and is above 1 when the air is thinner than at the reference conditions (low pressure or high temperature).']] }));
    if (!G || !G.M1) { L1.push(L('M1', part, 'M, reading at ' + (G ? G.V1 : '') + ' V', 'nC', NaN, { rel: 0.003 }, 'Take dose readings first.')); return { lines: L1, N: N, ok: false }; }
    const lr = leakRate(S);
    L1.push(L('leak', part, 'Leakage rate (from your leakage check)', 'nC/min', lr, { abs: 0.01 }, 'Mean of your leakage readings, each one minute long: ' + fmt.fix(lr, 3) + ' nC/min. At ' + RATE + ' MU/min a 100 MU reading collects ' + fmt.fix(lr * 100 / RATE, 4) + ' nC of leakage.', { note: 'Subtract the leakage collected during the reading, which is the rate times the beam-on time.' }));
    const M1 = G.M1.m; N.M1 = M1;
    L1.push(L('M1', part, 'M<sub>1</sub>, mean reading at ' + G.V1 + ' V, polarity ' + (S.cert.pol === '+' ? '+' : '−') + ', leakage removed', 'nC per ' + G.last.mu + ' MU', M1, { rel: 0.0035 },
      'Mean of the last ' + G.M1.n + ' readings at ' + G.V1 + ' V and the calibration polarity, less the leakage: ' + f3(M1) + ' nC (standard deviation of one reading ' + fmt.fix(G.M1.sd, 3) + ' nC).'));
    // polarity
    if (G.Mopp) {
      const Mo = G.Mopp.m, Mp = S.cert.pol === '+' ? M1 : Mo, Mm = S.cert.pol === '+' ? Mo : M1;
      N.Mp = Mp; N.Mm = Mm;
      L1.push(L('Mp', part, 'M<sup>+</sup>, reading at +' + G.V1 + ' V', 'nC', Mp, { rel: 0.0035 }, 'Mean of your readings at the positive polarity, leakage removed: ' + f3(Mp) + ' nC.'));
      L1.push(L('Mm', part, 'M<sup>−</sup>, reading at −' + G.V1 + ' V (signed)', 'nC', Mm, { rel: 0.0035 }, 'Mean of your readings at the negative polarity, leakage removed: ' + f3(Mm) + ' nC. The electrometer shows the sign; a reading that has the same sign as M<sup>+</sup> means the polarity did not reverse.'));
      N.kpol = tg ? D.kpolTG(Mp, Mm, M1) : D.kpolTRS(Mp, Mm, M1);
      L1.push(L('kpol', part, nm('P<sub>pol</sub>', 'k<sub>pol</sub>'), '', N.kpol, { abs: 0.0010 }, tg ? 'P<sub>pol</sub> = |(M<sup>+</sup> − M<sup>−</sup>) / (2M)| = |(' + f3(Mp) + ' − (' + f3(Mm) + ')) / (2 × ' + f3(M1) + ')| = ' + f4(N.kpol) : 'k<sub>pol</sub> = (|M<sup>+</sup>| + |M<sup>−</sup>|) / (2M) = (' + f3(Math.abs(Mp)) + ' + ' + f3(Math.abs(Mm)) + ') / (2 × ' + f3(Math.abs(M1)) + ') = ' + f4(N.kpol), { traps: [[1 / N.kpol, 'Inverted: k<sub>pol</sub> is the mean of the two magnitudes divided by the routine reading.']] }));
    } else { N.kpol = NaN; L1.push(L('kpol', part, nm('P<sub>pol</sub>', 'k<sub>pol</sub>'), '', NaN, { abs: 0.001 }, 'Read at the opposite polarity as well (same voltage, same set-up).')); }
    // recombination
    if (G.M2) {
      const M2 = G.M2.m, r = G.V1 / G.V2; N.M2 = M2; N.r = r;
      L1.push(L('M2', part, 'M<sub>2</sub>, reading at ' + G.V2 + ' V (same polarity), leakage removed', 'nC', M2, { rel: 0.0035 }, 'Mean of your readings at the lower voltage: ' + f3(M2) + ' nC.'));
      N.ks = cont ? (tg ? D.pionContinuousTG(M1, M2, r) : D.ksContinuous(M1, M2, r)) : (tg ? D.pionPulsedTG(M1, M2, r) : D.ksPulsed(M1, M2, r, scanned));
      const c0 = D.ksCoef(r, scanned);
      L1.push(L('ks', part, nm('P<sub>ion</sub>', 'k<sub>s</sub>'), '', N.ks, { abs: 0.0012 },
        cont ? 'Continuous beam: k<sub>s</sub> = (r² − 1)/(r² − M<sub>1</sub>/M<sub>2</sub>) with r = ' + fmt.fix(r, 2) + ': ' + f4(N.ks)
          : tg ? 'Pulsed beam: P<sub>ion</sub> = (1 − V<sub>H</sub>/V<sub>L</sub>) / (M<sub>H</sub>/M<sub>L</sub> − V<sub>H</sub>/V<sub>L</sub>) = (1 − ' + fmt.fix(r, 2) + ') / (' + f4(M1 / M2) + ' − ' + fmt.fix(r, 2) + ') = ' + f4(N.ks)
            : 'Pulsed beam, V<sub>1</sub>/V<sub>2</sub> = ' + fmt.fix(r, 2) + ': a<sub>0</sub> = ' + fmt.fix(c0[0], 3) + ', a<sub>1</sub> = ' + fmt.fix(c0[1], 3) + ', a<sub>2</sub> = ' + fmt.fix(c0[2], 3) + ' (interpolated in the table); k<sub>s</sub> = a<sub>0</sub> + a<sub>1</sub>(M<sub>1</sub>/M<sub>2</sub>) + a<sub>2</sub>(M<sub>1</sub>/M<sub>2</sub>)² with M<sub>1</sub>/M<sub>2</sub> = ' + f4(M1 / M2) + ': ' + f4(N.ks),
        { traps: [[1 / N.ks, 'Inverted: the correction is above 1.']], note: tg && N.ks > 1.05 ? 'Above 1.05 the protocol says to use another chamber.' : '' }));
    } else { N.ks = NaN; L1.push(L('ks', part, nm('P<sub>ion</sub>', 'k<sub>s</sub>'), '', NaN, { abs: 0.0012 }, 'Read at a second, lower voltage (at least a factor of 2 lower), same polarity.')); }
    N.kelec = S.cert.kelec;
    L1.push(L('kelec', part, nm('P<sub>elec</sub>', 'k<sub>elec</sub>'), '', S.cert.kelec, { abs: 0.0006 }, 'From the electrometer calibration certificate: ' + fmt.fix(S.cert.kelec, 3) + '.'));
    N.Mcorr = M1 * N.ktp * N.kpol * N.ks * N.kelec;
    L1.push(L('Mcorr', part, 'Corrected reading M<sub>corr</sub>', 'nC per ' + G.last.mu + ' MU', N.Mcorr, { rel: 0.0035 }, 'M<sub>corr</sub> = M<sub>1</sub> × ' + nm('P<sub>TP</sub> P<sub>pol</sub> P<sub>ion</sub> P<sub>elec</sub>', 'k<sub>TP</sub> k<sub>pol</sub> k<sub>s</sub> k<sub>elec</sub>') + ' = ' + f3(M1) + ' × ' + f4(N.ktp) + ' × ' + f4(N.kpol) + ' × ' + f4(N.ks) + ' × ' + f4(N.kelec) + ' = ' + f3(N.Mcorr) + ' nC'));
    return { lines: L1, N: N, ok: true };
  }
  function envLines(S, e, part) {
    const out = [];
    out.push(L('T', part, 'Water temperature', '°C', e.T, { abs: 0.06 }, 'Your thermometer reads ' + f1(e.T) + ' °C.' + (S.thermoIn === 'console' ? ' (It is on the console, in the air.)' : ''), { traps: [[e.T + 273.2, 'That is kelvin. The formula already adds 273.2.']] }));
    out.push(L('P', part, 'Air pressure in kPa', 'kPa', e.Pk, { abs: 0.03 },
      'The barometer shows ' + e.Pshown + ' ' + e.unitShown + (e.unitShown !== e.unit ? ' on its faceplate, but it is really ' + e.unit : '') + '. 1 kPa = 10 hPa = 7.5006 mmHg: ' + fmt.fix(e.Pk, 2) + ' kPa.',
      { traps: [[e.Pk * 10, 'That is the number in hPa. Divide by 10 to get kPa.'], [e.Pk / 0.133322, 'That is the number in mmHg. Multiply by 0.133322 to get kPa.']] }));
    return out;
  }
  function conditionLines(S, e, G, o) {
    const bm = bmOf(S.beamId), out = [], tg = S.tg;
    const geomWord = G ? G.geom : S.setup.geom;
    const refDist = bm.kind === 'electron' ? 100 : geomWord === 'SAD' ? bm.sad : bm.ssd0;
    out.push(L('zref', 1, 'Reference depth z<sub>ref</sub>', 'cm', o.zref, { abs: 0.06 }, o.zrefWork, { alts: o.zalts }));
    out.push(L('dist', 1, geomWord === 'SAD' ? 'Source–axis distance' : 'Source–surface distance', 'cm', refDist, { abs: 0.6 }, geomWord === 'SAD' ? 'Isocentric set-up: the accelerator’s own SAD, ' + bm.sad + ' cm.' : 'SSD ' + refDist + ' cm.'));
    out.push(L('fs', 1, 'Field size, side of the square', 'cm', o.fs, { abs: 0.06 }, o.fsWork));
    return out;
  }
  function pushFinal(S, lines, N, G, bmRel, part, label) {
    const bm = bmOf(S.beamId);
    const rel = G ? relCard(bm, G.geom, G.dist, G.depth, G.fs) : NaN;
    lines.push(L('rel', part, bm.kind === 'electron' ? 'Relative dose at z<sub>ref</sub> (beam data)' : (G && G.geom === 'SAD' ? 'TMR-type value at z<sub>ref</sub> (beam data)' : 'PDD at z<sub>ref</sub> (beam data)'), '%', rel, { abs: 0.15 },
      'From the beam-data card for this set-up: ' + f1(rel) + '% of the dose at the point of maximum.'));
    N.rel = rel;
  }

  function sheetPhotonTRS(S) {
    const lines = [], e = sheetEnv(S), G = doseGroups(S), bm = bmOf(S.beamId), N = {};
    const tr = tprFromReadings(S);
    N.tpr = tr.v;
    const zref = (tr.v < 0.7 ? 5 : 10);
    lines.push(L('tpr', 1, 'Beam quality, TPR<sub>20,10</sub>', '', tr.v, { abs: 0.004 }, tr.work, { traps: [[tr.v ? 1 / tr.v : NaN, 'Inverted: TPR<sub>20,10</sub> is the 20 cm reading over the 10 cm reading.']] }));
    lines.push.apply(lines, conditionLines(S, e, G, { zref: 10, zalts: tr.v < 0.7 ? [5] : null, zrefWork: 'Photon beams in TRS-398: z<sub>ref</sub> = 10 g/cm² (the 2000 edition, used here, also allows 5 g/cm² when TPR<sub>20,10</sub> < 0.7; the 2024 revision does not). The chamber’s reference point, its centre, is placed there.', fs: 10, fsWork: '10 cm × 10 cm, defined at the surface for an SSD set-up and at the chamber for a SAD set-up.' }));
    lines.push(L('nd', 2, 'N<sub>D,w</sub> from the certificate', 'Gy/nC', G ? S.chp[G.chamber].nd : NaN, { rel: 0.0005 }, 'The calibration certificate of the ' + (G ? CH[G.chamber].name : 'chamber') + ' gives ' + (G ? fmt.fix(S.chp[G.chamber].nd, 4) : '') + ' Gy/nC at ' + S.cert.V + ' V, polarity ' + S.cert.pol + ', cobalt-60.'));
    const c = correctionLines(S, G, e, null, 3, false);
    lines.push.apply(lines, envLines(S, e, 3)); lines.push.apply(lines, c.lines);
    Object.assign(N, c.N);
    if (c.ok && G) {
      const q = bm.id === 'co60' ? { v: 1, out: 0 } : D.kqTRS(tr.v); N.kq = q.v;
      lines.push(L('kq', 4, 'k<sub>Q</sub> for the chamber at your TPR<sub>20,10</sub>', '', q.v, { abs: 0.0015 }, bm.id === 'co60' ? 'Cobalt-60 is the quality at which the chamber was calibrated, so k<sub>Q</sub> = 1.000.' : 'Interpolating the Farmer-type row of the TRS-398 (2000) table at TPR<sub>20,10</sub> = ' + f3(tr.v) + ': ' + f4(q.v) + (q.out ? ' (outside the tabulated range)' : '') + '.'));
      N.Dz = N.Mcorr * S.chp[G.chamber].nd * N.kq * 100 / G.last.mu / 1;
      lines.push(L('Dz', 4, 'D<sub>w,Q</sub>(z<sub>ref</sub>) per MU', 'cGy/MU', N.Dz, { rel: 0.004 }, 'D<sub>w</sub> = M<sub>corr</sub> N<sub>D,w</sub> k<sub>Q</sub> = ' + f3(N.Mcorr) + ' × ' + fmt.fix(S.chp[G.chamber].nd, 4) + ' × ' + f4(N.kq) + ' = ' + fmt.fix(N.Mcorr * S.chp[G.chamber].nd * N.kq, 4) + ' Gy for ' + G.last.mu + ' MU, i.e. ' + f4(N.Dz) + ' cGy/MU.'));
      pushFinal(S, lines, N, G, null, 5);
      N.out = N.Dz * 100 / N.rel;
      lines.push(L('out', 5, 'D<sub>w,Q</sub>(z<sub>max</sub>) per MU', 'cGy/MU', N.out, { rel: 0.004 }, 'D<sub>w</sub>(z<sub>max</sub>) = D<sub>w</sub>(z<sub>ref</sub>) × 100 / ' + f1(N.rel) + ' = ' + f4(N.out) + ' cGy/MU.', { final: true }));
    }
    return { lines: lines, N: N, ok: !!c.ok };
  }
  function tprFromReadings(S) {
    const near = (d) => grpMean(S, r => r.kind === 'tpr' && Math.abs(r.depth - d) < 0.3);
    const a = near(10), b = near(20);
    if (!a || !b) return { v: NaN, work: 'Take readings at 10 cm and at 20 cm depth (SAD set-up, 10 cm × 10 cm at the chamber).' };
    const v = b.m / a.m;
    return { v: v, work: 'M(20 cm) / M(10 cm) = ' + f3(b.m) + ' / ' + f3(a.m) + ' = ' + f4(v) + ' (the chamber at the same SAD and field at both depths).' };
  }
  D.tprFromReadings = tprFromReadings;
  function ddFromReadings(S) {                                      // %dd(10)x for TG-51 from the depth scan (centre depths; the effective point is 0.6 r_cav shallower)
    const c = CH[S.setup.chamber], dd = S.readings.filter(r => r.kind === 'dd'), bm = bmOf(S.beamId);
    if (!dd.length) return { open: NaN, work: 'Scan the depth dose first.' };
    const foil = dd[dd.length - 1].foil, use = dd.filter(r => r.foil === foil && r.chamber === dd[dd.length - 1].chamber);
    const rc = CH[use[0].chamber].rcav, want = 10 + 0.6 * rc;
    const at10 = use.filter(r => Math.abs(r.depth - want) < 0.12), mx = use.reduce((m, r) => Math.max(m, r.val), 0);
    const mxr = use.filter(r => r.val === mx)[0];
    if (!at10.length) return { open: NaN, work: 'Read at a chamber-centre depth of 10 cm + 0.6 r<sub>cav</sub> = ' + fmt.fix(want, 2) + ' cm, so that the effective point of measurement is at 10 cm.' };
    // use readings near the maximum for the reference (the largest mean among depths)
    const byDepth = {}; for (const r of use) { const k = r.depth.toFixed(2); (byDepth[k] = byDepth[k] || []).push(corr(S, r)); }
    let best = -1; for (const k of Object.keys(byDepth)) best = Math.max(best, mean(byDepth[k]));
    const k10 = at10[at10.length - 1].depth.toFixed(2), m10 = mean(byDepth[k10]);
    return { y: 100 * m10 / best, foil: foil, work: '%dd(10) = 100 × M(10 cm effective) / M(maximum) = 100 × ' + f3(m10) + ' / ' + f3(best) + ' = ' + f1(100 * m10 / best) + '%' + (foil ? ' (with the lead foil at ' + foil + ' cm: this is %dd(10)<sub>Pb</sub>)' : ' (open beam)') };
  }
  D.ddFromReadings = ddFromReadings;

  function sheetPhotonTG(S) {
    const lines = [], e = sheetEnv(S), G = doseGroups(S), bm = bmOf(S.beamId), N = {};
    const dd = ddFromReadings(S);
    let x = NaN, xwork = dd.work;
    if (isFinite(dd.y)) {
      if (bm.nominal >= 10 && dd.foil) { x = D.dd10xFoil(dd.y, dd.foil); xwork = dd.work + '. Foil at ' + dd.foil + ' cm: %dd(10)<sub>x</sub> = [' + (dd.foil === 30 ? '0.8116 + 0.00264' : '0.8905 + 0.00150') + ' %dd(10)<sub>Pb</sub>] × %dd(10)<sub>Pb</sub> = ' + f1(x) + '% (if %dd(10)<sub>Pb</sub> is below ' + (dd.foil === 30 ? 71 : 73) + '% it is used as it is).'; }
      else if (bm.nominal >= 10) { x = D.dd10xInterim(dd.y); xwork = dd.work + '. No foil (interim equation): %dd(10)<sub>x</sub> = 1.267 %dd(10) − 20.0 = ' + f1(x) + '%, valid for 75% < %dd(10) ≤ 89%.'; }
      else { x = dd.y; xwork = dd.work + '. Below 10 MV the foil is not used for a beam with a flattening filter: %dd(10)<sub>x</sub> = %dd(10) (open beam).'; }
    }
    N.x = x;
    if (dd.foil && isFinite(dd.y)) lines.push(L('ddpb', 1, '%dd(10)<sub>Pb</sub>, measured with the foil', '%', dd.y, { abs: 0.35 }, dd.work));
    lines.push(L('x', 1, '%dd(10)<sub>x</sub>, beam quality', '%', x, { abs: 0.35 }, xwork + (bm.nominal >= 10 && !dd.foil && isFinite(dd.y) ? '' : '')));
    lines.push.apply(lines, conditionLines(S, e, G, { zref: 10, zrefWork: 'TG-51: water-equivalent depth of 10 cm, to the centre of a cylindrical chamber (no shift for the dose measurement).', fs: 10, fsWork: '10 cm × 10 cm, at the surface (SSD) or at the chamber (SAD).' }));
    lines.push(L('nd', 2, 'N<sub>D,w</sub><sup>60Co</sup> from the certificate', 'Gy/nC', G ? S.chp[G.chamber].nd : NaN, { rel: 0.0005 }, 'The certificate gives ' + (G ? fmt.fix(S.chp[G.chamber].nd, 4) : '') + ' Gy/nC.'));
    const c = correctionLines(S, G, e, null, 3, false);
    lines.push.apply(lines, envLines(S, e, 3)); lines.push.apply(lines, c.lines); Object.assign(N, c.N);
    if (c.ok && G && isFinite(x)) {
      const ch = CH[G.chamber], q = D.kqTG(ch.tgfit, x); N.kq = q.v;
      lines.push(L('kq', 4, 'k<sub>Q</sub> (addendum fit for this chamber)', '', q.v, { abs: 0.0012 }, 'k<sub>Q</sub> = A + B×10<sup>−3</sup> %dd(10)<sub>x</sub> + C×10<sup>−5</sup> (%dd(10)<sub>x</sub>)² with the coefficients for the ' + ch.name + ' at %dd(10)<sub>x</sub> = ' + f1(x) + ': ' + f4(q.v) + (q.out ? ' (outside the 63 to 86 range of the fit)' : '') + '.'));
      N.Dz = N.Mcorr * S.chp[G.chamber].nd * N.kq * 100 / G.last.mu;
      lines.push(L('Dz', 4, 'D<sub>w</sub><sup>Q</sup> at 10 cm per MU', 'cGy/MU', N.Dz, { rel: 0.004 }, 'D<sub>w</sub> = M N<sub>D,w</sub> k<sub>Q</sub> = ' + f3(N.Mcorr) + ' × ' + fmt.fix(S.chp[G.chamber].nd, 4) + ' × ' + f4(N.kq) + ' Gy per ' + G.last.mu + ' MU = ' + f4(N.Dz) + ' cGy/MU.'));
      pushFinal(S, lines, N, G, null, 5);
      N.out = N.Dz * 100 / N.rel;
      lines.push(L('out', 5, 'D<sub>w</sub> at z<sub>max</sub> per MU', 'cGy/MU', N.out, { rel: 0.004 }, 'D<sub>w</sub>(z<sub>max</sub>) = D<sub>w</sub>(10 cm) × 100 / PDD(10) = ' + f4(N.Dz) + ' × 100 / ' + f1(N.rel) + ' = ' + f4(N.out) + ' cGy/MU. The open-beam PDD is used here, not %dd(10)<sub>x</sub>.', { final: true }));
    }
    return { lines: lines, N: N, ok: !!c.ok };
  }

  // electrons: quality from the ionisation curve, the cross-calibration, then the plane-parallel dose measurement
  function i50FromReadings(S) {
    const ion = S.readings.filter(r => r.kind === 'ion'); if (ion.length < 4) return { v: NaN, work: 'Measure an ionisation curve: at least 4 depths that cover the fall-off.' };
    const last = ion[ion.length - 1], rs = ion.filter(r => r.chamber === last.chamber);
    const by = {}; for (const r of rs) { const k = r.depth.toFixed(2); (by[k] = by[k] || []).push(corr(S, r)); }
    const pts = Object.keys(by).map(k => [parseFloat(k), Math.abs(mean(by[k]))]).sort((a, b) => a[0] - b[0]);
    const mx = pts.reduce((m, p) => Math.max(m, p[1]), 0), half = mx / 2, pk = pts.findIndex(p => p[1] === mx);
    for (let i = pk; i < pts.length - 1; i++) if (pts[i][1] >= half && pts[i + 1][1] < half) {
      const v = pts[i][0] + (half - pts[i][1]) / (pts[i + 1][1] - pts[i][1]) * (pts[i + 1][0] - pts[i][0]);
      return { v: v, work: 'The maximum reading is ' + f3(mx) + ' nC, so I<sub>50</sub> is where the reading falls to ' + f3(half) + ' nC: between ' + pts[i][0] + ' and ' + pts[i + 1][0] + ' cm, interpolated at ' + fmt.fix(v, 2) + ' cm.' };
    }
    return { v: NaN, work: 'The curve never falls below half of its maximum in the depths you measured. Add readings deeper than the 50% point.' };
  }
  D.i50FromReadings = i50FromReadings;
  function sheetElectron(S) {
    const lines = [], e = sheetEnv(S), G = doseGroups(S), bm = bmOf(S.beamId), N = {}, tg = S.tg;
    const xb = bmOf(S.xcBeamId), R50x = rnd(trueR50(xb), 2), zx = D.zrefE(R50x);
    const i50 = i50FromReadings(S);
    N.I50 = i50.v; N.R50 = isFinite(i50.v) ? D.R50fromI50(i50.v) : NaN; N.zref = D.zrefE(N.R50);
    lines.push(L('i50', 1, 'I<sub>50</sub>, depth of half the maximum ionisation', 'cm', i50.v, { abs: 0.07 }, i50.work));
    lines.push(L('r50', 1, 'R<sub>50</sub>, from I<sub>50</sub>', 'cm', N.R50, { abs: 0.08 }, 'R<sub>50</sub> = 1.029 I<sub>50</sub> − 0.06 (for I<sub>50</sub> up to 10 cm) = ' + fmt.fix(N.R50, 2) + ' cm.'));
    lines.push(L('zref', 1, 'Reference depth z<sub>ref</sub>', 'cm', N.zref, { abs: 0.07 }, 'z<sub>ref</sub> = 0.6 R<sub>50</sub> − 0.1 = 0.6 × ' + fmt.fix(N.R50, 2) + ' − 0.1 = ' + fmt.fix(N.zref, 2) + ' cm.'));
    lines.push(L('dist', 1, 'Source–surface distance', 'cm', 100, { abs: 0.6 }, 'The electron beam is calibrated at SSD 100 cm.'));
    lines.push(L('fs', 1, 'Applicator, side of the square field', 'cm', 10, { abs: 0.06 }, 'At least 10 cm × 10 cm; ' + (isFinite(N.R50) && N.R50 > 7 ? 'for R<sub>50</sub> above 7 cm the TRS-398 field is 20 cm × 20 cm, but this model is only calibrated for 10 cm.' : 'a 10 cm × 10 cm applicator.')));
    // cross-calibration
    const cyl = CH[S.xcCyl || 'ne2571'], pp = CH[(G && G.chamber) || S.setup.chamber], rc = cyl.rcav;
    const xcs = S.readings.filter(r => r.kind === 'xc');
    const pick = (ch, d) => { const rs = xcs.filter(r => r.chamber === ch && Math.abs(r.depth - d) < 0.06); return rs.length ? mean(lastN(rs, 3).map(r => r.val)) : null; };
    lines.push(L('r50x', 2, 'R<sub>50</sub> of the cross-calibration beam', 'cm', R50x, { abs: 0.01 }, 'Given by the department: the ' + xb.name + ' beam has R<sub>50</sub> = ' + fmt.fix(R50x, 2) + ' cm (measured earlier).'));
    lines.push(L('zx', 2, 'z<sub>ref</sub> in the cross-calibration beam', 'cm', zx, { abs: 0.04 }, 'z<sub>ref</sub> = 0.6 × ' + fmt.fix(R50x, 2) + ' − 0.1 = ' + fmt.fix(zx, 2) + ' cm.'));
    const m0 = pick(cyl.id, zx), m5 = pick(cyl.id, zx + 0.5 * rc), mp = pick(pp.id, zx);
    N.xc = { m0: m0, m5: m5, mp: mp };
    lines.push(L('xshift', 2, 'Shift for the cylindrical chamber: 0.5 r<sub>cav</sub>', 'cm', 0.5 * rc, { abs: 0.01 }, '0.5 × ' + fmt.fix(rc, 3) + ' = ' + fmt.fix(0.5 * rc, 3) + ' cm (typical radius of the ' + cyl.name + ').'));
    if (m0 && m5 && mp) {
      N.pgr = m5 / m0;
      lines.push(L('pgr', 2, 'P<sub>gr</sub> = M(z<sub>ref</sub> + 0.5 r<sub>cav</sub>) / M(z<sub>ref</sub>), cylindrical chamber', '', N.pgr, { abs: 0.003 }, 'P<sub>gr</sub> = ' + f3(m5) + ' / ' + f3(m0) + ' = ' + f4(N.pgr) + '. A cylinder is a gradient detector in an electron beam: its effective point is upstream of its centre. P<sub>gr</sub> is the form of TG-51 (1999); TRS-398 has no such factor and uses the reading with the centre at z<sub>ref</sub> + 0.5 r<sub>cav</sub> directly.'));
      N.Mcyl = m0 * N.pgr;
      lines.push(L('mcyl', 2, 'Cylindrical chamber, corrected reading M<sub>cyl</sub> = M(z<sub>ref</sub>) P<sub>gr</sub>', 'nC', N.Mcyl, { rel: 0.003 }, f3(m0) + ' × ' + f4(N.pgr) + ' = ' + f3(N.Mcyl) + ' nC (already corrected for the other influence quantities in this simulation). This equals the reading at z<sub>ref</sub> + 0.5 r<sub>cav</sub>, which TRS-398 uses directly.'));
      lines.push(L('mpp', 2, 'Plane-parallel chamber, M<sub>pp</sub> at z<sub>ref</sub>', 'nC', mp, { rel: 0.003 }, 'Mean of your plane-parallel readings in the cross-calibration beam: ' + f3(mp) + ' nC. No shift: the effective point of a plane-parallel chamber is at the inside of its front window.'));
      N.kqc = D.kR50cyl(R50x) * cyl.kecal; N.kqp = D.kR50pp(R50x) * pp.kecal;
      lines.push(L('kqc', 2, 'k<sub>Q</sub> of the cylinder at R<sub>50</sub> of this beam', '', N.kqc, { abs: 0.002 }, 'k′<sub>R50</sub> = 0.9905 + 0.0710 exp(−R<sub>50</sub>/3.67) = ' + f4(D.kR50cyl(R50x)) + ', times k<sub>ecal</sub> = ' + fmt.fix(cyl.kecal, 3) + ': ' + f4(N.kqc) + '. (TG-51 Eq. 19 and Table III. These tables are used for both protocols here; the TRS-398 electron tables were not read.)'));
      lines.push(L('kqp', 2, 'k<sub>Q</sub> of the plane-parallel chamber at R<sub>50</sub> of this beam', '', N.kqp, { abs: 0.002 }, 'k′<sub>R50</sub> = 1.2239 − 0.145 R<sub>50</sub><sup>0.214</sup> = ' + f4(D.kR50pp(R50x)) + ', times k<sub>ecal</sub> = ' + fmt.fix(pp.kecal, 3) + ': ' + f4(N.kqp) + '. (TG-51 Eq. 20 and Table II.)'));
      N.Nxc = N.Mcyl / mp * S.chp[cyl.id].nd * N.kqc;
      lines.push(L('nxc', 2, tg ? 'N<sub>D,w</sub> of the plane-parallel chamber in this beam' : 'N<sub>D,w,Qcross</sub> of the plane-parallel chamber', 'Gy/nC', N.Nxc, { rel: 0.004 }, 'Equal dose to water in the two readings: N<sub>pp</sub> = (M<sub>cyl</sub> / M<sub>pp</sub>) N<sub>D,w</sub><sup>cyl</sup> k<sub>Q,cyl</sub> = (' + f3(N.Mcyl) + ' / ' + f3(mp) + ') × ' + fmt.fix(S.chp[cyl.id].nd, 4) + ' × ' + f4(N.kqc) + ' = ' + fmt.fix(N.Nxc, 4) + ' Gy/nC.'));
      N.Nco = N.Nxc / N.kqp;
      if (tg) lines.push(L('nco', 2, 'N<sub>D,w</sub><sup>60Co</sup> of the plane-parallel chamber', 'Gy/nC', N.Nco, { rel: 0.004 }, 'Divide by its own k<sub>Q</sub> in the cross-calibration beam: ' + fmt.fix(N.Nxc, 4) + ' / ' + f4(N.kqp) + ' = ' + fmt.fix(N.Nco, 4) + ' Gy/nC.'));
    } else {
      lines.push(L('pgr', 2, 'P<sub>gr</sub> of the cylindrical chamber', '', NaN, { abs: 0.003 }, 'Cross-calibrate first: read the cylinder at z<sub>ref</sub> and at z<sub>ref</sub> + 0.5 r<sub>cav</sub>, and the plane-parallel chamber at z<sub>ref</sub>, in the cross-calibration beam.'));
    }
    // dose in the user's beam
    lines.push(L('nd', 3, 'N<sub>D,w</sub> used for the plane-parallel chamber', 'Gy/nC', N.Nco ? (tg ? N.Nco : N.Nxc) : NaN, { rel: 0.004 }, tg ? 'The cross-calibrated cobalt-60 value from part 2.' : 'The cross-calibrated value from part 2, valid at the quality of the cross-calibration beam.'));
    const c = correctionLines(S, G && G.chamber === pp.id ? G : null, e, null, 3, false);
    lines.push.apply(lines, envLines(S, e, 3)); lines.push.apply(lines, c.lines); Object.assign(N, c.N);
    if (c.ok && G && N.Nxc && isFinite(N.R50)) {
      const kqp = D.kR50pp(N.R50) * pp.kecal; N.kqpQ = kqp;
      const kQ = tg ? kqp : kqp / N.kqp; N.kq = kQ;
      lines.push(L('kq', 4, tg ? 'k<sub>Q</sub> = k′<sub>R50</sub> k<sub>ecal</sub>' : 'k<sub>Q,Qcross</sub> = k<sub>Q</sub>(Q) / k<sub>Q</sub>(Q<sub>cross</sub>)', '', kQ, { abs: 0.0025 },
        tg ? 'k′<sub>R50</sub> at R<sub>50</sub> = ' + fmt.fix(N.R50, 2) + ' cm is ' + f4(D.kR50pp(N.R50)) + '; times k<sub>ecal</sub> = ' + fmt.fix(pp.kecal, 3) + ': ' + f4(kqp) + '.' : 'k<sub>Q</sub>(Q) = ' + f4(kqp) + ' and k<sub>Q</sub>(Q<sub>cross</sub>) = ' + f4(N.kqp) + ', so ' + f4(kQ) + '.'));
      N.Dz = N.Mcorr * (tg ? N.Nco : N.Nxc) * kQ * 100 / G.last.mu;
      lines.push(L('Dz', 4, 'D<sub>w</sub> at z<sub>ref</sub> per MU', 'cGy/MU', N.Dz, { rel: 0.005 }, 'D<sub>w</sub> = M<sub>corr</sub> N k<sub>Q</sub> = ' + f3(N.Mcorr) + ' × ' + fmt.fix(tg ? N.Nco : N.Nxc, 4) + ' × ' + f4(kQ) + ' Gy per ' + G.last.mu + ' MU: ' + f4(N.Dz) + ' cGy/MU.'));
      pushFinal(S, lines, N, G, null, 5);
      N.out = N.Dz * 100 / N.rel;
      lines.push(L('out', 5, 'D<sub>w</sub> at z<sub>max</sub> per MU', 'cGy/MU', N.out, { rel: 0.005 }, 'D<sub>w</sub>(z<sub>max</sub>) = D<sub>w</sub>(z<sub>ref</sub>) × 100 / ' + f1(N.rel) + ' = ' + f4(N.out) + ' cGy/MU.', { final: true }));
    }
    return { lines: lines, N: N, ok: !!c.ok };
  }

  // checking one entry against a line
  D.parse = s => { const v = parseFloat(String(s).replace(',', '.').replace(/[^0-9eE+\-.]/g, '')); return isFinite(v) ? v : NaN; };
  D.checkLine = function (line, raw) {
    const v = D.parse(raw);
    if (!isFinite(v)) return { ok: false, v: NaN, msg: 'Enter a number.' };
    if (!isFinite(line.exp)) return { ok: null, v: v, msg: 'There is nothing to check this against yet: ' + String(line.work).replace(/^Not available yet: /, '') };
    const cands = [line.exp].concat(line.alts || []);
    const tol = line.tol.abs !== undefined ? line.tol.abs : Math.abs(line.exp) * line.tol.rel;
    if (cands.some(x => Math.abs(v - x) <= (line.tol.abs !== undefined ? tol : Math.abs(x) * line.tol.rel))) return { ok: true, v: v, msg: '' };
    let msg = 'This does not agree with the value that follows from your readings.';
    for (const t of line.traps || []) if (isFinite(t[0]) && Math.abs(v - t[0]) <= Math.max(tol, Math.abs(t[0]) * 0.002)) { msg = t[1]; break; }
    return { ok: false, v: v, msg: msg + (line.note ? ' ' + line.note : '') };
  };
  // audit scoring: the final output against the hidden truth
  D.score = function (S, entered) {
    const t = D.target(S), dev = (entered / t - 1) * 100, a = Math.abs(dev);
    return { truth: t, dev: dev, grade: a <= 1 ? 'Within 1%' : a <= 2 ? 'Within 2%' : 'Outside 2%', pass: a <= 2 };
  };
  // uncertainty budget (type A from the trainee's readings; type B typical)
  D.budget = function (S) {
    const G = doseGroups(S); if (!G || !G.M1) return null;
    const rs = S.readings.filter(r => r.kind === 'dose' && r.snap === G.key && r.V === G.V1 && r.pol === S.cert.pol);
    const v = rs.map(r => corr(S, r)), n = v.length, sA = n > 1 ? sdev(v) / Math.sqrt(n) / Math.abs(mean(v)) * 100 : NaN;
    return D.budgetFromA(n, sA);
  };
  D.budgetFromA = function (n, sA) {
    const rows = [['Reading, type A (standard deviation of the mean of ' + n + ')', 'A', sA],
      ['Calibration of the chamber at the standards laboratory', 'B', 0.5], ['Long-term stability of the chamber', 'B', 0.3], ['Beam quality factor k<sub>Q</sub> (tables)', 'B', 0.8],
      ['Chamber positioning (depth and set-up)', 'B', 0.3], ['Temperature and pressure, humidity', 'B', 0.15], ['Polarity and recombination corrections', 'B', 0.2], ['Electrometer calibration', 'B', 0.2],
      ['Beam data (PDD or TMR) used to reach z<sub>max</sub>', 'B', 0.3], ['Linac stability during the measurement', 'B', 0.2]];
    const comb = Math.sqrt(rows.reduce((s, r) => s + (isFinite(r[2]) ? r[2] * r[2] : 0), 0));
    return { rows: rows, combined: comb, expanded: 2 * comb, n: n };
  };

  // set-up verification: what the protocol asks for, compared with what was dialled. [ok, text]
  D.verify = function (S) {
    const su = S.setup, bm = bmOf(S.beamId), out = [], tg = S.tg, c = CH[su.chamber], el = S.radiation === 'electron';
    const add = (ok, t) => out.push([ok, t]);
    if (!el) {
      const ref = su.geom === 'SAD' ? bm.sad : bm.ssd0;
      add(Math.abs(su.dist - ref) < 0.6, su.geom === 'SAD' ? 'Isocentric set-up: the distance is the accelerator’s SAD (' + bm.sad + ' cm); you set ' + su.dist + ' cm.' : (tg ? 'SSD: TG-51 uses the clinical distance, normally 100 cm; you set ' + su.dist + ' cm.' : 'SSD: TRS-398 uses 100 cm; you set ' + su.dist + ' cm.'));
      add(Math.abs(su.depth - 10) < 0.06, 'The reference depth for photons is 10 g/cm² of water at the chamber centre' + (tg ? '.' : ' (the 2000 edition of TRS-398, used here, also allows 5 g/cm² when TPR20,10 is below 0.7; the 2024 revision does not).') + ' You set ' + su.depth + ' cm.' + (!tg && Math.abs(su.depth - 5) < 0.06 ? ' 5 cm is acceptable only if your measured TPR20,10 is below 0.7.' : ''));
      add(Math.abs(su.fs - 10) < 0.06, 'The reference field is 10 cm × 10 cm' + (su.geom === 'SAD' ? ' at the chamber (isocentre)' : ' at the surface') + '. You set ' + su.fs + ' cm.');
      add(c.kind === 'cyl', 'A cylindrical chamber is used for photons in both protocols.');
    } else {
      add(Math.abs(su.dist - 100) < 0.6, 'Electron beams are calibrated at SSD 100 cm; you set ' + su.dist + ' cm.');
      add(su.fs >= 10, 'The field must be at least 10 cm × 10 cm; you set ' + su.fs + ' cm.');
      add(c.kind === 'pp', 'The dose measurement uses the plane-parallel chamber (the cylinder is used in the cross-calibration).');
      const i = i50FromReadings(S);
      if (isFinite(i.v)) { const zr = D.zrefE(D.R50fromI50(i.v)); add(Math.abs(su.depth - zr) < 0.07, 'The reference depth is 0.6 R50 − 0.1 = ' + fmt.fix(zr, 2) + ' cm from your ionisation curve; you set ' + su.depth + ' cm.'); }
      else add(null, 'Measure the ionisation curve first: the reference depth depends on R50.');
    }
    add(su.pol === S.cert.pol, 'The certificate was issued for polarity ' + S.cert.pol + ' at ' + S.cert.V + ' V. Your routine polarity is ' + su.pol + '; the sheet’s M is the reading at the certificate polarity.');
    add(su.V >= 100 && su.V <= 400, 'The collecting voltage should be the normal operating voltage; you set ' + su.V + ' V.');
    if (S.thermoIn !== 'water') add(false, 'The thermometer is not in the water next to the chamber.');
    add(S.cond > 0.85, 'The chamber needs pre-irradiation, and a settled reading after any change of voltage or polarity. It is ' + fmt.fix(100 * S.cond, 0) + '% settled.');
    return out;
  };
  // fault diagnostics: each tool reports the true state and repairs it
  D.diagnose = function (S, tool) {
    const su = S.setup; S.fixed = S.fixed || {};
    if (tool === 'depth') { const tr = truth(S, su), bad = isF(S, 'depth'); if (bad) S.fixed.depth = true; return bad ? 'The front pointer puts the chamber centre at ' + fmt.fix(tr.depth, 1) + ' cm, not the ' + fmt.fix(su.depth, 1) + ' cm on the depth scale: the tank scale is out by 1.0 cm. It has been corrected; readings taken before are not usable.' : 'The pointer agrees with the depth scale to 1 mm.'; }
    if (tool === 'field') { const tr = truth(S, su), bad = isF(S, 'field'); if (bad) S.fixed.field = true; return bad ? 'The graticule shows ' + fmt.fix(tr.fs, 1) + ' cm, not ' + fmt.fix(su.fs, 1) + ' cm: the jaw readout is wrong. The jaws have been reset; readings taken before are not usable.' : 'The light field agrees with the dialled field size to 1 mm.'; }
    if (tool === 'temp') { const bad = S.thermoIn !== 'water'; S.thermoIn = 'water'; return bad ? 'The thermometer was lying on the console, in room air at ' + fmt.fix(S.env.thermoAir, 1) + ' °C. In the water next to the chamber it now reads ' + fmt.fix(S.env.Tw + S.env.thermoBias, 1) + ' °C. Read the temperature again.' : 'The thermometer is in the water beside the chamber.'; }
    if (tool === 'unit') { const bad = isF(S, 'unit'); if (bad) S.fixed.unit = true; return bad ? 'The faceplate said kPa but the instrument is working in ' + S.env.unit + '. The label has been corrected. Convert again.' : 'The faceplate label matches the instrument (' + S.env.unit + ').'; }
    if (tool === 'pol') { const bad = isF(S, 'pol'); if (bad) S.fixed.pol = true; return bad ? 'A test meter on the bias output shows that the polarity key does not reverse the voltage: both settings give the same polarity. The key has been replaced; take the opposite-polarity readings again.' : 'The bias reverses correctly.'; }
    return '';
  };
  D.clearReadings = function (S) { S.readings = []; };


  // ---------------------------------------------------------------- the trainee's own readings: the same factor functions, one worksheet
  // The inputs are the numbers a trainee has in front of them after a real calibration. Nothing here is hidden or simulated; the factors come from
  // the same functions as the simulated session (D.kTP, D.kpolTRS, D.ksPulsed, D.kqTRS, D.kqTG, D.R50fromI50 ...).
  D.OWN_ND_UNITS = [['Gy/nC', 1], ['mGy/nC', 0.001], ['cGy/nC', 0.01], ['Gy/µC', 0.001]];
  D.OWN_P_UNITS = ['kPa', 'hPa', 'mmHg'];
  const fin = x => typeof x === 'number' && isFinite(x);
  D.ownDefaults = function (protocol, radiation) {
    const tg = protocol === 'tg51', el = radiation === 'electron';
    return { protocol: tg ? 'tg51' : 'trs398', radiation: el ? 'electron' : 'photon', chamber: el ? 'proos' : 'ne2571', chamberKind: el ? 'pp' : 'cyl', chamberName: '', nd: el ? 0.0850 : 0.0540, ndUnit: 'Gy/nC', ndSource: 'cobalt',
      T0: tg ? 22 : 20, P0: tg ? 101.33 : 101.3, mv: 6, qMode: 'direct', tpr: NaN, m20: NaN, m10: NaN, dd10: NaN, foil: 0, i50: NaN, r50x: 8.1, kecal: NaN, kqOther: NaN, pgr: 1,
      T: NaN, P: NaN, Pu: 'kPa', calPol: '+', V1: 300, V2: 150, readings: '', Mopp: NaN, M2: NaN, beamType: 'pulsed', kelec: 1, leak: 0, mu: 100, depth: NaN, fs: 10, geom: 'SSD', dist: 100, pddz: NaN };
  };
  D.parseNums = function (t) { return String(t === undefined || t === null ? '' : t).split(/[\s;]+|,(?=\s)/).map(D.parse).filter(fin); };
  D.ownSheet = function (inp) {
    const I = Object.assign({}, D.ownDefaults(inp && inp.protocol, inp && inp.radiation), inp || {});
    const tg = I.protocol === 'tg51', el = I.radiation === 'electron', lines = [], N = {}, checks = [];
    const chk = (level, text) => checks.push({ level: level, text: text });
    const ln = (id, part, label, unit, val, work, extra) => { lines.push(Object.assign({ id: id, part: part, label: label, unit: unit, val: val, work: work }, extra || {})); return val; };
    const need = (id, part, label, unit, what) => ln(id, part, label, unit, NaN, 'Not available yet: ' + what);
    const nm = (a, b) => (tg ? a : b);
    const ch = CH[I.chamber] || null, cyl = ch ? ch.kind === 'cyl' : I.chamberKind !== 'pp', cname = ch ? ch.name : (I.chamberName || 'your chamber');
    // ---- 1. quality and reference conditions
    let q = NaN, zref = NaN;
    if (!el && !tg) {
      const ratio = I.qMode === 'ratio';
      q = ratio ? I.m20 / I.m10 : I.tpr;
      if (fin(q)) {
        ln('tpr', 1, 'Beam quality, TPR<sub>20,10</sub>', '', q, ratio ? 'M(20 cm) / M(10 cm) = ' + f3(I.m20) + ' / ' + f3(I.m10) + ' = ' + f4(q) + ' (same SAD and field at both depths).' : 'Entered: ' + f4(q) + '.');
        if (q < 0.5 || q > 0.85) chk('bad', 'TPR20,10 = ' + f3(q) + ' is outside 0.50 to 0.85, the range of the k_Q table. A megavoltage photon beam does not have this quality: check which reading is which.');
        else if (ratio && q > 0.83) chk('warn', 'TPR20,10 above 0.83 is unusual for a clinical beam: check that the 20 cm reading was not taken at a different SAD.');
      } else need('tpr', 1, 'Beam quality, TPR<sub>20,10</sub>', '', 'enter TPR20,10 or the two readings.');
      zref = 10;
      ln('zref', 1, 'Reference depth z<sub>ref</sub>', 'cm', 10, 'Photon beams in TRS-398: z<sub>ref</sub> = 10 g/cm²' + (fin(q) && q < 0.7 ? ' (the 2000 edition also allows 5 g/cm² because TPR<sub>20,10</sub> is below 0.7; the 2024 revision does not)' : '') + ', with the chamber centre there.');
    } else if (!el && tg) {
      let x = NaN, w = '';
      if (fin(I.dd10)) {
        if (I.dd10 < 50 || I.dd10 > 95) chk('bad', '%dd(10) = ' + f1(I.dd10) + '% is outside 50 to 95%. Enter the percentage depth dose at 10 cm for a 10 cm × 10 cm field at SSD 100 cm.');
        if (I.mv >= 10 && I.foil) { x = D.dd10xFoil(I.dd10, I.foil); w = '%dd(10)<sub>Pb</sub> = ' + f1(I.dd10) + '% with the 1 mm lead foil at ' + I.foil + ' cm; %dd(10)<sub>x</sub> = ' + f1(x) + '% (the foil equation applies only at 71% or 73% and above; below that the value is used as it is).'; }
        else if (I.mv >= 10) { x = D.dd10xInterim(I.dd10); w = 'No foil (interim equation, for a beam with a flattening filter): %dd(10)<sub>x</sub> = 1.267 %dd(10) − 20.0 = ' + f1(x) + '%, valid for 75% < %dd(10) ≤ 89%.'; if (I.dd10 <= 75 || I.dd10 > 89) chk('warn', 'The interim no-foil equation is valid for %dd(10) from 75% to 89%; yours is ' + f1(I.dd10) + '%. Use the foil method.'); }
        else { x = I.dd10; w = 'Below 10 MV the foil is not used for a beam with a flattening filter: %dd(10)<sub>x</sub> = %dd(10) = ' + f1(x) + '% (open beam). A flattening-filter-free beam needs the 1 mm lead foil at every energy (addendum 2014), which this line does not cover.'; }
        ln('x', 1, '%dd(10)<sub>x</sub>, beam quality', '%', x, w);
        if (x < 58 || x > 86) chk('warn', '%dd(10)x = ' + f1(x) + '% is outside the range where the TG-51 k_Q fit applies (63 to 86%; below 63% the table is joined to 1.000 at 58%).');
      } else need('x', 1, '%dd(10)<sub>x</sub>, beam quality', '%', 'enter the measured %dd(10).');
      q = x; zref = 10;
      ln('zref', 1, 'Reference depth', 'cm', 10, 'TG-51: water-equivalent depth of 10 cm to the centre of a cylindrical chamber.');
    } else {
      const i50 = I.i50;
      if (fin(i50)) {
        N.I50 = i50; N.R50 = D.R50fromI50(i50); q = N.R50; zref = D.zrefE(N.R50);
        ln('i50', 1, 'I<sub>50</sub>, depth of half the maximum ionisation', 'cm', i50, 'Entered: ' + fmt.fix(i50, 2) + ' cm.');
        ln('r50', 1, 'R<sub>50</sub>, from I<sub>50</sub>', 'cm', N.R50, 'R<sub>50</sub> = ' + (i50 <= 10 ? '1.029 I<sub>50</sub> − 0.06' : '1.059 I<sub>50</sub> − 0.37') + ' = ' + fmt.fix(N.R50, 2) + ' cm.');
        ln('zref', 1, 'Reference depth z<sub>ref</sub>', 'cm', zref, 'z<sub>ref</sub> = 0.6 R<sub>50</sub> − 0.1 = 0.6 × ' + fmt.fix(N.R50, 2) + ' − 0.1 = ' + fmt.fix(zref, 2) + ' cm.');
        if (i50 < 1 || i50 > 12) chk('bad', 'I50 = ' + fmt.fix(i50, 2) + ' cm is outside 1 to 12 cm. For a 6 to 20 MeV beam it is about 2 to 8 cm; check the units.');
      } else need('i50', 1, 'I<sub>50</sub>', 'cm', 'enter I50 from your ionisation curve.');
    }
    if (fin(I.depth) && fin(zref)) { if (Math.abs(I.depth - zref) > (el ? 0.07 : 0.06) && !(!el && !tg && Math.abs(I.depth - 5) < 0.06 && fin(q) && q < 0.7)) chk('warn', 'You measured at ' + fmt.fix(I.depth, 2) + ' cm but the reference depth is ' + fmt.fix(zref, 2) + ' cm.'); }
    if (fin(I.fs) && I.fs < 10) chk('warn', 'The reference field is at least 10 cm × 10 cm; you entered ' + fmt.fix(I.fs, 1) + ' cm.');
    // ---- 2. chamber and calibration
    const f = (D.OWN_ND_UNITS.find(u => u[0] === I.ndUnit) || [0, 1])[1], nd = I.nd * f;
    if (fin(nd)) {
      ln('nd', 2, nm('N<sub>D,w</sub><sup>60Co</sup>', 'N<sub>D,w</sub>') + (el && I.ndSource === 'cross' && !tg ? ' (cross-calibrated)' : ''), 'Gy/nC', nd, 'Entered ' + I.nd + ' ' + I.ndUnit + ' for ' + cname + ', which is ' + fmt.fix(nd, 4) + ' Gy/nC.');
      if (cyl ? (nd < 0.01 || nd > 0.2) : (nd < 0.03 || nd > 1.5)) chk('warn', 'N_D,w = ' + fmt.fix(nd, 4) + ' Gy/nC is unusual for a ' + (cyl ? 'cylindrical (Farmer-type chambers are about 0.05)' : 'plane-parallel chamber (typically 0.05 to 0.5)') + '. Check the unit on the certificate.');
    } else need('nd', 2, 'N<sub>D,w</sub>', 'Gy/nC', 'enter the calibration coefficient.');
    // ---- 3. corrections
    const Pk = D.toKPa(I.P, I.Pu);
    let ktp = NaN;
    if (fin(I.T) && fin(Pk)) {
      ktp = D.kTP(I.T, Pk, I.T0, I.P0);
      ln('T', 3, 'Water temperature', '°C', I.T, 'Entered: ' + f1(I.T) + ' °C.');
      ln('P', 3, 'Air pressure in kPa', 'kPa', Pk, 'Entered ' + I.P + ' ' + I.Pu + '. 1 kPa = 10 hPa = 7.5006 mmHg: ' + fmt.fix(Pk, 2) + ' kPa.');
      ln('ktp', 3, nm('P<sub>TP</sub>', 'k<sub>TP</sub>'), '', ktp, 'k<sub>TP</sub> = [(273.2 + T) / (273.2 + ' + I.T0 + ')] × [' + I.P0 + ' / P] = [' + f1(273.2 + I.T) + ' / ' + f1(273.2 + I.T0) + '] × [' + I.P0 + ' / ' + fmt.fix(Pk, 2) + '] = ' + f4(ktp));
      if (I.T < 10 || I.T > 35) chk('bad', 'A water temperature of ' + f1(I.T) + ' °C is not plausible in a treatment room: check the thermometer and the unit.');
      if (Pk < 85 || Pk > 106) chk('bad', 'A pressure of ' + fmt.fix(Pk, 1) + ' kPa is outside 85 to 106 kPa. ' + (I.Pu === 'kPa' && I.P > 500 ? 'The number looks like hPa or mmHg: change the unit.' : 'Check the unit selected for the barometer.'));
      else if (Math.abs(ktp - 1) > 0.06) chk('warn', 'k_TP = ' + f4(ktp) + ' differs from 1 by more than 6%: unusual unless the room is hot or high above sea level.');
    } else need('ktp', 3, nm('P<sub>TP</sub>', 'k<sub>TP</sub>'), '', 'enter the temperature and pressure.');
    const rd = D.parseNums(I.readings), leak = fin(I.leak) ? I.leak : 0, sg = x => (x < 0 ? -1 : 1);
    let M1 = NaN, sd = NaN;
    if (rd.length) {
      const mn = mean(rd); sd = sdev(rd); M1 = mn - sg(mn) * leak; N.nread = rd.length; N.sd = sd;
      ln('M1', 3, 'M<sub>1</sub>, mean reading at ' + I.V1 + ' V, polarity ' + (I.calPol === '+' ? '+' : '−') + ', leakage removed', 'nC per ' + I.mu + ' MU', M1, 'Mean of ' + rd.length + ' readings = ' + f3(mn) + ' nC (standard deviation of one reading ' + fmt.fix(sd, 3) + ' nC, ' + fmt.fix(Math.abs(sd / mn) * 100, 2) + '%)' + (leak ? ', less the leakage of ' + fmt.fix(leak, 4) + ' nC collected during the reading: ' + f3(M1) + ' nC.' : '. No leakage correction entered.'));
      if (rd.length < 3) chk('note', 'Only ' + rd.length + (rd.length === 1 ? ' reading' : ' readings') + ': a calibration normally uses at least three, so that the spread can be seen.');
      if (rd.length > 1 && Math.abs(sd / mn) > 0.005) chk('warn', 'The readings scatter by ' + fmt.fix(Math.abs(sd / mn) * 100, 2) + '% (one standard deviation). Readings that agree to better than about 0.2% are expected from a settled chamber: pre-irradiate, wait, and take them again.');
      if (rd.length > 2 && Math.abs(rd[rd.length - 1] - rd[0]) / Math.abs(mn) > 0.004 && (rd.every((v, i) => i === 0 || Math.abs(v) >= Math.abs(rd[i - 1])) || rd.every((v, i) => i === 0 || Math.abs(v) <= Math.abs(rd[i - 1])))) chk('note', 'The readings drift steadily in one direction: the chamber may not have settled (pre-irradiation) or the beam output is changing.');
      if (leak && Math.abs(leak / mn) > 0.002) chk('warn', 'The leakage is ' + fmt.fix(Math.abs(leak / mn) * 100, 2) + '% of the reading. Leakage above about 0.1% should be investigated.');
    } else need('M1', 3, 'M<sub>1</sub>', 'nC', 'enter your readings at the routine voltage and polarity.');
    let kpol = NaN, Mp = NaN, Mm = NaN;
    if (fin(M1) && fin(I.Mopp)) {
      const mo = I.Mopp - sg(I.Mopp) * leak;
      Mp = I.calPol === '+' ? M1 : mo; Mm = I.calPol === '+' ? mo : M1;
      kpol = tg ? D.kpolTG(Mp, Mm, M1) : D.kpolTRS(Mp, Mm, M1);
      ln('Mm', 3, 'M at the opposite polarity (signed), leakage removed', 'nC', mo, 'Entered ' + f3(I.Mopp) + ' nC; leakage removed: ' + f3(mo) + ' nC.');
      ln('kpol', 3, nm('P<sub>pol</sub>', 'k<sub>pol</sub>'), '', kpol, tg ? 'P<sub>pol</sub> = |(M<sup>+</sup> − M<sup>−</sup>) / (2M)| = |(' + f3(Mp) + ' − (' + f3(Mm) + ')) / (2 × ' + f3(M1) + ')| = ' + f4(kpol) : 'k<sub>pol</sub> = (|M<sup>+</sup>| + |M<sup>−</sup>|) / (2M) = (' + f3(Math.abs(Mp)) + ' + ' + f3(Math.abs(Mm)) + ') / (2 × ' + f3(Math.abs(M1)) + ') = ' + f4(kpol));
      if (sg(M1) === sg(I.Mopp)) chk('bad', 'The reading at the opposite polarity has the same sign as the routine reading: the polarity did not reverse. Enter the reading as the electrometer shows it, with its sign, and check the bias key.');
      else if (Math.abs(kpol - 1) > (cyl ? 0.01 : 0.02)) chk('warn', (nm('P_pol', 'k_pol')) + ' = ' + f4(kpol) + ' differs from 1 by more than ' + (cyl ? '1%' : '2%') + ', which is large for ' + (cyl ? 'a Farmer-type chamber (typically 0.1%)' : 'a plane-parallel chamber') + '. Check the readings and wait for the chamber to settle after reversing.');
    } else { need('kpol', 3, nm('P<sub>pol</sub>', 'k<sub>pol</sub>'), '', 'enter the reading at the opposite polarity.'); }
    let ks = NaN;
    const cont = I.beamType === 'continuous', scanned = I.beamType === 'scanned', M2 = fin(I.M2) ? I.M2 - sg(I.M2) * leak : NaN;
    if (fin(M1) && fin(M2) && fin(I.V1) && fin(I.V2) && I.V2 > 0) {
      const r = I.V1 / I.V2;
      ks = cont ? (tg ? D.pionContinuousTG(M1, M2, r) : D.ksContinuous(M1, M2, r)) : (tg ? D.pionPulsedTG(M1, M2, r) : D.ksPulsed(M1, M2, r, scanned));
      ln('M2', 3, 'M<sub>2</sub>, mean reading at ' + I.V2 + ' V (same polarity), leakage removed', 'nC', M2, 'Entered ' + f3(I.M2) + ' nC; leakage removed: ' + f3(M2) + ' nC.');
      ln('ks', 3, nm('P<sub>ion</sub>', 'k<sub>s</sub>'), '', ks, cont ? 'Continuous beam: k<sub>s</sub> = (r² − 1)/(r² − M<sub>1</sub>/M<sub>2</sub>) with r = ' + fmt.fix(r, 2) + ': ' + f4(ks)
        : tg ? 'Pulsed beam: P<sub>ion</sub> = (1 − V<sub>H</sub>/V<sub>L</sub>) / (M<sub>H</sub>/M<sub>L</sub> − V<sub>H</sub>/V<sub>L</sub>) = (1 − ' + fmt.fix(r, 2) + ') / (' + f4(M1 / M2) + ' − ' + fmt.fix(r, 2) + ') = ' + f4(ks)
          : 'Pulsed' + (scanned ? ', scanned' : '') + ' beam, V<sub>1</sub>/V<sub>2</sub> = ' + fmt.fix(r, 2) + ': k<sub>s</sub> = a<sub>0</sub> + a<sub>1</sub>(M<sub>1</sub>/M<sub>2</sub>) + a<sub>2</sub>(M<sub>1</sub>/M<sub>2</sub>)² with the tabulated a-values, M<sub>1</sub>/M<sub>2</sub> = ' + f4(M1 / M2) + ': ' + f4(ks));
      if (Math.abs(M1) < Math.abs(M2)) chk('bad', 'The reading at the lower voltage is larger than at the higher voltage (M2 > M1). Collection cannot improve when the voltage falls: check which reading is which and whether the chamber had settled.');
      if (r < 2 && !tg) chk('warn', 'V1/V2 = ' + fmt.fix(r, 2) + ': the protocol asks for a ratio of at least 2.' + (r < 1 ? ' V1 must be the larger voltage.' : ''));
      else if (r <= 1) chk('bad', 'V1 must be larger than V2.');
      if (!tg && !cont && (r < 2 || r > 5)) chk('note', 'The k_s coefficients are tabulated for V1/V2 from 2 to 5; the nearest row is used outside that.');
      if (fin(ks) && ks > 1.05) chk('warn', (nm('P_ion', 'k_s')) + ' = ' + f4(ks) + ' is above 1.05. The protocol advises another chamber or a lower dose per pulse. Check the readings first.');
      else if (fin(ks) && ks < 0.999) chk('warn', (nm('P_ion', 'k_s')) + ' = ' + f4(ks) + ' is below 1, which a chamber cannot have (collection is never more than complete). Check the readings and the voltages.');
    } else need('ks', 3, nm('P<sub>ion</sub>', 'k<sub>s</sub>'), '', 'enter the two voltages and the reading at the lower voltage.');
    const kelec = fin(I.kelec) ? I.kelec : NaN;
    ln('kelec', 3, nm('P<sub>elec</sub>', 'k<sub>elec</sub>'), '', kelec, 'Entered: ' + fmt.fix(kelec, 4) + (kelec === 1 ? ' (an electrometer calibrated together with the chamber has this value).' : '.'));
    if (fin(kelec) && Math.abs(kelec - 1) > 0.02) chk('warn', 'The electrometer factor ' + f4(kelec) + ' differs from 1 by more than 2%; check the certificate.');
    N.ktp = ktp; N.kpol = kpol; N.ks = ks; N.kelec = kelec; N.M1 = M1; N.Mp = Mp; N.Mm = Mm;
    const pgr = el && cyl ? (fin(I.pgr) ? I.pgr : NaN) : 1;
    let Mcorr = NaN;
    if ([M1, ktp, kpol, ks, kelec, pgr].every(fin)) {
      Mcorr = M1 * ktp * kpol * ks * kelec * pgr; N.Mcorr = Mcorr;
      ln('Mcorr', 3, 'Corrected reading M<sub>corr</sub>', 'nC per ' + I.mu + ' MU', Mcorr, 'M<sub>corr</sub> = M<sub>1</sub> × ' + nm('P<sub>TP</sub> P<sub>pol</sub> P<sub>ion</sub> P<sub>elec</sub>', 'k<sub>TP</sub> k<sub>pol</sub> k<sub>s</sub> k<sub>elec</sub>') + (pgr !== 1 ? ' × P<sub>gr</sub>' : '') + ' = ' + f3(M1) + ' × ' + f4(ktp) + ' × ' + f4(kpol) + ' × ' + f4(ks) + ' × ' + f4(kelec) + (pgr !== 1 ? ' × ' + f4(pgr) : '') + ' = ' + f3(Mcorr) + ' nC');
    } else need('Mcorr', 3, 'Corrected reading M<sub>corr</sub>', 'nC', 'every correction above.');
    if (el && cyl && pgr === 1) chk('note', 'A cylindrical chamber in an electron beam needs a correction for the dose gradient. If its centre was at z_ref (TG-51, 1999), enter P_gr = M(z_ref + 0.5 r_cav) / M(z_ref), which is not 1 on the falling part of the curve; until then it is taken as 1. If its centre was 0.5 r_cav deeper than z_ref, as TRS-398 asks, the reading already includes the gradient: leave P_gr at 1. The 2024 addendum to TG-51 uses no P_gr, but it needs its own quality factors, which are not the ones used here.');
    // ---- 4. k_Q and the dose at the reference depth
    let kq = NaN;
    if (!el) {
      if (ch && !(!tg && I.chamber !== 'ne2571') && fin(q)) {
        if (I.protocol === 'tg51') { const r = D.kqTG(ch.tgfit, q); kq = r.v; ln('kq', 4, 'k<sub>Q</sub> (addendum fit for this chamber)', '', kq, 'k<sub>Q</sub> = A + B×10<sup>−3</sup> %dd(10)<sub>x</sub> + C×10<sup>−5</sup> (%dd(10)<sub>x</sub>)² with the coefficients for the ' + ch.name + ' at ' + f1(q) + '%: ' + f4(kq) + (r.out ? ' (outside the 63 to 86 range of the fit)' : '') + '.'); }
        else { const r = D.kqTRS(q); kq = r.v; ln('kq', 4, 'k<sub>Q</sub> for the chamber at your TPR<sub>20,10</sub>', '', kq, 'Interpolating the Farmer-type row of the TRS-398 (2000) table at TPR<sub>20,10</sub> = ' + f3(q) + ': ' + f4(kq) + (r.out ? ' (outside the tabulated range)' : '') + '.'); }
        if (I.mv === 1.25) { /* cobalt: k_Q is 1 by definition */ }
      } else if (fin(I.kqOther)) { kq = I.kqOther; ln('kq', 4, 'k<sub>Q</sub> (your own value)', '', kq, 'You entered k<sub>Q</sub> = ' + f4(kq) + ' for ' + cname + '. This program only has the tabulated data of the chambers listed; take yours from the protocol table for your chamber.'); }
      else need('kq', 4, 'k<sub>Q</sub>', '', !fin(q) ? 'the beam quality.' : 'a k_Q value for this chamber: the data here cover only ' + (tg ? 'the NE 2571, PTW 30013 and Exradin A12' : 'the NE 2571 Farmer-type row') + '; choose one of them or enter your own k_Q.');
    } else if (fin(N.R50)) {
      const kk = ch ? ch.kecal : NaN, ke = fin(I.kecal) ? I.kecal : kk, kr = cyl ? D.kR50cyl(N.R50) : D.kR50pp(N.R50);
      if (!fin(ke)) need('kq', 4, 'k<sub>Q</sub>', '', 'k_ecal for this chamber (enter it).');
      else if (I.ndSource === 'cross' && !tg) { const kx = (cyl ? D.kR50cyl(I.r50x) : D.kR50pp(I.r50x)) * ke, kQ = kr * ke; kq = kQ / kx; ln('kq', 4, 'k<sub>Q,Qcross</sub> = k<sub>Q</sub>(Q) / k<sub>Q</sub>(Q<sub>cross</sub>)', '', kq, 'k<sub>Q</sub>(Q) = ' + f4(kQ) + ' at R<sub>50</sub> = ' + fmt.fix(N.R50, 2) + ' cm and k<sub>Q</sub>(Q<sub>cross</sub>) = ' + f4(kx) + ' at R<sub>50</sub> = ' + fmt.fix(I.r50x, 2) + ' cm, so ' + f4(kq) + '.'); }
      else { kq = kr * ke; ln('kq', 4, 'k<sub>Q</sub> = k′<sub>R50</sub> k<sub>ecal</sub>', '', kq, (cyl ? 'k′<sub>R50</sub> = 0.9905 + 0.0710 exp(−R<sub>50</sub>/3.67) = ' : 'k′<sub>R50</sub> = 1.2239 − 0.145 R<sub>50</sub><sup>0.214</sup> = ') + f4(kr) + ' at R<sub>50</sub> = ' + fmt.fix(N.R50, 2) + ' cm; times k<sub>ecal</sub> = ' + fmt.fix(ke, 3) + ': ' + f4(kq) + '. (TG-51 data are used for both protocols; the TRS-398 electron tables were not read.)'); }
      if (I.r50x && N.R50 > 9.5) chk('note', 'These formulae are for R50 up to about 9 to 10 cm.');
    } else need('kq', 4, 'k<sub>Q</sub>', '', 'the beam quality.');
    N.kq = kq;
    let Dz = NaN;
    if ([Mcorr, nd, kq, I.mu].every(fin) && I.mu > 0) {
      Dz = Mcorr * nd * kq * 100 / I.mu; N.Dz = Dz;
      ln('Dz', 4, nm('D<sub>w</sub><sup>Q</sup> at the reference depth per MU', 'D<sub>w,Q</sub>(z<sub>ref</sub>) per MU'), 'cGy/MU', Dz, 'D<sub>w</sub> = M<sub>corr</sub> N<sub>D,w</sub> k<sub>Q</sub> = ' + f3(Mcorr) + ' × ' + fmt.fix(nd, 4) + ' × ' + f4(kq) + ' = ' + fmt.fix(Mcorr * nd * kq, 4) + ' Gy for ' + I.mu + ' MU, i.e. ' + f4(Dz) + ' cGy/MU.');
    } else need('Dz', 4, 'Dose at the reference depth per MU', 'cGy/MU', 'the corrected reading, N<sub>D,w</sub>, k<sub>Q</sub> and the monitor units.');
    // ---- 5. the dose at the depth of maximum
    let out = NaN;
    if (fin(Dz) && fin(I.pddz) && I.pddz > 0) {
      out = Dz * 100 / I.pddz; N.out = out;
      ln('rel', 5, el ? 'Relative dose at z<sub>ref</sub> (your beam data)' : (I.geom === 'SAD' ? 'TMR-type value at z<sub>ref</sub> (your beam data)' : 'PDD at z<sub>ref</sub> (your beam data)'), '%', I.pddz, 'Entered from your beam data: ' + f1(I.pddz) + '% of the dose at the point of maximum.');
      ln('out', 5, 'D<sub>w</sub>(z<sub>max</sub>) per MU', 'cGy/MU', out, 'D<sub>w</sub>(z<sub>max</sub>) = D<sub>w</sub>(z<sub>ref</sub>) × 100 / ' + f1(I.pddz) + ' = ' + f4(out) + ' cGy/MU.', { final: true });
      if (I.pddz < 20 || I.pddz > 100.5) chk('bad', 'The relative dose at the reference depth must be between 20 and 100% of the maximum; you entered ' + f1(I.pddz) + '.');
      const dev = (out - 1) * 100;
      if (Math.abs(dev) > 3) chk('warn', 'The result is ' + (dev >= 0 ? '+' : '−') + fmt.fix(Math.abs(dev), 1) + '% from 1.000 cGy/MU. Most departments set the monitor chamber so that a 10 cm × 10 cm field gives 1 cGy per MU at the depth of maximum. If yours is set differently ignore this; if not, look for a slip in a unit, in the number of monitor units, or in a factor.');
      else if (Math.abs(dev) > 1.5) chk('note', 'The result is ' + (dev >= 0 ? '+' : '−') + fmt.fix(Math.abs(dev), 1) + '% from 1.000 cGy/MU: outside the usual 1.5% investigation level for a routine output check, if your machine is set to 1 cGy/MU.');
    } else need('out', 5, 'D<sub>w</sub>(z<sub>max</sub>) per MU', 'cGy/MU', 'enter the relative dose at the reference depth from your beam data.', { final: true });
    return { lines: lines, N: N, checks: checks, ok: fin(out), zref: zref, quality: q, inputs: I };
  };
  // Own-readings example made from a simulated session (so the numbers are consistent), transcribed as a trainee would copy them off the electrometer.
  D.ownSample = function (protocol, radiation, beam) {
    const el = radiation === 'electron', tg = protocol === 'tg51';
    const S = D.makeSession({ protocol: protocol, radiation: radiation, beam: beam || (el ? 'e9' : 'x6'), seed: tg ? 51 : 398, mode: 'study', refSetup: true });
    const su = S.setup, bm = bmOf(S.beamId), I = D.ownDefaults(protocol, radiation), ch = CH[su.chamber];
    su.V = 300; su.pol = '+'; su.mu = 100; D.preirradiate(S, 3000);
    D.take(S, 'leak', {}, 2);
    const m3 = kind => { D.preirradiate(S, 2000); return D.take(S, kind, {}, 3).map(r => r.val); };
    const rd = m3('dose'); su.pol = '-'; D.changeBias(S); D.preirradiate(S, 2000); const mo = D.take(S, 'dose', {}, 3).map(r => r.val);
    su.pol = '+'; su.V = 150; D.changeBias(S); D.preirradiate(S, 2000); const m2 = D.take(S, 'dose', {}, 3).map(r => r.val);
    const env = D.readEnv(S), lk = rnd(leakRate(S) * su.mu / RATE, 4);
    Object.assign(I, { chamber: su.chamber, chamberKind: ch.kind, nd: S.chp[su.chamber].nd, T: env.T, P: env.P, Pu: env.realUnit, T0: S.T0, P0: S.P0, calPol: '+', V1: 300, V2: 150, readings: rd.map(v => fmt.fix(v, 3)).join(', '), Mopp: rnd(mean(mo), 3), M2: rnd(mean(m2), 3), kelec: S.cert.kelec, leak: lk, mu: 100, depth: su.depth, fs: su.fs, dist: su.dist, geom: su.geom, pddz: D.card(S).rel, beamName: bm.name, mv: bm.nominal });
    if (!el && !tg) { su.V = 300; D.changeBias(S); D.preirradiate(S, 2000); const a = D.take(S, 'tpr', { depth: 10 }, 3).map(r => r.val), b = D.take(S, 'tpr', { depth: 20 }, 3).map(r => r.val); I.qMode = 'ratio'; I.m10 = rnd(mean(a), 3); I.m20 = rnd(mean(b), 3); I.tpr = rnd(I.m20 / I.m10, 4); }
    if (!el && tg) I.dd10 = rnd(bm.pdd(10, 10, bm.ssd0), 1);
    if (el) { I.i50 = rnd(D.I50fromR50(trueR50(bm)), 2); I.kecal = ch.kecal; I.ndSource = 'cobalt'; }
    return I;
  };

  // ---------------------------------------------------------------- exposed
  D.RATE = RATE; D.mean = mean; D.sdev = sdev; D.rnd = rnd;
  BL.dosimetry = D;
  // ================================================================ the page
  BL.addSection('beamlab', 'dosimetry', 'Reference dosimetry', 30, ['romp']);
  BL.addPresets('dosimetry', [
    { id: 'photon398', title: 'Photon output with the TRS-398 worksheet, 6 MV' },
    { id: 'photon51', title: 'Photon output with the TG-51 worksheet, 18 MV and the lead foil' },
    { id: 'electron398', title: 'Electron output with TRS-398: cross-calibrated plane-parallel chamber, 9 MeV' },
    { id: 'electron51', title: 'Electron output with TG-51: cross-calibrated plane-parallel chamber, 12 MeV' },
    { id: 'audit', title: 'Audit: no checking until the end, 10 MV' },
    { id: 'fault', title: 'Fault: find the mistake in the set-up' },
    { id: 'own398', title: 'Your own readings: photon worksheet, TRS-398' },
    { id: 'own51', title: 'Your own readings: photon worksheet, TG-51' }]);
  const PRE = {
    photon398: { protocol: 'trs398', radiation: 'photon', beam: 'x6', mode: 'study', seed: 398 },
    photon51: { protocol: 'tg51', radiation: 'photon', beam: 'x18', mode: 'study', seed: 51 },
    electron398: { protocol: 'trs398', radiation: 'electron', beam: 'e9', mode: 'study', seed: 3989 },
    electron51: { protocol: 'tg51', radiation: 'electron', beam: 'e12', mode: 'study', seed: 5112 },
    audit: { protocol: 'trs398', radiation: 'photon', beam: 'x10', mode: 'audit', seed: 2024 },
    fault: { protocol: 'tg51', radiation: 'photon', beam: 'x6', mode: 'fault', seed: 77 },
    own398: { protocol: 'trs398', radiation: 'photon', beam: 'x6', mode: 'study', seed: 398, data: 'own' },
    own51: { protocol: 'tg51', radiation: 'photon', beam: 'x6', mode: 'study', seed: 51, data: 'own' },
  };
  D.presets = PRE;
  const MISSIONS = [
    { id: 'dos-output', section: 'dosimetry', title: 'Calibrate a 6 MV output to 1 per cent', level: 1, preset: 'photon398',
      goal: 'Take readings in the simulated bunker, work down the TRS-398 worksheet and state the output at dmax. It is judged against the hidden true output of the machine.',
      steps: ['Guess k_Q for this chamber', 'Take readings and fill in the worksheet', 'Compare with the machine'], hint: 'Use Check all lines: a line that disagrees explains the usual slip.',
      learn: 'The calibration chain is reading, then corrections (temperature and pressure, polarity, recombination), then calibration coefficient and kQ. A 0.5 per cent slip anywhere carries straight into every patient dose.',
      stars: ['Compared with the machine', 'Within 2 per cent', 'Within 1 per cent'] },
    { id: 'dos-audit', section: 'dosimetry', title: 'Pass the audit at 10 MV', level: 2, preset: 'audit',
      goal: 'No line-by-line checking this time: enter your final output and be judged against the hidden truth. One star is within 2 per cent, two within 1 per cent, three within 0.5 per cent.',
      steps: ['Take your readings', 'Fill in every worksheet line', 'Submit the result for audit'],
      learn: 'An audit does not tell you which line was wrong, so the discipline is in the method: check the set-up before the first reading, and repeat readings until they agree.',
      stars: ['Within 2 per cent', 'Within 1 per cent', 'Within 0.5 per cent'] },
    { id: 'dos-fault', section: 'dosimetry', title: 'Find the fault in the bunker', level: 3, preset: 'fault',
      goal: 'One thing in the set-up is wrong. Use the diagnostic tools and name the fault. Fewer tools used earns more stars.',
      steps: ['Take readings and see that something is off', 'Use the diagnostic tools', 'Submit the diagnosis'], hint: 'Each tool tests one thing: depth, field, temperature, pressure or polarity.',
      learn: 'A systematic error does not average away. The fix is a check of each assumption (depth, field size, temperature, pressure, polarity) before trusting the readings.',
      stars: ['Correct diagnosis', 'Four tools or fewer', 'Two tools or fewer'] },
  ];
  W3.missions(MISSIONS); D.missions = MISSIONS;
  // beams a worksheet can use: unfiltered photon beams and electron beams of R50 up to 7 cm (the protocols do not cover FFF or MR-linac beams here)
  function beamIds(rad) {
    const out = [];
    for (const b of BL.beams.list()) {
      if (b.kind !== rad || b.fff || (b.B && b.B > 0)) continue;
      if (rad === 'electron' && b.quality && b.quality.R50 > 7) continue;
      out.push(b.id);
    }
    return out;
  }
  D.beamIds = beamIds;
  // beam picker items grouped by vendor and machine (Generic first, then Varian, Elekta)
  function machineItems(ids) {
    const groups = [], idx = {}, order = { Generic: 0, Varian: 1, Elekta: 2 };
    for (const id of ids) {
      const bm = bmOf(id); if (!bm) continue;
      const mc = BL.machines && BL.machines.forBeam ? BL.machines.forBeam(id) : null;
      const label = mc ? (mc.vendor === 'Generic' ? mc.model : mc.vendor + ' ' + mc.model) : 'Generic', rank = mc ? (order[mc.vendor] === undefined ? 3 : order[mc.vendor]) : 0;
      if (!(label in idx)) { idx[label] = { group: label, rank: rank, items: [] }; groups.push(idx[label]); }
      idx[label].items.push([id, bm.name]);
    }
    groups.sort((a, b) => a.rank - b.rank || (a.group < b.group ? -1 : 1));
    return groups.map(g => ({ group: g.group, items: g.items }));
  }
  D.machineItems = machineItems;
  const nameOf = id => (bmOf(id) || {}).name || id;
  const PART_TITLES = {
    trs398: { photon: ['', 'Treatment unit and reference conditions', 'Chamber and electrometer', 'Reading and corrections', 'Absorbed dose to water at the reference depth', 'Absorbed dose to water at the depth of maximum'], electron: ['', 'Beam quality and reference conditions', 'Cross-calibration of the plane-parallel chamber', 'Reading and corrections (plane-parallel chamber)', 'Absorbed dose to water at the reference depth', 'Absorbed dose to water at the depth of maximum'] },
    tg51: { photon: ['', 'Beam quality and reference conditions (Worksheet A, quality)', 'Chamber and electrometer', 'Reading and corrections', 'Dose to water at 10 cm depth', 'Dose to water at the depth of maximum'], electron: ['', 'Beam quality and reference conditions', 'Cross-calibration of the plane-parallel chamber', 'Reading and corrections (plane-parallel chamber)', 'Dose to water at the reference depth', 'Dose to water at the depth of maximum'] },
  };
  const OWN_TITLES = { trs398: ['', 'Beam quality and reference conditions', 'Chamber and calibration', 'Reading and corrections', 'Absorbed dose to water at the reference depth', 'Absorbed dose to water at the depth of maximum'], tg51: ['', 'Beam quality and reference conditions', 'Chamber and calibration', 'Reading and corrections', 'Dose to water at the reference depth', 'Dose to water at the depth of maximum'] };
  const EQ = {
    trs398: ['k<sub>TP</sub> = [(273.2 + T) / (273.2 + 20)] × [101.3 / P], T in °C and P in kPa (Eq. 11 of the 2000 edition; some countries use 22 °C as the reference).', 'k<sub>pol</sub> = (|M<sup>+</sup>| + |M<sup>−</sup>|) / (2M), M the reading at the routine polarity.', 'k<sub>s</sub> = a<sub>0</sub> + a<sub>1</sub>(M<sub>1</sub>/M<sub>2</sub>) + a<sub>2</sub>(M<sub>1</sub>/M<sub>2</sub>)² for a pulsed beam; the a-values are in Table 9 for V<sub>1</sub>/V<sub>2</sub> from 2 to 5. Continuous beam: k<sub>s</sub> = [(V<sub>1</sub>/V<sub>2</sub>)² − 1] / [(V<sub>1</sub>/V<sub>2</sub>)² − M<sub>1</sub>/M<sub>2</sub>].', 'TPR<sub>20,10</sub> = 1.2661 PDD<sub>20,10</sub> − 0.0595, for a beam with a flattening filter and a 10 × 10 cm² field.', 'k<sub>Q</sub> (NE 2571 Farmer-type, Table 14): TPR<sub>20,10</sub> 0.62 → 0.998, 0.65 → 0.995, 0.68 → 0.993, 0.70 → 0.991, 0.72 → 0.989, 0.74 → 0.986, 0.76 → 0.982, 0.78 → 0.975, 0.80 → 0.969 (interpolate).', 'Photons: z<sub>ref</sub> = 10 g/cm² (2000 edition: also 5 g/cm² if TPR<sub>20,10</sub> < 0.7; not in the 2024 revision), 10 cm × 10 cm. Electrons: R<sub>50</sub> = 1.029 R<sub>50,ion</sub> − 0.06 (up to 10 g/cm²); z<sub>ref</sub> = 0.6 R<sub>50</sub> − 0.1.'],
    tg51: ['P<sub>TP</sub> = [(273.2 + T) / (273.2 + 22.0)] × [101.33 / P] (Eq. 10).', 'P<sub>pol</sub> = |(M<sup>+</sup> − M<sup>−</sup>) / (2M)| with signed readings (Eq. 9).', 'P<sub>ion</sub>, pulsed beam: (1 − V<sub>H</sub>/V<sub>L</sub>) / (M<sub>H</sub>/M<sub>L</sub> − V<sub>H</sub>/V<sub>L</sub>) (Eq. 12); continuous: (1 − (V<sub>H</sub>/V<sub>L</sub>)²) / (M<sub>H</sub>/M<sub>L</sub> − (V<sub>H</sub>/V<sub>L</sub>)²) (Eq. 11). Above 1.05, use another chamber.', '%dd(10)<sub>x</sub>: below 10 MV equal to the open-beam %dd(10) if the beam has a flattening filter; a flattening-filter-free beam needs the foil at every energy. With 1 mm lead at 50 cm: [0.8905 + 0.00150 %dd(10)<sub>Pb</sub>] %dd(10)<sub>Pb</sub> (at 73% or more); at 30 cm: [0.8116 + 0.00264 %dd(10)<sub>Pb</sub>] %dd(10)<sub>Pb</sub> (at 71% or more); below these limits %dd(10)<sub>x</sub> = %dd(10)<sub>Pb</sub>; without foil (interim): 1.267 %dd(10) − 20.0 for 75 to 89%.', 'k<sub>Q</sub> = A + B×10<sup>−3</sup> %dd(10)<sub>x</sub> + C×10<sup>−5</sup> (%dd(10)<sub>x</sub>)² for 63 to 86 (addendum 2014, Table I); NE 2571: 0.9882, 1.486, −2.140; PTW 30013: 0.9652, 2.141, −2.623; Exradin A12: 1.0146, 0.777, −1.666.', 'Electrons: R<sub>50</sub> = 1.029 I<sub>50</sub> − 0.06 (2 to 10 cm); z<sub>ref</sub> = 0.6 R<sub>50</sub> − 0.1; k′<sub>R50</sub> (cylindrical) = 0.9905 + 0.0710 exp(−R<sub>50</sub>/3.67); k′<sub>R50</sub> (plane-parallel) = 1.2239 − 0.145 R<sub>50</sub><sup>0.214</sup>; k<sub>Q</sub> = k′<sub>R50</sub> k<sub>ecal</sub>. k<sub>ecal</sub>: NE 2571 0.903, A12 0.906, PTB/Roos 0.901, Markus 0.905. P<sub>gr</sub> = M(z<sub>ref</sub> + 0.5 r<sub>cav</sub>) / M(z<sub>ref</sub>).'],
  };
  BL.addStyle('dos', '.dos-side{display:flex;flex-direction:column;gap:var(--sp-4);min-width:0}#dos-new.calm2-moved{display:none}#dos-tile-kq .sym{text-transform:none;letter-spacing:0}#dos-sheet,#dos-own,#dos-result{scroll-margin-top:calc(var(--top-h) + var(--sp-3))}' +
    '.dos-meter{background:var(--screen);color:var(--screen-ink);border:1px solid var(--screen-line);border-radius:var(--r);padding:var(--sp-3);display:flex;flex-direction:column;gap:var(--sp-3)}' +
    '.dos-meter-top{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:var(--sp-1) var(--sp-3);font:var(--w-head) var(--t-xs)/var(--lh-head) var(--font-d);letter-spacing:var(--ls);text-transform:none;color:var(--screen-dim)}' +
    '.dos-lcd{display:flex;align-items:baseline;justify-content:flex-end;gap:var(--sp-2);background:var(--screen-2);border:1px solid var(--screen-line);border-radius:var(--r-s);padding:var(--sp-2) var(--sp-3)}' +
    '.dos-lcd-num{font:var(--w-num) var(--t-3xl)/var(--lh-head) var(--font-m);font-variant-numeric:var(--num);color:var(--screen-ink)}.dos-lcd-unit{font-family:var(--font-m);color:var(--screen-dim)}' +
    '.dos-lamps{display:flex;flex-wrap:wrap;gap:var(--sp-2)}.dos-lampchip{font:var(--w-num) var(--t-xs)/var(--lh) var(--font-m);border:1px solid var(--screen-line);border-radius:var(--r-xs);padding:var(--sp-0) var(--sp-2);color:var(--screen-ink)}.dos-lampchip b{color:var(--screen-dim);font-weight:var(--w-num);margin-right:var(--sp-2)}' +
    '.dos-settle{display:grid;grid-template-columns:auto 1fr auto;gap:var(--sp-2);align-items:center;font-size:var(--t-xs);color:var(--screen-dim)}.dos-settle b{color:var(--screen-ink);font-family:var(--font-m);font-weight:var(--w-num)}' +
    '.dos-settle .bar{background:var(--screen-3)}.dos-settle .bar>i{width:100%;transform-origin:0 50%;background:var(--screen-accent);border-radius:0}' +
    '.dos-gauges{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr));gap:var(--sp-2)}.dos-gauge{border:1px solid var(--line);border-radius:var(--r-s);padding:var(--sp-2) var(--sp-3);background:var(--surface-2)}.dos-gauge span{display:block;font-size:var(--t-xs);color:var(--ink-3)}.dos-gauge b{font-family:var(--font-m);font-weight:var(--w-num);font-size:var(--t-xl)}' +
    '#dos-cert{grid-template-columns:minmax(0,2fr) minmax(0,3fr)}#dos-cert dd{text-align:left;overflow-wrap:anywhere}' +
    '.dos-part{border:1px solid var(--line);border-radius:var(--r-s);padding:var(--sp-3);display:flex;flex-direction:column;gap:var(--sp-2);background:var(--surface)}.dos-part-h{display:flex;align-items:center;gap:var(--sp-2)}.dos-part-h h4{margin:0;font-size:var(--t-l)}' +
    '.dos-partno{flex:none;display:inline-flex;align-items:center;justify-content:center;min-width:var(--sp-5);min-height:var(--sp-5);border-radius:50%;background:var(--tint);color:var(--accent);font-family:var(--font-m);font-weight:var(--w-head)}' +
    '.dos-row{display:grid;grid-template-columns:minmax(0,1fr) calc(112px * max(1,var(--ts)));gap:var(--sp-1) var(--sp-3);align-items:center}.dos-row .dos-mark{grid-column:1/-1;justify-self:end}.dos-row label{font-size:var(--t-m)}.dos-row .dos-unit{display:block;font-size:var(--t-xs);color:var(--ink-3)}' +
    '.dos-msg{margin:0;font-size:var(--t-s);color:var(--bad)}.dos-listbox{width:100%;min-width:0}.dos-end{align-items:flex-end}' +
    '.dos-form{display:flex;flex-direction:column}.dos-form .ui-group-body{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,calc(208px * var(--ts))),1fr));gap:var(--sp-4);align-items:start}' +
    '.dos-ownsheet{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,calc(360px * var(--ts))),1fr));gap:var(--sp-3)}.dos-ownsheet .ui-disc{margin:0}.dos-ownsheet .is-long{grid-column:1/-1;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,calc(330px * var(--ts))),1fr));gap:var(--sp-2) var(--sp-5);align-items:start}.dos-ownsheet .is-long>header{grid-column:1/-1}.dos-ownsheet .ui-disc-title{flex:1;min-width:0}' +
    '.dos-ownrow{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(calc(6ch + var(--sp-2)),auto);gap:var(--sp-2);align-items:baseline;font-weight:var(--w-body)}.dos-ownrow .n{font-family:var(--font-m);font-weight:var(--w-num);text-align:right}.dos-ownrow .u{color:var(--ink-3);font:var(--w-body) var(--t-xs)/var(--lh) var(--font-m)}' +
    // a closed group of the dock tells what it is set to; the words are not part of the group's own title
    '.dos-g:not([open])>summary>span[data-val]{display:flex;flex-wrap:wrap;justify-content:space-between;gap:0 var(--sp-3)}.dos-g:not([open])>summary>span[data-val]::after{content:attr(data-val);font:var(--w-body) var(--t-s)/var(--lh) var(--font-b);letter-spacing:var(--ls);text-transform:none;color:var(--ink-2)}' +
    '.dos-under{margin:0;padding:var(--sp-1) var(--sp-3) var(--sp-2);background:var(--screen);color:var(--screen-ink);font:var(--w-body) var(--t-xs)/var(--lh) var(--font-b)}' +
    '@media (min-width:1024px) and (min-height:820px){.dos-side{position:sticky;top:calc(var(--top-h) + var(--sp-3))}}');

  const FLAB = { dose: 'dose', leak: 'leakage 1 min', tpr: 'TPR', dd: 'depth dose', ion: 'ionisation', xc: 'cross-cal.' };
  // the last session of each set-up in this visit: Back (or a rebuild for the same history entry) finds the readings and the
  // worksheet as they were left. Only what is named here is kept: values, and the small box of the k_Q guess taken out of its page.
  // Nothing of the page itself, or every page that was left would stay in memory. The trainee's own entries are not here: they have
  // one place, BL.importer (memory for the visit, and the device when the trainee asks), so that "Clear my data" clears them all.
  let cleanup = null; const KEPT = {};
  const PLAIN = ['cfg', 'S', 'checks', 'verify', 'diag', 'result', 'shown', 'scanText', 'ionText', 'tprDepth', 'xcCh', 'xcDepth', 'note', 'said', 'pick', 'diagResult', 'pred', 'predDone', 'aboutBeam', 'ownOpen'];
  const plain = V => { const o = {}; for (const k of PLAIN) o[k] = V[k]; return o; };
  const entriesOf = S => Object.keys(S.entries).filter(k => String(S.entries[k] === undefined || S.entries[k] === null ? '' : S.entries[k]).trim() !== '').length;
  const worked = v => !!(v && v.S && (v.S.readings.length || entriesOf(v.S)));
  const workWords = v => { const n = v.S.readings.length, e = entriesOf(v.S), a = []; if (n) a.push(n + (n === 1 ? ' reading' : ' readings')); if (e) a.push(e + (e === 1 ? ' worksheet entry' : ' worksheet entries')); return a.join(' and '); };
  const asideWords = v => 'Set aside: ' + workWords(v) + '. The button under Session, in the controls, brings them back.';
  const OWN_KEY = 'dosimetry-own', ownSlot = (p, r) => OWN_KEY + '-' + p + '-' + r;
  const sym = (a, b) => h('span', { class: 'sym', html: a + '<sub>' + b + '</sub>' });
  // made out here: a function written inside enter() would hold on to the whole page for as long as the guess is kept
  const kqGuess = () => W3.predict({ id: 'dos-predict-kq', prompt: h('span', null, 'Before you use the worksheet: what is ', sym('k', 'Q'), ' for this chamber in this beam? It corrects for the beam quality differing from the calibration beam.'), unit: '', tolerance: 0.005, format: v => fmt.fix(v, 4) });
  BL.views.dosimetry = {
    enter(root, arg) {
      const dflt = PRE.photon398, saved = BL.store.get('dosimetryCfg', null), known = !!PRE[arg], key = known ? String(arg) : '';
      const wb = BL.ui.workbench({ id: 'dos', section: 'dosimetry', eyebrow: 'Beam lab', title: 'Reference dosimetry', railTitle: 'Session and equipment', stageTitle: 'Phantom and chamber set-up',
        purpose: 'Calibrate the output of a beam as it is done in the bunker: set up the phantom and the chamber, read the electrometer, work down the numbered worksheet of the protocol and state the dose per monitor unit. Or enter your own readings and get the full worksheet.',
        presets: { view: 'dosimetry', current: arg },
        limits: 'This is a teaching model of a calibration, not a calibration tool. The beam, chamber and electrometer are simulated with typical values; the checks use the equations and tables of the protocols as listed under the equations below (TRS-398 2000 edition; TG-51 with its 2014 photon addendum). Flattening-filter-free beams and small fields are not covered. Not for clinical use.',
        aboutMore: 'Equations, data, sources and the MR-linac note', about: [] });
      root.appendChild(wb.root);
      if (arg && !known && BL.unknownArg) BL.unknownArg('dosimetry', arg);
      // a set-up is applied when it is picked or first opened; on Back the trainee's own session stands
      const fresh = wb.setup(known ? arg : null, () => {});
      const kept = KEPT[key] || null, again = !fresh && !!kept;
      const V = again ? Object.assign({ prev: kept.prev || null, own: null, ownKeep: false }, plain(kept)) : { prev: worked(kept) ? plain(kept) : kept ? kept.prev || null : null, cfg: Object.assign({}, dflt, PRE[arg] || (saved && saved.protocol ? saved : {})), shown: false, checks: {}, verify: null, diag: [], result: null, scanText: '1.5, 2, 2.5, 3, 5, 10.2, 15, 20', ionText: '', tprDepth: 10, xcCh: 'cyl', xcDepth: null, note: '', said: '', own: null, ownKeep: false };
      if (!V.cfg.data) V.cfg.data = 'sim';
      D.live = V;
      const canvas = h('canvas', { id: 'dos-canvas' });
      wb.stage.appendChild(canvas);
      // the words that have no room in the picture stand in a line under it; on a narrow stage the picture gives it the height
      const under = h('p', { class: 'dos-under', id: 'dos-side-words', hidden: true }), lineH = cw => { const ts = BL.ui.px(12) / 12; return cw < 480 * ts ? 12 + 17 * ts * Math.ceil(430 * ts / cw) : 0; };
      wb.stage.appendChild(under);
      const stg = BL.ui.stage(canvas, { label: 'Side view of the water phantom and the chamber', height: cw => cw * (cw < 480 ? 0.95 : 0.6) - lineH(cw), minH: 240, maxH: 4000, zoom: false, describe: () => setupLabel(V) + ' The head is not drawn to scale.', draw: (c, s) => { const t = drawSetup(c, s, V).join(' · '); if (under.textContent !== t) under.textContent = t; under.hidden = !t; } });
      // the read-outs, made once: the lead answers the question of the set-up (the difference from the true output, or your own output)
      const tile = (id, label, unit, format) => BL.ui.tile({ id: 'dos-tile-' + id, label: label, unit: unit, format: format }), f4 = x => fmt.fix(x, 4), whole = x => String(Math.round(x));
      const SIM = { dev: tile('dev', 'Difference from the true output', '%', x => (x >= 0 ? '+' : '−') + fmt.fix(Math.abs(x), 2)), entered: tile('entered', 'Your output at the depth of maximum', 'cGy/MU', f4), true: tile('true', 'True output of the machine', 'cGy/MU', f4),
        n: tile('n', 'Readings taken', '', whole), cond: tile('cond', 'Chamber settled', '%', whole) };
      const OWN = { out: tile('out', 'Dose per MU at the depth of maximum', 'cGy/MU', f4), dz: tile('dz', 'Dose per MU at the reference depth', 'cGy/MU', f4), kq: tile('kq', sym('k', 'Q'), '', f4), mcorr: tile('mcorr', 'Corrected reading', 'nC', x => fmt.fix(x, 3)) };
      let shownTiles = null;

      function newSession(seed) {
        const c = V.cfg; V.S = D.makeSession({ protocol: c.protocol, radiation: c.radiation, beam: c.beam, seed: seed === undefined ? c.seed : seed, mode: c.mode });
        V.checks = {}; V.verify = null; V.diag = []; V.result = null; V.shown = false; V.note = ''; V.pick = ''; V.diagResult = null; V.pred = null; V.predDone = false; V.said = '';
        V.ionText = c.radiation === 'electron' ? ionDefault(V.S) : ''; V.xcDepth = null;
      }
      function ionDefault(S) { const bm = bmOf(S.beamId), a = []; for (let z = 0.5; z < bm.quality.Rp + 0.9; z += 0.5) a.push(rnd(z, 1)); return a.join(', '); }
      // the trainee's own entries: each protocol and radiation has its place for the visit; the device has one, for the last that was kept
      function ownSave() {
        const im = BL.importer; if (!im || !im.remember || !V.own) return;
        const rec = { kind: 'form', name: 'dosimetry readings', columns: [], rows: [], inp: Object.assign({}, V.own) };
        im.remember(ownSlot(V.own.protocol, V.own.radiation), rec); if (V.ownKeep) im.remember(OWN_KEY, rec, true);
      }
      function ownForget() { const im = BL.importer; V.ownKeep = false; if (im && im.forget) for (const k of [OWN_KEY, ownSlot('trs398', 'photon'), ownSlot('tg51', 'photon'), ownSlot('trs398', 'electron'), ownSlot('tg51', 'electron')]) im.forget(k); }
      function ownLoad() { V.ownRes = null; V.ownKeep = false; if (!ownRecall()) ownReset(); }
      function ownReset() { V.own = D.ownDefaults(V.cfg.protocol, V.cfg.radiation); V.own.beamName = nameOf(V.cfg.beam); V.own.mv = (bmOf(V.cfg.beam) || {}).nominal || 6; }
      function ownRecall() {
        const im = BL.importer, c = V.cfg, fits = r => !!(r && r.inp && r.inp.protocol === c.protocol && r.inp.radiation === c.radiation); if (!im || !im.recall) return false;
        const dev = im.recall(OWN_KEY), kept = fits(dev), r = kept ? dev : im.recall(ownSlot(c.protocol, c.radiation));
        if (fits(r)) { const I = D.ownDefaults(V.cfg.protocol, V.cfg.radiation); for (const k of Object.keys(r.inp)) I[k] = r.inp[k] === null && typeof I[k] === 'number' ? NaN : r.inp[k]; V.own = I; V.ownKeep = kept; return true; }
        return false;
      }
      if (!again) {
        newSession();
        // a set-up that is opened again, or reset, starts a new session: what was in the last one is told, and can be brought back
        if (V.cfg.data !== 'own') V.said = worked(kept) ? asideWords(kept) : !known && saved && saved.protocol ? 'Taken up from last time: ' + (V.cfg.protocol === 'tg51' ? 'TG-51' : 'TRS-398') + ', ' + nameOf(V.cfg.beam) + ', ' + V.cfg.mode + ' mode. No readings yet.' : '';
      }
      ownLoad();
      // ---- wave 3: the k_Q prediction and the missions
      function predPanel() {
        if (V.cfg.data === 'own' || V.cfg.radiation !== 'photon') return null;
        if (!V.pred) V.pred = kqGuess();
        return V.pred && V.pred.el ? V.pred.el : null;
      }
      function revealKq(sh) {
        if (!V.pred || V.predDone) return;
        const l = sh.lines.find(x => x.id === 'kq'); if (!l || !isFinite(l.exp)) return;
        const g = W3.num(V.pred.value()); if (g === null) return;
        try { V.pred.reveal(l.exp); } catch (e) { /* ignore */ }
        V.predDone = true;
      }
      function dosMission(r) {
        const a = Math.abs(r.dev), mode = V.cfg.mode;
        if (V.cfg.data === 'own') return;
        if (mode === 'study') { W3.step('dos-output', 2); W3.done('dos-output', { stars: a <= 1 ? 3 : a <= 2 ? 2 : 1, value: r.dev, unit: '%', note: (r.dev >= 0 ? '+' : '−') + fmt.fix(a, 2) + '% from the true output' }); }
        else if (mode === 'audit') { if (a <= 2) { W3.step('dos-audit', 2); W3.done('dos-audit', { stars: a <= 0.5 ? 3 : a <= 1 ? 2 : 1, value: r.dev, unit: '%', note: (r.dev >= 0 ? '+' : '−') + fmt.fix(a, 2) + '% from the true output' }); } else W3.progress('dos-audit', 0.6, 'Outside 2 per cent: start a new session and try again'); }
      }
      // A switch that needs another session puts the present one aside first; one that does not (a look at My own readings and back)
      // leaves it alone. The simulated session is compared with the switches when it is shown again.
      function setCfg(patch, fresh) {
        const was = V.cfg.protocol + V.cfg.radiation, wasOwn = V.cfg.data === 'own', S = V.S; let aside = false;
        V.cfg = Object.assign({}, V.cfg, patch);
        const c = V.cfg, ids = beamIds(c.radiation);
        if (ids.indexOf(c.beam) < 0) c.beam = c.radiation === 'electron' ? (ids.indexOf('e9') >= 0 ? 'e9' : ids[0]) : (ids.indexOf('x6') >= 0 ? 'x6' : ids[0]);
        try { BL.store.set('dosimetryCfg', c); } catch (e) { /* the page works without saved state */ }
        if (c.data !== 'own' && (fresh || S.protocol !== c.protocol || S.radiation !== c.radiation || S.beamId !== c.beam || S.mode !== c.mode)) {
          aside = worked(V); if (aside) V.prev = Object.assign(plain(V), { cfg: Object.assign({}, c, { data: 'sim', protocol: S.protocol, radiation: S.radiation, beam: S.beamId, mode: S.mode }) });
          newSession(fresh ? Math.floor(Math.random() * 1e6) : c.seed); if (aside) V.said = asideWords(V.prev);
        }
        if (c.protocol + c.radiation !== was || (c.data === 'own' && !wasOwn)) ownLoad();
        else if (patch.beam) { V.own.beamName = nameOf(c.beam); V.own.mv = (bmOf(c.beam) || {}).nominal || 6; V.ownRes = null; if (c.data === 'own') ownSave(); }
        render(); if (aside && !fresh) say(V.said);
      }
      // the session that was set aside and the present one change places
      function bringBack() {
        const p = V.prev, now = worked(V) ? plain(V) : null, was = V.cfg.protocol + V.cfg.radiation; if (!p) return;
        Object.assign(V, p); V.prev = now; try { BL.store.set('dosimetryCfg', V.cfg); } catch (e) { /* the page works without saved state */ }
        if (V.cfg.protocol + V.cfg.radiation !== was) ownLoad();
        tellAll('The last session is back: ' + workWords(V) + '.'); if (!BL.$('dos-restore')) { try { G.session.querySelector('summary').focus({ preventScroll: true }); } catch (e) { /* none */ } }
      }
      V.setCfg = setCfg;

      // ---------------- the rail
      // four groups made once, so what the trainee opened stays open through the redraws: the first opens, the later ones start closed
      // and tell what they are set to
      const mkGroup = (id, title, open) => { const g = BL.ui.group(title, [], { id: id, collapsible: true, open: open }); g.classList.add('dos-g'); return g; };
      const G = { session: mkGroup('dos-g-session', 'Session', true), setup: mkGroup('dos-g-setup', 'Phantom and chamber', false), elec: mkGroup('dos-g-elec', 'Chamber and electrometer', false), readings: mkGroup('dos-g-readings', 'Readings', false) };
      const fill = (g, kids) => { BL.clear(g.body); for (const k of kids) if (k) g.body.appendChild(k); };
      const tell = (g, t) => { const s = g.querySelector('summary > span'); if (s) s.setAttribute('data-val', t); };
      function tellGroups() {
        const c = V.cfg, su = V.S.setup;
        tell(G.session, (c.protocol === 'tg51' ? 'TG-51' : 'TRS-398') + ', ' + nameOf(c.beam) + ', ' + c.mode); tell(G.setup, fmt.sig(su.depth, 3) + ' cm deep, ' + fmt.sig(su.fs, 3) + ' × ' + fmt.sig(su.fs, 3) + ' cm'); tell(G.elec, (su.pol === '+' ? '+' : '−') + su.V + ' V, ' + su.mu + ' MU'); tell(G.readings, V.S.readings.length + ' taken');
      }
      if (BL.machines && BL.machines.notice) wb.notice(BL.ui.notice({ id: 'dos-mach', textId: 'dos-machnote' }));
      const fld = (label, ctl, id, hint) => BL.ui.field(label, ctl, { id: id, hint: hint });
      const strInput = (id, value, on) => { const i = h('input', { class: 'input dos-listbox', id: id, type: 'text', value: value, autocomplete: 'off' }); i.addEventListener('input', () => on(i.value)); i.addEventListener('change', () => on(i.value)); return i; };
      function railSession() {
        const c = V.cfg, S = V.S, el = c.radiation === 'electron', bm = bmOf(c.beam), kids = [];
        kids.push(BL.ui.seg({ id: 'dos-data', label: 'Readings', items: [['sim', 'Simulated bunker'], ['own', 'My own readings']], value: c.data, onChange: v => setCfg({ data: v }) }));
        kids.push(BL.ui.seg({ id: 'dos-proto', label: 'Protocol', items: [['trs398', 'IAEA TRS-398'], ['tg51', 'AAPM TG-51']], value: c.protocol, onChange: v => setCfg({ protocol: v }) }));
        kids.push(BL.ui.seg({ id: 'dos-rad', label: 'Radiation', items: [['photon', 'Photons'], ['electron', 'Electrons']], value: c.radiation, onChange: v => setCfg({ radiation: v }) }));
        if (c.data !== 'own') kids.push(BL.ui.seg({ id: 'dos-mode', label: 'Mode', items: [['study', 'Study'], ['audit', 'Audit'], ['fault', 'Fault']], value: c.mode, onChange: v => setCfg({ mode: v }), hint: ({ study: 'Study: every worksheet line can be checked, with the reason when it is wrong, and the working shown.', audit: 'Audit: nothing is checked until you submit the final output, which is then compared with the hidden true output.', fault: 'Fault: one mistake is hidden in the set-up. Work the sheet, then use the diagnostic tools to find it.' })[c.mode] }));
        kids.push(BL.ui.select({ id: 'dos-beam', label: el ? 'Electron beam' : 'Photon beam', items: machineItems(beamIds(c.radiation)), value: c.beam, onChange: v => setCfg({ beam: v }) }));
        if (V.prev && c.data !== 'own') kids.push(BL.ui.button({ id: 'dos-restore', label: 'Bring back the last session', icon: 'reset', kind: 'quiet', size: 'small', title: workWords(V.prev) + ', ' + nameOf(V.prev.S.beamId), onClick: bringBack }));
        const mc = BL.machines && BL.machines.forBeam ? BL.machines.forBeam(c.beam) : null;
        if (bm) kids.push(BL.ui.disclosure('About this beam', h('p', { class: 'ui-hint', id: 'dos-beaminfo', text: (mc ? mc.vendor === 'Generic' ? mc.model : mc.vendor + ' ' + mc.model : 'Generic') + ', SAD ' + (bm.sad || 100) + ' cm. ' + (bm.matched || '') }), { id: 'dos-beamabout', open: !!V.aboutBeam, onToggle: o => { V.aboutBeam = o; } }));
        if (c.data !== 'own') kids.push(h('p', { class: 'ui-hint', text: 'Session ' + S.seed + '. Data edition: ' + (c.protocol === 'tg51' ? 'TG-51 (1999) with the 2014 photon addendum.' : 'TRS-398, 2000 edition (not yet checked against Rev. 1, 2024).') }));
        fill(G.session, kids);
      }
      function railSetup() {
        const S = V.S, su = S.setup, el = S.radiation === 'electron', bm = bmOf(S.beamId), kids = [];
        const chs = D.chambersFor(S.protocol, S.radiation, 'pp').map(id => [id, CH[id].name]);
        if (!chs.some(x => x[0] === su.chamber)) su.chamber = chs[0][0];
        if (!el) kids.push(BL.ui.seg({ id: 'dos-geom', label: 'Set-up', items: [['SSD', 'SSD'], ['SAD', 'SAD']], value: su.geom, onChange: v => { su.geom = v; su.dist = v === 'SAD' ? bm.sad : bm.ssd0; changed(v + ' set-up, ' + fmt.sig(su.dist, 4) + ' cm.'); } }));
        kids.push(BL.ui.number({ id: 'dos-dist', label: su.geom === 'SAD' && !el ? 'SAD' : 'SSD', unit: 'cm', value: su.dist, min: 50, max: 200, step: 1, onChange: v => { su.dist = v; soft((su.geom === 'SAD' && !el ? 'SAD ' : 'SSD ') + fmt.sig(v, 4) + ' cm.'); } }));
        kids.push(BL.ui.number({ id: 'dos-depth', label: 'Depth of the chamber centre or window', unit: 'cm', value: su.depth, min: 0, max: 40, step: 0.5, onChange: v => { su.depth = v; soft('Depth ' + fmt.sig(v, 3) + ' cm.'); } }));
        kids.push(BL.ui.number({ id: 'dos-fs', label: 'Field side', unit: 'cm', value: su.fs, min: 1, max: 40, step: 1, hint: su.geom === 'SAD' && !el ? 'at the isocentre' : 'at the surface', onChange: v => { su.fs = v; soft('Field ' + fmt.sig(v, 3) + ' × ' + fmt.sig(v, 3) + ' cm.'); } }));
        kids.push(BL.ui.select({ id: 'dos-chamber', label: 'Chamber', items: chs, value: su.chamber, onChange: v => { su.chamber = v; changed(CH[v].name + ' in the phantom.'); } }));
        if (V.cfg.mode !== 'audit') kids.push(BL.ui.button({ id: 'dos-verify', label: 'Verify the set-up', icon: 'check', kind: 'quiet', onClick: () => { const v = V.verify = D.verify(S), n = k => v.filter(x => x[0] === k).length; tellAll('Set-up checked: ' + n(true) + ' right, ' + n(false) + ' not right' + (n(null) ? ', ' + n(null) + ' not known yet' : '') + '.'); } }));
        if (V.verify) kids.push(h('ul', { class: 'prose small', id: 'dos-verify-list' }, V.verify.map(x => h('li', null, BL.ui.badge(x[0] === true ? 'ok' : x[0] === false ? 'not right' : 'note', x[0] === true ? 'good' : x[0] === false ? 'bad' : 'warn'), ' ', x[1]))));
        fill(G.setup, kids);
      }
      function railElectrometer() {
        const S = V.S, su = S.setup, kids = [];
        kids.push(BL.ui.number({ id: 'dos-v', label: 'Collecting voltage', unit: 'V', value: su.V, min: 10, max: 600, step: 50, onChange: v => { if (v !== su.V) { su.V = v; D.changeBias(S); soft('Collecting voltage ' + v + ' V. The chamber is ' + fmt.fix(100 * S.cond, 0) + '% settled.'); } } }));
        kids.push(BL.ui.seg({ id: 'dos-pol', label: 'Polarity', items: [['pos', '+'], ['neg', '−']], value: su.pol === '+' ? 'pos' : 'neg', onChange: v => { const np = v === 'pos' ? '+' : '-'; if (su.pol !== np) { su.pol = np; D.changeBias(S); } changed('Polarity ' + (np === '+' ? '+' : '−') + '. The chamber is ' + fmt.fix(100 * S.cond, 0) + '% settled.'); } }));
        kids.push(BL.ui.number({ id: 'dos-mu', label: 'Monitor units per reading', unit: 'MU', value: su.mu, min: 1, max: 2000, step: 10, onChange: v => { if (v > 0) { su.mu = v; soft(v + ' MU for each reading.'); } } }));
        kids.push(h('div', { class: 'row' },
          BL.ui.button({ id: 'dos-preirr', label: 'Pre-irradiate (2000 MU)', icon: 'beam', size: 'small', onClick: () => { D.preirradiate(S, 2000); V.verify = null; V.note = 'Pre-irradiated with 2000 MU. The chamber is ' + fmt.fix(100 * S.cond, 0) + '% settled.'; tellAll(V.note); } }),
          BL.ui.button({ id: 'dos-leak', label: 'Leakage check (1 min, beam off)', icon: 'chamber', size: 'small', onClick: () => { D.take(S, 'leak', {}, 1); tellAll('Leakage read for 1 minute with the beam off' + lastWords() + '.'); } })));
        if (V.note) kids.push(h('p', { class: 'ui-hint', text: V.note }));
        fill(G.elec, kids);
      }
      function railReadings() {
        const S = V.S, su = S.setup, el = S.radiation === 'electron', bm = bmOf(S.beamId), kids = [];
        kids.push(BL.ui.button({ id: 'dos-clear', label: 'Clear all readings', kind: 'quiet', size: 'small', onClick: () => { D.clearReadings(S); tellAll('All readings are cleared.'); } }));
        kids.push(h('p', { class: 'ui-hint', text: 'Take the readings you need: at the reference set-up at the collecting voltage with each polarity, and at a lower voltage (at least a factor of two lower). Settle the chamber after each change. The sheet uses the last three readings of each kind.' }));
        if (!el && S.protocol === 'trs398') kids.push(BL.ui.number({ id: 'dos-tprdepth', label: 'TPR depth', unit: 'cm', value: V.tprDepth, min: 1, max: 30, step: 1, hint: 'SAD set-up, 10 cm × 10 cm at the chamber', onChange: v => { V.tprDepth = v; } }),
          BL.ui.button({ id: 'dos-tpr', label: 'Read 3 times for TPR', size: 'small', onClick: () => { D.take(S, 'tpr', { depth: V.tprDepth }, 3); tellAll('Three readings taken at ' + fmt.fix(V.tprDepth, 0) + ' cm for the beam quality' + lastWords() + '.'); } }));
        if (!el && S.protocol === 'tg51') {
          const foilOk = bm.nominal >= 10;
          kids.push(fld('Chamber-centre depths for the depth-dose scan (cm)', strInput('dos-scan', V.scanText, v => { V.scanText = v; }), 'dos-scan', 'SSD 100 cm, 10 cm × 10 cm. The effective point is 0.6 r_cav shallower than the centre.'));
          if (foilOk) kids.push(BL.ui.seg({ id: 'dos-foil', label: 'Lead foil (1 mm)', items: [[0, 'None'], [50, 'At 50 cm'], [30, 'At 30 cm']], value: su.foil, onChange: v => { su.foil = +v; V.render(); } }));
          kids.push(BL.ui.button({ id: 'dos-scanrun', label: 'Scan (2 readings per depth)', size: 'small', onClick: () => { for (const z of parseList(V.scanText)) D.take(S, 'dd', { depth: z, foil: foilOk ? su.foil : 0 }, 2); tellAll('Depth scan finished: ' + parseList(V.scanText).length + ' depths, ' + S.readings.length + ' readings in the log.'); } }));
        }
        if (el) {
          kids.push(fld('Depths for the ionisation curve (cm), plane-parallel chamber', strInput('dos-ionlist', V.ionText, v => { V.ionText = v; }), 'dos-ionlist', 'SSD 100 cm, 10 cm × 10 cm'));
          kids.push(BL.ui.button({ id: 'dos-ionrun', label: 'Scan (2 readings per depth)', size: 'small', onClick: () => { for (const z of parseList(V.ionText)) D.take(S, 'ion', { depth: z }, 2); tellAll('Ionisation scan finished: ' + parseList(V.ionText).length + ' depths, ' + S.readings.length + ' readings in the log.'); } }));
          const xb = bmOf(S.xcBeamId), R50x = rnd(trueR50(xb), 2), cyl = CH.ne2571;
          kids.push(BL.ui.callout('note', h('div', { class: 'stack' }, h('p', { class: 'small', text: 'The department’s ' + xb.name + ' beam has R50 = ' + fmt.fix(R50x, 2) + ' cm (measured earlier). Put both chambers at its reference depth, in turn: the cylinder (typical cavity radius ' + fmt.fix(cyl.rcav, 2) + ' cm) at z_ref and at z_ref + 0.5 r_cav, the plane-parallel chamber at z_ref. Readings are shown corrected for temperature, pressure, polarity and recombination.' }),
            BL.ui.select({ id: 'dos-xcchamber', label: 'Chamber', items: [['cyl', cyl.name], ['pp', CH[su.chamber].name]], value: V.xcCh, onChange: v => { V.xcCh = v; } }),
            BL.ui.number({ id: 'dos-xcdepth', label: 'Depth of its centre or window', unit: 'cm', value: V.xcDepth, empty: true, min: 0, max: 20, step: 0.1, onChange: v => { V.xcDepth = v; } }),
            BL.ui.button({ id: 'dos-xc', label: 'Take 3 readings in the cross-calibration beam', size: 'small', onClick: () => { const d = V.xcDepth; if (!isFinite(d) || d === null) { BL.toast('Enter the depth first.'); return; } D.take(S, 'xc', { chamber: V.xcCh === 'cyl' ? 'ne2571' : su.chamber, depth: d }, 3); tellAll('Three readings taken in the cross-calibration beam' + lastWords() + '.'); } })), { title: 'Cross-calibration beam' }));
        }
        fill(G.readings, kids);
      }
      function parseList(t) { return D.parseNums(t); }

      // ---------------- panels: simulated bunker
      function meterPanel() {
        const S = V.S, su = S.setup, ch = CH[su.chamber], env = D.readEnv(S), last = S.readings[S.readings.length - 1], pct = Math.round(100 * S.cond);
        const settled = h('i'); settled.style.transform = 'scaleX(' + (pct / 100).toFixed(3) + ')';
        const lampChip = (k, v) => h('span', { class: 'dos-lampchip' }, h('b', { text: k }), v);
        const meter = h('div', { class: 'dos-meter', id: 'dos-meter', role: 'group', 'aria-label': 'Electrometer' },
          h('div', { class: 'dos-meter-top' }, h('span', { text: 'Electrometer' }), h('span', { text: ch.kind === 'pp' ? 'plane-parallel' : 'cylindrical' })),
          h('div', { class: 'dos-lcd' }, h('span', { class: 'dos-lcd-num', id: 'dos-lcd', text: last ? (last.val >= 0 ? '+' : '−') + fmt.fix(Math.abs(last.val), 3) : '––.–––' }), h('span', { class: 'dos-lcd-unit', text: 'nC' })),
          h('div', { class: 'dos-lamps' }, lampChip('Bias', (su.pol === '+' ? '+' : '−') + su.V + ' V'), lampChip('Beam', su.mu + ' MU'), lampChip('Last', last ? FLAB[last.kind] : 'none')),
          h('div', { class: 'dos-settle' }, h('span', { text: 'Chamber settled' }), h('div', { class: 'bar' }, settled), h('b', { id: 'dos-settled', text: pct + '%' })));
        const gauges = h('div', { class: 'dos-gauges' }, h('div', { class: 'dos-gauge' }, h('span', { text: 'Thermometer ' + (S.thermoIn === 'water' ? '(in the water)' : '(on the console)') }), h('b', { text: fmt.fix(env.T, 1) + ' °C' })), h('div', { class: 'dos-gauge' }, h('span', { text: 'Barometer' }), h('b', { text: env.P + ' ' + env.unit })));
        const cert = h('dl', { class: 'kv', id: 'dos-cert' }, [['Chamber', ch.name + '. ' + ch.note], [S.radiation === 'electron' && ch.kind === 'pp' ? [sym('N', 'D,w'), ', cobalt-60'] : [sym('N', 'D,w'), ', cobalt-60 certificate'], S.radiation === 'electron' && ch.kind === 'pp' ? 'none: cross-calibrate it against the cylindrical chamber' : fmt.fix(S.chp[ch.id].nd, 4) + ' Gy/nC, at ' + S.cert.V + ' V, polarity ' + S.cert.pol + ', ' + S.T0 + ' °C, ' + S.P0 + ' kPa'],
          ['Cylindrical chamber for the cross-calibration', S.radiation === 'electron' ? CH.ne2571.name + ': ' + fmt.fix(S.chp.ne2571.nd, 4) + ' Gy/nC' : null], [['Electrometer calibration factor ', sym('k', 'elec')], fmt.fix(S.cert.kelec, 3)]].filter(r => r[1]).map(r => [h('dt', null, r[0]), h('dd', { text: r[1] })]));
        return BL.ui.panel('Electrometer, room and certificate', h('div', { class: 'stack' }, meter, gauges, cert), { id: 'dos-instr' });
      }
      function beamPanel() {
        const S = V.S, c = D.card(S), su = S.setup, el = S.radiation === 'electron';
        return BL.ui.panel('Beam data card (from commissioning)', [h('div', { class: 'row' },
          BL.ui.tile({ id: 'dos-beamcard-dmax', label: 'Depth of maximum', value: c.dmax, unit: 'cm', format: x => fmt.fix(x, 2) }), BL.ui.tile({ id: 'dos-beamcard-rel', label: (el ? 'Relative dose' : su.geom === 'SAD' ? 'TMR-type value' : 'PDD') + ' at ' + fmt.fix(su.depth, 2) + ' cm', value: c.rel, unit: '%', format: x => fmt.fix(x, 1) })),
          h('p', { class: 'small muted', text: 'For the set-up in the panel, field ' + fmt.fix(su.fs, 1) + ' cm, ' + (el ? 'SSD ' + su.dist : su.geom + ' ' + su.dist) + ' cm. The card gives the dose at the depth relative to the dose at the point of maximum, to 0.1%. Use it to refer the dose to the depth of maximum. It reads the depth you dialled, not the depth in the water.' })], { id: 'dos-beamcard' });
      }
      function worksheetRows(sh, titles, kids, opts) {
        let part = 0, sec = null;
        const S = V.S, audit = V.cfg.mode === 'audit';
        for (const l of sh.lines) {
          if (l.part !== part) { part = l.part; sec = h('section', { class: 'dos-part', id: 'dos-part-' + part, 'aria-label': 'Part ' + part }, h('header', { class: 'dos-part-h' }, h('span', { class: 'dos-partno', text: String(part) }), h('h4', { html: titles[part] }))); kids.push(sec); }
          const chk = V.checks[l.id], inp = h('input', { class: 'input num', type: 'text', inputmode: 'decimal', id: 'dos-ws-' + l.id, autocomplete: 'off' });
          inp.value = S.entries[l.id] === undefined ? '' : S.entries[l.id];
          const sync = () => { S.entries[l.id] = inp.value; };
          inp.addEventListener('change', sync); inp.addEventListener('input', sync);
          const badge = audit || !chk ? null : chk.ok === true ? BL.ui.badge('agrees', 'good') : chk.ok === false ? BL.ui.badge('check again', 'bad') : BL.ui.badge('not yet', 'warn');
          sec.appendChild(h('div', { class: 'dos-row' }, h('div', null, h('label', { 'for': 'dos-ws-' + l.id, html: l.label }), l.unit ? h('span', { class: 'dos-unit', text: l.unit }) : null), inp, badge ? h('span', { class: 'dos-mark' }, badge) : null));
          if (!audit && chk && chk.ok !== true && chk.msg) { sec.appendChild(h('p', { class: 'dos-msg', id: 'dos-msg-' + l.id, text: chk.msg })); inp.setAttribute('aria-describedby', 'dos-msg-' + l.id); if (chk.ok === false) inp.setAttribute('aria-invalid', 'true'); }
          if (V.shown && !audit) sec.appendChild(BL.ui.disclosure('Working for this line', h('p', { class: 'small', id: 'dos-work-' + l.id, html: l.work }), { open: true, id: 'dos-wd-' + l.id }));
        }
      }
      function sheetPanel() {
        const S = V.S, c = V.cfg, sh = D.sheet(S), titles = PART_TITLES[S.protocol][S.radiation], audit = c.mode === 'audit', kids = [];
        kids.push(h('p', { class: 'small muted', text: 'Work each line out from your own readings and type it in. Each line is checked against the value that follows from the readings you took, so one slip does not carry into the next line.' }));
        worksheetRows(sh, titles, kids);
        const row = [];
        if (!audit) {
          row.push(BL.ui.button({ id: 'dos-check', label: 'Check all lines', kind: 'primary', icon: 'check', onClick: () => { for (const l of sh.lines) { const raw = S.entries[l.id]; if (raw === undefined || String(raw).trim() === '') continue; V.checks[l.id] = D.checkLine(l, raw); } revealKq(sh); W3.step('dos-output', 1); V.render(); say(checkWords(sh)); } }));
          row.push(BL.ui.button({ id: 'dos-show', label: V.shown ? 'Hide the working' : 'Show the working', icon: 'book', onClick: () => { V.shown = !V.shown; V.render(); } }));
        }
        row.push(BL.ui.button({ id: 'dos-submit', label: audit ? 'Submit the result for audit' : 'Compare with the machine', kind: audit ? 'primary' : null, onClick: () => {
          const fl = sh.lines.find(l => l.final), raw = fl ? S.entries[fl.id] : undefined, v = D.parse(raw);
          if (!isFinite(v)) { BL.toast('Enter the output at the depth of maximum (last line) first.'); return; }
          V.result = D.score(S, v); V.result.entered = v; V.result.lines = sh.lines.map(l => ({ l: l, entry: S.entries[l.id], res: S.entries[l.id] === undefined || String(S.entries[l.id]).trim() === '' ? null : D.checkLine(l, S.entries[l.id]) })); revealKq(sh); dosMission(V.result); V.render();
          say((audit ? 'Result submitted for audit: ' : 'Compared with the machine: ') + 'your output ' + fmt.fix(V.result.entered, 4) + ' cGy per MU, ' + (V.result.dev >= 0 ? 'plus ' : 'minus ') + fmt.fix(Math.abs(V.result.dev), 2) + ' per cent from the true output, ' + V.result.grade.toLowerCase());
        } }));
        kids.push(h('div', { class: 'row' }, row));
        return BL.ui.panel((S.protocol === 'tg51' ? 'AAPM TG-51 worksheet' : 'IAEA TRS-398 worksheet') + ', ' + (S.radiation === 'electron' ? 'electron beam' : 'photon beam'), kids, { id: 'dos-sheet' });
      }
      function resultPanel() {
        const r = V.result, audit = V.cfg.mode === 'audit', a = Math.abs(r.dev), st = a <= 1 ? 'good' : a <= 2 ? 'warn' : 'bad';
        const kids = [h('div', { class: 'row' }, BL.ui.badge(r.grade, st, { id: 'dos-grade' })),
          h('p', { class: 'small muted', text: audit ? 'An external audit typically compares a reported output with its own measurement: within 1% is a pass, within 2% is acceptable with a comment, outside 2% is a finding. Here the comparison is with the hidden true output of the simulated machine; the true output is the dose to water per MU at the depth of maximum, 10 cm × 10 cm at the reference distance.' : 'The true output is the hidden dose to water per MU at the depth of maximum for this session.' })];
        if (audit) kids.push(BL.ui.table({ id: 'dos-audit-table', columns: [{ key: 'l', label: 'Line' }, { key: 'e', label: 'You entered', num: true }, { key: 'x', label: 'From your readings', num: true }, { key: 'm', label: 'Check' }],
          rows: r.lines.map(x => ({ l: h('span', { html: x.l.label }), e: x.entry === undefined || x.entry === '' ? '–' : String(x.entry), x: isFinite(x.l.exp) ? fmt.sig(x.l.exp, 5) : '–', m: x.res ? (x.res.ok === true ? 'agrees' : x.res.ok === false ? x.res.msg : '') : '' })) }));
        if (V.cfg.mode === 'fault') kids.push(h('p', { class: 'small', text: 'A result that is off by more than 2% in a session like this one usually has a cause in the set-up. Use the diagnostic tools below.' }));
        return BL.ui.panel(audit ? 'Audit result' : 'Comparison with the machine', kids, { id: 'dos-result', span: 'all' });
      }
      function faultPanel() {
        const S = V.S, tools = [['depth', 'Check the depth with the front pointer'], ['field', 'Check the field with the graticule'], ['temp', 'Check where the thermometer is'], ['unit', 'Compare the barometer with a reference'], ['pol', 'Test the polarity reversal with a meter']];
        const kids = [h('p', { class: 'small muted', text: 'One thing in this bunker is wrong. A physicist would check each of these before trusting a calibration. A tool reports what it finds and repairs it, and then the readings taken before the repair are no good: clear them and measure again.' }),
          h('div', { class: 'row' }, tools.map(t => BL.ui.button({ id: 'dos-diag-' + t[0], label: t[1], size: 'small', onClick: () => { const found = t[1] + ': ' + D.diagnose(S, t[0]); V.diag.push(found); V.render(); say(found); } })))];
        if (V.diag.length) kids.push(h('ul', { class: 'prose small', id: 'dos-diaglog' }, V.diag.map(x => h('li', { text: x }))));
        kids.push(h('div', { class: 'row dos-end' }, BL.ui.select({ id: 'dos-diagpick', label: 'What was wrong?', items: [['', 'Choose']].concat(D.FAULTS), value: V.pick || '', onChange: v => { V.pick = v; } }),
          BL.ui.button({ id: 'dos-diagsubmit', label: 'Submit the diagnosis', kind: 'primary', onClick: () => { if (!V.pick) { BL.toast('Choose one.'); return; } if (V.pick === S.fault) { const n = V.diag.length; W3.done('dos-fault', { stars: n <= 2 ? 3 : n <= 4 ? 2 : 1, value: n, unit: n === 1 ? 'tool used' : 'tools used', note: 'Found: ' + D.FAULTS.find(f => f[0] === S.fault)[1] }); }
            V.diagResult = V.pick === S.fault ? 'Correct. ' + D.FAULTS.find(f => f[0] === S.fault)[1] + '.' : 'Not that one. The fault is still in the set-up or has other signs.'; V.render(); say(V.diagResult); } })));
        if (V.diagResult) kids.push(h('div', { class: 'row' }, BL.ui.badge(V.diagResult, /^Correct/.test(V.diagResult) ? 'good' : 'bad', { id: 'dos-diagresult' })));
        return BL.ui.panel('Fault finding', kids, { id: 'dos-fault', span: 'all' });
      }
      function budgetPanel(b) {
        if (!b) return BL.ui.panel('Uncertainty budget (TRS-398 style)', h('p', { class: 'small muted', text: 'Take dose readings and the type A line fills in from your own spread. The type B lines are typical values chosen for teaching; TRS-398 gives its own table, which is not reproduced here.' }), { id: 'dos-budget' });
        return BL.ui.panel('Uncertainty budget (TRS-398 style)', [BL.ui.table({ id: 'dos-budget-table', dense: true, columns: [{ key: 'c', label: 'Component' }, { key: 't', label: 'Type' }, { key: 'u', label: 'Standard uncertainty (%)', num: true }],
          rows: b.rows.map(r => ({ c: h('span', { html: r[0] }), t: r[1] + (r[1] === 'B' ? ' (typical)' : ''), u: isFinite(r[2]) ? fmt.fix(r[2], 2) : '–' })) }),
        h('p', { class: 'small' }, 'Combined standard uncertainty ' + fmt.fix(b.combined, 2) + '%. Expanded uncertainty, k = 2: ', h('b', { id: 'dos-uexp', text: fmt.fix(b.expanded, 2) }), '%.')], { id: 'dos-budget' });
      }
      function logPanel() {
        const S = V.S, rs = S.readings.slice(-40);
        return BL.ui.panel('Reading log (last ' + rs.length + ')', BL.ui.table({ id: 'dos-log-table', dense: true, stack: false, empty: 'No readings yet.', columns: [{ key: 'i', label: '#', num: true }, { key: 'k', label: 'Kind' }, { key: 'c', label: 'Chamber' }, { key: 'd', label: 'Depth (cm)', num: true }, { key: 'b', label: 'Bias', num: true }, { key: 'mu', label: 'MU', num: true }, { key: 'v', label: 'Reading (nC)', num: true }],
          rows: rs.map((r, i) => ({ i: String(S.readings.length - rs.length + i + 1), k: (FLAB[r.kind] || r.kind) + (r.kind === 'dd' && r.foil ? ' (foil ' + r.foil + ')' : ''), c: CH[r.chamber] ? CH[r.chamber].id : '–', d: r.depth === undefined ? '–' : fmt.fix(r.depth, 2), b: r.V ? (r.pol === '+' ? '+' : '−') + r.V + ' V' : '–', mu: r.mu ? String(r.mu) : '–', v: fmt.fix(r.val, 3) })) }), { id: 'dos-log', span: 'all' });
      }

      // ---------------- own readings
      function ownChanged() {
        ownSave(); renderOwnOut(); updateTiles(); status(); stg.redraw();
      }
      // the entries, or the form itself, are other ones: everything that shows them is made again, and the focus stays on the control
      function ownRebuilt() { ownSave(); render(); }
      function onum(key, label, unit, o) {
        o = o || {};
        return BL.ui.number({ id: 'dos-own-' + key, label: label, unit: unit, value: isFinite(V.own[key]) ? V.own[key] : null, empty: true, min: o.min, max: o.max, step: o.step || 1, hint: o.hint, onChange: v => { V.own[key] = v === null ? NaN : v; ownChanged(); } });
      }
      function osel(key, label, items, o) { return BL.ui.select({ id: 'dos-own-' + key, label: label, items: items, value: V.own[key], hint: o && o.hint, onChange: v => { V.own[key] = typeof V.own[key] === 'number' ? +v : v; if (o && o.rebuild) ownRebuilt(); else ownChanged(); } }); }
      function oseg(key, label, items, o) { return BL.ui.seg({ id: 'dos-own-' + key, label: label, items: items, value: V.own[key], onChange: v => { V.own[key] = typeof V.own[key] === 'number' ? +v : v; if (o && o.rebuild) ownRebuilt(); else ownChanged(); } }); }
      function ownForm() {
        const I = V.own, tg = I.protocol === 'tg51', el = I.radiation === 'electron', other = !CH[I.chamber];
        const chIds = D.chambersFor(I.protocol, I.radiation, 'pp'), chItems = chIds.map(id => [id, CH[id].name]).concat([['other', 'Another chamber (I enter its details)']]);
        const g1 = [osel('chamber', el ? 'Chamber used for the dose measurement' : 'Chamber', chItems, { rebuild: true })];
        if (other) { g1.push(BL.ui.field('Chamber name', strInput('dos-own-chamberName', I.chamberName, v => { I.chamberName = v; ownChanged(); }), { id: 'dos-own-chamberName' })); g1.push(oseg('chamberKind', 'Chamber type', [['cyl', 'Cylindrical'], ['pp', 'Plane-parallel']], { rebuild: true })); }
        g1.push(onum('nd', h('span', null, 'Calibration coefficient ', sym('N', 'D,w')), '', { step: 0.001 }), osel('ndUnit', h('span', null, 'Unit of ', sym('N', 'D,w')), D.OWN_ND_UNITS.map(u => [u[0], u[0]])));
        if (el && !tg) g1.push(oseg('ndSource', h('span', null, 'How ', sym('N', 'D,w'), ' was obtained'), [['cobalt', 'Cobalt-60 certificate'], ['cross', 'Cross-calibrated in an electron beam']], { rebuild: true }));
        g1.push(onum('T0', 'Reference temperature of the certificate', '°C', { step: 1 }), onum('P0', 'Reference pressure of the certificate', 'kPa', { step: 0.01 }));
        const g2 = [];
        if (!el && !tg) { g2.push(oseg('qMode', 'Beam quality given as', [['direct', 'TPR20,10 value'], ['ratio', 'Two readings']], { rebuild: true })); if (I.qMode === 'ratio') g2.push(onum('m20', 'Reading at 20 cm depth', 'nC', { step: 0.001 }), onum('m10', 'Reading at 10 cm depth', 'nC', { step: 0.001 })); else g2.push(onum('tpr', 'TPR20,10', '', { step: 0.001 })); }
        if (!el && tg) { g2.push(onum('mv', 'Nominal energy', 'MV', { min: 1, step: 1 }), onum('dd10', I.mv >= 10 && I.foil ? '%dd(10)Pb with the lead foil' : '%dd(10), 10 cm × 10 cm, SSD 100 cm', '%', { step: 0.1 })); if (I.mv >= 10) g2.push(oseg('foil', 'Lead foil (1 mm)', [[0, 'None'], [50, 'At 50 cm'], [30, 'At 30 cm']], { rebuild: true })); }
        if (el) { g2.push(onum('i50', 'I50 from your ionisation curve', 'cm', { step: 0.01 })); if (I.ndSource === 'cross' && !tg) g2.push(onum('r50x', 'R50 of the cross-calibration beam', 'cm', { step: 0.01 })); if (!CH[I.chamber] || !fin(CH[I.chamber].kecal)) g2.push(onum('kecal', h('span', null, sym('k', 'ecal'), ' of your chamber'), '', { step: 0.001 })); if (!(CH[I.chamber] ? CH[I.chamber].kind === 'pp' : I.chamberKind === 'pp')) g2.push(onum('pgr', h('span', null, 'Gradient correction ', sym('P', 'gr'), ' (cylindrical chamber)'), '', { step: 0.001, hint: 'For a chamber centre at z_ref (TG-51, 1999). Leave it at 1 if the centre was 0.5 r_cav deeper, as TRS-398 asks.' })); }
        if (!el && (other || (!tg && I.chamber !== 'ne2571'))) g2.push(onum('kqOther', h('span', null, sym('k', 'Q'), ' of your chamber at this quality'), '', { step: 0.001, hint: 'Take it from the protocol table for your chamber.' }));
        g2.push(onum('depth', 'Depth you measured at', 'cm', { min: 0, step: 0.1 }), onum('fs', 'Field side', 'cm', { min: 1, step: 1 }), oseg('geom', 'Set-up', [['SSD', 'SSD'], ['SAD', 'SAD']]), onum('dist', 'SSD or SAD', 'cm', { step: 1 }),
          onum('pddz', (I.geom === 'SAD' && !el ? 'TMR-type value' : el ? 'Relative dose' : 'PDD') + ' at that depth, from your beam data', '%', { step: 0.1, hint: 'Percentage of the dose at the depth of maximum, same field and distance.' }));
        const g3 = [onum('T', 'Water temperature', '°C', { step: 0.1 }), onum('P', 'Air pressure', '', { step: 0.01 }), osel('Pu', 'Pressure unit', D.OWN_P_UNITS.map(u => [u, u]))];
        const g4 = [BL.ui.field('Readings at the routine voltage and polarity (nC, separated by commas)', strInput('dos-own-readings', I.readings, v => { I.readings = v; ownChanged(); }), { id: 'dos-own-readings', hint: 'Type each reading as the electrometer shows it, with its sign.' }),
          onum('mu', 'Monitor units per reading', 'MU', { min: 1, step: 10 }), onum('V1', 'Routine collecting voltage V1', 'V', { step: 50 }), oseg('calPol', 'Polarity of the certificate', [['+', '+'], ['-', '−']]),
          onum('Mopp', 'Reading at the opposite polarity (signed)', 'nC', { step: 0.001 }), onum('V2', 'Lower voltage V2', 'V', { step: 50 }), onum('M2', 'Reading at V2 (same polarity)', 'nC', { step: 0.001 }),
          osel('beamType', 'Beam type for the recombination correction', [['pulsed', 'Pulsed'], ['scanned', 'Pulsed and scanned'], ['continuous', 'Continuous (cobalt-60)']]), onum('kelec', 'Electrometer factor', '', { step: 0.001 }), onum('leak', 'Leakage collected during one reading', 'nC', { step: 0.001, hint: '0 if you removed it already or it is negligible.' })];
        return h('div', { class: 'dos-form', id: 'dos-ownform' }, BL.ui.group('1. Chamber and calibration', g1), BL.ui.group('2. Beam quality and set-up', g2), BL.ui.group('3. Room', g3), BL.ui.group('4. Readings', g4));
      }
      let ownOut = null, predShown = null;
      function renderOwnOut() {
        if (!ownOut) return;
        BL.clear(ownOut);
        const R = D.ownSheet(V.own), I = V.own, titles = OWN_TITLES[I.protocol];
        V.ownRes = R;
        const kids = [];
        for (const c of R.checks) kids.push(BL.ui.callout(c.level === 'bad' ? 'bad' : c.level === 'warn' ? 'warn' : 'note', c.text, { id: null }));
        if (R.checks.length) { const box = h('div', { class: 'stack', id: 'dos-ownchecks' }, kids.splice(0)); ownOut.appendChild(box); }
        const sheet = h('div', { class: 'dos-ownsheet' });
        ownOut.appendChild(h('p', { class: 'small muted', text: 'Open a line to see its working.' })); ownOut.appendChild(sheet);
        let part = 0, sec = null;
        for (const l of R.lines) {
          if (l.part !== part) { part = l.part; sec = h('section', { class: 'dos-part' + (part === 3 ? ' is-long' : ''), id: 'dos-ownpart-' + part }, h('header', { class: 'dos-part-h' }, h('span', { class: 'dos-partno', text: String(part) }), h('h4', { html: titles[part] }))); sheet.appendChild(sec); }
          const ok = isFinite(l.val), txt = ok ? (Math.abs(l.val) >= 1000 || (Math.abs(l.val) < 0.001 && l.val !== 0) ? fmt.sig(l.val, 5) : (l.unit === '%' || l.unit === '°C' || l.unit === 'cm' ? fmt.fix(l.val, l.unit === 'cm' ? 2 : 1) : fmt.fix(l.val, l.unit === '' || l.unit === 'Gy/nC' ? 4 : 4))) : '–';
          sec.appendChild(BL.ui.disclosure(h('span', { class: 'dos-ownrow' }, h('span', { html: l.label }), h('span', { class: 'n', id: 'dos-ownval-' + l.id, text: txt }), h('span', { class: 'u', text: l.unit })), h('p', { class: 'small', id: 'dos-ownwork-' + l.id, html: l.work }), { id: 'dos-ownwd-' + l.id, open: !!(V.ownOpen && V.ownOpen[l.id]), onToggle: o => { (V.ownOpen = V.ownOpen || {})[l.id] = o; } }));
        }
        ownOut.appendChild(h('p', { class: 'ui-hint', html: 'Assumptions: your routine polarity is the polarity of the certificate; the leakage is subtracted from each reading; the relative dose is that of the same field and distance, referred to the depth of maximum; protocol data are those listed under the equations below (TRS-398 2000 edition, TG-51 with its 2014 addendum; electron k<sub>Q</sub> data from TG-51 for both protocols).' }));
      }
      function ownPanels() {
        const keep = BL.ui.toggle({ id: 'dos-ownkeep', label: 'Keep these entries on this device', value: V.ownKeep, check: true, hint: 'Off: they are forgotten when you close or reload the program.', onChange: v => { V.ownKeep = v; if (v) ownSave(); else if (BL.importer && BL.importer.forget) BL.importer.forget(OWN_KEY); } });
        const clear = BL.ui.button({ id: 'dos-ownclear', label: 'Clear my data', kind: 'quiet', icon: 'close', onClick: () => { ownForget(); ownReset(); BL.toast('Your data was cleared.'); render(); } });
        const sample = BL.ui.button({ id: 'dos-ownsample', label: 'Load an example', icon: 'flask', onClick: () => { V.own = D.ownSample(V.cfg.protocol, V.cfg.radiation); ownRebuilt(); say('The example is loaded.'); } });
        ownOut = h('div', { class: 'stack', id: 'dos-ownout' });
        const form = BL.ui.panel('Your readings', [h('p', { class: 'small muted', text: 'Type the numbers from your own calibration. The page runs the same functions as the simulated session and shows the working for every factor. Nothing leaves your browser.' }), ownForm(), h('div', { class: 'row' }, sample, clear, keep), BL.importer && BL.importer.privacyNote ? BL.importer.privacyNote() : null], { id: 'dos-own', span: 'all' });
        const sheet = BL.ui.panel('Worksheet from your readings', ownOut, { id: 'dos-ownsheet', span: 'all' });
        renderOwnOut();
        return [form, sheet];
      }

      // ---------------- tiles, panels, render
      // what an action did: one sentence on the status line, and the same sentence said once
      const say = t => { try { if (BL.ui && BL.ui.announce) BL.ui.announce(t); } catch (e) { /* the page shows it */ } };
      const nc = v => (v >= 0 ? '+' : '−') + fmt.fix(Math.abs(v), 3) + ' nC';
      const lastWords = () => { const r = V.S.readings; return r.length ? ': last ' + nc(r[r.length - 1].val) + ', ' + r.length + (r.length === 1 ? ' reading' : ' readings') + ' in the log' : ''; };
      function tellAll(t) { V.said = t; render(); say(t); }
      function checkWords(sh) {
        let good = 0, off = 0, none = 0; for (const l of sh.lines) { const k = V.checks[l.id]; if (!k) none++; else if (k.ok === true) good++; else off++; }
        return 'Lines checked: ' + good + ' agree, ' + off + ' to look at again, ' + none + ' empty.';
      }
      const resultWords = () => { const r = V.result; return 'Your output ' + f4(r.entered) + ' cGy/MU is ' + (r.dev >= 0 ? '+' : '−') + fmt.fix(Math.abs(r.dev), 2) + '% from the true output, ' + f4(r.truth) + ' cGy/MU: ' + r.grade.toLowerCase() + '.'; };
      const gradeOf = r => { const a = Math.abs(r.dev); return a <= 1 ? 'good' : a <= 2 ? 'warn' : 'bad'; };
      function status() {
        if (V.cfg.data === 'own') { const R = V.ownRes || D.ownSheet(V.own); wb.status(R.ok ? 'The worksheet is worked out from your readings.' : 'The worksheet waits for your readings.'); wb.words(null); return; }
        const r = V.result, n = V.S.readings.length;
        wb.status(V.said || (n ? n + (n === 1 ? ' reading' : ' readings') + ' in the log.' : 'No readings yet.'), r ? { chip: { text: r.grade, kind: gradeOf(r) } } : null);
        wb.words(r ? resultWords() : null);
      }
      function updateTiles() {
        const isOwn = V.cfg.data === 'own', T = isOwn ? OWN : SIM;
        if (shownTiles !== T) { shownTiles = T; wb.strip.set(Object.keys(T).map(k => T[k]), { lead: 0 }); }
        if (isOwn) {
          const R = V.ownRes || D.ownSheet(V.own), N = R.N, dev = isFinite(N.out) ? (N.out - 1) * 100 : NaN;
          OWN.mcorr.update({ value: N.Mcorr }); OWN.kq.update({ value: N.kq }); OWN.dz.update({ value: N.Dz });
          OWN.out.update({ value: N.out, sub: isFinite(dev) ? (dev >= 0 ? '+' : '−') + fmt.fix(Math.abs(dev), 2) + '% from 1.000 cGy/MU (usual level 1.5%)' : 'Fill in the readings.', state: isFinite(dev) ? (Math.abs(dev) <= 1.5 ? 'good' : Math.abs(dev) <= 3 ? 'warn' : 'bad') : '' });
          return;
        }
        const S = V.S, r = V.result;
        SIM.n.update({ value: S.readings.length }); SIM.cond.update({ value: 100 * S.cond });
        SIM.entered.update({ value: r ? r.entered : null, sub: r ? '' : 'From the last line of the worksheet.' }); SIM.true.update({ value: r ? r.truth : null, sub: r ? '' : 'Hidden until you compare.' });
        SIM.dev.update(r ? { value: r.dev, state: gradeOf(r), sub: r.grade } : { value: null, state: '', sub: 'Shown when your worksheet is compared with the machine.' });
      }
      function aboutBody() {
        const S = V.S, q = D.kqTG('ptw30013', 70.24).v;
        if (V.aboutFor === V.cfg.protocol && wb.about.firstChild) return;
        V.aboutFor = V.cfg.protocol; BL.clear(wb.about);
        wb.about.appendChild(h('div', { id: 'dos-ref' }, h('h4', { text: (V.cfg.protocol === 'tg51' ? 'TG-51 and its 2014 addendum' : 'TRS-398, 2000 edition') + ': the equations and data used here' }), h('ul', { class: 'prose small' }, EQ[V.cfg.protocol].map(x => h('li', { html: x }))),
          h('p', { class: 'small dim', text: V.cfg.protocol === 'tg51' ? 'Sources: Almond et al., Med Phys 26 (1999) 1847; McEwen et al., Med Phys 41 (2014) 041501, as listed in the project’s reference checks. The values were read from the documents, not from memory.' : 'Source: IAEA Technical Reports Series No. 398 (2000), as listed in the project’s reference checks. The data are those of TRS-398 (2000); the revised chamber table (Rev. 1, 2024) was not checked and may differ. The TRS-398 electron tables were not read: the electron worksheet uses the TG-51 k′R50 and k_ecal data in the same structure.' })));
        wb.about.appendChild(h('p', { class: 'small', text: 'Chamber radii and calibration coefficients are typical, not from any certificate. Electron readings in the cross-calibration are shown already corrected for temperature, pressure, polarity and recombination.' })); wb.about.appendChild(BL.ui.notice({ id: 'dos-about-notice' }));
        wb.about.appendChild(h('div', { id: 'dos-mr' }, h('h4', { text: 'MR-linac reference dosimetry (1.5 T, 7 MV)' }),
          h('p', { class: 'small', text: 'In a magnetic field the response of an ionisation chamber changes with the orientation of the chamber axis relative to the field, because the field bends the secondary electrons. The usual formalism is kept and a factor k_B,Q is multiplied in: D = M N_D,w k_Q k_B,Q. There is no single averaged k_B,Q: the published values depend on the chamber type and orientation.' }),
          BL.ui.table({ id: 'dos-mr-table', dense: true, columns: [{ key: 'c', label: 'Chamber' }, { key: 'a', label: 'Axis perpendicular to B' }, { key: 'b', label: 'Axis parallel to B' }], rows: [{ c: 'PTW 30013 Farmer-type', a: '0.954 to 0.970', b: '0.985 to 0.998' }, { c: 'IBA FC65-G Farmer-type', a: '0.951 to 0.957', b: '0.992 to 1.003' }] }),
          h('p', { class: 'small', html: 'Ranges of the values collected by de Pooter et al. (2021, Table 6), 1.5 T, 7 MV. Recommended practice in the same review and in Roberts et al. (2021): water phantom, Farmer-type chamber with its axis parallel to the field and perpendicular to the beam, 10 g/cm² depth, gantry 90°, beam quality by TPR<sub>20,10</sub> (0.705 ± 0.001 measured by Powers et al., 2022; the %dd(10)<sub>x</sub> is changed by the field and is not used as the index). A worked clinical example (Snyder et al., 2020): PTW 30013 parallel to the field, k_B = 0.994 and k_Q = 0.986, so the product is ' + fmt.fix(0.994 * 0.986, 3) + '. The TG-51 addendum fit for that chamber at the published %dd(10)<sub>x</sub> of 70.24% gives k_Q = ' + fmt.fix(q, 3) + ', the same as in that report. This page does not simulate readings in a magnetic field; the values are for orientation only.' })));
      }
      // the toolbar, made once: the readings, the way to the worksheet (or to the form), and a new session in More
      const takeBtn = BL.ui.button({ id: 'dos-take', label: 'Take 3 readings at this set-up', icon: 'play', kind: 'primary', onClick: () => { D.take(V.S, 'dose', {}, 3); tellAll('Three readings taken at this set-up' + lastWords() + ', chamber ' + fmt.fix(100 * V.S.cond, 0) + '% settled.'); } });
      const goBtn = BL.ui.button({ id: 'dos-goto', label: 'Worksheet', icon: 'clipboard', kind: 'quiet', size: 'small', onClick: () => {
        const p = BL.$(V.cfg.data === 'own' ? 'dos-own' : 'dos-sheet'), t = p && p.querySelector('.ui-panel-title'); if (!t) return;
        t.setAttribute('tabindex', '-1'); try { t.focus({ preventScroll: true }); p.scrollIntoView({ block: 'start' }); } catch (e) { /* the panel is on the page anyway */ } } });
      const newBtn = BL.ui.button({ id: 'dos-new', label: 'New session', icon: 'reset', kind: 'quiet', size: 'small', onClick: () => {
        if (V.cfg.data === 'own') { ownReset(); ownRebuilt(); say('The entries are reset.'); } else { setCfg({}, true); say('New session ' + V.S.seed + ': no readings yet.' + (V.said ? ' ' + V.said : '')); } } });
      wb.own(takeBtn); wb.own(goBtn); wb.own(newBtn);
      if (BL.calmL2 && BL.calmL2.tidy) BL.calmL2.tidy(wb, 'dos', { ids: ['dos-new'] });
      let drawn = false;
      function toolbar() {
        const isOwn = V.cfg.data === 'own', had = !!takeBtn.parentNode;
        if (isOwn) { if (takeBtn.parentNode) takeBtn.parentNode.removeChild(takeBtn); } else if (takeBtn.parentNode !== wb.toolbar) wb.toolbar.insertBefore(takeBtn, goBtn.parentNode === wb.toolbar ? goBtn : wb.toolbar.firstChild);
        goBtn.setLabel(isOwn ? 'Your readings' : 'Worksheet'); newBtn.setLabel(isOwn ? 'Reset the entries' : 'New session');
        // the line under the list of set-ups says what a set-up does here: one with own readings leaves every entry in place
        { const foot = wb.root.querySelector('.setup-foot > span'); if (foot) foot.textContent = isOwn ? 'Your entries stay when a set-up opens. Reset the entries stands under Session.' : 'A set-up starts a new session. The last one can be brought back under Session.'; }
        if (drawn && had === isOwn) wb.primary(isOwn ? null : takeBtn);      // the bar of a phone shows or hides its Run key when it is told of the change
      }
      // what to do first, in this set-up; no button is named, because its words are not on the screen at every size
      function hint() {
        const c = V.cfg, el = c.radiation === 'electron';
        const t = c.data === 'own' ? 'type the numbers of your own calibration into the form under the picture, or load the example there.'
          : c.mode === 'audit' ? 'set the reference conditions of the protocol, take your readings and fill in every line. Nothing is checked until you submit.'
          : c.mode === 'fault' ? 'take readings and work the sheet. When the result is off, use the diagnostic tools to find the mistake.'
          : el ? 'scan the ionisation curve for the reference depth, cross-calibrate the chamber, then take readings and work down the worksheet.'
          : null;
        const q = wb.hint(t ? 'Try this: ' + t : ['Try this: guess ', sym('k', 'Q'), ', set the reference conditions of the protocol, take readings, then work down the numbered worksheet.']); if (q) q.id = 'dos-try';
      }
      function renderRail() {
        const own = V.cfg.data === 'own', want = own ? [G.session] : [G.session, G.setup, G.elec, G.readings], at = wb.rail.scrollTop;
        railSession(); if (!own) { railSetup(); railElectrometer(); railReadings(); }
        for (const g of [G.session, G.setup, G.elec, G.readings]) { if (want.indexOf(g) < 0) { if (g.parentNode) g.parentNode.removeChild(g); } else if (g.parentNode !== wb.rail) wb.rail.appendChild(g); }
        tellGroups(); if (at) wb.rail.scrollTop = at;
      }
      // a number of the set-up changed: the picture, the instruments and the beam data follow at once, and the last verification no longer holds
      function changed(words) { V.said = words; V.verify = null; render(); }
      function soft(words) {
        V.said = words; tellGroups(); stg.redraw(); updateTiles(); status();
        if (V.verify) { V.verify = null; const v = BL.$('dos-verify-list'); if (v) v.parentNode.removeChild(v); }
        for (const [id, make] of [['dos-instr', meterPanel], ['dos-beamcard', beamPanel]]) { const old = BL.$(id); if (old && old.parentNode) old.parentNode.replaceChild(make(), old); }
      }
      function renderPanels() {
        BL.clear(wb.panels);
        { const pe = predPanel(); if (pe !== predShown) { predShown = pe; wb.predictSlot(pe); } }
        if (V.cfg.data === 'own') { for (const p of ownPanels()) wb.panels.appendChild(p); const R = V.ownRes; wb.panels.appendChild(budgetPanel(R && R.ok && R.N.nread ? D.budgetFromA(R.N.nread, R.N.nread > 1 ? R.N.sd / Math.sqrt(R.N.nread) / Math.abs(R.N.M1) * 100 : NaN) : null)); return; }
        // the instruments and the beam data stand beside the worksheet that is filled in from them
        wb.panels.appendChild(h('div', { class: 'dos-side' }, meterPanel(), beamPanel()));
        wb.panels.appendChild(sheetPanel());
        if (V.result) wb.panels.appendChild(resultPanel());
        if (V.cfg.mode === 'fault') wb.panels.appendChild(faultPanel());
        wb.panels.appendChild(budgetPanel(D.budget(V.S)));
        wb.panels.appendChild(logPanel());
      }
      function render() {
        const ae = typeof document !== 'undefined' ? document.activeElement : null, fid = ae && ae.id, topOf = el => (el && el.getBoundingClientRect ? el.getBoundingClientRect().top : NaN), y0 = fid ? topOf(ae) : NaN;
        ownOut = null;
        renderRail(); toolbar(); renderPanels(); updateTiles(); status(); hint(); aboutBody();
        stg.redraw();
        // the control in use is made again: the focus goes back to it, and it stays at its place in the window
        if (fid) { const el = BL.$(fid); if (el && el.focus && el !== document.activeElement) { try { el.focus({ preventScroll: true }); const d = topOf(el) - y0; if (isFinite(d) && Math.abs(d) > 1 && !wb.railEl.contains(el)) window.scrollBy(0, d); } catch (e) { /* none */ } } }
      }
      V.render = render;
      render(); drawn = true;
      if (!again && V.said && BL.ui.announceResults) BL.ui.announceResults(V.said);
      cleanup = () => {
        stg.destroy(); const el = V.pred && V.pred.el; if (el && el.parentNode) el.parentNode.removeChild(el);
        KEPT[key] = Object.assign(plain(V), { prev: V.prev }); V.setCfg = V.render = null; D.live = KEPT[key];
      };
    },
    leave() { if (cleanup) { cleanup(); cleanup = null; } },
  };

  // the set-up as the page shows it: what was dialled (or entered), not what is in the water
  function setupOf(V) {
    if (V.cfg.data === 'own') { const I = V.own, el = I.radiation === 'electron'; return { geom: el ? 'SSD' : I.geom, dist: fin(I.dist) ? I.dist : 100, depth: fin(I.depth) ? I.depth : NaN, fs: fin(I.fs) ? I.fs : 10, chamber: (CH[I.chamber] || { kind: I.chamberKind }).kind, el: el, beam: I.beamName || '' }; }
    const su = V.S.setup, el = V.S.radiation === 'electron';
    return { geom: el ? 'SSD' : su.geom, dist: su.dist, depth: su.depth, fs: su.fs, chamber: CH[su.chamber].kind, el: el, beam: nameOf(V.S.beamId) };
  }
  function setupLabel(V) {
    const u = setupOf(V);
    return 'Water phantom set-up: ' + u.beam + ', ' + u.geom + ' ' + fmt.fix(u.dist, 0) + ' cm, field ' + fmt.fix(u.fs, 0) + ' by ' + fmt.fix(u.fs, 0) + ' cm, ' + (u.chamber === 'pp' ? 'plane-parallel' : 'cylindrical') + ' chamber at ' + (isFinite(u.depth) ? fmt.fix(u.depth, 1) + ' cm depth' : 'a depth not yet set') + '.';
  }
  D.drawSetup = (c, s, V) => drawSetup(c, s, V);
  // the set-up from the side, on one scale above and below the water: the edges of the light field are two straight lines from the
  // jaws to the floor of the tank at the true divergence. The head stands nearer than it is, is cut by the top edge and says so; the
  // distance to the source leaves the top edge with an open arrow. Lengths are in cm times k. Returns the words that found no room in
  // the picture: the page puts them in the line under it.
  function drawSetup(c, s, V) {
    const u = setupOf(V), W = s.w, H = s.h, ts = BL.ui.px(12) / 12, lh = 17 * ts, sad = u.geom === 'SAD' && !u.el, has = isFinite(u.depth), z = has ? Math.max(0, Math.min(40, u.depth)) : 0;
    const ink = BL.css('--screen-ink'), dim = BL.css('--screen-dim'), water = BL.css('--water'), light = BL.css('--lightfield'), line = BL.css('--screen-line'), metal = BL.css('--screen-3'), laser = BL.css('--laser');
    const deep = Math.max(30, Math.min(42, z + 2)), across = 40, mx = W < 480 ? 16 : 28, headH = Math.round((H < 300 ? 22 : 30) * ts), meterW = 176 * ts;
    const ySurf = Math.max(Math.round(H * 0.25), headH + Math.round(32 * ts)), yEnd = H - 12;
    const narrow = W < 480 * ts, scaleIn = w => Math.min((yEnd - ySurf) / deep, (w - 2 * mx) / across), withMeter = !narrow && V.cfg.data !== 'own' && W - meterW - 32 > 0 && scaleIn(W - meterW - 32) >= 0.92 * scaleIn(W);
    const room = withMeter ? W - meterW - 32 : W, k = scaleIn(room), group = across * k + (withMeter ? meterW + 32 : 0), xL = Math.round((W - group) / 2), xR = Math.round(xL + across * k), cx = (xL + xR) / 2, yBot = Math.round(ySurf + deep * k);
    const Y = d => ySurf + d * k, half = d => Math.max(0, u.fs / 2 * (sad ? u.dist - z + d : u.dist + d) / u.dist * k), wide = (t, o) => s.textWidth(t, o), under = [], taken = [];
    const seg = (pts, col, w, dash) => { c.strokeStyle = col; c.lineWidth = w; c.setLineDash(dash || []); c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); c.stroke(); c.setLineDash([]); };
    // Words are put down one after the other, each at the first of its places that is free: inside the picture, off the chamber, the
    // lines, the ruler and the words already there. What finds no place goes to the line under the picture: nothing is dropped.
    const keep = (x0, y0, x1, y1) => taken.push([Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)]);
    const put = (list, places, o) => {
      o = Object.assign({ color: ink }, o);
      for (const t of list) for (const p of places) {
        const w = wide(t, o), x0 = p.right ? p.x - w : p.x, x1 = x0 + w, y0 = p.y - 11 * ts, y1 = p.y + 3 * ts;
        if (x0 < Math.max(6, p.from || 0) || x1 > Math.min(W - 6, p.to || W) || y0 < 1 || y1 > H - 2 || taken.some(b => x0 < b[2] + 4 && x1 > b[0] - 4 && y0 < b[3] + 1 && y1 > b[1] - 1)) continue;
        s.text(t, p.right ? x1 : x0, p.y, Object.assign({}, o, { align: p.right ? 'right' : 'left' })); keep(x0, y0, x1, y1); return true;
      }
      return false;
    };
    // the free lines of the tank, from the floor upwards, at its left side and at its right side
    const inTank = () => { const a = []; for (let y = yBot - 9; y > ySurf + 14 * ts; y -= lh) a.push({ x: rx, y: y, to: xR - 8 }, { x: xL + 16, y: y, to: xR - 8 }, { x: xR - 12, y: y, right: true, from: xL + 16 }); return a; };
    // water
    c.save(); c.fillStyle = water; c.globalAlpha = 0.3; c.fillRect(xL, ySurf, xR - xL, yBot - ySurf); c.restore();
    // the light field, from the jaws to the floor; a wide field is cut by the walls
    const jaw = headH, ap = half((jaw - ySurf) / k), hB = half(deep);
    c.save(); c.beginPath(); c.rect(0, 0, W, ySurf); c.rect(xL, ySurf, xR - xL, yBot - ySurf); c.clip();
    c.fillStyle = light; c.globalAlpha = 0.13; c.beginPath(); c.moveTo(cx - ap, jaw); c.lineTo(cx - hB, yBot); c.lineTo(cx + hB, yBot); c.lineTo(cx + ap, jaw); c.closePath(); c.fill();
    c.globalAlpha = 0.75; seg([[cx - ap, jaw], [cx - hB, yBot]], light, 1.2); seg([[cx + ap, jaw], [cx + hB, yBot]], light, 1.2); c.globalAlpha = 0.6; seg([[cx, jaw + 2], [cx, yBot]], light, 1, [6, 4, 1, 4]); c.restore();
    // tank, open at the top, and the ruler on its left wall
    seg([[xL, ySurf - 12], [xL, yBot], [xR, yBot], [xR, ySurf - 12]], dim, 2); seg([[xL + 1, ySurf], [xR - 1, ySurf]], water, 2);
    for (let d = 1; d < deep; d++) seg([[xL + 2, Y(d)], [xL + 2 + (d % 10 ? d % 5 ? 4 : 7 : 10), Y(d)]], dim, 1);
    const ruled = W >= 480 && ts < 1.4 || W >= 720; let rx = xL + 16;
    if (ruled) { for (const d of [10, 20, 30, 40]) if (d < deep - 1) { const o = { size: 12, color: dim, mono: true }; s.text(d + ' cm', xL + 16, Y(d) + 4 * ts, o); keep(xL + 16, Y(d) - 7 * ts, xL + 16 + wide(d + ' cm', o), Y(d) + 7 * ts); } rx = xL + 28 + wide('10 cm', { mono: true }); }
    // the head: cut by the top edge, the jaws at its foot, the beam's name on it
    const name = u.beam || 'Beam', hw = Math.max(2 * ap + 36, wide(name, { weight: 600 }) + 24, 72), hx = cx - hw / 2;
    c.fillStyle = metal; c.fillRect(hx, 0, hw, jaw - 2); seg([[hx, 0], [hx, jaw - 2], [hx + hw, jaw - 2], [hx + hw, 0]], dim, 1.5);
    c.fillStyle = dim; c.fillRect(hx + 4, jaw - 6, Math.max(2, hw / 2 - 4 - ap), 6); c.fillRect(cx + ap, jaw - 6, Math.max(2, hw / 2 - 4 - ap), 6);
    s.text(name, cx, Math.max(12 * ts, jaw - 11), { size: 12, weight: 600, color: ink, align: 'center' }); keep(hx, 0, hx + hw, jaw);
    // source to surface, or source to isocentre: the source is far above the picture
    const dEnd = sad ? Y(z) : ySurf, dx = Math.max(8, cx - Math.max(hw / 2, half(sad ? z : 0)) - 12), dT = u.geom + ' ' + fmt.sig(u.dist, 4) + ' cm';
    seg([[dx, 1], [dx, dEnd]], ink, 1.2); seg([[dx - 4, 8], [dx, 1], [dx + 4, 8]], ink, 1.2); seg([[dx - 5, dEnd], [dx + 5, dEnd]], ink, 1.2);
    keep(dx - 5, 0, dx + 5, dEnd); keep(xL, ySurf - 12, xL + 12, yBot); keep(xL - 2, ySurf - 1, xR + 2, ySurf + 1); keep(xL - 2, yBot - 1, xR + 2, yBot + 1);
    const post = xR + 9;
    if (has) {
      const y = Y(z), pp = u.chamber === 'pp', r = Math.max(3.5, 0.45 * k), L = Math.max(9, 1.25 * k), tall = Math.max(6, 0.9 * k), arm = pp ? y + tall / 2 : y;
      // its holder runs in the water to the right wall and over it: nothing crosses the field above the water
      seg([[cx + (pp ? 1.9 * k : L), arm], [post, arm], [post, ySurf - 20]], dim, 3); c.fillStyle = metal; c.strokeStyle = dim; c.lineWidth = 1; c.fillRect(xR - 6, arm - 6, 18, 12); c.strokeRect(xR - 6, arm - 6, 18, 12);
      keep(cx - (pp ? 1.9 * k : L), y - (pp ? 1 : r), cx + (pp ? 1.9 * k : L), pp ? y + tall : y + r); keep(cx, arm - 2, xR, arm + 2); keep(xR - 6, ySurf - 20, xR + 12, arm + 6);
      if (sad) { seg([[dx, y], [cx - (pp ? 1.9 * k : L) - 4, y]], laser, 1); seg([[cx, y - 16], [cx, y + 16]], laser, 1); }
      c.fillStyle = ink; c.strokeStyle = metal; c.lineWidth = 1;
      if (pp) { c.fillRect(cx - 1.9 * k, y, 3.8 * k, tall); seg([[cx - 1.9 * k, y], [cx + 1.9 * k, y]], BL.css('--screen-accent'), 2); }
      else { c.beginPath(); c.arc(cx - L + r, y, r, Math.PI / 2, 1.5 * Math.PI); c.lineTo(cx + L, y - r); c.lineTo(cx + L, y + r); c.closePath(); c.fill(); seg([[cx - L + r, y], [cx + L * 0.7, y]], metal, 1); }
      // its depth, on a dimension line inside the tank
      const zx = Math.min(rx + 2, cx - 30), zT = fmt.fix(u.depth, 1) + ' cm'; if (y - ySurf > 3) { s.dim(zx, ySurf, zx, y, '', {}); keep(zx - 4, ySurf, zx + 4, y); }
      if (y - ySurf > 3) seg([[zx - 5, y], [cx - (pp ? 1.9 * k : L) - 3, y]], dim, 1, [2, 3]);
      keep(zx - 5, y - 1, cx, y + 1); if (sad) keep(cx, y - 16, cx, y + 16);
      const top = ySurf + 15 * ts, zo = { mono: true, weight: 600 }, zs = [Math.max(top, (ySurf + y) / 2 + 4 * ts), top, y - 6, y + 16 * ts, y + 16 * ts + lh].map(v => ({ x: zx + 9, y: v, to: xR - 8 }));
      if (!put(['z = ' + zT, zT], zs.concat({ x: cx + 14, y: Math.max(top, y - 14), to: xR - 12 }), zo)) under.push('z = ' + zT);
      const cT = pp ? ['Plane-parallel chamber, window at z', 'Window at z'] : ['Cylindrical chamber, centre at z', 'Centre at z'], low = y + (pp ? tall : r) + 16 * ts, high = y - (pp ? 6 : r + 6);
      if (!put(cT, [{ x: cx + 12, y: low, to: xR - 12 }, { x: cx + 12, y: high, to: xR - 12 }, { x: xR - 12, y: low, right: true, from: xL + 16 }, { x: xR - 12, y: high, right: true, from: xL + 16 }]) && !put(cT, inTank())) under.push(cT[0]);
    } else if (!put(['Depth not entered yet'], inTank())) under.push('Depth not entered yet');
    // the electrometer, where the picture is wide enough: the cable, the last reading, the bias and how far the chamber has settled
    if (withMeter) {
      const S = V.S, last = S.readings[S.readings.length - 1], x = xR + 32, y = ySurf, w = meterW, hh = 104 * ts;
      seg([[post, ySurf - 20], [x - 10, ySurf - 20], [x - 10, y + 22 * ts], [x, y + 22 * ts]], dim, 1.5);
      c.fillStyle = metal; c.fillRect(x, y, w, hh); c.strokeStyle = dim; c.lineWidth = 1.5; c.strokeRect(x, y, w, hh);
      s.text('Electrometer', x + 10, y + 19 * ts, { size: 12, color: dim, halo: false });
      s.text(last ? (last.val >= 0 ? '+' : '−') + fmt.fix(Math.abs(last.val), 3) + ' nC' : 'No reading', x + w - 10, y + 48 * ts, { size: last ? 18 : 14, weight: 600, mono: !!last, color: ink, align: 'right', halo: false });
      s.text('Bias ' + (S.setup.pol === '+' ? '+' : '−') + S.setup.V + ' V', x + 10, y + 71 * ts, { size: 12, color: ink, halo: false });
      s.text('Settled ' + fmt.fix(100 * S.cond, 0) + '%', x + 10, y + 91 * ts, { size: 12, color: ink, halo: false });
    }
    if (withMeter) keep(xR + 22, ySurf - 22, xR + 32 + meterW, ySurf + 104 * ts);
    // the distance, the field and the head: beside their objects on a wide stage; on a narrow one the arrow keeps its short name and
    // the values stand under the picture
    const dy = (jaw + ySurf) / 2 + 4 * ts, by = [dy, ySurf - 9, dy + lh / 2].map(y => ({ x: dx - 9, y: y, right: true })).concat({ x: dx + 9, y: dy }, { x: dx + 9, y: ySurf - 9 }), fT = 'Field ' + fmt.sig(u.fs, 3) + ' × ' + fmt.sig(u.fs, 3) + ' cm', fW = fT + (sad ? ' at the isocentre' : ' at the surface');
    if (narrow) { put([u.geom], by, { weight: 600 }); under.unshift(fW, dT); under.push('Head not to scale'); }
    else {
      const fx = cx + Math.max(half(0), ap) + 10; if (!put([dT], by, { weight: 600 }) && !put([dT], inTank(), { weight: 600 })) under.unshift(dT);
      if (!put([fW, fT], [{ x: fx, y: ySurf - 9, to: xR - 8 }, { x: fx, y: jaw + 13 * ts }]) && !put([fW, fT], inTank())) under.unshift(fW);
      const hT = ['Head not to scale', 'Not to scale']; if (!put(hT, [{ x: hx + hw + 10, y: 14 * ts }, { x: hx - 10, y: 14 * ts, right: true }], { color: dim }) && !put(hT, inTank(), { color: dim })) under.push(hT[0]);
    }
    if (!put(['Water phantom'], inTank(), { color: dim })) under.push('Water phantom');
    return under;
  }
})();
