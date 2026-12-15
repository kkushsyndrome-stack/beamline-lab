/* Beamline Lab detector lab: every dosimeter a radiotherapy physicist uses, each as a small experiment, with the
 * non-ideal behaviour that examiners ask about. The models are the standard textbook theory (Boag for recombination,
 * Randall-Wilkins for thermoluminescence, a rational response function for radiochromic film, and so on). Parameter
 * values are typical or illustrative unless the page cites a source. The pure functions are in BL.detectors and are
 * tested in tools/t_detectors.mjs. */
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

  // ---------- numbers the models use ----------
  const K_B = 8.617333262e-5;            // Boltzmann constant, eV/K
  const W_E = 33.97;                     // mean energy spent per unit charge of ions made in dry air, J/C
  const R_GAS = 8.314462618, M_AIR = 0.028964;   // J/(mol K); molar mass of dry air, kg/mol
  const MU_P = 3.02e10;                  // Boag's constant for pulsed beams in air, V m/C
  const M2_6 = 6.73e13;                  // continuous beams in air: m squared over 6, s V2/(m C)
  const SPR = 1.133;                     // water-to-air stopping-power ratio near cobalt-60, typical
  const YEAR = 365.25 * 86400;

  // ---------- small numerical tools ----------
  function rng(seed) {                   // a linear congruential generator: repeatable noise for the experiments
    let a = (seed >>> 0) || 1;
    const u = () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return (a + 0.5) / 4294967296; };
    u.gauss = () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u());
    return u;
  }
  const live = rng((Date.now() ^ 0x5bd1e995) >>> 0);       // the noise of the on-screen experiments
  function erf(x) {                      // Abramowitz and Stegun 7.1.26, absolute error below 1.5e-7
    const s = x < 0 ? -1 : 1, a = Math.abs(x), t = 1 / (1 + 0.3275911 * a);
    return s * (1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a));
  }
  function linfit(x, y) {                // y = a + b x by least squares
    const n = x.length; let sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (let i = 0; i < n; i++) { sx += x[i]; sy += y[i]; sxx += x[i] * x[i]; sxy += x[i] * y[i]; }
    const den = n * sxx - sx * sx, b = den ? (n * sxy - sx * sy) / den : 0, a = n ? (sy - b * sx) / n : NaN;
    let ss = 0; for (let i = 0; i < n; i++) { const r = y[i] - a - b * x[i]; ss += r * r; }
    return { a: a, b: b, n: n, rms: n > 2 ? Math.sqrt(ss / (n - 2)) : 0 };
  }
  function golden(f, lo, hi, tol) {      // the minimum of f between lo and hi
    const g = (Math.sqrt(5) - 1) / 2; let a = lo, b = hi, c = b - g * (b - a), d = a + g * (b - a), fc = f(c), fd = f(d);
    for (let i = 0; i < 200 && Math.abs(b - a) > (tol || 1e-9) * (Math.abs(a) + Math.abs(b) + 1e-12); i++) {
      if (fc < fd) { b = d; d = c; fd = fc; c = b - g * (b - a); fc = f(c); } else { a = c; c = d; fc = fd; d = a + g * (b - a); fd = f(d); }
    }
    return (a + b) / 2;
  }
  function bisect(f, lo, hi) { let a = lo, b = hi, fa = f(a); for (let i = 0; i < 200; i++) { const m = (a + b) / 2, fm = f(m); if ((fm > 0) === (fa > 0)) { a = m; fa = fm; } else b = m; } return (a + b) / 2; }
  const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
  const sd = a => { if (a.length < 2) return 0; const m = mean(a); return Math.sqrt(a.reduce((s, v) => s + (v - m) * (v - m), 0) / (a.length - 1)); };

  // ---------- 1. ionisation chambers ----------
  // Typical geometries. d is the plate separation that gives the same recombination (Boag); A lumps initial
  // recombination and ion diffusion (both go as 1/V); vm, vw set where charge multiplication starts (illustrative).
  const kCyl = (a, b) => Math.sqrt((a / b + 1) / (a / b - 1) * Math.log(a / b) / 2);
  const kSph = (a, b) => Math.sqrt((a / b + 1 + b / a) / 3);
  const CHAMBERS = {
    farmer: { name: 'Farmer-type cylindrical, 0.6 cm³', vol: 0.6, shape: 'cyl', a: 3.05, b: 0.5, A: 0.4, vm: 450, vw: 60 },
    pp: { name: 'Plane-parallel, 2 mm gap, 0.35 cm³', vol: 0.35, shape: 'pp', gap: 2, A: 0.25, vm: 1200, vw: 120 },
    small: { name: 'Small-volume cylindrical, 0.015 cm³', vol: 0.015, shape: 'cyl', a: 1.0, b: 0.15, A: 0.15, vm: 260, vw: 45 },
  };
  function dEq(ch) { return (ch.shape === 'pp' ? ch.gap : (ch.a - ch.b) * (ch.shape === 'sph' ? kSph(ch.a, ch.b) : kCyl(ch.a, ch.b))) * 1e-3; }   // metres
  const airDensity = (T, P) => P * 1000 * M_AIR / (R_GAS * (273.15 + T));                  // kg/m3, ideal gas; T in deg C, P in kPa
  const kTP = (T, P, T0, P0) => (273.2 + T) / (273.2 + (T0 === undefined ? 20 : T0)) * (P0 === undefined ? 101.325 : P0) / P;
  const chargePerGrayAir = (volCm3, T, P) => airDensity(T === undefined ? 20 : T, P === undefined ? 101.325 : P) * volCm3 * 1e-6 / W_E;   // C per Gy to the cavity air
  const fPulsed = u => (u < 1e-7 ? 1 - u / 2 : Math.log1p(u) / u);                         // Boag, pulsed beam
  function fScanned(uPeak) {             // a Gaussian sweep of pulses over the cavity, each pulse by Boag, weighted by its charge
    if (uPeak < 1e-9) return 1;
    let top = 0, bot = 0;
    for (let i = -60; i <= 60; i++) { const u = uPeak * Math.exp(-i * i / 200); top += Math.log1p(u); bot += u; }
    return top / bot;
  }
  const fContinuous = (q, d, V) => 1 / (1 + M2_6 * Math.pow(d, 4) * q / (V * V));       // q in C/(m3 s), near saturation
  // beam: { kind: 'pulsed' | 'scanned' | 'cont', dpp: Gy to water per pulse, rate: Gy/s to water }
  function boagU(ch, beam, V) { return MU_P * Math.pow(dEq(ch), 2) * airDensity(20, 101.325) / W_E * (beam.dpp / SPR) / V; }
  function efficiency(ch, beam, V) {
    const v = Math.abs(V), k = airDensity(20, 101.325) / W_E / SPR;      // charge liberated per m3 of air per Gy to water
    const u = beam.kind === 'cont' ? 0 : boagU(ch, beam, v);
    const fg = beam.kind === 'cont' ? fContinuous(k * beam.rate, dEq(ch), v) : beam.kind === 'scanned' ? fScanned(u) : fPulsed(u);
    const fi = 1 / (1 + ch.A / v), gain = 1 + 0.001 * Math.exp((v - ch.vm) / ch.vw);
    return { u: u, fg: fg, fi: fi, gain: gain, f: fg * fi, total: fg * fi * gain };
  }
  // TRS-398 (2000) Table 9, quadratic two-voltage coefficients, as recorded in the project's reference checks
  const KS398 = { 2: [2.337, -3.636, 2.299, 4.711, -8.242, 4.533], 2.5: [1.474, -1.587, 1.114, 2.719, -3.977, 2.261], 3: [1.198, -0.875, 0.677, 2.001, -2.402, 1.404],
    3.5: [1.080, -0.542, 0.463, 1.665, -1.647, 0.984], 4: [1.022, -0.363, 0.341, 1.468, -1.200, 0.734], 5: [0.975, -0.188, 0.214, 1.279, -0.750, 0.474] };
  const twoVoltagePulsed = (mh, ml, vh, vl) => (1 - vh / vl) / (mh / ml - vh / vl);                       // TG-51 Eq. (12)
  const twoVoltageContinuous = (mh, ml, vh, vl) => (1 - Math.pow(vh / vl, 2)) / (mh / ml - Math.pow(vh / vl, 2));   // TG-51 Eq. (11)
  function twoVoltageQuadratic(mh, ml, ratio, scanned) { const c = KS398[ratio]; if (!c) return NaN; const r = mh / ml, o = scanned ? 3 : 0; return c[o] + c[o + 1] * r + c[o + 2] * r * r; }
  function twoVoltageBoag(mh, ml, vh, vl) {              // solve Boag's pulsed formula exactly for u at the high voltage
    const r = vh / vl, target = mh / ml;
    if (!(target > 1)) return 1;
    const u = bisect(x => fPulsed(x) / fPulsed(x * r) - target, 1e-9, 200);
    return 1 / fPulsed(u);
  }
  function jaffeFit(volts, charges, power) {             // straight line through 1/Q against 1/V (power 1) or 1/V2 (power 2)
    const x = volts.map(v => 1 / Math.pow(Math.abs(v), power || 1)), y = charges.map(q => 1 / Math.abs(q)), f = linfit(x, y);
    return { qsat: 1 / f.a, slope: f.b, intercept: f.a, n: f.n };
  }
  const pPolTG51 = (mPlus, mMinus, mUsed) => Math.abs((mPlus - mMinus) / (2 * mUsed));                    // signed readings, TG-51 Eq. (9)
  const kPol398 = (mPlus, mMinus, mUsed) => (Math.abs(mPlus) + Math.abs(mMinus)) / (2 * Math.abs(mUsed));   // TRS-398 Eq. (12)

  // ---------- 2. diodes ----------
  // S proportional to the diffusion length sqrt(D tau). Damage: 1/tau = 1/tau0 + K x dose. Injection: the lifetime rises
  // from its low-injection value as the excess carriers approach the doping level (Shockley-Read-Hall).
  const DIODES = {
    n: { name: 'n-type', Dc: 1.0, R: 0.25, dpp0: 1.0, ct0: 0.001, ct1: 0.0035, Dt: 3 },
    p: { name: 'p-type, pre-irradiated', Dc: 25, R: 0.06, dpp0: 2.0, ct0: 0.003, ct1: 0.0035, Dt: 3 },
  };
  const diodeDamage = (kGy, d) => 1 / Math.sqrt(1 + kGy / d.Dc);
  const diodePulse = (dppmGy, d) => Math.sqrt(1 + d.R * (dppmGy / d.dpp0) / (1 + dppmGy / d.dpp0));
  const diodeTempCoeff = (kGy, d) => d.ct0 + (d.ct1 - d.ct0) * (1 - Math.exp(-kGy / d.Dt));     // per kelvin
  const diodeAngle = (deg, k) => 1 - k * (1 - Math.cos(deg * Math.PI / 180));
  const genericScp = fs => 1 + 0.075 * Math.log(fs / 10);                                       // a generic 6 MV output factor, illustrative
  const WEDGES = { none: [1, 1], w30: [0.72, 0.99], w60: [0.50, 0.98] };                        // [transmission, extra diode sensitivity from hardening]; illustrative
  // An entrance in-vivo set-up: SSD (cm), field side (cm), wedge key, angle (deg), diode key, accumulated dose (kGy), temperature (deg C).
  function diodeSetup(o) {
    const d = DIODES[o.diode || 'n'], dm = 1.5, wd = WEDGES[o.wedge || 'none'];
    const dose = 100 * genericScp(o.fs) * Math.pow((100 + dm) / (o.ssd + dm), 2) * wd[0];         // cGy at the depth of maximum for 100 MU
    const dpp = 0.28 * dose / 100;                                                               // mGy per pulse; 0.28 at the reference set-up, typical
    const sens = diodeDamage(o.kGy || 0, d) * diodePulse(dpp, d) * (1 + 0.0008 * (o.fs - 10)) * (1 + 0.0005 * (100 - o.ssd)) * wd[1]
      * diodeAngle(o.angle || 0, 0.06) * (1 + diodeTempCoeff(o.kGy || 0, d) * ((o.temp === undefined ? 22 : o.temp) - 22));
    return { dose: dose, dpp: dpp, sens: sens, reading: dose * sens * 0.35 };                    // nC; 0.35 nC/cGy is illustrative
  }

  // ---------- 3. thermoluminescence and optically stimulated luminescence ----------
  // Five first-order traps. Each trap's depth E and frequency factor s are solved from two targets: the temperature of
  // its glow peak at 1 K/s and its half-life at 20 deg C (typical figures for LiF:Mg,Ti).
  const TL_TARGETS = [[65, 300, 0.15], [120, 36000, 0.35], [160, 0.5 * YEAR, 0.30], [190, 7 * YEAR, 0.45], [210, 80 * YEAR, 1]];
  let tlCache = null;
  function tlPeaks() {
    if (tlCache) return tlCache;
    tlCache = TL_TARGETS.map((t, i) => {
      const Tm = t[0] + 273.15, Tr = 293.15, a = (1 / Tr - 1 / Tm) / K_B, c = t[1] / (K_B * Tm * Tm * Math.LN2);
      const E = bisect(x => a * x - Math.log(c * x), 0.3, 3), s = E / (K_B * Tm * Tm) * Math.exp(E / (K_B * Tm));
      return { no: i + 1, E: E, s: s, n0: t[2], tm: t[0], half: t[1] };
    });
    return tlCache;
  }
  const trapRate = (pk, Tc) => pk.s * Math.exp(-pk.E / (K_B * (Tc + 273.15)));                   // escapes per second at a temperature
  const trapHalfLife = (pk, Tc) => Math.LN2 / trapRate(pk, Tc);
  function tlPeakTemp(E, s, beta) { return bisect(T => beta * E / (K_B * T * T) - s * Math.exp(-E / (K_B * T)), 250, 1200) - 273.15; }   // deg C
  // o: { beta K/s, store s, storeT deg C, preT deg C, preTime s }. Randall-Wilkins: I = n s exp(-E/kT) exp(-(s/beta) integral of exp(-E/kT') dT').
  function glowCurve(o) {
    const beta = o.beta || 1, T0 = 20, T1 = 330, dT = 0.5, n = Math.round((T1 - T0) / dT) + 1, peaks = tlPeaks();
    const T = new Array(n), total = new Array(n).fill(0), parts = [], left = [];
    for (let i = 0; i < n; i++) T[i] = T0 + i * dT;
    for (const pk of peaks) {
      let n0 = pk.n0 * Math.exp(-(o.store || 0) * trapRate(pk, o.storeT === undefined ? 20 : o.storeT));
      if (o.preTime > 0) n0 *= Math.exp(-o.preTime * trapRate(pk, o.preT));
      const y = new Array(n); let integ = 0, prev = trapRate(pk, T0) / pk.s;
      for (let i = 0; i < n; i++) {
        const e = Math.exp(-pk.E / (K_B * (T[i] + 273.15)));
        if (i) integ += 0.5 * (e + prev) * dT;
        prev = e;
        y[i] = n0 * pk.s * e * Math.exp(-pk.s / beta * integ);
        total[i] += y[i];
      }
      parts.push(y); left.push(n0);
    }
    let im = 0; for (let i = 1; i < n; i++) if (total[i] > total[im]) im = i;
    return { T: T, total: total, parts: parts, left: left, peakT: T[im], light: left.reduce((s, v) => s + v, 0), main: left[3] + left[4] };
  }
  const tlSupra = D => (1 + 3.2 * (1 - Math.exp(-D / 150))) * Math.exp(-D / 2500);              // response per unit dose relative to low dose; illustrative
  function tlBatch(seed, n, spread) { const r = rng(seed), s = []; for (let i = 0; i < n; i++) s.push(1 + (spread === undefined ? 0.04 : spread) * r.gauss()); return s; }
  const tlRead = (sens, dose, rand, noise) => 25 * dose * tlSupra(dose) / tlSupra(1e-6) * sens * (1 + (noise === undefined ? 0.012 : noise) * rand.gauss());   // nC; 25 nC/Gy illustrative
  function tlEcc(reads) { const m = mean(reads); return reads.map(v => m / v); }
  const oslAfterReads = (n, frac) => Math.pow(1 - frac, n);
  const oslBleach = (tMin, o) => (1 - o.slow - o.deep) * Math.exp(-tMin / o.tauFast) + o.slow * Math.exp(-tMin / o.tauSlow) + o.deep;

  // ---------- 4. film ----------
  // Scanner response relative to unexposed film: X(D) = a + b/(D - c). With X(0) = 1, b = (1 - a)(-c). netOD = -log10 X.
  const FILM = { red: { a: 0.08, C: 2.0, name: 'Red' }, green: { a: 0.10, C: 5.5, name: 'Green' }, blue: { a: 0.45, C: 12, name: 'Blue' } };
  for (const k of Object.keys(FILM)) FILM[k].dX = function (D) { return -(1 - this.a) * this.C / Math.pow(D + this.C, 2); };   // dX/dD, per Gy
  const filmX = (D, ch) => ch.a + (1 - ch.a) * ch.C / (D + ch.C);
  const filmNetOD = (D, ch) => -Math.log10(filmX(D, ch));
  const filmSlope = (D, ch) => (1 - ch.a) * ch.C / Math.pow(D + ch.C, 2) / (filmX(D, ch) * Math.LN10);     // d netOD / dD, per Gy
  function fitRational(doses, X) {       // X = a + b/(D - c): for a trial c the problem is linear in a and b
    const at = cc => { const f = linfit(doses.map(D => 1 / (D + cc)), X); return f; };
    const sse = lc => { const cc = Math.exp(lc), f = at(cc); let s = 0; for (let i = 0; i < X.length; i++) { const r = X[i] - f.a - f.b / (doses[i] + cc); s += r * r; } return s; };
    let best = Infinity, lb = 0;
    for (let l = Math.log(0.05); l <= Math.log(500); l += 0.25) { const v = sse(l); if (v < best) { best = v; lb = l; } }
    const lc = golden(sse, lb - 0.25, lb + 0.25, 1e-10), cc = Math.exp(lc), f = at(cc);
    return { a: f.a, b: f.b, c: -cc, rms: Math.sqrt(sse(lc) / Math.max(1, X.length - 3)), dose: x => f.b / (x - f.a) - cc };
  }
  function fitPower(od, doses) {         // D = p netOD + q netOD^n: for a trial n the problem is linear in p and q
    const solve = n => {
      let s11 = 0, s12 = 0, s22 = 0, t1 = 0, t2 = 0;
      for (let i = 0; i < od.length; i++) { const u = od[i], w = Math.pow(Math.max(u, 0), n); s11 += u * u; s12 += u * w; s22 += w * w; t1 += u * doses[i]; t2 += w * doses[i]; }
      const det = s11 * s22 - s12 * s12, p = (t1 * s22 - t2 * s12) / det, q = (s11 * t2 - s12 * t1) / det;
      let s = 0; for (let i = 0; i < od.length; i++) { const r = doses[i] - p * od[i] - q * Math.pow(Math.max(od[i], 0), n); s += r * r; }
      return { p: p, q: q, sse: s };
    };
    const n = golden(x => solve(x).sse, 1.2, 6, 1e-9), f = solve(n);
    return { p: f.p, q: f.q, n: n, rms: Math.sqrt(f.sse / Math.max(1, od.length - 3)), dose: x => f.p * x + f.q * Math.pow(Math.max(x, 0), n) };
  }
  const filmLateral = (xCm, netOD) => 1 - (0.005 + 0.05 * netOD) * Math.pow(xCm / 10, 2);        // pixel value relative to the scanner axis; illustrative
  const filmGrowth = (hours, g) => 1 + (g === undefined ? 0.02 : g) * Math.log10(hours / 24);      // netOD relative to its value at 24 h; illustrative

  // ---------- 5. solid state and others ----------
  const mosfetShift = (cGy, s0, vSat) => vSat * (1 - Math.exp(-s0 * cGy / vSat));                // mV; s0 in mV/cGy
  const SCINT = { sb: 1, sg: 0.35, cb: 0.012, cg: 0.010 };                                       // light per Gy in two colour bands; Cerenkov per Gy per cm of fibre
  const scintLight = (D, Lcm) => [D * (SCINT.sb + SCINT.cb * Lcm), D * (SCINT.sg + SCINT.cg * Lcm)];
  function scintCalibrate(m1, m2, D) { const det = m1[0] * m2[1] - m1[1] * m2[0]; return [D * (m2[1] - m1[1]) / det, D * (m1[0] - m2[0]) / det]; }   // D = a Mblue + b Mgreen
  function eprSpectrum(bmT, dose) {      // first derivative of five Gaussian lines, 1:4:6:4:1, 2.5 mT apart, about 1 mT wide
    const w = 0.75, k = [1, 4, 6, 4, 1]; let y = 0;
    for (let i = 0; i < 5; i++) { const d = bmT - (i - 2) * 2.5; y += -k[i] * d / (w * w) * Math.exp(-d * d / (2 * w * w)); }
    return dose * y / 6;
  }
  const gelEdge = (xmm, hours, Dmm2h) => (hours > 0 && Dmm2h > 0 ? 0.5 * (1 - erf(xmm / (2 * Math.sqrt(Dmm2h * hours)))) : xmm < 0 ? 1 : xmm > 0 ? 0 : 0.5);
  const gelWidth = (hours, Dmm2h) => 2 * bisect(z => 0.5 * (1 - erf(z)) - 0.2, 0, 3) * 2 * Math.sqrt(Dmm2h * hours);     // 20% to 80% distance, mm

  // ---------- 6. absolute standards ----------
  const calRise = (D, c, heatDefect) => D * (1 - (heatDefect || 0)) / c;                         // kelvin; c in J/(kg K)
  // A calorimeter run: drift before, heating during, drift after, with a slow loss of the excess towards the surroundings.
  function calTrace(o, rand) {
    const pts = [], pre = o.pre || 60, post = o.post || 90, dt = 1, heat = o.rate * (1 - (o.heatDefect || 0)) / o.c;   // K/s
    let ex = 0;
    for (let t = 0; t <= pre + o.tOn + post; t += dt) {
      if (t > 0) ex += ((t > pre && t <= pre + o.tOn ? heat : 0) - ex / (o.tau || 1e9)) * dt;
      pts.push([t, (o.drift || 0) * t + ex + (o.noise || 0) * rand.gauss()]);
    }
    return { pts: pts, t0: pre, t1: pre + o.tOn };
  }
  function calAnalyse(tr, settle) {      // straight lines through the drifts, taken to the middle of the irradiation
    const a = tr.pts.filter(p => p[0] <= tr.t0), b = tr.pts.filter(p => p[0] >= tr.t1 + (settle || 5));
    const fa = linfit(a.map(p => p[0]), a.map(p => p[1])), fb = linfit(b.map(p => p[0]), b.map(p => p[1])), tm = (tr.t0 + tr.t1) / 2;
    return { rise: fb.a + fb.b * tm - fa.a - fa.b * tm, pre: fa, post: fb, tm: tm };
  }
  const frickeOD = (D, G, epsLmolcm, lcm, rho) => epsLmolcm * 0.1 * G * rho * 1000 * lcm * 0.01 * D;   // G mol/J, epsilon L/(mol cm), l cm, rho g/cm3
  const facKerma = (Q, areaM2, lenM, T, P, g, k) => Q / (airDensity(T, P) * areaM2 * lenM) * W_E / (1 - (g || 0)) * (k === undefined ? 1 : k);   // Gy
  const quadrature = list => Math.sqrt(list.reduce((s, v) => s + v * v, 0));
  const comptonTmax = E => E * 2 * (E / 0.51099895) / (1 + 2 * E / 0.51099895);                 // MeV
  function muEnRatio(key, E) {           // mass energy-absorption coefficient relative to water, from the engine's tables
    const M = BL.B && BL.B.MATS, m = M && M.find(x => x.key === key), w = M && M.find(x => x.key === 'water');
    return m && w && m.muEn && w.muEn ? m.muEn(E) / w.muEn(E) : NaN;
  }
  function rangeInAir(E) { const M = BL.B && BL.B.MATS, a = M && M.find(x => x.key === 'air'); return a && a.range ? BL.B.tab(a.range, E) : NaN; }   // cm, continuous slowing down

  BL.detectors = {
    K_B: K_B, W_E: W_E, MU_P: MU_P, M2_6: M2_6, SPR: SPR, CHAMBERS: CHAMBERS, DIODES: DIODES, FILM: FILM, KS398: KS398,
    rng: rng, erf: erf, linfit: linfit, golden: golden, bisect: bisect, mean: mean, sd: sd,
    kCyl: kCyl, kSph: kSph, dEq: dEq, airDensity: airDensity, kTP: kTP, chargePerGrayAir: chargePerGrayAir, fPulsed: fPulsed, fScanned: fScanned, fContinuous: fContinuous,
    boagU: boagU, efficiency: efficiency, twoVoltagePulsed: twoVoltagePulsed, twoVoltageContinuous: twoVoltageContinuous, twoVoltageQuadratic: twoVoltageQuadratic,
    twoVoltageBoag: twoVoltageBoag, jaffeFit: jaffeFit, pPolTG51: pPolTG51, kPol398: kPol398,
    diodeDamage: diodeDamage, diodePulse: diodePulse, diodeTempCoeff: diodeTempCoeff, diodeAngle: diodeAngle, diodeSetup: diodeSetup, genericScp: genericScp,
    tlPeaks: tlPeaks, trapRate: trapRate, trapHalfLife: trapHalfLife, tlPeakTemp: tlPeakTemp, glowCurve: glowCurve, tlSupra: tlSupra, tlBatch: tlBatch, tlRead: tlRead, tlEcc: tlEcc,
    oslAfterReads: oslAfterReads, oslBleach: oslBleach,
    filmX: filmX, filmNetOD: filmNetOD, filmSlope: filmSlope, fitRational: fitRational, fitPower: fitPower, filmLateral: filmLateral, filmGrowth: filmGrowth,
    mosfetShift: mosfetShift, scintLight: scintLight, scintCalibrate: scintCalibrate, eprSpectrum: eprSpectrum, gelEdge: gelEdge, gelWidth: gelWidth,
    calRise: calRise, calTrace: calTrace, calAnalyse: calAnalyse, frickeOD: frickeOD, facKerma: facKerma, quadrature: quadrature, comptonTmax: comptonTmax,
    muEnRatio: muEnRatio, rangeInAir: rangeInAir,
  };

  // ---------- page helpers ----------
  const DEF = { tab: 'ion', ion: { exp: 'sat', chamber: 'farmer', beam: 'pulsed', dpp: 0.3, rate: 1, v: 300, log: [], fitMax: 300, pol: 'farmer', cable: 0, polLog: [], leak: 'good', T: 22, P: 101.3, sealed: 'vented', vol: 0.6 },
    diode: { exp: 'char', what: 'pulse', kGy: 0, type: 'n', log: [], ssd: 100, fs: 10, wedge: 'none', angle: 0 }, tl: { exp: 'glow', beta: 5, store: 0, pre: 'none' }, film: { exp: 'cal', ch: 'red', set: 'a', fit: 'rational' },
    solid: { exp: 'diamond' }, std: { exp: 'cal', medium: 'w4' }, cmp: { answers: {} } };
  let S = null;
  function loadState() { const o = BL.store.get('detectors', {}) || {}; S = {}; for (const k of Object.keys(DEF)) S[k] = typeof DEF[k] === 'object' ? Object.assign({}, JSON.parse(JSON.stringify(DEF[k])), o[k] && typeof o[k] === 'object' ? o[k] : {}) : (typeof o[k] === typeof DEF[k] ? o[k] : DEF[k]); }
  const save = () => BL.store.set('detectors', S);
  const charts = [];
  function chart(opts) { const el = h('div'), c = new BL.Chart(el, opts || { aspect: 0.5, maxH: 300 }); charts.push(c); return { el: el, set: s => c.set(s) }; }
  function killCharts() { while (charts.length) { try { charts.pop().destroy(); } catch (e) { /* already gone */ } } }
  const para = html => h('p', { html: html });
  const prose = function () { return h('div', { class: 'prose' }, Array.prototype.map.call(arguments, para)); };
  const small = html => h('p', { class: 'small muted', html: html });
  const limits = html => h('div', { class: 'callout warn' }, h('p', { class: 'small', html: '<b>Limits of this model.</b> ' + html }));
  const panel = (title, kids) => h('div', { class: 'card pad stack' }, h('div', { class: 'legend', text: title }), kids);
  const outs = list => h('div', { class: 'readouts' }, list.map(r => BL.readout(r[0], r[1], r[2])));
  const pm = (x, d) => (x >= 0 ? '+' : '−') + fmt.fix(Math.abs(x), d === undefined ? 2 : d);
  function numBox(id, label, val, o, on) {
    const inp = h('input', { class: 'input num', type: 'number', id: id, min: o.min, max: o.max, step: o.step || 'any', inputmode: 'decimal' });
    inp.value = String(val);
    inp.addEventListener('change', () => { let v = parseFloat(inp.value); if (!isFinite(v)) { inp.value = String(val); return; } if (o.min !== undefined && v < o.min) v = o.min; if (o.max !== undefined && v > o.max) v = o.max; inp.value = String(v); val = v; on(v); });
    return h('div', { class: 'field', style: 'flex:1 1 130px;max-width:230px' }, h('label', { 'for': id, text: label }), o.unit ? h('div', { class: 'input-unit' }, inp, h('span', { text: o.unit })) : inp);
  }
  function slider(id, label, val, o, on) {
    const out = h('b', { class: 'num', text: o.show ? o.show(val) : String(val) }), inp = h('input', { type: 'range', id: id, min: o.min, max: o.max, step: o.step });
    inp.value = String(val);
    const f = () => { const v = parseFloat(inp.value); if (!isFinite(v)) return; out.textContent = o.show ? o.show(v) : String(v); on(v); };
    inp.addEventListener('input', f); inp.addEventListener('change', f);
    return h('div', { class: 'field', style: 'flex:1 1 210px' }, h('label', { 'for': id }, label + ': ', out), inp);
  }
  function pick(id, label, items, val, on) {
    const s = h('select', { class: 'input', id: id });
    for (const it of items) { const o = h('option', { value: String(it[0]), text: it[1] }); if (String(it[0]) === String(val)) o.selected = true; s.appendChild(o); }
    s.value = String(val);
    s.addEventListener('change', () => on(s.value));
    return h('div', { class: 'field', style: 'flex:1 1 190px;max-width:340px' }, h('label', { 'for': id, text: label }), s);
  }
  const segf = (id, label, items, val, on) => BL.field(label, BL.seg(id, items, val, on));
  // After a primary action (the run, the reading, the measurement) the status region hears the headline numbers the page then shows,
  // taken from its own read-outs (up to three) or its verdict chip; one sentence, said once (it waits 500 ms).
  function heardAfter(text) {
    try {
      if (!(BL.ui && BL.ui.announceResults)) return;
      const body = BL.$('det-body'); if (!body) return;
      const groups = body.querySelectorAll('.readouts'), last = groups[groups.length - 1];
      const parts = last ? Array.from(last.querySelectorAll('.readout')).slice(0, 3).map(r => { const l = r.querySelector('.legend'), b = r.querySelector('b'); return ((l ? l.textContent : '') + ' ' + (b ? b.textContent : '')).replace(/\s+/g, ' ').trim(); }).filter(Boolean) : [];
      const chip = body.querySelector('.chip'); if (!parts.length && chip) parts.push(chip.textContent.trim());
      if (parts.length) BL.ui.announceResults(text + ' done: ' + parts.join('; '));
    } catch (e) { /* ignore */ }
  }
  const button = (id, text, on, cls) => h('button', { class: 'btn' + (cls ? ' ' + cls : ''), type: 'button', id: id, text: text, on: { click: cls && /\bprimary\b/.test(cls) ? ev => { const r = on(ev); setTimeout(() => heardAfter(text), 0); return r; } : on } });
  function table(head, rows) {
    return h('div', { class: 'scroll-x' }, h('table', { class: 'tbl' }, h('thead', null, h('tr', null, head.map(c => h('th', { class: c[1] ? 'n' : null, text: c[0] })))),
      h('tbody', null, rows.map(r => h('tr', null, r.map((c, i) => (c && c.nodeType ? h('td', null, c) : h('td', { class: head[i] && head[i][1] ? 'n' : null, text: c === null || c === undefined ? '' : String(c) }))))))));
  }
  function crosses(pts, dx, dy) { const out = []; for (const p of pts) out.push([p[0] - dx, p[1]], [p[0] + dx, p[1]], [NaN, NaN], [p[0], p[1] - dy], [p[0], p[1] + dy], [NaN, NaN]); return out; }
  function refocus(fn) {                 // rebuild a panel and put the keyboard focus back where it was
    const a = document.activeElement, id = a && a.id, par = a && a.parentNode && a.parentNode.id, dv = a && a.getAttribute ? a.getAttribute('data-v') : null;
    fn();
    let e = id ? BL.$(id) : null;
    if (!e && par && dv !== null) { const p = BL.$(par); if (p) for (const b of p.children) if (b.getAttribute('data-v') === dv) e = b; }
    if (e && e.focus) { try { e.focus(); } catch (err) { /* not focusable */ } }
  }
  // A tab that holds several experiments, one shown at a time.
  function experiments(box, key, list, builders) {
    const st = S[key];
    if (!list.some(x => x[0] === st.exp)) st.exp = list[0][0];
    const bar = h('div', { class: 'row' }), body = h('div', { class: 'stack' });
    box.appendChild(bar); box.appendChild(body);
    const show = () => {
      killCharts(); BL.clear(bar); BL.clear(body);
      bar.appendChild(segf('det-' + key + '-exp', 'Experiment', list, st.exp, v => { st.exp = v; save(); refocus(show); }));
      builders[st.exp](body, () => refocus(show));
    };
    show();
  }
  const logSpace = (lo, hi, n) => { const out = []; for (let i = 0; i < n; i++) out.push(lo * Math.pow(hi / lo, i / (n - 1))); return out; };
  const linSpace = (lo, hi, n) => { const out = []; for (let i = 0; i < n; i++) out.push(lo + (hi - lo) * i / (n - 1)); return out; };

  const BUILD = {};

  // ====================================================================================================
  // 1. Ionisation chambers
  // ====================================================================================================
  const BEAMKINDS = [['pulsed', 'Pulsed'], ['scanned', 'Pulsed and scanned'], ['cont', 'Continuous']];
  const beamOf = st => ({ kind: st.beam, dpp: st.dpp * 1e-3, rate: st.rate / 60 });
  function beamControls(row, st, redo, update) {
    row.appendChild(pick('det-ion-chamber', 'Chamber (typical geometry)', Object.keys(CHAMBERS).map(k => [k, CHAMBERS[k].name]), st.chamber, v => { st.chamber = v; st.log = []; save(); redo(); }));
    row.appendChild(segf('det-ion-beam', 'Beam', BEAMKINDS, st.beam, v => { st.beam = v; st.log = []; save(); redo(); }));
    if (st.beam === 'cont') row.appendChild(numBox('det-ion-rate', 'Dose rate at the chamber', st.rate, { min: 0.01, max: 2000, unit: 'Gy/min' }, v => { st.rate = v; st.log = []; save(); update(); }));
    else row.appendChild(numBox('det-ion-dpp', st.beam === 'scanned' ? 'Dose per pulse at the peak of the sweep' : 'Dose per pulse at the chamber', st.dpp, { min: 0.01, max: 200, unit: 'mGy' }, v => { st.dpp = v; st.log = []; save(); update(); }));
  }
  const DPP_NOTE = 'Dose per pulse on the axis at the depth of maximum, as printed in the AAPM report on flattening-filter-free accelerators (Xiao et al., J Appl Clin Med Phys 2015;16(3), Table 1): 0.06 to 0.14 cGy (0.6 to 1.4 mGy) for 6 and 10 MV FFF beams. A flattened beam at its usual rate is typically 0.2 to 0.3 mGy at 10 cm depth (typical, not cited), and dedicated intra-operative electron units give tens of mGy (typical).';

  function ionSat(box, redo) {
    const st = S.ion, row = h('div', { class: 'row', style: 'align-items:flex-end' }), ch = chart({ aspect: 0.5, maxH: 320 }), out = h('div', { class: 'stack' });
    const update = () => {
      const c = CHAMBERS[st.chamber], beam = beamOf(st), vs = logSpace(10, 1000, 90), e = vs.map(v => efficiency(c, beam, v)), at = efficiency(c, beam, st.v);
      const lo = Math.max(0, Math.floor(Math.min.apply(null, e.map(x => x.total)) * 50) / 50), hi = Math.min(1.1, Math.max(1.004, Math.max.apply(null, e.map(x => x.total)) + 0.004));
      ch.set({ x: { label: 'Polarising voltage (V)', name: 'V', unit: 'V', log: true, min: 10, max: 1000 }, y: { label: 'Charge collected ÷ charge liberated', min: lo, max: hi },
        series: [{ name: 'What the electrometer reads', color: '--s1', pts: vs.map((v, i) => [v, e[i].total]) }, { name: 'General recombination only', color: '--s2', dash: [5, 3], pts: vs.map((v, i) => [v, e[i].fg]) },
          { name: 'Initial recombination and diffusion only', color: '--s3', dash: [2, 3], pts: vs.map((v, i) => [v, e[i].fi]) }],
        marks: [{ x: st.v, label: 'operating voltage' }], legendAlways: true, label: 'Saturation curve: fraction of the liberated charge that is collected against polarising voltage' });
      BL.clear(out);
      out.appendChild(outs([['Equivalent plate separation', fmt.fix(dEq(c) * 1000, 2), 'mm'], st.beam === 'cont' ? ['Charge liberated', fmt.sig(airDensity(20, 101.325) / W_E / SPR * beam.rate * 1e6, 3), 'µC m⁻³ s⁻¹'] : ['Boag’s u at ' + st.v + ' V', fmt.sig(at.u, 3)],
        ['General recombination, f', fmt.fix(at.fg, 4)], ['Initial and diffusion, f', fmt.fix(at.fi, 4)], ['Multiplication gain', fmt.fix(at.gain, 4)], ['Correction to the reading', fmt.fix(1 / at.total, 4)]]));
      out.appendChild(small('The correction to the reading is 1 ÷ (collected ÷ liberated) at the operating voltage: the model’s true P<sub>ion</sub> (TG-51) or k<sub>s</sub> (TRS-398).' + (at.gain > 1.0005 ? ' <b>At this voltage the chamber is multiplying charge</b>: the reading is no longer on the plateau.' : '')));
    };
    const loss = v => { const e = efficiency(CHAMBERS[st.chamber], beamOf(st), v); return { pct: 100 * (1 / e.total - 1), gain: e.gain }; };
    const satMission = () => {
      const r = loss(st.v); if (!isFinite(r.pct) || r.gain > 1.0005) return;
      if (r.pct <= 0.5) W3.step('det-sat', 2);
      if (r.pct <= 0.5) W3.done('det-sat', { stars: r.pct <= 0.37 ? 3 : r.pct <= 0.4 ? 2 : 1, value: r.pct, unit: '% correction', note: 'At ' + st.v + ' V the correction is ' + fmt.fix(r.pct, 2) + '%' });
    };
    const spred = W3.predictNow({ id: 'det-predict-sat', prompt: 'Before you change anything: how much of the charge is lost to recombination at 150 V for this chamber and beam (the correction to the reading, in per cent)?', unit: '%', tolerance: 0.5, format: v => fmt.fix(v, 2) }, () => loss(150).pct, () => W3.step('det-sat', 0));
    if (spred && spred.el) box.appendChild(h('div', { class: 'stack', id: 'det-predict' }, spred.el));
    beamControls(row, st, redo, update);
    row.appendChild(numBox('det-ion-v', 'Operating voltage', st.v, { min: 20, max: 1000, step: 10, unit: 'V' }, v => { st.v = v; save(); update(); if (v !== DEF.ion.v) W3.step('det-sat', 1); satMission(); }));
    box.appendChild(row);
    box.appendChild(h('div', { class: 'split wide-side' }, panel('The saturation curve', [ch.el]), panel('At the operating voltage', [out])));
    box.appendChild(panel('The model', [prose(
      'Radiation liberates a charge Q<sub>sat</sub> in the cavity. Some ions meet an ion of the other sign and are lost before they reach an electrode. <b>Initial recombination</b> happens inside one particle track, so it does not depend on dose rate; <b>general recombination</b> happens between ions of different tracks, so it grows with the density of charge.',
      '<b>Pulsed beam (Boag).</b> f = ln(1 + u) ÷ u, with u = μ d² r ÷ V. Here r is the charge liberated per unit volume in one pulse (C m⁻³), d the plate separation (m), V the voltage and μ = 3.02 × 10¹⁰ V m C⁻¹ for air (the value Boag recommended for plate separations above about 2.5 mm; it is the recombination coefficient over the electron charge times the sum of the ion mobilities). For small u, 1 ÷ f ≈ 1 + u ÷ 2: the loss is proportional to dose per pulse and to 1 ÷ V.',
      '<b>Pulsed and scanned beam.</b> A scanned beam sweeps across the chamber, so the cavity sees a train of unequal pulses. This page gives the pulses a Gaussian envelope and averages Boag’s f over them, weighted by their charge. For the same peak pulse the loss is smaller; for the same mean dose it is larger than for equal pulses.',
      '<b>Continuous beam.</b> Near saturation f = 1 ÷ (1 + m² d⁴ q ÷ 6V²), with q the charge liberated per unit volume per second and m² ÷ 6 = 6.73 × 10¹³ s V² m⁻¹ C⁻¹ for air (an approximate value that could not be checked against a primary source for this page; Boag’s constant for air was measured by Burlin and Husain, Nature 204, 1964). The loss now goes as 1 ÷ V² and as dose rate. At cobalt-60 dose rates it is tiny, and the 1 ÷ V loss from initial recombination is what you actually measure.',
      '<b>Cylinders.</b> A cylindrical cavity with outer radius a and electrode radius b recombines like plates d = (a − b) K apart, with K = √{[(a/b + 1) ÷ (a/b − 1)] × ln(a/b) ÷ 2} (Boag). <b>Initial recombination and diffusion</b> are lumped as f = 1 ÷ (1 + A ÷ V), with A a few tenths of a volt (typical). <b>Charge multiplication</b> near a thin electrode at high field is drawn as a small exponential rise (illustrative, not a discharge calculation).'),
      small(DPP_NOTE + ' Charge per pulse uses dry air at 20 °C and 101.325 kPa, W/e = 33.97 J/C and a water-to-air stopping-power ratio of 1.133 (typical for cobalt-60 and close for megavoltage beams).')]));
    update();
  }

  function ionJaffe(box, redo) {
    const st = S.ion, row = h('div', { class: 'row', style: 'align-items:flex-end' }), ch = chart({ aspect: 0.5, maxH: 330 }), out = h('div', { class: 'stack' }), logBox = h('div');
    const VOLTS = [50, 75, 100, 150, 200, 300, 400, 500, 600];
    const power = () => (st.beam === 'cont' ? 2 : 1);
    const qsat = () => chargePerGrayAir(CHAMBERS[st.chamber].vol) / SPR * 0.66 * 1e9;       // nC for 100 MU giving 0.66 Gy at the chamber
    const take = v => { const e = efficiency(CHAMBERS[st.chamber], beamOf(st), v); st.log.push({ v: v, q: qsat() * e.total * (1 + 0.0003 * live.gauss()) }); save(); update(); };
    const meanAt = v => { const a = st.log.filter(x => x.v === v).map(x => x.q); return a.length ? mean(a) : NaN; };
    const update = () => {
      const c = CHAMBERS[st.chamber], beam = beamOf(st), p = power(), used = st.log.filter(x => x.v <= st.fitMax);
      const xs = st.log.map(x => [1 / Math.pow(x.v, p), 1 / x.q]), xmax = 1 / Math.pow(45, p);
      const truth = linSpace(1 / Math.pow(700, p), xmax, 60).map(x => { const v = Math.pow(1 / x, 1 / p); return [x, 1 / (qsat() * efficiency(c, beam, v).total)]; });
      const fit = used.length >= 2 && new Set(used.map(x => x.v)).size >= 2 ? jaffeFit(used.map(x => x.v), used.map(x => x.q), p) : null;
      const ys = truth.map(q => q[1]).concat(xs.map(q => q[1])), y0 = Math.min.apply(null, ys.concat(fit ? [fit.intercept] : [])), y1 = Math.max.apply(null, ys), pad = (y1 - y0) * 0.08 || y0 * 0.001;
      const series = [{ name: 'Your readings', color: '--s1', pts: crosses(xs, xmax * 0.012, (y1 - y0 + 2 * pad) * 0.03) }];
      if (fit) series.push({ name: 'Straight line through the readings up to ' + st.fitMax + ' V', color: '--s2', pts: [[0, fit.intercept], [xmax, fit.intercept + fit.slope * xmax]] });
      series.push({ name: 'The model, without noise', color: '--s3', dash: [3, 3], width: 1.5, pts: truth });
      ch.set({ x: { label: p === 2 ? '1 ÷ V² (V⁻²)' : '1 ÷ V (V⁻¹)', name: p === 2 ? '1/V²' : '1/V', min: 0, max: xmax }, y: { label: '1 ÷ Q (nC⁻¹)', min: y0 - pad, max: y1 + pad }, series: series, legendAlways: true,
        label: 'Jaffé plot: reciprocal of the charge collected against the reciprocal of the voltage', empty: 'Take readings at several voltages.' });
      BL.clear(logBox);
      logBox.appendChild(st.log.length ? table([['Reading', 1], ['Voltage', 1], ['Charge for 100 MU', 1], [p === 2 ? '1/V² (V⁻²)' : '1/V (V⁻¹)', 1], ['1/Q (nC⁻¹)', 1]], st.log.map((x, i) => [i + 1, x.v + ' V', fmt.fix(x.q, 4) + ' nC', fmt.sig(1 / Math.pow(x.v, p), 4), fmt.fix(1 / x.q, 6)]))
        : h('p', { class: 'small dim', text: 'No readings yet. Take at least four, spread over the voltages, and repeat the ones you will rely on.' }));
      BL.clear(out);
      const tru = 1 / efficiency(c, beam, 300).total, m300 = meanAt(300), m150 = meanAt(150), m100 = meanAt(100), rows = [];
      const line = (name, v) => rows.push([name, isFinite(v) ? fmt.fix(v, 4) : '–', isFinite(v) ? pm(100 * (v / tru - 1), 2) + '%' : '']);
      line('Jaffé plot: intercept ÷ reading at 300 V', fit && isFinite(m300) ? fit.qsat / m300 : NaN);
      if (st.beam === 'cont') line('Two voltages, 300 and 150 V, continuous-beam formula (TG-51)', isFinite(m300) && isFinite(m150) ? twoVoltageContinuous(m300, m150, 300, 150) : NaN);
      line('Two voltages, 300 and 150 V, linear formula for pulsed beams (TG-51)', isFinite(m300) && isFinite(m150) ? twoVoltagePulsed(m300, m150, 300, 150) : NaN);
      if (st.beam !== 'cont') {
        line('Two voltages, 300 and 150 V, quadratic (TRS-398, ' + (st.beam === 'scanned' ? 'pulsed-scanned' : 'pulsed') + ')', isFinite(m300) && isFinite(m150) ? twoVoltageQuadratic(m300, m150, 2, st.beam === 'scanned') : NaN);
        line('Two voltages, 300 and 100 V, quadratic (TRS-398)', isFinite(m300) && isFinite(m100) ? twoVoltageQuadratic(m300, m100, 3, st.beam === 'scanned') : NaN);
        line('Two voltages, 300 and 150 V, Boag’s formula solved exactly', isFinite(m300) && isFinite(m150) ? twoVoltageBoag(m300, m150, 300, 150) : NaN);
      }
      out.appendChild(table([['Recombination correction at 300 V', 0], ['Value', 1], ['Against the model', 1]], rows.concat([['The model’s true value', fmt.fix(tru, 4), '']])));
      const u = efficiency(c, beam, 300).u;
      out.appendChild(small(tru > 1.05 ? 'The correction is above 1.05. TG-51 says to use another chamber here, and the linear two-voltage formula is no longer safe: Boag’s curve is not a straight line when u is large (u = ' + fmt.sig(u, 2) + ' at 300 V).'
        : 'Readings carry 0.03% noise (one standard deviation), so a two-voltage answer from single readings scatters by about ±0.05%. Repeat and use means.'));
    };
    beamControls(row, st, redo, update);
    row.appendChild(pick('det-jf-max', 'Fit the readings up to', [[200, '200 V'], [300, '300 V'], [400, '400 V'], [600, '600 V']], st.fitMax, v => { st.fitMax = +v; save(); update(); }));
    box.appendChild(row);
    box.appendChild(h('div', { class: 'screen' }, h('div', { class: 'screen-bar' }, h('span', { class: 'lamp' }, h('i'), 'Electrometer'), h('span', { text: 'Deliver 100 MU with the chamber at' })),
      h('div', { style: 'padding:12px;display:flex;flex-wrap:wrap;gap:8px;align-items:center' }, VOLTS.map(v => button('det-jf-v' + v, v + ' V', () => take(v))), button('det-jf-all', 'One at every voltage', () => { VOLTS.forEach(v => { const e = efficiency(CHAMBERS[st.chamber], beamOf(st), v); st.log.push({ v: v, q: qsat() * e.total * (1 + 0.0003 * live.gauss()) }); }); save(); update(); }, 'primary'),
        button('det-jf-clear', 'Clear the log', () => { st.log = []; save(); update(); }, 'quiet small'))));
    box.appendChild(h('div', { class: 'split even' }, h('div', { class: 'stack' }, panel('Jaffé plot', [ch.el]), panel('Electrometer log', [logBox])), h('div', { class: 'stack' }, panel('What each method gives', [out]),
      panel('How to read it', [prose(
        'Near saturation, 1 ÷ Q is a straight line against 1 ÷ V for a pulsed beam (against 1 ÷ V² for general recombination in a continuous beam). The intercept at infinite voltage is 1 ÷ Q<sub>sat</sub>, and the correction at the operating voltage is Q<sub>sat</sub> ÷ Q.',
        'The <b>two-voltage method</b> is that line drawn through only two points. TG-51 prints P<sub>ion</sub> = (1 − V<sub>H</sub>/V<sub>L</sub>) ÷ (M<sub>H</sub>/M<sub>L</sub> − V<sub>H</sub>/V<sub>L</sub>) for pulsed beams and the same with the voltage ratio squared for continuous beams; TRS-398 prints k<sub>s</sub> = a<sub>0</sub> + a<sub>1</sub>(M<sub>1</sub>/M<sub>2</sub>) + a<sub>2</sub>(M<sub>1</sub>/M<sub>2</sub>)² with tabulated coefficients.',
        '<b>Where it fails.</b> (1) High dose per pulse: try 30 mGy. The curve bends and the linear formula under-corrects. (2) Flattening-filter-free beams: the dose per pulse is two to five times higher, the correction can pass 1%, and the line should be confirmed with a full plot for each chamber type before two voltages are trusted. (3) Charge multiplication: try the small-volume chamber and include 400 to 600 V in the fit. The high-voltage points fall below the line and the intercept is wrong, so the operating voltage and both voltages of the two-voltage method must lie on the straight part. (4) A continuous beam analysed with the pulsed formula, or the reverse.'),
        small('The two-voltage formulae are as printed in TG-51 (Eqs. 11 and 12) and TRS-398 (2000 edition, Table 9), as recorded in this project’s reference checks (read from the printed documents on 1 December 2026). TG-51 uses 22 °C and 101.33 kPa as its reference; TRS-398 uses 20 °C and 101.3 kPa, as this page does.')]))));
    update();
  }

  const POLS = { farmer: ['Farmer-type chamber, 6 MV photons at 10 cm', 0.0005, 'farmer'], ppe: ['Plane-parallel chamber, 6 MeV electrons at the reference depth', 0.004, 'pp'], ppb: ['Plane-parallel chamber in the build-up region of a photon beam', 0.025, 'pp'], small: ['Small-volume chamber in a 1 cm field', 0.006, 'small'] };
  const LEAKS = { good: ['Settled and clean', 5e-15], warm: ['Two minutes after connecting the bias', 2e-13], damp: ['Damp or dirty connector', 2e-12] };
  function ionPol(box) {
    const st = S.ion, polOut = h('div', { class: 'stack' }), leakOut = h('div', { class: 'stack' }), stemOut = h('div', { class: 'stack' }), lk = chart({ aspect: 0.5, maxH: 260 });
    let leakRead = null, stem = {};
    const comp = () => POLS[st.pol][1] + 0.0002 * st.cable;                     // the charge that does not change sign with the bias, as a fraction of the signal
    const q0 = () => chargePerGrayAir(CHAMBERS[POLS[st.pol][2]].vol) / SPR * 0.66 * 1e9;
    const drawPol = () => {
      BL.clear(polOut);
      const mp = st.polLog.filter(x => x.s > 0).map(x => x.q), mn = st.polLog.filter(x => x.s < 0).map(x => x.q);
      polOut.appendChild(st.polLog.length ? table([['Reading', 1], ['Bias', 1], ['Charge for 100 MU', 1]], st.polLog.map((x, i) => [i + 1, (x.s > 0 ? '+' : '−') + '300 V', (x.q > 0 ? '+' : '−') + fmt.fix(Math.abs(x.q), 4) + ' nC'])) : h('p', { class: 'small dim', text: 'Take readings at both polarities. Wait for the chamber to settle after each change of polarity (the simulated chamber settles at once).' }));
      const inp = h('input', { class: 'input num', type: 'text', inputmode: 'decimal', id: 'det-pol-ans', autocomplete: 'off', style: 'max-width:130px' });
      inp.value = st.polAns || '';
      inp.addEventListener('change', () => { st.polAns = inp.value; save(); });
      const res = h('span');
      polOut.appendChild(h('div', { class: 'row', style: 'align-items:flex-end' }, h('div', { class: 'field' }, h('label', { 'for': 'det-pol-ans', html: 'Your P<sub>pol</sub> for routine use at +300 V' }), inp), button('det-pol-check', 'Check', () => {
        if (!mp.length || !mn.length) { BL.toast('Take a reading at each polarity first.'); return; }
        const want = kPol398(mean(mp), mean(mn), mean(mp)), v = parseFloat(String(inp.value).replace(',', '.'));
        BL.clear(res); res.appendChild(h('span', { class: 'chip ' + (Math.abs(v - want) < 0.0006 ? 'good' : 'bad'), text: Math.abs(v - want) < 0.0006 ? 'agrees' : 'check again' }));
        res.appendChild(h('span', { class: 'small muted', text: ' From your readings: ' + fmt.fix(want, 4) + '. With signed readings TG-51 gives ' + fmt.fix(pPolTG51(mean(mp), mean(mn), mean(mp)), 4) + '.' }));
      }, 'primary'), res));
    };
    const drawLeak = () => {
      const I = LEAKS[st.leak][1], vols = logSpace(0.005, 1, 40), sig = v => chargePerGrayAir(v) / SPR * 0.1;       // A at 6 Gy/min
      lk.set({ x: { label: 'Cavity volume (cm³)', name: 'Volume', unit: 'cm³', log: true, min: 0.005, max: 1 }, y: { label: 'Leakage ÷ signal at 6 Gy/min (%)', unit: '%', log: true, decades: 5 },
        series: [{ name: 'This leakage current', color: '--s1', pts: vols.map(v => [v, 100 * I / sig(v)]) }, { name: '0.1% of the signal', color: '--s2', dash: [5, 3], pts: [[0.005, 0.1], [1, 0.1]] }], legendAlways: true, label: 'Leakage as a percentage of the signal against cavity volume' });
      BL.clear(leakOut);
      if (leakRead !== null) leakOut.appendChild(outs([['Charge in 60 s, beam off', fmt.sig(leakRead * 1e12, 3), 'pC'], ['Leakage current', fmt.sig(leakRead / 60 * 1e15, 3), 'fA'], ['Signal current, this chamber', fmt.sig(sig(CHAMBERS[st.chamber].vol) * 1e12, 3), 'pA'], ['Leakage ÷ signal', fmt.sig(100 * leakRead / 60 / sig(CHAMBERS[st.chamber].vol), 2), '%']]));
      else leakOut.appendChild(h('p', { class: 'small dim', text: 'Collect charge for 60 s with the beam off.' }));
    };
    const drawStem = () => {
      BL.clear(stemOut);
      if (stem.long && stem.short) stemOut.appendChild(outs([['Stem along the 25 cm side', fmt.fix(stem.long, 4), 'nC'], ['Stem along the 5 cm side', fmt.fix(stem.short, 4), 'nC'], ['Ratio', fmt.fix(stem.long / stem.short, 4)], ['Extra signal per cm of stem', fmt.fix(100 * (stem.long / stem.short - 1) / 10, 3), '%']]));
      else stemOut.appendChild(h('p', { class: 'small dim', text: 'Take both readings.' }));
    };
    const takePol = s => { const q = q0(); st.polLog.push({ s: s, q: (s * q + comp() * q) * (1 + 0.0003 * live.gauss()) }); save(); drawPol(); };
    box.appendChild(panel('Polarity', [h('div', { class: 'row', style: 'align-items:flex-end' },
      pick('det-pol-case', 'Chamber and beam', Object.keys(POLS).map(k => [k, POLS[k][0]]), st.pol, v => { st.pol = v; st.polLog = []; save(); drawPol(); }),
      numBox('det-pol-cable', 'Cable lying in the beam', st.cable, { min: 0, max: 40, step: 1, unit: 'cm' }, v => { st.cable = v; st.polLog = []; save(); drawPol(); }),
      button('det-pol-pos', 'Read at +300 V', () => takePol(1)), button('det-pol-neg', 'Read at −300 V', () => takePol(-1)), button('det-pol-clear', 'Clear', () => { st.polLog = []; save(); drawPol(); }, 'quiet small')), polOut,
      prose('The beam knocks electrons out of the collecting electrode, its stem and the cable, and stops others in them. That net current keeps its sign when the bias is reversed, while the ionisation current changes sign, so the two readings differ in size. The mean of the two magnitudes is the ionisation alone: P<sub>pol</sub> = (|M<sup>+</sup>| + |M<sup>−</sup>|) ÷ 2M, with M the reading at the polarity used routinely (TRS-398; TG-51 writes the same thing with signed readings).',
        'It is a fraction of a percent for a Farmer-type chamber in a photon beam and larger wherever the cavity signal is small compared with the charge stopped in the collector: plane-parallel chambers in low-energy electron beams and in the build-up region, small chambers in small fields, and any set-up with cable in the beam (typical sizes are used here).')]));
    box.appendChild(h('div', { class: 'split even' }, panel('Leakage', [h('div', { class: 'row', style: 'align-items:flex-end' },
      pick('det-leak-case', 'Condition', Object.keys(LEAKS).map(k => [k, LEAKS[k][0]]), st.leak, v => { st.leak = v; leakRead = null; save(); drawLeak(); }),
      pick('det-leak-chamber', 'Chamber', Object.keys(CHAMBERS).map(k => [k, CHAMBERS[k].name]), st.chamber, v => { st.chamber = v; save(); drawLeak(); }),
      button('det-leak-read', 'Collect for 60 s, beam off', () => { leakRead = LEAKS[st.leak][1] * 60 * (1 + 0.05 * live.gauss()); drawLeak(); })), leakOut, lk.el,
      small('Leakage is a current, so its share of the reading grows as the cavity, and with it the signal, gets smaller. A common acceptance level is 0.1% of the signal (typical). The currents offered here are illustrative.')]),
      panel('Stem and cable', [h('div', { class: 'row' }, button('det-stem-long', 'Read: 5 × 25 cm field, stem along the long side', () => { stem.long = 12.4 * (1 + 0.0004 * 12) * (1 + 0.0002 * live.gauss()); drawStem(); }),
        button('det-stem-short', 'Read: stem along the short side', () => { stem.short = 12.4 * (1 + 0.0004 * 2) * (1 + 0.0002 * live.gauss()); drawStem(); })), stemOut,
        prose('Radiation also makes signal in the stem and the cable: ionisation in small air gaps and charge driven through the insulator. The classic test turns a long narrow field so that first a long and then a short length of stem is irradiated with the cavity dose unchanged. The stem signal here is 0.04% per centimetre (illustrative). It matters most when the calibration and the measurement irradiate different lengths of stem, and in small fields where the cavity signal is small.')])));
    box.appendChild(limits('The polarity, leakage and stem figures are typical sizes chosen to show the method, not data for any chamber. Real chambers need time to settle after a change of bias, and their leakage changes after irradiation.'));
    drawPol(); drawLeak(); drawStem();
  }

  function ionKtp(box, redo) {
    const st = S.ion, out = h('div', { class: 'stack' }), ch = chart({ aspect: 0.5, maxH: 260 });
    let tRoom = 25, mins = 2;
    const update = () => {
      const k = kTP(st.T, st.P, 20, 101.325), vented = st.sealed === 'vented', q0 = 12.40, raw = vented ? q0 / k : q0, tau = 3;
      const tCav = m => st.T + (tRoom - st.T) * Math.exp(-m / tau);
      BL.clear(out);
      out.appendChild(outs([['Air density in an open cavity', fmt.fix(airDensity(st.T, st.P), 4), 'kg/m³'], ['k TP (to 20 °C, 101.325 kPa)', fmt.fix(k, 4)], ['Raw reading', fmt.fix(raw, 3), 'nC'], ['Reading × k TP', fmt.fix(raw * k, 3), 'nC'], ['Right answer', fmt.fix(q0, 3), 'nC'], ['Error if k TP is applied', pm(100 * (raw * k / q0 - 1), 2), '%']]));
      out.appendChild(small(vented ? 'A vented cavity holds whatever mass of air the room gives it, so the reading follows the air density and k<sub>TP</sub> = [(273.2 + T) ÷ (273.2 + T<sub>0</sub>)] × [P<sub>0</sub> ÷ P] puts it right.' : 'A sealed cavity holds a fixed mass of gas whatever the weather, so applying k<sub>TP</sub> would <b>introduce</b> the error shown. Sealed chambers (monitor chambers in some linacs, some well chambers and survey meters) are instead watched for slow leaks with a constancy source.'));
      ch.set({ x: { label: 'Minutes since the chamber went into the water', name: 'Time', unit: 'min', min: 0, max: 20 }, y: { label: 'Error from using the water temperature (%)', unit: '%', min: Math.min(-0.1, 100 * ((273.2 + st.T) / (273.2 + tRoom) - 1) * 1.1), max: Math.max(0.1, 100 * ((273.2 + st.T) / (273.2 + tRoom) - 1) * 1.1) },
        series: [{ name: 'Vented chamber', color: '--s1', pts: linSpace(0, 20, 81).map(m => [m, 100 * ((273.2 + st.T) / (273.2 + tCav(m)) - 1)]) }], marks: [{ x: mins, label: 'now' }], label: 'Temperature equilibrium error against time' });
    };
    box.appendChild(h('div', { class: 'row', style: 'align-items:flex-end' }, segf('det-ktp-type', 'Cavity', [['vented', 'Vented to the room'], ['sealed', 'Sealed']], st.sealed, v => { st.sealed = v; save(); redo(); }),
      slider('det-ktp-t', 'Water temperature', st.T, { min: 15, max: 30, step: 0.1, show: v => fmt.fix(v, 1) + ' °C' }, v => { st.T = v; save(); update(); }),
      slider('det-ktp-p', 'Pressure', st.P, { min: 80, max: 105, step: 0.05, show: v => fmt.fix(v, 2) + ' kPa' }, v => { st.P = v; save(); update(); }),
      slider('det-ktp-room', 'Where the chamber was stored', tRoom, { min: 15, max: 35, step: 0.5, show: v => fmt.fix(v, 1) + ' °C' }, v => { tRoom = v; update(); })));
    box.appendChild(h('div', { class: 'split even' }, panel('Temperature and pressure', [out]), panel('Waiting for the cavity to reach the water temperature', [ch.el, small('The cavity air takes minutes to reach the temperature of the water (a time constant of 3 minutes is used; typical). Measure the temperature of the water near the chamber, and wait. Pressure is the station pressure, not the sea-level figure from a weather report: 80 kPa is a clinic at about 2000 m.')])));
    box.appendChild(limits('Dry air as an ideal gas. Humidity changes the reading by a few tenths of a percent at most (typical) and is left out, as is the small effect of temperature on the chamber’s own dimensions.'));
    update();
  }

  function ionVol(box) {
    const st = S.ion, out = h('div', { class: 'stack' }), gout = h('div', { class: 'stack' }), ch = chart({ aspect: 0.5, maxH: 260 });
    let logR = 15, bias = 300, off = 1;
    const update = () => {
      const rho = airDensity(20, 101.325), m = rho * st.vol * 1e-6, qa = m / W_E, qw = qa / SPR;
      BL.clear(out);
      out.appendChild(h('ol', { class: 'prose small' }, [
        'Density of dry air at 20 °C and 101.325 kPa from the ideal gas law: ρ = PM ÷ RT = ' + fmt.fix(rho, 4) + ' kg m⁻³.',
        'Mass of air in ' + fmt.sig(st.vol, 3) + ' cm³: ' + fmt.sig(m * 1e6, 4) + ' mg.',
        'One gray to that air is ' + fmt.sig(m * 1e6, 4) + ' µJ. Each coulomb of ions costs W/e = 33.97 J, so the charge is m ÷ (W/e) = <b>' + fmt.fix(qa * 1e9, 2) + ' nC per gray to the air</b>.',
        'Dose to water is dose to air × the water-to-air stopping-power ratio (1.133 near cobalt-60, typical) × perturbation factors close to 1. So the chamber gives about <b>' + fmt.fix(qw * 1e9, 1) + ' nC per gray to water</b>, and N<sub>D,w</sub> ≈ ' + fmt.fix(1 / (qw * 1e9) * 100, 2) + ' cGy/nC.',
        'In reverse: a certificate value N<sub>D,w</sub> gives the effective volume V = (W/e) ÷ (ρ × 1.133 × N<sub>D,w</sub>). A calibration that drifts from this by several percent means the collecting volume is not what the drawing says.'].map(t => h('li', { html: t }))));
      const R = Math.pow(10, logR), iNo = bias / R, iG = off * 1e-3 / R, sig = chargePerGrayAir(st.vol) / SPR * 0.1, rs = logSpace(1e12, 1e17, 30);
      BL.clear(gout);
      gout.appendChild(outs([['Signal current at 6 Gy/min', fmt.sig(sig * 1e12, 3), 'pA'], ['Insulator current, no guard', fmt.sig(iNo * 1e15, 3), 'fA'], ['With a guard', fmt.sig(iG * 1e15, 3), 'fA'], ['No guard ÷ signal', fmt.sig(100 * iNo / sig, 2), '%']]));
      ch.set({ x: { label: 'Insulator resistance (Ω)', name: 'R', unit: 'Ω', log: true, min: 1e12, max: 1e17 }, y: { label: 'Insulator current ÷ signal (%)', unit: '%', log: true, decades: 9 },
        series: [{ name: 'No guard: the full bias across the insulator', color: '--s2', pts: rs.map(r => [r, 100 * bias / r / sig]) }, { name: 'Guarded: only the electrometer offset across it', color: '--s1', pts: rs.map(r => [r, 100 * off * 1e-3 / r / sig]) }], marks: [{ x: R, label: 'this insulator' }], legendAlways: true, label: 'Leakage through the insulator with and without a guard electrode' });
    };
    box.appendChild(h('div', { class: 'split even' }, panel('From the cavity volume to the calibration coefficient', [h('div', { class: 'row' }, numBox('det-vol-v', 'Cavity volume', st.vol, { min: 0.001, max: 1000, unit: 'cm³' }, v => { st.vol = v; save(); update(); })), out]),
      panel('The guard electrode', [h('div', { class: 'row' }, slider('det-guard-r', 'Insulator resistance', logR, { min: 12, max: 17, step: 0.1, show: v => '10^' + fmt.fix(v, 1) + ' Ω' }, v => { logR = v; update(); }),
        slider('det-guard-off', 'Electrometer input offset', off, { min: 0.1, max: 10, step: 0.1, show: v => fmt.fix(v, 1) + ' mV' }, v => { off = v; update(); })), gout, ch.el,
        prose('Without a guard, the insulator between the polarising electrode and the collector has the whole bias across it, and Ohm’s law gives the current that leaks into the measurement. A guard electrode held at the collector’s potential intercepts that current and returns it to the supply without passing through the electrometer; the insulator between guard and collector has only the electrometer’s input offset across it.',
          'The guard has two more jobs. It defines the collecting volume, because field lines from the guard end on the guard and not on the collector. In a plane-parallel chamber a wide guard ring also keeps electrons scattered in from the side wall out of the collecting volume, which is why well-guarded chambers need no in-scattering correction in electron beams.')])));
    box.appendChild(limits('The calibration coefficient of a real chamber also contains its wall, central-electrode and displacement corrections (a percent or two in all), so step 4 is an estimate. The guard calculation is Ohm’s law with one resistance; real insulators also store charge after irradiation.'));
    update();
  }
  BUILD.ion = box => experiments(box, 'ion', [['sat', 'Saturation'], ['jaffe', 'Jaffé plot and two voltages'], ['pol', 'Polarity, leakage, stem'], ['ktp', 'Temperature and pressure'], ['vol', 'Volume and guard'], ['own', 'Your own readings']],
    { sat: ionSat, jaffe: ionJaffe, pol: ionPol, ktp: ionKtp, vol: ionVol, own: ionOwn });

  // ====================================================================================================
  // more pure functions (added to BL.detectors)
  // ====================================================================================================
  const filmDoseFromX = (X, ch) => (1 - ch.a) * ch.C / (X - ch.a) - ch.C;
  const FILM_SETS = { a: [0, 1, 2, 4, 7, 10], b: [0, 0.25, 0.5, 1, 2, 3, 5, 7, 10], c: [0, 2, 5, 10] };
  // Scan a set of calibration pieces. Pixel values are relative to the scanner's reading of unexposed film; sigmaX is the
  // standard deviation of one scan (relative), and each piece is scanned `scans` times and averaged.
  function filmCalSim(doses, ch, rand, sigmaX, scans) {
    const n = scans || 1, X = doses.map(D => { let s = 0; for (let k = 0; k < n; k++) s += filmX(D, ch) * (1 + (sigmaX === undefined ? 0.004 : sigmaX) * rand.gauss()); return s / n; });
    return { doses: doses, X: X, od: X.map(x => -Math.log10(x)) };
  }
  function filmEstimate(Dtrue, doses, ch, nrep, seed, sigmaX, scans) {   // repeat the whole experiment: calibrate, then scan the unknown
    const r = rng(seed || 7), est = [];
    for (let k = 0; k < (nrep || 100); k++) {
      const c = filmCalSim(doses, ch, r, sigmaX, scans), f = fitRational(c.doses, c.X), xu = filmX(Dtrue, ch) * (1 + (sigmaX === undefined ? 0.004 : sigmaX) * r.gauss());
      est.push(f.dose(xu));
    }
    return { mean: mean(est), sd: sd(est), n: est.length };
  }
  const filmRelUnc = (D, ch, sigX) => (sigX || 0.004) / (Math.abs(ch.dX(D)) * D);        // relative standard uncertainty of dose from a scanner noise sigX on the pixel value (relative to unexposed film)
  function filmApparent(D, x, ch) { const od = filmNetOD(D, ch), X = filmX(D, ch) * filmLateral(x, od); return filmDoseFromX(X, ch); }
  function filmGrowthDose(D, hours, ch, g) { const od = filmNetOD(D, ch) * filmGrowth(hours, g), x = Math.pow(10, -od); return filmDoseFromX(x, ch); }
  const diodeEnergy = (E, tUm) => {      // response per unit dose to water relative to 1.25 MeV: aluminium stands in for silicon (Z 13 against 14); tungsten filter of tUm micrometres
    const al = E2 => muEnRatio('aluminium', E2), W = BL.B && BL.B.MATS && BL.B.MATS.find(m => m.key === 'tungsten'), f = E2 => (W && tUm > 0 ? Math.exp(-W.muRho(E2) * W.rho * tUm * 1e-4) : 1);
    return al(E) * f(E) / (al(1.25) * f(1.25));
  };
  const oslResidual = (tMin, o) => oslBleach(tMin, o);
  const OSLP = { slow: 0.08, deep: 0.01, tauFast: 15, tauSlow: 300 };      // illustrative: a fast and a slow component, and a deep trap that light does not empty
  const MOSFETS = { std: { name: 'Standard bias', s0: 1.0, vSat: 20000 }, hi: { name: 'High-sensitivity bias', s0: 3.0, vSat: 20000 } };    // mV per cGy and mV; illustrative
  const mosfetSlope = (cGy, s0, vSat) => s0 * Math.exp(-s0 * cGy / vSat);
  const mosfetDose = (mV, s0, vSat) => (mV < vSat ? -vSat / s0 * Math.log(1 - mV / vSat) : Infinity);
  const gelParams = { D: 1.5 };      // mm squared per hour, a typical order of magnitude for Fe3+ in a Fricke gel
  Object.assign(BL.detectors, { filmDoseFromX: filmDoseFromX, FILM_SETS: FILM_SETS, filmCalSim: filmCalSim, filmEstimate: filmEstimate, filmRelUnc: filmRelUnc, filmApparent: filmApparent,
    filmGrowthDose: filmGrowthDose, diodeEnergy: diodeEnergy, OSLP: OSLP, MOSFETS: MOSFETS, mosfetSlope: mosfetSlope, mosfetDose: mosfetDose });

  // ====================================================================================================
  // 2. Diodes
  // ====================================================================================================
  const WEDGE_LIST = [['none', 'Open'], ['w30', '30° wedge'], ['w60', '60° wedge']];
  function diodeChar(box, redo) {
    const st = S.diode, ch = chart({ aspect: 0.5, maxH: 320 }), out = h('div', { class: 'stack' }), WHAT = [['dose', 'Accumulated dose'], ['pulse', 'Dose per pulse'], ['temp', 'Temperature'], ['angle', 'Angle'], ['energy', 'Photon energy']];
    let tung = 100;
    const dn = DIODES.n, dp = DIODES.p;
    const update = () => {
      let spec, note;
      if (st.what === 'dose') {
        const xs = linSpace(0, 20, 60), pts = (d) => xs.map(x => [x, diodeDamage(x, d)]);
        spec = { x: { label: 'Accumulated dose (kGy)', name: 'Dose', unit: 'kGy', min: 0, max: 20 }, y: { label: 'Sensitivity relative to a new diode', min: 0, max: 1.05 },
          series: [{ name: 'n-type, not pre-irradiated', color: '--s1', pts: pts(dn) }, { name: 'p-type, pre-irradiated', color: '--s2', pts: pts(dp) }, { name: 'Your readings', color: '--s3', pts: crosses(st.log.map(l => [l.k, l.s]), 0.25, 0.012) }], legendAlways: true, label: 'Diode sensitivity against accumulated dose' };
        note = 'Radiation damage shortens the minority-carrier lifetime: 1/τ = 1/τ<sub>0</sub> + K·D, and the sensitivity follows the diffusion length, S ∝ √τ. A pre-irradiated p-type diode already carries most of the damage it will ever get, so it drifts far more slowly (typical; the dose constants here are illustrative). Even so, sensitivity is checked against a reference at least every few months and the calibration factor is renewed after a few percent of change.';
      } else if (st.what === 'pulse') {
        const xs = logSpace(0.01, 10, 60), f = d => xs.map(x => [x, diodePulse(x, d) / diodePulse(0, d)]);
        spec = { x: { label: 'Dose per pulse to the diode (mGy)', name: 'Dose per pulse', unit: 'mGy', log: true, min: 0.01, max: 10 }, y: { label: 'Sensitivity relative to a vanishing dose rate', min: 1 },
          series: [{ name: 'n-type', color: '--s1', pts: f(dn) }, { name: 'p-type, pre-irradiated', color: '--s2', pts: f(dp) }], marks: [{ x: 0.28, label: 'typical, flattened beam' }, { x: 1.2, label: 'FFF' }], legendAlways: true, label: 'Diode sensitivity against dose per pulse' };
        note = 'In the first part of the beam pulse the traps are empty and capture carriers; as excess carriers approach the doping level, recombination slows and the signal per gray rises (Shockley-Read-Hall). Dose per pulse changes with distance (inverse square), with wedges and with flattening-filter-free beams, so a diode calibrated at 100 cm over-reads at 80 cm. The size is typical, not measured.';
      } else if (st.what === 'temp') {
        const xs = linSpace(10, 40, 31), f = (d, k) => xs.map(x => [x, 1 + diodeTempCoeff(k, d) * (x - 22)]);
        spec = { x: { label: 'Diode temperature (°C)', name: 'T', unit: '°C', min: 10, max: 40 }, y: { label: 'Sensitivity relative to 22 °C' },
          series: [{ name: 'n-type, new (' + fmt.fix(100 * diodeTempCoeff(0, dn), 2) + ' % per K)', color: '--s1', pts: f(dn, 0) }, { name: 'n-type after ' + st.kGy + ' kGy (' + fmt.fix(100 * diodeTempCoeff(st.kGy, dn), 2) + ' % per K)', color: '--s2', pts: f(dn, st.kGy) }], legendAlways: true, label: 'Diode sensitivity against temperature' };
        note = 'A diode placed on the skin warms from room temperature to about 30 to 33 °C within minutes, so the reading creeps upward during the first minutes of use. The coefficient is about 0.1 % per kelvin for a new diode and larger after damage (typical): wait for the diode to settle, or calibrate it at skin temperature.';
      } else if (st.what === 'angle') {
        const xs = linSpace(-90, 90, 91), f = k => xs.map(x => [x, diodeAngle(x, k)]);
        spec = { x: { label: 'Angle of the beam to the diode axis (°)', name: 'Angle', unit: '°', min: -90, max: 90 }, y: { label: 'Response relative to the axis', min: 0.7, max: 1.02 },
          series: [{ name: 'Small build-up cap', color: '--s1', pts: f(0.06) }, { name: 'Wide, flat build-up cap', color: '--s2', pts: f(0.18) }], legendAlways: true, label: 'Diode response against beam angle' };
        note = 'Response falls off axis because the sensitive disc is thin and sits behind a build-up cap whose path length changes with angle, and because the packaging attenuates obliquely incident photons. A cosine-like fall-off is drawn here (typical size). Measure the correction for the angles you use, in the same set-up as the patient, on a phantom.';
      } else {
        const xs = logSpace(0.03, 6, 80), f = t => xs.map(x => [x, diodeEnergy(x, t)]);
        spec = { x: { label: 'Photon energy (MeV)', name: 'E', unit: 'MeV', log: true, min: 0.03, max: 6 }, y: { label: 'Dose to the detector ÷ dose to water, relative to 1.25 MeV', log: true },
          series: [{ name: 'Unshielded silicon (aluminium stands in)', color: '--s1', pts: f(0) }, { name: 'With a ' + tung + ' µm tungsten filter', color: '--s2', pts: f(tung) }], legendAlways: true, label: 'Diode energy response with and without a filter' };
        note = 'Silicon (Z = 14) absorbs low-energy photons, where the photoelectric effect dominates, far more strongly than water does, so an unshielded diode over-reads in the scatter that accompanies large fields and deep points. A high-Z filter around the die takes out the lowest energies and flattens the response in the main part of the spectrum, at the price of a thicker, more angle-dependent package: the <b>shielded</b> diode for photon dosimetry. Unshielded diodes suit small fields, where there is little low-energy scatter. Energy response here is from the program’s tabulated mass energy-absorption coefficients for aluminium and tungsten (an approximation to silicon and a real filter).';
      }
      ch.set(spec); BL.clear(out); out.appendChild(h('p', { class: 'small', html: note }));
    };
    const row = h('div', { class: 'row', style: 'align-items:flex-end' }, segf('det-diode-what', 'Vary', WHAT, st.what, v => { st.what = v; save(); redo(); }));
    if (st.what !== 'dose') row.appendChild(slider('det-diode-kgy', 'Accumulated dose of the diode', st.kGy, { min: 0, max: 20, step: 0.5, show: v => fmt.fix(v, 1) + ' kGy' }, v => { st.kGy = v; save(); update(); }));
    if (st.what === 'energy') row.appendChild(slider('det-diode-w', 'Tungsten filter', tung, { min: 0, max: 300, step: 10, show: v => v + ' µm' }, v => { tung = v; update(); }));
    box.appendChild(row);
    if (st.what === 'dose') {
      const k = () => st.log.length ? st.log[st.log.length - 1].k : 0;
      box.appendChild(h('div', { class: 'row' }, button('det-diode-irr', 'Irradiate by 1 kGy', () => { st.kGy = Math.min(20, k() + 1); st.log.push({ k: st.kGy, s: diodeDamage(st.kGy, dn) * (1 + 0.003 * live.gauss()) }); save(); update(); }),
        button('det-diode-new', 'New diode', () => { st.log = [{ k: 0, s: 1 + 0.003 * live.gauss() }]; st.kGy = 0; save(); update(); }, 'quiet small'),
        h('span', { class: 'small muted', text: 'Each press irradiates the n-type diode and then measures its sensitivity against a reference (0.3% noise).' })));
      if (!st.log.length) st.log.push({ k: 0, s: 1 });
    }
    box.appendChild(h('div', { class: 'split wide-side' }, panel('Response', [ch.el]), panel('Why', [out])));
    box.appendChild(panel('Two kinds of diode', [prose(
      '<b>n-type and p-type.</b> A radiotherapy diode is a silicon p–n junction used without bias. Photon beams make electron–hole pairs in the silicon; those made within a diffusion length of the junction are swept across it, giving a current of about 1000 times that of an ion chamber of the same volume, from a sensitive volume of well under 1 mm³. In an <b>n-type</b> diode (n-type bulk, p-type surface layer) the minority carriers are holes. Irradiation creates recombination centres in the bulk and the sensitivity falls quickly; the n-type is used for low-dose, short-life applications. A <b>p-type</b> diode (p-type bulk) has electrons as minority carriers, is pre-irradiated by the maker to saturate the damage, and shows less sensitivity change, a smaller dose-rate dependence and a lower leakage. It is the usual choice for radiotherapy in-vivo dosimetry and small fields. These are textbook generalities; individual designs differ.',
      'Diodes read dose to silicon, so they must be calibrated against a chamber at the reference set-up, and every condition that changes the energy spectrum, the dose per pulse, the angle or the temperature needs a correction factor. The next experiment measures those factors.'),
    limits('Dose constants, temperature coefficients and the angular and energy shapes are typical or illustrative. They show the form and the order of magnitude of each effect; they are not data for a particular diode.')]));
    update();
  }

  function diodeInvivo(box, redo) {
    const st = S.diode, out = h('div', { class: 'stack' }), logBox = h('div'), REF = { ssd: 100, fs: 10, wedge: 'none', angle: 0 };
    const c = { ssd: 100, fs: 10, wedge: 'none', angle: 0 }, PAT = { ssd: 90, fs: 15, wedge: 'w30', angle: 20 }, kG = 2;
    const isRef = r => r.ssd === REF.ssd && r.fs === REF.fs && r.wedge === REF.wedge && r.angle === REF.angle;
    const refMean = () => { const a = st.vlog.filter(isRef).map(r => r.reading / r.dose); return a.length ? mean(a) : NaN; };
    const cf = (key, val) => {                  // a factor measured with only one thing changed from the reference
      const N = refMean(); if (!isFinite(N)) return NaN;
      if (REF[key] === val) return 1;
      const rows = st.vlog.filter(r => r[key] === val && Object.keys(REF).every(k2 => k2 === key || r[k2] === REF[k2]));
      return rows.length ? N / mean(rows.map(r => r.reading / r.dose)) : NaN;
    };
    if (!st.vlog) st.vlog = [];
    const read = o => { const r = diodeSetup({ ssd: o.ssd, fs: o.fs, wedge: o.wedge, angle: o.angle, diode: 'p', kGy: kG, temp: 22 }); st.vlog.push({ ssd: o.ssd, fs: o.fs, wedge: o.wedge, angle: o.angle, dose: r.dose, reading: r.reading * (1 + 0.002 * live.gauss()) }); save(); update(); };
    const update = () => {
      BL.clear(logBox); BL.clear(out);
      logBox.appendChild(st.vlog.length ? table([['#', 1], ['SSD (cm)', 1], ['Field (cm)', 1], ['Wedge', 0], ['Angle (°)', 1], ['Dose at d<sub>max</sub> (cGy)', 1], ['Reading (nC)', 1], ['Reading per cGy', 1]].map(x => [x[0].replace(/<[^>]+>/g, ''), x[1]]),
        st.vlog.map((r, i) => [i + 1, r.ssd, r.fs, WEDGE_LIST.find(w => w[0] === r.wedge)[1], r.angle, fmt.fix(r.dose, 1), fmt.fix(r.reading, 2), fmt.fix(r.reading / r.dose, 4)])) : h('p', { class: 'small dim', text: 'No readings yet. First read the reference set-up two or three times.' }));
      const N = refMean();
      const fs = [['SSD', 'ssd', PAT.ssd], ['Field size', 'fs', PAT.fs], ['Wedge', 'wedge', PAT.wedge], ['Angle', 'angle', PAT.angle]].map(f => ({ n: f[0], k: f[1], v: f[2], cf: cf(f[1], f[2]) }));
      const tr = st.vlog.filter(r => r.ssd === PAT.ssd && r.fs === PAT.fs && r.wedge === PAT.wedge && r.angle === PAT.angle), prod = fs.reduce((p, f) => p * (isFinite(f.cf) ? f.cf : 1), 1), missing = fs.filter(f => !isFinite(f.cf));
      out.appendChild(table([['Factor', 0], ['Treatment value', 1], ['Correction factor', 1]], fs.map(f => [f.n, f.k === 'wedge' ? WEDGE_LIST.find(w => w[0] === f.v)[1] : String(f.v), isFinite(f.cf) ? fmt.fix(f.cf, 4) : 'not measured'])));
      if (isFinite(N)) out.appendChild(outs([['Calibration, reference', fmt.fix(N, 4), 'nC/cGy'], ['Product of the factors', fmt.fix(prod, 4), '']]));
      if (tr.length && isFinite(N)) {
        const t = tr[tr.length - 1], est = t.reading / N * prod, err = 100 * (est / t.dose - 1);
        out.appendChild(outs([['Dose planned at d<sub>max</sub>'.replace(/<[^>]+>/g, ''), fmt.fix(t.dose, 1), 'cGy'], ['Your diode estimate', fmt.fix(est, 1), 'cGy'], ['Difference', pm(err, 2), '%']]));
        out.appendChild(h('span', { class: 'chip ' + (Math.abs(err) <= 2 && !missing.length ? 'good' : Math.abs(err) <= 5 ? 'warn' : 'bad'), text: !missing.length && Math.abs(err) <= 2 ? 'within 2%: acceptable' : missing.length ? 'a factor is missing: measure it' : Math.abs(err) <= 5 ? 'within 5%: the usual action level' : 'outside 5%: investigate' }));
      } else out.appendChild(h('p', { class: 'small dim', text: 'The treatment is SSD ' + PAT.ssd + ' cm, ' + PAT.fs + ' × ' + PAT.fs + ' cm, 30° wedge, beam 20° off the diode axis. Measure the four factors, then read the diode in the treatment set-up.' }));
    };
    const cond = h('div', { class: 'row', style: 'align-items:flex-end' },
      numBox('det-iv-ssd', 'SSD', c.ssd, { min: 70, max: 120, step: 1, unit: 'cm' }, v => { c.ssd = v; }), numBox('det-iv-fs', 'Field side', c.fs, { min: 3, max: 30, step: 1, unit: 'cm' }, v => { c.fs = v; }),
      pick('det-iv-wedge', 'Wedge', WEDGE_LIST, c.wedge, v => { c.wedge = v; }), numBox('det-iv-angle', 'Beam angle to the diode axis', c.angle, { min: 0, max: 60, step: 5, unit: '°' }, v => { c.angle = v; }));
    box.appendChild(prose('A <b>p-type diode</b> (accumulated dose ' + kG + ' kGy) sits on the patient’s entrance surface and is read for 100 MU. Calibrate it at the reference set-up (SSD 100 cm, 10 × 10 cm, open, normal incidence), then change one condition at a time to find each correction factor, as a department does when it commissions a diode. The factor is (reading per cGy at the reference) ÷ (reading per cGy in the condition). Finally read the diode in the treatment set-up and apply the product of the factors.'));
    box.appendChild(h('div', { class: 'stack' }, cond, h('div', { class: 'row' }, button('det-iv-read', 'Read the diode (100 MU)', () => read(c), 'primary'), button('det-iv-ref', 'Read at the reference set-up', () => read(REF)),
      button('det-iv-pat', 'Read in the treatment set-up', () => read(PAT)), button('det-iv-clear', 'Clear', () => { st.vlog = []; save(); update(); }, 'quiet small'))));
    box.appendChild(h('div', { class: 'split even' }, panel('Readings', [logBox]), panel('Correction factors and the entrance dose', [out])));
    box.appendChild(panel('Notes', [prose('Entrance dose is the dose at the depth of maximum, inferred from a diode on the skin: reading ÷ calibration × the product of the factors, compared with the planned value. Many departments act at 5% for a single field (typical; follow your local protocol). Each factor is separate here; in practice the factors are not quite independent (wedge and field size together change the spectrum), which is one reason for the final check at the treatment set-up. The diode’s own sensitivity change with accumulated dose is renewed in a regular calibration.'),
      limits('The generic output factor, the wedge transmissions and the diode sensitivity changes are simple illustrative functions in this program, not any machine’s data, and the diode is assumed to have settled at skin temperature.')]));
    update();
  }
  BUILD.diode = box => experiments(box, 'diode', [['char', 'Characterise'], ['invivo', 'In-vivo correction factors']], { char: diodeChar, invivo: diodeInvivo });

  // ====================================================================================================
  // 3. TLD and OSL
  // ====================================================================================================
  const PRES = { none: ['No pre-heat', 0, 0], p100: ['100 °C for 10 min', 100, 600], p130: ['130 °C for 10 min', 130, 600], p160: ['160 °C for 10 min', 160, 600] };
  function tlGlow(box, redo) {
    const st = S.tl, ch = chart({ aspect: 0.5, maxH: 330 }), out = h('div', { class: 'stack' }), row = h('div', { class: 'row', style: 'align-items:flex-end' });
    const upd = () => {
      const pre = PRES[st.pre], o = { beta: st.beta, store: st.store * 86400, storeT: 20, preT: pre[1], preTime: pre[2] }, g = glowCurve(o), ref = glowCurve({ beta: st.beta }), top = Math.max.apply(null, ref.total), pk = tlPeaks();
      const lowSum = g.parts[0].map((v, i) => v + g.parts[1][i] + g.parts[2][i]), mainSum = g.parts[3].map((v, i) => v + g.parts[4][i]);
      ch.set({ x: { label: 'Chip temperature (°C)', name: 'T', unit: '°C', min: 20, max: 330 }, y: { label: 'Light, relative to the fresh curve at this heating rate', min: 0, max: 1.08 },
        series: [{ name: 'Glow curve', color: '--s1', width: 2.5, pts: g.T.map((t, i) => [t, g.total[i] / top]) }, { name: 'Peaks 1 to 3 (shallow traps)', color: '--s2', dash: [5, 3], pts: g.T.map((t, i) => [t, lowSum[i] / top]) },
          { name: 'Peaks 4 and 5 (dosimetry peaks)', color: '--s3', dash: [2, 3], pts: g.T.map((t, i) => [t, mainSum[i] / top]) }], legendAlways: true, label: 'TLD glow curve built from five first-order peaks' });
      BL.clear(out);
      out.appendChild(outs([['Highest point at', fmt.fix(g.peakT, 1), '°C'], ['Light in the whole read-out', fmt.pct(g.light / ref.light, 1), 'of fresh'], ['Light in peaks 4 and 5', fmt.pct(g.main / ref.main, 1), 'of fresh'], ['Share of light from peaks 4 and 5', fmt.pct(g.main / g.light, 1), '']]));
      const betas = [1, 2, 5, 10, 20];
      out.appendChild(table([['Heating rate (K/s)', 1], ['Peak 4 at (°C)', 1], ['Peak 5 at (°C)', 1]], betas.map(b => [b, fmt.fix(tlPeakTemp(pk[3].E, pk[3].s, b), 1), fmt.fix(tlPeakTemp(pk[4].E, pk[4].s, b), 1)])));
      out.appendChild(table([['Peak', 1], ['Trap depth E (eV)', 1], ['Frequency factor s (s⁻¹)', 1], ['Peak at 1 K/s (°C)', 1], ['Half-life at 20 °C', 1]], pk.map(p => [p.no, fmt.fix(p.E, 3), p.s.toExponential(2), p.tm, p.half < 86400 ? fmt.sig(p.half / 3600, 2) + ' h' : p.half < 3 * YEAR ? fmt.sig(p.half / 86400, 3) + ' d' : fmt.sig(p.half / YEAR, 3) + ' y'])));
    };
    row.appendChild(segf('det-tl-beta', 'Heating rate', [[1, '1 K/s'], [5, '5 K/s'], [10, '10 K/s']], st.beta, v => { st.beta = +v; save(); upd(); }));
    row.appendChild(numBox('det-tl-store', 'Storage between irradiation and read-out', st.store, { min: 0, max: 730, step: 1, unit: 'days at 20 °C' }, v => { st.store = v; save(); upd(); }));
    row.appendChild(pick('det-tl-pre', 'Pre-heat before the read-out', Object.keys(PRES).map(k => [k, PRES[k][0]]), st.pre, v => { st.pre = v; save(); upd(); }));
    box.appendChild(row);
    box.appendChild(h('div', { class: 'split wide-side' }, panel('Glow curve', [ch.el]), panel('Read-out', [out])));
    box.appendChild(panel('The model', [prose(
      'Ionising radiation lifts electrons into traps in the crystal. Heating the chip frees them at a rate p = s·exp(−E/kT), where E is the trap depth and s the attempt-to-escape frequency, and the freed charge recombines at luminescence centres and gives light. For <b>first-order kinetics</b> (no retrapping) the intensity during a linear heating ramp β is the Randall–Wilkins expression I(T) = n<sub>0</sub> s exp(−E/kT) exp[−(s/β)∫exp(−E/kT′)dT′]. Each trap gives one peak. Differentiating gives the peak condition βE/(kT<sub>m</sub>²) = s·exp(−E/kT<sub>m</sub>): a faster ramp leaves less time for escape, so the <b>peak moves to a higher temperature</b> (table).',
      'This page uses five peaks like those of LiF:Mg,Ti. Each peak’s E and s are solved from two typical figures: its temperature at 1 K/s and its half-life at 20 °C. The shallow peaks 1 to 3 fade in hours to months, which is why a TLD is <b>pre-heated</b> (or its read-out waits) to empty them before reading, and why storage time between irradiation and reading must be the same for calibration chips and measurement chips. Only the deep peaks 4 and 5 are stable enough to use for dosimetry. Try the pre-heats: 100 °C empties peaks 1 and 2 and takes some of peak 3, while a hotter pre-heat starts to empty peak 4 and then peak 5, so the temperature and time must be held exactly the same for every chip.',
      '<b>Annealing</b> before re-use empties all the traps. A typical LiF:Mg,Ti cycle is a high-temperature anneal (about 400 °C for an hour) followed by a lower one (about 100 °C for two hours), always the same, always at the same cooling rate, because the sensitivity depends on the thermal history (typical; follow the maker’s protocol).'),
    limits('Five first-order peaks with typical positions and illustrative half-lives and fractions (real peaks are narrower). Real glow curves also have second-order and general-order peaks, a heating-rate-dependent light yield (thermal quenching) and a background from heating the planchet. The peak heights here are in arbitrary units.')]));
    upd();
  }

  function tlBatch_(box, redo) {
    const st = S.tl; if (!st.batch) st.batch = { seed: 1 + Math.floor(live() * 1e6), calReads: [], calN: 0, meas: null, hidden: 0.8 + Math.round(live() * 30) / 10 };
    const b = st.batch, sens = tlBatch(b.seed, 12, 0.04), out = h('div', { class: 'stack' });
    const ch = chart({ aspect: 0.5, maxH: 260 });
    const rd = () => live;
    const update = () => {
      BL.clear(out);
      const rows = sens.map((s, i) => { const reads = b.calReads.map(r => r[i]), m = reads.length ? mean(reads) : NaN; return { i: i, m: m }; });
      if (b.calReads.length) {
        const ecc = tlEcc(rows.map(r => r.m)), N = mean(rows.map(r => r.m)) / 1.0;
        out.appendChild(outs([['Calibration irradiations', b.calReads.length, ''], ['Mean reading per gray', fmt.fix(N, 2), 'nC/Gy'], ['Spread of the chips, before the correction', fmt.pct(sd(rows.map(r => r.m)) / N, 2), '1 s.d.']]));
        out.appendChild(table([['Chip', 1], ['Mean reading (nC)', 1], ['Element correction coefficient', 1]], rows.map((r, i) => [i + 1, fmt.fix(r.m, 2), fmt.fix(ecc[i], 4)])));
        if (b.meas) {
          const raw = b.meas.map(v => v / N), cor = b.meas.map((v, i) => v * ecc[i] / N), m1 = mean(raw), m2 = mean(cor);
          out.appendChild(outs([['Dose, mean of uncorrected chips', fmt.fix(m1, 3), 'Gy'], ['Spread, uncorrected', fmt.pct(sd(raw) / m1, 2), ''], ['Dose, with the coefficients', fmt.fix(m2, 3), 'Gy'], ['Spread, corrected', fmt.pct(sd(cor) / m2, 2), '']]));
          out.appendChild(b.revealed ? h('p', { class: 'small', html: 'The unknown dose was <b>' + fmt.fix(b.hidden, 2) + ' Gy</b>; your corrected mean is ' + pm(100 * (m2 / b.hidden - 1), 2) + ' % from it.' })
            : h('p', { class: 'small' }, 'The unknown dose is hidden. ', button('det-tl-reveal', 'Reveal it', () => { b.revealed = true; save(); update(); }, 'quiet small')));
          ch.set({ x: { label: 'Chip number', name: 'Chip', min: 0, max: 13 }, y: { label: 'Dose estimated from one chip (Gy)' }, series: [{ name: 'Uncorrected', color: '--s2', pts: crosses(raw.map((v, i) => [i + 1 - 0.12, v]), 0.1, (Math.max.apply(null, raw) - Math.min.apply(null, raw)) * 0.06 || 0.01) },
            { name: 'With the coefficients', color: '--s1', pts: crosses(cor.map((v, i) => [i + 1 + 0.12, v]), 0.1, (Math.max.apply(null, raw) - Math.min.apply(null, raw)) * 0.06 || 0.01) }].concat(b.revealed ? [{ name: 'The true dose', color: '--s3', dash: [4, 3], pts: [[0, b.hidden], [13, b.hidden]] }] : []), legendAlways: true, label: 'Dose estimated from each TLD chip with and without element correction coefficients' });
        } else ch.set({ x: { label: '', min: 0, max: 1 }, y: { label: '' }, series: [], empty: 'Irradiate the batch to the unknown dose to see the effect of the coefficients.' });
      } else ch.set({ x: { label: '', min: 0, max: 1 }, y: { label: '' }, series: [], empty: 'Start with the calibration: irradiate all chips to 1.00 Gy.' });
    };
    box.appendChild(prose('A batch of twelve chips has a chip-to-chip spread in sensitivity of a few percent (typical, 4% here), and each reading has a random error of about 1.2%. The <b>element correction coefficient</b> of a chip is the batch mean reading divided by its own reading after the same dose; it needs several repeats to beat the reading noise. Then <b>batch calibration</b> gives nC per gray from the mean. Irradiate the whole batch to 1.00 Gy, read, repeat, then measure an unknown dose.'));
    box.appendChild(h('div', { class: 'row' }, button('det-tl-cal', 'Irradiate to 1.00 Gy, anneal and read', () => { const r = rd(); b.calN++; b.calReads.push(sens.map(s => tlRead(s, 1, r))); save(); update(); }, 'primary'),
      button('det-tl-meas', 'Irradiate to the unknown dose and read', () => { const r = rd(); b.meas = sens.map(s => tlRead(s, b.hidden, r)); save(); update(); }),
      button('det-tl-new', 'New batch', () => { st.batch = null; save(); redo(); }, 'quiet small')));
    box.appendChild(h('div', { class: 'split even' }, panel('Calibration and coefficients', [out]), panel('Dose from each chip', [ch.el])));
    box.appendChild(limits('Sensitivity spread and reading noise are typical sizes. Real chips also change sensitivity with the number of cycles, so coefficients are renewed on a schedule. Reading noise falls as 1/√n with the number of calibration repeats, so the corrected spread approaches the reading noise only after several.'));
    update();
  }

  function tlSupraExp(box) {
    const st = S.tl, ch = chart({ aspect: 0.5, maxH: 300 }), out = h('div', { class: 'stack' });
    let D = 10;
    const update = () => {
      const ds = logSpace(0.01, 1000, 70), at = x => tlSupra(x);
      ch.set({ x: { label: 'Dose (Gy)', name: 'Dose', unit: 'Gy', log: true, min: 0.01, max: 1000 }, y: { label: 'Response per gray, relative to low dose' }, series: [{ name: 'LiF-type chip (illustrative)', color: '--s1', pts: ds.map(x => [x, at(x) / at(1e-6)]) }], marks: [{ x: D, label: 'your dose' }], label: 'TLD supralinearity' });
      const f = at(D) / at(1e-6), tr = (D * f);
      BL.clear(out); out.appendChild(outs([['Response per gray at ' + fmt.sig(D, 3) + ' Gy', fmt.fix(f, 3), '× low-dose'], ['Dose read if calibrated linearly at low dose', fmt.sig(tr, 3), 'Gy'], ['Error', pm(100 * (f - 1), 1), '%']]));
    };
    box.appendChild(h('div', { class: 'row' }, slider('det-tl-sup', 'Dose', 1, { min: -2, max: 3, step: 0.05, show: v => fmt.sig(Math.pow(10, v), 3) + ' Gy' }, v => { D = Math.pow(10, v); update(); })));
    box.appendChild(h('div', { class: 'split even' }, panel('Dose response', [ch.el]), panel('A linear calibration', [out, h('p', { class: 'small', html: 'Over the range of radiotherapy fractions (up to a few gray) the chip is nearly linear, so batch calibration at about 1 to 2 Gy is enough. Above about 5 Gy the <b>supralinearity</b> grows: the response per gray rises (extra light because radiation-created defects add more luminescence centres), peaks at hundreds of gray and then falls as the crystal saturates and is damaged. The shape is illustrative. For doses beyond a few gray, calibrate with several doses and use a fitted curve, not a straight line.' })])));
    box.appendChild(limits('The supralinearity curve is an illustrative shape in the typical range, not a measured response.'));
    update();
  }

  function oslExp(box) {
    const st = S.tl; if (!st.osl) st.osl = { f: 0.3, D: 1, reads: [], bleach: 60, prevD: 2 };
    const o = st.osl, ch = chart({ aspect: 0.5, maxH: 280 }), out = h('div', { class: 'stack' }), bch = chart({ aspect: 0.5, maxH: 280 }), bout = h('div', { class: 'stack' });
    const sig = n => o.D * oslAfterReads(n, o.f / 100);
    const upd = () => {
      const ns = linSpace(0, 300, 61);
      ch.set({ x: { label: 'Number of read-outs', name: 'Reads', min: 0, max: Math.max(20, o.reads.length + 5) }, y: { label: 'Signal, relative to the first read-out' },
        series: [{ name: 'Model', color: '--s2', pts: linSpace(0, Math.max(20, o.reads.length + 5), 60).map(n => [n, oslAfterReads(n, o.f / 100)]) }, { name: 'Your read-outs', color: '--s1', pts: crosses(o.reads.map((v, i) => [i, v]), 0.2, 0.004) }], legendAlways: true, label: 'OSL signal against number of read-outs' });
      BL.clear(out);
      const n1 = Math.log(0.99) / Math.log(1 - o.f / 100);
      out.appendChild(outs([['Loss per read-out', fmt.fix(o.f, 2), '%'], ['Read-outs to lose 1%', fmt.sig(n1, 3), ''], ['Last read-out ÷ first', o.reads.length > 1 ? fmt.fix(o.reads[o.reads.length - 1] / o.reads[0], 4) : '–', '']]));
      const t = o.bleach, res = oslResidual(t, OSLP);
      bch.set({ x: { label: 'Bleaching time (min)', name: 'Time', unit: 'min', min: 0, max: 1000 }, y: { label: 'Signal left (fraction)', log: true, min: 0.005, max: 1 }, series: [{ name: 'Left after bleaching', color: '--s1', pts: linSpace(0, 1000, 120).map(m => [m, oslResidual(m, OSLP)]) }], marks: [{ x: t, label: 'now' }], label: 'OSL signal left against bleaching time' });
      BL.clear(bout);
      bout.appendChild(outs([['Signal left', fmt.pct(res, 2), ''], ['Left from a ' + fmt.sig(o.prevD, 2) + ' Gy exposure', fmt.fix(res * o.prevD * 100, 2), 'cGy'], ['Error on a following 0.5 Gy measurement', pm(100 * res * o.prevD / 0.5, 1), '%']]));
    };
    const rowA = h('div', { class: 'row', style: 'align-items:flex-end' }, slider('det-osl-f', 'Signal lost in each read-out', o.f, { min: 0.05, max: 2, step: 0.05, show: v => fmt.fix(v, 2) + ' %' }, v => { o.f = v; o.reads = []; save(); upd(); }),
      numBox('det-osl-d', 'Dose', o.D, { min: 0.01, max: 100, unit: 'Gy' }, v => { o.D = v; o.reads = []; save(); upd(); }),
      button('det-osl-read', 'Read out again', () => { const n = o.reads.length; o.reads.push(oslAfterReads(n, o.f / 100) * (1 + 0.004 * live.gauss())); save(); upd(); }, 'primary'), button('det-osl-clear', 'Clear', () => { o.reads = []; save(); upd(); }, 'quiet small'));
    const rowB = h('div', { class: 'row', style: 'align-items:flex-end' }, slider('det-osl-t', 'Bleaching time under a light source', o.bleach, { min: 0, max: 1000, step: 5, show: v => v + ' min' }, v => { o.bleach = v; save(); upd(); }),
      numBox('det-osl-prev', 'Previous dose', o.prevD, { min: 0.1, max: 100, unit: 'Gy' }, v => { o.prevD = v; save(); upd(); }));
    box.appendChild(prose('<b>Optically stimulated luminescence</b> (OSL) uses the same idea as TLD, but light, not heat, empties the traps. In carbon-doped aluminium oxide (Al<sub>2</sub>O<sub>3</sub>:C) a laser or LED stimulates the chip and the emitted blue light is counted. Because only a small fraction of the trapped charge is released in each read-out, the chip can be <b>read many times</b>; each read-out removes a little of the signal. A bright light bleaches the rest so that the chip can be used again.'));
    box.appendChild(rowA);
    box.appendChild(h('div', { class: 'split even' }, panel('Depletion with each read-out', [ch.el]), panel('What it costs', [out, h('p', { class: 'small', text: 'Correct for the loss if you read the same chip many times, or compare chips read the same number of times. The depletion per read-out depends on the reader (typical order: a tenth to a few tenths of a percent).' })])));
    box.appendChild(rowB);
    box.appendChild(h('div', { class: 'split even' }, panel('Bleaching', [bch.el]), panel('Re-use', [bout, h('p', { class: 'small', text: 'Bleaching has a fast and a slow component and leaves a small residual from deep traps (illustrative). A chip that is re-used without bleaching, or bleached too briefly, carries a ghost of its last dose into the next measurement; measure the residual of each batch after the bleaching protocol you use.' })])));
    box.appendChild(limits('One fast and one slow bleaching component, and a fixed deep-trap residual, are drawn to show the method; they are not data for a dosimeter. Real chips also change sensitivity with accumulated dose and fade slightly in the first minutes after irradiation.'));
    upd();
  }
  BUILD.tl = box => experiments(box, 'tl', [['glow', 'Glow curve'], ['batch', 'Batch calibration'], ['supra', 'Supralinearity'], ['osl', 'OSL'], ['own', 'Your own chips']], { glow: tlGlow, batch: tlBatch_, supra: tlSupraExp, osl: oslExp, own: tlOwn });


  // ====================================================================================================
  // 4. Film
  // ====================================================================================================
  const CHANNELS = [['red', 'Red'], ['green', 'Green'], ['blue', 'Blue']];
  function filmCal(box, redo) {
    const st = S.film; if (!st.cal) st.cal = { rows: [], scans: 1 };
    const cal = st.cal, ch = chart({ aspect: 0.5, maxH: 330 }), out = h('div', { class: 'stack' }), CH = FILM[st.ch], row = h('div', { class: 'row', style: 'align-items:flex-end' });
    const doses = FILM_SETS[st.set];
    let show = false;
    const run = () => { const c = filmCalSim(doses, CH, live, 0.004, cal.scans); cal.rows = doses.map((D, i) => ({ D: D, X: c.X[i] })); save(); update(); W3.step('det-film', 0); };
    const update = () => {
      BL.clear(out);
      const rows = cal.rows, x0 = rows.length ? rows[0].X : 1, D = rows.map(r => r.D), X = rows.map(r => r.X / x0), od = X.map(x => -Math.log10(x));
      const ds = linSpace(0, 12, 100), series = [];
      if (rows.length) series.push({ name: 'Pieces you scanned', color: '--s1', pts: crosses(D.map((d, i) => [d, od[i]]), 0.15, 0.006) });
      let fit = null;
      if (rows.length >= 4) {
        if (st.fit === 'rational') { fit = fitRational(D, X); series.push({ name: 'Rational fit', color: '--s2', pts: ds.map(d => [d, -Math.log10(fit.a + fit.b / (d - fit.c))]) }); }
        else { const f = fitPower(od, D); fit = f; const o2 = linSpace(0, Math.max.apply(null, od) * 1.05, 120).map(v => [f.dose(v), v]); series.push({ name: 'Power-law fit of dose on net OD', color: '--s2', pts: o2 }); }
      }
      if (show) series.push({ name: 'The film’s true response', color: '--s3', dash: [4, 3], pts: ds.map(d => [d, filmNetOD(d, CH)]) });
      ch.set({ x: { label: 'Dose (Gy)', name: 'Dose', unit: 'Gy', min: 0, max: 12 }, y: { label: 'Net optical density, ' + CH.name.toLowerCase() + ' channel', min: 0 }, series: series, legendAlways: true, label: 'Radiochromic film calibration', empty: 'Press Expose and scan to make a calibration.' });
      if (fit && rows.length >= 4) {
        const res = rows.map((r, i) => (fit.dose(X[i]) - D[i]));
        if (st.fit === 'rational') out.appendChild(outs([['a', fmt.fix(fit.a, 4), ''], ['b', fmt.fix(fit.b, 4), 'Gy'], ['c', fmt.fix(fit.c, 3), 'Gy'], ['Residual, rms', fmt.fix(Math.sqrt(res.reduce((s, v) => s + v * v, 0) / Math.max(1, rows.length - 3)), 3), 'Gy']]));
        else out.appendChild(outs([['p', fmt.fix(fit.p, 3), 'Gy'], ['q', fmt.fix(fit.q, 3), 'Gy'], ['n', fmt.fix(fit.n, 3), ''], ['Residual, rms', fmt.fix(fit.rms, 3), 'Gy']]));
        out.appendChild(table([['Dose (Gy)', 1], ['Pixel value', 1], ['Net OD', 1], ['Dose from fit (Gy)', 1], ['Residual (Gy)', 1]], rows.map((r, i) => [fmt.fix(D[i], 2), fmt.fix(X[i], 4), fmt.fix(od[i], 4), fmt.fix(fit.dose(st.fit === 'rational' ? X[i] : od[i]), 3), pm(st.fit === 'rational' ? res[i] : fit.dose(od[i]) - D[i], 3)])));
        if (show && st.fit === 'rational') out.appendChild(h('p', { class: 'small', html: 'Generating values: a = ' + fmt.fix(CH.a, 3) + ', b = (1 − a) C = ' + fmt.fix((1 - CH.a) * CH.C, 3) + ' Gy, c = −C = ' + fmt.fix(-CH.C, 2) + ' Gy.' }));
      } else out.appendChild(h('p', { class: 'small dim', text: rows.length ? 'Four or more points are needed for a fit.' : 'Expose a set of film pieces to known doses, scan them, and fit the response.' }));
    };
    row.appendChild(segf('det-film-ch', 'Channel', CHANNELS, st.ch, v => { st.ch = v; cal.rows = []; save(); redo(); }));
    row.appendChild(segf('det-film-set', 'Calibration pieces', [['c', '4 doses'], ['a', '6 doses'], ['b', '9 doses']], st.set, v => { st.set = v; cal.rows = []; save(); redo(); }));
    row.appendChild(segf('det-film-scans', 'Scans per piece', [[1, '1'], [3, '3']], cal.scans, v => { cal.scans = +v; cal.rows = []; save(); redo(); }));
    row.appendChild(segf('det-film-fit', 'Fit', [['rational', 'Rational'], ['power', 'Power law']], st.fit, v => { st.fit = v; save(); update(); }));
    box.appendChild(prose('Radiochromic film darkens when a dye polymerises, without processing. A scanner measures the transmitted light in three colour channels; the <b>net optical density</b> is netOD = −log<sub>10</sub>(X ÷ X<sub>0</sub>), the logarithm of the pixel value of unexposed film over that of the exposed piece. Expose pieces to known doses (here 6 MV photons), scan, fit a response curve, then use the curve to turn the pixel values of an unknown film into dose.'));
    box.appendChild(row);
    box.appendChild(h('div', { class: 'row' }, button('det-film-run', 'Expose and scan the pieces', run, 'primary'), h('label', { class: 'check' }, h('input', { type: 'checkbox', id: 'det-film-show', on: { change: ev => { show = !!ev.target.checked; update(); } } }), 'Show the true response')));
    box.appendChild(h('div', { class: 'split wide-side' }, panel('Calibration curve', [ch.el]), panel('Fit', [out])));
    box.appendChild(panel('The fit', [prose('<b>Rational:</b> X = a + b ÷ (D − c), a three-parameter curve that is exactly the form generated here and often used for scanner pixel values (the fit is linear in a and b for a given c, so only c is searched). <b>Power law:</b> D = p·netOD + q·netOD<sup>n</sup>, the dose as a function of net OD. Either can follow the curve over the pieces; the test of a calibration is the residual at doses <i>between</i> the points, and extrapolation beyond the highest piece is not allowed. More pieces and repeated scans reduce the uncertainty of the fit. Four points for a three-parameter curve leave one degree of freedom: do not trust it.'),
      limits('The three channels’ response parameters (a, C) are illustrative: they give a red channel that is steep at low dose, a green that spans the middle, and a blue that is useful at high dose. Scan noise is 0.4% of the pixel value per scan, with no film non-uniformity or lateral artefact (see the other experiments).')]));
    update();
  }

  function filmChan(box) {
    const ch = chart({ aspect: 0.5, maxH: 300 }), ch2 = chart({ aspect: 0.5, maxH: 300 }), out = h('div', { class: 'stack' });
    let sig = 0.004, lim = 3;
    const ds = logSpace(0.1, 50, 80), cols = { red: '--s1', green: '--s3', blue: '--s4' };
    const update = () => {
      ch.set({ x: { label: 'Dose (Gy)', name: 'Dose', unit: 'Gy', log: true, min: 0.1, max: 50 }, y: { label: 'Net optical density', log: true, decades: 3 }, series: CHANNELS.map(c => ({ name: c[1], color: cols[c[0]], dash: c[0] === 'green' ? [5, 3] : c[0] === 'blue' ? [2, 3] : undefined, pts: ds.map(d => [d, filmNetOD(d, FILM[c[0]])]) })), legendAlways: true, label: 'Net optical density against dose in three colour channels' });
      ch2.set({ x: { label: 'Dose (Gy)', name: 'Dose', unit: 'Gy', log: true, min: 0.1, max: 50 }, y: { label: 'Dose uncertainty from scanner noise (%)', log: true, min: 0.1, max: 100 }, series: CHANNELS.map(c => ({ name: c[1], color: cols[c[0]], dash: c[0] === 'green' ? [5, 3] : c[0] === 'blue' ? [2, 3] : undefined, pts: ds.map(d => [d, 100 * filmRelUnc(d, FILM[c[0]], sig)]) })).concat([{ name: lim + '%', color: '--ink-3', dash: [1, 3], pts: [[0.1, lim], [50, lim]] }]), legendAlways: true, label: 'Relative dose uncertainty against dose in three channels' });
      BL.clear(out);
      out.appendChild(table([['Channel', 0], ['Dose range under ' + lim + '% (Gy)', 1]], CHANNELS.map(c => {
        const ok = ds.filter(d => 100 * filmRelUnc(d, FILM[c[0]], sig) <= lim);
        return [c[1], ok.length ? fmt.sig(ok[0], 2) + ' to ' + (ok[ok.length - 1] >= 49.9 ? 'beyond 50' : fmt.sig(ok[ok.length - 1], 2)) : 'none'];
      })));
    };
    box.appendChild(prose('Each channel responds to a different range of dose because the dye’s absorption spectrum differs from one colour to the next. The curve that matters is not the net OD but the <b>dose resolution</b>: the dose uncertainty that a given noise σ in the pixel value produces, δD ÷ D = σ ÷ (D · |dX/dD|), with X the pixel value relative to unexposed film. Red is steep at low dose and saturates; blue is nearly blind at low dose but still responds at tens of gray. Real film dosimetry compares the channels as a check (consistency between channels is a test of a good scan), and may use all three to separate dose from film-thickness variation.'));
    box.appendChild(h('div', { class: 'row' }, slider('det-film-sig', 'Scanner noise in the pixel value (one s.d.)', 0.004, { min: 0.001, max: 0.01, step: 0.0005, show: v => fmt.fix(100 * v, 2) + ' %' }, v => { sig = v; update(); }), slider('det-film-lim', 'Acceptable dose uncertainty', 3, { min: 1, max: 10, step: 0.5, show: v => v + ' %' }, v => { lim = v; update(); })));
    box.appendChild(h('div', { class: 'split even' }, panel('Response of the three channels', [ch.el]), panel('Dose resolution', [ch2.el])));
    box.appendChild(panel('Usable ranges', [out, limits('The curves are illustrative, with the red channel useful from a fraction of a gray to a few gray, green to about 10 Gy and blue from roughly 10 Gy upward, the pattern of typical radiochromic film. Use the film maker’s stated range and your own calibration.')]));
    update();
  }

  function filmLat(box) {
    const ch = chart({ aspect: 0.5, maxH: 300 }), out = h('div', { class: 'stack' });
    let x = 8, same = false, D = 2;
    const update = () => {
      const CH = FILM.red, xs = linSpace(-12, 12, 49), err = (d, p) => 100 * (filmApparent(d, p, CH) / d - 1);
      ch.set({ x: { label: 'Position across the scanner glass (cm from the centre)', name: 'x', unit: 'cm', min: -12, max: 12 }, y: { label: 'Error in dose, red channel (%)' },
        series: [1, 3, 8].map((d, i) => ({ name: d + ' Gy', color: ['--s1', '--s2', '--s3'][i], dash: i === 1 ? [5, 3] : i === 2 ? [2, 3] : undefined, pts: xs.map(p => [p, err(d, p)]) })), marks: [{ x: x, label: 'the film' }], legendAlways: true, label: 'Apparent dose error against lateral position on the scanner' });
      BL.clear(out);
      const e = same ? 0 : err(D, x);
      out.appendChild(outs([['Dose delivered', fmt.fix(D, 2), 'Gy'], ['Dose read', fmt.fix(D * (1 + e / 100), 3), 'Gy'], ['Error', pm(e, 2), '%']]));
      out.appendChild(h('p', { class: 'small', text: same ? 'The calibration pieces were scanned in the same place as the film, so the lateral response cancels.' : 'The film is read against a calibration made with pieces at the centre of the glass.' }));
    };
    box.appendChild(prose('A flatbed scanner does not collect the same amount of light across its glass: the light is scattered by the film and the lamp, and by the dye, differently for rays leaving at an angle from the lamp and the sensor line. The <b>lateral response artefact</b> lowers the apparent pixel value away from the centre, and more so for dark (high-dose) film. A film placed 8 cm off centre can read several percent wrong when calibrated with pieces on the centre line. The remedies are procedural: place the film always in the same orientation and position, calibrate with strips in the same lateral position, or apply a measured correction map.'));
    box.appendChild(h('div', { class: 'row', style: 'align-items:flex-end' }, slider('det-flat-x', 'Position of the film', x, { min: -12, max: 12, step: 1, show: v => v + ' cm' }, v => { x = v; update(); }),
      numBox('det-flat-d', 'Dose', D, { min: 0.2, max: 10, unit: 'Gy' }, v => { D = v; update(); }),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', id: 'det-flat-same', on: { change: ev => { same = !!ev.target.checked; update(); } } }), 'Calibrate at the same position')));
    box.appendChild(h('div', { class: 'split even' }, panel('Error across the scanner', [ch.el]), panel('At this position', [out])));
    box.appendChild(limits('A smooth quadratic in position, growing with net OD, is drawn to show the pattern (an illustrative amplitude of a few percent at the edge for 8 Gy). Real maps depend on the scanner and the film and must be measured.'));
    update();
  }

  function filmGrow(box) {
    const ch = chart({ aspect: 0.5, maxH: 300 }), out = h('div', { class: 'stack' });
    let t = 2, D = 2, g = 0.02;
    const update = () => {
      const hs = logSpace(0.25, 96, 60), CH = FILM.red, err = (d, hh) => 100 * (filmGrowthDose(d, hh, CH, g) / d - 1);
      ch.set({ x: { label: 'Time between exposure and scan (hours)', name: 'Wait', unit: 'h', log: true, min: 0.25, max: 96 }, y: { label: 'Error in dose if calibrated at 24 h (%)' },
        series: [1, 5].map((d, i) => ({ name: d + ' Gy', color: i ? '--s2' : '--s1', dash: i ? [5, 3] : undefined, pts: hs.map(hh => [hh, err(d, hh)]) })), marks: [{ x: 24, label: '24 h' }, { x: t, label: 'your scan' }], legendAlways: true, label: 'Dose error against waiting time after exposure' });
      BL.clear(out);
      out.appendChild(outs([['Net OD, relative to 24 h', fmt.fix(filmGrowth(t, g), 4), ''], ['Dose error', pm(err(D, t), 2), '%']]));
    };
    box.appendChild(prose('The dye keeps polymerising after exposure, quickly in the first hours and then slowly, so the net OD of a given film grows with time. If the calibration pieces and the measured film are scanned at different times after exposure, the dose is wrong. The cure is a <b>fixed waiting time</b>, the same for calibration and measurement (commonly 24 hours, sometimes 12 to 48; follow the maker and your own growth curve). The growth shown here is logarithmic in time (typical form; the rate is illustrative) and slower after a day.'));
    box.appendChild(h('div', { class: 'row', style: 'align-items:flex-end' }, slider('det-grow-t', 'Time of the scan', 2, { min: -0.6, max: 1.98, step: 0.02, show: v => fmt.sig(Math.pow(10, v), 2) + ' h' }, v => { t = Math.pow(10, v); update(); }),
      numBox('det-grow-d', 'Dose', D, { min: 0.2, max: 10, unit: 'Gy' }, v => { D = v; update(); }), slider('det-grow-g', 'Growth per decade of time', g, { min: 0.005, max: 0.05, step: 0.005, show: v => fmt.fix(v * 100, 1) + ' %' }, v => { g = v; update(); })));
    box.appendChild(h('div', { class: 'split even' }, panel('Error from an unmatched waiting time', [ch.el]), panel('At your scan time', [out])));
    box.appendChild(limits('Growth is a straight line in the logarithm of time, with a rate you can change, and does not depend on dose. Real growth is faster at higher dose and settles to a smaller rate after about a day.'));
    update();
  }

  function filmUnk(box, redo) {
    const st = S.film; if (!st.unk) st.unk = { D: Math.round((1.5 + live() * 6) * 100) / 100, res: null, shown: false };
    const u = st.unk, out = h('div', { class: 'stack' }), CH = FILM[st.ch];
    const update = () => {
      BL.clear(out);
      if (u.res) {
        out.appendChild(outs([['Dose', fmt.fix(u.res.mean, 3), 'Gy'], ['Standard uncertainty', fmt.fix(u.res.sd, 3), 'Gy'], ['Relative', fmt.pct(u.res.sd / u.res.mean, 2), ''], ['Expanded, k = 2', fmt.fix(2 * u.res.sd, 3), 'Gy']]));
        out.appendChild(h('p', { class: 'small', text: 'The whole experiment (calibration pieces, their scans, the fit, the scan of the unknown) was repeated ' + u.res.n + ' times and the spread of the answers is the uncertainty.' }));
        out.appendChild(u.shown ? h('p', { class: 'small', html: 'The film was exposed to <b>' + fmt.fix(u.D, 2) + ' Gy</b>; the estimate is ' + pm(100 * (u.res.mean / u.D - 1), 2) + ' % from it.' }) : h('p', { class: 'small' }, 'The true dose is hidden. ', button('det-unk-show', 'Reveal it', () => { u.shown = true; save(); update(); W3.step('det-film', 2); const e = Math.abs(u.res.mean / u.D - 1) * 100; if (e <= 3) W3.done('det-film', { stars: e <= 1 ? 3 : e <= 2 ? 2 : 1, value: e, unit: '% from the true dose', note: 'Estimate ' + fmt.fix(u.res.mean, 3) + ' Gy against ' + fmt.fix(u.D, 3) + ' Gy' }); }, 'quiet small')));
      } else out.appendChild(h('p', { class: 'small dim', text: 'Press Measure the unknown film.' }));
    };
    box.appendChild(prose('A calibration is only useful with its uncertainty. A film of unknown dose (between 1.5 and 7.5 Gy) is scanned alongside a calibration of ' + FILM_SETS[st.set].length + ' pieces in the ' + CH.name.toLowerCase() + ' channel (set in the calibration experiment: pieces ' + st.set + ', ' + (st.cal ? st.cal.scans : 1) + ' scan per piece). The program repeats the entire procedure 100 times with fresh scanner noise and reports the mean and the spread of the answers: the uncertainty of the calibration, the fit and the scan together. Try more pieces and more scans and see it fall.'));
    box.appendChild(h('div', { class: 'row' }, button('det-unk-run', 'Measure the unknown film', () => { u.res = filmEstimate(u.D, FILM_SETS[st.set], CH, 100, 1 + Math.floor(live() * 1e6), 0.004, st.cal ? st.cal.scans : 1); save(); update(); W3.step('det-film', 1); }, 'primary'),
      button('det-unk-new', 'A different film', () => { st.unk = null; save(); redo(); }, 'quiet small')));
    box.appendChild(panel('Result', [out]));
    box.appendChild(limits('Scanner noise is the only random effect included. A complete uncertainty budget also has film batch and thickness variation, the lateral artefact, the waiting time, the beam quality of the calibration, the dose of the calibration pieces (from a chamber, with its own uncertainty) and the positioning of the film.'));
    update();
  }

  function filmRad(box) {
    const ch = chart({ aspect: 0.5, maxH: 300 }), out = h('div', { class: 'stack' });
    let dT = 0, k0 = 1.6;
    const od = (D, dTc) => 0.2 + 3.2 * (1 - Math.exp(-D * k0 * (1 + 0.06 * dTc)));
    const update = () => {
      const ds = linSpace(0, 3, 80), want = 1.2;
      ch.set({ x: { label: 'Dose (Gy)', name: 'Dose', unit: 'Gy', min: 0, max: 3 }, y: { label: 'Optical density (including fog)', min: 0, max: 3.6 }, series: [{ name: 'Processor at its reference state', color: '--s1', pts: ds.map(d => [d, od(d, 0)]) }, { name: 'Developer ' + pm(dT, 1) + ' °C from reference', color: '--s2', dash: [5, 3], pts: ds.map(d => [d, od(d, dT)]) }], marks: [], legendAlways: true, label: 'Radiographic film characteristic curve with processor drift' });
      const dRef = bisect(d => od(d, 0) - want, 0.01, 3), dDrift = bisect(d => od(d, dT) - want, 0.01, 3);
      BL.clear(out); out.appendChild(outs([['Dose that gives OD 1.2, reference', fmt.fix(dRef, 3), 'Gy'], ['Same OD with the drifted processor', fmt.fix(dDrift, 3), 'Gy'], ['Error if the reference curve is used', pm(100 * (dRef / dDrift - 1), 1), '%']]));
    };
    box.appendChild(prose('<b>Radiographic (silver halide) film</b> is exposed, then developed and fixed in a processor, and the optical density is read with a densitometer. It has excellent spatial resolution and a permanent record, but two limits matter. First, <b>energy dependence</b>: silver (Z = 47) absorbs photons below about 200 keV much more strongly than water does, so the response per gray rises several-fold in the low-energy scatter of a large field, and the film must be calibrated in the beam it measures. Second, <b>processor dependence</b>: the density depends on developer temperature, age and replenishment, so every batch of films needs its own characteristic curve, made on the same day with the same processor. Film is now used mainly for the geometric checks (light field, MLC position, the Winston–Lutz test), where only the position of an edge matters.'));
    box.appendChild(h('div', { class: 'row' }, slider('det-rad-t', 'Processor developer temperature from reference', 0, { min: -3, max: 3, step: 0.5, show: v => pm(v, 1) + ' °C' }, v => { dT = v; update(); })));
    box.appendChild(h('div', { class: 'split even' }, panel('Characteristic curve', [ch.el]), panel('Dose error from processor drift', [out])));
    box.appendChild(limits('The characteristic curve is an exponential with fog; the 6% change in sensitivity per degree is illustrative. The energy dependence is described but not modelled.'));
    update();
  }
  BUILD.film = box => experiments(box, 'film', [['cal', 'Calibration'], ['chan', 'Colour channels'], ['lat', 'Scanner lateral response'], ['grow', 'Waiting time'], ['unk', 'Unknown dose and uncertainty'], ['rad', 'Radiographic film'], ['own', 'Your own film']], { cal: filmCal, chan: filmChan, lat: filmLat, grow: filmGrow, unk: filmUnk, rad: filmRad, own: filmOwn });

  // ====================================================================================================
  // 5. Solid state and others
  // ====================================================================================================
  function diamondExp(box) {
    const ch = chart({ aspect: 0.5, maxH: 280 }), ch2 = chart({ aspect: 0.5, maxH: 280 });
    let delta = 0.96, prime = 5;
    const update = () => {
      const rs = logSpace(0.1, 100, 50), ds = linSpace(0, 20, 60);
      ch.set({ x: { label: 'Dose rate (Gy/min)', name: 'Dose rate', unit: 'Gy/min', log: true, min: 0.1, max: 100 }, y: { label: 'Sensitivity relative to 6 Gy/min' }, series: [{ name: 'Δ = ' + fmt.fix(delta, 2), color: '--s1', pts: rs.map(r => [r, Math.pow(r / 6, delta - 1)]) }, { name: 'Ideal (Δ = 1)', color: '--s2', dash: [4, 3], pts: [[0.1, 1], [100, 1]] }], marks: [{ x: 6, label: '6 Gy/min' }], legendAlways: true, label: 'Diamond detector sensitivity against dose rate' });
      ch2.set({ x: { label: 'Dose already given to the detector (Gy)', name: 'Priming dose', unit: 'Gy', min: 0, max: 20 }, y: { label: 'Sensitivity relative to a primed detector', min: 0.7, max: 1.02 }, series: [{ name: 'Priming', color: '--s1', pts: ds.map(d => [d, 1 - 0.2 * Math.exp(-d / prime)]) }], legendAlways: true, label: 'Diamond detector sensitivity against priming dose' });
    };
    box.appendChild(prose('<b>Synthetic diamond</b> (natural diamond is rarely used now) is a solid-state ionisation chamber: radiation makes electron–hole pairs in a 0.001 to 0.004 cm³ slab of carbon, and an applied field collects them, with no junction. Carbon is close to water in Z and in stopping-power ratio, so the energy response is nearly flat; the volume is tiny, which suits small fields. Its two quirks: <b>dose-rate dependence</b>, with the signal per gray falling as the rate falls (the response goes as rate<sup>Δ</sup>, with Δ a little below 1; typical 0.95 to 1.00), and <b>priming</b>: a fresh or rested detector needs a pre-irradiation of several gray to fill traps that would otherwise capture carriers, after which its response is steady.'));
    box.appendChild(h('div', { class: 'row' }, slider('det-dia-d', 'Dose-rate exponent Δ', delta, { min: 0.9, max: 1, step: 0.01, show: v => fmt.fix(v, 2) }, v => { delta = v; update(); }), slider('det-dia-p', 'Priming constant', prime, { min: 1, max: 10, step: 0.5, show: v => fmt.fix(v, 1) + ' Gy' }, v => { prime = v; update(); })));
    box.appendChild(h('div', { class: 'split even' }, panel('Dose-rate dependence', [ch.el]), panel('Priming', [ch2.el])));
    box.appendChild(limits('Δ and the priming dose are typical figures set by the sliders, not data for a model of detector.'));
    update();
  }

  function mosfetExp(box) {
    const st = S.solid; if (!st.mos) st.mos = { bias: 'std', cum: 0, log: [] };
    const m = st.mos, ch = chart({ aspect: 0.5, maxH: 300 }), out = h('div', { class: 'stack' });
    const par = () => MOSFETS[m.bias];
    const update = () => {
      const p = par(), cs = linSpace(0, 6000, 80), shift = c => mosfetShift(c, p.s0, p.vSat);
      ch.set({ x: { label: 'Accumulated dose (cGy)', name: 'Dose', unit: 'cGy', min: 0, max: 6000 }, y: { label: 'Threshold voltage shift (mV)', min: 0 }, series: [{ name: 'Shift, ' + p.name.toLowerCase(), color: '--s1', pts: cs.map(c => [c, shift(c)]) }, { name: 'Initial slope, ' + fmt.fix(p.s0, 1) + ' mV/cGy', color: '--s2', dash: [4, 3], pts: [[0, 0], [6000, p.s0 * 6000]] }, { name: 'Your readings', color: '--s3', pts: crosses(m.log.map(l => [l.c, l.mv]), 60, 150) }], marks: [{ x: m.cum, label: 'now' }], legendAlways: true, label: 'MOSFET threshold voltage shift against accumulated dose' });
      BL.clear(out);
      const last = m.log.length ? m.log[m.log.length - 1] : null, slope = mosfetSlope(m.cum, p.s0, p.vSat), life = p.vSat * Math.log(1 / 0.9) / p.s0;
      out.appendChild(outs([['Accumulated dose', fmt.fix(m.cum, 0), 'cGy'], ['Sensitivity left', fmt.pct(slope / p.s0, 1), 'of new'], ['Dose to lose 10% of sensitivity', fmt.fix(life, 0), 'cGy']]));
      if (last) out.appendChild(outs([['Last fraction: shift', fmt.fix(last.dmv, 1), 'mV'], ['Dose with a fixed calibration', fmt.fix(last.dmv / p.s0, 1), 'cGy'], ['True dose', fmt.fix(last.d, 1), 'cGy'], ['Error', pm(100 * (last.dmv / p.s0 / last.d - 1), 1), '%']]));
    };
    const give = d => {
      const p = par(), before = mosfetShift(m.cum, p.s0, p.vSat); m.cum += d; const after = mosfetShift(m.cum, p.s0, p.vSat);
      m.log.push({ c: m.cum, mv: after + 3 * live.gauss(), d: d, dmv: after - before + 3 * live.gauss() * 1.4 }); save(); update();
    };
    box.appendChild(prose('A <b>MOSFET</b> dosimeter is a metal–oxide–semiconductor transistor. Radiation makes electron–hole pairs in the oxide; the electrons leave and the holes are trapped, which shifts the <b>threshold voltage</b> by an amount that is close to proportional to dose and is read out as a voltage. The reading is permanent (no loss on read-out) and the device is very small (hundredths of a millimetre of sensitive depth, so it can sit on the skin), but the traps fill: the sensitivity falls with accumulated dose, and a MOSFET has a limited life (typically tens of gray, depending on bias). A higher bias gives more sensitivity per cGy and a shorter life.'));
    box.appendChild(h('div', { class: 'row', style: 'align-items:flex-end' }, segf('det-mos-bias', 'Bias', [['std', 'Standard'], ['hi', 'High sensitivity']], m.bias, v => { m.bias = v; m.cum = 0; m.log = []; save(); update(); }),
      button('det-mos-100', 'Deliver 2 Gy', () => give(200), 'primary'), button('det-mos-500', 'Deliver 10 Gy', () => give(1000)), button('det-mos-new', 'New device', () => { m.cum = 0; m.log = []; save(); update(); }, 'quiet small')));
    box.appendChild(h('div', { class: 'split wide-side' }, panel('Threshold shift', [ch.el]), panel('Sensitivity and life', [out])));
    box.appendChild(limits('The shift is modelled as saturating exponentially, ΔV = V<sub>sat</sub>[1 − exp(−s<sub>0</sub>D/V<sub>sat</sub>)], with illustrative s<sub>0</sub> and V<sub>sat</sub>. A real MOSFET is also temperature sensitive and shows fading and a reading that depends on the time since the exposure.'));
    update();
  }

  function scintExp(box) {
    const ch = chart({ aspect: 0.5, maxH: 300 }), out = h('div', { class: 'stack' });
    let L = 15, noise = 0.3;
    const rn = rng(11);
    const update = () => {
      const Ls = linSpace(0, 40, 41), D = 1, cal = scintCalibrate(scintLight(D, 0), scintLight(D, 25), D);
      const naive = l => scintLight(D, l)[0] / D, corr = l => { const m = scintLight(D, l); return cal[0] * m[0] + cal[1] * m[1]; };
      ch.set({ x: { label: 'Length of fibre in the beam (cm)', name: 'Length', unit: 'cm', min: 0, max: 40 }, y: { label: 'Dose read ÷ true dose (%)', unit: '%' }, series: [{ name: 'Blue band only', color: '--s2', dash: [5, 3], pts: Ls.map(l => [l, 100 * naive(l)]) }, { name: 'Two-band correction', color: '--s1', pts: Ls.map(l => [l, 100 * corr(l)]) }], marks: [{ x: L, label: 'your fibre' }], legendAlways: true, label: 'Scintillator dose error from Cerenkov light with and without correction' });
      const m = scintLight(1, L).map(v => v * (1 + noise / 100 * rn.gauss())), est = cal[0] * m[0] + cal[1] * m[1];
      BL.clear(out); out.appendChild(outs([['Blue band', fmt.fix(scintLight(1, L)[0], 3), ''], ['Green band', fmt.fix(scintLight(1, L)[1], 3), ''], ['Blue band alone: error', pm(100 * (naive(L) - 1), 1), '%'], ['Two-band method: error, with ' + noise + '% noise', pm(100 * (est - 1), 2), '%'], ['Coefficients a, b', fmt.fix(cal[0], 3) + ', ' + fmt.fix(cal[1], 3), '']]));
    };
    box.appendChild(prose('A <b>plastic scintillator</b> turns dose into light in a small cylinder (about 1 mm across) and carries it along an optical fibre to a photodetector. The fibre itself, irradiated, makes <b>Cerenkov light</b> and fluorescence, a stem signal that grows with the length of fibre in the beam, and with field size and angle. The scintillator emits mostly in the blue and Cerenkov light has a broad spectrum with a different blue-to-green ratio. Measuring two bands, one irradiation with the fibre alone to calibrate (or two lengths in the beam), gives the weights a and b of D = a·M<sub>blue</sub> + b·M<sub>green</sub> that cancel the Cerenkov part (the <b>chromatic</b> method). The page calibrates with 0 and 25 cm of fibre in the beam.'));
    box.appendChild(h('div', { class: 'row' }, slider('det-sc-l', 'Fibre in the beam', L, { min: 0, max: 40, step: 1, show: v => v + ' cm' }, v => { L = v; update(); }), slider('det-sc-n', 'Noise on each band', noise, { min: 0, max: 2, step: 0.1, show: v => fmt.fix(v, 1) + ' %' }, v => { noise = v; update(); })));
    box.appendChild(h('div', { class: 'split wide-side' }, panel('Cerenkov error against fibre length', [ch.el]), panel('One reading', [out])));
    box.appendChild(limits('Two spectral bands with fixed light per gray, an illustrative Cerenkov yield per centimetre of fibre and a calibration without noise. Scintillators are nearly water-equivalent in energy response and have no dose-rate dependence in the useful range, but are quenched at the very high ionisation density of the end of a proton or ion track.'));
    update();
  }

  function alanineExp(box) {
    const st = S.solid; if (!st.ala) st.ala = { dose: 20, cal: [] };
    const a = st.ala, ch = chart({ aspect: 0.5, maxH: 280 }), ch2 = chart({ aspect: 0.5, maxH: 260 }), out = h('div', { class: 'stack' });
    const amp = dose => { let hi = -1e9, lo = 1e9; for (let b = -3; b <= 3; b += 0.02) { const v = eprSpectrum(b, dose); if (v > hi) hi = v; if (v < lo) lo = v; } return hi - lo; };
    const update = () => {
      const bs = linSpace(-8, 8, 200), r = rng(5), noise = 0.004 * amp(100);
      const sp = bs.map(b => [b, eprSpectrum(b, a.dose) + noise * r.gauss()]);
      ch.set({ x: { label: 'Magnetic field offset (mT)', name: 'B', unit: 'mT', min: -8, max: 8 }, y: { label: 'First-derivative signal (arbitrary)' }, series: [{ name: a.dose + ' Gy', color: '--s1', pts: sp }], label: 'EPR first-derivative spectrum of irradiated alanine' });
      const f = a.cal.length >= 2 ? linfit(a.cal.map(c => c[1]), a.cal.map(c => c[0])) : null, A = amp(a.dose) * (1 + 0.003 * live.gauss());
      ch2.set({ x: { label: 'Dose (Gy)', name: 'Dose', unit: 'Gy', min: 0, max: 110 }, y: { label: 'Peak-to-peak amplitude (arbitrary)', min: 0 }, series: [{ name: 'Calibration pieces', color: '--s1', pts: crosses(a.cal.map(c => [c[0], c[1]]), 1.5, 0.02) }].concat(f ? [{ name: 'Straight line', color: '--s2', pts: [[0, f.a], [110, f.a + f.b * 110]] }] : []), legendAlways: true, label: 'Alanine amplitude against dose' });
      BL.clear(out);
      out.appendChild(outs([['Peak-to-peak amplitude', fmt.fix(A, 3), 'a.u.']].concat(f ? [['Dose from the line', fmt.fix(f.b !== 0 ? (A - f.a) / f.b : NaN, 2), 'Gy']] : [])));
    };
    box.appendChild(prose('<b>Alanine</b> (a pressed rod of the amino acid in a polymer binder) makes stable free radicals when irradiated. The number of radicals is read by <b>electron paramagnetic resonance</b>: the rod sits in a microwave cavity in a magnetic field, and the absorption is recorded as its first derivative against field. The five-line spectrum from the hyperfine coupling of the radical, 1:4:6:4:1 in intensity, is shown here with the lines roughly 2.5 mT apart (approximate); the dose is taken from the central line’s peak-to-peak height. The read-out does not erase the signal, the response is linear from about 1 Gy to tens of kilogray and the rod is nearly tissue-equivalent. It is a transfer dosimeter of the best accuracy for mailed audits and high doses, but the sensitivity is low at radiotherapy doses (a few gray need larger rods and careful read-out).'));
    box.appendChild(h('div', { class: 'row', style: 'align-items:flex-end' }, numBox('det-ala-d', 'Dose to the rod', a.dose, { min: 1, max: 100, unit: 'Gy' }, v => { a.dose = v; save(); update(); }),
      button('det-ala-add', 'Add a calibration piece at this dose', () => { a.cal.push([a.dose, amp(a.dose) * (1 + 0.003 * live.gauss())]); save(); update(); }, 'primary'), button('det-ala-clear', 'Clear', () => { a.cal = []; save(); update(); }, 'quiet small')));
    box.appendChild(h('div', { class: 'split even' }, panel('Spectrum', [ch.el]), panel('Calibration line', [ch2.el, out])));
    box.appendChild(limits('Five Gaussian lines, differentiated; the real spectrum is a superposition of several radicals with a more complex shape, and the amplitude depends on the microwave power, the modulation and the rod’s position in the cavity. Reproducibility of 0.3% per read-out is typical of a careful laboratory, not a routine clinic.'));
    update();
  }

  function gelExp(box) {
    const ch = chart({ aspect: 0.5, maxH: 300 }), out = h('div', { class: 'stack' });
    let hrs = 1, Dm = gelParams.D;
    const update = () => {
      const xs = linSpace(-8, 8, 160), prof = t => xs.map(x => [x, gelEdge(x, t, Dm)]);
      ch.set({ x: { label: 'Distance across the field edge (mm)', name: 'x', unit: 'mm', min: -8, max: 8 }, y: { label: 'Relative response', min: 0, max: 1.05 }, series: [{ name: 'At the end of irradiation', color: '--s1', pts: prof(0) }, { name: 'After ' + fmt.fix(hrs, 1) + ' h', color: '--s2', dash: [5, 3], pts: prof(hrs) }, { name: 'After 4 h', color: '--s3', dash: [2, 3], pts: prof(4) }], legendAlways: true, label: 'Gel dosimeter field edge blurring by diffusion' });
      BL.clear(out); out.appendChild(outs([['Edge width, 20 to 80%, after ' + fmt.fix(hrs, 1) + ' h', fmt.fix(gelWidth(hrs, Dm), 2), 'mm'], ['After 4 h', fmt.fix(gelWidth(4, Dm), 2), 'mm'], ['After 24 h', fmt.fix(gelWidth(24, Dm), 2), 'mm']]));
    };
    box.appendChild(prose('<b>Gel dosimetry</b> records a three-dimensional dose distribution in a volume of gel. In a <b>Fricke gel</b>, radiation converts Fe<sup>2+</sup> to Fe<sup>3+</sup> in a gelatin matrix; the change is read by magnetic resonance imaging (the relaxation rate) or optical methods. The Fe<sup>3+</sup> ions <b>diffuse</b>, blurring the edges: a sharp edge becomes the error function of the diffusion length 2√(Dt), so the gel must be read soon after exposure. <b>Polymer gels</b> (monomers that polymerise where dose was given) do not diffuse, but are sensitive to oxygen (so are made in a sealed, deoxygenated container), and need careful read-out and temperature control. Both are a research and commissioning tool, not a routine one.'));
    box.appendChild(h('div', { class: 'row' }, slider('det-gel-t', 'Time before read-out', hrs, { min: 0, max: 8, step: 0.25, show: v => fmt.fix(v, 2) + ' h' }, v => { hrs = v; update(); }), slider('det-gel-dd', 'Diffusion coefficient', Dm, { min: 0.2, max: 4, step: 0.1, show: v => fmt.fix(v, 1) + ' mm²/h' }, v => { Dm = v; update(); })));
    box.appendChild(h('div', { class: 'split wide-side' }, panel('Edge blurring', [ch.el]), panel('Edge width', [out])));
    box.appendChild(limits('One-dimensional diffusion of a step with a constant coefficient. About 1 to 2 mm²/h is a typical order of magnitude for ferric ions in a Fricke gel (the value depends on the gel and temperature). A real gel also has a signal-to-noise trade-off in the read-out.'));
    update();
  }
  BUILD.solid = box => experiments(box, 'solid', [['diamond', 'Synthetic diamond'], ['mosfet', 'MOSFET'], ['scint', 'Plastic scintillator'], ['alanine', 'Alanine and EPR'], ['gel', 'Gel dosimetry']], { diamond: diamondExp, mosfet: mosfetExp, scint: scintExp, alanine: alanineExp, gel: gelExp });


  // ====================================================================================================
  // 6. Absolute standards
  // ====================================================================================================
  const MEDIA = { w4: ['Water at 4 °C', 4205], w20: ['Water at 20 °C', 4182], gr: ['Graphite at 20 °C', 710] };      // J/(kg K); typical values (rounded)
  function calExp(box, redo) {
    const st = S.std; if (!st.cal) st.cal = { D: 2, tOn: 60, drift: 0.3, noise: 5, hd: 0, tr: null, seed: 0 };
    const o = st.cal, ch = chart({ aspect: 0.5, maxH: 320 }), out = h('div', { class: 'stack' });
    const upd = () => {
      const c = MEDIA[st.medium][1], per = 1000 * calRise(1, c, 0);
      BL.clear(out);
      const rows = [['Specific heat c', fmt.sig(c, 4), 'J kg⁻¹ K⁻¹'], ['Rise for 1 Gy, no heat defect: 1 J kg⁻¹ ÷ c', fmt.fix(per, 4), 'mK']];
      out.appendChild(outs(rows));
      if (o.tr) {
        const tr = o.tr, an = calAnalyse(tr, 5), expected = calRise(o.D, c, st.medium === 'gr' ? 0 : o.hd / 100), dose = an.rise * c;
        const fitA = [[0, an.pre.a], [tr.t0, an.pre.a + an.pre.b * tr.t0]], fitB = [[tr.t1, an.post.a + an.post.b * tr.t1], [tr.pts[tr.pts.length - 1][0], an.post.a + an.post.b * tr.pts[tr.pts.length - 1][0]]];
        ch.set({ x: { label: 'Time (s)', name: 't', unit: 's', min: 0, max: tr.pts[tr.pts.length - 1][0] }, y: { label: 'Temperature change (mK)' }, series: [{ name: 'Thermistor', color: '--s1', pts: tr.pts.filter((p, i) => i % 2 === 0).map(p => [p[0], 1000 * p[1]]) }, { name: 'Drift lines', color: '--s2', pts: [[0, 1000 * an.pre.a], [tr.pts[tr.pts.length - 1][0], 1000 * (an.pre.a + an.pre.b * tr.pts[tr.pts.length - 1][0])]], dash: [5, 3] },
          { name: 'Drift after the run', color: '--s3', dash: [2, 3], pts: [[tr.t1, 1000 * (an.post.a + an.post.b * tr.t1)], [tr.pts[tr.pts.length - 1][0], 1000 * (an.post.a + an.post.b * tr.pts[tr.pts.length - 1][0])]] }], marks: [{ x: tr.t0, label: 'beam on' }, { x: tr.t1, label: 'beam off' }], legendAlways: true, label: 'Calorimeter trace with drift lines' });
        out.appendChild(outs([['Rise found by extrapolation', fmt.fix(an.rise * 1000, 4), 'mK'], ['Rise expected', fmt.fix(expected * 1000, 4), 'mK'], ['Dose from the rise, ignoring heat defect', fmt.fix(dose, 4), 'Gy'], ['Delivered dose', fmt.fix(o.D, 4), 'Gy'], ['Difference', pm(100 * (dose / o.D - 1), 2), '%']]));
      } else ch.set({ x: { label: 'Time (s)', min: 0, max: 1 }, y: { label: 'Temperature change (mK)' }, series: [], empty: 'Press Run to irradiate the calorimeter.' });
    };
    const run = () => { o.seed = 1 + Math.floor(live() * 1e6); o.tr = calTrace({ rate: o.D / o.tOn, tOn: o.tOn, c: MEDIA[st.medium][1], heatDefect: st.medium === 'gr' ? 0 : o.hd / 100, drift: o.drift * 1e-3 / 60, noise: o.noise * 1e-6, tau: 400, pre: 90, post: 120 }, rng(o.seed)); save(); upd(); };
    box.appendChild(prose('A <b>calorimeter</b> measures absorbed dose from first principles: dose is energy per mass, and the energy comes out as heat, so ΔT = D·(1 − h) ÷ c, with c the specific heat and <b>h the heat defect</b>, the fraction of the energy that does not appear as heat (it goes into chemical change). One gray to water raises the temperature by only about a quarter of a millikelvin (computed below), so the thermistors, the bridge and the shielding against drift are the whole art. <b>Graphite</b> calorimeters are simple (h is close to zero, c is about six times smaller so ΔT is six times larger, and conduction is high) and are used to realise the absorbed dose to graphite, then converted to water. <b>Water</b> calorimeters work at 4 °C, where water has its density maximum so there is no convection, and measure absorbed dose to water directly; h depends on the dissolved gases and impurities of the water and is a few tenths of a percent at most.'));
    box.appendChild(h('div', { class: 'row', style: 'align-items:flex-end' }, pick('det-cal-medium', 'Absorber', Object.keys(MEDIA).map(k => [k, MEDIA[k][0] + ' (c = ' + MEDIA[k][1] + ')']), st.medium, v => { st.medium = v; o.tr = null; save(); redo(); }),
      numBox('det-cal-d', 'Dose in the run', o.D, { min: 0.1, max: 20, unit: 'Gy' }, v => { o.D = v; save(); }), numBox('det-cal-t', 'Beam on for', o.tOn, { min: 10, max: 300, step: 5, unit: 's' }, v => { o.tOn = v; save(); }),
      numBox('det-cal-drift', 'Drift of the baseline', o.drift, { min: 0, max: 5, step: 0.1, unit: 'mK/min' }, v => { o.drift = v; save(); }), numBox('det-cal-noise', 'Noise on one reading', o.noise, { min: 0, max: 100, step: 1, unit: 'µK' }, v => { o.noise = v; save(); }),
      st.medium === 'gr' ? null : numBox('det-cal-hd', 'Heat defect of the water', o.hd, { min: -2, max: 2, step: 0.1, unit: '%' }, v => { o.hd = v; save(); })));
    box.appendChild(h('div', { class: 'row' }, button('det-cal-run', 'Run', run, 'primary')));
    box.appendChild(h('div', { class: 'split wide-side' }, panel('A run and its analysis', [ch.el]), panel('Results', [out])));
    box.appendChild(panel('The analysis', [prose('A run has three parts: a drift period before the beam, the irradiation, and a drift period afterwards. A straight line through each drift period is extended to the <b>middle of the irradiation</b>, and the difference of the two lines there is the rise: this removes a steady drift of the baseline. Heat lost to the surroundings is exponential, not linear, so it leaves a residual error (about 2% for the 400 s time constant used here); a real calorimeter corrects for it by modelling the heat transfer. The specific heats are typical, rounded values; a standards laboratory measures its own.'),
      limits('The thermistor and the heat-loss model are a simple drift plus an exponential loss to a bath. A real water calorimeter also corrects for heat transport (conduction in the water, the vessel and the thermistor), for the dose gradient across the thermistor and for the radiation-field perturbation of the vessel wall, each a fraction of a percent.')]));
    upd();
  }

  function airKermaExp(box) {
    const st = S.std; if (!st.fa) st.fa = { dia: 10, len: 100, Q: 27.7, g: 0, k: 1.01, T: 22, P: 101.3, E: 0.1 };
    const f = st.fa, out = h('div', { class: 'stack' }), out2 = h('div', { class: 'stack' }), ch = chart({ aspect: 0.5, maxH: 260 });
    const upd = () => {
      const A = Math.PI * Math.pow(f.dia * 1e-3 / 2, 2), L = f.len * 1e-3, vol = A * L, rho = airDensity(f.T, f.P), K = facKerma(f.Q * 1e-9, A, L, f.T, f.P, f.g / 100, f.k);
      BL.clear(out);
      out.appendChild(outs([['Air density', fmt.fix(rho, 4), 'kg/m³'], ['Collecting volume A·L', fmt.fix(vol * 1e6, 3), 'cm³'], ['Mass of air', fmt.fix(rho * vol * 1e6, 3), 'mg'], ['Charge per gray, W/e', fmt.fix(rho * vol / W_E * 1e9, 1), 'nC/Gy'], ['Air kerma', fmt.sig(K, 4), 'Gy']]));
      const Ts = logSpace(0.02, 1.5, 60), Tmax = comptonTmax(f.E);
      ch.set({ x: { label: 'Photon energy (MeV)', name: 'E', unit: 'MeV', log: true, min: 0.02, max: 1.5 }, y: { label: 'Range of the fastest electrons in air (cm)', log: true, min: 0.01, max: 1000 }, series: [{ name: 'Largest Compton electron', color: '--s1', pts: Ts.map(e => [e, rangeInAir(comptonTmax(e))]).filter(p => p[1] > 0) }], marks: [{ x: f.E, label: 'your beam' }], label: 'Electron range in air against photon energy' });
      BL.clear(out2);
      out2.appendChild(outs([['Largest Compton electron', fmt.sig(Tmax * 1000, 3), 'keV'], ['Its range in air', fmt.sig(rangeInAir(Tmax), 3), 'cm'], ['Plate separation needed', '> ' + fmt.sig(rangeInAir(Tmax), 2), 'cm'], ['Air-to-graphite μ<sub>en</sub>/ρ', fmt.fix(muEnRatio('air', f.E) / muEnRatio('graphite', f.E), 4), '']].map(r => [r[0].replace(/<[^>]+>/g, ''), r[1], r[2]])));
    };
    box.appendChild(prose('The <b>free-air ionisation chamber</b> is the primary standard of air kerma for x-rays up to about 300 kV. A narrow beam passes through an aperture of known area A into a chamber, and the charge Q made in a length L of the beam, defined by the field lines between two plates, is measured. All the secondary electrons made in that length must stop in the air, so the plates must be farther from the beam than the electron range (below). The air kerma is K<sub>air</sub> = (Q ÷ ρAL)·(W/e)·(1 ÷ (1 − g))·∏k, with ρ the density of air at the temperature and pressure of the measurement, <i>g</i> the fraction of the electrons’ energy lost to bremsstrahlung and ∏k the product of corrections for attenuation in air, scatter, recombination, and so on. For cobalt-60 and above, the electron range is metres, so a free-air chamber is impractical and a <b>graphite-walled cavity chamber</b> is used instead, with the wall thick enough for electronic equilibrium.'));
    box.appendChild(h('div', { class: 'row', style: 'align-items:flex-end' }, numBox('det-fa-dia', 'Aperture diameter', f.dia, { min: 1, max: 50, unit: 'mm' }, v => { f.dia = v; save(); upd(); }), numBox('det-fa-len', 'Collecting length', f.len, { min: 10, max: 500, unit: 'mm' }, v => { f.len = v; save(); upd(); }),
      numBox('det-fa-q', 'Charge collected', f.Q, { min: 0.001, max: 1e6, unit: 'nC' }, v => { f.Q = v; save(); upd(); }), numBox('det-fa-g', 'Radiative loss, g', f.g, { min: 0, max: 5, step: 0.01, unit: '%' }, v => { f.g = v; save(); upd(); }),
      numBox('det-fa-k', 'Product of other corrections', f.k, { min: 0.9, max: 1.2, step: 0.001 }, v => { f.k = v; save(); upd(); }), numBox('det-fa-t', 'Temperature', f.T, { min: 10, max: 35, step: 0.5, unit: '°C' }, v => { f.T = v; save(); upd(); }), numBox('det-fa-p', 'Pressure', f.P, { min: 80, max: 105, step: 0.1, unit: 'kPa' }, v => { f.P = v; save(); upd(); })));
    box.appendChild(h('div', { class: 'split even' }, panel('The air kerma', [out]), panel('Why not above about 300 kV?', [h('div', { class: 'row' }, slider('det-fa-e', 'Photon energy', Math.log10(f.E), { min: -1.7, max: 0.18, step: 0.02, show: v => fmt.sig(Math.pow(10, v), 3) + ' MeV' }, v => { f.E = Math.pow(10, v); upd(); })), ch.el, out2])));
    box.appendChild(limits('For a monoenergetic beam the maximum energy of a Compton electron is T<sub>max</sub> = E·2α/(1 + 2α), α = E/0.511 MeV. The range comes from this program’s own stopping-power tables for air (continuous slowing down). Real standards use the range of the most energetic photoelectrons and the beam’s own spectrum, and several further corrections.'));
    upd();
  }

  function frickeExp(box) {
    const st = S.std; if (!st.fr) st.fr = { G: 15.5, eps: 2200, len: 1, D: 40 };
    const f = st.fr, out = h('div', { class: 'stack' }), ch = chart({ aspect: 0.5, maxH: 280 });
    const upd = () => {
      const G = f.G / (100 * 1.602176634e-19 * 6.02214076e23) * 1e0 * 1e0, rho = 1.024;     // eV to J: 1.602e-19 J per eV; 100 eV per G unit
      const od = frickeOD(f.D, G, f.eps, f.len, rho), ds = linSpace(0, 500, 60);
      BL.clear(out); out.appendChild(outs([['G in SI units', fmt.sig(G * 1e6, 4), 'µmol/J'], ['Fe³⁺ made per gray', fmt.sig(G * rho * 1e6, 3), 'µmol/L'], ['Change in absorbance', fmt.fix(od, 4), ''], ['Absorbance per gray', fmt.sig(od / f.D * 1000, 3), 'mAU/Gy']]));
      ch.set({ x: { label: 'Dose (Gy)', name: 'Dose', unit: 'Gy', min: 0, max: 500 }, y: { label: 'Change in absorbance at 304 nm', min: 0 }, series: [{ name: 'Fricke dosimeter', color: '--s1', pts: ds.map(d => [d, frickeOD(d, G, f.eps, f.len, rho)]) }], marks: [{ x: 20, label: '20 Gy' }, { x: 400, label: '400 Gy' }, { x: f.D, label: 'now' }], label: 'Fricke dosimeter response' });
    };
    box.appendChild(prose('The <b>Fricke dosimeter</b> is an acidic solution of ferrous sulphate in air-saturated water. Radiation oxidises Fe<sup>2+</sup> to Fe<sup>3+</sup>, which absorbs strongly at about 304 nm. The yield is the <b>G value</b>: the number of Fe<sup>3+</sup> ions made per 100 eV absorbed (typical: 15.5 for cobalt-60 gamma rays; the value depends on the beam quality and temperature). Dose follows from the change in absorbance A: D = ΔA ÷ (ε · l · G · ρ), with ε the molar absorption coefficient (typically about 2200 L mol<sup>−1</sup> cm<sup>−1</sup> at 304 nm and 25 °C), l the path length and ρ the density. It is a chemical standard with a useful range of about 20 to 400 Gy (typical), so it is used to calibrate high-dose sources and in comparisons of primary standards, not to measure fractions of a few gray; at about 400 Gy the dissolved oxygen is consumed and the response is no longer linear.'));
    box.appendChild(h('div', { class: 'row', style: 'align-items:flex-end' }, numBox('det-fr-d', 'Dose', f.D, { min: 1, max: 500, unit: 'Gy' }, v => { f.D = v; save(); upd(); }), numBox('det-fr-g', 'G value', f.G, { min: 10, max: 20, step: 0.1, unit: 'per 100 eV' }, v => { f.G = v; save(); upd(); }),
      numBox('det-fr-e', 'ε at 304 nm', f.eps, { min: 1500, max: 3000, step: 10, unit: 'L/(mol cm)' }, v => { f.eps = v; save(); upd(); }), numBox('det-fr-l', 'Path length', f.len, { min: 0.1, max: 5, step: 0.1, unit: 'cm' }, v => { f.len = v; save(); upd(); })));
    box.appendChild(h('div', { class: 'split even' }, panel('Response', [ch.el]), panel('Numbers', [out])));
    box.appendChild(limits('G and ε are typical values, not citations; both vary with temperature (about 0.1 to 0.7 % per kelvin) and the real response includes the effect of dissolved gases. The oxygen limit at the top of the range is drawn as a marker, not a curve.'));
    upd();
  }

  const CHAIN = [['Primary standard (national laboratory)', 0.3], ['Secondary standard at a calibration laboratory', 0.3], ['Hospital reference chamber, calibrated in cobalt-60', 0.4], ['Beam quality conversion k<sub>Q</sub> to the user’s beam', 0.6], ['Reference measurement in the user’s beam (set-up, T, P, P<sub>ion</sub>, P<sub>pol</sub>)', 0.5], ['Monitor-unit calibration and its stability', 0.3]];
  function chainExp(box) {
    const st = S.std; if (!st.chain) st.chain = CHAIN.map(c => c[1]);
    const u = st.chain, out = h('div', { class: 'stack' }), ch = chart({ aspect: 0.5, maxH: 260 });
    const upd = () => {
      let cum = 0; const rows = [], pts = [];
      u.forEach((x, i) => { cum = quadrature(u.slice(0, i + 1)); rows.push([CHAIN[i][0].replace(/<[^>]+>/g, ''), fmt.fix(x, 2), fmt.fix(cum, 2)]); pts.push([i + 1, cum]); });
      BL.clear(out);
      out.appendChild(table([['Link in the chain', 0], ['Standard uncertainty (%)', 1], ['Combined so far (%)', 1]], rows));
      out.appendChild(outs([['Combined standard uncertainty', fmt.fix(cum, 2), '%'], ['Expanded, k = 2', fmt.fix(2 * cum, 2), '%'], ['Largest link', CHAIN[u.indexOf(Math.max.apply(null, u))][0].replace(/<[^>]+>/g, '').slice(0, 30), '']]));
      ch.set({ x: { label: 'Link in the chain', name: 'Link', min: 0.5, max: u.length + 0.5 }, y: { label: 'Combined uncertainty (%)', min: 0 }, series: [{ name: 'Combined standard uncertainty', color: '--s1', type: 'step', pts: [[0.5, 0]].concat(pts.map(p => [p[0], p[1]])) }], label: 'Combined uncertainty along the calibration chain' });
    };
    box.appendChild(prose('Every clinical dose is traceable through an unbroken chain of calibrations, each adding its uncertainty. The uncertainties of independent links combine in quadrature, u = √(Σu<sub>i</sub>²), so the largest link dominates and no link smaller than a third of the largest matters much. The size of each link below is a placeholder of the right order (typical standard uncertainties, k = 1); the certificate for your chamber and the protocol you follow give the real ones.'));
    box.appendChild(h('div', { class: 'stack' }, CHAIN.map((c, i) => slider('det-chain-' + i, c[0].replace(/<[^>]+>/g, ''), u[i], { min: 0, max: 2, step: 0.05, show: v => fmt.fix(v, 2) + ' %' }, v => { u[i] = v; save(); upd(); }))));
    box.appendChild(h('div', { class: 'split even' }, panel('Budget', [out]), panel('Growth along the chain', [ch.el])));
    box.appendChild(limits('These links are the usual ones in outline. The full budget has many more components (see the uncertainty tables in the calibration protocols), and each is a typical order rather than a stated value. Correlations between links (the same chamber used twice, for example) are ignored.'));
    upd();
  }
  BUILD.std = box => experiments(box, 'std', [['cal', 'Calorimetry'], ['fa', 'Free-air chamber and air kerma'], ['fricke', 'Fricke dosimetry'], ['chain', 'Calibration chain']], { cal: calExp, fa: airKermaExp, fricke: frickeExp, chain: chainExp });

  // ====================================================================================================
  // 7. Comparison and choice
  // ====================================================================================================
  const MATRIX = [
    ['Farmer-type ion chamber', 'µGy to kGy (limited by the electrometer)', 'Small in megavoltage beams; k<sub>Q</sub>', 'Poor: about 6 mm × 2 cm', 'Recombination, corrected', 'Immediate', 'Unlimited', '0.5 to 1% absolute'],
    ['Small-volume ion chamber', 'As above; leakage matters', 'Small; k<sub>Q</sub> and volume averaging in small fields', 'About 3 mm', 'Recombination small; leakage larger', 'Immediate', 'Unlimited', '1 to 2%'],
    ['Silicon diode', 'mGy to many Gy (damage at kGy)', 'Over-response below about 200 keV unless shielded', 'Below 1 mm', 'Depends on dose per pulse', 'Immediate', 'Long, until damaged', '1 to 2% with corrections'],
    ['Synthetic diamond', 'mGy to Gy per reading', 'Small (near tissue Z)', 'About 1 mm', 'Δ below 1; needs priming', 'Immediate', 'Long', '1 to 2%'],
    ['TLD (LiF)', 'about 0.1 mGy to a few Gy, then supralinear', 'Modest low-energy over-response', 'A chip, a few mm', 'None in the clinical range', 'Heating, minutes; later', 'After annealing', '2 to 3% with care'],
    ['OSLD (Al<sub>2</sub>O<sub>3</sub>:C)', 'µGy to many Gy', 'Low-energy over-response', 'A few mm', 'None in the clinical range', 'Light, seconds; can repeat', 'After bleaching', '1 to 3%'],
    ['Radiochromic film', 'About 0.1 to 10 Gy per film type', 'Small at MV; larger at kV', 'Better than 0.5 mm', 'Little', 'Scan after a fixed wait', 'Single use', '2 to 3% with care'],
    ['MOSFET', 'cGy to tens of Gy of life', 'Over-response at low energy', 'Sensitive layer under 1 mm', 'None', 'Immediate (voltage)', 'Limited by lifetime', '2 to 5%'],
    ['Plastic scintillator', 'mGy to Gy', 'Near water-equivalent', 'About 1 mm', 'None; quenching only at very high LET', 'Immediate; Cerenkov corrected', 'Long', '1 to 2%'],
    ['Alanine (EPR)', 'About 1 Gy to 100 kGy', 'Small', 'Rod, 5 mm', 'None', 'Spectrometer, minutes', 'Single use, can re-read', '0.5 to 2% (laboratory)'],
    ['Gel (Fricke or polymer)', 'About 1 to 50 Gy', 'Near water-equivalent', 'Millimetre, in 3D', 'Some (polymer)', 'MRI or optical, hours', 'Single use', '3 to 5%'],
    ['Well-type chamber', 'Source strength, not dose', 'Calibrated for each source type', 'None: integrates over the source', 'Recombination at high activity', 'Immediate', 'Unlimited', '1 to 2% with a traceable calibration'],
    ['Calorimeter', 'About 1 to 10 Gy', 'None: absolute', 'A few mm', 'None', 'Minutes to hours', 'Laboratory instrument', '0.2 to 0.5% (a standards laboratory)'],
  ];
  const SCEN = [
    { id: 's1', title: 'Output factor of a 6 MV flattening-filter-free beam in a 1 × 1 cm field', text: 'You are commissioning a small field for a stereotactic treatment and need the ratio of output in a 1 × 1 cm field to a 10 × 10 cm field. Which detector do you trust most?',
      o: [['Farmer-type ion chamber', 0, 'Much larger than the field: it averages dose over its length and the beam is not even covering its volume. Errors of tens of percent.'], ['Silicon diode (unshielded)', 2, 'Small volume, little low-energy scatter in a small field, so the unshielded diode’s over-response is limited; apply the published correction factor and check against a second detector.'],
        ['Plastic scintillator', 2, 'Small, water-like, no dose-rate dependence; remove the Cerenkov light. A good choice, and independent of the diode.'], ['TLD chip', 0, 'A chip a few millimetres across and a read-out uncertainty of 2 to 3% do not give the precision an output factor needs.'], ['Well-type chamber', 0, 'It is for sources, not for beams.']] },
    { id: 's2', title: 'Surface dose and the build-up region of a 6 MV beam', text: 'You want the dose in the first millimetres, where it rises steeply.',
      o: [['Plane-parallel chamber, extrapolation chamber', 2, 'Thin, adjustable cavity, small perturbation; the standard for build-up work, with corrections for polarity.'], ['Radiochromic film', 2, 'Thin, near-tissue-equivalent, high resolution; a good method for the first millimetres with the right calibration.'],
        ['Farmer-type ion chamber', 0, 'Several millimetres in diameter, its effective point of measurement is poorly defined near the surface and the dose gradient is steep.'], ['Alanine rod', 0, 'A 5 mm rod averages across the whole build-up region.'], ['Water calorimeter', 0, 'An absolute standard of absorbed dose to water at depth, not a probe of a steep surface gradient.']] },
    { id: 's3', title: 'In-vivo skin dose during an oblique breast tangent', text: 'You want the dose to the skin during treatment, on the patient, without interrupting the treatment.',
      o: [['MOSFET on the skin', 2, 'Thin sensitive layer and immediate read-out; mind the build-up cap, the angle dependence and the limited life.'], ['OSLD on the skin', 2, 'Thin, no cable, read after treatment; the dose at the skin is read with a build-up included in its holder.'],
        ['Farmer-type ion chamber', 0, 'Too big for a skin point and not for use on a patient.'], ['Fricke dosimeter', 0, 'Only useful from about 20 Gy upward and not a clinical in-vivo detector.'], ['Water calorimeter', 0, 'A laboratory standard.']] },
    { id: 's4', title: 'Plane verification of an IMRT field', text: 'You want the dose distribution in one plane with many points and good resolution, relative to the plan.',
      o: [['Radiochromic film', 2, 'A full plane at sub-millimetre resolution, little energy dependence at megavoltage; cost: processing time and the film-dosimetry procedures.'], ['Diode array', 2, 'Many points, immediate results; limited resolution between detectors.'],
        ['Farmer-type ion chamber', 1, 'A good check of a single point, but not a plane.'], ['TLD chip', 0, 'One point at a time, with a delay and uncertainty of a few percent.'], ['Alanine rod', 0, 'A single point of low sensitivity.']] },
    { id: 's5', title: 'Check of the strength of a brachytherapy source before first use', text: 'A high-dose-rate source arrives and you need to verify the strength against the supplier’s certificate.',
      o: [['Well-type chamber', 2, 'Designed for it: the source sits in the well, the geometry is reproducible, and the chamber has a calibration for this source type.'], ['Farmer-type ion chamber at 10 cm', 1, 'It can work with a calibration for that source and a careful jig, but the uncertainty of the geometry is larger.'],
        ['Radiochromic film', 0, 'Not a source-strength instrument.'], ['MOSFET', 0, 'Not a source-strength instrument.'], ['Gel dosimeter', 0, 'Far too slow and uncertain for a strength check.']] },
    { id: 's6', title: 'Total-body irradiation dose at several points on the patient', text: 'The patient is irradiated at an extended distance at a low dose rate, and you need the dose at many points (head, neck, lungs, umbilicus, knees) for the record.',
      o: [['TLD or OSLD at each point', 2, 'Small, cable-free, many of them, an accuracy of 2 to 3% is acceptable here and the dose rate is within their range.'], ['Diodes with cables at a few points', 1, 'Immediate and good for real-time checks, but cables to many points on the patient are awkward and the correction factors apply.'],
        ['Radiochromic film', 1, 'Can be placed on the skin, but a film is single use and the low dose may be near its low limit.'], ['Plastic scintillator', 0, 'Fibre cables, and not usually the first choice for this.'], ['Gel dosimeter', 0, 'Impractical.']] },
  ];
  function cmpMatrix(box) {
    box.appendChild(prose('All entries are <b>typical</b> and approximate, to compare detectors by the properties that matter in a decision. The size of an effect depends on the particular detector, the beam and the way you use it.'));
    box.appendChild(h('div', { class: 'scroll-x' }, h('table', { class: 'tbl', id: 'det-matrix' }, h('thead', null, h('tr', null, ['Detector', 'Dose range', 'Energy dependence', 'Spatial resolution', 'Dose-rate dependence', 'Read-out', 'Reuse', 'Typical uncertainty'].map(t => h('th', { text: t })))),
      h('tbody', null, MATRIX.map(r => h('tr', null, r.map((c, i) => h('td', i === 0 ? { html: '<b>' + c + '</b>' } : { html: c }))))))));
    box.appendChild(limits('Uncertainty is the typical routine standard uncertainty (k = 1) for a clinical user following a good protocol, not a limit and not the performance of a specific product.'));
  }
  function cmpChoose(box) {
    const st = S.cmp; if (!st.answers) st.answers = {};
    const cards = h('div', { class: 'stack' });
    const draw = () => {
      BL.clear(cards);
      SCEN.forEach(sc => {
        const a = st.answers[sc.id], fb = h('div', { class: 'stack', id: 'det-fb-' + sc.id });
        if (a !== undefined) {
          const pick_ = sc.o.find(x => x[0] === a);
          fb.appendChild(h('span', { class: 'chip ' + (pick_[1] === 2 ? 'good' : pick_[1] === 1 ? 'warn' : 'bad'), text: pick_[1] === 2 ? 'A good choice' : pick_[1] === 1 ? 'Possible, with reservations' : 'Not the best choice' }));
          fb.appendChild(h('ul', { class: 'small' }, sc.o.map(x => h('li', null, h('b', { text: x[0] + ': ' }), x[2]))));
        }
        const sel = h('select', { class: 'input', id: 'det-ch-' + sc.id }); sel.appendChild(h('option', { value: '', text: 'Choose a detector' }));
        sc.o.forEach(x => { const op = h('option', { value: x[0], text: x[0] }); if (a === x[0]) op.selected = true; sel.appendChild(op); });
        if (a !== undefined) sel.value = a;
        sel.addEventListener('change', () => { if (sel.value) { st.answers[sc.id] = sel.value; save(); refocus(draw); } });
        cards.appendChild(h('div', { class: 'card pad stack' }, h('div', { class: 'legend', text: sc.title }), h('p', { text: sc.text }), h('div', { class: 'field', style: 'max-width:420px' }, h('label', { 'for': 'det-ch-' + sc.id, text: 'Your choice' }), sel), fb));
      });
      const score = SCEN.reduce((s, sc) => { const a = st.answers[sc.id]; const o = a !== undefined && sc.o.find(x => x[0] === a); return s + (o ? o[1] : 0); }, 0);
      const nAns = SCEN.filter(sc => st.answers[sc.id] !== undefined).length;
      if (nAns >= 1) W3.step('det-choose', 0);
      if (nAns === SCEN.length) W3.step('det-choose', 1);
      if (nAns === SCEN.length && score >= 9) W3.step('det-choose', 2);
      if (SCEN.every(sc => st.answers[sc.id] !== undefined)) W3.done('det-choose', { stars: score >= 2 * SCEN.length ? 3 : score >= 9 ? 2 : 1, value: score, unit: 'of ' + 2 * SCEN.length, note: 'Score ' + score + ' of ' + 2 * SCEN.length });
      else W3.progress('det-choose', SCEN.filter(sc => st.answers[sc.id] !== undefined).length / SCEN.length, '');
      cards.appendChild(h('div', { class: 'row' }, h('span', { class: 'chip accent', id: 'det-score', text: 'Score ' + score + ' of ' + 2 * SCEN.length }), button('det-ch-reset', 'Start again', () => { st.answers = {}; save(); draw(); }, 'quiet small')));
    };
    box.appendChild(prose('Six clinical situations. Choose the detector you would use; the explanation shows each option’s strengths and weaknesses. Scores: two for a good choice, one for a possible one.'));
    box.appendChild(cards);
    draw();
  }
  BUILD.cmp = box => experiments(box, 'cmp', [['matrix', 'Comparison matrix'], ['choose', 'Choose the detector']], { matrix: cmpMatrix, choose: cmpChoose });


  // ====================================================================================================
  // the view
  // ====================================================================================================
  // ====================================================================================================
  // Your own data: film from a scanned TIFF, a Jaffé plot from readings at several voltages, and TLD batch readings.
  // The analysis functions are the ones used above; the data come through BL.importer and stay in this browser.
  // ====================================================================================================
  const IMPT = () => BL.importer;
  const OWN = { film: { rois: [], ch: 'red', fit: 'rational', img: null, truth: null }, jaffe: { rows: null, p: 1, vmax: 1000, v0: 300, vh: 300, vl: 150, truth: null }, tld: { cal: null, meas: null, dose: 1, truth: null } };
  BL.detectors.own = OWN;
  const CHN = ['red', 'green', 'blue'];
  // the mean and spread of a rectangle (pixels) in each colour channel of an image result
  function ownRoi(img, r) {
    const x0 = Math.max(0, Math.floor(Math.min(r.x0, r.x1))), x1 = Math.min(img.width, Math.ceil(Math.max(r.x0, r.x1))), y0 = Math.max(0, Math.floor(Math.min(r.y0, r.y1))), y1 = Math.min(img.height, Math.ceil(Math.max(r.y0, r.y1)));
    const n = Math.max(0, (x1 - x0) * (y1 - y0)), out = { x0: x0, y0: y0, x1: x1, y1: y1, n: n, mean: {}, sd: {} };
    for (const c of CHN) {
      const d = img.channels ? img.channels[c] : img.data; let s = 0, ss = 0;
      for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) { const v = d[j * img.width + i]; s += v; ss += v * v; }
      out.mean[c] = n ? s / n : NaN; out.sd[c] = n > 1 ? Math.sqrt(Math.max(0, (ss - s * s / n) / (n - 1))) : NaN;
    }
    return out;
  }
  // Calibrate one channel from the regions with a known dose (one of them 0 Gy, the unexposed film) and read the regions without one.
  function ownFilmFit(rois, ch, kind) {
    const un = rois.filter(r => r.dose === 0);
    if (!un.length) return { error: 'Mark one region as unexposed film: give it a dose of 0.' };
    const u0 = mean(un.map(r => r.stats.mean[ch])), cal = rois.filter(r => isFinite(r.dose));
    if (cal.length < 5) return { error: 'At least five regions with a known dose (one of them 0 Gy) are needed for a fit with three parameters.' };
    if (new Set(cal.map(r => r.dose)).size < 5) return { error: 'The known doses must include at least five different values.' };
    const X = r => r.stats.mean[ch] / u0, OD = x => -Math.log10(x);
    let fit;
    try { fit = kind === 'power' ? fitPower(cal.map(r => OD(X(r))), cal.map(r => r.dose)) : fitRational(cal.map(r => r.dose), cal.map(r => X(r))); } catch (e) { return { error: 'The fit failed on these regions.' }; }
    const doseOf = x => (kind === 'power' ? (x > 0 ? fit.dose(OD(x)) : NaN) : (x > fit.a + 1e-9 ? fit.dose(x) : NaN));
    const pts = rois.map((r, i) => { const x = X(r), hat = doseOf(x), u = r.stats.n > 1 ? r.stats.sd[ch] / Math.sqrt(r.stats.n) / u0 : 0, hi = doseOf(x - u), lo = doseOf(x + u); return { i: i, dose: r.dose, x: x, od: OD(x), hat: hat, res: isFinite(r.dose) ? hat - r.dose : NaN, u: isFinite(hi) && isFinite(lo) ? Math.abs(hi - lo) / 2 : NaN, unknown: !isFinite(r.dose) }; });
    const res = pts.filter(p => !p.unknown).map(p => p.res);
    return { ch: ch, kind: kind, u0: u0, fit: fit, pts: pts, rms: Math.sqrt(res.reduce((a, b) => a + b * b, 0) / res.length), curve: d => (kind === 'power' ? NaN : NaN) };
  }
  // A scanned film with eight squares: seven calibration doses and one of 3 Gy to find. Pixel values follow this page's own response model.
  function ownSampleFilm() {
    const W = 1000, H = 300, doses = [0, 0.5, 1, 2, 4, 6, 8, 3], base = { red: 52000, green: 50000, blue: 44000 }, r = rng(4242), ch = { red: new Float32Array(W * H), green: new Float32Array(W * H), blue: new Float32Array(W * H) };
    for (const c of CHN) ch[c].fill(base[c] * 0.97);
    const rects = [];
    doses.forEach((D, k) => { const x0 = 40 + 120 * k, y0 = 100; rects.push({ x0: x0, y0: y0, x1: x0 + 100, y1: y0 + 100, dose: k === 7 ? null : D });
      for (const c of CHN) { const v = base[c] * filmX(D, FILM[c]); for (let j = y0; j < y0 + 100; j++) for (let i = x0; i < x0 + 100; i++) ch[c][j * W + i] = v * (1 + 0.004 * r.gauss()); } });
    return { img: { kind: 'image', name: 'sample film scan', width: W, height: H, data: ch.red, channels: ch, channel: 'red', spacing: [0.0847, 0.0847], meta: { format: 'sample', note: 'A made-up scan of eight film pieces, 16-bit, with the page’s own response model.' } }, rects: rects, truth: 3 };
  }
  // Jaffé plot of readings against voltage: the straight line of 1/Q against 1/V (or 1/V squared), the correction at the operating voltage, and the two-voltage values
  function ownJaffe(rows, o) {
    const p = o.p || 1, used = rows.filter(r => r.v > 0 && r.q > 0 && r.v <= (o.vmax || 1e9));
    if (new Set(used.map(r => r.v)).size < 3) return { error: 'At least three different voltages are needed.' };
    const fit = jaffeFit(used.map(r => r.v), used.map(r => r.q), p), at = v => { const a = rows.filter(r => r.v === v).map(r => r.q); return a.length ? mean(a) : NaN; };
    const x = used.map(r => 1 / Math.pow(r.v, p)), y = used.map(r => 1 / r.q), my = mean(y); let ss = 0, st = 0; x.forEach((xi, i) => { const f = fit.intercept + fit.slope * xi; ss += (y[i] - f) * (y[i] - f); st += (y[i] - my) * (y[i] - my); });
    const q0 = isFinite(at(o.v0)) ? at(o.v0) : 1 / (fit.intercept + fit.slope / Math.pow(o.v0, p)), mh = at(o.vh), ml = at(o.vl);
    return { fit: fit, p: p, n: used.length, r2: st > 0 ? 1 - ss / st : 1, qsat: fit.qsat, pion: fit.qsat / q0, q0: q0, two: isFinite(mh) && isFinite(ml) && o.vh > o.vl ? (p === 2 ? twoVoltageContinuous(mh, ml, o.vh, o.vl) : twoVoltagePulsed(mh, ml, o.vh, o.vl)) : NaN, pts: used.map((r, i) => [x[i], y[i]]), usedN: used.length };
  }
  function ownSampleJaffe() {
    const r = rng(77), V = [50, 75, 100, 150, 200, 300, 400, 500, 600], rows = [];
    for (const v of V) for (let k = 0; k < 2; k++) rows.push({ v: v, q: 10 / (1 + 1.5 / v) * (1 + 0.0002 * r.gauss()) });
    return { rows: rows, truth: { qsat: 10, pion: 1.005 } };
  }
  // Element correction coefficients from several irradiations of one batch to one known dose, and (optionally) a second set of readings corrected with them
  function ownTld(cal, dose, meas) {
    const by = new Map(); for (const r of cal) { if (!by.has(r.id)) by.set(r.id, []); by.get(r.id).push(r.q); }
    if (by.size < 3) return { error: 'At least three chips are needed.' };
    const ids = [...by.keys()], m = ids.map(id => mean(by.get(id))), N = mean(m), ecc = m.map(v => N / v);
    let ssw = 0, dfw = 0; ids.forEach((id, i) => { const a = by.get(id); if (a.length > 1) { for (const v of a) ssw += (v / m[i] - 1) * (v / m[i] - 1); dfw += a.length - 1; } });
    const out = { ids: ids, mean: m, N: N, perGy: N / dose, ecc: ecc, spread: sd(m) / N, repeat: dfw ? Math.sqrt(ssw / dfw) : NaN, nrep: cal.length / ids.length };
    if (meas && meas.length) {
      const idx = new Map(ids.map((id, i) => [id, i])), got = [], miss = [];
      for (const r of meas) { if (idx.has(r.id)) got.push(r); else miss.push(r.id); }
      if (got.length >= 3) { const raw = got.map(r => r.q / out.perGy), cor = got.map(r => r.q * ecc[idx.get(r.id)] / out.perGy); out.meas = { n: got.length, raw: raw, cor: cor, ids: got.map(r => r.id), mRaw: mean(raw), mCor: mean(cor), sRaw: sd(raw) / mean(raw), sCor: sd(cor) / mean(cor), missing: miss }; }
    }
    return out;
  }
  function ownSampleTld() {
    const sens = tlBatch(515, 12, 0.04), r = rng(88), cal = [], meas = [], D = 2.35, ids = sens.map((s, i) => 'T' + ('0' + (i + 1)).slice(-2));
    for (let k = 0; k < 4; k++) sens.forEach((s, i) => cal.push({ id: ids[i], q: 25 * 1 * s * (1 + 0.012 * r.gauss()) }));
    sens.forEach((s, i) => meas.push({ id: ids[i], q: 25 * D * s * (1 + 0.012 * r.gauss()) }));
    const ms = mean(sens);
    return { cal: cal, meas: meas, dose: 1, truthEcc: sens.map(s => ms / s), truthDose: D, ids: ids };
  }
  Object.assign(BL.detectors, { ownRoi: ownRoi, ownFilmFit: ownFilmFit, ownSampleFilm: ownSampleFilm, ownJaffe: ownJaffe, ownSampleJaffe: ownSampleJaffe, ownTld: ownTld, ownSampleTld: ownSampleTld });

  // a drop zone, an open button, a sample button and a clear button, with the privacy note
  function ownBar(key, o) {
    const zone = h('div', { id: 'det-own-' + key + '-drop' });
    IMPT().dropZone(zone, { accept: o.accept, hint: o.hint, onData: o.onData, onError: e => { o.fail(e.message); } });
    return h('div', { class: 'stack' }, zone, h('div', { class: 'row' },
      button('det-own-' + key + '-open', o.openText || 'Choose a file or paste a table', () => IMPT().open({ accept: o.accept, title: o.title, help: o.help, columns: o.columns, onData: o.onData, sample: o.dialogSample }), 'primary'),
      button('det-own-' + key + '-sample', 'Try a sample with a known answer', o.sample, 'quiet'), button('det-own-' + key + '-clear', 'Clear my data', () => { o.clear(); BL.toast('Your data was cleared.'); }, 'quiet small')), IMPT().privacyNote());
  }
  const errLine = (id, msg) => (msg ? h('p', { class: 'small imp-err', id: id, role: 'alert', text: msg }) : null);
  const assumeP = (id, text) => h('p', { class: 'small muted', id: id, text: 'What the analysis assumes. ' + text });

  // ---- film
  function filmOwn(box, redo) {
    const O = OWN.film, err = { msg: '' }, out = h('div', { class: 'stack' }), can = h('canvas', { id: 'det-own-film-canvas', class: 'qa-img', role: 'img', 'aria-label': 'Your scanned film', style: 'width:100%;max-width:520px;height:auto;background:var(--screen);cursor:crosshair;touch-action:none' }), roiBox = h('div', { class: 'stack' });
    const doseFor = r => r.dose;
    const setImg = res => {
      err.msg = ''; if (res.kind !== 'image') { err.msg = 'Load a scanned image (TIFF is best).'; return redo(); }
      O.img = res; O.rois = []; O.truth = null; redo();
    };
    const sample = () => { const s = ownSampleFilm(); O.img = s.img; O.rois = s.rects.map(r => ({ x0: r.x0, y0: r.y0, x1: r.x1, y1: r.y1, dose: r.dose === null ? NaN : r.dose, stats: ownRoi(s.img, r) })); O.truth = s.truth; O.ch = 'red'; O.fit = 'rational'; redo(); };
    const addRoi = (r, dose) => { if (!O.img) return; const st = ownRoi(O.img, r); if (st.n < 4) { BL.toast('That region is too small.'); return; } O.rois.push({ x0: st.x0, y0: st.y0, x1: st.x1, y1: st.y1, dose: dose === undefined ? NaN : dose, stats: st }); redo(); };
    box.appendChild(panel('Load a scanned film', [ownBar('film', { accept: ['image'], hint: 'Drop a scanned film (a TIFF with the pieces in it) here', title: 'Your scanned film', help: 'A scan of calibration pieces and the film to read, in transmission mode with no colour correction, as a 16-bit RGB TIFF if you can. Choose one colour channel below. You then mark regions on the image and give the dose of each.', onData: setImg, sample: sample, fail: m => { err.msg = m; redo(); }, clear: () => { O.img = null; O.rois = []; O.truth = null; redo(); } }), errLine('det-own-error', err.msg)]));
    if (!O.img) { box.appendChild(panel('Your result', [h('p', { class: 'small dim', text: 'Load a film scan, or try the sample, to calibrate it.' })])); return; }
    const img = O.img, ch = O.img.channels ? O.ch : 'red';
    const k = IMPT().toCanvas(Object.assign({}, O.img, { data: O.img.channels ? O.img.channels[ch] : O.img.data }), can, { maxW: 520, maxH: 360, invert: false });
    const ctx = can.getContext('2d');
    if (ctx) { ctx.lineWidth = 2; O.rois.forEach((r, i) => { ctx.strokeStyle = r.dose === 0 ? '#3ad' : isFinite(r.dose) ? '#fc4' : '#f6a'; ctx.strokeRect(r.x0 * k, r.y0 * k, (r.x1 - r.x0) * k, (r.y1 - r.y0) * k); ctx.fillStyle = ctx.strokeStyle; ctx.font = '12px sans-serif'; ctx.fillText(String(i + 1), r.x0 * k + 3, r.y0 * k + 13); }); }
    let drag = null;
    const at = ev => { const b = can.getBoundingClientRect(); return [(ev.clientX - b.left) / (b.width || can.width) * can.width / k, (ev.clientY - b.top) / (b.height || can.height) * can.height / k]; };
    can.addEventListener('pointerdown', ev => { drag = at(ev); });
    can.addEventListener('pointerup', ev => { if (!drag) return; const e = at(ev), d = drag; drag = null; if (Math.abs(e[0] - d[0]) > 3 && Math.abs(e[1] - d[1]) > 3) addRoi({ x0: d[0], y0: d[1], x1: e[0], y1: e[1] }); });
    const nIn = (id, label, v) => { const i = h('input', { class: 'input num', type: 'number', min: '0', step: '1', id: id, style: 'width:90px', 'aria-label': label }); i.value = String(v); return BL.field(label, i, id); };
    const xs = { x: 0, y: 0, w: 100, h: 100 };
    const fx = nIn('det-own-roi-x', 'x (px)', xs.x), fy = nIn('det-own-roi-y', 'y (px)', xs.y), fw = nIn('det-own-roi-w', 'width (px)', xs.w), fh = nIn('det-own-roi-h', 'height (px)', xs.h);
    const val = f => parseFloat(f.querySelector('input').value);
    const A = ownFilmFit(O.rois.filter(r => r.stats), ch, O.fit);
    const rows = O.rois.map((r, i) => {
      const di = h('input', { class: 'input num', type: 'number', step: 'any', id: 'det-own-roi-dose-' + i, style: 'width:90px', 'aria-label': 'Dose of region ' + (i + 1) + ', Gy; empty if unknown' }); di.value = isFinite(r.dose) ? String(r.dose) : '';
      di.addEventListener('change', () => { const v = parseFloat(di.value); r.dose = isFinite(v) ? v : NaN; redo(); });
      const p = A && A.pts ? A.pts[i] : null;
      return [i + 1, (r.x1 - r.x0) + ' × ' + (r.y1 - r.y0) + ' at ' + r.x0 + ', ' + r.y0, fmt.sig(r.stats.mean[ch], 5), fmt.pct(r.stats.sd[ch] / r.stats.mean[ch], 2), di, p && isFinite(p.hat) ? fmt.fix(p.hat, 3) : '–', p && !p.unknown && isFinite(p.res) ? pm(p.res, 3) : (p && p.unknown && isFinite(p.u) ? '± ' + fmt.fix(p.u, 3) : ''), button('det-own-roi-del-' + i, 'Remove', () => { O.rois.splice(i, 1); redo(); }, 'quiet small')];
    });
    const chCtl = img.channels ? segf('det-own-ch', 'Colour channel', CHN.map(c => [c, c]), O.ch, v => { O.ch = v; redo(); }) : null;
    box.appendChild(h('div', { class: 'split wide-side' }, h('div', { class: 'stack' }, panel('Mark the regions', [h('div', { class: 'row' }, chCtl, segf('det-own-fit', 'Calibration function', [['rational', 'Rational'], ['power', 'Power law']], O.fit, v => { O.fit = v; redo(); })), can,
      small('Drag across a piece to mark it (keep inside the piece, away from its edges). Or type the corner and size in pixels. Give each region its dose in gray: 0 for unexposed film, empty for the film you want to read.'),
      h('div', { class: 'row', style: 'align-items:flex-end' }, fx, fy, fw, fh, button('det-own-roi-add', 'Add this region', () => addRoi({ x0: val(fx), y0: val(fy), x1: val(fx) + val(fw), y1: val(fy) + val(fh) }), 'primary'))]),
      panel('Regions', [rows.length ? table([['#', 0], ['Region'], ['Mean pixel value', 1], ['Spread', 1], ['Dose (Gy)'], ['Dose by the fit (Gy)', 1], ['Residual, or uncertainty', 1], ['']], rows) : h('p', { class: 'small dim', text: 'No regions yet.' })])),
    h('div', { class: 'stack' }, panel('Your result', [out]))));
    BL.clear(out);
    if (!A || A.error) out.appendChild(h('p', { class: 'small', id: 'det-own-film-note', text: A ? A.error : 'Mark the regions.' }));
    else {
      const unk = A.pts.filter(p => p.unknown && isFinite(p.hat));
      out.appendChild(outs([['Unexposed film, pixel value', fmt.sig(A.u0, 5), ''], ['Fit, rms residual', fmt.fix(A.rms, 3), 'Gy'], ['Calibration regions', String(A.pts.filter(p => !p.unknown).length), '']]));
      if (unk.length) out.appendChild(table([['Region', 0], ['Dose by the fit', 1], ['Uncertainty from the scatter in the region', 1]], unk.map(p => [p.i + 1, fmt.fix(p.hat, 3) + ' Gy', '± ' + fmt.fix(p.u, 3) + ' Gy'])));
      else out.appendChild(h('p', { class: 'small dim', text: 'Add a region with no dose to read an unknown film.' }));
      out.appendChild(h('div', { id: 'det-own-film-unknown', hidden: true, text: unk.length ? fmt.fix(unk[0].hat, 3) : '' }));
      const all = CHN.filter(c => img.channels || c === 'red').map(c => ({ c: c, a: ownFilmFit(O.rois, c, O.fit) })).filter(x => x.a && !x.a.error);
      if (all.length > 1) out.appendChild(table([['Channel', 0], ['rms residual of the calibration (Gy)', 1]], all.map(x => [x.c + (x.c === ch ? ' (shown)' : ''), fmt.fix(x.a.rms, 3)])));
      if (O.truth !== null && O.truth !== undefined) out.appendChild(h('p', { class: 'small', id: 'det-own-film-truth', text: 'Sample: the film to read was given ' + O.truth + ' Gy.' }));
      const c1 = chart({ aspect: 0.55, maxH: 300 }); out.appendChild(c1.el);
      const dmax = Math.max.apply(null, A.pts.filter(p => !p.unknown).map(p => p.dose)) * 1.1, curve = [];
      for (let i = 0; i <= 80; i++) { const d = dmax * i / 80; let od = NaN; if (A.kind === 'rational') od = -Math.log10(A.fit.a + A.fit.b / (d - A.fit.c)); else { let lo = 0, hi = 3; for (let q = 0; q < 50; q++) { const m = (lo + hi) / 2; if (A.fit.dose(m) < d) lo = m; else hi = m; } od = (lo + hi) / 2; } curve.push([d, od]); }
      c1.set({ x: { label: 'Dose (Gy)', name: 'Dose', unit: 'Gy', min: 0, max: dmax }, y: { label: 'Net optical density, ' + ch + ' channel', min: 0 }, series: [{ name: 'Calibration regions', color: '--s1', pts: crosses(A.pts.filter(p => !p.unknown).map(p => [p.dose, p.od]), dmax * 0.012, 0.01) }, { name: 'The fit', color: '--s2', pts: curve }].concat(unk.length ? [{ name: 'Region to read', color: '--s3', pts: crosses(unk.map(p => [p.hat, p.od]), dmax * 0.012, 0.01) }] : []), legendAlways: true, label: 'Your calibration curve' });
    }
    box.appendChild(assumeP('det-own-film-assume', 'Pixel values are proportional to the light transmitted by the film, with no scanner correction, so that the response relative to unexposed film is X = pixel ÷ unexposed pixel and the net optical density is −log10 X. Every region is uniform, away from the edges of its piece, and every piece was scanned in the same place and at the same time after exposure (see the lateral response and waiting-time experiments). The rational function is X = a + b ÷ (D − c); the power law is D = p·netOD + q·netOD^n. The uncertainty shown is from the scatter of pixels inside the region only: it does not include the scanner, the film batch, or the calibration doses.'));
    box.appendChild(limits('One scan, one calibration. The fit passes close to every point by design (three parameters for the calibration regions); look at the residuals, and use more regions than the minimum. A dose outside the calibrated range is extrapolation.'));
  }

  // ---- Jaffé plot
  function ionOwn(box, redo) {
    const O = OWN.jaffe, err = { msg: '' };
    const load = res => {
      err.msg = ''; if (res.kind !== 'table' || !res.map || !res.map.v) { err.msg = 'Load a table with a voltage column and a reading column.'; return redo(); }
      const rows = []; res.map.v.values.forEach((v, i) => { const q = res.map.q.values[i]; if (typeof v === 'number' && typeof q === 'number' && v > 0 && q > 0) rows.push({ v: v, q: Math.abs(q) }); });
      if (rows.length < 4) { err.msg = 'At least four readings with a voltage and a charge are needed.'; return redo(); }
      O.rows = rows; O.truth = null; O.name = res.name; const vs = [...new Set(rows.map(r => r.v))].sort((a, b) => a - b); if (!vs.includes(O.v0)) O.v0 = vs[vs.length - 1]; if (!vs.includes(O.vh)) O.vh = O.v0; if (!vs.includes(O.vl)) O.vl = vs[0]; redo();
    };
    const sample = () => { const s = ownSampleJaffe(); O.rows = s.rows; O.truth = s.truth; O.name = 'sample readings'; O.p = 1; O.v0 = 300; O.vh = 300; O.vl = 150; O.vmax = 1000; redo(); };
    box.appendChild(panel('Load your readings', [ownBar('jaffe', { accept: ['table'], hint: 'Drop a CSV of voltage and reading here', title: 'Readings at several voltages', help: 'One row for each reading: the polarising voltage and the charge or reading (any unit). Repeat readings at one voltage are fine.', columns: [{ id: 'v', label: 'Voltage', units: [['V', 1], ['kV', 1000]], match: /volt|^v\b|hv/i, index: 0 }, { id: 'q', label: 'Reading', match: /read|charge|^q|nc|signal|m\b/i, index: 1 }], onData: load, sample: sample, dialogSample: () => 'Voltage (V),Reading (nC)\n' + ownSampleJaffe().rows.map(r => r.v + ',' + r.q.toFixed(5)).join('\n'), fail: m => { err.msg = m; redo(); }, clear: () => { O.rows = null; O.truth = null; redo(); } }), errLine('det-own-error', err.msg)]));
    if (!O.rows) { box.appendChild(panel('Your result', [h('p', { class: 'small dim', text: 'Load your readings, or try the sample.' })])); return; }
    const vs = [...new Set(O.rows.map(r => r.v))].sort((a, b) => a - b), opt = vs.map(v => [v, v + ' V']);
    const R = ownJaffe(O.rows, O), out = h('div', { class: 'stack' }), ch = chart({ aspect: 0.5, maxH: 320 });
    box.appendChild(panel('Settings', [h('div', { class: 'row', style: 'align-items:flex-end' }, segf('det-own-jf-beam', 'Beam', [[1, 'Pulsed or pulsed-scanned (1/V)'], [2, 'Continuous (1/V²)']], O.p, v => { O.p = +v; redo(); }),
      pick('det-own-jf-v0', 'Operating voltage', opt, O.v0, v => { O.v0 = +v; redo(); }), pick('det-own-jf-vh', 'Two-voltage: high', opt, O.vh, v => { O.vh = +v; redo(); }), pick('det-own-jf-vl', 'Two-voltage: low', opt, O.vl, v => { O.vl = +v; redo(); }),
      numBox('det-own-jf-max', 'Fit readings up to', O.vmax, { min: 10, max: 100000, unit: 'V' }, v => { O.vmax = v; redo(); }))]));
    if (R.error) out.appendChild(h('p', { class: 'small', id: 'det-own-jf-note', text: R.error }));
    else {
      out.appendChild(outs([['Charge at infinite voltage, Q_sat', fmt.sig(R.qsat, 5), 'reading unit'], ['Recombination correction at ' + O.v0 + ' V (Jaffé)', fmt.fix(R.pion, 4), ''], ['Line fitted to', R.n + ' readings, R² = ' + fmt.fix(R.r2, 5), '']]));
      out.appendChild(table([['Method', 0], ['Correction at ' + O.vh + ' V', 1], ['Against the Jaffé value', 1]], [['Jaffé plot, straight line', fmt.fix(R.pion, 4), ''], ['Two voltages, ' + O.vh + ' and ' + O.vl + ' V (' + (O.p === 2 ? 'continuous-beam formula, TG-51' : 'pulsed-beam formula, TG-51') + ')', isFinite(R.two) ? fmt.fix(R.two, 4) : '–', isFinite(R.two) ? pm(100 * (R.two / R.pion - 1), 2) + '%' : '']]));
      out.appendChild(h('div', { id: 'det-own-jf-result', hidden: true, text: fmt.fix(R.qsat, 4) + ' ' + fmt.fix(R.pion, 5) }));
      if (R.pion > 1.05) out.appendChild(small('The correction is above 1.05. TG-51 says to use another chamber here, and the two-voltage formula is no longer safe.'));
      if (R.r2 < 0.999) out.appendChild(small('The points do not lie on a straight line (R² below 0.999). The linear model fails when the recombination is large, when there is leakage or a polarity effect, or if the readings were not taken in the same conditions: look at the plot and drop the highest voltage points.'));
      if (O.truth) out.appendChild(h('p', { class: 'small', id: 'det-own-jf-truth', text: 'Sample: the readings were made with Q_sat = ' + O.truth.qsat + ' and a correction of ' + O.truth.pion + ' at 300 V.' }));
      const xmax = Math.max.apply(null, R.pts.map(p => p[0])) * 1.08; ch.set({ x: { label: O.p === 2 ? '1 ÷ V² (V⁻²)' : '1 ÷ V (V⁻¹)', name: O.p === 2 ? '1/V²' : '1/V', min: 0, max: xmax }, y: { label: '1 ÷ Q', min: Math.min(R.fit.intercept, Math.min.apply(null, R.pts.map(p => p[1]))) * 0.998 }, series: [{ name: 'Your readings', color: '--s1', pts: crosses(R.pts, xmax * 0.01, (Math.max.apply(null, R.pts.map(p => p[1])) - R.fit.intercept) * 0.03) }, { name: 'Straight line', color: '--s2', pts: [[0, R.fit.intercept], [xmax, R.fit.intercept + R.fit.slope * xmax]] }], legendAlways: true, label: 'Jaffé plot of your readings' });
    }
    box.appendChild(h('div', { class: 'split even' }, panel('Your Jaffé plot', [ch.el]), panel('Your result', [out])));
    box.appendChild(assumeP('det-own-jf-assume', 'Every reading is the charge for the same dose (same monitor units, same set-up, same polarity), corrected for nothing else, and the voltage is the one across the chamber. For a pulsed beam 1/Q is a straight line against 1/V near saturation, and for a continuous beam against 1/V²; Q_sat is where the line meets the axis. The two-voltage values use the TG-51 formulae and the mean reading at each of the two voltages you pick.'));
  }

  // ---- TLD batch
  function tlOwn(box, redo) {
    const O = OWN.tld, err = { msg: '' };
    const cols = [{ id: 'id', label: 'Chip', match: /chip|element|id|tld|no|name/i, index: 0 }, { id: 'q', label: 'Reading', match: /read|nc|signal|charge|value|q/i, index: 1 }];
    const rowsOf = res => { const out = []; res.map.id.values.forEach((id, i) => { const q = res.map.q.values[i]; if (typeof q === 'number' && q > 0) out.push({ id: String(id), q: q }); }); return out; };
    const loadCal = res => { err.msg = ''; if (res.kind !== 'table' || !res.map) { err.msg = 'Load a table with a chip column and a reading column.'; return redo(); } const rows = rowsOf(res); if (rows.length < 6) { err.msg = 'At least six readings are needed.'; return redo(); } O.cal = rows; O.truth = null; redo(); };
    const loadMeas = res => { err.msg = ''; if (res.kind !== 'table' || !res.map) { err.msg = 'Load a table with a chip column and a reading column.'; return redo(); } O.meas = rowsOf(res); redo(); };
    const sample = () => { const s = ownSampleTld(); O.cal = s.cal; O.meas = s.meas; O.dose = s.dose; O.truth = { ecc: s.truthEcc, dose: s.truthDose, ids: s.ids }; redo(); };
    const csv = (rows) => 'Chip,Reading (nC)\n' + rows.map(r => r.id + ',' + r.q.toFixed(3)).join('\n');
    box.appendChild(panel('Load the calibration readings', [ownBar('tld', { accept: ['table'], hint: 'Drop a CSV of chip and reading here (the batch irradiated to one known dose)', title: 'TLD calibration readings', help: 'One row for each reading: the chip number and the reading in nC (or any unit). Give a chip several rows if you irradiated it more than once. All chips must have had the same dose.', columns: cols, onData: loadCal, sample: sample, dialogSample: () => csv(ownSampleTld().cal), fail: m => { err.msg = m; redo(); }, clear: () => { O.cal = null; O.meas = null; O.truth = null; redo(); } }), errLine('det-own-error', err.msg),
      h('div', { class: 'row', style: 'align-items:flex-end' }, numBox('det-own-tld-dose', 'Calibration dose', O.dose, { min: 0.001, max: 100, unit: 'Gy' }, v => { O.dose = v; redo(); }), button('det-own-tld-meas', 'Load readings of the same chips after an unknown exposure', () => IMPT().open({ accept: ['table'], title: 'TLD readings to correct', help: 'The same chips, read after the exposure whose dose you want. One reading for each chip.', columns: cols, onData: loadMeas, sample: () => csv(ownSampleTld().meas) }), 'quiet'))]));
    if (!O.cal) { box.appendChild(panel('Your result', [h('p', { class: 'small dim', text: 'Load your calibration readings, or try the sample.' })])); return; }
    const R = ownTld(O.cal, O.dose, O.meas), out = h('div', { class: 'stack' }), ch = chart({ aspect: 0.5, maxH: 280 });
    if (R.error) out.appendChild(h('p', { class: 'small', id: 'det-own-tld-note', text: R.error }));
    else {
      out.appendChild(outs([['Chips', String(R.ids.length), ''], ['Mean reading per gray', fmt.fix(R.perGy, 2), 'per Gy'], ['Chip-to-chip spread', fmt.pct(R.spread, 2), '1 s.d.'], ['Repeatability of one chip', isFinite(R.repeat) ? fmt.pct(R.repeat, 2) : 'one reading each', isFinite(R.repeat) ? '1 s.d.' : '']]));
      out.appendChild(table([['Chip', 0], ['Readings', 1], ['Mean reading', 1], ['Element correction coefficient', 1]], R.ids.map((id, i) => [id, O.cal.filter(r => r.id === id).length, fmt.fix(R.mean[i], 2), fmt.fix(R.ecc[i], 4)])));
      if (R.meas) { out.appendChild(outs([['Dose, mean of uncorrected chips', fmt.fix(R.meas.mRaw, 3), 'Gy'], ['Spread, uncorrected', fmt.pct(R.meas.sRaw, 2), ''], ['Dose, with the coefficients', fmt.fix(R.meas.mCor, 3), 'Gy'], ['Spread, corrected', fmt.pct(R.meas.sCor, 2), '']])); out.appendChild(h('div', { id: 'det-own-tld-result', hidden: true, text: fmt.fix(R.meas.mCor, 4) + ' ' + fmt.fix(R.meas.sRaw, 5) + ' ' + fmt.fix(R.meas.sCor, 5) })); if (R.meas.missing.length) out.appendChild(small('These chips in the second table are not in the calibration and were left out: ' + R.meas.missing.join(', ') + '.')); }
      if (O.truth) out.appendChild(h('p', { class: 'small', id: 'det-own-tld-truth', text: 'Sample: the chips were drawn with a 4% spread in sensitivity, and the unknown exposure was ' + O.truth.dose + ' Gy.' }));
      ch.set({ x: { label: 'Chip number', name: 'Chip', min: 0, max: R.ids.length + 1 }, y: { label: 'Element correction coefficient', min: Math.min(0.9, Math.min.apply(null, R.ecc) * 0.99) }, series: [{ name: 'Your chips', color: '--s1', pts: crosses(R.ecc.map((v, i) => [i + 1, v]), 0.12, 0.003) }], label: 'Element correction coefficient for each chip' });
    }
    box.appendChild(h('div', { class: 'split even' }, panel('Your result', [out]), panel('The coefficients', [ch.el])));
    box.appendChild(assumeP('det-own-tld-assume', 'All the chips were irradiated together to the same dose, annealed and read with one procedure, and the readings are in one unit. A chip’s coefficient is the mean reading of the batch divided by the mean reading of that chip, so a chip that reads high is turned down. The coefficients hold for the same batch, reader and dose range: the response is not corrected for supralinearity or fading here, and they should be renewed on a schedule.'));
  }

  const TABS = [['ion', 'Chambers'], ['diode', 'Diodes'], ['tl', 'TLD, OSL'], ['film', 'Film'], ['solid', 'Solid state'], ['std', 'Standards'], ['cmp', 'Compare']];
  const MISSIONS = [
    { id: 'det-choose', section: 'detectors', title: 'Choose the right detector, six times', level: 1, preset: 'choose',
      goal: 'Six clinical situations, one detector for each. Answer all six: two points for a good choice, one for a possible one.',
      steps: ['Pick a detector for a situation and read why the others fall short', 'Answer all six situations', 'Score 9 or more of 12'], hint: 'Think about size against the field, energy dependence, and whether you need the answer now.',
      learn: 'No detector is best everywhere. The choice follows the measurement: the size of the volume against the field, the energy and dose-rate response, and whether the reading is needed at once or after processing.',
      stars: ['All six answered', 'Score 9 or more of 12', 'Perfect score, 12 of 12'] },
    { id: 'det-sat', section: 'detectors', title: 'Find a safe operating voltage', level: 2, preset: 'saturation',
      goal: 'Choose a polarising voltage so that the recombination correction is small but the chamber is not yet multiplying charge (gain below 1.0005). One star is a correction under 0.5 per cent, two under 0.4 per cent, three under 0.37 per cent: the window is narrow.',
      steps: ['Guess the loss at 150 V', 'Change the operating voltage', 'Bring the correction under 0.5 per cent without multiplication'], hint: 'The plateau is not flat for ever: above a few hundred volts the charge starts to multiply.',
      learn: 'Collected charge rises with voltage as recombination falls, then flattens. Operating on the plateau makes the reading insensitive to small voltage changes, and the residual loss is corrected with a measured recombination factor.',
      stars: ['Correction under 0.5 per cent', 'Under 0.4 per cent', 'Under 0.37 per cent, no multiplication'] },
    { id: 'det-film', section: 'detectors', title: 'Read an unknown film to 3 per cent', level: 3, preset: 'film',
      goal: 'Calibrate the film, measure the unknown piece and reveal its true dose. Your estimate must be within 3 per cent of it.',
      steps: ['Run the calibration', 'Measure the unknown film', 'Reveal the true dose'], hint: 'More calibration pieces and more scans per piece narrow the scatter.',
      learn: 'A film calibration is only as good as its repeat measurements: the uncertainty on an unknown dose comes from the whole chain, scanner noise included, which is why a result is quoted with its spread.',
      stars: ['Within 3 per cent', 'Within 2 per cent', 'Within 1 per cent'] },
  ];
  W3.missions(MISSIONS);
  const PRESET = { ownfilm: ['film', 'own'], ownjaffe: ['ion', 'own'], owntld: ['tl', 'own'], saturation: ['ion', 'sat'], jaffe: ['ion', 'jaffe'], polarity: ['ion', 'pol'], diode: ['diode', 'invivo'], tld: ['tl', 'glow'], osl: ['tl', 'osl'], film: ['film', 'cal'], mosfet: ['solid', 'mosfet'], calorimeter: ['std', 'cal'], choose: ['cmp', 'choose'] };
  BL.addSection('physics', 'detectors', 'Detector lab', 50);
  BL.addPresets('detectors', [{ id: 'ownfilm', title: 'Your own film: calibrate a scan' }, { id: 'ownjaffe', title: 'Your own readings: a Jaffé plot' }, { id: 'owntld', title: 'Your own TLD chips: batch calibration' }, { id: 'saturation', title: 'Ion chamber: the saturation curve' }, { id: 'jaffe', title: 'Ion chamber: Jaffé plot and the two-voltage method' }, { id: 'polarity', title: 'Ion chamber: polarity, leakage and stem' },
    { id: 'diode', title: 'Diode: in-vivo correction factors' }, { id: 'tld', title: 'TLD: the glow curve' }, { id: 'osl', title: 'OSL: depletion and bleaching' }, { id: 'film', title: 'Radiochromic film: calibration' },
    { id: 'mosfet', title: 'MOSFET: threshold shift and lifetime' }, { id: 'calorimeter', title: 'Calorimetry: a run and its analysis' }, { id: 'choose', title: 'Choose the detector' }]);
  BL.detectorsLab = { missions: MISSIONS };
  // Starting a mission puts the page it uses back to a first visit's settings (the page keeps its settings between visits): the chamber, the
  // voltage and the dose per pulse of the saturation page, the channel, set and fit of the film pages with any calibration and unknown film,
  // and the answers given to the six situations. A setting or answer made before Start is not the trainee's work on the mission. The preset
  // then sets the experiment when the page is entered again, right after this event.
  if (BL.missions && BL.missions.on) BL.missions.on(ev => {
    if (!ev || ev.type !== 'start' || !ev.mission || ev.mission.section !== 'detectors') return;
    const pr = PRESET[ev.mission.preset], o = Object.assign({}, BL.store.get('detectors', {}) || {});
    if (pr && o[pr[0]] !== undefined) { delete o[pr[0]]; BL.store.set('detectors', o); }
  });
  BL.views.detectors = {
    enter(root, arg) {
      loadState();
      if (arg && PRESET[arg]) { S.tab = PRESET[arg][0]; S[S.tab].exp = PRESET[arg][1]; }
      if (!TABS.some(t => t[0] === S.tab)) S.tab = 'ion';
      const wb = BL.ui.workbench({ id: 'det-wb', eyebrow: 'Physics lab', title: 'Detector lab', purpose: 'Every dosimeter used in radiotherapy as a small experiment: take the readings, find the corrections, and see where each detector stops being ideal.', presets: { view: 'detectors', current: arg } });
      const wrap = h('div', { class: 'wrap wb stack', id: 'det' }, wb.head, wb.dock);
      root.appendChild(wrap);
      const tabs = BL.ui.tabs({ id: 'det-tab', items: TABS.map(t => [t[0], t[1]]), value: S.tab, label: 'Detector families', onChange: t => show(t) }), body = h('div', { class: 'stack', id: 'det-body' });
      // the tabs, with the section's missions button at their right end (so no idle mission bar), then one quiet line, then the page
      const tabRow = h('div', { class: 'tabrow-det', id: 'det-tabrow' }, h('div', { class: 'grow' }, tabs), wb.dock && wb.dock.button ? wb.dock.button : null);
      BL.addStyle('det-calm', '.tabrow-det{display:flex;align-items:center;gap:10px}.tabrow-det>.grow{flex:1 1 auto;min-width:0}#det-body .card,#det-body .panel{background:transparent;border-width:1px 0 0;border-radius:0;box-shadow:none}#det-body .card.pad{padding-left:0;padding-right:0}#det-body .panel>header,#det-body .panel>.body{padding-left:0;padding-right:0}');
      wrap.appendChild(tabRow); wrap.appendChild(body);
      W3.hint({ stageEl: tabRow }, 'det-try', 'guess the loss at 150 V, then change the operating voltage on the saturation curve (Chambers page).');
      const show = t => {
        killCharts(); S.tab = t; save();
        if (tabs.set) tabs.set(t);
        BL.clear(body);
        (BUILD[t] || BUILD.ion)(body);
      };
      show(S.tab);
    },
    leave() { killCharts(); },
  };
})();
