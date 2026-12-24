// Tests of MR physics lab parts 3 and 4 (src/mods/mrphys_encoding.js, src/mods/mrphys_kspace.js): the pure functions under BL.mr.encoding and
// BL.mr.kspace against results that can be stated, then every set-up route, its controls (by id), predictions and missions.
//   node tools/t_mrphys_p2.mjs
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/mrphys.js', 'mods/mrphys_bloch.js', 'mods/mrphys_encoding.js', 'mods/mrphys_kspace.js'], quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, mr = BL.mr, E = mr.encoding, K = mr.kspace, $ = s => app.$(s);
let pass = 0, fail = 0;
const check = (ok, what, detail) => { if (ok) pass++; else fail++; console.log((ok ? 'ok    ' : 'FAIL  ') + what + (detail !== undefined && detail !== '' ? '  [' + detail + ']' : '')); };
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const rel = (a, b) => Math.abs(a - b) / Math.abs(b);
const num = s => parseFloat(String(app.text(s)).replace(/[^0-9eE.+-]/g, ''));
const f3 = x => (+x).toPrecision(4);
const noNewErrors = (fn, what) => { const a = app.errors.length, c = app.consoleErrors.length; fn(); const ok = app.errors.length === a && app.consoleErrors.length === c; check(ok, what, ok ? '' : app.errors.slice(a).map(x => String(x.error && x.error.stack || x.error)).concat(app.consoleErrors.slice(c)).join(' | ').slice(0, 400)); };
const GB = mr.GAMMA_BAR;

check(BL.mrphys.problems().length === 0, 'BL.mrphys.problems() is empty with parts 3 and 4 registered', BL.mrphys.problems().join(' | '));
check(BL.mrphys.part('encoding').presets.length === 4 && BL.mrphys.part('kspace').presets.length === 4 && BL.mrphys.part('encoding').order === 3 && BL.mrphys.part('kspace').order === 4, 'two parts, order 3 and 4, four set-ups each');

// ================================================================ part 3: slice selection
console.log('--- slice selection');
check(near(E.sliceThickness(1000, 10), 2.35, 0.005) && near(E.sliceThickness(1000, 10), 1000 / (GB * 10), 1e-12), 'a 1 kHz pulse in 10 mT/m cuts 2.35 mm', f3(E.sliceThickness(1000, 10)) + ' mm');
check(near(E.sliceOffset(500, 10), 500 / (GB * 10), 1e-12) && near(E.sliceFrequency(E.sliceOffset(500, 10), 10), 500, 1e-9) && near(E.gradientForSlice(3, 1000), 1000 / (GB * 3), 1e-12) && near(E.rfBandwidth(3, 7.83), GB * 7.83 * 3, 1e-9), 'offset, frequency, bandwidth and gradient relations are mutual inverses');
{
  const o = { zmax: 30, nz: 1024, lobes: 2 }, G = 10, dur = 4, rows = [];
  for (const kind of ['sinc', 'hann', 'gauss', 'rect']) {
    const ft = E.sliceProfileFT(kind, dur, G, o).fwhmMm, nominal = E.sliceThickness(E.rfBandwidthOf(kind, dur, 2), G);
    const lo = E.sliceProfileBloch(kind, dur, G, 2, Object.assign({ steps: 128 }, o)).fwhmMm, hi = E.sliceProfileBloch(kind, dur, G, 90, Object.assign({ steps: 128 }, o)).fwhmMm;
    rows.push(kind + ': envelope transform ' + f3(ft) + ' mm, nominal ' + f3(nominal) + ' mm, Bloch 2 deg ' + f3(lo) + ' mm (' + (100 * (lo - ft) / ft).toFixed(2) + ' %), Bloch 90 deg ' + f3(hi) + ' mm (' + (100 * (hi - ft) / ft).toFixed(1) + ' %)');
    check(rel(lo, ft) < 0.005, kind + ': the width from the envelope transform agrees with the Bloch simulation at a 2 degree flip within 0.5 %', (100 * (lo - ft) / ft).toFixed(3) + ' %');
    check(rel(ft, nominal) < (kind === 'rect' ? 0.06 : 0.06), kind + ': the profile width is within 6 % of the thickness from the stated bandwidth', (100 * (ft - nominal) / nominal).toFixed(2) + ' %');
    check(hi > ft, kind + ': at 90 degrees the Bloch profile is wider than the small-flip estimate (saturation)', (100 * (hi - ft) / ft).toFixed(1) + ' %');
  }
  for (const r of rows) console.log('      ' + r);
  const gb = E.rfBandwidthOf('gauss', dur), ana = 1000 * 2 * Math.sqrt(2 * Math.LN2) / (2 * Math.PI * (dur / 6));
  check(near(gb, ana, 1e-6), 'Gaussian pulse: bandwidth = 2.355 / (2 pi sigma), sigma = duration / 6', f3(gb) + ' Hz');
  check(near(E.rfBandwidthOf('sinc', 4, 2), 1000, 1e-9) && near(E.rfBandwidthOf('sinc', 2, 2), 2000, 1e-9), 'sinc pulse with 2 lobes each side: bandwidth = 2 x lobes / duration');
}
{
  const o = { zmax: 40, nz: 1024, lobes: 2 }, G = 10, dur = 4, df = 500, zc = E.sliceOffset(df, G);
  const b = E.sliceProfileBloch('sinc', dur, G, 10, Object.assign({ offsetHz: df }, o));
  let s0 = 0, s1 = 0; for (let j = 0; j < b.z.length; j++) { s0 += b.mag[j] * b.mag[j]; s1 += b.mag[j] * b.mag[j] * b.z[j]; }
  check(near(s1 / s0, zc, 0.05), 'a pulse offset by 500 Hz in 10 mT/m moves the Bloch slice by offset / (gamma x gradient)', f3(s1 / s0) + ' mm against ' + f3(zc) + ' mm');
}
{
  const o = { zmax: 100, nz: 2048, lobes: 2 }, nets = [0, 0.4, 0.8, 1, 1.2, 1.6, 2].map(f => E.sliceProfileBloch('sinc', 4, 10, 2, Object.assign({ rephase: f }, o)).net);
  const sim = nets.map(v => v / nets[3]), ana = [0, 0.4, 0.8, 1, 1.2, 1.6, 2].map(f => Math.abs(E.rephaseSignal('sinc', f, 2)));
  const dev = Math.max.apply(null, sim.map((v, i) => Math.abs(v - ana[i])));
  check(dev < 0.04 && near(ana[3], 1, 1e-12), 'the signal after a rephasing lobe follows the pulse envelope read at 1 - area / 2 (Bloch against analytic)', 'largest difference ' + dev.toFixed(4));
  const c1 = E.sliceProfileBloch('sinc', 4, 10, 10, { zmax: 40, rephase: 1 }).coherence, c0 = E.sliceProfileBloch('sinc', 4, 10, 10, { zmax: 40, rephase: 0 }).coherence;
  check(c1 > 0.9 && c0 < 0.1, 'phase coherence across the slice: above 0.9 with the half-area lobe, below 0.1 without it', f3(c1) + ' and ' + f3(c0));
}
{
  const cmp = E.profileCompare('sinc', 4, 10, [2, 90], { zmax: 30, nz: 1024 });
  check(cmp.length === 2 && Math.abs(cmp[0].diffPct) < 0.5 && cmp[1].diffPct > 1, 'profileCompare reports the difference at 2 and 90 degrees', cmp.map(c => c.flip + ' deg: ' + c.diffPct.toFixed(2) + ' %').join(', '));
}

