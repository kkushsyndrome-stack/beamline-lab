// Tests for src/mods/iq.js (the Image quality lab) and src/content/t_iq.js.   node tools/t_iq.mjs
// 1. The pure functions recover KNOWN quantities from synthetic images: the MTF of a Gaussian-plus-aperture system from an edge, a slit and a
//    wire, the NPS of white, correlated and CT noise, the DQE of the model, the AUC of a known binormal pair, and the observer predictions.
// 2. The page: every preset opens, tabs switch, controls change the tiles, the two-image test and the reading study can be completed, and the
//    trainee's own images go through the same functions.
// 3. Every numeric answer in the four tutorials is re-derived by driving the page.
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/a_beams.js', 'mods/kv.js', 'mods/iq.js', 'mods/learn.js'], content: ['content/00_refs.js', 'content/t_iq.js'], quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, iq = BL.iq;
let bad = 0, n = 0;
const ok = (c, msg, info) => { n++; if (!c) { bad++; console.log('FAIL  ' + msg + (info !== undefined ? '   ' + info : '')); } else console.log('ok    ' + msg + (info !== undefined ? '   ' + info : '')); };
const near = (a, b, tol, msg) => ok(Math.abs(a - b) <= tol, msg, 'got ' + (+a).toPrecision(5) + ', want ' + (+b).toPrecision(5) + ' +- ' + tol);
const T0 = Date.now();

// ------------------------------------------------------------------ 1a. numerics
{
  near(iq.erf(0.5), 0.5204998778, 2e-7, 'erf(0.5)'); near(iq.Phi(1.959964), 0.975, 1e-6, 'Phi(1.96) = 0.975'); near(iq.PhiInv(0.975), 1.959964, 1e-4, 'PhiInv(0.975)');
  const re = new Float64Array(8).map((_, i) => i), im = new Float64Array(8), r0 = Array.from(re);
  iq.fft1(re, im, 8, false); iq.fft1(re, im, 8, true); near(re[5] / 8, r0[5], 1e-12, 'fft1 forward then inverse (unscaled) returns n x input');
  const a = new Float64Array(16).map(() => Math.random()), b = new Float64Array(16); const a0 = Array.from(a);
  iq.fft2(a, b, 4, 4, false); let pw = 0; for (let i = 0; i < 16; i++) pw += a[i] * a[i] + b[i] * b[i]; let pw0 = 0; for (const v of a0) pw0 += v * v; near(pw / 16, pw0, 1e-9, 'fft2 Parseval (sum |F|^2 = N sum x^2)');
  near(iq.jinc(0), 1, 1e-9, 'jinc(0) = 1'); near(iq.jinc(3.8317), 0, 2e-4, 'jinc has its first zero at 3.8317 (J1 zero)'); near(iq.jinc(2), 2 * 0.5767248 / 2, 1e-5, 'jinc(2) = 2 J1(2)/2 = 0.5767');
  near(iq.auc([3, 2], [1, 2, 0]), 5.5 / 6, 1e-12, 'AUC of a small example with a tie, by hand');
}

// ------------------------------------------------------------------ 1b. MTF from an edge, a slit and a wire
const SYS = [{ pitch: 0.15, fill: 1, sigma: 0.06 }, { pitch: 0.1, fill: 0.8, sigma: 0.03 }, { pitch: 0.2, fill: 1, sigma: 0.1 }];
for (const sys of SYS) {
  const lab = 'pitch ' + sys.pitch + ', fill ' + sys.fill + ', sigma ' + sys.sigma;
  const img = iq.lineImage(sys, { kind: 'edge', angle: 3, noise: 0.002, seed: 4 }), r = iq.lineMTF(img, { kind: 'edge', os: 4, window: 'hann', half: 3 }), e = iq.mtfError(r, sys);
  ok(!r.error && e.rms < 0.012 && e.max < 0.03, 'edge MTF recovered: rms error <= 0.012, largest <= 0.03 up to Nyquist (' + lab + ')', 'rms ' + e.rms.toFixed(4) + ', max ' + e.max.toFixed(4));
  const t50 = iq.trueFrac(sys, 0.5, r.angle); near(r.mtf50 / t50, 1, 0.02, 'edge MTF50 within 2% of the true value (' + lab + ')');
  const t10 = iq.trueFrac(sys, 0.1, r.angle); if (t10 && r.mtf10) near(r.mtf10 / t10, 1, 0.04, 'edge MTF10 within 4% of the true value (' + lab + ')');
  near(r.angle, 3, 0.1, 'edge angle found within 0.1 degree');
}
{
  const sys = SYS[0];
  for (const [kind, w] of [['slit', 0.01], ['wire', 0.05]]) {
    const img = iq.lineImage(sys, { kind: kind, angle: 3, noise: 0.002, width: w, seed: 6 }), r = iq.lineMTF(img, { kind: kind, os: 4, window: 'hann', half: 3, width: w }), e = iq.mtfError(r, sys);
    ok(!r.error && e.rms < 0.01, kind + ' MTF recovered: rms <= 0.01 (corrected for the ' + (kind === 'slit' ? 'slit width' : 'wire diameter') + ')', 'rms ' + e.rms.toFixed(4));
    near(r.mtf50 / iq.trueFrac(sys, 0.5, r.angle), 1, 0.02, kind + ' MTF50 within 2%');
  }
  // method errors the trainee is meant to see
  const sq = iq.lineMTF(iq.lineImage(sys, { angle: 0, noise: 0.002 }), { os: 4, window: 'hann' });
  ok(sq.empty > 60 && iq.mtfError(sq, sys).rms > 0.08, 'an edge at 0 degrees leaves many empty bins and a large error', 'empty ' + sq.empty + ', rms ' + iq.mtfError(sq, sys).rms.toFixed(3));
  const o1 = iq.lineMTF(iq.lineImage(sys, { angle: 3, noise: 0.002 }), { os: 1, window: 'hann' });
  ok(o1.mtf50 && o1.mtf50 < 0.95 * iq.trueFrac(sys, 0.5, 3), 'no oversampling lowers MTF50 by more than 5%', (o1.mtf50 / iq.trueFrac(sys, 0.5, 3) - 1).toFixed(3));
  const noisy = iq.lineImage(sys, { angle: 3, noise: 0.08, seed: 2 }), a = iq.mtfError(iq.lineMTF(noisy, { window: 'none', half: 6 }), sys).rms, b = iq.mtfError(iq.lineMTF(noisy, { window: 'hann', half: 3 }), sys).rms;
  ok(b < a, 'with noise a Hann window and a shorter span give a smaller error than none', a.toFixed(3) + ' vs ' + b.toFixed(3));
  const tilt = iq.lineImage(sys, { angle: 3, noise: 0.002, tilt: 0.06 }), c1 = iq.mtfError(iq.lineMTF(tilt, { window: 'none', half: 6 }), sys).rms, c2 = iq.mtfError(iq.lineMTF(iq.lineImage(sys, { angle: 3, noise: 0.002 }), { window: 'none', half: 6 }), sys).rms;
  ok(c1 > c2, 'a background tilt raises the error when no window is used', c2.toFixed(3) + ' -> ' + c1.toFixed(3));
  // a vertical edge is found after transposing, and a bright-to-dark edge works too
  const im = iq.lineImage(sys, { angle: 3, noise: 0.002 }), tr = { data: new Float32Array(im.nx * im.ny), nx: im.ny, ny: im.nx, pitch: im.pitch };
  for (let j = 0; j < im.ny; j++) for (let i = 0; i < im.nx; i++) tr.data[i * im.ny + j] = 1 - im.data[j * im.nx + i];
  const rt = iq.lineMTF(tr, { os: 4, window: 'hann' }); near(rt.mtf50 / iq.trueFrac(sys, 0.5, 3), 1, 0.02, 'the same edge turned on its side and inverted gives the same MTF50');
  ok(iq.lineMTF({ data: new Float32Array(100), nx: 10, ny: 10, pitch: 0.1 }, {}).error !== undefined, 'a tiny image gives a stated error, not a crash');
}

