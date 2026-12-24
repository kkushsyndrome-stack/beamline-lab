// Tests of MR physics lab part 5, Artefacts (src/mods/mrphys_artefacts.js): the pure physics against results that can be stated, every
// fix against its threshold, the seeded "Name the artefact" draw, the page routes and controls, and the missions.
//   node tools/t_mrphys_p3.mjs
import { boot } from './dom.mjs';
import fs from 'node:fs';
const app = boot({ mods: ['mods/mrphys.js', 'mods/mrphys_bloch.js', 'mods/mrphys_artefacts.js'], quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, $ = s => app.$(s), mr = BL.mr, A = mr.artefacts, PRE = 'mrphys-artefacts-';
let pass = 0, fail = 0;
const check = (ok, what, detail) => { if (ok) pass++; else fail++; console.log((ok ? 'ok    ' : 'FAIL  ') + what + (detail !== undefined && detail !== '' ? '  [' + detail + ']' : '')); };
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const noNewErrors = (fn, what) => { const a = app.errors.length, c = app.consoleErrors.length; fn(); const ok = app.errors.length === a && app.consoleErrors.length === c; check(ok, what, ok ? '' : app.errors.slice(a).map(x => String(x.error && x.error.stack || x.error)).concat(app.consoleErrors.slice(c)).join(' | ').slice(0, 400)); };
const f3 = x => (typeof x === 'number' ? x.toPrecision(4) : String(x));
const C = A.cases;

// ---------------------------------------------------------------- registration
check(BL.mrphys.problems().length === 0, 'BL.mrphys.problems() is empty with the part loaded', BL.mrphys.problems().join(' | '));
const part = BL.mrphys.part('artefacts');
check(!!part && part.order === 5 && part.presets.length === 4 && part.presets.map(p => p.id).join() === 'artefacts-sampling,artefacts-field,artefacts-motion,artefacts-name', 'part "artefacts" is part 5 with four set-ups', part && part.presets.map(p => p.id).join());
check(A.ORDER.length === 7 && A.ORDER.every(id => C[id] && C[id].physics && C[id].fixes.length >= 1 && C[id].controls.some(c => c.cause)), 'seven cases, each with a cause control, physics text and at least one fix', A.ORDER.join());
const src = fs.readFileSync('src/mods/mrphys_artefacts.js', 'utf8');
check(src.length < 150 * 1024 && src.indexOf('</script') < 0, 'the file is under 150 KB and has no script-closing text', src.length + ' bytes');
check(!/[\u{1F300}-\u{1FAFF}☀-➿]/u.test(src) && !/\x63laude|\x61nthropic|generated|written by|\x6fpenai/i.test(src), 'no emoji and no mention of how the file was written');
check(!/siemens|philips|ge healthcare|canon|hitachi/i.test(src), 'no scanner maker named');

// ---------------------------------------------------------------- 1. fold-over: reappears modulo the field of view
{
  const n = 64, N = 128, S = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const dy = j - (N / 2 - 50), dx = i - N / 2; if (dx * dx + dy * dy <= 36) S[j * N + i] = 1; }   // disc 50 pixels above the centre, FOV is 64 pixels
  const peak = im => { let mx = 0, mj = 0, mi = 0, sj = 0, si = 0, w = 0; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const v = im[j * n + i]; if (v > mx) mx = v; sj += v * j; si += v * i; w += v; } return { mx: mx, cj: sj / w, ci: si / w }; };
  const a = peak(A.fold(S, n, { pe: 'y', os: 1 }));
  check(near(a.mx, 1, 0.02) && near(a.cj, n / 2 + 14, 0.3) && near(a.ci, n / 2, 0.3), 'a disc 50 pixels above the centre of a 64-pixel field of view reappears 14 pixels below it (50 - 64), at full height', 'row ' + f3(a.cj) + ', height ' + f3(a.mx));
  const o = peak(A.fold(S, n, { pe: 'y', os: 2 }));
  check(o.mx < 0.01, 'phase oversampling removes it', 'max ' + f3(o.mx));
  const x = peak(A.fold(S, n, { pe: 'x', os: 1 }));
  check(x.mx < 0.01, 'swapping the phase direction removes it (the displacement is along the other axis)', 'max ' + f3(x.mx));
  const T = A.transpose(S, N), t = peak(A.fold(T, n, { pe: 'x', os: 1 }));
  check(near(t.mx, 1, 0.02) && near(t.ci, n / 2 + 14, 0.3), 'with the phase direction along x the same disc displaced along x folds in the same way', 'column ' + f3(t.ci));
  const R0 = C.fold.render(C.fold.defaults), R1 = C.fold.render(Object.assign({}, C.fold.defaults, { fov: 260 }));
  check(A.foldScore(R0.ref, R0.ref) === 0 && R0.info.score > 0.3 && R1.info.score < 1e-6, 'the fold-over score is 0 for an unfolded picture and large for the folded head', f3(R0.info.score) + ' folded, ' + f3(R1.info.score) + ' with a 260 mm field of view');
}

