/* Beamline Lab, Image quality lab (#iq): resolution (edge and slit/wire MTF), noise (NPS), DQE, contrast and detectability,
 * ROC, and display. Written for the diagnostic imaging pathway; radiotherapy imaging (EPID, CBCT, CT simulator) uses the same ideas.
 *
 * BL.iq holds the pure functions, so tests and tutorials reproduce every number without a page:
 *   synthetic systems with a KNOWN presampled MTF (Gaussian blur times a square pixel aperture) and a KNOWN noise power spectrum,
 *   the edge and slit/wire analysis, the NPS estimator, the DQE chain, a contrast-detail phantom, observer models
 *   (non-prewhitening, prewhitening, channelised Hotelling) and ROC statistics (empirical, Hanley-McNeil, bootstrap, binormal ML).
 * Everything is derived here from the definitions: the formulas are in the comments above each function.
 *
 * What is NOT modelled (stated again on the page): the synthetic detector is linear and shift-invariant, its noise is Gaussian,
 * noise aliasing and detector lag are left out, and the "true" curves are the model's own, not those of a product.
 * Units: lengths mm, frequencies cycles/mm, air kerma in micro-gray, fluence in photons per mm2. */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt;
  const iq = BL.iq = {};
  const PI = Math.PI;

  // ================================================================ numerics
  function rng(seed) {
    let a = (seed * 2654435761 + 12345) >>> 0, spare = null;
    const u = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    for (let i = 0; i < 4; i++) u();
    return { u: u, g() { if (spare !== null) { const s = spare; spare = null; return s; } let x, y, r; do { x = 2 * u() - 1; y = 2 * u() - 1; r = x * x + y * y; } while (r >= 1 || r === 0); const f = Math.sqrt(-2 * Math.log(r) / r); spare = y * f; return x * f; } };
  }
  iq.rng = rng;
  const pow2 = n => n > 0 && (n & (n - 1)) === 0;
  const nextPow2 = n => { let p = 1; while (p < n) p <<= 1; return p; };
  // radix-2 FFT, no scaling in either direction (fft2 with inv = true divides by nx * ny)
  function fft1(re, im, n, inv) {
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = (inv ? 2 : -2) * PI / len, wr = Math.cos(ang), wi = Math.sin(ang), half = len >> 1;
      for (let i = 0; i < n; i += len) {
        let cr = 1, ci = 0;
        for (let k = 0; k < half; k++) {
          const a = i + k, b = a + half, xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
          re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
          const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
        }
      }
    }
  }
  function fft2(re, im, nx, ny, inv) {
    if (!pow2(nx) || !pow2(ny)) throw new Error('fft2: sizes must be powers of two');
    const rr = new Float64Array(Math.max(nx, ny)), ri = new Float64Array(Math.max(nx, ny));
    for (let y = 0; y < ny; y++) {
      const o = y * nx;
      for (let x = 0; x < nx; x++) { rr[x] = re[o + x]; ri[x] = im[o + x]; }
      fft1(rr, ri, nx, inv);
      for (let x = 0; x < nx; x++) { re[o + x] = rr[x]; im[o + x] = ri[x]; }
    }
    for (let x = 0; x < nx; x++) {
      for (let y = 0; y < ny; y++) { rr[y] = re[y * nx + x]; ri[y] = im[y * nx + x]; }
      fft1(rr, ri, ny, inv);
      for (let y = 0; y < ny; y++) { re[y * nx + x] = rr[y]; im[y * nx + x] = ri[y]; }
    }
    if (inv) { const s = 1 / (nx * ny); for (let i = 0; i < nx * ny; i++) { re[i] *= s; im[i] *= s; } }
  }
  iq.fft1 = fft1; iq.fft2 = fft2;
  // error function, Abramowitz and Stegun 7.1.26 (absolute error below 1.5e-7)
  function erf(x) {
    const s = x < 0 ? -1 : 1; x = Math.abs(x);
    const t = 1 / (1 + 0.3275911 * x);
    return s * (1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x));
  }
  const Phi = x => 0.5 * (1 + erf(x / Math.SQRT2));
  function PhiInv(p) { if (p <= 0) return -8; if (p >= 1) return 8; let lo = -8, hi = 8; for (let i = 0; i < 60; i++) { const m = 0.5 * (lo + hi); if (Phi(m) < p) lo = m; else hi = m; } return 0.5 * (lo + hi); }
  iq.erf = erf; iq.Phi = Phi; iq.PhiInv = PhiInv;
  const sinc = x => (Math.abs(x) < 1e-9 ? 1 : Math.sin(PI * x) / (PI * x));
  // the transform of the projected image of a uniform disc (a wire seen end-on is a disc, its line profile is a half-ellipse):
  // (2/pi) integral of sqrt(1 - u^2) cos(x u) du, by Gauss-Chebyshev quadrature of the second kind (64 nodes)
  const GC = (() => { const n = 64, u = [], w = []; for (let k = 1; k <= n; k++) { const t = k * PI / (n + 1); u.push(Math.cos(t)); w.push(PI / (n + 1) * Math.sin(t) * Math.sin(t)); } return { u: u, w: w }; })();
  const jinc = x => { let s = 0; for (let k = 0; k < GC.u.length; k++) s += GC.w[k] * Math.cos(x * GC.u[k]); return s * 2 / PI; };
  iq.sinc = sinc; iq.jinc = jinc;
  // solve A x = b by Gaussian elimination with partial pivoting (A is n x n, row-major array of arrays)
  function solve(A, b) {
    const n = b.length, M = A.map((r, i) => r.slice().concat([b[i]]));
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
  iq.solve = solve;
  // Nelder-Mead simplex minimiser, f over a vector; returns { x, f }
  function nelderMead(f, x0, step, iters) {
    const n = x0.length; let S = [x0.slice()];
    for (let i = 0; i < n; i++) { const v = x0.slice(); v[i] += step[i]; S.push(v); }
    let F = S.map(f);
    for (let it = 0; it < (iters || 400); it++) {
      const idx = F.map((_, i) => i).sort((a, b) => F[a] - F[b]); S = idx.map(i => S[i]); F = idx.map(i => F[i]);
      if (Math.abs(F[n] - F[0]) < 1e-12 * (1 + Math.abs(F[0]))) break;
      const c = new Array(n).fill(0); for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) c[k] += S[i][k] / n;
      const mix = (a, t) => c.map((v, k) => v + t * (a[k] - v)), r = mix(S[n], -1), fr = f(r);
      if (fr < F[0]) { const e = mix(S[n], -2), fe = f(e); if (fe < fr) { S[n] = e; F[n] = fe; } else { S[n] = r; F[n] = fr; } }
      else if (fr < F[n - 1]) { S[n] = r; F[n] = fr; }
      else { const cc = mix(S[n], fr < F[n] ? -0.5 : 0.5), fc = f(cc); if (fc < Math.min(fr, F[n])) { S[n] = cc; F[n] = fc; } else for (let i = 1; i <= n; i++) { S[i] = S[i].map((v, k) => S[0][k] + 0.5 * (v - S[0][k])); F[i] = f(S[i]); } }
    }
    let b = 0; for (let i = 1; i <= n; i++) if (F[i] < F[b]) b = i;
    return { x: S[b], f: F[b] };
  }
  iq.nelderMead = nelderMead;
  const mean = a => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]; return a.length ? s / a.length : NaN; };
  const sdev = a => { const m = mean(a); let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - m) * (a[i] - m); return a.length > 1 ? Math.sqrt(s / (a.length - 1)) : NaN; };
  iq.mean = mean; iq.sd = sdev;
  const median = a => { const s = Array.from(a).sort((p, q) => p - q), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : 0.5 * (s[n / 2 - 1] + s[n / 2])) : NaN; };
  // linear interpolation of y(x) for increasing x
  function interp(xs, ys, x) {
    const n = xs.length; if (!n) return NaN; if (x <= xs[0]) return ys[0]; if (x >= xs[n - 1]) return ys[n - 1];
    let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (xs[m] <= x) lo = m; else hi = m; }
    return ys[lo] + (ys[hi] - ys[lo]) * (x - xs[lo]) / (xs[hi] - xs[lo] || 1);
  }
  iq.interp = interp;
  // the first frequency at which a decreasing curve falls to a level (linear interpolation), or null
  function crossing(f, m, level) {
    for (let i = 1; i < f.length; i++) if (m[i - 1] >= level && m[i] < level) return f[i - 1] + (f[i] - f[i - 1]) * (m[i - 1] - level) / ((m[i - 1] - m[i]) || 1);
    return null;
  }
  iq.crossing = crossing;

  // ================================================================ the synthetic system and its true MTF
  // sys: { pitch (mm), fill (aperture width as a share of the pitch), sigma (Gaussian blur, standard deviation in mm) }
  // True presampled MTF along the normal to an edge tilted by theta: T(f) = exp(-2 pi^2 sigma^2 f^2) sinc(a f cos t) sinc(a f sin t),
  // where a = fill * pitch is the width of the square aperture (its projection on the normal is a trapezoid).
  iq.SYS = { pitch: 0.15, fill: 1, sigma: 0.06 };
  iq.trueMTF = function (sys, f, theta) {
    const t = (theta || 0) * PI / 180, a = sys.fill * sys.pitch;
    return Math.exp(-2 * PI * PI * sys.sigma * sys.sigma * f * f) * sinc(a * f * Math.cos(t)) * sinc(a * f * Math.sin(t));
  };
  iq.trueCurve = function (sys, fmax, n, theta) { const f = [], m = []; for (let i = 0; i <= n; i++) { const x = fmax * i / n; f.push(x); m.push(iq.trueMTF(sys, x, theta)); } return { f: f, mtf: m }; };
  iq.trueFrac = function (sys, level, theta) { // frequency at which the true MTF falls to level (bisection on a monotone stretch)
    let lo = 0, hi = 0.99 / (sys.fill * sys.pitch || 1) || 10; const fN = 1 / (2 * sys.pitch);
    hi = Math.max(hi, fN * 2); if (iq.trueMTF(sys, hi, theta) > level) return null;
    for (let i = 0; i < 70; i++) { const m = 0.5 * (lo + hi); if (iq.trueMTF(sys, m, theta) > level) lo = m; else hi = m; }
    return 0.5 * (lo + hi);
  };

  // ---- a test object image. kind 'edge' (a step), 'slit' (width mm), 'wire' (diameter mm), tilted by `angle` degrees from the columns.
  // Each pixel value is the object blurred by the Gaussian (a normal CDF for the edge) and averaged over the square aperture
  // (sub x sub sample points), so the presampled MTF of the image is exactly trueMTF(sys, f, angle) up to the sub-sampling.
  // Returns { data, nx, ny, pitch, spacing }. noise: standard deviation of added Gaussian noise as a fraction of the step height
  // (edge) or of the peak (slit, wire). tilt: a straight background ramp across the columns, as a fraction of the step or peak.
  iq.lineImage = function (sys, o) {
    o = Object.assign({ kind: 'edge', nx: 128, ny: 128, angle: 3, noise: 0.005, tilt: 0, width: 0.02, seed: 1, sub: 10 }, o);
    const p = sys.pitch, a = sys.fill * p / p, sg = Math.max(sys.sigma, 1e-4), nx = o.nx, ny = o.ny, th = o.angle * PI / 180, c = Math.cos(th), s = Math.sin(th);
    const cx = (nx - 1) / 2 + 0.31, cy = (ny - 1) / 2, R = rng(o.seed), ns = Math.max(2, o.sub | 0);
    let g;                                                   // the blurred object as a function of the distance d (mm) from its centre line
    if (o.kind === 'edge') g = d => Phi(d / sg);
    else if (o.kind === 'slit') { const w = o.width / 2; g = d => Phi((d + w) / sg) - Phi((d - w) / sg); }
    else {                                                   // wire: half-ellipse profile of a disc of diameter D, blurred numerically
      const D = o.width, ds = Math.max(1e-4, Math.min(sg, D) / 12), L = D / 2 + 6 * sg + 2 * p, n = Math.ceil(2 * L / ds) + 1, tab = new Float64Array(n);
      const kern = []; const kw = Math.ceil(5 * sg / ds); let ks = 0; for (let k = -kw; k <= kw; k++) { const v = Math.exp(-0.5 * (k * ds / sg) * (k * ds / sg)); kern.push(v); ks += v; }
      for (let i = 0; i < n; i++) { const x = -L + i * ds; let acc = 0; for (let k = -kw; k <= kw; k++) { const y = x - k * ds, t = 1 - 4 * y * y / (D * D); if (t > 0) acc += Math.sqrt(t) * kern[k + kw]; } tab[i] = acc / ks; }
      g = d => { const u = (d + L) / ds; if (u <= 0 || u >= n - 1) return 0; const i = Math.floor(u), f = u - i; return tab[i] * (1 - f) + tab[i + 1] * f; };
    }
    let peak = 1;
    if (o.kind !== 'edge') { peak = 0; for (let i = -200; i <= 200; i++) peak = Math.max(peak, g(i * 0.0005)); }
    const data = new Float32Array(nx * ny), far = a * 0.5 * (c + s) + 7 * sg / p + (o.kind === 'wire' ? o.width / p : o.kind === 'slit' ? o.width / p : 0) * 0.5;
    const offs = []; for (let k = 0; k < ns; k++) offs.push(((k + 0.5) / ns - 0.5) * a);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const d = (i - cx) * c - (j - cy) * s;
      let v;
      if (Math.abs(d) > far) v = o.kind === 'edge' ? (d > 0 ? 1 : 0) : 0;
      else { let acc = 0; for (let ky = 0; ky < ns; ky++) for (let kx = 0; kx < ns; kx++) acc += g((d + offs[kx] * c - offs[ky] * s) * p); v = acc / (ns * ns); if (o.kind !== 'edge') v /= peak; }
      data[j * nx + i] = v + o.tilt * (i - cx) / nx + o.noise * R.g();
    }
    return { data: data, nx: nx, ny: ny, pitch: p, spacing: [p, p], truthAngle: o.angle, kind: o.kind, width: o.width };
  };

  // ================================================================ the edge and slit/wire analysis
  function transposed(img) { const t = new Float32Array(img.data.length), nx = img.nx, ny = img.ny; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) t[i * ny + j] = img.data[j * nx + i]; return { data: t, nx: ny, ny: nx, pitch: img.pitch }; }
  // fit x = a + s j through points by least squares, rejecting points more than rej pixels off (one pass)
  function fitLine(xs, rej) {
    const n = xs.length; let use = xs.map(() => true), a = 0, s = 0;
    for (let pass = 0; pass < 2; pass++) {
      let sj = 0, sx = 0, sjj = 0, sjx = 0, m = 0;
      for (let j = 0; j < n; j++) if (use[j] && isFinite(xs[j])) { sj += j; sx += xs[j]; sjj += j * j; sjx += j * xs[j]; m++; }
      if (m < 3) break;
      const den = m * sjj - sj * sj; s = (m * sjx - sj * sx) / den; a = (sx - s * sj) / m;
      if (pass === 0 && rej) use = xs.map((x, j) => isFinite(x) && Math.abs(x - a - s * j) <= rej);
    }
    let r2 = 0, m = 0; for (let j = 0; j < n; j++) if (use[j] && isFinite(xs[j])) { r2 += (xs[j] - a - s * j) * (xs[j] - a - s * j); m++; }
    return { a: a, s: s, rms: Math.sqrt(r2 / Math.max(1, m)), used: m };
  }
  // The edge or line position in each row, then the straight line through them. Edge: the area above the row's step (exact
  // for a symmetric blur). Line: the centroid of the peak within a window about a first estimate.
  function locate(img, kind) {
    const nx = img.nx, ny = img.ny, d = img.data, pos = new Array(ny);
    if (kind === 'edge') {
      const lo = [], hi = [];
      for (let j = 0; j < ny; j++) { lo.push(0.5 * (d[j * nx] + d[j * nx + 1])); hi.push(0.5 * (d[j * nx + nx - 1] + d[j * nx + nx - 2])); }
      const L = median(lo), Rr = median(hi), step = Rr - L;
      for (let j = 0; j < ny; j++) { let sum = 0; for (let i = 0; i < nx; i++) sum += (Rr - d[j * nx + i]) / step; pos[j] = sum - 0.5; }
      const fit = fitLine(pos, 4); fit.low = L; fit.high = Rr; fit.step = step; return fit;
    }
    const first = new Array(ny);
    for (let j = 0; j < ny; j++) { let best = -Infinity, bi = 0; for (let i = 1; i < nx - 1; i++) { const v = d[j * nx + i - 1] + d[j * nx + i] + d[j * nx + i + 1]; if (v > best) { best = v; bi = i; } } first[j] = bi; }
    let fit = fitLine(first, 3);
    for (let pass = 0; pass < 2; pass++) {
      for (let j = 0; j < ny; j++) {
        const c0 = fit.a + fit.s * j, i0 = Math.max(0, Math.round(c0 - 6)), i1 = Math.min(nx - 1, Math.round(c0 + 6)); let base = 0, nb = 0;
        for (let i = 0; i < nx; i++) if (Math.abs(i - c0) > 10) { base += d[j * nx + i]; nb++; }
        base = nb ? base / nb : 0; let sw = 0, sxw = 0;
        for (let i = i0; i <= i1; i++) { const v = d[j * nx + i] - base; sw += v; sxw += v * i; }
        pos[j] = sw > 0 ? sxw / sw : NaN;
      }
      fit = fitLine(pos, 2);
    }
    return fit;
  }
  const windowFn = (kind, t) => (kind === 'hann' ? 0.5 * (1 + Math.cos(PI * t)) : kind === 'hamming' ? 0.54 + 0.46 * Math.cos(PI * t) : 1);

  // MTF of an image of an edge or a line.
  // o: { kind: 'edge' | 'slit' | 'wire', os (oversampling: bin width = pitch / os), window: 'none' | 'hamming' | 'hann', half (mm kept each
  //   side of the peak), orient: 'auto' | 'columns' | 'rows', width (slit width or wire diameter, mm, for the correction), fmax }
  // Steps: orient the edge, find it in every row, fit a line (the angle), project every pixel on the normal (distance d), average the
  // values in bins of width pitch/os (the ESF), differentiate (the LSF; for a line image the profile is the LSF), window, FFT,
  // divide by the value at zero, divide by the transfer function of the binning and the finite difference (edge: sinc squared of f times the bin width; with one bin per pixel the binning cannot be undone because aliasing dominates, so only the difference is corrected), the slit or the wire.
  iq.lineMTF = function (img0, o) {
    o = Object.assign({ kind: 'edge', os: 4, window: 'hann', half: 3, orient: 'auto', width: 0.02, fmax: 0 }, o);
    let img = { data: img0.data, nx: img0.nx, ny: img0.ny, pitch: img0.pitch || (img0.spacing ? img0.spacing[0] : 0.1) }, flipped = false;
    if (o.orient === 'rows' || (o.orient === 'auto' && img.ny > 0)) {
      let gx = 0, gy = 0;
      for (let j = 0; j < img.ny - 1; j++) for (let i = 0; i < img.nx - 1; i++) { const v = img.data[j * img.nx + i]; gx += Math.abs(img.data[j * img.nx + i + 1] - v); gy += Math.abs(img.data[(j + 1) * img.nx + i] - v); }
      if (o.orient === 'rows' || gy > gx) { img = transposed(img); flipped = true; }
    }
    const nx = img.nx, ny = img.ny, p = img.pitch, kind = o.kind;
    if (nx < 24 || ny < 16) return { error: 'The image is too small: it needs at least 24 pixels across the edge and 16 rows.' };
    const fit = locate(img, kind), th = Math.atan(fit.s), c = Math.cos(th);
    let dm = Infinity; for (let j = 0; j < ny; j++) { const x = fit.a + fit.s * j; dm = Math.min(dm, x, nx - 1 - x); }
    dm *= c;
    const halfPx = Math.min(dm, o.half / p);
    if (!(halfPx >= 6)) return { error: 'The ' + (kind === 'edge' ? 'edge' : 'line') + ' is too close to the border of the image: at least 6 pixels are needed on each side of it (' + (isFinite(dm) ? dm.toFixed(1) : 'none') + ' found).' };
    const os = Math.max(1, o.os), nb = Math.floor(2 * halfPx * os), sum = new Float64Array(nb), cnt = new Float64Array(nb);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const d = (i - fit.a - fit.s * j) * c, k = Math.floor((d + halfPx) * os);
      if (k >= 0 && k < nb) { sum[k] += img.data[j * nx + i]; cnt[k]++; }
    }
    const esf = new Float64Array(nb); let empty = 0;
    for (let k = 0; k < nb; k++) if (cnt[k] > 0) esf[k] = sum[k] / cnt[k]; else { esf[k] = NaN; empty++; }
    for (let k = 0; k < nb; k++) if (isNaN(esf[k])) {
      let l = k - 1, r = k + 1; while (l >= 0 && isNaN(esf[l])) l--; while (r < nb && isNaN(esf[r])) r++;
      esf[k] = l < 0 ? esf[r] : r >= nb ? esf[l] : esf[l] + (esf[r] - esf[l]) * (k - l) / (r - l);
    }
    const delta = p / os;                                     // bin width, mm
    let lsf, xs0, lineContrast = 0;
    if (kind === 'edge') { lsf = new Float64Array(nb - 1); for (let k = 0; k < nb - 1; k++) lsf[k] = (esf[k + 1] - esf[k]) / delta; xs0 = 0.5; }
    else { lsf = Float64Array.from(esf); const m = Math.max(2, Math.floor(0.15 * nb)); let b = 0; for (let k = 0; k < m; k++) b += lsf[k] + lsf[nb - 1 - k]; b /= 2 * m; let top = -Infinity; for (let k = 0; k < nb; k++) { lsf[k] -= b; top = Math.max(top, lsf[k]); } lineContrast = top; xs0 = 0; }
    let tot = 0; for (let k = 0; k < lsf.length; k++) tot += lsf[k];
    if (tot < 0) for (let k = 0; k < lsf.length; k++) lsf[k] = -lsf[k];
    const n = lsf.length; let pk = 0, pb = -Infinity; const sm = Math.max(1, Math.round(os));
    for (let k = 0; k < n; k++) { let s = 0, m = 0; for (let q = -sm; q <= sm; q++) if (k + q >= 0 && k + q < n) { s += lsf[k + q]; m++; } s /= m; if (s > pb) { pb = s; pk = k; } }
    const hw = Math.max(4, Math.min(Math.round(o.half / delta), pk, n - 1 - pk)), seg = hw * 2 + 1, nf = Math.max(4096, nextPow2(seg * 8)), re = new Float64Array(nf), im = new Float64Array(nf);
    for (let q = -hw; q <= hw; q++) re[q + hw] = lsf[pk + q] * windowFn(o.window, q / (hw + 1));
    let f0 = 0; for (let k = 0; k < nf; k++) f0 += re[k];
    fft1(re, im, nf, false);
    const fN = 1 / (2 * p), fmax = Math.min(o.fmax > 0 ? o.fmax : 1 / p, 0.92 / (2 * delta)), nout = 160, f = [], m = [];
    const corr = ff => (kind === 'edge' ? (os >= 2 ? sinc(ff * delta) * sinc(ff * delta) : sinc(ff * delta)) : kind === 'slit' ? sinc(ff * o.width) : jinc(PI * o.width * ff));
    for (let q = 0; q <= nout; q++) {
      const ff = fmax * q / nout, pos = ff * nf * delta, k0 = Math.min(nf / 2 - 2, Math.floor(pos)), t = pos - k0;
      const a0 = Math.hypot(re[k0], im[k0]), a1 = Math.hypot(re[k0 + 1], im[k0 + 1]), v = (a0 + (a1 - a0) * t) / Math.abs(f0), cc = corr(ff);
      if (Math.abs(cc) < 0.15) break;
      f.push(ff); m.push(v / Math.abs(cc));
    }
    // quality measures: noise in the flat parts (differences of neighbours remove a slope), contrast
    const far = []; for (let j = 0; j < ny; j++) for (let i = 0; i < nx - 1; i++) { const d = (i - fit.a - fit.s * j) * c; if (Math.abs(d) > 6) far.push(img.data[j * nx + i + 1] - img.data[j * nx + i]); }
    const noise = far.length ? sdev(far) / Math.SQRT2 : NaN, contrast = kind === 'edge' ? Math.abs(fit.step) : lineContrast;
    const xmm = k => (-halfPx + (k + xs0) / os) * p;
    const lmax = pb > 0 ? pb : 1, esfOut = [], lsfOut = [], step = Math.max(1, Math.floor(nb / 300));
    for (let k = 0; k < nb; k += step) esfOut.push([(-halfPx + (k + 0.5) / os) * p, esf[k]]);
    for (let k = Math.max(0, pk - hw); k <= Math.min(n - 1, pk + hw); k += Math.max(1, Math.floor(seg / 300))) lsfOut.push([xmm(k), lsf[k] / lmax]);
    return { f: f, mtf: m, fN: fN, angle: th * 180 / PI, edgeRms: fit.rms * p, rows: ny, bins: nb, empty: empty, delta: delta, hw: hw * delta, mtf50: crossing(f, m, 0.5), mtf10: crossing(f, m, 0.1),
      noise: noise, contrast: contrast, cnr: contrast / noise, esf: esfOut, lsf: lsfOut, flipped: flipped, line: { a: fit.a, s: fit.s }, nx: nx, ny: ny, mtfNyq: interp(f, m, fN) };
  };
  // Root-mean-square difference between a measured curve and the true MTF of a system, up to a limit frequency
  iq.mtfError = function (res, sys, fLimit) {
    let s = 0, n = 0, mx = 0; const lim = fLimit || res.fN;
    for (let i = 0; i < res.f.length; i++) if (res.f[i] <= lim) { const e = res.mtf[i] - iq.trueMTF(sys, res.f[i], res.angle); s += e * e; n++; mx = Math.max(mx, Math.abs(e)); }
    return { rms: Math.sqrt(s / Math.max(1, n)), max: mx, n: n };
  };
  // Fit the equivalent system (Gaussian sigma and aperture width) to a measured MTF by Nelder-Mead; used for the trainee's own edge
  iq.fitSystem = function (res, pitch) {
    const lim = res.fN * 1.0, idx = []; for (let i = 0; i < res.f.length; i++) if (res.f[i] <= lim) idx.push(i);
    const cost = x => { const sg = Math.abs(x[0]), a = Math.abs(x[1]); let s = 0; for (const i of idx) { const e = res.mtf[i] - Math.exp(-2 * PI * PI * sg * sg * res.f[i] * res.f[i]) * sinc(a * res.f[i]); s += e * e; } return s; };
    const r = nelderMead(cost, [pitch * 0.3, pitch * 0.8], [pitch * 0.2, pitch * 0.3], 300);
    return { sigma: Math.abs(r.x[0]), aperture: Math.abs(r.x[1]), rms: Math.sqrt(r.f / Math.max(1, idx.length)) };
  };

  // ================================================================ noise: synthetic flat fields and the NPS
  // Detector model (xray): the absorbed quanta per pixel are N = eta q K p^2 (Poisson, so variance N, treated as Gaussian);
  // their noise is filtered by the noise transfer T_n(u, v) = T_s(u) T_s(v) to the power alpha (alpha = 0 white; 1 the noise is
  // blurred as much as the signal), and white electronic noise of standard deviation `elec` (quanta equivalent) is added.
  // Then, with G = 1 count per absorbed quantum and the mean value N:  NPS(u,v) = p^2 [ N T_n^2 + elec^2 ],
  // DQE(f) = eta T_s^2 / (T_n^2 + elec^2 / N)   (derived in the About panel).
  iq.NOISE = { pitch: 0.15, fill: 1, sigma: 0.06, alpha: 1, eta: 0.7, q: 30000, K: 2.5, elec: 15, mode: 'xray', kernel: 'std', mas: 200, ctSd: 10, corrected: true, shade: 0.03, fpn: 0.01 };
  const T1 = (cfg, f) => Math.exp(-2 * PI * PI * cfg.sigma * cfg.sigma * f * f) * sinc(cfg.fill * cfg.pitch * f);
  const freq = (k, n, p) => (k <= n / 2 ? k : k - n) / (n * p);
  iq.KERNELS = { smooth: { name: 'Smooth (Hann window)', w: u => (u > 1 ? 0 : 0.5 * (1 + Math.cos(PI * u))) },
    std: { name: 'Standard (sinc window)', w: u => (u > 1 ? 0 : u === 0 ? 1 : Math.sin(PI * u / 2) / (PI * u / 2)) },
    sharp: { name: 'Sharp (bare ramp)', w: u => (u > 1 ? 0 : 1) },
    edge: { name: 'Edge-enhancing', w: u => (u > 1 ? 0 : 1 + 0.8 * Math.pow(Math.sin(PI * u / 2), 2)) } };
  const ctRaw = (cfg, f) => { const u = f * 2 * cfg.pitch; return Math.sqrt(u) * (iq.KERNELS[cfg.kernel] || iq.KERNELS.std).w(u); };   // amplitude of the noise at radial frequency f: sqrt(ramp) x window
  function ctScale(cfg, n) { // the common scale: the standard kernel at the reference dose has a pixel standard deviation ctSd
    let s = 0; for (let ky = 0; ky < n; ky++) for (let kx = 0; kx < n; kx++) { const f = Math.hypot(freq(kx, n, cfg.pitch), freq(ky, n, cfg.pitch)), u = f * 2 * cfg.pitch, w = u > 1 ? 0 : (u === 0 ? 1 : Math.sin(PI * u / 2) / (PI * u / 2)); s += u * w * w; }
    return cfg.ctSd * Math.sqrt(200 / cfg.mas) / Math.sqrt(s / (n * n));
  }
  // The true NPS on the FFT grid of an n x n region (fft order), in (value units)^2 mm^2
  iq.npsTrue2D = function (cfg, n) {
    cfg = Object.assign({}, iq.NOISE, cfg); const P = new Float64Array(n * n), p = cfg.pitch;
    const c = cfg.mode === 'ct' ? ctScale(cfg, n) : 0, N = cfg.eta * cfg.q * cfg.K * p * p;
    for (let ky = 0; ky < n; ky++) for (let kx = 0; kx < n; kx++) {
      const u = freq(kx, n, p), v = freq(ky, n, p);
      if (cfg.mode === 'ct') { const a = c * ctRaw(cfg, Math.hypot(u, v)); P[ky * n + kx] = p * p * a * a; }
      else { const tn = Math.pow(Math.max(0, T1(cfg, u) * T1(cfg, v)), cfg.alpha); P[ky * n + kx] = p * p * (N * tn * tn + cfg.elec * cfg.elec); }
    }
    return P;
  };
  iq.quanta = cfg => { cfg = Object.assign({}, iq.NOISE, cfg); return cfg.eta * cfg.q * cfg.K * cfg.pitch * cfg.pitch; };
  // A flat-field image, n x n (n a power of two). o: { n, seed }. cfg.corrected false adds shading (a smooth bowl) and column gain stripes.
  iq.flatField = function (cfg, o) {
    cfg = Object.assign({}, iq.NOISE, cfg); o = Object.assign({ n: 256, seed: 1 }, o);
    const n = o.n, R = rng(o.seed), re = new Float64Array(n * n), im = new Float64Array(n * n), p = cfg.pitch;
    for (let i = 0; i < n * n; i++) re[i] = R.g();
    fft2(re, im, n, n, false);
    const N = cfg.eta * cfg.q * cfg.K * p * p, c = cfg.mode === 'ct' ? ctScale(cfg, n) : 0;
    for (let ky = 0; ky < n; ky++) for (let kx = 0; kx < n; kx++) {
      const u = freq(kx, n, p), v = freq(ky, n, p);
      const H = cfg.mode === 'ct' ? c * ctRaw(cfg, Math.hypot(u, v)) : Math.sqrt(N) * Math.pow(Math.max(0, T1(cfg, u) * T1(cfg, v)), cfg.alpha);
      re[ky * n + kx] *= H; im[ky * n + kx] *= H;
    }
    fft2(re, im, n, n, true);
    const data = new Float32Array(n * n), base = cfg.mode === 'ct' ? 0 : N, gain = new Float64Array(n);
    for (let i = 0; i < n; i++) gain[i] = cfg.corrected ? 0 : cfg.fpn * R.g();
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      let v = re[j * n + i] + (cfg.mode === 'ct' ? 0 : cfg.elec * R.g());
      if (!cfg.corrected && cfg.mode !== 'ct') { const x = i / (n - 1) - 0.5, y = j / (n - 1) - 0.5; v += base * (cfg.shade * (1 - 4 * (x * x + y * y)) + gain[i]); }
      data[j * n + i] = base + v;
    }
    return { data: data, nx: n, ny: n, pitch: p, spacing: [p, p], mean: base, cfg: cfg };
  };
  // polynomial surface removal. order 0: the mean; 1: a plane; 2: a quadratic surface. Basis in coordinates -1..1.
  const detrenders = {};
  function detrender(n, order) {
    const key = n + ':' + order; if (detrenders[key]) return detrenders[key];
    const B = []; const co = k => (k / (n - 1)) * 2 - 1;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = co(i), y = co(j); B.push(order === 0 ? [1] : order === 1 ? [1, x, y] : [1, x, y, x * x, x * y, y * y]); }
    const m = B[0].length, G = []; for (let a = 0; a < m; a++) { G.push([]); for (let b = 0; b < m; b++) { let s = 0; for (let k = 0; k < B.length; k++) s += B[k][a] * B[k][b]; G[a].push(s); } }
    const inv = []; for (let a = 0; a < m; a++) { const e = new Array(m).fill(0); e[a] = 1; inv.push(solve(G, e)); }
    return (detrenders[key] = { B: B, inv: inv, m: m });
  }
  // Summaries of a 2D power grid in fft order: radial average, and the two axis slices (the six lines +-1..3 either side of the axis).
  // o.axes true shows the axis lines themselves instead: the slice is then the axis line alone, where stripes of fixed pattern sit.
  iq.npsSummary = function (P, n, p, o) {
    o = o || {}; const half = n / 2, rs = new Float64Array(half + 1), rc = new Float64Array(half + 1), us = new Float64Array(half + 1), uc = new Float64Array(half + 1), vs = new Float64Array(half + 1), vc = new Float64Array(half + 1);
    const sg = k => (k <= half ? k : k - n);
    for (let ky = 0; ky < n; ky++) for (let kx = 0; kx < n; kx++) {
      const a = sg(kx), b = sg(ky), val = P[ky * n + kx], r = Math.round(Math.hypot(a, b));
      if (r >= 1 && r <= half && (o.axes || (a !== 0 && b !== 0))) { rs[r] += val; rc[r]++; }
      const aa = Math.abs(a), ab = Math.abs(b);
      if (aa >= 1 && aa <= half && (o.axes ? ab === 0 : ab >= 1 && ab <= 3)) { us[aa] += val; uc[aa]++; }
      if (ab >= 1 && ab <= half && (o.axes ? aa === 0 : aa >= 1 && aa <= 3)) { vs[ab] += val; vc[ab]++; }
    }
    const df = 1 / (n * p), f = [], rad = [], ru = [], rv = [], cnt = [];
    for (let k = 1; k <= half; k++) { f.push(k * df); rad.push(rc[k] ? rs[k] / rc[k] : NaN); ru.push(uc[k] ? us[k] / uc[k] : NaN); rv.push(vc[k] ? vs[k] / vc[k] : NaN); cnt.push(rc[k]); }
    return { f: f, radial: rad, u: ru, v: rv, count: cnt, df: df, n: n };
  };
  // Estimate the NPS of a flat-field image. o: { roi (power of two), step (0: no overlap), detrend (0, 1, 2), axes (include the axis lines), offset }
  // NPS(u, v) = p^2 / N^2 * mean over ROIs of |FFT(roi - fit)|^2, so white noise of standard deviation s gives p^2 s^2, and
  // the sum of NPS x du x dv equals the variance of the region (Parseval).
  iq.nps = function (img, o) {
    o = Object.assign({ roi: 64, step: 0, detrend: 2, axes: false, offset: 0, taper: false }, o);
    const n = o.roi, p = img.pitch || img.spacing[0], nx = img.nx, ny = img.ny, step = o.step > 0 ? o.step : n;
    if (!pow2(n) || n > nx || n > ny) return { error: 'The ROI size must be a power of two no larger than the image (' + nx + ' x ' + ny + ').' };
    const dt = detrender(n, o.detrend), P = new Float64Array(n * n), re = new Float64Array(n * n), im = new Float64Array(n * n);
    let M = 0, msum = 0, vsum = 0;
    const tw = new Float64Array(n); let tw2 = 0; for (let i = 0; i < n; i++) { tw[i] = o.taper ? 0.5 * (1 - Math.cos(2 * PI * (i + 0.5) / n)) : 1; tw2 += tw[i] * tw[i]; } tw2 /= n;   // taper: Hann window; the power is divided by its mean square
    for (let y0 = 0; y0 + n <= ny; y0 += step) for (let x0 = 0; x0 + n <= nx; x0 += step) {
      let s = 0; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const v = img.data[(y0 + j) * nx + x0 + i] - o.offset; re[j * n + i] = v; s += v; }
      msum += s / (n * n);
      const bt = new Array(dt.m).fill(0); for (let k = 0; k < n * n; k++) for (let a = 0; a < dt.m; a++) bt[a] += dt.B[k][a] * re[k];
      const co = dt.inv.map(r => { let q = 0; for (let a = 0; a < dt.m; a++) q += r[a] * bt[a]; return q; });
      let vs = 0; for (let k = 0; k < n * n; k++) { let fit = 0; for (let a = 0; a < dt.m; a++) fit += co[a] * dt.B[k][a]; re[k] -= fit; vs += re[k] * re[k]; im[k] = 0; }
      vsum += vs / (n * n);
      if (o.taper) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) re[j * n + i] *= tw[i] * tw[j];
      fft2(re, im, n, n, false);
      for (let k = 0; k < n * n; k++) P[k] += re[k] * re[k] + im[k] * im[k];
      M++;
    }
    const sc = p * p / (n * n * M * tw2 * tw2); for (let k = 0; k < n * n; k++) P[k] *= sc;
    const mu = msum / M, S = iq.npsSummary(P, n, p, o);
    let integral = 0; for (let k = 0; k < n * n; k++) integral += P[k]; integral /= (n * n * p * p);   // sum NPS du dv, du = 1/(n p)
    const df = S.df, nn = S.radial.map(v => v / (mu * mu));
    // standard error of each radial bin: each independent frequency (a conjugate pair counts once) has relative sd 1, so rel. SE = sqrt(2 / (count x ROIs))
    const rel = S.count.map(c => Math.sqrt(2 / Math.max(1, c * M)));
    return { f: S.f, radial: S.radial, u: S.u, v: S.v, nnps: nn, nnpsU: S.u.map(v => v / (mu * mu)), nnpsV: S.v.map(v => v / (mu * mu)), rel: rel, P: P, n: n, df: df, M: M, mean: mu, variance: vsum / M, integral: integral, pitch: p };
  };

  // ================================================================ DQE
  // q: photons per mm^2 per micro-gray of air kerma for a tungsten-anode beam from this program's spectrum model (BL.kv.build).
  // Fluence per unit air kerma = 1 / sum_i n_i E_i (mu_en/rho)_air,i  (n_i the photon share in bin i), converted with
  // 1 uGy = 1e-6 J/kg = 6.2415e6 keV/g.  The model is a radiotherapy-kV tube model (anode angle, inherent filtration are inputs):
  // it is NOT a measured diagnostic spectrum.
  iq.fluence = function (o) {
    o = Object.assign({ kvp: 70, al: 21, al0: 2.5, angle: 12 }, o);
    if (!BL.kv || !BL.B) return { q: NaN, error: 'The kilovoltage module is not loaded.' };
    const s = o.spec || BL.kv.build({ kvp: o.kvp, angle: o.angle, be: 0, al0: o.al0, al: o.al, sn: 0, cu: 0, air: 0 }).beam, air = BL.kv.mat('air');
    let tw = 0, kk = 0, me = 0; for (let i = 0; i < s.E.length; i++) { tw += s.w[i]; kk += s.w[i] * s.E[i] * air.en(s.E[i]); me += s.w[i] * s.E[i]; }
    const K1 = kk / tw;                                       // keV cm2/g per photon per cm2
    let hv = NaN; try { hv = BL.kv.hvl(s, 'aluminium').hvl1; } catch (e) { hv = NaN; }
    return { q: 6.241509e6 / K1 / 100, meanE: me / tw, hvl1: hv, kvp: o.kvp, al: o.al, al0: o.al0 };
  };
  // The true DQE of the synthetic detector (along an axis): eta T_s^2 / (T_n^2 + elec^2 / N), T_n = T_s^alpha
  iq.dqeTrue = function (cfg, f) {
    cfg = Object.assign({}, iq.NOISE, cfg); const ts = T1(cfg, f), tn = Math.pow(Math.max(0, ts), cfg.alpha), N = iq.quanta(cfg);
    return cfg.eta * ts * ts / (tn * tn + cfg.elec * cfg.elec / N);
  };
  // DQE(f) = MTF(f)^2 / (q K NNPS(f)), with NNPS in mm^2 and q K in photons/mm^2: arrays on the NPS frequencies, MTF interpolated
  iq.dqe = function (mtfRes, npsRes, qK, which) {
    const nn = which === 'radial' ? npsRes.nnps : npsRes.nnpsU, f = [], d = [];
    for (let i = 0; i < npsRes.f.length; i++) { const m = interp(mtfRes.f, mtfRes.mtf, npsRes.f[i]); f.push(npsRes.f[i]); d.push(m * m / (qK * nn[i])); }
    return { f: f, dqe: d };
  };

  // ================================================================ contrast and detectability
  // A disc of diameter d (pixels) centred at (cx, cy) on an n x n grid, anti-aliased by 4 x 4 sub-sampling (values 0 to 1)
  iq.disc = function (n, d, cx, cy) {
    const out = new Float64Array(n * n), r = d / 2, ss = 4;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      if (Math.abs(i - cx) > r + 1 || Math.abs(j - cy) > r + 1) continue;
      let c = 0; for (let b = 0; b < ss; b++) for (let a = 0; a < ss; a++) { const x = i - 0.5 + (a + 0.5) / ss - cx, y = j - 0.5 + (b + 0.5) / ss - cy; if (x * x + y * y <= r * r) c++; }
      out[j * n + i] = c / (ss * ss);
    }
    return out;
  };
  // Noise model for the detectability work. White quantum noise of relative standard deviation 1/sqrt(N) per pixel, N = eta q K p^2,
  // optionally correlated by a Gaussian of standard deviation corr (pixels) whose gain at zero frequency is 1, so that the
  // power at low frequencies (which decides the visibility of large objects) stays the same and the pixel variance falls.
  iq.detNoise = function (cfg) {
    cfg = Object.assign({ pitch: 0.125, eta: 0.7, q: 30000, K: 2.5, corr: 0, sigma: 0.04, fill: 1, elec: 0.3 }, cfg);
    const N = cfg.eta * cfg.q * cfg.K * cfg.pitch * cfg.pitch, sdq = Math.sqrt(1 / N), extra = cfg.elec * sdq;   // electronic noise as a share of the quantum noise
    const hh = cfg.corr > 0 ? Math.min(1, 1 / (4 * PI * cfg.corr * cfg.corr)) : 1;                                 // mean square of the Gaussian filter
    return { N: N, sdq: sdq, extra: extra, sd0: Math.sqrt(sdq * sdq * hh + extra * extra), corr: cfg.corr, sigmaBlur: cfg.sigma, pitch: cfg.pitch, cfg: cfg };
  };
  // frequency-domain gains on an n x n fft grid: noise filter H (white: 1) and signal transfer Ts (detector blur), in cycles/pixel
  iq.gains = function (n, nz) {
    const H = new Float64Array(n * n), Ts = new Float64Array(n * n), p = nz.pitch;
    for (let ky = 0; ky < n; ky++) for (let kx = 0; kx < n; kx++) {
      const u = freq(kx, n, 1), v = freq(ky, n, 1), f2 = u * u + v * v;                 // cycles per pixel
      H[ky * n + kx] = nz.corr > 0 ? Math.exp(-2 * PI * PI * nz.corr * nz.corr * f2) : 1;
      const uu = u / p, vv = v / p;                                                     // cycles per mm
      Ts[ky * n + kx] = Math.exp(-2 * PI * PI * nz.sigmaBlur * nz.sigmaBlur * (uu * uu + vv * vv)) * sinc(nz.cfg.fill * p * uu) * sinc(nz.cfg.fill * p * vv);
    }
    return { H: H, Ts: Ts, n: n };
  };
  // The detected signal of a disc: contrast C (fraction of the background) times a disc of diameter d mm, blurred by the detector. n x n.
  iq.signal = function (n, dmm, C, nz, g) {
    const re = Float64Array.from(iq.disc(n, dmm / nz.pitch, n / 2, n / 2)), im = new Float64Array(n * n);
    g = g || iq.gains(n, nz); fft2(re, im, n, n, false);
    for (let k = 0; k < n * n; k++) { re[k] *= g.Ts[k]; im[k] *= g.Ts[k]; }
    const S = { re: Float64Array.from(re), im: Float64Array.from(im) };
    fft2(re, im, n, n, true); for (let k = 0; k < n * n; k++) re[k] *= C;
    return { s: re, S: S, n: n };
  };
  // Detectability indices of a known signal in Gaussian noise with variance per frequency component sd0^2 H^2 (relative units):
  //   NPW (non-prewhitening matched filter, template = the signal): d' = sum s^2 / sqrt( (1/N) sum |S|^2 P )
  //   PW  (prewhitening matched filter, the ideal observer here): d'^2 = (1/N) sum |S|^2 / P,    P = sd0^2 H^2
  iq.dprime = function (sigObj, nz, g) {
    const n = sigObj.n, N = n * n; g = g || iq.gains(n, nz); let s2 = 0, vn = 0, vp = 0;
    for (let k = 0; k < N; k++) { const a = sigObj.S.re[k] * sigObj.S.re[k] + sigObj.S.im[k] * sigObj.S.im[k], P = nz.sdq * nz.sdq * g.H[k] * g.H[k] + nz.extra * nz.extra; vn += a * P; vp += a / P; }
    for (let k = 0; k < N; k++) s2 += sigObj.s[k] * sigObj.s[k];
    // sigObj.S was made for unit contrast; scale with C = s-amplitude: the caller passes signals with S scaled by C (see iq.detect)
    return { npw: s2 / Math.sqrt(vn / N), pw: Math.sqrt(vp / N) };
  };
  // One call for a disc: signal, indices, Rose and pixel CNR. dmm diameter (mm), C contrast (fraction), n region size (pixels, power of two)
  iq.detect = function (dmm, C, nz, n) {
    n = n || 64; const g = iq.gains(n, nz), so = iq.signal(n, dmm, C, nz, g);
    for (let k = 0; k < n * n; k++) { so.S.re[k] *= C; so.S.im[k] *= C; }
    const d = iq.dprime(so, nz, g), A = PI * dmm * dmm / 4;
    return { npw: d.npw, pw: d.pw, rose: C * Math.sqrt(nz.N * A / (nz.pitch * nz.pitch)), cnr: C / nz.sd0, area: A, signal: so, gains: g };
  };
  // Rose model: SNR = C sqrt(N_A) with N_A = eta q K A the quanta detected in the object; threshold contrast for a given k
  iq.roseSNR = (C, dmm, nz) => C * Math.sqrt(nz.cfg.eta * nz.cfg.q * nz.cfg.K * PI * dmm * dmm / 4);
  iq.roseThreshold = (k, dmm, nz) => k / Math.sqrt(nz.cfg.eta * nz.cfg.q * nz.cfg.K * PI * dmm * dmm / 4);
  // a noise image n x n of relative sd0 with the noise filter of the model (Gaussian, correlated if corr > 0)
  iq.noiseImage = function (n, nz, R, g) {
    const re = new Float64Array(n * n), im = new Float64Array(n * n);
    for (let k = 0; k < n * n; k++) re[k] = R.g() * nz.sdq;
    if (nz.corr > 0) { g = g || iq.gains(n, nz); fft2(re, im, n, n, false); for (let k = 0; k < n * n; k++) { re[k] *= g.H[k]; im[k] *= g.H[k]; } fft2(re, im, n, n, true); }
    if (nz.extra > 0) for (let k = 0; k < n * n; k++) re[k] += R.g() * nz.extra;
    return re;
  };
  // Difference-of-Gaussians channels (band-pass, Q = 1.67, centre widths sigma_j = 0.01 x 1.5^j cycles/pixel, eight of them), as images on an n x n grid
  iq.channels = function (n, nch) {
    nch = nch || 8; const out = [], Q = 1.67;
    for (let j = 0; j < nch; j++) {
      const sg = 0.01 * Math.pow(1.5, j), re = new Float64Array(n * n), im = new Float64Array(n * n);
      for (let ky = 0; ky < n; ky++) for (let kx = 0; kx < n; kx++) { const f = Math.hypot(freq(kx, n, 1), freq(ky, n, 1)); re[ky * n + kx] = Math.exp(-0.5 * Math.pow(f / (Q * sg), 2)) - Math.exp(-0.5 * Math.pow(f / sg, 2)); }
      fft2(re, im, n, n, true);
      const ch = new Float64Array(n * n); let nrm = 0; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const v = re[j * n + i]; ch[((j + n / 2) % n) * n + (i + n / 2) % n] = v; nrm += v * v; } nrm = Math.sqrt(nrm) || 1; for (let k = 0; k < n * n; k++) ch[k] /= nrm;
      out.push(ch);
    }
    return out;
  };
  const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
  // Empirical area under the ROC curve: the Mann-Whitney statistic P(pos > neg) + 0.5 P(tie)
  iq.auc = function (pos, neg) {
    const all = []; for (const v of pos) all.push([v, 1]); for (const v of neg) all.push([v, 0]); all.sort((a, b) => a[0] - b[0]);
    let rankSum = 0, i = 0; const n = all.length;
    while (i < n) { let j = i; while (j < n && all[j][0] === all[i][0]) j++; const r = (i + 1 + j) / 2; for (let k = i; k < j; k++) if (all[k][1]) rankSum += r; i = j; }
    const np = pos.length, nn = neg.length; return (rankSum - np * (np + 1) / 2) / (np * nn);
  };
  // A model observer's test statistics on a stream of images: returns { pos: [...], neg: [...] } for 'npw' (template = the signal) and
  // 'cho' (channelised Hotelling, trained on nTrain image pairs, tested on nTest). Signal known exactly, location known.
  iq.observer = function (dmm, C, nz, o) {
    o = Object.assign({ n: 64, nTrain: 150, nTest: 150, seed: 7, observer: 'cho' }, o);
    const n = o.n, g = iq.gains(n, nz), so = iq.signal(n, dmm, C, nz, g), R = rng(o.seed), s = so.s;
    const draw = (present) => { const x = iq.noiseImage(n, nz, R, g); if (present) for (let k = 0; k < n * n; k++) x[k] += s[k]; return x; };
    if (o.observer === 'npw') {
      const pos = [], neg = []; for (let t = 0; t < o.nTest; t++) { pos.push(dot(draw(true), s)); neg.push(dot(draw(false), s)); }
      return { pos: pos, neg: neg, auc: iq.auc(pos, neg), s: s };
    }
    const U = iq.channels(n, 8), nc = U.length, proj = x => U.map(u => dot(u, x));
    const vp = [], vn = []; for (let t = 0; t < o.nTrain; t++) { vp.push(proj(draw(true))); vn.push(proj(draw(false))); }
    const mp = new Array(nc).fill(0), mn = new Array(nc).fill(0);
    for (let t = 0; t < o.nTrain; t++) for (let a = 0; a < nc; a++) { mp[a] += vp[t][a] / o.nTrain; mn[a] += vn[t][a] / o.nTrain; }
    const K = []; for (let a = 0; a < nc; a++) { K.push(new Array(nc).fill(0)); }
    for (let t = 0; t < o.nTrain; t++) for (let a = 0; a < nc; a++) for (let b = 0; b < nc; b++) K[a][b] += 0.5 * ((vp[t][a] - mp[a]) * (vp[t][b] - mp[b]) + (vn[t][a] - mn[a]) * (vn[t][b] - mn[b])) / (o.nTrain - 1);
    for (let a = 0; a < nc; a++) K[a][a] *= 1.0000001;
    const dm = mp.map((v, a) => v - mn[a]), w = solve(K, dm) || dm, pos = [], neg = [];
    for (let t = 0; t < o.nTest; t++) { pos.push(dot(w, proj(draw(true)))); neg.push(dot(w, proj(draw(false)))); }
    let d2 = 0; for (let a = 0; a < nc; a++) d2 += w[a] * dm[a];
    return { pos: pos, neg: neg, auc: iq.auc(pos, neg), dprime: Math.sqrt(Math.max(0, d2)), w: w, U: U, draw: draw, s: s };
  };

  // ================================================================ ROC statistics
  // ROC points from continuous scores (every threshold): [[fpf, tpf], ...] from (0,0) to (1,1)
  iq.rocPoints = function (pos, neg) {
    const all = []; for (const v of pos) all.push([v, 1]); for (const v of neg) all.push([v, 0]); all.sort((a, b) => b[0] - a[0]);
    const pts = [[0, 0]]; let tp = 0, fp = 0, i = 0;
    while (i < all.length) { let j = i; while (j < all.length && all[j][0] === all[i][0]) { if (all[j][1]) tp++; else fp++; j++; } pts.push([fp / neg.length, tp / pos.length]); i = j; }
    return pts;
  };
  // Hanley and McNeil's standard error of an empirical AUC
  iq.hanleyMcNeil = function (A, np, nn) {
    const Q1 = A / (2 - A), Q2 = 2 * A * A / (1 + A);
    return Math.sqrt(Math.max(0, (A * (1 - A) + (np - 1) * (Q1 - A * A) + (nn - 1) * (Q2 - A * A)) / (np * nn)));
  };
  // bootstrap standard error of the AUC (resample cases within each class)
  iq.bootstrapAUC = function (pos, neg, B, seed) {
    const R = rng(seed || 3), a = []; B = B || 200;
    for (let b = 0; b < B; b++) { const p = pos.map(() => pos[Math.floor(R.u() * pos.length)]), q = neg.map(() => neg[Math.floor(R.u() * neg.length)]); a.push(iq.auc(p, q)); }
    return { sd: sdev(a), lo: a.slice().sort((x, y) => x - y)[Math.floor(0.025 * B)], hi: a.slice().sort((x, y) => x - y)[Math.min(B - 1, Math.floor(0.975 * B))] };
  };
  // Ratings 1..K (K = most confident "present") counted per class: counts arrays of length K. ROC points from the criteria between categories.
  iq.rocFromRatings = function (cp, cn) {
    const K = cp.length, np = cp.reduce((a, b) => a + b, 0), nn = cn.reduce((a, b) => a + b, 0), pts = [[0, 0]]; let tp = 0, fp = 0;
    for (let k = K - 1; k >= 0; k--) { tp += cp[k]; fp += cn[k]; pts.push([fp / nn, tp / np]); }
    let A = 0; for (let i = 1; i < pts.length; i++) A += (pts[i][0] - pts[i - 1][0]) * (pts[i][1] + pts[i - 1][1]) / 2;
    return { pts: pts, auc: A, np: np, nn: nn };
  };
  // Binormal ML fit to ratings: negative ~ N(0,1), positive ~ N(a/b, 1/b^2); category k covers (c_{k-1}, c_k]. AUC = Phi(a / sqrt(1 + b^2)).
  iq.binormalFit = function (cp, cn) {
    const K = cp.length, np = cp.reduce((a, b) => a + b, 0), nn = cn.reduce((a, b) => a + b, 0);
    if (K < 2 || np < 2 || nn < 2) return null;
    const cum = (c, tot) => { const out = []; let s = 0; for (let k = 0; k < K - 1; k++) { s += c[k]; out.push((s + 0.5) / (tot + 1)); } return out; };
    const zn = cum(cn, nn).map(PhiInv), zp = cum(cp, np).map(PhiInv);
    // start: regress the positive probits on the negative ones (z_p = b z_n - a)
    let sx = 0, sy = 0, sxx = 0, sxy = 0; const m = zn.length; for (let i = 0; i < m; i++) { sx += zn[i]; sy += zp[i]; sxx += zn[i] * zn[i]; sxy += zn[i] * zp[i]; }
    let b0 = (m * sxy - sx * sy) / ((m * sxx - sx * sx) || 1); if (!(b0 > 0.2 && b0 < 5)) b0 = 1; const a0 = b0 * sx / m - sy / m;
    const inc = zn.map((z, i) => (i ? z - zn[i - 1] : z)), x0 = [a0, Math.log(b0)].concat(inc.map((d, i) => (i ? Math.log(Math.max(d, 0.05)) : d)));
    const th = x => { const c = [x[2]]; for (let k = 1; k < K - 1; k++) c.push(c[k - 1] + Math.exp(x[2 + k])); return c; };
    const nll = x => {
      const a = x[0], b = Math.exp(x[1]), c = th(x); let L = 0;
      for (let k = 0; k < K; k++) {
        const hiN = k === K - 1 ? 1 : Phi(c[k]), loN = k === 0 ? 0 : Phi(c[k - 1]), hiP = k === K - 1 ? 1 : Phi(b * c[k] - a), loP = k === 0 ? 0 : Phi(b * c[k - 1] - a);
        L -= cn[k] * Math.log(Math.max(1e-12, hiN - loN)) + cp[k] * Math.log(Math.max(1e-12, hiP - loP));
      }
      return L;
    };
    let best = nelderMead(nll, x0, x0.map(() => 0.3), 1500); best = nelderMead(nll, best.x, best.x.map(() => 0.1), 1500);
    const a = best.x[0], b = Math.exp(best.x[1]);
    return { a: a, b: b, auc: Phi(a / Math.sqrt(1 + b * b)), thresholds: th(best.x), nll: best.f, curve: n => { const out = []; for (let i = 0; i <= n; i++) { const fpf = Math.min(1 - 1e-6, Math.max(1e-6, i / n)); out.push([fpf, Phi(a + b * PhiInv(fpf))]); } return out; } };
  };
  // Scores into ratings 1..K using fixed thresholds (ascending)
  iq.rate = (score, thr) => { let k = 1; for (const t of thr) if (score > t) k++; return k; };
  iq.counts = (ratings, K) => { const c = new Array(K).fill(0); for (const r of ratings) c[r - 1]++; return c; };
  // single-threshold quantities: sensitivity, specificity, PPV and accuracy at a prevalence
  iq.operating = (tpf, fpf, prev) => ({ sens: tpf, spec: 1 - fpf, ppv: tpf * prev / (tpf * prev + fpf * (1 - prev) || 1), acc: tpf * prev + (1 - fpf) * (1 - prev) });
  // two-alternative forced choice: percent correct for a detectability index
  iq.pc2afc = d => Phi(d / Math.SQRT2);

  // ================================================================ the contrast-detail phantom
  iq.CD = { diam: [0.5, 0.75, 1, 1.5, 2, 3, 4, 6], contrast: [0.002, 0.0035, 0.006, 0.01, 0.017, 0.03, 0.052, 0.09], cell: 64 };
  // The phantom image (8 x 8 cells of 64 px = 512 x 512) with discs: columns are diameters, rows are contrasts (row 0 the lowest), noise, blur.
  iq.cdImage = function (nz, o) {
    o = Object.assign({ seed: 5, cell: iq.CD.cell }, o); const cl = o.cell, nc = iq.CD.diam.length, nr = iq.CD.contrast.length, W = cl * nc, Hh = cl * nr;
    const n = Math.max(W, Hh); if (!pow2(n)) throw new Error('cd image size');
    const re = new Float64Array(n * n), im = new Float64Array(n * n), re2 = new Float64Array(n * n), im2 = new Float64Array(n * n), R = rng(o.seed), g = iq.gains(n, nz);
    for (let r = 0; r < nr; r++) for (let c = 0; c < nc; c++) {
      const d = iq.disc(cl, iq.CD.diam[c] / nz.pitch, (cl - 1) / 2, (cl - 1) / 2), C = iq.CD.contrast[nr - 1 - r];
      for (let j = 0; j < cl; j++) for (let i = 0; i < cl; i++) re[(r * cl + j) * n + c * cl + i] = d[j * cl + i] * C;
    }
    fft2(re, im, n, n, false);
    for (let k = 0; k < n * n; k++) { re2[k] = R.g() * nz.sdq; }
    fft2(re2, im2, n, n, false);
    for (let k = 0; k < n * n; k++) { re[k] = re[k] * g.Ts[k] + re2[k] * g.H[k]; im[k] = im[k] * g.Ts[k] + im2[k] * g.H[k]; }
    fft2(re, im, n, n, true);
    const data = new Float32Array(n * n); for (let k = 0; k < n * n; k++) data[k] = 1 + re[k] + (nz.extra > 0 ? R.g() * nz.extra : 0);
    return { data: data, nx: n, ny: n, pitch: nz.pitch, spacing: [nz.pitch, nz.pitch], cell: cl, cols: nc, rows: nr };
  };
  // Contrast and noise of two regions of any image: circles (centre in pixels, radius in pixels). Returns mean, sd, CNR = |S - B| / sd_B
  iq.roiStats = function (img, cx, cy, r) {
    const v = [], nx = img.nx, ny = img.ny;
    for (let j = Math.max(0, Math.floor(cy - r)); j <= Math.min(ny - 1, Math.ceil(cy + r)); j++) for (let i = Math.max(0, Math.floor(cx - r)); i <= Math.min(nx - 1, Math.ceil(cx + r)); i++) if ((i - cx) * (i - cx) + (j - cy) * (j - cy) <= r * r) v.push(img.data[j * nx + i]);
    return { mean: mean(v), sd: sdev(v), n: v.length };
  };
  iq.cnr = (s, b) => (b.sd > 0 ? Math.abs(s.mean - b.mean) / b.sd : NaN);
  // Uniformity: five circular ROIs (centre and four at half the distance to the edges) as the IEC-style layout; returns the means and the largest departure from the centre
  iq.uniformity = function (img, r) {
    const cx = (img.nx - 1) / 2, cy = (img.ny - 1) / 2, ox = img.nx / 4, oy = img.ny / 4, pos = [[cx, cy], [cx - ox, cy - oy], [cx + ox, cy - oy], [cx - ox, cy + oy], [cx + ox, cy + oy]];
    const st = pos.map(q => iq.roiStats(img, q[0], q[1], r)), c0 = st[0].mean; let mx = 0; for (const s of st) mx = Math.max(mx, Math.abs(s.mean - c0) / c0);
    return { rois: st, pos: pos, maxDev: mx, centre: c0 };
  };

  // ================================================================ display
  // Luminance of a display for a digital driving level p (0..255): L = La + Lmin + (Lmax - Lmin) (p/255)^gamma, La = ambient reflected light
  iq.lum = (p, d) => d.La + d.Lmin + (d.Lmax - d.Lmin) * Math.pow(p / 255, d.gamma);
  // ILLUSTRATIVE contrast threshold model (a shape with the right trend, not the DICOM grayscale standard display function):
  // the smallest relative step visible, dL/L = c (1 + sqrt(Lk / L))^2 with c = 0.004 and Lk = 1 cd/m2 (assumed round numbers).
  iq.threshold = L => 0.004 * Math.pow(1 + Math.sqrt(1 / Math.max(L, 1e-4)), 2);
  iq.jnd = function (L1, L2) { let s = 0; const n = 400, a = Math.log(L1), b = Math.log(L2); for (let i = 0; i < n; i++) { const x = Math.exp(a + (b - a) * (i + 0.5) / n); s += (b - a) / n / iq.threshold(x); } return s; };
  // a LUT for 256 levels with equal steps of the illustrative JND count between the black and white levels of the display (including ambient light)
  iq.linearisedLUT = function (d) {
    const L0 = d.La + d.Lmin, L1 = d.La + d.Lmax, J = iq.jnd(L0, L1), out = [];
    for (let p = 0; p < 256; p++) { const target = J * p / 255; let lo = L0, hi = L1; for (let i = 0; i < 40; i++) { const m = Math.sqrt(lo * hi); if (iq.jnd(L0, m) < target) lo = m; else hi = m; } out.push(Math.sqrt(lo * hi)); }
    return out;
  };
  iq.displayCurve = function (d, lutOn) {
    const lum = lutOn ? iq.linearisedLUT(d) : Array.from({ length: 256 }, (_, p) => iq.lum(p, d)), step = [];
    for (let p = 1; p < 256; p++) { const Lm = 0.5 * (lum[p] + lum[p - 1]); step.push([p, (lum[p] - lum[p - 1]) / Lm / iq.threshold(Lm)]); }  // step contrast in units of the threshold
    return { lum: lum, step: step, ratio: lum[255] / lum[0], jnds: iq.jnd(lum[0], lum[255]) };
  };

  // ================================================================ the page
  const TABS = [['mtf', 'Resolution'], ['nps', 'Noise'], ['dqe', 'DQE'], ['cd', 'Detectability'], ['roc', 'ROC'], ['disp', 'Display']];
  const DEF = {
    mtf: () => ({ kind: 'edge', angle: 3, noise: 0.3, tilt: 0, width: 10, os: 4, window: 'hann', half: 3, pitch: 0.15, fill: 1, sigma: 0.06, seed: 1, rx: 0, ry: 0, rsize: 256, pix: 0.1 }),
    nps: () => ({ mode: 'xray', K: 2.5, alpha: 1, sigma: 0.06, elec: 15, eta: 0.7, pitch: 0.15, corrected: true, kernel: 'std', mas: 200, roi: 64, detrend: 2, taper: false, axes: false, showDose: false, seed: 3, offset: 0, rsize: 256 }),
    dqe: () => ({ kvp: 70, al: 21, eta: 0.7, alpha: 1, sigma: 0.06, elec: 15, K: 2.5, pitch: 0.15, seed: 4 }),
    cd: () => ({ K: 2.5, corr: 0, elec: 0.3, sigma: 0.04, d: 1, C: 1, crit: 2, seed: 5, show: true, mode: 'sig', rad: 12, sx: -1, sy: -1, bx: -1, by: -1 }),
    roc: () => ({ mode: 'model', d: 2, C: 0.4, K: 2.5, corr: 0, observer: 'cho', n: 150, bias: 0, prev: 10, seed: 9, nStudy: 16 }),
    disp: () => ({ Lmax: 350, Lmin: 0.5, lux: 20, rho: 0.02, gamma: 2.2, lut: false }),
  };
  const PRESETS = [
    { id: 'edge', tab: 'mtf', title: 'Edge, 3 degrees, low noise', cfg: { kind: 'edge', angle: 3, noise: 0.3, os: 4, window: 'hann' } },
    { id: 'edge0', tab: 'mtf', title: 'Edge square to the pixel grid', cfg: { kind: 'edge', angle: 0, noise: 0.3, os: 4, window: 'hann' } },
    { id: 'edgenoise', tab: 'mtf', title: 'Noisy edge: no window', cfg: { kind: 'edge', angle: 3, noise: 8, os: 4, window: 'none', half: 6 } },
    { id: 'edgeos', tab: 'mtf', title: 'No oversampling', cfg: { kind: 'edge', angle: 3, noise: 0.3, os: 1, window: 'hann' } },
    { id: 'slit', tab: 'mtf', title: 'Slit, 10 micrometres', cfg: { kind: 'slit', width: 10, angle: 3, noise: 0.5, os: 4, window: 'hann' } },
    { id: 'wire', tab: 'mtf', title: 'Wire, 50 micrometres', cfg: { kind: 'wire', width: 50, angle: 3, noise: 0.5, os: 4, window: 'hann' } },
    { id: 'white', tab: 'nps', title: 'White quantum noise', cfg: { mode: 'xray', alpha: 0, elec: 0, K: 2.5 } },
    { id: 'corr', tab: 'nps', title: 'Correlated quantum noise', cfg: { mode: 'xray', alpha: 1, elec: 0, K: 2.5 } },
    { id: 'dose', tab: 'nps', title: 'Noise against dose', cfg: { mode: 'xray', alpha: 1, elec: 15, K: 2.5, showDose: true } },
    { id: 'fpn', tab: 'nps', title: 'Flat field not corrected', cfg: { mode: 'xray', alpha: 1, elec: 15, corrected: false, detrend: 0 } },
    { id: 'ct', tab: 'nps', title: 'CT slice and kernels', cfg: { mode: 'ct', pitch: 0.5, kernel: 'std' } },
    { id: 'dqe', tab: 'dqe', title: 'RQA5-like beam, typical detector', cfg: { kvp: 70, al: 21, K: 2.5 } },
    { id: 'dqelow', tab: 'dqe', title: 'Low dose: electronic noise', cfg: { kvp: 70, al: 21, K: 0.25 } },
    { id: 'cd', tab: 'cd', title: 'Contrast-detail phantom', cfg: { K: 2.5, corr: 0, d: 1, C: 1 } },
    { id: 'cnr', tab: 'cd', title: 'CNR, Rose model and a correlated texture', cfg: { K: 2.5, corr: 3, d: 4, C: 0.3 } },
    { id: 'human', tab: 'cd', title: 'Take the two-image test', cfg: { K: 2.5, corr: 0, d: 2, C: 0.35 } },
    { id: 'roc', tab: 'roc', title: 'Model observer ROC', cfg: { mode: 'model', observer: 'cho', d: 2, C: 0.4 } },
    { id: 'rocread', tab: 'roc', title: 'Read the images yourself', cfg: { mode: 'human', d: 2, C: 0.5, K: 2.5 } },
    { id: 'rocbias', tab: 'roc', title: 'Strict and lax: same ROC, different point', cfg: { mode: 'model', observer: 'npw', d: 2, C: 0.4, bias: 1.2 } },
    { id: 'disp', tab: 'disp', title: 'Display function and test pattern', cfg: {} },
    { id: 'dispamb', tab: 'disp', title: 'Bright room, no correction', cfg: { lux: 300, gamma: 2.2 } },
  ];
  BL.addSection('imaging', 'iq', 'Image quality lab', 20, ['dimp', 'romp']);
  BL.addPresets('iq', PRESETS.map(p => ({ id: p.id, title: p.title })));
  BL.addRefs({
    icru54: { kind: 'report', cite: 'ICRU (1996). Medical Imaging: The Assessment of Image Quality. ICRU Report 54. International Commission on Radiation Units and Measurements, Bethesda.', checked: true },
    samei1998: { kind: 'paper', cite: 'Samei E, Flynn M J, Reimann D A (1998). A method for measuring the presampled MTF of digital radiographic systems using an edge test device. Medical Physics 25, 102-113.', checked: true },
    fujita1992: { kind: 'paper', cite: 'Fujita H et al. (1992). A simple method for determining the modulation transfer function in digital radiography. IEEE Transactions on Medical Imaging 11, 34-39.', checked: true },
    tg18: { kind: 'report', cite: 'Samei E et al. (2005). Assessment of display performance for medical imaging systems: Executive summary of AAPM TG18 report. Medical Physics 32, 1205-1225.', checked: true },
    hanley1982: { kind: 'paper', cite: 'Hanley J A, McNeil B J (1982). The meaning and use of the area under a receiver operating characteristic (ROC) curve. Radiology 143, 29-36.', checked: true },
    iec62220: { kind: 'protocol', cite: 'IEC 62220-1-1 (2015). Medical electrical equipment: characteristics of digital X-ray imaging devices. Part 1-1: determination of the detective quantum efficiency, detectors used in radiographic imaging. International Electrotechnical Commission, Geneva.', checked: false },
  });
  BL.addStyle('iq', `
.iq-cv { display: block; width: 100%; }
.iq-human { display: flex; flex-direction: column; gap: var(--sp-3); }
.iq-human p { margin: 0; }
.iq-rate { display: flex; flex-wrap: wrap; gap: var(--sp-2); }
.iq-full { min-height: var(--stage-h); }
.iq-chart { height: 100%; min-width: 0; padding: var(--sp-1) var(--sp-1) 0; }
.iq-read { display: flex; flex-direction: column; gap: var(--sp-2); height: 100%; padding: var(--sp-1) var(--sp-3) var(--sp-3); }
.iq-read p { flex: none; margin: 0; color: var(--screen-ink); }
.iq-read .iq-rate { flex: none; }
.iq-pic { flex: 1 1 0; min-width: 0; min-height: 240px; overflow: hidden; }
`);

  // ---- missions, predictions and the "try this" line (wave 3). Every call into the mission framework is guarded.
  const clampN = (v, a, b) => Math.max(a, Math.min(b, v));
  const mdone = (id, o) => { try { if (BL.missions && BL.missions.complete) BL.missions.complete(id, o); } catch (e) { /* the framework is optional */ } };
  const mprog = (id, f, note) => { try { if (BL.missions && BL.missions.progress) BL.missions.progress(id, clampN(f, 0, 1), note); } catch (e) { /* optional */ } };
  const mstep = (id, i) => { try { if (BL.missions && BL.missions.step) BL.missions.step(id, i); } catch (e) { /* optional */ } };
  const missionOn = id => { try { return !!BL.missions && BL.missions.active() === id; } catch (e) { return false; } };
  // The error and the noise that the two missions start from (the preset's own set-up, computed once, only while that mission is the active
  // one): progress is the share of the way from there to the goal, so it is 0 at the start and not the closeness to the goal.
  const startRef = {};
  function startMTF() {
    if (!startRef.mtf) {
      const c = Object.assign(DEF.mtf(), PRESETS.find(p => p.id === 'edgenoise').cfg), sys = { pitch: c.pitch, fill: c.fill, sigma: c.sigma };
      const img = iq.lineImage(sys, { kind: c.kind, angle: c.angle, noise: c.noise / 100, tilt: c.tilt / 100, width: c.width / 1000, seed: c.seed });
      startRef.mtf = { c: c, err: iq.mtfError(iq.lineMTF(img, { kind: c.kind, os: c.os, window: c.window, half: c.half, width: c.width / 1000 }), sys).rms };
    }
    return startRef.mtf;
  }
  function startNoise() {
    if (!startRef.noise) {
      const c = Object.assign(DEF.nps(), PRESETS.find(p => p.id === 'dose').cfg), cfg = { mode: c.mode, K: c.K, alpha: c.alpha, sigma: c.sigma, elec: c.elec, eta: c.eta, pitch: c.pitch, corrected: c.corrected, kernel: c.kernel, mas: c.mas };
      const np = iq.nps(iq.flatField(cfg, { n: 256, seed: c.seed }), { roi: c.roi, detrend: c.detrend, taper: c.taper, axes: c.axes, offset: 0 });
      startRef.noise = { c: c, rel: 100 * Math.sqrt(np.variance) / np.mean };
    }
    return startRef.noise;
  }
  const MISSIONS = [
    { id: 'iq-mtf-recover', section: 'iq', title: 'Recover the true MTF from a noisy edge', level: 2, roles: ['dimp'], preset: 'edgenoise',
      goal: 'The noisy edge gives a wobbly MTF. Without lowering the noise below 5 %, change the window, the half-width, the oversampling or the angle until the rms error up to Nyquist is 4 % of the MTF or less.',
      steps: ['Add a window to the LSF', 'Shorten the half-width or tilt the edge a little more', 'Bring the error up to Nyquist to 4 % or less'], hint: 'The tile "Error up to Nyquist" shows the rms error against the true curve; a Hann window and a shorter half-width trade noise for a little blur.',
      learn: 'Noise in the tails of the line spread function turns into high-frequency error in the MTF; a window and a short half-width cut that noise at the price of a small blur, and a few degrees of tilt keep the sub-pixel sampling good.',
      stars: ['Error 4 % or less', 'Error 3 % or less', 'Error 2.5 % or less'] },
    { id: 'iq-noise-budget', section: 'iq', title: 'Low noise on a low dose', level: 2, roles: ['dimp'], preset: 'dose',
      goal: 'Bring the relative noise of the flat field to 1.5 % or less without adding blur (signal blur 0.06 mm or less). Then find how little air kerma it takes by improving the detector, not the dose.',
      steps: ['Raise the quantum efficiency or take electronic noise away', 'Bring the relative noise to 1.5 % or less', 'Do it at an air kerma below the starting 2.5 µGy'], hint: 'The relative noise tile gives the answer; the quantum limit is under it. Which detector settings do not cost dose?',
      learn: 'Quantum noise falls as the square root of the number of absorbed quanta, so the dose needed for a given noise depends on how many quanta the detector wastes: efficiency and low electronic noise are worth dose.',
      stars: ['Noise 1.5 % or less', 'And air kerma 4 µGy or less', 'And air kerma 2.5 µGy or less'] },
    { id: 'iq-two-image', section: 'iq', title: 'Spot the disc: twenty trials', level: 1, preset: 'human',
      goal: 'Take the two-image test: twenty trials, pick the image that holds the disc. Score 80 % or more at the settings of the set-up, or change the dose and contrast to find your own limit.',
      steps: ['Press Start the test', 'Pick the image with the disc, twenty times', 'Compare your score with the model observers'], hint: 'Look for a slightly different texture, not a bright blob; squint, or step back from the screen.',
      learn: 'Detection is a statistical decision: the score depends on the signal to noise ratio of the disc, and a model observer predicts it, so a trainee can see how close a person gets to the ideal.',
      stars: ['80 % correct', '90 % correct', 'All twenty correct'] },
    { id: 'iq-roc-reader', section: 'iq', title: 'Beat the model observer', level: 3, preset: 'rocread',
      goal: 'Rate 32 images on the five-point scale and build your own ROC curve. Get an area under the curve of at least 0.75, then try to match the channelised Hotelling observer scored on the same images.',
      steps: ['Press Start', 'Rate each image from 1 to 5', 'Compare your area with the model observer'], hint: 'Use the whole scale: a 3 for every doubtful image wastes the information in your confidence.',
      learn: 'The ROC area measures how well the reader separates present from absent regardless of how strict the criterion is; a model observer sets the benchmark for how much information the images hold.',
      stars: ['Area 0.75 or more', 'Area 0.9 or more', 'Matching or beating the model observer'] },
  ];
  if (BL.addMission) for (const m of MISSIONS) { try { BL.addMission(m); } catch (e) { /* the framework reports duplicates */ } }
  const TRY = {
    mtf: 'take new noise a few times, then switch the window on the LSF from None to Hann and watch the measured MTF settle back onto the true curve.',
    nps: 'drag the air kerma down by a factor of four and watch the relative noise double; the dashed line is the true noise power spectrum of the model.',
    dqe: 'lower the air kerma to 0.25 µGy and see electronic noise pull the DQE down, most of all at high frequency.',
    cd: 'click a cell of the phantom picture to set the disc size and contrast, then run the observers to see how well they find that disc.',
    roc: 'move the decision criterion and watch the operating point slide along one curve: the area under the curve does not change.',
    disp: 'switch on the linearised table and watch the steps in the dark end of the wedge even out.',
  };
  function predictGroup(o) {
    if (!BL.ui.predict) return null;
    let p = null;
    try { p = BL.ui.predict({ id: o.id, prompt: o.prompt, unit: o.unit, tolerance: o.tolerance, relative: o.relative !== false, format: o.format || (v => fmt.fix(v, 2)), actual: o.actual }); } catch (e) { p = null; }
    if (!p || !p.el) return null;
    const note = h('p', { class: 'small muted', id: o.id + '-note' });      // said through the announcer, not a live region
    const btn = BL.ui.button({ id: o.id + '-check', label: 'Check my prediction', kind: 'quiet', size: 'small', onClick: () => {
      const a = o.actual(); try { p.reveal(a); } catch (e) { /* ignore */ }
      note.textContent = o.explain(a); BL.ui.announce(note.textContent);
    } });
    return BL.ui.group(o.title || 'Predict first', [p.el, btn, note], { id: o.id + '-group' });
  }

  // ---- small helpers
  // S holds every setting of the lab. It outlives the page, so that going back to a set-up finds what the trainee left; a set-up that is
  // opened, a topic of the address and a mission that starts begin afresh.
  let ui = null, S = null;
  if (BL.missions && BL.missions.on) BL.missions.on(ev => { if (ev && ev.type === 'start' && ev.mission && ev.mission.section === 'iq') S = null; });
  const sig = (x, n) => (isFinite(x) ? fmt.sig(x, n || 3) : '–');
  const pc = (x, d) => (isFinite(x) ? fmt.fix(100 * x, d === undefined ? 1 : d) : '–');
  // a value or a difference with the sign as it is printed: a true minus, and no sign on what rounds to nought
  const signed = (x, d, plus) => { const t = fmt.fix(Math.abs(x), d); return (parseFloat(t) === 0 ? '' : x < 0 ? '\u2212' : plus ? '+' : '') + t; };
  const NEW_ICON = (BL.ui.ICONS || []).indexOf('repeat') >= 0 ? 'repeat' : 'play';      // new noise: once more, not a reset
  const main = (b, short) => { b.setAttribute('data-short', short); return b; };      // the short name a phone's bar can write under the button
  const COL = ['--s1', '--s2', '--s3', '--s4'], LIT = ['--ss1', '--ss4', '--ss3', '--ss2'];      // on paper; on the dark stage (its orange, near the lamp's amber, last)
  function mkChart(box, o) { const c = new BL.Chart(box, o); ui.dead.push({ destroy: () => c.destroy() }); return c; }
  function schedule() { if (!ui || ui.raf) return; ui.raf = requestAnimationFrame(() => { ui.raf = 0; if (ui && ui.update) ui.update(); }); }
  function slider(id, label, obj, key, min, max, step, unit, o) {
    o = o || {};
    return BL.ui.slider(Object.assign({ id: id, label: label, min: min, max: max, step: step, value: obj[key], unit: unit, help: o.help, log: o.log, decimals: o.decimals, onChange: v => { obj[key] = v; if (o.pre) o.pre(v); schedule(); } }, o.ui || {}));
  }
  function seg(id, label, obj, key, items, o) { o = o || {}; return BL.ui.seg({ id: id, label: label, items: items, value: obj[key], onChange: v => { obj[key] = v; if (o.pre) o.pre(v); if (o.rebuild) rebuildTab(); else schedule(); } }); }
  function toggle(id, label, obj, key, o) { o = o || {}; return BL.ui.toggle({ id: id, label: label, value: !!obj[key], onChange: v => { obj[key] = !!v; if (o.rebuild) rebuildTab(); else schedule(); } }); }
  function percentiles(data, lo, hi) { const a = Array.from(data); const s = a.length > 20000 ? a.filter((_, i) => i % Math.ceil(a.length / 20000) === 0) : a; s.sort((p, q) => p - q); return [s[Math.floor(lo * (s.length - 1))], s[Math.floor(hi * (s.length - 1))]]; }
  function drawGray(st, img, lo, hi, ox, oy, scale) {
    const g = { nx: img.nx, ny: img.ny, x0: ox || 0, y0: oy || 0, dx: scale || 1, dy: scale || 1, v: img.data };
    st.image(g, BL.ui.colormap('gray'), { min: lo, max: hi, smooth: false });
  }
  function mkStage(wb, id, label, o) {
    const cv = h('canvas', { class: 'iq-cv', id: id });
    wb.stage.appendChild(cv);
    const said = { text: label }, st = BL.ui.stage(cv, Object.assign({ aspect: 0.5, minH: 240, maxH: 760, label: label, describe: () => said.text }, o));
    st.iqSaid = said; ui.dead.push(st); return st;
  }
  function relabel(st, text) { st.iqSaid.text = text; st.redraw(); }      // what the picture shows now, read with it
  // an image as a pane of the stage (BL.ui.imagePane): said is what it shows now; over(S), when given, draws on it after each drawing
  function mkImage(o) {
    const said = { text: o.label }, P = BL.ui.imagePane(Object.assign({ minW: 320, unit: 'mm' }, o, { describe: S => { if (o.over && S.G) o.over(S); return said.text; } }));
    P.short = o.short; P.say = t => { said.text = t; };
    return P;
  }
  // a line on an image from a to b (in the image's own unit): the accent on a dark edge
  function overLine(S, a, b) {
    const p = S.toScreen(a[0], a[1]), q = S.toScreen(b[0], b[1]), d = 'M' + p[0].toFixed(1) + ' ' + p[1].toFixed(1) + 'L' + q[0].toFixed(1) + ' ' + q[1].toFixed(1);
    for (const css of ['fill:none;stroke:var(--screen);stroke-width:4;stroke-opacity:.55', 'fill:none;stroke:var(--screen-accent);stroke-width:2;stroke-dasharray:6 4']) { const e = document.createElementNS('http://www.w3.org/2000/svg', 'path'); e.setAttribute('d', d); e.setAttribute('style', css); S.over.appendChild(e); }
  }
  // the panes of a topic; they go with the topic
  function mkPanes(wb, list, o) { const p = wb.panes(list, o || { layouts: ['two'] }), b = wb.toolbar.querySelector('.btn.primary'); if (b) wb.toolbar.insertBefore(b, wb.toolbar.firstChild);      // the main button before the switch: on a phone the row is wider than the screen
    ui.dead.push({ destroy: () => wb.panes(null) }); return p; }
  const LIT_CHART = { screen: true, fill: true, aspect: 0.62, minH: 200, maxH: 760 };
  function ownButtons(key, accept, title, help, sample, onData, wb, onClear) {
    const imp = BL.importer;
    const open = BL.ui.button({ id: 'iq-own-' + key, label: 'Use my image', icon: 'image', kind: 'quiet', size: 'small', onClick: () => imp.open({ accept: ['image'], title: title, help: help, sample: sample, onData: r => { imp.remember('iq-' + key, r, r && r.keep ? true : undefined); onData(r); } }) });
    wb.toolbar.appendChild(open);
    const clr = BL.ui.button({ id: 'iq-own-clear-' + key, label: 'Clear my data', icon: 'close', kind: 'quiet', size: 'small', onClick: () => { imp.forget('iq-' + key); onClear(); BL.toast('Your data was cleared.'); } });
    clr.hidden = !imp.recall('iq-' + key); wb.toolbar.appendChild(clr);
    BL.calmL2.more(wb, 'iq-' + key, [open, clr]);   // load and clear are in the "More" menu (the buttons stay, hidden, so their ids and state work)
    return { open: open, clear: clr, sync: () => { clr.hidden = !imp.recall('iq-' + key); } };
  }
  function privacyGroup() { return BL.ui.group('Your own images', [BL.importer.privacyNote()], { collapsible: true, open: false }); }
  // an importer result as { data, nx, ny, pitch (mm) | null }
  function ownImg(r, pix) { if (!r || r.kind !== 'image') return null; const sp = r.spacing && r.spacing[0] > 0 ? r.spacing[0] : null; return { data: r.data, nx: r.width, ny: r.height, pitch: sp || pix || 0.1, hasSpacing: !!sp, name: r.name || 'image' }; }
  function crop(img, cx, cy, size) {
    const n = Math.max(16, Math.min(size, img.nx, img.ny)), x0 = Math.max(0, Math.min(img.nx - n, Math.round(cx - n / 2))), y0 = Math.max(0, Math.min(img.ny - n, Math.round(cy - n / 2))), d = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) d[j * n + i] = img.data[(y0 + j) * img.nx + x0 + i];
    return { data: d, nx: n, ny: n, pitch: img.pitch, x0: x0, y0: y0 };
  }

  // ---- the view
  function freshState() { const s = { tab: 'mtf', own: {} }; for (const t of TABS) s[t[0]] = DEF[t[0]](); return s; }
  BL.views.iq = {
    enter(root, arg) {
      ui = { root: root, dead: [], raf: 0, update: null, wb: null, tab: null };
      const pre = PRESETS.find(p => p.id === arg), topic = TABS.some(t => t[0] === arg) ? arg : null, had = S;
      const begin = () => {
        S = freshState();
        if (pre) { S.tab = pre.tab; Object.assign(S[pre.tab], pre.cfg); S.preset = pre.id; } else if (topic) S.tab = topic;
        S.from = pre ? pre.id : topic || '';
        S.seedHuman = 1 + Math.floor(Math.random() * 900000);
      };
      const from = pre ? pre.id : topic || '', keep = had && had.from === from ? had : null;
      if (!keep) begin(); else if (pre) { S.tab = pre.tab; S.preset = pre.id; } else if (topic) S.tab = topic;
      show({ arg: arg || null, begin: keep ? begin : null });
    },
    leave() { if (!ui) return; clearTab(); ui = null; },
  };
  function clearTab() {
    if (!ui) return;
    if (ui.raf) { cancelAnimationFrame(ui.raf); ui.raf = 0; }
    for (const d of ui.dead) { try { d.destroy(); } catch (e) { /* already gone */ } }
    ui.dead = []; ui.update = null; ui.hum = null;
  }
  function rebuildTab() { show(); }
  // One frame for each topic, with the same head and the same row of topics. o is the set-up of the address and what starts it
  // afresh (only when the page opens). A topic is built afresh, so the focus goes back to the control it was on.
  function show(o) {
    const at = document.activeElement && ui.root.contains(document.activeElement) ? document.activeElement.id : '';
    clearTab(); BL.clear(ui.root); ui.tab = S.tab;
    const b = { mtf: tabMTF, nps: tabNPS, dqe: tabDQE, cd: tabCD, roc: tabROC, disp: tabDisp }[S.tab];
    const setUps = PRESETS.map(p => ({ id: p.id, title: p.title, group: TABS.find(t => t[0] === p.tab)[1] }));      // every set-up of the lab, by topic
    const T = TITLES[S.tab], wb = BL.ui.workbench({ id: 'iq-tab-' + S.tab, section: 'iq', eyebrow: 'Imaging lab', title: 'Image quality lab', stageTitle: T[0], purpose: T[1], presets: { view: 'iq', items: setUps, current: S.preset }, limits: T[2], about: T[3](), aboutOpen: false });
    if (o) wb.setup(o.arg, () => { if (o.begin) o.begin(); });
    for (const k of ['mtf', 'nps', 'cd']) S.own[k] = BL.importer ? BL.importer.recall('iq-' + k) : null;
    BL.calmL2.setup(wb, { fold: { open: ['The true detector'] }, announce: true }); ui.root.appendChild(wb.root); ui.wb = wb;
    // a topic has an address of its own: iq-nps. Four of them are also the name of the topic's first set-up, which is current while the
    // topic still stands as that set-up has it
    ui.tabs = BL.ui.tabs({ id: 'iq-tabs', label: 'Topics', items: TABS, value: S.tab, hash: t => 'iq-' + t, onChange: t => { const p = PRESETS.find(q => q.id === t && Object.keys(q.cfg).every(k => S[t][k] === q.cfg[k])); S.tab = t; S.from = t; S.preset = p ? p.id : null; show(); } });
    wb.topics(ui.tabs);
    b(wb);
    if (TRY[S.tab]) BL.calmL2.hint(wb, 'iq-try', TRY[S.tab]);
    if (ui.update) ui.update();
    if (at) { const e = BL.$(at) || BL.$('iq-tabs-' + S.tab); if (e && e.focus) e.focus({ preventScroll: true }); }
  }
  const P = t => h('p', { html: t });
  const TITLES = {
    mtf: ['Resolution: the modulation transfer function', 'Measure the MTF of a synthetic detector from an edge or a slit or wire image, and see how the method\'s own choices (angle, oversampling, window, noise) change the answer. The true MTF is known, so every error is visible.',
      'The detector here is linear and shift-invariant: a Gaussian blur and a square pixel aperture, with white Gaussian noise. Real systems add lag, glare, nonlinearity and non-Gaussian tails. Methods follow the usual presampled-MTF edge approach; your own system\'s acceptance procedure may differ in detail.',
      () => [P('<b>The method.</b> The edge is tilted by a small angle so that each row samples the edge at a different sub-pixel position. Every pixel is projected on the normal to the edge, the values are averaged in narrow bins (pixel pitch divided by the oversampling factor) to give an oversampled <b>edge spread function</b> (ESF). Its derivative is the <b>line spread function</b> (LSF), the LSF is windowed, Fourier transformed and normalised to 1 at zero frequency: that is the MTF. The derivative is a finite difference, whose attenuation sinc(f &delta;) is divided out. A slit or wire gives the LSF directly, corrected for the slit width (sinc) or the wire diameter (Bessel).'),
        P('<b>The true system.</b> MTF<sub>true</sub>(f) = exp(&minus;2&pi;&sup2;&sigma;&sup2;f&sup2;) &middot; sinc(a f), with &sigma; the Gaussian blur, a the width of the square aperture (fill factor times pitch) and sinc(x) = sin(&pi;x)/(&pi;x). The images are made by integrating the blurred edge over the aperture, so the presampled MTF is exactly this curve (to within the sub-sampling of the aperture, below 0.5%).'),
        P('<b>Where the error comes from.</b> An edge exactly square to the grid puts every row at the same sub-pixel phase: bins stay empty and the result is aliased. Too large an angle changes the aperture seen along the normal (a small effect) and shortens the usable run. Without oversampling, averaging over sub-pixel positions smooths the ESF and lowers the MTF. Noise raises the MTF at high frequency and a window trades that against a small blur. A background tilt leaves the tails of the LSF non-zero, which the transform turns into a low-frequency error. Sources: Fujita 1992, Samei 1998, IEC 62220-1-1, ICRU 54 (cited, not reproduced).')],
    ],
    nps: ['Noise: the noise power spectrum', 'Generate flat-field images with a known noise power spectrum, measure the NPS by tiling ROIs, detrending and Fourier transforming them, and see how dose, correlation and the CT reconstruction kernel shape it.',
      'Quantum noise is treated as Gaussian with variance equal to the mean number of absorbed quanta. Aliasing of noise, detector lag and structure noise beyond the stated shading and stripes are not modelled. A real NPS needs many more pixels than a teaching image: the band shows only the statistical error of this one.',
      () => [P('<b>Definition.</b> NPS(u, v) = lim (p&sup2;/N&sup2;) &lang;|FFT(ROI &minus; fit)|&sup2;&rang;, in (image units)&sup2; mm&sup2;. White noise of standard deviation s gives NPS = s&sup2; p&sup2;. The sum of NPS over the frequency plane, times du dv, equals the variance of the region (the tile "Variance from the NPS integral" checks this). The normalised NPS (NNPS) divides by the square of the mean signal.'),
        P('<b>X-ray detector.</b> N = &eta; q K p&sup2; quanta are absorbed in a pixel (q photons per mm&sup2; per &micro;Gy, K the air kerma, &eta; the quantum efficiency). Quantum noise has variance N before any blur; &alpha; controls how much it is blurred by the signal transfer T<sub>s</sub>: NPS = p&sup2;[N T<sub>s</sub><sup>2&alpha;</sup>...] with electronic noise e added: NPS(f) = p&sup2; (N T<sub>n</sub>&sup2; + e&sup2;), T<sub>n</sub> = T<sub>s</sub><sup>&alpha;</sup>. In the quantum-limited regime NNPS &prop; 1/K, so the relative noise falls as 1/&radic;K; electronic noise sets a floor at low dose.'),
        P('<b>Why detrend.</b> Shading (a bowl-shaped gain error) is far larger than the noise at low frequency; if it is not removed it dominates the first bins. Gain stripes (fixed pattern) sit on the frequency axes: excluding the axis lines, as the usual standards do, hides them. Tick "show the axis lines" to see them. An un-tapered ROI also leaks power from low to high frequency when the NPS is steep (CT with smooth kernels); the Hann taper trades that against a loss of effective samples.'),
        P('<b>CT.</b> For filtered back-projection the NPS is roughly the ramp times the square of the kernel window: smooth kernels move the peak to lower frequency and cut the noise, sharp kernels do the reverse at the same dose. The noise level here is a typical figure for a standard kernel at 200 mAs, not a scanner\'s.')],
    ],
    dqe: ['Detective quantum efficiency', 'Combine the measured MTF and NNPS with the incident photon fluence to get DQE(f) = MTF(f)² / (q K NNPS(f)), and see how it depends on dose.',
      'The photon fluence per air kerma q comes from this program\'s tungsten-anode tube model (the one used for kilovoltage therapy), with its inherent filtration and anode angle as inputs. It is not a measured diagnostic spectrum and not the standard\'s tabulated value: compare the number with the one your standard gives for the same beam quality. Noise aliasing is not modelled, so the synthetic DQE is an upper reference.',
      () => [P('<b>The chain.</b> For the synthetic detector, with the same T<sub>s</sub> and T<sub>n</sub> as the Noise page, DQE<sub>true</sub>(f) = &eta; T<sub>s</sub>&sup2; / (T<sub>n</sub>&sup2; + e&sup2;/N). If the noise is blurred as much as the signal (&alpha; = 1) and e = 0 the DQE is flat and equal to &eta;: a blur after the quanta are absorbed costs nothing. If the quantum noise is white (&alpha; = 0), DQE falls with MTF&sup2;. Electronic noise lowers DQE most where the signal is weakest (high frequency and low dose).'),
        P('<b>The fluence.</b> The photons per mm&sup2; per &micro;Gy of air kerma are 6.2415&times;10<sup>4</sup> divided by the spectrum average of E &middot; (&mu;<sub>en</sub>/&rho;)<sub>air</sub> (E in keV, coefficient in cm&sup2;/g). The beam is built from the tube model with the inherent and added aluminium, and the first half-value layer is computed from the same spectrum. The "RQA5-like" set-up is 70 kV with 21 mm of added aluminium, the quality that the IEC standard names for general radiography; check the standard for its own fluence value.'),
        P('<b>Reading the plot.</b> Measured DQE (points with a one-SE band) is MTF&sup2; from the edge method divided by q K NNPS from tiled flat fields; the line is the model\'s true value computed the same way from the analytic NPS. The noise equivalent quanta are NEQ = q K DQE: the number of ideal photons per mm&sup2; that would give the same image quality.')],
    ],
    cd: ['Contrast and detectability', 'Contrast-to-noise ratio, the Rose model and a contrast-detail phantom, with model observers that you can compare against yourself in a two-image test.',
      'Discs on a uniform background with Gaussian noise; the observers know the signal exactly and where it is (signal-known-exactly, background-known). Humans do worse than ideal and depend on display, viewing and training, so the human result here is for comparison only. A model observer is not a validated predictor of clinical performance.',
      () => [P('<b>CNR</b> = |S &minus; B| / &sigma;<sub>B</sub> measured in pixels. It ignores the size of the object and the correlation of the noise. <b>Rose model:</b> an ideal detector sees an object of area A with SNR = C &radic;(N<sub>A</sub>), N<sub>A</sub> = &eta; q K A the detected quanta in the object and C the fractional contrast; Rose put the visibility threshold near SNR of about 5, so the threshold contrast falls as 1/diameter and as 1/&radic;dose.'),
        P('<b>Model observers</b> (all with the signal known): the non-prewhitening matched filter (NPW) correlates the image with the signal, d&prime; = &Sigma;s&sup2; / &radic;(sum |S|&sup2; NPS); the prewhitening matched filter (PW) is ideal: d&prime;&sup2; = sum |S|&sup2;/NPS; the channelised Hotelling observer (CHO) uses eight difference-of-Gaussians band-pass channels, a template trained on 100 pairs of images and tested on fresh ones. In a two-alternative forced choice the percent correct is &Phi;(d&prime;/&radic;2). With correlated noise the NPW observer loses against the prewhitening (ideal) observer, because its template does not suppress the low-frequency noise. A channelised observer with a few channels recovers part of that gap, or none, depending on how well the channels cover the signal and the noise: it is a model of a reader, not an upper bound.'),
        P('<b>Contrast-detail phantom.</b> 8 diameters (columns) by 8 contrasts (rows) of discs on one noisy image; the circle in a cell means the NPW observer reaches the chosen d&prime;. Click a cell to analyse that disc. A human threshold curve is usually above the model\'s.')],
    ],
    roc: ['Receiver operating characteristic', 'An observer study you can run: signal-present and signal-absent images, confidence ratings by a model observer or by you, the empirical ROC, the AUC with its uncertainty, and a binormal fit.',
      'Images contain a disc of known size, contrast and position in Gaussian noise (so the binormal assumption is close to true for the model observers; real data often are not). Ratings use five categories. Your own reading uses few images, so its AUC is uncertain: the standard error shown is the honest summary of that.',
      () => [P('<b>ROC.</b> Move a threshold along the observer\'s rating scale and plot the true positive fraction against the false positive fraction at every position. The curve does not depend on where the observer sets the criterion, only on how well the two classes are separated. The <b>AUC</b> is the probability that a random signal-present image is rated higher than a random signal-absent one (ties count half): the same as the percent correct in a two-alternative forced choice.'),
        P('<b>One threshold is not an ROC.</b> Sensitivity and specificity are one point on the curve: a strict reader and a lax reader with the same AUC sit at different points, and PPV changes with prevalence even when the ROC does not. <b>Uncertainty:</b> Hanley and McNeil\'s standard error uses the AUC and the class sizes; the bootstrap resamples the cases. <b>Binormal fit:</b> assumes the ratings come from two Gaussian distributions with different means and widths, fitted by maximum likelihood to the five-category counts: ROC(F) = &Phi;(a + b &Phi;<sup>&minus;1</sup>(F)), AUC = &Phi;(a/&radic;(1 + b&sup2;)).')],
    ],
    disp: ['Display: grey-scale function and test pattern', 'See how the display\'s luminance curve, its black level and the room light decide how many grey steps an observer can use, and how a perceptually linearised curve spreads them.',
      'The visibility threshold used here is an illustrative curve with the right trend (relative threshold rising at low luminance), not the DICOM grayscale standard display function and not a measured contrast sensitivity: the JND counts are for comparison between set-ups only. Your own screen is not calibrated, so the test pattern shows the idea, not a measurement.',
      () => [P('<b>Luminance model.</b> L(p) = L<sub>amb</sub> + L<sub>min</sub> + (L<sub>max</sub> &minus; L<sub>min</sub>)(p/255)<sup>&gamma;</sup>, p the 8-bit driving level, L<sub>amb</sub> = E R<sub>d</sub> / &pi; the room light reflected from the face (E illuminance in lux, R<sub>d</sub> a diffuse reflection coefficient). The contrast ratio is L(255)/L(0), and ambient light lowers it quickly.'),
        P('<b>Perceptual linearisation.</b> The DICOM standard (Part 14) defines a display function in which equal steps of the pixel value are equal numbers of just-noticeable differences (JND) for a model eye; AAPM TG-18 and Report 270 use it. The formula and the numbers are in those documents and are not reproduced here. The page uses an illustrative threshold curve to show the idea: a gamma curve gives steps that are too large in the dark and too small in the light compared with the threshold, a linearised table gives equal steps.'),
        P('<b>Test pattern.</b> A 16-step wedge, a ramp and 5% squares in black and in white are the usual quick checks for visibility at both ends of the scale. Colour or brightness of your own screen will change what you see; only a photometer measures the display.')],
    ],
  };

  // =================================================================== tab 1: resolution
  function tabMTF(wb) {
    const c = S.mtf, own = () => S.own.mtf;
    const group1 = BL.ui.group('Test object', [
      seg('iq-mtf-kind', 'Image of', c, 'kind', [['edge', 'Edge'], ['slit', 'Slit'], ['wire', 'Wire']], { rebuild: true }),
      slider('iq-mtf-angle', 'Angle to the pixel columns', c, 'angle', 0, 15, 0.5, '°', { help: 'Small angles (a few degrees) give every row a different sub-pixel phase. Zero degrees gives none: the result is aliased.', ui: { decimals: 1 } }),
      slider('iq-mtf-noise', 'Noise (sd as share of the step)', c, 'noise', 0.1, 30, null, '%', { log: true, decimals: 2 }),
      slider('iq-mtf-tilt', 'Background tilt', c, 'tilt', 0, 10, 0.5, '%', { help: 'A straight ramp added across the image, as a share of the step: shading that leaves the LSF tails non-zero.', ui: { decimals: 1 } })]);
    const w = c.kind !== 'edge' ? slider('iq-mtf-width', c.kind === 'slit' ? 'Slit width' : 'Wire diameter', c, 'width', 2, 100, 1, 'µm', { ui: { decimals: 0 } }) : null;
    if (w) group1.body.appendChild(w);
    const group2 = BL.ui.group('The true detector', [
      slider('iq-mtf-pitch', 'Pixel pitch', c, 'pitch', 0.05, 0.5, 0.01, 'mm', { ui: { decimals: 2 } }),
      slider('iq-mtf-fill', 'Aperture (share of the pitch)', c, 'fill', 0.3, 1, 0.05, '', { ui: { decimals: 2 } }),
      slider('iq-mtf-sigma', 'Gaussian blur, sd', c, 'sigma', 0, 0.3, 0.005, 'mm', { ui: { decimals: 3 } })], { collapsible: true, open: true });
    const group3 = BL.ui.group('The method', [
      BL.ui.stepper({ id: 'iq-mtf-os', label: 'Oversampling (bins per pixel)', value: c.os, min: 1, max: 10, step: 1, onChange: v => { c.os = v; schedule(); } }),
      seg('iq-mtf-window', 'Window on the LSF', c, 'window', [['none', 'None'], ['hamming', 'Hamming'], ['hann', 'Hann']]),
      slider('iq-mtf-half', 'LSF kept each side of the peak', c, 'half', 0.5, 8, 0.5, 'mm', { ui: { decimals: 1 } })]);
    wb.rail.appendChild(group1); wb.rail.appendChild(group2); wb.rail.appendChild(group3);
    const ownRoi = h('div', { id: 'iq-mtf-ownroi' });
    wb.rail.appendChild(ownRoi); wb.rail.appendChild(privacyGroup());
    wb.toolbar.appendChild(main(BL.ui.button({ id: 'iq-mtf-new', label: 'New noise', icon: NEW_ICON, kind: 'primary', onClick: () => { c.seed++; schedule(); } }), 'New noise'));
    // the image, with the line the analysis found in it, beside the MTF measured from it
    const size = h('span', { id: 'iq-mtf-size' });
    const pic = mkImage({ id: 'iq-mtf-cv', title: 'Test image', short: 'Image', label: 'Test image', wl: size, format: v => fmt.fix(v, 2), over: S2 => {
      const m = ui.mtf, r = m && m.res; if (!r || r.error || !r.line) return;
      const p = m.img.pitch, x0 = r.line.a * p, x1 = (r.line.a + r.line.s * (r.ny - 1)) * p, e = (r.ny - 1) * p;
      overLine(S2, r.flipped ? [0, x0] : [x0, 0], r.flipped ? [e, x1] : [x1, e]);
    } });
    const ob = ownButtons('mtf', ['image'], 'Edge or slit image for the MTF', 'A radiograph of a sharp edge (a thick metal edge, slightly tilted) or of a slit. Give a region with the edge in it, free of other structures. The pixel size must be in the file or typed here. Phantom or QA images only.', () => sampleEdge(), r => { S.own.mtf = r; show(); }, wb, () => { S.own.mtf = null; show(); });
    const t50 = BL.ui.tile({ id: 'iq-mtf-t50', label: 'MTF50', unit: 'cycles/mm', help: 'The spatial frequency at which the MTF falls to 0.5 (cycles/mm is the same as line pairs/mm).' });
    const t10 = BL.ui.tile({ id: 'iq-mtf-t10', label: 'MTF10', unit: 'cycles/mm' });
    const tan = BL.ui.tile({ id: 'iq-mtf-tangle', label: 'Edge angle found', unit: '°' });
    const ter = BL.ui.tile({ id: 'iq-mtf-terr', label: own() ? 'Fit of the blur model' : 'Error up to Nyquist', unit: own() ? '(rms)' : '(rms MTF)' });
    wb.strip.set([t50, t10, tan, ter], { lead: t50 });
    const chBox = h('div'), lsBox = h('div'), diag = BL.ui.table({ id: 'iq-mtf-diag', caption: 'What the analysis found in the image', columns: [{ key: 'k', label: 'Quantity' }, { key: 'v', label: 'Value', num: true }, { key: 'n', label: 'Meaning' }], rows: [] });
    const assum = h('div', { id: 'iq-mtf-assume' });
    mkPanes(wb, [pic, { id: 'chart', title: 'MTF', short: 'MTF', el: h('div', { class: 'iq-chart', id: 'iq-mtf-chart' }, chBox) }]);
    wb.panels.appendChild(BL.ui.panel('Edge and line spread functions', lsBox, { id: 'iq-mtf-ls' }));
    wb.panels.appendChild(BL.ui.panel('What the analysis found', diag, { id: 'iq-mtf-diagp' }));
    wb.panels.appendChild(BL.ui.panel(own() ? 'Your image: assumptions and checks' : 'Assumptions', assum, { id: 'iq-mtf-ass', span: 'all' }));
    const ch = mkChart(chBox, LIT_CHART), ls = mkChart(lsBox, { aspect: 0.6, maxH: 300, minH: 200 });
    wb.trace({ chart: ch });
    ui.mtf = { img: null, res: null };
    // own-data region controls
    if (own()) {
      const im = ownImg(own(), c.pix), nrm = Math.min(im.nx, im.ny);
      const bits = [];
      if (!im.hasSpacing) bits.push(BL.ui.number({ id: 'iq-mtf-pix', label: 'Pixel size (the file has none)', value: c.pix, min: 0.005, max: 5, step: 0.005, unit: 'mm', decimals: 3, onChange: v => { c.pix = v; schedule(); } }));
      bits.push(BL.ui.number({ id: 'iq-mtf-rsize', label: 'Region size', value: Math.min(c.rsize, nrm), min: 32, max: nrm, step: 16, unit: 'px', decimals: 0, onChange: v => { c.rsize = v; schedule(); } }));
      bits.push(BL.ui.number({ id: 'iq-mtf-rx', label: 'Region centre x (0 = middle)', value: c.rx, min: -nrm, max: nrm, step: 8, unit: 'px', decimals: 0, onChange: v => { c.rx = v; schedule(); } }));
      bits.push(BL.ui.number({ id: 'iq-mtf-ry', label: 'Region centre y (0 = middle)', value: c.ry, min: -nrm, max: nrm, step: 8, unit: 'px', decimals: 0, onChange: v => { c.ry = v; schedule(); } }));
      ownRoi.appendChild(BL.ui.group('Your region of the image', bits));
      group2.hidden = true;
    }
    ui.update = function () {
      const m = ui.mtf, sys = { pitch: c.pitch, fill: c.fill, sigma: c.sigma }, kind = c.kind;
      let img, opts = { kind: kind, os: c.os, window: c.window, half: c.half, width: c.width / 1000 }, truth = null;
      const o = own();
      if (o) {
        const im0 = ownImg(o, c.pix), cr = crop(im0, im0.nx / 2 + c.rx, im0.ny / 2 + c.ry, c.rsize);
        img = cr; opts.kind = 'edge'; opts.width = 0.02; m.own = true;
        // a line image (slit) is recognised by a small step between the two sides compared with the range of the values
        let l0 = 0, r0 = 0; for (let j = 0; j < cr.ny; j++) { l0 += cr.data[j * cr.nx]; r0 += cr.data[j * cr.nx + cr.nx - 1]; }
        if (Math.abs(r0 - l0) / cr.ny < 0.2 * (percentiles(cr.data, 0.01, 0.99)[1] - percentiles(cr.data, 0.01, 0.99)[0])) { opts.kind = 'slit'; opts.width = c.width / 1000; }
      } else {
        img = iq.lineImage(sys, { kind: kind, angle: c.angle, noise: c.noise / 100, tilt: c.tilt / 100, width: c.width / 1000, seed: c.seed });
        truth = sys; m.own = false;
      }
      const res = iq.lineMTF(img, opts);
      m.img = img; m.res = res; m.win = percentiles(img.data, 0.005, 0.995);
      // the image from black to white, and how large it is, in the band over it
      BL.clear(size); size.appendChild(h('b', { text: img.nx + ' × ' + img.ny })); size.appendChild(document.createTextNode(' px, ' + fmt.sig(img.nx * img.pitch, 3) + ' mm across'));
      pic.say(res.error ? 'No result: ' + res.error : 'Test image with the fitted ' + (kind === 'edge' ? 'edge' : 'line') + ' as a dashed line. Edge angle found ' + sig(res.angle, 3) + ' degrees.');
      pic.set({ image: { v: img.data, nx: img.nx, ny: img.ny, dx: img.pitch, dy: img.pitch, x0: 0, y0: 0 }, W: Math.max(1e-9, m.win[1] - m.win[0]), L: (m.win[0] + m.win[1]) / 2 });
      if (res.error) { BL.clear(assum); assum.appendChild(BL.ui.callout('warn', res.error)); for (const t of [t50, t10, tan, ter]) t.update({ value: null, sub: '' }); ch.set({ x: { label: 'Spatial frequency', unit: 'cycles/mm' }, y: { label: 'MTF' }, series: [], empty: res.error }); return; }
      const series = [{ name: 'Measured', color: LIT[0], pts: res.f.map((f, i) => [f, res.mtf[i]]), width: 2 }];
      let fit = null, err = null, tr = null;
      if (truth) { tr = iq.trueCurve(truth, res.f[res.f.length - 1], 120, res.angle); series.push({ name: 'True MTF of the model', color: LIT[1], dash: [6, 4], pts: tr.f.map((f, i) => [f, tr.mtf[i]]), width: 1.5 }); err = iq.mtfError(res, truth); }
      else { fit = iq.fitSystem(res, img.pitch); const f2 = [], m2 = []; for (let i = 0; i <= 120; i++) { const f = res.f[res.f.length - 1] * i / 120; f2.push(f); m2.push(Math.exp(-2 * PI2 * fit.sigma * fit.sigma * f * f) * iq.sinc(fit.aperture * f)); } series.push({ name: 'Blur and aperture, fitted', color: LIT[1], dash: [6, 4], pts: f2.map((f, i) => [f, m2[i]]), width: 1.5 }); }
      const spec = { x: { label: 'Spatial frequency', name: 'f', unit: 'cycles/mm', min: 0, max: res.f[res.f.length - 1] }, y: { label: 'Modulation transfer function', min: 0, max: 1.1 }, series: series, marks: [{ x: res.fN, label: 'Nyquist' }], legendAlways: true,
        label: 'MTF measured from the ' + (kind === 'edge' ? 'edge' : kind) + ' image' + (truth ? ' with the true curve' : '') };
      if (truth) spec.diff = { label: 'Measured minus true', name: 'difference', unit: '', series: [{ name: 'Error', color: LIT[0], pts: res.f.map((f, i) => [f, res.mtf[i] - iq.trueMTF(truth, f, res.angle)]) }], min: -0.1, max: 0.1 };
      ch.set(spec);
      ls.set({ x: { label: 'Distance across the edge', unit: 'mm' }, y: { label: 'Relative response' }, series: [{ name: opts.kind === 'edge' ? 'ESF (oversampled)' : 'Profile', color: COL[0], pts: res.esf.map(p => [p[0], (p[1] - res.esf[0][1]) / ((res.esf[res.esf.length - 1][1] - res.esf[0][1]) || 1)]), width: 1.5 }, { name: 'LSF (windowed span, scaled to its peak)', color: COL[1], pts: res.lsf, width: 1.5 }], legendAlways: true, label: 'Edge spread function and line spread function' });
      t50.update({ value: res.mtf50, sub: truth ? 'true ' + sig(iq.trueFrac(truth, 0.5, res.angle), 3) + ' (' + pcErr(res.mtf50, iq.trueFrac(truth, 0.5, res.angle)) + ')' : 'cycles/mm' });
      t10.update({ value: res.mtf10, sub: truth ? 'true ' + sig(iq.trueFrac(truth, 0.1, res.angle), 3) : '' });
      tan.update({ value: res.angle, sub: truth ? 'set ' + sig(c.angle, 3) + '°' : (res.angle < 1 ? 'too square for oversampling' : '') });
      if (err) ter.update({ value: err.rms, state: err.rms < 0.02 ? 'good' : err.rms < 0.05 ? 'warn' : 'bad', sub: 'largest ' + sig(err.max, 2) });
      else ter.update({ value: fit.rms, sub: 'σ ' + sig(fit.sigma * 1000, 3) + ' µm, aperture ' + sig(fit.aperture * 1000, 3) + ' µm', state: fit.rms < 0.03 ? 'good' : 'warn' });
      // iq-mtf-recover: the noisy edge starts at an error of about 6.3 % rms (no window, half-width 6 mm). The trainee has to bring it to 4 %
      // or less with a window, a shorter half-width, more oversampling or a different angle, and without turning the noise down (below 5 %
      // nothing counts). Progress is the share of the way from the starting error to 4 %; it was 0.04 / error, which showed 63 % at the start.
      if (err && missionOn('iq-mtf-recover')) {
        const R0 = startMTF(), ok = c.noise >= 5;
        // only a change of the four settings the goal names counts: the noise slider re-entered at its rounded value moves the error
        // as much as a third of the way (the error is very sensitive to the noise realisation), and that is not the trainee's method
        const lever = c.window !== R0.c.window || c.half !== R0.c.half || c.os !== R0.c.os || c.angle !== R0.c.angle;
        mprog('iq-mtf-recover', ok && lever ? (R0.err - err.rms) / (R0.err - 0.04) : 0, 'Error ' + fmt.fix(100 * err.rms, 1) + ' % rms');
        if (ok && c.window !== R0.c.window) mstep('iq-mtf-recover', 0);
        if (ok && (c.half < R0.c.half || c.angle > R0.c.angle)) mstep('iq-mtf-recover', 1);
        if (ok && err.rms <= 0.04) mstep('iq-mtf-recover', 2);
      }
      if (err) { if (c.noise >= 5 && err.rms <= 0.04) mdone('iq-mtf-recover', { stars: err.rms <= 0.025 ? 3 : err.rms <= 0.03 ? 2 : 1, value: +(100 * err.rms).toFixed(1), unit: '% rms error', note: 'Window ' + c.window + ', half-width ' + c.half + ' mm, ' + c.os + ' bins per pixel' }); }
      diag.setRows([{ k: 'Rows used', v: res.rows, n: 'rows of the region' }, { k: 'Bins across the span', v: res.bins, n: 'bin width ' + sig(res.delta * 1000, 3) + ' µm' }, { k: 'Empty bins', v: res.empty, n: res.empty ? 'filled by interpolation: the angle is too small for this pixel count' : 'every bin had samples' },
        { k: 'Edge straightness (rms)', v: sig(res.edgeRms * 1000, 3) + ' µm', n: 'scatter of the row-by-row edge position about the fitted line' }, { k: 'Contrast to noise', v: sig(res.cnr, 3), n: 'step (or peak) divided by pixel noise in the flat parts' }, { k: 'LSF half-width kept', v: sig(res.hw, 3) + ' mm', n: 'limited by the image if shorter than your setting' }, { k: 'MTF at Nyquist', v: sig(res.mtfNyq, 3), n: 'Nyquist ' + sig(res.fN, 3) + ' cycles/mm' }]);
      BL.clear(assum);
      const items = ['Pixel size: ' + sig(img.pitch, 4) + ' mm' + (o && !ownImg(o, c.pix).hasSpacing ? ' (typed by you; the file has none)' : o ? ' (read from the file)' : '') + '. A wrong pixel size rescales the frequency axis.',
        'The pixel values are taken as linear in exposure, with no logarithm, gamma or look-up table applied. A non-linear image gives a wrong MTF.', 'The edge is sharp and straight, much longer than the region, and the region contains nothing else.', 'The MTF is the presampled MTF across the edge (in the direction ' + (res.flipped ? 'of the image rows' : 'of the image columns') + '), after the finite-difference or ' + (opts.kind === 'edge' ? 'no' : 'slit or wire') + ' correction.', 'Noise: the window and the half-width trade noise against a small blur; compare two windows to see how far the answer moves.'];
      assum.appendChild(h('ul', { class: 'prose' }, items.map(t => h('li', { text: t }))));
      if (o) {
        const flags = [];
        flags.push(res.angle < 1 ? ['warn', 'The edge angle is ' + sig(res.angle, 2) + '°: below about 1° the sub-pixel sampling is poor. Tilt the edge by a few degrees.'] : res.angle > 10 ? ['warn', 'The edge angle is ' + sig(res.angle, 2) + '°: above about 10° the usable run is short and the aperture changes slightly. A few degrees is better.'] : ['good', 'The edge angle of ' + sig(res.angle, 2) + '° is in the usual range for the method (a few degrees).']);
        flags.push(res.empty > 0 ? ['warn', res.empty + ' bins were empty: the result is interpolated there. Use a larger region, a larger angle or less oversampling.'] : ['good', 'Every oversampling bin has data.']);
        flags.push(res.cnr < 20 ? ['warn', 'The contrast to noise ratio is ' + sig(res.cnr, 3) + ': the high-frequency end of the MTF is noisy. Use a larger region (more rows) or average images.'] : ['good', 'Contrast to noise ' + sig(res.cnr, 3) + ' is adequate.']);
        // split-half: the two halves of the region (top and bottom) analysed separately
        const half = Math.floor(img.ny / 2), top = { data: img.data.subarray(0, half * img.nx), nx: img.nx, ny: half, pitch: img.pitch }, bot = { data: img.data.subarray(half * img.nx, 2 * half * img.nx), nx: img.nx, ny: half, pitch: img.pitch };
        const r1 = iq.lineMTF(top, opts), r2 = iq.lineMTF(bot, opts);
        if (!r1.error && !r2.error && r1.mtf50 && r2.mtf50) flags.push([Math.abs(r1.mtf50 - r2.mtf50) / res.mtf50 < 0.05 ? 'good' : 'warn', 'Split-half check: MTF50 is ' + sig(r1.mtf50, 3) + ' (top half) and ' + sig(r2.mtf50, 3) + ' cycles/mm (bottom half), a spread of ' + sig(100 * Math.abs(r1.mtf50 - r2.mtf50) / res.mtf50, 2) + '%. A repeatable edge gives a few per cent.']);
        for (const f of flags) assum.appendChild(BL.ui.callout(f[0], f[1]));
        assum.appendChild(h('div', { class: 'row' }, BL.ui.badge('Your image: ' + (ownImg(o, c.pix).name || 'loaded'), 'accent'), ob.clear));
      }
    };
    ob.sync();
  }
  const PI2 = Math.PI * Math.PI;
  const pcErr = (a, b) => (isFinite(a) && isFinite(b) && b ? signed(100 * (a - b) / b, 1, true) + '%' : '–');
  function sampleEdge() {
    const sys = { pitch: 0.1, fill: 1, sigma: 0.045 }, im = iq.lineImage(sys, { kind: 'edge', angle: 3.3, noise: 0.004, seed: 77, nx: 160, ny: 160 });
    return { kind: 'image', name: 'Synthetic edge (sample)', width: im.nx, height: im.ny, data: im.data, spacing: [0.1, 0.1], meta: { synthetic: true, trueSigmaMm: 0.045 }, fromSample: true };
  }

  // =================================================================== tab 2: noise
  function sampleFlat() {
    const ff = iq.flatField({ alpha: 1, K: 2.5, pitch: 0.15, corrected: true }, { n: 256, seed: 41 });
    return { kind: 'image', name: 'Synthetic flat field (sample)', width: 256, height: 256, data: ff.data, spacing: [0.15, 0.15], meta: { synthetic: true }, fromSample: true };
  }
  function tabNPS(wb) {
    const c = S.nps, own = () => S.own.nps;
    const isCT = c.mode === 'ct';
    wb.rail.appendChild(BL.ui.group('Image source', [
      seg('iq-nps-mode', 'Detector', c, 'mode', [['xray', 'X-ray detector'], ['ct', 'CT slice']], { pre: v => { if (v === 'ct') { c.pitch = 0.5; } else c.pitch = 0.15; }, rebuild: true })]));
    if (!isCT) {
      wb.rail.appendChild(BL.ui.group('Dose and detector', [
        slider('iq-nps-K', 'Air kerma at the detector', c, 'K', 0.05, 100, null, 'µGy', { log: true, decimals: 2 }),
        slider('iq-nps-alpha', 'Noise blur (0 white, 1 as the signal)', c, 'alpha', 0, 1, 0.1, '', { ui: { decimals: 1 }, help: 'How much the absorbed-quanta noise is blurred by the same transfer as the signal. 1: a blur after absorption (a phosphor spread). 0: white quantum noise.' }),
        slider('iq-nps-sigma', 'Signal blur, sd', c, 'sigma', 0, 0.3, 0.005, 'mm', { ui: { decimals: 3 } }),
        slider('iq-nps-elec', 'Electronic noise (quanta, rms per pixel)', c, 'elec', 0, 60, 1, '', { ui: { decimals: 0 } }),
        slider('iq-nps-eta', 'Quantum efficiency', c, 'eta', 0.2, 1, 0.05, '', { ui: { decimals: 2 } }),
        toggle('iq-nps-corr', 'Flat-field corrected', c, 'corrected', { rebuild: false })]));
    } else {
      wb.rail.appendChild(BL.ui.group('Reconstruction', [
        seg('iq-nps-kernel', 'Kernel', c, 'kernel', Object.keys(iq.KERNELS).map(k => [k, iq.KERNELS[k].name.split(' (')[0]])),
        slider('iq-nps-mas', 'Tube current-time product', c, 'mas', 25, 800, null, 'mAs', { log: true, decimals: 0 })]));
    }
    wb.rail.appendChild(BL.ui.group('Analysis', [
      seg('iq-nps-roi', 'ROI size (pixels)', c, 'roi', [[32, '32'], [64, '64'], [128, '128']]),
      seg('iq-nps-detrend', 'Remove', c, 'detrend', [[0, 'Mean'], [1, 'Plane'], [2, 'Quadratic']]),
      toggle('iq-nps-taper', 'Hann taper on each ROI', c, 'taper'), toggle('iq-nps-axes', 'Show the axis lines (stripes)', c, 'axes')]));
    const relTrue = (K, ex) => { const cfg = Object.assign({ mode: 'xray', alpha: c.alpha, sigma: c.sigma, elec: c.elec, eta: c.eta, pitch: c.pitch, corrected: true }, ex, { K: K }), n = 64, Pw = iq.npsTrue2D(cfg, n), df = 1 / (n * cfg.pitch); let v = 0; for (const x of Pw) v += x; return 100 * Math.sqrt(v * df * df) / iq.quanta(cfg); };
    const pgN = !isCT && !own() ? predictGroup({ id: 'iq-pr-noise', title: 'Predict first', prompt: 'With the detector as set, by what factor must the air kerma rise to halve the relative noise?', unit: '×', tolerance: 0.2,
      actual: () => { const t = relTrue(c.K) / 2; let lo = 1, hi = 400; for (let i = 0; i < 40; i++) { const m = Math.sqrt(lo * hi); if (relTrue(c.K * m) > t) lo = m; else hi = m; } return lo; },
      explain: a => 'The model: ' + fmt.fix(a, 2) + ' ×. Pure quantum noise falls as the square root of the dose, so halving it takes a factor of 4; electronic noise relative to the signal falls as 1 / dose, so the more of it there is, the nearer the answer comes to 2.' }) : null;
    if (pgN) wb.rail.appendChild(pgN);
    const own0 = own(); if (own0) wb.rail.appendChild(BL.ui.group('Your image', [BL.ui.number({ id: 'iq-nps-offset', label: 'Dark offset to subtract', value: c.offset, step: 1, decimals: 2, onChange: v => { c.offset = v; schedule(); } }), BL.ui.number({ id: 'iq-nps-pix', label: 'Pixel size if the file has none', value: S.mtf.pix, min: 0.005, max: 5, step: 0.005, unit: 'mm', decimals: 3, onChange: v => { S.mtf.pix = v; schedule(); } })]));
    wb.rail.appendChild(privacyGroup());
    wb.toolbar.appendChild(main(BL.ui.button({ id: 'iq-nps-new', label: 'New noise', icon: NEW_ICON, kind: 'primary', onClick: () => { c.seed++; schedule(); } }), 'New noise'));
    const ob = ownButtons('nps', ['image'], 'Flat-field image for the NPS', 'An image of a uniform exposure with no object, corrected for dark offset and gain if your system does it (say which). Use a raw-linear image, not a processed one. The whole image (the central 1024 x 1024 pixels if it is larger) is tiled into ROIs. Phantom or QA images only.', () => sampleFlat(), r => { S.own.nps = r; show(); }, wb, () => { S.own.nps = null; show(); });
    // the flat field, the spectrum measured from it and, one press away, the same spectrum in two dimensions
    const flat = mkImage({ id: 'iq-nps', title: 'Flat field', short: 'Flat field', label: 'Flat field image', valueUnit: isCT ? 'HU' : '' });
    const two = mkImage({ id: 'iq-nps2', title: '2D spectrum, log scale', short: '2D', label: 'Noise power spectrum in two dimensions', unit: 'cycles/mm', valueUnit: 'log₁₀', wl: false });
    const tSd = BL.ui.tile({ id: 'iq-nps-sd', label: isCT ? 'Noise standard deviation' : 'Relative noise', unit: isCT ? 'HU' : '%' });
    const tInt = BL.ui.tile({ id: 'iq-nps-int', label: 'Variance from the NPS integral', unit: '', help: 'The integral of the NPS over the frequency plane must equal the variance of the pixel values (after detrending). If it does not, the normalisation is wrong.' });
    const tN = BL.ui.tile({ id: 'iq-nps-n', label: isCT ? 'Peak of the NPS' : 'NNPS at 1 cycle/mm', unit: isCT ? 'cycles/mm' : 'mm²' });
    const tQ = BL.ui.tile({ id: 'iq-nps-q', label: isCT ? 'ROIs averaged' : 'Quantum limit', unit: '' });
    wb.strip.set([tInt, tSd, tN, tQ], { lead: tInt });
    const chBox = h('div'), doseBox = h('div'), tab = BL.ui.table({ id: 'iq-nps-tab', caption: 'The numbers behind the noise power spectrum', columns: [{ key: 'k', label: 'Quantity' }, { key: 'v', label: 'Value', num: true }, { key: 'n', label: 'Note' }], rows: [] }), warn = h('div', { id: 'iq-nps-warn' });
    mkPanes(wb, [flat, { id: 'chart', title: 'Noise power spectrum', short: 'NPS', el: h('div', { class: 'iq-chart', id: 'iq-nps-chart' }, chBox) }, two], { layouts: ['single', 'two', 'four'], layout: 'two' });
    if (c.showDose && !isCT && !own0) wb.panels.appendChild(BL.ui.panel('Noise against dose', doseBox, { id: 'iq-nps-dosep' }));
    wb.panels.appendChild(BL.ui.panel('Numbers', tab, { id: 'iq-nps-tabp' }));
    wb.panels.appendChild(BL.ui.panel('Checks', warn, { id: 'iq-nps-checks', span: 'all' }));
    const ch = mkChart(chBox, LIT_CHART), dch = mkChart(doseBox, { aspect: 0.7, maxH: 300, minH: 200 });
    wb.trace({ chart: ch });
    ui.nps = {};
    ui.update = function () {
      const m = ui.nps, o = own();
      let img, cfg;
      if (o) { const im0 = ownImg(o, S.mtf.pix); img = im0.nx > 1024 || im0.ny > 1024 ? crop(im0, im0.nx / 2, im0.ny / 2, 1024) : { data: im0.data, nx: im0.nx, ny: im0.ny, pitch: im0.pitch }; cfg = null; m.own = true; }
      else { cfg = { mode: c.mode, K: c.K, alpha: c.alpha, sigma: c.sigma, elec: c.elec, eta: c.eta, pitch: c.pitch, corrected: c.corrected, kernel: c.kernel, mas: c.mas }; img = iq.flatField(cfg, { n: c.rsize > 256 ? 256 : 256, seed: c.seed }); m.own = false; }
      const nps = iq.nps(img, { roi: c.roi, detrend: c.detrend, taper: c.taper, axes: c.axes, offset: o ? c.offset : 0 });
      m.img = img; m.res = nps;
      BL.clear(warn);
      if (nps.error) { warn.appendChild(BL.ui.callout('warn', nps.error)); ch.set({ x: { label: 'f' }, y: {}, series: [], empty: nps.error }); return; }
      const lim = percentiles(img.data, 0.005, 0.995), mu = nps.mean; m.win = lim;
      const n = nps.n, lg = new Float32Array(n * n); let lmx = -Infinity, lmn = Infinity;
      for (let ky = 0; ky < n; ky++) for (let kx = 0; kx < n; kx++) { const v = Math.log10(Math.max(1e-30, nps.P[ky * n + kx])); const j = (ky + n / 2) % n, i = (kx + n / 2) % n; lg[j * n + i] = v; lmx = Math.max(lmx, v); }
      m.log = lg; m.logHi = lmx; m.logLo = lmx - 3.5;
      flat.say('A flat field' + (o ? ' (your image)' : '') + ' of ' + img.nx + ' by ' + img.ny + ' pixels: mean ' + sig(mu, 5) + ', standard deviation ' + sig(Math.sqrt(nps.variance), 4) + (isCT ? ' HU.' : '.'));
      flat.set({ image: { v: img.data, nx: img.nx, ny: img.ny, dx: nps.pitch, dy: nps.pitch }, W: Math.max(1e-9, lim[1] - lim[0]), L: (lim[0] + lim[1]) / 2 });
      two.say('The noise power spectrum in two dimensions on a logarithmic scale, with zero frequency at the centre.');
      two.set({ image: { v: lg, nx: n, ny: n, dx: nps.df, dy: nps.df, x0: -n / 2 * nps.df, y0: -n / 2 * nps.df }, min: m.logLo, max: m.logHi });
      const nn = nps.nnps;
      const fN = 1 / (2 * nps.pitch), series = [];
      const useP = (arr, scale) => arr.map((v, i) => [nps.f[i], v * scale]);
      const unit = isCT ? 'HU² mm²' : o ? 'value² mm²' : 'counts² mm²';
      series.push({ name: 'Radial average', color: LIT[0], pts: useP(nps.radial, 1), width: 2, band: nps.radial.map((v, i) => [nps.f[i], v * (1 - nps.rel[i]), v * (1 + nps.rel[i])]) });
      series.push({ name: c.axes ? 'On the u axis' : 'Along u', color: LIT[2], pts: useP(nps.u, 1), width: 1.2 });
      series.push({ name: c.axes ? 'On the v axis' : 'Along v', color: LIT[3], pts: useP(nps.v, 1), width: 1.2, dash: [3, 3] });
      if (cfg) { const tr = iq.npsSummary(iq.npsTrue2D(cfg, nps.n), nps.n, nps.pitch, { axes: c.axes }); series.push({ name: 'True, radial', color: LIT[1], dash: [6, 4], pts: tr.f.map((f, i) => [f, tr.radial[i]]), width: 1.5 }); }
      ch.set({ x: { label: 'Spatial frequency', name: 'f', unit: 'cycles/mm', min: 0, max: fN }, y: { label: 'Noise power spectrum (' + unit + ')', min: 0 }, series: series, legendAlways: true, label: 'Noise power spectrum, radial average with its uncertainty band and the two axis slices' });
      // tiles
      const sdv = Math.sqrt(nps.variance);
      tSd.update(isCT ? { value: sdv, sub: iq.KERNELS[c.kernel] ? iq.KERNELS[c.kernel].name : '' } : { value: mu ? 100 * sdv / mu : NaN, sub: cfg ? 'quantum limit ' + sig(100 / Math.sqrt(iq.quanta(cfg)), 3) + '%' : 'sd ' + sig(sdv, 4) + ' of mean ' + sig(mu, 5) });
      if (!isCT && !o && c.corrected && c.sigma <= 0.0601 && mu) { const rel = 100 * sdv / mu;
        // iq-noise-budget: the dose set-up starts at about 2.0 % relative noise at 2.5 µGy, so the goal (1.5 %) is not met by it. Progress is
        // the share of the way from that noise to 1.5 % (0 at the start; it was 1.5 / noise, 73 % at the start). The steps tick for a
        // detector change, for 1.5 % reached, and for 1.5 % reached below the starting air kerma.
        if (missionOn('iq-noise-budget')) {
          const R0 = startNoise();
          const part = (R0.rel - rel) / (R0.rel - 1.5);   // a fiftieth of the way or less is no movement (a slider re-entered at its rounded value moves the air kerma by 0.4 %)
          mprog('iq-noise-budget', part < 0.02 ? 0 : part, 'Relative noise ' + fmt.fix(rel, 2) + ' % at ' + fmt.fix(c.K, 2) + ' µGy');
          if (c.eta > R0.c.eta + 1e-9 || c.elec < R0.c.elec - 1e-9) mstep('iq-noise-budget', 0);
          if (rel <= 1.5) mstep('iq-noise-budget', 1);
          if (rel <= 1.5 && c.K < R0.c.K - 1e-9) mstep('iq-noise-budget', 2);
        }
        if (rel <= 1.5) mdone('iq-noise-budget', { stars: c.K <= 2.55 ? 3 : c.K <= 4.05 ? 2 : 1, value: +rel.toFixed(2), unit: '% noise', note: 'Air kerma ' + fmt.fix(c.K, 2) + ' µGy, efficiency ' + fmt.fix(c.eta, 2) + ', electronic noise ' + c.elec }); }
      tInt.update({ value: nps.integral, sub: 'pixel variance ' + sig(nps.variance, 4), state: Math.abs(nps.integral / nps.variance - 1) < 0.01 ? 'good' : 'bad' });
      if (isCT) { let k = 0; for (let i = 1; i < nps.radial.length; i++) if (nps.radial[i] > nps.radial[k]) k = i; tN.update({ value: nps.f[k], sub: 'Nyquist ' + sig(fN, 3) }); tQ.update({ value: nps.M, sub: 'regions of ' + nps.n + ' x ' + nps.n }); }
      else { const nv = iq.interp(nps.f, nn, 1); tN.update({ value: nv, sub: 'NNPS = NPS / mean²' }); tQ.update(cfg ? { value: iq.quanta(cfg), unit: 'quanta/pixel', sub: 'mean ' + sig(mu, 5) } : { value: mu, unit: '(mean)', sub: 'sd ' + sig(sdv, 4) }); }
      tab.setRows([{ k: 'Mean value', v: sig(mu, 5), n: 'of the whole image' }, { k: 'ROIs', v: nps.M, n: nps.n + ' x ' + nps.n + ' pixels, spacing ' + sig(nps.df, 3) + ' cycles/mm' }, { k: 'Frequency step', v: sig(nps.df, 3), n: 'cycles/mm: 1 / (ROI size x pixel pitch)' }, { k: 'Lines along u and v', v: c.axes ? 'the axes' : '1 to 3', n: c.axes ? 'the axis lines themselves' : 'lines from the axis, averaged' }, { k: 'Variance (pixels)', v: sig(nps.variance, 5), n: 'after removing the ' + ['mean', 'plane', 'quadratic surface'][c.detrend] }, { k: 'NPS integral', v: sig(nps.integral, 5), n: 'sum of NPS du dv' }, { k: 'Relative error of one radial bin', v: sig(100 * nps.rel[Math.floor(nps.rel.length / 2)], 2) + '%', n: 'one standard error, independent ROIs, a mid-range bin' }]);
      if (c.mode === 'xray' && !c.corrected && !o) warn.appendChild(BL.ui.callout('warn', 'The flat field is not corrected: shading and gain stripes are in the image. With only the mean removed they swamp the low-frequency bins; remove a quadratic surface, and leave the axis lines out so the stripes do not enter the radial and axis averages. Tick "Include the axis lines" to see the stripe power.', { title: 'Fixed pattern present' }));
      if (o) {
        const im0 = ownImg(o, S.mtf.pix);
        warn.appendChild(h('ul', { class: 'prose' }, [h('li', { text: 'Pixel size ' + sig(nps.pitch, 4) + ' mm' + (im0.hasSpacing ? ' (read from the file).' : ' (typed by you: the file has none).') }), h('li', { text: 'Pixel values are taken as linear in exposure with the dark offset you entered (' + sig(c.offset, 4) + ') subtracted: the NNPS divides by the square of the mean after that.' }), h('li', { text: 'The exposure is taken as uniform: shading is removed only up to the polynomial you choose, and an anti-scatter grid, heel effect or object will add power.' }), h('li', { text: (img.nx < im0.nx || img.ny < im0.ny ? 'The central ' + img.nx + ' x ' + img.ny + ' pixels of the image (' + im0.nx + ' x ' + im0.ny + ')' : 'The whole image (' + im0.nx + ' x ' + im0.ny + ')') + ' is tiled; the uncertainty band assumes independent ROIs.' })]));
        if (mu / sdv < 5) warn.appendChild(BL.ui.callout('warn', 'The mean is only ' + sig(mu / sdv, 3) + ' times the noise: check the dark offset and that this is a flat field, not a processed image.'));
        if (nps.integral / nps.variance < 0.99 || nps.integral / nps.variance > 1.01) warn.appendChild(BL.ui.callout('bad', 'The NPS integral does not equal the variance.'));
        warn.appendChild(h('div', { class: 'row' }, BL.ui.badge('Your image: ' + im0.name, 'accent'), ob.clear));
        warn.appendChild(BL.ui.callout('note', 'Compare the shape with the model: white noise is flat, a blurred detector falls with frequency, and a spike on an axis is a stripe or line pattern.', { title: 'What to look for' }));
      }
      // dose series
      if (c.showDose && dch && cfg && !isCT) {
        const doses = [0.1, 0.25, 0.6, 1.5, 4, 10, 25, 60], meas = [], lim1 = [], real = [];
        for (const K of doses) { const cf = Object.assign({}, cfg, { K: K }), f = iq.flatField(cf, { n: 128, seed: c.seed + 7 }); let s = 0, s2 = 0; for (const v of f.data) { s += v; s2 += v * v; } const mm = s / f.data.length, sd = Math.sqrt(s2 / f.data.length - mm * mm); meas.push([K, 100 * sd / mm]); lim1.push([K, 100 / Math.sqrt(iq.quanta(cf))]); }
        dch.set({ x: { label: 'Air kerma', unit: 'µGy', log: true, min: 0.1, max: 60 }, y: { label: 'Relative noise (pixel standard deviation)', unit: '%', log: true }, series: [{ name: 'Measured on a 128 x 128 image', color: COL[0], pts: meas, markers: true, width: 1.5 }, { name: 'Quantum limit, 1/√(η q K p²)', color: COL[1], dash: [6, 4], pts: lim1, width: 1.5 }], legendAlways: true, label: 'Relative noise against dose' });
      }
    };
    ob.sync();
  }

  // =================================================================== tab 3: DQE
  function tabDQE(wb) {
    const c = S.dqe;
    wb.rail.appendChild(BL.ui.group('Beam quality (tube model)', [
      slider('iq-dqe-kvp', 'Tube voltage', c, 'kvp', 50, 150, 5, 'kV', { ui: { decimals: 0 } }),
      slider('iq-dqe-al', 'Added aluminium', c, 'al', 0, 30, 0.5, 'mm', { ui: { decimals: 1 } }),
      slider('iq-dqe-K', 'Air kerma at the detector', c, 'K', 0.05, 100, null, 'µGy', { log: true, decimals: 2 })]));
    wb.rail.appendChild(BL.ui.group('Detector', [
      slider('iq-dqe-eta', 'Quantum efficiency', c, 'eta', 0.2, 1, 0.05, '', { ui: { decimals: 2 } }),
      slider('iq-dqe-alpha', 'Noise blur (0 white, 1 as the signal)', c, 'alpha', 0, 1, 0.1, '', { ui: { decimals: 1 } }),
      slider('iq-dqe-sigma', 'Signal blur, sd', c, 'sigma', 0, 0.3, 0.005, 'mm', { ui: { decimals: 3 } }),
      slider('iq-dqe-pitch', 'Pixel pitch', c, 'pitch', 0.05, 0.3, 0.01, 'mm', { ui: { decimals: 2 } }),
      slider('iq-dqe-elec', 'Electronic noise (quanta, rms)', c, 'elec', 0, 60, 1, '', { ui: { decimals: 0 } })]));
    wb.toolbar.appendChild(main(BL.ui.button({ id: 'iq-dqe-new', label: 'New noise', icon: NEW_ICON, kind: 'primary', onClick: () => { c.seed++; schedule(); } }), 'New noise'));
    const tq = BL.ui.tile({ id: 'iq-dqe-q', label: 'Photons per kerma, q', unit: '/(mm² µGy)' });
    const tqk = BL.ui.tile({ id: 'iq-dqe-qk', label: 'Fluence, q K', unit: 'photons/mm²' });
    const t1 = BL.ui.tile({ id: 'iq-dqe-d1', label: 'DQE at 1 cycle/mm', unit: '' }), t2 = BL.ui.tile({ id: 'iq-dqe-d2', label: 'DQE at 2 cycles/mm', unit: '' });
    wb.strip.set([t1, t2, tq, tqk], { lead: t1 });
    const chBox = h('div', { class: 'iq-full' }), doseBox = h('div'), tab = BL.ui.table({ id: 'iq-dqe-tab', caption: 'The beam and the numbers behind the DQE', columns: [{ key: 'k', label: 'Quantity' }, { key: 'v', label: 'Value', num: true }, { key: 'n', label: 'Note' }], rows: [] });
    wb.stage.appendChild(chBox);
    wb.panels.appendChild(BL.ui.panel('DQE against dose', doseBox, { id: 'iq-dqe-dose' }));
    wb.panels.appendChild(BL.ui.panel('The beam and the numbers', tab, { id: 'iq-dqe-tabp' }));
    wb.panels.appendChild(BL.ui.panel('Reading it', h('div', { class: 'prose' }, [h('p', { text: 'The measured points have a one-standard-error band from the number of ROIs and frequency samples: they scatter about the line by roughly that much. At low dose the electronic noise term e²/N grows and the DQE falls at every frequency, most at high frequency where the signal is weakest. With noise blurred like the signal (alpha 1) and no electronic noise the DQE is flat, equal to the quantum efficiency.' })]), { id: 'iq-dqe-read' }));
    const ch = mkChart(chBox, { screen: true, fill: true, aspect: 0.6, minH: 200, maxH: 760 }), dch = mkChart(doseBox, { aspect: 0.7, maxH: 300, minH: 200 });
    wb.trace({ chart: ch });
    ui.dqe = { key: '', mtf: null };
    ui.update = function () {
      const m = ui.dqe, fl = iq.fluence({ kvp: c.kvp, al: c.al }), qK = fl.q * c.K;
      const cfg = { pitch: c.pitch, fill: 1, sigma: c.sigma, alpha: c.alpha, eta: c.eta, q: fl.q, K: c.K, elec: c.elec, mode: 'xray', corrected: true };
      const sys = { pitch: c.pitch, fill: 1, sigma: c.sigma }, key = JSON.stringify(sys);
      if (m.key !== key) { m.mtf = iq.lineMTF(iq.lineImage(sys, { kind: 'edge', angle: 3, noise: 0.002, seed: 12 }), { kind: 'edge', os: 4, window: 'hann', half: 3 }); m.key = key; }
      const img = iq.flatField(cfg, { n: 256, seed: c.seed }), nps = iq.nps(img, { roi: 64, step: 32, detrend: 2 });
      const dq = iq.dqe(m.mtf, nps, qK, 'u');
      const trN = iq.npsSummary(iq.npsTrue2D(cfg, 64), 64, c.pitch, {}).u, N = iq.quanta(cfg), trueD = nps.f.map((f, i) => { const t = iq.trueMTF(sys, f, 0); return [f, t * t / (qK * trN[i] / (N * N))]; });
      ch.set({ x: { label: 'Spatial frequency', unit: 'cycles/mm', min: 0, max: 1 / (2 * c.pitch) }, y: { label: 'DQE', min: 0, max: 1 }, series: [{ name: 'Measured: MTF² / (q K NNPS)', color: LIT[0], pts: dq.f.map((f, i) => [f, dq.dqe[i]]), markers: true, width: 1.5, band: dq.f.map((f, i) => [f, dq.dqe[i] * (1 - Math.min(0.9, nps.rel[i] * 2)), dq.dqe[i] * (1 + nps.rel[i] * 2)]) }, { name: 'True value of the model', color: LIT[1], dash: [6, 4], pts: trueD, width: 1.5 }], legendAlways: true, label: 'DQE against spatial frequency, measured and true' });
      const at = (f0) => { let s = 0, k = 0; for (let i = 0; i < dq.f.length; i++) if (Math.abs(dq.f[i] - f0) <= 1.5 * nps.df) { s += dq.dqe[i]; k++; } return k ? s / k : NaN; };
      const atT = f0 => { let s = 0, k = 0; for (let i = 0; i < trueD.length; i++) if (Math.abs(trueD[i][0] - f0) <= 1.5 * nps.df) { s += trueD[i][1]; k++; } return k ? s / k : NaN; };
      tq.update({ value: fl.q, sub: isFinite(fl.hvl1) ? 'tube model, HVL ' + sig(fl.hvl1, 3) + ' mm Al' : '', format: x => fmt.sig(x, 4) });
      tqk.update({ value: qK, sub: 'at an air kerma of ' + sig(c.K, 3) + ' µGy' });
      t1.update({ value: at(1), sub: 'true ' + sig(atT(1), 3) + ', average of three bins' }); t2.update({ value: at(2), sub: 'true ' + sig(atT(2), 3) });
      // DQE against dose (true curves; measured at the chosen dose is in the main plot)
      const ser = [], doses = [c.K / 10, c.K, c.K * 10];
      doses.forEach((K, i) => { const pts = []; for (let q = 0; q <= 40; q++) { const f = (1 / (2 * c.pitch)) * q / 40; pts.push([f, iq.dqeTrue(Object.assign({}, cfg, { K: K }), f)]); } ser.push({ name: 'K = ' + sig(K, 3) + ' µGy', color: COL[i], pts: pts, dash: i === 1 ? undefined : [5, 4], width: 1.8 }); });
      dch.set({ x: { label: 'Spatial frequency', unit: 'cycles/mm', min: 0, max: 1 / (2 * c.pitch) }, y: { label: 'DQE (true)', min: 0, max: 1 }, series: ser, legendAlways: true, label: 'True DQE at three doses' });
      tab.setRows([{ k: 'Quanta absorbed per pixel, N', v: sig(N, 4), n: 'η q K p²' }, { k: 'Quantum noise (relative)', v: sig(100 / Math.sqrt(N), 3) + '%', n: 'one pixel, before any blur' }, { k: 'Electronic noise / quantum noise', v: sig(c.elec / Math.sqrt(N), 3), n: 'above about 0.5 the electronics matter' }, { k: 'Mean photon energy', v: sig(fl.meanE, 3) + ' keV', n: 'tube model, ' + c.kvp + ' kV, 2.5 mm Al inherent + ' + c.al + ' mm added' }, { k: 'First HVL', v: sig(fl.hvl1, 3) + ' mm Al', n: 'from the same spectrum' }, { k: 'MTF50 (edge method)', v: sig(m.mtf.mtf50, 3) + ' cycles/mm', n: 'the MTF used above' }]);
    };
  }

  // =================================================================== tab 4: contrast and detectability
  function nzOf(c) { return iq.detNoise({ pitch: 0.125, eta: 0.7, q: 30000, K: c.K, corr: c.corr, sigma: c.sigma, fill: 1, elec: c.elec }); }
  function tabCD(wb) {
    const c = S.cd, own = () => S.own.cd;
    const sD = slider('iq-cd-d', 'Disc diameter', c, 'd', 0.5, 6, 0.25, 'mm', { ui: { decimals: 2 } }), sC = slider('iq-cd-C', 'Contrast', c, 'C', 0.1, 10, null, '%', { log: true, decimals: 2 });
    wb.rail.appendChild(BL.ui.group('Dose and noise', [
      slider('iq-cd-K', 'Air kerma at the detector', c, 'K', 0.1, 100, null, 'µGy', { log: true, decimals: 2 }),
      slider('iq-cd-corr', 'Noise correlation length', c, 'corr', 0, 6, 0.5, 'px', { ui: { decimals: 1 }, help: 'A Gaussian smoothing of the quantum noise with its low-frequency power unchanged (so the pixel noise falls). 0: white.' }),
      slider('iq-cd-elec', 'Electronic noise (share of quantum)', c, 'elec', 0, 1, 0.05, '', { ui: { decimals: 2 } }),
      slider('iq-cd-sigma', 'Signal blur, sd', c, 'sigma', 0, 0.3, 0.005, 'mm', { ui: { decimals: 3 } })]));
    wb.rail.appendChild(BL.ui.group('The object to analyse', [
      sD, sC,
      slider('iq-cd-crit', 'Detection criterion, d′', c, 'crit', 1, 4, 0.25, '', { ui: { decimals: 2 }, help: 'The d-prime the NPW observer must reach for a cell to count as seen in the phantom picture and the threshold curve. d′ = 1.5 corresponds to about 86% correct in a two-alternative choice; d′ = 2 to about 92%.' }),
      toggle('iq-cd-show', 'Mark what the NPW observer sees', c, 'show')]));
    const pgC = !own() ? predictGroup({ id: 'iq-pr-rose', title: 'Predict first', prompt: 'Double the diameter of the disc at the same contrast and dose. By what factor does the Rose signal to noise ratio change?', unit: '×', tolerance: 0.15,
      actual: () => { const nz = nzOf(c), C = c.C / 100; return iq.roseSNR(C, c.d * 2, nz) / iq.roseSNR(C, c.d, nz); },
      explain: a => 'The model: ' + fmt.fix(a, 2) + ' ×. The disc has four times the area, so it holds four times the detected quanta, and the signal to noise ratio goes as the square root of the number of quanta: it rises as the diameter, a factor of 2, not 4.' }) : null;
    if (pgC) wb.rail.appendChild(pgC);
    const posFld = {};
    const posNum = (k, id, label) => (posFld[k] = BL.ui.number({ id: id, label: label, value: c[k], min: -1, max: 20000, step: 1, unit: 'px', decimals: 0, onChange: v => { c[k] = v; schedule(); } }));
    const ownGroup = own() ? BL.ui.group('Regions on your image', [seg('iq-cd-mode', 'Click on the image to place', c, 'mode', [['sig', 'Object'], ['bg', 'Background']]), BL.ui.number({ id: 'iq-cd-rad', label: 'Radius', value: c.rad, min: 2, max: 200, step: 2, unit: 'px', decimals: 0, onChange: v => { c.rad = v; schedule(); } }),
      // the same four numbers as a click sets, typed (a keyboard way to place the regions); -1 means not placed
      posNum('sx', 'iq-cd-sx', 'Object, x from the left'), posNum('sy', 'iq-cd-sy', 'Object, y from the top'), posNum('bx', 'iq-cd-bx', 'Background, x from the left'), posNum('by', 'iq-cd-by', 'Background, y from the top'),
      h('p', { class: 'ui-hint', text: 'Click the image to place the region of the mode chosen above, or type its position here. A value of -1 means the region is not placed yet.' })]) : null;
    if (ownGroup) wb.rail.appendChild(ownGroup);
    wb.rail.appendChild(privacyGroup());
    wb.toolbar.appendChild(BL.ui.button({ id: 'iq-cd-new', label: 'New noise', icon: NEW_ICON, kind: 'quiet', size: 'small', onClick: () => { c.seed++; schedule(); } }));
    const cho = BL.ui.button({ id: 'iq-cd-cho', label: 'Run observers', icon: 'play', kind: 'primary', onClick: () => { ui.cd.obs = null; wb.run('Observers', () => { runObs(); const o = ui.cd.obs; wb.busy(false, { say: 'Observers done. The non-prewhitening observer is right in ' + sig(100 * o.npw, 3) + ' per cent of the pairs, the channelised observer in ' + sig(100 * o.cho, 3) + ' per cent.' }); return true; }); } });
    wb.toolbar.insertBefore(main(cho, 'Observers'), wb.toolbar.firstChild);
    const ob = ownButtons('cd', ['image'], 'Contrast-detail or uniformity image', 'An image with an object and a flat background (a contrast-detail or low-contrast phantom) or a uniform exposure. Click the image to put the object and background regions. Phantom or QA images only.', () => { const nz = nzOf(S.cd), im = iq.cdImage(nz, { seed: 31 }); return { kind: 'image', name: 'Synthetic contrast-detail phantom (sample)', width: im.nx, height: im.ny, data: im.data, spacing: [0.125, 0.125], meta: { synthetic: true }, fromSample: true }; }, r => { S.own.cd = r; c.sx = c.sy = c.bx = c.by = -1; show(); }, wb, () => { S.own.cd = null; show(); });
    // the cell that is analysed, taken from the picture or from the arrow keys on it
    const pick = (col, row) => { c.d = iq.CD.diam[col]; c.C = 100 * iq.CD.contrast[7 - row]; ui.cd.obs = null; sD.set(c.d, false); sC.set(c.C, false); schedule(); };
    const cellNow = () => ({ col: iq.CD.diam.reduce((b, v, i) => (Math.abs(v - c.d) < Math.abs(iq.CD.diam[b] - c.d) ? i : b), 0), row: 7 - iq.CD.contrast.reduce((b, v, i) => (Math.abs(Math.log(100 * v / c.C)) < Math.abs(Math.log(100 * iq.CD.contrast[b] / c.C)) ? i : b), 0) });
    const st = mkStage(wb, 'iq-cd-cv', 'Contrast-detail phantom', { aspect: 0.9, world: { x0: 0, x1: 512, y0: 0, y1: 512 }, zoom: true,
      // room for the two scales in the size of lettering chosen: the phantom takes what is left
      pad: { get l() { return own() ? 4 : BL.ui.px(58); }, get t() { return own() ? 4 : BL.ui.px(34); }, r: 6, b: 6 },
      keys: own() ? '' : 'The arrow keys choose the disc to analyse.',
      onKey: ev => {
        const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.key];
        if (!k || own() || ev.ctrlKey || ev.altKey || ev.metaKey) return false;
        const q = cellNow(); pick(Math.max(0, Math.min(7, q.col + k[0])), Math.max(0, Math.min(7, q.row + k[1]))); return true;
      },
      draw: (ctx, s) => drawCD(ctx, s),
      onPointer: (kind, w) => {
        if (kind !== 'down') return false; const m = ui.cd; if (!m.img) return false;
        if (own()) { const px = w[0] * 1, py = w[1] * 1; if (c.mode === 'sig') { c.sx = px; c.sy = py; } else { c.bx = px; c.by = py; } for (const k of ['sx', 'sy', 'bx', 'by']) { const f = posFld[k]; if (f && f.set) { try { f.set(Math.round(c[k]), false); } catch (e) { /* the field is gone */ } } } schedule(); return true; }
        const col = Math.floor(w[0] / iq.CD.cell), row = Math.floor(w[1] / iq.CD.cell);
        if (col < 0 || col >= 8 || row < 0 || row >= 8) return false;
        pick(col, row); return true;
      } });
    for (const b of st.tools('iq-cd')) wb.toolbar.appendChild(b);
    const tcnr = BL.ui.tile({ id: 'iq-cd-cnr', label: 'Pixel CNR', unit: '', help: 'Contrast divided by the noise standard deviation of one pixel. It ignores the size of the object and the noise correlation.' });
    const trose = BL.ui.tile({ id: 'iq-cd-rose', label: 'Rose SNR', unit: '', help: 'Contrast times the square root of the quanta detected in the object: an ideal observer with white noise.' });
    const tnpw = BL.ui.tile({ id: 'iq-cd-npw', label: 'd′ NPW', unit: '' }), tpw = BL.ui.tile({ id: 'iq-cd-pw', label: 'd′ PW', unit: '' }), tcho = BL.ui.tile({ id: 'iq-cd-chot', label: 'd′ Hotelling', unit: '' }), tpc = BL.ui.tile({ id: 'iq-cd-pc', label: 'Two-image test: percent correct (NPW)', unit: '%', help: 'The observers read 200 + 200 fresh images. The channelised Hotelling observer (CHO) is trained on 100 pairs, and its d′ comes from its AUC. The prewhitening d′ is the most any observer can do.' });
    wb.strip.set([trose, tcnr, tnpw, tpw, tcho, tpc], { lead: trose });
    const thrBox = h('div'), humBox = h('div', { class: 'iq-human', id: 'iq-human-box' }), ownBox = h('div', { id: 'iq-cd-own' });
    wb.panels.appendChild(BL.ui.panel('Threshold contrast against diameter', thrBox, { id: 'iq-cd-thr' }));
    wb.panels.appendChild(BL.ui.panel('Take the two-image test', humBox, { id: 'iq-cd-hum' }));
    if (own()) wb.panels.appendChild(BL.ui.panel('Your regions', ownBox, { id: 'iq-cd-ownp', span: 'all' }));
    const tc = mkChart(thrBox, { aspect: 0.7, maxH: 320, minH: 220 });
    wb.trace({ chart: tc });
    ui.cd = { img: null, obs: null, nz: null, hum: null };
    buildHuman(humBox);
    function runObs() {
      const m = ui.cd, nz = m.nz; if (!nz) return;
      const C = c.C / 100, a = iq.observer(c.d, C, nz, { observer: 'npw', nTest: 200, seed: 3 }), b = iq.observer(c.d, C, nz, { observer: 'cho', nTrain: 100, nTest: 200, seed: 4 });
      m.obs = { npw: a.auc, cho: b.auc, dcho: Math.SQRT2 * iq.PhiInv(Math.min(0.999, Math.max(0.001, b.auc))) }; ui.update();
    }
    function drawCD(ctx, s) {
      const m = ui.cd; if (!m.img) return; const im = m.img;
      if (own()) {
        const [lo, hi] = m.win; drawGray(s, im, lo, hi, 0, 0, 1);
        for (const [x, y, col, tx] of [[c.sx, c.sy, '--ss3', 'object'], [c.bx, c.by, '--ss2', 'background']]) if (x >= 0) { const p = s.toScreen(x, y), r = s.len(c.rad); ctx.save(); ctx.strokeStyle = BL.css(col); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p[0], p[1], Math.max(3, r), 0, 6.2832); ctx.stroke(); ctx.restore(); s.text(tx, p[0] + r + 4, p[1], { size: 12, color: BL.css(col), halo: true }); }
        return;
      }
      const mu = 1, sd = m.nz.sd0, lo = mu - 3.5 * sd, hi = mu + 3.5 * sd;
      drawGray(s, im, lo, hi, 0, 0, 1);
      const cl = iq.CD.cell;
      ctx.save(); ctx.strokeStyle = BL.css('--screen-line'); ctx.lineWidth = 1;
      for (let i = 0; i <= 8; i++) { const a = s.toScreen(i * cl, 0), b = s.toScreen(i * cl, 8 * cl), a2 = s.toScreen(0, i * cl), b2 = s.toScreen(8 * cl, i * cl); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.moveTo(a2[0], a2[1]); ctx.lineTo(b2[0], b2[1]); ctx.stroke(); }
      ctx.restore();
      // the scales: contrast down the left, diameter along the top (each value while there is room for it)
      const lt = { size: 12, color: BL.css('--screen-ink'), halo: false, mono: true }, wide = s.textWidth('0.75', lt) + 4 < s.len(cl), tall = BL.ui.px(13) < s.len(cl);
      for (let k = 0; k < 8; k++) {
        const p = s.toScreen(k * cl + cl / 2, 0); p[1] -= 5; if (wide || k % 2 === 0) s.text(fmt.sig(iq.CD.diam[k], 2), p[0], p[1], Object.assign({ align: 'center' }, lt));
        const q = s.toScreen(0, k * cl + cl / 2); q[0] -= 6; if (tall || k % 2 === 0) s.text(fmt.sig(100 * iq.CD.contrast[7 - k], 2) + '%', q[0], q[1], Object.assign({ align: 'right', baseline: 'middle' }, lt));
      }
      const t1 = s.toScreen(256, 0); s.text('Diameter (mm)', t1[0], t1[1] - 5 - BL.ui.px(16), { size: 12, align: 'center', color: BL.css('--screen-dim'), halo: false });
      const t2 = s.toScreen(0, 0); s.text('Contrast', t2[0] - 6, t2[1] - 5, { size: 12, align: 'right', color: BL.css('--screen-dim'), halo: false });
      if (c.show && m.dper) for (let col = 0; col < 8; col++) for (let row = 0; row < 8; row++) {
        const dd = m.dper[col] * iq.CD.contrast[7 - row], p = s.toScreen(col * cl + 7, row * cl + 7), seen = dd >= c.crit;
        ctx.save(); ctx.strokeStyle = BL.css(seen ? '--ss3' : '--ss2'); ctx.lineWidth = 1.5; ctx.beginPath();
        if (seen) ctx.arc(p[0], p[1], 4, 0, 6.2832); else { ctx.moveTo(p[0] - 3.5, p[1] - 3.5); ctx.lineTo(p[0] + 3.5, p[1] + 3.5); ctx.moveTo(p[0] + 3.5, p[1] - 3.5); ctx.lineTo(p[0] - 3.5, p[1] + 3.5); }
        ctx.stroke(); ctx.restore();
      }
      const ci = iq.CD.diam.indexOf(c.d), ri = iq.CD.contrast.findIndex(v => Math.abs(100 * v - c.C) / c.C < 0.02);
      if (ci >= 0 && ri >= 0) { const a = s.toScreen(ci * cl, (7 - ri) * cl), b = s.toScreen((ci + 1) * cl, (8 - ri) * cl); ctx.save(); ctx.strokeStyle = BL.css('--screen-accent'); ctx.lineWidth = 2; ctx.strokeRect(a[0], a[1], b[0] - a[0], b[1] - a[1]); ctx.restore(); }
    }
    ui.update = function () {
      const m = ui.cd, nz = nzOf(c); m.nz = nz;
      const C = c.C / 100, det = iq.detect(c.d, C, nz, 64);
      if (own()) {
        const im0 = ownImg(own(), 0.125), im = { data: im0.data, nx: im0.nx, ny: im0.ny, pitch: im0.pitch };
        m.img = im; m.win = percentiles(im.data, 0.01, 0.99);
        if (m.wd !== 'own' + im.nx + 'x' + im.ny) { m.wd = 'own' + im.nx + 'x' + im.ny; st.setWorld({ x0: -0.5, x1: im.nx - 0.5, y0: -0.5, y1: im.ny - 0.5 }); }
        BL.clear(ownBox);
        if (c.sx >= 0 && c.bx >= 0) {
          const s1 = iq.roiStats(im, c.sx, c.sy, c.rad), s2 = iq.roiStats(im, c.bx, c.by, c.rad), cn = iq.cnr(s1, s2), u = iq.uniformity(im, c.rad);
          tcnr.update({ value: cn, sub: 'object ' + sig(s1.mean, 4) + ' vs background ' + sig(s2.mean, 4) }); trose.update({ value: null }); tnpw.update({ value: null }); tpw.update({ value: null }); tcho.update({ value: null }); tpc.update({ value: null });
          ownBox.appendChild(BL.ui.table({ id: 'iq-cd-ownt', caption: 'The two regions on your image', columns: [{ key: 'k', label: 'Region' }, { key: 'm', label: 'Mean', num: true }, { key: 's', label: 'Standard deviation', num: true }, { key: 'n', label: 'Pixels', num: true }], rows: [{ k: 'Object', m: sig(s1.mean, 5), s: sig(s1.sd, 4), n: s1.n }, { k: 'Background', m: sig(s2.mean, 5), s: sig(s2.sd, 4), n: s2.n }] }));
          ownBox.appendChild(h('p', { class: 'prose', text: 'CNR = |object − background| / sd of the background = ' + sig(cn, 4) + '. Contrast = (object − background) / background = ' + sig(100 * (s1.mean - s2.mean) / s2.mean, 3) + '%. This is the ratio for single pixels. The Rose threshold of about 5 is for the whole object: this ratio times the square root of the number of pixels in the object. The noise here is taken as white. If it is correlated, the visibility of large objects is worse than the CNR suggests.' }));
          ownBox.appendChild(BL.ui.table({ id: 'iq-cd-unif', caption: 'Uniformity of your image', columns: [{ key: 'k', label: 'Uniformity ROI' }, { key: 'm', label: 'Mean', num: true }, { key: 'd', label: 'From the centre', num: true }], rows: u.rois.map((r, i) => ({ k: ['Centre', 'Upper left', 'Upper right', 'Lower left', 'Lower right'][i], m: sig(r.mean, 5), d: i ? sig(100 * (r.mean - u.centre) / u.centre, 3) + '%' : '' })) }));
          ownBox.appendChild(h('p', { class: 'prose', text: 'Largest departure of the four outer ROIs from the centre: ' + sig(100 * u.maxDev, 3) + '%. Assumes a flat exposure over the whole image; compare it with the tolerance in your own acceptance procedure.' }));
        } else { for (const t of [tcnr, trose, tnpw, tpw, tcho, tpc]) t.update({ value: null }); ownBox.appendChild(h('p', { class: 'prose', text: 'Click on the image to place the object region, then switch to Background and click again. Pixel size ' + sig(im.pitch, 3) + ' mm' + (im0.hasSpacing ? '' : ' (assumed, the file has none)') + '. Values are taken as linear.' })); }
        ownBox.appendChild(h('div', { class: 'row' }, BL.ui.badge('Your image: ' + im0.name, 'accent'), ob.clear));
        tc.set({ x: { label: 'Diameter' }, y: {}, series: [], empty: 'The threshold curve is for the model phantom.' });
        return;
      }
      if (m.wd !== 'cd') { m.wd = 'cd'; st.setWorld({ x0: 0, x1: 512, y0: 0, y1: 512 }); }
      if (!m.img || m.img.nx !== 512 || m.sig !== [c.K, c.corr, c.elec, c.sigma, c.seed].join()) { m.img = iq.cdImage(nz, { seed: c.seed }); m.sig = [c.K, c.corr, c.elec, c.sigma, c.seed].join(); m.obs = null; }
      // d' for every diameter at unit contrast (d' is proportional to contrast)
      m.dper = iq.CD.diam.map(d => iq.detect(d, 1, nz, 64).npw);
      relabel(st, 'Contrast-detail phantom: eight diameters by eight contrasts of discs in noise. The disc analysed is ' + sig(c.d, 3) + ' mm across at a contrast of ' + sig(c.C, 3) + ' per cent.');
      tcnr.update({ value: det.cnr, sub: 'pixel noise ' + sig(100 * nz.sd0, 3) + '%' }); trose.update({ value: det.rose, sub: 'Rose threshold about 5', state: det.rose >= 5 ? 'good' : 'warn', stateLabel: det.rose >= 5 ? 'Above' : 'Below' });
      tnpw.update({ value: det.npw, sub: 'matches the disc' }); tpw.update({ value: det.pw, sub: 'prewhitening, ideal' });
      tcho.update(m.obs ? { value: m.obs.dcho, sub: 'channelised, simulated' } : { value: null, sub: 'press Run observers' });
      tpc.update({ value: 100 * iq.pc2afc(det.npw), sub: m.obs ? 'simulated NPW ' + sig(100 * m.obs.npw, 3) + '%, CHO ' + sig(100 * m.obs.cho, 3) + '%' : 'predicted by Φ(d′/√2)' });
      // threshold curves
      const rose = [], npw = [], pw = [], ds = []; for (let i = 0; i < 24; i++) ds.push(0.5 * Math.pow(12, i / 23));
      for (const d of ds) { rose.push([d, 100 * iq.roseThreshold(5, d, nz)]); const g = iq.detect(d, 1, nz, 64); npw.push([d, 100 * c.crit / g.npw]); pw.push([d, 100 * c.crit / g.pw]); }
      tc.set({ x: { label: 'Disc diameter', unit: 'mm', log: true, min: 0.5, max: 6 }, y: { label: 'Threshold contrast', unit: '%', log: true }, series: [{ name: 'Rose model, SNR = 5', color: COL[0], pts: rose, width: 1.8 }, { name: 'NPW observer, d′ = ' + sig(c.crit, 3), color: COL[1], pts: npw, width: 1.8, dash: [6, 4] }, { name: 'Prewhitening observer', color: COL[2], pts: pw, width: 1.5, dash: [2, 3] }], legendAlways: true, label: 'Contrast needed for detection against diameter', marks: [{ x: c.d, label: 'your disc' }] });
      if (c.corr > 0 && det.pw > 1.2 * det.npw) m.note = 'The noise is correlated: the NPW observer does worse than the ideal observer because its template does not suppress the low-frequency noise.';
    };
    ob.sync();
  }

  // ---- the human two-image test (2AFC): two noisy ROIs, click the one with the disc
  function buildHuman(box) {
    const c = S.cd, hum = ui.hum = ui.cd.hum = { n: 20, i: 0, right: 0, side: 0, on: false, R: null, imgs: null, results: [] };
    const cvb = h('canvas', { class: 'iq-cv', id: 'iq-h-cv' });
    const info = h('p', { id: 'iq-h-info', class: 'prose', text: 'Two images are shown with the same noise; one has a disc in the middle. Choose the one you think has it. Twenty trials. Use the current dose, noise, diameter and contrast.' }), res = h('div', { id: 'iq-h-res', class: 'prose' });
    const start = BL.ui.button({ id: 'iq-h-start', label: 'Start the test', icon: 'play', size: 'small', onClick: () => startH() });
    const ask = on => { for (const b of [bA, bB]) if (on) b.removeAttribute('aria-disabled'); else b.setAttribute('aria-disabled', 'true'); };      // an answer button keeps the focus when the test ends
    const bA = BL.ui.button({ id: 'iq-h-a', label: 'Left image', size: 'small', onClick: () => answerH(0) }), bB = BL.ui.button({ id: 'iq-h-b', label: 'Right image', size: 'small', onClick: () => answerH(1) });
    ask(false);
    box.appendChild(info); box.appendChild(cvb); box.appendChild(h('div', { class: 'iq-rate' }, bA, bB, start)); box.appendChild(res);
    const st = BL.ui.stage(cvb, { label: 'Two noisy images; one contains a disc', aspect: 0.5, minH: 140, maxH: 260, world: { x0: -2, x1: 142, y0: -2, y1: 66 }, pad: 4, zoom: false, draw: (ctx, s) => {
      if (!hum.imgs) { s.text('Press Start the test', s.w / 2, s.h / 2, { size: 14, align: 'center', color: BL.css('--screen-dim'), halo: false }); return; }
      const sd = hum.sd, lo = 1 - 4 * sd, hi = 1 + 4 * sd;
      drawGray(s, { nx: 64, ny: 64, data: hum.imgs[0] }, lo, hi, 0, 0, 1); drawGray(s, { nx: 64, ny: 64, data: hum.imgs[1] }, lo, hi, 76, 0, 1);
      s.text('Left', 32, 62, { size: 12, align: 'center', color: BL.css('--screen-ink'), halo: true }); s.text('Right', 108, 62, { size: 12, align: 'center', color: BL.css('--screen-ink'), halo: true });
    }, onPointer: (kind, w) => { if (kind === 'down' && hum.on) { answerH(w[0] < 70 ? 0 : 1); return true; } return false; } });
    ui.dead.push(st);
    function trial() {
      const nz = ui.cd.nz || nzOf(c), n = 64, g = iq.gains(n, nz), so = iq.signal(n, c.d, c.C / 100, nz, g), R = hum.R;
      const a = iq.noiseImage(n, nz, R, g), b = iq.noiseImage(n, nz, R, g); hum.side = R.u() < 0.5 ? 0 : 1; const sgn = hum.side === 0 ? a : b;
      for (let k = 0; k < n * n; k++) sgn[k] += so.s[k];
      hum.imgs = [Float32Array.from(a, v => 1 + v), Float32Array.from(b, v => 1 + v)]; hum.sd = nz.sd0; st.redraw();
    }
    function startH() { hum.R = iq.rng(S.seedHuman + (hum.runs = (hum.runs || 0) + 1)); hum.i = 0; hum.right = 0; hum.on = true; hum.results = []; ask(true); res.textContent = ''; trial(); info.textContent = 'Trial 1 of ' + hum.n + '. Which image has the disc?'; }
    function answerH(side) {
      if (!hum.on) return;
      const ok = side === hum.side; if (ok) hum.right++; hum.i++;
      if (hum.i >= hum.n) { finishH(); return; }
      trial(); info.textContent = 'Trial ' + (hum.i + 1) + ' of ' + hum.n + '. ' + hum.right + ' right so far.';
    }
    function finishH() {
      hum.on = false; ask(false); hum.imgs = null; st.redraw();
      const p = hum.right / hum.n, se = Math.sqrt(Math.max(p * (1 - p), 0.02) / hum.n), det = iq.detect(c.d, c.C / 100, ui.cd.nz || nzOf(c), 64), pn = iq.pc2afc(det.npw), pw = iq.pc2afc(det.pw), dh = Math.SQRT2 * iq.PhiInv(Math.min(0.995, Math.max(0.005, p)));
      hum.last = { p: p, se: se, npw: pn, pw: pw, dprime: dh };
      if (hum.n >= 20 && p >= 0.8) mdone('iq-two-image', { stars: p >= 1 ? 3 : p >= 0.9 ? 2 : 1, value: Math.round(100 * p), unit: '% correct', note: 'Disc ' + c.d + ' mm, contrast ' + c.C + ' %, air kerma ' + c.K + ' µGy' });
      info.textContent = 'Finished: ' + hum.right + ' of ' + hum.n + ' right.';
      BL.clear(res); res.appendChild(h('p', { html: 'Your result: <b>' + fmt.fix(100 * p, 0) + '%</b> correct &plusmn; ' + fmt.fix(100 * se, 0) + '% (one standard error of ' + hum.n + ' trials). Equivalent d&prime; = ' + sig(dh, 3) + '. The non-prewhitening model predicts ' + fmt.fix(100 * pn, 0) + '% and the ideal observer ' + fmt.fix(100 * pw, 0) + '%. With 20 trials the standard error is about 10 percentage points near 80%, so only a large gap means anything.' }));
      BL.ui.announce('Test finished. ' + res.textContent);
    }
    hum.start = startH; hum.answer = answerH; hum.truth = () => hum.side;
  }

  // =================================================================== tab 5: ROC
  const RATE_WORDS = ['1 definitely absent', '2 probably absent', '3 unsure', '4 probably present', '5 definitely present'];
  function rocStats(pos, neg, thr) {
    const cp = iq.counts(pos.map(v => iq.rate(v, thr)), 5), cn = iq.counts(neg.map(v => iq.rate(v, thr)), 5);
    const emp = iq.rocPoints(pos, neg), A = iq.auc(pos, neg), se = iq.hanleyMcNeil(A, pos.length, neg.length), bs = iq.bootstrapAUC(pos, neg, 100, 5), fit = iq.binormalFit(cp, cn), rr = iq.rocFromRatings(cp, cn);
    return { cp: cp, cn: cn, emp: emp, auc: A, se: se, boot: bs, fit: fit, rr: rr };
  }
  function tabROC(wb) {
    const c = S.roc, hum = c.mode === 'human';
    wb.rail.appendChild(BL.ui.group('Study', [seg('iq-roc-mode', 'Reader', c, 'mode', [['model', 'Model observer'], ['human', 'You']], { rebuild: true }),
      slider('iq-roc-d', 'Disc diameter', c, 'd', 0.5, 6, 0.25, 'mm', { ui: { decimals: 2 } }), slider('iq-roc-C', 'Contrast', c, 'C', 0.1, 10, null, '%', { log: true, decimals: 2 }),
      slider('iq-roc-K', 'Air kerma at the detector', c, 'K', 0.1, 100, null, 'µGy', { log: true, decimals: 2 }), slider('iq-roc-corr', 'Noise correlation length', c, 'corr', 0, 6, 0.5, 'px', { ui: { decimals: 1 } })]));
    if (!hum) wb.rail.appendChild(BL.ui.group('Model observer', [seg('iq-roc-obs', 'Observer', c, 'observer', [['cho', 'Channelised Hotelling'], ['npw', 'Non-prewhitening']]),
      slider('iq-roc-n', 'Images per class', c, 'n', 20, 600, 10, '', { ui: { decimals: 0 } }), slider('iq-roc-bias', 'Criterion shift (strict > 0, lax < 0)', c, 'bias', -2, 2, 0.1, 'sd', { ui: { decimals: 1 }, help: 'Moves all four rating criteria together. It moves the operating point along the ROC curve and leaves the curve and the AUC unchanged.' })]));
    else wb.rail.appendChild(BL.ui.group('Your reading', [BL.ui.stepper({ id: 'iq-roc-ns', label: 'Images per class', value: c.nStudy, min: 5, max: 40, step: 1, onChange: v => { c.nStudy = v; } })]));
    wb.rail.appendChild(BL.ui.group('Single threshold', [slider('iq-roc-prev', 'Prevalence of the signal', c, 'prev', 1, 90, 1, '%', { ui: { decimals: 0 }, help: 'Changes the predictive value and the accuracy at one threshold; it does not change the ROC curve.' })]));
    // with the model as the reader, new images are the run of the page; when you read, Start is
    const fresh = BL.ui.button({ id: 'iq-roc-new', label: 'New images', icon: NEW_ICON, kind: hum ? 'quiet' : 'primary', size: hum ? 'small' : undefined, onClick: () => { c.seed++; if (hum) ui.roc.study.clear(); schedule(); } });
    const go = hum ? main(BL.ui.button({ id: 'iq-r-start', label: 'Start', icon: 'play', kind: 'primary', onClick: () => ui.roc.study.start() }), 'Start') : null;
    if (go) wb.toolbar.appendChild(go); else main(fresh, 'Images');
    wb.toolbar.appendChild(fresh);
    const tA = BL.ui.tile({ id: 'iq-roc-auc', label: 'AUC (empirical)', unit: '' }), tB = BL.ui.tile({ id: 'iq-roc-bn', label: 'AUC (binormal fit)', unit: '' }), tD = BL.ui.tile({ id: 'iq-roc-dp', label: 'd′ from AUC', unit: '', help: 'd′ = √2 Φ⁻¹(AUC): the separation of two equal-width Gaussians that gives this AUC.' });
    const tS = BL.ui.tile({ id: 'iq-roc-sens', label: 'Sensitivity', unit: '%' }), tP = BL.ui.tile({ id: 'iq-roc-spec', label: 'Specificity', unit: '%' }), tV = BL.ui.tile({ id: 'iq-roc-ppv', label: 'Positive predictive value', unit: '%' });
    wb.strip.set([tA, tB, tD, tS, tP, tV], { lead: tA });
    const rocBox = h('div'), tab = BL.ui.table({ id: 'iq-roc-tab', caption: 'How many images got each rating', columns: [{ key: 'k', label: 'Rating' }, { key: 'p', label: 'Signal present', num: true }, { key: 'a', label: 'Signal absent', num: true }], rows: [] }), cmp = h('div', { id: 'iq-roc-cmp', class: 'prose' }), study = h('div', { id: 'iq-roc-study', class: 'iq-read' });
    // you read on the stage, beside the curve your ratings give
    const PN = hum ? mkPanes(wb, [{ id: 'read', title: 'Read the images', short: 'Images', el: study }, { id: 'curve', title: 'ROC curve', short: 'ROC', el: h('div', { class: 'iq-chart' }, rocBox) }]) : null;
    if (!hum) { rocBox.className = 'iq-full'; wb.stage.appendChild(rocBox); }
    wb.panels.appendChild(BL.ui.panel('Rating counts', tab, { id: 'iq-roc-tabp' }));
    wb.panels.appendChild(BL.ui.panel('What to take from it', cmp, { id: 'iq-roc-cmpp' }));
    const ch = mkChart(rocBox, { screen: true, fill: true, aspect: 0.62, minH: 200, maxH: 760 });
    wb.trace({ chart: ch });
    ui.roc = { study: null, last: null };
    if (hum) buildStudy(study);
    function present(pos, neg, label, extra) {
      const thr = (() => { const mn = iq.mean(neg), sd = iq.sd(neg); return [0, 1, 2, 3].map(z => mn + sd * (z + c.bias)); })();
      return rocStatsWith(pos, neg, thr, label, extra);
    }
    function rocStatsWith(pos, neg, thr, label, extra) {
      const r = rocStats(pos, neg, thr); ui.roc.last = r; r.thr = thr;
      const ser = [{ name: label, color: LIT[0], pts: r.emp.map(p => [p[0], p[1]]), width: 2, type: 'line' }];
      if (r.fit) ser.push({ name: 'Binormal fit', color: LIT[1], pts: r.fit.curve(60), dash: [6, 4], width: 1.8 });
      ser.push({ name: 'Rating criteria', color: LIT[2], pts: r.rr.pts.slice(1, -1), markers: 'circle', width: 0.001 });
      const mid = r.rr.pts[2] || [0, 0]; ser.push({ name: 'Middle criterion', color: LIT[3], pts: [mid], markers: 'diamond', width: 0.001 });
      ser.push({ name: 'Chance', color: '--screen-dim', pts: [[0, 0], [1, 1]], dash: [2, 3], width: 1 });
      ch.set({ x: { label: 'False positive fraction (1 − specificity)', min: 0, max: 1 }, y: { label: 'True positive fraction (sensitivity)', min: 0, max: 1 }, series: ser, legendAlways: true, label: 'ROC curve of the observer (' + label + ') on ' + c.n + ' and ' + c.n + ' images, with AUC ' + sig(r.auc, 3) + '. The middle criterion takes a rating of 3 or more as positive' });
      tA.update({ value: r.auc, sub: '± ' + sig(r.se, 2) + ' (Hanley and McNeil); bootstrap ± ' + sig(r.boot.sd, 2) });
      tB.update({ value: r.fit ? r.fit.auc : null, sub: r.fit ? 'a ' + sig(r.fit.a, 3) + ', b ' + sig(r.fit.b, 3) : '' });
      tD.update({ value: Math.SQRT2 * iq.PhiInv(Math.min(0.999, Math.max(0.001, r.auc))), sub: 'from the empirical area' });
      const op = iq.operating(mid[1], mid[0], c.prev / 100);
      tS.update({ value: 100 * op.sens, sub: 'rating 3 or more' }); tP.update({ value: 100 * op.spec, sub: 'rating 3 or more' }); tV.update({ value: 100 * op.ppv, sub: 'prevalence ' + c.prev + '%, accuracy ' + sig(100 * op.acc, 3) + '%' });
      tab.setRows(RATE_WORDS.map((w, k) => ({ k: w, p: r.cp[k], a: r.cn[k] })));
      BL.clear(cmp);
      cmp.appendChild(h('p', { html: 'The ROC curve joins every operating point the observer could choose: the area under it is <b>' + sig(r.auc, 3) + '</b> (the 95% range from the bootstrap is ' + sig(r.boot.lo, 3) + ' to ' + sig(r.boot.hi, 3) + '). One threshold gives one point: sensitivity ' + sig(100 * op.sens, 3) + '%, specificity ' + sig(100 * op.spec, 3) + '%. Move the criterion and the point slides along the same curve; change the prevalence and PPV moves but the curve does not.' }));
      if (extra) cmp.appendChild(extra);
    }
    ui.update = function () {
      if (hum) { updateStudy(); return; }
      const nz = iq.detNoise({ pitch: 0.125, eta: 0.7, q: 30000, K: c.K, corr: c.corr, sigma: 0.04, fill: 1, elec: 0.3 }), C = c.C / 100, key = [c.d, c.C, c.K, c.corr, c.n, c.seed].join();
      const m = ui.roc;
      if (m.key !== key) { m.o1 = iq.observer(c.d, C, nz, { observer: 'cho', nTrain: 100, nTest: c.n, seed: c.seed }); m.o2 = iq.observer(c.d, C, nz, { observer: 'npw', nTest: c.n, seed: c.seed + 1 }); m.key = key; m.det = iq.detect(c.d, C, nz, 64); }
      const o = c.observer === 'cho' ? m.o1 : m.o2, other = c.observer === 'cho' ? m.o2 : m.o1;
      const ex = h('p', { html: 'The same images scored by the other observer: <b>' + (c.observer === 'cho' ? 'non-prewhitening' : 'channelised Hotelling') + '</b> has AUC ' + sig(other.auc, 3) + '. The model predicts AUC = &Phi;(d&prime;/&radic;2) = ' + sig(iq.pc2afc(m.det.npw), 3) + ' for the non-prewhitening observer and ' + sig(iq.pc2afc(m.det.pw), 3) + ' for the ideal one.' });
      present(o.pos, o.neg, c.observer === 'cho' ? 'Channelised Hotelling' : 'Non-prewhitening', ex);
    };
    function buildStudy(box) {
      const START = 'Press Start. You will see one image at a time; the disc, if present, is at the centre. Rate how sure you are that it is there.';
      const cv = h('canvas', { class: 'iq-cv', id: 'iq-r-cv' }), pic = h('div', { class: 'iq-pic' }, cv), info = h('p', { id: 'iq-r-info', class: 'small', text: START });
      const btns = RATE_WORDS.map((w, k) => BL.ui.button({ id: 'iq-r-' + (k + 1), label: w, size: 'small', onClick: () => rate(k + 1) })), ask = on => { for (const b of btns) if (on) b.removeAttribute('aria-disabled'); else b.setAttribute('aria-disabled', 'true'); };
      ask(false);
      box.appendChild(info); box.appendChild(pic); box.appendChild(h('div', { class: 'iq-rate', role: 'group', 'aria-label': 'Your rating' }, btns));
      const R = ui.roc, g = { items: [], i: 0, ratings: [], on: false };
      R.study = g;
      const st = BL.ui.stage(cv, { label: 'One noisy image, with or without a disc in the middle', height: () => Math.max(240, pic.clientHeight || 0), minH: 160, maxH: 760, keys: 'The keys 1 to 5 rate the image.', onKey: ev => { const k = +ev.key; if (!g.on || !(k >= 1 && k <= 5) || ev.ctrlKey || ev.altKey || ev.metaKey) return false; rate(k); return true; },
        describe: () => (g.on ? 'Image ' + (g.i + 1) + ' of ' + g.items.length + ', waiting for your rating.' : g.result ? 'All the images are rated.' : 'No image yet: press Start.'), world: { x0: 0, x1: 64, y0: 0, y1: 64 }, pad: 4, zoom: false, draw: (ctx, s) => { if (!g.on) { s.text('Press Start', s.w / 2, s.h / 2, { size: 14, align: 'center', color: BL.css('--screen-dim'), halo: false }); return; } const it = g.items[g.i], sd = g.sd; drawGray(s, { nx: 64, ny: 64, data: it.img }, 1 - 4 * sd, 1 + 4 * sd, 0, 0, 1); } });
      ui.dead.push(st);
      const noCurve = () => ch.set({ x: { label: 'False positive fraction (1 − specificity)', min: 0, max: 1 }, y: { label: 'True positive fraction (sensitivity)', min: 0, max: 1 }, series: [], empty: 'The curve appears after the last image.', label: 'Your ROC curve, not measured yet' });
      noCurve();
      // New images: the reading so far is dropped, and the page waits for Start as it did at first
      g.clear = () => { g.items = []; g.i = 0; g.ratings = []; g.on = false; g.result = null; ask(false); info.textContent = START; BL.clear(cmp); tab.setRows([]); noCurve(); st.redraw(); PN.show(0); };
      function start() {
        const nz = iq.detNoise({ pitch: 0.125, eta: 0.7, q: 30000, K: c.K, corr: c.corr, sigma: 0.04, fill: 1, elec: 0.3 }), n = 64, gn = iq.gains(n, nz), so = iq.signal(n, c.d, c.C / 100, nz, gn), Rg = iq.rng(S.seedHuman + 100 + (g.runs = (g.runs || 0) + 1));
        const tr = iq.observer(c.d, c.C / 100, nz, { observer: 'cho', nTrain: 100, nTest: 4, seed: 21 });
        const items = []; for (let k = 0; k < 2 * c.nStudy; k++) items.push({ present: k % 2 === 0 });
        for (let k = items.length - 1; k > 0; k--) { const j = Math.floor(Rg.u() * (k + 1)); const t = items[k]; items[k] = items[j]; items[j] = t; }
        for (const it of items) { const x = iq.noiseImage(n, nz, Rg, gn); if (it.present) for (let k = 0; k < n * n; k++) x[k] += so.s[k]; it.img = Float32Array.from(x, v => 1 + v); it.cho = dotv(tr.w, tr.U.map(u => dotv(u, x))); it.npw = dotv(x, so.s); }
        g.items = items; g.i = 0; g.ratings = []; g.on = true; g.sd = nz.sd0; g.result = null; ask(true); PN.show(0); info.textContent = 'Image 1 of ' + items.length + '. How sure are you that the disc is present?'; st.redraw();
      }
      function rate(k) {
        if (!g.on) return; g.ratings.push(k); g.i++;
        if (g.i >= g.items.length) { g.on = false; ask(false); info.textContent = 'Done: ' + g.items.length + ' images rated.'; st.redraw(); finish(); return; }
        info.textContent = 'Image ' + (g.i + 1) + ' of ' + g.items.length + '.'; st.redraw();
      }
      function finish() {
        const pos = [], neg = [], cpos = [], cneg = [];
        g.items.forEach((it, i) => { (it.present ? pos : neg).push(g.ratings[i]); (it.present ? cpos : cneg).push(it.cho); });
        const cp = iq.counts(pos, 5), cn = iq.counts(neg, 5), rr = iq.rocFromRatings(cp, cn), fit = iq.binormalFit(cp, cn), A = rr.auc, se = iq.hanleyMcNeil(A, pos.length, neg.length), Ac = iq.auc(cpos, cneg), emp = iq.rocPoints(cpos, cneg);
        const ser = [{ name: 'Your ratings', color: LIT[0], pts: rr.pts, markers: 'circle', width: 2 }]; if (fit) ser.push({ name: 'Binormal fit', color: LIT[1], dash: [6, 4], pts: fit.curve(60), width: 1.8 });
        ser.push({ name: 'Model observer', color: LIT[2], pts: emp, width: 1.5 }); ser.push({ name: 'Chance', color: '--screen-dim', pts: [[0, 0], [1, 1]], dash: [2, 3], width: 1 });
        ch.set({ x: { label: 'False positive fraction (1 − specificity)', min: 0, max: 1 }, y: { label: 'True positive fraction (sensitivity)', min: 0, max: 1 }, series: ser, legendAlways: true, label: 'Your ROC curve, with the model observer on the same images' });
        tA.update({ value: A, sub: '± ' + sig(se, 2) + ' (Hanley and McNeil, ' + pos.length + ' + ' + neg.length + ' images)' }); tB.update({ value: fit ? fit.auc : null, sub: fit ? 'a ' + sig(fit.a, 3) + ', b ' + sig(fit.b, 3) : '' }); tD.update({ value: Math.SQRT2 * iq.PhiInv(Math.min(0.999, Math.max(0.001, A))), sub: 'from your area' });
        const mid = rr.pts[2] || [0, 0], op = iq.operating(mid[1], mid[0], c.prev / 100); tS.update({ value: 100 * op.sens, sub: 'rating 3 or more' }); tP.update({ value: 100 * op.spec, sub: 'rating 3 or more' }); tV.update({ value: 100 * op.ppv, sub: 'prevalence ' + c.prev + '%' });
        tab.setRows(RATE_WORDS.map((w, k) => ({ k: w, p: cp[k], a: cn[k] })));
        BL.clear(cmp); cmp.appendChild(h('p', { html: 'Your AUC is <b>' + sig(A, 3) + ' &plusmn; ' + sig(se, 2) + '</b>; the channelised Hotelling observer scored on the same ' + g.items.length + ' images gets ' + sig(Ac, 3) + '. With so few images the standard error is large: two readers, or two sessions, can differ by that much without any real difference in skill. A reader who always says "unsure" would give a single point on the chance line: ratings in five categories are what give the curve its shape.' }));
        g.result = { auc: A, se: se, aucModel: Ac, cp: cp, cn: cn };
        PN.show(1);      // on a phone the curve takes the place of the last image; side by side nothing moves
        BL.ui.announce('All ' + g.items.length + ' images rated. Your area under the curve is ' + sig(A, 3) + '; the model observer gets ' + sig(Ac, 3) + '.');
        if (A >= 0.75) mdone('iq-roc-reader', { stars: A >= Ac - 1e-9 ? 3 : A >= 0.9 ? 2 : 1, value: +A.toFixed(3), unit: 'area under the curve', note: 'The model observer scored ' + fmt.fix(Ac, 3) + ' on the same images' });
      }
      g.start = start; g.rate = rate;
      return g;
    }
    function updateStudy() { /* the study updates itself as you rate; nothing to recompute when sliders move */ const g = ui.roc.study; if (g && !g.result && !g.on) { tA.update({ value: null, sub: 'rate the images to get a curve' }); for (const t of [tB, tD, tS, tP, tV]) t.update({ value: null, sub: 'after the last image' }); } }
  }
  const dotv = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

  // =================================================================== tab 6: display
  function tabDisp(wb) {
    const c = S.disp, lutT = toggle('iq-disp-lut', 'Perceptually linearised table (illustrative model)', c, 'lut');
    wb.rail.appendChild(BL.ui.group('The display', [
      slider('iq-disp-Lmax', 'Maximum luminance', c, 'Lmax', 100, 1000, 10, 'cd/m²', { ui: { decimals: 0 } }), slider('iq-disp-Lmin', 'Minimum luminance (black)', c, 'Lmin', 0.05, 5, null, 'cd/m²', { log: true, decimals: 2 }),
      slider('iq-disp-gamma', 'Gamma of the luminance curve', c, 'gamma', 1, 3, 0.1, '', { ui: { decimals: 1 } }), lutT]));
    // the same switch as in the dock, where the hand is
    const tryB = BL.ui.button({ id: 'iq-disp-try', label: c.lut ? 'Back to the gamma curve' : 'Linearise the display', icon: 'layers', kind: 'primary', onClick: () => { lutT.set(!c.lut, true); } });
    wb.toolbar.appendChild(main(tryB, c.lut ? 'Gamma' : 'Linearise'));
    wb.rail.appendChild(BL.ui.group('The room', [slider('iq-disp-lux', 'Illuminance on the screen', c, 'lux', 0, 500, 5, 'lux', { ui: { decimals: 0 } }), slider('iq-disp-rho', 'Diffuse reflection coefficient', c, 'rho', 0.005, 0.1, null, '', { log: true, decimals: 3, help: 'The reflected luminance is the illuminance times this coefficient divided by π (cd/m² per lux). A matt flat screen is a few thousandths to a few hundredths.' })]));
    const st = mkStage(wb, 'iq-disp-canvas', 'Test pattern: a 16-step wedge, a ramp and 5% squares in black and white', { aspect: 0.66, world: { x0: 0, x1: 160, y0: 0, y1: 100 }, pad: { l: 8, r: 8, t: 8, get b() { return BL.ui.px(26); } }, zoom: false, draw: (ctx, s) => {
      // every edge on a whole screen pixel, so that no two greys mix at a seam
      const px = v => Math.round(v * (s.dpr || 1)) / (s.dpr || 1), rect = (x, y, w, hh, p) => { const a = s.toScreen(x, y).map(px), b = s.toScreen(x + w, y + hh).map(px); if (b[0] <= a[0]) return; ctx.fillStyle = 'rgb(' + p + ',' + p + ',' + p + ')'; ctx.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]); };
      const lt = { size: 12, align: 'center', mono: true, color: BL.css('--screen-ink'), halo: false }, need = s.textWidth('255', lt) + 5, every = [1, 3, 5].find(q => q * s.len(10) >= need) || 5;      // every level is labelled where there is room
      for (let i = 0; i < 16; i++) { const p = Math.round(255 * i / 15); rect(i * 10, 0, 10, 24, p); const q = s.toScreen(i * 10 + 5, 26); if (i % every === 0) s.text(String(p), q[0], q[1], Object.assign({ baseline: 'top' }, lt)); }
      for (let p = 0; p < 256; p++) rect(p * 0.625, 36, 0.625, 14, p);      // the ramp: every grey level once
      rect(0, 56, 80, 44, 0); rect(80, 56, 80, 44, 255); rect(30, 68, 20, 20, 13); rect(110, 68, 20, 20, 242);
      const a = s.toScreen(40, 100), b = s.toScreen(120, 100); s.text('13 on 0 (5%)', a[0], a[1] + 6, Object.assign({ baseline: 'top' }, lt)); s.text('242 on 255', b[0], b[1] + 6, Object.assign({ baseline: 'top' }, lt));
    } });
    const tmin = BL.ui.tile({ id: 'iq-disp-lmin', label: 'Black level', unit: 'cd/m²' }), tmax = BL.ui.tile({ id: 'iq-disp-lmax', label: 'White level', unit: 'cd/m²' }), tr = BL.ui.tile({ id: 'iq-disp-ratio', label: 'Contrast ratio', unit: ': 1' }), tj = BL.ui.tile({ id: 'iq-disp-jnd', label: 'Visible steps', unit: 'JND', help: 'The number of just-noticeable differences between black and white in the illustrative threshold model. Compare set-ups with each other; the absolute number is not a standard value.' });
    wb.strip.set([tr, tmin, tmax, tj], { lead: tr });
    const lBox = h('div'), sBox = h('div'); wb.panels.appendChild(BL.ui.panel('Luminance against driving level', lBox, { id: 'iq-disp-lum' })); wb.panels.appendChild(BL.ui.panel('Step contrast against driving level', sBox, { id: 'iq-disp-stepp' }));
    wb.panels.appendChild(BL.ui.panel('Your screen', h('div', { class: 'prose' }, [h('p', { text: 'The pattern uses your screen\'s own grey values: it is not calibrated, so what you see depends on its brightness, contrast, viewing angle and the room. The test is to see all 16 steps apart, the ramp without bands or steps, and the 13 on black and 242 on white squares. For a clinical display use a photometer and the procedure of your standard (for flat-panel displays AAPM Report 270 of 2019, which updates TG-18, is the usual starting point).' })]), { id: 'iq-disp-your', span: 'all' }));
    const lc = mkChart(lBox, { aspect: 0.7, maxH: 300, minH: 200 }), sc = mkChart(sBox, { aspect: 0.7, maxH: 300, minH: 200 });
    wb.trace({ chart: lc });
    ui.update = function () {
      tryB.setLabel(c.lut ? 'Back to the gamma curve' : 'Linearise the display'); main(tryB, c.lut ? 'Gamma' : 'Linearise');
      const d = { Lmax: c.Lmax, Lmin: c.Lmin, La: c.lux * c.rho / Math.PI, gamma: c.gamma }, a = iq.displayCurve(d, c.lut), b = iq.displayCurve(d, !c.lut), nm = x => (x ? 'Linearised table' : 'Gamma ' + sig(c.gamma, 2) + ' curve');
      tmin.update({ value: a.lum[0], sub: 'with the room light' }); tmax.update({ value: a.lum[255], sub: 'with the room light' }); tr.update({ value: a.ratio, format: x => fmt.sig(x, 3), sub: 'white over black' }); tj.update({ value: a.jnds, sub: 'illustrative, ' + fmt.sig(a.jnds / 255, 2) + ' a level' });
      lc.set({ x: { label: 'Driving level', min: 0, max: 255 }, y: { label: 'Luminance', unit: 'cd/m²', log: true }, series: [{ name: nm(c.lut), color: COL[0], pts: a.lum.map((v, p) => [p, v]), width: 2 }, { name: nm(!c.lut), color: COL[1], dash: [6, 4], pts: b.lum.map((v, p) => [p, v]), width: 1.5 }], legendAlways: true, label: 'Luminance against driving level, with the room light included' });
      sc.set({ x: { label: 'Driving level', min: 0, max: 255 }, y: { label: 'Step contrast / visibility threshold', min: 0 }, series: [{ name: nm(c.lut), color: COL[0], pts: a.step, width: 2 }, { name: nm(!c.lut), color: COL[1], dash: [6, 4], pts: b.step, width: 1.5 }, { name: 'One threshold', color: '--ink-3', pts: [[1, 1], [255, 1]], dash: [2, 3], width: 1 }], legendAlways: true, label: 'Step contrast between neighbouring levels in units of the illustrative visibility threshold' });
      relabel(st, 'Test pattern with a 16-step wedge, a ramp, and 5 per cent squares on black and white.');
    };
  }

  // expose for tests and tutorials
  iq.ui = { state: () => S, live: () => ui, presets: PRESETS, tabs: TABS, nzOf: nzOf, samples: { mtf: sampleEdge, nps: sampleFlat } };

})();