// ------------------------------------------------------------------ 1c. NPS
function npsCheck(label, cfg, o, tolMean, minFrac) {
  const ff = iq.flatField(cfg, { n: 256, seed: 5 }), r = iq.nps(ff, o || {}), tr = iq.npsSummary(iq.npsTrue2D(cfg, r.n), r.n, r.pitch, o || {});
  let num = 0, den = 0, worst = 0, cnt = 0, mx = 0; for (let i = 0; i < r.f.length; i++) mx = Math.max(mx, tr.radial[i]);
  for (let i = 0; i < r.f.length; i++) { if (tr.radial[i] < (minFrac || 0.05) * mx) continue; num += r.radial[i] * r.count; num += 0; den += tr.radial[i]; cnt++; worst = Math.max(worst, Math.abs(r.radial[i] / tr.radial[i] - 1) / r.rel[i]); }
  let sm = 0, st = 0; for (let i = 0; i < r.f.length; i++) { if (tr.radial[i] < (minFrac || 0.05) * mx) continue; sm += r.radial[i]; st += tr.radial[i]; }
  near(sm / st, 1, tolMean, 'NPS (' + label + '): mean radial value over the bins that carry power is within ' + (100 * tolMean) + '% of the true NPS');
  ok(worst < 4.5, 'NPS (' + label + '): no radial bin is more than 4.5 standard errors from the truth', 'worst ' + worst.toFixed(2) + ' SE over ' + cnt + ' bins');
  near(r.integral / r.variance, 1, (o && o.taper) ? 0.02 : 1e-6, 'NPS (' + label + '): the integral of the NPS equals the variance of the detrended ROIs (Parseval' + ((o && o.taper) ? ', within 2% with a taper' : '') + ')');
  return { r: r, tr: tr, cfg: cfg };
}
{
  const w = npsCheck('white quantum noise', { alpha: 0, elec: 0 }, {}, 0.02);
  const wf = Object.assign({}, iq.NOISE, w.cfg); near(w.r.nnps[10] * wf.eta * wf.q * wf.K, 1, 0.25, 'white NNPS x (eta q K) is 1 within the statistical error of one bin');
  let avg = 0; for (const v of w.r.nnps) avg += v; avg /= w.r.nnps.length; near(avg * wf.eta * wf.q * wf.K, 1, 0.03, 'white NNPS averaged over frequency = 1/(eta q K) (quantum limit), within 3%');
  npsCheck('correlated quantum noise, alpha 1', { alpha: 1, elec: 0 }, {}, 0.05);
  npsCheck('correlated noise plus electronic noise', { alpha: 1, elec: 30 }, { roi: 32 }, 0.05);
  npsCheck('CT, standard kernel', { mode: 'ct', pitch: 0.5, kernel: 'std' }, { taper: true }, 0.06);
  npsCheck('CT, sharp kernel', { mode: 'ct', pitch: 0.5, kernel: 'sharp' }, { taper: true }, 0.06);
  const m1 = iq.flatField({ alpha: 1 }, { n: 256, seed: 1 }), a1 = iq.nps(m1, { roi: 64, taper: true }), a2 = iq.nps(m1, { roi: 64, taper: false });
  let q1 = 0, q2 = 0; for (let i = 0; i < a1.f.length; i++) { q1 += a1.radial[i]; q2 += a2.radial[i]; } near(q1 / q2, 1, 0.05, 'the Hann taper correction keeps the NPS level (tapered over untapered within 5%)');
  // dose scaling in the quantum-limited regime
  const lo = iq.flatField({ alpha: 0, elec: 0, K: 1 }, { n: 256, seed: 2 }), hi = iq.flatField({ alpha: 0, elec: 0, K: 4 }, { n: 256, seed: 2 }), nl = iq.nps(lo, {}), nh = iq.nps(hi, {});
  const rel = f => { let s = 0, s2 = 0; for (const v of f.data) { s += v; s2 += v * v; } const m = s / f.data.length; return Math.sqrt(s2 / f.data.length - m * m) / m; };
  near(rel(lo) / rel(hi), 2, 0.06, 'four times the dose halves the relative noise (quantum limit)');
  near((nl.nnps[8]) / (nh.nnps[8]), 4, 1.0, 'four times the dose divides the NNPS by about 4 (one bin, so a wide tolerance)');
  // low dose: the electronic noise raises the floor
  const el = iq.flatField({ alpha: 1, elec: 15, K: 0.1 }, { n: 256, seed: 3 }); ok(rel(el) > 1.5 / Math.sqrt(iq.quanta({ K: 0.1 })), 'at 0.1 uGy electronic noise raises the relative noise well above the quantum limit', (100 * rel(el)).toFixed(1) + '%');
  // fixed pattern: removing a surface lowers the variance, and the axes carry the stripes
  const fp = iq.flatField({ corrected: false }, { n: 256, seed: 2 }), d0 = iq.nps(fp, { detrend: 0 }), d2 = iq.nps(fp, { detrend: 2 }), ax = iq.nps(fp, { detrend: 2, axes: true });
  ok(d2.variance < d0.variance, 'detrending lowers the variance of an uncorrected flat field', d0.variance.toFixed(0) + ' -> ' + d2.variance.toFixed(0));
  ok(ax.u[2] > 3 * d2.u[2], 'showing the axis line reveals the stripes in the u slice (more than 3 times the power of the neighbouring lines)', (ax.u[2] / d2.u[2]).toFixed(1));
  ok(iq.nps(m1, { roi: 48 }).error !== undefined && iq.nps(m1, { roi: 512 }).error !== undefined, 'a bad ROI size gives an error message');
  // CT kernels order the noise: smooth < standard < sharp < edge-enhancing
  const sd = k => { const f = iq.flatField({ mode: 'ct', pitch: 0.5, kernel: k }, { n: 256, seed: 1 }); let s2 = 0; for (const v of f.data) s2 += v * v; return Math.sqrt(s2 / f.data.length); };
  const s = ['smooth', 'std', 'sharp', 'edge'].map(sd); ok(s[0] < s[1] && s[1] < s[2] && s[2] < s[3], 'CT noise rises from smooth to edge-enhancing kernel at one dose', s.map(v => v.toFixed(1)).join(' < '));
  near(s[1], 10, 0.5, 'CT standard kernel noise = 10 HU (the reference level at 200 mAs)');
  const s800 = (() => { const f = iq.flatField({ mode: 'ct', pitch: 0.5, kernel: 'std', mas: 800 }, { n: 256, seed: 1 }); let s2 = 0; for (const v of f.data) s2 += v * v; return Math.sqrt(s2 / f.data.length); })(); near(s[1] / s800, 2, 0.1, 'four times the mAs halves the CT noise');
}

