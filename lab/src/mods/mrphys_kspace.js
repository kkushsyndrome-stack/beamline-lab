/* MR physics lab, part 4: k-space. What the existing "MR and PET" page (set-up #imaging-kspace) does not do: the order in which k-space is
   filled and the image that forms as lines arrive; the grid relations (line spacing = 1 / field of view, k-space reaches plus or minus 1 / (2 x pixel size) from its centre, so its full width is 1 / pixel size) made
   interactive; partial Fourier; zero filling against true resolution; and the point-spread function of each sampling pattern.

   Pure calculations live in BL.mr.kspace (units as in the engine). They read BL.mr.* at run time only.

   ORDER
     lineOrder(kind, n) -> Int32Array: the phase-encode lines (0..n-1, the centre is n/2) in the order they are acquired. kinds: sequential
       (the most negative step first), centric (centre outwards, alternating sides), zigzag (an echo-planar train: ascending steps, every second
       line read backwards).
     trajectory(kind, nx, ny) -> { kx, ky } (Int16Array, time order): every point of the grid once.
     lineTimes(kind, n, spacingMs) -> Float64Array t[j]: when line j is acquired, measured from the first line.
     decayWeights(kind, n, spacingMs, tau) -> Float64Array w[j] = exp(-t[j] / tau): signal weight of each line when all lines come from one
       train and the signal decays with time constant tau (tau = Infinity: no decay).
     incremental(k, nx, ny) -> { add(j), re, im, mag(), count }: the image of the lines added so far, one line at a time (separable transform).
     correlation(a, b) -> Pearson correlation.   likenessCurve(order, k, nx, ny, reference) -> Float64Array c[m] for m = 0..n lines.
   GRID
     gridRelations({ nx, ny, fovX, fovY }) -> { dkx, dky (1/mm), kmaxX, kmaxY (1/mm), pixX, pixY (mm) } with kmax = n / (2 FOV) = 1 / (2 pixel): the half-width, k-space runs from -kmax to +kmax (full width 1 / pixel).
   PARTIAL FOURIER
     partialMask(n, frac) -> lines 0..round(n frac) - 1.   phaseMap(nx, ny, degrees) -> Float64Array of radians (smooth, across the image).
     conjugateFill(k, nx, ny, mask) -> k with the missing lines filled from k(-ky, -kx) conjugated.
     homodyne(k, nx, ny, mask) -> { re, im }: weighted lines, phase from the symmetric centre, real part after removing that phase.
     partialRecon(k, nx, ny, mask, method 'zero' | 'conjugate' | 'homodyne') -> Float32Array image.   rmsError(img, ref).
   ZERO FILLING AND POINT-SPREAD FUNCTION
     pattern(kind, n, { frac, R, order, spacingMs, tau }) -> Float64Array weights per line: full, centre, edges, regular, partial, train.
     psfOf(weights, pad) -> engine psf with fwhm in lines; psfWidthMm(weights, fovMm, pad) -> FWHM in mm.
     barTarget(N, fovMm) -> { img, groups }, barModulation(img, N, fovMm, group), cropKspace(kBig, M, n), acquireImage(kBig, M, n, weights, N).
*/
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt;
  BL.mr = BL.mr || {};
  const K = BL.mr.kspace = BL.mr.kspace || {};
  const PI = Math.PI;

  // ================================================================ the order of filling
  K.ORDERS = ['sequential', 'centric', 'zigzag'];
  K.ORDER_NAMES = { sequential: 'Sequential', centric: 'Centric', zigzag: 'Echo-planar zig-zag' };
  K.lineOrder = function (kind, n) {
    const o = new Int32Array(n), c = n >> 1;
    if (kind === 'centric') { let q = 0; o[q++] = c; for (let m = 1; q < n; m++) { if (c - m >= 0) o[q++] = c - m; if (q < n && c + m < n) o[q++] = c + m; } return o; }
    for (let j = 0; j < n; j++) o[j] = j;
    return o;
  };
  K.trajectory = function (kind, nx, ny) {
    const order = K.lineOrder(kind, ny), kx = new Int16Array(nx * ny), ky = new Int16Array(nx * ny);
    let q = 0;
    for (let r = 0; r < ny; r++) {
      const back = kind === 'zigzag' && (r & 1);
      for (let i = 0; i < nx; i++) { kx[q] = back ? nx - 1 - i : i; ky[q] = order[r]; q++; }
    }
    return { kx: kx, ky: ky };
  };
  K.lineTimes = function (kind, n, spacingMs) {
    const order = K.lineOrder(kind, n), t = new Float64Array(n);
    for (let r = 0; r < n; r++) t[order[r]] = r * spacingMs;
    return t;
  };
  K.decayWeights = function (kind, n, spacingMs, tau) {
    const t = K.lineTimes(kind, n, spacingMs), w = new Float64Array(n);
    for (let j = 0; j < n; j++) w[j] = isFinite(tau) && tau > 0 ? Math.exp(-t[j] / tau) : 1;
    return w;
  };
  // the image from the lines added so far: the transform along the read direction is done once per line, the one along the phase direction by a table
  K.incremental = function (k, nx, ny) {
    const mr = BL.mr, rows = [], cs = new Float64Array(ny), sn = new Float64Array(ny);
    for (let q = 0; q < ny; q++) { cs[q] = Math.cos(2 * PI * q / ny); sn[q] = Math.sin(2 * PI * q / ny); }
    for (let j = 0; j < ny; j++) {
      const re = mr.ifftshift(Float64Array.from(k.re.subarray ? k.re.subarray(j * nx, (j + 1) * nx) : k.re.slice(j * nx, (j + 1) * nx)), nx), im = mr.ifftshift(Float64Array.from(k.im.subarray ? k.im.subarray(j * nx, (j + 1) * nx) : k.im.slice(j * nx, (j + 1) * nx)), nx);
      mr.ifft1(re, im); rows.push({ re: mr.fftshift(re, nx), im: mr.fftshift(im, nx) });
    }
    const T = { re: new Float64Array(nx * ny), im: new Float64Array(nx * ny), count: 0 };
    T.add = function (j) {
      const a = j - ny / 2, r = rows[j];
      for (let y = 0; y < ny; y++) {
        const idx = (((a * (y - ny / 2)) % ny) + ny) % ny, c = cs[idx], s = sn[idx] , o = y * nx;
        for (let x = 0; x < nx; x++) { T.re[o + x] += (r.re[x] * c - r.im[x] * s) / ny; T.im[o + x] += (r.re[x] * s + r.im[x] * c) / ny; }
      }
      T.count++;
    };
    T.mag = () => mr.magnitude(T.re, T.im);
    return T;
  };
  K.correlation = function (a, b) {
    const N = a.length; let sa = 0, sb = 0, sab = 0, saa = 0, sbb = 0;
    for (let i = 0; i < N; i++) { sa += a[i]; sb += b[i]; sab += a[i] * b[i]; saa += a[i] * a[i]; sbb += b[i] * b[i]; }
    return (sab - sa * sb / N) / Math.sqrt(Math.max(1e-30, (saa - sa * sa / N) * (sbb - sb * sb / N)));
  };
  K.likenessCurve = function (order, k, nx, ny, reference) {
    const T = K.incremental(k, nx, ny), out = new Float64Array(order.length + 1);
    for (let m = 0; m < order.length; m++) { T.add(order[m]); out[m + 1] = K.correlation(T.mag(), reference); }
    return out;
  };

  // ================================================================ the grid
  K.gridRelations = function (o) {
    const fx = o.fovX, fy = o.fovY || o.fovX, nx = o.nx, ny = o.ny || o.nx;
    return { dkx: 1 / fx, dky: 1 / fy, kmaxX: nx / (2 * fx), kmaxY: ny / (2 * fy), pixX: fx / nx, pixY: fy / ny };
  };

  // ================================================================ partial Fourier
  K.partialMask = (n, frac) => BL.mr.lineMask(n, { partial: frac });
  K.phaseMap = function (nx, ny, degrees) {
    const A = degrees * PI / 180, p = new Float64Array(nx * ny);
    for (let j = 0; j < ny; j++) { const v = 2 * (j + 0.5) / ny - 1; for (let i = 0; i < nx; i++) { const u = 2 * (i + 0.5) / nx - 1; p[j * nx + i] = A * (1.2 * u + 0.6 * v + 0.8 * u * u); } }
    return p;
  };
  K.conjugateFill = function (k, nx, ny, mask) {
    const re = Float64Array.from(k.re), im = Float64Array.from(k.im);
    for (let j = 0; j < ny; j++) {
      if (mask[j]) continue;
      re.fill(0, j * nx, (j + 1) * nx); im.fill(0, j * nx, (j + 1) * nx);
      const jj = ny - j; if (jj < 1 || jj >= ny || !mask[jj]) continue;
      for (let i = 1; i < nx; i++) { const ii = nx - i; re[j * nx + i] = k.re[jj * nx + ii]; im[j * nx + i] = -k.im[jj * nx + ii]; }
    }
    return { re: re, im: im };
  };
  K.homodyne = function (k, nx, ny, mask) {
    const mr = BL.mr, c = ny >> 1;
    let last = -1; for (let j = 0; j < ny; j++) if (mask[j]) last = j;
    const e = Math.max(1, last - c), W = new Float64Array(ny), L = new Float64Array(ny);
    for (let j = 0; j < ny; j++) {
      if (!mask[j]) continue;
      W[j] = j < c - e ? 2 : j <= c + e ? 1 - (j - c) / e : 0;
      if (Math.abs(j - c) <= e) L[j] = 0.5 * (1 + Math.cos(PI * (j - c) / (e + 1)));             // a Hann window over the symmetric lines
    }
    const lowRe = new Float64Array(nx * ny), lowIm = new Float64Array(nx * ny), hiRe = new Float64Array(nx * ny), hiIm = new Float64Array(nx * ny), cx = nx >> 1;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const p = j * nx + i, wl = L[j] * (Math.abs(i - cx) <= e ? 0.5 * (1 + Math.cos(PI * (i - cx) / (e + 1))) : 0);
      lowRe[p] = k.re[p] * wl; lowIm[p] = k.im[p] * wl; hiRe[p] = k.re[p] * W[j]; hiIm[p] = k.im[p] * W[j];
    }
    const lo = mr.toImage({ re: lowRe, im: lowIm }, nx, ny), hi = mr.toImage({ re: hiRe, im: hiIm }, nx, ny), re = new Float64Array(nx * ny), im = new Float64Array(nx * ny);
    for (let p = 0; p < nx * ny; p++) {
      const ph = Math.atan2(lo.im[p], lo.re[p]), cr = Math.cos(ph), sr = Math.sin(ph);
      re[p] = hi.re[p] * cr + hi.im[p] * sr; im[p] = -hi.re[p] * sr + hi.im[p] * cr;
    }
    return { re: re, im: im };
  };
  K.partialRecon = function (k, nx, ny, mask, method) {
    const mr = BL.mr;
    if (method === 'homodyne') { const r = K.homodyne(mr.applyMask(k, nx, ny, mask), nx, ny, mask), out = new Float32Array(nx * ny); for (let i = 0; i < out.length; i++) out[i] = Math.abs(r.re[i]); return out; }
    const kk = method === 'conjugate' ? K.conjugateFill(k, nx, ny, mask) : mr.applyMask(k, nx, ny, mask), im = mr.toImage(kk, nx, ny);
    return mr.magnitude(im.re, im.im);
  };
  K.rmsError = function (a, ref) { let e = 0, r = 0; for (let i = 0; i < a.length; i++) { const d = a[i] - ref[i]; e += d * d; r += ref[i] * ref[i]; } return Math.sqrt(e / Math.max(1e-30, r)); };

  // ================================================================ sampling patterns and the point-spread function
  K.PATTERNS = ['full', 'centre', 'edges', 'regular', 'partial', 'train'];
  K.PATTERN_NAMES = { full: 'Every line', centre: 'Centre only', edges: 'Edges only', regular: 'Every Rth line', partial: 'Partial Fourier', train: 'One decaying echo train, centric' };
  K.pattern = function (kind, n, o) {
    o = o || {};
    const mr = BL.mr, w = new Float64Array(n);
    if (kind === 'centre') { const m = mr.lineMask(n, { keep: o.frac === undefined ? 0.25 : o.frac }); for (let j = 0; j < n; j++) w[j] = m[j]; }
    else if (kind === 'edges') { const m = mr.lineMask(n, { keep: 1 - (o.frac === undefined ? 0.75 : o.frac), edges: true }); for (let j = 0; j < n; j++) w[j] = m[j]; }
    else if (kind === 'regular') { const m = mr.lineMask(n, { R: o.R || 2 }); for (let j = 0; j < n; j++) w[j] = m[j]; }
    else if (kind === 'partial') { const m = mr.lineMask(n, { partial: o.frac === undefined ? 0.625 : o.frac }); for (let j = 0; j < n; j++) w[j] = m[j]; }
    else if (kind === 'train') return K.decayWeights('centric', n, o.spacingMs || 1, o.tau || 50);
    else w.fill(1);
    return w;
  };
  K.objectExtent = function (master) {
    const M = master.n, m0 = master.fov / M, d = master.data;
    let x0 = M, x1 = -1, y0 = M, y1 = -1;
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) if (d[j * M + i] > 0) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j; }
    return { x: (x1 - x0 + 1) * m0, y: (y1 - y0 + 1) * m0 };
  };
  K.psfOf = function (weights, pad) { const n = weights.length; return BL.mr.psf(weights, { pad: Math.max(n, pad || 8 * n) }); };
  K.psfWidthMm = (weights, fovMm, pad) => K.psfOf(weights, pad).fwhm * fovMm / weights.length;

  // resolution target: groups of three bars (width w, gap w), vertical bars (resolved along x) in the top row and horizontal bars (along y) below
  K.BAR_WIDTHS = [3, 2.5, 2, 1.5, 1.25, 1];
  function fillRect(img, N, fov, x0, x1, y0, y1) {                     // exact area coverage; y is up, row 0 is the top
    const p = fov / N;
    const i0 = Math.max(0, Math.floor((x0 + fov / 2) / p)), i1 = Math.min(N - 1, Math.floor((x1 + fov / 2) / p));
    const j0 = Math.max(0, Math.floor((fov / 2 - y1) / p)), j1 = Math.min(N - 1, Math.floor((fov / 2 - y0) / p));
    for (let j = j0; j <= j1; j++) {
      const ya = fov / 2 - (j + 1) * p, yb = ya + p, oy = Math.max(0, Math.min(y1, yb) - Math.max(y0, ya)) / p;
      for (let i = i0; i <= i1; i++) { const xa = i * p - fov / 2, xb = xa + p, ox = Math.max(0, Math.min(x1, xb) - Math.max(x0, xa)) / p; img[j * N + i] += ox * oy; }
    }
  }
  K.barTarget = function (N, fov, widths) {
    const img = new Float32Array(N * N), W = widths || K.BAR_WIDTHS, groups = [], L = 12, pitch = fov * 0.16, scale = fov / 100;
    W.forEach((w0, g) => {
      const w = w0 * scale, cx = (g - (W.length - 1) / 2) * pitch;
      for (const orient of ['x', 'y']) {
        const cy = orient === 'x' ? fov * 0.22 : -fov * 0.22, grp = { w: w, orient: orient, cx: cx, cy: cy, label: w0 };
        for (let b = -2; b <= 2; b += 2) {
          if (orient === 'x') fillRect(img, N, fov, cx + b * w - w / 2, cx + b * w + w / 2, cy - L * scale / 2, cy + L * scale / 2);
          else fillRect(img, N, fov, cx - L * scale / 2, cx + L * scale / 2, cy + b * w - w / 2, cy + b * w + w / 2);
        }
        groups.push(grp);
      }
    });
    return { img: img, groups: groups, N: N, fov: fov };
  };
  function sampleAt(img, N, fov, x, y) {
    const p = fov / N, fi = (x + fov / 2) / p - 0.5, fj = (fov / 2 - y) / p - 0.5, i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j;
    const g = (ii, jj) => (ii < 0 || jj < 0 || ii >= N || jj >= N ? 0 : img[jj * N + ii]);
    return (1 - a) * (1 - b) * g(i, j) + a * (1 - b) * g(i + 1, j) + (1 - a) * b * g(i, j + 1) + a * b * g(i + 1, j + 1);
  }
  K.barModulation = function (img, N, fov, g) {
    const bars = [], gaps = [];
    for (const b of [-2, 0, 2]) bars.push(g.orient === 'x' ? sampleAt(img, N, fov, g.cx + b * g.w, g.cy) : sampleAt(img, N, fov, g.cx, g.cy + b * g.w));
    for (const b of [-1, 1]) gaps.push(g.orient === 'x' ? sampleAt(img, N, fov, g.cx + b * g.w, g.cy) : sampleAt(img, N, fov, g.cx, g.cy + b * g.w));
    const mb = bars.reduce((a, v) => a + v, 0) / 3, mg = gaps.reduce((a, v) => a + v, 0) / 2;
    return (mb - mg) / Math.max(1e-12, mb + mg);
  };
  // the central n x n block of a k-space of M x M points, scaled so that the pixel values of the image are kept
  K.cropKspace = function (kBig, M, n) {
    const re = new Float64Array(n * n), im = new Float64Array(n * n), o = (M >> 1) - (n >> 1), f = (n * n) / (M * M);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { re[j * n + i] = kBig.re[(j + o) * M + i + o] * f; im[j * n + i] = kBig.im[(j + o) * M + i + o] * f; }
    return { re: re, im: im };
  };
  // acquire n x n lines of the object (weights per phase-encode line), zero fill to N x N and transform: returns { acquired (n x n magnitude), filled (N x N magnitude) }
  K.acquireImage = function (kBig, M, n, weights, N) {
    const mr = BL.mr, c = K.cropKspace(kBig, M, n);
    if (weights) for (let j = 0; j < n; j++) { const w = weights[j]; if (w === 1) continue; for (let i = 0; i < n; i++) { c.re[j * n + i] *= w; c.im[j * n + i] *= w; } }
    const a = mr.toImage(c, n, n), out = { acquired: mr.magnitude(a.re, a.im), filled: null, N: N || n };
    if (N && N > n) { const z = mr.zeroFill(c, n, n, N, N), f = mr.toImage(z, N, N); out.filled = mr.magnitude(f.re, f.im); } else out.filled = out.acquired;
    return out;
  };
  // the width of the main lobe of a point-spread function, in lines: the engine's fwhm starts from the highest sample anywhere, which for a
  // regular undersampling is a ghost lobe at the edge of the array, so the search here is limited to the centre
  K.mainWidth = function (p, n) {
    const mag = p.mag, N = mag.length, c = N >> 1, span = Math.max(2, N >> 3);
    let k = c; for (let i = c - span; i <= c + span; i++) if (mag[i] > mag[k]) k = i;
    const half = mag[k] / 2; let a = k, b = k;
    while (a > 0 && mag[a - 1] > half) a--;
    while (b < N - 1 && mag[b + 1] > half) b++;
    const left = a > 0 ? a - 1 + (half - mag[a - 1]) / (mag[a] - mag[a - 1]) : a, right = b < N - 1 ? b + (mag[b] - half) / (mag[b] - mag[b + 1]) : b;
    return (right - left) * (n || N) / N;
  };
  K.psfWidth = (weights, pad) => K.mainWidth(K.psfOf(weights, pad), weights.length);
  // the same object-on-a-grid sampler as the encoding part (this part does not need that file to be loaded)
  K.acquireGrid = function (master, fovX, fovY, nx, ny) {
    const M = master.n, m0 = master.fov / M, px = fovX / nx, py = fovY / ny, out = new Float32Array(nx * ny), half = master.fov / 2, d = master.data;
    const ssx = Math.max(1, Math.min(4, Math.round(px / m0))), ssy = Math.max(1, Math.min(4, Math.round(py / m0)));
    const ax = Math.max(0, Math.ceil((half + fovX / 2) / fovX) - 1), ay = Math.max(0, Math.ceil((half + fovY / 2) / fovY) - 1);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      let s = 0;
      for (let b = 0; b < ssy; b++) {
        const y0 = (j + (b + 0.5) / ssy) * py - fovY / 2;
        for (let a = 0; a < ssx; a++) {
          const x0 = (i + (a + 0.5) / ssx) * px - fovX / 2;
          for (let q = -ay; q <= ay; q++) {
            const y = y0 + q * fovY; if (y < -half || y >= half) continue;
            const r = Math.floor((y + half) / m0) * M;
            for (let p = -ax; p <= ax; p++) { const x = x0 + p * fovX; if (x < -half || x >= half) continue; s += d[r + Math.floor((x + half) / m0)]; }
          }
        }
      }
      out[j * nx + i] = s / (ssx * ssy);
    }
    return out;
  };

  // ================================================================ the page: shared pieces
  const ID = 'mrphys-kspace';
  const MS = {
    step(id, i) { try { if (BL.missions && BL.missions.step) BL.missions.step(id, i); } catch (e) { /* a mission never breaks a page */ } },
    done(id, stars, value, unit, note) { try { if (BL.missions && BL.missions.complete) BL.missions.complete(id, { stars: stars, value: value, unit: unit, note: note }); } catch (e) { /* ignore */ } },
  };
  BL.addMission({ id: 'mrphys-kspace-order', section: 'mrphys', title: 'Fill the centre first', level: 1, preset: 'kspace-order',
    goal: 'In the centric order, find how few of the 128 lines give an image that is 90 percent like the finished one. Race the scan clock: fewer lines is a shorter scan.',
    steps: ['Choose the centric order', 'Bring in lines until the likeness reaches 90 percent', 'Get there with as few lines as you can'],
    hint: 'The centre of k-space holds the overall brightness and contrast. The edges only add detail. Step one line at a time near the end.',
    learn: 'Contrast comes from the centre of k-space, so an order that reaches the centre early gives a usable image sooner. The same fact is used to time a contrast injection.',
    stars: ['90 percent likeness in 32 lines or fewer', 'In 26 lines or fewer', 'In 23 lines or fewer'] });
  BL.addMission({ id: 'mrphys-kspace-grid', section: 'mrphys', title: 'Hit both k-space targets', level: 2, preset: 'kspace-grid',
    goal: 'Set the field of view and the matrix so that the lines of k-space are 6.25 per metre apart and k-space reaches plus or minus 400 per metre from its centre.',
    steps: ['Find the field of view that gives the line spacing', 'Find the matrix that gives the reach', 'Predict a number before it is shown'],
    hint: 'Spacing is 1 / field of view. K-space reaches plus or minus 1 / (2 x pixel size) from its centre, and the pixel size is the field of view divided by the matrix.',
    learn: 'The field of view sets how finely k-space is sampled and the matrix sets how far it reaches: one controls fold-over, the other resolution.',
    stars: ['Line spacing 6.25 per metre', 'Reach of plus or minus 400 per metre as well', 'A well-judged prediction made first'] });
  BL.addMission({ id: 'mrphys-kspace-fourier', section: 'mrphys', title: 'Skip a third of the scan', level: 3, preset: 'kspace-partial',
    goal: 'The image has a smooth phase error of 60 degrees or more. Save as much scan time as you can while keeping the error against the true image small.',
    steps: ['Raise the phase error to at least 60 degrees', 'Save 30 percent of the scan with an error under 5 percent', 'Save 45 percent with an error under 8 percent'],
    hint: 'Conjugate symmetry needs a real image. A phase error breaks it, unless the phase is measured from the symmetric centre and removed first.',
    learn: 'Partial Fourier skips lines on one side of the centre. It works because k-space of a real image is symmetric, and it needs phase correction when the image is not real.',
    stars: ['At least 30 percent saved, error under 5 percent', 'At least 37.5 percent saved, error under 5 percent', 'At least 45 percent saved, error under 8 percent'] });

  let MASTER = null;
  function withMaster(ctx, done) {
    if (MASTER) { done(MASTER); return null; }
    const mr = BL.mr, ph = mr.phantom('head', 8), sig = {}, M = 256, data = new Float32Array(M * M);
    let mx = 0;
    for (const t of mr.tissues(1.5)) { sig[t.key] = mr.se(t, 500, 20); if (sig[t.key] > mx) mx = sig[t.key]; }
    const val = ph.keys.map(k => (sig[k] || 0) / (mx || 1));
    let row = 0;
    return ctx.work(() => { for (let i = 0; i < M; i++) data[row * M + i] = val[ph.labelAt(2 * (i + 0.5) / M - 1, 1 - 2 * (row + 0.5) / M)]; row++; return row >= M; },
      { budget: 8, onDone() { MASTER = { data: data, n: M, fov: ph.fov }; done(MASTER); } });
  }
  const sliderOf = (id, label, min, max, step, value, unit, onChange, o) => BL.ui.slider(Object.assign({ id: id, label: label, min: min, max: max, step: step, value: value, unit: unit, onChange: onChange }, o));
  function chartIn(ctx, wb, id, title, o, panelOpts) {
    const box = h('div', { id: id + '-box' }), c = new BL.Chart(box, Object.assign({ aspect: 0.5, maxH: 300, minH: 190 }, o));
    ctx.own(c); wb.panels.appendChild(BL.ui.panel(title, box, Object.assign({ id: id }, panelOpts)));
    return c;
  }
  const tileOf = (wb, id, label, unit, o) => { const t = BL.ui.tile(Object.assign({ id: ID + '-tile-' + id, label: label, unit: unit || '' }, o)); wb.tiles.appendChild(t); return t; };
  function predictBlock(wb, id, prompt, unit, actual, o, after) {
    const p = BL.ui.predict(Object.assign({ id: ID + '-predict-' + id, prompt: prompt, unit: unit, relative: true, tolerance: 0.05 }, o));
    const btn = BL.ui.button({ id: ID + '-reveal-' + id, label: 'Show the answer', size: 'small', icon: 'eye', onClick: () => { const r = p.reveal(actual()); if (after) after(r); } });
    wb.rail.appendChild(BL.ui.group('Predict first', [p.el, btn]));
    return p;
  }
  const duo = () => h('div', { class: 'mrphys-duo' });
  const toggleButtons = (wb, ctx, st, o) => {
    const ui = BL.ui, status = h('span', { class: 'wb-status' }, h('span', { class: 'lamp', id: ID + '-lamp' }, h('i'), 'Ready')), lamp = status.querySelector('.lamp');
    const play = ui.button({ id: ID + '-play', label: 'Play', icon: 'play', kind: 'primary', onClick: () => o.toggle() });
    wb.toolbar.appendChild(play);
    wb.toolbar.appendChild(ui.button({ id: ID + '-stepline', label: 'One line', icon: 'step', onClick: () => { o.stop(); o.setCount(st.count + 1); } }));
    wb.toolbar.appendChild(ui.button({ id: ID + '-step8', label: 'Eight lines', icon: 'chevrons-right', onClick: () => { o.stop(); o.setCount(st.count + 8); } }));
    wb.toolbar.appendChild(ui.button({ id: ID + '-reset', label: 'Reset', icon: 'reset', kind: 'quiet', onClick: () => { o.stop(); o.setCount(0); } }));
    wb.toolbar.appendChild(h('span', { class: 'sep' })); wb.toolbar.appendChild(status);
    if (ctx.reduced()) play.disabled = true;
    return { play: play, lamp: lamp };
  };

  // ================================================================ set-up 1: the order of filling
  function enterOrder(wb, ctx) {
    const ui = BL.ui, mr = BL.mr, N = 128, MID = 'mrphys-kspace-order';
    const st = { kind: 'sequential', train: false, tau: 60, es: 0.8, TR: 500, count: 0, rate: 40, playing: false };
    const row = duo(); wb.stage.appendChild(row);
    const trail = { order: null };
    const vi = ctx.own(BL.mrphys.imageView(row, { id: ID + '-img', label: 'The image so far', unit: 'a.u.', maxH: 380 }));
    const kv = ctx.own(BL.mrphys.kspaceView(row, { id: ID + '-k', label: 'k-space, with the lines acquired so far and the path of the latest ones', maxH: 380, overlay: (c, s) => drawTrail(c, s) }));
    wb.stage.appendChild(h('p', { class: 'mrphys-cap', id: ID + '-cap' }, ctx.reduced() ? 'Motion is off: use One line or Eight lines, or drag the Share of the lines slider.' : 'Press Play to watch the lines arrive. The bright path in k-space shows where the latest lines were read.'));
    const wc = chartIn(ctx, wb, ID + '-weights', 'Signal weight of each line (1 = no decay)', { aspect: 0.4, maxH: 240 });
    const pc = chartIn(ctx, wb, ID + '-psf', 'Point-spread function along the phase direction', { aspect: 0.4, maxH: 240 });
    const tLines = tileOf(wb, 'lines', 'Lines acquired', ''), tTime = tileOf(wb, 'time', 'Time so far', 's'), tLike = tileOf(wb, 'like', 'Likeness to the ideal image', '%'),
      tCentre = tileOf(wb, 'centre', 'Centre of k-space reached at', 's'), tW = tileOf(wb, 'wcentre', 'Signal weight at the centre of k-space', '%'), tPsf = tileOf(wb, 'psfw', 'Point-spread width, phase direction', 'lines');
    let k = null, final = null, kw = null, order = null, lastTs = 0, carry = 0, curve = null, curveJob = null, FOV = 240;      // FOV is taken from the phantom once it is built
    const ctl = toggleButtons(wb, ctx, st, { toggle: () => toggle(), stop: () => stop(), setCount: v => setCount(v) });
    const kind = ui.seg({ id: ID + '-order', label: 'Order of filling', items: K.ORDERS.map(o => [o, K.ORDER_NAMES[o]]), value: st.kind, onChange: v => { stop(); st.kind = v; if (v === 'centric') MS.step(MID, 0); apply(); } });
    const train = ui.toggle({ id: ID + '-train', label: 'All lines from one train, signal decaying', value: st.train, onChange: v => { st.train = !!v; apply(); } });
    const tau = sliderOf(ID + '-tau', 'Decay time constant', 10, 400, 5, st.tau, 'ms', v => { st.tau = v; apply(); });
    const es = sliderOf(ID + '-es', 'Time between lines in the train', 0.4, 5, 0.1, st.es, 'ms', v => { st.es = v; apply(); });
    const tr = sliderOf(ID + '-tr', 'Repetition time, one line per excitation', 100, 3000, 50, st.TR, 'ms', v => { st.TR = v; show(); });
    const lines = sliderOf(ID + '-lines', 'Share of the lines acquired', 0, 100, 1, 0, '%', v => { stop(); setCount(Math.round(N * v / 100)); });
    const rate = sliderOf(ID + '-rate', 'Speed', 5, 200, 5, st.rate, 'lines per second', v => { st.rate = v; });
    wb.rail.appendChild(ui.group('Order', [kind, train]));
    wb.rail.appendChild(ui.group('Timing', [tau, es, tr]));
    wb.rail.appendChild(ui.group('Playback', [lines, rate]));
    predictBlock(wb, 'centric', 'In the centric order, how many of the 128 lines does it take for the image to reach 90 percent likeness to the finished image?', 'lines', () => { const c = curve || centricCurve(); for (let m = 0; m < c.length; m++) if (c[m] >= 0.9) return m; return N; }, { relative: true, tolerance: 0.2 });
    function centricCurve() { curve = K.likenessCurve(K.lineOrder('centric', N), k, N, N, final0); return curve; }
    function startCurve() {
      const T = K.incremental(k, N, N), ord = K.lineOrder('centric', N), c = new Float64Array(N + 1); let m = 0;
      curveJob = ctx.work(() => { T.add(ord[m]); c[m + 1] = K.correlation(T.mag(), final0); m++; return m >= N; }, { budget: 6, onDone() { curve = c; } });
    }
    let final0 = null;
    function weights() { return st.train ? K.decayWeights(st.kind, N, st.es, st.tau) : new Float64Array(N).fill(1); }
    function drawTrail(c, s) {
      if (!order || st.count < 1) return;
      const lit = BL.css('--lamp') || '#f5b942', from = Math.max(0, st.count - 6);
      c.save(); c.strokeStyle = lit; c.fillStyle = lit; c.lineWidth = 1.5; c.lineJoin = 'round';
      for (let r = from; r < st.count; r++) {
        const j = order[r], back = st.kind === 'zigzag' && (r & 1), x0 = back ? N - 0.5 : 0.5, x1 = back ? 0.5 : N - 0.5, a = s.toScreen(x0, j + 0.5), b = s.toScreen(x1, j + 0.5);
        c.globalAlpha = 0.35 + 0.65 * (r - from + 1) / (st.count - from);
        c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke();
        if (st.kind === 'zigzag' && r > from) { const p = s.toScreen(back ? N - 0.5 : 0.5, order[r - 1] + 0.5); c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(a[0], a[1]); c.stroke(); }
        if (r === st.count - 1) { const d = back ? -1 : 1; c.globalAlpha = 1; c.beginPath(); c.moveTo(b[0], b[1]); c.lineTo(b[0] - d * 8, b[1] - 4); c.lineTo(b[0] - d * 8, b[1] + 4); c.closePath(); c.fill(); }
      }
      c.restore();
    }
    function apply() {
      if (!k) return;
      order = K.lineOrder(st.kind, N);
      const w = weights(); kw = { re: Float64Array.from(k.re), im: Float64Array.from(k.im) };
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { kw.re[j * N + i] *= w[j]; kw.im[j * N + i] *= w[j]; }
      const f = mr.toImage(kw, N, N); final = mr.magnitude(f.re, f.im);
      tau.setDisabled(!st.train); es.setDisabled(!st.train); tr.setDisabled(st.train);
      const wd = [], idx = []; for (let j = 0; j < N; j++) wd.push([j - N / 2, w[j]]);
      wc.set({ x: { label: 'Phase-encode step (0 is the centre of k-space)' }, y: { label: 'Signal weight', min: 0, max: 1.05 }, series: [{ name: K.ORDER_NAMES[st.kind], color: '--s1', pts: wd }], label: 'The signal weight of each phase-encode line.' });
      const p = K.psfOf(w, 8 * N), p0 = K.psfOf(new Float64Array(N).fill(1), 8 * N), a = [], b = [], span = 12, Np = p.mag.length;
      for (let q = Np / 2 - span * 8; q <= Np / 2 + span * 8; q++) { const x = (q - Np / 2) * N / Np; a.push([x, p.mag[q]]); b.push([x, p0.mag[q]]); }
      pc.set({ x: { label: 'Position along the phase direction', unit: 'pixels', min: -span, max: span }, y: { label: 'Magnitude, relative to the peak', min: 0, max: 1.05 }, series: [{ name: K.ORDER_NAMES[st.kind] + (st.train ? ', with decay' : ''), color: '--s1', pts: a }, { name: 'Every line, no decay', color: '--s2', pts: b, dash: [5, 3] }], legendAlways: true, label: 'The point-spread function along the phase direction for the chosen order, beside the ideal one.' });
      const wid = K.mainWidth(p, N), wid0 = K.mainWidth(p0, N);
      tPsf.update({ value: wid, sub: fmt.fix(wid / wid0, 2) + ' x the ideal width of ' + fmt.fix(wid0, 2) + ' lines', state: wid / wid0 > 1.15 ? 'warn' : 'good' });
      tW.update({ value: 100 * w[N >> 1], sub: 'Weight of the line through the centre' });
      const rank = Array.prototype.indexOf.call(order, N >> 1), t = st.train ? rank * st.es : rank * st.TR;
      tCentre.update({ value: st.train ? t : t / 1000, unit: st.train ? 'ms' : 's', sub: 'After ' + (rank + 1) + ' lines' });
      setCount(st.count, true);
    }
    function show() {
      if (!k) return;
      const c = st.count, m = new Uint8Array(N); for (let q = 0; q < c; q++) m[order[q]] = 1;
      const kk = mr.applyMask(kw, N, N, m), im = mr.toImage(kk, N, N), mag = mr.magnitude(im.re, im.im);
      vi.set({ data: mag, nx: N, ny: N, dx: FOV / N, keepWindow: true });
      kv.mask(m); kv.rows(c > 0 ? [order[c - 1]] : []);
      const lk = c ? K.correlation(mag, final0) : 0;
      tLines.update({ value: c + ' of ' + N, sub: K.ORDER_NAMES[st.kind] });
      const ms = st.train ? Math.max(0, c - 1) * st.es : c * st.TR;
      tTime.update({ value: st.train ? ms : ms / 1000, unit: st.train ? 'ms' : 's', sub: st.train ? 'One excitation, a line every ' + fmt.sig(st.es, 2) + ' ms' : 'One excitation for every line' });
      tLike.update({ value: 100 * lk, sub: 'Correlation with the image from every line, no decay', state: lk >= 0.9 ? 'good' : '' });
      return { c: c, lk: lk };
    }
    function setCount(v, quiet) {
      st.count = Math.max(0, Math.min(N, Math.round(v))); lines.set(Math.round(100 * st.count / N), false);
      const r = show(); if (st.count >= N) stop();
      if (!quiet && r && st.count > 0 && r.lk >= 0.9) {
        MS.step(MID, 1);
        if (st.count <= 32) MS.done(MID, st.count <= 23 ? 3 : st.count <= 26 ? 2 : 1, st.count, 'lines');
      }
    }
    function stop() { st.playing = false; lastTs = 0; ctl.play.setLabel('Play'); ctl.lamp.classList.remove('on'); }
    function toggle() {
      if (st.playing) { stop(); return; }
      if (st.count >= N) setCount(0);
      st.playing = true; ctl.play.setLabel('Pause'); ctl.lamp.classList.add('on'); lastTs = 0; carry = 0; tick();
    }
    function tick() {
      ctx.frame(ts => {
        if (!st.playing) return;
        if (lastTs) { carry += (ts - lastTs) / 1000 * st.rate; const whole = Math.floor(carry); if (whole > 0) { carry -= whole; setCount(st.count + whole); } }
        lastTs = ts; if (st.playing) tick();
      });
    }
    withMaster(ctx, m => {
      FOV = m.fov; const img = K.acquireGrid(m, FOV, FOV, N, N); k = mr.toKspace(img, N, N); const f = mr.toImage(k, N, N); final0 = mr.magnitude(f.re, f.im);
      kv.set(k, N, N); kv.cols(false); vi.set({ data: final0, nx: N, ny: N, dx: FOV / N }); apply();
      let mx = 0; for (let i = 0; i < final0.length; i++) if (final0[i] > mx) mx = final0[i]; vi.setWindow(0, mx); show(); startCurve();
    });
  }

  // ================================================================ set-up 2: the grid
  function drawGrid(c, s, st, g) {
    const dim = BL.css('--screen-dim') || '#8a97a8', lit = BL.css('--lamp') || '#f5b942', ink = BL.css('--screen-ink') || '#dfe7f3', n = st.n, cx = n / 2;
    c.save(); c.lineWidth = 1.5;
    const a = s.toScreen(cx + 0.5, 0.5), b = s.toScreen(cx + 1.5, 0.5);
    c.strokeStyle = lit; c.beginPath(); c.moveTo(a[0], a[1] - 6); c.lineTo(a[0], a[1] + 6); c.moveTo(b[0], b[1] - 6); c.lineTo(b[0], b[1] + 6); c.stroke();
    s.text('spacing 1 / FOV = ' + fmt.sig(g.dk, 3) + ' per m', Math.min(s.w - 8, b[0] + 8), a[1] + 14, { size: 12, color: lit });
    const m = s.toScreen(cx, cx), e = s.toScreen(n - 0.5, cx);
    s.arrow(m[0], m[1], e[0], e[1], { color: ink, width: 1.5, head: 7 });
    s.text('reach +/- 1 / (2 x pixel) = ' + fmt.sig(g.kmax, 3) + ' per m', (m[0] + e[0]) / 2, m[1] - 8, { size: 12, align: 'center', color: ink });
    c.restore();
  }
  function enterGrid(wb, ctx) {
    const ui = BL.ui, mr = BL.mr, MID = 'mrphys-kspace-grid';
    const st = { fov: 240, n: 64, R: 1 }, g = { dk: 0, kmax: 0 };
    const row = duo(); wb.stage.appendChild(row);
    const vi = ctx.own(BL.mrphys.imageView(row, { id: ID + '-gridimg', label: 'The image on this grid', unit: 'a.u.', maxH: 380 }));
    const kv = ctx.own(BL.mrphys.kspaceView(row, { id: ID + '-gridk', label: 'k-space on this grid', maxH: 380, overlay: (c, s) => drawGrid(c, s, st, g) }));
    const cap = h('p', { class: 'mrphys-cap', id: ID + '-cap' }, 'Make the field of view smaller than the head and it folds back into the picture.'); wb.stage.appendChild(cap);
    wb.panels.appendChild(ui.panel('The relations', h('ul', { class: 'mrphys-rel', id: ID + '-relations' }, h('li', null, 'Spacing between lines of k-space = 1 / field of view.'), h('li', null, 'Pixel size = field of view / matrix.'), h('li', null, 'K-space reaches plus or minus 1 / (2 x pixel size) = matrix / (2 x field of view) from its centre; its full width is 1 / pixel size.'), h('li', null, 'Keeping every Rth line moves the lines R times further apart, so the field of view of the data is the field of view / R.')), { id: ID + '-relpanel' }));
    const tDk = tileOf(wb, 'dk', 'Line spacing in k-space, 1 / field of view', 'per m'), tKm = tileOf(wb, 'kmax', 'Reach of k-space from the centre, 1 / (2 x pixel)', 'per m'), tPix = tileOf(wb, 'pix', 'Pixel size', 'mm'),
      tEff = tileOf(wb, 'eff', 'Field of view of the acquired lines', 'mm'), tLines = tileOf(wb, 'lines', 'Lines acquired', ''), tFold = tileOf(wb, 'fold', 'Fold-over', '');
    const fov = sliderOf(ID + '-fov', 'Field of view', 80, 400, 5, st.fov, 'mm', v => { st.fov = v; update(); });
    const mat = ui.seg({ id: ID + '-n', label: 'Matrix (lines in each direction)', items: [[32, '32'], [64, '64'], [128, '128']], value: st.n, onChange: v => { st.n = +v; update(); } });
    const rr = ui.seg({ id: ID + '-r', label: 'Keep every Rth phase-encode line', items: [[1, '1'], [2, '2'], [3, '3'], [4, '4']], value: st.R, onChange: v => { st.R = +v; update(); } });
    wb.rail.appendChild(ui.group('Grid', [fov, mat])); wb.rail.appendChild(ui.group('Skipped lines', [rr]));
    const SC = { n: 256, fov: 200 };
    const pred = predictBlock(wb, 'kmax', 'A 256-sample line covers a field of view of ' + SC.fov + ' mm. How far does k-space reach from its centre (plus or minus), in cycles per metre?', 'per m', () => 1000 * K.gridRelations({ nx: SC.n, fovX: SC.fov }).kmaxX, null,
      r => { if (r && r.level === 'good') { predicted = true; MS.step(MID, 2); update(); } });
    let master = null, predicted = false, ext = null;
    function update(initial) {
      if (!master) return;
      const n = st.n, rel = K.gridRelations({ nx: n, fovX: st.fov }), img = K.acquireGrid(master, st.fov, st.fov, n, n), k = mr.toKspace(img, n, n), m = mr.lineMask(n, { R: st.R }), kk = mr.applyMask(k, n, n, m), im = mr.toImage(kk, n, n);
      g.dk = 1000 * rel.dkx; g.kmax = 1000 * rel.kmaxX;
      vi.set({ data: mr.magnitude(im.re, im.im), nx: n, ny: n, dx: st.fov / n, keepWindow: false }); kv.set(k, n, n); kv.cols(false); kv.mask(m); kv.rows([]);
      let lines = 0; for (let j = 0; j < n; j++) lines += m[j];
      const eff = st.fov / st.R, fold = Math.max(0, ext.x - st.fov, ext.y - eff);
      tDk.update({ value: g.dk, sub: 'Between neighbouring lines' }); tKm.update({ value: g.kmax, sub: 'Plus or minus this; full width ' + fmt.sig(2 * g.kmax, 3) + ' per m' }); tPix.update({ value: rel.pixX, sub: st.fov + ' mm / ' + n });
      tEff.update({ value: eff, sub: st.R > 1 ? 'Field of view / ' + st.R + ': the lines are ' + st.R + ' times further apart' : 'All lines kept' }); tLines.update({ value: lines + ' of ' + n });
      tFold.update({ value: fold > 0 ? 'Yes' : 'None', sub: fold > 0 ? 'About ' + fmt.fix(fold, 0) + ' mm of the head folds back' : 'The head fits in the field of view', state: fold > 0 ? 'bad' : 'good' });
      if (!initial) {
        const okF = Math.abs(1000 / st.fov - 6.25) <= 0.05, okK = okF && Math.abs(g.kmax - 400) <= 8 && st.R === 1;
        if (okF) MS.step(MID, 0); if (okK) MS.step(MID, 1);
        if (okF) MS.done(MID, okK ? (predicted ? 3 : 2) : 1, st.fov, 'mm');
      }
    }
    withMaster(ctx, m => { master = m; ext = K.objectExtent(m); cap.textContent = 'The head is about ' + fmt.fix(ext.x, 0) + ' mm wide and ' + fmt.fix(ext.y, 0) + ' mm tall. Make the field of view smaller than that and it folds back into the picture.'; update(true); });
  }

  // ================================================================ set-up 3: partial Fourier
  function enterPartial(wb, ctx) {
    const ui = BL.ui, mr = BL.mr, N = 128, MID = 'mrphys-kspace-fourier';
    const st = { frac: 0.625, method: 'zero', phase: 60 };
    const row = duo(); wb.stage.appendChild(row);
    const vi = ctx.own(BL.mrphys.imageView(row, { id: ID + '-pimg', label: 'The reconstructed image', unit: 'a.u.', maxH: 340 }));
    const ve = ctx.own(BL.mrphys.imageView(row, { id: ID + '-perr', label: 'Four times the difference from the true image', unit: 'a.u.', maxH: 340 }));
    const kv = ctx.own(BL.mrphys.kspaceView(row, { id: ID + '-pk', label: 'k-space as acquired', maxH: 340 }));
    wb.stage.appendChild(h('p', { class: 'mrphys-cap', id: ID + '-cap' }, 'Lines are acquired from the most negative step up to a chosen fraction of all lines; the rest are missing.'));
    const pc = chartIn(ctx, wb, ID + '-ppsf', 'Point-spread function of the acquired lines alone', { aspect: 0.4, maxH: 240 });
    const tLines = tileOf(wb, 'lines', 'Lines acquired', ''), tSave = tileOf(wb, 'saved', 'Scan time saved', '%'), tErr = tileOf(wb, 'err', 'Error against the true image (rms)', '%'),
      tW = tileOf(wb, 'wide', 'Point-spread width, zero filling alone', 'x full'), tSym = tileOf(wb, 'sym', 'Lines beyond the centre', '');
    const frac = sliderOf(ID + '-frac', 'Fraction of the lines acquired', 0.525, 1, 0.025, st.frac, '', v => { st.frac = v; update(); }, { decimals: 3, hint: 'The lowest value keeps the centre line, which every reconstruction needs.' });
    const method = ui.seg({ id: ID + '-method', label: 'Reconstruction', items: [['zero', 'Zero fill'], ['conjugate', 'Conjugate symmetry'], ['homodyne', 'Homodyne']], value: st.method, onChange: v => { st.method = v; update(); } });
    const phase = sliderOf(ID + '-phase', 'Smooth phase error across the image', 0, 120, 5, st.phase, 'degrees', v => { st.phase = v; kcache = null; update(); });
    wb.rail.appendChild(ui.group('Acquisition', [frac, phase])); wb.rail.appendChild(ui.group('Reconstruction', [method]));
    predictBlock(wb, 'widen', 'Only 62.5 percent of the phase-encode lines are acquired, and the gaps are filled with zeros. By what factor does the point-spread function widen along the phase direction?', 'x', () => K.psfWidth(K.pattern('partial', 64, { frac: 0.625 })) / K.psfWidth(K.pattern('full', 64)));
    let master = null, img = null, kcache = null;
    function update(initial) {
      if (!master) return;
      if (!img) img = K.acquireGrid(master, master.fov, master.fov, N, N);
      if (!kcache) {
        const phi = K.phaseMap(N, N, st.phase), re = new Float64Array(N * N), im = new Float64Array(N * N);
        for (let i = 0; i < N * N; i++) { re[i] = img[i] * Math.cos(phi[i]); im[i] = img[i] * Math.sin(phi[i]); }
        kcache = mr.toKspace(re, N, N, im);
      }
      const mask = K.partialMask(N, st.frac), out = K.partialRecon(kcache, N, N, mask, st.method), err = new Float32Array(N * N);
      for (let i = 0; i < err.length; i++) err[i] = 4 * Math.abs(out[i] - img[i]);
      let mx = 0; for (let i = 0; i < img.length; i++) if (img[i] > mx) mx = img[i];
      vi.set({ data: out, nx: N, ny: N, dx: master.fov / N, keepWindow: true }); vi.setWindow(0, mx); ve.set({ data: err, nx: N, ny: N, dx: master.fov / N, keepWindow: true }); ve.setWindow(0, mx);
      kv.set(kcache, N, N); kv.cols(false); kv.mask(mask); kv.rows([]);
      let lines = 0; for (let j = 0; j < N; j++) lines += mask[j];
      const e = K.rmsError(out, img), saved = 1 - lines / N, w = K.pattern('partial', 64, { frac: st.frac }), w0 = K.pattern('full', 64), p = K.psfOf(w), p0 = K.psfOf(w0), a = [], b = [], Np = p.mag.length;
      for (let q = Np / 2 - 80; q <= Np / 2 + 80; q++) { const x = (q - Np / 2) * 64 / Np; a.push([x, p.mag[q]]); b.push([x, p0.mag[q]]); }
      pc.set({ x: { label: 'Position along the phase direction', unit: 'pixels', min: -10, max: 10 }, y: { label: 'Magnitude, relative to the peak', min: 0, max: 1.05 }, series: [{ name: 'Lines acquired, gaps zero', color: '--s1', pts: a }, { name: 'Every line', color: '--s2', pts: b, dash: [5, 3] }], legendAlways: true, label: 'The point-spread function along the phase direction for the lines acquired, beside the full one.' });
      tLines.update({ value: lines + ' of ' + N }); tSave.update({ value: 100 * saved }); tErr.update({ value: 100 * e, sub: st.method === 'conjugate' ? 'Assumes a real image' : st.method === 'homodyne' ? 'Phase measured from the symmetric centre' : 'Magnitude of the zero-filled data', state: e < 0.05 ? 'good' : e < 0.15 ? 'warn' : 'bad' });
      tW.update({ value: K.mainWidth(p, 64) / K.mainWidth(p0, 64), sub: 'Main lobe, about 1 / fraction' }); tSym.update({ value: Math.max(0, lines - (N >> 1) - 1), sub: 'Lines that have a partner on the other side' });
      if (!initial) {
        const okP = st.phase >= 60;
        if (okP) MS.step(MID, 0); if (okP && saved >= 0.3 && e < 0.05) MS.step(MID, 1); if (okP && saved >= 0.45 && e < 0.08) MS.step(MID, 2);
        if (okP && saved >= 0.3 && e < 0.05) MS.done(MID, saved >= 0.45 && e < 0.08 ? 3 : saved >= 0.375 ? 2 : 1, 100 * saved, 'percent saved');
        else if (okP && saved >= 0.45 && e < 0.08) MS.done(MID, 3, 100 * saved, 'percent saved');
      }
    }
    withMaster(ctx, m => { master = m; update(true); });
  }

  // ================================================================ set-up 4: zero filling and the point-spread function
  function enterResolution(wb, ctx) {
    const ui = BL.ui, mr = BL.mr, FOV = 100, M = 256;
    const st = { n: 32, f: 4, pat: 'full', frac: 0.5, R: 2 };
    const row = duo(); wb.stage.appendChild(row);
    const va = ctx.own(BL.mrphys.imageView(row, { id: ID + '-acq', label: 'The acquired pixels', unit: 'a.u.', maxH: 360 }));
    const vz = ctx.own(BL.mrphys.imageView(row, { id: ID + '-zf', label: 'The same data, zero filled', unit: 'a.u.', maxH: 360 }));
    wb.stage.appendChild(h('p', { class: 'mrphys-cap', id: ID + '-cap' }, 'Test bars over a 100 mm field of view: vertical bars in the top row, horizontal bars below, from 3 mm down to 1 mm wide. Zero filling makes the picture smoother, not sharper.'));
    const pc = chartIn(ctx, wb, ID + '-pc', 'Point-spread function along the phase direction', { aspect: 0.4, maxH: 260 });
    const tW = tileOf(wb, 'psfmm', 'Point-spread width, phase direction', 'mm'), tPa = tileOf(wb, 'pixa', 'Pixel size as acquired', 'mm'), tPz = tileOf(wb, 'pixz', 'Pixel size after zero filling', 'mm'),
      tKeep = tileOf(wb, 'kept', 'Peak signal, share of the full scan', '%'), tY = tileOf(wb, 'resy', 'Narrowest bar group resolved, phase direction', 'mm'), tX = tileOf(wb, 'resx', 'Narrowest bar group resolved, read direction', 'mm');
    const mat = ui.seg({ id: ID + '-an', label: 'Matrix acquired', items: [[16, '16'], [32, '32'], [64, '64'], [128, '128']], value: st.n, onChange: v => { st.n = +v; fixFactor(); update(); } });
    const fac = ui.seg({ id: ID + '-zff', label: 'Zero filling factor', items: [[1, '1'], [2, '2'], [4, '4'], [8, '8']], value: st.f, onChange: v => { st.f = +v; fixFactor(); update(); } });
    const pat = ui.select({ id: ID + '-pattern', label: 'Sampling pattern', items: ['full', 'centre', 'edges', 'regular', 'partial'].map(p => [p, K.PATTERN_NAMES[p]]), value: st.pat, onChange: v => { st.pat = v; update(); } });
    const frac = sliderOf(ID + '-share', 'Share of the lines (centre, edges, partial)', 0.1, 1, 0.025, st.frac, '', v => { st.frac = v; update(); }, { decimals: 3, live: false });
    const rr = ui.seg({ id: ID + '-reg', label: 'Every Rth line (regular)', items: [[2, '2'], [3, '3'], [4, '4']], value: st.R, onChange: v => { st.R = +v; update(); } });
    wb.rail.appendChild(ui.group('Acquisition', [mat, fac])); wb.rail.appendChild(ui.group('Which lines', [pat, frac, rr]));
    predictBlock(wb, 'psf', 'Every one of 64 lines is acquired over a field of view of 200 mm. What is the width of the point-spread function at half height, in mm?', 'mm', () => K.psfWidthMm(K.pattern('full', 64), 200));
    function fixFactor() { let f = st.f; while (st.n * f > M && f > 1) f /= 2; if (f !== st.f) { st.f = f; fac.set(f, false); } }
    let kb = null, target = null;
    function update() {
      if (!kb) return;
      const n = st.n, Nn = n * st.f, w = K.pattern(st.pat, n, { frac: st.frac, R: st.R }), r = K.acquireImage(kb, M, n, w, Nn);
      let mx = 0; for (let i = 0; i < r.filled.length; i++) if (r.filled[i] > mx) mx = r.filled[i];
      va.set({ data: r.acquired, nx: n, ny: n, dx: FOV / n, keepWindow: true }); va.setWindow(0, 1.1); vz.set({ data: r.filled, nx: Nn, ny: Nn, dx: FOV / Nn, keepWindow: true }); vz.setWindow(0, 1.1);
      const p = K.psfOf(w, Math.max(8 * n, 256)), p0 = K.psfOf(new Float64Array(n).fill(1), Math.max(8 * n, 256)), Np = p.mag.length, a = [], b = [], span = Math.min(n / 2, 12);
      for (let q = Math.floor(Np / 2 - span * Np / n); q <= Np / 2 + span * Np / n; q++) { const x = (q - Np / 2) * FOV / Np; a.push([x, p.mag[q]]); b.push([x, p0.mag[q]]); }
      pc.set({ x: { label: 'Position along the phase direction', unit: 'mm', min: -span * FOV / n, max: span * FOV / n }, y: { label: 'Magnitude, relative to the peak', min: 0, max: 1.05 }, series: [{ name: K.PATTERN_NAMES[st.pat], color: '--s1', pts: a }, { name: 'Every line', color: '--s2', pts: b, dash: [5, 3] }], legendAlways: true, label: 'The point-spread function along the phase direction for the chosen lines, beside the full one.' });
      const fine = Nn >= Math.min(M, 4 * n) ? r : K.acquireImage(kb, M, n, w, Math.min(M, 4 * n)), Nf = fine.N;     // the bars are judged on a fine grid, so that the pixel grid does not hide what the data hold
      const narrow = o => { let best = null; for (const g of target.groups) { if (g.orient !== o) continue; if (K.barModulation(fine.filled, Nf, FOV, g) >= 0.2) best = g.label; else break; } return best; };
      const ry = narrow('y'), rx = narrow('x'), width = K.mainWidth(p, n) * FOV / n;
      tW.update({ value: width, sub: fmt.fix(width / (FOV / n), 2) + ' acquired pixels' }); tPa.update({ value: FOV / n }); tPz.update({ value: FOV / Nn, sub: st.f > 1 ? 'Finer grid, same data' : 'No zero filling' });
      tKeep.update({ value: 100 * p.peak, sub: 'Sum of the line weights / lines' });
      tY.update({ value: ry === null ? 'None' : ry, sub: 'Modulation of at least 20 percent, judged on a fine grid' }); tX.update({ value: rx === null ? 'None' : rx, sub: 'Modulation of at least 20 percent, judged on a fine grid' });
      frac.setDisabled(st.pat !== 'centre' && st.pat !== 'edges' && st.pat !== 'partial'); rr.group.querySelectorAll('button').forEach(b => { b.disabled = st.pat !== 'regular'; });
    }
    ctx.frame(() => { target = K.barTarget(M, FOV); kb = mr.toKspace(target.img, M, M); update(); });
  }

  // ================================================================ the part
  (BL.MRPARTS = BL.MRPARTS || []).push({
    id: 'kspace', order: 4, title: 'k-space', tab: 'k-space',
    blurb: 'The order k-space is filled in, the grid relations that tie field of view and matrix to its spacing and reach, partial Fourier, and what zero filling does and does not do.',
    purpose: 'Every point of k-space is one spatial frequency of the image. Watch lines arrive in different orders, tie the grid of k-space to the field of view and the matrix, skip half of it and put it back, and see what each sampling pattern does to the point-spread function.',
    limits: 'The object is a head-slice phantom with typical tissue values, sampled into pixels before it is transformed, so fold-over is the image-domain repeat and the point-spread functions are the transforms of the line weights. The decay in a train is one time constant for every tissue, and the echo-planar path is drawn without the timing errors that cause its ghosts. Partial Fourier uses a smooth, made-up phase error. This page leaves out noise, motion and coils. A teaching tool, not clinical advice.',
    about() {
      return [h('p', null, 'Three grid facts do most of the work. The spacing between lines of k-space is 1 / field of view. K-space reaches plus or minus 1 / (2 x pixel size) from its centre (its full width is 1 / pixel size), and the pixel size is the field of view divided by the number of points. The image is the inverse Fourier transform of k-space, so every effect of what was sampled shows up as a convolution with the point-spread function of the sampling pattern.'),
        h('p', null, 'The existing page ', h('a', { href: '#imaging-kspace' }, 'k-space, aliasing, ringing and ghosts'), ' removes the centre or the edges, skips lines, adds a spike and a motion ghost. This part adds the order of filling, the grid relations, partial Fourier, zero filling and the point-spread function of each pattern.'),
        h('p', null, 'Zero filling pads k-space with zeros before the transform. The pixels get smaller and the picture looks smoother, but the data are the same, so the point-spread function in millimetres, and the smallest bar pattern that can be told apart, do not change.')];
    },
    presets: [{ id: 'kspace-order', title: 'Order of filling', hint: 'Sequential, centric and echo-planar zig-zag, with the image forming' }, { id: 'kspace-grid', title: 'Grid: field of view and matrix', hint: 'Line spacing, reach and fold-over' },
      { id: 'kspace-partial', title: 'Partial Fourier', hint: 'Skip lines on one side and put them back by symmetry' }, { id: 'kspace-resolution', title: 'Zero filling and point-spread function', hint: 'True resolution against a finer grid' }],
    enter(wb, presetId, ctx) {
      const id = presetId || 'kspace-order';
      if (id === 'kspace-grid') enterGrid(wb, ctx); else if (id === 'kspace-partial') enterPartial(wb, ctx); else if (id === 'kspace-resolution') enterResolution(wb, ctx); else enterOrder(wb, ctx);
      return function leave() { /* helpers handed to ctx.own are destroyed by the shell */ };
    },
  });
  BL.addStyle('mrphys-kspace', '.mrphys-rel{margin:0;padding-left:18px;font-size:var(--t-s,13px);color:var(--ink-2)}.mrphys-duo{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:var(--sp-2,8px);padding:var(--sp-2,8px)}' +
    '.mrphys-cap{margin:0;padding:0 var(--sp-3,12px) var(--sp-3,12px);color:var(--screen-dim);font-size:var(--t-xs,12px)}');
})();
