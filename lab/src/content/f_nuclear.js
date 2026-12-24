/* Beamline Lab: figures of the lessons on nuclear medicine, dosimetry of imaging, protection and quality assurance. */
(function () {
  'use strict';
  const BL = window.BL, fmt = BL.fmt;
  if (!BL.figure) return;
  const NM = () => BL.nm, X = () => BL.xray, HF = () => BL.hpfield;
  const LN2 = Math.LN2, RAD = Math.PI / 180;

  // ================================================================ radionuclides
  BL.figure({
    lesson: 'radionuclides', section: 'Decay, activity and three half-lives', after: 2, lab: null,
    caption: 'Tc-99m in an organ that clears it with a biological half-life of 24 h. The two losses act together, so the organ empties faster than by either one alone.',
    draw: F => {
      const D = NM().decayFactor, hp = NM().NUC.tc99m.hl, hb = 24;
      const p = F.curve(t => 100 * D(t, hp), 0, 24, 96), b = F.curve(t => 100 * D(t, hb), 0, 24, 96), e = F.curve(t => 100 * D(t, hp) * D(t, hb), 0, 24, 96), h = F.cross(e, 50);
      return {
        chart: { x: { label: 'Time', unit: 'h', min: 0, max: 24 }, y: { label: 'Activity (% of start)', unit: '%', min: 0, max: 105 }, series: [{ name: 'excretion only', pts: b }, { name: 'decay only', pts: p }, { name: 'both', pts: e }], rings: [{ s: 2, x: h, text: 'half gone', value: fmt.fix(h, 1) + ' h' }] },
        words: 'Decay alone takes ' + F.n(F.cross(p, 50), 1, 'h') + ' to halve the activity. With excretion it takes ' + F.n(h, 1, 'h') + ', which is the effective half-life. After 12 h the organ holds ' + F.n(F.at(e, 12), 0, '%') + ' of the start, not ' + F.n(F.at(p, 12), 0, '%') + '.',
      };
    },
  });

  BL.figure({
    lesson: 'radionuclides', section: 'Generators and transient equilibrium (R3.4d)', after: 2, lab: 'hpdose-motcgen',
    caption: 'A generator with 20 GBq of Mo-99 and no Tc-99m at the start, eluted once a day with 85% of the Tc-99m collected each time. The Tc-99m grows back within a day, but every day to a lower level.',
    draw: F => {
      const N = NM().NUC, g = BL.hpdose.generator({ Tp: N.mo99.hl, Td: N.tc99m.hl, branch: 0.88, a0: 20, eta: 0.85, elutions: [24, 48, 72, 96], tEnd: 120, init: 'parent' });
      const mo = g.pts.map(p => [p[0] / 24, p[1]]), tc = g.pts.map(p => [p[0] / 24, p[2]]), e = g.eluted;
      return {
        chart: { x: { label: 'Time', unit: 'd', min: 0, max: 5 }, y: { label: 'Activity (GBq)', unit: 'GBq', min: 0, max: 22 }, series: [{ name: 'Mo-99', pts: mo }, { name: 'Tc-99m', pts: tc }] },
        words: 'The first elution gives ' + F.n(e[0].A, 1, 'GBq') + ' of Tc-99m and the fourth ' + F.n(e[3].A, 1, 'GBq') + '. The yield falls with the Mo-99, which halves in ' + F.n(N.mo99.hl, 0, 'h') + '.',
      };
    },
  });

  // ================================================================ gammaspect
  BL.figure({
    lesson: 'gammaspect', section: 'Scintillation detection and the pulse-height spectrum (G2.2, R3.4b)', after: 3, lab: 'nm-cam-spectrum',
    caption: 'Model spectrum of Tc-99m in a patient, energy resolution 9.5%. The model takes 60 scattered for every 100 unscattered counts and lets each photon scatter only once; in a real patient more counts lie at low energy. The scattered photons run into the photopeak, so no window can keep them all out.',
    draw: F => {
      const n = NM(), sp = n.spectrum(n.LINESETS.tc99m, { r0: 0.095, spr: 0.6 }), lo = 140.5 * 0.9, hi = 140.5 * 1.1, w = n.windowStats(sp, lo, hi), W = n.windowStats(sp, 140.5 * 0.925, 140.5 * 1.075);
      let top = 0; for (let i = 70; i <= 165; i++) top = Math.max(top, sp.prim[i] + sp.scat[i]);
      const c = f => { const o = []; for (let e = 70; e <= 165; e++) o.push([e, 100 * f(e) / top]); return o; };
      return {
        chart: { x: { label: 'Energy', unit: 'keV', min: 70, max: 165 }, y: { label: 'Counts (% of the peak)', unit: '%', min: 0, max: 112 }, series: [{ name: 'all counts', pts: c(e => sp.prim[e] + sp.scat[e]) }, { name: 'scattered', pts: c(e => sp.scat[e]), fill: true }], zones: [{ x0: lo, x1: hi, label: '20% window' }] },
        words: 'The 20% window keeps ' + F.n(100 * w.primShare, 0, '%') + ' of the unscattered counts. In this model ' + F.n(100 * w.scatFrac, 0, '%') + ' of what it accepts is scatter. A 15% window lowers the scatter to ' + F.n(100 * W.scatFrac, 0, '%') + ', but loses more of the unscattered counts.',
      };
    },
  });

  BL.figure({
    lesson: 'gammaspect', section: 'The Anger camera: components and positioning (LO 7.2.1, R3.4g)', after: 3, lab: 'nm-cam-dead',
    caption: 'Recorded against true count rate for two kinds of electronics, both with a dead time of 1 µs. In the paralysable kind each new event starts the dead time again, so at high rates the recorded rate falls.',
    draw: F => {
      const c = BL.uncert.counting, r = f => F.curve(x => 1000 * f(x * 1e6, 1e-6) / 1e6, 0, 3, 150), a = r(c.nonPar), b = r(c.par), p = F.peak(b), m = 200, lo = F.cross(b, m), hi = F.cross(b, m, p[0]);
      return {
        chart: { x: { label: 'True count rate (10⁶/s)', unit: '10⁶/s', min: 0, max: 3 }, y: { label: 'Recorded rate (kcps)', unit: 'kcps', min: 0, max: 800 }, series: [{ name: 'non-paralysable', pts: a }, { name: 'paralysable', pts: b }], levels: [{ y: m, label: '' }], rings: [{ s: 1, x: lo, text: 'true', value: fmt.fix(1000 * lo, 0) + ' kcps' }, { s: 1, x: hi, text: 'or', value: fmt.fix(1000 * hi, 0) + ' kcps' }] },
        words: 'The paralysable camera never records more than ' + F.n(p[1], 0, 'kcps') + '. A reading of ' + F.n(m, 0, 'kcps') + ' can mean a true rate of ' + F.n(1000 * lo, 0, 'kcps') + ' or of ' + F.n(1000 * hi, 0, 'kcps') + '. The non-paralysable one keeps rising, but ever more slowly.',
      };
    },
  });

  BL.figure({
    lesson: 'gammaspect', section: 'Collimators: resolution against sensitivity (LO 7.2.1, G4)', after: 2, lab: 'nm-cam-collim',
    caption: 'Resolution of a gamma camera at 140.5 keV with holes 1.4 mm wide and 27 mm long, and with holes 2.5 mm wide and 25 mm long; intrinsic resolution 3.5 mm. With both, the image gets less sharp with every centimetre between patient and camera.',
    draw: F => {
      const n = NM(), C = n.COLL, r = k => F.curve(z => n.sysRes(n.collRes(C[k], 140.5, z * 10, 3), 3.5), 0, 30, 60), a = r('lehr'), b = r('legp'), s = n.collSens(C.legp, 140.5, 100) / n.collSens(C.lehr, 140.5, 100);
      return {
        chart: { x: { label: 'Distance from the collimator', unit: 'cm', min: 0, max: 30 }, y: { label: 'Resolution, FWHM (mm)', unit: 'mm', min: 0, max: 40 }, series: [{ name: 'narrow holes', pts: a }, { name: 'wide holes', pts: b }], rings: [{ s: 0, x: 10, text: 'at 10 cm', value: fmt.fix(F.at(a, 10), 1) + ' mm' }] },
        words: 'The narrow holes give ' + F.n(F.at(a, 5), 1, 'mm') + ' at 5 cm and ' + F.n(F.at(a, 20), 1, 'mm') + ' at 20 cm. The wide holes give ' + F.n(F.at(b, 20), 1, 'mm') + ' at 20 cm, but let through ' + F.n(s, 1) + ' times as many photons.',
      };
    },
  });

  BL.figure({
    lesson: 'gammaspect', section: 'Reconstruction: backprojection to iterative methods (R3.3e, R3.4h)', after: 1, lab: 'nm-rec-fbp',
    caption: 'Three reconstructions of one slice from the same 400 000 counts at 36 angles, without attenuation or scatter. The body holds two hot spots of 4 times its activity and a cold one. The filter brings back their edges, and noise with them.',
    draw: F => {
      const n = NM(), N = 48, P = n.projector(N, 36, Math.PI), ph = n.phantom('hot', N, 0.8), s = n.noisySino(n.project(P, ph.act, null), 4e5, n.rng(7)).y;
      const bp = n.backproject(P, s, null), ra = n.fbp(P, s, 'ramp', 1), ha = n.fbp(P, s, 'hann', 0.7);
      const mean = d => { let t = 0, c = 0; for (let i = 0; i < d.length; i++) if (ph.act[i] === 1) { t += d[i]; c++; } return t / c; };
      const sd = d => { const m = mean(d); let u = 0, t = 0, c = 0; for (let y = 21; y < 27; y++) for (let x = 21; x < 27; x++) { const v = d[y * N + x] / m; u += v; t += v * v; c++; } return 100 * Math.sqrt(t / c - u * u / c / c); };
      const pic = (d, title, note) => ({ w: N, h: N, data: d, lo: 0, hi: 4 * mean(d), title: title, note: note });
      return {
        pictures: [pic(bp, 'No filter', 'white is 4 times the body'), pic(ra, 'Ramp filter', 'the same grey scale'), pic(ha, 'Ramp and Hann, 0.7', 'the same grey scale')],
        words: 'In the middle of the slice the noise is ' + F.n(sd(ra), 0, '%') + ' with the ramp filter alone and ' + F.n(sd(ha), 0, '%') + ' with a Hann window that cuts off at 0.7 of the Nyquist frequency. The price of the calm image is a softer edge.',
      };
    },
  });

  // ================================================================ petphysics
  BL.figure({
    lesson: 'petphysics', section: 'Coincidences: trues, scatters and randoms (R3.4j)', after: 1, lab: 'imaging-pet',
    caption: 'Three ways to detect a pair of photons in a PET ring. Blue dots are annihilations, orange lines are photons, green rings mark the detectors that fired. The scanner draws the dashed line between these two detectors.',
    draw: F => {
      const pt = (c, r, a) => [c[0] + r * Math.cos(a * RAD), c[1] - r * Math.sin(a * RAD)];
      // from a point p in the direction a (degrees) to the ring
      const hit = (c, r, p, a) => { const dx = Math.cos(a * RAD), dy = -Math.sin(a * RAD), ox = p[0] - c[0], oy = p[1] - c[1], b = ox * dx + oy * dy, t = -b + Math.sqrt(b * b - ox * ox - oy * oy + r * r); return [p[0] + t * dx, p[1] + t * dy]; };
      const miss = (p, a, b) => Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / Math.hypot(b[0] - a[0], b[1] - a[1]);
      const g = (c, r) => {
        const e = pt(c, r * 0.24, 200), k = pt(e, r * 0.42, 62), u = pt(c, r * 0.32, 150), v = pt(c, r * 0.36, 320);
        return { e: e, t1: hit(c, r, e, 62), t2: hit(c, r, e, 242), k: k, s2: hit(c, r, k, 32), u: u, v: v, r1: hit(c, r, u, 105), r2: hit(c, r, v, 25), u2: pt(u, r * 0.34, 285), v2: pt(v, r * 0.3, 205) };
      };
      const G = g([0, 0], 1), off = 40 * miss(G.e, G.t2, G.s2);
      return {
        svg: (w, z) => {
          const R = Math.min(w / 7.1, 88), y = R + 12;
          const ring = i => { const c = [w * (2 * i + 1) / 6, y], q = g(c, R); q.c = c; q.s = F.disc(c[0], c[1], R * 0.42, 'body'); for (let a = 0; a < 360; a += 15) q.s += F.poly([pt(c, R, a + 1), pt(c, R + 7, a + 1), pt(c, R + 7, a + 14), pt(c, R, a + 14)], 'steel'); return q; };
          const dot = p => F.disc(p[0], p[1], 3.5, 'f1'), det = p => F.disc(p[0], p[1], 4.5, 'f3'), ln = (a, b, c) => F.seg(a[0], a[1], b[0], b[1], c);
          const a = ring(0), b = ring(1), c = ring(2), T = (q, s) => F.text(q.c[0], y + R + 14 + 13 * z, s, 'b', 'middle');
          return {
            h: y + R + 22 + 13 * z,
            body: a.s + ln(a.e, a.t1, 'k2') + ln(a.e, a.t2, 'k2') + ln(a.t1, a.t2, 'k dash') + dot(a.e) + det(a.t1) + det(a.t2) + T(a, 'True') +
              b.s + ln(b.e, b.t2, 'k2') + ln(b.e, b.k, 'k2') + ln(b.k, b.s2, 'k2') + ln(b.t2, b.s2, 'k dash') + dot(b.e) + det(b.t2) + det(b.s2) + T(b, 'Scattered') +
              c.s + ln(c.u, c.r1, 'k2') + ln(c.u, c.u2, 'k2') + ln(c.v, c.r2, 'k2') + ln(c.v, c.v2, 'k2') + ln(c.r1, c.r2, 'k dash') + dot(c.u) + dot(c.v) + det(c.r1) + det(c.r2) + T(c, 'Random'),
          };
        },
        words: 'The line of a true pair runs through the annihilation. A photon that turns by 30° still has enough energy to be accepted, and here its line misses by ' + F.n(off, 0, 'cm') + ' in a ring 80 cm wide. A random pair joins photons of two annihilations whose partners were lost, so its line means nothing.',
      };
    },
  });

  BL.figure({
    lesson: 'petphysics', section: 'Corrections: normalisation, dead time, randoms, scatter, attenuation (LO 7.2.2)', after: 2, lab: 'imaging-pet',
    caption: 'Share of photons that leave 30 cm of water without interacting, against the depth of the source. For the PET pair the depth does not matter, so the correction is exact.',
    draw: F => {
      const n = NM(), m1 = n.muWater(140.5), m2 = n.muWater(511), a = F.curve(d => 100 * Math.exp(-m1 * d), 0, 30, 90), b = F.curve(d => 100 * Math.exp(-m2 * d) * Math.exp(-m2 * (30 - d)), 0, 30, 90);
      return {
        chart: { x: { label: 'Depth of the source', unit: 'cm', min: 0, max: 30 }, y: { label: 'Photons or pairs leaving (%)', unit: '%', min: 1, max: 100, log: true }, series: [{ name: 'one 140 keV photon', pts: a.filter(p => p[1] >= 1) }, { name: 'a 511 keV pair', pts: b }] },
        words: 'A pair survives in ' + F.n(F.at(b, 15), 1, '%') + ' of cases, from any depth. A single photon of 140 keV survives in ' + F.n(F.at(a, 5), 0, '%') + ' from 5 cm but only ' + F.n(F.at(a, 25), 0, '%') + ' from 25 cm.',
      };
    },
  });

  BL.figure({
    lesson: 'petphysics', section: 'Time of flight (R3.4j)', after: 1, lab: 'nm-rec-tof',
    caption: 'What a scanner knows about the place of one annihilation on its line of response through a patient 35 cm wide. The true place is 6 cm from the middle. Each curve holds the same area of 100%.',
    draw: F => {
      const D = 35, x0 = 6, dx = dt => NM().tof(dt, D).dx, g = dt => F.curve(x => 200 * Math.sqrt(LN2 / Math.PI) / dx(dt) * Math.exp(-4 * LN2 * Math.pow((x - x0) / dx(dt), 2)), -20, 20, 200), a = g(400), b = g(250), flat = [[-20, 0], [-D / 2, 0], [-D / 2, 100 / D], [D / 2, 100 / D], [D / 2, 0], [20, 0]];
      const part = (p, w) => { let t = 0; for (let i = 0; i < 200; i++) t += F.at(p, x0 - w / 2 + (i + 0.5) * w / 200) * w / 200; return t; }, w = dx(400);
      return {
        chart: { x: { label: 'Place on the line of response', unit: 'cm', min: -20, max: 20 }, y: { label: 'Probability (%/cm)', unit: '%/cm', min: 0, max: 28 }, series: [{ name: 'without time of flight', pts: flat }, { name: '400 ps', pts: a }, { name: '250 ps', pts: b }] },
        words: 'Without time of flight every place in the patient is equally likely, and the ' + F.n(w, 1, 'cm') + ' around the true place hold ' + F.n(part(flat, w), 0, '%') + '. With a timing resolution of 400 ps they hold ' + F.n(part(a, w), 0, '%') + '. The peak is still far wider than a detector, so the image gets less noisy, not sharper.',
      };
    },
  });

  BL.figure({
    lesson: 'petphysics', section: 'Count rates, sensitivity and noise-equivalent counts (LO 7.2.2)', after: 4, lab: 'nm-rec-pet',
    caption: 'Count rates of a model PET scanner with dead time, a scatter fraction of 30% and randoms from a delayed window (k = 2). Beyond the peak of the noise-equivalent rate, more activity makes a noisier image in the same scan time.',
    draw: F => {
      const o = { ad: 400, sf: 0.3 / 0.7, ax: 300, k: 2 }, r = k => F.curve(a => (a > 0 ? NM().necr(a, o)[k] : 0), 0, 600, 240), T = r('T'), R = r('R'), N = r('necr'), p = F.peak(N), M = Math.max(F.peak(T)[1], F.peak(R)[1]), q = s => s.map(v => [v[0] / p[0], 100 * v[1] / M]).filter(v => v[0] <= 2.5);
      return {
        chart: { x: { label: 'Activity (1 = at the peak)', unit: '', min: 0, max: 2.5 }, y: { label: 'Rate (% of the largest)', unit: '%', min: 0, max: 108 }, series: [{ name: 'trues', pts: q(T) }, { name: 'randoms', pts: q(R) }, { name: 'noise-equivalent', pts: q(N) }], rings: [{ s: 2, x: 1, text: '', value: 'peak' }] },
        words: 'At the activity of the peak the randoms are ' + F.n(100 * F.at(R, p[0]) / F.at(T, p[0]), 0, '%') + ' of the trues. With twice that activity they are ' + F.n(100 * F.at(R, 2 * p[0]) / F.at(T, 2 * p[0]), 0, '%') + '. Half of it already gives ' + F.n(100 * F.at(N, p[0] / 2) / p[1], 0, '%') + ' of the highest noise-equivalent rate.',
      };
    },
  });

  // ================================================================ nmquant
  BL.figure({
    lesson: 'nmquant', section: 'What limits quantitative accuracy, and the corrections', after: 2, lab: 'imaging-pve',
    caption: 'Signal at the centre of a hot sphere in a cold background, as a share of the true value, for an image resolution of 5 mm and of 12 mm. A sphere narrower than about twice the resolution reads more than 10% too low, even at its centre.',
    draw: F => {
      const r = f => F.curve(D => 100 * BL.imaging.recovery(D, f), 1, 50, 98), a = r(5), b = r(12), p = F.cross(a, 90), s = F.cross(b, 90);
      return {
        chart: { x: { label: 'Diameter of the sphere', unit: 'mm', min: 0, max: 50 }, y: { label: 'Recovered signal (%)', unit: '%', min: 0, max: 108 }, series: [{ name: '5 mm blur', pts: a }, { name: '12 mm blur', pts: b }], rings: [{ s: 1, x: 10, text: '10 mm sphere', value: fmt.fix(F.at(b, 10), 0) + '%' }] },
        words: 'A 10 mm sphere keeps ' + F.n(F.at(a, 10), 0, '%') + ' of its signal at 5 mm resolution and ' + F.n(F.at(b, 10), 0, '%') + ' at 12 mm. To recover 90% the sphere must be ' + F.n(p, 0, 'mm') + ' and ' + F.n(s, 0, 'mm') + ' wide.',
      };
    },
  });

  // ================================================================ nmtherapy
  BL.figure({
    lesson: 'nmtherapy', section: 'Principles: emissions, range and the therapeutic radionuclides', after: 2, lab: 'nm-th-sphere',
    caption: 'How far a beta particle of mean energy can travel in water from the centre of a 10 mm lesion, drawn to scale. Y-90 betas cross most of the lesion, while Lu-177 betas stay within a fraction of a millimetre of the uptake.',
    draw: F => {
      const n = NM(), v = ['lu177', 'i131', 'y90'].map(k => ({ name: n.SCHEME[k].n, r: 10 * n.betaAF(n.SCHEME[k].beta, 1).range }));
      return {
        svg: (w, z) => {
          const R = Math.min(w / 6.8, 84), y = R + 8 + 26 * z, s = R / 5; let b = F.dim(w / 6 - R, 22 * z, w / 6 + R, 22 * z, '10 mm');
          v.forEach((q, i) => { const x = w * (2 * i + 1) / 6; b += F.disc(x, y, R, 'body') + F.disc(x, y, q.r * s, 'f2') + F.text(x, y + R + 20 * z, q.name, 'b', 'middle') + F.text(x, y + R + 38 * z, fmt.fix(q.r, 1) + ' mm', 'num', 'middle'); });
          return { h: y + R + 46 * z, body: b };
        },
        words: 'The range is ' + F.n(v[0].r, 2, 'mm') + ' for Lu-177, ' + F.n(v[1].r, 2, 'mm') + ' for I-131 and ' + F.n(v[2].r, 1, 'mm') + ' for Y-90. The fastest betas of each go further. A long range evens out patchy uptake, but in a small lesion much of the energy is lost outside.',
      };
    },
  });

  BL.figure({
    lesson: 'nmtherapy', section: 'MIRD dosimetry and dose from serial images', after: 2, lab: 'nm-th-mird',
    caption: 'Lu-177 in a model lesion: uptake with a half-time of 4 h, then an effective half-life of 100 h. The dashed lines join zero at the injection and the scans at 4, 24, 72 and 168 h. The dose follows the area under the curve, and part of that area comes after the last scan.',
    draw: F => {
      const n = NM(), p = { A0: 30, comps: [[1, LN2 / 100], [-1, LN2 / 4]] }, t = [4, 24, 72, 168], c = F.curve(x => n.tacAt(p, x), 0, 400, 200), s = t.map(x => [x, n.tacAt(p, x)]), all = n.tacArea(p);
      const f = n.areaFromPoints(t, s.map(q => q[1]), 'fit', n.NUC.lu177.hl, 2), h = n.areaFromPoints(t, s.map(q => q[1]), 'phys', n.NUC.lu177.hl, 2);
      return {
        chart: { x: { label: 'Time after the injection (h)', unit: 'h', min: 0, max: 400 }, y: { label: 'Activity in the lesion (MBq)', unit: 'MBq', min: 0, max: 32 }, series: [{ name: 'activity', pts: c, fill: true }, { name: 'scans', pts: [[0, 0]].concat(s), markers: true, width: 0 }], zones: [{ x0: 168, x1: 400, label: 'after the last scan' }] },
        words: 'The true area is ' + F.n(all, 0, 'MBq h') + '. The four scans with a fitted tail give ' + F.n(f.area, 0, 'MBq h') + ', and ' + F.n(100 * f.tail / f.area, 0, '%') + ' of that is the tail. A tail by physical decay alone would give ' + F.n(h.area, 0, 'MBq h') + ', which is too much.',
      };
    },
  });

  // ================================================================ nmprotection
  BL.figure({
    lesson: 'nmprotection', section: 'Shielding for nuclear medicine and PET facilities', after: 1, lab: 'hpfield-slab',
    caption: 'Dose rate behind lead for narrow beams of three nuclides, as a share of the unshielded rate. Two millimetres of lead leave less than 1% of the Tc-99m dose rate, but most of the F-18 dose rate. A real room needs more, because scatter in the lead adds to the dose.',
    draw: F => {
      const h = HF(), c = id => F.curve(t => 100 * h.narrowT(id, 'lead', t / 10), 0, 20, 200), a = c('tc99m'), i = c('i131'), f = c('f18'), L = id => 10 * h.layer(id, 'lead', 0.1), cut = s => s.filter(p => p[1] >= 0.1);
      return {
        chart: { x: { label: 'Thickness of lead', unit: 'mm', min: 0, max: 20 }, y: { label: 'Dose rate (% of unshielded)', unit: '%', min: 0.1, max: 100, log: true }, series: [{ name: 'Tc-99m', pts: cut(a) }, { name: 'I-131', pts: i }, { name: 'F-18', pts: f }], levels: [{ y: 10, label: 'one tenth' }] },
        words: 'To cut the dose rate to one tenth takes ' + F.n(L('tc99m'), 1, 'mm') + ' of lead for Tc-99m, ' + F.n(L('i131'), 1, 'mm') + ' for I-131 and ' + F.n(L('f18'), 0, 'mm') + ' for F-18. Behind 2 mm, F-18 still gives ' + F.n(F.at(f, 2), 0, '%') + '.',
      };
    },
  });

  // ================================================================ dosequantities
  BL.figure({
    lesson: 'dosequantities', section: 'Kerma-area product', after: 2, lab: null,
    caption: 'A square beam with 1 mGy at 100 cm, at two distances from the focus, drawn to scale, without scatter or absorption in air. The kerma falls as fast as the area grows, so the product is the same everywhere.',
    draw: F => {
      const side = z => 0.4 * z, row = [50, 100].map(z => ({ z: z, a: side(z) * side(z), k: Math.pow(100 / z, 2) }));
      return {
        svg: (w, z) => {
          const s = Math.min((w - 64) / 100, 3.9), x0 = Math.max(16, (w - 100 * s) / 2 - 10), x1 = x0 + 100 * s, H = v => side(v) * s, y = H(100) / 2 + 10, t = 2 * y + 2; let b = F.poly([[x0, y], [x1, y - H(100) / 2], [x1, y + H(100) / 2]], 'beam');
          row.forEach(q => { const x = x0 + q.z * s, hh = H(q.z); b += F.seg(x, y - hh / 2, x, y + hh / 2, 'k1') + F.text(x, t + 16 * z, q.z + ' cm', 'dim', 'middle') + F.text(x, t + 35 * z, fmt.fix(q.k, 1) + ' mGy', 'num', 'middle') + F.text(x, t + 54 * z, fmt.fix(q.a, 0) + ' cm²', 'num', 'middle') + F.text(x, t + 75 * z, fmt.fix(q.k * q.a, 0) + ' mGy cm²', 'b', 'middle'); });
          return { h: t + 84 * z, body: b + F.disc(x0, y, 5, 'f2') + F.text(x0 - 6, y + 24 * z, 'focus', 'dim') };
        },
        words: 'From 50 to 100 cm the kerma falls from ' + F.n(row[0].k, 1, 'mGy') + ' to ' + F.n(row[1].k, 1, 'mGy') + ' and the area grows from ' + F.n(row[0].a, 0, 'cm²') + ' to ' + F.n(row[1].a, 0, 'cm²') + '. At both distances the product is ' + F.n(row[1].k * row[1].a, 0, 'mGy cm²') + '.',
      };
    },
  });

  BL.figure({
    lesson: 'dosequantities', section: 'CT dose indices: CTDI, CTDI<sub>vol</sub> and DLP', after: 4, lab: null,
    caption: 'Dose along the axis for one rotation of a 40 mm wide CT beam at 120 kV in the 32 cm phantom. Model: the primary part is a rectangle, and the scatter falls by half every 35 mm. The pencil chamber ends at 50 mm on each side and misses the rest of the tails.',
    draw: F => {
      const m = X().ctdiModel({ phantom: 'body', kvp: 120 }), B = m.B, lam = X().CT_PH.body.lam, E = u => (u <= 0 ? 0.5 * Math.exp(u) : 1 - 0.5 * Math.exp(-u));
      // a beam of width B: the primary share is a rectangle, the scattered share s the same rectangle spread by an exponential; the area is k
      const prof = (k, s) => z => k / B * ((Math.abs(z) <= B / 2 ? 1 - s : 0) + s * (E((z + B / 2) / lam) - E((z - B / 2) / lam)));
      const p = prof(m.Rp, m.sp), c = prof(m.Rc, m.sc), top = p(0), zs = [...Array(151)].map((_, i) => 2 * i - 150).concat([-B / 2 - 0.01, B / 2 + 0.01]).sort((a, b) => a - b), P = zs.map(z => [z, 100 * p(z) / top]), C = zs.map(z => [z, 100 * c(z) / top]), sum = (f, a) => { let t = 0; for (let z = -a + 0.25; z < a; z += 0.5) t += f(z) / 2; return t; }, got = f => 100 * sum(f, 50) / sum(f, 600);
      return {
        chart: { x: { label: 'Position along the axis', unit: 'mm', min: -150, max: 150 }, y: { label: 'Dose (% of the largest)', unit: '%', min: 0, max: 112 }, series: [{ name: 'near the surface', pts: P }, { name: 'at the centre', pts: C }], zones: [{ x0: -50, x1: 50, label: 'pencil chamber' }] },
        words: 'The chamber catches ' + F.n(got(c), 0, '%') + ' of the dose at the centre and ' + F.n(got(p), 0, '%') + ' near the surface. At the centre nearly all the dose is scatter, so more of it lies in the tails. A long scan adds up these tails, and the dose becomes higher than CTDI<sub>100</sub> says.',
      };
    },
  });

  // ================================================================ organdose
  BL.figure({
    lesson: 'organdose', section: 'Peak skin dose in interventional fluoroscopy', after: 4, lab: 'xray-fl-spread',
    caption: 'Model skin dose after 60 minutes of fluoroscopy, on the half of the trunk that faces the tube, unrolled. On the left one view, on the right the same time shared by five views, each 20° and 3 cm from the next.',
    draw: F => {
      const cfg = { mode: 'normal', rate: 15, fov: 17, recv: 'fpd', thick: 24, ssd: 62, filt: 0.2, grid: true, sid: 100 };
      const ev = (n, base, step, zs) => [...Array(n)].map((_, i) => ({ angle: base + (i - (n - 1) / 2) * step, z: (i - (n - 1) / 2) * zs, fluoro: 60 * 60 / n, cine: 0 }));
      const a = X().skinMap(cfg, ev(1, 20, 0, 0)), b = X().skinMap(cfg, ev(5, 0, 20, 3)), nx = 36, y0 = 8, ny = 24;
      // the half of the map around the beam: columns turned so that angle 0 is in the middle, rows 8 to 31; an element is 1.0 cm wide and 1.5 cm high
      const cut = m => { const o = new Float32Array(nx * ny); for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) o[y * nx + x] = m.v[(y + y0) * m.nx + (x - nx / 2 + m.nx) % m.nx]; return o; };
      return {
        pictures: [{ w: nx, h: ny, tall: 1.5, data: cut(a), lo: 0, hi: a.peak, title: 'One view', note: 'peak ' + fmt.fix(a.peak, 1) + ' Gy', map: 'dose' }, { w: nx, h: ny, tall: 1.5, data: cut(b), lo: 0, hi: a.peak, title: 'Five views', note: 'peak ' + fmt.fix(b.peak, 1) + ' Gy, same scale', map: 'dose' }],
        words: 'One view gives the skin a peak of ' + F.n(a.peak, 1, 'Gy') + '. Five views lower it to ' + F.n(b.peak, 1, 'Gy') + ', although the kerma-area product is not smaller (' + F.n(b.kap, 0) + ' against ' + F.n(a.kap, 0, 'Gy cm²') + '). Where the fields overlap, the dose still adds up.',
      };
    },
  });

  // ================================================================ imagingrisk
  BL.figure({
    lesson: 'imagingrisk', section: 'Radiation exposure of others: close contacts and breastfeeding', after: 3, lab: 'hpfield-point',
    caption: 'Dose to a person who spends two hours near a patient with 370 MBq of F-18, against the time the visit starts. Point source with an effective dose constant of 0.143 µSv m² MBq<sup>−1</sup> h<sup>−1</sup>, no absorption in the patient, no excretion. A step back from 0.5 to 1 m helps as much as waiting two half-lives.',
    draw: F => {
      const G = 0.143, l = LN2 / NM().NUC.f18.hl, D = d => F.curve(t => G * 370 / (d * d) * (Math.exp(-l * t) - Math.exp(-l * (t + 2))) / l, 0, 8, 96), a = D(0.5), b = D(1);
      return {
        chart: { x: { label: 'Start of the visit after injection (h)', unit: 'h', min: 0, max: 8 }, y: { label: 'Dose of the visit (µSv)', unit: 'µSv', min: 0, max: 300 }, series: [{ name: 'at 0.5 m', pts: a }, { name: 'at 1 m', pts: b }], rings: [{ s: 1, x: 1, text: '', value: fmt.fix(F.at(b, 1), 0) + ' µSv' }] },
        words: 'A visit that starts at 1 h gives ' + F.n(F.at(a, 1), 0, 'µSv') + ' at 0.5 m and ' + F.n(F.at(b, 1), 0, 'µSv') + ' at 1 m. To get the same drop by waiting, a visitor at 0.5 m would have to come at ' + F.n(F.cross(a, F.at(b, 1)), 1, 'h') + '.',
      };
    },
  });

  // ================================================================ dxshielding
  BL.figure({
    lesson: 'dxshielding', section: 'Workload, patients and use factor', after: 2, lab: null,
    caption: 'Air kerma behind lead, computed for the narrow beam of a tungsten tube with 2.5 mm Al at three tube potentials. The same sheet of lead is a different barrier for each of them.',
    draw: F => {
      const K = BL.kv, kv = [60, 80, 120], sp = kv.map(k => X().beam({ kvp: k, inh: 2.5 })), s = sp.map(q => F.curve(t => 100 * K.transmission(q, 'lead', t), 0, 1.5, 90)), at = i => F.at(s[i], 0.5);
      return {
        chart: { x: { label: 'Thickness of lead', unit: 'mm', min: 0, max: 1.5 }, y: { label: 'Transmission (%)', unit: '%', min: 0.01, max: 100, log: true }, series: s.map((p, i) => ({ name: kv[i] + ' kV', pts: p.filter(q => q[1] >= 0.01) })) },
        words: 'Through 0.5 mm of lead passes ' + F.n(at(0), 2, '%') + ' at 60 kV, ' + F.n(at(1), 1, '%') + ' at 80 kV and ' + F.n(at(2), 1, '%') + ' at 120 kV. A few chest exposures at high kV can decide the wall, even when most of the work is done at low kV.',
      };
    },
  });

  BL.figure({
    lesson: 'dxshielding', section: 'Preshielding and a worked primary-barrier example', after: 2, lab: null,
    caption: 'Transmission of lead for the chest-receptor workload, from the formula of the section before. The receptor counts as 0.85 mm of lead; the wall must supply the rest.',
    draw: F => {
      const al = 2.264, be = 13.08, g = 0.560, r = be / al, B = x => Math.pow((1 + r) * Math.exp(al * g * x) - r, -1 / g), c = F.curve(x => 100 * B(x), 0, 2.5, 200), need = 100 * 0.02 * 3.2 * 3.2 / (2.3 * 120), x = F.cross(c, need), pre = 0.85;
      return {
        chart: { x: { label: 'Thickness of lead', unit: 'mm', min: 0, max: 2.5 }, y: { label: 'Transmission (%)', unit: '%', min: 0.01, max: 100, log: true }, series: [{ name: 'lead', pts: c }], zones: [{ x0: 0, x1: pre, label: 'receptor' }, { x0: pre, x1: x, label: 'wall' }], rings: [{ s: 0, x: x, text: 'in all', value: fmt.fix(x, 2) + ' mm' }] },
        words: 'The barrier may let through ' + F.n(need, 3, '%') + ', which takes ' + F.n(x, 2, 'mm') + ' of lead in all, so ' + F.n(x - pre, 2, 'mm') + ' in the wall. The first tenth-value layer is ' + F.n(F.cross(c, 10), 2, 'mm') + ' thick and the third ' + F.n(F.cross(c, 0.1) - F.cross(c, 1), 2, 'mm') + ', because the beam gets harder on its way.',
      };
    },
  });

  // ================================================================ staffdose
  BL.figure({
    lesson: 'staffdose', section: 'Interventional and fluoroscopy staff: dose and protection', after: 2, lab: null,
    caption: 'Scatter dose rate near a patient at a kerma-area product rate of 2 Gy cm² per minute, with and without a lead apron. Model: 2.5 µGy per Gy cm² at 1 m, falling with the square of the distance; apron for an 80 kV beam with 2.5 mm Al.',
    draw: F => {
      const q = X().beam({ kvp: 80, inh: 2.5 }), one0 = X().staffRate(2, 100, 0, 80).bare, r = pb => { const one = one0 * (pb ? BL.kv.transmission(q, 'lead', pb) : 1); return F.curve(d => one / (d * d), 0.5, 2, 100); }, a = r(0), b = r(0.25), c = r(0.5);
      return {
        chart: { x: { label: 'Distance from the patient (m)', unit: 'm', min: 0.5, max: 2 }, y: { label: 'Air kerma rate (µGy/h)', unit: 'µGy/h', min: 0.5, max: 2000, log: true }, series: [{ name: 'no apron', pts: a }, { name: '0.25 mm lead', pts: b }, { name: '0.5 mm lead', pts: c }] },
        words: 'One step back, from 0.5 to 1 m, lowers the rate from ' + F.n(F.at(a, 0.5), 0) + ' to ' + F.n(F.at(a, 1), 0, 'µGy/h') + '. An apron of 0.25 mm lead passes ' + F.n(100 * F.at(b, 1) / F.at(a, 1), 0, '%') + ' and one of 0.5 mm ' + F.n(100 * F.at(c, 1) / F.at(a, 1), 0, '%') + '. A higher tube potential or a copper filter in the beam lets more through. No apron protects the eyes or the hands.',
      };
    },
  });

  // ================================================================ imagingclinical
  BL.figure({
    lesson: 'imagingclinical', section: 'Contrast agents and injectors', after: 1, lab: null,
    caption: 'Mass attenuation coefficients of iodine and muscle. At the K-edge, 33.2 keV, the iodine curve jumps up fivefold, and from there its advantage shrinks as the photon energy rises. The band shows the mean energy of beams from 80 to 120 kV with 2.5 mm Al.',
    draw: F => {
      const mi = X().mat('iodine'), mm = X().mat('muscle'), E = []; for (let e = 20; e <= 120; e += 1) { E.push(e); if (e === 33) E.push(33.1, 33.2); }
      const a = E.map(e => [e, mi.mu(e)]), b = E.map(e => [e, mm.mu(e)]), m = k => X().meanEnergy(X().beam({ kvp: k, inh: 2.5 })), m8 = m(80), m12 = m(120), q = e => F.at(a, e) / F.at(b, e);
      return {
        chart: { x: { label: 'Photon energy', unit: 'keV', min: 20, max: 120 }, y: { label: 'Mass attenuation (cm²/g)', unit: 'cm²/g', min: 0.1, max: 100, log: true }, series: [{ name: 'iodine', pts: a }, { name: 'muscle', pts: b }], rings: [{ s: 0, x: 33.2, text: 'K-edge', value: '' }], zones: [{ x0: m8, x1: m12, label: 'mean energy' }] },
        words: 'At the K-edge the attenuation of iodine jumps from ' + F.n(F.at(a, 33.1), 1) + ' to ' + F.n(F.at(a, 33.2), 0, 'cm²/g') + '. Gram for gram it attenuates ' + F.n(q(m8), 0) + ' times as much as muscle at ' + F.n(m8, 0, 'keV') + ', the mean energy of an 80 kV beam, and ' + F.n(q(m12), 0) + ' times at ' + F.n(m12, 0, 'keV') + ', the mean at 120 kV.',
      };
    },
  });

  // ================================================================ qaxray
  BL.figure({
    lesson: 'qaxray', section: 'Fluoroscopy and interventional systems', after: 2, lab: 'xray-fl-diag',
    caption: 'Air kerma rate at the interventional reference point that a model fluoroscopy system chooses for soft tissue of growing thickness; normal mode, 15 pulses per second, 0.2 mm copper. Recorded at acceptance, this curve is the baseline for later tests.',
    draw: F => {
      const c = [], k = []; for (let t = 10; t <= 30; t += 5) { const r = X().fluoroRate({}, t); c.push([t, r.irpRate]); k.push([t, r.kvp]); }
      return {
        chart: { x: { label: 'Thickness of tissue', unit: 'cm', min: 10, max: 30 }, y: { label: 'Air kerma rate (mGy/min)', unit: 'mGy/min', min: 1, max: 100, log: true }, series: [{ name: 'air kerma rate', pts: c, markers: true }], rings: [{ s: 0, x: 20, text: '20 cm', value: fmt.fix(F.at(c, 20), 0) + ' mGy/min' }] },
        words: 'From 20 to 25 cm the rate grows from ' + F.n(F.at(c, 20), 0) + ' to ' + F.n(F.at(c, 25), 0, 'mGy/min') + ', ' + F.n(F.at(c, 25) / F.at(c, 20), 1) + ' times as much. The tube potential rises from ' + F.n(F.at(k, 20), 0) + ' to ' + F.n(F.at(k, 25), 0, 'kV') + ' at the same time.',
      };
    },
  });

  // ================================================================ qamrus
  BL.figure({
    lesson: 'qamrus', section: 'Global tests: SNR, uniformity, ghosting and resolution', after: 2, lab: 'mrphys-qa-phantom',
    caption: 'Simulated image of a uniform phantom, without and with a signal that changes from line to line. White is only a tenth of the phantom signal, so the ghosts above and below the phantom can be seen.',
    draw: F => {
      const q = BL.mr.qa, S = q.sim, d = Object.assign(S.defaults(1.5), { N: 64 }), im = g => S.slice('uni', Object.assign({}, d, { ghost: g })), a = im(0), b = im(4), ga = q.ghosting(a), gb = q.ghosting(b), big = ga.large;
      return {
        pictures: [{ w: 64, h: 64, data: a.data, lo: 0, hi: big / 10, title: 'Working well', note: 'white is 10% of the signal' }, { w: 64, h: 64, data: b.data, lo: 0, hi: big / 10, title: 'With ghosts', note: 'the same grey scale' }],
        words: 'The ghosting ratio is ' + F.n(ga.percent, 1, '%') + ' on the left and ' + F.n(gb.percent, 1, '%') + ' on the right. The ACR limit is ' + F.n(3, 1, '%') + ', so the image on the right fails. The ghosts lie along the phase-encoding direction, here up and down.',
      };
    },
  });

  // ================================================================ qanm
  BL.figure({
    lesson: 'qanm', section: 'SPECT: centre of rotation, uniformity and contrast', after: 2, lab: null,
    caption: 'Reconstructed slices of a uniform cylinder from 10 million counts, without attenuation or scatter. On the right a strip of the camera, 1.6 cm wide, counts 5% too much at every angle of a full turn. The small fault becomes a ring.',
    draw: F => {
      const n = NM(), N = 48, P = n.projector(N, 60, 2 * Math.PI), ph = n.phantom('cylinder', N, 0.8), clean = n.project(P, ph.act, null), hi = P.nb / 2 - 6, lo = hi - 1, mid = (N - 1) / 2;
      const rec = e => { const s = Float64Array.from(clean); for (let k = 0; k < 60; k++) for (let b = lo; b <= hi; b++) s[k * P.nb + b] *= 1 + e; return n.fbp(P, n.noisySino(s, 1e7, n.rng(5)).y, 'hann', 0.8); }, a = rec(0), b = rec(0.05);
      let q = 0, m = 0, c = 0; const r0 = (P.nb - 1) / 2 - (lo + hi) / 2;                     // the ring lies at the distance of the strip from the axis
      for (let y = 21; y < 27; y++) for (let x = 21; x < 27; x++) q += a[y * N + x] / 36;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (Math.abs(Math.hypot(x - mid, y - mid) - r0) < 0.7) { m += b[y * N + x] - a[y * N + x]; c++; }
      return {
        pictures: [{ w: N, h: N, data: a, lo: 0.6 * q, hi: 1.3 * q, title: 'Good camera', note: 'black is 60% of the mean' }, { w: N, h: N, data: b, lo: 0.6 * q, hi: 1.3 * q, title: 'Strip 5% too high', note: 'the same grey scale' }],
        words: 'The strip lies ' + F.n(r0 * 0.8, 1, 'cm') + ' from the axis, and so does the ring. There the slice reads ' + F.n(100 * m / c / q, 1, '%') + ' too high. A ring of that height can hide a real difference in uptake or look like one.',
      };
    },
  });

  // ================================================================ qaprogram
  BL.figure({
    lesson: 'qaprogram', section: 'Baselines, tolerances, action levels and control charts', after: 4, lab: 'nm-cal-drift',
    caption: 'Simulated weekly readings of a dose calibrator that starts to lose sensitivity after 20 good weeks, 0.12% a week. The control chart gives its alarm long before the clinical tolerance of −5% is reached.',
    draw: F => {
      const R = NM().rng(11), n = 60, p = []; for (let i = 1; i <= n; i++) p.push([i, 100 * ((1 - 0.0012 * Math.max(0, i - 20)) * (1 + 0.006 * R.g()) - 1)]);
      const L = BL.qa.controlLimits(p.slice(0, 20).map(q => q[1])), d = p.map(q => [q[0], q[1] - L.mean]), s = L.sd, al = d.find(q => q[0] > 20 && Math.abs(q[1]) > 3 * s), tl = d.find(q => Math.abs(q[1]) > 5);
      return {
        chart: { x: { label: 'Week', unit: '', min: 0, max: n }, y: { label: 'Reading against the baseline (%)', unit: '%', min: -7, max: 3 }, series: [{ name: 'reading', pts: d, markers: true, width: 1 }], zones: [{ x0: 0, x1: 20, label: 'baseline' }], levels: [{ y: -5, label: 'tolerance' }, { y: -3 * s, label: '−3s' }, { y: 3 * s, label: '+3s' }], rings: [{ s: 0, x: al[0], text: '', value: 'alarm' }] },
        words: 'The baseline weeks scatter with s = ' + F.n(s, 2, '%') + ', so the limits lie ' + F.n(3 * s, 1, '%') + ' on either side. The chart signals in week ' + F.n(al[0], 0) + (tl ? ' and the tolerance is passed in week ' + F.n(tl[0], 0) + '. The weeks between are the time to find the cause.' : '. The last reading, at ' + F.n(d[n - 1][1], 1, '%') + ', would still pass the tolerance.'),
      };
    },
  });
})();
