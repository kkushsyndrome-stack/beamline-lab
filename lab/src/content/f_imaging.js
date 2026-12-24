// The figures of the imaging lessons: x-ray production and detectors, radiography, fluoroscopy and mammography, CT, MR, nuclear medicine, ultrasound and image quality.
(function () {
  'use strict';
  const BL = window.BL, fmt = BL.fmt;
  if (!BL.figure) return;
  const fig = BL.figure, X = () => BL.xray, CT = () => BL.ct, IM = () => BL.imaging, MR = () => BL.mr, NM = () => BL.nm, IQ = () => BL.iq;
  const grid = (a, b, n, f) => { const p = []; for (let i = 0; i <= n; i++) { const x = a + (b - a) * i / n; p.push([x, f(x)]); } return p; };
  const top = d => { let m = 0; for (let i = 0; i < d.length; i++) if (d[i] > m) m = d[i]; return m; };
  // photons per keV of a spectrum in bins of h keV (1 if it is not given), the K lines put into the bin of their energy
  const perKeV = (s, k, h) => {
    h = h || 1; const n = Math.ceil(s.kvp / h), v = new Float64Array(n + 1), p = [];
    for (let i = 0; i < s.E.length; i++) v[Math.min(n, Math.round(s.E[i] / h - (h < 1 ? 0.5 : 0)))] += s.w[i] / h;
    for (let e = Math.round(10 / h); e < n; e++) p.push([h * (e + (h < 1 ? 0.5 : 0)), k * v[e]]);
    p.push([s.kvp, 0]); return p;
  };

  // ================================================================ imagingfundamentals
  fig({
    lesson: 'imagingfundamentals', section: 'What an image is, and what makes contrast', after: 2, lab: 'imaging-contrastenergy',
    caption: 'Subject contrast of 1 cm of cortical bone in soft tissue (taken as water) for photons of one energy, without scatter. It falls quickly as the photoelectric effect fades, and slowly after that.',
    draw: F => {
      const p = []; for (let i = 0; i <= 120; i++) { const e = 20 * Math.pow(300, i / 120); p.push([e, 100 * IM().subjectContrast('bone', 'soft', e, 1)]); }
      return {
        chart: { x: { label: 'Photon energy', unit: 'keV', log: true, min: 20, max: 6000 }, y: { label: 'Subject contrast', unit: '%', min: 0, max: 100 }, series: [{ name: 'Bone, 1 cm', pts: p }],
          zones: [{ x0: 20, x1: 120, label: 'diagnostic' }, { x0: 1000, x1: 6000, label: 'megavoltage' }],
          rings: [{ s: 0, x: 60, text: '60 keV', value: fmt.fix(F.at(p, 60), 0) + '%' }, { s: 0, x: 2000, text: '2 MeV', value: fmt.fix(F.at(p, 2000), 1) + '%' }] },
        words: 'At 30 keV the bone lowers the signal by ' + F.n(F.at(p, 30), 0, '%') + ' against the tissue beside it. At 60 keV the contrast is ' + F.n(F.at(p, 60), 0, '%') + ', and at 2 MeV, a typical photon of a treatment beam, only ' + F.n(F.at(p, 2000), 1, '%') + '. A portal image therefore shows even bone faintly.',
      };
    },
  });
  // attenuation maps (water = 1) for the parallel-beam projector of the tomography lab
  const slice = n => {
    const d = new Float64Array(n * n), c = (n - 1) / 2, L = [[0, 0, .92, .68, 1], [-.44, .08, .32, .42, .3], [.44, .08, .32, .42, .3], [0, -.42, .13, .15, 1.8], [0, .2, .14, .2, 1.1], [.5, .16, .07, .07, 1]];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = (i - c) / c, y = (c - j) / c; for (const e of L) if (((x - e[0]) / e[2]) ** 2 + ((y - e[1]) / e[3]) ** 2 <= 1) d[j * n + i] = e[4]; }
    return d;
  };
  const inside = (a, b, n) => { let s = 0, m = 0; const c = (n - 1) / 2; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = (i - c) / c, y = (c - j) / c; if (((x - .44) / .22) ** 2 + ((y + .1) / .1) ** 2 <= 1) { s += a[j * n + i]; m++; } } return s / m; };
  fig({
    lesson: 'imagingfundamentals', section: 'Image reconstruction and digital processing', after: 2, lab: 'ct-step',
    caption: 'The sinogram of a chest slice made of simple shapes, with 70 parallel projections over 180° and no noise, and the two ways back to the image. The ramp filter removes the haze that plain back projection leaves.',
    draw: F => {
      const n = 72, P = NM().projector(n, 70, Math.PI), o = slice(n), s = NM().project(P, o, null), b = NM().backproject(P, s, null), f = NM().fbp(P, s, 'ramp', 1);
      const w = a => a[Math.round((n - 1) / 2 * 1.6) * n + (n >> 1)], bb = b.map(v => v / w(b));
      return {
        pictures: [
          { w: P.nb, h: P.na, tall: P.nb / P.na, data: s, lo: 0, hi: top(s), title: 'Sinogram', note: 'Across: detector position. Down: angle from 0° to 180°', smooth: false },
          { w: n, h: n, data: bb, lo: 0, hi: 1.8, title: 'Plain back projection', note: 'Scaled to 1 in the middle, grey scale 0 to 1.8' },
          { w: n, h: n, data: f, lo: 0, hi: 1.8, title: 'Filtered back projection', note: 'Ramp filter, same grey scale' },
        ],
        words: 'Each row of the sinogram is one projection, and each spot in the object draws a sine wave through the rows. The lung in the object is ' + F.n(inside(o, 0, n), 2) + ' times water. Filtered back projection gives ' + F.n(inside(f, 0, n), 2) + ' there, and plain back projection gives ' + F.n(inside(bb, 0, n), 2) + ', because every point is smeared over the whole image.',
      };
    },
  });

  // ================================================================ ctsim
  fig({
    lesson: 'ctsim', section: 'Beam energies and what they mean for CT numbers (7.1.1b)', after: 3, lab: 'ct-edphantom',
    caption: 'CT number against electron density for tissue-like materials at three tube voltages, worked out from the spectrum behind 20 cm of water. The curves agree up to soft tissue and part in bone.',
    draw: F => {
      const m = ['air', 'lungin', 'lungex', 'adipose', 'water', 'muscle', 'trab', 'dense', 'bone'], c = kv => m.map(k => [CT().red(k), CT().expectedHU(k, kv, 8, 20)]), a = c(80), b = c(120), d = c(140), q = CT().red('dense');
      return {
        chart: { x: { label: 'Electron density (× water)', unit: '× water', min: 0, max: 1.8 }, y: { label: 'CT number', unit: 'HU', min: -1000, max: 2500 },
          series: [{ name: '80 kV', pts: a, markers: true }, { name: '120 kV', pts: b, markers: true }, { name: '140 kV', pts: d, markers: true, dash: true }] },
        words: 'Lung, fat, water and muscle lie on one line at every voltage. Dense bone, with an electron density of ' + F.n(q, 2) + ', reads ' + F.n(F.at(a, q), 0, 'HU') + ' at 80 kV, ' + F.n(F.at(b, q), 0, 'HU') + ' at 120 kV and ' + F.n(F.at(d, q), 0, 'HU') + ' at 140 kV. A calibration curve measured at 120 kV would therefore give a wrong density to bone scanned at 80 kV.',
      };
    },
  });
  fig({
    lesson: 'ctsim', section: 'Image quality and artifacts (7.1.1d)', after: 3, lab: 'ct-metal',
    caption: 'Three faults made on purpose at 120 kV, without noise: a 20 cm water cylinder without beam-hardening correction, a pelvis with two iron hips, and water with one detector element 2% too sensitive.',
    draw: F => {
      const n = 64, m = 64, C = CT(), run = o => C.project(Object.assign({ kvp: 120, noise: false, nsub: 1 }, o)), im = (q, bhc, size) => C.reconstruct(q, { n: size || n, kernel: 'soft', bhc: bhc });
      const w = run({ phantom: 'water', sfov: 24, ndet: 64, nproj: 45 }), a = im(w, false, m), b = im(run({ phantom: 'pelvis', metal: 'two', sfov: 42, ndet: 80, nproj: 160 }), true);
      for (let v = 0; v < w.nproj; v++) w.p[v * w.ndet + 40] -= Math.log(1.02);          // one element that reads 2% too much signal
      const c = im(w, true, m);
      const mid = CT().hu(a, 0, 0, 1).mean, edge = CT().hu(a, 8.6, 0, .6).mean, band = CT().hu(b, 5, .5, 1).mean, soft = CT().hu(b, 0, 7, 1).mean;
      return {
        pictures: [
          { w: m, h: m, data: a.hu, lo: mid - 60, hi: mid + 90, title: 'Cupping', note: 'Window 150 HU wide' },
          { w: n, h: n, data: b.hu, lo: -400, hi: 440, title: 'Metal', note: 'Window −400 to 440 HU, 160 views' },
          { w: m, h: m, data: c.hu, lo: -30, hi: 30, title: 'Ring', note: 'Window −30 to 30 HU' },
        ],
        words: 'In the first picture the middle of the water reads ' + F.n(edge - mid, 0, 'HU') + ' lower than the edge. Between the two hips a dark band pulls muscle down to about ' + F.n(band, 0, 'HU') + ', while muscle away from the hips reads ' + F.n(soft, 0, 'HU') + '. The round black spot in the middle is gas in the bowel, not an artefact. One bad detector element draws a full ring, because it sees the same distance from the centre at every angle.',
      };
    },
  });

  // ================================================================ mri
  const TIS = { wm: ['White matter'], gm: ['Grey matter'], csf: ['CSF'] };
  fig({
    lesson: 'mri', section: 'Relaxation times and tissue contrast (7.2.1a, c)', after: 2, lab: 'imaging-contrast',
    caption: 'Recovery with T1 and decay with T2 at 1.5 T, as parts of the full magnetisation. The marks show a T1-weighted choice, TR 500 ms, and a T2-weighted choice, TE 100 ms.',
    draw: F => {
      const T = IM().DEFAULTS['1.5'], k = Object.keys(TIS), sig = (t, tr, te) => IM().seSignal(1, t.t1, t.t2, tr, te), v = k.map(i => T[i]);
      const r = v.map(t => grid(0, 5000, 125, x => 100 * sig(t, x, 0))), d = v.map(t => grid(0, 400, 100, x => 100 * sig(t, 1e9, x)));
      return {
        chart: [
          { label: 'Recovery', x: { label: 'Repetition time TR', unit: 'ms', min: 0, max: 5000 }, y: { label: 'Recovered', unit: '%', min: 0, max: 100 }, series: k.map((i, j) => ({ name: TIS[i][0], pts: r[j] })), rings: [{ s: 0, x: 500, text: '', value: fmt.fix(F.at(r[0], 500), 0) + '%' }] },
          { label: 'Decay', x: { label: 'Echo time TE', unit: 'ms', min: 0, max: 400 }, y: { label: 'Left', unit: '%', min: 0, max: 100 }, series: k.map((i, j) => ({ name: TIS[i][0], pts: d[j] })), rings: [{ s: 0, x: 100, text: '', value: fmt.fix(F.at(d[0], 100), 0) + '%' }] },
        ],
        words: 'After 500 ms white matter has recovered ' + F.n(F.at(r[0], 500), 0, '%') + ', grey matter ' + F.n(F.at(r[1], 500), 0, '%') + ' and CSF ' + F.n(F.at(r[2], 500), 0, '%') + ', so CSF is dark. At an echo time of 100 ms white matter keeps ' + F.n(F.at(d[0], 100), 0, '%') + ' and CSF ' + F.n(F.at(d[2], 100), 0, '%') + ', so with a long TR the CSF is bright.',
      };
    },
  });
  const head = (n, seq, o) => MR().contrast.image(MR().phantom('head', n), MR().contrast.tissueSet(1.5), seq, o);
  fig({
    lesson: 'mri', section: 'Image formation and k-space (7.2.1a)', after: 2, lab: 'imaging-kspace',
    caption: 'A T2-weighted slice of a model head made from all of k-space, from its centre only, and from everything except the centre. The centre carries the contrast and the outer part carries the edges.',
    draw: F => {
      const n = 128, a = head(n, { kind: 'se', TR: 4000, TE: 100 }), hi = top(a), k = MR().toKspace(a, n, n), c = new Float64Array(n * n), e = new Float64Array(n * n);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (Math.hypot(x - n / 2, y - n / 2) > 10) k.re[y * n + x] = k.im[y * n + x] = 0;
      const q = MR().toImage(k, n, n); for (let i = 0; i < n * n; i++) { c[i] = Math.hypot(q.re[i], q.im[i]); e[i] = Math.hypot(a[i] - q.re[i], q.im[i]); }
      let all = 0, out = 0; for (let i = 0; i < n * n; i++) { all += a[i] * a[i]; out += e[i] * e[i]; }
      const share = Math.PI * 100 / (n * n);
      return {
        pictures: [
          { w: n, h: n, data: a, lo: 0, hi: hi, title: 'All of k-space', note: 'Grey scale: 0 to full signal' },
          { w: n, h: n, data: c, lo: 0, hi: hi, title: 'Centre only', note: 'Radius 10 of 64 steps, same grey scale' },
          { w: n, h: n, data: e, lo: 0, hi: hi / 3, title: 'Without the centre', note: 'Grey scale: 0 to one third' },
        ],
        words: 'The centre disc holds only ' + F.n(100 * share, 0, '%') + ' of the points of k-space but ' + F.n(100 * (1 - out / all), 0, '%') + ' of the signal energy. Large areas have the right brightness in the picture made from it, but every border is blurred. The other ' + F.n(100 * (1 - share), 0, '%') + ' of the points add the sharp borders, and in them alone the large areas are dark.',
      };
    },
  });

  // ================================================================ nucmed
  fig({
    lesson: 'nucmed', section: 'SPECT and reconstruction (7.3.1a, b)', after: 1, lab: 'nm-rec-fbp',
    caption: 'Activity across a body 30 cm wide and 20 cm thick, with a hot spot of 3 cm in the middle that takes up 4 times as much. Both curves have a blur of 10 mm and no attenuation, scatter or noise. The body beside the spot is 1 on both.',
    draw: F => {
      const n = 72, px = 0.45, c = (n - 1) / 2, sg = 1 / 2.35482 / px, g = []; for (let i = -4; i <= 4; i++) g.push(Math.exp(-i * i / (2 * sg * sg))); const gs = g.reduce((a, b) => a + b, 0);
      const body = hot => {                                   // the slice, each element the mean of 4 × 4 points, then the blur
        const d = new Float64Array(n * n), t = new Float64Array(n * n), q = new Float64Array(n * n);
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) for (let k = 0; k < 16; k++) { const x = (i - c + (k % 4 - 1.5) / 4) * px, y = (j - c + ((k >> 2) - 1.5) / 4) * px; if ((x / 15) ** 2 + (y / 10) ** 2 <= 1) d[j * n + i] += (hot && x * x + y * y <= 2.25 ? 4 : 1) / 16; }
        const pass = (a, b, s, m) => { for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let v = 0; for (let k = -4; k <= 4; k++) { const u = (s === 1 ? i : j) + k; if (u >= 0 && u < n) v += g[k + 4] / gs * a[j * n + i + k * s]; } b[j * n + i] = v; } };
        pass(d, t, 1); pass(t, q, n); return q;
      };
      const o = body(true), z = body(false), sum = (a, i) => { let v = 0; for (let j = 0; j < n; j++) v += a[j * n + i]; return v; }, P = NM().projector(n, 60, Math.PI), f = NM().fbp(P, NM().project(P, o, null), 'ramp', 1), m = n / 2, k = 2 / (sum(z, m - 1) + sum(z, m)), a = [], b = [];
      for (let i = 0; i < n; i++) { const x = (i - c) * px; a.push([x, k * sum(o, i)]); b.push([x, (f[(m - 1) * n + i] + f[m * n + i]) / 2]); }
      return {
        chart: { x: { label: 'Position across the body', unit: 'cm', min: -16, max: 16 }, y: { label: 'Activity (× body)', unit: '× body', min: 0, max: 4.5 }, series: [{ name: 'Planar', pts: a }, { name: 'SPECT slice', pts: b }] },
        words: 'The planar image adds up the whole thickness of the body, so the hot spot stands only ' + F.n(100 * (F.peak(a)[1] - 1), 0, '%') + ' above the body around it. The slice holds only its own plane, and there the same spot reads about ' + F.n(F.peak(b)[1], 1) + ' times the body. This gain in contrast is the reason for SPECT. Its price is more noise.',
      };
    },
  });

  // ================================================================ ctphysics
  fig({
    lesson: 'ctphysics', section: 'Reconstruction by filtered back projection', after: 1, lab: 'ct-resolution',
    caption: 'One noisy set of 70 parallel projections of a disc with bars, reconstructed twice. The pure ramp keeps the thin bars and all the noise. The ramp with a Hann window gives a smooth image and loses the thin bars.',
    draw: F => {
      const n = 72, P = NM().projector(n, 70, Math.PI), o = new Float64Array(n * n), c = (n - 1) / 2, bars = [];
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (Math.hypot(i - c, j - c) < 34) o[j * n + i] = 1;
      let x = 8; for (const w of [1, 2, 3]) { bars.push([x, w]); for (let b = 0; b < 4; b++) for (let i = 0; i < w; i++) for (let j = 27; j < 45; j++) o[j * n + x + 2 * b * w + i] = 1.5; x += 7 * w + 7; }
      const s = NM().project(P, o, null), g = IQ().rng(5); for (let i = 0; i < s.length; i++) if (s[i] > 0) s[i] += 0.35 * g.g();
      const a = NM().fbp(P, s, 'ramp', 1), h = NM().fbp(P, s, 'hann', 1);
      const sd = q => { let m = 0, v = 0, k = 0; for (let j = 50; j < 63; j++) for (let i = 27; i < 45; i++) { m += q[j * n + i]; v += q[j * n + i] ** 2; k++; } m /= k; return 100 * Math.sqrt(v / k - m * m); };
      const dep = (q, t) => { let hi = 0, lo = 0; for (let j = 30; j < 42; j++) { for (let b = 0; b < 4; b++) hi += q[j * n + t[0] + 2 * b * t[1]]; for (let b = 0; b < 3; b++) lo += q[j * n + t[0] + (2 * b + 1) * t[1]]; } return 100 * (hi / 48 - lo / 36) / 0.5; };
      return {
        pictures: [{ w: n, h: n, data: a, lo: 0.5, hi: 1.6, title: 'Ramp filter, sharp', note: 'Grey scale: 0.5 to 1.6 times water' }, { w: n, h: n, data: h, lo: 0.5, hi: 1.6, title: 'Ramp with Hann window, soft', note: 'Same data, same grey scale' }],
        words: 'The noise in the plain part of the disc is ' + F.n(sd(a), 1, '%') + ' with the ramp and ' + F.n(sd(h), 1, '%') + ' with the Hann window. The middle bars, two pixels wide, keep ' + F.n(dep(a, bars[1]), 0, '%') + ' of their contrast with the ramp and ' + F.n(dep(h, bars[1]), 0, '%') + ' with the window. The thinnest bars vanish with the window. The dose is the same in both, so the kernel is a choice between detail and noise.',
      };
    },
  });

  // ================================================================ ctdosimetry
  fig({
    lesson: 'ctdosimetry', section: 'The CT dose descriptors: CTDI100, CTDIw, CTDIvol and DLP', after: 1, lab: 'xray-ct-body',
    caption: 'Dose along the axis from one rotation of a 40 mm beam at 120 kV in the 32 cm body phantom, in a simple model of primary plus scattered dose. The pencil chamber collects only the part inside its 100 mm.',
    draw: F => {
      const m = X().ctdiModel({ phantom: 'body', kvp: 120, mas: 200, N: 64, T: 0.625, pitch: 1, L: 40 }), lam = X().CT_PH.body.lam, B = m.B, G = u => (u <= 0 ? 0.5 * Math.exp(u) : 1 - 0.5 * Math.exp(-u));
      const at = (z, R, s) => R * ((Math.abs(z) < B / 2 ? 1 - s : 0) + s * (G((z + B / 2) / lam) - G((z - B / 2) / lam))), k = 100 / at(0, m.Rp, m.sp);
      const c = (R, s) => grid(-150, 150, 300, z => k * at(z + (Math.abs(Math.abs(z) - B / 2) < 1e-6 ? 1e-3 : 0), R, s)), e = c(m.Rp, m.sp), i = c(m.Rc, m.sc);
      const part = (p, z) => { let a = 0, t = 0; for (const q of p) { t += q[1]; if (Math.abs(q[0]) <= z) a += q[1]; } const far = 2 * p[p.length - 1][1] * lam; return 100 * a / (t + far); };
      return {
        chart: { x: { label: 'Position along the axis', unit: 'mm', min: -150, max: 150 }, y: { label: 'Dose (% of maximum)', unit: '%', min: 0, max: 110 }, series: [{ name: 'Edge', pts: e }, { name: 'Centre', pts: i }], zones: [{ x0: -50, x1: 50, label: 'chamber' }] },
        words: 'At the edge of the phantom about ' + F.n(part(e, B / 2), 0, '%') + ' of the dose falls inside the 40 mm beam. At the centre the dose is ' + F.n(F.at(i, 0), 0, '%') + ' of the edge value and most of it is scatter, which spreads far along the axis. The 100 mm chamber collects only about ' + F.n(100 * X().collect(B, lam, m.sc), 0, '%') + ' of the dose at the centre in this model. At the edge it collects more.',
      };
    },
  });

  fig({
    lesson: 'ctdosimetry', section: 'CTDIvol is not patient dose: size-specific dose estimates', after: 2, lab: 'xray-ct-body',
    caption: 'The factor that turns CTDI<sub>vol</sub> into the size-specific dose estimate (SSDE), against the effective diameter of the trunk, for the two reference phantoms. At the dashed level the displayed number and the estimate are equal.',
    draw: F => {
      const a = grid(8, 44, 72, d => X().ssdeFactor(d)), b = grid(8, 44, 72, d => 1.874799 * Math.exp(-0.03871313 * d));
      return {
        chart: { x: { label: 'Effective diameter', unit: 'cm', min: 8, max: 44 }, y: { label: 'Size factor', unit: 'factor', min: 0, max: 3 }, series: [{ name: '32 cm phantom', pts: a }, { name: '16 cm phantom', pts: b }], levels: [{ y: 1, label: 'equal' }], rings: [{ s: 0, x: 16, text: '16 cm', value: fmt.fix(F.at(a, 16), 2) }] },
        words: 'For a child of ' + F.n(16, 0, 'cm') + ' the factor is ' + F.n(F.at(a, 16), 2) + ' if the scanner refers to the 32 cm phantom, and for a large adult of ' + F.n(40, 0, 'cm') + ' it is ' + F.n(F.at(a, 40), 2) + '. The same displayed value therefore means ' + F.n(F.at(a, 16) / F.at(a, 40), 1) + ' times the dose in the child. With the 16 cm phantom the factor for the child is only ' + F.n(F.at(b, 16), 2) + ', so always ask which phantom is meant.',
      };
    },
  });

  // ================================================================ xraygen
  const tube = (kv, o) => X().beam(Object.assign({ anode: 'W', kvp: kv, angle: 12, ripple: 0, inh: 2.5 }, o));
  fig({
    lesson: 'xraygen', section: 'Making photons: bremsstrahlung and characteristic lines', after: 3, lab: 'xray-tube-80',
    caption: 'Spectra of a tungsten tube with 2.5 mm of aluminium at 60 kV and 100 kV for the same mAs, in steps of 1 keV. Each spectrum ends at the photon energy that equals the tube voltage.',
    draw: F => {
      const a = tube(60), b = tube(100), pb = perKeV(b, 1), k = 100 / F.peak(pb)[1], p = perKeV(a, k), q = perKeV(b, k), sum = s => s.w.reduce((x, y) => x + y, 0);
      return {
        chart: { x: { label: 'Photon energy', unit: 'keV', min: 0, max: 110 }, y: { label: 'Photons (% of maximum)', unit: '%', min: 0, max: 110 }, series: [{ name: '60 kV', pts: p }, { name: '100 kV', pts: q }] },
        words: 'At 60 kV the tube gives a smooth spectrum with a mean energy of ' + F.n(X().meanEnergy(a), 0, 'keV') + '. At 100 kV the mean is ' + F.n(X().meanEnergy(b), 0, 'keV') + ', and the K lines of tungsten stand on the curve near 59 keV and 67 keV. The same mAs gives ' + F.n(sum(b) / sum(a), 1) + ' times as many photons at 100 kV as at 60 kV.',
      };
    },
  });
  fig({
    lesson: 'xraygen', section: 'Focal spot, line-focus principle and heel effect', after: 2, lab: 'xray-tube-heel',
    caption: 'Air kerma across a field of 35 cm at 80 kV with an anode angle of 12°, at two distances from the focus. The anode side gets less, because its photons travel further inside the target.',
    draw: F => {
      const h = l => X().heel({ anode: 'W', kvp: 80, angle: 12, inh: 2.5, ripple: 0 }, 100, l), q = h(35).concat(h(35 * 11 / 12)).sort((a, b) => a.x - b.x), leave = q.map(p => [p.x, 100 * p.tube]), a = q.map(p => [p.x, 100 * p.receptor]);
      const b = grid(-17.5, 17.5, 28, x => F.at(leave, x / 1.8) * Math.pow(1 + (x / 180) ** 2, -1.5));
      return {
        chart: { x: { label: 'Position in the field', unit: 'cm', min: -17.5, max: 17.5 }, y: { label: 'Air kerma (% of centre)', unit: '%', min: 0, max: 120 }, series: [{ name: '100 cm', pts: a }, { name: '180 cm', pts: b }], zones: [{ x0: -17.5, x1: -5, label: 'cathode side' }, { x0: 5, x1: 17.5, label: 'anode side' }] },
        words: 'At 100 cm the kerma 15 cm from the centre is ' + F.n(F.at(a, -15), 0, '%') + ' of the central value on the cathode side and ' + F.n(F.at(a, 15), 0, '%') + ' on the anode side. At 180 cm the same field uses a narrower part of the beam, and the two sides are ' + F.n(F.at(b, -15), 0, '%') + ' and ' + F.n(F.at(b, 15), 0, '%') + '.',
      };
    },
  });

  // ================================================================ radiography
  fig({
    lesson: 'radiography', section: 'Anti-scatter grids', after: 3, lab: 'xray-abdomen-grid',
    caption: 'Part of the contrast that is left after scatter, against patient thickness, for a field of 35 cm by 43 cm and a 10:1 grid at 60 keV. The scatter comes from a simple teaching model.',
    draw: F => {
      const g = X().gridT({ ratio: 10, freq: 40, strip: 0.02, inter: 'aluminium' }, 60, 0), spr = t => X().sprModel(t, 35 * 43, 0), a = grid(2, 30, 56, t => 100 * g.Tp / (g.Tp + g.Ts * spr(t))), b = grid(2, 30, 56, t => 100 / (1 + spr(t)));
      return {
        chart: { x: { label: 'Thickness of water', unit: 'cm', min: 0, max: 30 }, y: { label: 'Contrast left', unit: '%', min: 0, max: 100 }, series: [{ name: 'With grid', pts: a }, { name: 'No grid', pts: b }], rings: [{ s: 0, x: 20, text: '20 cm', value: fmt.fix(F.at(a, 20), 0) + '%' }, { s: 1, x: 20, text: '', value: fmt.fix(F.at(b, 20), 0) + '%' }] },
        words: 'For 20 cm of water the scatter is ' + F.n(spr(20), 1) + ' times the primary beam. Without a grid only ' + F.n(F.at(b, 20), 0, '%') + ' of the contrast is left, and with the grid ' + F.n(F.at(a, 20), 0, '%') + ', which is ' + F.n(F.at(a, 20) / F.at(b, 20), 1) + ' times as much. For 5 cm the gain is only ' + F.n(F.at(a, 5) / F.at(b, 5), 1) + ' times, so a thin part needs no grid.',
      };
    },
  });
  fig({
    lesson: 'radiography', section: 'Geometry, magnification and unsharpness', after: 1,
    caption: 'The shadow of a sharp edge from the same focal spot, with the object near the receptor and far from it. Distances are to scale. The focal spot is drawn 140 times too wide, so that the blur can be seen.',
    draw: F => {
      const sid = 100, oid = [10, 40], M = oid.map(o => sid / (sid - o)), U = M.map(m => m - 1);
      return {
        label: 'Two drawings of a focal spot, an object with a sharp edge and the blurred shadow on the receptor',
        svg: (w, k) => {
          const top = 34 * k, H = 210, z = v => top + H * v / 100, f = 14 * H / 100, half = w / 2, out = [], mid = [half * 0.42, half * 1.42];
          mid.forEach((x, i) => {
            const zo = z(sid - oid[i]), zr = z(sid), a = x - f / 2, b = x + f / 2, m = U[i], left = x - half * 0.3, hit = q => x + (x - q) * m;
            out.push(F.poly([[a, top], [b, top], [hit(a), zr], [hit(b), zr]].slice(0, 2).concat([[x, zo]]), 'beam'), F.poly([[x, zo], [hit(b), zr], [hit(a), zr]], 'beam'));
            out.push(F.seg(a, top, hit(a), zr, 'k1'), F.seg(b, top, hit(b), zr, 'k1'));
            out.push(F.box(left, zo - 3, x - left, 6, 'steel'), F.seg(a, top, b, top, 'ka'), F.seg(left, zr, x + half * 0.36, zr, 'k'));
            out.push(F.seg(hit(b), zr + 7, hit(a), zr + 7, 'ka'));
            out.push(F.text(x, top - 10 * k, i ? 'far from the receptor' : 'near the receptor', 'b', 'middle'), F.text(left, zo - 9 * k, 'object', 'dim', 'start'));
            out.push(F.text((hit(a) + hit(b)) / 2, zr + 24 * k, 'blur', '', 'middle'));
          });
          out.push(F.text(mid[0] + f / 2 + 8, top + 5 * k, 'focal spot', 'dim', 'start'), F.text(mid[1] + f * U[1] / 2 + 6, z(sid) - 7 * k, 'receptor', 'dim', 'start'));
          return { h: z(sid) + 34 * k, body: out.join('') };
        },
        words: 'The focus is ' + F.n(sid, 0, 'cm') + ' from the receptor in both drawings. With the object ' + F.n(oid[0], 0, 'cm') + ' in front of the receptor the magnification is ' + F.n(M[0], 2) + ', and a focal spot of 1 mm blurs the edge over ' + F.n(U[0], 2, 'mm') + '. At ' + F.n(oid[1], 0, 'cm') + ' the magnification is ' + F.n(M[1], 2) + ' and the blur is ' + F.n(U[1], 2, 'mm') + ', six times as much.',
      };
    },
  });

  // ================================================================ dxdetectors
  fig({
    lesson: 'dxdetectors', section: 'Direct conversion, CCD and CMOS receptors', after: 2, lab: 'xray-detector-cr',
    caption: 'Share of photons absorbed by three receptor layers against photon energy: caesium iodide (CsI, 150 mg/cm²), selenium (a-Se, 0.5 mm) and a storage phosphor (BaFBr, 50 mg/cm²). The steps of CsI and BaFBr are the K edges of iodine, caesium and barium.',
    draw: F => {
      const D = X().DETECTORS, c = (k, cw) => grid(15, 100, 170, e => 100 * X().absorb(D[k], cw, e)), a = c('csi', 150), b = c('se', 215), d = c('cr', 50);
      return {
        chart: { x: { label: 'Photon energy', unit: 'keV', min: 15, max: 100 }, y: { label: 'Absorbed', unit: '%', min: 0, max: 105 }, series: [{ name: 'CsI', pts: a }, { name: 'a-Se', pts: b }, { name: 'BaFBr', pts: d }], rings: [{ s: 0, x: 60, text: '60 keV', value: fmt.fix(F.at(a, 60), 0) + '%' }] },
        words: 'At 20 keV, a mammography energy, the selenium layer absorbs nearly every photon. At 60 keV it absorbs ' + F.n(F.at(b, 60), 0, '%') + ', the caesium iodide ' + F.n(F.at(a, 60), 0, '%') + ' and the storage phosphor ' + F.n(F.at(d, 60), 0, '%') + '. Iodine, caesium and barium have their K edges between 33 keV and 38 keV, and this is why they suit general radiography.',
      };
    },
  });
  fig({
    lesson: 'dxdetectors', section: 'DQE, NPS and the dose argument', after: 3, lab: 'iq-dqelow',
    caption: 'DQE of a model flat panel with 0.15 mm pixels at three receptor doses. Its electronic noise equals 4 absorbed photons in each pixel and stays the same when the dose falls, so it takes a larger share. The lab starts with a noisier panel.',
    draw: F => {
      const c = K => grid(0, 3.3, 66, f => IQ().dqeTrue({ K: K, pitch: 0.15, sigma: 0.06, eta: 0.7, q: 30000, elec: 4, alpha: 1 }, f)), a = c(2.5), b = c(0.05), d = c(0.01);
      return {
        chart: { x: { label: 'Spatial frequency', unit: 'lp/mm', min: 0, max: 3.3 }, y: { label: 'DQE', unit: 'DQE', min: 0, max: 0.8 }, series: [{ name: '2.5 µGy', pts: a }, { name: '0.05 µGy', pts: b }, { name: '0.01 µGy', pts: d }] },
        words: 'At 2.5 µGy, a radiography dose, the DQE is ' + F.n(a[0][1], 2) + ' at zero frequency and ' + F.n(F.at(a, 2), 2) + ' at 2 lp/mm. At 0.05 µGy, near the dose of one fluoroscopy frame, it starts at ' + F.n(b[0][1], 2) + ', and at 0.01 µGy at ' + F.n(d[0][1], 2) + '. The fine detail is lost first. A panel for fluoroscopy therefore needs a high gain or little electronic noise.',
      };
    },
  });
  fig({
    lesson: 'dxdetectors', section: 'Sampling, aliasing and the digital MTF', after: 1,
    caption: 'A pattern of 4 lp/mm, finer than the Nyquist frequency of 2.5 lp/mm, sampled every 0.2 mm. The dots are the samples. The slow wave runs through the same dots, and it is the pattern that the image shows.',
    draw: F => {
      const p = 0.2, f = 4, g = 1 / p - f, w = v => x => 50 + 50 * Math.cos(2 * Math.PI * v * x), a = grid(0, 2, 240, w(f)), s = [], b = grid(0, 2, 100, w(g)); for (let i = 0; i <= 10; i++) s.push([i * p, w(f)(i * p)]);
      return {
        chart: { tags: false, x: { label: 'Position', unit: 'mm', min: 0, max: 2 }, y: { label: 'Signal', unit: '%', min: -5, max: 105 }, series: [{ name: 'True pattern', pts: a }, { name: 'Recorded pattern', pts: b }, { name: 'Samples', pts: s, markers: 'circle', width: 0.01 }] },
        words: 'The true pattern has ' + F.n(f, 0, 'lp/mm') + '. With a pitch of ' + F.n(p, 1, 'mm') + ' the Nyquist frequency is ' + F.n(1 / (2 * p), 1, 'lp/mm') + ', so there are not enough samples to follow it. The samples fit a false pattern of ' + F.n(1 / p, 0) + ' − ' + F.n(f, 0) + ' = ' + F.n(g, 0, 'lp/mm') + ' equally well. After sampling nothing can tell the two apart.',
      };
    },
  });

  // ================================================================ fluoroscopy
  fig({
    lesson: 'fluoroscopy', section: 'Acquisition modes, image processing and digital subtraction angiography', after: 3,
    caption: 'A model subtraction with photons of 60 keV and 20,000 photons in each pixel of the open beam. The vessels hold 60 mg of iodine per mL. The subtraction removes bone and tissue and leaves the vessels with more noise.',
    draw: F => {
      const n = 96, mask = new Float64Array(n * n), live = new Float64Array(n * n), dif = new Float64Array(n * n), g = IQ().rng(11), io = 0.06 * X().mat('i').mu(60), mw = IM().muLin('soft', 60), mb = IM().muLin('bone', 60) - mw;
      const V = [[14, 90, 44, 58, 2.6], [44, 58, 52, 8, 1.8], [44, 58, 84, 34, 1.5], [62, 48, 74, 82, 1], [49, 28, 24, 12, 0.8]];
      const vessel = (x, y) => { let t = 0; for (const v of V) { const dx = v[2] - v[0], dy = v[3] - v[1], u = Math.max(0, Math.min(1, ((x - v[0]) * dx + (y - v[1]) * dy) / (dx * dx + dy * dy))), d = Math.hypot(x - v[0] - u * dx, y - v[1] - u * dy); if (d < v[4]) t = Math.max(t, 0.2 * Math.sqrt(v[4] * v[4] - d * d)); } return t; };
      const bone = (x, y) => { let t = 0; for (const e of [[30, 30, 26, 5, 0.5], [30, 52, 27, 5, 0.35], [31, 74, 27, 5, 0.2], [74, 48, 9, 60, 0]]) { const c = Math.cos(e[4]), s = Math.sin(e[4]), u = ((x - e[0]) * c + (y - e[1]) * s) / e[2], v = (-(x - e[0]) * s + (y - e[1]) * c) / e[3]; const q = 1 - u * u - v * v; if (q > 0) t += (e[4] ? 0.8 : 1.8) * Math.sqrt(q); } return t; };
      const S = [0, 0, 0]; let mv = 0;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const base = mw * (15 - 3 * ((i - 48) / 48) ** 2) + mb * bone(i, j), t = vessel(i, j), q = b => { const N = 20000 * Math.exp(-b); return Math.log((N + Math.sqrt(N) * g.g()) / 20000); }, k = j * n + i;
        mask[k] = q(base); live[k] = q(base + io * t); dif[k] = live[k] - mask[k]; mv = Math.max(mv, io * t); if (t === 0) { S[0]++; S[1] += dif[k] * dif[k]; S[2] += Math.exp(base) / 20000; }
      }
      return {
        pictures: [
          { w: n, h: n, data: mask, lo: -4.2, hi: -2.2, title: 'Mask', note: 'Logarithm of the signal, −4.2 to −2.2' },
          { w: n, h: n, data: live, lo: -4.2, hi: -2.2, title: 'With contrast', note: 'Same grey scale' },
          { w: n, h: n, data: dif, lo: -0.28, hi: 0.12, title: 'Contrast minus mask', note: 'Grey scale −0.28 to 0.12' },
        ],
        words: 'The largest vessel is ' + F.n(0.2 * V[0][4], 1, 'cm') + ' wide and changes the logarithm of the signal by ' + F.n(mv, 2) + '. In the second picture it is hard to follow across the bones. In the subtraction the bones are gone, but the noise is ' + F.n(Math.sqrt(S[1] / S[0]), 3) + ' instead of ' + F.n(Math.sqrt(S[2] / S[0]), 3) + ' in one frame, which is √2 times as much.',
      };
    },
  });
  fig({
    lesson: 'fluoroscopy', section: 'Peak skin dose', after: 4, lab: 'xray-fl-spread',
    caption: 'Skin dose of the same long procedure (40 minutes and 2,400 acquired frames) from one direction at 30°, and shared between five directions 20° and 3 cm apart. Across: angle around the patient, with the middle of the back at 0° in the centre. Down: 60 cm along the body.',
    draw: F => {
      const f = { mode: 'normal', rate: 15, fov: 17, recv: 'fpd', thick: 24, ssd: 62, collim: 1, filt: 0.2, grid: true, sid: 100 }, one = X().skinMap(f, [{ angle: 30, z: 0, fluoro: 2400, cine: 2400 }]), five = X().skinMap(f, [-2, -1, 0, 1, 2].map(i => ({ angle: 20 * i, z: 3 * i, fluoro: 480, cine: 480 })));
      const p = (m, t) => ({ w: m.nx, h: m.nz, data: m.v.map((v, i) => m.v[i - i % 72 + (i + 36) % 72]), lo: 0, hi: 2.6, map: 'dose', title: t, note: 'Colour scale: 0 to 2.6 Gy' });
      return {
        pictures: [p(one, 'One direction'), p(five, 'Five directions')],
        words: 'From one direction the highest skin dose is ' + F.n(one.peak, 1, 'Gy') + '. Spread over five directions it is ' + F.n(five.peak, 1, 'Gy') + ', although the kerma-area product is almost the same, ' + F.n(one.kap, 0, 'Gy cm²') + ' and ' + F.n(five.kap, 0, 'Gy cm²') + '. The fields still overlap here. A smaller field or larger steps would lower the peak further.',
      };
    },
  });

  // ================================================================ mammography
  fig({
    lesson: 'mammography', section: 'The tube: target, filter, voltage, focal spot and geometry', after: 2, lab: 'xray-tube-mammo',
    caption: 'Two mammography spectra at 28 kV, each scaled to its own maximum: a molybdenum target with 30 µm of molybdenum, and a tungsten target with 50 µm of rhodium. Steps of 0.5 keV.',
    draw: F => {
      const s = ['momo', 'wrh'].map(c => X().mammoBeam({ combo: c, kvp: 28 })), p = s.map(v => { const a = perKeV(v, 1, 0.5), k = 100 / F.peak(a)[1]; return a.map(q => [q[0], k * q[1]]); }), part = v => { let a = 0, t = 0; v.E.forEach((e, i) => { t += v.w[i]; if (e > 17 && e < 20) a += v.w[i]; }); return 100 * a / t; };
      return {
        chart: { x: { label: 'Photon energy', unit: 'keV', min: 8, max: 30 }, y: { label: 'Photons (% of maximum)', unit: '%', min: 0, max: 110 }, series: [{ name: 'Mo/Mo', pts: p[0] }, { name: 'W/Rh', pts: p[1] }] },
        words: 'With molybdenum, ' + F.n(part(s[0]), 0, '%') + ' of the photons lie between 17 keV and 20 keV, most of them in the two K lines. The tungsten target has no K lines at this voltage. Its rhodium filter lets photons through up to 23 keV, so the mean energy is ' + F.n(X().meanEnergy(s[1]), 1, 'keV') + ' instead of ' + F.n(X().meanEnergy(s[0]), 1, 'keV') + '.',
      };
    },
  });

  // ================================================================ iqmetrics
  fig({
    lesson: 'iqmetrics', section: 'Spatial resolution: PSF, LSF, ESF and MTF', after: 2, lab: 'iq-edge',
    caption: 'Two Gaussian line spread functions and their modulation transfer functions. The wider the line, the faster the contrast falls with frequency.',
    draw: F => {
      const w = [0.1, 0.2], l = w.map(v => grid(-0.8, 0.8, 160, x => 100 * Math.exp(-x * x / (2 * v * v)))), m = w.map(v => grid(0, 5, 100, f => Math.exp(-2 * Math.PI ** 2 * v * v * f * f))), nm = v => 'σ ' + fmt.fix(v, 1) + ' mm';
      return {
        chart: [
          { label: 'Line spread function', x: { label: 'Position', unit: 'mm', min: -0.8, max: 0.8 }, y: { label: 'Signal', unit: '%', min: 0, max: 110 }, series: w.map((v, i) => ({ name: nm(v), pts: l[i] })) },
          { label: 'Modulation transfer function', x: { label: 'Spatial frequency', unit: 'lp/mm', min: 0, max: 5 }, y: { label: 'MTF', unit: 'MTF', min: 0, max: 1 }, series: w.map((v, i) => ({ name: nm(v), pts: m[i] })), levels: [{ y: 0.1, label: '10%' }] },
        ],
        words: 'The narrow line is ' + F.n(2 * F.cross(l[0].slice(80), 50), 2, 'mm') + ' wide at half height and the wide one ' + F.n(2 * F.cross(l[1].slice(80), 50), 2, 'mm') + '. The MTF falls to 10% at ' + F.n(F.cross(m[0], 0.1), 1, 'lp/mm') + ' for the narrow line and at ' + F.n(F.cross(m[1], 0.1), 1, 'lp/mm') + ' for the wide one. Twice the blur gives half the limiting frequency.',
      };
    },
  });
  fig({
    lesson: 'iqmetrics', section: 'Noise power spectrum', after: 2, lab: 'iq-ct',
    caption: 'Two uniform CT images of the same phantom with a smooth and with a standard kernel, scaled to the same standard deviation of 10 HU. One number for the noise does not tell them apart, but the noise power spectrum does.',
    draw: F => {
      const n = 128, make = k => {
        const c = { mode: 'ct', kernel: k, pitch: 0.5, ctSd: 10 }, d = IQ().flatField(c, { n: n, seed: 4 }).data; let v = 0; for (const x of d) v += x * x; const q = 10 / Math.sqrt(v / d.length);
        const P = IQ().npsTrue2D(c, n), r = []; for (let i = 1; i < n / 2; i++) r.push([i / (n * 0.5), P[i]]); return { d: d.map(x => x * q), top: F.peak(r)[0] };
      }, a = make('smooth'), b = make('std');
      return {
        pictures: [{ w: n, h: n, data: a.d, lo: -30, hi: 30, title: 'Smooth kernel', note: 'Window −30 to 30 HU, 64 mm wide', smooth: false }, { w: n, h: n, data: b.d, lo: -30, hi: 30, title: 'Standard kernel', note: 'Same window, same standard deviation', smooth: false }],
        words: 'The noise of the smooth kernel comes in blotches. Its power spectrum is highest at ' + F.n(a.top, 2, 'lp/mm') + ', so a typical blotch and its gap measure ' + F.n(1 / a.top, 0, 'mm') + '. The standard kernel has its peak at ' + F.n(b.top, 2, 'lp/mm') + ', a pattern of ' + F.n(1 / b.top, 1, 'mm') + '. A faint lesion of a few millimetres hides more easily in the blotches.',
      };
    },
  });
  fig({
    lesson: 'iqmetrics', section: 'ROC analysis and diagnostic performance', after: 1, lab: 'iq-roc',
    caption: 'ROC curves for a reader whose scores follow two normal distributions of equal width. The number d′ is the distance between their means in standard deviations. Each point on a curve is one threshold.',
    draw: F => {
      const Q = IQ(), c = d => { const p = [[0, 0]]; for (let t = 4; t >= -4 - d; t -= 0.08) p.push([100 * Q.Phi(-t), 100 * Q.Phi(d - t)]); p.push([100, 100]); return p; }, d = [0, 1, 2], p = d.map(c), auc = d.map(v => Q.Phi(v / Math.SQRT2));
      return {
        chart: { x: { label: 'False positive fraction', unit: '%', min: 0, max: 100 }, y: { label: 'True positive fraction', unit: '%', min: 0, max: 100 }, series: d.map((v, i) => ({ name: 'd′ = ' + v, pts: p[i] })), rings: [{ s: 1, x: 20, text: '', value: fmt.fix(F.at(p[1], 20), 0) + '%' }, { s: 2, x: 20, text: '', value: fmt.fix(F.at(p[2], 20), 0) + '%' }] },
        words: 'If 20% of the healthy cases are called positive, the reader with d′ = 1 finds ' + F.n(F.at(p[1], 20), 0, '%') + ' of the sick ones and the reader with d′ = 2 finds ' + F.n(F.at(p[2], 20), 0, '%') + '. The areas under the curves are ' + F.n(auc[0], 2) + ', ' + F.n(auc[1], 2) + ' and ' + F.n(auc[2], 2) + '. A stricter threshold moves the point down along the same curve.',
      };
    },
  });

  // ================================================================ imageproc
  fig({
    lesson: 'imageproc', section: 'Pixel operations, window and level, and projections', after: 3, lab: 'ct-thorax',
    caption: 'One model chest slice with 12 HU of noise, shown through three windows. The stored CT numbers are the same in all three pictures.',
    draw: F => {
      const n = 128, m = slice(n), g = IQ().rng(3), c = (n - 1) / 2, hu = new Float64Array(n * n), key = [[1.8, 700], [1.1, 55], [1, 30], [0.3, -820]];
      for (let k = 0; k < n * n; k++) { let v = -1000; for (const q of key) if (Math.abs(m[k] - q[0]) < 0.01) v = q[1]; hu[k] = v; }
      const put = (x, y, r, v, on) => { for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i; if (((i - c) / c - x) ** 2 + ((c - j) / c - y) ** 2 <= r * r && (!on || hu[k] === on)) hu[k] = v; } };
      for (const v of [[-.3, .2, .03], [-.38, 0, .025], [-.5, .25, .018], [-.56, -.05, .016], [.3, 0, .03], [.36, .3, .022], [.6, -.1, .016], [-.62, .12, .012]]) put(v[0], v[1], v[2], 30, -820);
      put(0, -.42, .07, 250); put(.06, .24, .06, 85); for (const a of [20, 50, 130, 160, 205, 335]) { const t = a * Math.PI / 180; put(.84 * Math.cos(t), .6 * Math.sin(t), .035, 700); }
      for (let k = 0; k < n * n; k++) hu[k] += 12 * g.g();
      const W = [['Lung window', -600, 1500], ['Soft-tissue window', 40, 350], ['Bone window', 400, 1800]], sg = v => 255 * Math.max(0, Math.min(1, v));
      return {
        pictures: W.map(w => ({ w: n, h: n, data: hu, lo: w[1] - w[2] / 2, hi: w[1] + w[2] / 2, title: w[0], note: 'Level ' + String(w[1]).replace('-', '−') + ' HU, width ' + fmt.fix(w[2], 0) + ' HU' })),
        words: 'The lung is grey only in the lung window. In the soft-tissue window everything below ' + F.n(40 - 175, 0, 'HU') + ' is black. The blood in the heart, with a little contrast medium (85 HU), and the tissue beside it (55 HU) differ by ' + F.n(sg((85 + 135) / 350) - sg((55 + 135) / 350), 0) + ' grey levels of 256 in the soft-tissue window and by only ' + F.n(sg((85 + 500) / 1800) - sg((55 + 500) / 1800), 0) + ' in the bone window. The inside of the spine shows only there.',
      };
    },
  });
  // ================================================================ imageoptim
  fig({
    lesson: 'imageoptim', section: 'Figures of merit: dose, noise and contrast together', after: 1, lab: 'iq-cd',
    caption: 'Discs of 16, 8, 4 and 2 pixels (across) with a contrast of 6, 3, 1.5 and 0.75% (down) at three doses. Only quantum noise is present, with 400, 1,600 and 6,400 detected photons in each pixel.',
    draw: F => {
      const n = 128, cell = 32, D = [16, 8, 4, 2], C = [0.06, 0.03, 0.015, 0.0075], N = [400, 1600, 6400], sig = new Float64Array(n * n);
      D.forEach((d, i) => { const q = IQ().disc(cell, d, 15.5, 15.5); C.forEach((v, j) => { for (let y = 0; y < cell; y++) for (let x = 0; x < cell; x++) sig[(j * cell + y) * n + i * cell + x] = v * q[y * cell + x]; }); });
      const im = N.map((v, k) => { const g = IQ().rng(20 + k); return sig.map(x => x + g.g() / Math.sqrt(v)); }), seen = N.map(v => { let m = 0; for (const d of D) for (const c of C) if (c * Math.sqrt(v * Math.PI * d * d / 4) >= 5) m++; return m; });
      return {
        pictures: im.map((d, i) => ({ w: n, h: n, data: d, lo: -0.1, hi: 0.13, title: ['Lowest dose', '4 times the dose', '16 times the dose'][i], note: 'Noise ' + fmt.fix(100 / Math.sqrt(N[i]), 2) + '% in each pixel' + (i ? '' : ', grey scale −10% to 13%'), smooth: false })),
        words: 'Four times the dose halves the noise. The Rose rule asks for a signal-to-noise ratio of 5. By this rule ' + F.n(seen[0], 0) + ' of the 16 discs can be seen at the lowest dose, ' + F.n(seen[1], 0) + ' at four times that dose and ' + F.n(seen[2], 0) + ' at sixteen times. The small and faint discs are lost first.',
      };
    },
  });

  // ================================================================ mrsequences
  fig({
    lesson: 'mrsequences', section: 'Magnetisation, relaxation and weighting (7.1.4a, b; G3.4)', after: 3, lab: 'mrphys-contrast-t1w',
    caption: 'One slice of a model head at 1.5 T with three pairs of spin-echo timing. Only TR and TE change between the pictures. The round spot is a lesion with long T1 and T2.',
    draw: F => {
      const n = 128, h = MR().phantom('head', n), t = MR().contrast.tissueSet(1.5), Q = [['T1-weighted', 450, 12], ['Proton density', 4000, 12], ['T2-weighted', 4000, 100]].map(q => { const e = { kind: 'se', TR: q[1], TE: q[2] }, d = MR().contrast.image(h, t, e); return { q: q, d: d, s: MR().contrast.signals(t, e) }; });
      const ratio = i => Q[i].s.csf / Q[i].s.wm;
      return {
        pictures: Q.map(v => ({ w: n, h: n, data: v.d, lo: 0, hi: top(v.d), title: v.q[0], note: 'TR ' + v.q[1] + ' ms, TE ' + v.q[2] + ' ms, own grey scale' })),
        words: 'The fluid in the ventricles gives ' + F.n(ratio(0), 1) + ' times the signal of white matter in the T1-weighted picture, ' + F.n(ratio(1), 1) + ' times in the proton density picture and ' + F.n(ratio(2), 1) + ' times in the T2-weighted picture. Grey and white matter change places too. White matter is the brighter one only with the short TR.',
      };
    },
  });
  fig({
    lesson: 'mrsequences', section: 'Spatial localisation (7.1.4a; T2.5.6c)', after: 2, lab: 'mrphys-spins-echo',
    caption: 'One repetition of a spin-echo sequence with an echo time TE of 20 ms. The time runs to the right and is to scale, and the heights are not. The phase gradient is drawn with all its steps, but each repetition uses only one of them.',
    draw: F => {
      const S = BL.mrphys.seq.spinEcho({ TE: 20 }), it = k => S.items.find(i => i.key === k), mid = i => (i.t0 + i.t1) / 2, t90 = mid(it('rf90')), te = S.spans[0].t1 - S.spans[0].t0, adc = it('adc');
      return {
        label: 'Timing of a spin echo: radio pulses, slice, phase and read gradients, and the echo that is sampled',
        svg: (w, k) => {
          const x0 = 50 * k, X1 = t => x0 + (w - x0 - 10) * t / S.duration, R = ['rf', 'gss', 'gpe', 'gro', 'sig'], N = ['RF', 'Slice', 'Phase', 'Read', 'Signal'], st = 42, y0 = 46 * k, Y = r => y0 + st * R.indexOf(r), out = [], yb = Y('sig') + 44 * k;
          const line = (f, c) => { let d = ''; for (let i = 0; i <= 80; i++) { const q = f(i / 80); d += (i ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1); } return F.path(d, c); };
          for (const t of [t90, t90 + te]) out.push(F.seg(X1(t), Y('rf'), X1(t), yb, 'kd dash'));
          R.forEach((r, i) => out.push(F.seg(x0, Y(r), w - 10, Y(r), 'kd'), F.text(4, Y(r) + 4.5 * k, N[i], 'b', 'start')));
          for (const i of S.items) {
            const a = X1(i.t0), b = X1(i.t1), y = Y(i.row), A = (i.amp || 1) * (i.row === 'rf' ? 28 : 24), u = Math.min(5, (b - a) * 0.2), trap = h => [[a, y], [a + u, y - h], [b - u, y - h], [b, y]];
            if (i.kind === 'sinc') out.push(line(q => { const x = 2 * (2 * q - 1); return [a + q * (b - a), y - A * (Math.abs(x) < 1e-9 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x))]; }, 'k1'));
            else if (i.kind === 'echo') out.push(line(q => { const v = 2 * q - 1; return [a + q * (b - a), y - A * Math.exp(-((2.2 * v) ** 2)) * Math.cos(6 * Math.PI * v)]; }, 'k3'));
            else if (i.kind === 'trap') out.push(F.poly(trap(A), 'f2'));
            else if (i.kind === 'table') for (let q = -3; q <= 3; q++) if (q) out.push(F.path('M' + trap(A * q / 3).map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L'), 'k2'));
          }
          out.push(F.text(X1(t90), Y('rf') - 28, '90°', '', 'middle'), F.text(X1(mid(it('rf180'))), Y('rf') - 34, '180°', '', 'middle'));
          out.push(F.dim(X1(t90), yb, X1(t90 + te), yb), F.text(X1(t90 + te / 2), yb - 6, 'TE ' + te + ' ms', 'num', 'middle'));
          return { h: yb + 12, body: out.join('') };
        },
        words: 'The 90° pulse makes the signal, and the 180° pulse, ' + F.n(mid(it('rf180')) - t90, 0, 'ms') + ' later, turns the spins back so that an echo stands at ' + F.n(te, 0, 'ms') + '. The slice gradient is on during each pulse, and the read gradient is on during the ' + F.n(adc.t1 - adc.t0, 0, 'ms') + ' in which the echo is sampled. The phase gradient acts once, after the first pulse. All this is repeated after the time TR with the next phase step.',
      };
    },
  });
  fig({
    lesson: 'mrsequences', section: 'Spin echo, fast spin echo and inversion recovery (7.1.4b; T2.5.6c)', after: 2, lab: 'mrphys-contrast-flair',
    caption: 'Size of the signal after an inversion pulse against the inversion time TI, for TR 10 s at 1.5 T and without T2 decay. A tissue gives no signal at the moment when its recovery passes zero.',
    draw: F => {
      const K = ['wm', 'fat', 'csf'], T = K.map(k => Object.assign({}, MR().tissue(k, 1.5), { pd: 1 })), c = T.map(t => { const p = []; for (let i = 0; i <= 200; i++) { const x = 50 * Math.pow(100, i / 200); p.push([x, 100 * MR().irMag(t, 10000, x, 0)]); } return p; }), nul = T.map(t => MR().tiNull(t.t1, 10000));
      return {
        chart: { x: { label: 'Inversion time TI', unit: 'ms', log: true, min: 50, max: 5000 }, y: { label: 'Signal', unit: '%', min: 0, max: 100 }, series: ['White matter', 'Fat', 'CSF'].map((s, i) => ({ name: s, pts: c[i] })), rings: [{ s: 1, x: nul[1], text: 'STIR', value: fmt.fix(nul[1], 0) + ' ms' }, { s: 2, x: nul[2], text: 'FLAIR', value: fmt.fix(nul[2], 0) + ' ms' }] },
        words: 'Fat, with a T1 of ' + F.n(T[1].t1, 0, 'ms') + ', is nulled at ' + F.n(nul[1], 0, 'ms') + '. This is STIR. CSF, with a T1 of ' + F.n(T[2].t1, 0, 'ms') + ', is nulled at ' + F.n(nul[2], 0, 'ms') + ', and there white matter has already recovered to ' + F.n(F.at(c[0], nul[2]), 0, '%') + '. This is FLAIR, which shows lesions beside dark fluid.',
      };
    },
  });

  // ================================================================ mrsafety
  fig({
    lesson: 'mrsafety', section: 'The static field: projectiles, torque and the fringe field (4.6.1d; T2.5.6s)', after: 2, lab: 'mrphys-safety-field',
    caption: 'A model 1.5 T magnet along its axis, with and without active shielding: the field, and its gradient, which sets the pull on steel.',
    draw: F => {
      const S = MR().safety, d = ['shielded', 'unshielded'], b = d.map(k => grid(0, 9, 180, z => 1000 * S.axialField(k, 1.5, z))), g = d.map(k => grid(0, 3, 120, z => Math.abs(S.axialGradient(k, 1.5, z)))), N = ['Shielded', 'Unshielded'], l = b.map(p => F.cross(p.slice(20), 0.5)), pk = F.peak(g[0]);
      return {
        chart: [
          { label: 'Field', x: { label: 'Distance from the centre', unit: 'm', min: 0, max: 9 }, y: { label: 'Field', unit: 'mT', log: true, min: 0.01, max: 3000 }, series: N.map((s, i) => ({ name: s, pts: b[i] })), levels: [{ y: 0.5, label: '0.5 mT' }] },
          { label: 'Gradient of the field', x: { label: 'Distance from the centre', unit: 'm', min: 0, max: 3 }, y: { label: 'Gradient', unit: 'T/m', min: 0, max: 3 }, series: N.map((s, i) => ({ name: s, pts: g[i] })) },
        ],
        words: 'The field of the shielded magnet falls to 0.5 mT at ' + F.n(l[0], 1, 'm') + ', and that of the unshielded magnet at ' + F.n(l[1], 1, 'm') + '. The gradient is zero at the centre and highest at ' + F.n(pk[0], 1, 'm') + ', near the entrance of the bore, with ' + F.n(pk[1], 1, 'T/m') + '. At 2 m it has fallen to ' + F.n(F.at(g[0], 2), 3, 'T/m') + ', so the pull on steel grows suddenly near the bore.',
      };
    },
  });

  // ================================================================ usphysics
  fig({
    lesson: 'usphysics', section: 'Attenuation and gain (1.2.1b)', after: 2, lab: 'imaging-ultrasound',
    caption: 'Loss of an echo on the way to a reflector and back, against its depth, for soft tissue with 0.5 dB per cm and MHz. The dashed level is a typical limit of 80 dB for the whole path.',
    draw: F => {
      const f = [3, 5, 10], p = f.map(v => F.curve(d => 0.5 * v * 2 * d, 0, 30, 60)), lim = p.map(q => F.cross(q, 80));
      return {
        chart: { x: { label: 'Depth of the reflector', unit: 'cm', min: 0, max: 30 }, y: { label: 'Loss of the echo', unit: 'dB', min: 0, max: 120 }, series: f.map((v, i) => ({ name: v + ' MHz', pts: p[i].filter(q => q[1] <= 120) })), levels: [{ y: 80, label: 'limit 80 dB' }] },
        words: 'At 5 MHz a reflector at 6 cm costs ' + F.n(F.at(p[1], 6), 0, 'dB') + ', so the echo intensity is 0.001 of what it would be without loss. The limit of 80 dB is reached at ' + F.n(lim[2], 0, 'cm') + ' with 10 MHz, at ' + F.n(lim[1], 0, 'cm') + ' with 5 MHz and at ' + F.n(lim[0], 0, 'cm') + ' with 3 MHz. A deep organ therefore needs a low frequency.',
      };
    },
  });
  fig({
    lesson: 'usphysics', section: 'Beam formation and resolution (7.1.3b; Q5.1)', after: 1,
    caption: 'Outline of the beam of a flat disc of 10 mm at two frequencies, to a depth of 15 cm, to scale. The far field is drawn to the first zero of the beam, and the near field as a straight line to it. A real near field is not smooth inside.',
    draw: F => {
      const D = 10, c = 1.54, fr = [3, 6], lam = fr.map(f => c / f), L = lam.map(l => D * D / (4 * l)), an = lam.map(l => Math.asin(1.22 * l / D)), end = 150, far = (i, z) => z * Math.tan(an[i]), half = (i, z) => (z <= L[i] ? D / 2 + (far(i, L[i]) - D / 2) * z / L[i] : far(i, z));
      return {
        label: 'Two ultrasound beams from the same disc, one wide in the far field at 3 MHz and one narrow at 6 MHz',
        svg: (w, k) => {
          const x0 = 16, sc = (w - x0 - 14) / end, X1 = z => x0 + z * sc, out = [], h1 = half(0, end) * sc, h2 = D / 2 * sc, mid = [24 * k + Math.max(h1, h2) + 4, 0]; mid[1] = mid[0] + h1 + h2 + 46 * k;
          fr.forEach((f, i) => {
            const y = mid[i], a = D / 2 * sc, m = half(i, L[i]) * sc, b = half(i, end) * sc;
            out.push(F.poly([[X1(0), y - a], [X1(L[i]), y - m], [X1(end), y - b], [X1(end), y + b], [X1(L[i]), y + m], [X1(0), y + a]], 'beam'));
            out.push(F.seg(X1(0), y - a, X1(L[i]), y - m, 'k1'), F.seg(X1(L[i]), y - m, X1(end), y - b, 'k1'), F.seg(X1(0), y + a, X1(L[i]), y + m, 'k1'), F.seg(X1(L[i]), y + m, X1(end), y + b, 'k1'));
            out.push(F.box(x0 - 7, y - a, 7, 2 * a, 'steel'), F.seg(X1(L[i]), y - m - 9 * k, X1(L[i]), y + m + 9 * k, 'kd dash'));
            out.push(F.text(x0 - 7, y - a - 10 * k, f + ' MHz', 'b', 'start'), F.text(X1(L[i]) + (i ? -4 : 4), y + a + 18 * k, 'near field ends', 'dim', i ? 'end' : 'start'));
          });
          const yb = mid[1] + h2 + 34 * k; out.push(F.dim(X1(0), yb, X1(50), yb), F.text((X1(0) + X1(50)) / 2, yb + 17 * k, '5 cm', '', 'middle'));
          return { h: yb + 26 * k, body: out.join('') };
        },
        words: 'At 3 MHz the near field is ' + F.n(L[0] / 10, 1, 'cm') + ' long. The beam is narrowest where it ends and then opens by ' + F.n(an[0] * 180 / Math.PI, 1) + '° on each side. At 15 cm its outline is ' + F.n(2 * half(0, end), 0, 'mm') + ' wide. At 6 MHz the near field is twice as long, ' + F.n(L[1] / 10, 1, 'cm') + ', the angle is ' + F.n(an[1] * 180 / Math.PI, 1) + '° and the width at 15 cm is ' + F.n(2 * half(1, end), 0, 'mm') + '.',
      };
    },
  });
  fig({
    lesson: 'usphysics', section: 'Doppler (1.2.1e; T2.5.4c)', after: 1,
    caption: 'Doppler shift against the angle between beam and flow, for blood at 0.5 m/s and a beam of 5 MHz, and the part by which the velocity is read too low if the angle is set 5° too small. A large angle gives a small shift and a large error.',
    draw: F => {
      const R = Math.PI / 180, a = grid(0, 90, 90, t => 2 * 5e6 * 0.5 * Math.cos(t * R) / 1540 / 1000), e = grid(5, 85, 80, t => 100 * (1 - Math.cos(t * R) / Math.cos((t - 5) * R)));
      return {
        chart: [
          { label: 'Doppler shift', x: { label: 'Angle between beam and flow', unit: '°', min: 0, max: 90 }, y: { label: 'Shift', unit: 'kHz', min: 0, max: 4 }, series: [{ name: 'Shift', pts: a }], rings: [{ s: 0, x: 60, text: '60°', value: fmt.fix(F.at(a, 60), 2) + ' kHz' }] },
          { label: 'Velocity read too low by', x: { label: 'True angle', unit: '°', min: 0, max: 90 }, y: { label: 'Error for 5°', unit: '%', min: 0, max: 60 }, series: [{ name: 'Error', pts: e }], rings: [{ s: 0, x: 65, text: '65°', value: fmt.fix(F.at(e, 65), 1) + '%' }] },
        ],
        words: 'Along the flow the shift is ' + F.n(a[0][1], 2, 'kHz') + ', at 60° it is half of that, and at 90° there is none. A true angle of 30° that is read as 25° makes the velocity ' + F.n(F.at(e, 30), 0, '%') + ' too low. At 65° read as 60° the error is ' + F.n(F.at(e, 65), 1, '%') + ', and at 80° read as 75° it is ' + F.n(F.at(e, 80), 0, '%') + '.',
      };
    },
  });
})();
