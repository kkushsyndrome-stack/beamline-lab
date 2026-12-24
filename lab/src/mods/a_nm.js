/* Beamline Lab nuclear medicine lab, the calculations (BL.nm): activity measurement, the gamma camera, SPECT and PET, and radionuclide therapy dosimetry.
 * The page that uses them is src/mods/nm.js; this file loads first (the a_ prefix) and holds no page code. The pure functions are in BL.nm so that the tests and the tutorials reproduce every number. Everything is a teaching model:
 * decay data marked "read" come from the LNHB recommended-data tables (notes: published_brachy_kv_ct_2.md section 1, and TG-43U1
 * for I-125); every other half-life, energy, tolerance and instrument value is labelled typical or a teaching value of this program.
 * Attenuation data and the Monte Carlo come from the program's own engine (BeamEngine). Lengths in cm unless a name says mm. */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt, ui = BL.ui;
  const NM = {};

  // ---------------------------------------------------------------- random numbers (seeded, so a run can be repeated)
  function rng(seed) {
    let a = ((seed || 1) * 2654435761 + 12345) >>> 0, spare = null;
    const u = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    for (let i = 0; i < 4; i++) u();
    const g = () => { if (spare !== null) { const s = spare; spare = null; return s; } let x, y, r; do { x = 2 * u() - 1; y = 2 * u() - 1; r = x * x + y * y; } while (r >= 1 || r === 0); const f = Math.sqrt(-2 * Math.log(r) / r); spare = y * f; return x * f; };
    const pois = m => { if (!(m > 0)) return 0; if (m < 30) { const L = Math.exp(-m); let k = 0, p = 1; do { k++; p *= u(); } while (p > L); return k - 1; } return Math.max(0, Math.round(m + Math.sqrt(m) * g())); };
    return { u: u, g: g, pois: pois };
  }
  NM.rng = rng;
  const LN2 = Math.LN2, HPY = 365.2422 * 24;            // hours per year
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

  // ---------------------------------------------------------------- radionuclides
  // hl: half-life in hours. read: true when the value was read from the LNHB recommended-data table (or TG-43U1 for I-125) for this program's notes.
  // E: the photon energy that matters for a camera or calibrator (keV); eRead: that energy was read. All others are typical values, said so on screen.
  const NUC = {
    tc99m: { n: 'Tc-99m', hl: 6.0067, read: true, src: 'LNHB', E: 140.511, eRead: true, use: 'Gamma camera, SPECT' },
    f18: { n: 'F-18', hl: 1.82890, read: true, src: 'LNHB', E: 511, eRead: false, use: 'PET' },
    i131: { n: 'I-131', hl: 8.0233 * 24, read: true, src: 'LNHB', E: 364, eRead: false, use: 'Therapy, camera' },
    y90: { n: 'Y-90', hl: 2.6684 * 24, read: true, src: 'LNHB', E: 0, eRead: false, use: 'Therapy (beta only)' },
    au198: { n: 'Au-198', hl: 2.6943 * 24, read: true, src: 'LNHB', E: 411.80205, eRead: true, use: 'Historic therapy, brachytherapy' },
    cs137: { n: 'Cs-137', hl: 30.018 * HPY, read: true, src: 'LNHB', E: 661.655, eRead: true, use: 'Reference source' },
    co60: { n: 'Co-60', hl: 5.2711 * HPY, read: true, src: 'LNHB', E: 1332.492, eRead: true, use: 'Reference source' },
    ir192: { n: 'Ir-192', hl: 73.827 * 24, read: true, src: 'LNHB', E: 0, eRead: false, use: 'Brachytherapy' },
    i125: { n: 'I-125', hl: 59.40 * 24, read: true, src: 'TG-43U1 Table XIII', E: 28.37, eRead: true, use: 'Brachytherapy, assays' },
    lu177: { n: 'Lu-177', hl: 6.65 * 24, read: false, src: 'typical', E: 208, eRead: false, use: 'Therapy, camera' },
    ga68: { n: 'Ga-68', hl: 67.7 / 60, read: false, src: 'typical', E: 511, eRead: false, use: 'PET' },
    ga67: { n: 'Ga-67', hl: 3.26 * 24, read: false, src: 'typical', E: 185, eRead: false, use: 'Gamma camera' },
    in111: { n: 'In-111', hl: 2.80 * 24, read: false, src: 'typical', E: 171, eRead: false, use: 'Gamma camera' },
    tl201: { n: 'Tl-201', hl: 73.0, read: false, src: 'typical', E: 71, eRead: false, use: 'Gamma camera (X-rays)' },
    i123: { n: 'I-123', hl: 13.2, read: false, src: 'typical', E: 159, eRead: false, use: 'Gamma camera, SPECT' },
    mo99: { n: 'Mo-99', hl: 66, read: false, src: 'typical', E: 740, eRead: false, use: 'Generator parent' },
    co57: { n: 'Co-57', hl: 271.7 * 24, read: false, src: 'typical', E: 122, eRead: false, use: 'Reference source' },
    ba133: { n: 'Ba-133', hl: 10.5 * HPY, read: false, src: 'typical', E: 356, eRead: false, use: 'Reference source' },
  };
  NM.NUC = NUC;
  const nucName = k => (NUC[k] ? NUC[k].n : k);
  NM.hlLabel = k => { const n = NUC[k]; if (!n) return ''; const hl = n.hl; return hl < 1 ? fmt.sig(hl * 60, 4) + ' min' : hl < 48 ? fmt.sig(hl, 5) + ' h' : hl < 24 * 365 * 2 ? fmt.sig(hl / 24, 5) + ' d' : fmt.sig(hl / HPY, 5) + ' a'; };
  NM.decayFactor = (t, hl) => Math.exp(-LN2 * t / hl);                       // t and hl in the same unit
  NM.timeTo = (frac, hl) => -hl * Math.log(frac) / LN2;                      // time for the activity to fall to a fraction
  // Daughter activity in a parent-daughter generator (transient equilibrium when the parent is the longer-lived): hours, activities in MBq.
  // branch: share of parent decays that feed the daughter (0.875 is a typical value for Mo-99 to Tc-99m, not read).
  NM.generator = function (Ap0, hlP, hlD, branch, t, Ad0) {
    const lp = LN2 / hlP, ld = LN2 / hlD, b = branch === undefined ? 1 : branch;
    const grow = b * Ap0 * ld / (ld - lp) * (Math.exp(-lp * t) - Math.exp(-ld * t));
    return grow + (Ad0 || 0) * Math.exp(-ld * t);
  };
  NM.generatorPeak = (hlP, hlD) => { const lp = LN2 / hlP, ld = LN2 / hlD; return Math.log(ld / lp) / (ld - lp); };   // time of maximum daughter activity, h

  // ---------------------------------------------------------------- engine data: attenuation of water, lead and other materials
  const EN = () => globalThis.BeamEngine;
  const matOf = key => { const e = EN(); return e && e.MATS.find(m => m.key === key); };
  // linear attenuation coefficient (cm-1) of an engine material at E keV; photon-only fall-back values are not used: without the engine it returns 0
  NM.mu = function (key, keV) { const m = matOf(key), e = EN(); if (!m || !e) return 0; const E = Math.max(0.011, keV / 1000); return m.muX ? m.muX(E) : e.tab(m.mu, E); };   // muX reads the tables exactly, also at an absorption edge
  NM.muWater = keV => NM.mu('water', keV);

  // ---------------------------------------------------------------- dose calibrator: response model, constancy, linearity, geometry, accuracy
  // The teaching values used for pass and fail. They are this program's choices, not the limits of a protocol: use your own protocol's values on the job.
  const TEACH = { constWarn: 3, constAct: 5, linAct: 5, geoAct: 5, accAct: 5, corAct: 0.5, uniAct: 3, sensAct: 10 };
  NM.TEACH = TEACH;
  // reading of a calibrator for a true activity A (MBq): bias (fraction), sat (MBq, 0 for none: reading = A / (1 + A / sat)), off (MBq), noise (fraction, 1 s.d.)
  NM.calReading = function (A, o, r) {
    o = o || {};
    let m = A * (1 + (o.bias || 0)) / (1 + (o.sat > 0 ? A / o.sat : 0)) + (o.off || 0);
    if (o.noise > 0 && r) m *= 1 + o.noise * r.g();
    return m;
  };
  // Daily constancy with a long-lived reference source. days: array; A0: true activity on day 0 (MBq). Scenarios change the instrument, not the source.
  NM.constancySeries = function (o, seed) {
    const r = rng(seed || 1), n = o.n || 30, hl = o.hl, days = [], rd = [];
    for (let i = 0; i < n; i++) {
      const d = o.days ? o.days[i] : i, A = o.A0 * NM.decayFactor(d * 24, hl);
      let gain = 1;
      if (o.scn === 'drift') gain = 1 + (o.rate || -0.0025) * d;
      else if (o.scn === 'step') gain = d >= (o.stepDay || 12) ? 1 + (o.step || 0.06) : 1;
      else if (o.scn === 'outlier') gain = d === (o.stepDay || 17) ? 1 + (o.step || 0.09) : 1;
      days.push(d); rd.push(NM.calReading(A * gain, { bias: o.bias || 0, noise: o.noise === undefined ? 0.004 : o.noise }, r));
    }
    return { days: days, readings: rd };
  };
  // Constancy analysis, the same function for simulated and for the trainee's readings. days in days; hlH half-life in hours (0 or null: no decay correction);
  // baseline from the first nb readings (each corrected to the first day). Deviation in percent from the decay-corrected baseline.
  NM.constancyAnalysis = function (days, rd, o) {
    o = o || {};
    const n = Math.min(days.length, rd.length), nb = Math.max(1, Math.min(o.nb || 3, n)), hl = o.hlH > 0 ? o.hlH : 0;
    const df = d => (hl ? NM.decayFactor((d - days[0]) * 24, hl) : 1);
    let b = 0; for (let i = 0; i < nb; i++) b += rd[i] / df(days[i]); b /= nb;
    const exp = [], dev = [];
    for (let i = 0; i < n; i++) { exp.push(b * df(days[i])); dev.push(100 * (rd[i] / exp[i] - 1)); }
    const warn = o.warn === undefined ? TEACH.constWarn : o.warn, act = o.act === undefined ? TEACH.constAct : o.act;
    let max = 0, nw = 0, na = 0, first = -1;
    for (let i = 0; i < n; i++) { const a = Math.abs(dev[i]); if (a > max) max = a; if (a > act) { na++; if (first < 0) first = i; } else if (a > warn) nw++; }
    // trend: least-squares slope of the deviation against day
    let sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (let i = 0; i < n; i++) { sx += days[i]; sy += dev[i]; sxx += days[i] * days[i]; sxy += days[i] * dev[i]; }
    const den = n * sxx - sx * sx, slope = den > 0 ? (n * sxy - sx * sy) / den : 0, icpt = (sy - slope * sx) / n;
    let ss = 0; for (let i = 0; i < n; i++) { const e = dev[i] - (icpt + slope * days[i]); ss += e * e; }
    const se = n > 2 && den > 0 ? Math.sqrt(ss / (n - 2) * n / den) : Infinity;
    let sd = 0; for (let i = 0; i < n; i++) sd += dev[i] * dev[i]; sd = Math.sqrt(sd / Math.max(1, n));
    return { n: n, baseline: b, expected: exp, dev: dev, max: max, rms: sd, nWarn: nw, nAction: na, firstAction: first, slope: slope, slopeErr: se, trend: Math.abs(slope) > 3 * se && Math.abs(slope * (days[n - 1] - days[0])) > warn, warn: warn, act: act };
  };
  // Linearity by the decay method: readings M at times t (h) of one decaying source. The reference line is a straight line in ln M fitted to the readings
  // below frac (default 0.2) of the largest reading, where the instrument is assumed linear; the deviation of each reading from that line (percent) is the result.
  NM.linearityAnalysis = function (t, M, o) {
    o = o || {};
    const n = Math.min(t.length, M.length), mx = Math.max.apply(null, M.slice(0, n)), frac = o.frac || 0.2;
    let idx = []; for (let i = 0; i < n; i++) if (M[i] > 0 && M[i] <= frac * mx) idx.push(i);
    if (idx.length < 3) { idx = []; for (let i = 0; i < n; i++) if (M[i] > 0) idx.push(i); idx.sort((a, b) => M[a] - M[b]); idx = idx.slice(0, Math.max(3, Math.ceil(n / 2))); }
    let sx = 0, sy = 0, sxx = 0, sxy = 0; const k = idx.length;
    for (const i of idx) { sx += t[i]; sy += Math.log(M[i]); sxx += t[i] * t[i]; sxy += t[i] * Math.log(M[i]); }
    const den = k * sxx - sx * sx, sl = den ? (k * sxy - sx * sy) / den : 0, ic = (sy - sl * sx) / k;
    const hlFit = sl < 0 ? LN2 / -sl : Infinity, dev = [], line = [];
    for (let i = 0; i < n; i++) { const e = Math.exp(ic + sl * t[i]); line.push(e); dev.push(M[i] > 0 ? 100 * (M[i] / e - 1) : NaN); }
    let max = 0, at = -1; for (let i = 0; i < n; i++) if (isFinite(dev[i]) && Math.abs(dev[i]) > max) { max = Math.abs(dev[i]); at = i; }
    const hlNom = o.hlH > 0 ? o.hlH : 0;
    return { n: n, fitIdx: idx, hlFit: hlFit, hlDiff: hlNom ? 100 * (hlFit / hlNom - 1) : null, line: line, dev: dev, max: max, at: at, act: o.act === undefined ? TEACH.linAct : o.act };
  };
  // A decay-method run on the simulated instrument: A0 (MBq) at time zero, times t (h), the instrument's saturation and noise
  NM.linearitySeries = function (o, seed) {
    const r = rng(seed || 3), t = o.t || [0, 2, 4, 6, 8, 12, 18, 24, 30, 36, 48], true_ = [], M = [];
    for (const x of t) { const A = o.A0 * NM.decayFactor(x, o.hl); true_.push(A); M.push(NM.calReading(A, { sat: o.sat, off: o.off, noise: o.noise === undefined ? 0.003 : o.noise }, r)); }
    return { t: t, A: true_, M: M };
  };
  // Shielded sleeve method. f: true transmission of each nested sleeve (1 for none); a calibration run at a low activity finds each sleeve's factor, then the
  // same source is read through each sleeve at a high activity. The deviation (percent) of reading through sleeve k from f_k times the unshielded reading is the result.
  NM.sleeveRun = function (o, seed) {
    const r = rng(seed || 5), f = o.f || [1, 0.62, 0.38, 0.22, 0.12], ins = { sat: o.sat, off: 0, noise: o.noise === undefined ? 0.003 : o.noise }, lowIns = { sat: 0, off: 0, noise: o.lowNoise === undefined ? 0.002 : o.lowNoise };
    const Mlow = f.map(x => NM.calReading(o.low * x, lowIns, r)), Mhi = f.map(x => NM.calReading(o.A * x, ins, r)), rows = [];
    for (let k = 0; k < f.length; k++) {
      const fk = Mlow[k] / Mlow[0];               // the sleeve factor found at low activity
      rows.push({ k: k, f: fk, A: o.A * f[k], reading: Mhi[k], dev: 100 * (Mhi[k] / (fk * Mhi[0]) - 1) });
    }
    return rows;
  };
  // Geometry (volume and container). Relative response against a reference of 3 mL in a glass vial. The liquid is taken as a sphere of equal volume with a mean
  // exit path of 3R/4 for a uniform source (derived in the About text); a vial wall is glass (about 1.0 mm, approximated by aluminium scaled to 2.5 g/cm3), a syringe
  // wall is plastic (1.2 mm, 1.05 g/cm3). All of it is a first-order teaching model: the shape of a real vial and of the chamber well are left out.
  const CONT = { glass: { n: 'Glass vial, 1.0 mm wall', key: 'aluminium', rho: 2.5, tmm: 1.0, scale: 2.5 / 2.699 }, plastic: { n: 'Plastic syringe, 1.2 mm wall', key: 'plastic', rho: 1.05, tmm: 1.2, scale: 1.05 / 1.032 }, thick: { n: 'Thick-walled glass, 2.5 mm', key: 'aluminium', rho: 2.5, tmm: 2.5, scale: 2.5 / 2.699 } };
  NM.CONT = CONT;
  NM.geomFactor = function (keV, volMl, cont, wallMm) {
    const c = CONT[cont] || CONT.glass, R = Math.cbrt(3 * Math.max(volMl, 0.01) / (4 * Math.PI)), muW = NM.muWater(keV), muC = NM.mu(c.key, keV) * c.scale;
    return Math.exp(-muW * 0.75 * R) * Math.exp(-muC * (wallMm === undefined ? c.tmm : wallMm) / 10);
  };
  NM.geomRelative = (keV, volMl, cont, wallMm) => NM.geomFactor(keV, volMl, cont, wallMm) / NM.geomFactor(keV, 3, 'glass');
  // Accuracy with check sources: certificate activity at the certificate date; reading on the chamber with a per-nuclide setting error
  NM.accuracyRun = function (srcs, ageYears, seed, noise) {
    const r = rng(seed || 7);
    return srcs.map(s => {
      const hl = NUC[s.k].hl, A = s.A * NM.decayFactor(ageYears * HPY, hl), m = NM.calReading(A, { bias: s.bias, noise: noise === undefined ? 0.003 : noise }, r);
      return { k: s.k, cert: s.A, expected: A, measured: m, dev: 100 * (m / A - 1) };
    });
  };

  // ---------------------------------------------------------------- gamma camera: energy spectrum, window, scatter
  // Detected-photon spectrum for one or more lines [[keV, relative weight], ...] on a 1 keV grid. Primary photons: a Gaussian of relative width r0 at 140 keV that falls as
  // 1 / sqrt(E). Scatter: one Compton scatter in the patient with the Klein-Nishina energy distribution, blurred by the detector, in the ratio spr of all scattered
  // to all unscattered counts. No multiple scatter, no lead X-rays, no backscatter peak, no partial absorption in the crystal.
  NM.spectrum = function (lines, o) {
    o = o || {};
    const emax = Math.max.apply(null, lines.map(l => l[0])) * 1.18, n = Math.ceil(emax), r0 = o.r0 || 0.095, spr = o.spr === undefined ? 0.6 : o.spr;
    const prim = new Float64Array(n + 1), scat = new Float64Array(n + 1), sig = e => r0 * Math.sqrt(140 * Math.max(e, 20)) / 2.3548;
    let wsum = 0; for (const l of lines) wsum += l[1];
    for (const l of lines) {
      const E = l[0], w = l[1] / wsum, s = sig(E);
      for (let e = 0; e <= n; e++) { const z = (e - E) / s; prim[e] += w * Math.exp(-0.5 * z * z) / (s * Math.sqrt(2 * Math.PI)); }
      const k = E / 511, lo = E / (1 + 2 * k), s0 = new Float64Array(n + 1); let tot = 0;
      for (let e = Math.ceil(lo); e <= Math.floor(E); e++) {
        const cosT = 1 + (1 - E / e) / k, sin2 = 1 - cosT * cosT, v = E / e + e / E - sin2;
        s0[e] = Math.max(0, v); tot += s0[e];
      }
      if (tot > 0) for (let e = 0; e <= n; e++) if (s0[e] > 0) {
        const m = s0[e] / tot * spr * w, se = sig(e);
        for (let j = Math.max(0, Math.floor(e - 4 * se)); j <= Math.min(n, Math.ceil(e + 4 * se)); j++) { const z = (j - e) / se; scat[j] += m * Math.exp(-0.5 * z * z) / (se * Math.sqrt(2 * Math.PI)); }
      }
    }
    return { n: n, prim: prim, scat: scat, E: lines.map(l => l[0]) };
  };
  // Counts in a window [lo, hi] keV: share of the unscattered counts, share of scattered, and the scatter fraction of what is recorded
  NM.windowStats = function (sp, lo, hi) {
    let p = 0, s = 0, pt = 0, st = 0;
    for (let e = 0; e <= sp.n; e++) { pt += sp.prim[e]; st += sp.scat[e]; if (e >= lo && e <= hi) { p += sp.prim[e]; s += sp.scat[e]; } }
    return { primShare: pt ? p / pt : 0, scatShare: st ? s / st : 0, scatFrac: p + s > 0 ? s / (p + s) : 0, rel: pt + st ? (p + s) / (pt + st) : 0 };
  };
  NM.LINESETS = { tc99m: [[140.511, 1]], i123: [[159, 1]], i131: [[364, 1]], lu177: [[113, 0.6], [208, 1]], in111: [[171, 0.95], [245, 1]], ga67: [[93, 0.4], [185, 0.25], [300, 0.2]] };

  // ---------------------------------------------------------------- collimators (typical designs, published dimensions where a source is named)
  // Hole width, septum and length from published tables: lehr and legp from Inoue et al., J Nucl Cardiol 24 (2017) 1725, Table 1; he from J Nucl Med 56 (2015)
  // 476; hole and length of lehs from Zhang and Zeng, IEEE Trans Inf Technol Biomed 14 (2010) 1121, with a septum of this program that lets under 5 % through.
  const COLL = {
    lehr: { n: 'Parallel hole, low energy high resolution', type: 'par', d: 1.11, t: 0.16, L: 24.05, hint: 'typical LEHR' },
    legp: { n: 'Parallel hole, low energy general purpose', type: 'par', d: 1.45, t: 0.20, L: 24.05, hint: 'typical LEGP' },
    lehs: { n: 'Parallel hole, low energy high sensitivity', type: 'par', d: 2.54, t: 0.35, L: 24.05, hint: 'typical LEHS' },
    he: { n: 'Parallel hole, high energy', type: 'par', d: 4.0, t: 2.0, L: 59.7, hint: 'typical for 364 keV' },
    pin: { n: 'Pinhole', type: 'pin', d: 4.0, f: 20, hint: 'typical 4 mm aperture, 20 cm to the crystal' },
    conv: { n: 'Converging (fan beam)', type: 'conv', d: 1.11, t: 0.16, L: 24.05, F: 65, hint: 'typical LEHR holes focused at 65 cm' },
  };
  NM.COLL = COLL;
  NM.muLead = keV => NM.mu('lead', keV) / 10;                                     // per mm
  NM.Leff = (c, keV) => (c.L || 0) - 2 / Math.max(1e-6, NM.muLead(keV));          // mm: the hole is shorter than it looks, because the septa let some rays through at the ends
  NM.shortestSeptalPath = (c, keV) => c.t * Math.sqrt(1 + Math.pow(c.L / (2 * c.d + c.t), 2));
  NM.septalFloor = (c, keV) => Math.exp(-NM.muLead(keV) * NM.shortestSeptalPath(c, keV));   // transmission of the worst-case path
  // geometric resolution (FWHM, mm) at a distance b (mm) from the collimator face; cc: effective depth of interaction in the crystal (mm)
  NM.collRes = function (c, keV, b, cc) {
    cc = cc === undefined ? 3 : cc;
    if (c.type === 'pin') { const M = c.f / Math.max(1, b); return c.d * (1 + 1 / M); }
    const le = Math.max(1, NM.Leff(c, keV)), Rp = c.d * (le + b + cc) / le;
    if (c.type === 'conv') { const M = c.F * 10 / Math.max(1, c.F * 10 - b); return Rp / M; }
    return Rp;
  };
  // geometric efficiency: fraction of emitted photons that reach the crystal through the holes, at the distance b (mm). Parallel: the derivation in About.
  NM.collSens = function (c, keV, b) {
    if (c.type === 'pin') return Math.pow(c.d, 2) / (16 * b * b);
    const le = Math.max(1, NM.Leff(c, keV)), g = Math.pow(c.d / le, 2) * Math.pow(c.d / (c.d + c.t), 2) / (4 * Math.PI);
    if (c.type === 'conv') { const M = c.F * 10 / Math.max(1, c.F * 10 - b); return g * M; }
    return g;
  };
  NM.sysRes = (rc, ri) => Math.sqrt(rc * rc + ri * ri);
  NM.pinMag = (c, b) => c.f * 10 / b;

  // ---------------------------------------------------------------- Anger logic: photomultiplier array, light spread, position and energy
  NM.pmtLayout = function (rings, pitch) {
    const pts = [[0, 0]];
    for (let q = 1; q <= rings; q++) for (let k = 0; k < 6 * q; k++) {
      const side = Math.floor(k / q), pos = k % q, a0 = side * Math.PI / 3, a1 = (side + 1) * Math.PI / 3;
      const x0 = q * Math.cos(a0), y0 = q * Math.sin(a0), x1 = q * Math.cos(a1), y1 = q * Math.sin(a1);
      pts.push([(x0 + (x1 - x0) * pos / q) * pitch, (y0 + (y1 - y0) * pos / q) * pitch]);
    }
    return pts;
  };
  // One event at (x, y) cm with E keV: photoelectrons per tube, the centroid position and the summed energy signal. pePerKeV: photoelectrons per keV (typical).
  NM.angerEvent = function (x, y, E, o, r, pm) {
    pm = pm || NM.pmtLayout(o.rings || 2, o.pitch || 7.6);
    const ntot = E * (o.pePerKeV || 5), sg = o.spread || 3.2, g = new Float64Array(pm.length);
    let gs = 0;
    for (let i = 0; i < pm.length; i++) { const d2 = (pm[i][0] - x) * (pm[i][0] - x) + (pm[i][1] - y) * (pm[i][1] - y); g[i] = Math.exp(-0.5 * d2 / (sg * sg)); gs += g[i]; }
    const s = new Float64Array(pm.length); let S = 0, X = 0, Y = 0;
    for (let i = 0; i < pm.length; i++) { s[i] = r.pois(ntot * g[i] / gs * (o.collect === undefined ? 1 : o.collect)); S += s[i]; X += pm[i][0] * s[i]; Y += pm[i][1] * s[i]; }
    return { s: s, S: S, x: S > 0 ? X / S : 0, y: S > 0 ? Y / S : 0 };
  };
  // Intrinsic resolution: FWHM (mm) of the estimated position of a point source, and the energy resolution (percent FWHM), by simulation
  NM.angerStats = function (o, seed, n) {
    const r = rng(seed || 11), pm = NM.pmtLayout(o.rings || 2, o.pitch || 7.6), px = [0, 0.25 * (o.pitch || 7.6)], res = [];
    let eS = 0, eS2 = 0, ne = 0;
    for (const x0 of px) {
      let sx = 0, sxx = 0, k = n || 400;
      for (let i = 0; i < k; i++) { const ev = NM.angerEvent(x0, 0, o.E || 140.5, o, r, pm); sx += ev.x; sxx += ev.x * ev.x; eS += ev.S; eS2 += ev.S * ev.S; ne++; }
      const m = sx / k, v = Math.max(0, sxx / k - m * m); res.push({ x: x0, mean: m, fwhm: 2.3548 * Math.sqrt(v) * 10 });
    }
    const em = eS / ne, ev = Math.max(0, eS2 / ne - em * em);
    return { pos: res, fwhm: res.reduce((a, b) => a + b.fwhm, 0) / res.length, eres: 100 * 2.3548 * Math.sqrt(ev) / em };
  };

  // ---------------------------------------------------------------- flood images and uniformity
  // A flood image on an nx by ny matrix (pixel pitch pix mm) with a count per pixel and a fault. Faults: none, pmt (one tube's gain off), dead (one tube dead),
  // crack (a line of lost light), drift (the window sits off the peak), hot (contamination spot), grad (a slow sensitivity gradient).
  NM.floodSim = function (o, seed) {
    const r = rng(seed || 21), nx = o.n || 64, ny = nx, pm = NM.pmtLayout(3, 0.19 * nx), W = 2 * nx, resp = new Float64Array(nx * ny), win = o.win || [0.9, 1.1];
    const sigE = (o.r0 || 0.095) / 2.3548, cdf = x => 0.5 * (1 + erfLocal(x / Math.SQRT2));
    // fixed-pattern variation of the local peak position from tube to tube (golden-ratio sequence, +-1.5 % of the peak at most)
    const pk = pm.map((p, i) => (i * 0.6180339887 % 1 - 0.5) * 0.03);
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
      const px = x - nx / 2 + 0.5, py = y - ny / 2 + 0.5;
      let w = 0, ws = 0; for (let i = 0; i < pm.length; i++) { const d2 = (pm[i][0] - px) ** 2 + (pm[i][1] - py) ** 2, k = Math.exp(-d2 / (2 * (0.1 * nx) ** 2)); w += k * pk[i]; ws += k; }
      let peak = 1 + (w / ws) * (o.pkScale === undefined ? 1 : o.pkScale);
      if (o.fault === 'drift') peak -= (o.size || 0.04) * Math.exp(-0.5 * ((px / (0.3 * nx)) ** 2 + (py / (0.3 * nx)) ** 2));
      const inW = cdf((win[1] - peak) / sigE) - cdf((win[0] - peak) / sigE), inW0 = cdf((win[1] - 1) / sigE) - cdf((win[0] - 1) / sigE);
      let f = inW / inW0;
      if (o.fault === 'pmt' || o.fault === 'dead') { const c = pm[3]; const d2 = (px - c[0]) ** 2 + (py - c[1]) ** 2; f *= 1 - (o.fault === 'dead' ? 0.6 : (o.size || 0.1)) * Math.exp(-d2 / (2 * (0.075 * nx) ** 2)); }
      if (o.fault === 'crack') { const d = Math.abs((px - py * 0.35) - 0.12 * nx) ; f *= 1 - (o.size || 0.3) * Math.exp(-d * d / (2 * 0.9 * 0.9)); }
      if (o.fault === 'hot') { const d2 = (px + 0.18 * nx) ** 2 + (py - 0.1 * nx) ** 2; f *= 1 + (o.size || 0.25) * Math.exp(-d2 / (2 * 2.2 * 2.2)); }
      if (o.fault === 'grad') f *= 1 + (o.size || 0.04) * (px / nx) * 2;
      // roll-off at the edges of the field of view
      const e = Math.min(px + nx / 2, nx / 2 - px, py + ny / 2, ny / 2 - py);
      f *= 1 - 0.2 * Math.exp(-e / 0.7);
      resp[y * nx + x] = f;
    }
    const img = new Float32Array(nx * ny), mean = o.counts || 10000;
    for (let i = 0; i < img.length; i++) img[i] = r.pois(mean * resp[i]);
    return { nx: nx, ny: ny, data: img, resp: resp, W: W };
  };
  function erfLocal(x) { const t = 1 / (1 + 0.3275911 * Math.abs(x)), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return x < 0 ? -y : y; }
  // Uniformity of an image (row-major, nx by ny). Definitions used here (as commonly stated for NEMA NU 1 style testing; use the ones in your own protocol):
  //   the matrix is re-binned towards about 64 pixels across; a 9-point weighted smoothing (1 2 1 / 2 4 2 / 1 2 1, divided by 16) is applied; the useful field of
  //   view (UFOV) is the central ufov (0.95) of the linear size and the central field of view (CFOV) is cfov (0.75) of the UFOV;
  //   integral uniformity IU = 100 (max - min) / (max + min) over the smoothed pixels of the field;
  //   differential uniformity DU = the largest 100 (hi - lo) / (hi + lo) found in any 5 contiguous pixels of a row or of a column.
  NM.uniformity = function (data, nx, ny, o) {
    o = o || {};
    let f = 1; const target = o.target || 64;
    while (nx / (f + 1) >= target * 0.85 && f < 8) f++;
    if (nx / f < target * 0.85) f = Math.max(1, f - 1);
    const bx = Math.floor(nx / f), by = Math.floor(ny / f), b = new Float64Array(bx * by);
    for (let y = 0; y < by; y++) for (let x = 0; x < bx; x++) { let s = 0; for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) s += data[(y * f + j) * nx + x * f + i]; b[y * bx + x] = s; }
    const sm = new Float64Array(bx * by), K = [1, 2, 1, 2, 4, 2, 1, 2, 1];
    for (let y = 0; y < by; y++) for (let x = 0; x < bx; x++) {
      let s = 0, w = 0, k = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++, k++) { const xx = x + i, yy = y + j; if (xx >= 0 && xx < bx && yy >= 0 && yy < by) { s += K[k] * b[yy * bx + xx]; w += K[k]; } }
      sm[y * bx + x] = s / w;
    }
    const uf = o.ufov || 0.95, cf = o.cfov || 0.75;
    const box = fr => { const hw = bx * fr / 2, hh = by * fr / 2; return { x0: Math.ceil(bx / 2 - hw - 1e-9), x1: Math.floor(bx / 2 + hw + 1e-9) - 1, y0: Math.ceil(by / 2 - hh - 1e-9), y1: Math.floor(by / 2 + hh + 1e-9) - 1 }; };
    const U = box(uf), C = box(uf * cf);
    const stat = B => {
      let mx = -Infinity, mn = Infinity, mxi = 0, mni = 0, sum = 0, cnt = 0, du = 0, duAt = null;
      for (let y = B.y0; y <= B.y1; y++) for (let x = B.x0; x <= B.x1; x++) { const v = sm[y * bx + x]; sum += v; cnt++; if (v > mx) { mx = v; mxi = y * bx + x; } if (v < mn) { mn = v; mni = y * bx + x; } }
      for (let y = B.y0; y <= B.y1; y++) for (let x = B.x0; x + 4 <= B.x1; x++) { let hi = -Infinity, lo = Infinity; for (let i = 0; i < 5; i++) { const v = sm[y * bx + x + i]; if (v > hi) hi = v; if (v < lo) lo = v; } const d = 100 * (hi - lo) / (hi + lo); if (d > du) { du = d; duAt = [x + 2, y]; } }
      for (let x = B.x0; x <= B.x1; x++) for (let y = B.y0; y + 4 <= B.y1; y++) { let hi = -Infinity, lo = Infinity; for (let i = 0; i < 5; i++) { const v = sm[(y + i) * bx + x]; if (v > hi) hi = v; if (v < lo) lo = v; } const d = 100 * (hi - lo) / (hi + lo); if (d > du) { du = d; duAt = [x, y + 2]; } }
      return { iu: 100 * (mx - mn) / (mx + mn), du: du, duAt: duAt, mean: sum / cnt, max: mx, min: mn, maxAt: [mxi % bx, Math.floor(mxi / bx)], minAt: [mni % bx, Math.floor(mni / bx)], n: cnt };
    };
    return { bin: f, bx: bx, by: by, binned: b, smooth: sm, ufov: Object.assign({ box: U }, stat(U)), cfov: Object.assign({ box: C }, stat(C)) };
  };

  // ---------------------------------------------------------------- bar phantom, resolution from modulation
  // An ideal bar pattern of equal bars and gaps (period 2 w) blurred by a Gaussian of s.d. sigma has, at its fundamental, the modulation (amplitude / mean)
  // M = (4 / pi) exp(-2 pi^2 sigma^2 / P^2) with P the period. The FWHM of the blur follows from the measured modulation.
  NM.barM0 = 4 / Math.PI;
  NM.barModulationFromFwhm = (fwhm, barW) => NM.barM0 * Math.exp(-2 * Math.PI * Math.PI * Math.pow(fwhm / 2.3548, 2) / Math.pow(2 * barW, 2));
  NM.barFwhmFromModulation = function (M, barW, m0f) {
    const M0 = NM.barM0 * (m0f || 1), q = M / M0;
    if (!(q > 0) || q >= 1) return q >= 1 ? 0 : Infinity;
    return 2.3548 * 2 * barW * Math.sqrt(-Math.log(q) / (2 * Math.PI * Math.PI));
  };
  // Modulation of a bar image in a region (x0, y0, w, h in pixels). vertical: bars run along y, so the profile runs along x and is averaged over y.
  NM.barAnalysis = function (data, nx, roi, barMm, pixMm, vertical, m0f) {
    const n = vertical ? roi.w : roi.h, m = vertical ? roi.h : roi.w, prof = new Float64Array(n);
    for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < m; j++) s += vertical ? data[(roi.y0 + j) * nx + roi.x0 + i] : data[(roi.y0 + i) * nx + roi.x0 + j]; prof[i] = s / m; }
    const P = 2 * barMm / pixMm;       // period in pixels
    // least-squares fit of a constant and one sinusoid of the known period (phase free)
    let a = 0, d = 0, cc = 0, ss = 0, cs = 0, c1 = 0, s1 = 0;
    for (let i = 0; i < n; i++) { const c = Math.cos(2 * Math.PI * (i + 0.5) / P), s = Math.sin(2 * Math.PI * (i + 0.5) / P); d += prof[i]; cc += c * c; ss += s * s; cs += c * s; c1 += c; s1 += s; a++; }
    const mean = d / a;
    let pc = 0, ps = 0; for (let i = 0; i < n; i++) { const c = Math.cos(2 * Math.PI * (i + 0.5) / P), s = Math.sin(2 * Math.PI * (i + 0.5) / P); pc += (prof[i] - mean) * c; ps += (prof[i] - mean) * s; }
    const Scc = cc - c1 * c1 / a, Sss = ss - s1 * s1 / a, Scs = cs - c1 * s1 / a, dt = Scc * Sss - Scs * Scs;
    const ca = dt ? (pc * Sss - ps * Scs) / dt : 0, sa = dt ? (ps * Scc - pc * Scs) / dt : 0;
    const amp = Math.hypot(ca, sa), M = mean > 0 ? amp / mean : 0;
    return { modulation: M, mean: mean, fwhm: NM.barFwhmFromModulation(M, barMm, m0f), profile: prof, resolved: M >= 0.25 * NM.barM0 * (m0f || 1), ideal: NM.barM0 * (m0f || 1) };
  };
  // A four-quadrant bar phantom image: lead bars over a uniform flood, blurred by the system response (FWHM mm), nx by nx pixels of pix mm.
  NM.barSim = function (o, seed) {
    const r = rng(seed || 31), n = o.n || 160, pix = o.pix || 0.8, bars = o.bars || [2.4, 3.2, 4.0, 4.8], T = new Float64Array(n * n), half = n / 2;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const qx = x >= half ? 1 : 0, qy = y >= half ? 1 : 0, q = qy * 2 + qx, w = bars[q], wp = Math.max(1, Math.round(w / pix)), margin = 8;
      const lx = x - qx * half, ly = y - qy * half;
      if (lx < margin || ly < margin || lx >= half - margin || ly >= half - margin) { T[y * n + x] = 1; continue; }
      const pos = (q === 1 || q === 2) ? (ly - margin) : (lx - margin);
      T[y * n + x] = Math.floor(pos / wp) % 2 === 0 ? 0.02 : 1;
    }
    const sg = Math.max(0.01, o.fwhm / 2.3548 / pix), rad = Math.ceil(4 * sg), k = []; let ks = 0;
    for (let i = -rad; i <= rad; i++) { const v = Math.exp(-0.5 * i * i / (sg * sg)); k.push(v); ks += v; }
    const tmp = new Float64Array(n * n), out = new Float32Array(n * n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let s = 0; for (let i = -rad; i <= rad; i++) { const xx = clamp(x + i, 0, n - 1); s += k[i + rad] * T[y * n + xx]; } tmp[y * n + x] = s / ks; }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let s = 0; for (let i = -rad; i <= rad; i++) { const yy = clamp(y + i, 0, n - 1); s += k[i + rad] * tmp[yy * n + x]; } out[y * n + x] = r.pois((o.counts || 400) * s / ks); }
    return { n: n, pix: pix, bars: bars, data: out, vertical: [true, false, false, true], half: half };
  };

  // ---------------------------------------------------------------- dead time
  NM.deadNonPar = (n, tau) => n / (1 + n * tau);
  NM.deadPar = (n, tau) => n * Math.exp(-n * tau);
  NM.trueFromNonPar = (m, tau) => m / (1 - m * tau);
  // two-source method, first order in tau (rates in the same unit as 1 / tau): tau = (R1 + R2 - R12 - Rb) / (R12^2 - R1^2 - R2^2)
  NM.twoSourceTau = (R1, R2, R12, Rb) => (R1 + R2 - R12 - (Rb || 0)) / (R12 * R12 - R1 * R1 - R2 * R2);
  // the true rate that gives an observed rate m, for the non-paralysable or the paralysable model (the lower branch)
  NM.deadTrue = function (m, tau, model) {
    if (model !== 'par') return m / (1 - m * tau);
    let lo = m, hi = 1 / tau;
    for (let i = 0; i < 80; i++) { const mid = 0.5 * (lo + hi); if (mid * Math.exp(-mid * tau) < m) lo = mid; else hi = mid; }
    return 0.5 * (lo + hi);
  };
  // two-source method without the small-loss approximation: the tau for which the corrected rates add, n1 + n2 = n12 + nb, solved by bisection
  NM.twoSourceExact = function (m1, m2, m12, mb, model) {
    const g = tau => NM.deadTrue(m1, tau, model) + NM.deadTrue(m2, tau, model) - NM.deadTrue(m12, tau, model) - NM.deadTrue(mb || 0, tau, model);
    let lo = 1e-12, hi = 0.999 / (model === 'par' ? Math.E * m12 : m12);
    if (!(g(lo) > 0) || !(g(hi) < 0)) return NaN;
    for (let i = 0; i < 100; i++) { const mid = 0.5 * (lo + hi); if (g(mid) > 0) lo = mid; else hi = mid; }
    return 0.5 * (lo + hi);
  };


  // ---------------------------------------------------------------- tomography: phantoms, projector, attenuation, filtered back projection, MLEM
  // Images are n by n (row 0 at the top, y up), pixel pitch pixCm. Projections are parallel-beam: a detector bin coordinate t = x cos(a) + y sin(a), with
  // linear interpolation between two bins, so that back projection is exactly the transpose of the forward projection. Detector side: +(-sin a, cos a).
  const PJ = {};
  NM.projector = function (n, na, span) {
    const key = n + '|' + na + '|' + span.toFixed(4);
    if (PJ[key]) return PJ[key];
    const nb = Math.ceil(n * 1.5 / 2) * 2, np = n * n, b0 = new Int16Array(na * np), fr = new Float32Array(na * np), co = new Float64Array(na), si = new Float64Array(na), cx = (n - 1) / 2, ct = (nb - 1) / 2;
    for (let a = 0; a < na; a++) {
      const th = span * a / na, c = Math.cos(th), s = Math.sin(th); co[a] = c; si[a] = s;
      for (let iy = 0; iy < n; iy++) for (let ix = 0; ix < n; ix++) {
        const t = (ix - cx) * c + (cx - iy) * s + ct, i0 = Math.floor(t);
        b0[a * np + iy * n + ix] = i0; fr[a * np + iy * n + ix] = t - i0;
      }
    }
    const keys = Object.keys(PJ); if (keys.length > 6) delete PJ[keys[0]];
    return (PJ[key] = { n: n, na: na, nb: nb, np: np, b0: b0, fr: fr, co: co, si: si, span: span, ct: ct });
  };
  NM.project = function (P, img, att) {
    const out = new Float64Array(P.na * P.nb), np = P.np;
    for (let a = 0; a < P.na; a++) {
      const o = a * P.nb, q = a * np;
      for (let p = 0; p < np; p++) { const v = img[p]; if (v === 0) continue; const w = att ? v * att[q + p] : v, i = o + P.b0[q + p], f = P.fr[q + p]; out[i] += w * (1 - f); out[i + 1] += w * f; }
    }
    return out;
  };
  NM.backproject = function (P, sino, att) {
    const out = new Float64Array(P.np), np = P.np;
    for (let a = 0; a < P.na; a++) {
      const o = a * P.nb, q = a * np;
      for (let p = 0; p < np; p++) { const i = o + P.b0[q + p], f = P.fr[q + p], v = sino[i] * (1 - f) + sino[i + 1] * f; out[p] += att ? v * att[q + p] : v; }
    }
    return out;
  };
  // attenuation factor from each pixel to the detector (SPECT) or along the whole line of response (PET). mu: per pixel (cm-1 times pixel pitch)
  NM.attenTable = function (P, mu, mode) {
    const n = P.n, cx = (n - 1) / 2, att = new Float32Array(P.na * P.np), step = 0.5, nmax = Math.ceil(n * 1.45 / step);
    const samp = (x, y) => {
      const gx = x + cx, gy = cx - y;
      if (gx < 0 || gy < 0 || gx > n - 1 || gy > n - 1) return 0;
      const i = Math.min(n - 2, Math.floor(gx)), j = Math.min(n - 2, Math.floor(gy)), fx = gx - i, fy = gy - j;
      return (mu[j * n + i] * (1 - fx) + mu[j * n + i + 1] * fx) * (1 - fy) + (mu[(j + 1) * n + i] * (1 - fx) + mu[(j + 1) * n + i + 1] * fx) * fy;
    };
    for (let a = 0; a < P.na; a++) {
      const dx = -P.si[a], dy = P.co[a];
      for (let iy = 0; iy < n; iy++) for (let ix = 0; ix < n; ix++) {
        const x = ix - cx, y = cx - iy, p = iy * n + ix;
        if (x * x + y * y > (n / 2) * (n / 2)) { att[a * P.np + p] = 1; continue; }
        let s = 0;
        for (let k = 1; k <= nmax; k++) { const px = x + dx * k * step, py = y + dy * k * step; if (px * px + py * py > n * n * 0.3) break; s += samp(px, py); }
        if (mode === 'pet') for (let k = 1; k <= nmax; k++) { const px = x - dx * k * step, py = y - dy * k * step; if (px * px + py * py > n * n * 0.3) break; s += samp(px, py); }
        att[a * P.np + p] = Math.exp(-s * step);
      }
    }
    return att;
  };
  // phantoms. objects: ellipses { x, y, a, b, v } in pixels; body gives the attenuating tissue. rois: circles for the metrics.
  NM.phantom = function (kind, n, pixCm, keV) {
    n = n || 64; pixCm = pixCm || 0.6;
    const act = new Float64Array(n * n), mu = new Float64Array(n * n), cx = (n - 1) / 2, mu0 = NM.muWater(keV || 140.5) * pixCm, s = n / 64;
    const body = kind === 'cylinder' ? { x: 0, y: 0, a: 24 * s, b: 24 * s } : { x: 0, y: 0, a: 26 * s, b: 20 * s };
    const objs = kind === 'cylinder' ? [] : [{ x: -10 * s, y: 5 * s, a: 4.5 * s, b: 4.5 * s, v: 4, id: 'hot' }, { x: 11 * s, y: -3 * s, a: 2.5 * s, b: 2.5 * s, v: 4, id: 'hot2' }, { x: 4 * s, y: 10 * s, a: 4.5 * s, b: 4.5 * s, v: 0, id: 'cold' }];
    const inE = (e, x, y) => ((x - e.x) / e.a) ** 2 + ((y - e.y) / e.b) ** 2 <= 1;
    for (let iy = 0; iy < n; iy++) for (let ix = 0; ix < n; ix++) {
      const x = ix - cx, y = cx - iy;
      if (inE(body, x, y)) { act[iy * n + ix] = 1; mu[iy * n + ix] = mu0; for (const o of objs) if (inE(o, x, y)) act[iy * n + ix] = o.v; }
    }
    return { n: n, act: act, mu: mu, mu0: mu0, body: body, objs: objs, rois: { hot: { x: -10 * s, y: 5 * s, r: 3.3 * s, v: 4 }, hot2: { x: 11 * s, y: -3 * s, r: 1.5 * s, v: 4 }, cold: { x: 4 * s, y: 10 * s, r: 3.3 * s, v: 0 }, bg: { x: -2 * s, y: -10 * s, r: 5 * s, v: 1 } }, pixCm: pixCm };
  };
  const roiMean = (img, n, c) => { const cx = (n - 1) / 2; let s = 0, k = 0; for (let iy = 0; iy < n; iy++) for (let ix = 0; ix < n; ix++) { const x = ix - cx, y = cx - iy; if ((x - c.x) ** 2 + (y - c.y) ** 2 <= c.r * c.r) { s += img[iy * n + ix]; k++; } } return { mean: s / k, n: k }; };
  const roiSd = (img, n, c, m) => { const cx = (n - 1) / 2; let s = 0, k = 0; for (let iy = 0; iy < n; iy++) for (let ix = 0; ix < n; ix++) { const x = ix - cx, y = cx - iy; if ((x - c.x) ** 2 + (y - c.y) ** 2 <= c.r * c.r) { s += (img[iy * n + ix] - m) ** 2; k++; } } return Math.sqrt(s / Math.max(1, k - 1)); };
  NM.roiMean = roiMean;
  // metrics of a reconstructed image against the phantom: contrast recovery (hot and cold), background noise (coefficient of variation), RMS error after scaling the background to 1
  NM.reconMetrics = function (img, ph) {
    const n = ph.n, bg = roiMean(img, n, ph.rois.bg), hot = roiMean(img, n, ph.rois.hot), hot2 = roiMean(img, n, ph.rois.hot2), cold = roiMean(img, n, ph.rois.cold), sd = roiSd(img, n, ph.rois.bg, bg.mean);
    const sc = bg.mean > 0 ? 1 / bg.mean : 0, cx = (n - 1) / 2;
    let e2 = 0, k = 0; for (let iy = 0; iy < n; iy++) for (let ix = 0; ix < n; ix++) { const x = ix - cx, y = cx - iy; if (((x - ph.body.x) / ph.body.a) ** 2 + ((y - ph.body.y) / ph.body.b) ** 2 <= 1) { e2 += (img[iy * n + ix] * sc - ph.act[iy * n + ix]) ** 2; k++; } }
    return { bg: bg.mean, hotRatio: hot.mean * sc, hotCRC: (hot.mean * sc - 1) / (ph.rois.hot.v - 1), hot2CRC: (hot2.mean * sc - 1) / (ph.rois.hot2.v - 1), coldCRC: 1 - cold.mean * sc, noise: bg.mean > 0 ? sd / bg.mean : 0, rmse: Math.sqrt(e2 / k) };
  };
  // Poisson data from a noise-free sinogram scaled to a total count
  NM.noisySino = function (sino, total, r) {
    let s = 0; for (let i = 0; i < sino.length; i++) s += sino[i];
    const k = total > 0 && s > 0 ? total / s : 1, out = new Float64Array(sino.length);
    for (let i = 0; i < sino.length; i++) out[i] = total > 0 ? r.pois(sino[i] * k) : sino[i] * k;
    return { y: out, scale: k };
  };
  // ramp filter with a window: kind ramp | hann | butter, cut as a fraction of the Nyquist frequency
  NM.filterSino = function (P, sino, kind, cut) {
    const nb = P.nb, M = 2 * nb, half = M / 2, cs = new Float64Array(M), sn = new Float64Array(M), out = new Float64Array(sino.length), H = new Float64Array(half + 1), fc = 0.5 * (cut || 1);
    for (let i = 0; i < M; i++) { cs[i] = Math.cos(2 * Math.PI * i / M); sn[i] = Math.sin(2 * Math.PI * i / M); }
    for (let k = 0; k <= half; k++) {
      const nu = k / M; let w = 1;
      if (kind === 'hann') w = nu < fc ? 0.5 * (1 + Math.cos(Math.PI * nu / fc)) : 0;
      else if (kind === 'butter') w = 1 / (1 + Math.pow(nu / fc, 10));
      H[k] = nu * w;
    }
    const re = new Float64Array(half + 1), im = new Float64Array(half + 1);
    for (let a = 0; a < P.na; a++) {
      const o = a * nb;
      for (let k = 0; k <= half; k++) { let r = 0, m = 0; for (let n2 = 0; n2 < nb; n2++) { const idx = (k * n2) % M, v = sino[o + n2]; r += v * cs[idx]; m -= v * sn[idx]; } re[k] = r; im[k] = m; }
      for (let n2 = 0; n2 < nb; n2++) {
        let s = H[0] * re[0];
        for (let k = 1; k < half; k++) { const idx = (k * n2) % M; s += 2 * H[k] * (re[k] * cs[idx] - im[k] * sn[idx]); }
        s += H[half] * re[half] * (n2 % 2 ? -1 : 1);
        out[o + n2] = s / M;
      }
    }
    return out;
  };
  NM.fbp = function (P, sino, kind, cut, chang) {
    const q = NM.filterSino(P, sino, kind, cut), img = NM.backproject(P, q, null), k = Math.PI / P.na;
    for (let i = 0; i < img.length; i++) img[i] *= k;
    if (chang) for (let p = 0; p < P.np; p++) { let s = 0; for (let a = 0; a < P.na; a++) s += chang[a * P.np + p]; img[p] = img[p] / (s / P.na); }
    return img;
  };
  // MLEM: x <- x / s * A^T (y / A x). att may be null. Returns the images after the iterations listed in keep, and the final one.
  NM.mlem = function (P, y, att, iters, keep) {
    const n = P.n, cx = (n - 1) / 2, mask = new Uint8Array(P.np);
    for (let iy = 0; iy < n; iy++) for (let ix = 0; ix < n; ix++) if ((ix - cx) ** 2 + (cx - iy) ** 2 <= (n / 2) ** 2) mask[iy * n + ix] = 1;
    const ones = new Float64Array(P.na * P.nb).fill(1), sens = NM.backproject(P, ones, att);
    let tot = 0; for (let i = 0; i < y.length; i++) tot += y[i];
    let ssum = 0; for (let p = 0; p < P.np; p++) if (mask[p]) ssum += sens[p];
    const x = new Float64Array(P.np); for (let p = 0; p < P.np; p++) x[p] = mask[p] && ssum > 0 ? tot / ssum : 0;
    const snaps = {};
    for (let it = 1; it <= iters; it++) {
      const ey = NM.project(P, x, att), ratio = new Float64Array(ey.length);
      for (let i = 0; i < ey.length; i++) ratio[i] = ey[i] > 1e-9 ? y[i] / ey[i] : 0;
      const up = NM.backproject(P, ratio, att);
      for (let p = 0; p < P.np; p++) x[p] = mask[p] && sens[p] > 1e-9 ? x[p] * up[p] / sens[p] : 0;
      if (!keep || keep.indexOf(it) >= 0) snaps[it] = Float64Array.from(x);
    }
    return { x: x, snaps: snaps };
  };
  // line integrals of mu through the object (for PET attenuation correction factors): exp(+integral) per line of response
  NM.acfSino = function (P, mu) { const l = NM.project(P, mu, null), out = new Float64Array(l.length); for (let i = 0; i < l.length; i++) out[i] = Math.exp(l[i]); return out; };

  // ---------------------------------------------------------------- PET: counting rates, time of flight
  // a: activity (arbitrary units). o: ad, the activity of the dead time; ax, the activity at which the randoms equal the trues; sf, the scatter fraction
  // S / (T + S); k = 1 when the randoms are estimated with little noise (from the singles, or smoothed), 2 when a delayed window is subtracted event by event.
  NM.necr = function (a, o) {
    const d = Math.exp(-a / o.ad), T = d * a, S = T * o.sf / (1 - o.sf), R = d * a * a / o.ax;
    return { T: T, S: S, R: R, necr: T * T / (T + S + o.k * R) };
  };
  const C_CM_NS = 29.9792458;
  // time of flight: position uncertainty along the line of response (FWHM, cm) and the approximate gain in the variance of a uniform object of diameter D (cm)
  NM.tof = function (dtPs, Dcm) { const dx = C_CM_NS * dtPs / 1000 / 2; return { dx: dx, gain: Math.max(1, Dcm / dx), snr: Math.sqrt(Math.max(1, Dcm / dx)) }; };

  // ---------------------------------------------------------------- SPECT quality control with simulated data
  // Centre of rotation: a point source off axis is projected over 360 degrees with its true centre offset by off pixels; the centroid track of each projection is
  // fitted by c(a) = C + A cos(a) + B sin(a); C minus the middle of the detector is the estimated offset.
  NM.corSim = function (off, o, seed) {
    o = o || {};
    const r = rng(seed || 41), n = 64, na = o.na || 64, P = NM.projector(n, na, 2 * Math.PI), nb = P.nb, ct = P.ct, x0 = o.x0 === undefined ? 10 : o.x0, y0 = o.y0 || 0, sg = o.sigma || 1.3, counts = o.counts || 20000;
    const sino = new Float64Array(na * nb), cen = [];
    for (let a = 0; a < na; a++) {
      const c = ct + x0 * P.co[a] + y0 * P.si[a] + off;
      let s = 0, sm = 0;
      for (let b = 0; b < nb; b++) { const v = r.pois(counts / na * Math.exp(-0.5 * ((b - c) / sg) ** 2) / (sg * Math.sqrt(2 * Math.PI))); sino[a * nb + b] = v; }
      for (let b = 0; b < nb; b++) { const v = sino[a * nb + b]; s += v * b; sm += v; }
      cen.push(sm > 0 ? s / sm : ct);
    }
    // least squares for C, A, B
    let S = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], R = [0, 0, 0];
    for (let a = 0; a < na; a++) { const f = [1, P.co[a], P.si[a]]; for (let i = 0; i < 3; i++) { R[i] += f[i] * cen[a]; for (let j = 0; j < 3; j++) S[i][j] += f[i] * f[j]; } }
    const sol = solve3(S, R), est = sol[0] - ct;
    let rms = 0; for (let a = 0; a < na; a++) { const e = cen[a] - (sol[0] + sol[1] * P.co[a] + sol[2] * P.si[a]); rms += e * e; } rms = Math.sqrt(rms / na);
    return { P: P, sino: sino, centroid: cen, fit: sol, offset: est, rms: rms, x0: x0, y0: y0 };
  };
  function solve3(A, b) {
    const m = A.map((r, i) => r.concat([b[i]]));
    for (let i = 0; i < 3; i++) { let p = i; for (let k = i + 1; k < 3; k++) if (Math.abs(m[k][i]) > Math.abs(m[p][i])) p = k; const t = m[i]; m[i] = m[p]; m[p] = t; for (let k = i + 1; k < 3; k++) { const f = m[k][i] / m[i][i]; for (let j = i; j < 4; j++) m[k][j] -= f * m[i][j]; } }
    const x = [0, 0, 0]; for (let i = 2; i >= 0; i--) { let s = m[i][3]; for (let j = i + 1; j < 3; j++) s -= m[i][j] * x[j]; x[i] = s / m[i][i]; }
    return x;
  }
  // SPECT uniformity: a uniform cylinder reconstructed with filtered back projection; one detector region has a sensitivity error, which makes a ring about the axis.
  // o.orbit: the arc of the camera in degrees, 360 unless given, one view every 2.8 degrees. The strip lies on one side of the axis, so over a full circle it draws a whole ring,
  // at half the depth that a fault on both sides would give (the opposite view is sound); over half a circle it draws half a ring.
  NM.uniSim = function (o, seed) {
    const orbit = o.orbit || 360, r = rng(seed || 43), n = 64, na = Math.round(orbit / 360 * 128), P = NM.projector(n, na, orbit * Math.PI / 180), ph = NM.phantom('cylinder', n, 0.6), sino = NM.project(P, ph.act, null);
    if (o.err) for (let a = 0; a < na; a++) for (let b = Math.round(o.b1 || 30); b <= Math.round(o.b2 || 33); b++) sino[a * P.nb + b] *= 1 + o.err;
    const y = NM.noisySino(sino, o.counts || 1e7, r).y, rec = NM.fbp(P, y, 'hann', 0.8);
    // central 75 % of the cylinder diameter, after a 3 by 3 smoothing; integral uniformity as for the planar test
    const cx = (n - 1) / 2, rr = 0.75 * 24, sm = new Float64Array(n * n);
    for (let iy = 1; iy < n - 1; iy++) for (let ix = 1; ix < n - 1; ix++) { let s = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) s += rec[(iy + j) * n + ix + i]; sm[iy * n + ix] = s / 9; }
    let mx = -Infinity, mn = Infinity, sum = 0, k = 0;
    for (let iy = 0; iy < n; iy++) for (let ix = 0; ix < n; ix++) { const x = ix - cx, yy = cx - iy; if (x * x + yy * yy <= rr * rr) { const v = sm[iy * n + ix]; if (v > mx) mx = v; if (v < mn) mn = v; sum += v; k++; } }
    return { rec: rec, n: n, iu: 100 * (mx - mn) / (mx + mn), mean: sum / k };
  };
  // planar sensitivity of the camera with a collimator: counts per second per MBq in the window, for a source at the face (distance b mm)
  NM.planarSens = function (c, keV, yieldPerDecay, windowShare, crystalEff, bMm) {
    const g = NM.collSens(c, keV, bMm === undefined ? 100 : bMm);
    return { g: g, cpsPerMBq: 1e6 * yieldPerDecay * g * (crystalEff === undefined ? 0.85 : crystalEff) * (windowShare === undefined ? 0.9 : windowShare) };
  };

  // ---------------------------------------------------------------- the Monte Carlo of a collimator septum (the program's engine: photons in a 2D slice)
  // Periodic collimator slice: holes of width d and septa of thickness t (mm) of lead, length L (mm), along x. Photons start at the front face spread over one
  // period, with directions uniform in angle within +-theta0, which stands for a broad source far from the face. The result separates photons that
  // left the back face with their full energy (primary) from those that scattered, and compares the primary share with the geometric acceptance.
  // the grid of a design: the cell is a whole fraction of half a septum, near 0.025 mm, so that the septa keep their thickness; hole nh cells, half a septum ht,
  // length nxl, pad cells of air in front and behind
  NM.septalGrid = function (c) {
    const t = c.t / 10, cell = t / (2 * Math.max(1, Math.round(t / 0.005)));
    return { cell: cell, nh: Math.round(c.d / 10 / cell), ht: Math.max(1, Math.round(t / 2 / cell)), nxl: Math.round(c.L / 10 / cell), pad: 6 };
  };
  NM.septalSetup = function (c, keV, theta0Deg, seed, trace) {
    const e = EN(); if (!e) return null;
    const g = NM.septalGrid(c), cell = g.cell, pad = g.pad, nh = g.nh, ht = g.ht, nxl = g.nxl, d = nh * cell, t = 2 * ht * cell, L = nxl * cell, per = d + t, ny = nh + 2 * ht, nx = nxl + 2 * pad;
    const Wd = e.createWorld(nx, ny, cell, { plane: true }), id = key => e.MATS.findIndex(m => m.key === key), PB = id('lead'), AIR = id('air'), COL = e.COL, pr = ny * cell;
    // the top and bottom edges are mirrors, so each is the middle of a septum: half a septum, a hole, half a septum
    Wd.mirrorY = true; Wd.cspecMax = keV / 1000 * 1.02; Wd.cspecU = -1;
    for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) {
      const k = iy * nx + ix, inHole = iy >= ht && iy < ht + nh;
      if (ix >= nx - pad) { Wd.mat[k] = COL; Wd.reg[k] = 1; }
      else if (ix >= pad && ix < pad + nxl) Wd.mat[k] = inHole ? AIR : PB;
      else Wd.mat[k] = AIR;
    }
    e.seed(seed || 77); e.resetTallies(Wd);
    const th = theta0Deg * Math.PI / 180, rt = trace ? [] : null;
    if (trace) Wd.trace = (q, x0, y0, x1, y1) => { if (rt.length < trace) rt.push([x0, y0, x1, y1]); };
    const beam = { q: 0, E: keV / 1000, x: (pad - 2) * cell, y: pr / 2, angle: 0, width: pr, fan: th };
    const S = { done: 0, W: Wd, trace: rt, cell: cell, nx: nx, ny: ny, pad: pad, nh: nh, ht: ht, nxl: nxl };
    S.run = m => { e.run(Wd, [beam], m); S.done += m; };
    S.result = function () {
      const n = S.done, nb = e.NCS, sp = new Float64Array(nb);
      for (let i = 0; i < nb; i++) sp[i] = Wd.cspec[(1 * 2 + 0) * nb + i];
      let all = 0, full = 0; const lo = Math.floor(0.99 * nb / 1.02);
      for (let i = 0; i < nb; i++) { all += sp[i]; if (i >= lo) full += sp[i]; }
      // geometric acceptance of ideal absorbing septa: the share of (position, angle) pairs that run through a hole without touching a septum
      let geo = 0; const K = 4000;
      for (let i = 0; i < K; i++) { const a = th * (2 * (i + 0.5) / K - 1); geo += Math.max(0, d - L * Math.abs(Math.tan(a))) / per; }
      geo /= K;
      const p = n ? full / n : 0, pa = n ? all / n : 0;
      return { n: n, primary: p, primaryErr: n ? Math.sqrt(Math.max(p * (1 - p), 1e-12) / n) : Infinity, all: pa, scattered: pa - p, geometric: geo, penetration: Math.max(0, p - geo), trace: rt };
    };
    return S;
  };
  NM.septalMC = function (c, keV, n, theta0Deg, seed, trace) { const S = NM.septalSetup(c, keV, theta0Deg, seed, trace); if (!S) return null; S.run(n); return S.result(); };

  // ---------------------------------------------------------------- radionuclide therapy: absorbed fraction in a sphere, S value, time-activity curves
  // photon absorbed fraction in a water sphere of radius R (cm) for a uniform source: a 3D Monte Carlo written for this program on the engine's attenuation data.
  // Pair-free (the lines used are below 1.022 MeV). Each interaction is Compton, coherent or photoelectric in the shares of the engine's water tables: Compton
  // scatter follows Klein-Nishina and the electron set in motion is absorbed where it starts; coherent (Rayleigh) scattering changes the direction only, with
  // no energy deposited, sampled as the engine does it (the element struck, then Thomson inside that element's forward cone: no atomic form factors; D-18);
  // photoelectric absorption deposits the photon's energy; photons below 10 keV are absorbed.
  NM.sphereAF = function (keV, R, n, seed) {
    const e = EN(), w = matOf('water'); if (!e || !w) return null;
    const r = rng(seed || 91), E0 = keV / 1000, NG = e.NG, nc = w.cohN, bound = !!(e.opts && e.opts.boundIncoh), U = () => r.u();
    let sum = 0, sum2 = 0, esc0 = 0, coh1 = 0, nCoh = 0, cos1 = 0, escE = 0, lost = 0;
    for (let i = 0; i < n; i++) {
      let rr = R * Math.cbrt(r.u()), ct = 2 * r.u() - 1, ph = 2 * Math.PI * r.u(), st = Math.sqrt(1 - ct * ct);
      let x = rr * st * Math.cos(ph), y = rr * st * Math.sin(ph), z = rr * ct;
      ct = 2 * r.u() - 1; ph = 2 * Math.PI * r.u(); st = Math.sqrt(1 - ct * ct);
      let u = st * Math.cos(ph), v = st * Math.sin(ph), q = ct, E = E0, dep = 0, first = true, ended = false;
      for (let guard = 0; guard < 1000; guard++) {
        if (E < 0.010) { dep += E; ended = true; break; }
        const gi = e.gi(E), i0 = gi | 0, f = gi - i0, mu = w.mu[i0] + f * (w.mu[i0 + 1] - w.mu[i0]), pC = w.pC[i0] + f * (w.pC[i0 + 1] - w.pC[i0]);
        const b = x * u + y * v + z * q, c = x * x + y * y + z * z - R * R, sb = -b + Math.sqrt(Math.max(0, b * b - c)), s = -Math.log(r.u()) / mu;
        if (s >= sb) { if (first) esc0++; escE += E; ended = true; break; }
        const firstHere = first;
        first = false; x += u * s; y += v * s; z += q * s;
        const pR = w.pR[i0] + f * (w.pR[i0 + 1] - w.pR[i0]), rk = r.u();
        if (rk >= pC + pR) { dep += E; ended = true; break; }
        let cs;
        if (rk >= pC) {
          // coherent: the element is drawn from the cumulative shares at grid point i0 or i0 + 1 (probability 1 - f or f), and its cone cosine is interpolated
          const g1 = i0 + 1, gs = nc > 1 && r.u() < f ? g1 : i0;
          let j = 0;
          if (nc > 1) { const rj = r.u(); while (j < nc - 1 && rj >= w.cohCum[j * NG + gs]) j++; }
          const c0 = w.cohCos[j * NG + i0] + f * (w.cohCos[j * NG + g1] - w.cohCos[j * NG + i0]);
          do { cs = c0 + (1 - c0) * r.u(); } while (2 * r.u() > 1 + cs * cs);
          nCoh++; if (firstHere) { coh1++; cos1 += cs; }
        } else {
          const k = E / 0.51099895, emin = 1 / (1 + 2 * k), fmax = 1 / emin + emin;
          let eps;
          // with the engine's bound incoherent option: the element once per event, then Klein-Nishina kept with probability S(x,Z)/Z, as in the engine
          const jI = bound ? e.incohElement(w, E, U) : 0;
          for (;;) {
            for (let tr = 0; tr < 200; tr++) { eps = emin + (1 - emin) * r.u(); cs = 1 - (1 / eps - 1) / k; const f2 = 1 / eps + eps - (1 - cs * cs); if (r.u() * fmax <= f2) break; }
            if (!bound || e.incohKeep(w, jI, E, cs, U)) break;
          }
          dep += E * (1 - eps); E *= eps;
        }
        const sn = Math.sqrt(Math.max(0, 1 - cs * cs)), p2 = 2 * Math.PI * r.u(), cp = Math.cos(p2), sp = Math.sin(p2);
        let nu, nv, nq;
        if (Math.abs(q) > 0.99999) { nu = sn * cp; nv = sn * sp; nq = cs * Math.sign(q); }
        else { const den = Math.sqrt(1 - q * q); nu = sn * (u * q * cp - v * sp) / den + u * cs; nv = sn * (v * q * cp + u * sp) / den + v * cs; nq = -sn * cp * den + q * cs; }
        const nn = Math.sqrt(nu * nu + nv * nv + nq * nq); u = nu / nn; v = nv / nn; q = nq / nn;
      }
      if (!ended) lost++;
      const a = dep / E0; sum += a; sum2 += a * a;
    }
    const m = sum / n, sd = Math.sqrt(Math.max(0, sum2 / n - m * m) / Math.max(1, n - 1));
    // coherentFirst: the share of first interactions that were coherent, and coherentFirstCos their mean cosine (to compare with the engine's data at the
    // starting energy); escaped: the mean fraction of E0 that leaves the sphere (phi + escaped = 1 unless a history hits the guard, counted in lost)
    return { phi: m, err: sd, escUncollided: esc0 / n, n: n, coherentFirst: n > esc0 ? coh1 / (n - esc0) : 0, coherentFirstCos: coh1 ? cos1 / coh1 : 0, coherentPerPhoton: nCoh / n, escaped: escE / E0 / n, lost: lost };
  };
  // probability that a photon from a uniform source in a sphere leaves without interacting (numerical quadrature, to check the Monte Carlo)
  NM.escapeUncollided = function (keV, R) {
    const mu = NM.muWater(keV), K = 160;
    let s = 0;
    for (let i = 0; i < K; i++) { const r = R * Math.cbrt((i + 0.5) / K), w = 1; let t = 0; for (let j = 0; j < K; j++) { const c = -1 + 2 * (j + 0.5) / K, l = -r * c + Math.sqrt(Math.max(0, R * R - r * r * (1 - c * c))); t += Math.exp(-mu * l); } s += w * t / K; }
    return s / K;
  };
  // electrons: the share of the energy of a uniform source in a water sphere of radius R (cm) that stays in it. Each electron gives up its energy along its track
  // as the stopping power of the engine says. A point at a distance r from where an electron starts is still inside the sphere with the probability
  // 1 - 3x/4 + x^3/16, x = r / R (zero for x above 2): the overlap of two spheres. The track bends, so r is less than the path travelled: r is the root mean
  // square distance of Lewis (Phys Rev 78, 526, 1950), d<r2>/ds = 2 q and dq/ds = 1 - g q, with q the mean of r along the direction of flight and g(E) the
  // transport coefficient of the elastic scattering (Rutherford, screened as by Moliere). Left out: the spread of r and of the loss about their means and
  // the range of the delta rays; the bremsstrahlung (under 1 %) is taken to leave the sphere.
  const MEC = 510.99895, ALPHA = 1 / 137.036, WATER_N = 3.3428e22;             // keV; molecules of water per cm3 at 1 g/cm3
  const elasticG = keV => {                                                   // 1/cm
    const p2 = keV * (keV + 2 * MEC), W = keV + MEC, b2 = p2 / (W * W); let g = 0;
    for (const q of [[1, 2], [8, 1]]) {
      const Z = q[0], az = ALPHA * Z, eta = 0.25 * ALPHA * ALPHA * MEC * MEC * Math.pow(Z, 2 / 3) / (0.885 * 0.885 * p2) * (1.13 + 3.76 * az * az / b2);
      g += q[1] * WATER_N * 2 * Math.PI * Z * (Z + 1) * Math.pow(2.8179403e-13 * MEC, 2) / (p2 * b2) * (Math.log(1 + 1 / eta) - 1 / (1 + eta));
    }
    return g;
  };
  // where an electron of keV leaves its energy: pushes pairs (distance r in cm, energy in keV times wt) on out
  function trackDeposit(keV, wt, out) {
    const e = EN(), w = matOf('water'), n = 100, dE = keV / n; let r2 = 0, q = 0;
    for (let i = 0; i < n; i++) {
      const E = keV - (i + 0.5) * dE, T = Math.max(0.01, E / 1000), sc = e.tab(w.sColE, T), sr = e.tab(w.sRad, T), ds = dE / 1000 / (sc + sr), g = elasticG(E), x = Math.exp(-g * ds), q1 = 1 / g + (q - 1 / g) * x;
      const d2 = 2 * (ds / g + (q - 1 / g) * (1 - x) / g);
      out.push(Math.sqrt(r2 + d2 / 2), wt * dE * sc / (sc + sr)); r2 += d2; q = q1;
    }
  }
  // the spectrum of one beta group (Fermi theory: phase space, the Coulomb function in the approximation of Bethe and Bacher, and q2 + l2 p2 for a unique
  // first forbidden transition, l2 the ratio of the Coulomb functions): the relative number of electrons per keV at T; Q the end point (keV), Z of the daughter
  NM.betaShape = function (T, Q, Z, l2) {
    if (T <= 0 || T >= Q) return 0;
    const W = 1 + T / MEC, p2 = W * W - 1, p = Math.sqrt(p2), k = (Q - T) / MEC, az = ALPHA * Z, nu = 2 * Math.PI * az * W / p;
    return p * W * k * k * nu / (1 - Math.exp(-nu)) * Math.pow(W * W * (1 + 4 * az * az) - 1, Math.sqrt(1 - az * az) - 1) * (l2 ? k * k + l2 * p2 : 1);
  };
  const BKERN = {};
  function betaKernel(keV, key) {
    const id = key || 'e' + keV; if (BKERN[id]) return BKERN[id];
    const out = []; let E = 0;
    if (!key) { trackDeposit(keV, 1, out); E = keV; }
    else for (const g of NM.SCHEME[key].groups) {
      const n = 40, h1 = g[0] / n, N = []; let s = 0;
      for (let i = 0; i < n; i++) { N.push(NM.betaShape((i + 0.5) * h1, g[0], NM.SCHEME[key].Zd, g[2])); s += N[i]; }
      for (let i = 0; i < n; i++) { const T = (i + 0.5) * h1, c = g[1] * N[i] / s; trackDeposit(T, c, out); E += c * T; }
    }
    if (Object.keys(BKERN).length > 40) for (const k of Object.keys(BKERN)) delete BKERN[k];
    return (BKERN[id] = { d: Float64Array.from(out), E: E });
  }
  // keV: the energy of the electrons, or with key (a nuclide of SCHEME) the mean energy of its beta spectrum, which then sets the range only
  NM.betaAF = function (keV, R, key) {
    const e = EN(), w = matOf('water'); if (!e || !w) return { phi: 0, range: 0 };
    const k = betaKernel(keV, key); let s = 0;
    for (let i = 0; i < k.d.length; i += 2) { const x = k.d[i] / R; if (x < 2) s += k.d[i + 1] * (1 - 0.75 * x + x * x * x / 16); }
    return { phi: s / k.E, range: e.tab(w.range, keV / 1000) };
  };
  NM.betaMean = key => betaKernel(0, key).E / NM.SCHEME[key].groups.reduce((a, g) => a + g[1], 0);      // keV, of the spectrum used
  // decay schemes used for the sphere example (typical values, not read for this program; check a nuclear data table before any real use), except groups, the beta
  // groups read from the LNHB tables: end point (keV), share per decay, l2 of betaShape for a unique first forbidden transition; Zd is the atomic number of the daughter
  NM.SCHEME = {
    lu177: { n: 'Lu-177', beta: 133.5, Zd: 72, groups: [[496.8, 0.7945], [383.8, 0.0899], [175.5, 0.1155]], gam: [[208.4, 0.104], [112.9, 0.062]], hl: NUC.lu177.hl, note: 'typical' },
    i131: { n: 'I-131', beta: 181.9, Zd: 54, groups: [[606.3, 0.894], [333.8, 0.072], [247.9, 0.0213], [303.9, 0.0064], [806.9, 0.0039, 0.87]], gam: [[364.5, 0.815], [637, 0.072]], hl: NUC.i131.hl, note: 'half-life read (LNHB); energies and intensities typical' },
    y90: { n: 'Y-90', beta: 933.7, Zd: 40, groups: [[2278.7, 1, 0.91]], gam: [], hl: NUC.y90.hl, note: 'half-life read (LNHB); mean beta energy typical' },
  };
  const MEVJ = 1.602176634e-13;
  // self-absorbed dose per decay in a water sphere of volume volMl: energy absorbed per decay (MeV) from the beta group and each photon line, and S in Gy per Bq s
  NM.sphereS = function (key, volMl, nHist, seed) {
    const sc = NM.SCHEME[key], R = Math.cbrt(3 * volMl / (4 * Math.PI)), m = volMl * 1e-3, parts = [];
    const b = NM.betaAF(sc.beta, R, key); parts.push({ what: 'beta (mean energy ' + sc.beta + ' keV)', E: sc.beta / 1000, n: 1, phi: b.phi, err: 0 });
    for (const g of sc.gam) { const a = NM.sphereAF(g[0], R, nHist || 4000, seed); parts.push({ what: g[0] + ' keV photon', E: g[0] / 1000, n: g[1], phi: a ? a.phi : 0, err: a ? a.err : 0 }); }
    let E = 0, E2 = 0; for (const p of parts) { E += p.n * p.E * p.phi; E2 += Math.pow(p.n * p.E * p.err, 2); }
    return { R: R, mass: m, parts: parts, MeVperDecay: E, err: Math.sqrt(E2), S: E * MEVJ / m, Serr: Math.sqrt(E2) * MEVJ / m };
  };
  // time-activity curve: A(t) = A0 * sum c_i exp(-lambda_i t), lambda in 1/h; c may be negative for an uptake phase. Areas in MBq h.
  NM.tacAt = (p, t) => { let s = 0; for (const c of p.comps) s += c[0] * Math.exp(-c[1] * t); return p.A0 * s; };
  NM.tacArea = p => { let s = 0; for (const c of p.comps) s += c[0] / c[1]; return p.A0 * s; };
  // area from sampled points (t h, A MBq): trapezoids from time zero (A(0) = 0 for an uptake curve) plus a tail from the last point: 'fit' uses a mono-exponential fitted to the last k points,
  // 'phys' uses physical decay only, 'none' ends at the last point.
  NM.areaFromPoints = function (t, A, tail, hlPhys, k, fromZero) {
    let s = 0;
    const T = fromZero === false ? t.slice() : [0].concat(t), AA = fromZero === false ? A.slice() : [0].concat(A);
    for (let i = 1; i < T.length; i++) s += 0.5 * (AA[i] + AA[i - 1]) * (T[i] - T[i - 1]);
    const n = t.length, last = A[n - 1]; let lam = 0, tailA = 0;
    if (tail === 'phys') { lam = LN2 / hlPhys; tailA = last / lam; }
    else if (tail === 'fit') { const kk = Math.min(k || 3, n), f = NM.monoFit(t.slice(n - kk), A.slice(n - kk)); lam = f.lambda; tailA = lam > 0 ? last / lam : 0; }
    return { area: s + tailA, trap: s, tail: tailA, lambda: lam };
  };
  NM.monoFit = function (t, A) {
    const n = t.length; let sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (let i = 0; i < n; i++) { const y = Math.log(A[i]); sx += t[i]; sy += y; sxx += t[i] * t[i]; sxy += t[i] * y; }
    const den = n * sxx - sx * sx, sl = den ? (n * sxy - sx * sy) / den : 0;
    return { lambda: -sl, A0: Math.exp((sy - sl * sx) / n), hl: sl < 0 ? LN2 / -sl : Infinity };
  };
  NM.effHalfLife = (tp, tb) => tp * tb / (tp + tb);
  // absorbed dose (Gy) from a time-integrated activity (MBq h) and S (Gy per Bq s)
  NM.doseGy = (areaMBqh, S) => areaMBqh * 1e6 * 3600 * S;

  BL.nm = NM;
})();