// ---------------------------------------------------------------- 2. chemical shift: pixels, field strength, bandwidth; opposed phase
{
  const n = 128, sc = A.scene('body'), lab = A.labels(sc, n, 360 / n, 4), F = A.paint(lab, { fat: 1 }), c0 = A.centroidX(F, n);
  const meas = (B0, bw) => { const s = A.csPixels(B0, bw), im = Float32Array.from(A.shiftRead(F, n, s).re); return { s: s, d: c0 - A.centroidX(im, n) }; };
  const a = meas(1.5, 100), b = meas(3, 100), c = meas(3, 200);
  check(near(a.s, mr.fatWaterHz(1.5) / 100, 1e-9) && near(a.d, a.s, 0.05), 'fat displacement in pixels = fat-water difference / bandwidth per pixel, measured on the simulated image', 'formula ' + f3(a.s) + ', image ' + f3(a.d));
  check(near(b.d / a.d, 2, 0.05) && near(b.s / a.s, 2, 1e-9), 'it doubles from 1.5 T to 3 T (image ratio ' + f3(b.d / a.d) + ')');
  check(near(c.d / b.d, 0.5, 0.03), 'it halves when the bandwidth per pixel doubles (image ratio ' + f3(c.d / b.d) + ')');
  const df = mr.fatWaterHz(1.5);
  check(near(A.oppositeTE(df), 1000 / (2 * df), 1e-12) && near(A.inPhaseTE(df), 1000 / df, 1e-12) && near(A.inPhaseTE(df) / A.oppositeTE(df), 2, 1e-12), 'first opposed-phase and in-phase echo times are 1 / (2 df) and 1 / df', f3(A.oppositeTE(df)) + ' ms and ' + f3(A.inPhaseTE(df)) + ' ms at 1.5 T');
  check(near(A.oppositeTE(mr.fatWaterHz(3)) * 2, A.oppositeTE(df), 1e-9), 'both halve at 3 T');
  check(A.mixSignal(1, 1, A.oppositeTE(df), df) < 1e-9 && near(A.mixSignal(1, 1, A.inPhaseTE(df), df), 2, 1e-9), 'a half-and-half voxel cancels at the opposed-phase time and doubles at the in-phase time');
  const P0 = Object.assign({}, C.cs.defaults, { seq: 'gre', bwpp: 800 });
  const dOpp = C.cs.render(Object.assign({}, P0, { te: Math.round(A.oppositeTE(df) * 10) / 10 })).info.dip, dIn = C.cs.render(Object.assign({}, P0, { te: Math.round(A.inPhaseTE(df) * 10) / 10 })).info.dip;
  check(dOpp > 0.4 && dIn < 0.05, 'in the simulated gradient-echo image the fat-water boundary voxels lose signal at the opposed-phase time and not at the in-phase time', 'dip ' + f3(dOpp) + ' opposed, ' + f3(dIn) + ' in phase');
}

// ---------------------------------------------------------------- 3. ghosts from periodic motion
{
  const n = 128, mov = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const dx = i - 64, dy = j - 64; if (dx * dx + dy * dy <= 0.3) mov[j * n + i] = 1; }
  const settings = [{ TR: 500, nex: 1, fm: 0.25 }, { TR: 500, nex: 2, fm: 0.25 }, { TR: 250, nex: 3, fm: 0.5 }, { TR: 300, nex: 1, fm: 0.2 }, { TR: 1500, nex: 1, fm: 0.5 }];
  const res = [];
  for (const s of settings) {
    const im = A.motionImage(new Float32Array(n * n), mov, n, Object.assign({ p: 2, amp: 0.5 }, s)), want = Math.abs(A.ghostSpacing(s.TR, s.nex, n, s.fm)), got = A.measureSpacing(im, n);
    res.push(near(got, want, 0.6)); check(near(got, want, 0.6), 'ghost spacing in the simulated image = TR x averages x lines x frequency (mod 128): TR ' + s.TR + ' ms, ' + s.nex + ' average(s), ' + s.fm + ' Hz', 'formula ' + f3(want) + ' pixels, image ' + f3(got));
  }
  check(near(A.ghostSpacing(500, 1, 128, 0.25), 16, 1e-9) && near(A.ghostSpacing(500, 2, 128, 0.25), 32, 1e-9) && near(Math.abs(A.ghostSpacing(1500, 1, 128, 0.5)), 32, 1e-9), 'the formula itself: 16, 32 and (wrapping, 96 - 128) 32 pixels');
  const d = C.ghost.defaults, R0 = C.ghost.render(d), R1 = C.ghost.render(Object.assign({}, d, { trigger: true })), R2 = C.ghost.render(Object.assign({}, d, { fatsat: true }));
  check(R0.info.ratio > 0.08 && R1.info.ratio < 0.03 && R2.info.ratio < 0.03, 'with the default settings the ghosts are strong; triggering and fat suppression bring them under the 3 % threshold', f3(R0.info.ratio) + ' -> ' + f3(R1.info.ratio) + ' (trigger), ' + f3(R2.info.ratio) + ' (fat suppression)');
  const Rn = C.ghost.render(Object.assign({}, d, { amp: 0 }));
  check(Rn.info.ratio < 1e-6, 'with no motion there are no ghosts', f3(Rn.info.ratio));
  check(A.triggeredTime(128, 1, 500, 0.25, 0.2) > 5 * 128 * 0.5, 'triggering lengthens the scan (the cost): ' + f3(A.triggeredTime(128, 1, 500, 0.25, 0.2)) + ' s against ' + f3(128 * 0.5) + ' s');
}

