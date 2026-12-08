/* MR physics lab, part 5: Artefacts. A gallery of seven artefacts, each made by simulating its cause on the engine's k-space and
   phantoms (BL.mr, src/mods/mrphys_bloch.js), never by painting the artefact onto an image:
     fold      fold-over: k-space sampled at steps of 1 / FOV repeats the image every FOV (undersampled k-space lines)
     trunc     truncation ringing: a finite number of phase-encode lines, a sinc point-spread function, and the apodisation trade-off
     par       noise amplification in parallel imaging: unfolding with coil sensitivities (a simple coil model); SNR = full / (g sqrt(R))
     cs        chemical shift of the first kind (fat displaced along the read axis) and the opposed-phase boundary of gradient echo
     susc      susceptibility: a dipole field error displaces signal along the read axis and dephases it (gradient echo, not spin echo)
     ghost     ghosts from periodic motion: line-to-line phase errors; the ghost spacing is TR x averages x lines x motion frequency
     zip       an RF-interference zipper: a narrow-band signal in the readout lands at one pixel column of every line
   The pure physics is BL.mr.artefacts (this file; units ms, Hz, mm, microtesla, degrees as in the engine). The page only calls it.

   BL.mr.artefacts
     scene(kind 'head' | 'body', { inclusion: { cx, cy, r } }) -> { id, keyAt(x mm, y mm) -> key index, half } ; extent(scene, 'x' | 'y') -> mm
     labels(scene, n, p mm, ss) (cached), paint(lab, values), values(B0, seq)  the label grid and the signal picture drawn from it
     fold(scene2n, n, { pe 'y' | 'x', os 1 | 2 })  the image of a 2n x 2n scene sampled at 1 / FOV; foldScore(img, ref)
     truncate(img, n, M, window), window(kind, M), stepResponse(M, window, N), stepRinging(M, window), edgeRinging(n, M, window), apodResolution(window, M)
     csPixels(B0, bwpp), oppositeTE(df), inPhaseTE(df), shiftRead(img, n, s), mixSignal(w, f, TE, df), csImage(...), csMeasure(...)
     dipole(dchi, B0, a, cx, cy), susc(lab, vals, field, { bwpp, te, se }), displacementPx(dB uT, bwpp Hz/pixel)
     ghostSpacing(TR, nex, lines, fm), lineTime(...), motionImage(stat, mov, n, o), ghostRatio(img, ref, mask), triggeredTime(...)
     zipper(img, n, o), zipperPixel(n, fOff, bw)
     coilMaps(n, nc), sense(maps, n, R) -> { g, W }, senseUnfold(...), senseNoiseTest(...)
     snrRel({ px, py, nx, ny, nex, bw })  relative signal-to-noise of a 2D acquisition
     cases (the seven case models: controls, render, measure, fixes, cost), draw(seed) the seeded "Name the artefact" draw
   The page is registered as part 5 (BL.MRPARTS) at the end of the file. */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt;
  BL.mr = BL.mr || {};
  const A = BL.mr.artefacts = BL.mr.artefacts || {};
  const PI = Math.PI;
  const E = () => BL.mr;      // the engine is read inside functions only: this file loads before mrphys_bloch.js

  // ================================================================ scenes: tissue labels on a grid of any pixel size
  const KEYS = ['air', 'fat', 'muscle', 'wm', 'gm', 'csf', 'lesion', 'bone', 'void'];
  const KI = {}; KEYS.forEach((k, i) => { KI[k] = i; });
  A.KEYS = KEYS;
  const sceneCache = new Map(), labCache = new Map();
  const ell = (key, cx, cy, a, b) => ({ key: KI[key], cx: cx, cy: cy, a: a, b: b });
  // an abdomen-like slice (typical shapes, in mm): subcutaneous fat, muscle wall, visceral fat holding organs, a fluid structure, the spine
  const BODY = [ell('fat', 0, 0, 150, 98), ell('muscle', 0, 0, 139, 87), ell('fat', 0, 0, 122, 70), ell('gm', -48, 8, 52, 40), ell('gm', 92, -5, 24, 32),
    ell('gm', 22, -6, 22, 20), ell('csf', 10, 30, 16, 12), ell('bone', 0, -64, 20, 18), ell('csf', 0, -60, 6, 6), ell('lesion', -62, 12, 9, 9)];
  A.scene = function (kind, o) {
    o = o || {};
    const inc = o.inclusion || null, id = kind + (inc ? '+' + inc.cx + ',' + inc.cy + ',' + inc.r : '');
    if (sceneCache.has(id)) return sceneCache.get(id);
    let sc;
    if (kind === 'head') {
      const ph = E().phantom('head', 8, { fov: 240 });
      sc = { id: id, kind: kind, half: [120, 120], keyAt(x, y) { if (inc && (x - inc.cx) * (x - inc.cx) + (y - inc.cy) * (y - inc.cy) <= inc.r * inc.r) return KI.void; return KI[ph.keys[ph.labelAt(x / 120, y / 120)]]; } };
    } else if (kind === 'body') {
      sc = { id: id, kind: kind, half: [150, 98], keyAt(x, y) { let k = 0; for (const s of BODY) { const u = (x - s.cx) / s.a, v = (y - s.cy) / s.b; if (u * u + v * v <= 1) k = s.key; } return k; } };
    } else throw new Error('Unknown scene: ' + kind);
    sceneCache.set(id, sc);
    return sc;
  };
  const extCache = new Map();
  A.extent = function (scene, axis) {      // the size of the object (anything that is not air), mm, found on a 1 mm grid
    const key = scene.id + axis;
    if (extCache.has(key)) return extCache.get(key);
    let lo = Infinity, hi = -Infinity;
    for (let a = -150; a <= 150; a += 1) for (let b = -150; b <= 150; b += 1) {
      const x = axis === 'x' ? a : b, y = axis === 'x' ? b : a;
      if (scene.keyAt(x, y) !== 0) { if (a < lo) lo = a; if (a > hi) hi = a; }
    }
    const e = hi - lo; extCache.set(key, e); return e;
  };
  // Long calculations are written as generators (yield now and then) so the page can run them in slices; the plain functions run them through.
  const runSync = gen => { let r; do { r = gen.next(); } while (!r.done); return r.value; };
  A.runSync = runSync;
  A.labels = (scene, n, p, ss) => runSync(A.labelsGen(scene, n, p, ss));
  A.labelsGen = function* (scene, n, p, ss) {
    ss = ss || 1;
    const key = scene.id + '|' + n + '|' + p.toFixed(5) + '|' + ss;
    let L = labCache.get(key);
    if (L) return L;
    const N = n * ss, idx = new Uint8Array(N * N);
    for (let J = 0; J < N; J++) { const y = (n / 2 - (J + 0.5) / ss) * p; for (let I = 0; I < N; I++) idx[J * N + I] = scene.keyAt(((I + 0.5) / ss - n / 2) * p, y); if ((J & 15) === 15) yield; }
    L = { n: n, ss: ss, N: N, p: p, idx: idx, scene: scene };
    if (labCache.size > 12) labCache.delete(labCache.keys().next().value);
    labCache.set(key, L);
    return L;
  };
  // values: { key: signal } (missing keys are 0); returns the n x n picture, each pixel the mean over its ss x ss sub-samples
  A.paint = function (lab, vals) {
    const v = new Float64Array(KEYS.length); KEYS.forEach((k, i) => { v[i] = +(vals && vals[k]) || 0; });
    const n = lab.n, ss = lab.ss, N = lab.N, idx = lab.idx, out = new Float32Array(n * n), inv = 1 / (ss * ss);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      let s = 0;
      for (let b = 0; b < ss; b++) { const o = (j * ss + b) * N + i * ss; for (let a = 0; a < ss; a++) s += v[idx[o + a]]; }
      out[j * n + i] = s * inv;
    }
    return out;
  };
  A.values = function (B0, seq) {
    const mr = E(), out = { air: 0, bone: 0, void: 0 };
    for (const t of mr.tissues(B0)) out[t.key] = mr.signal(t, seq);
    return out;
  };
  const SEQ_SE = { kind: 'se', TR: 600, TE: 20 };
  A.SEQ_SE = SEQ_SE;
  function transpose(a, n) { const o = new a.constructor(a.length); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) o[i * n + j] = a[j * n + i]; return o; }
  A.transpose = transpose;
  const rms = (a, b) => { let s = 0, t = 0; for (let i = 0; i < a.length; i++) { const d = a[i] - (b ? b[i] : 0); s += d * d; t++; } return Math.sqrt(s / t); };
  const meanOf = a => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]; return s / a.length; };
  const maxOf = a => { let m = -Infinity; for (let i = 0; i < a.length; i++) if (a[i] > m) m = a[i]; return m; };
  // relative signal-to-noise of a 2D acquisition: voxel area x sqrt(samples x averages / bandwidth) (slice thickness fixed)
  A.snrRel = o => o.px * o.py * Math.sqrt(o.nx * o.ny * (o.nex || 1) / o.bw);

  // ================================================================ 1. fold-over
  // scene: 2n x 2n pixels of size p (it covers twice the field of view). The k-space of the scene is sampled every second phase-encode line
  // (spacing 1 / FOV), the image is made from those n lines, and the read direction is cropped (read oversampling is always on).
  A.fold = function (scene, n, o) {
    o = o || {};
    const mr = E(), N = 2 * n, x = o.pe === 'x';
    const S = x ? transpose(scene, N) : scene, k = mr.toKspace(S, N, N);
    let out = new Float32Array(n * n);
    if ((o.os || 1) >= 2) {
      const im = mr.toImage(k, N, N);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const q = (j + n / 2) * N + i + n / 2; out[j * n + i] = Math.hypot(im.re[q], im.im[q]); }
    } else {
      const re = new Float64Array(n * N), imv = new Float64Array(n * N);
      for (let m = 0; m < n; m++) for (let i = 0; i < N; i++) { re[m * N + i] = k.re[2 * m * N + i]; imv[m * N + i] = k.im[2 * m * N + i]; }
      const im = mr.toImage({ re: re, im: imv }, N, n);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const q = j * N + i + n / 2; out[j * n + i] = Math.hypot(im.re[q], im.im[q]); }
    }
    return x ? transpose(out, n) : out;
  };
  A.crop = function (scene, n) {
    const N = 2 * n, out = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) out[j * n + i] = scene[(j + n / 2) * N + i + n / 2];
    return out;
  };
  A.foldScore = (img, ref) => { const d = rms(ref); return d > 0 ? rms(img, ref) / d : 0; };

  // ================================================================ 2. truncation and apodisation
  A.window = function (kind, M) {
    const w = new Float64Array(M);
    for (let i = 0; i < M; i++) {
      const u = (i - M / 2) / (M / 2);
      w[i] = kind === 'hann' ? 0.5 * (1 + Math.cos(PI * u)) : kind === 'hamming' ? 0.54 + 0.46 * Math.cos(PI * u) : kind === 'gauss' ? Math.exp(-0.5 * Math.pow(u / 0.45, 2)) : 1;
    }
    return w;
  };
  // keep the central M phase-encode lines (rows), weighted by the window, zero-fill back to n and return the magnitude image
  A.truncate = function (img, n, M, kind, signed) {
    const mr = E(), k = mr.toKspace(img, n, n), w = A.window(kind || 'none', M), lo = n / 2 - M / 2;
    const re = new Float64Array(n * n), im = new Float64Array(n * n);
    for (let j = 0; j < M; j++) for (let i = 0; i < n; i++) { re[(lo + j) * n + i] = k.re[(lo + j) * n + i] * w[j]; im[(lo + j) * n + i] = k.im[(lo + j) * n + i] * w[j]; }
    const r = mr.toImage({ re: re, im: im }, n, n), out = new Float32Array(n * n);
    for (let i = 0; i < out.length; i++) out[i] = signed ? r.re[i] : Math.hypot(r.re[i], r.im[i]);
    return out;
  };
  // a unit step (value 1 between N/4 and 3N/4) sampled in M frequency bins, weighted by the window and put back on N points
  A.stepResponse = function (M, kind, N) {
    const mr = E(); N = N || 1024;
    const re = new Float64Array(N), im = new Float64Array(N), w = A.window(kind || 'none', M);
    for (let i = N / 4; i < 3 * N / 4; i++) re[i] = 1;
    mr.fft1(re, im);
    for (let k = 0; k < N; k++) {
      const f = k < N / 2 ? k : k - N;
      if (f >= -M / 2 && f < M / 2) { const g = w[f + M / 2]; re[k] *= g; im[k] *= g; } else { re[k] = 0; im[k] = 0; }
    }
    mr.ifft1(re, im);
    return re;
  };
  // overshoot (fraction of the step) and ripple period (acquired pixels, N / M fine samples each) found on the step response
  A.stepRinging = function (M, kind, N) {
    N = N || 1024;
    const f = A.stepResponse(M, kind, N), edge = N / 4, span = Math.min(N / 4 - 2, 12 * N / M), peaks = [];
    let under = 0;
    for (let i = Math.round(edge - span); i < edge - 1; i++) {      // outside the step, to the left of its edge: the deepest lobe below zero
      if (f[i] < under) under = f[i];
    }
    let hi = 0;
    for (let i = Math.round(edge); i < Math.round(edge + span); i++) if (f[i] - 1 > hi) hi = f[i] - 1;
    for (let i = Math.round(edge + 1); i < Math.round(edge + span); i++) if (f[i] > f[i - 1] && f[i] >= f[i + 1] && f[i] > 1) peaks.push(i);
    const period = peaks.length > 1 ? (peaks[1] - peaks[0]) * M / N : NaN;
    return { overshoot: hi, undershoot: -under, period: period, peaks: peaks };   // both as positive fractions of the step
  };
  // a band (rows n/4 to 3n/4 are 1) seen through the same truncation and window, as a signed real image: the ripple beside its upper edge is
  // the largest undershoot below 0 outside and overshoot above 1 inside, as a share of the step. A smooth step response has none.
  // At the full matrix the ripples fall on the zero crossings and the answer is 0.
  A.edgeRinging = function (n, M, kind) {
    const img = new Float32Array(n * n);
    for (let j = n / 4; j < 3 * n / 4; j++) for (let i = 0; i < n; i++) img[j * n + i] = 1;
    const t = A.truncate(img, n, M, kind, true), d0 = Math.ceil(n / M), c = n / 2;
    let top = 0;
    for (let k = 1; k <= 6 * d0; k++) {
      const up = t[(n / 4 - k) * n + c], dn = t[(n / 4 + k - 1) * n + c] - 1;
      if (-up > top) top = -up; if (dn > top) top = dn;
    }
    return top;
  };
  A.apodResolution = function (kind, M) {      // width of the point-spread function at half height, in acquired pixels
    const mr = E(), N = Math.max(M, 256);
    return mr.psf(A.window(kind, M), { pad: N }).fwhm;
  };

  // ================================================================ 3. chemical shift and the opposed-phase boundary
  A.bwPerPixel = (bwTotal, n) => bwTotal / n;
  A.csPixels = (B0, bwpp) => E().fatWaterHz(B0) / bwpp;               // fat displacement in pixels
  A.oppositeTE = df => 1000 / (2 * df);                                // ms, first time fat and water are opposed
  A.inPhaseTE = df => 1000 / df;                                       // ms, first time they are in phase again
  A.mixSignal = (w, f, TE, df) => { const a = 2 * PI * df * TE / 1000; return Math.hypot(w + f * Math.cos(a), f * Math.sin(a)); };
  // image shifted by s pixels to the left along the read axis (rows are read lines), by a phase ramp in k-space: the fat signal
  // precesses at the fat-water frequency difference during the readout, so each read sample carries an extra phase 2 pi df t
  A.shiftRead = function (img, n, s) {
    const mr = E(), k = mr.toKspace(img, n, n), re = new Float64Array(n * n), im = new Float64Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const a = 2 * PI * s * (i - n / 2) / n, c = Math.cos(a), sn = Math.sin(a), q = j * n + i;
      re[q] = k.re[q] * c - k.im[q] * sn; im[q] = k.re[q] * sn + k.im[q] * c;
    }
    return mr.toImage({ re: re, im: im }, n, n);
  };
  // water and fat pictures -> the magnitude image: fat displaced by s pixels and, in gradient echo, turned by 2 pi df TE relative to water
  A.csImage = function (W, F, n, s, phiRad) {
    const Fs = Math.abs(s) < 1e-9 ? { re: Float64Array.from(F), im: new Float64Array(n * n) } : A.shiftRead(F, n, s), out = new Float32Array(n * n), c = Math.cos(phiRad), sn = Math.sin(phiRad);
    for (let i = 0; i < out.length; i++) out[i] = Math.hypot(W[i] + Fs.re[i] * c + Fs.im[i] * sn, Fs.im[i] * c - Fs.re[i] * sn);
    return out;
  };
  A.centroidX = function (img, n) { let s = 0, m = 0; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const v = img[j * n + i]; s += v * (i + 0.5); m += v; } return m ? s / m : NaN; };

  // ================================================================ 4. susceptibility
  // the field error (microtesla) of a sphere of susceptibility difference dchi (ppm) and radius a (mm) at (cx, cy), B0 along +y, seen in a
  // plane that contains B0: dB = B0 dchi (a^3 / 3 r^3)(3 cos^2 theta - 1) outside the sphere (0 inside, where there is no signal)
  A.dipole = (dchi, B0, a, cx, cy) => (x, y) => {
    const dx = x - cx, dy = y - cy, r2 = dx * dx + dy * dy;
    if (r2 < a * a) return 0;
    const r = Math.sqrt(r2), c2 = dy * dy / r2;
    return B0 * dchi * (a * a * a / (3 * r2 * r)) * (3 * c2 - 1);
  };
  A.displacementPx = (dB, bwpp) => E().GAMMA_BAR * dB / bwpp;           // MHz/T x microtesla = Hz; pixels = Hz / (Hz per pixel)
  // every sub-sample of the label grid is moved along the read axis by its frequency error and (gradient echo) turned by 2 pi df TE;
  // the complex sum in each pixel then holds the pile-up, the gaps and the signal lost to dephasing inside the pixel
  A.susc = (lab, vals, field, o) => runSync(A.suscGen(lab, vals, field, o));
  A.suscGen = function* (lab, vals, field, o) {
    const gb = E().GAMMA_BAR, n = lab.n, ss = lab.ss, N = lab.N, idx = lab.idx, p = lab.p, bw = o.bwpp, te = o.te || 0, se = !!o.se;
    const v = new Float64Array(KEYS.length); KEYS.forEach((k, i) => { v[i] = +(vals && vals[k]) || 0; });
    const re = new Float64Array(n * N), im = new Float64Array(n * N);
    for (let J = 0; J < N; J++) {
      const j = Math.floor(J / ss), y = (n / 2 - (J + 0.5) / ss) * p, row = j * N;
      for (let I = 0; I < N; I++) {
        const val = v[idx[J * N + I]];
        if (!val) continue;
        let c = I + 0.5, cr = val, ci = 0;
        const x = ((I + 0.5) / ss - n / 2) * p, dB = field ? field(x, y) : 0;
        if (dB) {
          const df = gb * dB;
          c += df / bw * ss;
          if (!se) {
            // phase at the sub-sample centre, and the loss inside the sub-sample from the in-plane field gradient (a box average: sinc)
            const a = 2 * PI * df * te / 1000, d = 0.25 * p / ss, cyc = gb * (field(x + d, y) - field(x - d, y)) / (2 * d) * (p / ss) * te / 1000;
            const env = Math.abs(cyc) < 1e-9 ? 1 : Math.sin(PI * cyc) / (PI * cyc);
            cr = val * env * Math.cos(a); ci = -val * env * Math.sin(a);
          }
        }
        const b0 = Math.floor(c - 0.5), w1 = c - 0.5 - b0;
        if (b0 >= 0 && b0 < N) { re[row + b0] += cr * (1 - w1); im[row + b0] += ci * (1 - w1); }
        if (b0 + 1 >= 0 && b0 + 1 < N) { re[row + b0 + 1] += cr * w1; im[row + b0 + 1] += ci * w1; }
      }
      if ((J & 15) === 15) yield;
    }
    const out = new Float32Array(n * n), inv = 1 / (ss * ss);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      let a = 0, b = 0;
      for (let s = 0; s < ss; s++) { a += re[j * N + i * ss + s]; b += im[j * N + i * ss + s]; }
      out[j * n + i] = Math.hypot(a, b) * inv;
    }
    return out;
  };

  // ================================================================ 5. ghosts from periodic motion
  const foldTo = (x, n) => { let r = ((x % n) + n) % n; if (r > n / 2) r -= n; return r; };
  A.ghostSpacing = (TR, nex, lines, fm) => foldTo(TR * nex * lines * fm / 1000, lines);      // pixels (signed, within +-lines / 2)
  // the time (ms) at which average a of phase-encode line j is acquired. Normal: the averages of each line back to back, so successive
  // lines are TR x averages apart. Triggered: only lines inside a window (fraction gate of the motion period, centred on the slow end
  // of the cycle) are acquired, as many as fit, then the scanner waits for the next cycle.
  A.lineTime = function (j, a, o) {
    const idx = j * (o.nex || 1) + a;
    if (!o.gate) return idx * o.TR;
    const T = 1000 / o.fm, per = Math.max(1, Math.floor(o.gate * T / o.TR)), cycle = Math.floor(idx / per), within = idx % per;
    return cycle * T - o.gate * T / 2 + within * o.TR;
  };
  A.triggeredTime = function (n, nex, TR, fm, gate) {           // seconds
    const T = 1000 / fm, per = Math.max(1, Math.floor(gate * T / TR));
    return Math.ceil(n * nex / per) * T / 1000;
  };
  // k-space of the still part plus the moving part displaced by s(t) = amp cos(2 pi fm t + phase0) along the phase direction ('pe') or the
  // read direction ('read'); line j is the mean of its nex acquisitions. Rows are phase-encode lines acquired in order from the top.
  A.motionImage = function (stat, mov, n, o) {
    const mr = E(), K1 = mr.toKspace(stat, n, n), K2 = mr.toKspace(mov, n, n), re = Float64Array.from(K1.re), im = Float64Array.from(K1.im);
    const nex = o.nex || 1, along = o.along || 'pe', ph0 = (o.phase0 || 0) * PI / 180;
    for (let j = 0; j < n; j++) {
      const ky = (j - n / 2) / (n * o.p), fr = new Float64Array(n), fi = new Float64Array(n);
      for (let a = 0; a < nex; a++) {
        const s = o.amp * Math.cos(2 * PI * o.fm * A.lineTime(j, a, { TR: o.TR, nex: nex, fm: o.fm, gate: o.gate }) / 1000 + ph0);
        if (along === 'pe') { const q = -2 * PI * ky * s, c = Math.cos(q) / nex, sn = Math.sin(q) / nex; for (let i = 0; i < n; i++) { fr[i] += c; fi[i] += sn; } }
        else for (let i = 0; i < n; i++) { const q = -2 * PI * (i - n / 2) / (n * o.p) * s; fr[i] += Math.cos(q) / nex; fi[i] += Math.sin(q) / nex; }
      }
      for (let i = 0; i < n; i++) {
        const q = j * n + i, r = K2.re[q], m = K2.im[q];
        re[q] += r * fr[i] - m * fi[i]; im[q] += r * fi[i] + m * fr[i];
      }
    }
    const r = mr.toImage({ re: re, im: im }, n, n), out = new Float32Array(n * n);
    for (let i = 0; i < out.length; i++) out[i] = Math.hypot(r.re[i], r.im[i]);
    return out;
  };
  // ghost-to-signal ratio: the mean absolute difference from the motion-free picture in the background (mask = 1), over the mean in the object
  A.ghostRatio = function (img, ref, mask) {
    let g = 0, ng = 0, s = 0, ns = 0;
    for (let i = 0; i < img.length; i++) { if (mask[i]) { g += Math.abs(img[i] - ref[i]); ng++; } else if (ref[i] > 0) { s += ref[i]; ns++; } }
    return ng && ns ? (g / ng) / (s / ns) : 0;
  };
  A.backgroundMask = function (ref, n, margin) {            // air pixels at least `margin` pixels from the object
    const m = maxOf(ref), thr = 0.02 * m, tmp = new Uint8Array(n * n), out = new Uint8Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let on = 0; for (let d = -margin; d <= margin && !on; d++) { const q = i + d; if (q >= 0 && q < n && ref[j * n + q] > thr) on = 1; } tmp[j * n + i] = on; }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let on = 0; for (let d = -margin; d <= margin && !on; d++) { const q = j + d; if (q >= 0 && q < n && tmp[q * n + i]) on = 1; } out[j * n + i] = on ? 0 : 1; }
    return out;
  };
  // the spacing of the strongest copy from the main peak along the phase direction (rows), in pixels (absolute). A ghost of an edge is a
  // pair of lobes (the phase error grows with the line's k value), so the position of a ghost is the middle of its two lobes.
  A.measureSpacing = function (img, n) {
    const prof = new Float64Array(n);
    for (let j = 0; j < n; j++) { let s = 0; for (let i = 0; i < n; i++) s += img[j * n + i]; prof[j] = s; }
    const at = j => prof[((j % n) + n) % n];
    let m0 = 0; for (let j = 1; j < n; j++) if (prof[j] > prof[m0]) m0 = j;
    let c0 = 0, w0 = 0; for (let d = -2; d <= 2; d++) { c0 += at(m0 + d) * (m0 + d); w0 += at(m0 + d); } c0 /= w0;
    let best = -1, bj = 0;
    for (let j = 0; j < n; j++) { const d = Math.abs(foldTo(j - m0, n)); if (d < 8) continue; if (prof[j] > best) { best = prof[j]; bj = j; } }
    let partner = bj, pv = 0.5 * prof[bj];
    for (let d = 2; d <= 6; d++) for (const sg of [-1, 1]) { const q = bj + sg * d; if (at(q) > pv && at(q) >= at(q - 1) && at(q) >= at(q + 1)) { pv = at(q); partner = q; } }
    return Math.abs(foldTo((bj + partner) / 2 - c0, n));
  };

  // ================================================================ 6. the RF-interference zipper
  A.zipperPixel = (n, fOff, bw) => n / 2 + fOff / (bw / n);
  A.zipper = function (img, n, o) {
    const mr = E(), k = mr.toKspace(img, n, n), re = Float64Array.from(k.re), im = Float64Array.from(k.im);
    if (Math.abs(o.fOff) <= o.bw / 2 && o.amp > 0) {
      let m = 0, c = 0; const top = maxOf(img);
      for (let i = 0; i < img.length; i++) if (img[i] > 0.1 * top) { m += img[i]; c++; }
      const a = o.amp * (c ? m / c : 1) * Math.sqrt(n), rng = mr.rng(o.seed || 1);
      for (let j = 0; j < n; j++) {
        const th = 2 * PI * rng.next();
        for (let i = 0; i < n; i++) { const ph = th - 2 * PI * o.fOff * ((i - n / 2) / o.bw); re[j * n + i] += a * Math.cos(ph); im[j * n + i] += a * Math.sin(ph); }
      }
    }
    const r = mr.toImage({ re: re, im: im }, n, n), out = new Float32Array(n * n);
    for (let i = 0; i < out.length; i++) out[i] = Math.hypot(r.re[i], r.im[i]);
    return out;
  };
  // the column with most interference energy, and the stripe amplitude relative to the object (RMS over the stripe column)
  A.stripe = function (img, ref, n) {
    let best = -1, bi = 0, e = 0;
    const col = new Float64Array(n);
    for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < n; j++) { const d = img[j * n + i] - ref[j * n + i]; s += d * d; } col[i] = s; e += s; if (s > best) { best = s; bi = i; } }
    let m = 0, c = 0; const top = maxOf(ref);
    for (let i = 0; i < ref.length; i++) if (ref[i] > 0.1 * top) { m += ref[i]; c++; }
    return { col: bi, amp: Math.sqrt(best / n) / (c ? m / c : 1), energy: e };
  };

  // ================================================================ 7. parallel imaging: unfolding with coil sensitivities, and the g-factor
  // nc loop-like coils on a ring just outside the object; sensitivity = a smooth bump falling away from the coil with a phase that grows
  // along the line towards it (a simple model: it has no field equations behind it). u, v in -1..1 across the field of view, v upwards.
  A.coilMaps = function (n, nc) {
    const re = [], im = [];
    for (let c = 0; c < nc; c++) {
      const th = 2 * PI * (c + 0.5) / nc, cx = 1.05 * Math.cos(th), cy = 1.05 * Math.sin(th), r = new Float64Array(n * n), m = new Float64Array(n * n);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const u = 2 * (i + 0.5) / n - 1, v = 1 - 2 * (j + 0.5) / n, d2 = (u - cx) * (u - cx) + (v - cy) * (v - cy), a = Math.exp(-d2 / (2 * 0.6 * 0.6)), ph = 5 * (u * Math.cos(th) + v * Math.sin(th));
        r[j * n + i] = a * Math.cos(ph); m[j * n + i] = a * Math.sin(ph);
      }
      re.push(r); im.push(m);
    }
    return { n: n, nc: nc, re: re, im: im };
  };
  // the rows that fold onto reduced row r when every R-th phase-encode line is kept
  const aliasRows = (n, R, r) => { const o = []; for (let m = 0; m < R; m++) o.push((((r - n / (2 * R) + n / 2 + m * n / R) % n) + n) % n); return o; };
  A.aliasRows = aliasRows;
  function cinv(Ar, Ai, R) {         // inverse of a complex R x R matrix (Gauss-Jordan); arrays are row-major
    const a = new Float64Array(R * 2 * R), b = new Float64Array(R * 2 * R);
    for (let i = 0; i < R; i++) { for (let j = 0; j < R; j++) { a[i * 2 * R + j] = Ar[i * R + j]; b[i * 2 * R + j] = Ai[i * R + j]; } a[i * 2 * R + R + i] = 1; }
    for (let c = 0; c < R; c++) {
      let piv = c, best = Math.hypot(a[c * 2 * R + c], b[c * 2 * R + c]);
      for (let r = c + 1; r < R; r++) { const m = Math.hypot(a[r * 2 * R + c], b[r * 2 * R + c]); if (m > best) { best = m; piv = r; } }
      if (best < 1e-300) return null;
      if (piv !== c) for (let j = 0; j < 2 * R; j++) { let t = a[c * 2 * R + j]; a[c * 2 * R + j] = a[piv * 2 * R + j]; a[piv * 2 * R + j] = t; t = b[c * 2 * R + j]; b[c * 2 * R + j] = b[piv * 2 * R + j]; b[piv * 2 * R + j] = t; }
      const pr = a[c * 2 * R + c], pi = b[c * 2 * R + c], d = pr * pr + pi * pi;
      for (let j = 0; j < 2 * R; j++) { const xr = a[c * 2 * R + j], xi = b[c * 2 * R + j]; a[c * 2 * R + j] = (xr * pr + xi * pi) / d; b[c * 2 * R + j] = (xi * pr - xr * pi) / d; }
      for (let r = 0; r < R; r++) {
        if (r === c) continue;
        const fr = a[r * 2 * R + c], fi = b[r * 2 * R + c];
        if (!fr && !fi) continue;
        for (let j = 0; j < 2 * R; j++) { const xr = a[c * 2 * R + j], xi = b[c * 2 * R + j]; a[r * 2 * R + j] -= fr * xr - fi * xi; b[r * 2 * R + j] -= fr * xi + fi * xr; }
      }
    }
    const Ir = new Float64Array(R * R), Ii = new Float64Array(R * R);
    for (let i = 0; i < R; i++) for (let j = 0; j < R; j++) { Ir[i * R + j] = a[i * 2 * R + R + j]; Ii[i * R + j] = b[i * 2 * R + R + j]; }
    return { re: Ir, im: Ii };
  }
  // Sensitivity-weighted least-squares unfolding with uncorrelated unit noise on every coil: for each folded pixel the R x nc unmixing matrix W = (S^H S)^-1 S^H and the
  // g-factor of each of the R pixels it holds, g = sqrt((S^H S)_mm ((S^H S)^-1)_mm). mask (optional) lists pixels that count.
  A.sense = function (maps, n, R) {
    const nc = maps.nc, g = new Float32Array(n * n), nr = n / R, Wr = new Float64Array(nr * n * R * nc), Wi = new Float64Array(nr * n * R * nc);
    const Sr = new Float64Array(nc * R), Si = new Float64Array(nc * R), Ar = new Float64Array(R * R), Ai = new Float64Array(R * R);
    for (let r = 0; r < nr; r++) {
      const rows = aliasRows(n, R, r);
      for (let x = 0; x < n; x++) {
        for (let c = 0; c < nc; c++) for (let m = 0; m < R; m++) { Sr[c * R + m] = maps.re[c][rows[m] * n + x]; Si[c * R + m] = maps.im[c][rows[m] * n + x]; }
        for (let a = 0; a < R; a++) for (let b = 0; b < R; b++) {
          let sr = 0, si = 0;
          for (let c = 0; c < nc; c++) { sr += Sr[c * R + a] * Sr[c * R + b] + Si[c * R + a] * Si[c * R + b]; si += Sr[c * R + a] * Si[c * R + b] - Si[c * R + a] * Sr[c * R + b]; }
          Ar[a * R + b] = sr; Ai[a * R + b] = si;
        }
        const inv = cinv(Ar, Ai, R), base = (r * n + x) * R * nc;
        for (let m = 0; m < R; m++) {
          g[rows[m] * n + x] = inv ? Math.min(99, Math.sqrt(Math.max(1, Ar[m * R + m] * inv.re[m * R + m]))) : 99;
          if (!inv) continue;
          for (let c = 0; c < nc; c++) {       // W[m][c] = sum_b inv[m][b] conj(S[c][b])
            let wr = 0, wi = 0;
            for (let b = 0; b < R; b++) { wr += inv.re[m * R + b] * Sr[c * R + b] + inv.im[m * R + b] * Si[c * R + b]; wi += inv.im[m * R + b] * Sr[c * R + b] - inv.re[m * R + b] * Si[c * R + b]; }
            Wr[base + m * nc + c] = wr; Wi[base + m * nc + c] = wi;
          }
        }
      }
    }
    return { n: n, nc: nc, R: R, g: g, Wr: Wr, Wi: Wi };
  };
  // k-space of every coil image (coil sensitivity x object), centred, ready to be undersampled
  A.coilK = function (maps, rho, n, c) {
    const mr = E(), re = new Float64Array(n * n), im = new Float64Array(n * n);
    for (let i = 0; i < n * n; i++) { re[i] = maps.re[c][i] * rho[i]; im[i] = maps.im[c][i] * rho[i]; }
    return mr.toKspace(re, n, n, im);
  };
  // fold: keep every R-th line of one coil's k-space, add noise (sigma per component), and return the folded complex image (n x n/R)
  A.foldedCoil = function (k, n, R, sigma, rng) {
    const mr = E(), nr = n / R, re = new Float64Array(nr * n), im = new Float64Array(nr * n);
    for (let r = 0; r < nr; r++) for (let i = 0; i < n; i++) {
      re[r * n + i] = k.re[r * R * n + i] + (sigma ? sigma * rng.gauss() : 0); im[r * n + i] = k.im[r * R * n + i] + (sigma ? sigma * rng.gauss() : 0);
    }
    return mr.toImage({ re: re, im: im }, n, nr);
  };
  A.senseUnfold = function (S, folded, n) {         // folded: array (one per coil) of { re, im } on n x n/R; returns { re, im } n x n
    const R = S.R, nc = S.nc, nr = n / R, re = new Float64Array(n * n), im = new Float64Array(n * n);
    for (let r = 0; r < nr; r++) {
      const rows = aliasRows(n, R, r);
      for (let x = 0; x < n; x++) {
        const base = (r * n + x) * R * nc;
        for (let m = 0; m < R; m++) {
          let sr = 0, si = 0;
          for (let c = 0; c < nc; c++) {
            const ar = folded[c].re[r * n + x], ai = folded[c].im[r * n + x], wr = S.Wr[base + m * nc + c], wi = S.Wi[base + m * nc + c];
            sr += wr * ar - wi * ai; si += wr * ai + wi * ar;
          }
          re[rows[m] * n + x] = sr; im[rows[m] * n + x] = si;
        }
      }
    }
    return { re: re, im: im };
  };
  // many noise realisations: the standard deviation of the unfolded image at every pixel for acceleration R and for R = 1
  A.senseNoiseTest = function (maps, n, R, o) {
    const rho = o.rho, trials = o.trials || 200, sigma = o.sigma || 1, rng = E().rng(o.seed || 3);
    const run = RR => {
      const S = A.sense(maps, n, RR), ks = [], sum = new Float64Array(n * n), sq = new Float64Array(n * n);
      for (let c = 0; c < maps.nc; c++) ks.push(A.coilK(maps, rho, n, c));
      for (let t = 0; t < trials; t++) {
        const f = ks.map(k => A.foldedCoil(k, n, RR, sigma, rng)), u = A.senseUnfold(S, f, n);
        for (let i = 0; i < n * n; i++) { sum[i] += u.re[i]; sq[i] += u.re[i] * u.re[i]; }
      }
      const sd = new Float64Array(n * n);
      for (let i = 0; i < n * n; i++) { const m = sum[i] / trials; sd[i] = Math.sqrt(Math.max(0, (sq[i] - trials * m * m) / (trials - 1))); }
      return { S: S, sd: sd };
    };
    const a = run(R), b = run(1);
    return { sdR: a.sd, sd1: b.sd, g: a.S.g, S: a.S };
  };
  A.gStats = function (g, ref) {
    let s = 0, c = 0, mx = 0, mn = Infinity; const top = maxOf(ref);
    for (let i = 0; i < g.length; i++) if (ref[i] > 0.1 * top) { s += g[i]; c++; if (g[i] > mx) mx = g[i]; if (g[i] < mn) mn = g[i]; }
    return { mean: c ? s / c : NaN, max: mx, min: mn, n: c };
  };

  // ================================================================ the seven case models
  // A case is { id, group, title, controls, defaults, acq(P), render(P) -> { img, ref, nx, ny, dx, info, aux }, measure(P, R) -> { items, ok },
  // tiles(P, R), fixes [{ id, label, item, apply(P) }], wrong [{ id, label, why }], predict, physics, clue, sample(rng) }. Everything the page
  // shows comes from these functions; the page holds no physics of its own.
  const CASES = A.cases = {};
  A.ORDER = ['fold', 'trunc', 'par', 'cs', 'susc', 'ghost', 'zip'];
  const NN = 128, GATE = 0.2;
  const pctf = x => fmt.fix(100 * x, 1);
  const mapMemo = new Map(), senseMemo = new Map(), kMemo = new Map();
  const mapsFor = nc => { if (!mapMemo.has(nc)) mapMemo.set(nc, A.coilMaps(NN, nc)); return mapMemo.get(nc); };
  const senseFor = (nc, R) => { const k = nc + '/' + R; if (!senseMemo.has(k)) senseMemo.set(k, A.sense(mapsFor(nc), NN, R)); return senseMemo.get(k); };
  A.headPicture = function (B0, seq) {
    const sc = A.scene('head'), lab = A.labels(sc, NN, 240 / NN, 1);
    return A.paint(lab, A.values(B0 || 1.5, seq || SEQ_SE));
  };
  const copy = P => Object.assign({}, P);
  const check = items => ({ items: items, ok: items.every(it => it.value <= it.thr) });
  const num = (rng, lo, hi, step) => lo + step * rng.int(Math.floor((hi - lo) / step) + 1);

  // ---------------------------------------------------------------- fold-over
  CASES.fold = {
    id: 'fold', group: 'sampling', title: 'Fold-over', tab: 'Fold-over', kindName: 'Fold-over (aliasing)',
    controls: [
      { key: 'fov', type: 'slider', label: 'Field of view, phase direction', unit: 'mm', min: 140, max: 300, step: 5, cause: true },
      { key: 'pe', type: 'seg', label: 'Phase-encode direction', items: [['y', 'Front to back'], ['x', 'Left to right']] },
      { key: 'os', type: 'seg', num: true, label: 'Phase oversampling', items: [[1, 'Off'], [2, 'Twice']] }],
    defaults: { fov: 190, pe: 'y', os: 1 },
    acq: P => ({ px: P.fov / NN, py: P.fov / NN, nx: NN, ny: NN * P.os, nex: 1, bw: 200 * NN, TR: 600 }),
    *renderGen(P) {
      const n = NN, p = P.fov / n, sc = A.scene('head'), lab = yield* A.labelsGen(sc, 2 * n, p, 1), scene = A.paint(lab, A.values(1.5, SEQ_SE));
      yield;
      const img = A.fold(scene, n, { pe: P.pe, os: P.os }), ref = A.crop(scene, n), ext = A.extent(sc, P.pe);
      return { img: img, ref: ref, nx: n, ny: n, dx: p, info: { ext: ext, over: Math.max(0, ext - P.fov * P.os), score: A.foldScore(img, ref) } };
    },
    measure: (P, R) => check([{ key: 'score', label: 'Fold-over: share of the picture changed', value: R.info.score, thr: 0.02, format: v => pctf(v), unit: '%' }]),
    tiles: (P, R) => [{ key: 'ext', label: 'Head size along the phase direction', value: R.info.ext, unit: 'mm' }, { key: 'fov', label: 'Field of view that is sampled', value: P.fov * P.os, unit: 'mm' },
      { key: 'over', label: 'Part outside the field of view', value: R.info.over, unit: 'mm', sub: R.info.over > 0 ? 'It folds in from the opposite edge' : 'Nothing to fold in' }],
    fixes: [
      { id: 'fov', label: 'Enlarge the field of view', item: 'score', apply: (P, R) => Object.assign(copy(P), { fov: Math.min(300, Math.ceil((A.extent(A.scene('head'), P.pe) + 4) / 5) * 5) }) },
      { id: 'os', label: 'Switch on phase oversampling', item: 'score', apply: P => Object.assign(copy(P), { os: 2 }) },
      { id: 'swap', label: 'Swap the phase and read directions', item: 'score', apply: P => Object.assign(copy(P), { pe: P.pe === 'y' ? 'x' : 'y' }) }],
    wrong: [{ id: 'bw', label: 'Widen the receive bandwidth', why: 'Bandwidth sets how far fat is displaced along the read axis. It does not change how often k-space is sampled across the phase direction.' },
      { id: 'se', label: 'Change to a spin echo', why: 'The echo type changes contrast, not the spacing of the phase-encode lines.' }, { id: 'nex', label: 'Add averages', why: 'Averaging repeats the same undersampled lines, so the folded copy is still there.' }],
    predict: { prompt: 'How many millimetres of the head are outside the field of view along the phase direction?', unit: 'mm', tolerance: 8, actual: (P, R) => R.info.over },
    physics: 'The scanner samples k-space along the phase direction in steps of 1 / FOV. Sampling at that spacing makes the reconstructed image repeat every FOV, like a tiling, so tissue beyond half a field of view from the centre re-enters from the opposite edge on top of the true anatomy. Anything longer than the FOV in that direction folds, whatever the contrast. The read direction is protected because the receiver filters and oversamples it for free; the phase direction is not, because each extra line costs a whole repetition. Three cures: a larger field of view (bigger pixels), twice as many lines whose outer half is thrown away (oversampling: longer scan), or choosing the direction in which the object is shorter (free, but the other artefacts move with it).',
    clue: 'A piece of the head shows again on the opposite side of the picture, laid over the anatomy.',
    sample(rng) { const pe = rng.next() < 0.7 ? 'y' : 'x', ext = A.extent(A.scene('head'), pe); return { fov: Math.max(140, Math.floor((ext - 25 - 5 * rng.int(8)) / 5) * 5), pe: pe, os: 1 }; }
  };

  // ---------------------------------------------------------------- truncation ringing
  CASES.trunc = {
    id: 'trunc', group: 'sampling', title: 'Truncation ringing', tab: 'Ringing', kindName: 'Truncation ringing (Gibbs)',
    controls: [
      { key: 'M', type: 'seg', num: true, label: 'Phase-encode lines acquired', items: [[16, '16'], [32, '32'], [64, '64'], [128, '128']], cause: true },
      { key: 'win', type: 'seg', label: 'Filter on k-space (apodisation)', items: [['none', 'None'], ['hann', 'Hann'], ['hamming', 'Hamming'], ['gauss', 'Gaussian']] }],
    defaults: { M: 32, win: 'none' },
    acq(P) { const w = A.window(P.win, P.M); let s = 0, q = 0; for (const x of w) { s += x; q += x * x; } return { px: 240 / NN, py: 240 / P.M, nx: NN, ny: P.M, nex: 1, bw: 200 * NN, TR: 600, extra: s / Math.sqrt(P.M * q) }; },
    render(P) {
      const n = NN, ref = A.headPicture(1.5, SEQ_SE), img = A.truncate(ref, n, P.M, P.win), k = E().toKspace(img, n, n);
      const lo = n / 2 - P.M / 2, mask = new Uint8Array(n); for (let j = lo; j < lo + P.M; j++) mask[j] = 1;
      const st = A.stepRinging(P.M, P.win), res = A.apodResolution(P.win, P.M);
      return { img: img, ref: ref, nx: n, ny: n, dx: 240 / n, info: { ring: A.edgeRinging(n, P.M, P.win), over: st.overshoot, fwhm: res, fwhmMm: res * 240 / P.M, period: 2 * NN / P.M }, aux: { kind: 'k', k: k, mask: mask } };
    },
    measure: (P, R) => check([{ key: 'ring', label: 'Ripple beside a sharp edge, share of the step', value: R.info.ring, thr: 0.02, format: v => pctf(v), unit: '%' }]),
    tiles: (P, R) => [{ key: 'over', label: 'Edge overshoot of a sharp step', value: pctf(R.info.over), unit: '% of the step', sub: 'About 9 % with no filter' },
      { key: 'period', label: 'Ripple period', value: R.info.period, unit: 'display pixels', sub: 'Two acquired pixels' },
      { key: 'fwhm', label: 'Width of the point-spread function', value: R.info.fwhmMm, unit: 'mm', sub: fmt.sig(R.info.fwhm, 3) + ' acquired pixels' }],
    fixes: [{ id: 'lines', label: 'Acquire all 128 lines', item: 'ring', apply: P => Object.assign(copy(P), { M: 128 }) },
      { id: 'apod', label: 'Filter k-space with a Hamming window', item: 'ring', apply: P => Object.assign(copy(P), { win: 'hamming' }) }],
    wrong: [{ id: 'fov', label: 'Enlarge the field of view', why: 'A larger field of view makes the pixels bigger. The abrupt end of k-space, which makes the ripple, stays.' },
      { id: 'bw', label: 'Widen the receive bandwidth', why: 'Bandwidth acts on the read direction. The ripple here comes from too few phase-encode lines.' }],
    predict: null,
    physics: 'Reconstruction treats the measured k-space as if it stopped abruptly at the last line. A sharp cut in k-space multiplies the true spectrum by a box, and in the image that is a convolution with a sinc: every edge is surrounded by ripples that overshoot by about 9 % of the step, however many lines are kept, and whose period is two acquired pixels. With fewer lines the ripples are wider and easier to see; with a full matrix they fall on the zero crossings and almost vanish. Weighting k-space with a smooth window (apodisation) tapers the cut and removes the ripple, at the price of a wider point-spread function, meaning blurring.',
    clue: 'Fine, parallel bands alternate in brightness just outside the sharp edges of the head, running along one direction only.',
    sample(rng) { return { M: [16, 32, 32, 64][rng.int(4)], win: 'none' }; }
  };

  // ---------------------------------------------------------------- noise amplification in parallel imaging
  CASES.par = {
    id: 'par', group: 'sampling', title: 'Parallel-imaging noise', tab: 'Parallel imaging', kindName: 'Parallel-imaging noise (g-factor)',
    controls: [
      { key: 'R', type: 'seg', num: true, label: 'Acceleration factor R', items: [[1, '1'], [2, '2'], [4, '4'], [8, '8']], cause: true },
      { key: 'nc', type: 'seg', num: true, label: 'Coil elements', items: [[4, '4'], [8, '8'], [16, '16']] }],
    defaults: { R: 4, nc: 8 },
    acq: P => ({ px: 240 / NN, py: 240 / NN, nx: NN, ny: NN / P.R, nex: 1, bw: 200 * NN, TR: 600, extra: 1 / A.gStats(senseFor(P.nc, P.R).g, A.headPicture(1.5, SEQ_SE)).mean }),
    *renderGen(P) {
      const n = NN, rho = A.headPicture(1.5, SEQ_SE), ks = [], key = P.nc, m = mapsFor(P.nc);
      yield;
      const S = senseFor(P.nc, P.R);
      yield;
      if (!kMemo.has(key)) { for (let c = 0; c < P.nc; c++) { ks.push(A.coilK(m, rho, n, c)); yield; } kMemo.set(key, ks); }
      const K = kMemo.get(key), sigma = 0.03 * n * meanOf(rho), rng = E().rng(7), folded = [];       // noise: about 3 % of the mean signal in each coil image of the full scan
      for (const k of K) { folded.push(A.foldedCoil(k, n, P.R, sigma, rng)); yield; }
      const u = A.senseUnfold(S, folded, n), img = new Float32Array(n * n);
      for (let i = 0; i < n * n; i++) img[i] = Math.hypot(u.re[i], u.im[i]);
      const gs = A.gStats(S.g, rho);
      return { img: img, ref: rho, nx: n, ny: n, dx: 240 / n, info: { gmean: gs.mean, gmax: gs.max, snr: 1 / (gs.mean * Math.sqrt(P.R)), snrMin: 1 / (gs.max * Math.sqrt(P.R)) }, aux: { kind: 'img', data: S.g, label: 'g-factor map', unit: 'g', map: 'hot', lo: 1, hi: Math.max(1.5, Math.min(6, gs.max)) } };
    },
    measure: (P, R) => check([{ key: 'g', label: 'Worst noise amplification, g', value: R.info.gmax, thr: 1.5, format: v => (v >= 99 ? '> 50' : fmt.sig(v, 3)), unit: '' }]),
    tiles: (P, R) => [{ key: 'gmean', label: 'Mean g over the head', value: R.info.gmean >= 99 ? '> 50' : R.info.gmean, unit: '' }, { key: 'snr', label: 'Signal-to-noise against the full scan', value: R.info.snr, unit: '×', sub: '1 / (g √R), mean' },
      { key: 'snrmin', label: 'Worst pixel, signal-to-noise against the full scan', value: R.info.snrMin, unit: '×', sub: 'Where g is largest' }],
    fixes: [{ id: 'lessR', label: 'Lower the acceleration until the worst g is under 1.5', item: 'g', apply(P) { for (const R of [8, 4, 2, 1]) if (R <= P.R && A.gStats(senseFor(P.nc, R).g, A.headPicture(1.5, SEQ_SE)).max <= 1.5) return Object.assign(copy(P), { R: R }); return Object.assign(copy(P), { R: 1 }); } }],
    wrong: [{ id: 'coils', label: 'Add more elements around the same ring', why: 'In this model 16 elements on the same ring give almost the same g at R = 4 as 8: the new elements see the head from the same directions, so they do not separate the folded pixels.' },
      { id: 'bw', label: 'Widen the receive bandwidth', why: 'Bandwidth does not enter the unfolding. It only changes the noise per pixel.' }],
    predict: { prompt: 'By what factor does the mean signal-to-noise fall below the fully sampled scan?', unit: '×', relative: true, tolerance: 0.2, actual: (P, R) => R.info.snr },
    physics: 'To go faster the scanner skips phase-encode lines: R times fewer lines folds the image R times over. A coil array can unfold it because each element sees the folded pixels with a different weight, and a least-squares fit using the measured coil sensitivities separates them. Skipping lines already costs a factor of √R in signal-to-noise, since fewer samples are averaged. The fit costs more wherever the elements see the folded pixels almost alike: the noise is multiplied by the g-factor, so SNR = full / (g √R), with g never below 1. The result is not uniform: noise piles up deep inside the object, far from every element, and grows quickly as R approaches the number of independent views.',
    clue: 'The picture is the right shape and unfolded, but grainy with the noise worst in the middle of the head.',
    sample(rng) { return { R: 4, nc: [4, 8][rng.int(2)] }; }
  };

  // ---------------------------------------------------------------- chemical shift of the first kind and the opposed-phase boundary
  CASES.cs = {
    id: 'cs', group: 'field', title: 'Chemical shift', tab: 'Chemical shift', kindName: 'Chemical shift or opposed phase',
    controls: [
      { key: 'b0', type: 'seg', num: true, label: 'Field strength', items: [[1.5, '1.5 T'], [3, '3 T']], cause: true },
      { key: 'bwpp', type: 'slider', label: 'Bandwidth per pixel', unit: 'Hz', min: 50, max: 800, step: 10, cause: true },
      { key: 'seq', type: 'seg', label: 'Sequence', items: [['se', 'Spin echo'], ['gre', 'Gradient echo']] },
      { key: 'te', type: 'slider', label: 'Echo time (gradient echo)', unit: 'ms', min: 1, max: 12, step: 0.1 },
      { key: 'fatsat', type: 'toggle', label: 'Fat suppression' }],
    defaults: { b0: 1.5, bwpp: 100, seq: 'se', te: 4.5, fatsat: false },
    acq: P => ({ px: 360 / NN, py: 360 / NN, nx: NN, ny: NN, nex: 1, bw: P.bwpp * NN, TR: P.seq === 'gre' ? 100 : 500, note: P.fatsat ? 'Fat suppression adds a pulse before every excitation and needs a uniform field.' : '' }),
    *renderGen(P) {
      const n = NN, p = 360 / n, sc = A.scene('body'), lab = yield* A.labelsGen(sc, n, p, 4), gre = P.seq === 'gre', mr = E();
      const seq = gre ? { kind: 'gre', TR: 100, TE: P.te, flip: 70 } : { kind: 'se', TR: 500, TE: 20 }, v = A.values(P.b0, seq);
      const W = A.paint(lab, Object.assign({}, v, { fat: 0 })), F = A.paint(lab, { fat: v.fat * (P.fatsat ? 0.05 : 1) });
      yield;
      const df = mr.fatWaterHz(P.b0), s = df / P.bwpp, phi = gre ? 2 * PI * df * P.te / 1000 : 0, img = A.csImage(W, F, n, s, phi), ref = new Float32Array(n * n);
      for (let i = 0; i < ref.length; i++) ref[i] = W[i] + F[i];
      const Wi = A.paint(lab, { muscle: 1, wm: 1, gm: 1, csf: 1, lesion: 1 }), Fi = A.paint(lab, { fat: 1 });
      let a = 0, b = 0;
      for (let i = 0; i < ref.length; i++) if (Wi[i] > 0.15 && Fi[i] > 0.15) { a += Math.hypot(W[i] + F[i] * Math.cos(phi), F[i] * Math.sin(phi)); b += W[i] + F[i]; }
      return { img: img, ref: ref, nx: n, ny: n, dx: p, info: { df: df, shift: s, shiftMm: s * p, dip: b ? Math.max(0, 1 - a / b) : 0, opp: A.oppositeTE(df), inph: A.inPhaseTE(df), weighted: s * (P.fatsat ? 0.05 : 1) } };
    },
    measure: (P, R) => check([{ key: 'shift', label: 'Fat displacement times the fat signal left (pixels)', value: R.info.weighted, thr: 1, format: v => fmt.sig(v, 3), unit: 'px' },
      { key: 'dip', label: 'Dark line at fat-water boundaries', value: R.info.dip, thr: 0.25, format: v => pctf(v), unit: '%' }]),
    tiles: (P, R) => [{ key: 'df', label: 'Fat-water frequency difference', value: R.info.df, unit: 'Hz', sub: BL.mr.FAT_WATER_PPM + ' ppm, typical' }, { key: 'shiftpx', label: 'Fat displacement', value: R.info.shift, unit: 'pixels', sub: fmt.sig(R.info.shiftMm, 3) + ' mm' },
      { key: 'opp', label: 'First opposed-phase echo time', value: R.info.opp, unit: 'ms', sub: '1 / (2 Δf)' }, { key: 'inph', label: 'First in-phase echo time', value: R.info.inph, unit: 'ms', sub: '1 / Δf' }],
    fixes: [{ id: 'bw', label: 'Raise the bandwidth per pixel', item: 'shift', apply: P => Object.assign(copy(P), { bwpp: Math.min(800, Math.ceil(1.5 * E().fatWaterHz(P.b0) / 10) * 10) }) },
      { id: 'fatsat', label: 'Suppress the fat signal', item: 'shift', apply: P => Object.assign(copy(P), { fatsat: true }) },
      { id: 'inphase', label: 'Use the first in-phase echo time', item: 'dip', apply: P => Object.assign(copy(P), { seq: 'gre', te: Math.round(A.inPhaseTE(E().fatWaterHz(P.b0)) * 10) / 10 }) }],
    wrong: [{ id: 'os', label: 'Switch on phase oversampling', why: 'The fat displacement is along the read direction, where oversampling is already free. Phase oversampling does not touch it.' },
      { id: 'swap', label: 'Swap the phase and read directions', why: 'The displacement moves to the other axis but stays just as large in pixels.' }, { id: 'nex', label: 'Add averages', why: 'Averaging repeats the same displacement.' }],
    predict: { prompt: 'How many pixels is the fat displaced from the water, with the settings now on the page?', unit: 'pixels', relative: true, tolerance: 0.2, actual: (P, R) => R.info.shift },
    get physics() { const mr = E(); return 'Fat protons resonate a few parts per million below water, by ' + mr.FAT_WATER_PPM + ' ppm of the field (a typical value): ' + fmt.sig(mr.fatWaterHz(1.5), 3) + ' Hz at 1.5 T and ' + fmt.sig(mr.fatWaterHz(3), 3) + ' Hz at 3 T. The readout gradient turns frequency into position, so the scanner draws fat displaced along the read axis by that difference divided by the bandwidth per pixel. Where the displaced fat overlaps water the picture is bright; where it leaves a gap it is dark. Doubling the field doubles the displacement in pixels, and doubling the bandwidth halves it, at the cost of 1 / √2 in signal-to-noise. In gradient echo the two signals also drift in phase with echo time: opposed after 1 / (2 Δf), in phase after 1 / Δf. At an opposed-phase echo time every voxel that holds both fat and water loses signal, which draws a dark line around organs set in fat.'; },
    clue: 'A bright band on one side of the fat and a dark band on the other, or thin dark lines wherever an organ meets fat.',
    sample(rng) {
      const b0 = rng.next() < 0.5 ? 1.5 : 3, df = E().fatWaterHz(b0);
      if (rng.next() < 0.5) return { b0: b0, bwpp: Math.max(50, Math.round(df / (2 + rng.int(4)) / 10) * 10), seq: 'se', te: 4.5, fatsat: false };
      return { b0: b0, bwpp: Math.min(800, Math.ceil(4 * df / 10) * 10), seq: 'gre', te: Math.round(A.oppositeTE(df) * (1 + 2 * rng.int(2)) * 10) / 10, fatsat: false };
    }
  };

  // ---------------------------------------------------------------- susceptibility
  const SUSC = { cx: -30, cy: 15, r: 6 };
  CASES.susc = {
    id: 'susc', group: 'field', title: 'Susceptibility', tab: 'Susceptibility', kindName: 'Susceptibility (signal loss and displacement)',
    controls: [
      { key: 'dchi', type: 'slider', label: 'Susceptibility difference of the inclusion', unit: 'ppm', min: 5, max: 300, step: 5, cause: true },
      { key: 'b0', type: 'seg', num: true, label: 'Field strength', items: [[1.5, '1.5 T'], [3, '3 T']] },
      { key: 'seq', type: 'seg', label: 'Sequence', items: [['gre', 'Gradient echo'], ['se', 'Spin echo']] },
      { key: 'te', type: 'slider', label: 'Echo time', unit: 'ms', min: 5, max: 50, step: 1 },
      { key: 'bwpp', type: 'slider', label: 'Bandwidth per pixel', unit: 'Hz', min: 100, max: 800, step: 10 }],
    defaults: { dchi: 40, b0: 1.5, seq: 'gre', te: 25, bwpp: 150 },
    acq: P => ({ px: 240 / NN, py: 240 / NN, nx: NN, ny: NN, nex: 1, bw: P.bwpp * NN, TR: P.seq === 'gre' ? 200 : 600 }),
    *renderGen(P) {
      const n = NN, p = 240 / n, sc = A.scene('head', { inclusion: SUSC }), lab = yield* A.labelsGen(sc, n, p, 4), se = P.seq === 'se';
      const seq = se ? { kind: 'se', TR: 600, TE: P.te } : { kind: 'gre', TR: 200, TE: P.te, flip: 30 }, vals = A.values(P.b0, seq), field = A.dipole(P.dchi, P.b0, SUSC.r, SUSC.cx, SUSC.cy);
      const img = yield* A.suscGen(lab, vals, field, { bwpp: P.bwpp, te: P.te, se: se }), ref = yield* A.suscGen(lab, vals, null, { bwpp: P.bwpp, te: P.te, se: se });
      let a = 0, b = 0;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = (i + 0.5 - n / 2) * p - SUSC.cx, y = (n / 2 - j - 0.5) * p - SUSC.cy; if (x * x + y * y < 900) { a += img[j * n + i]; b += ref[j * n + i]; } }
      const dB = Math.abs(field(SUSC.cx, SUSC.cy + 2 * SUSC.r)), fmap = new Float32Array(n * n);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) fmap[j * n + i] = field((i + 0.5 - n / 2) * p, (n / 2 - j - 0.5) * p);
      return { img: img, ref: ref, nx: n, ny: n, dx: p, info: { dB: dB, df: E().GAMMA_BAR * dB, disp: A.displacementPx(dB, P.bwpp), dispMm: A.displacementPx(dB, P.bwpp) * p, loss: b > 0 ? Math.max(0, 1 - a / b) : 0 }, aux: { kind: 'img', data: fmap, label: 'Field error map (µT)', unit: 'µT', map: 'gray' } };
    },
    measure: (P, R) => check([{ key: 'loss', label: 'Signal lost within 30 mm of the inclusion', value: R.info.loss, thr: 0.15, format: v => pctf(v), unit: '%' },
      { key: 'disp', label: 'Displacement along the read axis at two radii', value: R.info.disp, thr: 1, format: v => fmt.sig(v, 3), unit: 'px' }]),
    tiles: (P, R) => [{ key: 'dB', label: 'Field error at two radii, on the axis of B0', value: R.info.dB, unit: 'µT' }, { key: 'df', label: 'Frequency error there', value: R.info.df, unit: 'Hz' },
      { key: 'dispt', label: 'Displacement there', value: R.info.disp, unit: 'pixels', sub: fmt.sig(R.info.dispMm, 3) + ' mm: frequency error ÷ bandwidth per pixel' }],
    fixes: [{ id: 'se', label: 'Change to a spin echo', item: 'loss', apply: P => Object.assign(copy(P), { seq: 'se' }) },
      { id: 'te', label: 'Shorten the echo time to 5 ms', item: 'loss', apply: P => Object.assign(copy(P), { te: 5 }) },
      { id: 'bw', label: 'Raise the bandwidth per pixel', item: 'disp', apply: P => Object.assign(copy(P), { bwpp: Math.min(800, Math.ceil(E().GAMMA_BAR * A.dipole(P.dchi, P.b0, SUSC.r, SUSC.cx, SUSC.cy)(SUSC.cx, SUSC.cy + 2 * SUSC.r) / 0.7 / 10) * 10) }) }],
    wrong: [{ id: 'os', label: 'Switch on phase oversampling', why: 'The loss and displacement come from the local field error, not from the sampling of the phase direction.' },
      { id: 'fat', label: 'Suppress the fat signal', why: 'Fat suppression changes which tissue gives signal. It does not repair a field error.' }],
    predict: { prompt: 'How many pixels is signal displaced along the read axis at two radii from the inclusion centre, on the axis of B0?', unit: 'pixels', relative: true, tolerance: 0.2, actual: (P, R) => R.info.disp },
    physics: 'Tissue next to a material of different magnetic susceptibility (an air pocket, a metal clip) is in a distorted field: for a small sphere the error falls off as 1 / r³ and changes sign around it. A field error ΔB shifts the local frequency by ΔB times the proton gyromagnetic ratio over 2π which the readout gradient reads as a position, so signal is displaced along the read axis by that frequency error divided by the bandwidth per pixel, piling up where the shift compresses the map and leaving a gap where it stretches it. The field also varies across a voxel, so the spins dephase, and the longer the echo time the more complete the dephasing: a gradient echo loses the signal increasingly with TE. A spin echo refocuses static dephasing and recovers it, but the displacement stays.',
    clue: 'A dark void with a bright pile-up beside it, near something that disturbs the field, with the surrounding anatomy bent along one axis.',
    sample(rng) {
      const b0 = rng.next() < 0.5 ? 1.5 : 3;
      if (rng.next() < 0.5) return { dchi: num(rng, 40, 80, 10), b0: b0, seq: 'gre', te: num(rng, 20, 35, 5), bwpp: 800 };
      return { dchi: num(rng, 40, 60, 10), b0: b0, seq: 'se', te: 20, bwpp: num(rng, 80, 130, 10) };
    }
  };

  // ---------------------------------------------------------------- ghosts from periodic motion
  CASES.ghost = {
    id: 'ghost', group: 'motion', title: 'Motion ghosts', tab: 'Motion ghosts', kindName: 'Motion ghosts',
    controls: [
      { key: 'amp', type: 'slider', label: 'Motion amplitude', unit: 'mm', min: 0, max: 10, step: 0.5, cause: true },
      { key: 'fm', type: 'slider', label: 'Motion frequency', unit: 'Hz', min: 0.1, max: 1.2, step: 0.05, cause: true },
      { key: 'TR', type: 'slider', label: 'Repetition time', unit: 'ms', min: 100, max: 1500, step: 10 },
      { key: 'nex', type: 'seg', num: true, label: 'Averages', items: [[1, '1'], [2, '2'], [4, '4']] },
      { key: 'pe', type: 'seg', label: 'Phase-encode direction', items: [['y', 'Front to back'], ['x', 'Left to right']] },
      { key: 'trigger', type: 'toggle', label: 'Trigger the acquisition on the motion' }, { key: 'fatsat', type: 'toggle', label: 'Suppress the moving fat' }],
    defaults: { amp: 4, fm: 0.25, TR: 500, nex: 1, pe: 'y', trigger: false, fatsat: false },
    acq: P => ({ px: 360 / NN, py: 360 / NN, nx: NN, ny: NN, nex: P.nex, bw: 200 * NN, TR: P.TR, note: P.fatsat ? 'Fat suppression adds a pulse before every excitation and removes the bright fat signal.' : P.trigger ? 'Lines are acquired only in a window of each cycle, so the scan waits for the motion.' : '' }),
    time: (P, a) => (P.trigger ? A.triggeredTime(NN, P.nex, P.TR, P.fm, GATE) : P.TR * NN * P.nex / 1000),
    render(P) {
      const n = NN, p = 360 / n, sc = A.scene('body'), lab = A.labels(sc, n, p, 1), v = A.values(1.5, SEQ_SE), f = P.fatsat ? 0.05 : 1;
      let stat = A.paint(lab, Object.assign({}, v, { fat: 0 })), mov = A.paint(lab, { fat: v.fat * f });
      const ref = new Float32Array(n * n); for (let i = 0; i < ref.length; i++) ref[i] = stat[i] + mov[i];
      const tr = P.pe === 'x';
      if (tr) { stat = transpose(stat, n); mov = transpose(mov, n); }
      let img = A.motionImage(stat, mov, n, { p: p, amp: P.amp, fm: P.fm, TR: P.TR, nex: P.nex, along: tr ? 'read' : 'pe', gate: P.trigger ? GATE : 0 });
      if (tr) img = transpose(img, n);
      const ratio = A.ghostRatio(img, ref, A.backgroundMask(ref, n, 3)), sp = A.ghostSpacing(P.TR, P.nex, n, P.fm);
      return { img: img, ref: ref, nx: n, ny: n, dx: p, info: { ratio: ratio, spacing: Math.abs(sp), spacingMm: Math.abs(sp) * p, raw: P.TR * P.nex * n * P.fm / 1000, period: 1 / P.fm, time: CASES.ghost.time(P) } };
    },
    measure: (P, R) => check([{ key: 'ratio', label: 'Ghost signal in the background, share of the object signal', value: R.info.ratio, thr: 0.03, format: v => pctf(v), unit: '%' }]),
    tiles: (P, R) => [{ key: 'spacing', label: 'Ghost spacing', value: R.info.spacing, unit: 'pixels', sub: fmt.sig(R.info.spacingMm, 3) + ' mm, TR × averages × lines × frequency = ' + fmt.sig(R.info.raw, 4) + ', modulo 128' },
      { key: 'period', label: 'Motion period', value: R.info.period, unit: 's' }],
    fixes: [{ id: 'trigger', label: 'Trigger the acquisition on the motion', item: 'ratio', apply: P => Object.assign(copy(P), { trigger: true }) },
      { id: 'fatsat', label: 'Suppress the moving fat', item: 'ratio', apply: P => Object.assign(copy(P), { fatsat: true }) }],
    wrong: [{ id: 'swap', label: 'Swap the phase and read directions', why: 'Motion along the new read axis still smears the edges between lines. In this model it roughly halves the ghosts with the default settings but leaves them well above the limit.' },
      { id: 'bw', label: 'Widen the receive bandwidth', why: 'The ghost is set by the time between phase-encode lines, not by the readout bandwidth.' },
      { id: 'os', label: 'Switch on phase oversampling', why: 'Oversampling stops wrap-around. Ghosts from motion are still copied across the phase direction.' }],
    predict: { prompt: 'How many pixels from the true image does the first ghost fall (TR × averages × 128 lines × motion frequency, folded into the matrix)?', unit: 'pixels', tolerance: 2, actual: (P, R) => R.info.spacing },
    physics: 'Each phase-encode line is measured at a different moment, so a structure that moves while the lines are acquired is in a different place for every line: its k-space data pick up a phase error equal to 2π times the line\'s phase-encode frequency times the displacement then. If the motion is periodic those errors repeat, and a repeating modulation across the lines turns into copies of the structure in the image. This page assumes the averages of each line are taken back to back, so successive lines are TR × averages apart; the ghost spacing in pixels is TR × averages × lines × motion frequency, folded into the matrix (with one average, TR × lines × frequency). The ghosts lie along the phase direction only. Triggering the acquisition on the cycle, or removing the bright moving tissue, takes away the cause.',
    clue: 'Faint copies of the bright fat repeat across the picture along one direction, even in the air outside the body.',
    sample(rng) {
      for (;;) {
        const P = { amp: num(rng, 3, 6, 0.5), fm: num(rng, 0.2, 0.6, 0.05), TR: num(rng, 200, 1000, 100), nex: 1 + rng.int(2), pe: 'y', trigger: false, fatsat: false }, s = Math.abs(A.ghostSpacing(P.TR, P.nex, NN, P.fm));
        if (s >= 10 && s <= 54) return P;
      }
    }
  };

  // ---------------------------------------------------------------- the RF-interference zipper
  CASES.zip = {
    id: 'zip', group: 'motion', title: 'RF zipper', tab: 'RF zipper', kindName: 'RF interference (zipper)',
    controls: [
      { key: 'f', type: 'slider', label: 'Interference frequency from the centre', unit: 'kHz', min: -15, max: 15, step: 0.1, cause: true },
      { key: 'amp', type: 'slider', label: 'Interference strength', unit: '% of signal', min: 0, max: 40, step: 1, cause: true },
      { key: 'bwpp', type: 'slider', label: 'Bandwidth per pixel', unit: 'Hz', min: 80, max: 400, step: 10 },
      { key: 'door', type: 'toggle', label: 'Room shield closed and sealed' }],
    defaults: { f: 6.4, amp: 12, bwpp: 250, door: false },
    acq: P => ({ px: 240 / NN, py: 240 / NN, nx: NN, ny: NN, nex: 1, bw: P.bwpp * NN, TR: 600, note: 'A lower bandwidth makes fat shift further in pixels (' + fmt.sig(E().fatWaterHz(1.5) / P.bwpp, 3) + ' pixels at 1.5 T).' }),
    render(P) {
      const n = NN, ref = A.headPicture(1.5, SEQ_SE), bw = P.bwpp * n, amp = P.amp / 100 * (P.door ? 0.02 : 1), img = A.zipper(ref, n, { fOff: P.f * 1000, bw: bw, amp: amp, seed: 5 }), st = A.stripe(img, ref, n);
      const inBand = Math.abs(P.f * 1000) <= bw / 2, k = E().toKspace(img, n, n);
      return { img: img, ref: ref, nx: n, ny: n, dx: 240 / n, info: { amp: st.amp, col: st.col, pixel: A.zipperPixel(n, P.f * 1000, bw), inBand: inBand, bw: bw }, aux: { kind: 'k', k: k, mask: null } };
    },
    measure: (P, R) => check([{ key: 'amp', label: 'Stripe strength, share of the object signal', value: R.info.amp, thr: 0.02, format: v => pctf(v), unit: '%' }]),
    tiles: (P, R) => [{ key: 'bw', label: 'Receive bandwidth', value: R.info.bw / 1000, unit: 'kHz', sub: fmt.sig(P.bwpp, 3) + ' Hz per pixel × 128' }, { key: 'pix', label: 'Pixel column of the interference', value: R.info.inBand ? R.info.pixel : 'outside the band', unit: R.info.inBand ? 'column' : '', sub: 'centre + frequency / bandwidth per pixel' },
      { key: 'found', label: 'Column with most stripe energy', value: R.info.amp > 0.0005 ? R.info.col : '–', unit: R.info.amp > 0.0005 ? 'column' : '' }],
    fixes: [{ id: 'shield', label: 'Close and seal the room shield', item: 'amp', apply: P => Object.assign(copy(P), { door: true }) },
      { id: 'narrow', label: 'Narrow the bandwidth until the interference is outside it', item: 'amp', apply: P => Object.assign(copy(P), { bwpp: Math.max(80, Math.floor(2 * Math.abs(P.f * 1000) * 0.9 / NN / 10) * 10) }) }],
    wrong: [{ id: 'os', label: 'Switch on phase oversampling', why: 'The stripe is at a fixed read frequency in every line. Oversampling the phase direction does not move it.' },
      { id: 'nex', label: 'Add averages', why: 'The interference is present in every average, so it does not average away like random noise.' }],
    predict: { prompt: 'In which pixel column (0 to 127) will the zipper appear?', unit: 'column', tolerance: 3, actual: (P, R) => R.info.pixel },
    physics: 'A narrow-band radiofrequency signal that leaks into the receiver, from a door left open or an electronic device in the room, is added to the real signal during every readout. A steady sine at one frequency is read by the readout gradient as one position, so after reconstruction it lands in one pixel column: at the centre plus the offset from the centre frequency divided by the bandwidth per pixel. The same frequency is present in every line, with a different phase each time, so the column fills the whole picture along the phase direction as a line of speckled stripe. It is not part of the object: moving the receive bandwidth moves it, and a bandwidth that excludes it removes it. The cure is to find and stop the source or restore the shielding.',
    clue: 'One narrow vertical stripe of speckle runs from top to bottom through the picture, at a fixed column.',
    sample(rng) { return { f: num(rng, -12, 12, 0.4), amp: num(rng, 10, 25, 5), bwpp: 250, door: false }; }
  };

  // every case has a generator renderGen(P) (sliced by the page) and a plain render(P) that runs it through (used by tests and the draw)
  for (const id of A.ORDER) { const c = CASES[id]; if (!c.renderGen) { const r = c.render; c.renderGen = function* (P) { return r.call(c, P); }; } else c.render = function (P) { return runSync(c.renderGen(P)); }; }

  // ---------------------------------------------------------------- shared case helpers
  A.cost = function (id, P) {
    const C = CASES[id], a = C.acq(P), a0 = C.acq(C.defaults);
    const t = C.time ? C.time(P, a) : a.TR * a.ny * (a.nex || 1) / 1000, t0 = C.time ? C.time(C.defaults, a0) : a0.TR * a0.ny * (a0.nex || 1) / 1000;
    return { time: t, timeRel: t / t0, snr: A.snrRel(a) * (a.extra || 1) / (A.snrRel(a0) * (a0.extra || 1)), pixel: a.px, pixelY: a.py, note: a.note || '' };
  };
  // "scan time x2.0, signal-to-noise x1.41, pixel 1.9 -> 3.8 mm" for a change from P0 to P1
  A.costText = function (id, P0, P1) {
    const a = A.cost(id, P0), b = A.cost(id, P1), r = (x, y) => (y / x), f = x => (x >= 10 ? fmt.fix(x, 0) : fmt.sig(x, 2));
    let s = 'Scan time ×' + f(r(a.time, b.time)) + ' (' + fmt.sig(b.time, 3) + ' s); signal-to-noise ×' + f(r(a.snr, b.snr)) + '; pixel ' + fmt.sig(a.pixel, 3) + (Math.abs(a.pixelY - a.pixel) > 1e-9 || Math.abs(b.pixelY - b.pixel) > 1e-9 ? ' × ' + fmt.sig(a.pixelY, 3) : '') + ' → ' + fmt.sig(b.pixel, 3) + (Math.abs(b.pixelY - b.pixel) > 1e-9 ? ' × ' + fmt.sig(b.pixelY, 3) : '') + ' mm.';
    if (b.note) s += ' ' + b.note;
    return s;
  };
  A.names = {}; A.ORDER.forEach(id => { A.names[id] = CASES[id].kindName; });
  // the seeded "Name the artefact" draw: the same seed always gives the same artefact, settings and picture
  A.drawParams = function (seed) { const rng = E().rng(seed), id = A.ORDER[rng.int(A.ORDER.length)]; return { seed: seed, id: id, P: CASES[id].sample(rng) }; };
  A.draw = function (seed) { const d = A.drawParams(seed), C = CASES[d.id], R = C.render(d.P); return Object.assign(d, { R: R, measure: C.measure(d.P, R) }); };

  // ================================================================ the page: part 5 of the MR physics lab
  const PRE = 'mrphys-artefacts-';
  const GROUPS = {
    sampling: { preset: 'artefacts-sampling', cases: ['fold', 'trunc', 'par'] },
    field: { preset: 'artefacts-field', cases: ['cs', 'susc'] },
    motion: { preset: 'artefacts-motion', cases: ['ghost', 'zip'] },
  };
  const GROUP_OF = { 'artefacts-sampling': 'sampling', 'artefacts-field': 'field', 'artefacts-motion': 'motion', 'artefacts-name': 'name' };
  const M_UNFOLD = 'mrphys-artefacts-unfold', M_FAT = 'mrphys-artefacts-fat', M_NAME = 'mrphys-artefacts-detective';
  const MISSION_SEEDS = [1, 2, 4, 6];
  A.MISSION_SEEDS = MISSION_SEEDS;
  const missions = () => BL.missions || null;
  const mstep = (id, i) => { try { const m = missions(); return m ? m.step(id, i) : false; } catch (e) { console.error(e); return false; } };
  const mdone = (id, o) => { try { const m = missions(); return m ? m.complete(id, o) : false; } catch (e) { console.error(e); return false; } };
  const fnum = v => (typeof v === 'number' ? (v >= 99 ? '> 50' : fmt.sig(v, 3)) : String(v));
  let LIVE = null;
  A.live = () => (LIVE ? { id: LIVE.id, P: Object.assign({}, LIVE.P), R: LIVE.R, M: LIVE.M } : null);
  A.busy = () => !!(LIVE && LIVE.busy);

  function enterPart(wb, presetId, ctx) {
    const gk = GROUP_OF[presetId] || 'sampling';
    return gk === 'name' ? enterGame(wb, ctx) : enterGallery(wb, GROUPS[gk], gk, ctx);
  }

  // ---------------------------------------------------------------- the gallery: one artefact at a time, cause on a slider, a fix, its costs
  function enterGallery(wb, G, gk, ctx) {
    const ui = BL.ui, MP = BL.mrphys;
    const pickBox = h('div', { class: 'mrphys-art-pick' }), railBox = h('div', { class: 'mrphys-art-rail' }), stageBox = h('div', { class: 'mrphys-art-stage' });
    let cur = null;
    const pick = ui.seg({ id: PRE + 'pick', label: 'Artefact', items: G.cases.map(id => [id, CASES[id].tab]), value: G.cases[0], block: true, onChange: v => mount(v) });
    wb.rail.appendChild(ui.group('Which artefact', [pick]));
    wb.rail.appendChild(railBox); wb.stage.appendChild(stageBox);
    ctx.onLeave(() => { unmount(); LIVE = null; });

    function unmount() {
      if (!cur) return;
      for (const x of cur.own) { try { x.destroy(); } catch (e) { console.error(e); } }
      if (cur.job) cur.job.stop();
      cur = null; BL.clear(railBox); BL.clear(stageBox); BL.clear(wb.tiles); BL.clear(wb.panels);
    }
    function mount(id) {
      unmount();
      const C = CASES[id], S = { id: id, C: C, P: copy(C.defaults), R: null, M: null, ctl: {}, tiles: {}, own: [], pend: false, undo: null, pred: null, seenBad: false, revealed: false, predLevel: null };
      cur = S; LIVE = S;
      const cid = PRE + id + '-';
      const mk = c => {
        const o = { id: cid + c.key, label: c.label, value: S.P[c.key], onChange: v => { S.P[c.key] = c.num ? +v : v; S.undo = null; S.fixNote.textContent = ''; request(S, 'user'); } };
        if (c.type === 'seg') return ui.seg(Object.assign(o, { items: c.items, block: c.items.length > 2 }));
        if (c.type === 'toggle') return ui.toggle(o);
        return ui.slider(Object.assign(o, { unit: c.unit, min: c.min, max: c.max, step: c.step }));
      };
      const cause = [], other = [];
      for (const c of C.controls) { S.ctl[c.key] = mk(c); (c.cause ? cause : other).push(S.ctl[c.key]); }
      railBox.appendChild(ui.group('The cause', cause));
      if (other.length) railBox.appendChild(ui.group('Scan settings', other));
      // the fix
      S.fixNote = h('p', { class: 'mrphys-art-fixnote', id: cid + 'fixnote', role: 'status', 'aria-live': 'polite' });
      const fixBtns = C.fixes.map(f => ui.button({ id: cid + 'fix-' + f.id, label: f.label, kind: 'primary', size: 'small', onClick: () => applyFix(S, f) }));
      const undo = ui.button({ id: cid + 'unfix', label: 'Undo the fix', size: 'small', icon: 'repeat', onClick: () => { if (S.undo) { setP(S, S.undo); S.undo = null; S.fixNote.textContent = 'Fix undone.'; request(S, 'user'); } } });
      const reset = ui.button({ id: cid + 'reset', label: 'Back to the starting cause', size: 'small', kind: 'quiet', onClick: () => { setP(S, copy(C.defaults)); S.undo = null; S.fixNote.textContent = ''; request(S, 'user'); } });
      railBox.appendChild(ui.group('Fix it', [h('div', { class: 'mrphys-art-btns' }, fixBtns), h('div', { class: 'mrphys-art-btns' }, undo, reset), S.fixNote]));
      if (C.predict) {
        S.pred = ui.predict({ id: cid + 'pred', prompt: C.predict.prompt, unit: C.predict.unit, tolerance: C.predict.tolerance, relative: !!C.predict.relative });
        const rv = ui.button({ id: cid + 'reveal', label: 'Reveal the measured value', size: 'small', icon: 'target', onClick: () => reveal(S) });
        railBox.appendChild(ui.group('Predict first', [S.pred.el, rv]));
      }
      // the pictures
      const mkView = (vid, label, host) => { const v = MP.imageView(host, { id: cid + vid, label: label, unit: 'a.u.' }); S.own.push(v); return v; };
      const hostA = h('div', { class: 'mrphys-art-cell' }), hostB = h('div', { class: 'mrphys-art-cell' }), hostC = h('div', { class: 'mrphys-art-cell' });
      const capA = h('div', { class: 'mrphys-art-cap', text: 'With the artefact' }), capB = h('div', { class: 'mrphys-art-cap', text: 'Without it (reference)' }), capC = h('div', { class: 'mrphys-art-cap', text: '' });
      S.capA = capA; S.vA = mkView('img', 'Image with the artefact', hostA); S.vB = mkView('ref', 'Reference image without the artefact', hostB);
      S.auxBox = h('div', { id: cid + 'auxbox' }, capC, hostC); S.capC = capC; S.hostC = hostC;
      stageBox.appendChild(h('div', { class: 'mrphys-art-pair' }, h('div', null, capA, hostA), h('div', null, capB, hostB), S.auxBox));
      railBox.appendChild(ui.group('Display', [S.vA.controls({ idPrefix: cid + 'img' })], { collapsible: true, open: false }));
      // the physics, the costs of each fix, and the pointers to the older page
      wb.panels.appendChild(ui.panel('The physics', h('p', { class: 'mrphys-art-physics', id: cid + 'physics', text: C.physics }), { id: cid + 'physics-panel' }));
      S.cost = ui.table({ id: cid + 'costs', columns: [{ key: 'fix', label: 'Fix' }, { key: 'does', label: 'What it does to the measure from here' }, { key: 'cost', label: 'What it costs' }], rows: [], empty: 'Press the button to work out what each fix would do from the settings now on the page.' });
      const cmp = ui.button({ id: cid + 'compare', label: 'Work out each fix from here', size: 'small', icon: 'chart', onClick: () => compare(S) });
      wb.panels.appendChild(ui.panel('What each fix does and what it costs', [cmp, S.cost], { id: cid + 'costs-panel', span: 'all' }));
      const links = [['imaging-kspace', 'the k-space tab (aliasing, ringing, a spike, phase-shift ghosts)'], ['imaging-distortion', 'the distortion tab (chemical shift and field-error calculator)']];
      wb.panels.appendChild(ui.panel('Older page with related tools', h('p', { class: 'mrphys-art-note' }, 'The "MR and PET" page has a simpler version of some of these: ', links.map((l, i) => [i ? '; ' : '', h('a', { href: '#' + l[0], id: cid + 'link-' + l[0], text: l[1] })]), '. This page differs by simulating each cause and by showing what each fix costs.'), { id: cid + 'links' }));
      update(S, 'init');
    }
    function setP(S, P2) {
      for (const c of S.C.controls) { if (P2[c.key] !== undefined && S.ctl[c.key]) S.ctl[c.key].value = P2[c.key]; }
      S.P = copy(P2);
    }
    function request(S, evt) {
      S.evt = evt;
      if (S.pend) return;
      S.pend = true;
      ctx.frame(() => { S.pend = false; if (cur === S) update(S, S.evt); });
    }
    function applyFix(S, f) {
      const before = copy(S.P), P2 = f.apply(S.P, S.R);
      S.undo = before; setP(S, P2);
      S.fixNote.textContent = f.label + '. What it costs: ' + A.costText(S.id, before, P2);
      update(S, 'fix:' + f.id);
    }
    function reveal(S) {
      if (S.busy || !S.R) { BL.toast('The picture is still being worked out. Try again in a moment.'); return; }
      const a = S.C.predict.actual(S.P, S.R), r = S.pred.reveal(a);
      S.revealed = true; S.predLevel = r ? r.level : null; S.revealB0 = S.P.b0;
      missionTick(S, 'reveal');
    }
    // the cost table: one fix per work slice, so the page never stalls
    function compare(S) {
      if (S.busy || !S.M) { BL.toast('The picture is still being worked out. Try again in a moment.'); return; }
      const rows = [], list = S.C.fixes.slice(), it = S.M.items;
      if (S.job) S.job.stop();
      let i = 0;
      S.cost.setRows([]);
      S.job = ctx.work(() => {
        const f = list[i++], P2 = f.apply(S.P, S.R), R2 = S.C.render(P2), M2 = S.C.measure(P2, R2), t = M2.items.find(x => x.key === f.item) || M2.items[0], t0 = it.find(x => x.key === t.key) || it[0];
        rows.push({ fix: f.label, does: t.label + ': ' + t0.format(t0.value) + ' → ' + t.format(t.value) + ' ' + t.unit + (t.value <= t.thr ? ' (below the limit ' + t.format(t.thr) + ')' : ' (still above the limit ' + t.format(t.thr) + ')'), cost: A.costText(S.id, S.P, P2) });
        S.cost.setRows(rows.slice());
        if (i >= list.length) { for (const w of S.C.wrong) rows.push({ fix: w.label, does: 'Does not help.', cost: w.why }); S.cost.setRows(rows.slice()); return true; }
        return false;
      }, { budget: 10 });
    }
    // the picture is worked out in slices (the case's generator), so a slider never holds the page for long
    function update(S, evt) {
      if (S.job && !S.job.done) S.job.stop();
      S.busy = true; S.capA.textContent = 'With the artefact (working it out)'; S.auxBox.setAttribute('aria-busy', 'true');
      const gen = S.C.renderGen(S.P);
      S.job = ctx.work(() => { const r = gen.next(); if (!r.done) return false; finish(S, r.value, evt); return true; }, { budget: 8 });
    }
    function finish(S, R, evt) {
      const C = S.C, cid = PRE + S.id + '-', M = C.measure(S.P, R);
      S.R = R; S.M = M; S.busy = false; S.capA.textContent = 'With the artefact'; S.auxBox.removeAttribute('aria-busy');
      if (!S.win) { S.vB.set({ data: R.ref, nx: R.nx, ny: R.ny, dx: R.dx }); S.win = S.vB.window(); }
      S.vB.set({ data: R.ref, nx: R.nx, ny: R.ny, dx: R.dx, keepWindow: true }); S.vB.setWindow(S.win.lo, S.win.hi);
      S.vA.set({ data: R.img, nx: R.nx, ny: R.ny, dx: R.dx, keepWindow: true }); S.vA.setWindow(S.win.lo, S.win.hi);
      auxUpdate(S, R);
      // tiles: the numbers that explain it, then the measure against its limit, then the costs of the settings now chosen
      const specs = C.tiles(S.P, R).map(t => Object.assign({}, t, { id: 't-' + t.key }));
      for (const it of M.items) specs.push({ id: 'm-' + it.key, label: it.label, value: it.format(it.value), unit: it.unit, sub: 'Limit ' + it.format(it.thr) + (it.unit ? ' ' + it.unit : '') + ' (a threshold chosen for this page)', state: it.value <= it.thr ? 'good' : 'bad' });
      const c = A.cost(S.id, S.P), c0 = A.cost(S.id, C.defaults);
      specs.push({ id: 'cost-time', label: 'Scan time', value: c.time, unit: 's', sub: 'Starting scan: ' + fmt.sig(c0.time, 3) + ' s' });
      specs.push({ id: 'cost-snr', label: 'Relative signal-to-noise', value: c.snr, unit: '×', sub: 'Against the starting scan (pixel, samples and bandwidth only)' });
      specs.push({ id: 'cost-pixel', label: 'Pixel size', value: c.pixel, unit: 'mm', sub: Math.abs(c.pixelY - c.pixel) > 1e-9 ? 'Phase direction ' + fmt.sig(c.pixelY, 3) + ' mm' : 'Starting scan: ' + fmt.sig(c0.pixel, 3) + ' mm' });
      for (const sp of specs) {
        let t = S.tiles[sp.id];
        if (!t) { t = ui.tile({ id: cid + sp.id, label: sp.label }); S.tiles[sp.id] = t; wb.tiles.appendChild(t); }
        t.update({ value: sp.value, unit: sp.unit || '', sub: sp.sub || '', state: sp.state || '' });
      }
      S.vA.stage.redraw();
      missionTick(S, evt);
    }
    function auxUpdate(S, R) {
      const ax = R.aux, cid = PRE + S.id + '-';
      if (!ax) { S.auxBox.style.display = 'none'; return; }
      S.auxBox.style.display = '';
      if (!S.vC) {
        S.vC = ax.kind === 'k' ? MP.kspaceView(S.hostC, { id: cid + 'aux', label: 'k-space of the image with the artefact, log magnitude' }) : MP.imageView(S.hostC, { id: cid + 'aux', label: ax.label, unit: ax.unit || '' });
        S.own.push(S.vC);
      }
      S.capC.textContent = ax.kind === 'k' ? 'k-space (log magnitude)' : ax.label;
      if (ax.kind === 'k') { S.vC.set(ax.k, R.nx, R.ny); S.vC.mask(ax.mask || null); }
      else { S.vC.set({ data: ax.data, nx: R.nx, ny: R.ny, dx: R.dx }); if (ax.lo !== undefined) S.vC.setWindow(ax.lo, ax.hi); }
    }

    // ---- missions: only the active mission listens, so the default page hands out nothing
    function missionTick(S, evt) {
      const Ms = missions(); if (!Ms) return;
      if (S.id === 'fold') {
        const bad = !S.M.ok;
        if (bad) S.seenBad = true;
        // The set-up the mission starts from already shows the fold, so seeing it is not an action. The first step is to change a
        // setting (the field of view, the phase direction or the oversampling) away from the starting ones while the fold is on
        // the screen, and so see how it responds; the page opening, or a control re-entered at its present value, does not count.
        const moved = !!S.C.defaults && Object.keys(S.C.defaults).some(k => S.P[k] !== S.C.defaults[k]);
        if (S.seenBad && moved && evt !== 'init' && !S.stepped0 && mstep(M_UNFOLD, 0)) S.stepped0 = true;
        if (S.seenBad && S.M.ok && evt !== 'init') {
          mstep(M_UNFOLD, 1);
          const c = A.cost('fold', S.P), c0 = A.cost('fold', CASES.fold.defaults), pixOk = c.pixel <= c0.pixel + 1e-9, timeOk = c.timeRel <= 1 + 1e-9;
          if (pixOk && timeOk) mstep(M_UNFOLD, 2);
          mdone(M_UNFOLD, { stars: 1 + (pixOk ? 1 : 0) + (pixOk && timeOk ? 1 : 0), value: c.pixel, unit: 'mm pixel', note: 'Scan time ×' + fmt.sig(c.timeRel, 3) });
        }
      } else if (S.id === 'cs') {
        if (S.P.b0 === 3) mstep(M_FAT, 0);
        if (evt === 'reveal' && S.revealB0 === 3) mstep(M_FAT, 1);
        const shift = S.M.items.find(x => x.key === 'shift');
        if (S.P.b0 === 3 && S.revealed && S.revealB0 === 3 && shift.value <= shift.thr && evt !== 'init') {
          mstep(M_FAT, 2);
          const c = A.cost('cs', S.P);
          mdone(M_FAT, { stars: 1 + (S.predLevel === 'good' ? 1 : 0) + (c.snr >= 0.9 ? 1 : 0), value: shift.value, unit: 'pixels', note: 'Signal-to-noise ×' + fmt.sig(c.snr, 2) });
        }
      }
    }
    mount(G.cases[0]);
    return function leave() { unmount(); LIVE = null; };
  }

  // ---------------------------------------------------------------- "Name the artefact": a seeded draw, a diagnosis, then the right fix
  function enterGame(wb, ctx) {
    const ui = BL.ui, MP = BL.mrphys;
    const inMission = () => { const m = missions(); return !!m && m.active() === M_NAME; };
    const S = { seed: ctx.get('seed', 1), round: 0, solved: 0, named1: 0, fixed1: 0, hints: 0, g: null, own: [], done: false };
    const stats = { cases: 0, named1: 0, fixed1: 0 };
    const nameItems = [['', 'Choose a cause']].concat(A.ORDER.map(id => [id, CASES[id].kindName]));
    const seedBox = ui.number({ id: PRE + 'seed', label: 'Case number (seed)', value: S.seed, min: 1, max: 99999, step: 1, onChange: v => { if (!inMission()) { S.seed = Math.round(v); ctx.set('seed', S.seed); load(S.seed); } } });
    const guess = ui.select({ id: PRE + 'guess', label: 'The cause of this artefact', items: nameItems, value: '' });
    const nameBtn = ui.button({ id: PRE + 'name', label: 'Name it', kind: 'primary', icon: 'check', onClick: () => doName() });
    const hintK = ui.button({ id: PRE + 'hint-k', label: 'Show k-space (a hint)', size: 'small', icon: 'grid', onClick: () => hint('k') });
    const hintC = ui.button({ id: PRE + 'hint-clue', label: 'Show a clue (a hint)', size: 'small', icon: 'help', onClick: () => hint('clue') });
    const fixSel = ui.select({ id: PRE + 'fixpick', label: 'Which fix will you apply?', items: [['', 'Name the artefact first']], value: '' });
    const fixBtn = ui.button({ id: PRE + 'fixgo', label: 'Apply the fix', kind: 'primary', icon: 'bolt', onClick: () => doFix() });
    const giveBtn = ui.button({ id: PRE + 'giveup', label: 'Show me the answer', size: 'small', kind: 'quiet', onClick: () => giveUp() });
    const nextBtn = ui.button({ id: PRE + 'next', label: 'Next case', icon: 'arrow-right', onClick: () => next() });
    const replayBtn = ui.button({ id: PRE + 'replay', label: 'Replay this case', size: 'small', kind: 'quiet', icon: 'repeat', onClick: () => load(S.seed) });
    wb.rail.appendChild(ui.group('The case', [seedBox, h('div', { class: 'mrphys-art-btns' }, nextBtn, replayBtn)]));
    wb.rail.appendChild(ui.group('Step 1: name the cause', [guess, nameBtn, h('div', { class: 'mrphys-art-btns' }, hintK, hintC)]));
    wb.rail.appendChild(ui.group('Step 2: fix it', [fixSel, fixBtn, giveBtn]));
    const msg = h('div', { class: 'mrphys-art-msg', id: PRE + 'msg', role: 'status', 'aria-live': 'polite' });
    const hostA = h('div', { class: 'mrphys-art-cell' }), hostB = h('div', { class: 'mrphys-art-cell' }), hostK = h('div', { class: 'mrphys-art-cell' });
    const vA = ctx.own(MP.imageView(hostA, { id: PRE + 'case-img', label: 'The picture to diagnose', unit: 'a.u.' })), vB = ctx.own(MP.imageView(hostB, { id: PRE + 'case-fixed', label: 'The picture after your fix', unit: 'a.u.' }));
    const vK = ctx.own(MP.kspaceView(hostK, { id: PRE + 'case-k', label: 'k-space of the picture, log magnitude' }));
    const cell = (t, host, id) => h('div', { id: id, class: 'mrphys-art-boxed' }, h('div', { class: 'mrphys-art-cap', text: t }), host);
    const boxB = cell('After your fix', hostB, PRE + 'box-fixed'), boxK = cell('k-space (a hint)', hostK, PRE + 'box-k');
    boxB.style.display = 'none'; boxK.style.display = 'none';
    wb.stage.appendChild(h('div', { class: 'mrphys-art-pair' }, cell('The picture to diagnose', hostA, PRE + 'box-case'), boxB, boxK));
    wb.stage.appendChild(msg);
    const tCase = ui.tile({ id: PRE + 't-case', label: 'Case', value: '–' }), tSolved = ui.tile({ id: PRE + 't-solved', label: 'Cases solved', value: 0 }), tNamed = ui.tile({ id: PRE + 't-named', label: 'Named at the first try', value: 0 }),
      tFixed = ui.tile({ id: PRE + 't-fixed', label: 'Fixed at the first try', value: 0 }), tMeasure = ui.tile({ id: PRE + 't-measure', label: 'Artefact after the fix', value: '–', sub: 'Compared with its limit' });
    for (const t of [tCase, tSolved, tNamed, tFixed, tMeasure]) wb.tiles.appendChild(t);
    const how = h('div', { id: PRE + 'how' }, h('p', { text: 'Each case is drawn from its seed: the same number always gives the same artefact and the same settings. Look at the picture, name the cause, then choose the fix. Hints are allowed but counted.' }),
      h('p', { text: 'Wrong guesses are not punished with a lost case, but the stars in the mission count first-try answers.' }));
    wb.panels.appendChild(ui.panel('How the game works', how, { id: PRE + 'how-panel' }));
    const learn = h('div', { id: PRE + 'learn' }); wb.panels.appendChild(ui.panel('What it was', learn, { id: PRE + 'learn-panel' }));
    ctx.onLeave(() => { if (S.job && !S.job.done) S.job.stop(); LIVE = null; });
    LIVE = S;
    S.nameDone = false; S.guesses = 0; S.fixTries = 0; S.solvedNow = false;

    function say(kind, text) { BL.clear(msg); msg.appendChild(ui.callout(kind, text)); }
    // the case is worked out in slices, like the gallery pictures
    function renderAsync(c, P, cb) {
      if (S.job && !S.job.done) S.job.stop();
      S.busy = true;
      const gen = c.renderGen(P);
      S.job = ctx.work(() => { const r = gen.next(); if (!r.done) return false; S.busy = false; cb(r.value); return true; }, { budget: 8 });
    }
    function load(seed) {
      const d = A.drawParams(seed), C = CASES[d.id];
      S.seed = seed; S.g = { seed: seed, id: d.id, P: d.P, R: null, measure: null }; S.nameDone = false; S.guesses = 0; S.fixTries = 0; S.solvedNow = false; S.hintUsed = false;
      S.id = d.id; S.P = d.P; S.R = null; S.M = null;
      guess.value = ''; fixSel.setItems([['', 'Name the artefact first']]); fixSel.value = '';
      boxB.style.display = 'none'; boxK.style.display = 'none'; BL.clear(learn);
      tCase.update({ value: '#' + seed, sub: inMission() ? 'Mission case ' + (S.round + 1) + ' of ' + MISSION_SEEDS.length : 'Free play' });
      tMeasure.update({ value: '–', state: '', sub: 'Compared with its limit' });
      say('note', 'Working out the picture...');
      if (seedBox.value !== seed) seedBox.value = seed;
      renderAsync(C, d.P, R => {
        S.g.R = R; S.g.measure = C.measure(d.P, R); S.R = R; S.M = S.g.measure;
        vA.set({ data: R.img, nx: R.nx, ny: R.ny, dx: R.dx });
        say('note', 'Look at the picture and name the cause. Choose a cause from the list, then press "Name it".');
      });
    }
    function hint(kind) {
      if (S.busy || !S.g || !S.g.R) { say('note', 'The picture is still being worked out.'); return; }
      S.hints++; S.hintUsed = true;
      if (kind === 'k') { const R = S.g.R; vK.set(E().toKspace(R.img, R.nx, R.ny), R.nx, R.ny); boxK.style.display = ''; say('note', 'This is k-space of the picture. Look for a bright line or isolated points away from the centre, rows that are missing, or a centre that looks ordinary.'); }
      else say('note', 'A clue: ' + CASES[S.g.id].clue);
    }
    function doName() {
      if (S.solvedNow || !S.g) return;
      const v = guess.value;
      if (!v) { say('warn', 'Choose a cause from the list first.'); return; }
      if (v === S.g.id) {
        const first = S.guesses === 0; S.nameDone = true; S.namedFirst = first;
        if (first) { stats.named1++; S.named1 += inMission() ? 1 : 0; }
        const C = CASES[S.g.id], items = C.fixes.map(f => [f.id, f.label]).concat(C.wrong.map(w => [w.id, w.label])), rng = E().rng(S.seed + 1000);
        for (let i = items.length - 1; i > 0; i--) { const j = rng.int(i + 1), t = items[i]; items[i] = items[j]; items[j] = t; }
        fixSel.setItems([['', 'Choose a fix']].concat(items)); fixSel.value = '';
        say('good', (first ? 'Correct, at the first try. ' : 'Correct. ') + C.kindName + '. Now choose the fix that removes it.');
      } else {
        S.guesses++;
        say('warn', 'Not that one. If it were ' + CASES[v].kindName.toLowerCase() + ', this is what you would see: ' + CASES[v].clue);
      }
    }
    function doFix() {
      if (!S.nameDone) { say('warn', 'Name the artefact before you choose a fix.'); return; }
      if (S.solvedNow || S.busy) return;
      const id = fixSel.value; if (!id) { say('warn', 'Choose a fix from the list first.'); return; }
      const C = CASES[S.g.id], f = C.fixes.find(x => x.id === id), w = C.wrong.find(x => x.id === id);
      if (w) { S.fixTries++; say('warn', 'That does not remove this artefact. ' + w.why); return; }
      const P2 = f.apply(S.g.P, S.g.R);
      say('note', 'Applying the fix...');
      renderAsync(C, P2, R2 => {
        const M2 = C.measure(P2, R2), worst = M2.items.slice().sort((a, b) => b.value / b.thr - a.value / a.thr)[0];
        vB.set({ data: R2.img, nx: R2.nx, ny: R2.ny, dx: R2.dx, keepWindow: false }); boxB.style.display = '';
        tMeasure.update({ value: worst.format(worst.value), unit: worst.unit, state: M2.ok ? 'good' : 'bad', sub: 'Limit ' + worst.format(worst.thr) + (worst.unit ? ' ' + worst.unit : '') });
        if (M2.ok) {
          S.solvedNow = true; const first = S.fixTries === 0; if (first) { stats.fixed1++; S.fixed1 += inMission() ? 1 : 0; }
          stats.cases++; S.solved += inMission() ? 1 : 0;
          tSolved.update({ value: inMission() ? S.solved : stats.cases }); tNamed.update({ value: inMission() ? S.named1 : stats.named1 }); tFixed.update({ value: inMission() ? S.fixed1 : stats.fixed1 });
          say('good', 'Fixed' + (first ? ' at the first try' : '') + '. ' + f.label + '. What it costs: ' + A.costText(S.g.id, S.g.P, P2));
          BL.clear(learn); learn.appendChild(h('p', { text: C.kindName + '. ' + C.physics }));
          if (inMission()) missionAfter();
        } else { S.fixTries++; say('warn', 'That helps, but not enough: ' + worst.label + ' is ' + worst.format(worst.value) + (worst.unit ? ' ' + worst.unit : '') + ' against a limit of ' + worst.format(worst.thr) + '. Try another fix.'); }
      });
    }
    function giveUp() {
      const C = CASES[S.g.id]; S.guesses++; S.fixTries++;
      say('note', 'It was: ' + C.kindName + '. The fixes that work: ' + C.fixes.map(f => f.label.toLowerCase()).join('; ') + '. ' + C.physics);
      guess.value = S.g.id;
    }
    function missionAfter() {
      mstep(M_NAME, S.round);
      if (S.round >= MISSION_SEEDS.length - 1) {
        const stars = 1 + (S.named1 >= 3 ? 1 : 0) + (S.fixed1 === MISSION_SEEDS.length ? 1 : 0);
        mdone(M_NAME, { stars: stars, value: S.named1, unit: 'named at the first try', note: S.fixed1 + ' of ' + MISSION_SEEDS.length + ' fixed at the first try' });
      }
    }
    function next() {
      if (inMission()) { if (!S.solvedNow) { say('warn', 'Solve this case before the next one.'); return; } if (S.round >= MISSION_SEEDS.length - 1) { say('good', 'That was the last case of the mission.'); return; } S.round++; load(MISSION_SEEDS[S.round]); return; }
      S.seed = S.seed + 1; ctx.set('seed', S.seed); load(S.seed);
    }
    load(inMission() ? MISSION_SEEDS[0] : S.seed);
    return function leave() { if (S.job && !S.job.done) S.job.stop(); LIVE = null; };
  }

  // ---------------------------------------------------------------- registration: the part, its missions and its styles
  const about = () => [h('p', { text: 'Seven artefacts, each made by simulating its cause on a phantom and on k-space, not by painting it on: fold-over, truncation ringing, noise amplification in parallel imaging, chemical shift with the opposed-phase boundary, susceptibility, ghosts from periodic motion, and an RF-interference zipper.' }),
    h('p', { text: 'Each has its cause on a slider, one paragraph of physics, tiles with the numbers that explain it, and fix-it buttons that remove it and show what the fix costs in scan time, signal-to-noise, pixel size or another artefact. The thresholds on the tiles are teaching thresholds chosen for this page, not limits from a standard.' }),
    h('p', null, 'The "MR and PET" page already has simpler k-space ghosts, aliasing and ringing tools (', h('a', { href: '#imaging-kspace', text: 'k-space tab' }), ') and a distortion calculator (', h('a', { href: '#imaging-distortion', text: 'distortion tab' }), '). This part differs in simulating each cause and in the fixes and their costs.'),
    h('p', { text: 'Ghost spacing assumes the averages of each line are taken back to back, so successive phase-encode lines are TR × averages apart; with one average, the spacing in pixels is TR × lines × motion frequency, folded into the matrix.' })];
  (BL.MRPARTS = BL.MRPARTS || []).push({
    id: 'artefacts', order: 5, title: 'Artefacts', tab: 'Artefacts',
    blurb: 'Seven artefacts made from their causes, with the fix for each and what the fix costs, then a game: name the artefact.',
    purpose: 'Turn the cause up on a slider, watch the artefact appear, then remove it and see what the fix costs. When you are ready, name the artefact in a picture you have not seen.',
    limits: 'Every artefact is simulated in 128 × 128 images from simple shapes with typical tissue values. Motion is a rigid shift along one axis and flow is left out; the read direction is always oversampled; the susceptibility field is that of one small sphere in a plane containing B0, and dephasing through the slice is not modelled; the coil array in the parallel-imaging model is a simple ring with no field equations behind it; ringing is simulated along the phase direction only; the zipper is one steady frequency. The limits on the tiles are teaching thresholds set for this page, not figures from a standard, and fat-water shift is a typical 3.5 ppm.',
    about: about,
    presets: [{ id: 'artefacts-sampling', title: 'Fold-over, ringing and parallel imaging', hint: 'Artefacts that come from how k-space is sampled' },
      { id: 'artefacts-field', title: 'Chemical shift and susceptibility', hint: 'Artefacts that come from the magnetic field and from fat' },
      { id: 'artefacts-motion', title: 'Motion ghosts and the RF zipper', hint: 'Artefacts from movement and from interference' },
      { id: 'artefacts-name', title: 'Name the artefact', hint: 'A seeded game: diagnose a picture, then fix it' }],
    enter: enterPart,
  });
  BL.addMission({ id: M_UNFOLD, section: 'mrphys', title: 'Unfold the head', level: 1, preset: 'artefacts-sampling', roles: ['dimp', 'romp', 'hp'],
    goal: 'The head is wider than the field of view and folds in from the other side. Remove the fold-over, and try to do it without a bigger pixel and without a longer scan.',
    steps: ['Change a setting and watch the fold-over respond', 'Remove the fold-over', 'Keep the pixel size and the scan time'],
    hint: 'Three things work: a larger field of view, phase oversampling, or the other phase direction. Only one of them is free.',
    learn: 'Fold-over is a sampling error along the phase direction. Choosing the direction in which the object is shorter costs nothing when the field of view is long enough for the other direction; oversampling costs time; a larger field of view costs resolution.',
    stars: ['Fold-over removed', 'Removed without a bigger pixel', 'Removed without a bigger pixel or a longer scan'] });
  BL.addMission({ id: M_FAT, section: 'mrphys', title: 'Pin the fat at 3 T', level: 2, preset: 'artefacts-field', roles: ['dimp', 'romp', 'hp'],
    goal: 'At 3 T, predict how far the fat is displaced, then bring the displacement below one pixel, ideally without losing signal-to-noise.',
    steps: ['Set the field strength to 3 T', 'Predict the shift and reveal it', 'Bring the fat displacement under one pixel'],
    hint: 'The shift in pixels is the fat-water frequency difference divided by the bandwidth per pixel. Raising the bandwidth costs signal-to-noise; suppressing the fat does not.',
    learn: 'The fat-water frequency difference doubles from 1.5 T to 3 T, so at the same bandwidth the displacement in pixels doubles. A wider bandwidth shrinks it but lowers the signal-to-noise by the square root of the bandwidth ratio; fat suppression removes the source.',
    stars: ['Displacement under one pixel at 3 T', 'Prediction within 20 %', 'Signal-to-noise not reduced'] });
  BL.addMission({ id: M_NAME, section: 'mrphys', title: 'Name four artefacts and fix them', level: 3, preset: 'artefacts-name', roles: ['dimp', 'romp', 'hp'],
    goal: 'Four pictures, each with an unnamed artefact. Name the cause, then apply the fix that removes it.',
    steps: ['Case 1 fixed', 'Case 2 fixed', 'Case 3 fixed', 'Case 4 fixed'],
    hint: 'Look for the direction of the problem: along the read axis, along the phase axis, or both. A hint costs nothing but it is counted.',
    learn: 'Telling artefacts apart is mostly a matter of direction and dependence: what changes when the echo time, bandwidth, field of view or phase direction changes.',
    stars: ['Four artefacts named and fixed', 'At least three named at the first try', 'All four fixed at the first try'] });

  BL.addStyle('mrphys-artefacts', '.mrphys-art-pair{display:grid;gap:var(--sp-3,12px);grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr));padding:var(--sp-3,12px)}' +
    '.mrphys-art-cap{color:var(--screen-dim);font-size:var(--t-xs,12px);padding:2px 4px 6px;font-family:var(--font-d)}' +
    '.mrphys-art-btns{display:flex;flex-wrap:wrap;gap:var(--sp-2,8px);margin:var(--sp-2,8px) 0}' +
    '.mrphys-art-fixnote{font-size:var(--t-s,13px);color:var(--ink-2);margin:var(--sp-2,8px) 0 0;overflow-wrap:anywhere}' +
    '.mrphys-art-msg{padding:0 var(--sp-3,12px) var(--sp-3,12px)}.mrphys-art-physics{max-width:68ch}.mrphys-art-note{margin:0;color:var(--ink-2);font-size:var(--t-s,13px)}' +
    '.mrphys-art-cell{min-width:0}');

})();
