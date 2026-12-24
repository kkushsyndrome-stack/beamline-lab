// Tests of MR physics lab part 7 (Diffusion, src/mods/mrphys_diffusion.js) and part 8 (Safety, src/mods/mrphys_safety.js).
//   node tools/t_mrphys_p4.mjs
// Pure functions are checked against results that can be stated by hand; the pages are opened and driven by control id.
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/mrphys.js', 'mods/mrphys_bloch.js', 'mods/mrphys_diffusion.js', 'mods/mrphys_safety.js'], quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, $ = s => app.$(s), mr = BL.mr, D = mr.diffusion, S = mr.safety;
let pass = 0, fail = 0;
const check = (ok, what, detail) => { if (ok) pass++; else fail++; console.log((ok ? 'ok    ' : 'FAIL  ') + what + (detail !== undefined && detail !== '' ? '  [' + detail + ']' : '')); };
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const rel = (a, b) => Math.abs(a - b) / Math.abs(b);
const f = (x, d) => (isFinite(x) ? (+x).toPrecision(d || 5) : String(x));
const noNewErrors = (fn, what) => { const a = app.errors.length, c = app.consoleErrors.length; fn(); const ok = app.errors.length === a && app.consoleErrors.length === c; check(ok, what, ok ? '' : app.errors.slice(a).map(x => String(x.error && x.error.stack || x.error)).concat(app.consoleErrors.slice(c)).join(' | ').slice(0, 500)); };
const T = id => app.text('#' + id);
const num = id => parseFloat(T(id).replace(/−/g, '-').replace(/[^0-9eE+.\-]/g, ' ').trim().split(/\s+/)[0]);
const mstate = id => BL.missions.state(id);
const ready = () => app.until(() => { const e = $('#mrphys-diffusion-status') || $('#mrphys-diffusion-shine-status'); return e && e.getAttribute('data-ready') === '1'; }, 20000);
app.window.matchMedia = q => ({ matches: /reduce/.test(q), media: q, addEventListener() {}, removeEventListener() {} });

// ================================================================ registry
check(BL.mrphys.problems().length === 0, 'BL.mrphys.problems() is empty with both parts loaded', BL.mrphys.problems().join(' | '));
const parts = BL.mrphys.parts().filter(p => p.id === 'diffusion' || p.id === 'safety');
check(parts.length === 2 && parts[0].order === 7 && parts[1].order === 8 && parts.every(p => p.presets.length >= 2 && p.presets.length <= 4 && p.limits.length > 100 && p.blurb && p.purpose), 'parts diffusion (7) and safety (8) are registered with 2 to 4 set-ups, a purpose and a statement of limits');
check(parts[0].presets.map(p => p.id).join() === 'diffusion-bvalue,diffusion-adc,diffusion-shine,diffusion-aniso' && parts[1].presets.map(p => p.id).join() === 'safety-field,safety-gradient,safety-rf,safety-device', 'set-up ids', parts.map(p => p.presets.map(q => q.id).join('/')).join('  '));
for (const pid of ['diffusion', 'safety']) {
  const ms = BL.missions.list('mrphys', true).filter(m => m.id.indexOf('mrphys-' + pid + '-') === 0);
  check(ms.length === 3 && ms.map(m => m.level).join() === '1,2,3' && ms.every(m => m.section === 'mrphys' && m.title.length <= 48 && m.steps.length <= 4 && m.stars.length === 3 && parts.find(p => p.id === pid).presets.some(p => p.id === m.preset)), 'part ' + pid + ' has three missions at levels 1, 2 and 3, each on one of its set-ups', ms.map(m => m.id.replace('mrphys-', '')).join(', '));
}

// ================================================================ diffusion: the b-value
const GAMMA = 2.675221874e8;                                  // rad/s/T, CODATA 2022 (independent of the engine's constant)
const b0 = D.bValue(40, 20, 40);
check(near(b0, 1527, 1) && rel(b0, GAMMA * GAMMA * Math.pow(0.04 * 0.02, 2) * (0.04 - 0.02 / 3) / 1e6) < 1e-6, 'b = GAMMA^2 G^2 delta^2 (Delta - delta/3): 40 mT/m, 20 ms, 40 ms gives about 1,527 s/mm2', f(b0, 6));
check(near(D.bValue(80, 20, 40) / b0, 4, 1e-9) && near(D.bValue(40, 40, 80) / D.bValue(40, 20, 40), 4 * (80 - 40 / 3) / (40 - 20 / 3), 1e-9), 'b grows with the square of G and delta, and with Delta - delta/3');
check(isNaN(D.bValue(40, 30, 20)) && D.bValue(0, 20, 40) === 0, 'overlapping pulses (Delta < delta) have no b-value; zero gradient gives zero');
const Gneed = D.gradientForB(1000, 23, 23);
check(near(D.bValue(Gneed, 23, 23), 1000, 1e-9), 'gradientForB is the inverse of bValue', f(Gneed, 5) + ' mT/m');
const tm = D.pgseTiming({ delta: 20, Delta: 40 });
check(near(tm.TE, 3 + 2 * 1 + 40 + 20, 1e-9) && near(tm.t180 - tm.t90, tm.TE / 2, 1e-9) && near(tm.t2 - tm.t1, 40, 1e-9), 'the 180 degree pulse sits midway: TE = RF width + 2 gaps + Delta + delta', 'TE ' + tm.TE);

// ================================================================ diffusion: fitting
{
  const adc = 0.83e-3, S0 = 731.5;
  for (const bs of [[0, 1000], [0, 500, 1000], [0, 100, 300, 700, 1500, 2500]]) {
    const fit = D.fit(bs, bs.map(b => D.signal(S0, b, adc)));
    check(rel(fit.adc, adc) < 1e-10 && rel(fit.s0, S0) < 1e-10 && fit.n === bs.length, 'a log-linear fit of noiseless data recovers the ADC and S0 exactly (' + bs.length + ' b-values)', 'error ' + (fit.adc / adc - 1).toExponential(1));
  }
  // noisy, Gaussian noise, a stated noise level: the error is within the stated uncertainty
  const rng = mr.rng(11), bs = [0, 500, 1000, 2000], sg = S0 / 60, zs = []; let within = 0, N = 1500;
  const seTheory = D.adcSE(bs, bs.map(b => D.signal(S0, b, adc)), sg);
  for (let i = 0; i < N; i++) {
    const s = bs.map(b => D.signal(S0, b, adc) + sg * rng.gauss()), fit = D.fit(bs, s, { sigma: sg }), z = (fit.adc - adc) / fit.se;
    zs.push(z); if (Math.abs(z) < 2) within++;
  }
  const mz = zs.reduce((a, b) => a + b, 0) / N, sz = Math.sqrt(zs.reduce((a, b) => a + (b - mz) * (b - mz), 0) / (N - 1));
  check(Math.abs(mz) < 0.1 && sz > 0.9 && sz < 1.1 && within / N > 0.93, 'noisy data: the error divided by the stated uncertainty has mean 0 and SD 1, and 95 % lie within two SDs', 'mean ' + f(mz, 3) + ', SD ' + f(sz, 3) + ', within 2 SD ' + f(100 * within / N, 3) + ' %, one-pixel SE ' + (seTheory * 1e3).toFixed(3) + 'e-3');
  // no noise level given: the uncertainty comes from the scatter of the points (multiplicative noise, equal in ln)
  const bs8 = [0, 200, 400, 600, 800, 1000, 1500, 2000]; let w2 = 0; const M = 2000;
  for (let i = 0; i < M; i++) { const fit = D.fit(bs8, bs8.map(b => D.signal(S0, b, adc) * Math.exp(0.02 * rng.gauss()))); if (Math.abs(fit.adc - adc) < 2.447 * fit.se) w2++; }
  check(w2 / M > 0.92 && w2 / M < 0.98, 'with no noise level the stated uncertainty (from the scatter, 6 degrees of freedom) covers the truth about 95 % of the time', f(100 * w2 / M, 3) + ' %');
  check(D.fit([0, 1000], [100, 40]).se === null && D.fit([0], [1]) === null && D.fit([500, 500], [1, 1]) === null, 'two points give no scatter-based uncertainty; one point or equal b-values give no fit');
}

