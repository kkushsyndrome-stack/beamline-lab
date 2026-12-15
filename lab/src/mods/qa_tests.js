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

  // ---------- page pieces ----------
  const verdict = (id, ok, tol, unit) => h('div', { class: 'qa-verdict', id: id }, ui.pass(ok, 'within ' + tol + ' ' + unit, 'over ' + tol + ' ' + unit));
  const sub = (id, items, cur, fn) => BL.field('Test', BL.seg(id, items, cur, fn));
  function TolRow(label, id) { const t = qa.TOL[id]; return h('p', { class: 'small muted', text: label + ': ' + (t.text || t.v + ' ' + (t.unit || '')) + ' (' + (qa.SOURCES[t.src] || t.src) + (t.note ? '; ' + t.note : '') + ').' }); }

  // ---------- tab: beam ----------
  function beamTab(box, arg) {
    const sv = store(), st = qa.beam = { kind: arg === 'output' || arg === 'profile' || arg === 'quality' || arg === 'wedge' || arg === 'electron' ? arg : (sv.beamKind || 'output'),
      out: { seed: sv.outSeed || 3131, drift: 'linear', rate: 0.15, start: 34, step: 2, base: 20, rule: true, reveal: false },
      pro: { id: 'x6', tilt: 1.2, energy: 0.0, seed: 1 }, qual: { id: 'x6', e: 0.01 }, wedge: { seed: 41, err: 3 }, el: { id: 'e12', e: 0.02 } };
    const top = h('div', { class: 'row' }), body = h('div', { class: 'stack' });
    box.appendChild(top); box.appendChild(body);
    let charts = [];
    const drop = () => { for (const c of charts) c.destroy(); charts = []; };
    function drawTop() { BL.clear(top); top.appendChild(sub('qa-beam-kind', [['output', 'Output constancy'], ['profile', 'Flatness and symmetry'], ['quality', 'Beam quality'], ['wedge', 'Wedge factor'], ['electron', 'Electron energy']], st.kind, k => { st.kind = k; save({ beamKind: k }); drawTop(); render(); })); }
    function render() { drop(); BL.clear(body); ({ output, profile, quality, wedge, electron })[st.kind](); }
    const sel = (id, label, cur, ids, fn) => { const s = h('select', { class: 'input', id: id }, ids.map(i => h('option', { value: i, text: (BL.beams.get(i) || { name: i }).name || i }))); s.value = cur; s.addEventListener('change', () => fn(s.value)); return BL.field(label, s, id); };
    const have = ids => ids.filter(i => BL.beams.get(i));

    function output() {
      const S = st.out, N = 60, drift = S.drift === 'none' ? null : S.drift === 'linear' ? { start: S.start, rate: S.rate } : { start: S.start, step: S.step };
      const v = qa.outputSeries({ n: N, seed: S.seed, drift: drift }), base = v.slice(0, S.base), cl = qa.controlLimits(base), tol = qa.tol('out-daily');
      const hits = qa.shewhart(v, cl.mean, cl.sigma), after = hits.filter(x => x.i >= S.base), firstRule = after.length ? after[0] : null;
      let firstTol = -1; for (let i = 0; i < N; i++) if (Math.abs(v[i] - 100) > tol) { firstTol = i; break; }
      let firstMonthly = -1; const tm = qa.tol('out-monthly'); for (let i = 0; i < N; i++) if (Math.abs(v[i] - 100) > tm) { firstMonthly = i; break; }
      const cbox = h('div', { id: 'qa-out-chart' });
      body.appendChild(h('div', { class: 'split wide-side' },
        h('div', { class: 'stack' }, BL.card('A daily output chart', [cbox, h('p', { class: 'small muted', text: 'Readings are percent of the baseline, one a day for ' + N + ' days. The solid line is the mean of the first ' + S.base + ' days; the dashed lines are the control limits from those days; the dotted lines are the ' + tol + '% action tolerance.' })])),
        h('div', { class: 'stack' }, BL.card('Settings', [h('div', { class: 'qa-tools' },
          BL.field('Drift put in', BL.seg('qa-out-drift', [['none', 'None'], ['linear', 'Slow drift'], ['step', 'Sudden step']], S.drift, x => { S.drift = x; render(); })),
          ui.num('qa-out-rate', 'Drift rate', S.rate, { step: 0.05, min: 0.02, max: 1, unit: '% per day', set: x => { S.rate = x; render(); } }),
          ui.num('qa-out-step', 'Step size', S.step, { step: 0.5, min: 0.5, max: 6, unit: '%', set: x => { S.step = x; render(); } }),
          ui.num('qa-out-start', 'Starts on day', S.start, { step: 1, min: S.base + 2, max: N - 5, set: x => { S.start = x; render(); } }),
          ui.num('qa-out-base', 'Days used for the limits', S.base, { step: 1, min: 8, max: 30, set: x => { S.base = x; if (S.start < x + 2) S.start = x + 2; render(); } })),
          h('div', { class: 'row' }, ui.btn('qa-out-new', 'A new run of readings', () => { S.seed = newSeed(); render(); const f = BL.$('qa-out-first'); if (qa.say && f) qa.say('New run of ' + N + ' daily readings. ' + f.textContent); }, 'primary'))]),
        BL.card('What the chart says', [h('div', { class: 'readouts' }, BL.readout('Centre line', cl.mean.toFixed(2), '%'), BL.readout('Sigma from the moving range', cl.sigma.toFixed(2), '%'), BL.readout('Limits', cl.lcl.toFixed(2) + ' to ' + cl.ucl.toFixed(2), '%')),
          h('p', { id: 'qa-out-first', text: firstRule ? 'First Shewhart signal: day ' + (firstRule.i + 1) + ' (rule ' + firstRule.rules.join(', ') + ').' : 'No Shewhart signal in the ' + N + ' days.' }),
          h('p', { id: 'qa-out-tolday', text: firstTol >= 0 ? 'First day over the ' + tol + '% daily tolerance: day ' + (firstTol + 1) + '.' : 'No reading is over the ' + tol + '% daily tolerance.' }),
          firstRule && firstMonthly >= 0 ? h('p', { class: 'small muted', text: 'The chart signalled ' + (firstMonthly - firstRule.i) + ' day(s) before a reading passed the ' + tm + '% monthly tolerance.' }) : null,
          S.drift !== 'none' ? h('p', { class: 'small muted', text: 'Truth: ' + (S.drift === 'linear' ? 'a drift of ' + S.rate + '% per day from day ' + (S.start + 1) : 'a step of ' + S.step + '% on day ' + (S.start + 1)) + '.' }) : h('p', { class: 'small muted', text: 'Truth: no drift. Any signal is a false alarm.' })])),
      ));
      const ch = new BL.Chart(cbox, { aspect: 0.55, maxH: 320 }); charts.push(ch);
      const days = v.map((y, i) => [i + 1, y]), line = (y, name, dash) => ({ name: name, color: '--s3', pts: [[1, y], [N, y]], dash: dash, width: 1.2 });
      ch.set({ x: { label: 'day', name: 'day', min: 1, max: N }, y: { label: 'output, % of baseline', unit: '%', min: Math.min(96, 97 - 0), max: 104 },
        series: [{ name: 'Output', color: '--s1', pts: days }, { name: 'Centre', color: '--s4', pts: [[1, cl.mean], [N, cl.mean]], width: 1.2 }, { name: 'Control limits', color: '--s2', pts: [[1, cl.ucl], [N, cl.ucl]], dash: [5, 3], width: 1.2 }, { name: 'Lower limit', color: '--s2', pts: [[1, cl.lcl], [N, cl.lcl]], dash: [5, 3], width: 1.2 }],
        marks: [{ x: S.base + 0.5, label: 'limits set' }], legendAlways: true, label: 'Daily output readings with control limits' });
      body.appendChild(h('div', { class: 'card pad stack' }, h('h3', { text: 'Reading a control chart' }),
        h('p', { class: 'prose', text: 'A control chart separates ordinary scatter from a change. The limits come from the machine’s own scatter on good days, not from the tolerance. Here sigma is estimated from the mean moving range, the average difference between one reading and the next: for normal scatter that difference averages 2σ/√π, so σ = MR-bar × √π / 2 and the limits are the mean ± 3σ (the familiar ± 2.66 MR-bar).' }),
        h('p', { class: 'prose', text: 'The rules used here, each a signal of something other than chance: 1, one point beyond 3σ; 2, two of three in a row beyond 2σ on the same side; 3, four of five in a row beyond 1σ on the same side; 4, eight in a row on one side of the centre line. A slow drift trips rules 3 or 4 well before any reading reaches the tolerance, which is the point of keeping the chart. A signal is a reason to look, not a verdict: check the thermometer and barometer, the set-up and the electrometer before you adjust the machine.' }),
        TolRow('Daily output tolerance', 'out-daily'),
        ui.limits('The scatter is Gaussian at 0.4% and independent from day to day, and the drift is perfectly linear or a perfect step. Real readings also carry set-up, temperature and pressure errors, and may be serially correlated.')));
    }

    function profile() {
      const S = st.pro, ids = have(['x6', 'x6fff', 'x10', 'x10fff', 'x15', 'x18']); if (!ids.length) { body.appendChild(h('p', { text: 'No photon beam models are loaded.' })); return; }
      if (!ids.includes(S.id)) S.id = ids[0];
      const m = BL.beams.get(S.id), base = qa.beamProfile(S.id, {}), cur = qa.beamProfile(S.id, { tilt: S.tilt, energy: S.energy }), b = qa.profileStats(base), c = qa.profileStats(cur), tol = qa.tol('profile');
      const dFlat = c.flat - b.flat, dSym = c.sym - b.sym, ok = Math.abs(dFlat) <= tol && Math.abs(dSym) <= tol;
      const q0 = qa.beamQuality(S.id, 0), q1 = qa.beamQuality(S.id, S.energy);
      const cbox = h('div', { id: 'qa-pro-chart' });
      body.appendChild(h('div', { class: 'split wide-side' },
        h('div', { class: 'stack' }, BL.card('Cross-plane profile at 10 cm depth, 20 cm × 20 cm', [cbox])),
        h('div', { class: 'stack' }, BL.card('Faults', [h('div', { class: 'qa-tools' }, sel('qa-pro-beam', 'Beam', S.id, ids, x => { S.id = x; render(); }),
          ui.num('qa-pro-tilt', 'Steering tilt', S.tilt, { step: 0.1, min: -5, max: 5, unit: '% per 10 cm', set: x => { S.tilt = x; render(); } }),
          ui.num('qa-pro-energy', 'Energy change', 100 * S.energy, { step: 0.5, min: -5, max: 5, unit: '% of depth', set: x => { S.energy = x / 100; render(); } })),
          h('p', { class: 'small muted', text: 'Tilt makes one side of the profile higher, as a steering error does. An energy change moves the depth-dose curve (depths scaled by one minus the change) and, in this simplified model, changes the horns of a flattened beam: a higher energy is more forward-peaked, so the filter over-compensates and the horns shrink (about 1 to 2 percentage points of flatness for a 4% change at 10 cm); a lower energy makes them bigger.' })]),
        BL.card('Measured (against the baseline)', [h('div', { class: 'readouts', id: 'qa-pro-out' }, BL.readout('Flatness', c.flat.toFixed(2), '%'), BL.readout('Symmetry', c.sym.toFixed(2), '%'), BL.readout('Field centre shift', (c.centre - b.centre).toFixed(2), 'cm')),
          h('p', { id: 'qa-pro-change', text: 'Change from baseline: flatness ' + mm(dFlat) + '%, symmetry ' + mm(dSym) + '%.' }),
          h('div', { class: 'qa-verdict', id: 'qa-pro-verdict' }, ui.pass(ok, 'within ' + tol + '% of baseline', 'over ' + tol + '% of baseline')),
          h('p', { class: 'small', id: 'qa-pro-q', text: 'Beam quality TPR20,10 at the same time: ' + q1.toFixed(4) + ' against a baseline of ' + q0.toFixed(4) + ' (' + mm(100 * (q1 / q0 - 1)) + '%).' }),
          m.fff ? h('p', { class: 'small muted', text: 'This is a flattening-filter-free beam: it has no flat region, so flatness is shown only to track change. Compare the shape, not an absolute limit.' }) : null,
          h('p', { class: 'small muted', text: S.tilt === 0 && S.energy === 0 ? 'Truth: no fault.' : 'Truth: tilt ' + S.tilt + '% per 10 cm, energy ' + mm(100 * S.energy, 1) + '%.' })])),
      ));
      const ch = new BL.Chart(cbox, { aspect: 0.55, maxH: 320 }); charts.push(ch);
      ch.set({ x: { label: 'off-axis distance, cm', name: 'position', unit: 'cm' }, y: { label: 'dose, % of the baseline axis value', unit: '%', min: m.fff ? 0 : 60 }, series: [{ name: 'Baseline', color: '--s1', pts: base.filter((p, i) => i % 3 === 0) }, { name: 'Now', color: '--s2', pts: cur.filter((p, i) => i % 3 === 0), dash: [5, 3] }], legendAlways: true, label: 'Profile with and without the fault' });
      body.appendChild(h('div', { class: 'card pad stack' }, h('h3', { text: 'Flatness, symmetry and what moves them' }),
        h('p', { class: 'prose', text: 'Here flatness is 100 (max − min) / (max + min) and symmetry is the largest difference between points equidistant from the axis, as a percentage of the axis value, both over the central 80% of the width at half the axis dose. A steering fault tilts the profile, so it raises symmetry and leaves flatness nearly alone. A change of beam energy changes the depth-dose curve first, which a quality check sees, and the horns of a flattened beam second, which a flatness check sees. Using both a profile and a depth-related check separates the two.' }),
        TolRow('Profile constancy', 'profile'), TolRow('Beam quality', 'quality'),
        ui.limits('The profile is the beam model’s own, shaped by a tilt factor and a horn factor that are this program’s simplification, not a measured response to a steering or energy change. Flatness and symmetry definitions differ between protocols.')));
    }

    function quality() {
      const S = st.qual, ids = have(['x6', 'x6fff', 'x10', 'x10fff', 'x15', 'x18']); if (!ids.length) { body.appendChild(h('p', { text: 'No photon beam models are loaded.' })); return; }
      if (!ids.includes(S.id)) S.id = ids[0];
      const q0 = qa.beamQuality(S.id, 0), q1 = qa.beamQuality(S.id, S.e), tol = qa.tol('quality'), ch = 100 * (q1 / q0 - 1), m = BL.beams.get(S.id);
      body.appendChild(BL.card('TPR20,10 against its baseline', [h('div', { class: 'qa-tools' }, sel('qa-q-beam', 'Beam', S.id, ids, x => { S.id = x; render(); }), ui.num('qa-q-e', 'Energy change', 100 * S.e, { step: 0.25, min: -5, max: 5, unit: '% of depth', set: x => { S.e = x / 100; render(); } })),
        h('div', { class: 'readouts', id: 'qa-q-out' }, BL.readout('Baseline TPR20,10', q0.toFixed(4)), BL.readout('Measured TPR20,10', q1.toFixed(4)), BL.readout('Relative change', mm(ch), '%')),
        h('div', { class: 'qa-verdict', id: 'qa-q-verdict' }, ui.pass(Math.abs(ch) <= tol, 'within ' + tol + '%', 'over ' + tol + '%')),
        h('p', { class: 'small muted', text: 'The chamber is read at 10 and at 20 cm depth with the same source-to-chamber distance and a 10 cm × 10 cm field, so the ratio does not depend on the set-up. The energy change scales the depth axis of ' + m.name + '.' }),
        TolRow('Beam quality constancy', 'quality'), ui.limits('A shift of the depth scale by 1% is not the same as 1% change of nominal energy; the link between the two depends on the beam. The value is the program’s model, not a measurement.')]));
    }

    function wedge() {
      const S = st.wedge, r = qa.rng(S.seed), W0 = 0.62, tol = qa.tol('wedge'), read = k => 1 + 0.002 * r.gauss();
      const open = [read(), read(), read()].map(x => 100 * x), wed = [0, 1, 2].map(() => 100 * W0 * (1 + S.err / 100) * read());
      const mo = open.reduce((a, b) => a + b) / 3, mw = wed.reduce((a, b) => a + b) / 3, wf = mw / mo, ch = 100 * (wf / W0 - 1);
      S.lastWf = wf; S.lastCh = ch;
      body.appendChild(BL.card('Wedge factor: wedged reading over open reading', [h('div', { class: 'qa-tools' }, ui.num('qa-w-err', 'Wedge error put in', S.err, { step: 0.5, min: -6, max: 6, unit: '%', set: x => { S.err = x; render(); } }), ui.btn('qa-w-new', 'Take three new readings', () => { S.seed = newSeed(); render(); if (qa.say && S.lastWf) qa.say('Three new readings: wedge factor ' + S.lastWf.toFixed(4) + ', ' + mm(S.lastCh) + ' per cent from the baseline'); })),
        ui.table(['Reading', ['Open, cGy'], ['Wedged, cGy']], [1, 2, 3].map((k, i) => [k, open[i].toFixed(2), wed[i].toFixed(2)]), 'qa-w-table'),
        h('div', { class: 'readouts', id: 'qa-w-out' }, BL.readout('Wedge factor', wf.toFixed(4)), BL.readout('Baseline', W0.toFixed(4)), BL.readout('Change', mm(ch), '%')),
        h('div', { class: 'qa-verdict', id: 'qa-w-verdict' }, ui.pass(Math.abs(ch) <= tol, 'within ' + tol + '%', 'over ' + tol + '%')),
        h('p', { class: 'small muted', text: 'The wedge factor of 0.62 is a typical value for a generic 45 degree wedge, chosen for the exercise. Chamber reading scatter is 0.2% per reading, so three readings cannot see a change much below 0.3%.' }),
        TolRow('Wedge', 'wedge'), ui.limits('One wedge, one field size, one depth; the change is a plain factor. Real wedge factors depend on field size and depth.')]));
    }

    function electron() {
      const S = st.el, ids = have(['e6', 'e9', 'e12', 'e16', 'e20']); if (!ids.length) { body.appendChild(h('p', { text: 'No electron beam models are loaded.' })); return; }
      if (!ids.includes(S.id)) S.id = ids[0];
      const r0 = qa.electronR50(S.id, 0), ratio = qa.electronRatio(S.id, S.e), est = qa.electronFromRatio(S.id, ratio), tol = qa.tol('electron'), real = qa.electronR50(S.id, S.e) - r0;
      body.appendChild(BL.card('Electron energy by the ratio of two readings', [h('div', { class: 'qa-tools' }, sel('qa-el-beam', 'Beam', S.id, ids, x => { S.id = x; render(); }), ui.num('qa-el-e', 'Energy change', 100 * S.e, { step: 0.5, min: -10, max: 10, unit: '% of depth', set: x => { S.e = x / 100; render(); } })),
        h('div', { class: 'readouts', id: 'qa-el-out' }, BL.readout('Depths read', (0.8 * r0).toFixed(2) + ' and ' + (1.1 * r0).toFixed(2), 'cm'), BL.readout('Ratio of the readings', ratio.toFixed(4)), BL.readout('R50 change from the ratio', mm(10 * est.dR50, 1), 'mm')),
        h('div', { class: 'qa-verdict', id: 'qa-el-verdict' }, ui.pass(Math.abs(10 * est.dR50) <= tol, 'within ' + tol + ' mm', 'over ' + tol + ' mm')),
        h('p', { class: 'small', text: 'Truth: the R50 changed by ' + mm(10 * real, 1) + ' mm (nominal R50 ' + r0.toFixed(2) + ' cm).' }),
        h('p', { class: 'small muted', text: 'Two readings, at 0.8 and 1.1 times the nominal R50, replace a full depth scan. The ratio is steep in this region, so a small change of energy moves it a lot. Turning the ratio back into an R50 needs the baseline curve, which a clinic gets from its commissioning scan.' }),
        TolRow('Electron energy', 'electron'), ui.limits('Depths scaled uniformly stand in for an energy change; real changes also alter the surface dose and the tail. The ratio is computed from the model without chamber noise.')]));
    }
    drawTop(); render();
    return drop;
  }
  qa.tabs.beam = beamTab;

  // ---------- tab: mechanical and safety ----------
  function mechTab(box, arg) {
    const sv = store(), st = qa.mech = { seed: sv.mechSeed || 5150, kind: arg === 'light' ? 'light' : (sv.mechKind || 'light'), reveal: false };
    st.m = qa.mechMachine(st.seed);
    const top = h('div', { class: 'row' }), body = h('div', { class: 'stack' });
    box.appendChild(top); box.appendChild(body);
    function drawTop() {
      BL.clear(top); top.appendChild(sub('qa-mech-kind', [['light', 'Light and radiation field'], ['jaw', 'Jaw indicators'], ['laser', 'Lasers and ODI'], ['couch', 'Couch travel'], ['safety', 'Door and beam-off']], st.kind, k => { st.kind = k; save({ mechKind: k }); drawTop(); render(); }));
      top.appendChild(ui.btn('qa-mech-new', 'A new machine', () => { st.seed = newSeed(); st.m = qa.mechMachine(st.seed); st.reveal = false; save({ mechSeed: st.seed }); render(); }));
    }
    function render() { BL.clear(body); ({ light, jaw, laser, couch, safety })[st.kind](); body.appendChild(h('div', { class: 'row' }, ui.btn('qa-mech-reveal', st.reveal ? 'Hide the faults' : 'Reveal the faults', () => { st.reveal = !st.reveal; render(); }, 'small'))); if (st.reveal) body.appendChild(h('div', { class: 'callout', id: 'qa-mech-truth' }, h('p', { class: 'small', text: 'Faults on this machine: jaw errors (mm) ' + ['x1', 'x2', 'y1', 'y2'].map(k => k + ' ' + mm(st.m.jaw[k])).join(', ') + '; light-field errors ' + ['x1', 'x2', 'y1', 'y2'].map(k => k + ' ' + mm(st.m.light[k])).join(', ') + '; lasers ' + st.m.laser.map(x => mm(x)).join(', ') + '; ODI offset ' + mm(st.m.odi.off) + ' mm, slope ' + mm(100 * st.m.odi.slope, 1) + '%; couch v/l/t ' + [st.m.couch.v, st.m.couch.l, st.m.couch.t].map(x => mm(x)).join(', ') + '; door interlock ' + (st.m.door ? 'works' : 'fails') + '; beam-off ' + (st.m.beamoff ? 'works' : 'fails') + '.' }))); }

    function light() {
      const can = ui.canvas('qa-light-canvas', 'Radiation field image with the light field outline'), img = qa.lightRadImage(st.m, { noise: 0.004, seed: st.seed }), res = qa.lightRadAnalyse(img, st.m), tol = qa.tol('field-coincidence');
      body.appendChild(h('div', { class: 'split wide-side' }, h('div', { class: 'qa-shot' }, ui.screen('Radiation field, 100 mm × 100 mm at the isocentre', h('div', { class: 'stage-box' }, can), h('span', { text: 'white: radiation; yellow: light field' }))),
        h('div', { class: 'stack' }, BL.card('Edge by edge', [ui.table(['Edge', ['Light, mm'], ['Radiation, mm'], ['Light − radiation, mm'], ['Jaw error, mm']], ['x1', 'x2', 'y1', 'y2'].map(k => [k.toUpperCase(), mm(res[k].light, 2), mm(res[k].rad, 2), mm(-res[k].diff, 2), mm(res[k].jaw, 2)]), 'qa-light-table'),
          verdict('qa-light-verdict', res.worst <= tol, tol, 'mm'), h('p', { class: 'small', id: 'qa-light-worst', text: 'Largest disagreement ' + res.worst.toFixed(2) + ' mm.' }),
          h('p', { class: 'small muted', text: 'If the light and radiation edges differ but the jaw error on the same edge is small, the light field mirror or lamp is out, not the jaw: the last column is what the jaw indicator would show. Fix the light, not the jaw.' }),
          TolRow('Field coincidence', 'field-coincidence'), ui.limits('The radiation edges are found from the image at half the central value; the light edges are as drawn, read to the nearest 0.01 mm, which no graticule can do. Edge positions are at the isocentre plane.')]))));
      const mp = qa.draw(can, img, { lo: 0, hi: 1.05, scale: 3 });
      if (mp) { const c = mp.c; c.strokeStyle = BL.css('--lamp'); c.lineWidth = 1.5; const L = res; c.strokeRect(mp.X(L.x1.light), mp.Y(L.y2.light), mp.X(L.x2.light) - mp.X(L.x1.light), mp.Y(L.y1.light) - mp.Y(L.y2.light)); }
    }
    function jaw() {
      const tol = qa.tol('jaw'), sizes = [-100, -50, -20, 20, 50, 100], rows = [], bad = [];
      let mx = 0;
      for (const k of ['x1', 'x2', 'y1', 'y2']) for (const s of [30, 50, 100]) { const sign = k[1] === '1' ? -1 : 1, ind = sign * s / 2, act = ind + st.m.jaw[k] * (s / 100), d = act - ind; mx = Math.max(mx, Math.abs(d)); rows.push([k.toUpperCase(), (s) + ' mm field', mm(ind, 1), mm(act, 2), mm(d, 2), Math.abs(d) <= tol ? 'ok' : 'over']); }
      body.appendChild(BL.card('Jaw indicator against the position measured on film', [ui.table(['Jaw', 'Field', ['Indicated, mm'], ['Measured, mm'], ['Difference, mm'], 'Result'], rows, 'qa-jaw-table'), verdict('qa-jaw-verdict', mx <= tol, tol, 'mm'),
        h('p', { class: 'small muted', text: 'The error of a miscalibrated jaw is taken as scaling with the opening, so a jaw that reads right at 100 mm can be wrong by half as much at 50 mm: read it over the clinical range, not at one point.' }), TolRow('Jaw position', 'jaw'), ui.limits('Linear errors only, no backlash or hysteresis.')]));
    }
    function laser() {
      const tol = qa.tol('laser'), todo = qa.tol('odi'), r = qa.rng(st.seed + 9), names = ['Sagittal (head)', 'Left lateral', 'Right lateral'];
      const lr = names.map((n, i) => [n, mm(st.m.laser[i] + 0.05 * r.gauss(), 2), Math.abs(st.m.laser[i]) <= tol ? 'ok' : 'over']);
      const od = [90, 100, 110].map(d => { const e = st.m.odi.off + st.m.odi.slope * (d - 100) * 10; return [d + ' cm', mm(e, 2), Math.abs(e) <= todo ? 'ok' : 'over']; });
      body.appendChild(h('div', { class: 'split even' }, BL.card('Lasers, offset from the isocentre', [ui.table(['Laser', ['Offset, mm'], 'Result'], lr, 'qa-laser-table'), verdict('qa-laser-verdict', st.m.laser.every(x => Math.abs(x) <= tol + 0.05), tol, 'mm'), TolRow('Lasers', 'laser')]),
        BL.card('Optical distance indicator, error at three distances', [ui.table(['Distance', ['Error, mm'], 'Result'], od, 'qa-odi-table'), verdict('qa-odi-verdict', od.every(r => r[2] === 'ok'), todo, 'mm'), TolRow('ODI', 'odi'), ui.limits('Readings have 0.05 mm scatter. A constant offset and a slope are the only faults. Lasers are judged with 0.05 mm of reading error allowed.')])));
    }
    function couch() {
      const tol = qa.tol('couch'), r = qa.rng(st.seed + 4), rows = [['Vertical', 'v'], ['Longitudinal', 'l'], ['Lateral', 't']].map(a => { const e = st.m.couch[a[1]]; return [a[0], '100.0', (100 + e + 0.05 * r.gauss()).toFixed(2), mm(e, 2), Math.abs(e) <= tol ? 'ok' : 'over']; });
      body.appendChild(BL.card('Couch travel, 100 mm commanded', [ui.table(['Axis', ['Commanded, mm'], ['Measured, mm'], ['Error, mm'], 'Result'], rows, 'qa-couch-table'), verdict('qa-couch-verdict', rows.every(x => x[4] === 'ok'), tol, 'mm'), TolRow('Couch travel (absolute)', 'couch'), ui.limits('One distance, no load, no rotation.')]));
    }
    function safety() {
      const m = st.m, row = (n, ok, what) => [n, ok ? 'Works' : 'FAILS', what];
      body.appendChild(BL.card('Door interlock and beam-off', [ui.table(['Check', 'Result', 'What it means'], [row('Door open: beam will not start', m.door, 'Open the door, press beam on: nothing may happen.'), row('Beam stops when the door opens', m.beamoff, 'Open the door during an exposure: the beam must stop and the interlock must latch.')], 'qa-safety-table'),
        h('div', { class: 'qa-verdict', id: 'qa-safety-verdict' }, ui.pass(m.door && m.beamoff, 'both work: treat', 'a safety function failed: stop treating')),
        h('p', { class: 'small muted', text: 'A failed safety interlock is not “out of tolerance”: there is no tolerance. Treatment stops until it is repaired and re-tested, whatever else the day holds. Tell the person who maintains the machine, record the fault, and tell the radiation safety officer.' }), TolRow('Door interlock', 'door'), ui.limits('Two yes or no checks; a real day also tests the emergency stops, the audio-visual monitors and the room radiation warning lights.')]));
    }
    drawTop(); render();
    return () => {};
  }
  qa.tabs.mech = mechTab;

  // ---------- tab: imaging ----------
  function imgTab(box, arg) {
    const sv = store(), st = qa.imaging = { kind: sv.imgKind || 'coinc', seed: sv.imgSeed || 8123, f: null, reveal: false };
    const mk = seed => { const r = qa.rng(seed), bad = () => r() < 0.5; return { kv: [bad() ? +r.sign() * r.range(1.2, 2.2) : r.range(-0.4, 0.4), bad() ? +r.sign() * r.range(1.2, 2.2) : r.range(-0.4, 0.4)], scale: 1 + (bad() ? r.sign() * r.range(0.015, 0.03) : r.range(-0.004, 0.004)), sigma: bad() ? r.range(0.65, 0.9) : r.range(0.3, 0.5), offset: bad() ? r.sign() * r.range(10, 20) : r.range(-3, 3), cup: bad() ? r.range(30, 50) : r.range(0, 10) }; };
    st.f = mk(st.seed);
    const top = h('div', { class: 'row' }), body = h('div', { class: 'stack' });
    box.appendChild(top); box.appendChild(body);
    function drawTop() {
      BL.clear(top); top.appendChild(sub('qa-img-kind', [['coinc', 'kV and MV isocentre'], ['scale', 'Image scale'], ['res', 'Resolution'], ['cbct', 'CBCT numbers']], st.kind, k => { st.kind = k; save({ imgKind: k }); drawTop(); render(); }));
      top.appendChild(ui.btn('qa-img-new', 'A new imaging system', () => { st.seed = newSeed(); st.f = mk(st.seed); st.reveal = false; save({ imgSeed: st.seed }); render(); }));
    }
    function render() {
      BL.clear(body); ({ coinc, scale, res, cbct })[st.kind]();
      body.appendChild(h('div', { class: 'row' }, ui.btn('qa-img-reveal', st.reveal ? 'Hide the faults' : 'Reveal the faults', () => { st.reveal = !st.reveal; render(); }, 'small')));
      if (st.reveal) body.appendChild(h('div', { class: 'callout', id: 'qa-img-truth' }, h('p', { class: 'small', text: 'Truth: kV centre off by ' + mm(st.f.kv[0]) + ', ' + mm(st.f.kv[1]) + ' mm; scale factor ' + st.f.scale.toFixed(4) + '; blur sigma ' + st.f.sigma.toFixed(2) + ' mm; CBCT water offset ' + mm(st.f.offset, 1) + ' HU, cupping ' + st.f.cup.toFixed(1) + ' HU.' })));
    }
    function pic(id, label, img, o, cap, w) { const can = h('canvas', { class: 'qa-img', id: id, role: 'img', 'aria-label': label, width: 320, height: 320 }); qa.draw(can, img, o); return [h('div', { class: 'qa-shot' }, ui.screen(cap, h('div', { class: 'stage-box' }, can))), can]; }
    function coinc() {
      const tol = qa.tol('imaging-coinc'), rows = [], angles = [0, 90, 180, 270]; let worst = 0;
      const mv = qa.ballImage(0.05, -0.03, { noise: 0.01, seed: st.seed }), kv = qa.ballImage(st.f.kv[0], st.f.kv[1], { noise: 0.01, seed: st.seed + 1 }), a = qa.ballFind(mv), b = qa.ballFind(kv);
      for (const g of angles) { const th = g * RAD, du = (b.u - a.u) * Math.cos(th) + 0.04 * Math.sin(th), dv = b.v - a.v, d = Math.hypot(du, dv); worst = Math.max(worst, d); rows.push([g + '°', mm(du, 2), mm(dv, 2), d.toFixed(2)]); }
      const p1 = pic('qa-ic-mv', 'MV image of the ball', mv, { lo: 0, hi: 1.1, scale: 4 }, 'MV image'), p2 = pic('qa-ic-kv', 'kV image of the ball', kv, { lo: 0, hi: 1.1, scale: 4 }, 'kV image');
      body.appendChild(h('div', { class: 'split even' }, h('div', { class: 'stack' }, h('div', { class: 'qa-three' }, p1[0], p2[0])), BL.card('Ball centre in the kV image minus the MV image', [ui.table(['Gantry', ['Δu, mm'], ['Δv, mm'], ['Distance, mm']], rows, 'qa-ic-table'), verdict('qa-ic-verdict', worst <= tol, tol, 'mm'),
        h('p', { class: 'small muted', text: 'The in-plane offset is the same at every gantry angle; the cross-plane offset changes sign as the imager swings round. A kV offset that is the same in the two images and does not change with gantry angle is a source or panel shift, not a flexure.' }), TolRow('kV and MV coincidence', 'imaging-coinc'), ui.limits('One ball, a flat offset, no flex of the imager arms with gantry angle. The offset shown is the kV pattern against the MV one.')])));
    }
    function scale() {
      const tol = qa.tol('img-scale'), im = qa.rulerImage(st.f.scale, { noise: 0.01, seed: st.seed }), r = qa.rulerScale(im), err = r.dist - 100, can = h('canvas', { class: 'qa-img', id: 'qa-sc-canvas', role: 'img', 'aria-label': 'Two markers 100 mm apart', width: 360, height: 60 });
      qa.draw(can, im, { lo: 0, hi: 1.1, scale: 1 });
      body.appendChild(BL.card('Two markers 100 mm apart on the phantom', [h('div', { class: 'qa-shot' }, ui.screen('Image of the scale phantom', h('div', { class: 'stage-box' }, can))),
        h('div', { class: 'readouts', id: 'qa-sc-out' }, BL.readout('Distance in the image', r.dist.toFixed(2), 'mm'), BL.readout('Scale factor', r.scale.toFixed(4)), BL.readout('Error', mm(err, 2), 'mm')),
        verdict('qa-sc-verdict', Math.abs(err) <= tol, tol, 'mm'), h('p', { class: 'small muted', text: 'The marker centres are found as weighted centroids. A scale error means the planning system is shown a patient that is too big or too small, and every shift made from the image carries the same fraction of error.' }), TolRow('Image scaling', 'img-scale'), ui.limits('Pure magnification error, no distortion or panel tilt.')]));
    }
    function res() {
      const im = qa.barImage({ sigma: st.f.sigma, noise: 0.01, seed: st.seed }), mod = qa.barModulation(im), tolR = qa.tol('resolution'), lim = mod.filter(x => x.mod >= 0.1);
      const flim = lim.length ? lim[lim.length - 1].f : 0, can = h('canvas', { class: 'qa-img', id: 'qa-res-canvas', role: 'img', 'aria-label': 'Bar patterns of rising frequency', width: 480, height: 80 });
      body.appendChild(BL.card('Bar patterns, 0.2 to 0.8 line pairs per mm', [h('div', { class: 'qa-shot', style: 'max-width:640px' }, ui.screen('Resolution insert', h('div', { class: 'stage-box' }, can))),
        ui.table([['Frequency, lp/mm'], ['Modulation'], 'Resolved (modulation at least 0.1)'], mod.map(x => [x.f.toFixed(2), x.mod.toFixed(2), x.mod >= 0.1 ? 'yes' : 'no']), 'qa-res-table'),
        h('div', { class: 'readouts', id: 'qa-res-out' }, BL.readout('Highest group resolved', flim ? flim.toFixed(2) : 'none', 'lp/mm')), verdict('qa-res-verdict', flim >= 0.5, 0.5, 'lp/mm or better'),
        h('p', { class: 'small muted', text: 'The tool takes a group as resolved when the bars keep a modulation of at least 0.1 after blurring. A person looking at the image will usually agree with that for clean groups and differ near the limit. The required limit for this exercise is 0.5 lp/mm, a teaching value.' }), TolRow('Limiting resolution', 'resolution'), ui.limits('Blur is a Gaussian and the bars are sinusoids; a real insert has square bars, noise texture and a modulation transfer function that is not Gaussian.')]));
      qa.draw(can, im, { lo: 0, hi: 1, scale: 1 });
    }
    function cbct() {
      const tolW = qa.tol('cbct-water'), tolU = qa.tol('cbct-uniform'), im = qa.cbctImage({ offset: st.f.offset, cup: st.f.cup, noise: 8, seed: st.seed }), r = qa.cbctRois(im);
      const [p, can] = pic('qa-cb-canvas', 'Cone-beam image of a water cylinder', im, { lo: -60, hi: 60, scale: 5 }, 'Water phantom, window ±60 HU');
      body.appendChild(h('div', { class: 'split even' }, p, BL.card('Five regions, 5 mm radius', [ui.table(['Region', ['Mean, HU']], ['Centre', 'Top', 'Bottom', 'Right', 'Left'].map((n, i) => [n, r.rois[i].toFixed(1)]), 'qa-cb-table'),
        h('div', { class: 'readouts', id: 'qa-cb-out' }, BL.readout('Water, centre', mm(r.centre, 1), 'HU'), BL.readout('Edge minus centre', mm(r.uniformity, 1), 'HU')),
        h('div', { class: 'qa-verdict', id: 'qa-cb-verdict' }, ui.pass(Math.abs(r.centre) <= tolW, 'water within ' + tolW + ' HU', 'water over ' + tolW + ' HU'), ui.pass(Math.abs(r.uniformity) <= tolU, 'uniform within ' + tolU + ' HU', 'cupping over ' + tolU + ' HU')),
        h('p', { class: 'small muted', text: 'Scatter makes the middle of a cone-beam image of water too dark or too bright compared with the edge (cupping). Number constancy matters for dose calculation on the cone-beam image.' }), TolRow('CBCT water', 'cbct-water'), TolRow('CBCT uniformity', 'cbct-uniform'), ui.limits('A uniform disc with a parabolic cupping term and Gaussian noise; no streaks, rings or truncation.')])));
    }
    drawTop(); render();
    return () => {};
  }
  qa.tabs.img = imgTab;

  // ---------- tab: a QA day ----------
  function dayTab(box) {
    const sv = store(), st = qa.day = { seed: sv.daySeed || 77001, m: null, done: {}, dec: {}, finished: false };
    st.m = qa.dayMachine(st.seed);
    const body = h('div', { class: 'stack' }); box.appendChild(body);
    function render() {
      BL.clear(body);
      const doneN = Object.keys(st.done).length, decN = Object.keys(st.dec).length;
      body.appendChild(h('div', { class: 'callout' }, h('p', { class: 'prose', text: 'It is the monthly QA session. Some of these tests hide a fault. Measure each one, compare the reading with its tolerance, and decide: treat on (within tolerance), investigate (outside tolerance but not alarming: repeat, look for the cause, treat only after review), or stop (a safety function has failed or the error is more than twice the tolerance). You cannot choose before you measure.' })));
      const rows = qa.DAY_TESTS.map(t => {
        const rd = st.done[t.id] ? qa.dayReading(st.m, t.id) : null, tol = tolOf(t);
        const read = rd ? (rd.func ? (rd.ok ? 'works' : 'FAILS') : mm(rd.value, 2) + ' ' + t.unit) : '';
        const dec = rd ? BL.seg('qa-day-dec-' + t.id, [['treat', 'Treat'], ['investigate', 'Investigate'], ['stop', 'Stop']], st.dec[t.id] || '', v => { st.dec[t.id] = v; if (!st.finished) renderKeep(); }) : null;
        return [t.area, t.name, t.func ? 'functional' : (t.tolText || (qa.TOL[t.tol].text || tol + ' ' + t.unit)), rd ? read : ui.btn('qa-day-measure-' + t.id, 'Measure', () => { st.done[t.id] = true; render(); }, 'small'), dec || ''];
      });
      body.appendChild(BL.card('The monthly schedule (' + doneN + ' of ' + qa.DAY_TESTS.length + ' measured, ' + decN + ' decided)', [ui.table(['Area', 'Test', 'Tolerance', 'Reading', 'Decision'], rows, 'qa-day-table'),
        h('div', { class: 'row' }, ui.btn('qa-day-all', 'Measure everything', () => { for (const t of qa.DAY_TESTS) st.done[t.id] = true; render(); if (qa.say) qa.say('All ' + qa.DAY_TESTS.length + ' monthly tests measured'); }, 'quiet'), ui.btn('qa-day-finish', 'Finish and see the feedback', () => { st.finished = true; render(); if (qa.say) { const sc = qa.dayScore(st.m, st.dec); qa.say('Monthly QA marked: ' + sc.right + ' of ' + sc.n + ' decisions correct, ' + sc.missed + ' under-called'); } }, 'primary'), ui.btn('qa-day-new', 'A new day', () => { st.seed = newSeed(); st.m = qa.dayMachine(st.seed); st.done = {}; st.dec = {}; st.finished = false; save({ daySeed: st.seed }); render(); }))]));
      if (st.finished) feedback();
      body.appendChild(h('div', { class: 'card pad stack' }, h('h3', { text: 'How the decisions are marked' }), TolRow('Action rule', 'action-factor'),
        h('p', { class: 'prose', text: 'A decision is correct when it matches the rule: within tolerance, treat; over tolerance but within twice it, investigate; beyond that, or a failed interlock, stop. Calling a fault less serious than it is (treating when you should investigate or stop) is the dangerous mistake and is counted separately from calling a good machine bad, which costs patients a delay but not harm. Real decisions weigh the clinical use, the trend and what else the machine is doing; this is a simplification for practice.' }),
        ui.limits('Eighteen tests with one reading each, a small measurement scatter (4% of the tolerance), and between three and five faults, none of them borderline. Readings are made up for the exercise; the tolerances come from the Tolerances tab.')));
    }
    function renderKeep() { render(); }
    function feedback() {
      const sc = qa.dayScore(st.m, st.dec), faults = sc.rows.filter(r => r.fault).length;
      body.appendChild(BL.card('Feedback', [h('div', { class: 'readouts', id: 'qa-day-score' }, BL.readout('Correct decisions', sc.right + ' of ' + sc.n), BL.readout('Faults hidden today', String(faults)), BL.readout('Under-called', String(sc.missed)), BL.readout('Over-called', String(sc.over)), BL.readout('Not decided', String(sc.notDone))),
        sc.missed ? h('div', { class: 'callout warn', id: 'qa-day-warn' }, h('p', { class: 'small', text: 'You treated or investigated where a stronger action was needed ' + sc.missed + ' time(s). On a real machine that is the mistake that reaches patients.' })) : null,
        ui.table(['Test', ['Reading'], 'Hidden fault', 'Right decision', 'Yours', 'Mark'], sc.rows.map(r => [r.t.name, r.rd.func ? (r.rd.ok ? 'works' : 'FAILS') : mm(r.rd.value, 2) + ' ' + r.t.unit, r.fault ? 'yes' : 'no', r.want, r.got || '–', r.verdict]), 'qa-day-feedback')]));
    }
    render();
    return () => {};
  }
  qa.tabs.day = dayTab;

  // ---------- presets ----------
  Object.assign(qa.presets, { output: ['beam', 'output'], symmetry: ['beam', 'profile'], lightfield: ['mech', 'light'], imaging: ['img', ''], qaday: ['day', ''] });
  BL.addPresets('qa', [{ id: 'output', title: 'Daily output and the control chart' }, { id: 'symmetry', title: 'Flatness and symmetry: tilt or energy' }, { id: 'lightfield', title: 'Light and radiation field coincidence' },
    { id: 'imaging', title: 'Imaging: kV and MV, scale, resolution, CBCT' }, { id: 'qaday', title: 'A QA day: measure, decide, get feedback' }]);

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

  // ---------- the tab ----------
  const OWN_KINDS = [['wl', 'Winston-Lutz'], ['star', 'Star shot'], ['picket', 'Picket fence'], ['output', 'Output constancy'], ['profile', 'Flatness and symmetry'], ['gamma', 'Gamma, two dose planes']];
  function ownTab(box, arg) {
    const sv = store(), kind0 = OWN_KINDS.some(k => k[0] === arg) ? arg : (sv.ownKind || 'wl');
    const st = qa.own = { kind: kind0, wl: { shots: [], flipX: false, flipY: false, px: '' }, star: { opts: { invert: 'auto' }, radius: '' }, pf: { leafW: 5, gap: 2, spacing: 20, open: '', rotate: false, invert: 'auto' }, out: { base: '', baseline: '' }, prof: { base: null }, gam: { dd: 3, dta: 3, thr: 10, local: false, sliceRef: -1, sliceEv: -1 } };
    const M = (qa.ownMem = qa.ownMem || {});
    Object.assign(st, M);
    const top = h('div', { class: 'row' }), body = h('div', { class: 'stack' });
    box.appendChild(h('div', { class: 'callout' }, h('p', { class: 'prose', text: 'Use your own measurements and images in the same tests. Load a file, or paste a table; the program runs exactly the analysis it runs on the simulated data and puts your result beside the tolerance. Everything stays in this browser: nothing is uploaded. Use phantom or QA images, not patient images.' })));
    box.appendChild(top); box.appendChild(body);
    let charts = [];
    const drop = () => { for (const c of charts) c.destroy(); charts = []; };
    const mkChart = (el, o) => { const c = new BL.Chart(el, o || { aspect: 0.5, maxH: 300 }); charts.push(c); return c; };
    const keepAll = () => { for (const k of ['wl', 'star', 'pf', 'out', 'prof', 'gam']) M[k] = st[k]; };
    function drawTop() { BL.clear(top); top.appendChild(BL.field('Test', BL.seg('qa-own-kind', OWN_KINDS, st.kind, k => { st.kind = k; save({ ownKind: k }); drawTop(); render(); }))); }
    function render() { drop(); keepAll(); BL.clear(body); ({ wl: wl, star: star, picket: picket, output: output, profile: profile, gamma: gamma })[st.kind](); }
    // the common bar: drop zone, dialog, sample, clear
    function bar(k, o) {
      const zone = h('div', { id: 'qa-own-' + k + '-drop' });
      IMP().dropZone(zone, { accept: o.accept, hint: o.hint, onData: o.onData, onError: e => { st.err = e.message; render(); } });
      return h('div', { class: 'stack' }, zone, h('div', { class: 'row' },
        ui.btn('qa-own-' + k + '-open', o.openText || 'Choose a file or paste a table', () => IMP().open({ accept: o.accept, title: o.title, help: o.help, columns: o.columns, sample: o.dialogSample, onData: o.onData })),
        o.sample ? ui.btn('qa-own-' + k + '-sample', 'Try a sample with a known answer', () => { st.err = ''; o.sample(); }, 'quiet') : null,
        ui.btn('qa-own-' + k + '-clear', 'Clear my data', () => { o.clear(); IMP().forget('qa-' + k); st.err = ''; BL.toast('Your data was cleared.'); render(); }, 'quiet small')),
        st.err ? h('p', { class: 'small imp-err', id: 'qa-own-error', role: 'alert', text: st.err }) : null, IMP().privacyNote());
    }
    const verdictLine = (id, nodes) => h('div', { class: 'qa-verdict', id: id }, nodes);
    const assume = (id, text) => h('p', { class: 'small muted prose', id: id, text: 'What the analysis assumes. ' + text });

    // ---- Winston-Lutz
    function wl() {
      const S = st.wl, tolR = qa.tol('iso-radius');
      const anaImg = s => qa.ownImage(s.raw, { px: parseFloat(S.px) || undefined, flipX: S.flipX, flipY: S.flipY, invert: 'auto' });
      const refresh = s => { s.img = anaImg(s); };
      const addImage = res => {
        st.err = '';
        if (res.kind !== 'image') { st.err = 'Load an image file (DICOM, TIFF or PNG).'; render(); return; }
        const m = res.meta || {}, s = { name: res.name, raw: res, G: m.gantry === null || m.gantry === undefined ? 0 : m.gantry, C: m.collimator === null || m.collimator === undefined ? 0 : m.collimator, T: m.couch === null || m.couch === undefined ? 0 : m.couch, fromTags: m.gantry !== null && m.gantry !== undefined };
        refresh(s);
        if (!s.img) { st.err = 'This image has no pixel size. Enter it in “Pixel size” above (mm at the isocentre plane) and load it again.'; render(); return; }
        S.shots.push(s); render();
      };
      const loadSample = () => { S.shots = qa.ownSampleWl().map((q, k) => ({ name: 'sample ' + (k + 1), raw: null, img: q.img, G: q.G, C: q.C, T: q.T, fromTags: true })); S.sample = true; render(); };
      const left = h('div', { class: 'stack' }), right = h('div', { class: 'stack' });
      body.appendChild(h('div', { class: 'split wide-side' }, left, right));
      const pxIn = h('input', { class: 'input num', id: 'qa-own-wl-px', type: 'number', min: '0.01', step: 'any', value: S.px }); pxIn.addEventListener('change', () => { S.px = pxIn.value; });
      const fx = h('input', { type: 'checkbox', id: 'qa-own-wl-flipx' }), fy = h('input', { type: 'checkbox', id: 'qa-own-wl-flipy' }); fx.checked = S.flipX; fy.checked = S.flipY;
      const flips = () => { S.flipX = fx.checked; S.flipY = fy.checked; S.shots.forEach(s => { if (s.raw) refresh(s); }); render(); };
      fx.addEventListener('change', flips); fy.addEventListener('change', flips);
      left.appendChild(BL.card('Load the images', [bar('wl', { accept: ['image'], hint: 'Drop all the images of one set here (DICOM RT images or image files)', title: 'Add a Winston-Lutz image', help: 'A small field with a ball in it, one image for each gantry, collimator and couch angle. DICOM images give the angles themselves; for other files enter them in the table.', onData: addImage, sample: loadSample, clear: () => { S.shots = []; S.sample = false; } }),
        h('div', { class: 'qa-tools' }, BL.field('Pixel size if the file has none, mm', pxIn, 'qa-own-wl-px'), h('label', { class: 'check' }, fx, 'Flip left to right'), h('label', { class: 'check' }, fy, 'Flip top to bottom'))]));
      const rows = S.shots.map((s, i) => {
        const inp = (k, v) => { const e = h('input', { class: 'input num', type: 'number', step: 'any', id: 'qa-own-wl-' + k + '-' + i, 'aria-label': 'Angle ' + k + ' of image ' + (i + 1), style: 'width:84px' }); e.value = String(v); e.addEventListener('change', () => { const x = parseFloat(e.value); s[k.toUpperCase()] = isFinite(x) ? x : 0; render(); }); return e; };
        s.res = qa.wlAnalyse(qa.cropAt(s.img, qa.blobCentre(s.img).u, qa.blobCentre(s.img).v, 35));
        return [i + 1, s.name, inp('g', s.G), inp('c', s.C), inp('t', s.T), s.res ? ui.mm(s.res.du) : '–', s.res ? ui.mm(s.res.dv) : '–', s.res ? s.res.dist.toFixed(2) : 'no field and ball found'];
      });
      right.appendChild(BL.card('Your images: ball centre minus field centre', [S.shots.length ? ui.table(['#', 'Image', ['Gantry, °'], ['Coll., °'], ['Couch, °'], ['Δu, mm'], ['Δv, mm'], ['Distance, mm']], rows, 'qa-own-wl-list') : h('p', { class: 'small dim', text: 'No images yet.' }),
        S.shots.some(s => !s.fromTags) ? h('p', { class: 'small', text: 'Some angles were not in the files: check them in the table (they start at 0°).' }) : null]));
      const an = [], shots = S.shots.filter(s => s.res).map(s => ({ G: s.G, C: s.C, T: s.T, du: s.res.du, dv: s.res.dv }));
      if (shots.length) {
        const sol = qa.wlSolve(shots); S.sol = sol;
        const f = v => (isFinite(v) ? ui.mm(v) : '–');
        an.push(h('div', { class: 'readouts', id: 'qa-own-wl-ball' }, BL.readout('Ball, lateral (x)', f(sol.ball[0]), 'mm'), BL.readout('Ball, longitudinal (y)', f(sol.ball[1]), 'mm'), BL.readout('Ball, vertical (z)', f(sol.ball[2]), 'mm')));
        an.push(h('p', { class: 'small', id: 'qa-own-wl-offset', text: 'Ball offset from the isocentre: ' + Math.hypot(sol.ball[0] || 0, sol.ball[1] || 0, sol.ball[2] || 0).toFixed(2) + ' mm. Couch shift to correct it: ' + f(sol.shift[0]) + ', ' + f(sol.shift[1]) + ', ' + f(sol.shift[2]) + ' mm (x, y, z).' }));
        an.push(h('div', { class: 'readouts' }, BL.readout('Isocentre radius, gantry and collimator', sol.isoRadius.toFixed(2), 'mm'), BL.readout('Largest miss, all images', sol.maxAll.toFixed(2), 'mm'), BL.readout('Tolerance (radius)', String(tolR), 'mm')));
        an.push(verdictLine('qa-own-wl-verdict', [ui.pass(sol.isoRadius <= tolR, 'your radius is within ' + tolR + ' mm', 'your radius is over ' + tolR + ' mm'), ui.pass(sol.maxAll <= tolR, 'with couch rotation: within ' + tolR + ' mm', 'with couch rotation: over ' + tolR + ' mm')]));
        if (S.shots.length < 4) an.push(h('p', { class: 'small muted', text: 'Four gantry angles are the least that locate the ball in three dimensions; the result above is for the images you have.' }));
      } else an.push(h('p', { class: 'small dim', text: 'Load the images to see the analysis.' }));
      an.push(assume('qa-own-wl-assume', 'Images are shown as the beam sees them, with the top of the image towards the gantry and pixel positions in millimetres at the isocentre plane (a DICOM pixel size at the detector is scaled by SAD over SID). A bright field on a dark background is expected (an inverted image is turned round automatically). The field centre is the centroid of the 50% outline and the ball centre a weighted centroid of its shadow, in a window of 70 mm round the brightest part of the image. Angles follow IEC 61217. If your system names left and right the other way round, use the flip boxes.'));
      right.appendChild(BL.card('Your result, against the tolerance', an));
      body.appendChild(IMP().privacyNote());
    }

    // ---- star shot
    function star() {
      const S = st.star;
      const load = res => { st.err = ''; if (res.kind !== 'image') { st.err = 'Load an image of the star.'; render(); return; } S.res = res; S.img = qa.ownImage(res, { px: parseFloat(S.px) || undefined }); if (!S.img) { st.err = 'This image has no pixel size: set it in the dialog (or in dots per inch) and load it again.'; S.res = null; } S.truth = null; render(); };
      const sampleF = () => { const s = qa.ownSampleStar(); S.res = { name: 'sample star', kind: 'image' }; S.img = s.img; S.truth = s.truth; render(); };
      const left = h('div', { class: 'stack' }, BL.card('Load the star shot', [bar('star', { accept: ['image'], hint: 'Drop a scanned film or an EPID image of the star here', title: 'Star shot image', help: 'A film scan (TIFF; the pixel size comes from its dots per inch) or an EPID image. The spokes may be dark or bright; the star need not be in the middle.', onData: load, sample: sampleF, clear: () => { S.res = null; S.img = null; S.truth = null; } })]));
      const right = h('div', { class: 'stack' }); body.appendChild(h('div', { class: 'split wide-side' }, left, right));
      const can = ui.canvas('qa-own-star-canvas', 'The star-shot image with the fitted circle');
      if (S.img) {
        left.appendChild(h('div', { class: 'qa-shot' }, ui.screen('Your star shot', h('div', { class: 'stage-box' }, can), h('span', { text: S.img.w + ' × ' + S.img.h + ' pixels, ' + S.img.px.toFixed(3) + ' mm per pixel' }))));
        const A = qa.ownStar(S.img, { invert: 'auto' }), tolS = qa.tol('star-radius'), out = [];
        S.last = A;
        if (A && A.sol) {
          out.push(h('div', { class: 'readouts', id: 'qa-own-star-out' }, BL.readout('Spokes found', String(A.found.lines.length)), BL.readout('Smallest circle, radius', A.sol.radius.toFixed(2), 'mm'), BL.readout('Its centre in the image', ui.mm(A.sol.x) + ', ' + ui.mm(A.sol.y), 'mm'), BL.readout('Tolerance (radius)', String(tolS), 'mm')));
          out.push(verdictLine('qa-own-star-verdict', ui.pass(A.sol.radius <= tolS, 'your radius is within ' + tolS + ' mm', 'your radius is over ' + tolS + ' mm')));
          if (S.truth !== null && S.truth !== undefined) out.push(h('p', { class: 'small', id: 'qa-own-star-truth', text: 'Sample: the spokes were drawn with a smallest circle of ' + S.truth.toFixed(2) + ' mm.' }));
          out.push(ui.table(['Spoke', ['Angle, °']], A.found.lines.map((l, i) => [i + 1, l.ang.toFixed(2)]), 'qa-own-star-list'));
        } else out.push(h('p', { class: 'small', id: 'qa-own-star-none', text: 'The tool could not find three clean spokes. The spokes must cross a circle round the middle of the star, with the star filling most of the image, and be clearly darker or brighter than the background.' }));
        out.push(assume('qa-own-star-assume', 'The star is the pattern of narrow lines through one point, all of them reaching the edge of the image. The centre is found from the bright (or, for film, dark) pixels, each line crosses a circle of 82% of the distance to the nearest image edge, opposite crossings are joined, and the smallest circle touching every line is reported. The image is not corrected for scanner distortion or film curl. Tolerances are for one rotation at a time.'));
        right.appendChild(BL.card('Your result, against the tolerance', out));
        const m = qa.draw(can, A && A.crop ? A.crop : S.img, { lo: percentile(S.img.data, 0.01), hi: percentile(S.img.data, 0.999), scale: Math.max(1, Math.round(480 / (A && A.crop ? A.crop.w : S.img.w))), invert: qa.looksInverted(S.img) });
        if (m && A && A.sol && A.crop) ui.ring(m, A.sol.x - A.crop.u, A.sol.y - A.crop.v, BL.css('--lamp'), Math.max(A.sol.radius, 0.4));
      } else right.appendChild(BL.card('Your result, against the tolerance', [h('p', { class: 'small dim', text: 'Load a star shot to see the smallest circle.' })]));
      body.appendChild(IMP().privacyNote());
    }

    // ---- picket fence
    function picket() {
      const S = st.pf;
      const load = res => { st.err = ''; if (res.kind !== 'image') { st.err = 'Load an EPID image of the picket fence.'; render(); return; } S.res = res; S.img = qa.ownImage(res, { px: parseFloat(S.px) || undefined, invert: S.invert }); if (!S.img) { st.err = 'This image has no pixel size: enter it in the dialog and load it again.'; S.res = null; } S.truth = null; render(); };
      const sampleF = () => { const s = qa.ownSamplePicket(); S.res = { name: 'sample picket fence', kind: 'image' }; S.img = s.img; S.truth = s.truth; S.open = String(s.open); S.leafW = 5; S.gap = 2; S.spacing = 20; render(); };
      const left = h('div', { class: 'stack' }), right = h('div', { class: 'stack' });
      body.appendChild(h('div', { class: 'split wide-side' }, left, right));
      const num = (id, label, key, unit) => ui.num(id, label, S[key] === '' ? 0 : S[key], { step: key === 'open' ? 1 : 0.5, min: 0, max: 1e9, unit: unit, set: v => { S[key] = v === 0 && key === 'open' ? '' : v; render(); } });
      const rot = h('input', { type: 'checkbox', id: 'qa-own-pf-rotate' }); rot.checked = S.rotate; rot.addEventListener('change', () => { S.rotate = rot.checked; render(); });
      left.appendChild(BL.card('Load the picket fence image', [bar('picket', { accept: ['image'], hint: 'Drop an EPID image of a picket fence here', title: 'Picket fence image', help: 'An EPID image of narrow strips (pickets) made by the leaves. The leaves run along the image rows unless you tick the rotate box.', onData: load, sample: sampleF, clear: () => { S.res = null; S.img = null; S.truth = null; } }),
        h('div', { class: 'qa-tools' }, num('qa-own-pf-leaf', 'Leaf width', 'leafW', 'mm'), num('qa-own-pf-gap', 'Nominal gap', 'gap', 'mm'), num('qa-own-pf-space', 'Picket spacing', 'spacing', 'mm'), num('qa-own-pf-open', 'Open-field level (0 = not known)', 'open', ''), h('label', { class: 'check' }, rot, 'Rotate by 90°'))]));
      const out = [];
      if (S.img) {
        const A = qa.ownPicket(S.img, { leafW: S.leafW, gap: S.gap, spacing: S.spacing, open: S.open === '' ? 0 : +S.open, rotate: S.rotate }), tol = qa.tol('mlc-position'); S.last = A;
        if (A.error) out.push(h('p', { class: 'small', id: 'qa-own-pf-error', text: A.error }));
        else {
          const w = A.worst;
          out.push(h('div', { class: 'readouts', id: 'qa-own-pf-out' }, BL.readout('Pickets found', String(A.pickets)), BL.readout('Leaf pairs found', String(A.pairs)), BL.readout(A.tips ? 'Largest tip error' : 'Largest gap-centre error', ui.mm(w.mm), 'mm'), BL.readout('Where', w.pair >= 0 ? 'pair ' + (w.pair + 1) + (A.tips ? w.bank : '') + ', strip ' + (w.picket + 1) : '–'), BL.readout('Pattern spacing found', A.spacingFound.toFixed(2), 'mm'), BL.readout('Tolerance (leaf tip)', String(tol), 'mm')));
          if (A.tips) out.push(verdictLine('qa-own-pf-verdict', ui.pass(Math.abs(w.mm) <= tol, 'every tip within ' + tol + ' mm', 'a tip is over ' + tol + ' mm')));
          else out.push(h('p', { class: 'small', id: 'qa-own-pf-notips', text: 'Without the open-field level only the centre of each gap is known. A gap centre can be right while both tips are out, so no pass or fail is given; enter the open-field level to get each tip.' }));
          if (S.truth) out.push(h('p', { class: 'small', id: 'qa-own-pf-truth', text: 'Sample: leaf ' + (S.truth.pair + 1) + S.truth.bank + ' was put out by ' + ui.mm(S.truth.mm) + ' mm.' }));
          const cbox = h('div', { id: 'qa-own-pf-chart' }); out.push(cbox);
          const ch = mkChart(cbox, { aspect: 0.5, maxH: 280 }), lim = Math.max(1.3 * tol, 1.15 * Math.abs(w.mm)), np = A.pairs;
          const ser = A.tips ? [{ name: 'Bank A', color: '--s1', pts: A.leafA.map((v, i) => [i + 1, v]) }, { name: 'Bank B', color: '--s2', pts: A.leafB.map((v, i) => [i + 1, v]), dash: [5, 3] }] : [{ name: 'Gap centre', color: '--s1', pts: A.leafCentre.map((v, i) => [i + 1, v]) }];
          ser.push({ name: 'Tolerance', color: '--s4', pts: [[1, tol], [np, tol]], dash: [2, 3], width: 1.2 }, { color: '--s4', pts: [[1, -tol], [np, -tol]], dash: [2, 3], width: 1.2 });
          ch.set({ x: { label: 'leaf pair', name: 'pair', min: 1, max: np }, y: { label: 'mean error over the pickets, mm', unit: 'mm', min: -lim, max: lim }, series: ser, legendAlways: true, label: 'Leaf position error for each leaf pair' });
        }
        out.push(assume('qa-own-pf-assume', 'The leaves run along the image rows and each leaf pair is as wide as you say. Pickets are found as bright columns, and their positions are compared with an equal-spaced pattern of the spacing you give, after the shift common to the whole pattern is taken out (the image cannot tell a shifted panel from shifted leaves). The tip positions come from the position and the area of each strip, which needs the pixel value of the fully open field in the same units; the tolerance applies to the tips. Leaf pairs of different widths in one image are not handled.'));
      } else out.push(h('p', { class: 'small dim', text: 'Load a picket fence image to see the leaf positions.' }));
      right.appendChild(BL.card('Your result, against the tolerance', out));
      body.appendChild(IMP().privacyNote());
    }

    // ---- output constancy
    function output() {
      const S = st.out, cols = [{ id: 'date', label: 'Date', required: false, match: /date|day|time/i, index: 0 }, { id: 'reading', label: 'Reading', required: true, match: /read|output|dose|charge|nc|value|%/i, index: 1 }];
      const load = res => {
        st.err = ''; if (res.kind !== 'table' || !res.map || !res.map.reading) { st.err = 'Load a table with a column of readings.'; render(); return; }
        const rd = res.map.reading.values, dt = res.map.date ? res.map.date.values : null, keep = [];
        rd.forEach((v, i) => { if (typeof v === 'number' && isFinite(v)) keep.push(i); });
        if (keep.length < 6) { st.err = 'At least six numeric readings are needed.'; render(); return; }
        S.name = res.name; S.values = keep.map(i => rd[i]); S.days = dt ? keep.map(i => qa.ownDay(dt[i])) : null; if (S.days && S.days.some(d => !isFinite(d))) S.days = null; S.truth = null; S.unit = res.map.reading.name; render();
      };
      const sampleF = () => { const s = qa.ownSampleOutput(); S.name = s.table.name; S.values = s.table.rows.map(r => r[1]); S.days = s.table.rows.map(r => qa.ownDay(r[0])); S.truth = s.truthStart; S.unit = 'Reading'; render(); };
      body.appendChild(BL.card('Load the readings', [bar('output', { accept: ['table'], hint: 'Drop a CSV of dates and daily readings here', title: 'Output readings', help: 'One row for each day: the date and the reading (any unit; they are turned into a percentage of the baseline). Rows with no number are skipped.', columns: cols, onData: load, sample: sampleF, dialogSample: () => { const s = qa.ownSampleOutput(); return s.table.columns.map(c => c.name + (c.unit ? ' (' + c.unit + ')' : '')).join(',') + '\n' + s.table.rows.map(r => r.join(',')).join('\n'); }, clear: () => { S.values = null; S.days = null; S.truth = null; } })]));
      if (!S.values) { body.appendChild(BL.card('Your result, against the tolerance', [h('p', { class: 'small dim', text: 'Load your readings to see the control chart.' })])); body.appendChild(IMP().privacyNote()); return; }
      const nb0 = S.base === '' || S.base === undefined ? Math.min(20, Math.floor(S.values.length / 2)) : S.base, A = qa.ownOutput(S.values, { base: nb0, baseline: S.baseline === '' ? 0 : S.baseline }); S.last = A;
      const set = body.appendChild(BL.card('Settings', [h('div', { class: 'qa-tools' }, ui.num('qa-own-out-base', 'Readings used for the limits', A.nb, { step: 1, min: 3, max: S.values.length, set: v => { S.base = v; render(); } }), ui.num('qa-own-out-ref', 'Baseline reading (0 = mean of those readings)', S.baseline === '' ? 0 : S.baseline, { step: 0.01, min: 0, max: 1e9, set: v => { S.baseline = v === 0 ? '' : v; render(); } }))]));
      const x = S.days ? S.days.map(d => d - S.days[0] + 1) : S.values.map((v, i) => i + 1), cbox = h('div', { id: 'qa-own-out-chart' }), N = x.length, xr = [x[0], x[N - 1]];
      const out = [h('div', { class: 'readouts', id: 'qa-own-out-read' }, BL.readout('Baseline reading', fmt.sig(A.baseline, 5)), BL.readout('Centre line', A.cl.mean.toFixed(2), '%'), BL.readout('Sigma from the moving range', A.cl.sigma.toFixed(2), '%'), BL.readout('Limits', A.cl.lcl.toFixed(2) + ' to ' + A.cl.ucl.toFixed(2), '%')),
        h('p', { id: 'qa-own-out-first', text: A.firstRule ? 'First Shewhart signal: reading ' + (A.firstRule.i + 1) + (S.days ? ' (day ' + x[A.firstRule.i] + ')' : '') + ', rule ' + A.firstRule.rules.join(', ') + '.' : 'No Shewhart signal in the ' + A.n + ' readings.' }),
        h('p', { id: 'qa-own-out-tolday', text: A.firstTol >= 0 ? 'First reading over the ' + A.tol + '% daily tolerance: reading ' + (A.firstTol + 1) + '.' : 'No reading is over the ' + A.tol + '% daily tolerance.' }),
        A.firstRule && A.firstMonthly >= 0 ? h('p', { class: 'small muted', text: 'The chart signalled ' + (A.firstMonthly - A.firstRule.i) + ' reading(s) before one passed the ' + A.tolMonthly + '% monthly tolerance.' }) : null,
        verdictLine('qa-own-out-verdict', [ui.pass(A.firstTol < 0, 'all readings within ' + A.tol + '%', 'a reading is over ' + A.tol + '%'), ui.chip(A.firstRule ? 'warn' : 'good', A.firstRule ? 'the chart signals a change' : 'the chart is in control')]),
        S.truth !== null && S.truth !== undefined ? h('p', { class: 'small', id: 'qa-own-out-truth', text: 'Sample: a drift of 0.15% per day was started on day ' + (S.truth + 1) + '.' }) : null, cbox,
        assume('qa-own-out-assume', 'Readings are one a day, in time order, taken under the same conditions and already corrected for temperature and pressure. They are turned into a percentage of the baseline (the mean of the readings used for the limits, unless you give one). The limits are the centre line ± 2.66 times the mean moving range of those readings, and the four rules are those used on the simulated machine. Tolerance: ' + A.tol + '% daily and ' + A.tolMonthly + '% monthly (MPPG 8.b test D1).')];
      body.appendChild(BL.card('Your result, against the tolerance', out));
      const ch = mkChart(cbox, { aspect: 0.55, maxH: 320 }), tolL = (y, nm) => ({ name: nm, color: '--s3', pts: [[xr[0], y], [xr[1], y]], dash: [2, 3], width: 1.2 });
      const lo = Math.min(97, Math.min.apply(null, A.pct) - 0.5), hi = Math.max(103, Math.max.apply(null, A.pct) + 0.5);
      ch.set({ x: { label: S.days ? 'day' : 'reading number', name: S.days ? 'day' : 'reading', min: xr[0], max: xr[1] }, y: { label: 'output, % of baseline', unit: '%', min: lo, max: hi },
        series: [{ name: 'Output', color: '--s1', pts: x.map((v, i) => [v, A.pct[i]]) }, { name: 'Centre', color: '--s4', pts: [[xr[0], A.cl.mean], [xr[1], A.cl.mean]], width: 1.2 }, { name: 'Control limits', color: '--s2', pts: [[xr[0], A.cl.ucl], [xr[1], A.cl.ucl]], dash: [5, 3], width: 1.2 }, { color: '--s2', pts: [[xr[0], A.cl.lcl], [xr[1], A.cl.lcl]], dash: [5, 3], width: 1.2 }, tolL(100 + A.tol, 'Daily tolerance'), tolL(100 - A.tol)],
        marks: [{ x: x[A.nb - 1] + 0.5, label: 'limits set' }], legendAlways: true, label: 'Your output readings with control limits' });
      body.appendChild(IMP().privacyNote());
    }

    // ---- flatness and symmetry
    function profile() {
      const S = st.prof, cols = [{ id: 'pos', label: 'Position', units: [['mm', 1], ['cm', 10]], match: /pos|x|dist|off/i, index: 0 }, { id: 'dose', label: 'Dose or reading', match: /dose|read|signal|value|y/i, index: 1 }];
      const load = res => {
        st.err = ''; if (res.kind !== 'table' || !res.map) { st.err = 'Load a table with a position column and a dose column.'; render(); return; }
        const p = res.map.pos.values, d = res.map.dose.values; if (p.some(v => typeof v !== 'number') || d.some(v => typeof v !== 'number')) { st.err = 'The position and dose columns must be numbers only.'; render(); return; }
        const r = qa.ownProfile(p, d); if (!r) { st.err = 'The profile needs at least eight points and must rise above and fall below half of its maximum.'; render(); return; }
        S.name = res.name; S.pos = p; S.dose = d; S.truth = null; render();
      };
      const sampleF = () => { const s = qa.ownSampleProfile(0.01); S.name = 'sample profile'; S.pos = s.pos; S.dose = s.dose; S.truth = { tilt: s.tilt }; render(); };
      body.appendChild(BL.card('Load the profile', [bar('profile', { accept: ['table'], hint: 'Drop a CSV of position and dose here (a scan across the field)', title: 'Measured profile', help: 'Two columns: the position across the field and the reading. Any dose unit; the profile is normalised to its central value.', columns: cols, onData: load, sample: sampleF, dialogSample: () => { const s = qa.ownSampleProfile(0.01); return 'Position (mm),Dose\n' + s.pos.map((p, i) => p + ',' + s.dose[i].toFixed(3)).join('\n'); }, clear: () => { S.pos = null; S.dose = null; S.truth = null; S.base = null; } })]));
      if (!S.pos) { body.appendChild(BL.card('Your result, against the tolerance', [h('p', { class: 'small dim', text: 'Load a profile to see its flatness and symmetry.' })])); body.appendChild(IMP().privacyNote()); return; }
      const r = qa.ownProfile(S.pos, S.dose); S.last = r; const tol = qa.tol('profile');
      const cbox = h('div', { id: 'qa-own-prof-chart' });
      const bf = S.base && isFinite(S.base.flat), out = [h('div', { class: 'readouts', id: 'qa-own-prof-out' }, BL.readout('Flatness', r.flat.toFixed(2), '%'), BL.readout('Symmetry', r.sym.toFixed(2), '%'), BL.readout('Field width at 50%', r.width.toFixed(1), 'mm'), BL.readout('Field centre in the scan', ui.mm(r.centreIn, 1), 'mm'))];
      if (bf) { const df = r.flat - S.base.flat, ds = r.sym - S.base.sym, okk = Math.abs(df) <= tol && Math.abs(ds) <= tol; out.push(h('p', { id: 'qa-own-prof-change', text: 'Change from your baseline: flatness ' + mm(df) + '%, symmetry ' + mm(ds) + '%.' }), verdictLine('qa-own-prof-verdict', ui.pass(okk, 'within ' + tol + '% of baseline', 'over ' + tol + '% of baseline'))); }
      else out.push(h('p', { class: 'small', id: 'qa-own-prof-nobase', text: 'The tolerance (' + tol + '% change from baseline, MPPG 8.b test D2) needs a baseline. Type the baseline flatness and symmetry below, or use this profile as the baseline and load the next one.' }));
      out.push(h('div', { class: 'qa-tools' }, ui.num('qa-own-prof-bf', 'Baseline flatness', S.base ? S.base.flat : 0, { step: 0.05, min: 0, max: 50, unit: '%', set: v => { S.base = { flat: v, sym: S.base ? S.base.sym : 0 }; render(); } }), ui.num('qa-own-prof-bs', 'Baseline symmetry', S.base ? S.base.sym : 0, { step: 0.05, min: 0, max: 50, unit: '%', set: v => { S.base = { sym: v, flat: S.base ? S.base.flat : 0 }; render(); } }), ui.btn('qa-own-prof-usebase', 'Use this profile as the baseline', () => { S.base = { flat: r.flat, sym: r.sym }; render(); }, 'small')));
      if (S.truth) out.push(h('p', { class: 'small', id: 'qa-own-prof-truth', text: 'Sample: a steering tilt of ' + (100 * S.truth.tilt).toFixed(1) + '% per 100 mm was put in; its symmetry over the central 80% is ' + (2 * S.truth.tilt * 0.4 * r.width / 100 * 100).toFixed(2) + '%.' }));
      out.push(cbox, assume('qa-own-prof-assume', 'The scan is across the whole field through the central axis. The profile is shifted so that the centre of its 50% edges is the central axis, and normalised to its value there. Flatness is 100 (max − min) ÷ (max + min) and symmetry is 100 × the largest difference between points equal distances either side of the axis ÷ the central value, both over the central 80% of the width at 50%. Other protocols define these differently, and a diode or chamber scan is not corrected here for detector size.'));
      body.appendChild(BL.card('Your result, against the tolerance', out));
      const ch = mkChart(cbox, { aspect: 0.55, maxH: 300 }), step = Math.max(1, Math.floor(r.pts.length / 300));
      ch.set({ x: { label: 'off-axis distance, mm', name: 'position', unit: 'mm' }, y: { label: 'dose, % of the central axis value', unit: '%', min: 0 }, series: [{ name: 'Your profile', color: '--s1', pts: r.pts.filter((p, i) => i % step === 0).map(p => [p[0], 100 * p[1] / r.cax]) }], label: 'Your measured profile', legendAlways: false, marks: [{ x: -r.width * 0.4, label: '80%' }, { x: r.width * 0.4 }] });
      body.appendChild(IMP().privacyNote());
    }

    // ---- gamma between two dose planes
    function gamma() {
      const S = st.gam;
      const load = which => res => {
        st.err = ''; if (res.kind !== 'dose') { st.err = 'Load a dose plane (DICOM RT Dose or a table).'; render(); return; }
        S[which] = res; S.sample = false; render();
      };
      const sampleF = () => { const s = qa.ownSampleGamma(); S.ref = s.ref; S.ev = s.ev; S.sample = true; render(); };
      const one = (which, label) => { const z = h('div', { id: 'qa-own-gamma-drop-' + which }); IMP().dropZone(z, { accept: ['dose'], hint: label, onData: load(which), onError: e => { st.err = e.message; render(); } });
        return h('div', { class: 'stack' }, h('b', { text: label }), z, h('div', { class: 'row' }, ui.btn('qa-own-gamma-open-' + which, 'Choose or paste', () => IMP().open({ accept: ['dose'], title: label, help: 'A DICOM RT Dose file, or a table of doses on a regular grid (a matrix with one row per grid row, or columns x, y and dose). For a table, give the grid spacing and the dose unit in the dialog.', onData: load(which) })), S[which] ? h('span', { class: 'small', id: 'qa-own-gamma-name-' + which, text: S[which].name + ': ' + S[which].nx + ' × ' + S[which].ny + (S[which].nz > 1 ? ' × ' + S[which].nz : '') + ', ' + S[which].spacing[0].toFixed(2) + ' × ' + S[which].spacing[1].toFixed(2) + ' mm' }) : null)); };
      body.appendChild(BL.card('Load the two dose planes', [h('div', { class: 'split even' }, one('ref', 'Reference (planned) dose'), one('ev', 'Evaluated (measured) dose')),
        h('div', { class: 'row' }, ui.btn('qa-own-gamma-sample', 'Try a sample with a known answer', sampleF, 'quiet'), ui.btn('qa-own-gamma-clear', 'Clear my data', () => { S.ref = null; S.ev = null; S.sample = false; st.err = ''; BL.toast('Your data was cleared.'); render(); }, 'quiet small')),
        st.err ? h('p', { class: 'small imp-err', id: 'qa-own-error', role: 'alert', text: st.err }) : null, IMP().privacyNote()]));
      const crit = h('div', { class: 'qa-tools' }, ui.num('qa-own-g-dd', 'Dose criterion', S.dd, { step: 0.5, min: 0.5, max: 10, unit: '%', set: v => { S.dd = v; render(); } }), ui.num('qa-own-g-dta', 'Distance criterion', S.dta, { step: 0.5, min: 0.5, max: 10, unit: 'mm', set: v => { S.dta = v; render(); } }), ui.num('qa-own-g-thr', 'Low-dose threshold', S.thr, { step: 5, min: 0, max: 80, unit: '%', set: v => { S.thr = v; render(); } }),
        BL.field('Dose difference as a share of', BL.seg('qa-own-g-norm', [['global', 'the maximum (global)'], ['local', 'the local dose']], S.local ? 'local' : 'global', v => { S.local = v === 'local'; render(); })));
      const sl = [];
      for (const w of ['ref', 'ev']) if (S[w] && S[w].nz > 1) { const k = w === 'ref' ? 'sliceRef' : 'sliceEv'; sl.push(ui.num('qa-own-g-' + w + '-slice', (w === 'ref' ? 'Reference' : 'Evaluated') + ' slice (0 to ' + (S[w].nz - 1) + ')', S[k] < 0 ? Math.floor(S[w].nz / 2) : S[k], { step: 1, min: 0, max: S[w].nz - 1, set: v => { S[k] = v; render(); } })); }
      body.appendChild(BL.card('Criteria', [crit, sl.length ? h('div', { class: 'qa-tools' }, sl) : null]));
      if (!S.ref || !S.ev) { body.appendChild(BL.card('Your result, against the tolerance', [h('p', { class: 'small dim', text: 'Load both planes to see the gamma analysis.' })])); return; }
      const G = qa.ownGamma(S.ref, S.ev, { dd: S.dd, dta: S.dta, thr: S.thr, local: S.local, sliceRef: S.sliceRef < 0 ? Math.floor(S.ref.nz / 2) : S.sliceRef, sliceEv: S.sliceEv < 0 ? Math.floor(S.ev.nz / 2) : S.sliceEv }); S.last = G;
      if (G.error) { body.appendChild(BL.card('Your result, against the tolerance', [h('p', { class: 'small imp-err', id: 'qa-own-gamma-error', text: G.error })])); return; }
      const tolG = qa.tol('gamma-pass'), actG = qa.tol('gamma-action'), pass = 100 * G.pass;
      const c1 = h('canvas', { class: 'qa-img', id: 'qa-own-g-ref', role: 'img', 'aria-label': 'Reference dose', width: 360, height: 300 }), c2 = h('canvas', { class: 'qa-img', id: 'qa-own-g-ev', role: 'img', 'aria-label': 'Evaluated dose', width: 360, height: 300 }), c3 = h('canvas', { class: 'qa-img', id: 'qa-own-g-map', role: 'img', 'aria-label': 'Gamma map', width: 360, height: 300 });
      const fig = (c, cap) => h('figure', { class: 'screen qa-fig' }, c, h('figcaption', { text: cap }));
      let mx = 0; for (let i = 0; i < G.ref.data.length; i++) if (G.ref.data[i] > mx) mx = G.ref.data[i];
      const gcol = v => { if (!(v === v)) return [20, 26, 38]; const t = Math.min(1, v), a = Math.min(1, Math.max(0, v - 1)); return v <= 1 ? [Math.round(30 + 60 * t), Math.round(80 + 110 * t), Math.round(170 + 60 * t)] : [Math.round(235 + 20 * a), Math.round(150 - 100 * a), Math.round(60 - 20 * a)]; };
      const sc = Math.max(1, Math.floor(360 / G.ref.w));
      body.appendChild(BL.card('Your result, against the tolerance', [h('div', { class: 'readouts', id: 'qa-own-g-out' }, BL.readout('Pass rate (γ ≤ 1)', isFinite(G.pass) ? pass.toFixed(1) : '–', '%'), BL.readout('Points compared', String(G.n)), BL.readout('Mean γ', isFinite(G.mean) ? G.mean.toFixed(2) : '–'), BL.readout('Pass level used here', String(tolG), '%')),
        verdictLine('qa-own-g-verdict', pass >= tolG ? ui.chip('good', 'passes at ' + tolG + '%') : pass >= actG ? ui.chip('warn', 'between ' + actG + '% and ' + tolG + '%: investigate') : ui.chip('bad', 'below ' + actG + '%')),
        h('p', { class: 'small', id: 'qa-own-g-grid', text: 'Compared on a ' + G.px.toFixed(2) + ' mm grid over the ' + G.overlap[0] + ' × ' + G.overlap[1] + ' points the two planes share' + (G.interpolated ? '; the evaluated dose was interpolated onto the reference grid (bilinear).' : '; the two grids were the same, so nothing was interpolated.') }),
        h('div', { class: 'qa-three' }, fig(c1, 'Reference'), fig(c2, 'Evaluated'), fig(c3, 'Gamma: blue passes, orange to red fails, dark is below the threshold')),
        assume('qa-own-g-assume', 'Both planes are in the same coordinates (DICOM planes by their image position; tables by the origin and spacing you gave) and the same dose unit (DICOM in Gy, tables as you said). The dose difference is a share of the highest reference dose (global) or of the local reference dose, the low-dose threshold is a share of the highest reference dose, and the search for the closest evaluated point is exact between samples (straight lines in the evaluated plane) up to γ = 2. Gamma is not corrected for detector size or noise. The pass levels are this program’s teaching values.')]));
      qa.draw(c1, G.ref, { lo: 0, hi: mx, scale: sc }); qa.draw(c2, G.ev, { lo: 0, hi: mx, scale: sc }); qa.draw(c3, { w: G.w, h: G.h, px: G.px, data: G.gamma }, { map: gcol, scale: sc });
    }
    drawTop(); render();
    return drop;
  }
  qa.tabs.own = ownTab;
  Object.assign(qa.presets, { own: ['own', ''], 'own-wl': ['own', 'wl'], 'own-star': ['own', 'star'], 'own-picket': ['own', 'picket'], 'own-output': ['own', 'output'], 'own-profile': ['own', 'profile'], 'own-gamma': ['own', 'gamma'] });
  BL.addPresets('qa', [{ id: 'own', title: 'Your own data: images, tables and dose planes' }]);
})();