// ================================================================ part 3: read direction
console.log('--- frequency encoding');
{
  const bw = 32000, G = 3.1, fov = E.readFOV(bw, G);
  check(near(fov, bw / (GB * G), 1e-9) && near(E.readFOV(32000, 4), 187.9, 0.1) && near(E.readGradient(bw, fov), G, 1e-12), 'field of view = bandwidth / (gamma x gradient)', f3(fov) + ' mm');
  check(near(E.bandwidthPerPixel(bw, 128), 250, 1e-9) && near(E.readoutTime(bw, 128), 4, 1e-9), 'bandwidth per pixel and read-out time');
  for (const B0 of [1.5, 3]) {
    const n = 256, bpp = E.bandwidthPerPixel(bw, n), px = E.fatShiftPixels(B0, bpp), mm = E.fatShiftMm(B0, G), dx = fov / n;
    check(near(px, mr.fatWaterHz(B0) / bpp, 1e-12) && near(px * dx, mm, 1e-9), 'fat shift in pixels = fat-water frequency / bandwidth per pixel, and pixels x pixel size = shift in mm, at ' + B0 + ' T', f3(px) + ' pixels, ' + f3(mm) + ' mm');
  }
  // the exact signal of a slab, reconstructed
  const n = 256, G2 = E.readGradient(bw, 240), o = { G: G2, bw: bw, n: n }, segs = [{ x0: -40, x1: 40, rho: 1, df: 0 }], R = E.readRecon(E.readSignal(segs, o), o);
  const mid = R.mag[n / 2], out = R.mag[n / 2 + Math.round(70 / R.dx)], ie = Math.floor(40 / R.dx), edge = (R.mag[n / 2 + ie] + R.mag[n / 2 + ie + 1]) / 2;
  check(near(R.fov, 240, 1e-9) && near(mid, 1, 0.03) && out < 0.05 && edge > 0.35 && edge < 0.65, 'a slab inside the field of view comes back at its density, zero outside, about half at the edge', 'centre ' + f3(mid) + ', outside ' + f3(out) + ', edge ' + f3(edge));
  const wrapped = E.readRecon(E.readSignal([{ x0: -40 + 240, x1: 40 + 240, rho: 1, df: 0 }], o), o);
  let dm = 0; for (let m = 0; m < n; m++) dm = Math.max(dm, Math.abs(wrapped.mag[m] - R.mag[m]));
  check(dm < 1e-9, 'an object one field of view away gives the same signal samples: it folds onto the original', 'largest difference ' + dm.toExponential(1));
  const hz = mr.fatWaterHz(3), fatSeg = [{ x0: 0, x1: 20, rho: 1, df: -hz }], Rf = E.readRecon(E.readSignal(fatSeg, o), o);
  const want = E.fatShiftMm(3, G2), cross = (from, to, step) => { for (let m = from; m !== to; m += step) if (Rf.mag[m] >= 0.5 && Rf.mag[m - step] < 0.5) return Rf.x[m - step] + (0.5 - Rf.mag[m - step]) / (Rf.mag[m] - Rf.mag[m - step]) * (Rf.x[m] - Rf.x[m - step]); return NaN; };
  const leftEdge = cross(n / 2 - 80, n / 2 + 80, 1), rightEdge = cross(n / 2 + 80, n / 2 - 80, -1), shiftMm = ((0 - leftEdge) + (20 - rightEdge)) / 2;
  check(near(shiftMm, want, 0.15) && near(shiftMm / Rf.dx, E.fatShiftPixels(3, bw / n), 0.15), 'a fat slab appears displaced towards low frequency by the predicted number of pixels', f3(shiftMm) + ' mm against ' + f3(want) + ' mm; ' + f3(shiftMm / Rf.dx) + ' pixels');
  check(near(E.relativeNoise(128000, 32000), 2, 1e-12), 'relative noise rises as the square root of the bandwidth');
}

// ================================================================ part 3: phase direction
console.log('--- phase encoding');
{
  check(near(E.phaseFOV(0.2, 1), 1000 / (GB * 0.2 * 1), 1e-9) && near(E.phaseFOV(0.2, 1), 117.4, 0.1), 'phase field of view = 1 / (gamma x gradient step x duration)', f3(E.phaseFOV(0.2, 1)) + ' mm');
  const fov = E.phaseFOV(0.08, 1.5);
  check(near(E.phaseStep(fov, 1.5), 0.08, 1e-12) && near(E.phaseOf(fov, 0.08, 1.5), 360, 1e-9) && near(E.phaseOf(fov / 4, 0.08, 1.5), 90, 1e-9), 'one step of the gradient turns the phase a full 360 degrees across the field of view');
  check(near(E.scanTime(128, 500, 2), 128, 1e-9) && near(E.pixelSize(240, 128), 1.875, 1e-12), 'scan time = lines x TR x averages; pixel size = field of view / matrix');
}
// the object and its k-space
const ph = mr.phantom('head', 8), sig = {}, MM = 256, data = new Float32Array(MM * MM); let smx = 0;
for (const t of mr.tissues(1.5)) { sig[t.key] = mr.se(t, 500, 20); smx = Math.max(smx, sig[t.key]); }
const val = ph.keys.map(k => (sig[k] || 0) / smx);
for (let j = 0; j < MM; j++) for (let i = 0; i < MM; i++) data[j * MM + i] = val[ph.labelAt(2 * (i + 0.5) / MM - 1, 1 - 2 * (j + 0.5) / MM)];
const master = { data: data, n: MM, fov: ph.fov }, ext = E.objectExtent(master);
check(near(ext.y, 220.8, 1.5) && near(ext.x, 187.2, 1.5), 'the head phantom is about 187 mm wide and 221 mm tall', f3(ext.x) + ' x ' + f3(ext.y) + ' mm');
{
  const n = 128, img = E.acquireGrid(master, 240, 240, n, n), k = mr.toKspace(img, n, n), order = K.lineOrder('sequential', n);
  const all = E.reconLines(k, n, n, order, n); let mxd = 0, mxi = 0; for (let i = 0; i < img.length; i++) { mxd = Math.max(mxd, Math.abs(all.re[i] - img[i])); mxi = Math.max(mxi, Math.abs(all.im[i])); }
  check(mxd < 1e-10 && mxi < 1e-10, 'an image rebuilt from all its phase-encode lines equals the object within rounding', 'largest difference ' + mxd.toExponential(1));
  const part = E.reconLines(k, n, n, order, 40), inc = K.incremental(k, n, n); for (let q = 0; q < 40; q++) inc.add(order[q]);
  let dd = 0; for (let i = 0; i < n * n; i++) dd = Math.max(dd, Math.abs(inc.re[i] - part.re[i]), Math.abs(inc.im[i] - part.im[i]));
  check(dd < 1e-10 && part.mask.reduce((a, b) => a + b, 0) === 40, 'the line-by-line sum agrees with the transform of the lines so far', dd.toExponential(1));
  // half the lines at regular spacing fold the object at half the field of view
  const m2 = mr.lineMask(n, { R: 2 }), r2 = mr.toImage(mr.applyMask(k, n, n, m2), n, n); let df2 = 0;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) df2 = Math.max(df2, Math.abs(r2.re[y * n + x] - 0.5 * (img[y * n + x] + img[((y + n / 2) % n) * n + x])));
  check(df2 < 1e-10, 'half the lines at regular spacing fold the image at half the field of view: image = half of (image + image shifted by half the field of view)', df2.toExponential(1));
  const gr = K.gridRelations({ nx: 128, ny: 128, fovX: 240, fovY: 200 });
  check(near(gr.dkx, 1 / 240, 1e-15) && near(gr.dky, 1 / 200, 1e-15) && near(gr.kmaxX, 1 / (2 * gr.pixX), 1e-12) && near(gr.kmaxY, 1 / (2 * gr.pixY), 1e-12), 'line spacing = 1 / field of view and extent = 1 / (2 x pixel size), both directions');
  // the object on a smaller field of view folds along the phase direction
  const small = E.acquireGrid(master, 240, 150, 128, 128);
  let top = 0, tot = 0; for (let j = 0; j < 128; j++) for (let i = 0; i < 128; i++) { tot += small[j * 128 + i]; if (j < 2) top += small[j * 128 + i]; }
  const big = E.acquireGrid(master, 240, 300, 128, 128); let top2 = 0; for (let j = 0; j < 2; j++) for (let i = 0; i < 128; i++) top2 += big[j * 128 + i];
  check(top > 0 && top2 === 0, 'a phase field of view smaller than the head puts signal where a larger one has none (fold-over)', 'edge rows: ' + f3(top) + ' against ' + f3(top2));
  let s1 = 0, s2 = 0; const unf = E.acquireGrid(master, 300, 300, 128, 128); for (const v of unf) s1 += v * (300 / 128) * (300 / 128); for (let i = 0; i < small.length; i++) s2 += small[i] * (240 / 128) * (150 / 128);
  let s3 = 0; const full = E.acquireGrid(master, 240, 240, 128, 128); for (const v of full) s3 += v * (240 / 128) * (240 / 128);
  check(rel(s1, s3) < 0.02 && rel(s2, s3) < 0.03, 'the total signal is the same with and without fold-over', f3(s3) + ' / ' + f3(s1) + ' / ' + f3(s2));
}