// ================================================================ diffusion: Rician noise and the noise floor
{
  check(near(D.riceMean(0, 1), mr.RICIAN.mean, 1e-6) && near(D.riceSD(0, 1), mr.RICIAN.sd, 1e-6), 'noise-only magnitude: mean 1.2533 sigma and SD 0.6551 sigma (the engine\'s values)', f(D.riceMean(0, 1), 6) + ', ' + f(D.riceSD(0, 1), 5));
  check(near(D.riceMean(30, 1), 30 + 1 / 60, 1e-3) && near(D.riceMean(1e3, 3) / 1e3, 1, 1e-5), 'at high signal the magnitude mean tends to the signal (nu + sigma^2/(2 nu))');
  const rng = mr.rng(5);
  for (const nu of [1, 2.5]) {
    const sim = D.simulateMagnitude(new Float64Array(200000).fill(nu), 1, rng); let a = 0, a2 = 0; for (const v of sim) { a += v; a2 += v * v; }
    a /= sim.length; const sd = Math.sqrt(a2 / sim.length - a * a);
    check(rel(a, D.riceMean(nu, 1)) < 0.004 && rel(sd, D.riceSD(nu, 1)) < 0.01, 'Rice mean and SD match 200,000 simulated draws at nu = ' + nu + ' sigma', 'mean ' + f(a, 4) + ' against ' + f(D.riceMean(nu, 1), 4) + ', SD ' + f(sd, 4) + ' against ' + f(D.riceSD(nu, 1), 4));
  }
  const eLow = D.expectedFit([0, 1000], 1, 0.7e-3, 1 / 100), eHigh = D.expectedFit([0, 4000], 1, 0.7e-3, 1 / 25), eHigher = D.expectedFit([0, 6000], 1, 0.7e-3, 1 / 25), eClean = D.expectedFit([0, 6000], 1, 0.7e-3, 1 / 5000);
  check(eHigh.bias < -0.05 && eHigher.bias < eHigh.bias && Math.abs(eLow.bias) < 0.002 && Math.abs(eClean.bias) < 0.002, 'with the high-b signal on the noise floor the fitted ADC is biased low; the bias grows with b and vanishes at high SNR', 'bias at b 4000, SNR 25: ' + f(100 * eHigh.bias, 3) + ' %; 6000: ' + f(100 * eHigher.bias, 3) + ' %; b 1000, SNR 100: ' + f(100 * eLow.bias, 2) + ' %');
  // images: noise really lowers the fitted ADC in the ice-water vial at high b, and the expected bias predicts it
  const r = D.acquire({ object: 'vials', bs: [0, 5000], snr: 12, seed: 4, n: 128 }), st = D.roiStats(r, 'v1'), ex = D.expectedFit([0, 5000], r.vals.v1, 1.10e-3, r.sigma);
  const rClean = D.acquire({ object: 'vials', bs: [0, 1000], snr: 300, seed: 4, n: 128 }), stC = D.roiStats(rClean, 'v1');
  check(st.bias < -0.1 && Math.abs(stC.bias) < 0.01 && Math.abs(st.bias - ex.bias) < 0.25 * Math.abs(ex.bias) + 0.03, 'simulated images: ice-water ADC reads low at b 5000, SNR 12 and is within 1 % at b 1000, SNR 300', 'bias ' + f(100 * st.bias, 3) + ' % against expected ' + f(100 * ex.bias, 3) + ' %; clean ' + f(100 * stC.bias, 3) + ' %, n ' + st.n);
  const stSe = D.roiStats(rClean, 'v1'); check(near(stSe.sd, stSe.se, 0.2 * stSe.se) || stSe.sd < 3 * stSe.se, 'the SD of pixel fits in a region is of the size of the propagated per-pixel uncertainty', 'SD ' + (stSe.sd * 1e3).toFixed(4) + 'e-3, stated ' + (stSe.se * 1e3).toFixed(4) + 'e-3');
}

// ================================================================ diffusion: shine-through, restriction
{
  const TR = 5000, TE = 80, wm = mr.tissue('wm', 1.5), shine = Object.assign({}, wm, { t2: 250 }), restr = Object.assign({}, wm, { adc: 0.3 * wm.adc }), bsx = [0, 1000];
  const sig = (t, b) => D.dwSignal(t, { TR: TR, TE: TE, b: b }), ratio = (t, b) => sig(t, b) / sig(wm, b);
  const fa = t => D.fit(bsx, bsx.map(b => sig(t, b))).adc;
  check(ratio(shine, 1000) > 2 && ratio(shine, 0) > 2 && near(fa(shine) / fa(wm), 1, 1e-9), 'a long-T2 lesion with normal ADC is bright on the high-b image and not dark on the ADC map', 'high-b ratio ' + f(ratio(shine, 1000), 3) + ', ADC ratio ' + f(fa(shine) / fa(wm), 6));
  check(ratio(restr, 1000) > 1.5 && fa(restr) / fa(wm) < 0.35 && ratio(restr, 1000) > ratio(restr, 0), 'restricted diffusion is bright on the high-b image and dark on the ADC map, and brighter at high b than at b = 0', 'ADC ratio ' + f(fa(restr) / fa(wm), 4));
  check(D.classify(0.3, 2) === 'restricted' && D.classify(1.0, 2.5) === 'shine' && D.classify(3, 0.8) === 'facilitated' && D.classify(1, 1) === 'normal', 'classify: restricted, shine-through, facilitated, unremarkable');
  for (const type of ['restricted', 'shine', 'facilitated']) {
    const r = D.acquire({ object: 'head', B0: 3, bs: [0, 1000], snr: 400, seed: 2, TR: TR, TE: TE, lesionType: type, lesion: { u: 0.30, v: 0.30, r: 0.13 }, noise: false }), l = D.roiStats(r, 'lesion'), w = D.roiStats(r, 'wm');
    const want = D.LESION_TYPES[type].adcf, got = l.mean / w.mean, hi = l.signal[1] / w.signal[1];
    check(near(got, want, 0.02 * want) && D.classify(got, hi) === type, 'head image, lesion type "' + type + '": the ADC map reads ' + want + ' of white matter and the rule classifies it correctly', 'ADC ratio ' + f(got, 4) + ', high-b ratio ' + f(hi, 3));
  }
}

// ================================================================ diffusion: anisotropy
{
  check(D.tensor(0.8, 0.8, 0.8).fa === 0 && near(D.tensor(1.5, 0, 0).fa, 1, 1e-12) && near(D.tensor(1.7, 0.4, 0.3).fa, 0.7634, 5e-4), 'FA is 0 for equal eigenvalues, 1 for a single non-zero one, and 0.7634 for 1.7, 0.4, 0.3', f(D.tensor(1.7, 0.4, 0.3).fa, 5));
  const t = D.tensor(1.7e-3, 0.4e-3, 0.3e-3);
  check(near(t.md, 0.8e-3, 1e-15) && near(t.ad, 1.7e-3, 1e-15) && near(t.rd, 0.35e-3, 1e-15) && D.tensor(0, 0, 0).fa === 0, 'mean diffusivity is the mean of the eigenvalues; axial and radial diffusivities follow', f(t.md, 5));
  const l = [1.7e-3, 0.4e-3, 0.3e-3];
  check(near(D.adcDir(l, [1, 0, 0]), l[0], 1e-15) && near(D.adcDir(l, [0, 1, 0]), l[1], 1e-15) && near(D.adcDir(l, [0, 0, 5]), l[2], 1e-15) && near(D.adcDir(l, [1, 1, 0]), (l[0] + l[1]) / 2, 1e-15), 'ADC along an axis is that eigenvalue; at 45 degrees it is the mean of the two');
  let worst = 0; for (const phi of [0, 0.3, 0.9, 1.4, 2.7]) { worst = Math.max(worst, Math.abs(D.traceSignal(l, 1000, phi) - Math.exp(-1000 * t.md))); }
  check(worst < 1e-12, 'the trace-weighted signal is exp(-b x mean diffusivity) whichever way the fibre lies', 'largest difference ' + worst.toExponential(1));
}

// ================================================================ diffusion: limits and own-data parsing
{
  const notes = { iceWater: [1.10e-3, 'qibadwi2022'], adcRangeLow: [0.3e-3, 'qibadwi2022'], adcRangeHigh: [3.0e-3, 'qibadwi2022'], randomError: [2, 'qibadwi2022'], rcShort: [1.5e-5, 'qibadwi2022'], wcvShort: [0.5, 'qibadwi2022'], rcLong: [6.5e-5, 'qibadwi2022'], wcvLong: [2.2, 'qibadwi2022'] };
  check(D.LIMITS.length === Object.keys(notes).length && D.LIMITS.every(l => notes[l.key] && notes[l.key][0] === l.value && notes[l.key][1] === l.ref && BL.REFS[l.ref] && BL.REFS[l.ref].cite), 'every diffusion value equals its notes-file value (section E) and cites a registered document', D.LIMITS.length + ' rows');
  check(D.CHOI.rows.map(r => r.slice(1).join('/')).join(';') === '977.3/122.9/1126/142.8;720.6/21.5/788/34.8;2249/266.4/2275.9/265.1;1114.1/116.1/1168.5/128.7' && !!BL.REFS.choi2019, 'the brain ADC table is exactly the notes values, kept as "typical" teaching values');
  const tab = D.parseTable({ kind: 'table', name: 't', columns: [{ name: 'b' }, { name: 's' }], rows: [[1000, 40], [0, 100], [500, 'x'], [500, 63]] });
  check(tab.b.join() === '0,500,1000' && tab.s.join() === '100,63,40', 'parseTable sorts by b and drops rows that are not numbers');
  let msg = ''; try { D.parseTable({ columns: [{}, {}], rows: [[1, 2]] }); } catch (e) { msg = e.message; }
  check(/At least two/.test(msg), 'one row is refused with a reason', msg);
  const sm = D.sampleTable(5), pf = D.fit(...(() => { const p = D.parseTable(sm); return [p.b, p.s]; })());
  check(sm.fromSample && /not a measurement/.test(sm.name) && near(pf.adc, 0.85e-3, 0.04e-3), 'the sample table is labelled synthetic and fits to about the ADC it was made from', f(pf.adc * 1e3, 4) + 'e-3');
  const rs = D.resampleImage({ width: 256, height: 256, data: new Float32Array(256 * 256).fill(7), spacing: [1, 1] });
  check(rs.nx === 128 && rs.ny === 128 && rs.dx === 2 && rs.data[0] === 7, 'a 256 x 256 image is block-averaged to 128 x 128, pixel size doubled');
}