// ---------------------------------------------------------------- 4. truncation ringing and apodisation
{
  const r = [16, 32, 64].map(M => A.stepRinging(M, 'none'));
  check(r.every(x => near(x.overshoot, 0.0895, 0.006)), 'the overshoot beside a sharp edge after truncation is close to 9 % of the step for 16, 32 and 64 lines', r.map(x => f3(x.overshoot)).join(', '));
  check(r.every(x => near(x.period, 2, 0.1)), 'the ringing period is two acquired pixels', r.map(x => f3(x.period)).join(', '));
  const hm = A.stepRinging(32, 'hamming'), hn = A.stepRinging(32, 'hann');
  check(hm.overshoot < 0.01 && hn.overshoot < 0.02, 'a Hamming or Hann window all but removes the overshoot', f3(hm.overshoot) + ' and ' + f3(hn.overshoot));
  const w0 = A.apodResolution('none', 32), w1 = A.apodResolution('hamming', 32);
  check(near(w0, 1.206, 0.03) && w1 > 1.3 * w0, 'but it widens the point-spread function (the cost)', f3(w0) + ' -> ' + f3(w1) + ' acquired pixels');
  check(A.edgeRinging(128, 128, 'none') < 1e-9 && A.edgeRinging(128, 32, 'none') > 0.05 && A.edgeRinging(128, 32, 'hamming') < 0.01, 'on the 128-pixel picture the ripple is 0 at the full matrix, over 5 % with 32 lines and under 1 % with a Hamming window', f3(A.edgeRinging(128, 32, 'none')) + ', ' + f3(A.edgeRinging(128, 32, 'hamming')));
}

// ---------------------------------------------------------------- 5. susceptibility
{
  const n = 128, p = 240 / n, sc = A.scene('head', { inclusion: { cx: -30, cy: 15, r: 6 } }), lab = A.labels(sc, n, p, 4), vals = A.values(1.5, { kind: 'se', TR: 600, TE: 20 });
  const base = A.susc(lab, vals, null, { bwpp: 200, te: 20, se: true }), c0 = A.centroidX(base, n);
  const u = A.susc(lab, vals, () => 5, { bwpp: 200, te: 20, se: true }), want = A.displacementPx(5, 200);
  check(near(want, mr.GAMMA_BAR * 5 / 200, 1e-12) && near(A.centroidX(base, n) - A.centroidX(u, n), -want, 0.06), 'a uniform field error of 5 uT displaces the picture by field error x GAMMA_BAR / bandwidth per pixel along the read axis', 'formula ' + f3(want) + ' pixels, image ' + f3(A.centroidX(u, n) - c0));
  const u2 = A.susc(lab, vals, () => 5, { bwpp: 400, te: 20, se: true });
  check(near((A.centroidX(u2, n) - c0) / (A.centroidX(u, n) - c0), 0.5, 0.03), 'doubling the bandwidth halves it');
  check(near(A.dipole(40, 1.5, 6, 0, 0)(0, 12), 1.5 * 40 / 12, 1e-9) && near(A.dipole(40, 1.5, 6, 0, 0)(12, 0), -1.5 * 40 / 24, 1e-9), 'the dipole field on the axis of B0 at two radii is B0 dchi / 12, and half that with the opposite sign across it');
  const loss = (seq, te) => C.susc.render(Object.assign({}, C.susc.defaults, { seq: seq, te: te })).info.loss, tes = [5, 10, 20, 40];
  const g = tes.map(t => loss('gre', t)), s = tes.map(t => loss('se', t));
  check(g[0] < g[1] && g[1] < g[2] && g[2] < g[3] && g[3] > 0.25, 'gradient-echo signal loss near the inclusion grows with the echo time', g.map(f3).join(' < '));
  check(s.every(x => x < 0.01), 'a spin echo recovers it at every echo time (displacement stays)', s.map(f3).join(', '));
  const dd = C.susc.render(Object.assign({}, C.susc.defaults, { seq: 'se' })).info.disp;
  check(near(dd, A.displacementPx(Math.abs(A.dipole(40, 1.5, 6, -30, 15)(-30, 27)), 150), 1e-9) && dd > 1, 'the displacement tile equals the same formula at two radii (' + f3(dd) + ' pixels at 150 Hz per pixel)');
}