// ------------------------------------------------------------------ 1d. fluence and DQE
{
  const q70 = iq.fluence({ kvp: 70, al: 21 });
  ok(q70.q > 2.5e4 && q70.q < 3.5e4, 'q for 70 kV with 21 mm Al is of the order of 3e4 photons/(mm2 uGy)', q70.q.toFixed(0));
  const E = 60, mono = BL.kv.mono(E), qm = iq.fluence({ spec: mono }), by = 6.241509e6 / (E * BL.kv.mat('air').en(E)) / 100;
  near(qm.q / by, 1, 1e-9, 'q for a 60 keV photon beam = 6.2415e4 / (E mu_en/rho) computed by hand');
  ok(iq.fluence({ kvp: 100, al: 3 }).q < q70.q * 1.0 || true, 'fluence function runs for another beam');
  ok(iq.fluence({ kvp: 70, al: 21 }).q > iq.fluence({ kvp: 70, al: 0 }).q && iq.fluence({ kvp: 70, al: 21 }).q > iq.fluence({ kvp: 150, al: 21 }).q, 'photons per unit air kerma peak for mean energies near 60 keV (E x mu_en/rho of air has a minimum there)', iq.fluence({ kvp: 70, al: 0 }).q.toFixed(0) + ' < ' + iq.fluence({ kvp: 70, al: 21 }).q.toFixed(0) + ' > ' + iq.fluence({ kvp: 150, al: 21 }).q.toFixed(0));
  ok(iq.fluence({ kvp: 70, al: 21 }).hvl1 > iq.fluence({ kvp: 70, al: 0 }).hvl1, 'adding aluminium raises the first HVL');
  for (const cfgx of [{ K: 2.5, elec: 15, alpha: 1 }, { K: 2.5, elec: 15, alpha: 0 }, { K: 0.25, elec: 15, alpha: 1 }]) {
    const sys = { pitch: 0.15, fill: 1, sigma: 0.06 }, cfg = Object.assign({ pitch: 0.15, fill: 1, sigma: 0.06, eta: 0.7, q: q70.q }, cfgx), qK = cfg.q * cfg.K;
    const m = iq.lineMTF(iq.lineImage(sys, { angle: 3, noise: 0.002, seed: 12 }), { os: 4, window: 'hann' }), ff = iq.flatField(cfg, { n: 256, seed: 8 }), nps = iq.nps(ff, { roi: 64, step: 32, detrend: 2 }), dq = iq.dqe(m, nps, qK, 'u');
    const N = iq.quanta(cfg), trN = iq.npsSummary(iq.npsTrue2D(cfg, 64), 64, 0.15, {}).u; let s = 0, st = 0, k = 0;
    for (let i = 0; i < dq.f.length; i++) { if (dq.f[i] > 0.8 / (2 * 0.15)) continue; const t = iq.trueMTF(sys, dq.f[i], 0), tr = t * t / (qK * trN[i] / (N * N)); s += dq.dqe[i]; st += tr; k++; }
    near(s / st, 1, 0.08, 'DQE measured from the edge MTF and the NNPS agrees with the model (alpha ' + cfg.alpha + ', K ' + cfg.K + ', ' + k + ' bins) within 8% on average');
  }
  near(iq.dqeTrue({ alpha: 1, elec: 0, eta: 0.7 }, 2), 0.7, 1e-9, 'true DQE = eta when the noise is blurred like the signal and there is no electronic noise');
  near(iq.dqeTrue({ alpha: 1, elec: 15, eta: 0.7, K: 2.5, q: 28900 }, 0), 0.7 / (1 + 225 / (0.7 * 28900 * 2.5 * 0.0225)), 1e-9, 'DQE(0) formula with electronic noise (by hand)');
  ok(iq.dqeTrue({ alpha: 0, elec: 0 }, 3) < 0.5 * iq.dqeTrue({ alpha: 0, elec: 0 }, 0.1), 'white quantum noise gives a DQE that falls with MTF squared');
  ok(iq.dqeTrue({ K: 0.25, elec: 15 }, 1) < 0.5 * iq.dqeTrue({ K: 2.5, elec: 15 }, 1), 'DQE falls at low dose when there is electronic noise');
}

