/* MR physics lab: the engine, BL.mr. Pure calculations only: no drawing, no page, nothing done at load beyond defining them.
   Every part of the lab (src/mods/mrphys_*.js) reads these functions inside its own functions, never at load.

   UNITS used throughout: time in ms; frequency in Hz; field B0 in T; RF amplitude B1 in microtesla (uT); gradient in mT/m;
   position in mm; angles in degrees (flip and phase); diffusion coefficient in mm2/s; b-value in s/mm2. Magnetisation is
   relative to the equilibrium value M0 = 1. "typical" marks a teaching value that is not taken from a cited document.

   SIGN CONVENTION. The Bloch equation is used as dM/dt = gamma M x B with gamma > 0, so protons precess clockwise seen from +z.
   In the rotating frame an isochromat at +f Hz turns clockwise (its transverse phase falls by 360 f t degrees). An RF pulse
   along +x (phase 0) tips +z towards +y; phase 90 puts B1 along +y. Free precession and relaxation are integrated exactly
   over any step; finite RF pulses are integrated in short steps (relax half a step, rotate, relax half a step).

   CONSTANTS
     GAMMA_BAR      42.577478461 MHz/T (proton gyromagnetic ratio over 2 pi, CODATA 2022; ref key codata2022)
     GAMMA          rad/s/T, = 2 pi GAMMA_BAR 1e6
     FAT_WATER_PPM  3.5 ppm, typical (no citable value in the notes yet)
     SOURCES        { GAMMA_BAR, FAT_WATER_PPM }: where each constant comes from, in words
     TISSUE_KEYS    ['wm', 'gm', 'csf', 'fat', 'muscle', 'lesion']
     RICIAN         { mean: sqrt(pi/2) = 1.2533, sd: sqrt(2 - pi/2) = 0.6551 }: noise-only magnitude, as multiples of sigma

   SMALL HELPERS
     larmor(B0 T) -> MHz.  fatWaterHz(B0 T) -> Hz (fat below water by this much).
     flipFromB1(b1 uT, dur ms) -> degrees, = 0.36 GAMMA_BAR b1 dur for a rectangular pulse.  b1ForFlip(flip deg, dur ms) -> uT.
     spreadForT2star(T2 ms, T2star ms) -> half-width (Hz) of the Lorentzian off-resonance spread that turns T2 into T2*.
     t2starFromSpread(T2 ms, hwhm Hz) -> T2* ms, from 1/T2* = 1/T2 + 2 pi hwhm.
     rng(seed) -> { next() uniform in [0, 1), gauss() standard normal, int(n) 0..n-1 }: the lab's only random numbers.
     stats(array, mask?) -> { mean, sd (n - 1), n, min, max } over the pixels where mask is non-zero (all with no mask).

   TISSUES
     tissues(B0 T) -> [{ key, name, pd, t1 ms, t2 ms, t2s ms, adc mm2/s, B0, source (text), sources: { t1, t2, t2s, pd, adc } }]
       for white matter, grey matter, CSF, fat, muscle and a lesion; B0 is 1.5 or 3 (other values use the nearer table and say
       so in `note`). A fresh copy each call, so a page may edit the lesion. sources[q] is a reference key or 'typical'.
     tissue(key, B0) -> one row of the above (or null).

   SIGNAL EQUATIONS (t = a tissue row or { pd, t1, t2, t2s }; TR, TE, TI in ms; flip in degrees)
     se(t, TR, TE, { simple })  spin echo, PD (1 - 2 exp(-(TR - TE/2)/T1) + exp(-TR/T1)) exp(-TE/T2), with the refocusing pulse's
                                effect on recovery; { simple: true } gives PD (1 - exp(-TR/T1)) exp(-TE/T2).
     ir(t, TR, TI, TE, { gre }) inversion recovery, real (signed): PD (1 - 2 exp(-TI/T1) + exp(-TR/T1)) exp(-TE/T2) (T2* with gre).
                                TR is from one inversion to the next; the readout is taken as instantaneous (TE much less than TR).
     irMag(t, TR, TI, TE, o)    |ir|: the magnitude image.
     gre(t, TR, TE, flip)      spoiled gradient echo, PD sin a (1 - E1) / (1 - cos a E1) exp(-TE/T2*), E1 = exp(-TR/T1).
     ernst(TR, T1) -> degrees   the flip that maximises gre: cos a = exp(-TR/T1).
     tiNull(T1, TR) -> ms       the inversion time that nulls a tissue: T1 ln(2 / (1 + exp(-TR/T1))); TR = Infinity gives T1 ln 2.
     signal(t, { kind: 'se' | 'ir' | 'irmag' | 'gre', TR, TE, TI, flip }) -> the matching equation above.

   BLOCH SIMULATOR (an ensemble of isochromats; times ms, frequencies Hz, gradients mT/m, positions mm)
     ensemble({ n = 1, spread = 0 (HWHM Hz), t2star (ms, sets spread from t2), shape 'lorentz' | 'uniform', df = 0 (centre Hz),
       nx = 1, width = 0 (mm, positions along x), t1 = 1000, t2 = 100 (ms; Infinity allowed) })
       -> ens = { N, nf, nx, mx, my, mz (Float64Array, start at equilibrium), df (Hz), x (mm), t1, t2 }. Isochromat k + nf j has
       off-resonance df[k] and position x[j]. The Lorentzian spread uses evenly spaced quantiles, so the free induction decay
       follows exp(-t/T2*) and a spin echo refocuses exactly: no random numbers.
     copyEnsemble(ens) -> an independent copy.          net(ens) -> { mx, my, mz, mxy, phase (degrees) }: the mean.
     pulse(ens, flip, phase)       an instantaneous (hard) pulse on every isochromat.
     precess(ens, dt, G = 0)       free precession at df + GAMMA_BAR G x Hz, with T1 recovery and T2 decay, exact for any dt.
     nutate(ens, b1, phase, dt, G) a piece of a finite pulse of amplitude b1 uT (negative allowed) lasting dt ms, about the
                                   effective field of each isochromat (B1 plus its off-resonance), with relaxation.
     spoil(ens)                    ideal spoiling: every transverse component set to zero.
     Events for the runner (each may carry `label` and `key`, used by the timeline and the sequence diagram):
       { type: 'rf', flip = 90, phase = 0, dur = 0 (0 = hard pulse), b1 (uT peak; with dur it sets the flip), shape 'rect' |
         'sinc' | 'gauss' | function(s in 0..1), lobes = 2 (sinc zero crossings each side), window: 'hann', G (during the pulse),
         steps = 64 (pieces of a shaped pulse) }
       { type: 'wait', dur, G = 0 }  and  { type: 'grad', G, dur }  (the same thing: free precession with a gradient)
       { type: 'spoil' }  ideal spoiling.     { type: 'mark', label }  records the time and sample index under `marks`.
     runner(ens, events, { dt, keep, record = true }) -> R, a steppable simulation that changes ens as it goes:
       R.next()  one sub-step (at most dt ms) or one instantaneous event;  R.advance(ms)  move on by ms (animation);
       R.toEnd();  R.reset()  back to the starting state;  R.net();  R.t (ms), R.done, R.index (event), R.duration,
       R.timeline [{ type, t0, t1, flip, phase, G, b1, label, key }], R.marks [{ label, t, i }], R.history (when record).
       A sample is recorded after every sub-step and after every instantaneous event (so a pulse shows as a step at one time).
     run(ens, events, { dt, keep, maxSamples }) -> { t (Float64Array, ms), mx, my, mz, mxy, phase (Float64Array, degrees),
       S samples, N isochromats, iso: { mx, my, mz } (Float32Array, sample-major: s * N + k, only with keep: true),
       timeline, marks, duration, mark(label) -> its first sample index, sampleAt(t ms) -> last sample index at or before t }.
     seq.fid({ flip = 90, after })  seq.spinEcho({ TE, after })  seq.gradientEcho({ TE, G = 10, flip = 90, after })
     seq.inversion({ TI, after, readout = true })  seq.train({ flip, TR, n, TE = 0, spoil: 'ideal' | 'rf' | 'none', increment = 117,
       crusher: { G, dur } })  -> event lists; marks are named 'echo' (or 'read' for the inversion readout).

   FOURIER TRANSFORMS (radix 2; sizes must be powers of two; in place on Float32Array or Float64Array pairs)
     fft1(re, im)  forward, X[k] = sum x[n] exp(-2 pi i k n / N).      ifft1(re, im)  inverse, with the 1/N factor.
     fft2(re, im, nx, ny), ifft2(re, im, nx, ny)  rows then columns; row-major data (index j * nx + i); ifft2 divides by nx ny.
     fftshift(a, nx, ny = 1) / ifftshift(a, nx, ny) -> a new array with the zero frequency moved to index (nx/2, ny/2).
     isPow2(n) -> boolean.
     Timing (measured 7 Dec 2026 in Node 24 on a 12th-generation Core i5 desktop, median of 30): one fft2 of 256 x 256 takes
     4.6 ms on Float32Array and 5.7 ms on Float64Array; toKspace followed by toImage (two transforms and four shifts) takes
     15 ms at 256 x 256, 3.2 ms at 128 x 128 and 0.7 ms at 64 x 64. Use 128 x 128 for anything that updates while a slider
     moves; compute 256 x 256 on release, or in slices with ctx.work, and allow for slower machines than this one.

   PHANTOMS (label maps made from shapes; u, v in -1..1 across the field of view, v upwards; row 0 is the top of the image)
     phantom(kind 'head' | 'grid' | 'resolution' | 'disc', n = 128, o) -> { kind, nx, ny, fov (mm), dx (mm), labels (Uint8Array,
       row-major), keys (label index -> key; 0 is 'air'), shapes, labelAt(u, v) -> label index, count(key) -> pixels }.
       head: fat (scalp), muscle, bone (no MR signal in this model), csf, gm, wm and a lesion (o.lesion = { u, v, r } or false).
       grid (o.pitch = 20 mm), resolution (bar groups 4 to 0.75 mm, vertical and horizontal) and disc: keys 'fill' (the phantom
       liquid) and 'feature' (a plastic insert with no signal).
     render(ph, values, { ss = 1 }) -> Float32Array image: values is { key: signal }, a function(key), or an array by label;
       a missing key gives 0. ss > 1 averages ss x ss sub-samples per pixel (partial volume at edges).

   K-SPACE (centred: the zero frequency sits at index (nx/2, ny/2); phase-encode lines are rows)
     toKspace(img, nx, ny, imgIm?) -> { re, im } (Float64Array);  toImage({ re, im }, nx, ny) -> { re, im };  magnitude(re, im).
     lineMask(n, { keep = 1 | lines, edges, R = 1, offset = 0, acs = 0, partial = 1 }) -> Uint8Array of n (1 = acquired):
       keep (fraction) or lines (count) of central lines; edges: true keeps the outside instead; R: every R-th line from the
       centre (plus the central acs fraction); partial: the fraction of lines from the first line through the centre.
     applyMask({ re, im }, nx, ny, mask, { cols }) -> new { re, im } with the lines not acquired set to zero (mask of ny for rows,
       of nx for columns with cols: true, or of nx ny).
     zeroFill({ re, im }, nx, ny, NX, NY) -> { re, im, nx: NX, ny: NY }: centred, scaled by NX NY / (nx ny) so pixel values keep
       their size (the original pixels reappear at even indices for a factor of two).
     psf(weights, { pad }) -> { re, im, mag (peak 1), peak, n, fwhm (pixels), replicas }: the point-spread function along the
       masked direction of a line mask or of any weighting of the lines (for example T2 decay along an echo train). fwhm is the
       width of the central lobe (at the zero position, index n/2 of the padded array); replicas lists the other lobes at least
       half as high as the central one, as [{ offset (pixels from the centre, signed), height (relative to the centre) }]
       (regular undersampling by R puts them n/R apart).
     fwhm(profile) -> full width at half maximum in samples (linear interpolation) of the highest lobe (the first, if several
       are equal).  fwhmAt(profile, index) -> the same for the lobe that contains that sample.
     kgrid(n, fov mm) -> { dk: 1/fov (1/mm), kmax: n / (2 fov), dx: fov/n (mm) }.
     noise(re, im, sigma, rng) adds complex Gaussian noise (standard deviation sigma in each channel), in place.
     rician(sigma) -> { mean, sd } of the magnitude of noise only: 1.2533 sigma and 0.6551 sigma.
*/
(function () {
  'use strict';
  const BL = window.BL;
  const mr = BL.mr = BL.mr || {};
  const PI = Math.PI, D2R = PI / 180;

  // ---------------------------------------------------------------- constants and small helpers
  mr.GAMMA_BAR = 42.577478461;                    // MHz/T, CODATA 2022 (ref codata2022)
  mr.GAMMA = 2 * PI * mr.GAMMA_BAR * 1e6;         // rad/s/T
  mr.FAT_WATER_PPM = 3.5;                         // typical
  mr.SOURCES = {
    GAMMA_BAR: 'CODATA 2022 recommended value of the proton gyromagnetic ratio over 2 pi (ref codata2022)',
    FAT_WATER_PPM: 'typical: the main fat (methylene) resonance lies about 3.5 ppm below water; no citable value read yet',
  };
  mr.TISSUE_KEYS = ['wm', 'gm', 'csf', 'fat', 'muscle', 'lesion'];
  mr.RICIAN = { mean: Math.sqrt(PI / 2), sd: Math.sqrt(2 - PI / 2) };
  mr.larmor = B0 => mr.GAMMA_BAR * B0;
  mr.fatWaterHz = B0 => mr.FAT_WATER_PPM * mr.GAMMA_BAR * B0;          // ppm x MHz = Hz
  mr.flipFromB1 = (b1, dur) => 0.36 * mr.GAMMA_BAR * b1 * dur;           // 360 deg x (MHz/T x uT x ms = 1e-3 cycles)
  mr.b1ForFlip = (flip, dur) => flip / (0.36 * mr.GAMMA_BAR * dur);
  mr.spreadForT2star = (T2, T2s) => Math.max(0, (1 / T2s - 1 / T2) * 1000 / (2 * PI));
  mr.t2starFromSpread = (T2, hwhm) => 1 / (1 / T2 + 2 * PI * hwhm / 1000);

  mr.rng = function (seed) {
    let a = (Math.floor(+seed || 0) >>> 0) || 0x9e3779b9, spare = null;
    const next = () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const gauss = () => {
      if (spare !== null) { const s = spare; spare = null; return s; }
      let u = 0; while (u <= 1e-300) u = next();
      const v = next(), r = Math.sqrt(-2 * Math.log(u));
      spare = r * Math.sin(2 * PI * v);
      return r * Math.cos(2 * PI * v);
    };
    return { next: next, gauss: gauss, int: n => Math.floor(next() * n), seed: seed };
  };

  mr.stats = function (a, mask) {
    let n = 0, s = 0, s2 = 0, lo = Infinity, hi = -Infinity;
    for (let i = 0; i < a.length; i++) {
      if (mask && !mask[i]) continue;
      const v = a[i]; n++; s += v; s2 += v * v; if (v < lo) lo = v; if (v > hi) hi = v;
    }
    const mean = n ? s / n : NaN, sd = n > 1 ? Math.sqrt(Math.max(0, (s2 - n * mean * mean) / (n - 1))) : NaN;
    return { mean: mean, sd: sd, n: n, min: lo, max: hi };
  };

  // ---------------------------------------------------------------- tissues
  // T1 and T2 of muscle: Baselice et al. 2014, Table 3 (as read on 7 Dec 2026; no uncertainties given). White and grey matter:
  // typical values for living human brain (the in-vitro table made the two nearly equal on a T1-weighted image, which a trainee
  // never sees on a scanner). Everything else is a typical teaching value. Proton density is relative to CSF = 1.
  const B14 = 'baselice2014', BRAIN = 'brain';
  const BRAIN_TEXT = 'T1 and T2: typical teaching values for living human brain; published measurements vary with method, for example Baselice et al. 2014 (Sensors 14:2182) list 884 ms and 1,124 ms for white and grey matter T1 at 1.5 T. T2*, proton density and ADC: typical.';
  const TIS = {
    wm: { name: 'White matter', pd: 0.70, adc: 0.70e-3, f15: [650, 75, 60, BRAIN], f3: [850, 70, 45, BRAIN] },
    gm: { name: 'Grey matter', pd: 0.80, adc: 0.80e-3, f15: [1100, 95, 70, BRAIN], f3: [1450, 90, 50, BRAIN] },
    csf: { name: 'Cerebrospinal fluid', pd: 1.00, adc: 3.0e-3, f15: [4000, 2000, 300, 'typical'], f3: [4300, 1900, 200, 'typical'] },
    fat: { name: 'Fat', pd: 0.90, adc: 0.02e-3, f15: [260, 80, 50, 'typical'], f3: [380, 70, 35, 'typical'] },
    muscle: { name: 'Muscle', pd: 0.75, adc: 1.5e-3, f15: [1008, 44, 30, B14], f3: [1412, 50, 25, B14] },
    lesion: { name: 'Lesion', pd: 0.85, adc: 1.2e-3, f15: [1300, 140, 90, 'typical'], f3: [1700, 130, 70, 'typical'] },
  };
  mr.tissues = function (B0) {
    const b = +B0 || 1.5, three = Math.abs(b - 3) < Math.abs(b - 1.5), used = three ? 3 : 1.5;
    return mr.TISSUE_KEYS.map(k => {
      const d = TIS[k], f = three ? d.f3 : d.f15, src = f[3];
      const sources = { t1: src === BRAIN ? 'typical' : src, t2: src === BRAIN ? 'typical' : src, t2s: 'typical', pd: 'typical', adc: 'typical' };
      const source = src === 'typical' ? 'All values typical (teaching values, not taken from a cited document).' : src === BRAIN ? BRAIN_TEXT
        : 'T1 and T2: Baselice et al. 2014, Sensors 14:2182, Table 3 (no uncertainties given). T2*, proton density and ADC: typical.';
      return { key: k, name: d.name, pd: d.pd, t1: f[0], t2: f[1], t2s: f[2], adc: d.adc, B0: used, source: source, sources: sources,
        note: Math.abs(b - used) > 1e-9 ? 'No table for ' + b + ' T: values for ' + used + ' T are shown.' : '' };
    });
  };
  mr.tissue = (key, B0) => mr.tissues(B0).find(t => t.key === key) || null;

  // ---------------------------------------------------------------- signal equations
  const t2s = t => (t.t2s > 0 ? t.t2s : t.t2);
  mr.se = function (t, TR, TE, o) {
    const E2 = Math.exp(-TE / t.t2);
    if (o && o.simple) return t.pd * (1 - Math.exp(-TR / t.t1)) * E2;
    return t.pd * (1 - 2 * Math.exp(-(TR - TE / 2) / t.t1) + Math.exp(-TR / t.t1)) * E2;
  };
  mr.ir = function (t, TR, TI, TE, o) {
    const te = TE || 0, decay = Math.exp(-te / (o && o.gre ? t2s(t) : t.t2));
    return t.pd * (1 - 2 * Math.exp(-TI / t.t1) + Math.exp(-TR / t.t1)) * decay;
  };
  mr.irMag = (t, TR, TI, TE, o) => Math.abs(mr.ir(t, TR, TI, TE, o));
  mr.gre = function (t, TR, TE, flip) {
    const a = flip * D2R, E1 = Math.exp(-TR / t.t1);
    return t.pd * Math.sin(a) * (1 - E1) / (1 - Math.cos(a) * E1) * Math.exp(-(TE || 0) / t2s(t));
  };
  mr.ernst = (TR, T1) => Math.acos(Math.exp(-TR / T1)) / D2R;
  mr.tiNull = (T1, TR) => T1 * Math.log(2 / (1 + (isFinite(TR) ? Math.exp(-TR / T1) : 0)));
  mr.signal = function (t, s) {
    switch (s.kind) {
      case 'se': return mr.se(t, s.TR, s.TE, s);
      case 'ir': return mr.ir(t, s.TR, s.TI, s.TE, s);
      case 'irmag': return mr.irMag(t, s.TR, s.TI, s.TE, s);
      case 'gre': return mr.gre(t, s.TR, s.TE, s.flip);
      default: throw new Error('Unknown sequence kind: ' + s.kind);
    }
  };

  // ---------------------------------------------------------------- Bloch simulator
  mr.ensemble = function (o) {
    o = o || {};
    const nf = Math.max(1, Math.round(o.n || 1)), nx = Math.max(1, Math.round(o.nx || 1)), N = nf * nx;
    const t1 = o.t1 === undefined ? 1000 : +o.t1, t2 = o.t2 === undefined ? 100 : +o.t2;
    const hw = o.t2star !== undefined ? mr.spreadForT2star(t2, +o.t2star) : Math.max(0, +o.spread || 0), c = +o.df || 0, shape = o.shape || 'lorentz';
    const fk = new Float64Array(nf);
    for (let k = 0; k < nf; k++) {
      const q = (k + 0.5) / nf;
      fk[k] = nf === 1 || !hw ? c : shape === 'uniform' ? c + hw * (2 * q - 1) : c + hw * Math.tan(PI * (q - 0.5));
    }
    const width = +o.width || 0;
    const e = { N: N, nf: nf, nx: nx, mx: new Float64Array(N), my: new Float64Array(N), mz: new Float64Array(N), df: new Float64Array(N), x: new Float64Array(N), t1: t1, t2: t2, spread: hw, shape: shape };
    for (let j = 0; j < nx; j++) for (let k = 0; k < nf; k++) {
      const i = j * nf + k;
      e.mz[i] = 1; e.df[i] = fk[k]; e.x[i] = nx === 1 ? 0 : width * ((j + 0.5) / nx - 0.5);
    }
    return e;
  };
  mr.copyEnsemble = e => Object.assign({}, e, { mx: Float64Array.from(e.mx), my: Float64Array.from(e.my), mz: Float64Array.from(e.mz), df: Float64Array.from(e.df), x: Float64Array.from(e.x) });
  mr.net = function (e) {
    let x = 0, y = 0, z = 0;
    for (let i = 0; i < e.N; i++) { x += e.mx[i]; y += e.my[i]; z += e.mz[i]; }
    x /= e.N; y /= e.N; z /= e.N;
    return { mx: x, my: y, mz: z, mxy: Math.hypot(x, y), phase: Math.atan2(y, x) / D2R };
  };
  // left-handed rotation by angle a (radians) about the unit vector u: v' = v cos a - (u x v) sin a + u (u.v)(1 - cos a)
  function rot(e, i, ux, uy, uz, a) {
    const vx = e.mx[i], vy = e.my[i], vz = e.mz[i], c = Math.cos(a), s = Math.sin(a), d = (ux * vx + uy * vy + uz * vz) * (1 - c);
    e.mx[i] = vx * c - (uy * vz - uz * vy) * s + ux * d;
    e.my[i] = vy * c - (uz * vx - ux * vz) * s + uy * d;
    e.mz[i] = vz * c - (ux * vy - uy * vx) * s + uz * d;
  }
  function relax(e, dt) {
    const E1 = isFinite(e.t1) ? Math.exp(-dt / e.t1) : 1, E2 = isFinite(e.t2) ? Math.exp(-dt / e.t2) : 1;
    for (let i = 0; i < e.N; i++) { e.mx[i] *= E2; e.my[i] *= E2; e.mz[i] = 1 - (1 - e.mz[i]) * E1; }
  }
  mr.pulse = function (e, flip, phase) {
    const a = (+flip || 0) * D2R, p = (+phase || 0) * D2R, ux = Math.cos(p), uy = Math.sin(p);
    for (let i = 0; i < e.N; i++) rot(e, i, ux, uy, 0, a);
    return e;
  };
  mr.precess = function (e, dt, G) {
    const g = +G || 0, k = 2 * PI * dt / 1000;
    for (let i = 0; i < e.N; i++) {
      const a = k * (e.df[i] + mr.GAMMA_BAR * g * e.x[i]), c = Math.cos(a), s = Math.sin(a), x = e.mx[i], y = e.my[i];
      e.mx[i] = x * c + y * s; e.my[i] = y * c - x * s;              // clockwise for a positive frequency
    }
    relax(e, dt);
    return e;
  };
  mr.nutate = function (e, b1, phase, dt, G) {
    const g = +G || 0, w1 = mr.GAMMA * (+b1 || 0) * 1e-6, p = (+phase || 0) * D2R, cp = Math.cos(p), sp = Math.sin(p), h = dt / 1000;
    relax(e, dt / 2);
    for (let i = 0; i < e.N; i++) {
      const wz = 2 * PI * (e.df[i] + mr.GAMMA_BAR * g * e.x[i]), wx = w1 * cp, wy = w1 * sp, W = Math.hypot(wx, wy, wz);
      if (W > 0) rot(e, i, wx / W, wy / W, wz / W, W * h);
    }
    relax(e, dt / 2);
    return e;
  };
  mr.spoil = function (e) { e.mx.fill(0); e.my.fill(0); return e; };

  // envelopes for shaped pulses, s in 0..1
  function envelope(ev) {
    if (typeof ev.shape === 'function') return ev.shape;
    const win = ev.window === 'hann' ? s => 0.5 * (1 + Math.cos(PI * (2 * s - 1))) : () => 1;
    if (ev.shape === 'sinc') { const L = ev.lobes || 2; return s => { const x = L * (2 * s - 1); return (Math.abs(x) < 1e-12 ? 1 : Math.sin(PI * x) / (PI * x)) * win(s); }; }
    if (ev.shape === 'gauss') return s => Math.exp(-0.5 * Math.pow(3 * (2 * s - 1), 2)) * win(s);
    return s => win(s);
  }
  function normEvent(e0) {
    const e = Object.assign({}, e0);
    e.type = e.type || (e.flip !== undefined || e.b1 !== undefined ? 'rf' : 'wait');
    if (e.type === 'grad') e.type = 'wait';
    e.dur = Math.max(0, +e.dur || 0); e.G = +e.G || 0;
    if (e.type === 'rf') {
      e.phase = +e.phase || 0;
      if (e.dur > 0) {
        e.env = envelope(e); e.steps = Math.max(1, Math.round(e.steps || (e.shape && e.shape !== 'rect' ? 64 : 16)));
        let area = 0; for (let k = 0; k < e.steps; k++) area += e.env((k + 0.5) / e.steps);
        area /= e.steps;                                           // mean envelope: the flip per unit peak amplitude and time
        if (e.b1 !== undefined && e.b1 !== null) { e.b1 = +e.b1; e.flip = mr.flipFromB1(e.b1, e.dur) * area; }
        else { e.flip = e.flip === undefined ? 90 : +e.flip; e.b1 = area ? mr.b1ForFlip(e.flip, e.dur) / area : 0; }
      } else { e.flip = e.flip === undefined ? 90 : +e.flip; e.b1 = null; }
    }
    e.instant = e.type === 'spoil' || e.type === 'mark' || (e.type === 'rf' && !e.dur);
    return e;
  }

  mr.runner = function (ens, events, o) {
    o = o || {};
    const ev = (events || []).map(normEvent);
    let T = 0;
    for (const e of ev) { e.t0 = T; T += e.dur; e.t1 = T; }
    const dt = o.dt > 0 ? +o.dt : Math.max(1e-3, T / 1000);
    for (const e of ev) e.sub = e.type === 'rf' && e.dur ? Math.min(dt, e.dur / e.steps) : dt;
    const start = mr.copyEnsemble(ens), record = o.record !== false, keep = !!o.keep;
    const R = { ens: ens, duration: T, dt: dt, t: 0, index: 0, done: !ev.length, marks: [],
      timeline: ev.map(e => ({ type: e.type, t0: e.t0, t1: e.t1, flip: e.flip, phase: e.phase, G: e.G, b1: e.b1, label: e.label || '', key: e.key || '' })) };
    let into = 0;
    const hist = () => ({ t: [], mx: [], my: [], mz: [], iso: keep ? [] : null });
    function sample() {
      if (!record) return;
      const n = mr.net(ens), H = R.history;
      H.t.push(R.t); H.mx.push(n.mx); H.my.push(n.my); H.mz.push(n.mz);
      if (keep) { const a = new Float32Array(3 * ens.N); for (let i = 0; i < ens.N; i++) { a[3 * i] = ens.mx[i]; a[3 * i + 1] = ens.my[i]; a[3 * i + 2] = ens.mz[i]; } H.iso.push(a); }
    }
    function finishEvent() { R.index++; into = 0; if (R.index >= ev.length) R.done = true; }
    // one step: an instantaneous event, or at most `limit` ms (and at most the event's own sub-step) of a timed one
    function stepOnce(limit) {
      if (R.done) return 0;
      const e = ev[R.index];
      if (e.instant || !e.dur) {
        if (e.type === 'rf') mr.pulse(ens, e.flip, e.phase);
        else if (e.type === 'spoil') mr.spoil(ens);
        else if (e.type === 'mark') R.marks.push({ label: e.label || '', t: R.t, i: record ? R.history.t.length - 1 : -1 });
        finishEvent();
        if (e.type !== 'mark' && e.dur === 0 && (e.type === 'rf' || e.type === 'spoil')) sample();
        return 0;
      }
      const left = e.dur - into;
      let hs = Math.min(e.sub, left, limit);
      if (left - hs < 1e-9 * Math.max(1, e.dur)) hs = left;
      if (e.type === 'rf') { const s = (into + hs / 2) / e.dur; mr.nutate(ens, e.b1 * e.env(s), e.phase, hs, e.G); }
      else mr.precess(ens, hs, e.G);
      into += hs; R.t += hs;
      if (hs === left) { R.t = e.t1; finishEvent(); }
      sample();
      return hs;
    }
    R.next = function () { if (!R.done) stepOnce(Infinity); return R; };
    R.advance = function (ms) { let left = +ms || 0; let guard = 0; while (!R.done && left > 1e-12 && guard++ < 1e7) left -= stepOnce(left); return R; };
    R.toEnd = function () { let guard = 0; while (!R.done && guard++ < 5e7) stepOnce(Infinity); return R; };
    R.net = () => mr.net(ens);
    R.reset = function () {
      for (const k of ['mx', 'my', 'mz']) ens[k].set(start[k]);
      R.t = 0; R.index = 0; into = 0; R.done = !ev.length; R.marks = []; R.history = record ? hist() : null; sample();
      return R;
    };
    R.history = record ? hist() : null;
    sample();
    return R;
  };

  mr.run = function (ens, events, o) {
    o = o || {};
    const R = mr.runner(ens, events, { dt: o.dt, keep: o.keep, record: true });
    const max = o.maxSamples || 200000, est = Math.ceil(R.duration / R.dt) + 2 * (events || []).length + 2;
    if (est > max) throw new Error('This run would record about ' + est + ' samples (limit ' + max + '): use a larger dt.');
    if (o.keep && est * ens.N > 4e6) throw new Error('Keeping every isochromat would need ' + est * ens.N + ' values: use fewer isochromats or a larger dt.');
    R.toEnd();
    const H = R.history, S = H.t.length, N = ens.N;
    const out = { S: S, N: N, t: Float64Array.from(H.t), mx: Float64Array.from(H.mx), my: Float64Array.from(H.my), mz: Float64Array.from(H.mz),
      mxy: new Float64Array(S), phase: new Float64Array(S), timeline: R.timeline, marks: R.marks, duration: R.duration, dt: R.dt, iso: null };
    for (let s = 0; s < S; s++) { out.mxy[s] = Math.hypot(out.mx[s], out.my[s]); out.phase[s] = Math.atan2(out.my[s], out.mx[s]) / D2R; }
    if (o.keep) {
      const ix = new Float32Array(S * N), iy = new Float32Array(S * N), iz = new Float32Array(S * N);
      for (let s = 0; s < S; s++) { const a = H.iso[s]; for (let k = 0; k < N; k++) { ix[s * N + k] = a[3 * k]; iy[s * N + k] = a[3 * k + 1]; iz[s * N + k] = a[3 * k + 2]; } }
      out.iso = { mx: ix, my: iy, mz: iz };
    }
    out.mark = label => { const m = out.marks.find(x => x.label === label); return m ? m.i : -1; };
    out.sampleAt = function (t) { let lo = 0, hi = S - 1; if (t <= out.t[0]) return 0; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (out.t[mid] <= t + 1e-12) lo = mid; else hi = mid - 1; } return lo; };
    return out;
  };

  // ready-made event lists
  mr.seq = {
    fid(o) { o = o || {}; return [{ type: 'rf', flip: o.flip === undefined ? 90 : o.flip, phase: o.phase || 0, dur: o.dur || 0, b1: o.b1, key: 'rf90', label: 'Excitation' }, { type: 'wait', dur: o.after === undefined ? 100 : o.after, key: 'fid', label: 'Free induction decay' }]; },
    spinEcho(o) {
      const TE = o.TE, after = o.after || 0;
      const list = [{ type: 'rf', flip: 90, phase: 0, key: 'rf90', label: '90 degree pulse' }, { type: 'wait', dur: TE / 2, key: 'dephase', label: 'Dephasing' },
        { type: 'rf', flip: 180, phase: 90, key: 'rf180', label: '180 degree pulse' }, { type: 'wait', dur: TE / 2, key: 'rephase', label: 'Rephasing' }, { type: 'mark', label: 'echo' }];
      if (after > 0) list.push({ type: 'wait', dur: after, key: 'after', label: 'After the echo' });
      return list;
    },
    gradientEcho(o) {
      const TE = o.TE, G = o.G === undefined ? 10 : o.G, after = o.after || 0;
      const list = [{ type: 'rf', flip: o.flip === undefined ? 90 : o.flip, phase: 0, key: 'rf', label: 'Excitation' }, { type: 'grad', G: -G, dur: TE / 2, key: 'dephase', label: 'Dephasing lobe' },
        { type: 'grad', G: G, dur: TE / 2, key: 'read', label: 'Read gradient' }, { type: 'mark', label: 'echo' }];
      list.push({ type: 'grad', G: G, dur: Math.max(TE / 2, after), key: 'read2', label: 'Read gradient' });
      return list;
    },
    inversion(o) {
      const list = [{ type: 'rf', flip: 180, phase: 0, key: 'rf180', label: 'Inversion pulse' }, { type: 'wait', dur: o.TI, key: 'ti', label: 'Inversion time' }, { type: 'mark', label: 'read' }];
      if (o.readout !== false) list.push({ type: 'rf', flip: 90, phase: 0, key: 'rf90', label: 'Readout pulse' });
      if (o.after > 0) list.push({ type: 'wait', dur: o.after, key: 'after', label: 'After the readout' });
      return list;
    },
    train(o) {
      const n = Math.max(1, Math.round(o.n || 1)), TR = o.TR, TE = Math.min(o.TE || 0, TR), sp = o.spoil || 'ideal', inc = o.increment === undefined ? 117 : o.increment, list = [];
      const cr = o.crusher && o.crusher.dur > 0 && o.crusher.dur < TR - TE ? o.crusher : null;
      for (let k = 0; k < n; k++) {
        const ph = sp === 'rf' ? ((o.phase || 0) + inc * k * (k + 1) / 2) % 360 : (o.phase || 0);
        list.push({ type: 'rf', flip: o.flip, phase: ph, key: 'rf', label: 'Pulse ' + (k + 1) });
        if (TE > 0) list.push({ type: 'wait', dur: TE, key: 'te' });
        list.push({ type: 'mark', label: 'echo' });
        const rest = TR - TE - (cr ? cr.dur : 0);
        if (rest > 0) list.push({ type: 'wait', dur: rest, key: 'tr' });
        if (cr) list.push({ type: 'grad', G: cr.G, dur: cr.dur, key: 'crusher', label: 'Spoiler gradient' });
        if (sp === 'ideal') list.push({ type: 'spoil', key: 'spoil' });
      }
      return list;
    },
  };

  // ---------------------------------------------------------------- Fourier transforms
  mr.isPow2 = n => n > 0 && (n & (n - 1)) === 0 && n === Math.floor(n);
  const TW = new Map();
  function twiddles(n) {
    let t = TW.get(n);
    if (!t) { t = { c: new Float64Array(n / 2), s: new Float64Array(n / 2) }; for (let k = 0; k < n / 2; k++) { t.c[k] = Math.cos(2 * PI * k / n); t.s[k] = Math.sin(2 * PI * k / n); } TW.set(n, t); }
    return t;
  }
  function fftCore(re, im, inv) {
    const n = re.length;
    if (!mr.isPow2(n)) throw new Error('FFT size must be a power of two, not ' + n);
    if (im.length !== n) throw new Error('FFT: real and imaginary parts differ in length');
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    const tw = twiddles(n), sg = inv ? 1 : -1;
    for (let len = 2; len <= n; len <<= 1) {
      const half = len >> 1, step = n / len;
      for (let i = 0; i < n; i += len) for (let k = 0; k < half; k++) {
        const wr = tw.c[k * step], wi = sg * tw.s[k * step], a = i + k, b = a + half;
        const xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
      }
    }
    if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
    return { re: re, im: im };
  }
  mr.fft1 = (re, im) => fftCore(re, im, false);
  mr.ifft1 = (re, im) => fftCore(re, im, true);
  function fft2d(re, im, nx, ny, inv) {
    if (re.length !== nx * ny || im.length !== nx * ny) throw new Error('fft2: arrays must hold nx x ny values');
    const Ctor = re.constructor === Float32Array ? Float32Array : Float64Array;
    const rr = new Ctor(nx), ri = new Ctor(nx);
    for (let j = 0; j < ny; j++) {
      const o = j * nx;
      for (let i = 0; i < nx; i++) { rr[i] = re[o + i]; ri[i] = im[o + i]; }
      fftCore(rr, ri, inv);
      for (let i = 0; i < nx; i++) { re[o + i] = rr[i]; im[o + i] = ri[i]; }
    }
    const cr = new Ctor(ny), ci = new Ctor(ny);
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < ny; j++) { cr[j] = re[j * nx + i]; ci[j] = im[j * nx + i]; }
      fftCore(cr, ci, inv);
      for (let j = 0; j < ny; j++) { re[j * nx + i] = cr[j]; im[j * nx + i] = ci[j]; }
    }
    return { re: re, im: im };
  }
  mr.fft2 = (re, im, nx, ny) => fft2d(re, im, nx, ny, false);
  mr.ifft2 = (re, im, nx, ny) => fft2d(re, im, nx, ny, true);
  function shift(a, nx, ny, back) {
    ny = ny || 1;
    const out = new a.constructor(a.length), hx = back ? nx - (nx >> 1) : nx >> 1, hy = back ? ny - (ny >> 1) : ny >> 1;
    for (let j = 0; j < ny; j++) { const jj = (j + hy) % ny; for (let i = 0; i < nx; i++) out[jj * nx + (i + hx) % nx] = a[j * nx + i]; }
    return out;
  }
  mr.fftshift = (a, nx, ny) => shift(a, nx, ny, false);
  mr.ifftshift = (a, nx, ny) => shift(a, nx, ny, true);

  // ---------------------------------------------------------------- phantoms
  const E = (cx, cy, a, b, rot, key) => ({ shape: 'ellipse', cx: cx, cy: cy, a: a, b: b, rot: rot || 0, key: key });
  const Rc = (cx, cy, w, hh, rot, key) => ({ shape: 'rect', cx: cx, cy: cy, w: w, h: hh, rot: rot || 0, key: key });
  function inside(s, u, v) {
    const dx = u - s.cx, dy = v - s.cy, c = Math.cos(s.rot), sn = Math.sin(s.rot), xr = dx * c + dy * sn, yr = -dx * sn + dy * c;
    if (s.shape === 'rect') return Math.abs(xr) <= s.w / 2 && Math.abs(yr) <= s.h / 2;
    return (xr / s.a) * (xr / s.a) + (yr / s.b) * (yr / s.b) <= 1;
  }
  function headShapes(o) {
    const L = [E(0, 0, 0.78, 0.92, 0, 'fat'), E(-0.735, 0.08, 0.035, 0.30, 0, 'muscle'), E(0.735, 0.08, 0.035, 0.30, 0, 'muscle'),
      E(0, 0, 0.72, 0.86, 0, 'bone'), E(0, 0, 0.665, 0.805, 0, 'csf'), E(0, 0, 0.64, 0.78, 0, 'gm'), E(0, 0, 0.56, 0.70, 0, 'wm'),
      Rc(0, 0.62, 0.022, 0.34, 0, 'csf'), Rc(0, -0.62, 0.022, 0.34, 0, 'csf'),
      E(-0.24, -0.02, 0.085, 0.13, 0, 'gm'), E(0.24, -0.02, 0.085, 0.13, 0, 'gm'),
      E(-0.11, 0.10, 0.06, 0.24, -0.18, 'csf'), E(0.11, 0.10, 0.06, 0.24, 0.18, 'csf'), E(0, -0.08, 0.02, 0.07, 0, 'csf')];
    if (o.lesion !== false) { const l = Object.assign({ u: 0.32, v: 0.36, r: 0.075 }, o.lesion || {}); L.push(E(l.u, l.v, l.r, l.r, 0, 'lesion')); }
    return L;
  }
  function gridShapes(o, fov) {
    const R = 0.88, p = (o.pitch || 20) / (fov / 2), lw = (o.line || 2) / (fov / 2), L = [E(0, 0, R, R, 0, 'fill')];
    for (let k = -Math.floor(R / p); k <= Math.floor(R / p); k++) {
      const c = k * p, half = Math.sqrt(Math.max(0, R * R - c * c)) - 0.04;
      if (half <= 0) continue;
      L.push(Rc(c, 0, lw, 2 * half, 0, 'feature')); L.push(Rc(0, c, 2 * half, lw, 0, 'feature'));
    }
    return L;
  }
  function resolutionShapes(o, fov) {
    const unit = fov / 2, L = [E(0, 0, 0.9, 0.9, 0, 'fill')], widths = o.widths || [4, 3, 2, 1.5, 1, 0.75], len = 20 / unit;
    widths.forEach((w, g) => {
      const ww = w / unit, cu = -0.5 + 0.5 * (g % 3), row = Math.floor(g / 3);
      for (let b = -1; b <= 1; b++) {
        L.push(Rc(cu + 2 * b * ww, row ? 0.12 : 0.45, ww, len, 0, 'feature'));          // vertical bars: resolve along x
        L.push(Rc(cu, (row ? -0.55 : -0.22) + 2 * b * ww, len, ww, 0, 'feature'));     // horizontal bars: resolve along y
      }
    });
    return L;
  }
  mr.phantom = function (kind, n, o) {
    o = o || {}; n = Math.round(n || 128);
    const fov = o.fov || (kind === 'head' ? 240 : kind === 'resolution' ? 200 : 250);
    const shapes = kind === 'head' ? headShapes(o) : kind === 'grid' ? gridShapes(o, fov) : kind === 'resolution' ? resolutionShapes(o, fov) : kind === 'disc' ? [E(0, 0, (o.diameter || 190) / fov, (o.diameter || 190) / fov, 0, 'fill')] : null;
    if (!shapes) throw new Error('Unknown phantom: ' + kind);
    const keys = ['air'];
    for (const s of shapes) { if (keys.indexOf(s.key) < 0) keys.push(s.key); s.label = keys.indexOf(s.key); }
    const labelAt = (u, v) => { let l = 0; for (const s of shapes) if (inside(s, u, v)) l = s.label; return l; };
    const labels = new Uint8Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) labels[j * n + i] = labelAt(2 * (i + 0.5) / n - 1, 1 - 2 * (j + 0.5) / n);
    const ph = { kind: kind, nx: n, ny: n, fov: fov, dx: fov / n, labels: labels, keys: keys, shapes: shapes, labelAt: labelAt };
    ph.count = key => { const l = keys.indexOf(key); let c = 0; if (l < 0) return 0; for (let i = 0; i < labels.length; i++) if (labels[i] === l) c++; return c; };
    return ph;
  };
  mr.render = function (ph, values, o) {
    o = o || {};
    const val = ph.keys.map((k, l) => { const v = typeof values === 'function' ? values(k, l) : Array.isArray(values) || ArrayBuffer.isView(values) ? values[l] : values ? values[k] : 0; return isFinite(+v) ? +v : 0; });
    const n = ph.nx, out = new Float32Array(n * ph.ny), ss = Math.max(1, Math.round(o.ss || 1));
    if (ss === 1) { for (let i = 0; i < out.length; i++) out[i] = val[ph.labels[i]]; return out; }
    for (let j = 0; j < ph.ny; j++) for (let i = 0; i < n; i++) {
      let s = 0;
      for (let b = 0; b < ss; b++) for (let a = 0; a < ss; a++) s += val[ph.labelAt(2 * (i + (a + 0.5) / ss) / n - 1, 1 - 2 * (j + (b + 0.5) / ss) / ph.ny)];
      out[j * n + i] = s / (ss * ss);
    }
    return out;
  };

  // ---------------------------------------------------------------- k-space helpers
  mr.magnitude = function (re, im) { const out = new Float32Array(re.length); for (let i = 0; i < re.length; i++) out[i] = Math.hypot(re[i], im ? im[i] : 0); return out; };
  mr.toKspace = function (img, nx, ny, imgIm) {
    const re = mr.ifftshift(Float64Array.from(img), nx, ny), im = imgIm ? mr.ifftshift(Float64Array.from(imgIm), nx, ny) : new Float64Array(nx * ny);
    mr.fft2(re, im, nx, ny);
    return { re: mr.fftshift(re, nx, ny), im: mr.fftshift(im, nx, ny) };
  };
  mr.toImage = function (k, nx, ny) {
    const re = mr.ifftshift(Float64Array.from(k.re), nx, ny), im = mr.ifftshift(Float64Array.from(k.im), nx, ny);
    mr.ifft2(re, im, nx, ny);
    return { re: mr.fftshift(re, nx, ny), im: mr.fftshift(im, nx, ny) };
  };
  mr.lineMask = function (n, o) {
    o = o || {};
    const m = new Uint8Array(n), c = n >> 1;
    const keepN = o.lines !== undefined ? Math.max(0, Math.min(n, Math.round(o.lines))) : Math.round(n * Math.max(0, Math.min(1, o.keep === undefined ? 1 : +o.keep)));
    const lo = c - (keepN >> 1), hi = lo + keepN - 1;
    for (let j = 0; j < n; j++) { const mid = j >= lo && j <= hi; m[j] = (o.edges ? !mid || keepN >= n : mid) ? 1 : 0; }
    const R = Math.max(1, Math.round(o.R || 1));
    if (R > 1) {
      const nA = Math.round(n * Math.max(0, Math.min(1, +o.acs || 0))), alo = c - (nA >> 1), ahi = alo + nA - 1, off = Math.round(o.offset || 0);
      for (let j = 0; j < n; j++) if (!(((j - c - off) % R + R) % R === 0 || (j >= alo && j <= ahi))) m[j] = 0;
    }
    if (o.partial !== undefined && o.partial < 1) { const last = Math.round(n * Math.max(0, +o.partial)); for (let j = last; j < n; j++) m[j] = 0; }
    return m;
  };
  mr.applyMask = function (k, nx, ny, mask, o) {
    const re = Float64Array.from(k.re), im = Float64Array.from(k.im), cols = o && o.cols, full = mask.length === nx * ny;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const on = full ? mask[j * nx + i] : cols ? mask[i] : mask[j];
      if (!on) { re[j * nx + i] = 0; im[j * nx + i] = 0; }
    }
    return { re: re, im: im };
  };
  mr.zeroFill = function (k, nx, ny, NX, NY) {
    if (NX < nx || NY < ny) throw new Error('zeroFill: the new matrix must not be smaller');
    const re = new Float64Array(NX * NY), im = new Float64Array(NX * NY), ox = (NX >> 1) - (nx >> 1), oy = (NY >> 1) - (ny >> 1), f = (NX * NY) / (nx * ny);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { re[(j + oy) * NX + i + ox] = k.re[j * nx + i] * f; im[(j + oy) * NX + i + ox] = k.im[j * nx + i] * f; }
    return { re: re, im: im, nx: NX, ny: NY };
  };
  // the lobe that contains sample k: its full width at half of p[k], and the first and last samples above that half
  function lobe(p, k) {
    const half = p[k] / 2;
    let a = k; while (a > 0 && p[a - 1] > half) a--;
    let b = k; while (b < p.length - 1 && p[b + 1] > half) b++;
    const left = a > 0 ? a - 1 + (half - p[a - 1]) / (p[a] - p[a - 1]) : a, right = b < p.length - 1 ? b + (p[b] - half) / (p[b] - p[b + 1]) : b;
    return { width: right - left, a: a, b: b };
  }
  mr.fwhm = function (p) {
    let k = 0; for (let i = 1; i < p.length; i++) if (p[i] > p[k]) k = i;
    return lobe(p, k).width;
  };
  mr.fwhmAt = (p, k) => lobe(p, Math.max(0, Math.min(p.length - 1, Math.round(k)))).width;
  mr.psf = function (w, o) {
    const n = w.length, N = Math.max(n, (o && o.pad) || n);
    if (!mr.isPow2(N) || !mr.isPow2(n)) throw new Error('psf: sizes must be powers of two');
    const re = new Float64Array(N), im = new Float64Array(N), off = (N >> 1) - (n >> 1);
    for (let j = 0; j < n; j++) re[j + off] = +w[j] * (N / n);
    const a = mr.ifftshift(re, N), b = mr.ifftshift(im, N);
    mr.ifft1(a, b);
    const pr = mr.fftshift(a, N), pi = mr.fftshift(b, N), mag = new Float64Array(N);
    let peak = 0; for (let i = 0; i < N; i++) { mag[i] = Math.hypot(pr[i], pi[i]); if (mag[i] > peak) peak = mag[i]; }
    if (peak > 0) for (let i = 0; i < N; i++) mag[i] /= peak;
    // widths describe the central lobe (the zero position, index N/2), never a replica of equal height elsewhere
    const c = N >> 1, L = peak > 0 ? lobe(mag, c) : null, replicas = [];
    if (L) for (let i = 0; i < N; i++) {
      if (i >= L.a - 1 && i <= L.b + 1) continue;
      const v = mag[i];
      // the transform is periodic, so neighbours wrap round: a replica cut by the edge of the array is listed once
      if (v >= 0.5 * mag[c] && v >= mag[(i - 1 + N) % N] && v > mag[(i + 1) % N]) replicas.push({ offset: (i - c) * n / N, height: v / mag[c] });
    }
    return { re: pr, im: pi, mag: mag, peak: peak, n: N, fwhm: L ? L.width * n / N : NaN, replicas: replicas };
  };
  mr.kgrid = (n, fov) => ({ dk: 1 / fov, kmax: n / (2 * fov), dx: fov / n });
  mr.noise = function (re, im, sigma, rng) {
    const g = rng || mr.rng(1);
    for (let i = 0; i < re.length; i++) { re[i] += sigma * g.gauss(); im[i] += sigma * g.gauss(); }
    return { re: re, im: im };
  };
  mr.rician = sigma => ({ mean: sigma * mr.RICIAN.mean, sd: sigma * mr.RICIAN.sd });
})();
