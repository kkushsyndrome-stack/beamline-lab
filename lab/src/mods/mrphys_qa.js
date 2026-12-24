/* MR physics lab, part 9: Quality assurance (src/mods/mrphys_qa.js).
   A simulated phantom modelled on the published description of the ACR large phantom, the accreditation-style tests run on it
   (and on a trainee's own phantom images), a table of results beside their criteria, and a seeded weekly record to read.
   Not affiliated with or endorsed by the ACR. Criteria come only from the notes file (research_notes/MR physics lab/published_mr_values.md,
   sections A and G); a quantity with no criterion there is shown without one.

   PURE FUNCTIONS, BL.mr.qa (all tested in tools/t_mrphys_p5.mjs; they run on simulated and imported images alike)
     An image is { data: Float32Array (row-major, row 0 at the top), nx, ny, dx, dy (mm) }. Positions are mm from the centre of the
     image, x to the right and y upwards. A region is { x0, x1, y0, y1 } or a circle { cx, cy, r }.
     CRITERIA, NOMINAL            the table of criteria (values, citation key, place in the document) the page shows.
     findPhantom(img, o)          { cx, cy, r, width, height, hi, thr }: the bright object (half of the 90th percentile).
     extent(img, angleDeg, o)     the length of the object along a line through its centre, half-level edges with sub-pixel steps.
     diameters(img, o), length(img, o)   four diameters (0, 90, 45, 135 degrees); the length along the vertical of a sagittal image.
     barLength(img, roi, axis)    the length of a bright bar at half height between its background and its plateau.
     rampThickness(top, bottom, o)   0.2 x top x bottom / (top + bottom) (slope 1 in 10): the tilt-corrected slice thickness.
     slicePosition(left, right)   { diff, displacement } (the bar difference is twice the displacement).
     piu(img, o)                  percent integral uniformity, a 200 cm2 circle, windows of 1 cm2, 100 (1 - (high - low) / (high + low)).
     ghostRatio(top, bottom, left, right, large), ghosting(img, o)   |(top + bottom) - (left + right)| / (2 large).
     resolution(img, o)           the hole arrays (1.1, 1.0, 0.9 mm): is each separable in both directions? the smallest that is.
     lowContrast(img, spokes, o)  the complete spokes of one slice, by a detection threshold on known positions (simulated only).
     snrSingle(img, o), snrDifference(a, b, o)   the single-image method (background SD / 0.655) and the two-image difference method.
     analyse(set, o) -> { raw, rows, regions }, rows(raw, ctx), grade*(...)   a whole set of images through the tests, with states.
   SIMULATION, BL.mr.qa.sim: defaults(), steps(P, kinds) (a generator, one stage per step), makeSet(P, kinds), slice(kind, P), ideal(P).
   WEEKLY RECORD, BL.mr.qa.weekly: generate(seed, o), analyse(record), changePoint(values, base), FAULTS.
   Parameters P: B0 (T), weighting 't1' | 't2', gscale (% gradient error), shade (% coil tilt), ghost (% N/2 ghost), thick (mm actual slice
   thickness), off (mm slice offset), snrPct (% of normal signal-to-noise), blur (mm FWHM), tilt (deg, a tilted slice), seed, N, fov (mm). */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt;
  const mr = BL.mr = BL.mr || {};
  const qa = mr.qa = mr.qa || {};
  const PI = Math.PI, SEC = 'mrphys', ACR = 'acrphantom2022', AAPM = 'aapm100';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const f1 = (x, d) => (isFinite(x) ? fmt.fix(x, d === undefined ? 1 : d) : '-');

  // ================================================================ criteria (notes file section A and G)
  qa.NOMINAL = { length: 148, diameter: 190, thickness: 5.0 };
  qa.CRITERIA = {
    geometric: { id: 'geometric', ref: ACR, where: 'Sec 1.3 to 1.4, Table 3, page 13', limitMm: 3.0, lengthMm: 148, diameterMm: 190,
      text: 'Fails if any measurement differs from 148 mm (length) or 190 mm (diameter) by more than 3.0 mm. No field dependence.' },
    resolution: { id: 'resolution', ref: ACR, where: 'Sec 2.2 to 2.4', holesMm: [1.1, 1.0, 0.9], inRow: 4, mustResolveMm: 1.0, pixelMm: 1.0,
      text: 'Four holes in a row (or column) must be separable. Must resolve 1.0 mm holes or smaller, right-left and top-bottom, with a pixel size of 1.0 mm. No field dependence.' },
    sliceThickness: { id: 'sliceThickness', ref: ACR, where: 'Sec 3.3 to 3.4, page 24', nominalMm: 5.0, shouldMm: 0.7, failMm: 1.0, factor: 0.2,
      text: 'Thickness = 0.2 x (top x bottom) / (top + bottom). Nominal 5.0 mm: should be 5.0 ± 0.7 mm; errors greater than ± 1.0 mm fail.' },
    slicePosition: { id: 'slicePosition', ref: ACR, where: 'Sec 4.3 to 4.4, page 27', shouldMm: 5, acceptableMm: 7, adviceMm: 4,
      text: 'The bar-length difference (twice the displacement) should be 5 mm or less; up to 7 mm is acceptable. The guidance advises 4 mm or less, because slice 11 affects the low-contrast score. It does not use the word fail here; this lab marks a difference above 7 mm as a fail in its own words.' },
    piu: { id: 'piu', ref: ACR, where: 'Sec 5.3 to 5.4, Table 4, pages 29 and 33', largeRoiCm2: 200, smallRoiCm2: 1,
      under3T: { shouldPct: 87.5, failPct: 85 }, at3T: { shouldPct: 82, failPct: 80 },
      text: 'PIU = 100 x (1 - (high - low) / (high + low)), a 200 cm² region and two 1 cm² regions on the lowest and highest signal. Under 3 T: should be 87.5 % or more, fails below 85 %. At 3 T: 82 % and 80 %.' },
    ghosting: { id: 'ghosting', ref: ACR, where: 'Sec 6.2 to 6.4, page 36', failAbove: 0.030, bgRoiCm2: 10, aspect: 4,
      text: 'Ghosting ratio = |(top + bottom) - (left + right)| / (2 x large-region mean). Fails if it exceeds 0.030 (3.0 %); the guidance calls this limit very generous. No field dependence.' },
    lowContrast: { id: 'lowContrast', ref: ACR, where: 'Sec 7.3 to 7.4, Table 5, page 40', spokesPerSlice: 10, slices: [8, 9, 10, 11],
      under15: { min: 7, expected: 9 }, mid: { t1: 30, t2: 25 }, at3: { t1: 37, t2: 37 },
      text: 'Count the complete spokes (10 per slice) on slices 8 to 11 and add them. Under 1.5 T: at least 7 (9 expected). 1.5 T to under 3 T: at least 30 on the ACR T1 series or 25 on the ACR T2 series. 3 T: at least 37 on either.' },
    snr: { id: 'snr', ref: AAPM, where: 'Eq 9 and the two-image subtraction method', singleFactor: 0.655, noLimit: true,
      text: 'There is no general acceptance limit for signal-to-noise: the values found at acceptance become the baseline.' },
    aapm: { id: 'aapm', ref: AAPM, where: 'acceptance testing, section G of the notes', distortionPct: 2, piuMinPct: 90, ghostingPct: 1,
      text: 'AAPM Report 100 acceptance targets: geometric distortion at most 2 % (below 2 % if the data go to treatment planning); PIU at least 90 % for a volume head coil at 2 T or below; ghosting ratio 1 % at acceptance with the ACR T1 protocol. These are stricter than the accreditation limits.' },
  };
  const C = qa.CRITERIA;
  const band = B0 => (B0 < 1.5 - 1e-9 ? 'under15' : B0 < 3 - 1e-9 ? 'mid' : 'at3');
  qa.band = band;

  // ================================================================ generic image helpers
  const mmX = (img, i) => (i + 0.5 - img.nx / 2) * img.dx, mmY = (img, j) => (img.ny / 2 - j - 0.5) * img.dy;
  function bil(img, x, y) {
    const nx = img.nx, ny = img.ny, d = img.data, fi = x / img.dx + nx / 2 - 0.5, fj = ny / 2 - 0.5 - y / img.dy;
    const i0 = Math.floor(fi), j0 = Math.floor(fj), a = fi - i0, b = fj - j0;
    const g = (i, j) => (i < 0 || j < 0 || i >= nx || j >= ny ? 0 : d[j * nx + i]);
    return (1 - a) * (1 - b) * g(i0, j0) + a * (1 - b) * g(i0 + 1, j0) + (1 - a) * b * g(i0, j0 + 1) + a * b * g(i0 + 1, j0 + 1);
  }
  qa.sample = bil;
  function percentile(img, f) {
    const n = img.data.length, step = Math.max(1, Math.floor(n / 20000)), s = [];
    for (let i = 0; i < n; i += step) s.push(img.data[i]);
    s.sort((a, b) => a - b);
    return s[Math.floor(f * (s.length - 1))];
  }
  // statistics of the pixels whose centre lies in a circle or a rectangle (mm from the image centre)
  function regionStats(img, reg) {
    const nx = img.nx, ny = img.ny, d = img.data;
    let i0 = 0, i1 = nx - 1, j0 = 0, j1 = ny - 1;
    if (reg.r !== undefined) { i0 = Math.max(0, Math.floor((reg.cx - reg.r) / img.dx + nx / 2 - 0.5)); i1 = Math.min(nx - 1, Math.ceil((reg.cx + reg.r) / img.dx + nx / 2 - 0.5)); j0 = Math.max(0, Math.floor(ny / 2 - 0.5 - (reg.cy + reg.r) / img.dy)); j1 = Math.min(ny - 1, Math.ceil(ny / 2 - 0.5 - (reg.cy - reg.r) / img.dy)); }
    else { i0 = Math.max(0, Math.floor(reg.x0 / img.dx + nx / 2 - 0.5)); i1 = Math.min(nx - 1, Math.ceil(reg.x1 / img.dx + nx / 2 - 0.5)); j0 = Math.max(0, Math.floor(ny / 2 - 0.5 - reg.y1 / img.dy)); j1 = Math.min(ny - 1, Math.ceil(ny / 2 - 0.5 - reg.y0 / img.dy)); }
    let n = 0, s = 0, s2 = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = mmX(img, i), y = mmY(img, j);
      const inside = reg.r !== undefined ? (x - reg.cx) * (x - reg.cx) + (y - reg.cy) * (y - reg.cy) <= reg.r * reg.r : x >= reg.x0 && x <= reg.x1 && y >= reg.y0 && y <= reg.y1;
      if (!inside) continue;
      const v = d[j * nx + i]; n++; s += v; s2 += v * v;
    }
    const mean = n ? s / n : NaN;
    return { n: n, mean: mean, sd: n > 1 ? Math.sqrt(Math.max(0, (s2 - n * mean * mean) / (n - 1))) : NaN };
  }
  qa.regionStats = regionStats;

  // ================================================================ the object, its centre and its size
  qa.findPhantom = function (img, o) {
    o = o || {};
    const nx = img.nx, ny = img.ny, d = img.data, hi = o.level || percentile(img, 0.9), thr = 0.5 * hi;
    const lab = new Int32Array(nx * ny), stack = [];
    let best = null, L = 0;
    for (let s0 = 0; s0 < nx * ny; s0++) {
      if (lab[s0] || d[s0] <= thr) continue;
      L++; lab[s0] = L; stack.push(s0);
      let n = 0, i0 = nx, i1 = -1, j0 = ny, j1 = -1;
      while (stack.length) {
        const q = stack.pop(), i = q % nx, j = (q - i) / nx; n++;
        if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j;
        if (i > 0 && !lab[q - 1] && d[q - 1] > thr) { lab[q - 1] = L; stack.push(q - 1); }
        if (i < nx - 1 && !lab[q + 1] && d[q + 1] > thr) { lab[q + 1] = L; stack.push(q + 1); }
        if (j > 0 && !lab[q - nx] && d[q - nx] > thr) { lab[q - nx] = L; stack.push(q - nx); }
        if (j < ny - 1 && !lab[q + nx] && d[q + nx] > thr) { lab[q + nx] = L; stack.push(q + nx); }
      }
      if (!best || n > best.n) best = { n: n, i0: i0, i1: i1, j0: j0, j1: j1 };
    }
    if (!best) return null;
    const width = (best.i1 - best.i0 + 1) * img.dx, height = (best.j1 - best.j0 + 1) * img.dy;
    return { cx: ((best.i0 + best.i1 + 1) / 2 - nx / 2) * img.dx, cy: (ny / 2 - (best.j0 + best.j1 + 1) / 2) * img.dy, width: width, height: height, r: (width + height) / 4, hi: hi, thr: thr, area: best.n };
  };
  function edgeDist(img, cx, cy, ux, uy, r0, r1, level) {
    const step = 0.1 * Math.min(img.dx, img.dy);
    let prev = bil(img, cx + ux * r0, cy + uy * r0);
    if (prev < level) return NaN;
    for (let r = r0 + step; r <= r1; r += step) {
      const v = bil(img, cx + ux * r, cy + uy * r);
      if (v < level) return r - step + step * (prev - level) / (prev - v);
      prev = v;
    }
    return NaN;
  }
  // the length of the object along a line through its centre at angleDeg (from the image x axis, anticlockwise): the outermost
  // half-level edge on each side, found from 0.7 of the expected half length outwards, so internal features are skipped.
  qa.extent = function (img, angleDeg, o) {
    o = o || {};
    const ph = o.phantom || qa.findPhantom(img), a = angleDeg * PI / 180, ux = Math.cos(a), uy = Math.sin(a);
    if (!ph) return { length: NaN };
    const cx = o.cx !== undefined ? o.cx : ph.cx, cy = o.cy !== undefined ? o.cy : ph.cy;
    const guess = o.guess || (Math.abs(ux) > 0.99 ? ph.width / 2 : Math.abs(uy) > 0.99 ? ph.height / 2 : ph.r);
    const plateau = o.plateau || plateauOf(img, cx, cy, 0.5 * guess, ph.thr);
    // two passes: a first estimate of each edge at half of the central plateau, then half of the plateau just inside that edge
    const side = (sx, sy) => {
      let e = edgeDist(img, cx, cy, sx, sy, 0.7 * guess, 1.4 * guess, 0.5 * plateau);
      if (!isFinite(e)) return { e: NaN, level: 0.5 * plateau };
      for (let pass = 0; pass < 2; pass++) {
        const v = []; for (let r = e - 9; r <= e - 3; r += 0.5) v.push(bil(img, cx + sx * r, cy + sy * r));
        v.sort((x, y) => x - y);
        const lv = 0.5 * v[Math.floor(0.5 * (v.length - 1))], e2 = edgeDist(img, cx, cy, sx, sy, 0.7 * guess, 1.4 * guess, lv);
        if (!isFinite(e2)) break; e = e2;
      }
      return { e: e };
    };
    const p = side(ux, uy).e, m = side(-ux, -uy).e;
    return { length: p + m, plus: p, minus: m, level: 0.5 * plateau, plateau: plateau, cx: cx, cy: cy };
  };
  function plateauOf(img, cx, cy, r, thr) {
    const v = [], step = Math.max(img.dx, img.dy);
    for (let y = -r; y <= r; y += step) for (let x = -r; x <= r; x += step) if (x * x + y * y <= r * r) { const q = bil(img, cx + x, cy + y); if (q > thr) v.push(q); }
    if (!v.length) return thr * 2;
    v.sort((a, b) => a - b);
    return v[Math.floor(0.5 * (v.length - 1))];
  }
  qa.diameters = function (img, o) {
    o = o || {};
    const ph = o.phantom || qa.findPhantom(img);
    if (!ph) return null;
    const out = { phantom: ph, values: {}, list: [] };
    for (const a of [0, 90, 45, 135]) { const e = qa.extent(img, a, Object.assign({}, o, { phantom: ph })); out.values['a' + a] = e.length; out.list.push(e.length); }
    const nom = o.nominal || qa.NOMINAL.diameter;
    out.devs = out.list.map(v => v - nom);
    out.maxAbsDev = Math.max.apply(null, out.devs.map(Math.abs));
    out.mean = out.list.reduce((s, v) => s + v, 0) / out.list.length;
    out.scale = out.mean / nom;
    return out;
  };
  qa.length = function (img, o) {
    o = o || {};
    const e = qa.extent(img, 90, o);
    return { length: e.length, dev: e.length - (o.nominal || qa.NOMINAL.length), cx: e.cx, cy: e.cy };
  };

  // ================================================================ slice thickness and slice position
  qa.barLength = function (img, roi, axis) {
    const horiz = axis !== 'y', a0 = horiz ? roi.x0 : roi.y0, a1 = horiz ? roi.x1 : roi.y1, c0 = horiz ? roi.y0 : roi.x0, c1 = horiz ? roi.y1 : roi.x1;
    const step = 0.25 * Math.min(img.dx, img.dy), n = Math.floor((a1 - a0) / step) + 1, prof = new Float64Array(n);
    const m = 5, lo = c0 + 0.2 * (c1 - c0), span = 0.6 * (c1 - c0);
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let k = 0; k < m; k++) { const c = lo + span * k / (m - 1), a = a0 + i * step; s += horiz ? bil(img, a, c) : bil(img, c, a); }
      prof[i] = s / m;
    }
    const e = Math.max(3, Math.floor(1.0 / step)), mean = (from, to) => { let s = 0; for (let i = from; i < to; i++) s += prof[i]; return s / (to - from); };
    const base = 0.5 * (mean(0, e) + mean(n - e, n)), sorted = Array.from(prof).sort((x, y) => x - y), plateau = sorted[Math.floor(0.9 * (n - 1))], level = 0.5 * (base + plateau);
    let s = NaN, t = NaN;
    for (let i = 1; i < n; i++) if (prof[i - 1] < level && prof[i] >= level) { s = a0 + (i - 1 + (level - prof[i - 1]) / (prof[i] - prof[i - 1])) * step; break; }
    for (let i = n - 1; i >= 1; i--) if (prof[i] < level && prof[i - 1] >= level) { t = a0 + (i - 1 + (prof[i - 1] - level) / (prof[i - 1] - prof[i])) * step; break; }
    let len = isFinite(s) && isFinite(t) ? t - s : NaN;
    if (isFinite(len) && len > 6 * step) {
      // the area under the profile, over the plateau of the bar: partial-volume ends and blur leave it unchanged
      let pl = 0, np = 0;
      for (let i = 0; i < n; i++) { const a = a0 + i * step; if (a >= s + 0.25 * len && a <= t - 0.25 * len) { pl += prof[i]; np++; } }
      if (np) { pl /= np; let area = 0; for (let i = 0; i < n; i++) area += prof[i] - base; if (pl - base > 0) len = area * step / (pl - base); }
    }
    return { length: len, start: s, end: t, level: level, plateau: plateau, base: base };
  };
  // thickness from the two crossed ramps (slope 1 in 10 each way): 2 slope top bottom / (top + bottom) = 0.2 top bottom / (top + bottom).
  // For a tilted slice the two lengths differ, and this form is still the thickness: 1/top + 1/bottom = 2 slope / thickness.
  qa.rampThickness = function (top, bottom, o) {
    const slope = (o && o.slope) || 0.1, t = 2 * slope * top * bottom / (top + bottom);
    return { thickness: t, tiltDeg: Math.atan(t * (1 / top - 1 / bottom) / 2) * 180 / PI, naive: slope * (top + bottom) / 2 };
  };
  qa.slicePosition = (left, right) => ({ signed: left - right, diff: Math.abs(left - right), displacement: (left - right) / 2 });

  // ================================================================ uniformity and ghosting
  qa.piu = function (img, o) {
    o = o || {};
    const ph = o.phantom || qa.findPhantom(img);
    if (!ph && o.cx === undefined) return null;
    const cx = o.cx !== undefined ? o.cx : ph.cx, cy = o.cy !== undefined ? o.cy : ph.cy;
    const areaCm2 = o.areaCm2 || C.piu.largeRoiCm2, R = Math.sqrt(areaCm2 * 100 / PI), kx = Math.max(1, Math.round(10 / img.dx)), ky = Math.max(1, Math.round(10 / img.dy));
    const nx = img.nx, ny = img.ny, W = nx + 1, I = new Float64Array(W * (ny + 1));
    for (let j = 0; j < ny; j++) { let rs = 0; for (let i = 0; i < nx; i++) { rs += img.data[j * nx + i]; I[(j + 1) * W + i + 1] = I[j * W + i + 1] + rs; } }
    let hi = -Infinity, lo = Infinity, hp = null, lp = null;
    for (let j = 0; j + ky <= ny; j++) for (let i = 0; i + kx <= nx; i++) {
      const xa = (i - nx / 2) * img.dx, xb = (i + kx - nx / 2) * img.dx, yb = (ny / 2 - j) * img.dy, ya = (ny / 2 - j - ky) * img.dy;
      const fx = Math.max(Math.abs(xa - cx), Math.abs(xb - cx)), fy = Math.max(Math.abs(ya - cy), Math.abs(yb - cy));
      if (fx * fx + fy * fy > R * R) continue;
      const v = (I[(j + ky) * W + i + kx] - I[j * W + i + kx] - I[(j + ky) * W + i] + I[j * W + i]) / (kx * ky);
      if (v > hi) { hi = v; hp = [(xa + xb) / 2, (ya + yb) / 2]; }
      if (v < lo) { lo = v; lp = [(xa + xb) / 2, (ya + yb) / 2]; }
    }
    if (!isFinite(hi)) return null;
    return { piu: 100 * (1 - (hi - lo) / (hi + lo)), high: hi, low: lo, highAt: hp, lowAt: lp, cx: cx, cy: cy, roiRadius: R, roiCm2: areaCm2, windowMm: [kx * img.dx, ky * img.dy], windowCm2: kx * img.dx * ky * img.dy / 100 };
  };
  qa.ghostRatio = (top, bottom, left, right, large) => Math.abs((top + bottom) - (left + right)) / (2 * large);
  // four background regions of about 10 cm2 (length : width 4 : 1) just outside the object, and the large region inside it
  qa.ghostRegions = function (img, ph, o) {
    o = o || {};
    const area = (o.bgCm2 || C.ghosting.bgRoiCm2) * 100, asp = C.ghosting.aspect, b = Math.sqrt(area / asp), a = asp * b, gap = o.gap === undefined ? 5 : o.gap, R = o.radius || ph.r;
    const cx = o.cx !== undefined ? o.cx : ph.cx, cy = o.cy !== undefined ? o.cy : ph.cy, hx = img.nx * img.dx / 2, hy = img.ny * img.dy / 2;
    const d = R + gap + b / 2;
    const place = (x, y, w, hh) => { const xx = clamp(x, -hx + w / 2, hx - w / 2), yy = clamp(y, -hy + hh / 2, hy - hh / 2); return { x0: xx - w / 2, x1: xx + w / 2, y0: yy - hh / 2, y1: yy + hh / 2, clipped: xx !== x || yy !== y }; };
    return { top: place(cx, cy + d, a, b), bottom: place(cx, cy - d, a, b), left: place(cx - d, cy, b, a), right: place(cx + d, cy, b, a) };
  };
  qa.ghosting = function (img, o) {
    o = o || {};
    const ph = o.phantom || qa.findPhantom(img);
    if (!ph) return null;
    const cx = o.cx !== undefined ? o.cx : ph.cx, cy = o.cy !== undefined ? o.cy : ph.cy;
    const reg = qa.ghostRegions(img, ph, o), R = Math.sqrt((o.areaCm2 || C.piu.largeRoiCm2) * 100 / PI);
    const large = regionStats(img, { cx: cx, cy: cy, r: R }).mean;
    const m = {}; for (const k of ['top', 'bottom', 'left', 'right']) m[k] = regionStats(img, reg[k]).mean;
    const ratio = qa.ghostRatio(m.top, m.bottom, m.left, m.right, large);
    return { ratio: ratio, percent: 100 * ratio, large: large, means: m, regions: reg, clipped: ['top', 'bottom', 'left', 'right'].some(k => reg[k].clipped) };
  };

  // ================================================================ high-contrast resolution
  qa.LAYOUT = {
    ramps: { cy: 45, topY: 49, botY: 41, bar: 3, insertW: 100, insertH: 16, roiHalfW: 46 },
    res: { cy: -55, xs: [-22, 0, 22], sizes: [1.1, 1.0, 0.9], insertW: 70, insertH: 14 },
    bars: { halfX: 8, w: 4, L0: 30, insertW: 28, insertH: 50 },
    lc: { radii: [34, 46, 58], dMax: 7.5, dMin: 1.5, contrast: [0.02, 0.03, 0.04, 0.055], k: 4 },
    markers: [[45, 0], [-45, 0], [0, 45], [0, -45]],
  };
  const MOD_MIN = 0.2;                     // peak-to-valley dip, as a fraction of the liquid signal, that counts as separable (this lab's rule)
  function modulation(img, cx, cy, size, axis, ref) {
    // The profile through the four holes, averaged over the four rows of the array. A peak is the largest value within 0.6 pixel of
    // where a hole should be and a valley the smallest within 0.6 pixel of the midpoint between two holes, as a reader scans for them.
    const pitch = 2 * size, px = Math.min(img.dx, img.dy), win = 0.6 * px;
    let best = -Infinity, at = [0, 0];
    for (let sa = -1; sa <= 1.0001; sa += 0.25) for (let sc = -1; sc <= 1.0001; sc += 0.5) {
      const prof = t => { let q = 0; for (let m = 0; m < 4; m++) { const across = (m - 1.5) * pitch + sc * px; q += axis === 'x' ? bil(img, cx + t, cy + across) : bil(img, cx + across, cy + t); } return q / 4; };
      const ext = (t0, up) => { let e = up ? -Infinity : Infinity; for (let u = -win; u <= win + 1e-9; u += 0.125 * px) { const v = prof(t0 + u); e = up ? Math.max(e, v) : Math.min(e, v); } return e; };
      const pk = [], vl = [];
      for (let k = 0; k < 4; k++) { const t0 = (k - 1.5) * pitch + sa * px; pk.push(ext(t0, true)); if (k < 3) vl.push(ext(t0 + pitch / 2, false)); }
      let mn = Infinity;
      for (let k = 0; k < 3; k++) mn = Math.min(mn, (Math.min(pk[k], pk[k + 1]) - vl[k]) / ref);
      if (mn > best) { best = mn; at = [sa, sc]; }
    }
    return { modulation: best, shiftPx: at };
  }
  qa.resolution = function (img, o) {
    o = o || {};
    const ph = o.phantom || qa.findPhantom(img), cx0 = (o.cx !== undefined ? o.cx : ph.cx) + ((o.offset && o.offset.x) || 0), cy0 = (o.cy !== undefined ? o.cy : ph.cy) + ((o.offset && o.offset.y) || 0);
    const L = C.resolution, lay = qa.LAYOUT.res, ref = o.ref || ph.hi, arrays = [], sc = o.scale || 1;
    L.holesMm.forEach((s0, k) => {
      const s = s0 * sc, cx = cx0 + sc * lay.xs[k], cy = cy0 + sc * lay.cy, px = Math.max(img.dx, img.dy);
      const mx = modulation(img, cx, cy, s, 'x', ref), my = modulation(img, cx, cy, s, 'y', ref), belowPixel = s0 < 0.99 * px;
      arrays.push({ sizeMm: s0, cx: cx, cy: cy, belowPixel: belowPixel, x: { modulation: mx.modulation, resolved: !belowPixel && mx.modulation >= MOD_MIN }, y: { modulation: my.modulation, resolved: !belowPixel && my.modulation >= MOD_MIN } });
    });
    let best = null;                          // the smallest array whose holes are separable in both directions
    for (const a of arrays) if (a.x.resolved && a.y.resolved && (best === null || a.sizeMm < best)) best = a.sizeMm;
    return { arrays: arrays, bestMm: best, passes: best !== null && best <= L.mustResolveMm + 1e-9, minModulation: MOD_MIN };
  };

  // ================================================================ low-contrast detectability (simulated only)
  qa.spokeLayout = function (cx, cy, scale) {
    const lc = qa.LAYOUT.lc, spokes = [], sc = scale || 1;
    for (let k = 0; k < 10; k++) {
      const d = sc * lc.dMax * Math.pow(lc.dMin / lc.dMax, k / 9), th = (k + 0.5) * 36 * PI / 180, discs = [];
      for (const r of lc.radii) discs.push({ cx: cx + sc * r * Math.cos(th), cy: cy + sc * r * Math.sin(th), d: d });
      spokes.push({ index: k + 1, d: d, discs: discs });
    }
    return spokes;
  };
  function discWeights(img, cx, cy, rIn, rOut, rInner) {
    // coverage-weighted pixels in the disc of radius rIn (rInner = 0), or the ring between rInner and rOut
    const res = { w: 0, w2: 0, s: 0 }, d = img.data, ss = 3;
    const R = rOut || rIn, i0 = Math.max(0, Math.floor((cx - R) / img.dx + img.nx / 2 - 1)), i1 = Math.min(img.nx - 1, Math.ceil((cx + R) / img.dx + img.nx / 2)), j0 = Math.max(0, Math.floor(img.ny / 2 - (cy + R) / img.dy - 1)), j1 = Math.min(img.ny - 1, Math.ceil(img.ny / 2 - (cy - R) / img.dy));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      let c = 0;
      for (let b = 0; b < ss; b++) for (let a = 0; a < ss; a++) {
        const x = (i + (a + 0.5) / ss - img.nx / 2) * img.dx - cx, y = (img.ny / 2 - j - (b + 0.5) / ss) * img.dy - cy, r = Math.hypot(x, y);
        if (rOut ? r >= rInner && r < rOut : r < rIn) c++;
      }
      if (!c) continue;
      const w = c / (ss * ss); res.w += w; res.w2 += w * w; res.s += w * d[j * img.nx + i];
    }
    res.mean = res.w ? res.s / res.w : NaN; res.nEff = res.w2 ? res.w * res.w / res.w2 : 0;
    return res;
  }
  qa.lowContrast = function (img, spokes, o) {
    o = o || {};
    const k = o.k || qa.LAYOUT.lc.k, sigma = o.sigma, out = [];
    let complete = 0;
    for (const sp of spokes) {
      const det = sp.discs.map(ds => {
        const rIn = ds.d / 2 + Math.max(1.0 * img.dx, 0.5), rOut = rIn + Math.max(1.5 * img.dx, 0.4 * ds.d);
        const disc = discWeights(img, ds.cx, ds.cy, ds.d / 2), ring = discWeights(img, ds.cx, ds.cy, 0, rOut, rIn);
        if (!(disc.nEff > 0) || !(ring.nEff > 0)) return { detected: false, z: 0 };
        const se = sigma * Math.sqrt(1 / disc.nEff + 1 / ring.nEff), z = Math.abs(ring.mean - disc.mean) / se;
        return { detected: z >= k, z: z, contrast: (ring.mean - disc.mean) / ring.mean };
      });
      const ok = det.every(x => x.detected); if (ok) complete++;
      out.push({ index: sp.index, d: sp.d, detected: det, complete: ok });
    }
    return { spokes: out, complete: complete, k: k };
  };

  // ================================================================ signal-to-noise
  qa.cornerPatches = function (img) {
    const s = Math.min(20, 0.15 * Math.min(img.nx * img.dx, img.ny * img.dy)), hx = img.nx * img.dx / 2, hy = img.ny * img.dy / 2, m = 2;
    return [{ x0: -hx + m, x1: -hx + m + s, y0: hy - m - s, y1: hy - m }, { x0: hx - m - s, x1: hx - m, y0: hy - m - s, y1: hy - m }, { x0: -hx + m, x1: -hx + m + s, y0: -hy + m, y1: -hy + m + s }, { x0: hx - m - s, x1: hx - m, y0: -hy + m, y1: -hy + m + s }];
  };
  qa.snrRoi = (ph, o) => ({ cx: o && o.cx !== undefined ? o.cx : ph.cx, cy: o && o.cy !== undefined ? o.cy : ph.cy, r: Math.sqrt(0.75) * ((o && o.radius) || ph.r) });
  qa.snrSingle = function (img, o) {
    o = o || {};
    const ph = o.phantom || qa.findPhantom(img);
    if (!ph) return null;
    const roi = qa.snrRoi(ph, o), sig = regionStats(img, roi), patches = qa.cornerPatches(img);
    let n = 0, s = 0, s2 = 0;
    for (const p of patches) { const t = regionStats(img, p); n += t.n; s += t.n * t.mean; s2 += (t.n - 1) * t.sd * t.sd + t.n * t.mean * t.mean; }
    const mean = s / n, sd = Math.sqrt(Math.max(0, (s2 - n * mean * mean) / (n - 1))), f = C.snr.singleFactor;
    return { signal: sig.mean, bgMean: mean, bgSd: sd, sigma: sd / f, snr: sig.mean * f / sd, roi: roi, patches: patches };
  };
  qa.snrDifference = function (a, b, o) {
    o = o || {};
    const ph = o.phantom || qa.findPhantom(a);
    if (!ph || a.nx !== b.nx || a.ny !== b.ny) return null;
    const roi = qa.snrRoi(ph, o), d = { data: new Float32Array(a.data.length), nx: a.nx, ny: a.ny, dx: a.dx, dy: a.dy }, m = { data: new Float32Array(a.data.length), nx: a.nx, ny: a.ny, dx: a.dx, dy: a.dy };
    for (let i = 0; i < d.data.length; i++) { d.data[i] = a.data[i] - b.data[i]; m.data[i] = 0.5 * (a.data[i] + b.data[i]); }
    const sig = regionStats(m, roi), df = regionStats(d, roi);
    return { signal: sig.mean, sdDiff: df.sd, sigma: df.sd / Math.SQRT2, snr: Math.SQRT2 * sig.mean / df.sd, roi: roi };
  };

  // ================================================================ grading (pass, marginal, fail; none where there is no criterion)
  qa.gradeGeometric = dev => ({ state: Math.abs(dev) <= C.geometric.limitMm + 1e-9 ? 'pass' : 'fail' });
  qa.gradeThickness = t => { const e = Math.abs(t - C.sliceThickness.nominalMm); return { state: e <= C.sliceThickness.shouldMm + 1e-9 ? 'pass' : e <= C.sliceThickness.failMm + 1e-9 ? 'marginal' : 'fail' }; };
  qa.gradePosition = diff => { const d = Math.abs(diff), c = C.slicePosition; return { state: d <= c.shouldMm + 1e-9 ? 'pass' : d <= c.acceptableMm + 1e-9 ? 'marginal' : 'fail', aboveAdvice: d > c.adviceMm }; };
  qa.gradePiu = (v, B0) => { const c = B0 >= 3 - 1e-9 ? C.piu.at3T : C.piu.under3T; return { state: v >= c.shouldPct ? 'pass' : v >= c.failPct ? 'marginal' : 'fail', c: c }; };
  qa.gradeGhost = ratio => ({ state: ratio <= C.ghosting.failAbove + 1e-9 ? 'pass' : 'fail' });
  qa.gradeLowContrast = (count, B0, weighting) => {
    const b = band(B0), c = C.lowContrast;
    if (b === 'under15') return { state: count >= c.under15.expected ? 'pass' : count >= c.under15.min ? 'marginal' : 'fail', need: c.under15.min, expected: c.under15.expected };
    const need = b === 'mid' ? c.mid[weighting === 't2' ? 't2' : 't1'] : c.at3[weighting === 't2' ? 't2' : 't1'];
    return { state: count >= need ? 'pass' : 'fail', need: need };
  };
  const WORD = { pass: 'Pass', marginal: 'Marginal', fail: 'Fail', none: 'No criterion', missing: 'Not measured' };
  qa.STATE_WORD = WORD;
  qa.uiState = s => ({ pass: 'good', marginal: 'warn', fail: 'bad' }[s] || '');

  // ================================================================ the whole set of tests on a set of images
  // set = { images: { sag, s1, s5, uni, uni2, lc8, lc9, lc10, lc11 }, B0, weighting, sim: true for a simulated set }
  qa.analyse = function (set, o) {
    o = o || {};
    const im = set.images || {}, raw = {}, regions = {}, ov = o.centre || null, off = o.offset || { x: 0, y: 0 };
    const phOf = k => {
      if (!im[k]) return null;
      const ph = qa.findPhantom(im[k]);
      if (ph && ov) { if (ov.cx !== undefined && ov.cx !== null) ph.cx = ov.cx; if (ov.cy !== undefined && ov.cy !== null) ph.cy = ov.cy; if (ov.r) { ph.r = ov.r; ph.width = ph.height = 2 * ov.r; } }
      return ph;
    };
    const L = qa.LAYOUT, add = (k, shape) => (regions[k] = regions[k] || []).push(shape);
    const scaleOf = ph => { const w = 0.5 * (ph.width + ph.height) / qa.NOMINAL.diameter; return isFinite(w) && w > 0.85 && w < 1.15 ? w : 1; };   // the layout follows the size of the phantom found
    if (im.sag) {
      const ph = phOf('sag');
      if (ph) { raw.length = qa.length(im.sag, { phantom: ph }); add('sag', { type: 'line', x0: ph.cx, y0: ph.cy - raw.length.length / 2, x1: ph.cx, y1: ph.cy + raw.length.length / 2, label: 'Length' }); }
    }
    if (im.s5) {
      const ph = phOf('s5');
      if (ph) { raw.diam = qa.diameters(im.s5, { phantom: ph }); for (const a of [0, 90, 45, 135]) { const e = qa.extent(im.s5, a, { phantom: ph }), r = a * PI / 180; add('s5', { type: 'line', x0: ph.cx - e.minus * Math.cos(r), y0: ph.cy - e.minus * Math.sin(r), x1: ph.cx + e.plus * Math.cos(r), y1: ph.cy + e.plus * Math.sin(r) }); } }
    }
    const barsOn = k => {
      const ph = phOf(k); if (!ph) return null;
      const b = L.bars, sc = scaleOf(ph), cx = ph.cx + off.x, cy = ph.cy + off.y, hx = sc * b.halfX;
      const left = { x0: cx - hx - 3, x1: cx - hx + 3, y0: cy - 24 * sc, y1: cy + 24 * sc }, right = { x0: cx + hx - 3, x1: cx + hx + 3, y0: cy - 24 * sc, y1: cy + 24 * sc };
      const a = qa.barLength(im[k], left, 'y'), c = qa.barLength(im[k], right, 'y'), p = qa.slicePosition(a.length, c.length);
      add(k, { type: 'rect', x0: left.x0, x1: left.x1, y0: left.y0, y1: left.y1, label: 'Bar' }); add(k, { type: 'rect', x0: right.x0, x1: right.x1, y0: right.y0, y1: right.y1 });
      return { left: a.length, right: c.length, signed: p.signed, diff: p.diff, displacement: p.displacement };
    };
    if (im.s1) {
      const ph = phOf('s1');
      if (ph) {
        const r = L.ramps, sc = scaleOf(ph), cx = ph.cx + off.x, cy = ph.cy + off.y, hw = r.roiHalfW * sc;
        const top = { x0: cx - hw, x1: cx + hw, y0: cy + sc * r.topY - 2.5, y1: cy + sc * r.topY + 2.5 }, bot = { x0: cx - hw, x1: cx + hw, y0: cy + sc * r.botY - 2.5, y1: cy + sc * r.botY + 2.5 };
        const a = qa.barLength(im.s1, top, 'x'), b = qa.barLength(im.s1, bot, 'x'), t = qa.rampThickness(a.length, b.length);
        raw.thick = { top: a.length, bottom: b.length, thickness: t.thickness, tiltDeg: t.tiltDeg, naive: t.naive };
        add('s1', { type: 'rect', x0: top.x0, x1: top.x1, y0: top.y0, y1: top.y1, label: 'Ramps' }); add('s1', { type: 'rect', x0: bot.x0, x1: bot.x1, y0: bot.y0, y1: bot.y1 });
        raw.pos1 = barsOn('s1');
        raw.res = qa.resolution(im.s1, { phantom: ph, offset: off, scale: scaleOf(ph) });
        for (const a2 of raw.res.arrays) add('s1', { type: 'rect', x0: a2.cx - 4.5, x1: a2.cx + 4.5, y0: a2.cy - 4.5, y1: a2.cy + 4.5, label: a2.sizeMm.toFixed(1) });
      }
    }
    const k11 = im.lc11 ? 'lc11' : im.s11 ? 's11' : null;
    if (k11) raw.pos11 = barsOn(k11);
    if (im.uni) {
      const ph = phOf('uni');
      if (ph) {
        raw.piu = qa.piu(im.uni, { phantom: ph, cx: ph.cx, cy: ph.cy });
        raw.ghost = qa.ghosting(im.uni, { phantom: ph });
        raw.snr1 = qa.snrSingle(im.uni, { phantom: ph });
        if (raw.piu) { add('uni', { type: 'circle', cx: raw.piu.cx, cy: raw.piu.cy, r: raw.piu.roiRadius, label: '200 cm²' }); const w = raw.piu.windowMm; add('uni', { type: 'rect', x0: raw.piu.highAt[0] - w[0] / 2, x1: raw.piu.highAt[0] + w[0] / 2, y0: raw.piu.highAt[1] - w[1] / 2, y1: raw.piu.highAt[1] + w[1] / 2, label: 'High' }); add('uni', { type: 'rect', x0: raw.piu.lowAt[0] - w[0] / 2, x1: raw.piu.lowAt[0] + w[0] / 2, y0: raw.piu.lowAt[1] - w[1] / 2, y1: raw.piu.lowAt[1] + w[1] / 2, label: 'Low' }); }
        if (raw.ghost) for (const k of ['top', 'bottom', 'left', 'right']) { const g = raw.ghost.regions[k]; add('uni', { type: 'rect', x0: g.x0, x1: g.x1, y0: g.y0, y1: g.y1, label: k === 'top' ? 'Ghost' : '' }); }
        if (raw.snr1) { add('uni', { type: 'circle', cx: raw.snr1.roi.cx, cy: raw.snr1.roi.cy, r: raw.snr1.roi.r, label: 'Signal', low: true }); for (const p of raw.snr1.patches) add('uni', { type: 'rect', x0: p.x0, x1: p.x1, y0: p.y0, y1: p.y1, label: '' }); }
        if (im.uni2) raw.snr2 = qa.snrDifference(im.uni, im.uni2, { phantom: ph });
      }
    }
    if (set.sim && im.lc8 && im.lc9 && im.lc10 && im.lc11) {
      const per = [], spokesAll = [];
      for (const k of ['lc8', 'lc9', 'lc10', 'lc11']) {
        const ph = phOf(k), sig = qa.snrSingle(im[k], { phantom: ph }), scale = 0.5 * (qa.extent(im[k], 0, { phantom: ph }).length + qa.extent(im[k], 90, { phantom: ph }).length) / qa.NOMINAL.diameter;
        const sp = qa.spokeLayout(ph.cx, ph.cy, isFinite(scale) && scale > 0.8 && scale < 1.2 ? scale : 1), r = qa.lowContrast(im[k], sp, { sigma: sig.sigma });
        per.push(r.complete); spokesAll.push(r);
        for (const s of sp) for (const d of s.discs) add(k, { type: 'circle', cx: d.cx, cy: d.cy, r: d.d / 2 + 0.8, label: '' });
      }
      raw.lc = { count: per.reduce((a, b) => a + b, 0), perSlice: per, detail: spokesAll, max: 40 };
    }
    return { raw: raw, regions: regions, rows: qa.rows(raw, { B0: set.B0 || 1.5, weighting: set.weighting || 't1' }) };
  };

  // the table of results: one row per test, with the measured value, the criterion in words, the citation and the state
  qa.rows = function (raw, ctx) {
    const B0 = ctx.B0, W = ctx.weighting, out = [];
    const row = (id, test, o) => out.push(Object.assign({ id: id, test: test, value: null, display: '', criterion: '', ref: ACR, where: '', state: 'missing', word: WORD.missing, note: '' }, o, { word: WORD[o.state || 'missing'] }));
    const sign = v => (Math.abs(v) < 0.05 ? '' : v >= 0 ? '+' : '−') + f1(Math.abs(v), 1);
    if (raw.length) { const d = raw.length.dev, g = qa.gradeGeometric(d); row('length', 'Geometric accuracy: length (sagittal localiser)', { value: raw.length.length, display: f1(raw.length.length, 1) + ' mm (' + sign(d) + ' mm)', criterion: '148 mm ± 3.0 mm', where: C.geometric.where, state: g.state }); }
    else row('length', 'Geometric accuracy: length (sagittal localiser)', { criterion: '148 mm ± 3.0 mm', where: C.geometric.where, note: 'Needs a sagittal localiser image.' });
    if (raw.diam) { const g = qa.gradeGeometric(raw.diam.maxAbsDev), worst = raw.diam.devs.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0); row('diameter', 'Geometric accuracy: diameter (slice 5)', { value: raw.diam.mean, display: raw.diam.list.map(v => f1(v, 1)).join(' / ') + ' mm (worst ' + sign(worst) + ')', criterion: '190 mm ± 3.0 mm', where: C.geometric.where, state: g.state }); }
    else row('diameter', 'Geometric accuracy: diameter (slice 5)', { criterion: '190 mm ± 3.0 mm', where: C.geometric.where, note: 'Needs a slice 5 image.' });
    if (raw.thick) { const t = raw.thick.thickness, g = qa.gradeThickness(t); row('thickness', 'Slice thickness (slice 1)', { value: t, display: f1(t, 2) + ' mm (ramps ' + f1(raw.thick.top, 1) + ' and ' + f1(raw.thick.bottom, 1) + ' mm)', criterion: '5.0 ± 0.7 mm should; beyond ± 1.0 mm fails', where: C.sliceThickness.where, state: g.state }); }
    else row('thickness', 'Slice thickness (slice 1)', { criterion: '5.0 ± 0.7 mm should; beyond ± 1.0 mm fails', where: C.sliceThickness.where, note: 'Needs a slice 1 image.' });
    for (const [id, key, name] of [['pos1', 'pos1', 'Slice position (slice 1)'], ['pos11', 'pos11', 'Slice position (slice 11)']]) {
      const r = raw[key], crit = '5 mm or less should; up to 7 mm acceptable (4 mm or less advised)';
      if (r) { const g = qa.gradePosition(r.diff); row(id, name, { value: r.diff, display: f1(r.diff, 1) + ' mm difference (displacement ' + sign(r.displacement) + ' mm)', criterion: crit, where: C.slicePosition.where, state: g.state, note: g.state === 'pass' && g.aboveAdvice ? 'Above the 4 mm the guidance advises.' : '' }); }
      else row(id, name, { criterion: crit, where: C.slicePosition.where, note: 'Needs a ' + (key === 'pos1' ? 'slice 1' : 'slice 11') + ' image.' });
    }
    const pc = B0 >= 3 - 1e-9 ? C.piu.at3T : C.piu.under3T, pcrit = 'At least ' + pc.shouldPct + ' % should; below ' + pc.failPct + ' % fails (' + (B0 >= 3 - 1e-9 ? 'at 3 T' : 'under 3 T') + ')';
    if (raw.piu) { const g = qa.gradePiu(raw.piu.piu, B0); row('piu', 'Percent integral uniformity', { value: raw.piu.piu, display: f1(raw.piu.piu, 1) + ' %', criterion: pcrit, where: C.piu.where, state: g.state }); }
    else row('piu', 'Percent integral uniformity', { criterion: pcrit, where: C.piu.where, note: 'Needs a uniform-section image.' });
    if (raw.ghost) { const g = qa.gradeGhost(raw.ghost.ratio); row('ghost', 'Percent signal ghosting', { value: raw.ghost.percent, display: f1(raw.ghost.percent, 2) + ' % (ratio ' + fmt.fix(raw.ghost.ratio, 4) + ')', criterion: 'Fails if the ratio exceeds 0.030 (3.0 %)', where: C.ghosting.where, state: g.state }); }
    else row('ghost', 'Percent signal ghosting', { criterion: 'Fails if the ratio exceeds 0.030 (3.0 %)', where: C.ghosting.where, note: 'Needs a uniform-section image.' });
    if (raw.res) { const r = raw.res; row('res', 'High-contrast resolution (slice 1)', { value: r.bestMm === null ? NaN : r.bestMm, display: r.bestMm === null ? 'No array resolved in both directions' : 'Smallest resolved in both directions: ' + f1(r.bestMm, 1) + ' mm', criterion: 'Must resolve 1.0 mm holes or smaller, right-left and top-bottom', where: C.resolution.where, state: r.passes ? 'pass' : 'fail' }); }
    else row('res', 'High-contrast resolution (slice 1)', { criterion: 'Must resolve 1.0 mm holes or smaller, right-left and top-bottom', where: C.resolution.where, note: 'Needs a slice 1 image.' });
    const lcb = band(B0), lcrit = lcb === 'under15' ? 'At least 7 of 40 (9 expected), under 1.5 T' : lcb === 'mid' ? 'At least ' + C.lowContrast.mid[W === 't2' ? 't2' : 't1'] + ' of 40 (' + (W === 't2' ? 'T2' : 'T1') + '-weighted, 1.5 T to under 3 T)' : 'At least 37 of 40 (3 T)';
    if (raw.lc) { const g = qa.gradeLowContrast(raw.lc.count, B0, W); row('lc', 'Low-contrast detectability (slices 8 to 11)', { value: raw.lc.count, display: raw.lc.count + ' of 40 complete spokes (' + raw.lc.perSlice.join(' + ') + ')', criterion: lcrit, where: C.lowContrast.where, state: g.state }); }
    else row('lc', 'Low-contrast detectability (slices 8 to 11)', { criterion: lcrit, where: C.lowContrast.where, note: 'Simulated phantom only: it needs the known positions of the spokes.' });
    if (raw.snr1) row('snr1', 'Signal-to-noise, single image', { value: raw.snr1.snr, display: f1(raw.snr1.snr, 1) + ' (background SD ' + f1(raw.snr1.bgSd, 2) + ' / 0.655)', criterion: 'No limit: the acceptance value becomes the baseline', ref: AAPM, where: 'Eq 9', state: 'none' });
    else row('snr1', 'Signal-to-noise, single image', { criterion: 'No limit: the acceptance value becomes the baseline', ref: AAPM, where: 'Eq 9', note: 'Needs a uniform-section image.' });
    if (raw.snr2) row('snr2', 'Signal-to-noise, two-image difference', { value: raw.snr2.snr, display: f1(raw.snr2.snr, 1) + ' (√2 x mean / SD of the difference)', criterion: 'No limit: the acceptance value becomes the baseline', ref: AAPM, where: 'Two-image subtraction method', state: 'none' });
    else row('snr2', 'Signal-to-noise, two-image difference', { criterion: 'No limit: the acceptance value becomes the baseline', ref: AAPM, where: 'Two-image subtraction method', note: 'Needs a repeat of the uniform-section image.' });
    return out;
  };
  // AAPM Report 100 acceptance targets, kept apart from the accreditation limits
  qa.aapmRows = function (raw, ctx) {
    const A = C.aapm, out = [];
    const dist = raw.diam ? 100 * raw.diam.maxAbsDev / qa.NOMINAL.diameter : raw.length ? 100 * Math.abs(raw.length.dev) / qa.NOMINAL.length : NaN;
    out.push({ id: 'distortion', test: 'Geometric distortion', target: 'At most 2 % in absolute value', value: dist, display: isFinite(dist) ? f1(dist, 2) + ' %' : '-', met: isFinite(dist) ? dist <= A.distortionPct : null });
    out.push({ id: 'piu', test: 'Uniformity', target: 'At least 90 % (volume head coil, 2 T or below)', value: raw.piu ? raw.piu.piu : NaN, display: raw.piu ? f1(raw.piu.piu, 1) + ' %' : '-', met: raw.piu ? (ctx.B0 > 2 ? null : raw.piu.piu >= A.piuMinPct) : null, note: ctx.B0 > 2 ? 'The report expects lower values above 2 T with water phantoms.' : '' });
    out.push({ id: 'ghost', test: 'Ghosting ratio', target: '1 % at acceptance (ACR T1 protocol)', value: raw.ghost ? raw.ghost.percent : NaN, display: raw.ghost ? f1(raw.ghost.percent, 2) + ' %' : '-', met: raw.ghost ? raw.ghost.percent <= A.ghostingPct : null });
    out.push({ id: 'snr', test: 'Signal-to-noise', target: 'No general limit', value: raw.snr1 ? raw.snr1.snr : NaN, display: raw.snr1 ? f1(raw.snr1.snr, 1) : '-', met: null });
    return out;
  };

  // ================================================================ the simulated phantom and its faults
  const sim = qa.sim = {};
  sim.KINDS = ['sag', 's1', 's5', 'uni', 'uni2', 'lc8', 'lc9', 'lc10', 'lc11'];
  sim.LABEL = { sag: 'Sagittal localiser', s1: 'Slice 1 (ramps, bars, resolution)', s5: 'Slice 5 (geometry)', uni: 'Uniform section', uni2: 'Uniform section, repeat', lc8: 'Slice 8 (low contrast)', lc9: 'Slice 9 (low contrast)', lc10: 'Slice 10 (low contrast)', lc11: 'Slice 11 (low contrast and bars)' };
  sim.defaults = function (B0) { return { B0: B0 || 1.5, weighting: 't1', gscale: 0, shade: 0, ghost: 0, thick: 5.0, off: 0, snrPct: 100, blur: 0, tilt: 0, seed: 20261207, N: 256, fov: 250, noise: true }; };
  sim.FAULTS = [
    { id: 'gscale', name: 'Gradient miscalibration', param: 'gscale', unit: '%', test: ['length', 'diameter'], mystery: 3.0, text: 'The gradient strength is not what the scanner believes, so every distance is scaled.' },
    { id: 'shade', name: 'Coil non-uniformity', param: 'shade', unit: '%', test: ['piu'], mystery: 26, text: 'The receive coil is brighter on one side, so the signal tilts across the phantom.' },
    { id: 'ghost', name: 'Ghosting', param: 'ghost', unit: '%', test: ['ghost'], mystery: 6, text: 'Alternate k-space lines are scaled differently, which puts a copy of the object half a field of view away.' },
    { id: 'thick', name: 'Wrong slice thickness', param: 'thick', unit: 'mm', test: ['thickness'], mystery: 1.5, text: 'The slice is thicker or thinner than the nominal 5.0 mm, so the ramps are longer or shorter and the signal changes with it.' },
    { id: 'off', name: 'Slice offset', param: 'off', unit: 'mm', test: ['pos1', 'pos11'], mystery: 4.5, text: 'The slice sits away from its intended position along the slice direction.' },
    { id: 'snrPct', name: 'Low signal-to-noise', param: 'snrPct', unit: '%', test: ['lc'], mystery: 30, text: 'The noise is higher than normal for the same signal, as with a coil element lost or a poor connection.' },
    { id: 'blur', name: 'Loss of resolution', param: 'blur', unit: 'mm', test: ['res'], mystery: 2.0, text: 'The image is blurred, as with signal decay along the read-out; the holes lose their gaps.' },
  ];
  // a case for the "name the hidden fault" set-up: one fault, well past its criterion, from a case number (pure and seeded)
  sim.hiddenCase = function (c) {
    const r = mr.rng(c * 104729 + 5), f = sim.FAULTS[r.int(sim.FAULTS.length)], sgn = r.next() < 0.5 ? -1 : 1, B0 = r.next() < 0.5 ? 1.5 : 3, wt = r.next() < 0.5 ? 't1' : 't2', mag = f.mystery * (0.9 + 0.3 * r.next());
    const P = sim.defaults(B0); P.seed = 7000 + c; P.weighting = wt;
    if (f.param === 'thick') P.thick = 5 + sgn * mag; else if (f.param === 'gscale' || f.param === 'off') P[f.param] = sgn * mag; else if (f.param === 'snrPct') P.snrPct = Math.round(mag); else P[f.param] = mag;
    return { fault: f.id, P: P, name: f.name, text: f.text };
  };
  // a reader's rule for the results table: which fault the failing rows point to (used to show that every case can be worked out)
  sim.diagnose = function (rows) {
    const st = id => { const r = rows.find(x => x.id === id); return r ? r.state : 'missing'; }, bad = id => st(id) === 'fail' || st(id) === 'marginal';
    if (bad('res')) return 'blur';
    if (bad('thickness')) return 'thick';
    if (bad('pos1') || bad('pos11')) return 'off';
    if (bad('ghost')) return 'ghost';
    if (bad('piu')) return 'shade';
    if (bad('diameter') || bad('length')) return 'gscale';
    if (bad('lc')) return 'snrPct';
    return null;
  };
  sim.snrBase = B0 => 110 * (B0 / 1.5);                    // typical teaching value: signal-to-noise rises in proportion to field strength
  sim.radial = B0 => 0.1333 * B0;                          // typical receive-profile and dielectric brightening of the centre (fraction)
  const R_PH = 95, H_PH = 74;
  // the signal brightness at a position (mm), a pure function of the faults: centre brightening times the coil tilt
  sim.shadeAt = function (P, x, y) {
    const r2 = Math.min(1.5, (x * x + y * y) / (R_PH * R_PH));
    return (1 + sim.radial(P.B0) * (1 - r2)) * (1 + (P.shade / 100) * x / R_PH);
  };
  const disc = (cx, cy, r, v) => ({ t: 'd', cx: cx, cy: cy, r: r, v: v }), rect = (cx, cy, w, hh, v) => ({ t: 'r', cx: cx, cy: cy, w: w, h: hh, v: v });
  sim.shapes = function (kind, P) {
    const L = qa.LAYOUT, S = [];
    if (kind === 'sag') { S.push(rect(0, 0, 190, 148, 1), rect(0, 22, 120, 3, 0), rect(0, -22, 120, 3, 0)); return S; }
    S.push(disc(0, 0, R_PH, 1));
    if (kind === 'uni' || kind === 'uni2') return S;
    if (kind === 's5') { for (const m of L.markers) S.push(disc(m[0], m[1], 4, 0)); return S; }
    const bars = () => {
      const b = L.bars, d = P.off;
      S.push(rect(0, 0, b.insertW, b.insertH, 0), rect(-b.halfX, 0, b.w, b.L0 + d, 1), rect(b.halfX, 0, b.w, b.L0 - d, 1));
    };
    if (kind === 's1') {
      const r = L.ramps, rs = L.res, gs = 1 + P.gscale / 100, tn = Math.tan((P.tilt || 0) * PI / 180), L1 = P.thick / (0.1 + tn), L2 = P.thick / (0.1 - tn);
      S.push(rect(0, r.cy, r.insertW, r.insertH, 0), rect(0, r.topY, L1, r.bar, 1), rect(0, r.botY, L2, r.bar, 1));
      S.push(rect(0, rs.cy, rs.insertW, rs.insertH, 0));
      rs.sizes.forEach((s, a) => {
        const pitch = 2 * s;
        for (let m = 0; m < 4; m++) for (let k = 0; k < 4; k++) S.push(disc(sim.snapX(P, rs.xs[a] * gs) / gs + (k - 1.5) * pitch, sim.snapY(P, rs.cy * gs) / gs + (m - 1.5) * pitch, s / 2, 1));
      });
      bars();
      return S;
    }
    const idx = { lc8: 0, lc9: 1, lc10: 2, lc11: 3 }[kind];
    if (idx === undefined) throw new Error('Unknown simulated image: ' + kind);
    if (kind === 'lc11') bars();
    let c = L.lc.contrast[idx];
    if (kind === 'lc11') c *= Math.max(0, 1 - 0.08 * Math.abs(P.off));     // a displaced slice 11 shows fainter spokes (the coupling the guidance warns of)
    for (const sp of qa.spokeLayout(0, 0)) for (const d of sp.discs) S.push(disc(d.cx, d.cy, d.d / 2, 1 - c));
    return S;
  };
  // the array centres are shifted a little so that each array is centred on a pixel centre (the scorer searches for the best alignment anyway)
  const pxOf = P => P.fov / P.N;
  sim.snapX = (P, x) => { const dx = pxOf(P); return (Math.round(x / dx - 0.5) + 0.5) * dx; };
  sim.snapY = (P, y) => { const dx = pxOf(P); return (Math.round(y / dx - 0.5) + 0.5) * dx; };
  // paint the shapes into an image of relative signal (1 = the phantom liquid), with partial-volume edges; s scales every distance
  function paint(shapes, N, dx, s) {
    const img = new Float32Array(N * N), ss = 8;
    for (const sh of shapes) {
      const cx = sh.cx * s, cy = sh.cy * s, hw = sh.t === 'd' ? sh.r * s : sh.w * s / 2, hh = sh.t === 'd' ? sh.r * s : sh.h * s / 2;
      const i0 = Math.max(0, Math.floor((cx - hw) / dx + N / 2 - 1)), i1 = Math.min(N - 1, Math.ceil((cx + hw) / dx + N / 2)), j0 = Math.max(0, Math.floor(N / 2 - (cy + hh) / dx - 1)), j1 = Math.min(N - 1, Math.ceil(N / 2 - (cy - hh) / dx));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = (i + 0.5 - N / 2) * dx, y = (N / 2 - j - 0.5) * dx;
        let c;
        if (sh.t === 'r') {                                   // a rectangle: the exact overlap of the pixel with it
          const ox = Math.min(x + dx / 2, cx + hw) - Math.max(x - dx / 2, cx - hw), oy = Math.min(y + dx / 2, cy + hh) - Math.max(y - dx / 2, cy - hh);
          if (ox <= 0 || oy <= 0) continue;
          c = Math.min(1, ox / dx) * Math.min(1, oy / dx);
        } else {
          const dist = (hw - Math.hypot(x - cx, y - cy)) / dx;
          if (dist >= 0.75) c = 1; else if (dist <= -0.75) continue;
          else {
            let n = 0;
            for (let q = 0; q < ss; q++) for (let p = 0; p < ss; p++) { const u = x + ((p + 0.5) / ss - 0.5) * dx - cx, v = y + ((q + 0.5) / ss - 0.5) * dx - cy; if (u * u + v * v <= hw * hw) n++; }
            c = n / (ss * ss);
            if (!c) continue;
          }
        }
        const q = j * N + i; img[q] = img[q] * (1 - c) + sh.v * c;
      }
    }
    return img;
  }
    sim.noiseSigma = P => 1000 / sim.snrBase(P.B0) / (Math.max(1, P.snrPct) / 100);
  sim.signal = P => 1000 * (P.thick / 5.0);
  // one image, as a generator: truth, k-space, then filter, ghost and noise, then back to an image (so a page can do one stage per frame)
  sim.stages = function* (kind, P) {
    const N = P.N, dx = P.fov / N, s = 1 + P.gscale / 100, S0 = sim.signal(P);
    const truth = paint(sim.shapes(kind, P), N, dx, s);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const q = j * N + i; if (truth[q]) truth[q] *= S0 * sim.shadeAt(P, (i + 0.5 - N / 2) * dx, (N / 2 - j - 0.5) * dx); }
    yield 'truth';
    const k = mr.toKspace(truth, N, N);
    yield 'k-space';
    if (P.blur > 0) {
      const sg = P.blur / 2.3548, a = 2 * PI * PI * sg * sg;
      for (let j = 0; j < N; j++) { const fy = (j - N / 2) / (N * dx); for (let i = 0; i < N; i++) { const fx = (i - N / 2) / (N * dx), g = Math.exp(-a * (fx * fx + fy * fy)), q = j * N + i; k.re[q] *= g; k.im[q] *= g; } }
    }
    if (P.ghost > 0) { const e = P.ghost / 100; for (let j = 0; j < N; j++) { const f = 1 + (j % 2 ? -e : e); for (let i = 0; i < N; i++) { const q = j * N + i; k.re[q] *= f; k.im[q] *= f; } } }
    if (P.noise !== false) mr.noise(k.re, k.im, sim.noiseSigma(P) * N, mr.rng(P.seed + 101 * (sim.KINDS.indexOf(kind) + 1) + (kind === 'uni2' ? 7919 : 0)));
    yield 'noise';
    const im = mr.toImage(k, N, N), data = new Float32Array(N * N);
    for (let q = 0; q < data.length; q++) data[q] = Math.hypot(im.re[q], im.im[q]);
    return { data: data, nx: N, ny: N, dx: dx, dy: dx, kind: kind };
  };
  sim.slice = function (kind, P) { const g = sim.stages(kind, P); let r = g.next(); while (!r.done) r = g.next(); return r.value; };
  sim.steps = function* (P, kinds) {
    const list = kinds || sim.KINDS, images = {};
    let n = 0;
    for (const kind of list) {
      const g = sim.stages(kind, P); let r = g.next();
      while (!r.done) { yield { done: n, total: list.length, label: sim.LABEL[kind] + ': ' + r.value }; r = g.next(); }
      images[kind] = r.value; n++;
      yield { done: n, total: list.length, label: sim.LABEL[kind] };
    }
    return { images: images, P: Object.assign({}, P), B0: P.B0, weighting: P.weighting, sim: true };
  };
  sim.makeSet = function (P, kinds) { const g = sim.steps(P, kinds); let r = g.next(); while (!r.done) r = g.next(); return r.value; };
  // the noise-free uniform section computed directly (no transforms), for the weekly record and for checking the k-space route
  sim.ideal = function (P, N) {
    N = N || 128;
    const dx = P.fov / N, s = 1 + P.gscale / 100, e = P.ghost / 100, S0 = sim.signal(P), data = new Float32Array(N * N);
    const obj = (x, y) => (x * x + y * y <= R_PH * R_PH * s * s ? S0 * sim.shadeAt(P, x, y) : 0);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = (i + 0.5 - N / 2) * dx, y = (N / 2 - j - 0.5) * dx;
      let y2 = y + P.fov / 2; if (y2 >= P.fov / 2) y2 -= P.fov;
      data[j * N + i] = obj(x, y) + (e ? e * obj(x, y2) : 0);
    }
    return { data: data, nx: N, ny: N, dx: dx, dy: dx };
  };

  // ================================================================ the weekly record
  const wk = qa.weekly = {};
  wk.WEEKS = 52; wk.BASE_WEEKS = 8;
  wk.FAULTS = [
    { id: 'gradient', name: 'Gradient miscalibration', q: 'diameter', text: 'The diameter steps up or down while uniformity, ghosting and thickness stay put.' },
    { id: 'coil', name: 'Coil fault', q: 'piu', text: 'Uniformity and signal fall together, slowly, as a coil element degrades.' },
    { id: 'ghost', name: 'Ghosting', q: 'ghost', text: 'The ghosting ratio steps up; uniformity gives a little.' },
    { id: 'thickness', name: 'Slice thickness error', q: 'thickness', text: 'The thickness steps and the signal moves with it, in proportion.' },
    { id: 'position', name: 'Slice position error', q: 'bars', text: 'The bar-length difference steps away from zero.' },
    { id: 'snr', name: 'Low signal-to-noise', q: 'snr', text: 'Signal-to-noise steps down with no change in geometry, uniformity or ghosting.' },
  ];
  wk.QUANTITIES = [
    { key: 'diameter', label: 'Diameter', unit: 'mm', digits: 2, acc: [{ y: 187, label: '187 mm' }, { y: 193, label: '193 mm' }], accText: '190 mm ± 3.0 mm, fails beyond', where: C.geometric.where, ref: ACR, sd: 0.2 },
    { key: 'thickness', label: 'Slice thickness', unit: 'mm', digits: 2, acc: [{ y: 4.0, label: '4.0 mm' }, { y: 6.0, label: '6.0 mm' }], accText: '5.0 mm, errors beyond ± 1.0 mm fail', where: C.sliceThickness.where, ref: ACR, sd: 0.1 },
    { key: 'bars', label: 'Bar-length difference (slice 1)', unit: 'mm', digits: 2, acc: [{ y: -5, label: '-5 mm' }, { y: 5, label: '5 mm' }], accText: '5 mm or less should; 7 mm acceptable', where: C.slicePosition.where, ref: ACR, sd: 0.35 },
    { key: 'piu', label: 'Integral uniformity', unit: '%', digits: 1, acc: [{ y: 85, label: '85 %' }], accText: 'Fails below 85 % (under 3 T)', where: C.piu.where, ref: ACR, sd: 0.35 },
    { key: 'ghost', label: 'Ghosting ratio', unit: '%', digits: 2, acc: [{ y: 3.0, label: '3.0 %' }], accText: 'Fails above 3.0 %', where: C.ghosting.where, ref: ACR, sd: 0.04 },
    { key: 'snr', label: 'Signal-to-noise, single image', unit: '', digits: 1, acc: [], accText: 'No limit: the baseline is the reference', where: 'Eq 9', ref: AAPM, sd: 3.0 },
  ];
  // mean of the magnitude of a signal A plus complex Gaussian noise of s per channel (Rice): s sqrt(pi/2) exp(-x) sum (3/2)_k x^k / k!^2, x = A^2 / (2 s^2)
  qa.riceMean = function (A, s) {
    const x = A * A / (2 * s * s);
    if (x > 60) return A + s * s / (2 * A) + Math.pow(s, 4) / (8 * Math.pow(A, 3));
    let term = 1, sum = 1;
    for (let k = 1; k < 400; k++) { term *= (k + 0.5) * x / (k * k); sum += term; if (term < 1e-14 * sum) break; }
    return s * Math.sqrt(PI / 2) * Math.exp(-x) * sum;
  };
  const piuCache = new Map();
  function idealStats(P) {
    const key = [P.gscale.toFixed(3), P.shade.toFixed(2), P.ghost.toFixed(2), P.thick.toFixed(3)].join('|');
    let v = piuCache.get(key);
    if (!v) {
      const img = sim.ideal(P, 128), ph = { cx: 0, cy: 0, r: R_PH }, p = qa.piu(img, { cx: 0, cy: 0 }), roi = regionStats(img, qa.snrRoi(ph)), g = qa.ghosting(img, { phantom: ph });
      v = { piu: p.piu, roiMean: roi.mean, gTop: g.means.top, large: g.large }; piuCache.set(key, v);
    }
    return v;
  }
  wk.generate = function (seed, o) {
    o = o || {};
    const r = mr.rng(Math.floor(seed) * 7919 + 13), F = wk.FAULTS;
    const fault = o.fault || F[r.int(F.length)].id, week = o.week || 16 + r.int(25), shape = fault === 'coil' ? 'drift' : 'step', len = 14 + r.int(8);
    const u = r.next(), sgn = r.next() < 0.5 ? -1 : 1;
    const size = { gradient: sgn * (1.2 + 1.3 * u), coil: 12 + 12 * u, ghost: 3.5 + 3 * u, thickness: sgn * (0.9 + 0.6 * u), position: sgn * (2.2 + 1.3 * u), snr: 55 + 20 * u }[fault];
    const rec = { seed: seed, weeks: wk.WEEKS, fault: fault, week: week, shape: shape, size: size, rampWeeks: shape === 'drift' ? len : 0, quantities: {}, B0: 1.5 };
    const vals = {}; for (const q of wk.QUANTITIES) vals[q.key] = [];
    const base = sim.defaults(1.5);
    for (let w = 1; w <= wk.WEEKS; w++) {
      const f = w < week ? 0 : shape === 'drift' ? clamp((w - week + 1) / len, 0, 1) : 1, P = Object.assign({}, base);
      let snrCut = 1;
      if (fault === 'gradient') P.gscale = size * f;
      if (fault === 'coil') { P.shade = size * f; snrCut = 1 - 0.5 * P.shade / 100; }
      if (fault === 'ghost') P.ghost = size * f;
      if (fault === 'thickness') P.thick = 5 + size * f;
      if (fault === 'position') P.off = size * f;
      if (fault === 'snr') P.snrPct = 100 - (100 - size) * f;
      const st = idealStats(P), sig = st.roiMean * snrCut / sim.noiseSigma(P);
      vals.diameter.push(190 * (1 + P.gscale / 100) + 0.2 * r.gauss());
      vals.thickness.push(P.thick + 0.1 * r.gauss());
      vals.bars.push(2 * P.off + 0.15 + 0.35 * r.gauss());
      vals.piu.push(st.piu + 0.35 * r.gauss());
      const sg = sim.noiseSigma(P), gMeas = 100 * (qa.riceMean(Math.max(1e-9, st.gTop), sg) - qa.riceMean(1e-9, sg)) / st.large;   // the noise floor makes a magnitude image read a small ghost low
      vals.ghost.push(Math.max(0, gMeas + 0.05 + 0.04 * r.gauss()));
      vals.snr.push(sig * (1 + 0.025 * r.gauss()));
    }
    for (const q of wk.QUANTITIES) {
      const v = vals[q.key], b = v.slice(0, wk.BASE_WEEKS), m = b.reduce((s, x) => s + x, 0) / b.length, sd = Math.sqrt(b.reduce((s, x) => s + (x - m) * (x - m), 0) / (b.length - 1));
      rec.quantities[q.key] = { values: v, baseline: { mean: m, sd: sd }, limits: { lo: m - 3 * sd, hi: m + 3 * sd } };
    }
    return rec;
  };
  // a two-sided cumulative-sum detector on the standardised values; returns { alarm, start } (weeks, 1-based) or null
  wk.changePoint = function (values, base, o) {
    o = o || {};
    const sd = Math.max(base.sd, o.sdFloor || 0), k = o.k === undefined ? 0.5 : o.k, hh = o.h === undefined ? 5 : o.h;
    let up = 0, dn = 0, upStart = 0, dnStart = 0;
    for (let w = wk.BASE_WEEKS; w < values.length; w++) {
      const z = (values[w] - base.mean) / sd;
      if (up === 0) upStart = w + 1; if (dn === 0) dnStart = w + 1;
      up = Math.max(0, up + z - k); dn = Math.max(0, dn - z - k);
      if (up > hh) return { alarm: w + 1, start: upStart, direction: 1 };
      if (dn > hh) return { alarm: w + 1, start: dnStart, direction: -1 };
    }
    return null;
  };
  // the week a change began: the best fit of "flat, then a change over L weeks (L = 1 is a step), then flat", by least squares
  wk.fitChange = function (values) {
    const n = values.length, my = values.reduce((a, b) => a + b, 0) / n;
    let best = null;
    for (const L of [1, 8, 12, 16, 20, 24]) for (let c = wk.BASE_WEEKS; c <= n - 3; c++) {
      let sf = 0, sff = 0, sfy = 0, syy = 0;
      const f = new Float64Array(n);
      for (let w = 1; w <= n; w++) { f[w - 1] = clamp((w - c) / L, 0, 1); sf += f[w - 1]; }
      const mf = sf / n;
      for (let i = 0; i < n; i++) { const a = f[i] - mf, b = values[i] - my; sff += a * a; sfy += a * b; syy += b * b; }
      const sse = syy - (sff > 0 ? sfy * sfy / sff : 0);
      if (!best || sse < best.sse - 1e-9) best = { sse: sse, week: c + 1, rampWeeks: L };
    }
    return best;
  };
  wk.analyse = function (rec) {
    const found = {};
    for (const q of wk.QUANTITIES) {
      const d = rec.quantities[q.key], c = wk.changePoint(d.values, d.baseline, { sdFloor: q.sd });
      if (c) { const after = d.values.slice(c.alarm - 1), m = after.reduce((a, b) => a + b, 0) / after.length; c.z = Math.abs(m - d.baseline.mean) / Math.max(d.baseline.sd, q.sd); }
      found[q.key] = c;
    }
    // the fault is the first quantity in the order below that has moved by many standard deviations; each later one can follow an earlier one
    const order = [['ghost', 'ghost'], ['diameter', 'gradient'], ['bars', 'position'], ['thickness', 'thickness'], ['piu', 'coil'], ['snr', 'snr']];
    for (const [q, fault] of order) if (found[q] && found[q].z >= 6) { const fit = wk.fitChange(rec.quantities[q].values); return { fault: fault, quantity: q, week: fit.week, rampWeeks: fit.rampWeeks, alarm: found[q].alarm, found: found }; }
    return { fault: null, quantity: null, week: null, found: found };
  };

  // ================================================================ references (the AAPM report is also registered by the reading lists)
  if (!BL.REFS.aapm100) BL.addRefs({ aapm100: { kind: 'report', free: true, cite: 'Jackson E F, Bronskill M J, Drost D J, Och J, Pooley R A, Sobol W T, Clarke G D (2010). Acceptance Testing and Quality Assurance Procedures for Magnetic Resonance Imaging Facilities. AAPM Report No. 100 (report of MR Subcommittee Task Group I). American Association of Physicists in Medicine, College Park.' } });

  // ================================================================ missions
  const MID = { geometry: 'mrphys-qa-geometry', mystery: 'mrphys-qa-mystery', weekly: 'mrphys-qa-weekly' };
  const MISSIONS = [
    { id: MID.geometry, section: SEC, title: 'Find the largest gradient error that passes', level: 1, preset: 'qa-phantom', roles: ['dimp', 'romp', 'hp'],
      goal: 'Add a gradient error to the simulated phantom and find where the geometric accuracy test turns from pass to fail.',
      steps: ['Set a gradient error and run the tests', 'See the geometric accuracy test fail', 'Run one passing and one failing setting close together'],
      hint: 'Every distance grows by the same fraction, so the 190 mm diameter reaches the 3.0 mm limit before the 148 mm length does. Work it out, then test either side.',
      learn: 'A scaled image still looks like a phantom. Only a measured distance against a known one shows it, and the limit is in millimetres, not per cent.',
      stars: ['A failing geometric result seen', 'A passing and a failing setting within 0.5 % of each other', 'A passing and a failing setting within 0.2 %'] },
    { id: MID.mystery, section: SEC, title: 'Name the hidden fault from the results', level: 2, preset: 'qa-mystery', roles: ['dimp', 'romp', 'hp'],
      goal: 'A fault has been set without telling you. Read the table of results, then name the fault.',
      steps: ['Run the tests on the case', 'Choose the fault you think it is', 'Check your answer'],
      hint: 'Each fault has one test that moves first. Look for the single row that fails, then ask which other rows would be expected to move with it.',
      learn: 'Faults leave a pattern across the tests, not one number. Knowing which couplings are real is what turns a failed row into a diagnosis.',
      stars: ['One case named correctly', 'Two cases named correctly', 'Three cases named correctly'] },
    { id: MID.weekly, section: SEC, title: 'Catch the week the scanner changed', level: 3, preset: 'qa-weekly', roles: ['dimp', 'romp', 'hp'],
      goal: 'A year of weekly phantom results hides one change. Find the week it began and name the fault.',
      steps: ['Look at another quantity against its control limits', 'Enter the week the scanner changed', 'Name the fault', 'Check your answer'],
      hint: 'The change shows first in the quantity that belongs to the fault, long before it crosses a pass or fail limit. Others that move with it are a clue to the cause.',
      learn: 'Action levels made from the baseline catch a drift weeks before the accreditation limit does, which is the point of recording every week.',
      stars: ['Fault named correctly', 'Week within 3 of the change', 'Week within 1 of the change'] },
  ];
  for (const m of MISSIONS) { try { if (BL.addMission) BL.addMission(m); } catch (e) { /* the page works without missions */ } }
  // Starting a mission of this part puts the page back to the mission's own set-up. The part keeps two settings that a mission reads
  // between visits: the faults set on the simulated phantom ('faults', with the scanner field and series; the geometry mission credits
  // a gradient error, so one left on is not the trainee's answer) and the quantity shown on the weekly record ('wq', which the weekly
  // mission's first step watches). Both are forgotten when that mission starts, and the page opens at its own defaults. (The case
  // numbers are not reset: they choose a different exercise and credit nothing.)
  if (BL.missions && BL.missions.on) BL.missions.on(ev => {
    if (!ev || ev.type !== 'start') return;
    const keys = ev.id === 'mrphys-qa-geometry' ? ['faults'] : ev.id === 'mrphys-qa-weekly' ? ['wq'] : null;
    if (!keys) return;
    const raw = BL.store.get('mrphys', null);
    if (!raw || typeof raw !== 'object' || !raw.parts || !raw.parts.qa) return;
    const s = JSON.parse(JSON.stringify(raw)); let any = false;
    for (const k of keys) if (s.parts.qa[k] !== undefined) { delete s.parts.qa[k]; any = true; }
    if (any) BL.store.set('mrphys', s);
  });
  const mis = {
    step(id, i) { try { if (BL.missions) BL.missions.step(id, i); } catch (e) { /* ignore */ } },
    done(id, o) { try { if (BL.missions) return BL.missions.complete(id, o || {}); } catch (e) { /* ignore */ } return false; },
    progress(id, f, n) { try { if (BL.missions) BL.missions.progress(id, f, n); } catch (e) { /* ignore */ } },
  };

  // ================================================================ the page
  qa.page = { runs: 0, last: null, own: { items: [], idx: 0 }, bracket: null };
  const NOTICE = 'A simulated phantom modelled on the published description of the ACR large phantom (148 mm long, 190 mm across). This program is not affiliated with or endorsed by the ACR.';
  const more = (title, els, o) => BL.ui.group(title, els, Object.assign({ collapsible: true, open: true }, o));
  const ASSUME = [
    'The image is a single-channel magnitude image: the 0.655 factor in the single-image method belongs to the noise of such an image. A combined multi-coil image has other noise statistics, so use the two-image method on it.',
    'Rows run top to bottom and columns left to right; the phase-encode direction is vertical, so ghosts fall above and below the phantom. Turn the image to match if yours does not.',
    'The pixel size comes from the file, or is typed. Pixels are taken as square.',
    'The phantom is the largest bright object, found at half of the 90th percentile of the image. The regions follow its centre and size: you can type another centre or radius.',
    'The positions of the ramps, the bars and the hole arrays follow this lab’s own layout of the simulated phantom. A real phantom has its own layout: use the shift boxes to move the regions onto the features.',
    'Resolution and slice thickness are read from the pixel values with sub-pixel steps and a half-height rule; the published guidance describes a visual judgement, so a result near its limit is for you to confirm by eye.',
  ];

  function resultsTable(id, rows) {
    const ui = BL.ui, C0 = BL.mrphys;
    const mk = r => ({ id: r.id, test: h('span', null, r.test), measured: h('span', { class: 'mrphys-legend-v' }, r.display || (r.note || '-')),
      criterion: h('span', null, r.criterion + ' ', C0.cite(r.ref, r.where)), result: stateEl(r) });
    const t = ui.table({ id: id, caption: 'Results of each test beside its criterion', columns: [{ key: 'test', label: 'Test' }, { key: 'measured', label: 'Measured', cellId: r => id + '-val-' + r.id }, { key: 'criterion', label: 'Criterion and source' }, { key: 'result', label: 'Result', cellId: r => id + '-res-' + r.id }], rows: rows.map(mk), dense: true });
    t.update = rs => t.setRows(rs.map(mk));
    return t;
  }
  function stateEl(r) {
    const ui = BL.ui, st = qa.uiState(r.state);
    return h('span', { class: 'mrphys-row mrphys-qa-state is-' + r.state, 'data-state': r.state }, st ? ui.badge(r.word, st) : h('span', { class: 'chip' }, r.word), r.note && r.state !== 'missing' ? h('span', { class: 'mrphys-note', text: ' ' + r.note }) : null);
  }
  function aapmTable(id, list) {
    const ui = BL.ui;
    const mk = r => ({ id: r.id, test: r.test, target: h('span', null, r.target + ' ', BL.mrphys.cite(AAPM, '')), value: r.display, met: r.met === null ? h('span', { class: 'chip' }, r.note ? 'Not compared' : 'No target to meet') : ui.badge(r.met ? 'Met' : 'Not met', r.met ? 'good' : 'warn') });
    const t = ui.table({ id: id, caption: 'AAPM Report 100 acceptance targets', columns: [{ key: 'test', label: 'Quantity' }, { key: 'target', label: 'AAPM Report 100 acceptance target' }, { key: 'value', label: 'Measured', cellId: r => id + '-val-' + r.id }, { key: 'met', label: 'Target', cellId: r => id + '-met-' + r.id }], rows: list.map(mk), dense: true });
    t.update = rs => t.setRows(rs.map(mk));
    return t;
  }
  // draw the regions of one image over the picture
  function overlayFor(getRegions, isOn) {
    return function (c, s, V) {
      if (!isOn()) return;
      const list = getRegions(); if (!list || !list.length) return;
      const hx = V.nx * V.dx / 2, hy = V.ny * V.dy / 2, W = (x, y) => s.toScreen(x + hx, hy - y);
      const hot = BL.css('--screen-accent'), line = path => BL.mrphys.outline(c, path);
      for (const r of list) {
        if (r.type === 'circle') { const a = W(r.cx, r.cy), b = W(r.cx + r.r, r.cy); line(k => k.arc(a[0], a[1], Math.abs(b[0] - a[0]), 0, 2 * PI)); }
        else if (r.type === 'rect') { const a = W(r.x0, r.y1), b = W(r.x1, r.y0); line(k => k.rect(a[0], a[1], b[0] - a[0], b[1] - a[1])); }
        else if (r.type === 'line') { const a = W(r.x0, r.y0), b = W(r.x1, r.y1); line(k => { k.moveTo(a[0], a[1]); k.lineTo(b[0], b[1]); }); }
        if (r.label) { const a = r.type === 'rect' ? W(r.x0, r.y1) : r.type === 'circle' ? W(r.cx, r.cy + r.r) : W(r.x1, r.y1); if (r.low) { const b = W(r.cx, r.cy - r.r); s.text(r.label, b[0], b[1] - 5, { color: hot, align: 'center' }); } else s.text(r.label, a[0] + 3, a[1] - 3, { color: hot }); }
      }
    };
  }
  const faultList = P => sim.FAULTS.filter(f => (f.param === 'thick' ? Math.abs(P.thick - 5) > 1e-9 : f.param === 'snrPct' ? P.snrPct < 100 - 1e-9 : Math.abs(P[f.param]) > 1e-9));

  // ---------------------------------------------------------------- set-up 1 and 2: the simulated phantom (free, and a hidden fault)
  function phantomPage(wb, preset, ctx) {
    const ui = BL.ui, mystery = preset === 'qa-mystery';
    ctx.keep({}); if (ctx.fresh) ctx.set(mystery ? 'case' : 'faults', undefined);      // the settings are kept by the lab itself: Reset set-up forgets them
    const st = { P: Object.assign(sim.defaults(1.5), mystery ? {} : ctx.get('faults', {})), kind: 'uni', an: null, set: null, job: null, runId: 0, showRegions: true, hidden: null, caseNo: ctx.get('case', 1), streak: 0, seen: false };
    st.P.noise = true; st.P.N = 256; st.P.fov = 250;
    const hide = c => sim.hiddenCase(c);
    qa.page.bracket = null;
    if (mystery) { st.hidden = hide(st.caseNo); st.P = Object.assign({}, st.hidden.P, { noise: true, N: 256, fov: 250 }); }
    const view = ctx.own(BL.mrphys.imageView(null, { id: 'mrphys-qa-view', label: 'Simulated phantom image', unit: 'a.u.', overlay: overlayFor(() => (st.an ? st.an.regions[st.kind] : null), () => st.showRegions) }));
    BL.mrphys.panes(wb, [{ id: 'phantom', title: 'The simulated phantom', short: 'Phantom', pic: view }]);
    wb.notice(h('p', { class: 'mrphys-text', id: 'mrphys-qa-notice', text: NOTICE }));
    const results = ctx.own(resultsTable('mrphys-qa-results', qa.rows({}, { B0: st.P.B0, weighting: st.P.weighting })));
    const aapm = aapmTable('mrphys-qa-aapm', qa.aapmRows({}, { B0: st.P.B0 }));
    const tiles = {
      geo: ui.tile({ id: 'mrphys-qa-tile-geo', label: 'Largest geometric error', unit: 'mm', value: null, format: x => fmt.fix(x, 2), sub: 'limit 3.0 mm' }),
      piu: ui.tile({ id: 'mrphys-qa-tile-piu', label: 'Integral uniformity', unit: '%', value: null, format: x => fmt.fix(x, 1), sub: 'over most of the phantom' }),
      ghost: ui.tile({ id: 'mrphys-qa-tile-ghost', label: 'Ghosting ratio', unit: '%', value: null, format: x => fmt.fix(x, 2), sub: 'fails above 3.0 %' }),
      snr: ui.tile({ id: 'mrphys-qa-tile-snr', label: 'Signal-to-noise (single image)', value: null, format: x => fmt.fix(x, 1), sub: 'no limit: use your baseline' }),
      fails: ui.tile({ id: 'mrphys-qa-tile-fails', label: 'Tests failed', value: null, format: x => String(x), sub: 'of the tests with a criterion' }),
    };
    wb.strip.set([tiles.fails, tiles.geo, tiles.piu, tiles.ghost, tiles.snr], { lead: 0 });

    // ---- controls
    const dirty = () => { if (!mystery) ctx.set('faults', Object.assign({}, st.P, { noise: undefined })); if (pred && pred.reset && st.revealed) { pred.reset(); st.revealed = false; } };
    const sl = (id, label, unit, min, max, step, key, help) => ui.slider({ id: 'mrphys-qa-' + id, label: label, unit: unit, min: min, max: max, step: step, value: st.P[key], help: help, onChange: v => { st.P[key] = v; dirty(); } });
    const fieldSel = ui.select({ id: 'mrphys-qa-field', label: 'Field strength', numeric: true, items: [[1, '1.0 T'], [1.5, '1.5 T'], [3, '3.0 T']], value: st.P.B0, onChange: v => { st.P.B0 = v; dirty(); } });
    const wtSeg = ui.seg({ id: 'mrphys-qa-weighting', label: 'Series (sets the low-contrast criterion)', items: [['t1', 'T1-weighted'], ['t2', 'T2-weighted']], value: st.P.weighting, onChange: v => { st.P.weighting = v; dirty(); } });
    const controls = {};
    if (!mystery) {
      controls.gscale = sl('gscale', 'Gradient miscalibration', '%', -5, 5, 0.05, 'gscale', 'Every distance in the image is scaled by 1 + this fraction.');
      controls.shade = sl('shade', 'Coil non-uniformity (tilt across the phantom)', '%', 0, 40, 1, 'shade');
      controls.ghost = sl('ghost', 'Ghosting (amplitude of the half-field ghost)', '%', 0, 10, 0.1, 'ghost');
      controls.thick = sl('thick', 'Actual slice thickness (nominal 5.0 mm)', 'mm', 3, 8, 0.1, 'thick');
      controls.off = sl('off', 'Slice offset', 'mm', -8, 8, 0.1, 'off');
      controls.snrPct = sl('snr', 'Signal-to-noise, as a share of normal', '%', 10, 100, 1, 'snrPct');
      controls.blur = sl('blur', 'Loss of resolution (blur, full width at half maximum)', 'mm', 0, 3, 0.1, 'blur');
      const clear = ui.button({ id: 'mrphys-qa-reset', label: 'Remove all faults', icon: 'reset', kind: 'quiet', onClick: () => { const keep = { B0: st.P.B0, weighting: st.P.weighting }; Object.assign(st.P, sim.defaults(keep.B0), keep, { noise: true, N: 256, fov: 250 }); for (const k of Object.keys(controls)) controls[k].set(st.P[k === 'snrPct' ? 'snrPct' : k], false); dirty(); } });
      wb.rail.appendChild(ui.group('Faults', [controls.gscale, controls.shade, controls.ghost, controls.thick, controls.off, controls.snrPct, controls.blur, clear], { id: 'mrphys-qa-g-faults', hint: 'Set one or more faults, then run the tests. Each fault has a test that moves first; the others that move with it are couplings of the physics.' }));
      wb.rail.appendChild(more('Scanner', [fieldSel, wtSeg], { id: 'mrphys-qa-g-scanner', open: false }));
    } else {
      const caseNo = ui.number({ id: 'mrphys-qa-case', label: 'Case number', min: 1, max: 99, step: 1, value: st.caseNo, decimals: 0 });
      const newCase = ui.button({ id: 'mrphys-qa-newcase', label: 'Next case', icon: 'repeat', kind: 'quiet', onClick: () => { caseNo.set(st.caseNo % 99 + 1, true); } });
      const caseNote = h('p', { class: 'mrphys-text', id: 'mrphys-qa-casenote' });
      const noteText = () => { caseNote.textContent = 'This case: ' + (st.P.B0 >= 3 ? '3 T' : '1.5 T') + ', ' + (st.P.weighting === 't2' ? 'T2' : 'T1') + '-weighted series. A fault is hidden; the sliders are not offered.'; };
      caseNo.onChange(v => { st.caseNo = Math.round(v); ctx.set('case', st.caseNo); st.hidden = hide(st.caseNo); st.P = Object.assign({}, st.hidden.P, { noise: true, N: 256, fov: 250 }); noteText(); BL.clear(fb); st.answered = false; guess.set('', false); runTests(false); });
      const guess = ui.select({ id: 'mrphys-qa-guess', label: 'Which fault is it?', items: [['', 'Choose a fault']].concat(sim.FAULTS.map(f => [f.id, f.name])), value: '' });
      const fb = h('div', { id: 'mrphys-qa-feedback' }), tell = (box, t) => { if (box) box.textContent = t; ui.announce(t); wb.status(t); };
      const check = ui.button({ id: 'mrphys-qa-check', label: 'Check my answer', icon: 'check', onClick: () => {
        if (!guess.value) { tell(fb, 'Choose a fault first.'); return; }
        mis.step(MID.mystery, 0); mis.step(MID.mystery, 1);
        const ok = guess.value === st.hidden.fault, f = sim.FAULTS.find(x => x.id === st.hidden.fault);
        BL.clear(fb);
        fb.appendChild(ui.callout(ok ? 'good' : 'warn', ok ? 'Right. ' + f.text : 'Not that one. Look at which rows fail and which are expected to follow. The fault was: ' + f.name.toLowerCase() + '. ' + f.text, { title: ok ? 'Correct' : 'Not quite' }));
        tell(null, ok ? 'Correct. ' + f.text : 'Not that one. The fault was: ' + f.name.toLowerCase() + '.');
        st.answered = true;
        if (ok) {
          st.solvedCases = st.solvedCases || new Set(); st.solvedCases.add(st.caseNo);        // each case counts once
          const n = st.solvedCases.size; mis.step(MID.mystery, 2); mis.done(MID.mystery, { stars: Math.min(3, n), value: n, unit: 'cases', note: n + ' of 3 named' });
          if (ctx.alive()) ui.celebrate(fb, 'small');
        }
      } });
      noteText();
      wb.rail.appendChild(ui.group('The case', [caseNo, newCase, caseNote], { id: 'mrphys-qa-g-case' }));
      wb.rail.appendChild(more('Your diagnosis', [guess, check, h('div', { class: 'wide' }, fb)], { id: 'mrphys-qa-g-guess' }));
    }
    // ---- prediction (free set-up)
    let pred = null;
    if (!mystery) {
      pred = ui.predict({ id: 'mrphys-qa-pred', prompt: 'With the faults set as they are now, what will the largest of the four diameters measure on slice 5?', unit: 'mm', tolerance: 0.5, format: x => fmt.fix(x, 1), label: 'Predict the diameter' });
      wb.predictSlot(h('div', { class: 'mrphys-stack', id: 'mrphys-qa-g-pred' }, pred.el, h('p', { class: 'mrphys-text', text: 'Run the tests to see how close you were.' })));
    }
    const kindSel = ui.select({ id: 'mrphys-qa-slice', label: 'Image shown', items: sim.KINDS.map(k => [k, sim.LABEL[k]]), value: st.kind, onChange: v => { st.kind = v; showImage(); } });
    const regTog = ui.toggle({ id: 'mrphys-qa-regions', label: 'Show the regions the tests use', value: true, onChange: v => { st.showRegions = v; view.redraw(); } });
    wb.rail.appendChild(more('Picture', [kindSel, regTog, view.controls()], { id: 'mrphys-qa-g-picture' }));

    function showImage() {
      const im = st.set && st.set.images[st.kind];
      if (im) view.set({ data: im.data, nx: im.nx, ny: im.ny, dx: im.dx, dy: im.dy }); else view.redraw();
    }
    function render() {
      const an = st.an, raw = an.raw, rows = an.rows;
      results.update(rows); aapm.update(qa.aapmRows(raw, { B0: st.P.B0 }));
      const worst = raw.diam || raw.length ? Math.max(raw.diam ? raw.diam.maxAbsDev : 0, raw.length ? Math.abs(raw.length.dev) : 0) : NaN;
      tiles.geo.update({ value: worst, state: isFinite(worst) ? qa.uiState(qa.gradeGeometric(worst).state) : '' });
      const piuRow = rows.find(r => r.id === 'piu'), ghRow = rows.find(r => r.id === 'ghost');
      tiles.piu.update({ value: raw.piu ? raw.piu.piu : null, state: qa.uiState(piuRow.state), sub: piuRow.criterion });
      tiles.ghost.update({ value: raw.ghost ? raw.ghost.percent : null, state: qa.uiState(ghRow.state) });
      tiles.snr.update({ value: raw.snr1 ? raw.snr1.snr : null });
      const nf = rows.filter(r => r.state === 'fail').length, nm = rows.filter(r => r.state === 'marginal').length;
      tiles.fails.update({ value: nf, state: nf ? 'bad' : nm ? 'warn' : 'good', stateLabel: nf ? 'Fail' : nm ? 'Check' : 'Pass', sub: nm ? nm + ' marginal' : 'of ' + rows.filter(r => r.state !== 'missing' && r.state !== 'none').length + ' with a criterion' });
      const bad = rows.filter(r => r.state === 'fail').map(r => r.test.toLowerCase());
      wb.status(nf ? 'Outside the criterion: ' + bad.join(', ') + '.' : 'Every test with a criterion is within it' + (nm ? ', ' + nm + ' of them marginally' : '') + '.');
      showImage();
    }
    const failedText = n => (n === 0 ? 'No test failed.' : n + (n === 1 ? ' test' : ' tests') + ' failed.');
    function finish(set, user) {
      st.set = set; st.an = qa.analyse(set); st.runId++; qa.page.runs++;
      qa.page.last = { id: st.runId, P: Object.assign({}, st.P), set: set, an: st.an, rows: st.an.rows, preset: preset };
      render(); wb.busy(false, { done: true, say: user ? failedText(st.an.rows.filter(r => r.state === 'fail').length) + ' The results are in the table below.' : undefined });
      if (user) tracking();
    }
    function tracking() {
      const an = st.an, raw = an.raw;
      if (pred && raw.diam) { pred.reveal(Math.max.apply(null, raw.diam.list)); st.revealed = true; }
      if (!mystery) {
        mis.step(MID.geometry, 0);
        if (Math.abs(st.P.gscale) > 0) {
          const geomRows = an.rows.filter(r => r.id === 'length' || r.id === 'diameter'), failed = geomRows.some(r => r.state === 'fail'), passed = geomRows.every(r => r.state === 'pass');
          const only = Math.abs(st.P.shade) + st.P.ghost + Math.abs(st.P.off) + Math.abs(st.P.thick - 5) + st.P.blur < 1e-9 && st.P.snrPct >= 100;
          const g = Math.abs(st.P.gscale), b = qa.page.bracket = qa.page.bracket || { pass: 0, fail: Infinity };
          if (only) { if (failed) { b.fail = Math.min(b.fail, g); mis.step(MID.geometry, 1); } if (passed) b.pass = Math.max(b.pass, g); }
          if (isFinite(b.fail)) {
            const w = b.fail - b.pass;
            mis.progress(MID.geometry, w <= 0.2 ? 1 : w <= 0.5 ? 0.7 : 0.4, 'passing ' + f1(b.pass, 2) + ' %, failing ' + f1(b.fail, 2) + ' %');
            if (b.pass > 0 && b.fail > b.pass) mis.step(MID.geometry, 2);
            const stars = b.pass > 0 && b.fail > b.pass ? (w <= 0.2 ? 3 : w <= 0.5 ? 2 : 1) : 1;
            mis.done(MID.geometry, { stars: stars, value: b.pass > 0 ? w : null, unit: '%', note: 'passing ' + f1(b.pass, 2) + ' %, failing ' + f1(b.fail, 2) + ' %' });
          }
        }
      } else mis.step(MID.mystery, 0);
    }
    function runTests(user) {
      if (st.job) st.job.stop();
      const P = Object.assign({}, st.P), gen = sim.steps(P, sim.KINDS);
      wb.busy(true, { label: 'Running the tests', value: 0, max: sim.KINDS.length });
      st.job = ctx.work(() => {
        const r = gen.next();
        if (r.done) { finish(r.value, user !== false); return true; }
        wb.busy(true, { label: 'Making ' + r.value.label.charAt(0).toLowerCase() + r.value.label.slice(1), value: r.value.done, max: r.value.total });
        return false;
      }, { budget: 9 });
    }
    wb.own(ui.button({ id: 'mrphys-qa-run', label: 'Run the tests', icon: 'play', kind: 'primary', onClick: () => runTests(true) }));
    wb.panels.appendChild(ui.panel('Results of each test beside its criterion', [results, h('p', { class: 'mrphys-text' }, 'Criteria are from the document dated 19 October 2022; check the current document and your site’s procedures before using any of them. ', BL.mrphys.cite(ACR, ''))], { id: 'mrphys-qa-results-panel', span: 'all' }));
    wb.panels.appendChild(ui.panel('AAPM Report 100 acceptance targets', [aapm, h('p', { class: 'mrphys-text', text: 'These are the report’s targets at acceptance testing. They are stricter than the accreditation limits above and are shown apart from them.' })], { id: 'mrphys-qa-aapm-panel', span: 'all' }));
    wb.panels.appendChild(ui.panel('What the tests assume', ui.disclosure('How each test is measured here', h('ul', { class: 'mrphys-lims' }, [
      h('li', null, 'Geometric accuracy: four diameters on slice 5 (horizontal, vertical and both diagonals) and the length on the sagittal localiser, from half-height edges. The guidance also names slice 1 for lengths; this lab measures the length on the localiser.'),
      h('li', null, 'Slice thickness: the lengths of the two crossed ramps at half height, thickness = 0.2 × top × bottom ÷ (top + bottom). When the slice is tilted one ramp lengthens and the other shortens, and this form still gives the thickness.'),
      h('li', null, 'Slice position: the lengths of the two bars on slices 1 and 11; their difference is twice the displacement.'),
      h('li', null, 'Uniformity: the 1 cm² window with the highest mean and the one with the lowest mean inside a 200 cm² region. Ghosting: four background regions of 10 cm², length to width 4 to 1, beside the phantom.'),
      h('li', null, 'Resolution: for each array of four by four holes the profile through the holes is sampled at the best alignment; the holes are separable when the dip between neighbours is at least 20 % of the liquid signal. The guidance describes a visual judgement; the 20 % is this lab’s rule. A hole smaller than the pixel cannot be resolved.'),
      h('li', null, 'Low contrast: ten spokes of three discs on each of slices 8 to 11. A disc counts as seen when its mean differs from the ring around it by at least four standard errors of the noise (this lab’s rule; the contrasts and sizes of the discs are also this lab’s own). A spoke is complete when all three are seen. It uses the known positions, so it is for the simulated phantom only.'),
      h('li', null, 'Normal signal-to-noise is set at about 110 at 1.5 T, rising in proportion to field strength, and the centre of the phantom is brightened by the receive profile (13 % per tesla of field): both are typical teaching values, not measurements.'),
      h('li', null, 'Signal-to-noise: the single-image method divides the background standard deviation by 0.655; the difference method is √2 × mean ÷ SD of the difference of two identical scans.')]), { id: 'mrphys-qa-assume-list' }), { id: 'mrphys-qa-assume' }));
    wb.panels.appendChild(ui.panel('Which faults move which tests', h('div', null,
      h('p', { text: 'Each fault has a test of its own, and a few real couplings:' }),
      h('ul', { class: 'mrphys-lims', id: 'mrphys-qa-couplings' }, [
        h('li', null, 'Gradient miscalibration moves both geometric tests. It leaves uniformity, ghosting and resolution alone.'),
        h('li', null, 'Coil non-uniformity moves uniformity first. It does not move ghosting; the single-image signal-to-noise is almost unchanged.'),
        h('li', null, 'Ghosting moves the ghosting ratio. The ghost overlaps the edges of the phantom, so uniformity falls by a little as well. In a magnitude image a small ghost reads low by about the noise floor (1.25 sigma divided by the signal), about 1 % at the normal signal-to-noise, so a 2 % ghost can read about 1.2 %.'),
        h('li', null, 'A wrong slice thickness moves the ramps and, because signal is proportional to thickness, signal-to-noise with it: a thicker slice reads a higher signal-to-noise, and a much thinner one can pull the low-contrast count below its limit.'),
        h('li', null, 'A slice offset moves the bar-length differences. On slice 11 it also fades the low-contrast spokes, which is why the guidance advises 4 mm.'),
        h('li', null, 'Low signal-to-noise moves signal-to-noise and the low-contrast count first; it also widens the extremes of the uniformity windows a little.'),
        h('li', null, 'Loss of resolution moves the resolution test. At 1.5 T it also fades the smallest low-contrast discs enough to move that count.')])), { id: 'mrphys-qa-coupling-panel' }));
    runTests(false);
    return function leave() { if (st.job) st.job.stop(); };
  }

  // ---------------------------------------------------------------- set-up 3: the weekly record
  function weeklyPage(wb, ctx) {
    const ui = BL.ui;
    ctx.keep({}); if (ctx.fresh) { ctx.set('wq', undefined); ctx.set('wcase', undefined); }
    const q0 = ctx.get('wq', 'diameter'), st = { caseNo: ctx.get('wcase', 1), q: q0, rec: null, an: null, answered: false, fit: false, week: 26, fault: '' };
    wb.notice(h('p', { class: 'mrphys-text', id: 'mrphys-qa-notice', text: NOTICE }));
    const chart = BL.mrphys.chart(ctx, 'mrphys-qa-wchart');
    BL.mrphys.panes(wb, [{ id: 'record', title: 'A year of weekly results', short: 'Record', chart: chart, caption: 'Shaded: the control limits, made from weeks 1 to 8.' }]);
    wb.trace({ chart: chart });
    const tbl = ui.table({ id: 'mrphys-qa-wtable', caption: 'Each quantity against its baseline', columns: [{ key: 'q', label: 'Quantity' }, { key: 'base', label: 'Baseline (weeks 1 to 8)' }, { key: 'ctl', label: 'Control limits (± 3 SD)' }, { key: 'first', label: 'First week outside', cellId: r => 'mrphys-qa-wfirst-' + r.key }, { key: 'last', label: 'Latest week' }], dense: true });
    const fb = h('div', { id: 'mrphys-qa-wfeedback' }), tell = (box, t) => { if (box) box.textContent = t; ui.announce(t); wb.status(t); };
    const tiles = { n: ui.tile({ id: 'mrphys-qa-wtile-out', label: 'Quantities outside control limits', value: null, sub: 'by the end of the year' }), q: ui.tile({ id: 'mrphys-qa-wtile-first', label: 'First to leave its limits', value: null, sub: 'and the week it did' }), acc: ui.tile({ id: 'mrphys-qa-wtile-acc', label: 'Beyond an accreditation limit', value: null, sub: 'by the end of the year' }) };
    wb.strip.set([tiles.n, tiles.q, tiles.acc], { lead: 0 });
    function load() { st.rec = wk.generate(st.caseNo * 3 + 1); st.an = wk.analyse(st.rec); st.answered = false; BL.clear(fb); }
    function outside(q) { const d = st.rec.quantities[q.key]; for (let w = wk.BASE_WEEKS; w < wk.WEEKS; w++) if (d.values[w] < d.limits.lo || d.values[w] > d.limits.hi) return w + 1; return null; }
    function accBreach(q) { const d = st.rec.quantities[q.key]; return d.values.some(v => q.acc.some((a, i) => (q.acc.length === 2 ? (i === 0 ? v < a.y : v > a.y) : (q.key === 'piu' ? v < a.y : v > a.y)))); }
    function draw() {
      const q = wk.QUANTITIES.find(x => x.key === st.q), d = st.rec.quantities[q.key], pts = d.values.map((v, i) => [i + 1, v]);
      const flat = (y) => [[1, y], [wk.WEEKS, y]];
      const series = [{ name: q.label, color: '--s1', pts: pts, type: 'line', markers: true },
        { name: 'Baseline mean, with control limits', color: '--s2', dash: [5, 3], pts: flat(d.baseline.mean), band: [[1, d.limits.lo, d.limits.hi], [wk.WEEKS, d.limits.lo, d.limits.hi]] }];
      q.acc.slice(0, 2).forEach((a, i) => series.push({ name: i === 0 ? 'Accreditation limit' : 'Accreditation limit (other side)', color: '--s3', dash: [2, 3], pts: flat(a.y) }));
      // the axis closes on the limits and the results: a control chart that starts at zero hides the change it is read for
      const ys = d.values.concat([d.limits.lo, d.limits.hi], q.acc.slice(0, 2).map(a => a.y)), yLo = Math.min.apply(null, ys), yHi = Math.max.apply(null, ys);
      const marks = [];
      if (st.fit && st.an.found[q.key]) marks.push({ x: st.an.found[q.key].start, label: 'Change estimate', color: '--s4' });
      if (st.answered) marks.push({ x: st.rec.week, label: 'Change began' });
      chart.set({ x: { label: 'Week', min: 1, max: wk.WEEKS }, y: { label: q.label, unit: q.unit, min: Math.max(0, yLo - 0.15 * (yHi - yLo)) }, series: series, marks: marks, legendAlways: true, label: 'Weekly ' + q.label.toLowerCase() + ' over a year, with the baseline and its control limits', empty: 'No data' });
    }
    function table() {
      tbl.setRows(wk.QUANTITIES.map(q => { const d = st.rec.quantities[q.key], f = outside(q); return { key: q.key, q: h('span', null, q.label + (q.unit ? ' (' + q.unit + ')' : '')), base: f1(d.baseline.mean, q.digits) + ' ± ' + f1(d.baseline.sd, q.digits + 1), ctl: f1(d.limits.lo, q.digits) + ' to ' + f1(d.limits.hi, q.digits), first: f === null ? 'None' : 'Week ' + f, last: f1(d.values[wk.WEEKS - 1], q.digits) }; }));
      const outs = wk.QUANTITIES.map(q => [q, outside(q)]).filter(x => x[1] !== null).sort((a, b) => a[1] - b[1]);
      tiles.n.update({ value: outs.length, state: outs.length ? 'warn' : 'good', stateLabel: outs.length ? 'Check' : 'Pass', sub: 'of ' + wk.QUANTITIES.length });
      tiles.q.update({ value: outs.length ? outs[0][0].label : 'None', sub: outs.length ? 'week ' + outs[0][1] : 'every quantity stayed inside' });
      const nacc = wk.QUANTITIES.filter(q => q.acc.length && accBreach(q)).length;
      tiles.acc.update({ value: nacc, state: nacc ? 'bad' : 'good', stateLabel: nacc ? 'Fail' : 'Pass', sub: 'by week ' + wk.WEEKS });
    }
    function refresh() {
      draw(); table(); qDesc.update();
      const q = wk.QUANTITIES.find(x => x.key === st.q), f = outside(q);
      wb.status(q.label + (f === null ? ' stays inside its control limits all year.' : ' first leaves its control limits in week ' + f + '.'));
    }
    const caseNo = ui.number({ id: 'mrphys-qa-wcase', label: 'Case number (a different year each time)', min: 1, max: 99, step: 1, value: st.caseNo, decimals: 0, onChange: v => { st.caseNo = Math.round(v); ctx.set('wcase', st.caseNo); load(); refresh(); } });
    const qSel = ui.select({ id: 'mrphys-qa-wq', label: 'Quantity shown', items: wk.QUANTITIES.map(q => [q.key, q.label]), value: st.q, onChange: v => { st.q = v; ctx.set('wq', v); refresh(); if (v !== q0) mis.step(MID.weekly, 0); } });
    const qDesc = { update() { const q = wk.QUANTITIES.find(x => x.key === st.q); BL.clear(qCrit); qCrit.appendChild(h('span', null, 'Accreditation limit: ' + q.accText + '. ', BL.mrphys.cite(q.ref, q.where))); } };
    const qCrit = h('p', { class: 'mrphys-text', id: 'mrphys-qa-wcrit' });
    const fitTog = ui.toggle({ id: 'mrphys-qa-wfit', label: 'Show the change-point estimate (a hint)', value: false, onChange: v => { st.fit = v; draw(); } });
    const weekIn = ui.number({ id: 'mrphys-qa-wweek', label: 'The week the scanner changed', min: 1, max: wk.WEEKS, step: 1, value: st.week, decimals: 0, onChange: v => { const w = Math.round(v), moved = w !== st.week; st.week = w; if (moved) mis.step(MID.weekly, 1); } });
    const faultSel = ui.select({ id: 'mrphys-qa-wfault', label: 'The fault', items: [['', 'Choose a fault']].concat(wk.FAULTS.map(f => [f.id, f.name])), value: '', onChange: v => { st.fault = v; if (v) mis.step(MID.weekly, 2); } });
    const check = ui.button({ id: 'mrphys-qa-wcheck', label: 'Check my answer', icon: 'check', onClick: () => {
      if (!faultSel.value) { tell(fb, 'Choose a fault first.'); return; }
      st.week = Math.round(weekIn.value); st.answered = true;
      const t = st.rec, f = wk.FAULTS.find(x => x.id === t.fault), okF = faultSel.value === t.fault, err = Math.abs(st.week - t.week);
      mis.step(MID.weekly, 1); mis.step(MID.weekly, 3);
      BL.clear(fb);
      const stars = okF ? (err <= 1 ? 3 : err <= 3 ? 2 : 1) : 0;
      fb.appendChild(ui.callout(stars === 3 ? 'good' : stars ? 'tip' : 'warn',
        (okF ? 'The fault was ' + f.name.toLowerCase() + '. ' : 'The fault was ' + f.name.toLowerCase() + ', not what you chose. ') + (t.shape === 'drift' ? 'It crept in from week ' + t.week + ' over about ' + t.rampWeeks + ' weeks. ' : 'It began in week ' + t.week + '. ') + (err === 0 ? 'You found the week.' : 'You were ' + err + ' week' + (err > 1 ? 's' : '') + ' ' + (st.week > t.week ? 'late' : 'early') + '.') + ' ' + f.text, { title: stars === 3 ? 'Well found' : stars ? 'Close' : 'Not quite' }));
      tell(null, 'The fault was ' + f.name.toLowerCase() + ', from week ' + t.week + '. ' + (okF ? 'You named it' : 'You chose another') + (err === 0 ? ' and found the week.' : ' and were ' + err + ' week' + (err > 1 ? 's' : '') + (st.week > t.week ? ' late.' : ' early.')));
      if (stars) { mis.done(MID.weekly, { stars: stars, value: err, unit: 'weeks', note: f.name + ', ' + err + ' week(s) out' }); if (stars === 3 && ctx.alive()) ui.celebrate(fb, 'big'); }
      draw();
    } });
    wb.rail.appendChild(ui.group('Which year', [caseNo, qSel, qCrit, fitTog], { id: 'mrphys-qa-wg-year' }));
    wb.rail.appendChild(more('Your answer', [weekIn, faultSel, check, h('div', { class: 'wide' }, fb)], { id: 'mrphys-qa-wg-answer', hint: 'The record is 52 weeks of results from one phantom on one scanner at 1.5 T. The control limits are the mean and three standard deviations of weeks 1 to 8, a statistical choice made in this lab (typical), not a published criterion.' }));
    wb.panels.appendChild(ui.panel('Each quantity against its baseline', [tbl, h('p', { class: 'mrphys-text' }, 'Control limits are made from the baseline weeks; the accreditation limits are drawn where the document gives one. ', BL.mrphys.cite(ACR, ''), ' ', BL.mrphys.cite(AAPM, ''))], { id: 'mrphys-qa-wtable-panel', span: 'all' }));
    wb.panels.appendChild(ui.panel('How to read the record', h('ul', { class: 'mrphys-lims' }, [
      h('li', null, 'A single point outside the control limits is a prompt to repeat the test. A run of points on one side of the baseline is a change.'),
      h('li', null, 'The change usually shows first in one quantity. Check which others move with it: signal-to-noise follows thickness, and uniformity and signal fall together with a coil.'),
      h('li', null, 'A drift crosses the control limits long before it crosses the accreditation limit. That is the reason for baselines.'),
      h('li', null, 'The record is generated from the same fault models as the simulated phantom, with measurement scatter from a seeded generator. It is not data from any scanner.')]), { id: 'mrphys-qa-wread' }));
    load(); refresh();
    return function leave() { };
  }

  // ---------------------------------------------------------------- set-up 4: the trainee's own phantom images
  const OWN_TYPES = [['uni', 'Uniform section'], ['uni2', 'Repeat of the uniform section (same settings)'], ['s5', 'Geometry section (slice 5, diameters)'], ['sag', 'Sagittal localiser (length)'], ['s1', 'Slice 1 (ramps, bars, resolution)'], ['s11', 'Slice 11 (bars)']];
  function ownPage(wb, ctx) {
    const ui = BL.ui, imp = BL.importer, own = qa.page.own;
    const st = ctx.keep({ B0: 1.5, weighting: 't1', cx: null, cy: null, r: null, ox: 0, oy: 0, an: null, sel: 0, job: null }, { an: null, job: null });
    const view = ctx.own(BL.mrphys.imageView(null, { id: 'mrphys-qa-own-view', label: 'Your phantom image', unit: 'a.u.', empty: 'Load phantom images, or a sample set.', overlay: (c, s, V) => { if (own.items.length) marks(c, s, V); } }));
    const marks = overlayFor(() => (st.an && own.items[st.sel] ? st.an.regions[kindOf(own.items[st.sel])] || [] : []), () => true);
    BL.mrphys.panes(wb, [{ id: 'own', title: 'Your phantom image', short: 'Image', pic: view }]);
    wb.notice(h('p', { class: 'mrphys-text', id: 'mrphys-qa-notice', text: NOTICE }));
    const kindOf = it => ({ uni: 'uni', uni2: 'uni2', s5: 's5', sag: 'sag', s1: 's1', s11: 's11' }[it.type]);
    const results = ctx.own(resultsTable('mrphys-qa-own-results', qa.rows({}, { B0: st.B0, weighting: st.weighting })));
    const aapm = aapmTable('mrphys-qa-own-aapm', qa.aapmRows({}, { B0: st.B0 }));
    const listBox = h('div', { id: 'mrphys-qa-own-list', class: 'mrphys-fields' });
    const info = h('span', { id: 'mrphys-qa-own-info', text: 'No image loaded.' }), tFail = ui.tile({ id: 'mrphys-qa-own-tile-fails', label: 'Tests failed', value: null, format: x => String(x), sub: 'load an image first' }), tDone = ui.tile({ id: 'mrphys-qa-own-tile-done', label: 'Tests your images allow', value: 0, format: x => String(x), sub: 'of ' + qa.rows({}, { B0: 1.5, weighting: 't1' }).length }), tImgs = ui.tile({ id: 'mrphys-qa-own-tile-images', label: 'Images loaded', value: 0, format: x => String(x), sub: 'held in this browser only' });
    const drop = h('div', { id: 'mrphys-qa-own-drop' });
    wb.status(info); wb.strip.set([tFail, tDone, tImgs], { lead: 0 });
    function count(rows) {
      const done = rows.filter(r => r.state !== 'missing'), bad = done.filter(r => r.state === 'fail').length, graded = done.filter(r => r.state !== 'none').length;
      tImgs.update({ value: own.items.length }); tDone.update({ value: done.length });
      tFail.update({ value: graded ? bad : null, state: graded ? (bad ? 'bad' : 'good') : '', stateLabel: bad ? 'Fail' : 'Pass', sub: graded ? 'of ' + graded + ' with a criterion' : 'load an image first' });
    }
    function toImg(it) { const dx = it.dx || 1; return { data: it.res.data, nx: it.res.width, ny: it.res.height, dx: dx, dy: it.dy || dx }; }
    function analyse() {
      const images = {};
      for (const it of own.items) { const k = kindOf(it); if (k && !images[k]) images[k] = toImg(it); }
      const centre = { cx: st.cx, cy: st.cy, r: st.r };
      st.an = qa.analyse({ images: images, B0: st.B0, weighting: st.weighting, sim: false }, { centre: centre, offset: { x: st.ox, y: st.oy } });
      results.update(st.an.rows); aapm.update(qa.aapmRows(st.an.raw, { B0: st.B0 }));
      qa.page.last = { id: ++qa.page.runs, own: true, an: st.an, rows: st.an.rows }; count(st.an.rows); showSel();
    }
    function showSel() {
      const it = own.items[st.sel];
      if (!it) { info.textContent = 'No image loaded.'; view.clear(); return; }
      const im = toImg(it); view.set(im);
      info.textContent = it.name + ': ' + im.nx + ' × ' + im.ny + ' pixels of ' + f1(im.dx, 3) + ' mm' + (it.sample ? ' (a simulated sample)' : '') + '.';
    }
    function list() {
      BL.clear(listBox);
      own.items.forEach((it, i) => {
        const row = h('div', { class: 'mrphys-stack', id: 'mrphys-qa-own-row-' + i });
        const sel = ui.select({ id: 'mrphys-qa-own-type-' + i, label: (i + 1) + '. ' + it.name, items: OWN_TYPES, value: it.type, onChange: v => { it.type = v; analyse(); } });
        row.appendChild(sel);
        if (!it.res.spacing) row.appendChild(ui.number({ id: 'mrphys-qa-own-px-' + i, label: 'Pixel size (the file gives none)', unit: 'mm', min: 0.05, max: 5, step: 0.05, value: it.dx || 1, decimals: 2, onChange: v => { it.dx = v; it.dy = v; analyse(); } }));
        row.appendChild(ui.button({ id: 'mrphys-qa-own-show-' + i, label: 'Show', kind: 'quiet', onClick: () => { st.sel = i; showSel(); } }));
        listBox.appendChild(row);
      });
    }
    function add(res, o) {
      if (res.privacy && res.privacy.identifiers) BL.toast(imp.IDENTIFIER_NOTICE);
      const sp = res.spacing && res.spacing[0] > 0 ? res.spacing : null, n = own.items.length;
      const type = o && o.type ? o.type : (['uni', 'uni2', 's5', 'sag', 's1', 's11'][n] || 'uni');
      const name = res.privacy && res.privacy.identifiers ? 'Image ' + (n + 1) : String(res.name || 'Image ' + (n + 1)).slice(0, 60);
      own.items.push({ name: name, res: res, type: type, dx: sp ? sp[0] : 1, dy: sp ? sp[1] || sp[0] : 1, sample: !!(o && o.sample) });
      st.sel = own.items.length - 1; try { imp.remember('mrqa', res, false); } catch (e) { /* kept for the session only */ }
      list(); analyse();
    }
    function clearAll() { own.items.length = 0; st.sel = 0; st.an = null; try { imp.forget('mrqa'); } catch (e) { /* none */ } list(); results.update(qa.rows({}, { B0: st.B0, weighting: st.weighting })); aapm.update(qa.aapmRows({}, { B0: st.B0 })); count([]); showSel(); }
    imp.dropZone(drop, { accept: ['image'], multiple: true, hint: 'Drop phantom images here, or press Enter to choose files', onData: r => add(r) });
    const sampleImg = () => { const P = Object.assign(sim.defaults(1.5), { N: 128, fov: 250, seed: 4242 }); const im = sim.slice('uni', P); return { kind: 'image', name: 'Sample uniform phantom (simulated)', width: im.nx, height: im.ny, data: im.data, spacing: [im.dx, im.dy], meta: { format: 'synthetic', sample: true }, privacy: { identifiers: false, count: 0 } }; };
    const loadBtn = ui.button({ id: 'mrphys-qa-own-load', label: 'Load images', icon: 'image', kind: 'primary', onClick: () => imp.open({ accept: ['image'], title: 'Load phantom images', help: 'Use images of a phantom only. Load the uniform section, a repeat of it, and any of the other sections; say what each is afterwards.', sample: sampleImg, onData: r => add(r, { sample: !!r.fromSample }) }) });
    const sampleSet = (name, faults) => () => {
      if (st.job) st.job.stop();
      const P = Object.assign(sim.defaults(1.5), faults, { seed: 31337, N: 256, fov: 250 }), gen = sim.steps(P, ['uni', 'uni2', 's5', 'sag', 's1', 'lc11']);
      clearAll();
      st.job = ctx.work(() => {
        const r = gen.next();
        if (!r.done) { info.textContent = 'Making the sample: ' + r.value.label + '.'; return false; }
        const types = { uni: 'uni', uni2: 'uni2', s5: 's5', sag: 'sag', s1: 's1', lc11: 's11' };
        for (const k of Object.keys(r.value.images)) { const im = r.value.images[k]; add({ kind: 'image', name: name + ': ' + sim.LABEL[k], width: im.nx, height: im.ny, data: im.data, spacing: [im.dx, im.dy], privacy: { identifiers: false, count: 0 } }, { type: types[k], sample: true }); }
        st.sel = 0; showSel(); return true;
      }, { budget: 9 });
    };
    const sampleA = ui.button({ id: 'mrphys-qa-own-sample-a', label: 'Sample set A: a healthy scanner', kind: 'quiet', onClick: sampleSet('Sample A', {}) });
    const sampleB = ui.button({ id: 'mrphys-qa-own-sample-b', label: 'Sample set B: ghosting and a tilted coil', kind: 'quiet', onClick: sampleSet('Sample B', { ghost: 4, shade: 20, gscale: 1.0 }) });
    const clearBtn = imp.clearButton('mrqa', () => clearAll());
    clearBtn.id = 'mrphys-qa-own-clear';
    const numF = (id, label, unit, min, max, step, key, empty) => ui.number({ id: 'mrphys-qa-own-' + id, label: label, unit: unit, min: min, max: max, step: step, value: st[key], decimals: 1, empty: empty, onChange: v => { st[key] = isFinite(v) ? v : null; analyse(); } });
    const fieldSel = ui.select({ id: 'mrphys-qa-own-field', label: 'Field strength of your scanner', numeric: true, items: [[1, 'Under 1.5 T'], [1.5, '1.5 T to under 3 T'], [3, '3 T']], value: st.B0, onChange: v => { st.B0 = v; analyse(); } });
    const wtSeg = ui.seg({ id: 'mrphys-qa-own-weighting', label: 'Series', items: [['t1', 'T1-weighted'], ['t2', 'T2-weighted']], value: st.weighting, onChange: v => { st.weighting = v; analyse(); } });
    const auto = ui.button({ id: 'mrphys-qa-own-auto', label: 'Find the phantom again (automatic)', kind: 'quiet', onClick: () => { st.cx = st.cy = st.r = null; st.ox = st.oy = 0; for (const k of ['cx', 'cy', 'r', 'ox', 'oy']) { const e = document.getElementById('mrphys-qa-own-' + k); if (e) e.value = ''; } analyse(); } });
    wb.own(loadBtn);
    wb.rail.appendChild(ui.group('Your images', [drop, h('div', { class: 'mrphys-stack' }, sampleA, sampleB, clearBtn), listBox, imp.privacyNote(), h('p', { class: 'mrphys-text', id: 'mrphys-qa-own-only', text: 'Only phantom images belong here. Do not load images of a person.' })], { id: 'mrphys-qa-og-images' }));
    wb.rail.appendChild(more('Criteria to apply', [fieldSel, wtSeg], { id: 'mrphys-qa-og-criteria' }));
    wb.rail.appendChild(ui.group('Adjust the regions', [numF('cx', 'Phantom centre, x', 'mm', -500, 500, 0.5, 'cx', 'auto'), numF('cy', 'Phantom centre, y', 'mm', -500, 500, 0.5, 'cy', 'auto'), numF('r', 'Phantom radius', 'mm', 10, 500, 0.5, 'r', 'auto'), numF('ox', 'Shift of the feature regions, x', 'mm', -100, 100, 0.5, 'ox'), numF('oy', 'Shift of the feature regions, y', 'mm', -100, 100, 0.5, 'oy'), auto], { id: 'mrphys-qa-og-regions', collapsible: true, open: false }));
    wb.rail.appendChild(ui.group('Display', [view.controls()], { collapsible: true, open: false }));
    wb.panels.appendChild(ui.panel('Before you load anything', [ui.callout('note', h('div', null, h('p', null, 'Load phantom images only. They stay in this browser and nothing is uploaded; "Clear my data" removes them. ', imp.privacyNote()),
      h('p', null, 'The page ', h('a', { href: '#imaging-own', id: 'mrphys-qa-own-link' }, 'Your own MR phantom images'), ' measures uniformity, signal-to-noise and the distortion of a grid phantom. This page runs the accreditation-style tests; for a grid phantom’s distortion use that page.')), { title: 'Phantom images only' }), ui.disclosure('What the analysis assumes', h('ul', { class: 'mrphys-lims', id: 'mrphys-qa-own-assume-list' }, ASSUME.map(t => h('li', { text: t }))), { id: 'mrphys-qa-own-assume', open: true })], { id: 'mrphys-qa-own-notes', span: 'all' }));
    wb.panels.appendChild(ui.panel('Results of each test beside its criterion', [results, h('p', { class: 'mrphys-text' }, 'A test that needs an image you have not loaded says so. Low-contrast detectability is for the simulated phantom only. ', BL.mrphys.cite(ACR, ''))], { id: 'mrphys-qa-own-results-panel', span: 'all' }));
    wb.panels.appendChild(ui.panel('AAPM Report 100 acceptance targets', aapm, { id: 'mrphys-qa-own-aapm-panel', span: 'all' }));
    list(); if (own.items.length) analyse(); else showSel();
    return function leave() { if (st.job) st.job.stop(); };
  }

  // ================================================================ registration
  (BL.MRPARTS = BL.MRPARTS || []).push({
    id: 'qa', order: 9, title: 'Quality assurance', tab: 'Quality assurance',
    blurb: 'Run the accreditation-style phantom tests on a simulated phantom with faults, and read a year of weekly results for the week the scanner changed.',
    purpose: 'A simulated phantom modelled on the published description of the ACR large phantom, with the tests an accreditation programme asks for, each shown beside its criterion and its source. Set faults, run the tests, name a hidden fault, find the change in a weekly record, or run the same tests on your own phantom images.',
    limits: 'This is a simulated phantom, not a scan. Images are made from simple shapes, with blur, a ghost and noise added in k-space, and they are not images from any scanner or coil. The phantom follows the published description only in its size and the kinds of feature each test uses; the positions of the features are this lab’s own. Resolution and low-contrast scoring use automatic rules (a dip of 20 % of the liquid signal; four standard errors) in place of the visual judgement in the guidance, and low contrast uses the known positions of the spokes, so it is for the simulated phantom only. The weekly record is generated from the same fault models. Criteria come from the ACR document dated 19 October 2022 and from AAPM Report 100: use the current documents and your site’s procedures. Nothing here is clinical advice. This program is not affiliated with or endorsed by the ACR.',
    about() {
      return [h('p', null, 'Quality assurance of an MR scanner means measuring the same phantom the same way, week after week, and acting when the numbers move. Accreditation programmes set limits for a few tests; a site also sets action levels from its own baseline, which catch a drift long before a limit.'),
        h('p', null, 'The simulated phantom is a water-filled cylinder 190 mm across and 148 mm long with inserts: two crossed ramps for slice thickness, a bar pair for slice position, arrays of small holes for resolution, and spokes of faint discs for low contrast. Each fault is applied where the physics applies it: a gradient error scales distances, a coil tilt multiplies the signal, ghosting scales alternate k-space lines, blur filters k-space, and noise is added to k-space before the transform back to an image.'),
        h('p', null, 'Source for the criteria: ', BL.mrphys.cite(ACR, ''), ' ', BL.mrphys.cite(AAPM, ''))];
    },
    presets: [
      { id: 'qa-phantom', title: 'Phantom tests with faults', hint: 'Set faults on the simulated phantom and run the tests' },
      { id: 'qa-mystery', title: 'Name the hidden fault', hint: 'Read the results and name the fault' },
      { id: 'qa-weekly', title: 'Weekly record: find the change', hint: 'A year of weekly results with one change in it' },
      { id: 'qa-own', title: 'Your own phantom images', hint: 'Run the same tests on phantom images you load' }],
    enter(wb, presetId, ctx) {
      const id = presetId || 'qa-phantom';
      if (id === 'qa-weekly') return weeklyPage(wb, ctx);
      if (id === 'qa-own') return ownPage(wb, ctx);
      return phantomPage(wb, id, ctx);
    },
  });

})();
