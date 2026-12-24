/* Beamline Lab brachytherapy: sources and decay, the TG-43 formalism, a dose calculator, a planning bench, permanent
 * implants, well-chamber calibration, what water-based TG-43 misses (Monte Carlo) and brachytherapy safety.
 *
 * Where the numbers come from (details are also printed on the page):
 *   READ     Dose-rate constants, mean photon energies, the mHDR-v2 core size and the two published fits of its radial
 *            dose function (Taylor and Rogers, CLRP database page, 2008; Safigholi et al. 2020 and 2023, arXiv:2005.02842
 *            and arXiv:2212.03948). The notes folder records exactly what was read.
 *   DERIVED  The TG-43 geometry functions (pure geometry), decay, the LQ formulae for permanent implants.
 *   COMPUTED Radial dose functions of the other nuclides: this program's Monte Carlo engine. The engine is a 2D slice,
 *            uniform in z, so a point source in it is really a line source along z. The dose of an infinite uniform line
 *            source is the z-integral of the dose of a point source, so the point-source radial dose function is
 *            recovered by inverting that integral (an Abel transform) with a smoothness constraint. See lineFromPoint.
 *   TYPICAL  Half-lives, air-kerma rate constants, source strengths, lead half-value layers and tolerances are
 *            textbook-level values that were not read in a document during this project. They are labelled typical.
 *   ILLUSTRATIVE  The anisotropy function F(r, theta) of the generic sources has the right shape but is not a published
 *            table. It is labelled so wherever it is used.
 */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt;
  const LN2 = Math.LN2, D2R = Math.PI / 180;

  // =====================================================================================================
  // 1. Data
  // =====================================================================================================
  // Photon lines (MeV, number per decay). READ: Ir-192, Co-60 and Cs-137 from the LNHB/CEA Table de Radionucleides (gamma lines;
  // the Pt and Os x rays of Ir-192 and the Ba x rays of Cs-137 are left out because the capsule absorbs them); I-125 and Pd-103 from
  // TG-43U1 Table XIII.
  const LINES = {
    ir192: [[0.20579430, 0.0334], [0.2832668, 0.00266], [0.29595650, 0.2872], [0.30845507, 0.2968], [0.31650618, 0.8275], [0.3744852, 0.00726], [0.4164688, 0.00669], [0.4680688, 0.4781], [0.4845751, 0.03189], [0.5885810, 0.04517], [0.60441105, 0.0820], [0.6124621, 0.0534], [0.8845365, 0.00291], [0.1363426, 0.00199]],
    co60: [[1.173228, 0.9985], [1.332492, 0.999826]],
    cs137: [[0.661655, 0.8501]],
    i125: [[0.027202, 0.406], [0.027472, 0.757], [0.03098, 0.202], [0.03171, 0.0439], [0.035492, 0.0668]],
    pd103: [[0.020074, 0.224], [0.020216, 0.423], [0.02272, 0.104], [0.02318, 0.0194], [0.03975, 0.00068], [0.29498, 0.00003], [0.3575, 0.00022], [0.4971, 0.00004]],
  };
  const meanE = l => { let s = 0, w = 0; for (const a of l) { s += a[0] * a[1]; w += a[1]; } return s / w; };

  const SRC = {
    ir192: { id: 'ir192', name: 'Iridium-192', short: 'Ir-192', role: 'HDR afterloader', T: 73.827, Tunit: 'd', gamma: 0.109, sk: 4.0e4, lambda: 1.109, L: 0.36, tvl: '', typicalSk: 'about 4 × 10⁴ U (a new 370 GBq, 10 Ci, source)',
      eRead: 'about 355 to 362 keV leaving the source (Safigholi 2023)', eMean: 0.358, lamNote: '1.109 (12) cGy h⁻¹ U⁻¹, consensus for the microSelectron-v2 type; 1.109 ± 0.002 by Monte Carlo (CLRP 2008, Safigholi 2023)' },
    co60: { id: 'co60', name: 'Cobalt-60', short: 'Co-60', role: 'HDR afterloader', T: 5.2711 * 365.25, Tunit: 'y', gamma: 0.309, sk: 1.7e4, lambda: 1.098, L: 0.35, typicalSk: 'about 1.7 × 10⁴ U (a new source of about 55 GBq)',
      eRead: 'about 1210 to 1240 keV leaving the source (Safigholi 2023)', eMean: 1.225, lamNote: '1.092 (5) and 1.089 (5) consensus for two source models; 1.0985 and 1.0966 by Monte Carlo (Safigholi 2023)' },
    cs137: { id: 'cs137', name: 'Caesium-137', short: 'Cs-137', role: 'LDR tubes and needles', T: 30.018 * 365.25, Tunit: 'y', gamma: 0.078, sk: 60, lambda: 1.094, L: 1.4, typicalSk: 'tens of U per tube (about 10 to 40 mCi)',
      eRead: 'about 644 to 648 keV leaving the source (Safigholi 2023)', eMean: 0.646, lamNote: '1.094 (18) consensus; 1.0956 by Monte Carlo for one model (Safigholi 2023)' },
    i125: { id: 'i125', name: 'Iodine-125', short: 'I-125', role: 'permanent seeds', T: 59.4, Tunit: 'd', gamma: 0.0355, gread: true, sk: 0.5, lambda: 0.965, L: 0.3, typicalSk: 'about 0.3 to 0.8 U per seed',
      eRead: '27.68 keV averaged over 22 seed models (Safigholi 2020)', eMean: 0.02768, lamNote: '0.965 cGy h⁻¹ U⁻¹: consensus value of the model in TG-43U1 Table I' },
    pd103: { id: 'pd103', name: 'Palladium-103', short: 'Pd-103', role: 'permanent seeds', T: 16.991, Tunit: 'd', gamma: 0.0361, gread: true, sk: 1.5, lambda: 0.686, L: 0.423, typicalSk: 'about 1 to 2 U per seed',
      eRead: '20.55 keV averaged over 17 source models (Safigholi 2020)', eMean: 0.02055, lamNote: '0.686 cGy h⁻¹ U⁻¹ consensus for one model (TheraSeed 200); 0.684 by Monte Carlo (Safigholi 2020)' },
  };
  const SRC_ORDER = ['ir192', 'co60', 'cs137', 'i125', 'pd103'];

  // Consensus data of one I-125 seed design, TG-43U1 (Rivard et al. 2004): Table II (g_L, L = 3.0 mm) and Table V (F), read on the page images.
  const G125 = [[0.1, 1.055], [0.15, 1.078], [0.25, 1.082], [0.5, 1.071], [0.75, 1.042], [1, 1], [1.5, 0.908], [2, 0.814], [3, 0.632], [4, 0.496], [5, 0.364], [6, 0.270], [7, 0.199], [8, 0.148], [9, 0.109], [10, 0.0803]];
  const F125R = [0.5, 1, 2, 3, 4, 5];
  const F125 = [[0, [0.333, 0.370, 0.442, 0.488, 0.520, 0.550]], [5, [0.400, 0.429, 0.497, 0.535, 0.561, 0.587]], [10, [0.519, 0.537, 0.580, 0.609, 0.630, 0.645]], [20, [0.716, 0.705, 0.727, 0.743, 0.752, 0.760]], [30, [0.846, 0.834, 0.842, 0.846, 0.848, 0.852]],
    [40, [0.926, 0.925, 0.926, 0.926, 0.928, 0.928]], [50, [0.972, 0.972, 0.970, 0.969, 0.969, 0.969]], [60, [0.991, 0.991, 0.987, 0.987, 0.987, 0.987]], [70, [0.996, 0.996, 0.996, 0.995, 0.995, 0.995]], [80, [1, 1, 1, 0.999, 0.999, 0.999]], [90, [1, 1, 1, 1, 1, 1]]];
  const PHI125 = [0.973, 0.944, 0.941, 0.942, 0.943, 0.944];       // phi_an(r) at the same radii, Table V
  // The point-source column g_P of the same seed, Table II (page image, read again on 7 Dec 2026). It goes with 1/r² (TG-43U1 Eq. 10).
  const G125P = [[0.1, 0.696], [0.15, 0.853], [0.25, 0.982], [0.5, 1.048], [0.75, 1.036], [1, 1], [1.5, 0.912], [2, 0.819], [3, 0.636], [4, 0.499], [5, 0.367], [6, 0.272], [7, 0.200], [8, 0.149], [9, 0.110], [10, 0.0809]];
  // Consensus data of one Pd-103 seed design (Theragenics model 200), TG-43U1 (Rivard et al. 2004), read on the page images on
  // 7 Dec 2026 (copy at https://irochouston.mdanderson.org/rpc/BrachySeeds/TG-43-Update-1.pdf): Table III, g_L (line source,
  // L = 4.23 mm) and g_P (point source), 0.1 to 10 cm (the values at 0.75, 3.5 and 7 cm are boldface in the original: interpolated);
  // Table X, the 1D anisotropy function phi_an(r) (the values at 0.25, 0.5 and 7.5 cm are italic in the original: non-consensus
  // data from candidate datasets). The 2D anisotropy F(r, theta) of Table X is not transcribed here.
  const G103L = [[0.1, 0.911], [0.15, 1.21], [0.25, 1.37], [0.3, 1.38], [0.4, 1.36], [0.5, 1.30], [0.75, 1.15], [1, 1.000], [1.5, 0.749], [2, 0.555], [2.5, 0.410], [3, 0.302], [3.5, 0.223], [4, 0.163], [5, 0.0887], [6, 0.0482], [7, 0.0262], [10, 0.00615]];
  const G103P = [[0.1, 0.494], [0.15, 0.831], [0.25, 1.154], [0.3, 1.220], [0.4, 1.269], [0.5, 1.248], [0.75, 1.137], [1, 1.000], [1.5, 0.755], [2, 0.561], [2.5, 0.415], [3, 0.306], [3.5, 0.226], [4, 0.165], [5, 0.0900], [6, 0.0489], [7, 0.0266], [10, 0.00624]];
  // Caution: 1.130 (0.25 cm) and 0.880 (0.5 cm) are italic in Table X, so candidate-dataset values and not consensus values; the
  // implant sum (ldrImplant, point form, distances clamped to 0.2 cm and above) uses them between 0.2 and 0.5 cm. The page says so.
  const PHI103 = [[0.25, 1.130], [0.5, 0.880], [0.75, 0.859], [1, 0.855], [2, 0.870], [3, 0.884], [4, 0.895], [5, 0.897], [7.5, 0.918]];
  function f125(r, thDeg) {
    let t = Math.abs(thDeg) % 360; if (t > 180) t = 360 - t; if (t > 90) t = 180 - t;
    const rr = Math.max(F125R[0], Math.min(F125R[5], r)); let j = 0; while (j < 4 && F125R[j + 1] < rr) j++;
    const fr = (rr - F125R[j]) / (F125R[j + 1] - F125R[j]); let k = 0; while (k < F125.length - 2 && F125[k + 1][0] < t) k++;
    const ft = (t - F125[k][0]) / (F125[k + 1][0] - F125[k][0]), val = i => F125[i][1][j] + fr * (F125[i][1][j + 1] - F125[i][1][j]);
    return val(k) + ft * (val(k + 1) - val(k));
  }
  // mHDR-v2 radial dose function, two published fits (CLRP database page, valid 0.20 to 20 cm). Coefficients read on 1 Dec 2026.
  const FIT1 = { a: [-8.2166e-4, 6.3598e-3, 9.8048e-1, 1.3689e-1, 6.4290e-3, 1.9392e-4], k: 1.2180e-1 };
  const FIT2 = [9.9261e-1, 7.8168e-3, -2.1387e-4, -2.2267e-4, 1.4463e-5, -2.8518e-7];
  function gFit1(r) { const a = FIT1.a; return (a[0] / (r * r) + a[1] / r + a[2] + a[3] * r + a[4] * r * r + a[5] * r * r * r) * Math.exp(-FIT1.k * r); }
  function gFit2(r) { let s = 0, p = 1; for (const c of FIT2) { s += c * p; p *= r; } return s; }

  // =====================================================================================================
  // 2. Pure physics: BL.brachy
  // =====================================================================================================
  const decayFactor = (t, T) => Math.pow(0.5, t / T);
  const decay = (S0, T, t) => S0 * decayFactor(t, T);
  // Treatment time that gives the same dose when the source strength has changed from S0 to S: t = t0 S0 / S.
  const timeScale = (t0, S0, S) => t0 * S0 / S;
  const activityToSK = (A_MBq, gammaAkr) => A_MBq * gammaAkr;      // U = uGy m2 / h, with gamma in uGy m2 / (MBq h)
  const skToActivity = (SK, gammaAkr) => SK / gammaAkr;

  // Point-source geometry function (cm^-2).
  const GP = r => 1 / (r * r);
  // Line-source geometry function (TG-43U1): G_L = beta / (L r sin(theta)), and 1 / (r^2 - L^2/4) on the long axis.
  // r in cm, theta in degrees from the long axis, L the active length in cm.
  function beta(r, thDeg, L) {
    const th = thDeg * D2R, x = r * Math.cos(th), y = Math.abs(r * Math.sin(th));
    return Math.atan2(y, x - L / 2) - Math.atan2(y, x + L / 2);
  }
  function GL(r, thDeg, L) {
    if (!(L > 0)) return GP(r);
    const th = thDeg * D2R, s = Math.abs(Math.sin(th));
    if (s < 1e-7) { const d = r * r - L * L / 4; return d > 0 ? 1 / d : NaN; }
    return beta(r, thDeg, L) / (L * r * s);
  }
  // Interpolation in a table of [x, y] points, linear in x and in y; flat beyond the ends.
  function interp(pts, x) {
    const n = pts.length;
    if (x <= pts[0][0]) return pts[0][1];
    if (x >= pts[n - 1][0]) return pts[n - 1][1];
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (pts[m][0] <= x) lo = m; else hi = m; }
    const f = (x - pts[lo][0]) / (pts[hi][0] - pts[lo][0]);
    return pts[lo][1] + f * (pts[hi][1] - pts[lo][1]);
  }
  // The same, but interpolating ln y: right for a radial dose function that falls roughly exponentially.
  function interpLog(pts, x) {
    const n = pts.length;
    if (x <= pts[0][0]) return pts[0][1];
    if (x >= pts[n - 1][0]) { const a = pts[n - 2], b = pts[n - 1]; return b[1] * Math.pow(b[1] / a[1], (x - b[0]) / (b[0] - a[0])); }
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (pts[m][0] <= x) lo = m; else hi = m; }
    const f = (x - pts[lo][0]) / (pts[hi][0] - pts[lo][0]);
    return pts[lo][1] * Math.pow(pts[hi][1] / pts[lo][1], f);
  }

  // A source model: everything the dose engine needs. g is normalised to 1 at 1 cm and F to 1 on the transverse axis.
  // Illustrative anisotropy: a dip on the long axis, deepest close to the source (self-absorption in the core and cable).
  function fModel(kind) {
    const P = kind === 'seed' ? { a0: 0.55, rs: 5.0, a1: 0.05, n: 2 } : { a0: 0.30, rs: 1.3, a1: 0.025, n: 4 };
    return function (r, thDeg) { const c = Math.cos(thDeg * D2R), A = P.a0 * Math.exp(-r / P.rs) + P.a1; const F = 1 - A * Math.pow(Math.abs(c), P.n); return F < 0.02 ? 0.02 : F; };
  }
  // The radial dose function comes in two forms that must not be mixed (TG-43U1 Eqs. 6, 10 to 12): the line-source form g_L goes with
  // the line geometry function G_L, the point-source form g_P with 1/r². Both describe the same dose on the transverse axis, so one
  // follows from the other by the ratio of the geometry functions: g_P(r) = g_L(r) [G_L(r, 90°) / G_L(r0, 90°)] r² (r0 = 1 cm).
  // o.g is g_L unless o.gForm is 'P' (then it is g_P, as for this program's own Monte Carlo curves, which are point-source functions);
  // o.gP is a published g_P column, used as it is; o.phi is a published phi_an(r) table [[r, phi]] for the point form.
  function makeSource(o) {
    const L = o.L, G1 = GL(1, 90, L), geoP = r => (L > 0 ? GL(r, 90, L) / G1 * r * r : 1);
    const pointForm = o.gForm === 'P', gLraw = pointForm ? (r => o.g(r) / geoP(r)) : o.g, gPraw = o.gP || (pointForm ? o.g : (r => o.g(r) * geoP(r)));
    const gL1 = gLraw(1), gP1 = gPraw(1), gn = r => gLraw(r) / gL1, gpn = r => gPraw(r) / gP1;
    const F = o.F || (() => 1);
    const s = { id: o.id, name: o.name || o.id, L: L, lambda: o.lambda, g: gn, gP: gpn, gForm: pointForm ? 'P' : 'L', gPsrc: o.gP ? 'published' : 'derived', F: F, gNote: o.gNote || '', fNote: o.fNote || 'F = 1 (isotropic)', T: o.T,
      rate(SK, r, th) { return SK * o.lambda * GL(r, th, L) / G1 * gn(r) * F(r, th); },             // cGy / h, line form (TG-43U1 Eq. 1)
      ratePoint(SK, r) { return SK * o.lambda * GP(r) / GP(1) * gpn(r) * s.phiPoint(r); },           // point form (TG-43U1 Eq. 10)
      phiAn(r) {                                                                                      // anisotropy factor, solid-angle weighted
        let num = 0, den = 0; const n = 90;
        for (let i = 0; i < n; i++) { const t = (i + 0.5) * 180 / n, w = Math.sin(t * D2R); const gl = GL(r, t, L); if (!isFinite(gl)) continue; num += gl * F(r, t) * w; den += w; }
        const tr = GL(r, 90, L) * F(r, 90);
        return num / den / tr;
      },
      phiPoint(r) { return o.phi && o.F ? interp(o.phi, r) : s.phiAn(r); } };                       // the published phi_an where there is one
    return s;
  }

  // ----- dwells, superposition, optimisation -----
  // A dwell: { x, y, z (cm), ax, ay, az (unit vector along the source), t (s) }.
  function dwellGeom(d, px, py, pz) {
    const dx = px - d.x, dy = py - d.y, dz = pz - d.z, zz = dx * d.ax + dy * d.ay + dz * d.az;
    const perp2 = dx * dx + dy * dy + dz * dz - zz * zz, yy = perp2 > 0 ? Math.sqrt(perp2) : 0;
    return { r: Math.hypot(yy, zz), th: Math.atan2(yy, zz) / D2R };
  }
  // Dose (cGy) at points pts = [[x, y, z], ...] from dwells with their times; SK in U.
  function superpose(src, dwells, SK, pts) {
    const out = new Float64Array(pts.length);
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]; let D = 0;
      for (const d of dwells) {
        if (!(d.t > 0)) continue;
        const g = dwellGeom(d, p[0], p[1], p[2] || 0);
        const rr = g.r < 0.05 ? 0.05 : g.r;
        const q = src.rate(SK, rr, g.th);
        if (isFinite(q)) D += q * d.t / 3600;
      }
      out[i] = D;
    }
    return out;
  }
  // Matrix of dose per second of dwell (cGy/s) at each point from each dwell, rows = points.
  function doseMatrix(src, dwells, SK, pts) {
    return pts.map(p => dwells.map(d => { const g = dwellGeom(d, p[0], p[1], p[2] || 0); const q = src.rate(SK, g.r < 0.05 ? 0.05 : g.r, g.th); return isFinite(q) ? q / 3600 : 0; }));
  }
  // Solve the small symmetric positive-definite system N x = b (Gaussian elimination with partial pivoting).
  function solve(N, b) {
    const n = b.length, M = N.map((row, i) => row.concat([b[i]]));
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      if (Math.abs(M[p][c]) < 1e-300) return null;
      if (p !== c) { const t = M[p]; M[p] = M[c]; M[c] = t; }
      for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
    }
    const x = new Array(n);
    for (let r = n - 1; r >= 0; r--) { let s = M[r][n]; for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k]; x[r] = s / M[r][r]; }
    return x;
  }
  // Non-negative least squares, min |A x - b|^2 with x >= 0 (Lawson and Hanson, 1974, active-set method).
  function nnls(A, b, maxIter) {
    const m = A.length, n = m ? A[0].length : 0, x = new Array(n).fill(0), inP = new Array(n).fill(false);
    const colDot = (i, j) => { let s = 0; for (let k = 0; k < m; k++) s += A[k][i] * A[k][j]; return s; };
    const colb = j => { let s = 0; for (let k = 0; k < m; k++) s += A[k][j] * b[k]; return s; };
    const AtA = []; for (let i = 0; i < n; i++) { AtA.push([]); for (let j = 0; j < n; j++) AtA[i].push(j < i ? AtA[j][i] : colDot(i, j)); }
    const Atb = []; for (let j = 0; j < n; j++) Atb.push(colb(j));
    const tol = 1e-12 * (Math.max.apply(null, AtA.map((r, i) => r[i])) || 1);
    const lim = maxIter || 6 * n + 20;
    for (let it = 0; it < lim; it++) {
      const w = []; for (let j = 0; j < n; j++) { let s = Atb[j]; for (let k = 0; k < n; k++) s -= AtA[j][k] * x[k]; w.push(s); }
      let jm = -1, wm = tol; for (let j = 0; j < n; j++) if (!inP[j] && w[j] > wm) { wm = w[j]; jm = j; }
      if (jm < 0) break;
      inP[jm] = true;
      for (let inner = 0; inner < 3 * n + 5; inner++) {
        const idx = []; for (let j = 0; j < n; j++) if (inP[j]) idx.push(j);
        const sol = solve(idx.map(i => idx.map(j => AtA[i][j] + (i === j ? 1e-12 * AtA[i][i] : 0))), idx.map(i => Atb[i]));
        if (!sol) { inP[jm] = false; break; }
        if (sol.every(v => v > 0)) { idx.forEach((i, k) => { x[i] = sol[k]; }); break; }
        let alpha = Infinity; idx.forEach((i, k) => { if (sol[k] <= 0) { const a = x[i] / (x[i] - sol[k]); if (a < alpha) alpha = a; } });
        idx.forEach((i, k) => { x[i] += alpha * (sol[k] - x[i]); });
        for (const i of idx) if (x[i] < 1e-12) { x[i] = 0; inP[i] = false; }
      }
    }
    return x;
  }
  // Dwell times (s) that best reproduce the doses wanted at points. points: [{ x, y, z, dose (cGy), w (weight, optional) }].
  function optimise(src, dwells, SK, points) {
    const pts = points.map(p => [p.x, p.y, p.z || 0]), M = doseMatrix(src, dwells, SK, pts);
    const A = M.map((row, i) => { const w = Math.sqrt(points[i].w === undefined ? 1 : points[i].w); return row.map(v => v * w / Math.max(points[i].dose, 1e-9)); });
    const b = points.map((p, i) => Math.sqrt(p.w === undefined ? 1 : p.w));          // relative deviations are what is minimised
    return nnls(A, b);
  }
  // A simple geometric weighting: a dwell whose neighbours are close already gets dose from them, so it gets less time.
  function geometricWeights(dwells) {
    const w = dwells.map((d, i) => { let s = 1; dwells.forEach((e, j) => { if (j !== i) { const r2 = (d.x - e.x) ** 2 + (d.y - e.y) ** 2 + (d.z - e.z) ** 2; s += 1 / Math.max(r2, 0.04); } }); return 1 / s; });
    const m = Math.max.apply(null, w); return w.map(v => v / m);
  }

  // ----- isodose lines on a grid (marching squares) -----
  // grid: Float64Array of ny rows by nx columns of values at (x0 + i dx, y0 + j dy). Returns segments [x1, y1, x2, y2].
  function contour(grid, nx, ny, x0, y0, dx, dy, level) {
    const seg = [], v = (i, j) => grid[j * nx + i];
    const at = (xa, ya, va, xb, yb, vb) => { const f = (level - va) / (vb - va); return [xa + f * (xb - xa), ya + f * (yb - ya)]; };
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = v(i, j), b = v(i + 1, j), c = v(i + 1, j + 1), d = v(i, j + 1);
      const code = (a >= level ? 1 : 0) | (b >= level ? 2 : 0) | (c >= level ? 4 : 0) | (d >= level ? 8 : 0);
      if (code === 0 || code === 15) continue;
      const X = x0 + i * dx, Y = y0 + j * dy, E = [];
      if ((a >= level) !== (b >= level)) E.push(at(X, Y, a, X + dx, Y, b));
      if ((b >= level) !== (c >= level)) E.push(at(X + dx, Y, b, X + dx, Y + dy, c));
      if ((c >= level) !== (d >= level)) E.push(at(X + dx, Y + dy, c, X, Y + dy, d));
      if ((d >= level) !== (a >= level)) E.push(at(X, Y + dy, d, X, Y, a));
      if (E.length === 2) seg.push([E[0][0], E[0][1], E[1][0], E[1][1]]);
      else if (E.length === 4) { seg.push([E[0][0], E[0][1], E[1][0], E[1][1]]); seg.push([E[2][0], E[2][1], E[3][0], E[3][1]]); }
    }
    return seg;
  }

  // ----- permanent implants and radiobiology -----
  // Total dose from a source that decays for ever: initial dose rate times the mean life, T / ln 2 = 1.4427 half-lives.
  const permanentDose = (R0, T) => R0 * T / LN2;                                    // R0 in Gy/h, T in h -> Gy
  const permanentDoseAt = (R0, T, t) => R0 * T / LN2 * (1 - Math.pow(0.5, t / T));
  // Biologically effective dose of a permanent implant, linear-quadratic model with exponential repair (rate mu, per h)
  // and no repopulation: BED = (R0 / lambda) [1 + R0 / ((mu + lambda) (alpha/beta))].
  function bedPermanent(R0, T, mu, ab) { const lam = LN2 / T; return R0 / lam * (1 + R0 / ((mu + lam) * ab)); }
  const bedAcute = (n, d, ab) => n * d * (1 + d / ab);

  // ----- well chamber -----
  const kTP = (T, P, T0, P0) => (273.15 + T) / (273.15 + (T0 === undefined ? 20 : T0)) * (P0 === undefined ? 101.325 : P0) / P;
  // Relative response of a well chamber along its axis: flat near the sweet spot, falling off on either side (a model, not a measurement).
  const sweetResponse = (z, z0, w) => Math.exp(-0.5 * Math.pow((z - z0) / w, 4));

  // ----- Monte Carlo: radial dose function from a line-source run (Abel inversion) -----
  // The engine runs a slice that is uniform in z, so a source "point" is a line along z. If D_point(r) = y(r) / r^2 then
  // the line-source dose is D_line(d) = (2 / d) * integral from 0 to pi/2 of y(d / cos(phi)) dphi.
  const R_NODES = (() => { const a = []; for (let j = 0; j <= 38; j++) a.push(0.25 * Math.pow(60 / 0.25, j / 38)); return a; })();
  function abelRow(d, nodes, nphi) {
    const M = nodes.length, row = new Array(M).fill(0), rmax = nodes[M - 1];
    const phimax = d >= rmax ? 0 : Math.acos(d / rmax), n = nphi || 700;
    for (let k = 0; k <= n; k++) {
      const phi = phimax * k / n, wgt = (k === 0 || k === n ? 0.5 : 1) * phimax / n, r = d / Math.cos(phi);
      let lo = 0, hi = M - 1;
      if (r <= nodes[0]) { row[0] += wgt; continue; }
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (nodes[m] <= r) lo = m; else hi = m; }
      const f = (r - nodes[lo]) / (nodes[hi] - nodes[lo]);
      row[lo] += wgt * (1 - f); row[hi] += wgt * f;
    }
    return row.map(v => v * 2 / d);
  }
  // y on the nodes (smooth, non-negative-ish) from line-source doses D at distances d with standard errors sig.
  function invertLine(d, D, sig, lam) {
    const nodes = R_NODES, M = nodes.length, m = d.length;
    const A = d.map(x => abelRow(x, nodes));
    const N = []; for (let i = 0; i < M; i++) N.push(new Array(M).fill(0));
    const b = new Array(M).fill(0);
    for (let k = 0; k < m; k++) { const w = 1 / (sig[k] * sig[k]); for (let i = 0; i < M; i++) { const ai = A[k][i]; if (!ai) continue; b[i] += w * ai * D[k]; for (let j = 0; j < M; j++) N[i][j] += w * ai * A[k][j]; } }
    let tr = 0; for (let i = 0; i < M; i++) tr += N[i][i]; const s = (lam === undefined ? 3e-3 : lam) * tr / M;
    for (let i = 1; i < M - 1; i++) { const c = [1, -2, 1]; for (let p = 0; p < 3; p++) for (let q = 0; q < 3; q++) N[i - 1 + p][i - 1 + q] += s * c[p] * c[q]; }
    for (let i = 0; i < M; i++) N[i][i] += 1e-9 * tr / M;
    const y = solve(N, b);
    return y ? { nodes: nodes, y: y } : null;
  }
  const lineForward = (nodes, y, d) => abelRow(d, nodes).reduce((s, a, i) => s + a * y[i], 0);
  const yAt = (nodes, y, r) => { const pts = nodes.map((x, i) => [x, y[i]]); return interp(pts, r); };
  const G_RADII = [0.5, 0.75, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 7, 8, 10, 12, 15];

  // Run the engine for one source (lines) in a uniform water world; returns per-chunk line doses. Synchronous slices
  // of 'step' histories can be driven by the caller: run(k) does chunk k.
  function lineJob(lines, o) {
    const B = BL.B, nx = o.nx || 200, hh = o.h || 0.2, c = nx * hh / 2;
    const W = B.createWorld(nx, nx, hh, {}); W.mat.fill(BL.ID.water);
    const beam = { q: 0, iso: true, x: c, y: c, lines: lines.map(l => [l[0], l[1]]) };
    const dmax = o.dmax || 18, nb = Math.floor(dmax / hh), cells = [];
    for (let iy = 0; iy < nx; iy++) for (let ix = 0; ix < nx; ix++) {
      const d = Math.hypot((ix + 0.5) * hh - c, (iy + 0.5) * hh - c), b = Math.floor(d / hh);
      if (b >= 2 && b < nb) cells.push([iy * nx + ix, b, d]);
    }
    const sumD = new Float64Array(nb), cnt = new Float64Array(nb), sd = new Float64Array(nb);
    for (const q of cells) { cnt[q[1]]++; sd[q[1]] += q[2]; }
    const bins = []; for (let b = 2; b < nb; b++) if (cnt[b]) bins.push(b);
    const dBin = bins.map(b => sd[b] / cnt[b]);
    function chunk(n) {
      B.resetTallies(W); B.run(W, beam, n);
      sumD.fill(0); for (const q of cells) sumD[q[1]] += W.edep[q[0]];
      return bins.map(b => sumD[b] / cnt[b] / n);
    }
    return { d: dBin, chunk: chunk, W: W };
  }
  // Combine chunks: g(r) with standard errors, normalised to 1 at 1 cm.
  function gFromChunks(d, chunks, lam) {
    const K = chunks.length, mean = d.map((_, i) => chunks.reduce((s, c) => s + c[i], 0) / K);
    const se = d.map((_, i) => { const v = chunks.reduce((s, c) => s + (c[i] - mean[i]) ** 2, 0) / (K - 1); return Math.sqrt(v / K); });
    const floor = Math.max.apply(null, mean) * 1e-4, sig = se.map((s, i) => Math.max(s, 0.01 * mean[i], floor));
    const per = chunks.map(c => invertLine(d, c, sig.map(s => s * Math.sqrt(K)), lam));
    const all = invertLine(d, mean, sig, lam);
    const g = G_RADII.map(r => yAt(all.nodes, all.y, r) / yAt(all.nodes, all.y, 1));
    const gk = per.map(p => G_RADII.map(r => yAt(p.nodes, p.y, r) / yAt(p.nodes, p.y, 1)));
    const gse = G_RADII.map((_, i) => { const mu = gk.reduce((s, a) => s + a[i], 0) / K; return Math.sqrt(gk.reduce((s, a) => s + (a[i] - mu) ** 2, 0) / (K - 1) / K); });
    return { r: G_RADII.slice(), g: g, se: gse, nodes: all.nodes, y: all.y, d: d, D: mean };
  }
  function mcRadial(lines, n, o) {
    o = o || {}; const K = o.chunks || 6, job = lineJob(lines, o), chunks = [];
    for (let k = 0; k < K; k++) { chunks.push(job.chunk(Math.round(n / K))); if (o.onChunk) o.onChunk(k + 1, K); }
    const res = gFromChunks(job.d, chunks, o.lam); res.n = Math.round(n / K) * K; return res;
  }

  // Lead half-value layer (cm) for a set of photon lines, narrow beam, from the NIST attenuation data in the engine.
  function hvlLead(lines) {
    const m = BL.B.MATS[BL.ID.lead], rho = m.rho, mu = lines.map(l => [m.muRho(l[0]) * rho, l[1]]);
    const T = x => { let s = 0, w = 0; for (let i = 0; i < mu.length; i++) { s += mu[i][1] * Math.exp(-mu[i][0] * x); w += mu[i][1]; } return s / w; };
    let lo = 0, hi = 50; for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (T(mid) > 0.5) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  }

  BL.brachy = { LINES: LINES, SRC: SRC, SRC_ORDER: SRC_ORDER, meanE: meanE, decayFactor: decayFactor, decay: decay, timeScale: timeScale, activityToSK: activityToSK, skToActivity: skToActivity,
    GP: GP, GL: GL, beta: beta, gFit1: gFit1, gFit2: gFit2, interp: interp, interpLog: interpLog, fModel: fModel, makeSource: makeSource, dwellGeom: dwellGeom,
    superpose: superpose, doseMatrix: doseMatrix, nnls: nnls, solve: solve, optimise: optimise, geometricWeights: geometricWeights, contour: contour,
    permanentDose: permanentDose, permanentDoseAt: permanentDoseAt, bedPermanent: bedPermanent, bedAcute: bedAcute, kTP: kTP, sweetResponse: sweetResponse,
    invertLine: invertLine, lineForward: lineForward, abelRow: abelRow, R_NODES: R_NODES, lineJob: lineJob, gFromChunks: gFromChunks, mcRadial: mcRadial, G_RADII: G_RADII, hvlLead: hvlLead };

  // =====================================================================================================
  // 3. Page helpers and shared state
  // =====================================================================================================
  const sig = fmt.sig, fix = fmt.fix;
  const SKEY = 'brachy';
  const DEF = { tab: 'sources',
    src: { nuc: 'ir192', s0: 40000, days: 30, t0: 300, act: 370 },
    t43: { nuc: 'ir192', L: 0, r: 1, th: 90, gsrc: 'pub', useF: true },
    dose: { nuc: 'ir192', dsk: 40000, al: 2, aw: 1, dtime: 60, L: 0, useF: true },
    plan: { kind: 'cylinder', mode: 'geo', SK: 40000, nuc: 'ir192', Rx: 700, rc: 1.5, len: 6, tandem: 'ovoid', shift: 0.1, useF: true, hand: {} },
    ldr: { nuc: 'i125', D: 14500, dia: 3.0, sp: 1.0, ab: 3, mu: 0.46, sk: 0.5 },
    cal: { day: null, log: [], z: 0 },
    own: { nuc: 'ir192', T: 20, P: 101.325, N: 400, cert: 40000, days: 30, tol: 3, ko: 1, rep: '' },
    mc: { kind: 'shield', nuc: 'ir192', thick: 3, air: 1.5, depth: 1.0, n: 400000 },
    sf: { path: 15, speed: 30, away: 100, sk: 40000, wk: 20, occ: 1, limit: 20, d: 300, mat: 'concrete', t: 120, step: 0, log: [] } };
  function loadState() {
    const s = BL.store.get(SKEY, {}), o = JSON.parse(JSON.stringify(DEF));
    for (const k of Object.keys(s)) { if (s[k] && typeof s[k] === 'object' && !Array.isArray(s[k]) && o[k] && typeof o[k] === 'object') Object.assign(o[k], s[k]); else if (typeof s[k] === typeof o[k]) o[k] = s[k]; }
    return o;
  }
  const dataMC = id => { const d = BL.brachyData && BL.brachyData.gMC; return d && d[id] ? d[id] : null; };
  const unitT = s => (s.T > 400 ? fix(s.T / 365.25, 2) + ' y' : fix(s.T, 2) + ' d');

  // The dose model of one nuclide: the published fit for the HDR iridium source if asked, otherwise this program's own result.
  const srcCache = {};
  function model(id, o) {
    o = o || {};
    const key = [id, o.gsrc || '', o.useF === false ? 0 : 1, o.L || 0, dataMC(id) ? 1 : 0].join('|');
    if (srcCache[key]) return srcCache[key];
    const s = SRC[id], L = o.L > 0 ? o.L : s.L, mc = dataMC(id), pub = (o.gsrc || 'pub') === 'pub', usePub = id === 'ir192' && pub, cons = id === 'i125' && pub, cons103 = id === 'pd103' && pub;
    let g, note, gForm = 'L', gP = null, phi = null;
    if (cons) { g = r => interpLog(G125, r); gP = r => interpLog(G125P, r); phi = F125R.map((r, i) => [r, PHI125[i]]); note = 'consensus data for the model in TG-43U1 (Table II, line source L = 3.0 mm; the point-source column for the point form)'; }
    else if (cons103) { g = r => interpLog(G103L, r); gP = r => interpLog(G103P, r); phi = PHI103; note = 'consensus data for one seed model (Theragenics 200) in TG-43U1 (Table III, line source L = 4.23 mm; the point-source column for the point form; phi_an from Table X)'; }
    else
    if (usePub) { g = r => (r <= 20 ? gFit2(Math.max(r, 0.2)) : gFit2(20) * Math.exp(-0.15 * (r - 20))); note = 'published fit for the microSelectron-v2 type (CLRP database page, 2008), valid 0.2 to 20 cm; the point form is derived from it by the geometry ratio'; }
    else if (mc) { const t = mc.r.map((r, i) => [r, Math.max(mc.g[i], 1e-4)]); g = r => interpLog(t, r); gForm = 'P'; note = 'computed by this program (' + fmt.count(mc.n) + ' histories, line-source run inverted to a point source, so a point-source function g_P; the line form is derived from it by the geometry ratio); not a published table'; }
    else { const mu = BL.B.MATS[BL.ID.water].muRho(Math.max(s.eMean, 0.012)); g = r => Math.exp(-mu * (r - 1)); gForm = 'P'; note = 'primary photons only (the computed table is not loaded)'; }
    const kind = (id === 'i125' || id === 'pd103') ? 'seed' : 'hdr';
    const F = o.useF === false ? null : (cons ? f125 : fModel(kind));
    const src = makeSource({ id: id, name: s.name, L: L, lambda: s.lambda, g: g, gForm: gForm, gP: gP, phi: phi, F: F, gNote: note, fNote: F ? (cons ? 'F from TG-43U1 Table V' : 'F is an illustrative shape, not a published table' + (cons103 ? '; the point form uses phi_an from TG-43U1 Table X' : '')) : 'F = 1' });
    srcCache[key] = src; return src;
  }

  const U = () => BL.ui;
  function num(id, label, value, unit, step, onChange, o) {
    o = o || {};
    const st = step === 'any' || !(step > 0) ? Math.max(0.1, Math.pow(10, Math.floor(Math.log10(Math.abs(value) || 1)) - 1)) : step;
    return U().number({ id: id, label: label, value: value, unit: unit || null, step: st, min: o.min, max: o.max, onChange: onChange });
  }
  const segU = (id, items, cur, onPick) => U().seg({ id: id, items: items, value: cur, onChange: onPick });
  const fieldU = (label, control) => U().field(label, control, { id: control.id || undefined });
  const cardL = (title, ...kids) => U().panel(title, kids, { span: 'all' });
  const para = (t, c) => h('p', { class: c || 'prose', text: t });
  const limits = t => U().callout('note', t, { title: 'Limits' });
  function table(head, rows, cls) {
    return h('div', { class: 'scroll-x' }, h('table', { class: 'tbl' }, h('thead', null, h('tr', null, head.map((c, i) => h('th', { class: cls && cls[i] === 'n' ? 'n' : null, text: c })))),
      h('tbody', null, rows.map(r => h('tr', null, r.map((c, i) => (c instanceof Node ? h('td', null, c) : h('td', { class: cls && cls[i] === 'n' ? 'n' : null, text: String(c) }))))))));
  }
  let STATE = null; const save = () => BL.store.set(SKEY, STATE);
  const nucSeg = (id, st, pick, list) => segU(id, (list || SRC_ORDER).map(k => [k, SRC[k].short]), st.nuc, v => { st.nuc = v; save(); pick(); });
  function chartBox(spec, o) { const el = h('div'), c = new BL.Chart(el, o || { aspect: 0.5, maxH: 300, minH: 190 }); c.set(spec); return { el: el, chart: c }; }
  const R = (a, b, c, id) => U().tile({ id: id || undefined, label: a, value: b, unit: c || '' });

  // =====================================================================================================
  // 4. Tab: sources, decay and exchange
  // =====================================================================================================
  function sourcesTab(box, wb) {
    const st = STATE.src, hv = {};
    for (const id of SRC_ORDER) { try { hv[id] = hvlLead(LINES[id]); } catch (e) { hv[id] = NaN; } }
    const rows = SRC_ORDER.map(id => { const s = SRC[id]; return [s.name + ' (' + s.role + ')', unitT(s), s.eRead, fix(s.gamma, 4), s.typicalSk, hv[id] >= 0.1 ? fix(hv[id] * 10, 1) + ' mm' : fix(hv[id] * 10, 3) + ' mm', fix(s.lambda, 3)]; });
    box.appendChild(cardL('The five sources',
      table(['Source', 'Half-life (read)', 'Mean photon energy (read)', 'Air-kerma rate constant, µGy m² MBq⁻¹ h⁻¹ (I-125, Pd-103 read; others typical)', 'Typical strength S_K', 'Lead half-value layer (computed)', 'Dose-rate constant Λ, cGy h⁻¹ U⁻¹ (read)'], rows, ['', 'n', '', 'n', '', 'n', 'n']),
      h('p', { class: 'small muted', html: '<b>read</b>: taken from a document read in this project: mean photon energies of the spectrum leaving an encapsulated source, and consensus dose-rate constants, from Safigholi et al. (2020, low-energy sources, arXiv:2005.02842; 2023, high-energy sources, arXiv:2212.03948). A Λ value belongs to one source model (the iridium-192 value to a microSelectron-v2 type, the iodine-125 and palladium-103 values to one seed each). Half-lives of Ir-192 (73.827 d), Co-60 (5.2711 a) and Cs-137 (30.018 a) are from the LNHB/CEA recommended-data tables; those of I-125 (59.40 d) and Pd-103 (16.991 d), and the air-kerma rate constants of the two seeds (0.0355 and 0.0361 µGy m² MBq⁻¹ h⁻¹, 5 keV cutoff, Table XIII), are from TG-43U1. Table XIII prints the unit of the two constants as per Bq; per MBq is the unit that fits, by arithmetic: Appendix E of the same report gives S<sub>K</sub> per unit apparent activity as 1.270 (iodine-125) and 1.293 (palladium-103) µGy m² h⁻¹ per mCi, which is 0.0343 and 0.0349 per MBq, within 4% of the two constants, whereas per Bq would be a million times larger; the typical iridium-192 pair on this page, 4 × 10⁴ U from 370 GBq, is likewise 0.108 per MBq. <b>typical</b>: the air-kerma rate constants of Ir-192, Co-60 and Cs-137 and all typical strengths are textbook-level values that were not read in a document; check them before real use. <b>computed</b>: narrow-beam half-value layer in lead from the NIST attenuation data inside this program, weighting the photon lines of the nuclide (approximate line lists); broad-beam values are larger.' }),
      h('p', { class: 'small muted', text: 'S_K is the air-kerma strength, in U = µGy m² h⁻¹ = cGy cm² h⁻¹. For low-energy seeds the ratio of S_K to apparent activity depends on the seed model, so the constant above is only a rough guide.' })));
    wb.tiles.style.display = ''; const out = wb.tiles, ctl = h('div', { class: 'stack' }), chartHold = h('div'), actOut = h('p', { class: 'small', id: 'br-actout' });
    let chart = null;
    function draw() {
      const s = SRC[st.nuc], f = decayFactor(st.days, s.T), Snow = st.s0 * f, tnew = timeScale(st.t0, st.s0, Snow);
      BL.clear(out);
      out.appendChild(R('Half-life', unitT(s))); out.appendChild(R('Strength today', sig(Snow, 4), 'U', 'br-snow')); out.appendChild(R('Fraction left', fix(100 * f, 2), '%', 'br-frac'));
      out.appendChild(R('Time for the same dose', fix(tnew, 1), 's', 'br-tnew')); out.appendChild(R('Change in time', fix(100 * (tnew / st.t0 - 1), 1), '%'));
      out.appendChild(R('Equivalent activity', fix(skToActivity(Snow, s.gamma) / 1000, 2), 'GBq (typical Γ)'));
      actOut.textContent = fix(st.act, 1) + ' GBq of ' + s.short + ' is about ' + sig(activityToSK(st.act * 1000, s.gamma), 4) + ' U (' + fix(st.act / 37, 2) + ' Ci), using the typical constant ' + fix(s.gamma, 4) + ' µGy m² MBq⁻¹ h⁻¹.';
      const span = Math.min(4 * s.T, 3 * 365.25), pts = []; for (let i = 0; i <= 60; i++) { const t = span * i / 60; pts.push([t, 100 * decayFactor(t, s.T)]); }
      if (chart) chart.destroy(); BL.clear(chartHold);
      const cb = chartBox({ x: { label: 'days since calibration', name: 'time', unit: 'd', min: 0 }, y: { label: 'source strength, % of calibration', unit: '%', min: 0, max: 100 }, series: [{ name: s.short + ' decay', color: '--s1', pts: pts }], marks: [{ x: Math.min(st.days, span), label: 'today' }], label: 'Radioactive decay of the source strength' });
      chart = cb.chart; chartHold.appendChild(cb.el);
    }
    function ctls() {
      BL.clear(ctl);
      ctl.appendChild(fieldU('Nuclide', nucSeg('br-nuc', st, () => { st.s0 = SRC[st.nuc].sk; ctls(); draw(); })));
      ctl.appendChild(num('br-s0', 'Strength at calibration', st.s0, 'U', 'any', v => { st.s0 = v; save(); draw(); }, { min: 0 }));
      ctl.appendChild(num('br-days', 'Days since calibration', st.days, 'd', 1, v => { st.days = v; save(); draw(); }, { min: 0 }));
      ctl.appendChild(num('br-t0', 'Planned time at calibration', st.t0, 's', 1, v => { st.t0 = v; save(); draw(); }, { min: 0.001 }));
      ctl.appendChild(num('br-act', 'Activity', st.act, 'GBq', 1, v => { st.act = v; save(); draw(); }, { min: 0 }));
    }
    box.appendChild(cardL('Decay and source exchange',
      para('Strength falls as 2 raised to minus (time ÷ half-life). A plan made for one strength is rescaled to another by the ratio of the strengths: the dose is rate times time, so the new time is the planned time × planned strength ÷ strength today.'), actOut, chartHold,
      h('p', { class: 'small muted', text: 'Worked example: an iridium-192 source of 40 000 U that is 74 days old has lost about half its strength, so every dwell time must roughly double (300 s becomes about 600 s). This is why an afterloader needs a new source about every three months.' })));
    const tnewNow = () => timeScale(st.t0, st.s0, st.s0 * decayFactor(st.days, SRC[st.nuc].T));
    const pcSrc = W3.predict({ id: 'br-pred-time', prompt: 'With the source as it is today (see Days since calibration), how long must the dwell now run to give the planned dose?', unit: 's', relative: true, tolerance: 0.1, format: v => fix(v, 1) },
      tnewNow, (v, a) => { const m = W3.miss(v, a); W3.step('brachy-source-exchange', 1); W3.done('brachy-source-exchange', { stars: 1 + (m <= 0.1 ? 1 : 0) + (m <= 0.03 ? 1 : 0), value: a, unit: 's' }); });
    if (pcSrc) box.appendChild(pcSrc);
    wb.rail.appendChild(U().group('Source and time', [ctl]));
    box.appendChild(limits('Half-lives are from the LNHB and TG-43U1 tables; the air-kerma rate constants of the iridium, cobalt and caesium sources are typical values. The calculator is exact for the numbers you enter and is only as good as they are. Real source certificates give S_K with a reference date and time: always use the certificate.'));
    ctls(); draw();
    return () => { if (chart) chart.destroy(); };
  }

  // =====================================================================================================
  // 5. Tab: the TG-43 formalism
  // =====================================================================================================
  // The TG-43 geometry on the stage: the active length, the point P, the angle and the distances, drawn to scale.
  function geomDraw(c, S, g) {
    const ctx = S.ctx, L = g.L, r = g.r, t = g.th * D2R, ex = g.ex, ink = BL.css('--screen-ink'), dim = BL.css('--screen-dim'), acc = BL.css('--lamp') || '#e9b44c';
    const P = (y, z) => S.toScreen(y, z), o = P(0, 0), pp = P(r * Math.sin(t), r * Math.cos(t)), top = P(0, L / 2), bot = P(0, -L / 2);
    ctx.save(); ctx.strokeStyle = dim; ctx.lineWidth = 1; ctx.setLineDash([4, 4]); ctx.beginPath();
    const a = P(0, -ex), b = P(0, ex), c0 = P(-ex * 0.25, 0), c1 = P(ex * 1.3, 0);
    ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.moveTo(c0[0], c0[1]); ctx.lineTo(c1[0], c1[1]); ctx.stroke(); ctx.setLineDash([]);
    ctx.strokeStyle = dim; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(top[0], top[1]); ctx.lineTo(pp[0], pp[1]); ctx.moveTo(bot[0], bot[1]); ctx.lineTo(pp[0], pp[1]); ctx.stroke();
    ctx.strokeStyle = BL.css('--ss1') || '#6fb1ff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(o[0], o[1]); ctx.lineTo(pp[0], pp[1]); ctx.stroke();
    ctx.strokeStyle = acc; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(top[0], top[1]); ctx.lineTo(bot[0], bot[1]); ctx.stroke(); ctx.lineCap = 'butt';
    ctx.fillStyle = BL.css('--ss1') || '#6fb1ff'; ctx.beginPath(); ctx.arc(pp[0], pp[1], 5, 0, 6.2832); ctx.fill();
    ctx.strokeStyle = BL.css('--ss1') || '#6fb1ff'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(o[0], o[1], 30, -Math.PI / 2, -Math.PI / 2 + t, false); ctx.stroke();
    ctx.restore();
    S.text('P', pp[0] + 9, pp[1] - 7, { size: 13, weight: 600 });
    S.text('r', (o[0] + pp[0]) / 2 + 8, (o[1] + pp[1]) / 2 + 14, { color: BL.css('--ss1') });
    S.text('θ', o[0] + 12, o[1] - 36, { color: BL.css('--ss1'), size: 13 });
    S.text('long axis (z)', top[0] + 8, S.toScreen(0, ex)[1] + 12, { color: dim, halo: false });
    S.text('transverse axis', S.toScreen(ex * 1.3, 0)[0] - 4, o[1] + 16, { color: dim, align: 'right', halo: false });
    S.dim(top[0] - 0, top[1], bot[0], bot[1], 'L = ' + fix(L, 2) + ' cm', { offset: -26 });
    S.text('β = ' + fix(beta(r, g.th, L) / D2R, 2) + '°, the angle L subtends at P', 12, 20, { color: ink });
    S.text('r = ' + fix(r, 2) + ' cm, θ = ' + fix(g.th, 1) + '°', 12, 38, { color: ink, mono: true });
    S.scaleBar({ x: 12, y: S.h - 16 });
  }
  function tg43Tab(box, wb) {
    const st = STATE.t43, ctl = h('div', { class: 'stack' }); wb.tiles.style.display = ''; const outs = wb.tiles; wb.stageEl.style.display = '';
    const cv = h('canvas', { id: 'br-geom', role: 'img', 'aria-label': 'Geometry of the TG-43 line source: active length, point P, distance r and angle θ' }); wb.stage.appendChild(cv);
    const gs = { L: 0.36, r: 1, th: 90, ex: 2 };
    const geo = U().stage(cv, { world: { x0: -1, x1: 4, y0: -2, y1: 2 }, yUp: true, aspect: 0.62, minH: 250, maxH: 420, draw: (c, S) => geomDraw(c, S, gs) });
    wb.toolbar.appendChild(h('span', { class: 'ui-stage-title', text: 'TG-43 geometry: length to scale; width schematic' })); for (const b of geo.tools('br-geom')) wb.toolbar.appendChild(b);
    const holds = [h('div'), h('div'), h('div'), h('div')], charts = [];
    const nameG = () => (st.nuc === 'ir192' && st.gsrc === 'pub' ? 'published fit (mHDR-v2 type)' : st.nuc === 'i125' && st.gsrc === 'pub' ? 'consensus data (TG-43U1)' : 'computed by this program');
    function draw() {
      const s = SRC[st.nuc], L = st.L > 0 ? st.L : s.L, m = model(st.nuc, { gsrc: st.gsrc, useF: st.useF, L: L });
      const r = st.r, th = st.th, SK = s.sk, gl = GL(r, th, L), glr = gl / GL(1, 90, L), gg = m.g(r), F = m.F(r, th), rate = m.rate(SK, r, th);
      BL.clear(outs);
      outs.appendChild(R('G_L(r, θ)', sig(gl, 5), 'cm⁻²', 'br-gl')); outs.appendChild(R('G_L ÷ G_L(r₀, θ₀)', sig(glr, 5), '', 'br-glr')); outs.appendChild(R('1/r², point source', sig(GP(r), 5), 'cm⁻²', 'br-gp'));
      outs.appendChild(R('g_L(r)', sig(gg, 4), '', 'br-g')); outs.appendChild(R('F(r, θ)', sig(F, 4), '', 'br-f')); outs.appendChild(R('Dose rate, S_K = ' + sig(SK, 3) + ' U', sig(rate, 5), 'cGy/h', 'br-rate'));
      outs.appendChild(R('Reference-point rate S_K Λ', sig(SK * s.lambda, 5), 'cGy/h', 'br-ref'));
      gs.L = L; gs.r = r; gs.th = th; gs.ex = Math.max(r, L) * 1.35; geo.setWorld({ x0: -gs.ex * 0.3, x1: gs.ex * 1.45, y0: -gs.ex, y1: gs.ex });
      for (const c of charts) c.destroy(); charts.length = 0; for (const x of holds) BL.clear(x);
      const rs = []; for (let i = 0; i <= 60; i++) rs.push(0.2 + 12 * Math.pow(i / 60, 1.6));
      const add = (k, spec) => { const cb = chartBox(spec); charts.push(cb.chart); holds[k].appendChild(cb.el); };
      add(0, { x: { label: 'distance r, cm', name: 'r', unit: 'cm', min: 0 }, y: { label: 'G_L × r² (1 for a point source)', min: 0 }, label: 'Line-source geometry function times r squared', legendAlways: true,
        series: [0, 45, 90].map((a, i) => ({ name: 'θ = ' + a + '°', color: ['--s1', '--s2', '--s3'][i], dash: i === 1 ? [5, 3] : null, pts: rs.filter(x => a !== 0 || x > L / 2 + 0.05).map(x => [x, GL(x, a, L) * x * x]) })) });
      const sers = [{ name: nameG(), color: '--s1', pts: rs.map(x => [x, m.g(x)]) }];
      // the engine's curve is a point-source g_P: draw it in the line form, like the published curve beside it
      if (st.gsrc === 'pub' && dataMC(st.nuc)) { const mm = model(st.nuc, { gsrc: 'mc', useF: false, L: L }); sers.push({ name: 'computed by this program', color: '--s2', dash: [5, 3], pts: dataMC(st.nuc).r.map(x => [x, mm.g(x)]) }); }
      add(1, { x: { label: 'distance r, cm', name: 'r', unit: 'cm', min: 0 }, y: { label: 'radial dose function g_L(r)', min: 0 }, series: sers, legendAlways: sers.length > 1, label: 'Radial dose function' });
      const ths = []; for (let a = 0; a <= 180; a += 3) ths.push(a);
      add(2, { x: { label: 'angle θ from the long axis, degrees', name: 'θ', unit: '°', min: 0, max: 180 }, y: { label: 'anisotropy function F(r, θ)', min: 0, max: 1.1 }, label: st.nuc === 'i125' ? 'Anisotropy function (TG-43U1 consensus data)' : 'Anisotropy function (illustrative)', legendAlways: true,
        series: (st.nuc === 'i125' ? [1, 2, 5] : [1, 2, 5]).map((x, i) => ({ name: 'r = ' + x + ' cm', color: ['--s1', '--s2', '--s3'][i], dash: i === 1 ? [5, 3] : null, pts: ths.map(a => [a, m.F(x, a)]) })) });
      add(3, { x: { label: 'distance r, cm', name: 'r', unit: 'cm', min: 0 }, y: { label: 'dose rate, cGy/h (log scale)', log: true, decades: 4 }, label: 'Dose rate against distance', legendAlways: true,
        series: [[90, 'transverse axis, θ = 90°', '--s1', null], [0, 'long axis, θ = 0°', '--s2', [5, 3]]].map(a => ({ name: a[1], color: a[2], dash: a[3], pts: rs.filter(x => x > L / 2 + 0.05 && x >= 0.3).map(x => [x, Math.max(m.rate(SK, x, a[0]), 1e-3)]) })) });
    }
    function ctls() {
      BL.clear(ctl);
      ctl.appendChild(fieldU('Source', nucSeg('br-t43-nuc', st, () => { st.L = 0; ctls(); draw(); }, ['ir192', 'i125'])));
      ctl.appendChild(num('br-L', 'Active length L (0 = source default)', st.L, 'cm', 0.05, v => { st.L = v; save(); draw(); }, { min: 0, max: 10 }));
      ctl.appendChild(num('br-r', 'Distance r', st.r, 'cm', 0.1, v => { st.r = v; save(); draw(); }, { min: 0.1, max: 30 }));
      ctl.appendChild(num('br-th', 'Angle θ', st.th, '°', 5, v => { st.th = v; save(); draw(); }, { min: 0, max: 180 }));
      ctl.appendChild(fieldU('Radial dose function', segU('br-gsrc', [['pub', 'Published fit'], ['mc', 'Computed here']], st.gsrc, v => { st.gsrc = v; save(); ctls(); draw(); })));
      ctl.appendChild(U().toggle({ id: 'br-usef', label: st.nuc === 'i125' ? 'Anisotropy F (TG-43U1 table)' : 'Illustrative anisotropy F', value: st.useF, onChange: v => { st.useF = v; save(); draw(); } }));
    }
    box.appendChild(cardL('The two-dimensional formalism',
      h('p', { class: 'prose', html: 'Dose rate to water at P(r, θ): <b>Ḋ = S<sub>K</sub> Λ [G<sub>L</sub>(r, θ) ÷ G<sub>L</sub>(r<sub>0</sub>, θ<sub>0</sub>)] g<sub>L</sub>(r) F(r, θ)</b>, with the reference point r<sub>0</sub> = 1 cm, θ<sub>0</sub> = 90° on the transverse axis. S<sub>K</sub> is the air-kerma strength (U), Λ the dose-rate constant (cGy h⁻¹ U⁻¹) of the source model, G<sub>L</sub> the line-source geometry function, g<sub>L</sub> the radial dose function (everything that is not geometry: attenuation and scatter in water) and F the anisotropy function (the angular dependence at fixed r, caused by the structure of the source). The geometry function is pure geometry: G<sub>L</sub> = β ÷ (L r sin θ) off the long axis, with β the angle that the active length L subtends at P, and 1 ÷ (r² − L²/4) on the long axis. Far from the source it tends to the point-source function 1/r².' }),
      h('div', { class: 'split even' }, holds[0], holds[1]), h('div', { class: 'split even' }, holds[2], holds[3])));
    wb.rail.appendChild(U().group('Source and point', [ctl]));
    box.appendChild(cardL('Where each factor comes from here',
      h('ul', { class: 'prose small' },
        h('li', { html: '<b>Iridium-192, the generic HDR source.</b> Active core 0.36 cm (the published core of one source type); Λ = 1.109 cGy h⁻¹ U⁻¹ (read); g<sub>L</sub> is the published fit by Taylor and Rogers (CLRP database page, 2008), valid from 0.2 to 20 cm. This program\'s own Monte Carlo curve is drawn beside it; they agree within about 2% to 8 cm and within about 6% at 10 to 15 cm (finite bench and statistics).' }),
        h('li', { html: '<b>Iodine-125 seed.</b> Consensus data for the model in TG-43U1 (Rivard et al. 2004): Λ = 0.965 cGy h⁻¹ U⁻¹ (Table I), active length 3.0 mm, g<sub>L</sub>(r) from Table II (0.1 to 10 cm) and F(r, θ) from Table V (r = 0.5 to 5 cm, outside which the nearest radius is used). The own Monte Carlo curve of this program is drawn beside the consensus table. It agrees to 2% at 2 cm and 4% at 3 cm but falls below the consensus data further out (about 10% low at 4 to 5 cm, 14% at 6 cm, 22% at 8 cm and 26% at 10 cm, comparing point-source forms), because the curves were computed with the engine before 14 December 2026 (coherent scattering booked as absorption) and the engine has no electron binding, which removes scatter build-up from 28 keV photons. The iodine-125 and palladium-103 curves are the tables computed before 14 December 2026: with the current engine these sources read above the consensus (iodine-125 1.111 times at 3 cm and 1.290 times at 10 cm), so the earlier tables are kept until the cause is found (D-19). Use the consensus table for the dose; the computed curve shows what the engine can and cannot do.' }),
        h('li', { html: '<b>Palladium-103 seed</b> (dose calculator and permanent implants). Consensus data for one seed model (Theragenics 200) in TG-43U1: Λ = 0.686 cGy h⁻¹ U⁻¹ (Table I), active length 4.23 mm, g<sub>L</sub> and g<sub>P</sub> from Table III (0.1 to 10 cm) and the 1D anisotropy factor φ<sub>an</sub> from Table X. This program\'s own Monte Carlo curve for palladium-103 is not used for dose: against the consensus g<sub>P</sub> it is 14% high at 0.5 cm, 5% low at 2 cm, 11% low at 3 cm and 24% low at 5 cm, for the same reasons as for iodine-125.' }),
        h('li', { html: '<b>Anisotropy.</b> For the iodine-125 seed F is the consensus table (bilinear interpolation, symmetric about 90°). For the iridium-192 source (and palladium-103) F is an illustrative shape: 1 on the transverse axis, with a dip towards the long axis; it is not a published table. For palladium-103 the point-source form uses the published φ<sub>an</sub>. The engine cannot compute F, because its 2D slice cannot hold a source axis in the plane.' }))));
    box.appendChild(limits('The radial dose functions are for a source in unbounded water. TG-43 does not model the applicator, shields, air or the edge of the patient: see the Beyond TG-43 tab.'));
    ctls(); draw();
    return () => { for (const c of charts) c.destroy(); geo.destroy(); };
  }

  // =====================================================================================================
  // 6. Tab: dose calculator
  // =====================================================================================================
  function doseTab(box, wb) {
    wb.tiles.style.display = ''; const st = STATE.dose, ctl = h('div', { class: 'stack' }), outs = wb.tiles, t1 = h('div'), t2 = h('div'), t3 = h('div'), chartHold = h('div'); let chart = null;
    function draw() {
      const s = SRC[st.nuc], L = st.L > 0 ? st.L : s.L, m = model(st.nuc, { gsrc: 'pub', useF: st.useF, L: L }), SK = st.dsk;
      const z = st.al, y = Math.max(st.aw, 0.05), r = Math.hypot(z, y), th = Math.atan2(y, z) / D2R, rate = m.rate(SK, r, th), rp = m.ratePoint(SK, r), D = rate * st.dtime / 3600;
      BL.clear(outs);
      outs.appendChild(R('r, θ', fix(r, 2) + ' cm, ' + fix(th, 1) + '°')); outs.appendChild(R('Dose rate', sig(rate, 4), 'cGy/h', 'br-d-rate')); outs.appendChild(R('Dose in the time', sig(D, 4), 'cGy', 'br-d-dose'));
      outs.appendChild(R('Point-source approximation', sig(rp, 4), 'cGy/h', 'br-d-pt')); outs.appendChild(R('Error of the approximation', fix(100 * (rp / rate - 1), 2), '%', 'br-d-err'));
      const aw = [0.5, 1, 2, 3, 5, 10], al = [0, 1, 2, 3, 5];
      BL.clear(t1); t1.appendChild(table(['along \\ away, cm'].concat(aw.map(a => a + '')), al.map(a => [a + ''].concat(aw.map(w => sig(m.rate(SK, Math.hypot(a, w), Math.atan2(w, a) / D2R), 3)))), ['', 'n', 'n', 'n', 'n', 'n', 'n']));
      const rr = [0.25, 0.5, 1, 2, 5, 10], tt = [0, 15, 30, 60, 90];
      BL.clear(t2); t2.appendChild(table(['r, cm \\ θ'].concat(tt.map(a => a + '°')), rr.map(x => [x + ''].concat(tt.map(a => { if (x <= L / 2 + 0.02 && a < 5) return '–'; const q = m.rate(SK, x, a); return fix(100 * (m.ratePoint(SK, x) / q - 1), 1) + '%'; }))), ['', 'n', 'n', 'n', 'n', 'n']));
      BL.clear(t3); const base = m.rate(SK, 1, 90);
      t3.appendChild(table(['Distance, transverse axis', 'Dose rate, cGy/h', 'Relative to 1 cm', '1/r² alone', 'Rate ÷ (1/r² alone)'], [0.5, 1, 2, 3, 5, 10].map(x => { const q = m.rate(SK, x, 90); return [x + ' cm', sig(q, 4), fix(q / base, 4), fix(1 / (x * x), 4), fix(q / base * x * x, 3)]; }), ['', 'n', 'n', 'n', 'n']));
      if (chart) chart.destroy(); BL.clear(chartHold);
      const rs = []; for (let i = 0; i <= 50; i++) rs.push(0.3 + 11.7 * Math.pow(i / 50, 1.5));
      const cb = chartBox({ x: { label: 'distance on the transverse axis, cm', name: 'r', unit: 'cm', min: 0 }, y: { label: 'dose rate, cGy/h (log scale)', log: true, decades: 4 }, label: 'Dose rate against distance',
        series: [{ name: 'TG-43 line source', color: '--s1', pts: rs.map(x => [x, m.rate(SK, x, 90)]) }, { name: 'inverse square only', color: '--s2', dash: [5, 3], pts: rs.map(x => [x, base / (x * x)]) }], legendAlways: true });
      chart = cb.chart; chartHold.appendChild(cb.el);
    }
    function ctls() {
      BL.clear(ctl);
      ctl.appendChild(fieldU('Source', nucSeg('br-d-nuc', st, () => { st.dsk = SRC[st.nuc].sk; st.L = 0; ctls(); draw(); })));
      ctl.appendChild(num('br-d-sk', 'Air-kerma strength', st.dsk, 'U', 'any', v => { st.dsk = v; save(); draw(); }, { min: 0 }));
      ctl.appendChild(num('br-d-al', 'Along the source axis', st.al, 'cm', 0.5, v => { st.al = v; save(); draw(); }));
      ctl.appendChild(num('br-d-aw', 'Away from the axis', st.aw, 'cm', 0.5, v => { st.aw = v; save(); draw(); }, { min: 0.05 }));
      ctl.appendChild(num('br-d-t', 'Time', st.dtime, 's', 10, v => { st.dtime = v; save(); draw(); }, { min: 0 }));
      ctl.appendChild(num('br-d-L', 'Active length (0 = default)', st.L, 'cm', 0.1, v => { st.L = v; save(); draw(); }, { min: 0, max: 10 }));
    }
    box.appendChild(cardL('Dose at any point from one source',
      para('Position is given along and away from the source axis, with the source centre at the origin. The dose rate uses the TG-43 equation of the previous tab, with the published radial dose function for iridium-192, the TG-43U1 consensus data of one seed model each for iodine-125 and palladium-103, and this program\'s computed functions for cobalt-60 and caesium-137. The point-source form (TG-43U1 Eq. 10) uses 1/r² with the point-source radial dose function g_P and the solid-angle-averaged anisotropy φan: the published g_P and φan for the two seeds; for the other sources g_P follows from g_L by the ratio of the two geometry functions, because both describe the same dose on the transverse axis. Pairing 1/r² with the line-source g_L instead mixes the two forms, which TG-43U1 recommends against.'),
      h('div', { class: 'split even' }, h('div', { class: 'stack' }, h('div', { class: 'legend', text: 'Dose rate, cGy/h, along and away' }), t1), h('div', { class: 'stack' }, h('div', { class: 'legend', text: 'Point-source approximation: error against the line source' }), t2)),
      h('div', { class: 'split even' }, h('div', { class: 'stack' }, h('div', { class: 'legend', text: 'Inverse-square dominance on the transverse axis' }), t3), chartHold)));
    box.appendChild(h('div', { class: 'callout' }, h('p', { class: 'small', html: '<b>What to see.</b> From 1 cm to 10 cm the dose rate falls by a factor of about a hundred because of 1/r² alone; the radial dose function changes it by only about 10% to 20% for iridium-192 (attenuation and build-up nearly cancel at these energies) but by a factor of several for iodine-125 and palladium-103. The point-source form gives the solid-angle-averaged dose: on the transverse axis it differs from the line source by the factor φan alone (here up to about 2% for iridium-192 with the illustrative F, 3% to 6% for the iodine-125 seed and 8% to 15% for the palladium-103 seed beyond 0.5 cm), towards the long axis it misses the dip of the anisotropy function and over-estimates by tens of percent, and within about one active length the angular change of the geometry function alone is tens of percent. That is why the line-source form is used for dose points close to a source, for instance at the surface of a cylinder, and why the point-source form with φan is kept for many seeds of random orientation, as in a permanent implant. Pairing 1/r² with the line-source g_L instead of g_P adds an error of its own: 2% to 4% at 0.5 cm and 10% to 19% at 0.25 cm for these sources.' })));
    box.appendChild(limits('F is the TG-43U1 consensus table for the iodine-125 seed and an illustrative shape for the other sources, so their angular dependence is indicative only. For palladium-103 the point form uses the published φan of TG-43U1 Table X while the line form uses the illustrative F, so the off-axis columns for that seed compare a published average with an illustrative shape. The point-source table compares two ways of writing the same TG-43 model; it does not show the error of TG-43 itself.'));
    wb.rail.appendChild(U().group('Source and point', [ctl]));
    ctls(); draw();
    return () => { if (chart) chart.destroy(); };
  }

  // =====================================================================================================
  // 7. Planning bench: applicator templates, superposition, optimisation, metrics (pure) and the page
  // =====================================================================================================
  const dw = (x, y, z, ax, ay, az, ch) => ({ x: x, y: y, z: z, ax: ax, ay: ay, az: az, ch: ch, t: 0 });
  const segDist = (px, py, ax, ay, bx, by) => { const vx = bx - ax, vy = by - ay, l2 = vx * vx + vy * vy, u = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / l2)) : 0; return Math.hypot(px - ax - u * vx, py - ay - u * vy); };
  const rng = (a, b, s) => { const o = []; for (let v = a; v <= b + 1e-9; v += s) o.push(+v.toFixed(6)); return o; };
  const KINDS = [['single', 'Single catheter'], ['cylinder', 'Vaginal cylinder'], ['tandem', 'Tandem and ovoids or ring'], ['implant', 'Two-plane implant'], ['mould', 'Surface mould']];
  // Each template: dwells, channel names, prescription points (Rx is the mean dose there), check points, dose points for the fit,
  // a target region on the plane, a view box and applicator outline segments [x1, y1, x2, y2] / circles [x, y, r].
  function template(p) {
    const T = { kind: p.kind, dwells: [], chan: [], rx: [], checks: [], fit: [], outline: [], circles: [], rxName: '', target: () => false, view: [-6, 6, -5, 5], notes: '' };
    const P = (x, y, name) => ({ x: x, y: y, z: 0, name: name || '' });
    const fitP = (x, y, f, w) => ({ x: x, y: y, z: 0, dose: f, w: w === undefined ? 1 : w });
    if (p.kind === 'single') {
      T.chan = ['catheter']; for (const y of rng(-2.5, 2.5, 0.5)) T.dwells.push(dw(0, y, 0, 0, 1, 0, 0));
      T.rx = [P(1, 0, 'Rx left, 1 cm'), P(-1, 0, 'Rx right, 1 cm')]; T.rxName = 'the dose at 1 cm from the catheter, mid-length';
      T.checks = [P(0, 3.5, 'beyond the end, 1 cm'), P(2, 0, '2 cm'), P(1, 2.5, '1 cm, last dwell')];
      for (const y of rng(-2.5, 2.5, 0.5)) { T.fit.push(fitP(1, y, 1)); T.fit.push(fitP(-1, y, 1)); } T.fit.push(fitP(0, 3.5, 1)); T.fit.push(fitP(0, -3.5, 1));
      T.target = (x, y) => segDist(x, y, 0, -2.5, 0, 2.5) <= 1.0 && segDist(x, y, 0, -2.5, 0, 2.5) > 0.0; T.view = [-5, 5, -5.5, 5.5]; T.outline = [[0, -4.5, 0, 4.5]];
      T.notes = 'One catheter, dwells every 5 mm over 5 cm. The target is the capsule within 1 cm of the active length.';
    } else if (p.kind === 'cylinder') {
      const rc = p.rc, len = p.len, yc = len / 2 + 0.3, tip = yc + rc; T.chan = ['central catheter'];
      for (const y of rng(-len / 2, len / 2, 0.5)) T.dwells.push(dw(0, y, 0, 0, 1, 0, 0));
      T.rx = [P(rc + 0.5, 0, 'Rx left, 5 mm from the surface'), P(-(rc + 0.5), 0, 'Rx right, 5 mm from the surface')]; T.rxName = 'the dose 5 mm from the cylinder surface at mid-length';
      T.checks = [P(0, tip + 0.5, 'apex, 5 mm from the dome'), P(rc + 0.5, len / 2 - 0.25, 'lateral, near the top'), P(rc + 0.5, -len / 2 + 0.25, 'lateral, near the bottom'), P(rc, 0, 'cylinder surface, mid-length')];
      for (const y of rng(-len / 2, yc, 1)) { T.fit.push(fitP(rc + 0.5, y, 1)); T.fit.push(fitP(-(rc + 0.5), y, 1)); }
      for (const a of [0, 30, 60]) for (const s of (a === 0 ? [1] : [1, -1])) T.fit.push(fitP(s * (rc + 0.5) * Math.sin(a * D2R), yc + (rc + 0.5) * Math.cos(a * D2R), 1, a === 0 ? 2 : 1));
      T.target = (x, y) => { if (y < -len / 2) return false; const d = segDist(x, y, 0, -len / 2, 0, yc); return d >= rc && d <= rc + 0.5; };
      T.view = [-6, 6, -len / 2 - 2.5, tip + 3.5]; T.outline = [[-rc, -len / 2 - 2, -rc, yc], [rc, -len / 2 - 2, rc, yc]]; T.arcs = [[0, yc, rc]];
      T.notes = 'A cylinder of ' + fix(2 * rc, 1) + ' cm diameter with the source in its central channel; dwells every 5 mm over ' + fix(len, 1) + ' cm. The plane is the longitudinal section. The target is the band from the surface to 5 mm depth.';
    } else if (p.kind === 'tandem') {
      T.chan = ['tandem'];
      for (const y of rng(0, 6, 0.5)) T.dwells.push(dw(0, y, 0, 0, 1, 0, 0));
      if (p.tandem === 'ring') { T.chan.push('ring'); for (let k = 0; k < 12; k++) { const a = k * 30 * D2R; T.dwells.push(dw(2 * Math.cos(a), 0, 2 * Math.sin(a), -Math.sin(a), 0, Math.cos(a), 1)); } T.circles.push([0, 0, 2]); }
      else { T.chan.push('left ovoid', 'right ovoid'); for (const z of [-0.5, 0, 0.5]) T.dwells.push(dw(-2, 0, z, 0, 0, 1, 1)); for (const z of [-0.5, 0, 0.5]) T.dwells.push(dw(2, 0, z, 0, 0, 1, 2)); T.circles.push([-2, 0, 1.0], [2, 0, 1.0]); }
      T.rx = [P(-2, 2, 'point A left'), P(2, 2, 'point A right')]; T.rxName = 'point A (2 cm above the flange level, 2 cm lateral to the tandem; schematic)';
      T.checks = [P(-5, 2, 'point B left (5 cm lateral)'), P(5, 2, 'point B right (5 cm lateral)'), P(0, 7, 'above the fundus, 1 cm'), P(0, -1.5, 'below the flange, 1.5 cm')];
      T.fit = [fitP(-2, 2, 1, 3), fitP(2, 2, 1, 3), fitP(-2.5, 0.5, 1), fitP(2.5, 0.5, 1), fitP(-2.3, 4, 1), fitP(2.3, 4, 1), fitP(0, 7, 1), fitP(-5, 2, 0.3, 1), fitP(5, 2, 0.3, 1)];
      T.target = (x, y) => Math.abs(x) <= 2.5 && y >= 0 && y <= 4.0; T.view = [-7, 7, -3, 9.5]; T.outline = [[0, -2, 0, 6.2]];
      T.notes = 'A tandem (6 cm, dwells every 5 mm) with ' + (p.tandem === 'ring' ? 'a ring of 4 cm diameter lying in the horizontal plane, so the plane cuts it at two points' : 'two ovoids drawn schematically, each with three dwells out of the plane') + '. The target is a generic box (5 × 4 cm), not a patient volume. Point B is 5 cm from the midline at the height of A.';
    } else if (p.kind === 'implant') {
      const xs = [-2.25, -0.75, 0.75, 2.25], ys = [0.75, -0.75]; T.chan = [];
      ys.forEach((y, j) => xs.forEach((x, i) => { const c = T.chan.length; T.chan.push('needle ' + (j ? 'B' : 'A') + (i + 1)); for (const z of rng(-2, 2, 0.5)) T.dwells.push(dw(x, y, z, 0, 0, 1, c)); T.circles.push([x, y, 0.12]); }));
      for (const x of rng(-3, 3, 1)) { T.fit.push(fitP(x, 1.5, 1)); T.fit.push(fitP(x, -1.5, 1)); }
      for (const y of [-0.75, 0, 0.75]) { T.fit.push(fitP(3, y, 1)); T.fit.push(fitP(-3, y, 1)); }
      T.rx = T.fit.map(f => P(f.x, f.y, '')); T.rxName = 'the mean dose on the periphery of the target (a 6 × 3 cm rectangle)';
      T.checks = [P(0, 0, 'centre'), P(0, 2.5, '1 cm outside the target'), P(4, 0, '1 cm outside, lateral')];
      T.target = (x, y) => Math.abs(x) <= 3 && Math.abs(y) <= 1.5; T.view = [-6, 6, -4.5, 4.5];
      T.notes = 'Eight parallel needles in two planes 1.5 cm apart (spacing 1.5 cm), each with dwells every 5 mm over 4 cm; the plane is the central cross-section, perpendicular to the needles.';
    } else {
      T.chan = []; const xs = [-2, -1, 0, 1, 2];
      xs.forEach((x, i) => { T.chan.push('catheter ' + (i + 1)); for (const z of rng(-3, 3, 0.5)) T.dwells.push(dw(x, 1.0, z, 0, 0, 1, i)); T.circles.push([x, 1.0, 0.12]); });
      for (const x of rng(-3, 3, 0.5)) T.fit.push(fitP(x, -0.5, 1));
      T.rx = rng(-2, 2, 1).map(x => P(x, -0.5, '')); T.rxName = 'the dose 5 mm below the skin surface, mean over the five central points';
      T.checks = [P(0, 0, 'skin surface'), P(0, -1, '1 cm deep'), P(3.5, -0.5, 'beyond the last catheter')];
      T.target = (x, y) => Math.abs(x) <= 3 && y >= -0.5 && y <= 0; T.view = [-6, 6, -4, 3]; T.outline = [[-6, 0, 6, 0]];
      T.notes = 'Five parallel catheters 1 cm above the skin, 1 cm apart; the plane is a cross-section. The target is the skin to 5 mm depth. TG-43 assumes full scatter, so near the skin it overestimates the dose: see the Beyond TG-43 tab.';
    }
    return T;
  }
  // Compute a plan: times, dose on a grid on the plane z = 0, and metrics. p: plan state.
  function planCompute(p, o) {
    o = o || {};
    const src = model(p.nuc, { gsrc: 'pub', useF: p.useF }), T = template(p), SK = p.SK, Rx = p.Rx, dwells = T.dwells, n = dwells.length;
    const rxPts = T.rx.map(q => [q.x, q.y, q.z]), Mrx = doseMatrix(src, dwells, SK, rxPts);
    let w;
    if (p.mode === 'equal') w = dwells.map(() => 1);
    else if (p.mode === 'geo') w = geometricWeights(dwells);
    else if (p.mode === 'hand') w = dwells.map((d, i) => { const v = n <= 30 ? p.hand['d' + i] : p.hand['c' + d.ch]; return v === undefined || !isFinite(v) ? 1 : Math.max(0, v); });
    else w = null;
    let times;
    if (w) {
      const mean = Mrx.reduce((s, row) => s + row.reduce((a, v, i) => a + v * w[i], 0), 0) / Math.max(1, Mrx.length), k = mean > 0 ? Rx / mean : 0;
      times = w.map(v => v * k);
    } else {
      times = optimise(src, dwells, SK, T.fit.map(f => ({ x: f.x, y: f.y, z: f.z, dose: f.dose * Rx, w: f.w })));
    }
    const timed = dwells.map((d, i) => Object.assign({}, d, { t: times[i] }));
    const v = T.view, gx = 90, dx = (v[1] - v[0]) / (gx - 1), gy = Math.max(10, Math.round((v[3] - v[2]) / dx) + 1), dy = (v[3] - v[2]) / (gy - 1);
    const pts = []; for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++) pts.push([v[0] + i * dx, v[2] + j * dy, 0]);
    const grid = o.noGrid ? null : superpose(src, timed, SK, pts);
    const at = list => superpose(src, timed, SK, list.map(q => [q.x, q.y, q.z]));
    const rxD = at(T.rx), chD = at(T.checks);
    let tg = [], hot150 = 0, hot200 = 0;
    if (grid) { for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++) { const d = grid[j * gx + i]; if (d >= 1.5 * Rx) hot150++; if (d >= 2 * Rx) hot200++; if (T.target(v[0] + i * dx, v[2] + j * dy)) tg.push(d); } }
    const cell = dx * dy; tg.sort((a, b) => a - b);
    const frac = lvl => (tg.length ? tg.filter(d => d >= lvl * Rx).length / tg.length : NaN);
    const meanRx = rxD.length ? rxD.reduce((a, b) => a + b, 0) / rxD.length : 0;
    const tot = times.reduce((a, b) => a + b, 0);
    const m = { coverage: frac(1), v150: frac(1.5), v200: frac(2), d90: tg.length ? tg[Math.floor(0.1 * tg.length)] / Rx : NaN, dmean: tg.length ? tg.reduce((a, b) => a + b, 0) / tg.length / Rx : NaN,
      hot150: hot150 * cell, hot200: hot200 * cell, targetArea: tg.length * cell, hi: NaN, meanRx: meanRx, total: tot, trak: SK * tot / 3600, tg: tg };
    m.hi = m.coverage > 0 ? (m.coverage - m.v150) / m.coverage : NaN;
    return { T: T, src: src, times: times, timed: timed, grid: grid, gx: gx, gy: gy, dx: dx, dy: dy, rxD: rxD, chD: chD, m: m };
  }
  // The effect of every source being 'shift' cm too far along its catheter.
  function planShift(p, res, shift) {
    const T = res.T, shifted = res.timed.map(d => Object.assign({}, d, { x: d.x + shift * d.ax, y: d.y + shift * d.ay, z: d.z + shift * d.az }));
    const a = superpose(res.src, shifted, p.SK, T.rx.map(q => [q.x, q.y, q.z])), b = superpose(res.src, shifted, p.SK, T.fit.map(q => [q.x, q.y, q.z])), b0 = superpose(res.src, res.timed, p.SK, T.fit.map(q => [q.x, q.y, q.z]));
    let mx = 0; b.forEach((v, i) => { if (b0[i] > 0) mx = Math.max(mx, Math.abs(v / b0[i] - 1)); });
    return { rx: Array.from(a, (v, i) => v / res.rxD[i] - 1), maxFit: mx };
  }
  BL.brachy.model = model; BL.brachy.template = template; BL.brachy.planCompute = planCompute; BL.brachy.planShift = planShift;

  const LEVELS = [50, 75, 100, 150, 200];
  const CHECK_LETTERS = 'ABCDEFGH';
  // The planning picture on the stage: dose wash, labelled isodoses, the applicator, dwell markers sized by time, dose points, a colour bar.
  function planDraw(c, S, cur) {
    if (!cur || !cur.res) return;
    const res = cur.res, p = cur.p, T = res.T, v = T.view, ctx = S.ctx, ink = BL.css('--screen-ink'), dim = BL.css('--screen-dim');
    if (!res.pct) res.pct = Array.from(res.grid, d => 100 * d / p.Rx);
    const g = { nx: res.gx, ny: res.gy, x0: v[0], y0: v[2], dx: res.dx, dy: res.dy, v: res.pct };
    S.grid({ step: 1 });
    if (T.kind === 'mould') { const a = S.toScreen(v[0], 0), b = S.toScreen(v[1], v[2]); ctx.fillStyle = U().mat('tissue'); ctx.globalAlpha = 0.25; ctx.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]); ctx.globalAlpha = 1; }
    // the target on this plane, as a soft fill
    ctx.save(); ctx.fillStyle = BL.css('--ss3') || '#5fd0c0'; ctx.globalAlpha = 0.16;
    const cw = S.len(res.dx) + 1, ch = S.len(res.dy) + 1;
    for (let j = 0; j < res.gy; j++) for (let i = 0; i < res.gx; i++) { const x = v[0] + i * res.dx, y = v[2] + j * res.dy; if (T.target(x, y)) { const q = S.toScreen(x, y); ctx.fillRect(q[0] - cw / 2, q[1] - ch / 2, cw, ch); } }
    ctx.restore();
    S.image(g, U().colormap('dose'), { min: 0, max: 200, alpha: t => Math.min(0.8, t * 1.5) });
    S.isolines(g, LEVELS, { width: L => (L === 100 ? 2.4 : 1.5) });
    // isodose labels at the right-most end of each line
    for (const L of LEVELS) {
      const segs = U().contour(g, L); if (!segs.length) continue;
      let best = null;
      for (const q of segs) { const mx = Math.max(q[0], q[2]); if (!best || mx > best.mx) best = { mx: mx, x: q[0] >= q[2] ? q[0] : q[2], y: q[0] >= q[2] ? q[1] : q[3] }; }
      const q = S.toScreen(best.x, best.y); S.text(L + '%', q[0] + 5, q[1] + 4, { size: 11, color: U().isoColor(L), mono: true });
    }
    // the applicator: filled body, then outline
    ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const body = BL.css('--screen-3') || '#2a3342';
    if (T.kind === 'cylinder' && T.arcs && T.arcs.length) {
      const rc = T.arcs[0][2], yc = T.arcs[0][1], a = S.toScreen(-rc, v[2]), b = S.toScreen(rc, yc), cc = S.toScreen(0, yc);
      ctx.fillStyle = body; ctx.globalAlpha = 0.8; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(a[0], cc[1]); ctx.arc(cc[0], cc[1], S.len(rc), Math.PI, 0, false); ctx.lineTo(b[0], a[1]); ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1;
      ctx.strokeStyle = ink; ctx.lineWidth = 2; ctx.stroke();
    } else {
      ctx.strokeStyle = ink; ctx.lineWidth = 2;
      for (const q of T.outline) { const a = S.toScreen(q[0], q[1]), b = S.toScreen(q[2], q[3]); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); }
    }
    ctx.strokeStyle = ink; ctx.lineWidth = 1.6;
    for (const q of T.circles) { const o = S.toScreen(q[0], q[1]); ctx.beginPath(); ctx.arc(o[0], o[1], Math.max(3, S.len(q[2])), 0, 6.2832); ctx.fillStyle = body; ctx.globalAlpha = 0.85; ctx.fill(); ctx.globalAlpha = 1; ctx.stroke(); }
    ctx.restore();
    // dwell positions, marker area in proportion to the time
    const tmax = Math.max.apply(null, res.times.concat([1e-9]));
    ctx.save(); ctx.fillStyle = BL.css('--lamp') || '#e9b44c'; ctx.strokeStyle = BL.css('--screen'); ctx.lineWidth = 1;
    for (const d of res.timed) { if (Math.abs(d.z) > 0.01 && (T.kind === 'implant' || T.kind === 'mould')) continue; const q = S.toScreen(d.x, d.y); ctx.beginPath(); ctx.arc(q[0], q[1], 2 + 4.5 * Math.sqrt(d.t / tmax), 0, 6.2832); ctx.fill(); ctx.stroke(); }
    ctx.restore();
    const chosen = res.timed[cur.selected || 0], scoring = cur.scoring;
    if (chosen && scoring) {
      const a = S.toScreen(chosen.x, chosen.y), b = S.toScreen(scoring.x, scoring.y);
      ctx.save(); ctx.strokeStyle = BL.css('--ss3'); ctx.lineWidth = 5; const half = res.src.L / 2, end1 = S.toScreen(chosen.x - half * chosen.ax, chosen.y - half * chosen.ay), end2 = S.toScreen(chosen.x + half * chosen.ax, chosen.y + half * chosen.ay); ctx.beginPath(); ctx.moveTo(end1[0], end1[1]); ctx.lineTo(end2[0], end2[1]); ctx.stroke(); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(a[0], a[1], 10, 0, 2 * Math.PI); ctx.stroke(); ctx.setLineDash([5, 4]); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); ctx.restore();
    }
    // dose points: Rx squares, check diamonds with letters
    ctx.save(); ctx.fillStyle = BL.css('--ss1') || '#6fb1ff'; ctx.strokeStyle = BL.css('--screen'); ctx.lineWidth = 1.5;
    for (const q of T.rx.length > 8 ? [] : T.rx) { const o = S.toScreen(q.x, q.y); ctx.fillRect(o[0] - 4.5, o[1] - 4.5, 9, 9); ctx.strokeRect(o[0] - 4.5, o[1] - 4.5, 9, 9); }
    ctx.fillStyle = BL.css('--ss2') || '#f2995a';
    T.checks.forEach((q, i) => { const o = S.toScreen(q.x, q.y); ctx.beginPath(); ctx.moveTo(o[0], o[1] - 6); ctx.lineTo(o[0] + 6, o[1]); ctx.lineTo(o[0], o[1] + 6); ctx.lineTo(o[0] - 6, o[1]); ctx.closePath(); ctx.fill(); ctx.stroke(); S.text(CHECK_LETTERS[i] || '', o[0] + 9, o[1] - 6, { size: 12, weight: 600, color: ink }); });
    ctx.restore();
    if (T.kind === 'cylinder' && T.arcs && T.arcs.length) { const rc = T.arcs[0][2], a = S.toScreen(-rc, v[2] + 0.8), b = S.toScreen(rc, v[2] + 0.8); S.dim(a[0], a[1], b[0], b[1], fix(2 * rc * 10, 0) + ' mm', { offset: 0, labelGap: -10 }); }
    S.colorBar(U().colormap('dose'), { x: S.w - 56, y: 40, h: Math.min(150, S.h - 100), min: 0, max: 200, ticks: [0, 50, 100, 150, 200], label: 'Dose', unit: '% of Rx' });
    S.scaleBar({ x: 14, y: S.h - 14 });
    S.text('dot area = dwell time   square = Rx point   diamond = check point   shaded = target', 14, 18, { size: 11, color: dim, halo: false });
  }
  function planTab(box, wb) {
    const st = STATE.plan; if (!st.hand) st.hand = {};
    const ctl = h('div', { class: 'stack' }), ctl2 = h('div', { class: 'stack' }), cv = h('canvas', { id: 'br-plan-cv', role: 'img', 'aria-label': 'Plan plane: applicator, dwell positions, isodoses and dose points' });
    wb.stageEl.style.display = ''; wb.tiles.style.display = ''; wb.stage.appendChild(cv);
    const cur = { res: null, p: st, selected: 0, point: 0 };
    const inspect = h('div', { class: 'stack', id: 'br-p-inspect' }), contribution = h('p', { id: 'br-p-contribution', class: 'small', 'aria-live': 'polite' });
    wb.rail.appendChild(U().group('Inspect a dwell', [inspect]));
    wb.stageEl.appendChild(contribution);
    function inspectDwell(rebuild) {
      if (!cur.res) return;
      const rr = cur.res, points = rr.T.rx.concat(rr.T.checks);
      cur.selected = Math.min(cur.selected, rr.timed.length - 1); cur.point = Math.min(cur.point, points.length - 1);
      const d = rr.timed[cur.selected], q = points[cur.point], pt = [q.x, q.y, q.z || 0], dg = dwellGeom(d, ...pt);
      const one = superpose(rr.src, [d], st.SK, [pt])[0], total = superpose(rr.src, rr.timed, st.SK, [pt])[0];
      cur.scoring = q;
      if (rebuild || !inspect.children.length) {
      BL.clear(inspect);
      inspect.appendChild(U().select({ id: 'br-p-dwell', label: 'Selected dwell', items: rr.timed.map((d, i) => [String(i), 'Dwell ' + (i + 1) + ': ' + fix(d.t, 1) + ' s']), value: String(cur.selected), onChange: v => { cur.selected = +v; inspectDwell(); } }));
      inspect.appendChild(U().select({ id: 'br-p-point', label: 'Scoring point', items: points.map((q, i) => [String(i), (i < rr.T.rx.length ? 'Rx ' : 'Check ') + (q.name || (i + 1))]), value: String(cur.point), onChange: v => { cur.point = +v; inspectDwell(); } }));
      }
      contribution.textContent = 'TG-43 dwell ' + (cur.selected + 1) + ' → ' + (q.name || 'scoring point') + ': r = ' + fix(dg.r, 2) + ' cm, θ = ' + fix(dg.th, 1) + '°, active source length ' + fix(rr.src.L, 2) + ' cm; ' + fix(d.t, 1) + ' s gives ' + fix(one / 100, 4) + ' Gy (' + fix(100 * one / total, 1) + '% of ' + fix(total / 100, 3) + ' Gy from all dwells). Analytic superposition, not an MC tally. Ring and dashed connector mark the selected dwell and point in projection; capsule width is schematic.';
      stg.redraw();
    }
    const stg = U().stage(cv, { world: { x0: -6, x1: 6, y0: -5, y1: 5 }, yUp: true, aspect: 0.8, minH: 300, maxH: 560, pad: { l: 10, r: 66, t: 28, b: 24 }, draw: (c, S) => planDraw(c, S, cur) });
    wb.toolbar.appendChild(h('span', { class: 'ui-stage-title', text: 'Planning plane' })); for (const b of stg.tools('br-plan')) wb.toolbar.appendChild(b);
    const outs = wb.tiles, tbls = h('div', { class: 'stack' }), dvh = h('div'), hand = h('div'), notes = h('p', { class: 'small muted' }); let chart = null, res = null;
    function draw() {
      res = planCompute(st); const m = res.m, T = res.T;
      if (st.kind === 'cylinder' && m.coverage >= 0.85) W3.done('brachy-cylinder-cover', { stars: 1 + (m.d90 >= 0.95 ? 1 : 0) + (m.v150 <= 0.15 ? 1 : 0), value: 100 * m.coverage, unit: '% covered' });
      cur.res = res; cur.p = st; inspectDwell(true); const vv = res.T.view; stg.setWorld({ x0: vv[0], x1: vv[1], y0: vv[2], y1: vv[3] }); cv.setAttribute('aria-label', 'Plan plane for the ' + st.kind + ': ' + fix(res.m.coverage * 100, 0) + '% of the target within the prescription isodose');
      BL.clear(outs);
      outs.appendChild(R('Total dwell time', fix(m.total, 0), 's, today', 'br-p-time')); outs.appendChild(R('Total time', fix(m.total / 60, 1), 'min'));
      outs.appendChild(R('Total reference air kerma', fix(m.trak, 1), 'µGy m²', 'br-p-trak')); outs.appendChild(R('Mean dose at the Rx points', fix(m.meanRx / 100, 3), 'Gy', 'br-p-rx'));
      outs.appendChild(R('Target covered by the Rx isodose', fix(100 * m.coverage, 1), '% of area', 'br-p-cov')); outs.appendChild(R('Dose to 90% of the target area (D90)', fix(100 * m.d90, 0), '% of Rx', 'br-p-d90'));
      outs.appendChild(R('Target area at ≥ 150%', fix(100 * m.v150, 1), '%')); outs.appendChild(R('Target area at ≥ 200%', fix(100 * m.v200, 1), '%'));
      outs.appendChild(R('Homogeneity (V100 − V150) ÷ V100', fix(m.hi, 2))); outs.appendChild(R('Plane area at ≥ 150% (all)', fix(m.hot150, 2), 'cm²')); outs.appendChild(R('Plane area at ≥ 200% (all)', fix(m.hot200, 2), 'cm²'));
      const sh = planShift(st, res, st.shift), sh2 = planShift(st, res, -st.shift);
      const rows = T.rx.length <= 8 ? T.rx.map((q, i) => [q.name || 'Rx point', fix(res.rxD[i] / 100, 3) + ' Gy', fix(100 * res.rxD[i] / st.Rx, 1) + '%', fix(100 * sh.rx[i], 1) + '%']) : [];
      T.checks.forEach((q, i) => rows.push([(CHECK_LETTERS[i] || '') + ': ' + q.name, fix(res.chD[i] / 100, 3) + ' Gy', fix(100 * res.chD[i] / st.Rx, 1) + '%', '']));
      BL.clear(tbls);
      tbls.appendChild(h('div', { class: 'legend', text: 'Dose at named points' }));
      tbls.appendChild(table(['Point', 'Dose', '% of Rx', 'Change if all sources are ' + fix(st.shift * 10, 0) + ' mm too far along'], rows, ['', 'n', 'n', 'n']));
      tbls.appendChild(h('p', { class: 'small', id: 'br-p-shift-out', text: 'A source-position error of ' + fix(st.shift * 10, 1) + ' mm along every catheter changes the dose at the Rx points by ' + fix(100 * Math.min.apply(null, sh.rx.concat(sh2.rx)), 1) + '% to ' + fix(100 * Math.max.apply(null, sh.rx.concat(sh2.rx)), 1) + '%, and at the dose points used for the fit by at most ' + fix(100 * Math.max(sh.maxFit, sh2.maxFit), 1) + '%. The effect is largest where the dose gradient is steepest (close to the sources and at the ends of the active length), and it falls as the point moves away from the catheters.' }));
      // dwell list
      const lines = res.timed.length <= 40 ? res.timed.map((d, i) => [T.chan[d.ch] || '', '(' + fix(d.x, 2) + ', ' + fix(d.y, 2) + ', ' + fix(d.z, 2) + ')', fix(d.t, 1) + ' s']) : T.chan.map((c, ci) => { const ds = res.timed.filter(d => d.ch === ci); return [c, ds.length + ' dwells', fix(ds.reduce((a, d) => a + d.t, 0), 1) + ' s']; });
      tbls.appendChild(h('div', { class: 'legend', text: res.timed.length <= 40 ? 'Dwell positions (cm) and times' : 'Time per catheter' }));
      tbls.appendChild(h('div', { style: 'max-height:220px;overflow:auto' }, table(['Channel', res.timed.length <= 40 ? 'Position' : 'Dwells', 'Time'], lines, ['', 'n', 'n'])));
      // cumulative area-dose curve in the target
      if (chart) chart.destroy(); BL.clear(dvh);
      const tg = m.tg, pts = []; for (let f = 0; f <= 3.001; f += 0.05) { let lo = 0, hi = tg.length; const lv = f * st.Rx; while (lo < hi) { const mid = (lo + hi) >> 1; if (tg[mid] < lv) lo = mid + 1; else hi = mid; } pts.push([100 * f, tg.length ? 100 * (tg.length - lo) / tg.length : 0]); }
      const cb = chartBox({ x: { label: 'dose, % of Rx', name: 'dose', unit: '%', min: 0, max: 300 }, y: { label: 'target area receiving at least this dose, %', unit: '%', min: 0, max: 100 }, series: [{ name: 'cumulative area', color: '--s1', pts: pts }], marks: [{ x: 100, label: '100%' }], label: 'Cumulative area against dose in the target (the plane, not a volume)' }, { aspect: 0.6, maxH: 260, minH: 180 });
      chart = cb.chart; dvh.appendChild(cb.el);
      notes.textContent = T.notes + ' Prescription: ' + st.Rx / 100 + ' Gy (an example value, not a recommendation) at ' + T.rxName + '.';
      // hand-edit boxes
      BL.clear(hand);
      if (st.mode === 'hand') {
        const n = res.timed.length, single = n <= 30;
        hand.appendChild(h('div', { class: 'legend', text: single ? 'Relative weight of each dwell (hand edit)' : 'Relative weight of each catheter (hand edit)' }));
        const items = single ? res.timed.map((d, i) => ['d' + i, 'y ' + fix(d.y, 1) + (d.z ? ', z ' + fix(d.z, 1) : '')]) : T.chan.map((c, i) => ['c' + i, c]);
        hand.appendChild(h('div', { class: 'row', style: 'flex-wrap:wrap' }, items.map((it, i) => { const inp = h('input', { class: 'input num', type: 'number', id: 'br-w-' + it[0], step: '0.1', min: '0', style: 'width:72px' }); inp.value = st.hand[it[0]] === undefined ? '1' : String(st.hand[it[0]]); inp.addEventListener('change', () => { const v = parseFloat(inp.value); if (isFinite(v)) { st.hand[it[0]] = Math.max(0, v); save(); draw(); } }); return h('label', { class: 'field small' }, h('span', { text: it[1] }), inp); })));
      }
    }
    function ctls() {
      BL.clear(ctl); BL.clear(ctl2);
      ctl.appendChild(fieldU('Applicator', segU('br-p-kind', KINDS, st.kind, v => { st.kind = v; st.hand = {}; const d = { single: 500, cylinder: 700, tandem: 700, implant: 500, mould: 400 }; st.Rx = d[v]; save(); ctls(); draw(); })));
      ctl.appendChild(fieldU('Dwell times', segU('br-p-mode', [['equal', 'Equal'], ['geo', 'Geometric'], ['fit', 'Least-squares fit'], ['hand', 'By hand']], st.mode, v => { st.mode = v; save(); ctls(); draw(); })));
      ctl2.appendChild(fieldU('Source', nucSeg('br-p-nuc', st, () => { st.SK = SRC[st.nuc].sk; ctls(); draw(); }, ['ir192', 'co60'])));
      ctl2.appendChild(num('br-p-sk', 'Air-kerma strength today', st.SK, 'U', 'any', v => { st.SK = v; save(); draw(); }, { min: 1 }));
      ctl2.appendChild(num('br-p-rxd', 'Prescription', st.Rx / 100, 'Gy', 0.5, v => { st.Rx = v * 100; save(); draw(); }, { min: 0.1 }));
      ctl2.appendChild(num('br-p-shift', 'Position error', st.shift * 10, 'mm', 0.5, v => { st.shift = v / 10; save(); draw(); }, { min: 0, max: 5 }));
      if (st.kind === 'cylinder') {
        ctl2.appendChild(fieldU('Cylinder diameter', segU('br-p-rc', [[1.25, '2.5 cm'], [1.5, '3 cm'], [1.75, '3.5 cm'], [2, '4 cm']], st.rc, v => { st.rc = +v; save(); ctls(); draw(); })));
        ctl2.appendChild(fieldU('Dwell train length', segU('br-p-len', [[3, '3 cm'], [4, '4 cm'], [5, '5 cm'], [6, '6 cm']], st.len, v => { st.len = +v; save(); ctls(); draw(); })));
      }
      if (st.kind === 'tandem') ctl2.appendChild(fieldU('With', segU('br-p-tandem', [['ovoid', 'Ovoids'], ['ring', 'Ring']], st.tandem, v => { st.tandem = v; save(); ctls(); draw(); })));
    }
    box.appendChild(cardL('A plane through the applicator',
      para('Pick an applicator, choose how the dwell times are found, and read the isodose lines (percent of the prescription: 50, 75, 100 thick, 150, 200). Filled squares are prescription points, diamonds are check points, the shaded region is the target on this plane. Dot size shows the dwell time. Dose is the sum over dwells of the TG-43 dose rate times the time, evaluated on a grid in the plane.'),
      notes, dvh, hand, tbls));
    const pcPlan = W3.predict({ id: 'br-pred-cov', prompt: 'With the applicator and dwell-time method chosen now, what share of the target area will the prescription isodose cover?', unit: '%', tolerance: 10, format: v => fix(v, 0) },
      () => (res ? 100 * res.m.coverage : NaN), () => { W3.step('brachy-cylinder-cover', 0); });
    if (pcPlan) box.appendChild(pcPlan);
    wb.rail.appendChild(U().group('Applicator and times', [ctl])); wb.rail.appendChild(U().group('Source and prescription', [ctl2]));
    box.appendChild(cardL('How the times are found',
      h('ul', { class: 'prose small' },
        h('li', { html: '<b>Equal</b>: every dwell has the same time; the times are scaled so that the mean dose at the prescription points is the prescription. Ends of a line of dwells are underdosed because they have neighbours on one side only.' }),
        h('li', { html: '<b>Geometric</b>: the weight of a dwell is 1 ÷ (1 + sum of 1/r² to the other dwells), so dwells that already get dose from close neighbours are given less time. This is a simple form of the idea behind commercial geometric optimisation; real algorithms differ.' }),
        h('li', { html: '<b>Least-squares fit</b>: non-negative least squares (Lawson and Hanson) finds the times that make the dose at the listed dose points closest to their goals, in a relative sense. The dose points are written by this program for each applicator (the diamonds and the periphery of the target); they are not a clinical constraint set.' }),
        h('li', { html: '<b>By hand</b>: edit the weights; the plan is rescaled so that the mean dose at the Rx points equals the prescription.' }))));
    box.appendChild(limits('This is a teaching plane, not a planning system: no patient anatomy, no organs at risk, no applicator attenuation, TG-43 in unbounded water, and the anisotropy of the source is the illustrative F. Area on one plane is not volume: a real dose-volume histogram is three-dimensional. The prescription values are examples, not recommendations.'));
    ctls(); draw();
    return () => { if (chart) chart.destroy(); stg.destroy(); };
  }

  // =====================================================================================================
  // 8. Permanent implants and radiobiology
  // =====================================================================================================
  // Seeds on a cubic lattice (spacing sp) inside a sphere of diameter dia, each of air-kerma strength sk (U). Point-source
  // TG-43 dose to infinity at points on the sphere surface and at the centre of a lattice cell.
  function ldrImplant(o) {
    // point form throughout (TG-43U1 Eq. 10): 1/r² with the consensus g_P and phi_an of one seed model of each nuclide
    const s = SRC[o.nuc], m = model(o.nuc, { gsrc: 'pub', useF: true }), R = o.dia / 2, sp = o.sp, k = Math.ceil(R / sp), seeds = [];
    for (let i = -k; i <= k; i++) for (let j = -k; j <= k; j++) for (let l = -k; l <= k; l++) { const x = i * sp, y = j * sp, z = l * sp; if (Math.hypot(x, y, z) <= R + 1e-9) seeds.push([x, y, z]); }
    const Thr = s.T * 24, dinf = (p, sk) => { let D = 0; for (const q of seeds) { const r = Math.max(0.2, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])); D += m.ratePoint(sk, r); } return D * Thr / LN2; };
    const surf = []; const nS = 120;
    for (let i = 0; i < nS; i++) { const z = 1 - 2 * (i + 0.5) / nS, ph = i * 2.399963, rr = Math.sqrt(1 - z * z); surf.push([R * rr * Math.cos(ph), R * rr * Math.sin(ph), R * z]); }
    const ds = surf.map(p => dinf(p, o.sk)), Dmin = Math.min.apply(null, ds), Dmean = ds.reduce((a, b) => a + b, 0) / ds.length, Dc = dinf([sp / 2, sp / 2, sp / 2], o.sk);
    const scale = o.D / Dmin;
    return { N: seeds.length, Dmin: Dmin, Dmean: Dmean, Dcentre: Dc, skNeeded: o.sk * scale, total: seeds.length * o.sk * scale, scale: scale, Dpoint: dinf, seeds: seeds };
  }
  BL.brachy.ldrImplant = ldrImplant;
  function ldrTab(box, wb) {
    wb.tiles.style.display = ''; const st = STATE.ldr, ctl = h('div', { class: 'stack' }), outs = wb.tiles, tblDecay = h('div'), tblBed = h('div'), chartHold = h('div'); let chart = null;
    function draw() {
      const s = SRC[st.nuc], Thr = s.T * 24, R0 = st.D / (Thr / LN2), imp = ldrImplant({ nuc: st.nuc, dia: st.dia, sp: st.sp, sk: s.sk, D: st.D });
      BL.clear(outs);
      outs.appendChild(R('Initial dose rate', fix(R0, 2), 'cGy/h', 'br-l-r0')); outs.appendChild(R('Total dose ÷ initial rate', fix(Thr / LN2, 0), 'h (' + fix(1 / LN2, 4) + ' half-lives)', 'br-l-mean'));
      outs.appendChild(R('Seeds in the lattice', fix(imp.N, 0), '', 'br-l-n')); outs.appendChild(R('Strength per seed', fix(imp.skNeeded, 3), 'U', 'br-l-sk')); outs.appendChild(R('Total strength', fix(imp.total, 2), 'U'));
      outs.appendChild(R('Mean surface dose ÷ minimum', fix(imp.Dmean / imp.Dmin, 2))); outs.appendChild(R('Centre dose ÷ prescription', fix(imp.Dcentre * imp.scale / st.D, 1), '×', 'br-l-centre'));
      BL.clear(tblDecay);
      tblDecay.appendChild(table(['Time', 'Fraction of the total dose delivered', 'Dose, Gy'], [1, 2, 3, 4, 6].map(k => [k + ' half-live' + (k > 1 ? 's' : '') + ' (' + fix(k * s.T, 0) + ' d)', fix(100 * (1 - Math.pow(0.5, k)), 1) + '%', fix(permanentDoseAt(R0 / 100, Thr, k * Thr) , 1)]).concat([['no end (total)', '100%', fix(st.D / 100, 1)]]), ['', 'n', 'n']));
      BL.clear(tblBed);
      const rows = ['i125', 'pd103'].map(id => { const q = SRC[id], T = q.T * 24, r0 = st.D / (T / LN2), bed = bedPermanent(r0 / 100, T, st.mu, st.ab), eq = bed / (1 + 2 / st.ab); return [q.short + ', ' + unitT(q), fix(r0, 2) + ' cGy/h', fix(bed, 1) + ' Gy', fix(eq, 1) + ' Gy']; });
      const nB = 30, d2 = 2, nEq = (st.D / 100) / d2; rows.push(['External beam, 2 Gy per fraction, same total dose', '(acute)', fix(bedAcute(nEq, d2, st.ab), 1) + ' Gy', fix(bedAcute(nEq, d2, st.ab) / (1 + 2 / st.ab), 1) + ' Gy']);
      tblBed.appendChild(table(['Same total dose, different nuclide', 'Initial dose rate', 'BED (α/β = ' + st.ab + ' Gy)', 'EQD2'], rows, ['', 'n', 'n', 'n']));
      if (chart) chart.destroy(); BL.clear(chartHold);
      const pts = id => { const out = []; for (let i = 0; i <= 60; i++) { const t = 240 * i / 60; out.push([t, 100 * (1 - decayFactor(t, SRC[id].T))]); } return out; };
      const cb = chartBox({ x: { label: 'days after implant', name: 'time', unit: 'd', min: 0 }, y: { label: 'share of the total dose delivered, %', unit: '%', min: 0, max: 100 }, series: [{ name: 'I-125', color: '--s1', pts: pts('i125') }, { name: 'Pd-103', color: '--s2', dash: [5, 3], pts: pts('pd103') }], legendAlways: true, label: 'Dose delivered over time by two permanent-implant nuclides' });
      chart = cb.chart; chartHold.appendChild(cb.el);
    }
    function ctls() {
      BL.clear(ctl);
      ctl.appendChild(fieldU('Nuclide', nucSeg('br-l-nuc', st, () => { ctls(); draw(); }, ['i125', 'pd103'])));
      ctl.appendChild(num('br-l-d', 'Total dose to the periphery', st.D / 100, 'Gy', 5, v => { st.D = v * 100; save(); draw(); }, { min: 1 }));
      ctl.appendChild(num('br-l-dia', 'Target diameter (sphere)', st.dia, 'cm', 0.5, v => { st.dia = v; save(); draw(); }, { min: 1, max: 6 }));
      ctl.appendChild(num('br-l-sp', 'Seed spacing (cubic lattice)', st.sp, 'cm', 0.1, v => { st.sp = v; save(); draw(); }, { min: 0.5, max: 2 }));
      ctl.appendChild(num('br-l-ab', 'α/β', st.ab, 'Gy', 0.5, v => { st.ab = v; save(); draw(); }, { min: 0.5 }));
      ctl.appendChild(num('br-l-mu', 'Repair rate μ', st.mu, 'h⁻¹', 0.05, v => { st.mu = v; save(); draw(); }, { min: 0.01 }));
    }
    box.appendChild(cardL('A permanent implant',
      h('p', { class: 'prose', html: 'A seed that stays in the patient decays as 2<sup>−t/T</sup>, so the dose rate does too. The dose delivered to infinity is the initial dose rate times the mean life, T ÷ ln 2 = 1.44 half-lives. Half is delivered in the first half-life, three quarters in two. The initial dose rate sets the biology: for the same total dose a short half-life (palladium-103) is a higher dose rate than a long one (iodine-125), and less time is available for repair.' }),
      h('div', { class: 'split even' }, h('div', { class: 'stack' }, h('div', { class: 'legend', text: 'Dose delivered over time' }), tblDecay), chartHold), h('div', { class: 'stack' }, h('div', { class: 'legend', text: 'Radiobiology: biologically effective dose' }), tblBed)));
    box.appendChild(cardL('How the tool works',
      h('ul', { class: 'prose small' },
        h('li', { html: '<b>Seed number and strength</b> for a sphere: seeds fill a cubic lattice inside the sphere; the dose to infinity is summed over seeds at 120 points on the surface with the point-source TG-43 equation, Ḋ = S<sub>K</sub> Λ (r<sub>0</sub>/r)² g<sub>P</sub>(r) φ<sub>an</sub>(r), using the point-source radial dose function g<sub>P</sub> (not the line-source g<sub>L</sub>, which belongs with the line geometry) and the anisotropy factor φ<sub>an</sub> of the TG-43U1 consensus data of one seed model of each nuclide (iodine-125: Tables II and V; palladium-103, Theragenics model 200: Tables III and X). Interseed attenuation and the seed orientation are ignored; the strength per seed is scaled so the lowest surface dose equals the prescription. The centre dose (readout) shows how much the uniform lattice overdoses the middle compared with the prescribed minimum; real plans change the loading of the periphery. This is a worked tool, <b>not a clinical nomogram</b>: no published nomogram was read.' }),
        h('li', { html: '<b>BED of a permanent implant</b> (linear-quadratic model, exponential repair rate μ, no repopulation): BED = (R<sub>0</sub> ÷ λ) [1 + R<sub>0</sub> ÷ ((μ + λ)(α/β))], with R<sub>0</sub> the initial dose rate and λ = ln 2 ÷ T. When μ is large or R<sub>0</sub> is small it reduces to the physical dose. EQD2 = BED ÷ (1 + 2 ÷ (α/β)). α/β, μ and the dose are example values (typical), not recommendations; tissue values are uncertain and debated.' }))));
    box.appendChild(limits('Point sources in unbounded water (the seed’s geometry is not modelled); no interseed attenuation, no tissue heterogeneity, no oedema, no seed migration, and the radial dose function and anisotropy are the TG-43U1 consensus values of one seed model of each nuclide, not computed by this program. The palladium-103 anisotropy values at 0.25 and 0.5 cm (1.130 and 0.880) are printed in italics in TG-43U1 Table X: they come from candidate datasets and are not consensus values, and the sum uses them between 0.2 and 0.5 cm. Not for clinical use.'));
    wb.rail.appendChild(U().group('Implant', [ctl]));
    ctls(); draw();
    return () => { if (chart) chart.destroy(); };
  }

  // =====================================================================================================
  // 9. Source calibration with a well chamber
  // =====================================================================================================
  const gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  function calDay() {
    const days = Math.round(10 + Math.random() * 70), cert = Math.round(38000 + Math.random() * 3000), N = 380 + Math.random() * 60, z0 = +(-0.8 + Math.random() * 1.6).toFixed(2);
    const exp = decay(cert, SRC.ir192.T, days), delta = (Math.random() * 2 - 1) * 0.03;
    return { cert: cert, days: days, N: +N.toFixed(1), z0: z0, w: 2.4, T: +(19 + Math.random() * 6).toFixed(1), P: +(99 + Math.random() * 3.6).toFixed(2), delta: delta, exp: exp, truth: exp * (1 + delta), log: [] };
  }
  // Charge-meter reading (nA) with the source at z cm: S_K = M k_TP N / response.
  function calRead(day, z, noise) { const resp = sweetResponse(z, day.z0, day.w); return day.truth * resp / (kTP(day.T, day.P) * day.N) * (1 + (noise === undefined ? 0.0008 : noise) * gauss()); }
  function calEvaluate(day) {
    if (!day.log.length) return null;
    const lg = day.log.slice().sort((a, b) => a.z - b.z); let k = 0; lg.forEach((p, i) => { if (p.m > lg[k].m) k = i; });
    let zs = lg[k].z, M = lg[k].m;
    if (k > 0 && k < lg.length - 1) { const a = lg[k - 1], b = lg[k], c = lg[k + 1], den = (a.m - 2 * b.m + c.m); if (den < 0 && Math.abs(c.z - b.z - (b.z - a.z)) < 1e-6) { const off = 0.5 * (a.m - c.m) / den * (c.z - b.z); zs = b.z + off; M = b.m - 0.25 * (a.m - c.m) * (a.m - c.m) / (2 * den) * 1; M = Math.max(M, b.m); } }
    const k_tp = kTP(day.T, day.P), SK = M * k_tp * day.N, dev = SK / day.exp - 1;
    return { zs: zs, M: M, kTP: k_tp, SK: SK, dev: dev, nScan: lg.length };
  }
  BL.brachy.cal = { day: calDay, read: calRead, evaluate: calEvaluate };
  function calTab(box, wb) {
    const st = STATE.cal; if (!st.day) { st.day = calDay(); save(); }
    const top = h('div', { class: 'row' }), left = h('div', { class: 'stack' }), right = h('div', { class: 'stack' }), chartHold = h('div'); let chart = null;
    function draw() {
      const day = st.day, ev = calEvaluate(day), k = kTP(day.T, day.P);
      BL.clear(left); BL.clear(right); BL.clear(chartHold);
      left.appendChild(cardL('The set-up (an invented chamber and source)',
        h('p', { class: 'prose', text: 'A re-entrant well chamber with the source in its catheter. The reading depends on where the source sits along the well: it is nearly flat at the sweet spot and falls on either side. The chamber certificate gives a calibration coefficient N for iridium-192 at 20 °C and 101.325 kPa (typical reference values). The source certificate gives its strength on a reference date. All numbers here are invented for the exercise.' }),
        h('div', { class: 'ui-tiles' }, R('Calibration coefficient N', fix(day.N, 1), 'U per nA'), R('Certificate strength', fix(day.cert, 0), 'U'), R('Days since the certificate date', fix(day.days, 0), 'd'), R('Chamber temperature', fix(day.T, 1), '°C'), R('Pressure', fix(day.P, 2), 'kPa'))));
      const fire = z => h('button', { class: 'btn', type: 'button', id: 'br-c-read', text: 'Take a reading at ' + (z > 0 ? '+' : '') + fix(z, 1) + ' cm', on: { click: () => { day.log.push({ z: z, m: calRead(day, z) }); save(); draw(); } } });
      const zin = h('input', { class: 'input num', type: 'number', id: 'br-c-z', step: '0.5', min: '-4', max: '4', style: 'width:84px' }); zin.value = String(st.z);
      zin.addEventListener('change', () => { const v = parseFloat(zin.value); if (isFinite(v)) { st.z = Math.max(-4, Math.min(4, v)); save(); draw(); } });
      left.appendChild(h('div', { class: 'screen' }, h('div', { class: 'screen-bar' }, h('span', { class: 'lamp' }, h('i'), 'Charge meter'), h('span', null, 'Last reading ', h('b', { text: day.log.length ? fix(day.log[day.log.length - 1].m, 3) + ' nA' : '–' }))),
        h('div', { style: 'padding:12px;display:flex;flex-wrap:wrap;gap:8px;align-items:center' }, h('label', { class: 'small', style: 'color:var(--screen-dim)' }, 'Source position, cm from the marker ', zin), fire(st.z),
          h('button', { class: 'btn', type: 'button', id: 'br-c-scan', text: 'Scan −4 to +4 cm', on: { click: () => { for (const z of rng(-4, 4, 0.5)) day.log.push({ z: z, m: calRead(day, z) }); save(); draw(); } } }),
          day.log.length ? h('button', { class: 'btn quiet small', type: 'button', id: 'br-c-clear', style: 'color:var(--screen-dim)', text: 'Clear the log', on: { click: () => { day.log = []; save(); draw(); } } }) : null)));
      const pts = day.log.slice().sort((a, b) => a.z - b.z).map(p => [p.z, p.m]);
      if (chart) chart.destroy();
      const cb = chartBox({ x: { label: 'source position along the well, cm', name: 'position', unit: 'cm', min: -4, max: 4 }, y: { label: 'reading, nA', min: 0 }, series: [{ name: 'readings', color: '--s1', pts: pts }], marks: ev ? [{ x: ev.zs, label: 'sweet spot' }] : [], label: 'Well-chamber reading against source position', empty: 'Take readings, or scan, to draw the sweet-spot curve.' }, { aspect: 0.55, maxH: 280, minH: 190 });
      chart = cb.chart; chartHold.appendChild(cb.el); left.appendChild(h('div', { class: 'card pad' }, chartHold));
      const cmp = ev ? ev.dev : NaN, ok = Math.abs(cmp) <= 0.03, warn = Math.abs(cmp) <= 0.05;
      right.appendChild(cardL('Result',
        h('div', { class: 'ui-tiles' }, R('Sweet spot (from your readings)', ev ? fix(ev.zs, 2) : '–', 'cm', 'br-c-zs'), R('Reading at the sweet spot', ev ? fix(ev.M, 3) : '–', 'nA'), R('k_TP', fix(k, 4)), R('Measured S_K today', ev ? fix(ev.SK, 0) : '–', 'U', 'br-c-sk'),
          R('Certificate S_K decayed to today', fix(day.exp, 0), 'U', 'br-c-exp'), R('Measured ÷ certificate − 1', ev ? fix(100 * cmp, 2) : '–', '%', 'br-c-dev')),
        ev ? h('div', { class: 'callout' + (ok ? '' : ' warn') }, h('p', { class: 'small', text: ok ? 'Within 3%: acceptable by the typical criterion used here (the tolerance in your own protocol applies; many centres use 3% to 5%, so check yours).' : warn ? 'Between 3% and 5%: repeat the measurement and check the set-up, the chamber coefficient and the decay date before accepting.' : 'More than 5% from the certificate: do not use the source clinically until the difference is explained (positioning, decay date, temperature and pressure, chamber coefficient, a second chamber, the manufacturer).' })) : h('p', { class: 'small dim', text: 'Scan the well first: the strength is read at the sweet spot.' }),
        h('ul', { class: 'prose small' },
          h('li', { html: 'k<sub>TP</sub> = [(273.15 + T) ÷ 293.15] × [101.325 ÷ P] (for chamber coefficients stated at 20 °C and 101.325 kPa).' }), h('li', { html: 'S<sub>K</sub> = M<sub>max</sub> k<sub>TP</sub> N, with M<sub>max</sub> the reading at the sweet spot.' }),
          h('li', { html: 'Certificate decayed to today = S<sub>cert</sub> × 2<sup>−days ÷ 73.827</sup> (LNHB half-life).' })),
        h('p', { class: 'small dim', text: 'The simulated source is within ±3% of its certificate decayed to today (this is hidden from you), plus 0.1% noise per reading. Ion recombination, electrometer calibration and the stem effect are not simulated.' }),
        h('button', { class: 'btn', type: 'button', id: 'br-c-new', text: 'A new day (new numbers)', on: { click: () => { st.day = calDay(); save(); draw(); } } })));
    }
    box.appendChild(top);
    box.appendChild(cardL('Checking a new source with a well chamber', para('Before an HDR source is used, the physicist measures its air-kerma strength in a well chamber and compares it with the vendor certificate. Find the sweet spot, read there, correct for temperature and pressure, apply the chamber coefficient and compare with the certificate decayed to today.')));
    box.appendChild(h('div', { class: 'split even' }, left, right));
    box.appendChild(limits('An invented chamber and source; the sweet-spot curve is a model and a real one must be measured. The 3% and 5% levels are typical values, not read from a protocol: use the criteria of your department and your national protocol.'));
    draw();
    return () => { if (chart) chart.destroy(); };
  }

  // =====================================================================================================
  // 10. Beyond TG-43: Monte Carlo with the engine
  // =====================================================================================================
  // Scenario worlds: a 14 cm square bench of 1 mm cells, the source at the centre. 'water' is the reference.
  function beyondWorld(sc, ref) {
    const B = BL.B, nx = 140, hh = 0.1, c = nx * hh / 2, W = B.createWorld(nx, nx, hh, {}); W.mat.fill(BL.ID.water);
    const lines = LINES[sc.nuc].map(l => [l[0], l[1]]);
    if (!ref) for (let iy = 0; iy < nx; iy++) for (let ix = 0; ix < nx; ix++) {
      const x = (ix + 0.5) * hh - c, y = (iy + 0.5) * hh - c, r = Math.hypot(x, y), i = iy * nx + ix;
      if (sc.kind === 'shield' && y < 0 && r >= 0.4 && r < 0.4 + sc.thick * hh) W.mat[i] = BL.ID.tungsten;
      else if (sc.kind === 'air' && r < sc.air) W.mat[i] = BL.ID.air;
      else if (sc.kind === 'skin' && y > sc.depth) W.mat[i] = BL.ID.air;
    }
    return { W: W, beam: { q: 0, iso: true, x: c, y: c, lines: lines }, c: c, nx: nx, h: hh };
  }
  function beyondJob(sc, n, K) {
    K = K || 4; const A = beyondWorld(sc, false), Bw = beyondWorld(sc, true), per = Math.round(n / K), B = BL.B, test = [], refs = []; let phase = 0, done = 0;
    function step(budgetMs) {
      const t0 = Date.now(); if (phase >= 2 * K) return 1;
      do {
        const w = phase % 2 ? Bw : A, k = phase >> 1;
        const left = per - w.W.nPrim, take = Math.min(left, 2000); B.run(w.W, w.beam, take); done += take;
        if (w.W.nPrim >= per) { (phase % 2 ? refs : test).push(Float64Array.from(w.W.edep)); B.resetTallies(w.W); phase++; if (phase >= 2 * K) break; }
      } while (Date.now() - t0 < budgetMs);
      return Math.min(1, done / (2 * K * per));
    }
    return { step: step, A: A, K: K, test: test, refs: refs, finished: () => phase >= 2 * K };
  }
  // Ratio of the dose with the heterogeneity to the dose in plain water, averaged over cells selected by sel(x, y, r), per chunk.
  function ratioIn(job, sel) {
    const A = job.A, nx = A.nx, hh = A.h, c = A.c, K = job.test.length, rs = [];
    for (let k = 0; k < K; k++) { let a = 0, b = 0; for (let iy = 0; iy < nx; iy++) for (let ix = 0; ix < nx; ix++) { const x = (ix + 0.5) * hh - c, y = (iy + 0.5) * hh - c; if (!sel(x, y, Math.hypot(x, y))) continue; a += job.test[k][iy * nx + ix]; b += job.refs[k][iy * nx + ix]; } rs.push(b > 0 ? a / b : NaN); }
    const mean = rs.reduce((p, q) => p + q, 0) / K, se = Math.sqrt(rs.reduce((p, q) => p + (q - mean) ** 2, 0) / (K - 1) / K);
    return { mean: mean, se: se };
  }
  // Sector and radial profiles for each scenario, each bin a ratio with its standard error.
  function beyondProfiles(job, sc) {
    const out = [], bins = []; for (let r = 1; r < 6.1; r += 0.5) bins.push(r);
    const ang = (x, y) => Math.atan2(y, x) / D2R, inSec = (a, c0, hw) => { let d = Math.abs(a - c0); if (d > 180) d = 360 - d; return d <= hw; };
    if (sc.kind === 'shield') for (const [name, c0, col] of [['shielded side (down)', -90, '--s2'], ['open side (up)', 90, '--s1']]) out.push({ name: name, color: col, pts: bins.map(r => { const q = ratioIn(job, (x, y, rr) => Math.abs(rr - r) < 0.25 && inSec(ang(x, y), c0, 25)); return [r, q.mean, q.se]; }) });
    if (sc.kind === 'shield') out.push({ name: 'sideways', color: '--s3', dash: [5, 3], pts: bins.map(r => { const q = ratioIn(job, (x, y, rr) => Math.abs(rr - r) < 0.25 && (inSec(ang(x, y), 0, 25) || inSec(ang(x, y), 180, 25))); return [r, q.mean, q.se]; }) });
    if (sc.kind === 'air') out.push({ name: 'all directions', color: '--s1', pts: bins.filter(r => r > sc.air + 0.3).map(r => { const q = ratioIn(job, (x, y, rr) => Math.abs(rr - r) < 0.25); return [r, q.mean, q.se]; }) });
    if (sc.kind === 'skin') {
      out.push({ name: 'in the top 5 mm below the surface, by distance sideways', color: '--s2', pts: bins.map(r => { const q = ratioIn(job, (x, y) => Math.abs(Math.abs(x) - r) < 0.25 && y <= sc.depth && y > sc.depth - 0.5); return [r, q.mean, q.se]; }) });
      out.push({ name: 'straight down from the source, away from the surface', color: '--s1', pts: bins.map(r => { const q = ratioIn(job, (x, y) => Math.abs(x) < 0.6 && Math.abs(-y - r) < 0.25); return [r, q.mean, q.se]; }) });
    }
    return out;
  }
  function drawMap(cv, job, sc) {
    const ctx = cv.getContext('2d'), A = job.A, nx = A.nx, T = 5, nt = nx / T, W = cv.width, cs = W / nt; cv.height = W;
    ctx.fillStyle = BL.css('--well') || '#eee'; ctx.fillRect(0, 0, W, W);
    const ta = new Float64Array(nt * nt), tb = new Float64Array(nt * nt);
    for (let k = 0; k < job.test.length; k++) for (let iy = 0; iy < nx; iy++) for (let ix = 0; ix < nx; ix++) { const t = ((iy / T) | 0) * nt + ((ix / T) | 0); ta[t] += job.test[k][iy * nx + ix]; tb[t] += job.refs[k][iy * nx + ix]; }
    for (let ty = 0; ty < nt; ty++) for (let tx = 0; tx < nt; tx++) {
      const x = (tx + 0.5) * T * A.h - A.c, y = (ty + 0.5) * T * A.h - A.c, r = Math.hypot(x, y); if (r > 6.5 || r < 0.9) continue;
      const q = tb[ty * nt + tx] > 0 ? ta[ty * nt + tx] / tb[ty * nt + tx] : 1, f = Math.max(-1, Math.min(1, Math.log(q) / Math.log(2)));
      ctx.fillStyle = f < 0 ? 'rgba(54,100,214,' + (0.15 + 0.8 * -f).toFixed(2) + ')' : 'rgba(230,120,30,' + (0.15 + 0.8 * f).toFixed(2) + ')'; ctx.fillRect(tx * cs, W - (ty + 1) * cs, cs + 1, cs + 1);
    }
    ctx.fillStyle = BL.css('--ink') || '#222'; ctx.beginPath(); ctx.arc(W / 2, W / 2, 4, 0, 6.2832); ctx.fill();
    if (sc.kind === 'skin') { const ys = W / 2 - sc.depth / A.h / nx * W; ctx.strokeStyle = BL.css('--ink') || '#222'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, ys); ctx.lineTo(W, ys); ctx.stroke(); }
    ctx.fillStyle = BL.css('--ink-3') || '#777'; ctx.font = '11px sans-serif'; ctx.fillText('blue: dose below plain water; orange: above (factor 2 = full colour)', 6, W - 6);
  }
  BL.brachy.beyondJob = beyondJob; BL.brachy.beyondProfiles = beyondProfiles; BL.brachy.ratioIn = ratioIn;
  function mcTab(box, wb) {
    const st = STATE.mc, ctl = h('div', { class: 'row' }), outs = h('div', { class: 'stack' }), cv = h('canvas', { id: 'br-mc-map', role: 'img', 'aria-label': 'Dose map from the Monte Carlo run in the test bench', width: 420, height: 420, style: 'width:100%;max-width:460px;height:auto;border-radius:6px' }), chartHold = h('div'), prog = h('div', { class: 'small muted', id: 'br-mc-prog' });
    let job = null, raf = 0, chart = null, running = false;
    const reduced = (() => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } })();
    function explain() {
      const T = { shield: 'A shield of tungsten covers the lower half of the applicator, 4 mm from the source and as thick as set. TG-43 knows only water, so it predicts the same dose in all directions. The engine shows the dose behind the shield falling to about a quarter or less of the water value, the dose on the open side staying within about 10% of it, and the dose at the edge of the shield (sideways) about 60%, since half of that sector is covered. Real shielded cylinders and rectal shields work this way.',
        air: 'An air-filled cavity around the source (a balloon or the lumen of an applicator). TG-43 assumes water out to the source. Air neither attenuates nor scatters. Two things change at once: the primary photons are no longer attenuated by the water that the cavity replaces (which raises the dose beyond it) and the scatter that water would have made is missing (which lowers it). For iridium-192 the two nearly cancel, within a few percent; for a low-energy source, attenuation dominates and the dose beyond the cavity is much higher than TG-43 predicts.',
        skin: 'The source lies below a skin surface with air above. TG-43 assumes water out to 15 cm or more in every direction, but near the surface the scatter from the missing half-space is absent. The curves compare the dose with plain water in the same 14 cm bench: for iridium-192 1 cm deep, the dose in the top 5 mm is about 9% lower at 2 cm sideways and 17% lower at 5 cm. For this endless line of sources, in a body with unlimited water on the other sides, the shortfall against TG-43 is larger, about 12% and 26%, because the bench’s plain water itself lacks some scatter; for one short source it is smaller. Straight down, away from the surface, the shortfall is smaller, because there is still water on most sides. This is why dose near the skin is reported at a stated depth and why TG-43 overestimates it.' }[st.kind];
      return T;
    }
    function scenario() { return { kind: st.kind, nuc: st.nuc, thick: st.thick, air: st.air, depth: st.depth }; }
    function show() {
      if (!job) return;
      const sc = scenario(), prof = beyondProfiles(job, sc);
      drawMap(cv, job, sc);
      if (chart) chart.destroy(); BL.clear(chartHold);
      const cb = chartBox({ x: { label: sc.kind === 'skin' ? 'distance from the source, cm (sideways or down)' : 'distance from the source, cm', name: 'distance', unit: 'cm', min: 0 }, y: { label: 'dose ÷ dose in plain water', min: 0, max: sc.kind === 'shield' ? 1.5 : 1.3 },
        series: prof.map(p => ({ name: p.name, color: p.color, dash: p.dash, pts: p.pts.map(q => [q[0], q[1]]) })), legendAlways: prof.length > 1, label: 'Dose relative to plain water', marks: [] }, { aspect: 0.55, maxH: 300, minH: 200 });
      chart = cb.chart; chartHold.appendChild(cb.el);
      BL.clear(outs);
      outs.appendChild(h('div', { class: 'legend', text: 'Dose relative to plain water (± one standard error of ' + job.K + ' independent chunks)' }));
      outs.appendChild(table(['Where', 'At 2 cm', 'At 4 cm'], prof.map(p => { const f = r => { const q = p.pts.find(a => Math.abs(a[0] - r) < 0.01); return q ? fix(q[1], 3) + ' ± ' + fix(q[2], 3) : '–'; }; return [p.name, f(2), f(4)]; }), ['', 'n', 'n']));
      const q = prof[0] && prof[0].pts.find(a => Math.abs(a[0] - 2) < 0.01); if (q) outs.appendChild(h('p', { class: 'small', id: 'br-mc-first', text: 'First curve at 2 cm: ' + fix(q[1], 3) + ' of the dose in water.' }));
    }
    function loop() {
      raf = 0; if (!running || !job) return;
      const f = job.step(12); prog.textContent = 'Running: ' + fix(100 * f, 0) + '% of ' + fmt.count(st.n * 2) + ' histories (test and reference together).';
      if (job.finished()) { running = false; prog.textContent = 'Done: ' + fmt.count(st.n) + ' histories in the test bench and the same number in the reference bench, in ' + job.K + ' chunks. ' + (reduced ? '' : ''); BL.calmL2.say(prog.textContent); show(); return; }
      raf = requestAnimationFrame(loop);
    }
    function run() { if (raf) cancelAnimationFrame(raf); job = beyondJob(scenario(), st.n, 4); running = true; prog.textContent = 'Running…'; raf = requestAnimationFrame(loop); }
    function ctls() {
      BL.clear(ctl);
      ctl.appendChild(fieldU('Question', segU('br-mc-kind', [['shield', 'Tungsten shield'], ['air', 'Air gap'], ['skin', 'Near the skin']], st.kind, v => { st.kind = v; save(); ctls(); info.textContent = explain(); })));
      ctl.appendChild(fieldU('Source', nucSeg('br-mc-nuc', st, () => { ctls(); }, ['ir192', 'co60', 'i125'])));
      if (st.kind === 'shield') ctl.appendChild(fieldU('Tungsten thickness', segU('br-mc-thick', [[2, '2 mm'], [3, '3 mm'], [5, '5 mm'], [8, '8 mm']], st.thick, v => { st.thick = +v; save(); ctls(); })));
      if (st.kind === 'air') ctl.appendChild(fieldU('Air radius', segU('br-mc-air', [[0.75, '7.5 mm'], [1.5, '15 mm'], [2.5, '25 mm']], st.air, v => { st.air = +v; save(); ctls(); })));
      if (st.kind === 'skin') ctl.appendChild(fieldU('Source depth', segU('br-mc-depth', [[0.5, '5 mm'], [1, '10 mm'], [2, '20 mm']], st.depth, v => { st.depth = +v; save(); ctls(); })));
      ctl.appendChild(fieldU('Histories', segU('br-mc-n', [[200000, '0.2 M'], [400000, '0.4 M'], [1000000, '1 M']], st.n, v => { st.n = +v; save(); ctls(); })));
      ctl.appendChild(h('button', { class: 'btn primary', type: 'button', id: 'br-mc-run', text: 'Run', on: { click: run } }));
    }
    const info = h('p', { class: 'prose', text: explain() });
    box.appendChild(cardL('What water-based TG-43 does not know', info, ctl, prog,
      h('div', { class: 'split even' }, h('div', { class: 'stack' }, cv), h('div', { class: 'stack' }, chartHold, outs))));
    box.appendChild(cardL('How this is calculated, and how far to trust it',
      h('ul', { class: 'prose small' },
        h('li', { html: 'The engine is a 2D slice, uniform in the third direction, with 3D photon directions. So the source here is an <b>infinitely long uniform line of sources</b> (a very long row of closely spaced dwells), and the shield, the air cavity and the surface are infinitely long too. That is a fair model of a long uniform applicator. For such a line TG-43 gives the dose in <b>unlimited</b> water; the plain water here is only 14 cm across, and the scatter from beyond it is missing. For iridium-192 its dose is therefore lower than TG-43 gives: about 5% at 2 cm from the source, 10% at 4 cm and 13 to 14% at 5 cm (a separate photon calculation with the NIST absorption data, D-17). So a ratio to this plain water is not exactly the ratio to TG-43. The fall-off with distance is 1/r, not 1/r², so absolute doses mean nothing; only the ratio does.' }),
        h('li', { html: 'What is reported is a <b>ratio</b> to plain water, from the same engine. A real shield or cavity is finite and a real source is short: oblique photons that cross a long shield or cavity cross more of it than they would for a short one, so the effects here are larger than for a single dwell in a small applicator, and the ends of a real applicator are not represented.' }),
        h('li', { html: 'The iridium-192, cobalt-60 and caesium-137 radial dose function tables were computed with this engine on 15 December 2026 (coherent scattering sampled), the iodine-125 and palladium-103 tables before 14 December 2026 (D-19); there is no fluorescence, no source capsule or cable, photon lines approximate, cells 1 mm. The statistical error is shown; the model error is not.' }))));
    box.appendChild(limits('A teaching demonstration of direction and rough size of the corrections, not a dose calculation. Model-based dose calculation (TG-186) in a real planning system does this properly in three dimensions.'));
    ctls();
    return () => { running = false; if (raf) cancelAnimationFrame(raf); if (chart) chart.destroy(); };
  }

  // =====================================================================================================
  // 11. Safety
  // =====================================================================================================
  // Narrow-beam thickness (cm) that reduces air kerma from a set of photon lines to a fraction B.
  function shieldThickness(lines, matKey, B) {
    if (B >= 1) return 0;
    const m = BL.B.MATS[BL.ID[matKey]], air = BL.B.MATS[BL.ID.air], items = lines.map(l => ({ mu: m.muRho(l[0]) * m.rho, w: l[1] * l[0] * air.muEn(l[0]) })), W = items.reduce((s, a) => s + a.w, 0);
    const T = x => items.reduce((s, a) => s + a.w * Math.exp(-a.mu * x), 0) / W;
    let lo = 0, hi = 400; for (let i = 0; i < 70; i++) { const mid = (lo + hi) / 2; if (T(mid) > B) lo = mid; else hi = mid; } return (lo + hi) / 2;
  }
  // Dose (cGy) at a point 'away' cm from a straight catheter from a source passing it at speed v (cm/s), over 'path' cm each way and back.
  function transitDose(src, SK, away, path, v) {
    const n = 400, dx = path / n; let s = 0;
    for (let i = 0; i < n; i++) { const x = (i + 0.5) * dx, r = Math.hypot(x, away), th = Math.atan2(away, x) / D2R; s += src.rate(SK, r, th) * dx / v / 3600; }
    return 2 * s;
  }
  BL.brachy.shieldThickness = shieldThickness; BL.brachy.transitDose = transitDose;
  const STUCK = [
    { q: 'The treatment time has ended but the console still shows the source out, and the room monitor alarm is sounding. What do you do first?', o: [
      ['Press the retract and emergency-stop controls at the console and read the room monitor and the console again.', 10, 6, 'good', 'The right first step: it costs seconds, at the console, behind the door. Here the source does not return.'],
      ['Open the door and walk to the afterloader to see what has happened.', 25, 1.5, 'poor', 'Entering without knowing the source position, without a monitor and before trying the remote controls puts you at the source for no gain.'],
      ['Telephone the physicist and wait for the answer before touching anything.', 120, 6, 'poor', 'Telling the physicist is right but not first: every minute the source stays out the patient receives dose.']]},
    { q: 'The controls do not retract the source. The survey meter inside the room reads high. What next?', o: [
      ['Two trained people enter with a survey meter and personal dosimeters, go to the afterloader and use its emergency hand retract, with a time limit.', 45, 1.5, 'good', 'Time, distance and a monitor: the afterloader is the farthest point from the patient that allows the manual retract, and the meter tells you when the source is in.'],
      ['Pull the transfer tube off the applicator at once.', 20, 0.3, 'poor', 'This puts your hands next to the source before the safe options are tried.'],
      ['Send in the nearest member of staff with no meter to tell you what they see.', 60, 1.5, 'poor', 'Without a meter the person cannot tell whether the source is in, and a longer stay costs dose.']]},
    { q: 'The hand retract does not bring the source home: the meter still reads high at the applicator. What do you do?', o: [
      ['Move the patient with the applicator out of the room, the source with her, and put the applicator into the emergency shielded container with long-handled tongs.', 40, 0.8, 'good', 'The source is in the applicator: shielding it quickly is the priority. Long tongs and a short, rehearsed action keep the dose low.'],
      ['Leave the patient in place and wait for the vendor engineer to arrive.', 900, 1.0, 'poor', 'The patient has a source in her; the staff stay near; the delay costs both.'],
      ['Remove the applicator by hand and carry it out.', 30, 0.2, 'poor', 'The source is within centimetres of your hands and body.']]},
    { q: 'The source is in the container. What are the last steps?', o: [
      ['Survey the room and the patient, secure the container, restrict access, tell the radiation safety officer, the vendor and the regulator as required, and record everything.', 120, 3, 'good', 'The incident is not over until the source is confirmed shielded and the reports are made.'],
      ['Carry on with the next patient and write it up at the end of the week.', 30, 3, 'poor', 'A source incident must be reported promptly, and the afterloader must not be used until it is checked.'],
      ['Reset the afterloader and try one more treatment to make up the dose.', 60, 1.5, 'poor', 'Never reuse a unit that has had a failure until it has been repaired and tested.']]}];
  function safetyTab(box, wb) {
    const st = STATE.sf, srcm = model('ir192', { gsrc: 'pub', useF: false });
    const tr = h('div', { class: 'card pad stack' }), ex = h('div', { class: 'card pad stack' }), sh = h('div', { class: 'card pad stack' });
    box.appendChild(tr); box.appendChild(ex); box.appendChild(sh);
    function drawTransit() {
      BL.clear(tr);
      const d = transitDose(srcm, st.sk, st.away / 10, st.path, st.speed), dwell = srcm.rate(st.sk, st.away / 10, 90) * st.t / 3600;
      const c = h('div', { class: 'row' });
      c.appendChild(num('br-s-sk', 'Air-kerma strength', st.sk, 'U', 'any', v => { st.sk = v; save(); drawTransit(); drawShield(); }, { min: 1 }));
      c.appendChild(num('br-s-away', 'Distance of the point from the catheter', st.away / 10, 'cm', 0.5, v => { st.away = v * 10; save(); drawTransit(); }, { min: 0.2, max: 30 }));
      c.appendChild(num('br-s-path', 'Path length to the dwell position', st.path, 'cm', 1, v => { st.path = v; save(); drawTransit(); }, { min: 1 }));
      c.appendChild(num('br-s-speed', 'Source speed', st.speed, 'cm/s', 5, v => { st.speed = v; save(); drawTransit(); }, { min: 1 }));
      c.appendChild(num('br-s-t', 'Dwell time at the point', st.t, 's', 10, v => { st.t = v; save(); drawTransit(); }, { min: 1 }));
      tr.appendChild(h('div', { class: 'legend', text: 'Transit dose' }));
      tr.appendChild(para('While the source travels along the catheter to and from its dwell position it irradiates the tissue it passes. For one dwell the transit dose is small; for a plan with many dwells and short times, or a point near the path far from the dwells, it adds up. The calculation integrates the TG-43 dose rate along a straight path, out and back, for a point at the dwell position\'s perpendicular distance from the catheter.'));
      tr.appendChild(c);
      tr.appendChild(h('div', { class: 'ui-tiles' }, R('Transit dose, out and back', fix(d, 4), 'cGy', 'br-s-transit'), R('Dose from one dwell of ' + st.t + ' s', fix(dwell, 3), 'cGy'), R('Transit dose as a share of that dwell', fix(100 * d / dwell, 3), '%', 'br-s-share'),
        R('Time spent travelling', fix(2 * st.path / st.speed, 2), 's')));
      tr.appendChild(h('p', { class: 'small muted', text: 'Iridium-192 with the published radial dose function and no anisotropy. The real transit dose also depends on the dwell sequence, where the source parks between dwells and the speed profile of the drive.' }));
    }
    function drawExercise() {
      BL.clear(ex);
      ex.appendChild(h('div', { class: 'legend', text: 'Source stuck: a decision exercise' }));
      ex.appendChild(para('A 10-curie-class iridium-192 source does not return after treatment. Each choice has a cost in seconds and a distance from the source; the exercise adds up the dose to the patient (at 1 cm from the source, which stays where it is) and to you (air kerma at your distance, S_K ÷ d², no shielding). Your department\'s written emergency procedure is what applies in real life: this exercise is about the reasoning (time, distance, shielding), not a procedure.'));
      const SK = st.sk; let tsec = 0, pat = 0, staff = 0;
      st.log.forEach((c, i) => { const o = STUCK[i].o[c]; tsec += o[1]; pat += srcm.rate(SK, 1, 90) * o[1] / 3600; staff += SK / (o[2] * 100) ** 2 * o[1] / 3600; });
      // S_K in cGy cm2/h: air kerma rate at d cm is S_K / d^2 cGy/h; the line above is cGy
      const stage = st.log.length;
      ex.appendChild(h('div', { class: 'ui-tiles' }, R('Elapsed since the alarm', fix(tsec / 60, 1), 'min', 'br-s-el'), R('Dose to tissue 1 cm from the source', fix(pat, 1), 'cGy', 'br-s-pat'), R('Dose to staff so far (no shielding)', fix(staff * 10, 2), 'mGy', 'br-s-staff')));
      for (let i = 0; i < Math.min(stage + 1, STUCK.length); i++) {
        const S = STUCK[i], done = i < stage, chosen = st.log[i];
        const card = h('div', { class: 'card pad stack', style: 'background:var(--well)' }, h('p', { class: 'prose', text: (i + 1) + '. ' + S.q }));
        S.o.forEach((o, j) => {
          const b = h('button', { class: 'btn' + (done && chosen === j ? ' primary' : ''), type: 'button', id: 'br-sf-' + i + '-' + j, disabled: done ? true : null, style: 'text-align:left;white-space:normal;height:auto', text: o[0], on: { click: () => { st.log.push(j); save(); drawExercise(); } } });
          card.appendChild(b);
          if (done && chosen === j) card.appendChild(h('div', { class: 'callout' + (o[3] === 'good' ? '' : ' warn') }, h('p', { class: 'small', text: (o[3] === 'good' ? 'Good choice. ' : 'Poor choice. ') + o[4] + ' (about ' + o[1] + ' s at ' + o[2] + ' m)' })));
        });
        ex.appendChild(card);
      }
      if (stage >= STUCK.length) {
        const good = st.log.filter((c, i) => STUCK[i].o[c][3] === 'good').length;
        W3.done('brachy-stuck-source', { stars: good >= STUCK.length ? 3 : good >= STUCK.length - 1 ? 2 : 1, value: good, unit: 'of ' + STUCK.length });
        ex.appendChild(h('div', { class: 'callout' }, h('p', { text: 'Finished: ' + good + ' of ' + STUCK.length + ' decisions were the better ones. Total time ' + fix(tsec / 60, 1) + ' min; staff dose ' + fix(staff * 10, 2) + ' mGy; tissue near the source ' + fix(pat, 1) + ' cGy. Doing it the best way at every step would have taken about ' + fix(STUCK.reduce((s, q) => s + q.o[0][1], 0) / 60, 1) + ' min.' })));
      }
      if (stage) ex.appendChild(h('button', { class: 'btn', type: 'button', id: 'br-sf-reset', text: 'Start again', on: { click: () => { st.log = []; save(); drawExercise(); } } }));
    }
    function drawShield() {
      BL.clear(sh);
      const lines = LINES.ir192, mat = st.mat, tOn = st.wk / 60, Kun = st.sk * tOn / Math.pow(st.d / 100, 2) * st.occ, B = Math.min(1, st.limit / Kun);
      const x = shieldThickness(lines, mat, B), x10 = shieldThickness(lines, mat, 0.1), x100 = shieldThickness(lines, mat, 0.01);
      if (mat === 'lead' && st.wk >= 60 && st.occ >= 0.5 && x <= 2.5) W3.done('brachy-bunker', { stars: 1 + (x <= 2.0 ? 1 : 0) + (x <= 1.7 ? 1 : 0), value: x, unit: 'cm of lead' });
      const c = h('div', { class: 'row' });
      c.appendChild(fieldU('Barrier material', segU('br-s-mat', [['concrete', 'Concrete'], ['lead', 'Lead']], st.mat, v => { st.mat = v; save(); drawShield(); })));
      c.appendChild(num('br-s-wk', 'Source-on time per week', st.wk, 'min', 5, v => { st.wk = v; save(); drawShield(); }, { min: 0 }));
      c.appendChild(num('br-s-d', 'Distance to the occupied point', st.d, 'cm', 10, v => { st.d = v; save(); drawShield(); }, { min: 30 }));
      c.appendChild(num('br-s-occ', 'Occupancy factor', st.occ, '', 0.05, v => { st.occ = v; save(); drawShield(); }, { min: 0.01, max: 1 }));
      c.appendChild(num('br-s-lim', 'Weekly limit at that point', st.limit, 'µGy', 1, v => { st.limit = v; save(); drawShield(); }, { min: 0.1 }));
      sh.appendChild(h('div', { class: 'legend', text: 'Room shielding, a quick estimate' }));
      sh.appendChild(para('Air kerma at the occupied point without a barrier = S_K × time ÷ distance², times occupancy. The barrier must reduce it to the weekly limit. Thickness comes from the attenuation of the iridium-192 photon lines in the barrier material, narrow beam, weighted by their contribution to air kerma, using the NIST attenuation data inside this program.'));
      sh.appendChild(c);
      sh.appendChild(h('div', { class: 'ui-tiles' }, R('Air kerma per week without a barrier', fix(Kun, 1), 'µGy', 'br-s-kun'), R('Transmission needed', sig(B, 3), '', 'br-s-b'), R('Thickness (narrow beam)', fix(x, 1), 'cm of ' + mat, 'br-s-x'), R('First tenth-value layer', fix(x10, 2), 'cm'), R('Hundredth-value layer', fix(x100, 2), 'cm')));
      sh.appendChild(h('p', { class: 'small muted', text: 'The default limit of 20 µGy per week is a typical figure for the public (about 1 mSv per year over 50 weeks); the limit and the occupancy come from your regulator and your design. Broad-beam scatter and the lower energy of the scattered photons make a real barrier somewhat different (tabulated broad-beam tenth-value layers, for example those in IAEA Safety Reports Series No. 47, should be used for design; that report was not read here).' }));
    }
    drawTransit(); drawExercise(); drawShield();
    const shieldNow = () => { const Kun = st.sk * (st.wk / 60) / Math.pow(st.d / 100, 2) * st.occ; return shieldThickness(LINES.ir192, st.mat, Math.min(1, st.limit / Kun)); };
    const pcSh = W3.predict({ id: 'br-pred-wall', prompt: 'For the room settings in "Room shielding, a quick estimate", how thick must the barrier be?', unit: 'cm', relative: true, tolerance: 0.25, format: v => fix(v, 1) },
      shieldNow, () => { W3.step('brachy-bunker', 0); });
    if (pcSh) box.appendChild(pcSh);
    box.appendChild(limits('A teaching estimate. Transit dose uses an idealised path. The exercise is not a procedure. The barrier calculation is narrow-beam with a typical weekly limit, ignores scatter and the room geometry, and is not for design.'));
    return () => {};
  }
  // @@NEXT@@
  // =====================================================================================================
  // N. The page
  // =====================================================================================================
  // =====================================================================================================
  // 11. Your own well-chamber data: the sweet spot from a scan, and a source-strength check against the certificate
  // =====================================================================================================
  // Least-squares parabola y = c0 + c1 x + c2 x^2 through the points (normal equations, 3 x 3).
  function parab(pts) {
    let s0 = 0, s1 = 0, s2 = 0, s3 = 0, s4 = 0, t0 = 0, t1 = 0, t2 = 0;
    for (const p of pts) { const x = p[0], y = p[1], x2 = x * x; s0++; s1 += x; s2 += x2; s3 += x2 * x; s4 += x2 * x2; t0 += y; t1 += x * y; t2 += x2 * y; }
    const A = [[s0, s1, s2, t0], [s1, s2, s3, t1], [s2, s3, s4, t2]];
    for (let i = 0; i < 3; i++) {
      let m = i; for (let k = i + 1; k < 3; k++) if (Math.abs(A[k][i]) > Math.abs(A[m][i])) m = k;
      const tmp = A[i]; A[i] = A[m]; A[m] = tmp;
      if (Math.abs(A[i][i]) < 1e-300) return null;
      for (let k = i + 1; k < 3; k++) { const f = A[k][i] / A[i][i]; for (let j = i; j < 4; j++) A[k][j] -= f * A[i][j]; }
    }
    const c = [0, 0, 0];
    for (let i = 2; i >= 0; i--) { let v = A[i][3]; for (let j = i + 1; j < 3; j++) v -= A[i][j] * c[j]; c[i] = v / A[i][i]; }
    return c;
  }
  // The sweet spot of a well chamber from a scan [[position, reading], ...]: a parabola through the readings within 3% of the
  // largest one (at least three points), and its vertex. Returns null when there are fewer than three points.
  function sweetSpot(scan) {
    const pts = scan.filter(p => isFinite(p[0]) && isFinite(p[1])).sort((a, b) => a[0] - b[0]);
    if (pts.length < 3) return null;
    let k = 0; pts.forEach((p, i) => { if (p[1] > pts[k][1]) k = i; });
    const top = pts[k][1], keep = new Set([k]);
    for (let i = k - 1; i >= 0 && pts[i][1] >= 0.97 * top; i--) keep.add(i);
    for (let i = k + 1; i < pts.length && pts[i][1] >= 0.97 * top; i++) keep.add(i);
    let idx = Array.from(keep).sort((a, b) => a - b);
    while (idx.length < 3) { const lo = idx[0] - 1, hi = idx[idx.length - 1] + 1; if (lo >= 0 && (hi >= pts.length || pts[lo][1] >= pts[hi][1])) idx.unshift(lo); else if (hi < pts.length) idx.push(hi); else break; }
    const use = idx.map(i => pts[i]), c = parab(use);
    let zs = pts[k][0], M = top, curv = NaN, fitted = false;
    if (c && c[2] < 0) { const zv = -c[1] / (2 * c[2]); if (zv >= use[0][0] - 1e-9 && zv <= use[use.length - 1][0] + 1e-9) { zs = zv; M = c[0] + c[1] * zv + c[2] * zv * zv; curv = c[2]; fitted = true; } }
    const sx = use.length > 3 ? Math.sqrt(use.reduce((s, p) => s + Math.pow(p[1] - (c[0] + c[1] * p[0] + c[2] * p[0] * p[0]), 2), 0) / (use.length - 3)) : NaN;
    return { zs: zs, M: M, curv: curv, fitted: fitted, used: use, n: pts.length, nFit: use.length, resid: sx, coef: c, pts: pts, top: top,
      // how far the source can sit from the sweet spot before the reading falls by 0.5%
      halfWidth: isFinite(curv) ? Math.sqrt(0.005 * M / Math.abs(curv)) : NaN };
  }
  const parseList = txt => String(txt || '').split(/[\s,;]+/).map(Number).filter(v => isFinite(v) && v > 0);
  // The source-strength check: S_K = M k_TP N (k_other for anything else you correct for), against the certificate decayed
  // to the day of the measurement. days = days from the certificate reference date to the measurement.
  function ownWell(scan, o) {
    const sw = sweetSpot(scan || []), rep = parseList(o.rep), n = rep.length;
    const T12 = SRC[o.nuc || 'ir192'].T, kt = kTP(o.T, o.P);
    let M = sw ? sw.M : NaN, sM = NaN, src = 'the fitted peak of your scan';
    if (n >= 2) { M = rep.reduce((a, b) => a + b, 0) / n; sM = Math.sqrt(rep.reduce((a, b) => a + (b - M) * (b - M), 0) / (n - 1)); src = 'the mean of your ' + n + ' repeat readings'; }
    else if (n === 1) { M = rep[0]; src = 'your single repeat reading'; }
    const SK = M * kt * o.N * (o.ko || 1), exp = decay(o.cert, T12, o.days), dev = SK / exp - 1, back = SK * Math.pow(2, o.days / T12);
    const typeA = n >= 2 ? sM / M / Math.sqrt(n) : NaN, tol = (o.tol || 3) / 100;
    return { sw: sw, M: M, src: src, n: n, sM: sM, typeA: typeA, kTP: kt, SK: SK, exp: exp, dev: dev, backToCert: back, tolOK: Math.abs(dev) <= tol, tol: tol };
  }
  BL.brachy.sweetSpot = sweetSpot; BL.brachy.ownWell = ownWell;
  // a synthetic well-chamber scan for the sample button: an invented chamber, 0.1% noise from a fixed sequence, strength 1.2% above the decayed certificate
  const OWN_SAMPLE = { nuc: 'ir192', T: 22.5, P: 100.8, N: 412.3, cert: 40000, days: 30, tol: 3, ko: 1, rep: '', z0: 0.2, w: 2.4, off: 0.012 };
  function ownSampleScan() {
    const o = OWN_SAMPLE, truth = decay(o.cert, SRC.ir192.T, o.days) * (1 + o.off), amp = truth / (kTP(o.T, o.P) * o.N), noise = [0.0006, -0.0004, 0.0009, -0.0007, 0.0003, -0.0010, 0.0005, 0.0002, -0.0006, 0.0008, -0.0003, 0.0004, -0.0009, 0.0007, -0.0002, 0.0006, -0.0005];
    const rows = []; let i = 0; for (const z of rng(-4, 4, 0.5)) { rows.push([z, +(amp * sweetResponse(z, o.z0, o.w) * (1 + noise[i++ % noise.length])).toFixed(4)]); }
    return { kind: 'table', name: 'Sample well-chamber scan (synthetic)', columns: [{ name: 'Position', unit: 'cm' }, { name: 'Reading', unit: 'nA' }], rows: rows, meta: { format: 'sample', delimiter: 'none', header: true }, fromSample: true };
  }
  BL.brachy.ownSampleScan = ownSampleScan; BL.brachy.OWN_SAMPLE = OWN_SAMPLE;
  // take in an importer result (or a plain list of [position, reading]) as the trainee's scan
  function ownTake(res) {
    const m = res && res.map;
    if (m && m.pos && m.reading) return m.pos.values.map((z, i) => [z, m.reading.values[i]]).filter(p => typeof p[0] === 'number' && typeof p[1] === 'number');
    if (res && res.rows) return res.rows.map(r => [r[0], r[1]]).filter(p => typeof p[0] === 'number' && typeof p[1] === 'number');
    return [];
  }
  BL.brachy.ownTake = ownTake;
  function ownTab(box, wb) {
    const st = STATE.own; wb.tiles.style.display = '';
    const key = 'brachy-well', held = BL.importer.recall(key);
    let scan = held ? (held.scan || ownTake(held)) : [], chart = null;
    const cbox = h('div'), tblBox = h('div'), noteBox = h('div', { class: 'stack' }), status = h('p', { class: 'small muted', id: 'br-own-status' });
    const tile = (id, label, unit) => { const t = U().tile({ id: id, label: label, unit: unit || '' }); wb.tiles.appendChild(t); return t; };
    const tZs = tile('br-o-zs', 'Sweet spot (from your scan)', 'cm'), tM = tile('br-o-m', 'Reading used', 'nA'), tK = tile('br-o-k', 'k_TP', ''), tSK = tile('br-o-sk', 'Measured S_K at your measurement date', 'U'),
      tEx = tile('br-o-exp', 'Certificate decayed to that date', 'U'), tDev = tile('br-o-dev', 'Measured ÷ certificate − 1', '%'), tBack = tile('br-o-back', 'Measured, decayed back to the certificate date', 'U');
    function draw() {
      const r = ownWell(scan, st), sw = r.sw, haveStrength = isFinite(r.M) && isFinite(r.SK) && st.cert > 0;
      status.textContent = scan.length ? 'Your scan: ' + scan.length + ' readings' + (held && held.name ? ' from ' + held.name : '') + '.' : 'No scan loaded yet. Load your own readings, or the sample, or type repeat readings below.';
      tZs.update({ value: sw ? fix(sw.zs, 2) : '–', sub: sw ? (sw.fitted ? 'parabola through ' + sw.nFit + ' points near the peak' : 'highest reading (no clean peak to fit)') : 'needs 3 or more readings' });
      tM.update({ value: isFinite(r.M) ? fix(r.M, 3) : '–', sub: isFinite(r.M) ? 'taken from ' + r.src : '' });
      tK.update({ value: fix(r.kTP, 4), sub: fix(st.T, 1) + ' °C, ' + fix(st.P, 2) + ' kPa' });
      tSK.update({ value: haveStrength ? fix(r.SK, 0) : '–', sub: isFinite(r.typeA) ? '± ' + fix(100 * r.typeA, 2) + '% (k = 1, repeat readings only)' : '' });
      tEx.update({ value: fix(r.exp, 0), sub: fix(st.cert, 0) + ' U after ' + fix(st.days, 1) + ' d' });
      tDev.update({ value: haveStrength ? fix(100 * r.dev, 2) : '–', state: haveStrength ? (r.tolOK ? 'good' : 'bad') : '', stateLabel: r.tolOK ? 'within ±' + st.tol + '%' : 'outside ±' + st.tol + '%', sub: haveStrength ? 'tolerance ±' + fix(st.tol, 1) + '% (yours to set)' : '' });
      tBack.update({ value: haveStrength ? fix(r.backToCert, 0) : '–', sub: 'certificate: ' + fix(st.cert, 0) + ' U' });
      if (chart) chart.destroy(); BL.clear(cbox);
      const series = [];
      if (scan.length) series.push({ name: 'your readings', color: '--s1', markers: 'circle', width: 0.001, pts: scan.slice().sort((a, b) => a[0] - b[0]) });
      if (sw && sw.fitted) { const c = sw.coef, z0 = sw.used[0][0], z1 = sw.used[sw.used.length - 1][0], f = []; for (let i = 0; i <= 40; i++) { const z = z0 + (z1 - z0) * i / 40; f.push([z, c[0] + c[1] * z + c[2] * z * z]); } series.push({ name: 'parabola near the peak', color: '--s2', dash: [5, 3], pts: f }); }
      const cb = chartBox({ x: { label: 'source position along the well', name: 'position', unit: 'cm' }, y: { label: 'reading', unit: 'nA', min: 0 }, series: series, marks: sw ? [{ x: sw.zs, label: 'sweet spot' }] : [], legendAlways: true, label: 'Your well-chamber readings against source position, with the fitted peak', empty: 'Load a scan to see it here.' });
      chart = cb.chart; cbox.appendChild(cb.el);
      BL.clear(tblBox);
      if (haveStrength) {
        const lo = r.exp * (1 - r.tol), hi = r.exp * (1 + r.tol);
        tblBox.appendChild(table(['', 'Value, U', 'Note'], [['Certificate decayed to your measurement date', fix(r.exp, 0), 'S_cert × 2^(−' + fix(st.days, 1) + ' d ÷ ' + fix(SRC[st.nuc].T, 3) + ' d)'], ['Expected range, ± ' + fix(st.tol, 1) + '%', fix(lo, 0) + ' to ' + fix(hi, 0), 'the tolerance is an example; use your protocol'], ['Your measurement', fix(r.SK, 0), 'M × k_TP × N' + (st.ko !== 1 ? ' × ' + st.ko : '')], ['Difference', fix(100 * r.dev, 2) + '%', r.tolOK ? 'within the tolerance' : 'outside the tolerance: check the set-up and repeat']], ['', 'n', '']));
      }
      BL.clear(noteBox);
      if (sw) {
        const rows = sw.pts.map(p => { const f = sw.coef ? sw.coef[0] + sw.coef[1] * p[0] + sw.coef[2] * p[0] * p[0] : NaN; const inFit = sw.used.indexOf(p) >= 0; return [fix(p[0], 2), fix(p[1], 4), inFit && sw.fitted ? fix(f, 4) : '', inFit && sw.fitted ? fix(100 * (p[1] / f - 1), 2) + '%' : '']; });
        noteBox.appendChild(h('div', { style: 'max-height:240px;overflow:auto' }, table(['Position, cm', 'Reading, nA', 'Fit, nA', 'Reading ÷ fit − 1'], rows, ['n', 'n', 'n', 'n'])));
        if (isFinite(sw.halfWidth)) noteBox.appendChild(h('p', { class: 'small', id: 'br-o-flat', text: 'Flatness: by this fit the reading falls by 0.5% when the source sits ' + fix(sw.halfWidth * 10, 1) + ' mm from the sweet spot, so the position of the source in the well matters at the millimetre level.' }));
      }
    }
    const setDay = () => { save(); draw(); };
    function load() {
      BL.importer.open({ accept: ['table'], title: 'Your well-chamber scan', help: 'A table with the source position along the well and the charge-meter reading at each position. A header row is fine. Use phantom or equipment data only, nothing with patient names or numbers.', sample: ownSampleScan,
        columns: [{ id: 'pos', label: 'Position along the well', match: /pos|z|dist|depth/i, index: 0, units: [['cm', 1], ['mm', 0.1]] }, { id: 'reading', label: 'Charge-meter reading', match: /read|cur|charge|nA|M/i, index: 1, units: [['nA', 1], ['pA', 0.001], ['µA', 1000]] }],
        onData: res => {
          scan = ownTake(res); res.scan = scan; BL.importer.remember(key, res, res.keep ? true : undefined);
          if (res.fromSample) { Object.assign(st, { nuc: OWN_SAMPLE.nuc, T: OWN_SAMPLE.T, P: OWN_SAMPLE.P, N: OWN_SAMPLE.N, cert: OWN_SAMPLE.cert, days: OWN_SAMPLE.days, tol: OWN_SAMPLE.tol, ko: 1, rep: '' }); ctls(); save(); }
          draw();
        } });
    }
    const ctl = h('div', { class: 'stack' }), ctl2 = h('div', { class: 'stack' });
    function ctls() {
      BL.clear(ctl); BL.clear(ctl2);
      ctl.appendChild(h('div', { class: 'row' }, U().button({ id: 'br-own-load', label: 'Load my readings', icon: 'download', kind: 'primary', onClick: load }), BL.importer.clearButton(key, () => { scan = []; draw(); })));
      ctl.appendChild(status); ctl.appendChild(BL.importer.privacyNote());
      ctl2.appendChild(fieldU('Source', segU('br-o-nuc', [['ir192', 'Ir-192'], ['co60', 'Co-60']], st.nuc, v => { st.nuc = v; setDay(); })));
      ctl2.appendChild(num('br-o-T', 'Chamber temperature', st.T, '°C', 0.5, v => { st.T = v; setDay(); }, { min: 0, max: 50 }));
      ctl2.appendChild(num('br-o-P', 'Air pressure', st.P, 'kPa', 0.1, v => { st.P = v; setDay(); }, { min: 60, max: 110 }));
      ctl2.appendChild(num('br-o-N', 'Calibration coefficient N (20 °C, 101.325 kPa)', st.N, 'U per nA', 1, v => { st.N = v; setDay(); }, { min: 0.001 }));
      ctl2.appendChild(num('br-o-ko', 'Other corrections (product)', st.ko, '', 0.001, v => { st.ko = v; setDay(); }, { min: 0.5, max: 2 }));
      ctl2.appendChild(num('br-o-cert', 'Certificate air-kerma strength', st.cert, 'U', 100, v => { st.cert = v; setDay(); }, { min: 1 }));
      ctl2.appendChild(num('br-o-days', 'Days from the certificate date to the measurement', st.days, 'd', 1, v => { st.days = v; setDay(); }, { min: -3650, max: 3650 }));
      ctl2.appendChild(num('br-o-tol', 'Tolerance on the difference', st.tol, '%', 0.5, v => { st.tol = v; setDay(); }, { min: 0.1, max: 20 }));
      const rep = h('textarea', { class: 'input', id: 'br-own-rep', rows: '3', placeholder: 'Repeat readings at the sweet spot, nA (optional, one per line or separated by commas)', 'aria-label': 'Repeat readings at the sweet spot' }); rep.value = st.rep || '';
      rep.addEventListener('input', () => { st.rep = rep.value; save(); draw(); });
      ctl2.appendChild(fieldU('Repeat readings at the sweet spot', rep));
    }
    wb.rail.appendChild(U().group('Your readings', [ctl])); wb.rail.appendChild(U().group('Chamber, source and certificate', [ctl2]));
    box.appendChild(cardL('Readings against position', cbox, h('div', { class: 'split even' }, h('div', { class: 'stack' }, h('div', { class: 'legend', text: 'Comparison with the certificate' }), tblBox), h('div', { class: 'stack' }, h('div', { class: 'legend', text: 'Scan readings and fit' }), noteBox))));
    box.appendChild(cardL('What this analysis assumes',
      h('ul', { class: 'prose small' },
        h('li', { html: 'The position column is in centimetres along the well (millimetres are converted) and the readings are charge-meter readings in one unit, nA here. N is the chamber coefficient for iridium-192 or cobalt-60 at 20 °C and 101.325 kPa, in U per nA; check that its unit matches yours.' }),
        h('li', { html: 'The sweet spot is the vertex of a parabola fitted to the readings within 3% of the largest one (at least three points). If you give repeat readings, their mean replaces the fitted peak value, and their scatter gives a repeat-reading (type A) uncertainty. Nothing else is in the uncertainty: ion recombination, the electrometer, the stem effect, source position and N itself are not.' }),
        h('li', { html: 'S<sub>K</sub> = M k<sub>TP</sub> N (and the other corrections you enter). The certificate is decayed with the half-life of the chosen nuclide (' + fix(SRC.ir192.T, 3) + ' d for Ir-192, the LNHB value used on the Sources tab) to the measurement date. A negative number of days means you measured before the certificate date.' }),
        h('li', { html: 'The tolerance is yours: many centres use about 3% for the check of a new source, but this is typical, not read from a protocol. Use the one in your department and national protocol.' }))));
    box.appendChild(limits('Your numbers are analysed here exactly as the simulated well-chamber day is. They stay in this browser tab, and are kept on this device only if you tick the box in the loading window. A passing check here is not a calibration: use your own procedure and the source certificate.'));
    ctls(); draw();
    return () => { if (chart) chart.destroy(); };
  }

  // short names keep the nine page tabs on one row at 1280 px
  const TABS = [['sources', 'Sources', (b, w) => sourcesTab(b, w)], ['tg43', 'TG-43', (b, w) => tg43Tab(b, w)], ['dose', 'Dose', (b, w) => doseTab(b, w)], ['plan', 'Planning', (b, w) => planTab(b, w)],
    ['ldr', 'Seed implants', (b, w) => ldrTab(b, w)], ['cal', 'Calibration', (b, w) => calTab(b, w)], ['own', 'My well data', (b, w) => ownTab(b, w)], ['mc', 'Beyond TG-43', (b, w) => mcTab(b, w)], ['safety', 'Safety', (b, w) => safetyTab(b, w)]];
  // one line under the tabs: where to start on each page
  const TRY = { sources: 'Set the source age to 74 days and watch the dwell time for the same dose roughly double.', tg43: 'Move the point P around the source and watch the geometry, radial and anisotropy factors change.',
    dose: 'Pick a distance and an angle and compare the dose rate with the point-source value.', plan: 'Choose "Least-squares fit" for the dwell times and watch the coverage jump.',
    ldr: 'Shrink the seed spacing and watch the seed count rise while the strength per seed falls.', cal: 'Scan the well chamber, find the sweet spot, and compare the strength with the certificate.',
    own: 'Load a well-chamber scan of your own, or use the sample, and check the strength against the certificate.', mc: 'Switch on the tungsten shield and see what a water-based TG-43 calculation misses.',
    safety: 'Work through the stuck-source exercise, then size a barrier for the room.' };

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
    { id: 'brachy-source-exchange', section: 'brachy', title: 'Rescale the plan for an ageing source', level: 1, preset: 'sources',
      goal: 'On the Sources page, predict the dwell time that gives the planned dose now that the source has decayed, then check it.',
      steps: ['Read the age and strength of the source', 'Type the new dwell time', 'Check it against the calculator'],
      hint: 'Dose is rate times time: the new time is the planned time multiplied by the planned strength over the strength today.',
      learn: 'Strength falls as 2 to the power of minus time over half-life, so every dwell time grows by the inverse of the fraction left. An iridium-192 source is exchanged about every three months for this reason.',
      stars: ['Prediction checked', 'Within 10 %', 'Within 3 %'] },
    { id: 'brachy-cylinder-cover', section: 'brachy', title: 'Cover the vaginal cylinder', level: 2, preset: 'cylinder', roles: ['romp'],
      goal: 'On the Planning page, with the cylinder applicator, choose the dwell-time method that covers at least 85 % of the target area with the prescription isodose.',
      steps: ['Predict the coverage with the current method', 'Try the other dwell-time methods', 'Reach 85 % coverage'],
      hint: 'Equal and geometric times leave the ends of a line of dwells underdosed; a fit to the dose points weighs them up.',
      learn: 'A dwell at the end of a line has neighbours on one side only, so equal times underdose the ends. Optimisation lengthens the end dwells, which covers the target at the price of hotter spots.',
      stars: ['Coverage at least 85 %', 'D90 at least 95 % of the prescription', 'Area at 150 % or more under 15 %'] },
    { id: 'brachy-bunker', section: 'brachy', title: 'Size a barrier for the afterloader room', level: 2, preset: 'safety', roles: ['romp', 'hp'],
      goal: 'On the Safety page, choose lead and set the room so that the barrier needed is no more than 2.5 cm, with at least 60 minutes of source-on time a week and an occupancy of at least 0.5.',
      steps: ['Predict the thickness for the settings shown', 'Switch the material to lead', 'Move the distance until the barrier is 2.5 cm or less'],
      hint: 'Distance is the cheapest shielding: doubling it quarters the air kerma. You may not cut the workload or the occupancy to get there.',
      learn: 'The barrier must cut the weekly air kerma to the limit, so its thickness is set by the number of tenth-value layers in the required transmission. Distance, workload and occupancy all enter through a logarithm.',
      stars: ['2.5 cm of lead or less', '2.0 cm or less', '1.7 cm or less'] },
    { id: 'brachy-stuck-source', section: 'brachy', title: 'Handle the stuck source', level: 2, preset: 'safety', roles: ['romp', 'hp'],
      goal: 'On the Safety page, work through all four decisions of the stuck-source exercise and choose the better action each time.',
      steps: ['Decide what to do first', 'Retract, then enter with a meter', 'Contain the source and report it'],
      hint: 'Time, distance and shielding, and always know where the source is before you go in.',
      learn: 'In a stuck-source event the first actions are at the console, where distance protects you; entry is with a meter and a time limit; and the source goes into a shielded container before anything else is done.',
      stars: ['Exercise finished', 'Three of four better choices', 'All four better choices'] },
  ];
  W3.add(MISSIONS);
  const PRESETS = [
    { id: 'sources', title: 'Sources, decay and exchange', tab: 'sources' }, { id: 'tg43', title: 'The TG-43 formalism', tab: 'tg43' },
    { id: 'cylinder', title: 'Vaginal cylinder plan', tab: 'plan', patch: { plan: { kind: 'cylinder', mode: 'geo', Rx: 700 } } },
    { id: 'tandem', title: 'Tandem and ovoids plan', tab: 'plan', patch: { plan: { kind: 'tandem', mode: 'geo', Rx: 700 } } },
    { id: 'implant', title: 'Two-plane interstitial implant', tab: 'plan', patch: { plan: { kind: 'implant', mode: 'geo', Rx: 500 } } },
    { id: 'seeds', title: 'Permanent seed implant', tab: 'ldr' }, { id: 'well', title: 'Well-chamber calibration', tab: 'cal' }, { id: 'own', title: 'Check your own well-chamber data', tab: 'own' },
    { id: 'shielded', title: 'A tungsten-shielded applicator', tab: 'mc', patch: { mc: { kind: 'shield' } } },
    { id: 'safety', title: 'Safety: transit dose, a stuck source, the room', tab: 'safety' }];
  BL.addSection('clinic', 'brachy', 'Brachytherapy', 10);
  BL.addPresets('brachy', PRESETS.map(p => ({ id: p.id, title: p.title })));
  // Starting a mission puts the page it works on back to its own set-up (source age and strength, the plan, the room and the stuck-source
  // log), whatever the page kept from an earlier visit; the mission's preset is applied on top when the page is entered again.
  if (BL.missions && BL.missions.on) BL.missions.on(ev => {
    if (!ev || ev.type !== 'start' || !ev.mission || ev.mission.section !== 'brachy') return;
    const pre = PRESETS.find(p => p.id === ev.mission.preset), key = pre ? { sources: 'src', plan: 'plan', safety: 'sf' }[pre.tab] : null;
    if (!key) return;
    const sv = BL.store.get(SKEY, {}) || {};
    sv[key] = JSON.parse(JSON.stringify(DEF[key]));
    try { BL.store.set(SKEY, sv); } catch (e) { /* storage may be unavailable */ }
  });
  BL.addRefs({
    bt_tg43: { cite: 'Nath R, Anderson LL, Luxton G, Weaver KA, Williamson JF, Meigooni AS (1995). Dosimetry of interstitial brachytherapy sources: recommendations of the AAPM Radiation Therapy Committee Task Group No. 43. Medical Physics 22, 209-234.', kind: 'report', free: false, checked: true },
    bt_tg43u1: { cite: 'Rivard MJ, Coursey BM, DeWerd LA, Hanson WF, Huq MS, Ibbott GS, Mitch MG, Nath R, Williamson JF (2004). Update of AAPM Task Group No. 43 Report: a revised AAPM protocol for brachytherapy dose calculations. Medical Physics 31, 633-674.', kind: 'report', free: false, checked: true },
    bt_hebd: { cite: 'Perez-Calatayud J, Ballester F, Das RK, DeWerd LA, Ibbott GS, Meigooni AS, Ouhib Z, Rivard MJ, Sloboda RS, Williamson JF (2012). Dose calculation for photon-emitting brachytherapy sources with average energy higher than 50 keV: report of the AAPM and ESTRO. Medical Physics 39, 2904-2929.', kind: 'report', free: false, checked: true },
    bt_clrp: { cite: 'Taylor REP, Rogers DWO (2008). EGSnrc Monte Carlo calculated dosimetry parameters for 192Ir and 169Yb brachytherapy sources. Medical Physics 35, 4933–4944. TG-43 parameter database page, Carleton Laboratory for Radiotherapy Physics (physics.carleton.ca/clrp).', kind: 'paper', free: true, checked: true },
    bt_saf20: { cite: 'Safigholi H, Chamberland MJP, Taylor REP, Allen CH, Martinov MP, Rogers DWO, Thomson RM (2020). Update of the CLRP TG-43 parameter database for low-energy brachytherapy sources. arXiv:2005.02842.', kind: 'paper', free: true, checked: true },
    bt_lnhb: { cite: 'LNE-LNHB/CEA. Table de Radionucleides: recommended nuclear decay data, one table per nuclide (www.lnhb.fr/nuclides).', kind: 'data', free: true, checked: false },
    bt_saf23: { cite: 'Safigholi H, Chamberland MJP, Taylor REP, Martinov MP, Rogers DWO, Thomson RM (2022). Update of the CLRP Monte Carlo TG-43 parameter database for high-energy brachytherapy sources. arXiv:2212.03948.', kind: 'paper', free: true, checked: true } });

  let cleanup = null, WB = null, TABSEL = null;
  const wbReset = () => {
    for (const k of ['rail', 'stage', 'toolbar', 'tiles', 'panels']) BL.clear(WB[k]);
    WB.stageEl.style.display = 'none'; WB.tiles.style.display = 'none';
  };
  const railGroup = (title, kids, o) => { const g = U().group(title, kids, o); WB.rail.appendChild(g); return g; };
  BL.views.brachy = {
    enter(root, arg) {
      W3.add(MISSIONS);
      STATE = loadState();
      const pre = PRESETS.find(p => p.id === arg);
      if (pre) { STATE.tab = pre.tab; if (pre.patch) for (const k of Object.keys(pre.patch)) Object.assign(STATE[k], pre.patch[k]); }
      WB = U().workbench({ id: 'brachy', eyebrow: 'Brachytherapy', title: 'Sources, TG-43 dose calculation, planning and safety',
        purpose: 'Radioactive sources placed in or next to the target: how their strength decays, how the dose is calculated from a few tabulated functions, how dwell times are planned and checked, and what the formalism does not know.',
        presets: { view: 'brachy', current: arg },
        limits: 'A teaching bench: TG-43 in unbounded water, invented chambers and templates, no patient anatomy. Prescriptions and tolerances are examples; use your own protocol and the source certificate for any real work.',
        about: [h('p', { text: 'Dose is the sum over dwell positions of the TG-43 dose rate times the dwell time. The radial dose function of iridium-192 and the iodine-125 seed are published values; the other radial functions are computed by this program with its own Monte Carlo, and the anisotropy of the iridium source is an illustrative shape. Measured numbers that you type in are analysed by the same functions as the simulated ones, and are shown beside the tolerance. The page makes no network calls.' })] });
      BL.calmL2.setup(WB, { stageless: true });
      root.appendChild(WB.root);
      TABSEL = U().tabs({ id: 'brachy-tab', label: 'Brachytherapy pages', items: TABS.map(t => [t[0], t[1]]), value: STATE.tab, onChange: v => show(v) });
      TABSEL.classList.add('brachy-tabs');
      WB.root.insertBefore(TABSEL, WB.root.querySelector('.wb-body'));
      function show(t) {
        if (cleanup) { cleanup(); cleanup = null; }
        STATE.tab = t; save();
        const def = TABS.find(x => x[0] === t) || TABS[0];
        wbReset();
        if (TRY[t]) WB.panels.appendChild(BL.calmL2.line('br-try').say(TRY[t]));
        cleanup = def[2](WB.panels, WB) || null;
      }
      show(STATE.tab);
    },
    leave() { if (cleanup) { cleanup(); cleanup = null; } WB = null; },
  };
  // @@UI@@
})();