// ================================================================ part 4: orders
console.log('--- order of filling');
for (const n of [16, 64, 128]) {
  const ok = K.ORDERS.every(kind => { const o = K.lineOrder(kind, n), seen = new Set(o); return o.length === n && seen.size === n && Math.min.apply(null, o) === 0 && Math.max.apply(null, o) === n - 1; });
  check(ok, 'sequential, centric and zig-zag each visit every one of ' + n + ' lines exactly once');
}
{
  const c = K.lineOrder('centric', 128), z = K.lineOrder('zigzag', 128), s = K.lineOrder('sequential', 128);
  check(c[0] === 64 && c[1] === 63 && c[2] === 65 && c[127] === 0 && s[0] === 0 && s[127] === 127 && z[0] === 0, 'centric starts at the centre and alternates outwards; sequential and zig-zag step from the most negative line');
  for (const kind of K.ORDERS) {
    const T = K.trajectory(kind, 8, 6), seen = new Set(); for (let q = 0; q < T.kx.length; q++) seen.add(T.ky[q] * 100 + T.kx[q]);
    check(T.kx.length === 48 && seen.size === 48, kind + ' trajectory: every point of an 8 x 6 grid is visited once');
  }
  const T = K.trajectory('zigzag', 8, 6); check(T.kx[0] === 0 && T.kx[7] === 7 && T.kx[8] === 7 && T.kx[15] === 0 && T.ky[8] === 1, 'the zig-zag reads every second line backwards');
  const tt = K.lineTimes('centric', 128, 2), w = K.decayWeights('centric', 128, 2, 50), ws = K.decayWeights('sequential', 128, 2, 50);
  check(tt[64] === 0 && tt[63] === 2 && tt[65] === 4 && near(w[64], 1, 1e-15) && w[0] < w[64] && ws[0] === 1 && ws[127] < ws[64] && K.decayWeights('centric', 8, 2, Infinity).every(v => v === 1), 'decay weights follow the time each line is acquired');
}
{
  const n = 128, img = E.acquireGrid(master, 240, 240, n, n), k = mr.toKspace(img, n, n), fin = mr.toImage(k, n, n), ref = mr.magnitude(fin.re, fin.im);
  const t0 = performance.now(), cc = K.likenessCurve(K.lineOrder('centric', n), k, n, n, ref), cs = K.likenessCurve(K.lineOrder('sequential', n), k, n, n, ref), ms = performance.now() - t0;
  const first = (c, th) => { for (let m = 0; m < c.length; m++) if (c[m] >= th) return m; return -1; };
  check(cc[n] > 0.9999 && cs[n] > 0.9999 && cc[0] === 0, 'with every line the image equals the finished one, whatever the order');
  check(first(cc, 0.9) < first(cs, 0.9) / 2 && first(cc, 0.9) >= 15 && first(cc, 0.9) <= 30, 'the centric order reaches 90 % likeness in far fewer lines than the sequential order', first(cc, 0.9) + ' against ' + first(cs, 0.9) + ' lines of ' + n);
  console.log('      likeness reaches 0.8 / 0.9 / 0.95: centric ' + [0.8, 0.9, 0.95].map(t => first(cc, t)).join(' / ') + ' lines, sequential ' + [0.8, 0.9, 0.95].map(t => first(cs, t)).join(' / ') + ' lines (both curves: ' + ms.toFixed(0) + ' ms)');
}

// ================================================================ part 4: point-spread functions and zero filling
console.log('--- point-spread function and zero filling');
{
  const n = 64, full = K.psfWidth(K.pattern('full', n)), rows = [];
  for (const f of [0.5, 0.25, 0.125]) { const w = K.psfWidth(K.pattern('centre', n, { frac: f })); rows.push(f + ': ' + f3(w / full)); check(rel(w / full, 1 / f) < 0.02, 'keeping only the centre ' + f * 100 + ' % of the lines widens the point-spread function by 1 / ' + f, f3(w / full) + ' x'); }
  check(rel(full, 1.2067) < 0.01, 'the full pattern gives a main lobe 1.207 lines wide', f3(full));
  const pf = K.psfWidth(K.pattern('partial', n, { frac: 0.625 })) / full;
  check(rel(pf, 1.6) < 0.03, 'partial Fourier with zeros in the gaps widens the point-spread function by 1 / fraction', f3(pf) + ' x');
  const R2 = K.pattern('regular', n, { R: 2 }), pR = K.psfOf(R2), engineWidth = pR.fwhm, mine = K.mainWidth(pR, n);
  check(rel(mine, full) < 0.02, 'regular undersampling leaves the main lobe as wide as for every line (side lobes appear at half the field of view)', f3(mine) + ' lines; the engine\'s fwhm gives ' + f3(engineWidth));
  const Np = pR.mag.length; let ghost = 0; for (let q = 0; q < Np; q++) if (Math.abs(q - Np / 2) > Np / 4 && pR.mag[q] > ghost) ghost = pR.mag[q];
  check(near(ghost, 1, 0.02), 'every second line: a ghost of the same height sits half a field of view away', f3(ghost));
  // the edges only: no mean
  const nn = 128, img = E.acquireGrid(master, 240, 240, nn, nn), k = mr.toKspace(img, nn, nn), we = K.pattern('edges', nn, { frac: 0.75 }), ke = mr.applyMask(k, nn, nn, we), ie = mr.toImage(ke, nn, nn);
  let mean = 0, meanFull = 0; for (let i = 0; i < nn * nn; i++) { mean += ie.re[i]; meanFull += img[i]; }
  check(Math.abs(mean / (nn * nn)) < 1e-12 && meanFull / (nn * nn) > 0.05, 'keeping only the edges of k-space removes the mean of the image', 'mean ' + (mean / (nn * nn)).toExponential(1) + ' against ' + f3(meanFull / (nn * nn)));
  const kc = K.pattern('centre', nn, { frac: 0.25 }), ic = mr.toImage(mr.applyMask(k, nn, nn, kc), nn, nn); let mc = 0; for (let i = 0; i < nn * nn; i++) mc += ic.re[i];
  check(near(mc, meanFull, 1e-9), 'the centre of k-space alone keeps the mean (the overall brightness)');
}
{
  // a point object, cropped to 32 lines, zero filled by 2, 4 and 8: finer pixels, the same width in millimetres
  const Mb = 256, delta = new Float32Array(Mb * Mb); delta[(Mb / 2) * Mb + Mb / 2] = 1;
  const kb = mr.toKspace(delta, Mb, Mb), FOV = 100, n = 32, widths = [];
  for (const f of [2, 4, 8]) {
    const N = n * f, r = K.acquireImage(kb, Mb, n, null, N), prof = new Float64Array(N); for (let i = 0; i < N; i++) prof[i] = Math.abs(r.filled[(N / 2) * N + i]);
    widths.push(mr.fwhm(prof) * FOV / N);
    check(near(FOV / N, FOV / (n * f), 1e-12), 'zero filling by ' + f + ' gives pixels of ' + f3(FOV / N) + ' mm');
  }
  const ideal = K.psfWidthMm(K.pattern('full', n), FOV);
  check(rel(widths[1], widths[2]) < 0.02 && rel(widths[1], ideal) < 0.03 && rel(widths[0], ideal) < 0.06, 'zero filling changes the pixel grid but not the point-spread width in millimetres', widths.map(f3).join(' / ') + ' mm against ' + f3(ideal) + ' mm');
  // partial Fourier widens along the phase direction only
  const nn = 64, d = new Float32Array(nn * nn); d[(nn / 2) * nn + nn / 2] = 1; const kd = mr.toKspace(d, nn, nn), mask = K.partialMask(nn, 0.625);
  const z = mr.zeroFill(mr.applyMask(kd, nn, nn, mask), nn, nn, 512, 512), im = mr.toImage(z, 512, 512), mg = mr.magnitude(im.re, im.im), fz = mr.zeroFill(kd, nn, nn, 512, 512), fi = mr.toImage(fz, 512, 512), fm = mr.magnitude(fi.re, fi.im);
  const cut = (a, alongY) => { const out = new Float64Array(512); for (let q = 0; q < 512; q++) out[q] = alongY ? a[q * 512 + 256] : a[256 * 512 + q]; return out; };
  const wy = mr.fwhm(cut(mg, true)) / mr.fwhm(cut(fm, true)), wx = mr.fwhm(cut(mg, false)) / mr.fwhm(cut(fm, false));
  check(rel(wy, 1.6) < 0.05 && near(wx, 1, 0.02), 'partial Fourier with zero filling widens the point-spread function along the phase direction only', 'phase ' + f3(wy) + ' x, read ' + f3(wx) + ' x');
}

