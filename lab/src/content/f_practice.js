/* Beamline Lab: figures for the lessons on shielding, protons, the MR-linac, statistics, quality assurance, protection in practice and
   the last lessons of the course. Each figure is computed by the program when its lesson opens (see src/mods/figures.js). */
(function () {
  'use strict';
  const BL = window.BL, fmt = BL.fmt;
  if (!BL.figure) return;
  const PI = Math.PI, rad = a => a * PI / 180, f = (v, d) => fmt.fix(v, d).replace(/^-/, '−');
  const lg = pts => pts.map(p => [p[0], Math.log10(p[1])]);                      // for reading a depth off a curve on a logarithmic scale
  const big = html => html.replace(/(\d)(\d{3})(?=<)/, '$1\u00a0$2');                       // five figures and more: a space before the last three
  const pairs = (z, d, m) => Array.from(z, (x, i) => [x, d[i] * m]);

  // ================================================================ shielding
  // A megavoltage beam in concrete: straight lines on a logarithmic scale
  BL.figure({
    lesson: 'linacshielding', section: 'Primary barrier calculation', after: 3, lab: 'shielding-primary',
    caption: 'Transmission of a primary beam through concrete (2.35 g/cm³) at three beam energies, from the tenth-value layers of NCRP Report 151. On this logarithmic scale the lines are almost straight: each further layer of the same thickness removes another factor of ten.',
    draw: F => {
      const S = BL.shielding, c = e => { const t = S.tables.tvl('concrete', e, 'ncrp'); return F.curve(x => S.transmission(x, t.t1, t.te), 0, 250, 125); }, a = c('6'), b = c('10'), d = c('18'), x = F.cross(lg(a), -5), y = F.cross(lg(d), -5);
      return {
        chart: { x: { label: 'Concrete', unit: 'cm', min: 0, max: 250 }, y: { label: 'Transmission', unit: '', min: 1e-7, max: 1, log: true }, series: [{ name: '6 MV', pts: a }, { name: '10 MV', pts: b }, { name: '18 MV', pts: d }],
          levels: [{ y: 1e-5, label: '1 in 100 000' }], rings: [{ s: 0, x: x, text: '6 MV', value: f(x, 0) + ' cm' }] },
        words: 'To let through one part in 100 000, a wall needs ' + F.n(x, 0, 'cm') + ' of concrete at 6 MV and ' + F.n(y, 0, 'cm') + ' at 18 MV. The first ' + F.n(F.cross(lg(a), -1), 0, 'cm') + ' at 6 MV remove nine tenths of the beam.',
      };
    },
  });

  // The maze, drawn to scale (metres)
  BL.figure({
    lesson: 'linacshielding', section: 'The maze door', after: 1, lab: 'shielding-maze',
    caption: 'Plan of a 6 MV treatment room with a maze, to scale, with two of the four parts of the photon dose at the door. Patient scatter gets there after one more reflection and two long legs. Head leakage, here from the isocentre, takes the short way but must cross the inner wall, 1.1 m of concrete.',
    draw: F => {
      const S = BL.shielding, iso = [3.4, 3.1], R = [7, -2], door = [0, -2.1], wall = 1.1, q = S.tables.leak('concrete', '6', 'ncrp');
      const dp = Math.hypot(R[0] - iso[0], R[1] - iso[1]), dr = Math.hypot(R[0] - door[0], R[1] - door[1]), dl = Math.hypot(iso[0] - door[0], iso[1] - door[1]), slant = wall * dl / (iso[1] - door[1]), B = S.transmission(100 * slant, q.t1, q.te);
      return {
        svg: (w, k) => {
          const s = Math.min((w - 8) / 9.4, 26), X = x => (w - s * 9.2) / 2 + (x + 1.1) * s, Y = y => (7.3 - y) * s + 4, bx = (x0, y0, x1, y1, c) => F.box(X(x0), Y(y1), (x1 - x0) * s, (y1 - y0) * s, c);
          const P = p => [X(p[0]), Y(p[1])], i = P(iso), r = P(R), d = P(door);
          return { h: s * 11.5 + 8, body: bx(-1.1, 6.2, 8.1, 7.3, 'body') + bx(7, -3.1, 8.1, 6.2, 'body') + bx(-1.1, -4.2, 8.1, -3.1, 'body') + bx(-1.1, 0, 0, 6.2, 'body') + bx(-1.1, -wall, 4.8, 0, 'body') + F.box(X(-0.16), Y(-wall), 0.32 * s, 2 * s, 'steel') +
            F.arrow(i[0], i[1], d[0] + 0.25 * s, d[1] - 0.35 * s, 'k2 dash') + F.wave(i[0], i[1], r[0], r[1], 'k1', 3) + F.wave(r[0], r[1], d[0] + 0.25 * s, d[1] + 0.05 * s, 'k1', 3) + F.disc(i[0], i[1], 5, 'fa') +
            F.text(i[0] + 10, i[1] - 8 * k, 'patient', 'b') + F.text(X(5.3), Y(1.5), f(dp, 1) + ' m', 'num') + F.text(X(3.6), Y(-2.75) + 6, f(dr, 1) + ' m', 'num') + F.text(X(1.2), Y(1.4), 'leakage', '', 'middle') +
            F.text(X(-0.35), Y(-2.1) + 4, 'door', 'b', 'end') + F.text(X(3.4), Y(6.75) + 4, 'concrete', 'dim', 'middle') };
        },
        words: 'The scattered photons travel ' + F.n(dp, 1, 'm') + ' and then ' + F.n(dr, 1, 'm') + ', so distance alone divides them by about ' + F.n(100 * Math.round(dp * dp * dr * dr / 100), 0) + ', before the loss in the reflection. The leakage travels ' + F.n(dl, 1, 'm') + '. It crosses the wall at an angle, on a path of ' + F.n(slant, 2, 'm') + ' of concrete, and about one part in ' + big(F.n(1000 * Math.round(1 / B / 1000), 0)) + ' comes through.',
      };
    },
  });

  // A secondary wall beside the primary barrier: two components that need the same thickness
  BL.figure({
    lesson: 'linacshielding', section: 'Secondary barriers: leakage and patient scatter', after: 6, lab: 'shielding-secondary',
    caption: 'Weekly dose behind a secondary wall of concrete at 6 MV: 450 Gy per week, 6 m from the patient, occupancy 1/5, scatter at about 30° from a field of 400 cm² (scatter fraction 0.003). Each line alone reaches the goal at almost the same thickness. There the sum is still twice the goal, so the wall must be thicker.',
    draw: F => {
      const S = BL.shielding, lk = S.tables.leak('concrete', '6', 'ncrp'), sc = S.tables.scat('concrete', '6'), P = 0.02;
      // the point stays 6 m from the patient, whatever the thickness; mSv a week
      const D = cm => S.secondaryDose({ W: 450, WL: 450, T: 0.2, a: 0.003, F: 400, F0: 400, sad: 1, dIso: 5.7 - cm / 100, x: 0.3, k1: lk.t1, ke: lk.te, s1: sc.t1, se: sc.te }, cm / 100);
      const c = k => F.curve(x => D(x)[k], 0, 110, 110), a = c('leak'), b = c('scat'), s = c('total'), at = q => F.cross(lg(q), Math.log10(P)), xa = at(a), xs = at(s);
      return {
        chart: { x: { label: 'Concrete', unit: 'cm', min: 0, max: 110 }, y: { label: 'Dose per week', unit: 'mSv', min: 0.001, max: 20, log: true }, series: [{ name: 'leakage', pts: a }, { name: 'scatter', pts: b }, { name: 'sum', pts: s }],
          levels: [{ y: P, label: 'design goal' }], rings: [{ s: 2, x: xs, text: 'sum', value: f(xs, 0) + ' cm' }] },
        words: 'With no wall the scatter is ' + F.n(b[0][1] / a[0][1], 0) + ' times the leakage, but it is softer and falls faster. For the goal of ' + F.n(P, 2, 'mSv') + ' a week leakage alone needs ' + F.n(xa, 0, 'cm') + ' and scatter alone ' + F.n(at(b), 0, 'cm') + '. The two together need ' + F.n(xs, 0, 'cm') + ', about ' + F.n(10 * Math.round((xs - xa) / 10), 0, 'cm') + ' more.',
      };
    },
  });

  // Lead at kilovoltage: the curve bends, because the beam gets harder
  BL.figure({
    lesson: 'roomshielding', section: 'Kilovoltage therapy rooms (superficial and orthovoltage)', after: 3, lab: 'kv-lead',
    caption: 'Transmission of narrow x-ray beams through lead: 150 kV (1 mm Cu + 1.2 mm Al) and 250 kV (0.5 mm Sn + 0.6 mm Cu + 1 mm Al), computed from their spectra. The curves bend, because lead takes the soft photons first. The third line is the 250 kV beam if its first half-value layer held all the way.',
    draw: F => {
      const K = BL.kv, c = id => K.transCurve(K.build(Object.assign(K.qParams(id), { dE: 4 })).beam, 'lead', 5, 64), a = c('k150'), b = c('k250'), h = F.cross(lg(b), Math.log10(0.5)), s = F.curve(x => Math.pow(2, -x / h), 0, 5, 100), t = F.cross(lg(b), -2), u = F.cross(lg(s), -2);
      return {
        chart: { x: { label: 'Lead', unit: 'mm', min: 0, max: 5 }, y: { label: 'Transmission of air kerma', unit: '', min: 1e-4, max: 1, log: true }, series: [{ name: '150 kV', pts: a }, { name: '250 kV', pts: b }, { name: 'no hardening', pts: s, dash: [6, 4] }],
          levels: [{ y: 0.01, label: '1%' }], rings: [{ s: 1, x: t, text: '250 kV', value: f(t, 1) + ' mm' }] },
        words: 'The first half-value layer at 250 kV is ' + F.n(h, 2, 'mm') + ' of lead. Repeated without change it would bring the beam to 1% at ' + F.n(u, 1, 'mm') + ', but it gets there only at ' + F.n(t, 1, 'mm') + '. The 150 kV beam is at 1% after ' + F.n(F.cross(lg(a), -2), 1, 'mm') + '. A real wall needs more, because of scatter.',
      };
    },
  });

  // ================================================================ protons
  // Three beams in water
  BL.figure({
    lesson: 'protonphysics', section: 'Why protons: the physical rationale', after: 1, lab: 'particles-bragg',
    caption: 'Dose along the axis in water, each beam scaled to its own maximum: 150 MeV protons (energy spread 1 MeV), 6 MV photons and 12 MeV electrons, both 10 × 10 cm at an SSD of 100 cm. Only the protons have their maximum at the end of their path.',
    draw: F => {
      const b = BL.particles.braggCurve(150, 1), pk = Math.max.apply(null, b.d), p = [], V = id => BL.beamview.pdd(BL.beams.get(id), 10, 100).filter(q => q[0] <= 25), x = V('x6'), e = V('e12');
      for (let i = 0; i < b.z.length; i++) if (b.z[i] >= 0 && (i % 6 === 0 || b.d[i] === pk || (b.z[i] > b.zPeak - 1 && i % 2 === 0))) p.push([b.z[i], 100 * b.d[i] / pk]);
      p.push([p[p.length - 1][0] + 0.05, 0], [25, 0]);
      const gone = F.cross(p, 1, b.zPeak);
      return {
        chart: { x: { label: 'Depth in water', unit: 'cm', min: 0, max: 25 }, y: { label: 'Dose (% of maximum)', unit: '%', min: 0, max: 105 }, series: [{ name: 'protons', pts: p }, { name: '6 MV', pts: x }, { name: '12 MeV', pts: e }],
          rings: [{ s: 0, x: b.zPeak, text: 'peak', value: f(b.zPeak, 1) + ' cm' }] },
        words: 'The proton dose is low at the entrance, has its peak at ' + F.n(b.zPeak, 1, 'cm') + ' and is below 1% at ' + F.n(gone, 1, 'cm') + '. There the photon beam still gives ' + F.n(F.at(x, gone), 0, '%') + ' of its maximum. The electron dose falls to half at ' + F.n(F.cross(e, 50, 3), 1, 'cm') + '.',
      };
    },
  });

  // Range against energy
  BL.figure({
    lesson: 'protonphysics', section: 'How protons lose energy', after: 4, lab: 'particles-range',
    caption: 'Range of protons in water against their energy, from a table of the stopping power of water; the power law above agrees with it to about 1%. The curve rises faster than a straight line, because a fast proton loses less energy in each centimetre than a slow one.',
    draw: F => {
      const c = F.curve(e => BL.particles.rangeOf(e, 'water'), 2, 250, 124), r = e => F.at(c, e);
      return {
        chart: { x: { label: 'Proton energy', unit: 'MeV', min: 0, max: 250 }, y: { label: 'Range in water', unit: 'cm', min: 0, max: 40 }, series: [{ name: 'range', pts: c }],
          rings: [{ s: 0, x: 70, text: '70 MeV', value: f(r(70), 1) + ' cm' }, { s: 0, x: 150, text: '150 MeV', value: f(r(150), 1) + ' cm' }] },
        words: 'The range is ' + F.n(r(70), 1, 'cm') + ' at 70 MeV, ' + F.n(r(150), 1, 'cm') + ' at 150 MeV and ' + F.n(r(230), 1, 'cm') + ' at 230 MeV. From 100 to 200 MeV the energy doubles and the range grows by a factor of ' + F.n(r(200) / r(100), 1) + '.',
      };
    },
  });

  // Dose and LET along the same beam
  BL.figure({
    lesson: 'protonphysics', section: 'LET, RBE and their variation along the beam', after: 1, lab: null,
    caption: 'The end of a 150 MeV proton beam in water (energy spread 1 MeV): dose, and dose-averaged LET of the primary protons. The LET still rises where the dose has begun to fall, so the last millimetres of the beam have the highest LET.',
    draw: F => {
      // LETd = sum of g S dE / sum of g dE over the energies of the protons at a depth (g: the Gaussian of residual ranges, straggling and energy spread together)
      const P = BL.particles, b = P.braggCurve(150, 1), pk = Math.max.apply(null, b.d), sig = Math.hypot(b.sigStrag, b.sigSpread), k = b.R / b.Rmean, E = [], d = [], q = [];
      for (let i = 0; i < 260; i++) { const e = 160 * Math.pow((i + 0.5) / 260, 2); E.push([P.rangeOf(e, 'water') / k, 0.1 * P.stopping(e, 'water'), i + 0.5]); }
      const let1 = z => { let u = 0, v = 0; for (const e of E) { const t = (z + e[0] - b.Rmean) / sig, g = Math.abs(t) < 5 ? Math.exp(-0.5 * t * t) * e[2] : 0; u += g * e[1]; v += g; } return u / v; };
      for (let i = 0; i < b.z.length; i++) if (b.z[i] >= 9.9 && (b.z[i] > 14 ? i % 2 === 0 : i % 8 === 0)) d.push([b.z[i], 100 * b.d[i] / pk]);
      const end = F.cross(d, 2, b.zPeak), x = { label: 'Depth in water', unit: 'cm', min: 10, max: 17 };
      for (let i = 0; i <= 100; i++) { const z = 9.9 + (end - 9.9) * i / 100; q.push([z, let1(z)]); }
      return {
        chart: [
          { label: 'Dose', x: x, y: { label: 'Dose (% of maximum)', unit: '%', min: 0, max: 105 }, series: [{ name: 'dose', pts: d }], rings: [{ s: 0, x: b.zPeak, text: 'peak', value: f(b.zPeak, 1) + ' cm' }] },
          { label: 'Dose-averaged LET (keV/µm)', x: x, y: { label: 'LETd', unit: '', min: 0, max: 16 }, series: [{ name: 'LETd', pts: q }], rings: [{ s: 0, x: b.zPeak, text: 'at peak', value: f(F.at(q, b.zPeak), 1) }] },
        ],
        words: 'At 10 cm the LET<sub>d</sub> is ' + F.n(F.at(q, 10), 1, 'keV/µm') + ', at the peak ' + F.n(F.at(q, b.zPeak), 1, 'keV/µm') + '. At ' + F.n(b.r50, 1, 'cm') + ', where the dose has fallen to half, it is ' + F.n(F.at(q, b.r50), 1, 'keV/µm') + '.',
      };
    },
  });

  // A spread-out Bragg peak and two of its parts
  // eight peaks from 10 cm to the deepest, energy spread 1%; the deepest proton range is set so that the dose of the sum falls to 90% at
  // 15.0 cm, and the weights come from the program
  const sobp = () => {
    const P = BL.particles, n = 8, top = 15.165, one = R => { const E = P.energyFor(R, 'water'); return { R: R, E: E, c: P.braggCurve(E, 0.01 * E) }; }, first = one(top), step = (first.c.zPeak - 10) / (n - 1), all = [first], z = [];
    for (let k = 1; k < n; k++) all.push(one(top - k * step));
    for (let i = 0; i < 175; i++) z.push(0.05 + 0.1 * i);
    const curves = all.map(q => { const c = q.c, m = c.z.length - 1; return z.map(x => { const u = (x - c.z[0]) / c.dz, i = Math.floor(u); return i >= m ? 0 : c.d[i] + (u - i) * (c.d[i + 1] - c.d[i]); }); });
    return P.sobpWeights({ z: z, dz: 0.1, curves: curves, energies: all.map(q => q.E), ranges: all.map(q => q.R), flatStart: 10, flatEnd: first.c.zPeak, step: step, range: 15, mod: 5, r90: first.c.r90 });
  };
  BL.figure({
    lesson: 'protonsystems', section: 'Passive scattering and pencil beam scanning', after: 1, lab: 'particles-sobp',
    caption: 'A spread-out Bragg peak in water: peaks of falling energy are weighted so that their sum is flat over 5 cm and falls to 90% at 15 cm. Two of the peaks are drawn with the sum. The deepest peak has by far the largest weight, and the entrance doses of all the peaks add up.',
    draw: F => {
      const s = sobp(), b = s.basis, m = 100 / s.mean, sum = pairs(b.z, s.d, m), used = s.weights.map((v, i) => (v > 0 ? i : -1)).filter(i => i >= 0), c = i => pairs(b.z, b.curves[i], m * s.weights[i]), mid = used[Math.floor(used.length / 2)], last = used[used.length - 1];
      return {
        chart: { x: { label: 'Depth in water', unit: 'cm', min: 0, max: 17 }, y: { label: 'Dose (% of the flat part)', unit: '%', min: 0, max: 115 }, series: [{ name: 'sum', pts: sum, width: 3 }, { name: 'deepest', pts: c(0) }, { name: 'middle', pts: c(mid) }], zones: [{ x0: 10, x1: 15, label: 'target' }] },
        words: 'The sum is made of ' + F.n(used.length, 0) + ' peaks, from ' + F.n(b.energies[0], 0, 'MeV') + ' down to ' + F.n(b.energies[last], 0, 'MeV') + '. The deepest one gives ' + F.n(F.peak(c(0))[1], 0, '%') + ' at its own peak and the middle one ' + F.n(F.peak(c(mid))[1], 0, '%') + '. At the entrance the deepest peak alone gives only ' + F.n(F.at(c(0), 0.25), 0, '%') + ', but the sum of all is more than half of the target dose.',
      };
    },
  });

  // The width of a scanned beam in water
  BL.figure({
    lesson: 'protonsystems', section: 'Dose calculation for protons', after: 3, lab: 'particles-scanning',
    caption: 'Width σ of a scanned proton beam in water at three energies. The spot is assumed to be 4 mm wide at 150 MeV in vacuum; 40 cm of air and the water widen it. Each line ends where the protons stop: at low energy the beam is wide from the start, at high energy it becomes wide deep in the water.',
    draw: F => {
      const P = BL.particles, c = e => { const q = P.pencil(e, { sig0: P.spotSigmaAir(e, 0.4, 40) }); return Array.from(q.z, (z, i) => [z, 10 * q.sig[i]]); }, a = c(70), b = c(150), d = c(230), in0 = q => q[0][1], end = q => q[q.length - 1];
      return {
        chart: { x: { label: 'Depth in water', unit: 'cm', min: 0, max: 35 }, y: { label: 'Width σ', unit: 'mm', min: 0, max: 10 }, series: [{ name: '70 MeV', pts: a }, { name: '150 MeV', pts: b }, { name: '230 MeV', pts: d }], rings: [{ s: 0, x: end(a)[0], text: '70 MeV', value: f(end(a)[1], 1) + ' mm' }, { s: 2, x: end(d)[0], text: '230 MeV', value: f(end(d)[1], 1) + ' mm' }] },
        words: 'At the surface σ is ' + F.n(in0(a), 1, 'mm') + ' at 70 MeV and ' + F.n(in0(d), 1, 'mm') + ' at 230 MeV. The 150 MeV beam grows from ' + F.n(in0(b), 1, 'mm') + ' to ' + F.n(end(b)[1], 1, 'mm') + ' at the end of its range, the 230 MeV beam to ' + F.n(end(d)[1], 1, 'mm') + '.',
      };
    },
  });

  // The same field with the range wrong
  BL.figure({
    lesson: 'protonsystems', section: 'Range uncertainty', after: 2, lab: 'particles-robust',
    caption: 'A proton field planned so that its dose falls to 90% at the far edge of a target, 15 cm deep in water, and the same field moved by a range error of 3.5% + 1 mm. A short range leaves the end of the target cold. A long range puts a high dose into what lies behind it.',
    draw: F => {
      const P = BL.particles, s = sobp(), e = P.rangeUnc(15, 3.5, 1), base = pairs(s.basis.z, s.d, 100 / s.mean), n = base.length - 1, at = z => (z <= base[0][0] ? base[0][1] : z >= base[n][0] ? 0 : F.at(base, z)), mv = d => F.curve(z => at(z - d), 10, 18, 160), p = mv(0), lo = mv(-e), hi = mv(e);
      return {
        chart: { x: { label: 'Depth in water', unit: 'cm', min: 10, max: 18 }, y: { label: 'Dose (% of the flat part)', unit: '%', min: 0, max: 115 }, series: [{ name: 'planned', pts: p }, { name: 'too short', pts: lo }, { name: 'too long', pts: hi }],
          zones: [{ x0: 10, x1: 15, label: 'target' }], rings: [{ s: 1, x: 15, text: 'edge', value: f(F.at(lo, 15), 0) + '%' }] },
        words: 'The range error is ' + F.n(10 * e, 1, 'mm') + '. As planned the far edge of the target gets ' + F.n(F.at(p, 15), 0, '%') + '; with the short range it gets ' + F.n(F.at(lo, 15), 0, '%') + '. A point 5 mm behind the target gets ' + F.n(F.at(p, 15.5), 0, '%') + ' as planned and ' + F.n(F.at(hi, 15.5), 0, '%') + ' with the long range.',
      };
    },
  });

  // ================================================================ the MR-linac
  // The same electron at two field strengths, in air and in water
  BL.figure({
    lesson: 'mrlinac', section: 'Electron paths in a magnetic field', after: 2, lab: 'mrl-gyro',
    caption: 'Mean path of a 1 MeV electron at right angles to a magnetic field, to scale, without scattering: in air at two field strengths, and in water. In air it turns on a circle (its small energy loss is left out). In water it stops before it has gone once round.',
    draw: F => {
      const M = BL.mrl, T = 1, r1 = M.gyroradiusMm(T, 1.5), r0 = M.gyroradiusMm(T, 0.35), sp = M.spiral(T, 1.5, 'water'), wa = sp.pts.map(p => [10 * p[0], 10 * p[1]]), R = 10 * M.csdaRange(T, 'water'), e = wa[wa.length - 1], fwd = Math.max.apply(null, wa.map(p => p[0]));
      return {
        svg: (w, k) => {
          const gap = w > 480 ? 60 : 18, s = Math.min(9, (w - 16 - gap - 46 * k) / (2 * r0 + 7.5)), top = 26 * k, y0 = top + 2 * r0 * s, wide = 7.5 * s + 46 * k, all = 2 * r0 * s + gap + wide, x0 = (w - all) / 2 + r0 * s, bx = x0 + r0 * s + gap, xw = bx + 14, bh = 7 * s + 62 * k, by = y0 - bh, y1 = by + 5.2 * s + 14, y2 = y1 + 2.2 * s + 10;
          return { h: y0 + 14, body: F.box(bx, by, wide, bh, 'water') + F.arc(x0, y0 - r0 * s, r0 * s, -90, 268, 'k1') + F.arc(x0, y0 - r1 * s, r1 * s, -90, 268, 'k2') + F.arrow(x0, y0, x0 + 26, y0, 'k') + F.disc(x0, y0, 4, 'fa') +
            F.path(wa.map((p, i) => (i ? 'L' : 'M') + (xw + p[0] * s).toFixed(1) + ' ' + (y1 - p[1] * s).toFixed(1)).join(''), 'k2') + F.disc(xw, y1, 4, 'fa') + F.seg(xw, y2, xw + R * s, y2, 'k dash') + F.disc(xw, y2, 4, 'fa') +
            F.text(x0, y0 - r0 * s * 1.45, '0.35 T', 'b', 'middle') + F.text(x0, y0 - r0 * s * 1.45 + 18 * k, 'radius ' + f(r0, 1) + ' mm', 'num', 'middle') + F.text(x0 + r1 * s + 7, y0 - r1 * s + 4, '1.5 T', 'b') +
            F.text(x0, top - 10, 'air', 'dim', 'middle') + F.text(bx, by - 8, 'water', 'dim') + F.text(xw + fwd * s + 7, y1 - e[1] * s * 0.6, '1.5 T', 'b') + F.text(xw - 4, y2 + 20 * k, '0 T', 'b') };
        },
        words: 'At 0.35 T the 1 MeV electron turns with a radius of ' + F.n(r0, 1, 'mm') + ', at 1.5 T with ' + F.n(r1, 1, 'mm') + '. In water its path is ' + F.n(R, 1, 'mm') + ' long. At 1.5 T this path curls up as the electron slows down, and it gets only ' + F.n(fwd, 1, 'mm') + ' forward.',
      };
    },
  });

  // Electron return at an exit surface
  BL.figure({
    lesson: 'mrlinac', section: 'How the field changes the dose distribution', after: 1, lab: 'mrl-ere',
    caption: 'Electrons of 1 MeV leave water into air at the exit side of a photon beam, without a field and in a field of 1.5 T at right angles to the page, to scale. Without a field they fly on into the air. In the field they turn round and come back into the surface, which adds dose there.',
    draw: F => {
      const r = BL.mrl.gyroradiusMm(1, 1.5), A = [-35, 0, 35], hop = A.map(a => 2 * r * Math.cos(rad(a)));
      return {
        svg: (w, k) => {
          const two = w > 460, pw = two ? (w - 24) / 2 : w - 16, s = Math.min(pw / 26, 12), th = 7.5 * s, ah = 6 * s + 8, one = 24 * k + th + ah;
          const panel = (x0, y0, on, name) => {
            const ys = y0 + 24 * k + th; let b = F.text(x0 + 2, y0 + 14 * k, name, 'b') + F.box(x0, ys - th, pw, th, 'water') + F.text(x0 + pw - 6, ys - th + 17 * k, 'water', 'dim', 'end') + F.text(x0 + 6, ys + 16 * k, 'air', 'dim') + F.text(x0 + pw - 6, y0 + 14 * k, 'photon beam', 'dim', 'end');
            for (let i = 0; i < 3; i++) { const x = x0 + pw / 2 + (i - 1) * 7.2 * s; b += F.wave(x, ys - th + 4, x, ys - 3.7 * s, 'ka', 3); }
            A.forEach((a, i) => {
              // a: the direction of flight at the surface, from the normal towards the right; in the field the path turns to the right
              const x = x0 + pw / 2 + (i - 1) * 7.2 * s - (on ? 3 * s : 0), sn = Math.sin(rad(a)), cs = Math.cos(rad(a)), L = 3 * s, far = (ah - 6) / cs * 0.92;
              if (!on) { b += F.arrow(x - L * sn, ys - L * cs, x + far * sn, ys + far * cs, 'k1'); return; }
              const cx = x + r * s * cs, cy = ys - r * s * sn, at = t => [cx - r * s * Math.cos(t + rad(a)), cy + r * s * Math.sin(t + rad(a))], back = PI - 2 * rad(a), p = [];
              for (let j = 0; j <= 60; j++) p.push(at(-0.5 + (back + 0.85) * j / 60));
              b += F.path(p.slice(0, 57).map((q, j) => (j ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join(''), 'k2') + F.arrow(p[56][0], p[56][1], p[60][0], p[60][1], 'k2');
            });
            return b;
          };
          return { h: two ? one + 6 : 2 * one + 16, body: panel(8, 0, false, 'No field') + (two ? panel(16 + pw, 0, true, '1.5 T') : panel(8, one + 8, true, '1.5 T')) };
        },
        words: 'At 1.5 T a 1 MeV electron turns with a radius of ' + F.n(r, 1, 'mm') + '. One that leaves at a right angle to the surface comes back ' + F.n(hop[1], 1, 'mm') + ' away. One that leaves at 35° to that direction comes back after ' + F.n(hop[0], 1, 'mm') + '.',
      };
    },
  });

  // ================================================================ statistics
  // Poisson and normal
  BL.figure({
    lesson: 'statistics', section: 'Probability, distributions and counting statistics', after: 1, lab: 'uncert-counting',
    caption: 'The chance of each number of counts when the mean is 3 and when it is 25 (bars, Poisson), with the normal curve of the same mean and standard deviation (line). At 3 the bars lean to one side and the normal curve reaches below zero. At 25 the two agree closely.',
    draw: F => {
      const S = BL.stats, one = (mu, top, high) => { const s = Math.sqrt(mu), b = []; for (let k = 0; k <= top; k++) b.push([k, 100 * S.poissonPmf(k, mu)]); return { label: 'Mean of ' + mu + ' counts', x: { label: 'Counts', unit: '', min: -2, max: top }, y: { label: 'Chance', unit: '%', min: 0, max: high }, series: [{ name: 'Poisson', pts: b, type: 'bars' }, { name: 'normal', pts: F.curve(x => 100 * S.normalPdf((x - mu) / s) / s, -2, top, 140) }] }; };
      const a = one(3, 11, 25), b = one(25, 45, 9), p3 = a.series[0].pts, p25 = b.series[0].pts, low = 100 * S.normalCdf(-Math.sqrt(3)); let mid = 0; for (const p of p25) if (Math.abs(p[0] - 25) <= 5) mid += p[1];
      return { chart: [a, b], words: 'With a mean of 3 the chance to count nothing is ' + F.n(p3[0][1], 1, '%') + ', and the normal curve has ' + F.n(low, 1, '%') + ' of its area below zero. With a mean of 25 the standard deviation is ' + F.n(5, 0) + ', and ' + F.n(mid, 0, '%') + ' of all results lie from 20 to 30.' };
    },
  });

  // Two groups, one threshold, one point of the ROC curve
  BL.figure({
    lesson: 'statistics', section: 'ROC analysis, observer performance and imaging statistics', after: 1, lab: 'uncert-roc',
    caption: 'Scores of cases without and with a signal: two normal curves with a separation d′ of 2. Every score above the threshold of 1.2 is called positive. Moving that threshold makes the ROC curve; the ring marks the threshold of 1.2.',
    draw: F => {
      const S = BL.stats, d = 2, t = 1.2, n = F.curve(x => S.normalPdf(x), -3.5, 5.5, 120), s = F.curve(x => S.normalPdf(x - d), -3.5, 5.5, 120), roc = []; for (let i = 0; i <= 180; i++) { const c = 5.5 - 9 * i / 180; roc.push([100 * S.normalCdf(-c), 100 * S.normalCdf(d - c)]); }
      const fp = 100 * S.normalCdf(-t), tp = F.at(roc, fp); let A = 0; for (let i = 1; i < roc.length; i++) A += (roc[i][0] - roc[i - 1][0]) * (roc[i][1] + roc[i - 1][1]) / 2e4;
      return {
        chart: [
          { label: 'Scores of the two groups', x: { label: 'Score', unit: '', min: -3.5, max: 5.5 }, y: { label: 'Share of cases', unit: '', min: 0, max: 0.5 }, series: [{ name: 'no signal', pts: n }, { name: 'signal', pts: s }], zones: [{ x0: t, x1: 5.5, label: 'called positive' }] },
          { label: 'ROC curve', x: { label: 'False-positive fraction', unit: '%', min: 0, max: 100 }, y: { label: 'True-positive fraction', unit: '%', min: 0, max: 100 }, series: [{ name: 'd′ = 2', pts: roc }, { name: 'chance', pts: F.curve(x => x, 0, 100, 60), dash: [6, 4] }], rings: [{ s: 0, x: fp, text: 'found', value: f(tp, 0) + '%' }] },
        ],
        words: 'With this threshold ' + F.n(tp, 0, '%') + ' of the signals are found, and ' + F.n(fp, 0, '%') + ' of the cases without a signal are called positive as well. A lower threshold moves the ring up and to the right. The area under the curve is ' + F.n(A, 2) + '; chance gives ' + F.n(0.5, 1) + '.',
      };
    },
  });

  // ================================================================ the linac
  // The dosimetric leaf gap as an intercept
  BL.figure({
    lesson: 'linacacceptance', section: 'Commissioning the delivery systems and verifying the whole chain', after: 2, lab: 'qa-dlg',
    caption: 'Simulated readings of sweeping gaps from 2 to 20 mm, with the leaf transmission subtracted, and the straight line through them. The line does not go through zero. It meets the axis to the left of zero, and that distance is the dosimetric leaf gap.',
    draw: F => {
      const Q = BL.qa, g = [2, 4, 6, 10, 14, 16, 20], r = Q.sweepReadings({ open: 100, dlg: 1.7, trans: 0.015, L: 120, noise: 0.002 }, g, 5), q = Q.dlgFit(g, r.R, r.RT, r.L), line = F.curve(x => q.intercept + q.slope * x, -q.dlg, 20, 60);
      return {
        chart: { x: { label: 'Nominal gap', unit: 'mm', min: -4, max: 21 }, y: { label: 'Reading (% of the open field)', unit: '%', min: 0, max: 20 }, series: [{ name: 'fitted line', pts: line }, { name: 'readings', pts: g.map((x, i) => [x, q.corrected[i]]), width: 0, markers: true }], tags: false,
          zones: [{ x0: -q.dlg, x1: 0, label: 'leaf gap' }], rings: [{ s: 0, x: -q.dlg + 1e-6, text: '', value: f(q.dlg, 1) + ' mm' }] },
        words: 'At a nominal gap of zero the line still reads ' + F.n(q.intercept, 2, '%') + ' of the open field. Divided by the slope of ' + F.n(q.slope, 3) + '% per mm this gives a leaf gap of ' + F.n(q.dlg, 1, 'mm') + '. The leaves act as if each gap were that much wider.',
      };
    },
  });

  // Flatness and symmetry
  BL.figure({
    lesson: 'linacqa', section: 'Photon and electron dosimetric features and metrics (4.1.5 b)', after: 2, lab: 'qa-symmetry',
    caption: 'The upper part of a 6 MV profile, 20 × 20 cm at 10 cm depth: the baseline, the same beam tilted by 2% in 10 cm, and a beam with too high an energy (a simple rule, for the shape only). A tilt spoils the symmetry. A change of energy keeps the two sides equal and bends the profile.',
    draw: F => {
      const Q = BL.qa, p = o => Q.beamProfile('x6', o, { half: 13, step: 0.2 }), a = p({}), b = p({ tilt: 2 }), c = p({ energy: 0.04 }), S = Q.profileStats, A = S(a), B = S(b), h = 0.4 * A.width;
      return {
        chart: { x: { label: 'Distance from the axis', unit: 'cm', min: -12, max: 12 }, y: { label: 'Dose (% of the axis)', unit: '%', min: 88, max: 106 }, series: [{ name: 'baseline', pts: a }, { name: 'tilted', pts: b }, { name: 'energy up', pts: c }], zones: [{ x0: -h, x1: h, label: 'central 80%' }] },
        words: 'Over the central 80% of the field the baseline has a flatness of ' + F.n(A.flat, 1, '%') + '. In the tilted beam the two sides differ by up to ' + F.n(B.sym, 1, '%') + '. With the wrong energy they stay equal, and the flatness gets worse.',
      };
    },
  });

  // A control chart
  BL.figure({
    lesson: 'linacqa', section: 'Managing a linac for clinical use (4.1.7)', after: 2, lab: 'qa-output',
    caption: 'Simulated daily output of a linac: 30 stable days, then a drift of 0.06% a day under a day-to-day scatter of 0.3%. The control limits are the mean of the first 20 days ± 3 standard deviations, and the drift crosses them long before the mean output is 3% too high.',
    draw: F => {
      const Q = BL.qa, v = Q.outputSeries({ n: 75, sd: 0.3, seed: 11, drift: { start: 30, rate: 0.06 } }), c = Q.controlLimits(v.slice(0, 20)), p = v.map((y, i) => [i + 1, y]), day = p.filter(q => q[0] > 20 && (q[1] > c.ucl || q[1] < c.lcl))[0][0], tol = 30 + 3 / 0.06;
      return {
        chart: { x: { label: 'Day', unit: '', min: 0, max: 76 }, y: { label: 'Output (% of baseline)', unit: '%', min: 98, max: 104 }, series: [{ name: 'output', pts: p, markers: true }], zones: [{ x0: 30.5, x1: 76, label: 'drift' }],
          levels: [{ y: c.ucl, label: 'upper limit' }, { y: c.lcl, label: 'lower limit' }, { y: 103, label: 'tolerance' }], rings: [{ s: 0, x: day, text: 'day', value: f(day, 0) }] },
        words: 'The limits are ' + F.n(c.lcl, 1, '%') + ' and ' + F.n(c.ucl, 1, '%') + '. Day ' + F.n(day, 0) + ' is the first one outside them. At this rate the mean output would reach 103% on day ' + F.n(tol, 0) + '.',
      };
    },
  });

  // ================================================================ imaging
  // Rings and cupping
  BL.figure({
    lesson: 'imagingqa', section: 'Faults and return to service for CT (7.1.2 e)', after: 2, lab: 'ct-ring',
    caption: 'Computed CT slices of a water cylinder, 20 cm across, at 120 kV and without noise: a good scan, one detector element (2.7 mm wide) that reads 3% high, and no correction for beam hardening. The bad element looks past the centre at the same distance in every view, so it draws a ring.',
    draw: F => {
      // the cylinder stands in the middle, so every view is the same: one is computed and used for all
      const C = BL.ct, N = 88, S = 5, V = 96, s = C.project({ phantom: 'water', noise: false, ndet: 88, nproj: 1, sfov: 24, nsub: 1 }), all = a => { const o = new a.constructor(V * a.length); for (let v = 0; v < V; v++) o.set(a, v * a.length); return o; };
      s.T = all(s.T); s.Q = all(s.Q); s.p = all(s.p); s.nproj = V;
      const rec = b => C.reconstruct(s, { n: N, fov: 22, bhc: b, kernel: 'soft' }), good = rec(true), cup = rec(false);
      C.applyNoise(s, { noise: false, ring: { s: S, gain: 1.03 } }); const ring = rec(true);
      const c0 = C.hu(cup, 0, 0, 2).mean, e0 = C.hu(cup, 8.5, 0, 0.8).mean; let amp = 0; for (let i = 0; i < N; i++) { const x = (i - N / 2 + 0.5) * 22 / N, v = ring.hu[N / 2 * N + i] - good.hu[N / 2 * N + i]; if (x > S - 1.5 && x < S + 1.5 && Math.abs(v) > Math.abs(amp)) amp = v; }
      const pic = (im, t, m) => ({ w: N, h: N, data: im.hu, lo: -80, hi: 80, title: t, note: 'grey: −80 to 80 HU', marks: m });
      return { pictures: [pic(good, 'Good scan'), pic(ring, 'One bad element', [{ line: [N / 2, N / 2, N / 2 + S * N / 22, N / 2], text: S + ' cm' }]), pic(cup, 'No correction')],
        words: 'The ring has a radius of ' + F.n(S, 0, 'cm') + ', the distance at which the bad element looks past the centre. It is up to ' + F.n(-amp, 0, 'HU') + ' darker than the water around it. Without the correction the middle of the water reads ' + F.n(c0, 0, 'HU') + ' and the edge ' + F.n(e0, 0, 'HU') + ', so the water looks dark in the middle.' };
    },
  });

  // ================================================================ planning system and plan checks
  // A shift and a dose error
  BL.figure({
    lesson: 'tpsqa', section: 'Validation data: independent and well chosen', after: 2, lab: 'tank-prof6',
    caption: 'One side of a 6 MV profile, 10 × 10 cm at 10 cm depth, with the same profile moved outwards by 1 mm, and the dose difference this makes beside that of a dose 1% too high. In the penumbra the small shift makes a large difference; in the flat part it makes almost none.',
    draw: F => {
      const m = BL.beams.get('x6'), D = x => 100 * m.oar(x, 10, 10, 100), a = F.curve(D, 0, 9, 180), b = F.curve(x => D(x - 0.1), 0, 9, 180), d1 = a.map((p, i) => [p[0], b[i][1] - p[1]]), d2 = a.map(p => [p[0], 0.01 * p[1]]), t = F.peak(d1), x = { label: 'Distance from the axis', unit: 'cm', min: 0, max: 9 };
      return {
        chart: [
          { label: 'The profiles', x: x, y: { label: 'Dose (% of the axis)', unit: '%', min: 0, max: 110 }, series: [{ name: 'model', pts: a }, { name: '1 mm shift', pts: b }] },
          { label: 'The differences', x: x, y: { label: 'Difference (% of the axis)', unit: '%', min: 0, max: 12 }, series: [{ name: '1% dose', pts: d2 }, { name: '1 mm shift', pts: d1 }], rings: [{ s: 1, x: t[0], text: 'edge', value: f(t[1], 1) + '%' }] },
        ],
        words: 'The shift of 1 mm changes the dose at the field edge by ' + F.n(t[1], 1, '%') + ' of the axis dose, and by ' + F.n(Math.abs(F.at(d1, 2)), 2, '%') + ' at 2 cm. The dose error gives ' + F.n(F.at(d2, 2), 1, '%') + ' there. So a limit in per cent suits the flat part, and a limit in millimetres suits the edge.',
      };
    },
  });

  // Gamma of two errors
  BL.figure({
    lesson: 'plancheck', section: 'Gamma analysis', after: 5, lab: 'qa-gamma',
    caption: 'A dose profile in steps, and its gamma index (3% global, 2 mm, points above 10% of the maximum) for two errors: the evaluated profile moved by 3 mm, and the evaluated profile 3% too high. The shift fails at the steep edges only. The dose error touches the limit where the dose is highest and passes.',
    draw: F => {
      const Q = BL.qa, r = Q.gammaProfile({}), s = Q.gammaProfile({ shift: 3 }), u = Q.gammaProfile({ output: 1.03 }), o = { dd: 3, dta: 2, thr: 10, local: false, cap: 3 }, gs = Q.gamma1d(r.x, r.d, s.d, o), gu = Q.gamma1d(r.x, r.d, u.d, o), P = v => r.x.map((x, i) => [x, v[i]]), G = g => P(g.gamma).filter(p => isFinite(p[1])), a = G(gs), b = G(gu), x = { label: 'Position', unit: 'mm', min: -60, max: 60 };
      return {
        chart: [
          { label: 'Dose', x: x, y: { label: 'Dose (% of maximum)', unit: '%', min: 0, max: 110 }, series: [{ name: 'reference', pts: P(r.d) }, { name: '3 mm shift', pts: P(s.d) }] },
          { label: 'Gamma index', x: x, y: { label: 'Gamma', unit: '', min: 0, max: 2 }, series: [{ name: '3% dose', pts: b }, { name: '3 mm shift', pts: a }], levels: [{ y: 1, label: 'limit' }] },
        ],
        words: 'With the shift the gamma index reaches ' + F.n(F.peak(a)[1], 2) + ' at the edges, and ' + F.n(100 * gs.pass, 0, '%') + ' of the points pass. With the dose error it reaches ' + F.n(F.peak(b)[1], 2) + ' and ' + F.n(100 * gu.pass, 0, '%') + ' pass, although every point of the profile is wrong.',
      };
    },
  });

  // ================================================================ risk and protection
  // The risk priority number does not see severity
  BL.figure({
    lesson: 'qualitymanagement', section: 'Risk analysis: process maps, FMEA and fault trees', after: 6, lab: null,
    caption: 'The curve joins all failures with a risk priority number of 100: severity S against the product O × D. The number is lower to the left of the curve and higher to the right. The invented failure A lies on the low side and is still severe, so a limit on S (here 8) is used beside the number.',
    draw: F => {
      const c = F.curve(q => 100 / q, 10, 60, 100), A = { O: 2, D: 3, S: 9 }, B = { O: 6, D: 5, S: 4 }, n = q => q.O * q.D * q.S, one = q => [[q.O * q.D, q.S]], say = q => 'O = ' + F.n(q.O, 0) + ', D = ' + F.n(q.D, 0) + ' and S = ' + F.n(q.S, 0);
      return {
        chart: { x: { label: 'O × D', unit: '', min: 0, max: 60 }, y: { label: 'Severity S', unit: '', min: 0, max: 10.5 }, series: [{ name: 'RPN 100', pts: c }, { name: 'A', pts: one(A), width: 0, markers: true }, { name: 'B', pts: one(B), width: 0, markers: true }],
          levels: [{ y: 8, label: 'limit on S' }], rings: [{ s: 1, x: A.O * A.D, text: 'A', value: 'RPN ' + n(A) }, { s: 2, x: B.O * B.D, text: 'B', value: 'RPN ' + n(B) }] },
        words: 'Failure A with ' + say(A) + ' has a risk priority number of ' + F.n(n(A), 0) + '. Failure B with ' + say(B) + ' has ' + F.n(n(B), 0) + '. By the number alone the mild failure B would be dealt with first.',
      };
    },
  });

  // Distance and shielding for a point source
  BL.figure({
    lesson: 'protectionpractice', section: 'Time, distance, shielding: the working dose estimate', after: 2, lab: 'hpfield-point',
    caption: 'Air-kerma rate near an iridium-192 source of 370 GBq, bare and behind 2 cm of lead (with a rough, cautious allowance for scatter in the lead). Both lines have the same slope: ten times closer means a hundred times more. Lead lowers the line and does not change its shape.',
    draw: F => {
      const H = BL.hpdose, ls = H.lineSet('Ir-192'), g = H.gammaK('Ir-192'), A = 370000, T = H.transmit(ls, 'lead', 2, true), T0 = H.transmit(ls, 'lead', 2), c = m => { const o = []; for (let i = 0; i <= 100; i++) { const r = Math.pow(10, -1 + i / 50); o.push([r, m * g * A / 1000 / (r * r)]); } return o; }, a = c(1), b = c(T), v = r => a[Math.round(50 * (Math.log10(r) + 1))][1];
      return {
        chart: { x: { label: 'Distance', unit: 'm', min: 0.1, max: 10, log: true }, y: { label: 'Air-kerma rate', unit: 'mGy/h', min: 0.001, max: 10000, log: true }, series: [{ name: 'bare source', pts: a }, { name: '2 cm of lead', pts: b }], rings: [{ s: 0, x: 1, text: 'at 1 m', value: f(v(1), 0) + ' mGy/h' }] },
        words: 'The bare source gives ' + F.n(v(1), 0, 'mGy/h') + ' at 1 m, ' + F.n(100 * Math.round(v(0.1) / 100), 0, 'mGy/h') + ' at 10 cm and ' + F.n(v(10), 1, 'mGy/h') + ' at 10 m. Two minutes at 1 m add up to ' + F.n(v(1) / 30, 1, 'mGy') + '. With the allowance for scatter the lead lets through about ' + F.n(100 * T, 0, '%') + ', and without scatter ' + F.n(100 * T0, 1, '%') + '; the true value lies between them.',
      };
    },
  });

  // What a lead apron lets through
  BL.figure({
    lesson: 'protectionpractice', section: 'Personal protective equipment: what it does and does not do', after: 2, lab: 'hpfield-slab',
    caption: 'Share of the photons of one energy that pass 0.25 mm and 0.5 mm of lead without an interaction, against their energy. An apron stops most diagnostic x-rays and lets most photons of iridium-192 through. The step at 88 keV is the K edge of lead.',
    draw: F => {
      const m = BL.kv.mat('lead'), c = mm => { const T = e => [e, 100 * Math.exp(-m.mu(e) * m.rho * mm / 10)], o = [T(87.9), T(88.1)]; for (let i = 0; i <= 180; i++) o.push(T(20 * Math.pow(50, i / 180))); return o.sort((p, q) => p[0] - q[0]); }, a = c(0.25), b = c(0.5);
      return {
        chart: { x: { label: 'Photon energy', unit: 'keV', min: 20, max: 1000, log: true }, y: { label: 'Transmission', unit: '%', min: 0, max: 100 }, series: [{ name: '0.25 mm', pts: a }, { name: '0.5 mm', pts: b }], rings: [{ s: 1, x: 60, text: '60 keV', value: f(F.at(b, 60), 1) + '%' }, { s: 1, x: 370, text: '370 keV', value: f(F.at(b, 370), 0) + '%' }] },
        words: 'Through 0.5 mm of lead pass ' + F.n(F.at(b, 60), 1, '%') + ' of the photons at 60 keV, ' + F.n(F.at(b, 370), 0, '%') + ' at 370 keV, near the mean energy of iridium-192, and ' + F.n(F.at(b, 1000), 0, '%') + ' at 1000 keV.',
      };
    },
  });

  // ================================================================ the last lessons
  // Systematic and random errors over a course
  BL.figure({
    lesson: 'clinicalinduction', section: 'The aims and effects of radiotherapy', after: 3, lab: null,
    caption: 'Error of the total dose after each fraction of a course of 30. One machine is 2% too high every day. The other has a new random error each day (standard deviation 2%): one simulated course, with a band that holds about two thirds of all such courses.',
    draw: F => {
      const g = BL.stats.rng(4), n = 30, r = []; let s = 0; for (let i = 1; i <= n; i++) { s += 2 * g.n(); r.push([i, s / i]); }
      const band = r.map(p => [p[0], -2 / Math.sqrt(p[0]), 2 / Math.sqrt(p[0])]), same = r.map(p => [p[0], 2]);
      return {
        chart: { x: { label: 'Fractions given', unit: '', min: 1, max: 30 }, y: { label: 'Error of the total dose', unit: '%', min: -3, max: 3 }, series: [{ name: 'same every day', pts: same }, { name: 'random', pts: r, band: band }] },
        words: 'The constant error stays at ' + F.n(same[n - 1][1], 0, '%') + ' to the end. The random errors average out: their spread is ' + F.n(band[0][2], 1, '%') + ' after one fraction, ' + F.n(band[9][2], 1, '%') + ' after 10 and ' + F.n(band[n - 1][2], 1, '%') + ' after 30. The course drawn here ends at ' + F.n(r[n - 1][1], 1, '%') + '.',
      };
    },
  });

  // Rows, columns and millimetres of a CT slice
  BL.figure({
    lesson: 'informatics', section: 'DICOM-RT and coordinate systems', after: 4, lab: null,
    caption: 'One axial CT slice of a patient who lies on the back, head first, seen from the feet: 512 × 512 voxels over 500 mm. The arrows are the axes of the coordinate system; z points away from you, towards the head. Columns count along x and rows along y.',
    draw: F => {
      const N = 512, d = 500 / N, x0 = -d * (N - 1) / 2, i = 384, j = 180, x = x0 + i * d, y = x0 + j * d;
      return {
        svg: (w, k) => {
          const s = Math.min(w - 24, 264) / 500, L = (w - 500 * s) / 2, T = 26 * k, X = a => L + (a + 250) * s, Y = a => T + (a + 250) * s, ax = X(x), ay = Y(y), rx = 172 * s, ry = 125 * s, half = q => 'A' + rx.toFixed(1) + ' ' + ry.toFixed(1) + ' 0 1 0 ' + X(q).toFixed(1) + ' ' + Y(0).toFixed(1);
          return { h: T + 500 * s + 10, body: F.box(L, T, 500 * s, 500 * s, 'dark') + F.path('M' + X(-172).toFixed(1) + ' ' + Y(0).toFixed(1) + half(172) + half(-172), 'body') + F.disc(X(0), Y(85), 18 * s, 'steel') +
            F.arrow(X(0), Y(0), X(238), Y(0), 'k1') + F.arrow(X(0), Y(0), X(0), Y(225), 'k2') + F.disc(X(0), Y(0), 7, 'dark') + F.seg(X(0) - 5, Y(0) - 5, X(0) + 5, Y(0) + 5, 'k') + F.seg(X(0) - 5, Y(0) + 5, X(0) + 5, Y(0) - 5, 'k') +
            F.seg(L, ay, ax, ay, 'kd dash') + F.seg(ax, T, ax, ay, 'kd dash') + F.disc(ax, ay, 4, 'fa') + F.disc(L, T, 4, 'fa') +
            F.text(L, T - 10, 'first voxel', 'b') + F.text(Math.min(ax, w - 40), T - 10, 'column ' + i, 'dim', 'middle') + F.text(L + 5, ay - 7, 'row ' + j, 'dim') +
            F.text(X(244), Y(0) + 20 * k, 'x, left', 'b', 'end') + F.text(X(0) + 10, Y(215), 'y, back', 'b') + F.text(X(0) - 12, Y(0) + 5, 'z, head', 'b', 'end') };
        },
        words: 'Each voxel is ' + F.n(d, 3, 'mm') + ' wide, and the centre of the first one is at x = ' + F.n(x0, 1, 'mm') + ' and y = ' + F.n(x0, 1, 'mm') + '. The marked voxel in column ' + F.n(i, 0) + ' and row ' + F.n(j, 0) + ' is at x = ' + F.n(x, 1, 'mm') + ', on the left side of the patient, and y = ' + F.n(y, 1, 'mm') + ', towards the front.',
      };
    },
  });

  // The same error in millimetres, small and large structures
  BL.figure({
    lesson: 'ai', section: 'Training, validation and measuring performance', after: 2, lab: null,
    caption: 'Dice coefficient of a sphere and the same sphere moved by 2 mm or by 5 mm, against its diameter. The error in millimetres is the same all along each line, but a small structure gets a much lower coefficient.',
    draw: F => {
      const D = (dia, s) => { const r = dia / 2; return 1 - 3 * s / (4 * r) + s * s * s / (16 * r * r * r); }, a = F.curve(x => D(x, 2), 2, 100, 196), b = F.curve(x => D(x, 5), 5, 100, 190);
      return {
        chart: { x: { label: 'Diameter of the structure', unit: 'mm', min: 0, max: 100 }, y: { label: 'Dice coefficient', unit: '', min: 0, max: 1 }, series: [{ name: '2 mm shift', pts: a }, { name: '5 mm shift', pts: b }], rings: [{ s: 1, x: 10, text: '10 mm', value: f(F.at(b, 10), 2) }] },
        words: 'A shift of 5 mm gives a Dice coefficient of ' + F.n(F.at(b, 80), 2) + ' for a structure of 80 mm and ' + F.n(F.at(b, 10), 2) + ' for one of 10 mm. With 2 mm the values are ' + F.n(F.at(a, 80), 2) + ' and ' + F.n(F.at(a, 10), 2) + '. So one limit on the coefficient does not suit all organs.',
      };
    },
  });
})();