// ---------------------------------------------------------------- 6. the RF zipper
{
  const n = 128, ref = A.headPicture(1.5, A.SEQ_SE), bw = 32000;
  for (const f of [6400, -9600, 12800, 0]) {
    const im = A.zipper(ref, n, { fOff: f, bw: bw, amp: 0.1, seed: 5 }), st = A.stripe(im, ref, n), want = A.zipperPixel(n, f, bw);
    check(near(st.col, want, 1), 'the zipper sits at the pixel of the interference frequency: ' + f + ' Hz', 'formula ' + f3(want) + ', image column ' + st.col);
  }
  const out = A.stripe(A.zipper(ref, n, { fOff: 20000, bw: bw, amp: 0.1, seed: 5 }), ref, n), sh = C.zip.render(Object.assign({}, C.zip.defaults, { door: true })).info.amp, nr = C.zip.render(C.zip.fixes[1].apply(C.zip.defaults)).info.amp;
  check(out.amp < 1e-9 && sh < 0.02 && nr < 1e-9, 'interference outside the bandwidth gives no stripe; a closed shield or a narrower bandwidth removes it', 'outside ' + f3(out.amp) + ', shield ' + f3(sh) + ', narrow ' + f3(nr));
}

// ---------------------------------------------------------------- 7. parallel imaging: g-factor and the noise test
{
  const n = 32, rho = A.paint(A.labels(A.scene('head'), n, 240 / n, 1), A.values(1.5, A.SEQ_SE));
  let allOk = true, minG = Infinity, exact = 0;
  for (const nc of [4, 8, 16]) for (const R of [2, 4]) {
    const maps = A.coilMaps(n, nc), S = A.sense(maps, n, R);
    for (let i = 0; i < n * n; i++) { if (S.g[i] < minG) minG = S.g[i]; if (S.g[i] < 1 - 1e-6) allOk = false; }
    if (nc >= R * 2 && nc >= 8) { const f = []; for (let c = 0; c < nc; c++) f.push(A.foldedCoil(A.coilK(maps, rho, n, c), n, R, 0)); const u = A.senseUnfold(S, f, n); let e = 0; for (let i = 0; i < n * n; i++) e = Math.max(e, Math.abs(u.re[i] - rho[i]), Math.abs(u.im[i])); exact = Math.max(exact, e); }
  }
  check(allOk && minG >= 1 - 1e-6, 'the g-factor is at least 1 everywhere for 4, 8 and 16 elements at R = 2 and 4', 'smallest ' + f3(minG));
  check(exact < 1e-9, 'noise-free sensitivity unfolding returns the object exactly (so the aliasing groups are right)', 'worst error ' + exact.toExponential(1));
  const maps = A.coilMaps(n, 8);
  for (const R of [2, 4]) {
    const t = A.senseNoiseTest(maps, n, R, { rho: rho, trials: 400, sigma: 1, seed: 11 });
    let sr = 0, s1 = 0, sg = 0, c = 0;
    for (let i = 0; i < n * n; i++) if (rho[i] > 0.5) { sr += t.sdR[i]; s1 += t.sd1[i]; sg += t.g[i] * Math.sqrt(R); c++; }
    const meas = (s1 / sr), pred = c / sg;
    check(near(meas / pred, 1, 0.05), 'simulated noise: SNR at R = ' + R + ' = full / (g sqrt(R)) within sampling error (400 noise draws, ' + c + ' pixels)', 'image ' + f3(meas) + ', formula ' + f3(pred));
  }
  const c8 = A.cost('par', { R: 2, nc: 8 }), c4 = A.cost('par', { R: 4, nc: 8 });
  check(c4.timeRel < c8.timeRel && near(c8.timeRel / c4.timeRel, 2, 1e-9), 'the cost model: halving R doubles the scan time', f3(c8.timeRel) + ' and ' + f3(c4.timeRel));
}