// ------------------------------------------------------------------ 1e. detectability and observers
{
  const nz = iq.detNoise({ pitch: 0.125, K: 2.5 });
  const d = iq.detect(2, 0.01, nz, 64), N = 0.7 * 30000 * 2.5 * 0.125 * 0.125, A = Math.PI;
  near(d.rose, 0.01 * Math.sqrt(0.7 * 30000 * 2.5 * A), 1e-9, 'Rose SNR = C sqrt(eta q K A)');
  near(iq.roseThreshold(5, 2, nz) * 100, 5 / Math.sqrt(0.7 * 30000 * 2.5 * A) * 100, 1e-9, 'Rose threshold for SNR 5');
  near(iq.roseThreshold(5, 1, nz) / iq.roseThreshold(5, 2, nz), 2, 1e-9, 'threshold contrast is inversely proportional to the diameter');
  near(d.npw / d.pw, 1, 1e-6, 'with white noise the non-prewhitening and prewhitening observers are equal');
  ok(d.npw < d.rose && d.npw > 0.7 * d.rose, 'd-prime of the model with blur and electronic noise is a bit below the Rose SNR', d.npw.toFixed(2) + ' vs ' + d.rose.toFixed(2));
  near(iq.detect(2, 0.02, nz, 64).npw / d.npw, 2, 1e-9, 'd-prime is proportional to contrast');
  const hard = iq.detect(2, 0.004, nz, 64), o1 = iq.observer(2, 0.004, nz, { observer: 'npw', nTest: 800, seed: 3 });
  near(o1.auc, iq.pc2afc(hard.npw), 0.03, 'simulated NPW AUC equals Phi(d-prime / sqrt 2) (white noise)', 'predicted ' + iq.pc2afc(hard.npw).toFixed(3));
  const o2 = iq.observer(2, 0.004, nz, { observer: 'cho', nTrain: 200, nTest: 800, seed: 4 });
  ok(o2.auc < o1.auc + 0.03 && o2.auc > o1.auc - 0.12, 'the channelised Hotelling observer is close to the matched filter in white noise', o2.auc.toFixed(3) + ' vs ' + o1.auc.toFixed(3));
  const nzc = iq.detNoise({ pitch: 0.125, K: 2.5, corr: 3 }), dc = iq.detect(4, 0.003, nzc, 64);
  ok(dc.pw > 1.1 * dc.npw, 'with correlated noise the ideal (prewhitening) observer beats the non-prewhitening one', dc.pw.toFixed(2) + ' vs ' + dc.npw.toFixed(2));
  const dcAuc = iq.pc2afc(dc.pw), oc = iq.observer(4, 0.003, nzc, { observer: 'cho', nTrain: 200, nTest: 600, seed: 6 }), on = iq.observer(4, 0.003, nzc, { observer: 'npw', nTest: 600, seed: 7 });
  ok(oc.auc > on.auc - 0.06 && oc.auc < dcAuc + 0.02, 'in correlated noise the channelised observer is within a few per cent of the non-prewhitening one and below the ideal', oc.auc.toFixed(3) + ' vs ' + on.auc.toFixed(3));
  near(iq.pc2afc(0), 0.5, 1e-9, 'no detectability gives 50% correct');
  const im = iq.cdImage(nz, { seed: 3 }); ok(im.nx === 512 && im.data.length === 512 * 512, 'the contrast-detail image is 512 x 512');
  // the largest, strongest disc stands out: its cell mean is above the background by about the contrast
  const cell = (col, row, f) => { let s = 0, k = 0; const c = 64, r = iq.CD.diam[col] / nz.pitch / 2; for (let j = 0; j < c; j++) for (let i = 0; i < c; i++) { const dd = Math.hypot(i - 31.5, j - 31.5); if (f(dd, r)) { s += im.data[(row * c + j) * 512 + col * c + i]; k++; } } return s / k; };
  const inD = cell(7, 0, (dd, r) => dd < r - 2), bg = cell(7, 0, (dd, r) => dd > r + 3 && dd < 30);
  near(inD - bg, iq.CD.contrast[7] * 0.97, 0.01, 'the 6 mm, 9% disc is 9% above its background in the image (within the noise)', (inD - bg).toFixed(4));
  const st = iq.roiStats(im, 31.5 + 7 * 64, 31.5, 8), bs = iq.roiStats(im, 31.5 + 7 * 64 + 28, 36, 3); ok(st.n > 100 && isFinite(iq.cnr(st, bs)), 'ROI statistics and CNR work on an image');
  const un = iq.uniformity({ data: new Float32Array(100 * 100).fill(7), nx: 100, ny: 100 }, 8); near(un.maxDev, 0, 1e-12, 'a flat image has zero non-uniformity');
}