// ================================================================ part 4: partial Fourier reconstruction
console.log('--- partial Fourier');
{
  const n = 128, img = E.acquireGrid(master, 240, 240, n, n), mk = deg => { const phi = K.phaseMap(n, n, deg), re = new Float64Array(n * n), im = new Float64Array(n * n); for (let i = 0; i < n * n; i++) { re[i] = img[i] * Math.cos(phi[i]); im[i] = img[i] * Math.sin(phi[i]); } return mr.toKspace(re, n, n, im); };
  const err = (kc, f, m) => K.rmsError(K.partialRecon(kc, n, n, K.partialMask(n, f), m), img), k0 = mk(0), k60 = mk(60), out = [];
  const e0 = { zero: err(k0, 0.625, 'zero'), conj: err(k0, 0.625, 'conjugate'), homo: err(k0, 0.625, 'homodyne') }, e60 = { zero: err(k60, 0.625, 'zero'), conj: err(k60, 0.625, 'conjugate'), homo: err(k60, 0.625, 'homodyne') };
  // the bound: column 0 and line 0 (the most negative frequencies) have no partner at +n/2, so only they are left empty; for a smooth object their share of the energy is small
  let eAll = 0, eEdge = 0; { const kk = mr.toKspace(img, n, n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const p = kk.re[j * n + i] ** 2 + kk.im[j * n + i] ** 2; eAll += p; if (i === 0 || j === 0) eEdge += p; } }
  check(e0.conj < 3 * Math.sqrt(eEdge / eAll) && e0.conj < 1e-3, 'for a real image, conjugate symmetry errs only by the unpaired outermost line and column (error within 3 x their rms share)', e0.conj.toExponential(2) + ' against share ' + Math.sqrt(eEdge / eAll).toExponential(2));
  { const mn = K.partialMask(n, 0.5 + 2 / n); check(mn[n / 2] === 1 && err(k0, 0.5 + 2 / n, 'conjugate') < 1e-3 && err(k0, 0.5 + 2 / n, 'homodyne') < 0.05, 'at the lowest fraction of the slider (0.5 + 2 / lines) the centre line is kept and the reconstructions work', 'conjugate ' + err(k0, 0.5 + 2 / n, 'conjugate').toExponential(1) + ', homodyne ' + err(k0, 0.5 + 2 / n, 'homodyne').toFixed(3)); }
  check(e0.zero > 0.05 && e0.homo < 0.01, 'for a real image, zero filling loses detail (error ' + (100 * e0.zero).toFixed(1) + ' %) and homodyne gets back within 1 %', (100 * e0.homo).toFixed(2) + ' %');
  check(e60.conj > 0.1 && e60.homo < 0.03 && e60.homo < e60.conj / 4, 'with a 60 degree smooth phase error conjugate symmetry fails (' + (100 * e60.conj).toFixed(1) + ' %) but homodyne copes', (100 * e60.homo).toFixed(2) + ' %');
  const e55 = err(k60, 0.55, 'homodyne'), saved = 1 - K.partialMask(n, 0.55).reduce((a, b) => a + b, 0) / n;
  check(saved > 0.45 && e55 < 0.08, 'homodyne at a fraction of 0.55 saves 45 % of the scan for under 8 % error with the 60 degree phase', (100 * saved).toFixed(1) + ' % saved, ' + (100 * e55).toFixed(1) + ' % error');
  const t0 = performance.now(); for (let i = 0; i < 5; i++) K.partialRecon(k60, n, n, K.partialMask(n, 0.625), 'homodyne'); check(true, 'timing: homodyne reconstruction at 128 x 128', ((performance.now() - t0) / 5).toFixed(1) + ' ms');
}

// ================================================================ part 4: resolution target
console.log('--- bar target');
{
  const T = K.barTarget(256, 100), kb = mr.toKspace(T.img, 256, 256), res = {}, mod = (r, o, N) => T.groups.filter(g => g.orient === o).map(g => K.barModulation(r, N || 256, 100, g));
  check(mod(T.img, 'y').every(v => v > 0.95) && mod(T.img, 'x').every(v => v > 0.95), 'the bars themselves have a modulation of 1 at every width');
  for (const n of [32, 64, 128]) { const r = K.acquireImage(kb, 256, n, null, 256); res[n] = mod(r.filled, 'y'); }
  const resolved = a => { let c = 0; for (const v of a) { if (v >= 0.2) c++; else break; } return K.BAR_WIDTHS[c - 1]; };
  console.log('      narrowest group resolved (phase direction): 32 lines ' + resolved(res[32]) + ' mm, 64 lines ' + resolved(res[64]) + ' mm, 128 lines ' + resolved(res[128]) + ' mm');
  check(resolved(res[32]) > resolved(res[64]) && resolved(res[64]) > resolved(res[128]) - 1e-9 && resolved(res[64]) === 1.5, 'more lines resolve narrower bars: the narrowest group is 1.5 mm for 64 lines over 100 mm');
  const a = K.acquireImage(kb, 256, 64, null, 256), b = K.acquireImage(kb, 256, 64, null, 128), ra = mod(a.filled, 'y', 256), rb = mod(b.filled, 'y', 128);
  check(resolved(ra) === resolved(rb), 'zero filling 64 lines to 128 or to 256 resolves the same bars', resolved(rb) + ' mm and ' + resolved(ra) + ' mm');
  const t0 = performance.now(); for (let i = 0; i < 5; i++) K.acquireImage(kb, 256, 64, null, 256); console.log('      timing: crop, zero fill to 256 x 256 and transform ' + ((performance.now() - t0) / 5).toFixed(1) + ' ms');
  const t1 = performance.now(); for (let i = 0; i < 20; i++) { const k = mr.toKspace(T.img.subarray(0, 128 * 128), 128, 128); mr.toImage(k, 128, 128); } const t128 = (performance.now() - t1) / 20;
  const t2 = performance.now(); for (let i = 0; i < 5; i++) { const k = mr.toKspace(T.img, 256, 256); mr.toImage(k, 256, 256); } const t256 = (performance.now() - t2) / 5;
  console.log('      timing: forward and inverse transform pair, 128 x 128 ' + t128.toFixed(1) + ' ms, 256 x 256 ' + t256.toFixed(1) + ' ms');
  const t3 = performance.now(); for (let i = 0; i < 10; i++) E.sliceProfileBloch('sinc', 4, 10, 90, { zmax: 30, rephase: 1 }); console.log('      timing: Bloch slice profile, 256 positions ' + ((performance.now() - t3) / 10).toFixed(1) + ' ms');
}