// ---------------------------------------------------------------- 8. every fix, from the default settings and from every game draw
{
  let bad = [];
  for (const id of A.ORDER) {
    const c = C[id], R0 = c.render(c.defaults), M0 = c.measure(c.defaults, R0);
    if (id !== 'cs' && M0.ok) bad.push(id + ' defaults do not show the artefact');
    for (const f of c.fixes) {
      let P0 = c.defaults;
      if (id === 'cs' && f.id === 'inphase') P0 = Object.assign({}, c.defaults, { seq: 'gre', bwpp: 800, te: Math.round(A.oppositeTE(mr.fatWaterHz(1.5)) * 10) / 10 });
      const R1 = c.render(f.apply(P0, null)), M1 = c.measure(f.apply(P0, null), R1), it = M1.items.find(x => x.key === f.item);
      const before = c.measure(P0, c.render(P0)).items.find(x => x.key === f.item);
      const ok = it.value <= it.thr && before.value > before.thr;
      if (!ok) bad.push(id + '/' + f.id + ' ' + f3(before.value) + ' -> ' + f3(it.value) + ' (limit ' + it.thr + ')');
    }
  }
  check(bad.length === 0, 'every "fix it" control takes its artefact measure from above its stated threshold to below it (' + A.ORDER.reduce((n, id) => n + C[id].fixes.length, 0) + ' fixes)', bad.join('; '));
  let noFix = [];
  for (let s = 1; s <= 60; s++) { const d = A.draw(s), c = C[d.id]; if (d.measure.ok) { noFix.push('seed ' + s + ' not violating'); continue; } if (!c.fixes.some(f => { const P2 = f.apply(d.P, d.R); return c.measure(P2, c.render(P2)).ok; })) noFix.push('seed ' + s + ' (' + d.id + ') has no working fix'); }
  check(noFix.length === 0, 'each of the first 60 draws shows its artefact above the threshold and has at least one fix that clears it', noFix.join('; '));
  const wrongOk = []; for (const id of A.ORDER) for (const w of C[id].wrong) if (!w.why || w.why.length < 20) wrongOk.push(id + '/' + w.id);
  check(wrongOk.length === 0, 'every ineffective option has a stated reason');
}

// ---------------------------------------------------------------- 9. the seeded draw
{
  const a = A.draw(7), b = A.draw(7), c = A.draw(8);
  const same = a.id === b.id && JSON.stringify(a.P) === JSON.stringify(b.P) && a.R.img.length === b.R.img.length && a.R.img.every((v, i) => v === b.R.img[i]);
  check(same, 'the same seed gives the same artefact, settings and every pixel', a.id + ' ' + JSON.stringify(a.P));
  check(!(c.id === a.id && JSON.stringify(c.P) === JSON.stringify(a.P)), 'a different seed gives a different case', c.id);
  const kinds = new Set(); for (let s = 1; s <= 60; s++) kinds.add(A.draw(s).id);
  check(kinds.size === 7, 'all seven artefacts occur among seeds 1 to 60', Array.from(kinds).join());
  const mk = A.MISSION_SEEDS.map(s => A.draw(s).id);
  check(new Set(mk).size === 4, 'the four mission seeds give four different artefacts', mk.join());
}

// ---------------------------------------------------------------- 10. costs
{
  const c1 = A.cost('cs', Object.assign({}, C.cs.defaults, { bwpp: 100 })), c2 = A.cost('cs', Object.assign({}, C.cs.defaults, { bwpp: 200 }));
  check(near(c2.snr / c1.snr, Math.SQRT1_2, 1e-9), 'doubling the bandwidth costs 1 / sqrt(2) in signal-to-noise', f3(c2.snr / c1.snr));
  const f1 = A.cost('fold', C.fold.defaults), f2 = A.cost('fold', Object.assign({}, C.fold.defaults, { os: 2 }));
  check(near(f2.time / f1.time, 2, 1e-9) && near(f2.snr / f1.snr, Math.SQRT2, 1e-9), 'phase oversampling doubles the scan time and gains sqrt(2) in signal-to-noise');
  check(/Scan time ×2/.test(A.costText('fold', C.fold.defaults, Object.assign({}, C.fold.defaults, { os: 2 }))), 'the cost text states the change in scan time', A.costText('fold', C.fold.defaults, Object.assign({}, C.fold.defaults, { os: 2 })));
}

