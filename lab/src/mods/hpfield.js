/* Beamline Lab: Survey and field lab (health physics and radiation safety). Five workbenches on one page:
 *   1 survey instruments (energy response, dead time and saturation, response time, calibration with a reference source,
 *     a walk-around survey with hidden sources, and the trainee's own survey readings);
 *   2 contamination monitoring (probe efficiency, distance, background, minimum detectable activity, wipe tests);
 *   3 counting and detection limits (Currie limits, counting times, a simulated gamma spectrum, efficiency calibration,
 *     and the trainee's own counts and spectrum);
 *   4 external dose from sources (point, line, disc and volume, shielding with a Monte Carlo buildup, beta shielding with
 *     bremsstrahlung, time, distance and shielding for a task);
 *   5 air sampling (volume, filter, decay correction, radon progeny, derived air concentration).
 * Numbers come from this program's own engine (NIST photon tables for air, water, lead, concrete and others, and the Monte
 * Carlo transport), from physics derived in the text, or are labelled typical. Nuclide data are rounded teaching values.
 * The pure functions are in BL.hpfield so that tests and tutorials reproduce the numbers. No patient or vendor data. */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt;

  // ============================================================================================================
  // 1. Data: nuclides (typical teaching values, rounded), instruments, materials
  // ============================================================================================================
  const YR = 3.15576e7, DAY = 86400, HR = 3600, MIN = 60;
  // lines: [energy MeV, photons per decay]. Rounded values for teaching; check the evaluated nuclear data before real work.
  // Every photon above 50 keV that adds 0.3 % or more to the air kerma is listed (K X-rays of Os and Pt with Ir-192 too; close lines are
  // taken together), after the LNHB decay data tables. Softer X-rays are left out: Cs-137, I-131, Ba-133, Am-241. Their transmission depends on the source capsule.
  const NUC = {
    cs137: { name: 'Cs-137 (with Ba-137m)', short: 'Cs-137', T: 30.1 * YR, lines: [[0.662, 0.85]] },
    co60: { name: 'Co-60', short: 'Co-60', T: 5.27 * YR, lines: [[1.173, 1.0], [1.332, 1.0]] },
    am241: { name: 'Am-241', short: 'Am-241', T: 432 * YR, lines: [[0.0595, 0.36]], alpha: 5.49 },
    ba133: { name: 'Ba-133', short: 'Ba-133', T: 10.5 * YR, lines: [[0.053, 0.02], [0.081, 0.36], [0.276, 0.07], [0.303, 0.18], [0.356, 0.62], [0.384, 0.09]] },
    na22: { name: 'Na-22', short: 'Na-22', T: 2.60 * YR, lines: [[0.511, 1.8], [1.275, 1.0]] },
    i131: { name: 'I-131', short: 'I-131', T: 8.02 * DAY, lines: [[0.080, 0.026], [0.284, 0.06], [0.364, 0.82], [0.637, 0.074], [0.723, 0.018]] },
    tc99m: { name: 'Tc-99m', short: 'Tc-99m', T: 6.01 * HR, lines: [[0.1405, 0.89]] },
    ir192: { name: 'Ir-192', short: 'Ir-192', T: 73.8 * DAY, lines: [[0.065, 0.105], [0.076, 0.029], [0.206, 0.033], [0.296, 0.29], [0.308, 0.30], [0.317, 0.83], [0.374, 0.007], [0.416, 0.007], [0.468, 0.48], [0.485, 0.036], [0.589, 0.045], [0.604, 0.082], [0.612, 0.053], [0.885, 0.003]] },
    f18: { name: 'F-18', short: 'F-18', T: 109.8 * MIN, lines: [[0.511, 1.94]] },
    k40: { name: 'K-40', short: 'K-40', T: 1.25e9 * YR, lines: [[1.461, 0.107]] }
  };
  const GAMMA_IDS = ['cs137', 'co60', 'am241', 'ba133', 'na22', 'i131', 'tc99m', 'ir192', 'f18'];
  // beta emitters: maximum energy (MeV), typical values rounded
  const BETA = {
    c14: { name: 'C-14', emax: 0.156 }, s35: { name: 'S-35', emax: 0.167 }, tl204: { name: 'Tl-204', emax: 0.764 },
    p32: { name: 'P-32', emax: 1.71 }, y90: { name: 'Y-90 (with Sr-90)', emax: 2.28 }
  };
  const ALPHA = { am241: { name: 'Am-241', E: 5.49 }, pu239: { name: 'Pu-239', E: 5.16 }, cm244: { name: 'Cm-244', E: 5.80 } };
  // natural background lines used in the simulated spectra: [energy MeV, relative rate], illustrative
  const BGLINES = [[0.2952, 0.5], [0.3519, 0.9], [0.511, 0.5], [0.6093, 0.8], [0.9112, 0.3], [1.1203, 0.25], [1.4608, 1.6], [1.7645, 0.25], [2.6145, 0.35]];

  const MATKEYS = { lead: 'Lead', concrete: 'Concrete', iron: 'Iron (steel)', water: 'Water', aluminium: 'Aluminium', tungsten: 'Tungsten', copper: 'Copper' };
  const mat = key => BL.B.MATS.find(m => m.key === key);
  const lam = T => Math.LN2 / T;

  // ============================================================================================================
  // 2. Random numbers and small numerical helpers (seeded, so an exercise can be repeated)
  // ============================================================================================================
  function rng(seed) {
    let a = (Math.imul((seed | 0) + 1, 2654435761) + 12345) >>> 0, spare = null;
    const u = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    for (let i = 0; i < 4; i++) u();
    const g = () => { if (spare !== null) { const s = spare; spare = null; return s; } let x, y, r; do { x = 2 * u() - 1; y = 2 * u() - 1; r = x * x + y * y; } while (r >= 1 || r === 0); const f = Math.sqrt(-2 * Math.log(r) / r); spare = y * f; return x * f; };
    const poisson = m => {
      if (!(m > 0)) return 0;
      if (m < 30) { const L = Math.exp(-m); let k = 0, p = 1; do { k++; p *= u(); } while (p > L); return k - 1; }
      return Math.max(0, Math.round(m + Math.sqrt(m) * g()));
    };
    return { u: u, g: g, poisson: poisson };
  }
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const barWord = (btn, w) => { btn.setAttribute('data-short', w); return btn; };   // the word of a main button in the phone's bar
  const erfc = x => (BL.stats && BL.stats.erfc ? BL.stats.erfc(x) : 1 - Math.tanh(1.2 * x));
  const zOf = p => BL.stats.normalInv(p);

  // ============================================================================================================
  // 3. Photon physics from the engine's NIST tables
  // ============================================================================================================
  const kermaConst = {};                       // cache
  // mass energy-absorption coefficient of air, cm2/g
  const muenAir = E => mat('air').muEn(E);
  // Air-kerma rate constant, uGy m2 / (MBq h): sum over lines of y E (mu_en/rho)_air / (4 pi)
  function gammaK(id) {
    if (kermaConst[id] !== undefined) return kermaConst[id];
    let s = 0;
    for (const l of NUC[id].lines) s += l[1] * l[0] * 1.602176634e-13 * muenAir(l[0]) * 0.1;     // Gy m2 per decay (before 1/(4 pi d2))
    kermaConst[id] = s * 1e6 / (4 * Math.PI) * 3600 * 1e6;                                         // MBq, per hour, in uGy
    return kermaConst[id];
  }
  // air-kerma rate (uGy/h) at distance d (m) from a point source of A MBq
  const pointRate = (id, A, d) => gammaK(id) * A / (d * d);
  function decayed(id, A0, days) { return A0 * Math.exp(-lam(NUC[id].T) * days * DAY); }

  // narrow-beam dose-weighted transmission of a nuclide's lines through a slab: sum w exp(-mu t) with w = y E mu_en(water)
  function narrowT(id, key, t, lines) {
    const m = mat(key), ls = lines || NUC[id].lines, w = mat('water');
    let num = 0, den = 0;
    for (const l of ls) { const wt = l[1] * l[0] * w.muEn(l[0]); num += wt * Math.exp(-m.muRho(l[0]) * m.rho * t); den += wt; }
    return num / den;
  }
  const mu1 = (key, E) => mat(key).muRho(E) * mat(key).rho;               // linear attenuation coefficient, 1/cm
  // half-value and tenth-value layers (cm) of a nuclide, from the narrow-beam dose-weighted transmission (bisection)
  function layer(id, key, frac) {
    let lo = 0, hi = 1;
    while (narrowT(id, key, hi) > frac && hi < 1e4) hi *= 2;
    for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (narrowT(id, key, mid) > frac) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  }

  // ---- Monte Carlo of a broad beam through a slab, tallied as energy in a water layer behind it ----------------
  // Mirror edges make the slab laterally infinite, so this is a broad beam. Dose buildup = MC / narrow-beam.
  // A job runs in small steps so that a page can slice it over animation frames: job.step() returns true when finished.
  const slabCache = {};
  function slabStart(o) {
    const B = BL.B, id = mat('vacuum').index, M = mat(o.mat), wa = mat('water');
    const t = Math.max(0, o.t), layerT = o.layer || 2, hh = o.h || clamp(t / 40, 0.1, 0.3), ny = 6;
    const gap = 0.3, nx = Math.ceil((gap + t + layerT + 0.2) / hh);
    const W = B.createWorld(nx, ny, hh, {});
    const c0 = Math.round(gap / hh), c1 = c0 + Math.max(0, Math.round(t / hh)), c2 = c1 + Math.max(1, Math.round(layerT / hh));
    for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) {
      const k = iy * nx + ix;
      if (ix >= c0 && ix < c1 && !o.open) W.mat[k] = M.index; else if (ix >= c1 && ix < c2) { W.mat[k] = wa.index; W.reg[k] = 1; } else W.mat[k] = id;
    }
    W.mirrorY = true; W.ecut = 0.2;                           // electrons below 0.2 MeV stop where they are made
    const beam = { q: 0, lines: o.lines.map(l => [l[0], l[1]]), x: 0.01, y: ny * hh / 2, width: ny * hh, angle: 0 }, N = o.n || 20000, seed = o.seed === undefined ? 12345 : o.seed;
    let done = 0, started = false;
    return { N: N, step(chunk) {
      if (!started) { B.seed(seed); started = true; }
      const n = Math.min(chunk || 250, N - done); B.run(W, beam, n); done += n; return done >= N;
    }, progress: () => done / N, result: () => B.reading(W, 1, 0) };
  }
  function runJob(job, chunk) { while (!job.step(chunk || 2000)); return job.result(); }
  // The open-beam reference for a nuclide and histories, cached
  function slabOpen(lines, n, seed) {
    const ck = [lines.length, lines[0][0], lines[lines.length - 1][0], n, seed].join('|');
    return slabCache[ck] || (slabCache[ck] = runJob(slabStart({ mat: 'lead', t: 1, open: true, lines: lines, n: n, seed: seed, h: 0.1 })));
  }
  // Assemble the numbers from a finished job. open: the open-beam reading.
  function slabNumbers(id, key, t, lines, r, open, n) {
    const Tn = narrowT(id, key, t, lines), R = open.mean > 0 ? r.mean / open.mean : NaN;
    const relErr = open.mean > 0 && r.mean > 0 && isFinite(r.err) ? Math.sqrt(Math.pow(r.err / r.mean, 2) + (isFinite(open.err) ? Math.pow(open.err / open.mean, 2) : 0)) : Infinity;
    const Bf = R / Tn;
    return { T: Tn, R: R, Rerr: R * relErr, B: Bf, Berr: Bf * relErr, n: n, t: t };
  }
  // Synchronous version (used by tests and by anything that can wait)
  function slabMC(o) {
    const id = o.nuc, lines = o.lines || NUC[id].lines, n = o.n || 20000, seed = o.seed === undefined ? 12345 : o.seed;
    const open = slabOpen(lines, n, seed), r = o.t > 0 ? runJob(slabStart({ mat: o.mat, t: o.t, lines: lines, n: n, seed: seed + 1 })) : open;
    return slabNumbers(id, o.mat, o.t, lines, r, open, n);
  }

  // ---- beta spectrum (allowed shape without the Coulomb correction) and the bremsstrahlung from a shield ----------
  function betaLines(emax, nb) {
    const n = nb || 24, out = [], me = 0.511;
    for (let i = 0; i < n; i++) {
      const E = (i + 0.5) / n * emax, p = Math.sqrt(E * E + 2 * E * me), W = E + me, w = p * W * Math.pow(emax - E, 2);
      out.push([E, w]);
    }
    const s = out.reduce((a, l) => a + l[1], 0);
    return out.map(l => [Math.max(l[0], 0.01), l[1] / s]);
  }
  const betaMean = emax => { const L = betaLines(emax); return L.reduce((a, l) => a + l[0] * l[1], 0); };
  function betaStart(o) {
    const B = BL.B, M = mat(o.mat), vac = mat('vacuum').index, col = mat('collector').index, hh = clamp(o.t / 25, 0.01, 0.1), ny = 6;
    const gap = 0.2, nx = Math.ceil((gap + o.t) / hh) + 3, c0 = Math.round(gap / hh), c1 = c0 + Math.max(1, Math.round(o.t / hh));
    const W = B.createWorld(nx, ny, hh, {});
    for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) {
      const k = iy * nx + ix;
      if (ix >= c0 && ix < c1) W.mat[k] = M.index; else if (ix >= c1 + 1 && ix < c1 + 3) { W.mat[k] = col; W.reg[k] = 1; } else W.mat[k] = vac;
    }
    W.mirrorY = true;
    const lines = betaLines(o.emax), N = o.n || 8000, seed = o.seed === undefined ? 777 : o.seed, beam = { q: -1, lines: lines, x: 0.01, y: ny * hh / 2, width: ny * hh, angle: 0 };
    const Ein = lines.reduce((a, l) => a + l[0] * l[1], 0);
    let done = 0, started = false;
    return { N: N, step(chunk) { if (!started) { B.seed(seed); started = true; } const n = Math.min(chunk || 250, N - done); B.run(W, beam, n); done += n; return done >= N; }, progress: () => done / N,
      result() {
        const eFwd = B.reading(W, 1, 2), pFwd = B.reading(W, 1, 1), pAll = B.reading(W, 0, 1);
        return { Ein: Ein, eT: eFwd.mean / Ein, eTerr: eFwd.err / Ein, brFwd: pFwd.mean / Ein, brFwdErr: pFwd.err / Ein, brAll: (pFwd.mean + pAll.mean) / Ein, brAllErr: Math.hypot(pFwd.err, pAll.err) / Ein, brBack: pAll.mean / Ein, mat: o.mat, t: o.t };
      } };
  }
  const betaMC = o => runJob(betaStart(o));
  const csdaGcm2 = (key, E) => mat(key).rho * BL.B.tab(mat(key).range, E);         // electron CSDA range, g/cm2

  // ============================================================================================================
  // 4. Survey instruments: energy response, dead time, saturation, rate-meter
  // ============================================================================================================
  // Relative reading per unit air kerma, normalised to 1 at 0.662 MeV (the usual reference). Simplified, computed models.
  const INST = {
    ion: { name: 'Ionisation chamber', short: 'Chamber', kind: 'current', wall: 'graphite', t: 300, note: 'Wall thickness in mg/cm2 sets the low-energy cut-off; the wall material sets the over-response.', tau: 0, tr: 4, sens: 1, sat: 1e6 },
    tepc: { name: 'Proportional counter, plastic wall', short: 'Proportional', kind: 'pulse', wall: 'plastic', t: 150, note: 'A thin plastic wall gives a nearly flat response to photons; it counts pulses, so it has a dead time.', tau: 8, tr: 3, sens: 3 },
    gm: { name: 'Geiger-Muller, uncompensated', short: 'GM bare', kind: 'gm', wall: 'iron', t: 400, note: 'The steel wall converts photons to electrons far more efficiently, per unit of air kerma, at low energies: a large over-response.', tau: 150, tr: 2, sens: 8 },
    gmc: { name: 'Geiger-Muller, energy compensated', short: 'GM compensated', kind: 'gm', wall: 'iron', t: 400, filt: 'tungsten', ft: 0.2, fc: 1, fo: 0.2, note: 'A metal sleeve cuts the low-energy photons that the bare tube over-responds to.', tau: 150, tr: 2, sens: 4 },
    plast: { name: 'Plastic scintillator', short: 'Plastic scint.', kind: 'pulse', wall: 'detector', t: 5000, note: 'A tissue-like thick scintillator: near-flat response, high sensitivity, short dead time.', tau: 1, tr: 2, sens: 40 },
    crys: { name: 'Dense scintillation crystal (BGO)', short: 'Crystal', kind: 'pulse', wall: 'crystal', t: 20, note: 'Counting every interaction in a thick dense crystal: very high sensitivity and a strong over-response at low energy.', tau: 3, tr: 2, sens: 600 },
    rem: { name: 'Neutron rem counter', short: 'Neutron rem', kind: 'pulse', note: 'A moderator round a thermal-neutron counter. Schematic response shape only; it does not respond to photons.', tau: 3, tr: 5, sens: 1 }
  };
  const INST_LIST = ['ion', 'tepc', 'gm', 'gmc', 'plast', 'crys', 'rem'];
  // Geiger tube: counts per unit photon fluence, a round tube with a wall of t g/cm2 of material key, photons from the side. Photons lose
  // their strength on their slanted way down to the depth x where they interact; the electron must still get out. Range R, scattered to all
  // directions: half go the right way and 1 - x / R of those come out. Photoelectrons carry E less the 7.1 keV K binding of iron, Compton
  // electrons their Klein-Nishina spectrum, pairs share E - 1.022. Where the wall is thinner than the range, air in front or behind sends the
  // rest. Every electron that enters the gas is one count.
  const gmKept = new Map(), GM_SLANT = [];
  for (let i = 0; i < 12; i++) GM_SLANT.push(1 / Math.cos(Math.PI / 2 * (i + 0.5) / 12));      // even steps of the angle between ray and wall normal: the rays thin out as its cosine, their path grows as 1 / cosine
  function gmCounts(key, E, t) {
    const id = key + '|' + E + '|' + t, was = gmKept.get(id); if (was !== undefined) return was;
    const split = k => { const M = mat(k), i = Math.round(BL.B.gi(Math.max(E, 0.011))), c = M.pC[i], pp = M.pP[i], coh = M.pR ? M.pR[i] : 0, mu = M.muRho(E); return { mu: mu * (1 - coh), pe: mu * Math.max(0, 1 - c - pp - coh), c: mu * c, pp: mu * pp }; };
    const W = split(key), A = split('air'), k = E / 0.511, em = 1 / (1 + 2 * k), nk = 16, m = 16, list = [[W.pe, A.pe, Math.max(0.002, E - 0.0071)]];
    const kn = []; let sum = 0;
    for (let i = 0; i < nk; i++) { const e = em + (1 - em) * (i + 0.5) / nk, c = 1 - (1 / e - 1) / k, w = e + 1 / e - (1 - c * c); kn.push([w, E * (1 - e)]); sum += w; }
    for (const q of kn) list.push([W.c * q[0] / sum, A.c * q[0] / sum, Math.max(0.002, q[1])]);
    if (W.pp > 0) list.push([2 * W.pp, 2 * A.pp, (E - 1.022) / 2]);
    const left = g => { let v = 0; for (const o of GM_SLANT) v += Math.exp(-W.mu * g * o); return v / GM_SLANT.length; };     // photons left behind the depth g, all rays together
    const behind = left(2 * t);
    let s = 0;
    for (const [w, a, T] of list) {
      const R = csdaGcm2(key, T);
      for (let i = 0; i < m; i++) { const x = (i + 0.5) / m, d = x * R; s += (d < t ? w * (left(t - d) + left(t + d)) : a * (1 + behind)) * 0.5 * (1 - x) * R / m; }
    }
    if (gmKept.size > 4000) gmKept.clear();
    gmKept.set(id, s); return s;
  }
  // raw (unnormalised) response at E for an instrument with parameters p {t: wall mg/cm2, ft: filter mm, fmat, fc: mm of copper under it, L: crystal cm}
  function rawResponse(id, E, p) {
    const I = INST[id], q = p || {}, air = mat('air');
    if (id === 'crys') {
      const M = mat('crystal'), L = q.L === undefined ? 1.0 : q.L, eps = 1 - Math.exp(-M.muRho(E) * M.rho * L);
      return eps / air.muEn(E);
    }
    const key = I.wall, M = mat(key), t = (q.t === undefined ? I.t : q.t) * 1e-3;     // g/cm2
    const mu = M.muRho(E), men = M.muEn ? M.muEn(E) : mu;
    const Ee = Math.max(0.004, E * men / mu), Rg = csdaGcm2(key, Ee);
    let r;
    if (I.kind === 'gm') {
      r = gmCounts(key, E, t) / (E * air.muEn(E));                      // counts per unit fluence, then per unit air kerma
      if (id === 'gmc' || q.fmat) {
        const fk = q.fmat || I.filt, fm = mat(fk), ft = (q.ft === undefined ? I.ft : q.ft) * 0.1 * fm.rho, fo = q.fo === undefined ? (I.fo || 0.2) : q.fo, cu = mat('copper'), fc = (q.fc === undefined ? (I.fc || 0) : q.fc) * 0.1 * cu.rho;      // mm to g/cm2; fo is the open share of the sleeve
        r *= fo + (1 - fo) * Math.exp(-fm.muRho(E) * ft - cu.muRho(E) * fc);
      }
      return r;
    }
    const f = Math.min(1, t / Rg);                                          // share of the gas dose made by wall electrons
    return Math.exp(-mu * t) * (f * men / air.muEn(E) + (1 - f));
  }
  function response(id, E, p) {
    if (id === 'rem') return remShape(E);
    return rawResponse(id, E, p) / rawResponse(id, 0.662, p);
  }
  // schematic response of a rem counter to neutron energy (MeV): flat in the middle, over-responding below, falling above 10 MeV
  function remShape(E) {
    const lo = 1 + 9 / (1 + Math.pow(E / 1e-5, 0.7)), hi = 1 / (1 + Math.pow(E / 20, 2));
    return lo * hi;
  }
  // dead-time loss: reading rate from true count rate n (1/s), tau (us)
  function readCount(n, tauUs, paralysable) {
    const tau = tauUs * 1e-6;
    return paralysable ? n * Math.exp(-n * tau) : n / (1 + n * tau);
  }
  // reading vs true dose rate for an instrument: returns { reading (uGy/h), loss fraction }
  function readingAt(id, D, E, p) {
    const I = INST[id], q = p || {};
    const r = response(id, E, q);
    const Dtrue = D * r;                                                       // what the instrument 'sees' in uGy/h-equivalent after the energy response
    if (I.kind === 'current') {
      const k = 1 / ((q.sat || I.sat) * 1);                                     // loss per uGy/h: 2% at sat/50 (a typical teaching figure)
      const f = 1 / (1 + 0.02 * (Dtrue / ((q.sat || I.sat) / 50)));
      return { reading: Dtrue * f, loss: 1 - f, n: null, k: k };
    }
    const sens = q.sens === undefined ? I.sens : q.sens, tau = q.tau === undefined ? I.tau : q.tau, n = Dtrue * sens;
    const m = readCount(n, tau, I.kind === 'gm');
    return { reading: m / sens, loss: 1 - (n > 0 ? m / n : 1), n: n, m: m };
  }
  // maximum dose rate a paralysable detector can report, and the dose rate where it reads wrongly low
  const gmPeak = (tauUs, sens) => 1 / (Math.E * tauUs * 1e-6) / sens;
  // relative fluctuation (1 sigma) of a rate-meter reading with time constant T for count rate n: 1 / sqrt(2 n T)
  const rateMeterSD = (n, T) => (n > 0 && T > 0 ? 1 / Math.sqrt(2 * n * T) : Infinity);
  const rateMeterAt = (t, T) => 1 - Math.exp(-t / T);

  // ---- calibration with a reference source ----------------------------------------------------------------------
  // True field at distance d: primary (inverse square) plus a constant room-scatter term (a fraction s of the primary at 1 m).
  function calibrationData(o) {
    const R = rng(o.seed === undefined ? 5 : o.seed), ds = o.ds || [0.5, 0.75, 1, 1.5, 2, 3], out = [];
    const prim1 = pointRate(o.nuc || 'cs137', o.A, 1);                          // uGy/h at 1 m, from the stated activity
    for (const d of ds) {
      const trueK = prim1 / (d * d) + o.scatter * prim1 + o.bg;
      const mean = trueK / o.cf * (1 + o.unc * R.g());                          // what the meter indicates (uGy/h); cf is the true calibration factor
      out.push({ d: d, K: trueK, M: mean });
    }
    return { rows: out, prim1: prim1 };
  }
  // straight-line least squares with standard errors: y = a + b x
  function linfit(x, y) {
    const n = x.length; let sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (let i = 0; i < n; i++) { sx += x[i]; sy += y[i]; sxx += x[i] * x[i]; sxy += x[i] * y[i]; }
    const d = n * sxx - sx * sx, b = (n * sxy - sx * sy) / d, a = (sy - b * sx) / n;
    let ss = 0; for (let i = 0; i < n; i++) ss += Math.pow(y[i] - a - b * x[i], 2);
    const s2 = n > 2 ? ss / (n - 2) : NaN;
    return { a: a, b: b, sa: Math.sqrt(s2 * sxx / d), sb: Math.sqrt(s2 * n / d), s: Math.sqrt(s2), n: n, ss: ss };
  }
  // weighted straight line y = a + b x with weights w; the standard errors scale with the weighted residuals
  function linfitW(x, y, w) {
    let S = 0, Sx = 0, Sy = 0, Sxx = 0, Sxy = 0; const n = x.length;
    for (let i = 0; i < n; i++) { S += w[i]; Sx += w[i] * x[i]; Sy += w[i] * y[i]; Sxx += w[i] * x[i] * x[i]; Sxy += w[i] * x[i] * y[i]; }
    const d = S * Sxx - Sx * Sx, b = (S * Sxy - Sx * Sy) / d, a = (Sy - b * Sx) / S;
    let chi = 0; for (let i = 0; i < n; i++) chi += w[i] * Math.pow(y[i] - a - b * x[i], 2);
    const s2 = n > 2 ? chi / (n - 2) : NaN;
    return { a: a, b: b, sa: Math.sqrt(s2 * Sxx / d), sb: Math.sqrt(s2 * S / d), s: Math.sqrt(s2), n: n };
  }
  // Calibration analysis: M = a + b / d2, weighted for a noise that is a fraction of the reading. b is the primary at 1 m over N.
  function calibrationFit(rows, prim1) {
    const x = rows.map(r => 1 / (r.d * r.d)), y = rows.map(r => r.M), f = linfitW(x, y, y.map(v => 1 / (v * v)));
    const naive = rows.map(r => ({ d: r.d, N: (prim1 / (r.d * r.d)) / r.M }));            // factor if scatter and background are ignored
    return { fit: f, N: prim1 / f.b, Nerr: prim1 / f.b * f.sb / f.b, naive: naive, a: f.a };
  }

  // ---- walk-around room: hidden sources, an instrument reading with counting noise -------------------------------
  function makeRoom(seed, level) {
    const R = rng(seed), W = 10, Hh = 8, n = level === 1 ? 1 : level === 3 ? 3 : 2, src = [];
    const ids = ['cs137', 'am241', 'co60', 'ba133', 'ir192'];
    for (let i = 0; i < n; i++) {
      const id = ids[Math.floor(R.u() * ids.length)];
      src.push({ id: id, x: 1 + R.u() * (W - 2), y: 1 + R.u() * (Hh - 2), A: id === 'am241' ? 20 + R.u() * 60 : 1 + R.u() * 8, shield: R.u() < 0.3 ? 0.25 : 1 });
    }
    return { W: W, H: Hh, src: src, bg: 0.1, seed: seed };
  }
  // expected indication (uGy/h) at (x, y) for an instrument, 1 m height above the floor plane, with the energy response of each line
  function roomField(room, x, y, inst, p) {
    let s = room.bg;
    for (const q of room.src) {
      const d2 = (x - q.x) * (x - q.x) + (y - q.y) * (y - q.y) + 0.25;                // 0.5 m between the source height and the meter height
      for (const l of NUC[q.id].lines) {
        const k = l[1] * l[0] * 1.602176634e-13 * muenAir(l[0]) * 0.1 / (4 * Math.PI) * 3600 * 1e12;   // uGy m2 /(MBq h) for this line
        s += q.A * k / d2 * q.shield * (inst ? response(inst, l[0], p) : 1);
      }
    }
    return s;
  }
  function roomReading(room, x, y, inst, T, R, p) {
    const e = roomField(room, x, y, inst, p), I = INST[inst], sens = I.sens || 1;
    if (I.kind === 'current') return e * (1 + 0.01 * R.g());
    const n = e * sens, sd = rateMeterSD(n, T);
    return e * (1 + (isFinite(sd) ? sd : 0) * R.g());
  }

  // ---- fitting a point source to a set of survey readings (own data and the walk-around) ------------------------
  // model: reading = b + A / (r^2 + h0^2), r the distance in the plane. Grid search over (x0, y0), linear fit of (b, A).
  function locateSource(pts, o) {
    const q = o || {}, n = pts.length;
    if (n < 4) return null;
    let xs = pts.map(p => p.x), ys = pts.map(p => p.y);
    const xa = Math.min(...xs), xb = Math.max(...xs), ya = Math.min(...ys), yb = Math.max(...ys), h0 = q.h0 === undefined ? 0.5 : q.h0;
    const padx = Math.max(0.1, (xb - xa) * 0.3), pady = Math.max(0.1, (yb - ya) * 0.3), twoD = (yb - ya) > 1e-9;
    let best = null;
    const nx = 60, ny = twoD ? 60 : 1;
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) {
      const x0 = xa - padx + (xb - xa + 2 * padx) * i / nx, y0 = twoD ? ya - pady + (yb - ya + 2 * pady) * j / ny : ya;
      const u = pts.map(p => 1 / ((p.x - x0) * (p.x - x0) + (p.y - y0) * (p.y - y0) + h0 * h0));
      const f = linfit(u, pts.map(p => p.v));
      if (!(f.b > 0)) continue;
      const bb = Math.max(0, f.a), A = f.b;                                     // negative background is set to zero
      let ss = 0; for (let k = 0; k < n; k++) ss += Math.pow(pts[k].v - bb - A * u[k], 2);
      if (!best || ss < best.ss) best = { x0: x0, y0: y0, A: A, b: bb, ss: ss };
    }
    return best;
  }

  // ============================================================================================================
  // 5. Contamination monitoring
  // ============================================================================================================
  // Fraction of the emission into 2 pi from a uniform patch (radius rs) that reaches a coaxial probe disc (radius rp) at height d.
  // Point sources emit isotropically; the solid angle of the disc from a point at offset rho is integrated exactly along each ray
  // (the radial integral is analytic) and averaged over the patch with equal-area rings.
  // sum(c), when given, takes the place of the cosine c of the angle to the axis: the integral from 0 to c of what is let through (alphaSlant).
  function discSolidAngle(rho, rp, d, sum) {
    const nphi = 360; let om = 0;
    for (let k = 0; k < nphi; k++) {
      const ph = Math.PI * (k + 0.5) / nphi, c = Math.cos(ph), s2 = Math.sin(ph) * Math.sin(ph), D = rp * rp - rho * rho * s2;
      if (D < 0) continue;
      const q = Math.sqrt(D), umax = -rho * c + q, umin = rho > rp ? Math.max(0, -rho * c - q) : 0;
      if (umax <= 0) continue;
      const a = d / Math.sqrt(umin * umin + d * d), b = d / Math.sqrt(umax * umax + d * d); om += sum ? sum(a) - sum(b) : a - b;
    }
    return 2 * om * Math.PI / nphi;                              // the half circle counted twice (symmetry about the axis)
  }
  function geomFactor(rs, rp, d, sum) {
    const dd = Math.max(d, 1e-6), N = 120; let tot = 0;
    for (let k = 0; k < N; k++) { const kk = k + 0.5, rho = rs * kk * kk / (N * N), w = rho * 2 * rs * kk / (N * N); tot += discSolidAngle(rho, rp, dd, sum) * w; }   // rho = rs (k/N)^2: fine steps near the axis
    return clamp(tot / (rs * rs / 2) / (2 * Math.PI), 0, 1);
  }
  // Alpha along its own path: residual range after d cm of air and a window of tw mg/cm2, both along the path. 1 mg/cm2 of a thin window
  // removes as much range as about 0.8 cm of air (typical); the range straggles by about 1 %.
  function alphaTrans(E, d, tw) {
    const Rair = 0.31 * Math.pow(E, 1.5), res = Rair - d - 0.8 * tw, sig = 0.01 * Rair;
    return 0.5 * erfc(-res / (Math.SQRT2 * sig));
  }
  // Alphas leave the surface in all directions, and a slanted one has the longer path (d + window) / c. The function gives the integral of
  // alphaTrans over the cosine from 0 to c; at c = 1 it is the share of the 2 pi emission of a large area that gets through.
  function alphaSlant(E, d, tw) {
    const n = 800, tab = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) { const c = (i + 0.5) / n; tab[i + 1] = tab[i] + alphaTrans(E, d / c, tw / c) / n; }
    return c => { const x = clamp(c, 0, 1) * n, i = Math.min(n - 1, Math.floor(x)); return tab[i] + (x - i) * (tab[i + 1] - tab[i]); };
  }
  // Beta: exponential transmission with mu = ln(100) / R_max (the 1% rule), air path and window. The rule is taken from absorption curves
  // measured with betas of all directions, so the slant is in it already.
  function betaTrans(emax, d, tw) {
    const Rmax = csdaGcm2('aluminium', emax) * 1.0, mu = Math.log(100) / Rmax;      // cm2/g, from the program's own electron range table
    const air = d * 1.2e-3;                                                          // g/cm2 of air
    return Math.exp(-mu * (air + tw * 1e-3));
  }
  // Instrument efficiency eps_i (counts per particle emitted from the surface into 2 pi) for a probe over a patch
  function probeEff(o) {
    const g = geomFactor(o.rs, o.rp, o.d);
    const tr = o.kind === 'alpha' ? (g > 0 ? geomFactor(o.rs, o.rp, o.d, alphaSlant(o.E, o.d, o.tw)) / g : 0) : o.kind === 'beta' ? betaTrans(o.E, o.d, o.tw) : 0;
    return { g: g, t: tr, eps: g * tr * (o.pdet === undefined ? 0.95 : o.pdet) };
  }
  // default source efficiencies (typical values of the kind used in surface-monitoring standards; check the standard you work to)
  const srcEffDefault = (kind, E) => (kind === 'alpha' ? 0.25 : E > 0.4 ? 0.5 : 0.25);

  // Currie (1968): decision threshold Lc and detection limit Ld, in counts. B background counts in the time of the sample,
  // r = t_sample / t_background (background counted for t_b = t_s / r), alpha and beta error rates.
  function currie(B, alpha, beta, r) {
    const rr = r === undefined ? 1 : r, za = zOf(1 - alpha), zb = zOf(1 - beta), s02 = B * (1 + rr), s0 = Math.sqrt(s02), Lc = za * s0;
    const s = (zb + Math.sqrt(zb * zb + 4 * (Lc + s02))) / 2, Ld = s * s - s02;
    return { Lc: Lc, Ld: Ld, s0: s0, za: za, zb: zb };
  }
  // net rate and its standard uncertainty from gross counts Ng in tg and background Nb in tb
  function netRate(Ng, tg, Nb, tb) {
    const rg = Ng / tg, rb = Nb / tb, ug = Math.sqrt(Ng) / tg, ub = Math.sqrt(Nb) / tb;
    return { rg: rg, rb: rb, net: rg - rb, u: Math.sqrt(ug * ug + ub * ub) };
  }
  // best split of a fixed total time T between sample and background: ts / tb = sqrt(Rg / Rb)
  const optimalSplit = (Rg, Rb) => Math.sqrt(Rg / Rb);
  const netSD = (Rg, Rb, T, f) => Math.sqrt(Rg / (f * T) + Rb / ((1 - f) * T));
  // scanning sensitivity: d' from the true-positive and false-positive rates (signal detection theory)
  const dPrime = (tp, fp) => zOf(tp) + zOf(1 - fp);
  // minimum detectable net count rate while scanning (counts per second): d' sqrt(b_i) / i, b_i background counts in the interval i (s)
  const scanMDCR = (bkgCps, i, dp) => dp * Math.sqrt(bkgCps * i) / i;
  // static minimum detectable surface activity (Bq per 100 cm2) for a probe of area Ap (cm2): Ld / (t eps_tot Ap/100)
  function staticMDA(bkgCps, t, epsTot, Ap, alpha, beta, paired) {
    const B = bkgCps * t, c = currie(B, alpha, beta, paired === false ? 0 : 1);
    return { Ld: c.Ld, Lc: c.Lc, mda: c.Ld / (t * epsTot * Ap / 100), mdaLc: c.Lc / (t * epsTot * Ap / 100) };
  }

  // wipe test: expected counts, activity and limits
  function wipe(o) {
    const Anet = o.surf * o.areaWiped / 100 * o.fr;                         // Bq on the wipe (surf in Bq per 100 cm2)
    const net = Anet * o.eff * o.t, B = o.bkg * o.t;
    return { Awipe: Anet, net: net, B: B, cur: currie(B, o.alpha, o.beta, o.t / (o.tb || o.t)) };
  }

  // ============================================================================================================
  // 6. Gamma spectra: detector model, simulated spectrum, peak finding, efficiency calibration
  // ============================================================================================================
  const DETS = {
    hpge: { name: 'HPGe (germanium), 5 cm long, 3 cm radius', key: 'ge', rho: 5.323, L: 5, r: 3, dead: 0.07, shield: 0.1, fwhm: E => Math.sqrt(1 + 5.546 * 0.1 * 0.00296 * E * 1000) , res: 'FWHM from electronic noise (1.0 keV) and charge statistics with a Fano factor of 0.1, typical for coaxial germanium' },
    bgo: { name: 'BGO scintillator, 5 cm long, 2.5 cm radius', key: 'crystal', rho: 7.13, L: 5, r: 2.5, dead: 0, shield: 0.1, fwhm: E => 0.10 * 662 * Math.sqrt(E / 0.662), res: 'FWHM 10% at 662 keV and proportional to the square root of the energy, typical for BGO' }
  };
  let geTab = null;
  // Germanium mass cross-sections of the single processes, cm2/g, NIST XCOM element Z = 32, as printed in
  // validation/runs/2026-12-14/xcom/xcom_elements.txt (columns E in MeV and coh, photo, pair_total); interpolated log-log.
  const GE_COH = '0.015 0.9878;0.02 0.6767;0.03 0.3804;0.04 0.2411;0.05 0.1664;0.06 0.1223;0.08 0.07468;0.1 0.05045;0.15 0.02408;0.2 0.014;0.3 0.006433;0.4 0.003675;0.5 0.002372;0.6 0.001655;0.8 0.0009364;1 0.0006006;1.25 0.0003851;1.5 0.0002676;2 0.0001507;3 0.00006701;4 0.0000377';
  const GE_PHOTO = '0.015 90.4;0.02 41.44;0.03 13.35;0.04 5.843;0.05 3.044;0.06 1.775;0.08 0.7515;0.1 0.3835;0.15 0.1125;0.2 0.04732;0.3 0.01437;0.4 0.006412;0.5 0.003541;0.6 0.002238;0.8 0.001144;1 0.000712;1.25 0.0004572;1.5 0.0003291;2 0.0002021;3 0.000109;4 0.00007309';
  const GE_PAIR = '1.022 0.000001;1.1 0.000015;1.25 0.00008899;1.5 0.0004412;2 0.001635;3 0.004471;4 0.007115';     // below 1.25 MeV by hand: a tail to the threshold
  // Pair production in BGO, cm2/g: the same XCOM list for Bi, Ge and O, weighted 0.671, 0.175 and 0.154 by mass. The engine's own table starts too high.
  const BGO_PAIR = '1.022 0.000003;1.1 0.00005;1.25 0.0002784;1.5 0.001338;2 0.004095;3 0.009131;4 0.01326';
  let bgoPair = null;
  function detMu(d, E) {                 // linear attenuation coefficient, 1/cm
    if (d.key === 'ge') {
      return BL.B.elementMu(32, E) * d.rho;
    }
    return mat(d.key).muRho(E) * d.rho;
  }
  function detFrac(d, E) {               // photoelectric, Compton, pair and coherent shares of the interactions
    // Coherent scattering is a change of direction, not an absorption: it is not part of pe.
    if (d.key === 'ge') {
      if (!geTab) geTab = [GE_COH, GE_PHOTO, GE_PAIR].map(t => t.split(';').map(p => p.split(' ').map(Number)));
      const tot = detMu(d, E) / d.rho, Ec = Math.max(E, 0.011), pr = Math.min(1, BL.B.muAt(geTab[0], Ec) / tot), pe = Math.min(1 - pr, E < 0.0111 ? 1 : BL.B.muAt(geTab[1], Ec) / tot), pp = E > 1.022 ? BL.B.muAt(geTab[2], E) / tot : 0;
      return { pe: pe, pc: Math.max(0, 1 - pe - pp - pr), pp: pp, pr: pr };
    }
    if (!bgoPair) bgoPair = BGO_PAIR.split(';').map(p => p.split(' ').map(Number));
    const m = mat(d.key), i = Math.round(BL.B.gi(Math.max(E, 0.011))), pc = m.pC[i], pp = E <= 1.022 ? 0 : d.key === 'crystal' ? BL.B.muAt(bgoPair, E) / m.muRho(E) : m.pP[i], pr = m.pR ? Math.min(m.pR[i], Math.max(0, 1 - pc - pp)) : 0;
    return { pe: Math.max(0, 1 - pc - pp - pr), pc: pc, pp: pp, pr: pr };
  }
  // What can leave energy: attenuation without coherent scattering, and the shares of the three processes in it
  function absorb(d, E) { const f = detFrac(d, E), q = Math.max(1e-9, 1 - f.pr); return { mu: detMu(d, E) * q, pe: f.pe / q, pc: f.pc / q, pp: f.pp / q }; }
  // The way out of the cylinder from a point (x, 0, z) in the direction with cosine c to the axis and azimuth f
  function wayOut(d, x, z, c, f) {
    const s = Math.sqrt(Math.max(0, 1 - c * c)), b = x * Math.cos(f), side = s > 1e-9 ? (-b + Math.sqrt(Math.max(0, b * b + d.r * d.r - x * x))) / s : 1e9;
    return Math.min(side, c > 1e-9 ? (d.L - z) / c : c < -1e-9 ? z / -c : 1e9);
  }
  // Chance that a photon born inside the crystal interacts there: the mean over 600 places and directions, both spread evenly
  function inside(d, mu) {
    if (!d.ways) { const h = (i, b) => { let q = 0, g = 1 / b; while (i) { q += g * (i % b); i = Math.floor(i / b); g /= b; } return q; }; d.ways = []; for (let i = 1; i <= 600; i++) d.ways.push(wayOut(d, d.r * Math.sqrt(h(i, 2)), d.L * h(i, 3), 2 * h(i, 5) - 1, Math.PI * h(i, 7))); }
    let s = 0; for (const l of d.ways) s += 1 - Math.exp(-mu * l); return s / d.ways.length;
  }
  // Chance that a photon of a point source on the axis at dist (cm) that strikes the face interacts: the mean over the directions; no dist: a parallel beam
  function hitShare(d, mu, dist) {
    if (!(dist > 0)) return 1 - Math.exp(-mu * d.L);
    const c0 = dist / Math.sqrt(dist * dist + d.r * d.r), n = 60; let s = 0;
    for (let i = 0; i < n; i++) { const c = c0 + (1 - c0) * (i + 0.5) / n, x = dist * Math.sqrt(1 - c * c) / c; s += 1 - Math.exp(-mu * wayOut(d, Math.min(x, d.r), 0, c, 0)); }
    return s / n;
  }
  // KN shape: dsigma/d(eps), eps = scattered photon energy / E
  const knShape = (eps, k) => { const c = 1 - (1 / eps - 1) / k; return eps + 1 / eps - (1 - c * c); };
  // Deposits of a photon that has interacted inside the crystal, for photon energies on a grid of DEP_H, from low to high: a scattered photon
  // has less energy than its parent, so its own deposits are known already. Any number of scatters is followed; each photon sees the
  // average way out from inside the crystal. full: share that leaves everything. part[t]: share that leaves t steps and loses the rest. p: chance to interact.
  const DEP_H = 0.005, DEP_N = 560;                                          // MeV; up to 2.8 MeV
  function deposits(d) {
    if (d.dep) return d.dep;
    const p = new Float64Array(DEP_N + 1), full = new Float64Array(DEP_N + 1), part = [new Float64Array(1)], D = { p: p, full: full, part: part };
    for (let i = 1; i <= DEP_N; i++) {
      const E = i * DEP_H, a = absorb(d, E), k = E / 0.511, j0 = Math.max(1, Math.ceil(i / (1 + 2 * k))), out = new Float64Array(i + 1), w = [];
      let norm = 0, f = 0, same = 0;
      p[i] = inside(d, a.mu);
      for (let j = j0; j <= i; j++) { const v = knShape(j / i, k); w.push(v); norm += v; }
      for (let j = j0; j <= i; j++) {
        const q = a.pc * w[j - j0] / norm;
        if (j === i) { out[0] += q * (1 - p[i]); same = q * p[i]; continue; }          // next to no energy lost: the same photon goes on
        out[i - j] += q * (1 - p[j]); f += q * p[j] * full[j];
        const u = part[j], g = q * p[j]; for (let t = 0; t < j; t++) out[i - j + t] += g * u[t];
      }
      if (a.pp > 0) { const b = pairEnds(D, E, a.pp); f += b.full; for (const [T, v] of b.rest) out[Math.min(i - 1, Math.round(T / DEP_H))] += v; }
      full[i] = (a.pe + f) / (1 - same); for (let t = 0; t < i; t++) out[t] /= 1 - same;
      part.push(out);
    }
    return (d.dep = D);
  }
  // Pair production: the kinetic energy stays, and each of the two 511 keV photons is absorbed, scattered and lost, or gone
  function pairEnds(D, E, pp) {
    const j = Math.round(0.511 / DEP_H), A = D.p[j] * D.full[j], G = 1 - D.p[j], T0 = E - 1.022, rest = [[T0 + 0.511, 2 * pp * A * G], [T0, pp * G * G]], u = D.part[j];
    for (let t = 0; t < j; t++) { const v = D.p[j] * u[t]; if (v > 0) { rest.push([T0 + t * DEP_H, 2 * pp * v * (1 - A)]); rest.push([T0 + 0.511 + t * DEP_H, 2 * pp * v * A]); } }
    return { full: pp * A * A, rest: rest, single: 2 * pp * A * G, double: pp * G * G };
  }
  const onGrid = (a, E) => { const x = clamp(E / DEP_H, 1, DEP_N - 1), i = Math.floor(x); return a[i] + (x - i) * (a[i + 1] - a[i]); };
  // Chance that the photon of the first scatter, with the share e of the energy, leaves at once. It is followed from where the beam (taken as
  // parallel) interacts, in the direction that belongs to e: scattered back it has a short way out of the face, scattered forward a long one.
  function firstEscape(d, E, mu, eMin, k) {
    const n = 32, tab = new Float64Array(n + 1), nz = 8, top = 1 - Math.exp(-mu * d.L);
    for (let i = 0; i <= n; i++) {
      const e = eMin + (1 - eMin) * i / n, c = clamp(1 - (1 / e - 1) / k, -1, 1), m = absorb(d, Math.max(E * e, 0.011)).mu; let s = 0;
      for (let a = 0; a < nz; a++) { const z = -Math.log(1 - top * (a + 0.5) / nz) / mu; for (let b = 0; b < 5; b++) for (let q = 0; q < 5; q++) s += Math.exp(-m * wayOut(d, d.r * Math.sqrt((b + 0.5) / 5), z, c, Math.PI * (q + 0.5) / 5)); }
      tab[i] = s / (nz * 25);
    }
    return e => { const x = clamp((e - eMin) / (1 - eMin) * n, 0, n - 1e-9), i = Math.floor(x); return tab[i] + (x - i) * (tab[i + 1] - tab[i]); };
  }
  // Response of a detector to one photon of energy E that strikes its face (point source at dist cm): Pint, the chance that it leaves energy, and for those that do
  // full, single and double (the peak and the two escape peaks), gone(e) (chance that the photon scattered to e E leaves at once; the
  // Compton continuum of one scatter) and more[t] (all other deposits, in steps of DEP_H). They add up to one.
  function lineResponse(d, E, dist) {
    const D = deposits(d), a = absorb(d, E), k = E / 0.511, eMin = 1 / (1 + 2 * k), n = 240, more = new Float64Array(Math.ceil(E / DEP_H) + 2), gone = firstEscape(d, E, a.mu, eMin, k);
    const put = (T, v) => { const x = Math.max(0, T / DEP_H), i = Math.min(more.length - 2, Math.floor(x)), f = Math.min(1, x - i); more[i] += v * (1 - f); more[i + 1] += v * f; };
    let norm = 0, fullC = 0, one = 0; const w = [];
    for (let i = 0; i < n; i++) { const v = knShape(eMin + (1 - eMin) * (i + 0.5) / n, k); w.push(v); norm += v; }
    for (let i = 0; i < n; i++) {
      const e = eMin + (1 - eMin) * (i + 0.5) / n, Es = E * e, q = a.pc * w[i] / norm, p = 1 - gone(e), j = clamp(Math.round(Es / DEP_H), 1, DEP_N), u = D.part[j], F = onGrid(D.full, Es);
      let su = 0; for (let t = 0; t < j; t++) su += u[t];
      one += q * (1 - p); fullC += q * p * F;
      if (su > 0) for (let t = 0; t < j; t++) if (u[t] > 0) put(E - Es + Math.min(t * DEP_H, Es), q * p * (1 - F) * u[t] / su);
    }
    const b = a.pp > 0 ? pairEnds(D, E, a.pp) : null;
    if (b) for (const [T, v] of b.rest.slice(2)) put(T, v);
    return { Pint: hitShare(d, a.mu, dist), full: a.pe + fullC + (b ? b.full : 0), single: b ? b.single : 0, double: b ? b.double : 0, gone: gone, one: one, more: more, pe: a.pe, pc: a.pc, pp: a.pp };
  }
  // full-energy peak efficiency: counts in the photopeak per photon emitted by a point source on the axis at distance dist (cm)
  function peakEff(d, E, dist) {
    const G = 0.5 * (1 - dist / Math.sqrt(dist * dist + d.r * d.r)), lr = lineResponse(d, E, dist);
    const dead = Math.exp(-(d.key === 'ge' ? BL.B.elementMu(32, E) * d.rho * d.dead : 0)), shield = Math.exp(-mu1('aluminium', E) * (d.shield || 0));
    return G * lr.Pint * lr.full * dead * shield;
  }
  // Expected spectrum (counts per channel) in live time t (s). src: [{ id, A (kBq) }], gain keV per channel
  function spectrumModel(o) {
    const d = DETS[o.det || 'hpge'], nch = o.nch || 1024, gain = o.gain || 2.0, off = o.off || 0, t = o.t, dist = o.dist || 10;
    const cts = new Float64Array(nch), fine = new Float64Array(nch * 4), E_of = c => (c * gain + off) / 1000;
    const peaks = [];
    const addGauss = (E, area) => {
      if (!(area > 0)) return;
      const fw = d.fwhm(E) / (d.key === 'ge' ? 1 : 1) , sg = fw / 2.3548 / gain;                     // keV to channels
      const c0 = (E * 1000 - off) / gain, lo = Math.max(0, Math.floor(c0 - 5 * sg)), hi = Math.min(nch - 1, Math.ceil(c0 + 5 * sg));
      for (let c = lo; c <= hi; c++) { const a = (c - 0.5 - c0) / sg, b = (c + 0.5 - c0) / sg; cts[c] += area * 0.5 * (erfc(a / Math.SQRT2) - erfc(b / Math.SQRT2)); }
    };
    const kers = new Array(nch);
    const spread = (tmp, a, b, v) => {                                                                                 // v counts evenly between the energies a and b (MeV)
      const xa = (a * 1000 - off) / gain + 0.5, xb = Math.max(xa + 1e-6, (b * 1000 - off) / gain + 0.5);
      for (let c = Math.max(0, Math.floor(xa)); c <= Math.min(nch - 1, Math.floor(xb)); c++) tmp[c] += v * Math.max(0, Math.min(xb, c + 1) - Math.max(xa, c)) / (xb - xa);
    };
    const smear = tmp => {                                                                                             // each channel by the resolution at its own energy; nothing falls below zero energy: it is folded back
      const zero = -off / gain;
      for (let c = 0; c < nch; c++) {
        if (!tmp[c]) continue;
        let K = kers[c];
        if (!K) { const sg = Math.max(0.5, d.fwhm(Math.max(E_of(c), 0)) / gain / 2.3548), r = Math.ceil(4 * sg); let ks = 0; K = kers[c] = []; for (let j = 0; j <= r; j++) { K.push(Math.exp(-0.5 * j * j / (sg * sg))); ks += j ? 2 * K[j] : K[j]; } for (let j = 0; j <= r; j++) K[j] /= ks; }
        for (let j = 1 - K.length; j < K.length; j++) { let cc = c + j; if (cc < zero) cc = Math.round(2 * zero - cc); if (cc >= 0 && cc < nch) cts[cc] += tmp[c] * K[Math.abs(j)]; }
      }
    };
    const addCont = (E, lr, per, back) => {
      // Continuum, channel by channel: one Compton scatter whose photon escapes (the Klein-Nishina density in the deposited energy T,
      // times the chance of escape), the deposits after more scatters and the photons that come back from the surroundings; then smeared.
      const k = E / 0.511, eMin = 1 / (1 + 2 * k), Tmax = E * (1 - eMin), tmp = new Float64Array(nch), dE = gain / 1000, nn = 400;
      let mean = 0; for (let i = 0; i < nn; i++) mean += knShape(eMin + (1 - eMin) * (i + 0.5) / nn, k) / nn;
      for (let c = 0; c < nch; c++) {
        const T = E_of(c), lo = Math.max(0, T - dE / 2), hi = Math.min(Tmax, T + dE / 2); if (hi <= lo) continue;
        const e = 1 - (lo + hi) / 2 / E;
        tmp[c] = per * lr.pc * knShape(e, k) / mean * (hi - lo) / Tmax * lr.gone(e);                                   // probability density in T is KN / (mean Tmax)
      }
      for (let i = 0; i + 1 < lr.more.length; i++) for (let j = 0; j < 5; j++) {                                          // between two points of the grid along a straight line: steps would look like weak peaks
        const f = (j + 0.5) / 5, v = ((i ? 1 : 2) * lr.more[i] * (1 - f) + lr.more[i + 1] * f) / 5;
        if (v > 0) spread(tmp, Math.min(E, (i + j / 5) * DEP_H), Math.min(E, (i + (j + 1) / 5) * DEP_H), per * v);
      }
      if (back > 0) {
        // Photons that come back from the surroundings: most of them through about 180 degrees, fewer and fewer up to 90 degrees, where
        // the surroundings of a source in front of the crystal end. Their share is typical, not computed.
        const m = 60, ws = []; let wn = 0;
        for (let i = 0; i < m; i++) { const a = -1 + i / m, c = a + 0.5 / m, e = 1 / (1 + k * (1 - c)), w = e * e * knShape(e, k) * (1 - (1 + c) * (1 + c)); ws.push([E / (1 + k * (1 - a)), E / (1 + k * (1 - a - 1 / m)), w]); wn += w; }
        for (const [a, b, w] of ws) spread(tmp, a, b, back * w / wn);
      }
      smear(tmp);
    };
    for (const s of o.src || []) {
      const nuc = NUC[s.id]; if (!nuc) continue;
      for (const l of nuc.lines) {
        const E = l[0], G = 0.5 * (1 - dist / Math.sqrt(dist * dist + d.r * d.r)), lr = lineResponse(d, E, dist);
        const emitted = s.A * 1000 * t * l[1] * G;
        const dead = d.key === 'ge' ? Math.exp(-detMu(d, E) / d.rho * d.rho * d.dead) : 1, sh = Math.exp(-mu1('aluminium', E) * (d.shield || 0));
        const hit = emitted * lr.Pint * dead * sh;
        addGauss(E, hit * lr.full);
        if (E > 1.022) { addGauss(E - 0.511, hit * lr.single); addGauss(E - 1.022, hit * lr.double); }
        addCont(E, lr, hit, E > 0.25 && o.bscat !== 0 ? hit * lr.pc * (o.bscat === undefined ? 0.025 : o.bscat) * 0.5 : 0);
        peaks.push({ id: s.id, E: E, area: hit * lr.full, y: l[1] });
      }
    }
    if (o.bg) {
      const rate = (o.bgRate === undefined ? 1 : o.bgRate) * t;
      const sum = BGLINES.reduce((a, l) => a + l[1], 0);
      for (const l of BGLINES) addGauss(l[0], rate * 0.15 * l[1] / sum * (d.key === 'ge' ? 1 : 1.5) * peakEff(d, l[0], 5) / peakEff(d, 0.662, 5));
      const nc = nch; for (let c = 0; c < nc; c++) { const E = E_of(c) + 0.02; cts[c] += rate * 0.85 * gain / 1000 * 1.0 * Math.exp(-E / 0.9) / 0.9 * 0.4 / (1 + (d.key === 'ge' ? 0 : 0.5)); }
    }
    return { exp: cts, gain: gain, off: off, peaks: peaks, det: d };
  }
  // A simulated measurement: Poisson counts about the expected spectrum
  function spectrumRun(o) {
    const m = spectrumModel(o), R = rng(o.seed === undefined ? 31 : o.seed), cts = new Array(m.exp.length);
    for (let i = 0; i < cts.length; i++) cts[i] = R.poisson(m.exp[i]);
    m.counts = cts; return m;
  }

  // ---- peak finding: significance of a net peak against a straight background from both sides ---------------------
  function windowSum(y, a, b) { let s = 0; for (let i = Math.max(0, a); i <= Math.min(y.length - 1, b); i++) s += y[i]; return s; }
  function peakAt(y, c, w) {
    // peak region c-w..c+w, background from w channels each side (c-3w..c-w-1 and c+w+1..c+3w), scaled by region width
    const n = 2 * w + 1, bl = windowSum(y, c - 3 * w, c - w - 1), br = windowSum(y, c + w + 1, c + 3 * w), nb = Math.min(c - w - 1, c - w - 1 - (c - 3 * w)) >= 0 ? 1 : 1;
    const wl = Math.min(2 * w, Math.max(0, c - w)), wr = Math.min(2 * w, Math.max(0, y.length - 1 - c - w));
    if (wl < 2 || wr < 2) return null;
    const bgl = windowSum(y, c - w - wl, c - w - 1) / wl, bgr = windowSum(y, c + w + 1, c + w + wr) / wr, bg = (bgl + bgr) / 2 * n;
    const gross = windowSum(y, c - w, c + w), net = gross - bg, vb = (bgl / wl + bgr / wr) / 4 * n * n;
    const sd = Math.sqrt(Math.max(gross, 1) + Math.max(vb, 0));
    return { net: net, gross: gross, bg: bg, sd: sd, sig: net / sd, w: w };
  }
  // Width of the strongest peak of a spectrum at half its height above the counts beside it, as a function of the channel
  function ownWidth(y) {
    let top = null;
    for (const w of [2, 5, 10, 20]) for (let c = 3 * w; c < y.length - 3 * w; c++) { const p = peakAt(y, c, w); if (p && p.net > 0 && (!top || p.sig > top.sig)) top = Object.assign({ c: c }, p); }
    if (!top) return () => 1;
    let m = top.c; for (let i = top.c - top.w; i <= top.c + top.w; i++) if (y[i] > y[m]) m = i;
    const half = (y[m] + top.bg / (2 * top.w + 1)) / 2; let a = m, b = m; while (a > 0 && y[a - 1] > half) a--; while (b < y.length - 1 && y[b + 1] > half) b++;
    return c => (b - a + 1) * Math.sqrt(Math.max(c, 0) / m);
  }
  // Net area of the channels a to b, with the counts under it from the nearest channels on each side for which free(channel) holds
  function areaBeside(y, a, b, free) {
    const want = Math.max(4, b - a), side = (i, step) => { let s = 0, n = 0, x = 0; for (let k = 0; k < 60 && n < want && i > 0 && i < y.length - 1; k++, i += step) if (free(i)) { s += y[i]; x += i; n++; } return { m: n ? s / n : 0, x: n ? x / n : i, n: n }; };
    const L = side(a - 1, -1), R = side(b + 1, 1), n = b - a + 1, gross = windowSum(y, a, b), g = ((a + b) / 2 - L.x) / (R.x - L.x), bg = n * (L.m * (1 - g) + R.m * g);
    const net = gross - bg, unc = Math.sqrt(Math.max(gross, 1) + n * n * ((1 - g) * (1 - g) * L.m / Math.max(1, L.n) + g * g * R.m / Math.max(1, R.n)));
    return { net: net, unc: unc, sig: net / unc };
  }
  function findPeaks(y, o) {
    // Windows no wider than a peak can be: q.fwhm(channel) is the resolution in channels; without it, that of the strongest peak,
    // growing as the square root of the channel. A wide window would take a Compton edge for a peak.
    const q = o || {}, thr = q.sig === undefined ? 4 : q.sig, widths = q.widths || [1, 2, 3, 5, 7, 10, 14, 20], best = new Array(y.length).fill(null), res = q.fwhm || ownWidth(y);
    // A window centred between two peaks holds both and would beat either one: no peak stands where the counts rise clearly to both sides.
    const near = (i, c) => { const s = Math.round(0.2 * res(c)); return windowSum(y, i - s, i + s); }, above = (h, m) => h > 1.3 * m && h - m > 4 * Math.sqrt(h + m);
    const valley = (c, w) => { let l = 0, r = 0; for (let i = 1; i <= w; i++) { l = Math.max(l, near(c - i, c)); r = Math.max(r, near(c + i, c)); } return above(Math.min(l, r), near(c, c)); };
    const dip = (a, b) => { a = Math.round(a); b = Math.round(b); let m = Infinity; for (let i = Math.min(a, b) + 1; i < Math.max(a, b); i++) m = Math.min(m, near(i, a)); return above(Math.min(near(a, a), near(b, a)), m); };
    for (let c = 4; c < y.length - 4; c++) for (const w of widths) {
      if (c < 3 * w || c > y.length - 3 * w - 1 || (w > 2 && w > 1.3 * res(c)) || (w < 2 && res(c) > 1)) continue;
      const p = peakAt(y, c, w); if (p && p.net > 0 && (!best[c] || p.sig > best[c].sig) && !(p.sig >= thr && valley(c, w))) best[c] = p;
    }
    const tip = c => { let m = c; for (let i = c - best[c].w; i <= c + best[c].w; i++) if (near(i, c) > near(m, c)) m = i; return m; };      // the highest place of the window that is best at c
    const cand = [];
    for (let c = 0; c < y.length; c++) if (best[c] && best[c].sig >= thr) {
      const w = best[c].w; let isMax = true;
      for (let k = Math.max(0, c - w); k <= Math.min(y.length - 1, c + w); k++) if (best[k] && best[k].sig > best[c].sig && !dip(tip(c), tip(k))) { isMax = false; break; }
      if (isMax) cand.push({ c: c, p: best[c] });
    }
    const out = [];
    cand.sort((a, b) => b.p.sig - a.p.sig);                                    // of two candidates on one peak the more significant one stays
    for (const k of cand) {
      const w = k.p.w, p = k.p;
      // refine: width from the net counts above the straight-line background; centroid from the top of the peak only (a bit more than half
      // its width to each side, moved until it stays), so that a neighbour in the foot of the peak does not pull it away
      const bgl = windowSum(y, k.c - 2 * w, k.c - w - 1) / Math.max(1, Math.min(w, k.c - w) + 0), bgr = windowSum(y, k.c + w + 1, k.c + 2 * w) / Math.max(1, w);
      const net = i => Math.max(0, y[i] - bgl - (bgr - bgl) * clamp((i - (k.c - w)) / (2 * w), 0, 1));
      let s = 0, sx = 0, sxx = 0;
      for (let i = k.c - w; i <= k.c + w; i++) { const v = net(i); s += v; sx += v * i; sxx += v * i * i; }
      const cen = s > 0 ? sx / s : k.c, var_ = s > 0 ? sxx / s - cen * cen : 0, fw = 2.3548 * Math.sqrt(Math.max(var_, 0.25)), one = res(k.c);
      if (p.sig < 10 && (fw > 1.3 * Math.max(2, one) || w < 0.5 * one)) continue;      // weak, and wider or narrower than a peak is: a bend of the continuum
      let top = cen; const half = Math.min(w, Math.max(2, Math.round(0.6 * one)));
      for (let n = 0; n < 6 && s > 0; n++) { const m = clamp(Math.round(top), k.c - w, k.c + w); let a = 0, b = 0; for (let i = Math.max(0, m - half); i <= Math.min(y.length - 1, m + half); i++) { a += net(i); b += net(i) * i; } if (!(a > 0)) break; const was = top; top = b / a; if (Math.abs(top - was) < 0.02) break; }
      // the same peak again, found from its side: at the same top, or close by with no dip between the two
      if (out.some(q => Math.abs(top - q.centroid) < Math.max(1.5, 0.7 * one) || (Math.abs(k.c - q.c0) < Math.max(w + 1, q.w + 1, 1.4 * res(Math.max(k.c, q.c0))) && !dip(top, q.centroid)))) continue;
      out.push({ c0: k.c, centroid: top, fwhm: fw, net: p.net, unc: p.sd, sig: p.sig, w: w, bend: p.net < (one > 3 ? 0.1 : 0) * p.bg || (p.net < 0.2 * p.bg && fw > 1.3 * Math.max(2, one)) });      // bend: low and wide (with broad peaks: low), as likely a bend of the continuum as a line
    }
    // Where a neighbour stands in the channels beside a peak, they are no background: take the area again beside it.
    const half = p => Math.max(1.5, 1.3 * res(p.centroid) + 0.5);
    const kept = out.map(p => {
      const others = out.filter(q => q !== p), c = p.centroid;
      if (!others.some(q => Math.abs(q.centroid - p.c0) < 3 * p.w + half(q))) return p;
      const mid = side => others.filter(q => (q.centroid - c) * side > 0).reduce((a, q) => Math.min(a, Math.abs(q.centroid - c) / 2), half(p));      // two windows that would overlap meet half way
      const k = areaBeside(y, Math.ceil(c - mid(-1)), Math.floor(c + mid(1)), i => out.every(q => Math.abs(i - q.centroid) > half(q)));
      return Object.assign({}, p, { net: k.net, unc: k.unc, sig: k.sig });
    });
    return kept.filter(p => p.sig >= thr).sort((a, b) => a.centroid - b.centroid);
  }
  const resOf = run => c => run.det.fwhm(Math.max(0.01, (c * run.gain + run.off) / 1000)) / run.gain;      // resolution of a simulated detector, in channels
  const energyOf = (ch, cal) => (ch * cal.gain + cal.off) / 1000;
  // two-point energy calibration from channels and energies
  const calFrom = (c1, E1, c2, E2) => ({ gain: (E2 - E1) * 1000 / (c2 - c1), off: E1 * 1000 - (E2 - E1) * 1000 / (c2 - c1) * c1 });
  // identify peaks against the library: lines of NUC (and background) within a tolerance, tolKeV (a number, or a function of the energy in
  // MeV) + 0.15 %. A nuclide is named only when its strongest line and every line at least half as strong are there, and a bend of the
  // continuum is not named. A peak with less than
  // a quarter of the counts of another one, at an energy where that one makes an escape peak, a Compton edge or a backscatter peak, gets
  // that note, also next to a name: the energy alone cannot tell the two apart. So does a name that rests on peaks below 6 sigma only,
  // beside a peak of something else with more than four times the counts.
  function identify(peaks, cal, tolKeV) {
    const lib = [], at = p => energyOf(p.centroid, cal), tolOf = E => (tolKeV === undefined ? 3 : typeof tolKeV === 'function' ? tolKeV(E) : tolKeV) / 1000 + 0.0015 * E;
    for (const id of Object.keys(NUC)) for (const l of NUC[id].lines) lib.push({ id: id, E: l[0], y: l[1] });
    for (const l of BGLINES) lib.push({ id: 'bg', E: l[0], y: 0 });
    const covered = E => peaks.some(p => Math.abs(at(p) - E) <= Math.max(tolOf(E), 0.0006 * (p.fwhm || 0) * cal.gain));
    const there = {}; for (const id of Object.keys(NUC)) { const top = Math.max(...NUC[id].lines.map(l => l[1])); there[id] = NUC[id].lines.every(l => l[1] < 0.5 * top || covered(l[0])); }
    const known = lib.filter(x => x.id === 'bg' || there[x.id]);
    const lineOf = p => { const E = at(p), l = known.reduce((a, x) => (!a || Math.abs(x.E - E) < Math.abs(a.E - E) ? x : a), null); return l && Math.abs(l.E - E) <= tolOf(E) ? l.E : E; };
    const made = new Set(), out = new Map();                                   // strongest first: a peak that another one makes cannot be the source of a third
    for (const p of peaks.slice().sort((a, b) => b.net - a.net)) {
      const E = at(p), tol = tolOf(E), fw = 0.001 * (p.fwhm || 0) * cal.gain;
      const beside = peaks.some(q => q.net > 4 * p.net && Math.abs(at(q) - E) < 0.0025 * (q.fwhm || 0) * cal.gain);      // in the foot of a much stronger peak its place is less certain
      const m = p.bend ? [] : known.filter(l => Math.abs(l.E - E) <= (beside ? 2 : 1) * tol).sort((a, b) => Math.abs(a.E - E) - Math.abs(b.E - E));
      let note = '', best = Infinity;                                          // of several such readings the nearest; an escape peak before the others
      for (const q of peaks) {
        if (!(q.net > 4 * p.net) || made.has(q)) continue;
        const Q = lineOf(q), k = Q / 0.511, edge = Q * 2 * k / (1 + 2 * k), low = Q / (1 + 2 * k);
        const say = (off, s) => { if (off < best) { best = off; note = s + ' of the ' + (Q * 1000).toFixed(0) + ' keV line'; } };
        if (Q > 1.1 && Math.abs(Q - 0.511 - E) <= tol) say(0, 'single-escape peak');
        if (Q > 1.1 && Math.abs(Q - 1.022 - E) <= tol) say(0, 'double-escape peak');
        if (E < edge + tol && E > edge - tol - 1.2 * fw) say(1 + Math.abs(E - edge + 0.5 * fw), 'possible Compton edge');
        if (Q > 0.25 && E > low - tol && E < Q / (1 + 1.34 * k) + tol) say(1 + Math.abs(E - low), 'possible backscatter peak');
      }
      if (note) made.add(p);
      else if (m.length && p.sig < 6 && !m.some(l => l.id === 'bg' || peaks.some(q => (q.sig >= 6) && NUC[l.id].lines.some(x => Math.abs(x[0] - at(q)) <= tolOf(x[0])))) && peaks.some(q => q.net > 4 * p.net)) note = 'a chance bump (weak)';
      out.set(p, Object.assign({ E: E, matches: m.slice(0, 3), note: note }, p));
    }
    return peaks.map(p => out.get(p));
  }
  // The words of the table: the library lines, and the other reading of the same energy where there is one
  const readingOf = p => [p.matches.map(m => (m.id === 'bg' ? 'background line' : NUC[m.id].short) + ' ' + (m.E * 1000).toFixed(0)).join('; '), p.note].filter(Boolean).join('; or ') || 'none';
  // One acquisition of the spectrum page, from the values on the page. A scintillator's peaks are broad and pull at each other, so its
  // tolerance grows with their width.
  const tolBroad = fwhm => E => Math.max(3, 0.2 * fwhm(E));                    // fwhm(E) in keV
  // Nothing is listed below 20 keV: the first channel holds only half its counts, which looks like a peak beside it.
  const PEAK_FROM = 0.02;                                                      // MeV
  function pagePeaks(o) {
    const run = spectrumRun({ det: o.det, src: o.ids.map(id => ({ id: id, A: o.A })), t: o.t, dist: o.dist, gain: o.gain, bg: o.bg, seed: o.seed, nch: 1024 });
    return { run: run, peaks: identify(findPeaks(run.counts, { fwhm: resOf(run) }), { gain: run.gain, off: run.off }, o.det === 'bgo' ? tolBroad(run.det.fwhm) : 3).filter(p => p.E >= PEAK_FROM) };
  }
  // The same for a spectrum that was loaded: the width comes from its strongest peak. cal: { gain, off }
  function ownPeaks(counts, cal, sig) {
    const w = ownWidth(counts);
    return identify(findPeaks(counts, { sig: sig, fwhm: w }), cal, tolBroad(E => w((E * 1000 - cal.off) / cal.gain) * cal.gain));
  }
  // Net area at a line of known energy: windows of the detector's resolution, and beside them the counts under the peak from the nearest
  // channels that hold no other line of the sample. lines: the energies (MeV) of all its lines.
  function lineArea(run, E, lines) {
    const at = e => (e * 1000 - run.off) / run.gain, half = e => Math.max(1.5, 1.3 * run.det.fwhm(e) / run.gain + 0.5), c = at(E), w = half(E);
    return areaBeside(run.counts, Math.ceil(c - w), Math.floor(c + w), i => lines.every(e => Math.abs(i - at(e)) > half(e)));
  }
  // The efficiency page, from the values on it: calibration points and curve of the mixed source, and the activity of the unknown from its
  // strongest line. All lines are known here, so the areas come from lineArea.
  const EFF_CAL = ['ba133', 'cs137', 'co60', 'am241'];
  function effCalib(o) {
    const get = (src, seed) => spectrumRun({ det: 'hpge', src: src, t: o.t, dist: o.dist, gain: 2, bg: false, seed: seed, nch: 1024 }), all = ids => [].concat(...ids.map(id => NUC[id].lines.map(l => l[0])));
    const run = get(EFF_CAL.map(id => ({ id: id, A: o.A })), o.seed), es = all(EFF_CAL), pts = [];
    for (const id of EFF_CAL) for (const l of NUC[id].lines) {
      if (l[1] < 0.05) continue;
      const k = lineArea(run, l[0], es); if (!(k.sig >= 6)) continue;
      pts.push({ E: l[0], y: l[1], net: k.net, eff: k.net / (o.A * 1000 * o.t * l[1]), u: k.unc / k.net });
    }
    pts.sort((a, b) => a.E - b.E);
    const coef = pts.length >= 3 ? polyFitW(pts.map(p => Math.log(p.E)), pts.map(p => Math.log(p.eff)), pts.map(p => 1 / Math.pow(p.u, 2)), pts.length >= 7 ? 4 : 2) : null;
    let rms = null, act = null, dev = null, line = null;
    if (coef) { for (const p of pts) { p.fit = effCurve(coef, p.E); p.res = (p.eff / p.fit - 1) * 100; } rms = Math.sqrt(pts.reduce((a, p) => a + p.res * p.res, 0) / pts.length); }
    const un = get([{ id: o.unk, A: o.Aun }], o.seed + 100), top = NUC[o.unk].lines.reduce((a, l) => (l[1] > a[1] ? l : a)), k = lineArea(un, top[0], all([o.unk]));
    if (coef && k.sig >= 4) { line = top; act = k.net / (o.t * line[1] * effCurve(coef, line[0])) / 1000; dev = (act / o.Aun - 1) * 100; }
    return { pts: pts, coef: coef, rms: rms, act: act, dev: dev, line: line };
  }
  // efficiency calibration: log-log polynomial of degree 2 by weighted least squares
  function polyFitW(x, y, w, deg) {
    const n = deg + 1, A = [], bv = new Array(n).fill(0);
    for (let i = 0; i < n; i++) A.push(new Array(n).fill(0));
    for (let k = 0; k < x.length; k++) {
      const pw = []; for (let i = 0; i < n; i++) pw.push(Math.pow(x[k], i));
      for (let i = 0; i < n; i++) { bv[i] += w[k] * pw[i] * y[k]; for (let j = 0; j < n; j++) A[i][j] += w[k] * pw[i] * pw[j]; }
    }
    for (let i = 0; i < n; i++) {                                           // Gauss-Jordan
      let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
      [A[i], A[p]] = [A[p], A[i]]; [bv[i], bv[p]] = [bv[p], bv[i]];
      const dv = A[i][i]; for (let j = i; j < n; j++) A[i][j] /= dv; bv[i] /= dv;
      for (let r = 0; r < n; r++) if (r !== i) { const f = A[r][i]; for (let j = i; j < n; j++) A[r][j] -= f * A[i][j]; bv[r] -= f * bv[i]; }
    }
    return bv;
  }
  const effCurve = (c, E) => { const x = Math.log(E); let s = 0; for (let i = 0; i < c.length; i++) s += c[i] * Math.pow(x, i); return Math.exp(s); };

  // ============================================================================================================
  // 7. External dose from extended sources, air sampling
  // ============================================================================================================
  // dose-rate ratio (extended / point) for sources without self-attenuation. Lengths in the same unit.
  const lineRatio = (L, d) => 2 * Math.atan(L / (2 * d)) / (L / d);                      // perpendicular bisector
  const discRatio = (R, d) => Math.log(1 + R * R / (d * d)) * d * d / (R * R);          // on axis
  // uniform sphere of radius R (cm) of water-like material, point at distance d from the centre: ratio to the point value, with self-attenuation
  function sphereRatio(R, d, muPerCm) {
    const n = 16, step = 2 * R / n; let s = 0, v = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) {
      const x = -R + (i + 0.5) * step, y = -R + (j + 0.5) * step, z = -R + (k + 0.5) * step;
      if (x * x + y * y + z * z > R * R) continue;
      const rx = d - x, r2 = rx * rx + y * y + z * z, r = Math.sqrt(r2);
      // path from this point to the sphere surface towards the detector point (0..d,0,0 in the frame of the centre)
      const ux = rx / r, uy = -y / r, uz = -z / r, b = x * ux + y * uy + z * uz, c = x * x + y * y + z * z - R * R, path = -b + Math.sqrt(Math.max(0, b * b - c));
      s += Math.exp(-muPerCm * path) / r2; v += 1;
    }
    return s / v * d * d;
  }
  // task planning: dose (uGy) for a task of t hours at distance d (m) from A MBq of a nuclide, behind a shield (key, thickness cm, buildup B)
  function taskDose(o) {
    const rate = pointRate(o.nuc, o.A, o.d), T = o.key && o.t > 0 ? narrowT(o.nuc, o.key, o.t) * (o.B || 1) : 1;
    return { rate: rate * T, rateOpen: rate, T: T, dose: rate * T * o.hours };
  }

  // ---- air sampling -----------------------------------------------------------------------------------------------
  const AIRN = { i131: NUC.i131, f18: NUC.f18, tc99m: NUC.tc99m, cs137: NUC.cs137, pb212: { name: 'Pb-212 (thoron progeny)', short: 'Pb-212', T: 10.64 * HR } };
  // constant air concentration C (Bq/m3), flow Q (m3/s), efficiency ef, collection ts, delay td, count tc (s), counting efficiency ec (counts per decay)
  function airSingle(o) {
    const l = lam(o.T), phi = o.C * o.Q * o.ef, Aend = phi / l * (1 - Math.exp(-l * o.ts));
    const decays = Aend * Math.exp(-l * o.td) * (1 - Math.exp(-l * o.tc)) / l;
    return { Aend: Aend, decays: decays, counts: decays * o.ec, vol: o.Q * o.ts, sat: phi / l,
      invert: n => n * l * l / (o.ec * o.ef * o.Q * (1 - Math.exp(-l * o.ts)) * Math.exp(-l * o.td) * (1 - Math.exp(-l * o.tc))) };
  }
  const RN = { A: { name: 'Po-218', T: 3.05 * MIN, E: 6.00 + 7.69 }, B: { name: 'Pb-214', T: 26.8 * MIN, E: 7.69 }, C: { name: 'Bi-214', T: 19.9 * MIN, E: 7.69 } };
  // radon progeny on a filter: air concentrations CA, CB, CC (Bq/m3); alpha emissions = Po-218 plus Po-214 (in step with Bi-214)
  function airRadon(o) {
    const lA = lam(RN.A.T), lB = lam(RN.B.T), lC = lam(RN.C.T), dt = o.dt || 0.5, ph = o.Q * o.ef;
    let A = 0, B = 0, C = 0, t = 0, ca = 0, cw = 0;
    const tEnd = o.ts + o.td + o.tc, series = [];
    const N = Math.ceil(tEnd / dt);
    for (let i = 0; i < N; i++) {
      const inSamp = t < o.ts;
      const dA = (inSamp ? ph * o.CA : 0) - lA * A, dB = (inSamp ? ph * o.CB : 0) + lA * A * 0 - lB * B, dC = (inSamp ? ph * o.CC : 0) - lC * C;
      // on the filter: decay of A feeds B, B feeds C
      const nA = A + dA * dt, nB = B + (dB + lA * A) * dt, nC = C + (dC + lB * B) * dt;
      if (t >= o.ts + o.td) cw += (lA * A + lC * C) * dt;                 // alpha emissions in the counting window
      A = Math.max(0, nA); B = Math.max(0, nB); C = Math.max(0, nC); t += dt;
      if (i % Math.max(1, Math.round(N / 240)) === 0) series.push([t / 60, A * 1, B * 1, C * 1, A + C]);
    }
    return { A: A, B: B, C: C, alphaCounts: cw * o.ec, series: series };
  }
  // potential alpha energy per Bq of each member (J per Bq of the member in air), and the equilibrium-equivalent factors
  const MEV = 1.602176634e-13;
  function radonQuant(CA, CB, CC, CRn) {
    const paec = (CA * RN.A.E / lam(RN.A.T) + CB * RN.B.E / lam(RN.B.T) + CC * RN.C.E / lam(RN.C.T)) * MEV;       // J per m3 (per atom: E / (activity/lambda))
    const k = ['A', 'B', 'C'].map(s => RN[s].E / lam(RN[s].T)), ks = k.reduce((a, b) => a + b, 0);
    const eec = (CA * k[0] + CB * k[1] + CC * k[2]) / ks;
    return { paec: paec, eec: eec, F: CRn > 0 ? eec / CRn : NaN, wl: paec / (1.3e5 * MEV * 1000), k: k.map(v => v / ks) };
  }

  // ============================================================================================================
  // 8. Page framework: pages and their parts, set-ups, shared helpers
  // ============================================================================================================
  const SECTION = 'Survey and field lab', AREA = 'Radiation protection';
  const TABS = [['survey', 'Survey instruments'], ['contam', 'Contamination'], ['counting', 'Counting and limits'], ['dose', 'External dose'], ['air', 'Air sampling']];
  // one line under the page head: where to start on each page
  const TRY = {
    'survey-response': 'Compare the bare Geiger-Muller tube with the compensated one at 0.060 MeV, then move the photon energy up to 0.662 MeV.', 'survey-cal': 'Calibrate the meter and look at how far its readings are from the reference.',
    'survey-walk': 'Press "Take reading" at the corners, then walk towards a rising reading. Five readings give a hot-spot estimate.', 'survey-own': 'Load your own survey readings, or try the sample, to map them on the room plan.',
    'contam-probe': 'Move the probe away from the surface and watch the efficiency and the minimum detectable activity change.', 'contam-wipe': 'Change the wipe area and efficiency and see the removable activity.',
    'counting-limits': 'Predict how much the MDA falls if you count four times as long, then change the counting time and look.', 'counting-times': 'Move the split between sample and background time and find the best split.',
    'counting-spectrum': 'Run the spectrum and identify the peaks.', 'counting-eff': 'Fit the efficiency curve through the calibration points.', 'counting-own': 'Load your own counts or spectrum, or use the sample.',
    'dose-sources': 'Switch between a point, a line and a disc and see where the point-source rule stops working.', 'dose-shield': 'Predict the tenth-value layer, then run the Monte Carlo and see the buildup.',
    'dose-beta': 'Choose a beta emitter and a shield and compare the beta dose with the bremsstrahlung.', 'dose-task': 'Bring the task within its constraint: time, distance and shielding each give something.',
    'air-air': 'Switch between a radon sample and a single radionuclide on a filter.' };
  const MODES = {
    survey: [['response', 'Response', 'Energy response, dead time, saturation and response time'], ['cal', 'Calibrate', 'Calibrate with a reference source'], ['walk', 'Walk-around', 'A survey of a room with hidden sources'], ['own', 'My survey', 'Your own survey readings']],
    contam: [['probe', 'Probe', 'Probe efficiency, distance and minimum detectable activity'], ['wipe', 'Wipe test', 'Removable contamination by wipe test']],
    counting: [['limits', 'Limits', 'Decision threshold and detection limit'], ['times', 'Times', 'Sample and background counting times'], ['spectrum', 'Spectrum', 'A simulated gamma spectrum'], ['eff', 'Efficiency', 'Efficiency calibration'], ['own', 'My data', 'Your own counts and spectrum']],
    dose: [['sources', 'Sources', 'Point, line, disc and volume sources'], ['shield', 'Shielding', 'Slab shielding with a Monte Carlo buildup'], ['beta', 'Beta', 'Beta shielding and bremsstrahlung'], ['task', 'Task', 'Time, distance and shielding for a task']],
    air: [['air', 'Air sample', 'Sampler, filter, decay and derived air concentration']]
  };
  // route preset id -> { tab, mode, set (overrides of the page defaults) }
  const PRE = {
    'gm-bare': { tab: 'survey', mode: 'response', title: 'Geiger-Muller tube, bare', set: { inst: 'gm', E: 0.06, D: 20 } },
    'ion': { tab: 'survey', mode: 'response', title: 'Ionisation chamber in a high field', set: { inst: 'ion', E: 0.662, D: 1000000 } },
    'compensated': { tab: 'survey', mode: 'response', title: 'Energy-compensated Geiger-Muller', set: { inst: 'gmc', E: 0.06, D: 20 } },
    'calibration': { tab: 'survey', mode: 'cal', title: 'Calibrate a meter with Cs-137', set: {} },
    'walkaround': { tab: 'survey', mode: 'walk', title: 'Walk-around survey', set: {} },
    'mysurvey': { tab: 'survey', mode: 'own', title: 'Map my own survey readings', set: {} },
    'alpha-probe': { tab: 'contam', mode: 'probe', title: 'Alpha probe, 100 cm²', set: { kind: 'alpha', nucl: 'am241', rp: 5.64, tw: 0.8, bkg: 0.03, d: 3 } },
    'beta-probe': { tab: 'contam', mode: 'probe', title: 'Beta pancake probe', set: { kind: 'beta', nucl: 'p32', rp: 2.2, tw: 2, bkg: 0.6, d: 10 } },
    'wipe': { tab: 'contam', mode: 'wipe', title: 'Wipe test', set: {} },
    'currie': { tab: 'counting', mode: 'limits', title: 'Decision threshold and detection limit', set: {} },
    'times': { tab: 'counting', mode: 'times', title: 'Counting times', set: {} },
    'spectrum': { tab: 'counting', mode: 'spectrum', title: 'Gamma spectrum', set: {} },
    'efficiency': { tab: 'counting', mode: 'eff', title: 'Efficiency calibration', set: {} },
    'mycounts': { tab: 'counting', mode: 'own', title: 'My counts and spectrum', set: {} },
    'point': { tab: 'dose', mode: 'sources', title: 'Point source', set: { geom: 'point' } },
    'extended': { tab: 'dose', mode: 'sources', title: 'Extended sources', set: { geom: 'disc' } },
    'slab': { tab: 'dose', mode: 'shield', title: 'Slab shielding', set: {} },
    'betashield': { tab: 'dose', mode: 'beta', title: 'Beta shielding', set: {} },
    'task': { tab: 'dose', mode: 'task', title: 'Plan a task', set: {} },
    'radon': { tab: 'air', mode: 'air', title: 'Radon progeny on a filter', set: { kind: 'radon' } },
    'filter': { tab: 'air', mode: 'air', title: 'Radionuclide on a filter', set: { kind: 'single' } }
  };
  BL.addPresets('hpfield', Object.keys(PRE).map(id => ({ id: id, title: PRE[id].title })));
  // the switcher lists every set-up under its page's name; picking one of another page opens that page
  const pageName = tab => TABS.find(t => t[0] === tab)[1];
  const SETUPS = Object.keys(PRE).map(id => ({ id: id, title: PRE[id].title, group: pageName(PRE[id].tab) }));
  // the set-up a page opens with when it is chosen in the head: its values are the page's own starting values
  const HOME = { 'survey-response': 'gm-bare', 'survey-cal': 'calibration', 'survey-walk': 'walkaround', 'survey-own': 'mysurvey', 'contam-probe': 'beta-probe', 'contam-wipe': 'wipe',
    'counting-limits': 'currie', 'counting-times': 'times', 'counting-spectrum': 'spectrum', 'counting-eff': 'efficiency', 'counting-own': 'mycounts',
    'dose-sources': 'extended', 'dose-shield': 'slab', 'dose-beta': 'betashield', 'dose-task': 'task', 'air-air': 'radon' };
  const DEFAULT_MODE = { survey: 'response', contam: 'probe', counting: 'limits', dose: 'sources', air: 'air' };
  // What the trainee leaves on a page (values, readings, own data, finished runs) is kept for this visit under the history entry
  // and the set-up, so Back and a change of page show it again. A set-up that is picked starts afresh; Reset set-up puts the
  // controls back and leaves the results.
  const KEPT = new Map();
  // the set-up last shown: under the history entry (the plain address opens it again), and under the entry and the page's part
  const LAST = new Map();
  const lastSet = (k, v) => { LAST.delete(k); LAST.set(k, v); while (LAST.size > 200) LAST.delete(LAST.keys().next().value); };
  const entryNo = () => { try { const s = history.state; return s && typeof s === 'object' && s.bl !== undefined && s.bl !== null ? String(s.bl) : ''; } catch (e) { return ''; } };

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
      const btn = BL.ui.button({ id: o.id + '-check', label: 'Check my prediction', size: 'small', onClick: () => {
        const a = actual();
        if (!isFinite(a)) return;
        let r = null;
        try { r = p.reveal(a); } catch (e) { /* the card still shows the number */ }
        if (!r || r.predicted === null || r.predicted === undefined) { BL.toast('Type your prediction first.'); return; }   // reveal takes a typed number as the prediction
        if (after) after(r.predicted, a);
      } });
      return h('div', { class: 'hpf-predict', id: o.id + '-card' }, p.el, btn);
    },
    miss(v, a) { return Math.abs(v - a) / Math.max(Math.abs(a), 1e-9); },   // relative miss of a prediction: 0 is exact
  };
  const MISSIONS = [
    { id: 'hpfield-hotspot', section: 'hpfield', title: 'Find the hot spot in the room', level: 2, preset: 'walkaround', roles: ['hp', 'dimp'],
      goal: 'On the walk-around survey, take readings and get a hot-spot estimate within 1 m of a hidden source without revealing the sources.',
      steps: ['Take readings round the room', 'Move towards the rising reading', 'Get five readings for the estimate'],
      hint: 'Look at the trend, not one number. The dose rate of a low-energy source is small, and only a bare Geiger-Muller tube makes it look large: try another instrument.',
      learn: 'A systematic search beats wandering: a grid of readings, then a move up the gradient. The reading falls as 1 over the distance squared, so a source is easy to find from the trend even when the noise is large.',
      stars: ['Estimate within 1 m', 'Within 0.5 m', 'Within 0.5 m using 10 readings or fewer'] },
    { id: 'hpfield-mda', section: 'hpfield', title: 'Halve the detection limit, honestly', level: 2, preset: 'currie', roles: ['hp'],
      goal: 'On the decision threshold page, bring the MDA below 0.35 Bq with a sample count of an hour or less, without loosening the false-positive or false-negative rate above 5 %.',
      steps: ['Predict what four times the counting time does', 'Change the sample or the background counting time', 'Bring the MDA under 0.35 Bq in an hour or less with both error rates at 5 % or less'],
      hint: 'The background is counted too: a longer background count lowers the noise of the subtraction.',
      learn: 'The detection limit falls more slowly than the square root of the time, because the background count carries its own noise: counting the background longer is often the cheapest improvement.',
      stars: ['MDA under 0.35 Bq', 'Under 0.30 Bq', 'Under 0.22 Bq'] },
    { id: 'hpfield-shield', section: 'hpfield', title: 'Shield a source to a tenth', level: 2, preset: 'slab', roles: ['hp', 'romp'],
      goal: 'On the shielding page, run the Monte Carlo and set the thickness so the broad-beam dose behind the slab is a tenth or less of the open-beam dose.',
      steps: ['Predict the tenth-value layer', 'Run the Monte Carlo', 'Set a thickness that gets the broad-beam dose to 10 % or less'],
      hint: 'The narrow-beam tenth-value layer is a minimum: scattered photons add a buildup, so the slab has to be thicker.',
      learn: 'A broad beam behind a slab has scattered photons that the narrow-beam exponential removes, so the real dose is the narrow-beam figure times a buildup factor of one or more. Reading a narrow-beam number as the dose behind a wall understates it.',
      stars: ['Broad-beam dose at or under 10 %', 'Within 1.5 tenth-value layers', 'Within 1.2 tenth-value layers'] },
    { id: 'hpfield-task', section: 'hpfield', title: 'Plan a task to its constraint', level: 3, preset: 'task', roles: ['hp'],
      goal: 'On the task page, bring the dose for the job within its constraint using time, distance and shielding (run the buildup if you use a shield).',
      steps: ['Read the baseline dose', 'Try time and distance first', 'Add a shield and find its buildup'],
      hint: 'Doubling the distance cuts the dose to a quarter; halving the time halves it; a shield needs its buildup.',
      learn: 'ALARA means finding the cheapest combination that meets the constraint: distance is often free, time costs the job, and a shield costs handling dose and money. A shield needs the buildup, or its effect is overstated.',
      stars: ['Within the constraint', 'With a working distance of 5 m or less and at least 10 minutes', 'Also with no more than 3 cm of shield'] },
  ];
  W3.add(MISSIONS);

  // disposables for one page
  function mk() {
    const dead = [];
    return {
      chart(o, id) { const el = h('div', { class: 'hpf-chart', id: id || null }), c = new BL.Chart(el, o || { aspect: 0.62, maxH: 320, minH: 200 }); dead.push(() => c.destroy()); return { el: el, set: s => c.set(s), chart: c }; },
      plot(id) { return this.chart({ screen: true, aspect: 0.5 }, id); },                // a chart on the dark stage: it fills its pane
      stage(canvas, o) { const s = BL.ui.stage(canvas, o); dead.push(() => s.destroy()); return s; },
      later(fn) { dead.push(fn); },
      destroy() { while (dead.length) { try { dead.pop()(); } catch (e) { /* already gone */ } } }
    };
  }
  const sig = (x, n) => (x === null || x === undefined || !isFinite(x) ? '–' : fmt.sig(x, n || 3));
  const esc3 = x => (x === 0 ? '0' : Math.abs(x) >= 1e4 || Math.abs(x) < 1e-2 ? x.toExponential(2) : fmt.sig(x, 3));
  // Authored symbols become real subscripts; plain text stays text, never interpreted as HTML.
  const symbols = txt => txt.split(/([A-Za-zα-ω]+_[A-Za-z]+)/).map((x, i) => i % 2 ? h('span', { class: 'hpf-sym' }, x.slice(0, x.indexOf('_')), h('sub', { text: x.slice(x.indexOf('_') + 1) })) : x);
  const P = (txt) => h('p', null, symbols(txt));
  const PH = (html) => h('p', { html: html });
  const logSpace = (a, b, n) => { const o = []; for (let i = 0; i < n; i++) o.push(a * Math.pow(b / a, i / (n - 1))); return o; };
  const linSpace = (a, b, n) => { const o = []; for (let i = 0; i < n; i++) o.push(a + (b - a) * i / (n - 1)); return o; };
  const floorLog = v => Math.max(v, 1e-6);
  const nucItems = ids => ids.map(id => [id, NUC[id].short]);
  const dieOn = (el, fn) => { el.__die = fn; return el; };

  // The trainee's own data in a kept record: it goes when the data is cleared, on this page or for the whole program.
  const ownMark = key => ({ box: BL.importer.mem, held: !!BL.importer.recall(key) });
  const ownStands = (key, m) => !!m && m.box === BL.importer.mem && (!m.held || !!BL.importer.recall(key));
  const dropOwn = names => { for (const rec of KEPT.values()) for (const n of names) delete rec.mem[n]; };

  // build a page: the workbench with the pages in its head, and the state this page starts from
  function shell(ctx, o) {
    const wb = BL.ui.workbench({
      id: 'hpf-wb', section: 'hpfield', eyebrow: AREA, title: SECTION, purpose: o.purpose, stageTitle: o.title,
      limits: o.limits, about: o.about, aboutMore: o.aboutMore, presets: { view: 'hpfield', items: SETUPS, current: ctx.id, idPrefix: 'hpfield-preset-' }
    });
    const tabs = BL.ui.tabs({ id: 'hpf-tabs', label: 'Pages of the ' + SECTION, items: TABS, value: ctx.tab, panel: wb.root.querySelector('.wb-body'), onChange: v => ctx.go(v, DEFAULT_MODE[v]) });
    const parts = MODES[ctx.tab];
    wb.topics(tabs);
    // the parts of a page stand beside the pages, or under them on a phone: outside the kit's topic row, whose arrows and fade
    // belong to the pages alone
    const box = tabs.parentNode, row = h('div', { class: 'hpf-topics' });
    box.parentNode.insertBefore(row, box); row.appendChild(box);
    if (parts.length > 1) {
      row.appendChild(BL.ui.tabs({ id: 'hpf-mode', label: 'Parts of ' + pageName(ctx.tab), sub: true, panel: false, items: parts.map(m => [m[0], m[1]]), value: ctx.mode, onChange: v => ctx.go(ctx.tab, v) }));
      for (const m of parts) { const b = row.querySelector('#hpf-mode-' + m[0]); if (b) b.title = m[2]; }
    }
    const entry = entryNo(), key = entry + '|' + ctx.id, fresh = () => Object.assign({}, o.defaults, ctx.set);
    let rec = KEPT.get(key);
    // called when a set-up opens for the first time, and by Reset set-up; ctx.inside: a page chosen in the head, never a Reset
    const start = () => { if (!rec || !entry) rec = { st: fresh(), mem: {} }; else if (!ctx.inside) rec.st = fresh(); };
    wb.setup(ctx.id, start);
    if (!rec) start();
    KEPT.delete(key); KEPT.set(key, rec);
    while (KEPT.size > 40) KEPT.delete(KEPT.keys().next().value);
    const k = mk();
    k.later(() => wb.panes(null));                                          // the panes listen on the document while they stand
    return { k: k, wb: wb, st: rec.st, mem: rec.mem, hush: 0, upd: () => {} };
  }
  // one picture on the stage, under its own title; el is a chart's box or a canvas
  const picture = (pg, id, title, el) => pg.wb.panes([{ id: id, title: title, el: el }]);
  // slider bound to st[key]; the page's upd() runs after a change
  function sl(pg, id, label, min, max, key, unit, o) {
    o = o || {};
    const ctl = BL.ui.slider(Object.assign({ id: 'hpf-' + id, label: label, min: min, max: max, value: pg.st[key], unit: unit, onChange: v => { pg.st[key] = v; if (o.after) o.after(v); pg.upd(); } }, o.opts || {}));
    return ctl;
  }
  function seg(pg, id, label, items, key, o) {
    o = o || {};
    return BL.ui.seg(Object.assign({ id: 'hpf-' + id, label: label, items: items, value: pg.st[key], onChange: v => { pg.st[key] = v; if (o.after) o.after(v); pg.upd(); } }, o.opts || {}));
  }
  function sel(pg, id, label, items, key, o) {
    o = o || {};
    return BL.ui.select(Object.assign({ id: 'hpf-' + id, label: label, items: items, value: pg.st[key], onChange: v => { pg.st[key] = v; if (o.after) o.after(v); pg.upd(); } }, o.opts || {}));
  }
  function tog(pg, id, label, key, o) {
    o = o || {};
    return BL.ui.toggle(Object.assign({ id: 'hpf-' + id, label: label, value: !!pg.st[key], onChange: v => { pg.st[key] = v; if (o.after) o.after(v); pg.upd(); } }, o.opts || {}));
  }
  // a read-out; a symbol in its label (σ, ε_i, L_C, t_sample) keeps its case where labels are set in capitals
  const symLabel = t => { const p = t.split(/([^\s()]*[α-ω][^\s()]*|\b[A-Za-z]_[A-Za-z]+|\b[kM]eV\b)/); return p.length < 2 ? t : h('span', null, p.map((x, i) => (i % 2 ? h('span', { class: 'hpf-sym' }, symbols(x)) : x))); };
  // The first row of the strip stays low so that the picture keeps its room: short words, and the badge beside the value.
  const tile = (id, label, unit, o) => {
    const t = BL.ui.tile(Object.assign({ id: 'hpf-t-' + id, label: symLabel(label), unit: unit }, o || {})), v = t.querySelector('.ui-tile-value'), s = t.querySelector('.ui-tile-state');
    if (v && s) v.appendChild(s);
    return t;
  };
  // A number column without a format of its own shows four figures; whole numbers stay whole.
  const fourFig = v => (Number.isInteger(v) ? String(v) : Math.abs(v) >= 1000 ? v.toFixed(0) : sig(v, 4)), dec = n => v => v.toFixed(n);
  const table = (id, cols, rows, o) => BL.ui.table(Object.assign({ id: 'hpf-' + id, columns: cols.map(c => (c.num && !c.format ? Object.assign({}, c, { format: fourFig }) : c)), rows: rows, dense: true }, o || {}));
  const chartSpec = (xl, yl, series, o) => Object.assign({ x: Object.assign({ label: xl.label, unit: xl.unit }, xl), y: Object.assign({ label: yl.label, unit: yl.unit }, yl), series: series }, o || {});
  // the trainee's own data: buttons to load a table, to try a sample and to clear it. None is filled: a phone's bar would call it "Run"
  function dataBar(pg, key, o) {
    const bar = h('div', { class: 'row hpf-databar' });
    bar.appendChild(BL.ui.button({ id: 'hpf-load-' + key, label: o.label || 'Use my own data', icon: 'plus', onClick: () => BL.importer.open({ accept: ['table'], title: o.title, help: o.help, columns: o.columns, sample: o.sample, onData: res => { BL.importer.remember('hpfield-' + key, res, res.keep); o.onData(res); } }) }));
    bar.appendChild(BL.ui.button({ id: 'hpf-sample-' + key, label: 'Try a sample', icon: 'flask', kind: 'quiet', onClick: () => o.onData(o.sample()) }));
    bar.appendChild(BL.importer.clearButton('hpfield-' + key, () => o.onClear()));
    return bar;
  }
  const colVals = (res, id) => (res.map && res.map[id] ? res.map[id].values : null);
  const REF_NOTE = 'Refer to the evaluated nuclear data and to your regulator before using any number from this page for real work.';
  const ABOUT_COMMON = () => [P('Nuclide data (half-lives, photon energies and yields) are rounded teaching values. Photon attenuation and energy-absorption coefficients are the NIST tables inside this program. ' + REF_NOTE)];

  // ============================================================================================================
  // 9. Tab 1: survey instruments
  // ============================================================================================================
  function pageResponse(ctx) {
    const pg = shell(ctx, {
      title: 'Survey instruments: energy and rate response',
      purpose: 'Choose a survey instrument and see how its reading follows photon energy, dose rate and time, and where it goes wrong.',
      limits: 'The responses are computed from simple wall, sleeve and crystal models using the NIST tables, normalised to 662 keV, and describe the type of instrument, not a product. The Geiger-Muller model leaves out the fluorescence of the sleeve and the electrons made in it. Next to a measured tube with a thin steel wall (80 mg/cm²) it gives only 0.5 to 0.7 of the reading from 30 to 250 keV, and 1.5 times the reading at 1.25 MeV. The measured energy-response curve is not reproduced within the validation tolerance; use this as a qualitative teaching model, not a correction curve for an instrument. Dead time, sensitivity and recombination figures are typical values you can change.',
      about: [P('Photon response is the reading per unit air kerma, relative to the reading at 662 keV (Cs-137), where a survey meter is usually calibrated. A thin wall lets low-energy photons in but hands the gas fewer electrons than a thick one; a steel wall converts low-energy photons far more efficiently than air does, which is why a bare Geiger-Muller tube over-reads: in this model about five times near 60 keV with a wall of 400 mg/cm², and about eight times with a thin one (80 mg/cm²), where measured tubes reach 13. A sleeve of tungsten and copper with an open part lowers the peak. Its thickness and opening were chosen here to make this tube as flat as the model allows, from about 0.65 to 1.6 between 60 keV and 1.25 MeV; good real sleeves do better, about 20 to 30%. Below 50 keV the tube with a sleeve reads too little.'),
        P('Geiger-Muller tubes are paralysable: at very high rates a new pulse arriving in the dead time extends it, so the count rate peaks at 1/(e tau) and then falls. An instrument reading a falling number in a rising field can show a dangerously low reading. Ionisation chambers do not count pulses, but ion recombination loses charge at high dose rates. Rate meters smooth counts with a time constant T; their relative fluctuation is 1/sqrt(2 n T) for a count rate n.'),
        P('Normalised response curves are shown for photons. The neutron rem counter curve is a schematic shape (flat in the middle, high at low energies, falling above about 10 MeV), not measured data.')].concat(ABOUT_COMMON()),
      defaults: { inst: 'gm', E: 0.06, D: 20, wall: null, ft: null, L: 1, tau: null, sens: null, T: 3 }
    });
    const st = pg.st, wb = pg.wb, I0 = () => INST[st.inst];
    const setDefaults = () => { const I = I0(); st.wall = I.t; st.ft = I.ft || 0.35; st.tau = I.tau; st.sens = I.sens; };
    if (st.wall === null) setDefaults();                                   // a set-up names the instrument; the rest is its type's own
    const ctls = {};
    ctls.inst = sel(pg, 'inst', 'Instrument', INST_LIST.map(k => [k, INST[k].name]), 'inst', { after: () => { setDefaults(); ctls.wall.set(st.wall); ctls.ft.set(st.ft); ctls.tau.set(st.tau); ctls.sens.set(st.sens); note.textContent = I0().note; } });
    const note = h('p', { class: 'small muted', id: 'hpf-inst-note', text: I0().note });
    ctls.wall = sl(pg, 'wall', 'Wall thickness', 3, 3000, 'wall', 'mg/cm²', { opts: { log: true, help: 'Mass per area of the wall or window in front of the sensitive volume.' } });
    ctls.ft = sl(pg, 'ft', 'Sleeve thickness (compensated GM)', 0.05, 2, 'ft', 'mm', { opts: { log: true, help: 'Tungsten over 1 mm of copper, with 20% of the tube left open. Used only by the compensated Geiger-Muller.' } });
    ctls.L = sl(pg, 'xl', 'Crystal thickness', 0.2, 5, 'L', 'cm', { opts: { help: 'Thickness of the dense scintillator (used only by the crystal).' } });
    wb.rail.appendChild(BL.ui.group('Instrument', [ctls.inst, note, ctls.wall, ctls.ft, ctls.L]));
    ctls.E = sl(pg, 'e', 'Photon energy of the field', 0.01, 3, 'E', 'MeV', { opts: { log: true, decimals: 3 } });
    ctls.D = sl(pg, 'dose', 'True dose rate', 0.1, 1e8, 'D', 'µGy/h', { opts: { log: true, help: 'Air kerma rate that a perfect instrument would show.' } });
    wb.rail.appendChild(BL.ui.group('Field', [ctls.E, ctls.D]));
    ctls.tau = sl(pg, 'tau', 'Dead time', 0, 1000, 'tau', 'µs', { opts: { step: 1 } });
    ctls.sens = sl(pg, 'sens', 'Sensitivity at 662 keV', 0.1, 1000, 'sens', 'cps per µGy/h', { opts: { log: true } });
    ctls.T = sl(pg, 'tc', 'Rate-meter time constant', 0.5, 30, 'T', 's', { opts: { log: true } });
    wb.rail.appendChild(BL.ui.group('Electronics', [ctls.tau, ctls.sens, ctls.T], { collapsible: true, open: false }));
    const cE = pg.k.plot(), cD = pg.k.plot('hpf-p-sat');
    wb.panes([{ id: 'energy', title: 'Energy response', el: cE.el }, { id: 'rate', title: 'Rate response', el: cD.el }]);
    wb.trace({ chart: cE.chart });
    const tiles = { r: tile('resp', 'Relative response', '', { help: 'Reading per unit air kerma relative to the reading at 662 keV.' }), rd: tile('read', 'Reading in this field', 'µGy/h'), loss: tile('loss', 'Loss at this rate', '%', { help: 'Counts lost in the dead time, or charge lost to ion recombination in a chamber. A Geiger-Muller tube is paralysable: its reading never exceeds 1/(e tau) counts per second, and falls once the true rate passes 1/tau.' }), sd: tile('sd', 'Rate-meter noise (1σ)', '%') };
    wb.strip.set([tiles.rd, tiles.r, tiles.loss, tiles.sd], { lead: 0 });
    const cT = pg.k.chart();
    wb.panels.appendChild(BL.ui.panel('Reading after the instrument enters the field', cT.el, { id: 'hpf-p-time' }));
    const params = () => ({ t: st.wall, ft: st.ft, L: st.L, tau: st.tau, sens: st.sens });
    pg.upd = () => {
      const I = I0(), p = params(), rem = st.inst === 'rem';
      const Es = rem ? logSpace(1e-8, 100, 90) : logSpace(0.01, 3, 90);
      const pts = Es.map(E => [E, clamp(response(st.inst, E, p), 0.01, 50)]);
      cE.set(chartSpec({ label: rem ? 'Neutron energy' : 'Photon energy', unit: 'MeV', log: true, min: Es[0], max: Es[Es.length - 1] }, { label: 'Response relative to 662 keV', log: true, min: 0.01, max: 50 },
        [{ name: I.short, color: '--s1', pts: pts }, { name: 'Ideal (flat)', color: '--s4', dash: [5, 4], pts: [[Es[0], 1], [Es[Es.length - 1], 1]] }],
        { marks: rem ? [] : [{ x: st.E, label: 'This field' }], label: 'Energy response of ' + I.name, legendAlways: true }));
      const Dtrue = st.D, rd = readingAt(st.inst, Dtrue, st.E, p), r = response(st.inst, st.E, p), asRead = Dtrue * r;
      const Ds = logSpace(0.1, 1e8, 80), ptsD = Ds.map(D => [D, floorLog(readingAt(st.inst, D, st.E, p).reading)]);
      cD.set(chartSpec({ label: 'True dose rate', unit: 'µGy/h', log: true, min: 0.1, max: 1e8 }, { label: 'Reading', unit: 'µGy/h', log: true, min: 0.01, max: 1e9 },
        [{ name: 'Instrument', color: '--s1', pts: ptsD }, { name: 'Reading = true', color: '--s4', dash: [5, 4], pts: [[0.1, 0.1], [1e8, 1e8]] }], { marks: [{ x: Dtrue, label: 'This field' }], label: 'Reading against true dose rate', legendAlways: true }));
      const sdRel = I.kind === 'current' ? 0.01 : rateMeterSD(rd.n === null ? 0 : rd.n, st.T), Tt = linSpace(0, 5 * st.T, 60);
      const r0 = rd.reading, sdv = isFinite(sdRel) ? Math.min(sdRel, 5) * r0 : 0;
      cT.set(chartSpec({ label: 'Time since entering the field', unit: 's', min: 0, max: 5 * st.T }, { label: 'Reading', unit: 'µGy/h', min: 0 },
        [{ name: 'Mean reading', color: '--s1', pts: Tt.map(t => [t, r0 * rateMeterAt(t, st.T)]), band: Tt.map(t => [t, Math.max(0, r0 * rateMeterAt(t, st.T) - sdv), r0 * rateMeterAt(t, st.T) + sdv]) },
          { name: 'True dose rate x response', color: '--s2', dash: [5, 4], pts: [[0, asRead], [5 * st.T, asRead]] }], { label: 'Rate-meter reading against time', legendAlways: true }));
      tiles.r.update({ value: r, sub: st.inst === 'rem' ? 'schematic' : r > 1.5 ? 'over-reads' : r < 0.67 ? 'under-reads' : 'within a third of 662 keV', state: r > 2 || r < 0.5 ? 'bad' : r > 1.33 || r < 0.75 ? 'warn' : 'good' });
      const wrong = rd.reading / Math.max(Dtrue * (st.inst === 'rem' ? 1 : 1), 1e-12);
      tiles.rd.update({ value: rd.reading, unit: 'µGy/h', sub: 'true ' + esc3(Dtrue) + ' µGy/h; ratio ' + sig(wrong, 3), state: Math.abs(Math.log(wrong)) > Math.log(2) ? 'bad' : Math.abs(Math.log(wrong)) > Math.log(1.3) ? 'warn' : 'good' });
      tiles.loss.update({ value: rd.loss * 100, unit: '%', sub: I.kind === 'gm' ? 'paralysable dead time' : I.kind === 'current' ? 'ion recombination' : 'non-paralysable', state: rd.loss > 0.2 ? 'bad' : rd.loss > 0.05 ? 'warn' : 'good' });
      tiles.sd.update({ value: isFinite(sdRel) ? sdRel * 100 : null, unit: '%', sub: I.kind === 'current' ? 'electrometer, typical' : 'count rate ' + esc3(rd.n || 0) + ' per s' });
    };
    pg.upd();
    return pg;
  }

  // ---- calibration ---------------------------------------------------------------------------------------------
  function pageCal(ctx) {
    const pg = shell(ctx, {
      title: 'Calibrating a survey meter with a reference source',
      purpose: 'Measure a reference source at several distances, correct for room scatter and background by fitting the inverse-square law, and find the calibration factor.',
      limits: 'The source is a point source with a known activity; the room adds a scatter term that does not fall with distance. The instrument has a hidden true calibration factor and a reading noise you set; one run is one set of readings, so repeat it to see the scatter in the result.',
      about: [P('If the reading is M(d) = N⁻¹ [K₁/d² + S], with K₁ the air kerma rate from the source alone at 1 m, S a constant from room scatter and natural background, and N the calibration factor (true value divided by indication), then plotting M against 1/d² gives a straight line with slope K₁/N and intercept S/N. The slope gives N without the bias from scatter. Using one distance with the 1/d² law alone biases N by the scatter fraction, worst at large distances where scatter is a bigger share.'),
        P('A calibration should also account for source uncertainty (activity and decay since the certificate), the effective centre of the detector (a fit parameter in real work), air attenuation and the source-to-detector geometry. They are mentioned, not modelled.')].concat(ABOUT_COMMON()),
      defaults: { nuc: 'cs137', A: 37, scatter: 0.04, bg: 0.1, noise: 0.015, cf: 1.08, seed: 5, reveal: false }
    });
    const st = pg.st, wb = pg.wb;
    wb.rail.appendChild(BL.ui.group('Reference source', [sel(pg, 'cal-nuc', 'Nuclide', nucItems(['cs137', 'co60', 'ba133', 'ir192']), 'nuc'), sl(pg, 'cal-a', 'Activity', 1, 1000, 'A', 'MBq', { opts: { log: true } })]));
    wb.rail.appendChild(BL.ui.group('Room and instrument', [sl(pg, 'cal-scat', 'Scatter at 1 m, share of the primary', 0, 0.2, 'scatter', '', { opts: { step: 0.005, decimals: 3 } }), sl(pg, 'cal-bg', 'Natural background', 0, 0.5, 'bg', 'µGy/h', { opts: { step: 0.01, decimals: 2 } }),
      sl(pg, 'cal-noise', 'Reading noise (1σ, fraction)', 0.001, 0.1, 'noise', '', { opts: { log: true, decimals: 3 } }),
      tog(pg, 'cal-reveal', 'Show the true calibration factor', 'reveal')]));
    wb.toolbar.appendChild(barWord(BL.ui.button({ id: 'hpf-cal-new', label: 'Take new readings', icon: 'crosshair', kind: 'primary', onClick: () => { st.seed++; pg.upd(); } }), 'Read'));
    const ch = pg.k.plot(); picture(pg, 'calibration', 'Reading against 1/d²', ch.el); wb.trace({ chart: ch.chart });
    const tiles = { N: tile('n', 'Calibration factor from the fit', '', { help: 'Reference air kerma rate divided by the indicated rate.' }), s: tile('scat', 'Scatter and background', '%'), nv: tile('naive', 'Factor from 1 m alone', ''), err: tile('naiveerr', 'Error of the single-distance factor', '%') };
    wb.strip.set([tiles.N, tiles.s, tiles.nv, tiles.err], { lead: 0 });
    const tbl = table('cal-table', [{ key: 'd', label: 'Distance (m)', num: true }, { key: 'prim', label: 'Primary rate (µGy/h)', num: true }, { key: 'M', label: 'Reading (µGy/h)', num: true }, { key: 'N', label: 'Factor if scatter ignored', num: true }], []);
    wb.panels.appendChild(BL.ui.panel('Readings', tbl, { id: 'hpf-p-cal', span: 'all' }));
    pg.upd = () => {
      const D = calibrationData({ nuc: st.nuc, A: st.A, scatter: st.scatter, bg: st.bg, unc: st.noise, cf: st.cf, seed: st.seed }), F = calibrationFit(D.rows, D.prim1);
      pg.data = D; pg.fit = F;
      const pts = D.rows.map(r => [1 / (r.d * r.d), r.M]), xmax = 4.4;
      ch.set(chartSpec({ label: 'Inverse square of distance, 1/d²', unit: 'm⁻²', min: 0, max: xmax }, { label: 'Reading', unit: 'µGy/h', min: 0 },
        [{ name: 'Readings', color: '--s1', pts: pts, type: 'line', markers: 'circle', width: 0.1 }, { name: 'Straight-line fit', color: '--s4', dash: [5, 4], pts: [[0, F.fit.a], [xmax, F.fit.a + F.fit.b * xmax]] }], { label: 'Reading against 1/d²', legendAlways: true }));
      tbl.setRows(D.rows.map((r, i) => ({ d: r.d, prim: D.prim1 / (r.d * r.d), M: r.M, N: F.naive[i].N })));
      const n1 = F.naive.find(x => x.d === 1).N, truth = st.cf;
      tiles.N.update({ value: F.N, sub: '± ' + sig(F.Nerr, 2) + (st.reveal ? '; true ' + truth : ''), state: st.reveal ? (Math.abs(F.N - truth) <= 2 * F.Nerr ? 'good' : 'warn') : '' });
      tiles.s.update({ value: F.a / F.fit.b * 100, unit: '%', sub: 'share of the 1 m primary' });
      tiles.nv.update({ value: n1, sub: 'primary / reading at 1 m' });
      tiles.err.update({ value: (n1 / F.N - 1) * 100, unit: '%', sub: 'relative to the fit', state: Math.abs(n1 / F.N - 1) > 0.05 ? 'warn' : 'good' });
    };
    pg.upd();
    return pg;
  }

  // ---- the two maps of readings: one colour bar, one cross for an estimated source, one dot for a reading ----------------------------
  // the right edge of a map holds the colour bar and a value of six characters
  const mapPad = () => { const px = BL.ui.px, small = BL.ui.tier() === 'compact'; return { l: px(small ? 6 : 40), r: px(small ? 78 : 84), t: px(small ? 22 : 28), b: px(small ? 10 : 40) }; };
  const logShare = (v, lo, hi) => !(hi > lo * 1.02) ? 0.5 : clamp(Math.log(Math.max(v, 1e-9) / Math.max(lo, 1e-9)) / Math.max(Math.log(Math.max(hi, 1e-9) / Math.max(lo, 1e-9)), 1e-6), 0, 1);
  // the scale of a map runs from the lowest reading above zero to the highest
  const readRange = vs => { const up = vs.filter(v => v > 0); return up.length ? [Math.min(...up), Math.max(...up)] : [1, 1]; };
  const doseShade = f => BL.ui.colormap('dose').css(0.15 + 0.8 * f);
  function dot(s, x, y, f) {
    const c = s.ctx, p = s.toScreen(x, y);
    c.fillStyle = doseShade(f); c.beginPath(); c.arc(p[0], p[1], 7, 0, 7); c.fill(); c.strokeStyle = BL.css('--screen'); c.lineWidth = 1.5; c.stroke();
  }
  // words beside a mark, on its other side where they would run past the right edge (x1)
  function sideText(s, text, x, y, gap, x1, color) {
    const over = x + gap + s.textWidth(text) > x1;
    s.text(text, over ? Math.max(x - gap, s.textWidth(text) + 4) : x + gap, y, { align: over ? 'right' : 'left', color: color });
  }
  function cross(s, wx, wy, text, x1) {
    const c = s.ctx, p = s.toScreen(wx, wy), col = BL.css('--screen-accent');
    c.strokeStyle = col; c.lineWidth = 2.5; c.beginPath(); c.moveTo(p[0] - 12, p[1]); c.lineTo(p[0] + 12, p[1]); c.moveTo(p[0], p[1] - 12); c.lineTo(p[0], p[1] + 12); c.stroke();
    sideText(s, text, p[0], p[1] - 8, 14, x1, col);
  }
  // the colours are in even steps of ln(reading), from the lowest value (bottom) to the highest (top); no bar until two readings differ
  function doseBar(s, x, y0, room, lo, hi) {
    if (!(hi > lo * 1.02)) return;
    const y = y0 + BL.ui.px(14), len = Math.min(room - BL.ui.px(14), BL.ui.px(130));
    const map = BL.ui.colormap('dose'), dim = BL.css('--screen-dim'), w = 12;
    s.colorBar({ css: doseShade, map: map.map }, { x: x, y: y, h: len, w: w, ticks: [] });
    s.text('Reading', x - 2, y - 8 - BL.ui.px(14), { halo: false, color: dim }); s.text('(µGy/h)', x - 2, y - 8, { halo: false, color: dim });
    for (const f of [0, 0.5, 1]) s.text(sig(lo * Math.pow(hi / lo, f), 2), x + w + 5, y + len * (1 - f), { baseline: f === 1 ? 'top' : f ? 'middle' : 'bottom', halo: false, color: dim, mono: true });
  }
  // what an empty picture says, in as many lines as its width needs
  function emptyText(s, text) {
    const lines = ['']; for (const w of text.split(' ')) { const i = lines.length - 1, t = lines[i] ? lines[i] + ' ' + w : w; if (lines[i] && s.textWidth(t, { size: 14 }) > s.w - 32) lines.push(w); else lines[i] = t; }
    lines.forEach((l, i) => s.text(l, s.w / 2, s.h / 2 + (i - (lines.length - 1) / 2) * BL.ui.px(20), { align: 'center', size: 14 }));
  }

  // ---- walk-around -----------------------------------------------------------------------------------------------
  function pageWalk(ctx) {
    const pg = shell(ctx, {
      title: 'Walk-around survey of a room with hidden sources',
      purpose: 'Move the survey meter round the room, take readings, and find where the sources are. Reveal them to check.',
      limits: 'A plan view with sources 0.5 m from the meter height. Dose rate adds inverse-square fields from each source with the instrument\'s energy response, plus background. Counting noise follows the rate-meter time constant. Walls do not scatter, and one source may be shielded.',
      about: [P('The best search is systematic: walk a grid, look at the trend rather than one number, and move towards a rising reading. A low-energy source such as Am-241 gives little dose, so it hardly shows on an ionisation chamber or a compensated tube, but a bare Geiger-Muller tube reads about five times too much and finds it more easily. Change the instrument and walk the same path to see.'),
        P('The hot-spot estimate fits a point-source model, reading = background + A / (r² + 0.25), to all of your readings by a grid search over the source position. With fewer than five readings, or all on a line, it cannot locate a source.')].concat(ABOUT_COMMON()),
      defaults: { seed: 11, level: 2, inst: 'gmc', T: 3, reveal: false }
    });
    const st = pg.st, wb = pg.wb;
    // mem: the room, the meter's place and the readings taken in it
    const mem = pg.mem;
    if (!mem.room || mem.level !== st.level) Object.assign(mem, { room: makeRoom(st.seed, st.level), level: st.level, pos: [2, 2], log: [], count: 0, last: null });
    else st.seed = mem.room.seed;                                           // Reset set-up keeps the room and its readings
    let est = null;
    const R = () => rng(mem.room.seed * 1000 + mem.count * 7 + 1);
    const newRoom = () => {
      Object.assign(mem, { room: makeRoom(st.seed, st.level), level: st.level, log: [], count: 0, last: null }); st.reveal = false; reveal.set(false); refresh();
      BL.ui.announce('A new room with ' + ['one hidden source', 'two hidden sources', 'three hidden sources'][st.level - 1] + '. No readings taken yet.');
    };
    const sources = () => mem.room.src.map(q => NUC[q.id].short + ' at ' + at([q.x, q.y])).join('; ') + '.';
    const reveal = tog(pg, 'walk-reveal', 'Reveal the sources', 'reveal', { after: v => BL.ui.announce(v ? 'Sources shown: ' + sources() : 'Sources hidden.') });
    wb.rail.appendChild(BL.ui.group('Survey', [sel(pg, 'walk-inst', 'Instrument', ['ion', 'tepc', 'gm', 'gmc', 'plast', 'crys'].map(k => [k, INST[k].name]), 'inst', { after: v => BL.ui.announce('The next reading is taken with: ' + INST[v].name + '.' + (mem.log.length ? ' The readings so far stay as they are.' : '')) }), sl(pg, 'walk-tc', 'Reading time constant', 0.5, 20, 'T', 's', { opts: { log: true } })]));
    wb.rail.appendChild(BL.ui.group('Room', [seg(pg, 'walk-level', 'Hidden sources', [[1, 'One'], [2, 'Two'], [3, 'Three']], 'level', { after: newRoom }), reveal]));
    const canvas = h('canvas', { id: 'hpf-walk-canvas' });
    wb.toolbar.appendChild(barWord(BL.ui.button({ id: 'hpf-walk-read', label: 'Take reading', icon: 'crosshair', kind: 'primary', onClick: () => read() }), 'Read'));
    const walkNew = BL.ui.button({ id: 'hpf-walk-new', label: 'New room', icon: 'reset', kind: 'quiet', onClick: () => { st.seed++; newRoom(); } });
    const walkClear = BL.ui.button({ id: 'hpf-walk-clear', label: 'Clear readings', icon: 'reset', kind: 'quiet', onClick: () => { mem.log = []; mem.last = null; refresh(); BL.ui.announce('Readings cleared.'); } });
    wb.toolbar.appendChild(walkNew); wb.toolbar.appendChild(walkClear);
    const at = p => p[0].toFixed(2) + ', ' + p[1].toFixed(2);
    const stg = pg.k.stage(canvas, {
      world: { x0: 0, x1: mem.room.W, y0: 0, y1: mem.room.H }, yUp: true, get pad() { return mapPad(); }, aspect: 0.8, maxH: 720, zoom: false,
      label: 'Plan of the room', keys: 'Arrow keys move the survey meter (Shift for 1 metre steps) and Enter takes a reading.',
      describe: () => 'Meter at ' + at(mem.pos) + ' metres. ' + (mem.log.length ? mem.log.length + (mem.log.length === 1 ? ' reading' : ' readings') + ' taken, the last ' + sig(mem.last.v, 3) + ' micrograys per hour.' : 'No readings taken yet.')
        + (est ? ' Estimated source at ' + at([est.x0, est.y0]) + ' metres.' : '') + (st.reveal ? ' Sources: ' + sources() : ''),
      onPointer: (kind, w) => { if (kind === 'down' || kind === 'move') { mem.pos = [clamp(w[0], 0, mem.room.W), clamp(w[1], 0, mem.room.H)]; stg.redraw(); return true; } return false; },
      onKey: ev => {
        const stp = ev.shiftKey ? 1 : 0.25, k = ev.key, pos = mem.pos.slice();
        if (k === 'ArrowLeft') pos[0] -= stp; else if (k === 'ArrowRight') pos[0] += stp; else if (k === 'ArrowUp') pos[1] += stp; else if (k === 'ArrowDown') pos[1] -= stp;
        else if (k === 'Enter' || k === ' ') { read(); ev.preventDefault(); return true; } else return false;
        mem.pos = [clamp(pos[0], 0, mem.room.W), clamp(pos[1], 0, mem.room.H)]; ev.preventDefault(); stg.redraw();
        BL.ui.announce('Meter at ' + at(mem.pos) + ' metres');   // the keyboard way to walk: the position is spoken
        return true;
      },
      draw: (c, s) => {
        const room = mem.room, a = s.toScreen(0, room.H), b = s.toScreen(room.W, 0), lamp = BL.css('--lamp');
        c.fillStyle = BL.css('--screen-2'); c.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
        c.strokeStyle = BL.css('--screen-line'); c.lineWidth = 1; c.globalAlpha = 0.8; c.beginPath();
        for (let x = 1; x < room.W; x++) { const p = s.toScreen(x, 0); c.moveTo(p[0], b[1]); c.lineTo(p[0], a[1]); }
        for (let y = 1; y < room.H; y++) { const p = s.toScreen(0, y); c.moveTo(a[0], p[1]); c.lineTo(b[0], p[1]); }
        c.stroke(); c.globalAlpha = 1; c.lineWidth = 2; c.strokeRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
        s.text('1 m grid', a[0], a[1] - 8, { halo: false, color: BL.css('--screen-dim') });
        const [lo, hi] = readRange(mem.log.map(l => l.v));
        for (const l of mem.log) dot(s, l.x, l.y, logShare(l.v, lo, hi));
        if (mem.log.length) doseBar(s, b[0] + BL.ui.px(16), a[1], b[1] - a[1], lo, hi);
        if (est) cross(s, est.x0, est.y0, 'estimate', b[0]);
        // a revealed source is a ring in the colour of sources, the estimate a cross in the accent; their words tell them apart too
        if (st.reveal) for (const q of room.src) {
          const p = s.toScreen(q.x, q.y); c.strokeStyle = lamp; c.lineWidth = 2; c.beginPath(); c.arc(p[0], p[1], 10, 0, 7); c.stroke(); c.beginPath(); c.arc(p[0], p[1], 2, 0, 7); c.stroke();
          sideText(s, NUC[q.id].short + ' ' + sig(q.A, 2) + ' MBq' + (q.shield < 1 ? ' (shielded)' : ''), p[0], p[1] + 4, 14, b[0] + BL.ui.px(80), lamp);
        }
        const p = s.toScreen(mem.pos[0], mem.pos[1]); c.strokeStyle = BL.css('--screen-ink'); c.lineWidth = 2; c.beginPath(); c.arc(p[0], p[1], 9, 0, 7); c.moveTo(p[0] - 14, p[1]); c.lineTo(p[0] + 14, p[1]); c.moveTo(p[0], p[1] - 14); c.lineTo(p[0], p[1] + 14); c.stroke();
        sideText(s, '(' + at(mem.pos) + ') m', p[0], Math.min(p[1] + BL.ui.px(20), s.h - 6), 14, b[0], BL.css('--screen-ink'));
      }
    });
    picture(pg, 'room', 'Room plan', canvas);
    const said = h('span', { id: 'hpf-walk-said' }); wb.status(said);
    // the lead is what the meter showed; the noise-free value follows only when a reading has been taken, so moving the meter gives nothing away
    const tiles = { last: tile('walk-last', 'Last reading', 'µGy/h'), n: tile('walk-n', 'Readings taken', ''), mx: tile('walk-max', 'Highest reading', 'µGy/h'), live: tile('walk-live', 'Expected at that place', 'µGy/h', { help: 'The reading without counting noise, for the instrument of the last reading.' }), er: tile('walk-err', 'Hot spot estimate off by', 'm') };
    wb.strip.set([tiles.last, tiles.mx, tiles.er, tiles.n, tiles.live], { lead: 0 });
    const tbl = table('walk-table', [{ key: 'i', label: 'No.', num: true }, { key: 'x', label: 'x (m)', num: true }, { key: 'y', label: 'y (m)', num: true }, { key: 'v', label: 'Reading (µGy/h)', num: true }], []);
    wb.panels.appendChild(BL.ui.panel('Readings log', tbl, { id: 'hpf-p-walk', span: 'all' }));
    function read() {
      const pos = mem.pos, v = Math.max(0, roomReading(mem.room, pos[0], pos[1], st.inst, st.T, R(), {}));
      mem.count++; mem.last = { x: pos[0], y: pos[1], v: v, inst: st.inst }; mem.log.push(mem.last);
      refresh();
      BL.ui.announceResults('Reading ' + sig(v, 3) + ' micrograys per hour at ' + at(pos) + ' metres. ' + mem.log.length + (mem.log.length === 1 ? ' reading' : ' readings') + ' taken.');
    }
    function refresh() {
      const room = mem.room, log = mem.log;
      est = log.length >= 5 ? locateSource(log) : null;
      tbl.setRows(log.map((l, i) => ({ i: i + 1, x: l.x, y: l.y, v: l.v })));
      said.textContent = mem.last ? 'Reading ' + log.length + ': ' + sig(mem.last.v, 3) + ' µGy/h at (' + at([mem.last.x, mem.last.y]) + ') m' : 'Drag the meter, or tap where it should go, then take a reading.';
      tiles.n.update({ value: log.length, sub: 'in this room' });
      const top = log.slice().sort((a, b) => b.v - a.v)[0];
      tiles.mx.update({ value: top ? top.v : null, sub: top ? 'at (' + top.x.toFixed(2) + ', ' + top.y.toFixed(2) + ') m' : 'take a reading' });
      const l = mem.last;
      tiles.last.update({ value: l ? l.v : null, sub: l ? 'at (' + l.x.toFixed(2) + ', ' + l.y.toFixed(2) + ') m' : 'take a reading' });
      tiles.live.update({ value: l ? roomField(room, l.x, l.y, l.inst, {}) : null, sub: l ? 'without counting noise' : 'after a reading' });
      let e = null;
      if (est && room.src.length) { e = Math.min(...room.src.map(q => Math.hypot(q.x - est.x0, q.y - est.y0))); }
      tiles.er.update({ value: st.reveal ? e : null, sub: st.reveal ? 'nearest true source' : est ? 'reveal them to compare' : 'needs five readings' });
      if (!st.reveal && est && room.src.length) { const dm = Math.min(...room.src.map(q => Math.hypot(q.x - est.x0, q.y - est.y0))); if (dm <= 1) W3.done('hpfield-hotspot', { stars: 1 + (dm <= 0.5 ? 1 : 0) + (dm <= 0.5 && log.length <= 10 ? 1 : 0), value: dm, unit: 'm' }); }
      else if (!st.reveal && log.length) W3.prog('hpfield-hotspot', Math.min(0.8, log.length / 10));
      stg.redraw();
    }
    pg.upd = () => { refresh(); };
    pg.room = () => mem.room; pg.read = read; pg.setPos = (x, y) => { mem.pos = [x, y]; refresh(); };
    pg.upd();
    return pg;
  }

  // ---- the trainee's own survey readings --------------------------------------------------------------------------
  function pageOwnSurvey(ctx) {
    const pg = shell(ctx, {
      title: 'Map your own survey readings',
      purpose: 'Load position and reading pairs from a survey (a line or a grid) and find the hot spot.',
      limits: 'The map shows each reading where you took it. The hot-spot estimate fits one point source to all readings: it is a screening aid and will be wrong with several sources, shielding, or readings taken close to a large source.',
      about: [P('Columns: position x (and y if you walked a grid) in metres or centimetres, and the reading in a dose-rate unit. A table with only two columns is treated as a survey along a line. Readings in µSv/h and µGy/h are treated as equal for this fit; nSv/h and mSv/h are scaled. Only the shape of the field matters for the location; the amplitude is in the unit you gave.'),
        P('The fit assumes the readings come from one point source 0.5 m from the reading plane, a constant background, and the same instrument throughout. A reading much higher than the fit predicts, or a pattern of residuals, points to a second source or a changing background. Everything stays in your browser.')].concat(ABOUT_COMMON()),
      defaults: {}
    });
    const wb = pg.wb;
    const mem = pg.mem;                                                             // mem.own: { pts, name } once a table is loaded
    let pts = [], est = null, name = '';
    const canvas = h('canvas', { id: 'hpf-own-canvas' });
    const stg = pg.k.stage(canvas, {
      world: { x0: 0, x1: 10, y0: 0, y1: 8 }, yUp: true, get pad() { return mapPad(); }, aspect: 0.7, maxH: 720, zoom: false,
      label: 'Map of your survey readings',
      describe: () => { if (!pts.length) return 'No readings loaded yet.'; const top = pts.slice().sort((a, b) => b.v - a.v)[0]; return pts.length + ' readings, the highest ' + sig(top.v, 3) + ' at (' + top.x.toFixed(2) + ', ' + top.y.toFixed(2) + ') metres.' + (est ? ' Estimated source at (' + est.x0.toFixed(2) + ', ' + est.y0.toFixed(2) + ') metres.' : ''); },
      draw: (c, s) => {
        if (!pts.length) { emptyText(s, 'Load your readings, or try the sample.'); return; }
        const [mn, mx] = readRange(pts.map(p => p.v)), W = world();
        const ax = s.toScreen(W.x0, W.y0), bx = s.toScreen(W.x1, W.y1);
        c.fillStyle = BL.css('--screen-2'); c.fillRect(ax[0], bx[1], bx[0] - ax[0], ax[1] - bx[1]);
        c.strokeStyle = BL.css('--screen-line'); c.lineWidth = 1; c.strokeRect(ax[0], bx[1], bx[0] - ax[0], ax[1] - bx[1]);
        const room = BL.ui.px(60), nice = (d, len) => BL.ui.nice(d / Math.max(1, Math.floor(len / room)));
        s.axis({ edge: 'bottom', from: W.x0, to: W.x1, step: nice(W.x1 - W.x0, bx[0] - ax[0]), at: W.y0, label: 'x', unit: 'm' });
        s.axis({ edge: 'left', from: W.y0, to: W.y1, step: nice(W.y1 - W.y0, ax[1] - bx[1]), at: W.x0 });
        s.text('y (m)', ax[0], bx[1] - 8, { halo: false, color: BL.css('--screen-dim') });
        for (const p of pts) dot(s, p.x, p.y, logShare(p.v, mn, mx));
        doseBar(s, bx[0] + BL.ui.px(16), bx[1], ax[1] - bx[1], mn, mx);
        if (est) cross(s, est.x0, est.y0, 'estimated source', bx[0]);
      }
    });
    picture(pg, 'map', 'Survey map', canvas);
    function world() {
      if (!pts.length) return { x0: 0, x1: 10, y0: 0, y1: 8 };
      const xs = pts.map(p => p.x), ys = pts.map(p => p.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      const px = Math.max(0.5, (x1 - x0) * 0.1), py = y1 - y0 < 1e-9 ? Math.max(1, (x1 - x0) * 0.25) : Math.max(0.5, (y1 - y0) * 0.1);
      return { x0: x0 - px, x1: x1 + px, y0: y0 - py, y1: y1 + py };
    }
    const tiles = { n: tile('own-n', 'Readings', ''), mx: tile('own-max', 'Highest reading', ''), mean: tile('own-mean', 'Mean reading', ''), src: tile('own-src', 'Estimated source position', 'm'), bg: tile('own-bg', 'Fitted background', ''), rms: tile('own-rms', 'Fit scatter (rms)', '') };
    wb.strip.set([tiles.src, tiles.mx, tiles.mean, tiles.bg, tiles.rms, tiles.n], { lead: 0 });
    const tbl = table('own-table', [{ key: 'i', label: 'No.', num: true }, { key: 'x', label: 'x (m)', num: true }, { key: 'y', label: 'y (m)', num: true }, { key: 'v', label: 'Reading', num: true }, { key: 'f', label: 'Fitted', num: true }], []);
    wb.panels.appendChild(BL.ui.panel('What the analysis assumes', BL.ui.callout('note', 'One point source 0.5 m from the reading plane, a constant background, one instrument, and readings in the same unit. The fit gives the position, an amplitude and a background; compare the scatter of the readings about it with the counting noise you expect (a few per cent for a rate meter reading several hundred counts per second).', { title: 'Assumptions' }), { id: 'hpf-p-assume' }));
    wb.panels.appendChild(BL.ui.panel('Readings and the point-source fit', tbl, { id: 'hpf-p-own', span: 'all' }));
    function analyse() {
      stg.setWorld(world());
      est = pts.length >= 4 ? locateSource(pts) : null;
      tiles.n.update({ value: pts.length, sub: name || 'none loaded yet' });
      const v = pts.map(p => p.v), top = pts.slice().sort((a, b) => b.v - a.v)[0];
      tiles.mx.update({ value: top ? top.v : null, sub: top ? 'at (' + top.x.toFixed(2) + ', ' + top.y.toFixed(2) + ') m' : 'load readings first' });
      tiles.mean.update({ value: v.length ? v.reduce((a, b) => a + b, 0) / v.length : null, sub: 'of all readings' });
      let rms = null;
      const fv = pts.map(p => (est ? est.b + est.A / ((p.x - est.x0) * (p.x - est.x0) + (p.y - est.y0) * (p.y - est.y0) + 0.25) : null));
      if (est) rms = Math.sqrt(est.ss / pts.length);
      tiles.src.update({ value: est ? '(' + est.x0.toFixed(2) + ', ' + est.y0.toFixed(2) + ')' : null, sub: est ? 'amplitude ' + sig(est.A, 3) + ' per m²' : 'needs four readings or more, rising and falling' });
      tiles.bg.update({ value: est ? est.b : null, sub: 'from the same fit' });
      tiles.rms.update({ value: rms, sub: rms !== null && top ? 'as a share of the maximum: ' + sig(100 * rms / top.v, 2) + '%' : 'readings about the fit' });
      tbl.setRows(pts.map((p, i) => ({ i: i + 1, x: p.x, y: p.y, v: p.v, f: fv[i] })));
      stg.redraw();
    }
    function take(res) {
      const xs = colVals(res, 'x'), ys = colVals(res, 'y'), vs = colVals(res, 'v');
      if (!xs || !vs) { BL.toast('Choose the position and reading columns.'); return; }
      pts = []; for (let i = 0; i < xs.length; i++) { const x = +xs[i], y = ys ? +ys[i] : 0, v = +vs[i]; if (isFinite(x) && isFinite(y) && isFinite(v)) pts.push({ x: x, y: y, v: v }); }
      name = res.name || 'your data'; mem.own = { pts: pts, name: name, mark: ownMark('hpfield-survey') }; analyse();
    }
    const sample = () => {
      const R = rng(41), room = { bg: 0.12, src: [{ id: 'cs137', x: 6.2, y: 3.4, A: 3, shield: 1 }] }, rows = [];
      for (let ix = 0; ix < 6; ix++) for (let iy = 0; iy < 4; iy++) { const x = 1 + ix * 1.6, y = 1 + iy * 1.8, v = roomField(room, x, y, null) * (1 + 0.03 * R.g()); rows.push([+x.toFixed(2), +y.toFixed(2), +v.toFixed(3)]); }
      return { kind: 'table', name: 'Sample survey (synthetic)', fromSample: true, columns: [{ name: 'x', unit: 'm' }, { name: 'y', unit: 'm' }, { name: 'reading', unit: 'µGy/h' }], rows: rows, map: { x: { values: rows.map(r => r[0]) }, y: { values: rows.map(r => r[1]) }, v: { values: rows.map(r => r[2]) } } };
    };
    wb.rail.appendChild(BL.ui.group('Your data', [dataBar(pg, 'survey', {
      title: 'Load survey readings', help: 'A table with the position (and optionally a second position) and the reading at each point.', sample: sample, onData: take, onClear: () => { pts = []; est = null; name = ''; dropOwn(['own']); analyse(); },
      columns: [{ id: 'x', label: 'Position x', match: /^x|pos/i, index: 0, units: [['m', 1], ['cm', 0.01]] }, { id: 'y', label: 'Position y (optional)', match: /^y/i, required: false, units: [['m', 1], ['cm', 0.01]] },
        { id: 'v', label: 'Reading', match: /read|dose|rate|sv|gy/i, index: 2, units: [['µGy/h', 1], ['µSv/h', 1], ['nSv/h', 0.001], ['mSv/h', 1000]] }]
    }), h('div', { id: 'hpf-p-data' }, BL.importer.privacyNote())]));
    if (mem.own && !ownStands('hpfield-survey', mem.own.mark)) delete mem.own;
    const kept = mem.own ? null : BL.importer.recall('hpfield-survey');
    if (mem.own) { pts = mem.own.pts; name = mem.own.name; } else if (kept && kept.map) take(kept);
    pg.upd = analyse; pg.take = take; pg.sample = sample;
    analyse();
    return pg;
  }

  // ============================================================================================================
  // 10. Tab 2: contamination monitoring
  // ============================================================================================================
  const GAMMA_PROBE = ['cs137', 'i131', 'tc99m', 'co60'];
  // count rate (cps) and efficiencies for a probe over contamination a (Bq/cm2), uniform or a spot
  function probeModel(st) {
    const Ap = Math.PI * st.rp * st.rp, d = st.d / 10;                       // cm
    let E, epsS, tr, pdet = st.pdet, epsI, g = 1, gam = null, slant = null;
    if (st.kind === 'alpha') { E = ALPHA[st.nucl] ? ALPHA[st.nucl].E : 5.49; slant = alphaSlant(E, d, st.tw); tr = slant(1); epsS = !(st.es > 0) ? 0.25 : st.es; }
    else if (st.kind === 'beta') { E = BETA[st.nucl] ? BETA[st.nucl].emax : 1.71; tr = betaTrans(E, d, st.tw); epsS = !(st.es > 0) ? srcEffDefault('beta', E) : st.es; }
    else {
      let s = 0; const M = mat('crystal');
      for (const l of NUC[st.nucl].lines) s += l[1] * (1 - Math.exp(-M.muRho(l[0]) * M.rho * (st.L || 1))) * Math.exp(-mu1('air', l[0]) * d);
      gam = s / 2; E = NUC[st.nucl].lines[0][0]; tr = 1; epsS = 1; pdet = 1;
    }
    let rate;                                       // net cps per Bq/cm2 of contamination
    if (st.spot) {
      const rs = st.rs; g = geomFactor(rs, st.rp, d); if (slant) tr = g > 0 ? geomFactor(rs, st.rp, d, slant) / g : 0;
      rate = st.kind === 'gamma' ? Math.PI * rs * rs * gam * g : Math.PI * rs * rs * epsS * g * tr * pdet;
    } else rate = st.kind === 'gamma' ? Ap * gam : Ap * tr * pdet * epsS;
    epsI = st.kind === 'gamma' ? gam : tr * pdet;
    return { Ap: Ap, E: E, tr: tr, epsI: epsI, epsS: epsS, g: g, rate: rate, epsTot: st.kind === 'gamma' ? gam : epsI * epsS };
  }
  function pageProbe(ctx) {
    const pg = shell(ctx, {
      title: 'Contamination probes and detection limits',
      purpose: 'See what a probe detects at what distance, how efficient it is on a surface, and the smallest contamination it can find while scanning or counting.',
      limits: 'Geometry is computed for a probe disc over a flat source. Beta transmission uses an exponential with mu = ln(100) / R(Emax) from this program\'s electron range tables; alpha transmission uses a residual-range model along each slanted path, added up over the directions in which alphas leave the surface; the source efficiency defaults are typical values. Real probes are calibrated against a source on the surface of interest.',
      about: [P('The count rate from contamination is the surface emission rate (the fraction of the activity that leaves the surface, the source efficiency ε_s, times the activity) times the instrument efficiency ε_i (the fraction of that reaching the probe and counted). For a source larger than the probe, the geometric fraction of 2π that reaches the probe area is one on average, so distance matters only through the absorption in air and the window, along each slanted path. For a small spot it matters through geometry as well.'),
        P('A 5.5 MeV alpha has a range of about 4 cm in air, less after a window, so an alpha probe must nearly touch the surface: a slanted alpha has the longer path, and only 6 in 10 still get through at 1 cm. A beta of 150 keV (C-14) is absorbed by a few milligrams per square centimetre, so a window of 5 mg/cm² or a layer of dust matters much more than for P-32.'),
        P('Static MDA uses the paired-blank Currie detection limit L_D = z² + 2 L_C. The scanning MDC follows the signal-detection form: minimum detectable count rate = d\' sqrt(b_i) / i, where the surveyor needs a count rate that the eye or the ear separates from background in the observation interval i. d\' is derived here from the chosen true-positive and false-positive rates.')].concat(ABOUT_COMMON()),
      defaults: { kind: 'beta', nucl: 'p32', rp: 2.2, tw: 2, bkg: 0.6, d: 10, pdet: 0.95, t: 60, speed: 2.5, tp: 0.95, fp: 0.6, p: 0.5, al: 0.05, be: 0.05, a: 4, spot: false, rs: 1, lim: 1, L: 1, es: 0 }
    });
    const st = pg.st, wb = pg.wb;
    const ctl = {};
    const kindNucs = () => st.kind === 'alpha' ? Object.keys(ALPHA).map(k => [k, ALPHA[k].name + ', ' + ALPHA[k].E + ' MeV']) : st.kind === 'beta' ? Object.keys(BETA).map(k => [k, BETA[k].name + ', Emax ' + BETA[k].emax + ' MeV']) : GAMMA_PROBE.map(k => [k, NUC[k].short]);
    const nucName = () => (st.kind === 'alpha' ? ALPHA[st.nucl].name : st.kind === 'beta' ? BETA[st.nucl].name : NUC[st.nucl].short);
    ctl.kind = seg(pg, 'kind', 'Radiation', [['alpha', 'Alpha'], ['beta', 'Beta'], ['gamma', 'Gamma']], 'kind', { after: v => { st.nucl = v === 'alpha' ? 'am241' : v === 'beta' ? 'p32' : 'cs137'; ctl.nucl.setItems(kindNucs()); ctl.nucl.set(st.nucl); } });
    ctl.nucl = sel(pg, 'nucl', 'Emitter', kindNucs(), 'nucl');
    wb.rail.appendChild(BL.ui.group('Contamination', [ctl.kind, ctl.nucl, sl(pg, 'act', 'Surface contamination', 0.001, 1000, 'a', 'Bq/cm²', { opts: { log: true } }),
      tog(pg, 'spot', 'A small spot, not a uniform surface', 'spot'), sl(pg, 'rs', 'Spot radius', 0.1, 6, 'rs', 'cm', { opts: { step: 0.1, decimals: 1 } })]));
    wb.rail.appendChild(BL.ui.group('Probe', [sl(pg, 'rp', 'Probe radius', 0.5, 8, 'rp', 'cm', { opts: { step: 0.05, decimals: 2 } }), sl(pg, 'tw', 'Window', 0, 30, 'tw', 'mg/cm²', { opts: { step: 0.1, decimals: 1, help: 'Mass per area of window, plus any cover or dust. Alpha probes use under 1 mg/cm²; a pancake Geiger-Muller tube about 1.5 to 2.' } }),
      sl(pg, 'dist', 'Probe to surface', 0, 40, 'd', 'mm', { opts: { step: 0.5, decimals: 1 } }), sl(pg, 'bkg', 'Background', 0.005, 20, 'bkg', 'cps', { opts: { log: true } }),
      sl(pg, 'es', 'Source efficiency (0 uses the default)', 0, 1, 'es', '', { opts: { step: 0.05, decimals: 2, help: 'Share of the activity that leaves the surface. Rough, porous or thick surfaces lower it. 0 selects the typical default.' } })]));
    wb.rail.appendChild(BL.ui.group('Counting and scanning', [sl(pg, 'ct', 'Counting time', 1, 3600, 't', 's', { opts: { log: true } }), sl(pg, 'speed', 'Scan speed', 0.5, 20, 'speed', 'cm/s', { opts: { log: true } }),
      sl(pg, 'tp', 'True-positive rate', 0.5, 0.99, 'tp', '', { opts: { step: 0.01, decimals: 2 } }), sl(pg, 'fp', 'False-positive rate', 0.01, 0.9, 'fp', '', { opts: { step: 0.01, decimals: 2 } }),
      sl(pg, 'surv', 'Surveyor efficiency', 0.1, 1, 'p', '', { opts: { step: 0.05, decimals: 2 } }), sl(pg, 'lim', 'Limit to meet', 0.01, 100, 'lim', 'Bq/cm²', { opts: { log: true, help: 'Your own limit. No regulatory value is built in.' } })], { collapsible: true, open: false }));
    const canvas = h('canvas', { id: 'hpf-probe-canvas' });
    let mdl = null;
    const stg = pg.k.stage(canvas, {
      world: { x0: -10, x1: 10, y0: -2, y1: 8 }, yUp: true, pad: 12, aspect: 0.5, maxH: 720, zoom: false,
      label: 'Side view of a probe above a contaminated surface',
      describe: () => 'Probe of radius ' + sig(st.rp, 3) + ' cm, ' + sig(st.d, 3) + ' mm above ' + (st.spot ? 'a spot' : 'a surface') + ' contaminated with ' + nucName() + '. Instrument efficiency ' + sig(mdl.epsI, 3) + ', net count rate ' + sig(mdl.rate * st.a, 3) + ' counts per second.',
      draw: (c, s) => {
        const rp = st.rp, d = Math.min(st.d / 10, 5), lamp = BL.css('--lamp'), ink = BL.css('--screen-ink'), px = BL.ui.px;
        const p0 = s.toScreen(-10, 0), p1 = s.toScreen(10, -1.2);
        c.fillStyle = BL.ui.mat('concrete'); c.fillRect(p0[0], p0[1], p1[0] - p0[0], p1[1] - p0[1]);
        const sr = st.spot ? st.rs : 10, a = s.toScreen(-sr, 0), b = s.toScreen(sr, 0);
        c.fillStyle = lamp; c.fillRect(a[0], a[1], b[0] - a[0], 4);                                       // the contamination
        const m = mdl;
        if (st.kind === 'alpha') { const R = 0.31 * Math.pow(m.E, 1.5), o = s.toScreen(0, 0), len = s.len(R); c.strokeStyle = lamp; c.setLineDash([5, 4]); c.lineWidth = 1.5; c.beginPath(); c.arc(o[0], o[1], len, Math.PI, 2 * Math.PI); c.stroke(); c.setLineDash([]); }
        for (let i = 0; i < 6; i++) { const x = st.spot ? (i - 2.5) / 5 * st.rs * 1.6 : (i - 2.5) * 3; const f = s.toScreen(x, 0.1), e = s.toScreen(x * 0.7, Math.max(0.6, d * 0.9)); s.arrow(f[0], f[1], e[0], e[1], { color: lamp, width: 1.5, head: 5 }); }
        const q0 = s.toScreen(-rp, d + 2.2), q1 = s.toScreen(rp, d + 0.3);
        c.fillStyle = BL.ui.mat('plastic'); c.fillRect(q0[0], q0[1], q1[0] - q0[0], q1[1] - q0[1]);
        const w0 = s.toScreen(-rp, d + 0.3), w1 = s.toScreen(rp, d);
        c.fillStyle = ink; c.globalAlpha = 0.7; c.fillRect(w0[0], w0[1], w1[0] - w0[0], Math.max(2, w1[1] - w0[1])); c.globalAlpha = 1;
        // the words: the window beside the probe, the distance beside its edge, the readings at the top
        const right = s.toScreen(10, 0)[0], wt = 'window ' + sig(st.tw, 2) + ' mg/cm²', dt = sig(st.d, 3) + ' mm';
        s.text(wt, Math.min(w1[0] + 10, right - s.textWidth(wt) - 4), w1[0] + 10 + s.textWidth(wt) > right ? q0[1] - 8 : w1[1] - px(4));
        const dx = w0[0] - px(14), y0 = s.toScreen(0, 0)[1];
        if (y0 - w1[1] > 3) s.arrow(dx, y0, dx, w1[1], { color: ink, width: 1, head: Math.min(6, (y0 - w1[1]) / 3), both: true });
        s.text(dt, Math.max(dx - 8, s.textWidth(dt, { mono: true }) + 4), (q0[1] + w0[1]) / 2 + px(4), { align: 'right', mono: true });
        const top = [['Instrument efficiency ' + sig(m.epsI, 3), BL.css('--screen-accent')], ['Net count rate ' + sig(m.rate * st.a, 3) + ' cps', BL.css('--screen-accent')]];
        if (st.kind === 'alpha') top.push(['Dashed: alpha range in air ' + sig(0.31 * Math.pow(m.E, 1.5), 2) + ' cm', lamp]);
        top.forEach((l, i) => s.text(l[0], 12, px(18) + i * px(17), { color: l[1] }));
        s.scaleBar({ y: s.h - 8, x: 16 });
      }
    });
    const cE = pg.k.plot('hpf-p-eff');
    wb.panes([{ id: 'side', title: 'Side view', el: canvas }, { id: 'distance', title: 'Efficiency', el: cE.el }]);
    wb.trace({ chart: cE.chart });
    const tiles = { ei: tile('probe-ei', 'Efficiency ε_i', '', { help: 'The instrument efficiency: counts per particle emitted from the surface (alpha, beta), or per photon emitted (gamma).' }), tot: tile('probe-tot', 'Total efficiency ε_i ε_s', ''), rate: tile('probe-rate', 'Net count rate from this contamination', 'cps'),
      mda: tile('probe-mda', 'Static MDA (Currie)', 'Bq/100 cm²'), scan: tile('probe-scan', 'Scanning MDC', 'Bq/100 cm²'), res: tile('probe-res', 'Can it meet your limit?', '') };
    wb.strip.set([tiles.rate, tiles.mda, tiles.ei, tiles.tot, tiles.scan, tiles.res], { lead: 0 });
    const cM = pg.k.chart();
    wb.panels.appendChild(BL.ui.panel('Detection limit against counting time', cM.el, { id: 'hpf-p-mda' }));
    pg.upd = () => {
      const base = Object.assign({}, st, { es: st.es > 0 ? st.es : null });
      mdl = probeModel(base);
      const ds = linSpace(0, 40, 81), spotS = Object.assign({}, base, { spot: true });
      cE.set(chartSpec({ label: 'Probe to surface', unit: 'mm', min: 0, max: 40 }, { label: 'Instrument efficiency', min: 0, max: 1 },
        [{ name: 'Large contaminated area', color: '--s1', pts: ds.map(x => [x, probeModel(Object.assign({}, base, { spot: false, d: x })).epsI]) },
          { name: 'Spot, radius ' + sig(st.rs, 2) + ' cm (share of the spot\'s emission)', color: '--s4', dash: [5, 4], pts: ds.map(x => { const m = probeModel(Object.assign({}, spotS, { d: x })); return [x, m.g * m.tr * st.pdet]; }) }],
        { marks: [{ x: st.d, label: 'This distance' }], label: 'Efficiency against distance', legendAlways: true }));
      const rb = st.bkg, mdaOf = t => staticMDA(rb, t, mdl.epsTot, mdl.Ap, st.al, st.be, true), ts = logSpace(1, 3600, 40);
      cM.set(chartSpec({ label: 'Counting time', unit: 's', log: true, min: 1, max: 3600 }, { label: 'MDA', unit: 'Bq/100 cm²', log: true },
        [{ name: 'Static MDA', color: '--s1', pts: ts.map(t => [t, floorLog(mdaOf(t).mda)]) }, { name: 'Decision level', color: '--s2', dash: [5, 4], pts: ts.map(t => [t, floorLog(mdaOf(t).mdaLc)]) }],
        { marks: [{ x: st.t, label: 'This time' }], label: 'Detection limit against counting time', legendAlways: true }));
      const m0 = mdaOf(st.t), dp = dPrime(st.tp, st.fp), iv = 2 * st.rp / st.speed, mdcr = scanMDCR(rb, iv, dp), scan = mdcr / (Math.sqrt(st.p) * mdl.epsTot * mdl.Ap / 100);
      tiles.ei.update({ value: mdl.epsI, sub: st.kind === 'gamma' ? 'per photon emitted' : (st.spot ? 'geometry ' + sig(mdl.g, 2) + ', ' : '') + 'transmission ' + sig(mdl.tr, 3) });
      tiles.tot.update({ value: mdl.epsTot, sub: st.kind === 'gamma' ? 'the same as instrument efficiency here' : 'source efficiency ' + sig(mdl.epsS, 2) });
      tiles.rate.update({ value: mdl.rate * st.a, sub: 'background ' + sig(rb, 2) + ' cps', state: mdl.rate * st.a > 3 * Math.sqrt(rb) ? 'good' : 'warn', stateLabel: mdl.rate * st.a > 3 * Math.sqrt(rb) ? 'Clear' : 'Marginal' });
      tiles.mda.update({ value: isFinite(m0.mda) ? m0.mda : null, sub: 'in ' + sig(st.t, 3) + ' s; ' + sig(m0.mda / 100, 3) + ' Bq/cm²' });
      tiles.scan.update({ value: isFinite(scan) ? scan : null, sub: "d' " + sig(dp, 3) + '; interval ' + sig(iv, 2) + ' s; ' + sig(scan / 100, 3) + ' Bq/cm²' });
      const lim100 = st.lim * 100, okS = m0.mda <= lim100 * 0.5, okC = scan <= lim100 * 0.5;
      tiles.res.update({ value: okS && okC ? 'Yes' : okS ? 'Counting only' : 'No', sub: 'MDA at or below half the limit is a usual rule of thumb', state: okS && okC ? 'good' : okS ? 'warn' : 'bad', stateLabel: okS && okC ? 'Pass' : okS ? 'Check' : 'Fail' });
      pg.result = { m: mdl, mda: m0, scan: scan, dp: dp };
      stg.redraw();
    };
    pg.upd();
    return pg;
  }

  // ---- wipe test ---------------------------------------------------------------------------------------------------
  function pageWipe(ctx) {
    const pg = shell(ctx, {
      title: 'Wipe tests for removable contamination',
      purpose: 'Wipe a surface, count the wipe, and decide whether removable activity is present and how much, with the detection limit and the effect of the removal fraction.',
      limits: 'The removal fraction is the largest uncertainty of a wipe test: the activity on the wipe is a fraction of what was on the surface, and that fraction depends on the surface, the wiping method and the nuclide. The default of 0.1 is a commonly assumed value; measure or justify your own.',
      about: [P('The activity on the wipe is A_wipe = f_r × a × (area wiped / 100 cm²), with a the removable activity per 100 cm² and f_r the removal fraction. The result is reported as a_removable = A_wipe / (f_r (area / 100)), so the same count gives an activity that scales as 1/f_r: halve the assumed removal fraction and the reported contamination doubles.'),
        P('The decision threshold L_C is the net count above which you decide that activity is present with a false-positive probability α; the detection limit L_D is the true net count that you detect with probability 1 − β. Both follow Currie (1968) and are the same as on the Counting page. Counting the wipe longer lowers the activity corresponding to L_D, but not the removal-fraction uncertainty.')].concat(ABOUT_COMMON()),
      defaults: { surf: 20, area: 100, fr: 0.1, eff: 0.3, t: 300, tb: 300, bkg: 0.05, al: 0.05, be: 0.05, lim: 4 }
    });
    const st = pg.st, wb = pg.wb;
    wb.rail.appendChild(BL.ui.group('Surface and wipe', [sl(pg, 'wipe-surf', 'Removable activity on the surface', 0.1, 10000, 'surf', 'Bq per 100 cm²', { opts: { log: true } }), sl(pg, 'wipe-area', 'Area wiped', 10, 1000, 'area', 'cm²', { opts: { log: true } }),
      sl(pg, 'wipe-fr', 'Removal fraction', 0.01, 1, 'fr', '', { opts: { log: true, decimals: 3 } })]));
    wb.rail.appendChild(BL.ui.group('Counter', [sl(pg, 'wipe-eff', 'Counting efficiency', 0.01, 1, 'eff', 'counts per decay', { opts: { log: true, decimals: 3 } }), sl(pg, 'wipe-t', 'Wipe counting time', 10, 7200, 't', 's', { opts: { log: true } }),
      sl(pg, 'wipe-tb', 'Background counting time', 10, 7200, 'tb', 's', { opts: { log: true } }), sl(pg, 'wipe-bkg', 'Background', 0.001, 5, 'bkg', 'cps', { opts: { log: true, decimals: 3 } }),
      sl(pg, 'wipe-lim', 'Limit to meet', 0.1, 1000, 'lim', 'Bq per 100 cm²', { opts: { log: true, help: 'Your own limit. No regulatory value is built in.' } })]));
    const ch = pg.k.plot(); picture(pg, 'counts', 'Net counts, with and without activity', ch.el); wb.trace({ chart: ch.chart });
    const tiles = { net: tile('wipe-net', 'Expected net counts', ''), lc: tile('wipe-lc', 'Decision threshold L_C', 'counts'), ld: tile('wipe-ld', 'Detection limit L_D', 'counts', { help: 'z² + twice the decision threshold when α = β and the wipe and the background are counted for the same time.' }), mda: tile('wipe-mda', 'MDA of the method', 'Bq per 100 cm²'), est: tile('wipe-est', 'Reported removable activity', 'Bq per 100 cm²') };
    wb.strip.set([tiles.est, tiles.net, tiles.lc, tiles.ld, tiles.mda], { lead: 0 });
    const cF = pg.k.chart();
    wb.panels.appendChild(BL.ui.panel('Reported activity against the assumed removal fraction', cF.el, { id: 'hpf-p-fr' }));
    pg.upd = () => {
      const w = wipe({ surf: st.surf, areaWiped: st.area, fr: st.fr, eff: st.eff, t: st.t, tb: st.tb, bkg: st.bkg, alpha: st.al, beta: st.be }), cur = w.cur;
      const s0 = cur.s0, mu = w.net, s1 = Math.sqrt(s0 * s0 + Math.max(mu, 0)), hi = Math.max(cur.Ld * 1.6, mu * 1.6, 5 * s0, 10), xs = linSpace(-4 * s0 - 2, hi, 160);
      const npdf = (x, m, s) => BL.stats.normalPdf((x - m) / s) / s;
      ch.set(chartSpec({ label: 'Net counts (sample minus scaled background)', unit: 'counts', min: xs[0], max: hi }, { label: 'Probability density', min: 0 },
        [{ name: 'No activity present', color: '--s1', pts: xs.map(x => [x, npdf(x, 0, s0)]) }, { name: 'This wipe (expected)', color: '--s4', dash: [5, 4], pts: xs.map(x => [x, npdf(x, mu, s1)]) }],
        { marks: [{ x: cur.Lc, label: 'Threshold' }, { x: cur.Ld, label: 'Detection limit' }], label: 'Distributions of net counts', legendAlways: true }));
      const frs = logSpace(0.02, 1, 40), estAt = f => w.net / (st.eff * st.t) / (f * st.area / 100);
      cF.set(chartSpec({ label: 'Assumed removal fraction', log: true, min: 0.02, max: 1 }, { label: 'Reported activity', unit: 'Bq per 100 cm²', log: true },
        [{ name: 'Reported activity', color: '--s1', pts: frs.map(f => [f, floorLog(estAt(f))]) }, { name: 'Your limit', color: '--s2', dash: [5, 4], pts: [[0.02, st.lim], [1, st.lim]] }],
        { marks: [{ x: st.fr, label: 'True removal fraction' }], label: 'Reported removable activity against assumed removal fraction', legendAlways: true }));
      const mdaW = cur.Ld / (st.eff * st.t * st.fr * st.area / 100);
      const detected = mu >= cur.Lc, estV = estAt(st.fr), uV = Math.sqrt(Math.max(mu, 0) + s0 * s0) / (st.eff * st.t * st.fr * st.area / 100);
      tiles.net.update({ value: mu, sub: sig(w.Awipe, 3) + ' Bq on the wipe' });
      tiles.lc.update({ value: cur.Lc, sub: 'α = ' + st.al });
      tiles.ld.update({ value: cur.Ld, sub: 'β = ' + st.be });
      tiles.mda.update({ value: mdaW, sub: 'Detection limit / (efficiency × time × removal fraction × area / 100)', state: mdaW <= st.lim * 0.5 ? 'good' : mdaW <= st.lim ? 'warn' : 'bad' });
      tiles.est.update({ value: detected ? estV : null, sub: detected ? '± ' + sig(uV, 2) + ' (counting only; removal fraction not included)' : 'below the decision threshold: report less than ' + sig(mdaW, 2), state: detected ? (estV > st.lim ? 'bad' : 'good') : '' , stateLabel: detected ? (estV > st.lim ? 'Over limit' : 'Under limit') : '' });
      pg.result = { w: w, mda: mdaW, est: estV, detected: detected };
    };
    pg.upd();
    return pg;
  }

  // ============================================================================================================
  // 11. Tab 3: counting and detection limits
  // ============================================================================================================
  function pageLimits(ctx) {
    const pg = shell(ctx, {
      title: 'Decision threshold and detection limit',
      purpose: 'Count a sample against a background and decide, with stated error rates, whether activity is present and how little you could have seen.',
      limits: 'Counts are Poisson. The curves use the normal approximation, which is poor below about 10 background counts (the limits are still the usual Currie expressions). The decision depends on the error rates α and β you choose; there is no single correct pair.',
      about: [P('Let N_s be the gross count in time t_s and N_b the background count in t_b, with r = t_s / t_b. The net count is N = N_s − r N_b. When no activity is present its mean is zero and its variance is σ₀² = B (1 + r), with B the expected background in t_s.'),
        P('The critical level (decision threshold) is L_C = z₁₋α σ₀: a net count above it is called a detection, and exceeds it by chance with probability α. The detection limit L_D is the true net count for which the probability of exceeding L_C is 1 − β. Since the variance at a net L is σ₀² + L, L_D = L_C + z₁₋β sqrt(σ₀² + L_D). The quadratic is solved in the formula panel below; for α = β = 0.05 and r = 1 it reduces to L_D = 2.71 + 4.65 sqrt(B). The minimum detectable activity is L_D / (ε y t_s) for efficiency ε and emission probability y.'),
        P('Source: Currie L A (1968), Anal. Chem. 40, 586. The formulas are derived above, not copied from a table.')].concat(ABOUT_COMMON()),
      defaults: { bkg: 0.5, ts: 600, tb: 600, al: 0.05, be: 0.05, eps: 0.25, y: 0.85, vol: 1, sampleRate: null }
    });
    const st = pg.st, wb = pg.wb;
    wb.rail.appendChild(BL.ui.group('Background and times', [sl(pg, 'lim-bkg', 'Background count rate', 0.001, 100, 'bkg', 'cps', { opts: { log: true, decimals: 3 } }), sl(pg, 'lim-ts', 'Sample counting time', 1, 86400, 'ts', 's', { opts: { log: true } }),
      sl(pg, 'lim-tb', 'Background counting time', 1, 86400, 'tb', 's', { opts: { log: true } })]));
    wb.rail.appendChild(BL.ui.group('Error rates', [sl(pg, 'lim-al', 'False positive α', 0.001, 0.2, 'al', '', { opts: { log: true, decimals: 3 } }), sl(pg, 'lim-be', 'False negative β', 0.001, 0.5, 'be', '', { opts: { log: true, decimals: 3 } })]));
    wb.rail.appendChild(BL.ui.group('From counts to activity', [sl(pg, 'lim-eps', 'Counting efficiency', 0.001, 1, 'eps', 'counts per photon', { opts: { log: true, decimals: 3 } }), sl(pg, 'lim-y', 'Emission probability', 0.01, 1, 'y', 'photons per decay', { opts: { decimals: 2 } }),
      sl(pg, 'lim-vol', 'Sample size', 0.01, 100, 'vol', 'kg or L', { opts: { log: true } })]));
    const ch = pg.k.plot(); picture(pg, 'counts', 'Net-count distributions', ch.el); wb.trace({ chart: ch.chart });
    const tiles = { B: tile('lim-B', 'Background counts B', '', { help: 'The background counts expected in the sample time.' }), lc: tile('lim-lc', 'Decision threshold L_C', 'counts'), ld: tile('lim-ld', 'Detection limit L_D', 'counts'), mda: tile('lim-mda', 'MDA', 'Bq'), cons: tile('lim-cons', 'MDA per sample size', 'Bq per kg or L') };
    wb.strip.set([tiles.mda, tiles.lc, tiles.ld, tiles.B, tiles.cons], { lead: 0 });
    const cL = pg.k.chart();
    wb.panels.appendChild(BL.ui.panel('Detection limit against background counts', cL.el, { id: 'hpf-p-ldb' }));
    wb.panels.appendChild(BL.ui.panel('The formulas', [BL.ui.equation('L<sub>C</sub> = z<sub>1−α</sub> σ<sub>0</sub>,&nbsp; σ<sub>0</sub> = √[B (1 + r)]', { n: 1 }), BL.ui.equation('L<sub>D</sub> = L<sub>C</sub> + z<sub>1−β</sub> √(σ<sub>0</sub>² + L<sub>D</sub>)', { n: 2 }),
      PH('In (1), B is the background expected in the sample time and r = t<sub>s</sub> / t<sub>b</sub>. Equation (2) is solved exactly: with s = √(σ₀² + L<sub>D</sub>), s² − z<sub>1−β</sub> s − (L<sub>C</sub> + σ₀²) = 0. The activity limit is MDA = L<sub>D</sub> / (ε y t<sub>s</sub>).')], { id: 'hpf-p-eq' }));
    // hpfield-mda: the starting set-up (background 0.5 cps, 600 s on the sample and on the background, both error rates 5 %) has an MDA above
    // 0.35 Bq, so the goal is not met by it. Progress is the share of the way from that MDA to 0.35 Bq (0 at the start; it was not reported
    // before), and the step "Change the counting time" ticks only when a counting time has moved from its starting value (by more than 2 %,
    // so a log slider re-entered at the value it shows is no change). It used to tick on every redraw.
    // The base is kept with the page, so coming Back to changed values does not move the start.
    let mdaBase = pg.mem.mdaBase || null;
    pg.upd = () => {
      const B = st.bkg * st.ts, r = st.ts / st.tb, c = currie(B, st.al, st.be, r), mda = c.Ld / (st.eps * st.y * st.ts);
      const s0 = c.s0, s1 = Math.sqrt(s0 * s0 + c.Ld), hi = c.Ld + 4 * s1, xs = linSpace(-4 * s0 - 1, hi, 160), npdf = (x, m, s) => BL.stats.normalPdf((x - m) / s) / s;
      ch.set(chartSpec({ label: 'Net counts', unit: 'counts', min: xs[0], max: hi }, { label: 'Probability density', min: 0 },
        [{ name: 'No activity present', color: '--s1', pts: xs.map(x => [x, npdf(x, 0, s0)]) }, { name: 'Net equal to the detection limit', color: '--s4', dash: [5, 4], pts: xs.map(x => [x, npdf(x, c.Ld, s1)]) }],
        { marks: [{ x: c.Lc, label: 'Threshold' }, { x: c.Ld, label: 'Detection limit' }], label: 'Net-count distributions with the decision threshold and detection limit', legendAlways: true }));
      const Bs = logSpace(0.1, 1e4, 40);
      cL.set(chartSpec({ label: 'Background counts B in the sample time', log: true, min: 0.1, max: 1e4 }, { label: 'Detection limit', unit: 'counts', log: true },
        [{ name: 'Background counted as long (r = 1)', color: '--s1', pts: Bs.map(b => [b, currie(b, st.al, st.be, 1).Ld]) }, { name: 'Background counted 10 times longer', color: '--s2', pts: Bs.map(b => [b, currie(b, st.al, st.be, 0.1).Ld]) },
          { name: 'Perfectly known background', color: '--s3', dash: [5, 4], pts: Bs.map(b => [b, currie(b, st.al, st.be, 0).Ld]) }],
        { marks: [{ x: Math.max(0.1, Math.min(1e4, B)), label: 'This case' }], label: 'Detection limit against background counts', legendAlways: true }));
      tiles.B.update({ value: B, sub: 'Sample / background time = ' + sig(r, 3) });
      tiles.lc.update({ value: c.Lc, sub: 'z = ' + sig(c.za, 4) + '; σ₀ = ' + sig(c.s0, 3) });
      tiles.ld.update({ value: c.Ld, sub: 'z(β) = ' + sig(c.zb, 4) });
      tiles.mda.update({ value: mda, sub: sig(mda / st.ts, 3) + ' Bq per second of counting' });
      tiles.cons.update({ value: mda / st.vol, sub: 'MDA over the sample size' });
      pg.result = { B: B, c: c, mda: mda };
      if (!mdaBase) mdaBase = pg.mem.mdaBase = { mda: mda, ts: st.ts, tb: st.tb };
      const part = mdaBase.mda > 0.35 ? (mdaBase.mda - mda) / (mdaBase.mda - 0.35) : 0;
      W3.prog('hpfield-mda', st.al <= 0.05 + 1e-9 && st.be <= 0.05 + 1e-9 && part >= 0.02 ? Math.min(1, part) : 0, 'MDA ' + sig(mda, 3) + ' Bq with ' + sig(st.ts, 3) + ' s on the sample');
      if (Math.abs(st.ts / mdaBase.ts - 1) > 0.02 || Math.abs(st.tb / mdaBase.tb - 1) > 0.02) W3.step('hpfield-mda', 1);
      if (st.al <= 0.05 + 1e-9 && st.be <= 0.05 + 1e-9 && st.ts <= 3600 && mda < 0.35) W3.step('hpfield-mda', 2);
      if (st.al <= 0.05 + 1e-9 && st.be <= 0.05 + 1e-9 && st.ts <= 3600 && mda < 0.35) W3.done('hpfield-mda', { stars: 1 + (mda < 0.3 ? 1 : 0) + (mda < 0.22 ? 1 : 0), value: mda, unit: 'Bq' });
    };
    const mdaFour = () => { const c1 = currie(st.bkg * st.ts, st.al, st.be, st.ts / st.tb), c4 = currie(4 * st.bkg * st.ts, st.al, st.be, 4 * st.ts / st.tb); return (c4.Ld / (4 * st.ts)) / (c1.Ld / st.ts); };
    const pcLim = W3.predict({ id: 'hpf-pred-mda', prompt: 'Count the sample four times as long, with the background time unchanged. By what factor does the MDA change? (1 is no change; a half is half as much.)', unit: '×', relative: true, tolerance: 0.15, format: v => sig(v, 2) },
      mdaFour, () => { W3.step('hpfield-mda', 0); });
    if (pcLim) wb.predictSlot(pcLim);
    pg.upd();
    return pg;
  }

  function pageTimes(ctx) {
    const pg = shell(ctx, {
      title: 'Counting time: sample against background',
      purpose: 'Share a fixed counting time between the sample and the background to give the smallest uncertainty in the net rate.',
      limits: 'Constant rates and pure Poisson counting. Real counters add drift, dead time and background that changes between counts: check it with a control chart.',
      about: [P('With a gross rate R_g (sample plus background) counted for t_g and a background rate R_b counted for t_b, the net rate R = R_g − R_b has variance R_g / t_g + R_b / t_b. For a fixed total T = t_g + t_b the variance is smallest when t_g / t_b = sqrt(R_g / R_b): spend more time on the larger rate. For a weak sample on a high background the ratio approaches 1; for a strong sample the background needs far less time.'),
        P('At the optimum the standard uncertainty is (sqrt(R_g) + sqrt(R_b)) / sqrt(T). Halving the relative uncertainty needs four times the time.')].concat(ABOUT_COMMON()),
      defaults: { Rg: 2.0, Rb: 0.5, T: 1800, f: 0.5, target: 0.05 }
    });
    const st = pg.st, wb = pg.wb;
    wb.rail.appendChild(BL.ui.group('Rates', [sl(pg, 'tim-rg', 'Gross rate (sample + background)', 0.01, 1000, 'Rg', 'cps', { opts: { log: true, decimals: 3 } }), sl(pg, 'tim-rb', 'Background rate', 0.001, 100, 'Rb', 'cps', { opts: { log: true, decimals: 3 } })]));
    wb.rail.appendChild(BL.ui.group('Time', [sl(pg, 'tim-T', 'Total counting time', 10, 86400, 'T', 's', { opts: { log: true } }), sl(pg, 'tim-f', 'Share of the time on the sample', 0.02, 0.98, 'f', '', { opts: { step: 0.01, decimals: 2 } }),
      sl(pg, 'tim-tg', 'Target relative uncertainty of the net rate', 0.005, 0.5, 'target', '', { opts: { log: true, decimals: 3 } })]));
    const ch = pg.k.plot(); picture(pg, 'split', 'Uncertainty of the net rate', ch.el); wb.trace({ chart: ch.chart });
    const tiles = { opt: tile('tim-opt', 'Best sample / background time', ''), u: tile('tim-u', 'Net rate at this split', 'cps'), u0: tile('tim-u0', 'Uncertainty, this split', 'cps'), ub: tile('tim-ub', 'Uncertainty, best split', 'cps'), tn: tile('tim-tn', 'Time for the target uncertainty', 's') };
    wb.strip.set([tiles.opt, tiles.u, tiles.u0, tiles.ub, tiles.tn], { lead: 0 });
    pg.upd = () => {
      const net = st.Rg - st.Rb, fs = linSpace(0.02, 0.98, 97), fopt = Math.sqrt(st.Rg) / (Math.sqrt(st.Rg) + Math.sqrt(st.Rb));
      ch.set(chartSpec({ label: 'Share of the total time spent on the sample', min: 0, max: 1 }, { label: 'Standard uncertainty of the net rate', unit: 'cps', min: 0 },
        [{ name: 'Uncertainty of the net rate', color: '--s1', pts: fs.map(f => [f, netSD(st.Rg, st.Rb, st.T, f)]) }], { marks: [{ x: st.f, label: 'This split' }, { x: fopt, label: 'Best split' }], label: 'Uncertainty against time split' }));
      const u = netSD(st.Rg, st.Rb, st.T, st.f), ub = netSD(st.Rg, st.Rb, st.T, fopt), Tn = Math.pow((Math.sqrt(st.Rg) + Math.sqrt(st.Rb)) / (st.target * net), 2);
      tiles.opt.update({ value: optimalSplit(st.Rg, st.Rb), sub: '√(gross / background rate); share on sample ' + sig(fopt, 3) });
      tiles.u.update({ value: net, sub: 'gross less background' });
      tiles.u0.update({ value: u, sub: sig(100 * u / net, 3) + '% of the net rate' });
      tiles.ub.update({ value: ub, sub: sig(100 * ub / net, 3) + '% of it, ' + sig(100 * (1 - ub / u), 2) + '% smaller' });
      tiles.tn.update({ value: Tn, sub: sig(Tn / 3600, 3) + ' h at the best split' });
      pg.result = { fopt: fopt, ub: ub, u: u, Tn: Tn };
    };
    pg.upd();
    return pg;
  }

  // ---- gamma spectrum ----------------------------------------------------------------------------------------------
  // the plot's margins, in the text's own scale
  const specBox = () => ({ l: BL.ui.px(56), r: BL.ui.px(18), t: BL.ui.px(28), b: BL.ui.px(42) });
  const specE = (o, i) => i * o.gain + o.off;                                        // keV at a channel
  function drawSpectrum(s, c, o) {
    // o: { counts, gain, off, log, peaks (identified), hover }
    const nch = o.counts.length, Emax = specE(o, nch) / 1000, yv = o.counts, B = specBox(), px = BL.ui.px, dim = BL.css('--screen-dim'), mark = BL.css('--screen-accent');
    let ymax = 1; for (let i = 0; i < nch; i++) if (yv[i] > ymax) ymax = yv[i];
    const lo = o.log ? 0.5 : 0, hi = o.log ? Math.pow(10, Math.ceil(Math.log10(ymax * 1.5))) : ymax * 1.12;
    const X = e => B.l + (e / Emax) * (s.w - B.l - B.r), Y = v => { const t = o.log ? (Math.log10(Math.max(v, lo)) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo)) : v / hi; return s.h - B.b - t * (s.h - B.t - B.b); };
    const line = (x0, y0, x1, y1) => { c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); };
    c.strokeStyle = BL.css('--screen-line'); c.lineWidth = 1;
    line(X(0), Y(lo), X(Emax), Y(lo)); line(X(0), Y(lo), X(0), Y(hi));
    const ex = BL.ui.nice(Emax / clamp(Math.floor((s.w - B.l - B.r) / px(64)), 2, 6));
    for (let e = 0; e <= Emax + 1e-9; e += ex) { c.globalAlpha = 0.5; line(X(e), Y(lo), X(e), Y(hi)); c.globalAlpha = 1; s.text(sig(e * 1000, 4), X(e), s.h - px(24), { align: 'center', halo: false, color: dim, mono: true }); }
    s.text('Energy (keV)', s.w - B.r, s.h - px(6), { align: 'right', halo: false, color: dim });
    const ticks = []; if (o.log) { for (let v = 1; v <= hi; v *= 10) ticks.push(v); } else { const ys = BL.ui.nice(hi / clamp(Math.floor((s.h - B.t - B.b) / px(28)), 2, 5)); for (let v = 0; v <= hi; v += ys) ticks.push(v); }
    ticks.log = o.log; const tickLabel = BL.chartTicks.format(ticks);
    for (const v of ticks) { c.globalAlpha = 0.5; line(X(0), Y(v), X(Emax), Y(v)); c.globalAlpha = 1; s.text(tickLabel(v), X(0) - 6, Y(v) + 4, { align: 'right', halo: false, color: dim, mono: true }); }
    s.text('Counts per channel', 12, px(16), { halo: false, color: dim });
    c.strokeStyle = BL.css('--ss1'); c.lineWidth = 1.4; c.beginPath();
    for (let i = 0; i < nch; i++) { const x0 = X(specE(o, i) / 1000), x1 = X(specE(o, i + 1) / 1000), y = Y(yv[i]); if (i === 0) c.moveTo(x0, y); else c.lineTo(x0, y); c.lineTo(x1, y); }
    c.stroke();
    // the strongest peaks carry their name where there is room for it; every peak the finder reports has its tick and its row in the table
    const placed = [], lh = px(14), T = { mono: true, color: mark, align: 'center' };
    for (const p of (o.peaks || []).slice().sort((a, b) => b.sig - a.sig)) {
      const e = p.E, v = yv[clamp(Math.round((e * 1000 - o.off) / o.gain), 0, nch - 1)], x = X(e), y = Y(v);
      if (!(x >= X(0) && x <= X(Emax))) continue;
      c.strokeStyle = mark; c.lineWidth = 1; line(x, y - 4, x, y - 14);
      if (placed.length >= 14) continue;
      const name = p.matches && p.matches.length ? (NUC[p.matches[0].id] ? NUC[p.matches[0].id].short : 'bg') + (p.note ? '?' : '') : /escape/.test(p.note) ? 'escape' : /edge/.test(p.note) ? 'edge' : /back/.test(p.note) ? 'backscatter' : '?', text = name + ' ' + (e * 1000).toFixed(0), w = s.textWidth(text, T) / 2 + 3;
      const cx = clamp(x, X(0) + w, Math.max(X(0) + w, s.w - w));
      for (let row = 0; row < 4; row++) {
        const ty = Math.max(y - px(18), B.t + lh) - row * lh; if (ty < B.t + lh - 1 && row) break;
        if (placed.some(q => Math.abs(q[0] - cx) < q[2] + w && Math.abs(q[1] - ty) < lh)) continue;
        s.text(text, cx, ty, T); placed.push([cx, ty, w]); break;
      }
    }
    if (o.hover !== null && o.hover !== undefined) {
      const i = clamp(o.hover, 0, nch - 1), e = specE(o, i) / 1000, text = (e * 1000).toFixed(1) + ' keV, channel ' + i + ', ' + yv[i] + ' counts', beside = s.textWidth(text, { mono: true }) + s.textWidth('Counts per channel') + 40 < s.w;
      c.strokeStyle = BL.css('--screen-datum'); c.lineWidth = 1; line(X(e), Y(lo), X(e), Y(hi));
      s.text(text, s.w - B.r, beside ? px(16) : px(32), { align: 'right', mono: true });
    }
  }
  // The picture of a spectrum with its channel cursor, moved by the pointer or by keys. get() gives what drawSpectrum draws, or
  // null while there is nothing to show; empty is what the picture says then.
  function spectrumStage(pg, id, title, get, empty) {
    const canvas = h('canvas', { id: id });
    let at = null, byKey = false;
    const kev = e => (e * 1000).toFixed(0) + ' keV', here = o => specE(o, at).toFixed(1) + ' keV, channel ' + at + ', ' + o.counts[at] + ' counts';
    const s = pg.k.stage(canvas, {
      world: { x0: 0, x1: 1, y0: 0, y1: 1 }, aspect: 0.55, maxH: 720, zoom: false, pad: 0, label: title,
      keys: 'Left and right arrows move a cursor along the channels (Shift for 10 at a time), up and down go from peak to peak, Home and End go to the ends and Escape takes the cursor away.',
      describe: () => { const o = get(); if (!o) return empty; return o.peaks.length + (o.peaks.length === 1 ? ' peak' : ' peaks') + ' found' + (o.peaks.length ? ', the strongest at ' + o.peaks.slice().sort((a, b) => b.sig - a.sig).slice(0, 6).map(p => kev(p.E)).join(', ') : '') + '.' + (at !== null && byKey ? ' Cursor at ' + here(o) + '.' : ''); },
      onPointer: (kind, w, ev, p) => {
        const o = get(); if (!o) return false;
        if (kind === 'down' || kind === 'move' || kind === 'hover') { const B = specBox(); byKey = false; at = clamp(Math.round(((p[0] - B.l) / (s.w - B.l - B.r) * specE(o, o.counts.length) - o.off) / o.gain), 0, o.counts.length - 1); s.redraw(); }
        else if (kind === 'leave' && !byKey) { at = null; s.redraw(); }
        return false;
      },
      onKey: ev => {
        const o = get(); if (!o) return false;
        const n = o.counts.length, k = ev.key, i = at === null ? 0 : at, chs = o.peaks.map(p => clamp(Math.round((p.E * 1000 - o.off) / o.gain), 0, n - 1)).sort((a, b) => a - b);
        let to = null;
        if (k === 'ArrowRight') to = at === null ? 0 : i + (ev.shiftKey ? 10 : 1); else if (k === 'ArrowLeft') to = at === null ? n - 1 : i - (ev.shiftKey ? 10 : 1); else if (k === 'Home') to = 0; else if (k === 'End') to = n - 1;
        else if (k === 'ArrowUp') to = chs.find(c => at === null || c > i); else if (k === 'ArrowDown') to = chs.slice().reverse().find(c => at === null || c < i);
        else if (k === 'Escape' && at !== null) { at = null; s.redraw(); BL.ui.announce('Cursor off'); ev.preventDefault(); return true; } else return false;
        ev.preventDefault();
        if (to === null || to === undefined) { BL.ui.announce('No more peaks this way'); return true; }
        at = clamp(to, 0, n - 1); byKey = true; s.redraw();
        const pk = o.peaks.find(p => Math.abs((p.E * 1000 - o.off) / o.gain - at) <= 1), m = pk && pk.matches && pk.matches[0];
        BL.ui.announce(here(o) + (pk ? ', peak' + (m || pk.note ? ', ' + readingOf(pk) : '') : ''));
        return true;
      },
      draw: (c, S) => { const o = get(); if (!o) { emptyText(S, empty); return; } drawSpectrum(S, c, Object.assign({ hover: at }, o)); }
    });
    s.forget = () => { at = null; };
    picture(pg, 'spectrum', 'Counts against energy', canvas);
    return s;
  }
  function pageSpectrum(ctx) {
    const pg = shell(ctx, {
      title: 'Gamma spectrum: peaks and nuclide identification',
      purpose: 'Choose a detector and a mix of sources, acquire a simulated spectrum, find the peaks and identify the nuclides from their energies.',
      limits: 'The spectrum is a model: photopeak, Klein-Nishina Compton continuum shaped by re-absorption (scatter after scatter), escape peaks, a backscatter peak and a natural background of typical lines, with Poisson noise. It is not a Monte Carlo of a real detector, and ignores the housing and the central hole of a germanium crystal, summing, X-ray and electron escape, dead time and the shape of the real peak tails. Validation still finds too much full-energy absorption against a published germanium peak-to-total benchmark, and too little continuum in the lowest fifth of the Compton edge at 356 keV in BGO. Pair-production and escape probabilities are approximate. The table lists no peak below 20 keV. Lines closer than about one and a half times the resolution, or than four channels, come out as one peak with one area: at 3 and 4 keV per channel the 356 keV line of Ba-133 and the 364 keV line of I-131 merge even in germanium; at 4 keV per channel the 308 and 317 keV lines of Ir-192 also merge. Where broad peaks overlap, the areas in the table are typically 10% off, more for a weak line beside a strong one.',
      about: [P('A photon that interacts in a detector can leave all its energy (the full-energy peak), part of it (the Compton continuum, with an edge at the largest electron energy, E × 2E / (2E + 511 keV): 478 keV for a 662 keV photon), or after pair production give peaks 511 and 1022 keV below the line when annihilation photons escape. A germanium detector\'s resolution is limited by charge statistics and noise (FWHM about 2 keV at 1.33 MeV); a dense scintillator\'s is 7 to 10% at 662 keV, so nearby lines merge.'),
        P('Identification works in three steps: calibrate energy against channel, find peaks with a significance test (net area over its uncertainty), and compare the energies with a library of lines. A small bump at an energy that no line of the sample explains can be a Compton edge, an escape peak or backscatter: the table says so, also beside a library line at the same energy, because the energy alone cannot tell them apart. Check the yields: Co-60 shows two lines of nearly equal height; a lone peak at 511 keV could be F-18, Na-22 or annihilation from a source with pair production. Library energies and yields are rounded teaching values.')].concat(ABOUT_COMMON()),
      defaults: { det: 'hpge', ids: ['cs137', 'co60'], A: 40, t: 300, dist: 10, gain: 2, bg: true, log: true, seed: 3 }
    });
    const st = pg.st, wb = pg.wb;
    const ctlGain = seg(pg, 'sp-gain', 'Gain', [[1, '1 keV/ch'], [2, '2 keV/ch'], [3, '3 keV/ch'], [4, '4 keV/ch']], 'gain');
    wb.rail.appendChild(BL.ui.group('Detector', [seg(pg, 'sp-det', 'Detector', [['hpge', 'Germanium'], ['bgo', 'BGO scintillator']], 'det', { after: v => { st.gain = v === 'bgo' ? 4 : 2; ctlGain.set(st.gain); } }), sl(pg, 'sp-dist', 'Source distance', 2, 50, 'dist', 'cm', { opts: { log: true } }), ctlGain]));
    wb.rail.appendChild(BL.ui.group('Sources', [BL.ui.seg({ id: 'hpf-sp-ids', label: 'Nuclides in the sample', multi: true, min: 0, items: ['cs137', 'co60', 'am241', 'ba133', 'na22', 'i131', 'ir192', 'tc99m'].map(k => [k, NUC[k].short]), value: st.ids, onChange: v => { st.ids = v; pg.upd(); } }),
      sl(pg, 'sp-a', 'Activity of each', 0.1, 1000, 'A', 'kBq', { opts: { log: true } }), sl(pg, 'sp-t', 'Live time', 10, 7200, 't', 's', { opts: { log: true } }), tog(pg, 'sp-bg', 'Include natural background', 'bg')]));
    wb.toolbar.appendChild(BL.ui.button({ id: 'hpf-sp-new', label: 'New acquisition', icon: 'play', kind: 'primary', onClick: () => { st.seed++; pg.upd(); } }));
    wb.toolbar.appendChild(BL.ui.seg({ id: 'hpf-sp-scale', ariaLabel: 'Scale of the counts', items: [['log', 'Log'], ['lin', 'Linear']], value: st.log ? 'log' : 'lin', size: 'small', onChange: v => { st.log = v === 'log'; pg.upd(); } }));
    let run = null, peaks = [];
    const stg = spectrumStage(pg, 'hpf-sp-canvas', 'Gamma spectrum', () => run && { counts: run.counts, gain: run.gain, off: run.off, log: st.log, peaks: peaks }, 'No spectrum yet.');
    const tiles = { n: tile('sp-n', 'Total counts', ''), rate: tile('sp-rate', 'Count rate', 'cps'), pk: tile('sp-pk', 'Peaks found', ''), res: tile('sp-res', 'Resolution at 662 keV', 'keV', { help: 'The full width at half maximum (FWHM) of a peak. Germanium: electronic noise (1.0 keV) and charge statistics with a Fano factor of 0.1, typical for coaxial germanium. BGO: 10% at 662 keV and proportional to the square root of the energy, typical for BGO.' }) };
    wb.strip.set([tiles.pk, tiles.n, tiles.rate, tiles.res], { lead: 0 });
    const tbl = table('sp-table', [{ key: 'E', label: 'Energy (keV)', num: true, format: dec(1) }, { key: 'net', label: 'Net area', num: true, format: dec(0) }, { key: 'unc', label: 'Uncertainty (1σ)', num: true, format: dec(0) }, { key: 'sig', label: 'Significance', num: true, format: dec(1) }, { key: 'fw', label: 'FWHM (keV)', num: true, format: dec(2) }, { key: 'id', label: 'Library match' }], []);
    wb.panels.appendChild(BL.ui.panel('Peaks found', tbl, { id: 'hpf-p-peaks', span: 'all' }));
    pg.upd = () => {
      const got = pagePeaks(st); run = got.run; peaks = got.peaks;
      tbl.setRows(peaks.map(p => ({ E: p.E * 1000, net: p.net, unc: p.unc, sig: p.sig, fw: p.fwhm * run.gain, id: readingOf(p) })));
      const tot = run.counts.reduce((a, b) => a + b, 0);
      tiles.n.update({ value: tot, sub: 'in ' + sig(st.t, 3) + ' s' }); tiles.rate.update({ value: tot / st.t, sub: 'over the whole spectrum' }); tiles.pk.update({ value: peaks.length, sub: 'above 4 sigma' });
      tiles.res.update({ value: run.det.fwhm(0.662) * 1, sub: st.det === 'bgo' ? 'FWHM, BGO scintillator' : 'FWHM, germanium' });
      pg.run = run; pg.peaks = peaks; stg.redraw();
    };
    pg.upd();
    return pg;
  }

  // ---- efficiency calibration ---------------------------------------------------------------------------------------
  function pageEff(ctx) {
    const pg = shell(ctx, {
      title: 'Efficiency calibration of a gamma detector',
      purpose: 'Measure a mixed calibration source, turn each full-energy peak into an efficiency, fit a curve through them, and use it to find the activity of an unknown.',
      limits: 'Germanium detector, point sources on the axis. The certified activity is taken as exact, so the efficiency uncertainties are counting only; a real calibration carries the certificate uncertainty (often 1 to 3%) into every efficiency. True coincidence summing and the peaks of the calibration source\'s X-rays are not modelled.',
      about: [P('The full-energy peak efficiency at energy E is ε(E) = N / (A t y), the net peak area divided by the number of photons emitted in the live time (activity A, emission probability y). Over a wide range it is fitted by a polynomial in ln ε against ln E; this page uses a weighted polynomial of the fourth degree (of the second with fewer than seven points). The curve rises to a maximum near 100 keV and falls roughly as 1/E above a few hundred keV; the fall at low energy is absorption in the detector window and dead layer.'),
        P('The dashed line is the model\'s true efficiency (geometry, interaction probability, photopeak fraction): the gap between fit and truth is a measure of how well the calibration points constrain the curve. The unknown\'s activity is found at its strongest line from the fitted efficiency. The counts beside a peak are taken where no other line of the sample lies.')].concat(ABOUT_COMMON()),
      defaults: { A: 30, t: 1800, dist: 10, seed: 17, unk: 'i131', Aun: 12 }
    });
    const st = pg.st, wb = pg.wb, det = DETS.hpge;
    wb.rail.appendChild(BL.ui.group('Calibration source', [sl(pg, 'ef-a', 'Activity of each nuclide', 1, 1000, 'A', 'kBq', { opts: { log: true } }), sl(pg, 'ef-t', 'Live time', 60, 14400, 't', 's', { opts: { log: true } }), sl(pg, 'ef-d', 'Distance', 3, 50, 'dist', 'cm', { opts: { log: true } })]));
    wb.rail.appendChild(BL.ui.group('Unknown sample', [sel(pg, 'ef-unk', 'Nuclide', nucItems(['i131', 'ir192', 'na22', 'tc99m', 'f18']), 'unk'), sl(pg, 'ef-aun', 'True activity (hidden answer)', 0.5, 200, 'Aun', 'kBq', { opts: { log: true } })]));
    wb.toolbar.appendChild(BL.ui.button({ id: 'hpf-ef-new', label: 'New measurement', icon: 'play', kind: 'primary', onClick: () => { st.seed++; pg.upd(); } }));
    const ch = pg.k.plot(); picture(pg, 'efficiency', 'Full-energy peak efficiency', ch.el); wb.trace({ chart: ch.chart });
    const tiles = { n: tile('ef-n', 'Calibration points', ''), rms: tile('ef-rms', 'Fit scatter (rms)', '%'), unk: tile('ef-unk', 'Activity of the unknown', 'kBq'), dev: tile('ef-dev', 'Off the true value', '%') };
    wb.strip.set([tiles.unk, tiles.dev, tiles.n, tiles.rms], { lead: 0 });
    const tbl = table('ef-table', [{ key: 'E', label: 'Energy (keV)', num: true }, { key: 'y', label: 'Emission probability', num: true }, { key: 'net', label: 'Net area', num: true }, { key: 'eff', label: 'Efficiency', num: true }, { key: 'u', label: 'Uncertainty (%)', num: true }, { key: 'fit', label: 'Fit', num: true }, { key: 'res', label: 'Residual (%)', num: true }], []);
    wb.panels.appendChild(BL.ui.panel('Calibration points', tbl, { id: 'hpf-p-effpts', span: 'all' }));
    pg.upd = () => {
      const { pts, coef, rms, act, dev, line } = effCalib(st);
      const Es = logSpace(0.05, 1.5, 60);
      const ser = [{ name: 'Measured points', color: '--s1', pts: pts.map(p => [p.E, p.eff]), markers: 'circle', type: 'line', width: 0.1, band: pts.map(p => [p.E, p.eff * (1 - p.u), p.eff * (1 + p.u)]), bandStyle: 'bars' }];
      if (coef) ser.push({ name: 'Fitted curve', color: '--s3', pts: Es.map(E => [E, effCurve(coef, E)]) });
      ser.push({ name: 'Model efficiency (truth)', color: '--s4', dash: [5, 4], pts: Es.map(E => [E, peakEff(det, E, st.dist)]) });
      ch.set(chartSpec({ label: 'Photon energy', unit: 'MeV', log: true, min: 0.05, max: 1.5 }, { label: 'Full-energy peak efficiency', log: true }, ser, { label: 'Efficiency against energy', legendAlways: true }));
      tbl.setRows(pts.map(p => ({ E: p.E * 1000, y: p.y, net: p.net, eff: p.eff, u: p.u * 100, fit: p.fit, res: p.res })));
      tiles.n.update({ value: pts.length, sub: 'significance above 6' });
      tiles.rms.update({ value: rms, sub: 'points about the curve', state: rms === null ? '' : rms < 3 ? 'good' : 'warn' });
      tiles.unk.update({ value: act, sub: line ? 'from the ' + (line[0] * 1000).toFixed(0) + ' keV line of ' + NUC[st.unk].short : 'no line found yet' });
      tiles.dev.update({ value: dev, sub: 'true ' + st.Aun + ' kBq', state: dev === null ? '' : Math.abs(dev) < 5 ? 'good' : 'warn' });
      pg.result = { pts: pts, coef: coef, act: act, rms: rms };
    };
    pg.upd();
    return pg;
  }

  // ---- the trainee's own counts and spectrum ------------------------------------------------------------------------
  function pageOwnCounts(ctx) {
    const pg = shell(ctx, {
      title: 'Your own counts and spectra',
      purpose: 'Load sample and background counts to get net rates, uncertainties and detection decisions, or a spectrum (channel, counts) to find and identify peaks.',
      limits: 'Counts are treated as Poisson, with no dead-time correction. The decision uses Currie\'s threshold with the error rates you set. Peak finding is a simple significance test against a straight background; it is a screening aid, not a replacement for a spectrum analysis package.',
      about: [P('Counts table: one row per measurement, with gross counts and time, and background counts and time. For each row the program gives the net rate and its uncertainty (counts added in quadrature), the decision threshold L_C for that row, and whether the net count exceeds it. A detection is a statement about the background only; the detection limit tells you how much you could have missed.'),
        P('Spectrum: channel and counts. Give the energy calibration (keV per channel and the offset) or two known peaks. Peaks are found at several widths, identified against the library within a tolerance of 3 keV plus 0.15% (with broad peaks a fifth of their width in place of the 3 keV), and escape peaks, Compton edges and backscatter are noted. Lines closer than about one and a half times the resolution, or than four channels, come out as one peak. Everything stays in your browser.')].concat(ABOUT_COMMON()),
      defaults: { al: 0.05, be: 0.05, gain: 2, off: 0, log: true, sig: 4 }
    });
    const st = pg.st, wb = pg.wb;
    const mem = pg.mem;                                                             // mem.rows, mem.counts: the tables loaded
    if (mem.rows && !ownStands('hpfield-counts', mem.rowsMark)) { mem.rows = null; mem.name = ''; }
    if (mem.counts && !ownStands('hpfield-spec', mem.specMark)) { mem.counts = null; mem.specName = ''; }
    let rows = mem.rows || [], counts = mem.counts || null, peaks = [], name = mem.name || '', specName = mem.specName || '';
    const takeCounts = res => {
      const g = colVals(res, 'g'), tg = colVals(res, 'tg'), b = colVals(res, 'b'), tb = colVals(res, 'tb'), lab = colVals(res, 'label');
      if (!g || !tg || !b || !tb) { BL.toast('Choose the four columns.'); return; }
      rows = g.map((v, i) => ({ label: lab ? String(lab[i]) : String(i + 1), g: +v, tg: +tg[i], b: +b[i], tb: +tb[i] })).filter(r => isFinite(r.g + r.tg + r.b + r.tb) && r.tg > 0 && r.tb > 0); name = res.name; mem.rows = rows; mem.name = name; mem.rowsMark = ownMark('hpfield-counts'); pg.upd();
    };
    const takeSpec = res => { const n = colVals(res, 'n'); if (!n) { BL.toast('Choose the counts column.'); return; } counts = n.map(v => Math.max(0, +v) || 0); specName = res.name; mem.counts = counts; mem.specName = specName; mem.specMark = ownMark('hpfield-spec'); stg.forget(); pg.upd(); };
    wb.rail.appendChild(BL.ui.group('Decision', [sl(pg, 'oc-al', 'False positive α', 0.001, 0.2, 'al', '', { opts: { log: true, decimals: 3 } }), sl(pg, 'oc-be', 'False negative β', 0.001, 0.5, 'be', '', { opts: { log: true, decimals: 3 } })]));
    wb.rail.appendChild(BL.ui.group('Spectrum calibration', [BL.ui.number({ id: 'hpf-oc-gain', label: 'Gain', value: st.gain, min: 0.01, max: 100, step: 0.1, unit: 'keV/channel', decimals: 3, onChange: v => { st.gain = v; pg.upd(); } }),
      BL.ui.number({ id: 'hpf-oc-off', label: 'Offset', value: st.off, min: -1000, max: 1000, step: 1, unit: 'keV', decimals: 2, onChange: v => { st.off = v; pg.upd(); } }),
      sl(pg, 'oc-sig', 'Peak significance threshold', 2, 10, 'sig', 'σ', { opts: { step: 0.5, decimals: 1 } }), tog(pg, 'oc-log', 'Logarithmic counts', 'log')]));
    wb.rail.appendChild(BL.ui.group('Your data', [dataBar(pg, 'counts', {
      label: 'Load counts', title: 'Load sample and background counts', help: 'One row per measurement: gross counts, gross time, background counts, background time.', onClear: () => { rows = []; name = ''; dropOwn(['rows', 'name']); pg.upd(); },
      sample: () => ({ kind: 'table', name: 'Sample counts (synthetic)', fromSample: true, columns: [{ name: 'sample', unit: '' }, { name: 'gross counts', unit: '' }, { name: 'gross time', unit: 's' }, { name: 'background counts', unit: '' }, { name: 'background time', unit: 's' }], rows: [['A', 112, 600, 61, 600], ['B', 74, 600, 61, 600], ['C', 66, 600, 61, 600], ['D', 410, 300, 28, 900], ['E', 31, 100, 12, 1000]], map: { g: { values: [112, 74, 66, 410, 31] }, tg: { values: [600, 600, 600, 300, 100] }, b: { values: [61, 61, 61, 28, 12] }, tb: { values: [600, 600, 600, 900, 1000] }, label: { values: ['A', 'B', 'C', 'D', 'E'] } } }),
      onData: res => takeCounts(res),
      columns: [{ id: 'label', label: 'Sample label (optional)', required: false, index: 0, match: /label|sample|id|name/i }, { id: 'g', label: 'Gross counts', match: /gross.*count|sample.*count|counts?$/i, index: 1 }, { id: 'tg', label: 'Gross time', index: 2, match: /gross.*time|sample.*time|^time/i, units: [['s', 1], ['min', 60], ['h', 3600]] },
        { id: 'b', label: 'Background counts', index: 3, match: /back.*count|bkg.*count|bg.*count/i }, { id: 'tb', label: 'Background time', index: 4, match: /back.*time|bkg.*time|bg.*time/i, units: [['s', 1], ['min', 60], ['h', 3600]] }]
    }), dataBar(pg, 'spec', {
      label: 'Load spectrum', title: 'Load a spectrum', help: 'Two columns: channel and counts.', onClear: () => { counts = null; specName = ''; dropOwn(['counts', 'specName']); stg.forget(); pg.upd(); },
      sample: () => { const m = spectrumRun({ det: 'hpge', src: [{ id: 'cs137', A: 30 }, { id: 'co60', A: 10 }], t: 600, dist: 10, gain: 2, bg: true, seed: 8 }); return { kind: 'table', name: 'Sample spectrum (synthetic, 2 keV per channel)', fromSample: true, columns: [{ name: 'channel', unit: '' }, { name: 'counts', unit: '' }], rows: m.counts.map((v, i) => [i, v]), map: { ch: { values: m.counts.map((v, i) => i) }, n: { values: m.counts } } }; },
      onData: res => takeSpec(res),
      columns: [{ id: 'ch', label: 'Channel', required: false, index: 0, match: /chan/i }, { id: 'n', label: 'Counts', index: 1, match: /count|n$/i }]
    })]));
    const stg = spectrumStage(pg, 'hpf-oc-canvas', 'Your spectrum', () => counts && { counts: counts, gain: st.gain, off: st.off, log: st.log, peaks: peaks }, 'Load a spectrum, or try the sample.');
    const tiles = { n: tile('oc-n', 'Count rows', ''), det: tile('oc-det', 'Detections', ''), pk: tile('oc-pk', 'Peaks found', '') };
    wb.strip.set([tiles.det, tiles.n, tiles.pk], { lead: 0 });
    const tbl = table('oc-table', [{ key: 'label', label: 'Sample' }, { key: 'net', label: 'Net rate (cps)', num: true }, { key: 'u', label: 'Uncertainty (cps)', num: true }, { key: 'lc', label: 'Threshold (counts)', num: true }, { key: 'ld', label: 'Detection limit (counts)', num: true }, { key: 'dec', label: 'Decision' }], []);
    const tblP = table('oc-peaks', [{ key: 'E', label: 'Energy (keV)', num: true, format: dec(1) }, { key: 'net', label: 'Net area', num: true, format: dec(0) }, { key: 'unc', label: 'Uncertainty (1σ)', num: true, format: dec(0) }, { key: 'sig', label: 'Significance', num: true, format: dec(1) }, { key: 'id', label: 'Library match' }], []);
    wb.panels.appendChild(BL.ui.panel('What the analysis assumes', [BL.ui.callout('note', 'Counts are Poisson with no dead-time correction; the background is the count you gave, scaled by the time ratio; the decision threshold is at the false-positive rate α you set, and the detection limit at the false-negative rate β. Peaks are significant at the threshold above, against a straight background from both sides.', { title: 'Assumptions' }), BL.importer.privacyNote()], { id: 'hpf-p-assume', span: 'all' }));
    wb.panels.appendChild(BL.ui.panel('Net rates and decisions', tbl, { id: 'hpf-p-oc', span: 'all' }));
    wb.panels.appendChild(BL.ui.panel('Peaks', tblP, { id: 'hpf-p-ocp', span: 'all' }));
    pg.upd = () => {
      const out = rows.map(r => {
        const n = netRate(r.g, r.tg, r.b, r.tb), Bs = r.b * r.tg / r.tb, c = currie(Bs, st.al, st.be, r.tg / r.tb), netC = r.g - r.b * r.tg / r.tb;
        return { label: r.label, net: n.net, u: n.u, lc: c.Lc, ld: c.Ld, dec: netC > c.Lc ? 'Detected' : 'Not detected', det: netC > c.Lc };
      });
      tbl.setRows(out);
      tiles.n.update({ value: out.length, sub: name }); tiles.det.update({ value: out.filter(o => o.det).length, sub: 'of ' + out.length });
      if (counts) { peaks = ownPeaks(counts, { gain: st.gain, off: st.off }, st.sig); tblP.setRows(peaks.map(p => ({ E: p.E * 1000, net: p.net, unc: p.unc, sig: p.sig, id: readingOf(p) }))); } else { peaks = []; tblP.setRows([]); }
      tiles.pk.update({ value: counts ? peaks.length : null, sub: counts ? specName : 'load a spectrum' });
      stg.redraw(); pg.out = out;
    };
    const kc = BL.importer.recall('hpfield-counts'), ks = BL.importer.recall('hpfield-spec');
    if (!mem.rows && kc && kc.map) takeCounts(kc); if (!mem.counts && ks && ks.map) takeSpec(ks);
    pg.upd();
    return pg;
  }

  // ============================================================================================================
  // 12. Tab 4: external dose
  // ============================================================================================================
  // Runs a queue of Monte Carlo jobs a little at a time on animation frames and shows it on the page: the run line and the lamp while
  // it works, the result at the end. It is a calculation, not decoration, so it goes on under reduced or paused motion; it rests
  // while the browser tab is hidden, which gives no frames. by() is the button that starts it, prog its line in the status. done()
  // may return the sentence that is said at the end; without one the frame says the leading read-outs.
  function jobRunner(pg, by, prog) {
    let q = [], cur = null, raf = 0, total = 0, doneN = 0, onDone = null;
    const busy = () => !!(cur || q.length);
    const frame = () => {
      raf = 0;
      try {
        const t0 = Date.now();
        while (Date.now() - t0 < 12) {
          if (!cur) { cur = q.shift(); if (!cur) break; }
          const fin = cur.job.step(250);
          if (fin) { cur.done(cur.job.result()); doneN++; cur = null; }
        }
        if (busy()) {
          const share = (doneN + (cur ? cur.job.progress() : 0)) / total;
          prog.share(share); pg.wb.busy(true, { value: 100 * share, max: 100 });
          raf = requestAnimationFrame(frame);
          return;
        }
        const say = onDone();
        pg.hush = Date.now() + 3000;                                        // the end is said here; the read-outs' own voice keeps quiet
        pg.wb.busy(false, say ? { say: say } : {});
      } catch (e) {                                                         // the stage and the button come free, whatever failed
        console.error(e); q = []; cur = null;
        prog.set('The run stopped before its end. Start it again.');
        pg.wb.busy(false, { done: false }); BL.ui.announce('The run stopped before its end.');
      }
    };
    pg.k.later(() => { q = []; cur = null; if (raf) cancelAnimationFrame(raf); });
    return {
      run(tasks, done) {
        if (busy()) return;
        q = tasks.slice(); total = tasks.length; doneN = 0; onDone = done;
        prog.share(0); pg.wb.busy(true, { label: 'Monte Carlo run', value: 0, max: 100, by: by() });
        raf = requestAnimationFrame(frame);
      },
      busy: busy
    };
  }
  // the one line of a run in the stage's status line
  function runNote(pg, id) {
    const el = h('span', { class: 'hpf-run-note', id: id });
    pg.wb.status(el);
    return { el: el, set: t => { if (el.textContent !== t) el.textContent = t; }, share: f => { el.textContent = 'Running: ' + Math.round(f * 100) + '%'; } };
  }

  function pageSources(ctx) {
    const pg = shell(ctx, {
      title: 'External dose from point and extended sources',
      purpose: 'See how the dose rate falls with distance from sources of different shapes, and where the inverse-square law for a point is a good approximation.',
      limits: 'Air-kerma rates from the rounded photon lines above 50 keV and the NIST energy-absorption coefficients of air. Softer X-rays are left out; their transmission depends on the source capsule, especially for Am-241. These constants do not reproduce published values for I-131 and Am-241 that include photons above 20 keV. For Cs-137, check whether a reference is per parent decay or per Ba-137m decay before comparing constants. Line and disc sources are bare (no self-absorption); the sphere is uniform water with exponential self-attenuation and no buildup, so it under-reads a little. Air attenuation and scatter are ignored.',
      about: [P('For a point source of activity A the air kerma rate at distance d is Γ A / d², with Γ = Σ y E (μ_en/ρ)_air / 4π summed over the photon lines. A uniform line source of length L, seen on its perpendicular bisector at distance d, gives Γ A / (L d) × 2 arctan(L / 2d); a uniform disc of radius R seen on its axis gives Γ A / R² × ln(1 + R² / d²). Both reduce to the point result at large d.'),
        P('A rule of thumb is that a source is a point when the distance is at least three to five times its largest dimension: the ratio of extended to point dose rate then differs from one by a few per cent. Close in, the rate rises more slowly than 1/d². A sphere of water-like material also absorbs part of its own radiation, more for low-energy photons.')].concat(ABOUT_COMMON()),
      defaults: { nuc: 'cs137', A: 1000, geom: 'disc', size: 20, d: 30 }
    });
    const st = pg.st, wb = pg.wb;
    wb.rail.appendChild(BL.ui.group('Source', [sel(pg, 'src-nuc', 'Nuclide', nucItems(GAMMA_IDS), 'nuc'), sl(pg, 'src-a', 'Activity', 0.01, 1e5, 'A', 'MBq', { opts: { log: true } }),
      seg(pg, 'src-geom', 'Shape', [['point', 'Point'], ['line', 'Line'], ['disc', 'Disc'], ['sphere', 'Sphere']], 'geom'), sl(pg, 'src-size', 'Length, or radius', 1, 200, 'size', 'cm', { opts: { log: true } })]));
    wb.rail.appendChild(BL.ui.group('Position', [sl(pg, 'src-d', 'Distance from the source', 2, 1000, 'd', 'cm', { opts: { log: true, help: 'For a line, on its perpendicular bisector; for a disc, on its axis; for a sphere, from its centre.' } })]));
    const ch = pg.k.plot(); picture(pg, 'dose', 'Dose rate against distance', ch.el); wb.trace({ chart: ch.chart });
    const tiles = { pt: tile('src-pt', 'A point source here', 'µGy/h', { help: 'The rate at this distance if all the activity sat in one point: Γ A / d².' }), ex: tile('src-ex', 'This source', 'µGy/h'), ratio: tile('src-ratio', 'Ratio to a point source', ''), far: tile('src-far', 'Point rule good beyond', '× the size', { help: 'The distance, as a multiple of the length or radius, from which the point-source formula is within 5%.' }) };
    wb.strip.set([tiles.ex, tiles.pt, tiles.ratio, tiles.far], { lead: 0 });
    const cR = pg.k.chart();
    wb.panels.appendChild(BL.ui.panel('Extended over point dose rate', cR.el, { id: 'hpf-p-ratio' }));
    const muW = id => { const lines = NUC[id].lines; let w = 0, s = 0; for (const l of lines) { const wt = l[1] * l[0] * muenAir(l[0]); w += wt; s += wt * mu1('water', l[0]); } return s / w; };
    const ratio = (geom, size, d) => {
      if (geom === 'point') return 1;
      if (geom === 'line') return lineRatio(size, d);
      if (geom === 'disc') return discRatio(size, d);
      const lines = NUC[st.nuc].lines; let w = 0, s = 0;
      for (const l of lines) { const wt = l[1] * l[0] * muenAir(l[0]); w += wt; s += wt * sphereRatio(size, Math.max(d, size * 1.02), mu1('water', l[0])); }
      return s / w;
    };
    pg.upd = () => {
      const G = gammaK(st.nuc), ds = logSpace(Math.max(2, st.size * (st.geom === 'sphere' ? 1.05 : 0.5)), 1000, 36);
      const pt = d => G * st.A / Math.pow(d / 100, 2), ex = d => pt(d) * ratio(st.geom, st.size, d);
      ch.set(chartSpec({ label: 'Distance from the source', unit: 'cm', log: true, min: ds[0], max: 1000 }, { label: 'Air kerma rate', unit: 'µGy/h', log: true },
        [{ name: 'Point source (1/d²)', color: '--s4', dash: [5, 4], pts: ds.map(d => [d, floorLog(pt(d))]) }, { name: 'This source', color: '--s1', pts: ds.map(d => [d, floorLog(ex(d))]) }],
        { marks: [{ x: st.d, label: 'Here' }, { x: Math.max(5 * st.size, 2), label: '5 × size' }], label: 'Dose rate against distance', legendAlways: true }));
      const rs = ds.map(d => [d / st.size, ratio(st.geom, st.size, d)]);
      cR.set(chartSpec({ label: 'Distance divided by the dimension', log: true, min: ds[0] / st.size, max: 1000 / st.size }, { label: 'Extended / point', min: 0, max: 1.1 },
        [{ name: 'Ratio', color: '--s1', pts: rs }, { name: '0.95', color: '--s3', dash: [5, 4], pts: [[ds[0] / st.size, 0.95], [1000 / st.size, 0.95]] }], { marks: [{ x: Math.max(0.1, st.d / st.size), label: 'Here' }], label: 'Ratio of extended to point dose rate' }));
      const r = ratio(st.geom, st.size, st.d);
      let far = null; if (st.geom === 'line' || st.geom === 'disc') { const q = rs.find(z => z[1] >= 0.95); far = q ? q[0] : null; }
      tiles.pt.update({ value: pt(st.d), sub: 'Γ = ' + sig(G, 3) + ' µGy m²/(MBq h)' });
      tiles.ex.update({ value: ex(st.d), sub: st.geom === 'sphere' ? 'with self-attenuation in water' : st.geom });
      tiles.ratio.update({ value: r, sub: 'this shape over a point', state: st.geom === 'point' ? '' : Math.abs(r - 1) < 0.05 ? 'good' : 'warn', stateLabel: Math.abs(r - 1) < 0.05 ? 'Point is fine' : 'Not a point' });
      tiles.far.update({ value: st.geom === 'sphere' ? null : far, sub: st.geom === 'sphere' ? 'never: a sphere absorbs' : st.geom === 'point' ? 'a point at any distance' : 'to within 5%' });
      pg.result = { r: r, G: G, pt: pt(st.d), ex: ex(st.d), muw: muW(st.nuc) };
    };
    pg.upd();
    return pg;
  }

  function pageShield(ctx) {
    const pg = shell(ctx, {
      title: 'Shielding a source: attenuation and buildup',
      purpose: 'Compare the narrow-beam attenuation exp(−μx), which assumes scattered photons are removed, with the dose a broad beam really gives behind a slab, computed by this program\'s Monte Carlo.',
      limits: 'A broad parallel beam on an infinite slab (mirror edges), with the dose scored as energy in a 2 cm layer of water behind it. Buildup = Monte Carlo / narrow-beam. Photons only (coherent scattering has approximate angles and fluorescence is not modelled), with the engine\'s NIST tables; statistics shown as ±1σ. A point source behind a finite shield has slightly different buildup.',
      about: [P('The narrow-beam transmission of a line of energy E through a slab of thickness x is exp(−μ(E) x), with μ from the NIST tables: only photons that have not interacted reach the detector. A real, broad beam also delivers photons that scattered in the slab. The dose buildup factor B is the real dose divided by the narrow-beam dose. Using exp(−μx) alone under-designs a shield, by a factor that grows with thickness in low-Z materials.'),
        P('The curve points are the Monte Carlo at thicknesses chosen to give narrow-beam transmissions of 0.5, 0.2, 0.1, 0.03 and 0.01, plus the thickness you set. The open-beam run (no slab) gives the reference; every result is a ratio to it. More histories lower the error bars; the deepest points are the noisiest. The half-value and tenth-value layers shown are narrow-beam values.')].concat(ABOUT_COMMON()),
      defaults: { nuc: 'cs137', mat: 'lead', t: 2, n: 15000 }
    });
    const st = pg.st, wb = pg.wb;
    wb.rail.appendChild(BL.ui.group('Source and shield', [sel(pg, 'sh-nuc', 'Nuclide', nucItems(['cs137', 'co60', 'i131', 'ir192', 'f18', 'ba133']), 'nuc'), sel(pg, 'sh-mat', 'Shield', Object.keys(MATKEYS).map(k => [k, MATKEYS[k]]), 'mat'),
      sl(pg, 'sh-t', 'Thickness', 0.1, 60, 't', 'cm', { opts: { log: true } })]));
    wb.rail.appendChild(BL.ui.group('Monte Carlo', [sl(pg, 'sh-n', 'Histories per point', 5000, 100000, 'n', '', { opts: { log: true, step: 1000, decimals: 0 } })]));
    const runBtn = BL.ui.button({ id: 'hpf-sh-run', label: 'Run Monte Carlo', icon: 'play', kind: 'primary', onClick: () => run() });
    wb.toolbar.appendChild(runBtn);
    const prog = runNote(pg, 'hpf-sh-prog');
    const ch = pg.k.plot(); picture(pg, 'slab', 'Dose behind the slab', ch.el); wb.trace({ chart: ch.chart });
    const tiles = { tn: tile('sh-tn', 'Narrow-beam transmission', '', { help: 'The share exp(−μx) of the dose that a narrow beam leaves behind the slab.' }), mc: tile('sh-mc', 'Broad-beam dose (Monte Carlo)', ''), b: tile('sh-b', 'Dose buildup factor', '', { help: 'The real, broad-beam dose is this many times the narrow-beam estimate.' }), hvl: tile('sh-hvl', 'Half-value layer', 'cm'), tvl: tile('sh-tvl', 'Tenth-value layer', 'cm') };
    wb.strip.set([tiles.mc, tiles.b, tiles.tn, tiles.tvl, tiles.hvl], { lead: 0 });
    const tbl = table('sh-table', [{ key: 't', label: 'Thickness (cm)', num: true }, { key: 'T', label: 'Narrow beam', num: true }, { key: 'R', label: 'Monte Carlo', num: true }, { key: 'e', label: '± (1σ)', num: true }, { key: 'B', label: 'Buildup B', num: true }, { key: 'Be', label: '± (1σ)', num: true }], []);
    wb.panels.appendChild(BL.ui.panel('Results', tbl, { id: 'hpf-p-shres', span: 'all' }));
    const jr = jobRunner(pg, () => runBtn, prog), mem = pg.mem;                  // mem: { pts, key } of the last finished run
    const keyOf = () => [st.nuc, st.mat, st.n].join('|');
    function thicknessFor(T) { let lo = 0, hi = 1; while (narrowT(st.nuc, st.mat, hi) > T && hi < 1000) hi *= 2; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (narrowT(st.nuc, st.mat, m) > T) lo = m; else hi = m; } return (lo + hi) / 2; }
    function run() {
      if (jr.busy()) return;
      const lines = NUC[st.nuc].lines, n = st.n, seed = 12345;
      const ts = [0.5, 0.2, 0.1, 0.03, 0.01].map(thicknessFor).concat([st.t]).map(t => +t.toPrecision(3)).sort((a, b) => a - b);
      const res = [], tasks = [];
      let open = null;
      tasks.push({ job: slabStart({ mat: st.mat, t: 1, open: true, lines: lines, n: n, seed: seed, h: 0.1 }), done: r => { open = r; } });
      ts.forEach((t, i) => tasks.push({ job: slabStart({ mat: st.mat, t: t, lines: lines, n: n, seed: seed + 1 + i }), done: r => { res.push(slabNumbers(st.nuc, st.mat, t, lines, r, open, n)); } }));
      const key = keyOf();
      jr.run(tasks, () => {
        mem.pts = res.sort((a, b) => a.t - b.t); mem.key = key; mem.n = n; pg.upd();
        return mem.key !== keyOf() || !pg.here ? 'The Monte Carlo is done, but the set-up has changed since it began: run again.' : '';
      });
    }
    pg.upd = () => {
      const fresh = !!mem.pts && mem.key === keyOf(), valid = fresh ? mem.pts : [], tmax = Math.max(st.t * 1.2, thicknessFor(0.01) * 1.1), tt = linSpace(0, tmax, 60);
      const series = [{ name: 'Narrow beam, exp(−μx)', color: '--s4', dash: [5, 4], pts: tt.map(t => [t, floorLog(narrowT(st.nuc, st.mat, t))]) }];
      if (valid.length) series.push({ name: 'Monte Carlo, broad beam', color: '--s1', pts: valid.map(p => [p.t, floorLog(p.R)]), markers: 'circle', band: valid.map(p => [p.t, floorLog(Math.max(p.R - p.Rerr, 1e-6)), p.R + p.Rerr]), bandStyle: 'bars' });
      ch.set(chartSpec({ label: 'Thickness', unit: 'cm', min: 0, max: tmax }, { label: 'Dose behind the slab, relative to no slab', log: true, min: 0.003, max: 1.2 }, series,
        { marks: [{ x: st.t, label: 'Your thickness' }], label: 'Dose behind the slab against thickness', legendAlways: true }));
      const Tn = narrowT(st.nuc, st.mat, st.t), here = valid.find(p => Math.abs(p.t - st.t) < 1e-6 * st.t + 1e-9);
      tiles.tn.update({ value: Tn, sub: 'at ' + sig(st.t, 3) + ' cm' });
      tiles.mc.update({ value: here ? here.R : null, sub: here ? '± ' + sig(here.Rerr, 2) : 'run the Monte Carlo' });
      tiles.b.update({ value: here ? here.B : null, sub: here ? '± ' + sig(here.Berr, 2) + ' (1σ)' : 'real over narrow-beam', state: here ? (here.B > 2 ? 'warn' : 'good') : '', stateLabel: here ? (here.B > 2 ? 'Large' : 'Modest') : '' });
      // the two layers wait for the prediction (or for a finished run): the card asks for one of them
      const told = !pcSh || !!mem.told || !!mem.pts, lay = f => (told ? { value: layer(st.nuc, st.mat, f), sub: 'narrow beam' } : { value: null, sub: 'predict it first' });
      tiles.hvl.update(lay(0.5)); tiles.tvl.update(lay(0.1));
      tbl.setRows(valid.map(p => ({ t: p.t, T: p.T, R: p.R, e: p.Rerr, B: p.B, Be: p.Berr })));
      pg.points = valid; pg.here = here || null;
      if (!jr.busy()) prog.set(fresh ? 'Done: ' + valid.length + ' thicknesses, ' + mem.n + ' histories each.' : mem.pts ? 'The source, shield or histories have changed: run again.' : 'Press "Run Monte Carlo" for the broad-beam dose.');
      if (here && here.R <= 0.1) { const tvl = layer(st.nuc, st.mat, 0.1); W3.done('hpfield-shield', { stars: 1 + (st.t <= 1.5 * tvl ? 1 : 0) + (st.t <= 1.2 * tvl ? 1 : 0), value: st.t, unit: 'cm' }); }
    };
    const pcSh = W3.predict({ id: 'hpf-pred-tvl', prompt: 'What is the narrow-beam tenth-value layer of this shield for this nuclide?', unit: 'cm', relative: true, tolerance: 0.25, format: v => sig(v, 3) },
      () => layer(st.nuc, st.mat, 0.1), () => { W3.step('hpfield-shield', 0); mem.told = true; pg.upd(); });
    if (pcSh) wb.predictSlot(pcSh);
    pg.upd(); pg.runNow = run;
    return pg;
  }

  function pageBeta(ctx) {
    const pg = shell(ctx, {
      title: 'Beta shielding and bremsstrahlung',
      purpose: 'Stop the betas, and see how much of their energy comes out as bremsstrahlung from different shield materials.',
      limits: 'Monte Carlo of electrons with an allowed beta spectrum (no Coulomb correction) on a slab, with the engine\'s physics (electron cut-off 30 keV, approximate coherent-scattering angles). The forward bremsstrahlung energy is a fraction of the beta energy; its dose at a distance also depends on the photon energies and is not computed here.',
      about: [P('An electron of 2 MeV has a range of about 1 g/cm² in low-Z material, so a few millimetres of plastic or aluminium stops all the betas of P-32 or Y-90. A beta loses a share of its energy to bremsstrahlung that grows with the atomic number of the stopping material and with the electron energy: the yield is roughly proportional to Z E. A lead shield for a beta emitter therefore makes more penetrating radiation than it removes. Good practice is a low-Z layer to stop the betas, then a high-Z layer outside it for the bremsstrahlung.'),
        P('Compare the four materials at the same thickness: transmitted electron energy (the shield is too thin if this is not near zero), forward bremsstrahlung energy, and the bremsstrahlung per unit of Z. The CSDA range of the maximum energy is a conservative stopping thickness.')].concat(ABOUT_COMMON()),
      defaults: { em: 'p32', t: 0.6, n: 6000 }
    });
    const st = pg.st, wb = pg.wb, MATS_B = ['pmma', 'aluminium', 'iron', 'lead'];
    wb.rail.appendChild(BL.ui.group('Emitter and shield', [sel(pg, 'be-em', 'Beta emitter', Object.keys(BETA).map(k => [k, BETA[k].name + ', Emax ' + BETA[k].emax + ' MeV']), 'em'), sl(pg, 'be-t', 'Shield thickness', 0.02, 2, 't', 'cm', { opts: { log: true } }),
      sl(pg, 'be-n', 'Histories per material', 2000, 50000, 'n', '', { opts: { log: true, step: 500, decimals: 0 } })]));
    const runBtn = BL.ui.button({ id: 'hpf-be-run', label: 'Run Monte Carlo', icon: 'play', kind: 'primary', onClick: () => run() });
    wb.toolbar.appendChild(runBtn);
    const prog = runNote(pg, 'hpf-be-prog');
    const ch = pg.k.plot(); picture(pg, 'brems', 'Bremsstrahlung from the shield', ch.el);
    const tiles = { R: tile('be-r', 'CSDA range at Emax', 'cm in PMMA'), m: tile('be-m', 'Mean beta energy', 'MeV'), pb: tile('be-pb', 'Forward bremsstrahlung, lead', '% of beta energy'), al: tile('be-al', 'Forward bremsstrahlung, PMMA', '%') };
    wb.strip.set([tiles.pb, tiles.al, tiles.R, tiles.m], { lead: 0 });
    const tbl = table('be-table', [{ key: 'm', label: 'Shield' }, { key: 'Z', label: 'Z (mean)', num: true }, { key: 'eT', label: 'Electrons transmitted (% of beta energy)', num: true }, { key: 'brF', label: 'Bremsstrahlung forward (%)', num: true }, { key: 'brA', label: 'Bremsstrahlung, all directions (%)', num: true }, { key: 'zr', label: 'Forward per Z (% per unit Z)', num: true }], []);
    wb.panels.appendChild(BL.ui.panel('Shield comparison', tbl, { id: 'hpf-p-beres', span: 'all' }));
    const jr = jobRunner(pg, () => runBtn, prog), mem = pg.mem;                  // mem: { res, key } of the last finished run
    const keyOf = () => [st.em, st.t, st.n].join('|');
    const zMean = k => { const m = mat(k); let z = 0, ws = 0; for (const e of m.elements) { z += e.w * e.Z; ws += e.w; } return z / ws; };
    function run() {
      if (jr.busy()) return;
      const out = [], key = keyOf();
      jr.run(MATS_B.map((k, i) => ({ job: betaStart({ mat: k, t: st.t, emax: BETA[st.em].emax, n: st.n, seed: 777 + i }), done: r => { out.push(r); } })),
        () => { mem.res = out.sort((a, b) => MATS_B.indexOf(a.mat) - MATS_B.indexOf(b.mat)); mem.key = key; pg.upd(); return key === keyOf() ? '' : 'The Monte Carlo is done, but the set-up has changed since it began: run again.'; });
    }
    pg.upd = () => {
      const em = BETA[st.em].emax, fresh = !!mem.res && mem.key === keyOf(), ok = fresh ? mem.res : [];
      tiles.R.update({ value: csdaGcm2('pmma', em) / mat('pmma').rho, sub: sig(csdaGcm2('pmma', em), 3) + ' g/cm²' });
      tiles.m.update({ value: betaMean(em), sub: 'Emax ' + em + ' MeV' });
      const L = ok.find(r => r.mat === 'lead'), A = ok.find(r => r.mat === 'pmma');
      tiles.pb.update({ value: L ? L.brFwd * 100 : null, sub: L ? '± ' + sig(L.brFwdErr * 100, 2) : 'run the Monte Carlo' }); tiles.al.update({ value: A ? A.brFwd * 100 : null, sub: A ? '± ' + sig(A.brFwdErr * 100, 2) : 'run the Monte Carlo' });
      ch.set(chartSpec({ label: 'Shield: 1 PMMA, 2 aluminium, 3 iron, 4 lead', min: 0.5, max: 4.5 }, { label: 'Forward bremsstrahlung', unit: '% of beta energy', min: 0 },
        [{ name: 'Bremsstrahlung energy forward', color: '--s1', type: 'bars', pts: ok.map(r => [MATS_B.indexOf(r.mat) + 1, r.brFwd * 100]) }, { name: 'Electron energy transmitted', color: '--s4', type: 'bars', pts: ok.map(r => [MATS_B.indexOf(r.mat) + 1 + 0.25, r.eT * 100]) }],
        { label: 'Forward bremsstrahlung and transmitted electron energy by shield', legendAlways: true, empty: 'Run the Monte Carlo to compare the shields.' }));
      tbl.setRows(ok.map(r => ({ m: MATKEYS[r.mat] || r.mat === 'pmma' && 'PMMA' || r.mat, Z: zMean(r.mat), eT: r.eT * 100, brF: r.brFwd * 100, brA: r.brAll * 100, zr: r.brFwd * 100 / zMean(r.mat) })));
      pg.results = ok;
      if (!jr.busy()) prog.set(fresh ? 'Done: ' + ok.length + ' shields compared.' : mem.res ? 'The emitter, thickness or histories have changed: run again.' : 'Press "Run Monte Carlo" to compare the shields.');
    };
    pg.upd(); pg.runNow = run;
    return pg;
  }

  function pageTask(ctx) {
    const pg = shell(ctx, {
      title: 'Time, distance and shielding for a task',
      purpose: 'Work out the dose to do a job near a source and see which of time, distance or shielding gives most for least.',
      limits: 'Air kerma from a point source, narrow-beam shielding, and a Monte Carlo buildup only if you run it. Scatter from the room is ignored. Air kerma is not effective dose; set the conversion factor to the one your quantity needs. The constraint is yours: no limit is built in.',
      about: [P('Dose = rate × time. For a point source the rate falls as 1/d², so doubling the distance cuts it to a quarter: often the cheapest control. Halving the time halves the dose. A shield cuts the rate by exp(−μx) times a buildup factor B ≥ 1. Reporting the narrow-beam figure alone understates the rate behind a shield; run the Monte Carlo at your thickness to see B.'),
        P('ALARA means looking for the combination that meets the constraint with the least cost and the least added hazard: shielding a task with a thick lead shield may cost more dose in handling than it saves. The requirements below solve each control separately, holding the others at your settings.')].concat(ABOUT_COMMON()),
      defaults: { nuc: 'ir192', A: 3.7e5, d: 1.0, min: 20, mat: 'lead', t: 0, cons: 100, cf: 1, B: 1, bFor: '' }
    });
    const st = pg.st, wb = pg.wb;
    wb.rail.appendChild(BL.ui.group('Source', [sel(pg, 'tk-nuc', 'Nuclide', nucItems(GAMMA_IDS), 'nuc'), sl(pg, 'tk-a', 'Activity', 1, 1e7, 'A', 'MBq', { opts: { log: true } })]));
    wb.rail.appendChild(BL.ui.group('The task', [sl(pg, 'tk-d', 'Working distance', 0.05, 20, 'd', 'm', { opts: { log: true } }), sl(pg, 'tk-min', 'Time at the position', 1, 600, 'min', 'min', { opts: { log: true } }),
      sl(pg, 'tk-cons', 'Dose constraint for the task', 1, 10000, 'cons', 'µGy', { opts: { log: true, help: 'Your own constraint, in air kerma. No limit is built in.' } })]));
    const bBtn = BL.ui.button({ id: 'hpf-tk-b', label: 'Find the buildup by Monte Carlo', icon: 'play', onClick: () => findB() });
    wb.rail.appendChild(BL.ui.group('Shield', [sel(pg, 'tk-mat', 'Material', Object.keys(MATKEYS).map(k => [k, MATKEYS[k]]), 'mat', { after: () => { st.B = 1; st.bFor = ''; } }), sl(pg, 'tk-t', 'Thickness', 0, 60, 't', 'cm', { opts: { step: 0.1, decimals: 1 }, after: () => { st.B = 1; st.bFor = ''; } }),
      bBtn]));
    wb.rail.appendChild(BL.ui.group('Dose measure', [sl(pg, 'tk-cf', 'Dose per unit air kerma', 0.5, 2, 'cf', 'Sv/Gy', { opts: { step: 0.05, decimals: 2 } })], { collapsible: true, open: false }));
    const ch = pg.k.plot(); picture(pg, 'strategy', 'Dose by strategy', ch.el);
    const tiles = { r0: tile('tk-r0', 'Rate without a shield', 'µGy/h'), r1: tile('tk-r1', 'Rate with the shield', 'µGy/h', { help: 'With your shield. T is its narrow-beam transmission and B its buildup factor.' }), dose: tile('tk-dose', 'Dose for the task', 'µGy'), v: tile('tk-v', 'Against your constraint', '') };
    wb.strip.set([tiles.dose, tiles.v, tiles.r0, tiles.r1], { lead: 0 });
    const tbl = table('tk-table', [{ key: 'name', label: 'Strategy' }, { key: 'rate', label: 'Rate (µGy/h)', num: true }, { key: 'dose', label: 'Dose (µGy)', num: true }, { key: 'rel', label: 'Share of baseline', num: true }], []);
    const req = h('div', { class: 'stack', id: 'hpf-tk-req' });
    wb.panels.appendChild(BL.ui.panel('Strategies', tbl, { id: 'hpf-p-tk' })); wb.panels.appendChild(BL.ui.panel('What would be needed to meet the constraint', req, { id: 'hpf-p-tkreq' }));
    const prog = runNote(pg, 'hpf-tk-prog'), jr = jobRunner(pg, () => bBtn, prog), mem = pg.mem;       // mem.said: the last buildup in words
    const caseNow = () => [st.nuc, st.mat, st.t].join('|'), CHANGED = 'The source or the shield has changed: find the buildup again.';
    function findB() {
      if (jr.busy()) return;
      if (!(st.t > 0)) { BL.toast('Set a shield thickness first.'); return; }
      const nuc = st.nuc, mt = st.mat, t = st.t, lines = NUC[nuc].lines, seed = 12345; let open = null, rr = null;      // the case as it was when the run began
      const n = clamp(Math.round(3000 / Math.max(narrowT(nuc, mt, t), 1e-4)), 15000, 120000);
      jr.run([{ job: slabStart({ mat: mt, t: 1, open: true, lines: lines, n: n, seed: seed, h: 0.1 }), done: r => { open = r; } }, { job: slabStart({ mat: mt, t: t, lines: lines, n: n, seed: seed + 1 }), done: r => { rr = r; } }],
        () => {
          const o = slabNumbers(nuc, mt, t, lines, rr, open, n);
          st.B = Math.max(1, isFinite(o.B) ? o.B : 1); st.bFor = [nuc, mt, t].join('|');
          mem.said = 'Buildup ' + sig(o.B, 3) + ' ± ' + sig(o.Berr, 2) + ' (' + n + ' histories)' + (o.Berr > 0.25 * o.B ? '. Poor statistics at this thickness: treat the buildup as rough.' : '.');
          pg.upd();
          return st.bFor === caseNow() ? mem.said + ' Dose for the task ' + sig(pg.result.rows[3].dose, 3) + ' µGy, ' + (pg.result.rows[3].dose <= st.cons ? 'within' : 'over') + ' your constraint.' : CHANGED; });
    }
    pg.upd = () => {
      const hrs = st.min / 60, B = st.bFor === caseNow() ? st.B : 1, cf = st.cf;
      const base = taskDose({ nuc: st.nuc, A: st.A, d: st.d, hours: hrs }), sh = taskDose({ nuc: st.nuc, A: st.A, d: st.d, hours: hrs, key: st.mat, t: st.t, B: B });
      const rows = [
        { name: 'Baseline: no shield', rate: base.rate, dose: base.rate * hrs },
        { name: 'Half the time', rate: base.rate, dose: base.rate * hrs / 2 },
        { name: 'Twice the distance', rate: base.rate / 4, dose: base.rate / 4 * hrs },
        { name: 'Your shield' + (st.t > 0 ? (B > 1 ? ' (with Monte Carlo buildup)' : ' (narrow beam, no buildup)') : ' (none set)'), rate: sh.rate, dose: sh.dose },
        { name: 'Shield, twice the distance and half the time', rate: sh.rate / 4, dose: sh.rate / 4 * hrs / 2 }];
      for (const r of rows) { r.dose *= cf; r.rel = r.dose / (base.rate * hrs * cf); }
      tbl.setRows(rows.map(r => ({ name: r.name, rate: r.rate, dose: r.dose, rel: r.rel })));
      ch.set(chartSpec({ label: 'Strategy: 1 baseline, 2 half time, 3 twice the distance, 4 your shield, 5 all three', whole: true, min: 0.5, max: 5.5 }, { label: 'Dose for the task', unit: 'µGy', min: 0 },
        [{ name: 'Dose', color: '--s1', type: 'bars', pts: rows.map((r, i) => [i + 1, r.dose]) }, { name: 'Your constraint', color: '--s4', dash: [5, 4], pts: [[0.5, st.cons], [5.5, st.cons]] }], { label: 'Dose for the task by strategy', legendAlways: true }));
      const dose = rows[0].dose, d4 = rows[3].dose;
      tiles.r0.update({ value: base.rate, sub: 'Γ = ' + sig(gammaK(st.nuc), 3) + ' µGy m²/(MBq h)' });
      tiles.r1.update({ value: sh.rate, sub: st.t > 0 ? 'T = ' + sig(sh.T, 3) + (B > 1 ? ', B = ' + sig(B, 3) : ' (narrow beam)') : 'no shield' });
      tiles.dose.update({ value: d4, sub: 'baseline ' + sig(dose, 3) + ' µGy' });
      tiles.v.update({ value: d4 <= st.cons ? 'Within' : 'Over', sub: sig(d4 / st.cons * 100, 3) + '% of the constraint', state: d4 <= st.cons ? 'good' : 'bad', stateLabel: d4 <= st.cons ? 'Within' : 'Over' });
      // requirements
      const k = gammaK(st.nuc), target = st.cons / cf;                           // uGy of air kerma
      const tmax = target / (sh.rate) * 60, dreq = Math.sqrt(k * st.A * hrs * (sh.T) / target);
      let treq = null; { const need = target / (base.rate * hrs); if (need < 1) { let lo = 0, hi = 1; while (narrowT(st.nuc, st.mat, hi) * B > need && hi < 1000) hi *= 2; for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (narrowT(st.nuc, st.mat, m) * B > need) lo = m; else hi = m; } treq = (lo + hi) / 2; } else treq = 0; }
      BL.clear(req);
      req.appendChild(PH('<b>Time</b> at this position and shield: up to ' + sig(tmax, 3) + ' min (you plan ' + st.min + ' min).'));
      req.appendChild(PH('<b>Distance</b> with the same time and shield: at least ' + sig(dreq, 3) + ' m (you plan ' + st.d + ' m).'));
      req.appendChild(PH('<b>Shield</b> of ' + MATKEYS[st.mat].toLowerCase() + ' at this distance and time: ' + (treq === 0 ? 'none needed' : sig(treq, 3) + ' cm using ' + (B > 1 ? 'your Monte Carlo buildup' : 'the narrow-beam estimate, which is too thin: run the buildup and look again')) + '.'));
      pg.result = { rows: rows, tmax: tmax, dreq: dreq, treq: treq, B: B };
      if (!jr.busy()) prog.set(st.bFor === caseNow() ? mem.said || '' : !(st.t > 0) ? 'No shield set.' : st.bFor ? CHANGED : 'Your shield is a narrow-beam figure until its buildup is found.');
      if (d4 <= st.cons && (st.t === 0 || B > 1)) W3.done('hpfield-task', { stars: 1 + (st.d <= 5 && st.min >= 10 ? 1 : 0) + (st.d <= 5 && st.min >= 10 && st.t <= 3 ? 1 : 0), value: d4, unit: 'µGy' });
    };
    pg.upd(); pg.findB = findB;
    return pg;
  }

  // ============================================================================================================
  // 13. Tab 5: air sampling
  // ============================================================================================================
  function pageAir(ctx) {
    const pg = shell(ctx, {
      title: 'Air sampling and derived air concentration',
      purpose: 'Draw air through a filter, count the filter later, and work back to the concentration in the air, with the decay and ingrowth that happen on the way.',
      limits: 'A constant air concentration, a filter that collects a fixed share of the activity, and a counter of fixed efficiency. For radon progeny, Po-214 is taken as in step with Bi-214. The derived air concentration uses an annual limit on intake that you enter; none is built in.',
      about: [P('The volume sampled is the flow times the time. The activity on the filter obeys dA/dt = C Q ε_f − λ A, so it rises towards C Q ε_f / λ with the half-life as the time scale and is already decaying while it collects. After the pump stops it decays by exp(−λ t_delay). The counts in a counting window t_c follow from the decays in the window times the counting efficiency; the air concentration is recovered by the inverse, with all three decay factors.'),
        P('Radon progeny (Po-218, Pb-214, Bi-214) have half-lives of minutes: the filter activity is a chain where each member feeds the next, so the alpha count depends strongly on the delay. The potential alpha energy per atom of each member is the energy of all alphas emitted in its decay down to Pb-210; the equilibrium-equivalent concentration weights the three by that energy times their mean life. A derived air concentration is the annual limit on intake divided by the air a reference worker breathes in a working year (2 400 m³ is the figure used in the usual definition: 2 000 h at 1.2 m³ per h; check the one in your regulations). Use the ALI from your own legislation: the default here is an exercise value.')].concat(ABOUT_COMMON()),
      defaults: { kind: 'radon', Q: 60, ts: 10, ef: 0.9, ec: 0.3, td: 2, tc: 10, C: 20, nuc: 'i131', CRn: 1000, ra: 0.8, rb: 0.45, rc: 0.3, ali: 1e6, occ: 40 }
    });
    const st = pg.st, wb = pg.wb;
    wb.rail.appendChild(BL.ui.group('Air and sampler', [seg(pg, 'air-kind', 'Contaminant', [['single', 'Chosen nuclide'], ['radon', 'Radon progeny']], 'kind', { after: () => build() }), sl(pg, 'air-q', 'Sampler flow', 1, 500, 'Q', 'L/min', { opts: { log: true } }), sl(pg, 'air-ts', 'Sampling time', 1, 1440, 'ts', 'min', { opts: { log: true } }),
      sl(pg, 'air-ef', 'Filter collection efficiency', 0.1, 1, 'ef', '', { opts: { step: 0.01, decimals: 2 } })]));
    const dyn = h('div', { class: 'stack', id: 'hpf-air-dyn' });
    wb.rail.appendChild(BL.ui.group('Contaminant', [dyn]));
    wb.rail.appendChild(BL.ui.group('Counting', [sl(pg, 'air-td', 'Delay before counting', 0, 1440, 'td', 'min', { opts: { step: 1 } }), sl(pg, 'air-tc', 'Counting time', 1, 1440, 'tc', 'min', { opts: { log: true } }), sl(pg, 'air-ec', 'Counting efficiency', 0.01, 1, 'ec', 'counts per decay', { opts: { log: true, decimals: 3 } })]));
    wb.rail.appendChild(BL.ui.group('Derived air concentration', [sl(pg, 'air-ali', 'ALI (exercise value)', 1e3, 1e9, 'ali', 'Bq', { opts: { log: true, help: 'The annual limit on intake of your nuclide and form, from your legislation or ICRP. The default is an exercise value, not a limit.' } }), sl(pg, 'air-occ', 'Time in this air', 0.5, 2000, 'occ', 'h', { opts: { log: true } })], { collapsible: true, open: false }));
    const ch = pg.k.plot(); picture(pg, 'filter', 'Activity on the filter', ch.el); wb.trace({ chart: ch.chart });
    function build() {
      BL.clear(dyn);
      if (st.kind === 'single') {
        dyn.appendChild(sel(pg, 'air-nuc', 'Radionuclide', Object.keys(AIRN).map(k => [k, AIRN[k].name || AIRN[k].short]), 'nuc'));
        dyn.appendChild(sl(pg, 'air-c', 'Air concentration', 0.01, 1e5, 'C', 'Bq/m³', { opts: { log: true } }));
        T = { vol: tile('air-vol', 'Air sampled', 'm³'), a: tile('air-a', 'Activity on the filter at the end', 'Bq'), n: tile('air-n', 'Counts in the window', 'counts'), inv: tile('air-inv', 'Concentration worked back from the counts', 'Bq/m³'), dac: tile('air-dac', 'Fraction of the DAC', '', { help: 'DAC = ALI / 2400 m³.' }), dach: tile('air-dach', 'DAC-hours', 'DAC h') };
      } else {
        dyn.appendChild(sl(pg, 'air-rn', 'Radon concentration', 10, 1e5, 'CRn', 'Bq/m³', { opts: { log: true } }));
        dyn.appendChild(sl(pg, 'air-ra', 'Po-218 share of the radon concentration', 0.05, 1, 'ra', '', { opts: { step: 0.01, decimals: 2 } }));
        dyn.appendChild(sl(pg, 'air-rb', 'Pb-214 share', 0.05, 1, 'rb', '', { opts: { step: 0.01, decimals: 2 } }));
        dyn.appendChild(sl(pg, 'air-rc', 'Bi-214 share', 0.05, 1, 'rc', '', { opts: { step: 0.01, decimals: 2 } }));
        T = { vol: tile('air-vol', 'Air sampled', 'm³'), n: tile('air-n', 'Alpha counts in the window', 'counts'), eec: tile('air-eec', 'Equilibrium-equivalent concentration', 'Bq/m³'), f: tile('air-f', 'Equilibrium factor F', ''), wl: tile('air-wl', 'Working level', 'WL', { help: '1 WL is 1.3e5 MeV of alpha energy per litre of air.' }), paec: tile('air-paec', 'Potential alpha energy', 'µJ/m³') };
      }
      wb.strip.set(st.kind === 'single' ? [T.inv, T.dac, T.dach, T.n, T.a, T.vol] : [T.eec, T.f, T.wl, T.paec, T.n, T.vol], { lead: 0 });
      pg.upd();
    }
    let T = {};
    pg.upd = () => {
      if (!T.vol) return;
      const Q = st.Q * 1e-3 / 60, ts = st.ts * 60, td = st.td * 60, tc = st.tc * 60;
      T.vol.update({ value: st.Q * 1e-3 * st.ts });
      if (st.kind === 'single') {
        const nuc = AIRN[st.nuc], o = { T: nuc.T, C: st.C, Q: Q, ef: st.ef, ts: ts, td: td, tc: tc, ec: st.ec }, r = airSingle(o);
        const tEnd = ts + td + tc, ser = [], tt = linSpace(0, tEnd, 120), l = lam(nuc.T);
        for (const t of tt) { const tc2 = Math.min(t, ts); let A = st.C * Q * st.ef / l * (1 - Math.exp(-l * tc2)); if (t > ts) A *= Math.exp(-l * (t - ts)); ser.push([t / 60, A]); }
        ch.set(chartSpec({ label: 'Time since the pump started', unit: 'min', min: 0, max: tEnd / 60 }, { label: 'Activity on the filter', unit: 'Bq', min: 0 },
          [{ name: nuc.short + ' on the filter', color: '--s1', pts: ser }], { marks: [{ x: st.ts, label: 'Pump off' }, { x: st.ts + st.td, label: 'Count starts' }], label: 'Activity on the filter against time. Saturation ' + sig(r.sat, 3) + ' Bq.', legendAlways: true }));
        T.a.update({ value: r.Aend, sub: 'Saturation ' + sig(r.sat, 3) + ' Bq (collection equals decay)' }); T.n.update({ value: r.counts, sub: 'from ' + sig(r.decays, 3) + ' decays' });
        const back = r.invert(r.counts); T.inv.update({ value: back, sub: 'true ' + st.C + ' Bq/m³ (check the decay corrections)' });
        const dac = st.ali / 2400, frac = st.C / dac; T.dac.update({ value: frac, sub: 'DAC = ' + sig(dac, 3) + ' Bq/m³' }); T.dach.update({ value: frac * st.occ, sub: '2000 DAC h = one ALI' });
        pg.result = { r: r, back: back, dac: dac };
      } else {
        const o = { CA: st.CRn * st.ra, CB: st.CRn * st.rb, CC: st.CRn * st.rc, Q: Q, ef: st.ef, ts: ts, td: td, tc: tc, ec: st.ec, dt: 1 }, r = airRadon(o), q = radonQuant(o.CA, o.CB, o.CC, st.CRn);
        ch.set(chartSpec({ label: 'Time since the pump started', unit: 'min', min: 0, max: (ts + td + tc) / 60 }, { label: 'Activity on the filter', unit: 'Bq', min: 0 },
          [{ name: 'Po-218', color: '--s1', pts: r.series.map(p => [p[0], p[1]]) }, { name: 'Pb-214', color: '--s3', pts: r.series.map(p => [p[0], p[2]]) }, { name: 'Bi-214 (Po-214 in step)', color: '--s4', pts: r.series.map(p => [p[0], p[3]]) }, { name: 'Alpha emission (Po-218 + Po-214)', color: '--s2', dash: [5, 4], pts: r.series.map(p => [p[0], p[4]]) }],
          { marks: [{ x: st.ts, label: 'Pump off' }, { x: st.ts + st.td, label: 'Count starts' }], label: 'Radon progeny on the filter against time', legendAlways: true }));
        T.n.update({ value: r.alphaCounts }); T.eec.update({ value: q.eec, sub: 'weights ' + q.k.map(v => sig(v, 3)).join(', ') });
        T.f.update({ value: q.F, sub: 'EEC / radon concentration' }); T.wl.update({ value: q.wl, sub: '1 WL = 1.3e5 MeV/L' }); T.paec.update({ value: q.paec * 1e6 });
        pg.result = { r: r, q: q };
      }
    };
    build();
    return pg;
  }

  // ============================================================================================================
  // 14. The view
  // ============================================================================================================
  const BUILD = { survey: { response: pageResponse, cal: pageCal, walk: pageWalk, own: pageOwnSurvey }, contam: { probe: pageProbe, wipe: pageWipe },
    counting: { limits: pageLimits, times: pageTimes, spectrum: pageSpectrum, eff: pageEff, own: pageOwnCounts }, dose: { sources: pageSources, shield: pageShield, beta: pageBeta, task: pageTask }, air: { air: pageAir } };
  let VIEW = null;
  BL.views.hpfield = {
    enter(root, arg) {
      const wrap = h('div', { class: 'hpf', id: 'hpf' }); root.appendChild(wrap);
      const saved = BL.store.get('hpfield', {}) || {}, asked = arg && PRE[arg] ? arg : null, at = asked || (entryNo() && LAST.get(entryNo())) || null, pre = at ? PRE[at] : null;
      const V = VIEW = { wrap: wrap, tab: null, mode: null, arg: arg || '', page: null };
      W3.add(MISSIONS);
      // id: the set-up shown in the switcher; arg: the one in the address ('' for the plain address, which opens the page last used)
      // inside: chosen in the head, not opened by its address
      function mount(tab, mode, id, a, inside) {
        if (V.page) { try { V.page.k.destroy(); } catch (e) { /* gone */ } V.page = null; }
        BL.clear(wrap);
        V.tab = tab; V.mode = mode; V.arg = a;
        BL.store.set('hpfield', { tab: tab, mode: mode });
        const e = entryNo(); if (e) { lastSet(e, id); lastSet(e + '|' + tab + '-' + mode, id); }
        const pg = V.page = BUILD[tab][mode]({ tab: tab, mode: mode, id: id, inside: !!inside, set: PRE[id].set, go: go });
        BL.calmL2.setup(pg.wb, { fold: { open: ['Field'] } });
        // A changed control has its read-outs said once they settle. Not while a run goes on (it says its own end), and not on the
        // walk-around, which says each step and each reading itself.
        if (mode !== 'walk') BL.calmL2.watchResults({ tiles: pg.wb.tiles, words: (t, o) => { if (pg.wb.stageEl.getAttribute('aria-busy') !== 'true') pg.wb.words(t, Date.now() < pg.hush ? null : o); } });
        wrap.appendChild(pg.wb.root);
        BL.calmL2.hint(pg.wb, 'hpf-try', TRY[tab + '-' + mode]);
      }
      // a page or a part chosen in the head: the address follows in place (no new history entry), and the focus stays on the choice
      function go(tab, mode) {
        const f = document.activeElement, at = f && /^hpf-(tabs|mode)-/.test(f.id || '') ? f.id : '', id = LAST.get(entryNo() + '|' + tab + '-' + mode) || HOME[tab + '-' + mode];
        BL.link('hpfield-' + id);
        mount(tab, mode, id, id, true);
        const b = at && document.getElementById(at); if (b) { try { b.focus({ preventScroll: true }); } catch (e) { /* the focus is a convenience */ } }
      }
      V.mount = (tab, mode) => go(tab, mode);
      const tab = pre ? pre.tab : (BUILD[saved.tab] ? saved.tab : 'survey'), mode = pre ? pre.mode : (BUILD[tab][saved.mode] ? saved.mode : DEFAULT_MODE[tab]);
      mount(tab, mode, at || HOME[tab + '-' + mode], asked || '');
      if (arg && !asked) BL.unknownArg('hpfield', arg);
    },
    leave() { if (VIEW && VIEW.page) { try { VIEW.page.k.destroy(); } catch (e) { /* gone */ } } VIEW = null; }
  };
  BL.addSection('protect', 'hpfield', SECTION, 10, ['hp', 'dimp', 'romp']);
  BL.addStyle('hpfield', '.hpf-databar{flex-wrap:wrap;gap:var(--sp-2)}.hpf-chart{width:100%}.hpf-sym{text-transform:none;letter-spacing:0}'
    + '.hpf-topics{display:flex;flex-wrap:wrap;align-items:center;gap:var(--sp-2) var(--sp-5);min-width:0;margin-top:var(--sp-2)}.hpf-topics>.wb-topics{flex:0 1 auto;min-width:0;max-width:100%;margin-top:0}.hpf-topics>.tabs.sub{flex-wrap:wrap;max-width:100%;margin:0}'
    // the first view: a low head row and a low strip give the picture its half of the window; four read-outs a row
    + '#hpf-wb .wb-tiles .ui-tile-label{min-height:0}'
    + '#hpf-wb .wb-tiles .ui-tile-label .ui-helpwrap{margin-block:-6px}#hpf-wb .wb-tiles .ui-tile-label{flex-wrap:nowrap}'
    + '#hpf-wb .wb-toolbar-label{max-width:60%}'
    + '#hpf-wb .wb-tiles .ui-tile-value{align-items:center}#hpf-wb .wb-tiles .ui-tile-state .chip{min-height:18px}'
    + '@media (min-width:1024px){.hpf-topics{margin-top:0;margin-bottom:calc(-1*var(--sp-2))}#hpf-wb .wb-tiles>.ui-tile{min-height:0;flex-basis:190px;padding-block:var(--sp-1) var(--sp-2)}#hpf-wb .wb-tiles>.ui-tile.lead{flex-basis:312px}}'
    // one picture on view is named by the stage's title, or by the pane switch: its own title still names the pane for speech, and the picture has the room.
    // A phone shows no stage title (70-reading.css), and a plot that narrow has no axis titles: there a plot keeps its own title,
    // in a low band so that the leading read-out stays in view, and gives it up while the controls stand under a smaller stage
    + '@media (max-width:640px){#hpf-wb .has-panes[data-layout="single"] .wb-pane-title{min-height:0}#hpf-wb .has-panes[data-layout="single"] .wb-pane-name{font:var(--w-head) var(--t-s)/var(--lh-head) var(--font-d)}}'
    + ['#hpf-wb[data-ctl-cap] .has-panes[data-layout="single"] .wb-pane-title', '#hpf-wb .wb-stage:has(.wb-pane-switch:not([hidden])) .has-panes[data-layout="single"] .wb-pane-title', '#hpf-wb .has-panes[data-layout="single"] .wb-pane:not(:has(.hpf-chart)) .wb-pane-title'].join(',') + '{display:none}'
    + '@media (min-width:641px){#hpf-wb .has-panes[data-layout="single"] .wb-pane-title{display:none}}'
    + '#view[data-tier="compact"] #hpf-mode button{padding-inline:var(--sp-2)}'
    + '.hpf-predict{display:flex;flex-wrap:wrap;align-items:flex-end;gap:var(--sp-3)}.hpf-predict>.ui-predict{flex:1 1 20rem;min-width:0}');

  BL.hpfield = {
    NUC: NUC, BETA: BETA, ALPHA: ALPHA, INST: INST, DETS: DETS, PRE: PRE, rng: rng, gammaK: gammaK, pointRate: pointRate, narrowT: narrowT, layer: layer, slabMC: slabMC, slabStart: slabStart, slabNumbers: slabNumbers, betaLines: betaLines, betaMean: betaMean, betaMC: betaMC, betaStart: betaStart,
    response: response, rawResponse: rawResponse, readCount: readCount, readingAt: readingAt, gmPeak: gmPeak, rateMeterSD: rateMeterSD, rateMeterAt: rateMeterAt, calibrationData: calibrationData, calibrationFit: calibrationFit, linfit: linfit,
    makeRoom: makeRoom, roomField: roomField, roomReading: roomReading, locateSource: locateSource, geomFactor: geomFactor, alphaTrans: alphaTrans, alphaSlant: alphaSlant, betaTrans: betaTrans, probeEff: probeEff, probeModel: probeModel, currie: currie, netRate: netRate,
    optimalSplit: optimalSplit, netSD: netSD, dPrime: dPrime, scanMDCR: scanMDCR, staticMDA: staticMDA, wipe: wipe, spectrumModel: spectrumModel, spectrumRun: spectrumRun, resOf: resOf, effCalib: effCalib, lineArea: lineArea, findPeaks: findPeaks, pagePeaks: pagePeaks, ownPeaks: ownPeaks, readingOf: readingOf, identify: identify, calFrom: calFrom,
    polyFitW: polyFitW, effCurve: effCurve, peakEff: peakEff, lineResponse: lineResponse, lineRatio: lineRatio, discRatio: discRatio, sphereRatio: sphereRatio, taskDose: taskDose, airSingle: airSingle, airRadon: airRadon, radonQuant: radonQuant,
    csdaGcm2: csdaGcm2, decayed: decayed, mu1: mu1, srcEffDefault: srcEffDefault, page: () => (VIEW && VIEW.page) || null, view: () => VIEW
  };
})();