// ================================================================ the pages
console.log('--- the set-up routes');
const routes = ['mrphys-encoding-slice', 'mrphys-encoding-read', 'mrphys-encoding-phase', 'mrphys-encoding-build', 'mrphys-kspace-order', 'mrphys-kspace-grid', 'mrphys-kspace-partial', 'mrphys-kspace-resolution'];
for (const r of routes) {
  noNewErrors(() => { app.visit(r); app.pump(60); }, r + ' opens, builds and draws without errors');
  const part = r.split('-')[1], pre = $('#mrphys-preset-' + r.slice(7));
  check($('#mrphys-lab').getAttribute('data-part') === part && !!pre && pre.getAttribute('aria-current') === 'true' && !!$('#mrphys-' + part + '-limits') && $('#mrphys-' + part + '-limits').textContent.length > 200 && app.$$('.ui-tile').length >= 4 && app.$$('.ui-panel').length >= 1, r + ': workbench, current chip, limits paragraph, tiles and panels', app.$$('.ui-tile').length + ' tiles');
}
noNewErrors(() => { app.visit('mrphys-encoding'); app.visit('mrphys-kspace'); app.pump(30); }, 'the part routes #mrphys-encoding and #mrphys-kspace open their first set-up');
const stars0 = BL.missions.summary(BL.missions.list('mrphys', true));
check(stars0.done === 0 && stars0.stars === 0 && BL.missions.list('mrphys', true).length === 6, 'six missions are registered and a default page hands out no stars', JSON.stringify(stars0));
for (const id of BL.missions.list('mrphys', true).map(m => m.id)) {
  const m = BL.missions.get(id);
  check(m.title.length <= 48 && m.steps.length >= 2 && m.steps.length <= 4 && m.stars.length === 3 && [1, 2, 3].indexOf(m.level) >= 0 && m.preset && m.id.indexOf('mrphys-') === 0 && BL.mrphys.resolve(m.preset).kind === 'part', 'mission ' + id + ': well formed, preset ' + m.preset + ' exists');
}
check(BL.missions.list('mrphys', true).filter(m => m.id.indexOf('mrphys-encoding-') === 0).map(m => m.level).sort().join() === '1,2,3' && BL.missions.list('mrphys', true).filter(m => m.id.indexOf('mrphys-kspace-') === 0).map(m => m.level).sort().join() === '1,2,3', 'each part has missions at levels 1, 2 and 3');
// a mission that is started but not played does not complete by itself
for (const m of BL.missions.list('mrphys', true)) { BL.missions.reset(); BL.missions.start(m.id); app.pump(40); if (BL.missions.state(m.id).done) check(false, m.id + ' completes without being played'); }
BL.missions.reset(); BL.missions.stop();
check(BL.missions.list('mrphys', true).every(m => !BL.missions.state(m.id).done), 'starting each mission and leaving the page alone completes none of them');

// ---------------------------------------------------------------- slice set-up
console.log('--- slice page');
app.visit('mrphys-encoding-slice'); app.pump(10);
check(near(num('#mrphys-encoding-tile-thick-value'), 2.35, 0.005) && num('#mrphys-encoding-tile-bw-value') === 1000 && num('#mrphys-encoding-tile-pos-value') === 0, 'default tiles: 2.35 mm, 1000 Hz, centred', app.text('#mrphys-encoding-tile-thick-value'));
app.input('#mrphys-encoding-grad', '20'); check(near(num('#mrphys-encoding-tile-thick-value'), 1000 / (GB * 20), 0.005), 'doubling the gradient halves the slice thickness', app.text('#mrphys-encoding-tile-thick-value'));
app.input('#mrphys-encoding-offset', '1000'); check(near(num('#mrphys-encoding-tile-pos-value'), 1000 / (GB * 20), 0.01), 'a 1000 Hz offset moves the slice by offset / (gamma x gradient)', app.text('#mrphys-encoding-tile-pos-value'));
app.click('#mrphys-encoding-rf-gauss'); check(near(num('#mrphys-encoding-tile-bw-value'), E.rfBandwidthOf('gauss', 4), 1), 'choosing a Gaussian pulse changes the bandwidth tile', app.text('#mrphys-encoding-tile-bw-value'));
app.click('#mrphys-encoding-rf-sinc'); app.input('#mrphys-encoding-dur', '8'); check(near(num('#mrphys-encoding-tile-bw-value'), 500, 1), 'doubling the pulse duration halves the bandwidth', app.text('#mrphys-encoding-tile-bw-value'));
app.input('#mrphys-encoding-rephaseamt', '0'); const coh0 = num('#mrphys-encoding-tile-coh-value'); app.input('#mrphys-encoding-rephaseamt', '1'); const coh1 = num('#mrphys-encoding-tile-coh-value');
check(coh0 < 20 && coh1 > 85, 'the coherence tile drops without the rephasing lobe and recovers with it', coh0.toFixed(1) + ' % and ' + coh1.toFixed(1) + ' %');
app.input('#mrphys-encoding-flip', '90'); check(num('#mrphys-encoding-tile-bloch-value') > num('#mrphys-encoding-tile-ft-value') * 1.01, 'at a 90 degree flip the Bloch width tile exceeds the envelope estimate', app.text('#mrphys-encoding-tile-bloch-value') + ' against ' + app.text('#mrphys-encoding-tile-ft-value'));
app.input('#mrphys-encoding-predict-thick-input', '2.9'); app.click('#mrphys-encoding-predict-thick-lock'); app.click('#mrphys-encoding-reveal-thick');
check(/Well judged|Close|Some way off/.test(app.text('#mrphys-encoding-predict-thick-result')) && /2\.94/.test(app.text('#mrphys-encoding-predict-thick-result')), 'the prediction is revealed with the computed thickness of 2.94 mm', app.text('#mrphys-encoding-predict-thick-result').slice(0, 100));
check(!!$('#mrphys-encoding-seq-canvas') && /highlighted/.test(app.text('#mrphys-encoding-seq-canvas-state')), 'the sequence diagram highlights the slice-select gradient and pulse', app.text('#mrphys-encoding-seq-canvas-state').slice(-120));
// the mission, through the page
BL.missions.reset(); BL.missions.start('mrphys-encoding-slice3'); app.pump(10);
app.input('#mrphys-encoding-grad', '7.85'); let st = BL.missions.state('mrphys-encoding-slice3');
check(st.done && st.stars === 1, 'mission "Cut a 3 mm slice": the right gradient earns one star', JSON.stringify({ done: st.done, stars: st.stars }));
app.input('#mrphys-encoding-offset', '3300'); st = BL.missions.state('mrphys-encoding-slice3');
check(st.stars === 3, 'and moving the slice 10 mm with the slice still phase-coherent earns three', 'stars ' + st.stars + ', centre ' + app.text('#mrphys-encoding-tile-pos-value') + ' mm');
BL.missions.reset(); BL.missions.stop();

// ---------------------------------------------------------------- read set-up
console.log('--- read page');
app.visit('mrphys-encoding-read'); app.pump(10);
check(near(num('#mrphys-encoding-tile-fov-value'), 32000 / (GB * 3.1), 0.5) && $('#mrphys-encoding-tile-fov').getAttribute('data-state') === 'good', 'default field of view = 32 kHz / (gamma x 3.1 mT/m)', app.text('#mrphys-encoding-tile-fov-value'));
const sh15 = num('#mrphys-encoding-tile-shift-value'); app.click('#mrphys-encoding-b0-3'); const sh3 = num('#mrphys-encoding-tile-shift-value');
check(near(sh3 / sh15, 2, 0.02), 'the fat shift in pixels doubles from 1.5 T to 3 T', sh15.toFixed(3) + ' and ' + sh3.toFixed(3));
app.click('#mrphys-encoding-matrix-256'); check(near(num('#mrphys-encoding-tile-shift-value'), sh3 * 2, 0.02) && near(num('#mrphys-encoding-tile-bpp-value'), 125, 0.5), 'a matrix of 256 halves the bandwidth per pixel and doubles the shift in pixels', app.text('#mrphys-encoding-tile-shift-value'));
app.input('#mrphys-encoding-bw', '64'); check(near(num('#mrphys-encoding-tile-bpp-value'), 250, 0.5) && near(num('#mrphys-encoding-tile-snr-value'), Math.sqrt(0.5), 0.01), 'doubling the bandwidth doubles the bandwidth per pixel and costs a factor 1.41 in signal-to-noise', app.text('#mrphys-encoding-tile-snr-value'));
app.input('#mrphys-encoding-readgrad', '10'); app.input('#mrphys-encoding-width', '260'); check($('#mrphys-encoding-tile-fov').getAttribute('data-state') === 'bad' && /folds over/.test(app.text('#mrphys-encoding-tile-fov')), 'an object wider than the field of view is reported as folded', app.text('#mrphys-encoding-tile-fov').slice(0, 120));
app.input('#mrphys-encoding-predict-fov-input', '188'); app.click('#mrphys-encoding-predict-fov-lock'); app.click('#mrphys-encoding-reveal-fov');
check(/Well judged/.test(app.text('#mrphys-encoding-predict-fov-result')) && /188/.test(app.text('#mrphys-encoding-predict-fov-result')), 'the field-of-view prediction (187.9 mm) is revealed', app.text('#mrphys-encoding-predict-fov-result').slice(0, 90));
BL.missions.reset(); BL.missions.start('mrphys-encoding-fatshift'); app.pump(10);
check(!BL.missions.state('mrphys-encoding-fatshift').done, 'the fat-shift mission does not complete on arrival');
app.click('#mrphys-encoding-b0-3'); app.input('#mrphys-encoding-bw', '60'); app.input('#mrphys-encoding-readgrad', '9'); st = BL.missions.state('mrphys-encoding-fatshift');
check(!st.done || st.stars < 3, 'at 3 T with a 128 matrix, 60 kHz is not yet a three-star answer', 'stars ' + st.stars);
app.click('#mrphys-encoding-matrix-64'); app.input('#mrphys-encoding-readgrad', '5.6'); st = BL.missions.state('mrphys-encoding-fatshift');
check(st.done && st.stars === 3, 'mission "Squeeze the fat shift": 3 T, 64 samples, 60 kHz, 5.6 mT/m earns three stars', 'stars ' + st.stars + ', shift ' + app.text('#mrphys-encoding-tile-shift-value') + ' pixels, FOV ' + app.text('#mrphys-encoding-tile-fov-value') + ' mm');
BL.missions.reset(); BL.missions.stop();

