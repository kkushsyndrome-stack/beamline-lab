/* MR physics lab, part 7: Diffusion. Pure functions live under BL.mr.diffusion (tested in tools/t_mrphys_p4.mjs); the page only calls them.

   UNITS (as the engine): b-value in s/mm2, diffusion coefficient and ADC in mm2/s (shown as x 10^-3 mm2/s), gradient in mT/m, times in ms.

   BL.mr.diffusion
     bValue(G mT/m, delta ms, Delta ms) -> s/mm2, b = GAMMA^2 G^2 delta^2 (Delta - delta/3) (NaN if Delta < delta: the pulses would overlap).
     gradientForB(b, delta, Delta) -> mT/m.   pgseTiming({ delta, Delta, rf = 3, gap = 1 }) -> { t90, t1, t2, t180, TE } (ms).
     signal(S0, b, adc) = S0 exp(-b adc).
     fit(b[], s[], { sigma }) -> { adc, s0, se, n, r2 }: log-linear least squares. With sigma (noise level in signal units) the points are
       weighted by s^2 / sigma^2 and se = 1 / sqrt(sum w (b - mean_w b)^2); without it the fit is unweighted and se comes from the residuals (n > 2).
     adcSE(b[], s[], sigma) -> se of one pixel's ADC from the true signals.
     riceMean(nu, sigma), riceSD(nu, sigma): mean and standard deviation of the magnitude of a signal nu with complex noise sigma per channel.
     expectedFit(b[], S0, adc, sigma) -> { adc, bias }: the unweighted fit to the mean magnitudes (the noise-floor bias, with no random numbers).
     simulateMagnitude(trueSignals[], sigma, rng) -> Rician draws.   adcMap(images[], b[], { threshold }) -> Float32Array (mm2/s).
     dwSignal(tissue, { TR, TE, b, adc }) = engine spin-echo signal x exp(-b adc).   lesionTissue(type, B0), LESION_TYPES, classify(...).
     tensor(l1, l2, l3) -> { md, fa, ad, rd, trace }.  adcDir([l1, l2, l3], [a, b, c]) -> ADC along a direction (cosines).  traceSignal(l, b, phi).
     roi(ph, key, erode), acquireJob(spec) / acquire(spec), roiStats(result, key), vialPhantom(n), LIMITS, CHOI.
     parseTable(importer result) -> { b[], s[], name }, resampleImage(res), sampleTable(seed), sampleImage(b, seed).
*/
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt;
  BL.mr = BL.mr || {};
  const D = BL.mr.diffusion = BL.mr.diffusion || {};
  const SEC = 'mrphys', ID = 'mrphys-diffusion-';
  const PI = Math.PI;
  const mrE = () => BL.mr;

  // ================================================================ limits and sourced values (the page reads this table)
  // Every row is a value taken from the notes file (published_mr_values.md, section E), with the key of the document to cite beside it.
  D.LIMITS = [
    { key: 'iceWater', label: 'Diffusion coefficient of water at 0 °C', value: 1.10e-3, unit: 'mm²/s', ref: 'qibadwi2022', where: 'Appendix E.1 and the ADC-bias section' },
    { key: 'adcRangeLow', label: 'Tissue ADC range quoted by the profile, lower end', value: 0.3e-3, unit: 'mm²/s', ref: 'qibadwi2022', where: 'the range of tissue ADC the profile quotes (a range, not tissue values)' },
    { key: 'adcRangeHigh', label: 'Tissue ADC range quoted by the profile, upper end', value: 3.0e-3, unit: 'mm²/s', ref: 'qibadwi2022', where: 'the range of tissue ADC the profile quotes (a range, not tissue values)' },
    { key: 'randomError', label: 'ADC random error on an ice-water phantom at the isocentre, at most', value: 2, unit: '%', ref: 'qibadwi2022', where: 'ice-water phantom tolerances' },
    { key: 'rcShort', label: 'Short-term repeatability coefficient, at most', value: 1.5e-5, unit: 'mm²/s', ref: 'qibadwi2022', where: 'ice-water phantom tolerances' },
    { key: 'wcvShort', label: 'Short-term within-subject coefficient of variation, at most', value: 0.5, unit: '%', ref: 'qibadwi2022', where: 'ice-water phantom tolerances' },
    { key: 'rcLong', label: 'Long-term repeatability coefficient, at most', value: 6.5e-5, unit: 'mm²/s', ref: 'qibadwi2022', where: 'ice-water phantom tolerances' },
    { key: 'wcvLong', label: 'Long-term within-subject coefficient of variation, at most', value: 2.2, unit: '%', ref: 'qibadwi2022', where: 'ice-water phantom tolerances' },
  ];
  D.limit = key => D.LIMITS.find(x => x.key === key) || null;
  // Normal brain ADC at 3 T, b = 0 and 1000 s/mm2, 30 healthy subjects (mean, SD; units 1e-6 mm2/s). The notes say the table layout of the source was scrambled
  // and the assignment was made from the abstract-level figures: the lab therefore shows these as "typical" teaching values only.
  D.CHOI = {
    ref: 'choi2019', unit: '10⁻⁶ mm²/s',
    rows: [['Grey matter', 977.3, 122.9, 1126.0, 142.8], ['White matter', 720.6, 21.5, 788.0, 34.8], ['Cerebrospinal fluid', 2249.0, 266.4, 2275.9, 265.1], ['Whole brain', 1114.1, 116.1, 1168.5, 128.7]],
  };

  // ================================================================ the pulsed-gradient experiment
  D.bValue = function (G, delta, Delta) {
    if (!(Delta >= delta) || !(delta >= 0) || !isFinite(G)) return NaN;
    const g = mrE().GAMMA * G * 1e-3 * delta * 1e-3;                     // rad/m
    return g * g * (Delta - delta / 3) * 1e-3 / 1e6;                       // s/m2 to s/mm2
  };
  D.gradientForB = function (b, delta, Delta) {
    if (!(Delta >= delta) || !(delta > 0) || !(b >= 0)) return NaN;
    const k = mrE().GAMMA * delta * 1e-3;
    return 1e3 * Math.sqrt(b * 1e6 / (k * k * (Delta - delta / 3) * 1e-3));
  };
  D.pgseTiming = function (o) {
    const delta = o.delta, Delta = o.Delta, rf = o.rf === undefined ? 3 : o.rf, gap = o.gap === undefined ? 1 : o.gap;
    const t90 = rf / 2, t1 = t90 + rf / 2 + gap, t180 = t1 + (Delta + delta) / 2, t2 = t1 + Delta;
    return { t90: t90, t1: t1, t2: t2, t180: t180, TE: 2 * (t180 - t90), rf: rf };
  };
  D.signal = (S0, b, adc) => S0 * Math.exp(-b * adc);

  // ================================================================ fitting
  D.fit = function (b, s, o) {
    o = o || {};
    const sg = o.sigma > 0 ? o.sigma : 0, x = [], y = [], w = [];
    for (let i = 0; i < b.length; i++) if (s[i] > 0 && isFinite(b[i]) && isFinite(s[i])) { x.push(b[i]); y.push(Math.log(s[i])); w.push(sg ? s[i] * s[i] / (sg * sg) : 1); }
    const n = x.length;
    if (n < 2) return null;
    let W = 0, xm = 0, ym = 0;
    for (let i = 0; i < n; i++) { W += w[i]; xm += w[i] * x[i]; ym += w[i] * y[i]; }
    xm /= W; ym /= W;
    let sxx = 0, sxy = 0;
    for (let i = 0; i < n; i++) { sxx += w[i] * (x[i] - xm) * (x[i] - xm); sxy += w[i] * (x[i] - xm) * (y[i] - ym); }
    if (!(sxx > 0)) return null;
    const slope = sxy / sxx, icpt = ym - slope * xm;
    let rss = 0, tss = 0;
    for (let i = 0; i < n; i++) { const r = y[i] - (icpt + slope * x[i]); rss += w[i] * r * r; tss += w[i] * (y[i] - ym) * (y[i] - ym); }
    let se = null;
    if (sg) se = 1 / Math.sqrt(sxx); else if (n > 2) se = Math.sqrt(rss / (n - 2) / sxx);
    return { adc: -slope, s0: Math.exp(icpt), se: se, n: n, r2: tss > 0 ? 1 - rss / tss : 1 };
  };
  D.adcSE = function (b, s, sigma) { const f = D.fit(b, s, { sigma: sigma }); return f ? f.se : NaN; };

  // Rician statistics. Scaled Bessel functions I0(x) exp(-x) and I1(x) exp(-x) from rational-polynomial fits (relative error about 2e-7).
  function i0e(x) {
    x = Math.abs(x);
    if (x < 3.75) { const t = (x / 3.75) * (x / 3.75); return Math.exp(-x) * (1 + t * (3.5156229 + t * (3.0899424 + t * (1.2067492 + t * (0.2659732 + t * (0.0360768 + t * 0.0045813)))))); }
    const t = 3.75 / x;
    return (1 / Math.sqrt(x)) * (0.39894228 + t * (0.01328592 + t * (0.00225319 + t * (-0.00157565 + t * (0.00916281 + t * (-0.02057706 + t * (0.02635537 + t * (-0.01647633 + t * 0.00392377))))))));
  }
  function i1e(x) {
    const ax = Math.abs(x);
    let r;
    if (ax < 3.75) { const t = (x / 3.75) * (x / 3.75); r = ax * Math.exp(-ax) * (0.5 + t * (0.87890594 + t * (0.51498869 + t * (0.15084934 + t * (0.02658733 + t * (0.00301532 + t * 0.00032411)))))); }
    else { const t = 3.75 / ax; r = (1 / Math.sqrt(ax)) * (0.39894228 + t * (-0.03988024 + t * (-0.00362018 + t * (0.00163801 + t * (-0.01031555 + t * (0.02282967 + t * (-0.02895312 + t * (0.01787654 + t * -0.00420059)))))))); }
    return x < 0 ? -r : r;
  }
  D.besselI0e = i0e; D.besselI1e = i1e;
  D.riceMean = function (nu, sigma) {
    if (!(sigma > 0)) return Math.abs(nu);
    const x = nu * nu / (4 * sigma * sigma);
    return sigma * Math.sqrt(PI / 2) * ((1 + 2 * x) * i0e(x) + 2 * x * i1e(x));
  };
  D.riceSD = function (nu, sigma) { const m = D.riceMean(nu, sigma); return Math.sqrt(Math.max(0, nu * nu + 2 * sigma * sigma - m * m)); };
  D.simulateMagnitude = function (truth, sigma, rng) {
    const out = new Float32Array(truth.length);
    for (let i = 0; i < truth.length; i++) { const a = truth[i] + sigma * rng.gauss(), c = sigma * rng.gauss(); out[i] = Math.hypot(a, c); }
    return out;
  };
  D.expectedFit = function (b, S0, adc, sigma) {
    const m = b.map(v => D.riceMean(S0 * Math.exp(-v * adc), sigma)), f = D.fit(b, m);
    return f ? { adc: f.adc, bias: (f.adc - adc) / adc, means: m } : null;
  };
  D.adcMap = function (images, b, o) {
    o = o || {};
    const n = images[0].length, K = images.length, out = new Float32Array(n), thr = o.threshold || 0;
    let xm = 0; for (let k = 0; k < K; k++) xm += b[k]; xm /= K;
    let sxx = 0; for (let k = 0; k < K; k++) sxx += (b[k] - xm) * (b[k] - xm);
    if (!(sxx > 0)) return out;
    const from = o.from || 0, to = o.to === undefined ? n : o.to;
    for (let i = from; i < to; i++) {
      if (!(images[0][i] > thr)) continue;
      let ym = 0; const ly = new Float64Array(K);
      for (let k = 0; k < K; k++) { ly[k] = Math.log(Math.max(images[k][i], 1e-30)); ym += ly[k]; }
      ym /= K;
      let sxy = 0; for (let k = 0; k < K; k++) sxy += (b[k] - xm) * (ly[k] - ym);
      out[i] = Math.max(0, -sxy / sxx);
    }
    return out;
  };

  // ================================================================ diffusion-weighted signal, lesions
  D.dwSignal = function (t, o) { return mrE().se(t, o.TR, o.TE) * Math.exp(-(o.b || 0) * (o.adc === undefined ? t.adc : o.adc)); };
  // Three kinds of bright-looking lesion for the diagnosis exercise. The factors are teaching values ("typical"), relative to white matter.
  D.LESION_TYPES = {
    restricted: { name: 'Restricted diffusion', t2f: 1.3, adcf: 0.45, text: 'Water moves less than in normal tissue: the ADC is low, so the lesion stays bright at high b and is dark on the ADC map.' },
    shine: { name: 'T2 shine-through', t2f: 3.5, adcf: 1.05, text: 'The T2 is long, so the lesion is bright before any diffusion weighting, but its ADC is normal: it is not dark on the ADC map.' },
    facilitated: { name: 'Facilitated diffusion', t2f: 5, adcf: 3.0, text: 'Water moves freely, like fluid: bright at low b, dimmer at high b and bright on the ADC map.' },
  };
  D.lesionTissue = function (type, B0) {
    const wm = mrE().tissue('wm', B0), les = mrE().tissue('lesion', B0), L = D.LESION_TYPES[type] || D.LESION_TYPES.shine;
    return Object.assign({}, les, { t2: wm.t2 * L.t2f, adc: wm.adc * L.adcf, name: L.name });
  };
  // Rule of thumb for the exercise: from the lesion's ADC relative to normal and its brightness at high b (not a clinical criterion).
  D.classify = function (adcRatio, brightHigh) {
    if (adcRatio < 0.75) return 'restricted';
    if (adcRatio > 1.35) return 'facilitated';
    return brightHigh > 1.2 ? 'shine' : 'normal';
  };

  // ================================================================ anisotropy
  D.tensor = function (l1, l2, l3) {
    const tr = l1 + l2 + l3, md = tr / 3, ss = l1 * l1 + l2 * l2 + l3 * l3;
    const fa = ss > 0 ? Math.sqrt(0.5) * Math.sqrt((l1 - l2) * (l1 - l2) + (l2 - l3) * (l2 - l3) + (l3 - l1) * (l3 - l1)) / Math.sqrt(ss) : 0;
    return { md: md, fa: fa, ad: l1, rd: (l2 + l3) / 2, trace: tr };
  };
  D.adcDir = function (l, d) {
    const n = Math.hypot(d[0], d[1], d[2]) || 1;
    return l[0] * (d[0] / n) * (d[0] / n) + l[1] * (d[1] / n) * (d[1] / n) + l[2] * (d[2] / n) * (d[2] / n);
  };
  // trace-weighted signal: the geometric mean of the signals along three orthogonal directions (turned by phi radians in the plane of the first two axes)
  D.traceSignal = function (l, b, phi) {
    const c = Math.cos(phi || 0), s = Math.sin(phi || 0), dirs = [[c, s, 0], [-s, c, 0], [0, 0, 1]];
    let lg = 0;
    for (const d of dirs) lg += -b * D.adcDir(l, d);
    return Math.exp(lg / 3);
  };

  // ================================================================ phantoms and acquisition
  const VIALS = [
    { key: 'v1', name: 'Ice water, 0 °C', adc: 1.10e-3, ref: 'qibadwi2022', sourced: true },
    { key: 'v2', name: 'Vial B (typical)', adc: 0.30e-3 }, { key: 'v3', name: 'Vial C (typical)', adc: 0.70e-3 },
    { key: 'v4', name: 'Vial D (typical)', adc: 1.60e-3 }, { key: 'v5', name: 'Vial E (typical)', adc: 2.30e-3 },
  ];
  D.VIALS = VIALS;
  D.vialPhantom = function (n) {
    n = n || 128;
    const centres = [[0, 0], [-0.5, 0.45], [0.5, 0.45], [-0.5, -0.45], [0.5, -0.45]], r = 0.27, keys = ['air'].concat(VIALS.map(v => v.key)), labels = new Uint8Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const u = 2 * (i + 0.5) / n - 1, v = 1 - 2 * (j + 0.5) / n;
      for (let k = 0; k < 5; k++) if ((u - centres[k][0]) * (u - centres[k][0]) + (v - centres[k][1]) * (v - centres[k][1]) <= r * r) labels[j * n + i] = k + 1;
    }
    return { kind: 'vials', nx: n, ny: n, fov: 200, dx: 200 / n, labels: labels, keys: keys };
  };
  // pixels of a region, shrunk by `erode` pixels so that edge pixels (partial volume, other labels) are left out
  D.roi = function (ph, key, erode) {
    const l = ph.keys.indexOf(key), n = ph.nx, m = ph.ny;
    if (l < 0) return new Int32Array(0);
    const e0 = erode === undefined ? (key === 'csf' ? 1 : 2) : erode;
    for (let e = e0; e >= 0; e--) {
      let cur = new Uint8Array(n * m);
      for (let i = 0; i < n * m; i++) cur[i] = ph.labels[i] === l ? 1 : 0;
      for (let pass = 0; pass < e; pass++) {
        const nxt = new Uint8Array(n * m);
        for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
          if (!cur[j * n + i]) continue;
          nxt[j * n + i] = (i > 0 && cur[j * n + i - 1] && i < n - 1 && cur[j * n + i + 1] && j > 0 && cur[(j - 1) * n + i] && j < m - 1 && cur[(j + 1) * n + i]) ? 1 : 0;
        }
        cur = nxt;
      }
      const idx = []; for (let i = 0; i < n * m; i++) if (cur[i]) idx.push(i);
      if (idx.length >= 6 || e === 0) return Int32Array.from(idx);
    }
    return new Int32Array(0);
  };
  // spec: { object: 'head' | 'vials', B0, bs[], snr, seed, TR = 5000, TE = 80, n = 128, lesion: { u, v, r }, lesionType, noise = true }
  D.acquireJob = function (spec) {
    const mr = mrE(), n = spec.n || 96, bs = spec.bs.slice(), TR = spec.TR || 5000, TE = spec.TE || 80, st = { images: [], clean: [] };
    const steps = [];
    steps.push(() => {
      let ph, vals = {}, adc = {}, info = {};
      if (spec.object === 'vials') {
        ph = D.vialPhantom(n);
        for (const v of VIALS) { vals[v.key] = Math.exp(-TE / 500); adc[v.key] = v.adc; info[v.key] = { name: v.name, sourced: !!v.sourced }; }
        vals.air = 0; adc.air = 0; info.air = { name: 'Air (noise only)' };
        st.ref = vals.v1;
      } else {
        const les = spec.lesion === false ? false : Object.assign({ u: 0.30, v: 0.30, r: 0.13 }, spec.lesion || {}), ck = n + '|' + JSON.stringify(les);
        D._ph = D._ph || {};
        ph = D._ph[ck] || (D._ph[ck] = mr.phantom('head', n, { lesion: les }));            // the label map is read-only, so one copy serves every run
        const rows = {}; for (const t of mr.tissues(spec.B0 || 3)) rows[t.key] = t;
        if (spec.lesionType) rows.lesion = D.lesionTissue(spec.lesionType, spec.B0 || 3);
        for (const k of ph.keys) {
          const t = rows[k];
          if (!t || k === 'fat' || k === 'bone') { vals[k] = 0; adc[k] = 0; info[k] = { name: k === 'fat' ? 'Fat (suppressed)' : k === 'bone' ? 'Bone (no signal)' : 'Air' }; continue; }
          vals[k] = mr.se(t, TR, TE); adc[k] = t.adc; info[k] = { name: t.name, sourced: false };
        }
        st.ref = vals.wm;
      }
      st.ph = ph; st.vals = vals; st.adc = adc; st.info = info; st.sigma = spec.noise === false ? 0 : st.ref / (spec.snr || 25);
      st.adcTrue = new Float32Array(ph.nx * ph.ny);
      for (let i = 0; i < st.adcTrue.length; i++) st.adcTrue[i] = adc[ph.keys[ph.labels[i]]] || 0;
    });
    bs.forEach((b, k) => steps.push(() => {
      const ph = st.ph, clean = mr.render(ph, key => st.vals[key] * Math.exp(-b * st.adc[key]));
      const re = Float64Array.from(clean), im = new Float64Array(clean.length);
      if (st.sigma > 0) mr.noise(re, im, st.sigma, mr.rng((spec.seed || 1) * 1009 + k * 7919 + 17));
      const mag = new Float32Array(clean.length);
      for (let i = 0; i < mag.length; i++) mag[i] = Math.hypot(re[i], im[i]);
      st.clean.push(clean); st.images.push(mag);
    }));
    steps.push(() => { st.map = D.adcMap(st.images, bs, { threshold: 4 * (st.sigma || 0) }); });
    let k = 0;
    const J = {
      spec: spec, bs: bs, done: false, result: null,
      step() { if (J.done) return true; steps[k++](); if (k >= steps.length) { J.done = true; J.result = Object.assign({ bs: bs, spec: spec }, st); return true; } return false; },
    };
    return J;
  };
  D.acquire = function (spec) { const J = D.acquireJob(spec); while (!J.step()); return J.result; };
  D.roiStats = function (res, key, erode) {
    const idx = D.roi(res.ph, key, erode), vals = new Float32Array(idx.length);
    for (let i = 0; i < idx.length; i++) vals[i] = res.map[idx[i]];
    const s = mrE().stats(vals), per = res.images.map(im => { let a = 0; for (let i = 0; i < idx.length; i++) a += im[idx[i]]; return idx.length ? a / idx.length : NaN; });
    const adcT = res.adc[key], se = adcT > 0 && res.sigma > 0 ? D.adcSE(res.bs, res.bs.map(b => res.vals[key] * Math.exp(-b * adcT)), res.sigma) : NaN;
    return { n: idx.length, mean: s.mean, sd: s.sd, trueAdc: adcT, bias: adcT > 0 ? (s.mean - adcT) / adcT : NaN, se: se, signal: per };
  };

  // ================================================================ own data
  // An importer table result (with a column map, or two plain columns) as arrays of b-value and signal.
  D.parseTable = function (res) {
    let b, s;
    if (res && res.map && res.map.b && res.map.sig) { b = res.map.b.values; s = res.map.sig.values; }
    else if (res && res.columns && res.columns.length >= 2) { b = res.rows.map(r => r[0]); s = res.rows.map(r => r[1]); }
    else throw new Error('Choose a column of b-values and a column of signal.');
    const idx = []; for (let i = 0; i < b.length; i++) if (typeof b[i] === 'number' && typeof s[i] === 'number' && isFinite(b[i]) && isFinite(s[i]) && b[i] >= 0) idx.push(i);
    idx.sort((p, q) => b[p] - b[q]);
    const out = { b: idx.map(i => b[i]), s: idx.map(i => s[i]), name: (res && res.name) || 'my table', fromSample: !!(res && res.fromSample) };
    if (out.b.length < 2) throw new Error('At least two rows with a b-value and a signal are needed.');
    if (out.b[0] === out.b[out.b.length - 1]) throw new Error('The b-values are all the same: a fit needs at least two different values.');
    return out;
  };
  // an imported image reduced to at most 128 x 128 by averaging blocks (the lab keeps images small)
  D.resampleImage = function (res) {
    const w = res.width, hh = res.height, f = Math.max(1, Math.ceil(Math.max(w, hh) / 128)), nw = Math.floor(w / f), nh = Math.floor(hh / f);
    if (!(nw >= 4 && nh >= 4)) throw new Error('The image is too small to use.');
    const out = new Float32Array(nw * nh);
    for (let j = 0; j < nh; j++) for (let i = 0; i < nw; i++) {
      let a = 0; for (let q = 0; q < f; q++) for (let p = 0; p < f; p++) a += res.data[(j * f + q) * w + i * f + p];
      out[j * nw + i] = a / (f * f);
    }
    return { nx: nw, ny: nh, data: out, dx: res.spacing && res.spacing[0] > 0 ? res.spacing[0] * f : 1 };
  };
  // synthetic samples, labelled as such wherever they are shown
  D.sampleTable = function (seed) {
    const rng = mrE().rng(seed || 5), rows = [];
    for (const b of [0, 100, 250, 500, 750, 1000, 1500, 2000]) rows.push([b, +(1000 * Math.exp(-b * 0.85e-3) * (1 + 0.025 * rng.gauss())).toFixed(1)]);
    return { kind: 'table', name: 'Synthetic signal against b-value (not a measurement)', columns: [{ name: 'b-value', unit: 's/mm2' }, { name: 'signal', unit: 'a.u.' }], rows: rows, fromSample: true, meta: { format: 'synthetic', delimiter: 'tab', header: true } };
  };
  D.sampleImage = function (b, seed) {
    const r = D.acquire({ object: 'vials', bs: [b || 0], snr: 25, seed: seed || 3, n: 64 });
    return { kind: 'image', name: 'Synthetic vial phantom at b = ' + (b || 0) + ' s/mm2 (not a measurement)', width: 64, height: 64, data: r.images[0], spacing: [r.ph.dx, r.ph.dx], fromSample: true, meta: { format: 'synthetic' } };
  };

  // ================================================================ the part
  const fx = (v, d) => fmt.fix(v, d === undefined ? 2 : d);
  const adc3 = v => (isFinite(v) ? fmt.fix(v * 1e3, 3) : '–');
  const U = () => BL.ui;
  BL.addRefs({
    choi2019: { kind: 'paper', free: true, cite: 'Choi Y, et al. (2019). Analysis of apparent diffusion coefficients of the brain in healthy controls: ss-EPI vs rs-EPI. Korean Journal of Radiology 20(7), 1138-1145. doi:10.3348/kjr.2018.0899.' },
  });
  const OWN = { table: null, images: [] };                // the trainee's data, for this session only
  D.own = OWN;

  function limitLine(key, o) {
    const L = D.limit(key), M = BL.mrphys;
    o = o || {};
    const val = Array.isArray(L.value) ? L.value.map(v => adc3(v)).join(' to ') : (L.unit === 'mm²/s' ? (L.value >= 1e-4 ? adc3(L.value) + ' × 10⁻³' : fmt.sig(L.value * 1e5, 3) + ' × 10⁻⁵') : fmt.sig(L.value, 3)) ;
    return h('li', { id: ID + 'limit-' + key, 'data-limit': key }, h('span', { class: 'mrphys-lim-v' }, val + ' ' + L.unit + ' '), L.label + '. ', M.cite(L.ref, L.where));
  }

  function predictBox(ctx, id, prompt, unit, tol, format, actual, after) {
    const ui = U(), p = ui.predict({ id: id, prompt: prompt, unit: unit, tolerance: tol, format: format });
    const btn = ui.button({ id: id + '-reveal', label: 'Show the answer', size: 'small', kind: 'quiet', icon: 'eye', onClick: () => { const a = actual(); const r = p.reveal(a); if (after) after(a, r); } });
    return { p: p, btn: btn, el: h('div', { class: 'mrphys-pred' }, p.el, btn) };
  }
  const trio = () => h('div', { class: 'mrphys-diffusion-trio' });
  const cap = (txt, id) => h('div', { class: 'mrphys-cap', id: id || null, text: txt });
  const panel = (title, body, id, span) => U().panel(title, body, { id: id, span: span });

  // ---------------------------------------------------------------- set-up 1: the b-value
  function buildB(wb, ctx) {
    const ui = U(), M = BL.mrphys, mr = mrE(), S = { G: 30, delta: 10, Delta: 25, tissue: 'wm', revealed: false, hi: 'none' };
    D.state = S;
    const S0 = { delta: S.delta, Delta: S.Delta };
    const ice = { key: 'ice', name: 'Ice water, 0 °C', adc: D.limit('iceWater').value };
    const tissues = () => { const t = mr.tissues(1.5).filter(x => ['wm', 'gm', 'csf'].indexOf(x.key) >= 0); return t.concat([ice]); };
    const adcOf = () => (tissues().find(t => t.key === S.tissue) || ice).adc;
    const sd = ctx.own(M.seqDiagram(null, { id: ID + 'seq', rows: ['rf', 'gdw', 'sig'], names: { rf: 'RF', gdw: 'Diffusion', sig: 'Signal' }, label: 'Pulsed-gradient spin-echo sequence' }));
    const chart = ctx.own(new BL.Chart(h('div', { id: ID + 'chart-b' }), { aspect: 0.5, maxH: 320, minH: 200 }));
    const tiles = {
      b: ui.tile({ id: ID + 'tile-b', label: 'b-value', unit: 's/mm²', help: 'b = γ² G² δ² (Δ − δ/3): the weighting by diffusion, in seconds per square millimetre.' }),
      te: ui.tile({ id: ID + 'tile-te', label: 'Shortest echo time for these pulses', unit: 'ms', sub: 'two pulses either side of the 180° pulse' }),
      g: ui.tile({ id: ID + 'tile-g1000', label: 'Gradient that would give b = 1000', unit: 'mT/m', sub: 'for the pulse widths set' }),
      sig: ui.tile({ id: ID + 'tile-sig', label: 'Signal kept by the chosen tissue', unit: '%', sub: 'predict first, then show the answer' }),
    };
    const hint = h('p', { class: 'mrphys-note', id: ID + 'warn' });
    function seqSet() {
      const Dl = Math.max(S.Delta, S.delta), tm = D.pgseTiming({ delta: S.delta, Delta: Dl }), items = [];
      const hi = S.hi === 'grad' ? ['g1', 'g2'] : S.hi === 'rf' ? ['rf90', 'rf180'] : [];
      items.push({ row: 'rf', t0: tm.t90 - 1.5, t1: tm.t90 + 1.5, kind: 'sinc', amp: 0.7, key: 'rf90', label: '90°' });
      items.push({ row: 'gdw', t0: tm.t1, t1: tm.t1 + S.delta, kind: 'trap', amp: 0.7, key: 'g1', label: 'δ ' + fx(S.delta, 1) + ' ms', showLabel: true });
      items.push({ row: 'rf', t0: tm.t180 - 1.5, t1: tm.t180 + 1.5, kind: 'sinc', amp: 1, key: 'rf180', label: '180°' });
      items.push({ row: 'gdw', t0: tm.t2, t1: tm.t2 + S.delta, kind: 'trap', amp: 0.7, key: 'g2', label: 'δ' });
      items.push({ row: 'sig', t0: tm.t90 + tm.TE - 5, t1: tm.t90 + tm.TE + 5, kind: 'echo', amp: 0.8, key: 'echo', label: 'Echo' });
      sd.set({ duration: tm.t90 + tm.TE + 8, items: items, spans: [{ t0: tm.t1, t1: tm.t2, label: 'Δ ' + fx(Dl, 1) + ' ms (start to start)' }], note: 'TE ' + fx(tm.TE, 1) + ' ms' });
      sd.highlight(hi);
      return tm;
    }
    function update() {
      const b = D.bValue(S.G, S.delta, S.Delta), tm = seqSet(), adc = adcOf();
      tiles.b.update({ value: isFinite(b) ? b : null, state: isFinite(b) ? '' : 'bad', stateLabel: 'Pulses overlap', sub: isFinite(b) ? 'ADC-weighting of the sequence' : 'Δ must be at least δ' });
      tiles.te.update({ value: tm.TE });
      const g1 = D.gradientForB(1000, S.delta, Math.max(S.Delta, S.delta));
      tiles.g.update({ value: g1, state: g1 > 80 ? 'warn' : '', stateLabel: 'High' });
      tiles.sig.update({ value: S.revealed && isFinite(b) ? 100 * Math.exp(-b * adc) : null, sub: S.revealed ? 'S(b) / S(0) = exp(−b × ADC), ADC ' + adc3(adc) + ' × 10⁻³ mm²/s' : 'predict first, then show the answer' });
      hint.textContent = isFinite(b) ? '' : 'The second pulse starts before the first has ended (Δ is less than δ), so this formula does not apply. Make Δ at least δ.';
      const series = tissues().slice(0, 4).map((t, i) => ({ name: t.name + (t.key === 'ice' ? '' : ' (typical)'), color: ui.SERIES[i], pts: [0, 250, 500, 750, 1000, 1500, 2000, 2500, 3000].map(x => [x, Math.exp(-x * t.adc)]), type: 'line' }));
      chart.set({ x: { label: 'b-value', unit: 's/mm²', min: 0, max: 3000 }, y: { label: 'Signal, relative to b = 0', log: true, min: 0.01, max: 1 }, series: series, marks: isFinite(b) && b <= 3000 ? [{ x: b, label: 'b' }] : [],
        label: 'Signal against b-value on a logarithmic axis: straight lines whose slope is minus the ADC.' });
      if (isFinite(b)) {
        // What the trainee now has to do: the page opens at G 30 mT/m, δ 10 ms, Δ 25 ms (b about 140 s/mm²), which already keeps the
        // gradient at 40 mT/m or less, and it used to tick "open the page" while it was opening. Now the first step is a change to the
        // pulse width or spacing (the only way to a b of 1000 under 40 mT/m), the second is b of 500 or more with the gradient kept
        // down (the start has neither), and the third is the goal. Re-entering the present values changes nothing.
        const BM = 'mrphys-diffusion-bvalue';
        if (S.delta !== S0.delta || S.Delta !== S0.Delta) BL.missions.step(BM, 0);
        if (S.G <= 40 && b >= 500) BL.missions.step(BM, 1);
        const err = Math.abs(b - 1000) / 1000;
        if (S.G <= 40 && err <= 0.03) {
          const stars = err <= 0.01 && tm.TE <= 56 ? 3 : err <= 0.01 ? 2 : 1;
          BL.missions.step(BM, 2); BL.missions.complete(BM, { stars: stars, value: b, unit: 's/mm²', note: 'b reached with G ' + fx(S.G, 0) + ' mT/m, TE ' + fx(tm.TE, 1) + ' ms' });
        }
      }
    }
    const ctl = {
      g: ui.slider({ id: ID + 'g', label: 'Gradient amplitude, G', unit: 'mT/m', min: 0, max: 80, step: 1, value: S.G, onChange: v => { S.G = v; update(); } }),
      d: ui.slider({ id: ID + 'delta', label: 'Pulse width, δ', unit: 'ms', min: 1, max: 40, step: 0.5, value: S.delta, onChange: v => { S.delta = v; update(); } }),
      D: ui.slider({ id: ID + 'bigdelta', label: 'Pulse spacing, Δ (start to start)', unit: 'ms', min: 2, max: 80, step: 0.5, value: S.Delta, onChange: v => { S.Delta = v; update(); } }),
      t: ui.select({ id: ID + 'tissue', label: 'Tissue', items: tissues().map(t => [t.key, t.name]), value: S.tissue, onChange: v => { S.tissue = v; update(); } }),
      hi: ui.seg({ id: ID + 'hi', label: 'Highlight on the diagram', items: [['none', 'None'], ['grad', 'Gradient pulses'], ['rf', 'RF pulses']], value: S.hi, onChange: v => { S.hi = v; update(); } }),
    };
    wb.rail.appendChild(ui.group('Diffusion gradient pulses', [ctl.g, ctl.d, ctl.D, ctl.hi]));
    wb.rail.appendChild(ui.group('Tissue', [ctl.t, h('p', { class: 'ui-hint' }, 'ADC of the tissues is typical, except ice water. ', M.cite('qibadwi2022', 'Appendix E.1'))]));
    const pb = predictBox(ctx, ID + 'pred-b', 'Before the answer is shown: what percentage of its b = 0 signal will the chosen tissue keep at this b-value?', '%', 5, v => fx(v, 1),
      () => 100 * Math.exp(-D.bValue(S.G, S.delta, Math.max(S.Delta, S.delta)) * adcOf()), () => { S.revealed = true; update(); });
    wb.rail.appendChild(ui.group('Predict', [pb.el]));
    wb.stage.appendChild(sd.el);
    for (const k of ['b', 'te', 'g', 'sig']) wb.tiles.appendChild(tiles[k]);
    wb.panels.appendChild(panel('Signal against b-value', [chart.el, hint], ID + 'chart-panel'));
    wb.panels.appendChild(panel('Reference value', h('ul', { class: 'mrphys-lims' }, limitLine('iceWater'), limitLine('adcRangeLow'), limitLine('adcRangeHigh')), ID + 'ref-panel'));
    update();
  }

  // ---------------------------------------------------------------- set-up 2: ADC maps, fit and noise floor
  function buildAdc(wb, ctx) {
    const ui = U(), M = BL.mrphys, mr = mrE();
    const S = { object: 'vials', B0: 3, bhigh: 1000, three: false, snr: 25, seed: 1, roi: 'v1', res: null, job: null, floorB: null, floorSnr: null, ownRoi: 6, ownX: 0, ownY: 0 };
    D.state = S;
    const views = {
      b0: ctx.own(M.imageView(null, { id: ID + 'img0', label: 'Image at b = 0', unit: 'a.u.', maxH: 300 })),
      bh: ctx.own(M.imageView(null, { id: ID + 'imgb', label: 'Diffusion-weighted image', unit: 'a.u.', maxH: 300 })),
      adc: ctx.own(M.imageView(null, { id: ID + 'adcmap', label: 'ADC map', unit: '× 10⁻³ mm²/s', maxH: 300, format: v => fmt.fix(v, 3) })),
    };
    const capB0 = cap('b = 0', ID + 'cap0'), capBH = cap('', ID + 'capb'), capAdc = cap('ADC map (× 10⁻³ mm²/s)', ID + 'capadc');
    const t = trio();
    for (const [c, v] of [[capB0, views.b0], [capBH, views.bh], [capAdc, views.adc]]) t.appendChild(h('div', { class: 'mrphys-diffusion-cell' }, c, v.el));
    wb.stage.appendChild(t);
    const status = h('div', { class: 'wb-stage-foot', id: ID + 'status', text: 'Working…' }); wb.stageEl && wb.stageEl.appendChild(status);
    const tiles = {
      fit: ui.tile({ id: ID + 'tile-fit', label: 'Fitted ADC, region mean', unit: '× 10⁻³ mm²/s' }),
      tru: ui.tile({ id: ID + 'tile-true', label: 'True ADC of the region', unit: '× 10⁻³ mm²/s' }),
      bias: ui.tile({ id: ID + 'tile-bias', label: 'Difference from the true ADC', unit: '%' }),
      exp: ui.tile({ id: ID + 'tile-exp', label: 'Expected bias from the noise floor alone', unit: '%', sub: 'fit to the mean magnitudes, no random numbers', help: 'The magnitude of noise-only data is not zero (it averages 1.25 σ), so a weak signal at high b sits above where it should. The fit then reads a flatter decay and the ADC comes out low.' }),
      se: ui.tile({ id: ID + 'tile-se', label: 'Uncertainty of one pixel, 1 SD', unit: '× 10⁻³ mm²/s' }),
      floor: ui.tile({ id: ID + 'tile-floor', label: 'Signal at the highest b ÷ noise', sub: 'near or below 3, the floor matters' }),
    };
    const roiTable = ui.table({ id: ID + 'roitable', columns: [{ key: 'name', label: 'Region' }, { key: 'tru', label: 'True ADC (×10⁻³)', num: true }, { key: 'fit', label: 'Fitted mean (×10⁻³)', num: true }, { key: 'sd', label: 'SD in region (×10⁻³)', num: true }, { key: 'bias', label: 'Difference (%)', num: true }], rows: [] });
    const chart = ctx.own(new BL.Chart(h('div', { id: ID + 'chart-adc' }), { aspect: 0.55, maxH: 320, minH: 200 }));
    const bs = () => { const hi = S.bhigh; return S.three ? [0, Math.round(hi / 2), hi] : [0, hi]; };
    const roiItems = () => (S.object === 'vials' ? D.VIALS.map(v => [v.key, v.name]) : S.object === 'mine' ? [['mine', 'Square region of my images']] : [['wm', 'White matter'], ['gm', 'Grey matter'], ['csf', 'Cerebrospinal fluid'], ['lesion', 'Lesion'], ['muscle', 'Muscle']]);
    let roiSel = null;
    function setRoiItems() {
      const items = roiItems();
      if (!items.some(x => x[0] === S.roi)) S.roi = items[0][0];
      if (roiSel) { roiSel.setItems ? roiSel.setItems(items) : null; }
    }
    function mineStack() {
      const im = OWN.images.slice().sort((p, q) => p.b - q.b), nx = im[0].nx, ny = im[0].ny;
      const thr = 0.15 * Math.max.apply(null, Array.from(im[0].data));
      const map = D.adcMap(im.map(x => x.data), im.map(x => x.b), { threshold: thr });
      return { im: im, nx: nx, ny: ny, map: map, bs: im.map(x => x.b) };
    }
    function ownCompatible() { return OWN.images.length >= 2 && OWN.images.every(x => x.nx === OWN.images[0].nx && x.ny === OWN.images[0].ny) && new Set(OWN.images.map(x => x.b)).size >= 2; }
    function show(res) {
      S.res = res;
      const first = res.images[0], last = res.images[res.images.length - 1];
      const nx = res.ph.nx, dx = res.ph.dx, win = { lo: 0, hi: Math.max.apply(null, Array.from(res.clean[0])) * 1.1 };
      views.b0.set({ data: first, nx: nx, ny: res.ph.ny, dx: dx }); views.b0.setWindow(win.lo, win.hi);
      views.bh.set({ data: last, nx: nx, ny: res.ph.ny, dx: dx }); views.bh.setWindow(win.lo, win.hi);
      const m = new Float32Array(res.map.length); for (let i = 0; i < m.length; i++) m[i] = res.map[i] * 1e3;
      views.adc.set({ data: m, nx: nx, ny: res.ph.ny, dx: dx }); views.adc.setWindow(0, 3.5);
      capB0.textContent = 'b = ' + res.bs[0] + ' s/mm²'; capBH.textContent = 'b = ' + res.bs[res.bs.length - 1] + ' s/mm² (trace-weighted)';
      status.textContent = (res.spec.object === 'vials' ? 'Vial phantom' : 'Head slice') + ', ' + res.bs.length + ' b-values (' + res.bs.join(', ') + ' s/mm²), SNR ' + fx(res.spec.snr, 0) + ' at b = 0 in the reference region.';
      tables(res);
    }
    function showMine() {
      const m = mineStack(), ims = m.im;
      S.res = { mine: true, bs: m.bs, ph: { nx: m.nx, ny: m.ny, keys: ['air', 'mine'], labels: new Uint8Array(m.nx * m.ny) }, images: ims.map(x => x.data), map: m.map };
      const lo = ims[0].data, hi = ims[ims.length - 1].data, mx = Math.max.apply(null, Array.from(lo));
      views.b0.set({ data: lo, nx: m.nx, ny: m.ny, dx: ims[0].dx }); views.b0.setWindow(0, mx * 1.05);
      views.bh.set({ data: hi, nx: m.nx, ny: m.ny, dx: ims[0].dx }); views.bh.setWindow(0, mx * 1.05);
      const mm = new Float32Array(m.map.length); for (let i = 0; i < mm.length; i++) mm[i] = m.map[i] * 1e3;
      views.adc.set({ data: mm, nx: m.nx, ny: m.ny, dx: ims[0].dx }); views.adc.setWindow(0, 3.5);
      capB0.textContent = 'b = ' + m.bs[0] + ' s/mm² (yours)'; capBH.textContent = 'b = ' + m.bs[m.bs.length - 1] + ' s/mm² (yours)';
      status.textContent = 'Your ' + ims.length + ' images, b-values ' + m.bs.join(', ') + ' s/mm² as you typed them. The same fit as the simulated data, with no assumption about noise.';
      const x0 = Math.max(0, Math.round(m.nx / 2 + S.ownX - S.ownRoi)), y0 = Math.max(0, Math.round(m.ny / 2 + S.ownY - S.ownRoi)), vals = [];
      for (let j = y0; j < Math.min(m.ny, y0 + 2 * S.ownRoi); j++) for (let i = x0; i < Math.min(m.nx, x0 + 2 * S.ownRoi); i++) if (m.map[j * m.nx + i] > 0) vals.push(m.map[j * m.nx + i]);
      const st = mr.stats(Float64Array.from(vals));
      const sigs = ims.map(x => { let a = 0, n = 0; for (let j = y0; j < Math.min(m.ny, y0 + 2 * S.ownRoi); j++) for (let i = x0; i < Math.min(m.nx, x0 + 2 * S.ownRoi); i++) { a += x.data[j * m.nx + i]; n++; } return n ? a / n : NaN; });
      const f = D.fit(m.bs, sigs);
      tiles.fit.update({ value: isFinite(st.mean) ? st.mean * 1e3 : null, sub: 'mean of the pixel fits in the square, SD ' + adc3(st.sd) + ', ' + st.n + ' pixels' });
      tiles.tru.update({ value: null, sub: 'unknown for your images' });
      tiles.bias.update({ value: null }); tiles.exp.update({ value: null });
      tiles.se.update({ value: f && f.se !== null ? f.se * 1e3 : null, sub: f && f.se !== null ? 'from the scatter of your points about the fit (fit to the region-mean signal: ADC ' + adc3(f.adc) + ')' : 'needs three or more b-values' });
      tiles.floor.update({ value: null });
      chart.set({ x: { label: 'b-value', unit: 's/mm²', min: 0, max: Math.max(1, m.bs[m.bs.length - 1]) }, y: { label: 'Signal in the square, a.u.', log: true }, series: [{ name: 'Your region mean', color: '--s1', pts: m.bs.map((b, i) => [b, sigs[i]]), markers: true }]
        .concat(f ? [{ name: 'Fit', color: '--s2', dash: [4, 3], pts: [0, m.bs[m.bs.length - 1]].map(b => [b, f.s0 * Math.exp(-f.adc * b)]) }] : []), label: 'Region-mean signal of your images against b-value, with the log-linear fit.' });
      roiTable.setRows([{ name: 'Square region of my images', tru: '–', fit: adc3(st.mean), sd: adc3(st.sd), bias: '–' }]);
    }
    function tables(res) {
      const keys = S.object === 'vials' ? D.VIALS.map(v => v.key) : ['wm', 'gm', 'csf', 'lesion', 'muscle'];
      const rows = keys.map(k => { const r = D.roiStats(res, k); return { name: (res.info[k] || {}).name || k, tru: adc3(r.trueAdc), fit: adc3(r.mean), sd: adc3(r.sd), bias: fx(100 * r.bias, 1) }; });
      roiTable.setRows(rows);
      const r = D.roiStats(res, S.roi), sg = res.sigma, T = r.trueAdc, S0 = res.vals[S.roi], bsv = res.bs;
      const ex = D.expectedFit(bsv, S0, T, sg), hiSig = S0 * Math.exp(-bsv[bsv.length - 1] * T);
      tiles.fit.update({ value: r.mean * 1e3, sub: 'mean of the pixel fits, ' + r.n + ' pixels, SD ' + adc3(r.sd) });
      tiles.tru.update({ value: T * 1e3, sub: (res.info[S.roi] || {}).sourced ? 'ice water at 0 °C, ' + BL.mrphys.citeText('qibadwi2022', 'Appendix E.1') : 'typical teaching value' });
      tiles.bias.update({ value: 100 * r.bias, state: Math.abs(r.bias) > 0.1 ? 'warn' : '', stateLabel: 'Off' });
      tiles.exp.update({ value: ex ? 100 * ex.bias : null, state: ex && Math.abs(ex.bias) > 0.03 ? 'warn' : 'good', stateLabel: ex && Math.abs(ex.bias) > 0.03 ? 'Floor bias' : 'Small' });
      tiles.se.update({ value: r.se * 1e3, sub: 'propagated from the noise level and the true signals' });
      tiles.floor.update({ value: sg > 0 ? hiSig / sg : null, state: sg > 0 && hiSig / sg < 3 ? 'warn' : '', stateLabel: 'Near the floor' });
      const grid = []; const b1 = bsv[bsv.length - 1];
      for (let i = 0; i <= 24; i++) grid.push(b1 * i / 24);
      chart.set({ x: { label: 'b-value', unit: 's/mm²', min: 0, max: b1 }, y: { label: 'Signal, relative to the reference b = 0 signal', log: true, min: Math.max(1e-3, sg / res.ref * 0.5) },
        series: [{ name: 'True decay', color: '--s1', pts: grid.map(b => [b, S0 * Math.exp(-b * T) / res.ref]) },
          { name: 'Mean magnitude with noise', color: '--s2', dash: [4, 3], pts: grid.map(b => [b, D.riceMean(S0 * Math.exp(-b * T), sg) / res.ref]) },
          { name: 'Measured region mean', color: '--s3', markers: true, pts: bsv.map((b, i) => [b, r.signal[i] / res.ref]) }],
        label: 'Signal against b-value for the chosen region: the true decay, the mean magnitude with noise (flattening at the noise floor) and the measured means.' });
      if (res.spec.object !== 'mine') missions(ex);
    }
    function missions(ex) {
      const M2 = 'mrphys-diffusion-floor';
      if (!ex) return;
      if (S.floorB === null && ex.bias <= -0.15) { S.floorB = S.bhigh; S.floorSnr = S.snr; BL.missions.step(M2, 0); BL.missions.progress(M2, 0.5, 'floor shown; now correct it'); }
      if (S.floorB !== null && Math.abs(ex.bias) <= 0.03 && S.bhigh >= S.floorB && S.snr > S.floorSnr) {
        BL.missions.step(M2, 1);
        BL.missions.complete(M2, { stars: Math.abs(ex.bias) <= 0.01 && S.bhigh >= 3000 ? 3 : Math.abs(ex.bias) <= 0.01 ? 2 : 1, value: 100 * ex.bias, unit: '%', note: 'bias after raising the SNR at b = ' + S.bhigh });
      }
    }
    function run() {
      if (S.job) S.job.stop();
      S.res = null;
      if (S.object === 'mine') { if (ownCompatible()) { showMine(); status.dataset.ready = '1'; } else status.textContent = 'Load at least two of your images of the same size, with different b-values, to use them here.'; return; }
      status.textContent = 'Working…'; status.dataset.ready = '';
      const J = D.acquireJob({ object: S.object, B0: S.B0, bs: bs(), snr: S.snr, seed: S.seed, TR: 5000, TE: 80 });
      S.job = ctx.work(() => J.step(), { budget: 8, onDone: () => { show(J.result); status.dataset.ready = '1'; } });
    }
    function setObject(v) {
      S.object = v; setRoiItems(); rebuildRoi(); run();
    }
    const ctl = {
      obj: ui.seg({ id: ID + 'object', label: 'Object', items: [['vials', 'Vial phantom'], ['head', 'Head slice'], ['mine', 'My images']], value: S.object, onChange: setObject }),
      field: ui.seg({ id: ID + 'field', label: 'Field strength (head slice)', items: [[1.5, '1.5 T'], [3, '3 T']], value: S.B0, onChange: v => { S.B0 = +v; run(); } }),
      bh: ui.slider({ id: ID + 'bhigh', label: 'Highest b-value', unit: 's/mm²', min: 200, max: 6000, step: 50, value: S.bhigh, onChange: v => { S.bhigh = v; run(); } }),
      three: ui.toggle({ id: ID + 'three', label: 'Add a middle b-value', value: S.three, onChange: v => { S.three = !!v; run(); } }),
      snr: ui.slider({ id: ID + 'snr', label: 'Signal-to-noise ratio at b = 0', unit: '', min: 3, max: 300, step: 1, log: true, value: S.snr, onChange: v => { S.snr = v; run(); }, help: 'Signal of the reference region (ice water in the vials, white matter in the head) at b = 0, divided by the noise standard deviation of each channel.' }),
      seed: ui.button({ id: ID + 'seed', label: 'New noise', size: 'small', kind: 'quiet', icon: 'repeat', onClick: () => { S.seed++; run(); } }),
    };
    const roiBox = h('div', { id: ID + 'roi-box' });
    function rebuildRoi() {
      BL.clear(roiBox);
      roiSel = ui.select({ id: ID + 'roi', label: 'Region read by the tiles', items: roiItems(), value: S.roi, onChange: v => { S.roi = v; if (S.res && !S.res.mine) tables(S.res); } });
      roiBox.appendChild(roiSel);
    }
    rebuildRoi();
    wb.rail.appendChild(ui.group('Object and noise', [ctl.obj, ctl.field, ctl.snr, ctl.seed]));
    wb.rail.appendChild(ui.group('b-values and region', [ctl.bh, ctl.three, roiBox]));
    const pb = predictBox(ctx, ID + 'pred-floor', 'Before the answer is shown: with the settings now chosen, by how many per cent will the fitted ADC of the selected region differ from the true value, from the noise floor alone? (Negative means low.)', '%', 3, v => fx(v, 1),
      () => { if (!S.res || S.res.mine) return 0; const r = D.roiStats(S.res, S.roi), e = D.expectedFit(S.res.bs, S.res.vals[S.roi], r.trueAdc, S.res.sigma); return e ? 100 * e.bias : 0; });
    wb.rail.appendChild(ui.group('Predict', [pb.el]));
    for (const k of ['fit', 'tru', 'bias', 'exp', 'se', 'floor']) wb.tiles.appendChild(tiles[k]);
    wb.panels.appendChild(panel('Signal against b-value', chart.el, ID + 'chart-panel'));
    wb.panels.appendChild(panel('All regions', roiTable, ID + 'roi-panel'));
    wb.panels.appendChild(panel('Reference values (ice-water phantom)', [h('ul', { class: 'mrphys-lims' }, ['iceWater', 'randomError', 'rcShort', 'wcvShort', 'rcLong', 'wcvLong'].map(k => limitLine(k))),
      h('p', { class: 'mrphys-note' }, 'The spread of the fitted ADC within a region here is a pixel-to-pixel spread. It is not the profile’s own measurement procedure, so it is not compared with these tolerances.')], ID + 'qiba-panel'));
    wb.panels.appendChild(panel('Published brain ADC at 3 T, for comparison', choiPanel(), ID + 'choi-panel'));
    wb.panels.appendChild(panel('Your own data', ownPanel(ctx, S, { onImages: () => { if (S.object === 'mine') run(); syncMine(); } }), ID + 'own-panel', 'all'));
    function syncMine() { const b = ctl.obj.button('mine'); if (b) b.disabled = !ownCompatible(); }
    syncMine();
    run();
    return function () { if (S.job) S.job.stop(); };
  }

  function choiPanel() {
    const ui = U(), C = D.CHOI;
    return [ui.table({ id: ID + 'choi', columns: [{ key: 'r', label: 'Region' }, { key: 'rs', label: 'Read-out-segmented EPI, mean ± SD', num: true }, { key: 'ss', label: 'Single-shot EPI, mean ± SD', num: true }],
      rows: C.rows.map(r => ({ r: r[0], rs: fmt.sig(r[1], 4) + ' ± ' + fmt.sig(r[2], 3), ss: fmt.sig(r[3], 4) + ' ± ' + fmt.sig(r[4], 3) })) }),
    h('p', { class: 'mrphys-note' }, 'Units ' + C.unit + '. Typical teaching values: the notes record that the layout of the source table was scrambled and the values were matched to the abstract, so they are not page-checked. They show that ADC depends on the sequence. ', BL.mrphys.cite('choi2019', 'Table 2'))];
  }

  // ---------------------------------------------------------------- own data panel (shared by set-up 2)
  function ownPanel(ctx, S, cb) {
    const ui = U(), mr = mrE(), box = h('div', { id: ID + 'own' }), out = h('div', { id: ID + 'own-out' });
    const bNum = ui.number({ id: ID + 'own-b', label: 'b-value of the next image', unit: 's/mm²', min: 0, max: 10000, step: 50, value: 0 });
    const sigma = ui.number({ id: ID + 'own-sigma', label: 'Noise level of your data (optional)', unit: 'signal units', min: 0, step: 0.1, value: 0, hint: 'Leave at 0 if unknown. A noise level lets the fit weight the points and give an uncertainty.' });
    const chart = ctx.own(new BL.Chart(h('div', { id: ID + 'own-chart' }), { aspect: 0.5, maxH: 280, minH: 180 }));
    function render() {
      BL.clear(out);
      const T = OWN.table;
      if (T) {
        const f = D.fit(T.b, T.s, { sigma: sigma.value > 0 ? sigma.value : 0 });
        const rows = T.b.map((b, i) => ({ b: fmt.sig(b, 5), s: fmt.sig(T.s[i], 5), fit: f ? fmt.sig(f.s0 * Math.exp(-f.adc * b), 5) : '–' }));
        out.appendChild(h('p', { id: ID + 'own-name' }, 'Table: ', h('b', { text: T.name }), T.fromSample ? ' (synthetic sample, not a measurement)' : '', '. ' + T.b.length + ' points.'));
        if (f) {
          out.appendChild(ui.tiles([ui.tile({ id: ID + 'own-adc', label: 'ADC from your table', value: f.adc * 1e3, unit: '× 10⁻³ mm²/s', sub: f.se !== null ? '± ' + adc3(f.se) + ' (1 SD, ' + (sigma.value > 0 ? 'from your noise level' : 'from the scatter of your points') + ')' : 'two points: no uncertainty from the scatter' }),
            ui.tile({ id: ID + 'own-s0', label: 'Signal at b = 0, fitted', value: f.s0, unit: 'signal units' }),
            ui.tile({ id: ID + 'own-r2', label: 'Fit quality, R² of ln(signal)', value: f.r2 })]));
          const hi = Math.min.apply(null, T.s.filter(v => v > 0));
          if (sigma.value > 0 && hi / sigma.value < 3) out.appendChild(ui.callout('warn', 'Your lowest signal is under three times the noise level, so the noise floor probably lifts the high-b points and the fitted ADC reads low. Check the table or use a lower highest b-value.', { title: 'Near the noise floor' }));
          const maxB = T.b[T.b.length - 1];
          chart.set({ x: { label: 'b-value', unit: 's/mm²', min: 0, max: maxB }, y: { label: 'Signal', log: true }, series: [{ name: 'Your points', color: '--s1', markers: true, pts: T.b.map((b, i) => [b, T.s[i]]) }, { name: 'Fit', color: '--s2', dash: [4, 3], pts: [0, maxB].map(b => [b, f.s0 * Math.exp(-f.adc * b)]) }], label: 'Your signal against b-value with the log-linear fit.' });
          out.appendChild(chart.el);
        } else out.appendChild(h('p', { text: 'The table has no usable fit yet.' }));
        out.appendChild(ui.table({ id: ID + 'own-table', columns: [{ key: 'b', label: 'b (s/mm²)', num: true }, { key: 's', label: 'Signal', num: true }, { key: 'fit', label: 'Fitted signal', num: true }], rows: rows }));
      }
      if (OWN.images.length) {
        out.appendChild(h('p', { id: ID + 'own-imgs' }, 'Images held for this session: ', OWN.images.slice().sort((a, c) => a.b - c.b).map(x => 'b = ' + x.b + ' s/mm² (' + x.nx + ' × ' + x.ny + (x.fromSample ? ', synthetic' : '') + ')').join('; '), '. Choose "My images" under Object to map them.'));
      }
      if (!T && !OWN.images.length) out.appendChild(h('p', { class: 'mrphys-note', text: 'Nothing loaded. Try the sample first.' }));
    }
    function addTable(res) {
      let t; try { t = D.parseTable(res); } catch (e) { BL.toast(e.message); return; }
      OWN.table = t; if (BL.importer.remember) BL.importer.remember('mrphys-diffusion', res, !!res.keep);
      render(); BL.toast('Loaded ' + t.b.length + ' points.');
    }
    function addImage(res) {
      let im; try { im = D.resampleImage(res); } catch (e) { BL.toast(e.message); return; }
      const b = bNum.value;
      if (OWN.images.length && (OWN.images[0].nx !== im.nx || OWN.images[0].ny !== im.ny)) { BL.toast('That image is a different size from the ones already loaded.'); return; }
      OWN.images = OWN.images.filter(x => x.b !== b); OWN.images.push({ b: b, nx: im.nx, ny: im.ny, data: im.data, dx: im.dx, name: res.name, fromSample: !!res.fromSample });
      render(); if (cb && cb.onImages) cb.onImages(); BL.toast('Added an image at b = ' + b + ' s/mm².');
    }
    D.addOwnImage = addImage; D.addOwnTable = addTable;
    const imp = BL.importer;
    const btnT = ui.button({ id: ID + 'own-table-load', label: 'Load a table of b and signal', icon: 'download', size: 'small', disabled: !(imp && imp.open), onClick: () => imp.open({ accept: ['table'], title: 'Load my diffusion table',
      help: 'A table with one column of b-values and one column of signal (for example a region of interest read from your own scanner or phantom). Say which column is which and the unit of b.', sample: () => D.sampleTable(5), onData: addTable,
      columns: [{ id: 'b', label: 'b-value', match: /^b([-_ ]?val|$|)/i, index: 0, units: [['s/mm2', 1], ['s/m2', 1e-6]] }, { id: 'sig', label: 'Signal', match: /sig|inten|mean|roi/i, index: 1 }] }) });
    const btnI = ui.button({ id: ID + 'own-image-load', label: 'Add an image at this b-value', icon: 'image', size: 'small', disabled: !(imp && imp.open), onClick: () => imp.open({ accept: ['image'], title: 'Add a diffusion image at b = ' + bNum.value + ' s/mm²',
      help: 'One image of a phantom (no patient images) at the b-value typed on the page. Add two or more images of the same size at different b-values, then choose "My images".', sample: () => D.sampleImage(bNum.value, 3), onData: addImage }) });
    const btnS = ui.button({ id: ID + 'own-sample', label: 'Load a sample series of images', icon: 'flask', size: 'small', kind: 'quiet', onClick: () => {
      OWN.images = [0, 500, 1000, 2000].map(b => { const s = D.sampleImage(b, 3), im = D.resampleImage(s); return { b: b, nx: im.nx, ny: im.ny, data: im.data, dx: im.dx, name: s.name, fromSample: true }; });
      render(); if (cb && cb.onImages) cb.onImages(); BL.toast('Loaded four synthetic images (b = 0, 500, 1000, 2000 s/mm²).'); } });
    const clear = imp && imp.clearButton ? imp.clearButton('mrphys-diffusion', () => { OWN.table = null; OWN.images = []; if (imp.forget) imp.forget('mrphys-diffusion'); render(); if (cb && cb.onImages) cb.onImages(); }) : null;
    box.appendChild(h('p', { class: 'prose small', text: 'Run your own phantom data through the same fit as the simulated data. Use phantom or test-object data only: no patient images belong here. The fit assumes one tissue, magnitude signal, b-values in s/mm² and a single exponential decay; for images it assumes all images are the same slice and size, with the b-value you typed for each.' }));
    box.appendChild(h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;align-items:end' }, bNum, btnT, btnI, btnS, clear, sigma));
    const roiCtl = ['ownRoi', 'ownX', 'ownY'].map((k, i) => ui.number({ id: ID + 'own-' + ['roi', 'x', 'y'][i], label: ['Region of interest: half-width', 'Region of interest: shift right', 'Region of interest: shift down'][i], unit: 'pixels', min: i ? -60 : 2, max: i ? 60 : 30, step: 1, value: S[k], onChange: v => { S[k] = v; if (S.object === 'mine' && cb && cb.onImages) cb.onImages(); } }));
    box.appendChild(h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap;align-items:end', id: ID + 'own-roi-box' }, roiCtl));
    box.appendChild(imp && imp.privacyNote ? imp.privacyNote() : h('p', { class: 'small muted', text: 'Your files stay in this browser.' }));
    box.appendChild(out);
    sigma.onChange && sigma.onChange(() => render());
    if (!OWN.table && imp && imp.recall) { try { const r = imp.recall('mrphys-diffusion'); if (r && r.kind === 'table') OWN.table = D.parseTable(r); } catch (e) { /* none kept */ } }
    render();
    return box;
  }

  // ---------------------------------------------------------------- set-up 3: shine-through or restriction
  function buildShine(wb, ctx) {
    const ui = U(), M = BL.mrphys, mr = mrE();
    const S = { seed: 1, caseNo: 0, TE: 80, bhigh: 1000, shown: false, wrong: 0, done: {}, revealed: false, res: null, job: null };
    D.state = S;
    const order = seed => { const a = ['restricted', 'shine', 'facilitated'], r = mr.rng(seed); for (let i = 2; i > 0; i--) { const j = r.int(i + 1), t = a[i]; a[i] = a[j]; a[j] = t; } return a; };
    D.caseOrder = order;
    S.types = order(S.seed);
    const MS = 'mrphys-diffusion-shine';
    const views = { b0: ctx.own(M.imageView(null, { id: ID + 'shine-img0', label: 'Image at b = 0', unit: 'a.u.', maxH: 300, overlay: mark })), bh: ctx.own(M.imageView(null, { id: ID + 'shine-imgb', label: 'High-b image', unit: 'a.u.', maxH: 300, overlay: mark })), adc: ctx.own(M.imageView(null, { id: ID + 'shine-adcmap', label: 'ADC map', unit: '× 10⁻³ mm²/s', maxH: 300, format: v => fmt.fix(v, 3), overlay: mark })) };
    function mark(c, s) {
      const ph = S.res && S.res.ph; if (!ph) return;
      const sh = ph.shapes.find(x => x.key === 'lesion'); if (!sh) return;
      const cx = (sh.cx + 1) / 2 * ph.fov, cy = (1 - sh.cy) / 2 * ph.fov, r = sh.a / 2 * ph.fov + 3;
      c.save(); c.strokeStyle = BL.css('--lamp') || '#f5b942'; c.lineWidth = 1.5;
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) { const a = s.toScreen(cx + dx * (r + 1), cy + dy * (r + 1)), b = s.toScreen(cx + dx * (r + 7), cy + dy * (r + 7)); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); }
      c.restore();
    }
    const cap0 = cap('b = 0', ID + 'shine-cap0'), capB = cap('', ID + 'shine-capb'), capA = cap('ADC map (hidden until you show it)', ID + 'shine-capa');
    const t = trio(); for (const [c, v] of [[cap0, views.b0], [capB, views.bh], [capA, views.adc]]) t.appendChild(h('div', { class: 'mrphys-diffusion-cell' }, c, v.el));
    wb.stage.appendChild(t);
    const status = h('div', { class: 'wb-stage-foot', id: ID + 'shine-status', text: 'Working…' }); wb.stageEl && wb.stageEl.appendChild(status);
    const tiles = {
      r0: ui.tile({ id: ID + 'tile-r0', label: 'Lesion ÷ white matter, b = 0', sub: 'region means, with noise at an SNR of 40' }),
      rh: ui.tile({ id: ID + 'tile-rh', label: 'Lesion ÷ white matter, high b' }),
      ra: ui.tile({ id: ID + 'tile-ra', label: 'Lesion ADC ÷ white-matter ADC', sub: 'shown after you open the ADC map' }),
      truth: ui.tile({ id: ID + 'tile-truth', label: 'What the lesion is', sub: 'shown after your diagnosis' }),
    };
    const fb = h('div', { id: ID + 'dx-feedback', role: 'status', 'aria-live': 'polite' });
    function ratioOf(res, key) { const l = D.roiStats(res, 'lesion'), w = D.roiStats(res, 'wm'); return { l: l, w: w }; }
    function lesionRatios() {
      const res = S.res, l = D.roiStats(res, 'lesion'), w = D.roiStats(res, 'wm');
      return { r0: l.signal[0] / w.signal[0], rh: l.signal[l.signal.length - 1] / w.signal[w.signal.length - 1], ra: l.mean / w.mean };
    }
    function paint() {
      const res = S.res; if (!res) return;
      const v = lesionRatios();
      tiles.r0.update({ value: v.r0 }); tiles.rh.update({ value: v.rh, sub: 'b = ' + S.bhigh + ' s/mm²' });
      tiles.ra.update({ value: S.revealed ? v.ra : null });
      capA.textContent = S.revealed ? 'ADC map (× 10⁻³ mm²/s)' : 'ADC map (hidden until you show it)';
      const m = new Float32Array(res.map.length); if (S.revealed) for (let i = 0; i < m.length; i++) m[i] = res.map[i] * 1e3;
      views.adc.set({ data: m, nx: res.ph.nx, ny: res.ph.ny, dx: res.ph.dx }); views.adc.setWindow(0, 3.5);
    }
    function show(res) {
      S.res = res;
      const mx = Math.max.apply(null, Array.from(res.clean[0])) * 1.05;
      views.b0.set({ data: res.images[0], nx: res.ph.nx, ny: res.ph.ny, dx: res.ph.dx }); views.b0.setWindow(0, mx);
      views.bh.set({ data: res.images[1], nx: res.ph.nx, ny: res.ph.ny, dx: res.ph.dx }); views.bh.setWindow(0, mx);
      capB.textContent = 'b = ' + S.bhigh + ' s/mm²';
      status.textContent = 'Case ' + (S.caseNo + 1) + ' of 3. Lesion marked by the four ticks. TE ' + S.TE + ' ms, TR 5000 ms, 3 T, SNR 40.'; status.dataset.ready = '1';
      paint();
    }
    function run() {
      if (S.job) S.job.stop();
      status.textContent = 'Working…'; status.dataset.ready = '';
      const type = S.types[S.caseNo], J = D.acquireJob({ object: 'head', B0: 3, bs: [0, S.bhigh], snr: 40, seed: S.seed * 10 + S.caseNo, TR: 5000, TE: S.TE, lesionType: type, lesion: { u: 0.30, v: 0.30, r: 0.13 } });
      S.job = ctx.work(() => J.step(), { budget: 8, onDone: () => show(J.result) });
    }
    function newRound() { S.seed++; S.types = order(S.seed); S.caseNo = 0; S.done = {}; S.wrong = 0; S.revealed = false; fb.textContent = ''; tiles.truth.update({ value: null }); caseSeg.set(0); pb.p.reset(); run(); }
    const caseSeg = ui.seg({ id: ID + 'case', label: 'Case', items: [[0, 'Case 1'], [1, 'Case 2'], [2, 'Case 3']], value: 0, onChange: v => { S.caseNo = +v; S.revealed = false; fb.textContent = ''; tiles.truth.update({ value: S.done[S.caseNo] ? D.LESION_TYPES[S.types[S.caseNo]].name : null }); pb.p.reset(); run(); } });
    const te = ui.slider({ id: ID + 'te-shine', label: 'Echo time, TE', unit: 'ms', min: 40, max: 140, step: 5, value: S.TE, onChange: v => { S.TE = v; run(); } });
    const bh = ui.slider({ id: ID + 'bhigh-shine', label: 'High b-value', unit: 's/mm²', min: 200, max: 2000, step: 50, value: S.bhigh, onChange: v => { S.bhigh = v; run(); } });
    const dx = ui.seg({ id: ID + 'dx', label: 'Your diagnosis', items: [['restricted', 'Restricted diffusion'], ['shine', 'T2 shine-through'], ['facilitated', 'Facilitated diffusion']], value: 'restricted' });
    const dxGo = ui.button({ id: ID + 'dx-go', label: 'Make the diagnosis', kind: 'primary', icon: 'check', onClick: () => {
      const want = S.types[S.caseNo], got = dx.value;
      if (!S.revealed) { fb.textContent = 'Open the ADC map first: the two bright lesions cannot be told apart without it.'; return; }
      if (got === want) {
        if (!S.done[S.caseNo]) S.done[S.caseNo] = true;
        tiles.truth.update({ value: D.LESION_TYPES[want].name, sub: 'typical teaching values' });
        const n = Object.keys(S.done).length;
        fb.textContent = 'Correct: ' + D.LESION_TYPES[want].name + '. ' + D.LESION_TYPES[want].text;
        BL.missions.progress(MS, n / 3, n + ' of 3 cases');
        if (n === 3) BL.missions.complete(MS, { stars: S.wrong === 0 ? 3 : S.wrong === 1 ? 2 : 1, value: S.wrong, unit: 'wrong', note: 'three cases diagnosed, ' + S.wrong + ' wrong' });
      } else { S.wrong++; fb.textContent = 'Not that one. Look again at the lesion’s ADC against white matter and at its brightness at high b, then choose again.'; }
    } });
    const revealBtn = ui.button({ id: ID + 'show-adc', label: 'Show the ADC map', icon: 'eye', size: 'small', onClick: () => { const v = lesionRatios(); S.revealed = true; pb.p.reveal(v.ra); paint(); } });
    const pb = { p: ui.predict({ id: ID + 'pred-adc', prompt: 'Before the ADC map is shown: the lesion’s ADC is how many times the ADC of white matter? (1 means the same, below 1 means lower.)', unit: '×', tolerance: 0.2, format: v => fx(v, 2) }) };
    wb.rail.appendChild(ui.group('Case', [caseSeg, h('div', { class: 'row' }, ui.button({ id: ID + 'newcases', label: 'New set of cases', size: 'small', kind: 'quiet', icon: 'repeat', onClick: newRound }))]));
    wb.rail.appendChild(ui.group('Sequence', [te, bh]));
    wb.rail.appendChild(ui.group('Predict, then look', [pb.p.el, revealBtn]));
    wb.rail.appendChild(ui.group('Diagnose', [dx, dxGo, fb]));
    for (const k of ['r0', 'rh', 'ra', 'truth']) wb.tiles.appendChild(tiles[k]);
    wb.panels.appendChild(panel('What to look for', h('ul', { class: 'mrphys-lims' },
      ['restricted', 'shine', 'facilitated'].map(k => h('li', { id: ID + 'type-' + k }, h('b', { text: D.LESION_TYPES[k].name + '. ' }), D.LESION_TYPES[k].text)),
      h('li', null, 'The lesion values here are typical teaching values chosen to show each pattern; a real lesion needs more than these two images.')), ID + 'types-panel'));
    run();
    return function () { if (S.job) S.job.stop(); };
  }

  // ---------------------------------------------------------------- set-up 4: anisotropy
  function buildAniso(wb, ctx) {
    const ui = U(), M = BL.mrphys, mr = mrE();
    const S = { l1: 1.7, l2: 0.4, l3: 0.3, fibre: 30, grad: 75, b: 1000 };
    D.state = S;
    const canvas = h('canvas', { id: ID + 'ellipsoid-canvas', role: 'img', 'aria-label': 'Diffusion ellipsoid' });
    let st = null;
    const L = () => [S.l1 * 1e-3, S.l2 * 1e-3, S.l3 * 1e-3];
    const adcGrad = () => { const l = L(), th = (S.grad - S.fibre) * PI / 180; return D.adcDir(l, [Math.cos(th), Math.sin(th), 0]); };
    function draw(c, s) {
      const l = L(), lm = Math.max(l[0], l[1], l[2], 1e-9), ink = BL.css('--screen-ink'), dim = BL.css('--screen-dim'), fa = D.tensor(l[0], l[1], l[2]).fa;
      const f = S.fibre * PI / 180, g = S.grad * PI / 180, o = s.toScreen(0, 0), k = s.len(1);
      c.save(); c.strokeStyle = BL.css('--screen-line'); c.lineWidth = 1;
      c.beginPath(); c.moveTo(o[0] - 1.25 * k, o[1]); c.lineTo(o[0] + 1.25 * k, o[1]); c.moveTo(o[0], o[1] - 0.95 * k); c.lineTo(o[0], o[1] + 0.95 * k); c.stroke(); c.restore();
      // the ADC against gradient direction, drawn as a polar curve
      c.save(); c.strokeStyle = BL.css('--ss2'); c.lineWidth = 1.5; c.setLineDash([5, 4]); c.beginPath();
      for (let q = 0; q <= 120; q++) { const th = 2 * PI * q / 120, r = D.adcDir(l, [Math.cos(th - f), Math.sin(th - f), 0]) / lm * 0.9, p = s.toScreen(r * Math.cos(th), r * Math.sin(th)); if (q) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); }
      c.stroke(); c.restore();
      // the displacement ellipsoid cross-section: axes in proportion to the square roots of the eigenvalues
      c.save(); c.strokeStyle = BL.css('--ss1'); c.fillStyle = BL.css('--ss1'); c.globalAlpha = 0.25; c.lineWidth = 2; c.beginPath();
      const a = Math.sqrt(l[0] / lm) * 0.8, bb = Math.sqrt(l[1] / lm) * 0.8;
      for (let q = 0; q <= 120; q++) { const t = 2 * PI * q / 120, x = a * Math.cos(t), y = bb * Math.sin(t), p = s.toScreen(x * Math.cos(f) - y * Math.sin(f), x * Math.sin(f) + y * Math.cos(f)); if (q) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); }
      c.fill(); c.globalAlpha = 1; c.stroke(); c.restore();
      const p1 = s.toScreen(1.05 * Math.cos(g), 1.05 * Math.sin(g));
      s.arrow(o[0], o[1], p1[0], p1[1], { color: BL.css('--lamp') || '#f5b942', width: 2 });
      s.text('Gradient', p1[0] + 4, p1[1] - 6, { size: 12, color: BL.css('--lamp') || '#f5b942' });
      const pf = s.toScreen(0.9 * Math.cos(f), 0.9 * Math.sin(f)); s.text('Fibre', pf[0] + 4, pf[1] + 12, { size: 12, color: BL.css('--ss1') });
      s.text('Filled: diffusion ellipsoid (axes ∝ √eigenvalue). Dashed: ADC against gradient direction. FA ' + fx(fa, 2), 10, s.h - 10, { size: 12, color: dim, mono: false });
    }
    function describe() { const t = D.tensor.apply(null, L()); canvas.setAttribute('aria-label', 'Diffusion ellipsoid in a plane: fibre at ' + S.fibre + ' degrees, gradient at ' + S.grad + ' degrees. Fractional anisotropy ' + fx(t.fa, 2) + ', mean diffusivity ' + adc3(t.md) + ' times ten to the minus three square millimetres per second.'); }
    const host = h('div', { class: 'mrphys-pic' }, canvas); wb.stage.appendChild(host);
    st = ctx.own(ui.stage(canvas, { world: { x0: -1.35, x1: 1.35, y0: -1, y1: 1 }, yUp: true, zoom: false, aspect: 0.62, minH: 220, maxH: 420, pad: 8, draw: draw }));
    const tiles = {
      md: ui.tile({ id: ID + 'tile-md', label: 'Mean diffusivity', unit: '× 10⁻³ mm²/s', help: 'The mean of the three eigenvalues: the same whichever way the fibre lies.' }),
      fa: ui.tile({ id: ID + 'tile-fa', label: 'Fractional anisotropy', help: '0 when the three eigenvalues are equal; 1 when only one is not zero.' }),
      ad: ui.tile({ id: ID + 'tile-ad', label: 'ADC along the gradient', unit: '× 10⁻³ mm²/s' }),
      sig: ui.tile({ id: ID + 'tile-sg', label: 'Signal along the gradient', unit: '%', sub: 'relative to b = 0' }),
      tr: ui.tile({ id: ID + 'tile-tr', label: 'Trace-weighted signal', unit: '%', sub: 'the same for every fibre direction' }),
    };
    const chart = ctx.own(new BL.Chart(h('div', { id: ID + 'chart-an' }), { aspect: 0.5, maxH: 300, minH: 190 }));
    function update() {
      const l = L(), t = D.tensor(l[0], l[1], l[2]), ad = adcGrad(), pts = f => [0, 500, 1000, 1500, 2000, 3000].map(b => [b, Math.exp(-b * f)]);
      tiles.md.update({ value: t.md * 1e3 }); tiles.fa.update({ value: t.fa }); tiles.ad.update({ value: ad * 1e3, sub: 'between the longest and shortest eigenvalue' });
      tiles.sig.update({ value: 100 * Math.exp(-S.b * ad) });
      tiles.tr.update({ value: 100 * D.traceSignal(l, S.b, S.fibre * PI / 180) });
      chart.set({ x: { label: 'b-value', unit: 's/mm²', min: 0, max: 3000 }, y: { label: 'Signal, relative to b = 0', log: true, min: 0.01, max: 1 },
        series: [{ name: 'Along the fibre', color: '--s1', pts: pts(l[0]) }, { name: 'Across the fibre', color: '--s2', pts: pts(l[1]) }, { name: 'Along your gradient', color: '--s3', dash: [5, 3], pts: pts(ad) }, { name: 'Trace-weighted', color: '--s4', pts: pts(t.md) }],
        marks: [{ x: S.b, label: 'b' }], label: 'Signal against b-value along the fibre, across it, along your gradient and trace-weighted.' });
      describe(); st.redraw();
    }
    const sl = (id, label, key, min, max, step, unit) => ui.slider({ id: ID + id, label: label, unit: unit, min: min, max: max, step: step, value: S[key], onChange: v => { S[key] = v; update(); } });
    const c = { l1: sl('l1', 'Largest eigenvalue, λ1', 'l1', 0, 3, 0.05, '× 10⁻³ mm²/s'), l2: sl('l2', 'Middle eigenvalue, λ2', 'l2', 0, 3, 0.05, '× 10⁻³ mm²/s'), l3: sl('l3', 'Smallest eigenvalue, λ3', 'l3', 0, 3, 0.05, '× 10⁻³ mm²/s'),
      f: sl('fibre', 'Fibre direction', 'fibre', 0, 180, 5, '°'), g: sl('grad', 'Gradient direction', 'grad', 0, 180, 5, '°'), b: sl('baniso', 'b-value', 'b', 0, 3000, 50, 's/mm²') };
    const quick = h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' },
      ui.button({ id: ID + 'aniso-wm', label: 'Fibre bundle (typical)', size: 'small', kind: 'quiet', onClick: () => preset(1.7, 0.4, 0.3) }),
      ui.button({ id: ID + 'aniso-iso', label: 'Isotropic (equal)', size: 'small', kind: 'quiet', onClick: () => preset(0.8, 0.8, 0.8) }),
      ui.button({ id: ID + 'aniso-single', label: 'One non-zero', size: 'small', kind: 'quiet', onClick: () => preset(1.5, 0, 0) }));
    function preset(a, b, d) { S.l1 = a; S.l2 = b; S.l3 = d; c.l1.set(a); c.l2.set(b); c.l3.set(d); update(); }
    wb.rail.appendChild(ui.group('Eigenvalues (typical values)', [c.l1, c.l2, c.l3, quick]));
    wb.rail.appendChild(ui.group('Directions and weighting', [c.f, c.g, c.b]));
    const pb = predictBox(ctx, ID + 'pred-fa', 'Before the answer is shown: what is the fractional anisotropy of the eigenvalues set now (0 to 1)?', '', 0.05, v => fx(v, 2), () => D.tensor.apply(null, L()).fa);
    wb.rail.appendChild(ui.group('Predict', [pb.el]));
    for (const k of ['md', 'fa', 'ad', 'sig', 'tr']) wb.tiles.appendChild(tiles[k]);
    wb.panels.appendChild(panel('Signal against b-value', chart.el, ID + 'chart-panel'));
    update();
  }

  // ================================================================ missions
  const MISSIONS = [
    { id: 'mrphys-diffusion-bvalue', section: SEC, title: 'Reach b = 1000 with a gradient of 40 or less', level: 1, preset: 'diffusion-bvalue',
      goal: 'Choose pulse width and spacing so that the b-value is 1000 s/mm² (within 3 per cent) without exceeding 40 mT/m.',
      steps: ['Change the pulse width or the pulse spacing', 'Raise b to at least 500 s/mm² with the gradient at 40 mT/m or less', 'Reach b = 1000 within 3 per cent'],
      hint: 'The tile under the sliders shows the gradient that would give b = 1000 for the pulse widths you have set. A longer pulse needs less gradient but lengthens the echo time.',
      learn: 'b grows with the square of the gradient and the pulse width. Long pulses buy b at a lower gradient but cost echo time and so T2 signal.',
      stars: ['b within 3 per cent', 'b within 1 per cent', 'within 1 per cent and the shortest echo time at or under 56 ms'] },
    { id: 'mrphys-diffusion-shine', section: SEC, title: 'Shine-through or restriction? Three cases', level: 2, preset: 'diffusion-shine',
      goal: 'Open the ADC map, then diagnose each of the three bright lesions as restricted diffusion, T2 shine-through or facilitated diffusion.',
      steps: ['Predict the lesion ADC before opening the map', 'Diagnose the cases'], hint: 'A lesion that stays bright at high b could be either restricted or T2 shine-through. Only the ADC separates them.',
      learn: 'A diffusion-weighted image mixes T2 and diffusion. The ADC map removes the T2 part, so a lesion that is bright on both is restricted, and one bright only on the high-b image is shine-through.',
      stars: ['All three diagnosed', 'At most one wrong try', 'No wrong tries'] },
    { id: 'mrphys-diffusion-floor', section: SEC, title: 'Catch the noise floor, then beat it', level: 3, preset: 'diffusion-adc',
      goal: 'Raise the highest b-value until the expected ADC bias reaches minus 15 per cent or worse, then bring it within 3 per cent by raising the signal-to-noise ratio, keeping b where it is.',
      steps: ['Reach a bias of minus 15 per cent or worse', 'Correct it to within 3 per cent by raising the SNR'], hint: 'The tile for expected bias uses mean magnitudes, so it does not jump about with the noise. Try b of 4000 or more at an SNR near 25.',
      learn: 'Noise has a magnitude of its own, so weak high-b signal is lifted and the ADC reads low. A higher SNR is the way to keep a high b usable; a lower b is the other.',
      stars: ['Corrected within 3 per cent', 'Within 1 per cent', 'Within 1 per cent with b of 3000 or more'] },
  ];
  for (const m of MISSIONS) { try { BL.addMission(m); } catch (e) { /* the page works without missions */ } }

  // ================================================================ registration
  const BUILD = { 'diffusion-bvalue': buildB, 'diffusion-adc': buildAdc, 'diffusion-shine': buildShine, 'diffusion-aniso': buildAniso };
  (BL.MRPARTS = BL.MRPARTS || []).push({
    id: 'diffusion', order: 7, title: 'Diffusion', tab: 'Diffusion',
    blurb: 'Weight the signal by how far water moves, fit an ADC with its uncertainty, see the noise floor bend it, and tell restriction from T2 shine-through.',
    purpose: 'A pair of gradient pulses makes the signal fall as exp(−b × ADC). Set the pulses and read b, fit ADC maps from two or more b-values with their uncertainty, watch weak high-b signal sink into the noise, and tell a lesion that restricts diffusion from one that is only bright on T2.',
    limits: 'One exponential per pixel (Gaussian diffusion) with no perfusion or kurtosis term; tissue ADC, relaxation times of the vials and the lesion patterns are typical teaching values except where a source is shown. Noise is Rician and uniform. There is no eddy-current, susceptibility or motion distortion, no fat signal, and the imaging gradients do not add to b. The tensor model is a single fibre direction in a plane.',
    about() {
      const M = BL.mrphys;
      return [h('p', null, 'Diffusion weighting is a spin echo with two matching gradient pulses, of width δ and start-to-start spacing Δ, either side of the 180° pulse. Spins that do not move are rephased; spins that move in the time between the pulses are not, and their signal is lost in proportion to exp(−b × ADC).'),
        h('p', null, 'The fit is a straight line through ln(signal) against b. With a noise level the points are weighted by their own signal squared (the variance of a log is the noise squared over the signal squared), which also gives the uncertainty. Noise-only magnitude data average 1.25 σ, so a weak high-b signal reads high and the fitted ADC reads low.'),
        h('p', null, 'A lesion bright on the high-b image may restrict diffusion (low ADC) or simply have a long T2. The ADC map divides out the T2 part. Fractional anisotropy measures how unequal the three eigenvalues are.'),
        h('p', null, 'The ice-water value and the phantom tolerances come from the QIBA profile. ', M.cite('qibadwi2022', 'Appendix E'), ' Recommended reading alongside: MRI from Picture to Proton (see the overview).')];
    },
    presets: [{ id: 'diffusion-bvalue', title: 'The b-value' }, { id: 'diffusion-adc', title: 'ADC maps and the noise floor' }, { id: 'diffusion-shine', title: 'Shine-through or restriction' }, { id: 'diffusion-aniso', title: 'Anisotropy' }],
    enter(wb, presetId, ctx) { return (BUILD[presetId] || buildB)(wb, ctx) || function () {}; },
  });

  BL.addStyle('mrphys-diffusion', '.mrphys-diffusion-trio{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,190px),1fr));gap:var(--sp-2,8px);padding:var(--sp-2,8px)}' +
    '.mrphys-diffusion-cell{min-width:0}.mrphys-cap{font-size:var(--t-xs,12px);color:var(--screen-dim);padding:2px 4px 4px}' +
    '.mrphys-pred{display:flex;flex-direction:column;gap:var(--sp-2,8px)}.mrphys-lims{margin:0;padding-left:18px;font-size:var(--t-s,13px)}.mrphys-lims li{margin:0 0 6px}' +
    '.mrphys-lim-v{font-family:var(--font-m)}');
})();
