/* Beamline Lab: the figures of the lessons on treatment planning, radiobiology, positioning and brachytherapy.
 * Every curve comes from a model of the program or from a formula that the lesson states; the words take their numbers
 * from the arrays that are drawn. */
(function () {
  'use strict';
  const BL = window.BL, fmt = BL.fmt;
  if (!BL.figure) return;
  const X = id => BL.beams.get(id), fix = (v, d) => fmt.fix(v, d);
  const DEPTH = max => ({ label: 'Depth', unit: 'cm', min: 0, max: max });
  const DOSE = max => ({ label: 'Dose (% of maximum)', unit: '%', min: 0, max: max || 105 });
  // an outline made of short lines, in the units of a picture
  const ellipse = (cx, cy, rx, ry, text) => Array.from({ length: 28 }, (_, i) => {
    const a = 2 * Math.PI * i / 28, b = 2 * Math.PI * (i + 1) / 28, m = { line: [cx + rx * Math.cos(a), cy + ry * Math.sin(a), cx + rx * Math.cos(b), cy + ry * Math.sin(b)] };
    if (text && i === 0) m.text = text;
    return m;
  });
  // random numbers that are the same every time (a Park and Miller generator)
  const random = seed => { let s = seed; return () => (s = (s * 48271) % 2147483647) / 2147483647; };

  // ------------------------------------------------------------------ Monte Carlo itself
  BL.figure({
    lesson: 'montecarlo', section: 'Uncertainty', after: 1, lab: 'tps-mcnoise',
    caption: 'Depth of the first interaction of 1 MeV photons in water, sampled history by history (bars), with the exact exponential. A hundred times more histories make the scatter ten times smaller.',
    draw: F => {
      const w = BL.B.MATS[BL.ID.water], mu = w.muRho(1) * w.rho, W = 5, NB = 10, end = W * NB;
      const p = i => Math.exp(-mu * W * i) - Math.exp(-mu * W * (i + 1));
      const run = (N, seed) => { const u = random(seed), n = new Array(NB).fill(0); for (let i = 0; i < N; i++) { const s = -Math.log(u()) / mu; if (s < end) n[Math.floor(s / W)]++; } return n.map((v, i) => [(i + 0.5) * W, 100 * v / N]); };
      const exact = F.curve(x => 100 * (Math.exp(-mu * (x - W / 2)) - Math.exp(-mu * (x + W / 2))), W / 2, end - W / 2, 80), a = run(100, 7), b = run(10000, 11), P = p(0), sd = N => 100 * Math.sqrt(P * (1 - P) / N);
      const one = (label, pts) => ({ label: label, x: DEPTH(end), y: { label: 'Photons in each 5 cm (%)', unit: '%', min: 0, max: 40 }, series: [{ name: 'sampled', pts: pts, type: 'bars' }, { name: 'exact', pts: exact }] });
      return {
        chart: [one('100 histories', a), one('10 000 histories', b)],
        words: 'The exact share of the first 5 cm is ' + F.n(100 * P, 1, '%') + '. A run of 100 histories typically misses it by ' + F.n(sd(100), 1) + ' percentage points (one standard deviation, ' + F.n(sd(100) / P, 0, '%') + ' of the value), a run of 10 000 by ' + F.n(sd(10000), 2) + ' points (' + F.n(sd(10000) / P, 1, '%') + '). These runs gave ' + F.n(a[0][1], 1, '%') + ' and ' + F.n(b[0][1], 1, '%') + '.',
      };
    },
  });

  // ------------------------------------------------------------------ dose algorithms
  BL.figure({
    lesson: 'tpsalgorithms', section: 'Model-based algorithms: pencil beam and convolution/superposition', after: 3, lab: 'tps-lung',
    caption: 'Depth dose of a narrow 6 MV beam (a strip 3 cm wide, SSD 100 cm) through water, 8 cm of lung (0.25 g/cm³) and water. Correcting for path length alone misses the electrons that leave the beam in lung.',
    draw: F => {
      const T = BL.tpscalc, S = {}, h = 0.5, nx = 24, ny = 42, z0 = 5, z1 = 13, rl = 0.25, sad = 100;
      for (const q of T.SETTINGS) S[q.key] = q.def;
      S.tune = 0; S.cones = 16; S.econA = 0;                                       // no electrons from the head: they matter at the surface only
      const P = T._.phys('x6'), ph = Object.assign(Object.create(P), { tabs: Object.assign({}, P.tabs, { 'ec1.0000_1.0000_1.0000_1.0000': 0 }) }), beam = { beam: 'x6', gantry: 0, iso: [nx * h / 2, 0], width: 3, mu: 100 };
      const run = f => {
        const rho = new Float32Array(nx * ny); for (let i = 0; i < nx * ny; i++) rho[i] = f((Math.floor(i / nx) + 0.5) * h);
        const d = T._.computeBeamRaw({ nx: nx, ny: ny, h: h, rho: rho }, rho, beam, ph, S, 'ccc', h);
        return Array.from({ length: ny }, (_, j) => [(j + 0.5) * h, (d[j * nx + nx / 2] + d[j * nx + nx / 2 - 1]) / 2]);
      };
      const water = run(() => 1), lung = run(d => (d >= z0 && d < z1 ? rl : 1)), top = F.peak(water)[1], eff = z => z - (1 - rl) * Math.max(0, Math.min(z, z1) - z0);
      const cut = pts => pts.filter(p => p[0] <= 20).map(p => [p[0], 100 * p[1] / top]), sup = cut(lung);
      const path = cut(water.map(p => { const e = eff(p[0]); return [p[0], (e <= water[0][0] ? water[0][1] : F.at(water, e)) * Math.pow((sad + e) / (sad + p[0]), 2)]; })), mid = 11;
      const a = F.at(path, mid), b = F.at(sup, mid);
      return {
        chart: { x: DEPTH(20), y: { label: 'Dose (% of maximum in water)', unit: '%', min: 0, max: 105 }, series: [{ name: 'superposition', pts: sup }, { name: 'path length only', pts: path, dash: true }], zones: [{ x0: z0, x1: z1, label: 'lung' }],
          rings: [{ s: 0, x: mid, text: 'in lung', value: fix(b, 0) + '%' }] },
        words: 'In the lung, at ' + F.n(mid, 0, 'cm') + ' depth, the path length method gives ' + F.n(a, 0, '%') + ' and superposition ' + F.n(b, 0, '%') + ': the first is ' + F.n(100 * (a / b - 1), 0, '%') + ' too high. Beyond the lung the two come together again, at ' + F.n(F.at(path, 18), 0, '%') + ' and ' + F.n(F.at(sup, 18), 0, '%') + ' at 18 cm.',
      };
    },
  });

  // ------------------------------------------------------------------ conformal planning
  const BOX = { w: 32, h: 22 };                                                       // the water block of the maps, cm
  // 6 MV fields of 8 cm with the isocentre in the middle of the block: the dose of the field from the top and of the field
  // from the left, each with 1 at the isocentre; the other two sides are their mirror images
  function boxMaps(dx) {
    const m = X('x6'), nx = Math.round(BOX.w / dx), ny = Math.round(BOX.h / dx), T = new Float64Array(nx * ny), L = new Float64Array(nx * ny);
    // the dose on the axis at every depth; the off-axis ratio, which changes slowly, at every 4 cm and in between by straight lines
    const field = (H, nz, nu) => {
      const o = { fx: 8, ssd: 100 - H }, c = m.dose(0, 0, H, o), step = 4, K = Math.ceil(nz * dx / step) + 1, ax = Array.from({ length: nz }, (_, k) => m.dose(0, 0, (k + 0.5) * dx, o) / c);
      const row = Array.from({ length: K }, (_, q) => { const z = q * step + 0.5, a = m.dose(0, 0, z, o); return Array.from({ length: nu }, (_, i) => m.dose((i + 0.5) * dx - nu * dx, 0, z, o) / a); });
      return (i, k) => { const t = Math.min(K - 1.001, Math.max(0, ((k + 0.5) * dx - 0.5) / step)), q = t | 0, f = t - q; return ax[k] * (row[q][i] * (1 - f) + row[q + 1][i] * f); };
    };
    const ft = field(BOX.h / 2, ny, nx / 2), fl = field(BOX.w / 2, nx, ny / 2);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      T[j * nx + i] = 2 * i < nx ? ft(i, j) : T[j * nx + nx - 1 - i];
      L[j * nx + i] = 2 * j < ny ? fl(j, i) : L[(ny - 1 - j) * nx + i];
    }
    const sum = f => { const o = new Float64Array(nx * ny); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) o[j * nx + i] = 100 * f(T[j * nx + i], T[(ny - 1 - j) * nx + i], L[j * nx + i], L[j * nx + nx - 1 - i]); return o; };
    return { w: nx, h: ny, sets: [['One field', sum(a => a)], ['Opposed pair', sum((a, b) => (a + b) / 2)], ['Four fields', sum((a, b, c, d) => (a + b + c + d) / 4)]] };
  }
  BL.figure({
    lesson: 'conformalplanning', section: 'Manual and 3D conformal photon planning', after: 1, lab: 'tps-opposed',
    caption: 'Dose of 8 cm wide 6 MV fields meeting in the middle of a water block 32 cm wide and 22 cm deep, each field with the same dose at the isocentre. The square, 8 cm wide, is where the fields meet. More directions lower the dose at every entrance.',
    draw: F => {
      const dx = 0.5, m = boxMaps(dx), v = (s, i, j) => s[1][j * m.w + i], top = s => v(s, m.w / 2, 2), side = s => v(s, 11, m.h / 2);
      return {
        pictures: m.sets.map((s, q) => ({ w: m.w, h: m.h, data: s[1], lo: 0, hi: 170, map: 'dose', title: s[0], note: q ? '' : '0 to 170% of the isocentre dose', marks: [{ box: [BOX.w / 2 / dx - 8, BOX.h / 2 / dx - 8, 16, 16] }] })),
        words: 'On the axis, 1.3 cm under the top surface, the dose is ' + F.n(top(m.sets[0]), 0, '%') + ' of the isocentre dose with one field, ' + F.n(top(m.sets[1]), 0, '%') + ' with two and ' + F.n(top(m.sets[2]), 0, '%') + ' with four. The four fields also give ' + F.n(side(m.sets[2]), 0, '%') + ' at 10 cm to the left of the centre, where the pair gives ' + F.n(side(m.sets[1]), 0, '%') + '.',
      };
    },
  });
  BL.figure({
    lesson: 'conformalplanning', section: 'Manual and 3D conformal photon planning', after: 2, lab: 'tps-opposed',
    caption: 'Highest dose on the axis of two equal opposed fields, divided by the dose at the midline, against the thickness of water. The fields are 15 × 15 cm at the isocentre in the middle. For a thick patient the higher energy keeps the pair more even.',
    draw: F => {
      const ratio = id => { const m = X(id); return Array.from({ length: 61 }, (_, q) => { const S = 10 + 0.4 * q, d = z => m.dose(0, 0, z, { fx: 15, ssd: 100 - S / 2 }), mid = 2 * d(S / 2); let hi = mid; for (let z = 1; z < 4.7; z += 0.3) hi = Math.max(hi, d(z) + d(S - z)); return [S, hi / mid]; }); }, a = ratio('x6'), b = ratio('x18');
      return {
        chart: { x: { label: 'Thickness', unit: 'cm', min: 10, max: 34 }, y: { label: 'Highest dose ÷ midline dose', unit: '', min: 1, max: 1.4 }, series: [{ name: '6 MV', pts: a }, { name: '18 MV', pts: b }], rings: [{ s: 0, x: 22, text: '22 cm', value: fix(F.at(a, 22), 2) }] },
        words: 'Through ' + F.n(22, 0, 'cm') + ' the hottest point gets ' + F.n(100 * (F.at(a, 22) - 1), 0, '%') + ' more than the midline at 6 MV and ' + F.n(100 * (F.at(b, 22) - 1), 0, '%') + ' more at 18 MV. Through ' + F.n(34, 0, 'cm') + ' it is ' + F.n(100 * (F.at(a, 34) - 1), 0, '%') + ' and ' + F.n(100 * (F.at(b, 34) - 1), 0, '%') + '.',
      };
    },
  });

  // ------------------------------------------------------------------ images for planning
  BL.figure({
    lesson: 'planimaging', section: 'Similarity metrics and the evaluation of a registration', after: 1, lab: 'imaging-registration',
    caption: 'A simulated head, one half as CT and one half as MR shows it, and how often each pair of grey values occurs (CT across, MR up). In register the pairs keep to a few places; after a shift they spread.',
    draw: F => {
      const I = BL.imaging, n = 96, B = 24, im = I.regImages('head', n, 0.01), mv = I.resample(im.mr, n, [{ dx: 6, dy: 0, th: 0 }]);
      const joint = g => { const J = new Float64Array(B * B); for (let i = 0; i < n * n; i++) { if (g[i] !== g[i]) continue; J[(B - 1 - Math.min(B - 1, Math.floor(g[i] * B))) * B + Math.min(B - 1, Math.floor(im.ct[i] * B))]++; } let m = 0; for (let i = 0; i < J.length; i++) { J[i] = Math.log(1 + J[i]); m = Math.max(m, J[i]); } return { J: J, m: m }; };
      const a = joint(im.mr), b = joint(mv), top = Math.max(a.m, b.m), pair = (t, q) => ({ w: B, h: B, data: q.J, lo: 0, hi: top, title: t, note: 'brighter: more pixels (log scale)', smooth: false });
      return {
        pictures: [{ w: n, h: n, data: Float64Array.from(im.ct, (v, i) => (i % n < n / 2 ? v : im.mr[i])), lo: 0, hi: 1, title: 'CT left, MR right', note: 'grey: signal, 0 to 1', marks: [{ line: [n / 2, 0, n / 2, n] }] }, pair('In register', a), pair('MR shifted', b)],
        words: 'The mutual information is ' + F.n(I.mutualInformation(im.ct, im.mr, B), 2, 'bits') + ' in register and ' + F.n(I.mutualInformation(im.ct, mv, B), 2, 'bits') + ' after a shift of ' + F.n(100 * 6 / n, 0, '%') + ' of the picture width. The bright bone of CT is dark on MR, so a direct comparison of grey values would fail.',
      };
    },
  });

  // ------------------------------------------------------------------ IMRT
  BL.figure({
    lesson: 'imrtplanning', section: 'The optimisation problem', after: 3, lab: 'mlc-inverse',
    caption: 'Two plans of five fields for one target and one organ in a simplified slice, after 40 rounds of optimisation and after 40 more with a weight on the organ. The weight bends the dose away from the organ and pushes it into other tissue.',
    draw: F => {
      const M = BL.mlc, pat = M.makePatient('one'), inf = M.buildInfluence(pat, 5, { nk: 14 }), n = pat.n, h = pat.h, T = pat.structs[0], O = pat.structs[1], S = 4, N = n * S;
      // the tissue outside the target and 1 cm around it
      const far = pat.normal.idx.filter(p => ((pat.X[p] - T.cx) / (T.rx + 1)) ** 2 + ((pat.Y[p] - T.cy) / (T.ry + 1)) ** 2 > 1).map(p => inf.slot[p]);
      // the dose on a grid four times finer, by straight lines between the points of the calculation, up to the true edge of the body
      const fine = D => {
        let g = new Float64Array(n * n).fill(NaN); inf.pix.forEach((p, q) => { g[p] = 100 * D[q]; });
        for (let k = 0; k < 2; k++) { const o = g.slice(); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (isNaN(g[j * n + i])) { let s = 0, c = 0; for (let v = -1; v < 2; v++) for (let u = -1; u < 2; u++) { const a = i + u, b = j + v, w = a < 0 || b < 0 || a >= n || b >= n ? NaN : g[b * n + a]; if (w === w) { s += w; c++; } } if (c) o[j * n + i] = s / c; } g = o; }
        const m = new Float64Array(N * N), v = (i, j) => { const w = g[Math.max(0, Math.min(n - 1, j)) * n + Math.max(0, Math.min(n - 1, i))]; return w === w ? w : 0; };
        for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = (i + 0.5) / S - 0.5, y = (j + 0.5) / S - 0.5; if ((((x + 0.5 - n / 2) * h) / pat.ax) ** 2 + (((y + 0.5 - n / 2) * h) / pat.ay) ** 2 > 1) continue; const a = Math.floor(x), b = Math.floor(y), f = x - a, e = y - b; m[(N - 1 - j) * N + i] = (v(a, b) * (1 - f) + v(a + 1, b) * f) * (1 - e) + (v(a, b + 1) * (1 - f) + v(a + 1, b + 1) * f) * e; }
        return m;
      };
      const plan = (w, x) => { const P = M.makeProblem(pat, inf, { wO: [w], limO: [0.2], wN: 0.05, lam: 0.002 }), o = M.optimise(P, x, 40), st = M.planStats(P, o.D); return { map: fine(o.D), x: o.x, T: st[0], O: st[1], hot: 100 * far.filter(q => o.D[q] > 0.5).length / far.length }; };
      const at = (s, t) => ellipse(N / 2 + S * s.cx / h, N / 2 - S * s.cy / h, S * s.rx / h, S * s.ry / h, t), marks = at(T, 'target').concat(at(O, 'organ')), a = plan(0, null), b = plan(10, a.x), pic = (t, p) => ({ w: N, h: N, data: p.map, lo: 0, hi: 110, map: 'dose', title: t, note: '0 to 110% of the prescription', marks: marks });
      return {
        pictures: [pic('Organ given no weight', a), pic('Organ given weight', b)],
        words: 'The mean dose to the organ falls from ' + F.n(100 * a.O.mean, 0, '%') + ' to ' + F.n(100 * b.O.mean, 0, '%') + ' of the prescription, and 95% of the target still gets at least ' + F.n(100 * b.T.d95, 1, '%') + ' (' + F.n(100 * a.T.d95, 1, '%') + ' before). The price is elsewhere: of the tissue more than 1 cm from the target, the part that gets over half the prescription grows from ' + F.n(a.hot, 0, '%') + ' to ' + F.n(b.hot, 0, '%') + '.',
      };
    },
  });
  BL.figure({
    lesson: 'imrtplanning', section: 'The MLC and its effect on the delivered dose', after: 1, lab: 'mlc-sliding',
    caption: 'One leaf pair sweeps to the right while the beam is on. At full speed a leaf moves 1 cm in 4 MU. A point receives the MU that pass between the leading leaf uncovering it and the trailing leaf covering it.',
    draw: F => {
      const M = BL.mlc, N = 24, d = 0.5, x0 = -6, I = Float64Array.from({ length: N }, (_, i) => { const x = x0 + (i + 0.5) * d; return 60 - 40 * Math.exp(-x * x / 5) + 1.5 * x; }), r = M.slidingRow(I, d, 4, x0 + d / 2);
      const L = Array.from(r.x, (x, i) => [x, r.L[i]]), T = Array.from(r.x, (x, i) => [x, r.T[i]]), xs = F.curve(x => x, -5.75, 5.75, 93).map(p => p[0]), f = Array.from(M.slidingIdealRow(r, xs), (v, i) => [xs[i], v]), POS = { label: 'Position', unit: 'cm', min: -6, max: 6 }, top = 160;
      const keep = p => p.filter(q => q[0] >= -6 && q[0] <= 6);
      return {
        chart: [{ label: 'When each leaf passes', x: POS, y: { label: 'Beam delivered (MU)', unit: 'MU', min: 0, max: top }, series: [{ name: 'trailing leaf', pts: keep(T) }, { name: 'leading leaf', pts: keep(L) }] },
          { label: 'What gets through', x: POS, y: { label: 'Open for (MU)', unit: 'MU', min: 0, max: top / 2 }, series: [{ name: 'fluence', pts: f }], rings: [{ s: 0, x: 0, text: 'centre', value: fix(F.at(f, 0), 0) + ' MU' }] }],
        words: 'At the centre the leading leaf passes at ' + F.n(F.at(L, 0), 0, 'MU') + ' and the trailing leaf at ' + F.n(F.at(T, 0), 0, 'MU') + ', so the point is open for ' + F.n(F.at(f, 0), 0, 'MU') + '. The whole sweep takes ' + F.n(r.mu, 0, 'MU') + ', more than the highest fluence of ' + F.n(F.peak(f)[1], 0, 'MU') + '.',
      };
    },
  });

  // ------------------------------------------------------------------ electrons
  BL.figure({
    lesson: 'electronplanning', section: 'Field size, applicators and lateral coverage', after: 2, lab: null,
    caption: 'Depth dose of 12 MeV electrons on the axis of a large and a small field at an SSD of 100 cm. The small field loses electrons sideways, and they are not replaced. The loss is a simple estimate from the width of the penumbra; a real cutout must be measured.',
    draw: F => {
      // the side loss with the spread that the beam's own penumbra has: each side of the field cuts a normal distribution (80% to 20% is 1.6832 of it)
      const m = X('e12'), z = m.dmax(10), top = m.dose(0, 0, z, { fx: 10, ssd: 100 }), in1 = (d, s) => BL.radbio.erf(s / (2 * Math.SQRT2 * m.penumbra(d) / 16.832));
      const a = F.curve(d => 100 * m.dose(0, 0, d, { fx: 10, ssd: 100 }) / top, 0, 7, 140), b = a.map(q => [q[0], q[1] * Math.pow(in1(q[0], 3) / in1(q[0], 10), 2)]), p = F.peak(a), q = F.peak(b), r = pts => F.cross(pts, 0.9 * F.peak(pts)[1], F.peak(pts)[0]);
      return {
        chart: { x: DEPTH(7), y: { label: 'Dose (% of the 10 × 10 maximum)', unit: '%', min: 0, max: 105 }, series: [{ name: '10 × 10 cm', pts: a }, { name: '3 × 3 cm', pts: b }], rings: [{ s: 0, x: r(a), text: 'R90', value: fix(r(a), 1) + ' cm' }, { s: 1, x: r(b), text: 'R90', value: fix(r(b), 1) + ' cm' }] },
        words: 'The maximum moves from ' + F.n(p[0], 1, 'cm') + ' to about ' + F.n(q[0], 1, 'cm') + ' and drops to about ' + F.n(q[1], 0, '%') + '. The depth of 90% of each field\'s own maximum moves from ' + F.n(r(a), 1, 'cm') + ' to about ' + F.n(r(b), 1, 'cm') + '. The deepest electrons reach the same depth in both.',
      };
    },
  });
  BL.figure({
    lesson: 'electronplanning', section: 'Matching fields and junctions', after: 1, lab: null,
    caption: 'Dose across the junction of two 12 MeV fields, 10 × 10 cm at an SSD of 100 cm with parallel axes, near the skin and at 3 cm depth. The edges spread with depth, so no gap is right for every depth.',
    draw: F => {
      const m = X('e12'), sum = (g, d) => F.curve(x => 100 * (m.dose(x + 5 + g / 2, 0, d, { fx: 10, ssd: 100 }) + m.dose(x - 5 - g / 2, 0, d, { fx: 10, ssd: 100 })) / m.dose(0, 0, d, { fx: 10, ssd: 100 }), -4, 4, 120);
      const one = (label, g) => ({ label: label, x: { label: 'Distance from the junction', unit: 'cm', min: -4, max: 4 }, y: { label: 'Dose (% of one field)', unit: '%', min: 0, max: 130 }, series: [{ name: '0.5 cm deep', pts: sum(g, 0.5) }, { name: '3 cm deep', pts: sum(g, 3) }] }), a = one('Fields touch on the skin', 0), b = one('5 mm gap on the skin', 0.5), v = (c, k) => F.at(c.series[k].pts, 0);
      return {
        chart: [a, b],
        words: 'With the edges touching the junction gets ' + F.n(v(a, 0), 0, '%') + ' at 0.5 cm and ' + F.n(v(a, 1), 0, '%') + ' at 3 cm. With a gap of 5 mm it gets ' + F.n(v(b, 0), 0, '%') + ' and ' + F.n(v(b, 1), 0, '%') + '.',
      };
    },
  });

  // ------------------------------------------------------------------ stereotactic treatment
  // 2 cm wide fields of the unflattened 6 MV beam that meet at the centre of a water cylinder 20 cm across: the dose of N of them at (x, y) cm, in per cent of the centre
  const ROD = 10;
  function meeting() {
    const m = X('x6fff'), h = 0.25, R = ROD, U = 41, Z = 81, tab = new Float64Array(U * Z), d0 = m.dose(0, 0, R, { fx: 2, ssd: 90 });
    // one beam from the top, on a grid of the distance from its axis and the depth along it; the entry follows the circle
    for (let k = 0; k < Z; k++) for (let i = 0; i < U; i += i < 10 ? 1 : 5) { const u = i * h, z = k * h - R, dp = z + Math.sqrt(Math.max(0, R * R - u * u)); tab[k * U + i] = u >= R || dp < 0 ? 0 : m.dose(u, 0, dp, { fx: 2, ssd: 100 + z - dp }) / d0; if (i > 10) for (let q = 1; q < 5; q++) tab[k * U + i - q] = (tab[k * U + i] * (5 - q) + tab[k * U + i - 5] * q) / 5; }
    const beam = (u, z) => { const a = Math.min(U - 1.001, Math.abs(u) / h), b = Math.min(Z - 1.001, Math.max(0, (z + R) / h)), i = a | 0, k = b | 0, f = a - i, g = b - k, o = k * U + i; return (tab[o] * (1 - f) + tab[o + 1] * f) * (1 - g) + (tab[o + U] * (1 - f) + tab[o + U + 1] * f) * g; };
    return N => { const c = Array.from({ length: N }, (_, q) => Math.cos(2 * Math.PI * q / N)), s = c.map((_, q) => Math.sin(2 * Math.PI * q / N)); return (x, y) => { if (x * x + y * y > R * R) return 0; let v = 0; for (let q = 0; q < N; q++) v += beam(x * c[q] + y * s[q], y * c[q] - x * s[q]); return 100 * v / N; }; };
  }
  BL.figure({
    lesson: 'stereotactic', section: 'Treatment planning for SRS and SBRT', after: 1, lab: null,
    caption: 'Dose of 2 cm wide fields of an unflattened 6 MV beam that meet at the centre of a water cylinder 20 cm across, all in one plane and with equal weights. More directions make the dose outside the target low and even.',
    draw: F => {
      const n = 64, h = 2 * ROD / n, beams = meeting();
      // the beams lie the same way on both sides, so half of the map is the mirror image of the other half
      const plan = N => { const at = beams(N), o = new Float64Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n / 2; i++) o[j * n + i] = o[j * n + n - 1 - i] = at((i + 0.5) * h - ROD, (j + 0.5) * h - ROD); let hi = 0; for (let q = 0; q < 180; q++) hi = Math.max(hi, at(4 * Math.cos(q * Math.PI / 90), 4 * Math.sin(q * Math.PI / 90))); return { N: N, o: o, hi: hi }; };
      const sets = [3, 7, 15].map(plan);
      return {
        pictures: sets.map(s => ({ w: n, h: n, data: s.o, lo: 0, hi: 100, map: 'dose', title: s.N + ' beams', note: '0 to 100% of the centre' })),
        words: 'The highest dose on a circle 4 cm from the centre is ' + F.n(sets[0].hi, 0, '%') + ' of the central dose with 3 beams, ' + F.n(sets[1].hi, 0, '%') + ' with 7 and ' + F.n(sets[2].hi, 0, '%') + ' with 15. Beams from outside the plane would lower it further.',
      };
    },
  });
  BL.figure({
    lesson: 'stereotactic', section: 'Prescription, reporting and plan quality indices', after: 4, lab: null,
    caption: 'Dose along a line through the target for 15 beams, 2 cm wide, of an unflattened 6 MV beam that meet at the centre of a water cylinder 20 cm across, all in one plane. The prescription is to the 80% isodose. The closer the two widths are, the steeper the fall-off.',
    draw: F => {
      const at = meeting()(15), c = at(0, 0), p = F.curve(x => 100 * at(x, 0) / c, -4, 4, 200), a = F.cross(p, 80, 0), b = F.cross(p, 40, 0);
      return {
        chart: { x: { label: 'Distance from the centre', unit: 'cm', min: -4, max: 4 }, y: { label: 'Dose (% of the centre)', unit: '%', min: 0, max: 105 }, series: [{ name: '15 beams', pts: p }], levels: [{ y: 80, label: 'prescription' }, { y: 40, label: 'half of it' }],
          rings: [{ s: 0, x: a, text: 'width', value: fix(2 * a, 1) + ' cm' }, { s: 0, x: -b, text: 'width', value: fix(2 * b, 1) + ' cm' }] },
        words: 'The prescription isodose is ' + F.n(2 * a, 1, 'cm') + ' wide and the isodose of half the prescription ' + F.n(2 * b, 1, 'cm') + '. If the dose fell in the same way in every direction, the volumes would go with the third power of the width, and the gradient index would be ' + F.n(Math.pow(b / a, 3), 1) + '.',
      };
    },
  });

  // ------------------------------------------------------------------ total body irradiation, hyperthermia
  BL.figure({
    lesson: 'specialtechniques', section: 'Total body irradiation: principles and technique', after: 2, lab: null,
    caption: 'Dose along the axis of two opposed 6 MV fields through 30 cm of water, with the midline at 100 cm and at 400 cm from the source, 40 × 40 cm on the surface. The long distance flattens the sum.',
    draw: F => {
      const m = X('x6'), S = 30, sum = D => { const f = D - S / 2, d = z => m.dose(0, 0, z, { fx: 40 * 100 / f, ssd: f }), c = 2 * d(S / 2); return F.curve(z => 100 * (d(z) + d(S - z)) / c, 0, S, 150); }, a = sum(100), b = sum(400), p = F.peak(a), q = F.peak(b);
      return {
        chart: { x: DEPTH(S), y: { label: 'Dose (% of the midline)', unit: '%', min: 0, max: 130 }, series: [{ name: '100 cm', pts: a }, { name: '400 cm', pts: b }], rings: [{ s: 0, x: p[0], text: 'maximum', value: fix(p[1], 0) + '%' }, { s: 1, x: S - q[0], text: 'maximum', value: fix(q[1], 0) + '%' }] },
        words: 'The maximum is ' + F.n(p[1], 0, '%') + ' of the midline dose at 100 cm and ' + F.n(q[1], 0, '%') + ' at 400 cm. At 400 cm the surface gets ' + F.n(b[0][1], 0, '%') + '. A screen in front of the patient raises it.',
      };
    },
  });
  BL.figure({
    lesson: 'specialtechniques', section: 'Electron arc and hyperthermia', after: 3, lab: null,
    caption: 'Time at a steady temperature that counts as 60 minutes at 43 °C, by the CEM43 formula with R = 0.5 above 43 °C and 0.25 below. The line breaks at 43 °C.',
    draw: F => {
      const t = F.curve(T => 60 / Math.pow(T >= 43 ? 0.5 : 0.25, 43 - T), 40, 47, 140), v = T => F.at(t, T);
      return {
        chart: { x: { label: 'Tissue temperature', unit: '°C', min: 40, max: 47 }, y: { label: 'Time for the same effect (min)', unit: 'min', min: 1, max: 10000, log: true }, series: [{ name: 'CEM43 = 60 min', pts: t }], rings: [{ s: 0, x: 43, text: '43 °C', value: fix(v(43), 0) + ' min' }] },
        words: 'One degree above 43 °C halves the time, to ' + F.n(v(44), 0, 'min') + '. One degree below multiplies it by four, to ' + F.n(v(42), 0, 'min') + '.',
      };
    },
  });

  // ------------------------------------------------------------------ cell survival
  BL.figure({
    lesson: 'cellradbio', section: 'Survival curves and models', after: 2, lab: 'radbio-survival',
    caption: 'Survival by the linear-quadratic model after one dose and after the same total in 2 Gy fractions, for α = 0.30 Gy⁻¹ with α/β = 10 Gy and α = 0.15 Gy⁻¹ with α/β = 3 Gy. Each fraction repeats the shoulder. Above about 6 Gy at once the model is less certain.',
    draw: F => {
      const R = BL.radbio, y = { label: 'Surviving fraction', unit: '', min: 1e-4, max: 1, log: true }, x = { label: 'Total dose', unit: 'Gy', min: 0, max: 12 }, N = ['α/β = 10 Gy', 'α/β = 3 Gy'], P = [[0.3, 0.03], [0.15, 0.05]];
      const one = P.map(p => F.curve(D => R.sf(D, p[0], p[1]), 0, 12, 120)), frac = P.map(p => F.curve(D => { const k = Math.floor(D / 2 + 1e-9); return Math.pow(R.sf(2, p[0], p[1]), k) * R.sf(D - 2 * k, p[0], p[1]); }, 0, 12, 240)), g = one[0].map((q, i) => [q[0], q[1] - one[1][i][1]]), c = F.cross(g, 0, 4), pct = v => F.n(100 * v, v < 0.01 ? 2 : 1, '%');
      return {
        chart: [{ label: 'One dose', x: x, y: y, series: one.map((p, i) => ({ name: N[i], pts: p })) }, { label: 'Fractions of 2 Gy', x: x, y: y, series: frac.map((p, i) => ({ name: N[i], pts: p })) }],
        words: 'One dose of 12 Gy leaves ' + pct(F.at(one[0], 12)) + ' of the high α/β cells and ' + pct(F.at(one[1], 12)) + ' of the low; the curves cross at ' + F.n(c, 1, 'Gy') + '. In 2 Gy fractions the same 12 Gy leaves ' + pct(F.at(frac[0], 12)) + ' and ' + pct(F.at(frac[1], 12)) + ', so the low α/β tissue is spared.',
      };
    },
  });
  BL.figure({
    lesson: 'cellradbio', section: 'Recovery processes and dose rate', after: 2, lab: 'radbio-doserate',
    caption: 'Survival when the same dose is given at once or at a steady 0.5 Gy an hour, for α = 0.15 Gy⁻¹, α/β = 3 Gy and a repair half-time of 1.5 h. Repair during the treatment removes most of the bend. Above about 6 Gy at once the model is less certain.',
    draw: F => {
      const R = BL.radbio, al = 0.15, be = 0.05, s = r => F.curve(D => Math.exp(-al * D - be * D * D * (r && D ? R.leaCatcheside(D / r, 1.5) : 1)), 0, 12, 120), a = s(0), b = s(0.5), c = F.curve(D => Math.exp(-al * D), 0, 12, 60);
      return {
        chart: { x: { label: 'Dose', unit: 'Gy', min: 0, max: 12 }, y: { label: 'Surviving fraction', unit: '', min: 1e-4, max: 1, log: true }, series: [{ name: 'at once', pts: a }, { name: '0.5 Gy/h', pts: b }, { name: 'α part only', pts: c, dash: true }], rings: [{ s: 0, x: 10, text: '10 Gy', value: fix(F.at(a, 10), 4) }, { s: 1, x: 10, text: '10 Gy', value: fix(F.at(b, 10), 3) }] },
        words: '10 Gy at once leaves ' + F.n(100 * F.at(a, 10), 2, '%') + ' of the cells able to divide. Spread over ' + F.n(10 / 0.5, 0, 'h') + ' it leaves ' + F.n(100 * F.at(b, 10), 1, '%') + '. Complete repair would leave ' + F.n(100 * F.at(c, 10), 0, '%') + '.',
      };
    },
  });
  BL.figure({
    lesson: 'cellradbio', section: 'Radiation quality, oxygen and response modifiers', after: 2, lab: 'radbio-oxygen',
    caption: 'How many times more effective a dose of X-rays is at an oxygen tension than without oxygen, by the Alper and Howard-Flanders formula with a maximum of 3 and half the gain at 3 mmHg. The curve rises steeply and then levels off.',
    draw: F => {
      const R = BL.radbio, c = F.curve(p => R.oerAt(0, 3, 3) / R.oerAt(p, 3, 3), 0, 60, 240), v = p => F.at(c, p);
      return {
        chart: { x: { label: 'Oxygen tension', unit: 'mmHg', min: 0, max: 60 }, y: { label: 'Oxygen enhancement ratio', unit: '', min: 0, max: 3.2 }, series: [{ name: 'OER', pts: c }], rings: [{ s: 0, x: 3, text: 'half the gain', value: fix(v(3), 1) }, { s: 0, x: 40, text: '40 mmHg', value: fix(v(40), 1) }] },
        words: 'The ratio is ' + F.n(v(0), 1) + ' without oxygen, ' + F.n(v(3), 1) + ' at 3 mmHg and ' + F.n(v(40), 1) + ' at 40 mmHg. At 1 mmHg it is already ' + F.n(v(1), 1) + ', so even a trace of oxygen matters.',
      };
    },
  });

  // ------------------------------------------------------------------ fractionation, TCP and NTCP
  BL.figure({
    lesson: 'fractionation', section: 'The linear-quadratic formalism: BED, EQD2 and the time factor', after: 3, lab: 'radbio-bed',
    caption: 'Total dose that has the same effect as 60 Gy in 2 Gy fractions, against the dose per fraction, for α/β of 3 Gy and 10 Gy. The time factor is left out. Above about 6 Gy a fraction the model is less certain.',
    draw: F => {
      const R = BL.radbio, iso = ab => F.curve(d => { const n = 60 * (1 + 2 / ab) / (d * (1 + d / ab)); return n * d; }, 1, 8, 140), a = iso(10), b = iso(3), t = F.at(a, 5), e = R.eqd2(t / 5, 5, 3);
      return {
        chart: { x: { label: 'Dose per fraction', unit: 'Gy', min: 1, max: 8 }, y: { label: 'Total dose for the same effect (Gy)', unit: 'Gy', min: 0, max: 80 }, series: [{ name: 'α/β = 10 Gy', pts: a }, { name: 'α/β = 3 Gy', pts: b }], rings: [{ s: 0, x: 5, text: '5 Gy fractions', value: fix(t, 0) + ' Gy' }, { s: 1, x: 5, text: '5 Gy fractions', value: fix(F.at(b, 5), 1) + ' Gy' }] },
        words: 'At 5 Gy a fraction, ' + F.n(t, 0, 'Gy') + ' does to the tumour what 60 Gy did. For the late tissue ' + F.n(F.at(b, 5), 1, 'Gy') + ' already does. Giving the ' + F.n(t, 0, 'Gy') + ' is worth ' + F.n(e, 0, 'Gy') + ' in 2 Gy fractions to that tissue.',
      };
    },
  });
  BL.figure({
    lesson: 'fractionation', section: 'Normal tissue complication probability and organ architecture', after: 4, lab: 'radbio-ntcp',
    caption: 'Model curves for 2 Gy fractions: control of a tumour of 10⁹ cells (α 0.35 ± 0.05 Gy⁻¹), and complications in an organ that gets 80% of the dose (TD50 65 Gy, m 0.15). The dashed line is control without a complication, if the two are independent. Example values.',
    draw: F => {
      const R = BL.radbio, T = D => 100 * R.tcpPop(1e9, D / 2, 2, 0.35, 0.05, 0.035), N = D => 100 * R.lkb([R.eqd2(D / 2, 1.6, 3)], [1], 0.1, 0.15, 65), t = F.curve(T, 40, 100, 90), n = F.curve(N, 40, 100, 90), u = F.curve(D => T(D) * (1 - N(D) / 100), 40, 100, 90), p = F.peak(u);
      return {
        chart: { x: { label: 'Prescribed dose', unit: 'Gy', min: 40, max: 100 }, y: { label: 'Probability (%)', unit: '%', min: 0, max: 100 }, series: [{ name: 'control', pts: t }, { name: 'complication', pts: n }, { name: 'control, no harm', pts: u, dash: true }], rings: [{ s: 2, x: p[0], text: 'best', value: fix(p[0], 0) + ' Gy' }] },
        words: 'Control without a complication is most likely at ' + F.n(p[0], 0, 'Gy') + ', at ' + F.n(p[1], 0, '%') + '. There the model gives ' + F.n(F.at(t, p[0]), 0, '%') + ' control and ' + F.n(F.at(n, p[0]), 0, '%') + ' complications. More dose adds control but loses more to complications.',
      };
    },
  });

  // ------------------------------------------------------------------ position and motion
  BL.figure({
    lesson: 'positioning', section: 'Why position matters, and what reproducibility means', after: 2, lab: 'motion-population',
    caption: 'Position of four simulated patients on 25 days, seen from above; the planned place is at each centre. Each point is one day, and the arrow leads to the mean of the patient. The systematic and the random standard deviations are both 3 mm in each direction; the ring marks 5 mm.',
    draw: F => {
      const P = 4, N = 25, pop = BL.motion.population({ P: P, N: N, dim: 2, Sigma: 3, sigma: 3, strategy: 'none', seed: 47 }), xy = (p, i) => [pop.x[(p * N + i) * 2], pop.x[(p * N + i) * 2 + 1]];
      const mean = p => { let a = 0, b = 0; for (let i = 0; i < N; i++) { const q = xy(p, i); a += q[0] / N; b += q[1] / N; } return [a, b]; }, M = [0, 1, 2, 3].map(mean), off = M.map(m => Math.hypot(m[0], m[1])), far = off.indexOf(Math.max.apply(null, off)), near = off.indexOf(Math.min.apply(null, off));
      let s2 = 0; for (let p = 0; p < P; p++) for (let i = 0; i < N; i++) { const q = xy(p, i); s2 += (q[0] - M[p][0]) ** 2 + (q[1] - M[p][1]) ** 2; }
      const sd = Math.sqrt(s2 / (2 * P * (N - 1)));
      return {
        svg: (w, k) => {
          const cols = w >= 560 ? 4 : 2, cw = w / cols, r = Math.min(cw / 2 - 8, 84), ch = 2 * r + 34 * k, mm = r / 14; let b = '';
          for (let p = 0; p < P; p++) {
            const cx = cw * (p % cols + 0.5), cy = ch * Math.floor(p / cols) + 26 * k + r, m = M[p], at = q => [cx + mm * q[0], cy - mm * q[1]];
            b += F.text(cx, cy - r - 8 * k, 'Patient ' + (p + 1), 'b', 'middle') + F.box(cx - r, cy - r, 2 * r, 2 * r, 'body', 6) + F.seg(cx - r, cy, cx + r, cy, 'kd dash') + F.seg(cx, cy - r, cx, cy + r, 'kd dash') + '<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="' + (5 * mm).toFixed(1) + '" class="kd" fill="none"/>';
            for (let i = 0; i < N; i++) { const q = at(xy(p, i)); b += F.disc(q[0], q[1], 2.4, 'f1'); }
            const q = at(m); b += (Math.hypot(q[0] - cx, q[1] - cy) > 14 ? F.arrow : F.seg)(cx, cy, q[0], q[1], 'k2');
          }
          return { h: ch * (P / cols) + 6, body: b };
        },
        words: 'The mean of a patient, the systematic error, is ' + F.n(off[far], 1, 'mm') + ' away for patient ' + (far + 1) + ' and ' + F.n(off[near], 1, 'mm') + ' for patient ' + (near + 1) + '. The scatter of the days about that mean, the random error, is ' + F.n(sd, 1, 'mm') + ' in each direction.',
      };
    },
  });
  BL.figure({
    lesson: 'igrt', section: 'What image guidance does, and the choices', after: 3, lab: 'motion-igrt',
    caption: 'Margin by the recipe 2.5Σ + 0.7σ when the mean of the first few images is used to correct all later days, for Σ and σ of 3 mm before correction. The error of the imaging itself is left out.',
    draw: F => {
      const S = 3, s = 3, R = (a, b) => BL.motion.recipe(a, b, 3).simple, c = Array.from({ length: 10 }, (_, i) => [i + 1, R(s / Math.sqrt(i + 1), s)]), none = R(S, s), least = R(0, s);
      return {
        chart: { x: { label: 'Images averaged', unit: '', min: 0, max: 10.5 }, y: { label: 'Margin (mm)', unit: 'mm', min: 0, max: 11 }, series: [{ name: 'offline correction', pts: c, markers: true }], levels: [{ y: none, label: 'no correction' }, { y: least, label: 'random part only' }], rings: [{ s: 0, x: 3, text: '3 images', value: fix(F.at(c, 3), 1) + ' mm' }] },
        words: 'Without correction the margin is ' + F.n(none, 1, 'mm') + '. One image gives no gain here (' + F.n(c[0][1], 1, 'mm') + '), since one day is as uncertain as the error it should correct; three images give ' + F.n(c[2][1], 1, 'mm') + '. An offline correction cannot go below ' + F.n(least, 1, 'mm') + ', the random part. Correcting every day before treatment can.',
      };
    },
  });
  BL.figure({
    lesson: 'motion', section: 'Systematic and random errors', after: 2, lab: 'motion-population',
    caption: 'Dose across a 60 mm wide field with a soft edge (3 mm), as planned, after a systematic shift of 5 mm and after many fractions with a random error of 5 mm. The shift underdoses one side; the blur softens both.',
    draw: F => {
      const M = BL.motion, hw = 30, sp = 3, prof = (s, dx) => { const e = M.edge(s); return F.curve(x => 100 * e(Math.abs(x - dx) - hw), -50, 50, 200); }, a = prof(sp, 0), b = prof(sp, 5), c = prof(Math.hypot(sp, 5), 0), x = -25;
      return {
        chart: { x: { label: 'Distance from the centre', unit: 'mm', min: -50, max: 50 }, y: { label: 'Dose (%)', unit: '%', min: 0, max: 110 }, series: [{ name: 'planned', pts: a, dash: true }, { name: 'shifted', pts: b }, { name: 'blurred', pts: c }], rings: [{ s: 1, x: x, text: 'shifted', value: fix(F.at(b, x), 0) + '%' }, { s: 2, x: x, text: 'blurred', value: fix(F.at(c, x), 0) + '%' }] },
        words: 'At 25 mm on the left the plan gives ' + F.n(F.at(a, x), 0, '%') + ', the shifted field ' + F.n(F.at(b, x), 0, '%') + ' on every day, and the blurred dose is ' + F.n(F.at(c, x), 0, '%') + '. So a millimetre of systematic error costs more than a millimetre of random error, and the margin gives it more weight.',
      };
    },
  });
  BL.figure({
    lesson: 'motion', section: 'The margin recipe and worked examples', after: 3, lab: 'motion-recipe',
    caption: 'Share of 200 simulated patients in whom the whole CTV, a sphere of 20 mm radius, gets at least 95% of the dose over 30 fractions, against the margin. Σ is 2 mm and σ is 3 mm in each direction, and the penumbra has a standard deviation of 3.2 mm.',
    draw: F => {
      const M = BL.motion, S = 2, s = 3, sp = 3.2, pop = M.population({ P: 200, N: 30, dim: 3, Sigma: S, sigma: s, meas: 0, seed: 5 }), c = Array.from({ length: 8 }, (_, i) => [i + 3, 100 * M.coverage(pop, i + 3, { R: 20, sigp: sp }).frac]), m = M.recipe(S, s, sp).simple, need = F.cross(c, 90);
      return {
        chart: { x: { label: 'Margin', unit: 'mm', min: 2.5, max: 10.5 }, y: { label: 'Patients fully covered (%)', unit: '%', min: 0, max: 100 }, series: [{ name: 'patients', pts: c, markers: true }], levels: [{ y: 90, label: '90% of patients' }], rings: [{ s: 0, x: m, text: 'recipe', value: fix(m, 1) + ' mm' }] },
        words: 'A margin of ' + F.n(4, 0, 'mm') + ' covers ' + F.n(F.at(c, 4), 0, '%') + ' of the patients. The recipe 2.5Σ + 0.7σ gives ' + F.n(m, 1, 'mm') + ' and covers ' + F.n(F.at(c, m), 0, '%') + '; here 90% needs ' + F.n(need, 1, 'mm') + ', since the recipe assumes very many fractions and a large target. No margin covers every patient for certain.',
      };
    },
  });
  BL.figure({
    lesson: 'motion', section: 'Respiratory motion: assessment and techniques', after: 4, lab: 'motion-gating',
    caption: 'A breathing model with 10 mm of motion and a period of 4 s, and the share of the time that the target spends in each millimetre. Gating keeps the beam on (shaded) for 30% of each breath, around the end of exhalation, where the target hardly moves.',
    draw: F => {
      const M = BL.motion, tau = 4, A = 10, win = 0.3, tr = M.breath({ A: A, tau: tau, n: 2, dur: 40, fs: 100 }), g = M.gate(tr, win, 'phase'), pts = []; tr.t.forEach((t, i) => { if (i % 5 === 0 && t >= 2 && t <= 10) pts.push([t, tr.p[i]]); });
      const bin = new Array(A).fill(0); for (const p of tr.p) bin[Math.min(A - 1, Math.floor(p))] += 100 / tr.p.length;
      const hist = bin.map((v, i) => [i + 0.5, v]), w = win * tau / 2, on = q => ({ x0: q * tau - w, x1: q * tau + w, label: 'on' }), zones = [on(1), { x0: 0, x1: 0 }, on(2)];
      return {
        chart: [{ label: 'Position with time', x: { label: 'Time', unit: 's', min: 2, max: 10 }, y: { label: 'Position (mm)', unit: 'mm', min: 0, max: 12 }, series: [{ name: 'target', pts: pts }], zones: zones },
          { label: 'Time at each position', x: { label: 'Position', unit: 'mm', min: 0, max: A }, y: { label: 'Share of the time (%)', unit: '%', min: 0, max: 50 }, series: [{ name: 'share', pts: hist, type: 'bars' }] }],
        words: 'The target spends ' + F.n(hist[0][1], 0, '%') + ' of the time in the first millimetre from the end of exhalation. In the gate it moves by only ' + F.n(g.range[1] - g.range[0], 1, 'mm') + ' instead of ' + F.n(A, 0, 'mm') + ', but the beam is on for ' + F.n(100 * g.duty, 0, '%') + ' of the time, so the treatment takes about ' + F.n(1 / g.duty, 1) + ' times as long.',
      };
    },
  });
  BL.figure({
    lesson: 'motion', section: 'Dose effects of motion: blurring and interplay', after: 3, lab: 'motion-interplay',
    caption: 'Dose along the motion when a 10 mm gap sweeps an 80 mm field at 10 mm/s while the target breathes by 6 mm every 4 s. One fraction shows bands; in the mean of 30, each started at a random moment, they nearly vanish.',
    draw: F => {
      const M = BL.motion, ys = Array.from({ length: 101 }, (_, i) => -50 + i), g = M.rng(5), run = f => M.interplay({ W: 80, gap: 10, speed: 10, sigp: 3, A: 6, tau: 4, n: 2, dt: 0.04, phase0: f, ys: ys }).dose, sum = new Array(ys.length).fill(0); let one = null;
      for (let q = 0; q < 30; q++) { const d = run(g.u()); if (!one) one = d; d.forEach((v, i) => { sum[i] += v / 30; }); }
      const a = one.map((v, i) => [ys[i], 100 * v]), b = sum.map((v, i) => [ys[i], 100 * v]), mid = p => p.filter(q => Math.abs(q[0]) <= 25).map(q => q[1]), lo = p => Math.min.apply(null, mid(p)), hi = p => Math.max.apply(null, mid(p));
      return {
        chart: { x: { label: 'Position in the target', unit: 'mm', min: -50, max: 50 }, y: { label: 'Dose (% of planned)', unit: '%', min: 0, max: 180 }, series: [{ name: 'one fraction', pts: a }, { name: 'mean of 30', pts: b }], levels: [{ y: 100, label: 'planned' }] },
        words: 'In the middle 50 mm one fraction runs from ' + F.n(lo(a), 0, '%') + ' to ' + F.n(hi(a), 0, '%') + ' of the planned dose, and the mean of 30 fractions from ' + F.n(lo(b), 0, '%') + ' to ' + F.n(hi(b), 0, '%') + '. Averaging removes the bands and leaves the blurred edges.',
      };
    },
  });

  // ------------------------------------------------------------------ brachytherapy
  BL.figure({
    lesson: 'brachysources', section: 'Source data for dose calculation', after: 2, lab: 'brachy-tg43',
    caption: 'Radial dose function of one source of each nuclide in water: the fall of dose with distance after the geometry is taken out, set to 1 at 1 cm. Low photon energies are absorbed close to the source.',
    draw: F => {
      const c = id => { const m = BL.brachy.model(id); return F.curve(r => m.g(r), 0.5, 10, 100); }, a = c('ir192'), b = c('i125'), p = c('pd103');
      return {
        chart: { x: { label: 'Distance from the source', unit: 'cm', min: 0, max: 10 }, y: { label: 'Radial dose function', unit: '', min: 0, max: 1.4 }, series: [{ name: 'Ir-192', pts: a }, { name: 'I-125', pts: b }, { name: 'Pd-103', pts: p }], rings: [{ s: 0, x: 5, text: 'Ir-192, 5 cm', value: fix(F.at(a, 5), 2) }, { s: 1, x: 5, text: 'I-125, 5 cm', value: fix(F.at(b, 5), 2) }] },
        words: 'At 5 cm the function is ' + F.n(F.at(a, 5), 2) + ' for Ir-192, ' + F.n(F.at(b, 5), 2) + ' for I-125 and ' + F.n(F.at(p, 5), 2) + ' for Pd-103. For Ir-192 the scattered photons make up for the absorbed ones, so its dose follows the geometry alone within 1% out to about ' + F.n(Math.floor(F.cross(a, 0.99, 1)), 0, 'cm') + '.',
      };
    },
  });
  BL.figure({
    lesson: 'brachysafety', section: 'Emergency procedures', after: 4, lab: 'brachy-safety',
    caption: 'Air kerma in one minute at four places near an unshielded Ir-192 source of 36 500 U, the source of the worked example, by the inverse square law. The scale is logarithmic. Absorption and scatter are left out.',
    draw: F => {
      const SK = 36500, tissue = BL.brachy.model('ir192').rate(SK, 1, 90) / 60 / 100, K = r => SK / Math.pow(r / 100, 2) / 1000 / 60, row = (name, r, c) => ({ name: name, v: K(r), text: K(r) >= 1000 ? fix(K(r) / 1000, 1) + ' Gy' : fix(K(r), K(r) < 1 ? 2 : 1) + ' mGy', c: c });
      return {
        svg: F.bars([row('Patient at 1 cm', 1, 'f2'), row('Hand on 30 cm forceps', 30, 'f1'), row('Staff at 1 m', 100, 'f1'), row('Staff at 2 m', 200, 'f1')], { log: true, min: 0.01, max: 1e4 }),
        words: 'In one minute the air kerma 1 cm from the source is ' + F.n(K(1) / 1000, 1, 'Gy') + ', which gives the patient\'s tissue there ' + F.n(tissue, 1, 'Gy') + '. A hand at the end of 30 cm forceps gets ' + F.n(K(30), 1, 'mGy') + ', about ' + F.n(K(1) / K(30), 0) + ' times less. A person at 1 m gets ' + F.n(K(100), 2, 'mGy') + ' and at 2 m ' + F.n(K(200), 2, 'mGy') + '.',
      };
    },
  });
  // a straight catheter along x with 7 dwell positions 1 cm apart: equal times and optimised times (s) for 7 Gy at 1 cm; dose() in per cent of that
  function catheter() {
    const br = BL.brachy, src = br.model('ir192'), SK = 40000, dw = Array.from({ length: 7 }, (_, i) => ({ x: i - 3, y: 0, z: 0, ax: 1, ay: 0, az: 0 })), dose = (t, pts) => Array.from(br.superpose(src, dw.map((d, i) => Object.assign({}, d, { t: t[i] })), SK, pts), v => v / 7);
    return { dw: dw, dose: dose, eq: new Array(7).fill(100 / dose(new Array(7).fill(1), [[0, 1, 0]])[0]), op: br.optimise(src, dw, SK, dw.map(d => ({ x: d.x, y: 1, z: 0, dose: 700, w: 1 }))) };
  }
  BL.figure({
    lesson: 'brachyplanning', section: 'Planning principles and plan development', after: 3, lab: 'brachy-cylinder',
    caption: 'Seven dwell positions 1 cm apart in a straight catheter, for an Ir-192 source of 40 000 U and 7 Gy prescribed 1 cm away, and the dose along the line at 1 cm. Equal times leave the ends low; the optimised times are longer there.',
    draw: F => {
      const c = catheter(), dw = c.dw, eq = c.eq, op = c.op, xs = Array.from({ length: 81 }, (_, i) => -4 + i * 0.1), line = t => Array.from(c.dose(t, xs.map(x => [x, 1, 0])), (d, i) => [xs[i], d]), a = line(eq), b = line(op), T = t => Array.from(t, (v, i) => [dw[i].x, v]), POS = { label: 'Position along the catheter', unit: 'cm', min: -4, max: 4 };
      return {
        chart: [{ label: 'Dwell times', x: POS, y: { label: 'Time (s)', unit: 's', min: 0, max: Math.ceil(Math.max.apply(null, op) / 10) * 10 }, series: [{ name: 'equal', pts: T(eq), markers: true }, { name: 'optimised', pts: T(op), markers: true }] },
          { label: 'Dose 1 cm away', x: POS, y: { label: 'Dose (% of prescription)', unit: '%', min: 0, max: 120 }, series: [{ name: 'equal', pts: a }, { name: 'optimised', pts: b }], levels: [{ y: 100, label: 'prescription' }] }],
        words: 'With equal times the dose at the last dwell position is ' + F.n(F.at(a, 3), 0, '%') + ' of the prescription; with optimised times it is ' + F.n(F.at(b, 3), 0, '%') + '. The end positions then stay ' + F.n(op[0], 0, 's') + ' and the middle one ' + F.n(op[3], 0, 's') + '.',
      };
    },
  });
  BL.figure({
    lesson: 'brachyplanning', section: 'Planning principles and plan development', after: 4, lab: 'brachy-cylinder',
    caption: 'Dose around one half of the same catheter, from its middle (left edge) to 2 cm beyond the last dwell position, in a plane 5 cm × 4 cm. The outer line is 100% of the prescription and the inner line 200%. A core along the catheter always gets far more than the prescription.',
    draw: F => {
      const c = catheter(), h = 0.0625, nx = 80, qy = 32, pts = []; for (let j = 0; j < qy; j++) for (let i = 0; i < nx; i++) pts.push([(i + 0.5) * h, (j + 0.5) * h, 0]);
      const map = t => {
        const q = c.dose(t, pts), o = new Float64Array(nx * 2 * qy); let v1 = 0, v2 = 0;
        q.forEach((d, k) => { const i = k % nx, j = (k - i) / nx; o[(qy + j) * nx + i] = o[(qy - 1 - j) * nx + i] = d; if (d >= 100) v1 += pts[k][1]; if (d >= 200) v2 += pts[k][1]; });    // each point stands for a ring around the catheter
        const at = (x, y) => { const u = Math.max(0, x / h - 0.5), v = Math.max(0, y / h - 0.5), i = Math.min(nx - 2, u | 0), j = Math.min(qy - 2, v | 0), f = u - i, g = v - j, k = j * nx + i; return (q[k] * (1 - f) + q[k + 1] * f) * (1 - g) + (q[k + nx] * (1 - f) + q[k + nx + 1] * f) * g; };
        // the line of one dose: from outside inwards along 15 directions of a long ellipse, the other side as its mirror image
        const line = L => { const P = []; for (let k = 0; k < 15; k++) { const f = (1 - k / 14) * Math.PI / 2; let r = 1.4; while (r > 0.1 && at(3.4 * r * Math.cos(f), r * Math.sin(f)) < L) r -= 0.005; P.push([3.4 * r * Math.cos(f) / h, r * Math.sin(f) / h]); } return [1, -1].flatMap(g => P.slice(1).map((p, k) => ({ line: [P[k][0], qy + g * P[k][1], p[0], qy + g * p[1]] }))); };
        return { o: o, core: 100 * v2 / v1, marks: line(100).concat(line(200)) };
      };
      const a = map(c.eq), b = map(c.op), pic = (t, m) => ({ w: nx, h: 2 * qy, data: m.o, lo: 0, hi: 300, map: 'dose', title: t, note: '0 to 300% of the prescription', marks: m.marks });
      return {
        pictures: [pic('Equal times', a), pic('Optimised times', b)],
        words: 'With equal times the 100% line draws in towards the end; with optimised times it stays close to 1 cm up to the last position. The part of the volume inside the 100% line that gets over 200% is ' + F.n(a.core, 0, '%') + ' in the first plan and ' + F.n(b.core, 0, '%') + ' in the second.',
      };
    },
  });
  BL.figure({
    lesson: 'ldrbrachy', section: 'Regimens and the dose from a decaying source', after: 1, lab: 'brachy-seeds',
    caption: 'Share of the total dose of a permanent implant that has been delivered with time, for seeds of I-125 and Pd-103. Only physical decay counts; the seeds stay where they are.',
    draw: F => {
      const B = BL.brachy, c = id => F.curve(t => 100 * (1 - B.decayFactor(t, B.SRC[id].T)), 0, 240, 120), a = c('i125'), b = c('pd103'), ta = F.cross(a, 90, 0), tb = F.cross(b, 90, 0);
      return {
        chart: { x: { label: 'Time after the implant', unit: 'd', min: 0, max: 240 }, y: { label: 'Dose delivered (% of total)', unit: '%', min: 0, max: 100 }, series: [{ name: 'I-125', pts: a }, { name: 'Pd-103', pts: b }], rings: [{ s: 0, x: ta, text: '90%', value: fix(ta, 0) + ' d' }, { s: 1, x: tb, text: '90%', value: fix(tb, 0) + ' d' }] },
        words: 'Pd-103 has given 90% of its dose after ' + F.n(tb, 0, 'days') + ', I-125 after ' + F.n(ta, 0, 'days') + '. After 30 days the shares are ' + F.n(F.at(b, 30), 0, '%') + ' and ' + F.n(F.at(a, 30), 0, '%') + '.',
      };
    },
  });
})();