// ---------------------------------------------------------------- phase set-up
console.log('--- phase page');
app.visit('mrphys-encoding-phase'); app.pump(30);
check(near(num('#mrphys-encoding-tile-pefov-value'), E.phaseFOV(0.08, 1), 0.5) && num('#mrphys-encoding-tile-fold-value') === 0, 'default phase field of view from the step and duration, no fold-over', app.text('#mrphys-encoding-tile-pefov-value'));
app.input('#mrphys-encoding-dg', '0.2'); check(near(num('#mrphys-encoding-tile-pefov-value'), 117.4, 0.6) && num('#mrphys-encoding-tile-fold-value') > 90, 'a 0.2 mT/m step for 1 ms: 117 mm, and the head folds by about 100 mm', app.text('#mrphys-encoding-tile-pefov-value') + ' mm, fold ' + app.text('#mrphys-encoding-tile-fold-value'));
app.input('#mrphys-encoding-step', '10'); check(near(num('#mrphys-encoding-tile-pegrad-value'), 2, 1e-6), 'step 10 of 0.2 mT/m is a gradient of 2 mT/m', app.text('#mrphys-encoding-tile-pegrad-value'));
app.click('#mrphys-encoding-ny-64'); app.input('#mrphys-encoding-step', '50'); check(num('#mrphys-encoding-tile-pegrad-value') <= 31 * 0.2 + 1e-6, 'with 64 lines the step is limited to +31', app.text('#mrphys-encoding-tile-pegrad-value'));
app.input('#mrphys-encoding-predict-fov-input', '117'); app.click('#mrphys-encoding-predict-fov-lock'); app.click('#mrphys-encoding-reveal-fov');
check(/Well judged/.test(app.text('#mrphys-encoding-predict-fov-result')), 'the phase field-of-view prediction (117.4 mm) is revealed', app.text('#mrphys-encoding-predict-fov-result').slice(0, 90));
BL.missions.reset(); BL.missions.start('mrphys-encoding-trim'); app.pump(30);
check(!BL.missions.state('mrphys-encoding-trim').done, 'the trim mission does not complete on arrival');
app.input('#mrphys-encoding-dg', '0.11'); st = BL.missions.state('mrphys-encoding-trim'); check(!st.done, 'a field of view smaller than the head (fold-over) earns nothing', app.text('#mrphys-encoding-tile-pefov-value') + ' mm');
app.input('#mrphys-encoding-dg', '0.095'); st = BL.missions.state('mrphys-encoding-trim'); check(st.done && st.stars === 1, 'a margin under 15 % earns one star', app.text('#mrphys-encoding-tile-pefov-value') + ' mm, stars ' + st.stars);
app.input('#mrphys-encoding-dg', '0.105'); st = BL.missions.state('mrphys-encoding-trim'); check(st.stars === 3, 'mission "Trim the field of view": a margin under 3 % earns three stars', app.text('#mrphys-encoding-tile-pefov-value') + ' mm, stars ' + st.stars);
BL.missions.reset(); BL.missions.stop();

// ---------------------------------------------------------------- build set-up
console.log('--- build page');
app.visit('mrphys-encoding-build'); app.pump(30);
check(/72 of 128/.test(app.text('#mrphys-encoding-tile-lines-value')) && num('#mrphys-encoding-tile-sim-value') < 100, 'the build page opens part-way, not on an empty picture', app.text('#mrphys-encoding-tile-lines-value'));
app.click('#mrphys-encoding-reset'); check(/0 of 128/.test(app.text('#mrphys-encoding-tile-lines-value')) && num('#mrphys-encoding-tile-scan-value') === 0, 'Clear takes every line away: nothing acquired');
app.click('#mrphys-encoding-stepline'); app.click('#mrphys-encoding-step8'); check(/9 of 128/.test(app.text('#mrphys-encoding-tile-lines-value')), 'One line and Eight lines advance the acquisition', app.text('#mrphys-encoding-tile-lines-value'));
app.input('#mrphys-encoding-lines', '50'); check(/64 of 128/.test(app.text('#mrphys-encoding-tile-lines-value')) && near(num('#mrphys-encoding-tile-scan-value'), 32, 1e-6), 'the scrub slider sets the number of lines; scan time = lines x TR', app.text('#mrphys-encoding-tile-scan-value'));
app.click('#mrphys-encoding-reset'); app.click('#mrphys-encoding-play'); app.pump(40, 40); check(($('#mrphys-lab-runlamp').getAttribute('data-lamp') === 'on') && /Pause/.test(app.text('#mrphys-encoding-play')), 'the run lamp is on and the button says Pause while it plays'); const mid = parseFloat(app.text('#mrphys-encoding-tile-lines-value')); app.pump(300, 40);
check(mid > 0 && /128 of 128/.test(app.text('#mrphys-encoding-tile-lines-value')) && near(num('#mrphys-encoding-tile-sim-value'), 100, 1e-6), 'Play fills the lines in over time and finishes with an image identical to the finished one', 'after 40 frames ' + mid + ' lines');
const lampOff = !($('#mrphys-lab-runlamp').getAttribute('data-lamp') === 'on'); check(lampOff && /Play/.test(app.text('#mrphys-encoding-play')), 'the lamp goes off and the button returns to Play at the end');
app.click('#mrphys-encoding-buildn-64'); check(/0 of 64|[0-9]+ of 64/.test(app.text('#mrphys-encoding-tile-lines-value')), 'a 64-line matrix changes the line count', app.text('#mrphys-encoding-tile-lines-value'));
{ const r0 = BL.ui.reduced; BL.ui.reduced = () => true; app.visit('mrphys-encoding-slice'); app.visit('mrphys-encoding-build'); app.pump(30); check($('#mrphys-encoding-play').getAttribute('aria-disabled') === 'true' && /Motion is off/.test(app.text('#mrphys-lab-statusline')), 'under reduced motion Play is marked as disabled and the page says to use the step buttons'); app.click('#mrphys-encoding-reset'); app.click('#mrphys-encoding-step8'); check(/^8 of 128/.test(app.text('#mrphys-encoding-tile-lines-value')), 'and the step buttons still work'); BL.ui.reduced = r0; }