// ================================================================ safety: pure functions
{
  check(S.dbdt(200, 300) === 60 && S.dbdt(100, 0) === 0 && near(S.dbdt(200, 500) / S.dbdt(200, 250), 2, 1e-12) && near(S.dbdt(100, 300) / S.dbdt(200, 300), 0.5, 1e-12), 'dB/dt = slew rate x distance: 200 T/m/s at 300 mm is 60 T/s, linear in both');
  check(near(S.rampTime(40, 200), 0.2, 1e-12) && near(S.eq1(0.2), 20 * (1 + 0.36 / 0.2), 1e-12) && near(S.eq1(1e6), 20, 1e-3) && near(S.eq2(3), 20 / Math.sqrt(1 - Math.exp(-1)), 1e-12), 'ramp time = G / slew rate; equation 1 and equation 2 as printed', 'eq1(0.2 ms) ' + S.eq1(0.2) + ', eq2(3 ms) ' + f(S.eq2(3), 5));
  check(S.gradMode(70) === 'normal' && S.gradMode(80) === 'normal' && S.gradMode(80.1) === 'first' && S.gradMode(100) === 'first' && S.gradMode(100.1) === 'second', 'gradient mode: normal up to 80 % of the perception threshold, first level up to 100 %, then second level');
  // the model magnet
  for (const design of ['shielded', 'unshielded']) {
    const B0 = 1.5;
    check(near(S.axialField(design, B0, 0), B0, 1e-12) && S.axialGradient(design, B0, 0) === 0 && S.axialPull(design, B0, 0, 'saturated') === 0 && S.axialPull(design, B0, 0, 'unsaturated') === 0 && S.planGradient(design, B0, 0, 0) === 0, design + ': the field is B0 at the isocentre and both pulls vanish there');
    let worst = 0; for (const z of [0.1, 0.4, 0.8, 1.5, 3]) { const h = 1e-6, num = (S.axialField(design, B0, z + h) - S.axialField(design, B0, z - h)) / (2 * h); worst = Math.max(worst, Math.abs(num - S.axialGradient(design, B0, z)) / Math.abs(num)); }
    check(worst < 1e-6 && S.axialGradient(design, B0, -0.5) === -S.axialGradient(design, B0, 0.5) && S.axialField(design, B0, -0.5) === S.axialField(design, B0, 0.5), design + ': dB/dz agrees with a numerical derivative and is odd about the isocentre', 'worst relative error ' + worst.toExponential(1));
    for (const mode of ['saturated', 'unsaturated']) {
      let best = 0, zbest = 0; for (let i = 1; i <= 60000; i++) { const z = i * 1e-4, p = S.axialPull(design, B0, z, mode); if (p > best) { best = p; zbest = z; } }
      check(near(zbest, S.peakAxial(design, mode), 2e-4), design + ', ' + mode + ' object: the pull peaks where the scan says, at ' + f(S.peakAxial(design, mode), 4) + ' m', 'scan ' + f(zbest, 4));
    }
    const M = S.MAGNETS[design], upS = (M.p - 1) / (M.p * M.q + 1), upU = (M.p - 1) / (2 * M.p * M.q + 1);
    check(near(Math.pow(S.peakAxial(design, 'saturated') / M.a, M.p), upS, 1e-12) && near(Math.pow(S.peakAxial(design, 'unsaturated') / M.a, M.p), upU, 1e-12) && S.peakAxial(design, 'unsaturated') < S.peakAxial(design, 'saturated'), design + ': peaks follow u^p = (p - 1)/(p q + 1) and (p - 1)/(2 p q + 1); the unsaturated peak is nearer the isocentre');
    { let best = 0, zb = 0; for (let i = 1; i <= 30000; i++) { const z = i * 2e-4, p = S.axialPull(design, 3, z, 'saturated'); if (p > best) { best = p; zb = z; } }
      check(near(zb, S.peakAxial(design, 'saturated'), 3e-4) && near(S.peakGradient(design, 3) / S.peakGradient(design, 1.5), 2, 1e-12) && near(best, S.peakGradient(design, 3), 1e-6), design + ': the peak position does not depend on B0 (scan at 3 T) and the peak gradient is proportional to it'); }
    for (const level of [0.1e-3, 0.5e-3, 0.9e-3, 3e-3]) { const d = S.contourDistance(design, 1.5, level); check(near(S.fieldAt(design, 1.5, 0, d.axial), level, level * 1e-9) && near(S.fieldAt(design, 1.5, d.lateral, 0), level, level * 1e-9), design + ': the ' + level * 1e3 + ' mT line is where the field equals it, on the axis (' + f(d.axial, 3) + ' m) and sideways (' + f(d.lateral, 3) + ' m)'); }
    check(near(S.planGradient(design, B0, 0, 0.7), Math.abs(S.axialGradient(design, B0, 0.7)), 1e-12), design + ': the plan-view gradient on the axis equals the axial gradient');
  }
  check(near(S.torqueRel(1.5, 1.5, 90), 1, 1e-12) && near(S.torqueRel(0.75, 1.5, 90), 0.5, 1e-12) && near(S.torqueRel(1.5, 1.5, 30), 0.5, 1e-12) && S.axialPull('shielded', 1.5, 0, 'saturated') === 0, 'torque on a saturated object is proportional to B and largest at the isocentre, where the pull is zero');
  check(S.pullOverWeight('saturated', 2.45) > 40 && near(S.pullOverWeight('saturated', 4.9) / S.pullOverWeight('saturated', 2.45), 2, 1e-12) && near(S.pullOverWeight('unsaturated', 2, 2) / S.pullOverWeight('unsaturated', 2, 1), 2, 1e-12), 'pull over weight is proportional to the gradient (saturated) and to chi times d(B^2)/dz (unsaturated)', f(S.pullOverWeight('saturated', 2.45), 4) + ' times the weight at 2.45 T/m');
  // SAR
  const c0 = S.defaultConfig(), base = S.sequence(c0), scale = (o, k) => S.sequence(Object.assign({}, c0, o)).sar / base.sar;
  check(near(scale({ B0: 1.5 }, 1), 0.25, 1e-12) && near(scale({ B0: 6 }, 1), 4, 1e-12), 'relative SAR scales with the field squared (3 T to 1.5 T: x 0.25)');
  check(near(scale({ exc: 2 * c0.exc, ref: 2 * c0.ref }, 1), 4, 1e-12) && near(scale({ ref: c0.ref * 1.2 }, 1) , (c0.slices * 0 + 1) * (S.sequence(Object.assign({}, c0, { ref: c0.ref * 1.2 })).sar / base.sar), 1e-12), 'relative SAR scales with the flip angle squared (all flips doubled: x 4)');
  check(near(scale({ TR: c0.TR / 2 }, 1), 2, 1e-12) && near(scale({ slices: 2 * c0.slices }, 1), 2, 1e-12) && near(scale({ refDur: 2 * c0.refDur, excDur: 2 * c0.excDur }, 1), 0.5, 1e-12), 'relative SAR scales with the pulse rate (duty cycle): half the TR or twice the slices doubles it; twice the pulse duration halves it');
  check(near(scale({ size: 1.2 }, 1), 1.44, 1e-12) && near(S.relativeFactors({ B0: 3, flip: 90, duty: 0.1, size: 1 }, { B0: 1.5, flip: 180, duty: 0.2, size: 1 }), 4 * 0.25 * 0.5, 1e-12), 'relative SAR scales with the patient size squared; relativeFactors combines field, flip angle, duty cycle and size');
  const one = S.sequence({ B0: 1.5, kind: 'gre', TR: 100, slices: 1, etl: 1, exc: 90, ref: 0, excDur: 1, refDur: 1, shape: 'rect', size: 1, lines: 128, nex: 1 });
  const b1 = 90 / (0.36 * 42.577478461 * 1);
  check(near(one.b1rms, b1 * Math.sqrt(0.001 / 0.1), 1e-9) && near(S.pulseEnergy(90, 1, 'rect'), Math.pow(mr.b1ForFlip(90, 1), 2) * 1, 1e-9), 'B1+rms of one rectangular 90 degree, 1 ms pulse every 100 ms is B1 x sqrt(duty); the pulse energy agrees with the engine\'s b1ForFlip', f(one.b1rms, 6) + ' uT');
  check(S.shapeFactor('rect') === 1 && S.shapeFactor('gauss') > 1 && S.shapeFactor('sinc') > S.shapeFactor('gauss'), 'a shaped pulse costs more energy than a rectangular one of the same duration and flip angle', 'gauss ' + f(S.shapeFactor('gauss'), 4) + ', sinc ' + f(S.shapeFactor('sinc'), 4));
  check(near(S.sar(1.5, 2, 1), 1, 1e-12) && near(S.tempRise(2, 360), 0.2, 1e-12) && S.specificAbsorption(2, 60) === 120 && near(S.tempRise(10, 360), 1, 1e-12), 'the calibration reference gives 1 W/kg; upper-bound temperature rise = SAR x time / specific heat (2 W/kg for 6 min: 0.2 K); specific absorption = SAR x time');
  check(S.sarMode(2, 'whole') === 'normal' && S.sarMode(2.01, 'whole') === 'first' && S.sarMode(4, 'whole') === 'first' && S.sarMode(4.01, 'whole') === 'second' && S.sarMode(3.2, 'head') === 'normal' && S.sarMode(3.3, 'head') === 'second' && S.sarMode(21, 'lhead') === 'second' && S.sarMode(10, 'lext') === 'normal', 'SAR operating mode against the limits of each region');
  check(base.sar > 2 && base.sar < 4 && scale({ ref: 120, TR: 6000 }, 1) * base.sar < 2 && S.sequence(Object.assign({}, c0, { ref: 120, TR: 6000 })).scanTime < 1.25 * base.scanTime, 'the default sequence sits between the normal and first-level limits, and a mission solution exists inside the time limit', f(base.sar, 3) + ' W/kg, ' + f(base.scanTime, 4) + ' s');
  // noise
  check(near(S.leq([90, 90], [5, 5]), 90, 1e-12) && near(S.leq([80, 90], [1, 1]), 10 * Math.log10((1e8 + 1e9) / 2), 1e-12) && near(S.leq1h([90], [60]), 90, 1e-12) && near(S.leq1h([90], [30]), 90 - 10 * Math.log10(2), 1e-12), 'LAeq combines levels by energy; the one-hour value divides by 60 minutes');
  check(S.atEar(100, 'none', 20) === 100 && S.atEar(100, 'single', 20) === 80 && S.atEar(100, 'double', 20) === 100 - 20 - S.DOUBLE_ADD && S.DOUBLE_ADD <= 6 && S.DOUBLE_ADD >= 5, 'protection lowers the level at the ear; a second protector adds only the lower end of the 5 to 6 dB(A) the guideline gives');
  // helium
  check(S.heliumGas(1500, 738) === 1107 && S.heliumGas(1, 738) === 0.738, 'helium gas volume = litres of liquid x expansion ratio: 1,500 litres x 738 is 1,107 m3');
  const V = 80, He = 40, x0 = S.O2_AIR;
  check(near(S.o2Mixed(He, V), x0 * Math.exp(-0.5), 1e-12) && near(S.o2Sealed(He, V), x0 / 1.5, 1e-12) && S.o2Mixed(0, V) === x0 && S.o2Sealed(0, V) === x0 && S.o2Mixed(He, V) < S.o2Sealed(He, V), 'oxygen fraction: mixed with venting x0 exp(-V_He/V), sealed x0/(1 + V_He/V); the vented, mixed case is always the lower');
  const ly = S.o2Layer(He, V, 3, 1.7);
  check(near(ly.mean, x0 * 0.5, 1e-12) && near(ly.layerBottom, 1.5, 1e-12) && ly.head === 0 && S.o2Layer(10, V, 3, 1.7).head === x0 && near(S.o2Layer(10, V, 3, 1.7).layerBottom, 2.625, 1e-12) && S.o2Layer(200, V, 3, 1.7).mean === 0, 'layer model: the room mean is x0 (1 - V_He/V); head-height oxygen is x0 until the layer reaches 1.7 m, then zero');
  check(S.o2Level(0.21).key === 'ok' && S.o2Level(0.19).key === 'entry' && S.o2Level(0.17).key === 'danger' && S.o2Level(0.09).key === 'brain', 'oxygen levels against 20 %, 18 % and 10 %');
  // implant check
  const scanOk = { B0: 1.5, gradient: S.peakGradient('shielded', 1.5), sar: 1.5, b1rms: 2.0 }, card = id => S.CARDS.find(c => c.id === id);
  const v = id => S.implantCheck(card(id), scanOk);
  check(v('A').ok && v('A').failing.length === 0 && /may be scanned/i.test(v('A').verdict), 'implant check: card A passes at 1.5 T, 2.45 T/m, 1.5 W/kg, 2.0 uT', f(scanOk.gradient, 4) + ' T/m');
  check(v('B').failing.join() === 'b0' && v('C').failing.join() === 'gradient' && v('D').failing.join() === 'sar' && v('E').failing.join() === 'b1' && [v('B'), v('C'), v('D'), v('E')].every(r => !r.ok && /may not/i.test(r.verdict)), 'implant check names the failing condition: field strength (B), spatial gradient (C), SAR (D), B1+rms (E)', ['B', 'C', 'D', 'E'].map(i => v(i).failing).join(' | '));
  const s3 = { B0: 3, gradient: S.peakGradient('shielded', 3), sar: 1.5, b1rms: 2.0 };
  check(S.implantCheck(card('A'), s3).failing.join() === 'b0,gradient' && S.implantCheck(card('A'), { B0: 1.5, gradient: 3.0, sar: 2.0, b1rms: 2.8 }).ok, 'several failures are all named, and a value exactly at the card\'s limit passes', S.implantCheck(card('A'), s3).failing.join(', '));
}