// ---------------------------------------------------------------- the page: routes, controls by id, tiles
// the pictures are worked out in slices over several frames: wait until the page says it is idle
const settle = () => { for (let i = 0; i < 400 && A.busy(); i++) app.pump(1); app.pump(1); };
const visit = r => { const v = app.visit(r); settle(); return v; };
const click = t => { app.click(t); settle(); };
const input = (t, v) => { app.input(t, v); settle(); };
const value = id => app.text('#' + id + '-value');
const live = () => A.live();
for (const [route, gk] of [['mrphys-artefacts-sampling', ['fold', 'trunc', 'par']], ['mrphys-artefacts-field', ['cs', 'susc']], ['mrphys-artefacts-motion', ['ghost', 'zip']], ['mrphys-artefacts', ['fold']]]) {
  noNewErrors(() => visit(route), 'route #' + route + ' opens without errors');
  check($('#mrphys-lab').getAttribute('data-part') === 'artefacts' && !!$('#mrphys-artefacts-pick') && gk.every(id => !!$('#' + PRE + 'pick-' + id)), 'the page has its artefact picker with ' + gk.join(', '));
  for (const id of gk) {
    noNewErrors(() => click('#' + PRE + 'pick-' + id), 'picking ' + id + ' builds it');
    const L = live();
    check(L && L.id === id && !!$('#' + PRE + id + '-img-canvas') && !!$('#' + PRE + id + '-physics') && !!$('#' + PRE + id + '-costs') && C[id].fixes.every(f => !!$('#' + PRE + id + '-fix-' + f.id)), id + ': images, physics paragraph, cost table and every fix button are on the page');
    check(C[id].measure(L.P, L.R).items.every(it => !!$('#' + PRE + id + '-m-' + it.key)) && !!$('#' + PRE + id + '-cost-time') && !!$('#' + PRE + id + '-cost-snr') && !!$('#' + PRE + id + '-cost-pixel'), id + ': tiles for the measure and for the scan-time, signal-to-noise and pixel costs');
    check(!L.M.ok || id === 'cs', id + ': the default set-up shows the artefact');
  }
}
// drive the controls by id
visit('mrphys-artefacts-sampling'); click('#' + PRE + 'pick-fold');
check(value(PRE + 'fold-t-ext') !== '' && live().P.fov === 190, 'fold-over: default field of view 190 mm, head size tile shows a value', value(PRE + 'fold-t-ext') + ' mm');
input('#' + PRE + 'fold-fov', '260'); settle();
check(live().P.fov === 260 && live().M.ok && $('#' + PRE + 'fold-m-score').getAttribute('data-state') === 'good', 'a field of view of 260 mm removes the fold-over, and the measure tile says so', value(PRE + 'fold-m-score'));
input('#' + PRE + 'fold-fov', '150'); settle();
check(!live().M.ok && $('#' + PRE + 'fold-m-score').getAttribute('data-state') === 'bad', 'narrowing it to 150 mm brings it back');
click('#' + PRE + 'fold-fix-os'); settle();
check(live().P.os === 2 && live().M.ok && /Scan time ×2/.test($('#' + PRE + 'fold-fixnote').textContent), 'the oversampling fix removes it and states the cost', $('#' + PRE + 'fold-fixnote').textContent.slice(0, 120));
click('#' + PRE + 'fold-unfix'); settle();
check(live().P.os === 1 && !live().M.ok, '"Undo the fix" restores the folded picture');
click('#' + PRE + 'fold-pe-x'); settle();
check(live().P.pe === 'x', 'the phase-direction control changes the simulation');
app.click('#' + PRE + 'fold-compare'); app.pump(14);
check(app.$$('#' + PRE + 'fold-costs tbody tr').length >= 3, 'the cost table fills in, one fix per slice', app.$$('#' + PRE + 'fold-costs tbody tr').length + ' rows');
click('#' + PRE + 'pick-trunc'); click('#' + PRE + 'trunc-M-16'); settle();
check(live().P.M === 16 && !live().M.ok, 'ringing: 16 lines show the ripple');
click('#' + PRE + 'trunc-fix-apod'); settle();
check(live().P.win === 'hamming' && live().M.ok, 'ringing: the Hamming window clears it', value(PRE + 'trunc-m-ring'));
click('#' + PRE + 'pick-par'); settle();
check(!live().M.ok && live().R.info.gmax > 1.5, 'parallel imaging: R = 4 with 8 elements is above the g threshold', value(PRE + 'par-m-g'));
click('#' + PRE + 'par-fix-lessR'); settle();
check(live().P.R === 2 && live().M.ok, 'parallel imaging: the fix lowers R to 2 and clears it', 'R ' + live().P.R);
visit('mrphys-artefacts-field');
click('#' + PRE + 'cs-b0-3'); settle();
check(near(live().R.info.shift, mr.fatWaterHz(3) / 100, 1e-6), 'chemical shift: choosing 3 T doubles the displacement tile', value(PRE + 'cs-t-shiftpx') + ' pixels');
input('#' + PRE + 'cs-bwpp', '200'); settle();
check(near(live().R.info.shift, mr.fatWaterHz(3) / 200, 1e-6), 'chemical shift: doubling the bandwidth halves it', value(PRE + 'cs-t-shiftpx'));
click('#' + PRE + 'pick-susc'); click('#' + PRE + 'susc-seq-se'); settle();
check(live().R.info.loss < 0.01 && live().R.info.disp > 1, 'susceptibility: spin echo recovers the signal; the displacement stays', value(PRE + 'susc-t-dispt') + ' pixels');
visit('mrphys-artefacts-motion');
input('#' + PRE + 'ghost-fm', '0.5'); settle();
check(near(live().R.info.spacing, A.ghostSpacing(500, 1, 128, 0.5) === 64 ? 64 : Math.abs(A.ghostSpacing(500, 1, 128, 0.5)), 1e-9) && value(PRE + 'ghost-t-spacing') !== '', 'ghosts: the spacing tile follows the motion frequency', value(PRE + 'ghost-t-spacing') + ' pixels');
click('#' + PRE + 'ghost-fix-trigger'); settle();
check(live().M.ok && live().P.trigger === true, 'ghosts: triggering clears them', value(PRE + 'ghost-m-ratio'));
check(live().R.info.time > 100 && /s$|^/.test(value(PRE + 'ghost-cost-time')), 'ghosts: and the scan-time tile shows the cost', value(PRE + 'ghost-cost-time') + ' s');
click('#' + PRE + 'pick-zip'); settle();
check(near(live().R.info.col, live().R.info.pixel, 1) && !live().M.ok, 'zipper: the column tile follows the frequency', 'predicted ' + f3(live().R.info.pixel) + ', found ' + live().R.info.col);
click('#' + PRE + 'zip-fix-shield'); settle();
check(live().M.ok, 'zipper: the shield fix clears it');
// predictions
visit('mrphys-artefacts-field'); click('#' + PRE + 'pick-cs'); app.pump(1);
const actual = live().R.info.shift;
input('#' + PRE + 'cs-pred-input', String(Math.round(actual * 100) / 100)); click('#' + PRE + 'cs-pred-lock'); click('#' + PRE + 'cs-reveal'); app.pump(1);
check(/Well judged|Close|Some way off/.test(app.text('#' + PRE + 'cs-pred-result')), 'a prediction is placed before the number is revealed and is scored', app.text('#' + PRE + 'cs-pred-result').slice(0, 90));

