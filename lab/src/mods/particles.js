/* Beamline Lab proton and ion lab: range and energy, Bragg peaks from the engine's Monte Carlo, the spread-out Bragg
 * peak, passive scattering and pencil beam scanning, range uncertainty and robustness, LET and RBE, CT number to
 * stopping power, heavier ions and reference dosimetry.
 *
 * Where the numbers come from:
 *   - stopping power and range: the engine's own proton tables (Bethe formula, see the header of engine.js), read at
 *     run time through BL.B.ptab and BL.B.pinv;
 *   - Bragg peaks: the engine's Monte Carlo, run in slices, with the uncertainty from ten groups of histories;
 *   - the fast Bragg curve (BL.particles.braggAnalytic): built from the same tables and the engine's nuclear model,
 *     with a Gaussian range spread. Nothing is fitted to the Monte Carlo (FIT.strag = 1, FIT.shift = 0, the two
 *     adjustment knobs, are left at their neutral values). Against the engine on a 1 mm grid (tools/t_particles.mjs,
 *     1 December 2026): R80 within 0.01 cm at 70, 150 and 230 MeV, peak-to-entrance ratio within 1.5% at 150 and 230
 *     MeV and 7% at 70 MeV, distal fall-off within 7% at 150 and 230 MeV (the 1 mm grid adds blur at 70 MeV);
 *   - multiple scattering: the engine's own scattering power (Highland's formula applied step by step) integrated
 *     with Fermi-Eyges theory, and Highland's formula itself for slabs.
 * Nothing here is a clinical beam model. */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt;
  const P = BL.particles = {};
  const U_MEV = 931.494;                 // atomic mass unit, MeV (CODATA, rounded)
  const ME = 0.51099895;                 // electron rest energy, MeV
  // Ions scaled from the proton tables: charge number and rest energy of the bare nucleus (MeV).
  const IONS = {
    p: { key: 'p', name: 'Protons', z: 1, A: 1, M: 938.27208816 },
    he: { key: 'he', name: 'Helium-4 ions', z: 2, A: 4, M: 4.002603 * U_MEV - 2 * ME },
    c: { key: 'c', name: 'Carbon-12 ions', z: 6, A: 12, M: 12 * U_MEV - 6 * ME },
  };
  P.IONS = IONS;

  // ---------- small numerical helpers ----------
  const erf = x => { const s = x < 0 ? -1 : 1, a = Math.abs(x), t = 1 / (1 + 0.3275911 * a); return s * (1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a)); };
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerpAt = (xs, ys, x) => {          // linear interpolation on an ascending grid; NaN outside
    const n = xs.length;
    if (!(x >= xs[0]) || !(x <= xs[n - 1])) return NaN;
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (xs[mid] <= x) lo = mid; else hi = mid; }
    const f = (x - xs[lo]) / (xs[hi] - xs[lo] || 1);
    return ys[lo] + f * (ys[hi] - ys[lo]);
  };
  function gaussFrom(rand) { return Math.sqrt(-2 * Math.log(rand())) * Math.cos(2 * Math.PI * rand()); }
  P.erf = erf;

  // ---------- the engine's tables ----------
  function M(key) {
    const list = BL.B.MATS, k = key || 'water';
    for (let i = 0; i < list.length; i++) if (list[i].key === k) return list[i];
    throw new Error('Unknown material: ' + key);
  }
  const solid = key => !!M(key).rho && !M(key).ideal;
  // Materials a proton can be sent through here (everything in the engine with a density, less the bookkeeping ones).
  P.materials = () => BL.B.MATS.filter(m => m.rho && !m.ideal && !m.detector && !m.crystal && m.key !== 'vapour').map(m => m.key);
  P.matName = key => M(key).name;
  // Proton tables with the scaling to another ion at the same speed: S = z2 S_p, R = (M / m_p) / z2 R_p.
  const ionOf = ion => (ion ? (typeof ion === 'string' ? IONS[ion] : ion) : IONS.p);
  /* Residual range in cm (continuous slowing down) of a proton of kinetic energy E (MeV), from the engine's table.
   * For another ion E is its total kinetic energy. */
  P.rangeOf = function (E, key, ion) {
    const B = BL.B, m = M(key);
    if (!m.pRange) return Infinity;
    const io = ionOf(ion), k = io.M / IONS.p.M;
    return (k / (io.z * io.z)) * B.ptab(m.pRange, Math.max(E / k, 1e-9));
  };
  // Kinetic energy (MeV) that has residual range R (cm).
  P.energyFor = function (R, key, ion) {
    const B = BL.B, m = M(key), io = ionOf(ion), k = io.M / IONS.p.M;
    return k * B.pinv(m.pRange, R * io.z * io.z / k);
  };
  // Stopping power in MeV/cm (electronic, unrestricted).
  P.stopping = function (E, key, ion) {
    const B = BL.B, m = M(key), io = ionOf(ion), k = io.M / IONS.p.M;
    return io.z * io.z * B.ptab(m.pS, Math.max(E / k, B.HCUT));
  };
  // Energy left after a depth d (cm) in one material; 0 once the particle has stopped.
  P.residualEnergy = function (E, d, key, ion) {
    const R = P.rangeOf(E, key, ion);
    return d >= R ? 0 : P.energyFor(R - d, key, ion);
  };
  /* A slab of thickness t (cm) of an engine material met by protons of energy E: the energy that comes out, the
   * water-equivalent thickness (the water that would take the same energy away) and their ratio, the mean relative
   * stopping power over the slab. */
  P.slab = function (key, t, E, ion) {
    const e0 = E === undefined ? 150 : E;
    if (!solid(key) || !(t > 0)) return { wet: 0, Eout: e0, rsp: 0, stops: false };
    const Rm = P.rangeOf(e0, key, ion), Rw = P.rangeOf(e0, 'water', ion);
    if (t >= Rm) return { wet: Rw, Eout: 0, rsp: Rw / Rm, stops: true };
    const Eout = P.energyFor(Rm - t, key, ion), wet = Rw - P.rangeOf(Eout, 'water', ion);
    return { wet: wet, Eout: Eout, rsp: wet / t, stops: false };
  };
  P.wet = (key, t, E, ion) => P.slab(key, t, E, ion).wet;
  // Relative stopping power at one energy, straight from the tables.
  P.rsp = (key, E) => (solid(key) ? P.stopping(E || 100, key) / P.stopping(E || 100, 'water') : 0);
  /* Depth at which protons stop behind a stack of slabs: path = [[key, thickness], ...] ending in water.
   * Returns the range measured from the surface (cm) and the water-equivalent thickness of the stack. */
  P.rangeThrough = function (E, path) {
    let e = E, depth = 0, wet = 0;
    for (const s of path || []) {
      const r = P.slab(s[0], s[1], e);
      if (r.stops) return { depth: depth + (solid(s[0]) ? P.rangeOf(e, s[0]) : s[1]), wet: wet + r.wet, stopsIn: s[0] };
      depth += s[1]; wet += r.wet; e = r.Eout;
    }
    return { depth: depth + P.rangeOf(e, 'water'), wet: wet, stopsIn: 'water', Eout: e };
  };
  // Energy needed to stop at a depth (cm) behind a stack of slabs, by bisection on the function above.
  P.energyToReach = function (depth, path) {
    let lo = 1, hi = 329;
    if (P.rangeThrough(hi, path).depth < depth) return NaN;
    for (let i = 0; i < 60; i++) { const mid = 0.5 * (lo + hi); if (P.rangeThrough(mid, path).depth < depth) lo = mid; else hi = mid; }
    return 0.5 * (lo + hi);
  };
  /* A power law R = alpha E^p fitted to the table between two energies (least squares on the logarithms, 80 points).
   * Returns alpha (cm MeV^-p), p, and the largest and the root-mean-square relative deviation of the fit. */
  P.fitPower = function (E1, E2, key, ion) {
    const n = 80, xs = [], ys = [];
    for (let i = 0; i < n; i++) { const E = E1 * Math.pow(E2 / E1, i / (n - 1)); xs.push(Math.log(E)); ys.push(Math.log(P.rangeOf(E, key, ion))); }
    let sx = 0, sy = 0, sxx = 0, sxy = 0;
    for (let i = 0; i < n; i++) { sx += xs[i]; sy += ys[i]; sxx += xs[i] * xs[i]; sxy += xs[i] * ys[i]; }
    const p = (n * sxy - sx * sy) / (n * sxx - sx * sx), la = (sy - p * sx) / n;
    let mx = 0, s2 = 0;
    for (let i = 0; i < n; i++) { const d = Math.exp(la + p * xs[i] - ys[i]) - 1; if (Math.abs(d) > mx) mx = Math.abs(d); s2 += d * d; }
    return { alpha: Math.exp(la), p: p, maxDev: mx, rms: Math.sqrt(s2 / n), E1: E1, E2: E2 };
  };
  /* Range straggling: the standard deviation (cm) of the stopping depth of particles that start with exactly E.
   * Bohr's energy straggling, d(sigma_E^2)/dx = k (gamma^2 + 1) / 2 with the engine's constant k, carried to range:
   * sigma_R^2 = integral of [k (gamma^2 + 1) / 2] / S^3 dE. */
  P.straggling = function (E, key, ion) {
    const B = BL.B, m = M(key), io = ionOf(ion), k = io.M / IONS.p.M, Ep = E / k, n = 240, a = Math.log(B.HCUT), b = Math.log(Math.max(Ep, B.HCUT * 1.001));
    let s = 0;
    for (let i = 0; i <= n; i++) {
      const T = Math.exp(a + (b - a) * i / n), g = 1 + T / IONS.p.M, S = B.ptab(m.pS, T);
      s += (i === 0 || i === n ? 0.5 : 1) * m.strag * (g * g + 1) / 2 / (S * S * S) * T;
    }
    return Math.sqrt(s * (b - a) / n * k) / (io.z * io.z);
  };

  // ---------- multiple Coulomb scattering ----------
  const pv = (E, Mc) => E * (E + 2 * Mc) / (E + Mc);            // momentum times speed, MeV
  const beta2 = (E, Mc) => E * (E + 2 * Mc) / ((E + Mc) * (E + Mc));
  P.pv = (E, ion) => pv(E, ionOf(ion).M);
  /* Highland's formula in the form of the Particle Data Group: the width (rad, in one plane) of the angular
   * distribution behind a layer x radiation lengths thick, for a particle of kinetic energy E that loses little
   * energy in it: theta0 = 13.6 MeV / (p v) z sqrt(x) [1 + 0.038 ln(x z^2 / beta^2)]. */
  P.highland = function (E, x, ion) {
    const io = ionOf(ion);
    if (!(x > 0)) return 0;
    const c = 1 + 0.038 * Math.log(x * io.z * io.z / beta2(E, io.M));
    return 13.6 / pv(E, io.M) * io.z * Math.sqrt(x) * Math.max(c, 0.25);
  };
  /* Scattering in a slab thick enough to slow the particle: the integral of (13.6 z / pv)^2 dx / X0 along the path,
   * times the same logarithmic factor for the whole slab, and the Fermi-Eyges moments at the exit face
   * (a0 = mean square angle, a1 = covariance of angle and position, a2 = mean square displacement, one plane). */
  P.scatterSlab = function (key, t, E, ion) {
    const io = ionOf(ion), m = M(key);
    if (!solid(key) || !(t > 0)) return { theta0: 0, a0: 0, a1: 0, a2: 0, Eout: E, x: 0, stops: false };
    const R = P.rangeOf(E, key, ion), tt = Math.min(t, R * 0.999), n = Math.max(8, Math.min(400, Math.ceil(tt / (0.02 * R + 1e-4))));
    let a0 = 0, a1 = 0, a2 = 0, b2sum = 0;
    const ds = tt / n;
    for (let i = 0; i < n; i++) {
      const s = (i + 0.5) * ds, e = P.energyFor(R - s, key, ion), T = Math.pow(13.6 * io.z / pv(e, io.M), 2) / m.x0cm, lever = tt - s;
      a0 += T * ds; a1 += T * lever * ds; a2 += T * lever * lever * ds; b2sum += beta2(e, io.M);
    }
    const x = tt / m.x0cm, c = Math.max(0.25, 1 + 0.038 * Math.log(x * io.z * io.z / (b2sum / n))), c2 = c * c;
    return { theta0: Math.sqrt(a0 * c2), a0: a0 * c2, a1: a1 * c2, a2: a2 * c2, Eout: t >= R ? 0 : P.energyFor(R - t, key, ion), x: x, stops: t >= R };
  };
  /* Lateral spread of a pencil beam with depth, in one material, from Fermi-Eyges theory. model 'engine' uses the
   * scattering power the engine applies step by step (Highland's formula with its logarithm evaluated for the step
   * limit of 0.2 R + 0.002 cm); model 'highland' applies the logarithm once, for the whole depth.
   * Returns arrays over depth: z (cm), sig (cm, one plane), th (rad, one plane), E (MeV), and the mean depth lost to
   * the detour (cm). */
  P.spreadCurve = function (E0, key, opt) {
    const o = opt || {}, io = ionOf(o.ion), m = M(key), R = P.rangeOf(E0, key, io), n = o.n || 200, dz = R / n, eng = o.model !== 'highland';
    const z = new Float64Array(n + 1), sig = new Float64Array(n + 1), th = new Float64Array(n + 1), En = new Float64Array(n + 1);
    let a0 = 0, a1 = 0, a2 = 0, detour = 0, b2sum = 0;
    En[0] = E0;
    for (let i = 1; i <= n; i++) {
      const s = (i - 0.5) * dz, e = P.energyFor(Math.max(R - s, 1e-6), key, io), b2 = Math.max(beta2(e, io.M), 1e-6);
      let T = Math.pow(13.6 * io.z / pv(e, io.M), 2) / m.x0cm;
      if (eng) { const rr = (0.2 * (R - s) + 0.002) / m.x0cm; T *= Math.pow(Math.max(0.25, 1 + 0.038 * Math.log(rr / b2)), 2); }
      // advance the moments over dz: a2 += 2 a1 dz + a0 dz^2 + T dz^3 / 3, a1 += a0 dz + T dz^2 / 2, a0 += T dz
      a2 += 2 * a1 * dz + a0 * dz * dz + T * dz * dz * dz / 3; a1 += a0 * dz + T * dz * dz / 2; a0 += T * dz;
      b2sum += b2; detour += (a0 - T * dz / 2) * dz;
      let c2 = 1;
      if (!eng) { const c = Math.max(0.25, 1 + 0.038 * Math.log((i * dz / m.x0cm) * io.z * io.z / (b2sum / i))); c2 = c * c; }
      z[i] = i * dz; sig[i] = Math.sqrt(a2 * c2); th[i] = Math.sqrt(a0 * c2); En[i] = i === n ? 0 : P.energyFor(R - i * dz, key, io);
    }
    return { z: z, sig: sig, th: th, E: En, R: R, detour: detour };
  };
  // Lateral spread (cm, one plane) at one depth of a pencil beam of energy E0 in a material.
  P.spreadAt = function (E0, depth, key, opt) { const c = P.spreadCurve(E0, key, opt); return lerpAt(c.z, c.sig, Math.min(depth, c.R)); };

  // ---------- how the engine steps on a grid (see the limits paragraph) ----------
  /* Follow deterministic mean energy loss on cells of size hh, including the terminal transport cutoff.
   * The forward range interpolation and its inverse are consistent. Any remaining difference from the table
   * comes from finite terminal steps and the cutoff, not an interpolation energy gain. This calculation omits
   * scattering, straggling and nuclear interactions, so its path length is not a measured distal dose depth. */
  P.stepRange = function (E, hh, key) {
    const B = BL.B, m = M(key), HC = B.HCUT;
    let x = 0, edge = hh, e = E;
    for (let guard = 0; guard < 400000 && e > HC; guard++) {
      const R = B.ptab(m.pRange, e);
      let tl = 0.2 * R + 0.002, last = false;
      if (tl >= R) { tl = R; last = true; }
      const tb = edge - x;
      if (tb < tl) { e = B.pinv(m.pRange, R - tb); x = edge; edge += hh; continue; }
      x += tl;
      if (last) break;
      e = B.pinv(m.pRange, R - tl);
    }
    return x;
  };
  // Source energy for which the engine, on a grid of cell size hh, stops protons at the table range of E.
  P.tuneEnergy = function (E, hh) {
    const target = P.rangeOf(E, 'water');
    let e = E;
    for (let i = 0; i < 6; i++) {
      const r = P.stepRange(e, hh, 'water');
      if (Math.abs(r - target) < 2e-4) break;
      e *= Math.pow(target / r, 1 / 1.77);
    }
    return e;
  };

  // ---------- the fast Bragg curve ----------
  /* Dose per unit fluence (MeV cm2/g, which in water is MeV per cm per proton) against depth in water for a broad
   * beam of protons of mean energy E and Gaussian energy spread sigE (MeV):
   *   1. primaries slow down along the table (no fluctuations) and are removed by nuclear collisions as in the
   *      engine: mean free path lamNuc while above 10 MeV;
   *   2. each collision leaves a tenth of the energy not given to the one secondary proton where it happened, and
   *      the secondary (energy uniform between 0 and the energy at the collision, deflected) is slowed down along
   *      the same table;
   *   3. the result is folded with a Gaussian in depth whose variance is the sum of range straggling (Bohr, times
   *      FIT.strag) and the energy spread carried to range (sigE / S).
   * FIT holds the two numbers adjusted against the engine (see tools/t_particles.mjs for the comparison):
   * strag scales the Bohr width, and shift (a fraction of the range) moves the mean stopping depth. */
  const FIT = { strag: 1.0, shift: 0.0, date: '1 December 2026' };
  P.FIT = FIT;
  const cache = new Map();
  function braggCurve(E, sigE, opt) {
    const o = opt || {}, io = ionOf(o.ion), hh = o.h || 0, nuc = o.nuclear !== false && io.z === 1;
    const id = [E.toFixed(4), (sigE || 0).toFixed(4), hh, io.key, nuc ? 1 : 0, FIT.strag, FIT.shift].join('|');
    if (cache.has(id)) return cache.get(id);
    const B = BL.B, w = M('water'), kM = io.M / IONS.p.M, z2 = io.z * io.z;
    const Rc = P.rangeOf(E, 'water', io);                                   // table range
    const sc = P.spreadCurve(E, 'water', { ion: io, n: 120 });
    // mean stopping depth: the table range (or the range the engine's stepping gives on a grid), less the detour
    const Rm = (hh && io.z === 1 ? P.stepRange(E, hh, 'water') : Rc) * (1 + FIT.shift) - sc.detour;
    const sS = FIT.strag * P.straggling(E, 'water', io), sE = (sigE || 0) / P.stopping(E, 'water', io), sig = Math.sqrt(sS * sS + sE * sE + (hh ? hh * hh / 12 : 0));
    const dz = Math.max(0.004, Math.min(0.02, sig / 6)), pad = 5 * sig + 3 * dz, n0 = Math.ceil(pad / dz), n = Math.ceil((Rm + pad) / dz) + n0;
    const raw = new Float64Array(n), scale = Rc / Rm, lam = w.lamNuc;
    // Residual energy of the mean primary, with the deterministic stepping path and scattering detour.
    const eAt = zz => { const r = (Rm - zz) * scale; return r <= 0 ? 0 : P.energyFor(r, 'water', io); };
    const e10 = 10 * kM, z10 = Rm - P.rangeOf(e10, 'water', io) / scale;    // depth where the engine stops sampling collisions
    const surv = zz => (nuc ? Math.exp(-Math.max(0, Math.min(zz, z10)) / lam) : 1);
    let ePrev = eAt(-n0 * dz);
    for (let i = 0; i < n; i++) {
      const z1 = (i - n0 + 1) * dz, eNext = eAt(z1), zm = z1 - dz / 2;
      raw[i] = surv(zm) * (ePrev - eNext) / dz;
      if (nuc && zm > 0 && zm < z10) raw[i] += surv(zm) / lam * 0.05 * 0.5 * (ePrev + eNext);     // left at the collision
      ePrev = eNext;
    }
    if (nuc) {
      // secondaries: collisions every 0.25 cm, six energies, the mean cosine of the kick (0.35 rad Rayleigh, capped)
      const step = 0.25, cosK = 0.885, nu = 6;
      for (let zc = step / 2; zc < z10; zc += step) {
        const ec = eAt(zc), wgt = surv(zc) / lam * step / nu;
        for (let k = 0; k < nu; k++) {
          const es = ec * (k + 0.5) / nu;
          if (es <= B.HCUT) { const i = Math.floor(zc / dz) + n0; if (i >= 0 && i < n) raw[i] += wgt * es / dz; continue; }
          const rs = B.ptab(w.pRange, es);
          let i = Math.floor(zc / dz) + n0, zz = zc, ePr = es;
          for (; i < n; i++) {
            const zEnd = (i - n0 + 1) * dz, path = (zEnd - zc) / cosK, eN = path >= rs ? 0 : B.pinv(w.pRange, rs - path);
            raw[i] += wgt * (ePr - eN) / dz; ePr = eN; zz = zEnd;
            if (eN <= 0) break;
          }
        }
      }
    }
    // fold with the Gaussian
    const kn = Math.ceil(4.5 * sig / dz), ker = new Float64Array(2 * kn + 1);
    let ks = 0;
    for (let j = -kn; j <= kn; j++) { ker[j + kn] = Math.exp(-0.5 * j * j * dz * dz / (sig * sig)); ks += ker[j + kn]; }
    const m0 = n - n0, zs = new Float64Array(m0), d = new Float64Array(m0);
    for (let i = 0; i < m0; i++) {
      let s = 0;
      for (let j = -kn; j <= kn; j++) { const q = i + n0 - j; if (q >= 0 && q < n) s += raw[q] * ker[j + kn]; }
      zs[i] = (i + 0.5) * dz; d[i] = s / ks;
    }
    const out = { z: zs, d: d, dz: dz, E: E, sigE: sigE || 0, R: Rc, Rmean: Rm, sig: sig, sigStrag: sS, sigSpread: sE, ion: io.key };
    Object.assign(out, P.metrics(zs, d));
    if (cache.size > 600) cache.clear();
    cache.set(id, out);
    return out;
  }
  P.braggCurve = braggCurve;
  /* The fast Bragg curve at one depth or an array of depths (cm): dose per unit fluence in MeV cm2/g.
   * opt: { h: follow the engine's stepping on a grid of this cell size, ion: 'p' | 'he' | 'c', nuclear: false } */
  P.braggAnalytic = function (z, E, sigE, opt) {
    const c = braggCurve(E, sigE || 0, opt), at = x => (x < 0 ? NaN : x <= c.z[0] ? c.d[0] : x >= c.z[c.z.length - 1] ? 0 : lerpAt(c.z, c.d, x));
    return typeof z === 'number' ? at(z) : Array.from(z, at);
  };
  /* Numbers read off a depth-dose curve given as arrays: the peak (parabola through the top three points), the
   * distal depths where the dose falls to 90, 80, 50, 20 and 10% of it, the proximal 90% and 80% depths, the
   * entrance dose (mean over the first 5 mm) and the full width of the peak at 80%. */
  P.metrics = function (zs, d) {
    const n = zs.length;
    let im = 0;
    for (let i = 1; i < n; i++) if (d[i] > d[im]) im = i;
    let pk = d[im], zp = zs[im];
    if (im > 0 && im < n - 1) { const a = d[im - 1], b = d[im], c = d[im + 1], den = a - 2 * b + c, off = den ? 0.5 * (a - c) / den : 0; zp += off * (zs[im + 1] - zs[im]); pk = b - 0.25 * (a - c) * off; }
    const fall = s => { const t = s * pk; for (let i = im; i < n - 1; i++) if (d[i] >= t && d[i + 1] < t) return zs[i] + (d[i] - t) / (d[i] - d[i + 1]) * (zs[i + 1] - zs[i]); return NaN; };
    const rise = s => { const t = s * pk; for (let i = im; i > 0; i--) if (d[i] >= t && d[i - 1] < t) return zs[i] - (d[i] - t) / (d[i] - d[i - 1]) * (zs[i] - zs[i - 1]); return NaN; };
    let es = 0, en = 0;
    for (let i = 0; i < n && zs[i] <= 0.5; i++) { es += d[i]; en++; }
    const ent = en ? es / en : d[0], r80 = fall(0.8), p80 = rise(0.8);
    return { peak: pk, zPeak: zp, r90: fall(0.9), r80: r80, r50: fall(0.5), r20: fall(0.2), r10: fall(0.1), p90: rise(0.9), p80: p80, entrance: ent, ratio: pk / ent, width80: r80 - p80, falloff: fall(0.2) - r80 };
  };

  /* Your own depth-dose curve. ownCurve(table) turns an importer table (a depth column and a dose column) into a curve:
   * depths in cm (columns in mm are converted), sorted, repeated depths averaged, dose normalised to the peak (a parabola
   * through the top three points). ownMetrics(curve) reads R90, R80, R50, the distal fall-off (80% to 20%) and the
   * entrance dose from it with the same function P.metrics that reads the model. compareOwn(curve, E, sigPct) sets
   * those numbers beside the fast Bragg curve of energy E (MeV) with an energy spread of sigPct (% of E), and returns the
   * differences (yours minus the model) and, by bisection, the energy at which the model R80 equals yours. */
  P.ownCurve = function (res, o) {
    o = o || {};
    if (!res || res.kind !== 'table') throw new Error('Choose a table with a depth column and a dose column.');
    let xs, ys;
    if (res.map && res.map.depth && res.map.dose) { xs = res.map.depth.values; ys = res.map.dose.values; }
    else { const r0 = res.rows || [], unit = String(o.unit || (res.columns && res.columns[0] && res.columns[0].unit) || '').toLowerCase(), f = unit === 'mm' ? 0.1 : 1; xs = r0.map(r => +r[0] * f); ys = r0.map(r => +r[1]); }
    const pairs = [];
    for (let i = 0; i < xs.length; i++) { const x = +xs[i], y = +ys[i]; if (isFinite(x) && isFinite(y) && x >= -0.5) pairs.push([x, y]); }
    pairs.sort((a, b) => a[0] - b[0]);
    const pts = [];
    for (const q of pairs) { const l = pts[pts.length - 1]; if (l && Math.abs(l[0] - q[0]) < 1e-9) { l[1] = (l[1] * l[2] + q[1]) / (l[2] + 1); l[2]++; } else pts.push([q[0], q[1], 1]); }
    if (pts.length < 8) throw new Error('At least eight readings are needed to read a Bragg peak; ' + pts.length + ' were found.');
    const z = pts.map(q => q[0]), d = pts.map(q => q[1]), m0 = P.metrics(z, d);
    if (!(m0.peak > 0)) throw new Error('The curve has no positive maximum.');
    if (!isFinite(m0.r20)) throw new Error('The curve does not fall to 20% of its peak beyond the maximum, so the distal fall-off cannot be read. Extend the scan beyond the peak.');
    return { name: String(res.name || 'my curve').replace(/\.[a-z0-9]+$/i, ''), z: z, d: d.map(v => 100 * v / m0.peak), n: z.length, fromSample: !!res.fromSample, zFirst: z[0], step: (z[z.length - 1] - z[0]) / (z.length - 1) };
  };
  P.ownMetrics = function (c) { return P.metrics(c.z, c.d); };
  P.compareOwn = function (c, E, sigPct) {
    const m = P.ownMetrics(c), mod = braggCurve(E, E * (sigPct || 0) / 100), r80 = x => braggCurve(x, x * (sigPct || 0) / 100).r80;
    let lo = 20, hi = 330;
    if (isFinite(m.r80) && m.r80 > r80(lo) && m.r80 < r80(hi)) { for (let i = 0; i < 40; i++) { const mid = 0.5 * (lo + hi); if (r80(mid) < m.r80) lo = mid; else hi = mid; } } else { lo = hi = NaN; }
    const rows = [
      { key: 'r90', name: 'R90', unit: 'mm', mine: 10 * m.r90, model: 10 * mod.r90, tol: 1 },
      { key: 'r80', name: 'R80', unit: 'mm', mine: 10 * m.r80, model: 10 * mod.r80, tol: 1 },
      { key: 'r50', name: 'R50', unit: 'mm', mine: 10 * m.r50, model: 10 * mod.r50, tol: 1 },
      { key: 'fall', name: 'Distal fall-off, 80% to 20%', unit: 'mm', mine: 10 * m.falloff, model: 10 * mod.falloff, tol: 1 },
      { key: 'ent', name: 'Entrance dose, % of peak', unit: '%', mine: isFinite(m.ratio) && c.zFirst <= 0.6 ? 100 / m.ratio : NaN, model: 100 / mod.ratio, tol: 5 }];
    for (const r of rows) r.diff = r.mine - r.model;
    return { mine: m, model: mod, rows: rows, rangeDiff: 10 * (m.r80 - mod.r80), eMatch: 0.5 * (lo + hi), E: E };
  };
  P.ownSample = function (seed) {
    const E = 150, c = braggCurve(E, E * 0.003), shift = 0.07, sg = 0.012; let st = (seed || 5) >>> 0;
    const rnd = () => { st = (Math.imul(st, 1664525) + 1013904223) >>> 0; return st / 4294967296; };
    const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
    const rows = [], zmax = c.r80 + 2.2;
    for (let z = 0; z <= zmax; z += 0.1) { const v = braggCurve ? lerpAt(c.z, c.d, Math.max(0, z - shift)) : 0; const val = (isFinite(v) ? v : 0) / c.peak; rows.push([+(10 * z).toFixed(1), +(100 * val * (1 + sg * gauss())).toFixed(2)]); }
    return { kind: 'table', name: 'Synthetic proton depth dose (not a measurement)', columns: [{ name: 'depth', unit: 'mm' }, { name: 'dose', unit: '%' }], rows: rows, fromSample: true, meta: { format: 'synthetic', delimiter: 'tab', header: true } };
  };

  /* Your own depth-dose curve. ownCurve(table) turns an importer table (a depth column and a dose column) into a curve:
   * depths in cm (columns in mm are converted), sorted, repeated depths averaged, dose normalised to the peak (a parabola
   * through the top three points). ownMetrics(curve) reads R90, R80, R50, the distal fall-off (80% to 20%) and the
   * entrance dose from it with the same function P.metrics that reads the model. compareOwn(curve, E, sigPct) sets
   * those numbers beside the fast Bragg curve of energy E (MeV) with an energy spread of sigPct (% of E), and returns the
   * differences (yours minus the model) and, by bisection, the energy at which the model R80 equals yours. */
  P.ownCurve = function (res, o) {
    o = o || {};
    if (!res || res.kind !== 'table') throw new Error('Choose a table with a depth column and a dose column.');
    let xs, ys;
    if (res.map && res.map.depth && res.map.dose) { xs = res.map.depth.values; ys = res.map.dose.values; }
    else { const r0 = res.rows || [], unit = String(o.unit || (res.columns && res.columns[0] && res.columns[0].unit) || '').toLowerCase(), f = unit === 'mm' ? 0.1 : 1; xs = r0.map(r => +r[0] * f); ys = r0.map(r => +r[1]); }
    const pairs = [];
    for (let i = 0; i < xs.length; i++) { const x = +xs[i], y = +ys[i]; if (isFinite(x) && isFinite(y) && x >= -0.5) pairs.push([x, y]); }
    pairs.sort((a, b) => a[0] - b[0]);
    const pts = [];
    for (const q of pairs) { const l = pts[pts.length - 1]; if (l && Math.abs(l[0] - q[0]) < 1e-9) { l[1] = (l[1] * l[2] + q[1]) / (l[2] + 1); l[2]++; } else pts.push([q[0], q[1], 1]); }
    if (pts.length < 8) throw new Error('At least eight readings are needed to read a Bragg peak; ' + pts.length + ' were found.');
    const z = pts.map(q => q[0]), d = pts.map(q => q[1]), m0 = P.metrics(z, d);
    if (!(m0.peak > 0)) throw new Error('The curve has no positive maximum.');
    if (!isFinite(m0.r20)) throw new Error('The curve does not fall to 20% of its peak beyond the maximum, so the distal fall-off cannot be read. Extend the scan beyond the peak.');
    return { name: String(res.name || 'my curve').replace(/\.[a-z0-9]+$/i, ''), z: z, d: d.map(v => 100 * v / m0.peak), n: z.length, fromSample: !!res.fromSample, zFirst: z[0] };
  };
  P.ownMetrics = function (c) { return P.metrics(c.z, c.d); };
  P.compareOwn = function (c, E, sigPct) {
    const m = P.ownMetrics(c), mod = braggCurve(E, E * (sigPct || 0) / 100), r80 = x => braggCurve(x, x * (sigPct || 0) / 100).r80;
    let lo = 20, hi = 330;
    if (isFinite(m.r80) && m.r80 > r80(lo) && m.r80 < r80(hi)) { for (let i = 0; i < 40; i++) { const mid = 0.5 * (lo + hi); if (r80(mid) < m.r80) lo = mid; else hi = mid; } } else { lo = hi = NaN; }
    const rows = [
      { key: 'r90', name: 'R90', unit: 'mm', mine: 10 * m.r90, model: 10 * mod.r90, tol: 1 },
      { key: 'r80', name: 'R80', unit: 'mm', mine: 10 * m.r80, model: 10 * mod.r80, tol: 1 },
      { key: 'r50', name: 'R50', unit: 'mm', mine: 10 * m.r50, model: 10 * mod.r50, tol: 1 },
      { key: 'fall', name: 'Distal fall-off, 80% to 20%', unit: 'mm', mine: 10 * m.falloff, model: 10 * mod.falloff, tol: 1 },
      { key: 'ent', name: 'Entrance dose, % of peak', unit: '%', mine: isFinite(m.ratio) && c.zFirst <= 0.6 ? 100 / m.ratio : NaN, model: 100 / mod.ratio, tol: 5 }];
    for (const r of rows) r.diff = r.mine - r.model;
    return { mine: m, model: mod, rows: rows, rangeDiff: 10 * (m.r80 - mod.r80), eMatch: 0.5 * (lo + hi), E: E };
  };
  // a synthetic curve for trainees without data: the 150 MeV model, 0.7 mm deeper, with 1.2% noise (seeded, so it repeats)
  P.ownSample = function (seed) {
    const E = 150, c = braggCurve(E, E * 0.003), shift = 0.07, sg = 0.012; let st = (seed || 5) >>> 0;
    const rnd = () => { st = (Math.imul(st, 1664525) + 1013904223) >>> 0; return st / 4294967296; };
    const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
    const rows = [], zmax = c.r80 + 2.2;
    for (let z = 0; z <= zmax; z += 0.1) { const v = lerpAt(c.z, c.d, Math.max(0.001, z - shift)), val = (isFinite(v) ? v : 0) / c.peak; rows.push([+(10 * z).toFixed(1), +(100 * val * (1 + sg * gauss())).toFixed(2)]); }
    return { kind: 'table', name: 'Synthetic proton depth dose (not a measurement)', columns: [{ name: 'depth', unit: 'mm' }, { name: 'dose', unit: '%' }], rows: rows, fromSample: true, meta: { format: 'synthetic', delimiter: 'tab', header: true } };
  };

  // ---------- non-negative least squares (Lawson and Hanson's active-set method, on the normal equations) ----------
  function solveSym(G, c, idx) {            // Gaussian elimination with partial pivoting on the rows and columns in idx
    const n = idx.length, A = [];
    for (let i = 0; i < n; i++) { const r = new Float64Array(n + 1); for (let j = 0; j < n; j++) r[j] = G[idx[i]][idx[j]]; r[n] = c[idx[i]]; A.push(r); }
    for (let k = 0; k < n; k++) {
      let p = k;
      for (let i = k + 1; i < n; i++) if (Math.abs(A[i][k]) > Math.abs(A[p][k])) p = i;
      if (p !== k) { const t = A[p]; A[p] = A[k]; A[k] = t; }
      const d = A[k][k] || 1e-300;
      for (let i = k + 1; i < n; i++) { const f = A[i][k] / d; if (f) for (let j = k; j <= n; j++) A[i][j] -= f * A[k][j]; }
    }
    const x = new Float64Array(n);
    for (let i = n - 1; i >= 0; i--) { let s = A[i][n]; for (let j = i + 1; j < n; j++) s -= A[i][j] * x[j]; x[i] = s / (A[i][i] || 1e-300); }
    return x;
  }
  /* Minimise |A x - b| with every x >= 0. A is a list of columns (arrays of the same length as b). */
  P.nnls = function (cols, b) {
    const n = cols.length, m = b.length, G = [], c = new Float64Array(n), x = new Float64Array(n);
    let tr = 0;
    for (let i = 0; i < n; i++) { G.push(new Float64Array(n)); let s = 0; for (let k = 0; k < m; k++) s += cols[i][k] * b[k]; c[i] = s; }
    for (let i = 0; i < n; i++) for (let j = i; j < n; j++) { let s = 0; for (let k = 0; k < m; k++) s += cols[i][k] * cols[j][k]; G[i][j] = G[j][i] = s; }
    for (let i = 0; i < n; i++) tr += G[i][i];
    for (let i = 0; i < n; i++) G[i][i] += 1e-11 * tr / Math.max(1, n);
    const pass = new Uint8Array(n), tol = 1e-10 * Math.max(1e-30, Math.max.apply(null, Array.from(c, Math.abs)));
    for (let outer = 0; outer < 3 * n + 10; outer++) {
      let best = -1, bw = tol;
      for (let j = 0; j < n; j++) if (!pass[j]) { let wj = c[j]; for (let k = 0; k < n; k++) wj -= G[j][k] * x[k]; if (wj > bw) { bw = wj; best = j; } }
      if (best < 0) break;
      pass[best] = 1;
      for (let inner = 0; inner < 3 * n + 10; inner++) {
        const idx = []; for (let j = 0; j < n; j++) if (pass[j]) idx.push(j);
        const s = solveSym(G, c, idx);
        let ok = true, alpha = 1;
        for (let q = 0; q < idx.length; q++) if (!(s[q] > 0)) { ok = false; const xi = x[idx[q]], a = xi / (xi - s[q]); if (a < alpha) alpha = a; }
        if (ok) { for (let q = 0; q < idx.length; q++) x[idx[q]] = s[q]; break; }
        for (let q = 0; q < idx.length; q++) { const j = idx[q]; x[j] += alpha * (s[q] - x[j]); if (x[j] < 1e-12) { x[j] = 0; pass[j] = 0; } }
      }
    }
    return Array.from(x);
  };

  // ---------- the spread-out Bragg peak ----------
  /* Pristine peaks for a spread-out peak whose flat part runs from range - mod to the deepest peak, with the distal
   * 90% depth at 'range'. opt: { range, mod, n (number of peaks), sigE (MeV), spreadPct (energy spread as % of E) }.
   * Returns the peak energies and table ranges, deepest first, and each pristine curve on a common depth grid. */
  P.sobpBasis = function (opt) {
    const o = opt || {}, n = Math.max(1, Math.round(o.n || Math.min(60, Math.max(8, Math.ceil(o.mod / 0.2))))), dz = o.dz || 0.05;
    const top0 = P.energyFor(o.range, 'water'), spr = e => (o.spreadPct ? e * o.spreadPct / 100 : (o.sigE || 0));
    // put the distal 90% of the deepest peak at the range asked for
    let Rtop = o.range;
    for (let it = 0; it < 3; it++) { const c = braggCurve(P.energyFor(Rtop, 'water'), spr(P.energyFor(Rtop, 'water'))); Rtop += o.range - c.r90; }
    const cTop = braggCurve(P.energyFor(Rtop, 'water'), spr(top0)), flatEnd = cTop.zPeak, flatStart = Math.max(0, o.range - o.mod);
    const span = Math.max(0, flatEnd - flatStart), step = n > 1 ? span / (n - 1) : 0;
    const nz = Math.ceil((o.range + 2.5) / dz), z = new Float64Array(nz), ranges = [], energies = [], curves = [];
    for (let i = 0; i < nz; i++) z[i] = (i + 0.5) * dz;
    // two more peaks, shallower than the flat part starts, so that its proximal end is as flat as the rest
    for (let k = 0; k < n + (n > 1 ? (o.ext === undefined ? 2 : o.ext) : 0); k++) {
      const R = Rtop - k * step;
      if (!(R > 0.3)) break;
      const E = P.energyFor(R, 'water'), c = braggCurve(E, spr(E)), col = new Float64Array(nz);
      for (let i = 0; i < nz; i++) col[i] = z[i] >= c.z[c.z.length - 1] ? 0 : z[i] <= c.z[0] ? c.d[0] : lerpAt(c.z, c.d, z[i]);
      ranges.push(R); energies.push(E); curves.push(col);
    }
    return { z: z, dz: dz, ranges: ranges, energies: energies, curves: curves, flatStart: flatStart, flatEnd: flatEnd, step: step, range: o.range, mod: o.mod };
  };
  // The dose of a weighted sum of the basis peaks, and what describes it.
  P.sobpSum = function (basis, weights) {
    const nz = basis.z.length, d = new Float64Array(nz);
    for (let k = 0; k < basis.curves.length; k++) { const wk = weights[k] || 0; if (wk) { const c = basis.curves[k]; for (let i = 0; i < nz; i++) d[i] += wk * c[i]; } }
    let mean = 0, cnt = 0, lo = Infinity, hi = -Infinity;
    for (let i = 0; i < nz; i++) if (basis.z[i] >= basis.flatStart && basis.z[i] <= basis.flatEnd) { mean += d[i]; cnt++; if (d[i] < lo) lo = d[i]; if (d[i] > hi) hi = d[i]; }
    mean = cnt ? mean / cnt : d[0];
    const lvl = s => { for (let i = nz - 1; i > 0; i--) if (d[i] < s * mean && d[i - 1] >= s * mean) return basis.z[i - 1] + (d[i - 1] - s * mean) / (d[i - 1] - d[i]) * basis.dz; return NaN; };
    let p90 = NaN;
    for (let i = 1; i < nz; i++) if (d[i] >= 0.9 * mean && d[i - 1] < 0.9 * mean) { p90 = basis.z[i - 1] + (0.9 * mean - d[i - 1]) / (d[i] - d[i - 1]) * basis.dz; break; }
    if (!isFinite(p90) && d[0] >= 0.9 * mean) p90 = 0;
    return { d: d, mean: mean, min: lo, max: hi, flatness: cnt ? Math.max(hi - mean, mean - lo) / mean : NaN, entrance: d[0] / mean, d90: lvl(0.9), d80: lvl(0.8), d20: lvl(0.2), d10: lvl(0.1), p90: p90 };
  };
  /* Weights of the pristine peaks that make the dose 1 over the flat part, by non-negative least squares.
   * Returns the basis, the weights (deepest peak first) and the description of the summed curve. */
  P.sobpWeights = function (opt) {
    const basis = opt.curves ? opt : P.sobpBasis(opt), rows = [];
    for (let i = 0; i < basis.z.length; i++) if (basis.z[i] >= basis.flatStart - 1e-9 && basis.z[i] <= basis.flatEnd + 1e-9) rows.push(i);
    if (!rows.length) rows.push(Math.min(basis.z.length - 1, Math.round(basis.flatEnd / basis.dz)));
    const cols = basis.curves.map(c => rows.map(i => c[i])), b = rows.map(() => 1);
    // a peak that has stopped before the flat part begins contributes nothing there; leave it out (weight 0)
    const nrm = cols.map(c => Math.sqrt(c.reduce((a, v) => a + v * v, 0))), top = Math.max.apply(null, nrm), use = [];
    nrm.forEach((v, k) => { if (v > 0.05 * top) use.push(k); });
    const sol = P.nnls(use.map(k => cols[k]), b), wts = basis.curves.map(() => 0);
    use.forEach((k, j) => { wts[k] = sol[j]; });
    const sum = P.sobpSum(basis, wts);
    return Object.assign({ basis: basis, weights: wts }, sum);
  };

  // ---------- dose-averaged LET ----------
  /* Dose-averaged LET (keV/um, unrestricted, primary particles only) against depth for the fast Bragg curve: the
   * residual range at each depth is spread as a Gaussian, and LET_d = <S^2> / <S> over that spread. The sum begins
   * where a proton just stops (or 4 sigma down) and its steps are fine there, where S changes fastest: within 0.4%
   * of a sum of 3000 steps. Below the bottom of the engine's table (1 MeV for protons) S is held at its value there. */
  P.letCurve = function (E, sigE, opt) {
    const o = opt || {}, io = ionOf(o.ion), c = braggCurve(E, sigE || 0, o), n = c.z.length, step = Math.max(1, Math.round(0.02 / c.dz)), z = [], let_ = [], track = [];
    const sig = Math.sqrt(c.sigStrag * c.sigStrag + c.sigSpread * c.sigSpread), scale = c.R / c.Rmean, nq = 64;
    for (let i = 0; i < n; i += step) {
      let s1 = 0, s2 = 0, f = 0;
      const lo = Math.max(-4, (c.z[i] - c.Rmean) / sig);
      for (let q = 0; q < nq && lo < 4; q++) {
        const t = (q + 0.5) / nq, u = lo + (4 - lo) * t * t, r = (c.Rmean + u * sig - c.z[i]) * scale;
        const g = t * Math.exp(-0.5 * u * u), S = P.stopping(P.energyFor(r, 'water', io), 'water', io);
        s1 += g * S; s2 += g * S * S; f += g;
      }
      z.push(c.z[i]); let_.push(s1 > 0 ? 0.1 * s2 / s1 : NaN); track.push(f > 0 ? 0.1 * s1 / f : NaN);
    }
    return { z: z, letD: let_, letT: track };
  };

  // ---------- Bethe's formula by hand, and mixtures (for the CT calibration) ----------
  // Stopping number L = ln(2 m c2 beta2 gamma2 / I) - beta2 for a proton of kinetic energy E; I in eV.
  P.betheL = function (E, IeV) { const g = 1 + E / IONS.p.M, bg2 = g * g - 1, b2 = bg2 / (g * g); return Math.log(2 * ME * 1e6 * bg2 / IeV) - b2; };
  /* A mixture of engine materials given as volume fractions: [[key, fraction], ...], optionally at a density scale.
   * Returns density, <Z/A>, electron density relative to water, the mean excitation energy by Bragg's additivity
   * rule (ln I weighted by electrons), the stopping power relative to water from Bethe's formula at energy E, and
   * the linear attenuation coefficient at a photon energy (keV) from the engine's NIST tables. */
  P.mixture = function (parts, E, keV, densityScale) {
    const w = M('water'), ds = densityScale || 1;
    let rho = 0, ne = 0, lnI = 0, mu = 0;
    for (const p of parts) {
      const m = M(p[0]), mass = p[1] * m.rho;
      rho += mass; ne += mass * m.zOverA; lnI += mass * m.zOverA * Math.log(m.I); mu += mass * m.muRho((keV || 70) / 1000);
    }
    const I = Math.exp(lnI / ne), eRel = ne * ds / (w.rho * w.zOverA);
    return { rho: rho * ds, zOverA: ne / rho, eRel: eRel, I: I, rsp: eRel * P.betheL(E || 100, I) / P.betheL(E || 100, w.I), mu: mu * ds, hu: 1000 * (mu * ds / (w.rho * w.muRho((keV || 70) / 1000)) - 1) };
  };

  // ---------- the engine's Monte Carlo, in slices ----------
  /* A broad proton beam on water with optional slabs across it: { E, sigE (MeV), h (cell, cm), slabs: [[key, from,
   * to], ...], tune (bool: set the source energy so the grid reproduces the table range), len (cm), seed }.
   * job.step(ms) runs for about that long; job.run(n) runs n histories; job.result() gives depth, dose per unit
   * fluence to the medium (MeV cm2/g), its standard error from ten groups of histories, and the numbers read off
   * the curve with their standard errors. */
  P.mcJob = function (spec) {
    const B = BL.B, o = Object.assign({ E: 150, sigE: 0, h: 0.1, slabs: [], tune: false, groups: 10, batch: 100 }, spec);
    const hh = o.h, ny = 4, path = o.slabs.slice().sort((a, b) => a[1] - b[1]);
    const Erun = o.tune ? P.tuneEnergy(o.E, hh) : o.E;
    // where the beam stops, to size the world
    const stack = []; let at = 0;
    for (const s of path) { if (s[1] > at) stack.push(['water', s[1] - at]); stack.push([s[0], s[2] - s[1]]); at = s[2]; }
    const stop = P.rangeThrough(Math.min(329, o.E + 4 * o.sigE), stack).depth, len = o.len || Math.min(120, stop * 1.07 + 1.2);
    const nx = Math.ceil(len / hh), W = B.createWorld(nx, ny, hh, {}), wid = M('water').index;
    W.mirrorY = true; W.mat.fill(wid);
    const rho = new Float64Array(nx).fill(1);
    for (const s of path) { const m = M(s[0]), a = Math.max(0, Math.round(s[1] / hh)), b = Math.min(nx, Math.round(s[2] / hh)); for (let ix = a; ix < b; ix++) { rho[ix] = m.rho; for (let iy = 0; iy < ny; iy++) W.mat[iy * nx + ix] = m.index; } }
    if (o.seed !== undefined) B.seed(o.seed);
    const beam = { q: 2, E: Erun, x: 1e-6, y: ny * hh / 2, width: ny * hh, angle: 0 };
    const G = o.groups, grp = [], gn = new Float64Array(G), prev = new Float64Array(nx), cur = new Float64Array(nx);
    for (let g = 0; g < G; g++) grp.push(new Float64Array(nx));
    let nb = 0;
    const job = { W: W, spec: o, Erun: Erun, n: 0, nx: nx, h: hh, len: len };
    function batch() {
      if (o.sigE > 0) { for (let i = 0; i < o.batch; i++) { beam.E = Math.max(1.5, Erun + o.sigE * gaussFrom(B.rand)); B.run(W, beam, 1); } }
      else B.run(W, beam, o.batch);
      const g = nb % G, a = grp[g];
      for (let ix = 0; ix < nx; ix++) { let e = 0; for (let iy = 0; iy < ny; iy++) e += W.edep[iy * nx + ix]; cur[ix] = e; a[ix] += e - prev[ix]; prev[ix] = e; }
      gn[g] += o.batch; nb++; job.n += o.batch;
    }
    job.run = function (n) { const end = job.n + n; while (job.n < end) batch(); return job; };
    job.step = function (ms, target) { const t0 = performance.now(); do { batch(); } while (performance.now() - t0 < ms && job.n < (target || Infinity)); return job; };
    job.result = function () {
      const z = new Float64Array(nx), d = new Float64Array(nx), err = new Float64Array(nx), used = [];
      for (let g = 0; g < G; g++) if (gn[g] > 0) used.push(g);
      const per = used.map(g => { const a = new Float64Array(nx); for (let ix = 0; ix < nx; ix++) a[ix] = grp[g][ix] / (gn[g] * hh * rho[ix]); return a; });
      for (let ix = 0; ix < nx; ix++) {
        z[ix] = (ix + 0.5) * hh;
        let s = 0, s2 = 0;
        for (const a of per) { s += a[ix]; s2 += a[ix] * a[ix]; }
        const k = per.length, mean = k ? s / k : 0;
        d[ix] = job.n ? prev[ix] / (job.n * hh * rho[ix]) : 0;
        err[ix] = k > 1 ? Math.sqrt(Math.max(0, s2 / k - mean * mean) / (k - 1)) : NaN;
      }
      const m = P.metrics(z, d), se = {};
      if (per.length > 2) {
        const ms = per.map(a => P.metrics(z, a));
        for (const key of ['zPeak', 'r90', 'r80', 'r50', 'r20', 'ratio', 'falloff', 'width80', 'peak']) {
          const v = ms.map(x => x[key]).filter(isFinite), k = v.length;
          if (k > 2) { const mean = v.reduce((p, q) => p + q, 0) / k; se[key] = Math.sqrt(v.reduce((p, q) => p + (q - mean) * (q - mean), 0) / (k - 1) / k); } else se[key] = NaN;
        }
      }
      return { z: z, d: d, err: err, n: job.n, m: m, se: se, Erun: Erun, h: hh, nuclear: W.eIn ? W.nuc / W.eIn : 0, groups: per.length };
    };
    return job;
  };
  /* A pencil beam in water followed by the engine, for the lateral spread: { E, h, n, seed }. Returns the standard
   * deviation of the dose across the beam at each depth asked for, from the core of the profile (within 2.5 sigma,
   * so that the wide tail from nuclear secondaries does not inflate it). */
  P.mcSpread = function (spec) {
    const B = BL.B, o = Object.assign({ E: 150, h: 0.1, n: 20000, half: 4 }, spec), hh = o.h, R = P.rangeOf(o.E, 'water');
    const nx = Math.ceil((R * 1.05 + 0.5) / hh), ny = 2 * Math.ceil(o.half / hh), W = B.createWorld(nx, ny, hh, {});
    W.mat.fill(M('water').index);
    if (o.seed !== undefined) B.seed(o.seed);
    B.run(W, { q: 2, E: o.E, x: 1e-6, y: ny * hh / 2, width: 0, angle: 0 }, o.n);
    const out = [];
    for (const depth of o.depths || [0.25 * R, 0.5 * R, 0.75 * R, 0.9 * R, 0.97 * R]) {
      const ix = Math.min(nx - 1, Math.round(depth / hh - 0.5)), p = new Float64Array(ny);
      for (let iy = 0; iy < ny; iy++) for (let k = -1; k <= 1; k++) if (ix + k >= 0 && ix + k < nx) p[iy] += W.edep[iy * nx + ix + k];
      let sg = o.half / 2;
      for (let it = 0; it < 12; it++) {
        let s0 = 0, s2 = 0;
        for (let iy = 0; iy < ny; iy++) { const y = (iy + 0.5) * hh - ny * hh / 2; if (Math.abs(y) <= 2.5 * sg) { s0 += p[iy]; s2 += p[iy] * y * y; } }
        const v = s0 > 0 ? Math.sqrt(s2 / s0) / 0.9213 : NaN;                 // a Gaussian cut at 2.5 sigma has 0.9213 of its width
        if (!isFinite(v) || Math.abs(v - sg) < 1e-4) { sg = v; break; }
        sg = v;
      }
      out.push({ depth: (ix + 0.5) * hh, sig: Math.sqrt(Math.max(0, sg * sg - hh * hh / 12)) });
    }
    return out;
  };


  // ---------- beam optics and delivery ----------
  const bgam = E => { const g = 1 + E / IONS.p.M; return Math.sqrt(g * g - 1); };            // beta gamma of a proton
  /* Spot size (one standard deviation, cm) of a scanned pencil beam. In vacuum the normalised emittance is fixed, so
   * the geometric emittance, and with fixed focusing the spot, scale as 1 / sqrt(beta gamma): sigma = sigRef sqrt(bg(Eref) /
   * bg(E)). Scattering in the air path of length L (cm) adds Highland's angle times L / sqrt(3) in quadrature. */
  P.spotSigmaVac = (E, sigRef, Eref) => sigRef * Math.sqrt(bgam(Eref || 150) / bgam(E));
  P.airSpread = function (E, L) {
    if (!(L > 0)) return { theta: 0, sig: 0 };
    const th = P.highland(E, L / M('air').x0cm);
    return { theta: th, sig: th * L / Math.sqrt(3) };
  };
  P.spotSigmaAir = function (E, sigRef, L, Eref) { const v = P.spotSigmaVac(E, sigRef, Eref), a = P.airSpread(E, L); return Math.sqrt(v * v + a.sig * a.sig); };
  /* Width (cm, one plane) of a pencil beam in water at depth z, starting as a parallel beam of width sig0 at the
   * patient surface, optionally after a range shifter [material, thickness cm] a gap g (cm) above the surface.
   * The moments of angle and position (a0, a1, a2) pass through the shifter, the air gap and the water together.
   * Returns { z, sig, E (energy entering the water), R (range in water, cm), wet (shifter, cm) }. */
  P.pencil = function (E0, opt) {
    const o = opt || {}, g = o.gap || 0, sh = o.shifter;
    let A0 = 0, A1 = 0, A2 = Math.pow(o.sig0 || 0, 2), E = E0, wet = 0;
    if (sh && sh[1] > 0) {
      const s = P.scatterSlab(sh[0], sh[1], E0);
      if (s.stops) return null;
      A2 += s.a2; A1 = s.a1; A0 = s.a0; E = s.Eout; wet = P.wet(sh[0], sh[1], E0);
      if (g > 0) {
        const th = P.highland(E, g / M('air').x0cm), T = th * th / g;
        A2 += 2 * A1 * g + A0 * g * g + T * g * g * g / 3; A1 += A0 * g + T * g * g / 2; A0 += T * g;
      }
    }
    const c = P.spreadCurve(E, 'water', { n: o.n || 120 }), sig = new Float64Array(c.z.length);
    for (let i = 0; i < sig.length; i++) sig[i] = Math.sqrt(A2 + 2 * A1 * c.z[i] + A0 * c.z[i] * c.z[i] + c.sig[i] * c.sig[i]);
    return { z: c.z, sig: sig, E: E, R: c.R, wet: wet };
  };
  /* Passive scattering: the aperture edge is blurred by the finite size of the (virtual) source, seen from the point in
   * the patient, and by scattering in the patient. src: source sigma (cm); La: source to aperture (cm); gap: aperture to
   * surface (cm). Returns the width of the edge response at depth z (cm). */
  P.passiveSigma = function (E, z, opt) {
    const o = opt || {}, c = P.spreadCurve(E, 'water', { n: 120 }), sw = lerpAt(c.z, c.sig, clamp(z, 0, c.R)), geo = (o.src || 0) * ((o.gap || 0) + z) / (o.La || 200);
    return Math.sqrt(sw * sw + geo * geo);
  };
  P.penumbra = sig => 2 * 0.8416212 * sig;            // 80% to 20% of a Gaussian-blurred edge (in the same units as sig)
  /* The lateral dose of a line of Gaussian spots, sigma sig, spacing s: the ripple (max - min) / mean on a line, and on
   * a square grid, where the two directions multiply. */
  P.ripple = function (sig, s) {
    let mx = -Infinity, mn = Infinity, mean = 0, n = 200;
    for (let i = 0; i < n; i++) {
      const x = s * i / n; let f = 0;
      for (let k = -8; k <= 8; k++) { const u = (x - k * s) / sig; f += Math.exp(-0.5 * u * u); }
      mean += f / n; if (f > mx) mx = f; if (f < mn) mn = f;
    }
    return { line: (mx - mn) / mean, grid: (mx * mx - mn * mn) / (mean * mean), mx: mx, mn: mn };
  };
  // Largest spacing (in units of sigma) that keeps the ripple on a line below 'tol'; found by bisection.
  P.spacingFor = function (tol) { let a = 0.5, b = 4; for (let i = 0; i < 40; i++) { const m = 0.5 * (a + b); if (P.ripple(1, m).line < tol) a = m; else b = m; } return a; };
  /* Compensator for a sloping distal edge. D: depths (cm) of the distal edge of the target at lateral positions xs;
   * Rb: range in water of the beam without compensator; key: the compensator material; E: beam energy; r: smearing
   * radius (cm). The compensator must remove Rb - D(x) of water-equivalent thickness; the smeared design uses the
   * smallest requirement within r of x, so the target stays covered if the compensator is r out of place. */
  P.compensator = function (xs, D, Rb, key, E, r) {
    const n = xs.length, need = D.map(d => Math.max(0, Rb - d)), sm = new Float64Array(n), t = new Float64Array(n), ts = new Float64Array(n);
    for (let i = 0; i < n; i++) { let v = Infinity; for (let j = 0; j < n; j++) if (Math.abs(xs[j] - xs[i]) <= r + 1e-9 && need[j] < v) v = need[j]; sm[i] = v; }
    const thick = w => { if (!(w > 0)) return 0; let lo = 0, hi = P.rangeOf(E, key) * 0.999; for (let k = 0; k < 40; k++) { const m = 0.5 * (lo + hi); if (P.wet(key, m, E) < w) lo = m; else hi = m; } return 0.5 * (lo + hi); };
    for (let i = 0; i < n; i++) { t[i] = thick(need[i]); ts[i] = thick(sm[i]); }
    return { need: need, needSmeared: Array.from(sm), t: Array.from(t), tSmeared: Array.from(ts), overshoot: need.map((v, i) => v - sm[i]) };
  };

  // ---------- range uncertainty and robustness ----------
  // Range uncertainty (cm) from a percentage of the range and a fixed term in mm.
  P.rangeUnc = (R, pct, fixedMm) => R * pct / 100 + fixedMm / 10;
  /* One-dimensional robustness picture along the beam: a spread-out peak that covers [z1, z2] (modulation z2 - z1,
   * range z2 + margin... see below) and an organ at depth zo to the far side. The dose at depth z in the scenario with
   * range error e (cm) is the nominal curve moved by e. Returns the nominal curve and the scenarios. */
  P.robustDepth = function (opt) {
    const o = opt || {}, tz2 = o.z2, mod = o.mod, margin = o.margin || 0, range = tz2 + margin;
    const w = P.sobpWeights({ range: range, mod: mod + margin, spreadPct: o.spreadPct || 0 }), b = w.basis;
    const mean = w.mean, f = (z, e) => { const q = z - e; if (q < 0) return w.d[0] / mean; if (q >= b.z[b.z.length - 1]) return 0; return lerpAt(b.z, w.d, q) / mean; };
    return { f: f, z: b.z, w: w, range: range, mean: mean };
  };

  // ---------- CT numbers and stopping power ----------
  /* Points of the calibration (a CT number and a relative stopping power) for the engine's materials, at proton
   * energy E and photon energy keV (a single effective energy stands in for a scanner spectrum). */
  P.ctPoint = function (key, E, keV, densityScale) { const r = P.mixture([[key, 1]], E || 100, keV || 70, densityScale || 1); return { key: key, hu: r.hu, rsp: r.rsp, rho: r.rho, I: r.I, eRel: r.eRel }; };
  // Piecewise-linear calibration through points [[hu, rsp], ...] (sorted); linear extrapolation at the ends.
  P.calibration = function (pts) {
    const p = pts.slice().sort((a, b) => a[0] - b[0]);
    return hu => {
      if (p.length < 2) return p.length ? p[0][1] : NaN;
      let i = 0; while (i < p.length - 2 && hu > p[i + 1][0]) i++;
      const a = p[i], c = p[i + 1];
      return a[1] + (hu - a[0]) / (c[0] - a[0] || 1) * (c[1] - a[1]);
    };
  };


  // =====================================================================================================================
  // The page
  // =====================================================================================================================
  const TABS = [['range', 'Range and energy'], ['bragg', 'Bragg peak'], ['tracks', 'Tracks in 3D'], ['sobp', 'Spread-out peak'], ['delivery', 'Delivery'], ['robust', 'Uncertainty'],
    ['biology', 'LET and RBE'], ['ct', 'CT to stopping power'], ['ions', 'Heavier ions'], ['dosimetry', 'Reference dosimetry']];
  const topicName = id => (TABS.find(t => t[0] === id) || ['', ''])[1];
  const PRESETS = [
    { id: 'range', title: 'Range and energy in water and slabs', short: 'Range and energy', tab: 'range', patch: {} },
    { id: 'bragg', title: 'A pristine Bragg peak from the Monte Carlo', short: 'Pristine Bragg peak', tab: 'bragg', patch: { autorun: true } },
    { id: 'sobp', title: 'Build a spread-out Bragg peak', short: 'Spread-out peak', tab: 'sobp', patch: { sMode: 'fit' } },
    { id: 'scattering', title: 'Passive scattering: aperture, wheel, compensator', short: 'Passive scattering', tab: 'delivery', patch: { dMode: 'passive' } },
    { id: 'scanning', title: 'Pencil beam scanning: spots, layers, range shifter', short: 'Pencil beam scanning', tab: 'delivery', patch: { dMode: 'scanning' } },
    { id: 'robust', title: 'Range error and set-up shift next to an organ', short: 'Range error and shift', tab: 'robust', patch: {} },
    { id: 'let', title: 'LET and RBE along the peak', short: 'LET and RBE', tab: 'biology', patch: {} },
    { id: 'hu', title: 'CT number to stopping power calibration', short: 'CT calibration', tab: 'ct', patch: {} },
    { id: 'carbon', title: 'Carbon ions compared with protons', short: 'Carbon and protons', tab: 'ions', patch: {} },
  ];
  // the address of a topic: that of its set-up (delivery has two, one a technique), else the topic's own id
  const routeOf = (tab, S) => (tab === 'delivery' ? (S.dMode === 'scanning' ? 'scanning' : 'scattering') : (PRESETS.find(p => p.tab === tab) || { id: tab }).id);
  // the values a topic's set-up fixes, by their names in S: a change of one of them is a change of that set-up
  const VALUES = {
    range: ['E', 'mat', 'th', 'depth', 'fitLo', 'fitHi'], bragg: ['bE', 'bSpread', 'bN'], tracks: [], sobp: ['sRange', 'sMod', 'sSpread', 'sMode', 'sPeaks', 'sW'],
    delivery: ['dMode', 'dE', 'pSrc', 'pLa', 'pGap', 'sigRef', 'scanL', 'shMat', 'shT', 'shGap', 'spacing', 'layerDz', 'tR', 'slope', 'smear', 'compMat'],
    robust: ['rZ2', 'rMod', 'rMargin', 'rGap', 'rPct', 'rFix', 'rShift', 'rLat'], biology: ['lRange', 'lMod', 'lA'], ct: ['cE', 'cKeV', 'cPath', 'cUse', 'cErr'], ions: ['iR'], dosimetry: ['sRange', 'sMod'],
  };
  BL.addSection('physics', 'particles', 'Proton and ion lab', 60);
  BL.addPresets('particles', PRESETS.map(p => ({ id: p.id, title: p.title, short: p.short, group: topicName(p.tab) })));

  const DEFAULTS = {
    tab: 'range',
    // range
    E: 150, mat: 'bone', th: 2, depth: 20, fitLo: 10, fitHi: 250,
    // bragg
    bE: 150, bSpread: 0, bN: 20000, autorun: false,
    // tracks
    tK: 'p', tEp: 150, tEe: 12, tEg: 6, tN: 40, tRelief: true,
    // sobp; sW: the weights set by hand (one a peak), null while they follow the least squares fit
    sRange: 12, sMod: 5, sSpread: 0, sMode: 'fit', sPeaks: 12, sW: null,
    // delivery
    dMode: 'passive', dE: 150, pSrc: 0.4, pLa: 250, pGap: 10, sigRef: 0.4, scanL: 40, shMat: 'pmma', shT: 4, shGap: 10, spacing: 0.5, layerDz: 0.5, tR: 3, slope: 0.4, smear: 0.5, compMat: 'pmma',
    // robust
    rZ2: 12, rMod: 4, rMargin: 0.5, rGap: 0.5, rPct: 3.5, rFix: 1, rShift: 3, rLat: 0.5,
    // biology
    lE: 150, lRange: 12, lMod: 5, lA: 0.04,
    // ct
    cE: 150, cKeV: 70, cPath: 15, cUse: { lung: true, plastic: true, water: true, pmma: false, graphite: true, bone: true, aluminium: false }, cErr: 1,
    // ions
    iR: 15,
  };
  const S0 = (() => { const s = BL.store.get('particles', null); return s && typeof s === 'object' ? s : {}; })();

  const U = () => BL.ui;
  const num = (id, label, S, key, o, onChange) => U().number({ id: id, label: label, unit: o.unit, min: o.min, max: o.max, step: o.step || 1, value: S[key], onChange: v => { S[key] = v; onChange(); } });
  const sel = (id, label, S, key, items, onChange) => U().select({ id: id, label: label, items: items, value: S[key], onChange: v => { S[key] = isNaN(+v) || v === '' ? v : +v; onChange(); } });
  const f1 = (v, d) => (isFinite(v) ? fmt.fix(v, d === undefined ? 2 : d) : '–');
  const mm = (cm, d) => (isFinite(cm) ? fmt.fix(cm * 10, d === undefined ? 1 : d) : '–');
  const prose = html => h('p', { class: 'small', html: html });
  const matItems = () => P.materials().map(k => [k, P.matName(k)]);
  const NB = '\u00a0';
  const withUnit = (v, u) => v + (u && v !== '–' ? NB + u : '');
  // A table of numbers on paper, made once and patched in place: set([[quantity, value, unit], ...]). id names its box.
  function numbers(id, caption) {
    const T = U().table({ id: id + '-tbl', caption: caption, columns: [{ key: 'q', label: 'Quantity', rowHeader: true }, { key: 'v', label: 'Value', num: true }], rows: [] });
    const el = h('div', { id: id }, T);
    el.set = rows => { T.setRows(rows.map((r, i) => ({ key: 'r' + i, q: r[0], v: withUnit(r[1], r[2]) }))); return el; };
    return el;
  }
  // The read-outs of a topic: its tiles are made once and then updated in place. list: [[id, label, unit], ...]; the first is the lead.
  function readouts(ctx, list) {
    const T = {};
    for (const [id, label, unit] of list) T[id] = U().tile({ id: 'pt-' + id, label: label, unit: unit || '' });
    ctx.wb.strip.set(list.map(x => T[x[0]]), { lead: 0 });
    return (id, value, sub, p) => { T[id].update(Object.assign({ value: value, sub: sub || '' }, p || {})); };
  }
  // The words of the status line, with an id that tests and tutorials read
  function statusLine(ctx, id, text) { const el = h('span', { id: id, text: text || '' }); ctx.wb.status(el); return el; }
  // A button that starts a run and, while it runs, stops it
  function runFace(b, on, label) {
    b.setLabel(on ? 'Stop' : label);
    const was = b.querySelector('svg'), now = U().icon(on ? 'stop' : 'play', { size: b.classList.contains('small') ? 16 : 18 });
    if (was) { b.insertBefore(now, was); was.remove(); }
  }

  // What the trainee had on this page, by history entry: going back puts the values and the finished runs back
  const KEPT = new Map();
  const entryNo = () => { try { const s = history.state; return s && s.bl !== undefined ? String(s.bl) : ''; } catch (e) { return ''; } };

  let current = null;
  BL.views.particles = {
    enter(root, arg) {
      const ux = U(), live = { charts: [], raf: 0, run: null, alive: true, own: null, runs: {}, entry: entryNo() };
      const pre = PRESETS.find(p => p.id === arg), known = !!pre || TABS.some(t => t[0] === arg);
      BL.addStyle('pt', CSS);
      // the set-up shown: it follows the topic, so that a stored run, "changed" and Reset belong to the topic on the stage
      const presets = { view: 'particles', current: pre ? pre.id : null, state: () => {
        const s = live.S;
        if (!s) return '';
        // Remember manual weights for the next edit, but they have no effect on a fitted curve.
        const keys = s.tab === 'sobp' && s.sMode !== 'manual' ? VALUES.sobp.filter(k => k !== 'sW' && k !== 'sPeaks') : VALUES[s.tab];
        return s.tab + JSON.stringify(keys.map(k => s[k]));
      } };
      const wb = ux.workbench({ id: 'pt', section: 'particles', eyebrow: 'Physics lab', title: 'Proton and ion lab', stage: 'screen', stageTitle: 'Picture',
        purpose: 'Range, Bragg peaks, spread-out peaks, delivery, range uncertainty, LET, CT calibration and heavier ions, built on this program’s own proton tables and Monte Carlo.',
        presets: presets,
        limits: LIMITS.range, aboutMore: 'How the numbers are made, and what is left out',
        about: [h('p', { text: 'Stopping power and range come from the engine’s proton tables (Bethe’s formula). Bragg peaks are the engine’s Monte Carlo, run in slices, with the uncertainty from groups of histories; the fast curve is built from the same tables, a nuclear model and a Gaussian range spread, and is not fitted to the Monte Carlo. Multiple scattering is Highland’s formula, integrated along the path with Fermi–Eyges theory.' }),
          h('p', { text: 'Nothing here is a clinical beam model. Clinical ranges, margins and RBE come from the institution’s own commissioning and protocols.' })] });
      BL.calmL2.setup(wb, { fold: true });
      live.wb = wb;

      // the values: the defaults and the set-up when it is picked or first opened, the trainee's own on going back
      let fresh = false;
      wb.setup(arg, () => { fresh = true; });
      const was = fresh ? null : KEPT.get(live.entry), S = Object.assign({}, DEFAULTS, S0, pre ? pre.patch : null, was ? was.S : null);
      if (!fresh) S.autorun = false;
      if (was) live.runs = was.runs;
      S.cUse = Object.assign({}, DEFAULTS.cUse, S.cUse || {});
      if (pre) S.tab = pre.tab; else if (known) S.tab = arg;              // a topic by its id (#particles-tracks), without being a set-up
      if (!TABS.some(t => t[0] === S.tab)) S.tab = 'range';
      live.S = S;
      const save = () => { try { BL.store.set('particles', { tab: S.tab }); } catch (e) { /* storage may be unavailable */ } };

      root.appendChild(wb.root);
      wb.topics(ux.tabs({ id: 'pt-tab', label: 'Topics of the lab', items: TABS.map(t => [t[0], t[1]]), value: S.tab, panel: wb.root.querySelector('.wb-body'), onChange: v => { show(v); address(); } }));
      // the address, the crumb and the switcher follow the topic; the page is not entered again
      function address() {
        const r = routeOf(S.tab, S), p = PRESETS.find(x => x.id === r);
        BL.link('particles-' + r, p ? '' : topicName(S.tab));
        presets.current = p ? p.id : null; wb.chips.setCurrent(presets.current);
        // a change is measured from what the topic showed when its row opened it. The name keeps this apart from a set-up that is picked
        if (p) wb.setup('topic-' + p.id, () => {});
        const I = ux.workbenchNow && ux.workbenchNow(); if (I && I.wb === wb && I.snapNow) I.snapNow();
      }

      const ctx = { S: S, live: live, wb: wb, address: address };
      ctx.mkChart = (box, aspect, maxH, opt) => { const c = new BL.Chart(box, Object.assign({ aspect: aspect || 0.5, maxH: maxH || 340, minH: 180 }, opt || {})); live.charts.push(c); return c; };
      ctx.card = (title, kids, o) => ux.panel(title, kids, o || {});
      ctx.rail = (title, kids, o) => { wb.rail.appendChild(ux.group(title, kids, o)); };
      ctx.tiles = el => { wb.tiles.appendChild(el); };
      ctx.stage = el => { wb.stage.appendChild(el); };
      ctx.toolbar = el => wb.own(el);
      // what the stage shows, named in its toolbar and for speech
      ctx.name = text => {
        const l = wb.toolbar.querySelector('.wb-toolbar-label'); if (l) l.textContent = text;
        wb.toolbar.setAttribute('aria-label', text + ' tools'); wb.stageEl.setAttribute('aria-label', text);
      };
      // One run at a time, in slices of 12 ms a frame behind the run line of the stage. It goes on while motion is paused (it is a
      // computation) and rests while the page is hidden (no frames come). o: { job, n, label, tick(job), end(), halted(word), done(result) ->
      // the sentence said }. A run that changes nothing on the stage (aside: true) leaves the stage's lamp and run line alone.
      ctx.run = o => {
        ctx.stop();
        live.run = o;
        if (o.aside) ux.announce(o.label + ' started'); else wb.busy(true, { label: o.label, stop: true, value: 0, max: o.n });
        const step = () => {
          live.raf = 0;
          if (!live.alive || live.run !== o) return;
          let said = '';
          try {
            o.job.step(12, o.n); if (!o.aside) wb.busy(true, { value: Math.min(o.job.n, o.n), max: o.n });
            if (o.tick) o.tick(o.job);
            if (o.job.n < o.n) { live.raf = requestAnimationFrame(step); return; }
            said = o.done(o.job.result());
          } catch (e) { console.error(e); ctx.stop('The run ended with an error'); return; }      // the stage never stays busy
          live.run = null; o.end();
          if (o.aside) ux.announce(said); else wb.busy(false, { say: said });
        };
        live.raf = requestAnimationFrame(step);
      };
      // word: what the status says of the run ('Stopped' after a press on Stop); without it the topic is left and nothing is said
      ctx.stop = word => {
        if (live.raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(live.raf);
        live.raf = 0; if (live.job) live.job = null;
        const o = live.run; live.run = null;
        if (!o) return false;
        o.end(); if (word) o.halted(word);
        if (!o.aside) wb.busy(false, { done: false }); else if (word) ux.announce(word + '.');
        return true;
      };
      // panes: a chart among them has its chart named, and Trace reads the chart in view: the one last clicked or focused, else the
      // one chosen on the switch, else the first. It goes while only a picture without a curve shows.
      ctx.panes = (list, po) => {
        let traced = null, used = null;      // used: { k, at }, the chart last clicked or focused and where the switch stood then
        const P = wb.panes(list.map(p => Object.assign({}, p, { onShow: () => follow() })), po);
        function follow() {
          const sw = BL.$('pt-pane-switch'), at = sw ? +sw.value : 0, seen = i => !!(list[i] && list[i].chart && !P.panes[i].hidden);
          const i = used && used.at === at && seen(used.k) ? used.k : seen(at) ? at : list.findIndex((p, k) => seen(k)), c = i < 0 ? null : list[i].chart;
          if (c === traced) return;
          traced = c; wb.trace(null); if (c) wb.trace({ chart: c });
        }
        // an open trace moves to another chart on a click there; the Tab key passes over a chart on its way to the trace's own bar and leaves it
        const use = (k, click) => {
          const sw = BL.$('pt-pane-switch'), T = BL.trace && BL.trace.now ? BL.trace.now() : null, open = !!(T && T.open);
          used = { k: k, at: sw ? +sw.value : 0 };
          if (open && !click) return;
          const was = traced; follow();
          if (open && traced !== was) { const N = BL.trace.now(); if (N) N.openIt(); }
        };
        // two of three panes: a press on the switch can choose the other of the two in view, which brings no pane into view
        const chosen = BL.$('pt-pane-switch'); if (chosen) for (const e of ['click', 'keydown']) chosen.addEventListener(e, () => follow());
        list.forEach((p, k) => {
          if (!p.chart) return;
          const cv = p.chart.canvas;
          cv.addEventListener('focus', () => use(k)); cv.addEventListener('keydown', () => use(k)); cv.addEventListener('click', () => use(k, true));
        });
        try {
          const m = new MutationObserver(follow);
          for (const e of P.panes) m.observe(e, { attributes: true, attributeFilter: ['hidden'] });
          live.charts.push({ destroy: () => m.disconnect() });
        } catch (e) { /* onShow then tells of a pane that comes into view */ }
        follow();
      };
      function show(tab) {
        // a control that builds its topic again (a mode, a technique) keeps the focus
        const a = document.activeElement, fid = a && a.id && wb.root.contains(a) ? a.id : '';
        ctx.stop();
        for (const c of live.charts) c.destroy();
        live.charts = [];
        S.tab = tab; save();
        wb.clearOwn(); wb.primary(null); wb.trace(null); wb.panes(null); wb.strip.clear(); wb.words(null); wb.predictSlot(null); wb.status(null);
        BL.clear(wb.rail); BL.clear(wb.stage); BL.clear(wb.panels);
        for (const f of Array.from(wb.stageEl.querySelectorAll('.wb-stage-foot'))) f.remove();      // a topic's own line under the picture goes with it
        const l = BL.$('pt-limits'); if (l) l.textContent = LIMITS[tab];
        ctx.name(topicName(tab));
        wb.panels.appendChild(tab === 'tracks' ? tracksPage(ctx) : BUILD[tab](ctx));
        if (fid && a.isConnected === false) { const b = BL.$(fid); if (b) { try { b.focus({ preventScroll: true }); } catch (e) { /* the focus is a nicety */ } } }
      }
      live.show = show;
      show(S.tab);
      if (!pre && known) BL.setTitle(topicName(S.tab));
      if (arg && !known && BL.unknownArg) BL.unknownArg('particles', arg);
      current = live;
    },
    leave() {
      const l = current;
      if (!l) return;
      l.alive = false;
      if (l.raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(l.raf);
      l.raf = 0; l.run = null;
      for (const c of l.charts) { try { c.destroy(); } catch (e) { /* already gone */ } }
      l.charts = []; current = null;
      l.wb.panes(null);      // the panes listen to the page: that ends with them
      if (l.entry) { KEPT.delete(l.entry); KEPT.set(l.entry, { S: l.S, runs: l.runs }); if (KEPT.size > 12) KEPT.delete(KEPT.keys().next().value); }
    },
  };
  const CSS = [
    // the 3D tracks: the picture is as wide as the stage's height allows, and its read-outs are a strip inside the strip
    '.pt-tr-stage{max-width:max(464px,calc((var(--stage-h) - 42px)/.56));margin-inline:auto}',
    '.wb-tiles>#pt-tr-tiles{flex:1 1 100%}',
    // on a phone the colour key of the tracks stands with the analysis, so that the picture and the lead read-out share the first view
    '#pt-stage .wb-stage-foot{font-family:var(--font-b);font-size:var(--t-xs)}',
    '#view:not([data-tier="compact"]) .pt-tr-key{display:none}',
    '#view[data-tier="compact"] #pt-stage .wb-stage-foot{display:none}',
    // forced colours: the canvas keeps its dark ground, so the pane around it keeps the same one down to its caption
    '@media (forced-colors:active){#pt-pane-map .wb-pane-box{forced-color-adjust:none;background:var(--screen)}}',
    // the weights of the peaks, in the dock
    '.pt-w{display:grid;grid-template-columns:7ch minmax(0,1fr);align-items:center;gap:var(--sp-2);min-height:var(--hit)}',
    '.pt-w .k{font:var(--w-num) var(--t-xs)/var(--lh-head) var(--font-m);color:var(--ink-2)}',
  ].join('\n');

  P.addOwn = r => (current && current.addOwn ? (current.addOwn(r), true) : false);      // hand a table to the open Bragg page (used by the tests)

  // ---- shared pieces ----
  const LIMITS = {
    range: 'Limits: the tables are Bethe’s formula with no shell, Barkas or Bloch corrections and a continuous slowing-down range, so absolute ranges are a little different from published water tables. Use the lab for relative effects (shifts, scalings), and measured data for absolute ranges.',
    bragg: 'Limits: the engine follows protons on a 2D grid with Highland scattering, Bohr straggling and a simple nuclear model (one secondary proton, the rest of the energy booked as neutrons and gammas that are not followed). The curves are a teaching model, not a commissioned beam model, and neutron dose is not computed.',
    tracks: 'Limits: the engine moves each particle in three dimensions but keeps its position only in the plane of the bench, because its geometry is the same along the third axis; so the tracks are drawn in that plane, and the height of the relief is the energy the particles left in each cell, not a third dimension of the tracks. The replay shows the tracks in the order the engine followed them, not in real time. Protons: no neutrons or gammas are followed; electrons and photons: no fluorescence, and Rayleigh scattering counts as absorption.',
    sobp: 'Limits: the pristine peaks are the fast curve of the topic Bragg peak, not a clinical beam model. Real modulators and scanned layers differ in detail; the principle (weights fall steeply with depth, and the entrance dose rises) is general.',
    delivery: 'Limits: the beam optics here are simple (a Gaussian spot, parallel at the patient surface, no halo) and the passive-scattering geometry is one thin aperture. The spot size scaling with energy is derived from a constant emittance, not taken from a machine. Real systems have nuclear halos and large-angle tails that these curves leave out.',
    robust: 'Limits: a one-dimensional picture along the beam and one across the field edge. Real robust evaluation uses the full three-dimensional dose in every scenario. The percentage-plus-millimetres recipe is set by each institution; the defaults are typical, not a recommendation.',
    biology: 'Limits: LET here is the unrestricted stopping power of primary protons (secondaries and track-end effects are not included). The RBE curve is an illustration with one adjustable slope. The clinical RBE of 1.1 is a convention, and variable-RBE models are research tools.',
    ct: 'Limits: the photon coefficients are NIST values for the engine’s materials at one effective energy, not a scanner. Real calibrations use scanner spectra and many tissue substitutes with known composition. Mean excitation energies are the engine’s typical values.',
    ions: 'Limits: only the electronic stopping of the primary ion is computed (Bethe scaling from the proton tables). Nuclear fragmentation (the dose tail beyond the peak) and the higher and variable RBE of carbon are not simulated, and the carbon peak-to-entrance ratio shown is therefore too high.',
    dosimetry: 'Limits: this page explains the formalism only and gives no tabulated factors. Use the current protocol for any number you apply in the clinic.',
  };
  const chartBox = (ctx, aspect, maxH) => { const box = h('div'); return { box: box, chart: ctx.mkChart(box, aspect, maxH) }; };
  const mc = (v, se, d) => (isFinite(v) ? f1(v, d) + (isFinite(se) ? ' ±\u00a0' + f1(se, d) : '') : '–');

  const BUILD = {};

  // ---------- range and energy ----------
  BUILD.range = function (ctx) {
    const S = ctx.S, fitOut = numbers('pt-range-fit', 'Power-law fit to the range table'), slabOut = numbers('pt-range-slab', 'The slab in the beam');
    const c1 = chartBox(ctx, 0.6, 420), c2 = chartBox(ctx, 0.5, 280);
    const note = h('p', { class: 'small', id: 'pt-range-note' });
    const out = readouts(ctx, [['range-t-water', 'Range in water', 'cm'], ['range-t-slab', 'Range in the slab material', 'cm'], ['range-t-strag', 'Range straggling (1 SD)', 'mm'], ['range-t-stop', 'Stopping power in water', 'MeV/cm']]);
    const said = statusLine(ctx, 'pt-range-out');
    let moved = '';      // a fit limit the page moved, said once
    function draw() {
      const E = S.E, Rw = P.rangeOf(E, 'water'), Rm = P.rangeOf(E, S.mat), sg = P.straggling(E, 'water');
      const at = 'at ' + f1(E, 0) + NB + 'MeV';
      out('range-t-water', f1(Rw, 2), at);
      out('range-t-slab', f1(Rm, 3), P.matName(S.mat));
      out('range-t-strag', mm(sg, 2), 'straggling / range ' + f1(100 * sg / Rw, 2) + '%');
      out('range-t-stop', f1(P.stopping(E, 'water'), 2), at);
      const lo = clamp(S.fitLo, 2, 275), hi = clamp(S.fitHi, lo * 1.2, 330), fit = P.fitPower(lo, hi, 'water');
      fitOut.set([['Fit R = α E^p: p', f1(fit.p, 3)], ['α', fmt.sig(fit.alpha, 4), 'cm MeV^-p'], ['Largest deviation', f1(100 * fit.maxDev, 2), '%'], ['RMS deviation', f1(100 * fit.rms, 2), '%']]);
      const tab = [], fitS = [], dev = [];
      for (let i = 0; i < 70; i++) { const e = lo * Math.pow(hi / lo, i / 69), t = P.rangeOf(e, 'water'), f = fit.alpha * Math.pow(e, fit.p); tab.push([e, t]); fitS.push([e, f]); dev.push([e, 100 * (f / t - 1)]); }
      c1.chart.set({ x: { label: 'Proton energy', unit: 'MeV', min: 0 }, y: { label: 'Range in water', unit: 'cm', min: 0 },
        series: [{ name: 'Engine table', color: '--s1', pts: tab }, { name: 'Power law fit', color: '--s2', pts: fitS, dash: [5, 4] }], marks: [{ x: E, label: f1(E, 0) + ' MeV' }], legendAlways: true, label: 'Range against energy, table and power law fit' });
      const st = [];
      for (let i = 0; i < 60; i++) { const e = 20 + (330 - 20) * i / 59, R = P.rangeOf(e, 'water'); st.push([R, 100 * P.straggling(e, 'water') / R]); }
      c2.chart.set({ x: { label: 'Range', unit: 'cm', min: 0 }, y: { label: 'Straggling / range, %', unit: '%', min: 0 }, series: [{ name: 'sigma / R', color: '--s3', pts: st }], marks: [{ x: Rw, label: 'now' }], label: 'Range straggling as a percentage of range' });
      // slab and depth
      const sl = P.slab(S.mat, S.th, E), eReach = P.energyToReach(S.depth, [[S.mat, S.th]]), eW = P.energyFor(S.depth, 'water'), path = P.rangeThrough(E, [[S.mat, S.th]]);
      slabOut.set([['Water-equivalent thickness of the slab', sl.stops ? 'stops' : f1(sl.wet, 3), sl.stops ? '' : 'cm'], ['Mean relative stopping power', sl.stops ? '–' : f1(sl.rsp, 3)], ['Energy leaving the slab', f1(sl.Eout, 1), 'MeV'],
        ['Range shift of the beam', sl.stops ? '–' : f1(Rw - path.depth, 3), 'cm'], ['Beam stops at depth', f1(path.depth, 2), 'cm'],
        ['Energy to reach ' + f1(S.depth, 1) + ' cm in water', f1(eW, 1), 'MeV'], ['... with the slab in front', isFinite(eReach) ? f1(eReach, 1) : 'not reachable', isFinite(eReach) ? 'MeV' : '']]);
      const slabName = P.matName(S.mat).toLowerCase(), alone = f1(E, 0) + ' MeV protons stop at ' + f1(Rw, 2) + ' cm in water';
      said.textContent = (!(S.th > 0) ? alone + '.' : sl.stops ? alone + '. With the slab they stop inside the ' + slabName + ', at ' + f1(path.depth, 2) + ' cm.'
        : alone + ', and ' + f1(path.depth, 2) + ' cm below the surface when the first ' + f1(S.th, 1) + ' cm are ' + slabName + ' (' + f1(path.depth - S.th, 2) + ' cm of water behind it).') + moved;
      moved = '';
      note.textContent = 'Bragg–Kleeman rule: range is close to a power of energy. Over ' + f1(lo, 0) + ' to ' + f1(hi, 0) + ' MeV the engine’s own table gives p = ' + f1(fit.p, 3) + ' and a largest deviation of ' + f1(100 * fit.maxDev, 1) + '%, so the rule is good to a few percent and is used for estimates, not for planning. Straggling is about ' + f1(100 * sg / Rw, 1) + '% of the range at ' + f1(E, 0) + ' MeV (Bohr), almost independent of energy; the first-order rule is sigma / R of about 1%.';
    }
    ctx.rail('Beam', [num('pt-range-E', 'Proton energy', S, 'E', { min: 10, max: 330, step: 5, unit: 'MeV' }, draw)]);
    ctx.rail('Slab in the beam', [
      sel('pt-range-mat', 'Slab material', S, 'mat', matItems().filter(m => m[0] !== 'air'), draw),
      num('pt-range-th', 'Slab thickness', S, 'th', { min: 0, max: 50, step: 0.5, unit: 'cm' }, draw),
      num('pt-range-depth', 'Depth to reach', S, 'depth', { min: 0.5, max: 60, step: 0.5, unit: 'cm' }, draw)]);
    // the upper limit is at least 1.2 times the lower one: the limit that was not touched gives way, in its box too
    const fitLo = num('pt-range-lo', 'Fit from', S, 'fitLo', { min: 2, max: 275, step: 5, unit: 'MeV' }, () => {
      if (S.fitHi < 1.2 * S.fitLo) { S.fitHi = Math.min(330, Math.ceil(1.2 * S.fitLo)); fitHi.set(S.fitHi); moved = ' The upper limit of the fit was moved to ' + f1(S.fitHi, 0) + ' MeV: it has to be at least 1.2 times the lower one.'; }
      draw();
    }), fitHi = num('pt-range-hi', 'Fit to', S, 'fitHi', { min: 5, max: 330, step: 10, unit: 'MeV' }, () => {
      if (S.fitHi < 1.2 * S.fitLo) { S.fitLo = Math.floor(S.fitHi / 1.2); fitLo.set(S.fitLo); moved = ' The lower limit of the fit was moved to ' + f1(S.fitLo, 0) + ' MeV: the upper one has to be at least 1.2 times as high.'; }
      draw();
    });
    ctx.rail('Power-law fit', [fitLo, fitHi]);
    ctx.name('Range against energy'); ctx.stage(c1.box); ctx.wb.trace({ chart: c1.chart });
    const el = h('div', { class: 'wb-slot' },
      ctx.card('Range straggling', [c2.box, prose('Range straggling comes from the random nature of the energy loss. It makes the distal fall-off of a Bragg peak: a width of about 1.7 standard deviations from 80% to 20%.')]),
      ctx.card('Power-law fit to the table', [fitOut, note]),
      ctx.card('A slab in the beam', [slabOut, prose('The water-equivalent thickness is the thickness of water that takes the same energy from the beam: WET = R<sub>w</sub>(E) − R<sub>w</sub>(E<sub>out</sub>). It is not the thickness times the density: the stopping power ratio changes with energy, and for a thick slab the mean relative stopping power differs a little from the value at the entrance energy.')]));
    draw();
    return el;
  };

  // ---------- Bragg peak ----------
  BUILD.bragg = function (ctx) {
    const S = ctx.S, live = ctx.live, ux = U(), c1 = chartBox(ctx, 0.6, 420), c2 = chartBox(ctx, 0.5, 280);
    const outs = h('div', { id: 'pt-bragg-out' }), dec = numbers('pt-bragg-dec', 'What sets the fall-off');
    const ownBox = h('div', { class: 'wb-slot', id: 'pt-bragg-own' }), runKey = () => [S.bE, S.bSpread, S.bN].join('|');
    const out = readouts(ctx, [['bragg-t-r90', 'R90', 'cm'], ['bragg-t-r80', 'R80', 'cm'], ['bragg-t-fall', 'Distal fall-off, 80–20%', 'mm'], ['bragg-t-ratio', 'Peak to entrance']]);
    const status = statusLine(ctx, 'pt-bragg-status', 'Monte Carlo not run yet: the curve is the fast one.');
    let res = live.runs.bragg && live.runs.bragg.key === runKey() ? live.runs.bragg.res : null, own = live.own;
    const OWN_COLUMNS = [{ id: 'depth', label: 'Depth (in water)', match: /depth|pos|dist|z\b|^x/i, index: 0, units: [['cm', 1], ['mm', 0.1]] }, { id: 'dose', label: 'Dose or reading', match: /dose|signal|read|ion|rel|value|%/i, index: 1 }];
    function metricsTable(an, m, se) {
      const rows = [['R80', 'cm', an.r80, m && m.r80, se && se.r80, 3], ['R90', 'cm', an.r90, m && m.r90, se && se.r90, 3], ['Peak depth', 'cm', an.zPeak, m && m.zPeak, se && se.zPeak, 3],
        ['Fall-off 80–20%', 'mm', an.falloff * 10, m && m.falloff * 10, se && se.falloff * 10, 2], ['Width at 80%', 'cm', an.width80, m && m.width80, se && se.width80, 3], ['Peak to entrance', '', an.ratio, m && m.ratio, se && se.ratio, 2]];
      return ux.table({ id: 'pt-bragg-tbl', caption: 'Numbers read off the curve' + (m ? '. Monte Carlo on a 1 mm grid; ' + res.groups + ' groups give the standard errors.' : ''), columns: [{ key: 'q', label: 'Quantity', rowHeader: true }, { key: 'fast', label: 'Fast curve', num: true }, { key: 'mc', label: 'Monte Carlo ± SE', num: true }],
        rows: rows.map(r => ({ q: r[0] + (r[1] ? ', ' + r[1] : ''), fast: f1(r[2], r[5]), mc: m ? mc(r[3], r[4], r[5]) : '–' })) });
    }
    function tilesNow(an, m, se) {
      const src = m ? 'Monte Carlo, ' + fmt.count(res.n) + ' histories' : 'fast curve';
      const T = (id, v, e, d) => out(id, f1(v, d), m && isFinite(e) ? '± ' + f1(e, d) + ' (1 SE)' : src);
      T('bragg-t-r90', m ? m.r90 : an.r90, se && se.r90, 3);
      T('bragg-t-r80', m ? m.r80 : an.r80, se && se.r80, 3);
      T('bragg-t-fall', 10 * (m ? m.falloff : an.falloff), se && 10 * se.falloff, 2);
      T('bragg-t-ratio', m ? m.ratio : an.ratio, se && se.ratio, 2);
    }
    function draw() {
      const sigE = S.bE * S.bSpread / 100, an = P.braggCurve(S.bE, sigE), m = res ? res.m : null, se = res ? res.se : null, Rt = P.rangeOf(S.bE, 'water');
      const scale = res ? 100 / res.m.peak : 100 / an.peak, series = [];
      if (res) {
        const pts = [], band = [];
        for (let i = 0; i < res.z.length; i++) { pts.push([res.z[i], res.d[i] * scale]); if (res.err && isFinite(res.err[i])) band.push([res.z[i], (res.d[i] - res.err[i]) * scale, (res.d[i] + res.err[i]) * scale]); }
        series.push({ name: 'Monte Carlo (' + fmt.count(res.n) + ' histories)', color: '--s1', pts: pts, band: band.length ? band : undefined, width: 1.8 });
      }
      const ap = []; for (let i = 0; i < an.z.length; i += Math.max(1, Math.round(0.03 / an.dz))) ap.push([an.z[i], an.d[i] * scale]);
      series.push({ name: 'Fast curve', color: '--s2', pts: ap, dash: [5, 4], width: 1.8 });
      if (own) series.push({ name: 'My data: ' + own.name, color: '--s4', pts: own.z.map((z, i) => [z, own.d[i]]), dash: [2, 3], markers: own.n <= 140 ? 'circle' : false, markerSize: 2.8, width: 1.4 });
      c1.chart.set({ x: { label: 'Depth in water', name: 'depth', unit: 'cm', min: 0, max: Math.ceil(Rt * 1.1) }, y: { label: 'Dose, % of peak', unit: '%', min: 0 }, series: series,
        marks: [{ x: an.r80, label: 'R80 (model)' }], legendAlways: true, file: 'bragg-peak', keepZoom: true, label: 'Pristine Bragg peak: Monte Carlo with its uncertainty, the fast curve' + (own ? ' and your own measured curve' : '') });
      BL.clear(outs); outs.appendChild(metricsTable(an, m, se));
      tilesNow(an, m, se);
      dec.set([['Range straggling (Bohr)', mm(an.sigStrag, 2), 'mm'], ['Energy spread to range', mm(an.sigSpread, 2), 'mm'], ['Total sigma', mm(an.sig, 2), 'mm'],
        ['Predicted 80–20% (1.68 sigma)', mm(1.683 * an.sig, 2), 'mm'], ['Table range (CSDA)', f1(Rt, 2), 'cm'], ['Engine nuclear fraction', res ? f1(100 * res.nuclear, 1) : '–', '%']]);
      const mk = pct => { const pts = []; for (let e = 70; e <= 230.1; e += 10) { const c = P.braggCurve(e, e * pct / 100); pts.push([e, c.falloff * 10]); } return pts; };
      c2.chart.set({ x: { label: 'Energy', unit: 'MeV', min: 60 }, y: { label: 'Distal fall-off, 80–20%', unit: 'mm', min: 0 },
        series: [{ name: 'no energy spread', color: '--s1', pts: mk(0) }, { name: '0.5% spread', color: '--s2', pts: mk(0.5), dash: [5, 4] }, { name: '1% spread', color: '--s3', pts: mk(1), dash: [2, 3] }], marks: [{ x: S.bE }], legendAlways: true, label: 'Distal fall-off against energy for three energy spreads' });
      renderOwn();
    }
    // ---- my own depth dose
    function openImporter() {
      if (!BL.importer || !BL.importer.open) { BL.toast('The importer is not part of this build.'); return; }
      BL.importer.open({ accept: ['table'], title: 'Load my own depth-dose curve', columns: OWN_COLUMNS, sample: () => P.ownSample(5), onData: addOwn,
        help: 'A depth-dose curve measured in water (or water-equivalent plastic) as a table: a column of depth and a column of dose or reading. Say whether depths are in mm or cm. The curve must run from near the surface to well beyond the peak.' });
    }
    function addOwn(r) {
      try { own = P.ownCurve(r); } catch (e) { BL.toast(e); return; }
      if (BL.importer && BL.importer.remember) BL.importer.remember('particles', r, !!r.keep);
      live.own = own; draw();
      setTimeout(() => { const a = document.activeElement, b = BL.$('pt-own-replace'); if (b && live.alive && (!a || a === document.body)) b.focus({ preventScroll: true }); }, 0);      // the button that opened the importer has gone
      BL.toast('Loaded ' + own.n + ' readings.');
    }
    ctx.live.addOwn = addOwn;
    function clearOwn() { own = live.own = null; if (BL.importer && BL.importer.forget) BL.importer.forget('particles'); draw(); const b = BL.$('pt-own-open'); if (b) b.focus({ preventScroll: true }); }
    function renderOwn() {
      BL.clear(ownBox);
      const have = !!(BL.importer && BL.importer.open), kids = [];
      if (!own) {
        kids.push(h('p', { class: 'prose', text: 'Load a depth-dose curve measured in a proton beam (a table of depth and dose). It is drawn over the model peak, and R80, R90 and the distal fall-off are read from it with the same function that reads the model.' }));
        kids.push(h('div', { class: 'row' }, ux.button({ id: 'pt-own-open', label: 'Load my own curve', icon: 'download', disabled: !have, onClick: openImporter }), have ? null : h('span', { class: 'small dim', text: 'The importer is not part of this build.' })));
      } else {
        const an = P.compareOwn(own, S.bE, S.bSpread);
        kids.push(h('div', { class: 'row' }, ux.badge('Depth dose', 'accent'), h('b', { text: own.name }), h('span', { class: 'small dim', text: own.n + ' readings' }), h('span', { class: 'grow' }),
          ux.button({ id: 'pt-own-replace', label: 'Load another', icon: 'download', size: 'small', disabled: !have, onClick: openImporter }),
          BL.importer && BL.importer.clearButton ? BL.importer.clearButton('particles', clearOwn) : ux.button({ id: 'imp-clear-particles', label: 'Clear my data', size: 'small', kind: 'quiet', onClick: clearOwn })));
        const fmtv = (v, r) => (isFinite(v) ? f1(v, r.unit === '%' ? 1 : 2) + (r.unit === '%' ? '%' : ' ' + r.unit) : '–');
        const rows = an.rows.map(r => { const inside = isFinite(r.diff) ? Math.abs(r.diff) <= r.tol : null; return { name: r.name, mine: fmtv(r.mine, r), model: fmtv(r.model, r), diff: isFinite(r.diff) ? (r.diff >= 0 ? '+' : '−') + f1(Math.abs(r.diff), r.unit === '%' ? 1 : 2) : '–', tol: '± ' + r.tol + ' ' + r.unit, state: inside === null ? '' : ux.badge(inside ? 'Within' : 'Outside', inside ? 'good' : 'warn'), key: r.key }; });
        kids.push(ux.tiles([ux.tile({ id: 'pt-own-t-r80', label: 'My R80', value: isFinite(an.mine.r80) ? f1(10 * an.mine.r80, 2) : '–', unit: 'mm', sub: 'model ' + f1(10 * an.model.r80, 2) + ' mm' }),
          ux.tile({ id: 'pt-own-t-r90', label: 'My R90', value: isFinite(an.mine.r90) ? f1(10 * an.mine.r90, 2) : '–', unit: 'mm', sub: 'model ' + f1(10 * an.model.r90, 2) + ' mm' }),
          ux.tile({ id: 'pt-own-t-fall', label: 'My distal fall-off, 80–20%', value: f1(10 * an.mine.falloff, 2), unit: 'mm', sub: 'model ' + f1(10 * an.model.falloff, 2) + ' mm' }),
          ux.tile({ id: 'pt-own-t-dr', label: 'Range difference, mine − model (R80)', value: isFinite(an.rangeDiff) ? (an.rangeDiff >= 0 ? '+' : '−') + f1(Math.abs(an.rangeDiff), 2) : '–', unit: 'mm', state: isFinite(an.rangeDiff) ? (Math.abs(an.rangeDiff) <= 1 ? 'good' : 'warn') : '', sub: 'typical teaching tolerance ± 1 mm' })], { dense: true }));
        kids.push(ux.table({ id: 'pt-own-table', caption: 'My data beside the model', columns: [{ key: 'name', label: 'Quantity', rowHeader: true }, { key: 'mine', label: 'My data', num: true, cellId: r => 'pt-own-m-' + r.key }, { key: 'model', label: 'Model', num: true }, { key: 'diff', label: 'Mine − model', num: true }, { key: 'tol', label: 'Typical tolerance', num: true }, { key: 'state', label: 'Result' }], rows: rows }));
        kids.push(h('div', { class: 'row' }, h('span', { class: 'small', id: 'pt-own-match', text: isFinite(an.eMatch) ? 'The model R80 equals yours at ' + f1(an.eMatch, 1) + ' MeV (the model is set to ' + f1(an.E, 0) + ' MeV).' : 'Your R80 is outside the range of the model.' }),
          isFinite(an.eMatch) ? ux.button({ id: 'pt-own-match-set', label: 'Set the model energy to match', size: 'small', kind: 'quiet', onClick: () => { S.bE = Math.min(250, Math.max(50, Math.round(an.eMatch * 10) / 10)); ctx.live.show('bragg'); } }) : null));
        kids.push(h('p', { class: 'small dim', text: 'Compared with the fast curve at ' + f1(S.bE, 0) + ' MeV and an energy spread of ' + f1(S.bSpread, 1) + '% (set them in the controls). The tolerances are typical teaching values, not those of a protocol, and a model is not your machine.' }));
      }
      kids.push(h('p', { class: 'small dim', text: 'What the analysis assumes: depths in the unit you chose, in water or water-equivalent material, measured from the surface; the reading is proportional to dose (no correction for the lower response of some detectors at high LET, which matters most in the last millimetres); the curve is normalised to its peak (a parabola through the top three points); R90 and R80 are the depths beyond the peak where it falls to 90% and 80%; the fall-off is the distance from 80% to 20%; the entrance dose is the mean over the first 5 mm, shown only if the curve starts within 6 mm of the surface.' }));
      if (BL.importer && BL.importer.privacyNote) kids.push(BL.importer.privacyNote());
      ownBox.appendChild(ux.panel('My own depth-dose curve', kids, { id: 'pt-own-panel', span: 'all', help: 'Your file stays in this browser. It is not uploaded, and it is forgotten when you leave the page unless you ticked “keep on this device”.' }));
    }
    const doneText = r => 'Done: ' + fmt.int(r.n) + ' histories, source energy ' + f1(r.Erun, 2) + ' MeV. The deterministic mean path is aligned to the table range. Read R80 and R90 from the dose curve.';
    const runBtn = ux.button({ id: 'pt-bragg-run', label: 'Run Monte Carlo', icon: 'play', kind: 'primary', onClick: () => { if (live.run) ctx.stop('Stopped'); else startRun(); } });
    function startRun() {
      const n = S.bN, key = runKey(), had = !!res, before = res;
      res = null; if (had) draw();
      runFace(runBtn, true, '');
      ctx.run({ label: 'Monte Carlo', n: n, job: P.mcJob({ E: S.bE, sigE: S.bE * S.bSpread / 100, h: 0.1, tune: true, seed: 7 }),
        tick: job => { status.textContent = 'Running: ' + fmt.int(job.n) + ' of ' + fmt.int(n) + ' histories.'; },
        end: () => runFace(runBtn, false, 'Run Monte Carlo'),
        // a finished run of the same settings comes back at once
        halted: word => { res = before; if (res) draw(); status.textContent = word + (res ? '. The curve and the numbers are those of the finished run before.' : (word === 'Stopped' ? ' before the end' : '') + ': the curve is the fast one.'); },
        done: r => {
          res = r; live.runs.bragg = { key: key, res: r }; status.textContent = doneText(r); draw();
          return 'Monte Carlo done, ' + fmt.int(r.n) + ' histories. R90 ' + f1(r.m.r90, 2) + ' cm, R80 ' + f1(r.m.r80, 2) + ' cm, distal fall-off ' + f1(10 * r.m.falloff, 1) + ' mm.';
        } });
    }
    const rerun = () => { ctx.stop(); res = null; status.textContent = 'Settings changed: run the Monte Carlo again. The curve is the fast one.'; draw(); };
    ctx.rail('Beam', [
      num('pt-bragg-E', 'Proton energy', S, 'bE', { min: 50, max: 250, step: 10, unit: 'MeV' }, rerun),
      num('pt-bragg-spread', 'Energy spread (1 SD)', S, 'bSpread', { min: 0, max: 3, step: 0.1, unit: '% of E' }, rerun)]);
    ctx.rail('Monte Carlo', [sel('pt-bragg-n', 'Histories', S, 'bN', [[5000, '5 000 (quick)'], [20000, '20 000'], [60000, '60 000 (about 3 s)'], [200000, '200 000']], rerun)]);
    ctx.toolbar(runBtn);
    if (BL.importer && BL.importer.open) ctx.toolbar(ux.button({ id: 'pt-bragg-own-load', label: 'Load my own curve', icon: 'download', kind: 'quiet', size: 'small', onClick: openImporter }));
    ctx.name('Bragg peak'); ctx.stage(c1.box); ctx.wb.trace({ chart: c1.chart });
    try { const r = !own && BL.importer && BL.importer.recall ? BL.importer.recall('particles') : null; if (r) own = live.own = P.ownCurve(r); } catch (e) { own = null; }
    if (res) status.textContent = doneText(res);
    draw();
    if (S.autorun) { S.autorun = false; startRun(); }
    return h('div', { class: 'wb-slot' },
      ctx.card('Numbers read off the curve', [outs, prose('The broad beam enters a water tank: dose per proton fluence against depth, from the engine and from the fast analytic curve that the other topics use. The band is one standard error of the Monte Carlo (ten groups of histories).')], { id: 'pt-bragg-numbers' }),
      ctx.card('What sets the fall-off', [dec, prose('Two things widen the peak and they add in quadrature: the random energy loss (range straggling, about 1.1% of the range) and the spread of the incident energy, which moves the stopping depth by σ<sub>E</sub> / S. At 150 MeV an energy spread of 0.5% adds about as much as the straggling itself. On a 1 mm grid the grid adds a little too.')]),
      ctx.card('Fall-off against energy', [c2.box]),
      ownBox,
      ctx.card('Fast curve and its accuracy', [prose('The fast curve uses the engine’s proton tables and nuclear model with a Gaussian range spread: the primaries slow down along the table, are removed by nuclear collisions with the engine’s mean free path, and the secondary protons are slowed down on the same table. Nothing in it is fitted to this tank; the check against the Monte Carlo is repeated in the test file and is shown live in the table above (R80 within 1 mm at 70, 150 and 230 MeV, peak to entrance within about 2% at 150 and 230 MeV and 7% at 70 MeV, fall-off within about 7% above 150 MeV; the 1 mm grid of the Monte Carlo adds blur that the fast curve does not have).')], { span: 'all' }));
  };

  // ---------- particle tracks in 3D: src/mods/particles_3d.js (split from this file) ----------
  BUILD.tracks = function (ctx) {
    if (P.buildTracks) return P.buildTracks(ctx, { prose: prose, M: M });
    return h('div', { class: 'wb-slot' }, ctx.card('Particle tracks', [prose('The 3D tracks are not part of this build.')]));
  };
  // That file draws and computes; the frame around it is made here. Its lamp becomes the words of the status line, its progress bar the
  // run line, its Run a Run that stops, its prediction stands in the prediction slot, and its tiles are a strip whose lead is the
  // number the prediction asks for.
  const TRACK_LEADS = ['pt-tr-t-stop', 'pt-tr-t-deep', 'pt-tr-t-cross'];
  function tracksPage(ctx) {
    const wb = ctx.wb, live = ctx.live, T = Object.assign({}, ctx);
    let run = null, job = null, fresh = null;
    const say = text => { const s = BL.$('pt-tr-status'); if (s) s.textContent = text; };
    // the job the file starts and ends (live.job) is heard here, and only while this topic is open
    Object.defineProperty(live, 'job', { configurable: true, enumerable: true, get: () => job, set: j => {
      const was = job; job = j;
      if (j && !was) {
        const step = j.step, all = j.o.nTrack + j.o.nDose;
        fresh = j; Promise.resolve().then(() => { fresh = null; });      // the press that started this run does not stop it
        j.step = ms => { const r = step.call(j, ms); if (job === j) wb.busy(true, { value: j.n, max: all }); return r; };
        if (run) runFace(run, true, '');
        wb.busy(true, { label: 'Tracks', stop: true, value: 0, max: all });
      } else if (!j && was) {
        if (run) runFace(run, false, 'Run');
        if (was.done) Promise.resolve().then(() => { if (live.alive) wb.busy(false, {}); }); else wb.busy(false, { done: false });
      }
    } });
    live.charts.push({ destroy: () => { live.job = null; delete live.job; } });
    T.toolbar = el => {
      if (el.classList.contains('sep')) return el;
      if (el.classList.contains('wb-status')) { const s = el.querySelector('#pt-tr-status'); wb.status(s || el); return el; }
      if (el.id === 'pt-tr-run') { run = el; el.addEventListener('click', ev => { if (!job || job === fresh) return; ev.stopImmediatePropagation(); ctx.stop(); say('Stopped.'); }, true); }
      return wb.own(el);
    };
    T.card = (title, kids, o) => (o && o.id === 'pt-tr-predict-card' ? (wb.predictSlot(h('div', { id: o.id }, kids)), null) : ctx.card(title, kids, o));
    T.tiles = el => {
      el.className = 'ui-tiles wb-tiles';
      wb.strip.set([el]);
      const lead = () => {
        const l = Array.from(el.children).find(t => TRACK_LEADS.indexOf(t.id) >= 0);
        if (l && el.firstChild !== l) { l.classList.add('lead'); el.insertBefore(l, el.firstChild); wb.strip.set([el]); }      // set again: the frame then seats the prediction after the strip
      };
      try { new MutationObserver(lead).observe(el, { childList: true }); } catch (e) { /* the tiles keep their order */ }
    };
    const page = BUILD.tracks(T);
    const foot = wb.stageEl.querySelector('.wb-stage-foot'), bar = foot && foot.querySelector('.bar');
    if (bar) bar.remove();      // the run line of the stage says it
    if (foot) page.insertBefore(h('p', { class: 'small pt-tr-key', text: foot.textContent.trim() }), page.firstChild);
    return page;
  }

  // ---------- spread-out Bragg peak ----------
  BUILD.sobp = function (ctx) {
    const S = ctx.S, c1 = chartBox(ctx, 0.6, 420), c2 = chartBox(ctx, 0.5, 280);
    const out = readouts(ctx, [['sobp-t-flat', 'Flatness (max deviation over the plateau)', '%'], ['sobp-t-ent', 'Entrance dose', '%'], ['sobp-t-mod', 'Modulation (p90 to d90)', 'cm'], ['sobp-t-range', 'Range (distal 90%)', 'cm'], ['sobp-t-fall', 'Fall-off 80–20%', 'mm']]);
    const said = statusLine(ctx, 'pt-sobp-out');
    const wtxt = h('p', { class: 'small', id: 'pt-sobp-wtxt' });
    let manual = null, mkey = '', note = '';
    // the sliders together are one control of the frame: its value is the weights set by hand, or nothing while they follow the fit
    const sliders = U().valued(h('div', { class: 'stack', id: 'pt-sobp-sliders' }), () => (S.sW ? S.sW.join(' ') : ''), (v, fire) => { S.sW = v ? String(v).split(' ').map(Number) : null; mkey = ''; draw(); if (fire) sliders.emit(sliders.value); });
    function opts(extra) { return Object.assign({ range: S.sRange, mod: Math.min(S.sMod, S.sRange - 0.5), spreadPct: S.sSpread }, extra || {}); }
    // the sliders of a set of peaks: at the trainee's own weights, else at the least squares ones (the largest is 1)
    function buildSliders(basis) {
      BL.clear(sliders);
      if (S.sW && S.sW.length !== basis.curves.length) { S.sW = null; note = ' The number of peaks has changed: your weights were replaced by the least squares ones.'; }
      if (S.sW) manual = S.sW;
      else { const w = Array.from(P.sobpWeights(basis).weights), mx = Math.max.apply(null, w) || 1; manual = w.map(v => v / mx); }
      basis.curves.forEach((_, k) => {
        const inp = h('input', { type: 'range', id: 'pt-sobp-w' + k, min: '0', max: '1', step: '0.005', value: String(manual[k]), 'aria-label': 'weight of the peak of range ' + f1(basis.ranges[k], 1) + ' cm' });
        inp.addEventListener('input', () => { S.sW = manual = manual.slice(); manual[k] = +inp.value; draw(); sliders.emit(sliders.value); });
        sliders.appendChild(h('div', { class: 'pt-w' }, h('span', { class: 'k', text: f1(basis.ranges[k], 1) + NB + 'cm' }), inp));
      });
    }
    let basisM = null, ekey = '', edata = [];
    function draw() {
      const o = opts(), fit = P.sobpWeights(o), isManual = S.sMode === 'manual';
      let d, sum, basis, wts;
      if (isManual) {
        const key = [o.range, o.mod, o.spreadPct, S.sPeaks].join('|');
        if (key !== mkey) { mkey = key; basisM = P.sobpBasis(Object.assign({ n: S.sPeaks, ext: 0 }, o)); buildSliders(basisM); }
        basis = basisM; wts = manual; sum = P.sobpSum(basis, wts);
      } else { basis = fit.basis; wts = fit.weights; sum = fit; }
      const mean = sum.mean, pts = [], one = [];
      const step = Math.max(1, Math.round(0.05 / basis.dz));
      for (let i = 0; i < basis.z.length; i += step) pts.push([basis.z[i], 100 * sum.d[i] / mean]);
      const top = basis.curves[0], pk = Math.max.apply(null, top);
      for (let i = 0; i < basis.z.length; i += step) one.push([basis.z[i], 100 * top[i] / pk]);
      const pristine = P.braggCurve(basis.energies[0], basis.energies[0] * S.sSpread / 100), pe = 100 / pristine.ratio;
      c1.chart.set({ x: { label: 'Depth in water', name: 'depth', unit: 'cm', min: 0, max: Math.ceil(S.sRange + 2) }, y: { label: 'Dose, % of plateau mean', unit: '%', min: 0, max: 130 },
        series: [{ name: isManual ? 'Spread-out peak (your weights)' : 'Spread-out peak (least squares weights)', color: '--s1', pts: pts }, { name: 'Deepest pristine peak, scaled to 100%', color: '--s2', pts: one, dash: [5, 4] }],
        marks: [{ x: sum.d90, label: 'd90' }, { x: sum.p90, label: 'p90' }], legendAlways: true, label: 'Spread-out Bragg peak built from pristine peaks' });
      const used = String(wts.filter(v => v > 1e-9).length) + ' of ' + basis.curves.length;
      out('sobp-t-flat', f1(100 * sum.flatness, 2), 'peaks used: ' + used);
      out('sobp-t-ent', f1(100 * sum.entrance, 1), 'pristine peak ' + f1(pe, 1) + '%');
      out('sobp-t-mod', f1(sum.d90 - sum.p90, 2), 'asked for: ' + f1(o.mod, 1) + NB + 'cm');
      out('sobp-t-range', f1(sum.d90, 2), 'asked for: ' + f1(o.range, 1) + NB + 'cm');
      out('sobp-t-fall', mm(sum.d20 - sum.d80, 1), 'at the distal end');
      said.textContent = 'Flatness ' + f1(100 * sum.flatness, 2) + '% from ' + f1(sum.p90, 1) + ' to ' + f1(sum.d90, 1) + ' cm, with ' + used + ' peaks. Entrance dose ' + f1(100 * sum.entrance, 1) + '% of the plateau.' + note;
      note = '';
      const top3 = []; for (let k = 0; k < Math.min(3, wts.length); k++) top3.push(f1(100 * wts[k] / (wts.reduce((a, b) => a + b, 0) || 1), 1) + '%');
      wtxt.textContent = 'Share of the total weight in the three deepest peaks: ' + top3.join(', ') + '. The deepest peak carries the most because every shallower peak adds dose in front of the target, while the deepest has only its own plateau to fill.';
      // entrance against modulation (recomputed only when the range or spread changes)
      const ek = S.sRange + '|' + S.sSpread;
      if (ek !== ekey) {
        ekey = ek; edata = [];
        const Rr = S.sRange;
        for (let mdl = 0.5; mdl <= Rr - 0.5 + 1e-9; mdl += Math.max(0.5, (Rr - 1) / 14)) { const w = P.sobpWeights({ range: Rr, mod: mdl, spreadPct: S.sSpread }); edata.push([mdl, 100 * w.entrance]); }
      }
      c2.chart.set({ x: { label: 'Modulation width', unit: 'cm', min: 0 }, y: { label: 'Entrance dose, % of plateau', unit: '%', min: 0, max: 105 }, series: [{ name: 'Entrance dose', color: '--s1', pts: edata }],
        marks: [{ x: o.mod, label: 'now' }], label: 'Entrance dose against modulation width' });
    }
    const redraw = () => { mkey = ''; draw(); };
    ctx.rail('Spread-out peak', [
      num('pt-sobp-range', 'Range (distal 90%)', S, 'sRange', { min: 3, max: 30, step: 0.5, unit: 'cm' }, redraw),
      num('pt-sobp-mod', 'Modulation width', S, 'sMod', { min: 0.5, max: 29, step: 0.5, unit: 'cm' }, redraw),
      num('pt-sobp-spread', 'Energy spread (1 SD)', S, 'sSpread', { min: 0, max: 2, step: 0.1, unit: '% of E' }, redraw),
      U().seg({ id: 'pt-sobp-mode', label: 'Weights', items: [['fit', 'Least squares'], ['manual', 'By hand']], value: S.sMode, onChange: v => { S.sMode = v; ctx.live.show('sobp'); } }),
      S.sMode === 'manual' ? num('pt-sobp-n', 'Peaks (by hand)', S, 'sPeaks', { min: 3, max: 20, step: 1 }, redraw) : null]);
    draw();
    // the sliders stand in the dock, beside the curve they move
    if (S.sMode === 'manual') ctx.rail('Weights by hand', [prose('Drag the sliders to flatten the plateau. Few peaks leave ripple; the deepest peaks need the most weight.'), sliders, h('div', { class: 'row' }, U().button({ id: 'pt-sobp-fit', label: 'Copy the least squares weights', size: 'small', onClick: () => sliders.set('', true) }),
      U().button({ id: 'pt-sobp-equal', label: 'Equal weights', size: 'small', kind: 'quiet', onClick: () => sliders.set(basisM.curves.map(() => 1).join(' '), true) }))]);
    ctx.name('Spread-out Bragg peak'); ctx.stage(c1.box); ctx.wb.trace({ chart: c1.chart });
    return h('div', { class: 'wb-slot' }, ctx.card('How the weights share out', [wtxt]),
      h('div', { class: 'wb-slot' }, ctx.card('The price of modulation', [c2.box, prose('The wider the plateau, the more shallow peaks are needed, and each adds its own entrance dose. A pristine peak has an entrance dose of about 17% of its maximum; a spread-out peak of a few centimetres has roughly 45 to 80% of the plateau dose at the surface, and nearly all the skin sparing is gone when the modulation approaches the range.')]),
        ctx.card('How the weights are found', [prose('Each pristine peak is a column of a matrix and the plateau is a target of constant dose. The weights are non-negative (a negative weight is not deliverable) and minimise the squared difference to the target over the plateau: an active-set non-negative least squares method written for this page. Weights fall as the peaks get shallower, and the plateau ripples if the peaks are spaced wider than their own width at 80%.')])));
  };

  // ---------- delivery ----------
  BUILD.delivery = function (ctx) {
    const S = ctx.S, passive = S.dMode === 'passive';
    const c1 = chartBox(ctx, 0.6, 420), pen = numbers('pt-del-pen', 'Lateral penumbra and spot size');
    function redo() { ctx.live.show('delivery'); ctx.address(); }
    const mode = U().seg({ id: 'pt-del-mode', label: 'Delivery', items: [['passive', 'Passive scattering'], ['scanning', 'Pencil beam scanning']], value: S.dMode, onChange: v => { S.dMode = v; redo(); } });
    const common = num('pt-del-E', 'Beam energy', S, 'dE', { min: 70, max: 230, step: 10, unit: 'MeV' }, () => drawAll());
    // penumbra chart (both shown, the current mode in front)
    function drawPen() {
      const E = S.dE, R = P.rangeOf(E, 'water'), a = [], b = [], sh = S.dMode === 'scanning' && S.shT > 0 ? [S.shMat, S.shT / 10] : null;
      const sig0 = P.spotSigmaAir(E, S.sigRef, S.scanL);
      const pc = sh ? P.pencil(E, { sig0: sig0, shifter: sh, gap: S.shGap }) : P.pencil(E, { sig0: sig0 });
      for (let i = 0; i <= 24; i++) {
        const z = R * 0.97 * i / 24;
        a.push([z, 10 * P.penumbra(P.passiveSigma(E, z, { src: S.pSrc, La: S.pLa, gap: S.pGap }))]);
        if (pc) b.push([z, 10 * P.penumbra(lerpAt(pc.z, pc.sig, Math.min(z, pc.R * 0.995)))]);
      }
      c1.chart.set({ x: { label: 'Depth in water', name: 'depth', unit: 'cm', min: 0 }, y: { label: 'Lateral penumbra, 80–20%', unit: 'mm', min: 0 },
        series: [{ name: 'Passive scattering', color: '--s1', pts: a }, { name: 'Scanned spot' + (sh ? ' with range shifter' : ''), color: '--s2', pts: b, dash: [5, 4] }], legendAlways: true, label: 'Lateral penumbra against depth for passive scattering and for a scanned spot' });
      const pas = z => mm(P.penumbra(P.passiveSigma(E, z, { src: S.pSrc, La: S.pLa, gap: S.pGap })), 1), rows = [['Range in water', f1(R, 2), 'cm'], ['Passive penumbra at surface', pas(0), 'mm'], ['Passive penumbra at 0.8 R', pas(0.8 * R), 'mm']];
      if (pc) rows.push(['Spot sigma at surface', mm(pc.sig[0], 2), 'mm'], ['Spot sigma at 0.8 R', mm(lerpAt(pc.z, pc.sig, 0.8 * pc.R), 2), 'mm']);
      pen.set(rows);
    }
    let drawMode = () => {};
    const drawAll = () => { drawPen(); drawMode(); };
    ctx.rail('Technique and beam', [mode, common]);
    let panel;
    if (passive) panel = passivePanel(ctx, drawAll, f => { drawMode = f; }, c1);
    else panel = scanPanel(ctx, drawAll, f => { drawMode = f; }, c1);
    ctx.name(S.dMode === 'scanning' ? 'Pencil beam scanning' : 'Passive scattering');
    const el = h('div', { class: 'wb-slot' }, panel,
      ctx.card('Why the edge widens with depth', [pen, prose('Both techniques widen with depth because of multiple Coulomb scattering in the patient (Highland, integrated along the path with Fermi–Eyges theory from the engine’s scattering power). Passive scattering adds the geometric blur of the aperture; a scanned beam has no aperture, so its edge is set by the spot size and any range shifter, which is why a range shifter and an air gap spoil the penumbra at shallow depth.')]));
    drawAll();
    return el;
  };
  function passivePanel(ctx, drawAll, bind, c1) {
    const S = ctx.S, c2 = chartBox(ctx, 0.6, 420), c3 = chartBox(ctx, 0.5, 280), cout = numbers('pt-comp-out', 'Compensator');
    const out = readouts(ctx, [['del-t-pen', 'Passive penumbra at 0.8 R', 'mm'], ['del-t-pen0', 'Passive penumbra at surface', 'mm'], ['del-t-range', 'Range in water', 'cm'], ['del-t-over', 'Largest overshoot (smeared)', 'mm']]);
    const said = statusLine(ctx, 'pt-del-status');
    ctx.panes([{ id: 'edge', title: 'Lateral penumbra against depth', el: c1.box, chart: c1.chart }, { id: 'comp', title: 'Compensator', el: c2.box, chart: c2.chart }]);
    function draw() {
      const E = S.dE, R = P.rangeOf(E, 'water'), xs = [], D = [], x0 = -5, n = 40;
      for (let i = 0; i <= n; i++) { const x = x0 + 10 * i / n; xs.push(x); D.push(clamp(R - 4 + S.slope * (x - x0), 1, R)); }
      const c = P.compensator(xs, D, R, S.compMat, E, S.smear), want = [], got = [], ex = [], t0 = [], t1 = [];
      for (let i = 0; i <= n; i++) { want.push([xs[i], D[i]]); got.push([xs[i], R - c.needSmeared[i]]); t0.push([xs[i], c.t[i]]); t1.push([xs[i], c.tSmeared[i]]); }
      c2.chart.set({ x: { label: 'Lateral position', unit: 'cm' }, y: { label: 'Depth', unit: 'cm', min: 0 }, series: [{ name: 'Distal edge of the target', color: '--s1', pts: want }, { name: 'Range reached (smeared compensator)', color: '--s2', pts: got, dash: [5, 4] }], legendAlways: true, label: 'Target distal edge and the range reached behind the compensator' });
      c3.chart.set({ x: { label: 'Lateral position', unit: 'cm' }, y: { label: 'Compensator thickness', unit: 'cm', min: 0 }, series: [{ name: 'Exact', color: '--s1', pts: t0 }, { name: 'Smeared', color: '--s2', pts: t1, dash: [5, 4] }], legendAlways: true, label: 'Compensator thickness across the field' });
      const over = mm(Math.max.apply(null, c.overshoot), 1), pas = z => mm(P.penumbra(P.passiveSigma(E, z, { src: S.pSrc, La: S.pLa, gap: S.pGap })), 1);
      cout.set([['Largest thickness (exact)', f1(Math.max.apply(null, c.t), 2), 'cm'], ['Largest overshoot (smeared)', over, 'mm'], ['Mean overshoot', mm(c.overshoot.reduce((a, b) => a + b, 0) / c.overshoot.length, 1), 'mm'],
        ['Compensator relative stopping power', f1(P.rsp(S.compMat, E * 0.7), 3)]]);
      out('del-t-pen', pas(0.8 * R), 'at ' + f1(0.8 * R, 1) + NB + 'cm deep');
      out('del-t-pen0', pas(0), 'aperture gap ' + f1(S.pGap, 0) + NB + 'cm');
      out('del-t-range', f1(R, 2), 'at ' + f1(E, 0) + NB + 'MeV');
      out('del-t-over', over, 'smearing radius ' + f1(S.smear, 1) + NB + 'cm');
      said.textContent = 'The edge widens from ' + pas(0) + ' mm at the surface to ' + pas(0.8 * R) + ' mm at 0.8 of the range.';
    }
    bind(draw);
    ctx.rail('Passive scattering system', [
      num('pt-pas-src', 'Virtual source size (1 SD)', S, 'pSrc', { min: 0.05, max: 2, step: 0.05, unit: 'cm' }, drawAll),
      num('pt-pas-la', 'Source to aperture', S, 'pLa', { min: 50, max: 500, step: 10, unit: 'cm' }, drawAll),
      num('pt-pas-gap', 'Aperture to surface', S, 'pGap', { min: 0, max: 40, step: 1, unit: 'cm' }, drawAll)]);
    ctx.rail('Compensator design', [
      num('pt-comp-slope', 'Slope of the distal edge', S, 'slope', { min: 0, max: 1, step: 0.05, unit: 'cm / cm' }, drawAll),
      num('pt-comp-smear', 'Smearing radius', S, 'smear', { min: 0, max: 2, step: 0.1, unit: 'cm' }, drawAll),
      sel('pt-comp-mat', 'Compensator material', S, 'compMat', [['pmma', 'PMMA'], ['plastic', 'Plastic'], ['graphite', 'Graphite']], drawAll)]);
    return h('div', { class: 'wb-slot' },
      ctx.card('The devices in the beam', [prose('<b>Scatterer</b>: a first scatterer (a thin high-Z foil) widens the narrow beam from the accelerator and a second, contoured scatterer (low-Z centre, high-Z rim) makes the dose uniform across the field. High-Z gives the scattering for little energy loss. <b>Range modulator wheel</b>: steps of different thickness spin through the beam; each step is a pristine peak at a different range, and the time spent on each step is its weight, which gives the spread-out peak. <b>Aperture</b>: a brass cut-out that sets the lateral edge; the closer it is to the patient, the sharper the penumbra. <b>Compensator</b>: a milled block that shortens the range point by point so that the distal edge follows the target. Each device is made for one field.')]),
      ctx.card('Compensator design exercise', [c3.box, cout,
      prose('The beam has one range. Where the target is shallower, the compensator must take away water-equivalent thickness R − D(x), so thickness follows the target surface in reverse. Because set-up error, patient motion and scattering move the shadow of the compensator sideways, the thickness at x is replaced by the smallest requirement within the smearing radius: the target stays covered, and the price is an overshoot of the distal edge on a slope, about slope × radius. Try zero smearing and then 1 cm: the overshoot grows as the slope does.')]));
  }
  function scanPanel(ctx, drawAll, bind, edge) {
    const S = ctx.S, c1 = chartBox(ctx, 0.5, 300), c2 = chartBox(ctx, 0.6, 420), cv = h('canvas', { id: 'pt-scan-map' }), mapState = { sp: 0.5, Rt: 3, n: 0 };
    const all = numbers('pt-scan-out', 'Spots and layers'), mapWords = h('span', { id: 'pt-scan-map-words' });
    const out = readouts(ctx, [['scan-t-sig', 'Spot sigma at surface', 'mm'], ['scan-t-line', 'Ripple on a line', '%'], ['scan-t-max', 'Largest spacing for 2% ripple', 'mm'], ['scan-t-n', 'Spots per layer, from the area'], ['scan-t-E', 'Energy of the shallowest layer', 'MeV']]);
    const said = statusLine(ctx, 'pt-del-status');
    ctx.panes([{ id: 'map', title: 'Spot map', el: cv, caption: mapWords }, { id: 'line', title: 'Line of spots', el: c2.box, chart: c2.chart }, { id: 'edge', title: 'Penumbra', el: edge.box, chart: edge.chart }], { layouts: ['single', 'two'], layout: 'two' });
    function draw() {
      const E = S.dE, sh = S.shT > 0 ? [S.shMat, S.shT / 10] : null, a = [], b = [];
      for (let e = 70; e <= 230.1; e += 10) {
        const s0 = P.spotSigmaAir(e, S.sigRef, S.scanL); a.push([e, 10 * s0]);
        const p = sh ? P.pencil(e, { sig0: s0, shifter: sh, gap: S.shGap, n: 40 }) : null; if (p) b.push([e, 10 * p.sig[0]]);
      }
      c1.chart.set({ x: { label: 'Energy', unit: 'MeV', min: 60 }, y: { label: 'Spot sigma at the surface', unit: 'mm', min: 0 }, series: [{ name: 'In air, no shifter', color: '--s1', pts: a }, { name: 'After range shifter and gap', color: '--s2', pts: b, dash: [5, 4] }], marks: [{ x: E }], legendAlways: true, label: 'Spot size at the surface against energy' });
      const s0 = P.spotSigmaAir(E, S.sigRef, S.scanL), pc = sh ? P.pencil(E, { sig0: s0, shifter: sh, gap: S.shGap }) : null, sg = pc ? pc.sig[0] : s0, sp = S.spacing, rp = P.ripple(sg, sp), line = [];
      for (let i = 0; i <= 160; i++) { const x = -4 * sp + 8 * sp * i / 160; let f = 0; for (let k = -4; k <= 4; k++) { const u = (x - k * sp) / sg; f += Math.exp(-0.5 * u * u); } line.push([x, 100 * f / (rp.mx || 1)]); }
      c2.chart.set({ x: { label: 'Position across the layer', unit: 'cm' }, y: { label: 'Dose, % of maximum', unit: '%', min: 0, max: 110 }, series: [{ name: 'Sum of spots in a line', color: '--s1', pts: line }], label: 'Dose of a line of equally spaced Gaussian spots' });
      // layers and spots
      const Rt = S.tR + 0, depth = P.rangeOf(E, 'water'), d1 = Math.max(1, depth - 4), nl = Math.max(1, Math.ceil((depth - d1) / S.layerDz) + 1), spotsPerLayer = Math.ceil(Math.PI * Rt * Rt / (sp * sp));
      const eLo = P.energyFor(d1, 'water');
      const rows = [['Spot sigma at surface', mm(sg, 2), 'mm'], ['Spacing / sigma', f1(sp / sg, 2)], ['Ripple on a line', f1(100 * rp.line, 2), '%'], ['Ripple on a square grid', f1(100 * rp.grid, 2), '%'], ['Largest spacing for 2% ripple', mm(P.spacingFor(0.02) * sg, 1), 'mm'],
        ['Layers (4 cm of depth)', String(nl)], ['Spots per layer, from the area', fmt.count(spotsPerLayer)], ['Spots in all layers, from the area', fmt.count(spotsPerLayer * nl)], ['Energy of the shallowest layer', f1(eLo, 1), 'MeV']];
      if (sh) rows.push(['Range shifter water equivalent', mm(P.wet(sh[0], sh[1], E), 1), 'mm'], ['Energy after the shifter', f1(P.scatterSlab(sh[0], sh[1], E).Eout, 1), 'MeV']);
      all.set(rows);
      out('scan-t-sig', mm(sg, 2), sh ? 'after the range shifter and gap' : 'in air, no shifter');
      out('scan-t-line', f1(100 * rp.line, 2), 'square grid ' + f1(100 * rp.grid, 2) + '%');
      out('scan-t-max', mm(P.spacingFor(0.02) * sg, 1), 'set: ' + mm(sp, 1) + NB + 'mm');
      out('scan-t-n', fmt.count(spotsPerLayer), 'about ' + fmt.count(spotsPerLayer * nl) + ' in ' + nl + ' layers');
      out('scan-t-E', f1(eLo, 1), '4' + NB + 'cm less deep');
      said.textContent = 'Spot spacing is ' + f1(sp / sg, 2) + ' times the spot sigma: the dose ' + (100 * rp.line < 0.01 ? 'is flat' : 'ripples by ' + f1(100 * rp.line, 2) + '%') + ' on a line of spots.';
      drawMap(sp, Rt);
    }
    function drawMap(sp, Rt) { mapState.sp = sp; mapState.Rt = Rt; if (mapStage) { mapStage.setWorld({ x0: -(Rt + 1.2), x1: Rt + 1.2, y0: -(Rt + 1.2), y1: Rt + 1.2 }); } }
    const mapText = () => 'Target radius ' + fmt.sig(mapState.Rt, 3) + ' cm, spacing ' + fmt.sig(mapState.sp * 10, 3) + ' mm, ' + fmt.count(mapState.n) + (mapState.n === 1 ? ' spot' : ' spots') + ' drawn';
    const mapStage = U().stage(cv, { world: { x0: -4.2, x1: 4.2, y0: -4.2, y1: 4.2 }, yUp: true, pad: { l: 14, r: 14, t: 14, b: 34 }, aspect: 0.75, minH: 220, maxH: 760, label: 'Spot map for one layer', describe: () => mapText() + '.',
      draw: (g, st) => {
        const sp = mapState.sp, Rt = mapState.Rt, half = Math.ceil(Rt / sp) + 1, c0 = st.toScreen(0, 0);
        g.strokeStyle = BL.css('--screen-dim'); g.lineWidth = 1.5; g.setLineDash([5, 4]); g.beginPath(); g.arc(c0[0], c0[1], st.len(Rt), 0, 2 * Math.PI); g.stroke(); g.setLineDash([]);
        g.fillStyle = BL.css('--ss1'); let n = 0;
        for (let iy = -half; iy <= half; iy++) for (let ix = -half; ix <= half; ix++) {
          const x = ix * sp, y = iy * sp;
          if (x * x + y * y <= Rt * Rt) { const p = st.toScreen(x, y); g.beginPath(); g.arc(p[0], p[1], Math.max(1.6, 0.14 * st.len(sp)), 0, 2 * Math.PI); g.fill(); n++; }
        }
        st.scaleBar({ x: 14, y: st.h - 12 });
        mapState.n = n; if (mapWords.textContent !== mapText()) mapWords.textContent = mapText();
      } });
    ctx.live.charts.push(mapStage);
    bind(draw);
    ctx.rail('Spot pattern', [
      num('pt-scan-sp', 'Spot spacing', S, 'spacing', { min: 0.1, max: 2, step: 0.05, unit: 'cm' }, drawAll),
      num('pt-scan-dz', 'Layer spacing (depth)', S, 'layerDz', { min: 0.1, max: 2, step: 0.1, unit: 'cm' }, drawAll),
      num('pt-scan-r', 'Target radius', S, 'tR', { min: 0.5, max: 10, step: 0.5, unit: 'cm' }, drawAll)]);
    ctx.rail('Range shifter', [
      num('pt-scan-sht', 'Range shifter thickness', S, 'shT', { min: 0, max: 80, step: 5, unit: 'mm' }, drawAll),
      sel('pt-scan-shmat', 'Range shifter material', S, 'shMat', [['pmma', 'PMMA'], ['plastic', 'Plastic'], ['water', 'Water']], drawAll),
      num('pt-scan-shgap', 'Air gap, shifter to surface', S, 'shGap', { min: 0, max: 60, step: 1, unit: 'cm' }, drawAll)]);
    ctx.rail('Scanning system', [
      num('pt-scan-sig', 'Spot sigma at 150 MeV, in vacuum', S, 'sigRef', { min: 0.05, max: 2, step: 0.05, unit: 'cm' }, drawAll),
      num('pt-scan-L', 'Air path to the surface', S, 'scanL', { min: 0, max: 200, step: 5, unit: 'cm' }, drawAll)]);
    return h('div', { class: 'wb-slot' },
      ctx.card('The scanning system', [prose('The spot size in vacuum falls with energy because the emittance of the beam (its product of size and divergence) shrinks as the proton gets stiffer: sigma scales as 1 / sqrt(βγ) for fixed focusing. Scattering in the air path then adds back, most at low energy, and a range shifter (needed to reach shallow targets when the lowest delivered energy is above the one required) adds a lot more, growing with the air gap behind it. The value of sigma at 150 MeV is yours to set: it is a machine property.')]),
      h('div', { class: 'wb-slot' }, ctx.card('Spot size against energy', [c1.box]), ctx.card('Spot spacing and ripple', [all, prose('Neighbouring Gaussian spots add to a flat plateau only when they overlap enough. A spacing of 1.5 sigma or less leaves a ripple well below 1%, 2 sigma gives about 2%, and beyond that the ripple climbs steeply (the readouts give the numbers for your settings). On a square grid the ripple in two directions multiplies. A spacing near the spot sigma keeps the dose uniform even if a spot is a little out of place.')])),
      ctx.card('Spot map for one layer', [prose('A circular target of the radius above, with spots on a square grid at the chosen spacing. Each layer has its own energy; the layers are spaced by about the width of the pristine peak so that the sum is flat in depth (see the topic Spread-out peak).')]));
  }

  // ---------- uncertainty and robustness ----------
  BUILD.robust = function (ctx) {
    const S = ctx.S, live = ctx.live, c1 = chartBox(ctx, 0.6, 420), c2 = chartBox(ctx, 0.5, 280), c3 = chartBox(ctx, 0.6, 420);
    const out = readouts(ctx, [['rob-t-unc', 'Range uncertainty', 'mm'], ['rob-t-min', 'Lowest target dose, under-range', '%'], ['rob-t-max', 'Highest organ dose, over-range', '%'], ['rob-t-lat', 'Organ lateral dose, worst shift', '%']]);
    const said = statusLine(ctx, 'pt-rob-out');
    const mcOut = h('div', { id: 'pt-rob-mc' }), mcStat = h('p', { class: 'small', id: 'pt-rob-mcstat', text: 'Not run yet.' });
    const mcRes = live.runs.robust = live.runs.robust || {};
    function draw() {
      const z2 = S.rZ2, mod = Math.min(S.rMod, z2 - 0.5), z1 = z2 - mod, R = z2 + S.rMargin, unc = P.rangeUnc(R, S.rPct, S.rFix);
      const rd = P.robustDepth({ z2: z2, mod: mod, margin: S.rMargin }), zo = z2 + S.rGap, scen = [[0, 'Nominal', '--s1'], [unc, 'Range +' + mm(unc, 0) + ' mm', '--s2'], [-unc, 'Range −' + mm(unc, 0) + ' mm', '--s3']];
      const series = scen.map(s => { const pts = []; for (let z = 0; z <= z2 + 4; z += 0.05) pts.push([z, 100 * rd.f(z, s[0])]); return { name: s[1], color: s[2], pts: pts, dash: s[0] === 0 ? null : [5, 4] }; });
      c1.chart.set({ x: { label: 'Depth in water', name: 'depth', unit: 'cm', min: 0, max: z2 + 4 }, y: { label: 'Dose, % of target dose', unit: '%', min: 0, max: 130 }, series: series,
        marks: [{ x: z1, label: 'target' }, { x: z2, label: 'target end' }, { x: zo, label: 'organ' }], legendAlways: true, label: 'Depth dose for nominal, over-range and under-range scenarios' });
      let tmin = 1e9, omax = 0;
      for (let z = z1; z <= z2 + 1e-9; z += 0.05) tmin = Math.min(tmin, rd.f(z, -unc));
      for (let z = zo; z <= zo + 2; z += 0.05) omax = Math.max(omax, rd.f(z, unc));
      const nominal = 100 * Math.max.apply(null, Array.from({ length: 41 }, (_, i) => rd.f(zo + i * 0.05, 0)));
      out('rob-t-unc', mm(unc, 1), f1(S.rPct, 1) + '% of ' + f1(R, 1) + NB + 'cm + ' + f1(S.rFix, 1) + NB + 'mm');
      out('rob-t-min', f1(100 * tmin, 1), 'range −' + mm(unc, 1) + NB + 'mm');
      out('rob-t-max', f1(100 * omax, 1), 'nominal: ' + f1(nominal, 1) + '%');
      said.textContent = 'Range uncertainty ' + mm(unc, 1) + ' mm. Worst cases: target ' + f1(100 * tmin, 1) + '% (under-range), organ ' + f1(100 * omax, 1) + '% (over-range).';
      // margin trade-off
      const a = [], b = [];
      for (let m = 0; m <= 2.001; m += 0.25) {
        const r = P.robustDepth({ z2: z2, mod: mod, margin: m }), u = P.rangeUnc(z2 + m, S.rPct, S.rFix);
        let t = 1e9, o = 0;
        for (let z = z1; z <= z2 + 1e-9; z += 0.05) t = Math.min(t, r.f(z, -u));
        for (let z = zo; z <= zo + 2; z += 0.05) o = Math.max(o, r.f(z, u));
        a.push([m, 100 * t]); b.push([m, 100 * o]);
      }
      c2.chart.set({ x: { label: 'Extra range beyond the target', unit: 'cm', min: 0 }, y: { label: 'Dose, % of target dose', unit: '%', min: 0, max: 130 },
        series: [{ name: 'Lowest target dose (under-range)', color: '--s1', pts: a }, { name: 'Highest organ dose (over-range)', color: '--s2', pts: b }], marks: [{ x: S.rMargin, label: 'now' }], legendAlways: true, label: 'Worst-case target dose and organ dose against extra range' });
      // lateral
      const E = P.energyFor(z2, 'water'), sg = P.passiveSigma(E, (z1 + z2) / 2, { src: S.pSrc, La: S.pLa, gap: S.pGap }), cs = [[0, 'Nominal', '--s1'], [S.rShift / 10, 'Shift +' + S.rShift + ' mm', '--s2'], [-S.rShift / 10, 'Shift −' + S.rShift + ' mm', '--s3']];
      const ser = cs.map(c => { const pts = []; for (let x = -2; x <= 2; x += 0.04) pts.push([x, 100 * 0.5 * (1 - erf((x - c[0]) / (Math.SQRT2 * sg)))]); return { name: c[1], color: c[2], pts: pts, dash: c[0] === 0 ? null : [5, 4] }; });
      c3.chart.set({ x: { label: 'Distance from the nominal field edge', unit: 'cm' }, y: { label: 'Dose, % of plateau', unit: '%', min: 0, max: 110 }, series: ser, marks: [{ x: S.rLat, label: 'organ' }], legendAlways: true, label: 'Lateral dose profile at the field edge for set-up shifts' });
      const worst = Math.max.apply(null, cs.map(c => 0.5 * (1 - erf((S.rLat - c[0]) / (Math.SQRT2 * sg)))));
      out('rob-t-lat', f1(100 * worst, 1), 'edge sigma ' + mm(sg, 1) + NB + 'mm');
    }
    // density errors through the engine
    function runMC(key) {
      const cases = { bone: { slabs: [['bone', 4, 6]], label: '2 cm of bone at 4 to 6 cm' }, lung: { slabs: [['lung', 4, 10]], label: '6 cm of lung at 4 to 10 cm' }, none: { slabs: [], label: 'water only' } }, cs = cases[key];
      const n = 20000, b = MCB[key][0], word = MCB[key][1];
      runFace(b, true, '');
      // they change nothing on the stage: it stays as it is, and the line beside the buttons tells of the run
      ctx.run({ aside: true, label: 'Monte Carlo, ' + cs.label, n: n, job: P.mcJob({ E: 150, h: 0.1, tune: true, slabs: cs.slabs, seed: 11 }),
        tick: job => { mcStat.textContent = 'Running ' + cs.label + ': ' + fmt.int(Math.min(job.n, n)) + ' of ' + fmt.int(n) + ' histories.'; },
        end: () => runFace(b, false, word),
        halted: w => { mcStat.textContent = w + '.' + (mcRes.none || mcRes.bone || mcRes.lung ? ' The table below is from the runs before.' : ''); },
        done: r => {
          const thick = cs.slabs.length ? cs.slabs[0][2] - cs.slabs[0][1] : 0, pred = cs.slabs.length ? P.rangeThrough(150, cs.slabs.length ? [['water', cs.slabs[0][1]], [cs.slabs[0][0], thick]] : []).depth : P.rangeOf(150, 'water');
          mcRes[key] = { r80: r.m.r80, se: r.se.r80, n: r.n, pred: pred, wet: cs.slabs.length ? P.wet(cs.slabs[0][0], thick, 150) : 0, thick: thick };
          mcStat.textContent = 'Done: ' + fmt.int(r.n) + ' histories each.'; drawMC();
          return 'Monte Carlo done, ' + cs.label + '. R80 ' + f1(r.m.r80, 2) + ' cm.';
        } });
    }
    function drawMC() {
      BL.clear(mcOut);
      const w = mcRes.none, rows = ['none', 'bone', 'lung'].filter(k => mcRes[k]).map(k => { const r = mcRes[k]; return { c: k === 'none' ? 'Water only' : k === 'bone' ? '2 cm bone' : '6 cm lung', mc: mc(r.r80, r.se, 3), wet: f1(r.pred, 3), dm: w && k !== 'none' ? f1(r.r80 - w.r80, 3) : '–', dw: k === 'none' ? '–' : f1(P.rangeOf(150, 'water') - r.pred, 3) }; });
      if (rows.length) mcOut.appendChild(U().table({ id: 'pt-rob-tbl', caption: 'Range behind a slab, Monte Carlo and water-equivalent thickness', rows: rows, columns: [{ key: 'c', label: 'Case', rowHeader: true }, { key: 'mc', label: 'R80 from Monte Carlo (cm)', num: true }, { key: 'wet', label: 'Range from the WET (cm)', num: true }, { key: 'dm', label: 'MC shift (cm)', num: true }, { key: 'dw', label: 'WET shift (cm)', num: true }] }));
    }
    // the three runs: each button stops its own run while it runs
    const MCB = {};
    for (const [key, word] of [['none', 'Water only'], ['bone', '2 cm bone'], ['lung', '6 cm lung']]) MCB[key] = [U().button({ id: 'pt-rob-run-' + key, label: word, icon: 'play', size: 'small', onClick: () => { if (live.run && live.runKey === key) ctx.stop('Stopped'); else { live.runKey = key; runMC(key); } } }), word];
    ctx.rail('Scenario set-up', [
      num('pt-rob-z2', 'Target distal depth', S, 'rZ2', { min: 4, max: 28, step: 0.5, unit: 'cm' }, draw),
      num('pt-rob-mod', 'Target thickness', S, 'rMod', { min: 1, max: 20, step: 0.5, unit: 'cm' }, draw),
      num('pt-rob-margin', 'Extra range beyond the target', S, 'rMargin', { min: 0, max: 3, step: 0.1, unit: 'cm' }, draw),
      num('pt-rob-gap', 'Organ beyond the target', S, 'rGap', { min: 0, max: 3, step: 0.1, unit: 'cm' }, draw)]);
    ctx.rail('Range error', [
      num('pt-rob-pct', 'Range uncertainty, percentage', S, 'rPct', { min: 0, max: 10, step: 0.5, unit: '% of range' }, draw),
      num('pt-rob-fix', 'Range uncertainty, fixed term', S, 'rFix', { min: 0, max: 5, step: 0.5, unit: 'mm' }, draw)]);
    ctx.rail('Across the beam', [
      num('pt-rob-shift', 'Set-up shift', S, 'rShift', { min: 0, max: 10, step: 0.5, unit: 'mm' }, draw),
      num('pt-rob-lat', 'Organ beside the field edge', S, 'rLat', { min: -1, max: 2, step: 0.1, unit: 'cm' }, draw)]);
    ctx.name('Scenarios'); ctx.panes([{ id: 'depth', title: 'Along the beam', el: c1.box, chart: c1.chart }, { id: 'lat', title: 'Across the beam', el: c3.box, chart: c3.chart }]);
    draw(); drawMC();
    if (mcRes.none || mcRes.bone || mcRes.lung) mcStat.textContent = 'Done: ' + fmt.int(20000) + ' histories each.';
    return h('div', { class: 'wb-slot' },
      ctx.card('How the range uncertainty is entered', [prose('Range uncertainty is entered as a percentage of the range plus a fixed term. The defaults (3.5% and 1 mm) are typical of what is quoted; every institution derives its own recipe from the sources it accepts (CT calibration, image noise, tissue composition, beam model), so treat them as an example and not as a recommendation.')]),
      h('div', { class: 'wb-slot' }, ctx.card('Why the beam does not stop just in front of the organ', [c2.box, prose('Pulling the beam range back from the organ protects it in the nominal plan but, with an uncertain range, the target’s far end then goes underdosed in the under-range scenario; adding range does the opposite. The two worst cases cross: there is no margin that is safe for both, which is why the plan avoids beams that stop just short of a critical organ and uses angles that put the edge of the dose in tissue that tolerates it, or beams from several directions so that no single range error matters.')])),
      ctx.card('Across the beam', [prose('A set-up shift moves the whole dose by the same amount in the patient, so the organ dose beside the edge rises steeply with the shift on a sharp edge. Robust evaluation recomputes the dose for each scenario (shifts in six directions, range up and down) and reports the worst case of every voxel, as a band of dose profiles like this one.')]),
      ctx.card('A density error in the path: engine Monte Carlo', [h('div', { class: 'row' }, MCB.none[0], MCB.bone[0], MCB.lung[0]), mcStat, mcOut,
        prose('150 MeV protons with a slab in the path. The range shift is the slab thickness times (relative stopping power − 1); bone shortens the range by more than a centimetre and lung lengthens it. A wrong density in the planning CT in this path moves the peak by exactly this kind of amount, which is the origin of the percentage term in the range uncertainty.')]));
  };

  // ---------- LET and RBE ----------
  BUILD.biology = function (ctx) {
    const S = ctx.S, c1 = chartBox(ctx, 0.6, 420), c2 = chartBox(ctx, 0.6, 420);
    const out = readouts(ctx, [['let-t-dist', 'LET at the distal 90% + 1.5 mm', 'keV/µm'], ['let-t-mid', 'LET, mid plateau', 'keV/µm'], ['let-t-ent', 'LET, entrance (pristine)', 'keV/µm'], ['let-t-rbe', 'Illustrative RBE at the plateau'], ['let-t-rbed', 'Illustrative RBE at the distal edge']]);
    const said = statusLine(ctx, 'pt-let-status');
    function draw() {
      const R = S.lRange, mod = Math.min(S.lMod, R - 0.5), w = P.sobpWeights({ range: R, mod: mod }), b = w.basis, nz = b.z.length, nume = new Float64Array(nz);
      const E0 = b.energies[0], pl = P.letCurve(E0, 0), pts = [], sob = [], rb = [], dose = [], phys = [];
      for (let k = 0; k < b.curves.length; k++) {
        if (!(w.weights[k] > 1e-9)) continue;
        const lc = P.letCurve(b.energies[k], 0);
        for (let i = 0; i < nz; i++) { const l = lerpAt(lc.z, lc.letD, b.z[i]); if (isFinite(l)) nume[i] += w.weights[k] * b.curves[k][i] * l; }
      }
      const step = Math.max(1, Math.round(0.1 / b.dz));
      for (let i = 0; i < nz; i += step) { if (w.d[i] > 0.05 * w.mean) { const l = nume[i] / w.d[i]; sob.push([b.z[i], l]); const r = 1 + S.lA * l; rb.push([b.z[i], 100 * w.d[i] / w.mean * r / 1.1 ]); } phys.push([b.z[i], 100 * w.d[i] / w.mean]); }
      for (let i = 0; i < pl.z.length; i++) pts.push([pl.z[i], pl.letD[i]]);
      c1.chart.set({ x: { label: 'Depth in water', name: 'depth', unit: 'cm', min: 0 }, y: { label: 'Dose-averaged LET', unit: 'keV/µm', min: 0 }, series: [{ name: 'Pristine peak, ' + f1(E0, 0) + ' MeV', color: '--s1', pts: pts }, { name: 'Spread-out peak', color: '--s2', pts: sob }], legendAlways: true, label: 'Dose-averaged LET against depth' });
      const phys11 = phys.map(p => [p[0], p[1]]), varRbe = rb.map(p => [p[0], p[1]]);
      c2.chart.set({ x: { label: 'Depth in water', name: 'depth', unit: 'cm', min: 0 }, y: { label: 'Dose, % of plateau (RBE 1.1)', unit: '%', min: 0, max: 150 },
        series: [{ name: 'Physical dose × 1.1', color: '--s1', pts: phys11 }, { name: 'Illustrative variable RBE', color: '--s2', pts: varRbe, dash: [5, 4] }], legendAlways: true, label: 'Constant RBE of 1.1 against an illustrative LET-dependent RBE' });
      const lets = sob.map(p => p[1]), mid = lerpAt(sob.map(p => p[0]), lets, R - mod / 2), distal = lerpAt(sob.map(p => p[0]), lets, Math.min(R + 0.15, sob[sob.length - 1][0]));
      const slope = 'slope ' + f1(S.lA, 2) + ' per keV/µm';
      out('let-t-dist', f1(distal, 2), 'spread-out peak');
      out('let-t-mid', f1(mid, 2), 'spread-out peak');
      out('let-t-ent', f1(pl.letD[0], 2), 'at ' + f1(E0, 0) + NB + 'MeV');
      out('let-t-rbe', f1(1 + S.lA * mid, 2), slope);
      out('let-t-rbed', f1(1 + S.lA * distal, 2), slope);
      said.textContent = 'LET rises from ' + f1(mid, 1) + ' keV/µm in the middle of the plateau to ' + f1(distal, 1) + ' keV/µm just beyond the distal 90%.';
    }
    ctx.rail('Spread-out peak', [
      num('pt-let-range', 'Range of the spread-out peak', S, 'lRange', { min: 4, max: 28, step: 0.5, unit: 'cm' }, draw),
      num('pt-let-mod', 'Modulation width', S, 'lMod', { min: 1, max: 20, step: 0.5, unit: 'cm' }, draw)]);
    ctx.rail('Illustrative RBE', [num('pt-let-a', 'Illustrative RBE slope', S, 'lA', { min: 0, max: 0.2, step: 0.01, unit: 'per keV/µm' }, draw)]);
    ctx.name('LET and RBE'); ctx.panes([{ id: 'let', title: 'LET along the peak', el: c1.box, chart: c1.chart }, { id: 'rbe', title: 'Biological dose', el: c2.box, chart: c2.chart }]);
    draw();
    return h('div', { class: 'wb-slot' },
      h('div', { class: 'wb-slot' }, ctx.card('Dose-averaged LET', [prose('LET is computed from the engine’s stopping power for primary protons: at each depth the stopping power is averaged over the protons that reach it, weighted by the dose they deposit (S<sup>2</sup> over S). It is small in the entrance region, a few times larger at the end of a spread-out peak, and highest just beyond the distal 90% where only the slowest protons remain. This is the engine’s unrestricted stopping power, not a track-segment or scored LET.')]),
        ctx.card('Constant and variable RBE', [prose('<b>Illustrative only.</b> Clinical practice uses a constant relative biological effectiveness of 1.1 (ICRU Report 78, 2007), so the prescribed dose is 1.1 times the physical dose. Measurements in cells show a higher effect at the distal end, rising with LET. The orange curve is a straight line in LET, with a slope you choose (the default gives a value near 1.1 on the plateau); it is not a published model and not a prediction. Its message is qualitative: the biological range is a little longer than the physical range, and the effect sits where the organ at risk may be.')])),
      ctx.card('Secondary neutrons', [prose('A proton beam makes neutrons in the nozzle (passive scattering: scatterer, modulator, aperture, compensator) and in the patient. Scanning makes fewer in the nozzle because there is little material in the beam, so the whole-body dose from neutrons is smaller than from passive scattering. <b>This engine does not transport neutrons</b>: the energy it books as lost in nuclear interactions is deposited as if the products stayed in place; it is not a neutron dose estimate.')]));
  };

  // ---------- CT to stopping power ----------
  BUILD.ct = function (ctx) {
    const S = ctx.S, c1 = chartBox(ctx, 0.6, 420), c2 = chartBox(ctx, 0.6, 420);
    const out = readouts(ctx, [['ct-t-worst', 'Largest error of your curve', '%'], ['ct-t-dr', 'Range error from the curve error', 'mm'], ['ct-t-range', 'Range in water', 'cm']]);
    const said = statusLine(ctx, 'pt-ct-out');
    const tbl = U().table({ id: 'pt-ct-points', caption: 'Tissue substitutes and the calibration points', columns: [{ key: 'm', label: 'Material', rowHeader: true }, { key: 'use', label: 'Calibration point' }, { key: 'rho', label: 'Density (g/cm³)', num: true }, { key: 'I', label: 'I (eV)', num: true }, { key: 'hu', label: 'CT number (HU)', num: true }, { key: 'rsp', label: 'Stopping power / water', num: true }], rows: [] });
    const KEYS = ['air', 'lung', 'plastic', 'water', 'pmma', 'graphite', 'bone', 'aluminium'];
    const useBox = key => U().toggle({ id: 'pt-ct-use-' + key, label: P.matName(key), check: true, value: !!S.cUse[key], onChange: v => { S.cUse = Object.assign({}, S.cUse, { [key]: v }); draw(); } });
    function draw() {
      const E = S.cE, keV = S.cKeV, pts = KEYS.map(k => P.ctPoint(k, E, keV)), use = pts.filter(p => S.cUse[p.key]);
      tbl.setRows(pts.map(p => ({ key: p.key, m: P.matName(p.key), use: S.cUse[p.key] ? 'yes' : 'no', rho: f1(p.rho, 3), I: f1(p.I, 1), hu: f1(p.hu, 0), rsp: f1(p.rsp, 4) })));
      const cal = use.length >= 2 ? P.calibration(use.map(p => [p.hu, p.rsp])) : null;
      const fam = [];
      const sweeps = [['lung', 'Lung, density varied', 0.15, 1.6, '--s3'], ['bone', 'Bone, density varied', 0.5, 1.2, '--s4']];
      const series = [], err = [];
      let worst = 0, worstAt = '';
      for (const sw of sweeps) {
        const t = [], e = [];
        for (let i = 0; i <= 24; i++) { const ds = sw[2] + (sw[3] - sw[2]) * i / 24, p = P.mixture([[sw[0], 1]], E, keV, ds); t.push([p.hu, p.rsp]); if (cal) { const er = 100 * (cal(p.hu) / p.rsp - 1); e.push([p.hu, er]); if (Math.abs(er) > Math.abs(worst)) { worst = er; worstAt = sw[1] + ', ' + f1(p.hu, 0) + ' HU'; } } }
        series.push({ name: sw[1], color: sw[4], pts: t }); err.push({ name: sw[1], color: sw[4], pts: e });
      }
      const line = []; if (cal) for (let hu = -1000; hu <= 2300; hu += 50) line.push([hu, cal(hu)]);
      series.unshift({ name: 'Your calibration (' + use.length + ' points)', color: '--s1', pts: line, dash: [5, 4] });
      c1.chart.set({ x: { label: 'CT number', unit: 'HU', min: -1000, max: 2300 }, y: { label: 'Relative stopping power', min: 0, max: 2.4 }, series: series, legendAlways: true, label: 'Relative stopping power against CT number: calibration and the true values' });
      c2.chart.set({ x: { label: 'CT number', unit: 'HU', min: -1000, max: 2300 }, y: { label: 'Calibration − true, %', unit: '%' }, series: err, legendAlways: true, empty: 'Choose at least two points.', label: 'Error of the calibration against CT number' });
      const R = P.rangeOf(E, 'water'), dr = S.cErr / 100 * S.cPath;
      const from = f1(S.cErr, 1) + '% curve error over ' + f1(S.cPath, 0) + NB + 'cm';
      out('ct-t-worst', cal ? f1(worst, 1) : '–', cal ? worstAt : 'choose at least two points', { unit: cal ? '%' : '' });
      out('ct-t-dr', mm(dr, 1), from);
      out('ct-t-range', f1(R, 2), 'at ' + f1(E, 0) + NB + 'MeV');
      said.textContent = 'Range error from a ' + from + ': ' + mm(dr, 1) + ' mm. Largest error of your curve: ' + (cal ? f1(worst, 1) + '% (' + worstAt + ').' : 'choose at least two points.');
    }
    ctx.rail('Energies', [
      num('pt-ct-E', 'Proton energy for the stopping power', S, 'cE', { min: 20, max: 330, step: 10, unit: 'MeV' }, draw),
      num('pt-ct-keV', 'Effective photon energy', S, 'cKeV', { min: 30, max: 150, step: 5, unit: 'keV' }, draw)]);
    ctx.rail('Range error', [
      num('pt-ct-err', 'Curve error', S, 'cErr', { min: 0, max: 10, step: 0.5, unit: '%' }, draw),
      num('pt-ct-path', 'Water-equivalent path', S, 'cPath', { min: 1, max: 40, step: 1, unit: 'cm' }, draw)]);
    ctx.rail('Calibration points', KEYS.map(useBox));      // beside the curve they move
    ctx.name('Calibration'); ctx.panes([{ id: 'cal', title: 'Calibration curve', el: c1.box, chart: c1.chart }, { id: 'err', title: 'Calibration error', el: c2.box, chart: c2.chart }]);
    draw();
    return h('div', { class: 'wb-slot' },
      ctx.card('Tissue substitutes', [h('div', { id: 'pt-ct-tbl' }, tbl), prose('Relative stopping powers come from Bethe’s formula with the mean excitation energy of each material (the engine’s typical values, listed above). Mixtures follow Bragg’s additivity rule: ln I is the electron-weighted mean of ln I of the parts. The CT number is computed from the NIST photon attenuation coefficient at the effective energy above, so it stands in for a scanner and not a real one.')]),
      h('div', { class: 'wb-slot' }, ctx.card('Where the calibration is wrong', [prose('A CT number tells the attenuation of photons, which depends on the electron density and on the atomic number (at kV energies, strongly on Z). Stopping power depends on the electron density and on I. The two do not map one-to-one, so a curve built from tissue substitutes carries an error wherever real tissue differs in composition from the substitutes. The stoichiometric method (Schneider et al., Phys Med Biol 1996) avoids this by fitting the scanner with a few materials of known composition and then computing the CT number and stopping power of real tissues from their elemental tables. Remove the bone or the lung point and watch the error in the missing region.')])),
      ctx.card('Worked number', [prose('A 1% error in the curve is a 1% error in water-equivalent path: 1.6 mm at the end of a 15.8 cm range, the main part of the percentage term of the range uncertainty. Partial volume, beam hardening and noise add to it, so the percentage in practice is larger than the stoichiometric ideal.')]));
  };

  // ---------- heavier ions ----------
  BUILD.ions = function (ctx) {
    const S = ctx.S, c1 = chartBox(ctx, 0.6, 420), tb = h('div', { id: 'pt-ion-tbl' });
    const out = readouts(ctx, [['ion-t-c', 'Carbon fall-off, 80–20%', 'mm'], ['ion-t-Ec', 'Carbon energy per nucleon', 'MeV/u'], ['ion-t-Ehe', 'Helium energy per nucleon', 'MeV/u'], ['ion-t-Ep', 'Proton energy', 'MeV']]);
    const said = statusLine(ctx, 'pt-ion-status');
    function draw() {
      const R = S.iR, rows = [], series = [];
      const cols = { p: '--s1', he: '--s2', c: '--s3' };
      for (const k of ['p', 'he', 'c']) {
        const io = IONS[k], E = P.energyFor(R, 'water', k), c = braggCurve(E, 0, { ion: k }), sg = P.straggling(E, 'water', k), pts = [];
        for (let i = 0; i < c.z.length; i += Math.max(1, Math.round(0.03 / c.dz))) pts.push([c.z[i], 100 * c.d[i] / c.peak]);
        series.push({ name: io.name, color: cols[k], pts: pts });
        rows.push([io.name, f1(E, 0), f1(E / io.A, 1), f1(sg * 10, 2), f1(100 * sg / R, 2), f1(c.falloff * 10, 2), f1(c.ratio, 1)]);
      }
      BL.clear(tb);
      tb.appendChild(U().table({ id: 'pt-ion-table', caption: 'Three ions of the same range', rows: rows, columns: [{ label: 'Ion', rowHeader: true }, { label: 'Total energy (MeV)', num: true }, { label: 'Energy per nucleon (MeV/u)', num: true }, { label: 'Straggling (mm)', num: true }, { label: 'Straggling / range (%)', num: true }, { label: 'Fall-off 80–20% (mm)', num: true }, { label: 'Peak to entrance', num: true }] }));
      const [p, he, c] = rows;
      out('ion-t-c', c[5], 'protons: ' + p[5] + NB + 'mm');
      out('ion-t-Ec', c[2], c[1] + NB + 'MeV in all');
      out('ion-t-Ehe', he[2], he[1] + NB + 'MeV in all');
      out('ion-t-Ep', p[1], 'for the same range');
      said.textContent = 'All three ions stop at ' + f1(R, 0) + ' cm. The distal fall-off is ' + c[5] + ' mm for carbon and ' + p[5] + ' mm for protons.';
      c1.chart.set({ x: { label: 'Depth in water', name: 'depth', unit: 'cm', min: 0, max: R * 1.15 }, y: { label: 'Dose, % of peak', unit: '%', min: 0, max: 105 }, series: series, legendAlways: true, label: 'Bragg curves for protons, helium and carbon ions of the same range' });
    }
    ctx.rail('Beam', [num('pt-ion-R', 'Range in water', S, 'iR', { min: 3, max: 25, step: 1, unit: 'cm' }, draw)]);
    ctx.name('Bragg peaks of three ions'); ctx.stage(c1.box); ctx.wb.trace({ chart: c1.chart });
    draw();
    return h('div', { class: 'wb-slot' },
      h('div', { class: 'wb-slot' }, ctx.card('Scaling from Bethe’s formula', [tb, prose('At the same speed an ion of charge z and mass number A stops with S = z<sup>2</sup> S<sub>p</sub> and a range R = (M / M<sub>p</sub>) / z<sup>2</sup> R<sub>p</sub>. Carbon (z = 6, A = 12) therefore has a range about a third of a proton of the same energy per nucleon, and a carbon beam of 15 cm range needs about 270 to 280 MeV per nucleon (about 3.3 GeV in all, from the table above). Straggling in relative terms scales as 1 / √M, so the carbon peak is narrower by a factor near 3.5 and its fall-off is sharper.')])),
      ctx.card('What is not simulated', [prose('<b>Fragmentation</b>: carbon nuclei break up in nuclear collisions along the path. Lighter fragments travel farther than the primary and make a dose tail beyond the peak that protons do not have. The curves above leave it out, so the carbon peak-to-entrance ratio here is too high, and the tail is absent. <b>Biology</b>: carbon has a much higher LET at the peak, and a relative biological effectiveness there that is greater than at the entrance and depends on the dose, tissue and end point. The engine has no model for it and the page gives no value.')]));
  };

  // ---------- reference dosimetry ----------
  // the picture is the spread-out peak of the topic before, computed by the same code: the reference depth lies in its plateau
  BUILD.dosimetry = function (ctx) {
    const S = ctx.S, c1 = chartBox(ctx, 0.6, 420);
    const out = readouts(ctx, [['dos-t-range', 'Range (distal 90%)', 'cm'], ['dos-t-mod', 'Modulation (p90 to d90)', 'cm'], ['dos-t-flat', 'Flatness (max deviation over the plateau)', '%']]);
    ctx.wb.status('The reference depth is the middle of the plateau.');
    function draw() {
      const w = P.sobpWeights({ range: S.sRange, mod: Math.min(S.sMod, S.sRange - 0.5), spreadPct: S.sSpread }), b = w.basis, pts = [];
      for (let i = 0; i < b.z.length; i += Math.max(1, Math.round(0.05 / b.dz))) pts.push([b.z[i], 100 * w.d[i] / w.mean]);
      c1.chart.set({ x: { label: 'Depth in water', name: 'depth', unit: 'cm', min: 0, max: Math.ceil(S.sRange + 2) }, y: { label: 'Dose, % of plateau mean', unit: '%', min: 0, max: 130 },
        series: [{ name: 'Spread-out peak (least squares weights)', color: '--s1', pts: pts }], marks: [{ x: w.p90, label: 'plateau starts' }, { x: w.d90, label: 'plateau ends' }], legendAlways: true, label: 'Spread-out Bragg peak with the start and the end of its plateau' });
      out('dos-t-range', f1(w.d90, 2), 'the plateau ends here');
      out('dos-t-mod', f1(w.d90 - w.p90, 2), 'width of the plateau');
      out('dos-t-flat', f1(100 * w.flatness, 2), 'over the plateau');
    }
    ctx.rail('Spread-out peak', [
      num('pt-dos-range', 'Range (distal 90%)', S, 'sRange', { min: 3, max: 30, step: 0.5, unit: 'cm' }, draw),
      num('pt-dos-mod', 'Modulation width', S, 'sMod', { min: 0.5, max: 29, step: 0.5, unit: 'cm' }, draw)]);
    ctx.name('Plateau of the spread-out peak'); ctx.stage(c1.box); ctx.wb.trace({ chart: c1.chart });
    draw();
    return h('div', { class: 'wb-slot' },
      ctx.card('The formalism', [prose('Absorbed dose to water in a proton beam of quality Q is found from a calibrated ionisation chamber with the same chain of reasoning as for photons: <b>D<sub>w,Q</sub> = M<sub>Q</sub> · N<sub>D,w,Q<sub>0</sub></sub> · k<sub>Q,Q<sub>0</sub></sub></b>. M<sub>Q</sub> is the reading corrected for temperature and pressure, ion recombination, polarity and the electrometer; N<sub>D,w,Q<sub>0</sub></sub> is the calibration coefficient in the reference quality (cobalt-60 gamma rays in a standards laboratory); k<sub>Q,Q<sub>0</sub></sub> corrects for the difference in beam quality.'),
        prose('For protons the beam quality is described by the residual range: the range minus the depth of measurement. The correction factor combines the ratio of water to air stopping powers, the mean energy to make an ion pair in air, and chamber perturbation factors, each at the proton energy at the point of measurement. For a broad beam, reference conditions are a depth in the middle of a spread-out peak of a specified minimum width, in a field of a specified minimum size, with the chamber placed at the reference depth in a water phantom. For a scanned beam, IAEA TRS-398 Rev. 1 (2024) uses a single-energy layer, measured in the plateau before the peak at 2 g/cm², or at 1 g/cm² if the practical range is below 5 g/cm². The numerical factors are tabulated in the protocol and are not reproduced here.')]),
      ctx.card('Why protons are harder than photons', [prose('The beam quality changes with depth in a pristine peak and a plateau is only flat to a few percent. The stopping power ratio of water to air varies slowly (a few percent over the whole range of clinical energies) but the chamber response also changes where the gradient is steep, so the point of measurement matters at the millimetre scale. The mean energy to make an ion pair is not known as accurately for protons as for photons and electrons, and it is the largest contribution to the uncertainty in the dose. Calorimetry and cross-calibration against a calibrated chamber are the usual checks. In a scanned beam the dose is measured with large plane-parallel chambers over a field of spots, and the integrated charge per layer is reported.')]),
      ctx.card('Where to read more', [prose('IAEA Technical Reports Series No. 398, <i>Absorbed Dose Determination in External Beam Radiotherapy</i>, has the protocol for protons, with the tables; use the current edition. ICRU Report 78 (2007), <i>Prescribing, recording, and reporting proton-beam therapy</i>, covers dose and RBE reporting. The reading lists of this program list further sources.')]));
  };
})();