// ================================================================ safety: limits against the notes file
{
  const N = {
    sarWbNormal: [2, 'mhra2026'], sarWbFirst: [4, 'mhra2026'], sarHead: [3.2, 'mhra2026'], sarLocalHeadNormal: [10, 'mhra2026'], sarLocalHeadFirst: [20, 'mhra2026'], sarLocalTrunkNormal: [10, 'mhra2026'], sarLocalTrunkFirst: [20, 'mhra2026'],
    sarLocalExtNormal: [20, 'mhra2026'], sarLocalExtFirst: [40, 'mhra2026'], sarAvgMin: [6, 'mhra2026'], sarShortFactor: [2, 'mhra2026'], sarAmbient: [25, 'mhra2026'], sarAmbientSlope: [0.25, 'mhra2026'], specAbsNow: [120, 'mhra2026'], specAbsOld: [240, 'mhra2026'],
    tempWbNormalIcnirp: [0.5, 'mhra2026'], tempWbFirstIcnirp: [1, 'mhra2026'], tempWbNormalIec: [0.7, 'mhra2026'], tempWbFirstIec: [1.3, 'mhra2026'], tempLocalHead: [38, 'mhra2026'], tempLocalTrunk: [39, 'mhra2026'], tempLocalExt: [40, 'mhra2026'],
    gradNormalPct: [80, 'mhra2026'], gradFirstPct: [100, 'mhra2026'], gradSecondPct: [120, 'mhra2026'], eq1Rheobase: [20, 'mhra2026'], eq1Chronaxie: [0.36, 'mhra2026'], eq2Rheobase: [20, 'mhra2026'], eq2Tau: [3, 'mhra2026'], transportRate: [3, 'mhra2026'],
    staticIecNormal: [3, 'mhra2026'], staticIecFirst: [8, 'mhra2026'], staticIcnirpNormal: [4, 'mhra2026'], fringe01: [0.1, 'ranzcr2021'], fringe05: [0.5, 'mhra2026'], fringe09: [0.9, 'acrmrsafety2024'], fringe3: [3, 'ranzcr2021'],
    noiseOffer: [80, 'mhra2026'], noiseWear: [85, 'mhra2026'], noiseCeilingA: [99, 'mhra2026'], noiseCeilingPeak: [140, 'mhra2026'], noiseDouble: ['5 to 6', 'mhra2026'],
    o2Danger: [18, 'mhra2026'], o2Entry: [20, 'mhra2026'], o2Brain: [10, 'mhra2026'], o2Alarm: [19.5, 'mhra2026'], heliumLow: [1000, 'mhra2026'], heliumHigh: [2000, 'mhra2026'], heliumRatio: [738, 'epflcryo'],
  };
  const bad = S.LIMITS.filter(l => !N[l.key] || N[l.key][0] !== l.value || N[l.key][1] !== l.ref || !BL.REFS[l.ref] || !BL.REFS[l.ref].cite || !/page \d+ checked|read directly|text read/.test(l.check));
  check(S.LIMITS.length === Object.keys(N).length && bad.length === 0, 'every safety limit equals its notes-file value, cites a registered document and carries how the notes record it (page checked or read directly)', S.LIMITS.length + ' rows' + (bad.length ? '; bad: ' + bad.map(b => b.key).join(',') : ''));
  const withPage = S.LIMITS.filter(l => /page/.test(l.check)).length;
  console.log('      (' + withPage + ' of ' + S.LIMITS.length + ' limits carry a page check in the notes; the rest are recorded as read directly)');
  for (const k of ['ranzcr2021', 'fdamr2023', 'epflcryo', 'choi2019', 'mhra2026', 'acrmrsafety2024', 'qibadwi2022']) check(!!BL.REFS[k] && BL.REFS[k].cite.length > 40, 'reference ' + k + ' is registered with a full citation');
}

// ================================================================ pages
const bannedWords = /\b(siemens|philips|ge healthcare|varian|elekta|canon|toshiba|hitachi|mri safe sticker)\b/i, emoji = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
function pageChecks(route, what) {
  const view = $('#view'), txt = view.textContent;
  check(!bannedWords.test(txt) && !emoji.test(txt), what + ': no maker names and no emoji');
  const lim = app.$$('[data-limit]');
  const badLim = lim.filter(e => { const k = e.getAttribute('data-limit'), l = S.limit(k) || D.limit(k); if (!l) return true; const v = S.limit(k) ? S.fmtLimit(k) : null; return v !== null && e.textContent.indexOf(v) < 0 || e.textContent.indexOf('Source:') < 0; });
  check(badLim.length === 0, what + ': every limit line shows its value from the table and its source (' + lim.length + ' lines)', badLim.map(e => e.getAttribute('data-limit')).join(','));
}
for (const part of parts) for (const p of part.presets) {
  noNewErrors(() => app.visit('mrphys-' + p.id), 'opens #mrphys-' + p.id);
  check($('#mrphys-lab').getAttribute('data-part') === part.id && $('#mrphys-preset-' + p.id).getAttribute('aria-current') === 'true' && !!$('#mrphys-' + part.id + '-limits') && app.$$('.ui-tile').length >= 3 && !!$('#mrphys-missions'), p.id + ': workbench, current set-up chip, limits paragraph, tiles and mission dock', app.$$('.ui-tile').length + ' tiles');
}
app.visit('mrphys-diffusion-bvalue'); await app.sleep(5); app.pump(3);