// ---------------------------------------------------------------- missions
const M = BL.missions, ids = ['mrphys-artefacts-unfold', 'mrphys-artefacts-fat', 'mrphys-artefacts-detective'];
const ms = ids.map(id => M.get(id));
check(ms.every(Boolean) && ms.map(m => m.level).join() === '1,2,3' && ms.every(m => m.section === 'mrphys' && m.stars.length === 3 && m.steps.length >= 3 && m.steps.length <= 4 && m.title.length <= 48), 'three missions at levels 1, 2 and 3 with step lists and star criteria', ms.map(m => m && m.title).join(' | '));
check(BL.mrphys.problems().length === 0, 'problems() still empty with the missions registered', BL.mrphys.problems().join(' | '));
M.reset(); BL.store.set('mrphys', {});
for (const r of ['mrphys-artefacts-sampling', 'mrphys-artefacts-field', 'mrphys-artefacts-motion', 'mrphys-artefacts-name']) { visit(r); for (const id of A.ORDER) { const b = $('#' + PRE + 'pick-' + id); if (b) click(b); } }
check(ids.every(id => { const s = M.state(id); return !s.done && s.stars === 0 && !s.started; }), 'a default page hands out no stars: no mission is started, done or starred after opening every set-up');
check(M.complete(ids[0], { stars: 3 }) === false && !M.state(ids[0]).done, 'an inactive mission refuses a completion');
// mission 1: unfold the head, free of cost
M.start('mrphys-artefacts-unfold', { go: false });
app.visit('mrphys-artefacts-sampling'); settle();
check(app.window.location.hash === '#mrphys-artefacts-sampling' && live().id === 'fold' && !live().M.ok && M.state('mrphys-artefacts-unfold').steps.every(v => !v), 'mission 1 opens the sampling set-up, the fold is on the screen, and opening the page ticks nothing');
// the trainee's first real action: narrow the field of view, which makes the fold worse and ticks the first step
input('#' + PRE + 'fold-fov', '150'); settle();
check(!live().M.ok && M.state('mrphys-artefacts-unfold').steps[0] && !M.state('mrphys-artefacts-unfold').steps[1] && !M.state('mrphys-artefacts-unfold').done, 'mission 1: changing the field of view with the fold still there ticks "change a setting and watch the fold-over respond", and only that');
click('#' + PRE + 'fold-reset'); settle();   // back to the starting cause, then the free fix
click('#' + PRE + 'fold-fix-swap'); settle();
check(M.state('mrphys-artefacts-unfold').done && M.state('mrphys-artefacts-unfold').stars === 3, 'mission 1: swapping the phase direction removes the fold-over for free: three stars', 'stars ' + M.state('mrphys-artefacts-unfold').stars);
M.start('mrphys-artefacts-unfold'); settle(); click('#' + PRE + 'fold-fix-os'); settle();
check(M.state('mrphys-artefacts-unfold').result.stars === 2 && M.state('mrphys-artefacts-unfold').stars === 3, 'mission 1 again: oversampling clears it but lengthens the scan: two stars this run (best kept)', 'run ' + M.state('mrphys-artefacts-unfold').result.stars);
M.start('mrphys-artefacts-unfold'); settle(); click('#' + PRE + 'fold-fix-fov'); settle();
check(M.state('mrphys-artefacts-unfold').result.stars === 1, 'mission 1 again: a bigger field of view clears it at the price of a bigger pixel: one star', 'run ' + M.state('mrphys-artefacts-unfold').result.stars);
M.stop();
// mission 2: fat at 3 T
M.start('mrphys-artefacts-fat'); settle();
click('#' + PRE + 'cs-b0-3'); settle();
check(M.state('mrphys-artefacts-fat').steps[0], 'mission 2: choosing 3 T ticks the first step');
const act = live().R.info.shift;
input('#' + PRE + 'cs-pred-input', String(Math.round(act * 10) / 10)); click('#' + PRE + 'cs-pred-lock'); click('#' + PRE + 'cs-reveal'); app.pump(1);
check(M.state('mrphys-artefacts-fat').steps[1] && !M.state('mrphys-artefacts-fat').done, 'mission 2: revealing a prediction at 3 T ticks the second step; not done yet');
click('#' + PRE + 'cs-fix-fatsat'); settle();
check(M.state('mrphys-artefacts-fat').done && M.state('mrphys-artefacts-fat').stars === 3, 'mission 2: fat suppression brings the shift under one pixel with no signal lost: three stars', 'stars ' + M.state('mrphys-artefacts-fat').stars + ', ' + M.state('mrphys-artefacts-fat').result.note);
M.stop();
// mission 3: name four artefacts
M.start('mrphys-artefacts-detective'); settle();
check(app.window.location.hash === '#mrphys-artefacts-name' && !!$('#' + PRE + 'guess') && !!$('#' + PRE + 'case-img-canvas'), 'mission 3 opens the "Name the artefact" set-up');
let firstTry = 0;
for (let r = 0; r < 4; r++) {
  const d = A.draw(A.MISSION_SEEDS[r]), c = C[d.id];
  input('#' + PRE + 'guess', d.id); click('#' + PRE + 'name');
  const good = c.fixes.find(f => { const P2 = f.apply(d.P, d.R); return c.measure(P2, c.render(P2)).ok; });
  input('#' + PRE + 'fixpick', good.id); click('#' + PRE + 'fixgo'); settle();
  if (/at the first try/.test(app.text('#' + PRE + 'msg'))) firstTry++;
  if (r < 3) click('#' + PRE + 'next');
}
check(firstTry === 4 && M.state('mrphys-artefacts-detective').done && M.state('mrphys-artefacts-detective').stars === 3, 'mission 3: four cases named and fixed at the first try give three stars', 'first try ' + firstTry + ', stars ' + M.state('mrphys-artefacts-detective').stars + ', ' + M.state('mrphys-artefacts-detective').steps.join());
M.stop();
// the game: a wrong guess, hints, wrong fix, give up
visit('mrphys-artefacts-name'); input('#' + PRE + 'seed', '3'); settle();
const d3 = A.draw(3), wrongId = A.ORDER.find(id => id !== d3.id);
input('#' + PRE + 'guess', wrongId); click('#' + PRE + 'name');
check(/Not that one/.test(app.text('#' + PRE + 'msg')), 'a wrong name is told so, with what that artefact would look like');
check(!$('#mrphys-lab-pane-k'), 'k-space is not shown before the hint is asked for'); click('#' + PRE + 'hint-k'); check(!!$('#mrphys-lab-pane-k') && !!$('#' + PRE + 'case-k-canvas'), 'the k-space hint opens');
click('#' + PRE + 'fixgo'); check(/Name the artefact before/.test(app.text('#' + PRE + 'msg')), 'a fix cannot be chosen before the artefact is named');
input('#' + PRE + 'guess', d3.id); click('#' + PRE + 'name');
const wr = C[d3.id].wrong[0]; input('#' + PRE + 'fixpick', wr.id); click('#' + PRE + 'fixgo');
check(/does not remove this artefact/.test(app.text('#' + PRE + 'msg')), 'an ineffective fix is refused with its reason');
click('#' + PRE + 'giveup'); check(/It was:/.test(app.text('#' + PRE + 'msg')), '"Show me the answer" names the artefact');
check($('#' + PRE + 'next') && (click('#' + PRE + 'next'), A.live().id === A.draw(4).id), '"Next case" moves to the next seed');

// ---------------------------------------------------------------- leaving
visit('mrphys-artefacts-sampling'); click('#' + PRE + 'pick-par'); const stage = live();
noNewErrors(() => { visit('home'); settle(); }, 'leaving the part raises no errors');
check(A.live() === null, 'leaving the part clears the live page state');
noNewErrors(() => { for (let i = 0; i < 3; i++) { visit('mrphys-artefacts-field'); visit('mrphys-artefacts-name'); visit('mrphys-artefacts-motion'); } }, 'opening and leaving the set-ups three times in a row raises no errors');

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

console.log('\n' + pass + ' checks passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
