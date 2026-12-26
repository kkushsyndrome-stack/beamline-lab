/* Beamline Lab brachytherapy: sources and decay, the TG-43 formalism, a dose calculator, a planning bench, permanent
 * implants, well-chamber calibration, what water-based TG-43 misses (Monte Carlo) and brachytherapy safety.
 *
 * Where the numbers come from (details are also printed on the page):
 *   READ     Ir-192 anisotropy (CLRP 2008 microSelectron-v2), dose-rate constants, mean photon energies, the mHDR-v2 core size and the two published fits of its radial
 *            dose function (Taylor and Rogers, CLRP database page, 2008; Safigholi et al. 2020 and 2023, arXiv:2005.02842
 *            and arXiv:2212.03948).
 *   DERIVED  The TG-43 geometry functions (pure geometry), decay, the LQ formulae for permanent implants.
 *   COMPUTED Radial dose functions of the other nuclides: this program's Monte Carlo engine. The engine is a 2D slice,
 *            uniform in z, so a point source in it is really a line source along z. The dose of an infinite uniform line
 *            source is the z-integral of the dose of a point source, so the point-source radial dose function is
 *            recovered by inverting that integral (an Abel transform) with a smoothness constraint. See lineFromPoint.
 *   TYPICAL  Half-lives, air-kerma rate constants (that of Ir-192 is read: bare point source, Ninkovic and Adrovic 2012), source strengths, lead half-value layers and tolerances are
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
  // Taylor and Rogers, CLRP 2008 microSelectron-v2 F(r,theta), complete 1–20 cm columns.
  // https://physics.carleton.ca/sites/default/files/clrp/databases/seed/Ir192_HDR/data_files/microSelectron_v2_fofrt.htm
  // 0 degrees is the source tip (+dwell axis), 180 degrees the cable. Never fold about 90 degrees.
  // The 0.25/0.5 cm columns have missing axial entries; they are deliberately not filled in.
  const F192R = [1, 2, 3, 4, 5, 7.5, 10, 12.5, 15, 20];
  const F192 = [
    [0, [0.63, 0.635, 0.658, 0.677, 0.694, 0.741, 0.775, 0.8, 0.819, 0.848]],
    [1, [0.628, 0.638, 0.659, 0.681, 0.699, 0.744, 0.78, 0.803, 0.822, 0.85]],
    [2, [0.632, 0.645, 0.669, 0.691, 0.709, 0.751, 0.783, 0.807, 0.826, 0.851]],
    [3, [0.639, 0.654, 0.677, 0.699, 0.717, 0.757, 0.786, 0.811, 0.83, 0.854]],
    [5, [0.66, 0.677, 0.698, 0.716, 0.734, 0.773, 0.801, 0.823, 0.837, 0.863]],
    [7, [0.687, 0.703, 0.721, 0.738, 0.751, 0.787, 0.812, 0.833, 0.846, 0.869]],
    [10, [0.727, 0.742, 0.759, 0.773, 0.785, 0.815, 0.837, 0.852, 0.863, 0.879]],
    [12, [0.754, 0.766, 0.78, 0.794, 0.804, 0.831, 0.851, 0.865, 0.874, 0.89]],
    [15, [0.788, 0.799, 0.811, 0.822, 0.829, 0.853, 0.868, 0.88, 0.887, 0.9]],
    [20, [0.839, 0.845, 0.854, 0.86, 0.865, 0.882, 0.896, 0.902, 0.907, 0.917]],
    [25, [0.875, 0.881, 0.887, 0.893, 0.894, 0.907, 0.915, 0.921, 0.925, 0.934]],
    [30, [0.904, 0.908, 0.913, 0.918, 0.919, 0.927, 0.932, 0.938, 0.939, 0.945]],
    [35, [0.929, 0.928, 0.932, 0.936, 0.935, 0.944, 0.948, 0.95, 0.952, 0.955]],
    [40, [0.948, 0.945, 0.947, 0.948, 0.948, 0.954, 0.957, 0.961, 0.961, 0.965]],
    [45, [0.958, 0.959, 0.961, 0.962, 0.96, 0.966, 0.968, 0.971, 0.969, 0.974]],
    [50, [0.969, 0.969, 0.97, 0.97, 0.969, 0.973, 0.977, 0.977, 0.977, 0.98]],
    [55, [0.977, 0.978, 0.98, 0.98, 0.977, 0.98, 0.985, 0.983, 0.982, 0.988]],
    [60, [0.983, 0.985, 0.984, 0.982, 0.984, 0.986, 0.989, 0.988, 0.988, 0.992]],
    [65, [0.991, 0.99, 0.99, 0.99, 0.99, 0.991, 0.992, 0.994, 0.992, 0.996]],
    [70, [0.995, 0.994, 0.995, 0.996, 0.995, 0.995, 0.995, 0.995, 0.996, 0.994]],
    [75, [0.994, 0.996, 0.996, 0.996, 0.995, 0.997, 0.995, 0.998, 0.997, 0.996]],
    [80, [0.999, 0.999, 0.998, 0.996, 0.994, 0.997, 0.998, 0.999, 0.996, 0.999]],
    [85, [1.002, 1.0, 1.001, 1.0, 0.997, 1.0, 1.0, 1.001, 0.999, 1.001]],
    [90, [1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0]],
    [95, [1.001, 0.999, 1.0, 1.0, 0.999, 1.001, 1.003, 1.0, 0.999, 0.998]],
    [100, [1.0, 0.999, 0.999, 0.998, 0.995, 0.998, 0.998, 0.999, 0.999, 1.002]],
    [105, [1.002, 0.997, 0.997, 0.996, 0.995, 0.997, 0.996, 0.997, 0.997, 0.998]],
    [110, [0.993, 0.993, 0.994, 0.993, 0.991, 0.992, 0.994, 0.995, 0.995, 0.997]],
    [115, [0.991, 0.989, 0.989, 0.988, 0.986, 0.99, 0.991, 0.991, 0.991, 0.994]],
    [120, [0.987, 0.983, 0.984, 0.984, 0.98, 0.986, 0.987, 0.987, 0.986, 0.989]],
    [125, [0.978, 0.977, 0.979, 0.979, 0.978, 0.979, 0.98, 0.982, 0.979, 0.986]],
    [130, [0.971, 0.969, 0.97, 0.969, 0.969, 0.973, 0.975, 0.975, 0.975, 0.978]],
    [135, [0.961, 0.958, 0.96, 0.96, 0.959, 0.964, 0.968, 0.969, 0.968, 0.973]],
    [140, [0.948, 0.944, 0.947, 0.948, 0.948, 0.953, 0.957, 0.96, 0.96, 0.964]],
    [145, [0.927, 0.926, 0.931, 0.934, 0.934, 0.942, 0.947, 0.95, 0.949, 0.956]],
    [150, [0.903, 0.906, 0.911, 0.914, 0.915, 0.925, 0.93, 0.934, 0.939, 0.944]],
    [155, [0.874, 0.878, 0.884, 0.888, 0.893, 0.904, 0.912, 0.92, 0.924, 0.931]],
    [160, [0.834, 0.84, 0.849, 0.857, 0.861, 0.879, 0.89, 0.899, 0.904, 0.914]],
    [165, [0.779, 0.791, 0.803, 0.815, 0.824, 0.845, 0.862, 0.874, 0.883, 0.896]],
    [168, [0.74, 0.754, 0.769, 0.782, 0.791, 0.821, 0.841, 0.857, 0.868, 0.884]],
    [170, [0.711, 0.725, 0.743, 0.759, 0.772, 0.803, 0.825, 0.842, 0.857, 0.876]],
    [173, [0.657, 0.678, 0.699, 0.717, 0.734, 0.772, 0.8, 0.821, 0.836, 0.86]],
    [175, [0.621, 0.646, 0.671, 0.692, 0.711, 0.753, 0.782, 0.808, 0.824, 0.85]],
    [177, [0.588, 0.616, 0.642, 0.668, 0.688, 0.733, 0.767, 0.793, 0.813, 0.842]],
    [178, [0.579, 0.603, 0.63, 0.654, 0.676, 0.725, 0.761, 0.788, 0.808, 0.838]],
    [179, [0.579, 0.595, 0.621, 0.645, 0.669, 0.718, 0.755, 0.785, 0.804, 0.836]],
    [180, [0.579, 0.592, 0.618, 0.64, 0.661, 0.711, 0.746, 0.779, 0.797, 0.83]]];
  function f192(r, thDeg) {
    if (!Number.isFinite(r) || !Number.isFinite(thDeg) || r <= 0 || thDeg < 0 || thDeg > 180) return NaN;
    // Boundary holding is an explicit teaching approximation outside 1–20 cm, not published data there.
    const rr = Math.max(1, Math.min(20, r));
    let j = 0; while (j < F192R.length - 2 && F192R[j + 1] < rr) j++;
    let k = 0; while (k < F192.length - 2 && F192[k + 1][0] < thDeg) k++;
    const fr = (rr - F192R[j]) / (F192R[j + 1] - F192R[j]);
    const ft = (thDeg - F192[k][0]) / (F192[k + 1][0] - F192[k][0]);
    const v = i => F192[i][1][j] + fr * (F192[i][1][j + 1] - F192[i][1][j]);
    return v(k) + ft * (v(k + 1) - v(k));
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
  // Neighbouring dwells: pairs [i, j] of one catheter that lie next to each other.
  function neighbours(dwells) {
    const gap = (a, b) => (a.ch === b.ch ? Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) : Infinity), P = [];
    const near = dwells.map((d, i) => dwells.reduce((m, e, j) => (j === i ? m : Math.min(m, gap(d, e))), Infinity));
    for (let i = 0; i < dwells.length; i++) for (let j = i + 1; j < dwells.length; j++) { const g = gap(dwells[i], dwells[j]); if (isFinite(g) && g < 1.2 * Math.min(near[i], near[j])) P.push([i, j]); }
    return P;
  }
  // Dwell times (s) that best reproduce the doses wanted at points. points: [{ x, y, z, dose (cGy), w (weight, optional) }].
  // What is made small: the mean squared relative deviation of the dose, plus SMOOTH times the sum of the squared differences between the times
  // of neighbours, in units of the equal time that gives the points their dose on average. The sum of squares is the one of Van der Laarse and
  // Prins (1994); Balvert et al. (2016), Eq. 3, set an upper limit to it, here it is a penalty with a weight chosen for this program. Being a
  // sum, it holds a short train no harder than a long one. Without it a fit leaves most dwells of a catheter at zero.
  // smooth (optional) replaces the weight; 0 is the bare fit.
  const SMOOTH = 0.002;
  function optimise(src, dwells, SK, points, smooth) {
    const pts = points.map(p => [p.x, p.y, p.z || 0]), M = doseMatrix(src, dwells, SK, pts), s = smooth === undefined ? SMOOTH : smooth;
    const wt = points.map(p => (p.w === undefined ? 1 : p.w)), W = wt.reduce((a, v) => a + v, 0);
    const A = M.map((row, i) => { const w = Math.sqrt(wt[i] / W); return row.map(v => v * w / Math.max(points[i].dose, 1e-9)); });
    const b = wt.map(w => Math.sqrt(w / W));                                          // relative deviations are what is minimised
    const pairs = s > 0 ? neighbours(dwells) : [];
    if (pairs.length) {
      const perSecond = A.reduce((a, row, i) => a + b[i] * row.reduce((q, v) => q + v, 0), 0), k = Math.sqrt(s) * perSecond;
      for (const [i, j] of pairs) { const row = new Array(dwells.length).fill(0); row[i] = k; row[j] = -k; A.push(row); b.push(0); }
    }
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
    GP: GP, GL: GL, beta: beta, gFit1: gFit1, gFit2: gFit2, interp: interp, interpLog: interpLog, f192: f192, fModel: fModel, makeSource: makeSource, dwellGeom: dwellGeom,
    superpose: superpose, doseMatrix: doseMatrix, nnls: nnls, solve: solve, optimise: optimise, SMOOTH: SMOOTH, geometricWeights: geometricWeights, contour: contour,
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
    sf: { path: 15, speed: 30, away: 100, sk: 40000, wk: 20, occ: 1, limit: 20, d: 300, mat: 'concrete', t: 120, step: 0, log: [], recovered: false } };
  function loadState() {
    const s = BL.store.get(SKEY, {}), o = JSON.parse(JSON.stringify(DEF));
    // a saved value that is null where the page needs one is left out
    for (const k of Object.keys(s)) {
      const v = s[k], d = o[k];
      if (d && typeof d === 'object') { if (v && typeof v === 'object' && !Array.isArray(v)) for (const q of Object.keys(v)) { if (v[q] !== null || d[q] === null) d[q] = v[q]; } } else if (v !== null && typeof v === typeof d) o[k] = v;
    }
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
    const F = o.useF === false ? null : (cons ? f125 : id === 'ir192' ? f192 : fModel(kind));
    const src = makeSource({ id: id, name: s.name, L: L, lambda: s.lambda, g: g, gForm: gForm, gP: gP, phi: phi, F: F, gNote: note, fNote: F ? (cons ? 'F from TG-43U1 Table V' : id === 'ir192' ? 'F from CLRP 2008 microSelectron-v2, 1–20 cm; nearest boundary held outside this range (unvalidated)' : 'F is an illustrative shape, not a published table' + (cons103 ? '; the point form uses phi_an from TG-43U1 Table X' : '')) : 'F = 1' });
    srcCache[key] = src; return src;
  }

  const U = () => BL.ui;
  function num(id, label, value, unit, step, onChange, o) {
    o = o || {};
    const st = step === 'any' || !(step > 0) ? Math.max(0.1, Math.pow(10, Math.floor(Math.log10(Math.abs(value) || 1)) - 1)) : step;
    return U().number({ id: id, label: label, value: value, unit: unit || null, step: st, min: o.min, max: o.max, onChange: onChange });
  }
  // a choice with its name: the name belongs to the group of buttons and is read out with it
  const segL = (id, label, items, cur, onPick) => U().seg({ id: id, label: label, items: items, value: cur, onChange: onPick });
  const cardL = (title, ...kids) => U().panel(title, kids, { span: 'all' });
  const para = (t, c) => h('p', { class: c || 'prose', text: t });
  const limits = t => U().callout('note', t, { title: 'Limits' });
  let STATE = null; const save = () => BL.store.set(SKEY, STATE);
  const nucSeg = (id, label, st, pick, list) => segL(id, label, (list || SRC_ORDER).map(k => [k, SRC[k].short]), st.nuc, v => { st.nuc = v; save(); pick(); });
  // a table: heads are texts or [text, unit]; the first column names the row, the others are numbers unless o.text lists their places
  function tableU(id, caption, heads, rows, o) {
    o = o || {};
    return U().table(Object.assign({ id: id, caption: caption, showCaption: true, rows: rows,
      columns: heads.map((c, i) => ({ label: Array.isArray(c) ? c[0] : c, unit: Array.isArray(c) ? c[1] : null, num: i > 0 && !(o.text && o.text.indexOf(i) >= 0), rowHeader: i === 0 })) }, o));
  }
  const put = (box, ...kids) => { BL.clear(box); for (const k of kids) if (k) box.appendChild(k); return box; };
  // a symbol in a read-out's name keeps its case where the strip sets names in capitals: g_L is not G_L
  const SYMBOLS = /(G_L ÷ G_L\(r₀, θ₀\)|G_L\(r, θ\)|g_L\(r\)|F\(r, θ\)|1\/r²|S_K Λ|S_K|k_TP)/;
  const named = t => h('span', null, t.split(SYMBOLS).filter(Boolean).map(p => (SYMBOLS.test(p) ? h('span', { class: 'sym', text: p }) : p)));
  // a change in per cent: what rounds to nothing has no sign
  const pct1 = v => fix(100 * v, 1).replace(/^[-−](?=0\.0$)/, '') + '%';
  // segments of a contour joined end to end, so that a dashed line runs on from one to the next
  function joined(segs) {
    const key = p => p[0].toFixed(5) + ' ' + p[1].toFixed(5), ends = new Map(), used = new Set(), out = [];
    segs.forEach((q, i) => { for (const k of [key([q[0], q[1]]), key([q[2], q[3]])]) { if (!ends.has(k)) ends.set(k, []); ends.get(k).push(i); } });
    segs.forEach((q, i) => {
      if (used.has(i)) return;
      used.add(i); const line = [[q[0], q[1]], [q[2], q[3]]];
      for (const last of [true, false]) for (;;) {
        const k = key(last ? line[line.length - 1] : line[0]), j = ends.get(k).find(n => !used.has(n)); if (j === undefined) break;
        used.add(j); const a = [segs[j][0], segs[j][1]], b = [segs[j][2], segs[j][3]], next = key(a) === k ? b : a; if (last) line.push(next); else line.unshift(next);
      }
      out.push(line);
    });
    return out;
  }
  const markOf = (name, x, y) => ({ name: name, color: '--s3', markers: 'circle', width: 0, pts: [[x, y]] });
  // Where the parts of a page go: its picture on the stage, its controls in the dock, its numbers in the strip (the first one
  // leads), the rest under them. What a page must let go of when it is left goes to leave().
  function placesOf(wb) {
    const offs = []; let tiles = [], key = '';
    return {
      wb: wb,
      leave: fn => offs.push(fn),
      off: () => { for (const f of offs.splice(0).concat(() => wb.panes(null))) { try { f(); } catch (e) { console.error(e); } } },
      dock: (title, kids, o) => { const g = U().group(title, kids, o); wb.rail.appendChild(g); return g; },
      tool: b => wb.own(b),
      primary: b => { wb.own(b); wb.primary(b); return b; },
      panel: (title, kids) => { wb.panels.appendChild(cardL(title, ...kids)); },
      limits: t => { wb.panels.appendChild(limits(t)); },
      curve: o => { const el = h('div'), c = new BL.Chart(el, o || { aspect: 0.5, fill: true }); offs.push(() => c.destroy()); return { el: el, chart: c }; },
      picture: el => { wb.stage.appendChild(el); },
      // rows of { id, label, value, unit, sub, state, stateLabel }: the same tiles are updated while their ids stay the same
      read: rows => {
        const k = rows.map(r => r.id + r.label).join('|');
        if (k !== key) { key = k; tiles = rows.map(r => U().tile({ id: r.id, label: named(r.label) })); wb.strip.set(tiles, { lead: 0 }); }
        rows.forEach((r, i) => tiles[i].update({ value: r.value, unit: r.unit || '', sub: r.sub || '', state: r.state || '', stateLabel: r.stateLabel || '' }));
      },
    };
  }

  // =====================================================================================================
  // 4. Tab: sources, decay and exchange
  // =====================================================================================================
  function sourcesTab(at) {
    const st = STATE.src, hv = {};
    for (const id of SRC_ORDER) { try { hv[id] = hvlLead(LINES[id]); } catch (e) { hv[id] = NaN; } }
    const rows = SRC_ORDER.map(id => { const s = SRC[id]; return [s.name + ' (' + s.role + ')', unitT(s), s.eRead, fix(s.gamma, 4), s.typicalSk, hv[id] >= 0.1 ? fix(hv[id] * 10, 1) + ' mm' : fix(hv[id] * 10, 3) + ' mm', fix(s.lambda, 3)]; });
    const cv = at.curve(), actOut = h('p', { class: 'small', id: 'br-actout' });
    at.picture(cv.el);
    function draw() {
      const s = SRC[st.nuc], f = decayFactor(st.days, s.T), Snow = st.s0 * f, tnew = timeScale(st.t0, st.s0, Snow);
      at.read([
        { id: 'br-snow', label: 'Strength today', value: sig(Snow, 4), unit: 'U', sub: 'from ' + sig(st.s0, 4) + ' U at calibration' },
        { id: 'br-frac', label: 'Fraction left', value: fix(100 * f, 2), unit: '%', sub: 'after ' + sig(st.days, 4) + ' d' },
        { id: 'br-tnew', label: 'Time, same dose', value: fix(tnew, 1), unit: 's', sub: 'planned: ' + sig(st.t0, 4) + ' s' },
        { id: 'br-tchange', label: 'Change in time', value: fix(100 * (tnew / st.t0 - 1), 1), unit: '%', sub: 'against the plan' },
        { id: 'br-half', label: 'Half-life', value: unitT(s), sub: s.short },
        { id: 'br-eqact', label: 'Equivalent activity', value: fix(skToActivity(Snow, s.gamma) / 1000, 2), unit: 'GBq', sub: 'today, typical Γ' }]);
      actOut.textContent = fix(st.act, 1) + ' GBq of ' + s.short + ' is about ' + sig(activityToSK(st.act * 1000, s.gamma), 4) + ' U (' + fix(st.act / 37, 2) + ' Ci), using the typical constant ' + fix(s.gamma, 4) + ' µGy m² MBq⁻¹ h⁻¹.';
      const span = Math.min(4 * s.T, 3 * 365.25), pts = []; for (let i = 0; i <= 60; i++) { const t = span * i / 60; pts.push([t, 100 * decayFactor(t, s.T)]); }
      cv.chart.set({ x: { label: 'days since calibration', name: 'time', unit: 'd', min: 0 }, y: { label: 'source strength, % of calibration', unit: '%', min: 0, max: 100 }, series: [{ name: s.short + ' decay', color: '--s1', pts: pts }], marks: [{ x: Math.min(st.days, span), label: 'today' }], label: 'Radioactive decay of the source strength' });
    }
    const s0 = num('br-s0', 'Strength at calibration', st.s0, 'U', 'any', v => { st.s0 = v; save(); draw(); }, { min: 0 });
    at.dock('Source and time', [
      nucSeg('br-nuc', 'Nuclide', st, () => { st.s0 = SRC[st.nuc].sk; save(); s0.set(st.s0); draw(); }), s0,
      num('br-days', 'Days since calibration', st.days, 'd', 1, v => { st.days = v; save(); draw(); }, { min: 0 }),
      num('br-t0', 'Planned time at calibration', st.t0, 's', 1, v => { st.t0 = v; save(); draw(); }, { min: 0.001 })]);
    at.dock('Activity to strength', [num('br-act', 'Activity', st.act, 'GBq', 1, v => { st.act = v; save(); draw(); }, { min: 0 }), actOut], { collapsible: true });
    const tnewNow = () => timeScale(st.t0, st.s0, st.s0 * decayFactor(st.days, SRC[st.nuc].T));
    const pcSrc = W3.predict({ id: 'br-pred-time', prompt: 'With the source as it is today (see Days since calibration), how long must the dwell now run to give the planned dose?', unit: 's', relative: true, tolerance: 0.1, format: v => fix(v, 1) },
      tnewNow, (v, a) => { const m = W3.miss(v, a); W3.step('brachy-source-exchange', 1); W3.done('brachy-source-exchange', { stars: 1 + (m <= 0.1 ? 1 : 0) + (m <= 0.03 ? 1 : 0), value: a, unit: 's' }); });
    if (pcSrc) at.wb.predictSlot(pcSrc);
    at.panel('Decay and source exchange', [
      para('Strength falls as 2 raised to minus (time ÷ half-life). A plan made for one strength is rescaled to another by the ratio of the strengths: the dose is rate times time, so the new time is the planned time × planned strength ÷ strength today.'),
      h('p', { class: 'small muted', text: 'Worked example: an iridium-192 source of 40 000 U that is 74 days old has lost about half its strength, so every dwell time must roughly double (300 s becomes about 600 s). This is why an afterloader needs a new source about every three months.' })]);
    at.panel('The five sources', [
      tableU('br-sources', 'Half-life, energy, strength and shielding of the five sources', ['Source', 'Half-life', 'Mean photon energy', ['Air-kerma rate constant (seed values from TG-43U1; others approximate)', 'µGy m² MBq⁻¹ h⁻¹'], 'Typical strength S_K', 'Lead half-value layer (computed)', ['Dose-rate constant Λ', 'cGy h⁻¹ U⁻¹']], rows, { text: [2, 4] }),
      h('p', { class: 'small muted', html: '<b>Sources</b>: mean photon energies of the spectrum leaving an encapsulated source, and consensus dose-rate constants, from Safigholi et al. (2020, low-energy sources, arXiv:2005.02842; 2023, high-energy sources, arXiv:2212.03948). A Λ value belongs to one source model (the iridium-192 value to a microSelectron-v2 type, the iodine-125 and palladium-103 values to one seed each). Half-lives of Ir-192 (73.827 d), Co-60 (5.2711 a) and Cs-137 (30.018 a) are from the LNHB/CEA recommended-data tables; those of I-125 (59.40 d) and Pd-103 (16.991 d), and the air-kerma rate constants of the two seeds (0.0355 and 0.0361 µGy m² MBq⁻¹ h⁻¹, 5 keV cutoff, Table XIII), are from TG-43U1. Table XIII prints the unit of the two constants as per Bq; per MBq is the unit that fits, by arithmetic: Appendix E of the same report gives S<sub>K</sub> per unit apparent activity as 1.270 (iodine-125) and 1.293 (palladium-103) µGy m² h⁻¹ per mCi, which is 0.0343 and 0.0349 per MBq, within 4% of the two constants, whereas per Bq would be a million times larger; the typical iridium-192 pair on this page, 4 × 10⁴ U from 370 GBq, is likewise 0.108 per MBq. <b>typical</b>: the air-kerma rate constants of Co-60 and Cs-137 and all typical strengths are approximate teaching values; use the source certificate for a real source. The constant of Ir-192, 0.109 µGy m² MBq⁻¹ h⁻¹, is that of a bare point source: 109.1 per GBq in Ninkovic and Adrovic 2012 (Gamma Radiation, InTech, table 1, photons above 20 keV); the platinum or steel round a real source takes some of it away. <b>computed</b>: narrow-beam half-value layer in lead from the NIST attenuation data inside this program, weighting the photon lines of the nuclide (approximate line lists); broad-beam values are larger.' }),
      h('p', { class: 'small muted', text: 'S_K is the air-kerma strength, in U = µGy m² h⁻¹ = cGy cm² h⁻¹. For low-energy seeds the ratio of S_K to apparent activity depends on the seed model, so the constant above is only a rough guide.' })]);
    at.limits('Half-lives are from the LNHB and TG-43U1 tables; the air-kerma rate constants of the iridium, cobalt and caesium sources are typical values. The calculator is exact for the numbers you enter and is only as good as they are. Real source certificates give S_K with a reference date and time: always use the certificate.');
    draw();
    at.wb.trace({ chart: cv.chart });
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
    S.text('P', pp[0] + 9, pp[1] - 7, { size: 13, weight: 600 }); const px = U().px;
    // near the long axis the letters need room: the name of the axis goes to its other end, and r goes when θ stands there
    const rx = (o[0] + pp[0]) / 2 + 8, ry = (o[1] + pp[1]) / 2 - 6, tx = o[0] + 12, ty = o[1] - 36;
    if (Math.abs(rx - tx) > px(14) || Math.abs(ry - ty) > px(18)) S.text('r', rx, ry, { color: BL.css('--ss1') });
    S.text('θ', tx, ty, { color: BL.css('--ss1'), size: 13 });
    S.text('long axis (z)', top[0] + 8, g.th < 25 ? S.toScreen(0, -ex * 0.62)[1] : S.toScreen(0, ex)[1] + px(12), { color: dim });
    S.text('transverse axis', S.toScreen(ex * 1.3, 0)[0] - 4, o[1] + px(16), { color: dim, align: 'right' });
    const lt = 'L = ' + fix(L, 2) + ' cm', left = o[0] - 16 > px(7.5 * lt.length);
    S.text(lt, left ? o[0] - 10 : o[0] + 10, bot[1] + px(18), { color: ink, mono: true, align: left ? 'right' : 'left' });
    S.scaleBar({ x: 12, y: S.h - 16 });
  }
  function tg43Tab(at) {
    const st = STATE.t43;
    const cv = h('canvas', { id: 'br-geom' }), gs = { L: 0.36, r: 1, th: 90, ex: 2 };
    const geo = U().stage(cv, { world: { x0: -1, x1: 4, y0: -2, y1: 2 }, yUp: true, aspect: 1.4, minH: 200, label: 'Geometry of the TG-43 line source: active length, point P, distance r and angle θ', keys: 'Plus and minus zoom, 0 fits the picture.',
      describe: () => 'The point P is ' + fix(gs.r, 2) + ' cm from the source centre at ' + fix(gs.th, 1) + ' degrees to its long axis; the active length is ' + fix(gs.L, 2) + ' cm. The length is to scale, the width is schematic.', draw: (c, S) => geomDraw(c, S, gs) });
    at.leave(() => geo.destroy());
    const cg = at.curve({ aspect: 0.5 }), cG = at.curve({ aspect: 0.5 }), cF = at.curve({ aspect: 0.5 }), cD = at.curve({ aspect: 0.5, maxH: 300, minH: 190 });
    const nameG = () => (st.nuc === 'ir192' && st.gsrc === 'pub' ? 'published fit' : st.nuc === 'i125' && st.gsrc === 'pub' ? 'TG-43U1 data' : 'computed here');
    function draw() {
      const s = SRC[st.nuc], L = st.L > 0 ? st.L : s.L, m = model(st.nuc, { gsrc: st.gsrc, useF: st.useF, L: L });
      const r = st.r, th = st.th, SK = s.sk, gl = GL(r, th, L), glr = gl / GL(1, 90, L), gg = m.g(r), F = m.F(r, th), rate = m.rate(SK, r, th);
      at.read([
        { id: 'br-rate', label: 'Dose rate', value: sig(rate, 5), unit: 'cGy/h', sub: 'at P, for S_K = ' + sig(SK, 3) + ' U' },
        { id: 'br-gl', label: 'G_L(r, θ)', value: sig(gl, 5), unit: 'cm⁻²', sub: 'line-source geometry' },
        { id: 'br-gp', label: '1/r², point source', value: sig(GP(r), 5), unit: 'cm⁻²', sub: 'for comparison' },
        { id: 'br-glr', label: 'G_L ÷ G_L(r₀, θ₀)', value: sig(glr, 5), sub: 'relative to r₀, θ₀' },
        { id: 'br-g', label: 'g_L(r)', value: sig(gg, 4), sub: 'attenuation and scatter' },
        { id: 'br-f', label: 'F(r, θ)', value: sig(F, 4), sub: !st.useF ? 'set to 1' : st.nuc === 'i125' ? 'TG-43U1 table' : 'CLRP 2008 table' },
        { id: 'br-ref', label: 'Reference-point rate S_K Λ', value: sig(SK * s.lambda, 5), unit: 'cGy/h', sub: 'at 1 cm and 90°' }]);
      gs.L = L; gs.r = r; gs.th = th; gs.ex = Math.max(r, L) * 1.35; geo.setWorld({ x0: -gs.ex * 0.3, x1: gs.ex * 1.45, y0: -gs.ex, y1: gs.ex }); geo.say();
      at.wb.status('β = ' + fix(beta(r, th, L) / D2R, 2) + '°, the angle L subtends at P; r = ' + fix(r, 2) + ' cm, θ = ' + fix(th, 1) + '°. Length to scale, width schematic.');
      const rs = []; for (let i = 0; i <= 60; i++) rs.push(0.2 + 12 * Math.pow(i / 60, 1.6));
      const look = i => ({ color: ['--s1', '--s4', '--s3'][i], dash: [null, [5, 3], [2, 3]][i] });
      cG.chart.set({ x: { label: 'distance r, cm', name: 'r', unit: 'cm', min: 0 }, y: { label: 'G_L × r² (1 for a point source)', min: 0 }, label: 'Line-source geometry function times r squared', legendAlways: true,
        series: [0, 45, 90].map((a, i) => Object.assign({ name: 'θ = ' + a + '°', pts: rs.filter(x => a !== 0 || x > L / 2 + 0.05).map(x => [x, GL(x, a, L) * x * x]) }, look(i))) });
      const sers = [{ name: nameG(), color: '--s1', pts: rs.map(x => [x, m.g(x)]) }];
      // the engine's curve is a point-source g_P: draw it in the line form, like the published curve beside it
      if (st.gsrc === 'pub' && dataMC(st.nuc)) { const mm = model(st.nuc, { gsrc: 'mc', useF: false, L: L }); sers.push({ name: 'computed here', color: '--s4', dash: [5, 3], pts: dataMC(st.nuc).r.map(x => [x, mm.g(x)]) }); }
      sers.push(markOf('point P', r, gg));
      cg.chart.set({ x: { label: 'distance r, cm', name: 'r', unit: 'cm', min: 0 }, y: { label: 'radial dose function g_L(r)', min: 0 }, series: sers, legendAlways: true, label: 'Radial dose function' });
      const ths = []; for (let a = 0; a <= 180; a += 3) ths.push(a);
      cF.chart.set({ x: { label: 'angle θ from the long axis, degrees', name: 'θ', unit: '°', min: 0, max: 180 }, y: { label: 'anisotropy function F(r, θ)', min: 0, max: 1.1 }, label: st.nuc === 'i125' ? 'Anisotropy function (TG-43U1 consensus data)' : 'Anisotropy function (CLRP 2008 microSelectron-v2)', legendAlways: true,
        series: [1, 2, 5].map((x, i) => Object.assign({ name: 'r = ' + x + ' cm', pts: ths.map(a => [a, m.F(x, a)]) }, look(i))) });
      cD.chart.set({ x: { label: 'distance r, cm', name: 'r', unit: 'cm', min: 0 }, y: { label: 'dose rate, cGy/h (log scale)', log: true, decades: 4 }, label: 'Dose rate against distance', legendAlways: true,
        series: [[90, 'transverse axis, θ = 90°', '--s1', null], [0, 'long axis, θ = 0°', '--s2', [5, 3]]].map(a => ({ name: a[1], color: a[2], dash: a[3], pts: rs.filter(x => x > L / 2 + 0.05 && x >= 0.3).map(x => [x, Math.max(m.rate(SK, x, a[0]), 1e-3)]) })) });
    }
    const g1 = at.dock('Source and point', []), g2 = at.dock('Which data', [], { collapsible: true });
    const nameF = () => (st.nuc === 'i125' ? 'Anisotropy F (TG-43U1 table)' : 'Anisotropy F (CLRP table)');
    const len = num('br-L', 'Active length L (0 = source default)', st.L, 'cm', 0.05, v => { st.L = v; save(); draw(); }, { min: 0, max: 10 });
    const useF = U().toggle({ id: 'br-usef', label: nameF(), value: st.useF, onChange: v => { st.useF = v; save(); draw(); } });
    put(g1.body,
        nucSeg('br-t43-nuc', 'Source', st, () => { st.L = 0; save(); len.set(0); useF.querySelector('.ui-toggle-text').textContent = nameF(); draw(); }, ['ir192', 'i125']),
        num('br-r', 'Distance r', st.r, 'cm', 0.1, v => { st.r = v; save(); draw(); }, { min: 0.1, max: 30 }),
        num('br-th', 'Angle θ', st.th, '°', 5, v => { st.th = v; save(); draw(); }, { min: 0, max: 180 }),
        len);
    put(g2.body, segL('br-gsrc', 'Radial dose function', [['pub', 'Published fit'], ['mc', 'Computed here']], st.gsrc, v => { st.gsrc = v; save(); draw(); }), useF);
    at.panel('The two-dimensional formalism', [
      h('p', { class: 'prose', html: 'Dose rate to water at P(r, θ): <b>Ḋ = S<sub>K</sub> Λ [G<sub>L</sub>(r, θ) ÷ G<sub>L</sub>(r<sub>0</sub>, θ<sub>0</sub>)] g<sub>L</sub>(r) F(r, θ)</b>, with the reference point r<sub>0</sub> = 1 cm, θ<sub>0</sub> = 90° on the transverse axis. S<sub>K</sub> is the air-kerma strength (U), Λ the dose-rate constant (cGy h⁻¹ U⁻¹) of the source model, G<sub>L</sub> the line-source geometry function, g<sub>L</sub> the radial dose function (everything that is not geometry: attenuation and scatter in water) and F the anisotropy function (the angular dependence at fixed r, caused by the structure of the source). The geometry function is pure geometry: G<sub>L</sub> = β ÷ (L r sin θ) off the long axis, with β the angle that the active length L subtends at P, and 1 ÷ (r² − L²/4) on the long axis. Far from the source it tends to the point-source function 1/r².' })]);
    at.panel('Dose rate against distance', [cD.el]);
    at.panel('Where each factor comes from here', [
      h('ul', { class: 'prose small' },
        h('li', { html: '<b>Iridium-192, matched to published microSelectron-v2 data.</b> Active core 0.36 cm (the published core of one source type); Λ = 1.109 cGy h⁻¹ U⁻¹ (Taylor and Rogers, CLRP 2008); g<sub>L</sub> is the published fit by Taylor and Rogers (CLRP database page, 2008), valid from 0.2 to 20 cm. The program is not affiliated with or endorsed by the source manufacturer; these are published research data. This program\'s own Monte Carlo curve is drawn beside it; they agree within about 2% to 8 cm and within about 6% at 10 to 15 cm (finite bench and statistics).' }),
        h('li', { html: '<b>Iodine-125 seed.</b> Consensus data for the model in TG-43U1 (Rivard et al. 2004): Λ = 0.965 cGy h⁻¹ U⁻¹ (Table I), active length 3.0 mm, g<sub>L</sub>(r) from Table II (0.1 to 10 cm) and F(r, θ) from Table V (r = 0.5 to 5 cm, outside which the nearest radius is used). The own Monte Carlo curve of this program is drawn beside the consensus table. It agrees to 2% at 2 cm and 4% at 3 cm but falls below the consensus data further out (about 10% low at 4 to 5 cm, 14% at 6 cm, 22% at 8 cm and 26% at 10 cm, comparing point-source forms), because the curves were computed with the engine before 14 December 2026 (coherent scattering booked as absorption, which removes scattered photons). The iodine-125 and palladium-103 curves are the tables computed before 14 December 2026: with the current engine the bare photon lines of iodine-125 read above the consensus (about 1.15 times at 3 cm and 1.5 times at 10 cm), because the engine has free electrons and the source has no silver X-rays from the seed. With both in, the engine is within 6 % of the consensus from 1.5 to 10 cm; at 10 cm most of what remains comes from the simplified angles of coherent scattering. Palladium-103 is still open from 3 to 10 cm: with the spectrum of its seed the engine reads 8 to 18 % high from 3 to 7 cm (at 5 to 7 cm about half of it comes from the same angles), and at 10 cm it comes near the consensus only because of these angles. So the earlier tables are kept for now (D-19). Use the consensus table for the dose; the computed curve shows what the engine can and cannot do.' }),
        h('li', { html: '<b>Palladium-103 seed</b> (dose calculator and permanent implants). Consensus data for one seed model (Theragenics 200) in TG-43U1: Λ = 0.686 cGy h⁻¹ U⁻¹ (Table I), active length 4.23 mm, g<sub>L</sub> and g<sub>P</sub> from Table III (0.1 to 10 cm) and the 1D anisotropy factor φ<sub>an</sub> from Table X. This program\'s own Monte Carlo curve for palladium-103 is not used for dose: against the consensus g<sub>P</sub> it is 14% high at 0.5 cm, 5% low at 2 cm, 11% low at 3 cm and 24% low at 5 cm. It was computed before 14 December 2026, when coherent scattering was booked as absorption, which removes scattered photons; what the current engine gives is described under iodine-125 (D-19).' }),
        h('li', { html: '<b>Anisotropy.</b> For the iodine-125 seed F is the consensus table (bilinear interpolation, symmetric about 90°). For iridium-192 F is the CLRP 2008 microSelectron-v2 table with bilinear interpolation over 1–20 cm and 0–180°. The positive dwell axis points towards the tip (0°), with the cable at 180°; the two ends differ. The complete-angle columns start at 1 cm. Below 1 cm and beyond 20 cm the nearest boundary is held as an unvalidated teaching approximation. Palladium-103 F remains illustrative. For palladium-103 the point-source form uses the published φ<sub>an</sub>. The engine cannot compute F, because its 2D slice cannot hold a source axis in the plane.' }))]);
    at.limits('The radial dose functions are for a source in unbounded water. TG-43 does not model the applicator, shields, air or the edge of the patient: see the Beyond TG-43 tab.');
    draw();
    const P = at.wb.panes([{ id: 'geom', title: 'Geometry', el: cv, min: 340 }, { id: 'g', title: 'Radial function', el: cg.el, min: 340 }, { id: 'gl', title: 'Geometry function', el: cG.el, min: 340 }, { id: 'f', title: 'Anisotropy', el: cF.el, min: 340 }], { layout: 'two' });
    paneTools(P, 0, geo.tools('br-geom'));
    at.wb.trace({ chart: cg.chart });
  }

  // =====================================================================================================
  // 6. Tab: dose calculator
  // =====================================================================================================
  function doseTab(at) {
    const st = STATE.dose, t1 = h('div'), t2 = h('div'), t3 = h('div'), cv = at.curve();
    at.picture(cv.el);
    function draw() {
      const s = SRC[st.nuc], L = st.L > 0 ? st.L : s.L, m = model(st.nuc, { gsrc: 'pub', useF: st.useF, L: L }), SK = st.dsk;
      const z = st.al, y = Math.max(st.aw, 0.05), r = Math.hypot(z, y), th = Math.atan2(y, z) / D2R, rate = m.rate(SK, r, th), rp = m.ratePoint(SK, r), D = rate * st.dtime / 3600;
      at.read([
        { id: 'br-d-rate', label: 'Dose rate', value: sig(rate, 4), unit: 'cGy/h', sub: 'line source' },
        { id: 'br-d-dose', label: 'Dose in the time', value: sig(D, 4), unit: 'cGy', sub: 'in ' + sig(st.dtime, 4) + ' s' },
        { id: 'br-d-pos', label: 'Distance r', value: fix(r, 2), unit: 'cm', sub: 'at θ = ' + fix(th, 1) + '° to the axis' },
        { id: 'br-d-pt', label: 'Point-source rate', value: sig(rp, 4), unit: 'cGy/h', sub: '1/r², g_P and φan' },
        { id: 'br-d-err', label: 'Point-source error', value: fix(100 * (rp / rate - 1), 2), unit: '%', sub: 'against the line source' }]);
      const aw = [0.5, 1, 2, 3, 5, 10], al = [0, 1, 2, 3, 5];
      put(t1, tableU('br-d-map', 'Dose rate, cGy/h, along and away', ['along \\ away, cm'].concat(aw.map(a => a + '')), al.map(a => [a + ''].concat(aw.map(w => sig(m.rate(SK, Math.hypot(a, w), Math.atan2(w, a) / D2R), 3)))), { stack: false }));
      const rr = [0.25, 0.5, 1, 2, 5, 10], tt = [0, 15, 30, 60, 90];
      put(t2, tableU('br-d-errs', 'Point-source approximation: error against the line source', ['r, cm \\ θ'].concat(tt.map(a => a + '°')), rr.map(x => [x + ''].concat(tt.map(a => { if (x <= L / 2 + 0.02 && a < 5) return '–'; const q = m.rate(SK, x, a); return fix(100 * (m.ratePoint(SK, x) / q - 1), 1) + '%'; }))), { stack: false }));
      const base = m.rate(SK, 1, 90);
      put(t3, tableU('br-d-isl', 'Inverse-square dominance on the transverse axis', ['Distance, transverse axis', ['Dose rate', 'cGy/h'], 'Relative to 1 cm', '1/r² alone', 'Rate ÷ (1/r² alone)'], [0.5, 1, 2, 3, 5, 10].map(x => { const q = m.rate(SK, x, 90); return [x + ' cm', sig(q, 4), fix(q / base, 4), fix(1 / (x * x), 4), fix(q / base * x * x, 3)]; })));
      const rs = []; for (let i = 0; i <= 50; i++) rs.push(0.3 + 11.7 * Math.pow(i / 50, 1.5));
      cv.chart.set({ x: { label: 'distance r from the source, cm', name: 'r', unit: 'cm', min: 0 }, y: { label: 'dose rate, cGy/h (log scale)', log: true, decades: 4 }, label: 'Dose rate against distance', empty: 'A source with no strength gives no dose.',
        series: [{ name: 'line source, θ = 90°', color: '--s1', pts: rs.map(x => [x, m.rate(SK, x, 90)]) }, { name: 'inverse square only', color: '--s4', dash: [5, 3], pts: rs.map(x => [x, base / (x * x)]) }, markOf('your point', r, rate)], marks: [{ x: r, label: 'your point' }], legendAlways: true });
    }
    const dsk = num('br-d-sk', 'Air-kerma strength', st.dsk, 'U', 'any', v => { st.dsk = v; save(); draw(); }, { min: 0 }), len = num('br-d-L', 'Active length (0 = default)', st.L, 'cm', 0.1, v => { st.L = v; save(); draw(); }, { min: 0, max: 10 });
    at.dock('Source and point', [
      nucSeg('br-d-nuc', 'Source', st, () => { st.dsk = SRC[st.nuc].sk; st.L = 0; save(); dsk.set(st.dsk); len.set(0); draw(); }), dsk,
      num('br-d-al', 'Along the source axis', st.al, 'cm', 0.5, v => { st.al = v; save(); draw(); }),
      num('br-d-aw', 'Away from the axis', st.aw, 'cm', 0.5, v => { st.aw = v; save(); draw(); }, { min: 0.05 }),
      num('br-d-t', 'Time', st.dtime, 's', 10, v => { st.dtime = v; save(); draw(); }, { min: 0 }), len]);
    at.panel('Dose at any point from one source', [
      para('Position is given along and away from the source axis, with the source centre at the origin. The dose rate uses the TG-43 equation of the previous tab, with the published radial dose function for iridium-192, the TG-43U1 consensus data of one seed model each for iodine-125 and palladium-103, and this program\'s computed functions for cobalt-60 and caesium-137. The point-source form (TG-43U1 Eq. 10) uses 1/r² with the point-source radial dose function g_P and the solid-angle-averaged anisotropy φan: the published g_P and φan for the two seeds; for the other sources g_P follows from g_L by the ratio of the two geometry functions, because both describe the same dose on the transverse axis. Pairing 1/r² with the line-source g_L instead mixes the two forms, which TG-43U1 recommends against.'),
      t1, t2, t3]);
    at.wb.panels.appendChild(h('div', { class: 'callout' }, h('p', { class: 'small', html: '<b>What to see.</b> From 1 cm to 10 cm the dose rate falls by a factor of about a hundred because of 1/r² alone; the radial dose function changes it by only about 10% to 20% for iridium-192 (attenuation and build-up nearly cancel at these energies) but by a factor of several for iodine-125 and palladium-103. The point-source form gives the solid-angle-averaged dose: on the transverse axis it differs from the line source by the factor φan alone (here about 3% to 4% for iridium-192 over 1 to 10 cm with the CLRP table, 3% to 6% for the iodine-125 seed and 8% to 15% for the palladium-103 seed beyond 0.5 cm), towards the long axis it misses the dip of the anisotropy function and over-estimates by tens of percent, and within about one active length the angular change of the geometry function alone is tens of percent. That is why the line-source form is used for dose points close to a source, for instance at the surface of a cylinder, and why the point-source form with φan is kept for many seeds of random orientation, as in a permanent implant. Pairing 1/r² with the line-source g_L instead of g_P adds an error of its own: 2% to 4% at 0.5 cm and 10% to 19% at 0.25 cm for these sources.' })));
    at.limits('F is the CLRP 2008 table for iridium-192 over 1–20 cm (nearest boundary held outside, an unvalidated approximation), the TG-43U1 consensus table for iodine-125, and an illustrative shape for the other sources. For palladium-103 the point form uses the published φan of TG-43U1 Table X while the line form uses the illustrative F, so the off-axis columns for that seed compare a published average with an illustrative shape. The point-source table compares two ways of writing the same TG-43 model; it does not show the error of TG-43 itself.');
    draw();
    at.wb.trace({ chart: cv.chart });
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
    S.image(g, U().colormap('dose'), { min: 0, max: 200, alpha: t => Math.min(0.8, t * 1.5) });
    S.isolines(g, LEVELS, { width: L => (L === 100 ? 2.4 : 1.5) });
    // the edge of the target on this plane, dashed over the dose
    if (!res.edge) res.edge = joined(U().contour(Object.assign({}, g, { v: res.pct.map((q, k) => (T.target(v[0] + (k % res.gx) * res.dx, v[2] + Math.floor(k / res.gx) * res.dy) ? 1 : 0)) }), 0.5));
    ctx.save(); ctx.strokeStyle = ink; ctx.lineWidth = 1.2; ctx.setLineDash([4, 4]); ctx.beginPath();
    for (const line of res.edge) line.forEach((q, i) => { const o = S.toScreen(q[0], q[1]); if (i) ctx.lineTo(o[0], o[1]); else ctx.moveTo(o[0], o[1]); });
    ctx.stroke(); ctx.restore();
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
    // isodose labels, the prescription line first: each where its line is farthest from the points and from the labels before it,
    // clear of the applicator where the line leaves it; a picture too small for a label goes without, but the prescription line
    // never does: with no room on the line its label stands beside it on a short leader
    const px = U().px, lw = px(16), taken = T.checks.concat(T.rx, res.timed).map(q => S.toScreen(q.x, q.y)).concat(T.checks.map(q => { const o = S.toScreen(q.x, q.y); return [o[0] + 13, o[1] - 10]; }));
    if (T.kind === 'cylinder') for (const q of [-1, 0, 1]) taken.push(S.toScreen(q, v[2] + 0.9));
    const cyl = T.kind === 'cylinder' && T.arcs && T.arcs.length ? T.arcs[0] : null, within = (x, y) => !!cyl && Math.abs(x) < cyl[2] + 0.1 && y < cyl[1] + cyl[2];
    const outside = (x, y) => x < lw + 4 || x > S.w - px(62) - lw || y < px(12) || y > S.h - px(40), clear = (x, y) => { let near = px(60); for (const t of taken) near = Math.min(near, Math.hypot((x - t[0]) * 0.55, y - t[1])); return near; };
    for (const L of [100].concat(LEVELS.filter(q => q !== 100))) {
      let best = null, room = -1; const line = U().contour(g, L);
      for (const q of line) {
        const o = S.toScreen(q[0], q[1]); if (outside(o[0], o[1])) continue;
        let near = clear(o[0], o[1]);
        near += 6 * (o[0] - S.w / 2) / S.w - (within(q[0], q[1]) ? px(12) : 0); if (near > room) { room = near; best = o; }
      }
      if (L === 100 && room <= px(10)) {
        // outwards from the middle of the line, no farther than the label needs
        let far = -1, from = null; const mid = line.reduce((a, q) => a + S.toScreen(q[0], q[1])[0], 0) / Math.max(1, line.length);
        for (const dx of [2, 3, 4, 5]) if (far < px(16)) for (const q of line) { const o = S.toScreen(q[0], q[1]), x = o[0] + (o[0] < mid ? -dx : dx) * lw; if (outside(x, o[1])) continue; const near = clear(x, o[1]); if (near > far + 1) { far = near; from = o; best = [x, o[1]]; } }
        if (from) { ctx.save(); ctx.strokeStyle = U().isoColor(L); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(from[0], from[1]); ctx.lineTo(best[0], best[1]); ctx.stroke(); ctx.restore(); taken.push([best[0] - lw, best[1]], [best[0] + lw, best[1]], [(from[0] + best[0]) / 2, best[1]]); }
      }
      if (best && (L === 100 || room > px(10))) { S.text(L + '%', best[0], best[1], { size: 11, color: U().isoColor(L), mono: true, align: 'center', baseline: 'middle' }); taken.push(best); }
    }
    if (T.kind === 'cylinder' && T.arcs && T.arcs.length) { const rc = T.arcs[0][2], a = S.toScreen(-rc, v[2] + 0.8), b = S.toScreen(rc, v[2] + 0.8); S.dim(a[0], a[1], b[0], b[1], fix(2 * rc * 10, 0) + ' mm', { offset: 0, labelGap: -10 }); }
    S.colorBar(U().colormap('dose'), { x: S.w - U().px(48), y: U().px(34), h: Math.min(150, S.h - U().px(80)), min: 0, max: 200, ticks: [0, 50, 100, 150, 200] }); S.text('% of Rx', S.w - 6, U().px(20), { align: 'right', color: dim });
    S.scaleBar({ x: 14, y: S.h - 14 });
  }
  function planTab(at) {
    const st = STATE.plan, wb = at.wb; if (!st.hand) st.hand = {};
    const cv = h('canvas', { id: 'br-plan-cv' }), dvh = at.curve({ aspect: 0.6 });
    const cur = { res: null, p: st, selected: 0, point: 0 };
    const inspect = h('div', { class: 'stack', id: 'br-p-inspect' }), contribution = h('p', { id: 'br-p-contribution', class: 'small' });
    function inspectDwell(rebuild, tell) {
      if (!cur.res) return;
      const rr = cur.res, points = rr.T.rx.concat(rr.T.checks);
      cur.selected = Math.min(cur.selected, rr.timed.length - 1); cur.point = Math.min(cur.point, points.length - 1);
      const d = rr.timed[cur.selected], q = points[cur.point], pt = [q.x, q.y, q.z || 0], dg = dwellGeom(d, ...pt);
      const one = superpose(rr.src, [d], st.SK, [pt])[0], total = superpose(rr.src, rr.timed, st.SK, [pt])[0];
      cur.scoring = q;
      if (rebuild || !inspect.children.length) put(inspect,
        U().select({ id: 'br-p-dwell', label: 'Selected dwell', items: rr.timed.map((d, i) => [String(i), 'Dwell ' + (i + 1) + ': ' + fix(d.t, 1) + ' s']), value: String(cur.selected), onChange: v => { cur.selected = +v; inspectDwell(false, true); } }),
        U().select({ id: 'br-p-point', label: 'Scoring point', items: points.map((q, i) => [String(i), /^Rx /.test(q.name || '') ? q.name : (i < rr.T.rx.length ? 'Rx ' : 'Check ') + (q.name || (i + 1))]), value: String(cur.point), onChange: v => { cur.point = +v; inspectDwell(false, true); } }));
      contribution.textContent = 'TG-43 dwell ' + (cur.selected + 1) + ' → ' + (q.name || 'scoring point') + ': r = ' + fix(dg.r, 2) + ' cm, θ = ' + fix(dg.th, 1) + '°, active source length ' + fix(rr.src.L, 2) + ' cm; ' + fix(d.t, 1) + ' s gives ' + fix(one / 100, 4) + ' Gy (' + fix(100 * one / total, 1) + '% of ' + fix(total / 100, 3) + ' Gy from all dwells). Analytic superposition, not an MC tally. Ring and dashed connector mark the selected dwell and point in projection; capsule width is schematic.';
      if (tell && U().announce) U().announce(contribution.textContent);
      stg.redraw();
    }
    const nameOfPlan = () => 'Plan plane, ' + (KINDS.find(k => k[0] === st.kind) || KINDS[0])[1].toLowerCase();
    const stg = U().stage(cv, { world: { x0: -6, x1: 6, y0: -5, y1: 5 }, yUp: true, aspect: 1.4, minH: 200, pad: { l: 10, r: U().px(62), t: 12, b: U().px(30) }, label: nameOfPlan(), keys: 'Plus and minus zoom, 0 fits the picture.',
      describe: () => (cur.res ? fix(cur.res.m.coverage * 100, 0) + '% of the target lies within the prescription isodose; ' + cur.res.timed.length + ' dwells take ' + fix(cur.res.m.total, 0) + ' seconds in all.' : ''), draw: (c, S) => planDraw(c, S, cur) });
    at.leave(() => stg.destroy());
    const tbls = h('div', { class: 'stack' }), notes = h('p', { class: 'small muted' }); let res = null;
    function draw() {
      res = planCompute(st); const m = res.m, T = res.T;
      if (st.kind === 'cylinder' && st.rc === 1.5 && st.len === 6 && m.coverage >= 0.75) W3.done('brachy-cylinder-cover', { stars: 1 + (m.d90 >= 0.85 ? 1 : 0) + (m.v150 <= 0.15 ? 1 : 0), value: 100 * m.coverage, unit: '% covered' });
      cur.res = res; cur.p = st; inspectDwell(true); const vv = res.T.view; stg.setWorld({ x0: vv[0], x1: vv[1], y0: vv[2], y1: vv[3] });
      cv.setAttribute('aria-label', nameOfPlan() + '. Plus and minus zoom, 0 fits the picture.'); stg.say();
      at.read([
        { id: 'br-p-time', label: 'Total dwell time', value: fix(m.total, 0), unit: 's', sub: fix(m.total / 60, 1) + ' min with today’s strength' },
        { id: 'br-p-cov', label: 'Target covered', value: fix(100 * m.coverage, 1), unit: '%', sub: 'by the Rx isodose' },
        { id: 'br-p-d90', label: 'Target D90', value: fix(100 * m.d90, 0), unit: '% of Rx', sub: 'dose to 90% of the area' },
        { id: 'br-p-v150', label: 'Area at ≥ 150%', value: fix(100 * m.v150, 1), unit: '%', sub: 'at ≥ 200%: ' + fix(100 * m.v200, 1) + '%' },
        { id: 'br-p-rx', label: 'Mean Rx-point dose', value: fix(m.meanRx / 100, 3), unit: 'Gy', sub: 'prescription: ' + fix(st.Rx / 100, 2) + ' Gy' },
        { id: 'br-p-trak', label: 'Total reference air kerma', value: fix(m.trak, 1), unit: 'µGy m²', sub: 'strength × time' }]);
      const sh = planShift(st, res, st.shift), sh2 = planShift(st, res, -st.shift);
      const rows = T.rx.length <= 8 ? T.rx.map((q, i) => [q.name || 'Rx point', fix(res.rxD[i] / 100, 3) + ' Gy', fix(100 * res.rxD[i] / st.Rx, 1) + '%', pct1(sh.rx[i])]) : [];
      T.checks.forEach((q, i) => rows.push([(CHECK_LETTERS[i] || '') + ': ' + q.name, fix(res.chD[i] / 100, 3) + ' Gy', fix(100 * res.chD[i] / st.Rx, 1) + '%', '']));
      const each = res.timed.length <= 40, lines = each ? res.timed.map((d, i) => [(i + 1) + ', ' + (T.chan[d.ch] || ''), '(' + fix(d.x, 2) + ', ' + fix(d.y, 2) + ', ' + fix(d.z, 2) + ')', fix(d.t, 1) + ' s']) : T.chan.map((c, ci) => { const ds = res.timed.filter(d => d.ch === ci); return [c, ds.length + ' dwells', fix(ds.reduce((a, d) => a + d.t, 0), 1) + ' s']; });
      put(tbls,
        tableU('br-p-points', 'Dose at named points', ['Point', 'Dose', '% of Rx', 'Change if all sources are ' + fix(st.shift * 10, 0) + ' mm too far along'], rows),
        h('p', { class: 'small', id: 'br-p-shift-out', text: 'A source-position error of ' + fix(st.shift * 10, 1) + ' mm along every catheter changes the dose at the Rx points by ' + Array.from(new Set([Math.min, Math.max].map(f => pct1(f.apply(null, sh.rx.concat(sh2.rx)))))).join(' to ') + ', and at the dose points used for the fit by at most ' + fix(100 * Math.max(sh.maxFit, sh2.maxFit), 1) + '%. The effect is largest where the dose gradient is steepest (close to the sources and at the ends of the active length), and it falls as the point moves away from the catheters.' }),
        tableU('br-p-dwells', each ? 'Dwell positions (cm) and times' : 'Time per catheter', [each ? 'Dwell and channel' : 'Channel', each ? 'Position' : 'Dwells', 'Time'], lines),
        tableU('br-p-more', 'Hot spots and homogeneity', ['Measure', 'Value'], [['Homogeneity (V100 − V150) ÷ V100', fix(m.hi, 2)], ['Plane area at ≥ 150% (all)', fix(m.hot150, 2) + ' cm²'], ['Plane area at ≥ 200% (all)', fix(m.hot200, 2) + ' cm²']]));
      // cumulative area-dose curve in the target
      const tg = m.tg, pts = []; for (let f = 0; f <= 3.001; f += 0.05) { let lo = 0, hi = tg.length; const lv = f * st.Rx; while (lo < hi) { const mid = (lo + hi) >> 1; if (tg[mid] < lv) lo = mid + 1; else hi = mid; } pts.push([100 * f, tg.length ? 100 * (tg.length - lo) / tg.length : 0]); }
      dvh.chart.set({ x: { label: 'dose, % of Rx', name: 'dose', unit: '%', min: 0, max: 300 }, y: { label: 'target area receiving at least this dose, %', unit: '%', min: 0, max: 100 }, series: [{ name: 'cumulative area', color: '--s1', pts: pts }], marks: [{ x: 100, label: '100%' }], label: 'Cumulative area against dose in the target (the plane, not a volume)' });
      notes.textContent = T.notes + ' Prescription: ' + st.Rx / 100 + ' Gy (an example value, not a recommendation) at ' + T.rxName + '.';
      weights();
    }
    // the weights of a plan by hand: one number for each dwell, or for each catheter when there are many
    let shownW = '';
    function weights() {
      const T = res.T, single = res.timed.length <= 30, items = single ? res.timed.map((d, i) => ['d' + i, 'y ' + fix(d.y, 1) + (d.z ? ', z ' + fix(d.z, 1) : '')]) : T.chan.map((c, i) => ['c' + i, c]);
      const key = st.mode === 'hand' ? st.kind + ' ' + items.map(q => q.join(' ')).join('|') : '';
      if (key === shownW) return;
      shownW = key; gW.hidden = !key; BL.clear(gW.body); if (!key) return;
      gW.body.appendChild(h('p', { class: 'ui-hint', text: single ? 'Relative weight of each dwell (hand edit)' : 'Relative weight of each catheter (hand edit)' }));
      for (const it of items) gW.body.appendChild(num('br-w-' + it[0], it[1], st.hand[it[0]] === undefined ? 1 : st.hand[it[0]], '', 0.1, v => { st.hand[it[0]] = v; save(); draw(); }, { min: 0 }));
    }
    const g1 = at.dock('Applicator and times', []), gW = at.dock('Weights by hand', []), g2 = at.dock('Source and prescription', [], { collapsible: true });
    at.dock('Inspect a dwell', [inspect, contribution], { collapsible: true });
    gW.hidden = true;
    // the controls stay in the dock while another choice is made (those that do not apply are hidden), so that the change is seen
    const dia = segL('br-p-rc', 'Cylinder diameter', [[1.25, '2.5 cm'], [1.5, '3 cm'], [1.75, '3.5 cm'], [2, '4 cm']], st.rc, v => { st.rc = +v; save(); draw(); });
    const train = segL('br-p-len', 'Dwell train length', [[3, '3 cm'], [4, '4 cm'], [5, '5 cm'], [6, '6 cm']], st.len, v => { st.len = +v; save(); draw(); });
    const mate = segL('br-p-tandem', 'With', [['ovoid', 'Ovoids'], ['ring', 'Ring']], st.tandem, v => { st.tandem = v; save(); draw(); });
    const skN = num('br-p-sk', 'Air-kerma strength today', st.SK, 'U', 'any', v => { st.SK = v; save(); draw(); }, { min: 1 });
    const rxN = num('br-p-rxd', 'Prescription', st.Rx / 100, 'Gy', 0.5, v => { st.Rx = v * 100; save(); draw(); }, { min: 0.1 });
    const fits = () => { dia.hidden = train.hidden = st.kind !== 'cylinder'; mate.hidden = st.kind !== 'tandem'; };
    put(g1.body,
        segL('br-p-kind', 'Applicator', KINDS, st.kind, v => { st.kind = v; st.hand = {}; const d = { single: 500, cylinder: 700, tandem: 700, implant: 500, mould: 400 }; st.Rx = d[v]; save(); rxN.set(st.Rx / 100); fits(); draw(); }),
        segL('br-p-mode', 'Dwell times', [['equal', 'Equal'], ['geo', 'Geometric'], ['fit', 'Least-squares fit'], ['hand', 'By hand']], st.mode, v => { st.mode = v; save(); draw(); }), dia, train, mate);
    put(g2.body,
        nucSeg('br-p-nuc', 'Source', st, () => { st.SK = SRC[st.nuc].sk; save(); skN.set(st.SK); draw(); }, ['ir192', 'co60']), skN, rxN,
        num('br-p-shift', 'Position error', st.shift * 10, 'mm', 0.5, v => { st.shift = v / 10; save(); draw(); }, { min: 0, max: 5 }));
    fits();
    const pcPlan = W3.predict({ id: 'br-pred-cov', prompt: 'With the applicator and dwell-time method chosen now, what share of the target area will the prescription isodose cover?', unit: '%', tolerance: 10, format: v => fix(v, 0) },
      () => (res ? 100 * res.m.coverage : NaN), v => { W3.step('brachy-cylinder-cover', 0); if (U().predictMark) U().predictMark(dvh.chart, { x: 100, y: v }); });
    if (pcPlan) wb.predictSlot(pcPlan);
    at.panel('A plane through the applicator', [
      para('Pick an applicator, choose how the dwell times are found, and read the isodose lines (percent of the prescription: 50, 75, 100 thick, 150, 200). Filled squares are prescription points, diamonds are check points, the dashed outline is the target on this plane. Dot size shows the dwell time. Dose is the sum over dwells of the TG-43 dose rate times the time, evaluated on a grid in the plane.'),
      notes, tbls]);
    at.panel('How the times are found', [
      h('ul', { class: 'prose small' },
        h('li', { html: '<b>Equal</b>: every dwell has the same time; the times are scaled so that the mean dose at the prescription points is the prescription. Ends of a line of dwells are underdosed because they have neighbours on one side only.' }),
        h('li', { html: '<b>Geometric</b>: the weight of a dwell is 1 ÷ (1 + sum of 1/r² to the other dwells), so dwells that already get dose from close neighbours are given less time. This is a simple form of the idea behind commercial geometric optimisation; real algorithms differ.' }),
        h('li', { html: '<b>Least-squares fit</b>: non-negative least squares (Lawson and Hanson) finds the times that make the dose at the listed dose points closest to their goals, in a relative sense. A second term keeps neighbouring times of one catheter together: the sum of the squared differences between neighbours, in units of the equal time that gives the same mean dose, counts with a weight of ' + SMOOTH + '. Without it the fit puts nearly all the time in a few dwells and leaves the others at zero. The term has a price: the target coverage is up to about 9 percentage points lower than without it, and with a short active length the dose at the Rx points rises above the prescription (by about 10% for 3 cm diameter and 3 cm length), because the dome pulls all the times up. Up to four dwells of a cylinder still get no time or almost none. The term does not link one catheter with another, so whole catheters of the surface mould can stay almost empty. Planning systems have such a restriction too; its form and weight differ. The dose points are written by this program for each applicator (the diamonds and the periphery of the target); they are not a clinical constraint set.' }),
        h('li', { html: '<b>By hand</b>: edit the weights; the plan is rescaled so that the mean dose at the Rx points equals the prescription.' }))]);
    at.limits('This is a teaching plane, not a planning system: no patient anatomy, no organs at risk, no applicator attenuation, TG-43 in unbounded water, with CLRP 2008 anisotropy for iridium-192 over 1–20 cm (nearest boundary held outside, an unvalidated approximation). Other nuclides keep their stated anisotropy models. Area on one plane is not volume: a real dose-volume histogram is three-dimensional. The prescription values are examples, not recommendations.');
    draw();
    wb.status('Dots: dwell times. Squares: Rx. Diamonds: checks. Ring: selected dwell.');
    const P = wb.panes([{ id: 'plan', title: 'Planning plane', el: cv, min: 340 }, { id: 'dvh', title: 'Dose in the target', el: dvh.el, min: 340 }]);
    paneTools(P, 0, stg.tools('br-plan'));
    wb.trace({ chart: dvh.chart });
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
  function ldrTab(at) {
    const st = STATE.ldr, tblDecay = h('div'), tblBed = h('div'), cv = at.curve();
    at.picture(cv.el);
    function draw() {
      const s = SRC[st.nuc], Thr = s.T * 24, R0 = st.D / (Thr / LN2), imp = ldrImplant({ nuc: st.nuc, dia: st.dia, sp: st.sp, sk: s.sk, D: st.D });
      at.read([
        { id: 'br-l-r0', label: 'Initial dose rate', value: fix(R0, 2), unit: 'cGy/h', sub: 'for ' + sig(st.D / 100, 4) + ' Gy in all' },
        { id: 'br-l-n', label: 'Seeds in the lattice', value: fix(imp.N, 0), sub: sig(st.sp, 3) + ' cm apart' },
        { id: 'br-l-sk', label: 'Strength per seed', value: fix(imp.skNeeded, 3), unit: 'U', sub: 'total: ' + fix(imp.total, 2) + ' U' },
        { id: 'br-l-mean', label: 'Dose ÷ initial rate', value: fix(Thr / LN2, 0), unit: 'h', sub: fix(1 / LN2, 4) + ' half-lives' },
        { id: 'br-l-centre', label: 'Centre dose', value: fix(imp.Dcentre * imp.scale / st.D, 1), unit: '× Rx', sub: 'middle of a lattice cell' },
        { id: 'br-l-surf', label: 'Mean surface dose ÷ minimum', value: fix(imp.Dmean / imp.Dmin, 2), sub: 'over 120 surface points' }]);
      put(tblDecay, tableU('br-l-decay', 'Dose delivered over time', ['Time', 'Fraction of the total dose delivered', ['Dose', 'Gy']], [1, 2, 3, 4, 6].map(k => [k + ' half-li' + (k > 1 ? 'ves' : 'fe') + ' (' + fix(k * s.T, 0) + ' d)', fix(100 * (1 - Math.pow(0.5, k)), 1) + '%', fix(permanentDoseAt(R0 / 100, Thr, k * Thr), 1)]).concat([['no end (total)', '100%', fix(st.D / 100, 1)]])));
      const rows = ['i125', 'pd103'].map(id => { const q = SRC[id], T = q.T * 24, r0 = st.D / (T / LN2), bed = bedPermanent(r0 / 100, T, st.mu, st.ab), eq = bed / (1 + 2 / st.ab); return [q.short + ', ' + unitT(q), fix(r0, 2) + ' cGy/h', fix(bed, 1) + ' Gy', fix(eq, 1) + ' Gy']; });
      const nB = 30, d2 = 2, nEq = (st.D / 100) / d2; rows.push(['External beam, 2 Gy per fraction, same total dose', '(acute)', fix(bedAcute(nEq, d2, st.ab), 1) + ' Gy', fix(bedAcute(nEq, d2, st.ab) / (1 + 2 / st.ab), 1) + ' Gy']);
      put(tblBed, tableU('br-l-bed', 'Radiobiology: biologically effective dose', ['Same total dose, different nuclide', 'Initial dose rate', 'BED (α/β = ' + st.ab + ' Gy)', 'EQD2'], rows));
      const pts = id => { const out = []; for (let i = 0; i <= 60; i++) { const t = 240 * i / 60; out.push([t, 100 * (1 - decayFactor(t, SRC[id].T))]); } return out; };
      cv.chart.set({ x: { label: 'days after implant', name: 'time', unit: 'd', min: 0 }, y: { label: 'share of the total dose delivered, %', unit: '%', min: 0, max: 100 }, series: [{ name: 'I-125', color: '--s1', pts: pts('i125') }, { name: 'Pd-103', color: '--s4', dash: [5, 3], pts: pts('pd103') }], marks: [{ x: s.T, label: 'half-life' }], legendAlways: true, label: 'Dose delivered over time by two permanent-implant nuclides' });
    }
    at.dock('Implant', [
      nucSeg('br-l-nuc', 'Nuclide', st, () => draw(), ['i125', 'pd103']),
      num('br-l-d', 'Total dose to the periphery', st.D / 100, 'Gy', 5, v => { st.D = v * 100; save(); draw(); }, { min: 1 }),
      num('br-l-dia', 'Target diameter (sphere)', st.dia, 'cm', 0.5, v => { st.dia = v; save(); draw(); }, { min: 1, max: 6 }),
      num('br-l-sp', 'Seed spacing (cubic lattice)', st.sp, 'cm', 0.1, v => { st.sp = v; save(); draw(); }, { min: 0.5, max: 2 })]);
    at.dock('Biology', [
      num('br-l-ab', 'α/β', st.ab, 'Gy', 0.5, v => { st.ab = v; save(); draw(); }, { min: 0.5 }),
      num('br-l-mu', 'Repair rate μ', st.mu, 'h⁻¹', 0.05, v => { st.mu = v; save(); draw(); }, { min: 0.01 })], { collapsible: true });
    at.panel('A permanent implant', [
      h('p', { class: 'prose', html: 'A seed that stays in the patient decays as 2<sup>−t/T</sup>, so the dose rate does too. The dose delivered to infinity is the initial dose rate times the mean life, T ÷ ln 2 = 1.44 half-lives. Half is delivered in the first half-life, three quarters in two. The initial dose rate sets the biology: for the same total dose a short half-life (palladium-103) is a higher dose rate than a long one (iodine-125), and less time is available for repair.' }),
      tblDecay, tblBed]);
    at.panel('How the tool works', [
      h('ul', { class: 'prose small' },
        h('li', { html: '<b>Seed number and strength</b> for a sphere: seeds fill a cubic lattice inside the sphere; the dose to infinity is summed over seeds at 120 points on the surface with the point-source TG-43 equation, Ḋ = S<sub>K</sub> Λ (r<sub>0</sub>/r)² g<sub>P</sub>(r) φ<sub>an</sub>(r), using the point-source radial dose function g<sub>P</sub> (not the line-source g<sub>L</sub>, which belongs with the line geometry) and the anisotropy factor φ<sub>an</sub> of the TG-43U1 consensus data of one seed model of each nuclide (iodine-125: Tables II and V; palladium-103, Theragenics model 200: Tables III and X). Interseed attenuation and the seed orientation are ignored; the strength per seed is scaled so the lowest surface dose equals the prescription. The centre dose (readout) shows how much the uniform lattice overdoses the middle compared with the prescribed minimum; real plans change the loading of the periphery. This is a worked tool, <b>not a clinical nomogram</b>: no published nomogram was read.' }),
        h('li', { html: '<b>BED of a permanent implant</b> (linear-quadratic model, exponential repair rate μ, no repopulation): BED = (R<sub>0</sub> ÷ λ) [1 + R<sub>0</sub> ÷ ((μ + λ)(α/β))], with R<sub>0</sub> the initial dose rate and λ = ln 2 ÷ T. When μ is large or R<sub>0</sub> is small it reduces to the physical dose. EQD2 = BED ÷ (1 + 2 ÷ (α/β)). α/β, μ and the dose are example values (typical), not recommendations; tissue values are uncertain and debated.' }))]);
    at.limits('Point sources in unbounded water (the seed’s geometry is not modelled); no interseed attenuation, no tissue heterogeneity, no oedema, no seed migration, and the radial dose function and anisotropy are the TG-43U1 consensus values of one seed model of each nuclide, not computed by this program. The palladium-103 anisotropy values at 0.25 and 0.5 cm (1.130 and 0.880) are printed in italics in TG-43U1 Table X: they come from candidate datasets and are not consensus values, and the sum uses them between 0.2 and 0.5 cm. Not for clinical use.');
    draw();
    at.wb.trace({ chart: cv.chart });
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
  function calTab(at) {
    const st = STATE.cal, wb = at.wb; if (!st.day) { st.day = calDay(); save(); }
    const cv = at.curve(), facts = h('div'), say = t => { if (U().announce) U().announce(t); };
    at.picture(cv.el);
    const zText = () => (st.z > 0 ? '+' : '') + fix(st.z, 1) + ' cm', take = z => st.day.log.push({ z: z, m: calRead(st.day, z) });
    const scan = U().button({ id: 'br-c-scan', label: 'Scan −4 to +4 cm', icon: 'play', kind: 'primary', onClick: () => { for (const z of rng(-4, 4, 0.5)) take(z); save(); draw(true); } });
    const readB = U().button({ id: 'br-c-read', label: 'Take a reading at ' + zText(), onClick: () => {
      take(st.z); save(); draw(); const n = st.day.log.length;
      say('Reading ' + fix(st.day.log[n - 1].m, 3) + ' nA at ' + zText() + '. ' + n + (n === 1 ? ' reading' : ' readings') + ' in the log.');
    } });
    const clearB = U().button({ id: 'br-c-clear', label: 'Clear the log', kind: 'quiet', onClick: () => { st.day.log = []; save(); scan.focus(); draw(); say('The log is empty.'); } });
    const newB = U().button({ id: 'br-c-new', label: 'A new day (new numbers)', kind: 'quiet', onClick: () => { st.day = calDay(); save(); draw(); say('A new day: new chamber numbers and an empty log.'); } });
    at.primary(scan); for (const b of [readB, clearB, newB]) at.tool(b);
    function draw(tell) {
      const day = st.day, ev = calEvaluate(day), k = kTP(day.T, day.P);
      const pts = day.log.slice().sort((a, b) => a.z - b.z).map(p => [p.z, p.m]);
      const cmp = ev ? ev.dev : NaN, ok = Math.abs(cmp) <= 0.03, warn = Math.abs(cmp) <= 0.05;
      at.read([
        { id: 'br-c-sk', label: 'Measured S_K today', value: ev ? fix(ev.SK, 0) : '–', unit: 'U', sub: ev ? 'M k_TP N at the sweet spot' : 'scan the well first' },
        { id: 'br-c-exp', label: 'Certificate today', value: fix(day.exp, 0), unit: 'U', sub: 'from ' + fix(day.cert, 0) + ' U, ' + fix(day.days, 0) + ' d ago' },
        { id: 'br-c-dev', label: 'Difference', value: ev ? fix(100 * cmp, 2) : '–', unit: '%', state: ev ? (ok ? 'good' : warn ? 'warn' : 'bad') : '', stateLabel: ok ? 'within 3%' : warn ? '3% to 5%' : 'over 5%', sub: 'against certificate' },
        { id: 'br-c-zs', label: 'Sweet spot', value: ev ? fix(ev.zs, 2) : '–', unit: 'cm', sub: 'from your readings' },
        { id: 'br-c-m', label: 'Peak reading', value: ev ? fix(ev.M, 3) : '–', unit: 'nA', sub: day.log.length ? 'last reading: ' + fix(day.log[day.log.length - 1].m, 3) + ' nA' : 'no readings yet' },
        { id: 'br-c-ktp', label: 'k_TP', value: fix(k, 4), sub: fix(day.T, 1) + ' °C, ' + fix(day.P, 2) + ' kPa' }]);
      wb.words(ev ? (ok ? 'Within 3%: acceptable by the typical criterion used here (the tolerance in your own protocol applies; many centres use 3% to 5%, so check yours).' : warn ? 'Between 3% and 5%: repeat the measurement and check the set-up, the chamber coefficient and the decay date before accepting.' : 'More than 5% from the certificate: do not use the source clinically until the difference is explained (positioning, decay date, temperature and pressure, chamber coefficient, a second chamber, the manufacturer).') : 'Scan the well first: the strength is read at the sweet spot.', { say: !!tell });
      clearB.hidden = !day.log.length;
      put(facts, tableU('br-c-facts', 'Today’s numbers', ['Quantity', 'Value'], [['Calibration coefficient N', fix(day.N, 1) + ' U per nA'], ['Certificate strength', fix(day.cert, 0) + ' U'], ['Days since the certificate date', fix(day.days, 0) + ' d'], ['Chamber temperature', fix(day.T, 1) + ' °C'], ['Pressure', fix(day.P, 2) + ' kPa']]));
      cv.chart.set({ x: { label: 'source position along the well, cm', name: 'position', unit: 'cm', min: -4, max: 4 }, y: { label: 'reading, nA', min: 0 }, series: [{ name: 'readings', color: '--s1', markers: 'circle', pts: pts }], marks: ev ? [{ x: ev.zs, label: 'sweet spot' }] : [], label: 'Well-chamber reading against source position', empty: 'Take readings, or scan, to draw the sweet-spot curve.' });
    }
    at.dock('Source in the well', [num('br-c-z', 'Source position from the marker', st.z, 'cm', 0.5, v => { st.z = Math.max(-4, Math.min(4, v)); save(); readB.setLabel('Take a reading at ' + zText()); }, { min: -4, max: 4 })]);
    at.dock('The set-up (invented)', [facts]);
    at.panel('Checking a new source with a well chamber', [
      para('Before an HDR source is used, the physicist measures its air-kerma strength in a well chamber and compares it with the vendor certificate. Find the sweet spot, read there, correct for temperature and pressure, apply the chamber coefficient and compare with the certificate decayed to today.'),
      h('p', { class: 'prose', text: 'A re-entrant well chamber with the source in its catheter. The reading depends on where the source sits along the well: it is nearly flat at the sweet spot and falls on either side. The chamber certificate gives a calibration coefficient N for iridium-192 at 20 °C and 101.325 kPa (typical reference values). The source certificate gives its strength on a reference date. All numbers here are invented for the exercise.' })]);
    at.panel('How the strength is found', [
      h('ul', { class: 'prose small' },
          h('li', { html: 'k<sub>TP</sub> = [(273.15 + T) ÷ 293.15] × [101.325 ÷ P] (for chamber coefficients stated at 20 °C and 101.325 kPa).' }), h('li', { html: 'S<sub>K</sub> = M<sub>max</sub> k<sub>TP</sub> N, with M<sub>max</sub> the reading at the sweet spot.' }),
        h('li', { html: 'Certificate decayed to today = S<sub>cert</sub> × 2<sup>−days ÷ 73.827</sup> (LNHB half-life).' })),
      h('p', { class: 'small dim', text: 'The simulated source is within ±3% of its certificate decayed to today (this is hidden from you), plus 0.1% noise per reading. Ion recombination, electrometer calibration and the stem effect are not simulated.' })]);
    at.limits('An invented chamber and source; the sweet-spot curve is a model and a real one must be measured. The 3% and 5% levels are typical teaching values: use the criteria of your department and your national protocol.');
    draw();
    wb.trace({ chart: cv.chart });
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
  // The map of a finished run: the ratio in 5 mm cells, as its logarithm to base 2 between -1 (half) and 1 (double).
  function mapCells(job) {
    const A = job.A, nx = A.nx, T = 5, nt = nx / T, out = [];
    const ta = new Float64Array(nt * nt), tb = new Float64Array(nt * nt);
    for (let k = 0; k < job.test.length; k++) for (let iy = 0; iy < nx; iy++) for (let ix = 0; ix < nx; ix++) { const t = ((iy / T) | 0) * nt + ((ix / T) | 0); ta[t] += job.test[k][iy * nx + ix]; tb[t] += job.refs[k][iy * nx + ix]; }
    for (let ty = 0; ty < nt; ty++) for (let tx = 0; tx < nt; tx++) {
      const x = (tx + 0.5) * T * A.h - A.c, y = (ty + 0.5) * T * A.h - A.c, r = Math.hypot(x, y); if (r > 6.5 || r < 0.9) continue;
      const q = tb[ty * nt + tx] > 0 ? ta[ty * nt + tx] / tb[ty * nt + tx] : 1, f = Math.max(-1, Math.min(1, Math.log(q) / Math.log(2)));
      out.push({ x: x, y: y, f: f });
    }
    return out;
  }
  // The bench on the stage: what stands round the source, and after a run the dose against plain water.
  function mapDraw(c, S, cur) {
    const ctx = S.ctx, sc = cur.sc, ink = BL.css('--screen-ink'), dim = BL.css('--screen-dim'), dark = BL.css('--screen'), px = U().px;
    const o = S.toScreen(0, 0), a = S.toScreen(-7, 7), b = S.toScreen(7, -7), ring = r => { ctx.beginPath(); ctx.arc(o[0], o[1], S.len(r), 0, 6.2832); };
    ctx.save(); ctx.fillStyle = U().mat('water'); ctx.globalAlpha = cur.cells ? 0.1 : 0.25; ctx.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]); ctx.restore();
    if (cur.cells) {
      const map = U().colormap('diff'), w = S.len(0.5) + 0.6;
      for (const q of cur.cells) { const p = S.toScreen(q.x - 0.25, q.y + 0.25); ctx.fillStyle = map.css((q.f + 1) / 2); ctx.fillRect(p[0], p[1], w, w); }
    }
    S.grid({ step: 1 });
    ctx.save(); ctx.strokeStyle = ink; ctx.lineWidth = 1.5;
    let tag = null;
    if (sc.kind === 'shield') {
      const r0 = S.len(0.4), r1 = S.len(0.4 + sc.thick * 0.1);
      ctx.beginPath(); ctx.arc(o[0], o[1], r1, 0, Math.PI, false); ctx.arc(o[0], o[1], r0, Math.PI, 0, true); ctx.closePath(); ctx.fillStyle = U().mat('tungsten'); ctx.fill(); ctx.stroke();
      tag = ['tungsten, ' + sc.thick + ' mm', o[1] + r1 + px(16)];
    } else if (sc.kind === 'air') {
      ring(sc.air); if (!cur.cells) { ctx.fillStyle = dark; ctx.fill(); } ctx.setLineDash([5, 3]); ctx.stroke();
      tag = ['air, ' + sc.air * 10 + ' mm radius', o[1] + S.len(sc.air) + px(16)];
    } else {
      const s = S.toScreen(-7, sc.depth); if (!cur.cells) { ctx.fillStyle = dark; ctx.fillRect(a[0], a[1], b[0] - a[0], s[1] - a[1]); }
      ctx.beginPath(); ctx.moveTo(a[0], s[1]); ctx.lineTo(b[0], s[1]); ctx.stroke();
      S.text('air', a[0] + 8, s[1] - 8, { color: ink }); S.text('skin surface', a[0] + 8, s[1] + px(16), { color: ink });
    }
    ctx.restore();
    if (tag) S.text(tag[0], o[0], tag[1], { align: 'center', color: ink });
    ctx.save(); ctx.fillStyle = BL.css('--lamp'); ctx.strokeStyle = dark; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(o[0], o[1], 4.5, 0, 6.2832); ctx.fill(); ctx.stroke(); ctx.restore();
    S.text('source', o[0] + 9, o[1] - 7, { color: ink });
    if (cur.cells) {
      const hh = Math.min(140, S.h - px(76)), x = S.w - 22 - px(38), y = px(36);
      S.colorBar(U().colormap('diff'), { x: x, y: y, h: hh, min: -1, max: 1, ticks: [] });
      [['≥ 2', 0], ['1', 0.5], ['≤ 0.5', 1]].forEach(q => S.text(q[0], x + 18, y + q[1] * hh, { baseline: 'middle', mono: true, color: dim }));
      S.text('× water', S.w - 6, y - px(14), { align: 'right', color: dim });
    }
    S.scaleBar({ x: 14, y: S.h - 14 });
  }
  BL.brachy.mapCells = mapCells; BL.brachy.draw = { plan: planDraw, geom: geomDraw };
  BL.brachy.beyondJob = beyondJob; BL.brachy.beyondProfiles = beyondProfiles; BL.brachy.ratioIn = ratioIn;
  let lastMC = null;      // the last finished run of this visit to the program: { key, n, K, cells, list }
  function mcTab(at) {
    const st = STATE.mc, wb = at.wb, box = wb.panels, outs = h('div', { class: 'stack' }), info = h('p', { class: 'prose' }), say = t => { if (U().announce) U().announce(t); };
    const WAIT = 'Press Run to compare with plain water.', prog = h('span', { id: 'br-mc-prog', text: WAIT });
    const cv = h('canvas', { id: 'br-mc-map' }), prof = at.curve({ aspect: 0.55 }), cur = { sc: scenario(), cells: null };
    const KEY = 'Blue: below plain water. Orange: above. Full colour: half or less, double or more.';
    // the run that is on, if any: every frame works on this one, so a run that was called off can never write its numbers
    let live = null;
    const keyOf = () => [st.kind, st.nuc, st.kind === 'shield' ? st.thick : st.kind === 'air' ? st.air : st.depth, st.n].join('|');
    function explain() {
      const T = { shield: 'A shield of tungsten covers the lower half of the applicator, 4 mm from the source and as thick as set. TG-43 knows only water, so it predicts the same dose in all directions. The engine shows the dose behind the shield falling to about a quarter or less of the water value, the dose on the open side staying within about 10% of it, and the dose at the edge of the shield (sideways) about 60%, since half of that sector is covered. Real shielded cylinders and rectal shields work this way.',
        air: 'An air-filled cavity around the source (a balloon or the lumen of an applicator). TG-43 assumes water out to the source. Air neither attenuates nor scatters. Two things change at once: the primary photons are no longer attenuated by the water that the cavity replaces (which raises the dose beyond it) and the scatter that water would have made is missing (which lowers it). For iridium-192 the two nearly cancel, within a few percent; for a low-energy source, attenuation dominates and the dose beyond the cavity is much higher than TG-43 predicts.',
        skin: 'The source lies below a skin surface with air above. TG-43 assumes water out to 15 cm or more in every direction, but near the surface the scatter from the missing half-space is absent. The curves compare the dose with plain water in the same 14 cm bench: for iridium-192 1 cm deep, the dose in the top 5 mm is about 9% lower at 2 cm sideways and 17% lower at 5 cm. For this endless line of sources, in a body with unlimited water on the other sides, the shortfall against TG-43 is larger, about 12% and 26%, because the bench’s plain water itself lacks some scatter; for one short source it is smaller. Straight down, away from the surface, the shortfall is smaller, because there is still water on most sides. This is why dose near the skin is reported at a stated depth and why TG-43 overestimates it.' }[st.kind];
      return T;
    }
    function scenario() { return { kind: st.kind, nuc: st.nuc, thick: st.thick, air: st.air, depth: st.depth }; }
    // the curves of each question, in the order beyondProfiles gives them
    const NAMES = { shield: ['Shielded side', 'Open side', 'Sideways'], air: ['Beyond the cavity'], skin: ['Under the surface', 'Straight down'] };
    const stg = U().stage(cv, { world: { x0: -7, x1: 7, y0: -7, y1: 7 }, yUp: true, aspect: 1.4, minH: 200, pad: { l: 8, r: 26 + U().px(40), t: 8, b: 8 }, label: 'Dose map from the Monte Carlo run in the test bench', keys: 'Plus and minus zoom, 0 fits the picture.',
      describe: () => {
        const sc = cur.sc, what = sc.kind === 'shield' ? 'A tungsten shield ' + sc.thick + ' mm thick covers the lower half round the source.' : sc.kind === 'air' ? 'An air cavity of ' + sc.air * 10 + ' mm radius surrounds the source.' : 'The source lies ' + sc.depth * 10 + ' mm below the skin, with air above.';
        return what + (cur.cells ? ' ' + KEY : ' No run yet.');
      }, draw: (c, S) => mapDraw(c, S, cur) });
    at.leave(() => stg.destroy());
    // the numbers and curves of a finished run (list), or their empty places
    function show(list, K) {
      const names = NAMES[st.kind], far = st.kind === 'air' && st.air > 2 ? 4 : 2, find = (p, r) => p && p.pts.find(a => Math.abs(a[0] - r) < 0.01), pm = q => (q ? fix(q[1], 3) + ' ± ' + fix(q[2], 3) : '–');
      at.read(names.map((nm, i) => { const p = list && list[i], q = find(p, far);
        return { id: 'br-mc-v' + i, label: nm + ', at ' + far + ' cm', value: q ? fix(q[1], 3) : '–', unit: '× water', sub: q ? '± ' + fix(q[2], 3) + (far > 2 ? '' : '; at 4 cm ' + pm(find(p, 4))) : 'not run yet' }; }));
      prof.chart.set({ x: { label: st.kind === 'skin' ? 'distance from the source, cm (sideways or down)' : 'distance from the source, cm', name: 'distance', unit: 'cm', min: 0, max: 6.5 }, y: { label: 'dose ÷ dose in plain water', min: 0, max: st.kind === 'shield' ? 1.5 : 1.3 },
        series: (list || []).map((p, i) => ({ name: p.name, color: ['--s1', '--s4', '--s3'][i], dash: [null, [5, 3], [2, 3]][i], pts: p.pts.map(q => [q[0], q[1]]) })), legendAlways: !!list && list.length > 1, label: 'Dose relative to plain water', marks: [], empty: 'Press Run to draw the dose against plain water.' });
      wb.words(null);
      if (!list) { put(outs, para('Press Run in the toolbar: the table of the run comes here.', 'small muted')); return; }
      put(outs, para(KEY, 'small'), tableU('br-mc-table', 'Dose relative to plain water (± one standard error of ' + K + ' independent chunks)', ['Where', 'At 2 cm', 'At 4 cm'], list.map(p => [p.name, pm(find(p, 2)), pm(find(p, 4))])));
      const q = find(list[0], 2); if (q) wb.words(h('span', { id: 'br-mc-first', text: 'First curve at 2 cm: ' + fix(q[1], 3) + ' of the dose in water.' }));
    }
    const runB = U().button({ id: 'br-mc-run', label: 'Run', icon: 'play', kind: 'primary', onClick: () => { if (!live) run(); else { stop(); say('Stopped.'); prog.textContent = 'Stopped. ' + (cur.cells ? 'The numbers are those of the run before.' : WAIT); } } });
    // the run is work, not motion: it goes on under reduced motion and while motion is paused, and only its end is drawn
    function run() {
      const n = st.n; live = { key: keyOf(), sc: scenario(), n: n, job: beyondJob(scenario(), n, 4) };
      prog.textContent = 'Running…'; runB.setLabel('Stop', 'stop');
      wb.run('Dose against plain water', ms => {
        if (!live) return true;
        const L = live, f = L.job.step(ms); prog.textContent = 'Running: ' + fix(100 * f, 0) + '% of ' + fmt.count(L.n * 2) + ' histories (test and reference together).';
        if (!L.job.finished()) return Math.min(0.999, f);
        lastMC = { key: L.key, n: L.n, K: L.job.K, cells: mapCells(L.job), list: beyondProfiles(L.job, L.sc) };
        live = null; runB.setLabel('Run', 'play'); shown();
        return true;
      }, { by: runB, stop: true });
    }
    function stop() { if (!live) return; live = null; runB.setLabel('Run', 'play'); wb.busy(false, { done: false }); }
    // the bench as it is set now, with the result of the last finished run when that was made with these settings
    function shown() {
      const r = lastMC && lastMC.key === keyOf() ? lastMC : null;
      cur.sc = scenario(); cur.cells = r && r.cells; show(r && r.list, r && r.K); stg.redraw(); stg.say();
      prog.textContent = r ? 'Done: ' + fmt.count(r.n) + ' histories per bench, ' + r.K + ' chunks.' : WAIT;
    }
    // another question or size: a result that belongs to other settings goes
    function changed() { if (live) { stop(); say('Run stopped: the bench has changed.'); } save(); info.textContent = explain(); shown(); }
    at.leave(stop);
    const g = at.dock('Bench', []);
    const sizes = { shield: segL('br-mc-thick', 'Tungsten thickness', [[2, '2 mm'], [3, '3 mm'], [5, '5 mm'], [8, '8 mm']], st.thick, v => { st.thick = +v; changed(); }),
      air: segL('br-mc-air', 'Air radius', [[0.75, '7.5 mm'], [1.5, '15 mm'], [2.5, '25 mm']], st.air, v => { st.air = +v; changed(); }),
      skin: segL('br-mc-depth', 'Source depth', [[0.5, '5 mm'], [1, '10 mm'], [2, '20 mm']], st.depth, v => { st.depth = +v; changed(); }) };
    const fits = () => { for (const k of Object.keys(sizes)) sizes[k].hidden = k !== st.kind; };
    put(g.body,
        segL('br-mc-kind', 'Question', [['shield', 'Tungsten shield'], ['air', 'Air gap'], ['skin', 'Near the skin']], st.kind, v => { st.kind = v; fits(); changed(); }),
        nucSeg('br-mc-nuc', 'Source', st, changed, ['ir192', 'co60', 'i125']), sizes.shield, sizes.air, sizes.skin,
        segL('br-mc-n', 'Histories', [[200000, '0.2 M'], [400000, '0.4 M'], [1000000, '1 M']], st.n, v => { st.n = +v; changed(); }));
    fits();
    at.primary(runB);
    at.panel('What water-based TG-43 does not know', [info, outs]);
    box.appendChild(cardL('How this is calculated, and how far to trust it',
      h('ul', { class: 'prose small' },
        h('li', { html: 'The engine is a 2D slice, uniform in the third direction, with 3D photon directions. So the source here is an <b>infinitely long uniform line of sources</b> (a very long row of closely spaced dwells), and the shield, the air cavity and the surface are infinitely long too. That is a fair model of a long uniform applicator. For such a line TG-43 gives the dose in <b>unlimited</b> water; the plain water here is only 14 cm across, and the scatter from beyond it is missing. For iridium-192 its dose is therefore lower than TG-43 gives: about 5% at 2 cm from the source, 10% at 4 cm and 13 to 14% at 5 cm (a separate photon calculation with the NIST absorption data, D-17). So a ratio to this plain water is not exactly the ratio to TG-43. The fall-off with distance is 1/r, not 1/r², so absolute doses mean nothing; only the ratio does.' }),
        h('li', { html: 'What is reported is a <b>ratio</b> to plain water, from the same engine. A real shield or cavity is finite and a real source is short: oblique photons that cross a long shield or cavity cross more of it than they would for a short one, so the effects here are larger than for a single dwell in a small applicator, and the ends of a real applicator are not represented.' }),
        h('li', { html: 'The iridium-192, cobalt-60 and caesium-137 radial dose function tables were computed with this engine on 15 December 2026 (coherent scattering sampled), the iodine-125 and palladium-103 tables before 14 December 2026 (D-19); there is no fluorescence, no source capsule or cable, photon lines approximate, cells 1 mm. The statistical error is shown; the model error is not.' }))));
    box.appendChild(limits('A teaching demonstration of direction and rough size of the corrections, not a dose calculation. Model-based dose calculation (TG-186) in a real planning system does this properly in three dimensions.'));
    changed(); wb.status(prog);
    const P = wb.panes([{ id: 'map', title: 'Dose map', el: cv, min: 340 }, { id: 'prof', title: 'Profiles', el: prof.el, min: 340 }]);
    paneTools(P, 0, stg.tools('br-mc'));
    wb.trace({ chart: prof.chart });
  }

  // =====================================================================================================
  // 11. Safety
  // =====================================================================================================
  // Broad-beam transmission of air kerma through concrete and lead: B(x) = [(1 + b/a) exp(a g x) - b/a]^(-1/g), x in mm (the form of Archer
  // et al. 1983). a, b (1/mm) and g are the published fits to the Monte Carlo data of Papagiannis et al. (2008), read in the authors' tables
  // (www.uv.es/fballest/RadProt, Concrete.xls and Lead.xls). Point source, 2 pi towards the barrier, down to B of about 1e-4.
  const BROAD = {
    ir192: { concrete: [0.01660, -0.009368, 1.159], lead: [0.1194, 0.1552, 0.4943] },
    cs137: { concrete: [0.01433, -0.007381, 0.8375], lead: [0.1126, -0.02455, 0.6767] },
    co60: { concrete: [0.01095, -0.005377, 0.8254], lead: [0.05810, -0.01814, 0.9608] },
  };
  // Broad-beam thickness (cm) that reduces the air kerma of a source (its photon lines, or its id) to a fraction B. NaN: no data for this pair.
  function shieldThickness(lines, matKey, B) {
    if (B >= 1) return 0;
    const id = typeof lines === 'string' ? lines : Object.keys(LINES).find(k => LINES[k] === lines), q = BROAD[id] && BROAD[id][matKey];
    if (!q) return NaN;
    const r = q[1] / q[0]; return Math.log((Math.pow(B, -q[2]) + r) / (1 + r)) / (q[0] * q[2]) / 10;
  }
  // The layer (cm) that the curve comes to at large attenuation: every further factor of ten.
  const lateLayer = (id, matKey) => Math.LN10 / BROAD[id][matKey][0] / 10;
  // The same for a narrow beam: only photons that have not interacted count. Too thin for a wall; the page shows it for comparison only.
  function narrowThickness(lines, matKey, B) {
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
  BL.brachy.shieldThickness = shieldThickness; BL.brachy.narrowThickness = narrowThickness; BL.brachy.lateLayer = lateLayer; BL.brachy.transitDose = transitDose;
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
      ['Under the written emergency plan, the trained clinician removes the applicator containing the source and places it in the emergency shielded container in the room, using long-handled tools.', 40, 0.8, 'good', 'Keep the source in the shielded room: remove the applicator into the nearby container before moving the patient out. Confirm its location by survey. Follow the rehearsed, applicator-specific plan (IAEA SSG-46, 5.135–5.136).'],
      ['Leave the patient in place and wait for the vendor engineer to arrive.', 900, 1.0, 'poor', 'The patient has a source in her; the staff stay near; the delay costs both.'],
      ['Remove the applicator by hand and carry it out.', 30, 0.2, 'poor', 'The source would be within centimetres of your hands and body. In this teaching scenario the unsafe attempt is stopped before applicator removal; the source remains in the patient during these 30 seconds.']]},
    { q: 'The source is in the container. What are the last steps?', o: [
      ['Survey the patient and container to confirm the source is removed and shielded, then move the patient out with a repeat survey. Survey and secure the room, restrict access, notify the responsible staff and regulator as required, and record the event.', 120, 3, 'good', 'The incident is not over until the source is confirmed shielded and the reports are made.'],
      ['Carry on with the next patient and write it up at the end of the week.', 30, 3, 'poor', 'A source incident must be reported promptly, and the afterloader must not be used until it is checked.'],
      ['Reset the afterloader and try one more treatment to make up the dose.', 60, 1.5, 'poor', 'Never reuse a unit that has had a failure until it has been repaired and tested.']]}];
  function safetyTab(at) {
    const st = STATE.sf, wb = at.wb, srcm = model('ir192', { gsrc: 'pub', useF: false }), cT = at.curve({ aspect: 0.55 }), cB = at.curve({ aspect: 0.55 }), ex = h('div', { class: 'stack' });
    const lines = LINES.ir192, kerma = d => st.sk * (st.wk / 60) / Math.pow(d / 100, 2) * st.occ, wall = d => shieldThickness(lines, st.mat, Math.min(1, st.limit / kerma(d)));
    function draw() {
      const away = st.away / 10, d = transitDose(srcm, st.sk, away, st.path, st.speed), dwell = srcm.rate(st.sk, away, 90) * st.t / 3600, tOne = st.path / st.speed;
      const Kun = kerma(st.d), B = Math.min(1, st.limit / Kun), x = wall(st.d), x10 = shieldThickness(lines, st.mat, 0.1), x100 = shieldThickness(lines, st.mat, 0.01);
      if (st.mat === 'lead' && st.wk >= 60 && st.occ >= 0.5 && x <= 2.5) W3.done('brachy-bunker', { stars: 1 + (x <= 2.0 ? 1 : 0) + (x <= 1.7 ? 1 : 0), value: x, unit: 'cm of lead' });
      at.read([
        { id: 'br-s-x', label: 'Barrier thickness', value: fix(x, 1), unit: 'cm', sub: 'of ' + st.mat + ', broad beam' },
        { id: 'br-s-kun', label: 'Kerma, no barrier', value: fix(Kun, 1), unit: 'µGy', sub: 'in air, a week, at ' + fix(st.d, 0) + ' cm' },
        { id: 'br-s-b', label: 'Transmission', value: sig(B, 3), sub: 'needed for ' + sig(st.limit, 3) + ' µGy a week' },
        { id: 'br-s-tvl', label: 'Tenth-value layer', value: fix(x10, 2), unit: 'cm', sub: 'first; hundredth: ' + fix(x100, 2) + ' cm' },
        { id: 'br-s-transit', label: 'Transit dose', value: fix(d, 4), unit: 'cGy', sub: 'out and back, ' + fix(2 * tOne, 2) + ' s' },
        { id: 'br-s-share', label: 'Transit dose as a share of one dwell', value: fix(100 * d / dwell, 3), unit: '%', sub: st.t + ' s dwell: ' + fix(dwell, 3) + ' cGy' }]);
      // the transit dose as the source travels: half() is the dose of one pass over the last p cm of the path
      const half = p => transitDose(srcm, st.sk, away, p, st.speed) / 2, all = half(st.path), pts = [];
      for (let i = 0; i <= 40; i++) { const f = i / 40; pts.push([f * tOne, all - half(st.path * (1 - f))]); }
      for (let i = 1; i <= 40; i++) { const f = i / 40; pts.push([(1 + f) * tOne, all + half(st.path * f)]); }
      cT.chart.set({ x: { label: 'time spent travelling, s', name: 'time', unit: 's', min: 0 }, y: { label: 'transit dose so far, cGy', unit: 'cGy', min: 0 }, legendAlways: true, label: 'Transit dose against the time the source spends travelling',
        series: [{ name: 'transit dose', color: '--s1', pts: pts }, markOf('this set-up, out and back', 2 * tOne, d)], marks: [{ x: tOne, label: 'at the dwell position' }] });
      // the thickness goes with the logarithm of the distance: the points are spaced so, from this room or 100 cm, the nearer
      const near = Math.min(100, st.d), far = Math.max(600, 1.5 * st.d), wl = [];
      for (let i = 0; i <= 60; i++) { const q = near * Math.pow(far / near, i / 60); wl.push([q, wall(q)]); }
      cB.chart.set({ x: { label: 'distance to the occupied point, cm', name: 'distance', unit: 'cm', min: 0 }, y: { label: 'thickness of ' + st.mat + ', cm', unit: 'cm', min: 0 }, legendAlways: true, label: 'Barrier thickness against distance', empty: 'No barrier is needed at these settings.', marks: [{ x: st.d, label: 'this room' }],
        series: [{ name: st.mat, color: '--s1', pts: wl }, markOf('this room', st.d, x)] });
    }
    // Old saved completions after an unsafe third choice did not establish recovery.
    if (st.log.length > 3 && st.log[2] !== 0 && st.recovered !== true) { st.log = st.log.slice(0, 3); save(); }
    const needsRecovery = () => st.log.length >= 3 && st.log[2] !== 0 && st.recovered !== true;
    // the stuck source: each answer stays with what it cost, and the next question comes under it
    function drawExercise() {
      const SK = st.sk; let tsec = 0, pat = 0, staff = 0;
      st.log.forEach((c, i) => { const o = STUCK[i].o[c]; tsec += o[1]; if (i < 3) { pat += srcm.rate(SK, 1, 90) * o[1] / 3600; staff += SK / (o[2] * 100) ** 2 * o[1] / 3600; } });
      if (st.log[2] !== 0 && st.recovered === true) {
        const o = STUCK[2].o[0]; tsec += o[1];
        pat += srcm.rate(SK, 1, 90) * o[1] / 3600;
        staff += SK / (o[2] * 100) ** 2 * o[1] / 3600;
      }
      // The last question starts after source recovery. Dose totals cover the unshielded phase only;
      // residual container leakage and dose during patient removal are not modelled.
      // S_K in cGy cm2/h: air kerma rate at d cm is S_K / d^2 cGy/h; the line above is cGy
      const stage = st.log.length;
      put(ex, h('div', { class: 'ui-tiles' }, [['br-s-el', 'Elapsed since the alarm', fix(tsec / 60, 1), 'min', 'the time your choices took'], ['br-s-pat', 'Dose to tissue 1 cm from the source', fix(pat, 1), 'cGy', 'before source shielding'], ['br-s-staff', 'Dose to staff so far', fix(staff * 10, 2), 'mGy', 'before source shielding; no shield credit']].map(q => U().tile({ id: q[0], label: q[1], value: q[2], unit: q[3], sub: q[4] }))));
      for (let i = 0; i < Math.min(stage + 1, needsRecovery() ? 3 : STUCK.length); i++) {
        const S = STUCK[i], done = i < stage, chosen = st.log[i], q = h('div', { class: 'br-q', role: 'group', 'aria-labelledby': 'br-sf-q' + i }, h('p', { class: 'prose', id: 'br-sf-q' + i, text: (i + 1) + '. ' + S.q }));
        S.o.forEach((o, j) => {
          const mine = done && chosen === j;
          q.appendChild(h('button', { class: 'btn br-opt' + (mine ? ' is-chosen' : ''), type: 'button', id: 'br-sf-' + i + '-' + j, 'aria-disabled': done ? 'true' : null, on: { click: () => { if (i !== st.log.length) return; st.log.push(j); save(); drawExercise(); told(i); } } }, h('span', { text: o[0] }), mine ? U().badge('Your choice', o[3] === 'good' ? 'good' : 'warn') : null));
          if (mine) q.appendChild(h('div', { class: 'callout' + (o[3] === 'good' ? '' : ' warn') }, h('p', { class: 'small', id: 'br-sf-why' + i, text: (o[3] === 'good' ? 'Good choice. ' : 'Poor choice. ') + o[4] + ' (about ' + o[1] + ' s at ' + o[2] + ' m)' })));
        });
        ex.appendChild(q);
      }
      if (needsRecovery()) {
        ex.appendChild(h('div', { class: 'callout warn' },
          h('p', { text: 'Recovery is still required: the source remains in the patient. Waiting has not recovered it; this exercise stops the unsafe carry-out attempt before removal. Complete the rehearsed recovery before survey. The next action adds 40 s at 0.8 m to elapsed time and unshielded exposure.' }),
          U().button({ id: 'br-sf-recover', label: STUCK[2].o[0][0], onClick: () => { if (!needsRecovery()) return; st.recovered = true; save(); drawExercise(); told(2); } })));
      }
      if (st.log.length >= 3 && st.log[2] !== 0 && st.recovered === true) ex.appendChild(h('p', { class: 'small', id: 'br-sf-recovered', text: 'Corrective recovery completed: applicator placed in the shielded container in the room. Added 40 s at 0.8 m; exposure totals include this recovery.' }));
      if (stage >= STUCK.length) {
        const good = st.log.filter((c, i) => STUCK[i].o[c][3] === 'good').length;
        W3.done('brachy-stuck-source', { stars: good >= STUCK.length ? 3 : good >= STUCK.length - 1 ? 2 : 1, value: good, unit: 'of ' + STUCK.length });
        ex.appendChild(h('div', { class: 'callout' }, h('p', { id: 'br-sf-end', text: 'Finished: ' + good + ' of ' + STUCK.length + ' decisions were the better ones. Total time ' + fix(tsec / 60, 1) + ' min; staff dose ' + fix(staff * 10, 2) + ' mGy; tissue near the source ' + fix(pat, 1) + ' cGy. Doing it the best way at every step would have taken about ' + fix(STUCK.reduce((s, q) => s + q.o[0][1], 0) / 60, 1) + ' min.' })));
      }
      if (stage) ex.appendChild(U().button({ id: 'br-sf-reset', label: 'Start again', onClick: () => { st.log = []; st.recovered = false; save(); drawExercise(); const b = BL.$('br-sf-0-0'); if (b) b.focus(); } }));
    }
    // after an answer: its reason is said once, and the keyboard goes on to the next question (or to Start again)
    function told(i) {
      const why = BL.$(i === 2 && st.log[2] !== 0 && st.recovered === true ? 'br-sf-recovered' : 'br-sf-why' + i), last = i + 1 >= STUCK.length, fin = BL.$('br-sf-end');
      if (why && U().announce) U().announce(why.textContent + (last && fin ? '. ' + fin.textContent : needsRecovery() ? '. Source still in the patient. Corrective recovery is required before survey.' : '. Next question.'));
      const b = BL.$(last ? 'br-sf-reset' : needsRecovery() ? 'br-sf-recover' : 'br-sf-' + (i + 1) + '-0'); if (!b) return;
      b.focus({ preventScroll: true });
      // the reason and the answer with the focus both stay in the window; when they do not fit, the answer does
      for (const e of [why, b]) if (e && e.scrollIntoView) e.scrollIntoView({ block: 'nearest' });
    }
    at.dock('Source', [num('br-s-sk', 'Air-kerma strength', st.sk, 'U', 'any', v => { st.sk = v; save(); draw(); drawExercise(); }, { min: 1 })]);
    at.dock('Room shielding, a quick estimate', [
      segL('br-s-mat', 'Barrier material', [['concrete', 'Concrete'], ['lead', 'Lead']], st.mat, v => { st.mat = v; save(); draw(); }),
      num('br-s-wk', 'Source-on time per week', st.wk, 'min', 5, v => { st.wk = v; save(); draw(); }, { min: 0 }),
      num('br-s-d', 'Distance to the occupied point', st.d, 'cm', 10, v => { st.d = v; save(); draw(); }, { min: 30 }),
      num('br-s-occ', 'Occupancy factor', st.occ, '', 0.05, v => { st.occ = v; save(); draw(); }, { min: 0.01, max: 1 }),
      num('br-s-lim', 'Weekly limit at that point', st.limit, 'µGy', 1, v => { st.limit = v; save(); draw(); }, { min: 0.1 })]);
    at.dock('Transit dose', [
      num('br-s-away', 'Distance of the point from the catheter', st.away / 10, 'cm', 0.5, v => { st.away = v * 10; save(); draw(); }, { min: 0.2, max: 30 }),
      num('br-s-path', 'Path length to the dwell position', st.path, 'cm', 1, v => { st.path = v; save(); draw(); }, { min: 1 }),
      num('br-s-speed', 'Source speed', st.speed, 'cm/s', 5, v => { st.speed = v; save(); draw(); }, { min: 1 }),
      num('br-s-t', 'Dwell time at the point', st.t, 's', 10, v => { st.t = v; save(); draw(); }, { min: 1 })], { collapsible: true });
    const pcSh = W3.predict({ id: 'br-pred-wall', prompt: 'For the room settings in "Room shielding, a quick estimate", how thick must the barrier be?', unit: 'cm', relative: true, tolerance: 0.25, format: v => fix(v, 1) },
      () => wall(st.d), v => { W3.step('brachy-bunker', 0); if (U().predictMark) U().predictMark(cB.chart, { x: st.d, y: v }); });
    if (pcSh) wb.predictSlot(pcSh);
    at.panel('Source stuck: a decision exercise', [
      para('A 10-curie-class iridium-192 source does not return after treatment. Each choice has a cost in seconds and a distance from the source; the exercise adds up the dose to the patient (at 1 cm from the source until recovery into the shielded container) and to you (air kerma at your distance, S_K ÷ d², no shielding). Your department\'s written emergency procedure is what applies in real life: this exercise is about the reasoning (time, distance, shielding), not a procedure.'),
      ex]);
    at.panel('How the room shielding is estimated', [
      para('Air kerma at the occupied point without a barrier = S_K × time ÷ distance², times occupancy. The barrier must reduce it to the weekly limit. Thickness comes from a published broad-beam transmission curve for iridium-192 in the barrier material (Papagiannis et al. 2008, Monte Carlo): it counts the photons scattered in the barrier as well as those that pass untouched. The first tenth-value layer is ' + fix(shieldThickness(lines, 'concrete', 0.1), 1) + ' cm of concrete or ' + fix(shieldThickness(lines, 'lead', 0.1), 1) + ' cm of lead. A narrow-beam calculation would give ' + fix(narrowThickness(lines, 'concrete', 0.1), 1) + ' and ' + fix(narrowThickness(lines, 'lead', 0.1), 1) + ' cm: a wall built to it would be too thin.'),
      h('p', { class: 'small muted', text: 'The default limit of 20 µGy per week is a typical figure for the public (about 1 mSv per year over 50 weeks); the limit and the occupancy come from your regulator and your design. In concrete the first tenth-value layer is thicker than the later ones, because scatter builds up; in lead it is thinner, because the softer lines go first. Tables with a single layer (about 15 cm of concrete) give the one for large attenuation, which is close to the later layers here (' + fix(lateLayer('ir192', 'concrete'), 1) + ' cm). Used for the first layer as well, it makes walls of up to about three layers too thin. The curve was calculated for transmissions down to about 0.0001; the material composition and density must match those in the shielding data used for a real design.' })]);
    at.panel('How the transit dose is found', [
      para('While the source travels along the catheter to and from its dwell position it irradiates the tissue it passes. For one dwell the transit dose is small; for a plan with many dwells and short times, or a point near the path far from the dwells, it adds up. The calculation integrates the TG-43 dose rate along a straight path, out and back, for a point at the dwell position\'s perpendicular distance from the catheter.'),
      h('p', { class: 'small muted', text: 'Iridium-192 with the published radial dose function and no anisotropy. The real transit dose also depends on the dwell sequence, where the source parks between dwells and the speed profile of the drive.' })]);
    at.limits('A teaching estimate. Transit dose uses an idealised path. The exercise is not a procedure. The barrier calculation uses one published broad-beam curve and a typical weekly limit, takes the distance as entered, ignores scatter from the room and the maze, and is not for design.');
    draw(); drawExercise();
    wb.panes([{ id: 'wall', title: 'Barrier', el: cB.el, min: 340 }, { id: 'transit', title: 'Transit dose', el: cT.el, min: 340 }]);
    wb.trace({ chart: cB.chart });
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
  function ownTab(at) {
    const st = STATE.own, wb = at.wb;
    const key = 'brachy-well', held = BL.importer.recall(key);
    let scan = held ? (held.scan || ownTake(held)) : [], from = held && held.name ? held.name : '';
    const cv = at.curve(), tblBox = h('div'), noteBox = h('div', { class: 'stack' }), status = h('p', { class: 'small', id: 'br-own-status' });
    at.picture(cv.el);
    function draw() {
      const r = ownWell(scan, st), sw = r.sw, haveStrength = isFinite(r.M) && isFinite(r.SK) && st.cert > 0;
      status.textContent = scan.length ? 'Your scan: ' + scan.length + ' readings' + (from ? ' from ' + from : '') + '.' : 'No scan loaded yet. Load your own readings, or the sample, or type repeat readings below.';
      at.read([
        { id: 'br-o-sk', label: 'Measured S_K at your measurement date', value: haveStrength ? fix(r.SK, 0) : '–', unit: 'U', sub: isFinite(r.typeA) ? '± ' + fix(100 * r.typeA, 2) + '% (k = 1, repeat readings only)' : haveStrength ? 'M × k_TP × N' : 'needs a scan or repeat readings' },
        { id: 'br-o-dev', label: 'Difference', value: haveStrength ? fix(100 * r.dev, 2) : '–', unit: '%', state: haveStrength ? (r.tolOK ? 'good' : 'bad') : '', stateLabel: r.tolOK ? 'within ±' + st.tol + '%' : 'outside ±' + st.tol + '%', sub: 'against certificate' },
        { id: 'br-o-exp', label: 'Certificate then', value: fix(r.exp, 0), unit: 'U', sub: fix(st.cert, 0) + ' U after ' + fix(st.days, 1) + ' d' },
        { id: 'br-o-zs', label: 'Sweet spot', value: sw ? fix(sw.zs, 2) : '–', unit: 'cm', sub: sw ? (sw.fitted ? 'parabola, ' + sw.nFit + ' points' : 'highest reading, no fit') : 'needs 3 readings' },
        { id: 'br-o-m', label: 'Reading used', value: isFinite(r.M) ? fix(r.M, 3) : '–', unit: 'nA', sub: isFinite(r.M) ? (/repeat/.test(r.src) ? 'from your repeats' : 'from the fitted peak') : 'no reading yet' },
        { id: 'br-o-k', label: 'k_TP', value: fix(r.kTP, 4), sub: fix(st.T, 1) + ' °C, ' + fix(st.P, 2) + ' kPa' },
        { id: 'br-o-back', label: 'Measured, decayed back to the certificate date', value: haveStrength ? fix(r.backToCert, 0) : '–', unit: 'U', sub: 'certificate: ' + fix(st.cert, 0) + ' U' }]);
      const series = [];
      if (scan.length) series.push({ name: 'your readings', color: '--s1', markers: 'circle', width: 0.001, pts: scan.slice().sort((a, b) => a[0] - b[0]) });
      if (sw && sw.fitted) { const c = sw.coef, z0 = sw.used[0][0], z1 = sw.used[sw.used.length - 1][0], f = []; for (let i = 0; i <= 40; i++) { const z = z0 + (z1 - z0) * i / 40; f.push([z, c[0] + c[1] * z + c[2] * z * z]); } series.push({ name: 'parabola near the peak', color: '--s4', dash: [5, 3], pts: f }); }
      cv.chart.set({ x: { label: 'source position along the well', name: 'position', unit: 'cm' }, y: { label: 'reading', unit: 'nA', min: 0 }, series: series, marks: sw ? [{ x: sw.zs, label: 'sweet spot' }] : [], legendAlways: true, label: 'Your well-chamber readings against source position, with the fitted peak', empty: 'Load a scan to see it here.' });
      if (haveStrength) {
        const lo = r.exp * (1 - r.tol), hi = r.exp * (1 + r.tol);
        put(tblBox, tableU('br-o-cmp', 'Comparison with the certificate', ['Quantity', ['Value', 'U'], 'Note'], [['Certificate decayed to your measurement date', fix(r.exp, 0), 'S_cert × 2^(−' + fix(st.days, 1) + ' d ÷ ' + fix(SRC[st.nuc].T, 3) + ' d)'], ['Expected range, ± ' + fix(st.tol, 1) + '%', fix(lo, 0) + ' to ' + fix(hi, 0), 'the tolerance is an example; use your protocol'], ['Your measurement', fix(r.SK, 0), 'M × k_TP × N' + (st.ko !== 1 ? ' × ' + st.ko : '')], ['Difference', fix(100 * r.dev, 2) + '%', r.tolOK ? 'within the tolerance' : 'outside the tolerance: check the set-up and repeat']], { text: [2] }));
      } else put(tblBox, para('The comparison with the certificate comes here once there are readings.', 'small muted'));
      BL.clear(noteBox);
      if (sw) {
        const rows = sw.pts.map(p => { const f = sw.coef ? sw.coef[0] + sw.coef[1] * p[0] + sw.coef[2] * p[0] * p[0] : NaN; const inFit = sw.used.indexOf(p) >= 0; return [fix(p[0], 2), fix(p[1], 4), inFit && sw.fitted ? fix(f, 4) : '', inFit && sw.fitted ? fix(100 * (p[1] / f - 1), 2) + '%' : '']; });
        noteBox.appendChild(tableU('br-o-fit', 'Scan readings and fit', [['Position', 'cm'], ['Reading', 'nA'], ['Fit', 'nA'], 'Reading ÷ fit − 1'], rows));
        if (isFinite(sw.halfWidth)) noteBox.appendChild(h('p', { class: 'small', id: 'br-o-flat', text: 'Flatness: by this fit the reading falls by 0.5% when the source sits ' + fix(sw.halfWidth * 10, 1) + ' mm from the sweet spot, so the position of the source in the well matters at the millimetre level.' }));
      }
    }
    const setDay = () => { save(); draw(); };
    function load() {
      BL.importer.open({ accept: ['table'], title: 'Your well-chamber scan', help: 'A table with the source position along the well and the charge-meter reading at each position. A header row is fine. Use phantom or equipment data only, nothing with patient names or numbers.', sample: ownSampleScan,
        columns: [{ id: 'pos', label: 'Position along the well', match: /pos|z|dist|depth/i, index: 0, units: [['cm', 1], ['mm', 0.1]] }, { id: 'reading', label: 'Charge-meter reading', match: /read|cur|charge|nA|M/i, index: 1, units: [['nA', 1], ['pA', 0.001], ['µA', 1000]] }],
        onData: res => {
          scan = ownTake(res); from = res.name || ''; res.scan = scan; BL.importer.remember(key, res, res.keep ? true : undefined);
          if (res.fromSample) { Object.assign(st, { nuc: OWN_SAMPLE.nuc, T: OWN_SAMPLE.T, P: OWN_SAMPLE.P, N: OWN_SAMPLE.N, cert: OWN_SAMPLE.cert, days: OWN_SAMPLE.days, tol: OWN_SAMPLE.tol, ko: 1, rep: '' }); ctls(); save(); }
          draw();
          const r = ownWell(scan, st), n = scan.length + (scan.length === 1 ? ' reading' : ' readings') + ' loaded.';
          if (U().announceResults) U().announceResults(isFinite(r.SK) && st.cert > 0 ? n + ' Measured S_K ' + fix(r.SK, 0) + ' U, ' + fix(100 * Math.abs(r.dev), 2) + '% ' + (r.dev < 0 ? 'below' : 'above') + ' the certificate, ' + (r.tolOK ? 'within ' : 'outside ') + st.tol + '%.' : n);
        } });
    }
    at.primary(U().button({ id: 'br-own-load', label: 'Load my readings', icon: 'download', kind: 'primary', onClick: load }));
    at.tool(BL.importer.clearButton(key, () => { scan = []; from = ''; draw(); }));
    const g1 = at.dock('Your readings', []), g2 = at.dock('Chamber and air', []), g3 = at.dock('Source and certificate', []);
    function ctls() {
      const rep = h('textarea', { class: 'input', id: 'br-own-rep', rows: '3' }); rep.value = st.rep || '';
      const repF = U().valued(U().field('Repeat readings at the sweet spot', rep, { id: 'br-own-rep', hint: 'Optional, in nA: one per line, or separated by commas.' }), () => rep.value, v => { rep.value = v; st.rep = v; setDay(); });
      if (!repF.id) repF.id = 'br-own-rep-field';
      rep.addEventListener('input', () => { st.rep = rep.value; setDay(); repF.emit(rep.value); });
      put(g1.body, status, repF, BL.importer.privacyNote());
      put(g2.body,
        num('br-o-T', 'Chamber temperature', st.T, '°C', 0.5, v => { st.T = v; setDay(); }, { min: 0, max: 50 }),
        num('br-o-P', 'Air pressure', st.P, 'kPa', 0.1, v => { st.P = v; setDay(); }, { min: 60, max: 110 }),
        num('br-o-N', 'Calibration coefficient N (20 °C, 101.325 kPa)', st.N, 'U per nA', 1, v => { st.N = v; setDay(); }, { min: 0.001 }),
        num('br-o-ko', 'Other corrections (product)', st.ko, '', 0.001, v => { st.ko = v; setDay(); }, { min: 0.5, max: 2 }));
      put(g3.body,
        segL('br-o-nuc', 'Source', [['ir192', 'Ir-192'], ['co60', 'Co-60']], st.nuc, v => { st.nuc = v; setDay(); }),
        num('br-o-cert', 'Certificate air-kerma strength', st.cert, 'U', 100, v => { st.cert = v; setDay(); }, { min: 1 }),
        num('br-o-days', 'Days from the certificate date to the measurement', st.days, 'd', 1, v => { st.days = v; setDay(); }, { min: -3650, max: 3650 }),
        num('br-o-tol', 'Tolerance on the difference', st.tol, '%', 0.5, v => { st.tol = v; setDay(); }, { min: 0.1, max: 20 }));
    }
    at.panel('Readings against position', [tblBox, noteBox]);
    at.panel('What this analysis assumes', [
      h('ul', { class: 'prose small' },
        h('li', { html: 'The position column is in centimetres along the well (millimetres are converted) and the readings are charge-meter readings in one unit, nA here. N is the chamber coefficient for iridium-192 or cobalt-60 at 20 °C and 101.325 kPa, in U per nA; check that its unit matches yours.' }),
        h('li', { html: 'The sweet spot is the vertex of a parabola fitted to the readings within 3% of the largest one (at least three points). If you give repeat readings, their mean replaces the fitted peak value, and their scatter gives a repeat-reading (type A) uncertainty. Nothing else is in the uncertainty: ion recombination, the electrometer, the stem effect, source position and N itself are not.' }),
        h('li', { html: 'S<sub>K</sub> = M k<sub>TP</sub> N (and the other corrections you enter). The certificate is decayed with the half-life of the chosen nuclide (' + fix(SRC.ir192.T, 3) + ' d for Ir-192, the LNHB value used on the Sources tab) to the measurement date. A negative number of days means you measured before the certificate date.' }),
        h('li', { html: 'The tolerance is yours: many centres use about 3% for the check of a new source, a typical teaching value. Use the one in your department and national protocol.' }))]);
    at.limits('Your numbers are analysed here exactly as the simulated well-chamber day is. They stay in this browser tab, and are kept on this device only if you tick the box in the loading window. A passing check here is not a calibration: use your own procedure and the source certificate.');
    ctls(); draw();
    wb.trace({ chart: cv.chart });
  }

  // short names keep the nine page tabs on one row; the last entry is the part of the saved state a tab shows
  const TABS = [['sources', 'Sources', sourcesTab, 'src'], ['tg43', 'TG-43', tg43Tab, 't43'], ['dose', 'Dose', doseTab, 'dose'], ['plan', 'Planning', planTab, 'plan'],
    ['ldr', 'Seed implants', ldrTab, 'ldr'], ['cal', 'Calibration', calTab, 'cal'], ['own', 'My well data', ownTab, 'own'], ['mc', 'Beyond TG-43', mcTab, 'mc'], ['safety', 'Safety', safetyTab, 'sf']];
  const tabOf = id => TABS.find(t => t[0] === id);
  // one line under the stage: where to start on each page
  const TRY = { sources: 'set the source age to 74 days and watch the dwell time for the same dose roughly double.', tg43: 'move the point P around the source and watch the geometry, radial and anisotropy factors change.',
    dose: 'pick a distance and an angle and compare the dose rate with the point-source value.', plan: 'choose "Least-squares fit" for the dwell times and watch the coverage jump.',
    ldr: 'shrink the seed spacing and watch the seed count rise while the strength per seed falls.', cal: 'scan the well chamber, find the sweet spot, and compare the strength with the certificate.',
    own: 'load a well-chamber scan of your own, or use the sample, and check the strength against the certificate.', mc: 'switch on the tungsten shield and see what a water-based TG-43 calculation misses.',
    safety: 'work through the stuck-source exercise, then size a barrier for the room.' };

  // ---------- missions and predictions ----------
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
      const box = p.el.querySelector('input'), check = () => {
        if (box && (!box.value.trim() || !Number.isFinite(Number(box.value)))) { BL.toast('Type your prediction first.'); box.focus(); return; }
        const a = actual();
        if (!isFinite(a)) return;
        let r = null;
        try { r = p.reveal(a); } catch (e) { /* the card still shows the number */ }
        if (!r || r.predicted === null || r.predicted === undefined) { BL.toast('Type your prediction first.'); return; }   // reveal takes a typed number as the prediction
        if (after) after(r.predicted, a);
      };
      const btn = BL.ui.button({ id: o.id + '-check', label: 'Check my prediction', size: 'small', onClick: check });
      // the value is on the page already, so there is nothing to lock in and wait for: one button, and Enter does the same
      const lock = p.el.querySelector('#' + o.id + '-lock'); if (lock) lock.hidden = true;
      if (box) box.addEventListener('keydown', ev => { if (ev.key === 'Enter' && p.state && p.state() === 'locked') check(); });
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
      goal: 'On the Planning page, with the cylinder of 3 cm diameter and 6 cm active length, choose the dwell-time method that covers at least 75 % of the target area with the prescription isodose.',
      steps: ['Predict the coverage with the current method', 'Try the other dwell-time methods', 'Reach 75 % coverage'],
      hint: 'Equal and geometric times leave the ends of a line of dwells underdosed; a fit to the dose points weighs them up.',
      learn: 'A dwell at the end of a line has neighbours on one side only, so equal times underdose the ends. Optimisation lengthens the end dwells, which covers the target at the price of hotter spots.',
      stars: ['Coverage at least 75 %', 'D90 at least 85 % of the prescription', 'Area at 150 % or more under 15 %'] },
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
  BL.addPresets('brachy', PRESETS.map(p => ({ id: p.id, title: p.title, group: tabOf(p.tab)[1] })));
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
    bt_papa: { cite: 'Papagiannis P, Baltas D, Granero D, Pérez-Calatayud J, Gimeno J, Ballester F, Venselaar JLM (2008). Radiation transmission data for radionuclides and materials relevant to brachytherapy facility shielding. Medical Physics 35, 4898-4906. (Read here: the authors\' data tables, www.uv.es/fballest/RadProt.)', kind: 'data', free: true, checked: true },
    bt_balvert: { cite: 'Balvert M, Gorissen BL, den Hertog D, Hoffmann AL (2016). Dwell time modulation restrictions do not necessarily improve treatment plan quality for prostate HDR brachytherapy. arXiv:1602.07174.', kind: 'paper', free: true, checked: true },
    bt_tg43: { cite: 'Nath R, Anderson LL, Luxton G, Weaver KA, Williamson JF, Meigooni AS (1995). Dosimetry of interstitial brachytherapy sources: recommendations of the AAPM Radiation Therapy Committee Task Group No. 43. Medical Physics 22, 209-234.', kind: 'report', free: false, checked: true },
    bt_tg43u1: { cite: 'Rivard MJ, Coursey BM, DeWerd LA, Hanson WF, Huq MS, Ibbott GS, Mitch MG, Nath R, Williamson JF (2004). Update of AAPM Task Group No. 43 Report: a revised AAPM protocol for brachytherapy dose calculations. Medical Physics 31, 633-674.', kind: 'report', free: false, checked: true },
    bt_hebd: { cite: 'Perez-Calatayud J, Ballester F, Das RK, DeWerd LA, Ibbott GS, Meigooni AS, Ouhib Z, Rivard MJ, Sloboda RS, Williamson JF (2012). Dose calculation for photon-emitting brachytherapy sources with average energy higher than 50 keV: report of the AAPM and ESTRO. Medical Physics 39, 2904-2929.', kind: 'report', free: false, checked: true },
    bt_clrp: { cite: 'Taylor REP, Rogers DWO (2008). EGSnrc Monte Carlo calculated dosimetry parameters for 192Ir and 169Yb brachytherapy sources. Medical Physics 35, 4933–4944. TG-43 parameter database page, Carleton Laboratory for Radiotherapy Physics (physics.carleton.ca/clrp).', kind: 'paper', free: true, checked: true },
    bt_saf20: { cite: 'Safigholi H, Chamberland MJP, Taylor REP, Allen CH, Martinov MP, Rogers DWO, Thomson RM (2020). Update of the CLRP TG-43 parameter database for low-energy brachytherapy sources. arXiv:2005.02842.', kind: 'paper', free: true, checked: true },
    bt_lnhb: { cite: 'LNE-LNHB/CEA. Table de Radionucleides: recommended nuclear decay data, one table per nuclide (www.lnhb.fr/nuclides).', kind: 'data', free: true, checked: false },
    bt_saf23: { cite: 'Safigholi H, Chamberland MJP, Taylor REP, Martinov MP, Rogers DWO, Thomson RM (2022). Update of the CLRP Monte Carlo TG-43 parameter database for high-energy brachytherapy sources. arXiv:2212.03948.', kind: 'paper', free: true, checked: true } });

  // the zoom keys of a picture stand in the title band of its pane
  function paneTools(P, i, tools) {
    const t = P && P.panes[i] && P.panes[i].querySelector('.wb-pane-title');
    if (t) t.appendChild(h('div', { class: 'wb-pane-tools' }, tools));
  }
  const CSS = '.br-q{display:grid;grid-template-columns:minmax(0,1fr);gap:var(--sp-2);justify-items:start;padding-top:var(--sp-3);border-top:1px solid var(--line)}' +
    '.br-q .br-opt{justify-content:flex-start;text-align:left;white-space:normal;height:auto;max-width:min(72ch,100%);padding-block:var(--sp-2)}' +
    // the names of the pictures keep to one row, a table as records keeps its caption whole
    '#brachy-words{max-width:72ch}#brachy .wb-pane-switch{flex:none;flex-wrap:nowrap}#brachy .wb-pane-switch>*{flex:none}#brachy [id$="-card"]>.btn{justify-self:start;align-self:start}' +
    '#view[data-tier="compact"] #brachy .tbl.stackable>caption{display:block}' +
    // long column heads wrap, and the names of the rows stay readable beside many numbers
    '#brachy .ui-table:not(.stackable)>thead th,#view:not([data-tier="compact"]) #brachy .ui-table>thead th{white-space:normal;vertical-align:bottom}#brachy .ui-table>tbody>tr>th[scope="row"]:not(:only-child){min-width:min(9em,34vw)}' +
    '#brachy .wb-tiles .ui-tile-label .sym{text-transform:none;letter-spacing:0}' +
    '.br-q .br-opt.is-chosen{box-shadow:inset 0 0 0 2px var(--accent);color:var(--ink)}';
  // The address of a tab: the set-up that shows what the tab shows now; a tab (or an applicator, or a question) with no set-up
  // of its own has the tab's id as its address.
  function placeOf(tab) {
    if (tab === 'plan') return PRESETS.some(p => p.id === STATE.plan.kind) ? STATE.plan.kind : 'plan';
    if (tab === 'mc') return STATE.mc.kind === 'shield' ? 'shielded' : 'mc';
    const p = PRESETS.find(q => q.tab === tab); return p ? p.id : tab;
  }
  // all that the controls of the open tab fix, as one string: Reset set-up tells from it whether anything has changed
  function stateNow() {
    const key = tabOf(STATE.tab)[3], o = Object.assign({}, STATE[key]); for (const k of ['setup', 'day', 'log', 'step']) delete o[k];
    if (o.hand) o.hand = Object.keys(o.hand).filter(k => o.hand[k] !== 1).map(k => k + ' ' + o.hand[k]);
    return key + JSON.stringify(o);
  }
  // A set-up puts back every control it shows. Readings, the answers of the exercise and the trainee's own data are results: they stay.
  const KEPT = { cal: ['day', 'log'], safety: ['log'], own: ['rep'] };
  function applySetup(pre) {
    const key = tabOf(pre.tab)[3];
    const o = JSON.parse(JSON.stringify(DEF[key])); for (const k of KEPT[pre.tab] || []) o[k] = STATE[key][k];
    STATE[key] = Object.assign(o, pre.patch ? pre.patch[key] : null, key === 'plan' ? { setup: pre.id } : null); save();
  }
  let leaveTab = null;
  BL.views.brachy = {
    enter(root, arg) {
      W3.add(MISSIONS); BL.addStyle('brachy', CSS);
      STATE = loadState();
      const pre = PRESETS.find(p => p.id === arg), named = pre ? pre.tab : tabOf(arg) ? arg : null;
      if (named) STATE.tab = named;
      if (!tabOf(STATE.tab)) STATE.tab = 'sources';
      const presets = { view: 'brachy', current: pre ? pre.id : null, state: stateNow };
      const wb = U().workbench({ id: 'brachy', title: 'Brachytherapy',
        purpose: 'Sources, TG-43 dose calculation, planning and safety. Radioactive sources placed in or next to the target: how their strength decays, how the dose is calculated from a few tabulated functions, how dwell times are planned and checked, and what the formalism does not know.',
        presets: presets,
        limits: 'A teaching bench: TG-43 in unbounded water, invented chambers and templates, no patient anatomy. Prescriptions and tolerances are examples; use your own protocol and the source certificate for any real work.',
        about: [h('p', { text: 'Dose is the sum over dwell positions of the TG-43 dose rate times the dwell time. The radial dose function of iridium-192 and the iodine-125 seed are published values; the other radial functions are computed by this program with its own Monte Carlo, and the iridium anisotropy is the CLRP 2008 microSelectron-v2 table (1–20 cm, with unvalidated boundary holding outside). Measured numbers that you type in are analysed by the same functions as the simulated ones, and are shown beside the tolerance. The page makes no network calls.' })] });
      BL.calmL2.setup(wb);
      root.appendChild(wb.root);
      if (arg && !named && BL.unknownArg) BL.unknownArg('brachy', arg);
      // a set-up is applied when it is picked; on Back the trainee's values stay (the three plans share one place: a plan of another set-up is put back)
      // plan.setup is the address the plan was last shown under
      const fresh = wb.setup(pre ? pre.id : null, () => { if (pre) applySetup(pre); });
      if (pre && !fresh && pre.tab === 'plan' && STATE.plan.setup && STATE.plan.setup !== pre.id) applySetup(pre);
      function show(t) {
        if (leaveTab) leaveTab();
        STATE.tab = t; save();
        wb.panes(null); wb.clearOwn(); wb.primary(null); wb.strip.clear(); wb.words(null); wb.predictSlot(null); wb.status(null); wb.trace(null);
        if (BL.trace && BL.trace.clear) BL.trace.clear(wb.root);
        for (const k of ['rail', 'stage', 'panels']) BL.clear(wb[k]);
        const at = placesOf(wb); leaveTab = () => { leaveTab = null; at.off(); };
        tabOf(t)[2](at);
        BL.calmL2.hint(wb, 'br-try', TRY[t]);
      }
      wb.topics(U().tabs({ id: 'brachy-tab', label: 'Brachytherapy pages', items: TABS.map(t => [t[0], t[1]]), value: STATE.tab, panel: wb.root.querySelector('.wb-body'), onChange: t => {
        const to = placeOf(t), known = PRESETS.some(p => p.id === to); if (t === 'plan') STATE.plan.setup = to;
        presets.current = known ? to : null; BL.link('brachy-' + to, known ? '' : tabOf(t)[1]);
        if (wb.chips && wb.chips.setCurrent) wb.chips.setCurrent(presets.current);
        show(t);
        const I = U().workbenchNow && U().workbenchNow(); if (I && I.snapNow) I.snapNow();      // Reset set-up knows this tab's controls too
      } }));
      show(STATE.tab);
    },
    leave() { if (leaveTab) leaveTab(); },
  };
  // @@UI@@
})();