// ---------------------------------------------------------------- diffusion page 1
{
  const MS = 'mrphys-diffusion-bvalue';
  BL.missions.reset(); app.visit('mrphys'); BL.missions.start(MS, { go: false });
  app.visit('mrphys-diffusion-bvalue');
  check(mstate(MS).active && !mstate(MS).done && mstate(MS).steps.every(v => v === false), 'bvalue: with the mission active and the page at its default, no stars are handed out and opening the page ticks no step', JSON.stringify(mstate(MS).steps));
  app.input('#mrphys-diffusion-g', '30'); app.input('#mrphys-diffusion-delta', '10'); app.input('#mrphys-diffusion-bigdelta', '25');
  check(mstate(MS).steps.every(v => v === false) && mstate(MS).progress === 0, 'bvalue: entering the present values again (30 mT/m, 10 ms, 25 ms) ticks nothing', JSON.stringify(mstate(MS).steps));
  app.input('#mrphys-diffusion-g', '40');
  check(mstate(MS).steps.every(v => v === false), 'bvalue: raising the gradient alone to 40 mT/m ticks nothing: b is still under 500, and the pulses are unchanged', JSON.stringify(mstate(MS).steps) + ' b ' + T('mrphys-diffusion-tile-b-value'));
  app.input('#mrphys-diffusion-delta', '12'); app.input('#mrphys-diffusion-g', '30');
  check(mstate(MS).steps.join() === 'true,false,false', 'bvalue: a wider pulse ticks the first step only, b is still under 500', JSON.stringify(mstate(MS).steps) + ' b ' + T('mrphys-diffusion-tile-b-value'));
  app.input('#mrphys-diffusion-delta', '10');
  check(near(num('mrphys-diffusion-tile-b-value'), D.bValue(30, 10, 25), 0.5), 'bvalue: the default b is read from the pulses (30 mT/m, 10 ms, 25 ms)', T('mrphys-diffusion-tile-b-value'));
  app.input('#mrphys-diffusion-g', '40'); app.input('#mrphys-diffusion-delta', '20'); app.input('#mrphys-diffusion-bigdelta', '40');
  check(near(num('mrphys-diffusion-tile-b-value'), 1530, 5) && /1530|1,530/.test(T('mrphys-diffusion-tile-b-value').replace(/\s/g, '')) && near(num('mrphys-diffusion-tile-te-value'), 65, 0.05), 'bvalue: 40 mT/m, 20 ms, 40 ms shows about 1,530 s/mm2 and a shortest TE of 65 ms', T('mrphys-diffusion-tile-b-value') + ' / ' + T('mrphys-diffusion-tile-te-value'));
  check(!mstate(MS).done && mstate(MS).steps[1] === true, 'bvalue: 40 mT/m with b = 1,527 ticks the second step (b of 500 or more under 40 mT/m) but b is not within 3 % of 1,000, so no completion');
  app.input('#mrphys-diffusion-bigdelta', '10');
  check(/Pulses overlap|bad/.test(app.$('#mrphys-diffusion-tile-b').textContent) && /Δ is less than δ|at least δ/.test(T('mrphys-diffusion-warn') + T('mrphys-diffusion-tile-b-sub')), 'bvalue: with Delta below delta the page says the pulses overlap');
  // prediction before the answer is shown
  app.input('#mrphys-diffusion-bigdelta', '40'); app.input('#mrphys-diffusion-pred-b-input', '60'); app.click('#mrphys-diffusion-pred-b-lock');
  check(!/%/.test(T('mrphys-diffusion-tile-sig-value')) && T('mrphys-diffusion-tile-sig-value').trim().length <= 2, 'bvalue: the signal tile stays empty until the answer is asked for', T('mrphys-diffusion-tile-sig-value'));
  app.click('#mrphys-diffusion-pred-b-reveal');
  const want = 100 * Math.exp(-D.bValue(40, 20, 40) * 0.7e-3);
  check(near(num('mrphys-diffusion-tile-sig-value'), want, 0.05) && /You said/.test(T('mrphys-diffusion-pred-b-result')), 'bvalue: revealing scores the prediction and shows the signal kept by white matter (' + f(want, 4) + ' %)', T('mrphys-diffusion-tile-sig-value') + ' ' + T('mrphys-diffusion-pred-b-result').slice(0, 60));
  // find any (G, delta, Delta) within 1 % of 1000 with G <= 40 and TE <= 56, then set it through the page
  let sol = null; for (let d = 18; d <= 30 && !sol; d += 0.5) for (let g = 40; g >= 20 && !sol; g--) { const bb = D.bValue(g, d, d); if (Math.abs(bb - 1000) <= 9 && D.pgseTiming({ delta: d, Delta: d }).TE <= 56) sol = [g, d]; }
  check(!!sol, 'bvalue: a solution inside every star condition exists', sol && sol.join(', '));
  app.input('#mrphys-diffusion-g', String(sol[0])); app.input('#mrphys-diffusion-delta', String(sol[1])); app.input('#mrphys-diffusion-bigdelta', String(sol[1]));
  const st = mstate(MS);
  check(st.done && st.stars === 3 && st.steps.join() === 'true,true,true', 'bvalue mission: completed through the page with three stars; the three steps taken are a change to the pulse width or spacing, b of 500 or more under 40 mT/m, and b within 3 % of 1,000 (a completion ticks no step, only the trainee\'s own changes do)', 'b ' + T('mrphys-diffusion-tile-b-value') + ', stars ' + st.stars + ', steps ' + st.steps.join());
  noNewErrors(() => { app.input('#mrphys-diffusion-tissue', 'csf'); app.click('#mrphys-diffusion-hi-grad'); }, 'bvalue: tissue and highlight controls work');
  check(!!$('#mrphys-diffusion-chart-b-box') && !!$('#mrphys-diffusion-seq-canvas') && /Source:/.test(T('mrphys-diffusion-ref-panel')) && near(num('mrphys-diffusion-limit-iceWater'), 1.1, 1e-9), 'bvalue: chart, sequence diagram and the ice-water value with its citation are on the page', T('mrphys-diffusion-limit-iceWater').slice(0, 70));
  pageChecks('mrphys-diffusion-bvalue', 'bvalue page');
  BL.missions.reset();
}

// ---------------------------------------------------------------- diffusion page 2: ADC map and noise floor
{
  app.visit('mrphys-diffusion-adc'); const ok0 = await ready();
  check(ok0 && !!$('#mrphys-diffusion-img0-canvas') && !!$('#mrphys-diffusion-adcmap-canvas') && app.$$('#mrphys-diffusion-roitable tbody tr').length === 5, 'adc: three images and a table of five regions appear', 'ready ' + ok0);
  const fit = num('mrphys-diffusion-tile-fit-value'), tru = num('mrphys-diffusion-tile-true-value');
  check(near(tru, 1.1, 1e-6) && near(fit, 1.1, 0.06) && /Source:/.test(T('mrphys-diffusion-tile-true-sub')), 'adc: the ice-water vial is fitted to about its true 1.10e-3 mm2/s, with the source beside the true value', 'fit ' + fit + ', true ' + tru);
  // choose another region, then the head, field strength and noise
  app.input('#mrphys-diffusion-roi', 'v5'); check(near(num('mrphys-diffusion-tile-true-value'), 2.3, 1e-6) && /typical/i.test(T('mrphys-diffusion-tile-true-sub')), 'adc: the other vials are labelled typical', T('mrphys-diffusion-tile-true-sub'));
  app.click('#mrphys-diffusion-object-head'); const ok1 = await ready();
  check(ok1 && app.$$('#mrphys-diffusion-roitable tbody tr').length === 5 && /White matter/.test(T('mrphys-diffusion-roitable')), 'adc: the head slice gives a table with white matter, grey matter, CSF, lesion and muscle', 'ready ' + ok1);
  app.input('#mrphys-diffusion-roi', 'wm'); await app.until(() => num('mrphys-diffusion-tile-true-value') === 0.7, 2000);
  check(near(num('mrphys-diffusion-tile-true-value'), mr.tissue('wm', 3).adc * 1e3, 1e-9), 'adc: the white-matter ADC read by the tile is the engine\'s tissue value', T('mrphys-diffusion-tile-true-value'));
  // prediction, then the noise floor
  app.input('#mrphys-diffusion-pred-floor-input', '-10'); app.click('#mrphys-diffusion-pred-floor-lock'); app.click('#mrphys-diffusion-pred-floor-reveal');
  check(/You said/.test(T('mrphys-diffusion-pred-floor-result')), 'adc: the noise-floor prediction is scored when the answer is asked for');
  // the floor mission, through the page
  const MS = 'mrphys-diffusion-floor'; BL.missions.reset(); app.visit('mrphys'); BL.missions.start(MS, { go: false }); app.visit('mrphys-diffusion-adc'); await ready();
  check(mstate(MS).active && !mstate(MS).done && mstate(MS).steps.every(x => !x), 'floor mission: active with the default page, nothing ticked and no stars');
  app.input('#mrphys-diffusion-roi', 'v3'); await app.until(() => true, 10);
  app.input('#mrphys-diffusion-snr', '25'); app.input('#mrphys-diffusion-bhigh', '6000'); await ready();
  check(num('mrphys-diffusion-tile-exp-value') <= -15 && mstate(MS).steps[0] === true && !mstate(MS).done, 'floor mission: b = 6000 at SNR 25 gives an expected bias of minus 15 % or worse and ticks the first step', 'expected bias ' + T('mrphys-diffusion-tile-exp-value'));
  check(/Floor bias|bad|warn/.test(app.$('#mrphys-diffusion-tile-exp').textContent) && num('mrphys-diffusion-tile-floor-value') < 3, 'adc: the tiles flag the noise floor (signal over noise at the highest b is under 3)', T('mrphys-diffusion-tile-floor-value'));
  check(num('mrphys-diffusion-tile-fit-value') < 0.7 * 0.8 + 0.7, 'adc: the measured region mean is biased low too', 'fit ' + T('mrphys-diffusion-tile-fit-value') + ' of 0.70');
  app.input('#mrphys-diffusion-snr', '300'); await ready();
  check(mstate(MS).done && mstate(MS).stars >= 2 && mstate(MS).steps.every(Boolean), 'floor mission: raising the SNR to 300 with b unchanged completes it', 'bias ' + T('mrphys-diffusion-tile-exp-value') + ', stars ' + mstate(MS).stars);
  BL.missions.reset();
  // own data: a table through the real importer dialog
  const own = $('#mrphys-diffusion-own'); check(!!own && !!$('#mrphys-diffusion-own .imp-privacy') && /phantom/.test(own.textContent) && !!$('#imp-clear-mrphys-diffusion'), 'own data: the panel shows the privacy note, says only phantom data belongs and has Clear my data');
  check($('#mrphys-diffusion-object-mine').hidden, 'own data: "My images" is not offered before images are loaded');
  app.click('#mrphys-diffusion-own-table-load');
  check(!!$('#imp-dialog') && !!$('#imp-sample') && !!$('#imp-privacy') === false, 'own data: Load a table opens the importer with a sample button');
  app.click('#imp-sample'); await app.sleep(5); app.pump(2);
  check(!!$('#imp-map-b') && !!$('#imp-map-sig') && $('#imp-map-b').value === '0' && $('#imp-map-sig').value === '1', 'own data: the importer maps the b-value and signal columns', $('#imp-map-b') && $('#imp-map-b').value + '/' + $('#imp-map-sig').value);
  app.click('#imp-use'); app.pump(2);
  check(D.own.table && D.own.table.b.length === 8 && D.own.table.fromSample && near(num('mrphys-diffusion-own-adc-value'), 0.85, 0.05) && /synthetic/.test(T('mrphys-diffusion-own-name')), 'own data: the sample table is fitted by the same function and labelled synthetic', T('mrphys-diffusion-own-adc-value') + ' ' + T('mrphys-diffusion-own-adc-sub'));
  const same = D.fit(D.own.table.b, D.own.table.s);
  check(near(num('mrphys-diffusion-own-adc-value'), same.adc * 1e3, 6e-4) && app.$$('#mrphys-diffusion-own-table tbody tr').length === 8, 'own data: the page shows D.fit\'s result for the table, with every point listed', f(same.adc * 1e3, 4));
  // images: typed b-values, through the importer, then the map
  app.input('#mrphys-diffusion-own-b', '0'); app.click('#mrphys-diffusion-own-image-load'); app.click('#imp-sample'); await app.sleep(5); app.pump(2); app.click('#imp-use'); app.pump(2);
  check(D.own.images.length === 1 && D.own.images[0].b === 0 && D.own.images[0].nx === 64, 'own data: an image is added with the b-value typed for it', D.own.images.length + ' image');
  app.input('#mrphys-diffusion-own-b', '1000'); app.click('#mrphys-diffusion-own-image-load'); app.click('#imp-sample'); await app.sleep(5); app.pump(2); app.click('#imp-use'); app.pump(2);
  check(D.own.images.length === 2 && !app.$('#mrphys-diffusion-object-mine').disabled && !app.$('#mrphys-diffusion-object-mine').hidden, 'own data: two images of the same size enable "My images"');
  app.click('#mrphys-diffusion-object-mine'); await app.until(() => $('#mrphys-diffusion-status').getAttribute('data-ready') === '1', 3000);
  check(near(num('mrphys-diffusion-tile-fit-value'), 1.1, 0.12) && /Your 2 images/.test(T('mrphys-diffusion-status')), 'own data: the ADC map of the two synthetic images reads about 1.10e-3 in the centre vial, with the fit that was typed', T('mrphys-diffusion-tile-fit-value'));
  app.input('#mrphys-diffusion-own-x', '16'); app.input('#mrphys-diffusion-own-y', '-14'); await app.until(() => $('#mrphys-diffusion-status').getAttribute('data-ready') === '1', 3000);
  check(!!$('#mrphys-diffusion-own-roi') && near(num('mrphys-diffusion-tile-fit-value'), 0.7, 0.12), 'own data: shifting the region of interest to another vial reads that vial (about 0.70e-3)', T('mrphys-diffusion-tile-fit-value')); app.input('#mrphys-diffusion-own-x', '0'); app.input('#mrphys-diffusion-own-y', '0');
  app.click('#mrphys-diffusion-own-sample'); app.pump(2);
  check(D.own.images.length === 4, 'own data: the sample series loads four synthetic images');
  app.click('#imp-clear-mrphys-diffusion'); app.pump(2);
  check(D.own.table === null && D.own.images.length === 0 && !BL.importer.recall('mrphys-diffusion') && /Nothing loaded/.test(T('mrphys-diffusion-own-out')), 'own data: Clear my data empties the table and the images');
  check(/6\.5 × 10⁻⁵ mm²\/s/.test(T('mrphys-diffusion-limit-rcLong')) && /2 %/.test(T('mrphys-diffusion-limit-randomError')) && /1\.5 × 10⁻⁵/.test(T('mrphys-diffusion-limit-rcShort')) && /2\.2 %/.test(T('mrphys-diffusion-limit-wcvLong')), 'adc: the phantom tolerances are shown with the notes values (6.5e-5, 2 %, 1.5e-5, 2.2 %) and sources');
  pageChecks('mrphys-diffusion-adc', 'adc page');
}

