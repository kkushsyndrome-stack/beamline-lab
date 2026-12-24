/* Beamline Lab: figures of the lessons on beams and dosimetry (src/mods/figures.js says how a figure is made). Every curve and every
   number is computed by the program's own models, or by a formula the lesson states, when the lesson opens. */
(function () {
  'use strict';
  const BL = window.BL, fmt = BL.fmt;
  if (!BL.figure) return;      // a test page without the plug-in files
  const B = () => BL.beams, V = () => BL.beamview, E = () => BL.B, mat = k => E().MATS.find(m => m.key === k);
  const fig = (lesson, section, after, lab, caption, draw) => BL.figure({ lesson: lesson, section: section, after: after, lab: lab, caption: caption, draw: draw });
  const logs = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a * Math.pow(b / a, i / n));
  const upTo = (pts, x) => pts.filter(p => p[0] <= x + 1e-9);
  const PCT = max => ({ label: 'Dose (% of maximum)', unit: '%', min: 0, max: max || 105 });
  const cm = max => ({ label: 'Depth', unit: 'cm', min: 0, max: max });

  // ================================================================ photons
  fig('photons', 'Which interaction dominates, and how much energy is transferred', 1, 'data',
    'Mass attenuation coefficients of water and of lead, split by process, against photon energy. The shaded part is where Compton scattering is the largest. Rayleigh scattering is left out.',
    F => {
      const split = (key, title) => {
        const m = mat(key), es = logs(0.01, 20, 220).concat(key === 'lead' ? [0.0879, 0.0881] : []).sort((a, b) => a - b), pe = [], co = [], pp = [];
        for (const e of es) {
          const t = m.muRho(e), c = m.pCx(e), p = m.pPx(e);
          pe.push([e, Math.max(1e-6, t * (1 - c - p - m.pRx(e)))]); co.push([e, t * c]); if (e > 1.022) pp.push([e, Math.max(1e-6, t * p)]);
        }
        const less = (a, b, from) => { for (const q of a) if (q[0] > from && q[1] < F.at(b, q[0])) return q[0]; return 20; };
        const x0 = less(pe, co, 0.01), x1 = less(co, pp, 1.1);
        return { x0: x0, x1: x1, spec: { label: title, x: { label: 'Photon energy', unit: 'MeV', min: 0.01, max: 20, log: true }, y: { label: 'Coefficient (cm²/g)', unit: 'cm²/g', min: 0.003, max: 200, log: true },
          series: [{ name: 'Photoelectric', pts: pe.filter(p => p[1] > 0.003) }, { name: 'Compton', pts: co }, { name: 'Pair', pts: pp.filter(p => p[1] > 0.003) }], zones: [{ x0: x0, x1: x1 }] } };
      };
      const w = split('water', 'Water'), l = split('lead', 'Lead');
      return { chart: [w.spec, l.spec], words: 'In water Compton scattering is the largest from ' + F.n(w.x0 * 1000, 0, 'keV') + ' to beyond 20 MeV. In lead it is the largest only from ' + F.n(l.x0, 2, 'MeV') + ' to ' + F.n(l.x1, 1, 'MeV') + '. The step in the lead curve at ' + F.n(88, 0, 'keV') + ' is the K edge.' };
    });

  fig('photons', 'Compton scattering', 2, 'bench-scatter-angle',
    'Energy of a photon after one Compton scatter, against the angle through which it is turned, for incoming photons of 0.1, 1 and 10 MeV. What goes straight back is soft, whatever came in.',
    F => {
      const out = e0 => F.curve(a => e0 / (1 + e0 / E().ME * (1 - Math.cos(a * Math.PI / 180))), 0, 180, 120), a = out(0.1), b = out(1), c = out(10);
      return {
        chart: { x: { label: 'Scattering angle', unit: '°', min: 0, max: 180 }, y: { label: 'Energy after the scatter (MeV)', unit: 'MeV', min: 0.05, max: 12, log: true }, series: [{ name: '0.1 MeV in', pts: a }, { name: '1 MeV in', pts: b }, { name: '10 MeV in', pts: c }],
          levels: [{ y: E().ME / 2, label: 'the limit straight back' }], rings: [{ s: 2, x: 90, text: '10 MeV, at 90°', value: fmt.fix(F.at(c, 90), 2) + ' MeV' }] },
        words: 'Turned by 90°, a 10 MeV photon keeps ' + F.n(F.at(c, 90), 2, 'MeV') + ' and a 1 MeV photon ' + F.n(F.at(b, 90), 2, 'MeV') + '. Straight back they keep ' + F.n(F.at(c, 180), 3, 'MeV') + ' and ' + F.n(F.at(b, 180), 3, 'MeV') + ', both below the limit of ' + F.n(E().ME / 2, 3, 'MeV') + '. A 0.1 MeV photon keeps most of its energy at every angle: ' + F.n(F.at(a, 180), 3, 'MeV') + ' straight back.',
      };
    });

  // ================================================================ atomic and nuclear physics
  fig('atomnuc', 'Parent–daughter chains and equilibrium', 2, 'hpdose-motc',
    'Activity of a parent and of its daughter, starting with the pure parent. Tc-99m (fed by 87.6% of the Mo-99 decays) ends up falling together with its parent. Sr-90 hardly decays in this time, and Y-90 climbs to the same activity.',
    F => {
      const H = BL.hpdose, h = H.halfSec, run = (p, d, br, unit, max) => { const t = Array.from({ length: 81 }, (_, i) => max * i / 80), s = H.chainSeries([h(p), h(d)], [br], [100, 0], t.map(x => x * unit)); return [0, 1].map(k => s.A.map((a, i) => [t[i], a[k]])); };
      const m = run('Mo-99', 'Tc-99m', 0.876, 3600, 120), s = run('Sr-90', 'Y-90', 1, 86400, 24), pk = F.peak(m[1]), T = h('Y-90') / 86400;
      const y = { label: 'Activity (% of the parent at the start)', unit: '%', min: 0, max: 110 };
      return {
        chart: [{ label: 'Transient: Mo-99 and Tc-99m', x: { label: 'Time', unit: 'h', min: 0, max: 120 }, y: y, series: [{ name: 'Mo-99', pts: m[0] }, { name: 'Tc-99m', pts: m[1] }], rings: [{ s: 1, x: pk[0], text: 'peak', value: fmt.fix(pk[0], 0) + ' h' }] },
          { label: 'Secular: Sr-90 and Y-90', x: { label: 'Time', unit: 'd', min: 0, max: 24 }, y: y, series: [{ name: 'Sr-90', pts: s[0] }, { name: 'Y-90', pts: s[1] }], rings: [{ s: 1, x: T, text: 'half', value: fmt.fix(T, 1) + ' d' }] }],
        words: 'Tc-99m peaks after ' + F.n(pk[0], 0, 'h') + '. At 120 h it is at ' + F.n(F.at(m[1], 120), 0, '%') + ' and Mo-99 at ' + F.n(F.at(m[0], 120), 0, '%') + '. It stays below because only 87.6% of the decays feed it; if all did, it would meet Mo-99 at its peak and then lie above it. Y-90 reaches half of its final activity after one of its own half-lives, ' + F.n(T, 1, 'd') + '.',
      };
    });

  // ================================================================ quantities
  fig('quantities', 'Charged-particle equilibrium and the build-up region', 3, 'bench-kerma',
    'Collision kerma and dose in water for 5 MeV photons, in a simple model without scatter: the electrons give up their energy downstream, on average at half the range of the mean electron. The dose is largest where the two curves cross.',
    F => {
      const w = mat('water'), e = 5, mu = w.muRho(e) * w.rho, T = e * w.muEn(e) / w.muRho(e), x = E().tab(w.range, T) / 2, me = 1 / x;
      const k = F.curve(z => 100 * Math.exp(-mu * z), 0, 12, 160), d = F.curve(z => 100 * me / (me - mu) * (Math.exp(-mu * z) - Math.exp(-me * z)), 0, 12, 160), p = F.peak(d);
      return {
        chart: { x: cm(12), y: { label: 'Per cent of the kerma at the surface', unit: '%', min: 0, max: 110 }, series: [{ name: 'Collision kerma', pts: k }, { name: 'Dose', pts: d }], zones: [{ x0: 0, x1: p[0], label: 'build-up' }], rings: [{ s: 1, x: p[0], text: 'dose = kerma', value: fmt.fix(p[0], 1) + ' cm' }], tags: false },
        words: 'The electrons carry their energy ' + F.n(x, 2, 'cm') + ' forward on average. The dose starts at zero and meets the kerma at ' + F.n(p[0], 1, 'cm') + '. Beyond the crossing the upper, dashed curve is the dose: at 10 cm the ratio of dose to kerma is ' + F.n(F.at(d, 10) / F.at(k, 10), 3) + '.',
      };
    });

  // ================================================================ charged particles and neutrons
  fig('particleint', 'Stopping power, critical energy and radiation yield', 4, 'data',
    'Mass stopping power of water and of lead for electrons, in its two parts. In water nearly all the energy goes into collisions. In lead the radiative part catches up inside the therapy range.',
    F => {
      const es = logs(1, 20, 140), part = (key, title) => {
        const m = mat(key), c = es.map(e => [e, E().tab(m.sColE, e)]), r = es.map(e => [e, E().tab(m.sRad, e)]);
        return { c: c, r: r, spec: { label: title, x: { label: 'Electron energy', unit: 'MeV', min: 1, max: 20, log: true }, y: { label: 'Stopping power (MeV cm²/g)', unit: 'MeV cm²/g', min: 0, max: 2.8 }, series: [{ name: 'Collision', pts: c }, { name: 'Radiative', pts: r }] } };
      };
      const w = part('water', 'Water'), l = part('lead', 'Lead'), share = p => 100 * F.at(p.r, 10) / (F.at(p.r, 10) + F.at(p.c, 10));
      l.spec.rings = [{ s: 1, x: 10, text: '10 MeV', value: fmt.fix(F.at(l.r, 10), 2) }];
      return { chart: [w.spec, l.spec], words: 'At 10 MeV the collision part in water is ' + F.n(F.at(w.c, 10), 2, 'MeV cm²/g') + ', the rule of 2 MeV per cm. The radiative share there is ' + F.n(share(w), 0, '%') + ' in water and ' + F.n(share(l), 0, '%') + ' in lead, where the two parts are nearly equal: ' + F.n(F.at(l.c, 10), 2) + ' and ' + F.n(F.at(l.r, 10), 2, 'MeV cm²/g') + '.' };
    });

  fig('particleint', 'Heavy charged particles: protons and ions', 4, 'bench-bragg',
    'Depth dose in water of 150 MeV protons (broad beam, energy spread 1%), 12 MeV electrons and 6 MV photons (both 10 × 10 cm, SSD 100 cm), each 100% at its maximum. How low the protons start depends on their energy spread. The first millimetre of the photon curve is left out.',
    F => {
      const zs = F.curve(z => z, 0, 20, 200).map(p => p[0]), d = BL.particles.braggAnalytic(zs, 150, 1.5), top = Math.max.apply(null, d), p = zs.map((z, i) => [z, 100 * d[i] / top]), get = (id, z0) => F.curve(z => B().get(id).pdd(z, 10, 100), z0, 20, 200), e = get('e12', 0), x = get('x6', 0.1), k = F.peak(p), end = F.cross(p, 1, k[0]);
      return {
        chart: { x: cm(20), y: PCT(), series: [{ name: 'Protons', pts: p }, { name: 'Electrons', pts: e }, { name: 'Photons', pts: x }], rings: [{ s: 0, x: k[0], text: 'peak', value: fmt.fix(k[0], 1) + ' cm' }] },
        words: 'The protons peak at ' + F.n(k[0], 1, 'cm') + ' and have fallen below 1% at ' + F.n(end, 1, 'cm') + '. At 10 cm, on the way to the peak, they are at ' + F.n(F.at(p, 10), 0, '%') + ' and the photons at ' + F.n(F.at(x, 10), 0, '%') + '. At 18 cm the photons still give ' + F.n(F.at(x, 18), 0, '%') + '. The electrons stopped at about 6 cm and leave a tail of ' + F.n(F.at(e, 9), 0, '%') + '.',
      };
    });

  // ================================================================ photon beams
  fig('photonbeams', 'Depth dose: build-up, maximum and fall-off', 1, 'tank-pdd6',
    'Per cent depth dose of two photon beams, 10 × 10 cm fields at an SSD of 100 cm. The higher energy peaks deeper and falls more slowly. In the first few millimetres the models read higher than a real beam.',
    F => {
      const c = id => upTo(V().pdd(B().get(id), 10, 100), 30), a = c('x6'), b = c('x10'), p = F.peak(a), q = F.peak(b);
      return {
        chart: { x: cm(30), y: PCT(), series: [{ name: '6 MV', pts: a }, { name: '10 MV', pts: b }], rings: [{ s: 0, x: 10, text: '6 MV at 10 cm', value: fmt.fix(F.at(a, 10), 1) + '%' }] },
        words: '6 MV peaks at ' + F.n(p[0], 1, 'cm') + ' and is at ' + F.n(F.at(a, 10), 1, '%') + ' at 10 cm and ' + F.n(F.at(a, 20), 1, '%') + ' at 20 cm. 10 MV peaks at ' + F.n(q[0], 1, 'cm') + ' and is at ' + F.n(F.at(b, 10), 1, '%') + ' at 10 cm and ' + F.n(F.at(b, 20), 1, '%') + ' at 20 cm.',
      };
    });

  fig('photonbeams', 'TAR, TPR, TMR and SMR', 3, 'mu-databook',
    'Depth dose at an SSD of 100 cm and tissue-maximum ratio of the same 6 MV beam, both for 10 × 10 cm (at the surface for the depth dose, at the point for the ratio). Both start at the depth of the maximum. The gap between them is mostly the inverse-square law.',
    F => {
      const m = B().get('x6'), dm = m.dmax(10), a = upTo(V().pdd(m, 10, 100), 30).filter(p => p[0] >= dm), t = F.curve(d => 100 * m.tpr(d, 10) / m.tpr(dm, 10), dm, 30, 140), inv = 100 * Math.pow((100 + dm) / 120, 2);
      return {
        chart: { x: cm(30), y: { label: 'Per cent of the value at the maximum', unit: '%', min: 0, max: 105 }, series: [{ name: 'PDD', pts: a }, { name: 'TMR', pts: t }], rings: [{ s: 1, x: 20, text: 'TMR at 20 cm', value: fmt.fix(F.at(t, 20), 1) + '%' }] },
        words: 'At 20 cm the depth dose is ' + F.n(F.at(a, 20), 1, '%') + ' and the TMR is ' + F.n(F.at(t, 20) / 100, 3) + '. From the maximum to 20 cm, distance alone brings the dose down to ' + F.n(inv, 0, '%') + '. The TMR leaves that out, since its point stays at one distance from the source.',
      };
    });

  fig('photonbeams', 'Profiles: flatness, symmetry, penumbra and FFF', 4, 'beams-fff',
    'Dose across a 30 × 30 cm field of a 6 MV beam with and without the flattening filter, at 10 cm depth in water, SSD 100 cm. Each curve is 100% on its own axis, so the higher dose rate without the filter does not show.',
    F => {
      const c = id => { const m = B().get(id), h = F.curve(x => 100 * m.oar(x, 10, 30, 100, 'x'), 0, 20, 100); return h.slice(1).reverse().map(p => [-p[0], p[1]]).concat(h); }, a = c('x6'), b = c('x6fff');
      return {
        chart: { x: { label: 'Distance from the axis', unit: 'cm', min: -20, max: 20 }, y: { label: 'Dose (% of the axis)', unit: '%', min: 0, max: 110 }, series: [{ name: 'With filter', pts: a }, { name: 'No filter', pts: b }], rings: [{ s: 1, x: 12, text: 'no filter', value: fmt.fix(F.at(b, 12), 0) + '%' }] },
        words: 'At 12 cm from the axis the flattened beam is at ' + F.n(F.at(a, 12), 0, '%') + ' of its axis and the beam without a filter at ' + F.n(F.at(b, 12), 0, '%') + '. Both edges stand at the same place.',
      };
    });

  fig('photonbeams', 'Output factors: collimator, phantom and total scatter', 2, 'beams-output',
    'Output factors of a 6 MV beam model at the depth of the maximum, SSD 100 cm, against the side of a square field. All are 1 at 10 × 10 cm. The total S<sub>cp</sub> is the product of the part from the head, S<sub>c</sub>, and the part from the phantom, S<sub>p</sub>.',
    F => {
      const m = B().get('x6'), c = F.curve(s => m.sc(s), 4, 40, 108), p = F.curve(s => m.sp(s), 4, 40, 108), t = F.curve(s => m.scp(s), 4, 40, 108), v = (q, s) => F.n(F.at(q, s), 3);
      return {
        chart: { x: { label: 'Side of the field', unit: 'cm', min: 0, max: 40 }, y: { label: 'Factor (10 × 10 cm = 1)', unit: '', min: 0.9, max: 1.12 }, series: [{ name: 'Sc', pts: c }, { name: 'Sp', pts: p }, { name: 'Scp', pts: t }], levels: [{ y: 1, label: '' }], rings: [{ s: 2, x: 20, text: '20 × 20', value: fmt.fix(F.at(t, 20), 3) }] },
        words: 'From 4 × 4 to 40 × 40 cm S<sub>c</sub> rises from ' + v(c, 4) + ' to ' + v(c, 40) + ' and S<sub>p</sub> from ' + v(p, 4) + ' to ' + v(p, 40) + '. Their product S<sub>cp</sub> rises from ' + v(t, 4) + ' to ' + v(t, 40) + '. In this beam most of the change comes from the head.',
      };
    });

  // ================================================================ electron beams
  fig('electronbeams', 'The depth-dose curve and its parameters', 3, 'tank-electrons',
    'Depth dose of a 12 MeV electron beam, 10 × 10 cm applicator, SSD 100 cm. The practical range R<sub>p</sub> is where the tangent to the steepest part meets the low tail of bremsstrahlung.',
    F => {
      const a = upTo(V().pdd(B().get('e12'), 10, 100), 9), m = F.peak(a), r90 = F.cross(a, 90, m[0]), r50 = F.cross(a, 50, m[0]);
      let s = 0, i0 = 1; for (let i = 1; i < a.length; i++) { const g = (a[i - 1][1] - a[i][1]) / (a[i][0] - a[i - 1][0]); if (g > s && a[i][1] < 80 && a[i][1] > 20) { s = g; i0 = i; } }
      const xm = (a[i0][0] + a[i0 - 1][0]) / 2, ym = (a[i0][1] + a[i0 - 1][1]) / 2, tail = F.at(a, 8), rp = xm + (ym - tail) / s, tan = F.curve(x => ym - s * (x - xm), xm - (100 - ym) / s, xm + ym / s, 60);
      return {
        chart: { x: cm(9), y: PCT(), series: [{ name: '12 MeV', pts: a }, { name: 'Tangent', pts: tan }], rings: [{ s: 0, x: r90, text: 'R90', value: fmt.fix(r90, 1) + ' cm' }, { s: 0, x: r50, text: 'R50', value: fmt.fix(r50, 1) + ' cm' }, { s: 1, x: rp, text: 'Rp', value: fmt.fix(rp, 1) + ' cm' }] },
        words: 'The surface is at ' + F.n(a[0][1], 0, '%') + ' and the maximum at ' + F.n(m[0], 1, 'cm') + '. The dose is still 90% at ' + F.n(r90, 1, 'cm') + ', 50% at ' + F.n(r50, 1, 'cm') + ', and the practical range is ' + F.n(rp, 1, 'cm') + '. The tail beyond it is ' + F.n(tail, 1, '%') + '.',
      };
    });

  fig('electronbeams', 'Specifying the energy', 2, 'beams-electrons',
    'Depth doses of three electron beams, 10 × 10 cm applicator, SSD 100 cm, without their low tails. The depth where a curve crosses 50% is its R<sub>50</sub>. More energy moves the fall deeper and makes it less steep, and the surface dose goes up.',
    F => {
      const all = ['e6', 'e12', 'e16'].map(id => F.curve(z => B().get(id).pdd(z, 10, 100), 0, 9, 200)), r = all.map(p => F.cross(p, 50, F.peak(p)[0])), c = all.map((p, i) => upTo(p, 1.28 * r[i])), list = (f, n, u) => F.n(f(0), n) + ', ' + F.n(f(1), n) + ' and ' + F.n(f(2), n, u);
      return {
        chart: { x: cm(9), y: PCT(), series: ['6 MeV', '12 MeV', '16 MeV'].map((n, i) => ({ name: n, pts: c[i] })), levels: [{ y: 50, label: '50%' }] },
        words: 'R<sub>50</sub> is ' + list(i => r[i], 1, 'cm') + ' for 6, 12 and 16 MeV. The mean energy at the surface, 2.33 times R<sub>50</sub>, is ' + list(i => 2.33 * r[i], 1, 'MeV') + ', a little below the name of the beam. The surface dose goes from ' + F.n(c[0][0][1], 0, '%') + ' to ' + F.n(c[2][0][1], 0, '%') + '.',
      };
    });

  // ================================================================ beam data
  fig('beamdata', 'Validation: independent tests and criteria', 2, 'tank-prof6',
    'The edge of a 10 × 10 cm 6 MV field at 10 cm depth, SSD 100 cm (a beam model of this program), and the same profile moved by 1 mm. The same small shift is nothing on the plateau and a large dose difference in the penumbra.',
    F => {
      const m = B().get('x6'), h = F.curve(x => 100 * m.oar(x, 10, 10, 100, 'x'), 1.8, 8.6, 170), f = x => F.at(h, x), g = F.curve(f, 2, 8.5, 160), s = F.curve(x => f(x - 0.1), 2, 8.5, 160), d = g.map((p, i) => [p[0], s[i][1] - p[1]]), k = F.peak(d);
      const x = { label: 'Distance from the axis', unit: 'cm', min: 2, max: 8.5 };
      return {
        chart: [{ label: 'The two profiles', x: x, y: { label: 'Dose (% of the axis)', unit: '%', min: 0, max: 110 }, series: [{ name: 'Model', pts: g }, { name: 'Moved 1 mm', pts: s }] },
          { label: 'Their difference', x: x, y: { label: 'Difference (% of the axis)', unit: '%', min: 0, max: 15 }, series: [{ name: 'Difference', pts: d }], levels: [{ y: 2, label: '2%' }], rings: [{ s: 0, x: k[0], text: 'largest', value: fmt.fix(k[1], 1) + '%' }] }],
        words: 'At 3 cm from the axis the difference is ' + F.n(Math.abs(F.at(d, 3)), 2, '%') + '. At the edge, ' + F.n(k[0], 1, 'cm') + ' from the axis, it is ' + F.n(k[1], 1, '%') + '. A limit of 2% on dose would fail there, although the field is only 1 mm out of place.',
      };
    });

  // ================================================================ ionisation chambers
  fig('ionchambers', 'Recombination and the two-voltage method', 2, 'detectors-jaffe',
    'A Farmer-type chamber in a pulsed beam at two values of dose per pulse. The charge it collects against the voltage, and 1/charge against 1/voltage: a Jaffé plot, whose straight lines meet at 1, the full charge. There 100 V stands at 10 per kV.',
    F => {
      const D = BL.detectors, ch = D.CHAMBERS.farmer, f = (dpp, v) => D.efficiency(ch, { kind: 'pulsed', dpp: dpp }, v).f, lo = 0.28e-3, hi = 4 * lo, sat = d => F.curve(v => 100 * f(d, v), 20, 400, 120);
      const jaf = d => { const v = [100, 150, 200, 300], q = D.jaffeFit(v, v.map(u => f(d, u)), 1); return F.curve(x => q.intercept + q.slope * x / 1000, 0, 12, 60); };
      const a = sat(lo), b = sat(hi), ja = jaf(lo), jb = jaf(hi), pion = d => 1 / f(d, 300);
      return {
        chart: [{ label: 'Charge collected', x: { label: 'Voltage', unit: 'V', min: 0, max: 400 }, y: { label: 'Charge (% of all)', unit: '%', min: 80, max: 101 }, series: [{ name: '0.28 mGy', pts: a.filter(p => p[1] >= 80) }, { name: '1.1 mGy', pts: b.filter(p => p[1] >= 80) }], rings: [{ s: 1, x: 300, text: '300 V', value: fmt.fix(F.at(b, 300), 1) + '%' }] },
          { label: 'Jaffé plot', x: { label: '1 / voltage', unit: '/kV', min: 0, max: 12 }, y: { label: '1 / charge (full charge = 1)', unit: '', min: 0.99, max: 1.07 }, series: [{ name: '0.28 mGy', pts: ja }, { name: '1.1 mGy', pts: jb }] }],
        words: 'At 300 V and 0.28 mGy a pulse the chamber collects ' + F.n(F.at(a, 300), 1, '%') + ' of the charge. With four times the dose per pulse it collects ' + F.n(F.at(b, 300), 1, '%') + ', so the correction grows from ' + F.n(pion(lo), 4) + ' to ' + F.n(pion(hi), 4) + '. A higher voltage brings both nearer to 100%.',
      };
    });

  // ================================================================ other detectors
  fig('detectors', 'Silicon diodes', 2, null,
    'Mass energy-absorption coefficient of three materials relative to water, against photon energy, set to 1.00 at 1.25 MeV. A detector responds like this where the electrons stop inside it. Aluminium (<i>Z</i> = 13) stands in for silicon (<i>Z</i> = 14).',
    F => {
      const D = BL.detectors, es = [0.02, 0.03, 0.04, 0.05, 0.06, 0.08, 0.1, 0.15, 0.2, 0.3, 0.5, 0.8, 1.25, 2, 3, 5, 8, 10], r = k => { const g = B().pchip(es.map(Math.log), es.map(e => D.muEnRatio(k, e) / D.muEnRatio(k, 1.25)), 1e9); return logs(0.02, 1.25, 140).map(e => [e, g(Math.log(e))]); }, al = r('aluminium'), air = r('air'), pl = r('plastic'), p = F.peak(al);
      return {
        chart: { x: { label: 'Photon energy', unit: 'MeV', min: 0.02, max: 1.25, log: true }, y: { label: 'Ratio to water (1.25 MeV = 1)', unit: '', min: 0, max: 7 }, series: [{ name: 'Aluminium', pts: al }, { name: 'Air', pts: air }, { name: 'Plastic', pts: pl }], rings: [{ s: 0, x: 0.1, text: '0.1 MeV', value: '× ' + fmt.fix(F.at(al, 0.1), 1) }], tags: false },
        words: 'Aluminium over-responds by up to ' + F.n(p[1], 1) + ' times near ' + F.n(p[0] * 1000, 0, 'keV') + ', and ' + F.n(F.at(al, 0.1), 1) + ' times at 100 keV. Towards 1 MeV all three come together. Air stays between ' + F.n(Math.min.apply(null, air.map(q => q[1])), 2) + ' and ' + F.n(Math.max.apply(null, air.map(q => q[1])), 2) + '. Plastic falls to ' + F.n(F.at(pl, 0.02), 2) + ' at 20 keV.',
      };
    });

  // ================================================================ reference dosimetry
  fig('refdosimetry', 'Beam quality and reference conditions for megavoltage photons', 4, 'dosimetry-photon398',
    'The beam quality factor <i>k</i><sub>Q</sub> of one Farmer-type chamber, as TRS-398 (2000) tabulates it against TPR<sub>20,10</sub>. The rings are the 6 MV and 18 MV beam models of this program, 10 × 10 cm.',
    F => {
      const k = F.curve(t => BL.dosimetry.kqTRS(t).v, 0.55, 0.82, 135), q = id => { const m = B().get(id); return m.tpr(20, 10) / m.tpr(10, 10); }, a = q('x6'), b = q('x18');
      return {
        chart: { x: { label: 'TPR20,10', unit: '', min: 0.55, max: 0.82 }, y: { label: 'kQ', unit: '', min: 0.95, max: 1.01 }, series: [{ name: 'kQ', pts: k }], levels: [{ y: 1, label: 'cobalt-60' }], rings: [{ s: 0, x: a, text: '6 MV', value: fmt.fix(F.at(k, a), 3) }, { s: 0, x: b, text: '18 MV', value: fmt.fix(F.at(k, b), 3) }] },
        words: 'The 6 MV beam has a TPR<sub>20,10</sub> of ' + F.n(a, 3) + ' and a <i>k</i><sub>Q</sub> of ' + F.n(F.at(k, a), 3) + '. The 18 MV beam has ' + F.n(b, 3) + ' and ' + F.n(F.at(k, b), 3) + '. The curve gets steeper towards high energy, so there an error in the beam quality costs more.',
      };
    });

  // ================================================================ relative dosimetry
  fig('reldosimetry', 'Electrons, ionisation and dose', 2, 'tank-electrons',
    'A 12 MeV electron beam in water, 10 × 10 cm, SSD 100 cm. The water-to-air stopping-power ratio rises as the electrons slow down. The ionisation curve of a chamber therefore falls off a little too early, shown here for the steep part only.',
    F => {
      const q = B().get('e12'), sw = z => BL.tank.swAir(q.quality, z), a = V().pdd(q, 10, 100).filter(p => p[0] <= 6.6), i0 = a.map(p => [p[0], p[1] / sw(p[0])]), top = F.peak(i0)[1], ion = i0.map(p => [p[0], 100 * p[1] / top]), s = F.curve(sw, 0, 5.8, 100);
      const m = F.peak(a)[0], r = F.cross(a, 50, m), i = F.cross(ion, 50, m), near = pts => F.curve(x => F.at(pts, x), 3.5, 6, 100), nd = near(a), ni = near(ion);
      return {
        chart: [{ label: 'Stopping-power ratio', x: cm(6), y: { label: 'Water to air', unit: '', min: 0.95, max: 1.15 }, series: [{ name: 'Ratio', pts: s }] },
          { label: 'Dose and ionisation', x: { label: 'Depth', unit: 'cm', min: 3.5, max: 6 }, y: PCT(), series: [{ name: 'Dose', pts: nd }, { name: 'Ionisation', pts: ni }], levels: [{ y: 50, label: '50%' }] }],
        words: 'The ratio goes from ' + F.n(sw(0), 2) + ' at the surface to ' + F.n(sw(r), 2) + ' at R<sub>50</sub>. The ionisation falls to half at ' + F.n(i, 2, 'cm') + ', the dose at ' + F.n(r, 2, 'cm') + '. Without the conversion R<sub>50</sub> comes out ' + F.n(10 * (r - i), 1, 'mm') + ' too shallow.',
      };
    });

  // ================================================================ small fields
  const smallF = (w, src, kern) => BL.small.fieldOf(BL.small.KERNELS[kern || 'mv6'], w, src, 40);
  fig('smallfields', 'Source occlusion and field size', 1, 'small-occlusion',
    'Kerma and dose on the axis of square 6 MV fields at 10 cm depth, relative to 10 × 10 cm, without the scatter from the head. Kerma falls as scatter is lost, and dose falls further as electrons leave the narrow field. In the smallest fields the collimator also hides part of a 2 mm source.',
    F => {
      const S = BL.small, D = (w, s) => 100 * S.dose(smallF(w, s), 0, 0) / S.dose(smallF(10, s), 0, 0), k = F.curve(w => 100 * S.kerma(smallF(w, 0)) / S.kerma(smallF(10, 0)), 0.3, 3, 108), p = F.curve(w => D(w, 0), 0.3, 3, 108), q = F.curve(w => D(w, 0.2), 0.3, 3, 108);
      return {
        chart: { x: { label: 'Side of the field', unit: 'cm', min: 0, max: 3 }, y: { label: 'Per cent of the 10 × 10 cm field', unit: '%', min: 0, max: 105 }, series: [{ name: 'Kerma', pts: k }, { name: 'Dose, point source', pts: p }, { name: 'Dose, 2 mm source', pts: q }], rings: [{ s: 2, x: 1, text: 'at 1 cm', value: fmt.fix(F.at(q, 1), 0) + '%' }], tags: false },
        words: 'The two lower curves are dose, for a point source and for a 2 mm source. At 3 cm kerma and dose agree: ' + F.n(F.at(k, 3), 0, '%') + ' and ' + F.n(F.at(q, 3), 0, '%') + '. At 1 cm the kerma is at ' + F.n(F.at(k, 1), 0, '%') + ' and the dose at ' + F.n(F.at(q, 1), 0, '%') + '. At 0.5 cm the 2 mm source counts too: the dose falls from ' + F.n(F.at(p, 0.5), 0, '%') + ' to ' + F.n(F.at(q, 0.5), 0, '%') + '.',
      };
    });

  fig('smallfields', 'Detector effects', 1, 'small-averaging',
    'Profile of a 1 × 1 cm 6 MV field at 10 cm depth, and what a chamber with a cavity of 6.5 × 5.5 mm records as it crosses the field. The shaded part is the width of the cavity. Only the averaging over the cavity is shown.',
    F => {
      const S = BL.small, f = smallF(1, 0.2), d = S.detectors.find(x => x.id === 'ic125'), c = S.dose(f, 0, 0), t = F.curve(x => 100 * S.dose(f, x, 0) / c, -1.5, 1.5, 150), m = F.curve(x => 100 * S.detMean(d, f, x, 0) / c, -1.5, 1.5, 150), top = F.at(m, 0), pen = (p, pk) => 10 * (F.cross(p, 0.2 * pk, 0) - F.cross(p, 0.8 * pk, 0));
      return {
        chart: { x: { label: 'Distance from the axis', unit: 'cm', min: -1.5, max: 1.5 }, y: { label: 'Dose (% of the true centre)', unit: '%', min: 0, max: 105 }, series: [{ name: 'True dose', pts: t }, { name: 'Chamber', pts: m }], zones: [{ x0: -d.lx / 2, x1: d.lx / 2 }], rings: [{ s: 1, x: 0, text: 'reads', value: fmt.fix(top, 0) + '%' }] },
        words: 'In the centre the chamber reads ' + F.n(top, 0, '%') + ' of the true dose. The fall from 80% to 20% of the centre is ' + F.n(pen(t, 100), 1, 'mm') + ' wide in truth and ' + F.n(pen(m, top), 1, 'mm') + ' wide in the scan. The peak is too low and the edges are too soft.',
      };
    });

  // ================================================================ in-vivo dosimetry
  fig('invivo', 'Uncertainty', 2, null,
    'How the deviations of many measurements spread when the standard uncertainty is 2.5% (a normal distribution), for a technique that is right and for one that is 2% low. The action level is ±5%.',
    F => {
      const s = 2.5, g = m => F.curve(x => 100 / (s * Math.sqrt(2 * Math.PI)) * Math.exp(-(x - m) * (x - m) / (2 * s * s)), -12, 12, 160), Q = x => 0.5 * (1 - BL.erf(x / Math.SQRT2)), out = m => 100 * (Q((5 - m) / s) + Q((5 + m) / s)), a = out(0), b = out(-2);
      return {
        chart: { x: { label: 'Measured minus expected', unit: '%', min: -12, max: 12 }, y: { label: 'Measurements (% in each 1% step)', unit: '%', min: 0, max: 20 }, series: [{ name: 'Right', pts: g(0) }, { name: '2% low', pts: g(-2) }], zones: [{ x0: -12, x1: -5, label: 'investigate' }, { x0: 0, x1: 0 } /* the frame shades every second zone less; this one is empty */, { x0: 5, x1: 12, label: 'investigate' }] },
        words: 'With no error at all, ' + F.n(a, 1, '%') + ' of the measurements fall outside ±5%, one in ' + F.n(100 / a, 0) + '. With a true error of −2% it is ' + F.n(b, 1, '%') + ', nearly all on the low side. One reading does not show such an error; the mean of many does.',
      };
    });

  // ================================================================ kilovoltage units
  fig('kvunits', 'What kV, mA, target and filtration do to the beam', 3, 'kv-spectrum',
    'Photon spectra of a tungsten tube (target angle 30°, 0.8 mm beryllium window) at the same mAs, without the photons below 12 keV. First 60 and 100 kV, both behind 2 mm of aluminium. Then 100 kV with no added filter, with 2 mm of aluminium, and with 0.3 mm of copper added to that.',
    F => {
      const K = BL.kv, spec = (kvp, al, cu) => K.build({ kvp: kvp, be: 0.8, al: al, cu: cu || 0 }).beam, pts = s => { const h = new Float64Array(106); for (let i = 0; i < s.E.length; i++) h[Math.floor(s.E[i])] += s.w[i]; return Array.from(h, (v, i) => [i + 0.5, v]).filter(p => p[0] > 12 && p[0] < s.kvp + 1); };
      const a = spec(60, 2), b = spec(100, 2), c = spec(100, 0), d = spec(100, 2, 0.3), top = F.peak(pts(c))[1], S = s => pts(s).map(p => [p[0], 100 * p[1] / top]), x = { label: 'Photon energy', unit: 'keV', min: 10, max: 105 }, y = { label: 'Photons (% of the highest)', unit: '%', min: 0, max: 105 };
      return {
        chart: [{ label: 'The tube potential', x: x, y: y, series: [{ name: '60 kV', pts: S(a) }, { name: '100 kV', pts: S(b) }] },
          { label: 'The filter, at 100 kV', x: x, y: y, series: [{ name: 'No filter', pts: S(c) }, { name: 'Al', pts: S(b) }, { name: '+ Cu', pts: S(d) }] }],
        words: 'From 60 to 100 kV the mean energy (of the photons above 10 keV) rises from ' + F.n(K.meanEnergy(a), 0, 'keV') + ' to ' + F.n(K.meanEnergy(b), 0, 'keV') + ' and the K lines of tungsten appear near 59 and 67 keV. At 100 kV, 2 mm of aluminium raises the mean energy from ' + F.n(K.meanEnergy(c), 0, 'keV') + ' to ' + F.n(K.meanEnergy(b), 0, 'keV') + ', and 0.3 mm of copper more to ' + F.n(K.meanEnergy(d), 0, 'keV') + '. The heights are approximate; the shapes are what matters here.',
      };
    });

  // ================================================================ kilovoltage dosimetry
  fig('kvdosimetry', 'Beam quality: HVL, homogeneity and how it is measured', 2, 'kv-hvl',
    'Air kerma behind aluminium of growing thickness, in narrow-beam geometry, for a 100 kV beam filtered by 2 mm of aluminium, on a logarithmic scale. The second line is a beam of one energy with the same first half-value layer.',
    F => {
      const K = BL.kv, s = K.build({ kvp: 100, be: 0.8, al: 2 }).beam, h = K.hvl(s, 'aluminium'), a = K.transCurve(s, 'aluminium', 14, 70).map(p => [p[0], 100 * p[1]]), b = F.curve(t => 100 * Math.pow(2, -t / h.hvl1), 0, 14, 70), t2 = h.hvl1 + h.hvl2;
      return {
        chart: { x: { label: 'Aluminium', unit: 'mm', min: 0, max: 14 }, y: { label: 'Air kerma (%)', unit: '%', min: 3, max: 100, log: true }, series: [{ name: '100 kV beam', pts: a }, { name: 'One energy', pts: b }], rings: [{ s: 0, x: h.hvl1, text: 'half', value: fmt.fix(h.hvl1, 1) + ' mm' }, { s: 0, x: t2, text: 'a quarter', value: fmt.fix(t2, 1) + ' mm' }] },
        words: 'The first ' + F.n(h.hvl1, 1, 'mm') + ' of aluminium halve the air kerma. The next halving takes ' + F.n(h.hvl2, 1, 'mm') + ', since many of the soft photons are gone. The ratio of the two, the homogeneity coefficient, is ' + F.n(h.hc, 2) + '.',
      };
    });

  // ================================================================ kilovoltage planning
  fig('kvplanning', 'Choosing the modality', 2, 'kv-depthdose',
    'Dose in the first 4 cm of water: a 100 kV beam (published values of one unit joined by a curve, 5 cm applicator, SSD 15 cm), 6 MeV electrons and 6 MV photons (both 10 × 10 cm, SSD 100 cm). Each curve is 100% at its maximum; the first millimetre of the 6 MV curve is left out.',
    F => {
      const K = BL.kv, ds = [0].concat(K.PUB.depths), f = B().pchip(ds, ds.map(d => Math.log(K.pubPDD(100, d, 5))), 8), k = F.curve(z => Math.exp(f(z)), 0, 4, 100), get = (id, z0) => F.curve(z => B().get(id).pdd(z, 10, 100), z0, 4, 160), e = get('e6', 0), x = get('x6', 0.1);
      return {
        chart: { x: cm(4), y: PCT(), series: [{ name: '100 kV', pts: k }, { name: '6 MeV electrons', pts: e }, { name: '6 MV photons', pts: x }] },
        words: 'At the surface 100 kV gives ' + F.n(k[0][1], 0, '%') + ' and the electrons ' + F.n(e[0][1], 0, '%') + '; the 6 MV beam starts there at less than half of its maximum. At 1 cm the three give ' + F.n(F.at(k, 1), 0, '%') + ', ' + F.n(F.at(e, 1), 0, '%') + ' and ' + F.n(F.at(x, 1), 0, '%') + '. At 3 cm they give ' + F.n(F.at(k, 3), 0, '%') + ', ' + F.n(F.at(e, 3), 0, '%') + ' and ' + F.n(F.at(x, 3), 0, '%') + '.',
      };
    });

  // ================================================================ linac principles
  fig('linacprinciples', 'The electron gun and the accelerating structure', 2, 'accel-bunching',
    'One electron on its way along a 0.6 m travelling-wave guide with a field of 12 MV/m, starting at 25 keV. Its speed is almost that of light after a third of the way. From there on its energy rises and its speed hardly does.',
    F => {
      const o = BL.accel.track({ L: 0.6, keep: 150, phases: [-1.2] }), p = o.parts[0], v = g => 100 * Math.sqrt(1 - 1 / (g * g)), s = p.z.map((z, i) => [100 * z, v(p.g[i])]), t = p.z.map((z, i) => [100 * z, (p.g[i] - 1) * E().ME]), x = { label: 'Distance along the guide', unit: 'cm', min: 0, max: 60 };
      return {
        chart: [{ label: 'Speed', x: x, y: { label: 'Speed (% of light)', unit: '%', min: 0, max: 105 }, series: [{ name: 'Speed', pts: s }], rings: [{ s: 0, x: 20, text: 'at 20 cm', value: fmt.fix(F.at(s, 20), 0) + '%' }] },
          { label: 'Kinetic energy', x: x, y: { label: 'Energy (MeV)', unit: 'MeV', min: 0, max: 7 }, series: [{ name: 'Energy', pts: t }], rings: [{ s: 0, x: 20, text: 'at 20 cm', value: fmt.fix(F.at(t, 20), 1) + ' MeV' }] }],
        words: 'The electron enters at ' + F.n(s[0][1], 0, '%') + ' of the speed of light. At 20 cm it moves at ' + F.n(F.at(s, 20), 0, '%') + ' with ' + F.n(F.at(t, 20), 1, 'MeV') + '. At the end it has ' + F.n(t[t.length - 1][1], 1, 'MeV') + ' and ' + F.n(s[s.length - 1][1], 1, '%') + '. Near 6 cm it rides where the field of the wave is almost zero, so it gains little there; then the wave carries it on.',
      };
    });

  fig('linacprinciples', 'Beam transport and the bending magnet', 2, 'accel-bending',
    'Paths of electrons with the right momentum and with 5% too little or too much, through a 90° magnet and through a 270° system of three magnets (shaded). The inner path has too little momentum. Drawn to scale, bending radius 6 cm in both; the short line at each end is the target.',
    F => {
      const A = BL.accel, rho = 0.06, D = [-0.05, 0.05, 0], far = { b90: rho, b270: 1.9 * rho }, run = kind => D.map(d => A.trace(A.elements(kind, rho, far[kind]), rho, d, 0, 0)), a = run('b90'), b = run('b270'), off = (kind, d) => 1000 * A.exitError(kind, rho, d, 0, 0, far[kind]).dx;
      const s90 = Math.abs(off('b90', 0.05) - off('b90', -0.05)), s270 = Math.max(Math.abs(off('b270', 0.05)), Math.abs(off('b270', -0.05))), mid = 1000 * Math.abs(A.midOffset(rho, 0.05, 0, 0) - A.midOffset(rho, -0.05, 0, 0));
      return {
        svg: (w, k) => {
          // the 90 degree system turns down the page (up = -1), the 270 degree system goes up and over (up = 1); metres to pixels: s
          const lead = 0.045, in2 = 0.1, half = 0.016, xs = b[1].path.map(p => p[0]), right = Math.max.apply(null, xs), high = Math.max.apply(null, b[1].path.map(p => p[1])), W = lead + rho + 0.035 + in2 + right, s = Math.min(1150, (w - 58) / W), slack = (w - 58 - W * s) / 3;
          const top = 48 * k, y2 = top + high * s, y1 = y2 - 2 * rho * s, x1 = 16 + slack + lead * s, x2 = w - 28 - slack - right * s, at = (x, y, up) => p => [x + p[0] * s, y - up * p[1] * s];
          // a magnet: a sector of a ring around the centre of the bend, two bends without a gap between them as one
          const magnets = (kind, P) => {
            let x = 0, y = 0, h = 0, out = ''; const list = [];
            for (const e of A.elements(kind, rho, far[kind])) { const q = list[list.length - 1]; if (e.b && q && q.b) q.b += e.b; else list.push({ b: e.b, d: e.d }); }
            for (const e of list) {
              if (!e.b) { x += e.d * Math.cos(h); y += e.d * Math.sin(h); continue; }
              const cx = x - rho * Math.sin(h), cy = y + rho * Math.cos(h), t = e.b * Math.PI / 180, ring = (r, f) => P([cx + r * Math.sin(h + t * f), cy - r * Math.cos(h + t * f)]), n = Array.from({ length: 25 }, (_, i) => i / 24);
              out += F.poly(n.map(f => ring(rho + half, f)).concat(n.slice().reverse().map(f => ring(rho - half, f))), 'body'); h += t; x = cx + rho * Math.sin(h); y = cy - rho * Math.cos(h);
            }
            return out;
          };
          const P1 = at(x1, y1, -1), P2 = at(x2, y2, 1), cls = ['k1', 'k2', 'k'], line = (r, P, ld) => D.map((d, i) => { const q = P([-ld, 0]); return F.path('M' + q[0].toFixed(1) + ' ' + q[1].toFixed(1) + r[i].path.map(p => { const v = P(p); return 'L' + v[0].toFixed(1) + ' ' + v[1].toFixed(1); }).join(''), cls[i]); }).join('');
          const last = r => r[2].path[r[2].path.length - 1], e = P1(last(a)), g = P2(last(b)), i1 = P1([-lead, 0]), i2 = P2([-in2, 0]);
          // where the slit can stand: in the middle of the large magnet, across the path
          const m = b[2].marks[2], cut = v => P2([m.x - v * Math.sin(m.h), m.y + v * Math.cos(m.h)]), c0 = cut(-0.021), c1 = cut(0.021), c = cut(rho);
          const end = q => F.arrow(q[0], q[1] - 20, q[0], q[1], 'k') + F.seg(q[0] - 22, q[1] + 3, q[0] + 22, q[1] + 3, 'ka');
          return { h: g[1] + 30 * k, body: magnets('b90', P1) + magnets('b270', P2) + line(a, P1, lead) + line(b, P2, in2) + F.arrow(i1[0], i1[1], i1[0] + 20, i1[1], 'k') + F.arrow(i2[0], i2[1], i2[0] + 20, i2[1], 'k') + end(e) + end(g) + F.seg(c0[0], c0[1], c1[0], c1[1], 'ka') +
            F.text(i1[0], 20 * k, '90° magnet', 'b') + F.text(P2([-rho, 0])[0], 20 * k, '270° system', 'b') + F.text(i1[0], i1[1] - 8, 'in', 'dim') + F.text(i2[0], i2[1] - 8, 'in', 'dim') +
            F.text(e[0], e[1] + 19 * k, fmt.fix(s90, 0) + ' mm apart', 'dim', 'middle') + F.text(g[0], g[1] + 19 * k, 'together again', 'dim', 'middle') + F.text(c[0], c[1] + 4 * k, fmt.fix(mid, 0) + ' mm', 'dim', 'middle') };
        },
        words: 'At ' + F.n(rho * 100, 0, 'cm') + ' behind the 90° magnet the two outer paths are ' + F.n(s90, 1, 'mm') + ' apart. In the 270° system they spread by ' + F.n(mid, 1, 'mm') + ' in the middle, at the short line across them, where a slit can cut them. At its target all three are within ' + F.n(s270, 1, 'mm') + ' of the central path.',
      };
    });

  // ================================================================ beam shaping
  fig('beamshaping', 'Collimator geometry and penumbra', 4, 'bench-penumbra',
    'Geometric penumbra of a source 3 mm wide in a plane at 10 cm depth, SSD 100 cm, behind the edge of a jaw at 51 cm and of a block at 65 cm from the source. Points in the shaded part see only a part of the source. Distances down the page are to scale; widths are drawn far too large.',
    F => {
      const src = 0.3, ssd = 100, d = 10, part = [['Jaw at 51 cm', 51], ['Block at 65 cm', 65]].map(q => ({ name: q[0], at: q[1], p: src * (ssd + d - q[1]) / q[1] }));
      return {
        svg: (w, k) => {
          const pw = (w - 24) / 2, v = 1.9, u = Math.min(64, pw * 0.36) / src, top = 38 * k, Y = z => top + z * v, h2 = u * src / 2, foot = Y(116);
          const one = (q, i) => {
            const x0 = 12 + i * pw, c = x0 + pw * 0.42, r = q.p / 2 * u, y = Y(ssd + d), e = Y(q.at), lift = 9, slope = h2 * lift / v / q.at + 1;
            return F.box(x0, Y(ssd), pw - 10, foot - Y(ssd), 'water') + F.poly([[c, e], [c - r, y], [c + r, y]], 'f2') + F.poly([[c, e], [x0 + pw - 10, e], [x0 + pw - 10, e - lift], [c + slope, e - lift]], 'steel') +
              F.seg(c - h2, top, c + r, y, 'k2') + F.seg(c + h2, top, c - r, y, 'k2') + F.seg(x0, y, x0 + pw - 10, y, 'kd dash') + F.box(c - h2, top - 5, 2 * h2, 5, 'fa') +
              F.dim(c - r, foot + 9, c + r, foot + 9) + F.text(x0, 18 * k, q.name, 'b') + F.text(c, foot + 14 + 14 * k, fmt.fix(10 * q.p, 1) + ' mm', 'num', 'middle') + (i ? '' : F.text(c + h2 + 7, top + 2, 'source', 'dim') + F.text(c + h2 + 7, Y(ssd) - 6, 'surface', 'dim'));
          };
          return { h: foot + 22 + 14 * k, body: part.map(one).join('') };
        },
        words: 'Behind the jaw the penumbra is ' + F.n(10 * part[0].p, 1, 'mm') + ' wide. Behind the block it is ' + F.n(10 * part[1].p, 1, 'mm') + ', ' + F.n(100 * (1 - part[1].p / part[0].p), 0, '%') + ' less, because the block is nearer to the patient. Left of the shaded part a point sees the whole source, and right of it the source is hidden.',
      };
    });

  fig('beamshaping', 'Multileaf collimator design', 3, 'mlc-leaf',
    'What gets through the end of one leaf, against the distance behind its tip, for a tungsten leaf 6 cm deep with a rounded end of 8 cm radius, in a 6 MV beam of parallel rays. A flat end that points at the source would cut sharply.',
    F => {
      const M = BL.mlc, g = M.mkGeo({ R: 8, T: 6 }), f = x => 100 * M.leafEndTransmission(x / 10, g), xs = [-2, -0.001].concat(Array.from({ length: 160 }, (_, i) => 8 * Math.pow(i / 159, 2))), a = xs.map(x => [x, f(x)]), b = [[-2, 100], [-0.0005, 100], [0, 100 * g.tIntra]].concat(F.curve(() => 100 * g.tIntra, 0.05, 8, 60)), half = 5 * M.dlg(g);
      return {
        chart: { x: { label: 'Distance behind the tip', unit: 'mm', min: -2, max: 8 }, y: { label: 'Transmission (%)', unit: '%', min: 0, max: 105 }, series: [{ name: 'Rounded end', pts: a }, { name: 'Flat end', pts: b }], rings: [{ s: 0, x: 1, text: '1 mm in', value: fmt.fix(F.at(a, 1), 0) + '%' }] },
        words: '1 mm behind the tip the rounded end still lets ' + F.n(F.at(a, 1), 0, '%') + ' through, and 3 mm behind it ' + F.n(F.at(a, 3), 0, '%') + '. The full leaf lets ' + F.n(100 * g.tIntra, 1, '%') + ' through. Summed up, the round end widens the field by ' + F.n(half, 2, 'mm') + ' a side, a dosimetric leaf gap of ' + F.n(2 * half, 2, 'mm') + '.',
      };
    });

  // ================================================================ specialised machines
  fig('othermachines', 'Gamma stereotactic units', 1, null,
    'Relative dose in a round water phantom 16 cm across, from 7 and from 61 cobalt-60 beams, each 8 mm wide, all in one plane and aimed at one point. The ring is the edge of the phantom. Without scatter and penumbra; the brightest colour is the dose at the target.',
    F => {
      const N = 112, R = 8, mu = mat('water').muRho(1.25) * mat('water').rho, px = 17 / N, one = n => {
        const d = new Float32Array(N * N), dirs = Array.from({ length: n }, (_, i) => { const a = -Math.PI / 2 + 2 * Math.PI * i / n; return [Math.cos(a), Math.sin(a)]; }); let ring = 0, m = 0;
        for (let i = 0; i < N * N; i++) {
          const x = (i % N + 0.5) * px - 8.5, y = (Math.floor(i / N) + 0.5) * px - 8.5, r2 = x * x + y * y; if (r2 > R * R) continue; let s = 0;
          for (const u of dirs) { const off = Math.abs(x * u[1] - y * u[0]); if (off > 0.47) continue; const path = Math.sqrt(R * R - off * off) - x * u[0] - y * u[1]; s += Math.max(0, Math.min(1, (0.4 - off) / px + 0.5)) * Math.exp(-mu * path); }
          d[i] = 100 * s / (n * Math.exp(-mu * R)); const r = Math.sqrt(r2); if (r > 3.9 && r < 4.1) { ring += d[i]; m++; }
        }
        return { d: d, ring: ring / m };
      };
      const p = [7, 61].map(one), pic = (i, title) => ({ w: N, h: N, data: p[i].d, lo: 0, hi: 100, title: title, map: 'dose', marks: [{ ring: [N / 2, N / 2, R / px] }] });
      return {
        pictures: [pic(0, '7 beams'), pic(1, '61 beams')],
        words: 'One beam alone would give the skin ' + F.n(100 * Math.exp(mu * R), 0, '%') + ' of the dose at the target. Shared among 7 beams, each entrance gets ' + F.n(100 * Math.exp(mu * R) / 7, 0, '%') + ', and among 61 beams ' + F.n(100 * Math.exp(mu * R) / 61, 0, '%') + '. With 61 beams in a plane the mean dose 4 cm from the target is ' + F.n(p[1].ring, 0, '%') + '. A real unit spreads its beams over a hemisphere or a wide ring, so there the dose falls off much faster.',
      };
    });
})();
