/* MR physics lab, part 1: Image and contrast. A head slice drawn from the engine's tissue table and signal equations (BL.mr), with
   the null-point work, a contrast map over the (TR, TE) plane, fat-nulled and fluid-nulled inversion recovery, the real against
   magnitude pitfall and contrast per unit time. Registers itself in BL.MRPARTS (see the header of mrphys.js).
   Set-ups: contrast-t1w, contrast-t2w, contrast-flair, contrast-stir (proton density weighting is a quick-set button, because the
   shell allows four set-ups per part). Missions: mrphys-contrast-reverse, mrphys-contrast-nullfluid, mrphys-contrast-twins.

   PURE FUNCTIONS, BL.mr.contrast (units as the engine: ms, Hz, mm; signals in units of M0 with proton density of CSF = 1)
     NOISE_REF = 0.01   noise standard deviation of one average at the reference matrix, as a fraction of a fully recovered proton
                        density 1 signal (typical, a teaching value: real noise depends on coil, voxel and bandwidth)
     NY_REF = 128       the reference number of phase-encode lines (and of read points)
     tissueSet(B0, lesion?) -> { key: row }  the engine's rows, the lesion's t1, t2, pd replaced by lesion = { t1, t2, pd }
     seqFor(S, mode)        -> a sequence object for BL.mr.signal from a state { kind 'se' | 'ir' | 'gre', TR, TE, TI, flip };
                               mode 'real' gives signed inversion recovery, anything else the magnitude
     signals(set, seq)      -> { key: signal };  image(ph, set, seq, o) -> Float32Array via BL.mr.render
     nullTable(set, TR, TE) -> [{ key, name, t1, ti, fits }] the inversion time that nulls each tissue (BL.mr.tiNull); fits: TI + TE < TR
     contrastValue(sa, sb)  -> |sa - sb|;  relContrast(sa, sb) -> |sa - sb| / max(|sa|, |sb|)
     scanTimeMs(TR, ny, nex)-> TR ny nex (one slice, one line per TR);  relSNR(S, nex, ny) = |S| sqrt(nex) sqrt(NY_REF / ny) / NOISE_REF (fixed field of view)
     efficiency(dS, tMs, nex = 1) -> dS sqrt(nex) / sqrt(t in s): contrast-to-noise per square root of the time, in units of the noise
                               of one average. Averaging n times multiplies the contrast-to-noise ratio by sqrt(n) and the time by n, so
                               this figure does not change with the averages: it is what a shorter TR can win or lose.
     contrastMap(set, a, b, seq, { trMin, trMax, teMin, teMax, nx, ny, metric 'diff' | 'eff', scanLines, nex })
                            -> { nx, ny, x0, y0, dx, dy, v (row j = TE), best { value, tr, te }, max, ... } over cell centres; cells with
                               TE above half of TR (or with TR below TI + TE for inversion recovery) are 0 and never best.
     weighting(set, seq)    -> { label, nulled: [keys] } the weighting in words
     irAmbiguity(ta, tb, TR, TE) -> [TI ms] where the real signals of two tissues are equal and opposite, so the magnitude image shows
                               them equally bright although one is inverted
     noisy(img, sigma, seed)-> { real, mag } complex Gaussian noise (BL.mr.noise, seeded) added to a real-valued signal image
     SETUPS                 the starting values of each set-up
     current()              the state and results of the page that is open (for tests): { S, signals, mag, real, img }
*/
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt;
  BL.mr = BL.mr || {};
  const C = BL.mr.contrast = BL.mr.contrast || {};
  const ID = 'mrphys-contrast';

  C.NOISE_REF = 0.01;
  C.NY_REF = 128;

  // ================================================================ pure functions
  C.tissueSet = function (B0, lesion) {
    const set = {};
    for (const r of BL.mr.tissues(B0)) set[r.key] = r;
    if (lesion && set.lesion) { for (const k of ['t1', 't2', 'pd']) if (lesion[k] > 0) set.lesion[k] = +lesion[k]; }
    return set;
  };
  C.seqFor = function (S, mode) {
    if (S.kind === 'ir') return { kind: mode === 'real' ? 'ir' : 'irmag', TR: S.TR, TE: S.TE, TI: S.TI };
    if (S.kind === 'gre') return { kind: 'gre', TR: S.TR, TE: S.TE, flip: S.flip };
    return { kind: 'se', TR: S.TR, TE: S.TE };
  };
  C.signals = function (set, seq) {
    const out = {};
    for (const k of Object.keys(set)) out[k] = BL.mr.signal(set[k], seq);
    return out;
  };
  C.image = function (ph, set, seq, o) {
    const sg = C.signals(set, seq);
    return BL.mr.render(ph, k => (sg[k] === undefined ? 0 : sg[k]), o);
  };
  C.nullTable = function (set, TR, TE) {
    return Object.keys(set).map(k => { const t = set[k], ti = BL.mr.tiNull(t.t1, TR); return { key: k, name: t.name, t1: t.t1, ti: ti, fits: ti + (TE || 0) < TR }; });
  };
  C.contrastValue = (sa, sb) => Math.abs(sa - sb);
  C.relContrast = (sa, sb) => { const m = Math.max(Math.abs(sa), Math.abs(sb)); return m > 0 ? Math.abs(sa - sb) / m : 0; };
  C.scanTimeMs = (TR, ny, nex) => TR * ny * nex;
  // at a fixed field of view the voxel shrinks as 1 / lines and the samples grow as lines: SNR goes as 1 / sqrt(lines)
  C.relSNR = (S, nex, ny) => Math.abs(S) * Math.sqrt(nex) * Math.sqrt(C.NY_REF / ny) / C.NOISE_REF;
  C.efficiency = (dS, tMs, nex) => (tMs > 0 ? dS * Math.sqrt(nex || 1) / Math.sqrt(tMs / 1000) : 0);
  C.contrastMap = function (set, a, b, seq, o) {
    o = o || {};
    const nx = o.nx || 56, ny = o.ny || 44, trMin = o.trMin, trMax = o.trMax, teMin = o.teMin, teMax = o.teMax, lines = o.scanLines || C.NY_REF, nex = o.nex || 1;
    const dx = (trMax - trMin) / nx, dy = (teMax - teMin) / ny, v = new Float32Array(nx * ny), ta = set[a], tb = set[b], ir = seq.kind === 'ir' || seq.kind === 'irmag';
    let best = { value: -Infinity, tr: NaN, te: NaN }, max = 0;
    for (let j = 0; j < ny; j++) {
      const te = teMin + (j + 0.5) * dy;
      for (let i = 0; i < nx; i++) {
        const tr = trMin + (i + 0.5) * dx;
        if (te > 0.5 * tr || (ir && tr < seq.TI + te)) { v[j * nx + i] = 0; continue; }
        const s = Object.assign({}, seq, { TR: tr, TE: te });
        let d = Math.abs(BL.mr.signal(ta, s) - BL.mr.signal(tb, s));
        if (o.metric === 'eff') d = C.efficiency(d, C.scanTimeMs(tr, lines, nex), nex);
        v[j * nx + i] = d;
        if (d > max) max = d;
        if (d > best.value) best = { value: d, tr: tr, te: te };
      }
    }
    return { nx: nx, ny: ny, x0: trMin + dx / 2, y0: teMin + dy / 2, dx: dx, dy: dy, v: v, best: best, max: max, trMin: trMin, trMax: trMax, teMin: teMin, teMax: teMax };
  };
  C.weighting = function (set, seq) {
    const m = k => set[k], t1 = (m('wm').t1 + m('gm').t1) / 2, t2 = (m('wm').t2 + m('gm').t2) / 2;
    const rT = seq.TR / t1, rE = seq.TE / t2;
    if (seq.kind === 'ir' || seq.kind === 'irmag') {
      const sg = C.signals(set, seq), top = Math.max.apply(null, Object.keys(sg).map(k => Math.abs(sg[k])));
      const nulled = Object.keys(sg).filter(k => top > 0 && Math.abs(sg[k]) < 0.05 * top);
      return { label: 'Inversion recovery, ' + (rE >= 0.8 ? 'T1 and T2 weighted' : 'T1 weighted') + (nulled.length ? ', ' + nulled.map(k => set[k].name.toLowerCase()).join(' and ') + ' nulled' : ''), nulled: nulled };
    }
    if (seq.kind === 'gre') {
      const a = seq.flip * Math.PI / 180, ernst = Math.acos(Math.exp(-seq.TR / t1)), tw = a > ernst * 1.2 ? 'T1 weighted' : a < ernst * 0.6 ? (seq.TE > 0.5 * t2 ? 'T2* weighted' : 'proton density weighted') : 'mixed weighting';
      return { label: 'Gradient echo, ' + tw, nulled: [] };
    }
    let label;
    if (rT < 1.2 && rE < 0.8) label = 'T1 weighted';
    else if (rT >= 1.5 && rE >= 0.8) label = 'T2 weighted';
    else if (rT >= 1.5) label = 'Proton density weighted';
    else if (rT < 1.2) label = 'Mixed, T1 and T2 effects oppose';
    else label = 'Mixed weighting';
    return { label: label, nulled: [] };
  };
  // the inversion times at which two tissues' real signals are equal and opposite (so the magnitude image shows them equally bright)
  C.irAmbiguity = function (ta, tb, TR, TE) {
    const f = ti => BL.mr.ir(ta, TR, ti, TE) + BL.mr.ir(tb, TR, ti, TE), out = [], N = 800, hi = Math.max(10, TR - (TE || 0) - 1);
    let prev = f(1);
    for (let i = 1; i <= N; i++) {
      const ti = 1 + (hi - 1) * i / N, cur = f(ti);
      if ((prev < 0 && cur >= 0) || (prev > 0 && cur <= 0)) {
        let lo = 1 + (hi - 1) * (i - 1) / N, up = ti, flo = prev;
        for (let k = 0; k < 60; k++) { const mid = (lo + up) / 2, fm = f(mid); if ((fm < 0) === (flo < 0)) { lo = mid; flo = fm; } else up = mid; }
        const x = (lo + up) / 2, sa = BL.mr.ir(ta, TR, x, TE), sb = BL.mr.ir(tb, TR, x, TE);
        if (sa * sb < 0) out.push(x);
      }
      prev = cur;
    }
    return out;
  };
  C.noisy = function (img, sigma, seed) {
    const n = img.length, re = new Float64Array(n), im = new Float64Array(n);
    for (let i = 0; i < n; i++) re[i] = img[i];
    BL.mr.noise(re, im, sigma, BL.mr.rng(seed || 7));
    const real = new Float32Array(n), mag = new Float32Array(n);
    for (let i = 0; i < n; i++) { real[i] = re[i]; mag[i] = Math.hypot(re[i], im[i]); }
    return { real: real, mag: mag };
  };
  C.SETUPS = {
    t1w: { kind: 'se', TR: 450, TE: 12, TI: 500, flip: 30, nex: 2, ny: 128, noise: 0, a: 'wm', b: 'csf', sweep: 'TR', irmode: 'mag', tissue: 'csf' },
    t2w: { kind: 'se', TR: 4000, TE: 100, TI: 500, flip: 30, nex: 1, ny: 128, noise: 0, a: 'gm', b: 'wm', sweep: 'TE', irmode: 'mag', tissue: 'csf' },
    // TI of the two inversion-recovery set-ups is not stored: it is the null of nullTissue at the set-up's TR, worked out when the page opens
    flair: { kind: 'ir', TR: 9000, TE: 100, TI: 2000, flip: 30, nex: 1, ny: 128, noise: 2, a: 'csf', b: 'wm', sweep: 'TI', irmode: 'mag', tissue: 'csf', nullTissue: 'csf', predTR: 6000 },
    stir: { kind: 'ir', TR: 3500, TE: 40, TI: 100, flip: 30, nex: 1, ny: 128, noise: 2, a: 'fat', b: 'wm', sweep: 'TI', irmode: 'mag', tissue: 'fat', nullTissue: 'fat', predTR: 2500 },
  };
  const QUICK = { t1w: [450, 12], pdw: [4000, 12], t2w: [4000, 100] };
  let CUR = null;
  C.current = () => (CUR ? { S: Object.assign({}, CUR.S), signals: CUR.signals, mag: CUR.mag, real: CUR.real, img: CUR.img, imgReal: CUR.imgReal, map: CUR.map } : null);

  const mmss = ms => { const s = Math.round(ms / 1000); return s >= 120 ? Math.floor(s / 60) + ' min ' + String(s % 60).padStart(2, '0') + ' s' : ms >= 10000 ? s + ' s' : fmt.sig(ms / 1000, 3) + ' s'; };
  C.timeText = mmss;

  // ================================================================ missions
  const MIS = [
    { id: 'mrphys-contrast-reverse', title: 'Turn the fluid dark', level: 1, preset: 'contrast-t2w',
      goal: 'Start with the T2-weighted image, where cerebrospinal fluid is the brightest tissue, and change TR and TE until the fluid is darker than white matter.',
      steps: ['Shorten TR to under 3000 ms', 'Shorten TE to under 60 ms', 'See the weighting tile read T1 weighted'],
      hint: 'T1 weighting needs a TR shorter than the T1 of the tissues and a short TE. The quick-set buttons show where to start.',
      learn: 'Fluid has a very long T1, so with a short TR it recovers little between excitations and gives little signal. With a long TR and a long TE the fluid is bright because its T2 is also very long.',
      stars: ['Fluid darker than white matter', 'Fluid at least 40 % darker than white matter', 'Also under 90 seconds of scan time'] },
    { id: 'mrphys-contrast-nullfluid', title: 'Null the fluid with the inversion time', level: 2, preset: 'contrast-flair',
      goal: 'The fluid-nulled image opens with the fluid dark. Shorten TR (6000 ms is a good try) and then choose the new inversion time that makes cerebrospinal fluid vanish again.',
      steps: ['Lock in a prediction of the new null time', 'Change TR and move TI until the fluid goes dark', 'Check it on the real image'],
      hint: 'The null time is T1 ln(2 / (1 + exp(-TR / T1))). Try the prediction panel and the table of null times.',
      learn: 'The inverted magnetisation of a tissue passes through zero at a time set by its own T1 and by TR. Exciting at that moment gives no signal from it, so one tissue can be removed from the image.',
      stars: ['Fluid signal under 10 % of white matter', 'Under 3 %', 'Under 1 %'] },
    { id: 'mrphys-contrast-twins', title: 'Make two tissues look identical', level: 3, preset: 'contrast-stir',
      goal: 'In the fat-nulled set-up, choose TI so that fat and white matter are equally bright in the magnitude image although one of them is inverted.',
      steps: ['Move TI away from the fat null', 'Reach a TI where fat and white matter have opposite signs', 'Switch to the real image to confirm the signs'],
      hint: 'The two real signals must be equal and opposite. The pitfall panel lists the inversion times where that happens.',
      learn: 'A magnitude image throws away the sign of the signal, so a tissue before its null and a tissue after its null can look the same. A phase-sensitive (real) image keeps the sign.',
      stars: ['Brightness within 10 % and opposite signs', 'Within 4 %', 'Within 2 %'] },
  ];
  for (const m of MIS) { try { BL.addMission(Object.assign({ section: 'mrphys' }, m)); } catch (e) { console.error(e); } }

  // Starting a contrast mission puts the part back to the mission's own set-up. The part keeps one setting between visits, the field
  // strength (it sets every tissue's T1 and T2, so it sets where a null falls and how bright the fluid is), so the saved value is
  // forgotten when a contrast mission starts and the part opens at 1.5 T. The other controls open at the preset's own values each time.
  if (BL.missions && BL.missions.on) BL.missions.on(ev => {
    if (!ev || ev.type !== 'start' || !/^mrphys-contrast-/.test(String(ev.id))) return;
    const raw = BL.store.get('mrphys', null);
    if (!raw || typeof raw !== 'object' || !raw.parts || !raw.parts.contrast || raw.parts.contrast.B0 === undefined) return;
    const s = JSON.parse(JSON.stringify(raw)); delete s.parts.contrast.B0; BL.store.set('mrphys', s);
  });

  // ================================================================ the part
  (BL.MRPARTS = BL.MRPARTS || []).push({
    id: 'contrast', order: 1, title: 'Image and contrast', tab: 'Contrast',
    blurb: 'Why one slice of the head looks different in a T1, a T2 and an inversion-recovery image, and how to place the null point.',
    purpose: 'Change TR, TE and TI and watch tissue signals, the image and the contrast between two tissues respond. Find the inversion time that nulls fluid or fat, see why a magnitude image can mislead near a null, and count contrast per unit time.',
    limits: 'Signals come from closed-form equations with ideal pulses, one T1 and one T2 per tissue, instant readout (TE far shorter than TR), no flow, no magnetisation transfer and no field error. Tissue values are typical teaching values; the tissue table lists the source of each. The head slice is drawn from simple shapes with no coil shading. Noise is added to the finished image, not to sampled k-space. Scan time here counts one slice, one phase-encode line per TR; multi-slice packing, parallel imaging and partial Fourier are in the Fast imaging part.',
    about() {
      return [
        h('p', {}, 'A spin echo gives each tissue a signal that grows with the recovery of its longitudinal magnetisation and falls with the decay of the transverse magnetisation: S = PD (1 - 2 exp(-(TR - TE/2)/T1) + exp(-TR/T1)) exp(-TE/T2). Inversion recovery adds a 180 degree pulse a time TI before the excitation, so the signal becomes S = PD (1 - 2 exp(-TI/T1) + exp(-TR/T1)) exp(-TE/T2), which is negative before the tissue’s null and positive after it.'),
        h('p', {}, 'The null time TI = T1 ln(2 / (1 + exp(-TR/T1))) falls to T1 ln 2 when TR is long. A magnitude image shows |S|, which loses the sign; a real (phase-sensitive) image keeps it. With noise the magnitude of a nulled tissue is not zero but about 1.25 times the noise standard deviation.'),
        h('p', {}, 'With the typical values for living brain in the tissue table, white matter has the shorter T1, so it is clearly brighter than grey matter in a short-TR spin echo, at 1.5 T and at 3 T; fluid is darkest. With a long TR and a long TE the order reverses and fluid is brightest.'),
        h('p', {}, 'Contrast per unit time is the contrast-to-noise ratio divided by the square root of the scan time. Averaging n times multiplies contrast-to-noise by the square root of n and the time by n, so this ratio is the same for any number of averages, and it is the fair way to compare a short TR with a long one.'),
        h('p', {}, 'The existing MR and PET page covers the basic weighting. Open ', h('a', { href: '#imaging-contrast', id: ID + '-link-imaging' }, 'MR contrast in brief'), ' for a one-screen version; this part adds the null point, the contrast map, the magnitude pitfall and the efficiency measure.'),
      ];
    },
    presets: [
      { id: 'contrast-t1w', title: 'T1-weighted spin echo', hint: 'Short TR, short TE' },
      { id: 'contrast-t2w', title: 'T2-weighted spin echo', hint: 'Long TR, long TE' },
      { id: 'contrast-flair', title: 'Fluid-nulled inversion recovery', hint: 'Choose TI to remove the fluid signal' },
      { id: 'contrast-stir', title: 'Fat-nulled inversion recovery', hint: 'Choose TI to remove the fat signal' },
    ],
    enter: enter,
  });

  function enter(wb, presetId, ctx) {
    const ui = BL.ui, M = BL.mrphys, MS = BL.missions;
    const key = (presetId || 'contrast-t1w').replace(/^contrast-/, '');
    const base = C.SETUPS[key] || C.SETUPS.t1w;
    const S = Object.assign({ B0: ctx.get('B0', 1.5), shown: ['wm', 'gm', 'csf', 'lesion'], metric: 'diff', lesion: null }, base);
    const ph = BL.mr.phantom('head', 128);
    const startTI = () => (base.nullTissue ? Math.round(BL.mr.tiNull(BL.mr.tissue(base.nullTissue, S.B0).t1, S.TR)) : S.TI);
    S.TI = startTI();
    let lesionDefault = BL.mr.tissue('lesion', S.B0), dirtyAmb = true;
    S.lesion = { t1: lesionDefault.t1, t2: lesionDefault.t2, pd: lesionDefault.pd };
    const ctl = {};
    const NAMES = {}; for (const r of BL.mr.tissues(S.B0)) NAMES[r.key] = r.name;
    const tissueItems = BL.mr.TISSUE_KEYS.map(k => [k, NAMES[k]]);

    // ---------------------------------------------------------------- the pictures
    const pair = h('div', { class: 'mrphys-contrast-pair', id: ID + '-pair' });
    wb.stage.appendChild(pair);
    const viewMag = ctx.own(M.imageView(pair, { id: ID + '-img', label: 'Head slice, magnitude image', unit: 'a.u.', maxH: 420 }));
    const viewReal = ctx.own(M.imageView(pair, { id: ID + '-imgreal', label: 'Head slice, real (signed) image', unit: 'a.u.', maxH: 420 }));
    const capMag = h('div', { class: 'mrphys-contrast-cap', id: ID + '-cap-mag' }), capReal = h('div', { class: 'mrphys-contrast-cap', id: ID + '-cap-real' });
    viewMag.el.insertBefore(capMag, viewMag.el.firstChild); viewReal.el.insertBefore(capReal, viewReal.el.firstChild);
    const seqHost = h('div', { class: 'mrphys-contrast-seqhost' });
    const sd = ctx.own(M.seqDiagram(seqHost, { id: ID + '-seq', rows: ['rf', 'gss', 'gpe', 'gro', 'sig'], label: 'Pulse sequence timing' }));

    // ---------------------------------------------------------------- controls
    const mk = (id, label, unit, min, max, step, val, fn, extra) => ui.slider(Object.assign({ id: ID + '-' + id, label: label, unit: unit, min: min, max: max, step: step, value: val, onChange: fn }, extra || {}));
    ctl.kind = ui.seg({ id: ID + '-kind', label: 'Sequence', value: S.kind, items: [['se', 'Spin echo'], ['ir', 'Inversion recovery'], ['gre', 'Gradient echo']], onChange: v => { S.kind = v; if (v !== 'ir' && S.sweep === 'TI') { S.sweep = 'TR'; ctl.sweep.set('TR', false); } paintVisibility(); update(true); } });
    ctl.b0 = ui.seg({ id: ID + '-b0', label: 'Field strength', value: S.B0 === 3 ? 'b3' : 'b15', items: [['b15', '1.5 T'], ['b3', '3 T']], onChange: v => {
      S.B0 = v === 'b3' ? 3 : 1.5; ctx.set('B0', S.B0);
      lesionDefault = BL.mr.tissue('lesion', S.B0); S.lesion = { t1: lesionDefault.t1, t2: lesionDefault.t2, pd: lesionDefault.pd };
      ctl.lt1.set(S.lesion.t1, false); ctl.lt2.set(S.lesion.t2, false); ctl.lpd.set(S.lesion.pd, false); update(true); } });
    ctl.tr = mk('tr', 'Repetition time, TR', 'ms', 20, 12000, 10, S.TR, v => { S.TR = v; update(true); }, { log: true });
    ctl.te = mk('te', 'Echo time, TE', 'ms', 1, 250, 1, S.TE, v => { S.TE = v; update(true); });
    ctl.ti = mk('ti', 'Inversion time, TI', 'ms', 10, 4500, 1, S.TI, v => { S.TI = v; update(true); });
    ctl.flip = mk('flip', 'Flip angle', 'degrees', 2, 90, 1, S.flip, v => { S.flip = v; update(true); });
    const quick = h('div', { class: 'mrphys-contrast-quick', id: ID + '-quick' },
      ui.button({ id: ID + '-quick-t1w', label: 'T1 weighted', size: 'small', onClick: () => quickSet('t1w') }),
      ui.button({ id: ID + '-quick-pdw', label: 'Proton density', size: 'small', onClick: () => quickSet('pdw') }),
      ui.button({ id: ID + '-quick-t2w', label: 'T2 weighted', size: 'small', onClick: () => quickSet('t2w') }));
    function quickSet(q) { S.kind = 'se'; ctl.kind.set('se', false); S.TR = QUICK[q][0]; S.TE = QUICK[q][1]; ctl.tr.set(S.TR, false); ctl.te.set(S.TE, false); if (S.sweep === 'TI') { S.sweep = 'TR'; ctl.sweep.set('TR', false); } paintVisibility(); update(true); }
    ctl.nex = ui.stepper({ id: ID + '-nex', label: 'Averages', min: 1, max: 8, step: 1, value: S.nex, onChange: v => { S.nex = v; update(true); } });
    ctl.ny = ui.select({ id: ID + '-ny', label: 'Phase-encode lines', items: [[64, '64'], [128, '128'], [192, '192'], [256, '256']], value: S.ny, numeric: true, onChange: v => { S.ny = v; update(true); } });
    ctl.noise = mk('noise', 'Noise (percent of a proton density 1 signal)', '%', 0, 10, 0.5, S.noise, v => { S.noise = v; update(true); });
    ctl.lt1 = mk('les-t1', 'Lesion T1', 'ms', 100, 4500, 10, S.lesion.t1, v => { S.lesion.t1 = v; update(true); });
    ctl.lt2 = mk('les-t2', 'Lesion T2', 'ms', 10, 500, 1, S.lesion.t2, v => { S.lesion.t2 = v; update(true); });
    ctl.lpd = mk('les-pd', 'Lesion proton density', 'relative', 0.1, 1.2, 0.01, S.lesion.pd, v => { S.lesion.pd = v; update(true); });
    ctl.a = ui.select({ id: ID + '-tis-a', label: 'Tissue A', items: tissueItems, value: S.a, onChange: v => { S.a = v; update(true); } });
    ctl.b = ui.select({ id: ID + '-tis-b', label: 'Tissue B', items: tissueItems, value: S.b, onChange: v => { S.b = v; update(true); } });
    ctl.irmode = ui.seg({ id: ID + '-irmode', label: 'Tiles and chart follow', value: S.irmode, items: [['mag', 'Magnitude image'], ['real', 'Real (signed) image']], onChange: v => { S.irmode = v; update(true); } });
    ctl.sweep = ui.seg({ id: ID + '-sweep', label: 'Chart varies', value: S.sweep, items: [['TR', 'TR'], ['TE', 'TE'], ['TI', 'TI']], onChange: v => { S.sweep = v; update(false); } });
    ctl.shown = ui.seg({ id: ID + '-shown', label: 'Tissues on the chart (up to four)', multi: true, min: 1, value: S.shown.slice(), items: tissueItems, onChange: (v, el, info) => {
      let list = v.slice();
      while (list.length > 4) { const drop = list.find(x => !info || x !== info.clicked); list.splice(list.indexOf(drop), 1); }
      S.shown = list; ctl.shown.set(list, false); update(false); } });
    ctl.metric = ui.seg({ id: ID + '-metric', label: 'Contrast map shows', value: S.metric, items: [['diff', 'Signal difference'], ['eff', 'Per unit time']], onChange: v => { S.metric = v; update(false); } });
    ctl.reset = ui.button({ id: ID + '-reset', label: 'Reset set-up', icon: 'reset', kind: 'quiet', onClick: () => resetState() });
    wb.toolbar.appendChild(ctl.reset);
    wb.toolbar.appendChild(h('span', { class: 'sep' }));
    wb.toolbar.appendChild(h('a', { class: 'btn quiet', id: ID + '-open-basic', href: '#imaging-contrast' }, ui.icon('arrow-right', { size: 16 }), h('span', { class: 'btn-label', text: 'Basic contrast page' })));
    const gSeq = ui.group('Sequence', [ctl.kind, ctl.b0, ctl.tr, ctl.te, ctl.ti, ctl.flip, quick]);
    const gScan = ui.group('Scan', [ctl.nex, ctl.ny, ctl.noise]);
    const gLes = ui.group('Lesion (edit the tissue)', [ctl.lt1, ctl.lt2, ctl.lpd], { collapsible: true, open: false });
    const gTis = ui.group('Compare', [ctl.a, ctl.b, ctl.irmode, ctl.metric]);
    const gDisp = ui.group('Display', [viewMag.controls({ idPrefix: ID + '-win' })], { collapsible: true, open: false });
    const gChart = ui.group('Chart', [ctl.sweep, ctl.shown]);
    for (const g of [gSeq, gScan, gTis, gChart, gLes, gDisp]) wb.rail.appendChild(g);

    function paintVisibility() {
      const ir = S.kind === 'ir', gre = S.kind === 'gre';
      for (const [el, on] of [[ctl.ti, ir], [ctl.flip, gre], [ctl.irmode, ir]]) { const f = el; f.hidden = !on; if (el.setDisabled) el.setDisabled(!on); }
      viewReal.el.hidden = !ir; pair.classList.toggle('is-single', !ir);
      const tiBtn = ctl.sweep.button ? ctl.sweep.button('TI') : null; if (tiBtn) tiBtn.disabled = !ir;
      predPanel.hidden = !ir; ambPanel.hidden = !ir;
    }

    // ---------------------------------------------------------------- tiles
    const T = {};
    const tile = (id, label, unit, help) => (T[id] = ui.tile({ id: ID + '-t-' + id, label: label, unit: unit || '', help: help }));
    for (const t of [tile('weight', 'Weighting'), tile('contrast', 'Contrast, A against B', 'a.u.', 'The difference between the two signals, in units where a fully recovered proton density of 1 gives 1. In inversion recovery with the real image it is the signed difference.'),
      tile('snr', 'Relative SNR of tissue A', '', 'Signal over noise for one slice at the lines and averages chosen, with the noise reference given in the Scan group (typical). At a fixed field of view more lines mean smaller voxels, so it falls as 1 / sqrt(lines) and rises as sqrt(averages).'),
      tile('time', 'Scan time (one slice)'), tile('perTime', 'Contrast per unit time', 'a.u./√s', 'The contrast times the square root of the number of averages (the gain in contrast-to-noise), divided by the square root of the scan time in seconds. It does not change when the number of averages changes.'),
      tile('bright', 'Brightest tissue')]) wb.tiles.appendChild(t);

    // ---------------------------------------------------------------- chart, map, tables, predictions
    const chartBox = h('div', { class: 'mrphys-contrast-chart', id: ID + '-chart' });
    const chart = ctx.own(new BL.Chart(chartBox, { aspect: 0.5, maxH: 340, minH: 220 }));
    const mapCanvas = h('canvas', { id: ID + '-map-canvas', role: 'img', tabindex: '0', 'aria-label': 'Contrast map over TR and TE' });
    const mapCap = h('p', { class: 'mrphys-contrast-note', id: ID + '-map-note' });
    let mapData = null, mapRange = null;
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const mapStage = ctx.own(ui.stage(mapCanvas, { world: { x0: 0, x1: 1, y0: 0, y1: 1 }, yUp: true, stretch: true, zoom: false, height: 280, minH: 220, maxH: 340, pad: { l: 52, r: 78, t: 16, b: 40 },
      draw: (c, s) => drawMap(c, s), onPointer: (kind, w) => { if (!mapRange) return false; if (kind === 'down' || kind === 'move') { pickFromMap(w[0], w[1], kind === 'down'); return true; } return false; },
      onKey: ev => { if (!mapRange || ev.ctrlKey || ev.metaKey || ev.altKey) return false; const f = MAP_KEYS[ev.key]; if (!f) return false; keyOnMap(f, !!ev.shiftKey); return true; } }));
    // The keyboard way to the contrast map (the pointer picks the same two values): the arrow keys on the focused map move the operating
    // point by one step in TR (left and right: 5 % of TR, never less than 10 ms, the least the TR box steps by) and in TE (up and down:
    // 5 ms); Shift takes five steps at a time. The TR and TE boxes beside the map set the same two values. Each key press says where the
    // point is now (a picked point by pointer says it too, on the press, not on every move).
    const MAP_KEYS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
    function keyOnMap(f, big) {
      const n = big ? 5 : 1, dTR = Math.max(10, Math.round(0.05 * S.TR / 10) * 10);
      pickFromMap(S.TR + f[0] * n * dTR, S.TE + f[1] * n * 5, true);
    }
    function pickFromMap(tr, te, say) {
      ctl.tr.set(clamp(Math.round(tr / 10) * 10, 20, 12000), true); ctl.te.set(clamp(Math.round(te), 1, 250), true);
      if (say && CUR) { const sa = CUR.signals[S.a], sb = CUR.signals[S.b], A = CUR.set[S.a], B = CUR.set[S.b]; ui.announce('TR ' + fmt.sig(S.TR, 4) + ' ms, TE ' + fmt.sig(S.TE, 3) + ' ms. Contrast ' + fmt.sig(C.contrastValue(sa, sb), 3) + ' between ' + A.name.toLowerCase() + ' and ' + B.name.toLowerCase() + '.'); }
    }
    function drawMap(c, s) {
      if (!mapData) return;
      const map = ui.colormap('dose'), r = mapRange;
      s.image(mapData, map, { min: 0, max: mapData.max || 1, smooth: false });
      const dim = BL.css('--screen-dim') || '#8a97a8', ink = BL.css('--screen-ink') || '#dfe7f3';
      s.axis({ edge: 'bottom', from: r.trMin, to: r.trMax, at: r.teMin, label: 'TR', unit: 'ms', color: dim });
      s.axis({ edge: 'left', from: r.teMin, to: r.teMax, at: r.trMin, label: 'TE', unit: 'ms', color: dim });
      const p = s.toScreen(S.TR, S.TE);
      c.save(); c.strokeStyle = ink; c.lineWidth = 1.5; c.beginPath(); c.arc(p[0], p[1], 6, 0, 2 * Math.PI); c.moveTo(p[0] - 11, p[1]); c.lineTo(p[0] + 11, p[1]); c.moveTo(p[0], p[1] - 11); c.lineTo(p[0], p[1] + 11); c.stroke(); c.restore();
      if (isFinite(mapData.best.tr)) { const q = s.toScreen(mapData.best.tr, mapData.best.te); c.save(); c.strokeStyle = BL.css('--lamp') || '#f5b942'; c.lineWidth = 2; c.strokeRect(q[0] - 5, q[1] - 5, 10, 10); c.restore(); s.text('best', q[0] + 9, q[1] - 6, { size: 11, color: BL.css('--lamp') || '#f5b942' }); }
      s.colorBar(map, { x: s.w - 66, y: 24, w: 12, h: s.h - 90, min: 0, max: mapData.max || 1, label: S.metric === 'eff' ? 'a.u./√s' : 'a.u.' });
    }
    const nullTable = ui.table({ id: ID + '-null-table', caption: 'Inversion time that nulls each tissue', showCaption: false, dense: true, columns: [{ key: 'name', label: 'Tissue' }, { key: 't1', label: 'T1 (ms)', num: true, format: v => fmt.sig(v, 4) },
      { key: 'ti', label: 'Null TI (ms)', num: true, format: v => fmt.sig(v, 4), cellId: r => ID + '-null-' + r.key }, { key: 'res', label: 'Signal now, % of the brightest', num: true, format: v => fmt.sig(v, 3) }, { key: 'fits', label: 'Fits in TR' }], rows: [] });
    const predBox = h('div', { class: 'mrphys-contrast-pred', id: ID + '-pred-box' });
    ctl.predTissue = ui.select({ id: ID + '-pred-tissue', label: 'Tissue to null', items: tissueItems, value: S.tissue, onChange: v => { S.tissue = v; pred.reset(); promptText(); update(false); } });
    const pred = ui.predict({ id: ID + '-pred', prompt: '', unit: 'ms', tolerance: 0.05, relative: true, label: 'Predict the null time first' });
    const predShow = ui.button({ id: ID + '-pred-show', label: 'Show the calculated null and set TI there', kind: 'primary', size: 'small', onClick: () => showNull() });
    const predNote = h('p', { class: 'mrphys-contrast-note', id: ID + '-pred-note', role: 'status' });
    predBox.appendChild(ctl.predTissue); predBox.appendChild(pred.el); predBox.appendChild(predShow); predBox.appendChild(predNote);
    // the prediction is about a change: TR is about to move to predTR (set-ups with a null) or the null at the TR in use
    const predTR = () => (base.predTR && S.tissue === base.nullTissue ? base.predTR : S.TR);
    function promptText() { const el = document.getElementById(ID + '-pred-prompt'), tr = predTR(); if (el) el.textContent = (tr !== S.TR ? 'TR is about to be changed to ' + fmt.sig(tr, 4) + ' ms. ' : 'At TR = ' + fmt.sig(tr, 4) + ' ms, ') + 'What inversion time TI removes the signal of ' + (NAMES[S.tissue] || S.tissue).toLowerCase() + ' then? Work it out from its T1 in the table, then lock it in.'; }
    function showNull() {
      const set = C.tissueSet(S.B0, S.lesion), t = set[S.tissue], tr = predTR(), ti = BL.mr.tiNull(t.t1, tr);
      if (!(ti + S.TE < tr)) { predNote.textContent = 'At this TR the null time (' + fmt.sig(ti, 4) + ' ms) does not fit before the excitation. Lengthen TR.'; pred.reveal(ti); return; }
      pred.reveal(ti);
      predNote.textContent = 'T1 = ' + fmt.sig(t.t1, 4) + ' ms and TR = ' + fmt.sig(tr, 4) + ' ms give TI = T1 ln(2 / (1 + exp(-TR/T1))) = ' + fmt.sig(ti, 4) + ' ms. TR and TI are set to these values.';
      S.TR = tr; ctl.tr.set(tr, false);
      S.TI = clamp(Math.round(ti), 10, 4500); ctl.ti.set(S.TI, true);
    }
    const brightBox = h('div', { class: 'mrphys-contrast-bright', id: ID + '-bright-box' });
    ctl.brightPick = ui.seg({ id: ID + '-bright-pick', label: 'Before you look: which tissue gives the most signal now?', value: null, items: tissueItems.filter(x => ['wm', 'gm', 'csf', 'fat', 'muscle', 'lesion'].indexOf(x[0]) >= 0) });
    const brightCheck = ui.button({ id: ID + '-bright-check', label: 'Check my choice', size: 'small', onClick: () => {
      const pick = ctl.brightPick.value, c = CUR;
      if (!pick || !c) { brightRes.textContent = 'Choose a tissue first.'; return; }
      const best = brightestOf(c.signals);
      brightRes.textContent = (pick === best ? 'Right: ' : 'Not quite: ') + NAMES[best] + ' gives the most signal (' + fmt.sig(Math.abs(c.signals[best]), 3) + ' a.u.). You chose ' + NAMES[pick] + ' (' + fmt.sig(Math.abs(c.signals[pick]), 3) + ' a.u.).';
      try { if (BL.activity) BL.activity.mark('predict'); } catch (e) { /* optional */ }
    } });
    const brightRes = h('p', { class: 'mrphys-contrast-note', id: ID + '-bright-result', role: 'status' });
    brightBox.appendChild(ctl.brightPick); brightBox.appendChild(brightCheck); brightBox.appendChild(brightRes);
    const brightestOf = sg => Object.keys(sg).reduce((a, k) => (Math.abs(sg[k]) > Math.abs(sg[a]) ? k : a), Object.keys(sg)[0]);

    const ambText = h('p', { id: ID + '-amb-text', role: 'status' }), ambList = h('p', { class: 'mrphys-contrast-note', id: ID + '-amb-list' });
    const ambGo = ui.button({ id: ID + '-amb-go', label: 'Set TI to the first crossing', size: 'small', onClick: () => { const x = ambTimes[0]; if (x) { S.TI = clamp(Math.round(x), 10, 4500); ctl.ti.set(S.TI, true); } } });
    let ambTimes = [];
    const tissueTable = ui.table({ id: ID + '-tissue-table', caption: 'Tissue values in use', dense: true, columns: [{ key: 'name', label: 'Tissue' }, { key: 'pd', label: 'Proton density', num: true }, { key: 't1', label: 'T1 (ms)', num: true }, { key: 't2', label: 'T2 (ms)', num: true }, { key: 'src', label: 'Source' }], rows: [] });
    const srcNote = h('p', { class: 'mrphys-contrast-note', id: ID + '-src-note' });

    const pChart = ui.panel('Signal against ' + 'TR, TE or TI', chartBox, { id: ID + '-chart-panel' });
    const mapBox = h('div', {}, mapCanvas, mapCap);
    const pMap = ui.panel('Contrast map over TR and TE', mapBox, { id: ID + '-map-panel', help: 'The colour is the signal difference between tissue A and tissue B at each (TR, TE). Click the map, or focus it and use the arrow keys (Shift for bigger steps), to move the operating point. The TR and TE boxes set the same two values.' });
    const pNull = ui.panel('Null points', [nullTable, predBox], { id: ID + '-null-panel', span: 'all' });
    const predPanel = pNull; const ambPanel = ui.panel('Real or magnitude image', [h('p', { text: 'A magnitude image shows the absolute value of the signal. A tissue that has not yet reached its null is inverted (negative); one that has passed it is positive. Both can look equally bright.' }), ambText, ambList, ambGo], { id: ID + '-amb-panel' });
    const pBright = ui.panel('Which is brightest?', brightBox, { id: ID + '-bright-panel' });
    const pTis = ui.panel('Tissues', [M.legend(['wm', 'gm', 'csf', 'fat', 'muscle', 'lesion'], { id: ID + '-legend' }), tissueTable, srcNote], { id: ID + '-tissue-panel' });
    const pSeq = ui.panel('Sequence', seqHost, { id: ID + '-seq-panel' });
    for (const p of [pChart, pMap, pNull, ambPanel, pBright, pTis, pSeq]) wb.panels.appendChild(p);
    ctx.own(() => { CUR = null; });

    // ---------------------------------------------------------------- the computation
    function ranges() {
      if (S.kind === 'gre') return { trMin: 5, trMax: 500, teMin: 1, teMax: 40 };
      if (S.kind === 'ir') return { trMin: Math.max(500, Math.ceil((S.TI + 10) / 50) * 50), trMax: 12000, teMin: 5, teMax: 200 };
      return { trMin: 100, trMax: 6000, teMin: 5, teMax: 200 };
    }
    function update(user) {
      const set = C.tissueSet(S.B0, S.lesion), seqM = C.seqFor(S, 'mag'), seqR = C.seqFor(S, 'real'), seqS = S.kind === 'ir' && S.irmode === 'real' ? seqR : seqM;
      const sg = C.signals(set, seqS), sgMag = C.signals(set, seqM), sgReal = S.kind === 'ir' ? C.signals(set, seqR) : sgMag;
      const peak = Math.max.apply(null, Object.keys(sgMag).map(k => Math.abs(sgMag[k]))) || 1, ir = S.kind === 'ir';
      let imgMag = C.image(ph, set, seqM), imgReal = ir ? C.image(ph, set, seqR) : null;
      if (S.noise > 0) { const nz = C.noisy(ir ? imgReal : imgMag, S.noise / 100, 11); imgMag = nz.mag; if (ir) imgReal = nz.real; }
      viewMag.set({ data: imgMag, nx: 128, ny: 128, dx: ph.dx }); viewMag.setWindow(0, peak * 1.1);
      capMag.textContent = ir ? 'Magnitude image' : 'Image';
      if (ir) { viewReal.set({ data: imgReal, nx: 128, ny: 128, dx: ph.dx }); viewReal.setWindow(-peak * 1.1, peak * 1.1); capReal.textContent = 'Real (signed) image: zero is mid grey'; }
      CUR = { S: S, signals: sg, mag: sgMag, real: sgReal, img: imgMag, imgReal: imgReal, set: set };
      // tiles
      const a = set[S.a], b = set[S.b], sa = sg[S.a], sb = sg[S.b], tMs = C.scanTimeMs(S.TR, S.ny, S.nex), dS = C.contrastValue(sa, sb);
      T.weight.update({ value: C.weighting(set, seqM).label });
      T.contrast.update({ value: dS, sub: a.name + ' ' + fmt.sig(sa, 3) + ', ' + b.name + ' ' + fmt.sig(sb, 3) + '; relative ' + fmt.sig(100 * C.relContrast(sa, sb), 3) + ' % of the brighter' });
      T.snr.update({ value: C.relSNR(sa, S.nex, S.ny), sub: 'one slice; noise reference typical' });
      T.time.update({ value: mmss(tMs), sub: 'TR x lines x averages = ' + fmt.sig(S.TR, 4) + ' ms x ' + S.ny + ' x ' + S.nex });
      T.perTime.update({ value: C.efficiency(dS, tMs, S.nex), sub: 'contrast-to-noise per root second; the same for any number of averages' });
      const bk = brightestOf(sg); T.bright.update({ value: NAMES[bk], sub: fmt.sig(Math.abs(sg[bk]), 3) + ' a.u.' });
      // the tissue table
      tissueTable.setRows(BL.mr.TISSUE_KEYS.map(k => { const t = set[k]; return { name: t.name, pd: fmt.sig(t.pd, 3), t1: fmt.sig(t.t1, 4), t2: fmt.sig(t.t2, 3), src: t.sources.t1 === 'typical' ? M.typical() : M.cite(t.sources.t1, 'Table 3') }; }));
      srcNote.textContent = 'Proton density, T2* and diffusion values are typical teaching values. ' + set.wm.source;
      // null table
      const nt = C.nullTable(set, S.TR, S.TE), top = Math.max.apply(null, Object.keys(sgMag).map(k => Math.abs(sgMag[k]))) || 1;
      nullTable.setRows(nt.map(r => ({ key: r.key, name: r.name, t1: r.t1, ti: r.ti, res: 100 * Math.abs(sgMag[r.key]) / top, fits: r.fits ? 'yes' : 'no' })));
      // chart
      chart.set(chartSpec(set));
      // map
      const rg = ranges(); mapRange = rg;
      mapData = C.contrastMap(set, S.a, S.b, seqS, Object.assign({ metric: S.metric, scanLines: S.ny, nex: S.nex, nx: 56, ny: 44 }, rg));
      // the stage's world is the map's own range: TR along x and TE along y, so the image, axes and markers share one system
      mapStage.setWorld({ x0: rg.trMin, x1: rg.trMax, y0: rg.teMin, y1: rg.teMax });
      CUR.map = { stage: mapStage, range: rg, best: mapData.best };
      mapCanvas.setAttribute('aria-label', 'Contrast map over TR and TE for ' + a.name + ' against ' + b.name + '. Operating point TR ' + fmt.sig(S.TR, 4) + ' ms, TE ' + fmt.sig(S.TE, 3) + ' ms. Best on the map: TR ' + fmt.sig(mapData.best.tr, 3) + ' ms, TE ' + fmt.sig(mapData.best.te, 3) + ' ms. The arrow keys move the operating point; Shift takes bigger steps.');
      mapCap.textContent = 'Best on the map: TR ' + fmt.sig(mapData.best.tr, 3) + ' ms, TE ' + fmt.sig(mapData.best.te, 3) + ' ms, ' + (S.metric === 'eff' ? fmt.sig(mapData.best.value, 3) + ' a.u. per root second' : fmt.sig(mapData.best.value, 3) + ' a.u.') + (ir ? '. Inversion time held at ' + fmt.sig(S.TI, 4) + ' ms.' : '.');
      // real against magnitude
      if (ir) {
        ambTimes = C.irAmbiguity(a, b, S.TR, S.TE);
        const ra = BL.mr.ir(a, S.TR, S.TI, S.TE), rb = BL.mr.ir(b, S.TR, S.TI, S.TE);
        ambText.textContent = a.name + ' real signal ' + fmt.sig(ra, 3) + ' (' + (ra < 0 ? 'inverted' : 'upright') + '), ' + b.name + ' ' + fmt.sig(rb, 3) + ' (' + (rb < 0 ? 'inverted' : 'upright') + '). In the magnitude image they show ' + fmt.sig(Math.abs(ra), 3) + ' and ' + fmt.sig(Math.abs(rb), 3) + '.';
        ambList.textContent = ambTimes.length ? 'Equal brightness with opposite signs at TI = ' + ambTimes.map(x => fmt.sig(x, 4)).join(', ') + ' ms (TR ' + fmt.sig(S.TR, 4) + ' ms, TE ' + fmt.sig(S.TE, 3) + ' ms).' : 'No inversion time gives these two tissues equal and opposite signals at this TR and TE.';
        ambGo.disabled = !ambTimes.length;
      }
      // sequence diagram
      sd.set(ir ? M.seq.inversionRecovery({ TI: S.TI, TE: S.TE, TR: S.TR }) : S.kind === 'gre' ? M.seq.gradientEcho({ TE: S.TE, TR: S.TR, flip: S.flip }) : M.seq.spinEcho({ TE: S.TE, TR: S.TR }));
      promptText();
      if (user) { checkMissions(set, sgMag, sgReal); }
    }
    function chartSpec(set) {
      const ir = S.kind === 'ir', real = ir && S.irmode === 'real', v = S.sweep, tiMax = Math.min(4500, Math.max(100, S.TR - S.TE - 1));
      const rg = v === 'TR' ? [ir ? Math.max(100, S.TI + S.TE + 10) : 50, 12000] : v === 'TE' ? [1, Math.min(300, S.TR * 0.5)] : [10, tiMax], N = 120, log = v === 'TR';
      const series = S.shown.map((k, n) => {
        const pts = [];
        for (let i = 0; i <= N; i++) {
          const x = log ? rg[0] * Math.pow(rg[1] / rg[0], i / N) : rg[0] + (rg[1] - rg[0]) * i / N;
          const sq = C.seqFor(Object.assign({}, S, { [v]: x }), real ? 'real' : 'mag');
          pts.push([x, BL.mr.signal(set[k], sq)]);
        }
        return { name: set[k].name, color: '--s' + (n + 1), pts: pts, width: 2 };
      });
      const marks = [{ x: S[v], label: v + ' now' }];
      if (ir && v === 'TI') for (const k of S.shown.slice(0, 3)) { const ti = BL.mr.tiNull(set[k].t1, S.TR); if (ti < rg[1]) marks.push({ x: ti, label: 'null ' + set[k].name.toLowerCase() }); }
      const unitName = { TR: 'Repetition time, TR', TE: 'Echo time, TE', TI: 'Inversion time, TI' }[v];
      return { x: { label: unitName, unit: 'ms', min: rg[0], max: rg[1], log: log }, y: { label: real ? 'Signal (signed)' : 'Signal', unit: 'a.u.' }, series: series, marks: marks, legendAlways: true,
        label: 'Signal of up to four tissues against ' + unitName + ' for ' + (S.kind === 'ir' ? (real ? 'real' : 'magnitude') + ' inversion recovery' : S.kind === 'gre' ? 'gradient echo' : 'spin echo') + '; operating point at ' + fmt.sig(S[v], 4) + ' ms.' };
    }
    function resetState() {
      Object.assign(S, base, { B0: S.B0, shown: ['wm', 'gm', 'csf', 'lesion'], metric: 'diff' }); S.TI = startTI();
      lesionDefault = BL.mr.tissue('lesion', S.B0); S.lesion = { t1: lesionDefault.t1, t2: lesionDefault.t2, pd: lesionDefault.pd };
      ctl.kind.set(S.kind, false); ctl.tr.set(S.TR, false); ctl.te.set(S.TE, false); ctl.ti.set(S.TI, false); ctl.flip.set(S.flip, false); ctl.nex.set(S.nex, false); ctl.ny.set(S.ny, false); ctl.noise.set(S.noise, false);
      ctl.lt1.set(S.lesion.t1, false); ctl.lt2.set(S.lesion.t2, false); ctl.lpd.set(S.lesion.pd, false); ctl.a.set(S.a, false); ctl.b.set(S.b, false); ctl.irmode.set(S.irmode, false); ctl.sweep.set(S.sweep, false);
      ctl.shown.set(S.shown.slice(), false); ctl.metric.set('diff', false); ctl.predTissue.set(S.tissue, false); pred.reset(); predNote.textContent = '';
      paintVisibility(); update(false);
    }

    // ---------------------------------------------------------------- missions (only the active one listens)
    // What the trainee now has to do (the starting set-up used to credit most of these steps, and part of the mission, on its own):
    //   reverse   the page opens at TR 4000 ms, TE 100 ms, so "shorten TR", "shorten TE" and "the weighting tile reads T1 weighted" are
    //             each something the trainee brings about; none is met by the starting values, and re-entering them changes nothing.
    //   twins     the page opens with TI at the fat null (fat signal zero), so TI has to be moved, and the opposite-sign crossing
    //             and the real-image check are credited only after it has been. Re-entering the present TI is not a move.
    //   nullfluid unchanged (TR has to leave the starting value before anything is credited).
    const START = { TR: S.TR, TE: S.TE, TI: S.TI };
    function checkMissions(set, sgMag, sgReal) {
      if (!MS || !MS.active) return;
      const id = MS.active();
      if (!id || id.indexOf('mrphys-contrast-') !== 0) return;
      const tMs = C.scanTimeMs(S.TR, S.ny, S.nex);
      if (id === 'mrphys-contrast-reverse') {
        const rel = (sgMag.wm - sgMag.csf) / Math.max(Math.abs(sgMag.wm), Math.abs(sgMag.csf), 1e-9);
        if (S.TR < 3000) MS.step(id, 0);
        if (S.TE < 60) MS.step(id, 1);
        if (S.kind === 'se' && /^T1 weighted/.test(C.weighting(set, C.seqFor(S, 'mag')).label)) MS.step(id, 2);
        if (rel > 0 && S.kind === 'se') MS.complete(id, { stars: rel >= 0.40 ? (tMs <= 90000 ? 3 : 2) : 1, value: 100 * rel, unit: '%', note: 'Fluid darker than white matter, relative to the brighter' });
      } else if (id === 'mrphys-contrast-nullfluid') {
        if (S.kind === 'ir' && S.TR !== base.TR) {
          const top = Math.max(Math.abs(sgMag.wm), Math.abs(sgMag.gm), 1e-9), res = Math.abs(sgMag.csf) / top;
          if (pred.value() !== null) MS.step(id, 0); if (S.irmode === 'real') MS.step(id, 2);
          MS.progress(id, Math.max(0, 1 - res), 'fluid at ' + fmt.sig(100 * res, 2) + ' % of white matter');
          if (res <= 0.10) { MS.step(id, 1); MS.complete(id, { stars: res <= 0.01 ? 3 : res <= 0.03 ? 2 : 1, value: 100 * res, unit: '%', note: 'Fluid signal as a share of white matter' }); }
        }
      } else if (id === 'mrphys-contrast-twins') {
        if (S.kind === 'ir' && S.TI !== START.TI) {
          const a = sgReal[S.a], b = sgReal[S.b], top = Math.max.apply(null, Object.keys(sgMag).map(k => Math.abs(sgMag[k])));
          MS.step(id, 0);
          if (a * b < 0 && Math.max(Math.abs(a), Math.abs(b)) > 0.05 * top) {
            const diff = Math.abs(Math.abs(a) - Math.abs(b)) / Math.max(Math.abs(a), Math.abs(b));
            MS.step(id, 1); if (S.irmode === 'real') MS.step(id, 2);
            if (diff <= 0.10) MS.complete(id, { stars: diff <= 0.02 ? 3 : diff <= 0.04 ? 2 : 1, value: 100 * diff, unit: '%', note: 'Difference in brightness of two tissues, one inverted' });
            else MS.progress(id, 1 - diff, 'brightness differs by ' + fmt.sig(100 * diff, 2) + ' %');
          }
        }
      }
    }

    paintVisibility();
    update(false);
    return function leave() { CUR = null; };
  }

  BL.addStyle('mrphys_contrast',
    '.mrphys-contrast-pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--sp-3,12px)}.mrphys-contrast-pair.is-single{grid-template-columns:minmax(0,1fr)}' +
    '@media (max-width:640px){.mrphys-contrast-pair{grid-template-columns:minmax(0,1fr)}}' +
    '.mrphys-contrast-cap{font-size:var(--t-xs,12px);color:var(--screen-dim);padding:6px 8px 0}' +
    '.mrphys-contrast-quick{display:flex;flex-wrap:wrap;gap:var(--sp-2,8px)}' +
    '.mrphys-contrast-note{font-size:var(--t-s,13px);color:var(--ink-2);margin:var(--sp-2,8px) 0 0}' +
    '.mrphys-contrast-chart{min-width:0}.mrphys-contrast-pred{display:flex;flex-direction:column;gap:var(--sp-3,12px);align-items:flex-start;margin-top:var(--sp-3,12px)}' +
    '.mrphys-contrast-bright{display:flex;flex-direction:column;gap:var(--sp-3,12px);align-items:flex-start}' +
    '#mrphys-contrast-map-canvas{display:block;width:100%}');
})();