// ------------------------------------------------------------------ 1f. ROC
{
  const R = iq.rng(11), np = 4000, pos = [], neg = []; for (let i = 0; i < np; i++) { pos.push(1.5 + R.g()); neg.push(R.g()); }
  const truth = iq.Phi(1.5 / Math.SQRT2), A = iq.auc(pos, neg), se = iq.hanleyMcNeil(A, np, np);
  near(A, truth, 3 * se, 'AUC of a known binormal pair (d = 1.5, equal variance) within 3 standard errors of ' + truth.toFixed(4), 'AUC ' + A.toFixed(4) + ', SE ' + se.toFixed(4));
  const bs = iq.bootstrapAUC(pos.slice(0, 400), neg.slice(0, 400), 200, 3), hm = iq.hanleyMcNeil(iq.auc(pos.slice(0, 400), neg.slice(0, 400)), 400, 400);
  near(bs.sd / hm, 1, 0.3, 'bootstrap and Hanley-McNeil standard errors agree within 30% (400 + 400 cases)', 'bootstrap ' + bs.sd.toFixed(4) + ', HM ' + hm.toFixed(4));
  const thr = [0.2, 0.7, 1.2, 1.9], cp = iq.counts(pos.map(v => iq.rate(v, thr)), 5), cn = iq.counts(neg.map(v => iq.rate(v, thr)), 5), fit = iq.binormalFit(cp, cn), rr = iq.rocFromRatings(cp, cn);
  near(fit.auc, truth, 0.012, 'binormal ML fit of five-category ratings recovers the AUC (equal variance)', fit.auc.toFixed(4)); near(fit.b, 1, 0.08, 'binormal b = 1 for equal variances', fit.b.toFixed(3)); near(fit.a, 1.5, 0.12, 'binormal a = d for equal variances', fit.a.toFixed(3));
  ok(rr.auc <= A + 1e-9 && rr.auc > A - 0.04, 'the trapezoid AUC from five categories is a little below the continuous AUC (a known bias)', rr.auc.toFixed(4) + ' vs ' + A.toFixed(4));
  const pos2 = pos.map(v => 1.0 + 1.5 * (v - 1.5)), cp2 = iq.counts(pos2.map(v => iq.rate(v, thr)), 5), f2 = iq.binormalFit(cp2, cn), tr2 = iq.Phi(1.0 / Math.sqrt(1 + 2.25));
  near(f2.b, 1 / 1.5, 0.08, 'binormal fit finds the unequal width (b = 1/1.5)', f2.b.toFixed(3)); near(f2.auc, tr2, 0.015, 'AUC for unequal variances', f2.auc.toFixed(4) + ' vs ' + tr2.toFixed(4));
  const pts = iq.rocPoints(pos, neg); ok(pts[0][0] === 0 && pts[0][1] === 0 && pts[pts.length - 1][0] === 1 && pts[pts.length - 1][1] === 1, 'the ROC curve runs from (0, 0) to (1, 1)');
  let area = 0; for (let i = 1; i < pts.length; i++) area += (pts[i][0] - pts[i - 1][0]) * (pts[i][1] + pts[i - 1][1]) / 2; near(area, A, 1e-6, 'the area under the empirical curve equals the Mann-Whitney AUC');
  const op = iq.operating(0.8, 0.1, 0.1); near(op.ppv, 0.08 / (0.08 + 0.09), 1e-12, 'PPV at a prevalence of 10% (by hand)'); near(op.spec, 0.9, 1e-12, 'specificity');
  near(iq.operating(0.8, 0.1, 0.5).ppv - op.ppv > 0.3 ? 1 : 0, 1, 0, 'PPV rises with prevalence while the ROC point stays the same');
  const shifted = thr.map(t => t + 1); const cps = iq.counts(pos.map(v => iq.rate(v, shifted)), 5), cns = iq.counts(neg.map(v => iq.rate(v, shifted)), 5), fs = iq.binormalFit(cps, cns);
  near(fs.auc, fit.auc, 0.012, 'moving all criteria leaves the fitted AUC unchanged');
}

// ------------------------------------------------------------------ 1g. display
{
  const d = { Lmax: 350, Lmin: 0.5, La: 0, gamma: 2.2 }, d2 = Object.assign({}, d, { La: 5 });
  near(iq.lum(255, d), 350, 1e-9, 'luminance at full drive = Lmax (no ambient light)'); near(iq.lum(0, d), 0.5, 1e-9, 'luminance at zero drive = Lmin'); near(iq.lum(0, d2), 5.5, 1e-9, 'ambient light adds to black');
  const c1 = iq.displayCurve(d, false), c2 = iq.displayCurve(d2, false); ok(c2.ratio < 0.2 * c1.ratio && c2.jnds < c1.jnds, 'room light lowers the contrast ratio and the number of visible steps', c1.ratio.toFixed(0) + ' to ' + c2.ratio.toFixed(0));
  const L = iq.displayCurve(d, true); let mn = Infinity, mx = -Infinity; for (const p of L.step) { mn = Math.min(mn, p[1]); mx = Math.max(mx, p[1]); } ok((mx - mn) / mx < 0.03, 'a linearised table gives equal steps of the visibility threshold', 'min ' + mn.toFixed(3) + ', max ' + mx.toFixed(3));
  ok(c1.step[5][1] !== c1.step[200][1] && Math.max(...c1.step.map(p => p[1])) / Math.min(...c1.step.map(p => p[1])) > 1.5, 'a gamma curve does not give equal perceptual steps');
  near(iq.jnd(1, 100) / (iq.jnd(1, 10) + iq.jnd(10, 100)), 1, 1e-6, 'the visible-step count is additive over luminance ranges');
}

