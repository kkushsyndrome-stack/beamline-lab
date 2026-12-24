/* Beamline Lab motion and margins: geometric uncertainty, image guidance and motion management as simulations.
 *
 * Pure functions are exposed as BL.motion (seeded random numbers, so every result can be reproduced):
 *   rng, edge, population, residual, coverage, marginFor, recipe, kfactor, blur, penumbra, beamPenumbra, breath,
 *   gate, track, breathingOptions, blurDose, interplay, interplayExpected, fourd, rot6, combine, adaptive.
 * Conventions: lengths in mm, times in s, angles in degrees. "Margin" means the distance from the CTV surface to the 95%
 * isodose of the static plan. The dose edge is a Gaussian (error function) with standard deviation sigp; sigp = 0 is a step.
 * Everything here is a teaching model: the CTV is a sphere (or a slab in one dimension) and the dose region is a larger
 * concentric sphere, so the result is a statement about geometry and blurring, not about any particular treatment plan.
 */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt;
  const U = BL.ui;
  const Z95 = 1.6449;                                   // one-sided 95% point of a normal distribution

  // ---------- numerical helpers ----------
  function rng(seed) {
    let a = (seed >>> 0) || 1, spare = null;
    const u = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const n = () => {
      if (spare !== null) { const s = spare; spare = null; return s; }
      let x, y, r;
      do { x = 2 * u() - 1; y = 2 * u() - 1; r = x * x + y * y; } while (r >= 1 || r === 0);
      const f = Math.sqrt(-2 * Math.log(r) / r); spare = y * f; return x * f;
    };
    return { u: u, n: n };
  }
  function erf(x) {                                      // Abramowitz and Stegun 7.1.26, error below 1.5e-7
    const s = x < 0 ? -1 : 1, a = Math.abs(x), t = 1 / (1 + 0.3275911 * a);
    return s * (1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a));
  }
  const edgeCache = {};
  // E(u): dose fraction at a distance u (mm) outside the nominal 50% edge; a Gaussian edge of width sigp, or a step.
  function edge(sigp) {
    sigp = Math.max(0, sigp || 0);
    if (sigp === 0) return u => (u <= 0 ? 1 : 0);
    const key = sigp.toFixed(4);
    if (edgeCache[key]) return edgeCache[key];
    const L = 5.5 * sigp, step = sigp / 25, n = Math.round(2 * L / step) + 1, tab = new Float64Array(n);
    for (let i = 0; i < n; i++) tab[i] = 0.5 * (1 - erf((-L + i * step) / (sigp * Math.SQRT2)));
    const f = u => { if (u <= -L) return 1; if (u >= L) return 0; const s = (u + L) / step, i = s | 0, w = s - i; return tab[i] * (1 - w) + tab[i + 1] * w; };
    edgeCache[key] = f; return f;
  }

  // ---------- 1. population of patients ----------
  const DIRS = {
    1: [[1], [-1]],
    2: Array.from({ length: 12 }, (_, k) => [Math.cos(k * Math.PI / 6), Math.sin(k * Math.PI / 6)]),
    3: (() => { const d = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], s = 1 / Math.sqrt(3); for (const a of [-1, 1]) for (const b of [-1, 1]) for (const c of [-1, 1]) d.push([a * s, b * s, c * s]); return d; })(),
  };
  // o: P patients, N fractions, dim (1, 2 or 3), Sigma and sigma (mm, per axis), intra (random error after any correction),
  //    meas (imaging measurement error), strategy 'none' | 'nal' | 'enal' | 'online', k (images before the first correction),
  //    alpha (action level for the off-line protocols), every (eNAL imaging interval), thr (on-line action threshold), seed.
  function population(o) {
    o = Object.assign({ P: 500, N: 30, dim: 3, Sigma: 2.5, sigma: 3, intra: 0, meas: 0.8, strategy: 'none', k: 3, alpha: 0, every: 5, thr: 0, seed: 1 }, o);
    const r = rng(o.seed), P = o.P, N = o.N, D = o.dim, x = new Float64Array(P * N * D), sys = new Float64Array(P * D);
    const raw = new Float64Array(N * D), mea = new Float64Array(N * D), mi = new Float64Array(N * D), cor = new Float64Array(N * D), e = new Float64Array(D), c = new Float64Array(D);
    const nrm = (a, off) => { let s = 0; for (let d = 0; d < D; d++) s += a[off + d] * a[off + d]; return Math.sqrt(s); };
    let images = 0;
    for (let p = 0; p < P; p++) {
      for (let d = 0; d < D; d++) { e[d] = o.Sigma * r.n(); sys[p * D + d] = e[d]; }
      for (let i = 0; i < N; i++) for (let d = 0; d < D; d++) { const j = i * D + d; raw[j] = e[d] + o.sigma * r.n(); mi[j] = o.intra * r.n(); mea[j] = raw[j] + o.meas * r.n(); cor[j] = 0; }
      if (o.strategy === 'nal' || o.strategy === 'enal') {
        const k = Math.min(o.k, N); c.fill(0);
        for (let i = 0; i < k; i++) for (let d = 0; d < D; d++) c[d] += mea[i * D + d] / k;
        let applied = Math.sqrt(c.reduce((s, v) => s + v * v, 0)) > o.alpha;
        images += k;
        for (let i = k; i < N; i++) {
          if (o.strategy === 'enal' && i % o.every === o.every - 1) {            // a later image: update the estimate from every measurement so far
            images++;
            c.fill(0); for (let q = 0; q <= i; q++) for (let d = 0; d < D; d++) c[d] += mea[q * D + d] / (i + 1);
            applied = true;
          }
          if (applied) for (let d = 0; d < D; d++) cor[i * D + d] = c[d];
        }
      } else if (o.strategy === 'online') {
        for (let i = 0; i < N; i++) { images++; if (nrm(mea, i * D) > o.thr) for (let d = 0; d < D; d++) cor[i * D + d] = mea[i * D + d]; }
      }
      for (let i = 0; i < N; i++) for (let d = 0; d < D; d++) { const j = i * D + d; x[(p * N + i) * D + d] = raw[j] - cor[j] + mi[j]; }
    }
    return { P: P, N: N, dim: D, x: x, sys: sys, images: images / P, opts: o };
  }
  // Residual systematic (Sigma) and random (sigma) error per axis, as a clinic would estimate them from the positions.
  function residual(pop) {
    const P = pop.P, N = pop.N, D = pop.dim, x = pop.x;
    let within = 0, between = 0, mean = new Float64Array(D);
    const mu = new Float64Array(P * D);
    for (let p = 0; p < P; p++) for (let d = 0; d < D; d++) { let s = 0; for (let i = 0; i < N; i++) s += x[(p * N + i) * D + d]; mu[p * D + d] = s / N; mean[d] += s / N / P; }
    for (let p = 0; p < P; p++) for (let d = 0; d < D; d++) {
      let s = 0; for (let i = 0; i < N; i++) { const v = x[(p * N + i) * D + d] - mu[p * D + d]; s += v * v; }
      within += s / Math.max(1, N - 1); const b = mu[p * D + d] - mean[d]; between += b * b;
    }
    const sig2 = within / (P * D), S2 = between / (P * D) - sig2 / N;
    return { sigma: Math.sqrt(sig2), Sigma: Math.sqrt(Math.max(0, S2)), SigmaRaw: Math.sqrt(between / (P * D)) };
  }
  // Minimum dose on the CTV surface, for every patient, with the dose region fixed and the CTV moving by the daily x.
  // o: R (CTV radius, mm), sigp, level (0.95).
  function coverage(pop, M, o) {
    o = Object.assign({ R: 20, sigp: 3, level: 0.95 }, o);
    const P = pop.P, N = pop.N, D = pop.dim, x = pop.x, E = edge(o.sigp), R = o.R, hf = R + M + (o.sigp > 0 ? Z95 * o.sigp : 0);
    const mins = new Float64Array(P), dirs = DIRS[D].slice(), mv = new Float64Array(D);
    let ok = 0;
    for (let p = 0; p < P; p++) {
      mv.fill(0);
      for (let i = 0; i < N; i++) for (let d = 0; d < D; d++) mv[d] += x[(p * N + i) * D + d] / N;
      let m = 0; for (let d = 0; d < D; d++) m += mv[d] * mv[d];
      m = Math.sqrt(m);
      const all = m > 1e-9 ? dirs.concat([Array.from(mv, v => v / m)]) : dirs;
      let best = 1;
      for (const u of all) {
        let s = 0;
        for (let i = 0; i < N; i++) { let r2 = 0; const o2 = (p * N + i) * D; for (let d = 0; d < D; d++) { const v = x[o2 + d] + R * u[d]; r2 += v * v; } s += E(Math.sqrt(r2) - hf); }
        s /= N; if (s < best) best = s;
      }
      mins[p] = best; if (best >= o.level - 1e-9) ok++;
    }
    return { frac: ok / P, mins: mins };
  }
  // The margin at which a fraction prob of the patients have a minimum CTV dose of at least the level.
  function marginFor(pop, o, prob) {
    prob = prob || 0.9;
    let lo = 0, hi = 8;
    if (coverage(pop, 0, o).frac >= prob) return 0;
    while (coverage(pop, hi, o).frac < prob && hi < 400) hi *= 2;
    for (let it = 0; it < 14; it++) { const mid = (lo + hi) / 2; if (coverage(pop, mid, o).frac >= prob) hi = mid; else lo = mid; }
    return hi;
  }
  // Coefficient of the systematic error for a fraction p of patients: the p point of the chi distribution with dim degrees of freedom.
  function kfactor(dim, p) {
    p = p || 0.9;
    if (dim === 1) { let lo = 0, hi = 6; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (erf(m / Math.SQRT2) < p) lo = m; else hi = m; } return (lo + hi) / 2; }
    if (dim === 2) return Math.sqrt(-2 * Math.log(1 - p));
    let lo = 0, hi = 8; const cdf = r => erf(r / Math.SQRT2) - Math.sqrt(2 / Math.PI) * r * Math.exp(-r * r / 2);
    for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (cdf(m) < p) lo = m; else hi = m; }
    return (lo + hi) / 2;
  }
  // The recipe of van Herk and co-workers and two refinements.
  function recipe(Sigma, sigma, sigp, o) {
    o = Object.assign({ N: 1e9, dim: 3, p: 0.9 }, o);
    const K = kfactor(o.dim, o.p), pen = Z95 * (Math.hypot(sigma, sigp) - sigp);
    return {
      simple: 2.5 * Sigma + 0.7 * sigma,                                       // as published, for a typical photon penumbra
      withPenumbra: K * Sigma + pen,                                           // the same idea with the penumbra of this beam
      fewFractions: K * Math.sqrt(Sigma * Sigma + sigma * sigma / o.N) + pen,  // the mean of N random errors acts like an extra systematic error
      K: K,
    };
  }

  // ---------- profiles: blur and penumbra ----------
  function blur(prof, sigma) {                           // prof = { x: [...], y: [...] } on a uniform grid
    const n = prof.x.length, dx = (prof.x[n - 1] - prof.x[0]) / (n - 1);
    if (!(sigma > 0)) return { x: prof.x.slice(), y: prof.y.slice() };
    const m = Math.ceil(4 * sigma / dx), k = [];
    let ks = 0; for (let i = -m; i <= m; i++) { const v = Math.exp(-0.5 * Math.pow(i * dx / sigma, 2)); k.push(v); ks += v; }
    const y = new Array(n);
    for (let i = 0; i < n; i++) { let s = 0; for (let j = -m; j <= m; j++) { const q = Math.min(n - 1, Math.max(0, i + j)); s += k[j + m] * prof.y[q]; } y[i] = s / ks; }
    return { x: prof.x.slice(), y: y };
  }
  // 20% to 80% width of the right-hand edge of a profile that has a plateau in the middle and a floor outside.
  function penumbra(prof, start) {
    const n = prof.x.length, y = prof.y;
    let i0 = start === undefined ? n >> 1 : start, top = y[i0], floor = y[n - 1];
    const lev = f => floor + f * (top - floor);
    const cross = f => { const L = lev(f); for (let i = i0; i < n - 1; i++) if (y[i] >= L && y[i + 1] < L) return prof.x[i] + (y[i] - L) / (y[i] - y[i + 1]) * (prof.x[i + 1] - prof.x[i]); return NaN; };
    const x20 = cross(0.2), x50 = cross(0.5), x80 = cross(0.8);
    return { x20: x20, x50: x50, x80: x80, w2080: x20 - x80, sigma: (x20 - x80) / 1.6832 };
  }
  // The penumbra of a beam model in this program, read through the beam interface: fs and depth in cm. Returns mm.
  function beamPenumbra(id, depth, fs) {
    const b = BL.beams && BL.beams.get(id);
    if (!b || !b.oar) return null;
    depth = depth === undefined ? 5 : depth; fs = fs || 10;
    const ssd = b.sad - depth, half = fs / 2, xs = [], ys = [];
    for (let x = half - 1.5; x <= half + 1.5 + 1e-9; x += 0.01) { xs.push(x * 10); ys.push(b.oar(x, depth, fs, ssd)); }
    const prof = { x: xs, y: ys }, top = ys[0], fl = ys[ys.length - 1];
    const norm = { x: xs, y: ys.map(v => (v - fl) / (top - fl)) };
    // the helper above scans from the middle, so give it a profile that starts on the plateau
    const p = penumbra(norm, 0);
    return { sigma: Math.abs(p.sigma), w2080: Math.abs(p.w2080), model: b.name };
  }

  // ---------- 4. breathing ----------
  // p(t) = baseline drift + A_k sin^2n(pi (t - t_k) / tau_k), which is the cos^2n model of Lujan et al. with the origin at end-exhale: 0 is end-exhale (long dwell), A is end-inhale (brief); ph = 0 at end-exhale.
  function breath(o) {
    o = Object.assign({ A: 15, tau: 4, n: 2, drift: 0, irr: 0, dur: 60, fs: 25, phase0: 0, seed: 1 }, o);
    const r = rng(o.seed), N = Math.ceil(o.dur * o.fs), t = new Float64Array(N), p = new Float64Array(N), ph = new Float64Array(N), base = new Float64Array(N);
    let tauk = o.tau, Ak = o.A, tk = -o.phase0 * o.tau;
    const fresh = () => { tauk = o.tau * Math.max(0.5, 1 + o.irr * r.n()); Ak = o.A * Math.max(0.3, 1 + o.irr * r.n()); };
    if (o.irr > 0) fresh();
    for (let i = 0; i < N; i++) {
      const ti = i / o.fs; t[i] = ti;
      while (ti >= tk + tauk) { tk += tauk; fresh(); }
      const f = (ti - tk) / tauk; ph[i] = f; base[i] = o.drift / 60 * ti;
      p[i] = base[i] + Ak * Math.pow(Math.abs(Math.sin(Math.PI * f)), 2 * o.n);
    }
    return { t: t, p: p, ph: ph, base: base, fs: o.fs, opts: o };
  }
  const meanOf = a => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]; return a.length ? s / a.length : 0; };
  const sdOf = a => { const m = meanOf(a); let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - m) * (a[i] - m); return a.length > 1 ? Math.sqrt(s / (a.length - 1)) : 0; };
  const rangeOf = a => { let lo = Infinity, hi = -Infinity; for (let i = 0; i < a.length; i++) { if (a[i] < lo) lo = a[i]; if (a[i] > hi) hi = a[i]; } return [lo, hi]; };
  // Gating: beam on while the phase is within win/2 of end-exhale ('phase'), or while the position is inside the lowest
  // fraction win of the range seen in the first planS seconds ('amp'). win >= 1 leaves the beam on all the time.
  function gate(tr, win, mode, planS) {
    const N = tr.p.length, on = new Uint8Array(N), pos = [];
    let lo = Infinity, hi = -Infinity;
    const n0 = Math.min(N, Math.round((planS || 10) * tr.fs));
    for (let i = 0; i < n0; i++) { if (tr.p[i] < lo) lo = tr.p[i]; if (tr.p[i] > hi) hi = tr.p[i]; }
    const lim = lo + win * (hi - lo);
    for (let i = 0; i < N; i++) {
      const f = tr.ph[i], open = win >= 1 ? true : mode === 'amp' ? tr.p[i] <= lim : (f <= win / 2 || f >= 1 - win / 2);
      if (open) { on[i] = 1; pos.push(tr.p[i]); }
    }
    return { on: on, duty: pos.length / N, pos: pos, sd: sdOf(pos), range: rangeOf(pos) };
  }
  // Tracking: the beam follows the target position measured latency (s) ago, with or without a linear prediction.
  function track(tr, latency, predict, loc, seed) {
    const r = rng(seed || 7), L = Math.round(latency * tr.fs), res = [], v = i => (tr.p[i + 1] - tr.p[i - 1]) * tr.fs / 2;
    for (let i = L + 1; i < tr.p.length - 1; i++) {
      const j = i - L; let b = tr.p[j]; if (predict && j > 0) b += latency * v(j);
      res.push(tr.p[i] - b + (loc || 0) * r.n());
    }
    return { pos: res, sd: sdOf(res), range: rangeOf(res) };
  }
  // The smallest margin M (mm) such that a slab target whose centre takes the positions s (field centre c) has at least
  // `level` of the dose at both of its edges, with the 95% isodose of the static plan at the PTV edge.
  function marginFromSamples(s, c, sigp, level) {
    level = level || 0.95;
    const E = edge(sigp), stride = Math.max(1, Math.floor(s.length / 1500)), z = sigp > 0 ? Z95 * sigp : 0;
    const dose = M => { let a = 0, b = 0, n = 0; for (let i = 0; i < s.length; i += stride) { a += E(s[i] - c - M - z); b += E(-(s[i] - c) - M - z); n++; } return Math.min(a, b) / n; };
    if (dose(0) >= level - 1e-9) return 0;
    let lo = 0, hi = 5;
    while (dose(hi) < level && hi < 500) hi *= 2;
    for (let it = 0; it < 30; it++) { const m = (lo + hi) / 2; if (dose(m) >= level - 1e-9) hi = m; else lo = m; }
    return hi;
  }
  // Dose across the CTV (target frame) when the CTV sits at the positions s and the field (half-width hf, 50% edge) is fixed at c.
  function blurDose(s, c, hf, sigp, xs) {
    const E = edge(sigp), stride = Math.max(1, Math.floor(s.length / 800)), out = new Array(xs.length);
    for (let k = 0; k < xs.length; k++) { let a = 0, n = 0; for (let i = 0; i < s.length; i += stride) { a += E(Math.abs(xs[k] + s[i] - c) - hf); n++; } out[k] = a / n; }
    return out;
  }
  // o: R, sigp, gateWin, gateMode, latency, predict, loc, hold (sd of the position between breath-holds, mm).
  function breathingOptions(tr, o) {
    o = Object.assign({ R: 15, sigp: 3, gateWin: 0.3, gateMode: 'phase', latency: 0.2, predict: false, loc: 0.5, hold: 2 }, o);
    const list = [], all = Array.from(tr.p), rg = rangeOf(all), z = o.sigp > 0 ? Z95 * o.sigp : 0;
    const mk = (id, name, s, c, duty, note) => {
      const geo = s.reduce((m, v) => Math.max(m, Math.abs(v - c)), 0), M = marginFromSamples(s, c, o.sigp, 0.95);
      list.push({ id: id, name: name, samples: s, c: c, duty: duty, sd: sdOf(s), range: rangeOf(s), geo: geo, M95: M, field: 2 * (o.R + M), hf: o.R + M + z, note: note || '' });
    };
    mk('free', 'Free breathing, planned on one phase (no motion margin)', all, 0, 1, 'The plan is made on the end-exhale scan, so the target sits at 0 mm in the plan.');
    mk('itv', 'Internal target volume from the full excursion', all, (rg[0] + rg[1]) / 2, 1, 'The field covers the whole range seen in the 4D scan.');
    mk('mid', 'Mid-ventilation: plan on the time-weighted mean position', all, meanOf(all), 1, 'Only the spread of positions about the mean needs a margin.');
    const g = gate(tr, o.gateWin, o.gateMode);
    mk('gate', 'Gating, window ' + Math.round(100 * o.gateWin) + '% (' + (o.gateMode === 'amp' ? 'amplitude' : 'phase') + ')', g.pos.length ? g.pos : [0], g.pos.length ? meanOf(g.pos) : 0, g.duty, 'Beam on only near end-exhale; the treatment takes about 1 / duty cycle times longer.');
    const r = rng(11), hold = []; for (let i = 0; i < 1500; i++) hold.push(o.hold * r.n());
    mk('hold', 'Breath-hold, reproducibility ' + fmt.fix(o.hold, 1) + ' mm', hold, 0, NaN, 'Residual error is the difference between holds, not the breathing.');
    const tk = track(tr, o.latency, o.predict, o.loc);
    mk('track', 'Tracking, latency ' + Math.round(1000 * o.latency) + ' ms' + (o.predict ? ' with prediction' : ''), tk.pos, meanOf(tk.pos), 1, 'The beam follows the target; the residual is what moves during the latency.');
    return list;
  }

  // ---------- 5. interplay ----------
  // A sliding aperture of width gap sweeps a field of width W at speed v (mm/s); the target moves with p(t) along the sweep.
  // The dose at a point fixed in the target is the time integral of the aperture transmission, relative to the ideal g / v.
  function interplay(o) {
    o = Object.assign({ W: 80, gap: 10, speed: 20, sigp: 3, A: 10, tau: 4, n: 2, irr: 0, phase0: 0, seed: 1, dt: 0.02, ys: null }, o);
    const E = edge(o.sigp), Td = (o.W + o.gap) / o.speed, steps = Math.round(Td / o.dt);
    const ys = o.ys || Array.from({ length: 41 }, (_, i) => -o.W / 2 - 10 + i * (o.W + 20) / 40);
    const tr = breath({ A: o.A, tau: o.tau, n: o.n, irr: o.irr, dur: Td + 2 * o.dt, fs: 1 / o.dt, phase0: o.phase0, seed: o.seed });
    const T = u => E(u - o.gap / 2) - E(u + o.gap / 2) + (o.sigp > 0 ? 0 : 0);
    const T2 = o.sigp > 0 ? T : (u => (Math.abs(u) <= o.gap / 2 ? 1 : 0));
    const ideal = o.gap / o.speed, dose = new Array(ys.length).fill(0);
    for (let s = 0; s < steps; s++) {
      const a = -o.W / 2 - o.gap / 2 + o.speed * (s + 0.5) * o.dt, p = tr.p[s];
      for (let k = 0; k < ys.length; k++) dose[k] += T2(ys[k] + p - a) * o.dt;
    }
    return { ys: ys, dose: dose.map(v => v / ideal), Td: Td, ratio: Td / o.tau, opts: o };
  }
  // The dose of the same delivery with no motion, blurred by the distribution of positions of the (regular) breathing cycle.
  function interplayExpected(o) {
    o = Object.assign({ W: 80, gap: 10, speed: 20, sigp: 3, A: 10, tau: 4, n: 2, dt: 0.02, ys: null }, o);
    const E = edge(o.sigp), Td = (o.W + o.gap) / o.speed, steps = Math.round(Td / o.dt);
    const ys = o.ys || Array.from({ length: 41 }, (_, i) => -o.W / 2 - 10 + i * (o.W + 20) / 40);
    const T2 = o.sigp > 0 ? (u => E(u - o.gap / 2) - E(u + o.gap / 2)) : (u => (Math.abs(u) <= o.gap / 2 ? 1 : 0));
    const ps = breath({ A: o.A, tau: o.tau, n: o.n, dur: o.tau, fs: 100 / o.tau }).p, ideal = o.gap / o.speed;
    const out = ys.map(y => { let s = 0; for (let q = 0; q < ps.length; q++) { let d = 0; for (let k = 0; k < steps; k++) d += T2(y + ps[q] - (-o.W / 2 - o.gap / 2 + o.speed * (k + 0.5) * o.dt)) * o.dt; s += d; } return s / ps.length / ideal; });
    return { ys: ys, dose: out };
  }
  function interplayStats(o, nfx) {
    const r = rng((o.seed || 1) * 7 + 3), fr = [];
    let sums = null;
    let mean = null; const inner = (o.W / 2 - o.A - o.gap / 2);
    const rmsIn = (ys, d) => { let s = 0, n = 0; for (let k = 0; k < ys.length; k++) if (Math.abs(ys[k]) <= inner) { s += (d[k] - 1) * (d[k] - 1); n++; } return n ? Math.sqrt(s / n) : NaN; };
    const run = [], avg = [];
    for (let f = 0; f < nfx; f++) {
      const res = interplay(Object.assign({}, o, { phase0: r.u(), seed: (o.seed || 1) + f }));
      fr.push(res.dose); if (!mean) mean = res.dose.map(() => 0);
      for (let k = 0; k < mean.length; k++) mean[k] += res.dose[k];
      run.push(rmsIn(res.ys, res.dose)); avg.push(rmsIn(res.ys, mean.map(v => v / (f + 1))));
      if (f === 0) sums = res;
    }
    return { first: sums, mean: mean.map(v => v / nfx), single: run, avgRms: avg, singleRms: run.reduce((a, b) => a + b, 0) / run.length, fractions: fr };
  }

  // ---------- 6. 4D CT on a moving sphere ----------
  // Cine acquisition in slabs; each slab is imaged repeatedly for one breathing cycle plus a second. The images are sorted into
  // nb bins by phase or by amplitude, and the sphere in each bin is read from the image chosen for each slab.
  function fourd(o) {
    o = Object.assign({ R: 15, A: 15, tau: 4, n: 2, irr: 0.15, seed: 3, slab: 15, thick: 2, nb: 8, mode: 'phase', dtImg: 0.5, couch: 1 }, o);
    const nbins = o.nb, zlo = -o.R - 4, zhi = o.A + o.R + 4, nz = Math.ceil((zhi - zlo) / o.thick), nslab = Math.ceil((zhi - zlo) / o.slab), cine = o.tau + 1;
    const dur = nslab * (cine + o.couch) + 5, tr = breath({ A: o.A, tau: o.tau, n: o.n, irr: o.irr, dur: dur, fs: 50, seed: o.seed });
    const amp = Array.from({ length: nbins }, (_, b) => { const f = b / nbins; return f <= 0.5 ? 2 * f : 2 * (1 - f); });
    const up = b => (b > 0 && b < nbins / 2);
    const zs = Array.from({ length: nz }, (_, i) => zlo + (i + 0.5) * o.thick);
    const dir = i => Math.sign(tr.p[Math.min(tr.p.length - 1, i + 5)] - tr.p[Math.max(0, i - 5)]);
    const bins = [], rr = Array.from({ length: nbins }, () => new Array(nz).fill(0));
    let missing = 0;
    for (let b = 0; b < nbins; b++) {
      for (let j = 0; j < nslab; j++) {
        const t0 = j * (cine + o.couch);
        let best = -1, bc = Infinity;
        for (let t = t0; t < t0 + cine; t += o.dtImg) {
          const i = Math.round(t * tr.fs); if (i >= tr.p.length - 6) break;
          let cost;
          if (o.mode === 'amp') { const a = (tr.p[i] - tr.base[i]) / o.A; cost = Math.abs(a - amp[b]) + ((b > 0 && b !== nbins / 2) && dir(i) !== (up(b) ? 1 : -1) ? 0.5 : 0); }
          else { const d = Math.abs(tr.ph[i] - b / nbins); cost = Math.min(d, 1 - d); }
          if (cost < bc) { bc = cost; best = i; }
        }
        if (o.mode === 'amp' && bc > 0.15) missing++;
        const pst = best >= 0 ? tr.p[best] : 0;
        for (let q = 0; q < nz; q++) {
          if (Math.floor(q * o.thick / o.slab) !== j) continue;
          const d2 = o.R * o.R - Math.pow(zs[q] - pst, 2); rr[b][q] = d2 > 0 ? Math.sqrt(d2) : 0;
        }
      }
      const r = rr[b]; let vol = 0, cz = 0, zmin = Infinity, zmax = -Infinity;
      for (let q = 0; q < nz; q++) if (r[q] > 0) { const a = Math.PI * r[q] * r[q] * o.thick; vol += a; cz += a * zs[q]; zmin = Math.min(zmin, zs[q] - o.thick / 2); zmax = Math.max(zmax, zs[q] + o.thick / 2); }
      bins.push({ b: b, vol: vol, centre: vol ? cz / vol : NaN, length: vol ? zmax - zmin : 0, zmin: zmin, zmax: zmax, volErr: vol / (4 / 3 * Math.PI * Math.pow(o.R, 3)) - 1 });
    }
    const mip = new Array(nz).fill(0), aip = new Array(nz).fill(0);
    for (let q = 0; q < nz; q++) { for (let b = 0; b < nbins; b++) { const a = rr[b][q] * rr[b][q] / (o.R * o.R); if (a > mip[q]) mip[q] = a; aip[q] += a / nbins; } }
    const occ = mip.map((v, q) => (v > 0 ? zs[q] : null)).filter(v => v !== null);
    return { z: zs, r: rr, bins: bins, mip: mip, aip: aip, mipLength: occ.length ? occ[occ.length - 1] - occ[0] + o.thick : 0, trueRange: o.A + 2 * o.R, trueLength: 2 * o.R, missing: missing, trace: tr, opts: o };
  }

  // ---------- 7. six degrees of freedom ----------
  function rotMat(rx, ry, rz) {
    const a = rx * Math.PI / 180, b = ry * Math.PI / 180, c = rz * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cc = Math.cos(c), sc = Math.sin(c);
    return [[cc * cb, cc * sb * sa - sc * ca, cc * sb * ca + sc * sa], [sc * cb, sc * sb * sa + cc * ca, sc * sb * ca - cc * sa], [-sb, cb * sa, cb * ca]];
  }
  const mulv = (m, v) => [m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2], m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2], m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2]];
  // Displacement of the point pt (mm from the isocentre) for the rotation rot = [rx, ry, rz] (degrees) about the isocentre plus a
  // translation tr. If alignOn is a point, the translation is chosen to put that point back where it belongs.
  function rot6(pt, rot, tr, alignOn) {
    const M = rotMat(rot[0], rot[1], rot[2]); let t = tr || [0, 0, 0];
    if (alignOn) { const q = mulv(M, alignOn); t = [alignOn[0] - q[0], alignOn[1] - q[1], alignOn[2] - q[2]]; }
    const q = mulv(M, pt), v = [q[0] + t[0] - pt[0], q[1] + t[1] - pt[1], q[2] + t[2] - pt[2]];
    return { vec: v, disp: Math.hypot(v[0], v[1], v[2]) };
  }

  // ---------- 2. combining components ----------
  // rows: [{ name, Sig: [x, y, z], sig: [x, y, z] }, ...]
  function combine(rows, sigp) {
    const out = { Sigma: [0, 0, 0], sigma: [0, 0, 0], margin: [0, 0, 0], marginPen: [0, 0, 0] };
    for (let a = 0; a < 3; a++) {
      let S = 0, s = 0;
      for (const r of rows) { S += r.Sig[a] * r.Sig[a]; s += r.sig[a] * r.sig[a]; }
      out.Sigma[a] = Math.sqrt(S); out.sigma[a] = Math.sqrt(s);
      const rc = recipe(out.Sigma[a], out.sigma[a], sigp === undefined ? 3 : sigp);
      out.margin[a] = rc.simple; out.marginPen[a] = rc.withPenumbra;
    }
    return out;
  }

  // ---------- 8. adaptive: anatomical drift over the course ----------
  // Each patient's anatomy drifts linearly over the course by a total d_p (random direction, size mean + sd * n). A re-plan after
  // fraction F re-centres the dose on the anatomy as it then is.
  function adaptive(o) {
    o = Object.assign({ P: 400, N: 30, Sigma: 2, sigma: 2.5, drift: 4, driftSd: 1.5, margin: 6, R: 20, sigp: 3, F: 10, seed: 5 }, o);
    const pop = population({ P: o.P, N: o.N, dim: 3, Sigma: o.Sigma, sigma: o.sigma, seed: o.seed }), r = rng(o.seed + 99), P = o.P, N = o.N;
    const dv = new Float64Array(P * 3);
    for (let p = 0; p < P; p++) { let u = [r.n(), r.n(), r.n()], m = Math.hypot(u[0], u[1], u[2]) || 1; const tot = Math.max(0, o.drift + o.driftSd * r.n()); for (let d = 0; d < 3; d++) dv[p * 3 + d] = u[d] / m * tot; }
    const build = F => {
      const x = new Float64Array(pop.x);
      for (let p = 0; p < P; p++) for (let i = 0; i < N; i++) for (let d = 0; d < 3; d++) {
        const ramp = (i + 1) / N, keep = F > 0 && i >= F ? F / N : 0;
        x[(p * N + i) * 3 + d] += dv[p * 3 + d] * (ramp - keep);
      }
      return Object.assign({}, pop, { x: x });
    };
    const co = { R: o.R, sigp: o.sigp }, none = coverage(build(0), o.margin, co), chosen = coverage(build(o.F), o.margin, co);
    const sweep = [];
    for (let F = 2; F < N; F += Math.max(1, Math.round(N / 14))) sweep.push([F, coverage(build(F), o.margin, co).frac]);
    return { none: none.frac, replan: chosen.frac, sweep: sweep, noneMin: meanOf(none.mins), replanMin: meanOf(chosen.mins) };
  }

  BL.motion = { rng: rng, erf: erf, edge: edge, population: population, residual: residual, coverage: coverage, marginFor: marginFor, kfactor: kfactor, recipe: recipe,
    blur: blur, penumbra: penumbra, beamPenumbra: beamPenumbra, breath: breath, gate: gate, track: track, marginFromSamples: marginFromSamples, blurDose: blurDose,
    breathingOptions: breathingOptions, interplay: interplay, interplayExpected: interplayExpected, interplayStats: interplayStats, fourd: fourd, rot6: rot6,
    combine: combine, adaptive: adaptive, Z95: Z95 };

  // =====================================================================================================================
  // The page
  // =====================================================================================================================
  BL.addSection('planning', 'motion', 'Motion and margins', 50, ['romp']);
  BL.addPresets('motion', [
    { id: 'population', title: 'Population: systematic and random set-up errors, 30 fractions' },
    { id: 'recipe', title: 'The margin recipe and where it breaks' },
    { id: 'combine', title: 'Combining uncertainties into a margin per axis' },
    { id: 'igrt', title: 'Image-guidance strategies on one population' },
    { id: 'breathing', title: 'Breathing: ITV, mid-ventilation, gating, breath-hold, tracking' },
    { id: 'gating', title: 'Gating: duty cycle against residual motion' },
    { id: 'interplay', title: 'Interplay: sliding-window delivery on a moving target' },
    { id: 'fourd', title: '4D CT: sorting artefacts on a moving sphere' },
    { id: 'rotation', title: 'Rotations in a single-isocentre multi-target set-up' },
    { id: 'adaptive', title: 'Adaptive: anatomical drift and a re-plan' },
    { id: 'own', title: 'Your own breathing trace: density, gating and margins' }]);
  BL.addRefs({
    vanherk2000: { cite: 'van Herk M, Remeijer P, Rasch C, Lebesque JV. The probability of correct target dosage: dose-population histograms for deriving treatment margins in radiotherapy. Int J Radiat Oncol Biol Phys 2000;47:1121-1135.', kind: 'paper', free: false, checked: true },
    lujan1999: { cite: 'Lujan AE, Larsen EW, Balter JM, Ten Haken RK. A method for incorporating organ motion due to breathing into 3D dose calculations. Med Phys 1999;26:715-720.', kind: 'paper', free: false, checked: true },
  });

  // ---------- missions and predictions ----------
  // Every call is guarded: the mission framework and BL.ui.predict may be missing (the Node harness, an older build).
  const W3 = {
    reg: false, pred: {},
    add(list) { if (this.reg || !BL.addMission) return; this.reg = true; for (const m of list) { try { BL.addMission(m); } catch (e) { /* one bad mission must not stop the page */ } } },
    done(id, o) { try { if (BL.missions && BL.missions.complete) BL.missions.complete(id, o || {}); } catch (e) { /* ignore */ } },
    prog(id, f, note) { try { if (BL.missions && BL.missions.progress) BL.missions.progress(id, f, note); } catch (e) { /* ignore */ } },
    step(id, i) { try { if (BL.missions && BL.missions.step) BL.missions.step(id, i); } catch (e) { /* ignore */ } },
    // a prediction: the trainee types a number and locks it in; the value the page has computed is then shown at once, and
    // after(v, actual) records it
    predict(o, actual, after) {
      let p = null;
      try { p = U.predict(Object.assign({}, o, { onReveal: r => { if (r && r.predicted !== null && r.predicted !== undefined && after) after(r.predicted, r.actual); } })); } catch (e) { return null; }
      if (!p || !p.el) return null;
      const show = () => { if (p.state() !== 'locked') return; const a = actual(); if (isFinite(a)) { try { p.reveal(a); } catch (e) { /* the card keeps the number */ } } };      // the kit's own listener has locked the number by now
      p.el.addEventListener('click', ev => { if (ev.target.closest && ev.target.closest('#' + o.id + '-lock')) show(); });
      p.el.addEventListener('keydown', ev => { if (ev.key === 'Enter') show(); });
      return p.el;
    },
    miss(v, a) { return Math.abs(v - a) / Math.max(Math.abs(a), 1e-9); },   // relative miss of a prediction: 0 is exact
  };
  const MISSIONS = [
    { id: 'motion-margin90', section: 'motion', title: 'Margin for 90% of patients', level: 1, preset: 'population',
      goal: 'On the population page, set the margin so that at least 90% of the simulated patients get 95% of the dose to the whole CTV, using no more margin than you need (within 1 mm of the least).',
      steps: ['Predict the margin, then check it', 'Change the margin until coverage reaches 90%', 'Stop when more margin buys nothing'],
      hint: 'Systematic error costs about 2.5 times its standard deviation; random error costs far less.',
      learn: 'A systematic error moves the whole dose for the entire course, so the margin has to hold its 90th percentile. A random error only blurs the dose, which is why the same size of random error costs about a third of the margin.',
      stars: ['At least 90% covered', 'Prediction within 15%', 'Margin within 0.5 mm of the least'] },
    { id: 'motion-gate', section: 'motion', title: 'Choose a gating window', level: 2, preset: 'gating',
      goal: 'On the breathing page, pick a gate window and mode that keeps the beam on for at least 40% of the time with the residual motion no more than 5 mm.',
      steps: ['Show the gating option', 'Predict the ITV margin, then check it', 'Choose a window with duty at least 40% and range 5 mm or less'],
      hint: 'A wider window treats faster and lets more motion through; compare gating on phase and on amplitude.',
      learn: 'Gating trades treatment time for smaller residual motion: the narrower the window, the smaller the margin and the longer the session. Gating on amplitude holds the position, phase holds the timing.',
      stars: ['Duty at least 40%, range at most 5 mm', 'Duty at least 50%', 'Duty at least 50% with range at most 4.2 mm'] },
    { id: 'motion-interplay', section: 'motion', title: 'Tame the interplay effect', level: 3, preset: 'interplay',
      goal: 'On the interplay page, with the breathing amplitude at 10 mm or more, change the delivery so that the single-fraction dose error falls below 20%.',
      steps: ['Note the single-fraction error', 'Change the aperture speed or gap', 'Reach under 20% with 10 mm of motion'],
      hint: 'The error depends on how long each point sits under the aperture compared with the breathing period.',
      learn: 'Interplay between a moving aperture and a moving target gives hot and cold spots in one fraction, but the start phase is random, so the error averages out over many fractions. It matters most for few-fraction treatments.',
      stars: ['Single fraction under 20%', 'Single fraction under 15%', 'Also under 3% after the full course'] },
  ];
  W3.add(MISSIONS);

  const DEF = { tab: 'pop',
    pSig: 2.5, pSigma: 3, pM: 7, pN: 30, pSp: 3, pP: 600, pR: 20, pSel: 0,
    cSig: 3, cSigma: 3, cN: 30, cSp: 3,
    iSig: 3, iSigma: 3, iIntra: 1, iMeas: 0.8, iN: 30, iK: 3, iAlpha: 2, iThr: 3, iSp: 3, iMod: 'cbct',
    bA: 15, bTau: 4, bN: 2, bIrr: 0.1, bDrift: 0, bSp: 3, bR: 15, bWin: 30, bMode: 'phase', bLat: 200, bPred: 0, bHold: 2, bSel: 'mid',
    lW: 80, lGap: 10, lSpeed: 20, lA: 10, lTau: 4, lIrr: 0.05, lSp: 3, lNfx: 20,
    fA: 15, fTau: 4, fIrr: 0.2, fR: 15, fMode: 'phase', fBin: 0, fSeed: 3,
    rRx: 1, rRy: 0.5, rRz: 1, rAx: 0, rAy: 0, rAz: 0, rBx: 60, rBy: 30, rBz: 20, rCorr: 'trans', rAlign: 'iso',
    aSig: 2, aSigma: 2.5, aN: 30, aM: 6, aDrift: 4, aDriftSd: 1.5, aF: 10,
    cmb: [['Delineation of the CTV', 2, 2, 2, 0, 0, 0], ['Set-up (bony alignment)', 2, 2, 2, 2.5, 2.5, 2.5], ['Internal organ motion', 1.5, 3, 3, 1.5, 3, 3], ['Intrafraction motion', 0.5, 0.5, 0.5, 1, 1.5, 1.5]] };
  const PRE = {
    population: { tab: 'pop' }, recipe: { tab: 'recipe' }, combine: { tab: 'combine' }, igrt: { tab: 'igrt' },
    breathing: { tab: 'breath', bSel: 'mid' }, gating: { tab: 'breath', bSel: 'gate', bWin: 30, bIrr: 0.1 }, interplay: { tab: 'inter' },
    fourd: { tab: 'fourd' }, rotation: { tab: 'rot' }, adaptive: { tab: 'adapt' }, own: { tab: 'own' } };
  const TABS = [['pop', 'Population'], ['recipe', 'Recipe'], ['combine', 'Combine'], ['igrt', 'Guidance'], ['breath', 'Breathing'], ['inter', 'Interplay'], ['fourd', '4D CT'], ['rot', 'Rotations'], ['adapt', 'Adaptive'], ['own', 'My trace']];
  // one line under the tabs: where to start on each page
  const TRY = { pop: 'Raise the margin until 90% of the patients are covered, then see how much of it is the systematic error.', recipe: 'Switch to one fraction and see where the 2.5 Σ + 0.7 σ recipe stops being safe.',
    combine: 'Edit the uncertainty table and watch the margin for each axis combine in quadrature.', igrt: 'Compare no imaging, off-line correction and on-line correction on the same population.',
    breath: 'Choose Gating and narrow the window: the residual motion falls and the beam-on time grows.', inter: 'Make the aperture faster or narrower and watch the single-fraction error against the average.',
    fourd: 'Switch the sorting between phase and amplitude and look for the artefacts on the sphere.', rot: 'Add a small rotation and see how far it moves a target 60 mm from the isocentre.',
    adapt: 'Move the drift and see when a re-plan pays for itself.', own: 'Load your own breathing trace, or the sample, and see its density, gating trade-off and margins.' };
  const IMG = { kv: ['kV planar pair', 1], cbct: ['kV cone-beam CT', 10], mv: ['MV portal pair', 30] };    // typical dose per imaging session, mGy: order of magnitude only

  // the numbers of a page: the ones "Reset set-up", a link or the list of set-ups puts back
  const KEYS = { pop: /^p/, recipe: /^c[A-Z]/, combine: /^c(Sp|mb)$/, igrt: /^i/, breath: /^b/, inter: /^l/, fourd: /^f/, rot: /^r/, adapt: /^a/, own: /^$/ };
  // the set-up that a press on a page's name opens
  const ROUTE = { pop: 'population', recipe: 'recipe', combine: 'combine', igrt: 'igrt', breath: 'breathing', inter: 'interplay', fourd: 'fourd', rot: 'rotation', adapt: 'adaptive', own: 'own' };

  let st = null, tab = 'pop', charts = [], P = null;
  // The lab's numbers are kept under 'motionLab'. Up to 3.0.2 they stood under 'motion', the key of the Motion setting (system or
  // reduce), so opening the lab wiped that choice. A store saved like that is put right on loading: the numbers move, and the choice is
  // read back from its letters, which stand among them as 0, 1, 2 and so on.
  const isObj = o => !!o && typeof o === 'object' && !Array.isArray(o), clone = o => JSON.parse(JSON.stringify(o));
  {
    const was = BL.store.get('motion', undefined);
    if (isObj(was)) {
      const o = Object.assign({}, was); let word = '';
      for (let i = 0; typeof o[i] === 'string'; i++) { word += o[i]; delete o[i]; }
      if (!isObj(BL.store.get('motionLab', undefined))) BL.store.set('motionLab', o);
      BL.store.set('motion', word === 'reduce' ? word : 'system');
    }
  }
  const save = () => BL.store.set('motionLab', st);
  const clampv = (v, a, b) => Math.max(a, Math.min(b, v));
  const para = (t, c) => h('p', { class: c || 'prose', text: t });
  const limits = t => h('p', { class: 'small muted', text: 'Limits of this model. ' + t });
  const f1 = v => fmt.fix(v, 1), f2 = v => fmt.fix(v, 2);
  const pc = v => fmt.fix(100 * v, 0);
  function penBeam() { const p = beamPenumbra('x6', 5, 10); return p ? p.sigma : 3; }
  const line = (x0, x1, f, n) => Array.from({ length: n }, (_, i) => { const x = x0 + (x1 - x0) * i / (n - 1); return [x, f(x)]; });
  const fill = (el, kids) => { BL.clear(el); for (const k of [].concat(kids)) if (k) el.appendChild(k); return el; };
  // a symbol keeps its case where labels are set in capitals: 'Recipe {2.5 Σ + 0.7 σ}'
  const lab = t => (typeof t === 'string' && t.indexOf('{') >= 0 ? t.split(/[{}]/).map((q, i) => (i % 2 ? h('span', { class: 'sym', text: q }) : q)) : t);
  const symHtml = t => String(t).replace(/σp|[Σσ]|mGy|\bmm\b/g, '<span class="sym">$&</span>');
  // table(id, caption, heads, rows, { text: the columns that hold words, stack }): the first column names the row; rows are arrays, or { cells, on } for a marked row
  const table = (id, caption, head, rows, o) => {
    o = o || {};
    return U.table({ id: id, caption: caption, stack: o.stack, rows: rows.map(r => (Array.isArray(r) ? r : Object.assign({ cls: r.on ? 'mo-hl' : null }, r.cells.reduce((m, v, i) => { m['c' + i] = v; return m; }, {})))).map(r => (Array.isArray(r) ? r.reduce((m, v, i) => { m['c' + i] = v; return m; }, {}) : r)),
      columns: head.map((t, k) => ({ key: 'c' + k, label: t, labelHtml: symHtml(t), num: k > 0 && !(o.text || []).includes(k), rowHeader: k === 0 })) });
  };
  // ---- read-outs: ro() describes one; readouts(put) draws a list of them and, while the labels stay, only writes what changed
  const ro = (label, value, unit, sub) => ({ label: label, value: typeof value === 'string' ? value.replace(/^-(?=0(\.0+)?$)/, '').replace(/^-/, '−') : value, unit: unit || '', sub: sub || '' });
  function readouts(put) {
    let key = null, els = [];
    return list => {
      list = (list || []).filter(Boolean);
      const k = list.map(t => t.label).join('|');
      if (k === key) { list.forEach((t, i) => els[i].update({ value: t.value, unit: t.unit, sub: t.sub })); return; }
      key = k; els = list.map(t => U.tile({ label: lab(t.label), value: t.value, unit: t.unit, sub: t.sub })); put(els);
    };
  }
  const compact = () => !!(U.tier && U.tier() === 'compact');
  /* A picture of bars, for pages whose result is a few numbers to compare: rows of named groups, each with one bar per item, drawn
   * from values the page has already computed. set({ label, unit, axis, items: [{ name, c }], groups: [{ name, v: [..], t: [..], on }] }):
   * c is a stage colour token, v the lengths, t the words at the ends of the bars (left out: the value to one decimal), on: the
   * group the trainee has chosen, marked by a triangle and a bold name, keep: a group that stays when a small picture has no room
   * for all of them. */
  class Bars {
    constructor(el, o) {
      this.spec = null; const cv = h('canvas', { id: o.id || null }); el.appendChild(cv);
      this.S = U.stage(cv, { label: o.name, zoom: false, height: w => this.tall(w), minH: 200, maxH: 1400, describe: () => this.describe(), draw: (c, S) => this.paint(c, S) });
    }
    set(spec) { this.spec = spec; this.S.redraw(); this.S.say(); }
    destroy() { this.S.destroy(); }
    tall(w) { const s = this.spec, n = s ? s.items.length : 1; return compact() ? Math.max(250, w * 0.72, U.px(90) + (s ? s.groups.length : 1) * U.px(26 + 17 * n)) : 1400; }
    word(g, i) { return g.t && g.t[i] !== undefined ? g.t[i] : fmt.fix(g.v[i], 1); }
    // the rows there is room for: all of them, or first the chosen one, then those marked keep, then the rest, in their own order
    rows(m) { const g = this.spec.groups, rank = q => (q.on ? 0 : q.keep ? 1 : 2); return g.length <= m ? g : g.map((q, i) => [q, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).slice(0, m).sort((a, b) => a[1] - b[1]).map(q => q[0]); }
    // words cut to the room they have
    cut(t, room, o) { if (this.S.textWidth(t, o) <= room) return t; let k = t.length; while (k > 1 && this.S.textWidth(t.slice(0, k).trim() + '…', o) > room) k--; return t.slice(0, k).trim() + '…'; }
    describe() { const s = this.spec; return s ? s.label + '. ' + s.groups.map(g => g.name + ': ' + s.items.map((q, i) => (isFinite(g.v[i]) ? (s.items.length > 1 ? q.name + ' ' : '') + this.word(g, i) : '')).filter(Boolean).join(', ')).join('. ') + (s.unit ? ', in ' + s.unit : '') + '.' : 'Nothing to show yet.'; }
    paint(c, S) {
      const s = this.spec; if (!s) return;
      const px = U.px, fs = px(12), w = S.w, hh = S.h, ink = BL.css('--screen-ink'), dim = BL.css('--screen-dim'), n = s.items.length;
      let x = 16, y = px(20);
      if (n > 1) for (const q of s.items) {                           // the key, in rows across the top
        const tw = 26 + S.textWidth(q.name);
        if (x > 16 && x + tw > w - 12) { x = 16; y += px(20); }
        c.fillStyle = BL.css(q.c); c.fillRect(x, y - 5, 18, 10); S.text(q.name, x + 26, y, { baseline: 'middle', weight: 400, color: ink, halo: false }); x += tw + 20;
      }
      const wrap = (t, m) => { const out = []; let cur = ''; for (const q of t.split(' ')) { const z = cur ? cur + ' ' + q : q; if (cur && S.textWidth(z, { size: 13, weight: 600 }) > m) { out.push(cur); cur = q; } else cur = z; } if (cur) out.push(cur); return out; };
      // a row needs its name and bars of a few pixels; where the stage is too low for every row (a phone with large text) some are left to the table
      const top = n > 1 ? y + px(18) : px(14), bottom = hh - px(30) - fs, side = w > px(560), head = side ? 0 : fs + 6, thin = px(4), G = this.rows(Math.max(1, Math.floor((bottom - top) / (side ? fs + 6 : head + n * thin + px(2))))), names = G.map(g => (side ? wrap(g.name, w * 0.3) : [g.name])), all = [].concat.apply([], G.map(g => g.v)).filter(v => isFinite(v));
      const max = Math.max.apply(null, all.concat([1e-9])), L = side ? Math.max.apply(null, names.map(q => Math.max.apply(null, q.map(t => S.textWidth(t, { size: 13, weight: 600 }))))) + 36 : 16;
      const step = (bottom - top) / G.length, gap = Math.max(px(2), Math.min(px(8), step - head - n * thin)), bh = Math.max(px(3), Math.min(px(30), (step - head - gap) / n)), tight = (n > 1 || !side) && bh < px(14), num = { mono: true, size: 13 }, both = g => s.items.map((q, i) => (isFinite(g.v[i]) ? this.word(g, i) : '')).filter(Boolean).join('  ');      // bars too thin for a number each share one line, in the order of the key (beside the name on a phone)
      const endW = Math.max.apply(null, G.map(g => (tight ? (side ? S.textWidth(both(g), { mono: true, size: 13 }) : 0) : Math.max.apply(null, g.v.map((v, i) => (isFinite(v) ? S.textWidth(this.word(g, i), { mono: true, size: 13 }) : 0)))))) + 14, pw = Math.max(40, w - L - endW - 10), sx = v => L + pw * Math.max(0, v) / max;
      const step0 = U.nice(max / Math.max(2, Math.floor(pw / px(90))));
      c.lineWidth = 1;
      for (let v = 0; v <= max * 1.0001; v += step0) { const gx = Math.round(sx(v)) + 0.5; c.strokeStyle = BL.css(v ? '--screen-grid' : '--screen-line'); c.beginPath(); c.moveTo(gx, top); c.lineTo(gx, bottom); c.stroke(); S.text(fmt.sig(v, 3), gx, bottom + 6, { baseline: 'top', align: 'center', mono: true, weight: 400, color: dim, halo: false }); }
      if (s.unit) S.text(s.axis || s.unit, L + pw, bottom + 8 + fs, { baseline: 'top', align: 'right', weight: 400, color: dim, halo: false });
      if (G.length < s.groups.length) S.text(G.length + ' of ' + s.groups.length + ' shown', 16, bottom + 8 + fs, { baseline: 'top', weight: 400, color: dim, halo: false });
      G.forEach((g, j) => {
        const y0 = top + j * step, yb = y0 + head + (step - head - bh * n) / 2, nl = names[j].length, to = { baseline: 'middle', size: 13, weight: g.on ? 600 : 500, color: ink, halo: false };
        if (side) names[j].forEach((t, q) => S.text(t, L - 14, y0 + step / 2 + (q - (nl - 1) / 2) * (fs + 4), Object.assign({ align: 'right' }, to))); else { const nx = g.on ? 30 : 16; S.text(this.cut(g.name, w - 12 - nx - (tight ? S.textWidth(both(g), num) + 12 : 0), to), nx, yb - 4 - fs / 2, to); }
        if (g.on) { const tx = side ? L - 10 : 16, ty = side ? y0 + step / 2 : yb - 4 - fs / 2; c.fillStyle = ink; c.beginPath(); c.moveTo(tx, ty - 5); c.lineTo(tx + 8, ty); c.lineTo(tx, ty + 5); c.closePath(); c.fill(); }
        for (let i = 0; i < n; i++) {
          if (!isFinite(g.v[i])) continue;
          const by = yb + i * bh, x1 = sx(g.v[i]);
          c.fillStyle = BL.css(s.items[i].c); c.fillRect(L + 1, by + bh * 0.12, Math.max(1, x1 - L - 1), bh * 0.76);
          if (!tight) S.text(this.word(g, i), x1 + 8, by + bh / 2, { baseline: 'middle', mono: true, size: 13, color: ink });
        }
        if (tight && !side) S.text(both(g), w - 12, yb - 4 - fs / 2, { align: 'right', baseline: 'middle', mono: true, size: 13, color: ink });
        else if (tight) S.text(both(g), sx(Math.max.apply(null, g.v.filter(v => isFinite(v)).concat(0))) + 8, yb + bh * n / 2, { baseline: 'middle', mono: true, size: 13, color: ink });
      });
    }
  }
  // ---- a page places its parts through P (see page()). It builds its controls once; a change recomputes and rewrites the
  // pictures, the read-outs and the tables (P.update), so the focus stays on the control in use
  function page(wb) {
    const p = { wb: wb, f: {}, update: null };
    p.rail = (title, kids, o) => { const g = U.group(title, kids, o); wb.rail.appendChild(g); return g; };
    p.panel = (title, body, o) => { const q = U.panel(title, body, o); wb.panels.appendChild(q); return q; };
    p.all = (title, body, id) => p.panel(title, body, { span: 'all', id: id });
    p.stage = (list, layout) => {
      const out = [], panes = list.map(q => {
        const el = h('div', { id: 'mo-pic-' + q[0] }), c = q[2] === 'bars' ? new Bars(el, { id: 'mo-cv-' + q[0], name: q[1] }) : new BL.Chart(el, { screen: true, fill: true, aspect: 0.6, minH: 160, maxH: 1400 });
        charts.push(c); out.push(c); return { id: q[0], title: q[1], short: q[4], el: el, caption: q[3] };
      });
      wb.panes(panes, layout ? { layout: layout } : undefined);
      const curve = out.find(c => c instanceof BL.Chart); if (curve) wb.trace({ chart: curve });      // the page's first curve is the one the Trace button walks
      return out;
    };
    p.strip = readouts(els => { if (els.length) wb.strip.set(els, { lead: 0 }); else wb.strip.clear(); });
    p.more = id => { const el = U.tiles([], { dense: true, id: id || null }); p.panel('More read-outs', [el]); return readouts(els => fill(el, els)); };
    p.say = (text, chip) => wb.status(h('span', { id: 'mo-status', text: text }), chip ? { chip: chip } : null);
    return p;
  }
  const changed = () => { save(); if (P && P.pen) P.pen(); if (P && P.update) P.update(); };
  function numIn(key, label, min, max, step, unit) { return (P.f[key] = U.number({ id: 'mo-' + key, label: label, value: st[key], min: min, max: max, step: step, unit: unit, onChange: v => { st[key] = v; changed(); } })); }
  function segIn(key, label, items) { const num = typeof items[0][0] === 'number'; return U.seg({ id: 'mo-' + key, label: label, items: items, value: st[key], block: true, onChange: v => { st[key] = num ? +v : v; changed(); } }); }
  // three widths of the dose edge, as a list that fills the penumbra box; a width typed there shows as the trainee's own
  function penList(key) {
    const W = { sharp: 0, beam: +penBeam().toFixed(1), lung: +(2 * penBeam()).toFixed(1) }, now = () => Object.keys(W).find(k => W[k] === st[key]) || 'own';
    const el = U.select({ id: 'mo-pen-' + key, label: 'Take the penumbra from', value: now(), items: [['own', 'The value typed above'], ['sharp', 'Sharp edge'], ['beam', '6 MV beam model, 5 cm deep'], ['lung', 'Lung, about twice as wide']], onChange: v => { if (v in W && st[key] !== W[v]) { st[key] = W[v]; P.f[key].value = st[key]; } changed(); } });
    P.pen = () => { if (el.value !== now()) el.value = now(); };
    return el;
  }
  const pick = (name, color, x, y, marker) => ({ name: name, color: color, markers: marker || 'circle', markerSize: marker === 'diamond' ? 6.5 : 5.5, width: 0.001, pts: [[x, y]] });

  // ---------- page: population ----------
  function drawPop() {
    const [cCov, cDay, cDose] = P.stage([['cover', 'Patients covered', '', '', 'Covered'], ['daily', 'Four patients', '', 'Daily position of four patients along one axis', 'Daily'], ['dose', 'Dose, one patient', '', 'Dose across the CTV for one patient', 'Dose']], 'two');
    let guess = null;                                 // the prediction, a diamond on the 90% line until a value other than the margin changes
    const was = {};
    P.rail('Margin', [numIn('pM', 'Margin', 0, 30, 0.5, 'mm')]);
    P.rail('Errors', [numIn('pSig', 'Systematic error Σ', 0, 10, 0.5, 'mm'), numIn('pSigma', 'Random error σ', 0, 10, 0.5, 'mm'), numIn('pN', 'Fractions', 1, 40, 1)]);
    P.rail('Dose edge', [numIn('pSp', 'Penumbra σp', 0, 10, 0.5, 'mm'), penList('pSp')]);
    P.rail('Patients', [numIn('pP', 'Patients', 100, 2000, 100), segIn('pSel', 'Patient shown', [[0, '1'], [1, '2'], [2, '3'], [3, '4']])]);
    let now = null;
    const popCheck = () => {
      if (now.cov.frac >= 0.9 && st.pM <= now.M90 + 1) { const pr = W3.pred.pop, m = pr ? W3.miss(pr.v, pr.a) : 1; W3.done('motion-margin90', { stars: 1 + (m <= 0.15 ? 1 : 0) + (st.pM <= now.M90 + 0.5 ? 1 : 0), value: st.pM, unit: 'mm' }); }
    };
    P.wb.predictSlot(W3.predict({ id: 'mo-pred-pop', prompt: 'What margin will give 90% of these patients 95% of the dose to the whole CTV?', unit: 'mm', relative: true, tolerance: 0.15, format: v => fmt.fix(v, 1) },
      () => now.M90, (v, a) => { W3.pred.pop = { v: v, a: a }; W3.step('motion-margin90', 0); popCheck(); guess = v; P.update(); }));
    const call = h('div'), note = h('p', { class: 'small', id: 'mo-few-note' }), minDose = para('', 'small'), lim = h('div');
    P.panel('What to look for', [
      para('Set the random error to zero and the sharp edge: the margin for 90% of patients is 2.5 Σ, because the systematic error in three dimensions is distributed as a chi distribution with three degrees of freedom and its 90th percentile is 2.50 standard deviations. Now set Σ to zero and raise σ: the margin needed is far smaller than for the same size of systematic error, because a random error only blurs the dose and the CTV edge does not sit in the cold region for long. This is why a systematic error costs about three times as much margin as a random one.'),
      para('Try one fraction: the random errors then act as a second systematic error and the recipe, which assumes many fractions, underestimates the margin (see the next tab).'),
      lim]);
    P.panel('The margin and the recipe', [call, note]);
    P.panel('Reading the pictures', [
      para('Each patient has one systematic error for the whole course (the level the line sits at) and a new random error every day (the scatter about that level).', 'small'), minDose]);
    P.update = () => {
    const o = { P: st.pP, N: st.pN, Sigma: st.pSig, sigma: st.pSigma, seed: 11 }, co = { R: st.pR, sigp: st.pSp };
    const pop = population(o), cov = coverage(pop, st.pM, co), M90 = marginFor(pop, co, 0.9), rc = recipe(st.pSig, st.pSigma, st.pSp, { N: st.pN });
      const sg = [st.pSig, st.pSigma, st.pN, st.pSp, st.pP].join('|'); if (was.sg !== undefined && was.sg !== sg) guess = null; was.sg = sg;
      now = { cov: cov, M90: M90 };
      if (was.pM !== undefined && was.pM !== st.pM) W3.step('motion-margin90', 1);      // only another margin counts, not a value entered again
      was.pM = st.pM; popCheck();
      P.strip([ro('Patients with minimum CTV dose of at least 95%', pc(cov.frac), '%', 'With a margin of ' + st.pM + ' mm'), ro('Margin for 90% of patients (simulated)', f1(M90), 'mm', 'In ' + st.pP + ' patients'),
        ro('Recipe {2.5 Σ + 0.7 σ}', f1(rc.simple), 'mm', 'Σ ' + st.pSig + ' mm, σ ' + st.pSigma + ' mm'), ro('Recipe with this penumbra', f1(rc.withPenumbra), 'mm', 'σp ' + st.pSp + ' mm'), ro('Same, allowing for ' + st.pN + ' fractions', f1(rc.fewFractions), 'mm', 'An approximation')]);
      note.textContent = 'The fractions row is an approximation: it treats the mean of ' + st.pN + ' random errors as an extra systematic error of σ / √' + st.pN + ' and still adds the whole penumbra term. It is larger than the simulated margin only at one or two fractions, where the blur has not averaged out (by up to about 17 mm at one fraction and 9 mm at two over the ranges offered here). From three fractions it is usually smaller than the simulated margin, by up to about 2 mm when σ is 3 mm or less and by several millimetres when σ is 6 mm or more, so it is not a safe-side margin; for these settings it differs from the simulated margin by ' + (rc.fewFractions - M90 >= 0 ? '+' : '−') + f1(Math.abs(rc.fewFractions - M90)) + ' mm.';
      const good = cov.frac >= 0.9, words = good ? 'This margin protects at least 90% of the simulated patients. The margin that just reaches 90% is ' + f1(M90) + ' mm.' : 'Only ' + pc(cov.frac) + '% of patients get 95% of the dose to the whole CTV. A margin of about ' + f1(M90) + ' mm reaches 90%.';
      fill(call, U.callout(good ? 'good' : 'warn', words)); P.say(words, { text: good ? '90% reached' : 'Below 90%', kind: good ? 'good' : 'warn' });
      fill(lim, limits('The CTV is a sphere of ' + st.pR + ' mm radius inside a concentric spherical dose region, and the errors are independent and Gaussian in three dimensions. A real plan has gradients, shapes and anisotropic errors. The population is ' + st.pP + ' virtual patients, so percentages carry a sampling uncertainty of about ' + f1(100 * Math.sqrt(0.09 / st.pP)) + ' percentage points near 90%.'));
      // daily positions of four patients (first axis)
    const ser = [], cols = ['--s1', '--s2', '--s3', '--s4'];
    for (let p = 0; p < 4; p++) { const pts = []; for (let i = 0; i < pop.N; i++) pts.push([i + 1, pop.x[(p * pop.N + i) * 3]]); ser.push({ name: 'Patient ' + (p + 1), color: cols[p], pts: pts, type: 'step', dash: p > 1 ? [4, 3] : null, width: 1.5 }); }
      cDay.set({ x: { label: 'fraction', name: 'fraction', whole: true }, y: { label: 'CTV position error, mm', unit: 'mm', name: 'error' }, series: ser, label: 'Daily position errors of four virtual patients' });
      // dose profile for the selected patient
      const sel = st.pSel;
    const R = st.pR, hf = R + st.pM + (st.pSp > 0 ? Z95 * st.pSp : 0), E = edge(st.pSp), xs = line(-R - 20, R + 20, x => x, 161).map(p => p[0]);
    const stat = xs.map(x => [x, 100 * E(Math.abs(x) - hf)]);
    const dd = xs.map(x => { let a = 0; for (let i = 0; i < pop.N; i++) { const b = (sel * pop.N + i) * 3; a += E(Math.hypot(x + pop.x[b], pop.x[b + 1], pop.x[b + 2]) - hf); } return [x, 100 * a / pop.N]; });
      cDose.set({ x: { label: 'position along the axis, mm', name: 'position', unit: 'mm' }, y: { label: 'dose, % of prescription', unit: '%', min: 0, max: 105 }, series: [{ name: 'Planned (static)', color: '--s1', pts: stat }, { name: 'Delivered to patient ' + (sel + 1), color: '--s2', pts: dd }], marks: [{ x: -R, label: 'CTV edge' }, { x: R }], label: 'Planned and delivered dose profiles through the CTV' });
      minDose.textContent = 'Minimum dose on the CTV surface for this patient: ' + pc(cov.mins[sel]) + '% (the 3D surface, not only this axis). The delivered dose is the planned dose shifted by the systematic error and blurred by the random errors.';
      // coverage against margin
    const top = Math.max(10, 1.4 * Math.max(rc.simple, rc.withPenumbra, M90)), ms = Array.from({ length: 13 }, (_, i) => top * i / 12);
      const series = [{ name: 'Simulated, 95% band', color: '--s1', pts: ms.map(m => [m, 100 * coverage(pop, m, co).frac]), band: ms.map(m => { const p = coverage(pop, m, co).frac, e = 1.96 * Math.sqrt(Math.max(p * (1 - p), 1e-4) / st.pP); return [m, 100 * Math.max(0, p - e), 100 * Math.min(1, p + e)]; }) }, { name: '90% line', color: '--s3', dash: [4, 3], pts: [[0, 90], [top, 90]], width: 1 }];
      series.push(pick('Simulated, ' + f1(M90) + ' mm', '--s1', M90, 90), pick('Recipe, ' + f1(rc.simple) + ' mm', '--s2', rc.simple, 90, 'square'));
      if (st.pM <= top) series.push(pick('This margin', '--s3', st.pM, 100 * cov.frac, 'triangle'));
      if (guess !== null && guess >= 0 && guess <= top) series.push(pick('Your prediction', '--s4', guess, 90, 'diamond'));
      cCov.set({ x: { label: 'margin, mm', name: 'margin', unit: 'mm' }, y: { label: 'patients with minimum dose of at least 95%, %', unit: '%', min: 0, max: 100 }, series: series, marks: [{ x: M90, color: '--s1' }, { x: rc.simple, color: '--s2' }], label: 'Fraction of patients covered against margin' });
    };
  }

  // ---------- page: the recipe and where it breaks ----------
  function drawRecipe() {
    const [ch] = P.stage([['bars', 'Simulated margin and recipe', 'bars']]);
    P.rail('Errors', [numIn('cSig', 'Systematic error Σ', 0, 10, 0.5, 'mm'), numIn('cSigma', 'Random error σ', 0, 10, 0.5, 'mm'), numIn('cN', 'Fractions', 1, 40, 1)]);
    P.rail('Dose edge', [numIn('cSp', 'Penumbra σp', 0, 10, 0.5, 'mm'), penList('cSp')]);
    const box = h('div');
    P.all('Margin for 90% of patients to receive at least 95% of the dose to the whole CTV (mm)', [box]);
    P.all('Where the recipe comes from', [
      para('van Herk and co-workers (Int J Radiat Oncol Biol Phys 2000;47:1121) asked for the margin that gives 90% of a population a minimum CTV dose of at least 95%. For a large number of fractions, a typical photon penumbra and a 95% isodose that encloses the PTV, the answer is M = 2.5 Σ + 0.7 σ, with Σ the standard deviation of the systematic error and σ that of the random error (both per axis, in the same units).'),
      para('The structure has a plain explanation, which is what the third column of the table uses. (1) A systematic error shifts the whole dose by the same vector for the entire course, so the margin must hold the 90th percentile of its three-dimensional size: 2.50 Σ, because the length of a three-dimensional Gaussian vector follows a chi distribution with three degrees of freedom. (2) Random errors blur the dose. The edge profile has a standard deviation of about σp, and blurring turns it into √(σ² + σp²). The 95% point of the blurred edge sits 1.64 times that distance from its 50% point, against 1.64 σp in the static plan, so the extra margin is 1.64 (√(σ² + σp²) − σp). This is a derivation made for this page, not a quotation: it gives about 0.7 σ for σ near the penumbra width, and it shows that the 0.7 is a property of the typical penumbra and not a constant of nature.'),
      para('Where it breaks. Few fractions: the mean of N random errors does not vanish; it behaves like an extra systematic error of size σ / √N, so the effective Σ rises to √(Σ² + σ² / N) (the last column). That column is an approximation, not an exact result: it still adds the whole penumbra term, so at one or two fractions it is larger than the simulated margin (by up to about 17 mm and 9 mm over the ranges this page offers), and from three fractions it is usually smaller, by up to about 2 mm when σ is 3 mm or less and by up to about 8 mm when σ is 10 mm. The simulation is the better guide. Large σ against the penumbra: the blur then dominates and the margin grows nearly in proportion to σ with a coefficient of 1.64, not 0.7. Lung: the electron range is long in low-density tissue, the penumbra is wider, the same σ costs less margin from blurring, but the dose to the CTV edge also falls from the loss of lateral electron equilibrium, which this geometric model does not contain. Anisotropic errors: the 2.5 Σ applies to an isotropic error; a patient with one large axis needs a margin that is not the same on every side.'),
      limits('Spherical CTV of 20 mm radius, Gaussian errors, a Gaussian dose edge and a minimum-dose criterion on the CTV surface. A row is highlighted when the recipe differs from the simulation by more than 1 mm. Sampling uncertainty of each simulated margin is about 0.2 mm.')]);
    P.update = () => {
    const base = { Sig: st.cSig, sg: st.cSigma, N: st.cN, sp: st.cSp };
    const cases = [['Your settings', base], ['Sharp-edged dose (σp = 0)', Object.assign({}, base, { sp: 0 })], ['Five fractions', Object.assign({}, base, { N: 5 })], ['One fraction', Object.assign({}, base, { N: 1 })],
      ['Large random error, σ = 8 mm', Object.assign({}, base, { sg: 8 })], ['Lung penumbra (twice as wide)', Object.assign({}, base, { sp: Math.max(2 * st.cSp, 6) })], ['No systematic error, σ = 5 mm, 10 fractions', Object.assign({}, base, { Sig: 0, sg: 5, N: 10 })]];
      const rows = cases.map((c, k) => {
      const v = c[1], pop = population({ P: 700, N: v.N, Sigma: v.Sig, sigma: v.sg, seed: 21 + k }), co = { R: 20, sigp: v.sp }, sim = marginFor(pop, co, 0.9), rc = recipe(v.Sig, v.sg, v.sp, { N: v.N });
        const dv = rc.simple - sim;
        return { name: c[0], v: v, sim: sim, rc: rc, dv: dv, word: dv < -1 ? 'recipe too small by ' + f1(-dv) : dv > 1 ? 'recipe generous by ' + f1(dv) : 'agrees within 1 mm', kind: dv < -1 ? 'bad' : dv > 1 ? 'warn' : 'good' };
      });
      fill(box, table('mo-recipe-table', 'The simulated margin and the recipe in seven cases', ['Case', 'Σ / σ / N / σp (mm)', 'Simulated', '2.5 Σ + 0.7 σ', 'With penumbra', 'With penumbra and N', 'Verdict'], rows.map(r => ({ on: Math.abs(r.dv) > 1, cells: [r.name, f1(r.v.Sig) + ' / ' + f1(r.v.sg) + ' / ' + r.v.N + ' / ' + f1(r.v.sp), f1(r.sim), f1(r.rc.simple), f1(r.rc.withPenumbra), f1(r.rc.fewFractions), U.badge(r.word, r.kind)] })), { text: [6] }));
      ch.set({ label: 'Margin for 90% of patients, simulated and from the recipe, in seven cases', unit: 'mm', axis: 'margin, mm', items: [{ name: 'Simulated', c: '--ss1' }, { name: 'Recipe 2.5 Σ + 0.7 σ', c: '--ss2' }], groups: rows.map((r, k) => ({ name: r.name, on: k === 0, keep: Math.abs(r.dv) > 1, v: [r.sim, r.rc.simple] })) });
      const a = rows[0];
      P.strip([ro('Your settings: simulated margin', f1(a.sim), 'mm', 'Σ ' + st.cSig + ', σ ' + st.cSigma + ' mm, ' + st.cN + (st.cN === 1 ? ' fraction' : ' fractions')), ro('Recipe {2.5 Σ + 0.7 σ}', f1(a.rc.simple), 'mm', (a.dv >= 0 ? '+' : '−') + f1(Math.abs(a.dv)) + ' mm from simulated'), ro('With penumbra', f1(a.rc.withPenumbra), 'mm', 'σp ' + st.cSp + ' mm'), ro('With penumbra and {N}', f1(a.rc.fewFractions), 'mm', 'An approximation')]);
      const bad = rows.filter(r => Math.abs(r.dv) > 1).length;
      P.say('For your settings the ' + a.word.replace(/^agrees/, 'recipe agrees') + (/by/.test(a.word) ? ' mm' : '') + '. It is more than 1 mm out in ' + bad + ' of the ' + rows.length + ' cases.', { text: a.kind === 'good' ? 'Agrees' : a.kind === 'bad' ? 'Too small' : 'Generous', kind: a.kind });
    };
  }

  // ---------- page: combining ----------
  function drawCombine() {
    const [ch, cs] = P.stage([['axis', 'Margin per axis', 'bars', '', 'Margin'], ['parts', 'Systematic parts, Σ', 'bars', '', 'Parts, Σ']], 'two');
    P.rail('Uncertainties', [h('p', { class: 'small', text: 'The table under the pictures holds the components on each axis. Edit any cell there.' })]);
    P.rail('Dose edge', [numIn('cSp', 'Penumbra σp', 0, 10, 0.5, 'mm')]);
    const edited = () => { if (P.wb.changed) P.wb.changed(); changed(); };      // the cells are not in the dock, where the frame looks
    const rows = st.cmb, names = ['LR Σ', 'SI Σ', 'AP Σ', 'LR σ', 'SI σ', 'AP σ'], tb = h('tbody'), tot = h('tr', { class: 'mo-hl', id: 'mo-cmb-total' });
    rows.forEach((r, i) => {
      const cells = [], tag = () => cells.forEach((inp, k) => inp.setAttribute('aria-label', (r[0] || 'Component ' + (i + 1)) + ', ' + names[k] + ', mm'));
      const tr = h('tr', null, h('td', null, h('input', { class: 'input', id: 'mo-cmb-name-' + i, type: 'text', value: r[0], 'aria-label': 'Name of component ' + (i + 1), on: { change: ev => { r[0] = ev.target.value; tag(); edited(); } } })));
      for (let k = 0; k < 6; k++) {
        const inp = h('input', { class: 'input num', id: 'mo-cmb-' + i + '-' + k, type: 'text', inputmode: 'decimal', autocomplete: 'off' }); inp.value = String(r[k + 1]); cells.push(inp);
        inp.addEventListener('change', () => { const v = parseFloat(String(inp.value).replace(',', '.')); r[k + 1] = isFinite(v) ? clampv(v, 0, 30) : 0; inp.value = String(r[k + 1]); edited(); });
        tr.appendChild(h('td', null, inp));
      }
      tag(); tb.appendChild(tr);
    });
    tb.appendChild(tot);
    P.all('Components, standard deviations in mm. LR left-right, SI superior-inferior, AP anterior-posterior', [
      h('div', { class: 'scroll-x', tabindex: '0', role: 'region', 'aria-label': 'Table of the components' }, h('table', { class: 'tbl mo-cmb' }, h('thead', null, h('tr', null, [h('th', { scope: 'col', text: 'Component' })].concat(names.map(t => h('th', { class: 'n', scope: 'col', html: symHtml(t) }))))), tb)),
      h('p', { class: 'small muted', text: 'The values are illustrative, chosen to be of a typical size for a pelvic target; replace them with the values from your own department\'s audit. Edit any cell.' })], 'mo-cmb-panel');
    P.all('How they combine', [
      para('Independent components add in quadrature: the total Σ is the square root of the sum of the squares of the systematic components, and the same for σ. Add the delineation error to Σ only, since a contouring error is the same on every fraction. An intrafraction drift contributes mostly to σ but its mean over the fraction can also be a small Σ. Try removing the largest component and see how much margin it was costing: the largest one dominates, and halving a small one changes almost nothing.'),
      limits('Quadrature assumes the components are independent and Gaussian. Delineation uncertainty is a variance between observers, not a daily error, and some groups combine it differently. Each axis is treated alone; a margin is not applied as a sphere here.')]);
    P.update = () => {
    const res = combine(rows.map(r => ({ Sig: [r[1], r[2], r[3]], sig: [r[4], r[5], r[6]] })), st.cSp);
      fill(tot, [h('th', { scope: 'row' }, h('b', { text: 'In quadrature' }))].concat(res.Sigma.concat(res.sigma).map(v => h('td', { class: 'n', text: f2(v) }))));
      const ax = ['LR', 'SI', 'AP'], full = ['Left-right', 'Superior-inferior', 'Anterior-posterior'], lead = res.margin.indexOf(Math.max.apply(null, res.margin)), order = [lead].concat([0, 1, 2].filter(i => i !== lead));
      ch.set({ label: 'Margin on each axis', unit: 'mm', axis: 'margin, mm', items: [{ name: '2.5 Σ + 0.7 σ', c: '--ss1' }, { name: 'With this penumbra', c: '--ss2' }], groups: full.map((t, i) => ({ name: t, v: [res.margin[i], res.marginPen[i]] })) });
      cs.set({ label: 'The systematic components on each axis', unit: 'mm', axis: 'Σ, mm', items: ax.map((t, i) => ({ name: t, c: '--ss' + (i + 1) })), groups: rows.map((r, i) => ({ name: r[0] || 'Component ' + (i + 1), v: [r[1], r[2], r[3]] })) });
      P.strip(order.map((i, k) => ro(ax[i] + ': {2.5 Σ + 0.7 σ}', f1(res.margin[i]), 'mm', (k ? '' : 'The largest margin: ') + 'Σ ' + f1(res.Sigma[i]) + ', σ ' + f1(res.sigma[i]))));
      more(ax.map((t, i) => ro(t + ': with this penumbra', f1(res.marginPen[i]), 'mm', full[i])));
      P.say('The ' + full[lead].toLowerCase() + ' axis needs the largest margin, ' + f1(res.margin[lead]) + ' mm.');
    };
    const more = P.more();
  }

  // ---------- page: image guidance ----------
  const STRATS = [['none', 'No imaging'], ['nal', 'Off-line NAL'], ['enal', 'Off-line eNAL'], ['online', 'On-line daily']];
  function drawIgrt() {
    const [c1, c2] = P.stage([['cover', 'Patients covered', '', 'Patients adequately covered against margin', 'Covered'], ['need', 'Margin for 90% of patients', 'bars', 'Margin needed by each strategy', 'Margin']], 'two');
    P.rail('Imaging', [segIn('iMod', 'Imaging', [['kv', 'kV pair'], ['cbct', 'kV CBCT'], ['mv', 'MV pair']]), numIn('iMeas', 'Measurement error', 0, 3, 0.1, 'mm')]);
    P.rail('Correction', [numIn('iThr', 'On-line threshold', 0, 8, 0.5, 'mm'), numIn('iAlpha', 'NAL action level', 0, 8, 0.5, 'mm'), numIn('iK', 'NAL: images before the first correction', 1, 6, 1)]);
    P.rail('Errors', [numIn('iSig', 'Systematic error Σ', 0, 10, 0.5, 'mm'), numIn('iSigma', 'Random error σ', 0, 10, 0.5, 'mm'), numIn('iIntra', 'Intrafraction σ', 0, 5, 0.5, 'mm'), numIn('iN', 'Fractions', 5, 40, 1), numIn('iSp', 'Penumbra σp', 0, 10, 0.5, 'mm')]);
    const box = h('div');
    P.all('Strategies on the same 500 virtual patients', [box,
      para('Imaging dose per session, typical order of magnitude only: kV planar pair about 1 mGy, kV cone-beam CT about 10 mGy, MV portal pair about 30 mGy. Real values depend on the protocol, the anatomy and the system; use your own measured values.', 'small muted')]);
    P.all('How the strategies differ', [
      para('No imaging leaves the whole of Σ and σ in the margin. The off-line protocols image the first few fractions, average the measured offsets and correct the set-up for the rest of the course. A no-action-level (NAL) protocol corrects every patient; an action level corrects only those whose mean offset exceeds it. The extended version (eNAL) keeps imaging weekly and refines the correction. They remove most of the systematic error at a small imaging cost but leave the random error untouched, and they leave a small residual systematic error because the mean of a few noisy measurements is itself uncertain (about σ divided by the square root of the number of images).'),
      para('On-line correction removes the random error as well as the systematic error, down to the measurement error and whatever moves between the image and the beam (the intrafraction σ); it costs an image every fraction. An action threshold trades imaging dose and time against residual error: with a threshold, small offsets are left alone, so the residual σ is larger than with correction every time (set the threshold to 0 and then to 5 mm to see it).'),
      para('The off-line protocols follow the no-action-level idea of de Boer and Heijmen (Int J Radiat Oncol Biol Phys, 2001); the versions here are simplified: a measured offset to the planned position with the stated error, no rotation, and a correction applied exactly.', 'small muted'),
      limits('Translations only, independent Gaussian errors, no trends in time. The residual Σ and σ are estimated from the simulated positions the way an audit would. Image-guidance dose is shown for orientation: imaging dose is small compared with a treatment dose but it is not negligible for children, for repeated on-line CBCT or for organs close to the field.')]);
    P.update = () => {
      const co = { R: 20, sigp: st.iSp }, rows = [], tbl = [];
      STRATS.forEach(s => {
      const pop = population({ P: 500, N: st.iN, Sigma: st.iSig, sigma: st.iSigma, intra: st.iIntra, meas: st.iMeas, strategy: s[0], k: st.iK, alpha: st.iAlpha, thr: st.iThr, every: 5, seed: 31 }), rs = residual(pop), M = marginFor(pop, co, 0.9), rc = recipe(rs.Sigma, rs.sigma, st.iSp, { N: st.iN });
        rows.push({ s: s, pop: pop, rs: rs, M: M });
      const dose = pop.images * IMG[st.iMod][1];
        tbl.push([s[1], f2(rs.Sigma), f2(rs.sigma), f1(M), f1(rc.simple), f1(pop.images), s[0] === 'none' ? '0' : fmt.sig(dose, 2)]);
      });
      fill(box, table('mo-igrt-table', 'What each strategy leaves and what it costs', ['Strategy', 'Residual Σ, mm', 'Residual σ, mm', 'Margin for 90%, mm', '2.5 Σ + 0.7 σ, mm', 'Images per course', 'Imaging dose per course, mGy (typical)'], tbl));
    const top = Math.max(8, 1.15 * rows[0].M), ms = Array.from({ length: 11 }, (_, i) => top * i / 10), cols = ['--s1', '--s2', '--s3', '--s4'];
      c1.set({ x: { label: 'margin, mm', name: 'margin', unit: 'mm' }, y: { label: 'patients with minimum dose of at least 95%, %', unit: '%', min: 0, max: 100 }, series: rows.map((r, i) => ({ name: r.s[1], color: cols[i], dash: i > 1 ? [4, 3] : null, pts: ms.map(m => [m, 100 * coverage(r.pop, m, co).frac]) })), label: 'Coverage against margin for four image-guidance strategies' });
      c2.set({ label: 'Margin needed for 90% of patients', unit: 'mm', axis: 'margin, mm', items: [{ name: 'Margin', c: '--ss1' }], groups: rows.map(r => ({ name: r.s[1], v: [r.M] })) });
      const m = i => rows[i].M, less = i => f1(m(0) - m(i)) + ' mm less than none';
      P.strip([ro('Margin, on-line daily', f1(m(3)), 'mm', less(3)), ro('Off-line {eNAL}', f1(m(2)), 'mm', less(2)), ro('Off-line {NAL}', f1(m(1)), 'mm', less(1)), ro('No imaging', f1(m(0)), 'mm', 'Σ ' + st.iSig + ', σ ' + st.iSigma + ' mm'), ro('Typical daily dose', tbl[3][6], 'mGy', IMG[st.iMod][0])]);
      P.say('On-line correction every day takes the margin for 90% of patients from ' + f1(m(0)) + ' to ' + f1(m(3)) + ' mm.');
    };
  }

  // ---------- page: breathing ----------
  const BOPT = [['free', 'Free'], ['itv', 'ITV'], ['mid', 'Mid-vent'], ['gate', 'Gating'], ['hold', 'Hold'], ['track', 'Tracking']];
  function drawBreath() {
    const [c1, c3, c2] = P.stage([['trace', 'Breathing trace', '', 'Breathing trace, first 40 s', 'Trace'], ['dose', 'Dose across the CTV', '', 'Dose across the CTV, along the motion', 'Dose'], ['density', 'Position density', '', 'Probability density of the position', 'Density']], 'two');
    P.rail('Option', [segIn('bSel', 'Show the option', BOPT)]);
    P.rail('Gating', [numIn('bWin', 'Gating window', 5, 100, 5, '% of cycle or range'), segIn('bMode', 'Gate on', [['phase', 'Phase'], ['amp', 'Amplitude']])]);
    P.rail('Breathing', [numIn('bA', 'Amplitude (peak to peak)', 0, 40, 1, 'mm'), numIn('bTau', 'Period', 2, 8, 0.5, 's'), numIn('bIrr', 'Irregularity (relative sd)', 0, 0.4, 0.05), numIn('bDrift', 'Baseline drift', -10, 10, 1, 'mm per min'), numIn('bN', 'Shape exponent n', 1, 5, 1)]);
    P.rail('Tracking and breath-hold', [numIn('bLat', 'Tracking latency', 0, 600, 50, 'ms'), segIn('bPred', 'Prediction', [[0, 'None'], [1, 'Linear']]), numIn('bHold', 'Breath-hold reproducibility', 0, 8, 0.5, 'mm')]);
    P.rail('Target and dose edge', [numIn('bR', 'CTV radius', 5, 40, 1, 'mm'), numIn('bSp', 'Penumbra σp', 0, 10, 0.5, 'mm')]);
    let iOpt = null;
    P.wb.predictSlot(W3.predict({ id: 'mo-pred-itv', prompt: 'How much margin (mm) does an ITV need to cover every position on this trace?', unit: 'mm', relative: true, tolerance: 0.15, format: v => fmt.fix(v, 1) },
      () => (iOpt ? iOpt.geo : NaN), (v, a) => { W3.pred.itv = { v: v, a: a }; W3.step('motion-gate', 1); }));
    const box = h('div'), optName = h('b'), optNote = h('span');
    P.all('The options on this trace (2 minutes)', [box, h('p', { class: 'small' }, optName, ' ', optNote)]);
    P.all('Reading the options', [
      para('The target spends most of its time near end-exhale, so the density is skewed towards the exhale position. That is why the time-weighted mean sits closer to exhale than the middle of the range.'),
      para('The trace follows the form p(t) = A sin' + '^2n (π t / τ), which is the cos' + '^2n model (z = z0 − b cos' + '^2n) written with the position measured up from end-exhale; a model of this family was used by Lujan and co-workers, Med Phys 1999;26:715, to put breathing into dose calculation by convolving a static dose with the position density. A larger n gives a longer dwell at exhale. Irregularity changes the period and amplitude of each cycle; drift moves the baseline.'),
      para('Free breathing planned on one phase leaves the whole excursion uncovered. The ITV covers every sample (the fifth column: half the full range), and so is safe but larger than the dose needs. The sixth column asks the dose question instead: what margin leaves 95% of the dose at the CTV edge once the time spent in the extreme positions is counted. Mid-ventilation plans on the time-weighted mean position and uses that dose-based margin, which is why it is smaller than the ITV; but baseline drift and a mean position that differs from the planning scan act as a systematic error and are not in this one-trace estimate. Gating cuts the residual motion and costs treatment time: the beam is on for the duty cycle, so the treatment takes 1 / duty times longer. An amplitude window is sensitive to baseline drift (try drift of 5 mm per minute: the beam switches off as the baseline leaves the window). Breath-hold removes breathing but leaves the reproducibility of the hold. Tracking leaves what moves during the latency; prediction helps for regular breathing and not for irregular.'),
      limits('One-dimensional motion along the axis, no hysteresis (the real inhale and exhale paths differ), the CTV is a slab of the stated size for the dose criterion, and the tracking and gating systems are idealised with no detection error other than the value entered. Breath-hold duty is a typical figure, not computed.')]);
    P.update = () => {
    const tr = breath({ A: st.bA, tau: st.bTau, n: st.bN, irr: st.bIrr, drift: st.bDrift, dur: 120, fs: 25, seed: 5 });
    const opts = breathingOptions(tr, { R: st.bR, sigp: st.bSp, gateWin: st.bWin / 100, gateMode: st.bMode, latency: st.bLat / 1000, predict: !!st.bPred, hold: st.bHold });
    const sel = opts.find(x => x.id === st.bSel) || opts[2];
      const gOpt = opts.find(x => x.id === 'gate'); iOpt = opts.find(x => x.id === 'itv');
    if (gOpt && st.bSel === 'gate') {
      const rg = gOpt.range[1] - gOpt.range[0];
      W3.step('motion-gate', 0);
      if (gOpt.duty >= 0.4 && rg <= 5) W3.done('motion-gate', { stars: 1 + (gOpt.duty >= 0.5 ? 1 : 0) + (gOpt.duty >= 0.5 && rg <= 4.2 ? 1 : 0), value: 100 * gOpt.duty, unit: '% duty' });
    }
      const g1 = gate(tr, st.bWin / 100, st.bMode), nShow = Math.round(40 * tr.fs);
      c1.set({ x: { label: 'time, s', name: 'time', unit: 's' }, y: { label: 'position, mm', unit: 'mm', name: 'position' }, series: [{ name: 'Target position', color: '--s1', width: 1.5, pts: Array.from({ length: nShow }, (_, i) => [tr.t[i], tr.p[i]]).filter((_, i) => i % 2 === 0) }, { name: 'Beam on (gating)', color: '--s2', width: 2.5, pts: Array.from({ length: nShow }, (_, i) => [tr.t[i], g1.on[i] ? tr.p[i] : NaN]).filter((_, i) => i % 2 === 0) }], label: 'Simulated breathing trace with the gated beam-on samples' });
    const all = opts[0].samples, rg = rangeOf(all), nb = 30, bw = (rg[1] - rg[0] + 1e-6) / nb, hist = a => { const c = new Array(nb).fill(0); for (const v of a) c[Math.min(nb - 1, Math.floor((v - rg[0]) / bw))]++; return c.map((v, i) => [rg[0] + (i + 0.5) * bw, 100 * v / a.length / bw]); };
      c2.set({ x: { label: 'position, mm', name: 'position', unit: 'mm' }, y: { label: 'probability density, % per mm', min: 0 }, series: [{ name: 'All the time', color: '--s1', type: 'line', fill: true, pts: hist(all) }, { name: 'Beam on (gating)', color: '--s2', pts: g1.pos.length ? hist(g1.pos) : [] }], label: 'Probability density of the target position, ungated and gated' });
    const xs = line(-sel.hf - 25, sel.hf + 25, x => x, 181).map(p => p[0]), blurred = blurDose(sel.samples, sel.c, sel.hf, st.bSp, xs), E = edge(st.bSp);
      c3.set({ x: { label: 'position in the CTV frame, mm', name: 'position', unit: 'mm' }, y: { label: 'dose, % of prescription', unit: '%', min: 0, max: 105 }, series: [{ name: 'Static field', color: '--s1', dash: [5, 4], pts: xs.map(x => [x, 100 * E(Math.abs(x - sel.c) - sel.hf)]) }, { name: 'Blurred by the motion', color: '--s2', pts: xs.map((x, i) => [x, 100 * blurred[i]]) }], marks: [{ x: -st.bR, label: 'CTV edge' }, { x: st.bR }], label: 'Static and motion-blurred dose profile' });
      const duty = o => (o.id === 'hold' ? 'about 0.5 (typical)' : f2(o.duty)), word = (BOPT.find(b => b[0] === sel.id) || ['', ''])[1];
      optName.textContent = 'Dose across the CTV: ' + sel.name + '.'; optNote.textContent = sel.note;
      fill(box, table('mo-breath-table', 'The six ways of treating this trace', ['Option', 'Duty cycle', 'Residual SD, mm', 'Residual range, mm', 'Margin to cover every sample, mm', 'Margin for 95% dose, mm', 'Field length for this CTV, mm'], opts.map(o => ({ on: o.id === sel.id, cells: [o.name, duty(o), f1(o.sd), f1(o.range[1] - o.range[0]), f1(o.geo), f1(o.M95), f1(o.field)] }))));
      P.strip([ro('Margin for 95% dose', f1(sel.M95), 'mm', word + ': 95% at the CTV edge'), ro('Margin to cover every sample', f1(sel.geo), 'mm', 'Every position'), ro('Residual range', f1(sel.range[1] - sel.range[0]), 'mm', 'SD ' + f1(sel.sd) + ' mm'), ro('Duty cycle', sel.id === 'hold' ? 'about 0.5' : f2(sel.duty), '', sel.id === 'hold' ? 'Typical, not computed' : sel.duty >= 0.995 ? 'Beam on all the time' : fmt.fix(1 / sel.duty, 1) + ' times as long'), ro('Field length', f1(sel.field), 'mm', 'For this CTV')]);
      P.say(sel.name + '. ' + sel.note);
    };
  }

  // ---------- page: interplay ----------
  function drawInter() {
    const [c1, c2, c3] = P.stage([['dose', 'Dose in the target', '', 'Dose at points fixed in the target', 'Dose'], ['dwell', 'Error and aperture time', '', 'Single-fraction error against the time a point is under the aperture', 'Aperture'], ['many', 'Error and fractions', '', 'Error against the number of fractions', 'Fractions']], 'two');
    P.rail('Delivery', [numIn('lSpeed', 'Aperture speed', 5, 40, 1, 'mm/s'), numIn('lGap', 'Aperture gap', 2, 30, 1, 'mm'), numIn('lW', 'Field width', 40, 160, 10, 'mm'), numIn('lNfx', 'Fractions', 1, 35, 1)]);
    P.rail('Breathing', [numIn('lA', 'Breathing amplitude', 0, 30, 1, 'mm'), numIn('lTau', 'Period', 2, 8, 0.5, 's'), numIn('lIrr', 'Irregularity', 0, 0.3, 0.05)]);
    P.all('Why it averages out', [
      para('A dynamic delivery moves a narrow aperture across the target while the target moves too. A point in the target is irradiated only for the short time the aperture takes to pass it. If that time is much shorter than the breathing period, the point receives dose at one stage of the breathing cycle and the relative speed of aperture and target changes the dose it gets: a target moving with the aperture is irradiated for longer (a hot spot), one moving against it for less (a cold spot). The error is largest when the aperture is narrow and fast and when the target speed is a large fraction of the aperture speed.'),
      para('Over many fractions the start phase is random, so the errors are different each time and the mean tends to the dose blurred by the distribution of positions, with an error that falls as one over the square root of the number of fractions. That is why hypofractionated and single-fraction treatments are the ones to worry about. Mitigation: slower or wider delivery, several repeats of the delivery within a fraction (re-painting), a smaller gap, gating or breath-hold, and limiting the amplitude. What sets the size of the error in one pass is not the length of the whole delivery but the time each point spends under the aperture (gap divided by speed) compared with the breathing period, and the ratio of target speed to aperture speed (second chart: a wider gap, or a slower aperture that stays over each point for a whole cycle, averages the motion). The total delivery time matters when the sweep is repeated: each repeat starts at a different phase, so several passes within a fraction average like several fractions. Note that a slow aperture is not automatically safe: when the aperture speed falls below the peak speed of the target, the target overtakes it and the error becomes large.'),
      para('Scanned particle beams have the same problem with the beam spot in place of the aperture: a spot is placed on a layer in a few milliseconds, the layer is scanned in about a second, and the target moves under it, so the dose to a layer is a pattern of hot and cold spots (interplay between spot scanning and motion). The remedies are the same in spirit (re-scanning many times so that errors average, gating, tracking the spot, and a margin for range as well as for position) and the range of a proton beam is also changed by the density along the path as the anatomy moves.'),
      limits('One-dimensional sweep with the motion along the sweep (the worst orientation), a single aperture of constant width, hard time steps of 0.02 s, regular breathing with the stated irregularity, and a Gaussian aperture edge of ' + st.lSp + ' mm. No MLC leaf-end transmission, tongue-and-groove or dose-rate modulation. The error is relative to the ideal uniform dose; it is the rms over the part of the field at least one amplitude inside the edge.')]);
    P.update = () => {
    const o = { W: st.lW, gap: st.lGap, speed: st.lSpeed, sigp: st.lSp, A: st.lA, tau: st.lTau, n: 2, irr: st.lIrr, seed: 4 };
    const S = interplayStats(o, st.lNfx), still = interplay(Object.assign({}, o, { A: 0 }));
    { const e1 = 100 * S.singleRms, eN = 100 * S.avgRms[S.avgRms.length - 1]; W3.step('motion-interplay', 0);
      if (st.lA >= 10 && e1 < 20) W3.done('motion-interplay', { stars: 1 + (e1 < 15 ? 1 : 0) + (e1 < 15 && eN < 3 ? 1 : 0), value: e1, unit: '%' }); }
    const gp = [3, 5, 8, 12, 16, 20, 26, 30].filter(v => st.lW / 2 - st.lA - v / 2 > 4), pts = gp.map(v => { const q = interplayStats(Object.assign({}, o, { gap: v }), 10); return [(v / st.lSpeed) / st.lTau, 100 * q.singleRms]; }).sort((a, b) => a[0] - b[0]);
      const e1 = 100 * S.singleRms, eN = 100 * S.avgRms[S.avgRms.length - 1];
      P.strip([ro('Single-fraction dose error (rms, inside the field)', f1(e1), '%', 'Gap ' + st.lGap + ' mm at ' + st.lSpeed + ' mm/s'), ro('After ' + st.lNfx + ' fractions', f1(eN), '%', 'Error of the mean dose'), ro('Delivery time of one fraction', f1(S.first.Td), 's', 'One sweep of the field'), ro('Delivery time ÷ breathing period', f1(S.first.ratio), '', 'Period ' + st.lTau + ' s')]);
      P.say('One fraction is ' + f1(e1) + '% out; the mean of ' + st.lNfx + (st.lNfx === 1 ? ' fraction is ' : ' fractions is ') + f1(eN) + '% out.');
      c1.set({ x: { label: 'position in the target, mm', name: 'position', unit: 'mm' }, y: { label: 'dose, relative to the ideal uniform dose', min: 0 }, series: [{ name: 'No motion', color: '--s3', dash: [5, 4], pts: still.ys.map((y, i) => [y, still.dose[i]]) }, { name: 'One fraction', color: '--s2', pts: S.first.ys.map((y, i) => [y, S.first.dose[i]]) }, { name: 'Mean of ' + st.lNfx + ' fractions', color: '--s1', pts: S.first.ys.map((y, i) => [y, S.mean[i]]) }], label: 'Interplay: one fraction and the average over fractions' });
      c2.set({ x: { label: 'time under the aperture (gap ÷ speed) ÷ breathing period', name: 'ratio' }, y: { label: 'rms dose error in one fraction, %', unit: '%', min: 0 }, series: [{ name: 'Single fraction, 10 random start phases, gap varied', color: '--s2', pts: pts }], label: 'Single-fraction interplay error against the dwell time over the breathing period' });
      c3.set({ x: { label: 'fractions delivered', name: 'fractions', whole: true }, y: { label: 'rms dose error, %', unit: '%', min: 0 }, series: [{ name: 'Running mean of the fractions', color: '--s1', pts: S.avgRms.map((v, i) => [i + 1, 100 * v]) }, { name: 'Single fraction (mean)', color: '--s2', dash: [4, 3], pts: S.avgRms.map((v, i) => [i + 1, 100 * S.singleRms]) }], label: 'Interplay error averages out with the number of fractions' });
    };
  }

  // ---------- page: 4D CT ----------
  function drawFourd() {
    const [c1, c2] = P.stage([['bin', 'The sphere in one bin', '', 'Outline of the sphere in one bin (sagittal cut)', 'One bin'], ['mip', 'MIP and AIP', '', 'Maximum and average intensity projections', 'MIP, AIP']], 'two');
    P.rail('Sorting', [segIn('fMode', 'Binning', [['phase', 'By phase'], ['amp', 'By amplitude']]), segIn('fBin', 'Show bin', Array.from({ length: 8 }, (_, i) => [i, String(i)]))]);
    P.rail('Breathing', [numIn('fA', 'Amplitude', 0, 40, 1, 'mm'), numIn('fTau', 'Period', 2, 8, 0.5, 's'), numIn('fIrr', 'Irregularity (relative sd)', 0, 0.4, 0.05), numIn('fSeed', 'Breathing record (seed)', 1, 50, 1)]);
    P.rail('Object', [numIn('fR', 'Sphere radius', 5, 30, 1, 'mm')]);
    const box = h('div');
    P.panel('Apparent object in each bin', [box]);
    P.panel('Reading the pictures', [
      para('Each slab of the scan is imaged at a different time. When breathing is irregular the image chosen for a bin in one slab comes from a different cycle from the one in the next slab, so the sphere steps in position along the table and is stretched, squashed, cut in two or duplicated.', 'small'),
      para('For a tumour denser than what surrounds it, as in lung, the MIP shows the envelope of the motion: an ITV from a 4D scan is drawn on it and checked against the phases. The AIP shows where the object spends its time, which is why it is the better density for dose calculation.', 'small')]);
    const lim = h('div');
    P.all('Why sorting fails', [
      para('A 4D CT is not a movie: the scanner covers a few centimetres per couch position, images each position for a little longer than one breathing cycle, and the images are sorted afterwards into bins by a signal from a belt or marker. Phase binning assumes that the same phase means the same position. When the breathing amplitude and period change from cycle to cycle that is false, and neighbouring slabs of a bin come from different cycles. Amplitude binning picks images by position instead, which reduces the steps along the table, but it can leave some bins with no suitable image in some slabs (counted above) and the bins are then filled from the nearest, again a mismatch.'),
      para('Practical points: coach the breathing before the scan, check each bin for artefacts before contouring, and be careful with small, fast-moving targets in the lower lung where amplitudes are largest. A 4D scan shows one sample of breathing, and a plan that relies on its range should be checked against the variation seen at treatment.'),
      lim]);
    P.update = () => {
    const F = fourd({ R: st.fR, A: st.fA, tau: st.fTau, irr: st.fIrr, mode: st.fMode, seed: st.fSeed });
    const bsel = F.bins[st.fBin] || F.bins[0], rr = F.r[bsel.b], pb = F.opts.mode === 'phase' ? st.fA * Math.pow(Math.abs(Math.sin(Math.PI * bsel.b / F.opts.nb)), 2 * F.opts.n) : st.fA * (bsel.b / F.opts.nb <= 0.5 ? 2 * bsel.b / F.opts.nb : 2 * (1 - bsel.b / F.opts.nb)), tru = F.z.map(z => { const d2 = st.fR * st.fR - Math.pow(z - pb, 2); return d2 > 0 ? Math.sqrt(d2) : 0; });
      P.strip([ro('Length in bin ' + bsel.b, f1(bsel.length), 'mm', 'True sphere ' + f1(F.trueLength) + ' mm'), ro('Volume error, this bin', fmt.fix(100 * bsel.volErr, 0), '%', 'Of the true sphere'), ro('Length on the {MIP}', f1(F.mipLength), 'mm', 'All eight bins'), ro('Motion plus sphere', f1(F.trueRange), 'mm', 'What it should span'), ro('No matching image', String(F.missing), '', st.fMode === 'amp' ? (F.missing ? 'Filled from the nearest' : 'Every slab matched') : 'Counted by amplitude')]);
      more([ro('True sphere length', f1(F.trueLength), 'mm', 'Twice the radius')]);
      P.say('Bin ' + bsel.b + ', sorted by ' + (st.fMode === 'amp' ? 'amplitude' : 'phase') + ': the sphere of ' + f1(F.trueLength) + ' mm looks ' + f1(bsel.length) + ' mm long.');
      c1.set({ x: { label: 'superior-inferior position, mm', name: 'position', unit: 'mm' }, y: { label: 'sphere radius in the slice, mm', unit: 'mm', min: 0 }, series: [{ name: 'Apparent sphere in bin ' + bsel.b, color: '--s2', type: 'step', fill: true, pts: F.z.map((z, i) => [z, rr[i]]) }, { name: 'Ideal sphere at the bin position', color: '--s1', dash: [5, 4], pts: F.z.map((z, i) => [z, tru[i]]) }], label: 'Apparent outline of the moving sphere in the selected bin' });
      c2.set({ x: { label: 'superior-inferior position, mm', name: 'position', unit: 'mm' }, y: { label: 'relative signal, cross-section area', min: 0, max: 1.05 }, series: [{ name: 'Maximum intensity (MIP)', color: '--s1', type: 'step', pts: F.z.map((z, i) => [z, F.mip[i]]) }, { name: 'Average intensity (AIP)', color: '--s2', type: 'step', pts: F.z.map((z, i) => [z, F.aip[i]]) }], label: 'Maximum and average intensity projections of the binned 4D scan' });
      fill(box, table('mo-fourd-table', 'Length, centre and volume error of the sphere in each bin', ['Bin', 'Length, mm', 'Centre, mm', 'Volume error, %'], F.bins.map(b => ({ on: b.b === bsel.b, cells: [String(b.b), f1(b.length), f1(b.centre), fmt.fix(100 * b.volErr, 0)] }))));
      fill(lim, limits('A sphere on a rigid motion path, cine acquisition with slabs of ' + F.opts.slab + ' mm, one image every ' + F.opts.dtImg + ' s, eight bins, and no reconstruction noise or CT number. The breathing record changes with the seed, and the artefacts come from the irregularity, so try a seed with zero irregularity to see the artefact-free case.'));
    };
    const more = P.more();
  }

  // ---------- page: rotations ----------
  function drawRot() {
    const [ch] = P.stage([['dist', 'Displacement of a point against its distance from the matched point']]);
    P.rail('Rotation', [numIn('rRx', 'Roll about LR', -5, 5, 0.1, '°'), numIn('rRy', 'Pitch about SI', -5, 5, 0.1, '°'), numIn('rRz', 'Yaw about AP', -5, 5, 0.1, '°')]);
    P.rail('Correction', [segIn('rCorr', 'Couch corrects', [['trans', 'Translations only'], ['yaw', 'Translations and yaw'], ['six', 'All six']]), segIn('rAlign', 'Translation matches', [['iso', 'Isocentre'], ['A', 'First target']])]);
    P.rail('Second target', [numIn('rBx', 'Second target x', -150, 150, 5, 'mm'), numIn('rBy', 'y', -150, 150, 5, 'mm'), numIn('rBz', 'z', -150, 150, 5, 'mm')]);
    const vec = para('', 'small');
    P.all('Rotations matter away from the isocentre', [
      para('A rotation θ about the isocentre moves a point at a distance d, in the plane perpendicular to the axis, by 2 d sin(θ / 2), which is close to d θ (with θ in radians) for small angles. One degree at 100 mm is 1.7 mm; at 60 mm it is 1.0 mm. For a single lesion at the isocentre a rotation moves the centre by nothing, so a four-degree-of-freedom couch is often enough; for several lesions treated from one isocentre, the lesions that are far from it carry the rotation error and a lesion that is not at the isocentre can be missed by a margin set for the isocentre.'),
      para('Choose "Translations only" and a few tenths of a degree and watch the second target: it moves by an amount that grows linearly with distance. "Translation matches: first target" shows what happens when the registration is anchored on one lesion: that lesion is then exact and the others take the full lever arm from it. A six-degree-of-freedom couch corrects the rotations too, but only within the accuracy of the couch and of the image registration, which is the residual to put in the margin.'),
      vec,
      limits('Rigid body, rotations about the isocentre in the order roll, pitch, yaw, small couch-correction errors not modelled, no intrafraction rotation and no deformation. Axes are x left-right, y superior-inferior, z anterior-posterior; the sign convention of your couch may differ.')]);
    P.update = () => {
    const rot = [st.rRx, st.rRy, st.rRz], resid = st.rCorr === 'six' ? [0, 0, 0] : st.rCorr === 'yaw' ? [rot[0], rot[1], 0] : rot;
    const A = [st.rAx, st.rAy, st.rAz], B = [st.rBx, st.rBy, st.rBz], al = st.rAlign === 'A' ? A : null;
    const dA = rot6(A, resid, null, al), dB = rot6(B, resid, null, al), dBu = rot6(B, rot, null, al), dist = Math.hypot(B[0] - (al ? A[0] : 0), B[1] - (al ? A[1] : 0), B[2] - (al ? A[2] : 0));
      P.strip([ro('Displacement of the second target, after the couch correction', f2(dB.disp), 'mm', (st.rCorr === 'six' ? 'All six corrected' : st.rCorr === 'yaw' ? 'Translations and yaw corrected' : 'Translations only corrected') + '; with no rotation corrected, ' + f2(dBu.disp) + ' mm'), ro('First target', f2(dA.disp), 'mm', al ? 'The matched point' : 'At the isocentre'), ro('Distance from the matched point to the second target', f1(dist), 'mm', 'The lever arm')]);
      more([ro('Small-angle estimate: distance × angle (largest rotation)', f2(dist * Math.max(Math.abs(resid[0]), Math.abs(resid[1]), Math.abs(resid[2])) * Math.PI / 180), 'mm', 'd θ, with θ in radians')]);
      P.say('The second target, ' + f1(dist) + ' mm away, moves by ' + f2(dB.disp) + ' mm after the correction and ' + f2(dBu.disp) + ' mm without it.');
      vec.textContent = 'Vector displacement of the second target (mm): x ' + f2(dB.vec[0]) + ', y ' + f2(dB.vec[1]) + ', z ' + f2(dB.vec[2]) + '.';
    const sers = [0.5, 1, 2].map((a, i) => ({ name: a + '° rotation', color: ['--s1', '--s2', '--s3'][i], dash: i === 2 ? [4, 3] : null, pts: line(0, 150, d => rot6([d, 0, 0], [0, 0, a]).disp, 16) }));
      sers.push(pick('Second target, after the correction', '--s4', Math.min(150, dist), dB.disp, 'diamond'));
      ch.set({ x: { label: 'distance from the isocentre, mm', name: 'distance', unit: 'mm', min: 0, max: 150 }, y: { label: 'displacement, mm', unit: 'mm', min: 0 }, series: sers, label: 'Displacement of a point against distance for three rotation angles' });
    };
    const more = P.more();
  }

  // ---------- page: adaptive ----------
  function drawAdapt() {
    const [ch] = P.stage([['sweep', 'What a re-plan recovers, against the time it is made']]);
    P.rail('Drift', [numIn('aDrift', 'Mean drift over the course', 0, 15, 0.5, 'mm'), numIn('aDriftSd', 'Spread of drift', 0, 8, 0.5, 'mm')]);
    P.rail('Plan', [numIn('aF', 'Re-plan after fraction', 1, 39, 1), numIn('aM', 'Margin', 0, 20, 0.5, 'mm'), numIn('aN', 'Fractions', 10, 40, 1)]);
    P.rail('Errors', [numIn('aSig', 'Systematic error Σ', 0, 8, 0.5, 'mm'), numIn('aSigma', 'Random error σ', 0, 8, 0.5, 'mm')]);
    P.all('Anatomical change as a drift', [
      para('Tumour shrinkage, weight loss, filling of a cavity and swelling move the target slowly and in one direction, so over a course they behave like a systematic error that grows with the fraction number, rather than one fixed at the start. An image-guided set-up does not remove them if the correction is made to bone. A margin set for the first week then fails in the last.'),
      para('A re-plan after fraction F re-centres the dose on the anatomy as it is then. The dose already given is unchanged, so an early re-plan gives most of the benefit and a late one little; the curve shows how much is recovered for each choice of F, and with a large spread of drift between patients a threshold-triggered policy (re-plan only those who need it) beats a fixed day. Compare the population cost: each re-plan takes physics, planning and QA time, and an adaptive workflow has to be safe in its own right.'),
      limits('Linear drift in a random direction with a size drawn from a Gaussian, applied as a displacement of the CTV; shape change, rotation, dose accumulation by deformable registration and the dose to organs at risk are not modelled. The re-plan is assumed perfect and instantaneous.')]);
    P.update = () => {
    const r = adaptive({ P: 400, N: st.aN, Sigma: st.aSig, sigma: st.aSigma, drift: st.aDrift, driftSd: st.aDriftSd, margin: st.aM, F: Math.min(st.aF, st.aN - 1), seed: 5 });
      const F = Math.min(st.aF, st.aN - 1);
      P.strip([ro('Patients covered, re-plan after fraction ' + F, pc(r.replan), '%', 'Margin ' + st.aM + ' mm'), ro('Covered, no re-plan', pc(r.none), '%', 'Drift ' + st.aDrift + ' ± ' + st.aDriftSd + ' mm'), ro('Minimum dose, re-plan', pc(r.replanMin), '%', 'Mean, of prescription'), ro('Minimum dose, no re-plan', pc(r.noneMin), '%', 'Mean, of prescription')]);
      P.say('A re-plan after fraction ' + F + ' takes the patients covered from ' + pc(r.none) + '% to ' + pc(r.replan) + '%.');
      ch.set({ x: { label: 'fraction after which the plan is replaced', name: 'fraction', whole: true }, y: { label: 'patients with minimum dose of at least 95%, %', unit: '%', min: 0, max: 100 }, series: [{ name: 'Re-plan', color: '--s1', pts: r.sweep.map(p => [p[0], 100 * p[1]]) }, { name: 'No re-plan', color: '--s2', dash: [5, 4], pts: [[r.sweep[0][0], 100 * r.none], [r.sweep[r.sweep.length - 1][0], 100 * r.none]] }, pick('This re-plan', '--s3', F, 100 * r.replan)], label: 'Coverage recovered by re-planning at different fractions' });
    };
  }

  // ---------- page: your own breathing trace ----------
  // Pure functions. A trace is { t: Float64Array (s), p: Float64Array (mm), ph: phase 0..1 from end-exhale, fs }.
  // fromTable reads two columns (time and position) from an imported table, in the units the columns state.
  const UNIT_T = { s: 1, sec: 1, ms: 0.001, min: 60 }, UNIT_P = { mm: 1, cm: 10, m: 1000 };
  function fromTable(tab, o) {
    o = o || {}; if (!tab || !tab.rows || !tab.columns || tab.columns.length < 2) return null;
    const ci = o.tcol !== undefined ? o.tcol : 0, cj = o.pcol !== undefined ? o.pcol : 1;
    const ut = (tab.columns[ci].unit || 's').toLowerCase(), up = (tab.columns[cj].unit || 'mm').toLowerCase(), ft = o.tScale || UNIT_T[ut] || 1, fp = o.pScale || UNIT_P[up] || 1;
    const pts = []; for (const r of tab.rows) { const a = +r[ci], b = +r[cj]; if (isFinite(a) && isFinite(b) && typeof r[ci] !== 'string' && typeof r[cj] !== 'string') pts.push([a * ft, b * fp * (o.invert ? -1 : 1)]); }
    if (pts.length < 20) return null;
    pts.sort((x, y) => x[0] - y[0]);
    const clean = [pts[0]]; for (let i = 1; i < pts.length; i++) if (pts[i][0] > clean[clean.length - 1][0] + 1e-9) clean.push(pts[i]);
    const dur = clean[clean.length - 1][0] - clean[0][0]; if (!(dur > 5)) return null;
    return resampleTrace(clean, o.fs || 25);
  }
  function resampleTrace(pts, fs) {                              // uniform sampling by linear interpolation; the baseline is the minimum of the first 10 s
    const t0 = pts[0][0], dur = pts[pts.length - 1][0] - t0, N = Math.floor(dur * fs) + 1, t = new Float64Array(N), p = new Float64Array(N);
    let k = 0; for (let i = 0; i < N; i++) { const x = t0 + i / fs; while (k < pts.length - 2 && pts[k + 1][0] < x) k++; const a = pts[k], b = pts[k + 1], f = b[0] > a[0] ? (x - a[0]) / (b[0] - a[0]) : 0; t[i] = i / fs; p[i] = a[1] + Math.max(0, Math.min(1, f)) * (b[1] - a[1]); }
    let base = Infinity; for (let i = 0; i < Math.min(N, 10 * fs); i++) if (p[i] < base) base = p[i];
    for (let i = 0; i < N; i++) p[i] -= base;
    const tr = { t: t, p: p, fs: fs, ph: new Float64Array(N), opts: {} }; tr.cycles = phaseOf(tr); return tr;
  }
  // Phase from end-exhale: minima of the smoothed trace at least 1.2 s apart and at least 25% of the range from the previous maximum.
  function phaseOf(tr) {
    const N = tr.p.length, w = Math.max(1, Math.round(0.3 * tr.fs)), s = new Float64Array(N); let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < N; i++) { let a = 0, c = 0; for (let j = Math.max(0, i - w); j <= Math.min(N - 1, i + w); j++) { a += tr.p[j]; c++; } s[i] = a / c; if (s[i] < lo) lo = s[i]; if (s[i] > hi) hi = s[i]; }
    const mins = [], gap = Math.round(1.2 * tr.fs); let lastMax = -Infinity, curMin = null;
    for (let i = 1; i < N - 1; i++) {
      if (s[i] > lastMax) lastMax = s[i];
      if (s[i] <= s[i - 1] && s[i] < s[i + 1] && lastMax - s[i] > 0.25 * (hi - lo) && (!mins.length || i - mins[mins.length - 1] > gap)) { mins.push(i); lastMax = s[i]; }
    }
    if (mins.length < 3) { for (let i = 0; i < N; i++) tr.ph[i] = 0; return mins.length; }
    for (let i = 0; i < N; i++) { let k = 0; while (k < mins.length - 1 && mins[k + 1] <= i) k++; const a = i < mins[0] ? mins[0] - (mins[1] - mins[0]) : mins[k], b = i < mins[0] ? mins[0] : k < mins.length - 1 ? mins[k + 1] : mins[k] + (mins[k] - mins[k - 1]); tr.ph[i] = Math.max(0, Math.min(0.9999, (i - a) / (b - a))); }
    tr.period = (mins[mins.length - 1] - mins[0]) / (mins.length - 1) / tr.fs;
    return mins.length;
  }
  // Time-weighted position density (percent per mm) with a block-bootstrap band (blocks of about 10 s, 200 resamples, 5th to 95th percentile).
  function densityOf(tr, o) {
    o = Object.assign({ nb: 30, boot: 200, block: 10, mask: null }, o);
    const N = tr.p.length; let lo = Infinity, hi = -Infinity; for (let i = 0; i < N; i++) { if (tr.p[i] < lo) lo = tr.p[i]; if (tr.p[i] > hi) hi = tr.p[i]; }
    const bw = (hi - lo + 1e-9) / o.nb, hist = idx => { const c = new Float64Array(o.nb); let n = 0; for (const i of idx) { if (o.mask && !o.mask[i]) continue; c[Math.min(o.nb - 1, Math.floor((tr.p[i] - lo) / bw))]++; n++; } return Array.from(c, v => (n ? 100 * v / n / bw : 0)); };
    const all = []; for (let i = 0; i < N; i++) all.push(i);
    const base = hist(all), L = Math.max(1, Math.round(o.block * tr.fs)), nblk = Math.max(1, Math.floor(N / L)), r = rng(17), bands = base.map(() => []);
    for (let b = 0; b < o.boot; b++) { const idx = []; for (let k = 0; k < nblk; k++) { const s0 = Math.floor(r.u() * nblk) * L; for (let i = s0; i < Math.min(N, s0 + L); i++) idx.push(i); } const hh = hist(idx); hh.forEach((v, q) => bands[q].push(v)); }
    const pts = base.map((v, q) => [lo + (q + 0.5) * bw, v]), band = base.map((v, q) => { const s = bands[q].slice().sort((x, y) => x - y); return [lo + (q + 0.5) * bw, s[Math.floor(0.05 * (s.length - 1))], s[Math.floor(0.95 * (s.length - 1))]]; });
    return { pts: pts, band: band, lo: lo, hi: hi, bw: bw };
  }
  function pctOf(a, p) { const s = Array.from(a).sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.max(0, Math.floor(p * (s.length - 1))))]; }
  function analyseTrace(tr, o) {
    o = Object.assign({ R: 15, sigp: 3, win: 0.3, mode: 'phase' }, o);
    const opts = breathingOptions(tr, { R: o.R, sigp: o.sigp, gateWin: o.win, gateMode: o.mode, latency: 0.2, predict: false, hold: 2 }), g = gate(tr, o.win, o.mode);
    const get = id => opts.find(x => x.id === id), all = Array.from(tr.p);
    return { opts: opts, gate: g, itv: get('itv'), mid: get('mid'), free: get('free'), mean: meanOf(all), sd: sdOf(all), range: rangeOf(all), p5: pctOf(all, 0.05), p95: pctOf(all, 0.95), median: pctOf(all, 0.5), dur: tr.t[tr.t.length - 1], cycles: tr.cycles, period: tr.period };
  }
  function sweepGate(tr, o) {                                   // residual SD, margin and duty cycle against gating window
    const out = []; for (const w of [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.8, 1]) { const g = gate(tr, w, o.mode), M = g.pos.length ? marginFromSamples(g.pos, meanOf(g.pos), o.sigp, 0.95) : NaN; out.push({ win: w, duty: g.duty, sd: g.sd, range: g.range[1] - g.range[0], M95: M }); }
    return out;
  }
  function sampleTrace(seed) {                                  // 120 s at 10 Hz: a long dwell at the low (exhale) end, a brief excursion to the high end; period 4.2 s and amplitude 14 mm with 12% variation per breath
    const r = rng(seed || 9), fs = 10, N = 120 * fs, rows = []; let tk = 0, tauk = 4.2, Ak = 14;
    const fresh = () => { tauk = 4.2 * Math.max(0.5, 1 + 0.12 * r.n()); Ak = 14 * Math.max(0.3, 1 + 0.12 * r.n()); };
    fresh();
    for (let i = 0; i < N; i++) { const t = i / fs; while (t >= tk + tauk) { tk += tauk; fresh(); } const f = (t - tk) / tauk; rows.push([+t.toFixed(2), +(50 + Ak * Math.pow(Math.abs(Math.sin(Math.PI * f)), 4)).toFixed(2)]); }
    return { kind: 'table', name: 'Synthetic breathing trace (sample)', columns: [{ name: 'time', unit: 's' }, { name: 'position', unit: 'mm' }], rows: rows, meta: { sample: true } };
  }
  const OB = { tab: null, tr: null, name: '', R: 15, sigp: 3, win: 30, mode: 'phase', invert: false, keep: false, fs: 25 };
  function setTrace(tab) { OB.tab = tab; OB.tr = fromTable(tab, { invert: OB.invert, fs: OB.fs }); OB.name = tab ? tab.name : ''; }
  const F2 = (id, label, value, min, max, step, unit, on) => U.number({ id: id, label: label, value: value, min: min, max: max, step: step, unit: unit, onChange: on });
  function drawOwn() {
    const imp = BL.importer, [c1, c3, c2] = P.stage([['trace', 'Your trace', '', 'Your trace, first 60 s', 'Trace'], ['gating', 'Gating trade-off', '', 'Gating: residual motion against duty cycle', 'Gating'], ['density', 'Position density', '', 'Probability density of the position', 'Density']], 'two');
    const set = (k, v) => { OB[k] = v; P.update(); };
    P.wb.own(U.button({ id: 'mo-own-load', label: 'Load a trace', icon: 'download', kind: 'primary', size: 'small', onClick: () => imp.open({ accept: ['table'], title: 'Load a breathing trace (time, position)', help: 'Two columns: time (s or ms) and position (mm or cm). Larger values are taken as inhale unless you invert the sign.', sample: () => sampleTrace(9), onData: r => { setTrace(r); P.update(); } }) }));
    P.wb.own(U.button({ id: 'mo-own-sample', label: 'Use the sample trace', size: 'small', onClick: () => { setTrace(sampleTrace(9)); P.update(); } }));
    P.wb.own(imp.clearButton('motion', () => { OB.tr = null; OB.tab = null; try { imp.forget('motion'); } catch (e) { /* none */ } P.update(); }));
    P.rail('Gating', [F2('mo-own-win', 'Gating window', OB.win, 5, 100, 5, '%', v => set('win', v)), U.seg({ id: 'mo-own-mode', label: 'Gate on', items: [['phase', 'Phase'], ['amp', 'Amplitude']], value: OB.mode, block: true, onChange: v => set('mode', v) })]);
    P.rail('Target and dose edge', [F2('mo-own-R', 'CTV radius', OB.R, 3, 50, 1, 'mm', v => set('R', v)), F2('mo-own-sp', 'Penumbra σp', OB.sigp, 0, 10, 0.5, 'mm', v => set('sigp', v))]);
    P.rail('Your data', [U.toggle({ id: 'mo-own-invert', label: 'Smaller values are inhale (invert the sign)', value: OB.invert, onChange: v => { OB.invert = v; if (OB.tab) setTrace(OB.tab); P.update(); } }),
      U.toggle({ id: 'mo-own-keep', label: 'Keep on this device', check: true, value: OB.keep, onChange: v => { OB.keep = v; if (OB.tab) try { imp.remember('motion', OB.tab, OB.keep); } catch (e) { /* ok */ } } }), imp.privacyNote()]);
    P.panel('Your own breathing trace', [
      para('Load a table of time and target (or surrogate) position, for example the output of a respiratory monitor or a tracked marker. The first column is time, the second position; units come from the column headings (s or ms; mm or cm). Use data with no patient identifiers. A sample trace is built in.')]);
    P.panel('Reading the pictures', [
      para('Band: the 5th to 95th percentile of the density over 200 resamples of 10 s blocks of your trace, so it shows how much the density depends on which breaths happened to be recorded. A short trace gives a wide band.', 'small'),
      para('Each point is a gating window from 10% to 100% of the cycle. A narrower window cuts the residual motion and the margin and lengthens the treatment by 1 / duty cycle.', 'small')]);
    const more = P.more('mo-own-tiles'), box = h('div', { class: 'stack' });
    P.all('The options on your trace', [box]);
    P.update = () => {
      const tr = OB.tr, no = 'Load a breathing trace, or use the sample, to see it here.';
      const S0 = (dur, br, brs, rg, mn, dt, sd, itv, mid) => {
        P.strip([ro('Mid-ventilation margin for 95% dose', mid, tr ? 'mm' : '', 'CTV radius ' + OB.R + ' mm'), ro('{ITV} margin', itv, tr ? 'mm' : '', 'Half of the full range'), ro('Gating duty cycle', dt, tr ? '%' : '', 'Window ' + OB.win + '% of ' + (OB.mode === 'amp' ? 'the range' : 'the cycle')), ro('Residual motion', sd, tr ? 'mm' : '', 'SD with the beam on')]);
        more([ro('Duration', dur, tr ? 's' : '', 'Of the trace'), ro('Breaths found', br, '', brs), ro('Position range (5th to 95th percentile)', rg, tr ? 'mm' : '', 'Of the trace'), ro('Mean position', mn, tr ? 'mm above end-exhale' : '', 'Time-weighted')]);
      };
      if (!tr) {
        S0('–', '–', 'No trace yet', '–', '–', '–', '–', '–', '–');
        for (const c of [c1, c2, c3]) c.set({ series: [], label: 'No trace loaded', empty: no });
        fill(box, para(OB.tab ? 'That table did not give a usable trace: it needs at least 20 numeric rows over more than 5 s.' : 'No trace loaded yet.', 'small muted'));
        P.say(OB.tab ? 'That table did not give a usable trace: it needs at least 20 numeric rows over more than 5 s.' : 'No trace loaded yet.', OB.tab ? { text: 'Not usable', kind: 'warn' } : null);
        return;
      }
    const A = analyseTrace(tr, { R: OB.R, sigp: OB.sigp, win: OB.win / 100, mode: OB.mode }), D = densityOf(tr), Dg = densityOf(tr, { mask: A.gate.on, boot: 0 }), sw = sweepGate(tr, { mode: OB.mode, sigp: OB.sigp });
      const itv = (A.range[1] - A.range[0]) / 2;
      S0(f1(A.dur), String(A.cycles), A.period ? 'period ' + f1(A.period) + ' s' : 'No regular period', f1(A.p95 - A.p5), f1(A.mean), fmt.fix(100 * A.gate.duty, 0), f1(A.gate.sd), f1(itv), f1(A.mid.M95));
      P.say((OB.name || 'Your trace') + ': ' + A.cycles + ' breaths in ' + f1(A.dur) + ' s.');
    const nShow = Math.min(tr.t.length, Math.round(60 * tr.fs)), step = Math.max(1, Math.round(tr.fs / 10));
      c1.set({ x: { label: 'Time (s)', name: 'time', unit: 's' }, y: { label: 'Position (mm above end-exhale)', unit: 'mm', name: 'position' }, series: [{ name: 'Target position', color: '--s1', width: 1.5, pts: Array.from({ length: nShow }, (_, i) => [tr.t[i], tr.p[i]]).filter((_, i) => i % step === 0) }, { name: 'Beam on (gating)', color: '--s2', width: 2.5, pts: Array.from({ length: nShow }, (_, i) => [tr.t[i], A.gate.on[i] ? tr.p[i] : NaN]).filter((_, i) => i % step === 0) }], label: 'Your breathing trace with the gated beam-on samples' });
      c2.set({ x: { label: 'Position (mm)', name: 'position', unit: 'mm' }, y: { label: 'Probability density (% per mm)', min: 0 }, series: [{ name: 'All the time, with 90% band', color: '--s1', pts: D.pts, band: D.band, fill: true }, { name: 'Beam on (gating)', color: '--s2', pts: A.gate.pos.length ? Dg.pts.map(p => [p[0], p[1]]) : [] }], label: 'Probability density of the target position, with a block-bootstrap band' });
      c3.set({ x: { label: 'Duty cycle (% of the time the beam is on)', name: 'duty', unit: '%', min: 0, max: 100 }, y: { label: 'Residual motion while gated (mm)', unit: 'mm', min: 0 }, series: [{ name: 'SD of position', color: '--s1', markers: true, pts: sw.map(r => [100 * r.duty, r.sd]) }, { name: 'Margin for 95% dose', color: '--s2', dash: [5, 3], pts: sw.filter(r => isFinite(r.M95)).map(r => [100 * r.duty, r.M95]) }], label: 'Residual motion and margin against the duty cycle' });
      fill(box, [table('mo-own-table', 'The six ways of treating your trace', ['Option', 'Duty cycle', 'Residual SD, mm', 'Residual range, mm', 'Margin to cover every sample, mm', 'Margin for 95% dose, mm', 'Field length for this CTV, mm'], A.opts.map(o => ({ on: o.id === 'mid' || o.id === 'itv', cells: [o.name, o.id === 'hold' ? 'about 0.5 (typical)' : f2(o.duty), f1(o.sd), f1(o.range[1] - o.range[0]), f1(o.geo), f1(o.M95), f1(o.field)] }))),
      para('The ITV covers every sample, so its margin is half the full range of your trace (' + f1((A.range[1] - A.range[0]) / 2) + ' mm). Mid-ventilation plans on the time-weighted mean position (' + f1(A.mean) + ' mm above the lowest value in the first 10 s) and asks for the dose criterion, giving ' + f1(A.mid.M95) + ' mm: ' + f1((A.range[1] - A.range[0]) / 2 - A.mid.M95) + ' mm less on each side for this CTV and penumbra. What it assumes: motion along one axis, in the same units for the target as for the position you entered; the trace is representative of the treatment (baseline drift and a mean that differs from the planning scan are not in the estimate); the same analysis functions as the simulated breathing tab, with a 2 mm breath-hold reproducibility and 200 ms tracking latency for the other rows. Low values are taken as end-exhale.', 'small muted')]);
    };
  }

  BL.addStyle('motion', `
    #motion .sym { text-transform: none; letter-spacing: 0; }
    .mo-hl > * { background: var(--tint); }
    .mo-cmb td { padding: var(--sp-1); } .mo-cmb td .input { width: 100%; min-width: calc(72px * var(--ts)); } .mo-cmb td:first-child .input { min-width: calc(170px * var(--ts)); } .mo-cmb .input.num { text-align: right; }
    #view[data-tier="compact"] #motion :is(.chart-top .chart-legend > button, .ui-predict .input) { min-height: 36px; }`);
  const DRAW = { pop: drawPop, recipe: drawRecipe, combine: drawCombine, igrt: drawIgrt, breath: drawBreath, inter: drawInter, fourd: drawFourd, rot: drawRot, adapt: drawAdapt, own: drawOwn };
  function destroyCharts() { for (const c of charts) { try { c.destroy(); } catch (e) { /* gone */ } } charts = []; }
  // The page a press on its name opens keeps the values set there; a set-up from the list, a link or "Reset set-up" starts it
  // afresh. A page opened by its name, or with no set-up in the address, may so hold numbers that are not the set-up's: it then
  // claims no set-up's name (LOOSE: such a page's history entry, for Back), and the list or a link still starts one afresh.
  let picked = null; const LOOSE = new Set();
  const entry = () => { try { return (history.state && history.state.bl) || 0; } catch (e) { return 0; } };
  const asSetup = id => { const want = Object.assign({}, DEF, PRE[id]), re = KEYS[PRE[id].tab]; return Object.keys(DEF).every(k => k === 'tab' || !(re.test(k) || k in PRE[id]) || JSON.stringify(st[k]) === JSON.stringify(want[k])); };
  BL.views.motion = {
    enter(root, arg) {
      W3.add(MISSIONS);
      const odd = arg && !PRE[arg] ? arg : ''; if (odd) arg = undefined;
      const kept = BL.store.get('motionLab', undefined), own = !!arg && (picked === arg || (LOOSE.has(entry()) && !!BL.navKind && BL.navKind() === 'back')); picked = null;
      st = Object.assign(clone(DEF), isObj(kept) ? kept : null);
      if (!Array.isArray(st.cmb) || st.cmb.length !== 4 || st.cmb.some(r => !Array.isArray(r) || r.length !== 7)) st.cmb = clone(DEF.cmb);
      const name = arg || (st.tab === 'breath' && st.bSel === 'gate' ? 'gating' : ROUTE[st.tab] || 'population'), loose = (own || !arg) && !asSetup(name);
      if (loose && entry()) LOOSE.add(entry()); else LOOSE.delete(entry());
      const wb = U.workbench({ id: 'motion', eyebrow: 'Planning', title: 'Motion and margins', stage: 'screen', stageTitle: 'Pictures', missions: true,
        purpose: 'Simulate the geometric errors of a course of radiotherapy, the image guidance that reduces them, and the motion management of a breathing target, then find the margin each case needs. Load your own breathing trace to see its position density, gating trade-off and margins.',
        presets: { view: 'motion', current: loose ? null : name },
        limits: 'The CTV is a sphere (or a slab in one dimension) inside a larger concentric dose region, and errors are independent and Gaussian unless a page says otherwise: results are statements about geometry and blurring, not about a particular plan. Populations are simulated, so percentages carry a sampling uncertainty (shown as a band where it matters).',
        about: [h('p', { text: 'Margins here mean the distance from the CTV surface to the 95% isodose of the static plan. The dose edge is a Gaussian (error function) of the stated penumbra width. Controls for the current topic are in the rail; the pictures and tables follow the settings.' })] });
      if (PRE[arg] && !loose) wb.setup(arg, () => { const re = KEYS[PRE[arg].tab]; for (const k of Object.keys(DEF)) if (re.test(k)) st[k] = clone(DEF[k]); Object.assign(st, PRE[arg]); });
      if (PRE[arg]) st.tab = PRE[arg].tab;            // Back: the page of this address, with the values the trainee left there
      if (!DRAW[st.tab]) st.tab = 'pop';
      tab = st.tab; save();
      wb.topics(U.tabs({ id: 'mo-tab', label: 'Topic', items: TABS, value: tab, onChange: v => { picked = v === 'breath' && st.bSel === 'gate' ? 'gating' : ROUTE[v]; BL.go('motion-' + picked); } }));
      const q = wb.hint('Try this: ' + TRY[tab].charAt(0).toLowerCase() + TRY[tab].slice(1)); if (q) q.id = 'mo-try';
      root.appendChild(wb.root);
      P = page(wb);
      DRAW[tab]();
      P.update();
      if (odd && BL.unknownArg) BL.unknownArg('motion', odd);
    },
    leave() { destroyCharts(); P = null; },
  };
  BL.motion.own = { fromTable: fromTable, resample: resampleTrace, density: densityOf, analyse: analyseTrace, sweepGate: sweepGate, sample: sampleTrace, phaseOf: phaseOf, data: OB };
})();
