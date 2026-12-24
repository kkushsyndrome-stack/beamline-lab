/* Beamline Lab machine QA, part 2: beam, mechanical and safety, imaging, and "A QA day". Needs qa.js (BL.qa) loaded first.

   Pure functions added to BL.qa (all synthetic, all repeatable from a seed):
   BL.qa.outputSeries(o)                    daily output readings (% of baseline) with an optional drift
   BL.qa.beamProfile(id, fault, o)          a profile from BL.beams with a steering tilt and an energy change put in
   BL.qa.beamQuality(id, e), electronR50(id, e), electronRatio(id, e)   depth scaling by an energy change e
   BL.qa.fieldEdges(img)                    the four 50% edges of a rectangular field
   BL.qa.lightRadImage(m), lightRadAnalyse(img, m)
   BL.qa.ballImage(du, dv, o), ballFind(img), rulerImage(scale, o), rulerScale(img), barImage(o), barModulation(img, o)
   BL.qa.cbctImage(o), cbctRois(img)
   BL.qa.mechMachine(seed), dayMachine(seed), dayReading(m, id), dayTruth(reading, test), dayScore(m, decisions)
*/
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt, qa = BL.qa, ui = qa.ui, RAD = Math.PI / 180;
  if (!qa) return;
  const store = qa.saved, save = qa.save, newSeed = () => 1 + Math.floor(Math.random() * 2147483000);
  const erf = qa.erf, mm = ui.mm;
  const hash = s => { let a = 7; for (let i = 0; i < s.length; i++) a = (Math.imul(a, 31) + s.charCodeAt(i)) | 0; return a; };

  // ---------- tolerances (MPPG 8.b values were read from its tables on 1 December 2026) ----------
  qa.CITES.mppg8b = 'Krauss R F, Balik S, Cirino E T, et al. (2023). AAPM Medical Physics Practice Guideline 8.b: linear accelerator performance tests. Journal of Applied Clinical Medical Physics 24(11), e14160. doi:10.1002/acm2.14160. Test numbers and values below are those printed in its tables (M = mechanical, D = dosimetry, W = wedge, S = safety, MLC).';
  qa.CITES.nakao2019 = 'Nakao M, Ozawa S, et al. (2019). Tolerance levels of mass density for CT number calibration in photon radiation therapy. J Appl Clin Med Phys 20(6), 45-52. Quotes AAPM TG-66 for the CT number of water (0 ± 5 HU).';
  qa.CITES.tg142 = 'Klein E E, et al. (2009). Task Group 142 report: quality assurance of medical accelerators. Medical Physics 36(9), 4197-4212. Named here as the origin of most of the tests; the values on these pages were read from MPPG 8.b, not from TG-142.';
  Object.assign(qa.SOURCES, { nakao2019: 'TG-66 as quoted by Nakao et al. 2019' });
  qa.addTol([
    { id: 'out-daily', group: 'Beam', test: 'Output constancy, daily', v: 3, unit: '%', text: '3% of device baseline', src: 'mppg8b', note: 'Test D1, daily.' },
    { id: 'out-monthly', group: 'Beam', test: 'Output constancy, monthly', v: 2, unit: '%', text: '2% of device baseline', src: 'mppg8b', note: 'Test D1, monthly. Annually 1% of the nominal TG-51 output.' },
    { id: 'profile', group: 'Beam', test: 'Flatness and symmetry (profile constancy), change from baseline', v: 2, unit: '%', text: '2% of device baseline', src: 'mppg8b', note: 'Test D2, daily and monthly. The guideline says flatness and symmetry should still be tracked for comparison with history.' },
    { id: 'quality', group: 'Beam', test: 'Beam quality (PDD or TPR), monthly', v: 1, unit: '%', text: '1% relative change', src: 'mppg8b', note: 'Test D4, monthly.' },
    { id: 'wedge', group: 'Beam', test: 'Collimator-shaped (physical or dynamic) wedge, monthly', v: 2, unit: '%', text: '2% of device baseline', src: 'mppg8b', note: 'Test W1, monthly; annual W4 is 2% of the planning-system dose. The wedge factor here is judged against this.' },
    { id: 'electron', group: 'Beam', test: 'Electron energy, monthly', v: 2, unit: 'mm', text: '2 mm equivalent change of R50', src: 'mppg8b', note: 'Test D3, monthly.' },
    { id: 'field-coincidence', group: 'Mechanical', test: 'Light and radiation field coincidence', v: 2, unit: 'mm', text: '2 mm per jaw', src: 'mppg8b', note: 'Test M5, annual.' },
    { id: 'jaw', group: 'Mechanical', test: 'Jaw position indicators', v: 2, unit: 'mm', text: '2 mm per jaw', src: 'mppg8b', note: 'Test M3, daily (single field) and monthly (clinical range of motion).' },
    { id: 'laser', group: 'Mechanical', test: 'Localisation lasers, monthly', v: 1, unit: 'mm', text: '1 mm', src: 'mppg8b', note: 'Test M1: 2 mm daily, 1 mm monthly.' },
    { id: 'odi', group: 'Mechanical', test: 'Optical distance indicator', v: 2, unit: 'mm', text: '2 mm', src: 'mppg8b', note: 'Test M2.' },
    { id: 'couch', group: 'Mechanical', test: 'Couch travel, absolute position', v: 2, unit: 'mm', text: '2 mm', src: 'mppg8b', note: 'Test M9, monthly. Relative travel (M10) is 1 mm over 10 cm.' },
    { id: 'door', group: 'Safety', test: 'Door interlock and beam-off', v: 0, text: 'functional', src: 'mppg8b', note: 'Test S1, daily: the beam must not start with the door open and must stop when it opens.' },
    { id: 'imaging-coinc', group: 'Imaging', test: 'kV and MV imaging isocentre coincidence', v: 1, unit: 'mm', src: 'teach', note: 'MPPG 8.b excludes on-board imaging; 1 mm is this program’s value.' },
    { id: 'img-scale', group: 'Imaging', test: 'Image scaling', v: 1, unit: 'mm over 100 mm', src: 'teach', note: 'This program’s value.' },
    { id: 'cbct-water', group: 'Imaging', test: 'CBCT number of water', v: 5, unit: 'HU', text: '± 5 HU (as quoted)', src: 'nakao2019', note: 'A secondary source for a CT simulator; used here for the cone-beam image too, which is a teaching choice.' },
    { id: 'cbct-uniform', group: 'Imaging', test: 'CBCT uniformity (edge minus centre)', v: 20, unit: 'HU', src: 'teach', note: 'This program’s value.' },
    { id: 'resolution', group: 'Imaging', test: 'Limiting resolution', v: 0.3, unit: 'lp/mm', src: 'teach', note: 'The lowest frequency the machine is expected to resolve; this program’s value.' },
    { id: 'action-factor', group: 'Decisions', test: 'Investigate above one tolerance, stop above twice the tolerance', v: 2, unit: 'x tolerance', src: 'teach', note: 'A rule for the QA-day exercise only. A real clinic writes its own action levels.' },
  ]);

  // ---------- pure functions ----------
  // Output: percent of baseline, one reading a day. Drift: { start (day), rate (% per day, linear) or step (%) }.
  qa.outputSeries = function (o) {
    o = o || {}; const n = o.n || 60, sd = o.sd === undefined ? 0.4 : o.sd, r = qa.rng(o.seed || 11), out = [];
    for (let i = 0; i < n; i++) {
      let d = 0; const dr = o.drift;
      if (dr && i >= dr.start) d = dr.step !== undefined ? dr.step : dr.rate * (i - dr.start + 1);
      out.push(100 + d + sd * r.gauss());
    }
    return out;
  };
  const scaleDepth = (f, e) => d => f(d * (1 - e));
  qa.beamProfile = function (id, fault, o) {
    const m = BL.beams.get(id); if (!m) return null;
    o = o || {}; fault = fault || {}; const d = o.d || 10, fs = o.fs || 20, ssd = o.ssd || m.ssd0, pts = [], c = m.fff ? -1 : -3, e = fault.energy || 0, tilt = (fault.tilt || 0) / 100;
    // Energy fault: a flattened beam is flat only at the energy its filter was made for. A higher energy is more forward-peaked, so the
    // filter over-compensates the beam and the horns go (a dished profile if the change is large); a lower energy makes the horns bigger.
    // The change is taken as a relative fall (rise) off axis proportional to e and to (x / 15 cm)^2: -3 e (x/15)^2, which is about 4% at 9 cm
    // off axis for a 4% energy change, a few per cent of flatness for a few per cent of energy. A flattening-filter-free beam has no filter
    // to over-compensate, so it changes by a third as much (only the small change of forward peaking).
    const half = o.half || 15, step = o.step || 0.1;
    for (let x = -half; x <= half + 1e-9; x += step) {
      const g = x / 15, v = m.oar(x, d, fs, ssd) * (1 + c * e * g * g) * (1 + tilt * x / 10);
      pts.push([+x.toFixed(4), 100 * v]);
    }
    return pts;
  };
  qa.beamQuality = function (id, e) { const m = BL.beams.get(id); if (!m || !m.tpr) return NaN; const s = 1 - (e || 0); return m.tpr(20 * s, 10) / m.tpr(10 * s, 10); };
  qa.electronR50 = function (id, e) {
    const m = BL.beams.get(id); if (!m) return NaN; const f = scaleDepth(d => m.pdd(d, 10, m.ssd0), e || 0), dm = m.dmax(10);
    for (let d = dm; d < 25; d += 0.005) if (f(d) < 50) return d;
    return NaN;
  };
  // The two-depth ratio: readings at 0.8 and 1.1 times the nominal R50. The inverse uses the baseline curve.
  qa.electronRatio = function (id, e) { const m = BL.beams.get(id), r0 = qa.electronR50(id, 0), f = scaleDepth(d => m.pdd(d, 10, m.ssd0), e || 0); return f(0.8 * r0) / f(1.1 * r0); };
  qa.electronFromRatio = function (id, ratio) {
    const r0 = qa.electronR50(id, 0); let lo = -0.4, hi = 0.4;       // the ratio falls as e rises (a deeper curve)
    for (let k = 0; k < 60; k++) { const mid = (lo + hi) / 2; if (qa.electronRatio(id, mid) > ratio) lo = mid; else hi = mid; }
    const e = (lo + hi) / 2; return { e: e, dR50: r0 / (1 - e) - r0 };
  };

  // a rectangular field with an error-function penumbra; the edges are the 50% points along the middle of each side
  qa.fieldEdges = function (img) { const f = qa.fieldCentre(img); return f ? { x1: f.x1, x2: f.x2, y1: f.y1, y2: f.y2 } : null; };
  const LF0 = { size: 100 };
  qa.mechMachine = function (seed) {
    const r = qa.rng(seed), bad = () => r() < 0.35, e = (a, b) => +(r.sign() * r.range(a, b)).toFixed(2), q = s => +(r.gauss() * s).toFixed(2);
    return {
      jaw: { x1: bad() ? e(2.4, 4) : q(0.4), x2: q(0.4), y1: q(0.4), y2: bad() ? e(2.4, 4) : q(0.4) },
      light: { x1: q(0.4), x2: bad() ? e(2.4, 3.5) : q(0.4), y1: q(0.4), y2: q(0.4) },
      laser: [bad() ? e(1.6, 3) : q(0.3), q(0.3), q(0.3)], odi: { off: bad() ? e(2.5, 4) : q(0.5), slope: q(0.01) }, couch: { v: q(0.5), l: bad() ? e(2.5, 4) : q(0.5), t: q(0.5) },
      door: r() < 0.85, beamoff: r() < 0.92,
    };
  };
  // radiation field (jaw errors move the true edge); the light field is drawn separately at its own offsets
  qa.lightRadImage = function (m, o) {
    o = o || {}; const n = 140, px = 1, img = qa.image(n, n, px), S = (o.size || LF0.size) / 2, s = 3 * Math.SQRT2, rnd = o.noise ? qa.rng(o.seed || 1) : null;
    const E = { x1: -S + m.jaw.x1, x2: S + m.jaw.x2, y1: -S + m.jaw.y1, y2: S + m.jaw.y2 };
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const u = (i - (n - 1) / 2) * px, v = ((n - 1) / 2 - j) * px;
      const I = 0.5 * (erf((u - E.x1) / s) - erf((u - E.x2) / s)) * 0.5 * (erf((v - E.y1) / s) - erf((v - E.y2) / s));
      img.data[j * n + i] = 0.02 + 0.98 * I + (rnd ? o.noise * rnd.gauss() : 0);
    }
    return img;
  };
  qa.lightRadAnalyse = function (img, m, o) {
    o = o || {}; const e = qa.fieldEdges(img), S = (o.size || LF0.size) / 2; if (!e) return null;
    const light = { x1: -S + m.light.x1, x2: S + m.light.x2, y1: -S + m.light.y1, y2: S + m.light.y2 }, out = {};
    for (const k of ['x1', 'x2', 'y1', 'y2']) out[k] = { rad: e[k], light: light[k], diff: e[k] - light[k], jaw: e[k] - (k[1] === '1' ? -S : S) };
    out.worst = Math.max(...['x1', 'x2', 'y1', 'y2'].map(k => Math.abs(out[k].diff)));
    return out;
  };

  // imaging
  qa.ballImage = function (du, dv, o) {
    o = o || {}; const n = o.n || 80, px = o.px || 0.4, img = qa.image(n, n, px), R = o.R || 4, rnd = o.noise ? qa.rng(o.seed || 1) : null;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const u = (i - (n - 1) / 2) * px - du, v = ((n - 1) / 2 - j) * px - dv, r = Math.sqrt(u * u + v * v), edge = 0.5 * (1 + erf((R - r) / (0.5 * Math.SQRT2)));
      img.data[j * n + i] = 1 - 0.7 * edge + (rnd ? o.noise * rnd.gauss() : 0);
    }
    return img;
  };
  qa.ballFind = function (img) { const c = qa.centroid(img, { thr: 0.65, invert: true }); return c ? { u: c.u, v: c.v } : null; };
  // two markers a nominal 100 mm apart along the image width, imaged with a scale factor
  qa.rulerImage = function (scale, o) {
    o = o || {}; const n = 360, px = 0.5, img = qa.image(n, 60, px), rnd = o.noise ? qa.rng(o.seed || 1) : null;
    for (let j = 0; j < 60; j++) for (let i = 0; i < n; i++) {
      const u = (i - (n - 1) / 2) * px, v = (29.5 - j) * px; let I = 1;
      for (const c of [-50, 50]) { const r = Math.hypot(u - c * scale, v); I -= 0.7 * 0.5 * (1 + erf((1.5 - r) / 0.5)); }
      img.data[j * n + i] = I + (rnd ? o.noise * rnd.gauss() : 0);
    }
    return img;
  };
  qa.rulerScale = function (img) {
    const L = qa.centroid(img, { thr: 0.6, invert: true, r: 15, u0: -50 }), R = qa.centroid(img, { thr: 0.6, invert: true, r: 15, u0: 50 });
    if (!L || !R) return null; return { dist: R.u - L.u, scale: (R.u - L.u) / 100 };
  };
  // bar patterns: groups of bars at the given frequencies (lp/mm), blurred by a Gaussian of the given sigma (mm)
  qa.BAR_FREQ = [0.2, 0.3, 0.4, 0.5, 0.65, 0.8];
  qa.barImage = function (o) {
    o = o || {}; const px = 0.05, sig = o.sigma || 0.4, gw = 14, n = Math.round(gw * qa.BAR_FREQ.length / px), hh = 80, img = qa.image(n, hh, px), rnd = o.noise ? qa.rng(o.seed || 1) : null;
    // sinusoidal bars of amplitude 0.4 about 0.5, reduced by the Gaussian transfer function exp(-2 pi^2 f^2 sigma^2)
    for (let g = 0; g < qa.BAR_FREQ.length; g++) {
      const f = qa.BAR_FREQ[g], mtf = Math.exp(-2 * Math.PI * Math.PI * f * f * sig * sig);
      for (let i = 0; i < gw / px; i++) {
        const x = i * px, w = 0.5 + 0.4 * mtf * Math.sin(2 * Math.PI * f * x);
        for (let j = 0; j < hh; j++) img.data[j * n + g * gw / px + i] = w + (rnd ? o.noise * rnd.gauss() : 0);
      }
    }
    return img;
  };
  // modulation of each group: (max - min) / (max + min) of the profile averaged over rows, 5th to 95th percentile
  qa.barModulation = function (img) {
    const gw = img.w / qa.BAR_FREQ.length, out = [];
    for (let g = 0; g < qa.BAR_FREQ.length; g++) {
      const prof = []; for (let i = 0; i < gw; i++) { let s = 0; for (let j = 0; j < img.h; j++) s += img.data[j * img.w + g * gw + i]; prof.push(s / img.h); }
      const s = prof.slice().sort((a, b) => a - b), lo = s[Math.floor(0.05 * (s.length - 1))], hi = s[Math.floor(0.95 * (s.length - 1))];
      out.push({ f: qa.BAR_FREQ[g], mod: (hi - lo) / (hi + lo) });
    }
    return out;
  };
  // cone-beam image of a water cylinder: 5 ROIs. offset in HU, cup = HU at the edge relative to centre, noise in HU per pixel
  qa.cbctImage = function (o) {
    o = o || {}; const n = 64, img = qa.image(n, n, 4), R = 28, rnd = qa.rng(o.seed || 1);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = i - 31.5, y = j - 31.5, r = Math.sqrt(x * x + y * y), t = r / R; img.data[j * n + i] = r <= R ? (o.offset || 0) + (o.cup || 0) * t * t + (o.noise === undefined ? 8 : o.noise) * rnd.gauss() : -1000; }
    return img;
  };
  qa.cbctRois = function (img) {
    const pos = [[0, 0], [0, 18], [0, -18], [18, 0], [-18, 0]], out = [];
    for (const p of pos) { let s = 0, k = 0; for (let j = 0; j < img.h; j++) for (let i = 0; i < img.w; i++) { const x = i - 31.5 - p[0], y = j - 31.5 - p[1]; if (x * x + y * y <= 25) { s += img.data[j * img.w + i]; k++; } } out.push(s / k); }
    const edge = (out[1] + out[2] + out[3] + out[4]) / 4; return { centre: out[0], edge: edge, rois: out, uniformity: edge - out[0] };
  };

  // ---------- QA day ----------
  // Each test has a tolerance in its own unit. A reading is the true error plus a small measurement scatter.
  qa.DAY_TESTS = [
    { id: 'out', name: 'Output constancy (6 MV)', tol: 'out-monthly', unit: '%', area: 'Beam' },
    { id: 'flat', name: 'Flatness change from baseline', tol: 'profile', unit: '%', area: 'Beam' },
    { id: 'sym', name: 'Symmetry change from baseline', tol: 'profile', unit: '%', area: 'Beam' },
    { id: 'qual', name: 'Beam quality TPR20,10 change', tol: 'quality', unit: '%', area: 'Beam' },
    { id: 'wedge', name: 'Wedge factor change', tol: 'wedge', unit: '%', area: 'Beam' },
    { id: 'elec', name: 'Electron R50 change (12 MeV)', tol: 'electron', unit: 'mm', area: 'Beam' },
    { id: 'iso', name: 'Radiation isocentre radius', tolv: 1, unit: 'mm', area: 'Isocentre', tolText: 'radius 1 mm (2 mm diameter)', nonneg: true },
    { id: 'mlc', name: 'Largest MLC leaf position error', tol: 'mlc-position', unit: 'mm', area: 'MLC' },
    { id: 'light', name: 'Light and radiation field coincidence', tol: 'field-coincidence', unit: 'mm', area: 'Mechanical' },
    { id: 'jaw', name: 'Jaw position indicator', tol: 'jaw', unit: 'mm', area: 'Mechanical' },
    { id: 'laser', name: 'Lasers', tol: 'laser', unit: 'mm', area: 'Mechanical' },
    { id: 'odi', name: 'Optical distance indicator', tol: 'odi', unit: 'mm', area: 'Mechanical' },
    { id: 'couch', name: 'Couch travel', tol: 'couch', unit: 'mm', area: 'Mechanical' },
    { id: 'door', name: 'Door interlock', func: true, area: 'Safety' },
    { id: 'beamoff', name: 'Beam-off (interlock stops the beam)', func: true, area: 'Safety' },
    { id: 'kvmv', name: 'kV and MV isocentre coincidence', tol: 'imaging-coinc', unit: 'mm', area: 'Imaging' },
    { id: 'scale', name: 'Image scale error over 100 mm', tol: 'img-scale', unit: 'mm', area: 'Imaging' },
    { id: 'hu', name: 'CBCT number of water', tol: 'cbct-water', unit: 'HU', area: 'Imaging' },
  ];
  const tolOf = t => (t.tolv !== undefined ? t.tolv : qa.tol(t.tol));
  qa.dayTolerance = tolOf;
  const FAULT_MAG = [1.4, 1.7, 2.5, 3.2];
  qa.dayMachine = function (seed) {
    const r = qa.rng(seed), n = 3 + r.int(3), ids = qa.DAY_TESTS.map(t => t.id), chosen = new Set(), truth = {};
    while (chosen.size < n) chosen.add(ids[r.int(ids.length)]);
    for (const t of qa.DAY_TESTS) {
      if (t.func) { truth[t.id] = { ok: !chosen.has(t.id), fault: chosen.has(t.id) }; continue; }
      const faulty = chosen.has(t.id), mag = faulty ? FAULT_MAG[r.int(4)] : r.range(0, 0.7);
      truth[t.id] = { x: (t.nonneg ? 1 : r.sign()) * mag, fault: faulty };
    }
    return { seed: seed, truth: truth };
  };
  qa.dayReading = function (m, id) {
    const t = qa.DAY_TESTS.find(a => a.id === id), tr = m.truth[id];
    if (t.func) return { func: true, ok: tr.ok };
    const tol = tolOf(t), r = qa.rng(m.seed * 31 + hash(id)), v = tr.x * tol + 0.04 * tol * r.gauss();
    return { func: false, value: t.nonneg ? Math.max(0, v) : v };
  };
  // the correct decision: within tolerance, treat; up to the action factor times tolerance, investigate; beyond that or a failed interlock, stop
  qa.dayTruth = function (reading, t) {
    if (t.func) return reading.ok ? 'treat' : 'stop';
    const x = Math.abs(reading.value) / tolOf(t), k = qa.tol('action-factor');
    return x <= 1 ? 'treat' : x <= k ? 'investigate' : 'stop';
  };
  const RANK = { treat: 0, investigate: 1, stop: 2 };
  qa.dayScore = function (m, dec) {
    const rows = []; let right = 0, missed = 0, over = 0, un = 0;
    for (const t of qa.DAY_TESTS) {
      const rd = qa.dayReading(m, t.id), want = qa.dayTruth(rd, t), got = dec[t.id] || null;
      let verdict = 'not done';
      if (got) { if (got === want) { verdict = 'correct'; right++; } else if (RANK[got] < RANK[want]) { verdict = 'under-called'; missed++; } else { verdict = 'over-called'; over++; } } else un++;
      rows.push({ t: t, rd: rd, want: want, got: got, verdict: verdict, fault: m.truth[t.id].fault });
    }
    return { rows: rows, right: right, missed: missed, over: over, notDone: un, n: rows.length };
  };

  // ---------- page pieces (the bench of a test, qa.test, is in qa.js) ----------
  const KIT = BL.ui, KINDS = qa.kinds, cap = s => String(s).charAt(0).toUpperCase() + String(s).slice(1);
  const verdict = (id, ok, tol, unit) => h('div', { class: 'qa-verdict', id: id }, ui.pass(ok, 'within ' + tol + ' ' + unit, 'over ' + tol + ' ' + unit));
  function TolRow(label, id) { const t = qa.TOL[id]; return h('p', { class: 'small muted', text: label + ': ' + (t.text || t.v + ' ' + (t.unit || '')) + ' (' + (qa.SOURCES[t.src] || t.src) + (t.note ? '; ' + t.note : '') + ').' }); }
  // a label on a picture: the words on a dark plate, so they read the same on a bright field and on a dark one
  const tag = (S, t, x, y, col) => { const c = S.ctx, w = S.textWidth(t, { size: 13, mono: true }) + 12, H = KIT.px(13) + 6; c.save(); c.globalAlpha = 0.88; c.fillStyle = BL.css('--screen'); c.fillRect(x - w / 2, y - H, w, H); c.restore(); S.text(t, x, y - H / 2, { align: 'center', baseline: 'middle', size: 13, mono: true, halo: false, color: col }); };
  const good = ok => ({ state: ok ? 'good' : 'bad', stateLabel: ok ? 'Within' : 'Over' });
  // errors beside their tolerances: one row for each reading, the tolerance as a band, the error as a dot with its value
  // qa.errorPlot(P, { id, label }) -> a stage with set([{ name, v, tol }], unit)
  qa.errorPlot = function (P, o) {
    const can = h('canvas', { id: o.id, role: 'img', 'aria-label': o.label }); let rows = [], unit = 'mm';
    const V = { el: can, S: null, set: (r, u) => { rows = r; unit = u || unit; if (V.S) V.S.drawNow(); }, draw: () => { if (V.S) V.S.drawNow(); }, destroy: () => { if (V.S) V.S.destroy(); },
      mount: () => { V.S = KIT.stage(can, { zoom: false, pad: 0, height: () => 720, describe: () => rows.map(r => r.name + ' ' + mm(r.v, 2) + ' ' + unit + ', tolerance ' + r.tol).join('; ') + '.', draw: paint }); return V; } };
    function paint(c, S) {
      if (!rows.length) { S.text(o.empty || 'No readings yet.', S.w / 2, S.h / 2, { align: 'center', baseline: 'middle', size: 14, color: BL.css('--screen-dim') }); return; }
      const size = rows.length > 8 ? 12 : 13, T = KIT.px(size), left = Math.max.apply(null, rows.map(r => S.textWidth(r.name, { size: size }))) + 24, right = Math.max.apply(null, rows.map(r => S.textWidth(mm(r.v, 2), { size: size, mono: true }))) + 20, foot = 16 + 2.4 * KIT.px(12), top = 12;
      const max = 1.15 * Math.max.apply(null, rows.map(r => Math.max(Math.abs(r.v), 1.25 * r.tol))), w = S.w - left - right, X = v => left + w * (v + max) / (2 * max), lh = Math.min(64, (S.h - top - foot) / rows.length), y0 = top + Math.max(0, (S.h - top - foot - lh * rows.length) / 2), y1 = y0 + lh * rows.length;
      const step = KIT.nice(max / 2);
      c.save(); c.strokeStyle = BL.css('--screen-grid'); c.lineWidth = 1; c.beginPath();
      for (let v = -Math.floor(max / step) * step; v <= max; v += step) { const x = Math.round(X(v)) + 0.5; c.moveTo(x, y0); c.lineTo(x, y1 + 4); }
      c.stroke(); c.restore();
      for (let v = -Math.floor(max / step) * step; v <= max + 1e-9; v += step) S.text(String(+v.toFixed(3)).replace('-', '−'), X(v), y1 + 6, { align: 'center', baseline: 'top', size: 12, mono: true, color: BL.css('--screen-dim') });
      S.text(o.axis || ('error, ' + unit), left + w / 2, y1 + 12 + KIT.px(12), { align: 'center', baseline: 'top', size: 12, color: BL.css('--screen-dim') });
      rows.forEach((r, i) => {
        const y = y0 + (i + 0.5) * lh, ok = Math.abs(r.v) <= r.tol, h2 = Math.min(14, 0.34 * lh);
        c.save(); c.globalAlpha = 0.28; c.fillStyle = BL.css('--ss3'); c.fillRect(X(-r.tol), y - h2, X(r.tol) - X(-r.tol), 2 * h2); c.globalAlpha = 1; c.strokeStyle = BL.css('--ss3'); c.lineWidth = 1.5; c.beginPath(); c.moveTo(X(-r.tol), y - h2); c.lineTo(X(-r.tol), y + h2); c.moveTo(X(r.tol), y - h2); c.lineTo(X(r.tol), y + h2); c.stroke(); c.restore();
        const col = BL.css(ok ? '--ss1' : '--ss2'); c.save(); c.fillStyle = col; c.strokeStyle = BL.css('--screen'); c.lineWidth = 1.5; c.beginPath();
        if (ok) c.arc(X(r.v), y, 5.5, 0, 2 * Math.PI); else { c.moveTo(X(r.v), y - 7); c.lineTo(X(r.v) + 7, y); c.lineTo(X(r.v), y + 7); c.lineTo(X(r.v) - 7, y); c.closePath(); }
        c.fill(); c.stroke(); c.restore();
        S.text(r.name, left - 12, y, { align: 'right', baseline: 'middle', size: size }); S.text(mm(r.v, 2), S.w - 8, y, { align: 'right', baseline: 'middle', size: size, mono: true, color: ok ? BL.css('--screen-ink') : col });
      });
    }
    P.parts.push(V); return V;
  };
  const READ_ERRORS = 'Each dot is one reading; the band is its tolerance. A diamond is out of tolerance.';

  // ---------- topic: beam ----------
  KINDS.beam = { id: 'qa-beam-kind', key: 'beamKind' };
  const FRESH = { out: () => ({ seed: store().outSeed || 3131, drift: 'linear', rate: 0.15, start: 34, step: 2, base: 20 }), pro: () => ({ id: 'x6', tilt: 1.2, energy: 0.0, seed: 1 }), qual: () => ({ id: 'x6', e: 0.01 }), wedge: () => ({ seed: 41, err: 3 }), el: () => ({ id: 'e12', e: 0.02 }) };
  const beamState = kind => { const st = qa.beam || (qa.beam = { out: FRESH.out(), pro: FRESH.pro(), qual: FRESH.qual(), wedge: FRESH.wedge(), el: FRESH.el() }); if (kind) st.kind = kind; return st; };
  const freshBeam = k => () => { beamState()[k] = FRESH[k](); };
  const have = ids => ids.filter(i => BL.beams.get(i)), PHOTONS = ['x6', 'x6fff', 'x10', 'x10fff', 'x15', 'x18'], ELECTRONS = ['e6', 'e9', 'e12', 'e16', 'e20'];
  const beamItems = ids => ids.map(i => [i, (BL.beams.get(i) || { name: i }).name || i]);
  // a test of a beam needs the beam's model; without one the page says so
  const noBeam = (P, words) => { P.sheet(h('p', { text: words })); return () => {}; };

  qa.test({ arg: 'output', tab: 'beam', kind: 'output', name: 'Output constancy', group: 'Beam', title: 'Daily output and the control chart', short: 'Output constancy', stage: 'Daily output',
    more: 'Reading a control chart',
    limits: 'The scatter is Gaussian at 0.4% and independent from day to day, and the drift is perfectly linear or a perfect step. Real readings also carry set-up, temperature and pressure errors, and may be serially correlated.',
    about: () => [ui.para('A control chart separates ordinary scatter from a change. The limits come from the machine’s own scatter on good days, not from the tolerance. Here sigma is estimated from the mean moving range, the average difference between one reading and the next: for normal scatter that difference averages 2σ/√π, so σ = MR-bar × √π / 2 and the limits are the mean ± 3σ (the familiar ± 2.66 MR-bar).'),
      ui.para('The rules used here, each a signal of something other than chance: 1, one point beyond 3σ; 2, two of three in a row beyond 2σ on the same side; 3, four of five in a row beyond 1σ on the same side; 4, eight in a row on one side of the centre line. A slow drift trips rules 3 or 4 well before any reading reaches the tolerance, which is the point of keeping the chart. A signal is a reason to look, not a verdict: check the thermometer and barometer, the set-up and the electrometer before you adjust the machine.'),
      TolRow('Daily output tolerance', 'out-daily')],
    fresh: freshBeam('out'),
    build(P) {
      const S = beamState('output').out, N = 60;
      const num = (id, label, k, o) => P.num(Object.assign({ id: id, label: label, get: () => S[k], set: v => { S[k] = v; } }, o));
      const rate = num('qa-out-rate', 'Drift rate', 'rate', { step: 0.05, min: 0.02, max: 1, unit: '% per day' }), step = num('qa-out-step', 'Step size', 'step', { step: 0.5, min: 0.5, max: 6, unit: '%' }), start = num('qa-out-start', 'Starts on day', 'start', { step: 1, min: 10, max: N - 5 });
      P.group('The machine', [P.seg({ id: 'qa-out-drift', label: 'Drift put in', items: [['none', 'None'], ['linear', 'Slow drift'], ['step', 'Sudden step']], get: () => S.drift, set: v => { S.drift = v; } }), rate, step, start]);
      P.group('The chart', [P.num({ id: 'qa-out-base', label: 'Days used for the limits', step: 1, min: 8, max: 30, get: () => S.base, set: v => { S.base = v; if (S.start < v + 2) S.start = v + 2; } })]);
      const plot = P.show(P.chart('qa-out-chart', 'Daily output readings with control limits')); P.trace(plot);
      const first = h('p', { id: 'qa-out-first' });
      P.own(ui.btn('qa-out-new', 'A new run of readings', () => P.run('Readings', () => { S.seed = newSeed(); }, () => 'New run of ' + N + ' daily readings. ' + first.textContent), 'primary', 'small'));
      return () => {
        if (S.start < S.base + 2) S.start = S.base + 2;
        rate.hidden = S.drift !== 'linear'; step.hidden = S.drift !== 'step'; start.hidden = S.drift === 'none';
        const drift = S.drift === 'none' ? null : S.drift === 'linear' ? { start: S.start, rate: S.rate } : { start: S.start, step: S.step };
        const v = qa.outputSeries({ n: N, seed: S.seed, drift: drift }), base = v.slice(0, S.base), cl = qa.controlLimits(base), tol = qa.tol('out-daily'), tm = qa.tol('out-monthly');
        const hits = qa.shewhart(v, cl.mean, cl.sigma), after = hits.filter(x => x.i >= S.base), firstRule = after.length ? after[0] : null;
        const over = t => v.findIndex(y => Math.abs(y - 100) > t), firstTol = over(tol), firstMonthly = over(tm), all = y => [[1, y], [N, y]];
        plot.set({ x: { label: 'day', name: 'day', min: 1, max: N }, y: { label: 'output, % of baseline', unit: '%', min: 96, max: 104 }, legendAlways: true, marks: [{ x: S.base + 0.5, label: 'limits set' }].concat(firstRule ? [{ x: firstRule.i + 1, label: 'signal' }] : []),
          series: [{ name: 'Output', color: '--ss1', pts: v.map((y, i) => [i + 1, y]), markers: 'circle', width: 1.2 }, { name: 'Centre', color: '--ss4', pts: all(cl.mean), width: 1.2 }, { name: 'Control limits', color: '--ss2', pts: all(cl.ucl), dash: [5, 3], width: 1.2 }, { color: '--ss2', pts: all(cl.lcl), dash: [5, 3], width: 1.2 }, { name: 'Daily tolerance', color: '--ss3', pts: all(100 + tol), dash: [2, 3], width: 1.2 }, { color: '--ss3', pts: all(100 - tol), dash: [2, 3], width: 1.2 }] });
        first.textContent = firstRule ? 'First Shewhart signal: day ' + (firstRule.i + 1) + ' (rule ' + firstRule.rules.join(', ') + ').' : 'No Shewhart signal in the ' + N + ' days.';
        P.state('Readings are percent of the baseline, one a day for ' + N + ' days', firstRule ? 'warn' : 'good', firstRule ? 'Signal' : 'In control');
        P.tiles([{ id: 'qa-out-t-first', label: 'First signal', value: firstRule ? 'day ' + (firstRule.i + 1) : 'none', sub: firstRule ? 'rule ' + firstRule.rules.join(', ') : 'in ' + N + ' days', state: firstRule ? 'warn' : 'good', stateLabel: firstRule ? 'Look' : 'In control' }, { id: 'qa-out-t-mean', label: 'Centre line', value: cl.mean.toFixed(2), unit: '%', sub: 'mean of the first ' + S.base + ' days' }, { id: 'qa-out-t-sig', label: 'Sigma from the moving range', value: cl.sigma.toFixed(2), unit: '%', sub: 'day-to-day scatter' }, { id: 'qa-out-t-lim', label: 'Limits', value: cl.lcl.toFixed(2) + ' to ' + cl.ucl.toFixed(2), unit: '%', sub: 'centre line ± 3 sigma' }]);
        P.panels([U_('What the chart says', [first, h('p', { id: 'qa-out-tolday', text: firstTol >= 0 ? 'First day over the ' + tol + '% daily tolerance: day ' + (firstTol + 1) + '.' : 'No reading is over the ' + tol + '% daily tolerance.' }),
          firstRule && firstMonthly >= 0 ? ui.note('The chart signalled ' + (firstMonthly - firstRule.i) + ' day(s) before a reading passed the ' + tm + '% monthly tolerance.') : null,
          ui.note(S.drift !== 'none' ? 'Truth: ' + (S.drift === 'linear' ? 'a drift of ' + S.rate + '% per day from day ' + (S.start + 1) : 'a step of ' + S.step + '% on day ' + (S.start + 1)) + '.' : 'Truth: no drift. Any signal is a false alarm.')], 'qa-out-result')]);
      };
    } });
  const U_ = (title, kids, id) => KIT.panel(title, kids, { id: id, span: 'all' });

  qa.test({ arg: 'symmetry', tab: 'beam', kind: 'profile', name: 'Flatness and symmetry', group: 'Beam', title: 'Flatness and symmetry: tilt or energy', short: 'Flatness and symmetry', stage: 'Beam profile',
    more: 'Flatness, symmetry and what moves them',
    limits: 'The profile is the beam model’s own, shaped by a tilt factor and a horn factor that are this program’s simplification, not a measured response to a steering or energy change. Flatness and symmetry definitions differ between protocols.',
    about: () => [ui.para('Here flatness is 100 (max − min) / (max + min) and symmetry is the largest difference between points equidistant from the axis, as a percentage of the axis value, both over the central 80% of the width at half the axis dose. A steering fault tilts the profile, so it raises symmetry and leaves flatness nearly alone. A change of beam energy changes the depth-dose curve first, which a quality check sees, and the horns of a flattened beam second, which a flatness check sees. Using both a profile and a depth-related check separates the two.'),
      ui.para('Tilt makes one side of the profile higher, as a steering error does. An energy change moves the depth-dose curve (depths scaled by one minus the change) and, in this simplified model, changes the horns of a flattened beam: a higher energy is more forward-peaked, so the filter over-compensates and the horns shrink (about 1 to 2 percentage points of flatness for a 4% change at 10 cm); a lower energy makes them bigger.'),
      TolRow('Profile constancy', 'profile'), TolRow('Beam quality', 'quality')],
    fresh: freshBeam('pro'),
    build(P) {
      const S = beamState('profile').pro, ids = have(PHOTONS); if (!ids.length) return noBeam(P, 'No photon beam models are loaded.');
      if (!ids.includes(S.id)) S.id = ids[0];
      P.group('Beam', [P.select({ id: 'qa-pro-beam', label: 'Beam', items: beamItems(ids), get: () => S.id, set: v => { S.id = v; } })]);
      P.group('Faults', [P.num({ id: 'qa-pro-tilt', label: 'Steering tilt', step: 0.1, min: -5, max: 5, unit: '% per 10 cm', get: () => S.tilt, set: v => { S.tilt = v; } }), P.num({ id: 'qa-pro-energy', label: 'Energy change', step: 0.5, min: -5, max: 5, unit: '% of depth', get: () => +(100 * S.energy).toFixed(4), set: v => { S.energy = v / 100; } })]);
      const plot = P.show(P.chart('qa-pro-chart', 'Profile with and without the fault')); P.trace(plot);
      return () => {
        const m = BL.beams.get(S.id), base = qa.beamProfile(S.id, {}), cur = qa.beamProfile(S.id, { tilt: S.tilt, energy: S.energy }), b = qa.profileStats(base), c = qa.profileStats(cur), tol = qa.tol('profile');
        const dFlat = c.flat - b.flat, dSym = c.sym - b.sym, ok = Math.abs(dFlat) <= tol && Math.abs(dSym) <= tol, q0 = qa.beamQuality(S.id, 0), q1 = qa.beamQuality(S.id, S.energy);
        plot.set({ x: { label: 'off-axis distance, cm', name: 'position', unit: 'cm' }, y: { label: 'dose, % of the baseline axis value', unit: '%', min: m.fff ? 0 : 60 }, series: [{ name: 'Baseline', color: '--ss1', pts: base.filter((p, i) => i % 3 === 0) }, { name: 'Now', color: '--ss4', pts: cur.filter((p, i) => i % 3 === 0), dash: [5, 3] }], legendAlways: true });
        P.state('Cross-plane profile at 10 cm depth, 20 cm × 20 cm', ok ? 'good' : 'bad', (ok ? 'Within ' : 'Over ') + tol + '%');
        P.tiles([{ id: 'qa-pro-t-sym', label: 'Symmetry', value: c.sym.toFixed(2), unit: '%', sub: mm(dSym) + '% from baseline', ...good(Math.abs(dSym) <= tol) }, { id: 'qa-pro-t-flat', label: 'Flatness', value: c.flat.toFixed(2), unit: '%', sub: mm(dFlat) + '% from baseline', ...good(Math.abs(dFlat) <= tol) }, { id: 'qa-pro-t-c', label: 'Field centre shift', value: (c.centre - b.centre).toFixed(2), unit: 'cm', sub: 'from baseline' }, { id: 'qa-pro-t-q', label: '{TPR<sub>20,10</sub>}', value: q1.toFixed(4), sub: mm(100 * (q1 / q0 - 1)) + '% from baseline' }]);
        P.panels([U_('Measured, against the baseline', [h('p', { id: 'qa-pro-change', text: 'Change from baseline: flatness ' + mm(dFlat) + '%, symmetry ' + mm(dSym) + '%.' }), h('div', { class: 'qa-verdict', id: 'qa-pro-verdict' }, ui.pass(ok, 'within ' + tol + '% of baseline', 'over ' + tol + '% of baseline')),
          h('p', { class: 'small', id: 'qa-pro-q', text: 'Beam quality TPR20,10 at the same time: ' + q1.toFixed(4) + ' against a baseline of ' + q0.toFixed(4) + ' (' + mm(100 * (q1 / q0 - 1)) + '%).' }),
          m.fff ? ui.note('This is a flattening-filter-free beam: it has no flat region, so flatness is shown only to track change. Compare the shape, not an absolute limit.') : null,
          ui.note(S.tilt === 0 && S.energy === 0 ? 'Truth: no fault.' : 'Truth: tilt ' + S.tilt + '% per 10 cm, energy ' + mm(100 * S.energy, 1) + '%.')], 'qa-pro-out')]);
      };
    } });

  qa.test({ arg: 'quality', tab: 'beam', kind: 'quality', name: 'Beam quality', group: 'Beam', title: 'Beam quality: TPR20,10 against its baseline', short: 'Beam quality', stage: 'Beam quality',
    more: 'What the ratio measures',
    limits: 'A shift of the depth scale by 1% is not the same as 1% change of nominal energy; the link between the two depends on the beam. The value is the program’s model, not a measurement.',
    about: () => [ui.para('The chamber is read at 10 and at 20 cm depth with the same source-to-chamber distance and a 10 cm × 10 cm field, so the ratio does not depend on the set-up. The energy change scales the depth axis of the beam’s curve.'), TolRow('Beam quality constancy', 'quality')],
    fresh: freshBeam('qual'),
    build(P) {
      const S = beamState('quality').qual, ids = have(PHOTONS); if (!ids.length) return noBeam(P, 'No photon beam models are loaded.');
      if (!ids.includes(S.id)) S.id = ids[0];
      P.group('Beam', [P.select({ id: 'qa-q-beam', label: 'Beam', items: beamItems(ids), get: () => S.id, set: v => { S.id = v; } }), P.num({ id: 'qa-q-e', label: 'Energy change', step: 0.25, min: -5, max: 5, unit: '% of depth', get: () => +(100 * S.e).toFixed(4), set: v => { S.e = v / 100; } })]);
      const plot = P.show(P.chart('qa-q-chart', 'Tissue-phantom ratio against depth, baseline and now')); P.trace(plot);
      return () => {
        const m = BL.beams.get(S.id), q0 = qa.beamQuality(S.id, 0), q1 = qa.beamQuality(S.id, S.e), tol = qa.tol('quality'), ch = 100 * (q1 / q0 - 1), ok = Math.abs(ch) <= tol;
        // the curve the ratio is read from, at the depths the ratio itself uses: TPR for a 10 cm field, relative to its value at 10 cm depth
        const curve = e => { const s = 1 - e, r = m.tpr(10 * s, 10), pts = []; for (let d = 4; d <= 26.001; d += 0.5) pts.push([d, m.tpr(d * s, 10) / r]); return pts; };
        plot.set({ x: { label: 'depth, cm', name: 'depth', unit: 'cm', min: 4, max: 26 }, y: { label: 'reading relative to 10 cm depth' }, marks: [{ x: 10, label: '10 cm' }, { x: 20, label: '20 cm' }], legendAlways: true,
          series: [{ name: 'Baseline', color: '--ss1', pts: curve(0) }, { name: 'Now', color: '--ss4', pts: curve(S.e), dash: [5, 3] }, { name: 'TPR20,10 measured', color: '--ss4', pts: [[20, q1]], width: 0.01, markers: 'circle' }] });
        P.state(m.name + ', 10 cm × 10 cm', ok ? 'good' : 'bad', (ok ? 'Within ' : 'Over ') + tol + '%');
        P.tiles([{ id: 'qa-q-t-ch', label: 'Relative change', value: mm(ch), unit: '%', sub: 'tolerance ' + tol + '%', ...good(ok) }, { id: 'qa-q-t-now', label: 'Measured {TPR<sub>20,10</sub>}', value: q1.toFixed(4), sub: 'reading at 20 cm ÷ at 10 cm' }, { id: 'qa-q-t-base', label: 'Baseline {TPR<sub>20,10</sub>}', value: q0.toFixed(4), sub: 'at commissioning' }]);
        P.panels([U_('Against the baseline', [h('div', { class: 'qa-verdict', id: 'qa-q-verdict' }, ui.pass(ok, 'within ' + tol + '%', 'over ' + tol + '%'))], 'qa-q-out')]);
      };
    } });

  qa.test({ arg: 'wedge', tab: 'beam', kind: 'wedge', name: 'Wedge factor', group: 'Beam', title: 'Wedge factor: wedged over open', short: 'Wedge factor', stage: 'Wedge factor',
    more: 'How the wedge factor is read',
    limits: 'One wedge, one field size, one depth; the change is a plain factor. Real wedge factors depend on field size and depth.',
    about: () => [ui.para('The wedge factor of 0.62 is a typical value for a generic 45 degree wedge, chosen for the exercise. Chamber reading scatter is 0.2% per reading, so three readings cannot see a change much below 0.3%.'), TolRow('Wedge', 'wedge')],
    fresh: freshBeam('wedge'),
    build(P) {
      const S = beamState('wedge').wedge, W0 = 0.62;
      P.group('The machine', [P.num({ id: 'qa-w-err', label: 'Wedge error put in', step: 0.5, min: -6, max: 6, unit: '%', get: () => S.err, set: v => { S.err = v; } })]);
      const plot = P.show(qa.errorPlot(P, { id: 'qa-w-canvas', label: 'Change of the wedge factor from its baseline, reading by reading', axis: 'change from baseline, %' }));
      P.own(ui.btn('qa-w-new', 'Take three new readings', () => P.run('Readings', () => { S.seed = newSeed(); }, () => 'Three new readings: wedge factor ' + S.lastWf.toFixed(4) + ', ' + mm(S.lastCh) + ' per cent from the baseline.'), 'primary', 'small'));
      return () => {
        const r = qa.rng(S.seed), tol = qa.tol('wedge'), read = () => 1 + 0.002 * r.gauss();
        const open = [read(), read(), read()].map(x => 100 * x), wed = [0, 1, 2].map(() => 100 * W0 * (1 + S.err / 100) * read()), mean = a => a.reduce((x, y) => x + y) / 3, wf = mean(wed) / mean(open), ch = 100 * (wf / W0 - 1), ok = Math.abs(ch) <= tol;
        S.lastWf = wf; S.lastCh = ch;
        plot.set([1, 2, 3].map((k, i) => ({ name: 'Reading ' + k, v: 100 * (wed[i] / open[i] / W0 - 1), tol: tol })).concat([{ name: 'Mean of three', v: ch, tol: tol }]), '%');
        P.state('A 45° wedge, three readings with it and three without', ok ? 'good' : 'bad', (ok ? 'Within ' : 'Over ') + tol + '%');
        P.wb.words(READ_ERRORS);
        P.tiles([{ id: 'qa-w-t-ch', label: 'Change', value: mm(ch), unit: '%', sub: 'tolerance ' + tol + '%', ...good(ok) }, { id: 'qa-w-t-wf', label: 'Wedge factor', value: wf.toFixed(4), sub: 'wedged ÷ open' }, { id: 'qa-w-t-base', label: 'Baseline', value: W0.toFixed(4), sub: 'at commissioning' }]);
        P.panels([U_('Wedged reading over open reading', [ui.table(['Reading', ['Open, cGy'], ['Wedged, cGy']], [1, 2, 3].map((k, i) => [k, open[i].toFixed(2), wed[i].toFixed(2)]), 'qa-w-table', 'The readings, open and wedged'), h('div', { class: 'qa-verdict', id: 'qa-w-verdict' }, ui.pass(ok, 'within ' + tol + '%', 'over ' + tol + '%'))], 'qa-w-out')]);
      };
    } });

  qa.test({ arg: 'electron', tab: 'beam', kind: 'electron', name: 'Electron energy', group: 'Beam', title: 'Electron energy by the ratio of two readings', short: 'Electron energy', stage: 'Electron energy',
    more: 'Why two readings are enough',
    limits: 'Depths scaled uniformly stand in for an energy change; real changes also alter the surface dose and the tail. The ratio is computed from the model without chamber noise.',
    about: () => [ui.para('Two readings, at 0.8 and 1.1 times the nominal R50, replace a full depth scan. The ratio is steep in this region, so a small change of energy moves it a lot. Turning the ratio back into an R50 needs the baseline curve, which a clinic gets from its commissioning scan.'), TolRow('Electron energy', 'electron')],
    fresh: freshBeam('el'),
    build(P) {
      const S = beamState('electron').el, ids = have(ELECTRONS); if (!ids.length) return noBeam(P, 'No electron beam models are loaded.');
      if (!ids.includes(S.id)) S.id = ids[0];
      P.group('Beam', [P.select({ id: 'qa-el-beam', label: 'Beam', items: beamItems(ids), get: () => S.id, set: v => { S.id = v; } }), P.num({ id: 'qa-el-e', label: 'Energy change', step: 0.5, min: -10, max: 10, unit: '% of depth', get: () => +(100 * S.e).toFixed(4), set: v => { S.e = v / 100; } })]);
      const plot = P.show(P.chart('qa-el-chart', 'Electron depth dose, baseline and now, with the two depths read')); P.trace(plot);
      return () => {
        const m = BL.beams.get(S.id), r0 = qa.electronR50(S.id, 0), ratio = qa.electronRatio(S.id, S.e), est = qa.electronFromRatio(S.id, ratio), tol = qa.tol('electron'), real = qa.electronR50(S.id, S.e) - r0, d1 = 0.8 * r0, d2 = 1.1 * r0, ok = Math.abs(10 * est.dR50) <= tol;
        const pdd = (d, e) => m.pdd(d * (1 - e), 10, m.ssd0), curve = e => { const pts = []; for (let d = 0; d <= 1.7 * r0; d += r0 / 60) pts.push([d, pdd(d, e)]); return pts; };
        plot.set({ x: { label: 'depth, cm', name: 'depth', unit: 'cm', min: 0 }, y: { label: 'dose, % of maximum', unit: '%', min: 0 }, legendAlways: true, marks: [{ x: d1, label: '0.8 R50' }, { x: d2, label: '1.1 R50' }],
          series: [{ name: 'Baseline', color: '--ss1', pts: curve(0) }, { name: 'Now', color: '--ss4', pts: curve(S.e), dash: [5, 3] }, { name: 'The two readings', color: '--ss4', pts: [[d1, pdd(d1, S.e)], [d2, pdd(d2, S.e)]], width: 0.01, markers: 'circle' }] });
        P.state(m.name + ', 10 cm × 10 cm', ok ? 'good' : 'bad', (ok ? 'Within tolerance' : 'Over tolerance'));
        P.tiles([{ id: 'qa-el-t-dr', label: '{R<sub>50</sub>} change from the ratio', value: mm(10 * est.dR50, 1), unit: 'mm', sub: 'tolerance ' + tol + ' mm', ...good(ok) }, { id: 'qa-el-t-ratio', label: 'Ratio of the readings', value: ratio.toFixed(4), sub: 'shallow ÷ deep' }, { id: 'qa-el-t-d', label: 'Depths read', value: d1.toFixed(2) + ' and ' + d2.toFixed(2), unit: 'cm', sub: '0.8 and 1.1 times R50' }]);
        P.panels([U_('Against the tolerance', [h('div', { class: 'qa-verdict', id: 'qa-el-verdict' }, ui.pass(ok, 'within ' + tol + ' mm', 'over ' + tol + ' mm')), h('p', { class: 'small', text: 'Truth: the R50 changed by ' + mm(10 * real, 1) + ' mm (nominal R50 ' + r0.toFixed(2) + ' cm).' })], 'qa-el-out')]);
      };
    } });

  // ---------- topic: mechanical and safety ----------
  KINDS.mech = { id: 'qa-mech-kind', key: 'mechKind' };
  const EDGES = ['x1', 'x2', 'y1', 'y2'];
  const mechFresh = st => { st.seed = store().mechSeed || 5150; st.reveal = false; st.m = qa.mechMachine(st.seed); };
  const mechState = kind => { if (!qa.mech) { qa.mech = {}; mechFresh(qa.mech); } if (kind) qa.mech.kind = kind; return qa.mech; };
  const mechTruth = m => 'Faults on this machine: jaw errors (mm) ' + EDGES.map(k => k + ' ' + mm(m.jaw[k])).join(', ') + '; light-field errors ' + EDGES.map(k => k + ' ' + mm(m.light[k])).join(', ') + '; lasers ' + m.laser.map(x => mm(x)).join(', ') + '; ODI offset ' + mm(m.odi.off) + ' mm, slope ' + mm(100 * m.odi.slope, 1) + '%; couch v/l/t ' + [m.couch.v, m.couch.l, m.couch.t].map(x => mm(x)).join(', ') + '; door interlock ' + (m.door ? 'works' : 'fails') + '; beam-off ' + (m.beamoff ? 'works' : 'fails') + '.';
  // the parts every mechanical test (and every imaging test) shares: a new machine, and the faults on request
  const newMachine = (P, id, text, make) => P.own(ui.btn(id, text, () => { make(); P.draw(); qa.say(text + ' is on the bench.'); }, 'primary', 'small'));
  const truthPart = (P, st, id, words) => [P.acts(P.reveal(id + '-reveal', () => st.reveal, v => { st.reveal = v; })), st.reveal ? h('div', { class: 'callout', id: id + '-truth' }, h('p', { class: 'small', text: words })) : null];
  function mechTest(o) {
    qa.test(Object.assign({ tab: 'mech', group: 'Mechanical and safety', fresh: () => mechFresh(mechState()) }, o, { build(P) {
      const st = mechState(o.kind);
      newMachine(P, 'qa-mech-new', 'A new machine', () => { st.seed = newSeed(); st.m = qa.mechMachine(st.seed); st.reveal = false; save({ mechSeed: st.seed }); });
      const paint = o.draw(P, st);
      return () => { const kids = paint(st.m); P.panels([U_(o.panel, [].concat(kids, truthPart(P, st, 'qa-mech', mechTruth(st.m))), 'qa-mech-result')]); };
    } }));
  }
  mechTest({ arg: 'lightfield', kind: 'light', name: 'Light and radiation field', title: 'Light and radiation field coincidence', short: 'Light and radiation field', stage: 'Light and radiation field', panel: 'Edge by edge', more: 'Which one is out',
    limits: 'The radiation edges are found from the image at half the central value; the light edges are as drawn, read to the nearest 0.01 mm, which no graticule can do. Edge positions are at the isocentre plane.',
    about: () => [ui.para('If the light and radiation edges differ but the jaw error on the same edge is small, the light field mirror or lamp is out, not the jaw: the last column is what the jaw indicator would show. Fix the light, not the jaw.'), TolRow('Field coincidence', 'field-coincidence')],
    draw(P, st) {
      let L = null;
      const view = P.show(P.image({ id: 'qa-light-canvas', label: 'Radiation field image with the light field outline', describe: () => 'The radiation field, 100 mm by 100 mm, with the light field drawn over it. ' + (L ? 'Largest disagreement ' + L.worst.toFixed(2) + ' mm.' : ''),
        overlay(m) { if (L) ui.edged(m.c, BL.css('--ss4'), 2, () => { m.c.rect(m.X(L.x1.light), m.Y(L.y2.light), m.X(L.x2.light) - m.X(L.x1.light), m.Y(L.y1.light) - m.Y(L.y2.light)); }); } }));
      P.own(view.tools('qa-light')); P.wb.words('Bright: radiation. Pink outline: the light field.');
      return m => {
        const img = qa.lightRadImage(m, { noise: 0.004, seed: st.seed }), tol = qa.tol('field-coincidence'), res = L = qa.lightRadAnalyse(img, m), ok = res.worst <= tol, at = EDGES.find(k => Math.abs(res[k].diff) === res.worst);
        view.set({ img: img, lo: 0, hi: 1.05, bar: { min: 0, max: 1.05, ticks: [0, 0.5, 1], label: 'Signal' } });
        P.state('100 mm × 100 mm at the isocentre', ok ? 'good' : 'bad', (ok ? 'Within tolerance' : 'Over tolerance'));
        P.tiles([{ id: 'qa-light-t-w', label: 'Largest disagreement', value: res.worst.toFixed(2), unit: 'mm', sub: 'edge ' + String(at).toUpperCase() + '; tolerance ' + tol + ' mm', ...good(ok) }].concat(EDGES.map(k => ({ id: 'qa-light-t-' + k, label: 'Edge ' + k.toUpperCase(), value: mm(-res[k].diff, 2), unit: 'mm', sub: 'light minus radiation' }))));
        return [ui.table(['Edge', ['Light, mm'], ['Radiation, mm'], ['Light − radiation, mm'], ['Jaw error, mm']], EDGES.map(k => [k.toUpperCase(), mm(res[k].light, 2), mm(res[k].rad, 2), mm(-res[k].diff, 2), mm(res[k].jaw, 2)]), 'qa-light-table', 'Light and radiation field edges', { stack: false }), verdict('qa-light-verdict', ok, tol, 'mm'), h('p', { class: 'small', id: 'qa-light-worst', text: 'Largest disagreement ' + res.worst.toFixed(2) + ' mm.' })];
      };
    } });
  mechTest({ arg: 'jaw', kind: 'jaw', name: 'Jaw indicators', title: 'Jaw indicators over the working range', short: 'Jaw indicators', stage: 'Jaw indicators', panel: 'Jaw indicator against the position measured on film', more: 'Why three field sizes', limits: 'Linear errors only, no backlash or hysteresis.',
    about: () => [ui.para('The error of a miscalibrated jaw is taken as scaling with the opening, so a jaw that reads right at 100 mm can be wrong by half as much at 50 mm: read it over the clinical range, not at one point.'), TolRow('Jaw position', 'jaw')],
    draw(P) {
      const plot = P.show(qa.errorPlot(P, { id: 'qa-jaw-canvas', label: 'Jaw position error for each jaw and field size', axis: 'measured minus indicated, mm' })); P.wb.words(READ_ERRORS);
      return m => {
        const tol = qa.tol('jaw'), rows = [], pts = []; let w = null;
        for (const k of EDGES) for (const s of [30, 50, 100]) { const ind = (k[1] === '1' ? -1 : 1) * s / 2, act = ind + m.jaw[k] * (s / 100), d = act - ind; if (!w || Math.abs(d) > Math.abs(w.d)) w = { d: d, k: k, s: s }; pts.push({ name: k.toUpperCase() + ', ' + s + ' mm', v: d, tol: tol }); rows.push([k.toUpperCase(), s + ' mm field', mm(ind, 1), mm(act, 2), mm(d, 2), Math.abs(d) <= tol ? 'ok' : 'over']); }
        const ok = Math.abs(w.d) <= tol; plot.set(pts, 'mm');
        P.state('Four jaws, three field sizes', ok ? 'good' : 'bad', (ok ? 'Within tolerance' : 'Over tolerance'));
        P.tiles([{ id: 'qa-jaw-t-w', label: 'Largest jaw error', value: mm(w.d, 2), unit: 'mm', sub: w.k.toUpperCase() + ', ' + w.s + ' mm field; tolerance ' + tol + ' mm', ...good(ok) }, { id: 'qa-jaw-t-n', label: 'Readings over', value: String(rows.filter(r => r[5] === 'over').length), sub: 'of ' + rows.length }]);
        return [ui.table(['Jaw', 'Field', ['Indicated, mm'], ['Measured, mm'], ['Difference, mm'], 'Result'], rows, 'qa-jaw-table', 'Jaw positions indicated and measured'), verdict('qa-jaw-verdict', ok, tol, 'mm')];
      };
    } });
  mechTest({ arg: 'laser', kind: 'laser', name: 'Lasers and ODI', title: 'Lasers and the optical distance indicator', short: 'Lasers and distance', stage: 'Lasers and distance indicator', panel: 'Lasers and optical distance indicator', more: 'The tolerances', limits: 'Readings have 0.05 mm scatter. A constant offset and a slope are the only faults. Lasers are judged with 0.05 mm of reading error allowed.',
    about: () => [TolRow('Lasers', 'laser'), TolRow('ODI', 'odi')],
    draw(P, st) {
      const plot = P.show(qa.errorPlot(P, { id: 'qa-laser-canvas', label: 'Laser offsets and distance-indicator errors', axis: 'offset or error, mm' })); P.wb.words(READ_ERRORS);
      return m => {
        const tol = qa.tol('laser'), todo = qa.tol('odi'), r = qa.rng(st.seed + 9), names = ['Sagittal (head)', 'Left lateral', 'Right lateral'];
        const seen = names.map((n, i) => m.laser[i] + 0.05 * r.gauss()), oe = [90, 100, 110].map(d => [d, m.odi.off + m.odi.slope * (d - 100) * 10]);
        const lr = names.map((n, i) => [n, mm(seen[i], 2), Math.abs(m.laser[i]) <= tol ? 'ok' : 'over']), od = oe.map(e => [e[0] + ' cm', mm(e[1], 2), Math.abs(e[1]) <= todo ? 'ok' : 'over']);
        const ok1 = m.laser.every(x => Math.abs(x) <= tol + 0.05), ok2 = od.every(x => x[2] === 'ok'), wl = seen.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a)), wo = oe.reduce((a, b) => (Math.abs(b[1]) > Math.abs(a[1]) ? b : a));
        plot.set(names.map((n, i) => ({ name: n, v: seen[i], tol: tol })).concat(oe.map(e => ({ name: 'ODI at ' + e[0] + ' cm', v: e[1], tol: todo }))), 'mm');
        P.state('Three lasers, three distances', ok1 && ok2 ? 'good' : 'bad', ok1 && ok2 ? 'Within tolerance' : 'Over tolerance');
        P.tiles([{ id: 'qa-laser-t-w', label: 'Largest laser offset', value: mm(wl, 2), unit: 'mm', sub: names[seen.indexOf(wl)] + '; tolerance ' + tol + ' mm', ...good(ok1) }, { id: 'qa-odi-t-w', label: 'Largest ODI error', value: mm(wo[1], 2), unit: 'mm', sub: 'at ' + wo[0] + ' cm; tolerance ' + todo + ' mm', ...good(ok2) }]);
        return [ui.table(['Laser', ['Offset, mm'], 'Result'], lr, 'qa-laser-table', 'Lasers, offset from the isocentre', { showCaption: true }), verdict('qa-laser-verdict', ok1, tol, 'mm'), ui.table(['Distance', ['Error, mm'], 'Result'], od, 'qa-odi-table', 'Optical distance indicator, error at three distances', { showCaption: true }), verdict('qa-odi-verdict', ok2, todo, 'mm')];
      };
    } });
  mechTest({ arg: 'couch', kind: 'couch', name: 'Couch travel', title: 'Couch travel, 100 mm commanded', short: 'Couch travel', stage: 'Couch travel', panel: 'Couch travel, 100 mm commanded', more: 'The tolerance', limits: 'One distance, no load, no rotation.',
    about: () => [TolRow('Couch travel (absolute)', 'couch')],
    draw(P, st) {
      const plot = P.show(qa.errorPlot(P, { id: 'qa-couch-canvas', label: 'Couch travel error for each axis', axis: 'error over 100 mm, mm' })); P.wb.words(READ_ERRORS);
      return m => {
        const tol = qa.tol('couch'), r = qa.rng(st.seed + 4), AX = [['Vertical', 'v'], ['Longitudinal', 'l'], ['Lateral', 't']], rows = AX.map(a => { const e = m.couch[a[1]]; return [a[0], '100.0', (100 + e + 0.05 * r.gauss()).toFixed(2), mm(e, 2), Math.abs(e) <= tol ? 'ok' : 'over']; });
        const w = AX.reduce((a, b) => (Math.abs(m.couch[b[1]]) > Math.abs(m.couch[a[1]]) ? b : a)), ok = rows.every(x => x[4] === 'ok');
        plot.set(AX.map(a => ({ name: a[0], v: m.couch[a[1]], tol: tol })), 'mm');
        P.state('Three axes, 100 mm commanded on each', ok ? 'good' : 'bad', (ok ? 'Within tolerance' : 'Over tolerance'));
        P.tiles([{ id: 'qa-couch-t-w', label: 'Largest travel error', value: mm(m.couch[w[1]], 2), unit: 'mm', sub: w[0].toLowerCase() + '; tolerance ' + tol + ' mm', ...good(ok) }]);
        return [ui.table(['Axis', ['Commanded, mm'], ['Measured, mm'], ['Error, mm'], 'Result'], rows, 'qa-couch-table', 'Couch travel commanded and measured', { stack: false }), verdict('qa-couch-verdict', ok, tol, 'mm')];
      };
    } });
  // two yes or no checks: nothing is computed, so there is no picture and the checks stand on the stage's own surface
  mechTest({ arg: 'safety', kind: 'safety', name: 'Door and beam-off', title: 'Door interlock and beam-off', short: 'Door and beam-off', stage: 'Door interlock and beam-off', panel: 'What it means', surface: true, more: 'When a safety check fails', limits: 'Two yes or no checks; a real day also tests the emergency stops, the audio-visual monitors and the room radiation warning lights.',
    about: () => [ui.para('A failed safety interlock is not “out of tolerance”: there is no tolerance. Treatment stops until it is repaired and re-tested, whatever else the day holds. Tell the person who maintains the machine, record the fault, and tell the radiation safety officer.'), TolRow('Door interlock', 'door')],
    draw(P) {
      const hold = P.sheet(h('div', { id: 'qa-safety-hold' }));
      return m => {
        const row = (n, ok, what) => [n, ok ? ui.chip('good', 'Works') : ui.chip('bad', 'FAILS'), what], ok = m.door && m.beamoff;
        BL.clear(hold); hold.appendChild(ui.table(['Check', 'Result', 'What it means'], [row('Door open: beam will not start', m.door, 'Open the door, press beam on: nothing may happen.'), row('Beam stops when the door opens', m.beamoff, 'Open the door during an exposure: the beam must stop and the interlock must latch.')], 'qa-safety-table', 'Door interlock and beam-off'));
        P.state('Two checks', ok ? 'good' : 'bad', ok ? 'Treat' : 'Stop treating');
        P.tiles([{ id: 'qa-safety-t', label: 'Safety functions working', value: String((m.door ? 1 : 0) + (m.beamoff ? 1 : 0)), sub: 'of 2', state: ok ? 'good' : 'bad', stateLabel: ok ? 'Treat' : 'Stop' }]);
        return [h('div', { class: 'qa-verdict', id: 'qa-safety-verdict' }, ui.pass(ok, 'both work: treat', 'a safety function failed: stop treating'))];
      };
    } });

  // ---------- topic: imaging ----------
  KINDS.img = { id: 'qa-img-kind', key: 'imgKind' };
  // the faults of an imaging system, drawn from a seed
  const mk = seed => { const r = qa.rng(seed), bad = () => r() < 0.5; return { kv: [bad() ? +r.sign() * r.range(1.2, 2.2) : r.range(-0.4, 0.4), bad() ? +r.sign() * r.range(1.2, 2.2) : r.range(-0.4, 0.4)], scale: 1 + (bad() ? r.sign() * r.range(0.015, 0.03) : r.range(-0.004, 0.004)), sigma: bad() ? r.range(0.65, 0.9) : r.range(0.3, 0.5), offset: bad() ? r.sign() * r.range(10, 20) : r.range(-3, 3), cup: bad() ? r.range(30, 50) : r.range(0, 10) }; };
  const imgFresh = st => { st.seed = store().imgSeed || 8123; st.reveal = false; st.f = mk(st.seed); };
  const imgState = kind => { if (!qa.imaging) { qa.imaging = {}; imgFresh(qa.imaging); } if (kind) qa.imaging.kind = kind; return qa.imaging; };
  function imgTest(o) {
    qa.test(Object.assign({ tab: 'img', group: 'Imaging', fresh: () => imgFresh(imgState()) }, o, { build(P) {
      const st = imgState(o.kind);
      newMachine(P, 'qa-img-new', 'A new imaging system', () => { st.seed = newSeed(); st.f = mk(st.seed); st.reveal = false; save({ imgSeed: st.seed }); });
      const paint = o.draw(P, st);
      return () => { const f = st.f, kids = paint(f); P.panels([U_(o.panel, [].concat(kids, truthPart(P, st, 'qa-img', 'Truth: kV centre off by ' + mm(f.kv[0]) + ', ' + mm(f.kv[1]) + ' mm; scale factor ' + f.scale.toFixed(4) + '; blur sigma ' + f.sigma.toFixed(2) + ' mm; CBCT water offset ' + mm(f.offset, 1) + ' HU, cupping ' + f.cup.toFixed(1) + ' HU.')), 'qa-img-result')]); };
    } }));
  }
  imgTest({ arg: 'imaging', kind: 'coinc', name: 'kV and MV isocentre', title: 'kV and MV imaging isocentre', short: 'kV and MV isocentre', stage: 'kV and MV isocentre', panel: 'Ball centre in the kV image minus the MV image', more: 'Reading the pattern',
    limits: 'One ball, a flat offset, no flex of the imager arms with gantry angle. The offset shown is the kV pattern against the MV one.',
    about: () => [ui.para('The in-plane offset is the same at every gantry angle; the cross-plane offset changes sign as the imager swings round. A kV offset that is the same in the two images and does not change with gantry angle is a source or panel shift, not a flexure.'), TolRow('kV and MV coincidence', 'imaging-coinc')],
    draw(P, st) {
      let a = null, b = null;
      const over = who => m => { const p = who(); if (!p) return; ui.cross(m, 0, 0, BL.css('--ss1'), 14); ui.ring(m, p.u, p.v, BL.css('--ss3'), 4); ui.cross(m, p.u, p.v, BL.css('--ss3'), 5); };
      const words = who => () => { const p = who(); return p ? 'Ball centre at ' + mm(p.u) + ', ' + mm(p.v) + ' mm.' : ''; };
      const kvV = P.image({ id: 'qa-ic-kv', label: 'kV image of the ball', overlay: over(() => b), describe: words(() => b) }), mvV = P.image({ id: 'qa-ic-mv', label: 'MV image of the ball', overlay: over(() => a), describe: words(() => a) });
      P.panes([['kv', 'kV image', kvV, null, 'kV'], ['mv', 'MV image', mvV, null, 'MV']]); P.wb.words('Blue cross: the middle of the image. Green ring: the ball the tool found.');
      return f => {
        const tol = qa.tol('imaging-coinc'), rows = []; let worst = 0;
        const mv = qa.ballImage(0.05, -0.03, { noise: 0.01, seed: st.seed }), kv = qa.ballImage(f.kv[0], f.kv[1], { noise: 0.01, seed: st.seed + 1 }); a = qa.ballFind(mv); b = qa.ballFind(kv);
        for (const g of [0, 90, 180, 270]) { const th = g * RAD, du = (b.u - a.u) * Math.cos(th) + 0.04 * Math.sin(th), dv = b.v - a.v, d = Math.hypot(du, dv); worst = Math.max(worst, d); rows.push([g + '°', mm(du, 2), mm(dv, 2), d.toFixed(2)]); }
        kvV.set({ img: kv, lo: 0, hi: 1.1 }); mvV.set({ img: mv, lo: 0, hi: 1.1 });
        const ok = worst <= tol; P.state('One ball at the isocentre, gantry 0°', ok ? 'good' : 'bad', (ok ? 'Within tolerance' : 'Over tolerance'));
        P.tiles([{ id: 'qa-ic-t-w', label: 'Largest {kV} to {MV} distance', value: worst.toFixed(2), unit: 'mm', sub: 'four gantry angles; tolerance ' + tol + ' mm', ...good(ok) }, { id: 'qa-ic-t-u', label: 'Across, {Δu}', value: mm(b.u - a.u), unit: 'mm', sub: 'kV minus MV, gantry 0°' }, { id: 'qa-ic-t-v', label: 'Up, {Δv}', value: mm(b.v - a.v), unit: 'mm', sub: 'kV minus MV, gantry 0°' }]);
        return [ui.table(['Gantry', ['Δu, mm'], ['Δv, mm'], ['Distance, mm']], rows, 'qa-ic-table', 'Ball centre in the kV image minus the MV image'), verdict('qa-ic-verdict', ok, tol, 'mm')];
      };
    } });
  imgTest({ arg: 'scale', kind: 'scale', name: 'Image scale', title: 'Image scale: two markers 100 mm apart', short: 'Image scale', stage: 'Image scale', panel: 'Two markers 100 mm apart on the phantom', more: 'Why the scale matters', limits: 'Pure magnification error, no distortion or panel tilt.',
    about: () => [ui.para('The marker centres are found as weighted centroids. A scale error means the planning system is shown a patient that is too big or too small, and every shift made from the image carries the same fraction of error.'), TolRow('Image scaling', 'img-scale')],
    draw(P, st) {
      let R = null;
      const view = P.show(P.image({ id: 'qa-sc-canvas', label: 'Two markers 100 mm apart', describe: () => (R ? 'The markers are ' + R.dist.toFixed(2) + ' mm apart in the image.' : ''),
        overlay(m, S) {       // the distance measured in the image, between the two marker centres, and the 100 mm it should be
          if (!R) return; const line = (y, d, col, t) => { const Y = m.Y(y); ui.edged(m.c, col, 2, () => { m.c.moveTo(m.X(-d / 2), Y); m.c.lineTo(m.X(d / 2), Y); for (const x of [-d / 2, d / 2]) { m.c.moveTo(m.X(x), Y - 6); m.c.lineTo(m.X(x), Y + 6); } }); tag(S, t, m.X(0), Y - 9, col); };
          line(7, R.dist, BL.css('--ss4'), 'in the image ' + R.dist.toFixed(2) + ' mm'); line(-11, 100, BL.css('--ss1'), 'on the phantom 100 mm');
        } })); P.own(view.tools('qa-sc'));
      return f => {
        const tol = qa.tol('img-scale'), im = qa.rulerImage(f.scale, { noise: 0.01, seed: st.seed }), r = R = qa.rulerScale(im), err = r.dist - 100, ok = Math.abs(err) <= tol;
        view.set({ img: im, lo: 0, hi: 1.1 }); P.state('Image of the scale phantom, 180 mm × 30 mm', ok ? 'good' : 'bad', (ok ? 'Within tolerance' : 'Over tolerance'));
        P.tiles([{ id: 'qa-sc-t-e', label: 'Error', value: mm(err, 2), unit: 'mm', sub: 'over 100 mm; tolerance ' + tol + ' mm', ...good(ok) }, { id: 'qa-sc-t-d', label: 'Distance in the image', value: r.dist.toFixed(2), unit: 'mm', sub: '100 mm on the phantom' }, { id: 'qa-sc-t-s', label: 'Scale factor', value: r.scale.toFixed(4), sub: 'image ÷ phantom' }]);
        return [h('div', { id: 'qa-sc-out' }, h('p', { text: 'The markers are ' + r.dist.toFixed(2) + ' mm apart in the image, ' + mm(err, 2) + ' mm from the 100 mm on the phantom.' })), verdict('qa-sc-verdict', ok, tol, 'mm')];
      };
    } });
  // the insert as it is shown: the six groups of the strip image in three rows of two, unchanged pixel by pixel
  const barSheet = im => {
    const n = qa.BAR_FREQ.length, gw = im.w / n, gap = 40, out = qa.image(2 * gw + gap, 3 * im.h + 3 * gap, im.px); out.data.fill(0.5);
    for (let g = 0; g < n; g++) { const x0 = (g % 2) * (gw + gap), y0 = gap + Math.floor(g / 2) * (im.h + gap); for (let j = 0; j < im.h; j++) for (let i = 0; i < gw; i++) out.data[(y0 + j) * out.w + x0 + i] = im.data[j * im.w + g * gw + i]; }
    out.at = g => [((g % 2) * (gw + gap) - (out.w - 1) / 2) * im.px, ((out.h - 1) / 2 - Math.floor(g / 2) * (im.h + gap) - gap / 2) * im.px];
    return out;
  };
  imgTest({ arg: 'resolution', kind: 'res', name: 'Resolution', title: 'Resolution: the finest bars that survive', short: 'Resolution', stage: 'Resolution insert', panel: 'Bar patterns, 0.2 to 0.8 line pairs per mm', more: 'When a group counts as resolved',
    limits: 'Blur is a Gaussian and the bars are sinusoids; a real insert has square bars, noise texture and a modulation transfer function that is not Gaussian.',
    about: () => [ui.para('The tool takes a group as resolved when the bars keep a modulation of at least 0.1 after blurring. A person looking at the image will usually agree with that for clean groups and differ near the limit. The required limit for this exercise is 0.5 lp/mm, a teaching value.'), TolRow('Limiting resolution', 'resolution')],
    draw(P, st) {
      let sheet = null;
      const view = P.image({ id: 'qa-res-canvas', label: 'Bar patterns of rising frequency', describe: () => 'Six groups of bars, from 0.2 to 0.8 line pairs per mm.',
        overlay(m, S) { if (sheet) qa.BAR_FREQ.forEach((f, g) => { const p = sheet.at(g); S.text(f.toFixed(2) + ' lp/mm', m.X(p[0]), m.Y(p[1]), { size: 12, mono: true, baseline: 'middle' }); }); } });
      const plot = P.chart('qa-res-chart', 'Modulation of the bars against their frequency');
      P.panes([['image', 'Insert', view], ['mod', 'Modulation', plot]]); P.trace(plot);
      return f => {
        const im = qa.barImage({ sigma: f.sigma, noise: 0.01, seed: st.seed }), mod = qa.barModulation(im), lim = mod.filter(x => x.mod >= 0.1), flim = lim.length ? lim[lim.length - 1].f : 0, ok = flim >= 0.5;
        sheet = barSheet(im); view.set({ img: sheet, lo: 0, hi: 1 });
        plot.set({ x: { label: 'frequency, lp/mm', name: 'frequency', unit: 'lp/mm', min: 0.1, max: 0.9 }, y: { label: 'modulation', min: 0, max: 1 }, marks: [{ x: 0.5, label: 'required' }], legendAlways: true, series: [{ name: 'Modulation', color: '--ss1', pts: mod.map(x => [x.f, x.mod]), markers: 'circle' }, { name: 'Resolved above', color: '--ss3', pts: [[0.1, 0.1], [0.9, 0.1]], dash: [2, 3], width: 1.2 }] });
        P.state('Bar patterns, 0.2 to 0.8 line pairs per mm', ok ? 'good' : 'bad', ok ? 'Within tolerance' : 'Below tolerance');
        P.tiles([{ id: 'qa-res-t', label: 'Highest group resolved', value: flim ? flim.toFixed(2) : 'none', unit: flim ? 'lp/mm' : '', sub: 'required 0.5 lp/mm', ...good(ok), stateLabel: ok ? 'Enough' : 'Too low' }]);
        return [ui.table([['Frequency, lp/mm'], ['Modulation'], 'Resolved (modulation at least 0.1)'], mod.map(x => [x.f.toFixed(2), x.mod.toFixed(2), x.mod >= 0.1 ? 'yes' : 'no']), 'qa-res-table', 'Modulation of each group of bars'), verdict('qa-res-verdict', ok, 0.5, 'lp/mm or better')];
      };
    } });
  imgTest({ arg: 'cbct', kind: 'cbct', name: 'CBCT numbers', title: 'Cone-beam CT numbers in water', short: 'CBCT numbers', stage: 'Cone-beam CT numbers', panel: 'Five regions, 20 mm radius', more: 'What cupping is', limits: 'A uniform disc with a parabolic cupping term and Gaussian noise; no streaks, rings or truncation.',
    about: () => [ui.para('Scatter makes the middle of a cone-beam image of water too dark or too bright compared with the edge (cupping). Number constancy matters for dose calculation on the cone-beam image.'), TolRow('CBCT water', 'cbct-water'), TolRow('CBCT uniformity', 'cbct-uniform')],
    draw(P, st) {
      const NAMES = ['Centre', 'Bottom', 'Top', 'Right', 'Left']; let R = null, im = null;
      const view = P.image({ id: 'qa-cb-canvas', label: 'Cone-beam image of a water cylinder', describe: () => (R ? 'Water phantom, window 60 HU each way. Centre ' + mm(R.centre, 1) + ' HU, edge minus centre ' + mm(R.uniformity, 1) + ' HU.' : ''),
        // the regions that qa.cbctRois averages: radius 5 pixels, at the centre and 18 pixels out. The rows of an image run downwards, so its second region is the bottom one.
        overlay(m) { if (R) [[0, 0], [0, 18], [0, -18], [18, 0], [-18, 0]].forEach(p => ui.ring(m, p[0] * im.px, -p[1] * im.px, BL.css('--ss1'), 5 * im.px)); } });
      const plot = P.chart('qa-cb-chart', 'CT number across the middle of the phantom');
      P.panes([['image', 'Water phantom', view, null, 'Water'], ['line', 'Profile', plot]]); P.trace(plot);
      return f => {
        const tolW = qa.tol('cbct-water'), tolU = qa.tol('cbct-uniform'); im = qa.cbctImage({ offset: f.offset, cup: f.cup, noise: 8, seed: st.seed }); const r = R = qa.cbctRois(im), ok1 = Math.abs(r.centre) <= tolW, ok2 = Math.abs(r.uniformity) <= tolU;
        view.set({ img: im, lo: -60, hi: 60, bar: { min: -60, max: 60, ticks: [-60, 0, 60], label: 'HU' } });
        // the mean of the ten rows either side of the middle, column by column, inside the water
        const pts = []; for (let i = 0; i < im.w; i++) { let s = 0, n = 0; for (let j = 27; j < 37; j++) { const v = im.data[j * im.w + i]; if (v > -900) { s += v; n++; } } if (n === 10) pts.push([(i - (im.w - 1) / 2) * im.px, s / n]); }
        const top = Math.max(60, ...pts.map(p => Math.abs(p[1]))) + 5;
        plot.set({ x: { label: 'position, mm', name: 'position', unit: 'mm' }, y: { label: 'CT number, HU', unit: 'HU', min: -top, max: top }, legendAlways: true, series: [{ name: 'Mean of ten rows', color: '--ss1', pts: pts }, { name: 'Water tolerance', color: '--ss3', pts: [[-112, tolW], [112, tolW]], dash: [2, 3], width: 1.2 }, { color: '--ss3', pts: [[-112, -tolW], [112, -tolW]], dash: [2, 3], width: 1.2 }] });
        P.state('A water cylinder, five regions', ok1 && ok2 ? 'good' : 'bad', ok1 && ok2 ? 'Within tolerance' : 'Over tolerance');
        P.tiles([{ id: 'qa-cb-t-w', label: 'Water, centre', value: mm(r.centre, 1), unit: 'HU', sub: 'tolerance ' + tolW + ' HU', ...good(ok1) }, { id: 'qa-cb-t-u', label: 'Edge minus centre', value: mm(r.uniformity, 1), unit: 'HU', sub: 'tolerance ' + tolU + ' HU', ...good(ok2) }]);
        return [ui.table(['Region', ['Mean, HU']], NAMES.map((n, i) => [n, r.rois[i].toFixed(1)]), 'qa-cb-table', 'Mean CT number of the five regions'), h('div', { class: 'qa-verdict', id: 'qa-cb-verdict' }, ui.pass(ok1, 'water within ' + tolW + ' HU', 'water over ' + tolW + ' HU'), ui.pass(ok2, 'uniform within ' + tolU + ' HU', 'cupping over ' + tolU + ' HU'))];
      };
    } });

  // ---------- topic: a QA day ----------
  // The schedule is the page: nothing is computed, so there is no picture and the table stands on the stage's own surface.
  const dayFresh = st => { st.seed = store().daySeed || 77001; st.m = qa.dayMachine(st.seed); st.done = {}; st.dec = {}; st.finished = false; };
  const dayState = () => { if (!qa.day) { qa.day = {}; dayFresh(qa.day); } return qa.day; };
  qa.test({ arg: 'qaday', tab: 'day', kind: '', name: 'A QA day', group: 'QA day', title: 'A QA day: measure, decide, get feedback', short: 'A QA day', stage: 'The monthly schedule', surface: true,
    more: 'How the decisions are marked', hint: 'measure the output first, then decide what you would do.',
    limits: 'Eighteen tests with one reading each, a small measurement scatter (4% of the tolerance), and between three and five faults, none of them borderline. Readings are made up for the exercise; the tolerances come from the Tolerances tab.',
    about: () => [TolRow('Action rule', 'action-factor'), ui.para('A decision is correct when it matches the rule: within tolerance, treat; over tolerance but within twice it, investigate; beyond that, or a failed interlock, stop. Calling a fault less serious than it is (treating when you should investigate or stop) is the dangerous mistake and is counted separately from calling a good machine bad, which costs patients a delay but not harm. Real decisions weigh the clinical use, the trend and what else the machine is doing; this is a simplification for practice.')],
    fresh: () => dayFresh(dayState()),
    build(P) {
      const st = dayState(), hold = P.sheet(h('div', { id: 'qa-day-hold' })), T = qa.DAY_TESTS;
      P.group('The exercise', [ui.note('It is the monthly QA session. Some of these tests hide a fault. Measure each one, compare the reading with its tolerance, and decide: treat on (within tolerance), investigate (outside tolerance but not alarming: repeat, look for the cause, treat only after review), or stop (a safety function has failed or the error is more than twice the tolerance). You cannot choose before you measure.')]);
      P.own(ui.btn('qa-day-finish', 'Finish and see the feedback', () => P.run('Marking', () => { st.finished = true; }, () => { const sc = qa.dayScore(st.m, st.dec); return 'Monthly QA marked: ' + sc.right + ' of ' + sc.n + ' decisions correct, ' + sc.missed + ' under-called.'; }), 'primary', 'small'),
        ui.btn('qa-day-all', 'Measure everything', () => { for (const t of T) st.done[t.id] = true; P.draw(); qa.say('All ' + T.length + ' monthly tests measured'); }, null, 'small'),
        ui.btn('qa-day-new', 'A new day', () => { st.seed = newSeed(); st.m = qa.dayMachine(st.seed); st.done = {}; st.dec = {}; st.finished = false; save({ daySeed: st.seed }); P.draw(); }, 'quiet', 'small'));
      const reading = rd => (rd.func ? (rd.ok ? 'works' : 'FAILS') : null);
      let goTo = '';
      return () => {
        const doneN = Object.keys(st.done).length, decN = Object.keys(st.dec).length, a = document.activeElement, keep = goTo || (a && a.id && hold.contains(a) ? a.id : ''); goTo = '';
        const rows = T.map(t => {
          const rd = st.done[t.id] ? qa.dayReading(st.m, t.id) : null, tol = tolOf(t);
          const dec = rd ? KIT.seg({ id: 'qa-day-dec-' + t.id, ariaLabel: 'Decision: ' + t.name, items: [['treat', 'Treat'], ['investigate', 'Investigate'], ['stop', 'Stop']], value: st.dec[t.id] || '', size: 'small', onChange: v => { st.dec[t.id] = v; P.draw(); } }) : '';
          return [t.area, t.name, t.func ? 'functional' : (t.tolText || (qa.TOL[t.tol].text || tol + ' ' + t.unit)), rd ? reading(rd) || mm(rd.value, 2) + ' ' + t.unit : KIT.button({ id: 'qa-day-measure-' + t.id, label: 'Measure', size: 'small', ariaLabel: 'Measure: ' + t.name, onClick: () => { st.done[t.id] = true; goTo = 'qa-day-dec-' + t.id + '-treat'; P.draw(); } }), dec];
        });
        BL.clear(hold); hold.appendChild(ui.table(['Area', 'Test', 'Tolerance', 'Reading', 'Decision'], rows, 'qa-day-table', 'The monthly schedule'));
        if (keep) { const n = BL.$(keep); if (n) { try { n.focus({ preventScroll: true }); } catch (e) { /* not essential */ } } }
        P.state(doneN + ' of ' + T.length + ' measured, ' + decN + ' decided');
        const sc = st.finished ? qa.dayScore(st.m, st.dec) : null;
        P.tiles(sc ? [{ id: 'qa-day-t-right', label: 'Correct decisions', value: String(sc.right), sub: 'of ' + sc.n }, { id: 'qa-day-t-missed', label: 'Under-called', value: String(sc.missed), sub: 'less serious than it is', state: sc.missed ? 'bad' : 'good', stateLabel: sc.missed ? 'Look again' : 'None' }, { id: 'qa-day-t-over', label: 'Over-called', value: String(sc.over), sub: 'more serious than it is' }, { id: 'qa-day-t-not', label: 'Not decided', value: String(sc.notDone), sub: 'no decision given' }]
          : [{ id: 'qa-day-t-done', label: 'Measured', value: String(doneN), sub: 'of ' + T.length }, { id: 'qa-day-t-dec', label: 'Decided', value: String(decN), sub: 'of ' + T.length }]);
        P.panels(!sc ? [] : [U_('Feedback', [h('p', { id: 'qa-day-score', text: 'Correct decisions: ' + sc.right + ' of ' + sc.n + '. Faults hidden today: ' + sc.rows.filter(r => r.fault).length + '. Under-called: ' + sc.missed + '. Over-called: ' + sc.over + '. Not decided: ' + sc.notDone + '.' }),
          sc.missed ? h('div', { class: 'callout warn', id: 'qa-day-warn' }, h('p', { class: 'small', text: 'You treated or investigated where a stronger action was needed ' + sc.missed + ' time(s). On a real machine that is the mistake that reaches patients.' })) : null,
          ui.table(['Test', ['Reading'], 'Hidden fault', 'Right decision', 'Yours', 'Mark'], sc.rows.map(r => [r.t.name, reading(r.rd) || mm(r.rd.value, 2) + ' ' + r.t.unit, r.fault ? 'yes' : 'no', r.want, r.got || '–', r.verdict]), 'qa-day-feedback', 'Each decision marked')], 'qa-day-result')]);
      };
    } });

  // =====================================================================================================
  // Your own data. The trainee loads measurements or images (BL.importer); the same analysis functions as above run on them.
  // Pure functions first (they are tested without a page), then the tab.
  // =====================================================================================================
  const IMP = () => BL.importer;
  const median = a => { const s = Array.from(a).filter(isFinite).sort((p, q) => p - q), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : NaN; };
  const percentile = (a, p) => { const s = Array.from(a).filter(isFinite).sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.max(0, Math.floor(p * (s.length - 1))))] : NaN; };
  // An imported image result as a QA image { w, h, px, data } (mm at the isocentre plane), flipped or inverted as asked.
  qa.ownImage = function (r, o) {
    o = o || {};
    const sq = IMP().asSquare(r, o.px); if (!sq) return null;
    let d = sq.data;
    if (o.flipX || o.flipY) {
      const out = new Float32Array(d.length);
      for (let j = 0; j < sq.h; j++) for (let i = 0; i < sq.w; i++) out[j * sq.w + i] = d[(o.flipY ? sq.h - 1 - j : j) * sq.w + (o.flipX ? sq.w - 1 - i : i)];
      d = out;
    }
    const img = { w: sq.w, h: sq.h, px: sq.px, data: d };
    if (o.invert === true || (o.invert === 'auto' && qa.looksInverted(img))) { let mx = -Infinity, mn = Infinity; for (let i = 0; i < d.length; i++) { if (d[i] > mx) mx = d[i]; if (d[i] < mn) mn = d[i]; } const out = new Float32Array(d.length); for (let i = 0; i < d.length; i++) out[i] = mx + mn - d[i]; img.data = out; img.inverted = true; }
    return img;
  };
  // Bright features on a dark background are expected. If the typical pixel is nearer the top of the range than the bottom, the image is taken to be inverted.
  qa.looksInverted = function (img) {
    const lo = percentile(img.data, 0.001), hi = percentile(img.data, 0.999), md = median(img.data);
    return (md - lo) > (hi - md);
  };
  // the brightest 5 mm block: where the field (or the star) is
  qa.blobCentre = function (img) {
    const b = Math.max(1, Math.round(5 / img.px)), nbx = Math.floor(img.w / b), nby = Math.floor(img.h / b); let best = -Infinity, bi = 0, bj = 0;
    for (let J = 0; J < nby; J++) for (let I = 0; I < nbx; I++) { let s = 0; for (let j = 0; j < b; j++) for (let i = 0; i < b; i++) s += img.data[(J * b + j) * img.w + I * b + i]; if (s > best) { best = s; bi = I * b + (b - 1) / 2; bj = J * b + (b - 1) / 2; } }
    return { u: (bi - (img.w - 1) / 2) * img.px, v: ((img.h - 1) / 2 - bj) * img.px };
  };
  // A window of the image with its centre on a pixel near (u0, v0) mm. Returns the window and the offset of its centre in mm.
  qa.cropAt = function (img, u0, v0, half) {
    const i0 = Math.round(u0 / img.px + (img.w - 1) / 2), j0 = Math.round((img.h - 1) / 2 - v0 / img.px);
    let r = Math.floor(half / img.px); r = Math.max(2, Math.min(r, i0, j0, img.w - 1 - i0, img.h - 1 - j0));
    const n = 2 * r + 1, out = qa.image(n, n, img.px);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) out.data[j * n + i] = img.data[(j0 - r + j) * img.w + (i0 - r + i)];
    out.u = (i0 - (img.w - 1) / 2) * img.px; out.v = ((img.h - 1) / 2 - j0) * img.px;
    return out;
  };
  // Winston-Lutz from a set of images [{ img, G, C, T }]: each image is cropped round the field, analysed like the simulated ones, then solved in 3D.
  qa.ownWl = function (shots, o) {
    o = o || {};
    const per = shots.map(s => {
      const c = qa.cropAt(s.img, qa.blobCentre(s.img).u, qa.blobCentre(s.img).v, o.half || 35);
      return { G: s.G, C: s.C, T: s.T, res: qa.wlAnalyse(c) };
    });
    const m = per.filter(p => p.res).map(p => ({ G: p.G, C: p.C, T: p.T, du: p.res.du, dv: p.res.dv }));
    return { per: per, sol: m.length ? qa.wlSolve(m) : null, used: m.length };
  };
  qa.ownSampleWl = function (ball, seed) {
    const cfg = { ball: ball || [0.5, 0.4, 0.3], sag: 0, coll: [0, 0], couch: [0, 0] };
    return qa.WL_SET.map((a, k) => ({ G: a[0], C: a[1], T: a[2], img: qa.wlImage(cfg, a[0], a[1], a[2], { noise: 0.004, seed: (seed || 5) + 17 * k }) }));
  };
  // Star shot: find the centre of the star from the bright pixels, resample on a circle round it, join opposite crossings, smallest circle.
  qa.ownStar = function (img0, o) {
    o = o || {};
    const img = img0.data ? img0 : null; if (!img) return null;
    let im = img;
    if (o.invert === true || (o.invert === 'auto' && qa.looksInverted(img))) { let mx = -Infinity, mn = Infinity; for (let i = 0; i < img.data.length; i++) { if (img.data[i] > mx) mx = img.data[i]; if (img.data[i] < mn) mn = img.data[i]; } im = { w: img.w, h: img.h, px: img.px, data: Float32Array.from(img.data, v => mx + mn - v) }; }
    const md = median(im.data), hi = percentile(im.data, 0.9995), cen = qa.centroid(im, { thr: md + 0.5 * (hi - md) });
    if (!cen) return null;
    const half = Math.min((im.w - 1) / 2 - Math.abs(cen.u) / im.px, (im.h - 1) / 2 - Math.abs(cen.v) / im.px) * im.px;
    const crop = qa.cropAt(im, cen.u, cen.v, half);
    const f = qa.starFind(crop, o.radius ? { radius: o.radius } : {});
    const sol = f.lines.length >= 3 ? qa.starSolve(f.lines) : null;
    if (!sol) return { found: f, sol: null, crop: crop };
    const c = { x: crop.u + sol.x, y: crop.v + sol.y };
    return { found: f, sol: { x: c.x, y: c.y, radius: sol.radius }, crop: crop, centroid: cen };
  };
  qa.ownSampleStar = function (seed) {
    const m = qa.starMachine(seed || 771, 0.3), cx = 3.1, cy = -2.4;
    const lines = m.lines.map(l => ({ ang: l.ang, off: l.off + (-Math.sin(l.ang * RAD)) * cx + Math.cos(l.ang * RAD) * cy }));
    return { img: qa.starImage(lines, { noise: 0.01, seed: seed || 771 }), truth: qa.starSolve(m.lines).radius };
  };
  // Picket fence from an EPID image. Leaf pairs run along the image rows, pickets are columns. Returns centre errors per leaf pair and picket
  // (and the two tip errors, when the open-field level is given), after the common shift of the whole pattern is removed.
  qa.ownPicket = function (img0, o) {
    o = o || {};
    let img = img0;
    if (o.rotate) { const t = new Float32Array(img.w * img.h); for (let j = 0; j < img.h; j++) for (let i = 0; i < img.w; i++) t[i * img.h + (img.h - 1 - j)] = img.data[j * img.w + i]; img = { w: img.h, h: img.w, px: img.px, data: t }; }
    const px = img.px, w = img.w, hh = img.h, leafW = o.leafW || 5, gap = o.gap || 2, spacing = o.spacing || 20;
    const col = new Float64Array(w); for (let j = 0; j < hh; j++) for (let i = 0; i < w; i++) col[i] += img.data[j * w + i] / hh;
    const lo = percentile(col, 0.1), hi = percentile(col, 0.999), thr = lo + 0.5 * (hi - lo);
    // pickets: runs of columns above half height; centre of each by weight
    const cens = []; let i = 0;
    while (i < w) { if (col[i] > thr) { let s = 0, sw = 0, k = i; while (k < w && col[k] > thr) { const v = col[k] - lo; s += v * k; sw += v; k++; } if (k - i >= 1) cens.push(s / sw); i = k; } else i++; }
    if (cens.length < 3) return { error: 'Fewer than three pickets were found. Check that the leaves run along the rows of the image (tick “rotate by 90°” if not) and that the pixel size is right.' };
    const nk = cens.length, uCen = cens.map(c => (c - (w - 1) / 2) * px), mid = (uCen[0] + uCen[nk - 1]) / 2;
    // rows: where the pickets stand out from the dark between them (so the jaws, or a rough threshold, do not decide it)
    const rowv = new Float64Array(hh), rr = Math.max(1, Math.round(1.5 / px)), onP = [], offP = [];
    for (let k = 0; k < nk; k++) { const c = Math.round(cens[k]); for (let q = -rr; q <= rr; q++) if (c + q >= 0 && c + q < w) onP.push(c + q); if (k < nk - 1) { const m = Math.round((cens[k] + cens[k + 1]) / 2); for (let q = -rr; q <= rr; q++) if (m + q >= 0 && m + q < w) offP.push(m + q); } }
    for (let j = 0; j < hh; j++) { let a = 0, b = 0; for (const q of onP) a += img.data[j * w + q]; for (const q of offP) b += img.data[j * w + q]; rowv[j] = a / onP.length - b / (offP.length || 1); }
    const rthr = 0.5 * percentile(rowv, 0.95);
    let ja = 0, jb = hh - 1; while (ja < hh && rowv[ja] < rthr) ja++; while (jb > ja && rowv[jb] < rthr) jb--;
    const pairs = Math.floor((jb - ja + 1) * px / leafW + 1e-6);
    if (pairs < 3) return { error: 'Fewer than three leaf pairs were found in the bright strips.' };
    // a window with its centre on the middle of the pickets and the leaf pairs starting at its top
    const wid = Math.round(((nk + 1) * spacing) / px), ic = Math.round((mid / px) + (w - 1) / 2), left = ic - Math.floor(wid / 2), rows = Math.round(pairs * leafW / px);
    if (left < 0 || left + wid > w || ja + rows > hh) return { error: 'The pickets run too close to the edge of the image. Crop or re-take it.' };
    const sub = qa.image(wid, rows, px);
    for (let j = 0; j < rows; j++) for (let q = 0; q < wid; q++) sub.data[j * wid + q] = img.data[(ja + j) * w + left + q];
    const nom = []; for (let k = 0; k < nk; k++) nom.push((k - (nk - 1) / 2) * spacing);
    const haveOpen = o.open > 0, cfg = { pairs: pairs, leafW: leafW, pickets: nom, gap: gap, px: px, open: haveOpen ? o.open : hi };
    const R = qa.picketAnalyse(sub, cfg);
    const all = []; for (const r of R.centre) for (const v of r) all.push(v);
    const shift = median(all);
    const cen = R.centre.map(r => r.map(v => v - shift)), leaf = cen.map(r => r.reduce((a, b) => a + b, 0) / r.length);
    const out = { pairs: pairs, pickets: nk, spacingFound: (uCen[nk - 1] - uCen[0]) / (nk - 1), shift: shift, centre: cen, leafCentre: leaf, tips: haveOpen, window: sub, cfg: cfg, worst: { mm: 0, pair: -1, picket: -1, bank: '' } };
    if (haveOpen) {
      out.A = cen.map((r, p) => r.map((v, k) => v - (R.width[p][k] - gap) / 2)); out.B = cen.map((r, p) => r.map((v, k) => v + (R.width[p][k] - gap) / 2));
      out.leafA = out.A.map(r => r.reduce((a, b) => a + b, 0) / r.length); out.leafB = out.B.map(r => r.reduce((a, b) => a + b, 0) / r.length);
      out.A.forEach((r, p) => r.forEach((v, k) => { if (Math.abs(v) > Math.abs(out.worst.mm)) out.worst = { mm: v, pair: p, picket: k, bank: 'A' }; }));
      out.B.forEach((r, p) => r.forEach((v, k) => { if (Math.abs(v) > Math.abs(out.worst.mm)) out.worst = { mm: v, pair: p, picket: k, bank: 'B' }; }));
    } else cen.forEach((r, p) => r.forEach((v, k) => { if (Math.abs(v) > Math.abs(out.worst.mm)) out.worst = { mm: v, pair: p, picket: k, bank: 'centre' }; }));
    return out;
  };
  qa.ownSamplePicket = function (seed) {
    const f = { noise: 0.02, leaf: { pair: 16, bank: 'A', mm: 1.2 }, bank: null, sag: 0 }, err = qa.picketErrors(f, {}, 0, seed || 7), img = qa.picketImage({}, err, { noise: 0.004, seed: seed || 3 });
    return { img: img, truth: { pair: 16, bank: 'A', mm: 1.2 }, open: 1 };
  };
  // Output constancy from a list of readings (and, optionally, dates): percent of baseline, control limits from the first n readings, Shewhart rules.
  qa.ownOutput = function (values, o) {
    o = o || {};
    const n = values.length, nb = Math.max(3, Math.min(n, o.base || Math.min(20, Math.floor(n / 2)))), base = o.baseline > 0 ? o.baseline : values.slice(0, nb).reduce((a, b) => a + b, 0) / nb;
    const pct = values.map(v => 100 * v / base), cl = qa.controlLimits(pct.slice(0, nb)), hits = qa.shewhart(pct, cl.mean, cl.sigma), after = hits.filter(x => x.i >= nb), tol = qa.tol('out-daily'), tm = qa.tol('out-monthly');
    let firstTol = -1, firstMonthly = -1; for (let i = 0; i < n; i++) { if (firstTol < 0 && Math.abs(pct[i] - 100) > tol) firstTol = i; if (firstMonthly < 0 && Math.abs(pct[i] - 100) > tm) firstMonthly = i; }
    return { n: n, nb: nb, baseline: base, pct: pct, cl: cl, hits: hits, firstRule: after.length ? after[0] : null, firstTol: firstTol, firstMonthly: firstMonthly, tol: tol, tolMonthly: tm };
  };
  // A date as a number of days, from yyyy-mm-dd, dd/mm/yyyy or anything Date can read; NaN if it cannot be read.
  qa.ownDay = function (s) {
    if (typeof s === 'number') return s;
    const t = String(s).trim(); let m = t.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/);
    if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000;
    m = t.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})/);
    if (m) return Date.UTC(+m[3], +m[2] - 1, +m[1]) / 86400000;
    const d = Date.parse(t); return isFinite(d) ? d / 86400000 : NaN;
  };
  qa.ownSampleOutput = function () {
    const v = qa.outputSeries({ n: 60, seed: 3131, drift: { start: 34, rate: 0.15 } }), rows = v.map((p, i) => { const d = new Date(Date.UTC(2026, 0, 5 + i)); return [d.toISOString().slice(0, 10), +(20 * p / 100).toFixed(4)]; });
    return { table: { kind: 'table', name: 'sample output series', columns: [{ name: 'Date', unit: '' }, { name: 'Reading', unit: 'nC' }], rows: rows, meta: {} }, truthStart: 34 };
  };
  // Flatness and symmetry from a measured profile: positions in mm, any dose unit. The profile is centred on the 50% edges first.
  qa.ownProfile = function (pos, dose) {
    const idx = pos.map((p, i) => i).filter(i => isFinite(pos[i]) && isFinite(dose[i])).sort((a, b) => pos[a] - pos[b]);
    if (idx.length < 8) return null;
    const x = idx.map(i => pos[i]), y = idx.map(i => dose[i]), mx = Math.max.apply(null, y), half = mx / 2;
    let L = NaN, R = NaN;
    for (let i = 1; i < x.length; i++) { if (isNaN(L) && y[i - 1] < half && y[i] >= half) L = x[i - 1] + (half - y[i - 1]) / (y[i] - y[i - 1]) * (x[i] - x[i - 1]); if (y[i - 1] >= half && y[i] < half) R = x[i - 1] + (y[i - 1] - half) / (y[i - 1] - y[i]) * (x[i] - x[i - 1]); }
    if (!isFinite(L) || !isFinite(R)) return null;
    const c0 = (L + R) / 2, pts = x.map((v, i) => [v - c0, y[i]]), st = qa.profileStats(pts);
    st.centreIn = c0; st.pts = pts; return st;
  };
  qa.ownSampleProfile = function (tilt) {
    const s = 3 * Math.SQRT2, t = tilt === undefined ? 0.01 : tilt, pos = [], dose = []; let k = 0;
    for (let x = -140; x <= 140.001; x += 1) { pos.push(+x.toFixed(2)); dose.push(100 * (0.5 * (erf((x + 100) / s) - erf((x - 100) / s))) * (1 + 0.02 * Math.pow(x / 100, 2)) * (1 + t * x / 100)); k++; }
    return { pos: pos, dose: dose, tilt: t };
  };
  // A plane of a dose result as { nx, ny, dx, dy, ox, oy, data } in the unit given (Gy for DICOM).
  qa.ownPlane = function (d, slice) {
    const k = Math.max(0, Math.min((d.nz || 1) - 1, slice || 0)), n = d.nx * d.ny;
    return { nx: d.nx, ny: d.ny, dx: d.spacing[0], dy: d.spacing[1], ox: d.origin ? d.origin[0] : 0, oy: d.origin ? d.origin[1] : 0, data: d.data.subarray ? d.data.subarray(k * n, (k + 1) * n) : d.data.slice(k * n, (k + 1) * n) };
  };
  const sample2 = (P, x, y) => {
    const fi = (x - P.ox) / P.dx, fj = (y - P.oy) / P.dy;
    if (fi < -1e-9 || fj < -1e-9 || fi > P.nx - 1 + 1e-9 || fj > P.ny - 1 + 1e-9) return NaN;
    const i = Math.min(P.nx - 2 < 0 ? 0 : P.nx - 2, Math.max(0, Math.floor(fi))), j = Math.min(P.ny - 2 < 0 ? 0 : P.ny - 2, Math.max(0, Math.floor(fj))), a = fi - i, b = fj - j, d = P.data, k = j * P.nx + i, k1 = Math.min(P.nx - 1, i + 1) - i, k2 = (Math.min(P.ny - 1, j + 1) - j) * P.nx;
    return (1 - b) * ((1 - a) * d[k] + a * d[k + k1]) + b * ((1 - a) * d[k + k2] + a * d[k + k2 + k1]);
  };
  // Gamma between two dose planes, over the part they share, on one square grid with the reference's finest spacing.
  qa.ownGamma = function (ref, ev, o) {
    o = o || {};
    const R = qa.ownPlane(ref, o.sliceRef), E = qa.ownPlane(ev, o.sliceEv), px = Math.min(R.dx, R.dy);
    const xr0 = R.ox, yr0 = R.oy, xe1 = E.ox + (E.nx - 1) * E.dx, ye1 = E.oy + (E.ny - 1) * E.dy, xr1 = R.ox + (R.nx - 1) * R.dx, yr1 = R.oy + (R.ny - 1) * R.dy;
    const ax = Math.max(xr0, E.ox), bx = Math.min(xr1, xe1), ay = Math.max(yr0, E.oy), by = Math.min(yr1, ye1);
    if (!(bx - ax > 4 * px && by - ay > 4 * px)) return { error: 'The two dose planes do not overlap enough to compare. Their positions (origin) in the files must refer to the same coordinates.' };
    const i0 = Math.ceil((ax - xr0) / px - 1e-6), j0 = Math.ceil((ay - yr0) / px - 1e-6), w = Math.floor((bx - (xr0 + i0 * px)) / px + 1e-6) + 1, hh = Math.floor((by - (yr0 + j0 * px)) / px + 1e-6) + 1;
    const a = qa.image(w, hh, px), b = qa.image(w, hh, px);
    for (let j = 0; j < hh; j++) for (let i = 0; i < w; i++) { const x = xr0 + (i0 + i) * px, y = yr0 + (j0 + j) * px; a.data[j * w + i] = sample2(R, x, y); b.data[j * w + i] = sample2(E, x, y); }
    const same = R.nx === E.nx && R.ny === E.ny && Math.abs(R.dx - E.dx) < 1e-9 && Math.abs(R.dy - E.dy) < 1e-9 && Math.abs(R.ox - E.ox) < 1e-9 && Math.abs(R.oy - E.oy) < 1e-9 && Math.abs(R.dx - R.dy) < 1e-9;
    for (let k = 0; k < a.data.length; k++) if (!isFinite(b.data[k])) b.data[k] = 0;
    const g = qa.gamma2d(a, b, { dd: o.dd || 3, dta: o.dta || 3, thr: o.thr === undefined ? 10 : o.thr, local: !!o.local });
    return Object.assign(g, { ref: a, ev: b, interpolated: !same, px: px, overlap: [w, hh] });
  };
  qa.ownSampleGamma = function () {
    const r = qa.gammaField({}), e = qa.gammaField({ shift: 3 }), mk = (im, nm) => ({ kind: 'dose', name: nm, nx: im.w, ny: im.h, nz: 1, spacing: [im.px, im.px, 1], origin: [0, 0, 0], data: Float32Array.from(im.data, v => v * 0.02), meta: { sample: true } });
    return { ref: mk(r, 'sample reference'), ev: mk(e, 'sample measured (3 mm shift)') };
  };

  // ---------- topic: my data ----------
  // One set-up for each kind of data. What was loaded stays while the program is open (or until "Clear my data"); picking a
  // set-up again does not throw it away.
  KINDS.own = { id: 'qa-own-kind', key: 'ownKind' };
  const RESULT = 'Your result, against the tolerance';
  const ownState = kind => {
    const st = qa.own || (qa.own = { err: '', wl: { shots: [], sel: 0, flipX: false, flipY: false, px: '' }, star: { opts: { invert: 'auto' }, radius: '' }, pf: { leafW: 5, gap: 2, spacing: 20, open: '', rotate: false, invert: 'auto' }, out: { base: '', baseline: '' }, prof: { base: null }, gam: { dd: 3, dta: 3, thr: 10, local: false, sliceRef: -1, sliceEv: -1 } });
    if (kind && st.kind !== kind) { st.kind = kind; st.err = ''; }
    return st;
  };
  const verdictLine = (id, nodes) => h('div', { class: 'qa-verdict', id: id }, nodes);
  const assume = (id, text) => h('p', { class: 'small muted', id: id, text: 'What the analysis assumes. ' + text });
  // the message of a file that could not be used: said at once, under the drop zone
  const errLine = (P, st) => { const p = h('p', { class: 'small imp-err', id: 'qa-own-error', role: 'alert' }); return { el: p, sync: () => { if (p.textContent !== st.err) p.textContent = st.err; p.hidden = !st.err; } }; };
  const wipe = (P, st, key, clear) => { clear(); IMP().forget('qa-' + key); st.err = ''; BL.toast('Your data was cleared.'); P.draw(); };
  // the parts every kind shares: the drop zone in the dock; the dialog, a sample and "Clear my data" in the toolbar
  function loader(P, st, k, o) {
    const zone = h('div', { id: 'qa-own-' + k + '-drop' }), err = errLine(P, st);
    IMP().dropZone(zone, { accept: o.accept, hint: o.hint, onData: o.onData, onError: e => { st.err = e.message; P.draw(); } });
    P.group(o.group, [zone, err.el].concat(o.kids || [], IMP().privacyNote()));
    P.own(ui.btn('qa-own-' + k + '-open', 'Choose a file or paste a table', () => IMP().open({ accept: o.accept, title: o.title, help: o.help, columns: o.columns, sample: o.dialogSample, onData: o.onData }), 'primary', 'small'),
      ui.btn('qa-own-' + k + '-sample', 'Try a sample', () => { st.err = ''; o.sample(); P.draw(); }, null, 'small'), ui.btn('qa-own-' + k + '-clear', 'Clear my data', () => wipe(P, st, k, o.clear), 'quiet', 'small'));
    return err;
  }
  const own = o => qa.test(Object.assign({ tab: 'own', group: 'My data', stage: o.name, more: 'Using your own measurements', about: () => [ui.para('Use your own measurements and images in the same tests. Load a file, or paste a table; the program runs exactly the analysis it runs on the simulated data and puts your result beside the tolerance. Everything stays in this browser: nothing is uploaded. Use phantom or QA images, not patient images.')] }, o));
  const window_ = img => ({ lo: percentile(img.data, 0.01), hi: percentile(img.data, 0.999) });

  own({ arg: 'own-wl', kind: 'wl', name: 'Winston-Lutz', title: 'My Winston-Lutz images', lead: 'Isocentre radius', short: 'My Winston-Lutz',
    build(P) {
      const st = ownState('wl'), S = st.wl, imageOf = s => qa.ownImage(s.raw, { px: parseFloat(S.px) || undefined, flipX: S.flipX, flipY: S.flipY, invert: 'auto' });
      const read = s => { const c = qa.blobCentre(s.img); s.crop = qa.cropAt(s.img, c.u, c.v, 35); s.res = qa.wlAnalyse(s.crop); };
      const flip = k => v => { S[k] = v; S.shots.forEach(s => { if (s.raw) { s.img = imageOf(s); s.crop = null; } }); };
      const add = res => {
        st.err = '';
        if (res.kind !== 'image') { st.err = 'Load an image file (DICOM, TIFF or PNG).'; P.draw(); return; }
        const m = res.meta || {}, at = v => (v === null || v === undefined ? 0 : v), s = { name: res.name, raw: res, G: at(m.gantry), C: at(m.collimator), T: at(m.couch), fromTags: m.gantry !== null && m.gantry !== undefined };
        s.img = imageOf(s);
        if (!s.img) { st.err = 'This image has no pixel size. Enter it in “Pixel size” (mm at the isocentre plane) and load it again.'; P.draw(); return; }
        S.shots.push(s); S.sel = S.shots.length - 1; P.draw();
      };
      const err = loader(P, st, 'wl', { group: 'Load the images', accept: ['image'], hint: 'Drop all the images of one set here (DICOM RT images or image files)', title: 'Add a Winston-Lutz image', help: 'A small field with a ball in it, one image for each gantry, collimator and couch angle. DICOM images give the angles themselves; for other files enter them in the table.', onData: add,
        sample: () => { S.shots = qa.ownSampleWl().map((q, k) => ({ name: 'sample ' + (k + 1), raw: null, img: q.img, G: q.G, C: q.C, T: q.T, fromTags: true })); S.sample = true; S.sel = 0; }, clear: () => { S.shots = []; S.sample = false; S.sel = 0; },
        kids: [P.num({ id: 'qa-own-wl-px', label: 'Pixel size if the file has none', unit: 'mm', min: 0, max: 10, step: 0.01, decimals: 3, hint: '0: use the size in the file.', get: () => +S.px || 0, set: v => { S.px = v ? String(v) : ''; } }), P.toggle({ id: 'qa-own-wl-flipx', label: 'Flip left to right', get: () => S.flipX, set: flip('flipX') }), P.toggle({ id: 'qa-own-wl-flipy', label: 'Flip top to bottom', get: () => S.flipY, set: flip('flipY') })] });
      const now = () => S.shots[S.sel];
      const view = P.image({ id: 'qa-own-wl-canvas', label: 'Your Winston-Lutz image', describe: () => { const s = now(); return s && s.res ? 'Image ' + (S.sel + 1) + ' of ' + S.shots.length + ': ball to field centre ' + s.res.dist.toFixed(2) + ' mm.' : ''; },
        overlay(m) { const s = now(); if (!s || !s.res) return; ui.cross(m, s.res.field.u, s.res.field.v, BL.css('--ss1'), 14); ui.ring(m, s.res.ball.u, s.res.ball.v, BL.css('--ss3'), 2.5); ui.cross(m, s.res.ball.u, s.res.ball.v, BL.css('--ss3'), 5); } });
      const plot = P.chart('qa-own-wl-chart', 'Ball centre minus field centre for each of your images');
      P.panes([['image', 'Your image', view, null, 'Image'], ['offsets', 'Offsets', plot]]); P.trace(plot);
      return () => {
        err.sync(); const n = S.shots.length, tolR = qa.tol('iso-radius'); S.sel = Math.min(Math.max(0, S.sel), Math.max(0, n - 1));
        S.shots.forEach(s => { if (!s.crop) read(s); }); const s = now();
        view.set(s ? Object.assign({ img: s.crop }, window_(s.crop)) : null, 'Load the images, or try the sample.');
        const pts = k => S.shots.map((q, i) => [i + 1, q.res ? q.res[k] : NaN]).filter(p => isFinite(p[1]));
        plot.set({ x: { label: 'image', name: 'image', min: 0.5, max: Math.max(4, n) + 0.5 }, y: { label: 'offset, mm', unit: 'mm' }, legendAlways: true, empty: 'Each image adds its offset here.', series: n ? [{ name: 'Across, Δu', color: '--ss1', pts: pts('du'), markers: 'circle' }, { name: 'Up, Δv', color: '--ss4', pts: pts('dv'), markers: 'square', dash: [5, 3] }] : [] });
        const cell = (k, i) => { const e = h('input', { class: 'input num qa-cell', type: 'number', step: 'any', id: 'qa-own-wl-' + k + '-' + i, 'aria-label': ({ g: 'Gantry', c: 'Collimator', t: 'Couch' })[k] + ' angle of image ' + (i + 1) }); e.value = String(S.shots[i][k.toUpperCase()]); e.addEventListener('change', () => { const x = parseFloat(e.value); S.shots[i][k.toUpperCase()] = isFinite(x) ? x : 0; P.draw(); }); return e; };
        const rows = S.shots.map((q, i) => [KIT.button({ id: 'qa-own-wl-view-' + i, label: String(i + 1), size: 'small', kind: 'quiet', pressed: i === S.sel, ariaLabel: 'Show image ' + (i + 1), onClick: () => { S.sel = i; P.draw(); } }), q.name, cell('g', i), cell('c', i), cell('t', i), q.res ? mm(q.res.du) : '–', q.res ? mm(q.res.dv) : '–', q.res ? q.res.dist.toFixed(2) : 'no field and ball found']);
        const an = [], shots = S.shots.filter(q => q.res).map(q => ({ G: q.G, C: q.C, T: q.T, du: q.res.du, dv: q.res.dv })), f = v => (isFinite(v) ? mm(v) : '–'), sol = S.sol = shots.length ? qa.wlSolve(shots) : null;
        if (sol) {
          const ok1 = sol.isoRadius <= tolR, ok2 = sol.maxAll <= tolR, off = Math.hypot(sol.ball[0] || 0, sol.ball[1] || 0, sol.ball[2] || 0);
          P.tiles([{ id: 'qa-own-wl-t-iso', label: 'Isocentre radius', value: sol.isoRadius.toFixed(2), unit: 'mm', sub: 'tolerance ' + tolR + ' mm', ...good(ok1) }, { id: 'qa-own-wl-t-max', label: 'Largest miss, all images', value: sol.maxAll.toFixed(2), unit: 'mm', sub: 'with couch rotation; tolerance ' + tolR + ' mm', ...good(ok2) }, { id: 'qa-own-wl-t-off', label: 'Ball offset', value: off.toFixed(2), unit: 'mm', sub: 'from the isocentre' }]);
          P.state('Image ' + (S.sel + 1) + ' of ' + n + ': gantry ' + s.G + '°, collimator ' + s.C + '°, couch ' + s.T + '°', ok1 && ok2 ? 'good' : 'bad', (ok1 && ok2 ? 'Within tolerance' : 'Over tolerance'));
          an.push(h('p', { id: 'qa-own-wl-offset', text: 'Ball offset from the isocentre: ' + off.toFixed(2) + ' mm. Couch shift to correct it: ' + f(sol.shift[0]) + ', ' + f(sol.shift[1]) + ', ' + f(sol.shift[2]) + ' mm (x, y, z).' }));
          an.push(h('dl', { class: 'kv small', id: 'qa-own-wl-ball' }, [['Ball, lateral (x)', 0], ['Ball, longitudinal (y)', 1], ['Ball, vertical (z)', 2]].map(r => [h('dt', { text: r[0] }), h('dd', { text: f(sol.ball[r[1]]) + ' mm' })])));
          an.push(verdictLine('qa-own-wl-verdict', [ui.pass(ok1, 'your radius is within ' + tolR + ' mm', 'your radius is over ' + tolR + ' mm'), ui.pass(ok2, 'with couch rotation: within ' + tolR + ' mm', 'with couch rotation: over ' + tolR + ' mm')]));
          if (n < 4) an.push(ui.note('Four gantry angles are the least that locate the ball in three dimensions; the result above is for the images you have.'));
        } else { P.tiles([]); P.state(n ? 'No field and ball found yet' : 'No images yet'); an.push(ui.note('Load the images to see the analysis.')); }
        an.push(assume('qa-own-wl-assume', 'Images are shown as the beam sees them, with the top of the image towards the gantry and pixel positions in millimetres at the isocentre plane (a DICOM pixel size at the detector is scaled by SAD over SID). A bright field on a dark background is expected (an inverted image is turned round automatically). The field centre is the centroid of the 50% outline and the ball centre a weighted centroid of its shadow, in a window of 70 mm round the brightest part of the image. Angles follow IEC 61217. If your system names left and right the other way round, use the flip boxes.'));
        P.panels([KIT.panel(RESULT, an, { id: 'qa-own-wl-result' }), KIT.panel('Your images: ball centre minus field centre', [n ? ui.table(['View', 'Image', ['Gantry, °'], ['Coll., °'], ['Couch, °'], ['Δu, mm'], ['Δv, mm'], ['Distance, mm']], rows, 'qa-own-wl-list', 'Your images: ball centre minus field centre', { frozen: false }) : ui.note('No images yet.'),
          S.shots.some(q => !q.fromTags) ? h('p', { class: 'small', text: 'Some angles were not in the files: check them in the table (they start at 0°).' }) : null], { id: 'qa-own-wl-images' })]);
      };
    } });

  // an image kind that needs one picture: take the file, or say why it cannot be used
  const takeImage = (P, st, S, bad, noSize, o) => res => { st.err = ''; if (res.kind !== 'image') { st.err = bad; P.draw(); return; } S.res = res; S.img = qa.ownImage(res, Object.assign({ px: parseFloat(S.px) || undefined }, o)); if (!S.img) { st.err = noSize; S.res = null; } S.truth = null; P.draw(); };

  own({ arg: 'own-star', kind: 'star', name: 'Star shot', title: 'My star shot', lead: 'Smallest circle, radius', short: 'My star shot',
    build(P) {
      const st = ownState('star'), S = st.star; let A = null, pic = null;
      const err = loader(P, st, 'star', { group: 'Load the star shot', accept: ['image'], hint: 'Drop a scanned film or an EPID image of the star here', title: 'Star shot image', help: 'A film scan (TIFF; the pixel size comes from its dots per inch) or an EPID image. The spokes may be dark or bright; the star need not be in the middle.', onData: takeImage(P, st, S, 'Load an image of the star.', 'This image has no pixel size: set it in the dialog (or in dots per inch) and load it again.'),
        sample: () => { const s = qa.ownSampleStar(); S.res = { name: 'sample star', kind: 'image' }; S.img = s.img; S.truth = s.truth; }, clear: () => { S.res = null; S.img = null; S.truth = null; } });
      const view = P.show(P.image({ id: 'qa-own-star-canvas', label: 'The star-shot image with the fitted circle', describe: () => (A && A.sol ? 'The smallest circle has a radius of ' + A.sol.radius.toFixed(2) + ' mm.' : ''),
        overlay(m) { if (A && A.sol && A.crop && pic === A.crop) ui.ring(m, A.sol.x - A.crop.u, A.sol.y - A.crop.v, BL.css('--ss4'), Math.max(A.sol.radius, 0.4)); } }));
      P.own(view.tools('qa-own-star'));
      return () => {
        err.sync(); const out = [], tolS = qa.tol('star-radius'); A = S.last = S.img ? qa.ownStar(S.img, { invert: 'auto' }) : null; pic = S.img ? (A && A.crop ? A.crop : S.img) : null;
        view.set(pic ? Object.assign({ img: pic, invert: qa.looksInverted(S.img) }, window_(S.img)) : null, 'Load a star shot, or try the sample.');
        const ok = A && A.sol && A.sol.radius <= tolS;
        P.state(S.img ? S.img.w + ' × ' + S.img.h + ' pixels, ' + S.img.px.toFixed(3) + ' mm per pixel' : 'No star shot yet', ok ? 'good' : 'bad', A && A.sol ? (ok ? 'Within tolerance' : 'Over tolerance') : '');
        P.tiles(!(A && A.sol) ? [] : [{ id: 'qa-own-star-t-r', label: 'Smallest circle, radius', value: A.sol.radius.toFixed(2), unit: 'mm', sub: 'tolerance ' + tolS + ' mm', ...good(ok) }, { id: 'qa-own-star-t-n', label: 'Spokes found', value: String(A.found.lines.length), sub: 'at least three are needed' }, { id: 'qa-own-star-t-c', label: 'Its centre in the image', value: mm(A.sol.x) + ', ' + mm(A.sol.y), unit: 'mm', sub: 'from the middle' }]);
        if (A && A.sol) {
          out.push(verdictLine('qa-own-star-verdict', ui.pass(ok, 'your radius is within ' + tolS + ' mm', 'your radius is over ' + tolS + ' mm')));
          if (S.truth !== null && S.truth !== undefined) out.push(h('p', { class: 'small', id: 'qa-own-star-truth', text: 'Sample: the spokes were drawn with a smallest circle of ' + S.truth.toFixed(2) + ' mm.' }));
          out.push(ui.table(['Spoke', ['Angle, °']], A.found.lines.map((l, i) => [i + 1, l.ang.toFixed(2)]), 'qa-own-star-list', 'The spokes found'));
        } else out.push(S.img ? h('p', { class: 'small', id: 'qa-own-star-none', text: 'The tool could not find three clean spokes. The spokes must cross a circle round the middle of the star, with the star filling most of the image, and be clearly darker or brighter than the background.' }) : ui.note('Load a star shot to see the smallest circle.'));
        out.push(assume('qa-own-star-assume', 'The star is the pattern of narrow lines through one point, all of them reaching the edge of the image. The centre is found from the bright (or, for film, dark) pixels, each line crosses a circle of 82% of the distance to the nearest image edge, opposite crossings are joined, and the smallest circle touching every line is reported. The image is not corrected for scanner distortion or film curl. Tolerances are for one rotation at a time.'));
        P.panels([KIT.panel(RESULT, out, { id: 'qa-own-star-out', span: 'all' })]);
      };
    } });

  own({ arg: 'own-picket', kind: 'picket', name: 'Picket fence', title: 'My picket fence', lead: 'Largest tip error', short: 'My picket fence',
    build(P) {
      const st = ownState('picket'), S = st.pf;
      const err = loader(P, st, 'picket', { group: 'Load the picket fence image', accept: ['image'], hint: 'Drop an EPID image of a picket fence here', title: 'Picket fence image', help: 'An EPID image of narrow strips (pickets) made by the leaves. The leaves run along the image rows unless you tick the rotate box.', onData: res => takeImage(P, st, S, 'Load an EPID image of the picket fence.', 'This image has no pixel size: enter it in the dialog and load it again.', { invert: S.invert })(res),
        sample: () => { const s = qa.ownSamplePicket(); S.res = { name: 'sample picket fence', kind: 'image' }; S.img = s.img; S.truth = s.truth; S.open = String(s.open); S.leafW = 5; S.gap = 2; S.spacing = 20; }, clear: () => { S.res = null; S.img = null; S.truth = null; } });
      const num = (id, label, key, unit) => P.num({ id: id, label: label, step: key === 'open' ? 1 : 0.5, min: 0, max: 1e9, unit: unit || undefined, get: () => (S[key] === '' ? 0 : +S[key]), set: v => { S[key] = v === 0 && key === 'open' ? '' : v; } });
      P.group('The pattern', [num('qa-own-pf-leaf', 'Leaf width', 'leafW', 'mm'), num('qa-own-pf-gap', 'Nominal gap', 'gap', 'mm'), num('qa-own-pf-space', 'Picket spacing', 'spacing', 'mm'), num('qa-own-pf-open', 'Open-field level (0 = not known)', 'open'), P.toggle({ id: 'qa-own-pf-rotate', label: 'Rotate by 90°', get: () => S.rotate, set: v => { S.rotate = v; } })]);
      const view = P.image({ id: 'qa-own-pf-canvas', label: 'Your picket fence image' }), plot = P.chart('qa-own-pf-chart', 'Leaf position error for each leaf pair');
      P.panes([['image', 'Your image', view, null, 'Image'], ['tips', 'Leaf errors', plot, null, 'Leaves']]); P.trace(plot);
      return () => {
        err.sync(); const out = [], tol = qa.tol('mlc-position'), A = S.last = S.img ? qa.ownPicket(S.img, { leafW: S.leafW, gap: S.gap, spacing: S.spacing, open: S.open === '' ? 0 : +S.open, rotate: S.rotate }) : null, w = A && !A.error ? A.worst : null;
        view.set(S.img ? Object.assign({ img: S.img }, window_(S.img)) : null, 'Load an image, or try the sample.');
        let ser = [], np = 40, lim = 1;
        if (w) {
          np = A.pairs; lim = Math.max(1.3 * tol, 1.15 * Math.abs(w.mm)); const line = a => a.map((v, i) => [i + 1, v]), bar = y => [[1, y], [np, y]];
          ser = (A.tips ? [{ name: 'Bank A', color: '--ss1', pts: line(A.leafA) }, { name: 'Bank B', color: '--ss4', pts: line(A.leafB), dash: [5, 3] }] : [{ name: 'Gap centre', color: '--ss1', pts: line(A.leafCentre) }]).concat([{ name: 'Tolerance', color: '--ss3', pts: bar(tol), dash: [2, 3], width: 1.2 }, { color: '--ss3', pts: bar(-tol), dash: [2, 3], width: 1.2 }]);
        }
        plot.set({ x: { label: 'leaf pair', name: 'pair', min: 1, max: np }, y: { label: 'mean error over the pickets, mm', unit: 'mm', min: -lim, max: lim }, series: ser, legendAlways: true, empty: 'The error of each leaf appears here.' });
        const ok = w && Math.abs(w.mm) <= tol;
        P.state(S.img ? S.img.w + ' × ' + S.img.h + ' pixels, ' + S.img.px.toFixed(3) + ' mm per pixel' : 'No image yet', ok ? 'good' : 'bad', w && A.tips ? (ok ? 'Within tolerance' : 'Over tolerance') : '');
        P.tiles(!w ? [] : [{ id: 'qa-own-pf-t-w', label: A.tips ? 'Largest tip error' : 'Largest gap-centre error', value: mm(w.mm), unit: 'mm', sub: (w.pair >= 0 ? 'pair ' + (w.pair + 1) + (A.tips ? w.bank : '') + ', strip ' + (w.picket + 1) : 'nowhere') + (A.tips ? '; tolerance ' + tol + ' mm' : ''), ...(A.tips ? good(ok) : {}) }, { id: 'qa-own-pf-t-n', label: 'Pickets found', value: String(A.pickets), sub: 'bright columns' }, { id: 'qa-own-pf-t-p', label: 'Leaf pairs found', value: String(A.pairs), sub: S.leafW + ' mm wide' }, { id: 'qa-own-pf-t-s', label: 'Pattern spacing found', value: A.spacingFound.toFixed(2), unit: 'mm', sub: 'you gave ' + S.spacing + ' mm' }]);
        if (A && A.error) out.push(h('p', { class: 'small', id: 'qa-own-pf-error', text: A.error }));
        else if (w) {
          if (A.tips) out.push(verdictLine('qa-own-pf-verdict', ui.pass(ok, 'every tip within ' + tol + ' mm', 'a tip is over ' + tol + ' mm')));
          else out.push(h('p', { class: 'small', id: 'qa-own-pf-notips', text: 'Without the open-field level only the centre of each gap is known. A gap centre can be right while both tips are out, so no pass or fail is given; enter the open-field level to get each tip.' }));
          if (S.truth) out.push(h('p', { class: 'small', id: 'qa-own-pf-truth', text: 'Sample: leaf ' + (S.truth.pair + 1) + S.truth.bank + ' was put out by ' + mm(S.truth.mm) + ' mm.' }));
        } else out.push(ui.note('Load a picket fence image to see the leaf positions.'));
        out.push(assume('qa-own-pf-assume', 'The leaves run along the image rows and each leaf pair is as wide as you say. Pickets are found as bright columns, and their positions are compared with an equal-spaced pattern of the spacing you give, after the shift common to the whole pattern is taken out (the image cannot tell a shifted panel from shifted leaves). The tip positions come from the position and the area of each strip, which needs the pixel value of the fully open field in the same units; the tolerance applies to the tips. Leaf pairs of different widths in one image are not handled.'));
        P.panels([KIT.panel(RESULT, out, { id: 'qa-own-pf-out', span: 'all' })]);
      };
    } });

  own({ arg: 'own-output', kind: 'output', name: 'Output constancy', title: 'My output readings', lead: 'First signal', short: 'My output readings',
    build(P) {
      const st = ownState('output'), S = st.out, cols = [{ id: 'date', label: 'Date', required: false, match: /date|day|time/i, index: 0 }, { id: 'reading', label: 'Reading', required: true, match: /read|output|dose|charge|nc|value|%/i, index: 1 }];
      const load = res => {
        st.err = ''; if (res.kind !== 'table' || !res.map || !res.map.reading) { st.err = 'Load a table with a column of readings.'; P.draw(); return; }
        const rd = res.map.reading.values, dt = res.map.date ? res.map.date.values : null, keep = [];
        rd.forEach((v, i) => { if (typeof v === 'number' && isFinite(v)) keep.push(i); });
        if (keep.length < 6) { st.err = 'At least six numeric readings are needed.'; P.draw(); return; }
        S.name = res.name; S.values = keep.map(i => rd[i]); S.days = dt ? keep.map(i => qa.ownDay(dt[i])) : null; if (S.days && S.days.some(d => !isFinite(d))) S.days = null; S.truth = null; S.unit = res.map.reading.name; P.draw();
      };
      const err = loader(P, st, 'output', { group: 'Load the readings', accept: ['table'], hint: 'Drop a CSV of dates and daily readings here', title: 'Output readings', help: 'One row for each day: the date and the reading (any unit; they are turned into a percentage of the baseline). Rows with no number are skipped.', columns: cols, onData: load,
        sample: () => { const s = qa.ownSampleOutput(); S.name = s.table.name; S.values = s.table.rows.map(r => r[1]); S.days = s.table.rows.map(r => qa.ownDay(r[0])); S.truth = s.truthStart; S.unit = 'Reading'; },
        dialogSample: () => { const s = qa.ownSampleOutput(); return s.table.columns.map(c => c.name + (c.unit ? ' (' + c.unit + ')' : '')).join(',') + '\n' + s.table.rows.map(r => r.join(',')).join('\n'); }, clear: () => { S.values = null; S.days = null; S.truth = null; } });
      const auto = () => (S.base === '' || S.base === undefined ? Math.min(20, Math.floor((S.values ? S.values.length : 40) / 2)) : S.base), used = () => (S.values ? qa.ownOutput(S.values, { base: auto(), baseline: S.baseline === '' ? 0 : S.baseline }) : null);
      P.group('The chart', [P.num({ id: 'qa-own-out-base', label: 'Readings used for the limits', step: 1, min: 3, max: 1000, get: () => { const A = used(); return A ? A.nb : auto(); }, set: v => { S.base = S.values ? Math.min(v, S.values.length) : v; } }), P.num({ id: 'qa-own-out-ref', label: 'Baseline reading (0 = mean of those readings)', step: 0.01, min: 0, max: 1e9, get: () => (S.baseline === '' ? 0 : S.baseline), set: v => { S.baseline = v === 0 ? '' : v; } })]);
      const plot = P.show(P.chart('qa-own-out-chart', 'Your output readings with control limits')); P.trace(plot);
      return () => {
        err.sync(); const A = S.last = used();
        if (!A) { plot.set({ x: { label: 'day', min: 1, max: 60 }, y: { label: 'output, % of baseline', min: 96, max: 104 }, series: [], empty: 'Load your readings, or try the sample.' }); P.state('No readings yet'); P.tiles([]); P.panels([KIT.panel(RESULT, [ui.note('Load your readings to see the control chart.')], { id: 'qa-own-out-read', span: 'all' })]); return; }
        const x = S.days ? S.days.map(d => d - S.days[0] + 1) : S.values.map((v, i) => i + 1), N = x.length, all = y => [[x[0], y], [x[N - 1], y]], line = (y, nm, col, dash) => ({ name: nm, color: col, pts: all(y), dash: dash, width: 1.2 }), ok = A.firstTol < 0;
        plot.set({ x: { label: S.days ? 'day' : 'reading number', name: S.days ? 'day' : 'reading', min: x[0], max: x[N - 1] }, y: { label: 'output, % of baseline', unit: '%', min: Math.min(97, Math.min.apply(null, A.pct) - 0.5), max: Math.max(103, Math.max.apply(null, A.pct) + 0.5) },
          series: [{ name: 'Output', color: '--ss1', pts: x.map((v, i) => [v, A.pct[i]]), markers: 'circle', width: 1.2 }, line(A.cl.mean, 'Centre', '--ss4'), line(A.cl.ucl, 'Control limits', '--ss2', [5, 3]), line(A.cl.lcl, undefined, '--ss2', [5, 3]), line(100 + A.tol, 'Daily tolerance', '--ss3', [2, 3]), line(100 - A.tol, undefined, '--ss3', [2, 3])], marks: [{ x: x[A.nb - 1] + 0.5, label: 'limits set' }], legendAlways: true });
        P.state(A.n + ' readings' + (S.name ? ' from ' + S.name : ''), ok ? (A.firstRule ? 'warn' : 'good') : 'bad', ok ? (A.firstRule ? 'Signal' : 'In control') : 'Over ' + A.tol + '%');
        P.tiles([{ id: 'qa-own-out-t-first', label: 'First signal', value: A.firstRule ? 'reading ' + (A.firstRule.i + 1) : 'none', sub: A.firstRule ? 'rule ' + A.firstRule.rules.join(', ') : 'in ' + A.n + ' readings', state: A.firstRule ? 'warn' : 'good', stateLabel: A.firstRule ? 'Look' : 'In control' }, { id: 'qa-own-out-t-b', label: 'Baseline reading', value: fmt.sig(A.baseline, 5), sub: S.baseline === '' ? 'mean of the first ' + A.nb : 'as you gave it' }, { id: 'qa-own-out-t-c', label: 'Centre line', value: A.cl.mean.toFixed(2), unit: '%', sub: 'of the baseline' }, { id: 'qa-own-out-t-s', label: 'Sigma from the moving range', value: A.cl.sigma.toFixed(2), unit: '%', sub: 'reading-to-reading scatter' }, { id: 'qa-own-out-t-l', label: 'Limits', value: A.cl.lcl.toFixed(2) + ' to ' + A.cl.ucl.toFixed(2), unit: '%', sub: 'centre line ± 3 sigma' }]);
        P.panels([KIT.panel(RESULT, [h('p', { id: 'qa-own-out-first', text: A.firstRule ? 'First Shewhart signal: reading ' + (A.firstRule.i + 1) + (S.days ? ' (day ' + x[A.firstRule.i] + ')' : '') + ', rule ' + A.firstRule.rules.join(', ') + '.' : 'No Shewhart signal in the ' + A.n + ' readings.' }),
          h('p', { id: 'qa-own-out-tolday', text: A.firstTol >= 0 ? 'First reading over the ' + A.tol + '% daily tolerance: reading ' + (A.firstTol + 1) + '.' : 'No reading is over the ' + A.tol + '% daily tolerance.' }),
          A.firstRule && A.firstMonthly >= 0 ? ui.note('The chart signalled ' + (A.firstMonthly - A.firstRule.i) + ' reading(s) before one passed the ' + A.tolMonthly + '% monthly tolerance.') : null,
          verdictLine('qa-own-out-verdict', [ui.pass(ok, 'all readings within ' + A.tol + '%', 'a reading is over ' + A.tol + '%'), ui.chip(A.firstRule ? 'warn' : 'good', A.firstRule ? 'the chart signals a change' : 'the chart is in control')]),
          S.truth !== null && S.truth !== undefined ? h('p', { class: 'small', id: 'qa-own-out-truth', text: 'Sample: a drift of 0.15% per day was started on day ' + (S.truth + 1) + '.' }) : null,
          assume('qa-own-out-assume', 'Readings are one a day, in time order, taken under the same conditions and already corrected for temperature and pressure. They are turned into a percentage of the baseline (the mean of the readings used for the limits, unless you give one). The limits are the centre line ± 2.66 times the mean moving range of those readings, and the four rules are those used on the simulated machine. Tolerance: ' + A.tol + '% daily and ' + A.tolMonthly + '% monthly (MPPG 8.b test D1).')], { id: 'qa-own-out-read', span: 'all' })]);
      };
    } });

  own({ arg: 'own-profile', kind: 'profile', name: 'Flatness and symmetry', title: 'My beam profile', lead: 'Symmetry', short: 'My beam profile',
    build(P) {
      const st = ownState('profile'), S = st.prof, cols = [{ id: 'pos', label: 'Position', units: [['mm', 1], ['cm', 10]], match: /pos|x|dist|off/i, index: 0 }, { id: 'dose', label: 'Dose or reading', match: /dose|read|signal|value|y/i, index: 1 }];
      const load = res => {
        st.err = ''; if (res.kind !== 'table' || !res.map) { st.err = 'Load a table with a position column and a dose column.'; P.draw(); return; }
        const p = res.map.pos.values, d = res.map.dose.values; if (p.some(v => typeof v !== 'number') || d.some(v => typeof v !== 'number')) { st.err = 'The position and dose columns must be numbers only.'; P.draw(); return; }
        const r = qa.ownProfile(p, d); if (!r) { st.err = 'The profile needs at least eight points and must rise above and fall below half of its maximum.'; P.draw(); return; }
        S.name = res.name; S.pos = p; S.dose = d; S.truth = null; P.draw();
      };
      const err = loader(P, st, 'profile', { group: 'Load the profile', accept: ['table'], hint: 'Drop a CSV of position and dose here (a scan across the field)', title: 'Measured profile', help: 'Two columns: the position across the field and the reading. Any dose unit; the profile is normalised to its central value.', columns: cols, onData: load,
        sample: () => { const s = qa.ownSampleProfile(0.01); S.name = 'sample profile'; S.pos = s.pos; S.dose = s.dose; S.truth = { tilt: s.tilt }; },
        dialogSample: () => { const s = qa.ownSampleProfile(0.01); return 'Position (mm),Dose\n' + s.pos.map((p, i) => p + ',' + s.dose[i].toFixed(3)).join('\n'); }, clear: () => { S.pos = null; S.dose = null; S.truth = null; S.base = null; } });
      const num = (id, label, k, other) => P.num({ id: id, label: label, step: 0.05, min: 0, max: 50, unit: '%', get: () => (S.base ? +S.base[k].toFixed(4) : 0), set: v => { S.base = { [k]: v, [other]: S.base ? S.base[other] : 0 }; } });
      const use = ui.btn('qa-own-prof-usebase', 'Use this profile as the baseline', () => { const r = S.last; if (r) { S.base = { flat: r.flat, sym: r.sym }; P.draw(); } }, null, 'small');
      P.group('Your baseline', [num('qa-own-prof-bf', 'Baseline flatness', 'flat', 'sym'), num('qa-own-prof-bs', 'Baseline symmetry', 'sym', 'flat'), P.acts(use)]);
      const plot = P.show(P.chart('qa-own-prof-chart', 'Your measured profile')); P.trace(plot);
      return () => {
        err.sync(); const r = S.last = S.pos ? qa.ownProfile(S.pos, S.dose) : null, tol = qa.tol('profile'); use.hidden = !r;
        if (!r) { plot.set({ x: { label: 'off-axis distance, mm', min: -100, max: 100 }, y: { label: 'dose, % of the central axis value', min: 0, max: 100 }, series: [], empty: 'Load a profile, or try the sample.' }); P.state('No profile yet'); P.tiles([]); P.panels([KIT.panel(RESULT, [ui.note('Load a profile to see its flatness and symmetry.')], { id: 'qa-own-prof-out', span: 'all' })]); return; }
        const bf = S.base && isFinite(S.base.flat), df = bf ? r.flat - S.base.flat : 0, ds = bf ? r.sym - S.base.sym : 0, ok1 = Math.abs(df) <= tol, ok2 = Math.abs(ds) <= tol, ok = ok1 && ok2, step = Math.max(1, Math.floor(r.pts.length / 300));
        plot.set({ x: { label: 'off-axis distance, mm', name: 'position', unit: 'mm' }, y: { label: 'dose, % of the central axis value', unit: '%', min: 0 }, series: [{ name: 'Your profile', color: '--ss1', pts: r.pts.filter((p, i) => i % step === 0).map(p => [p[0], 100 * p[1] / r.cax]) }], legendAlways: false, marks: [{ x: -r.width * 0.4, label: '80%' }, { x: r.width * 0.4 }] });
        P.state(S.pos.length + ' points' + (S.name ? ' from ' + S.name : ''), ok ? 'good' : 'bad', bf ? (ok ? 'Within ' : 'Over ') + tol + '%' : '');
        P.tiles([{ id: 'qa-own-prof-t-s', label: 'Symmetry', value: r.sym.toFixed(2), unit: '%', sub: bf ? mm(ds) + '% from your baseline' : 'over the central 80%', ...(bf ? good(ok2) : {}) }, { id: 'qa-own-prof-t-f', label: 'Flatness', value: r.flat.toFixed(2), unit: '%', sub: bf ? mm(df) + '% from your baseline' : 'over the central 80%', ...(bf ? good(ok1) : {}) }, { id: 'qa-own-prof-t-w', label: 'Field width at 50%', value: r.width.toFixed(1), unit: 'mm', sub: 'between the half-dose points' }, { id: 'qa-own-prof-t-c', label: 'Field centre in the scan', value: mm(r.centreIn, 1), unit: 'mm', sub: 'taken as the axis' }]);
        P.panels([KIT.panel(RESULT, [bf ? h('p', { id: 'qa-own-prof-change', text: 'Change from your baseline: flatness ' + mm(df) + '%, symmetry ' + mm(ds) + '%.' }) : null, bf ? verdictLine('qa-own-prof-verdict', ui.pass(ok, 'within ' + tol + '% of baseline', 'over ' + tol + '% of baseline')) : null,
          bf ? null : h('p', { class: 'small', id: 'qa-own-prof-nobase', text: 'The tolerance (' + tol + '% change from baseline, MPPG 8.b test D2) needs a baseline. Type the baseline flatness and symmetry under “Your baseline”, or use this profile as the baseline and load the next one.' }),
          S.truth ? h('p', { class: 'small', id: 'qa-own-prof-truth', text: 'Sample: a steering tilt of ' + (100 * S.truth.tilt).toFixed(1) + '% per 100 mm was put in; its symmetry over the central 80% is ' + (2 * S.truth.tilt * 0.4 * r.width / 100 * 100).toFixed(2) + '%.' }) : null,
          assume('qa-own-prof-assume', 'The scan is across the whole field through the central axis. The profile is shifted so that the centre of its 50% edges is the central axis, and normalised to its value there. Flatness is 100 (max − min) ÷ (max + min) and symmetry is 100 × the largest difference between points equal distances either side of the axis ÷ the central value, both over the central 80% of the width at 50%. Other protocols define these differently, and a diode or chamber scan is not corrected here for detector size.')], { id: 'qa-own-prof-out', span: 'all' })]);
      };
    } });

  own({ arg: 'own-gamma', kind: 'gamma', name: 'Gamma, two dose planes', title: 'Gamma between my two dose planes', lead: 'Pass rate (gamma ≤ 1)', leadSub: 'load two planes, or try the sample', short: 'My dose planes', stage: 'Gamma',
    build(P) {
      const st = ownState('gamma'), S = st.gam, WHICH = [['ref', 'Reference (planned) dose'], ['ev', 'Evaluated (measured) dose']], err = errLine(P, st), names = {};
      const load = which => res => { st.err = ''; if (res.kind !== 'dose') { st.err = 'Load a dose plane (DICOM RT Dose or a table).'; P.draw(); return; } S[which] = res; S.sample = false; P.draw(); };
      const open = (which, label) => () => IMP().open({ accept: ['dose'], title: label, help: 'A DICOM RT Dose file, or a table of doses on a regular grid (a matrix with one row per grid row, or columns x, y and dose). For a table, give the grid spacing and the dose unit in the dialog.', onData: load(which) });
      P.group('Load the two dose planes', [WHICH.map(q => { const z = h('div', { id: 'qa-own-gamma-drop-' + q[0] }); IMP().dropZone(z, { accept: ['dose'], hint: q[1], onData: load(q[0]), onError: e => { st.err = e.message; P.draw(); } }); names[q[0]] = h('p', { class: 'small', id: 'qa-own-gamma-name-' + q[0] }); return [z, names[q[0]]]; }), err.el, IMP().privacyNote()]);
      const slice = (w, k, label) => P.num({ id: 'qa-own-g-' + w + '-slice', label: label, step: 1, min: 0, max: 999, get: () => (S[k] < 0 ? Math.floor((S[w] ? S[w].nz : 1) / 2) : S[k]), set: v => { S[k] = S[w] ? Math.min(v, S[w].nz - 1) : v; } }), slices = { ref: slice('ref', 'sliceRef', 'Reference slice, from 0'), ev: slice('ev', 'sliceEv', 'Evaluated slice, from 0') };
      const num = (id, label, k, step, max, unit) => P.num({ id: id, label: label, step: step, min: k === 'thr' ? 0 : 0.5, max: max, unit: unit, get: () => S[k], set: v => { S[k] = v; } });
      P.group('Criteria', [num('qa-own-g-dd', 'Dose criterion', 'dd', 0.5, 10, '%'), num('qa-own-g-dta', 'Distance criterion', 'dta', 0.5, 10, 'mm'), num('qa-own-g-thr', 'Low-dose threshold', 'thr', 5, 80, '%'), P.seg({ id: 'qa-own-g-norm', label: 'Dose difference as a share of', items: [['global', 'the maximum (global)'], ['local', 'the local dose']], get: () => (S.local ? 'local' : 'global'), set: v => { S.local = v === 'local'; } }), slices.ref, slices.ev]);
      const map = P.image({ id: 'qa-own-g-map', label: 'Gamma map' }), ev = P.image({ id: 'qa-own-g-ev', label: 'Evaluated dose' }), ref = P.image({ id: 'qa-own-g-ref', label: 'Reference dose' });
      P.panes([['map', 'Gamma', map], ['ev', 'Evaluated', ev, null, 'Eval.'], ['ref', 'Reference', ref, null, 'Ref.']], { layout: 'two' });
      const bRef = ui.btn('qa-own-gamma-open-ref', 'Load the reference', open('ref', WHICH[0][1]), 'primary', 'small'), bEv = ui.btn('qa-own-gamma-open-ev', 'Load the evaluated', open('ev', WHICH[1][1]), null, 'small');
      P.own(bRef, bEv, ui.btn('qa-own-gamma-sample', 'Try a sample', () => { const s = qa.ownSampleGamma(); S.ref = s.ref; S.ev = s.ev; S.sample = true; st.err = ''; P.draw(); }, null, 'small'), ui.btn('qa-own-gamma-clear', 'Clear my data', () => { S.ref = null; S.ev = null; S.sample = false; st.err = ''; BL.toast('Your data was cleared.'); P.draw(); }, 'quiet', 'small'));
      return () => {
        err.sync();
        for (const q of WHICH) { const d = S[q[0]]; names[q[0]].hidden = !d; names[q[0]].textContent = d ? d.name + ': ' + d.nx + ' × ' + d.ny + (d.nz > 1 ? ' × ' + d.nz : '') + ', ' + d.spacing[0].toFixed(2) + ' × ' + d.spacing[1].toFixed(2) + ' mm' : ''; slices[q[0]].hidden = !(d && d.nz > 1); }
        const mid = (d, k) => (S[k] < 0 ? Math.floor(d.nz / 2) : S[k]), G = S.last = S.ref && S.ev ? qa.ownGamma(S.ref, S.ev, { dd: S.dd, dta: S.dta, thr: S.thr, local: S.local, sliceRef: mid(S.ref, 'sliceRef'), sliceEv: mid(S.ev, 'sliceEv') }) : null, ok = G && !G.error;
        if (!ok) {
          for (const V of [map, ev, ref]) V.set(null, G ? 'The two planes cannot be compared.' : 'Load both planes, or try the sample.');
          P.state(G ? 'The two planes cannot be compared' : S.ref || S.ev ? 'One plane loaded' : 'No dose planes yet'); P.tiles([]);
          P.panels([KIT.panel(RESULT, [G ? h('p', { class: 'small imp-err', id: 'qa-own-gamma-error', text: G.error }) : ui.note('Load both planes to see the gamma analysis.')], { id: 'qa-own-g-result', span: 'all' })]); return;
        }
        const tolG = qa.tol('gamma-pass'), actG = qa.tol('gamma-action'), pass = 100 * G.pass, kind = pass >= tolG ? 'good' : pass >= actG ? 'warn' : 'bad'; let mx = 0; for (let i = 0; i < G.ref.data.length; i++) if (G.ref.data[i] > mx) mx = G.ref.data[i];
        const dose = { min: 0, max: mx, ticks: [0, KIT.nice(mx)], label: 'Gy' };
        map.set({ img: { w: G.w, h: G.h, px: G.px, data: G.gamma }, map: qa.gammaColour, bar: qa.gammaBar }); ev.set({ img: G.ev, lo: 0, hi: mx, bar: dose }); ref.set({ img: G.ref, lo: 0, hi: mx, bar: dose });
        P.state(S.dd + '% / ' + S.dta + ' mm, ' + (S.local ? 'local' : 'global') + ', threshold ' + S.thr + '%', kind, kind === 'good' ? 'Passes at ' + tolG + '%' : kind === 'warn' ? 'Investigate' : 'Below ' + actG + '%');
        P.tiles([{ id: 'qa-own-g-out', label: 'Pass rate (gamma ≤ 1)', value: isFinite(G.pass) ? pass.toFixed(1) : null, unit: '%', sub: 'pass level ' + tolG + '%', state: kind, stateLabel: kind === 'good' ? 'Passes' : kind === 'warn' ? 'Investigate' : 'Fails' }, { id: 'qa-own-g-t-n', label: 'Points compared', value: String(G.n), sub: 'above the ' + S.thr + '% threshold' }, { id: 'qa-own-g-t-m', label: 'Mean gamma', value: isFinite(G.mean) ? G.mean.toFixed(2) : null, sub: 'over those points' }]);
        P.panels([KIT.panel(RESULT, [verdictLine('qa-own-g-verdict', kind === 'good' ? ui.chip('good', 'passes at ' + tolG + '%') : kind === 'warn' ? ui.chip('warn', 'between ' + actG + '% and ' + tolG + '%: investigate') : ui.chip('bad', 'below ' + actG + '%')), ui.note('Gamma map: blue passes, orange to red fails, dark is below the threshold.'),
          h('p', { class: 'small', id: 'qa-own-g-grid', text: 'Compared on a ' + G.px.toFixed(2) + ' mm grid over the ' + G.overlap[0] + ' × ' + G.overlap[1] + ' points the two planes share' + (G.interpolated ? '; the evaluated dose was interpolated onto the reference grid (bilinear).' : '; the two grids were the same, so nothing was interpolated.') }),
          assume('qa-own-g-assume', 'Both planes are in the same coordinates (DICOM planes by their image position; tables by the origin and spacing you gave) and the same dose unit (DICOM in Gy, tables as you said). The dose difference is a share of the highest reference dose (global) or of the local reference dose, the low-dose threshold is a share of the highest reference dose, and the search for the closest evaluated point is exact between samples (straight lines in the evaluated plane) up to γ = 2. Gamma is not corrected for detector size or noise. The pass levels are this program’s teaching values.')], { id: 'qa-own-g-result', span: 'all' })]);
      };
    } });

  qa.register();
})();
