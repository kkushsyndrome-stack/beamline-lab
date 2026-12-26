/* Beamline Lab, MR, PET and image guidance: the imaging physics around radiotherapy other than CT.
 * BL.imaging holds the pure functions (signal equations, fft2, suv, recovery, mutualInformation, ...); the page is
 * BL.views.imaging, in eight tabs. Times are in ms unless a name says otherwise, lengths in mm, fields in tesla.
 *
 * Where the numbers come from:
 *   tissue parameters (T1, T2, T2*, proton density, ultrasound speeds and densities)   typical, rounded values, shown
 *                       as editable defaults. They are not taken from one document and real tissues vary by person,
 *                       sequence and method: never quote them as measurements;
 *   attenuation coefficients (x-ray contrast, PET attenuation, cupping)   the NIST tables already in the program's engine;
 *   positron CSDA range   the engine's electron range tables, at the mean and end-point energies of each isotope;
 *   everything else       physics derived in this file, with the formula in the text of the page.
 * Not looked up while writing: the point-based registration error formula (Fitzpatrick and West, and later authors) is
 * given as the usual first-order result and is marked as such on the page. */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const GAMMA = 42.577;            // MHz per tesla, proton gyromagnetic ratio over 2 pi
  const FAT_PPM = 3.5;             // typical fat-water chemical shift, ppm

  // ================= pure physics =================
  // ---- MR signal equations ----
  // Spin echo, ideal 90 and 180 pulses: S = PD (1 - exp(-TR/T1)) exp(-TE/T2)
  const seSignal = (pd, t1, t2, tr, te) => t1 > 0 ? pd * (1 - Math.exp(-tr / t1)) * Math.exp(-te / t2) : 0;
  // Inversion recovery, magnitude image, inversion at -TI, readout 90: S = PD |1 - 2 exp(-TI/T1) + exp(-TR/T1)| exp(-TE/T2)
  const irSignal = (pd, t1, t2, tr, te, ti) => t1 > 0 ? pd * Math.abs(1 - 2 * Math.exp(-ti / t1) + Math.exp(-tr / t1)) * Math.exp(-te / t2) : 0;
  // Spoiled gradient echo: S = PD sin(a) (1 - E1) / (1 - E1 cos(a)) exp(-TE/T2*), E1 = exp(-TR/T1), a in degrees
  const greSignal = (pd, t1, t2s, tr, te, deg) => {
    if (!(t1 > 0)) return 0;
    const a = deg * Math.PI / 180, e1 = Math.exp(-tr / t1);
    return pd * Math.sin(a) * (1 - e1) / (1 - e1 * Math.cos(a)) * Math.exp(-te / t2s);
  };
  const ernst = (tr, t1) => Math.acos(Math.exp(-tr / t1)) * 180 / Math.PI;                 // degrees
  const nullTI = (t1, tr) => t1 * Math.log(2 / (1 + Math.exp(-tr / t1)));                    // inversion time that nulls a tissue
  function signal(seq, p, o) {   // p: { pd, t1, t2, t2s }, o: { tr, te, ti, flip }
    if (seq === 'ir') return irSignal(p.pd, p.t1, p.t2, o.tr, o.te, o.ti);
    if (seq === 'gre') return greSignal(p.pd, p.t1, p.t2s, o.tr, o.te, o.flip);
    return seSignal(p.pd, p.t1, p.t2, o.tr, o.te);
  }

  // ---- fast Fourier transform (radix 2) and a direct DFT to check it ----
  function fft1(re, im, n, inv) {
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = (inv ? 2 : -2) * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang), half = len >> 1;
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
  const pow2 = n => n > 0 && (n & (n - 1)) === 0;
  // In place, unitary scaling (1/sqrt(nx ny)), so forward then inverse returns the input and Parseval holds. Index = iy * nx + ix.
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
    const s = 1 / Math.sqrt(nx * ny);
    for (let i = 0; i < nx * ny; i++) { re[i] *= s; im[i] *= s; }
  }
  // The definition, slowly: X[u,v] = (1/sqrt(nx ny)) sum x[a,b] exp(-+2 pi i (u a / nx + v b / ny)). Returns new arrays.
  function dft2(re, im, nx, ny, inv) {
    const or = new Float64Array(nx * ny), oi = new Float64Array(nx * ny), sg = inv ? 1 : -1, s = 1 / Math.sqrt(nx * ny);
    for (let v = 0; v < ny; v++) for (let u = 0; u < nx; u++) {
      let sr = 0, si = 0;
      for (let b = 0; b < ny; b++) for (let a = 0; a < nx; a++) {
        const ph = sg * 2 * Math.PI * (u * a / nx + v * b / ny), c = Math.cos(ph), n = Math.sin(ph), i = b * nx + a;
        sr += re[i] * c - im[i] * n; si += re[i] * n + im[i] * c;
      }
      or[v * nx + u] = sr * s; oi[v * nx + u] = si * s;
    }
    return { re: or, im: oi };
  }
  // k-space with the centre in the middle of the array (swap quadrants); it is its own inverse for even sizes
  function fftshift(a, nx, ny) {
    const o = new Float64Array(nx * ny), hx = nx >> 1, hy = ny >> 1;
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) o[((y + hy) % ny) * nx + (x + hx) % nx] = a[y * nx + x];
    return o;
  }

  // ---- small random numbers (repeatable) ----
  function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function gauss(r) { const a = Math.max(1e-12, r()), b = r(); return Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * b); }

  // ---- k-space edits. Input: a real image (n by n). Output: the edited image and k-space (centred, magnitude) ----
  // mode: none | hole (remove the centre, radius in lines) | edge (keep only the centre) | under (keep every kth line)
  //       | spike (one bad k-space point) | ghost (periodic motion between lines); p.noise adds noise (k-space sigma)
  function kspaceEdit(img, n, mode, p) {
    p = p || {};
    const re = Float64Array.from(img), im = new Float64Array(n * n);
    fft2(re, im, n, n, false);
    const c = n >> 1, kr = fftshift(re, n, n), ki = fftshift(im, n, n);      // now (c, c) is k = 0
    const r = rng(p.seed || 7);
    let note = '';
    if (mode === 'hole') {
      const R = p.size || 4;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (Math.hypot(x - c, y - c) <= R) { kr[y * n + x] = 0; ki[y * n + x] = 0; }
      note = 'Without the centre of k-space the broad contrast is gone and only edges remain.';
    } else if (mode === 'edge') {
      const R = p.size || 16;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const out = p.round ? Math.hypot(x - c, y - c) > R : Math.max(Math.abs(x - c), Math.abs(y - c)) > R;
        if (out) { kr[y * n + x] = 0; ki[y * n + x] = 0; }
      }
      note = 'Discarding the outer k-space removes fine detail, and the sharp cut-off leaves ringing beside every edge (Gibbs).';
    } else if (mode === 'under') {
      const k = Math.max(1, Math.round(p.size || 2));
      for (let y = 0; y < n; y++) if ((y - c) % k !== 0) for (let x = 0; x < n; x++) { kr[y * n + x] = 0; ki[y * n + x] = 0; }
      note = k > 1 ? 'Every ' + k + 'th phase-encode line is kept, so the unaliased field of view shrinks to 1/' + k + ' and anatomy beyond it folds back (aliasing).' : 'All lines kept.';
    } else if (mode === 'spike') {
      const sx = (p.sx === undefined ? 20 : p.sx), sy = (p.sy === undefined ? 12 : p.sy), amp = (p.amp === undefined ? 1 : p.amp);
      let mx = 0; for (let i = 0; i < n * n; i++) mx = Math.max(mx, Math.hypot(kr[i], ki[i]));
      kr[(c + sy) * n + (c + sx)] += amp * mx * 0.2; kr[(c - sy) * n + (c - sx)] += amp * mx * 0.2;
      note = 'One bad point in k-space becomes a stripe pattern across the whole image: the stripes’ direction and spacing follow the point’s position.';
    } else if (mode === 'ghost') {
      // lines acquired in the second half of each motion period see the object displaced by A pixels along the phase direction
      const A = p.size || 3, period = Math.max(2, Math.round(p.period || 2));
      for (let y = 0; y < n; y++) {
        if ((y % period) < period / 2) continue;
        const ky = (y - c) / n, ph = -2 * Math.PI * ky * A, cr = Math.cos(ph), ci = Math.sin(ph);
        for (let x = 0; x < n; x++) { const i = y * n + x, a = kr[i], b = ki[i]; kr[i] = a * cr - b * ci; ki[i] = a * ci + b * cr; }
      }
      note = 'The object moved by ' + A + ' pixels during part of the scan. Lines acquired while it was displaced disagree with the rest, and the disagreement repeats with the motion period, so copies (ghosts) appear across the phase-encode direction.';
    }
    if (p.noise > 0) for (let i = 0; i < n * n; i++) { kr[i] += p.noise * gauss(r); ki[i] += p.noise * gauss(r); }
    const kmag = new Float64Array(n * n);
    for (let i = 0; i < n * n; i++) kmag[i] = Math.hypot(kr[i], ki[i]);
    const br = fftshift(kr, n, n), bi = fftshift(ki, n, n);
    fft2(br, bi, n, n, true);
    const out = new Float64Array(n * n);
    for (let i = 0; i < n * n; i++) out[i] = Math.hypot(br[i], bi[i]);
    return { image: out, kmag: kmag, note: note };
  }

  // ---- MR image quality relations ----
  // SNR relative to a reference: proportional to voxel volume and sqrt(averages x phase-encode steps / bandwidth per pixel)
  function relSNR(s, ref) {
    const vol = s.fov / s.nx * s.fov / s.ny * s.slice, vref = ref.fov / ref.nx * ref.fov / ref.ny * ref.slice;
    return (vol / vref) * Math.sqrt((s.nex * s.ny / s.bw) / (ref.nex * ref.ny / ref.bw));
  }
  // frequency-encode gradient (mT/m) for a receive bandwidth per pixel (Hz), nfe samples and field of view (mm)
  const gradientFromBW = (bwPix, nfe, fovMm) => bwPix * nfe / (GAMMA * 1e6 * fovMm * 1e-3) * 1e3;
  // displacement along the readout direction (mm) for an off-resonance of df Hz
  const shiftMm = (dfHz, bwPix, fovMm, nfe) => dfHz / bwPix * (fovMm / nfe);
  const chemShiftHz = B0 => FAT_PPM * 1e-6 * GAMMA * 1e6 * B0;
  const ppmToHz = (ppm, B0) => ppm * 1e-6 * GAMMA * 1e6 * B0;

  // ---- PET ----
  const decayFactor = (minutes, halfLifeMin) => Math.exp(-Math.LN2 * minutes / halfLifeMin);
  // SUV = tissue concentration / (injected activity at the time of the scan / body mass); concentration kBq/mL, dose MBq,
  // mass kg, density 1 g/mL. minutes: time from the dose measurement to the image time (the dose is decayed to match).
  function suv(concKBqPerML, doseMBq, massKg, minutes, halfLifeMin) {
    const d = doseMBq * 1000 * (minutes ? decayFactor(minutes, halfLifeMin || 109.77) : 1);       // kBq
    return concKBqPerML / (d / (massKg * 1000));
  }
  // lean body mass, kg (James formula): sex 'm' or 'f', mass kg, height cm
  const leanMass = (sex, kg, cm) => sex === 'f' ? 1.07 * kg - 148 * Math.pow(kg / cm, 2) : 1.10 * kg - 128 * Math.pow(kg / cm, 2);
  function erf(x) {
    const ax = Math.abs(x);
    let r;
    if (ax < 2.5) { let sum = ax, term = ax; for (let n = 1; n < 80; n++) { term *= -ax * ax / n; sum += term / (2 * n + 1); if (Math.abs(term) < 1e-17) break; } r = 2 / Math.sqrt(Math.PI) * sum; }
    else { let f = 0; for (let k = 60; k >= 1; k--) f = k / 2 / (ax + f); r = 1 - Math.exp(-ax * ax) / (Math.sqrt(Math.PI) * (ax + f)); }
    return x < 0 ? -r : r;
  }
  // Peak of a uniform sphere (diameter D) blurred by a 3D Gaussian of the given FWHM: the fraction of the Gaussian inside the sphere
  function recovery(D, fwhm) {
    if (!(fwhm > 0)) return 1;
    const s = fwhm / 2.354820045, a = D / 2 / s;
    return erf(a / Math.SQRT2) - Math.sqrt(2 / Math.PI) * a * Math.exp(-a * a / 2);
  }
  // Value at distance z0 from the centre, along an axis, of a sphere of radius R blurred by a Gaussian (sigma s), relative to 1 inside
  function sphereAt(R, s, z0) {
    if (!(s > 0)) return Math.abs(z0) < R ? 1 : (Math.abs(z0) === R ? 0.5 : 0);
    const n = 160, step = 2 * R / n;
    let sum = 0;
    for (let i = 0; i <= n; i++) {
      const z = -R + i * step, w = (i === 0 || i === n) ? 1 : (i % 2 ? 4 : 2);
      sum += w * Math.exp(-(z - z0) * (z - z0) / (2 * s * s)) / (s * Math.sqrt(2 * Math.PI)) * (1 - Math.exp(-Math.max(0, R * R - z * z) / (2 * s * s)));
    }
    return sum * step / 3;
  }
  function sphereProfile(D, fwhm, xs) { const R = D / 2, s = fwhm / 2.354820045; return xs.map(x => sphereAt(R, s, x)); }
  // Diameter of the outline drawn at a fraction of the maximum. tbr: true lesion-to-background ratio. sub: threshold taken
  // above the background (true) or as a fraction of the absolute maximum (false). Infinity when the level is below background.
  function thresholdDiameter(D, fwhm, frac, tbr, sub) {
    const R = D / 2, s = fwhm / 2.354820045, fmax = sphereAt(R, s, 0);
    const imax = 1 + (tbr - 1) * fmax, level = sub ? 1 + frac * (imax - 1) : frac * imax;
    if (level <= 1) return Infinity;
    const g = z => 1 + (tbr - 1) * sphereAt(R, s, z) - level;
    let lo = 0, hi = R + 6 * s;
    if (g(lo) < 0) return 0;
    if (g(hi) > 0) return Infinity;
    for (let k = 0; k < 36; k++) { const mid = 0.5 * (lo + hi); if (g(mid) > 0) lo = mid; else hi = mid; }
    return 2 * 0.5 * (lo + hi);
  }
  // Noise-equivalent count rate for the schematic scanner model: activity a (arbitrary units), randoms equal trues at ax,
  // scatter fraction sf = S / (T + S), dead-time constant ad; k = 1 when the randoms are estimated with little noise (from the singles, or smoothed),
  // k = 2 when the counts of a delayed window are subtracted, whose own noise is then added once more
  function necr(a, o) {
    const d = Math.exp(-a / o.ad), T = d * a, S = T * o.sf / (1 - o.sf), R = d * a * a / o.ax;
    return { T: T, S: S, R: R, necr: T * T / (T + S + o.k * R) };
  }
  // ---- registration measures. a, b: arrays of values in [0, 1] ----
  function ssd(a, b) { let s = 0, n = 0; for (let i = 0; i < a.length; i++) { if (a[i] !== a[i] || b[i] !== b[i]) continue; const d = a[i] - b[i]; s += d * d; n++; } return n ? s / n : 0; }
  function ncc(a, b) {
    let ma = 0, mb = 0, n = 0;
    for (let i = 0; i < a.length; i++) { if (a[i] !== a[i] || b[i] !== b[i]) continue; ma += a[i]; mb += b[i]; n++; }
    if (!n) return 0;
    ma /= n; mb /= n;
    let sab = 0, saa = 0, sbb = 0;
    for (let i = 0; i < a.length; i++) { if (a[i] !== a[i] || b[i] !== b[i]) continue; const x = a[i] - ma, y = b[i] - mb; sab += x * y; saa += x * x; sbb += y * y; }
    return saa > 0 && sbb > 0 ? sab / Math.sqrt(saa * sbb) : 0;
  }
  // mutual information in bits from a joint histogram with bins x bins cells. Pairs with a NaN are left out (outside the overlap).
  function mutualInformation(a, b, bins) {
    bins = bins || 32;
    const J = new Float64Array(bins * bins), pa = new Float64Array(bins), pb = new Float64Array(bins);
    let N = 0;
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== a[i] || b[i] !== b[i]) continue;
      const u = Math.min(bins - 1, Math.max(0, Math.floor(a[i] * bins))), v = Math.min(bins - 1, Math.max(0, Math.floor(b[i] * bins)));
      J[v * bins + u]++; pa[u]++; pb[v]++; N++;
    }
    if (!N) return 0;
    let mi = 0;
    for (let v = 0; v < bins; v++) for (let u = 0; u < bins; u++) { const j = J[v * bins + u]; if (j > 0) mi += j / N * Math.log2(j * N / (pa[u] * pb[v])); }
    return mi;
  }
  // first-order target registration error (mm) for point-based rigid registration with N fiducials, isotropic
  // fiducial localisation error fle (mm), RMS distance r of the fiducials from their centroid and target distance d
  const treEstimate = (fle, n, r, d) => Math.sqrt(fle * fle / n * (1 + d * d / (r * r)));
  const freExpected = (fle, n) => fle * Math.sqrt(Math.max(0, 1 - 2 / n));

  // ---- ultrasound ----
  const impedance = (rhoGcm3, c) => rhoGcm3 * c / 1000;                       // MRayl: (g/cm3)(m/s) / 1000
  const reflectionCoeff = (z1, z2) => Math.pow((z2 - z1) / (z2 + z1), 2);   // intensity fraction reflected, normal incidence
  // depth error (mm) when the scanner assumes c0 and the beam crosses t mm of tissue with speed c
  const usDepthError = (t, c, c0) => t * (c0 / c - 1);

  // ---- x-ray attenuation from the engine's NIST tables ----
  const MATKEY = { water: 'water', soft: 'water', bone: 'bone', lung: 'lung' };
  function muLin(name, keV) {      // linear attenuation coefficient, 1/cm
    const m = BL.B.MATS[BL.ID[MATKEY[name]]];
    return m.muRho(keV / 1000) * (name === 'soft' || name === 'water' ? 1 : m.rho);
  }
  const subjectContrast = (a, b, keV, t) => 1 - Math.exp(-(muLin(a, keV) - muLin(b, keV)) * t);  // detail a in a background of b, t cm thick
  // Polychromatic spectrum of a kV tube, a shape only: energy-weighted intensity ~ (kVp - E) exp(-mu_Al x filtration)
  function kvSpectrum(kvp, alMm) {
    const out = [], Al = BL.B.MATS[BL.ID.aluminium];
    for (let e = 15; e < kvp; e += 5) { const mu = Al && Al.muRho ? Al.muRho(e / 1000) * Al.rho : 0; out.push({ e: e, w: (kvp - e) * Math.exp(-mu * alMm / 10) }); }
    return out;
  }
  function polyProjection(spec, L) {  // -ln(detected / incident) for an energy-integrating detector behind water of thickness L (cm)
    let a = 0, b = 0;
    for (const s of spec) { a += s.w; b += s.w * Math.exp(-muLin('water', s.e) * L); }
    return -Math.log(b / a);
  }

  // ================= phantoms and tissue tables =================
  // Labels: 0 air, 1 white matter, 2 grey matter, 3 fluid (CSF in the head, urine in the pelvis), 4 fat, 5 muscle (soft tissue),
  // 6 lesion, 7 cortical bone.
  const TISS = [['wm', 'White matter', 1], ['gm', 'Grey matter', 2], ['csf', 'CSF or urine', 3], ['fat', 'Fat', 4], ['muscle', 'Muscle or soft tissue', 5], ['lesion', 'Lesion', 6], ['bone', 'Cortical bone', 7]];
  const LABEL_KEYS = ['air'].concat(TISS.map(t => t[0]));
  // Typical, rounded values (ms) and relative proton density; real tissues vary. T2* is typical, about 0.6 to 0.7 of T2 for brain at 1.5 T.
  const DEFAULTS = {
    '1.5': { wm: { pd: 0.70, t1: 600, t2: 80, t2s: 55 }, gm: { pd: 0.80, t1: 950, t2: 100, t2s: 65 }, csf: { pd: 1.0, t1: 4000, t2: 2000, t2s: 600 },
      fat: { pd: 0.90, t1: 260, t2: 70, t2s: 40 }, muscle: { pd: 0.75, t1: 900, t2: 50, t2s: 35 }, lesion: { pd: 0.88, t1: 1200, t2: 130, t2s: 80 }, bone: { pd: 0.05, t1: 300, t2: 1, t2s: 0.5 } },
    '3': { wm: { pd: 0.70, t1: 830, t2: 70, t2s: 45 }, gm: { pd: 0.80, t1: 1330, t2: 90, t2s: 50 }, csf: { pd: 1.0, t1: 4000, t2: 2000, t2s: 500 },
      fat: { pd: 0.90, t1: 370, t2: 65, t2s: 35 }, muscle: { pd: 0.75, t1: 1400, t2: 32, t2s: 25 }, lesion: { pd: 0.88, t1: 1600, t2: 120, t2s: 65 }, bone: { pd: 0.05, t1: 400, t2: 1, t2s: 0.5 } },
  };
  const copyPar = f => { const o = {}; for (const k in DEFAULTS[f]) o[k] = Object.assign({}, DEFAULTS[f][k]); return o; };
  const ell = (X, Y, cx, cy, a, b) => Math.hypot((X - cx) / a, (Y - cy) / b);
  function phantom(kind, n) {
    const lab = new Uint8Array(n * n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const X = (x + 0.5) / n * 2 - 1, Y = (y + 0.5) / n * 2 - 1;
      let L = 0;
      if (kind === 'pelvis') {
        const rb = ell(X, Y, 0, 0, 0.95, 0.62);
        if (rb <= 1) {
          L = rb > 0.88 ? 4 : 5;
          if (L === 5 && ell(X, Y, 0, 0.02, 0.40, 0.31) < 1) L = 4;                       // pelvic fat
          if (ell(X, Y, 0, 0.50, 0.13, 0.065) < 1) L = 7;                                  // sacrum
          for (const sx of [-1, 1]) { const d = Math.hypot(X - sx * 0.55, Y + 0.02); if (d < 0.17) L = d < 0.115 ? 4 : 7; }   // femoral heads: cortex, fatty marrow
          if (ell(X, Y, 0, -0.20, 0.17, 0.13) < 1) L = 3;                                  // bladder
          if (ell(X, Y, 0, 0.09, 0.14, 0.105) < 1) L = 5;                                  // prostate
          if (Math.hypot(X - 0.045, Y - 0.10) < 0.045) L = 6;                              // lesion in the prostate
          const dr = Math.hypot(X, Y - 0.31);
          if (dr < 0.10) L = dr < 0.065 ? 0 : 5;                                           // rectum with gas
        }
      } else {
        const re = ell(X, Y, 0, 0, 0.80, 0.95);
        if (re <= 1) {
          if (re > 0.94) L = (Math.abs(X) > 0.5 && Math.abs(Y) < 0.3) ? 5 : 4;            // scalp (and temporalis muscle)
          else if (re > 0.87) L = 7;                                                        // skull
          else if (re > 0.83) L = 3;                                                        // CSF
          else {
            L = (re / 0.83 > 0.80) ? 2 : 1;                                                 // cortex, white matter
            for (const sx of [-1, 1]) if (ell(X, Y, sx * 0.13, -0.06, 0.07, 0.19) < 1) L = 3;   // lateral ventricles
            if (ell(X, Y, 0, 0.12, 0.05, 0.05) < 1) L = 2;                                  // deep grey
            if (Math.hypot(X - 0.30, Y - 0.20) < 0.10) L = 6;                               // lesion
          }
        }
      }
      lab[y * n + x] = L;
    }
    return { n: n, kind: kind, lab: lab };
  }
  // The tissues that appear in each phantom, in display order
  const SHOWN = { head: ['wm', 'gm', 'csf', 'lesion'], pelvis: ['fat', 'muscle', 'csf', 'lesion'] };

  function mrImage(ph, seq, par, o) {
    const sig = [0], img = new Float64Array(ph.n * ph.n);
    for (const t of TISS) sig[t[2]] = signal(seq, par[t[0]], o);
    for (let i = 0; i < img.length; i++) img[i] = sig[ph.lab[i]];
    return { img: img, sig: sig };
  }

  // ---- two renderings of one phantom for the registration page ----
  const CT_LIKE = [0.0, 0.47, 0.46, 0.42, 0.30, 0.45, 0.48, 1.0];   // soft tissue contrast is small on CT, bone is far brighter
  function smooth(a, n) {
    const o = new Float64Array(n * n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      let s = 0, w = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const xx = x + i, yy = y + j; if (xx < 0 || yy < 0 || xx >= n || yy >= n) continue; const k = (i === 0 && j === 0) ? 4 : (i === 0 || j === 0 ? 2 : 1); s += k * a[yy * n + xx]; w += k; }
      o[y * n + x] = s / w;
    }
    return o;
  }
  function regImages(kind, n, noise) {
    const ph = phantom(kind, n), r = rng(11), par = DEFAULTS['1.5'];
    const mr = mrImage(ph, 'se', par, { tr: 500, te: 15 });
    let mx = 0; for (const v of mr.sig) mx = Math.max(mx, v);
    const ct = new Float64Array(n * n), m = new Float64Array(n * n);
    for (let i = 0; i < n * n; i++) { ct[i] = CT_LIKE[ph.lab[i]]; m[i] = mr.img[i] / mx; }
    const a = smooth(ct, n), b = smooth(m, n);
    for (let i = 0; i < n * n; i++) { a[i] = clamp(a[i] + (noise || 0) * gauss(r), 0, 1); b[i] = clamp(b[i] + (noise || 0) * gauss(r), 0, 1); }
    return { n: n, ct: a, mr: b, lab: ph.lab };
  }
  // Transform T(p) = R(th)(p - c) + c + d, in pixels; the output at p takes the source at T^-1(p). NaN outside the source.
  function inverseMap(x, y, n, tr) {
    const c = (n - 1) / 2, ct = Math.cos(tr.th * Math.PI / 180), st = Math.sin(tr.th * Math.PI / 180), px = x - c - tr.dx, py = y - c - tr.dy;
    return [ct * px + st * py + c, -st * px + ct * py + c];
  }
  function resample(src, n, trs) {     // trs: a list of transforms applied in order: first trs[0], then trs[1], ...
    const out = new Float64Array(n * n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      let p = [x, y];
      for (let k = trs.length - 1; k >= 0; k--) p = inverseMap(p[0], p[1], n, trs[k]);
      const fx = p[0], fy = p[1];
      if (fx < 0 || fy < 0 || fx > n - 1 || fy > n - 1) { out[y * n + x] = NaN; continue; }
      const x0 = Math.min(n - 2, Math.floor(fx)), y0 = Math.min(n - 2, Math.floor(fy)), ax = fx - x0, ay = fy - y0;
      out[y * n + x] = (src[y0 * n + x0] * (1 - ax) + src[y0 * n + x0 + 1] * ax) * (1 - ay) + (src[(y0 + 1) * n + x0] * (1 - ax) + src[(y0 + 1) * n + x0 + 1] * ax) * ay;
    }
    return out;
  }
  // similarity of fixed image f and moving image g (arrays with NaN outside the overlap)
  const similarity = (f, g) => ({ ssd: ssd(f, g), ncc: ncc(f, g), mi: mutualInformation(f, g, 24) });

  // ---- magnetic field of a sphere with a different susceptibility, in the slice through its centre ----
  // returns the fractional field change dB/B0 at (x, y) mm from the centre for sphere radius a (mm) and chi difference (ppm)
  // axial: B0 is perpendicular to the slice, so cos(theta) = 0 in the plane
  function sphereField(x, y, a, dchiPpm, axial) {
    const r = Math.max(Math.hypot(x, y), 1.15 * a), c2 = axial ? 0 : (y / Math.max(Math.hypot(x, y), 1e-9)) ** 2;
    return dchiPpm * 1e-6 / 3 * Math.pow(a / r, 3) * (3 * c2 - 1);
  }

  BL.imaging = {
    seSignal: seSignal, irSignal: irSignal, greSignal: greSignal, signal: signal, ernst: ernst, nullTI: nullTI,
    fft1: fft1, fft2: fft2, dft2: dft2, fftshift: fftshift, kspaceEdit: kspaceEdit, relSNR: relSNR,
    gradientFromBW: gradientFromBW, shiftMm: shiftMm, chemShiftHz: chemShiftHz, ppmToHz: ppmToHz, sphereField: sphereField,
    suv: suv, leanMass: leanMass, decayFactor: decayFactor, recovery: recovery, sphereProfile: sphereProfile, thresholdDiameter: thresholdDiameter, necr: necr,
    ssd: ssd, ncc: ncc, mutualInformation: mutualInformation, similarity: similarity, resample: resample, regImages: regImages,
    treEstimate: treEstimate, freExpected: freExpected, impedance: impedance, reflectionCoeff: reflectionCoeff, usDepthError: usDepthError,
    muLin: muLin, subjectContrast: subjectContrast, kvSpectrum: kvSpectrum, polyProjection: polyProjection,
    phantom: phantom, mrImage: mrImage, DEFAULTS: DEFAULTS, TISSUES: TISS, erf: erf, GAMMA: GAMMA,
  };

  // ================= the page: shared pieces =================
  // The page is one workbench with nine topics (a row of tabs in the head). A topic fills the regions of the frame through the
  // small context `c` that show() makes: c.dock (groups of controls), c.panes (the stage), c.tool (the toolbar), c.strip (the
  // read-outs), c.panel (the analysis). Leaving a topic empties them all again; nothing of the layout is made here.
  BL.addStyle('imaging',
    '.img-drop{height:100%;display:grid;place-items:center;padding:var(--sp-4)}' +
    '.img-cells :is(td,th){vertical-align:middle}.img-cells td .ui-num{width:8ch}' +
    // a head with a purpose line and a topic row takes a line from the stage: the strip keeps to --strip-h (so a tile has a label
    // of two lines or a sub line of two, not both), the topics stand closer,
    // and the names over four small pictures take less room, so the stage still holds half the first view
    '#imaging .wb-tiles > .ui-tile{padding-top:calc(var(--sp-2) - 2px);padding-bottom:var(--sp-2)}#imaging .wb-topics{margin-top:var(--sp-1)}' +
    '#imaging .wb-stage-body[data-layout="four"] .wb-pane-title{min-height:var(--sp-5);padding-top:0}');

  const S = {};     // the saved state, filled on enter
  const save = () => { try { BL.store.set('imaging', S); } catch (e) { /* storage may be unavailable */ } };
  const U = BL.ui, NB = '\u00a0';
  const idSafe = v => String(v).replace(/[^a-z0-9]/gi, '');      // mr-field-15, reg-noise-002: the ids the links and the tests know
  const seg = (label, id, items, value, on) => U.seg({ id: id, label: label, items: items, value: value, idOf: idSafe, onChange: on });
  const sel = (label, id, items, value, on) => U.select({ id: id, label: label, items: items, value: value, onChange: on });
  const num = (label, id, value, step, min, max, unit, on) => U.number({ id: id, label: label, value: value, step: step, min: min, max: max, unit: unit || undefined, onChange: on });
  const slider = (id, label, min, max, step, value, unit, on) => U.slider({ id: id, label: label, min: min, max: max, step: step, value: value, unit: unit || undefined, onChange: on });
  const chk = (id, label, value, on) => U.toggle({ id: id, label: label, value: !!value, check: true, onChange: on });
  const btn = (id, label, on, kind, icon) => U.button({ id: id, label: label, kind: kind || undefined, icon: icon || undefined, size: 'small', onClick: on });
  const P = (text, cls) => h('p', { class: cls ? 'prose ' + cls : 'prose', text: text });
  const limits = text => h('p', { class: 'prose small muted', text: 'Limits. ' + text });
  const fields = (...kids) => h('div', { class: 'grid tight' }, ...kids);
  const minus = t => t.replace(/^-(0(?:\.0*)?)$/, '$1').replace(/^-(?=\d)/, '−');      // a true minus, and none on a value that rounds to nothing
  // A read-out: the value, its unit and the line under it change in place, so nothing on the strip is built again.
  const tile = (id, label) => { const t = U.tile({ id: id, label: label }); t.put = (value, unit, sub) => t.update({ value: typeof value === 'string' ? minus(value) : value, unit: unit || '', sub: sub || '' }); return t; };
  const tiles = (list, id) => U.tiles(list, { id: id || null });
  const relabel = (t, label) => { const l = t.querySelector('.ui-tile-label > span'); if (l && l.textContent !== label) l.textContent = label; };
  const sg = (v, n) => isFinite(v) ? fmt.sig(v, n || 3) : '–';
  const r3 = v => Number(Number(v).toPrecision(3));      // the window of a picture, in three digits: relative units carry no more
  const small = () => !!(U.tier && U.tier() === 'compact'), roomy = () => !(U.px(1) > 1.2 || window.innerHeight < 800);
  // the columns of a table: on a phone the kit writes name and unit as one label, so the space between them is part of the name
  const cols = list => list.map(c => (c.unit ? Object.assign({}, c, { label: c.label + ' ' }) : c));
  let V = null;     // per visit: the workbench and what the topic on the page must take down
  // a chart in a box of its own; given to a pane it fills the pane, in a panel it takes its own height
  function chart(opt) { const el = h('div'), k = new BL.Chart(el, opt || {}); k.box = el; V.charts.push(k); return k; }

  // One image of a topic as a pane of the stage: a window (drag with the Window tool or with Shift, the keys, or Auto window)
  // and a region with its mean and standard deviation. o: { id, title, label, valueUnit, fovCm (0: the picture has no stated
  // size, so no scale bar), map, roi: false, at (where the region opens), bar() (false: no colour bar), say() (the sentence that
  // describes the picture), onStat(v) }. On a phone the picture takes the room of the colour bar as well: its band has W and L.
  const IMG_KEYS = 'Arrow keys move the region, square brackets lower and raise the window level, plus and minus narrow and widen the window';
  function picture(o) {
    const v = { id: o.id, arr: null, n: 128, vmax: 1, win: null, roi: Object.assign({ x: 0.5, y: 0.5, r: 0.08 }, o.at), moved: false, fovCm: o.fovCm || 0, last: null, drag: null };
    const world = () => v.fovCm || 1, now = () => v.win || { lo: 0, hi: v.vmax }, in01 = x => Math.max(0, Math.min(1, x));
    v.each = fn => {      // every pixel of the region
      const n = v.n, cx = v.roi.x * n - 0.5, cy = (1 - v.roi.y) * n - 0.5, r = v.roi.r * n;
      for (let j = Math.max(0, Math.floor(cy - r)); j <= Math.min(n - 1, Math.ceil(cy + r)); j++) for (let i = Math.max(0, Math.floor(cx - r)); i <= Math.min(n - 1, Math.ceil(cx + r)); i++) { if ((i - cx) * (i - cx) + (j - cy) * (j - cy) <= r * r) fn(j * n + i); }
    };
    v.stat = () => {
      const a = v.arr; if (!a) return null;
      let s = 0, s2 = 0, c = 0; v.each(k => { const q = a[k]; if (q === q) { s += q; s2 += q * q; c++; } });
      const m = c ? s / c : NaN; let sd = c > 1 ? Math.sqrt(Math.max(0, (s2 - c * m * m) / (c - 1))) : NaN;
      if (sd < 1e-6 * Math.abs(m)) sd = 0;      // all values equal: what is left is rounding
      v.last = { mean: m, sd: sd, n: c }; if (o.onStat) o.onStat(v); return v.last;
    };
    v.words = () => (v.last && o.roi !== false ? 'Region mean ' + sg(v.last.mean) + ', SD ' + sg(v.last.sd) + ', ' + v.last.n + ' pixels' : '');
    v.show = () => {
      if (!v.arr) return;
      const f = world(), w = now();
      pane.set({ image: { v: v.arr, nx: v.n, ny: v.n, dx: f / v.n }, W: r3(w.hi - w.lo), L: r3((w.hi + w.lo) / 2), colourBar: small() || (o.bar && !o.bar()) ? false : undefined, roi: o.roi === false ? null : [{ x: (v.roi.x - 0.5) * f, y: (0.5 - v.roi.y) * f, r: v.roi.r * f }] });
    };
    v.paint = (arr, n, vmax) => { v.arr = arr; v.n = n; v.vmax = vmax > 0 ? vmax : 1; v.stat(); v.show(); };
    v.auto = () => { v.win = null; v.show(); };
    v.place = at => { if (!v.moved) Object.assign(v.roi, at); };      // where the region opens, until the trainee has moved it
    const moveTo = (x, y, say) => { v.moved = true; v.roi.x = in01(x); v.roi.y = in01(y); v.stat(); v.show(); if (say) U.announceResults(v.words() + '.'); };
    const windowTo = (mid, wd) => { v.win = { lo: mid - wd / 2, hi: mid + wd / 2 }; v.show(); };
    const pane = U.imagePane({ id: o.id, title: o.title, label: o.label || o.title, unit: 'cm', map: o.map || 'gray', valueUnit: o.valueUnit, format: x => fmt.sig(x, 3), scaleBar: v.fovCm ? undefined : false, W: 1, L: 0.5, min: o.min || 320,
      keys: o.roi === false ? IMG_KEYS.replace('Arrow keys move the region, s', 'S') : IMG_KEYS,
      describe: () => [o.say ? o.say() : '', v.words()].filter(Boolean).join('. ') + '.',
      onPointer: (kind, p, ev) => {
        const x = p[0] / world() + 0.5, y = 0.5 - p[1] / world();
        if (kind === 'down') {
          if (!v.arr) return false;
          if (V.tool === 'wl' || ev.shiftKey || o.roi === false) { const w = now(); v.drag = { x: ev.clientX, y: ev.clientY, lo: w.lo, hi: w.hi }; return true; }
          v.drag = { region: true }; moveTo(x, y); return true;
        }
        if (kind === 'move' && v.drag) {
          if (v.drag.region) { moveTo(x, y); return true; }
          const d = v.drag; windowTo((d.lo + d.hi) / 2 + (d.y - ev.clientY) / 150 * (d.hi - d.lo), Math.max(1e-9, d.hi - d.lo) * Math.exp((ev.clientX - d.x) / 120)); return true;
        }
        if (kind === 'up') { v.drag = null; return true; }
        return false;
      },
      // the window has a keyboard way as well as the drag: [ and ] lower and raise the level, - and + widen and narrow the width
      onKey: ev => {
        if (ev.ctrlKey || ev.metaKey || ev.altKey || !v.arr) return false;
        const wk = { '[': -1, ']': 1, '-': 2, '+': -2, '=': -2 }[ev.key];
        if (wk !== undefined) {
          const w = now(), wd = Math.max(1e-9, w.hi - w.lo), mid = (w.lo + w.hi) / 2;
          windowTo(Math.abs(wk) === 1 ? mid + wk * 0.05 * wd : mid, Math.abs(wk) === 2 ? (wk > 0 ? wd * 1.1 : wd / 1.1) : wd);
          U.announce('Window from ' + fmt.sig(v.win.lo, 3) + ' to ' + fmt.sig(v.win.hi, 3));
          return true;
        }
        const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[ev.key]; if (!k || o.roi === false) return false;
        moveTo(v.roi.x + k[0] * 0.02, v.roi.y + k[1] * 0.02, true); return true;
      } });
    v.pane = pane; pane.image.canvas._view = v; V.pics.push(v);
    return v;
  }
  // the same pane under a short name for the toolbar's switch; its band keeps the full one
  const short = (v, name) => Object.assign({}, v.pane, { title: name, short: name });
  // The image tools of the toolbar: what a drag does, and the automatic window. One set for every picture of the topic.
  function imageTools(c, id) {
    c.tool(U.seg({ id: id + '-tool', ariaLabel: 'What a drag on the image does', size: 'small', items: [['roi', 'Region'], ['wl', 'Window']], value: V.tool, onChange: t => { V.tool = t; } }));
    c.tool(btn(id + '-auto', 'Auto window', () => { for (const v of V.pics) v.auto(); U.announce('Automatic window'); }, 'quiet', 'sun'));
  }
  // The region of the picture as a read-out of the strip.
  const regionTile = id => { const t = tile(id, 'Region, mean signal'); t.from = (v, tissue) => t.put(sg(v.last.mean), '', (tissue ? tissue + ', ' : '') + 'SD ' + sg(v.last.sd) + ', ' + v.last.n + ' pixels'); return t; };
  // where the region opens on the two MR phantoms: inside one tissue, so its mean is the signal of that tissue (white matter in the
  // head, muscle in the pelvis), clear of the ventricles and the lesion
  const REGION = { head: { x: 0.40, y: 0.30, r: 0.05 }, pelvis: { x: 0.65, y: 0.305, r: 0.05 } };
  // the second, third and fourth curve of a chart are told apart without colour
  const DASH = [null, [7, 4], [2, 3], [9, 3, 2, 3]];

  // ================= 1. MR contrast =================
  function tabContrast(c) {
    const st = S.mr, N = 128;
    let ph = null;
    const par = () => st.par[st.field];
    const op = () => ({ tr: st.tr, te: st.te, ti: st.ti, flip: st.flip });
    const SEQ = { se: 'spin echo', ir: 'inversion recovery', gre: 'spoiled gradient echo' };
    const tLes = tile('mr-t-lesion', 'Lesion contrast'), tMax = tile('mr-t-max', 'Brightest tissue signal'), tErn = tile('mr-t-ernst', 'Ernst angle'), tNul = tile('mr-t-null', 'TI that nulls CSF'), tReg = regionTile('mr-t-region');
    const im = picture({ id: 'mr-image', title: 'Digital phantom, one slice', valueUnit: 'a.u.', at: REGION[st.phantom], onStat: v => tReg.from(v, tissueIn(v)),
      say: () => (st.phantom === 'head' ? 'Head' : 'Pelvis') + ' phantom at ' + st.field + ' T, ' + SEQ[st.seq] + ', TR ' + fmt.int(st.tr) + ' ms, TE ' + fmt.int(st.te) + ' ms' + (st.seq === 'ir' ? ', TI ' + fmt.int(st.ti) + ' ms' : st.seq === 'gre' ? ', flip angle ' + fmt.int(st.flip) + '°' : '') });
    // the name of the tissue when the region holds only one
    function tissueIn(v) { let one = null; v.each(k => { const l = ph.lab[k]; one = one === null || one === l ? l : -1; }); const t = TISS.find(x => x[2] === one); return t ? t[1] : ''; }
    const curve = chart({ aspect: 0.62, maxH: 330, minH: 220 });
    // controls. A gradient echo has other limits for TR and TE than the two other sequences, so those two sliders are made for the kind chosen.
    const trBox = h('div'), teBox = h('div'), swBox = h('div'); let sTR = null, sTE = null, kind = null, swFor = null;
    const sTI = slider('mr-ti', 'Inversion time, TI', 10, 4000, 10, st.ti, 'ms', v => { st.ti = v; update(); });
    const sFA = slider('mr-flip', 'Flip angle', 1, 90, 1, st.flip, '°', v => { st.flip = v; update(); });
    function applyRanges() {
      const g = st.seq === 'gre';
      st.tr = clamp(st.tr, g ? 2 : 100, g ? 1000 : 10000); st.te = clamp(st.te, 1, g ? 60 : 200);
      if (kind !== g) {
        kind = g;
        sTR = slider('mr-tr', 'Repetition time, TR', g ? 2 : 100, g ? 1000 : 10000, g ? 1 : 10, st.tr, 'ms', v => { st.tr = v; update(); });
        sTE = slider('mr-te', 'Echo time, TE', 1, g ? 60 : 200, 1, st.te, 'ms', v => { st.te = v; update(); });
        BL.clear(trBox); trBox.appendChild(sTR); BL.clear(teBox); teBox.appendChild(sTE);
      }
      sTR.set(st.tr); sTE.set(st.te); sTI.set(st.ti); sFA.set(st.flip);
      sTI.hidden = st.seq !== 'ir'; sFA.hidden = st.seq !== 'gre';
    }
    function sweepOptions() {
      return st.seq === 'se' ? [['tr', 'Sweep TR'], ['te', 'Sweep TE']] : st.seq === 'ir' ? [['ti', 'Sweep TI'], ['te', 'Sweep TE']] : [['flip', 'Sweep flip angle'], ['tr', 'Sweep TR'], ['te', 'Sweep TE']];
    }
    function drawSweepSeg() {
      const opts = sweepOptions();
      if (!opts.some(o => o[0] === st.sweep)) st.sweep = opts[0][0];
      if (swFor === st.seq) { swBox.firstChild.set(st.sweep); return; }
      swFor = st.seq; BL.clear(swBox); swBox.appendChild(seg('Signal against', 'mr-sweep', opts, st.sweep, v => { st.sweep = v; update(); }));
    }
    const PRESETS = {
      t1w: { seq: 'se', tr: 500, te: 15 }, t2w: { seq: 'se', tr: 4000, te: 100 }, pd: { seq: 'se', tr: 3000, te: 15 },
      flair: { seq: 'ir', tr: 9000, te: 100, ti: 'csf' }, t1gre: { seq: 'gre', tr: 25, te: 4, flip: 30 }, t2sgre: { seq: 'gre', tr: 500, te: 25, flip: 20 },
    };
    const PRE = [['t1w', 'T1-weighted'], ['t2w', 'T2-weighted'], ['pd', 'Proton density'], ['flair', 'FLAIR'], ['t1gre', 'T1 gradient echo'], ['t2sgre', 'T2* gradient echo']];
    const tiCsf = tr => Math.round(nullTI(par().csf.t1, tr) / 10) * 10;
    // the typical setting that the values are at now, if any: its button is the pressed one
    const setNow = () => Object.keys(PRESETS).find(k => { const p = PRESETS[k]; return st.seq === p.seq && st.tr === p.tr && st.te === p.te && (!p.flip || st.flip === p.flip) && (!p.ti || st.ti === tiCsf(p.tr)); }) || null;
    function preset(k) {
      const p = PRESETS[k];
      st.seq = p.seq; st.tr = p.tr; st.te = p.te; if (p.flip) st.flip = p.flip;
      if (p.ti) st.ti = tiCsf(st.tr);
      seqSeg.set(st.seq); applyRanges(); drawSweepSeg(); update();
    }
    const seqSeg = seg('Sequence', 'mr-seq', [['se', 'Spin echo'], ['ir', 'Inversion recovery'], ['gre', 'Spoiled gradient echo']], st.seq, v => { st.seq = v; if (v === 'gre' && st.tr > 1000) { st.tr = 25; st.te = 4; } if (v !== 'gre' && st.tr < 100) { st.tr = 500; st.te = 15; } applyRanges(); drawSweepSeg(); update(); });
    const phSeg = seg('Phantom', 'mr-phantom', [['head', 'Head'], ['pelvis', 'Pelvis']], st.phantom, v => { st.phantom = v; buildPhantom(); update(); });
    const fieldSeg = seg('Field strength', 'mr-field', [['1.5', '1.5 T'], ['3', '3 T']], st.field, v => { st.field = v; fillTable(); update(); });
    const nullBtn = btn('mr-null-csf', 'Set TI to null CSF', () => { st.seq = 'ir'; seqSeg.set('ir'); st.ti = clamp(Math.round(nullTI(par().csf.t1, st.tr) / 10) * 10, 10, 4000); applyRanges(); drawSweepSeg(); update(); });
    const resetBtn = btn('mr-reset-par', 'Restore typical tissue values', () => { st.par[st.field] = copyPar(st.field); fillTable(); update(); }, 'quiet');
    const preBtn = PRE.map(p => btn('mr-p-' + p[0], p[1], () => preset(p[0])));
    const act = c.act('mr-act', () => (setNow() === 'flair' ? ['Back to T1-weighted', () => preset('t1w')] : ['Show FLAIR', () => preset('flair')]));
    function buildPhantom() {
      ph = phantom(st.phantom, N); im.place(REGION[st.phantom]);
      const cnt = new Array(8).fill(0); for (let i = 0; i < ph.lab.length; i++) cnt[ph.lab[i]]++;
      ph.present = TISS.filter(t => cnt[t[2]] > 0);
      fillTable();
    }
    // tissue table: editable parameters, and the signal at the operating point. Each box is made once; it reads and writes the
    // values of the field strength chosen, so a change of field strength only fills it again.
    const CELLS = {}, FLD = [['pd', 'PD', 0.01, 0, 1.2], ['t1', 'T1', 10, 10, 6000], ['t2', 'T2', 1, 0.5, 3000], ['t2s', 'T2*', 1, 0.5, 2000]];
    const cellsOf = t => {
      const k = t[0]; if (CELLS[k]) return CELLS[k];
      const row = CELLS[k] = {};
      for (const f of FLD) row[f[0]] = U.number({ id: 'mr-' + k + '-' + f[0], wrapId: false, ariaLabel: t[1] + ' ' + f[1] + (f[0] === 'pd' ? ', relative' : ' (ms)'), value: par()[k][f[0]], step: f[2], min: f[3], max: f[4], onChange: v => { par()[k][f[0]] = v; update(); } });
      return row;
    };
    const table = U.table({ id: 'mr-tissues', caption: 'Tissue parameters', columns: cols([{ key: 'name', label: 'Tissue', rowHeader: true }, { key: 'pd', label: 'PD', unit: 'rel.', num: true }, { key: 't1', label: 'T1', unit: 'ms', num: true }, { key: 't2', label: 'T2', unit: 'ms', num: true }, { key: 't2s', label: 'T2*', unit: 'ms', num: true },
      { key: 'sig', label: 'Signal', unit: '% of brightest', num: true }, { key: 'ernst', label: 'Ernst angle', unit: '°', num: true }, { key: 'nul', label: 'TI to null', unit: 'ms', num: true }]), rows: [] });
    table.classList.add('img-cells');
    function fillTable() { const p = par(); for (const t of ph.present) { const r = cellsOf(t); for (const f of FLD) r[f[0]].set(p[t[0]][f[0]]); } }
    function curveFor(key) {
      const p = par(), o = op(), pts = [], sw = st.sweep;
      const lim = { tr: st.seq === 'gre' ? [2, 1000] : [50, 10000], te: [1, st.seq === 'gre' ? 60 : 200], ti: [10, 4000], flip: [1, 90] }[sw];
      for (let i = 0; i <= 60; i++) {
        const x = sw === 'tr' ? lim[0] * Math.pow(lim[1] / lim[0], i / 60) : lim[0] + (lim[1] - lim[0]) * i / 60, q = Object.assign({}, o); q[sw] = x;
        pts.push([x, signal(st.seq, p[key], q)]);
      }
      return pts;
    }
    function update() {
      save(); act.paint();
      const at = setNow(); PRE.forEach((q, i) => preBtn[i].setPressed(q[0] === at));
      const p = par(), o = op();
      const mi = mrImage(ph, st.seq, p, o);
      let mx = 0; for (const t of ph.present) mx = Math.max(mx, mi.sig[t[2]]);
      im.paint(mi.img, N, mx);
      table.setRows(ph.present.map(t => { const k = t[0], s = mi.sig[t[2]]; return Object.assign({ key: k, name: t[1], sig: mx > 0 ? fmt.fix(100 * s / mx, 0) : '–', ernst: fmt.fix(ernst(o.tr, p[k].t1), 1), nul: fmt.int(nullTI(p[k].t1, o.tr)) }, cellsOf(t)); }));
      const a = SHOWN[st.phantom][3], b = st.phantom === 'head' ? 'wm' : 'muscle';
      const sa = mi.sig[LABEL_KEYS.indexOf(a)], sb = mi.sig[LABEL_KEYS.indexOf(b)];
      if (st.seq === 'ir' && st.phantom === 'head' && mx > 0) {
        const fc = mi.sig[LABEL_KEYS.indexOf('csf')] / mx, fw = mi.sig[LABEL_KEYS.indexOf('wm')] / mx;
        // the steps are the trainee's own moves from the starting spin-echo set-up (TR 500 ms): inversion recovery chosen, a longer TR, the CSF dark
        mstep('imaging-null-csf', 0); if (st.tr > defaults().mr.tr) mstep('imaging-null-csf', 1); if (fc <= 0.10 && fw >= 0.30) mstep('imaging-null-csf', 2);
        mprog('imaging-null-csf', fw >= 0.3 ? 0.1 / Math.max(fc, 1e-9) : 0, 'CSF at ' + fmt.fix(100 * fc, 0) + ' % of the brightest tissue');
        if (fc <= 0.10 && fw >= 0.30) mdone('imaging-null-csf', { stars: fc <= 0.02 ? 3 : fc <= 0.05 ? 2 : 1, value: +(100 * fc).toFixed(1), unit: '% CSF signal', note: 'TI ' + fmt.int(st.ti) + ' ms, white matter at ' + fmt.fix(100 * fw, 0) + ' %' });
      }
      relabel(tLes, 'Lesion contrast against ' + (b === 'wm' ? 'white matter' : 'muscle')); relabel(tErn, 'Ernst angle, ' + (b === 'wm' ? 'white matter' : 'muscle'));
      tLes.put(sa + sb > 0 ? fmt.fix(100 * (sa - sb) / (sa + sb), 0) : '–', '%', '(S₁ − S₂) ÷ (S₁ + S₂), S₁ lesion, S₂ ' + (b === 'wm' ? 'white matter' : 'muscle'));
      tMax.put(sg(mx, 3), '', 'arbitrary units');
      tErn.hidden = st.seq !== 'gre'; tErn.put(fmt.fix(ernst(o.tr, p[b].t1), 1), '°', 'for the TR set');
      tNul.hidden = st.seq !== 'ir'; tNul.put(fmt.int(nullTI(p.csf.t1, o.tr)), 'ms', 'for the TR set');
      // curves
      const names = { wm: 'White matter', gm: 'Grey matter', csf: 'CSF', fat: 'Fat', muscle: 'Muscle', lesion: 'Lesion' }, cols = ['--s1', '--s2', '--s3', '--s4'];
      const show = SHOWN[st.phantom], lab = { tr: 'Repetition time, TR', te: 'Echo time, TE', ti: 'Inversion time, TI', flip: 'Flip angle' }[st.sweep], un = st.sweep === 'flip' ? '°' : 'ms';
      const series = show.map((k, i) => ({ name: names[k], color: cols[i], pts: curveFor(k), width: k === 'lesion' ? 2.6 : 2, dash: DASH[i] }));
      curve.set({ x: { label: lab, name: lab, unit: un, log: st.sweep === 'tr' && st.seq !== 'gre' ? true : false, min: st.sweep === 'tr' ? (st.seq === 'gre' ? 2 : 50) : undefined }, y: { label: 'Signal', unit: 'a.u.', min: 0 }, series: series,
        marks: [{ x: o[st.sweep], label: 'now' }], legendAlways: true, label: 'Signal of four tissues against ' + lab });
    }
    // where it all goes
    c.dock(
      U.group('Phantom and field', [phSeg, fieldSeg], { id: 'mr-g-phantom' }),
      U.group('Sequence', [seqSeg, h('div', { class: 'row', id: 'mr-presets', role: 'group', 'aria-label': 'Typical settings' }, ...preBtn, nullBtn)], { id: 'mr-g-seq' }),
      U.group('Sequence settings', [trBox, teBox, sTI, sFA], { id: 'mr-g-set' }),
      U.group('Curve', [swBox], { id: 'mr-g-curve' }));
    c.predict({ id: 'imaging-pr-nullti', prompt: 'With the repetition time set, at what inversion time TI (ms) does the CSF give no signal in an inversion recovery image?', unit: 'ms', tolerance: 0.08, format: v => fmt.int(v),
      actual: () => nullTI(par().csf.t1, st.tr),
      explain: a => 'The model: ' + fmt.int(a) + ' ms, which is T1 ln(2 / (1 + e^(−TR/T1))) for the CSF T1 in the table: about 0.69 T1 when TR is long. The table below lists the TI that nulls every tissue.' });
    applyRanges(); drawSweepSeg(); buildPhantom();
    c.strip([tLes, tMax, tErn, tNul, tReg], tLes);
    c.panes([short(im, 'Image'), { id: 'curve', title: 'Signal curve', short: 'Curve', el: curve.box, min: 340 }]);
    imageTools(c, 'mr-image');
    c.panel('Tissue parameters (typical values, editable)', [P('Proton density, T1, T2 and T2* of each tissue in the picture (CSF is cerebrospinal fluid). They are rounded typical values for this field strength, not measurements: they change with age, temperature, the method used to measure them and the sequence. Edit them and the image follows. The last three columns are worked out from the equations for the current TR.', 'small muted'), table, h('div', { class: 'row' }, resetBtn)], { id: 'mr-tissue-panel', span: 'all' });
    c.panel('What the signal is made of', [P('Hydrogen nuclei in a magnetic field B0 precess at the Larmor frequency f = 42.58 MHz/T × B0: about 63.9 MHz at 1.5 T and 127.7 MHz at 3 T. A radiofrequency pulse at that frequency tips the net magnetisation away from B0; the part that is left across the field induces the signal in the coil. After the pulse, two processes follow. The longitudinal magnetisation recovers towards its equilibrium value with time constant T1 (tissue-dependent, hundreds of milliseconds to seconds, longer at higher field); the transverse magnetisation dephases with time constant T2 (tens to hundreds of milliseconds), and faster, with T2*, when the local field is not uniform. The pulse repeats every TR; the echo is read at the echo time TE. Which tissue is bright is therefore decided by TR (how much T1 recovery is allowed), TE (how much T2 decay is allowed) and the proton density.')]);
    c.panel('The three signal equations', [
      P('Spin echo (ideal 90° and 180° pulses): S = PD × (1 − e^(−TR/T1)) × e^(−TE/T2). A long TR lets every tissue recover (T1 contrast fades towards proton density); a short TE leaves T2 decay small. So long TR and short TE gives proton density weighting, short TR and short TE T1 weighting, long TR and long TE T2 weighting.'),
      P('Inversion recovery (magnitude image): S = PD × |1 − 2 e^(−TI/T1) + e^(−TR/T1)| × e^(−TE/T2). A tissue gives no signal when its longitudinal magnetisation is zero at readout, at TI = T1 ln(2 / (1 + e^(−TR/T1))), about 0.69 T1 for a long TR. FLAIR picks the TI that nulls CSF so that bright oedema stands out; STIR does the same for fat.'),
      P('Spoiled gradient echo: S = PD × sin α × (1 − E1) / (1 − E1 cos α) × e^(−TE/T2*), with E1 = e^(−TR/T1). The signal is largest at the Ernst angle, cos α = E1. A larger angle than that gives more T1 weighting and a smaller one more proton-density weighting.'),
      P('Field strength: at 3 T the T1 of most tissues is typically longer than at 1.5 T by something like a third to a half, T2 changes little, and signal-to-noise is higher in principle (about double) but heating (SAR), susceptibility effects and chemical shift in millimetres all grow with the field. Compare the two field strengths with the same TR.'),
      limits('The equations assume ideal pulses, a single value of each parameter per tissue, steady state and no partial-volume, flow, magnetisation-transfer or B1 effects. The phantoms are drawn from simple shapes, not from scanned anatomy. Real clinical sequences (fast spin echo, parallel imaging, fat suppression) differ in detail.')]);
    update();
    c.trace(curve);
  }

  // ================= 2. k-space =================
  function tabKspace(c) {
    const st = S.ks, N = 128;
    let base = null, baseMax = 1;
    const tDif = tile('ks-t-diff', 'Difference from the original image'), tReg = regionTile('ks-t-region');
    const MODE = { none: 'nothing changed', hole: 'the centre removed', edge: 'the edges removed', under: 'lines skipped', spike: 'one spike added', ghost: 'motion during the scan' };
    const vA = picture({ id: 'ks-image', title: 'Image after the change', valueUnit: 'a.u.', at: REGION.head, onStat: v => tReg.from(v), say: () => 'Head phantom with this change to its k-space: ' + MODE[st.mode] });
    const vK = picture({ id: 'ks-kspace', title: 'k-space (log magnitude)', label: 'k-space, log magnitude, centre in the middle', map: 'hot', valueUnit: 'log', roi: false, say: () => 'k-space, log magnitude, the centre in the middle: ' + MODE[st.mode] });
    const vO = picture({ id: 'ks-original', title: 'Original image', label: 'Original image, current contrast of the head phantom', valueUnit: 'a.u.', at: REGION.head, say: () => 'The head phantom with the contrast set under MR contrast, before the change' });
    function makeBase() {
      const mrs = S.mr, ph = phantom('head', N), mi = mrImage(ph, mrs.seq, mrs.par[mrs.field], { tr: mrs.tr, te: mrs.te, ti: mrs.ti, flip: mrs.flip });
      base = mi.img; baseMax = 0; for (const v of mi.sig) baseMax = Math.max(baseMax, v);
      for (let i = 0; i < base.length; i++) base[i] /= baseMax;   // the brightest tissue is 1
    }
    const modes = [['none', 'None'], ['hole', 'Remove centre'], ['edge', 'Remove edges'], ['under', 'Skip lines'], ['spike', 'Spike'], ['ghost', 'Motion']];
    const sizeLbl = { hole: 'Radius removed', edge: 'Half-width kept', under: 'Keep every kth line', ghost: 'Motion amplitude', spike: 'Spike strength', none: 'Not used' };
    const modeSeg = seg('Change the data', 'ks-mode', modes, st.mode, v => { st.mode = v; syncSize(); update(); });
    const toMode = m => { st.mode = m; modeSeg.set(m); syncSize(); update(); };
    const act = c.act('ks-act', () => (st.mode === 'none' ? ['Remove the centre', () => toMode('hole')] : ['Put all of k-space back', () => toMode('none')]));
    const sizeBox = h('div'); let sizeFor = null;
    const noise = slider('ks-noise', 'Noise, % of the brightest tissue', 0, 30, 1, Math.round(st.noise * 100), '%', v => { st.noise = v / 100; update(); });
    const rngs = { hole: [1, 30, 1], edge: [4, 63, 1], under: [1, 6, 1], ghost: [1, 12, 1], spike: [1, 10, 1], none: [1, 2, 1] };
    function syncSize() {      // the setting has another name and other limits for each kind of change, so its slider is made for the kind chosen
      const r = rngs[st.mode], m = st.mode;
      if (!st.size) st.size = {};
      if (st.size[m] === undefined) st.size[m] = { hole: 6, edge: 24, under: 2, ghost: 3, spike: 4, none: 1 }[m];
      sizeBox.hidden = m === 'none';
      if (sizeFor === m) return;
      sizeFor = m; BL.clear(sizeBox);
      if (m !== 'none') sizeBox.appendChild(slider('ks-size', sizeLbl[m], r[0], r[1], r[2], st.size[m], '', v => { st.size[m] = v; update(); }));
    }
    function update() {
      save(); act.paint();
      const sz = st.size[st.mode], p = { size: sz, round: false, noise: st.noise, seed: 5 };   // unitary transform: noise sigma per k-space point = per image pixel
      if (st.mode === 'spike') p.amp = sz / 4;
      const o = kspaceEdit(base, N, st.mode, p);
      vO.paint(base, N, 1);
      vA.paint(o.image, N, 1);
      let mk = 0; for (let i = 0; i < o.kmag.length; i++) mk = Math.max(mk, o.kmag[i]);
      const lk = new Float64Array(N * N); for (let i = 0; i < lk.length; i++) lk[i] = Math.log(1 + 400 * o.kmag[i] / mk) / Math.log(401);
      vK.paint(lk, N, 1);
      c.words(o.note || 'The image and its k-space are the two halves of one Fourier pair: every point of k-space holds one spatial frequency of the image. The centre carries the overall brightness and contrast, the outer parts carry the fine detail and the edges.');
      let e0 = 0, e1 = 0; for (let i = 0; i < base.length; i++) { const d = o.image[i] - base[i]; e0 += d * d; e1 += base[i] * base[i]; }
      tDif.put(fmt.fix(100 * Math.sqrt(e0 / e1), 1), '%', 'rms, of the image');
    }
    // acquisition calculator
    const REF = { fov: 240, nx: 256, ny: 256, slice: 3, nex: 1, bw: 200 };
    const k = Object.assign({}, st.calc);
    const oPx = tile('ks-o-px', 'Pixel size'), oVol = tile('ks-o-vol', 'Voxel volume'), oDk = tile('ks-o-dk', 'Step in k-space'), oKm = tile('ks-o-kmax', 'Largest k'), oBw = tile('ks-o-bw', 'Readout bandwidth (total)'), oG = tile('ks-o-g', 'Frequency-encode gradient'), oSn = tile('ks-o-snr', 'Signal-to-noise against the reference'), oLn = tile('ks-o-lines', 'Number of phase-encode lines × averages');
    function calc() {
      save();
      const px = k.fov / k.nx, py = k.fov / k.ny, vol = px * py * k.slice, snr = relSNR(k, REF);
      oPx.put(fmt.fix(px, 2) + ' × ' + fmt.fix(py, 2), 'mm');
      oVol.put(fmt.fix(vol, 2), 'mm³');
      oDk.put(sg(1 / k.fov * 1000, 3), 'm⁻¹', 'Δk = 1/FOV');
      oKm.put(sg(0.5 / px * 1000, 3), 'm⁻¹', '1/(2 × pixel)');
      oBw.put(fmt.fix(k.bw * k.nx / 1000, 1), 'kHz');
      oG.put(fmt.fix(gradientFromBW(k.bw, k.nx, k.fov), 2), 'mT/m');
      oSn.put(fmt.fix(snr, 2), '×', 'reference = 1');
      oLn.put(fmt.int(k.ny * k.nex));
    }
    const setC = (key, v) => { k[key] = v; st.calc = k; calc(); }, MAT = [64, 128, 192, 256, 320, 384, 512].map(v => [v, String(v)]);
    c.dock(U.group('k-space', [modeSeg, sizeBox], { id: 'ks-g-mode' }), U.group('Noise', [noise], { id: 'ks-g-noise' }));
    c.strip([tDif, tReg], tDif);
    c.panes([short(vA, 'Image'), short(vK, 'k-space'), short(vO, 'Original')], { layouts: ['single', 'two'] });
    imageTools(c, 'ks-image');
    c.panel('Field of view, matrix, voxel size and signal-to-noise', [
      fields(num('Field of view', 'ks-fov', k.fov, 10, 50, 500, 'mm', v => setC('fov', v)),
        sel('Frequency-encode matrix', 'ks-nx', MAT, k.nx, v => setC('nx', +v)),
        sel('Phase-encode matrix', 'ks-ny', MAT, k.ny, v => setC('ny', +v)),
        num('Slice thickness', 'ks-slice', k.slice, 0.5, 0.5, 20, 'mm', v => setC('slice', v)),
        num('Averages (NEX)', 'ks-nex', k.nex, 1, 1, 16, null, v => setC('nex', Math.round(v))),
        num('Bandwidth per pixel', 'ks-bw', k.bw, 10, 20, 2000, 'Hz', v => setC('bw', v))),
      tiles([oPx, oVol, oDk, oKm, oBw, oG, oSn, oLn], 'ks-calc'),
      P('Sampling k-space at steps of Δk = 1/FOV fixes the field of view; going out to a largest k of 1/(2 × pixel) fixes the pixel size. Anatomy outside the field of view along the phase-encode direction is folded back onto the image (try “Skip lines”: halving the number of lines is the same as halving the FOV). Signal-to-noise is proportional to the voxel volume and to √(averages × phase-encode lines ÷ bandwidth per pixel): halving the pixel size in both directions costs a factor of four in voxel volume and gains only a factor of √2 from the extra phase-encode lines, so the net loss is about 2.8.'),
      P('The reference for the signal-to-noise figure is a 240 mm field of view, 256 × 256 matrix, 3 mm slice, one average and 200 Hz per pixel. It is a relative measure from the proportionalities above. Real scanners also change it through coil, field strength, sequence and reconstruction.', 'small muted'),
      limits('The picture is a 128 × 128 real-valued image with a unitary Fourier transform written for this page. It has no coil sensitivity, no parallel imaging and a single noise model. Real ghosting and aliasing depend on the sequence order and on the reconstruction.')], { span: 'all' });
    makeBase(); syncSize(); update(); calc();
  }

  // ================= 3. geometry for radiotherapy =================
  const OBJECTS = { air: { name: 'Air pocket (gas, sinus)', dchi: 9, r: 12 }, ti: { name: 'Titanium implant', dchi: 180, r: 8 }, steel: { name: 'Stainless steel (typical, varies with alloy)', dchi: 3000, r: 6 } };
  function tabGeometry(c) {
    const st = S.geo, cv = h('canvas', { id: 'geo-grid' });
    const SRC = { x: 70, y: -45 };
    const B = () => +st.field;
    const pix = () => st.fov / st.nx;
    function fieldPpm(x, y) {     // in ppm of B0: a smooth shim error plus one susceptibility source
      const Rm = st.fov / 2, ob = OBJECTS[st.obj];
      let p = st.ppm * (0.6 * (x / Rm) * (x / Rm) - 0.4 * (y / Rm) * (y / Rm) + 0.5 * (x / Rm));
      if (st.show.indexOf('s') >= 0) p += 1e6 * sphereField(x - SRC.x, y - SRC.y, st.rad, ob.dchi, st.orient === 'axial');
      return p;
    }
    const dispB0 = (x, y) => clamp(shiftMm(ppmToHz(fieldPpm(x, y), B()), st.bw, st.fov, st.nx), -60, 60);
    function dispGrad(x, y) { const r = Math.hypot(x, y), e = st.gnl / 100 * Math.pow(r / 250, 2); return [-x * e, -y * e]; }
    function warp(x, y) {
      let dx = 0, dy = 0;
      if (st.show.indexOf('b') >= 0 || st.show.indexOf('s') >= 0) dx += dispB0(x, y);
      if (st.show.indexOf('g') >= 0) { const g = dispGrad(x, y); dx += g[0]; dy += g[1]; }
      return [x + dx, y + dy];
    }
    // the grid in the slice, in millimetres: the true grid faint, the same grid as it is imaged bright, the object as a ring
    const half = () => Math.max(st.fov / 2, 60);
    function drawGrid(g2, G) {
      const hf = half(), step = 20, lim = Math.floor(hf / step) * step, a = G.toScreen(-hf, -hf), b = G.toScreen(hf, hf), k = Math.abs(b[0] - a[0]) / (2 * hf);
      const x0 = Math.min(a[0], b[0]), y0 = Math.min(a[1], b[1]), side = 2 * hf * k;
      g2.save(); g2.beginPath(); g2.rect(x0, y0, side, side); g2.clip();
      const line = (p, q) => { const u = G.toScreen(p[0], p[1]), w = G.toScreen(q[0], q[1]); g2.beginPath(); g2.moveTo(u[0], u[1]); g2.lineTo(w[0], w[1]); g2.stroke(); };
      g2.lineWidth = 1; g2.strokeStyle = BL.css('--screen-ctl');
      for (let g = -lim; g <= lim; g += step) { line([g, -hf], [g, hf]); line([-hf, g], [hf, g]); }
      g2.lineWidth = 1.6; g2.strokeStyle = BL.css('--screen-accent');
      const seg1 = fx => { g2.beginPath(); for (let i = 0; i <= 60; i++) { const t = -hf + 2 * hf * i / 60, p = fx(t), w = warp(p[0], p[1]), q = G.toScreen(w[0], w[1]); if (i === 0) g2.moveTo(q[0], q[1]); else g2.lineTo(q[0], q[1]); } g2.stroke(); };
      for (let g = -lim; g <= lim; g += step) { seg1(t => [g, t]); seg1(t => [t, g]); }
      if (st.show.indexOf('s') >= 0) { const q = G.toScreen(SRC.x, SRC.y); g2.strokeStyle = BL.css('--screen-ink'); g2.lineWidth = 2; g2.beginPath(); g2.arc(q[0], q[1], Math.max(3, st.rad * k), 0, 2 * Math.PI); g2.stroke(); }
      g2.restore();
      g2.lineWidth = 1; g2.strokeStyle = BL.css('--screen-line'); g2.strokeRect(x0, y0, side, side);
      G.text('readout direction →', x0, y0 + side + U.px(12) + 5, { color: BL.css('--screen-dim') });
    }
    const shift = chart({ aspect: 0.6, maxH: 300, minH: 200 });
    const tFat = tile('geo-t-fat', 'Fat shifted in the image'), tDis = tile('geo-t-disp', 'Displacement = field error ÷ G'), tPx = tile('geo-t-px', 'Pixel size'), tG = tile('geo-t-g', 'Readout gradient G');
    const oErr = tile('geo-o-err', 'Field error'), oPix = tile('geo-o-pix', 'The same in pixels'), oHz = tile('geo-o-hz', 'Fat-water shift (3.5 ppm)');
    const NEAR = [1.5, 2, 3], oNear = NEAR.map((s, i) => tile('geo-o-near' + (i + 1), 'Shift near the object'));
    let stage = null, saidFat = '';
    const fieldSeg = seg('Field strength', 'geo-field', [['1.5', '1.5 T'], ['3', '3 T']], st.field, v => { st.field = v; update(); });
    const toField = v => { st.field = v; fieldSeg.set(v); update(); };
    const act = c.act('geo-act', () => (B() < 2.9 ? ['Switch to 3 T', () => toField('3')] : ['Back to 1.5 T', () => toField('1.5')]));
    function update() {
      save(); act.paint();
      const b = B(), px = pix(), g = gradientFromBW(st.bw, st.nx, st.fov), ob = OBJECTS[st.obj];
      const dfLocal = ppmToHz(st.calcPpm, b), dxl = shiftMm(dfLocal, st.bw, st.fov, st.nx), dB = st.calcPpm * 1e-6 * b * 1e6;   // microtesla
      const csHz = chemShiftHz(b), csMm = shiftMm(csHz, st.bw, st.fov, st.nx);
      if (b >= 2.9) {
        // imaging-narrow-bw: the page starts at 1.5 T, where the goal does not apply. At 3 T and the starting 200 Hz per pixel the fat is about
        // two pixels out, so choosing 3 T alone is no progress: progress is the share of the way from that shift down to one pixel.
        const sp = Math.abs(csMm) / px, sp0 = chemShiftHz(3) / defaults().geo.bw;
        mprog('imaging-narrow-bw', sp0 > 1 ? (sp0 - sp) / (sp0 - 1) : 0, 'Fat shifted by ' + fmt.fix(sp, 2) + ' pixels at ' + fmt.int(st.bw) + ' Hz per pixel');
        mstep('imaging-narrow-bw', 0); if (st.bw > defaults().geo.bw) mstep('imaging-narrow-bw', 1); if (sp <= 1.0001) mstep('imaging-narrow-bw', 2);
        if (sp <= 1.0001) mdone('imaging-narrow-bw', { stars: st.bw <= 1.1 * csHz + 1e-9 ? 3 : st.bw <= 1.4 * csHz ? 2 : 1, value: st.bw, unit: 'Hz per pixel', note: 'Fat shifted by ' + fmt.fix(sp, 2) + ' pixels' }); }
      tFat.put(fmt.fix(csMm, 2), 'mm', fmt.fix(csMm / px, 2) + ' pixels'); saidFat = fmt.fix(csMm, 2);
      tDis.put(fmt.fix(dB / g, 2), 'mm', fmt.fix(st.calcPpm, 1) + ' ppm of ' + b + ' T');
      tPx.put(fmt.fix(px, 2), 'mm', 'field of view ÷ matrix');
      tG.put(fmt.fix(g, 2), 'mT/m', 'bandwidth ÷ (γ × FOV)');
      oErr.put(fmt.fix(dB, 2), 'µT', fmt.fix(st.calcPpm, 1) + ' ppm of ' + b + ' T');
      oPix.put(fmt.fix(dxl / px, 2), 'pixels', 'displacement ÷ pixel size');
      oHz.put(fmt.fix(csHz, 0), 'Hz', 'at ' + b + ' T');
      // susceptibility source on the axis of the page
      NEAR.forEach((s, i) => { const ppm = Math.abs(sphereField(s * st.rad, 0, st.rad, ob.dchi, st.orient === 'axial')) * 1e6; relabel(oNear[i], 'Shift at ' + fmt.fix(s * st.rad, 0) + ' mm from the centre of the ' + ob.name.split(' (')[0].toLowerCase()); oNear[i].put(fmt.fix(shiftMm(ppmToHz(ppm, b), st.bw, st.fov, st.nx), 2), 'mm', 'field change ' + sg(ppm, 3) + ' ppm'); });
      if (stage) { stage.setWorld({ x0: -half(), x1: half(), y0: -half(), y1: half() }); stage.redraw(); }
      // chart: shifts against bandwidth per pixel
      const pts = f => { const a = []; for (let i = 0; i <= 40; i++) { const bw = 30 * Math.pow(1000 / 30, i / 40); a.push([bw, f(bw)]); } return a; };
      shift.set({ x: { label: 'Receiver bandwidth per pixel', unit: 'Hz', log: true, min: 30, max: 1000 }, y: { label: 'Shift', unit: 'mm', min: 0 },
        series: [{ name: 'Fat at 1.5 T', color: '--s1', pts: pts(bw => shiftMm(chemShiftHz(1.5), bw, st.fov, st.nx)), width: 2.4 }, { name: 'Fat at 3 T', color: '--s2', dash: DASH[1], pts: pts(bw => shiftMm(chemShiftHz(3), bw, st.fov, st.nx)), width: 2.4 },
          { name: st.calcPpm + ' ppm field error at ' + b + ' T', color: '--s3', dash: DASH[2], pts: pts(bw => shiftMm(ppmToHz(st.calcPpm, b), bw, st.fov, st.nx)) }],
        marks: [{ x: st.bw, label: 'now' }], legendAlways: true, label: 'Shift in the image against receiver bandwidth' });
      c.words(st.bw < 100 ? 'At this bandwidth the shifts above are large enough to matter for a 1 to 2 mm planning margin.' : 'Higher bandwidth shrinks the shifts but costs signal-to-noise (about 1/√bandwidth).');
    }
    const sR = slider('geo-rad', 'Object radius', 2, 30, 1, st.rad, 'mm', v => { st.rad = v; update(); });
    // the bone calculator
    const bE = tile('geo-b-e', 'Mean photon energy used'), bMu = tile('geo-b-mu', 'Attenuation: bone / soft tissue'), bErr = tile('geo-b-err', 'Dose beyond the bone is overestimated by');
    function boneCalc() {
      save();
      let E = 2;
      try { if (BL.SPECTRA && BL.SPECTRA.mv6) E = BL.sourceEnergy({ q: 0, spec: 'mv6' }).mean; } catch (e) { /* use the default */ }
      const mb = muLin('bone', E * 1000), mw = muLin('water', E * 1000), t = st.boneCm, err = Math.exp((mb - mw) * t) - 1;
      bE.put(fmt.fix(E, 2), 'MeV', '6 MV beam');
      bMu.put(fmt.fix(mb, 4) + ' / ' + fmt.fix(mw, 4), 'cm⁻¹', 'at that energy');
      bErr.put(fmt.fix(100 * err, 1), '%', 'primary only');
    }
    c.dock(
      U.group('Scanner', [fieldSeg,
        slider('geo-bw', 'Bandwidth per pixel', 30, 1000, 10, st.bw, 'Hz', v => { st.bw = v; update(); })], { id: 'geo-g-scan' }),
      U.group('Errors in the picture', [seg('Show', 'geo-show', [['b', 'Shim error'], ['bg', 'Shim and gradient'], ['bgs', 'All three + object'], ['s', 'Object only'], ['g', 'Gradient only']], st.show, v => { st.show = v; update(); }),
        slider('geo-ppm', 'Shim error across the field', 0, 8, 0.1, st.ppm, 'ppm', v => { st.ppm = v; update(); }),
        slider('geo-gnl', 'Gradient error at 250 mm', 0, 6, 0.1, st.gnl, '%', v => { st.gnl = v; update(); })], { id: 'geo-g-err' }),
      U.group('Object', [sel('Object in the slice', 'geo-obj', Object.keys(OBJECTS).map(k => [k, OBJECTS[k].name]), st.obj, v => { st.obj = v; st.rad = OBJECTS[v].r; sR.set(st.rad); update(); }), sR,
        seg('Slice orientation', 'geo-orient', [['axial', 'B0 through the slice'], ['sagittal', 'B0 in the slice']], st.orient, v => { st.orient = v; update(); })], { id: 'geo-g-obj' }));
    c.strip([tFat, tDis, tPx, tG], tFat);
    c.panes([{ id: 'grid', title: 'Grid phantom', short: 'Grid', el: cv, min: 340, caption: '20 mm grid: faint = true, bright = as imaged' }, { id: 'shift', title: 'Shifts', el: shift.box, min: 340 }]);
    stage = U.stage(cv, { world: { x0: -half(), x1: half(), y0: -half(), y1: half() }, yUp: false, aspect: 1, minH: 160, maxH: 760, pad: { l: 8, r: 8, t: 6, b: 26 }, zoom: false, label: 'Warped grid phantom', draw: drawGrid,
      describe: () => 'Field strength ' + st.field + ' T, ' + fmt.int(st.bw) + ' Hz per pixel, shim error ' + fmt.fix(st.ppm, 1) + ' ppm, gradient error ' + fmt.fix(st.gnl, 1) + ' %. Fat is shifted by ' + saidFat + ' mm.' });
    V.stages.push(stage);
    c.panel('Displacement calculator', [fields(num('Image field of view', 'geo-fov', st.fov, 10, 100, 600, 'mm', v => { st.fov = v; update(); }),
      sel('Readout matrix', 'geo-nx', [64, 128, 192, 256, 320, 384, 512].map(v => [v, String(v)]), st.nx, v => { st.nx = +v; update(); }),
      num('Local field error', 'geo-calcppm', st.calcPpm, 0.1, 0, 200, 'ppm', v => { st.calcPpm = v; update(); })), tiles([oErr, oPix, oHz], 'geo-calc')]);
    c.panel('Chemical shift and the object, in the image', [tiles(oNear, 'geo-near')]);
    c.panel('Why these shifts exist, and why bandwidth helps', [
      P('Position along the readout direction is encoded as frequency, and a gradient of strength G makes the frequency change by γ G per unit distance. Anything that changes the local frequency by Δf, whether a field error ΔB, a chemical shift or a susceptibility step, is displayed in the wrong place by Δx = ΔB ÷ G = Δf ÷ (bandwidth per pixel) pixels. Worked example (as the defaults): 1 ppm of 1.5 T is 1.5 µT = 64 Hz; at 200 Hz per pixel that is 0.32 pixel, or about 0.3 mm for a 300 mm field of view across 256 pixels.'),
      P('Fat resonates about 3.5 ppm below water: 224 Hz at 1.5 T and 447 Hz at 3 T. At 200 Hz per pixel fat is shifted by about one pixel at 1.5 T and two at 3 T, and at 3 T the shift in millimetres doubles unless the bandwidth is raised in step. Susceptibility steps (air in sinuses, bowel gas, titanium and steel) add dipole-shaped field changes that grow with the field strength. A higher bandwidth per pixel steepens the readout gradient, so all three shifts fall as 1/bandwidth. The cost is noise: signal-to-noise falls as 1/√bandwidth, which is why sequences used for planning trade the two.'),
      P('Gradient non-linearity is different. It is a property of the gradient coil, the field error grows with distance from the isocentre, and it does not depend on the receiver bandwidth. Scanners correct it in software from a field map of the coil; the correction is least reliable at large radius, which matters for off-axis targets such as a lateral lymph node or a shoulder. The gradient error slider uses a simple quadratic model with the stated value at 250 mm; real coils are mapped with a spherical-harmonic series.'),
      P('Phase-encode direction is not shifted by these effects in a spin-echo sequence, which is one reason the choice of readout direction is part of a planning protocol.', 'small muted')]);
    c.panel('What MR-only planning needs', [
      P('MR gives no electron density. Bone and air both appear dark in conventional sequences, so a synthetic CT is made from the MR data: assigning bulk densities to a few segmented classes (air, fat, soft tissue, bone), registering an atlas of CT-MR pairs to the patient, or predicting a CT-like image with a trained model. Ultrashort-echo-time and zero-echo-time sequences give some signal from cortical bone and help.'),
      P('For a treatment plan to rest on MR alone the department needs, at least: a measured geometric accuracy over the volume used, with distortion correction and a routine check with a purpose-built phantom; a validated way to make the density map and a dose comparison with CT-based plans on a series of patients, not one; a way to see the position check on the treatment machine (the images used for positioning are compared with the synthetic CT or a digitally reconstructed radiograph); markers or other landmarks that are visible in MR; the same patient set-up and immobilisation on the scanner and on the machine, with flat tabletops and MR-compatible devices; and rules for when a CT is still required (metal, unusual anatomy, a failed check).')]);
    c.panel('If bone is given the density of soft tissue', [
      P('A rough size of the effect, using the program’s own NIST tables, a 6 MV beam at its mean photon energy and primary attenuation only (a full calculation including scatter gives a smaller change):', 'small muted'),
      fields(num('Thickness of bone in the beam', 'geo-bone', st.boneCm, 0.5, 0, 10, 'cm', v => { st.boneCm = v; boneCalc(); })), tiles([bE, bMu, bErr], 'geo-bone-out'),
      limits('The warped grid is drawn from simple formulas (one smooth shim error, one spherical object, one quadratic gradient term), not from a field map. Metal gives signal loss and pile-up as well as shifts; the picture only clamps the shift at 60 mm. Real planning protocols are set from measurements on the actual scanner.')], { span: 'all' });
    update(); boneCalc();
    c.trace(shift);
  }

  // ================= 4. MR safety =================
  const ZONES = [['I', 'Public areas', 'Anyone may enter. Nothing special.'], ['II', 'Reception and screening', 'Patients are met and questioned here, supervised by MR staff.'],
    ['III', 'Controlled access', 'Only screened people. The magnet’s fringe field can already lift small steel items; no unscreened person is ever left alone here.'],
    ['IV', 'The scan room', 'The magnet is always on. Only people who have been screened and are supervised by MR-trained staff, and only equipment checked for this scanner.']];
  const SCEN = [
    { t: 'Oxygen in the scan room', q: 'A patient becomes unwell on the MR table and a colleague runs in with the nearest steel oxygen cylinder on a trolley. What is the correct action?',
      o: ['Allow it: a cylinder on a trolley cannot reach the magnet.', 'Stop at the door: take the patient out of the scan room first, and use only equipment labelled for the scanner inside it.', 'Allow it if the gradients are off.', 'Allow it if the cylinder is nearly empty.'], a: 1,
      x: 'Ferromagnetic objects are drawn towards the bore with a force that rises steeply as they come closer, and switching off the gradients or scanning does not change the static field. A steel cylinder can become a projectile within a step or two of the door. The patient is moved out to a place where full resuscitation can be done, and equipment that is labelled for the scanner (MR Conditional with its conditions met, or non-metal) is the only kind taken in.' },
    { t: 'Someone is pinned', q: 'A steel chair has been pulled into the bore and a technologist’s arm is trapped against the magnet. The magnet is at field. What is the best first response?',
      o: ['Three staff pull the chair free.', 'Raise the alarm, keep others out, stop scanning, and follow the local emergency procedure; a quench is for immediate danger to life or limb, and trained staff decide on it.', 'Press the scanner’s emergency stop only: it removes the field at once.', 'Wait until the end of the working day to switch the magnet off.'], a: 1,
      x: 'Strong forces are hard to overcome by hand, and bringing in more steel makes things worse. The scanner’s emergency stop usually removes power from the gradients and RF but not the static field. Ramping the field down by quench frees the person within a short time but vents helium, risks the magnet and takes it out of service for a long time, so it is used by trained people when life or limb is in immediate danger. A person held against the magnet can be such a case: that is why the alarm comes first.' },
    { t: 'Conditional pacemaker', q: 'A patient’s card says their pacemaker is “MR Conditional”. The scanner is 3 T. What do you do?',
      o: ['Scan: conditional means it is safe.', 'Refuse every patient with a device.', 'Check that the whole system (generator and leads) is labelled conditional, that its conditions (field strength, gradient and RF limits, time since implant, device settings) are met for this scanner, and follow the local protocol with the device clinic.', 'Reduce the scan time and scan at 3 T.'], a: 2,
      x: 'The label is attached to conditions. A different field strength, an abandoned lead or a recent implant can make the combination unsafe even if the generator is labelled. The checks and device programming are done under a written local protocol; if any condition is not met the patient is not scanned on that scanner.' },
    { t: 'Heating and burns', q: 'Which instruction best reduces the risk of a burn during a long scan?',
      o: ['Ask the patient to hold their hands together on the chest.', 'Place insulating pads between the skin and the bore, avoid skin-to-skin contact and loops of arm or leg, remove metallic-backed patches and keep leads straight, and tell the patient to report warmth at once.', 'Use the highest flip angle to shorten the scan.', 'Cover the patient with a heavy blanket for comfort.'], a: 1,
      x: 'Radiofrequency energy induces currents in conductive loops, including those made by the patient’s own limbs, and in wires and some patches; the heat appears at small contact areas. Hands together form a loop. A blanket traps heat, and a higher flip angle raises the deposited power. The relative SAR calculator shows how quickly it grows.' },
    { t: 'Tingling during a fast scan', q: 'A patient reports tingling in the hands during a fast sequence. What is the likely cause and the right response?',
      o: ['RF heating of the skin: increase the flip angle.', 'Peripheral nerve stimulation from rapidly switched gradients: stop, reassure, and reduce the gradient switching rate or change the sequence.', 'A quench has begun: leave the room.', 'Static field effects: switch the magnet off.'], a: 1,
      x: 'Changing gradient fields induce electric fields in the body, and above a threshold they stimulate nerves. Heating from RF feels like warmth, not tingling. The same fast switching is what makes loud noise, so hearing protection is required for the patient and for anyone else in the room.' },
    { t: 'A device for the simulator', q: 'A new immobilisation device with metal fixing screws is offered for the MR simulator. It has no MR label. What is the right approach?',
      o: ['Use it: screws are small.', 'Treat it as unsafe until the MR safety officer has assessed it and it is labelled for this scanner and conditions; look for a non-metal alternative.', 'Use it only on the arm furthest from the magnet.', 'Use it for 1.5 T but not for 3 T.'], a: 1,
      x: 'An unlabelled item is treated as unsafe. A device can be safe in one scanner and not in another, depends on the field strength and the spatial gradient at its location, and can also cause large local image distortion near metal, which matters for planning.' },
    { t: 'What a quench does', q: 'Which statement about a quench of a superconducting magnet is correct?',
      o: ['The field disappears in a fraction of a second and nothing else happens.', 'The helium boils off and is vented, the field falls over a time of the order of tens of seconds to minutes, and the room needs its vent working; the magnet takes a long time and money to restore.', 'It is a routine way of switching the scanner off at night.', 'It only affects the gradient coils.'], a: 1,
      x: 'Energy stored in the magnet warms the coil, the superconductor loses its zero resistance and the helium boils off in a large volume of cold gas. If the vent is blocked the gas may enter the room, where it displaces oxygen and can make the door hard to open. It also stresses the magnet. It is never routine.' },
    { t: 'The MR-linac', q: 'Staff want to carry a steel quality-assurance phantom into the room of a combined MR scanner and linear accelerator. What applies?',
      o: ['The beam is off between treatments, so the magnet is off too.', 'The magnet is always on there as well: treat the room as a scan room, with the same screening and only items labelled for it.', 'The rules are for patients only.', 'Only the tools need checking, not the phantom.'], a: 1,
      x: 'The static field of the MR-linac is on whether or not the beam is on, and it is not shielded by the usual linac vault. The same zone rules, screening and labelled equipment apply to everything and everyone entering, including physics equipment such as ionisation chambers, stands and tools.' },
    { t: 'Unconscious patient', q: 'An unconscious patient needs urgent MR and cannot answer the screening questions. What is the right approach?',
      o: ['Scan: no history means no devices.', 'Screen by other means as the local policy sets, such as records, previous imaging and examination, with the MR safety officer’s decision, and do not scan if the information cannot be made sufficient.', 'Ask the relatives only.', 'Scan with a short sequence.'], a: 1,
      x: 'The absence of a history is not evidence of the absence of a device. Previous imaging, hospital records and a documented decision by the person responsible for MR safety are the usual route; urgency is a reason to arrange the check quickly, not to skip it.' },
  ];
  function tabSafety(c) {
    const st = S.saf, cal = Object.assign({}, st.sar);
    const scoreEl = h('p', { class: 'prose', id: 'saf-score' }), qBox = h('div', { class: 'stack' }), Q = [];
    const tAns = tile('saf-t-answered', 'Scenarios answered'), tSar = tile('saf-t-sar', 'Relative SAR');
    function score() {
      const ans = st.ans, done = Object.keys(ans).length, ok = SCEN.filter((s, i) => ans[i] === s.a).length;
      scoreEl.textContent = 'Answered ' + done + ' of ' + SCEN.length + '. Correct on the first choice: ' + ok + '.';
      tAns.put(done + ' of ' + SCEN.length, '', ok + ' correct on the first choice');
    }
    // One scenario: four answers as a radio group, and a button that hands the chosen one in: with the arrow keys every answer can be
    // read before one counts. The first answer handed in is the one that counts; it is marked in words and the reasoning follows it.
    SCEN.forEach((s, i) => {
      const fb = h('div', { id: 'saf-why' + i }), qid = 'saf-ask' + i;
      const ready = on => { if (on) check.removeAttribute('aria-disabled'); else check.setAttribute('aria-disabled', 'true'); };
      const check = btn('saf-check-' + i, 'Check my answer', () => {
        if (st.ans[i] !== undefined) return;
        if (ch.value === null) { U.announce('Choose an answer first.'); return; }
        st.ans[i] = 'abcd'.indexOf(ch.value); save(); tell(true); score();
      });
      const ch = U.choice({ id: 'saf-q' + i, labelledBy: qid, options: s.o.map((t, j) => ({ id: 'abcd'[j], body: t })), check: check, onPick: () => ready(true) });
      ready(false);
      function tell(say) {
        const pick = st.ans[i], right = pick === s.a, word = right ? 'Correct. ' : 'Not quite. ';
        BL.clear(fb); fb.appendChild(U.callout(right ? 'good' : 'warn', P(word + s.x)));
        ch.mark('abcd'[s.a], 'abcd'[pick], 'saf-why' + i);
        ready(false); check.setLabel('Answered');      // the button keeps the focus, so Tab goes on to the next scenario
        if (say) U.announce(word + s.x);
      }
      Q.push({ reset: () => { BL.clear(fb); ch.reset(); ready(false); check.setLabel('Check my answer'); }, tell: tell });
      qBox.appendChild(h('section', { class: 'stack', 'aria-labelledby': 'saf-h' + i }, h('h4', { id: 'saf-h' + i, text: 'Scenario ' + (i + 1) + ': ' + s.t }), h('p', { class: 'prose', id: qid, text: s.q }), ch.el, h('div', { class: 'row' }, check), fb));
    });
    const chain = U.chain({ id: 'saf-chain', label: 'Relative SAR as a chain of factors', title: 'Relative SAR, as a proportionality',
      factors: [{ id: 'field', name: 'Field strength, squared' }, { id: 'flip', name: 'Flip angle, squared' }, { id: 'rate', name: 'Pulses per second' }], result: { id: 'sar', name: 'Relative SAR' } });
    const curve = chart({ aspect: 0.55, minH: 240, maxH: 760, fill: true });
    function sar() {
      st.sar = cal; save();
      const kb = Math.pow(cal.b / 1.5, 2), kf = Math.pow(cal.fa / 90, 2), kr = cal.tr0 / cal.tr, rel = kb * kf * kr;
      chain.set('field', { value: fmt.fix(kb, 2), source: '(' + cal.b + NB + 'T ÷ 1.5' + NB + 'T)²' });
      chain.set('flip', { value: fmt.fix(kf, 2), source: '(' + cal.fa + '° ÷ 90°)²' });
      chain.set('rate', { value: fmt.fix(kr, 2), source: cal.tr0 + NB + 'ms ÷ ' + cal.tr + NB + 'ms' });
      chain.set('sar', { value: fmt.fix(rel, 2), source: 'against 1.5' + NB + 'T, 90° pulses, TR ' + cal.tr0 + NB + 'ms' });
      tSar.put(fmt.fix(rel, 2), '×', 'against 1.5' + NB + 'T, 90° pulses, TR ' + cal.tr0 + NB + 'ms');
      const points = field => Array.from({ length: 37 }, (_, i) => {
        const flip = i * 5;
        return [flip, Math.pow(field / 1.5, 2) * Math.pow(flip / 90, 2) * kr];
      });
      curve.set({ x: { label: 'Flip angle', unit: '°', min: 0, max: 180 }, y: { label: 'Relative SAR', unit: '×', min: 0 },
        series: [{ name: '1.5 T', color: '--s1', pts: points(1.5) }, { name: '3 T', color: '--s2', dash: DASH[1], pts: points(3) }],
        marks: [{ x: cal.fa, label: 'set: ' + fmt.fix(rel, 2) + '× at ' + cal.b + ' T' }], legendAlways: true,
        label: 'Relative SAR against flip angle at 1.5 and 3 tesla, for the selected repetition time; a proportionality model, not scanner SAR' });
    }
    c.dock(U.group('Relative SAR', [
      seg('Field strength', 'saf-b', [['1.5', '1.5 T'], ['3', '3 T']], cal.b, v => { cal.b = +v; sar(); }),
      num('Flip angle of the pulses', 'saf-fa', cal.fa, 5, 10, 180, '°', v => { cal.fa = v; sar(); }),
      num('TR', 'saf-tr', cal.tr, 50, 50, 10000, 'ms', v => { cal.tr = v; sar(); })], { id: 'saf-g-sar' }));
    c.stage(curve.box);
    c.trace(curve);
    c.strip([tAns, tSar], tAns);
    c.panel('Scenario exercise', [scoreEl, qBox], { span: 'all', id: 'saf-exercise', actions: [btn('saf-reset', 'Start again', () => { st.ans = {}; save(); for (const q of Q) q.reset(); score(); U.announce('The scenarios are cleared.'); }, 'quiet')] });
    c.panel('The zones', [
      h('div', { class: 'grid tight' }, ...ZONES.map(z => U.callout('note', h('p', { class: 'small', text: z[2] }), { title: 'Zone ' + z[0] + '. ' + z[1] }))),
      P('The zone idea is common to published MR safety guidance: access is controlled in steps so that nobody and nothing reaches the magnet without being checked. Use your institution’s MR safety policy and its MR safety officer for the actual rules; this page is a teaching exercise and not a policy.', 'small muted')], { span: 'all' });
    c.panel('The hazards in one list', [
      h('ul', { class: 'prose' },
        h('li', { html: '<b>Projectile.</b> The static field is always on. Force on a ferromagnetic object rises steeply towards the bore, and falls away roughly as the inverse fourth power of distance far from the magnet, so objects are drawn in suddenly at the door.' }),
        h('li', { html: '<b>Torque and force on implants</b> and heating of leads: device labels are MR Safe, MR Conditional (with stated conditions) or MR Unsafe; an item with no label is not assumed safe.' }),
        h('li', { html: '<b>Heating.</b> RF power deposited in the patient (SAR) grows with the square of the field strength and of the flip angle. Burns come from loops, skin contact and conductors.' }),
        h('li', { html: '<b>Stimulation and noise.</b> Switching gradients can stimulate nerves and produce high noise levels; hearing protection is needed.' }),
        h('li', { html: '<b>Quench.</b> Emergency loss of the superconducting state, venting helium: used only to save a life, with oxygen depletion and equipment loss as consequences.' }),
        h('li', { html: '<b>Contrast agents and pregnancy,</b> not covered here: they are the responsibility of the radiologist and the local policy.' }))]);
    c.panel('Relative SAR', [
      chain.el,
      P('SAR is proportional to B0², to the square of the flip angle and to the pulses per second (about 1/TR). The same sequence at 3 T deposits about four times the power it does at 1.5 T, so scanners reduce flip angles or lengthen TR and apply limits to the SAR they report.', 'small muted'),
      limits('This is a qualitative exercise and a summary of principles, not a policy or a substitute for MR safety training, and it cites no single document. Numbers are given only as orders of magnitude or proportionalities. Your site’s rules and the manufacturer’s labelling for each device and scanner apply.')]);
    SCEN.forEach((s, i) => { if (st.ans[i] !== undefined) Q[i].tell(false); });
    score(); sar();
  }

  // ================= 5. PET =================
  // End-point and mean positron energies (MeV) and half-lives (min): typical, rounded values from decay-data tables.
  const ISO = [['F-18', 0.634, 0.250, 109.77], ['C-11', 0.960, 0.386, 20.36], ['N-13', 1.199, 0.492, 9.97], ['O-15', 1.732, 0.735, 2.04], ['Ga-68', 1.899, 0.836, 67.7], ['Rb-82', 3.378, 1.479, 1.273]];
  function csdaMm(E) { try { const m = BL.B.MATS[BL.ID.water]; return BL.B.tab(m.range, E) * 10; } catch (e) { return NaN; } }
  const PETSUB = [['events', 'Events'], ['suv', 'SUV'], ['pve', 'Partial volume'], ['ac', 'Attenuation']];
  function tabPet(c) { ({ events: petEvents, suv: petSuv, pve: petPve, ac: petAc })[S.pet.sub](c); }

  function petEvents(c) {
    const st = S.pet;
    const range = U.table({ id: 'pet-isotopes', caption: 'Positron emitters: energy, half-life and range', columns: cols([{ label: 'Isotope', rowHeader: true }, { label: 'End-point energy', unit: 'MeV', num: true }, { label: 'Mean energy', unit: 'MeV', num: true }, { label: 'Half-life', unit: 'min', num: true }, { label: 'CSDA path at mean energy', unit: 'mm', num: true }, { label: 'CSDA path at end-point', unit: 'mm', num: true }]),
      rows: ISO.map(i => [i[0], fmt.fix(i[1], 3), fmt.fix(i[2], 3), sg(i[3], 4), fmt.fix(csdaMm(i[2]), 2), fmt.fix(csdaMm(i[1]), 2)]) });
    // resolution budget
    const o = Object.assign({}, st.res);
    const oNc = tile('pet-o-nc', 'Non-collinearity blur, 0.0022 × ring diameter'), oDet = tile('pet-o-det', 'Detector element, about half its width'), oPr = tile('pet-o-pr', 'Positron range, as entered'), oTot = tile('pet-o-tot', 'Quadrature sum'), oTof = tile('pet-o-tof', 'Time-of-flight localisation'), oGain = tile('pet-o-gain', 'Variance gain for a uniform object');
    function res() {
      st.res = o; save();
      const nc = 0.0022 * o.D, det = o.d / 2, tot = Math.sqrt(nc * nc + det * det + o.pr * o.pr);
      oNc.put(fmt.fix(nc, 2), 'mm');
      oDet.put(fmt.fix(det, 2), 'mm');
      oPr.put(fmt.fix(o.pr, 2), 'mm');
      oTot.put(fmt.fix(tot, 2), 'mm', 'a rough estimate of the blur, FWHM');
      oTof.put(fmt.fix(0.5 * 299.792458 * o.dt / 1000, 0), 'mm', 'along the line, c Δt / 2 with Δt = ' + o.dt + ' ps');
      oGain.put(fmt.fix(Math.max(1, o.obj / (0.5 * 299.792458 * o.dt / 1000)), 1), '×', 'D / (c Δt / 2), object D = ' + o.obj + ' mm');
    }
    // true, scattered, random
    const nA = num('Activity to read', 'pet-a', st.cnt.a, 5, 0, 3000, null, v => { g.a = v; cnt(); }), toA = v => { g.a = v; nA.set(v); cnt(); };
    const act = c.act('pet-act', () => (g.a < 600 ? ['Raise the activity by 100', () => toA(Math.min(600, g.a + 100))] : ['Back to an activity of 100', () => toA(100)]));
    const g = Object.assign({}, st.cnt, { sf: Math.min(0.8, st.cnt.sf) }), curve = chart({ aspect: 0.55, maxH: 320, minH: 210, fill: true });
    const tRf = tile('pet-t-randoms', 'Randoms fraction of all prompts'), tSf = tile('pet-t-scatter', 'Scatter ÷ trues'), tPk = tile('pet-t-peak', 'Noise-equivalent count rate peaks near'), oPair = tile('pet-o-pair', 'Randoms for one detector pair');
    function cnt() {
      st.cnt = g; save(); act.paint();
      const pts = { T: [], S: [], R: [], N: [] }; let best = 0, bestA = 0;
      const amax = g.ax * 3;
      for (let i = 0; i <= 80; i++) { const a = amax * i / 80, r = necr(a, g); pts.T.push([a, r.T]); pts.S.push([a, r.S]); pts.R.push([a, r.R]); pts.N.push([a, r.necr]); if (r.necr > best) { best = r.necr; bestA = a; } }
      const at = necr(g.a, g), rf = at.R / (at.T + at.S + at.R);
      tRf.put(fmt.fix(100 * rf, 0), '%', 'at the activity set, ' + g.a);
      tSf.put(fmt.fix(g.sf / (1 - g.sf), 2), '', 'does not change with activity');
      tPk.put(fmt.fix(bestA, 1), '', 'activity units');
      const sz = g.pair; oPair.put(sg(sz.w * 1e-9 * sz.s * 1e3 * sz.s * 1e3, 3), 'counts/s', '2τ S₁ S₂ with 2τ = ' + sz.w + NB + 'ns');
      curve.set({ x: { label: 'Activity in the field of view', unit: 'arbitrary', min: 0 }, y: { label: 'Count rate', unit: 'arbitrary', min: 0 },
        series: [{ name: 'Trues', color: '--s1', pts: pts.T }, { name: 'Scatter', color: '--s3', pts: pts.S, dash: DASH[2] }, { name: 'Randoms', color: '--s2', pts: pts.R, dash: DASH[1] }, { name: 'NECR', color: '--s4', pts: pts.N, width: 2.8 }],
        marks: [{ x: g.a, label: 'set' }], legendAlways: true, label: 'True, scattered and random coincidences and the noise-equivalent count rate against activity' });
    }
    c.dock(
      U.group('Activity', [nA, num('Randoms equal trues at activity', 'pet-ax', g.ax, 10, 20, 1000, null, v => { g.ax = v; cnt(); }), num('Dead-time activity constant', 'pet-ad', g.ad, 10, 20, 2000, null, v => { g.ad = v; cnt(); })], { id: 'pet-g-act' }),
      U.group('Scatter and randoms', [num('Scatter fraction S / (T + S)', 'pet-sf', g.sf, 0.05, 0, 0.8, null, v => { g.sf = v; cnt(); }),
        sel('Randoms method k', 'pet-k', [[1, 'k = 1 (smoothed estimate)'], [2, 'k = 2 (delayed window, noisy)']], g.k, v => { g.k = +v; cnt(); })], { id: 'pet-g-rand' }),
      U.group('One detector pair', [num('Singles per detector', 'pet-s', g.pair.s, 10, 1, 2000, 'kcps', v => { g.pair.s = v; cnt(); }), num('Window 2τ', 'pet-w', g.pair.w, 0.5, 0.5, 20, 'ns', v => { g.pair.w = v; cnt(); })], { id: 'pet-g-pair' }));
    c.strip([tRf, tSf, tPk, oPair], tRf);
    c.stage(curve.box);
    c.panel('True, scattered and random coincidences', [
      P('A coincidence is two photons detected within a short window, typically a few nanoseconds. A true coincidence is the pair from one annihilation, unscattered, and gives a correct line. A scattered coincidence has one or both photons deflected in the patient and gives a line that misses the source. A random coincidence is two photons from different annihilations that fall in the same window. Trues and scatter rise in proportion to the activity, but randoms rise as its square (two singles must coincide) and so dominate at high activity. For one pair of detectors the randoms rate is R = 2τ S₁ S₂, with 2τ the coincidence window and S₁, S₂ the singles rates. Dead time reduces everything at high rates. The noise-equivalent count rate, NECR = T² / (T + S + kR), where k is 1 when the randoms are estimated with little noise (from the singles rates, or smoothed) and 2 when the counts of a delayed window are subtracted, summarises the count quality, and peaks at some activity.'),
      limits('The count-rate curves are a schematic model with the stated parameters, not a measurement on a particular scanner: its curve shape (trues linear, randoms quadratic, a dead-time factor) is standard but the numbers are placeholders in arbitrary units.')]);
    c.panel('What limits resolution, and what time of flight does', [
      fields(num('Ring diameter', 'pet-D', o.D, 10, 200, 1200, 'mm', v => { o.D = v; res(); }), num('Detector element width', 'pet-d', o.d, 0.5, 1, 10, 'mm', v => { o.d = v; res(); }),
        num('Effective positron range blur (typical F-18: about 0.5)', 'pet-pr', o.pr, 0.1, 0, 10, 'mm', v => { o.pr = v; res(); }),
        num('Timing resolution of a coincidence', 'pet-dt', o.dt, 10, 50, 1000, 'ps', v => { o.dt = v; res(); }), num('Object diameter', 'pet-obj', o.obj, 10, 50, 600, 'mm', v => { o.obj = v; res(); })),
      tiles([oTot, oNc, oDet, oPr, oTof, oGain], 'pet-res'),
      P('The two photons are not exactly back to back because the pair carries a little momentum at annihilation: the angle spreads by about 0.5° (FWHM), which gives a blur of about 0.0022 times the ring diameter. Time of flight measures the difference between the arrival times at the two detectors, which places the event along the line to within c Δt / 2: 400 ps is about 6 cm. It does not sharpen the image but it gives each event a position along its line, so less noise is spread along the line, which is worth about the ratio of the object size to that distance in variance. The estimate here is a first-order one for a uniform object.', 'small muted')]);
    c.panel('Positron emission and range', [
      P('A positron-emitting nucleus gives off a positron with a spread of energies up to an end-point energy. The positron slows down in tissue, travelling a short, winding path, and annihilates with an electron into two 511 keV photons, emitted almost back to back. The scanner sees where the photons were detected, not where the nucleus was, so the distance the positron travels blurs the image. The table gives the electron range tables of this program’s engine (CSDA range, the total path length) at each isotope’s mean and end-point energy. The straight-line distance from the nucleus to the point of annihilation is shorter than the path because the positron is scattered; published values of mean range are accordingly smaller than the path lengths here (for F-18 of the order of half a millimetre).'),
      range,
      P('Energies and half-lives are typical, rounded decay-data values. Path lengths are from the engine’s water range tables (NIST). A high-energy emitter such as Rb-82 or Ga-68 gives visibly worse spatial resolution than F-18.', 'small muted')], { span: 'all' });
    res(); cnt();
    c.trace(curve);
  }

  function petSuv(c) {
    const st = S.pet, o = st.suv;
    const ISOS = { f18: ['F-18', 109.77], c11: ['C-11', 20.36], ga68: ['Ga-68', 67.7], n13: ['N-13', 9.97] };
    const tSuv = tile('suv-t-suv', 'SUV (body weight)'), tSul = tile('suv-t-sul', 'SUV with lean body mass (SUL)'), tDec = tile('suv-t-decayed', 'Decayed to the scan time');
    const oNet = tile('suv-o-net', 'Net injected activity at injection time'), oLbm = tile('suv-o-lbm', 'Lean body mass (James formula)'), oUni = tile('suv-o-uniform', 'Uniform whole-body concentration would be');
    const nMin = num('Time from dose measurement to scan', 'suv-min', o.min, 5, 0, 600, 'min', v => { o.min = v; upd(); }), toMin = v => { o.min = v; nMin.set(v); upd(); };
    const act = c.act('suv-act', () => (o.min < 240 ? ['Scan 30 min later', () => toMin(Math.min(240, o.min + 30))] : ['Back to 60 min', () => toMin(60)]));
    const errs = U.table({ id: 'suv-errors', caption: 'Sources of error in the SUV', columns: [{ key: 'what', label: 'Source of error', rowHeader: true, wide: true }, { key: 'pct', label: 'Change in SUV', num: true }, { key: 'why', label: 'Why', wide: true }], rows: [], stack: true });
    const chain = U.chain({ id: 'suv-chain', label: 'The SUV as a chain of factors', rows: [
      { title: 'If the activity were spread evenly', factors: [{ id: 'act', name: 'Activity at the scan time' }, { id: 'mass', name: 'Body mass', op: '÷' }], result: { id: 'even', name: 'Uniform concentration' } },
      { title: 'The standardised uptake value', factors: [{ id: 'conc', name: 'Concentration in the region' }, { id: 'even2', name: 'Uniform concentration', op: '÷' }], result: { id: 'suv', name: 'SUV (body weight)' } }] });
    function upd() {
      st.suv = o; save(); act.paint();
      const T = o.hl, lam = Math.LN2 / T, d0 = o.dose - o.resid;
      const suvBW = suv(o.conc, d0, o.kg, o.min, T), lbm = leanMass(o.sex, o.kg, o.cm), suvLBM = suv(o.conc, d0, lbm, o.min, T);
      const dc = d0 * decayFactor(o.min, T);
      const even = fmt.fix(dc * 1000 / (o.kg * 1000), 2);
      tSuv.put(fmt.fix(suvBW, 2), '', '1 = spread evenly');
      tSul.put(fmt.fix(suvLBM, 2), '', 'lean body mass ' + fmt.fix(lbm, 1) + ' kg');
      tDec.put(fmt.fix(dc, 1), 'MBq', 'factor ' + fmt.fix(decayFactor(o.min, T), 3));
      oNet.put(fmt.fix(d0, 1), 'MBq', 'residual taken off');
      oLbm.put(fmt.fix(lbm, 1), 'kg');
      oUni.put(even, 'kBq/mL', 'SUV = 1');
      chain.set('act', { value: fmt.fix(dc, 1), unit: 'MBq', source: fmt.fix(d0, 1) + NB + 'MBq × ' + fmt.fix(decayFactor(o.min, T), 3) + ' for ' + o.min + NB + 'min' });
      chain.set('mass', { value: fmt.sig(o.kg, 4), unit: 'kg', source: 'as entered' });
      chain.set('even', { value: even, unit: 'kBq/mL', source: 'SUV = 1' });
      chain.set('conc', { value: fmt.sig(o.conc, 4), unit: 'kBq/mL', source: 'from the image' });
      chain.set('even2', { value: even, unit: 'kBq/mL', source: 'the line above' });
      chain.set('suv', { value: fmt.fix(suvBW, 2), source: 'at 1' + NB + 'g/mL' });
      const pct = x => (x >= 0 ? '+' : '') + fmt.fix(100 * x, 1) + ' %';
      const rows = [
        ['Scanner clock and dose-calibrator clock differ, so the elapsed time is taken 10 min too long', Math.exp(lam * 10) - 1, 'Decay is exponential, so a time error is a multiplicative error, larger for short-lived isotopes.'],
        ['Weight entered 10 % too low', -0.10 / 1, 'SUV is concentration × mass ÷ dose: it follows the mass entered.'],
        ['Residual activity in syringe and line not subtracted (10 % of the dose)', -0.10, 'The true dose given is smaller than the one used, so SUV is underestimated.'],
        ['10 % of the dose infiltrated in the tissue at the injection site', 0, 'The dose that circulated is smaller, but the formula still divides by the whole dose: SUV is underestimated by about 10 % in the body.'],
        ['Dose calibrator and scanner cross-calibration 5 % apart', 0.05, 'The image values are in the scanner’s units, the dose in the calibrator’s; any mismatch goes straight into SUV.'],
        ['Uptake time 60 min against 90 min (FDG)', null, 'FDG tumour uptake keeps rising for hours: the same lesion reads higher later. It is not an error in the formula, so uptake time must be standardised.'],
        ['Maximum value against mean in the region', null, 'The maximum is noisy and biased high, the mean depends on the outline; state which is used and how.'],
        ['Lesion smaller than about 2 to 3 times the resolution', null, 'Partial volume lowers the apparent uptake: see the partial volume page.'],
        ['Body mass versus lean mass in a patient with a high body fat', null, 'Fat takes up little FDG, so SUV with body weight overstates uptake in heavy patients; SUV with lean mass reduces the dependence.'],
      ];
      rows[3][1] = -0.10;
      errs.setRows(rows.map((r, i) => ({ key: 'e' + i, what: r[0], pct: r[1] === null ? 'varies' : pct(r[1]), why: r[2] })));
    }
    c.dock(
      U.group('Activity given', [sel('Isotope', 'suv-iso', Object.keys(ISOS).map(k => [k, ISOS[k][0]]), o.iso, v => { o.iso = v; o.hl = ISOS[v][1]; upd(); }),
        num('Injected activity at the dose calibrator', 'suv-dose', o.dose, 5, 1, 1500, 'MBq', v => { o.dose = v; upd(); }),
        num('Residual left in syringe and line', 'suv-resid', o.resid, 1, 0, 200, 'MBq', v => { o.resid = v; upd(); }),
        nMin], { id: 'suv-g-act' }),
      U.group('Patient', [num('Body mass', 'suv-kg', o.kg, 1, 20, 250, 'kg', v => { o.kg = v; upd(); }),
        num('Height', 'suv-cm', o.cm, 1, 100, 220, 'cm', v => { o.cm = v; upd(); }),
        seg('Sex (for lean mass)', 'suv-sex', [['m', 'Male'], ['f', 'Female']], o.sex, v => { o.sex = v; upd(); })], { id: 'suv-g-pat' }),
      U.group('Image', [num('Concentration in the region, decay corrected to scan time', 'suv-conc', o.conc, 0.5, 0, 500, 'kBq/mL', v => { o.conc = v; upd(); })], { id: 'suv-g-img' }));
    c.stage(chain.el);
    c.strip([tSuv, tSul, tDec], tSuv);
    c.panel('The standardised uptake value', [
      P('SUV = activity concentration in the tissue ÷ (injected activity ÷ body mass), with activity concentration in kBq/mL and the injected activity corrected for decay to the scan time. If activity spread evenly through the whole body, and nothing left it, every region would read 1. Values above 1 mean the tissue holds more than its share. The density of tissue is taken as 1 g/mL.'),
      tiles([oNet, oLbm, oUni], 'suv-more')], { span: 'all' });
    c.panel('Where errors enter', [
      P('The scanner reports concentrations already corrected back to the start of the scan (decay correction: multiplying by e^(ln 2 · t / T½) for the time t since a reference time). The dose, measured earlier, must be decayed forward to the same instant, as done here. Errors in any piece enter the SUV directly:'), errs,
      limits('The percentages are for each error acting alone on the formula above; real errors combine. The half-lives are typical values. SUV is a semi-quantitative index: it is reproducible only when the uptake time, the scanner calibration and the region definition are standardised.')], { span: 'all' });
    upd();
  }

  function petPve(c) {
    const st = S.pet, o = st.pve;
    const cP = chart({ aspect: 0.5, maxH: 300, minH: 190 }), cR = chart({ aspect: 0.5, maxH: 300, minH: 190 }), cD = chart({ aspect: 0.5, maxH: 300, minH: 190 });
    const tOut = tile('pve-t-outline', 'Outline'), tRc = tile('pve-t-rc', 'Recovery coefficient of the peak'), tPk = tile('pve-t-peak', 'Measured peak ratio'), tVol = tile('pve-t-vol', 'Volume of that outline against the true volume');
    const sD = slider('pve-d', 'Sphere diameter', 4, 60, 1, o.D, 'mm', v => { o.D = v; upd(); }), toD = v => { o.D = v; sD.set(v); upd(); };
    const act = c.act('pve-act', () => (o.D > 4 ? ['Shrink the sphere by 2 mm', () => toD(Math.max(4, o.D - 2))] : ['Back to 12 mm', () => toD(12)]));
    let guess = null;      // where the prediction stands on the recovery curve
    function upd() {
      st.pve = o; save(); act.paint();
      const rc = recovery(o.D, o.fwhm), tbr = o.tbr, thr = o.thr / 100, dm = thresholdDiameter(o.D, o.fwhm, thr, tbr, o.sub);
      pveMission(o);
      relabel(tOut, 'Outline at ' + o.thr + ' % of the maximum' + (o.sub ? ' above background' : ''));
      tOut.put(isFinite(dm) ? fmt.fix(dm, 1) : 'runs away', isFinite(dm) ? 'mm' : '', isFinite(dm) ? 'true ' + fmt.fix(o.D, 1) + ' mm' : 'level below background');
      tRc.put(fmt.fix(rc, 3), '', '1 = true value');
      tPk.put(fmt.fix(1 + (tbr - 1) * rc, 2), '', 'true ratio ' + fmt.fix(tbr, 1));
      tVol.put(isFinite(dm) ? fmt.fix(Math.pow(dm / o.D, 3), 2) : '–', '×', '1 = the true volume');
      // profile
      const xs = [], tr = []; const lim = Math.max(25, o.D * 0.9 + 3 * o.fwhm);
      for (let i = 0; i <= 80; i++) xs.push(-lim + 2 * lim * i / 80);
      const pr = sphereProfile(o.D, o.fwhm, xs);
      cP.set({ x: { label: 'Position across the lesion', unit: 'mm', min: -lim, max: lim }, y: { label: 'Uptake', unit: '× background', min: 0 },
        series: [{ name: 'True', color: '--s1', type: 'step', pts: xs.map(x => [x, Math.abs(x) <= o.D / 2 ? tbr : 1]), dash: [5, 3] }, { name: 'As imaged', color: '--s2', width: 2.6, pts: xs.map((x, i) => [x, 1 + (tbr - 1) * pr[i]]) }],
        marks: isFinite(dm) && dm > 0 ? [{ x: dm / 2, label: 'outline' }, { x: -dm / 2, label: '' }] : [], legendAlways: true, label: 'Profile through a blurred sphere' });
      // recovery curve against D / FWHM
      const rp = []; for (let i = 0; i <= 60; i++) { const r = 0.2 + 3.8 * i / 60; rp.push([r, recovery(r * o.fwhm, o.fwhm)]); }
      cR.set({ x: { label: 'Sphere diameter ÷ resolution (FWHM)', min: 0, max: 4 }, y: { label: 'Recovery coefficient (peak)', min: 0, max: 1 }, series: [{ name: 'Peak recovery', color: '--s1', width: 2.6, pts: rp }],
        marks: [{ x: o.D / o.fwhm, label: 'now' }], label: 'Recovery coefficient against sphere size over resolution' });
      if (guess) U.predictMark(cR, guess);
      // outline diameter against true diameter
      const dp = [], dp2 = [], dp3 = [];
      for (let i = 0; i <= 24; i++) {
        const D = 4 + (60 - 4) * i / 24, a = thresholdDiameter(D, o.fwhm, thr, tbr, o.sub), b = thresholdDiameter(D, o.fwhm, 0.5, tbr, true);
        dp.push([D, isFinite(a) ? a : null]); dp2.push([D, isFinite(b) ? b : null]); dp3.push([D, D]);
      }
      cD.set({ x: { label: 'True diameter', unit: 'mm', min: 4, max: 60 }, y: { label: 'Outline diameter', unit: 'mm', min: 0 },
        series: [{ name: 'True', color: '--s1', dash: [5, 3], pts: dp3 }, { name: o.thr + ' % outline', color: '--s2', width: 2.4, pts: dp.filter(p => p[1] !== null) }, { name: '50 % above background', color: '--s3', dash: DASH[2], pts: dp2.filter(p => p[1] !== null) }], legendAlways: true, marks: [{ x: o.D, label: 'now' }], label: 'Outline diameter against true diameter' });
    }
    c.dock(
      U.group('Lesion', [sD, slider('pve-tbr', 'True lesion ÷ background', 1.5, 20, 0.5, o.tbr, '', v => { o.tbr = v; upd(); })], { id: 'pve-g-les' }),
      U.group('Scanner', [slider('pve-fwhm', 'Resolution (FWHM)', 3, 14, 0.5, o.fwhm, 'mm', v => { o.fwhm = v; upd(); })], { id: 'pve-g-scan' }),
      U.group('Outline', [slider('pve-thr', 'Outline threshold', 20, 70, 1, o.thr, '%', v => { o.thr = v; upd(); }), chk('pve-sub', 'Take the threshold above background', o.sub, v => { o.sub = v; upd(); })], { id: 'pve-g-out' }));
    c.predict({ id: 'imaging-pr-recovery', prompt: 'What fraction of its true peak uptake does the sphere keep after the blur of the scanner, for the diameter and resolution set (1 means no loss)?', unit: '', tolerance: 0.1, format: v => fmt.fix(v, 2),
      actual: () => recovery(o.D, o.fwhm), onReveal: r => { guess = r && r.predicted !== null && isFinite(r.predicted) ? { x: o.D / o.fwhm, y: r.predicted } : null; U.predictMark(cR, guess); },
      explain: a => 'The model: ' + fmt.fix(a, 2) + ' for a sphere of ' + fmt.fix(o.D, 0) + ' mm at ' + fmt.fix(o.fwhm, 1) + ' mm resolution. When the sphere is only about twice the resolution the blur spreads its activity into the surroundings and the peak falls well below the true value.' });
    c.strip([tOut, tRc, tPk, tVol], tOut);
    c.panes([{ id: 'profile', title: 'Profile', el: cP.box, min: 340 }, { id: 'recovery', title: 'Recovery', el: cR.box, min: 340 }, { id: 'outline', title: 'Outline size', short: 'Outline', el: cD.box, min: 340 }], { layouts: ['single', 'two'] });
    c.panel('A sphere seen through a blurred system', [
      P('The scanner’s response to a point is spread over a few millimetres (the system resolution, FWHM). A small hot lesion is therefore spread into its surroundings, and its peak falls: this is the partial-volume effect. For a uniform sphere blurred by a three-dimensional Gaussian the peak recovers a fraction RC = erf(a/√2) − √(2/π) a e^(−a²/2), with a = radius ÷ σ and σ = FWHM ÷ 2.355. RC reaches 1 only for a sphere many times larger than the resolution: it is about 0.86 at a diameter of 2 FWHM, 0.5 at about 1.3 FWHM and below 0.1 at half an FWHM.')]);
    c.panel('Outlining by a threshold', [
      P('A threshold outline (a fixed percentage of the maximum) assumes that the edge lies at that level. For a large lesion the true edge is at half the step, so about a 50 % level above background finds it. For a small lesion the peak is lowered, so the same percentage lands at a different place and the outline size is biased; for a lesion with a modest contrast the level may even fall below the background and the outline spreads without limit. Outlining by a fixed percentage of the maximum is not a safe way to define a target for small lesions: use the guidance of your protocol, correlate with other imaging, and do not take the volume or the uptake at face value.'),
      limits('The sphere is blurred by an isotropic Gaussian of the stated FWHM, in an otherwise uniform background, with no noise and no motion. Real point responses are not Gaussian and vary across the field of view; reconstruction with resolution recovery, the voxel size and breathing motion (which blurs further) all change the result.')]);
    upd();
    c.trace(cP);
  }

  function petAc(c) {
    const st = S.pet, o = st.ac, cA = chart({ aspect: 0.5, maxH: 300, minH: 190, fill: true });
    const tF = tile('ac-t-factor', 'Attenuation-correction factor'), tS = tile('ac-t-surv', 'Fraction of pairs that survive the path'), oMu = tile('ac-o-mu', 'Soft tissue / lung / bone');
    const mats = U.table({ id: 'ac-scaling', caption: 'Attenuation at 511 keV scaled from the CT number', columns: cols([{ key: 'm', label: 'Material', rowHeader: true }, { key: 'hu', label: 'CT number at the CT energy', unit: 'HU', num: true }, { key: 't', label: 'True μ at 511 keV', unit: 'cm⁻¹', num: true }, { key: 's', label: 'μ at 511 keV if scaled like water', unit: 'cm⁻¹', num: true }, { key: 'e', label: 'Error of that scaling', num: true }]), rows: [] });
    const nS = num('Soft tissue on the line', 'ac-soft', o.soft, 1, 0, 60, 'cm', v => { o.soft = v; upd(); }), toS = v => { o.soft = v; nS.set(v); upd(); };
    const act = c.act('ac-act', () => (o.soft < 50 ? ['Add 5 cm of soft tissue', () => toS(Math.min(50, o.soft + 5))] : ['Back to 30 cm', () => toS(30)]));
    function upd() {
      st.ac = o; save(); act.paint();
      const mu = { soft: muLin('water', 511), lung: muLin('lung', 511), bone: muLin('bone', 511) };
      const arg = mu.soft * o.soft + mu.lung * o.lung + mu.bone * o.bone, surv = Math.exp(-arg);
      oMu.put(sg(mu.soft, 3) + ' / ' + sg(mu.lung, 3) + ' / ' + sg(mu.bone, 3), 'cm⁻¹', 'attenuation coefficient at 511' + NB + 'keV');
      tS.put(fmt.fix(100 * surv, 1), '%', 'along the whole line');
      tF.put(fmt.fix(1 / surv, 1), '×', '1 ÷ the fraction that survives');
      const pts = []; for (let L = 0; L <= 50; L += 1) pts.push([L, Math.exp(mu.soft * L)]);
      cA.set({ x: { label: 'Thickness of soft tissue along the line', unit: 'cm', min: 0, max: 50 }, y: { label: 'Correction factor', unit: '×', min: 1, log: true }, series: [{ name: 'e^(μ L), soft tissue', color: '--s1', width: 2.6, pts: pts }], marks: [{ x: o.soft, label: 'now' }], label: 'Attenuation correction factor against thickness' });
      const keV = o.ctkeV;
      mats.setRows([['Soft tissue (water)', 'water'], ['Lung', 'lung'], ['Bone', 'bone']].map(r => {
        const m70 = muLin(r[1], keV), w70 = muLin('water', keV), m511 = muLin(r[1], 511), w511 = muLin('water', 511), hu = 1000 * (m70 / w70 - 1);
        return { key: r[1], m: r[0], hu: fmt.int(hu), t: fmt.fix(m511, 4), s: fmt.fix(w511 * m70 / w70, 4), e: fmt.fix(100 * (w511 * m70 / w70 / m511 - 1), 0) + ' %' };
      }));
    }
    c.dock(
      U.group('Tissue on the line', [nS, num('Lung on the line', 'ac-lung', o.lung, 1, 0, 40, 'cm', v => { o.lung = v; upd(); }), num('Bone on the line', 'ac-bone', o.bone, 0.5, 0, 20, 'cm', v => { o.bone = v; upd(); })], { id: 'ac-g-line' }),
      U.group('CT for the map', [sel('Effective CT energy', 'ac-kev', [[60, '60 keV'], [70, '70 keV'], [80, '80 keV'], [100, '100 keV']], o.ctkeV, v => { o.ctkeV = +v; upd(); })], { id: 'ac-g-ct' }));
    c.strip([tF, tS, oMu], tF);
    c.stage(cA.box);
    c.panel('Attenuation correction', [
      P('Both photons of a pair must escape the body. The chance that a pair survives along a line is e^(−μ L) for the whole line, with L the total path through the body: it does not depend on where along the line the annihilation happened. For 30 cm of soft tissue only about 6 % of pairs survive, so the correction factor is large (about 18) and any error in the map of μ is amplified. The map is made from a CT scan, or, on a PET/MR scanner, from MR images in which bone and lung have to be assigned.'),
      P('Where the correction goes wrong: CT and PET not aligned (breathing moves the diaphragm between the two, so the lung dome takes the wrong μ and a false cold or hot region appears at the lung-liver border); metal artefacts in the CT, which are often over-corrected into false hot spots; contrast media in the CT mistaken for bone; a CT with a smaller field of view than the PET, so the arms or the table edge are missing; and, with MR-based maps, bone taken as soft tissue. The uncorrected image shows these as obvious artefacts, so reviewing it helps. Corrected images are what SUV and target outlines are drawn on.')]);
    c.panel('Why not just scale the CT number?', [
      P('Why not just scale the CT number? A CT number reflects attenuation at about 70 keV effective, where the photoelectric effect makes bone attenuate far more than its density suggests. At 511 keV Compton scattering dominates and attenuation follows electron density. A single straight scaling therefore overestimates bone. The usual conversion is bilinear: one slope for air and soft tissue, a flatter one above soft tissue. The table is computed from the NIST tables in the program, at the CT energy you choose.'), mats,
      limits('Straight-line attenuation of a narrow pair of photons; scatter correction, which uses the same μ map, is not modelled. The tables hold NIST coefficients for the program’s soft tissue (water), lung (0.26 g/cm³) and cortical bone (1.92 g/cm³), single-energy, with no mixtures.')]);
    upd();
    c.trace(cA);
  }

  // ================= 6. x-ray contrast against energy =================
  function tabXray(c) {
    const st = S.xr, cX = chart({ aspect: 0.55, maxH: 330, minH: 220 }), cC = chart({ aspect: 0.5, maxH: 300, minH: 190 });
    const PAIRS = { bone: ['bone', 'soft', 'Bone in soft tissue'], lung: ['lung', 'soft', 'Lung in soft tissue'] };
    function mvE() { try { return BL.SPECTRA && BL.SPECTRA.mv6 ? BL.sourceEnergy({ q: 0, spec: 'mv6' }).mean * 1000 : 2000; } catch (e) { return 2000; } }
    const tK = tile('xr-t-kv', 'Subject contrast, kilovoltage'), tM = tile('xr-t-mv', 'Subject contrast, megavoltage'), tR = tile('xr-t-ratio', 'Kilovoltage ÷ megavoltage'), tC = tile('xr-t-cup', 'Cupping: edge against centre');
    const oK = tile('xr-o-mukv', 'Attenuation of the detail / the background, kilovoltage'), oM = tile('xr-o-mumv', 'Attenuation of the detail / the background, megavoltage'), oS = tile('xr-o-scat', 'With scatter: kilovoltage / megavoltage'), oN = tile('xr-o-n', 'Photons needed for the same noise-limited visibility, megavoltage ÷ kilovoltage');
    const oE = tile('xr-o-eff', 'Effective energy of the central ray / of a ray near the edge'), oI = tile('xr-o-mean', 'Mean energy of the incident spectrum');
    const sK = slider('xr-kev', 'Kilovoltage effective energy', 25, 150, 1, st.kev, 'keV', v => { st.kev = v; upd(); }), toK = v => { st.kev = v; sK.set(v); upd(); };
    const act = c.act('xr-act', () => (st.kev < 150 ? ['Raise the energy by 10 keV', () => toK(Math.min(150, st.kev + 10))] : ['Back to 60 keV', () => toK(60)]));
    function upd() {
      save(); act.paint();
      const pr = PAIRS[st.pair], t = st.t, kv = st.kev, mv = mvE();
      const ck = subjectContrast(pr[0], pr[1], kv, t), cm = subjectContrast(pr[0], pr[1], mv, t), ckS = ck / (1 + st.spr), cmS = cm / (1 + st.spr * 0.2);
      oK.put(sg(muLin(pr[0], kv), 3) + ' / ' + sg(muLin(pr[1], kv), 3), 'cm⁻¹', 'at ' + kv + ' keV');
      oM.put(sg(muLin(pr[0], mv), 3) + ' / ' + sg(muLin(pr[1], mv), 3), 'cm⁻¹', 'at ' + fmt.fix(mv / 1000, 2) + ' MeV');
      tK.put(fmt.fix(100 * ck, 1), '%', 'of the background signal, at ' + kv + NB + 'keV');
      tM.put(fmt.fix(100 * cm, 1), '%', 'at the mean energy of 6' + NB + 'MV');
      tR.put(Math.abs(cm) > 1e-6 ? fmt.fix(ck / cm, 1) : '–', '×', 'at ' + kv + ' keV');
      oS.put(fmt.fix(100 * ckS, 1) + ' / ' + fmt.fix(100 * cmS, 1), '%', 'scatter-to-primary ratio ' + fmt.fix(st.spr, 1));
      oN.put(Math.abs(cm) > 1e-6 ? fmt.fix(Math.pow(ck / cm, 2), 0) : '–', '×', '1/C²');
      const es = []; for (let i = 0; i <= 60; i++) es.push(20 * Math.pow(10000 / 20, i / 60));
      cX.set({ x: { label: 'Photon energy', unit: 'keV', log: true, min: 20, max: 10000 }, y: { label: 'Subject contrast, ' + t + ' cm of detail', unit: 'fraction', min: 0 },
        series: [{ name: 'Bone in soft tissue', color: '--s1', width: 2.6, pts: es.map(e => [e, Math.abs(subjectContrast('bone', 'soft', e, t))]) }, { name: 'Lung in soft tissue', color: '--s2', width: 2.6, pts: es.map(e => [e, Math.abs(subjectContrast('lung', 'soft', e, t))]), dash: [6, 3] }],
        marks: [{ x: kv, label: 'kV' }, { x: mv, label: '6 MV' }], legendAlways: true, label: 'Subject contrast against photon energy' });
      cup();
    }
    function cup() {
      const R0 = st.diam / 2, spec = kvSpectrum(st.kvp, st.al), mu0 = L => polyProjection(spec, L) / Math.max(L, 1e-9);
      const ref = polyProjection(spec, st.diam) / st.diam;
      const pts = [];
      let edge = 0;
      for (let i = -19; i <= 19; i++) {
        const r = R0 * i / 20, L = 2 * Math.sqrt(R0 * R0 - r * r), m = st.lin ? ref : mu0(L);
        const hu = 1000 * (m / ref - 1); pts.push([r, hu]); if (i === 19) edge = hu;
      }
      const effE = mu => { let lo = 15, hi = st.kvp; for (let k = 0; k < 40; k++) { const mid = 0.5 * (lo + hi); if (muLin('water', mid) > mu) lo = mid; else hi = mid; } return 0.5 * (lo + hi); };
      tC.put(fmt.fix(edge, 0), 'HU', 'first-order estimate');
      oE.put(fmt.fix(effE(ref), 0) + ' / ' + fmt.fix(effE(mu0(2 * Math.sqrt(R0 * R0 - Math.pow(R0 * 19 / 20, 2)))), 0), 'keV');
      oI.put(fmt.fix(spec.reduce((a, s) => a + s.e * s.w, 0) / spec.reduce((a, s) => a + s.w, 0), 0), 'keV', 'energy-weighted');
      cC.set({ x: { label: 'Position across a uniform water cylinder', unit: 'cm', min: -R0, max: R0 }, y: { label: 'CT number against the centre', unit: 'HU' }, series: [{ name: st.lin ? 'With a water beam-hardening correction' : 'No correction', color: '--s1', width: 2.6, pts: pts }], label: 'Estimated cupping profile' });
    }
    const doses = U.table({ id: 'xr-doses', caption: 'Imaging dose per procedure, typical orders of magnitude', columns: [{ label: 'Procedure', rowHeader: true, wide: true }, { label: 'Typical order of magnitude', wide: true }, { label: 'Comment', wide: true }], stack: true, rows: [
        ['Megavoltage portal image, 2 MU', 'about 2 cGy at the depth of maximum dose', 'Follows from 1 cGy per MU at the calibration point, so it is easy to compute from the beam output.'],
          ['Kilovoltage radiograph pair', 'a fraction of a mGy to a few mGy skin dose each', 'Entrance dose rises with patient thickness; effective dose is a small fraction of that.'],
          ['Cone-beam CT, head', 'of the order of 1 to 2 mGy (CTDI-type index)', 'The index describes the scanner output in a standard phantom, not the dose to the patient.'],
          ['Cone-beam CT, pelvis or thorax', 'of the order of 5 to 30 mGy (CTDI-type index)', 'Depends strongly on protocol, field of view and patient size.'],
          ['Planning CT of the pelvis', 'of the order of 10 to 40 mGy (CTDI-vol)', 'Higher than the cone-beam protocols because it is used for planning.']
    ] });
    c.dock(
      U.group('Detail', [seg('Detail', 'xr-pair', [['bone', 'Bone in soft tissue'], ['lung', 'Lung in soft tissue']], st.pair, v => { st.pair = v; upd(); }),
        num('Detail thickness', 'xr-t', st.t, 0.5, 0.5, 10, 'cm', v => { st.t = v; upd(); })], { id: 'xr-g-det' }),
      U.group('Beam', [sK, slider('xr-spr', 'Scatter-to-primary ratio', 0, 5, 0.1, st.spr, '', v => { st.spr = v; upd(); })], { id: 'xr-g-beam' }),
      U.group('Cone-beam CT', [slider('xr-kvp', 'Tube potential', 80, 140, 5, st.kvp, 'kV', v => { st.kvp = v; cup(); save(); }), slider('xr-al', 'Aluminium filtration', 0, 8, 0.5, st.al, 'mm', v => { st.al = v; cup(); save(); }),
        slider('xr-diam', 'Water cylinder diameter', 10, 40, 1, st.diam, 'cm', v => { st.diam = v; cup(); save(); }), chk('xr-lin', 'Apply a water beam-hardening correction', st.lin, v => { st.lin = v; cup(); save(); })], { id: 'xr-g-cbct' }));
    c.strip([tK, tM, tR, tC], tK);
    c.panes([{ id: 'contrast', title: 'Subject contrast', short: 'Contrast', el: cX.box, min: 340 }, { id: 'cupping', title: 'Cupping', el: cC.box, min: 340 }]);
    c.panel('Subject contrast of the beam', [tiles([oK, oM, oS, oN], 'xr-more'),
      P('For a detail of thickness t and attenuation μ₂ in a background of μ₁, the primary beam emerges with relative change C = 1 − e^(−(μ₂ − μ₁) t). At kilovoltage energies the photoelectric effect, which depends strongly on atomic number (about Z³ per atom) and falls steeply with energy, makes bone attenuate much more than soft tissue: large contrast. At megavoltage energies Compton scattering dominates; it depends on electron density, which differs little between tissues, and bone differs from soft tissue only by its density. Contrast is a few per cent. This is why portal images from the treatment beam are poor and kilovoltage imaging is added. The megavoltage figures here use the mean photon energy of the program’s 6 MV spectrum.'),
      P('Scatter adds a smooth signal that carries no information about the line it reaches. If the scattered signal is SPR times the primary, the contrast that is seen falls by 1/(1 + SPR). Here the megavoltage figure uses one fifth of the scatter-to-primary ratio chosen, because the thick-patient scatter at megavoltage energies is largely forward-directed and dose-correlated; this scaling is an illustration, not a measured relation. For a given photon count the visibility of a detail goes with C × √N, so the same visibility needs N proportional to 1/C²: the last number above.'),
      limits('Monoenergetic contrast at one effective energy for each beam; a real kilovoltage beam is a spectrum and a megavoltage beam includes many energies. The detail replaces an equal thickness of background; no detector response, blur or noise is modelled. “Lung” is lung tissue at 0.26 g/cm³ from the engine’s materials.')]);
    c.panel('Cone-beam CT: cupping and unreliable numbers', [tiles([oE, oI], 'xr-cup'),
      P('A polychromatic beam loses its soft photons first as it crosses the object: it hardens, and the apparent attenuation per centimetre is lower along long paths than along short ones. A uniform cylinder is therefore reconstructed with a dip in the middle (cupping). Scanners correct most of it by a linearisation measured with water; it comes back for objects of other shapes or materials. The curve is a first-order estimate from the polychromatic attenuation of each ray’s path length, not a reconstruction.'),
      h('p', { class: 'prose' }, 'Reasons the numbers of cone-beam CT are less reliable than those of a diagnostic CT scanner, and what follows for dose calculation on it:'),
      h('ul', { class: 'prose' },
        h('li', { text: 'Scatter. A large flat panel with a wide cone collects much scatter, which raises low values in the middle (cupping), adds streaks and shifts the numbers by an amount that depends on the size of the patient.' }),
        h('li', { text: 'Beam hardening and the corrections for it, as above.' }),
        h('li', { text: 'A limited field of view, with truncation, and a limited number of projections.' }),
        h('li', { text: 'Motion during a scan of one minute or so, and detector lag.' }),
        h('li', { text: 'No fixed conversion from CT number to density: it has to be built for each protocol and each size of patient, and checked.' }),
        h('li', { text: 'So: a CT number in a cone-beam image is not a measurement to quote; dose recalculation needs a verified protocol-specific calibration, or deformable registration to the planning CT.' }))]);
    c.panel('Imaging dose per procedure, typical orders of magnitude', [doses,
      P('These are typical orders of magnitude, not measurements: they depend on protocol, scanner and patient size, and they must be replaced by the values measured on your own equipment. The report of the AAPM Task Group 180 (Ding and others, Medical Physics 2018) deals with image-guidance doses in detail; no number here is quoted from it.', 'small muted')], { span: 'all' });
    upd();
    c.trace(cX);
  }

  // ================= 7. registration =================
  function truthOf(hd) {         // the transform that undoes a hidden offset
    const t = hd.th * Math.PI / 180, c = Math.cos(t), s = Math.sin(t);
    return { dx: -(c * hd.dx + s * hd.dy), dy: -(-s * hd.dx + c * hd.dy), th: -hd.th };
  }
  function tabReg(c) {
    const st = S.reg, n = 64, MM = 3;
    let im = null, busy = null;
    const tMi = tile('reg-t-mi', 'Mutual information'), tErr = tile('reg-t-err', 'Distance from the correct shift'), tCc = tile('reg-t-ncc', 'Correlation coefficient'), tSd = tile('reg-t-ssd', 'Mean squared difference');
    const where = () => 'shift ' + fmt.fix(st.tr.dx * MM, 1) + ' mm across and ' + fmt.fix(st.tr.dy * MM, 1) + ' mm down, rotation ' + fmt.fix(st.tr.th, 1) + '°';
    const view = (id, title, say, more) => picture(Object.assign({ id: id, title: title, valueUnit: 'a.u.', fovCm: n * MM / 10, min: 320, say: say }, more));
    const vO = view('reg-overlay', 'Checkerboard of the two', () => 'Squares of the CT-like and the MR-like image in turn, MR at ' + where());
    const vJ = view('reg-joint', 'Joint histogram', () => 'CT value across, MR value up; brighter means more pixels', { label: 'Joint histogram, CT value across, MR value up', map: 'hot', valueUnit: 'log', fovCm: 0, roi: false, bar: roomy });
    const vF = view('reg-fixed', 'Fixed: CT-like', () => (st.kind === 'head' ? 'Head' : 'Pelvis') + ' phantom, CT-like values, fixed');
    const vM = view('reg-moving', 'Moving: MR-like (T1-weighted)', () => (st.kind === 'head' ? 'Head' : 'Pelvis') + ' phantom, MR-like values, at ' + where());
    const cS = chart({ aspect: 0.4, maxH: 300, minH: 190 }), msg = h('span', { id: 'reg-msg' });
    const build = () => { im = regImages(st.kind, n, st.noise); };
    const evalAt = a => similarity(im.ct, resample(im.mr, n, [st.hid, a]));
    // the sliders and their boxes are in millimetres, as the read-outs are; the state keeps pixels of 3 mm
    const sx = slider('reg-dx', 'Shift across', -60, 60, 1.5, st.tr.dx * MM, 'mm', v => { halt(); st.tr.dx = v / MM; upd(); });
    const sy = slider('reg-dy', 'Shift down', -60, 60, 1.5, st.tr.dy * MM, 'mm', v => { halt(); st.tr.dy = v / MM; upd(); });
    const sr = slider('reg-th', 'Rotation', -20, 20, 0.5, st.tr.th, '°', v => { halt(); st.tr.th = v; upd(); });
    // a search reads the images, the offset and the shifts while it runs, so a change of any of them ends it first, without a result
    function halt() { if (!busy) return; busy = null; c.wb.busy(false, { done: false }); }
    function setTr(a) { st.tr = { dx: a.dx, dy: a.dy, th: a.th }; sx.set(a.dx * MM); sy.set(a.dy * MM); sr.set(a.th); upd(); }
    const tell = (text, say) => { msg.textContent = text; c.words(text ? msg : null); if (say && text) U.announce(text); };
    function upd() {
      save();
      const a = st.tr, g = resample(im.mr, n, [st.hid, a]), cur = similarity(im.ct, g);
      vF.paint(im.ct, n, 1); vM.paint(g, n, 1);
      const chk8 = new Float64Array(n * n);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const v = (((x >> 3) + (y >> 3)) & 1) ? g[y * n + x] : im.ct[y * n + x]; chk8[y * n + x] = v === v ? v : 0; }
      vO.paint(chk8, n, 1);
      // joint histogram, 24 bins, log scale
      const B = 24, J = new Float64Array(B * B); let mx = 0;
      for (let i = 0; i < n * n; i++) { if (g[i] !== g[i]) continue; const u = Math.min(B - 1, Math.floor(im.ct[i] * B)), v = Math.min(B - 1, Math.floor(g[i] * B)); J[(B - 1 - v) * B + u]++; }
      for (let i = 0; i < J.length; i++) { J[i] = Math.log(1 + J[i]); mx = Math.max(mx, J[i]); }
      vJ.paint(J, B, mx);
      const tr = truthOf(st.hid), err = Math.hypot(a.dx - tr.dx, a.dy - tr.dy) * MM;
      tSd.put(fmt.fix(cur.ssd, 4), '', 'lower is more alike');
      tCc.put(fmt.fix(cur.ncc, 3), '', '1 = a straight-line relation');
      tMi.put(fmt.fix(cur.mi, 3), 'bits', 'higher when each tissue pairs up');
      tErr.put(fmt.fix(err, 1), 'mm', 'and ' + fmt.fix(Math.abs(a.th - tr.th), 1) + '° in rotation');
      // sweep along x
      const xs = [], S1 = [], S2 = [], S3 = [];
      for (let s = -20; s <= 20; s += 1) { const m = evalAt({ dx: s, dy: a.dy, th: a.th }); xs.push(s * MM); S1.push(-m.ssd); S2.push(m.ncc); S3.push(m.mi); }
      const norm = arr => { const lo = Math.min(...arr), hi = Math.max(...arr); return arr.map(v => hi > lo ? (v - lo) / (hi - lo) : 0); };
      const n1 = norm(S1), n2 = norm(S2), n3 = norm(S3);
      cS.set({ x: { label: 'Shift of the MR image across the page (others as set)', unit: 'mm', min: -60, max: 60 }, y: { label: 'Similarity, scaled from worst (0) to best (1)', min: 0, max: 1 },
        series: [{ name: 'Mutual information', color: '--s1', width: 2.8, pts: xs.map((x, i) => [x, n3[i]]) }, { name: 'Correlation coefficient', color: '--s2', pts: xs.map((x, i) => [x, n2[i]]), dash: [6, 3] }, { name: 'Minus the squared difference', color: '--s3', pts: xs.map((x, i) => [x, n1[i]]), dash: [2, 3] }],
        marks: [{ x: a.dx * MM, label: 'now' }, { x: tr.dx * MM, label: 'correct' }], legendAlways: true, label: 'Similarity measures against shift' });
    }
    // the search, one step at a time, so the page draws while it runs: a coordinate search from the current settings
    function* search(metric) {
      let a = Object.assign({}, st.tr), steps = { dx: 4, dy: 4, th: 3 }, evals = 0;
      const score = p => { evals++; const s = evalAt(p); return metric === 'ssd' ? -s.ssd : metric === 'ncc' ? s.ncc : s.mi; };
      let best = score(a);
      for (let pass = 0; pass < 7 && evals < 600; pass++) {
        let improved = true;
        while (improved && evals < 600) {
          improved = false;
          for (const k of ['dx', 'dy', 'th']) for (const dir of [1, -1]) {
            const p = Object.assign({}, a); p[k] = clamp(p[k] + dir * steps[k], k === 'th' ? -20 : -20, 20);
            const v = score(p); if (v > best + 1e-9) { best = v; a = p; improved = true; }
            yield (pass + 0.5) / 7;
          }
        }
        steps = { dx: steps.dx / 2, dy: steps.dy / 2, th: steps.th / 2 };
      }
      return { a: a, evals: evals };
    }
    const NAME = { mi: 'mutual information', ncc: 'correlation', ssd: 'squared difference' };
    function align(metric, by) {
      if (busy) return;
      busy = { it: search(metric), name: NAME[metric] };
      c.wb.run('Aligning by ' + NAME[metric], ms => {
        if (!busy) return true;      // ended by a change
        const name = busy.name, r = busy.it.next(); if (!r.done) return r.value;
        busy = null;
        const a = r.value.a, evals = r.value.evals; c.quiet(() => setTr(a));
        const tr = truthOf(st.hid), err = Math.hypot(a.dx - tr.dx, a.dy - tr.dy) * MM;
        tell('Search by ' + name + ' finished after ' + evals + ' evaluations. It ended ' + fmt.fix(err, 1) + ' mm and ' + fmt.fix(Math.abs(a.th - tr.th), 1) + '° from the correct alignment.' + (err > 4 ? ' The measure does not have its best value where the images match, so it cannot be used to align these two modalities.' : ''));
        c.wb.busy(false, { say: msg.textContent });      // the frame says it, once
        return true;
      }, { by: by });
    }
    function hidden() { halt(); const r = rng(Math.floor(Math.random() * 1e6)); st.hid = { dx: Math.round((r() * 2 - 1) * 12 * 2) / 2, dy: Math.round((r() * 2 - 1) * 12 * 2) / 2, th: Math.round((r() * 2 - 1) * 10 * 2) / 2 }; setTr({ dx: 0, dy: 0, th: 0 }); tell('A new random offset has been applied to the MR image: line it up with the CT.', true); }
    // fiducial registration error
    const f = Object.assign({}, st.fid), oFre = tile('fid-o-fre', 'Expected fiducial registration error'), oTre = tile('fid-o-tre', 'Estimated target registration error'), oTr0 = tile('fid-o-tre0', 'Same, if the target were at the centroid');
    function fid() {
      st.fid = f; save();
      oFre.put(fmt.fix(freExpected(f.fle, f.n), 2), 'mm', 'residual at the fitted fiducials');
      oTre.put(fmt.fix(treEstimate(f.fle, f.n, f.r, f.d), 2), 'mm');
      oTr0.put(fmt.fix(treEstimate(f.fle, f.n, f.r, 0), 2), 'mm');
    }
    c.dock(
      U.group('Position of the MR image', [sx, sy, sr], { id: 'reg-g-pos' }),
      U.group('Images', [seg('Phantom', 'reg-kind', [['pelvis', 'Pelvis'], ['head', 'Head']], st.kind, v => { halt(); st.kind = v; build(); upd(); }), seg('Image noise', 'reg-noise', [[0, 'None'], [0.02, 'Low'], [0.06, 'High']], st.noise, v => { halt(); st.noise = +v; build(); upd(); })], { id: 'reg-g-img' }));
    c.strip([tMi, tErr, tCc, tSd], tMi);
    // the two pictures that answer the sliders come first: they are what a small window shows, and the upper row of the four. With large
    // text or in a low window four would be too small to use, so the topic opens with those two and the switch has the others
    c.panes([short(vO, 'Checkerboard'), short(vJ, 'Joint histogram'), short(vF, 'Fixed'), short(vM, 'Moving')], { layout: roomy() ? 'four' : 'two' });
    const bMi = c.tool(U.button({ id: 'reg-mi', label: 'Align by mutual information', icon: 'play', kind: 'primary', size: 'small', onClick: (ev, b) => align('mi', b) }));
    c.tool(U.button({ id: 'reg-ncc', label: 'Align by correlation', icon: 'chart', size: 'small', onClick: (ev, b) => align('ncc', b) }));
    c.tool(U.button({ id: 'reg-ssd', label: 'Align by squared difference', icon: 'grid', size: 'small', onClick: (ev, b) => align('ssd', b) }));
    c.tool(btn('reg-zero', 'Reset the shifts', () => { halt(); setTr({ dx: 0, dy: 0, th: 0 }); tell(''); }, 'quiet', 'fit'));
    c.tool(btn('reg-new', 'New random offset', hidden, 'quiet', 'layers'));
    c.tool(btn('reg-solve', 'Show the correct alignment', () => { halt(); setTr(truthOf(st.hid)); tell('The images are aligned. Look at the similarity curves: where each one peaks.', true); }, 'quiet', 'check'));
    c.wb.primary(bMi);
    imageTools(c, 'reg-overlay');
    c.panel('Similarity against shift', [cS.box], { span: 'all' });
    c.panel('Why mutual information works across modalities', [
      P('The same anatomy gives different numbers on CT and on MR: bone is bright on CT and dark on T1-weighted MR, fat is darker than muscle on CT and brighter on MR, and the soft tissues that MR separates well are almost the same on CT. A measure that compares values pixel by pixel (the squared difference, or a correlation, which assumes a straight-line relation) is looking for the wrong thing: its best value is not at the correct alignment, and the curves above show it (try “Align by squared difference”).'),
      P('Mutual information asks a different question: how much does the value in one image tell you about the value in the other at the same place? It is computed from the joint histogram of the two values, MI = Σ p(a, b) log₂ [ p(a, b) / (p(a) p(b)) ]. When the images are aligned, each tissue pairs one CT value with one MR value, so the histogram has a few sharp clusters and the information is high. Any shift mixes the pairs, the clusters smear out and the information falls. It needs no assumed relation between the two sets of values, only that there is a consistent one.'),
      P('Rigid registration allows a shift and a rotation of the whole image: it is right when the anatomy has not changed shape (skull, pelvis bones). Deformable registration allows a smooth warping and is used when the shape changes (bladder and rectum filling, weight loss, breathing, or an MR taken in a different position); it has many more degrees of freedom, so it needs a regularising constraint, and its result must be checked by looking at it and at fixed structures, since the similarity measure alone cannot tell a correct warp from a plausible wrong one.')]);
    c.panel('Target registration error from fiducials', [
      fields(num('Fiducial localisation error', 'fid-fle', f.fle, 0.1, 0.1, 10, 'mm', v => { f.fle = v; fid(); }), num('Number of fiducials', 'fid-n', f.n, 1, 3, 20, null, v => { f.n = Math.round(v); fid(); }),
        num('RMS spread of fiducials about their centroid', 'fid-r', f.r, 5, 5, 300, 'mm', v => { f.r = v; fid(); }), num('Target distance from the centroid', 'fid-d', f.d, 5, 0, 400, 'mm', v => { f.d = v; fid(); })), tiles([oTre, oFre, oTr0], 'fid-out'),
      P('If the registration is made from N marked points (fiducials), the error at the target is not the error at the fiducials. To first order, for fiducials localised with random error FLE (the root-mean-square, in 3D) and spread about their centroid with an RMS distance R, the error at a target a distance d from the centroid is TRE² ≈ (FLE² / N) (1 + d² / R²). Two lessons: more fiducials help only as 1/√N; and the error grows as the target lies further from the middle of the fiducials, so they should surround the target, not sit on one side. The expected RMS error at the fitted fiducials is FLE √(1 − 2/N). It can be above or below the target error, which changes with target distance. A small residual at the fiducials does not prove that the target is right. This is a first-order approximation for a simplified isotropic fiducial arrangement; the full prediction also depends on the fiducials’ spread about each principal axis (Fitzpatrick and colleagues, 1998).'),
      limits('The images are drawn from the same simple shapes, at 64 × 64 pixels of 3 mm, with the CT-like and MR-like values assigned for teaching; only a shift and a rotation are tested. Search starts at the current settings and may stop at a local peak. Real registration works in 3D, with several resolutions and more complex measures.')]);
    build(); upd(); fid();
    c.trace(cS);
  }

  // ================= 8. ultrasound =================
  const US = [['Air', 0.0012, 343], ['Fat', 0.92, 1450], ['Water', 1.0, 1480], ['Blood', 1.06, 1580], ['Liver', 1.06, 1570], ['Muscle', 1.07, 1580], ['Cortical bone', 1.9, 3500]];
  function tabUs(c) {
    const st = S.us, k = st, curve = chart({ aspect: 0.5, maxH: 300, minH: 190, fill: true });
    const Z = i => impedance(US[i][1], US[i][2]);
    const tE = tile('us-t-err', 'Error in depth of everything beyond the layer'), tR = tile('us-t-refl', 'Intensity reflected at the boundary'), tL = tile('us-t-loss', 'Round-trip attenuation');
    const oZ = tile('us-o-z', 'Impedance of the first / second material'), oDb = tile('us-o-db', 'Echo level against the incident beam'), oT = tile('us-o-trans', 'Intensity transmitted'), oV = tile('us-o-speed', 'Speed in the layer against the assumed'), oF = tile('us-o-frac', 'As a fraction of the layer thickness'), oA = tile('us-o-amp', 'Echo amplitude remaining');
    const nT = num('Layer thickness', 'us-t', k.t, 1, 0, 100, 'mm', v => { k.t = v; upd(); }), toT = v => { k.t = v; nT.set(v); upd(); };
    const act = c.act('us-act', () => (k.t < 80 ? ['Thicken the layer by 10 mm', () => toT(Math.min(80, k.t + 10))] : ['Back to 30 mm', () => toT(30)]));
    function upd() {
      save(); act.paint();
      const z1 = Z(k.m1), z2 = Z(k.m2), rr = reflectionCoeff(z1, z2);
      oZ.put(fmt.fix(z1, 3) + ' / ' + fmt.fix(z2, 3), 'MRayl', 'density × speed');
      tR.put(rr < 0.01 ? sg(100 * rr, 2) : fmt.fix(100 * rr, 1), '%', US[k.m1][0].toLowerCase() + ' to ' + US[k.m2][0].toLowerCase());
      oDb.put(rr > 0 ? fmt.fix(10 * Math.log10(rr), 1) : '–', 'dB');
      oT.put(fmt.fix(100 * (1 - rr), 2), '%');
      const cl = US[k.layer][2], err = usDepthError(k.t, cl, k.c0);
      oV.put(cl + ' / ' + k.c0, 'm/s');
      tE.put(fmt.fix(err, 2), 'mm', '+ = appears deeper');
      oF.put(fmt.fix(100 * err / k.t, 1), '%');
      const loss = 2 * k.alpha * k.f * k.d;
      tL.put(fmt.fix(loss, 1), 'dB', '2 α f d, at a depth of ' + k.d + NB + 'cm');
      oA.put(fmt.fix(100 * Math.pow(10, -loss / 20), 2), '%', 'after the round trip');
      const pts = i => { const a = []; for (let t = 0; t <= 80; t += 2) a.push([t, usDepthError(t, US[i][2], k.c0)]); return a; };
      curve.set({ x: { label: 'Thickness of the layer', unit: 'mm', min: 0, max: 80 }, y: { label: 'Depth error beyond the layer', unit: 'mm' },
        series: [{ name: 'Fat, ' + US[1][2] + ' m/s', color: '--s1', width: 2.6, pts: pts(1) }, { name: 'Water or urine, ' + US[2][2] + ' m/s', color: '--s2', pts: pts(2), dash: DASH[1] }, { name: 'Muscle, ' + US[5][2] + ' m/s', color: '--s3', pts: pts(5), dash: DASH[2] }], marks: [{ x: k.t, label: 'now' }], legendAlways: true, label: 'Depth error against layer thickness' });
    }
    const opts = US.map((u, i) => [i, u[0]]);
    c.dock(
      U.group('Layer on the way in', [sel('Layer material', 'us-layer', opts, k.layer, v => { k.layer = +v; upd(); }), nT, num('Speed assumed by the scanner', 'us-c0', k.c0, 10, 1400, 1700, 'm/s', v => { k.c0 = v; upd(); })], { id: 'us-g-layer' }),
      U.group('Boundary', [sel('First material', 'us-m1', opts, k.m1, v => { k.m1 = +v; upd(); }), sel('Second material', 'us-m2', opts, k.m2, v => { k.m2 = +v; upd(); })], { id: 'us-g-bound' }),
      U.group('Attenuation', [num('Attenuation coefficient α', 'us-alpha', k.alpha, 0.05, 0.05, 2, 'dB/cm/MHz', v => { k.alpha = v; upd(); }), num('Frequency', 'us-f', k.f, 0.5, 1, 15, 'MHz', v => { k.f = v; upd(); }), num('Depth', 'us-d', k.d, 0.5, 0.5, 25, 'cm', v => { k.d = v; upd(); })], { id: 'us-g-att' }));
    c.strip([tE, tR, tL], tE);
    c.stage(curve.box);
    c.panel('Speed, impedance and reflection', [tiles([oZ, oDb, oT], 'us-refl'),
      P('A pulse is sent into the body and echoes are timed. The scanner converts time to depth using one assumed speed (1540 m/s, the soft-tissue average). The impedance of a material is Z = density × speed. At a boundary at right angles to the beam the fraction of intensity reflected is R = ((Z₂ − Z₁) / (Z₂ + Z₁))². Soft tissues differ in Z by a few per cent, so only small echoes arise at their boundaries, which is what an image of tissue is made from. Air and bone differ by orders of magnitude: almost everything is reflected, and the beam does not get through. This is why a gel is used to join the probe to the skin, and why gas and bone hide what lies behind them.'),
      P('Densities and speeds are typical rounded values for these materials. Real tissues vary and bone depends on its type and the angle.', 'small muted')]);
    c.panel('Positioning error caused by the speed of sound', [tiles([oV, oF], 'us-pos'),
      P('If the beam crosses a layer in which the sound is slower than assumed, the echoes return late and the scanner places everything beyond the layer too deep, by t × (c₀ ÷ c − 1) for a layer of thickness t. A 30 mm layer of fat at 1450 m/s against the assumed 1540 m/s moves deeper structures by about 1.9 mm. Water or urine (as in a full bladder) gives a smaller error of the same sign, muscle (a little faster than assumed) the opposite sign. In ultrasound-guided localisation the structure shown may therefore be displaced from its true position by millimetres in a patient with a thick fat layer, and pressing on the probe deforms the anatomy as well.')]);
    c.panel('Attenuation with depth', [tiles([oA], 'us-att'),
      P('Sound is absorbed and scattered as it travels, by a typical 0.5 dB per cm per MHz in soft tissue (the value varies by tissue). The pulse crosses the depth twice, so the loss is 2 α f d. Higher frequencies resolve better but do not reach as far.'),
      limits('Normal incidence on a flat boundary, straight beams and no refraction, scatter or beam focusing. In practice refraction at curved boundaries, shadowing, reverberation and operator pressure and angle add errors that are not modelled here.')], { span: 'all' });
    upd();
    c.trace(curve);
  }

  // ================= 9. your own phantom images (MR) =================
  // Pure functions first. An image here is { n, px (mm), a: Float32Array row-major, top row first } cropped to a square.
  function mrSquare(res, pxMm) {
    if (!res || !res.data) return null;
    const w = res.width, hh = res.height, n = Math.min(w, hh), ox = Math.floor((w - n) / 2), oy = Math.floor((hh - n) / 2), px = pxMm > 0 ? pxMm : res.spacing && res.spacing[0] > 0 ? res.spacing[0] : 0;
    if (!(px > 0)) return null;
    const a = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) a[j * n + i] = res.data[(j + oy) * w + i + ox];
    return { n: n, px: px, a: a, cropped: w !== hh };
  }
  const pctile = (a, p) => { const s = Array.from(a).filter(isFinite).sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.max(0, Math.floor(p * (s.length - 1))))] : NaN; };
  // The phantom: everything brighter than half the 95th percentile. Centre and equivalent radius in mm (origin at the image centre, y up).
  function phantomMask(img) {
    const n = img.n, thr = 0.5 * pctile(img.a, 0.95); let s = 0, sx = 0, sy = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (img.a[j * n + i] > thr) { s++; sx += i; sy += j; }
    if (!s) return null;
    return { thr: thr, cx: (sx / s + 0.5 - n / 2) * img.px, cy: (n / 2 - sy / s - 0.5) * img.px, R: Math.sqrt(s / Math.PI) * img.px, n: s };
  }
  const roiOf = (img, cx, cy, r) => {                           // mean, SD and count in a circle (mm)
    const n = img.n, ic = cx / img.px + n / 2 - 0.5, jc = n / 2 - 0.5 - cy / img.px, rp = r / img.px; let s = 0, s2 = 0, c = 0;
    for (let j = Math.max(0, Math.floor(jc - rp)); j <= Math.min(n - 1, Math.ceil(jc + rp)); j++) for (let i = Math.max(0, Math.floor(ic - rp)); i <= Math.min(n - 1, Math.ceil(ic + rp)); i++) { if ((i - ic) * (i - ic) + (j - jc) * (j - jc) > rp * rp) continue; const v = img.a[j * n + i]; s += v; s2 += v * v; c++; }
    const m = c ? s / c : NaN; return { mean: m, sd: c > 1 ? Math.sqrt(Math.max(0, (s2 - c * m * m) / (c - 1))) : NaN, n: c };
  };
  // Percentage integral uniformity: the mean in 1 cm x 1 cm windows is found everywhere inside a circle of `frac` of the
  // phantom radius; PIU = 100 (1 - (high - low) / (high + low)).
  function piu(img, o) {
    o = Object.assign({ frac: 0.8, sideMm: 10 }, o);
    const m = o.mask || phantomMask(img); if (!m) return null;
    const n = img.n, k = Math.max(1, Math.round(o.sideMm / img.px)), I = new Float64Array((n + 1) * (n + 1));
    for (let j = 0; j < n; j++) { let rs = 0; for (let i = 0; i < n; i++) { rs += img.a[j * n + i]; I[(j + 1) * (n + 1) + i + 1] = I[j * (n + 1) + i + 1] + rs; } }
    const win = (i, j) => (I[(j + k) * (n + 1) + i + k] - I[j * (n + 1) + i + k] - I[(j + k) * (n + 1) + i] + I[j * (n + 1) + i]) / (k * k);
    let hi = -Infinity, lo = Infinity, hp = null, lp = null;
    const lim = o.frac * m.R;
    for (let j = 0; j + k <= n; j++) for (let i = 0; i + k <= n; i++) {
      const x = (i + k / 2 - n / 2) * img.px - m.cx, y = (n / 2 - j - k / 2) * img.px - m.cy;
      if (Math.hypot(x, y) + 0.7 * k * img.px > lim) continue;
      const v = win(i, j); if (v > hi) { hi = v; hp = [x + m.cx, y + m.cy]; } if (v < lo) { lo = v; lp = [x + m.cx, y + m.cy]; }
    }
    if (!isFinite(hi)) return null;
    return { piu: 100 * (1 - (hi - lo) / (hi + lo)), hi: hi, lo: lo, hiAt: hp, loAt: lp, mask: m, win: k * img.px };
  }
  // Signal-to-noise ratio, two methods, each stated. Single image: signal = mean in a central region (half the phantom radius);
  // noise = SD of the background in four corner patches divided by 0.655 (the SD of Rayleigh-distributed background in a
  // magnitude image is 0.655 of the underlying Gaussian noise). Two images: noise = SD of their difference in the same
  // region divided by the square root of 2; signal = mean of the two.
  function snrSingle(img, o) {
    o = o || {}; const m = o.mask || phantomMask(img); if (!m) return null; const n = img.n, p = Math.max(4, Math.round(0.1 * n)); let s = 0, s2 = 0, c = 0;
    for (const [i0, j0] of [[0, 0], [n - p, 0], [0, n - p], [n - p, n - p]]) for (let j = j0; j < j0 + p; j++) for (let i = i0; i < i0 + p; i++) { const v = img.a[j * n + i]; s += v; s2 += v * v; c++; }
    const mb = s / c, sdb = Math.sqrt(Math.max(0, (s2 - c * mb * mb) / (c - 1))), sig = roiOf(img, m.cx, m.cy, 0.5 * m.R), corr = o.rayleigh === false ? 1 : 0.655;
    return { signal: sig.mean, bgMean: mb, bgSd: sdb, sigma: sdb / corr, snr: sig.mean * corr / sdb, snrRaw: sig.mean / sdb, rayleigh: o.rayleigh !== false };
  }
  function snrSub(A, B, o) {
    const m = (o && o.mask) || phantomMask(A); if (!m || A.n !== B.n) return null; const D = { n: A.n, px: A.px, a: new Float32Array(A.a.length) }, S = { n: A.n, px: A.px, a: new Float32Array(A.a.length) };
    for (let i = 0; i < A.a.length; i++) { D.a[i] = A.a[i] - B.a[i]; S.a[i] = 0.5 * (A.a[i] + B.a[i]); }
    const sig = roiOf(S, m.cx, m.cy, 0.5 * m.R), d = roiOf(D, m.cx, m.cy, 0.5 * m.R), noise = d.sd / Math.SQRT2;
    return { signal: sig.mean, noise: noise, snr: sig.mean / noise, diffMean: d.mean };
  }
  // Grid-phantom distortion: marker centroids -> nominal lattice (pitch in mm, grid within a few degrees of the axes) -> best rigid
  // fit of the lattice -> the distance of every marker from its nominal place. Also the pitch scale (similarity fit).
  function gridPoints(img, o) {
    const n = img.n, a = img.a, srt = Array.from(a).sort((x, y) => x - y), bg = srt[Math.floor(0.5 * srt.length)], top = srt[Math.floor(0.995 * srt.length)], dark = o && o.dark;
    const val = dark ? (i => bg - a[i]) : (i => a[i] - bg), pk = dark ? bg - srt[Math.floor(0.005 * srt.length)] : top - bg, thr = 0.5 * pk;
    const lab = new Int32Array(n * n), pts = []; let L = 0;
    for (let s0 = 0; s0 < n * n; s0++) {
      if (lab[s0] || val(s0) <= thr) continue; L++; const st = [s0]; lab[s0] = L; let w = 0, sx = 0, sy = 0, c = 0;
      while (st.length) { const q = st.pop(), i = q % n, j = (q - i) / n, wt = val(q) - thr; w += wt; sx += wt * i; sy += wt * j; c++;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue; const q2 = jj * n + ii; if (!lab[q2] && val(q2) > thr) { lab[q2] = L; st.push(q2); } } }
      if (c >= 3 && c <= 600 && w > 0) pts.push({ x: (sx / w + 0.5 - n / 2) * img.px, y: (n / 2 - sy / w - 0.5) * img.px, area: c });
    }
    return pts;
  }
  function distortion(img, o) {
    o = Object.assign({ pitch: 20 }, o); const pts = gridPoints(img, o); if (pts.length < 6) return { ok: false, found: pts.length };
    let c0 = pts[0]; for (const p of pts) if (Math.hypot(p.x, p.y) < Math.hypot(c0.x, c0.y)) c0 = p;
    let th = 0, tx = c0.x, ty = c0.y, sc = 1;
    const idx = () => pts.forEach(p => { const dx = p.x - tx, dy = p.y - ty, c = Math.cos(th), s = Math.sin(th), qx = (c * dx + s * dy) / (sc * o.pitch), qy = (-s * dx + c * dy) / (sc * o.pitch); p.i = Math.round(qx); p.j = Math.round(qy); });
    let fit = null;
    for (let it = 0; it < 4; it++) {
      idx(); const seen = {}, use = []; for (const p of pts) { const key = p.i + ',' + p.j; const ex = seen[key]; if (!ex || Math.hypot(p.x - (tx + p.i * o.pitch), p.y - (ty + p.j * o.pitch)) < Math.hypot(ex.x - (tx + ex.i * o.pitch), ex.y - (ty + ex.j * o.pitch))) seen[key] = p; }
      for (const k in seen) use.push(seen[k]);
      let qx = 0, qy = 0, mx = 0, my = 0; for (const p of use) { qx += p.i * o.pitch; qy += p.j * o.pitch; mx += p.x; my += p.y; } const N = use.length; qx /= N; qy /= N; mx /= N; my /= N;
      let cc = 0, ss = 0, qq = 0; for (const p of use) { const ax = p.i * o.pitch - qx, ay = p.j * o.pitch - qy, bx = p.x - mx, by = p.y - my; cc += ax * bx + ay * by; ss += ax * by - ay * bx; qq += ax * ax + ay * ay; }
      th = Math.atan2(ss, cc); const scale = Math.sqrt(cc * cc + ss * ss) / qq; const c = Math.cos(th), s = Math.sin(th);
      tx = mx - (c * qx - s * qy); ty = my - (s * qx + c * qy); fit = { N: N, scale: scale, theta: th, use: use };
      if (it < 3) { const tmp = use; sc = 1; void tmp; }
    }
    const c = Math.cos(th), s = Math.sin(th), res = [];
    for (const p of fit.use) { const ex = tx + c * p.i * o.pitch - s * p.j * o.pitch, ey = ty + s * p.i * o.pitch + c * p.j * o.pitch; res.push({ x: p.x, y: p.y, dx: p.x - ex, dy: p.y - ey, d: Math.hypot(p.x - ex, p.y - ey), r: Math.hypot(p.x, p.y), i: p.i, j: p.j }); }
    const d = res.map(q => q.d).sort((x, y) => x - y), within = R => { const q = res.filter(z => z.r <= R); return q.length ? Math.max.apply(null, q.map(z => z.d)) : NaN; };
    return { ok: true, found: pts.length, used: res.length, res: res, max: d[d.length - 1], mean: d.reduce((x, y) => x + y, 0) / d.length, p95: d[Math.floor(0.95 * (d.length - 1))], scale: fit.scale, rotDeg: th * 180 / Math.PI, max100: within(100), max150: within(150), max200: within(200) };
  }
  // Synthetic phantoms for a trainee without images. Uniform: a water-like disc of radius 90 mm with a slow brightening
  // towards the centre (6% at the centre) and Rician noise of sigma 20 on a signal near 1000; two images with different noise.
  const MRS = { n: 192, px: 1.5, R: 90, S0: 1000, shade: 0.06, sigma: 20, gridN: 256, gridPx: 1.5, pitch: 20, k: 3 / Math.pow(150, 3) };
  function mrRng(seed) { let s = (seed >>> 0) || 1; const u = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; return { u: u, g: () => Math.sqrt(-2 * Math.log(Math.max(1e-12, u()))) * Math.cos(2 * Math.PI * u()) }; }
  function sampleUniform(seed) {
    const r = mrRng(seed || 3), n = MRS.n, a = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = (i + 0.5 - n / 2) * MRS.px, y = (n / 2 - j - 0.5) * MRS.px, rr = Math.hypot(x, y), t = rr / MRS.R, edge = 0.5 * (1 - Math.tanh((rr - MRS.R) / 1.2)), sig = MRS.S0 * edge * (1 + MRS.shade * (1 - t * t)); a[j * n + i] = Math.hypot(sig + MRS.sigma * r.g(), MRS.sigma * r.g()); }
    return { kind: 'image', name: 'Synthetic uniform phantom (sample)', width: n, height: n, data: a, spacing: [MRS.px, MRS.px], meta: { format: 'synthetic', sample: true }, privacy: { identifiers: false, count: 0 } };
  }
  function sampleGrid(seed) {
    const r = mrRng(seed || 4), n = MRS.gridN, a = new Float32Array(n * n), P = MRS.pitch, nodes = [];
    for (let gj = -8; gj <= 8; gj++) for (let gi = -8; gi <= 8; gi++) { const x = gi * P, y = gj * P, rr = Math.hypot(x, y); if (rr > 160) continue; const f = 1 + MRS.k * rr * rr; nodes.push({ i: gi, j: gj, x: x, y: y, mx: x * f, my: y * f, d: rr * (f - 1) }); }
    const s2 = 2.2 * 2.2 * 2;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = (i + 0.5 - n / 2) * MRS.gridPx, y = (n / 2 - j - 0.5) * MRS.gridPx; let v = 0; for (const q of nodes) { const dx = x - q.mx, dy = y - q.my; if (Math.abs(dx) < 10 && Math.abs(dy) < 10) v += Math.exp(-(dx * dx + dy * dy) / s2); } a[j * n + i] = 800 * v + 30 + 12 * r.g(); }
    const out = { kind: 'image', name: 'Synthetic grid phantom (sample)', width: n, height: n, data: a, spacing: [MRS.gridPx, MRS.gridPx], meta: { format: 'synthetic', sample: true }, privacy: { identifiers: false, count: 0 } };
    out.truth = { nodes: nodes, maxD: Math.max.apply(null, nodes.map(q => q.d)), pitch: P }; return out;
  }

  const OM = { slices: [], idx: 0, idxB: 1, px: 0, mode: 'unif', pitch: 20, dark: false, tol: 87.5, tolD: 1, keep: false, last: {}, truth: null };
  const omImg = k => { const s = OM.slices[k]; return s ? mrSquare(s, OM.px) : null; };
  function clearOM() { OM.slices = []; OM.idx = 0; OM.idxB = 1; OM.last = {}; OM.truth = null; OM.px = 0; try { BL.importer.forget('mr'); } catch (e) { /* none kept */ } }
  function tabOwn(c) {
    const imp = BL.importer, img = omImg(OM.idx), re = () => c.again(), geo = OM.mode === 'geo';
    const drop = h('div', { id: 'mr-own-drop' });
    imp.dropZone(drop, { accept: ['image'], multiple: true, label: 'Load images of your phantom: choose files, or drop them here', hint: 'Drop phantom images here, or press Enter to choose files', onData: r => { if (r.privacy && r.privacy.identifiers) BL.toast(imp.IDENTIFIER_NOTICE); OM.truth = null; OM.px = 0; OM.slices.push(r); OM.idx = OM.slices.length - 1; OM.idxB = Math.max(0, OM.idx - 1); OM.last = {}; if (V) re(); } });
    const load = list => { OM.slices = list; OM.idx = 0; OM.idxB = Math.min(1, list.length - 1); OM.last = {}; OM.px = 0; };
    const items = OM.slices.map((s, i) => [i, (i + 1) + ': ' + s.name]);
    const keep = chk('mr-own-keep', 'Keep the current image on this device', OM.keep, v => { OM.keep = v; if (OM.slices.length) try { imp.remember('mr', OM.slices[OM.idx], OM.keep); } catch (e) { /* ok */ } });
    const info = h('p', { class: 'small', id: 'mr-own-info', text: img ? OM.slices[OM.idx].name + ': ' + img.n + ' × ' + img.n + ' pixels of ' + fmt.fix(img.px, 3) + ' mm' + (img.cropped ? ' (cropped to a square)' : '') + '.' + (OM.truth ? ' Synthetic: its true values are known.' : '') : OM.slices.length ? 'This file has no pixel size: enter it.' : 'No image loaded.' });
    const what = h('p', { class: 'small muted', text: 'Load images of an MR phantom: a uniform one for uniformity and signal-to-noise, or a grid phantom for geometric distortion. DICOM (one file per slice), TIFF and PNG work. Use phantom or QA images only. Two built-in samples are provided.' });
    const samples = [
      U.button({ id: 'mr-own-sample-unif', label: 'Sample: uniform phantom, two images', icon: img ? 'target' : 'play', kind: img ? 'quiet' : 'primary', size: 'small', onClick: () => { load([sampleUniform(3), sampleUniform(4)]); OM.mode = 'unif'; OM.truth = { shade: MRS.shade, sigma: MRS.sigma, S0: MRS.S0 }; re(); } }),
      U.button({ id: 'mr-own-sample-grid', label: 'Sample: grid phantom', icon: 'grid', kind: img ? 'quiet' : undefined, size: 'small', onClick: () => { const g = sampleGrid(4); load([g]); OM.mode = 'geo'; OM.truth = g.truth; OM.pitch = MRS.pitch; re(); } })];
    const loadGroup = U.group('Load', [img ? drop : what, info, imp.clearButton('mr', () => { clearOM(); re(); }), keep, imp.privacyNote()], { id: 'mr-own-g-load' });
    const which = [];
    if (OM.slices.length) which.push(sel('Image analysed', 'mr-own-idx', items, OM.idx, v => { OM.idx = +v; OM.last = {}; re(); }));
    if (OM.slices.length > 1) which.push(sel('Second image (for the difference method)', 'mr-own-idxb', items, OM.idxB, v => { OM.idxB = +v; OM.last = {}; re(); }));
    if (OM.slices.length && (OM.slices[OM.idx].spacing === null || OM.px > 0)) which.push(num('Pixel size (the file gives none)', 'mr-own-px', OM.px || 1, 0.05, 0.05, 5, 'mm', v => { OM.px = v; OM.last = {}; re(); }));
    if (!img) {
      // nothing is loaded: the stage is the place to drop a file, and the two samples stand in the toolbar
      if (which.length) c.dock(U.group('Image', which, { id: 'mr-own-g-image' }));
      c.dock(loadGroup);
      c.panes([{ id: 'drop', title: 'Your own MR phantom images', el: h('div', { class: 'img-drop' }, drop) }]);
      for (const b of samples) c.tool(b);
      c.words('No image is loaded. Drop one on the stage, or press a sample.');
      return;
    }
    const n = img.n, fovCm = n * img.px / 10, row = Math.round(n / 2);
    const iv = picture({ id: 'mr-own-image', title: 'Your image: ' + OM.slices[OM.idx].name, label: 'Your image', valueUnit: 'signal', fovCm: fovCm, onStat: v => tReg.from(v), say: () => OM.slices[OM.idx].name + ', ' + n + ' by ' + n + ' pixels of ' + fmt.fix(img.px, 3) + ' mm' });
    const tReg = regionTile('mr-own-t-region');
    const start = () => { let mx = 0; for (let i = 0; i < img.a.length; i++) if (img.a[i] > mx) mx = img.a[i]; iv.paint(img.a, n, pctile(img.a, 0.995) * 1.05 || mx); };
    const modeSeg = seg('Test', 'mr-own-mode', [['unif', 'Uniformity and SNR'], ['geo', 'Geometric distortion']], OM.mode, v => { OM.mode = v; re(); });
    // the measured values, all of them, and what is known about a sample: filled when a measurement is made
    const all = U.table({ id: 'mr-own-all', caption: 'Measured values', columns: [{ key: 'q', label: 'Quantity', rowHeader: true, wide: true }, { key: 'v', label: 'Value', num: true }], rows: [] });
    const values = h('div', { class: 'stack', id: geo ? 'mr-own-dist-out' : 'mr-own-unif-out' }), truth = P('', 'small');
    const fill = rows => { all.setRows(rows.map((r, i) => ({ key: 'r' + i, q: r[0] + (r[2] ? ', ' + r[2] : ''), v: r[1] }))); values.hidden = false; };
    values.appendChild(all); values.appendChild(truth); values.hidden = true;
    const job = (label, id, words, work) => {
      const b = c.tool(U.button({ id: id, label: words, icon: 'play', kind: 'primary', size: 'small', onClick: (ev, by) => c.wb.run(label, () => { work(); let t = ''; c.quiet(() => { t = show(); }); c.wb.busy(false, { say: t }); }, { by: by }) }));      // the frame says the result, once
      c.wb.primary(b); return b;
    };
    let show;
    if (!geo) {
      const m = phantomMask(img), prof = chart({ aspect: 0.5, maxH: 300, minH: 190 });
      const ps = []; for (let i = 0; i < n; i++) ps.push([(i + 0.5 - n / 2) * img.px / 10, img.a[row * n + i]]);
      const tU = tile('mr-own-t-piu', 'Integral uniformity'), tS = tile('mr-own-t-snr', 'SNR, single image'), tD = tile('mr-own-t-snr2', 'SNR, two-image difference');
      show = () => {
        const L = OM.last, series = [{ name: 'Central row', color: '--s1', pts: ps }];
        if (L.piu) {
          const good = L.piu.piu >= OM.tol, word = good ? 'at or above the acceptance' : 'below the acceptance';
          tU.put(fmt.fix(L.piu.piu, 1), '%', 'acceptance ' + OM.tol + ' %'); tU.update({ state: good ? 'good' : 'bad', stateLabel: good ? 'Accepted' : 'Below' });
          tS.put(fmt.fix(L.single.snr, 1), '', L.single.rayleigh ? 'background SD ÷ 0.655' : 'background SD');
          tD.put(L.sub ? fmt.fix(L.sub.snr, 1) : '–', '', L.sub ? 'SD of difference ÷ √2' : 'needs a second image');
          fill([['Integral uniformity', fmt.fix(L.piu.piu, 1) + ' %'], ['Verdict', good ? 'Accepted' : 'Below', word + ' of ' + OM.tol + ' %'], ['Brightest 1 cm window', fmt.sig(L.piu.hi, 4)], ['Faintest 1 cm window', fmt.sig(L.piu.lo, 4)],
            ['SNR, single image', fmt.fix(L.single.snr, 1), L.single.rayleigh ? 'background SD ÷ 0.655' : 'background SD'], ['SNR, two-image difference', L.sub ? fmt.fix(L.sub.snr, 1) : '–', L.sub ? 'SD of difference ÷ √2' : 'needs a second image'],
            ['Noise sigma', fmt.fix(L.single.sigma, 1), 'from the background'], ['Phantom radius', fmt.fix(L.mask.R, 1) + ' mm', 'centre ' + fmt.fix(L.mask.cx, 1) + ', ' + fmt.fix(L.mask.cy, 1) + ' mm']]);
          truth.textContent = OM.truth && OM.truth.S0 ? 'Sample truth: signal about ' + OM.truth.S0 + ' with a ' + fmt.fix(100 * OM.truth.shade, 0) + '% brightening at the centre and noise σ = ' + OM.truth.sigma + ', so SNR about ' + fmt.fix(OM.truth.S0 / OM.truth.sigma, 0) + ' (a little more at the centre).' : '';
          series.push({ name: 'Brightest window', color: '--s2', dash: DASH[1], pts: [[-L.mask.R / 10, L.piu.hi], [L.mask.R / 10, L.piu.hi]] }, { name: 'Faintest window', color: '--s3', dash: DASH[2], pts: [[-L.mask.R / 10, L.piu.lo], [L.mask.R / 10, L.piu.lo]] });
        }
        prof.set({ x: { label: 'Position across the image', name: 'x', unit: 'cm' }, y: { label: 'Signal', unit: 'image units', min: 0 }, series: series, legendAlways: true, label: 'Signal along the central row of the phantom image' });
        const text = L.piu ? 'Integral uniformity ' + fmt.fix(L.piu.piu, 1) + ' %, ' + (L.piu.piu >= OM.tol ? 'at or above the acceptance' : 'below the acceptance') + ' of ' + OM.tol + ' %. SNR ' + fmt.fix(L.single.snr, 1) + ' from the single image.' : 'Press Measure. The phantom is found automatically; a second image (a repeat of the same scan) allows the difference method.';
        c.words(text); return text;
      };
      job('Measuring', 'mr-own-run', 'Measure uniformity and SNR', () => { const B = OM.slices.length > 1 && OM.idxB !== OM.idx ? omImg(OM.idxB) : null; OM.last = { piu: piu(img, { mask: m }), single: snrSingle(img, { mask: m }), sub: B && B.n === img.n ? snrSub(img, B, { mask: m }) : null, mask: m }; });
      c.dock(U.group('Test', [modeSeg, num('Acceptance for integral uniformity (typical 85% or better at 1.5 T; use your protocol)', 'mr-own-tol', OM.tol, 0.5, 50, 100, '%', x => { OM.tol = x; show(); })], { id: 'mr-own-g-test' }));
      c.strip([tU, tS, tD, tReg], tU);
      c.panes([short(iv, 'Image'), { id: 'row', title: 'Central row', short: 'Row', el: prof.box, min: 340 }]);
      c.panel('Measured values', [values, P('Method. The phantom is everything brighter than half the 95th percentile. Integral uniformity: the mean in 1 cm × 1 cm windows is found over the central 80% of the phantom radius, and uniformity = 100 × (1 − (high − low) / (high + low)). SNR, single image: mean in a central circle (half the phantom radius) divided by σ, with σ taken as the SD of four background corner patches divided by 0.655 (Rayleigh background of a magnitude image); this fails if the background is masked, filtered or ghosted. SNR, difference: the mean of the two images over the SD of their difference divided by √2; it needs two identical acquisitions in a row. The three numbers answer different questions: do not compare them across methods.', 'small muted')], { span: 'all' });
      // the reading on the chart is a place on the picture too: the same position along the central row
      c.trace(prof, r => { const cv = iv.pane.image.canvas; return { canvas: cv, line: [0, (row + 0.5) / n * cv.clientHeight, cv.clientWidth, (row + 0.5) / n * cv.clientHeight], ring: [(r.x / fovCm + 0.5) * cv.clientWidth, (row + 0.5) / n * cv.clientHeight] }; });
    } else {
      const map = h('canvas', { id: 'mr-own-map' }), dist = chart({ aspect: 0.4, maxH: 260 });
      const tM = tile('mr-own-t-max', 'Largest within 100 mm of the centre'), tX = tile('mr-own-t-all', 'Largest distortion'), tA = tile('mr-own-t-mean', 'Mean distortion');
      const curveBox = h('div', { hidden: true }, dist.box);
      let stage = null;
      show = () => {
        const D = OM.last.dist; let text = 'Press Measure. Set the grid pitch of your phantom first.';
        curveBox.hidden = !(D && D.ok);
        if (D && D.ok) {
          const has = isFinite(D.max100), worst = has ? D.max100 : D.max, good = worst <= OM.tolD, word = (good ? 'within ' : 'outside ') + OM.tolD + ' mm', mm = v => (isFinite(v) ? fmt.fix(v, 2) + ' mm' : '–');
          tM.put(has ? fmt.fix(D.max100, 2) : '–', 'mm', 'tolerance ' + OM.tolD + ' mm'); tM.update({ state: good ? 'good' : 'bad', stateLabel: good ? 'Within' : 'Outside' });
          tX.put(fmt.fix(D.max, 2), 'mm', D.used + ' markers'); tA.put(fmt.fix(D.mean, 2), 'mm', '95th percentile ' + fmt.fix(D.p95, 2) + ' mm');
          fill([['Markers found', String(D.found)], ['Markers matched to the grid', String(D.used)], ['Largest distortion', mm(D.max)], ['Largest within 100 mm of the centre', mm(D.max100)], ['Largest within 200 mm', mm(D.max200)], ['Mean', mm(D.mean)], ['95th percentile', mm(D.p95)], ['Pitch scale, measured ÷ nominal', fmt.fix(D.scale, 4)], ['Verdict at 100 mm', good ? 'Within' : 'Outside', word]]);
          truth.textContent = OM.truth && OM.truth.maxD ? 'Sample truth: a smooth cubic gradient-nonlinearity warp that reaches ' + fmt.fix(OM.truth.maxD, 2) + ' mm at the outermost marker.' : '';
          const byR = D.res.slice().sort((x, y) => x.r - y.r).map(q => [q.r, q.d]);
          dist.set({ x: { label: 'Distance from the centre', name: 'distance', unit: 'mm' }, y: { label: 'Distortion', unit: 'mm', min: 0 }, series: [{ name: 'Each marker', color: '--s1', pts: byR, markers: true, width: 1 }, { name: 'Tolerance', color: '--s2', dash: DASH[1], pts: [[0, OM.tolD], [Math.max(100, byR[byR.length - 1][0]), OM.tolD]] }], marks: [{ x: 100, label: '100 mm' }], legendAlways: true, label: 'Distortion against distance from the centre' });
          text = 'Largest distortion ' + mm(D.max) + '; at the 100 mm radius the verdict is ' + word + '.';
        } else if (D) { values.hidden = true; for (const t of [tM, tX, tA]) { t.put(null); t.update({ state: '' }); } text = 'Only ' + D.found + ' markers were found: check the marker polarity (bright or dark) and the pitch.'; }
        if (stage) stage.redraw();
        c.words(text); return text;
      };
      const stale = () => { OM.last = {}; for (const t of [tM, tX, tA]) { t.put(null); t.update({ state: '' }); } values.hidden = true; show(); };
      job('Measuring', 'mr-own-dist', 'Measure distortion', () => { OM.last = { dist: distortion(img, { pitch: OM.pitch, dark: OM.dark }) }; });
      c.dock(U.group('Test', [modeSeg, num('Grid pitch', 'mr-own-pitch', OM.pitch, 1, 2, 100, 'mm', x => { OM.pitch = x; stale(); }), seg('Markers are', 'mr-own-dark', [['bright', 'Bright'], ['dark', 'Dark']], OM.dark ? 'dark' : 'bright', x => { OM.dark = x === 'dark'; stale(); }),
        num('Tolerance (typical 1 mm to 100 mm radius; use your protocol)', 'mr-own-tolD', OM.tolD, 0.1, 0.1, 10, 'mm', x => { OM.tolD = x; show(); })], { id: 'mr-own-g-test' }));
      c.strip([tM, tX, tA, tReg], tM);
      c.panes([short(iv, 'Image'), { id: 'map', title: 'Displacements ×10', short: 'Map', el: map, min: 320 }]);
      stage = U.stage(map, { world: { x0: -170, x1: 170, y0: -170, y1: 170 }, yUp: true, aspect: 1, minH: 160, maxH: 760, pad: { l: 8, r: 8, t: 6, b: 26 }, zoom: false, label: 'Distortion vectors, magnified',
        describe: () => { const D = OM.last.dist; return D && D.ok ? D.used + ' markers, each with its displacement drawn ten times its length. The largest is ' + fmt.fix(D.max, 2) + ' mm.' : 'No distortion has been measured yet.'; },
        draw: (g, G) => {
          G.grid({ step: 20 }); const mag = 10, D = OM.last.dist;
          if (D && D.ok) for (const q of D.res) { const a = G.toScreen(q.x - q.dx, q.y - q.dy), b = G.toScreen(q.x - q.dx + q.dx * mag, q.y - q.dy + q.dy * mag), t = Math.min(1, q.d / Math.max(OM.tolD * 2, 0.5)); g.strokeStyle = U.colormap('hot').css(0.35 + 0.65 * t); g.lineWidth = 2; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.stroke(); g.fillStyle = BL.css('--screen-ink'); g.fillRect(a[0] - 1.5, a[1] - 1.5, 3, 3); }
          G.scaleBar({ x: 12, y: G.h - 10, unit: 'mm' });
        } }); V.stages.push(stage);
      c.panel('Measured values', [values, curveBox, P('Method. Markers are found by thresholding at half the peak above the background and taking intensity-weighted centroids. Each is given its grid index from the nominal pitch (the grid must lie within a few degrees of the image axes), the nominal lattice is fitted to the markers with the best rotation and shift and no change of scale, and the distortion is the distance of each marker from its nominal place. A uniform scale error would show in the pitch scale, not in the distortion, and a fit that moves the whole lattice hides distortion that is the same everywhere; the centre of the magnet is the origin. A clinical distortion check needs a phantom whose markers fill the volume and a known pitch.', 'small muted')], { span: 'all' });
    }
    if (which.length) c.dock(U.group('Image', which, { id: 'mr-own-g-image' }));
    c.dock(loadGroup);
    imageTools(c, 'mr-own-image');
    for (const b of samples) c.tool(b);
    start(); show();
  }

  // ================= missions, predictions and the "try this" line; every call into the mission framework is guarded =================
  const mdone = (id, o) => { try { if (BL.missions && BL.missions.complete) BL.missions.complete(id, o); } catch (e) { /* the framework is optional */ } };
  const mprog = (id, f, note) => { try { if (BL.missions && BL.missions.progress) BL.missions.progress(id, clamp(f, 0, 1), note); } catch (e) { /* optional */ } };
  const mstep = (id, i) => { try { if (BL.missions && BL.missions.step) BL.missions.step(id, i); } catch (e) { /* optional */ } };
  const MISSIONS = [
    { id: 'imaging-null-csf', section: 'imaging', title: 'Make the fluid disappear', level: 1, preset: 'contrast',
      goal: 'Switch the head phantom to inversion recovery and set the inversion time so that the CSF is dark (10 % of the brightest tissue or less) while the white matter stays bright (30 % or more).',
      steps: ['Choose inversion recovery', 'Lengthen the repetition time', 'Move the inversion time until the CSF is dark'], hint: 'The table lists the TI that nulls each tissue. A short repetition time leaves every tissue dark, so lengthen TR as well as setting TI.',
      learn: 'An inversion recovery image has no signal from a tissue whose magnetisation is zero at readout, at TI = T1 ln 2 for a long TR: choosing TI for the CSF is how FLAIR darkens fluid.',
      stars: ['CSF at 10 % or less', 'CSF at 5 % or less', 'CSF at 2 % or less'] },
    { id: 'imaging-narrow-bw', section: 'imaging', title: 'The narrowest bandwidth for fat at 3 T', level: 2, roles: ['dimp'], preset: 'distortion',
      goal: 'At 3 T, move the fat image by less than one pixel with the receiver bandwidth, but do not waste signal: find the narrowest bandwidth that does it.',
      steps: ['Choose 3 T', 'Raise the bandwidth per pixel', 'Stop as soon as the fat shift is one pixel or less'], hint: 'The fat shift in pixels is the fat-water shift in Hz over the bandwidth per pixel. Signal to noise falls as the square root of the bandwidth.',
      learn: 'A wider bandwidth shrinks the chemical-shift displacement in pixels but costs signal to noise as 1 over its square root, so the best choice is the narrowest bandwidth that keeps the shift below a pixel; the shift in Hz doubles from 1.5 T to 3 T.',
      stars: ['Shift of one pixel or less at 3 T', 'Bandwidth within 40 % of the least', 'Bandwidth within 10 % of the least'] },
    { id: 'imaging-pve-outline', section: 'imaging', title: 'Outline a small hot lesion', level: 2, roles: ['romp', 'dimp'], preset: 'pve',
      goal: 'At the starting resolution (6 mm) and contrast (6), the outline you start from is about 15 % too large for the true 12 mm sphere. Move the outline threshold (or take it above background) so that the outlined diameter is within 10 % of 12 mm. For three stars, with that same setting, change the lesion size to one at least 8 mm different (leave the resolution and contrast alone) and find it right within 10 % there too.',
      steps: ['Move the threshold or the background option', 'Bring the 12 mm outline within 10 % of the true diameter', 'Change the lesion size and check the same setting again'], hint: 'The outline is where the blurred profile crosses the threshold; for a small sphere the peak itself is too low.',
      learn: 'A fixed percentage of the peak gives a different size for every lesion, because the blur lowers the peak of small spheres: thresholds have to be calibrated for size, contrast and resolution, or replaced by a method that takes them into account.',
      stars: ['The 12 mm outline within 10 %', 'Within 5 %', 'The same setting also right within 10 % for a sphere at least 8 mm different in size'] },
  ];
  if (BL.addMission) for (const m of MISSIONS) { try { BL.addMission(m); } catch (e) { /* the framework reports duplicates */ } }
  const TRY = {
    contrast: 'press Show FLAIR and the CSF goes dark; then drag the inversion time and watch it come back. The tissue table says which TI nulls each tissue.',
    kspace: 'press Remove the centre, then choose Remove edges, and see which one carries the contrast and which one the detail.',
    geo: 'press Switch to 3 T, then drag the bandwidth up: the fat shift in pixels falls as the bandwidth rises.',
    safety: 'take the scenarios one by one: choose an answer and press Check my answer, and the reasoning follows.',
    'pet-events': 'press Raise the activity and watch the randoms overtake the trues, then move to partial volume.',
    'pet-suv': 'press Scan 30 min later and watch the activity left, and so the SUV, change.',
    'pet-pve': 'press Shrink the sphere and watch its peak fall below the true value while the outline drifts from the true size.',
    'pet-ac': 'press Add 5 cm of soft tissue and watch the correction factor climb.',
    xray: 'press Raise the energy and watch the contrast of a bone fall away.',
    reg: 'drag the shift and rotation sliders towards the correct position and watch the mutual information peak.',
    us: 'press Thicken the layer and watch the depth error grow; then raise the frequency and watch the round-trip loss.',
    own: 'press a sample to see the uniformity, the signal to noise or the distortion measured.',
  };
  // Predict first: the kit's prediction under the strip, with a button that compares it with the model and a sentence that explains it.
  function predictBlock(o) {
    let p = null;
    try { p = U.predict({ id: o.id, prompt: o.prompt, unit: o.unit, tolerance: o.tolerance, relative: true, format: o.format, onReveal: o.onReveal }); } catch (e) { p = null; }
    if (!p || !p.el) return null;
    const note = h('p', { class: 'prose small muted', id: o.id + '-note' });
    const check = btn(o.id + '-check', 'Check my prediction', () => { const a = o.actual(); p.reveal(a); note.textContent = o.explain(a); U.announce(note.textContent, { keep: true, tag: o.id + '-note' }); }, 'quiet');
    return h('div', { class: 'stack' }, p.el, h('div', { class: 'row' }, check), note);
  }
  // The starting outline (12 mm sphere, 6 mm FWHM, contrast 6, 40 % of the maximum) is 13.8 mm, 14.7 % too large, so a tolerance of 15 % would be
  // met before the trainee did anything. The mission asks for 10 %: the trainee has to move the threshold (or take it above background).
  const PVE_TOL = 0.10;
  // Scoring. The mission is about the 12 mm sphere of its goal at the starting resolution and contrast, and it is scored only once the
  // threshold or the background option differs from the start and only while that sphere is on the screen: the size, the resolution and
  // the contrast on their own change nothing (any sphere from about 16 mm is within 10 % at the starting threshold), and moving the
  // threshold while a large sphere is shown earns nothing until the 12 mm sphere is shown again. One star: that outline within 10 %.
  // Two: within 5 %. Three: after that, with the same threshold and option, a second sphere at least 8 mm different in size is also
  // within 10 %. What was solved, and the sizes that passed, are forgotten when the mission starts and when the threshold or the option
  // changes. Progress is the 12 mm outline under a changed threshold.
  const PVE_D = 12, PVE_FWHM = 6, PVE_TBR = 6, PVE_THR = 40;
  let PV = { key: '', sizes: [] };
  function pveMission(o) {
    const changed = o.thr !== PVE_THR || o.sub !== false, key = o.thr + '|' + o.sub;
    if (PV.key !== key) PV = { key: key, sizes: [], solved: 0, dm: 0 };
    if (!changed || o.fwhm !== PVE_FWHM || o.tbr !== PVE_TBR) return;
    const dm = thresholdDiameter(o.D, o.fwhm, o.thr / 100, o.tbr, o.sub);
    if (!isFinite(dm) || dm <= 0) return;
    const e = Math.abs(dm - o.D) / o.D;
    if (Math.abs(o.D - PVE_D) < 1e-9) {
      // the goal's sphere is on the screen: this is what the first two stars are for
      mprog('imaging-pve-outline', 1 - Math.min(1, e), 'Outline ' + fmt.fix(dm, 1) + ' mm against a true ' + fmt.fix(o.D, 1) + ' mm');
      PV.solved = e <= 0.05 ? 2 : e <= PVE_TOL ? 1 : 0; PV.dm = dm;
    } else if (PV.solved && Math.abs(o.D - PVE_D) >= 8 && e <= PVE_TOL && PV.sizes.indexOf(o.D) < 0) PV.sizes.push(o.D);   // a second size counts only after the 12 mm case was solved with this setting
    if (PV.solved) mdone('imaging-pve-outline', { stars: PV.sizes.length ? 3 : PV.solved, value: +PV.dm.toFixed(1), unit: 'mm outline', note: 'The 12 mm sphere, threshold ' + o.thr + ' %' + (o.sub ? ' above background' : '') + (PV.sizes.length ? '; also right for ' + PV.sizes[0] + ' mm' : '') });
  }
  // Starting the mission puts the page back to the mission's own set-up, whatever it was left at (the page keeps its last settings, and a
  // threshold chosen before Start is not the trainee's answer to the mission). The view is entered again right after this event.
  // The same for the two MR missions: the contrast page and the geometry page keep their settings (the phantom, the sequence, TR, TE, TI,
  // the field, the bandwidth, the field error), so Start puts that page's settings back to a first visit's. The page is entered again right after.
  if (BL.missions && BL.missions.on) BL.missions.on(ev => {
    const key = ev && ev.type === 'start' ? { 'imaging-null-csf': 'mr', 'imaging-narrow-bw': 'geo' }[ev.id] : null;
    if (!key) return;
    if (S[key]) { S[key] = defaults()[key]; save(); }
    else { const sv = BL.store.get('imaging', null); if (sv && typeof sv === 'object' && sv[key]) { sv[key] = defaults()[key]; BL.store.set('imaging', sv); } }
  });
  if (BL.missions && BL.missions.on) BL.missions.on(ev => {
    if (!ev || ev.type !== 'start' || ev.id !== 'imaging-pve-outline') return;
    PV = { key: '', sizes: [], solved: 0, dm: 0 };
    const start = { D: PVE_D, fwhm: PVE_FWHM, tbr: PVE_TBR, thr: PVE_THR, sub: false };
    if (S.pet) { S.pet.pve = start; save(); }
    else { const sv = BL.store.get('imaging', null); if (sv && sv.pet && typeof sv.pet === 'object') { sv.pet.pve = start; BL.store.set('imaging', sv); } }
  });
  // ================= the view =================
  const TABS = [['contrast', 'MR contrast', tabContrast], ['kspace', 'k-space', tabKspace], ['geo', 'Geometry', tabGeometry], ['safety', 'MR safety', tabSafety], ['pet', 'PET', tabPet], ['xray', 'X-ray contrast', tabXray], ['reg', 'Registration', tabReg], ['us', 'Ultrasound', tabUs], ['own', 'Own images', tabOwn]];
  const ROUTES = { contrast: ['contrast'], kspace: ['kspace'], distortion: ['geo'], safety: ['safety'], pet: ['pet', 'events'], pve: ['pet', 'pve'], contrastenergy: ['xray'], registration: ['reg'], ultrasound: ['us'], own: ['own'] };
  // the set-up a topic stands for: the address of the page follows the tab
  const routeFor = (tab, sub) => (tab === 'pet' ? (sub === 'pve' ? 'pve' : 'pet') : Object.keys(ROUTES).find(k => ROUTES[k][0] === tab));
  function defaults() {
    return {
      tab: 'contrast',
      mr: { phantom: 'head', field: '1.5', seq: 'se', tr: 500, te: 15, ti: 2400, flip: 30, sweep: 'tr', par: { '1.5': copyPar('1.5'), '3': copyPar('3') } },
      ks: { mode: 'none', size: {}, noise: 0, calc: { fov: 240, nx: 256, ny: 256, slice: 3, nex: 1, bw: 200 } },
      geo: { field: '1.5', fov: 300, nx: 256, bw: 200, ppm: 3, gnl: 2, show: 'bg', obj: 'air', rad: 12, orient: 'axial', calcPpm: 1, boneCm: 3 },
      saf: { ans: {}, sar: { b: 1.5, fa: 90, tr: 500, tr0: 500 } },
      pet: { sub: 'events', res: { D: 800, d: 4, pr: 0.5, dt: 400, obj: 400 }, cnt: { ax: 200, sf: 0.3, ad: 600, a: 100, k: 1, pair: { s: 100, w: 4 } },
        suv: { iso: 'f18', hl: 109.77, dose: 370, resid: 0, min: 60, kg: 70, cm: 175, sex: 'm', conc: 8 }, pve: { D: 12, fwhm: 6, tbr: 6, thr: 40, sub: false }, ac: { soft: 30, lung: 0, bone: 0, ctkeV: 70 } },
      xr: { pair: 'bone', t: 1, kev: 60, spr: 1, kvp: 120, al: 2.5, diam: 30, lin: false },
      reg: { kind: 'pelvis', noise: 0.02, hid: { dx: 6, dy: -4, th: 5 }, tr: { dx: 0, dy: 0, th: 0 }, fid: { fle: 1, n: 6, r: 60, d: 40 } },
      us: { m1: 1, m2: 5, layer: 1, t: 30, c0: 1540, alpha: 0.5, f: 3.5, d: 8 },
    };
  }
  function mergeInto(def, saved) {   // keeps the shape of def, takes saved values of the same type
    if (!saved || typeof saved !== 'object') return def;
    for (const k of Object.keys(def)) {
      if (!(k in saved)) continue;
      const a = def[k], b = saved[k];
      if (a && typeof a === 'object' && !Array.isArray(a)) def[k] = mergeInto(a, b);
      else if (typeof a === typeof b) def[k] = b;
    }
    return def;
  }
  // ids the saved size/ans maps may add (they are plain maps with numeric or string keys)
  function loadState(saved) {
    const d = defaults(), m = mergeInto(d, saved || {});
    if (saved && saved.ks && saved.ks.size && typeof saved.ks.size === 'object') m.ks.size = Object.assign({}, saved.ks.size);
    if (saved && saved.saf && saved.saf.ans && typeof saved.saf.ans === 'object') m.saf.ans = Object.assign({}, saved.saf.ans);
    for (const k of Object.keys(S)) delete S[k];
    Object.assign(S, m);
  }

  BL.addSection('imaging', 'imaging', 'MR and PET', 40, ['romp', 'dimp']);
  BL.addPresets('imaging', [
    { id: 'contrast', group: 'MR', short: 'MR contrast', title: 'MR contrast: T1, T2, proton density and FLAIR' }, { id: 'kspace', group: 'MR', short: 'k-space', title: 'k-space, aliasing, ringing and ghosts' },
    { id: 'distortion', group: 'MR', short: 'Geometric distortion', title: 'MR geometric distortion and chemical shift' }, { id: 'safety', group: 'MR', short: 'MR safety', title: 'MR safety scenarios' },
    { id: 'pet', group: 'PET', short: 'PET', title: 'PET: events, coincidences and SUV' }, { id: 'pve', group: 'PET', short: 'Partial volume', title: 'PET partial volume and threshold outlines' },
    { id: 'contrastenergy', group: 'X-ray, registration and ultrasound', short: 'X-ray contrast', title: 'X-ray contrast, kilovoltage against megavoltage' }, { id: 'registration', group: 'X-ray, registration and ultrasound', short: 'Registration', title: 'Image registration and mutual information' },
    { id: 'ultrasound', group: 'X-ray, registration and ultrasound', short: 'Ultrasound', title: 'Ultrasound in brief' }, { id: 'own', group: 'Your own images', short: 'Own images', title: 'Your own MR phantom images: uniformity, SNR, distortion' }]);
  // the keys of a picture, listed in the keys dialog; the pictures answer them themselves
  if (U.keys && U.keys.describe) {
    U.keys.describe({ id: 'imaging-level', keys: ['[', ']'], label: 'Lower or raise the window level of the image with the focus', where: 'MR and PET' });
    U.keys.describe({ id: 'imaging-width', keys: ['-', '+'], label: 'Widen or narrow the window of the image with the focus', where: 'MR and PET' });
    U.keys.describe({ id: 'imaging-region', keys: ['Arrows'], label: 'Move the region on the image with the focus', where: 'MR and PET' });
  }
  // A move to another set-up by a tab or by the PET switch opens the address of that set-up: the workbench then takes it as a set-up
  // of its own, so Reset set-up is offered there, and the switcher, the crumb and Back name it. PICKED is the part of PET that was
  // asked for: opening PET afresh starts on its first part, a press on the switch does not.
  let PICKED = null;
  function dropTopic() {      // take the topic down: its charts, its drawings, and all it put into the frame
    const wb = V.wb;
    V.live = false;
    if (wb.busy) wb.busy(false, { done: false });
    wb.trace(null);
    for (const k of V.charts) k.destroy();
    for (const s of V.stages) s.destroy();
    V.charts = []; V.stages = []; V.pics = [];
    wb.panes(null); wb.clearOwn(); wb.strip.clear(); wb.words(null); wb.predictSlot(null); wb.primary(null);
    BL.clear(wb.rail); BL.clear(wb.stage); BL.clear(wb.panels);
  }
  BL.views.imaging = {
    enter(root, arg) {
      let saved = null;
      try { saved = BL.store.get('imaging', null); } catch (e) { saved = null; }
      loadState(saved);
      const set = arg && ROUTES[arg] ? arg : null, fresh = !PICKED;
      if (!TABS.some(t => t[0] === S.tab)) S.tab = 'contrast';
      if (!PETSUB.some(t => t[0] === S.pet.sub)) S.pet.sub = 'events';
      // The address names the topic, on Back too. A set-up of this page is a topic and no more: every value on it is the trainee's
      // own and stays; only opening PET afresh starts on its first part again. The plain address opens the topic that was open last,
      // under the name of its set-up.
      if (set) S.tab = ROUTES[set][0];
      if (PICKED) S.pet.sub = PICKED; else if (set === 'pve') S.pet.sub = 'pve'; else if (set === 'pet' && S.pet.sub === 'pve') S.pet.sub = 'events';
      PICKED = null;
      const presets = { view: 'imaging', current: set || arg || routeFor(S.tab, S.pet.sub) };
      const wb = U.workbench({ id: 'imaging', eyebrow: 'Imaging lab', title: 'MR and PET',
        purpose: 'Calculators and phantoms for MR contrast, k-space, geometry and safety, PET, x-ray contrast, image registration and ultrasound. For MR step by step, open the MR physics lab.',
        presets: presets,
        limits: 'Signal equations assume ideal pulses and one value of each parameter per tissue; phantoms are drawn from simple shapes; tissue parameters are typical, rounded values, not measurements. Your own images are measured as stored: no corrections are applied.',
        about: [h('p', { text: 'MR, PET and the imaging around radiotherapy. MR contrast and its geometry, k-space, safety, PET, x-ray contrast, registration and ultrasound, each with a calculator or a phantom to change; and your own phantom images, measured with the same tools.' }),
          h('p', { text: 'Each topic states its own limits at the foot of its page. The image panels have a region tool (mean and standard deviation), a window you can drag (Window tool, or hold Shift), an automatic window, and a colour bar. With an image selected, the arrow keys move the region, the square bracket keys lower and raise the window level, and the plus and minus keys narrow and widen it.' })] });
      V = { wb: wb, charts: [], stages: [], pics: [], tool: 'roi', live: false, off: null };
      if (U.onTier) V.off = U.onTier(() => { if (V) for (const v of V.pics) v.show(); });      // the colour bar comes and goes with the width
      BL.calmL2.setup(wb);
      root.appendChild(wb.root);
      if (arg && !set) BL.unknownArg('imaging', arg);
      wb.setup(arg && !set ? null : presets.current, () => { if (set === 'pet' && fresh) S.pet.sub = 'events'; });
      const goTo = (tab, sub) => { S.tab = tab; S.pet.sub = sub; save(); PICKED = sub; BL.go('imaging-' + routeFor(tab, sub)); };
      const tabs = U.tabs({ id: 'imaging-tab', label: 'Topics of the imaging page', items: TABS.map(t => [t[0], t[1]]), value: S.tab, panel: wb.panels, onChange: v => goTo(v, S.pet.sub) });
      const sub = U.seg({ id: 'pet-sub', ariaLabel: 'Part of the PET topic', size: 'small', items: PETSUB, value: S.pet.sub, onChange: v => { if (routeFor('pet', v) !== presets.current) goTo('pet', v); else { S.pet.sub = v; U.keepFocus(() => show('pet')); } } });
      wb.topics(tabs);
      const said = () => { const b = V.lead; if (!V.live || !b) return; const q = s => { const e = b.querySelector(s); return e ? e.textContent.trim() : ''; }; const t = q('.ui-tile-label > span') + ' ' + q('.ui-tile-num') + ' ' + q('.ui-tile-unit'); if (t !== V.said) { V.said = t; U.announceResults(t.trim() + '.'); } };
      const c = {
        wb: wb,
        dock: (...groups) => { for (const g of groups) wb.rail.appendChild(g); },
        stage: el => { wb.stage.appendChild(el); },
        panes: (list, o) => wb.panes(list, o),
        tool: node => wb.own(node),
        // the main button of a topic, first on the toolbar: what() gives [its label, what it does] for the state the controls are in;
        // paint(), called with every change, keeps the label to it
        act: (id, what) => {
          let label = '';
          const b = wb.own(U.button({ id: id, label: 'Run', icon: 'play', kind: 'primary', size: 'small', onClick: () => { what()[1](); if (typeof wb.changed === 'function') wb.changed(); } }));
          if (wb.toolbar.firstChild !== b) wb.toolbar.insertBefore(b, wb.toolbar.firstChild);
          wb.primary(b);
          return { paint: () => { const t = what()[0]; if (t !== label) { label = t; b.setLabel(t); } } };
        },
        // the read-outs of the strip; the leading one is said, once, when a control has changed it
        strip: (list, lead) => { V.lead = lead; V.said = ''; const put = lead.put; lead.put = (...a) => { put(...a); said(); }; wb.strip.set(list, { lead: lead }); },
        panel: (title, body, o) => { const p = U.panel(title, body, o); wb.panels.appendChild(p); return p; },
        words: t => wb.words(t),
        predict: o => { const p = predictBlock(o); if (p) wb.predictSlot(p); },
        trace: (k, datum) => wb.trace(datum ? { chart: k, datum: datum } : { chart: k }),
        quiet: fn => { const was = V.live; V.live = false; try { fn(); } finally { V.live = was; } },
        again: () => U.keepFocus(() => show(S.tab)),
      };
      function show(id) {
        dropTopic();
        S.tab = id; save();
        tabs.set(id); sub.set(S.pet.sub);
        if (id === 'pet') wb.own(sub);      // the parts of the PET topic: before the pictures' own switch, whichever part is shown
        TABS.find(t => t[0] === id)[2](c);
        BL.calmL2.hint(wb, 'imaging-try', TRY[id === 'pet' ? 'pet-' + S.pet.sub : id]);
        V.live = true;
      }
      show(S.tab);
    },
    leave() { if (V) { if (V.off) V.off(); dropTopic(); V = null; } },
  };
  BL.imaging.MISSIONS = MISSIONS;
  BL.imaging.own = { square: mrSquare, mask: phantomMask, piu: piu, snrSingle: snrSingle, snrSub: snrSub, distortion: distortion, gridPoints: gridPoints, sampleUniform: sampleUniform, sampleGrid: sampleGrid, SAMPLE: MRS, data: OM, clear: clearOM };
})();
