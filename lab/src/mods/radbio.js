/* Beamline Lab radiobiology: the quantitative radiobiology a medical physicist is examined on, as calculators and small
 * experiments. The pure functions are exposed as BL.radbio and tested in tools/t_radbio.mjs against hand-worked cases.
 * Every parameter default is an illustrative teaching value, not a clinical one. */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt;

  // =====================================================================================================
  // Pure functions
  // =====================================================================================================
  const LN2 = Math.LN2;
  const sf = (D, a, b) => Math.exp(-a * D - b * D * D);                                  // linear-quadratic survival, one acute dose
  const sfMT = (D, D0, n) => 1 - Math.pow(1 - Math.exp(-D / D0), n);                    // single-hit multi-target
  const sfFrac = (n, d, a, b) => Math.exp(-n * (a * d + b * d * d));                      // n fractions of d, full repair between
  function doseForSF(S, a, b) {                                                          // dose for a given surviving fraction
    const L = -Math.log(S);
    if (!(b > 0)) return a > 0 ? L / a : Infinity;
    return (-a + Math.sqrt(a * a + 4 * b * L)) / (2 * b);
  }
  const kRepop = (alpha, Tpot) => LN2 / (alpha * Tpot);                                   // Gy of biologically effective dose lost per day
  function bed(n, d, ab, o) {
    o = o || {};
    let v = n * d * (1 + d / ab);
    if (o.K && o.T !== undefined) v -= o.K * Math.max(0, o.T - (o.Tk || 0));
    return v;
  }
  const eqdFromBed = (B, ab, dref) => B / (1 + (dref || 2) / ab);
  const eqd2 = (n, d, ab, o) => eqdFromBed(bed(n, d, ab, o), ab, 2);
  const dPerFraction = (B, n, ab) => ab / 2 * (-1 + Math.sqrt(1 + 4 * B / (n * ab)));      // dose per fraction that gives BED B in n fractions
  const nForD = (B, d, ab) => B / (d * (1 + d / ab));                                    // fractions of d that give BED B
  // Lea-Catcheside dose-protraction factor for a constant dose rate over time T (hours) with repair half-time thalf (hours)
  function leaCatcheside(T, thalf) {
    const x = LN2 / thalf * T;
    if (x < 1e-4) return 1 - x / 3 + x * x / 12;
    return 2 * (x - 1 + Math.exp(-x)) / (x * x);
  }
  // BED for piecewise-constant dose rate. segs: [{ R (Gy/h), t (h) }]. Exact for each constant piece.
  function bedSegments(segs, thalf, ab) {
    const mu = LN2 / thalf;
    let A = 0, D = 0, Q = 0;
    for (const s of segs) {
      const e = Math.exp(-mu * s.t), om = (1 - e) / mu;
      Q += 2 * s.R * (A * om + s.R / mu * (s.t - om));
      A = A * e + s.R * om; D += s.R * s.t;
    }
    return { D: D, Q: Q, bed: D + Q / ab, g: D > 0 ? Q / (D * D) : 1 };
  }
  function bedContinuous(R, T, thalf, ab) { const D = R * T, g = leaCatcheside(T, thalf); return { D: D, g: g, bed: D * (1 + g * D / ab) }; }
  // Permanent implant: R0 e^(-lambda t) from t = 0 to infinity. lambda = ln2 / source half-life (same unit as thalf).
  function bedPermanent(R0, lambda, thalf, ab) { const mu = LN2 / thalf, D = R0 / lambda, Q = R0 * R0 / (lambda * (lambda + mu)); return { D: D, bed: D + Q / ab, g: Q / (D * D) }; }
  // A decaying source delivered for a finite time (numerical, fine steps)
  function bedDecaying(R0, srcHalf, T, thalf, ab) {
    const lam = LN2 / srcHalf, n = 2000, dt = T / n, segs = [];
    for (let i = 0; i < n; i++) segs.push({ R: R0 * Math.exp(-lam * (i + 0.5) * dt), t: dt });
    return bedSegments(segs, thalf, ab);
  }
  // Pulsed brachytherapy: count pulses of dose dp (Gy) lasting tp hours, one every interval hours
  function bedPulsed(count, dp, tp, interval, thalf, ab) {
    const segs = [];
    for (let i = 0; i < count; i++) { segs.push({ R: dp / tp, t: tp }); if (i < count - 1 && interval > tp) segs.push({ R: 0, t: interval - tp }); }
    return bedSegments(segs, thalf, ab);
  }
  // Instantaneous fractions with incomplete repair: doses[i] (Gy) at times[i] (h). Quadratic term is sum d_i d_j exp(-mu |ti - tj|).
  function bedSchedule(doses, times, thalf, ab) {
    const mu = LN2 / thalf, n = doses.length;
    let D = 0, Q = 0;
    for (let i = 0; i < n; i++) { D += doses[i]; Q += doses[i] * doses[i]; for (let j = i + 1; j < n; j++) Q += 2 * doses[i] * doses[j] * Math.exp(-mu * Math.abs(times[j] - times[i])); }
    return { D: D, bed: D + Q / ab };
  }
  // The working-day calendar: working day w (0 = first Monday) falls on calendar day wdDay(w)
  const wdDay = w => Math.floor(w / 5) * 7 + (w % 5);
  // Compensating for a gap of g working days after j fractions of a course of n. Returns one row per option.
  // o: { n, d, abT, abL, alpha, Tpot, Tk, thT, thL (repair half-times, h), gap, after, interval (h) }
  function gapFix(o) {
    const K = kRepop(o.alpha, o.Tpot), n = o.n, d = o.d, j = Math.max(1, Math.min(n - 1, o.after)), g = Math.max(0, o.gap), lastDay0 = wdDay(n - 1);
    const hour0 = 9;
    const evalPlan = fx => {                                              // fx: [{ day, hour }]
      const doses = fx.map(f => f.dose === undefined ? d : f.dose), times = fx.map(f => f.day * 24 + f.hour);
      const last = Math.max.apply(null, fx.map(f => f.day)), first = Math.min.apply(null, fx.map(f => f.day)), T = last - first + 1;
      const bt = bedSchedule(doses, times, o.thT, o.abT).bed, bl = bedSchedule(doses, times, o.thL, o.abL).bed;
      const btR = bt - K * Math.max(0, T - o.Tk);
      return { T: T, n: fx.length, last: last, bedT: btR, bedTnoR: bt, bedL: bl, eqd2T: eqdFromBed(btR, o.abT), eqd2L: eqdFromBed(bl, o.abL), total: doses.reduce((p, q) => p + q, 0) };
    };
    const first = [], rest = n - j;
    for (let i = 0; i < j; i++) first.push({ day: wdDay(i), hour: hour0 });
    const planned = []; for (let i = 0; i < n; i++) planned.push({ day: wdDay(i), hour: hour0 });
    const out = [{ id: 'plan', name: 'As planned (no gap)', note: 'The reference.', r: evalPlan(planned) }];
    const none = first.slice(); for (let i = j; i < n; i++) none.push({ day: wdDay(i + g), hour: hour0 });
    out.push({ id: 'none', name: 'Resume and accept the delay', note: 'Every remaining fraction moves back by the gap; the course is longer.', r: evalPlan(none) });
    // weekend treatment: use Saturdays and Sundays after the gap until the original finishing day is met
    const s = wdDay(j + g);
    const wkPlan = k => {
      const fx = first.slice(); let day = s, placed = 0; const base = Math.floor(s / 7);
      while (placed < rest) { const wk = day % 7 >= 5; if (!wk || Math.floor(day / 7) < base + k) { fx.push({ day: day, hour: hour0 }); placed++; } day++; }
      return fx;
    };
    let kk = 0, wk = wkPlan(0);
    while (kk < 40 && Math.max.apply(null, wk.map(f => f.day)) > lastDay0) { kk++; wk = wkPlan(kk); }
    out.push({ id: 'weekend', name: 'Treat on weekend days', note: kk + ' weekend' + (kk === 1 ? '' : 's') + ' used; one fraction a day, so the late tissue sees no new penalty.', r: evalPlan(wk), extra: { weekends: kk } });
    // two fractions a day on b weekdays after the gap
    const bidPlan = b => {
      const fx = first.slice(); let day = s, placed = 0, used = 0;
      while (placed < rest) {
        if (day % 7 < 5) {
          fx.push({ day: day, hour: hour0 }); placed++;
          if (used < b && placed < rest) { fx.push({ day: day, hour: hour0 + o.interval }); placed++; used++; }
        }
        day++;
      }
      return fx;
    };
    let bb = 0, bp = bidPlan(0);
    while (bb < rest && Math.max.apply(null, bp.map(f => f.day)) > lastDay0) { bb++; bp = bidPlan(bb); }
    out.push({ id: 'bid', name: 'Two fractions a day on ' + bb + ' day' + (bb === 1 ? '' : 's'), note: 'The two fractions are ' + fmt.sig(o.interval, 3) + ' h apart; repair is incomplete, so late tissue gets more effect.', r: evalPlan(bp), extra: { bidDays: bb } });
    // extra fractions at the end, enough to put the tumour back to its planned BED
    const target = out[0].r.bedT;
    let m = 0, ex = none.slice();
    while (m < 60 && evalPlan(ex).bedT < target - 1e-9) { m++; ex = none.slice(); for (let i = 0; i < m; i++) ex.push({ day: wdDay(n + g + i), hour: hour0 }); }
    out.push({ id: 'extra', name: 'Add ' + m + ' extra fraction' + (m === 1 ? '' : 's') + ' at the end', note: 'The course is longer still, so repopulation takes back part of each extra fraction; late tissue receives the full extra dose.', r: evalPlan(ex), extra: { extra: m } });
    return out;
  }

  // Generalised equivalent uniform dose of a differential DVH: D[i] (Gy) over volume V[i] (any unit)
  function geud(D, V, a) {
    let s = 0; for (const v of V) s += v;
    if (!(s > 0)) return NaN;
    if (Math.abs(a) < 1e-9) { let t = 0; for (let i = 0; i < D.length; i++) { if (V[i] <= 0) continue; if (D[i] <= 0) return 0; t += V[i] / s * Math.log(D[i]); } return Math.exp(t); }
    let t = 0;
    for (let i = 0; i < D.length; i++) { if (V[i] <= 0) continue; if (D[i] <= 0 && a < 0) return 0; t += V[i] / s * Math.pow(Math.max(D[i], 0), a); }
    return Math.pow(t, 1 / a);
  }
  function erf(x) {                                                                      // series for small |x|, tail formula beyond
    const ax = Math.abs(x);
    if (ax < 2.5) { let sum = x, term = x; for (let k = 1; k < 80; k++) { term *= -x * x / k; sum += term / (2 * k + 1); } return 2 / Math.sqrt(Math.PI) * sum; }
    const t = 1 / (1 + 0.3275911 * ax), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-ax * ax);
    return x < 0 ? -y : y;
  }
  const normCdf = t => 0.5 * (1 + erf(t / Math.SQRT2));
  function lkb(D, V, n, m, TD50) { const e = geud(D, V, 1 / n); return normCdf((e - TD50) / (m * TD50)); }
  // Dose response of a (sub)volume in the Kallman form: gamma is the maximum normalised gradient
  const pDose = (D, D50, g) => Math.pow(2, -Math.exp(Math.E * g * (1 - D / D50)));
  function relSeriality(D, V, D50, g, s) {
    let tot = 0; for (const v of V) tot += v;
    let prod = 1;
    for (let i = 0; i < D.length; i++) prod *= Math.pow(Math.max(1e-300, 1 - Math.pow(pDose(D[i], D50, g), s)), V[i] / tot);
    return Math.pow(1 - prod, 1 / s);
  }
  // Tumour control
  const tcp = (N, S) => Math.exp(-N * S);
  const tcpFrac = (N, n, d, a, b) => tcp(N, sfFrac(n, d, a, b));
  function tcpPop(N, n, d, a, sigA, b) {                                                 // alpha spread over patients, normal and cut at zero
    if (!(sigA > 0)) return tcpFrac(N, n, d, a, b);
    let sw = 0, st = 0;
    for (let k = -40; k <= 40; k++) { const z = k / 10, al = a + z * sigA; if (al <= 0) continue; const w = Math.exp(-z * z / 2); sw += w; st += w * tcpFrac(N, n, d, al, b); }
    return st / sw;
  }
  function tcpCold(N, n, d, a, b, v, deficit) {                                          // fraction v of the clonogens gets (1 - deficit) of the dose
    return Math.exp(-N * ((1 - v) * sfFrac(n, d, a, b) + v * sfFrac(n, d * (1 - deficit), a, b)));
  }
  function gammaAt(f, D) { const e = D * 1e-4; return D * (f(D + e) - f(D - e)) / (2 * e); }   // percentage points per 1% dose when f is a fraction
  function findDose(f, P, lo, hi) { lo = lo || 0; hi = hi || 400; for (let i = 0; i < 80; i++) { const mid = (lo + hi) / 2; if (f(mid) < P) lo = mid; else hi = mid; } return (lo + hi) / 2; }
  // Oxygen
  const oerAt = (p, m, K) => m * (p + K) / (m * p + K);                                  // Alper and Howard-Flanders form
  // A fractionated course in four subpopulations (cycle phase, oxygenation). o fields in courseSim below.
  function courseSim(o) {
    const w = [o.pS, 1 - o.pS], k = [o.kS, o.kR], as = o.alphaScale || 1, a = o.a * as, b = o.b;
    const N = [[0, 0], [0, 0]];
    for (let p = 0; p < 2; p++) { N[p][0] = o.N0 * w[p] * (1 - o.fh); N[p][1] = o.N0 * w[p] * o.fh; }
    const tot = () => N[0][0] + N[0][1] + N[1][0] + N[1][1];
    const days = [0], logN = [Math.log10(tot())], dose = [0], g = Math.pow(2, 1 / o.Tpot);
    let cum = 0, prevDay = -1;
    for (let i = 0; i < o.n; i++) {
      const day = wdDay(i);
      if (o.repop) for (let u = prevDay + 1; u <= day; u++) if (u > 0 && u >= o.Tk) for (let p = 0; p < 2; p++) for (let q = 0; q < 2; q++) N[p][q] *= g;
      prevDay = day;
      const before = cum; cum += o.d;
      for (let p = 0; p < 2; p++) for (let q = 0; q < 2; q++) {
        const s = q ? 1 / o.OER : 1, al = a * k[p] * s;
        const quad = o.repair ? b * s * s * o.d * o.d : b * s * s * (cum * cum - before * before);
        N[p][q] *= Math.exp(-al * o.d - quad);
      }
      if (o.reox) for (let p = 0; p < 2; p++) { N[p][0] += o.q * N[p][1]; N[p][1] *= 1 - o.q; }
      if (o.redist) for (let q = 0; q < 2; q++) { const t = N[0][q] + N[1][q]; N[0][q] = t * w[0]; N[1][q] = t * w[1]; }
      days.push(day + 1); dose.push(cum); logN.push(Math.log10(Math.max(tot(), 1e-300)));
    }
    const left = tot();
    return { days: days, dose: dose, logN: logN, left: left, tcp: Math.exp(-left), hypShare: left > 0 ? (N[0][1] + N[1][1]) / left : 0 };
  }

  // Poisson random numbers (exact: large means are split into halves) and a seeded generator
  function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function poisson(lam, r) {
    if (lam <= 0) return 0;
    if (lam > 20) return poisson(lam / 2, r) + poisson(lam / 2, r);
    const L = Math.exp(-lam); let k = 0, p = 1;
    do { k++; p *= r(); } while (p > L);
    return k - 1;
  }
  // Virtual clonogenic assay
  function assayRun(o) {
    const r = rng(o.seed), rows = [];
    for (const D of o.doses) {
      const sfT = sf(D, o.a, o.b), plated = Math.min(1e6, Math.round(o.aim / (o.pe * sfT))), counts = [];
      for (let k = 0; k < o.dishes; k++) counts.push(poisson(plated * o.pe * sfT, r));
      rows.push({ D: D, plated: plated, counts: counts });
    }
    return rows;
  }
  function solve3(A, v) {
    const M = A.map((r, i) => r.concat([v[i]])), n = 3;
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      if (Math.abs(M[p][c]) < 1e-14) return null;
      const t = M[c]; M[c] = M[p]; M[p] = t;
      for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
    }
    return M.map((r, i) => r[n] / r[i]);
  }
  function inv3(A) {
    const cols = [0, 1, 2].map(i => solve3(A, [0, 1, 2].map(j => (i === j ? 1 : 0))));
    if (cols.some(c => !c)) return null;
    return [0, 1, 2].map(i => [0, 1, 2].map(j => cols[j][i]));
  }
  // Poisson maximum likelihood fit of colonies = plated * exp(c0 - alpha D - beta D^2); Wald intervals from the Fisher information
  function assayFit(rows) {
    const X = [], off = [], y = [];
    for (const r of rows) for (const c of r.counts) { X.push([1, -r.D, -r.D * r.D]); off.push(Math.log(r.plated)); y.push(c); }
    if (new Set(rows.filter(r => r.counts.length).map(r => r.D)).size < 3) return null;
    const tot = y.reduce((p, q) => p + q, 0); if (!(tot > 0)) return null;
    let th = [Math.log(Math.max(1e-3, rows[0].counts.reduce((p, q) => p + q, 0) / (rows[0].plated * rows[0].counts.length || 1))), 0.2, 0.02];
    const ll = t => { let s = 0; for (let i = 0; i < y.length; i++) { const e = off[i] + X[i][0] * t[0] + X[i][1] * t[1] + X[i][2] * t[2], mu = Math.exp(e); s += y[i] * e - mu; } return s; };
    let cur = ll(th), I = null;
    for (let it = 0; it < 100; it++) {
      const sc = [0, 0, 0]; I = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
      for (let i = 0; i < y.length; i++) {
        const mu = Math.exp(off[i] + X[i][0] * th[0] + X[i][1] * th[1] + X[i][2] * th[2]);
        for (let a = 0; a < 3; a++) { sc[a] += (y[i] - mu) * X[i][a]; for (let c = 0; c < 3; c++) I[a][c] += mu * X[i][a] * X[i][c]; }
      }
      const step = solve3(I, sc); if (!step) return null;
      let f = 1, nt = th, nl = cur;
      for (let k = 0; k < 30; k++) { nt = th.map((v, i) => v + f * step[i]); nl = ll(nt); if (isFinite(nl) && nl >= cur - 1e-12) break; f /= 2; }
      const dmax = Math.max.apply(null, step.map(Math.abs)) * f; th = nt; cur = nl;
      if (dmax < 1e-10) break;
    }
    const mu = new Array(y.length);
    I = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (let i = 0; i < y.length; i++) { const m = Math.exp(off[i] + X[i][0] * th[0] + X[i][1] * th[1] + X[i][2] * th[2]); for (let a = 0; a < 3; a++) for (let c = 0; c < 3; c++) I[a][c] += m * X[i][a] * X[i][c]; }
    const C = inv3(I); if (!C) return null;
    const a = th[1], b = th[2], sa = Math.sqrt(C[1][1]), sb = Math.sqrt(C[2][2]), z = 1.96;
    const res = { pe: Math.exp(th[0]), a: a, b: b, sa: sa, sb: sb, aLo: a - z * sa, aHi: a + z * sa, bLo: b - z * sb, bHi: b + z * sb, cov: C[1][2], corr: C[1][2] / (sa * sb) };
    if (b > 0 && res.bLo > 0) {
      const r = a / b, v = C[1][1] / (b * b) + a * a / Math.pow(b, 4) * C[2][2] - 2 * a / Math.pow(b, 3) * C[1][2], s = Math.sqrt(Math.max(0, v));
      res.ab = r; res.abLo = Math.max(0, r - z * s); res.abHi = r + z * s; res.abOk = true;
    } else { res.ab = b > 0 ? a / b : Infinity; res.abOk = false; }
    return res;
  }

  BL.radbio = { sf: sf, sfMT: sfMT, sfFrac: sfFrac, doseForSF: doseForSF, kRepop: kRepop, bed: bed, eqd2: eqd2, eqdFromBed: eqdFromBed, dPerFraction: dPerFraction, nForD: nForD,
    leaCatcheside: leaCatcheside, bedContinuous: bedContinuous, bedPermanent: bedPermanent, bedDecaying: bedDecaying, bedPulsed: bedPulsed, bedSegments: bedSegments, bedSchedule: bedSchedule,
    wdDay: wdDay, gapFix: gapFix, geud: geud, erf: erf, normCdf: normCdf, lkb: lkb, pDose: pDose, relSeriality: relSeriality, tcp: tcp, tcpFrac: tcpFrac, tcpPop: tcpPop, tcpCold: tcpCold,
    gammaAt: gammaAt, findDose: findDose, oerAt: oerAt, courseSim: courseSim, rng: rng, poisson: poisson, assayRun: assayRun, assayFit: assayFit };

  // =====================================================================================================
  // References (equations are derived and checked in tools/t_radbio.mjs; the citations name where the methods come from)
  // =====================================================================================================
  BL.addRefs({
    fowler1989: { kind: 'paper', cite: 'Fowler J F (1989). The linear-quadratic formula and progress in fractionated radiotherapy. British Journal of Radiology 62, 679–694.', checked: true },
    dale1985: { kind: 'paper', cite: 'Dale R G (1985). The application of the linear-quadratic dose-effect equation to fractionated and protracted radiotherapy. British Journal of Radiology 58, 515–528.', checked: true },
    lyman1985: { kind: 'paper', cite: 'Lyman J T (1985). Complication probability as assessed from dose-volume histograms. Radiation Research 104, S13–S19.', checked: true },
    kutcher1989: { kind: 'paper', cite: 'Kutcher G J, Burman C (1989). Calculation of complication probability factors for non-uniform normal tissue irradiation: the effective volume method. International Journal of Radiation Oncology, Biology, Physics 16, 1623–1630.', checked: true },
    niemierko1997: { kind: 'paper', cite: 'Niemierko A (1997). Reporting and analyzing dose distributions: a concept of equivalent uniform dose. Medical Physics 24, 103–110.', checked: true },
    kallman1992: { kind: 'paper', cite: 'Källman P, Ågren A, Brahme A (1992). Tumour and normal tissue responses to fractionated non-uniform dose delivery. International Journal of Radiation Biology 62, 249–262.', checked: true },
    icrp84: { kind: 'report', cite: 'ICRP (2000). Pregnancy and Medical Radiation. ICRP Publication 84. Annals of the ICRP 30(1).', checked: true },
    icrp118: { kind: 'report', cite: 'ICRP (2012). ICRP Statement on Tissue Reactions and Early and Late Effects of Radiation in Normal Tissues and Organs: Threshold Doses for Tissue Reactions in a Radiation Protection Context. ICRP Publication 118. Annals of the ICRP 41(1/2).', checked: true },
    icru78: { kind: 'report', cite: 'ICRU (2007). Prescribing, Recording, and Reporting Proton-Beam Therapy. ICRU Report 78. Journal of the ICRU 7(2).', checked: true },
  });

  // =====================================================================================================
  // Page helpers
  // =====================================================================================================
  const ILL = 'Every default on this page is an illustrative teaching value. Real radiobiological parameters are uncertain and depend on the tissue, the endpoint and the study they came from. Do not use anything here for a clinical decision.';
  const p1 = (t, cls) => h('p', { class: cls || 'prose', text: t });
  const TILE = (label, value, unit, id) => BL.ui.tile({ id: id || undefined, label: label, value: value, unit: unit || '' });
  const num = (id, label, unit, val, o, on) => {
    o = o || {};
    const stp = typeof o.step === 'number' ? o.step : Math.max(0.1, Math.pow(10, Math.floor(Math.log10(Math.abs(val) || 1)) - 1));
    return BL.ui.number({ id: id, label: label, value: val, unit: unit || null, step: stp, min: o.min, max: o.max, onChange: v => on(v) });
  };
  const seg = (id, items, cur, on) => BL.ui.seg({ id: id, items: items, value: cur, onChange: v => on(v) });
  const check = (id, label, val, on) => BL.ui.toggle({ id: id, label: label, value: !!val, check: true, onChange: v => on(v) });
  const table = (head, rows) => h('div', { class: 'scroll-x' }, h('table', { class: 'tbl' },
    h('thead', null, h('tr', null, head.map((t, k) => h('th', { class: k ? 'n' : null, text: t })))),
    h('tbody', null, rows.map(r => h('tr', null, r.map((c, k) => h('td', { class: k ? 'n' : null, text: c })))))));
  const big = (label, value, sub) => h('div', { class: 'card pad stack' }, h('span', { class: 'legend', text: label }), h('b', { class: 'num', style: 'font-size:28px;letter-spacing:-.01em', text: value }), sub ? h('span', { class: 'small muted', text: sub }) : null);
  const f1 = x => fmt.fix(x, 1), f2 = x => fmt.fix(x, 2), f3 = x => fmt.fix(x, 3);
  const sci = x => (x === 0 ? '0' : x < 1e-3 || x >= 1e5 ? x.toExponential(2).replace('e+', 'e') : fmt.sig(x, 3));
  const logS = x => (x > 0 ? fmt.fix(Math.log10(x), 2) : '< -300');
  function dots(pts, xr) { const o = []; for (const p of pts) { if (!(p[1] > 0)) continue; o.push([p[0] - xr, p[1]], [p[0] + xr, p[1]], [p[0], NaN]); } return o; }
  function range(a, b, n) { const o = []; for (let i = 0; i <= n; i++) o.push(a + (b - a) * i / n); return o; }

  // =====================================================================================================
  // Defaults, one object per tab
  // =====================================================================================================
  const DEF = {
    survival: { a: 0.3, b: 0.03, D0: 1.2, nt: 4, d: 2, nf: 30 },
    assay: { line: 'A', pe: 0.5, dishes: 3, aim: 100, seed: 12345, truth: false },
    bed: { n: 30, d: 2, ab: 3, n2: 15, err: 10 },
    compare: { n1: 30, d1: 2, n2: 20, d2: 2.75, abT: 10, abL: 3, fpw: 5, repop: false, alpha: 0.3, Tpot: 4, Tk: 28 },
    gap: { n: 35, d: 2, abT: 10, abL: 3, alpha: 0.3, Tpot: 4, Tk: 28, thT: 1.5, thL: 3, gap: 4, after: 15, interval: 6, nb: 30, dbid: 2 },
    doserate: { mode: 'const', R: 0.5, D: 60, thalf: 1.5, ab: 10, src: 59.4, srcUnit: 'd', R0: 0.07, pd: 1.5, pt: 0.5, pint: 3, pn: 8, ebn: 25, ebd: 1.8, hn: 4, hdT: 7, hdL: 5, abT: 10, abL: 3 },
    tcp: { logN: 9, a: 0.3, b: 0.03, d: 2, D: 60, sig: 0.25, v: 0.1, def: 0.2 },
    ntcp: { pair: 'equal', organ: 'serial', n: 0.1, m: 0.15, TD50: 65, D50: 65, g: 3, s: 1, A: [[20, 100]], B: [[70, 20], [7.5, 80]], Dt50: 60, gt: 2, TDn: 65, mn: 0.15, c: 0.7 },
    oxygen: { m: 3, K: 3, fh: 0.15, q: 0.5, a: 0.3, b: 0.03, d: 2, n: 30, N0: 9, Lp: 100, Rmax: 3, Dp: 60, rbe: 1.1, rbeX: 1.3 },
    course: { n: 30, d: 2, a: 0.3, b: 0.03, N0: 7, fh: 0.05, OER: 3, q: 0.5, Tk: 21, Tpot: 5, repair: false, repop: false, redist: false, reox: false, sens: '1' },
    risk: { dose: 10, coef: '' },
    mydvh: { kind: 'auto', n: 0.1, m: 0.15, TD50: 65, logN: 9, al: 0.3, be: 0.03, nf: 30, aT: -10 },
  };
  const clone = o => JSON.parse(JSON.stringify(o));
  // short names, so the twelve page tabs stay on one row at 1280 px; the page heading says the long name
  const TABS = [['survival', 'Survival'], ['assay', 'Assay'], ['bed', 'BED'], ['compare', 'Schedules'], ['gap', 'Gaps'], ['doserate', 'Dose rate'], ['tcp', 'TCP'], ['ntcp', 'NTCP'], ['oxygen', 'Oxygen'], ['course', 'Four Rs'], ['risk', 'Risk'], ['mydvh', 'My DVH']];
  // one line under the tabs: where to start on each page
  const TRY = { survival: 'Raise the dose per fraction and watch how much more the tumour survives than a 2 Gy course would leave.', assay: 'Run the virtual assay, then fit alpha and beta and compare them with the truth.',
    bed: 'Predict the dose per fraction that keeps the late effect with fewer fractions, then check it.', compare: 'Switch repopulation on and see which schedule the tumour prefers.',
    gap: 'Add a gap after fraction 15 and compare the ways of making up the lost dose.', doserate: 'Change the dose rate and read how much repair the course gets.',
    tcp: 'Put a small cold spot in the target and find the deficit that halves the tumour control.', ntcp: 'Compare two plans with the same mean dose: one of them has a hot spot.',
    oxygen: 'Raise the hypoxic fraction and see the dose you must add to compensate.', course: 'Switch the four Rs on one at a time and watch the survival move.',
    risk: 'Enter a dose and a risk coefficient you have read to see the expected number of cases.', mydvh: 'Load your own dose-volume histogram, or use the sample, to get gEUD and NTCP.' };

  // ---------- wave 3: missions and predictions ----------
  // Every call is guarded: the mission framework and BL.ui.predict may be missing (the Node harness, an older build).
  const W3 = {
    reg: false, pred: {},
    add(list) { if (this.reg || !BL.addMission) return; this.reg = true; for (const m of list) { try { BL.addMission(m); } catch (e) { /* one bad mission must not stop the page */ } } },
    done(id, o) { try { if (BL.missions && BL.missions.complete) BL.missions.complete(id, o || {}); } catch (e) { /* ignore */ } },
    prog(id, f, note) { try { if (BL.missions && BL.missions.progress) BL.missions.progress(id, f, note); } catch (e) { /* ignore */ } },
    step(id, i) { try { if (BL.missions && BL.missions.step) BL.missions.step(id, i); } catch (e) { /* ignore */ } },
    // a prediction card: the trainee types a number, presses the button and sees the live value; after(v, actual) records it
    predict(o, actual, after) {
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
      return h('div', { class: 'stack', id: o.id + '-card' }, p.el, btn);
    },
    miss(v, a) { return Math.abs(v - a) / Math.max(Math.abs(a), 1e-9); },   // relative miss of a prediction: 0 is exact
  };
  const MISSIONS = [
    { id: 'radbio-hypo-predict', section: 'radbio', title: 'Predict the hypofractionated dose', level: 1, preset: 'bed',
      goal: 'On the BED page, predict the dose per fraction that keeps the late-tissue effect of 30 × 2 Gy when it is given in 15 fractions, then check it against the calculation.',
      steps: ['Work out the BED of 30 × 2 Gy with the late α/β', 'Type your dose per fraction', 'Check it and read the explanation'],
      hint: 'Keep n d (1 + d / (α/β)) the same. A guess of 4 Gy is too high: the extra dose per fraction is paid for in effect.',
      learn: 'Fewer, larger fractions raise the BED of a late tissue faster than the total dose, so the dose per fraction rises by less than the number of fractions falls (30 to 15 fractions needs about 3.2 Gy, not 4 Gy).',
      stars: ['Prediction checked', 'Within 10 %', 'Within 3 %'] },
    { id: 'radbio-cold-spot', section: 'radbio', title: 'Halve the tumour control with a cold spot', level: 2, preset: 'tcp',
      goal: 'On the TCP page, find a cold spot with a dose deficit of 15 % or less that cuts the tumour control at least in half.',
      steps: ['Predict the TCP with the cold spot', 'Lower the deficit to 15 % or less', 'Shrink the volume and keep the loss above half'],
      hint: 'TCP is the product of survival over every clonogen, so a small volume at a lower dose can dominate.',
      learn: 'Tumour control needs every clonogen dead, and survival rises steeply as the dose falls, so a cold spot of a few per cent of the target can lose more control than a modest drop in mean dose. That is why coverage, not mean dose, is the planning criterion.',
      stars: ['Control at least halved', 'With a cold spot of 10 % of the target or less', 'With a cold spot of 5 % or less'] },
    { id: 'radbio-risk-calc', section: 'radbio', title: 'Turn a dose into expected cases', level: 1, preset: 'risk', roles: ['hp'],
      goal: 'On the risk page, enter an effective dose and a risk coefficient you have read from the source, and read the expected cases per 10 000 people.',
      steps: ['Read a risk coefficient from the source', 'Enter it with a dose', 'Change the dose and compare'],
      hint: 'The page prints no coefficient: take it from the publication named on the page.',
      learn: 'For protection, stochastic risk is taken as linear in dose with no threshold, so the expected cases scale directly with dose. It is a convention for low doses, not a prediction for one person.',
      stars: ['Risk calculated', 'Dose changed and recalculated', 'Three different doses compared'] },
  ];
  W3.add(MISSIONS);

  // =====================================================================================================
  // Tabs. Each takes (box, st, ctx) and returns nothing; ctx.chart(opts) makes a chart that is destroyed on leave.
  // =====================================================================================================
  function head(box, title, intro, limits) {
    box.appendChild(h('div', { class: 'stack' }, h('h3', { text: title }), p1(intro)));
    box.appendChild(h('div', { class: 'callout' }, h('p', { class: 'small', text: limits + ' ' + ILL })));
  }

  // ---------- 1. Cell survival ----------
  function tabSurvival(box, st, ctx) {
    head(box, 'Cell survival curves', 'The linear-quadratic model says that the logarithm of the surviving fraction falls as α times the dose plus β times the dose squared. The single-hit multi-target model, an older description, is shown for comparison.',
      'This page limits itself to acute doses in a well-oxygenated culture. The LQ model is usually trusted up to a few gray per fraction; at high doses per fraction a real curve bends towards a straight line.');
    const ctl = h('div', { class: 'stack' }), out = h('div', { class: 'stack' });
    const c1 = h('div'), c2 = h('div');
    ctx.rail.appendChild(ctl);
    box.appendChild(h('div', { class: 'split even' }, BL.ui.panel('One acute dose', [c1]), BL.ui.panel('The same dose given in fractions', [c2])));
    box.appendChild(out);
    const ch1 = ctx.chart(c1, { aspect: 0.62, maxH: 340 }), ch2 = ctx.chart(c2, { aspect: 0.62, maxH: 340 });
    ctl.appendChild(num('radbio-sv-a', 'α', 'Gy⁻¹', st.a, { step: 0.01, min: 0.001, w: '110px' }, v => { st.a = v; update(); }));
    ctl.appendChild(num('radbio-sv-b', 'β', 'Gy⁻²', st.b, { step: 0.005, min: 0, w: '110px' }, v => { st.b = v; update(); }));
    ctl.appendChild(num('radbio-sv-D0', 'Multi-target D₀', 'Gy', st.D0, { step: 0.1, min: 0.1, w: '110px' }, v => { st.D0 = v; update(); }));
    ctl.appendChild(num('radbio-sv-nt', 'Targets n', '', st.nt, { step: 1, min: 1, w: '90px' }, v => { st.nt = v; update(); }));
    ctl.appendChild(num('radbio-sv-d', 'Dose per fraction', 'Gy', st.d, { step: 0.25, min: 0.1, w: '110px' }, v => { st.d = v; update(); }));
    ctl.appendChild(num('radbio-sv-nf', 'Fractions', '', st.nf, { step: 1, min: 1, max: 60, w: '90px' }, v => { st.nf = Math.round(v); update(); }));
    function update() {
      const a = st.a, b = st.b, ab = b > 0 ? a / b : Infinity;
      const pts = range(0, 10, 100).map(D => [D, sf(D, a, b)]), mt = range(0, 10, 100).map(D => [D, sfMT(D, st.D0, st.nt)]);
      ch1.set({ x: { label: 'dose, Gy', name: 'dose', unit: 'Gy', min: 0, max: 10 }, y: { label: 'surviving fraction', log: true, decades: 4, name: 'S' },
        series: [{ name: 'Linear-quadratic', color: '--s1', pts: pts }, { name: 'Single-hit multi-target', color: '--s2', dash: [5, 4], pts: mt }, { name: 'S at ' + st.d + ' Gy (LQ)', color: '--s3', markers: 'circle', markerSize: 5.5, width: 0.001, pts: [[Math.min(st.d, 10), sf(Math.min(st.d, 10), a, b)]] }], marks: isFinite(ab) && ab < 10 ? [{ x: ab, label: 'α/β' }] : [], label: 'Surviving fraction against dose' });
      const Dmax = Math.max(10, st.nf * st.d), ac = range(0, Dmax, 120).map(D => [D, sf(D, a, b)]), fr = [];
      for (let k = 0; k <= st.nf; k++) fr.push([k * st.d, sfFrac(k, st.d, a, b)]);
      ch2.set({ x: { label: 'total dose, Gy', name: 'dose', unit: 'Gy', min: 0 }, y: { label: 'surviving fraction', log: true, decades: 14, name: 'S' },
        series: [{ name: 'Fractionated, ' + st.d + ' Gy each', color: '--s1', pts: fr }, { name: 'Same total dose, acute', color: '--s2', dash: [5, 4], pts: ac }, { name: 'End of the course', color: '--s3', markers: 'circle', markerSize: 5.5, width: 0.001, pts: [[st.nf * st.d, sfFrac(st.nf, st.d, a, b)]] }], label: 'Fractionation repeats the shoulder' });
      BL.clear(out);
      const D10 = doseForSF(0.1, a, b), sfF = sfFrac(st.nf, st.d, a, b), tot = st.nf * st.d;
      out.appendChild(h('div', { class: 'card pad stack' }, h('div', { class: 'ui-tiles' },
        TILE('α/β', isFinite(ab) ? f2(ab) : '∞', 'Gy'), TILE('S at 2 Gy, LQ', f3(sf(2, a, b))), TILE('S at 2 Gy, multi-target', f3(sfMT(2, st.D0, st.nt))), TILE('Dose for 10% survival', f2(D10), 'Gy'),
        TILE('log₁₀ S after the course', fmt.fix(Math.log10(sfF), 2)), TILE('log₁₀ S, same dose acute', fmt.fix(-(a * tot + b * tot * tot) / Math.LN10, 1)),
        TILE('Fractions of ' + st.d + ' Gy for 10⁻⁶', isFinite(Math.log(1e6) / (a * st.d + b * st.d * st.d)) ? fmt.fix(Math.log(1e6) / (a * st.d + b * st.d * st.d), 1) : '–'))));
      out.appendChild(h('div', { class: 'card pad stack' }, h('h4', { text: 'What to notice' }),
        p1('The α term is single-track kill and does not depend on dose rate or fractionation. The β term is kill by the combination of two separate sublethal events, so it grows with the square of the dose and is the part that repair can undo between fractions. α/β is the dose at which the two contributions are equal (αD = βD²); a low α/β means a curve that bends strongly.'),
        p1('Fractionation lets repair happen between doses, so each fraction starts again at the shoulder of the curve. The surviving fraction after n equal fractions is (S(d))ⁿ, a straight line on the log scale with slope set by the dose per fraction. That straight line lies far above the single acute curve for the same total dose, which is why dose per fraction matters so much for tissues with a low α/β. The multi-target curve has a shoulder too (extrapolation number n, width D₀) but is straight at high dose, unlike the continuously bending LQ curve.'),
        p1('Reading: Joiner and van der Kogel, Basic Clinical Radiobiology; Hall and Giaccia, Radiobiology for the Radiologist; Podgorsak, chapter 14.', 'small muted')));
    }
    update();
  }

  // ---------- 2. Virtual clonogenic assay ----------
  const LINES = { A: { a: 0.2, b: 0.06, name: 'Cell line A (low α/β, bends strongly)' }, B: { a: 0.35, b: 0.035, name: 'Cell line B (high α/β)' }, C: { a: 0.15, b: 0.04, name: 'Cell line C (resistant)' } };
  const ASSAY_DOSES = [0, 1, 2, 3, 4, 6, 8];
  function tabAssay(box, st, ctx) {
    head(box, 'A virtual clonogenic assay', 'Cells are plated at several doses, left to grow, and the colonies counted. Each dish count is a Poisson random number, so the fitted α and β carry an uncertainty. Run the assay, then change the number of dishes or the seed and see how the intervals behave.',
      'The fit is a maximum-likelihood fit to Poisson counts with the plating efficiency as a third free parameter; the intervals are Wald (normal approximation) intervals. Real dishes scatter more than Poisson (pipetting, clumps, ageing of the stock), so real intervals are wider than these.');
    const ctl = h('div', { class: 'stack' }), tbl = h('div'), res = h('div', { class: 'stack' }), cbox = h('div');
    ctx.rail.appendChild(ctl);
    box.appendChild(h('div', { class: 'split even' }, BL.ui.panel('Survival data and fit', [cbox]), h('div', { class: 'stack' }, res)));
    box.appendChild(BL.ui.panel('Counts', [tbl]));
    const ch = ctx.chart(cbox, { aspect: 0.7, maxH: 360 });
    ctl.appendChild(BL.ui.field('Cell line (hidden truth)', seg('radbio-as-line', Object.keys(LINES).map(k => [k, k]), st.line, v => { st.line = v; update(); })));
    ctl.appendChild(num('radbio-as-pe', 'Plating efficiency', 'fraction', st.pe, { step: 0.05, min: 0.01, max: 1, w: '110px' }, v => { st.pe = v; update(); }));
    ctl.appendChild(num('radbio-as-dishes', 'Dishes per dose', '', st.dishes, { step: 1, min: 1, max: 12, w: '90px' }, v => { st.dishes = Math.round(v); update(); }));
    ctl.appendChild(num('radbio-as-aim', 'Colonies aimed at per dish', '', st.aim, { step: 10, min: 5, max: 1000, w: '110px' }, v => { st.aim = v; update(); }));
    ctl.appendChild(h('button', { class: 'btn primary', type: 'button', id: 'radbio-as-run', text: 'Run a new assay', on: { click: () => { st.seed = (Math.random() * 1e9) | 0; update(); } } }));
    ctl.appendChild(check('radbio-as-truth', 'Show the true curve', st.truth, v => { st.truth = v; update(); }));
    function update() {
      const L = LINES[st.line] || LINES.A;
      const rows = assayRun({ seed: st.seed, doses: ASSAY_DOSES, dishes: st.dishes, aim: st.aim, pe: st.pe, a: L.a, b: L.b });
      const fit = assayFit(rows);
      st.last = fit; ctx.last = { rows: rows, fit: fit };
      const c0 = rows[0].counts.reduce((p, q) => p + q, 0), n0 = rows[0].plated * rows[0].counts.length, peM = c0 / n0;
      const data = rows.map(r => { const c = r.counts.reduce((p, q) => p + q, 0); return { D: r.D, S: c / (r.plated * r.counts.length) / peM, c: c }; });
      const series = [{ name: 'Measured (control counts set S = 1)', color: '--s1', width: 4, pts: dots(data.filter(x => x.c > 0).map(x => [x.D, x.S]), 0.07) }];
      if (fit) series.push({ name: 'Fitted LQ', color: '--s2', pts: range(0, 8, 80).map(D => [D, sf(D, fit.a, fit.b)]) });
      if (st.truth) series.push({ name: 'True curve', color: '--s3', dash: [5, 4], pts: range(0, 8, 80).map(D => [D, sf(D, L.a, L.b)]) });
      ch.set({ x: { label: 'dose, Gy', name: 'dose', unit: 'Gy', min: 0, max: 8 }, y: { label: 'surviving fraction', log: true, decades: 3.5, name: 'S' }, series: series, legendAlways: true, label: 'Clonogenic survival data with a fitted curve' });
      BL.clear(res);
      if (!fit) { res.appendChild(h('div', { class: 'callout warn' }, h('p', { text: 'The fit did not converge for these data. Plate more cells or use more dishes.' }))); }
      else {
        const ok = (v, lo, hi) => (v >= lo && v <= hi ? 'inside' : 'outside');
        res.appendChild(h('div', { class: 'card pad stack' }, h('span', { class: 'legend', text: 'Fitted parameters, 95% intervals' }), h('div', { class: 'ui-tiles' },
          TILE('α', f3(fit.a), 'Gy⁻¹'), TILE('interval', f3(fit.aLo) + ' to ' + f3(fit.aHi)),
          TILE('β', f3(fit.b), 'Gy⁻²'), TILE('interval', f3(fit.bLo) + ' to ' + f3(fit.bHi)),
          TILE('α/β', fit.abOk ? f1(fit.ab) : 'not determined', fit.abOk ? 'Gy' : ''), TILE('interval', fit.abOk ? f1(fit.abLo) + ' to ' + f1(fit.abHi) : 'β interval includes 0'),
          TILE('Plating efficiency (fit)', f3(fit.pe)), TILE('Correlation of α and β', f2(fit.corr)))));
        if (st.truth) res.appendChild(h('div', { class: 'callout' }, h('p', { class: 'small', text: 'True α = ' + L.a + ' Gy⁻¹ (' + ok(L.a, fit.aLo, fit.aHi) + ' its interval), true β = ' + L.b + ' Gy⁻² (' + ok(L.b, fit.bLo, fit.bHi) + ' its interval). About one assay in twenty misses an interval by chance.' })));
        res.appendChild(h('div', { class: 'card pad stack' }, h('h4', { text: 'How the interval is made' }),
          p1('The log of the expected count in dish i is ln(plated cells) + c − αD − βD². Newton iterations on the Poisson likelihood give α, β and c. The inverse of the Fisher information, Σ μᵢ xᵢxᵢᵀ with x = (1, −D, −D²), is the covariance matrix; the interval is the estimate ± 1.96 standard errors. For α/β the standard error is propagated with the covariance of α and β.', 'small'),
          p1('α and β are strongly anti-correlated: the data fix the curve well but can trade a little α for a little β. That is why α/β from one assay is poorly determined, and why its interval is far wider than that of either parameter.', 'small')));
      }
      BL.clear(tbl);
      tbl.appendChild(table(['Dose, Gy', 'Cells plated', 'Colonies per dish', 'Mean', 'S, from the control'], data.map((x, i) => [String(rows[i].D), fmt.int(rows[i].plated), rows[i].counts.join(', '), f1(x.c / rows[i].counts.length), x.c > 0 ? sci(x.S) : '0'])));
    }
    update();
  }

  // ---------- 3. Isoeffect ----------
  function tabBed(box, st, ctx) {
    head(box, 'Biologically effective dose and equivalent dose in 2 Gy fractions', 'BED = n d (1 + d/(α/β)) is the dose that would give the same effect if it were delivered in infinitely small fractions. EQD2 is the total dose in 2 Gy fractions that would give the same effect: EQD2 = BED / (1 + 2/(α/β)).',
      'Two schedules are equal only for the one tissue and endpoint whose α/β is used, and only where the LQ model holds. Neither BED nor EQD2 includes repopulation or incomplete repair unless a later page adds them.');
    const ctl = h('div', { class: 'stack' }), out = h('div', { class: 'stack' });
    ctx.rail.appendChild(ctl); box.appendChild(out);
    ctl.appendChild(num('radbio-bed-n', 'Fractions n', '', st.n, { step: 1, min: 1, w: '90px' }, v => { st.n = Math.round(v); update(); }));
    ctl.appendChild(num('radbio-bed-d', 'Dose per fraction d', 'Gy', st.d, { step: 0.25, min: 0.1, w: '110px' }, v => { st.d = v; update(); }));
    ctl.appendChild(num('radbio-bed-ab', 'α/β', 'Gy', st.ab, { step: 0.5, min: 0.5, w: '100px' }, v => { st.ab = v; update(); }));
    ctl.appendChild(BL.ui.field('Quick values', seg('radbio-bed-q', [[3, 'late, 3 Gy'], [10, 'tumour, 10 Gy'], [1.5, 'low, 1.5 Gy']], st.ab, v => { st.ab = +v; { const f = BL.$('radbio-bed-ab-field'); if (f) f.value = +v; } update(); })));
    ctl.appendChild(num('radbio-bed-n2', 'Hypofractionated: fractions', '', st.n2, { step: 1, min: 1, w: '110px' }, v => { st.n2 = Math.round(v); update(); }));
    ctl.appendChild(num('radbio-bed-err', 'Dose error or hot spot', '%', st.err, { step: 1, w: '100px' }, v => { st.err = v; update(); }));
    const d2Now = () => dPerFraction(bed(st.n, st.d, st.ab), st.n2, st.ab);
    const pcBed = W3.predict({ id: 'radbio-pred-bed', prompt: 'For this schedule and α/β, what dose per fraction keeps the same effect in the number of fractions called "Hypofractionated"?', unit: 'Gy', relative: true, tolerance: 0.1, format: v => fmt.fix(v, 2) },
      d2Now, (v, a) => { const m = W3.miss(v, a); W3.pred.bed = { v: v, a: a }; W3.step('radbio-hypo-predict', 2); W3.done('radbio-hypo-predict', { stars: 1 + (m <= 0.1 ? 1 : 0) + (m <= 0.03 ? 1 : 0), value: a, unit: 'Gy' }); });
    if (pcBed) box.appendChild(pcBed);
    const isoBox = h('div'); box.appendChild(BL.ui.panel('Isoeffect curve: total dose that gives the same BED', [isoBox], { span: 'all', id: 'radbio-bed-iso' }));
    const chI = ctx.chart(isoBox, { aspect: 0.5, maxH: 320 });
    function update() {
      BL.clear(out);
      { const B0 = bed(st.n, st.d, st.ab), oth = st.ab === 3 ? 10 : st.ab === 10 ? 3 : 10, ds = range(0.5, 20, 78);
        chI.set({ x: { label: 'dose per fraction', name: 'd', unit: 'Gy', min: 0, max: 20 }, y: { label: 'total dose for the same effect', name: 'total', unit: 'Gy', min: 0 },
          series: [{ name: 'α/β = ' + st.ab + ' Gy (the BED of this schedule)', color: '--s1', pts: ds.map(d => [d, B0 / (1 + d / st.ab)]) }, { name: 'α/β = ' + oth + ' Gy, same BED value', color: '--s2', dash: [5, 4], pts: ds.map(d => [d, B0 / (1 + d / oth)]) }, { name: 'This schedule', color: '--s3', markers: 'circle', markerSize: 5.5, width: 0.001, pts: [[st.d, st.n * st.d]] }],
          legendAlways: true, label: 'Isoeffect curve: total dose against dose per fraction for a fixed BED' }); }
      const B = bed(st.n, st.d, st.ab), E = B / (1 + 2 / st.ab), tot = st.n * st.d;
      out.appendChild(h('div', { class: 'card pad stack' }, h('div', { class: 'ui-tiles' }, TILE('Total dose', f2(tot), 'Gy'), TILE('BED', f2(B), 'Gy'), TILE('EQD2', f2(E), 'Gy'),
        TILE('Relative effectiveness, BED / dose', f3(B / tot)))));
      // the equivalent hypofractionated schedule, for this tissue and for the other tissue
      const d2 = dPerFraction(B, st.n2, st.ab), tot2 = d2 * st.n2, other = st.ab === 3 ? 10 : st.ab === 10 ? 3 : 10;
      const rows = [[String(st.n) + ' × ' + f2(st.d), f2(tot), f2(bed(st.n, st.d, st.ab)), f2(eqd2(st.n, st.d, st.ab)), f2(eqd2(st.n, st.d, other))],
        [String(st.n2) + ' × ' + f2(d2), f2(tot2), f2(bed(st.n2, d2, st.ab)), f2(eqd2(st.n2, d2, st.ab)), f2(eqd2(st.n2, d2, other))]];
      out.appendChild(h('div', { class: 'card pad stack' }, h('h4', { text: 'The equivalent hypofractionated schedule' }),
        p1('To keep the same effect in this tissue (α/β = ' + st.ab + ' Gy) with ' + st.n2 + ' fractions, the dose per fraction must be d₂ = (α/β)/2 × [−1 + √(1 + 4 BED / (n₂ α/β))] = ' + f3(d2) + ' Gy, a total of ' + f2(tot2) + ' Gy.', 'small'),
        table(['Schedule', 'Total, Gy', 'BED (α/β = ' + st.ab + '), Gy', 'EQD2 (α/β = ' + st.ab + '), Gy', 'EQD2 for α/β = ' + other + ', Gy'], rows),
        p1('The last column shows what the schedule does to a tissue with the other α/β. If the first schedule is the late-tissue constraint, a hypofractionated schedule with the same late effect gives a higher tumour effect when the tumour α/β is higher than the late tissue α/β, and a lower tumour effect when it is lower (the case argued for some slowly proliferating tumours).', 'small')));
      // dose-per-fraction error and the hot spot
      const e = st.err / 100, lines = [];
      for (const ee of [e, 0.05, 0.10, 0.20].filter((v, i, a) => a.indexOf(v) === i)) {
        const df = st.d * (1 + ee), gain = (df * (1 + df / st.ab)) / (st.d * (1 + st.d / st.ab)) - 1, gainT = (df * (1 + df / 10)) / (st.d * (1 + st.d / 10)) - 1;
        lines.push([fmt.fix(ee * 100, 0) + '% in every fraction', f2(st.n * df), fmt.fix(100 * gain, 1) + '%', fmt.fix(100 * gainT, 1) + '%']);
      }
      out.appendChild(h('div', { class: 'card pad stack' }, h('h4', { text: 'A dose-per-fraction error, or a hot spot: double trouble' }),
        p1('A volume that gets (1 + ε) times the intended dose in each fraction receives more total dose and a bigger dose per fraction. The BED rises by (1 + ε)(1 + d(1 + ε)/(α/β)) / (1 + d/(α/β)) − 1, which is larger than ε, and larger the lower the α/β. With this schedule (α/β = ' + st.ab + ' Gy, so the fraction is ' + f2(st.d) + ' Gy):', 'small'),
        table(['Error', 'Total dose, Gy', 'Rise in BED, this α/β', 'Rise in BED, α/β = 10 Gy'], lines),
        p1('This is why a 5% hot spot in a late-responding organ matters more than the 5% dose figure suggests, and why a hot spot is worse in a hypofractionated plan than in a conventional one. For a single fraction in error, rather than all of them, the rise in BED is that fraction’s share of the total.', 'small'),
        p1('Reading: Fowler 1989 and Joiner and van der Kogel; the IAEA handbook, chapter 14.', 'small muted')));
    }
    update();
  }

  // ---------- 4. Schedule comparison ----------
  function schedule(n, d, fpw) { const days = []; for (let i = 0; i < n; i++) days.push(Math.floor(i / fpw) * 7 + (i % fpw)); return days; }
  function tabCompare(box, st, ctx) {
    head(box, 'Comparing two schedules', 'Enter two schedules and read the effect in tumour and in late-responding tissue. The comparison is the one a planner makes when a hypofractionated schedule is proposed in place of a conventional one.',
      'Each row assumes full repair between fractions (one fraction a day) and uses the α/β values entered. The repopulation correction, if switched on, subtracts K × (T − Tk) from the tumour BED with K = ln 2 / (α T_pot), applied only after the kick-off time.');
    const ctl = h('div', { class: 'stack' }), ctl2 = h('div', { class: 'stack' }), out = h('div', { class: 'stack' });
    ctx.rail.appendChild(ctl); ctx.rail.appendChild(ctl2); box.appendChild(out);
    const mk = (k, label, unit, o, w) => num('radbio-cmp-' + k, label, unit, st[k], Object.assign({ w: w || '95px' }, o), v => { st[k] = v; update(); });
    ctl.appendChild(mk('n1', 'Schedule A fractions', '', { step: 1, min: 1 })); ctl.appendChild(mk('d1', 'A dose per fraction', 'Gy', { step: 0.25, min: 0.1 }, '100px'));
    ctl.appendChild(mk('n2', 'Schedule B fractions', '', { step: 1, min: 1 })); ctl.appendChild(mk('d2', 'B dose per fraction', 'Gy', { step: 0.25, min: 0.1 }, '100px'));
    ctl.appendChild(mk('fpw', 'Fractions per week', '', { step: 1, min: 1, max: 7 }, '90px'));
    ctl2.appendChild(mk('abT', 'Tumour α/β', 'Gy', { step: 0.5, min: 0.5 })); ctl2.appendChild(mk('abL', 'Late tissue α/β', 'Gy', { step: 0.5, min: 0.5 }));
    ctl2.appendChild(check('radbio-cmp-repop', 'Include tumour repopulation', st.repop, v => { st.repop = v; update(); }));
    ctl2.appendChild(mk('alpha', 'Tumour α', 'Gy⁻¹', { step: 0.05, min: 0.01 })); ctl2.appendChild(mk('Tpot', 'Potential doubling time', 'days', { step: 0.5, min: 0.5 }, '100px')); ctl2.appendChild(mk('Tk', 'Kick-off time', 'days', { step: 1, min: 0 }));
    function update() {
      BL.clear(out);
      const K = kRepop(st.alpha, st.Tpot), fpw = Math.max(1, Math.min(7, Math.round(st.fpw)));
      const row = (name, n, d) => {
        const days = schedule(n, d, fpw), T = days[days.length - 1] + 1, bt = bed(n, d, st.abT), bl = bed(n, d, st.abL), btR = st.repop ? bt - K * Math.max(0, T - st.Tk) : bt;
        return { name: name, n: n, d: d, tot: n * d, T: T, bt: btR, bl: bl, et: eqdFromBed(btR, st.abT), el: eqdFromBed(bl, st.abL) };
      };
      const A = row('A', st.n1, st.d1), B = row('B', st.n2, st.d2);
      out.appendChild(h('div', { class: 'card pad stack' }, table(['', 'Schedule A', 'Schedule B', 'B − A'], [
        ['Fractions × dose', A.n + ' × ' + f2(A.d) + ' Gy', B.n + ' × ' + f2(B.d) + ' Gy', ''],
        ['Total dose, Gy', f2(A.tot), f2(B.tot), f2(B.tot - A.tot)],
        ['Overall time, days', String(A.T), String(B.T), String(B.T - A.T)],
        ['Tumour BED, Gy', f1(A.bt), f1(B.bt), f1(B.bt - A.bt)], ['Tumour EQD2, Gy', f1(A.et), f1(B.et), f1(B.et - A.et)],
        ['Late-tissue BED, Gy', f1(A.bl), f1(B.bl), f1(B.bl - A.bl)], ['Late-tissue EQD2, Gy', f1(A.el), f1(B.el), f1(B.el - A.el)]])));
      const dm = dPerFraction(A.bl, B.n, st.abL), Bm = row('B matched', B.n, dm);
      const verdict = (B.et >= A.et - 0.05 ? 'The tumour effect of B is at least that of A' : 'The tumour effect of B is lower than that of A') + (B.el > A.el + 0.05 ? ', but late tissue receives more effect, by ' + f1(B.el - A.el) + ' Gy EQD2.' : B.el < A.el - 0.05 ? ', and late tissue receives less effect.' : ', and late tissue receives the same effect.');
      out.appendChild(h('div', { class: 'callout' }, h('p', { text: verdict })));
      out.appendChild(h('div', { class: 'card pad stack' }, h('h4', { text: 'Schedule B made safe for late tissue' }),
        p1('In ' + B.n + ' fractions, the dose per fraction that gives late tissue the same BED as schedule A is ' + f3(dm) + ' Gy (total ' + f2(dm * B.n) + ' Gy). That schedule gives the tumour an EQD2 of ' + f1(Bm.et) + ' Gy against ' + f1(A.et) + ' Gy for A: ' + (Bm.et >= A.et ? 'a gain for the tumour at the same late-tissue risk.' : 'a loss for the tumour at the same late-tissue risk.'), 'small'),
        p1('This is the usual logic for a hypofractionation trial: choose the dose per fraction so that late tissue is no worse, and ask whether the tumour is better or the same. It rests on both α/β values, which is where the uncertainty lies.', 'small')));
    }
    update();
  }

  // ---------- 5. Time: repopulation, gaps, incomplete repair ----------
  function tabGap(box, st, ctx) {
    head(box, 'Overall time, repopulation and gaps', 'After a kick-off time, surviving tumour cells speed up their regrowth, and every extra day costs a roughly fixed amount of dose, K = ln 2 / (α T_pot). When treatment is interrupted the fractions that were not given must be made up somehow, and each way of doing so has a price in late tissue.',
      'Fractions are given on weekdays only unless the option says otherwise, and repopulation is applied as a lump subtraction after the kick-off time. All the half-times and times below are illustrative. The six-hour gap between two fractions on one day is a common rule of thumb; with the half-time entered here it is not enough to avoid all penalty.');
    const c1 = h('div', { class: 'row' }), c2 = h('div', { class: 'row' }), out = h('div', { class: 'stack' }), ig = h('div'), gg = h('div');
    box.appendChild(c1); box.appendChild(c2); box.appendChild(out);
    box.appendChild(h('div', { class: 'split even' }, BL.ui.panel('Dose lost to a gap, with no compensation', [gg]), BL.ui.panel('Two fractions a day: the late-tissue effect against the interval', [ig])));
    const chG = ctx.chart(gg, { aspect: 0.6, maxH: 320 }), chI = ctx.chart(ig, { aspect: 0.6, maxH: 320 });
    const mk = (row, k, label, unit, o, w) => row.appendChild(num('radbio-gap-' + k, label, unit, st[k], Object.assign({ w: w || '95px' }, o), v => { st[k] = v; update(); }));
    mk(c1, 'n', 'Fractions', '', { step: 1, min: 2 }); mk(c1, 'd', 'Dose per fraction', 'Gy', { step: 0.25, min: 0.1 }, '100px'); mk(c1, 'gap', 'Gap', 'working days', { step: 1, min: 0 }, '90px'); mk(c1, 'after', 'Gap after fraction', '', { step: 1, min: 1 }, '90px'); mk(c1, 'interval', 'Interval, two a day', 'h', { step: 0.5, min: 1 }, '90px');
    mk(c2, 'abT', 'Tumour α/β', 'Gy', { step: 0.5, min: 0.5 }); mk(c2, 'abL', 'Late α/β', 'Gy', { step: 0.5, min: 0.5 }); mk(c2, 'alpha', 'Tumour α', 'Gy⁻¹', { step: 0.05, min: 0.01 }); mk(c2, 'Tpot', 'T_pot', 'days', { step: 0.5, min: 0.5 }); mk(c2, 'Tk', 'Kick-off Tk', 'days', { step: 1, min: 0 });
    mk(c2, 'thT', 'Tumour repair half-time', 'h', { step: 0.25, min: 0.1 }, '100px'); mk(c2, 'thL', 'Late repair half-time', 'h', { step: 0.25, min: 0.1 }, '100px');
    function update() {
      BL.clear(out);
      const o = { n: Math.round(st.n), d: st.d, abT: st.abT, abL: st.abL, alpha: st.alpha, Tpot: st.Tpot, Tk: st.Tk, thT: st.thT, thL: st.thL, gap: Math.round(st.gap), after: Math.round(st.after), interval: st.interval };
      const K = kRepop(st.alpha, st.Tpot), rows = gapFix(o), ref = rows[0].r;
      out.appendChild(h('div', { class: 'card pad stack' }, h('div', { class: 'ui-tiles' }, TILE('K, dose lost per day', f2(K), 'Gy/day'), TILE('Planned time', String(ref.T), 'days'), TILE('Planned tumour EQD2', f1(ref.eqd2T), 'Gy'), TILE('Planned late EQD2', f1(ref.eqd2L), 'Gy'))));
      out.appendChild(h('div', { class: 'card pad stack' }, h('h4', { text: 'Options for a gap of ' + o.gap + ' working day' + (o.gap === 1 ? '' : 's') + ' after fraction ' + o.after }),
        table(['Option', 'Fractions', 'Time, days', 'Tumour EQD2, Gy', 'Change', 'Late EQD2, Gy', 'Change'], rows.map(x => [x.name, String(x.r.n), String(x.r.T), f1(x.r.eqd2T), (x.r.eqd2T - ref.eqd2T >= 0 ? '+' : '−') + f2(Math.abs(x.r.eqd2T - ref.eqd2T)), f1(x.r.eqd2L), (x.r.eqd2L - ref.eqd2L >= 0 ? '+' : '−') + f2(Math.abs(x.r.eqd2L - ref.eqd2L))])),
        h('ul', { class: 'prose small' }, rows.slice(1).map(x => h('li', null, h('b', { text: x.name + '. ' }), x.note)))));
      out.appendChild(h('div', { class: 'card pad stack' }, h('h4', { text: 'Reading the table' }),
        p1('What a gap costs the tumour depends on the overall time of the course, not on where the gap falls. If the course still ends before the kick-off time the delay costs nothing; once the overall time is past it, every calendar day added (a gap across a weekend adds the weekend too) costs about K. Weekend treatment recovers the time with no late-tissue penalty but needs staff and a machine at the weekend. Two fractions a day recovers time without extra days but, if the interval is short, repair is incomplete and late tissue gets more effect. Extra fractions restore the tumour dose but add dose to late tissue and lengthen the course, so repopulation takes back part of what they add.', 'small'),
        p1('The cost is calculated with the half-times and α/β above. If the late tissue repairs slowly, or has a low α/β, the penalty of two a day is larger. A departmental policy for gaps is normally set before treatment starts, by the oncologist, with the physicist supplying exactly this calculation.', 'small')));
      // chart 1: dose lost against gap length
      const loss = [], lossN = [];
      for (let g = 0; g <= 12; g++) { const r = gapFix(Object.assign({}, o, { gap: g })), x = r[1].r; loss.push([g, ref.eqd2T - x.eqd2T]); }
      chG.set({ x: { label: 'gap, working days', name: 'gap', unit: 'days', min: 0, max: 12 }, y: { label: 'tumour EQD2 lost, Gy', name: 'lost', unit: 'Gy', min: 0 }, series: [{ name: 'No compensation', color: '--s1', pts: loss }], label: 'Tumour EQD2 lost against the length of the gap' });
      // chart 2: late EQD2 against interval for two fractions a day
      const nn = Math.round(st.nb || 30), dd = st.dbid || 2, pts = [], full = [], base = eqdFromBed(bed(nn, dd, st.abL), st.abL);
      for (let iv = 1; iv <= 24; iv += 1) {
        const doses = [], times = [];
        for (let i = 0; i < nn; i++) { const day = wdDay(Math.floor(i / 2)); doses.push(dd); times.push(day * 24 + 9 + (i % 2) * iv); }
        pts.push([iv, eqdFromBed(bedSchedule(doses, times, st.thL, st.abL).bed, st.abL)]); full.push([iv, base]);
      }
      chI.set({ x: { label: 'interval between the two fractions, h', name: 'interval', unit: 'h', min: 1, max: 24 }, y: { label: 'late-tissue EQD2 of ' + nn + ' × ' + dd + ' Gy, Gy', name: 'EQD2', unit: 'Gy', min: Math.floor(base * 0.95) }, series: [{ name: 'Two a day, incomplete repair', color: '--s1', pts: pts }, { name: 'Full repair', color: '--s2', dash: [5, 4], pts: full }], marks: [{ x: 6, label: '6 h' }], label: 'Late-tissue effect against the interval between fractions' });
    }
    update();
  }

  // ---------- 6. Dose rate ----------
  function tabDoserate(box, st, ctx) {
    head(box, 'Dose rate, protraction and brachytherapy', 'When dose is given slowly, repair goes on during the irradiation. The Lea-Catcheside factor g, between 0 and 1, multiplies the quadratic term: BED = D (1 + g D / (α/β)). For a constant dose rate R over a time T with repair rate μ = ln 2 / T½, g = 2 (μT − 1 + e^(−μT)) / (μT)².',
      'Single-exponential repair only; a real tissue has a fast and a slow component. Repopulation during a long implant is ignored here, and so is any change in the cell cycle during the exposure.');
    const ctl = h('div', { class: 'stack' }), ctl2 = h('div', { class: 'stack' }), out = h('div', { class: 'stack' }), gb = h('div');
    ctx.rail.appendChild(ctl); ctx.rail.appendChild(ctl2); box.appendChild(out);
    box.appendChild(BL.ui.panel('The protraction factor against the duration of the exposure', [gb]));
    const chG = ctx.chart(gb, { aspect: 0.5, maxH: 300 });
    ctl.appendChild(BL.ui.field('Source', seg('radbio-dr-mode', [['const', 'Temporary LDR'], ['perm', 'Permanent implant'], ['pulsed', 'Pulsed'], ['hdr', 'Combine with beam']], st.mode, v => { st.mode = v; update(); })));
    ctl.appendChild(num('radbio-dr-th', 'Repair half-time', 'h', st.thalf, { step: 0.25, min: 0.1, w: '100px' }, v => { st.thalf = v; update(); }));
    ctl.appendChild(num('radbio-dr-ab', 'α/β', 'Gy', st.ab, { step: 0.5, min: 0.5, w: '90px' }, v => { st.ab = v; update(); }));
    function inputs() {
      BL.clear(ctl2);
      const mk = (k, label, unit, o, w) => ctl2.appendChild(num('radbio-dr-' + k, label, unit, st[k], Object.assign({ w: w || '95px' }, o), v => { st[k] = v; update(); }));
      if (st.mode === 'const') { mk('R', 'Dose rate', 'Gy/h', { step: 0.05, min: 0.01 }); mk('D', 'Prescribed dose', 'Gy', { step: 5, min: 1 }); }
      else if (st.mode === 'perm') {
        mk('R0', 'Initial dose rate', 'Gy/h', { step: 0.005, min: 0.001 }, '105px');
        ctl2.appendChild(BL.ui.field('Source half-life (typical)', seg('radbio-dr-src', [[17, '17 days'], [59.4, '59.4 days']], st.src, v => { st.src = +v; update(); })));
      }
      else if (st.mode === 'pulsed') { mk('pd', 'Dose per pulse', 'Gy', { step: 0.1, min: 0.1 }); mk('pt', 'Pulse duration', 'h', { step: 0.1, min: 0.05 }); mk('pint', 'Pulse every', 'h', { step: 0.5, min: 0.1 }); mk('pn', 'Pulses', '', { step: 1, min: 1 }, '80px'); }
      else { mk('ebn', 'Beam fractions', '', { step: 1, min: 0 }, '90px'); mk('ebd', 'Beam dose per fraction', 'Gy', { step: 0.1, min: 0 }, '105px'); mk('hn', 'HDR fractions', '', { step: 1, min: 0 }, '90px'); mk('hdT', 'HDR dose per fraction, target', 'Gy', { step: 0.5, min: 0 }, '110px'); mk('hdL', 'HDR dose per fraction, organ', 'Gy', { step: 0.5, min: 0 }, '110px'); mk('abT', 'Tumour α/β', 'Gy', { step: 0.5, min: 0.5 }, '90px'); mk('abL', 'Organ α/β', 'Gy', { step: 0.5, min: 0.5 }, '90px'); }
    }
    let lastMode = null;
    function update() {
      if (lastMode !== st.mode) { inputs(); lastMode = st.mode; }
      BL.clear(out);
      let r = null, extra = null;
      if (st.mode === 'const') {
        const T = st.D / st.R; r = bedContinuous(st.R, T, st.thalf, st.ab);
        extra = ['Duration', f1(T), 'h (' + f1(T / 24) + ' days)'];
      } else if (st.mode === 'perm') {
        const lam = LN2 / (st.src * 24); r = bedPermanent(st.R0, lam, st.thalf, st.ab);
        extra = ['Dose to infinity', f1(r.D), 'Gy'];
      } else if (st.mode === 'pulsed') {
        r = bedPulsed(Math.round(st.pn), st.pd, st.pt, st.pint, st.thalf, st.ab); extra = ['Total dose', f1(r.D), 'Gy in ' + fmt.fix((Math.round(st.pn) - 1) * st.pint + st.pt, 1) + ' h'];
      }
      if (r) {
        const E = eqdFromBed(r.bed, st.ab);
        out.appendChild(h('div', { class: 'card pad stack' }, h('div', { class: 'ui-tiles' }, TILE(extra[0], extra[1], extra[2]), TILE('Protraction factor g', f3(r.g)), TILE('BED', f1(r.bed), 'Gy'), TILE('EQD2', f1(E), 'Gy'), TILE('BED / dose', f3(r.bed / r.D)))));
        out.appendChild(h('div', { class: 'card pad stack' }, h('h4', { text: st.mode === 'const' ? 'Continuous low dose rate' : st.mode === 'perm' ? 'A permanent implant' : 'Pulsed brachytherapy' }),
          p1(st.mode === 'const' ? 'A temporary implant delivers the dose at a nearly constant rate. At a low rate repair keeps pace, g is small, and the effective dose is little more than the physical dose. Raise the rate (or shorten the half-time) and g climbs towards 1 and the BED rises towards that of an acute dose.'
            : st.mode === 'perm' ? 'A decaying source delivers R₀ e^(−λt) for ever. With μ = ln 2 / T½ the integral can be done exactly: BED = (R₀/λ) [1 + R₀ / ((λ + μ)(α/β))], and g is the second term scaled so that BED = D (1 + g D/(α/β)). A long-lived source gives a smaller g at the same total dose because the dose is spread over months. Repopulation during the implant is not included, which for a fast-growing tumour matters.'
            : 'A pulsed schedule gives each pulse at a high rate over a short time, with full or partial repair in the interval. With a pulse interval long compared with the repair half-time the pulses act as separate fractions; with a short interval the schedule approaches continuous low dose rate. The pulse dose is chosen so that BED matches the continuous schedule it replaces.', 'small')));
      } else {
        const ebT = bed(st.ebn, st.ebd, st.abT), ebL = bed(st.ebn, st.ebd, st.abL), hT = bed(st.hn, st.hdT, st.abT), hL = bed(st.hn, st.hdL, st.abL);
        const eT = eqdFromBed(ebT, st.abT), eL = eqdFromBed(ebL, st.abL), bT = eqdFromBed(hT, st.abT), bL = eqdFromBed(hL, st.abL);
        out.appendChild(h('div', { class: 'card pad stack' }, h('h4', { text: 'External beam and brachytherapy summed as EQD2' }),
          table(['', 'Target', 'Organ at risk'], [['α/β used, Gy', String(st.abT), String(st.abL)], ['External beam, EQD2, Gy', f1(eT), f1(eL)], ['HDR brachytherapy, EQD2, Gy', f1(bT), f1(bL)], ['Total EQD2, Gy', f1(eT + bT), f1(eL + bL)], ['Physical dose, Gy', f1(st.ebn * st.ebd + st.hn * st.hdT), f1(st.ebn * st.ebd + st.hn * st.hdL)]]),
          p1('EQD2 values add only if they are for the same tissue (the same α/β), because they are BED divided by one fixed factor. The beam is taken to give the same dose per fraction to target and organ; the brachytherapy doses differ because the organ lies in the dose gradient. HDR fractions are treated as acute fractions with complete repair between them. For a long LDR or PDR part, take its EQD2 from the calculator in the other modes and add it by hand.', 'small')));
      }
      // chart g against T
      const Ts = [], gs = []; for (let i = 0; i <= 100; i++) { const T = 0.1 * Math.pow(10, 3 * i / 100) * st.thalf / 1.5; Ts.push(T); gs.push([T, leaCatcheside(T, st.thalf)]); }
      chG.set({ x: { label: 'duration of exposure, h', name: 'T', unit: 'h', log: true, min: gs[0][0], max: gs[100][0] }, y: { label: 'protraction factor g', name: 'g', min: 0, max: 1 }, series: [{ name: 'g(T)', color: '--s1', pts: gs }], marks: [{ x: st.thalf, label: 'T½' }], label: 'Dose-protraction factor against exposure time' });
    }
    update();
  }

  // ---------- 7. Tumour control ----------
  function tabTcp(box, st, ctx) {
    head(box, 'Tumour control probability', 'If each of N clonogens survives independently with probability S, the number that survive is Poisson distributed and the probability that none survives is TCP = exp(−N S). The curve against dose is a steep sigmoid; a population of patients with different sensitivities makes it shallower.',
      'The model assumes independent clonogens with identical sensitivity and a uniform density across the target, no repopulation during the course (which can be added through the page on time), and clonogen numbers that nobody can measure. Use it for understanding slopes and the effect of a cold spot, not for predicting a patient’s outcome.');
    const ctl = h('div', { class: 'stack' }), out = h('div', { class: 'stack' }), c1 = h('div'), c2 = h('div');
    ctx.rail.appendChild(ctl);
    box.appendChild(h('div', { class: 'split even' }, BL.ui.panel('TCP against total dose (2 Gy fractions)', [c1]), BL.ui.panel('A cold spot in part of the target', [c2])));
    box.appendChild(out);
    const ch1 = ctx.chart(c1, { aspect: 0.62, maxH: 340 }), ch2 = ctx.chart(c2, { aspect: 0.62, maxH: 340 });
    const mk = (k, label, unit, o, w) => ctl.appendChild(num('radbio-tcp-' + k, label, unit, st[k], Object.assign({ w: w || '95px' }, o), v => { st[k] = v; update(); }));
    mk('logN', 'log₁₀ of clonogens', '', { step: 0.5, min: 1 }); mk('a', 'α', 'Gy⁻¹', { step: 0.01, min: 0.01 }); mk('b', 'β', 'Gy⁻²', { step: 0.005, min: 0 }); mk('d', 'Dose per fraction', 'Gy', { step: 0.25, min: 0.1 }, '100px');
    mk('sig', 'Spread of α in patients', 'fraction of α', { step: 0.05, min: 0 }, '110px'); mk('D', 'Prescribed dose', 'Gy', { step: 1, min: 1 }); mk('v', 'Cold spot volume', 'fraction', { step: 0.05, min: 0, max: 1 }, '100px'); mk('def', 'Dose deficit', 'fraction', { step: 0.05, min: 0, max: 0.9 }, '100px');
    const coldNow = () => { const N = Math.pow(10, st.logN); return 100 * tcpCold(N, st.D / st.d, st.d, st.a, st.b, st.v, st.def); };
    const pcTcp = W3.predict({ id: 'radbio-pred-tcp', prompt: 'With the cold spot set on the left (volume and dose deficit), what will the tumour control be?', unit: '%', tolerance: 5, format: v => fmt.fix(v, 1) },
      coldNow, () => { W3.step('radbio-cold-spot', 0); });
    if (pcTcp) box.appendChild(pcTcp);
    function update() {
      const N = Math.pow(10, st.logN), a = st.a, b = st.b, d = st.d;
      const f0 = D => tcpFrac(N, D / d, d, a, b), fp = D => tcpPop(N, D / d, d, a, st.sig * a, b);
      const pts0 = [], ptsP = [];
      for (let D = 20; D <= 100; D += 1) { pts0.push([D, 100 * f0(D)]); ptsP.push([D, 100 * fp(D)]); }
      const D50 = findDose(f0, 0.5, 1, 300), D50p = findDose(fp, 0.5, 1, 300), g0 = gammaAt(f0, D50) , gp = gammaAt(fp, D50p);
      ch1.set({ x: { label: 'total dose, Gy', name: 'dose', unit: 'Gy', min: 20, max: 100 }, y: { label: 'TCP, %', name: 'TCP', unit: '%', min: 0, max: 100 }, series: [{ name: 'Identical patients', color: '--s1', pts: pts0 }, { name: 'Spread of α', color: '--s2', pts: ptsP }, { name: 'Prescribed dose', color: '--s3', markers: 'circle', markerSize: 5.5, width: 0.001, pts: [[Math.min(100, st.D), 100 * f0(Math.min(100, st.D))]] }], marks: [{ x: st.D, label: 'prescribed' }], label: 'Tumour control probability against dose' });
      const cp = [], dfs = range(0, 0.6, 60);
      for (const x of dfs) cp.push([100 * x, 100 * tcpCold(N, st.D / d, d, a, b, st.v, x)]);
      ch2.set({ x: { label: 'dose deficit in the cold spot, %', name: 'deficit', unit: '%', min: 0, max: 60 }, y: { label: 'TCP, %', name: 'TCP', unit: '%', min: 0, max: 100 }, series: [{ name: 'Cold spot of ' + fmt.fix(100 * st.v, 0) + '% of the target', color: '--s1', pts: cp }], marks: [{ x: 100 * st.def, label: 'this deficit' }], label: 'TCP against the dose deficit in a cold spot' });
      BL.clear(out);
      const t0 = f0(st.D), tc = tcpCold(N, st.D / d, d, a, b, st.v, st.def), tpop = fp(st.D);
      if (t0 > 0.05 && st.v > 0 && st.def > 0 && st.def <= 0.15 && tc <= 0.5 * t0) W3.done('radbio-cold-spot', { stars: 1 + (st.v <= 0.1 ? 1 : 0) + (st.v <= 0.05 ? 1 : 0), value: 100 * tc, unit: '%' });
      out.appendChild(h('div', { class: 'card pad stack' }, h('div', { class: 'ui-tiles' },
        TILE('TCP at the prescribed dose', f1(100 * t0), '%'), TILE('with the spread of α', f1(100 * tpop), '%'), TILE('with the cold spot', f1(100 * tc), '%'),
        TILE('D50, identical patients', f1(D50), 'Gy'), TILE('γ50, identical', f1(g0), '% per %'), TILE('D50, with spread', f1(D50p), 'Gy'), TILE('γ50, with spread', f1(gp), '% per %'))));
      out.appendChild(h('div', { class: 'card pad stack' }, h('h4', { text: 'What to notice' }),
        p1('The slope γ50 is the rise in TCP, in percentage points, for a 1% rise in dose at the 50% point. For identical clonogens it is steep, several per cent per per cent, because every clonogen has to die. A population in which sensitivity varies from patient to patient has a much shallower curve, closer to what clinical data show, and a higher dose is needed for the same average control.', 'small'),
        p1('A cold spot hurts through the product of two things: the clonogens that sit in it and the survival at the reduced dose, which rises very steeply as the dose falls. A small volume with a modest deficit can do more harm than a large volume with a trivial one, and the curve on the right shows how quickly the TCP is lost. This is the reason that coverage of the whole target, not the mean dose to it, is the planning criterion.', 'small'),
        p1('Reading: Webb and Nahum (1993) set out the Poisson model; Joiner and van der Kogel, Basic Clinical Radiobiology.', 'small muted')));
    }
    update();
  }

  // ---------- 8. Normal tissue ----------
  const ORGANS = { serial: { n: 0.1, m: 0.15, TD50: 65, D50: 65, g: 3, s: 1, name: 'Serial-like (a hot spot matters)' }, parallel: { n: 1, m: 0.35, TD50: 30, D50: 30, g: 2, s: 0.1, name: 'Parallel-like (mean dose matters)' } };
  const DVHPAIRS = { equal: { name: 'Equal mean dose, one with a hot spot', A: [[20, 100]], B: [[70, 20], [7.5, 80]] }, gradient: { name: 'A dose gradient across the organ', A: [[10, 25], [20, 25], [30, 25], [40, 25]], B: [[25, 100]] }, sparing: { name: 'Part of the organ spared', A: [[40, 50], [0, 50]], B: [[20, 100]] } };
  function dvhIn(prefix, rows, onchange) {
    const body = h('div', { class: 'stack' });
    const draw = () => {
      BL.clear(body);
      rows.forEach((r, i) => body.appendChild(h('div', { class: 'row', style: 'gap:8px' },
        num('radbio-dvh-' + prefix + '-d' + i, 'Dose', 'Gy', r[0], { step: 1, min: 0, w: '90px' }, v => { r[0] = v; onchange(); }),
        num('radbio-dvh-' + prefix + '-v' + i, 'Volume', '%', r[1], { step: 5, min: 0, w: '90px' }, v => { r[1] = v; onchange(); }),
        h('button', { class: 'btn quiet small', type: 'button', id: 'radbio-dvh-' + prefix + '-x' + i, text: 'Remove', on: { click: () => { if (rows.length > 1) { rows.splice(i, 1); draw(); onchange(); } } } }))));
      body.appendChild(h('button', { class: 'btn small', type: 'button', id: 'radbio-dvh-' + prefix + '-add', text: 'Add a bin', on: { click: () => { if (rows.length < 8) { rows.push([0, 0]); draw(); onchange(); } } } }));
    };
    draw();
    return body;
  }
  function tabNtcp(box, st, ctx) {
    head(box, 'Normal tissue: dose-volume models and the therapeutic ratio', 'A differential DVH says how much of the organ gets each dose. The generalised equivalent uniform dose, gEUD = (Σ vᵢ Dᵢ^a)^(1/a), is the uniform dose that would do the same harm; a = 1/n in the Lyman-Kutcher-Burman model. A small n (large a) lets a hot spot dominate, as in a serial organ; n = 1 is the mean dose, as in a parallel organ.',
      'The DVH is physical dose, not corrected for fraction size, and both models describe a single endpoint of a single organ. The parameter sets are illustrative, not fitted to any data set and not those of any published study.');
    const pick = h('div', { class: 'stack' }), ctl = h('div', { class: 'stack' }), out = h('div', { class: 'stack' }), cv = h('div'), tr = h('div'), trOut = h('div', { class: 'stack' });
    ctx.rail.appendChild(pick);
    const tA = h('div'), tB = h('div');
    box.appendChild(h('div', { class: 'split even' }, BL.ui.panel('DVH A (differential: dose bins and volumes)', [tA]), BL.ui.panel('DVH B', [tB])));
    ctx.rail.appendChild(ctl); box.appendChild(out);
    box.appendChild(h('div', { class: 'split even' }, BL.ui.panel('Cumulative DVHs', [cv]), BL.ui.panel('The gap between the two curves', [tr, trOut])));
    const mk2 = (k, label, unit, o) => num('radbio-ntcp-' + k, label, unit, st[k], Object.assign({ w: '90px' }, o), v => { st[k] = v; update(); });
    tr.parentNode.insertBefore(h('div', { class: 'row' }, mk2('Dt50', 'Tumour D50', 'Gy', { step: 1, min: 10 }), mk2('gt', 'Tumour γ', '', { step: 0.5, min: 0.5 }), mk2('TDn', 'Organ TD50', 'Gy', { step: 1, min: 10 }), mk2('mn', 'Organ m', '', { step: 0.05, min: 0.02 }), mk2('c', 'Share of dose reaching the organ', 'fraction', { step: 0.05, min: 0.1, max: 1 })), tr);
    const chD = ctx.chart(cv, { aspect: 0.6, maxH: 320 }), chT = ctx.chart(tr, { aspect: 0.6, maxH: 320 });
    pick.appendChild(BL.ui.field('Pair of DVHs', seg('radbio-ntcp-pair', Object.keys(DVHPAIRS).map(k => [k, DVHPAIRS[k].name]), st.pair, v => { st.pair = v; st.A = clone(DVHPAIRS[v].A); st.B = clone(DVHPAIRS[v].B); mountTables(); update(); })));
    pick.appendChild(BL.ui.field('Organ behaviour', seg('radbio-ntcp-organ', [['serial', 'Serial-like'], ['parallel', 'Parallel-like'], ['custom', 'Custom']], st.organ, v => { st.organ = v; if (ORGANS[v]) Object.assign(st, { n: ORGANS[v].n, m: ORGANS[v].m, TD50: ORGANS[v].TD50, D50: ORGANS[v].D50, g: ORGANS[v].g, s: ORGANS[v].s }); setInputs(); update(); })));
    const ids = {};
    const mk = (k, label, unit, o, w) => { const el = num('radbio-ntcp-' + k, label, unit, st[k], Object.assign({ w: w || '90px' }, o), v => { st[k] = v; st.organ = 'custom'; { const og = BL.$('radbio-ntcp-organ'); if (og) og.value = 'custom'; } update(); }); ctl.appendChild(el); ids[k] = el; };
    mk('n', 'LKB n', '', { step: 0.05, min: 0.01 }); mk('m', 'LKB m', '', { step: 0.05, min: 0.01 }); mk('TD50', 'TD50', 'Gy', { step: 1, min: 1 }); mk('D50', 'Relative seriality D50', 'Gy', { step: 1, min: 1 }, '100px'); mk('g', 'γ', '', { step: 0.5, min: 0.5 }); mk('s', 'Seriality s', '', { step: 0.05, min: 0.02, max: 1 });
    function setInputs() { for (const k of Object.keys(ids)) { if (ids[k]) ids[k].value = st[k]; } }
    function mountTables() { BL.clear(tA); BL.clear(tB); tA.appendChild(dvhIn('a', st.A, update)); tB.appendChild(dvhIn('b', st.B, update)); }
    mountTables();
    const split = rows => ({ D: rows.map(r => r[0]), V: rows.map(r => r[1]) });
    const mean = x => { const s = x.V.reduce((p, q) => p + q, 0); return s > 0 ? x.D.reduce((p, q, i) => p + q * x.V[i], 0) / s : NaN; };
    function cum(x) { const s = x.V.reduce((p, q) => p + q, 0), pts = [], top = Math.max.apply(null, x.D) * 1.1 + 1; for (const D of range(0, top, 120)) { let v = 0; for (let i = 0; i < x.D.length; i++) if (x.D[i] >= D) v += x.V[i]; pts.push([D, 100 * v / s]); } return pts; }
    function update() {
      const A = split(st.A), B = split(st.B), sA = A.V.reduce((p, q) => p + q, 0), sB = B.V.reduce((p, q) => p + q, 0);
      chD.set({ x: { label: 'dose, Gy', name: 'dose', unit: 'Gy', min: 0 }, y: { label: 'volume receiving at least this dose, %', name: 'volume', unit: '%', min: 0, max: 105 }, series: [{ name: 'DVH A', color: '--s1', type: 'step', pts: cum(A) }, { name: 'DVH B', color: '--s2', type: 'step', dash: [5, 4], pts: cum(B) }], label: 'Cumulative dose-volume histograms' });
      BL.clear(out);
      const one = (x, s) => ({ mean: mean(x), max: Math.max.apply(null, x.D.filter((d, i) => x.V[i] > 0)), eud: geud(x.D, x.V, 1 / st.n), lkb: lkb(x.D, x.V, st.n, st.m, st.TD50), rs: relSeriality(x.D, x.V, st.D50, st.g, st.s) });
      const a = one(A), b = one(B);
      const warn = Math.abs(sA - 100) > 0.5 || Math.abs(sB - 100) > 0.5;
      if (warn) out.appendChild(h('div', { class: 'callout warn' }, h('p', { class: 'small', text: 'The volumes do not add to 100%. They are rescaled before the calculation (A sums to ' + f1(sA) + '%, B to ' + f1(sB) + '%).' })));
      out.appendChild(h('div', { class: 'card pad stack' }, h('h4', { text: 'Results for the organ parameters above' }), table(['', 'DVH A', 'DVH B'], [['Mean dose, Gy', f1(a.mean), f1(b.mean)], ['Maximum dose, Gy', f1(a.max), f1(b.max)], ['gEUD, a = 1/n = ' + fmt.sig(1 / st.n, 3) + ', Gy', f1(a.eud), f1(b.eud)], ['NTCP, LKB', fmt.pct(a.lkb, 1), fmt.pct(b.lkb, 1)], ['NTCP, relative seriality', fmt.pct(a.rs, 1), fmt.pct(b.rs, 1)]])));
      const rows = [];
      for (const k of ['serial', 'parallel']) { const O = ORGANS[k]; rows.push([O.name, fmt.pct(lkb(A.D, A.V, O.n, O.m, O.TD50), 1) + ' / ' + fmt.pct(lkb(B.D, B.V, O.n, O.m, O.TD50), 1), fmt.pct(relSeriality(A.D, A.V, O.D50, O.g, O.s), 1) + ' / ' + fmt.pct(relSeriality(B.D, B.V, O.D50, O.g, O.s), 1)]); }
      out.appendChild(h('div', { class: 'card pad stack' }, h('h4', { text: 'Serial against parallel, with the same two DVHs' }), table(['Organ model (A / B)', 'LKB NTCP', 'Relative-seriality NTCP'], rows),
        p1('With the equal-mean pair, the serial-like organ is far worse off under DVH B, which has a hot spot, while the parallel-like organ sees almost the same risk from the two, because its risk follows the mean dose. In the LKB model n = 1 makes the gEUD exactly the mean dose. In the relative-seriality model s near 1 means that the organ fails if any one part fails (a chain), and s near 0 means that a large fraction of the organ must fail.', 'small'),
        p1('Reading: Lyman 1985; Kutcher and Burman 1989; Niemierko 1997; Källman, Ågren and Brahme 1992.', 'small muted')));
      // therapeutic ratio
      const Dt = (D) => pDose(D, st.Dt50, st.gt), Dn = c => (D) => normCdf((c * D - st.TDn) / (st.mn * st.TDn));
      const pT = [], pN = [], pN2 = [], pUC = [];
      for (let D = 20; D <= 100; D += 1) { pT.push([D, 100 * Dt(D)]); pN.push([D, 100 * Dn(st.c)(D)]); pN2.push([D, 100 * Dn(st.c - 0.1)(D)]); pUC.push([D, 100 * Dt(D) * (1 - Dn(st.c)(D))]); }
      chT.set({ x: { label: 'prescribed dose, Gy', name: 'dose', unit: 'Gy', min: 20, max: 100 }, y: { label: 'probability, %', name: 'P', unit: '%', min: 0, max: 100 }, series: [{ name: 'TCP', color: '--s1', pts: pT }, { name: 'NTCP, as now', color: '--s2', pts: pN }, { name: 'NTCP, a plan 0.1 more conformal', color: '--s2', dash: [5, 4], pts: pN2 }], legendAlways: true, label: 'Tumour control and complication probability against prescribed dose' });
      BL.clear(trOut);
      let best = 0, bd = 0; for (const p of pUC) if (p[1] > best) { best = p[1]; bd = p[0]; }
      const D90 = findDose(Dt, 0.9, 1, 300);
      trOut.appendChild(h('div', { class: 'ui-tiles' }, TILE('Dose for 90% TCP', f1(D90), 'Gy'), TILE('NTCP at that dose', fmt.pct(Dn(st.c)(D90), 1)), TILE('Best of TCP × (1 − NTCP)', f1(best), '%'), TILE('at a prescribed dose of', f1(bd), 'Gy')));
      trOut.appendChild(p1('The therapeutic ratio is the gap between the TCP and NTCP curves. Three things move it: a steeper tumour curve (a more homogeneous, better-controlled dose and fewer resistant cells), a shift of the tumour curve to the left (a sensitiser, treating hypoxia, a better schedule), and a shift of the NTCP curve to the right (better conformality, smaller margins, image guidance, or protons). The dashed curve shows a plan that sends a tenth less of the prescription dose to the organ.', 'small'));
    }
    update();
  }

  // ---------- 9. Oxygen and LET ----------
  function tabOxygen(box, st, ctx) {
    head(box, 'Oxygen, reoxygenation, LET and RBE', 'Oxygen fixes radiation damage. A hypoxic cell needs roughly the oxygen enhancement ratio (OER) times more dose than a well-oxygenated one. A tumour with a small hypoxic fraction becomes limited by those cells; fractionation helps if the hypoxic survivors reoxygenate between fractions.',
      'The oxygen curve uses the Alper-Howard-Flanders form with an illustrative K. The two-compartment model moves a fixed fraction of the hypoxic survivors to the oxic compartment after each fraction; real tumours also develop new hypoxia, and acute and chronic hypoxia behave differently. The RBE curve is a qualitative shape, not data.');
    const ctl = h('div', { class: 'stack' }), out = h('div', { class: 'stack' }), c1 = h('div'), c2 = h('div'), c3 = h('div');
    ctx.rail.appendChild(ctl);
    box.appendChild(h('div', { class: 'split even' }, BL.ui.panel('Relative radiosensitivity against oxygen', [c1]), BL.ui.panel('Survivors through a fractionated course', [c2])));
    box.appendChild(out);
    box.appendChild(BL.ui.panel('RBE against LET (shape only)', [c3]));
    const ch1 = ctx.chart(c1, { aspect: 0.6, maxH: 320 }), ch2 = ctx.chart(c2, { aspect: 0.6, maxH: 320 }), ch3 = ctx.chart(c3, { aspect: 0.45, maxH: 300 });
    const mk = (k, label, unit, o, w) => ctl.appendChild(num('radbio-ox-' + k, label, unit, st[k], Object.assign({ w: w || '95px' }, o), v => { st[k] = v; update(); }));
    mk('m', 'OER, fully hypoxic', '', { step: 0.1, min: 1 }); mk('K', 'K, half-effect pO₂', 'mmHg', { step: 0.5, min: 0.1 }); mk('fh', 'Hypoxic fraction', 'fraction', { step: 0.05, min: 0, max: 0.9 }, '100px'); mk('q', 'Reoxygenated per fraction', 'fraction', { step: 0.1, min: 0, max: 1 }, '120px');
    mk('a', 'α', 'Gy⁻¹', { step: 0.01, min: 0.01 }, '90px'); mk('b', 'β', 'Gy⁻²', { step: 0.005, min: 0 }, '90px'); mk('d', 'Dose per fraction', 'Gy', { step: 0.25, min: 0.1 }, '100px'); mk('n', 'Fractions', '', { step: 1, min: 1 }, '90px'); mk('N0', 'log₁₀ clonogens', '', { step: 0.5, min: 1 }, '95px');
    mk('Lp', 'LET at the RBE peak', 'keV/µm', { step: 10, min: 10 }, '110px'); mk('Rmax', 'Peak RBE', '', { step: 0.1, min: 1 }, '90px'); mk('Dp', 'Physical proton dose', 'Gy', { step: 1, min: 0 }, '100px'); mk('rbeX', 'Local RBE at the distal edge', '', { step: 0.05, min: 0.5 }, '120px');
    function update() {
      const pO = []; for (let i = 0; i <= 100; i++) { const p = 0.1 * Math.pow(1000, i / 100); pO.push([p, 1 / oerAt(p, st.m, st.K) * st.m]); }
      ch1.set({ x: { label: 'oxygen tension pO₂, mmHg', name: 'pO₂', unit: 'mmHg', log: true, min: 0.1, max: 100 }, y: { label: 'relative sensitivity (anoxic = 1)', name: 'relative', min: 0, max: st.m * 1.05 }, series: [{ name: 'Sensitivity relative to anoxia', color: '--s1', pts: pO }], marks: [{ x: st.K, label: 'K' }], label: 'Radiosensitivity against oxygen tension' });
      const base = { n: Math.round(st.n), d: st.d, a: st.a, b: st.b, N0: Math.pow(10, st.N0), fh: st.fh, OER: st.m, q: st.q, pS: 0.5, kS: 1, kR: 1, Tk: 0, Tpot: 5, repair: true, repop: false, redist: false, alphaScale: 1 };
      const noR = courseSim(Object.assign({}, base, { reox: false })), withR = courseSim(Object.assign({}, base, { reox: true })), allOx = courseSim(Object.assign({}, base, { fh: 0, reox: false }));
      const mkp = s => s.dose.map((D, i) => [D, s.logN[i]]);
      ch2.set({ x: { label: 'cumulative dose, Gy', name: 'dose', unit: 'Gy', min: 0 }, y: { label: 'log₁₀ of surviving clonogens', name: 'log N' }, series: [{ name: 'Hypoxic cells stay hypoxic', color: '--s2', pts: mkp(noR) }, { name: 'Hypoxic survivors reoxygenate', color: '--s1', pts: mkp(withR) }, { name: 'All cells well oxygenated', color: '--s3', dash: [5, 4], pts: mkp(allOx) }], legendAlways: true, label: 'Surviving clonogens through a fractionated course' });
      const rb = []; for (let i = 0; i <= 120; i++) { const L = 0.5 * Math.pow(400, i / 120); rb.push([L, 1 + (st.Rmax - 1) * (L / st.Lp) * Math.exp(1 - L / st.Lp)]); }
      ch3.set({ x: { label: 'LET, keV/µm (log scale)', name: 'LET', unit: 'keV/µm', log: true, min: 0.5, max: 200 }, y: { label: 'RBE (illustrative)', name: 'RBE', min: 0 }, series: [{ name: 'Illustrative RBE', color: '--s1', pts: rb }], marks: [{ x: st.Lp, label: 'peak' }], label: 'A qualitative RBE against LET curve' });
      BL.clear(out);
      out.appendChild(h('div', { class: 'card pad stack' }, h('div', { class: 'ui-tiles' },
        TILE('log₁₀ survivors, no reoxygenation', fmt.fix(Math.log10(Math.max(noR.left, 1e-300)), 1)), TILE('with reoxygenation', fmt.fix(Math.log10(Math.max(withR.left, 1e-300)), 1)), TILE('all oxic', fmt.fix(Math.log10(Math.max(allOx.left, 1e-300)), 1)),
        TILE('TCP, no reoxygenation', f1(100 * noR.tcp), '%'), TILE('TCP, with reoxygenation', f1(100 * withR.tcp), '%'), TILE('Hypoxic share of the survivors, no reox.', f1(100 * noR.hypShare), '%')),
        p1('After the first few fractions the survivors are nearly all hypoxic, because the oxic cells die first. Without reoxygenation the line bends to the shallow slope of the hypoxic cells and the course is limited by them. With reoxygenation each fraction restores some of the sensitive fraction, and the line stays steeper. A real course uses this: conventional fractionation lets hypoxic cells become oxic between fractions, and a single large dose gets no such help.', 'small')));
      const dR = st.Dp * 1.1, dX = st.Dp * st.rbeX;
      out.appendChild(h('div', { class: 'card pad stack' }, h('h4', { text: 'RBE-weighted dose' }),
        h('div', { class: 'ui-tiles' }, TILE('Physical dose', f1(st.Dp), 'Gy'), TILE('RBE-weighted, generic 1.1', f1(dR), 'Gy (RBE)'), TILE('With the local RBE entered', f1(dX), 'Gy (RBE)'), TILE('Difference', fmt.fix(100 * (st.rbeX / 1.1 - 1), 1), '%')),
        p1('For protons, clinical practice multiplies the physical dose by a single generic RBE of 1.1 (see ICRU Report 78). The real RBE rises towards the end of the range, where the LET is high, so the generic number can understate the biological dose in the last millimetres; the local RBE entered above shows the size of the effect. For carbon ions the RBE is not one number. It depends on the LET, the dose, the endpoint and the tissue α/β, so the RBE-weighted dose is calculated with a biological model (for example the local effect model or the microdosimetric kinetic model) that predicts the survival curve of the cells for the ion’s track structure and then asks what photon dose gives the same effect. The curve above only shows the shape: RBE rises with LET, peaks where the ionisation density matches the scale of the DNA, and falls again beyond it because the extra energy is wasted (overkill).', 'small'),
        p1('Reading: Joiner and van der Kogel; Hall and Giaccia; ICRU Report 78; Paganetti, Proton Therapy Physics.', 'small muted')));
    }
    update();
  }

  // ---------- 10. The four (five) Rs ----------
  const RS = [['repair', 'Repair', 'Sublethal damage is repaired between fractions. Switching it on makes each fraction start at the shoulder again, so the same total dose kills far fewer cells than one acute dose.'],
    ['repop', 'Repopulation', 'After the kick-off time survivors regrow faster, which cancels part of the dose.'],
    ['redist', 'Redistribution', 'Cells in resistant phases survive a fraction; cycling carries some survivors into sensitive phases before the next fraction. Switched off, the survivors stay in their phases and the resistant ones come to dominate.'],
    ['reox', 'Reoxygenation', 'Hypoxic survivors regain oxygen between fractions and become sensitive again.']];
  function tabCourse(box, st, ctx) {
    head(box, 'The four (five) Rs in a fractionated course', 'A simulated course of daily fractions shows each of the Rs by switching it on in turn. All switched off, the model is a single acute dose of the same total. The fifth R, intrinsic radiosensitivity, sets α.',
      'The model has four subpopulations (two cycle-phase classes, each oxic or hypoxic) with fixed illustrative sensitivities. It is a teaching model: every R is a single number, and the result is a surviving-clonogen count and a Poisson TCP, not a prediction.');
    const ctl = h('div', { class: 'stack' }), flags = h('div', { class: 'stack' }), out = h('div', { class: 'stack' }), cb = h('div');
    ctx.rail.appendChild(ctl); ctx.rail.appendChild(flags);
    box.appendChild(h('div', { class: 'split even' }, BL.ui.panel('Surviving clonogens through the course', [cb]), out));
    const ch = ctx.chart(cb, { aspect: 0.7, maxH: 380 });
    const mk = (k, label, unit, o, w) => ctl.appendChild(num('radbio-co-' + k, label, unit, st[k], Object.assign({ w: w || '90px' }, o), v => { st[k] = v; update(); }));
    mk('n', 'Fractions', '', { step: 1, min: 1, max: 60 }); mk('d', 'Dose per fraction', 'Gy', { step: 0.25, min: 0.1 }, '100px'); mk('a', 'α', 'Gy⁻¹', { step: 0.01, min: 0.01 }); mk('b', 'β', 'Gy⁻²', { step: 0.005, min: 0 }); mk('N0', 'log₁₀ clonogens', '', { step: 0.5, min: 1 });
    mk('fh', 'Hypoxic fraction', '', { step: 0.05, min: 0, max: 0.9 }); mk('OER', 'OER', '', { step: 0.1, min: 1 }); mk('q', 'Reoxygenated per fraction', '', { step: 0.1, min: 0, max: 1 }, '120px'); mk('Tk', 'Kick-off', 'days', { step: 1, min: 0 }); mk('Tpot', 'T_pot', 'days', { step: 0.5, min: 0.5 });
    const fl = {};
    for (const r of RS) flags.appendChild(check('radbio-co-' + r[0], r[1], st[r[0]], v => { st[r[0]] = v; update(); }));
    flags.appendChild(BL.ui.field('Fifth R: intrinsic radiosensitivity', seg('radbio-co-sens', [['1.25', 'Sensitive, α × 1.25'], ['1', 'Typical'], ['0.8', 'Resistant, α × 0.8']], st.sens, v => { st.sens = v; update(); })));
    flags.appendChild(h('button', { class: 'btn primary', type: 'button', id: 'radbio-co-next', text: 'Switch on the next R', on: { click: () => { const nx = RS.find(r => !st[r[0]]); if (nx) { st[nx[0]] = true; BL.$('radbio-co-' + nx[0]).checked = true; update(); } } } }));
    flags.appendChild(h('button', { class: 'btn', type: 'button', id: 'radbio-co-reset', text: 'All off', on: { click: () => { for (const r of RS) { st[r[0]] = false; BL.$('radbio-co-' + r[0]).checked = false; } update(); } } }));
    const opts = extra => Object.assign({ n: Math.round(st.n), d: st.d, a: st.a, b: st.b, N0: Math.pow(10, st.N0), fh: st.fh, OER: st.OER, q: st.q, pS: 0.5, kS: 1.4, kR: 0.6, Tk: st.Tk, Tpot: st.Tpot, alphaScale: +st.sens }, extra);
    function update() {
      const cur = courseSim(opts({ repair: st.repair, repop: st.repop, redist: st.redist, reox: st.reox })), none = courseSim(opts({ repair: false, repop: false, redist: false, reox: false })), all = courseSim(opts({ repair: true, repop: true, redist: true, reox: true }));
      const mkp = s => s.dose.map((D, i) => [D, s.logN[i]]);
      ch.set({ x: { label: 'cumulative dose, Gy', name: 'dose', unit: 'Gy', min: 0 }, y: { label: 'log₁₀ of surviving clonogens', name: 'log N' }, series: [{ name: 'As switched', color: '--s1', pts: mkp(cur) }, { name: 'No R switched on', color: '--s2', dash: [5, 4], pts: mkp(none) }, { name: 'All four on', color: '--s3', pts: mkp(all) }], legendAlways: true, label: 'Surviving clonogens through a fractionated course' });
      BL.clear(out);
      const stages = [['Acute dose, no Rs', {}], ['+ repair', { repair: true }], ['+ repopulation', { repair: true, repop: true }], ['+ redistribution', { repair: true, repop: true, redist: true }], ['+ reoxygenation', { repair: true, repop: true, redist: true, reox: true }]];
      const rows = stages.map(s => { const r = courseSim(opts(Object.assign({ repair: false, repop: false, redist: false, reox: false }, s[1]))); return [s[0], fmt.fix(Math.log10(Math.max(r.left, 1e-300)), 1), sci(r.left), f1(100 * r.tcp) + '%']; });
      const typ = courseSim(Object.assign(opts({ repair: true, repop: true, redist: true, reox: true }), { alphaScale: 1 }));
      rows.push(['Radiosensitivity ' + (st.sens === '1' ? '(typical)' : st.sens === '1.25' ? '(sensitive)' : '(resistant)'), fmt.fix(Math.log10(Math.max(all.left, 1e-300)), 1), sci(all.left), f1(100 * all.tcp) + '%']);
      out.appendChild(h('div', { class: 'card pad stack' }, h('div', { class: 'ui-tiles' }, TILE('log₁₀ survivors, as switched', fmt.fix(Math.log10(Math.max(cur.left, 1e-300)), 1)), TILE('Surviving clonogens', sci(cur.left)), TILE('TCP, as switched', f1(100 * cur.tcp), '%'), TILE('Overall time', String(cur.days[cur.days.length - 1]), 'days')),
        table(['Stages in turn', 'log₁₀ survivors', 'Survivors', 'TCP'], rows),
        p1('Read down the table. The acute dose kills far more than the same total in fractions: repair is the biggest single effect, which is why dose per fraction matters. Repopulation then removes part of the gain in a long course. Redistribution and reoxygenation put back sensitivity that selection against the resistant phase and the hypoxic cells would otherwise take away. The last row applies the intrinsic radiosensitivity chosen above to the all-on course; the typical-sensitivity value is ' + fmt.fix(Math.log10(Math.max(typ.left, 1e-300)), 1) + '.', 'small')));
      const lines = RS.map(r => h('li', null, h('b', { text: r[1] + '. ' }), r[2]));
      lines.push(h('li', null, h('b', { text: 'Radiosensitivity. ' }), 'Cells differ in α. A resistant tumour needs more dose; the spread of sensitivity between tumours is why the TCP curve of a population is shallow.'));
      out.appendChild(h('div', { class: 'card pad stack' }, h('h4', { text: 'The Rs' }), h('ul', { class: 'prose small' }, lines), p1('Reading: Joiner and van der Kogel; Hall and Giaccia; Podgorsak, chapter 14.', 'small muted')));
    }
    update();
  }

  // ---------- 11. Risk ----------
  function tabRisk(box, st, ctx) {
    head(box, 'Stochastic and deterministic effects', 'Radiation effects divide into two kinds. Deterministic effects, now called tissue reactions, appear only above a threshold dose, are more severe at higher dose, and arise from loss of enough cells in a tissue. Stochastic effects (cancer, heritable disease) have a probability that rises with dose and, for protection purposes, is assumed to have no threshold; their severity does not depend on dose.',
      'The curves on this page show shapes only. No threshold dose and no risk coefficient is printed here, because none was read from the source for this program. Use the sources named below.');
    const c1 = h('div'), c2 = h('div'), ctl = h('div', { class: 'stack' }), out = h('div', { class: 'stack' });
    box.appendChild(h('div', { class: 'split even' }, BL.ui.panel('A tissue reaction: threshold and severity', [c1]), BL.ui.panel('A stochastic effect: probability', [c2])));
    const ch1 = ctx.chart(c1, { aspect: 0.6, maxH: 300 }), ch2 = ctx.chart(c2, { aspect: 0.6, maxH: 300 });
    const sg = (x, x0, w) => 1 / (1 + Math.exp(-(x - x0) / w));
    ch1.set({ x: { label: 'dose (arbitrary units)', name: 'dose', min: 0, max: 10 }, y: { label: 'relative scale', name: 'value', min: 0, max: 1.05 }, series: [{ name: 'Incidence', color: '--s1', pts: range(0, 10, 100).map(x => [x, sg(x, 5, 0.6)]) }, { name: 'Severity in those affected', color: '--s2', dash: [5, 4], pts: range(0, 10, 100).map(x => [x, x < 4 ? 0 : Math.min(1, (x - 4) / 6)]) }], legendAlways: true, label: 'Incidence and severity of a tissue reaction against dose' });
    ch2.set({ x: { label: 'dose (arbitrary units)', name: 'dose', min: 0, max: 10 }, y: { label: 'probability (arbitrary)', name: 'P', min: 0, max: 1.05 }, series: [{ name: 'Linear, no threshold', color: '--s1', pts: range(0, 10, 10).map(x => [x, 0.1 * x]) }, { name: 'Severity when it occurs', color: '--s2', dash: [5, 4], pts: [[0, 0.5], [10, 0.5]] }], legendAlways: true, label: 'Probability of a stochastic effect against dose' });
    box.appendChild(out);
    out.appendChild(h('div', { class: 'card pad stack' }, table(['', 'Tissue reaction (deterministic)', 'Stochastic effect'], [['Threshold', 'Yes: a dose below which it is not seen', 'Assumed none for protection'], ['Severity', 'Rises with dose', 'Independent of dose'], ['Probability', 'Steep sigmoid above the threshold', 'Rises with dose, linear in the model used for protection'], ['Mechanism', 'Loss of enough cells in a tissue', 'Change in a single cell'], ['Examples', 'Skin erythema, cataract, infertility, late fibrosis', 'Cancer, heritable disease'], ['In radiotherapy', 'Late complications near the prescription dose; the NTCP of the other pages', 'Second cancers, from the low-dose bath outside the target']])));
    out.appendChild(h('div', { class: 'card pad stack' }, h('h4', { text: 'Using a risk coefficient' }),
      p1('The nominal risk coefficients for cancer and for heritable effects, with the detriment weighting, are given in ICRP Publication 103 (the summary of the recommendations, with the underlying tables in an annex). The numbers were not read for this build, so none is printed. If you take one from the publication, enter it here as a risk per sievert. The result is a calculation under the linear no-threshold assumption, which is a protection convention for low doses, not a measurement of individual risk.', 'small'),
      h('div', { class: 'row' }, num('radbio-risk-dose', 'Effective dose', 'mSv', st.dose, { step: 1, min: 0, w: '100px' }, v => { st.dose = v; upd(); }), h('div', { class: 'field' }, h('label', { 'for': 'radbio-risk-coef', text: 'Risk coefficient you have read, per Sv' }), (() => { const i = h('input', { class: 'input num', type: 'text', id: 'radbio-risk-coef', inputmode: 'decimal', autocomplete: 'off', style: 'max-width:120px' }); i.value = st.coef; i.addEventListener('input', () => { st.coef = i.value; upd(); }); return i; })())),
      h('div', { id: 'radbio-risk-out' })));
    const seenDoses = {};
    function upd() { const box2 = BL.$('radbio-risk-out'); BL.clear(box2); const c = parseFloat(String(st.coef).replace(',', '.'));
      if (isFinite(c) && c > 0 && st.dose > 0) { seenDoses[st.dose] = 1; const n = Object.keys(seenDoses).length; W3.done('radbio-risk-calc', { stars: n >= 3 ? 3 : n >= 2 ? 2 : 1, value: 1e4 * st.dose / 1000 * c, unit: 'cases per 10 000' }); } box2.appendChild(h('div', { class: 'ui-tiles' }, TILE('Risk of the effect', isFinite(c) && c >= 0 ? sci(st.dose / 1000 * c) : '–', 'for one person'), TILE('Expected cases per 10 000 people', isFinite(c) && c >= 0 ? sci(1e4 * st.dose / 1000 * c) : '–'))); }
    upd();
    out.appendChild(h('div', { class: 'card pad stack' }, h('h4', { text: 'The unborn child' }),
      p1('The effect of radiation on an embryo or fetus depends on the stage of pregnancy: the first days after conception, the period of organ formation, and the later fetal period differ in which effects can occur (loss of the embryo, malformation, effects on the brain, cancer risk in childhood). The dose thresholds and the advice on what dose should prompt a discussion are given in ICRP Publication 84, and are not reproduced here because they were not read for this build. In radiotherapy the fetal dose is dominated by leakage and scatter, and is estimated by measurement or calculation for each case.', 'small'),
      p1('Reading: ICRP Publications 103, 84 and 118; Podgorsak, chapters 14 and 16.', 'small muted')));
  }

  // =====================================================================================================
  // The view
  // ---------- 12. Your own dose-volume histogram ----------
  // Sort, merge equal doses, keep finite non-negative pairs.
  function cleanDvh(rows) {
    const m = new Map();
    for (const r of rows) { const d = +r[0], v = +r[1]; if (!isFinite(d) || !isFinite(v) || d < 0 || v < 0) continue; m.set(d, (m.get(d) || 0) + v); }
    return Array.from(m.entries()).sort((a, b) => a[0] - b[0]);
  }
  // Is a table of (dose, volume) a cumulative or a differential DVH? Cumulative: the volume never rises with dose, starts at the total
  // volume (100 for percent) and the bins do not add up to 100. Differential: the bins add up to 100 (percent), or the volume rises somewhere.
  function detectDvh(rows) {
    const p = cleanDvh(rows); if (p.length < 2) return { kind: 'differential', why: 'fewer than two rows' };
    const V = p.map(x => x[1]), sum = V.reduce((a, b) => a + b, 0), first = V[0], eps = 1e-9 * Math.max(1, Math.max.apply(null, V));
    let nonInc = true; for (let i = 1; i < V.length; i++) if (V[i] > V[i - 1] + eps) nonInc = false;
    if (!nonInc) return { kind: 'differential', why: 'the volume rises with dose somewhere, which a cumulative curve cannot do' };
    if (Math.abs(sum - 100) <= 1) return { kind: 'differential', why: 'the volumes add up to 100%' };
    if (first > 0 && sum / first >= 1.5) return { kind: 'cumulative', why: 'the volume never rises with dose, starts at ' + fmt.sig(first, 4) + ' and the volumes add up to ' + fmt.sig(sum, 4) + ', not to a single total' };
    return { kind: 'differential', why: 'too few bins to be a cumulative curve' };
  }
  // A DVH as differential bins [dose, volume fraction] summing to 1. A cumulative table C(D_i) becomes bins C_i - C_(i+1) at the mid-dose of
  // each interval, and the last point C_last at its own dose.
  function toDifferential(rows, kind) {
    const p = cleanDvh(rows); let bins = [];
    if (kind === 'cumulative') {
      for (let i = 0; i < p.length; i++) {
        const next = i + 1 < p.length ? p[i + 1] : null, v = p[i][1] - (next ? next[1] : 0), d = next ? (p[i][0] + next[0]) / 2 : p[i][0];
        if (v > 0) bins.push([d, v]);
      }
    } else bins = p.filter(x => x[1] > 0).map(x => [x[0], x[1]]);
    const tot = bins.reduce((a, b) => a + b[1], 0);
    return tot > 0 ? bins.map(b => [b[0], b[1] / tot]) : [];
  }
  // Statistics of one differential DVH with editable organ and tumour parameters.
  function dvhStats(bins, o) {
    const D = bins.map(b => b[0]), V = bins.map(b => b[1]);
    if (!D.length) return null;
    const mean = D.reduce((s, d, i) => s + d * V[i], 0), max = Math.max.apply(null, D);
    const eud = geud(D, V, o.a), lk = lkb(D, V, 1 / o.a, o.m, o.TD50), nf = Math.max(1, o.nf);
    // tumour: Poisson TCP with the clonogens spread in proportion to volume, each bin getting its own dose per fraction
    const N = Math.pow(10, o.logN); let S = 0; for (let i = 0; i < D.length; i++) S += V[i] * sfFrac(nf, D[i] / nf, o.al, o.be);
    const tc = Math.exp(-N * S), eudT = geud(D, V, o.aT);
    const cum = []; const top = max * 1.05 + 1;
    for (let k = 0; k <= 120; k++) { const d = top * k / 120; let v = 0; for (let i = 0; i < D.length; i++) if (D[i] >= d) v += V[i]; cum.push([d, 100 * v]); }
    // dose to a given volume, read from the cumulative curve
    const dAt = vol => { let best = 0; for (let i = 0; i < D.length; i++) { let v = 0; for (let j = 0; j < D.length; j++) if (D[j] >= D[i]) v += V[j]; if (v >= vol - 1e-12 && D[i] > best) best = D[i]; } return best; };
    return { mean: mean, max: max, eud: eud, lkb: lk, tcp: tc, eudT: eudT, cum: cum, d95: dAt(0.95), d50: dAt(0.5), d2: dAt(0.02), n: bins.length };
  }
  BL.radbio.dvh = { clean: cleanDvh, detect: detectDvh, toDifferential: toDifferential, stats: dvhStats };
  // a synthetic cumulative DVH for the sample button: a smooth organ curve with a high-dose tail (invented)
  function dvhSample() {
    const rows = []; for (let d = 0; d <= 70; d += 5) { const v = 100 / (1 + Math.exp((d - 28) / 8)); rows.push([d, +v.toFixed(2)]); }
    rows[0][1] = 100;
    return { kind: 'table', name: 'Sample cumulative DVH (synthetic)', columns: [{ name: 'Dose', unit: 'Gy' }, { name: 'Volume', unit: '%' }], rows: rows, meta: { format: 'sample', delimiter: 'none', header: true }, fromSample: true };
  }
  BL.radbio.dvhSample = dvhSample;
  function tabMydvh(box, st, ctx) {
    head(box, 'Your own dose-volume histogram', 'Load a table of dose and volume from a treatment plan of a phantom or a planning exercise, or type one in. The program works out whether it is cumulative or differential, turns it into bins, and finds the mean and maximum dose, the generalised equivalent uniform dose, the Lyman-Kutcher-Burman NTCP and a Poisson tumour control probability, with the parameters yours to set.',
      'These are model calculations with illustrative parameters that you can change; they are not predictions for a patient and not a plan evaluation. Use a phantom or exercise DVH: this page is for learning how the numbers move.');
    const key = 'radbio-dvh', held = BL.importer.recall(key);
    const S = { rows: held && held.rows2 ? held.rows2 : [], name: held ? held.name : '' };
    const status = h('p', { class: 'small muted', id: 'radbio-my-status' }), detect = h('p', { class: 'small', id: 'radbio-my-detect' }), out = h('div', { class: 'stack' }), cbox = h('div'), tblBox = h('div');
    const ctl = h('div', { class: 'stack' }), par = h('div', { class: 'stack' });
    ctx.rail.appendChild(BL.ui.group('Your DVH', [ctl])); ctx.rail.appendChild(BL.ui.group('Organ at risk (LKB)', [par]));
    const par2 = h('div', { class: 'stack' }); ctx.rail.appendChild(BL.ui.group('Tumour (Poisson, linear-quadratic)', [par2]));
    ctx.tiles.style.display = '';
    const T = (id, label, unit) => { const t = BL.ui.tile({ id: id, label: label, unit: unit || '' }); ctx.tiles.appendChild(t); return t; };
    const tMean = T('radbio-my-mean', 'Mean dose', 'Gy'), tMax = T('radbio-my-max', 'Maximum dose', 'Gy'), tEud = T('radbio-my-eud', 'gEUD, organ', 'Gy'), tLkb = T('radbio-my-lkb', 'LKB NTCP', '%'), tTcp = T('radbio-my-tcp', 'TCP if this is the target', '%');
    let chart = null;
    const kindNow = () => (st.kind === 'auto' ? detectDvh(S.rows) : { kind: st.kind, why: 'you chose it' });
    function draw() {
      const det = kindNow(), bins = toDifferential(S.rows, det.kind), res = dvhStats(bins, { a: 1 / st.n, m: st.m, TD50: st.TD50, logN: st.logN, nf: st.nf, al: st.al, be: st.be, aT: st.aT });
      status.textContent = S.rows.length ? 'Your DVH: ' + S.rows.length + ' rows' + (S.name ? ' from ' + S.name : '') + '.' : 'No DVH loaded yet. Load your own, or the sample, or type rows with the table on the page Normal tissue.';
      detect.textContent = S.rows.length ? 'Read as ' + det.kind + ' (' + det.why + '). ' + (res ? res.n + ' differential bins.' : '') : '';
      tMean.update({ value: res ? f1(res.mean) : '–' }); tMax.update({ value: res ? f1(res.max) : '–' }); tEud.update({ value: res ? f1(res.eud) : '–', sub: 'a = 1/n = ' + fmt.sig(1 / st.n, 3) });
      tLkb.update({ value: res ? f1(100 * res.lkb) : '–', sub: 'n ' + st.n + ', m ' + st.m + ', TD50 ' + st.TD50 + ' Gy' }); tTcp.update({ value: res ? f1(100 * res.tcp) : '–', sub: res ? 'tumour gEUD ' + f1(res.eudT) + ' Gy (a = ' + st.aT + ')' : '' });
      if (chart) { chart.destroy(); charts = charts.filter(c => c !== chart); } BL.clear(cbox);
      chart = ctx.chart(cbox, { aspect: 0.6, maxH: 340 });
      const series = [], marks = [];
      if (res) {
        series.push({ name: 'your DVH (cumulative)', color: '--s1', type: 'step', pts: res.cum });
        marks.push({ x: res.mean, label: 'mean' }); marks.push({ x: res.eud, label: 'gEUD' });
      }
      chart.set({ x: { label: 'dose', name: 'dose', unit: 'Gy', min: 0 }, y: { label: 'volume receiving at least this dose', name: 'volume', unit: '%', min: 0, max: 105 }, series: series, marks: marks, legendAlways: true, label: 'Your cumulative dose-volume histogram with the mean dose and the gEUD', empty: 'Load a DVH to see it here.' });
      BL.clear(out);
      if (res) out.appendChild(table(['Quantity', 'Value'], [['Mean dose, Gy', f2(res.mean)], ['Maximum dose, Gy', f2(res.max)], ['D95 (dose to 95% of the volume), Gy', f2(res.d95)], ['D50, Gy', f2(res.d50)], ['D2 (near-maximum), Gy', f2(res.d2)], ['gEUD, organ, a = ' + fmt.sig(1 / st.n, 3) + ', Gy', f2(res.eud)], ['LKB NTCP', fmt.pct(res.lkb, 2)], ['gEUD, tumour, a = ' + st.aT + ', Gy', f2(res.eudT)], ['Poisson TCP (' + st.nf + ' fractions, log₁₀ N = ' + st.logN + ')', fmt.pct(res.tcp, 2)]]));
      BL.clear(tblBox);
      if (bins.length) tblBox.appendChild(h('div', { style: 'max-height:240px;overflow:auto' }, table(['Bin dose, Gy', 'Volume, %'], bins.map(b => [f2(b[0]), f2(100 * b[1])]))));
    }
    function load() {
      BL.importer.open({ accept: ['table'], title: 'Your dose-volume histogram', help: 'A table with the dose in one column and the volume in another: cumulative (the volume receiving at least that dose) or differential bins. A header row is fine. Use a phantom or exercise plan only: nothing with patient names or numbers.', sample: dvhSample,
        columns: [{ id: 'dose', label: 'Dose', match: /dose|gy/i, index: 0, units: [['Gy', 1], ['cGy', 0.01]] }, { id: 'vol', label: 'Volume', match: /vol|%|cc|cm/i, index: 1, units: [['%', 1], ['cm³', 1], ['fraction', 1]] }],
        onData: res => {
          const m = res.map; S.rows = m && m.dose && m.vol ? m.dose.values.map((d, i) => [d, m.vol.values[i]]).filter(r => typeof r[0] === 'number' && typeof r[1] === 'number') : [];
          S.name = res.name; res.rows2 = S.rows; BL.importer.remember(key, res, res.keep ? true : undefined);
          draw();
        } });
    }
    ctl.appendChild(h('div', { class: 'row' }, BL.ui.button({ id: 'radbio-my-load', label: 'Load my DVH', icon: 'download', kind: 'primary', onClick: load }), BL.importer.clearButton(key, () => { S.rows = []; S.name = ''; draw(); })));
    ctl.appendChild(status); ctl.appendChild(BL.field('Kind of table', seg('radbio-my-kind', [['auto', 'Detect'], ['cumulative', 'Cumulative'], ['differential', 'Differential']], st.kind, v => { st.kind = v; draw(); }))); ctl.appendChild(detect); ctl.appendChild(BL.importer.privacyNote());
    const P = (box2, k, label, unit, o) => box2.appendChild(num('radbio-my-' + k, label, unit, st[k], o, v => { st[k] = v; draw(); }));
    P(par, 'n', 'LKB n (volume effect)', '', { step: 0.05, min: 0.01 }); P(par, 'm', 'LKB m (slope)', '', { step: 0.05, min: 0.01 }); P(par, 'TD50', 'TD50 (uniform dose, 50% risk)', 'Gy', { step: 1, min: 1 });
    P(par2, 'logN', 'log₁₀ of clonogens', '', { step: 0.5, min: 1 }); P(par2, 'al', 'α', 'Gy⁻¹', { step: 0.01, min: 0.01 }); P(par2, 'be', 'β', 'Gy⁻²', { step: 0.005, min: 0 }); P(par2, 'nf', 'Number of fractions', '', { step: 1, min: 1, max: 60 }); P(par2, 'aT', 'gEUD exponent for the tumour', '', { step: 1, min: -50, max: -1 });
    box.appendChild(BL.ui.panel('Your DVH', [cbox], { span: 'all', id: 'radbio-my-chart' }));
    box.appendChild(BL.ui.panel('Results', [out], { id: 'radbio-my-results' })); box.appendChild(BL.ui.panel('Differential bins used', [tblBox], { id: 'radbio-my-bins' }));
    box.appendChild(BL.ui.panel('What this analysis assumes', [h('ul', { class: 'prose small' },
      h('li', { text: 'Dose is physical dose in gray (cGy is converted) and volume is any unit: it is normalised to a total of 100%. For a tumour, the dose is taken as delivered in the number of fractions you enter, equal in size to its share of the bin dose.' }),
      h('li', { text: 'A cumulative table gives, at each dose, the volume receiving at least that dose. It is turned into bins by subtracting neighbouring rows and placing each bin at the middle of its dose interval; the last row is its own bin. A coarse table therefore smooths the dose distribution a little.' }),
      h('li', { html: 'gEUD = (Σ v<sub>i</sub> D<sub>i</sub><sup>a</sup>)<sup>1/a</sup>. The LKB model has a = 1/n and NTCP = Φ((gEUD − TD50) ÷ (m TD50)). The tumour uses a Poisson model, TCP = exp(−N Σ v<sub>i</sub> S<sub>i</sub>), with the LQ survival S<sub>i</sub> of each bin; no repopulation and no hypoxia.' }),
      h('li', { text: 'The parameters are illustrative and yours to change. Published parameter sets depend on the organ, the endpoint and the dose-fractionation they were fitted to, and none is built in here.' }))], { span: 'all' }));
    draw();
  }

  // =====================================================================================================
  const FNS = { mydvh: tabMydvh, survival: tabSurvival, assay: tabAssay, bed: tabBed, compare: tabCompare, gap: tabGap, doserate: tabDoserate, tcp: tabTcp, ntcp: tabNtcp, oxygen: tabOxygen, course: tabCourse, risk: tabRisk };
  let charts = [];
  let WB = null;
  BL.views.radbio = {
    enter(root, arg) {
      W3.add(MISSIONS); BL.addStyle('radbio3', '.rb-try{margin:0;padding:8px 12px;border-left:3px solid var(--accent);background:var(--tint);border-radius:0 var(--r-s) var(--r-s) 0;font-size:var(--t-s);color:var(--ink-2)}.rb-try b{color:var(--ink);font-family:var(--font-d)}');
      const saved = BL.store.get('radbio', {}) || {};
      const state = {};
      for (const k of Object.keys(DEF)) state[k] = Object.assign(clone(DEF[k]), saved.st && saved.st[k] ? saved.st[k] : {});
      let tab = FNS[arg] ? arg : (FNS[saved.tab] ? saved.tab : 'survival');
      if (FNS[arg]) state[arg] = clone(DEF[arg]);
      WB = BL.ui.workbench({ id: 'radbio', eyebrow: 'Radiobiology', title: 'From a survival curve to a treatment schedule',
        purpose: 'Calculators and small experiments for the quantitative radiobiology that a medical physicist is expected to know: survival, isoeffect, time and dose rate, tumour control, normal tissue, oxygen, and risk, with your own dose-volume histogram.',
        presets: { view: 'radbio', current: FNS[arg] ? arg : tab }, stage: 'surface', stageTitle: 'Curves',
        limits: ILL,
        about: [p1('Every curve is computed from the formula named beside it, with the values you set. The linear-quadratic model is reliable up to a few gray per fraction; the dose-volume models describe one endpoint of one organ with illustrative parameters. Data you load stays in this browser.')] });
      root.appendChild(WB.root);
      const tabs = BL.ui.tabs({ id: 'radbio-tab', label: 'Radiobiology pages', items: TABS.map(t => [t[0], t[1]]), value: tab, onChange: v => show(v) });
      WB.root.insertBefore(tabs, WB.root.querySelector('.wb-body'));
      const ctx = { rail: WB.rail, tiles: WB.tiles, chart(el, o) { const c = new BL.Chart(el, o); charts.push(c); return c; } };
      function show(t) {
        for (const c of charts) c.destroy();
        charts = [];
        tab = t;
        BL.store.set('radbio', { tab: t, st: state });
        for (const k of ['rail', 'stage', 'toolbar', 'tiles', 'panels']) BL.clear(WB[k]);
        WB.stageEl.style.display = 'none'; WB.tiles.style.display = 'none';
        const inner = h('div', { class: 'stack', style: 'grid-column:1 / -1' }); WB.panels.appendChild(inner);
        if (TRY[t]) inner.appendChild(h('p', { class: 'rb-try', id: 'radbio-try' }, h('b', { text: 'Try this: ' }), h('span', { text: TRY[t] })));
        FNS[t](inner, state[t], ctx);
        BL.radbio.state = state; BL.radbio.tab = t; BL.radbio.ctx = ctx;
      }
      show(tab);
    },
    leave() { for (const c of charts) c.destroy(); charts = []; WB = null; },
  };
  BL.addSection('planning', 'radbio', 'Radiobiology', 60, ['romp', 'dimp', 'hp']);
  BL.addPresets('radbio', [
    { id: 'survival', title: 'Survival curves: LQ, multi-target, fractionation' }, { id: 'assay', title: 'A virtual clonogenic assay with fitted α and β' },
    { id: 'bed', title: 'BED, EQD2 and the equivalent hypofractionated schedule' }, { id: 'compare', title: 'Two schedules compared in tumour and late tissue' },
    { id: 'gap', title: 'Repopulation, gaps and two fractions a day' }, { id: 'doserate', title: 'Dose rate, implants and combining beam and brachytherapy' },
    { id: 'tcp', title: 'Tumour control probability, slope and cold spots' }, { id: 'ntcp', title: 'gEUD, LKB, relative seriality and the therapeutic ratio' },
    { id: 'oxygen', title: 'Oxygen, reoxygenation, LET and RBE' }, { id: 'course', title: 'The four Rs in a fractionated course' }, { id: 'risk', title: 'Stochastic and deterministic effects' }, { id: 'mydvh', title: 'Analyse your own dose-volume histogram' }]);
})();