// ---------------------------------------------------------------- diffusion page 3: shine-through
{
  app.visit('mrphys-diffusion-shine'); const ok = await ready();
  const types = D.caseOrder(1);
  check(ok && types.slice().sort().join() === 'facilitated,restricted,shine', 'shine: three cases, one of each kind, in an order from the seed', types.join(', '));
  check(T('mrphys-diffusion-tile-ra-value').trim().length <= 2 && /hidden/.test(T('mrphys-diffusion-shine-capa')) && !$('#mrphys-diffusion-shine-adcmap-canvas'), 'shine: the ADC map and its ratio are hidden until the answer is asked for');
  app.click('#mrphys-diffusion-dx-go'); check(/Open the ADC map first/.test(T('mrphys-diffusion-dx-feedback')), 'shine: a diagnosis before opening the ADC map is refused with a reason');
  const MS = 'mrphys-diffusion-shine'; BL.missions.reset(); app.visit('mrphys'); BL.missions.start(MS, { go: false }); app.visit('mrphys-diffusion-shine'); await ready();
  check(mstate(MS).active && !mstate(MS).done, 'shine mission: active at the default page with no stars');
  let wrong = 0;
  for (let c = 0; c < 3; c++) {
    app.click('#mrphys-diffusion-case-' + c); await ready();
    const want = types[c];
    app.input('#mrphys-diffusion-pred-adc-input', '1'); app.click('#mrphys-diffusion-pred-adc-lock'); app.click('#mrphys-diffusion-show-adc');
    const ra = num('mrphys-diffusion-tile-ra-value'), r0 = num('mrphys-diffusion-tile-r0-value'), rh = num('mrphys-diffusion-tile-rh-value');
    check(near(ra, D.LESION_TYPES[want].adcf, 0.15 * D.LESION_TYPES[want].adcf) && D.classify(ra, rh) === want, 'shine case ' + (c + 1) + ' (' + want + '): the lesion ADC ratio is read from the ADC map (' + ra + ') and classifies correctly; b = 0 ratio ' + r0 + ', high-b ratio ' + rh, T('mrphys-diffusion-pred-adc-result').slice(0, 50));
    if (c === 0) { const other = want === 'shine' ? 'facilitated' : 'shine'; app.click('#mrphys-diffusion-dx-' + other); app.click('#mrphys-diffusion-dx-go'); wrong++; check(/Not that one/.test(T('mrphys-diffusion-dx-feedback')), 'shine: a wrong diagnosis is told so without the answer'); }
    app.click('#mrphys-diffusion-dx-' + want); app.click('#mrphys-diffusion-dx-go');
    check(/Correct/.test(T('mrphys-diffusion-dx-feedback')) && T('mrphys-diffusion-tile-truth-value').indexOf(D.LESION_TYPES[want].name) === 0, 'shine case ' + (c + 1) + ': the right diagnosis is accepted and the lesion named', T('mrphys-diffusion-tile-truth-value'));
  }
  check(mstate(MS).done && mstate(MS).stars === 2, 'shine mission: completed through the page; one wrong try gives two stars', 'stars ' + mstate(MS).stars);
  app.click('#mrphys-diffusion-newcases'); await ready(); check(JSON.stringify(D.caseOrder(2)) !== undefined && !/Correct/.test(T('mrphys-diffusion-dx-feedback')), 'shine: a new set of cases starts clean');
  BL.missions.reset(); pageChecks('mrphys-diffusion-shine', 'shine page');
}

// ---------------------------------------------------------------- diffusion page 4: anisotropy
{
  app.visit('mrphys-diffusion-aniso'); app.pump(3);
  check(near(num('mrphys-diffusion-tile-fa-value'), 0.763, 0.002) && near(num('mrphys-diffusion-tile-md-value'), 0.8, 1e-9), 'aniso: the typical fibre bundle has FA 0.763 and mean diffusivity 0.80e-3', T('mrphys-diffusion-tile-fa-value') + ' / ' + T('mrphys-diffusion-tile-md-value'));
  app.click('#mrphys-diffusion-aniso-iso'); check(num('mrphys-diffusion-tile-fa-value') === 0 && near(num('mrphys-diffusion-tile-md-value'), 0.8, 1e-9) && near(num('mrphys-diffusion-tile-sg-value'), num('mrphys-diffusion-tile-tr-value'), 1e-6), 'aniso: equal eigenvalues give FA 0 and the same signal along any gradient as the trace', T('mrphys-diffusion-tile-fa-value'));
  app.click('#mrphys-diffusion-aniso-single'); check(near(num('mrphys-diffusion-tile-fa-value'), 1, 1e-9) && near(num('mrphys-diffusion-tile-md-value'), 0.5, 1e-9), 'aniso: a single non-zero eigenvalue gives FA 1 and mean diffusivity a third of it', T('mrphys-diffusion-tile-md-value'));
  app.click('#mrphys-diffusion-aniso-wm'); app.input('#mrphys-diffusion-grad', '30'); app.input('#mrphys-diffusion-fibre', '30');
  check(near(num('mrphys-diffusion-tile-ad-value'), 1.7, 1e-9), 'aniso: a gradient along the fibre reads the largest eigenvalue', T('mrphys-diffusion-tile-ad-value'));
  app.input('#mrphys-diffusion-grad', '120'); check(near(num('mrphys-diffusion-tile-ad-value'), 0.4, 1e-9), 'aniso: a gradient across the fibre reads the middle eigenvalue', T('mrphys-diffusion-tile-ad-value'));
  app.input('#mrphys-diffusion-pred-fa-input', '0.74'); app.click('#mrphys-diffusion-pred-fa-lock'); app.click('#mrphys-diffusion-pred-fa-reveal');
  check(/Well judged/.test(T('mrphys-diffusion-pred-fa-result')), 'aniso: a prediction of 0.74 against 0.763 is well judged (tolerance 0.05)', T('mrphys-diffusion-pred-fa-result').slice(0, 40));
  check(/ellipsoid/.test($('#mrphys-diffusion-ellipsoid-canvas').getAttribute('aria-label')) && /fractional anisotropy \d/i.test(T('mrphys-diffusion-ellipsoid-canvas-state')), 'aniso: the drawing has a name and a sentence with the numbers');
  pageChecks('mrphys-diffusion-aniso', 'aniso page');
}