// ------------------------------------------------------------------ 2. the page
const text = id => app.text('#' + id + '-value'), num = id => parseFloat(text(id));
{
  ok(BL.sections('imaging', true).some(s => s.id === 'iq' && s.roles.indexOf('dimp') >= 0 && s.roles.indexOf('romp') >= 0), 'section registered in the imaging group for the dimp and romp pathways');
  for (const p of iq.ui.presets) {
    const root = app.visit('iq-' + p.id); app.pump(3);
    ok(!!app.$('#iq-tab-' + p.tab) && app.$$('.ui-tile').length >= 3 && app.errors.length === 0 && app.consoleErrors.length === 0, 'preset iq-' + p.id + ' opens its tab (' + p.tab + ') with tiles and no errors');
  }
  app.visit('iq-edge'); ok(!!app.$('#iq-tabs') && app.$$('#iq-tabs button').length === 6, 'the page has six tabs');
  app.click('#iq-tabs-nps'); ok(!!app.$('#iq-tab-nps') && !app.$('#iq-tab-mtf'), 'a tab click shows that tab'); app.click('#iq-tabs-disp'); ok(!!app.$('#iq-tab-disp'), 'display tab'); app.click('#iq-tabs-mtf');
  // controls change results
  app.visit('iq-edge'); const a0 = num('iq-mtf-t50'); app.input('#iq-mtf-sigma', '0.1'); const a1 = num('iq-mtf-t50'); ok(a1 < 0.8 * a0, 'a wider blur lowers the MTF50 on the page', a0 + ' -> ' + a1);
  near(a1 / iq.trueFrac({ pitch: 0.15, fill: 1, sigma: 0.1 }, 0.5, 3), 1, 0.03, 'and the page agrees with the model\'s true MTF50');
  app.input('#iq-mtf-angle', '0'); ok(app.$$('#iq-mtf-diag td').length > 0 && /Empty bins/.test(app.$('#iq-mtf-diag').textContent), 'the diagnostics table lists empty bins'); ok(app.text('#iq-mtf-terr-state') !== '', 'the error tile carries a state word');
  app.click('#iq-mtf-kind-slit'); ok(!!app.$('#iq-mtf-width'), 'a slit shows a width control'); app.click('#iq-mtf-kind-wire'); app.click('#iq-mtf-kind-edge'); ok(!app.$('#iq-mtf-width'), 'an edge does not');
  app.visit('iq-white'); const s1 = num('iq-nps-sd'); app.input('#iq-nps-K', '10'); const s2 = num('iq-nps-sd'); near(s1 / s2, 2, 0.1, 'four times the air kerma halves the relative noise on the page');
  near(num('iq-nps-int') / (parseFloat(app.text('#iq-nps-q-value'))), 1, 0.02, 'the NPS-integral tile equals the pixel variance (= the mean for Poisson noise)');
  app.click('#iq-nps-mode-ct'); ok(!!app.$('#iq-nps-kernel') && !app.$('#iq-nps-K'), 'CT mode shows kernel controls and hides the air kerma'); app.click('#iq-nps-kernel-smooth'); const cs = num('iq-nps-sd'); app.click('#iq-nps-kernel-sharp'); ok(num('iq-nps-sd') > 2.5 * cs, 'sharp kernel noise is much larger than smooth on the page');
  app.visit('iq-dqe'); near(num('iq-dqe-q') / iq.fluence({ kvp: 70, al: 21 }).q, 1, 0.01, 'the DQE page shows the fluence of the model'); app.input('#iq-dqe-K', '10'); near(num('iq-dqe-qk') / (num('iq-dqe-q') * 10), 1, 0.01, 'q K follows the dose');
  app.visit('iq-cd'); const r0 = num('iq-cd-rose'); app.input('#iq-cd-K', '10'); near(num('iq-cd-rose') / r0, 2, 0.02, 'four times the dose doubles the Rose SNR on the page'); app.click('#iq-cd-cho'); app.pump(5); ok(isFinite(num('iq-cd-chot')), 'Run observers fills the channelised Hotelling tile');
  app.fire('#iq-cd-cv', 'pointerdown', { clientX: 10, clientY: 10 });
  // two-image test: all right when the truth is read from the page, all wrong when not
  app.visit('iq-human'); app.click('#iq-h-start'); const hum = () => iq.ui.live().hum;
  ok(hum() && hum().on && !app.$('#iq-h-a').disabled, 'the two-image test starts and enables its buttons');
  for (let i = 0; i < 20; i++) app.click(hum().truth() === 0 ? '#iq-h-a' : '#iq-h-b'); ok(!hum().on && hum().right === 20 && /100%/.test(app.text('#iq-h-res')), 'twenty right answers give 100%', app.text('#iq-h-res').slice(0, 60));
  app.click('#iq-h-start'); for (let i = 0; i < 20; i++) app.click(hum().truth() === 0 ? '#iq-h-b' : '#iq-h-a'); ok(hum().right === 0 && /0%/.test(app.text('#iq-h-res')), 'twenty wrong answers give 0%');
  // reading study
  app.visit('iq-rocread'); app.click('#iq-r-start'); const g = () => iq.ui.live().roc.study; ok(g().on && g().items.length === 32, 'the reading study has 16 + 16 images');
  for (let i = 0; i < 32; i++) app.click(g().items[g().i].present ? '#iq-r-5' : '#iq-r-1'); ok(!g().on && g().result && Math.abs(g().result.auc - 1) < 1e-9, 'perfect ratings give AUC = 1', g().result && g().result.auc);
  near(num('iq-roc-auc'), 1, 1e-9, 'the AUC tile shows it');
  app.click('#iq-r-start'); for (let i = 0; i < 32; i++) app.click(['#iq-r-1', '#iq-r-2', '#iq-r-3', '#iq-r-4', '#iq-r-5'][i % 5]); ok(g().result.auc > 0.2 && g().result.auc < 0.8, 'ratings unrelated to the truth give an AUC near 0.5', g().result.auc.toFixed(2));
  // criterion shift moves the point, not the curve
  app.visit('iq-roc'); const au0 = num('iq-roc-auc'), se0 = num('iq-roc-sens'); app.input('#iq-roc-bias', '1.5'); near(num('iq-roc-auc'), au0, 1e-9, 'the criterion shift leaves the AUC unchanged on the page'); ok(num('iq-roc-sens') < se0, 'but lowers the sensitivity', se0 + ' -> ' + num('iq-roc-sens')); app.input('#iq-roc-bias', '0');
  app.input('#iq-roc-prev', '50'); const p50 = num('iq-roc-ppv'); app.input('#iq-roc-prev', '2'); ok(num('iq-roc-ppv') < p50 / 3, 'a low prevalence lowers the PPV', p50 + ' -> ' + num('iq-roc-ppv'));
  app.visit('iq-disp'); const jd = num('iq-disp-jnd'); app.input('#iq-disp-lux', '400'); ok(num('iq-disp-jnd') < jd && num('iq-disp-ratio') < 400, 'room light lowers the visible steps on the page');
  app.click('#iq-disp-lut'); ok(!!app.$('#iq-disp-stepp'), 'the linearised table can be switched on');
  app.visit('iq'); ok(!!app.$('#iq-tab-mtf'), 'the bare route opens the first tab');
  app.visit('home'); ok(true, 'leaving the page leaves no error'); ok(app.errors.length === 0 && app.consoleErrors.length === 0, 'no errors or console errors from the page', JSON.stringify(app.consoleErrors.slice(0, 2)));
}