// ---------------------------------------------------------------- order set-up
console.log('--- order page');
app.visit('mrphys-kspace-order'); app.pump(60);
check(/32 of 128/.test(app.text('#mrphys-kspace-tile-lines-value')) && near(num('#mrphys-kspace-tile-psfw-value'), 1.21, 0.02), 'the order page opens with a quarter of the lines in and the ideal point-spread width', app.text('#mrphys-kspace-tile-lines-value'));
app.click('#mrphys-kspace-reset'); check(/0 of 128/.test(app.text('#mrphys-kspace-tile-lines-value')), 'Clear takes every line away again');
app.click('#mrphys-kspace-order-centric'); app.input('#mrphys-kspace-lines', '25'); const lkC = num('#mrphys-kspace-tile-like-value');
app.click('#mrphys-kspace-order-sequential'); app.input('#mrphys-kspace-lines', '25'); const lkS = num('#mrphys-kspace-tile-like-value');
check(lkC > 90 && lkS < 60, 'a quarter of the lines: centric is 90 % like the finished image, sequential is not', lkC.toFixed(1) + ' % against ' + lkS.toFixed(1) + ' %');
app.input('#mrphys-kspace-lines', '100'); check(near(num('#mrphys-kspace-tile-like-value'), 100, 1e-6), 'with every line the likeness is 100 %, whatever the order');
app.click('#mrphys-kspace-order-zigzag'); app.input('#mrphys-kspace-lines', '10'); check(/echo|zig/i.test(app.text('#mrphys-kspace-tile-lines-sub')) , 'the zig-zag order is selectable', app.text('#mrphys-kspace-tile-lines-sub'));
const wIdeal = num('#mrphys-kspace-tile-psfw-value'); app.click('#mrphys-kspace-train'); const wTrain = num('#mrphys-kspace-tile-psfw-value'), wCentre = num('#mrphys-kspace-tile-wcentre-value');
check(wTrain > wIdeal && wCentre < 100 && wCentre > 0, 'one decaying train in the sequential order widens the point-spread function and weights the centre below 100 %', 'width ' + wIdeal.toFixed(2) + ' to ' + wTrain.toFixed(2) + ' lines, centre weight ' + wCentre.toFixed(1) + ' %');
app.click('#mrphys-kspace-order-centric'); check(num('#mrphys-kspace-tile-wcentre-value') === 100, 'in the centric order the centre is acquired first, so its weight is 100 %');
app.click('#mrphys-kspace-train');
app.click('#mrphys-kspace-order-sequential'); app.click('#mrphys-kspace-reset'); app.click('#mrphys-kspace-play'); app.pump(30, 40); const mid2 = parseFloat(app.text('#mrphys-kspace-tile-lines-value'));
check(mid2 > 0 && mid2 < 128, 'Play adds lines over time', mid2 + ' lines after 30 frames'); app.click('#mrphys-kspace-play'); const held = parseFloat(app.text('#mrphys-kspace-tile-lines-value')); app.pump(20, 40); check(parseFloat(app.text('#mrphys-kspace-tile-lines-value')) === held, 'Pause holds the acquisition');
app.input('#mrphys-kspace-predict-centric-input', '30'); app.click('#mrphys-kspace-predict-centric-lock'); app.click('#mrphys-kspace-reveal-centric');
check(/Measured|measured/.test(app.text('#mrphys-kspace-predict-centric-result')) && /2[0-9]/.test(app.text('#mrphys-kspace-predict-centric-result')), 'the prediction of lines for 90 % likeness is revealed', app.text('#mrphys-kspace-predict-centric-result').slice(0, 110));
BL.missions.reset(); BL.missions.start('mrphys-kspace-order'); app.pump(60);
check(!BL.missions.state('mrphys-kspace-order').done, 'the order mission does not complete on arrival');
app.click('#mrphys-kspace-order-sequential'); app.input('#mrphys-kspace-lines', '60'); check(!BL.missions.state('mrphys-kspace-order').done, 'sequential, 60 percent of the lines: nothing earned');
app.click('#mrphys-kspace-order-centric'); app.input('#mrphys-kspace-lines', '25'); st = BL.missions.state('mrphys-kspace-order'); check(st.done && st.stars === 1, 'centric with 32 lines earns one star', 'stars ' + st.stars);
app.input('#mrphys-kspace-lines', '18'); st = BL.missions.state('mrphys-kspace-order'); check(st.stars === 3, 'mission "Fill the centre first": 23 lines earns three stars', 'stars ' + st.stars + ', likeness ' + app.text('#mrphys-kspace-tile-like-value'));
BL.missions.reset(); BL.missions.stop();

// ---------------------------------------------------------------- grid set-up
console.log('--- grid page');
app.visit('mrphys-kspace-grid'); app.pump(30);
check(near(num('#mrphys-kspace-tile-dk-value'), 1000 / 240, 0.01) && near(num('#mrphys-kspace-tile-kmax-value'), 1000 * 64 / 480, 0.5) && near(num('#mrphys-kspace-tile-pix-value'), 3.75, 0.01), 'default: spacing 1/240 mm, extent 1/(2 x 3.75 mm)', app.text('#mrphys-kspace-tile-dk-value') + ' and ' + app.text('#mrphys-kspace-tile-kmax-value'));
app.input('#mrphys-kspace-fov', '120'); check(near(num('#mrphys-kspace-tile-dk-value'), 1000 / 120, 0.01) && /Yes/.test(app.text('#mrphys-kspace-tile-fold-value')), 'halving the field of view doubles the line spacing and folds the head', app.text('#mrphys-kspace-tile-dk-value'));
app.click('#mrphys-kspace-n-128'); check(near(num('#mrphys-kspace-tile-kmax-value'), 1000 * 128 / 240, 0.5) && near(num('#mrphys-kspace-tile-dk-value'), 1000 / 120, 0.01), 'doubling the matrix doubles the extent and leaves the spacing', app.text('#mrphys-kspace-tile-kmax-value'));
app.input('#mrphys-kspace-fov', '300'); app.click('#mrphys-kspace-r-2'); check(near(num('#mrphys-kspace-tile-eff-value'), 150, 1e-6) && /Yes/.test(app.text('#mrphys-kspace-tile-fold-value')), 'skipping every second line halves the field of view of the lines acquired and folds the head', app.text('#mrphys-kspace-tile-eff-value'));
app.click('#mrphys-kspace-r-1');
app.input('#mrphys-kspace-predict-kmax-input', '640'); app.click('#mrphys-kspace-predict-kmax-lock'); app.click('#mrphys-kspace-reveal-kmax');
check(/Well judged/.test(app.text('#mrphys-kspace-predict-kmax-result')) && /640/.test(app.text('#mrphys-kspace-predict-kmax-result')), 'the extent prediction (640 per metre) is revealed', app.text('#mrphys-kspace-predict-kmax-result').slice(0, 90));
BL.missions.reset(); BL.missions.start('mrphys-kspace-grid'); app.pump(30);
check(!BL.missions.state('mrphys-kspace-grid').done, 'the grid mission does not complete on arrival');
app.input('#mrphys-kspace-predict-kmax-input', '640'); app.click('#mrphys-kspace-predict-kmax-lock'); app.click('#mrphys-kspace-reveal-kmax');
app.input('#mrphys-kspace-fov', '160'); st = BL.missions.state('mrphys-kspace-grid'); check(st.done && st.stars === 1, 'a field of view of 160 mm earns one star', 'stars ' + st.stars);
app.click('#mrphys-kspace-n-128'); st = BL.missions.state('mrphys-kspace-grid'); check(st.stars === 3, 'mission "Hit both k-space targets": 128 points over 160 mm, after a good prediction, earns three stars', 'stars ' + st.stars + ', ' + app.text('#mrphys-kspace-tile-dk-value') + ' and ' + app.text('#mrphys-kspace-tile-kmax-value'));
BL.missions.reset(); BL.missions.stop();

// ---------------------------------------------------------------- partial Fourier set-up
console.log('--- partial Fourier page');
app.visit('mrphys-kspace-partial'); app.pump(30);
{ const n = 128, im0 = E.acquireGrid(master, 240, 240, n, n), phi = K.phaseMap(n, n, 60), re = new Float64Array(n * n), imm = new Float64Array(n * n); for (let i = 0; i < n * n; i++) { re[i] = im0[i] * Math.cos(phi[i]); imm[i] = im0[i] * Math.sin(phi[i]); }
  const want = 100 * K.rmsError(K.partialRecon(mr.toKspace(re, n, n, imm), n, n, K.partialMask(n, 0.625), 'zero'), im0);
  check(near(num('#mrphys-kspace-tile-saved-value'), 100 * (1 - Math.round(0.625 * 128) / 128), 0.01) && near(num('#mrphys-kspace-tile-err-value'), want, 0.06), 'default: 0.625 of the lines, 37.5 % saved, error equal to the pure function on the same object and phase map', app.text('#mrphys-kspace-tile-err-value') + ' against ' + want.toFixed(2)); }