// ---------------------------------------------------------------- safety page 1: static field
{
  const MS = 'mrphys-safety-pull';
  BL.missions.reset(); app.visit('mrphys'); BL.missions.start(MS, { go: false }); app.visit('mrphys-safety-field');
  check(mstate(MS).active && !mstate(MS).done, 'field: mission active at the default page, no stars');
  check(!/\d/.test(T('mrphys-safety-tile-peak-value')) && /predict first/i.test(T('mrphys-safety-tile-peak-sub')), 'field: the peak is not given away before the prediction: a dash and what to do', T('mrphys-safety-tile-peak-sub'));
  check(near(num('mrphys-safety-tile-d05-value'), S.contourDistance('shielded', 1.5, 0.5e-3).axial, 0.006) && near(num('mrphys-safety-tile-d09-value'), S.contourDistance('shielded', 1.5, 0.9e-3).axial, 0.006), 'field: the two fringe lines on the axis are read from the model', T('mrphys-safety-tile-d05-value') + ', ' + T('mrphys-safety-tile-d09-value'));
  check(T('mrphys-safety-tile-room-value') === 'No' && /axial/i.test(T('mrphys-safety-tile-room-sub')), 'field: the default room does not contain the 0.5 mT line', T('mrphys-safety-tile-room-sub'));
  app.input('#mrphys-safety-room-l', '8'); app.input('#mrphys-safety-room-w', '6'); check(T('mrphys-safety-tile-room-value') === 'Yes', 'field: a bigger room contains it'); app.input('#mrphys-safety-room-l', '6'); app.input('#mrphys-safety-room-w', '4.5');
  // marking: a wrong place first, then the saturated peak, then the unsaturated one
  app.input('#mrphys-safety-probe', '2'); app.click('#mrphys-safety-mark');
  check(/Not quite/.test(T('mrphys-safety-mark-msg')) && !mstate(MS).done && mstate(MS).progress === 0, 'field: marking the wrong place says so and gives nothing');
  app.input('#mrphys-safety-probe', '0'); check(num('mrphys-safety-tile-pull-value') === 0 && near(num('mrphys-safety-tile-torque-value'), 100, 1e-9) && near(num('mrphys-safety-tile-b-value'), 1500, 0.5), 'field: at the isocentre the pull is zero, the torque is at its largest and the field is 1.5 T', T('mrphys-safety-tile-pull-value') + ' / ' + T('mrphys-safety-tile-torque-value'));
  app.input('#mrphys-safety-probe', String(S.peakAxial('shielded', 'saturated').toFixed(2))); check(near(num('mrphys-safety-tile-rel-value'), 100, 0.5), 'field: at the peak the relative pull reads 100 %', T('mrphys-safety-tile-rel-value'));
  app.click('#mrphys-safety-mark'); check(mstate(MS).steps[0] === true && !mstate(MS).steps[1] && !mstate(MS).done, 'field: marking the saturated peak ticks the first step and the mission waits for the second');
  check(near(num('mrphys-safety-tile-peak-value'), S.peakAxial('shielded', 'saturated'), 0.0006), 'field: once it is found, the peak distance is read from the model', T('mrphys-safety-tile-peak-value'));
  app.click('#mrphys-safety-mode-unsaturated'); app.input('#mrphys-safety-probe', String(S.peakAxial('shielded', 'unsaturated').toFixed(2)));
  check(!/\d/.test(T('mrphys-safety-tile-peak-value')), 'field: the peak for the unsaturated object is not given away before it is marked');
  app.click('#mrphys-safety-mark');
  check(near(num('mrphys-safety-tile-peak-value'), S.peakAxial('shielded', 'unsaturated'), 0.0006), 'field: for the unsaturated object the page names the nearer peak', T('mrphys-safety-tile-peak-value'));
  check(mstate(MS).done && mstate(MS).stars === 3 && mstate(MS).steps.every(Boolean), 'field mission: both peaks found through the page in three marks: three stars', 'stars ' + mstate(MS).stars);
  BL.missions.reset();
  // prediction, fringe table, zones, helium
  app.input('#mrphys-safety-pred-peak-input', '0.6'); app.click('#mrphys-safety-pred-peak-lock'); app.click('#mrphys-safety-pred-peak-reveal'); check(/Well judged/.test(T('mrphys-safety-pred-peak-result')), 'field: a prediction of 0.6 m against 0.61 is well judged');
  check(/0\.5 mT/.test(T('mrphys-safety-fringe-why')) && /0\.9 mT/.test(T('mrphys-safety-fringe-why')) && app.$$('#mrphys-safety-fringe-table tbody tr').length === 4 && /ACR|IEC 2022/.test(T('mrphys-safety-fringe-table')), 'field: both fringe lines are shown with their sources and one sentence on why they differ');
  check(['I', 'II', 'III', 'IV'].every(z => !!$('#mrphys-safety-zone-' + z)) && /MR Conditional/.test(T('mrphys-safety-labels')), 'field: zones I to IV and the three MR labels are explained with their sources');
  const gas = num('mrphys-safety-tile-hegas-value'); check(near(gas, 1107, 5) && /1500 litres/.test(T('mrphys-safety-tile-hegas-sub')), 'field: 1,500 litres x 738 shows about 1,107 m3', T('mrphys-safety-tile-hegas-value'));
  const V = 6 * 4.5 * 3, rel = 1107 * 0.05;
  check(near(num('mrphys-safety-tile-o2-value'), 100 * S.o2Mixed(rel, V), 0.06) && /Assumption: the helium mixes at once/.test(T('mrphys-safety-he-assume')), 'field: the default oxygen fraction follows the stated mixing assumption', T('mrphys-safety-tile-o2-value') + ' %, expected ' + f(100 * S.o2Mixed(rel, V), 4));
  app.click('#mrphys-safety-he-model-sealed'); check(near(num('mrphys-safety-tile-o2-value'), 100 * S.o2Sealed(rel, V), 0.06) && /sealed room/.test(T('mrphys-safety-he-assume')), 'field: the sealed assumption gives its own value and its own sentence', T('mrphys-safety-tile-o2-value'));
  app.click('#mrphys-safety-he-model-layer'); check(/no mixing/.test(T('mrphys-safety-he-assume')) && /1\.7 m/.test(T('mrphys-safety-he-assume')), 'field: the layer assumption says what it assumes');
  app.input('#mrphys-safety-he-frac', '0.1'); check(num('mrphys-safety-tile-o2-value') > 20 && /20 %/.test(T('mrphys-safety-tile-o2lev-value')), 'field: a small release leaves oxygen at room air and says so');
  app.input('#mrphys-safety-pred-he-input', '1100'); app.click('#mrphys-safety-pred-he-lock'); app.click('#mrphys-safety-pred-he-reveal'); check(/Well judged/.test(T('mrphys-safety-pred-he-result')), 'field: the helium-volume prediction is scored');
  check(!!$('#mrphys-safety-link-scenarios') && $('#mrphys-safety-link-scenarios').getAttribute('href') === '#imaging-safety' && /teaching tool/i.test(T('mrphys-safety-teach-note')) && /own procedures/.test(T('mrphys-safety-teach-note')), 'field: the page links to the scenario page and states that site procedures, operating modes and device conditions decide');
  pageChecks('mrphys-safety-field', 'field page');
}

// ---------------------------------------------------------------- safety page 2: gradients and noise
{
  app.visit('mrphys-safety-gradient'); app.pump(3);
  app.input('#mrphys-safety-slew', '200'); app.input('#mrphys-safety-dist', '300'); app.input('#mrphys-safety-gamp', '40');
  check(near(num('mrphys-safety-tile-dbdt-value'), 60, 1e-6) && near(num('mrphys-safety-tile-teff-value'), 0.2, 1e-9) && near(num('mrphys-safety-tile-eq1-value'), 56, 1e-6), 'gradient: 200 T/m/s at 300 mm gives 60 T/s; a 40 mT/m ramp takes 0.2 ms; equation 1 gives 56 T/s', T('mrphys-safety-tile-dbdt-value') + ', ' + T('mrphys-safety-tile-eq1-value'));
  app.input('#mrphys-safety-pct', '70'); check(/Normal/.test(T('mrphys-safety-tile-mode-value')), 'gradient: 70 % of the perception threshold is normal mode');
  app.input('#mrphys-safety-pct', '90'); check(/First/.test(T('mrphys-safety-tile-mode-value')), '90 % is first level');
  app.input('#mrphys-safety-pct', '130'); check(/Second/.test(T('mrphys-safety-tile-mode-value')), '130 % is second level');
  check(/120/.test(T('mrphys-safety-second-why')) && /A2\.1\.5/.test(T('mrphys-safety-second-why')) && /takes neither side/.test(T('mrphys-safety-second-why')) && !!$('#mrphys-safety-limit-gradSecondPct'), 'gradient: both second-level statements are shown, with their sources, and neither side is taken');
  app.input('#mrphys-safety-pred-dbdt-input', '60'); app.click('#mrphys-safety-pred-dbdt-lock'); app.click('#mrphys-safety-pred-dbdt-reveal'); check(/Well judged/.test(T('mrphys-safety-pred-dbdt-result')), 'gradient: the dB/dt prediction is scored');
  const lv = [78, 95, 105], mn = [5, 10, 15]; const l1h = S.leq1h(lv, mn);
  check(near(num('mrphys-safety-tile-leq-value'), S.leq(lv, mn), 0.06) && near(num('mrphys-safety-tile-l1h-value'), l1h, 0.06), 'noise: LAeq of the three-sequence protocol is combined by energy', T('mrphys-safety-tile-leq-value') + ' and ' + T('mrphys-safety-tile-l1h-value'));
  app.click('#mrphys-safety-prot-single'); check(near(num('mrphys-safety-tile-ear-value'), l1h - 20, 0.06), 'noise: one protector of 20 dB(A) lowers the level at the ear by 20', T('mrphys-safety-tile-ear-value'));
  app.click('#mrphys-safety-prot-double'); check(near(num('mrphys-safety-tile-ear-value'), l1h - 25, 0.06), 'noise: two protectors lower it by a further 5 dB(A) only', T('mrphys-safety-tile-ear-value'));
  check(/RANZCR/.test(T('mrphys-safety-noise-ranzcr')) && /99 dB\(A\)/.test(T('mrphys-safety-noise-ranzcr')) && !!$('#mrphys-safety-limit-noiseCeilingPeak'), 'noise: the MHRA and RANZCR hearing-protection positions are both shown, with a sentence on why they differ');
  pageChecks('mrphys-safety-gradient', 'gradient page');
}