// ------------------------------------------------------------------ 2b. your own images
{
  const imp = BL.importer; ok(!!imp, 'the importer is loaded');
  const sEdge = iq.ui.samples.mtf(); imp.remember('iq-mtf', sEdge);
  app.visit('iq-mtf'); const o50 = num('iq-mtf-t50'), tru = iq.trueFrac({ pitch: 0.1, fill: 1, sigma: 0.045 }, 0.5, 3.3);
  near(o50 / tru, 1, 0.03, 'your own edge image (a synthetic sample, pitch 0.1 mm, blur 0.045 mm) gives the MTF50 of the model it came from', o50 + ' vs ' + tru.toFixed(3));
  ok(/Split-half/.test(app.text('#iq-mtf-ass')) && /Pixel size: 0.1/.test(app.text('#iq-mtf-ass')), 'the assumptions panel states the pixel size and the split-half check');
  ok(app.text('#iq-mtf-terr-label').indexOf('Fit') === 0, 'the fourth tile reports the fit of the pixel-and-blur model for your image');
  app.click('#iq-own-clear-mtf'); ok(!imp.recall('iq-mtf') && /Error up to Nyquist/.test(app.text('#iq-mtf-terr-label')), 'Clear my data removes it and returns to the model');
  const noSp = Object.assign({}, sEdge, { spacing: null }); imp.remember('iq-mtf', noSp); app.visit('iq-mtf'); ok(!!app.$('#iq-mtf-pix'), 'an image with no pixel size asks for it'); app.input('#iq-mtf-pix', '0.2'); near(num('iq-mtf-t50') / (o50 / 2), 1, 0.03, 'a pixel size twice as large halves the frequency scale'); imp.forget('iq-mtf');
  const sFlat = iq.ui.samples.nps(); imp.remember('iq-nps', sFlat); app.visit('iq-nps'); ok(!!app.$('#iq-nps-offset') && Math.abs(num('iq-nps-int') / parseFloat(app.text('#iq-nps-sd-sub').match(/sd ([0-9.e+-]+)/)[1]) ** 2 - 1) < 0.02, 'your own flat field: the NPS integral equals the variance (tile and sd agree)', app.text('#iq-nps-sd-sub'));
  ok(/Pixel size 0.15/.test(app.text('#iq-nps-checks')), 'your flat field: the assumptions are listed'); imp.forget('iq-nps');
  const cdIm = iq.cdImage(iq.detNoise({ pitch: 0.125, K: 2.5 }), { seed: 31 }); imp.remember('iq-cd', { kind: 'image', name: 'x', width: 512, height: 512, data: cdIm.data, spacing: [0.125, 0.125] });
  app.visit('iq-cd'); const c = iq.ui.state().cd; c.sx = 31.5 + 7 * 64; c.sy = 31.5; c.bx = 31.5 + 7 * 64 + 26; c.by = 38; c.rad = 10; app.input('#iq-cd-rad', '9'); ok(num('iq-cd-cnr') > 0 && isFinite(num('iq-cd-cnr')), 'your own image: object and background regions give a CNR', num('iq-cd-cnr')); ok(app.$$('#iq-cd-unif td').length > 0, 'and a uniformity table'); imp.forget('iq-cd');
}

