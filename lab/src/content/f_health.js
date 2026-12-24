/* Beamline Lab: the figures of the health physics lessons. Every curve comes from a model of the program or from the formula that the
   lesson states; the numbers of the words are read from what was drawn. */
(function () {
  'use strict';
  const BL = window.BL, fmt = BL.fmt;
  if (!BL.figure) return;
  const D = () => BL.hpdose, H = () => BL.hpfield, LN2 = Math.LN2;
  const fx = (v, d) => fmt.fix(v, d).replace(/^-/, '−'), pow10 = e => '10' + String(e).replace(/-/, '⁻').replace(/\d/g, c => '⁰¹²³⁴⁵⁶⁷⁸⁹'[+c]);
  const logCurve = (fn, a, b, n) => { const out = []; for (let i = 0; i <= n; i++) { const x = i === n ? b : a * Math.pow(b / a, i / n); out.push([x, fn(x)]); } return out; };

  // ---------------------------------------------------------------- hpnuclides
  BL.figure({
    lesson: 'hpnuclides', section: 'Decay chains, equilibrium and generators', after: 2, lab: 'hpdose-motc',
    caption: 'Activity of a daughter that grows from a pure parent, in per cent of the parent’s activity at the start. Tc-99m passes a maximum and then falls with its parent Mo-99. Sr-90 lives so long that Y-90 climbs to its activity and stays there.',
    draw: F => {
      const run = (p, d, b, t1, u) => { const t = F.curve(x => x, 0, t1, 64).map(q => q[0]), s = D().chainSeries([D().halfSec(p), D().halfSec(d)], [b], [100, 0], t.map(x => x * u)); return [0, 1].map(k => t.map((x, i) => [x, s.A[i][k]])); };
      const mo = run('Mo-99', 'Tc-99m', 0.876, 96, 3600), sr = run('Sr-90', 'Y-90', 1, 20, 86400), pk = F.peak(mo[1]), hy = D().NUC['Y-90'].t, y = { label: 'Activity (% of parent at start)', unit: '%', min: 0, max: 105 };
      return {
        chart: [
          { label: 'Transient: Mo-99 and Tc-99m', x: { label: 'Time', unit: 'h', min: 0, max: 96 }, y: y, series: [{ name: 'Mo-99', pts: mo[0] }, { name: 'Tc-99m', pts: mo[1] }], rings: [{ s: 1, x: pk[0], text: 'peak', value: fx(pk[0], 0) + ' h' }] },
          { label: 'Secular: Sr-90 and Y-90', x: { label: 'Time', unit: 'd', min: 0, max: 20 }, y: y, series: [{ name: 'Sr-90', pts: sr[0] }, { name: 'Y-90', pts: sr[1] }], rings: [{ s: 1, x: hy, text: '', value: fx(F.at(sr[1], hy), 0) + '%' }] },
        ],
        words: 'Tc-99m is highest after ' + F.n(pk[0], 0, 'h') + '. After ' + F.n(96, 0, 'h') + ' it has ' + F.n(F.at(mo[1], 96) / F.at(mo[0], 96), 2) + ' times the activity of the Mo-99 that is left. Y-90 reaches ' + F.n(F.at(sr[1], hy), 0, '%') + ' after one of its own half-lives, ' + F.n(hy, 2, 'd') + ', and ' + F.n(F.at(sr[1], 20), 1, '%') + ' after ' + F.n(20, 0, 'd') + '.',
      };
    },
  });

  // ---------------------------------------------------------------- hpquantities
  BL.figure({
    lesson: 'hpquantities', section: 'Operational quantities and their use', after: 1, lab: null,
    caption: 'Where ambient dose equivalent H*(10) is defined: in a tissue-equivalent sphere 30 cm across, in an expanded and aligned field: the same everywhere, and all from one direction. The point lies on the radius that faces the field, 10 mm below the surface. The drawing is true to scale.',
    draw: F => ({
      svg: (w, k) => {
        const R = Math.min(w * 0.27, 108), cy = R + 28 * k, mm = R / 150, cx = w - R - Math.max(16, w * 0.12), dy = cy + R + 26 * k, px = cx - R + 10 * mm; let b = '';
        for (let i = -3; i <= 3; i++) { const y = cy + i * R / 3.3, s = Math.sqrt(Math.max(0, R * R - (y - cy) * (y - cy))); b += F.wave(14, y, cx - s - 8, y, 'k2', 3.2); }
        b += F.disc(cx, cy, R, 'water') + F.seg(px, cy, cx, cy, 'kd dash') + F.disc(cx, cy, 2, 'fa') + F.disc(px, cy, 4, 'fa');
        b += F.text(cx, cy + 18 * k, 'centre', 'dim', 'middle');
        b += F.seg(px + 3, cy - 5, px + R * 0.34, cy - R * 0.44, 'kd') + F.text(px + R * 0.24, cy - R * 0.5, 'H*(10)', 'b') + F.dim(cx - R, dy, cx + R, dy, '30 cm');
        b += F.text(14, 15 * k, 'expanded and aligned field', 'dim');
        return { h: dy + 14, body: b };
      },
      words: 'The point is ' + F.n(10, 0, 'mm') + ' deep and ' + F.n(150 - 10, 0, 'mm') + ' from the centre. For the 662 keV photons of Cs-137, H*(10) is ' + F.n(D().h10k(0.662), 2, 'Sv') + ' for each gray of air kerma.',
    }),
  });

  // ---------------------------------------------------------------- hpbioeffects
  BL.figure({
    lesson: 'hpbioeffects', section: 'Stochastic effects: cancer and the dose-response relationship', after: 2, lab: null,
    caption: 'Two kinds of dose response. First, the chance that one acute dose leaves none of 1 000 000 stem cells alive (linear-quadratic model, example values α = 0.25 per Gy, β = 0.025 per Gy²). Second, the added risk in the linear no-threshold model, 5% per sievert.',
    draw: F => {
      const R = BL.radbio, a = F.curve(d => 100 * R.tcp(1e6, R.sf(d, 0.25, 0.025)), 0, 30, 150), b = F.curve(m => 5 * m / 1000, 0, 100, 60), d1 = F.cross(a, 1), d9 = F.cross(a, 99);
      return {
        chart: [
          { label: 'Tissue reaction: a threshold', x: { label: 'Acute dose', unit: 'Gy', min: 0, max: 30 }, y: { label: 'Chance that no stem cell survives (%)', unit: '%', min: 0, max: 105 }, series: [{ name: 'Tissue', pts: a }], rings: [{ s: 0, x: d1, text: '1% at', value: fx(d1, 1) + ' Gy' }] },
          { label: 'Stochastic effect: no threshold', x: { label: 'Effective dose', unit: 'mSv', min: 0, max: 100 }, y: { label: 'Added lifetime risk (%)', unit: '%', min: 0, max: 0.6 }, series: [{ name: 'Risk', pts: b }], rings: [{ s: 0, x: 20, text: '20 mSv', value: fx(F.at(b, 20), 1) + '%' }] },
        ],
        words: 'In this example the chance stays near zero up to about ' + F.n(d1, 1, 'Gy') + ', where it is ' + F.n(1, 0, '%') + '. At ' + F.n(d9, 1, 'Gy') + ' it is ' + F.n(99, 0, '%') + '. The stochastic risk starts at zero dose and doubles when the dose doubles: ' + F.n(F.at(b, 20), 1, '%') + ' at ' + F.n(20, 0, 'mSv') + ', ' + F.n(F.at(b, 40), 1, '%') + ' at ' + F.n(40, 0, 'mSv') + '.',
      };
    },
  });
  BL.figure({
    lesson: 'hpbioeffects', section: 'Epidemiology and its limits', after: 2, lab: null,
    caption: 'People needed in each of two groups to see the added cancers at about two standard errors, with a risk of 5% per sievert over a baseline of 0.2. Ten times less dose needs a hundred times more people.',
    draw: F => {
      const p = 0.2, need = m => 8 * p * (1 - p) / Math.pow(0.05 * m / 1000, 2), c = logCurve(need, 1, 1000, 90), x5 = F.cross(c, 1e5);
      return {
        chart: { x: { label: 'Effective dose to each person', unit: 'mSv', min: 1, max: 1000, log: true }, y: { label: 'People in each group', min: 100, max: 1e9, log: true }, series: [{ name: 'People needed', pts: c }], levels: [{ y: 1e5, label: '100 000 people' }],
          rings: [{ s: 0, x: 10, text: '10 mSv', value: fx(need(10) / 1e6, 1) + ' million' }] },
        words: 'At ' + F.n(10, 0, 'mSv') + ' each group needs ' + F.n(need(10) / 1e6, 1, 'million') + ' people. Groups of 100 000 show the effect only from about ' + F.n(x5, 0, 'mSv') + ' upwards.',
      };
    },
  });

  // ---------------------------------------------------------------- hpcounting
  BL.figure({
    lesson: 'hpcounting', section: 'Choosing counting times', after: 2, lab: 'hpfield-times',
    caption: 'Uncertainty (one standard deviation) of the net count rate when 60 min are divided between the sample and the background. The background is 45 counts per minute, the gross rate 180 or 50. Each curve is flat near its lowest point, so a split that is only roughly right costs little.',
    draw: F => {
      const Rb = 45, T = 60, c = R => F.curve(p => H().netSD(R, Rb, T, p / 100), 10, 95, 170), a = c(180), b = c(50), best = R => { const q = H().optimalSplit(R, Rb); return 100 * q / (1 + q); }, xa = best(180), xb = best(50), lim = 1.05 * F.at(a, xa), lo = F.cross(a, lim), hi = F.cross(a, lim, xa);
      return {
        chart: { x: { label: 'Share of the time for the sample (%)', unit: '%', min: 0, max: 100 }, y: { label: 'Uncertainty (counts per minute)', min: 0, max: 6 }, series: [{ name: 'Gross 180', pts: a }, { name: 'Gross 50', pts: b }], rings: [{ s: 0, x: xa, text: 'best', value: fx(xa, 0) + '%' }] },
        words: 'At a gross rate of ' + F.n(180, 0) + ' counts per minute the best share for the sample is ' + F.n(xa, 0, '%') + ', with an uncertainty of ' + F.n(F.at(a, xa), 2) + ' counts per minute. Any share from ' + F.n(Math.ceil(lo), 0, '%') + ' to ' + F.n(Math.floor(hi), 0, '%') + ' is less than ' + F.n(5, 0, '%') + ' worse. For the weak sample the best share is ' + F.n(xb, 0, '%') + ', almost equal times.',
      };
    },
  });
  BL.figure({
    lesson: 'hpcounting', section: 'Type I and II errors, critical level and detection limit', after: 2, lab: 'hpfield-currie',
    caption: 'Net counts of many repeated measurements: of a blank, and of a sample whose true net count is the detection limit. 60 background counts are expected, sample and background are counted for the same time, α = β = 5%.',
    draw: F => {
      const B = 60, q = H().currie(B, 0.05, 0.05, 1), g = (m, s, a, b) => F.curve(x => 100 * BL.stats.normalPdf((x - m) / s) / s, a, b, 130), s1 = Math.sqrt(q.Ld + 2 * B), a = g(0, q.s0, -40, 40), b = g(q.Ld, s1, -5, 90);
      return {
        chart: { x: { label: 'Net counts', min: -40, max: 90 }, y: { label: 'Chance of each value (%)', unit: '%', min: 0, max: 4.5 }, series: [{ name: 'Blank', pts: a }, { name: 'Sample', pts: b }], zones: [{ x0: q.Lc, x1: 90, label: 'detected' }],
          rings: [{ s: 0, x: q.Lc, text: 'Lc', value: fx(q.Lc, 0) }, { s: 1, x: q.Ld, text: 'Ld', value: fx(q.Ld, 0) }] },
        words: 'The critical level L<sub>C</sub> is ' + F.n(q.Lc, 1) + ' counts: ' + F.n(100 * BL.stats.normalSf(q.Lc / q.s0), 0, '%') + ' of the blanks lie above it by chance. The detection limit L<sub>D</sub> is ' + F.n(q.Ld, 1) + ' counts: ' + F.n(100 * BL.stats.normalCdf((q.Lc - q.Ld) / s1), 0, '%') + ' of such samples fall below the critical level and are missed.',
      };
    },
  });
  BL.figure({
    lesson: 'hpcounting', section: 'Minimum detectable activity: worked examples and low counts', after: 1, lab: 'hpfield-currie',
    caption: 'Smallest activity that a counter can detect, against the counting time, for two background rates. The counting efficiency is 0.30, sample and background are counted for the same time, α = β = 5%. The lower curve starts where 6 background counts are expected: with fewer, the formula is not reliable.',
    draw: F => {
      const m = (r, t0) => logCurve(t => H().currie(r * t, 0.05, 0.05, 1).Ld / (0.3 * t * 60), t0, 120, 70), a = m(6, 1), b = m(0.6, 10);
      return {
        chart: { x: { label: 'Time for each count', unit: 'min', min: 0, max: 120 }, y: { label: 'Detectable activity (Bq)', unit: 'Bq', min: 0.01, max: 1, log: true }, series: [{ name: '6 counts/min', pts: a }, { name: '0.6 counts/min', pts: b }],
          rings: [{ s: 0, x: 10, text: '10 min', value: fx(F.at(a, 10), 2) + ' Bq' }] },
        words: 'With a background of ' + F.n(6, 0) + ' counts per minute the limit is ' + F.n(F.at(a, 10), 3, 'Bq') + ' after ' + F.n(10, 0, 'min') + ' and ' + F.n(F.at(a, 40), 3, 'Bq') + ' after ' + F.n(40, 0, 'min') + ': four times the time, half the limit. With a tenth of the background it is ' + F.n(F.at(b, 10), 3, 'Bq') + ' after ' + F.n(10, 0, 'min') + '.',
      };
    },
  });
  BL.figure({
    lesson: 'hpcounting', section: 'Dead time and decay corrections', after: 1, lab: 'uncert-counting',
    caption: 'Observed count rate against true count rate for a dead time of 100 µs, in the two standard models. The paralysable counter passes a maximum: beyond it, a stronger field gives a lower reading.',
    draw: F => {
      const tau = 100, c = p => F.curve(n => H().readCount(n * 1000, tau, p) / 1000, 0, 60, 150), a = c(false), b = c(true), k = F.peak(b);
      return {
        chart: { x: { label: 'True rate, thousands per second', min: 0, max: 60 }, y: { label: 'Observed rate, thousands per second', min: 0, max: 12 }, series: [{ name: 'Non-paralysable', pts: a }, { name: 'Paralysable', pts: b }, { name: 'No loss', pts: [[0, 0], [12, 12]] }],
          rings: [{ s: 1, x: k[0], text: 'maximum', value: fx(k[1], 1) }] },
        words: 'At a true rate of ' + F.n(10, 0) + ' thousand per second the non-paralysable counter shows ' + F.n(F.at(a, 10), 1) + ' thousand. The paralysable counter shows ' + F.n(F.at(b, 10), 1) + ' thousand there, its maximum. At ' + F.n(50, 0) + ' thousand it shows only ' + F.n(F.at(b, 50), 2) + ' thousand.',
      };
    },
  });

  // ---------------------------------------------------------------- hpdetectors
  BL.figure({
    lesson: 'hpdetectors', section: 'What is being measured, and the right instrument', after: 3, lab: null,
    caption: 'Counts for each particle that leaves the surface, for a round probe of 100 cm² over a patch of the same size: alpha particles of Am-241 (5.49 MeV) and beta particles of P-32 (up to 1.71 MeV), thin windows. The alpha count falls faster, because particles that leave at an angle have a longer way through the air.',
    draw: F => {
      // the mean over all directions (c: cosine to the vertical): the part of the patch from which that direction meets the probe, times the
      // transmission along the slanted way through air and window (0.8 mg/cm² for alpha, as 0.64 cm of air; 2 mg/cm² for beta)
      const R = Math.sqrt(100 / Math.PI), N = 60, Ea = H().ALPHA.am241.E, Eb = H().BETA.p32.emax, part = q => (q >= 1 ? 0 : 2 / Math.PI * (Math.acos(q) - q * Math.sqrt(1 - q * q)));
      const e = tr => F.curve(mm => { const d = mm / 10, f = tr(d); let t = 0; for (let i = 0; i < N; i++) { const c = (i + 0.5) / N, o = part(d * Math.sqrt(1 - c * c) / c / (2 * R)); if (o > 0) t += o * f(c); } return 0.95 * t / N; }, 1, 60, 59);
      const a = e(d => c => H().alphaTrans(Ea, (d + 0.64) / c, 0)), b = e(d => { const v = H().betaTrans(Eb, d, 2); return c => Math.pow(v, 1 / c); }), x = F.cross(a, 0.01);
      return {
        chart: { x: { label: 'Distance to the surface', unit: 'mm', min: 0, max: 60 }, y: { label: 'Counts per particle leaving the surface', min: 0, max: 1 }, series: [{ name: 'Alpha', pts: a }, { name: 'Beta', pts: b }], rings: [{ s: 0, x: 10, text: '10 mm', value: fx(F.at(a, 10), 2) }] },
        words: 'At ' + F.n(10, 0, 'mm') + ' the alpha probe counts ' + F.n(F.at(a, 10), 2) + ' of the particles, the beta probe ' + F.n(F.at(b, 10), 2) + '. The alpha count is gone at about ' + F.n(x, 0, 'mm') + ': the air has stopped the particles. The beta probe still counts ' + F.n(F.at(b, 50), 2) + ' at ' + F.n(50, 0, 'mm') + '.',
      };
    },
  });
  BL.figure({
    lesson: 'hpdetectors', section: 'Energy, angle and rate response; calibration', after: 2, lab: 'hpfield-gm-bare',
    caption: 'Reading of three survey instruments per air kerma, set to 1 at 662 keV, in a simple model; measured thin-walled tubes over-read still more. The bare tube reads far too high from 45 to 120 keV and too low below 35 keV, where its wall stops the photons. A sleeve of tungsten (absorption edge at 70 keV) and copper lowers the peak.',
    draw: F => {
      const r = (id, lo) => logCurve(k => H().response(id, k / 1000), lo || 30, 1250, 130), g = r('gm'), c = r('gmc', 40), i = r('ion'), y = c.filter(p => p[0] >= 60).map(p => p[1]);
      return {
        chart: { x: { label: 'Photon energy', unit: 'keV', min: 30, max: 1250, log: true }, y: { label: 'Response relative to 662 keV', min: 0.1, max: 10, log: true }, series: [{ name: 'Bare tube', pts: g }, { name: 'With sleeve', pts: c }, { name: 'Ion chamber', pts: i }], levels: [{ y: 1, label: 'correct' }],
          rings: [{ s: 0, x: 60, text: '60 keV', value: '' }] },
        words: 'In this model the bare tube reads about ' + F.n(F.at(g, 60), 0) + ' times the true value at ' + F.n(60, 0, 'keV') + ', the tube with a sleeve ' + F.n(F.at(c, 60), 1) + ' times. From ' + F.n(60, 0) + ' to ' + F.n(1250, 0, 'keV') + ' the tube with a sleeve stays between ' + F.n(Math.min(...y), 2) + ' and ' + F.n(Math.max(...y), 2) + '. The ionisation chamber gives ' + F.n(F.at(i, 60), 2) + ' at ' + F.n(60, 0, 'keV') + ' and stays between ' + F.n(F.at(i, 100), 2) + ' and ' + F.n(F.at(i, 1250), 2) + ' above ' + F.n(100, 0, 'keV') + '.',
      };
    },
  });

  // ---------------------------------------------------------------- hpsampling
  BL.figure({
    lesson: 'hpsampling', section: 'Filters and radon progeny', after: 2, lab: 'hpfield-radon',
    caption: 'Activity on an air filter after sampling stops, each part in per cent of its own start. Radon progeny are Pb-214 and Bi-214, taken as equal at the start; thoron progeny are Pb-212 (10.6 h). What is still there after some days is long-lived.',
    draw: F => {
      const t = F.curve(x => x, 0, 6, 60).map(p => p[0]), ch = D().chainSeries([26.8 * 60, 19.9 * 60], [1], [50, 50], t.map(x => x * 3600)), rn = t.map((x, i) => [x, ch.A[i][0] + ch.A[i][1]]).filter(p => p[1] > 0.02), tn = F.curve(x => 100 * Math.pow(0.5, x / 10.6), 0, 30, 60);
      return {
        chart: { x: { label: 'Time after sampling', unit: 'h', min: 0, max: 30 }, y: { label: 'Activity (% of its start)', unit: '%', min: 0.1, max: 200, log: true }, series: [{ name: 'Radon', pts: rn }, { name: 'Thoron', pts: tn }], levels: [{ y: 100, label: 'long-lived' }],
          rings: [{ s: 0, x: 4, text: '4 h', value: fx(F.at(rn, 4), 1) + '%' }, { s: 1, x: 24, text: '24 h', value: fx(F.at(tn, 24), 0) + '%' }] },
        words: 'After ' + F.n(4, 0, 'h') + ' only ' + F.n(F.at(rn, 4), 1, '%') + ' of the radon progeny is left, but ' + F.n(F.at(tn, 4), 0, '%') + ' of the thoron progeny. After ' + F.n(24, 0, 'h') + ' the thoron progeny is at ' + F.n(F.at(tn, 24), 0, '%') + ', so filters are counted again after a day or more.',
      };
    },
  });

  // ---------------------------------------------------------------- hpextdose
  BL.figure({
    lesson: 'hpextdose', section: 'Electronic dosimeters and pulsed fields', after: 2, lab: null,
    caption: 'Dose rate against time in a pulsed field with an average of 5 µSv/h: pulses of 4 µs, 200 in a second. First 20 ms, where the lines are far wider than the real pulses; then one of the pulses. A dosimeter sees either nothing or a rate far above the average.',
    draw: F => {
      const avg = 0.005, tp = 0.004, T = 5, pk = avg / (tp / T), a = [[0, 0]]; for (let i = 0; i < 4; i++) { const t = 2 + i * T; a.push([t, 0], [t, pk], [t + tp, pk], [t + tp, 0]); } a.push([20, 0]);
      const b = [[0, 0], [3, 0], [3, pk], [7, pk], [7, 0], [10, 0]], y = { label: 'Dose rate (mSv/h)', unit: 'mSv/h', min: 0, max: 8 };
      return {
        chart: [
          { label: '20 milliseconds', x: { label: 'Time', unit: 'ms', min: 0, max: 20 }, y: y, series: [{ name: 'Rate', pts: a }] },
          { label: 'One pulse', x: { label: 'Time', unit: 'µs', min: 0, max: 10 }, y: y, series: [{ name: 'Rate', pts: b }], rings: [{ s: 0, x: 5, text: '', value: fx(pk, 2) + ' mSv/h' }] },
        ],
        words: 'The field is on for ' + F.n(100 * tp / T, 2, '%') + ' of the time. Inside a pulse the dose rate is ' + F.n(pk, 2, 'mSv/h') + ', ' + F.n(pk / avg, 0) + ' times the average. On this scale the average of ' + F.n(avg, 3, 'mSv/h') + ' lies on the zero line.',
      };
    },
  });
  BL.figure({
    lesson: 'hpextdose', section: 'The external hazard from sources: time, distance, shielding', after: 2, lab: null,
    caption: 'Ambient dose equivalent H*(10) for each gray of air kerma, against photon energy. Near 60 keV much radiation scatters back to the point 10 mm deep, so H*(10) is well above the air kerma. Below 30 keV the 10 mm of tissue in front of the point absorbs a growing part of the photons.',
    draw: F => {
      const c = logCurve(k => D().h10k(k / 1000), 15, 3000, 130), p = F.peak(c);
      return {
        chart: { x: { label: 'Photon energy', unit: 'keV', min: 15, max: 3000, log: true }, y: { label: 'H*(10) per air kerma (Sv/Gy)', unit: 'Sv/Gy', min: 0, max: 2 }, series: [{ name: 'H*(10) per air kerma', pts: c }], levels: [{ y: 1, label: 'equal' }], rings: [{ s: 0, x: 60, text: '60 keV', value: fx(F.at(c, 60), 2) }, { s: 0, x: 662, text: 'Cs-137', value: fx(F.at(c, 662), 2) }] },
        words: 'The ratio is highest near ' + F.n(p[0], 0, 'keV') + ', at ' + F.n(p[1], 2, 'Sv/Gy') + '. It is ' + F.n(F.at(c, 662), 2, 'Sv/Gy') + ' for Cs-137 and ' + F.n(F.at(c, 1250), 2, 'Sv/Gy') + ' for Co-60. At ' + F.n(20, 0, 'keV') + ' it is only ' + F.n(F.at(c, 20), 2, 'Sv/Gy') + '. H<sub>p</sub>(10) behaves in nearly the same way.',
      };
    },
  });

  // ---------------------------------------------------------------- hpintdose
  // iodine: the simple ICRP model with a thyroid; the other sets are teaching values
  const model = (kind, nuc, route) => t => D().bio(D().KINDS[kind], LN2 / (D().halfSec(nuc) / 86400), route, t);
  BL.figure({
    lesson: 'hpintdose', section: 'Intake, dose coefficients and committed dose', after: 2, lab: 'hpdose-srorg',
    caption: 'The part of the 50-year committed dose that has been received by a given time after one intake, for I-131 in the thyroid after vapour is inhaled, and for swallowed Sr-90 that an organ holds for years (simple models, daughters left out). All of it is counted in the year of the intake.',
    draw: F => {
      // the decays in the body so far: the model's own matrix, stepped on by doubling the time; the dose follows the decays
      const mul = (A, B) => { const C = []; for (let i = 0; i < 8; i++) { const q = [0, 0, 0, 0, 0, 0, 0, 0]; for (let k = 0; k < 8; k++) { const v = A[i][k]; if (v) for (let j = 0; j < 8; j++) q[j] += v * B[k][j]; } C.push(q); } return C; }, day = n => LN2 / (D().halfSec(n) / 86400);
      const c = (kind, nuc, route, from) => {
        const p = D().KINDS[kind], A = D().compMatrix(p, day(nuc)), all = D().doseCoeff(p, day(nuc), route, 1, 70).decays / 86400, out = [];
        for (let j = 0; j < 4; j++) {
          const t0 = Math.pow(2, j / 4 - 6), h = A.map(r => r.map(v => v * t0)); let M = A.map((r, i) => r.map((v, k) => (i === k ? 1 : 0))), term = M;
          for (let n = 1; n <= 9; n++) { term = mul(term, h).map(r => r.map(v => v / n)); M = M.map((r, i) => r.map((v, k) => v + term[i][k])); }
          for (let t = t0; t < 18262.5; t *= 2, M = mul(M, M)) if (t >= 0.99) out.push([t, 100 * M[7][from] / all]);
        }
        return out.concat([[18262.5, 100]]).sort((u, v) => u[0] - v[0]);
      };
      const a = c('iodine', 'I-131', 'inhal', 0), b = c('organ', 'Sr-90', 'ingest', 1), xb = F.cross(b, 50);
      return {
        chart: { x: { label: 'Time after the intake', unit: 'd', min: 1, max: 20000, log: true }, y: { label: 'Part of the committed dose (%)', unit: '%', min: 0, max: 105 }, series: [{ name: 'I-131, thyroid', pts: a }, { name: 'Sr-90, organ', pts: b }], rings: [{ s: 1, x: 365.25, text: '1 year', value: fx(F.at(b, 365.25), 0) + '%' }] },
        words: 'I-131 has given ' + F.n(F.at(a, 8), 0, '%') + ' of its dose after ' + F.n(8, 0, 'd') + '. Sr-90 has given only ' + F.n(F.at(b, 365.25), 0, '%') + ' after one year and half of it after ' + F.n(xb / 365.25, 1, 'years') + '. The rest is still to come, although the intake is over.',
      };
    },
  });
  BL.figure({
    lesson: 'hpintdose', section: 'Biokinetics, retention and excretion', after: 2, lab: 'hpdose-iinhal',
    caption: 'After I-131 vapour is inhaled: the part of the intake in the thyroid, and the part in the urine of the last 24 hours (simple ICRP model, reference adult). The urine signal fades within days, down to the little that the thyroid gives back; the thyroid keeps its iodine for weeks.',
    draw: F => {
      const f = model('iodine', 'I-131', 'inhal'), m = logCurve(t => t, 0.08, 30, 24).concat([[1, 1], [10, 10]]).sort((p, q) => p[0] - q[0]).map(p => [p[0], f(p[0])]), th = m.map(p => [p[0], 100 * p[1].organ]), ur = m.map(p => [p[0], 100 * p[1].urine24]);
      return {
        chart: { x: { label: 'Time after the intake', unit: 'd', min: 0, max: 30 }, y: { label: 'Per cent of the intake', unit: '%', min: 0.001, max: 200, log: true }, series: [{ name: 'In the thyroid', pts: th }, { name: 'Urine of 24 hours', pts: ur }],
          rings: [{ s: 0, x: 10, text: 'day 10', value: fx(F.at(th, 10), 0) + '%' }, { s: 1, x: 10, text: 'day 10', value: fx(F.at(ur, 10), 3) + '%' }] },
        words: 'The urine of day ' + F.n(1, 0) + ' carries ' + F.n(F.at(ur, 1), 0, '%') + ' of the intake, that of day ' + F.n(10, 0) + ' only ' + F.n(F.at(ur, 10), 3, '%') + '. The thyroid holds ' + F.n(F.at(th, 1), 0, '%') + ' on day ' + F.n(1, 0) + ' and still ' + F.n(F.at(th, 10), 0, '%') + ' on day ' + F.n(10, 0) + '.',
      };
    },
  });
  BL.figure({
    lesson: 'hpintdose', section: 'Interpretation, investigation and programme design', after: 1, lab: 'hpdose-ibio',
    caption: 'A sample is taken every 30 days, and the intake is worked out as if it had happened on day 15. The curves show how wrong the result is if it happened on another day: for I-131 in a 24-hour urine sample and for Cs-137 in a whole-body counter (simple models).',
    draw: F => {
      const u = model('iodine', 'I-131', 'inhal'), c = model('wholebody', 'Cs-137', 'ingest'), u0 = u(15).urine24, c0 = c(15).wb, a = F.curve(d => u(30 - d).urine24 / u0, 0, 29, 29), b = F.curve(d => c(30 - d).wb / c0, 0, 29, 6);
      return {
        chart: { x: { label: 'Day on which the intake happened', unit: 'd', min: 0, max: 30 }, y: { label: 'Estimated / true intake', min: 0.1, max: 10000, log: true }, series: [{ name: 'I-131, urine', pts: a }, { name: 'Cs-137, whole body', pts: b }], levels: [{ y: 1, label: 'correct' }], rings: [{ s: 0, x: 28, text: 'day 28', value: '× ' + fx(F.at(a, 28), 0) }] },
        words: 'If the iodine came in on day ' + F.n(0, 0) + ', the urine result gives only ' + F.n(F.at(a, 0), 2) + ' of the true intake. If it came in on day ' + F.n(28, 0) + ', two days before the sample, it gives ' + F.n(F.at(a, 28), 0) + ' times the true intake. Cs-137 stays in the body for months, so in this model the whole-body result is right within ' + F.n(Math.ceil(100 * Math.max.apply(null, b.map(p => Math.abs(p[1] - 1)))), 0, '%') + ' for every day drawn.',
      };
    },
  });

  // ---------------------------------------------------------------- hpshieldcalc
  BL.figure({
    lesson: 'hpshieldcalc', section: 'Broad beams and build-up', after: 1, lab: 'hpfield-slab',
    caption: 'Transmission of Co-60 photons through ordinary concrete. The narrow beam counts only photons that pass without a collision. The broad beam also counts photons scattered in the wall; it is drawn with the tenth-value layer used for room design.',
    draw: F => {
      const ls = D().lineSet('Co-60'), q = BL.shielding.tables.tvl('concrete', 'co60'), nb = F.curve(t => 100 * D().transmit(ls, 'concrete', t), 0, 80, 80), bb = F.curve(t => 100 * BL.shielding.transmission(t, q.t1, q.te), 0, 80, 80), x = F.cross(nb, 10);
      return {
        chart: { x: { label: 'Concrete', unit: 'cm', min: 0, max: 80 }, y: { label: 'Transmission (%)', unit: '%', min: 0.001, max: 100, log: true }, series: [{ name: 'Broad beam', pts: bb }, { name: 'Narrow beam', pts: nb }],
          rings: [{ s: 0, x: 60, text: 'broad', value: fx(F.at(bb, 60), 2) + '%' }, { s: 1, x: 60, text: 'narrow', value: fx(F.at(nb, 60), 3) + '%' }] },
        words: 'Behind ' + F.n(60, 0, 'cm') + ' the narrow-beam law gives ' + F.n(F.at(nb, 60), 3, '%') + '. The broad beam gives ' + F.n(F.at(bb, 60), 2, '%') + ', ' + F.n(F.at(bb, 60) / F.at(nb, 60), 0) + ' times as much. The tenth-value layer is ' + F.n(x, 1, 'cm') + ' in the narrow beam and ' + F.n(q.te, 1, 'cm') + ' in the broad beam.',
      };
    },
  });
  BL.figure({
    lesson: 'hpshieldcalc', section: 'Line sources and area sources', after: 3, lab: 'hpfield-extended',
    caption: 'Air-kerma rate against distance for 2 GBq of Co-60 in three shapes: a point, a wire 1 m long and a flat disc 2 m across, without attenuation. Close by, the shape decides. Far away all three follow the inverse-square law.',
    draw: F => {
      const G = D().gammaK('Co-60') * 2000 / 1000, c = f => logCurve(d => G / (d * d) * f(d), 0.1, 10, 80), a = c(() => 1), b = c(d => H().lineRatio(1, d)), e = c(d => H().discRatio(1, d));
      return {
        chart: { x: { label: 'Distance', unit: 'm', min: 0.1, max: 10, log: true }, y: { label: 'Air-kerma rate (mGy/h)', unit: 'mGy/h', min: 0.005, max: 100, log: true }, series: [{ name: 'Point', pts: a }, { name: 'Wire, 1 m', pts: b }, { name: 'Disc, 2 m', pts: e }],
          rings: [{ s: 1, x: 0.25, text: 'wire', value: fx(F.at(b, 0.25), 1) + ' mGy/h' }] },
        words: 'At ' + F.n(0.25, 2, 'm') + ' the point gives ' + F.n(F.at(a, 0.25), 1, 'mGy/h') + ', the wire ' + F.n(F.at(b, 0.25), 1, 'mGy/h') + ' and the disc ' + F.n(F.at(e, 0.25), 1, 'mGy/h') + '. At ' + F.n(5, 0, 'm') + ' the wire is within ' + F.n(100 * (1 - F.at(b, 5) / F.at(a, 5)), 1, '%') + ' and the disc within ' + F.n(100 * (1 - F.at(e, 5) / F.at(a, 5)), 1, '%') + ' of the point.',
      };
    },
  });

  // ---------------------------------------------------------------- hpsourcecontrol
  BL.figure({
    lesson: 'hpsourcecontrol', section: 'Containment, hoods and ventilation', after: 2, lab: null,
    caption: 'Air concentration after 120 MBq is released at once in a well-mixed room of 60 m³, for three rates of fresh air, on a logarithmic scale. One air change does not empty the room; it leaves 37%.',
    draw: F => {
      const c = N => F.curve(t => 120 / 60 * Math.exp(-N * t / 60), 0, 60, 90), a = c(3), b = c(6), e = c(12);
      return {
        chart: { x: { label: 'Time after the release', unit: 'min', min: 0, max: 60 }, y: { label: 'Concentration (MBq/m³)', unit: 'MBq/m³', min: 0.001, max: 4, log: true }, series: [{ name: '3 per hour', pts: a }, { name: '6 per hour', pts: b }, { name: '12 per hour', pts: e }],
          rings: [{ s: 0, x: 20, text: 'one air change', value: fx(100 * F.at(a, 20) / F.at(a, 0), 0) + '%' }] },
        words: 'The air starts at ' + F.n(F.at(b, 0), 1, 'MBq/m³') + '. After ' + F.n(30, 0, 'min') + ' it is at ' + F.n(F.at(a, 30), 2, 'MBq/m³') + ' with ' + F.n(3, 0) + ' air changes per hour, at ' + F.n(F.at(b, 30), 2, 'MBq/m³') + ' with ' + F.n(6, 0) + ' and at ' + F.n(F.at(e, 30), 3, 'MBq/m³') + ' with ' + F.n(12, 0) + '.',
      };
    },
  });

  // ---------------------------------------------------------------- hpnonionizing
  BL.figure({
    lesson: 'hpnonionizing', section: 'Nominal ocular hazard distance and eyewear', after: 1, lab: null,
    caption: 'Irradiance along two visible beams of 0.5 W, 2 mm wide at the start, that spread by 1 and by 3 mrad. The hazard distance is where the beam falls to the limit for a blink of 0.25 s. The beam that spreads less stays dangerous further away.',
    draw: F => {
      const lim = 25, c = th => logCurve(r => 4 * 0.5 / (Math.PI * Math.pow(0.002 + r * th, 2)), 10, 300, 90), a = c(0.001), b = c(0.003), xa = F.cross(a, lim), xb = F.cross(b, lim);
      return {
        chart: { x: { label: 'Distance from the laser (m)', unit: 'm', min: 10, max: 300, log: true }, y: { label: 'Irradiance (W/m²)', unit: 'W/m²', min: 1, max: 10000, log: true }, series: [{ name: '1 mrad', pts: a }, { name: '3 mrad', pts: b }], levels: [{ y: lim, label: 'exposure limit' }], rings: [{ s: 0, x: xa, text: '', value: fx(xa, 0) + ' m' }, { s: 1, x: xb, text: '', value: fx(xb, 0) + ' m' }] },
        words: 'With a limit of ' + F.n(lim, 0, 'W/m²') + ' the beam of ' + F.n(1, 0, 'mrad') + ' is a hazard up to ' + F.n(xa, 0, 'm') + ', the beam of ' + F.n(3, 0, 'mrad') + ' up to ' + F.n(xb, 0, 'm') + '. At ' + F.n(10, 0, 'm') + ' the beams have ' + F.n(F.at(a, 10) / 1000, 1) + ' and ' + F.n(F.at(b, 10) / 1000, 2, 'kW/m²') + '.',
      };
    },
  });

  // ---------------------------------------------------------------- hpemergency
  BL.figure({
    lesson: 'hpemergency', section: 'Exposure of emergency workers', after: 4, lab: 'hpdose-ereact',
    caption: 'How long a worker can stay near an unshielded Cs-137 source of 500 GBq before the dose reaches an alarm at 20 mSv and before it reaches 50 mSv, against the distance. The way in and out is not counted. Twice the distance gives four times the time.',
    draw: F => {
      const rate = D().makeRate({ nuc: 'Cs-137', A: 500, x: 0, y: 0 }), c = G => F.curve(d => 60 * G / rate(d, 0), 0.1, 2, 95), a = c(20), b = c(50);
      return {
        chart: { x: { label: 'Distance to the source', unit: 'm', min: 0, max: 2 }, y: { label: 'Time until the dose is reached (min)', unit: 'min', min: 0, max: 300 }, series: [{ name: '20 mSv', pts: a }, { name: '50 mSv', pts: b }], rings: [{ s: 1, x: 1, text: '1 m', value: fx(F.at(b, 1), 0) + ' min' }] },
        words: 'At ' + F.n(1, 0, 'm') + ' the dose rate is ' + F.n(rate(1, 0), 0, 'mSv/h') + '. The alarm sounds after ' + F.n(F.at(a, 1), 0, 'min') + ', and ' + F.n(50, 0, 'mSv') + ' is reached after ' + F.n(F.at(b, 1), 0, 'min') + '. At ' + F.n(0.5, 1, 'm') + ' these times are ' + F.n(F.at(a, 0.5), 0) + ' and ' + F.n(F.at(b, 0.5), 0, 'min') + ', at ' + F.n(2, 0, 'm') + ' ' + F.n(F.at(a, 2), 0) + ' and ' + F.n(F.at(b, 2), 0, 'min') + '.',
      };
    },
  });
  BL.figure({
    lesson: 'hpemergency', section: 'Dispersion, meteorology and dose projection', after: 2, lab: null,
    caption: 'Air concentration at the ground under a Gaussian plume: a steady 1 000 000 Bq/s in a wind of 2 m/s, released at the ground or at 30 m. The spread is 80 m across and 40 m up at 1 km, taken as proportional to distance. Close to the high release the plume is still above the people.',
    draw: F => {
      const C = h => x => 1e6 / (Math.PI * 2 * 80 * x * 40 * x) * Math.exp(-h * h / (2 * 1600 * x * x)), a = F.curve(C(0), 0.1, 3, 145), b = F.curve(C(30), 0.16, 3, 160), p = F.peak(b);
      return {
        chart: { x: { label: 'Distance downwind', unit: 'km', min: 0, max: 3 }, y: { label: 'Concentration (Bq/m³)', unit: 'Bq/m³', min: 1, max: 1e4, log: true }, series: [{ name: 'Ground release', pts: a }, { name: '30 m release', pts: b }], rings: [{ s: 1, x: p[0], text: 'highest', value: fx(p[1], 0) + ' Bq/m³' }] },
        words: 'The release at ' + F.n(30, 0, 'm') + ' gives its highest value, ' + F.n(p[1], 0, 'Bq/m³') + ', at ' + F.n(10 * Math.round(100 * p[0]), 0, 'm') + '. At ' + F.n(200, 0, 'm') + ' it gives only ' + F.n(F.at(b, 0.2), 0, 'Bq/m³') + ', where the release at the ground gives ' + F.n(10 * Math.round(F.at(a, 0.2) / 10), 0, 'Bq/m³') + '. At ' + F.n(3, 0, 'km') + ' the height hardly matters: ' + F.n(F.at(b, 3), 1) + ' against ' + F.n(F.at(a, 3), 1, 'Bq/m³') + '.',
      };
    },
  });

  // ---------------------------------------------------------------- hpaccidents
  BL.figure({
    lesson: 'hpaccidents', section: 'Fault trees, cut sets and common-cause failure', after: 2, lab: null,
    caption: 'Fault tree of two redundant interlocks. Each fails on 2 demands in 100, and 10% of these failures have a cause that takes both at once (beta factor 0.1). The common cause is a path of its own, past the AND gate.',
    draw: F => {
      const q = 0.02, be = 0.1, cc = be * q, one = (1 - be) * q, two = one * one, all = cc + two, s = v => { const e = Math.floor(Math.log10(v)); return fx(v / Math.pow(10, e), 1) + ' × ' + pow10(e); };
      return {
        svg: (w, k) => {
          const wide = w > 480, bw = wide ? 140 : (w - 32) / 3, bh = 42 * k, m = wide ? (w - 3 * bw - 90) / 2 : 6, xs = [m + bw / 2, w - m - bw * 1.5 - (wide ? 24 : 10), w - m - bw / 2], xa = (xs[1] + xs[2]) / 2, xt = (xs[0] + xa) / 2, tw = Math.min(220, w - 40);
          const top = 10, yo = top + bh + 28, ya = yo + 42, y3 = ya + 42;
          const node = (x, y, ww, a, c, t) => F.box(x - ww / 2, y, ww, bh, t, 4) + F.text(x, y + 17 * k, a, '', 'middle') + F.text(x, y + 34 * k, c, 'num', 'middle'), gate = (x, y, t) => F.box(x - 23, y - 12, 46, 24, 'steel', 12) + F.text(x, y + 4.5 * k, t, 'b', 'middle');
          let b = F.seg(xt, top + bh, xt, yo, 'k') + F.path('M' + xs[0] + ' ' + y3 + 'V' + yo + 'H' + xa + 'V' + ya, 'k') + F.path('M' + xs[1] + ' ' + y3 + 'V' + (ya + 22) + 'H' + xs[2] + 'V' + y3, 'k') + F.seg(xa, ya, xa, ya + 22, 'k');
          b += node(xt, top, tw, 'Both interlocks fail', s(all), 'body') + gate(xt, yo, 'OR') + gate(xa, ya, 'AND') + node(xs[0], y3, bw, wide ? 'Common cause' : 'Common', s(cc), 'f2') + node(xs[1], y3, bw, wide ? 'A, own cause' : 'A, own', s(one), 'f1') + node(xs[2], y3, bw, wide ? 'B, own cause' : 'B, own', s(one), 'f1');
          return { h: y3 + bh + 12, body: b };
        },
        words: 'Two failures from separate causes at the same time have a chance of ' + F.n(1e4 * two, 1) + ' in 10 000. The common cause has ' + F.n(1e4 * cc, 0) + ' in 10 000. Together that is ' + F.n(1e4 * all, 1) + ' in 10 000, ' + F.n(all / (q * q), 1) + ' times the ' + F.n(1e4 * q * q, 0) + ' in 10 000 of two fully independent interlocks.',
      };
    },
  });

  // ---------------------------------------------------------------- hpenviron
  BL.figure({
    lesson: 'hpenviron', section: 'Atmospheric dispersion', after: 2, lab: null,
    caption: 'Two slices across the plume of a release at 30 m, each 240 m wide and 120 m high. The first is near the stack, where the spread is 16 m across and 8 m up, the second at the place of the worked example, with 36 m and 18 m. The plume must spread before it reaches the people at the ground.',
    draw: F => {
      const W = 160, N = 80, px = 1.5, Hs = 30, c = (y, z, sy, sz) => 2e6 / (2 * Math.PI * sy * sz * 4) * Math.exp(-y * y / (2 * sy * sy)) * (Math.exp(-(z - Hs) * (z - Hs) / (2 * sz * sz)) + Math.exp(-(z + Hs) * (z + Hs) / (2 * sz * sz)));
      const im = (sy, sz) => { const a = new Float32Array(W * N); for (let j = 0; j < N; j++) for (let i = 0; i < W; i++) a[j * W + i] = Math.log10(Math.max(1e-6, c((i + 0.5 - W / 2) * px, (N - j - 0.5) * px, sy, sz))); return a; }, g1 = c(0, 0, 16, 8), g2 = c(0, 0, 36, 18), m1 = c(0, Hs, 16, 8), m2 = c(0, Hs, 36, 18);
      const pic = (sy, sz, g, title, note) => ({ w: W, h: N, data: im(sy, sz), lo: 0, hi: 3, map: 'dose', title: title, note: note, marks: [{ line: [0, N - Hs / px, 16, N - Hs / px], text: '30 m' }, { ring: [80, 78, 2] }, { line: [83, 76, 96, 70], text: fx(g, 0) + ' Bq/m³' }] });
      return {
        pictures: [pic(16, 8, g1, 'Near the stack', 'logarithmic, 1 to 1000 Bq/m³'), pic(36, 18, g2, 'At the receptor', 'the same scale of colour')],
        words: 'For ' + F.n(2, 0) + ' million becquerel per second and a wind of ' + F.n(4, 0, 'm/s') + ', the air at the ground (ring) holds about ' + F.n(g1, 0, 'Bq/m³') + ' near the stack and ' + F.n(g2, 0, 'Bq/m³') + ' at the receptor. At a height of ' + F.n(Hs, 0, 'm') + ' it is the other way round: ' + F.n(m1, 0) + ' and ' + F.n(m2, 0, 'Bq/m³') + '.',
      };
    },
  });

  // ---------------------------------------------------------------- hpexisting
  BL.figure({
    lesson: 'hpexisting', section: 'Radon: physics and units', after: 2, lab: null,
    caption: 'Growth of the progeny in closed air that holds pure radon at the start, in per cent of the radon activity. Equilibrium takes about three hours. In a ventilated room the air is replaced before that, so the equilibrium factor F stays below 1.',
    draw: F => {
      const R = [D().halfSec('Rn-222'), 3.05 * 60, 26.8 * 60, 19.9 * 60], t = F.curve(x => 4 * x * x, 0, 1, 60).map(p => p[1]), s = D().chainSeries(R, [1, 1, 1], [100, 0, 0, 0], t.map(x => x * 3600)), g = k => t.map((x, i) => [x, 100 * s.A[i][k] / s.A[i][0]]), a = g(1), b = g(2), c = g(3), Q = x => H().radonQuant(F.at(a, x), F.at(b, x), F.at(c, x), 100).F;
      return {
        chart: { x: { label: 'Time', unit: 'h', min: 0, max: 4 }, y: { label: 'Activity (% of the radon)', unit: '%', min: 0, max: 110 }, series: [{ name: 'Po-218', pts: a }, { name: 'Pb-214', pts: b }, { name: 'Bi-214', pts: c }], rings: [{ s: 2, x: 1, text: 'at 1 h', value: fx(F.at(c, 1), 0) + '%' }] },
        words: 'After ' + F.n(1, 0, 'h') + ' Po-218 has caught up, Pb-214 is at ' + F.n(F.at(b, 1), 0, '%') + ' and Bi-214 at ' + F.n(F.at(c, 1), 0, '%') + '. The equilibrium factor of this air is ' + F.n(Q(0.5), 2) + ' after ' + F.n(0.5, 1, 'h') + ', ' + F.n(Q(1), 2) + ' after ' + F.n(1, 0, 'h') + ' and ' + F.n(Q(3), 2) + ' after ' + F.n(3, 0, 'h') + '.',
      };
    },
  });

  // ---------------------------------------------------------------- hpwastetrans
  BL.figure({
    lesson: 'hpwastetrans', section: 'Waste classes, routes and decay storage', after: 3, lab: null,
    caption: 'Decay of stored waste from 2500 Bq/g to a release level of 100 Bq/g. The same two values are used for three nuclides, to compare them; real release levels differ. A factor of 25 always takes 4.6 half-lives, so the half-life decides if storage is a way out.',
    draw: F => {
      const c = n => F.curve(t => 2500 * Math.exp(-LN2 * t * 86400 / D().halfSec(n)), 0, 60, 90), a = c('I-131'), b = c('Y-90'), e = c('I-125'), xa = F.cross(a, 100), xb = F.cross(b, 100);
      return {
        chart: { x: { label: 'Time in the store', unit: 'd', min: 0, max: 60 }, y: { label: 'Activity concentration (Bq/g)', unit: 'Bq/g', min: 10, max: 10000, log: true }, series: [{ name: 'I-131', pts: a }, { name: 'Y-90', pts: b }, { name: 'I-125', pts: e }], levels: [{ y: 100, label: 'release level' }], rings: [{ s: 0, x: xa, text: '', value: fx(xa, 0) + ' d' }, { s: 1, x: xb, text: '', value: fx(xb, 0) + ' d' }] },
        words: 'Y-90 reaches the level after ' + F.n(xb, 0, 'd') + ', I-131 after ' + F.n(xa, 0, 'd') + '. I-125 is still at ' + F.n(F.at(e, 60), 0, 'Bq/g') + ' after ' + F.n(60, 0, 'd') + ' and needs ' + F.n(D().NUC['I-125'].t * Math.log2(25), 0, 'd') + '.',
      };
    },
  });

  // ---------------------------------------------------------------- hpmedicaluse
  BL.figure({
    lesson: 'hpmedicaluse', section: 'Radionuclide therapy and release of patients', after: 3, lab: null,
    caption: 'Dose that a partner collects at 1 m from a patient who gives 20 µSv/h on release, with an effective half-life of 5 days. The occupancy factor is the part of the time spent close by. Most of the dose comes in the first week.',
    draw: F => {
      const T = 5, tot = 20 * T * 24 / LN2 / 1000, c = o => F.curve(d => o * tot * (1 - Math.pow(0.5, d / T)), 0, 30, 90), a = c(0.5), b = c(0.25), x = F.cross(a, 1);
      return {
        chart: { x: { label: 'Time after release', unit: 'd', min: 0, max: 30 }, y: { label: 'Dose so far (mSv)', unit: 'mSv', min: 0, max: 2 }, series: [{ name: 'Occupancy 0.5', pts: a }, { name: 'Occupancy 0.25', pts: b }], levels: [{ y: 1, label: '1 mSv' }], rings: [{ s: 0, x: x, text: '1 mSv after', value: fx(x, 1) + ' d' }] },
        words: 'At an occupancy of ' + F.n(0.5, 1) + ' the partner reaches ' + F.n(1, 0, 'mSv') + ' after ' + F.n(x, 1, 'd') + ' and ends near ' + F.n(0.5 * tot, 2, 'mSv') + '. At ' + F.n(0.25, 2) + ' the total is ' + F.n(0.25 * tot, 2, 'mSv') + '. The first ' + F.n(7, 0, 'd') + ' bring ' + F.n(100 * F.at(b, 7) / (0.25 * tot), 0, '%') + ' of it.',
      };
    },
  });

  // ---------------------------------------------------------------- hpindustrial
  BL.figure({
    lesson: 'hpindustrial', section: 'Sizing the controlled area', after: 1, lab: 'hpdose-eloss',
    caption: 'The ground around an exposed Ir-192 source of 1.85 TBq, 600 m by 600 m, seen from above. The ring is where the air-kerma rate falls to 7.5 µGy/h. Right: the same source inside 25 mm of lead, with the scatter in the lead counted (published build-up factors) but none from ground and air.',
    draw: F => {
      const N = 128, m = 600 / N, ls = D().lineSet('Ir-192'), K = 1e3 * D().gammaK('Ir-192') * 1850, T = D().transmit(ls, 'lead', 2.5, true), r = k => Math.sqrt(k / 7.5), im = k => { const a = new Float32Array(N * N); for (let i = 0; i < N * N; i++) { const x = (i % N + 0.5 - N / 2) * m, y = (Math.floor(i / N) + 0.5 - N / 2) * m; a[i] = Math.log10(k / (x * x + y * y)); } return a; };
      const r0 = r(K), r1 = r(K * T);
      return {
        pictures: [
          { w: N, h: N, data: im(K), lo: 0, hi: 3.5, map: 'dose', title: 'Source in the open', note: 'logarithmic, 1 to 3000 µGy/h', marks: [{ ring: [64, 64, r0 / m], text: fx(r0, 0) + ' m' }] },
          { w: N, h: N, data: im(K * T), lo: 0, hi: 3.5, map: 'dose', title: 'Behind 25 mm of lead', note: 'the same scale of colour', marks: [{ ring: [64, 64, r1 / m], text: fx(r1, 0) + ' m' }] },
        ],
        words: 'In the open the boundary is ' + F.n(r0, 0, 'm') + ' from the source. Calculated line by line, the lead passes ' + F.n(100 * T, 1, '%') + ', and the boundary shrinks to ' + F.n(r1, 0, 'm') + '. Five half-value layers of 5 mm, a rule for thick lead, give ' + F.n(r0 / Math.sqrt(32), 0, 'm') + ', which is on the safe side. The distance falls only with the square root of the dose rate.',
      };
    },
  });

  // ---------------------------------------------------------------- hpnuclear
  BL.figure({
    lesson: 'hpnuclear', section: 'Accelerators: induced activity and operation', after: 2, lab: null,
    caption: 'Activity of three products during 30 h of beam and after it, in per cent of saturation, the most that this beam can make. The short-lived Mn-56 (2.58 h) and Na-24 (15.0 h) come close to saturation and then decay in hours or days. Co-60 (5.27 y) stays low, but it does not go away.',
    draw: F => {
      const c = T => F.curve(t => 100 * (1 - Math.pow(0.5, Math.min(t, 30) / T)) * Math.pow(0.5, Math.max(0, t - 30) / T), 0.5, 96, 191), a = c(2.58), b = c(15), e = c(D().halfSec('Co-60') / 3600);
      return {
        chart: { x: { label: 'Time', unit: 'h', min: 0, max: 96 }, y: { label: 'Activity (% of saturation)', unit: '%', min: 0.001, max: 300, log: true }, series: [{ name: 'Mn-56', pts: a }, { name: 'Na-24', pts: b }, { name: 'Co-60', pts: e }], zones: [{ x0: 0, x1: 30, label: 'beam on' }], rings: [{ s: 1, x: 30, text: '', value: fx(F.at(b, 30), 0) + '%' }] },
        words: 'When the beam stops, Mn-56 is at ' + F.n(F.at(a, 30), 0, '%') + ' of saturation, Na-24 at ' + F.n(F.at(b, 30), 0, '%') + ' and Co-60 at ' + F.n(F.at(e, 30), 3, '%') + '. One day later Na-24 is at ' + F.n(F.at(b, 54), 0, '%') + ' and Mn-56 at ' + F.n(F.at(a, 54), 2, '%') + '. Co-60 has not changed: it builds up over years of operation.',
      };
    },
  });
})();