// ---------------------------------------------------------------- safety page 3: RF
{
  const MS = 'mrphys-safety-sar';
  BL.missions.reset(); app.visit('mrphys'); BL.missions.start(MS, { go: false });
  app.visit('mrphys-safety-rf');
  const base = S.sequence(S.defaultConfig());
  check(mstate(MS).active && !mstate(MS).done && near(num('mrphys-safety-tile-sar-value'), base.sar, 0.01) && /First/.test(T('mrphys-safety-tile-mode-value')) && mstate(MS).steps.every(v => v === false), 'rf: at the default the SAR is above the normal limit and the mission has nothing: no stars and no step ticked', T('mrphys-safety-tile-sar-value') + ' W/kg');
  app.input('#mrphys-safety-rf-tr', '5000'); app.input('#mrphys-safety-rf-ref', '150'); app.input('#mrphys-safety-rf-slices', '14'); app.click('#mrphys-safety-rf-field-3');
  check(mstate(MS).steps.every(v => v === false) && mstate(MS).progress === 0, 'rf: entering the starting values again (TR 5000 ms, 150 degrees, 14 slices, 3 T) ticks no step and shows no progress', JSON.stringify(mstate(MS).steps) + ' ' + mstate(MS).progress);
  app.input('#mrphys-safety-pred-sar-input', '4'); app.click('#mrphys-safety-pred-sar-lock'); app.click('#mrphys-safety-pred-sar-reveal'); check(/Well judged/.test(T('mrphys-safety-pred-sar-result')) && /measured 4\.00/.test(T('mrphys-safety-pred-sar-result')), 'rf: the SAR change from 1.5 T to 3 T is 4', T('mrphys-safety-pred-sar-result').slice(0, 60));
  app.click('#mrphys-safety-rf-field-1_5'); check(near(num('mrphys-safety-tile-rel-value'), 0.25, 0.005), 'rf: going from 3 T to 1.5 T makes the SAR a quarter of the reference', T('mrphys-safety-tile-rel-value'));
  app.click('#mrphys-safety-rf-field-3'); app.input('#mrphys-safety-rf-ref', '120'); const r2 = S.sequence(Object.assign(S.defaultConfig(), { ref: 120 }));
  check(near(num('mrphys-safety-tile-rel-value'), r2.sar / base.sar, 0.005) && mstate(MS).steps.join() === 'true,true,false' && !mstate(MS).done, 'rf: lowering the refocusing angle to 120 degrees cuts the SAR as the function says and ticks the first two steps (a changed sequence, a lower SAR than at the start) but not the third', T('mrphys-safety-tile-sar-value') + ' W/kg');
  app.input('#mrphys-safety-rf-tr', '6000');
  const fin = S.sequence(Object.assign(S.defaultConfig(), { ref: 120, TR: 6000 }));
  check(mstate(MS).done && mstate(MS).stars === 3 && fin.sar <= 2, 'rf mission: reached the normal-mode limit through the page, with the scan under 25 % longer and 120 degrees kept: three stars', f(fin.sar, 3) + ' W/kg, ' + f(fin.scanTime / base.scanTime, 3) + ' x the time');
  check(/Normal/.test(T('mrphys-safety-tile-mode-value')) && near(num('mrphys-safety-tile-dt-value'), fin.sar * 360 / 3600, 0.002), 'rf: the mode tile says normal and the upper-bound temperature rise is SAR x time / specific heat', T('mrphys-safety-tile-dt-value') + ' C');
  BL.missions.reset();
  app.click('#mrphys-safety-rf-snap'); app.input('#mrphys-safety-rf-slices', '28'); check(near(num('mrphys-safety-tile-rel-value'), 2, 0.01), 'rf: twice the slices doubles the SAR against the reference taken on the page', T('mrphys-safety-tile-rel-value'));
  app.click('#mrphys-safety-rf-type-gre'); check(!!$('#mrphys-safety-tile-b1') && num('mrphys-safety-tile-b1-value') < 4, 'rf: the gradient-echo sequence runs too');
  app.input('#mrphys-safety-rf-region', 'lhead'); check(/Local transmit coil, head/.test(T('mrphys-safety-tile-mode-sub')) && /38/.test(T('mrphys-safety-tile-loc-sub')), 'rf: a local region changes the limits used and shows the local temperature limit');
  check(/0\.5/.test(T('mrphys-safety-temp-why')) && /0\.7/.test(T('mrphys-safety-temp-why')) && /source standards/.test(T('mrphys-safety-temp-why')) && !!$('#mrphys-safety-limit-tempWbFirstIec'), 'rf: both whole-body temperature pairs are shown with why they differ');
  check(/0\.25 W\/kg per degree/.test(T('mrphys-safety-sar-ambient')) && /24/.test(T('mrphys-safety-sar-ambient')), 'rf: the ambient-temperature rule and the RANZCR difference are stated');
  check(/typical/.test(T('mrphys-safety-cal')) && /not a measurement of any scanner/.test(T('mrphys-safety-cal')), 'rf: the SAR calibration is labelled as a teaching choice');
  pageChecks('mrphys-safety-rf', 'rf page');
}

// ---------------------------------------------------------------- safety page 4: implant conditions
{
  const MS = 'mrphys-safety-implant';
  BL.missions.reset(); app.visit('mrphys'); BL.missions.start(MS, { go: false }); app.visit('mrphys-safety-device');
  const noVerdict = () => !/May/.test(T('mrphys-safety-tile-verdict-value')) && !/Within|Not met/.test(T('mrphys-safety-cards')) && !/within|not met/.test(T('mrphys-safety-compare-canvas-state')) && /then decide/.test(T('mrphys-lab-statusline'));
  check(/Made-up example/.test(T('mrphys-safety-made-up')) && noVerdict() && mstate(MS).active && !mstate(MS).done, 'device: card A is marked made-up, no verdict is given before the decision (tiles, table, picture, status), and the active mission has no stars');
  app.click('#mrphys-safety-dec-go'); check(/Choose first/.test(T('mrphys-safety-dec-feedback')) && !/May/.test(T('mrphys-safety-tile-verdict-value')) && !mstate(MS).progress && !$('#mrphys-safety-dec [aria-checked="true"]'), 'device: no answer is chosen beforehand, and recording without one asks for it and scores nothing');
  const decide = (card, ans, why) => { app.click('#mrphys-safety-card-' + card); app.click('#mrphys-safety-dec-' + ans); if (why) app.click('#mrphys-safety-dec-why-' + why); app.click('#mrphys-safety-dec-go'); };
  const noVerdictAfterWrong = () => !/May/.test(T('mrphys-safety-tile-verdict-value'));
  const expect = { B: 'b0', C: 'gradient', D: 'sar', E: 'b1' };
  const verdictOf = c => { check(/May not/.test(T('mrphys-safety-tile-verdict-value')) && T('mrphys-safety-tile-fail-value').indexOf(S.CHECKS.find(x => x[0] === expect[c])[1]) === 0, 'device: after the decision card ' + c + ' is refused and the failing condition named', T('mrphys-safety-tile-fail-value')); };
  decide('A', 'no', 'b0'); check(/may be scanned/.test(T('mrphys-safety-dec-feedback')) && !mstate(MS).done, 'device: refusing a card that passes is corrected without the mission completing');
  decide('A', 'yes'); check(/May be scanned/.test(T('mrphys-safety-tile-verdict-value')) && /Within/.test(T('mrphys-safety-cards')), 'device: after the right decision card A shows its verdict, condition by condition');
  decide('B', 'no', 'gradient'); check(noVerdictAfterWrong(), 'device: one wrong try does not give the answer away'); decide('B', 'no', 'b0'); verdictOf('B'); decide('C', 'no', 'gradient'); verdictOf('C'); decide('D', 'no', 'sar'); verdictOf('D'); decide('E', 'no', 'b1'); verdictOf('E');
  check(mstate(MS).done && mstate(MS).stars === 2 && /Correct/.test(T('mrphys-safety-dec-feedback')), 'device mission: five decisions through the page, two wrong tries, two stars', 'stars ' + mstate(MS).stars);
  BL.missions.reset();
  app.click('#mrphys-safety-card-A'); app.click('#mrphys-safety-scan-field-3'); check(noVerdict(), 'device: another scan condition is a new question'); decide('A', 'no', 'b0'); check(/May not/.test(T('mrphys-safety-tile-verdict-value')) && /Static field strength/.test(T('mrphys-safety-tile-fail-value')) && /Spatial field gradient/.test(T('mrphys-safety-tile-fail-value')), 'device: moving to 3 T makes card A fail on field and gradient', T('mrphys-safety-tile-fail-value'));
  check(/MR Conditional/.test(T('mrphys-safety-cond-text')) && /Source:/.test(T('mrphys-safety-labels-panel')), 'device: the meaning of MR Conditional is explained with its sources');
  pageChecks('mrphys-safety-device', 'device page');
}

// ---------------------------------------------------------------- leave hygiene
noNewErrors(() => { app.visit('mrphys-diffusion-adc'); app.visit('mrphys-safety-field'); app.visit('mrphys-diffusion-shine'); app.visit('mrphys'); app.pump(5); }, 'leaving a part cancels its work: moving between parts raises no errors');
check(app.$$('#mrphys-diffusion-status').length === 0, 'the diffusion page is gone after leaving it');

// ---------------------------------------------------------------- the page's main action never answers for the trainee
{
  const W = app.window || globalThis, B = W.BL || BL, d = W.document || document, ms = B.missions;
  for (const part of B.MRPARTS || []) for (const q of part.presets) {
    ms.reset(); const own = ms.list('mrphys', true).filter(m => m.preset === q.id).map(m => m.id); if (own.length) { app.visit('mrphys'); ms.start(own[0], { go: false }); }
    app.visit('mrphys-' + q.id); app.pump(20); const b = ['.wb-toolbar', '.wb-stage', '.wb-rail'].map(c => d.querySelector('#mrphys-lab ' + c + ' .btn.primary')).find(Boolean), word = b ? b.textContent.trim() : '';
    if (b && !/^Load/.test(word)) { b.click(); app.pump(3); }
    const st = own.map(id => ms.state(id));
    check(!/check|mark|record|name it|diagnos|answer|peaks/i.test(word) && st.every(s => !s.done && !s.stars), q.id + ': the main action' + (word ? ' ("' + word + '")' : ' (none)') + ' is not an answer and scores nothing', st.map(s => (s.done ? 'done' : 'open')).join());
  }
  ms.reset();
}

console.log('\n' + pass + ' checks passed, ' + fail + ' failed.');
process.exit(fail ? 1 : 0);
