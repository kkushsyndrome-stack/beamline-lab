/* Beamline Lab, radiation protection: dose assessment and emergencies (#hpdose).
 *
 * Four workbenches in one section: decay and ingrowth, internal dosimetry, transport of radioactive material, and emergencies
 * (a lost or damaged source). The pure calculations are on BL.hpdose so that the tests and the tutorials can reproduce numbers.
 *
 * Where every number comes from
 *   READ     half-lives, photon lines and yields: LNHB/CEA recommended-data tables (Mo-99, Tc-99m, Sr-90, Y-90, Cs-137, Ba-137m, Ra-226,
 *            Rn-222, Co-60, Ir-192, Au-198, I-131, F-18, Tc-99) and AAPM TG-43U1 Table XIII (I-125), as recorded in the project notes;
 *            the Mo-99 half-life (2.7479 d), the 87.6 % branch to Tc-99m and the Ba-137m half-life (2.5545 min) were read on 1 Dec 2026.
 *            A1, A2 and specific activity: 49 CFR 173.435; label categories and transport index: 49 CFR 172.403 and 173.403; surface
 *            limits: 49 CFR 173.441; excepted-package surface limit: 49 CFR 173.421; mixtures: 49 CFR 173.433 (eCFR, text of 1 Nov 2026,
 *            read 1 Dec 2026). The ALI and DAC-hour definitions and the 5 rem annual limit: 10 CFR 20.1003 and 20.1201 and the
 *            introduction to Appendix B of Part 20 (govinfo, CFR 2024 edition). Emergency worker guidelines (Table 3-1) and the public
 *            protective action guide (Table 2-1): US EPA PAG Manual, EPA-400/R-17/001 (January 2017).
 *   COMPUTED air-kerma rate constants from the READ photon lines and the NIST mass energy-absorption coefficients of air held by this
 *            program's engine; attenuation from the engine's NIST tables.
 *            Build-up factors: NUREG/CR-5740 (see GP). The iodine model: ICRP parameters as drawn by Leggett 2010 (see KINDS).
 *   ILLUSTRATIVE the other compartment-model rates, absorbed energies and organ masses, the shelter factor and
 *            the flat H*(10)/air-kerma option are teaching values chosen here. The H*(10)/air-kerma coefficient per photon line is the table
 *            of ICRP 74 values as reproduced in the Chinese standard GBZ/T 144-2002, read 8 Dec 2026 (see H10K). The ALI and DAC values of Table 1 of Appendix B to Part 20
 *            are published as page images that could not be read, so no regulatory dose coefficient is used anywhere. */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt;

  // ================================================================ numerical core
  const ident = n => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
  const mmul = (A, B) => { const n = A.length, C = Array.from({ length: n }, () => new Array(n).fill(0)); for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) { const a = A[i][k]; if (a !== 0) for (let j = 0; j < n; j++) C[i][j] += a * B[k][j]; } return C; };
  const mnorm = A => { let m = 0; for (const r of A) { let s = 0; for (const v of r) s += Math.abs(v); m = Math.max(m, s); } return m; };

  // exp(A t) for a compartment-type matrix: off-diagonal entries are not negative, diagonal entries are not positive. Writing
  // A = -cI + (A + cI) makes the series run on a matrix with no negative entries, so there is no cancellation and a very small
  // number keeps its relative accuracy. This is what lets equal or nearly equal half-lives work: no division by a difference.
  function expmNN(A, t) {
    const n = A.length;
    if (!(t > 0)) return ident(n);
    let c = 0; for (let i = 0; i < n; i++) c = Math.max(c, -A[i][i]);
    let x = mnorm(A) * t, s = 0; while (x > 0.5 && s < 80) { x /= 2; s++; }
    const f = t / Math.pow(2, s), B = A.map((r, i) => r.map((v, j) => f * (v + (i === j ? c : 0))));
    let M = ident(n), T = ident(n);
    for (let k = 1; k < 80; k++) {
      T = mmul(T, B); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) T[i][j] /= k;
      let tn = 0; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { M[i][j] += T[i][j]; tn += T[i][j]; }
      if (tn < 1e-18 * mnorm(M)) break;
    }
    const e = Math.exp(-c * f);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) M[i][j] *= e;
    for (let k = 0; k < s; k++) M = mmul(M, M);
    return M;
  }
  const mvec = (M, v) => M.map(r => { let s = 0; for (let j = 0; j < v.length; j++) s += r[j] * v[j]; return s; });

  function rng(seed) {
    let a = (seed * 2654435761 + 12345) >>> 0, spare = null;
    const u = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    for (let i = 0; i < 4; i++) u();
    return { u: u, g() { if (spare !== null) { const s = spare; spare = null; return s; } let x, y, r; do { x = 2 * u() - 1; y = 2 * u() - 1; r = x * x + y * y; } while (r >= 1 || r === 0); const f = Math.sqrt(-2 * Math.log(r) / r); spare = y * f; return x * f; } };
  }
  const quant = (a, p) => { const s = a.slice().sort((x, y) => x - y), i = p * (s.length - 1), lo = Math.floor(i), f = i - lo; return s[lo] + (s[Math.min(s.length - 1, lo + 1)] - s[lo]) * f; };

  // ================================================================ units and READ decay data
  const TU = { s: 1, min: 60, h: 3600, d: 86400, y: 365.25 * 86400 };
  const toSec = (v, u) => v * (TU[u] || 1);
  // Half-lives (value, unit). Julian years (365.25 d) are used for years. All READ unless marked.
  const NUC = {
    'Mo-99': { name: 'Mo-99', t: 2.7479, u: 'd', src: 'LNHB Mo-99 tables' }, 'Tc-99m': { name: 'Tc-99m', t: 6.0067, u: 'h', src: 'LNHB Tc-99m tables' }, 'Tc-99': { name: 'Tc-99', t: 211.5e3, u: 'y', src: 'LNHB Tc-99 and Mo-99 tables' },
    'Sr-90': { name: 'Sr-90', t: 28.80, u: 'y', src: 'LNHB Sr-90 tables' }, 'Y-90': { name: 'Y-90', t: 2.6684, u: 'd', src: 'LNHB Y-90 tables' }, 'Cs-137': { name: 'Cs-137', t: 30.018, u: 'y', src: 'LNHB Cs-137 tables' },
    'Ba-137m': { name: 'Ba-137m', t: 2.5545, u: 'min', src: 'LNHB Ba-137m tables' }, 'Ra-226': { name: 'Ra-226', t: 1600, u: 'y', src: 'LNHB Ra-226 tables' }, 'Rn-222': { name: 'Rn-222', t: 3.8232, u: 'd', src: 'LNHB Ra-226 tables' },
    'Co-60': { name: 'Co-60', t: 5.2711, u: 'y', src: 'LNHB Co-60 tables' }, 'Ir-192': { name: 'Ir-192', t: 73.827, u: 'd', src: 'LNHB Ir-192 tables' }, 'Au-198': { name: 'Au-198', t: 2.6943, u: 'd', src: 'LNHB Au-198 tables' },
    'I-131': { name: 'I-131', t: 8.0233, u: 'd', src: 'LNHB I-131 tables' }, 'F-18': { name: 'F-18', t: 1.82890, u: 'h', src: 'LNHB F-18 tables' }, 'I-125': { name: 'I-125', t: 59.40, u: 'd', src: 'AAPM TG-43U1 Table XIII' },
  };
  const lamOf = (v, u) => (v > 0 && isFinite(v) ? Math.LN2 / toSec(v, u) : 0);      // per second; 0 means stable
  const halfSec = k => toSec(NUC[k].t, NUC[k].u);

  // ================================================================ decay chains
  // members: [{ half (s, 0 or Infinity = stable), a0 (Bq) }], br[i]: fraction of the decays of member i that feed member i + 1.
  function chainMatrix(lam, br) {
    const n = lam.length, A = Array.from({ length: n }, () => new Array(n).fill(0));
    for (let i = 0; i < n; i++) { A[i][i] = -lam[i]; if (i > 0) A[i][i - 1] = (br && br[i - 1] !== undefined ? br[i - 1] : 1) * lam[i - 1]; }
    return A;
  }
  function chainState(halfs, br, a0, t) {   // atoms and activities at time t (s)
    const lam = halfs.map(x => (x > 0 && isFinite(x) ? Math.LN2 / x : 0)), n = lam.length;
    const N0 = a0.map((a, i) => (lam[i] > 0 ? a / lam[i] : 0));
    const N = mvec(expmNN(chainMatrix(lam, br), t), N0);
    return { N: N, A: N.map((v, i) => v * lam[i]), lam: lam };
  }
  // The closed-form Bateman solution, written for distinct decay constants only (used by the tests and the 'about' text).
  function batemanClosed(lam, br, N1, t) {
    const n = lam.length, out = [];
    for (let m = 0; m < n; m++) {
      let c = N1; for (let i = 0; i < m; i++) c *= (br && br[i] !== undefined ? br[i] : 1) * lam[i];
      let s = 0;
      for (let i = 0; i <= m; i++) { let d = 1; for (let j = 0; j <= m; j++) if (j !== i) d *= lam[j] - lam[i]; s += Math.exp(-lam[i] * t) / d; }
      out.push(c * s);
    }
    return out;
  }
  function chainSeries(halfs, br, a0, times) {
    const lam = halfs.map(x => (x > 0 && isFinite(x) ? Math.LN2 / x : 0)), A = chainMatrix(lam, br), N0 = a0.map((a, i) => (lam[i] > 0 ? a / lam[i] : 0));
    const N = [], Act = [];
    for (const t of times) { const v = mvec(expmNN(A, t), N0); N.push(v); Act.push(v.map((x, i) => x * lam[i])); }
    return { t: times, N: N, A: Act, lam: lam };
  }
  function tmaxDaughter(Tp, Td) { const lp = Math.LN2 / Tp, ld = Math.LN2 / Td; return Math.abs(ld - lp) < 1e-12 * ld ? 1 / ld : Math.log(ld / lp) / (ld - lp); }
  function eqKind(Tp, Td) { if (!(Tp > Td)) return 'none'; return Tp / Td >= 100 ? 'secular' : 'transient'; }
  // activity ratio daughter : parent at time t when only the parent is present at t = 0
  function ratioDP(Tp, Td, b, t) { const lp = Math.LN2 / Tp, ld = Math.LN2 / Td; if (Math.abs(ld - lp) < 1e-12 * ld) return b * ld * t; return b * ld / (ld - lp) * (1 - Math.exp(-(ld - lp) * t)); }
  function ratioLimit(Tp, Td, b) { const lp = Math.LN2 / Tp, ld = Math.LN2 / Td; return Tp > Td ? b * ld / (ld - lp) : Infinity; }
  function timeToFraction(Tp, Td, frac) { // time for the ratio to reach frac of its limit (transient or secular only)
    const lp = Math.LN2 / Tp, ld = Math.LN2 / Td; if (!(Tp > Td)) return NaN; return -Math.log(1 - frac) / (ld - lp);
  }

  // A generator: parent P, daughter D, elutions at the given times (s); eta is the fraction of D removed. init: 'parent' or 'equilibrium'.
  function generator(o) {
    const lp = Math.LN2 / o.Tp, ld = Math.LN2 / o.Td, b = o.branch === undefined ? 1 : o.branch, A = chainMatrix([lp, ld], [b]);
    let N = [o.a0 / lp, 0];
    if (o.init === 'equilibrium' && o.Tp > o.Td) N[1] = b * lp / (ld - lp) * N[0];
    const ev = o.elutions.slice().sort((x, y) => x - y).filter(x => x >= 0 && x <= o.tEnd), pts = [], eluted = [];
    let t0 = 0; const seg = (ta, tb) => { const n = 24; for (let k = 0; k <= n; k++) { const t = ta + (tb - ta) * k / n, v = mvec(expmNN(A, t - ta), N); pts.push([t, v[0] * lp, v[1] * ld]); } };
    for (const te of ev) {
      seg(t0, te); N = mvec(expmNN(A, te - t0), N); t0 = te;
      eluted.push({ t: te, A: o.eta * N[1] * ld, before: N[1] * ld }); N[1] *= 1 - o.eta; pts.push([te, N[0] * lp, N[1] * ld]);
    }
    seg(t0, o.tEnd);
    return { pts: pts, eluted: eluted };
  }

  // ================================================================ internal dosimetry: a teaching compartment model
  // States (activity, Bq): 0 lung, 1 gut, 2 blood, 3 long-term organ, 4 soft tissue, 5 urine (cumulative), 6 faeces (cumulative),
  // 7 transformations (Bq day) in the tissue the dose is given to: the whole body, or the target organ of the set. Rates are per day.
  // ILLUSTRATIVE parameter sets with typical qualitative behaviour, not ICRP models, except iodine: that set is the three-compartment model of
  // Riggs with the ICRP parameters for workers (ICRP 56, 67, 68, 78), rates as drawn in R. W. Leggett, Radiat. Res. 174 (2010) 496, figure 1, read on
  // 24 December 2026: blood to thyroid 0.8316 and to urine 1.9404 (30 % to 70 %, blood half-time 0.25 d), thyroid to the rest of the body 0.0086625
  // (80 d), rest of the body to blood 0.0462 and to faeces 0.01155 (12 d). In that set state 2 is the inorganic iodide, 3 the thyroid, 4 the organic
  // iodine of the rest of the body. Typical, not read: emptying of the bladder 12 per day (ub), of the stomach 6 per day.
  // Inhaled vapour leaves the airways at 100 per day, nine tenths to the blood and one tenth (lungOut) out of the body: what settles in the front of the nose is not
  // absorbed (IAEA Safety Reports Series 37, 2004, section 2). With it, thyroid and urine follow table II-1 there, days 1 to 6, within 3 %.
  // ot: organ to soft tissue, tf: soft tissue to faeces, target: the organ that carries the dose, mass (kg) and wT its tissue weighting factor.
  const KINDS = {
    iodine: { name: 'Iodine: thyroid and urine', lungAbs: 90, lungOut: 10, lungMech: 0, gut: 6, f1: 1, bu: 1.9404, bo: 0.8316, bt: 0, tb: 0.0462, ob: 0, ot: 0.0086625, tf: 0.01155, ub: 12, target: 'Thyroid', mass: 0.02, wT: 0.05, note: 'Iodine as a vapour (nine tenths of it reach the blood) or in solution: 30 % of what reaches the blood is taken up by the thyroid within a day, the rest leaves in the urine; the thyroid gives it back slowly.' },
    rapid: { name: 'Rapid, mainly urinary', lungAbs: 0.5, lungMech: 0.03, gut: 4, f1: 0.9, bu: 3, bo: 0.2, bt: 1, tb: 0.7, ob: 0.05, note: 'Soluble form: absorbed from the lung and gut within a day or two, then cleared in urine; a small share is held in an organ for a few weeks.' },
    wholebody: { name: 'Whole-body soft tissue', lungAbs: 0.5, lungMech: 0.03, gut: 4, f1: 0.99, bu: 0.5, bo: 3, bt: 1, tb: 0.7, ob: 0.0063, note: 'Distributes through soft tissue and leaves slowly, with a biological half-time of about 110 days in this teaching set.' },
    organ: { name: 'Long-term organ retention', lungAbs: 0.05, lungMech: 0.03, gut: 4, f1: 0.3, bu: 1, bo: 0.8, bt: 1, tb: 0.7, ob: 0.0005, note: 'A bone-seeking or organ-seeking element: a large share of what reaches the blood is held for years, so the committed dose is spread over decades.' },
    insoluble: { name: 'Insoluble, held in the lung', lungAbs: 0.001, lungMech: 0.02, gut: 4, f1: 0.01, bu: 1, bo: 0.1, bt: 1, tb: 0.7, ob: 0.001, note: 'Poorly soluble particles: they stay in the lung for months to years, with a slow trickle to the gut and the blood.' },
  };
  const ROUTES = { inhal: 'Inhalation', ingest: 'Ingestion', inject: 'Injection or wound uptake (to blood)' };
  // Energy (MeV) that one decay leaves in a thyroid of 20 g. I-131: the beta particle and a little of the 364 keV photons. I-125: 0.02 from its electrons and about a
  // quarter of 0.04 from its photons of 27 to 35 keV. Typical, not read; with them the dose coefficients come within 11 % of the published ones.
  const EDEC = { 'I-131': 0.2, 'I-125': 0.03 };
  function compMatrix(p, lamP) {   // lamP per day
    const A = Array.from({ length: 8 }, () => new Array(8).fill(0));
    A[0][0] = -(p.lungAbs + p.lungMech + (p.lungOut || 0) + lamP); A[1][1] = -(p.gut + lamP); A[2][2] = -(p.bu + p.bo + p.bt + lamP); A[3][3] = -(p.ob + lamP); A[4][4] = -(p.tb + lamP);
    A[2][0] = p.lungAbs; A[1][0] = p.lungMech; A[2][1] = p.gut * p.f1; A[6][1] = p.gut * (1 - p.f1); A[5][2] = p.bu; A[3][2] = p.bo; A[4][2] = p.bt; A[2][3] = p.ob; A[2][4] = p.tb;
    if (p.ot) { A[3][3] -= p.ot; A[4][3] = p.ot; } if (p.tf) { A[4][4] -= p.tf; A[6][4] = p.tf; }
    if (p.target) A[7][3] = 1; else for (let i = 0; i < 5; i++) A[7][i] = 1;
    return A;
  }
  // the same matrix with three more states for the samples: 8 bladder (only where the set has one), 9 and 10 the activity, decayed to now, of all urine and faeces so far
  function sampleMatrix(p, lamP) {
    const A = compMatrix(p, lamP).map(r => r.concat([0, 0, 0])); for (let i = 0; i < 3; i++) A.push(new Array(11).fill(0));
    if (p.ub) { A[5][2] = 0; A[8][2] = p.bu; A[8][8] = -(p.ub + lamP); A[5][8] = A[9][8] = p.ub; } else A[9][2] = p.bu;
    A[10][1] = p.gut * (1 - p.f1); if (p.tf) A[10][4] = p.tf; A[9][9] = A[10][10] = -lamP;
    return A;
  }
  const start = route => { const v = new Array(8).fill(0); v[route === 'inhal' ? 0 : route === 'ingest' ? 1 : 2] = 1; return v; };
  // Fractions of one unit of intake at time t (days). urine and faeces: the rate at which the activity leaves at that moment, per day. urine24 and faeces24:
  // what a sample collected over the 24 hours before t holds at t (from the intake, if that is less than a day ago), as a laboratory measures it.
  function bio(p, lamP, route, t) {
    const A = sampleMatrix(p, lamP), y = mvec(expmNN(A, Math.max(0, t - 1)), start(route).concat([0, 0, 0])), left = Math.exp(-lamP), x = mvec(expmNN(A, Math.min(1, t)), y);
    return { lung: x[0], gut: x[1], blood: x[2], organ: x[3], soft: x[4], wb: x[0] + x[1] + x[2] + x[3] + x[4] + x[8], urine: p.ub ? p.ub * x[8] : p.bu * x[2], faeces: p.gut * (1 - p.f1) * x[1] + (p.tf || 0) * x[4], cumU: x[5], cumF: x[6], trans: x[7],
      urine24: Math.max(0, x[9] - left * y[9]), faeces24: Math.max(0, x[10] - left * y[10]) };
  }
  const lamDay = (v, u) => Math.LN2 / (toSec(v, u) / 86400);
  const DAYS50 = 50 * 365.25;
  // committed dose per unit intake (Sv/Bq) = decays in 50 years x energy absorbed per decay / mass of tissue. ILLUSTRATIVE (whole-body average), or, for a set
  // with a target organ, the effective dose: the dose of that organ (organ, Sv/Bq) times its weighting factor, the rest of the body left out.
  function doseCoeff(p, lamP, route, EabsMeV, massKg, horizon) {
    const x = mvec(expmNN(compMatrix(p, lamP), horizon || DAYS50), start(route)), decays = x[7] * 86400;
    const d = decays * EabsMeV * 1.602177e-13 / massKg; return { decays: decays, perBq: p.target ? d * p.wT : d, organ: p.target ? d : null };
  }
  function perturb(p, gsd, R) {
    const q = Object.assign({}, p), f = () => Math.exp(R.g() * Math.log(gsd));
    for (const k of ['lungAbs', 'bu', 'bo', 'ob', 'tb'].concat(p.ot ? ['ot'] : [])) q[k] = p[k] * f();
    q.f1 = Math.min(0.999, Math.max(0.001, p.f1 * f()));
    return q;
  }
  const pick = (r, kind) => (kind === 'urine' ? r.urine24 : kind === 'wb' ? r.wb : kind === 'lung' ? r.lung : kind === 'organ' ? r.organ : r.faeces24);
  // the same number as pick(bio(...), kind) from the states it needs only: the 2000 draws of an estimate would be slow with all of them
  function fracAt(p, lamP, route, t, kind) {
    const smp = kind === 'urine' ? 9 : kind === 'faeces' ? 10 : 0, on = [0, 1, 2, 3, 4].concat(p.ub ? [8] : [], smp ? [smp] : []), F = sampleMatrix(p, lamP), A = on.map(i => on.map(j => F[i][j])), x0 = start(route).concat([0, 0, 0]), v0 = on.map(i => x0[i]), z = on.length - 1;
    if (smp) { const y = mvec(expmNN(A, Math.max(0, t - 1)), v0), x = mvec(expmNN(A, Math.min(1, t)), y); return Math.max(0, x[z] - Math.exp(-lamP) * y[z]); }
    const x = mvec(expmNN(A, t), v0); return kind === 'lung' ? x[0] : kind === 'organ' ? x[3] : x.reduce((a, b) => a + b, 0);
  }
  // One measurement at time t (days after an acute intake): point estimate and a Monte Carlo spread.
  // o: { gsd (model rates), rel (measurement sd, fraction), dt (timing uncertainty, days, uniform +-), n, seed }
  function estimateIntake(p, lamP, route, kind, t, M, o) {
    o = Object.assign({ gsd: 1.5, rel: 0.1, dt: 0, n: 2000, seed: 3 }, o);
    const f0 = pick(bio(p, lamP, route, t), kind), point = f0 > 0 ? M / f0 : NaN;
    const R = rng(o.seed), vals = [];
    for (let i = 0; i < o.n; i++) {
      const q = o.gsd > 1 ? perturb(p, o.gsd, R) : p, tt = Math.max(1e-4, t + (o.dt > 0 ? (2 * R.u() - 1) * o.dt : 0)), m = M * Math.max(0.01, 1 + o.rel * R.g()), f = fracAt(q, lamP, route, tt, kind);
      if (f > 0) vals.push(m / f);
    }
    vals.sort((a, b) => a - b);
    return { point: point, frac: f0, p5: quant(vals, 0.05), p50: quant(vals, 0.5), p95: quant(vals, 0.95), n: vals.length, vals: vals, gsd: Math.exp((Math.log(quant(vals, 0.84)) - Math.log(quant(vals, 0.16))) / 2) };
  }
  // weighted least squares for one acute intake from a series: y_i = I f(t_i); sd_i given or rel * y
  function fitIntake(p, lamP, route, kind, rows, rel) {
    let sw = 0, swy = 0, used = [];
    const fr = rows.map(r => pick(bio(p, lamP, route, r.t), kind));
    rows.forEach((r, i) => { const sd = r.sd > 0 ? r.sd : Math.max(1e-30, rel * Math.abs(r.y)); if (fr[i] > 0 && isFinite(r.y) && r.t > 0) { const w = 1 / (sd * sd); sw += w * fr[i] * fr[i]; swy += w * fr[i] * r.y; used.push([i, sd]); } });
    const I = swy / sw, sdI = 1 / Math.sqrt(sw); let chi2 = 0; const fit = [];
    for (const [i, sd] of used) { const e = (rows[i].y - I * fr[i]) / sd; chi2 += e * e; }
    rows.forEach((r, i) => fit.push(I * fr[i]));
    return { I: I, sd: sdI, chi2: chi2, dof: Math.max(1, used.length - 1), n: used.length, fit: fit, frac: fr };
  }

  // ================================================================ photon data (READ lines) and dose rate
  // LINES holds the gamma lines and, for Ir-192 and I-125, the K x-rays: everything above 20 keV that matters for a bare point source without bremsstrahlung.
  // Cs-137 has the 662 keV line only: the K x-rays of barium (32 to 37 keV) would add about 2 % to the bare source, and any capsule stops them.
  // Air kerma rate constants (uGy m2 GBq-1 h-1) from these lines, and in brackets those of M. M. Ninkovic and F. Adrovic, Air Kerma Rate Constants for Nuclides
  // Important to Gamma Ray Dosimetry and Practical Application, in Gamma Radiation (InTech, 2012), table 1, photons above 20 keV, read 24 December 2026: Co-60 306 (309),
  // Ir-192 108 (109), Au-198 54.1 (54.5), Tc-99m 14.1 (14.1), I-125 35.7 (37.7), Cs-137 75.6 (82.1, which fits a value per decay of Ba-137m).
  const LINES = {
    'Co-60': [[1.173228, 0.9985], [1.332492, 0.999826]], 'Cs-137': [[0.661655, 0.8501]],
    'Ir-192': [[0.2057943, 0.0334], [0.2832668, 0.00266], [0.2959565, 0.2872], [0.30845507, 0.2968], [0.31650618, 0.8275], [0.3744852, 0.00726], [0.4164688, 0.00669], [0.4680688, 0.4781], [0.4845751, 0.03189], [0.588581, 0.04517], [0.60441105, 0.082], [0.6124621, 0.0534], [0.8845365, 0.00291], [0.1363426, 0.00199], [0.065123, 0.0266], [0.066833, 0.0455], [0.0614873, 0.01211], [0.0630011, 0.0209]],
    'Au-198': [[0.41180205, 0.9562], [0.6758836, 0.00804]], 'Tc-99m': [[0.140511, 0.885]], 'I-125': [[0.027202, 0.406], [0.027472, 0.757], [0.03098, 0.202], [0.03171, 0.0439], [0.035492, 0.0668]],
  };
  const DOSE_NUC = ['Co-60', 'Cs-137', 'Ir-192', 'Au-198', 'Tc-99m', 'I-125'];
  const MATNAME = { lead: 'Lead', iron: 'Steel (iron)', concrete: 'Concrete', water: 'Water', tungsten: 'Tungsten' };
  const eng = key => { const e = BL.B.MATS[BL.ID[key]]; return e; };
  const muAir = E => eng('air').muEn(E);                              // cm2/g, E in MeV
  const muLin = (key, E) => eng(key).muRho(E) * eng(key).rho;         // cm-1
  const KC = 1.602177e-13 * 0.1 / (4 * Math.PI) * 3600 * 1e12;        // MeV cm2/g per decay -> uGy m2 per MBq per h at 1 m
  function lineSet(nuc) { return (LINES[nuc] || []).map(l => ({ E: l[0], y: l[1], w: l[1] * l[0] * muAir(l[0]) })); }
  function gammaK(nuc) { let s = 0; for (const l of lineSet(nuc)) s += l.w; return s * KC; }       // uGy m2 MBq-1 h-1 (photon lines listed only)
  /* Build-up factors for exposure (air kerma), point isotropic source in an unbounded medium: the G-P (geometric progression) coefficients of
   * D. K. Trubey, New Gamma-Ray Buildup Factor Data for Point Kernel Calculations: ANS-6.4.3 Standard Reference Data, NUREG/CR-5740 (ORNL/RSIC-49/R1, 1991),
   * Table 5.1, part "exposure": iron p. II-85, tungsten II-91, lead II-92, water II-94, concrete II-96; read as page images on 24 December 2026.
   * Rows: [energy (MeV), b, c, a, Xk, d]. With x in mean free paths: K = c x^a + d (tanh(x / Xk - 2) - tanh(-2)) / (1 - tanh(-2)) and
   * B = 1 + (b - 1) (K^x - 1) / (K - 1). The coefficients are interpolated linearly in ln E; the fit holds to 40 mean free paths, and K stays at its value there
   * beyond. The report leaves coherent scattering out of the mean free path, so the attenuation that goes with B leaves it out too. */
  const GP = {
    iron: [[0.03, 1.028, 0.374, 0.190, 29.34, -0.3170], [0.06, 1.148, 0.405, 0.208, 14.17, -0.1142], [0.1, 1.389, 0.557, 0.144, 14.11, -0.0791], [0.15, 1.660, 0.743, 0.079, 14.12, -0.0476], [0.2, 1.839, 0.911, 0.034, 13.23, -0.0334], [0.3, 1.973, 1.095, -0.009, 11.86, -0.0183],
      [0.4, 1.992, 1.187, -0.027, 10.72, -0.0140], [0.5, 1.967, 1.240, -0.039, 8.34, -0.0074], [0.6, 1.947, 1.247, -0.040, 8.20, -0.0096], [0.8, 1.906, 1.233, -0.038, 7.93, -0.0110], [1, 1.841, 1.250, -0.048, 19.49, 0.0140], [1.5, 1.750, 1.197, -0.040, 15.90, 0.0110]],
    tungsten: [[0.03, 1.009, 0.388, 0.187, 19.12, -0.0843], [0.06, 1.048, 0.314, 0.257, 14.20, -0.1100], [0.12, 1.501, 0.340, 0.305, 24.33, -0.1784], [0.14, 1.314, 0.210, 0.156, 10.36, 0.0356], [0.15, 1.253, 0.145, 0.353, 15.12, -0.0845], [0.2, 1.155, 0.248, 0.347, 13.68, -0.1966], [0.3, 1.170, 0.487, 0.168, 13.62, -0.0812],
      [0.4, 1.234, 0.601, 0.123, 14.14, -0.0647], [0.5, 1.293, 0.672, 0.098, 14.13, -0.0532], [0.6, 1.338, 0.722, 0.080, 13.69, -0.0438], [0.8, 1.402, 0.797, 0.057, 13.71, -0.0334], [1, 1.436, 0.853, 0.042, 13.34, -0.0285], [1.5, 1.421, 0.977, 0.013, 14.30, -0.0205]],
    lead: [[0.03, 1.007, 0.322, 0.246, 13.67, -0.1030], [0.06, 1.033, 0.320, 0.260, 13.89, -0.1223], [0.12, 1.644, 0.970, 0.136, 16.10, -0.1135], [0.14, 1.472, 0.479, 0.273, 16.50, -0.2153], [0.15, 1.402, 0.352, 0.269, 17.09, -0.0247], [0.2, 1.201, 0.158, 0.426, 14.12, -0.1873], [0.3, 1.148, 0.422, 0.203, 13.49, -0.1013],
      [0.4, 1.187, 0.562, 0.137, 14.19, -0.0706], [0.5, 1.233, 0.634, 0.109, 14.20, -0.0556], [0.6, 1.269, 0.685, 0.089, 13.78, -0.0440], [0.8, 1.329, 0.759, 0.065, 13.69, -0.0317], [1, 1.367, 0.811, 0.051, 13.67, -0.0283], [1.5, 1.369, 0.942, 0.020, 14.65, -0.0207]],
    water: [[0.03, 2.335, 0.736, 0.087, 13.28, -0.0419], [0.06, 4.983, 1.730, -0.126, 13.64, 0.0561], [0.1, 4.663, 2.221, -0.186, 13.33, 0.0826], [0.15, 3.897, 2.242, -0.185, 14.19, 0.0777], [0.2, 3.478, 2.154, -0.176, 14.50, 0.0774], [0.3, 2.920, 2.022, -0.164, 14.21, 0.0655],
      [0.4, 2.660, 1.882, -0.149, 14.24, 0.0595], [0.5, 2.500, 1.766, -0.135, 14.33, 0.0546], [0.6, 2.377, 1.679, -0.124, 14.23, 0.0503], [0.8, 2.212, 1.544, -0.105, 14.36, 0.0437], [1, 2.103, 1.441, -0.089, 14.22, 0.0378], [1.5, 1.939, 1.269, -0.058, 14.52, 0.0246]],
    concrete: [[0.03, 1.212, 0.421, 0.201, 14.12, -0.1079], [0.06, 2.125, 0.664, 0.118, 11.90, -0.0615], [0.1, 2.766, 1.069, 0.001, 12.64, -0.0251], [0.15, 2.824, 1.315, -0.049, 8.66, -0.0048], [0.2, 2.716, 1.430, -0.070, 18.52, 0.0108], [0.3, 2.522, 1.492, -0.082, 16.59, 0.0161],
      [0.4, 2.372, 1.494, -0.085, 15.96, 0.0194], [0.5, 2.271, 1.466, -0.082, 16.25, 0.0195], [0.6, 2.192, 1.434, -0.078, 17.02, 0.0199], [0.8, 2.066, 1.386, -0.073, 15.07, 0.0202], [1, 1.982, 1.332, -0.065, 15.38, 0.0193], [1.5, 1.848, 1.227, -0.047, 16.41, 0.0160]],
  };
  const TH2 = Math.tanh(-2), gpMemo = {};
  function gpRow(mat, E) {   // the coefficients [b, c, a, Xk, d] at one energy
    const key = mat + E, t = GP[mat]; if (gpMemo[key]) return gpMemo[key];
    let i = 1; while (i < t.length - 1 && E > t[i][0]) i++;
    const f = Math.min(1, Math.max(0, Math.log(E / t[i - 1][0]) / Math.log(t[i][0] / t[i - 1][0])));
    return (gpMemo[key] = t[i].slice(1).map((v, k) => t[i - 1][k + 1] + f * (v - t[i - 1][k + 1])));
  }
  function buildUp(mat, E, x) {   // B at x mean free paths (coherent scattering left out)
    if (!(x > 0)) return 1;
    const q = gpRow(mat, E), y = Math.min(x, 40), K = q[1] * Math.pow(y, q[2]) + q[4] * (Math.tanh(y / q[3] - 2) - TH2) / (1 - TH2);
    return 1 + (q[0] - 1) * (Math.abs(K - 1) < 1e-6 ? x : (Math.pow(K, x) - 1) / (K - 1));
  }
  const muBroad = (key, E) => (eng(key).muRho(E) - eng(key).cohRho(E)) * eng(key).rho;   // cm-1, without coherent scattering: the partner of B
  // Layer depths are in mean free paths at the primary energy. For a heavy inner layer followed by
  // a lighter one, separate the primary and scattered terms (twoShell below). Other orders retain
  // the exponential transition to the build-up of the outer material.
  const HEAVY = { water: 0, concrete: 0, iron: 0, tungsten: 1, lead: 1 };
  // The tables hold for a source in an unbounded medium. A shield has air outside, and the photons that more material would throw back are missing: of the
  // scattered part, B - 1, only a share is left. It hardly depends on the thickness (M. J. Berger and J. Doggett, J. Res. NBS 56 (1956) 89, table 3, walls of
  // 4 to 16 mean free paths: water 0.78 at 0.66 MeV, iron 0.89 and lead 0.98 at 1 MeV, for the energy flux). The shares here are for the air kerma, from a
  // Monte Carlo of spheres of 4 to 30 cm, 0.14 to 1.25 MeV (concrete 0.60 to 0.72, steel 0.70 to 0.77): [1 m away or more, at the surface of a box]. Water,
  // which no page offers, is taken as concrete. A further layer takes the place of the air as exp(-x). In layerT, F is B with more of the last material
  // behind, O with air behind.
  const OPEN = { water: [0.65, 0.8], concrete: [0.65, 0.8], iron: [0.75, 0.75], tungsten: [1, 1], lead: [1, 1] };
  // First-collision approximation to the spectrum of the scattered part of the inner build-up.
  // Integrate over forward cosines. Weight by Klein–Nishina, air kerma per photon and escape from
  // the inner material. Straight radial paths give integral_0^1 exp(-u*(mu'-mu)*d) du for escape
  // relative to a primary (u is the fraction of the radial thickness still to cross).
  // This preserves the tabulated total exiting kerma. It does not model angles of travel through
  // either layer, fluorescence or the spectrum of higher scatter orders. See validation/runs/2026-12-26/layers.
  const spectra = new Map();
  function twoShell(E, inner, y, outer, x, near) {
    // No primary weight remains representable at extreme inner optical depths.
    if (Math.exp(-y) === 0) return 0;
    const key = [E, inner, y, outer].join('/');
    let rows = spectra.get(key);
    if (!rows) {
      const mi = muBroad(inner, E), mo = muBroad(outer, E), n = 32;
      rows = [];
      for (let i = 0; i < n; i++) {
        const c = (i + 0.5) / n, r = 1 / (1 + E / 0.51099895 * (1 - c)), e = E * r;
        const z = (muBroad(inner, e) / mi - 1) * y;
        const escape = Math.abs(z) < 1e-8 ? 1 - z / 2 : -Math.expm1(-z) / z;
        const w = r * r * (r + 1 / r - 1 + c * c) * e * muAir(e) * escape;
        rows.push([e, muBroad(outer, e) / mo, w]);
      }
      if (spectra.size >= 128) spectra.clear();
      spectra.set(key, rows);
    }
    const fraction = OPEN[outer][near ? 1 : 0];
    const pass = (e, depth) => {
      // A grazing ray can span thousands of mean free paths. Evaluate exp(-x) K^x
      // as a single exponential there to avoid an indeterminate zero times infinity.
      const direct = Math.exp(-depth);
      if (depth < 500) return direct * (1 + fraction * (buildUp(outer, e, depth) - 1));
      const q = gpRow(outer, e), K = q[1] * Math.pow(40, q[2]) + q[4] * (Math.tanh(40 / q[3] - 2) - TH2) / (1 - TH2);
      const atten = Math.abs(K - 1) < 1e-6 ? depth * direct : (Math.exp(depth * (Math.log(K) - 1)) - direct) / (K - 1);
      return direct + fraction * (q[0] - 1) * atten;
    };
    let weighted = 0, weights = 0;
    for (const [e, scale, w] of rows) { weighted += w * pass(e, x * scale); weights += w; }
    return Math.exp(-y) * (pass(E, x) + (buildUp(inner, E, y) - 1) * weighted / weights);
  }
  function layerT(E, layers, near) {
    if (layers.length > 1) {
      // A partition of a homogeneous shell must give the same result.
      const merged = [];
      for (const [mat, depth] of layers) {
        if (!(depth > 0)) continue;
        const prev = merged[merged.length - 1];
        if (prev && prev[0] === mat) prev[1] += depth;
        else merged.push([mat, depth]);
      }
      layers = merged;
      if (layers.length === 2 && HEAVY[layers[0][0]] > HEAVY[layers[1][0]]) {
        return twoShell(E, layers[0][0], layers[0][1], layers[1][0], layers[1][1], near);
      }
    }
    let S = 0, F = 1, O = 1, last = null;
    for (const [m, x] of layers) {
      const full = q => buildUp(m, E, q), open = q => 1 + OPEN[m][near ? 1 : 0] * (full(q) - 1), t = Math.exp(-x), P = m === last ? O : F + (O - F) * t;
      if (last && HEAVY[m] < HEAVY[last]) { O = P * open(x); F *= full(x); } else { O = open(S + x) + (P - open(S)) * t; F = full(S + x) + (F - full(S)) * t; }
      S += x; last = m;
      if (Math.exp(-S) === 0) return 0;
    }
    return Math.exp(-S) * O;
  }
  // transmission of the spectrum through x cm of a material, weighted by each line's share of the air kerma. buildup: true = broad beam with the
  // published build-up factors and air outside the shield, false = narrow beam (every scattered photon lost)
  function transmit(ls, mat, x, buildup) {
    if (!(x > 0) || !mat) return 1; let a = 0, b = 0;
    for (const l of ls) { a += l.w * lineT(l.E, [{ mat: mat, cm: x }], buildup); b += l.w; }
    return b > 0 ? a / b : 1;
  }
  /* H*(10) per unit air kerma (Sv/Gy) against photon energy, as reproduced in the Chinese national standard GBZ/T 144-2002 (file dated 30 November 2005 at
   * nirp.chinacdc.cn/fgbz/bzgf/202403/W020240310333408526908.pdf), read on 8 December 2026 as page images (those pages have no text layer; the Chinese text was not read).
   * Rows 0.015 to 10 MeV: the column H*(10)/Ka (Sv/Gy) of Table B1, printed on pages 6 and 7 (caption: conversion coefficients from photon fluence and free-air kerma to
   * ambient dose equivalent H*(10) and directional dose equivalent H'(0.07, 0 deg); footnote: data from ICRP Publication 74), transcribed row by row. The rows at 0.662 and 1.25 MeV are
   * from Table B3, printed page 8 (caption: conversion coefficients from free-air kerma to H'(10, 0 deg) with angular dependence coefficients; footnote: ICRP 74); B1 has no row there.
   * At the eleven energies both tables give (0.015, 0.02, 0.03, 0.05, 0.1, 0.15, 0.3, 2, 3, 5 and 10 MeV) the values are identical. A second document, the Japan Radioisotope
   * Association reference sheet (2019), Table 1 (ICRP 74 coefficients as printed in JIS Z 4511:2018, jrias.or.jp/products/pdf/reference_exposure_gamma_std20190110.pdf), gives
   * 1.20 at 0.66 MeV and 1.16 at 1.25 MeV, the same. The original ICRP 74 and ICRU 57 tables were not read. The column headed ICRP74 in Table 3 of Al Kanti et al. (2018), used here
   * until 8 December 2026, is 0 to 2.6 % lower at the rows both give. Energies in MeV. The coefficient is interpolated linearly in ln E between rows. */
  const H10K = [[0.015, 0.26], [0.02, 0.61], [0.03, 1.10], [0.04, 1.47], [0.05, 1.67], [0.06, 1.74], [0.08, 1.72], [0.1, 1.65], [0.15, 1.49], [0.2, 1.40], [0.3, 1.31], [0.4, 1.26], [0.5, 1.23], [0.6, 1.21], [0.662, 1.20], [0.8, 1.19], [1, 1.17], [1.25, 1.16], [1.5, 1.15], [2, 1.14], [3, 1.13], [4, 1.12], [5, 1.11], [6, 1.11], [8, 1.11], [10, 1.10]];
  function h10k(E) {
    if (E <= H10K[0][0]) return H10K[0][1]; if (E >= H10K[H10K.length - 1][0]) return H10K[H10K.length - 1][1];
    let i = 1; while (E > H10K[i][0]) i++;
    const a = H10K[i - 1], b = H10K[i], f = Math.log(E / a[0]) / Math.log(b[0] / a[0]); return a[1] + f * (b[1] - a[1]);
  }
  // transmission of one photon line through all the shields in series, from the source outwards (buildup: see transmit; near: at the surface of the shield)
  function lineT(E, shields, buildup, near) {
    const on = (shields || []).filter(sh => sh.cm > 0 && sh.mat);
    if (buildup) return layerT(E, on.map(sh => [sh.mat, muBroad(sh.mat, E) * sh.cm]), near);
    let t = 1; for (const sh of on) t *= Math.exp(-muLin(sh.mat, E) * sh.cm); return t;
  }
  const CONV_FLAT = 1.2;  // the old single value: typical, not read. Still available as an option; the calculators use h10k per line unless given a number
  const CONV = undefined; // "no flat value": ratePoint, packageRates, transportAnswer and makeRate use h10k per photon line when conv is undefined or null
  const effConv = nuc => { const ls = lineSet(nuc); let a = 0, b = 0; for (const l of ls) { a += l.w * h10k(l.E); b += l.w; } return b > 0 ? a / b : CONV_FLAT; };   // air-kerma-weighted mean for a nuclide
  // dose rate in mSv/h at r metres from a point source of A MBq, shields in series
  function ratePoint(ls, A_MBq, r, shields, buildup, conv, near) {
    // sum over the photon lines of (air-kerma weight) x (transmission of that line through every shield) x (coefficient at that line's energy)
    let k = 0; for (const l of ls) k += l.w * lineT(l.E, shields, buildup, near) * (conv == null ? h10k(l.E) : conv); k *= KC;
    return k * A_MBq / (r * r) / 1000;
  }
  const decayInt = (T, t0, t1) => { const l = Math.LN2 / T; return (Math.exp(-l * t0) - Math.exp(-l * t1)) / l; };

  // ================================================================ transport (49 CFR, United States)
  // A1 and A2 (TBq) and specific activity (TBq/g): 49 CFR 173.435 (eCFR text of 1 Nov 2026). foot: 'a' = values include daughters with half-lives under 10 days.
  const AA = {
    'Am-241': [10, 0.001, 0.13], 'Au-198': [1, 0.6, 9000], 'Ba-133': [3, 3, 9.4], 'C-14': [40, 3, 0.16], 'Co-57': [10, 10, 310], 'Co-60': [0.4, 0.4, 42], 'Cs-131': [30, 30, 3800], 'Cs-137': [2, 0.6, 3.2, 'a'],
    'F-18': [1, 0.6, 3.5e6], 'Ga-67': [7, 3, 22000], 'I-125': [20, 3, 640], 'I-131': [3, 0.7, 4600], 'In-111': [3, 3, 15000], 'Ir-192': [1, 0.6, 340, 'c'], 'Lu-177': [30, 0.7, 4100], 'Mo-99': [1, 0.6, null, 'a i'],
    'P-32': [0.5, 0.5, 11000], 'Pd-103': [40, 40, 2800, 'a'], 'Pu-239': [10, 0.001, 0.0023], 'Ra-226': [0.2, 0.003, 0.037, 'a'], 'Se-75': [3, 3, 540], 'Sm-153': [9, 0.6, 16000], 'Sr-90': [0.3, 0.3, 5.1, 'a'],
    'Tc-99m': [10, 4, 190000], 'Tl-201': [10, 4, 7900], 'Y-90': [0.3, 0.3, 20000],
  };
  const aOf = (nuc, form) => { const r = AA[nuc]; return r ? (form === 'special' ? r[0] : r[1]) : NaN; };
  // transport index: 100 x the maximum dose rate (mSv/h) at 1 m, rounded up to the next tenth; not more than 0.05 counts as zero (172.403 note 2)
  function transportIndex(rate1m) { const v = 100 * rate1m; if (!(v > 0.05)) return 0; return Math.ceil(v * 10 - 1e-9) / 10; }
  // label category from 49 CFR 172.403(c): the higher of the category set by the TI and the one set by the surface dose rate (mSv/h)
  function labelCategory(TI, surf) {
    const byTI = TI <= 0 ? 1 : TI <= 1 ? 2 : 3, bySurf = surf <= 0.005 ? 1 : surf <= 0.5 ? 2 : surf <= 10 ? 3 : 4;
    const cat = Math.max(byTI, Math.min(3, bySurf));
    return { cat: cat, name: ['', 'WHITE-I', 'YELLOW-II', 'YELLOW-III'][cat], byTI: byTI, bySurf: Math.min(3, bySurf), exclusive: TI > 10 || surf > 2, forbidden: surf > 10, normalOk: TI <= 10 && surf <= 2 };
  }
  const mixA2 = list => { let s = 0; for (const [f, a2] of list) s += f / a2; return s > 0 ? 1 / s : NaN; };   // 173.433(d)(5): 1 / sum(f_i / A2_i)
  // a point source at the centre of a cube package of half-edge a (cm), inside a shield of the given thickness on every side
  function packageRates(nuc, A_TBq, a, shield, buildup, conv) {
    const ls = lineSet(nuc), A = A_TBq * 1e6;
    const sh = shield && shield.cm > 0 ? [shield] : [];
    return { surface: ratePoint(ls, A, a / 100, sh, buildup, conv, true), oneM: ratePoint(ls, A, (a + 100) / 100, sh, buildup, conv), bare: ratePoint(ls, A, a / 100, [], false, conv) };
  }
  function transportCase(seed) {   // a generated exercise
    const R = rng(seed), nucs = ['Co-60', 'Cs-137', 'Ir-192', 'Au-198'], nuc = nucs[Math.floor(R.u() * nucs.length)], form = R.u() < 0.5 ? 'special' : 'normal';
    const a = [10, 12.5, 15, 20][Math.floor(R.u() * 4)], mat = R.u() < 0.6 ? 'lead' : 'iron', cm = [0, 1, 2, 3, 5, 8][Math.floor(R.u() * 6)] * (mat === 'iron' ? 2 : 1);
    const Aref = aOf(nuc, form), act = Number((Aref * Math.pow(10, -0.6 + 1.4 * R.u())).toPrecision(2));
    return { nuc: nuc, form: form, a: a, mat: mat, cm: cm, act: act };
  }
  function transportAnswer(c, buildup, conv) {
    const r = packageRates(c.nuc, c.act, c.a, { mat: c.mat, cm: c.cm }, buildup, conv), ti = transportIndex(r.oneM), lab = labelCategory(ti, r.surface), A = aOf(c.nuc, c.form);
    return { rates: r, TI: ti, label: lab, ratio: c.act / A, typeA: c.act <= A, A: A };
  }

  // ================================================================ emergencies: a point source on a map
  // src: { nuc, A (GBq), x, y, shield: { on, mat, cm }, wall: { on, mat, cm, d, half }, buildup, conv }. Coordinates in metres.
  function makeRate(src) {
    const ls = lineSet(src.nuc), A = src.A * 1e3, sh = src.shield && src.shield.on && src.shield.cm > 0 ? [{ mat: src.shield.mat, cm: src.shield.cm }] : [];
    // each photon line carries its own weight (kerma share x coefficient at its energy x transmission of the shield); the wall, when the ray crosses it, is one more layer
    const wl = src.wall && src.wall.on && src.wall.cm > 0 ? src.wall : null, KA = KC * A / 1000;   // KA: mSv/h at 1 m per unit of weight
    const lines = ls.map(l => { const w = l.w * (src.conv == null ? h10k(l.E) : src.conv); return { E: l.E, w: w, b: w * lineT(l.E, sh, src.buildup), mu: wl ? (src.buildup ? muBroad : muLin)(wl.mat, l.E) : 0, sh: sh.map(q => [q.mat, muBroad(q.mat, l.E) * q.cm]) }; });
    let bare = 0; for (const l of lines) bare += l.b;
    function through(path) {
      let v = 0;
      for (const l of lines) v += src.buildup ? l.w * layerT(l.E, l.sh.concat([[wl.mat, l.mu * path]])) : l.b * Math.exp(-l.mu * path);
      return v;
    }
    // The map alone samples log transmission on a geometric path grid. Interpolate in
    // thickness, so exponential attenuation is exact. Point readouts and doses use through().
    const sample = [], step = Math.log(1.02);
    function mapThrough(path) {
      const i = Math.max(0, Math.floor(Math.log(path / wl.cm) / step));
      const path0 = wl.cm * Math.exp(i * step);
      if (sample[i] === undefined) sample[i] = through(path0);
      if (sample[i + 1] === undefined) sample[i + 1] = through(path0 * 1.02);
      const a = sample[i], b = sample[i + 1], w = (path / path0 - 1) / 0.02;
      return a > 0 && b > 0 ? Math.exp((1 - w) * Math.log(a) + w * Math.log(b)) : through(path);
    }
    function point(px, py, map) {
      const dx = px - src.x, dy = py - src.y, r2 = Math.max(0.0025, dx * dx + dy * dy), r = Math.sqrt(r2);
      let v = bare;
      if (wl && dx > wl.d && Math.abs(dy * wl.d / dx) <= wl.half) {
        const path = wl.cm * r / dx;
        v = map ? mapThrough(path) : through(path);
      }
      return KA * v / r2;
    }
    const rate = (x, y) => point(x, y, false);
    if (wl && src.buildup && sh.length && HEAVY[sh[0].mat] > HEAVY[wl.mat]) rate.gridPoint = (x, y) => point(x, y, true);
    return rate;
  }
  function rateGrid(rate, L, n) {
    if (rate.gridPoint) rate = rate.gridPoint;
    const v = new Float32Array(n * n), d = 2 * L / (n - 1);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) v[j * n + i] = Math.log10(Math.max(1e-9, rate(-L + i * d, -L + j * d)));
    return { nx: n, ny: n, x0: -L, y0: -L, dx: d, dy: d, v: v };
  }
  function distanceFor(rate0, level) { return rate0 > 0 && level > 0 ? Math.sqrt(rate0 / level) : NaN; }   // bare, unshielded, rate0 at 1 m
  // dose to a responder walking straight in from d0 to d at speed v (m/s), staying t minutes, and walking out again (mSv); rateAt(distance) in mSv/h
  function responderDose(rateAt, d0, d, v, tMin) {
    const n = 200, leg = Math.abs(d0 - d) / Math.max(0.05, v);   // s
    let s = 0; for (let i = 0; i < n; i++) { const dd = d0 + (d - d0) * (i + 0.5) / n; s += rateAt(Math.max(0.05, dd)) * leg / n / 3600; }
    return { transit: 2 * s, stay: rateAt(Math.max(0.05, d)) * tMin / 60, total: 2 * s + rateAt(Math.max(0.05, d)) * tMin / 60 };
  }
  // public decision: projected dose over 96 h at a place with dose rate r0 (mSv/h), by action. shelter factor and evacuation delay are teaching values.
  function publicAction(r0, T, o) {
    o = Object.assign({ shelter: 0.5, delayH: 2, horizonH: 96, guide: 10 }, o);
    const Ts = T / 3600, none = r0 * decayInt(Ts, 0, o.horizonH), shelter = none * o.shelter, evac = r0 * decayInt(Ts, 0, o.delayH);
    const pickA = none < o.guide ? 'none' : shelter < o.guide ? 'shelter' : 'evacuate';
    return { none: none, shelter: shelter, evac: evac, best: pickA, dose: pickA === 'none' ? none : pickA === 'shelter' ? shelter : evac, guide: o.guide, shelterEnough: shelter < o.guide, evacEnough: evac < o.guide };
  }
  // dose reconstruction from a timeline: segments { t0 (h after the source was exposed), min (duration), x, y }
  function reconstruct(segs, src, o) {
    o = Object.assign({ sigma: 2, n: 400, seed: 5 }, o);
    const T = halfSec(src.nuc) / 3600, rate = makeRate(src);
    const one = (s, dx, dy) => rate(s.x + dx, s.y + dy) * decayInt(T, s.t0, s.t0 + s.min / 60);
    const per = segs.map(s => one(s, 0, 0)), total = per.reduce((a, b) => a + b, 0), R = rng(o.seed), tot = [];
    for (let k = 0; k < o.n; k++) { let t = 0; for (const s of segs) t += one(s, R.g() * o.sigma, R.g() * o.sigma); tot.push(t); }
    return { per: per, total: total, p5: quant(tot, 0.05), p50: quant(tot, 0.5), p95: quant(tot, 0.95) };
  }
  // locate a source from readings [{ x, y, v, sd }]: R = B + k / (r^2 + e^2), nonlinear in (x0, y0), linear in (k, B)
  function locate(rd, o) {
    o = Object.assign({ eps: 0.3, bg: 0, fitBg: false, rel: 0.1, floor: 0.0005 }, o);
    const sd = rd.map(r => (r.sd > 0 ? r.sd : Math.max(o.floor, o.rel * Math.abs(r.v))));
    const g0 = (r, x0, y0) => 1 / ((r.x - x0) * (r.x - x0) + (r.y - y0) * (r.y - y0) + o.eps * o.eps);
    function inner(x0, y0) {
      let s11 = 0, s12 = 0, s22 = 0, t1 = 0, t2 = 0;
      rd.forEach((r, i) => { const w = 1 / (sd[i] * sd[i]), g = g0(r, x0, y0), y = r.v - (o.fitBg ? 0 : o.bg); s11 += w * g * g; s12 += w * g; s22 += w; t1 += w * g * y; t2 += w * y; });
      let k, B = o.fitBg ? 0 : o.bg;
      if (o.fitBg) { const det = s11 * s22 - s12 * s12; k = (t1 * s22 - s12 * t2) / det; B = (s11 * t2 - s12 * t1) / det; } else k = t1 / s11;
      let chi2 = 0; rd.forEach((r, i) => { const e = (r.v - (B + k * g0(r, x0, y0))) / sd[i]; chi2 += e * e; });
      return { k: k, B: B, chi2: chi2 };
    }
    let xs = rd.map(r => r.x), ys = rd.map(r => r.y), lo = [Math.min(...xs), Math.min(...ys)], hi = [Math.max(...xs), Math.max(...ys)], best = null;
    const pad = 0.3 * Math.max(hi[0] - lo[0], hi[1] - lo[1], 1);
    for (let i = 0; i <= 40; i++) for (let j = 0; j <= 40; j++) { const x = lo[0] - pad + (hi[0] - lo[0] + 2 * pad) * i / 40, y = lo[1] - pad + (hi[1] - lo[1] + 2 * pad) * j / 40, f = inner(x, y); if (!best || f.chi2 < best.chi2) best = { x: x, y: y, chi2: f.chi2 }; }
    // Nelder-Mead from the best grid point
    let step = (hi[0] - lo[0] + 2 * pad) / 40, S = [[best.x, best.y], [best.x + step, best.y], [best.x, best.y + step]].map(p => ({ p: p, f: inner(p[0], p[1]).chi2 }));
    for (let it = 0; it < 200; it++) {
      S.sort((a, b) => a.f - b.f); const c = [(S[0].p[0] + S[1].p[0]) / 2, (S[0].p[1] + S[1].p[1]) / 2], w = S[2];
      const rf = p => ({ p: p, f: inner(p[0], p[1]).chi2 }), r = rf([2 * c[0] - w.p[0], 2 * c[1] - w.p[1]]);
      if (r.f < S[0].f) { const e = rf([3 * c[0] - 2 * w.p[0], 3 * c[1] - 2 * w.p[1]]); S[2] = e.f < r.f ? e : r; }
      else if (r.f < S[1].f) S[2] = r;
      else { const k2 = rf([(c[0] + w.p[0]) / 2, (c[1] + w.p[1]) / 2]); if (k2.f < w.f) S[2] = k2; else { S[1] = rf([(S[0].p[0] + S[1].p[0]) / 2, (S[0].p[1] + S[1].p[1]) / 2]); S[2] = rf([(S[0].p[0] + S[2].p[0]) / 2, (S[0].p[1] + S[2].p[1]) / 2]); } }
      if (Math.abs(S[2].f - S[0].f) < 1e-12 * (1 + S[0].f) && Math.hypot(S[2].p[0] - S[0].p[0], S[2].p[1] - S[0].p[1]) < 1e-9) break;
    }
    S.sort((a, b) => a.f - b.f);
    const x0 = S[0].p[0], y0 = S[0].p[1], fin = inner(x0, y0), np = o.fitBg ? 4 : 3;
    // covariance from a numerical Jacobian of the model with respect to (x0, y0, k[, B])
    const par = [x0, y0, fin.k].concat(o.fitBg ? [fin.B] : []), model = (q, r) => (o.fitBg ? q[3] : o.bg) + q[2] / ((r.x - q[0]) * (r.x - q[0]) + (r.y - q[1]) * (r.y - q[1]) + o.eps * o.eps);
    const J = rd.map((r, i) => par.map((v, a) => { const d = Math.max(1e-6, Math.abs(v) * 1e-6), q1 = par.slice(), q2 = par.slice(); q1[a] += d; q2[a] -= d; return (model(q1, r) - model(q2, r)) / (2 * d) / sd[i]; }));
    const Nm = Array.from({ length: np }, (_, a) => Array.from({ length: np }, (_, b) => J.reduce((s, row) => s + row[a] * row[b], 0)));
    const inv = invert(Nm), err = inv ? inv.map((row, a) => Math.sqrt(Math.max(0, row[a]))) : par.map(() => NaN);
    const dof = Math.max(1, rd.length - np);
    return { x: x0, y: y0, k: fin.k, B: fin.B, sx: err[0], sy: err[1], sk: err[2], sB: err[3], chi2: fin.chi2, dof: dof, red: fin.chi2 / dof, fit: rd.map(r => model(par, r)), sd: sd };
  }
  function invert(M) {
    const n = M.length, A = M.map((r, i) => r.concat(Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))));
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      if (Math.abs(A[p][c]) < 1e-300) return null; [A[c], A[p]] = [A[p], A[c]];
      const d = A[c][c]; for (let j = 0; j < 2 * n; j++) A[c][j] /= d;
      for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c]; if (f) for (let j = 0; j < 2 * n; j++) A[r][j] -= f * A[c][j]; }
    }
    return A.map(r => r.slice(n));
  }
  // synthetic survey for the exercise and the sample file: a source at (x0, y0) with strength k (mSv/h at 1 m), a path of readings with relative noise
  function surveyData(x0, y0, k, bg, rel, seed) {
    const R = rng(seed), out = [];
    const path = [[-60, -60], [-40, -60], [-20, -60], [0, -60], [20, -60], [40, -60], [60, -60], [60, -40], [60, -20], [60, 0], [60, 20], [60, 40], [40, 40], [20, 40], [0, 40], [-20, 40], [-40, 40], [-60, 40], [-60, 20], [-60, 0], [-60, -20], [-30, -10], [10, 10], [0, 0]];
    for (const [x, y] of path) { const m = bg + k / ((x - x0) * (x - x0) + (y - y0) * (y - y0) + 0.09); out.push({ x: x, y: y, v: m * (1 + rel * R.g()) }); }
    return out;
  }

  const API = BL.hpdose = {
    expmNN: expmNN, rng: rng, quant: quant, NUC: NUC, TU: TU, toSec: toSec, halfSec: halfSec, chainState: chainState, chainSeries: chainSeries, batemanClosed: batemanClosed, tmaxDaughter: tmaxDaughter, eqKind: eqKind, ratioDP: ratioDP, ratioLimit: ratioLimit, timeToFraction: timeToFraction, generator: generator,
    KINDS: KINDS, EDEC: EDEC, ROUTES: ROUTES, bio: bio, doseCoeff: doseCoeff, lamDay: lamDay, estimateIntake: estimateIntake, fitIntake: fitIntake, fracAt: fracAt, compMatrix: compMatrix,
    LINES: LINES, lineSet: lineSet, gammaK: gammaK, buildUp: buildUp, muBroad: muBroad, lineT: lineT, transmit: transmit, ratePoint: ratePoint, CONV: CONV, CONV_FLAT: CONV_FLAT, h10k: h10k, H10K: H10K, effConv: effConv, decayInt: decayInt, DOSE_NUC: DOSE_NUC,
    AA: AA, aOf: aOf, transportIndex: transportIndex, labelCategory: labelCategory, mixA2: mixA2, packageRates: packageRates, transportCase: transportCase, transportAnswer: transportAnswer,
    makeRate: makeRate, rateGrid: rateGrid, distanceFor: distanceFor, responderDose: responderDose, publicAction: publicAction, reconstruct: reconstruct, locate: locate, surveyData: surveyData, invert: invert,
  };

  // ================================================================ the page: shared pieces
  const U = () => BL.ui;
  const REVEAL = ids => { if (BL.calmL2 && BL.calmL2.reveal) setTimeout(() => BL.calmL2.reveal(ids, { scroll: false }), 0); };   // opens the group round a control the trainee has just called for; the page never moves
  const clone = o => JSON.parse(JSON.stringify(o));
  // ---------- missions and predictions ----------
  // Every call is guarded: the mission framework and BL.ui.predict may be missing (the Node harness, an older build).
  const W3 = {
    reg: false, pred: {},
    add(list) { if (this.reg || !BL.addMission) return; this.reg = true; for (const m of list) { try { BL.addMission(m); } catch (e) { /* one bad mission must not stop the page */ } } },
    done(id, o) { try { if (BL.missions && BL.missions.complete) BL.missions.complete(id, o || {}); } catch (e) { /* ignore */ } },
    prog(id, f, note) { try { if (BL.missions && BL.missions.progress) BL.missions.progress(id, f, note); } catch (e) { /* ignore */ } },
    step(id, i) { try { if (BL.missions && BL.missions.step) BL.missions.step(id, i); } catch (e) { /* ignore */ } },
    // a prediction card: the trainee types a number, presses the button and sees the live value; after(v, actual) records it.
    // on, for a page that keeps its answer back until then: show() when the answer is asked for without a prediction, again() when
    // the question is asked anew
    predict(o, actual, after, on) {
      if (!BL.ui || !BL.ui.predict) return null;
      let p = null;
      try { p = BL.ui.predict(o); } catch (e) { return null; }
      if (!p || !p.el) return null;
      const btn = BL.ui.button({ id: o.id + '-check', label: 'Check my prediction', kind: 'primary', size: 'small', onClick: () => {
        const a = actual();
        if (!isFinite(a)) return;
        let r = null;
        try { r = p.reveal(a); } catch (e) { /* the card still shows the number */ }
        if (!r || r.predicted === null || r.predicted === undefined) { BL.toast('Type your prediction first.'); return; }   // reveal takes a typed number as the prediction
        if (after) after(r.predicted, a);
      } });
      if (!on) return h('div', { class: 'stack', id: o.id + '-card' }, p.el, btn);
      const skip = BL.ui.button({ id: o.id + '-skip', label: 'Show it without a prediction', kind: 'quiet', size: 'small', onClick: () => { on.show(); if (skip.hidden && document.activeElement === skip) { try { btn.focus({ preventScroll: true }); } catch (e) { /* the focus is a nicety */ } } } });
      const box = h('div', { class: 'stack', id: o.id + '-card' }, p.el, h('div', { class: 'row' }, btn, skip));
      box.addEventListener('click', () => { if (p.el.getAttribute('data-state') === 'open') on.again(); });
      box.skip = skip;
      return box;
    },
    miss(v, a) { return Math.abs(v - a) / Math.max(Math.abs(a), 1e-9); },   // relative miss of a prediction: 0 is exact
  };
  const MISSIONS = [
    { id: 'hpdose-generator-peak', section: 'hpdose', title: 'Predict the Tc-99m peak', level: 1, preset: 'motc', roles: ['hp'],
      goal: 'On the decay page with Mo-99 and Tc-99m, predict how many hours after an elution the daughter activity peaks, then check it.',
      steps: ['Open the Mo-99 and Tc-99m set-up', 'Type the time of the peak', 'Check it against the tile'],
      hint: 'The peak is where the daughter activity equals the parent activity: ln(lambda_d / lambda_p) / (lambda_d - lambda_p).',
      learn: 'In transient equilibrium the daughter grows in, passes the parent activity at its maximum, then decays with the parent. The time of the maximum depends on both half-lives, not on the parent alone.',
      stars: ['Prediction checked', 'Within 25 %', 'Within 10 %'] },
    { id: 'hpdose-secular', section: 'hpdose', title: 'Turn transient into secular', level: 2, preset: 'motc', roles: ['hp'],
      goal: 'On the decay page, change the half-lives so the equilibrium between member 1 and member 2 is secular (the parent at least 100 times longer-lived).',
      steps: ['Note the half-life ratio', 'Lengthen the parent or shorten the daughter', 'Watch the equilibrium tile say Secular'],
      hint: 'The ratio of the parent half-life to the daughter half-life must be 100 or more.',
      learn: 'Secular equilibrium needs a parent so long-lived that its activity barely changes while the daughter grows in; the daughter then settles at the parent activity. Strontium-90 and yttrium-90 are the textbook pair.',
      stars: ['Equilibrium is secular', 'Ratio of at least 1000', 'Ratio of at least 1000 with the parent kept at 1 day or longer'] },
    { id: 'hpdose-package', section: 'hpdose', title: 'Label the package', level: 2, preset: 'tex', roles: ['hp'],
      goal: 'On the transport page, work out the transport index and the label category for the exercise package and check your answers.',
      steps: ['Load a case', 'Work out the transport index and label', 'Check your answers'],
      hint: 'The label is the higher of the category from the transport index and the category from the surface dose rate.',
      learn: 'The transport index is the dose rate at 1 m in mSv/h times 100, rounded up to a tenth; the label takes the higher of two categories, one from that index and one from the surface rate.',
      stars: ['Index and label right', 'All four answers right', 'All four right at the first check'] },
    { id: 'hpdose-responder', section: 'hpdose', title: 'Keep a responder under 1 mSv', level: 2, preset: 'eloss', roles: ['hp'],
      goal: 'On the emergencies page, with the lost source in the open, set the working distance and stay so that a responder doing a stay of at least 45 minutes gets under 1 mSv in total.',
      steps: ['Predict the dose rate at 20 m', 'Move the working distance out', 'Keep a stay of 45 minutes or more'],
      hint: 'Open the Responder group. The dose rate falls as 1 over the distance squared.',
      learn: 'Time, distance and shielding: doubling the distance cuts the dose rate to a quarter, so distance is usually the cheapest control, and the walking dose in and out is small beside the dose at the working distance.',
      stars: ['Under 1 mSv with a stay of 45 minutes or more', 'Working at 15 m or less', 'A stay of an hour or more at 20 m or less'] },
  ];
  W3.add(MISSIONS);

  const ST = API.state = {};            // the settings of each workbench
  let live = null;                      // what the open page owns: charts, stages, timers
  const css = `
.hpdose-mem { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--sp-2); align-items: end; padding: var(--sp-2) 0; border-top: 1px solid var(--line); }
.hpdose-mem:first-child { border-top: 0; padding-top: 0; }
.hpdose-mem .hpdose-name { grid-column: 1 / -1; font: var(--w-head) var(--t-s)/var(--lh-head) var(--font-d); color: var(--ink); }
.hpdose-mem[hidden] { display: none; }
/* the page tabs sit a step nearer the purpose line, so the stage under them still fills half of a 1440 by 900 window */
#hpdose-body .wb-topics { margin-top: 0; }
#hpdose-body .ui-sort { min-height: 24px; }
.hpdose-case { align-items: flex-end; }
/* one picture at a time: the switch in the toolbar names it, so its title band gives its height to the picture */
#hpdose-body .has-panes[data-layout="single"] .wb-pane-title { display: none; }
/* a unit or a nuclide keeps its case in the capitals of the strip */
#hpdose-body .wb-tiles .ui-tile-label .sym { text-transform: none; letter-spacing: 0; }
.hpdose-note { font-size: var(--t-s); color: var(--ink-2); max-width: 72ch; }
.hpdose-two { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr)); gap: var(--sp-3); align-items: end; }
.wb-rail .hpdose-two { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--sp-2); }
html[data-text="125"] .wb-rail .hpdose-two, html[data-text="150"] .wb-rail .hpdose-two, html[data-text="125"] .hpdose-mem, html[data-text="150"] .hpdose-mem { grid-template-columns: minmax(0, 1fr); }
.hpdose-ta { width: 100%; font: var(--w-num) var(--t-s)/var(--lh) var(--font-m); resize: vertical; }
.hpdose-ok { color: var(--good); } .hpdose-bad { color: var(--bad); }
.hpdose-q { display: grid; gap: var(--sp-3); }
.hpdose-q .ui-field { max-width: 360px; }
`;
  BL.addStyle('hpdose', css);
  const N = (id, label, value, o) => U().number(Object.assign({ id: id, label: label, value: value }, o || {}));
  const SL = (id, label, value, o) => U().slider(Object.assign({ id: id, label: label, value: value }, o || {}));
  const SEG = (id, label, items, value, onChange, o) => U().seg(Object.assign({ id: id, label: label, items: items, value: value, onChange: onChange }, o || {}));
  const SELECT = (id, label, items, value, onChange, o) => U().select(Object.assign({ id: id, label: label, items: items, value: value, onChange: onChange }, o || {}));
  const TOG = (id, label, value, onChange, o) => U().toggle(Object.assign({ id: id, label: label, value: value, onChange: onChange }, o || {}));
  const BTN = (id, label, onClick, o) => U().button(Object.assign({ id: id, label: label, onClick: onClick }, o || {}));
  // a stepper's inner box takes the id of the field round it, so the box gets one of its own
  const STEP = o => { const el = U().stepper(o), box = Array.from(el.querySelectorAll('.ui-field')).find(e => e.id === el.id); if (box) box.id = o.id + '-box'; return el; };
  // units and nuclides keep their case where the kit sets capitals (column heads, the labels of the strip): µSv/h in capitals reads as mSv/h
  const SYMS = /(\([^()]*\)|\b[A-Z][a-z]?-\d+m?\b|\b[\d.]+ (?:[mµn]?Sv(?:\/h)?|cm|m)\b)/;
  const symNode = t => h('span', null, String(t).split(SYMS).filter(Boolean).map(p => (SYMS.test(p) ? h('span', { class: 'sym', text: p }) : p)));
  const TILE = (id, label, o) => U().tile(Object.assign({ id: id, label: SYMS.test(label) ? symNode(label) : label }, o || {}));
  const TABLE = o => U().table(Object.assign({}, o, { columns: o.columns.map(c => (c.label && SYMS.test(c.label) ? Object.assign({ labelHtml: symNode(c.label).innerHTML }, c) : c)) }));
  const g3 = v => (isFinite(v) ? fmt.sig(v, 3) : '–');
  const UNIT_ITEMS = [['s', 's'], ['min', 'min'], ['h', 'h'], ['d', 'd'], ['y', 'y']];
  const addChart = (box, o) => { const c = new BL.Chart(box, o); live.charts.push(c); return c; };
  const addStage = (cv, o) => { const s = BL.ui.stage(cv, o); live.stages.push(s); return s; };
  // ---- the settings of a page. A set-up is put in place when it is picked or first opened (wb.setup); on Back, and when the
  // page is built again in the same visit, the trainee's own values stand. KEPT holds them for this session, by page and set-up.
  const KEPT = {};
  function settings(wb, tab, fresh) {
    const key = tab + '|' + live.arg;
    let st = null;
    wb.setup(live.arg || tab, () => { st = fresh(); });
    if (!st) st = KEPT[key] || fresh();
    return (KEPT[key] = ST[tab] = st);
  }
  // a set-up that is about one group of controls opens with that group open and the first one closed
  const ABOUT = { ibio: 'A bioassay result', motcgen: 'Generator', ereact: 'Responder', epublic: 'Public' };
  const GROUP = (title, kids, first) => { const a = ABOUT[live.arg]; return U().group(title, kids, first && !a ? undefined : { collapsible: true, open: a === title }); };
  // the panels of a page; on a set-up that is about one of them, that one comes first
  const FIRST = { tex: 'hpdose-t-p-ex', tmix: 'hpdose-t-p-mix', epublic: 'hpdose-e-p-pub', etl: 'hpdose-e-p-tl', eloc: 'hpdose-e-p-fit' };
  const PANELS = (wb, list) => { const f = list.find(p => p.id === FIRST[live.arg]); wb.panels.append(...(f ? [f].concat(list.filter(p => p !== f)) : list)); };
  // the frame every page of the section has: the section's name in the head, the page's name on the stage, all the set-ups in
  // the switcher under the name of their page
  const FRAME = (id, tab, o) => {
    const wb = U().workbench(Object.assign({ id: id, section: 'hpdose', eyebrow: 'Radiation protection', title: 'Dose assessment and emergencies', stageTitle: TAB_NAME[tab], presets: { view: 'hpdose', current: live.arg, items: PRESET_LIST.map(p => ({ id: p.id, title: p.title, group: TAB_NAME[p.tab] })) } }, o));
    BL.calmL2.setup(wb, { fold: { key: id + '|' + live.arg }, announce: true });
    live.wb = wb;
    return wb;
  };
  // the pictures of a page: one alone, or panes side by side. Rebuilt only when the list changes; the traced curve is handed on again
  function pictures(wb, trace) {
    let now = '', last = [];
    // two pictures side by side need more width at a larger text size: at 125 and 150 % one stands alone on most screens
    const min = () => Math.round(BL.ui.px(400));
    const P0 = { panes: null, set(list) {
      const key = list.map(p => p.id).join(' ') + '|' + min(); if (key === now) return this.panes;
      now = key; last = list; wb.trace(null); wb.panes(null); BL.clear(wb.stage); this.panes = null;
      if (list.length > 1) this.panes = wb.panes(list.map(p => Object.assign({ min: min() }, p)), { layouts: ['single', 'two'] }); else wb.stage.appendChild(list[0].el);
      wb.trace(trace);
      // with one picture at a time, the trace first turns to the picture that holds its curve
      const b = BL.$(wb.root.id + '-trace'), P = this.panes, k = list.findIndex(p => trace && p.el.contains(trace.chart.canvas));
      if (b && P && k >= 0) b.addEventListener('click', ev => {
        if (b.getAttribute('aria-pressed') === 'true' || trace.chart.canvas.getClientRects().length) return;
        ev.stopImmediatePropagation(); P.show(k); setTimeout(() => { if (b.isConnected) b.click(); }, 120);
      }, true);
      return this.panes;
    } };
    live.offs.push(BL.onTheme(() => { if (last.length) P0.set(last); }));      // the text size is one of the things it tells of
    return P0;
  }
  const callout = (kind, text, title) => U().callout(kind, h('p', { text: text }), title ? { title: title } : undefined);
  const fixedEnergy = ls => { let a = 0, b = 0; for (const l of ls) { a += l.E * l.y; b += l.y; } return b ? a / b : 0; };

  // ================================================================ 1. decay and ingrowth
  const TOLD = new Set();      // the pairs of half-lives whose peak has been on show in this visit
  const DEC0 = { mode: 'chain', n: 2, names: ['Parent', 'Daughter', 'Member 3', 'Member 4', 'Member 5'], hl: [[10, 'd'], [1, 'd'], [1, 'd'], [1, 'd'], [1, 'd']], br: [1, 1, 1, 1], a0: [1, 0, 0, 0, 0], stable: false, span: [10, 'd'], ys: 'lin', xs: 'lin', q: 'act', show: [0, 1, 2, 3], gen: { init: 'equilibrium', eta: 85, every: 24, count: 4, first: 0 } };
  const PD = {
    motc: { title: 'Mo-99 and Tc-99m: transient equilibrium', st: { n: 3, names: ['Mo-99', 'Tc-99m', 'Tc-99'], hl: [[2.7479, 'd'], [6.0067, 'h'], [211.5e3, 'y']], br: [0.876, 1], a0: [1, 0, 0], span: [6, 'd'], show: [0, 1] } },
    motcgen: { title: 'A Tc-99m generator and its elutions', st: { mode: 'gen', n: 2, names: ['Mo-99', 'Tc-99m', '', '', ''], hl: [[2.7479, 'd'], [6.0067, 'h'], [1, 'd'], [1, 'd'], [1, 'd']], br: [0.876], a0: [20, 0, 0, 0, 0], span: [5, 'd'], gen: { init: 'equilibrium', eta: 85, every: 24, count: 5, first: 0 } } },
    srsec: { title: 'Sr-90 and Y-90: secular equilibrium', st: { n: 3, names: ['Sr-90', 'Y-90', 'Zr-90 (stable)'], hl: [[28.80, 'y'], [2.6684, 'd'], [1, 'd']], br: [1, 1], a0: [1, 0, 0], stable: true, span: [20, 'd'], show: [0, 1, 2] } },
    rarn: { title: 'Ra-226 and Rn-222: radon ingrowth', st: { n: 2, names: ['Ra-226', 'Rn-222'], hl: [[1600, 'y'], [3.8232, 'd']], br: [1], a0: [1, 0], span: [30, 'd'], show: [0, 1] } },
    equal: { title: 'Equal half-lives (illustrative)', st: { n: 2, names: ['Parent', 'Daughter'], hl: [[10, 'd'], [10, 'd']], br: [1], a0: [1, 0], span: [60, 'd'], show: [0, 1] } },
    five: { title: 'Five members with two close half-lives (illustrative)', st: { n: 5, names: ['A', 'B', 'C', 'D', 'E'], hl: [[12, 'd'], [9, 'd'], [9.0001, 'd'], [30, 'd'], [2, 'd']], br: [1, 1, 1, 1], a0: [10, 0, 0, 0, 0], span: [120, 'd'], ys: 'log', show: [0, 1, 2, 3] } },
  };
  function decayModel(st) {
    const n = st.n, halfs = st.hl.slice(0, n).map(x => toSec(x[0], x[1]));
    if (st.stable) halfs[n - 1] = 0;
    return { n: n, halfs: halfs, br: st.br.slice(0, n - 1), a0: st.a0.slice(0, n).map(x => x * 1e9), span: toSec(st.span[0], st.span[1]) };
  }
  function decayGrid(span, log, n) { const t = []; for (let k = 0; k <= n; k++) t.push(log ? (k === 0 ? span * 1e-5 : span * Math.pow(10, -5 + 5 * k / n)) : span * k / n); return t; }
  function mountDecay(body, pre) {
    const wb = FRAME('hpdose-decay', 'decay', { purpose: 'Follow a chain of up to five radionuclides through time, see secular and transient equilibrium, and work a generator through its elutions.',
      limits: 'Every member decays by a first-order process into the next with the branching fraction you give; nothing else enters or leaves except the elutions. Half-lives are the recommended values read from the LNHB tables (Mo-99, Tc-99m, Sr-90, Y-90, Ra-226, Rn-222) and Julian years are used; the equal-half-life and five-member chains are illustrative.',
      about: [h('p', { html: 'The solution is the matrix exponential of the decay matrix, summed as a series of terms that are all positive. The textbook Bateman formula divides by differences of decay constants, so it loses its digits (and then fails) when two half-lives are equal or nearly equal; this page does not use it for the plots, only for the comparison in the method check panel.' }),
        h('p', { html: 'Branching: the Mo-99 to Tc-99m branch (87.6 %) and the half-lives of Mo-99 (2.7479 d), Tc-99m (6.0067 h) and Tc-99 (211.5 thousand years) are from the LNHB/CEA table for Mo-99 (read 1 December 2026). That table also gives the transient equilibrium ratio A(Tc-99m) / A(Mo-99) = 0.963 (21); this page computes 0.964 from the same numbers.' })] });
    body.appendChild(wb.root);
    const st = settings(wb, 'decay', () => {
      const s = Object.assign(clone(DEC0), pre ? clone(pre.st) : {});
      s.gen = Object.assign({}, DEC0.gen, s.gen);
      for (const k of ['hl', 'a0', 'br', 'names']) for (let i = 0; i < DEC0[k].length; i++) if (s[k][i] === undefined) s[k][i] = clone(DEC0[k][i]);
      return s;
    });
    // the time of the peak is kept back until it is predicted or asked for (st.told), once for each pair of half-lives in a visit.
    // st.guess: a checked prediction of the peak, in hours, and the chain it was made for; it stands on the chart as a diamond
    const pair = () => { const m = decayModel(st); return m.halfs[0] + '|' + m.halfs[1]; }, held = () => !!pcDec && !st.told && !TOLD.has(pair());
    const chainKey = () => JSON.stringify([st.n, st.stable, st.hl, st.br, st.a0]);
    const rows = [], names = [];
    const upd = () => update();
    // controls
    const tmaxNow = () => { const m = decayModel(st); return tmaxDaughter(m.halfs[0], m.halfs[1]) / 3600; };
    const pcDec = W3.predict({ id: 'hpdose-pred-tmax', prompt: 'After an elution, how many hours until the daughter activity reaches its maximum? (Use the half-lives in the first two members.)', unit: 'h', relative: true, tolerance: 0.1, format: v => g3(v) },
      tmaxNow, (v, a) => { st.told = true; st.guess = { h: v, of: chainKey() }; update(); const m = W3.miss(v, a); W3.step('hpdose-generator-peak', 1); W3.done('hpdose-generator-peak', { stars: 1 + (m <= 0.25 ? 1 : 0) + (m <= 0.1 ? 1 : 0), value: a, unit: 'h' }); },
      { show: () => { st.told = true; update(); }, again: () => { if (st.guess) { st.guess = null; update(); } } });
    const modeSeg = SEG('hpdose-d-mode', 'Mode', [['chain', 'Decay chain'], ['gen', 'Generator']], st.mode, v => { st.mode = v; if (v === 'gen' && st.n !== 2) { st.n = 2; nStep.set(2); } syncVis(); if (v === 'gen') REVEAL('hpdose-d-eta'); upd(); }, { block: true });
    const nStep = STEP({ id: 'hpdose-d-n', label: 'Members in the chain', min: 1, max: 5, step: 1, value: st.n, onChange: v => { st.n = v; syncVis(); upd(); } });
    wb.rail.appendChild(GROUP('Decay chain', [modeSeg, nStep, TOG('hpdose-d-stable', 'Last member is stable', st.stable, v => { st.stable = v; upd(); })], true));
    const memBody = [];
    for (let i = 0; i < 5; i++) {
      const hl = N('hpdose-d-hl' + i, 'Half-life', st.hl[i][0], { min: 1e-9, max: 1e15, step: 0.1, decimals: undefined, onChange: v => { st.hl[i][0] = v; upd(); } });
      const un = SELECT('hpdose-d-hu' + i, 'Unit', UNIT_ITEMS, st.hl[i][1], v => { st.hl[i][1] = v; upd(); });
      const a0 = N('hpdose-d-a' + i, 'Initial activity (GBq)', st.a0[i], { min: 0, max: 1e9, step: 0.1, onChange: v => { st.a0[i] = v; upd(); } });
      const nm = h('div', { class: 'hpdose-name', id: 'hpdose-d-name' + i, text: 'Member ' + (i + 1) });
      const brn = i < 4 ? N('hpdose-d-b' + i, 'Branching to the next', st.br[i], { min: 0, max: 1, step: 0.001, onChange: v => { st.br[i] = v; upd(); } }) : null;
      const row = h('div', { class: 'hpdose-mem', id: 'hpdose-d-row' + i }, nm, hl, un, a0, brn);
      rows.push(row); names.push(nm); memBody.push(row);
    }
    wb.rail.appendChild(GROUP('Members', memBody));
    const spanN = N('hpdose-d-span', 'Time span', st.span[0], { min: 1e-6, max: 1e12, step: 1, onChange: v => { st.span[0] = v; upd(); } });
    const spanU = SELECT('hpdose-d-spanu', 'Span unit', UNIT_ITEMS, st.span[1], v => { st.span[1] = v; upd(); });
    const gBody = [SEG('hpdose-d-ginit', 'Generator starts', [['parent', 'Just eluted'], ['equilibrium', 'In equilibrium']], st.gen.init, v => { st.gen.init = v; upd(); }, { block: true }),
      N('hpdose-d-eta', 'Elution efficiency (%)', st.gen.eta, { min: 0, max: 100, step: 1, onChange: v => { st.gen.eta = v; upd(); } }),
      N('hpdose-d-first', 'First elution at (h)', st.gen.first, { min: 0, max: 1e4, step: 1, onChange: v => { st.gen.first = v; upd(); } }),
      N('hpdose-d-every', 'Time between elutions (h)', st.gen.every, { min: 0.1, max: 1e4, step: 1, onChange: v => { st.gen.every = v; upd(); } }),
      STEP({ id: 'hpdose-d-count', label: 'Number of elutions', min: 1, max: 20, step: 1, value: st.gen.count, onChange: v => { st.gen.count = v; upd(); } })];
    const genGroup = GROUP('Generator', gBody);
    const showSeg = SEG('hpdose-d-show', 'Members plotted (at most four)', [0, 1, 2, 3, 4].map(i => [i, String(i + 1)]), st.show, v => { st.show = v.length > 4 ? v.slice(v.length - 4) : v; showSeg.set(st.show); upd(); }, { multi: true, min: 1 });
    const axisGroup = GROUP('Axes', [h('div', { class: 'hpdose-two' }, spanN, spanU),
      SEG('hpdose-d-q', 'Quantity', [['act', 'Activity'], ['num', 'Atoms']], st.q, v => { st.q = v; upd(); }), SEG('hpdose-d-ys', 'Vertical scale', [['lin', 'Linear'], ['log', 'Log']], st.ys, v => { st.ys = v; upd(); }),
      SEG('hpdose-d-xs', 'Time scale', [['lin', 'Linear'], ['log', 'Log']], st.xs, v => { st.xs = v; upd(); }), showSeg]);
    wb.rail.appendChild(genGroup); wb.rail.appendChild(axisGroup);
    if (pcDec) wb.predictSlot(pcDec);
    // the stage: the chain against time and, for a chain, the ratio of the first pair beside it. The trace reads the chain; its
    // line on the ratio stands at the same time
    const box = h('div', { id: 'hpdose-d-chartbox' }), ratioBox = h('div', { id: 'hpdose-d-ratiobox' });
    const chart = addChart(box, { fill: true, screen: true }), ratioChart = addChart(ratioBox, { fill: true, screen: true });
    const pics = pictures(wb, { chart: chart, datum: r => {
      const g = ratioChart.geo, s0 = ratioChart.spec && ratioChart.spec.series && ratioChart.spec.series[0];
      if (!g || !g.ok || !s0 || !ratioBox.isConnected) return null;
      const x = ratioChart.xToPx(r.x), v = BL.chartTicks && BL.chartTicks.valueAt ? BL.chartTicks.valueAt(s0.pts, r.x) : NaN;
      return { canvas: ratioChart.canvas, line: [x, g.T, x, g.bottom], tag: isFinite(v) ? 'Ratio ' + g3(v) : '' };
    } });
    // tiles
    const tTmax = TILE('hpdose-d-tile-tmax', 'Daughter activity peaks at', { help: 'For a parent that is longer-lived than its daughter and a daughter that starts at zero, the daughter activity reaches the parent activity exactly at this time, and is at its maximum there.' });
    const tKind = TILE('hpdose-d-tile-kind', 'Equilibrium'), tRat = TILE('hpdose-d-tile-ratio', 'Daughter to parent activity, end of span', { unit: '' }), tLim = TILE('hpdose-d-tile-lim', 'Equilibrium ratio', { help: 'The limit of the daughter to parent activity ratio: lambda_d / (lambda_d - lambda_p) times the branching fraction, for a longer-lived parent.' });
    const tE1 = TILE('hpdose-d-tile-e1', 'First elution yield', { unit: 'GBq' }), tE2 = TILE('hpdose-d-tile-e2', 'Second elution yield', { unit: 'GBq' });
    wb.strip.set([tTmax, tKind, tRat, tLim, tE1, tE2], { lead: tTmax });
    const tblBox = h('div', { id: 'hpdose-d-tablebox' }), chkBox = h('div', { id: 'hpdose-d-check', class: 'stack' }), genBox = h('div', { id: 'hpdose-d-elutions', class: 'stack' }), noteBox = h('div', { id: 'hpdose-d-notes', class: 'stack' });
    const pTable = U().panel('Values at chosen times', tblBox, { id: 'hpdose-d-p-table' }), pGen = U().panel('Generator elutions', genBox, { id: 'hpdose-d-p-gen' }), pCheck = U().panel('Method check: closed form against the matrix exponential', chkBox, { id: 'hpdose-d-p-check', span: 'all' });
    wb.panels.append(pTable, pGen, U().panel('What the chain is doing', noteBox, { id: 'hpdose-d-p-notes' }), pCheck);
    function syncVis() {
      rows.forEach((r, i) => { r.hidden = i >= st.n; });
      for (let i = 0; i < 5; i++) names[i].textContent = 'Member ' + (i + 1) + (st.names[i] ? ': ' + st.names[i] : '');
      genGroup.hidden = st.mode !== 'gen'; pGen.hidden = st.mode !== 'gen'; pCheck.hidden = st.mode === 'gen'; pTable.hidden = st.mode === 'gen';
      tRat.hidden = tLim.hidden = st.mode === 'gen'; tE1.hidden = tE2.hidden = st.mode !== 'gen';
      const main = { id: 'chain', title: 'Chain', el: box };
      pics.set(st.mode === 'gen' ? [main] : [main, { id: 'ratio', title: 'Ratio', el: ratioBox }]);
    }
    // the lead tile: the time of the peak in the unit asked for, with the hours under it
    function peak(t, unit, sub) {
      const hold = isFinite(t) && held();
      if (isFinite(t) && !hold) TOLD.add(pair());
      if (pcDec) pcDec.skip.hidden = !hold;
      tTmax.update(hold ? { value: NaN, unit: '', sub: 'predict it below' } : { value: t / TU[unit], unit: unit, sub: (isFinite(t) && unit !== 'h' ? g3(t / 3600) + ' h, ' : '') + sub });
    }
    function update() {
      const m = decayModel(st), tl = st.xs === 'log', series = [], T = U();
      if (st.guess && st.guess.of !== chainKey()) st.guess = null;       // a guess about another chain says nothing about this one
      let tUnit = st.span[1];
      const names2 = st.names.map((x, i) => x || 'Member ' + (i + 1));
      if (st.mode === 'gen') {
        const Tp = m.halfs[0], Td = m.halfs[1], el = []; for (let k = 0; k < st.gen.count; k++) el.push((st.gen.first + k * st.gen.every) * 3600);
        const g = generator({ Tp: Tp, Td: Td, branch: st.br[0], a0: st.a0[0] * 1e9, eta: st.gen.eta / 100, elutions: el, tEnd: m.span, init: st.gen.init });
        const sx = TU[tUnit];
        series.push({ name: names2[1] + ' activity', pts: g.pts.map(p => [p[0] / sx, p[2] / 1e9]) }, { name: names2[0] + ' activity', pts: g.pts.map(p => [p[0] / sx, p[1] / 1e9]), dash: [5, 4] });
        chart.set({ x: { label: 'Time', unit: tUnit, min: 0, max: m.span / sx }, y: { label: 'Activity', unit: 'GBq', log: st.ys === 'log', min: st.ys === 'log' ? undefined : 0 }, series: series, legendAlways: true, marks: el.filter(t => t <= m.span).map((t, i) => ({ x: t / sx, label: i ? '' : 'elution' })), label: 'Daughter and parent activity of a generator against time, with the elutions marked' });
        BL.clear(genBox);
        genBox.appendChild(TABLE({ id: 'hpdose-d-elut', columns: [{ key: 'k', label: 'Elution' }, { key: 't', label: 'Time (h)', num: true }, { key: 'b', label: 'Available (GBq)', num: true }, { key: 'a', label: 'Eluted (GBq)', num: true }, { key: 'f', label: 'Share of the parent activity', num: true }], rows: g.eluted.map((e, i) => ({ k: i + 1, t: g3(e.t / 3600), b: g3(e.before / 1e9), a: g3(e.A / 1e9), f: fmt.fix(100 * e.A / (st.a0[0] * 1e9 * Math.exp(-Math.LN2 * e.t / Tp)), 1) + ' %' })) }));
        genBox.appendChild(h('p', { class: 'hpdose-note', text: 'A generator grows its daughter back between elutions. The yield falls with time for two reasons: the parent decays, and the shorter the wait the less daughter has grown.' }));
        const t1 = g.eluted[0], t2 = g.eluted[1];
        peak(tmaxDaughter(Tp, Td), 'h', 'time to the maximum after an elution'); tKind.update({ value: eqKind(Tp, Td) === 'transient' ? 'Transient' : eqKind(Tp, Td) === 'secular' ? 'Secular' : 'None', sub: 'for these half-lives' });
        tE1.update({ value: t1 ? t1.A / 1e9 : NaN, sub: t1 ? 'at ' + g3(t1.t / 3600) + ' h' : '' }); tE2.update({ value: t2 ? t2.A / 1e9 : NaN, sub: t2 ? 'at ' + g3(t2.t / 3600) + ' h' : '' });
        wb.status(names2[1] + ' from ' + names2[0] + ': ' + g.eluted.length + (g.eluted.length === 1 ? ' elution' : ' elutions') + (t1 ? ', the first gives ' + g3(t1.A / 1e9) + ' GBq' : '') + '.');
        BL.clear(noteBox); noteBox.appendChild(h('p', { class: 'hpdose-note', text: 'Elution removes the daughter that has grown in; the parent stays in the column. The next batch starts from nothing and follows the ingrowth curve, so waiting about one daughter half-life gives about half of the equilibrium amount and waiting four gives about 94 %.' }));
        return;
      }
      const times = decayGrid(m.span, tl, 200), sr = chainSeries(m.halfs, m.br, m.a0, times), sx = TU[tUnit];
      for (const i of st.show) if (i < st.n) series.push({ name: names2[i] + (st.q === 'act' ? ' activity' : ' atoms'), pts: times.map((t, k) => [t / sx, st.q === 'act' ? sr.A[k][i] / 1e9 : sr.N[k][i]]), dash: series.length === 1 ? [6, 3] : series.length === 3 ? [2, 3] : undefined });
      chart.set({ x: { label: 'Time', unit: tUnit, min: tl ? m.span * 1e-5 / sx : 0, max: m.span / sx, log: tl }, y: { label: st.q === 'act' ? 'Activity' : 'Number of atoms', unit: st.q === 'act' ? 'GBq' : '', log: st.ys === 'log', min: st.ys === 'log' ? undefined : 0, decades: st.ys === 'log' ? 8 : undefined }, series: series, legendAlways: true, label: 'Activity or atoms of each member of the chain against time' });
      // a checked prediction of the peak stands on the daughter's curve as a diamond
      const g = st.guess ? st.guess.h : NaN, late = g * 3600 > m.span;
      if (g > 0 && !late && st.q === 'act' && st.n >= 2 && st.show.indexOf(1) >= 0 && T.predictMark) T.predictMark(chart, { x: g * 3600 / sx, y: chainState(m.halfs, m.br, m.a0, g * 3600).A[1] / 1e9 });
      // ratio chart and tiles for the first pair
      if (st.n >= 2 && m.halfs[1] > 0) {
        const Tp = m.halfs[0], Td = m.halfs[1], b = st.br[0], lim = ratioLimit(Tp, Td, b), kind = eqKind(Tp, Td), parentOnly = st.a0[1] === 0;
        const rp = []; for (let k = 0; k < times.length; k++) if (sr.A[k][0] > 0) rp.push([times[k] / sx, sr.A[k][1] / sr.A[k][0]]);
        ratioChart.set({ x: { label: 'Time', unit: tUnit, min: tl ? m.span * 1e-5 / sx : 0, max: m.span / sx, log: tl }, y: { label: 'Activity ratio, member 2 to member 1', min: 0 }, series: [{ name: names2[1] + ' / ' + names2[0], pts: rp }].concat(isFinite(lim) ? [{ name: 'Equilibrium value ' + g3(lim), dash: [5, 4], pts: [[(tl ? m.span * 1e-5 : 0) / sx, lim], [m.span / sx, lim]] }] : []), legendAlways: true, label: 'Activity ratio of the first daughter to the parent against time' });
        peak(parentOnly ? tmaxDaughter(Tp, Td) : NaN, tUnit, parentOnly ? 'time of maximum daughter activity' : 'needs a daughter that starts at zero');
        if (kind === 'secular') W3.done('hpdose-secular', { stars: 1 + (Tp / Td >= 1000 ? 1 : 0) + (Tp / Td >= 1000 && Tp >= 86400 ? 1 : 0), value: Tp / Td, unit: 'times' });
        tKind.update({ value: kind === 'secular' ? 'Secular' : kind === 'transient' ? 'Transient' : 'None', sub: kind === 'none' ? 'parent not longer-lived' : 'half-lives ' + g3(Tp / Td) + ' to 1' });
        const last = sr.A[times.length - 1]; tRat.update({ value: last[0] > 0 ? last[1] / last[0] : NaN, unit: '' }); tLim.update({ value: isFinite(lim) ? lim : NaN, unit: '' });
        wb.status(names2[0] + ' to ' + names2[1] + ': ' + (kind === 'none' ? 'no equilibrium, the parent is not longer-lived.' : kind + ' equilibrium, the ratio settles at ' + g3(lim) + '.') + (late ? ' Your prediction, ' + g3(g) + ' h, lies beyond the time span.' : ''));
      } else { wb.status(st.n < 2 ? 'One radionuclide: its activity halves every half-life.' : 'The second member is stable, so there is no activity to compare.'); peak(NaN, tUnit, ''); tKind.update({ value: '–', sub: '' }); tRat.update({ value: NaN }); tLim.update({ value: NaN }); ratioChart.set({ series: [], empty: 'Needs two radioactive members.', x: { label: 'Time' }, y: { label: 'Ratio' }, label: 'Empty' }); }
      // values at chosen times
      const pts = [0.1, 0.5, 1, 2, 5, 10].map(f => f * m.span / 10).filter((v, i, a) => a.indexOf(v) === i);
      const st2 = pts.map(t => chainState(m.halfs, m.br, m.a0, t));
      BL.clear(tblBox);
      const cols = [{ key: 't', label: 'Time (' + tUnit + ')', num: true }].concat(Array.from({ length: st.n }, (_, i) => ({ key: 'm' + i, label: names2[i] + (st.q === 'act' ? ' (GBq)' : ' (atoms)'), num: true })));
      tblBox.appendChild(TABLE({ id: 'hpdose-d-values', columns: cols, rows: pts.map((t, k) => Object.assign({ t: g3(t / sx) }, ...Array.from({ length: st.n }, (_, i) => ({ ['m' + i]: g3(st.q === 'act' ? st2[k].A[i] / 1e9 : st2[k].N[i]) })))) }));
      // method check: closed form against the matrix exponential at the end of the span
      BL.clear(chkBox);
      const lam = m.halfs.map(x => (x > 0 ? Math.LN2 / x : 0)), live2 = lam.every(x => x > 0), N1 = m.a0[0] / (lam[0] || 1);
      let minSep = Infinity; for (let i = 0; i < lam.length; i++) for (let j = i + 1; j < lam.length; j++) minSep = Math.min(minSep, Math.abs(lam[i] - lam[j]) / Math.max(lam[i], lam[j], 1e-300));
      const tt = m.span / 2, ex = chainState(m.halfs, m.br, m.a0.map((a, i) => (i === 0 ? a : 0)), tt);
      if (!live2 || st.n < 2 || m.a0.slice(1).some(a => a > 0)) chkBox.appendChild(h('p', { class: 'hpdose-note', text: 'The comparison needs every member radioactive and only member 1 present at the start.' }));
      else {
        const cf = batemanClosed(lam, m.br, N1, tt);
        chkBox.appendChild(TABLE({ id: 'hpdose-d-checktab', columns: [{ key: 'm', label: 'Member' }, { key: 'x', label: 'Matrix exponential (atoms)', num: true }, { key: 'c', label: 'Closed Bateman form (atoms)', num: true }, { key: 'r', label: 'Relative difference', num: true }], rows: cf.map((c, i) => ({ m: names2[i], x: g3(ex.N[i]), c: g3(c), r: ex.N[i] > 0 ? (Math.abs(c - ex.N[i]) / ex.N[i]).toExponential(1) : '–' })) }));
        chkBox.appendChild(h('p', { class: 'hpdose-note', id: 'hpdose-d-checknote', text: 'Smallest relative separation of two decay constants: ' + (isFinite(minSep) ? minSep.toExponential(1) : '–') + '. The closed form divides by differences of decay constants, so its error grows as they approach each other and at exactly equal values it cannot be evaluated; the matrix exponential has no such division.' }));
        if (minSep < 1e-9) chkBox.appendChild(callout('warn', 'Two decay constants are equal to better than one part in a billion. The closed form is not safe here, and the table shows what it returns.', 'Equal half-lives'));
      }
      BL.clear(noteBox);
      noteBox.appendChild(h('p', { class: 'hpdose-note', id: 'hpdose-d-note-text', text: st.n < 2 ? 'A single radionuclide follows A = A0 exp(-lambda t).' : 'Secular equilibrium needs a parent that is much longer-lived than its daughter (a ratio of 100 or more in this page’s rule of thumb): the daughter activity rises to equal the parent’s. Transient equilibrium has a parent that is longer-lived by a smaller factor: the daughter activity rises above the parent’s and then both fall at the parent’s rate, with a fixed ratio. If the parent is the shorter-lived there is no equilibrium at all.' }));
    }
    syncVis(); update();
    API.live.decay = { st: st, update: update };
  }

  // ================================================================ 2. internal dosimetry
  const INT0 = { nuc: 'I-131', kind: 'iodine', route: 'inhal', E: 0.2, mass: 0.02, view: 'ret', span: 60, ys: 'log', meas: { type: 'organ', t: 2, v: 2e4, rel: 10, gsd: 1.5, dt: 0.5 }, dac: { frac: 0.5, hours: 40 }, own: { type: 'urine', rel: 10 } };
  const PI = {
    iinhal: { title: 'Iodine-131 vapour, inhaled', st: { nuc: 'I-131', kind: 'iodine', route: 'inhal', E: 0.2, mass: 0.02, view: 'ret', span: 60, ys: 'log', meas: { type: 'organ', t: 2, v: 2e4, rel: 10, gsd: 1.5, dt: 0.5 } } },
    cswb: { title: 'Whole-body retention after ingestion (30-year half-life)', st: { nuc: 'Cs-137', kind: 'wholebody', route: 'ingest', E: 0.2, mass: 70, view: 'ret', span: 1500, ys: 'log', meas: { type: 'wb', t: 30, v: 80000, rel: 5, gsd: 1.5, dt: 2 } } },
    srorg: { title: 'Long-term organ retention (29-year half-life)', st: { nuc: 'Sr-90', kind: 'organ', route: 'ingest', E: 0.8, mass: 70, view: 'ret', span: 3000, ys: 'log', meas: { type: 'urine', t: 20, v: 20, rel: 15, gsd: 1.8, dt: 3 } } },
    insol: { title: 'Insoluble particles held in the lung (5.3-year half-life)', st: { nuc: 'Co-60', kind: 'insoluble', route: 'inhal', E: 0.3, mass: 70, view: 'ret', span: 1500, ys: 'log', meas: { type: 'lung', t: 60, v: 30000, rel: 10, gsd: 1.5, dt: 5 } } },
    ibio: { title: 'Bioassay: intake from one urine result', st: { nuc: 'I-131', kind: 'iodine', route: 'inhal', E: 0.2, mass: 0.02, view: 'exc', span: 30, ys: 'log', meas: { type: 'urine', t: 3, v: 500, rel: 10, gsd: 1.5, dt: 0.5 } } },
  };
  const NUCS_INT = ['I-131', 'Cs-137', 'Sr-90', 'Co-60', 'Ir-192', 'Tc-99m', 'Y-90', 'Au-198', 'I-125', 'F-18'];
  const MEAS = [['urine', 'Urine (Bq per day)'], ['wb', 'Whole body (Bq)'], ['lung', 'Lung (Bq)'], ['organ', 'Organ or thyroid (Bq)'], ['faeces', 'Faeces (Bq per day)']];
  const MEAS_UNIT = { urine: 'Bq/d', wb: 'Bq', lung: 'Bq', organ: 'Bq', faeces: 'Bq/d' };
  function mountInternal(body, pre) {
    let own = null, ownFit = null;
    const wb = FRAME('hpdose-int', 'internal', { purpose: 'Follow an intake through a teaching compartment model, read the retention and excretion curves, and turn a bioassay result into an intake and a committed dose, with its uncertainty.',
      limits: 'For iodine: the simple model of ICRP Publications 56 to 78 for a reference adult (30 % to the thyroid, which gives it back with a half-time of 80 days), as drawn by Leggett (2010); the uptake of real people runs from a few per cent to more than half, stable iodine blocks it, and the dose counts the thyroid only, with the weight 0.05 of ICRP 60 (0.04 in ICRP 103). Inhaled iodine is a vapour, and nine tenths of it reach the blood; of an aerosol about half does. The other sets are illustrative teaching values, not ICRP models: their committed dose is a whole-body average from an energy per decay and a mass that you set, not a dose coefficient. The model does not use regulatory dose coefficients from 10 CFR Part 20, Appendix B, Table 1.',
      about: [h('p', { html: 'Compartments: lung, gut, blood, a long-term organ and a soft-tissue pool, with urine and faeces as sinks. Every compartment also loses activity by radioactive decay. Retention and excretion are the matrix exponential of the transfer matrix, so any mix of rates is solved without approximation. The 50-year integral of the activity in the body gives the number of decays, and dose = decays × energy absorbed per decay ÷ mass. For iodine the organ is the thyroid, only its decays count, and its dose times its tissue weighting factor is the effective dose. Urine and faeces are samples: what is collected in the 24 hours before the time shown, measured at that time.' }),
        h('p', { html: 'Regulatory definitions (read from 10 CFR 20.1003, CFR 2024 edition, govinfo): an annual limit on intake (ALI) is the intake that would give a committed effective dose equivalent of 5 rem (0.05 Sv), or 50 rem (0.5 Sv) to one organ, whichever is reached first; a DAC-hour is the concentration as a fraction of the derived air concentration multiplied by the hours of exposure, and 2000 DAC-hours represent one ALI. The introduction to Appendix B gives the DAC as the inhalation ALI divided by 2.4 × 10<sup>9</sup> mL, the air breathed in a working year at 2 × 10<sup>4</sup> mL per minute. Those definitions are used below for the “model ALI” and “model DAC”, but with the model’s own dose coefficient.' })] });
    body.appendChild(wb.root);
    const st = settings(wb, 'internal', () => { const s = Object.assign(clone(INT0), pre ? clone(pre.st) : {}); s.meas = Object.assign({}, INT0.meas, s.meas); return s; });
    const lam = () => lamDay(NUC[st.nuc].t, NUC[st.nuc].u);
    const mdl = () => KINDS[st.kind];
    const nucItems = NUCS_INT.map(k => [k, k + ' (T½ ' + NUC[k].t + ' ' + NUC[k].u + ')']);
    const mass = N('hpdose-i-mass', 'Mass of tissue irradiated (kg)', st.mass, { min: 0.01, max: 200, step: 1, onChange: v => { st.mass = v; upd(); } });   // the thyroid with the iodine set, the whole body with the others
    const energy = N('hpdose-i-e', 'Energy absorbed per decay (MeV, illustrative)', st.E, { min: 0.001, max: 10, step: 0.05, onChange: v => { st.E = v; upd(); } });
    // the iodine set is for iodine only, and an iodine nuclide brings its own energy per decay: another nuclide takes the page to the rapid set, the iodine set takes it to I-131
    const setE = v => { st.E = v; energy.set(v); }, setKind = v => { const m = KINDS[v].mass || 70; if (m !== (KINDS[st.kind].mass || 70)) { st.mass = m; mass.set(m); } st.kind = v; };
    const setNuc = v => { if (EDEC[v]) setE(EDEC[v]); else if (EDEC[st.nuc]) setE(0.2); st.nuc = v; };
    const nucSel = SELECT('hpdose-i-nuc', 'Radionuclide (tabulated half-life)', nucItems, st.nuc, v => { setNuc(v); if (!EDEC[v] && mdl().target) { setKind('rapid'); kindSel.set('rapid'); } upd(); });
    const kindSel = SELECT('hpdose-i-kind', 'Biological behaviour (teaching set)', Object.keys(KINDS).map(k => [k, KINDS[k].name]), st.kind, v => { setKind(v); if (mdl().target && !EDEC[st.nuc]) { setNuc('I-131'); nucSel.set('I-131'); } upd(); });
    wb.rail.appendChild(GROUP('Material and intake', [
      nucSel,
      kindSel,
      SEG('hpdose-i-route', 'Route of intake', [['inhal', 'Inhaled'], ['ingest', 'Swallowed'], ['inject', 'Injected']], st.route, v => { st.route = v; upd(); }, { block: true }),
      energy, mass], true));
    wb.rail.appendChild(GROUP('Curves', [SEG('hpdose-i-view', 'Show', [['ret', 'Retention'], ['exc', 'Excretion']], st.view, v => { st.view = v; upd(); }, { block: true }),
      N('hpdose-i-span', 'Time span (days)', st.span, { min: 1, max: 36525, step: 10, onChange: v => { st.span = v; upd(); } }), SEG('hpdose-i-ys', 'Vertical scale', [['lin', 'Linear'], ['log', 'Log']], st.ys, v => { st.ys = v; upd(); })]));
    const mt = st.meas;
    wb.rail.appendChild(GROUP('A bioassay result', [SELECT('hpdose-i-mtype', 'What was measured', MEAS, mt.type, v => { mt.type = v; upd(); }),
      N('hpdose-i-mt', 'Days since the intake', mt.t, { min: 0.01, max: 36525, step: 0.5, onChange: v => { mt.t = v; upd(); } }), N('hpdose-i-mv', 'Measured value (see the unit above)', mt.v, { min: 0, max: 1e15, step: 1, onChange: v => { mt.v = v; upd(); } }),
      N('hpdose-i-mrel', 'Measurement uncertainty, 1 sd (%)', mt.rel, { min: 0, max: 100, step: 1, onChange: v => { mt.rel = v; upd(); } }),
      N('hpdose-i-gsd', 'Model rate uncertainty (geometric sd)', mt.gsd, { min: 1, max: 4, step: 0.1, onChange: v => { mt.gsd = v; upd(); }, help: 'Each transfer rate is multiplied by a random factor with this geometric standard deviation, so 1.5 means about two thirds of rates fall within a factor of 1.5. Use 1 to switch the model uncertainty off.' }),
      N('hpdose-i-dt', 'Uncertainty in the time of intake (± days)', mt.dt, { min: 0, max: 100, step: 0.5, onChange: v => { mt.dt = v; upd(); } })]));
    wb.rail.appendChild(GROUP('Air sampling', [N('hpdose-i-dacfrac', 'Air concentration (fraction of the model DAC)', st.dac.frac, { min: 0, max: 1000, step: 0.1, onChange: v => { st.dac.frac = v; upd(); } }), N('hpdose-i-dachours', 'Hours breathed', st.dac.hours, { min: 0, max: 8760, step: 1, onChange: v => { st.dac.hours = v; upd(); } })]));
    // the stage: the curves and the spread of the intake estimate; a series of the trainee's own joins them once it is loaded
    const box = h('div', { id: 'hpdose-i-chartbox' }), hist = h('div', { id: 'hpdose-i-histbox' }), ownChartBox = h('div', { id: 'hpdose-i-ownchartbox' });
    const chart = addChart(box, { fill: true, screen: true }), histChart = addChart(hist, { fill: true, screen: true }), ownChart = addChart(ownChartBox, { fill: true, screen: true });
    const pics = pictures(wb, { chart: chart });
    const PANES = [{ id: 'curves', title: 'Curves', el: box }, { id: 'estimate', title: 'Estimate', el: hist }];
    pics.set(PANES);
    const tFrac = TILE('hpdose-i-tile-frac', 'Fraction expected at the measurement time'), tInt = TILE('hpdose-i-tile-int', 'Estimated intake', { unit: 'Bq' }), tRange = TILE('hpdose-i-tile-range', 'Intake, 5th to 95th percentile', { unit: 'Bq' }), tDose = TILE('hpdose-i-tile-dose', 'Committed dose (illustrative)', { unit: 'mSv' });
    wb.strip.set([tInt, tRange, tDose, tFrac], { lead: tInt });
    const pcBox = h('div', { id: 'hpdose-i-coeff', class: 'stack' }), estBox = h('div', { id: 'hpdose-i-est', class: 'stack' });
    const ownBox = h('div', { id: 'hpdose-i-own', class: 'stack' });
    wb.panels.append(U().panel('Dose coefficient and limits from this model', pcBox, { id: 'hpdose-i-p-coeff' }), U().panel('Distribution of the intake estimate', estBox, { id: 'hpdose-i-p-est' }),
      U().panel('Your own bioassay series', ownBox, { id: 'hpdose-i-p-own', span: 'all' }));

    function curves() {
      const p = mdl(), l = lam(), ts = []; for (let k = 0; k <= 120; k++) ts.push(st.span * Math.pow(10, -3 + 3 * k / 120));
      const rs = ts.map(t => bio(p, l, st.route, t));
      return { ts: ts, rs: rs };
    }
    function upd() {
      const p = mdl(), l = lam(), c = curves(), lg = st.ys === 'log';
      const sel = (f) => c.ts.map((t, i) => [t, f(c.rs[i])]);
      const series = st.view === 'ret' ? [{ name: 'Whole body', pts: sel(r => r.wb) }, { name: 'Lung', pts: sel(r => r.lung), dash: [5, 4] }, { name: 'Gut', pts: sel(r => r.gut) }, { name: p.target || 'Long-term organ', pts: sel(r => r.organ), dash: [2, 3] }]
        : [{ name: 'Urine', pts: sel(r => r.urine24) }, { name: 'Faeces', pts: sel(r => r.faeces24), dash: [5, 4] }];
      chart.set({ x: { label: 'Time after intake', unit: 'd', min: st.span * 1e-3, max: st.span, log: true }, y: { label: st.view === 'ret' ? 'Fraction of the intake in the compartment' : 'Fraction of the intake in a 24-hour sample', log: lg, min: lg ? undefined : 0, decades: lg ? 8 : undefined }, series: series, legendAlways: true,
        marks: [{ x: Math.min(st.span, Math.max(st.span * 1e-3, mt.t)), label: 'measurement' }], label: 'Retention or excretion after a single intake, per unit of intake' });
      // coefficient
      const dc = doseCoeff(p, l, st.route, st.E, st.mass), ALI = Math.min(0.05 / dc.perBq, dc.organ ? 0.5 / dc.organ : Infinity), DAC = ALI / 2400;
      BL.clear(pcBox);
      pcBox.appendChild(TABLE({ id: 'hpdose-i-coefftab', columns: [{ key: 'q', label: 'Quantity' }, { key: 'v', label: 'Value', num: true }, { key: 'n', label: 'Note' }], rows: [
        { q: 'Decays in 50 years per Bq taken in' + (p.target ? ', in the thyroid' : ''), v: g3(dc.decays), n: 'from the compartment model, with decay' },
      ].concat(p.target ? [
        { q: 'Thyroid dose per unit intake', v: g3(dc.organ) + ' Sv/Bq', n: 'decays × ' + st.E + ' MeV ÷ ' + st.mass + ' kg' },
        { q: 'Effective dose per unit intake', v: g3(dc.perBq) + ' Sv/Bq', n: '× ' + p.wT + ', the thyroid’s weight.' + (st.nuc === 'I-131' ? ' ICRP 119: ' + { inhal: '2.0 × 10⁻⁸ for iodine vapour, 1.1 × 10⁻⁸ for a 5 µm aerosol', ingest: '2.2 × 10⁻⁸ swallowed', inject: 'no value for an injection' }[st.route] : st.nuc === 'I-125' && st.route !== 'inject' ? ' IAEA Safety Reports Series 37: ' + { inhal: '1.4 × 10⁻⁸ for iodine vapour', ingest: '1.5 × 10⁻⁸ swallowed' }[st.route] : '') },
      ] : [{ q: 'Committed dose per unit intake, illustrative', v: g3(dc.perBq) + ' Sv/Bq', n: 'decays × ' + st.E + ' MeV ÷ ' + st.mass + ' kg' }]).concat([
        { q: 'Model annual limit on intake', v: g3(ALI) + ' Bq', n: dc.organ && 0.5 / dc.organ < 0.05 / dc.perBq ? '0.5 Sv to one organ ÷ its coefficient (the US definition of an ALI: the smaller of the two limits)' : '0.05 Sv ÷ the coefficient (the US definition of an ALI)' },
        { q: 'Model derived air concentration', v: g3(DAC) + ' Bq/m³', n: 'ALI ÷ 2.4 × 10³ m³ (2000 h at 1.2 m³/h)' },
        { q: 'Dose from the air sampling entered', v: g3(st.dac.frac * st.dac.hours / 2000 * ALI * dc.perBq * 1000) + ' mSv', n: 'fraction of DAC × hours ÷ 2000 × the dose of one ALI, ' + g3(ALI * dc.perBq * 1000) + ' mSv' }]) }));
      pcBox.appendChild(h('p', { class: 'hpdose-note', text: 'For a nuclide on the US list, use the published ALI and DAC (10 CFR 20 Appendix B, Table 1) in real work. These model values show how the pieces connect: they are not substitutes.' }));
      // estimate
      const m = estimateIntake(p, l, st.route, mt.type, mt.t, mt.v, { gsd: mt.gsd, rel: mt.rel / 100, dt: mt.dt, n: 2000, seed: 3 });
      tFrac.update({ value: m.frac, unit: '', sub: MEAS.find(x => x[0] === mt.type)[1].replace(/ \(.*\)/, '') + ' at ' + g3(mt.t) + ' d' });
      const none = !(m.frac > 1e-12), GONE = 'nothing is left there at this time';      // then no intake can be told from it
      tInt.update({ value: none ? NaN : m.point, sub: none ? GONE : 'measured value ÷ fraction' });
      tRange.update({ value: none ? '–' : g3(m.p5) + ' to ' + g3(m.p95), unit: none ? '' : 'Bq', sub: none ? GONE : 'median ' + g3(m.p50) + ' Bq' });
      tDose.update({ value: none ? NaN : m.point * dc.perBq * 1000, sub: none ? GONE : fmt.fix(100 * m.point / ALI, 1) + ' % of the model ALI' });
      const what = MEAS.find(x => x[0] === mt.type)[1].replace(/ \(.*\)/, '');
      wb.status(what + ' at ' + g3(mt.t) + ' d after the intake: ' + (none ? GONE : 'the model expects ' + g3(m.frac) + ' of the intake' + (/d$/.test(MEAS_UNIT[mt.type]) ? ' a day' : '')) + '.', { chip: /^I-/.test(st.nuc) !== !!p.target ? { text: p.target ? 'Not iodine' : 'No thyroid in this set', kind: 'warn' } : none ? { text: 'Nothing left to measure', kind: 'warn' } : m.frac < 1e-4 ? { text: 'Weak measurement', kind: 'warn' } : null });
      // histogram of intake estimates
      const vals = none ? [1, 10] : m.vals;
      const lo = Math.log10(Math.max(1e-30, quant(vals, 0.01))), hi = Math.log10(quant(vals, 0.99)), nb = 28, cnt = new Array(nb).fill(0);
      for (const v of vals) { const k = Math.floor((Math.log10(v) - lo) / (hi - lo + 1e-12) * nb); if (k >= 0 && k < nb) cnt[k]++; }
      histChart.set({ x: { label: 'Estimated intake', unit: 'Bq', min: Math.pow(10, lo), max: Math.pow(10, hi), log: true }, y: { label: 'Samples (of 2000)', min: 0 }, series: none ? [] : [{ name: 'Intake estimates', type: 'bars', pts: cnt.map((n, k) => [Math.pow(10, lo + (k + 0.5) * (hi - lo) / nb), n]) }], marks: none ? [] : [{ x: m.point, label: 'point estimate' }], label: none ? 'No estimate: ' + GONE : 'Histogram of intake estimates from 2000 random draws of the model rates, the timing and the measurement' });
      BL.clear(estBox);
      if (none) estBox.appendChild(h('p', { class: 'hpdose-note', id: 'hpdose-i-esttext', text: 'No estimate: in this model ' + GONE + ', so no intake can be told from the value entered. Choose an earlier time, or another measured quantity.' }));
      else estBox.appendChild(h('p', { class: 'hpdose-note', id: 'hpdose-i-esttext', text: 'Point estimate ' + g3(m.point) + ' Bq: the measured value divided by the fraction the model expects per unit of intake at that time. Each of 2000 draws changes the model rates, the time of intake within ± ' + g3(mt.dt) + ' d and the measured value (' + g3(mt.rel) + ' % sd); the 5th to 95th percentile range is ' + g3(m.p5) + ' to ' + g3(m.p95) + ' Bq (geometric sd ' + g3(m.gsd) + '), or ' + g3(m.p5 * dc.perBq * 1000) + ' to ' + g3(m.p95 * dc.perBq * 1000) + ' mSv of committed dose. The point estimate assumes one acute intake at the stated time by the stated route.' }));
      if (!none && m.frac < 1e-4) estBox.appendChild(callout('warn', 'The model predicts a very small fraction at this time, so a small error in the model or in the timing changes the intake estimate a lot. Prefer a measurement earlier, or a different measured quantity.', 'Weak measurement'));
      st.last = { est: m, coeff: dc, ALI: ALI };
      drawOwn();
    }

    // ---- own data
    let showOwn = false;         // the stage turns to the series when the trainee has just loaded it
    function useOwn(res, show) {
      const mp = res.map || {}, tv = mp.t ? mp.t.values : [], yv = mp.y ? mp.y.values : [], sv = mp.sd ? mp.sd.values : [];
      const rows = []; tv.forEach((t, i) => { if (typeof t === 'number' && typeof yv[i] === 'number' && t > 0 && yv[i] >= 0) rows.push({ t: t, y: yv[i], sd: typeof sv[i] === 'number' ? sv[i] : 0 }); });
      if (rows.length < 2) throw new Error('At least two rows with a positive time and a measured value are needed.');
      own = { rows: rows, name: res.name }; BL.importer.remember('hpdose-bio', res, res.keep === true ? true : undefined); showOwn = !!show; drawOwn();
    }
    API.useBioassay = useOwn;
    const ownOut = h('div', { id: 'hpdose-i-ownout', class: 'stack' });
    const clr = BL.importer.clearButton('hpdose-bio', () => { own = null; ownFit = null; st.ownFit = null; drawOwn(); const b = BL.$('hpdose-i-ownbtn'); if (b) b.focus(); });
    ownBox.append(h('p', { class: 'hpdose-note', text: 'Load a series of measurements after one intake (time since the intake, and the measured activity of the quantity chosen below). The program fits one intake to all of them with the model above, weighting each by its uncertainty. The series and the fit then show on the stage.' }),
      h('div', { class: 'hpdose-two' }, SEG('hpdose-i-owntype', 'Measured quantity', MEAS.map(x => [x[0], x[1].replace(/ \(.*\)/, '')]), st.own.type, v => { st.own.type = v; drawOwn(); }, { block: true }),
        N('hpdose-i-ownrel', 'Uncertainty when none is given (%, 1 sd)', st.own.rel, { min: 0.1, max: 100, step: 1, onChange: v => { st.own.rel = v; drawOwn(); } })),
      h('div', { class: 'row' }, BTN('hpdose-i-ownbtn', 'Use my own bioassay series', () => BL.importer.open({ accept: ['table'], title: 'Your bioassay series', help: 'Two columns: the time after the intake and the measured activity. A third column with the 1 sd uncertainty is optional. Use data from a phantom, a standard or a worked example, not from a named person.',
        columns: [{ id: 't', label: 'Time after intake', match: /time|day|\bt\b|after/i, index: 0, units: [['d', 1], ['h', 1 / 24], ['min', 1 / 1440], ['wk', 7]] }, { id: 'y', label: 'Measured activity', match: /act|bq|meas|value|reading|count/i, index: 1, units: [['Bq', 1], ['kBq', 1000], ['mBq', 0.001]] }, { id: 'sd', label: 'Uncertainty, 1 sd (optional)', required: false, match: /sd|unc|err|sigma/i, index: 2, units: [['Bq', 1], ['kBq', 1000], ['mBq', 0.001]] }],
        sample: () => sampleBio(), onData: r => { try { useOwn(r, true); } catch (e) { BL.toast(e); } } }), { icon: 'table' }), clr), BL.importer.privacyNote(), ownOut);
    function drawOwn() {
      BL.clear(ownOut); clr.hidden = !own;
      const p3 = pics.set(own ? PANES.concat({ id: 'own', title: 'Your series', el: ownChartBox }) : PANES);
      if (own && p3 && showOwn) p3.show(2);
      showOwn = false;
      if (!own) return;
      const p = mdl(), l = lam(), f = fitIntake(p, l, st.route, st.own.type, own.rows, st.own.rel / 100), tmax = Math.max(...own.rows.map(r => r.t)), tmin = Math.min(...own.rows.map(r => r.t));
      const ts = []; for (let k = 0; k <= 80; k++) ts.push(tmin / 1.5 * Math.pow(tmax * 1.5 / (tmin / 1.5), k / 80));
      const sel = r => pick(r, st.own.type);
      ownChart.set({ x: { label: 'Time after intake', unit: 'd', log: true, min: tmin / 1.5, max: tmax * 1.5 }, y: { label: 'Measured quantity', unit: MEAS_UNIT[st.own.type], log: true, decades: 6 }, series: [{ name: 'Model with the fitted intake', pts: ts.map(t => [t, f.I * sel(bio(p, l, st.route, t))]) }, { name: 'Your data', pts: own.rows.map(r => [r.t, r.y]), markers: true, dash: [1, 6], width: 0.01 }], legendAlways: true, label: 'Your measured series and the model curve for the fitted intake' });
      const dc = st.last ? st.last.coeff : doseCoeff(p, l, st.route, st.E, st.mass);
      ownOut.appendChild(h('div', { class: 'ui-tiles' }, TILE('hpdose-i-own-int', 'Fitted intake', { value: f.I, unit: 'Bq', sub: '± ' + g3(f.sd) + ' Bq (1 sd, from the fit)' }), TILE('hpdose-i-own-chi', 'Reduced chi-squared', { value: f.chi2 / f.dof, sub: f.n + ' points, ' + f.dof + ' degrees of freedom', state: f.chi2 / f.dof > 3 ? 'warn' : 'good', stateLabel: f.chi2 / f.dof > 3 ? 'Check' : 'Fits' }), TILE('hpdose-i-own-dose', 'Committed dose (illustrative)', { value: f.I * dc.perBq * 1000, unit: 'mSv', sub: '± ' + g3(f.sd * dc.perBq * 1000) + ' mSv from the fit alone' })));
      ownOut.appendChild(TABLE({ id: 'hpdose-i-owntab', columns: [{ key: 't', label: 'Time (d)', num: true }, { key: 'y', label: 'Measured', num: true }, { key: 'f', label: 'Fitted', num: true }, { key: 'r', label: 'Residual (sd)', num: true }], rows: own.rows.map((r, i) => ({ t: g3(r.t), y: g3(r.y), f: g3(f.fit[i]), r: g3((r.y - f.fit[i]) / (r.sd > 0 ? r.sd : Math.max(1e-30, st.own.rel / 100 * r.y))) })) }));
      ownOut.appendChild(h('p', { class: 'hpdose-note', text: 'Assumes: one acute intake at time zero by the route in Set up; times are days since that intake; each point has the uncertainty you gave (or ' + st.own.rel + ' % of its value); the model rates are exact. The model rate uncertainty and the timing of the intake are not in the ± above, so the real uncertainty is larger: the panel “Distribution of the intake estimate” shows how much for one result.' }));
      if (f.chi2 / f.dof > 3) ownOut.appendChild(callout('warn', 'The series does not follow this model’s shape: try another biological behaviour or route, or a different measured quantity.', 'Poor fit'));
      ownFit = f; st.ownFit = f;
    }
    function sampleBio() {
      const p = mdl(), l = lam(), R = rng(11), I = 2e6, lines = ['Time after intake (d)\tUrine activity (Bq/d)'];
      for (const t of [1, 2, 3, 5, 7, 10, 14, 21]) { const f = bio(p, l, st.route, t); lines.push(t + '\t' + (I * f.urine24 * (1 + 0.1 * R.g())).toPrecision(4)); }
      return lines.join('\n') + '\n';
    }
    API.sampleBio = sampleBio;
    upd();
    // a series loaded earlier comes back with the page
    const kept = BL.importer && BL.importer.recall ? BL.importer.recall('hpdose-bio') : null;
    if (kept && kept.map) { try { useOwn(kept); } catch (e) { /* kept data no longer fits */ } }
    API.live.internal = { st: st, update: upd, ownFit: () => ownFit };
  }

  // ================================================================ 3. transport
  const TR0 = { nuc: 'Cs-137', act: 0.3, form: 'normal', a: 20, mat: 'lead', cm: 8, buildup: true, conv: 1.2, useTab: true, mix: [['Cs-137', 0.1], ['Ir-192', 0.2], ['Co-60', 0]], seed: 1 };
  const PT = {
    tcs: { title: 'Cs-137 in a lead-lined box', st: { nuc: 'Cs-137', act: 0.3, form: 'normal', a: 20, mat: 'lead', cm: 8 } },
    tir: { title: 'Ir-192 source above the Type A limit', st: { nuc: 'Ir-192', act: 1.5, form: 'special', a: 20, mat: 'lead', cm: 6 } },
    tco: { title: 'Co-60 in a lead container', st: { nuc: 'Co-60', act: 0.2, form: 'normal', a: 25, mat: 'lead', cm: 14 } },
    tmix: { title: 'A mixture of three nuclides', st: { nuc: 'Cs-137', act: 0.1, form: 'normal', a: 20, mat: 'lead', cm: 8, mix: [['Cs-137', 0.2], ['Ir-192', 0.2], ['Co-60', 0.1]] } },
    tex: { title: 'Packaging exercise', st: { seed: 7 } },
  };
  function mountTransport(body, pre) {
    const wb = FRAME('hpdose-tr', 'transport', { purpose: 'Work out the label category of a package from its transport index and surface dose rate, check the contents against A1 and A2, and practise choosing a package.',
      limits: 'Jurisdiction: United States, 49 CFR (eCFR text of 1 November 2026, read 1 December 2026): sections 172.403 (label categories), 173.403 (transport index), 173.421 (excepted package surface limit), 173.431 and 173.433 (Type A limits and mixtures), 173.435 (A1 and A2) and 173.441 (dose-rate limits). The US values come from the IAEA transport regulations; requirements in other jurisdictions may differ. The dose rates are a point source at the centre of a box. With build-up on, scatter in the shield is counted with the published factors for a point source inside a large block (ANS-6.4.3, in NUREG/CR-5740); with build-up off the beam is narrow and every scattered photon is lost, which is too low. Those factors are lowered for the air outside a box of steel or concrete, which sends no scatter back; a Monte Carlo of spheres agrees within about a tenth. Always measure the real package.',
      about: [h('p', { html: 'Transport index (49 CFR 173.403): the maximum dose rate in mSv/h at 1 m from the surface, multiplied by 100 and rounded up to the next tenth; a value not above 0.05 is taken as zero (172.403(c), note 2). The label is the higher of the category given by the transport index and the one given by the surface dose rate: WHITE-I up to 0.005 mSv/h, YELLOW-II up to 0.5 mSv/h, YELLOW-III up to 2 mSv/h (and a TI above 1); a package with a TI above 10 or a surface rate above 2 mSv/h must travel under exclusive use, and 10 mSv/h at the surface is the ceiling (173.441).' }),
        h('p', { html: 'Special form means a non-dispersible solid or material in a sealed capsule that can only be opened by destroying it. The design must meet the special form tests and approval requirements. A seal alone is insufficient (49 CFR 173.403, 173.469 and 173.476). A Type A package may hold at most A<sub>1</sub> of special form material or A<sub>2</sub> of other (normal) form (173.431). For a mixture of known nuclides, A<sub>2</sub> of the mixture is 1 ÷ Σ(f<sub>i</sub> ÷ A<sub>2,i</sub>) with f<sub>i</sub> the fraction of the activity (173.433(d)(5)). The dose-rate calculation uses the photon lines and the NIST attenuation data in this program, and a coefficient from air kerma to ambient dose equivalent that depends on photon energy: the ICRP Publication 74 values as reproduced in the Chinese standard GBZ/T 144-2002 and, at 0.66 and 1.25 MeV, in the Japan Radioisotope Association reference sheet of 2019 (1.20 and 1.16), applied to each photon line (about 1.2 near 0.6 to 0.8 MeV, 1.17 near 1 MeV, 1.5 at 140 keV and 1.0 at 27 keV). Switch it off under Assumptions to use one flat value instead.' })] });
    body.appendChild(wb.root);
    const st = settings(wb, 'transport', () => Object.assign(clone(TR0), pre ? clone(pre.st) : {}, { ex: {} }));      // ex: the answers given to each case, by its number
    const ctl = {};              // the controls a packaging case sets
    const upd = () => update();
    wb.rail.appendChild(GROUP('Contents', [ctl.nuc = SELECT('hpdose-t-nuc', 'Radionuclide', DOSE_NUC.map(k => [k, k]), st.nuc, v => { st.nuc = v; upd(); }),
      ctl.act = SL('hpdose-t-act', 'Activity (TBq)', st.act, { min: 1e-4, max: 100, log: true, unit: 'TBq', onChange: v => { st.act = v; upd(); } }),
      ctl.form = SEG('hpdose-t-form', 'Form of the material', [['normal', 'Normal form'], ['special', 'Special form']], st.form, v => { st.form = v; upd(); }, { block: true })], true));
    wb.rail.appendChild(U().group('Package', [ctl.a = SL('hpdose-t-a', 'Half-width of the box (cm)', st.a, { min: 5, max: 50, step: 0.5, unit: 'cm', onChange: v => { st.a = v; upd(); } }),
      ctl.mat = SELECT('hpdose-t-mat', 'Shielding material', ['lead', 'iron', 'concrete', 'tungsten'].map(k => [k, MATNAME[k]]), st.mat, v => { st.mat = v; upd(); }),
      ctl.cm = SL('hpdose-t-cm', 'Shield thickness (cm)', st.cm, { min: 0, max: 30, step: 0.5, unit: 'cm', onChange: v => { st.cm = v; upd(); } })]));
    wb.rail.appendChild(GROUP('Assumptions', [ctl.buildup = TOG('hpdose-t-bu', 'Build-up: scatter in the shield (published factors)', st.buildup, v => { st.buildup = v; upd(); }), ctl.useTab = TOG('hpdose-t-convtab', 'Ambient dose coefficient per photon line (ICRP 74 values, as reproduced)', st.useTab, v => { st.useTab = v; upd(); }), N('hpdose-t-conv', 'Flat ambient dose equivalent per unit air kerma, used when the line above is off (typical)', st.conv, { min: 0.5, max: 2, step: 0.05, onChange: v => { st.conv = v; upd(); } })]));
    const cv = h('canvas', { id: 'hpdose-t-canvas' }); wb.stage.appendChild(cv);
    let cur = null;
    const stage = addStage(cv, { world: { x0: -50, x1: 180, y0: -60, y1: 60 }, yUp: true, pad: { l: 14, r: 14, t: 14, b: 14 }, aspect: 0.7, minH: 240, maxH: 760, draw: draw,
      label: 'Section through the centre of the package',
      describe: () => (cur ? g3(st.act) + ' TBq of ' + st.nuc + ' behind ' + g3(st.cm) + ' cm of ' + MATNAME[st.mat].toLowerCase() + ', in a box of half-width ' + g3(st.a) + ' cm. ' + g3(cur.r.surface) + ' mSv/h at the surface, ' + g3(cur.r.oneM) + ' mSv/h at 1 m. Label ' + cur.lab.name + ', transport index ' + g3(cur.TI) + '.' : '') });
    wb.toolbar.append(...stage.tools('hpdose-t'));
    const tS = TILE('hpdose-t-tile-surf', 'Surface dose rate', { unit: 'mSv/h' }), t1 = TILE('hpdose-t-tile-1m', 'Dose rate at 1 m', { unit: 'mSv/h' }), tTI = TILE('hpdose-t-tile-ti', 'Transport index'), tL = TILE('hpdose-t-tile-label', 'Label category'), tA = TILE('hpdose-t-tile-a', 'Activity as a multiple of A1 or A2');
    wb.strip.set([tL, tTI, tS, t1, tA], { lead: tL });
    const reqBox = h('div', { id: 'hpdose-t-req', class: 'stack' }), aaBox = h('div', { id: 'hpdose-t-aa' }), mixBox = h('div', { id: 'hpdose-t-mix', class: 'stack' }), exBox = h('div', { id: 'hpdose-t-ex', class: 'stack' });
    PANELS(wb, [U().panel('Checks against 49 CFR', reqBox, { id: 'hpdose-t-p-req' }), U().panel('A mixture of nuclides', mixBox, { id: 'hpdose-t-p-mix' }), U().panel('A1 and A2 values, 49 CFR 173.435', aaBox, { id: 'hpdose-t-p-aa', span: 'all' }), U().panel('Packaging exercise', exBox, { id: 'hpdose-t-p-ex', span: 'all' })]);
    const aaRows = Object.keys(AA).map(k => ({ n: k, a1: AA[k][0], a2: AA[k][1], sa: AA[k][2] === null ? 'see 173.435' : AA[k][2], f: AA[k][3] || '' }));
    aaBox.appendChild(TABLE({ id: 'hpdose-t-aatab', sortable: true, columns: [{ key: 'n', label: 'Nuclide' }, { key: 'a1', label: 'A1 (TBq)', num: true, format: g3 }, { key: 'a2', label: 'A2 (TBq)', num: true, format: g3 }, { key: 'sa', label: 'Specific activity (TBq/g)', num: true, format: v => (typeof v === 'number' ? g3(v) : v) }, { key: 'f', label: 'Notes' }], rows: aaRows }));
    aaBox.appendChild(h('p', { class: 'hpdose-note', text: 'Notes: a, the values include daughters with half-lives under 10 days; c, the activity of Ir-192 in special form may be found from a dose-rate measurement; i, A2 for Mo-99 is 0.74 TBq for domestic use. A selection of nuclides, not the whole table.' }));
    // the mixture's boxes are built once; the answer is drawn again under them, so the focus stays in a box
    const mixOut = h('div', { id: 'hpdose-t-mixout', class: 'stack' });
    mixBox.append(...st.mix.map((m, i) => h('div', { class: 'hpdose-two' }, SELECT('hpdose-t-mixn' + i, 'Nuclide ' + (i + 1), [['', '(none)']].concat(Object.keys(AA).map(k => [k, k])), m[0], v => { m[0] = v; mixture(); }), N('hpdose-t-mixa' + i, 'Activity of nuclide ' + (i + 1) + ' (TBq)', m[1], { min: 0, max: 1e4, step: 0.01, onChange: v => { m[1] = v; mixture(); } }))), mixOut);
    function mixture() {
      BL.clear(mixOut);
      const list = st.mix.filter(m => m[0] && m[1] > 0), tot = list.reduce((a, m) => a + m[1], 0);
      if (!list.length) { mixOut.appendChild(h('p', { class: 'hpdose-note', text: 'Enter at least one nuclide with an activity.' })); return; }
      const a2m = mixA2(list.map(m => [m[1] / tot, AA[m[0]][1]])), sumFrac = list.reduce((a, m) => a + m[1] / AA[m[0]][1], 0), a1m = mixA2(list.map(m => [m[1] / tot, AA[m[0]][0]]));
      mixOut.appendChild(h('p', { class: 'hpdose-note', id: 'hpdose-t-mixres', text: 'Total ' + g3(tot) + ' TBq. A2 of the mixture (normal form) = ' + g3(a2m) + ' TBq, so the contents are ' + g3(tot / a2m) + ' times A2 (the sum of the individual ratios activity ÷ A2 is ' + g3(sumFrac) + ', the same number). A1 of the mixture (special form) = ' + g3(a1m) + ' TBq. A Type A package is allowed while the ratio is 1 or less.' }));
      mixOut.appendChild(callout(sumFrac <= 1 ? 'good' : 'warn', sumFrac <= 1 ? 'Within the Type A limit for normal form.' : 'Above the Type A limit for normal form: Type B or a split into packages.'));
    }
    function update() {
      const r = packageRates(st.nuc, st.act, st.a, { mat: st.mat, cm: st.cm }, st.buildup, st.useTab ? undefined : st.conv), TI = transportIndex(r.oneM), lab = labelCategory(TI, r.surface), A = aOf(st.nuc, st.form), ratio = st.act / A;
      cur = { r: r, TI: TI, lab: lab, ratio: ratio };
      tS.update({ value: r.surface, sub: 'bare: ' + g3(r.bare) + ' mSv/h' }); t1.update({ value: r.oneM });
      tTI.update({ value: TI, sub: lab.exclusive ? 'exclusive use' : '' });
      tL.update({ value: lab.name, sub: lab.forbidden ? 'surface rate above 10 mSv/h: not allowed' : lab.byTI !== lab.bySurf ? 'set by the ' + (lab.byTI > lab.bySurf ? 'transport index' : 'surface rate') : 'TI and surface rate agree' });
      tA.update({ value: ratio, sub: ratio <= 1 ? 'Type A is allowed' : 'Type B is needed' });
      BL.clear(reqBox);
      const chk = (ok, text) => h('li', { class: ok ? 'hpdose-ok' : 'hpdose-bad', text: (ok ? 'Pass: ' : 'Fail: ') + text });
      reqBox.appendChild(h('ul', { id: 'hpdose-t-reqlist', class: 'hpdose-note' }, chk(r.surface <= 2, 'surface dose rate ' + g3(r.surface) + ' mSv/h against 2 mSv/h for a normal shipment (173.441(a))'), chk(TI <= 10, 'transport index ' + g3(TI) + ' against 10 (173.441(a))'), chk(!lab.forbidden, 'surface rate not above 10 mSv/h even under exclusive use (173.441(b))'), chk(ratio <= 1, 'activity ' + g3(st.act) + ' TBq against ' + g3(A) + ' TBq (' + (st.form === 'special' ? 'A1, special form' : 'A2, normal form') + ') for a Type A package (173.431)'), chk(r.surface <= 0.005, 'surface rate not above 0.005 mSv/h, a necessary condition of an excepted limited-quantity package (173.421(b); check the separate activity limits as well)')));
      reqBox.appendChild(h('p', { class: 'hpdose-note', text: 'A “Fail” for the 2 mSv/h and TI 10 limits means the shipment needs exclusive use with the extra controls of 173.441(b), not that it cannot travel.' }));
      if (st.cm > st.a) reqBox.appendChild(callout('warn', 'The shield is ' + g3(st.cm) + ' cm thick and the box is only ' + g3(st.a) + ' cm from its centre to its side, so this package cannot be built. The picture shows the shield as far as the box goes; the dose rates use the whole thickness.', 'The shield does not fit'));
      const wait = live.arg === 'tex' && !exIn();        // the exercise is waiting: say so, the picture is of another package
      wb.status(wait ? 'Case ' + st.seed + ' waits below, under Packaging exercise. The picture still shows the ' + st.nuc + ' package of Set up.' : 'Label ' + lab.name + (lab.forbidden ? '.' : lab.exclusive ? ', exclusive use only.' : ', transport index ' + g3(TI) + '.'), { chip: lab.forbidden ? { text: 'Not allowed to travel', kind: 'bad' } : ratio > 1 ? { text: 'Type B package', kind: 'warn' } : null });
      stage.redraw(); mixture(); exSay();
    }
    function draw(c, s) {
      if (!cur) return;
      const a = st.a, ink = BL.css('--screen-ink'), dim = BL.css('--screen-dim');
      s.setWorld({ x0: -a - 12, x1: a + 110, y0: -a - 24, y1: a + 24 });
      const P = (x, y) => s.toScreen(x, y), tl = P(-a, a), br = P(a, -a), sh = Math.min(a, Math.max(0.5, st.cm)), stl = P(-sh, sh), sbr = P(sh, -sh);
      c.save(); c.fillStyle = BL.ui.mat('plastic'); c.fillRect(tl[0], tl[1], br[0] - tl[0], br[1] - tl[1]);
      if (st.cm > 0) { c.fillStyle = BL.ui.mat(st.mat === 'iron' ? 'iron' : st.mat); c.fillRect(stl[0], stl[1], sbr[0] - stl[0], sbr[1] - stl[1]); }
      c.strokeStyle = ink; c.lineWidth = 2; c.strokeRect(tl[0], tl[1], br[0] - tl[0], br[1] - tl[1]);
      const o = P(0, 0); c.fillStyle = BL.css('--lamp') || '#f4b860'; c.beginPath(); c.arc(o[0], o[1], 5, 0, 6.2832); c.fill(); c.restore();
      const narrow = s.w < 560;
      s.text('source', o[0], o[1] - 12, { align: 'center' });
      // what the two colours are: the shield's name above it, inside the box where that leaves room, and the box's name under it
      const mid = (t, y) => { const w = s.textWidth(t); s.text(t, Math.max(4, o[0] - w / 2), y); return w; };
      if (st.cm > 0) {
        const t = MATNAME[st.mat].toLowerCase() + ', ' + g3(st.cm) + ' cm', inside = stl[1] - tl[1] >= BL.ui.px(22) && s.textWidth(t) < br[0] - tl[0] - 12;
        mid(t, inside ? stl[1] - BL.ui.px(6) : tl[1] - BL.ui.px(8));
      }
      mid('box', br[1] + BL.ui.px(18));
      const pS = P(a, 0), p1 = P(a + 100, 0);
      c.save(); c.fillStyle = ink; for (const p of [pS, p1]) { c.beginPath(); c.arc(p[0], p[1], 4, 0, 6.2832); c.fill(); } c.restore();
      const row = o[1] + BL.ui.px(22);
      s.dim(o[0], row, pS[0], row, g3(a) + ' cm', { offset: 0 });
      s.dim(pS[0], row, p1[0], row, '100 cm', { offset: 0 });
      s.text(narrow ? 'surface' : g3(cur.r.surface) + ' mSv/h at the surface', pS[0] + 8, pS[1] - BL.ui.px(26), { mono: !narrow });
      s.text(narrow ? '1 m' : g3(cur.r.oneM) + ' mSv/h at 1 m', p1[0], p1[1] - 12, { mono: !narrow, align: 'right' });
      // the package's own label, in the colours the regulation gives it: they are the drawing, so they are not tokens
      const LABEL = { 1: '#f2f2f2', 2: '#f3d32a', 3: '#f3a81a', ink: '#111' }, t1 = 'RADIOACTIVE ' + cur.lab.name, t2 = 'TI ' + g3(cur.TI) + '   ' + g3(st.act) + ' TBq';
      const f1 = BL.ui.px(14), f2 = BL.ui.px(12), font1 = '600 ' + f1 + 'px ' + (BL.css('--font-d') || 'sans-serif'), font2 = '500 ' + f2 + 'px ' + (BL.css('--font-m') || 'monospace');
      c.save(); c.font = font1; let w = c.measureText(t1).width; c.font = font2; w = Math.min(s.w - 24, Math.max(w, c.measureText(t2).width) + 24);
      const hh = f1 + f2 + 22, x0 = s.w - w - 12, y0 = 12;
      c.fillStyle = LABEL[cur.lab.cat]; c.strokeStyle = LABEL.ink; c.lineWidth = 2; c.fillRect(x0, y0, w, hh); c.strokeRect(x0, y0, w, hh);
      c.fillStyle = LABEL.ink; c.textAlign = 'center'; c.font = font1; c.fillText(t1, x0 + w / 2, y0 + 7 + f1); c.font = font2; c.fillText(t2, x0 + w / 2, y0 + 13 + f1 + f2); c.restore();
      s.fonts.push(f1, f2);
    }
    // ---- the exercise
    let ex = { c: transportCase(st.seed), seed: st.seed };
    const seedN = N('hpdose-t-ex-seed', 'Case number', st.seed, { min: 1, max: 99999, step: 1, onChange: v => newCase(Math.round(v)) }), exCase = h('div', { id: 'hpdose-t-ex-case', class: 'stack' });
    exBox.append(h('p', { class: 'hpdose-note', text: 'You are preparing a shipment. Load the case into the calculator, read the dose rates, then answer. Cases come from a numbered seed, so a number gives the same case again.' }),
      h('div', { class: 'row hpdose-case' }, seedN, BTN('hpdose-t-ex-new', 'New case', () => { newCase(Math.floor(1 + Math.random() * 9999)); BL.ui.announce('Case ' + st.seed + '. ' + T0('hpdose-t-ex-text')); })), exCase);
    const T0 = id => { const e = BL.$(id); return e ? e.textContent : ''; };
    // the calculator's settings for a case; whether it holds the case now; and the line beside "Load this case"
    const exSet = c => ({ nuc: c.nuc, act: c.act, form: c.form, a: c.a, mat: c.mat, cm: c.cm, buildup: true, useTab: true });
    function exIn() { const v = exSet(transportCase(st.seed)); return Object.keys(v).every(k => st[k] === v[k]); }
    function exSay() {
      const row = BL.$('hpdose-t-ex-in'), t = BL.$('hpdose-t-ex-in-text'); if (!row || !t || !cur) return;
      row.hidden = !exIn(); t.textContent = row.hidden ? '' : 'Loaded. Dose rate at 1 m: ' + g3(cur.r.oneM) + ' mSv/h; at the surface: ' + g3(cur.r.surface) + ' mSv/h.';
    }
    function newCase(seed) { ex = { c: transportCase(seed), seed: seed }; st.seed = seed; seedN.set(seed); drawEx(); update(); }
    function drawEx() {
      BL.clear(exCase);
      const c = ex.c, ans = transportAnswer(c, true, CONV);   // CONV is undefined: per-line coefficients, as in the calculator
      exCase.appendChild(h('p', { id: 'hpdose-t-ex-text', class: 'prose', text: g3(c.act) + ' TBq of ' + c.nuc + ' as ' + (c.form === 'special' ? 'special form material' : 'normal form material') + ' sits at the centre of a box of half-width ' + c.a + ' cm, inside a ' + c.cm + ' cm thickness of ' + MATNAME[c.mat].toLowerCase() + '. What are the transport index and label, and is a Type A package allowed?' }));
      exCase.append(BTN('hpdose-t-ex-load', 'Load this case into the calculator', () => {
        const v = exSet(c); Object.assign(st, v); for (const k of Object.keys(v)) ctl[k].set(v[k]); update();
        BL.ui.announce(T0('hpdose-t-ex-in-text'));
      }), h('div', { class: 'row', id: 'hpdose-t-ex-in', hidden: true }, h('p', { class: 'hpdose-note', id: 'hpdose-t-ex-in-text' }), BTN('hpdose-t-ex-pic', 'Show the picture', () => { try { wb.stageEl.scrollIntoView({ block: 'nearest' }); cv.focus({ preventScroll: true }); } catch (e) { /* the page can still be scrolled */ } }, { kind: 'quiet', size: 'small' })));
      const A = st.ex[ex.seed] || (st.ex[ex.seed] = { ti: null, lab: '', typeA: '', excl: '', tries: 0, done: false });      // kept with the page
      const fb = h('div', { id: 'hpdose-t-ex-fb', class: 'stack' });
      exCase.appendChild(h('div', { class: 'hpdose-q' }, N('hpdose-t-ex-ti', 'Transport index', A.ti, { min: 0, max: 100000, step: 0.1, empty: true, onChange: v => { A.ti = v; } }),
        SEG('hpdose-t-ex-lab', 'Label category', [['WHITE-I', 'WHITE-I'], ['YELLOW-II', 'YELLOW-II'], ['YELLOW-III', 'YELLOW-III']], A.lab, v => { A.lab = v; }),
        SEG('hpdose-t-ex-typea', 'Type A package allowed on activity?', [['yes', 'Yes'], ['no', 'No, Type B']], A.typeA, v => { A.typeA = v; }),
        SEG('hpdose-t-ex-excl', 'Exclusive use needed?', [['yes', 'Yes'], ['no', 'No']], A.excl, v => { A.excl = v; })));
      // marks what has been answered; a question left open says so and keeps its answer to itself
      function mark() {
        BL.clear(fb);
        const hasTI = A.ti !== null && A.ti !== undefined, okTI = hasTI && Math.abs(A.ti - ans.TI) <= Math.max(0.15, 0.05 * ans.TI), okL = A.lab === ans.label.name, okA = A.typeA === (ans.typeA ? 'yes' : 'no'), okE = A.excl === (ans.label.exclusive ? 'yes' : 'no');
        const line = (given, ok, what, t) => h('li', { class: given && ok ? 'hpdose-ok' : 'hpdose-bad', text: given ? (ok ? 'Correct. ' : 'Not quite. ') + t : what + ': no answer given.' });
        fb.appendChild(h('ul', { class: 'hpdose-note' }, line(hasTI, okTI, 'Transport index', 'The transport index is ' + g3(ans.TI) + ' (' + g3(ans.rates.oneM) + ' mSv/h at 1 m, times 100, rounded up to a tenth).'), line(A.lab, okL, 'Label category', 'The label is ' + ans.label.name + ' (surface ' + g3(ans.rates.surface) + ' mSv/h gives category ' + ans.label.bySurf + ', the TI gives ' + ans.label.byTI + '; the higher applies).'), line(A.typeA, okA, 'Type A package', 'The activity is ' + g3(ans.ratio) + ' times ' + (c.form === 'special' ? 'A1' : 'A2') + ' (' + g3(ans.A) + ' TBq), so ' + (ans.typeA ? 'Type A is allowed' : 'Type B is needed') + '.'), line(A.excl, okE, 'Exclusive use', ans.label.exclusive ? 'The TI is above 10 or the surface rate above 2 mSv/h, so exclusive use is needed.' : 'The TI is not above 10 and the surface rate is not above 2 mSv/h, so a normal shipment will do.')));
        if (ans.label.forbidden && hasTI && A.lab && A.typeA && A.excl) fb.appendChild(callout('bad', 'The surface rate is above 10 mSv/h: this package cannot be shipped at all and needs more shielding.'));
        return okTI && okL ? 1 + (okA && okE ? 1 : 0) + (okA && okE && A.tries === 1 ? 1 : 0) : 0;
      }
      exCase.appendChild(BTN('hpdose-t-ex-check', 'Check my answers', () => {
        const any = A.ti !== null || A.lab || A.typeA || A.excl;
        if (any) { A.tries++; A.done = true; }
        const stars = mark();
        if (stars) W3.done('hpdose-package', { stars: stars, value: A.tries, unit: A.tries === 1 ? 'check' : 'checks' });
        BL.ui.announce(fb.textContent);
      }, { kind: 'primary' }));
      exCase.appendChild(fb);
      if (A.done) mark();
      exSay();
    }
    API.live.transport = { st: st, update: update, newCase: newCase };
    update(); drawEx();
  }

  // ================================================================ 4. emergencies: a lost or damaged source
  const GUIDE = { '50': ['5 rem (50 mSv): all occupational exposures', 50], '100': ['10 rem (100 mSv): protecting critical infrastructure', 100], '250': ['25 rem (250 mSv): lifesaving or protecting large populations', 250], custom: ['Your own organisation’s limit', null] };
  const SITES = [['House on Maple Street', -28, 14], ['Primary school', -48, -34], ['Corner shop', 62, 20], ['Medical clinic', 12, -85], ['Farm house', -110, 62]];
  const TL0 = '# start (h after the source was exposed), duration (min), x (m), y (m)\n0, 20, -60, 10\n1, 45, -30, 12\n3, 30, -15, 8\n5, 60, -60, 10\n';
  const EM0 = { nuc: 'Ir-192', A: 1800, x: 0, y: 0, shield: { on: false, mat: 'lead', cm: 2 }, wall: { on: false, mat: 'concrete', cm: 20, d: 15, half: 8 }, buildup: true, L: 150, px: -20, py: 8,
    resp: { guide: '50', custom: 20, d0: 100, d: 10, tmin: 15, v: 1.2, work: 3 }, pub: { shelter: 0.5, delay: 2, guide: 10 }, tl: TL0, tlSigma: 2, fit: { bg: 0.5, rel: 8, fitBg: false, nuc: 'Ir-192' } };
  const PE = {
    eloss: { title: 'A lost radiography source on open ground', st: {} },
    eshield: { title: 'The same source in a lead pig, behind a wall', st: { shield: { on: true, mat: 'lead', cm: 2 }, wall: { on: true, mat: 'concrete', cm: 20, d: 15, half: 8 } } },
    ereact: { title: 'Plan a responder’s approach and stay', st: { nuc: 'Cs-137', A: 500, resp: { guide: '50', custom: 20, d0: 120, d: 4, tmin: 20, v: 1.2, work: 2 }, px: -4, py: 0 } },
    epublic: { title: 'Protective actions for the public', st: { nuc: 'Ir-192', A: 3000 } },
    etl: { title: 'Dose reconstruction from a timeline', st: { nuc: 'Ir-192', A: 1800, tl: TL0 } },
    eloc: { title: 'Locate the source from survey readings', st: { fit: { bg: 0.5, rel: 8, fitBg: false, nuc: 'Ir-192' }, sample: true } },
  };
  const SURVEY = { x: 37, y: -22, nuc: 'Ir-192', A_GBq: 1800 };
  function surveyText() {
    const k = gammaK(SURVEY.nuc) * SURVEY.A_GBq * 1e3 * effConv(SURVEY.nuc) / 1000, d = surveyData(SURVEY.x, SURVEY.y, k, 0.0005, 0.08, 4);
    return 'x (m)\ty (m)\tDose rate (µSv/h)\n' + d.map(r => r.x + '\t' + r.y + '\t' + (r.v * 1000).toPrecision(4)).join('\n') + '\n';
  }
  function parseTimeline(text) {
    const out = [], bad = [];
    String(text).split(/\r?\n/).forEach((ln, i) => {
      const t = ln.trim(); if (!t || t[0] === '#') return;
      const p = t.split(/[\s,;]+/).map(Number);
      if (p.length >= 4 && p.slice(0, 4).every(isFinite) && p[1] > 0 && p[0] >= 0) out.push({ t0: p[0], min: p[1], x: p[2], y: p[3] }); else bad.push(i + 1);
    });
    return { segs: out, bad: bad };
  }
  API.parseTimeline = parseTimeline; API.surveyText = surveyText;

  function mountEmerg(body, pre) {
    let readings = null, fitRes = null;
    const wb = FRAME('hpdose-em', 'emerg', { purpose: 'See the dose-rate contours round a point source, with and without shielding, plan responder time and distance against a dose guidance, decide protective actions, reconstruct a dose, and locate a source from readings.',
      limits: 'Layered shields are approximate. For two layers with lead or tungsten inside a lighter material, a single forward scatter estimates the energy spectrum entering the outer layer. More complex stacks use the original build-up approximation. A point source with inverse-square falloff and attenuation through a uniform shield or wall, with the published build-up factors for a point source in a large block (ANS-6.4.3, in NUREG/CR-5740) or, with build-up off, as a narrow beam that loses every scattered photon; the factors are lowered for the air outside steel or concrete, which sends no scatter back. Close behind a concrete wall of 20 cm the result is then right to a quarter too high, far behind it up to 1.7 times too high; no scatter from the ground or air, no skyshine, and only the photon lines that were read (for Cs-137 the 662 keV line without the x-rays of barium, which add about 2 % at a bare source). The strength comes from the source activity and an air-kerma rate constant computed here from those lines; the conversion from air kerma to ambient dose equivalent uses the ICRP Publication 74 coefficient for each photon line, as reproduced in the Chinese standard GBZ/T 144-2002 (two of its values checked against the Japan Radioisotope Association sheet of 2019): the conversion uses the rounded values in that standard. Behind a shield each photon line is attenuated and given its own coefficient, so the effective coefficient falls where lead or tungsten hardens the spectrum. Scattered photons carry the coefficient of the line they came from, which makes the rate behind concrete or steel up to a tenth too low. It is the ambient dose equivalent for a point in free air, not a personal or organ dose. Guidance values are US ones: emergency worker guidelines, Table 3-1, and the public protective action guide, Table 2-1, of the EPA PAG Manual (EPA-400/R-17/001, January 2017). The shelter factor and the evacuation delay are teaching values.',
      about: [h('p', { html: 'The dose rate at distance r from a bare point source is its strength divided by r<sup>2</sup>. A shield multiplies it by the transmission of the photon spectrum, calculated line by line from the NIST attenuation data of this program and weighted by each line’s share of the air kerma. A wall is a segment: points whose line of sight from the source crosses it are attenuated along the slanting path through it, and the others are not, which makes the shadow.' }),
        h('p', { html: 'EPA PAG Manual, Table 3-1: 5 rem (50 mSv) for all occupational exposures when all reasonably achievable actions have been taken; 10 rem (100 mSv) to protect critical infrastructure and 25 rem (250 mSv) for lifesaving or protecting large populations, where exceeding 5 rem is unavoidable, monitoring is available and the person is informed of the risks. Table 2-1: sheltering or evacuation of the public is justified when the projected dose is 1 rem (10 mSv) over four days; the range of the guide is 1 to 5 rem. The projected dose is the external dose plus the committed dose from inhaled material (only the external part is calculated here).' })] });
    body.appendChild(wb.root);
    const st = settings(wb, 'emerg', () => { const s = Object.assign(clone(EM0), pre ? clone(pre.st) : {}); for (const k of ['shield', 'wall', 'resp', 'pub', 'fit']) s[k] = Object.assign({}, EM0[k], s[k]); s.choice = {}; return s; });
    const upd = () => update();
    wb.rail.appendChild(GROUP('Source', [SELECT('hpdose-e-nuc', 'Radionuclide', DOSE_NUC.filter(k => k !== 'I-125').map(k => [k, k]), st.nuc, v => { st.nuc = v; upd(); }),
      SL('hpdose-e-act', 'Activity (GBq)', st.A, { min: 0.1, max: 1e5, log: true, unit: 'GBq', onChange: v => { st.A = v; upd(); } }),
      h('div', { class: 'hpdose-two' }, N('hpdose-e-sx', 'Source x (m)', st.x, { min: -500, max: 500, step: 1, onChange: v => { st.x = v; upd(); } }), N('hpdose-e-sy', 'Source y (m)', st.y, { min: -500, max: 500, step: 1, onChange: v => { st.y = v; upd(); } })),
      SL('hpdose-e-l', 'Half-width of the map (m)', st.L, { min: 20, max: 600, step: 10, unit: 'm', onChange: v => { st.L = v; upd(); } })], true));
    wb.rail.appendChild(GROUP('Shielding', [TOG('hpdose-e-sh', 'Source in a shield (a pig or a container)', st.shield.on, v => { st.shield.on = v; upd(); }), SELECT('hpdose-e-shm', 'Shield material', ['lead', 'iron', 'concrete', 'tungsten'].map(k => [k, MATNAME[k]]), st.shield.mat, v => { st.shield.mat = v; upd(); }),
      N('hpdose-e-shc', 'Shield thickness (cm)', st.shield.cm, { min: 0, max: 50, step: 0.5, onChange: v => { st.shield.cm = v; upd(); } }),
      TOG('hpdose-e-wall', 'A wall east of the source', st.wall.on, v => { st.wall.on = v; upd(); }), N('hpdose-e-wc', 'Concrete wall thickness (cm)', st.wall.cm, { min: 0, max: 200, step: 5, onChange: v => { st.wall.cm = v; upd(); } }),
      h('div', { class: 'hpdose-two' }, N('hpdose-e-wd', 'Wall distance (m)', st.wall.d, { min: 1, max: 300, step: 1, onChange: v => { st.wall.d = v; upd(); } }), N('hpdose-e-wh', 'Wall half-length (m)', st.wall.half, { min: 1, max: 300, step: 1, onChange: v => { st.wall.half = v; upd(); } })),
      TOG('hpdose-e-bu', 'Build-up: scatter in the shield (published factors)', st.buildup, v => { st.buildup = v; upd(); })]));
    const pxN = N('hpdose-e-px', 'Responder x (m)', st.px, { min: -1000, max: 1000, step: 1, onChange: v => { st.px = v; placed(); } }), pyN = N('hpdose-e-py', 'Responder y (m)', st.py, { min: -1000, max: 1000, step: 1, onChange: v => { st.py = v; placed(); } });
    wb.rail.appendChild(GROUP('Responder', [h('div', { class: 'hpdose-two' }, pxN, pyN), SELECT('hpdose-e-guide', 'Dose guidance (EPA PAG Manual, Table 3-1)', Object.keys(GUIDE).map(k => [k, GUIDE[k][0]]), st.resp.guide, v => { st.resp.guide = v; upd(); }),
      N('hpdose-e-custom', 'Your own limit (mSv)', st.resp.custom, { min: 0.01, max: 1000, step: 1, onChange: v => { st.resp.custom = v; upd(); } }),
      h('div', { class: 'hpdose-two' }, N('hpdose-e-d0', 'Start walking from (m)', st.resp.d0, { min: 1, max: 1000, step: 5, onChange: v => { st.resp.d0 = v; upd(); } }), N('hpdose-e-d', 'Working distance (m)', st.resp.d, { min: 0.1, max: 1000, step: 0.5, onChange: v => { st.resp.d = v; upd(); } })),
      h('div', { class: 'hpdose-two' }, N('hpdose-e-tmin', 'Time at the working distance (min)', st.resp.tmin, { min: 0, max: 600, step: 1, onChange: v => { st.resp.tmin = v; upd(); } }), N('hpdose-e-v', 'Walking speed (m/s)', st.resp.v, { min: 0.2, max: 6, step: 0.1, onChange: v => { st.resp.v = v; upd(); } })),
      N('hpdose-e-work', 'Total work needed at that distance (person-hours)', st.resp.work, { min: 0, max: 1000, step: 0.5, onChange: v => { st.resp.work = v; upd(); } })]));
    wb.rail.appendChild(GROUP('Public', [N('hpdose-e-shf', 'Shelter factor (dose with sheltering ÷ without; teaching value)', st.pub.shelter, { min: 0.05, max: 1, step: 0.05, onChange: v => { st.pub.shelter = v; upd(); } }), N('hpdose-e-delay', 'Time to evacuate (h; teaching value)', st.pub.delay, { min: 0.1, max: 48, step: 0.5, onChange: v => { st.pub.delay = v; upd(); } }),
      N('hpdose-e-pguide', 'Projected dose guide over four days (mSv)', st.pub.guide, { min: 1, max: 100, step: 1, onChange: v => { st.pub.guide = v; upd(); } })]));
    // the stage: the map, and the time to the guidance against distance beside it. The responder is placed by a click or a tap,
    // a drag with the mouse or a pen, or the arrow keys (or the two boxes in Responder); the trace of the curve stands on the map at the same distance west
    const cv = h('canvas', { id: 'hpdose-e-canvas' }), stayBox = h('div', { id: 'hpdose-e-staybox' });
    let rateF = null, grid = null, key = '';
    const cmap = U().colormap('dose');
    const place = (x, y) => { st.px = Math.max(-1000, Math.min(1000, Math.round(x * 10) / 10)); st.py = Math.max(-1000, Math.min(1000, Math.round(y * 10) / 10)); pxN.set(st.px); pyN.set(st.py); placed(); return true; };
    const ARROW = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
    const far = () => Math.max(0.05, Math.hypot(st.px - st.x, st.py - st.y));
    const stayChart = addChart(stayBox, { fill: true, screen: true });
    const pics = pictures(wb, { chart: stayChart, datum: r => {
      const o = stage.toScreen(st.x, st.y), p = stage.toScreen(st.x - r.x, st.y);
      return p[0] < 0 ? null : { canvas: cv, line: [o[0], o[1], p[0], p[1]], ring: p, tag: g3(r.x) + ' m' };
    } });
    pics.set([{ id: 'map', title: 'Map', el: cv }, { id: 'stay', title: 'Stay time', el: stayBox }]);
    // a finger that moves is scrolling the page: it places the responder only by a tap, when it lifts where it came down
    let tap = null;
    const point = (kind, w, ev, p) => {
      if (kind !== 'down' && kind !== 'move' && kind !== 'up') return false;
      if (ev && ev.pointerType === 'touch') {
        if (kind === 'down') tap = p.slice();
        else if (kind === 'move') { if (tap && Math.hypot(p[0] - tap[0], p[1] - tap[1]) > 8) tap = null; }
        else { const t = tap; tap = null; if (t && ev.type === 'pointerup' && Math.hypot(p[0] - t[0], p[1] - t[1]) <= 8) place(w[0], w[1]); }
        return true;
      }
      return kind === 'up' ? false : place(w[0], w[1]);
    };
    // where the map is narrow for its text the colour bar gives way: each contour carries its value
    const slim = () => (cv.clientWidth || 640) < BL.ui.px(300);
    const stage = addStage(cv, { world: { x0: -150, x1: 150, y0: -150, y1: 150 }, yUp: true, pad: { get l() { return BL.ui.px(44); }, get r() { return BL.ui.px(slim() ? 14 : 68); }, get t() { return BL.ui.px(26); }, get b() { return BL.ui.px(40); } }, aspect: 1.2, minH: 240, maxH: 760, draw: draw,
      label: 'Map of dose-rate contours round the source', keys: 'Click or tap to place the responder, drag with a mouse or a pen, or use the arrow keys, 1 m a step and 10 m with Shift. Plus and minus zoom.',
      describe: () => (rateF ? 'Responder at x ' + g3(st.px) + ' m, y ' + g3(st.py) + ' m, ' + g3(far()) + ' m from the source: ' + g3(rateF(st.px, st.py)) + ' mSv/h. ' + g3(rateF(st.x + 1, st.y)) + ' mSv/h at 1 m; 0.1 mSv/h reaches ' + g3(westDist(rateF, 0.1)) + ' m.' : ''),
      onKey: ev => { const d = ARROW[ev.key]; if (!d || ev.ctrlKey || ev.metaKey || ev.altKey) return false; const k = ev.shiftKey ? 10 : 1; return place(st.px + k * d[0], st.py + k * d[1]); },
      onPointer: point });
    wb.toolbar.append(...stage.tools('hpdose-e'));
    const tH = TILE('hpdose-e-tile-1m', 'Dose rate at 1 m', { unit: 'mSv/h' }), tD1 = TILE('hpdose-e-tile-d1', 'Distance to 0.1 mSv/h', { unit: 'm' }), tD2 = TILE('hpdose-e-tile-d2', 'Distance to 0.01 mSv/h', { unit: 'm' }), tR = TILE('hpdose-e-tile-resp', 'Dose rate at the responder', { unit: 'mSv/h' }), tS = TILE('hpdose-e-tile-stay', 'Time to reach the guidance there', { unit: 'min' });
    wb.strip.set([tS, tR, tH, tD1, tD2], { lead: tS });
    const respBox = h('div', { id: 'hpdose-e-resp', class: 'stack' });
    const pubBox = h('div', { id: 'hpdose-e-pub', class: 'stack' }), tlBox = h('div', { id: 'hpdose-e-tl', class: 'stack' }), fitBox = h('div', { id: 'hpdose-e-locate', class: 'stack' });
    const pcEm = W3.predict({ id: 'hpdose-pred-rate20', prompt: 'What is the dose rate, in mSv per hour, 20 m from the source on the open side (the source and shielding set on this page)?', unit: 'mSv/h', relative: true, tolerance: 0.25, format: v => g3(v) },
      () => (rateF ? rateF(st.x - 20, st.y) : NaN), () => { W3.step('hpdose-responder', 0); });
    PANELS(wb, [U().panel('Time and distance for a responder', respBox, { id: 'hpdose-e-p-resp', span: 'all' }), U().panel('Protective actions for the public', pubBox, { id: 'hpdose-e-p-pub', span: 'all' }), U().panel('Dose reconstruction from a timeline', tlBox, { id: 'hpdose-e-p-tl' }), U().panel('Locate a source from your readings', fitBox, { id: 'hpdose-e-p-fit', span: 'all' })]);
    if (pcEm) wb.predictSlot(pcEm);

    const src = () => ({ nuc: st.nuc, A: st.A, x: st.x, y: st.y, shield: st.shield, wall: st.wall, buildup: st.buildup });
    const guideMSv = () => (st.resp.guide === 'custom' ? st.resp.custom : GUIDE[st.resp.guide][1]);
    function westDist(rate, level) { let lo = 0.05, hi = 1e6; for (let i = 0; i < 80; i++) { const m = Math.sqrt(lo * hi); if (rate(st.x - m, st.y) > level) lo = m; else hi = m; } return lo; }
    function update() {
      const s0 = src(); rateF = makeRate(s0);
      const k = st.L + '|' + JSON.stringify(s0); if (k !== key) { key = k; grid = rateGrid(rateF, st.L, 81); }
      const r1 = rateF(st.x + 1, st.y);
      tH.update({ value: r1 });
      tD1.update({ value: westDist(rateF, 0.1) }); tD2.update({ value: westDist(rateF, 0.01) });
      placed(); respPanel(); pubPanel(); tlPanel(); fitPanel();
    }
    // what follows the responder's place alone: two read-outs, the status line and the picture
    function placed() {
      if (!rateF) return;
      const dr = far(), rr = rateF(st.px, st.py), G = guideMSv();
      const min = rr > 0 ? G / rr * 60 : Infinity, long = !isFinite(min) || min < 120 ? '' : 'about ' + (min < 2880 ? g3(min / 60) + ' h' : g3(min / 1440) + ' days') + '; ';      // thousands of minutes say little
      tR.update({ value: rr, sub: g3(dr) + ' m from the source' }); tS.update({ value: min, sub: long + 'guidance ' + g3(G) + ' mSv' });
      wb.status(readings && fitRes ? 'Fitted source at x ' + g3(fitRes.x) + ' m, y ' + g3(fitRes.y) + ' m. The contours belong to the source in Set up.' : 'Responder ' + g3(dr) + ' m from the source: ' + g3(rr) + ' mSv/h.');
      stage.redraw();
    }
    function draw(c, s) {
      if (!grid) return;
      const L = st.L; s.setWorld({ x0: -L, x1: L, y0: -L, y1: L });
      s.image(grid, cmap, { min: -3, max: 3, alpha: t => Math.min(0.92, 0.12 + t * 1.5) });
      const levels = [-2, -1, 0, 1, 2];
      s.isolines(grid, levels, { color: lv => cmap.css(Math.min(1, 0.55 + (lv + 3) / 14)), width: 1.3 });
      let ds = BL.ui.nice(2 * L / 5); while (ds < L && s.len(ds) < s.textWidth('-' + L, { mono: true }) + 12) ds = Math.min(L, 2 * ds);       // the ticks stay apart on a phone and at large text
      s.axis({ edge: 'bottom', from: -L, to: L, at: -L, step: ds }); s.axis({ edge: 'left', from: -L, to: L, at: -L, step: ds });
      const c0 = s.toScreen(-L, -L), c1 = s.toScreen(L, L), dim = BL.css('--screen-dim');
      s.text('x (m)', c1[0], c0[1] + BL.ui.px(35), { align: 'right', color: dim, halo: false }); s.text('y (m)', c0[0], c1[1] - BL.ui.px(11), { align: 'center', color: dim, halo: false });
      // the value of each contour stands on it, on the side away from the wall, at the first bearing where it meets nothing drawn there
      const taken = [], fh = BL.ui.px(12), box = (x, y, w) => taken.push([x - 5, y - fh, w + 10, fh + 4]), free = (x, y, w) => x > c0[0] && x + w < c1[0] && y - fh > c1[1] && y + 4 < c0[1] && !taken.some(b => x < b[0] + b[2] && x + w > b[0] && y - fh < b[1] + b[3] && y + 4 > b[1]);
      const numbers = !(readings && s.w < BL.ui.px(400));       // on a narrow map the readings need the room of the site numbers
      if (numbers) SITES.forEach(q => { const p = s.toScreen(q[1], q[2]); box(p[0] - 5, p[1] + 4, 20); });
      for (const r of readings || []) { const p = s.toScreen(r.x, r.y); taken.push([p[0] - 6, p[1] - 6, 12, 12]); }
      if (fitRes) { const p = s.toScreen(fitRes.x, fitRes.y); taken.push([p[0] - 10, p[1] - 10, 20, 20]); box(p[0] + 10, p[1] + 14, s.textWidth('fitted source')); }
      const o = s.toScreen(st.x, st.y), r = s.toScreen(st.px, st.py), rw = s.textWidth('responder');
      taken.push([o[0] - 12, o[1] - 12, 24, 24]);
      // with a survey on the map there are two sources: the one of Set up is named as well as the fitted one
      const on = 'source as set', ow = s.textWidth(on), name = readings ? [[14, -9], [-14 - ow, -9], [14, fh + 9], [-14 - ow, fh + 9], [-ow / 2, -18], [-ow / 2, fh + 18]].find(d => free(o[0] + d[0], o[1] + d[1], ow)) : null;
      if (name) box(o[0] + name[0], o[1] + name[1], ow);
      const spots = [[9, -7], [-9 - rw, -7], [9, fh + 7], [-9 - rw, fh + 7], [-rw / 2, -12], [-rw / 2, fh + 12], ...[26, 42, 58, 74].flatMap(d => [[9, -d], [-9 - rw, -d], [-rw / 2, -d], [9, fh + d], [-9 - rw, fh + d], [-rw / 2, fh + d]])], spot = spots.find(d => free(r[0] + d[0], r[1] + d[1], rw));
      box(r[0] - 8, r[1] + 6, 16); if (spot) box(r[0] + spot[0], r[1] + spot[1], rw);
      for (const lv of levels.slice().sort((a, b) => a - b)) {
        const m = westDist(rateF, Math.pow(10, lv)), t = g3(Math.pow(10, lv)) + ' mSv/h', w = s.textWidth(t, { mono: true });
        if (s.len(m) < 12) continue;
        for (let k = 0; k < (st.wall.on ? 13 : 26); k++) {
          const a = Math.PI * (1 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) / 13), p = s.toScreen(st.x + m * Math.cos(a), st.y + m * Math.sin(a)), x = p[0] - w / 2, y = p[1] + fh / 2 - 1;
          if (free(x, y, w)) { s.text(t, x, y, { mono: true }); box(x, y, w); break; }
        }
      }
      const pS = s.toScreen(st.x, st.y); c.save(); c.strokeStyle = BL.css('--lamp'); c.fillStyle = BL.css('--lamp'); c.lineWidth = 2; c.beginPath(); c.arc(pS[0], pS[1], 6, 0, 6.2832); c.stroke(); c.beginPath(); c.moveTo(pS[0] - 10, pS[1]); c.lineTo(pS[0] + 10, pS[1]); c.moveTo(pS[0], pS[1] - 10); c.lineTo(pS[0], pS[1] + 10); c.stroke();
      if (st.wall.on) { const a = s.toScreen(st.x + st.wall.d, st.y - st.wall.half), b = s.toScreen(st.x + st.wall.d, st.y + st.wall.half); c.strokeStyle = BL.ui.mat('concrete'); c.lineWidth = 5; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); s.text('wall', b[0] + 6, b[1]); }
      const pR = s.toScreen(st.px, st.py); c.strokeStyle = BL.css('--screen-ink'); c.lineWidth = 2; c.strokeRect(pR[0] - 5, pR[1] - 5, 10, 10); c.restore();
      if (spot) {
        if (spots.indexOf(spot) >= 6) { c.save(); c.strokeStyle = BL.css('--screen-ink'); c.lineWidth = 1; c.beginPath(); c.moveTo(pR[0], pR[1] + (spot[1] > 0 ? 6 : -6)); c.lineTo(pR[0] + Math.max(spot[0], Math.min(spot[0] + rw, 0)), pR[1] + spot[1] + (spot[1] > 0 ? -fh : 4)); c.stroke(); c.restore(); }
        s.text('responder', pR[0] + spot[0], pR[1] + spot[1]);
      }
      if (name) s.text(on, o[0] + name[0], o[1] + name[1]);
      SITES.forEach((q, i) => { const p = s.toScreen(q[1], q[2]); c.save(); c.fillStyle = BL.css('--screen-ink'); c.beginPath(); c.arc(p[0], p[1], 3.5, 0, 6.2832); c.fill(); c.restore(); if (numbers) s.text(String(i + 1), p[0] + 6, p[1] - 5); });
      if (readings) { readings.forEach(r => { const f = Math.max(0, Math.min(1, (Math.log10(Math.max(1e-9, r.v)) + 3) / 6)), p = s.toScreen(r.x, r.y); c.save(); c.fillStyle = cmap.css(f); c.strokeStyle = BL.css('--screen-ink'); c.lineWidth = 1.5; c.beginPath(); c.arc(p[0], p[1], 4.5, 0, 6.2832); c.fill(); c.stroke(); c.restore(); }); }
      if (fitRes) { const p = s.toScreen(fitRes.x, fitRes.y); c.save(); c.strokeStyle = BL.css('--screen-ink'); c.lineWidth = 2; c.setLineDash([4, 3]); c.beginPath(); c.arc(p[0], p[1], Math.max(6, s.len(Math.max(fitRes.sx || 0, fitRes.sy || 0))), 0, 6.2832); c.stroke(); c.setLineDash([]); c.beginPath(); c.moveTo(p[0] - 8, p[1] - 8); c.lineTo(p[0] + 8, p[1] + 8); c.moveTo(p[0] - 8, p[1] + 8); c.lineTo(p[0] + 8, p[1] - 8); c.stroke(); c.restore(); const fw = s.textWidth('fitted source'); s.text('fitted source', p[0] + (p[0] + 10 + fw > c1[0] ? -10 - fw : 10), p[1] + 14); }
      if (slim()) return;
      const bx = s.w - BL.ui.px(54), by = BL.ui.px(26), bh = Math.min(170, s.h - by - BL.ui.px(44));
      s.colorBar(cmap, { x: bx, y: by, h: bh, min: -3, max: 3, ticks: [] }); s.text('mSv/h', bx, by - BL.ui.px(11), { color: BL.css('--screen-dim'), halo: false });
      [-3, -2, -1, 0, 1, 2, 3].forEach(v => s.text(g3(Math.pow(10, v)), bx + 16, by + bh - (v + 3) / 6 * bh, { baseline: 'middle', mono: true, halo: false, color: BL.css('--screen-dim') }));
    }
    // ---- responders
    function respPanel() {
      BL.clear(respBox);
      const G = guideMSv(), R = st.resp, rate = d => rateF(st.x - d, st.y), dd = responderDose(rate, R.d0, R.d, R.v, R.tmin), at = rate(R.d), maxMin = at > 0 ? G / at * 60 : Infinity, people = at > 0 && R.work > 0 ? Math.ceil(R.work * at / G - 1e-9) : 0;
      if (R.tmin >= 45 && dd.total < 1) W3.done('hpdose-responder', { stars: 1 + (R.d <= 15 ? 1 : 0) + (R.tmin >= 60 && R.d <= 20 ? 1 : 0), value: dd.total, unit: 'mSv' });
      respBox.appendChild(TABLE({ id: 'hpdose-e-resptab', columns: [{ key: 'q', label: 'Quantity' }, { key: 'v', label: 'Value', num: true }, { key: 'n', label: 'Note' }], rows: [
        { q: 'Dose rate at the working distance', v: g3(at) + ' mSv/h', n: g3(R.d) + ' m from the source, on the side away from any wall' },
        { q: 'Dose while walking in and out', v: g3(dd.transit) + ' mSv', n: 'from ' + g3(R.d0) + ' m at ' + g3(R.v) + ' m/s, both ways' },
        { q: 'Dose while working there', v: g3(dd.stay) + ' mSv', n: g3(R.tmin) + ' min' }, { q: 'Total dose for the task', v: g3(dd.total) + ' mSv', n: fmt.fix(100 * dd.total / G, 0) + ' % of the guidance of ' + g3(G) + ' mSv' },
        { q: 'Longest stay at that distance', v: isFinite(maxMin) ? g3(maxMin) + ' min' : 'no limit', n: 'guidance ÷ dose rate, ignoring the walking dose' },
        { q: 'People needed to share ' + g3(R.work) + ' person-hours', v: String(people), n: 'each stays below the guidance; the work is divided equally' }] }));
      respBox.appendChild(callout(dd.total <= G ? 'good' : 'warn', dd.total <= G ? 'This plan keeps the responder within the guidance; the guidance is a ceiling to optimise below, not a target.' : 'This plan exceeds the guidance for one person: shorten the stay, add distance or shielding, or share the work.', 'Time, distance, shielding'));
      const ds = []; for (let k = 0; k <= 60; k++) ds.push(1 * Math.pow(200, k / 60));
      const bare = makeRate(Object.assign(src(), { shield: { on: false }, wall: { on: false } })), cur = ds.map(d => rate(d));
      const ser = [{ name: st.shield.on ? 'With the shield' : 'As set', pts: ds.map((d, i) => [d, G / cur[i] * 60]) }];
      if (st.shield.on) ser.push({ name: 'Bare source', dash: [5, 4], pts: ds.map(d => [d, G / bare(st.x - d, st.y) * 60]) });
      stayChart.set({ x: { label: 'Distance from the source (m)', name: 'Distance from the source', unit: 'm', min: 1, max: 200, log: true }, y: { label: 'Time to reach the dose guidance', unit: 'min', log: true, decades: 6 }, series: ser, legendAlways: true, marks: [{ x: R.d, label: 'working distance' }], label: 'Time to reach the dose guidance against distance from the source' });
    }
    // ---- public
    const choice = st.choice || (st.choice = {});
    function pubPanel() {
      BL.clear(pubBox);
      const T = halfSec(st.nuc), rows = SITES.map((q, i) => { const r0 = rateF(q[1], q[2]), a = publicAction(r0, T, { shelter: st.pub.shelter, delayH: st.pub.delay, guide: st.pub.guide }); return { i: i, q: q, r0: r0, a: a }; });
      const sel = rows.map(r => SELECT('hpdose-e-act' + r.i, null, [['', '(choose)'], ['none', 'No action'], ['shelter', 'Shelter in place'], ['evacuate', 'Evacuate']], choice[r.i] || '', v => { choice[r.i] = v; }, { ariaLabel: 'Action for site ' + (r.i + 1) }));
      pubBox.appendChild(h('p', { class: 'hpdose-note', text: 'Projected external dose over four days for someone who stays at each site, with the source decaying as it should. Choose the least disruptive action that keeps the projected dose under the guide of ' + g3(st.pub.guide) + ' mSv (the lower end of the EPA range: 1 rem = 10 mSv).' }));
      pubBox.appendChild(TABLE({ id: 'hpdose-e-pubtab', columns: [{ key: 'n', label: 'Site' }, { key: 'd', label: 'Distance (m)', num: true }, { key: 'r', label: 'Dose rate (mSv/h)', num: true }, { key: 'a', label: 'No action (mSv)', num: true }, { key: 's', label: 'Sheltered (mSv)', num: true }, { key: 'e', label: 'Evacuated (mSv)', num: true }, { key: 'c', label: 'Your choice' }],
        rows: rows.map((r, i) => ({ n: (i + 1) + ' ' + r.q[0], d: g3(Math.hypot(r.q[1] - st.x, r.q[2] - st.y)), r: g3(r.r0), a: g3(r.a.none), s: g3(r.a.shelter), e: g3(r.a.evac), c: sel[i] })) }));
      const fb = h('div', { id: 'hpdose-e-pubfb', class: 'stack' });
      pubBox.appendChild(BTN('hpdose-e-pubcheck', 'Check my choices', () => {
        BL.clear(fb); const items = [];
        rows.forEach(r => { const c = choice[r.i]; if (!c) { items.push(h('li', { class: 'hpdose-bad', text: 'Site ' + (r.i + 1) + ': no choice made.' })); return; }
          const dose = c === 'none' ? r.a.none : c === 'shelter' ? r.a.shelter : r.a.evac, ok = c === r.a.best;
          items.push(h('li', { class: ok ? 'hpdose-ok' : 'hpdose-bad', text: 'Site ' + (r.i + 1) + ': ' + (ok ? 'correct' : 'not the best choice') + '. ' + (c === 'none' ? 'No action' : c === 'shelter' ? 'Sheltering' : 'Evacuating') + ' leaves ' + g3(dose) + ' mSv; the least disruptive action under ' + g3(st.pub.guide) + ' mSv is ' + (r.a.best === 'none' ? 'no action' : r.a.best === 'shelter' ? 'sheltering' : 'evacuation') + (r.a.best === 'evacuate' && !r.a.evacEnough ? ' (and even then the guide is exceeded: shield the source or widen the cordon)' : '') + '.' })); });
        fb.appendChild(h('ul', { class: 'hpdose-note' }, items)); BL.ui.announce(fb.textContent);
      }, { kind: 'primary' }));
      pubBox.appendChild(fb);
    }
    // ---- timeline
    function tlPanel() {
      BL.clear(tlBox);
      const ta = h('textarea', { id: 'hpdose-e-tltext', class: 'input hpdose-ta', rows: '7', 'aria-label': 'Timeline: start, duration, x, y' }); ta.value = st.tl;
      ta.addEventListener('change', () => { st.tl = ta.value; tlOut(); });
      const sg = N('hpdose-e-tlsigma', 'Uncertainty in each position (m, 1 sd)', st.tlSigma, { min: 0, max: 50, step: 0.5, onChange: v => { st.tlSigma = v; tlOut(); } });
      const out = h('div', { id: 'hpdose-e-tlout', class: 'stack' });
      tlBox.append(h('p', { class: 'hpdose-note', text: 'One line per period: hours after the source was exposed, minutes there, then x and y in metres. Lines starting with # are comments. The dose is the integral of the dose rate over each period, with the source decaying, using the source and shielding in Set up.' }), ta, sg, out);
      function tlOut() {
        BL.clear(out);
        const p = parseTimeline(st.tl);
        if (p.bad.length) out.appendChild(callout('warn', 'Lines ' + p.bad.join(', ') + ' were not understood and were left out.'));
        if (!p.segs.length) { out.appendChild(h('p', { class: 'hpdose-note', text: 'No periods yet.' })); return; }
        const r = reconstruct(p.segs, src(), { sigma: st.tlSigma, n: 400, seed: 5 });
        out.appendChild(TABLE({ id: 'hpdose-e-tltab', columns: [{ key: 'i', label: 'Period' }, { key: 't', label: 'Start (h)', num: true }, { key: 'm', label: 'Minutes', num: true }, { key: 'd', label: 'Distance (m)', num: true }, { key: 'dose', label: 'Dose (mSv)', num: true }], rows: p.segs.map((s, i) => ({ i: i + 1, t: g3(s.t0), m: g3(s.min), d: g3(Math.hypot(s.x - st.x, s.y - st.y)), dose: g3(r.per[i]) })) }));
        out.appendChild(h('div', { class: 'ui-tiles' }, TILE('hpdose-e-tl-total', 'Reconstructed dose', { value: r.total, unit: 'mSv', sub: '5th to 95th percentile ' + g3(r.p5) + ' to ' + g3(r.p95) + ' mSv' }), TILE('hpdose-e-tl-frac', 'Share of an occupational limit of 50 mSv', { value: 100 * r.total / 50, unit: '%', sub: 'a comparison, not a finding' })));
        out.appendChild(h('p', { class: 'hpdose-note', text: 'The range comes from 400 draws of each position with the uncertainty above. It does not include uncertainty in the source activity, the shielding, the times or the model, which would widen it. Where a dosimeter reading exists it should replace this estimate; this is for the case where there is none.' }));
        API.live.emerg.recon = r;
      }
      tlOut();
    }
    // ---- locate
    // the sample survey belongs to its set-up alone (st.sample): it is never kept as the trainee's data and never takes its place
    let clr = null, unload = null;
    const buttons = () => { clr.hidden = !readings || !!st.sample; unload.hidden = !readings || !st.sample; };
    const own = () => (BL.importer && BL.importer.recall ? BL.importer.recall('hpdose-fit') : null);
    function fitPanel() {
      if (fitBox._res) { buttons(); runFit(); return; }
      const F = st.fit;
      const imp = BTN('hpdose-e-fitbtn', 'Use my own readings', () => BL.importer.open({ accept: ['table'], title: 'Dose-rate readings round an incident', help: 'Three columns: x and y position (metres, in any grid with the same origin) and the dose-rate reading. Use exercise data, not data from a real person or site.',
        columns: [{ id: 'x', label: 'x position', match: /^x|east|easting/i, index: 0, units: [['m', 1], ['cm', 0.01], ['km', 1000]] }, { id: 'y', label: 'y position', match: /^y|north|northing/i, index: 1, units: [['m', 1], ['cm', 0.01], ['km', 1000]] }, { id: 'v', label: 'Dose-rate reading', match: /dose|rate|read|sv|value/i, index: 2, units: [['mSv/h', 1], ['µSv/h', 0.001], ['nSv/h', 1e-6], ['mrem/h', 0.01]] }],
        sample: () => surveyText(), onData: r => { try { useReadings(r); } catch (e) { BL.toast(e); } } }), { icon: 'table' });
      clr = BL.importer.clearButton('hpdose-fit', () => { readings = null; fitRes = null; stage.redraw(); fitPanel(); imp.focus(); });
      unload = BTN('hpdose-e-unload', 'Remove the sample readings', () => { st.sample = false; readings = null; fitRes = null; const o = own(); if (o && o.map) takeReadings(o); fitPanel(); imp.focus(); }, { kind: 'quiet', size: 'small' });
      buttons();
      fitBox.append(h('p', { class: 'hpdose-note', text: 'Load readings taken round a lost source (position and dose rate). The program fits a point source with inverse-square falloff, a background and a strength, then gives the position, its uncertainty, and the activity for the nuclide you choose.' }),
        h('div', { class: 'hpdose-two' }, N('hpdose-e-fbg', 'Background (µSv/h)', F.bg, { min: 0, max: 1000, step: 0.1, onChange: v => { F.bg = v; runFit(); } }), N('hpdose-e-frel', 'Reading uncertainty (%, 1 sd)', F.rel, { min: 0.5, max: 100, step: 0.5, onChange: v => { F.rel = v; runFit(); } }),
          SELECT('hpdose-e-fnuc', 'Assume the nuclide is', DOSE_NUC.filter(k => k !== 'I-125').map(k => [k, k]), F.nuc, v => { F.nuc = v; runFit(); })), TOG('hpdose-e-ffit', 'Fit the background too', F.fitBg, v => { F.fitBg = v; runFit(); }),
        h('div', { class: 'row' }, imp, clr, unload), BL.importer.privacyNote());
      const res = h('div', { id: 'hpdose-e-fitout', class: 'stack' }); fitBox.appendChild(res); fitBox._res = res; runFit();
    }
    function takeReadings(r) {
      const m = r.map || {}, xs = m.x ? m.x.values : [], ys = m.y ? m.y.values : [], vs = m.v ? m.v.values : [], rd = [];
      xs.forEach((x, i) => { if (typeof x === 'number' && typeof ys[i] === 'number' && typeof vs[i] === 'number' && vs[i] >= 0) rd.push({ x: x, y: ys[i], v: vs[i] }); });
      if (rd.length < 5) throw new Error('At least five readings with a position and a value are needed.');
      readings = rd;
    }
    function useReadings(r) {
      takeReadings(r); st.sample = false; BL.importer.remember('hpdose-fit', r, r.keep === true ? true : undefined); fitPanel();
    }
    API.useReadings = useReadings;
    function runFit() {
      const res = fitBox._res; if (!res) return; BL.clear(res);
      if (!readings) { fitRes = null; res.appendChild(h('p', { class: 'hpdose-note', text: 'No readings loaded. Press “Use my own readings”, then “Load a sample” for a synthetic survey.' })); placed(); return; }
      const F = st.fit, f = locate(readings, { bg: F.bg / 1000, rel: F.rel / 100, fitBg: F.fitBg, eps: 0.3 });
      fitRes = f; st.fitRes = f;
      const Gm = gammaK(F.nuc), Agbq = f.k / (Gm * effConv(F.nuc)), sA = f.sk / (Gm * effConv(F.nuc));
      res.appendChild(h('div', { class: 'ui-tiles' }, TILE('hpdose-e-fit-x', 'Fitted x', { value: f.x, unit: 'm', sub: '± ' + g3(f.sx) + ' m' }), TILE('hpdose-e-fit-y', 'Fitted y', { value: f.y, unit: 'm', sub: '± ' + g3(f.sy) + ' m' }),
        TILE('hpdose-e-fit-a', 'Apparent activity of ' + F.nuc, { value: Agbq, unit: 'GBq', sub: '± ' + g3(sA) + ' GBq; a lower bound if the source is shielded' }), TILE('hpdose-e-fit-chi', 'Reduced chi-squared', { value: f.red, sub: (readings.length) + ' readings, ' + f.dof + ' degrees of freedom', state: f.red > 3 ? 'warn' : 'good', stateLabel: f.red > 3 ? 'Check' : 'Fits' })));
      res.appendChild(TABLE({ id: 'hpdose-e-fittab', columns: [{ key: 'x', label: 'x (m)', num: true }, { key: 'y', label: 'y (m)', num: true }, { key: 'v', label: 'Reading (µSv/h)', num: true }, { key: 'f', label: 'Fitted (µSv/h)', num: true }, { key: 'r', label: 'Residual (sd)', num: true }], rows: readings.map((r, i) => ({ x: g3(r.x), y: g3(r.y), v: g3(r.v * 1000), f: g3(f.fit[i] * 1000), r: g3((r.v - f.fit[i]) / f.sd[i]) })) }));
      res.appendChild(h('p', { class: 'hpdose-note', text: 'Assumes: one point source; readings in the open with no shielding between source and detector; the readings share one coordinate grid in metres; each reading has the percentage uncertainty above; the background is ' + (F.fitBg ? 'fitted (' + g3(f.B * 1000) + ' µSv/h)' : 'the value entered') + '. The quoted uncertainties come from the curvature of the fit and are optimistic when a reading is perturbed by a wall or the ground.' }));
      if (f.red > 3) res.appendChild(callout('warn', 'The readings do not follow a single point source well. Look for a reading that sits far from the fit: shielding, a second source or a mis-keyed position would each do this.', 'Poor fit'));
      placed();
    }
    const saved = own();
    if (st.sample) { BL.importer.parse(surveyText(), ['table']).then(r => { r.map = { x: { values: r.rows.map(q => q[0]) }, y: { values: r.rows.map(q => q[1]) }, v: { values: r.rows.map(q => q[2] * 0.001) } }; if (live && live.wb === wb && st.sample) { takeReadings(r); fitPanel(); } }).catch(() => {}); }
    else if (saved && saved.map) { try { takeReadings(saved); } catch (e) { /* kept data no longer fits */ } }
    API.live.emerg = { st: st, update: update, point: point, fit: () => fitRes, readings: () => readings };
    update();
  }

  // ================================================================ the section: tabs, presets, registration
  const TAB_LIST = [['decay', 'Decay and ingrowth'], ['internal', 'Internal dosimetry'], ['transport', 'Transport'], ['emerg', 'Emergencies']];
  // one line under the tabs: where to start on each page
  const TRY = { decay: 'Open the Mo-99 and Tc-99m set-up, predict when the daughter peaks, then check the tile.', internal: 'Change the intake route and watch the curves move; Curves in Set up switches between the body and the excreta.',
    transport: 'Load a packaging exercise, work out the transport index and the label, then check your answers.', emerg: 'Open Responder in the set-up, choose how far off and how long the work is, and watch the dose against the guidance.' };
  const TAB_NAME = {}; for (const [k, t] of TAB_LIST) TAB_NAME[k] = t;
  // the address of each page (#hpdose-<this>); the decay page's own word is taken by its workbench's id, so it is "chain" there
  const PAGE_ROUTE = { decay: 'chain', internal: 'internal', transport: 'transport', emerg: 'emerg' };
  const TABS = { decay: mountDecay, internal: mountInternal, transport: mountTransport, emerg: mountEmerg };
  const PRESET_LIST = [];
  for (const [tab, set] of [['decay', PD], ['internal', PI], ['transport', PT], ['emerg', PE]]) for (const id of Object.keys(set)) PRESET_LIST.push({ id: id, title: set[id].title, tab: tab, st: set[id].st });

  function teardown() {
    if (!live) return;
    for (const f of live.offs.splice(0)) f();
    if (live.wb) { live.wb.trace(null); live.wb.panes(null); live.wb.topics(null); live.wb = null; }
    for (const c of live.charts) { try { c.destroy(); } catch (e) { /* already gone */ } }
    for (const s of live.stages) { try { s.destroy(); } catch (e) { /* already gone */ } }
    live.charts.length = 0; live.stages.length = 0;
  }
  function enter(root, arg) {
    API.live = {};
    const pre = PRESET_LIST.find(p => p.id === arg), saved = BL.store.get('hpdose', {}) || {}, page = Object.keys(PAGE_ROUTE).find(k => PAGE_ROUTE[k] === arg || k === arg);
    const tab = pre ? pre.tab : page || (TABS[saved.tab] ? saved.tab : 'decay');
    const body = h('div', { id: 'hpdose-body' });
    live = { arg: pre ? arg : '', charts: [], stages: [], root: root, tab: tab, body: body, wb: null, at: {}, offs: [] };      // at: the set-up last open on each page in this visit
    const mount = name => {
      const p = PRESET_LIST.find(q => q.id === live.arg);
      live.tab = name; live.at[name] = live.arg; API.live = {};
      TABS[name](body, p ? { st: p.st } : null);
      // the page tabs: the last line of the head, with the workbench's body as their panel. A tab goes back to the set-up that was
      // last open on its page in this visit; the address follows in place, with no new entry in the history
      const wb = live.wb, tabs = U().tabs({ id: 'hpdose-tabs', label: 'Pages of this lab', items: TAB_LIST, value: name, panel: wb.root.querySelector('.wb-body'), onChange: v => {
        BL.store.set('hpdose', { tab: v });
        teardown(); BL.clear(body); live.arg = live.at[v] || '';
        mount(v);
        const q = PRESET_LIST.find(x => x.id === live.arg);
        if (BL.link) BL.link('hpdose-' + (live.arg || PAGE_ROUTE[v]), q ? q.title : TAB_NAME[v]);
        const b = BL.$('hpdose-tabs-' + v); if (b) { try { b.focus({ preventScroll: true }); } catch (e) { /* the focus is a nicety */ } }
      } });
      wb.topics(tabs);
      BL.calmL2.hint(wb, 'hpdose-try', TRY[name]);
    };
    W3.add(MISSIONS);
    root.appendChild(body);
    mount(tab);
    if (pre || page) BL.store.set('hpdose', { tab: tab });
    if (page && BL.setTitle) BL.setTitle(TAB_NAME[tab]);
    if (arg && !pre && !page && BL.unknownArg) BL.unknownArg('hpdose', arg);
  }
  BL.views.hpdose = { enter: enter, leave() { teardown(); live = null; API.live = {}; } };
  BL.addSection('protect', 'hpdose', 'Dose assessment and emergencies', 20, ['hp']);
  BL.addPresets('hpdose', PRESET_LIST.map(p => ({ id: p.id, title: p.title })));
  BL.addRefs({
    hpd_cfr49: { kind: 'protocol', free: true, checked: true, cite: 'US Code of Federal Regulations, Title 49 (Transportation): 172.403, 173.403, 173.421, 173.431, 173.433, 173.435 and 173.441. Electronic CFR (ecfr.gov), text current to 1 November 2026, read 1 December 2026. United States regulations; they apply the IAEA transport scheme.' },
    hpd_cfr10: { kind: 'protocol', free: true, checked: true, cite: 'US Code of Federal Regulations, Title 10 (Energy), Part 20: 20.1003 (definitions), 20.1201 and the introduction to Appendix B. CFR 2024 edition (govinfo.gov), read 1 December 2026. The model does not use the regulatory values in Appendix B, Table 1.' },
    hpd_epapag: { kind: 'report', free: true, checked: true, cite: 'US Environmental Protection Agency (2017). PAG Manual: Protective Action Guides and Planning Guidance for Radiological Incidents. EPA-400/R-17/001, January 2017 (Table 2-1 and Table 3-1 read 1 December 2026).' },
    hpd_lnhb: { kind: 'report', free: true, checked: true, cite: 'LNE-LNHB/CEA Table de Radionucleides, recommended-data sheets for Mo-99, Tc-99m, Tc-99, Sr-90, Y-90, Cs-137, Ba-137m, Ra-226, Co-60, Ir-192, Au-198 and others (www.lnhb.fr/nuclides), half-lives, branching and photon emission probabilities, read 1 December 2026.' },
    hpd_gp: { kind: 'report', free: true, checked: true, cite: 'Trubey DK (1991). New Gamma-Ray Buildup Factor Data for Point Kernel Calculations: ANS-6.4.3 Standard Reference Data. NUREG/CR-5740, ORNL/RSIC-49/R1 (osti.gov, 5441669), exposure build-up factors and fit coefficients read 24 December 2026.' },
    hpd_leggett: { kind: 'paper', free: true, checked: true, cite: 'Leggett RW (2010). A physiological systems model for iodine for use in radiation protection. Radiat Res 174, 496 to 516 (figure 1, the earlier ICRP model, read 24 December 2026).' },
    hpd_icrp119: { kind: 'report', free: true, checked: true, cite: 'ICRP (2012). Compendium of Dose Coefficients based on ICRP Publication 60. ICRP Publication 119, Ann. ICRP 41 (Suppl.) (tables A.1 and B.1, iodine-131, read 24 December 2026).' },
    hpd_srs37: { kind: 'report', free: true, checked: true, cite: 'IAEA (2004). Methods for Assessing Occupational Radiation Doses due to Intakes of Radionuclides. Safety Reports Series No. 37 (table 3, and table II-1 on inhaled iodine-131 vapour, read 24 December 2026).' },
    hpd_berger: { kind: 'paper', free: true, checked: true, cite: 'Berger MJ, Doggett J (1956). Reflection and transmission of gamma radiation by barriers: semianalytic Monte Carlo calculation. J Res Natl Bur Stand 56, 89 to 98 (table 3, read 24 December 2026).' },
    hpd_ninkovic: { kind: 'paper', free: true, checked: true, cite: 'Ninkovic MM, Adrovic F (2012). Air kerma rate constants for nuclides important to gamma ray dosimetry and practical application. In: Gamma Radiation, InTech (table 1, photons above 20 keV, read 24 December 2026).' },
  });
})();