app.click('#mrphys-kspace-method-homodyne'); check(num('#mrphys-kspace-tile-err-value') < 3, 'homodyne with a 60 degree phase error: under 3 % error', app.text('#mrphys-kspace-tile-err-value'));
app.click('#mrphys-kspace-method-conjugate'); const ec60 = num('#mrphys-kspace-tile-err-value'); app.input('#mrphys-kspace-phase', '0'); const ec0 = num('#mrphys-kspace-tile-err-value');
check(ec60 > 10 && ec0 < 0.1, 'conjugate symmetry: with no phase error the error is only the unpaired column and line (under 0.1 %, as in the pure-function check), poor with a 60 degree phase error', ec0.toExponential(1) + ' % and ' + ec60.toFixed(1) + ' %');
app.input('#mrphys-kspace-phase', '60'); app.input('#mrphys-kspace-predict-widen-input', '1.6'); app.click('#mrphys-kspace-predict-widen-lock'); app.click('#mrphys-kspace-reveal-widen');
check(/Well judged/.test(app.text('#mrphys-kspace-predict-widen-result')), 'the widening prediction (1.6 times) is revealed', app.text('#mrphys-kspace-predict-widen-result').slice(0, 90));
BL.missions.reset(); BL.missions.start('mrphys-kspace-fourier'); app.pump(30);
check(!BL.missions.state('mrphys-kspace-fourier').done, 'the partial Fourier mission does not complete on arrival');
app.click('#mrphys-kspace-method-conjugate'); app.input('#mrphys-kspace-frac', '0.675'); check(!BL.missions.state('mrphys-kspace-fourier').done, 'conjugate symmetry cannot earn it with this phase error');
app.click('#mrphys-kspace-method-homodyne'); app.input('#mrphys-kspace-frac', '0.675'); st = BL.missions.state('mrphys-kspace-fourier'); check(st.done && st.stars === 1, 'homodyne at 0.675 earns one star', 'stars ' + st.stars + ', ' + app.text('#mrphys-kspace-tile-saved-value') + ' % saved, ' + app.text('#mrphys-kspace-tile-err-value') + ' % error');
app.input('#mrphys-kspace-frac', '0.55'); st = BL.missions.state('mrphys-kspace-fourier'); check(st.stars === 3, 'mission "Skip a third of the scan": homodyne at 0.55 earns three stars', 'stars ' + st.stars + ', ' + app.text('#mrphys-kspace-tile-saved-value') + ' % saved, ' + app.text('#mrphys-kspace-tile-err-value') + ' % error');
BL.missions.reset(); BL.missions.stop();

// ---------------------------------------------------------------- zero filling set-up
console.log('--- zero filling page');
app.visit('mrphys-kspace-resolution'); app.pump(30);
app.click('#mrphys-kspace-an-64'); app.click('#mrphys-kspace-zff-1'); const w1 = num('#mrphys-kspace-tile-psfmm-value'), rY1 = num('#mrphys-kspace-tile-resy-value'), px1 = num('#mrphys-kspace-tile-pixz-value');
app.click('#mrphys-kspace-zff-4'); const w4 = num('#mrphys-kspace-tile-psfmm-value'), rY4 = num('#mrphys-kspace-tile-resy-value'), px4 = num('#mrphys-kspace-tile-pixz-value');
check(w1 === w4 && rY1 === rY4 && near(px4, px1 / 4, 0.005), 'zero filling by 4: the pixels are four times finer, the point-spread width and the narrowest bars resolved are unchanged', 'width ' + w1 + ' mm, bars ' + rY1 + ' mm, pixels ' + px1 + ' to ' + px4 + ' mm');
check(rY4 === 1.5, '64 lines over 100 mm resolve 1.5 mm bars and no narrower', rY4 + ' mm');
app.click('#mrphys-kspace-an-128'); app.click('#mrphys-kspace-zff-1'); check(num('#mrphys-kspace-tile-resy-value') === 1 && num('#mrphys-kspace-tile-psfmm-value') < w1, '128 lines resolve 1 mm bars and narrow the point-spread function', app.text('#mrphys-kspace-tile-psfmm-value') + ' mm');
app.click('#mrphys-kspace-an-128'); app.click('#mrphys-kspace-zff-8'); check(near(num('#mrphys-kspace-tile-pixz-value'), 100 / 256, 1e-3), 'the zero-filling factor is limited so that the grid stays within 256 points', app.text('#mrphys-kspace-tile-pixz-value'));
app.click('#mrphys-kspace-an-32');
const sel = $('#mrphys-kspace-pattern'); const wFull = num('#mrphys-kspace-tile-psfmm-value');
for (const [p, ok] of [['centre', (w, kp) => w > wFull * 1.5 && kp < 60], ['edges', (w, kp) => kp >= 49.99 && kp < 100 && w < wFull], ['regular', (w, kp) => kp < 60 && kp > 30], ['partial', (w, kp) => w > wFull * 1.2 && kp < 80]]) {
  sel.value = p; sel.dispatchEvent(new app.window.Event('change')); app.pump(2); const w = num('#mrphys-kspace-tile-psfmm-value'), kp = num('#mrphys-kspace-tile-kept-value');
  check(ok(w, kp), 'pattern "' + p + '": point-spread width ' + w.toFixed(2) + ' mm (full ' + wFull.toFixed(2) + '), peak signal ' + kp.toFixed(1) + ' %');
}
app.input('#mrphys-kspace-predict-psf-input', '3.8'); app.click('#mrphys-kspace-predict-psf-lock'); app.click('#mrphys-kspace-reveal-psf');
check(/Well judged/.test(app.text('#mrphys-kspace-predict-psf-result')) && /3\.7/.test(app.text('#mrphys-kspace-predict-psf-result')), 'the point-spread width prediction (3.77 mm) is revealed', app.text('#mrphys-kspace-predict-psf-result').slice(0, 90));

// ---------------------------------------------------------------- leaving
console.log('--- leaving');
app.visit('mrphys-kspace-order'); app.pump(40); app.click('#mrphys-kspace-play'); app.pump(5, 40);
const e1 = app.errors.length, c1 = app.consoleErrors.length;
app.visit('home'); app.pump(60, 40);
check(app.errors.length === e1 && app.consoleErrors.length === c1, 'leaving a page that is playing stops its frames: no errors while the frames keep coming');
app.visit('mrphys-encoding-phase'); app.visit('home'); app.pump(40);
check(app.errors.length === e1 && app.consoleErrors.length === c1, 'leaving the phase page before or after its object is built raises no errors');
noNewErrors(() => { for (const r of routes) { app.visit(r); app.pump(2); } app.visit('home'); app.pump(40); }, 'opening every set-up and leaving at once, with work still running, raises no errors');

// ---------------------------------------------------------------- the page's main action never answers for the trainee
{
  const W = app.window || globalThis, B = W.BL || BL, d = W.document || document, ms = B.missions;
  for (const part of B.MRPARTS || []) for (const q of part.presets) {
    ms.reset(); const own = ms.list('mrphys', true).filter(m => m.preset === q.id).map(m => m.id); if (own.length) { app.visit('mrphys'); ms.start(own[0], { go: false }); }
    app.visit('mrphys-' + q.id); app.pump(20); const b = ['.wb-toolbar', '.wb-stage', '.wb-rail'].map(c => d.querySelector('#mrphys-lab ' + c + ' .btn.primary')).find(Boolean), word = b ? b.textContent.trim() : '';
    if (b && !/^Load/.test(word)) { b.click(); app.pump(3); }
    const st = own.map(id => ms.state(id));
    check(!/check|mark|record|name it|diagnos|answer|peaks/i.test(word) && st.every(s => !s.done && !s.stars), q.id + ': the main action' + (word ? ' ("' + word + '")' : ' (none)') + ' is not an answer and scores nothing', st.map(s => (s.done ? 'done' : 'open')).join());
  }
  ms.reset();
}

console.log((fail ? 'P2 TESTS FAILED: ' : 'p2 tests ok: ') + pass + ' passed, ' + fail + ' failed.');
process.exit(fail ? 1 : 0);