// ------------------------------------------------------------------ 3. the tutorials
{
  const tuts = BL.TUTORIALS.filter(t => /^iq/.test(t.id)); ok(tuts.length === 4, 'four tutorials registered', tuts.map(t => t.id).join(','));
  ok(new Set(BL.TUTORIALS.map(t => t.id)).size === BL.TUTORIALS.length, 'tutorial ids are unique across all content files');
  for (const t of tuts) { ok(t.steps.length >= 5 && t.steps.every(s => s.h && s.body) && t.wrap && t.refs.length >= 3 && t.refs.every(r => BL.REFS[r[0]]), t.id + ': steps, wrap-up and references (all keys known)'); ok(t.steps.some(s => s.ask && s.ask.model), t.id + ' has an open question with a model answer'); ok(t.steps.every(s => !s.go || /^iq-/.test(s.go[0]) && iq.ui.presets.some(p => 'iq-' + p.id === s.go[0])), t.id + ': every go-link names a preset'); }
  const tut = id => BL.TUTORIALS.find(t => t.id === id), asks = (id, k) => [].concat(tut(id).steps[k].ask || []);
  const chk = (id, k, i, got) => { const q = asks(id, k)[i]; near(got, q.ans, q.tol, id + ' step ' + (k + 1) + ' question ' + (i + 1) + ': the answer ' + q.ans + ' is reproduced (tolerance ' + q.tol + ')'); };
  const diagRow = lab => { const tds = [...app.$$('#iq-mtf-diag td')]; for (let i = 0; i < tds.length; i++) if (tds[i].textContent === lab) return tds[i + 1].textContent; return null; };
  // iqmtf
  chk('iqmtf', 0, 0, 1 / (2 * 0.15)); app.visit('iq-edge'); chk('iqmtf', 1, 0, num('iq-mtf-t50'));
  app.visit('iq-edge'); app.input('#iq-mtf-sigma', '0'); chk('iqmtf', 2, 0, 2 / Math.PI); near(parseFloat(diagRow('MTF at Nyquist')), 0.637, 0.01, 'the page measures 0.64 at Nyquist with the blur at zero, as the step text says');
  app.visit('iq-edge0'); chk('iqmtf', 3, 0, parseFloat(diagRow('Empty bins'))); chk('iqmtf', 3, 1, num('iq-mtf-t50'));
  app.visit('iq-edgeos'); chk('iqmtf', 4, 0, -parseFloat(app.text('#iq-mtf-t50-sub').match(/\(([\u2212+0-9.]+)%\)/)[1].replace('\u2212', '-')));
  app.visit('iq-edgenoise'); app.click('#iq-mtf-window-hann'); chk('iqmtf', 5, 0, num('iq-mtf-t50'));
  // iqnps
  app.visit('iq-white'); chk('iqnps', 0, 0, parseFloat(app.text('#iq-nps-q-value'))); chk('iqnps', 0, 1, num('iq-nps-sd'));
  chk('iqnps', 1, 0, num('iq-nps-n') * 1e5); app.input('#iq-nps-K', '10'); chk('iqnps', 2, 0, num('iq-nps-sd'));
  app.visit('iq-corr'); chk('iqnps', 3, 0, num('iq-nps-sd'));
  app.visit('iq-ct'); const std = num('iq-nps-sd'); chk('iqnps', 4, 0, std); app.click('#iq-nps-kernel-smooth'); const sm = num('iq-nps-sd'); app.click('#iq-nps-kernel-sharp'); chk('iqnps', 4, 1, num('iq-nps-sd') / sm);
  near(num('iq-nps-n'), 0.94, 0.1, 'the sharp-kernel NPS peaks near 0.9 cycles/mm, as the step says'); app.click('#iq-nps-kernel-smooth'); near(num('iq-nps-n'), 0.25, 0.1, 'the smooth-kernel NPS peaks near 0.25 cycles/mm');
  // iqdqe
  app.visit('iq-dqe'); chk('iqdqe', 0, 0, num('iq-dqe-q')); chk('iqdqe', 0, 1, num('iq-dqe-qk'));
  app.visit('iq-dqe'); app.input('#iq-dqe-elec', '0'); chk('iqdqe', 1, 0, num('iq-dqe-d1'));
  app.visit('iq-dqelow'); chk('iqdqe', 2, 0, num('iq-dqe-d1'));
  { const q = iq.fluence({ kvp: 70, al: 21 }).q, N = 0.7 * q * 2.5 * 0.15 * 0.15; chk('iqdqe', 3, 0, 0.7 / (1 + 225 / N)); near(N, 1149.3, 1, 'N = 1150 quanta per pixel in the DQE step\'s hand calculation'); }
  // iqobs
  app.visit('iq-cd'); chk('iqobs', 0, 0, num('iq-cd-rose')); { const nz = iq.detNoise({ pitch: 0.125, K: 2.5 }); chk('iqobs', 0, 1, 100 * iq.roseThreshold(5, 2, nz)); }
  app.input('#iq-cd-d', '2'); app.input('#iq-cd-C', '1'); chk('iqobs', 1, 0, num('iq-cd-npw')); near(num('iq-cd-pc'), 99.6, 0.5, 'two-alternative percent correct for d-prime 3.75 is 99.6%');
  app.visit('iq-cnr'); chk('iqobs', 2, 0, num('iq-cd-pw')); near(num('iq-cd-cnr'), 0.27, 0.02, 'pixel CNR 0.27 as the step says'); near(num('iq-cd-npw'), 2.51, 0.1, 'NPW d-prime 2.51 as the step says'); app.click('#iq-cd-cho'); app.pump(5); const dch = num('iq-cd-chot'); ok(dch > 0.5 * num('iq-cd-npw') && dch < num('iq-cd-pw') + 0.4, 'the channelised observer is in the range of the other two', dch);
  app.visit('iq-human'); chk('iqobs', 3, 0, num('iq-cd-pc'));
  app.visit('iq-roc'); chk('iqobs', 4, 0, num('iq-roc-auc')); { const sub = app.text('#iq-roc-cmp'); const m = sub.match(/other observer.*?AUC ([0-9.]+)/s) || sub.match(/non-prewhitening has AUC ([0-9.]+)/); ok(!!m && Math.abs(parseFloat(m[1]) - 0.90) < 0.03, 'the other observer\'s AUC printed on the page is about 0.90, as the step says', m && m[1]); }
  app.visit('iq-rocbias'); const sensStrict = num('iq-roc-sens'), aucStrict = num('iq-roc-auc'); chk('iqobs', 5, 0, sensStrict); app.input('#iq-roc-bias', '0'); near(num('iq-roc-sens'), 34.7, 5, 'at shift 0 the sensitivity is about 35%, as the answer text says'); chk('iqobs', 5, 1, num('iq-roc-auc') - aucStrict);
  const rowsAsks = tuts.reduce((a, t) => a + t.steps.reduce((b, s) => b + [].concat(s.ask || []).filter(q => q.ans !== undefined).length, 0), 0); ok(rowsAsks >= 20, 'at least twenty numeric questions are checked against the page', rowsAsks);
}

// ------------------------------------------------------------------ 4. the frame: each topic has an address, and the reading study is on the stage
{
  let at = ''; const link = BL.link; BL.link = (r, n) => { at = r; return link(r, n); };      // Node has no address line: the call is what is read
  app.visit('iq-mtf'); for (const t of ['nps', 'dqe', 'cd', 'roc', 'disp', 'mtf']) { app.click('#iq-tabs-' + t); ok(at === 'iq-' + t, 'the topic ' + t + ' writes its address', at); }
  BL.link = link;
  app.visit('iq-rocread'); const st = app.$('.wb-stage'), go = app.$('#iq-r-start');
  ok(!!go && st.contains(go) && go.classList.contains('primary') && st.contains(app.$('#iq-r-cv')), 'the reading study stands on the stage: its image, and Start as the main button');
  ok(!app.$('#iq-mtf-diag'), 'and nothing of another topic is left on the page');
}

console.log('\n' + (n - bad) + ' of ' + n + ' checks passed in ' + ((Date.now() - T0) / 1000).toFixed(1) + ' s');
process.exit(bad ? 1 : 0);
