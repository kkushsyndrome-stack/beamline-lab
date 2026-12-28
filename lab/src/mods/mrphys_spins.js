/* MR physics lab, part 2: Spins and signal (route #mrphys-spins). Everything on this page comes out of the engine's Bloch
   simulation (BL.mr.runner): a fan of isochromats is pulsed, precesses, relaxes and dephases; the net magnetisation is
   their mean, and an echo appears only because the simulated isochromats come back into phase.

   Set-ups: spins-fid (free induction decay, a finite pulse of B1 for tau), spins-inversion (recovery after inversion, with a
   readout pulse at TI), spins-echo (spin echo), spins-gre (gradient echo across one voxel), spins-steady (a train of
   small-angle pulses with ideal spoiling reaching its steady state).
   Missions: mrphys-spins-ninety (level 1), mrphys-spins-null (level 2), mrphys-spins-mystery (level 3, a puzzle).

   Pure functions, BL.mr.spins (times ms, B1 uT, frequencies Hz, flip degrees):
     KINDS                       { preset id: kind }, kinds 'fid', 'inversion', 'echo', 'gre', 'steady'
     defaults(kind) -> cfg       { kind, tissue, B0, t1, t2, t2s, df, b1, tau, TI, TE, flip, TR, n, seed }
     plan(cfg) -> { ens, events, dt, duration }   the ensemble options and the event list for BL.mr.runner
     subset(ens, m) -> [indices] the isochromats drawn (spread over positions and frequencies)
     simulate(cfg, m) -> run     the whole run at once (the page computes the same run in slices)
     pack(R, cfg, sub, m) -> run { S, m, t, mx, my, mz, mxy (Float64Array), sub (Float32Array, s * m * 3 + 3 k), timeline,
                                 marks, duration, ev: measure() }
     measure(cfg, run) -> { pulseEnd, after, zero, read, echo, echoT, steady, approach, pulses }: the numbers the page shows
     expected(cfg) -> closed forms { flip, tau90, after, zero, read, echo, gre, steady, ernst }
     envelope(cfg, t) -> { t2, t2s, ss } closed-form envelopes at time t (null where they do not apply)
     zeroCrossing(t, mz, t0, t1) -> the first time Mz rises through zero in [t0, t1] (linear interpolation), or null
     t2FromEchoes(te1, s1, te2, s2) -> T2 = (te2 - te1) / ln(s1 / s2)
     mystery(seed) -> { t1, t2, t2s } of the mystery sample
     page() -> a summary of the open page for tests ({ ready, kind, cfg, t, duration, playing, values, run }), or null
*/
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt;
  BL.mr = BL.mr || {};
  const SEC = 'mrphys', PART = 'spins', P = 'mrphys-spins', D2R = Math.PI / 180;
  const U = () => BL.ui, MR = () => BL.mr, SH = () => BL.mrphys;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const GRE_G = 10;                 // mT/m, the read gradient of the gradient-echo set-up
  const PLAY_S = 20;                // seconds of playback at 1x for a whole run, pulses and holds included (1/4x and 4x as well)
  const LAB_RATE = 0.5;             // turns per second of playback in the laboratory frame (precession slowed for the eye)
  const SP = BL.mr.spins = {};
  SP.KINDS = { 'spins-fid': 'fid', 'spins-inversion': 'inversion', 'spins-echo': 'echo', 'spins-gre': 'gre', 'spins-steady': 'steady' };

  // ================================================================ pure functions
  SP.mystery = function (seed) {
    const r = MR().rng(1000 + (Math.floor(+seed) || 0));
    const t2 = Math.round(40 + 160 * r.next()), t1 = Math.round(600 + 1400 * r.next()), t2s = Math.round(t2 * (0.3 + 0.3 * r.next()));
    return { t1: t1, t2: t2, t2s: t2s };
  };
  SP.defaults = function (kind) {
    // white matter at 1.5 T; the spin echo starts with a short T2* (custom values) so that the fan visibly spreads before the 180
    const w = MR().tissue('wm', 1.5), se = kind === 'echo';
    return { kind: kind, tissue: se ? 'custom' : 'wm', B0: 1.5, t1: w.t1, t2: w.t2, t2s: se ? 15 : w.t2s, df: 0, b1: 10, tau: 0.5,
      TI: Math.round(1.6 * w.t1 * Math.LN2), TE: kind === 'gre' ? 10 : 60, flip: kind === 'steady' ? 20 : 90, TR: 10, n: 150, seed: 1 };
  };
  const relax = cfg => { const t2s = Math.min(cfg.t2s, cfg.t2); return { t1: cfg.t1, t2: cfg.t2, t2s: t2s }; };
  SP.plan = function (cfg) {
    const mr = MR(), k = cfg.kind, r = relax(cfg), base = { t1: r.t1, t2: r.t2, t2star: r.t2s, df: cfg.df || 0 };
    let ens, events, per;
    if (k === 'fid') {
      ens = Object.assign({ n: 2000 }, base);
      events = [{ type: 'rf', b1: cfg.b1, dur: cfg.tau, phase: 0, label: 'RF pulse' }, { type: 'wait', dur: clamp(5 * r.t2s, 20, 1500), label: 'Free induction decay' }];
      per = 600;
    } else if (k === 'inversion') {
      ens = Object.assign({ n: 1000 }, base);
      events = [{ type: 'rf', flip: 180, phase: 0, label: 'Inversion pulse' }, { type: 'wait', dur: cfg.TI, label: 'Inversion time' }, { type: 'mark', label: 'read' },
        { type: 'rf', flip: 90, phase: 0, label: 'Readout pulse' }, { type: 'wait', dur: Math.max(4 * r.t2s, 0.5 * r.t1, 40), label: 'After the readout' }];
      per = 600;
    } else if (k === 'echo') {
      ens = Object.assign({ n: 2000 }, base);
      events = mr.seq.spinEcho({ TE: cfg.TE, after: Math.max(cfg.TE / 2, 3 * r.t2s) });
      per = 600;
    } else if (k === 'gre') {
      ens = Object.assign({ n: 1000, nx: 8, width: 1 }, base);
      events = mr.seq.gradientEcho({ TE: cfg.TE, G: GRE_G, flip: cfg.flip, after: cfg.TE / 2 });
      per = 400;
    } else if (k === 'steady') {
      ens = Object.assign({ n: 32 }, base);
      events = mr.seq.train({ flip: cfg.flip, TR: cfg.TR, n: cfg.n, TE: 0, spoil: 'ideal' });
    } else throw new Error('Unknown set-up kind: ' + k);
    let dur = 0; for (const e of events) dur += e.dur || 0;
    const dt = k === 'steady' ? cfg.TR / 6 : dur / per;
    return { ens: ens, events: events, dt: dt, duration: dur };
  };
  SP.subset = function (ens, m) {
    const out = [], nf = ens.nf, nx = ens.nx;
    if (nx > 1) { const q = Math.max(1, Math.floor(m / nx)); for (let j = 0; j < nx; j++) for (let a = 0; a < q; a++) out.push(j * nf + Math.min(nf - 1, Math.floor((a + 0.5) * nf / q))); }
    else { const mm = Math.min(m, nf); for (let a = 0; a < mm; a++) out.push(Math.min(nf - 1, Math.floor((a + 0.5) * nf / mm))); }
    return out;
  };
  const sampleAt = (T, t) => { let lo = 0, hi = T.length - 1; if (t <= T[0]) return 0; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (T[mid] <= t + 1e-9) lo = mid; else hi = mid - 1; } return lo; };
  SP.sampleAt = sampleAt;
  SP.zeroCrossing = function (T, Z, t0, t1) {
    for (let i = 0; i + 1 < T.length; i++) {
      if (T[i] < t0 - 1e-9 || T[i + 1] > t1 + 1e-9) continue;
      if (Z[i] < 0 && Z[i + 1] >= 0 && T[i + 1] > T[i]) return T[i] + (0 - Z[i]) * (T[i + 1] - T[i]) / (Z[i + 1] - Z[i]);
    }
    return null;
  };
  SP.t2FromEchoes = (te1, s1, te2, s2) => (te2 - te1) / Math.log(s1 / s2);
  SP.expected = function (cfg) {
    const mr = MR(), r = relax(cfg), t = { pd: 1, t1: r.t1, t2: r.t2, t2s: r.t2s }, flip = cfg.kind === 'fid' ? mr.flipFromB1(cfg.b1, cfg.tau) : cfg.flip;
    return { flip: flip, tau90: 90 / (0.36 * mr.GAMMA_BAR * cfg.b1), after: Math.abs(Math.sin(flip * D2R)), zero: mr.tiNull(r.t1, Infinity), read: mr.irMag(t, Infinity, cfg.TI, 0),
      echo: Math.exp(-cfg.TE / r.t2), gre: Math.abs(Math.sin(cfg.flip * D2R)) * Math.exp(-cfg.TE / r.t2s), steady: mr.gre(t, cfg.TR, 0, cfg.flip), ernst: mr.ernst(cfg.TR, r.t1) };
  };
  SP.envelope = function (cfg, t) {
    const r = relax(cfg), k = cfg.kind, x = SP.expected(cfg), e = (a, d, T) => (d < 0 ? null : a * Math.exp(-d / T));
    if (k === 'fid') return { t2: e(x.after, t - cfg.tau, r.t2), t2s: e(x.after, t - cfg.tau, r.t2s), ss: null };
    if (k === 'inversion') return { t2: e(x.read, t - cfg.TI, r.t2), t2s: e(x.read, t - cfg.TI, r.t2s), ss: null };
    if (k === 'echo') {
      const tp = 1 / r.t2s - 1 / r.t2, d = t < cfg.TE / 2 ? t : Math.abs(t - cfg.TE);
      return { t2: Math.exp(-t / r.t2), t2s: Math.exp(-t / r.t2) * Math.exp(-d * tp), ss: null };
    }
    if (k === 'gre') { const s = Math.abs(Math.sin(cfg.flip * D2R)); return { t2: s * Math.exp(-t / r.t2), t2s: s * Math.exp(-t / r.t2s), ss: null }; }
    return { t2: null, t2s: null, ss: x.steady };
  };
  SP.measure = function (cfg, run) {
    const k = cfg.kind, T = run.t, out = { pulseEnd: null, after: null, zero: null, read: null, echo: null, echoT: null, steady: null, approach: null, pulses: [] };
    const mark = l => run.marks.filter(m => m.label === l);
    if (k === 'fid') { out.pulseEnd = run.timeline[0].t1; out.after = run.mxy[sampleAt(T, out.pulseEnd)]; }
    else if (k === 'inversion') { const m = mark('read')[0]; out.zero = SP.zeroCrossing(T, run.mz, 0, m.t); out.readT = m.t; out.read = run.mxy[sampleAt(T, m.t)]; }
    else if (k === 'echo' || k === 'gre') { const m = mark('echo')[0]; out.echoT = m.t; out.echo = run.mxy[m.i]; }
    else if (k === 'steady') {
      const ms = mark('echo'), ss = SP.expected(cfg).steady;
      out.pulses = ms.map(m => ({ t: m.t, v: run.mxy[m.i] }));
      out.steady = out.pulses.length ? out.pulses[out.pulses.length - 1].v : null; out.steadyT = ms.length ? ms[ms.length - 1].t : null;
      let a = null; for (let i = out.pulses.length - 1; i >= 0; i--) { if (Math.abs(out.pulses[i].v - ss) <= 0.01 * ss) a = i + 1; else break; }
      out.approach = a;
    }
    return out;
  };
  SP.pack = function (R, cfg, sub, m) {
    const H = R.history, S = H.t.length, run = { S: S, m: m, t: Float64Array.from(H.t), mx: Float64Array.from(H.mx), my: Float64Array.from(H.my), mz: Float64Array.from(H.mz),
      mxy: new Float64Array(S), sub: new Float32Array(S * m * 3), timeline: R.timeline, marks: R.marks, duration: R.duration };
    for (let s = 0; s < S; s++) { run.mxy[s] = Math.hypot(run.mx[s], run.my[s]); if (sub && sub[s]) run.sub.set(sub[s], s * m * 3); }
    run.ev = SP.measure(cfg, run);
    return run;
  };
  // one run, the way the page does it but all at once (for tests, tutorials and checks)
  SP.simulate = function (cfg, m) {
    const mr = MR(), plan = SP.plan(cfg), ens = mr.ensemble(plan.ens), R = mr.runner(ens, plan.events, { dt: plan.dt }), idx = SP.subset(ens, m || 16), sub = [];
    const rec = () => { const a = new Float32Array(3 * idx.length); idx.forEach((i, k) => { a[3 * k] = ens.mx[i]; a[3 * k + 1] = ens.my[i]; a[3 * k + 2] = ens.mz[i]; }); sub.push(a); };
    rec();
    while (!R.done) { const n0 = R.history.t.length; R.next(); if (R.history.t.length > n0) rec(); }
    return SP.pack(R, cfg, sub, idx.length);
  };
  // the playback clock: playback seconds (at 1x) against simulated time. A whole run takes PLAY_S seconds at 1x: finite pulses
  // get at least 2.5 s so their nutation can be followed, each instantaneous pulse a short hold, and the waits share the rest.
  SP.clock = function (run) {
    const segs = []; let p = 0;
    const nInst = run.timeline.filter(e => e.type === 'rf' && e.t1 === e.t0).length, hold = Math.min(0.5, 3 / Math.max(1, nInst));
    let extra = nInst * hold, waitT = 0;
    for (const e of run.timeline) { const d = e.t1 - e.t0; if (e.type === 'rf' && d > 0) extra += 2.5; else if (e.type === 'wait') waitT += d; }
    const share = Math.max(PLAY_S / 2, PLAY_S - extra);
    for (const e of run.timeline) {
      const d = e.t1 - e.t0;
      const w = e.type === 'rf' ? (d > 0 ? 2.5 : hold) : e.type === 'wait' ? share * d / (waitT || 1) : 0;
      if (w <= 0) continue;
      segs.push({ t0: e.t0, t1: e.t1, p0: p, p1: p + w, rf: e.type === 'rf', phase: e.phase || 0 }); p += w;
    }
    const C = { segs: segs, total: p };
    C.tOf = function (q) { if (q <= 0) return 0; for (const s of segs) if (q <= s.p1 + 1e-12) return s.t1 > s.t0 ? s.t0 + (q - s.p0) / (s.p1 - s.p0) * (s.t1 - s.t0) : s.t0; return run.duration; };
    C.pOf = function (t) { let q = 0; for (const s of segs) { if (t >= s.t0 - 1e-9 && t <= s.t1 + 1e-9) q = s.t1 > s.t0 ? s.p0 + (t - s.t0) / (s.t1 - s.t0) * (s.p1 - s.p0) : s.p1; else if (s.t0 > t) break; } return t >= run.duration ? p : q; };
    C.segAt = function (q) { for (const s of segs) if (q >= s.p0 - 1e-12 && q <= s.p1 + 1e-12) return s; return null; };
    return C;
  };

  // ================================================================ set-ups, missions
  const PRESETS = [{ id: 'spins-fid', title: 'Free induction decay' }, { id: 'spins-inversion', title: 'Recovery after inversion' }, { id: 'spins-echo', title: 'Spin echo' },
    { id: 'spins-gre', title: 'Gradient echo' }, { id: 'spins-steady', title: 'Small-angle train to a steady state' }];
  const M_NINETY = 'mrphys-spins-ninety', M_NULL = 'mrphys-spins-null', M_MYST = 'mrphys-spins-mystery';
  BL.addMission({ id: M_NINETY, section: SEC, title: 'Find the 90 degree pulse', level: 1, preset: 'spins-fid',
    goal: 'Set the RF amplitude and the pulse duration so that the pulse turns the magnetisation exactly into the transverse plane, then play the pulse through.',
    steps: ['Change the amplitude or the duration', 'Play the pulse through', 'Get within 10 degrees of 90'],
    hint: 'The flip angle is gamma times B1 times the pulse duration. At 90 degrees Mz is zero just after the pulse.',
    learn: 'Every scanner calibrates its transmitter this way before a scan: it finds the amplitude that gives 90 degrees for its pulse, because the patient changes the load on the coil.',
    stars: ['Within 10 degrees', 'Within 3 degrees', 'Within 1 degree'] });
  BL.addMission({ id: M_NULL, section: SEC, title: 'Null a tissue with an inversion pulse', level: 2, preset: 'spins-inversion',
    goal: 'Pick a tissue and choose the inversion time so that the readout pulse finds no longitudinal magnetisation to turn into signal.',
    steps: ['Change the tissue or the inversion time', 'Play to the readout pulse', 'Bring the signal at the readout under 5 % of M0'],
    hint: 'After a 180 degree pulse Mz follows 1 - 2 exp(-t/T1). Where is that zero?',
    learn: 'Fluid-nulled and fat-nulled inversion recovery images rest on this: one tissue is read at its zero crossing and disappears from the image.',
    stars: ['Signal below 5 % of M0', 'Below 2 %', 'Below 0.5 %'] });
  BL.addMission({ id: M_MYST, section: SEC, title: 'Measure the T2 of a mystery sample', level: 3, preset: 'spins-echo',
    goal: 'The sample’s T1, T2 and T2* are hidden. Make spin echoes at two echo times, work out T2 from their amplitudes and enter it.',
    steps: ['Make an echo at one echo time', 'Make an echo at a second echo time', 'Enter your T2'],
    hint: 'Each echo is M0 exp(-TE/T2). Two echoes give T2 = (TE2 - TE1) / ln(S1 / S2). The FID does not help: it decays with T2*.',
    learn: 'T2 mapping in practice fits many echoes, but the principle is the same: the spin echo removes the dephasing that is fixed in time, and what is left is T2.',
    stars: ['Within 10 %', 'Within 5 %', 'Within 2 %'] });

  const TEXT = {
    fid: 'A pulse of amplitude B1 lasting τ turns the magnetisation through γ B1 τ about the direction of B1. Afterwards each isochromat precesses at its own frequency, so the fan spreads out and the net transverse magnetisation, which is the signal, falls as exp(−t/T2*). Mz grows back as 1 − exp(−t/T1), much more slowly.',
    inversion: 'A 180° pulse turns M from +z to −z. Mz then recovers as 1 − 2 exp(−t/T1) and passes through zero at T1 ln 2. The 90° readout pulse at TI turns whatever Mz is there at that moment into transverse magnetisation: at the zero crossing there is nothing to read.',
    echo: 'T2* starts short here (15 ms, as in a poorly shimmed voxel) so the fan spreads visibly; choose a tissue to see its own values. After the 90° pulse the fan spreads because each isochromat has its own frequency. The 180° pulse at TE/2 flips the fan over, so the isochromats that had run ahead are now behind by the same amount, and at TE they line up again: the echo. Dephasing from fixed frequency differences is undone; the random loss described by T2 is not, so the echo is exp(−TE/T2), not 1.',
    gre: 'There is no 180° pulse here. A gradient makes the precession frequency depend on position, so the voxel dephases quickly; reversing the gradient undoes exactly that, and the phases meet again at TE. The spread of frequencies within the voxel is not undone, so the echo follows exp(−TE/T2*).',
    steady: 'Each small pulse tips a little of Mz into the transverse plane. Between pulses Mz recovers towards M0 with T1, and spoiling removes what is left in the transverse plane. After enough pulses the loss and the recovery balance: the steady state of the spoiled gradient echo. The signal is largest at the Ernst angle, where cos α = exp(−TR/T1).',
  };

  // ================================================================ the page
  let V = null;
  SP.page = function () {
    if (!V) return null;
    return { ready: V.ready, kind: V.cfg.kind, cfg: Object.assign({}, V.cfg), t: V.t, p: V.p, duration: V.run ? V.run.duration : null, playing: V.playing, run: V.run,
      values: Object.assign({}, V.values), expected: SP.expected(V.cfg), echoLog: V.echoLog.slice(), frames: V.frames, gl: !!V.gl, passed: Object.assign({}, V.passed) };
  };

  function enter(wb, presetId, ctx) {
    const ui = U(), mr = MR(), kind = SP.KINDS[presetId] || 'fid';
    const saved = ctx.get('view', {}) || {};
    V = { ctx: ctx, wb: wb, kind: kind, cfg: ctx.keep(SP.defaults(kind)), run: null, clock: null, ready: false, job: null, seq: 0, t: 0, p: 0, playing: false, forced: false, loop: null, lastTs: 0,
      view: { frame: saved.frame === 'lab' ? 'lab' : 'rot', show: [8, 16, 32].indexOf(saved.show) >= 0 ? saved.show : 16, trace: saved.trace !== false, speed: [0.25, 1, 4].indexOf(saved.speed) >= 0 ? saved.speed : 1 },
      values: {}, passed: {}, echoLog: [], frames: 0, lastSlow: 0, gl: null, st2: null, disp: null, ctrl: {}, tiles: {}, pred: null };
    V.start = SP.defaults(kind);                                           // the set-up the page opened with (the null mission reads it)
    if (kind === 'echo' && BL.missions && BL.missions.active() === M_MYST) setMystery(ctx.get('seed', 1));
    ctx.onLeave(() => { if (V && V.ctx === ctx) { stopLoop(); V = null; } });
    // motion switched off while it plays: it stops where it is, and Play then moves from one moment of interest to the next
    ctx.own(ui.onMotion(() => { if (V && V.ctx === ctx) { if (V.playing && !V.forced && still()) pause(); if (V.run) render(true); } }));

    // ---------------------------------------------------------- toolbar
    V.playBtn = ui.button({ id: P + '-play', label: 'Play', icon: 'play', kind: 'primary', onClick: togglePlay });
    const back = ui.button({ id: P + '-back', icon: 'chevron-left', kind: 'quiet', size: 'small', ariaLabel: 'Step back', onClick: () => step(-1) });
    const fwd = ui.button({ id: P + '-step', icon: 'step', kind: 'quiet', size: 'small', ariaLabel: 'Step forward', onClick: () => step(1) });
    const rew = ui.button({ id: P + '-rewind', icon: 'reset', kind: 'quiet', size: 'small', ariaLabel: 'Back to the start', onClick: () => { pause(); seekP(0); } });
    const speed = ui.seg({ id: P + '-speed', ariaLabel: 'Playback speed', size: 'small', items: [[0.25, '¼×', 'Slow'], [1, '1×', 'Normal'], [4, '4×', 'Fast']], value: V.view.speed,
      onChange: v => { V.view.speed = +v; saveView(); } });
    for (const b of [V.playBtn, back, fwd, rew]) wb.own(b);

    // ---------------------------------------------------------- the view: 3D, or the 2D fallback
    const holder = h('div', { class: 'mrphys-spins-view', id: P + '-view' });
    V.gl = make3d(holder);
    let note = null;
    if (V.gl) { ctx.own(V.gl.v); const hear = () => { if (V && V.gl) V.gl.v.redraw(); }; document.addEventListener('bl:stagebudget', hear); ctx.own(() => document.removeEventListener('bl:stagebudget', hear)); }
    else {
      if (BL.gl) note = BL.gl.note('This browser does not offer WebGL 2, so the magnetisation is drawn in 2D: an oblique view of the three axes and, beside it, the transverse plane seen from above along B0.', { id: P + '-glnote' });
      const cv = h('canvas', { class: 'mrphys-canvas', id: P + '-2d' });
      holder.appendChild(cv);
      V.st2 = ctx.own(ui.stage(cv, { zoom: false, pad: 0, height: w => (w >= 560 ? w * 0.5 : w * 1.02), minH: 240, maxH: 760, label: 'Magnetisation in 2D', describe: () => V && V.words || 'Computing the simulation.', draw: draw2d }));
    }
    // the chart and the sequence share one time cursor with the picture; the Time control stands first in the dock
    V.chart = ctx.own(new BL.Chart(h('div', { class: 'mrphys-chart', id: P + '-chart' }), { aspect: 0.62, minH: 180, maxH: 760, fill: true }));
    const seqEl = h('div', { class: 'mrphys-seqhost', id: P + '-timeline' });
    V.sd = ctx.own(SH().seqDiagram(seqEl, { id: P + '-seq', rows: ['rf', 'gro'], names: { gro: 'Gradient' }, label: 'Timing of the RF pulses and gradients', fill: true }));
    const panes = SH().panes(wb, [{ id: 'view', title: 'Magnetisation', short: 'Spins', el: holder, caption: note }, { id: 'chart', title: 'Mz and |Mxy|', short: 'Signal', chart: V.chart }, { id: 'seq', title: 'RF and gradients', short: 'Pulses', el: seqEl }]);
    // the 3D picture's own tools (its viewpoints, save as an image) stand in its title band, so the toolbar keeps the time and the pictures
    const band = V.gl && panes && panes.panes[0] ? panes.panes[0].querySelector('.wb-pane-title') : null;
    if (V.gl) { const tools = V.gl.v.tools(P + '-3d', 'spins-and-signal.png'); if (document.documentElement.dataset.desktop === 'studio' && BL.studio?.spins) tools.push(BL.studio.spins(V.gl.v, V.gl)); if (band) band.appendChild(h('div', { class: 'wb-pane-tools' }, tools)); else for (const b of tools) wb.own(b); }
    V.foot = h('span', { id: P + '-foot', text: 'Computing the simulation.' });
    wb.status(V.foot);
    V.scrubBox = h('div', { id: P + '-scrub-box' });
    wb.rail.appendChild(ui.group('Time', [V.scrubBox, h('div', { class: 'mrphys-row' }, h('span', { class: 'mrphys-text', text: 'Playback speed' }), speed)], { id: P + '-g-time' }));

    // ---------------------------------------------------------- rail
    buildRail(wb, ctx);
    // ---------------------------------------------------------- tiles
    const T = V.tiles;
    T.time = ui.tile({ id: P + '-tile-time', label: 'Time', unit: 'ms', format: x => fmt.sig(x, 4) });
    T.mz = ui.tile({ id: P + '-tile-mz', label: SH().sym('{Mz}'), unit: 'M0', format: x => fmt.fix(x, 3) });
    T.mxy = ui.tile({ id: P + '-tile-mxy', label: SH().sym('{|Mxy|}, the signal'), unit: 'M0', format: x => fmt.fix(x, 3) });
    T.phase = ui.tile({ id: P + '-tile-phase', label: SH().sym('Phase of {Mxy}'), unit: '°', format: x => fmt.fix(x, 0), help: 'The angle of the net transverse magnetisation from the x′ axis in the rotating frame, as a receiver would demodulate it.' });
    if (kind === 'fid') {
      T.flip = ui.tile({ id: P + '-tile-flip', label: SH().sym('Flip angle, {γ B1 τ}'), unit: '°', format: x => fmt.fix(x, 1) });
      T.after = ui.tile({ id: P + '-tile-after', label: SH().sym('{|Mxy|} just after the pulse'), unit: 'M0', format: x => fmt.fix(x, 4) });
    } else if (kind === 'inversion') {
      T.zero = ui.tile({ id: P + '-tile-zero', label: SH().sym('{Mz} passes through zero'), unit: 'ms', format: x => fmt.fix(x, 1) });
      T.read = ui.tile({ id: P + '-tile-read', label: 'Signal after the readout', unit: 'M0', format: x => fmt.fix(x, 4) });
    } else if (kind === 'echo' || kind === 'gre') {
      T.echo = ui.tile({ id: P + '-tile-echo', label: 'Echo amplitude at TE', unit: 'M0', format: x => fmt.fix(x, 4) });
    } else {
      T.steady = ui.tile({ id: P + '-tile-steady', label: SH().sym('{|Mxy|} after the last pulse'), unit: 'M0', format: x => fmt.fix(x, 4) });
      T.approach = ui.tile({ id: P + '-tile-approach', label: 'Pulses to within 1 % of the steady state', format: x => fmt.int(x) });
      T.ernst = ui.tile({ id: P + '-tile-ernst', label: 'Ernst angle', unit: '°', format: x => fmt.fix(x, 1) });
    }
    for (const k of Object.keys(T)) wb.tiles.appendChild(T[k]);
    SH().strip(wb, T.mxy);
    // ---------------------------------------------------------- panels
    wb.panels.appendChild(ui.panel('What you are seeing', [h('p', { id: P + '-explain', text: TEXT[kind] }),
      h('p', { class: 'mrphys-text', text: 'Blue lines: individual isochromats (a sample of those simulated). White: their mean, the net magnetisation. Green: the path of its tip. Orange: B1 while a pulse of finite length is on.' })], { id: P + '-explain-panel' }));
    if (kind === 'echo') buildLog(wb);
    applyConfigToControls();
    compute(false);
    return function leave() { stopLoop(); V = null; };
  }

  // ---------------------------------------------------------------- rail controls
  function buildRail(wb, ctx) {
    const ui = U(), C = V.cfg, k = V.kind, K = V.ctrl;
    const tItems = [['wm', 'White matter'], ['gm', 'Grey matter'], ['csf', 'Cerebrospinal fluid'], ['fat', 'Fat'], ['muscle', 'Muscle'], ['lesion', 'Lesion'], ['custom', 'Custom values']];
    if (k === 'echo') tItems.push(['mystery', 'Mystery sample (values hidden)']);
    K.tissue = ui.select({ id: P + '-tissue', label: 'Tissue', items: tItems, value: C.tissue, onChange: v => setTissue(v) });
    K.b0 = ui.seg({ id: P + '-b0', label: 'Field', items: [[1.5, '1.5 T'], [3, '3 T']], value: C.B0, onChange: v => { C.B0 = +v; if (C.tissue !== 'custom' && C.tissue !== 'mystery') setTissue(C.tissue); } });
    K.t1 = ui.slider({ id: P + '-t1', label: 'T1', unit: 'ms', min: 50, max: 5000, log: true, value: C.t1, onChange: v => { C.t1 = v; toCustom(); changed('t1'); } });
    K.t2 = ui.slider({ id: P + '-t2', label: 'T2', unit: 'ms', min: 5, max: 2500, log: true, value: C.t2, onChange: v => { C.t2 = v; if (C.t2s > v) { C.t2s = v; K.t2s.value = v; } toCustom(); changed('t2'); } });
    K.t2s = ui.slider({ id: P + '-t2s', label: 'T2*', unit: 'ms', min: 2, max: 2500, log: true, value: C.t2s, hint: 'The spread of off-resonance frequencies is set so that the free induction decay falls with this time constant. T2* cannot exceed T2.',
      onChange: v => { C.t2s = Math.min(v, C.t2); if (v > C.t2) K.t2s.value = C.t2; toCustom(); changed('t2s'); } });
    K.hidden = h('p', { class: 'ui-hint', id: P + '-hidden', text: 'The mystery sample’s T1, T2 and T2* are hidden. Its echoes are real simulations.', hidden: true });
    K.df = ui.slider({ id: P + '-df', label: 'Off-resonance of the centre', unit: 'Hz', min: -100, max: 100, step: 1, value: C.df, onChange: v => { C.df = v; changed('df'); } });
    wb.rail.appendChild(ui.group('Tissue and field', [K.tissue, K.b0, K.t1, K.t2, K.t2s, K.hidden, K.df], { id: P + '-g-tissue' }));
    const timing = [];
    if (k === 'fid') {
      K.b1 = ui.slider({ id: P + '-b1', label: 'RF amplitude, B1', unit: 'µT', min: 1, max: 30, step: 0.01, value: C.b1, onChange: v => { C.b1 = v; changed('b1'); } });
      K.tau = ui.slider({ id: P + '-tau', label: 'Pulse duration, τ', unit: 'ms', min: 0.05, max: 3, step: 0.001, value: C.tau, onChange: v => { C.tau = v; changed('tau'); } });
      K.flipLine = h('p', { class: 'ui-hint', id: P + '-flipline' });
      timing.push(K.b1, K.tau, K.flipLine);
      wb.rail.appendChild(ui.group('RF pulse', timing, { id: P + '-g-rf' }));
    } else {
      if (k === 'inversion') timing.push(K.ti = ui.slider({ id: P + '-ti', label: 'Inversion time, TI', unit: 'ms', min: 5, max: 5000, log: true, value: C.TI, onChange: v => { C.TI = v; changed('TI'); } }));
      if (k === 'echo') timing.push(K.te = ui.slider({ id: P + '-te', label: 'Echo time, TE', unit: 'ms', min: 4, max: 400, step: 1, value: C.TE, onChange: v => { C.TE = v; changed('TE'); } }));
      if (k === 'gre') {
        timing.push(K.te = ui.slider({ id: P + '-te', label: 'Echo time, TE', unit: 'ms', min: 2, max: 80, step: 0.5, value: C.TE, onChange: v => { C.TE = v; changed('TE'); } }));
        timing.push(K.flip = ui.slider({ id: P + '-flip', label: 'Flip angle', unit: '°', min: 5, max: 90, step: 1, value: C.flip, onChange: v => { C.flip = v; changed('flip'); } }));
      }
      if (k === 'steady') {
        timing.push(K.flip = ui.slider({ id: P + '-flip', label: 'Flip angle', unit: '°', min: 1, max: 90, step: 0.5, value: C.flip, onChange: v => { C.flip = v; changed('flip'); } }));
        timing.push(K.tr = ui.slider({ id: P + '-tr', label: 'Repetition time, TR', unit: 'ms', min: 3, max: 100, step: 0.5, value: C.TR, onChange: v => { C.TR = v; changed('TR'); } }));
        timing.push(K.n = ui.slider({ id: P + '-n', label: 'Number of pulses', min: 10, max: 400, step: 1, value: C.n, onChange: v => { C.n = Math.round(v); changed('n'); } }));
      }
      wb.rail.appendChild(ui.group('Timing', timing, { id: P + '-g-timing', hint: k === 'steady' ? 'Spoiling is ideal: the transverse magnetisation is set to zero at the end of each TR.' : 'Pulses here are instantaneous and exact, so only the relaxation and the dephasing are simulated between them.' }));
    }
    // predictions
    const pr = {
      fid: { prompt: 'At the RF amplitude set here, how long must the pulse last to turn M through 90°?', unit: 'ms', tolerance: 0.05, relative: true, format: v => fmt.sig(v, 3) },
      inversion: { prompt: 'After the inversion pulse, how long until Mz passes through zero?', unit: 'ms', tolerance: 0.05, relative: true, format: v => fmt.sig(v, 4) },
      echo: { prompt: 'What will the echo amplitude be at TE, as a fraction of M0?', unit: 'M0', tolerance: 0.03, format: v => fmt.fix(v, 3) },
      gre: { prompt: 'What will the gradient-echo amplitude be at TE, as a fraction of M0?', unit: 'M0', tolerance: 0.03, format: v => fmt.fix(v, 3) },
      steady: { prompt: 'Once the train settles, what will |Mxy| be just after each pulse?', unit: 'M0', tolerance: 0.1, relative: true, format: v => fmt.fix(v, 4) },
    }[k];
    V.pred = ui.predict(Object.assign({ id: P + '-predict' }, pr));
    wb.predictSlot(V.pred.el);
    // view
    K.frame = ui.seg({ id: P + '-frame', label: 'Frame', items: [['rot', 'Rotating'], ['lab', 'Laboratory']], value: V.view.frame, onChange: v => { V.view.frame = v; saveView(); render(true); } });
    K.show = ui.seg({ id: P + '-show', label: 'Isochromats drawn', items: [[8, '8'], [16, '16'], [32, '32']], value: V.view.show, onChange: v => { V.view.show = +v; saveView(); compute(true); } });
    K.trace = ui.toggle({ id: P + '-trace', label: 'Trace the tip of M', value: V.view.trace, onChange: v => { V.view.trace = !!v; saveView(); render(true); } });
    wb.rail.appendChild(ui.group('View', [K.frame, K.show, K.trace], { id: P + '-g-view',
      hint: 'In the laboratory frame precession is slowed enormously for the eye: the real Larmor frequency is ' + fmt.sig(MR().larmor(1.5), 4) + ' MHz at 1.5 T. The rotating frame turns with the Larmor frequency, so only off-resonance shows.' }));
  }
  function saveView() { if (V) V.ctx.set('view', Object.assign({}, V.view)); }
  function toCustom() { if (V.cfg.tissue !== 'custom' && V.cfg.tissue !== 'mystery') { V.cfg.tissue = 'custom'; V.ctrl.tissue.value = 'custom'; } }
  function setMystery(seed) {
    const C = V.cfg, m = SP.mystery(seed);
    C.tissue = 'mystery'; C.seed = seed; C.t1 = m.t1; C.t2 = m.t2; C.t2s = m.t2s;
  }
  function setTissue(v) {
    const C = V.cfg;
    if (v === 'mystery') setMystery(V.ctx.get('seed', 1));
    else if (v !== 'custom') { const t = MR().tissue(v, C.B0); C.tissue = v; C.t1 = t.t1; C.t2 = t.t2; C.t2s = t.t2s; }
    else C.tissue = 'custom';
    applyConfigToControls();
    changed('tissue');
  }
  function applyConfigToControls() {
    const C = V.cfg, K = V.ctrl, myst = C.tissue === 'mystery';
    K.tissue.value = C.tissue;
    for (const k of ['t1', 't2', 't2s']) { K[k].value = C[k]; K[k].hidden = myst; }
    K.hidden.hidden = !myst;
    if (K.flipLine) K.flipLine.textContent = 'Flip angle γ B1 τ = ' + fmt.fix(MR().flipFromB1(C.b1, C.tau), 1) + '° (γ/2π = ' + fmt.sig(MR().GAMMA_BAR, 6) + ' MHz/T).';
  }
  // a setting changed: a new simulation, and the missions that care hear of it
  function changed(what) {
    if (!V) return;
    applyConfigToControls();
    if (V.pred && V.pred.state() === 'revealed') V.pred.reset();
    if (BL.missions) {
      if (what === 'b1' || what === 'tau') BL.missions.step(M_NINETY, 0);
      // "Change the tissue or the inversion time": the page opens at white matter with TI 1.6 times its zero crossing, so neither choice is
      // met by the start. A tissue counts when it is another one (the custom values count only when T1 has moved from the start), and TI
      // when it is more than 0.5 % from the starting one (the slider is on a log scale of 1000 positions: its own value put back through
      // the range moves by up to 0.35 %, one position is 0.7 %), so putting the present values back is not a change.
      const S0 = V.start, far = (a, b) => Math.abs(a - b) > 0.005 * Math.abs(b), C = V.cfg;
      if (far(C.TI, S0.TI) || (C.tissue !== S0.tissue && (C.tissue !== 'custom' || far(C.t1, S0.t1)))) BL.missions.step(M_NULL, 0);
    }
    compute(false);
  }

  // ---------------------------------------------------------------- the simulation, in slices
  function compute(keepCursor) {
    if (!V) return;
    const ctx = V.ctx, mr = MR();
    if (V.job) { V.job.stop(); V.job = null; }
    pause();
    const cfg = Object.assign({}, V.cfg), plan = SP.plan(cfg), ens = mr.ensemble(plan.ens), R = mr.runner(ens, plan.events, { dt: plan.dt }), idx = SP.subset(ens, V.view.show), m = idx.length, sub = [];
    const rec = () => { const a = new Float32Array(3 * m); for (let k = 0; k < m; k++) { const i = idx[k]; a[3 * k] = ens.mx[i]; a[3 * k + 1] = ens.my[i]; a[3 * k + 2] = ens.mz[i]; } sub.push(a); };
    rec();
    const seq = ++V.seq, tKeep = V.t;
    V.ready = false; V.foot.textContent = 'Computing the simulation.';
    V.job = ctx.work(() => {
      for (let k = 0; k < 10 && !R.done; k++) { const n0 = R.history.t.length; R.next(); if (R.history.t.length > n0) rec(); }
      return R.done;
    }, { budget: 8, onDone: () => { if (V && V.seq === seq) finish(SP.pack(R, cfg, sub, m), cfg, keepCursor ? tKeep : 0, keepCursor); } });
  }
  function finish(run, cfg, t0, keep) {
    V.run = run; V.clock = SP.clock(run); V.ready = true; V.job = null;
    V.pAt = new Float64Array(run.S); for (let s = 0; s < run.S; s++) V.pAt[s] = V.clock.pOf(run.t[s]);
    if (!keep) { V.passed = {}; V.values = {}; }
    V.t = clamp(t0, 0, run.duration); V.p = V.clock.pOf(V.t);
    // series on the run's own samples
    const env = { t2: [], t2s: [], ss: [] }, myst = cfg.tissue === 'mystery';
    for (let s = 0; s < run.S; s++) { const e = SP.envelope(cfg, run.t[s]); for (const k of ['t2', 't2s', 'ss']) env[k].push(myst || e[k] === null ? null : e[k]); }
    V.env = env;
    // the timeline diagram from the event list
    V.sd.set(diagram(run));
    // the scrub control, made again for the new duration
    BL.clear(V.scrubBox);
    V.scrub = U().slider({ id: P + '-scrub', label: 'Time', unit: 'ms', min: 0, max: +run.duration.toFixed(6), value: V.t, format: x => fmt.fix(x, run.duration < 30 ? 2 : 1),
      onChange: v => { pause(); seekT(v); } });
    V.scrubBox.appendChild(V.scrub);
    const T = V.tiles, ex = SP.expected(cfg);
    if (T.flip) T.flip.update({ value: ex.flip, sub: 'B1 ' + fmt.sig(cfg.b1, 3) + ' µT for ' + fmt.sig(cfg.tau, 3) + ' ms' });
    if (T.ernst) T.ernst.update({ value: ex.ernst, sub: 'cos α = exp(−TR/T1)' });
    render(true);
  }
  // the timing diagram from the simulated events (RF and gradient rows)
  function diagram(run) {
    const items = [], marks = [], D = run.duration, w = D / 140, gmax = Math.max(1e-9, ...run.timeline.map(e => Math.abs(e.G || 0)));
    run.timeline.forEach((e, i) => {
      const key = 'ev' + i;
      if (e.type === 'rf') { const a = clamp(Math.abs(e.flip) / 180, 0.3, 1), t0 = e.t1 > e.t0 ? e.t0 : Math.max(0, e.t0 - w / 2), t1 = e.t1 > e.t0 ? Math.max(e.t1, t0 + w * 0.6) : t0 + w; items.push({ row: 'rf', t0: t0, t1: t1, kind: 'hard', amp: a, key: key, label: fmt.sig(e.flip, 3) + '°' }); }
      else if (e.type === 'wait' && e.G) items.push({ row: 'gro', t0: e.t0, t1: e.t1, kind: 'trap', amp: 0.8 * e.G / gmax, key: key, label: e.G > 0 ? 'Read' : 'Dephase' });
      else if (e.type === 'spoil') items.push({ row: 'gro', t0: Math.max(0, e.t0 - w / 2), t1: Math.max(0, e.t0 - w / 2) + w, kind: 'block', amp: 0.5, key: key, label: 'Spoil' });
      else if (e.type === 'mark' && (e.label === 'echo' || e.label === 'read') && !marks.some(m => m.label === (e.label === 'echo' ? 'TE' : 'TI'))) marks.push({ t: e.t0, label: e.label === 'echo' ? 'TE' : 'TI' });
    });
    return { duration: D, items: items, marks: V.kind === 'steady' ? [] : marks };
  }

  // ---------------------------------------------------------------- playback
  // It plays through ui.loop: it rests while the page is hidden, the stage is out of view or a dialog covers it. A clip
  // (V.forced) is a run the trainee asked for, so it goes on in all of those and under reduced motion.
  const still = () => U().reduced() || U().motionPaused();
  function stopLoop() { if (V && V.loop) { V.loop.off(); V.loop = null; } }
  function pause(done) {
    if (!V) return;
    const was = V.playing; V.playing = false; V.forced = false; stopLoop();
    if (V.playBtn) SH().playLook(V.playBtn, false);
    if (was) V.wb.busy(false, { done: done === true, say: done === true ? 'The run has ended. ' + (V.words || '') : undefined });
  }
  function play(forced) {
    if (V.p >= V.clock.total - 1e-9) seekP(0);
    V.playing = true; V.forced = !!forced; V.lastTs = 0; SH().playLook(V.playBtn, true);
    V.wb.busy(true, { label: 'Playing the run', value: V.p, max: V.clock.total, stop: true });
    U().animates(); stopLoop();
    V.loop = U().loop(tick, { host: V.wb.stageEl, busy: () => !!(V && V.playing && V.forced) });
  }
  function keyTimes() {
    const r = V.run, ts = new Set([r.duration]);
    for (const e of r.timeline) { ts.add(e.t0); ts.add(e.t1); }
    for (const k of ['pulseEnd', 'zero', 'echoT']) if (r.ev[k] !== null && r.ev[k] !== undefined) ts.add(r.ev[k]);
    return Array.from(ts).filter(x => isFinite(x)).sort((a, b) => a - b);
  }
  function togglePlay() {
    if (!V || !V.ready) return;
    if (still()) {                     // stills: Play moves to the next moment of interest
      const next = keyTimes().find(x => x > V.t + 1e-9);
      seekT(next === undefined ? 0 : next);
      return;
    }
    if (V.playing) { pause(); render(true); return; }
    play(false);
  }
  function tick(ts, f) {
    if (!V || !V.playing || (f && f.still)) return;
    // playback follows the clock on the wall, so a slow frame makes the motion coarser, not the run longer (at most 0.5 s a frame)
    const dt = V.lastTs ? clamp((ts - V.lastTs) / 1000, 0, 0.5) : 0; V.lastTs = ts;
    let p = V.p + dt * V.view.speed;
    const end = p >= V.clock.total; if (end) p = V.clock.total;
    V.p = p; V.t = V.clock.tOf(p);
    render(end);
    if (end) pause(true); else V.wb.busy(true, { value: p, max: V.clock.total });
  }
  function step(dir) {
    if (!V || !V.ready) return;
    pause();
    const d = V.clock.total / 60;
    seekP(clamp(V.p + dir * d, 0, V.clock.total));
  }
  function seekP(p) { if (!V || !V.ready) return; V.p = clamp(p, 0, V.clock.total); V.t = V.clock.tOf(V.p); render(true); }
  function seekT(t) { if (!V || !V.ready) return; V.t = clamp(+t || 0, 0, V.run.duration); V.p = V.clock.pOf(V.t); render(true); }

  // the state at time t, interpolated between the simulated samples
  function stateAt(t) {
    const r = V.run, T = r.t, s = sampleAt(T, t), m = r.m;
    let f = 0; if (s < r.S - 1 && T[s + 1] > T[s] && t > T[s]) f = (t - T[s]) / (T[s + 1] - T[s]);
    const L = (a, i) => (f ? a[i] + f * (a[i + 1] - a[i]) : a[i]);
    const net = [L(r.mx, s), L(r.my, s), L(r.mz, s)], iso = [];
    for (let k = 0; k < m; k++) { const o = (s * m + k) * 3, o2 = o + m * 3; iso.push(f ? [r.sub[o] + f * (r.sub[o2] - r.sub[o]), r.sub[o + 1] + f * (r.sub[o2 + 1] - r.sub[o + 1]), r.sub[o + 2] + f * (r.sub[o2 + 2] - r.sub[o + 2])] : [r.sub[o], r.sub[o + 1], r.sub[o + 2]]); }
    return { s: s, f: f, net: net, iso: iso };
  }
  const rotZ = (q, a) => { if (!a) return q; const c = Math.cos(a), s = Math.sin(a); return [q[0] * c - q[1] * s, q[0] * s + q[1] * c, q[2]]; };

  function render(force) {
    if (!V || !V.run) return;
    const r = V.run, cfg = V.cfg, t = V.t, st = stateAt(t), lab = V.view.frame === 'lab', ang = p => (lab ? -2 * Math.PI * LAB_RATE * p : 0), a = ang(V.p);
    V.frames++;
    // the display state, in the chosen frame
    const seg = V.clock.segAt(V.p), b1on = seg && seg.rf && (seg.t1 > seg.t0 ? t > seg.t0 && t < seg.t1 : true);
    const trace = [];
    if (V.view.trace) {
      const stride = Math.max(1, Math.ceil(st.s / 500));
      for (let k = 0; k <= st.s; k += stride) trace.push(rotZ([r.mx[k], r.my[k], r.mz[k]], ang(V.pAt[k])));
      trace.push(rotZ(st.net, a));
    }
    V.disp = { net: rotZ(st.net, a), iso: st.iso.map(q => rotZ(q, a)), trace: trace, b1: b1on ? rotZ([Math.cos(seg.phase * D2R), Math.sin(seg.phase * D2R), 0], a) : null, lab: lab, t: t };
    if (V.gl) { try { update3d(V.disp); } catch (e) { console.error(e); V.gl = null; } } else if (V.st2) V.st2.redraw();
    // tiles
    const T = V.tiles, mxy = Math.hypot(st.net[0], st.net[1]);
    T.time.update({ value: t, sub: 'of ' + fmt.sig(r.duration, 4) + ' ms' }); T.mz.update({ value: st.net[2], sub: 'Along B0; 1 is equilibrium' }); T.mxy.update({ value: mxy, sub: 'Length of the transverse part' });
    T.phase.update({ value: mxy > 1e-3 ? Math.atan2(st.net[1], st.net[0]) / D2R : null, sub: mxy > 1e-3 ? 'From x′, as a receiver sees it' : 'No signal to measure' });
    passing();
    // the slower parts: chart, diagram, scrub, words
    const now = (window.performance && performance.now) ? performance.now() : Date.now();
    if (force || now - V.lastSlow > (V.playing ? 150 : 70)) {
      V.lastSlow = now;
      V.sd.cursor(t);
      const ev = r.timeline.findIndex(e => (e.t1 > e.t0 ? t >= e.t0 && t < e.t1 : Math.abs(t - e.t0) < 1e-9 && e.type === 'rf'));
      V.sd.highlight(ev >= 0 && (r.timeline[ev].type !== 'wait' || r.timeline[ev].G) ? ['ev' + ev] : []);
      chart(st);
      if (V.scrub) V.scrub.value = t;
      const e = ev >= 0 ? r.timeline[ev] : null;
      V.foot.textContent = 't = ' + fmt.sig(t, 4) + ' ms of ' + fmt.sig(r.duration, 4) + ' ms. ' + (e && e.label ? e.label + '. ' : '') + (lab ? 'Laboratory frame (precession slowed).' : 'Rotating frame.') +
        (still() ? ' Motion is off: Play moves to the next moment of interest.' : '');
      const label = 'Net magnetisation at ' + fmt.sig(t, 4) + ' ms: Mz ' + fmt.fix(st.net[2], 3) + ', |Mxy| ' + fmt.fix(mxy, 3) + '; ' + r.m + ' isochromats drawn; ' + (lab ? 'laboratory' : 'rotating') + ' frame.';
      V.words = label;
      if (V.gl) V.gl.v.setLabel(label); else if (V.st2 && V.st2.say) V.st2.say();
    }
  }
  function chart(st) {
    const r = V.run, cfg = V.cfg, s = st.s, pts = a => { const o = []; for (let k = 0; k <= s; k++) o.push([r.t[k], a[k]]); return o; }, envPts = a => { const o = []; for (let k = 0; k <= s; k++) if (a[k] !== null) o.push([r.t[k], a[k]]); return o; };
    const mz = pts(r.mz), mxy = pts(r.mxy);
    if (st.f) { mz.push([V.t, st.net[2]]); mxy.push([V.t, Math.hypot(st.net[0], st.net[1])]); }
    const series = [{ name: 'Mz', color: '--s1', pts: mz, width: 2 }, { name: '|Mxy|', color: '--s2', pts: mxy, width: 2 }];
    if (V.kind === 'steady') series.push({ name: 'Steady state (closed form)', color: '--s3', pts: [[0, V.env.ss[0]], [r.duration, V.env.ss[0]]] });
    else if (cfg.tissue !== 'mystery') { series.push({ name: 'T2 envelope', color: '--s3', pts: envPts(V.env.t2) }); series.push({ name: 'T2* envelope', color: '--s4', pts: envPts(V.env.t2s) }); }
    const marks = [{ x: V.t, label: '' }];
    if (r.ev.echoT !== null && V.passed.echo) marks.push({ x: r.ev.echoT, label: 'Echo' });
    if (r.ev.zero !== null && V.passed.zero) marks.push({ x: r.ev.zero, label: 'Mz = 0' });
    V.chart.set({ x: { label: 'Time', unit: 'ms', min: 0, max: r.duration }, y: { label: 'Magnetisation', unit: 'M0', min: -1.05, max: 1.05 }, series: series, marks: marks, legendAlways: true,
      label: 'Mz and |Mxy| against time from the simulation, with the closed-form envelopes', file: 'spins-and-signal.png' });
  }

  // things that happen once per run, when the cursor reaches them: values revealed, echoes logged, missions checked
  function passing() {
    const r = V.run, ev = r.ev, t = V.t, T = V.tiles, cfg = V.cfg, ex = SP.expected(cfg), M = BL.missions, myst = cfg.tissue === 'mystery', P0 = V.passed;
    const reached = (key, at) => { if (P0[key] || at === null || at === undefined || t < at - 1e-9) return false; P0[key] = true; return true; };
    if (V.kind === 'fid') {
      if (reached('pulse', ev.pulseEnd)) {
        V.values.after = ev.after; V.values.flip = ex.flip;
        T.after.update({ value: ev.after, sub: 'Closed form |sin(flip)| = ' + fmt.fix(ex.after, 4) });
        V.pred.reveal(ex.tau90);
        if (M) {
          M.step(M_NINETY, 1);
          const err = Math.abs(ex.flip - 90);
          if (err <= 10) { M.step(M_NINETY, 2); M.complete(M_NINETY, { stars: err <= 1 ? 3 : err <= 3 ? 2 : 1, value: +ex.flip.toFixed(1), unit: '°', note: 'Flip angle' }); }
        }
      }
      if (!P0.pulse) T.after.update({ value: null, sub: 'Play the pulse through' });
    } else if (V.kind === 'inversion') {
      if (ev.zero !== null && reached('zero', ev.zero)) { V.values.zero = ev.zero; T.zero.update({ value: ev.zero, sub: 'Closed form T1 ln 2 = ' + fmt.fix(ex.zero, 1) + ' ms' }); V.pred.reveal(ev.zero); }
      if (ev.zero === null && !P0.zero) T.zero.update({ value: null, sub: 'Not before the readout at TI (T1 ln 2 = ' + fmt.fix(ex.zero, 1) + ' ms)' });
      else if (!P0.zero) T.zero.update({ value: null, sub: 'Play on to see it' });
      if (reached('read', ev.readT)) {
        V.values.read = ev.read;
        T.read.update({ value: ev.read, sub: 'Closed form |1 − 2 exp(−TI/T1)| = ' + fmt.fix(ex.read, 4) });
        if (M) { M.step(M_NULL, 1); if (ev.read < 0.05) M.step(M_NULL, 2); if (ev.read < 0.05) M.complete(M_NULL, { stars: ev.read < 0.005 ? 3 : ev.read < 0.02 ? 2 : 1, value: +(100 * ev.read).toFixed(2), unit: '% of M0', note: 'Signal at TI ' + fmt.fix(cfg.TI, 0) + ' ms' }); }
      }
      if (!P0.read) T.read.update({ value: null, sub: 'Play to the readout pulse at TI' });
    } else if (V.kind === 'echo' || V.kind === 'gre') {
      if (reached('echo', ev.echoT)) {
        V.values.echo = ev.echo;
        T.echo.update({ value: ev.echo, sub: myst ? 'Closed form hidden for the mystery sample' : V.kind === 'echo' ? 'Closed form exp(−TE/T2) = ' + fmt.fix(ex.echo, 4) : 'Closed form |sin α| exp(−TE/T2*) = ' + fmt.fix(ex.gre, 4) });
        if (!myst) V.pred.reveal(ev.echo);
        if (V.kind === 'echo') logEcho(cfg.TE, ev.echo);
      }
      if (!P0.echo) T.echo.update({ value: null, sub: 'Play on to TE = ' + fmt.sig(cfg.TE, 3) + ' ms' });
    } else if (V.kind === 'steady') {
      if (reached('steady', ev.steadyT)) {
        V.values.steady = ev.steady; V.values.approach = ev.approach;
        T.steady.update({ value: ev.steady, sub: 'Closed form (spoiled gradient echo) = ' + fmt.fix(ex.steady, 4) + (ev.approach ? '' : '; not settled yet') });
        T.approach.update({ value: ev.approach, sub: ev.approach ? 'of ' + cfg.n + ' pulses' : 'Not reached: add pulses' });
        V.pred.reveal(ev.steady);
      }
      if (!P0.steady) { T.steady.update({ value: null, sub: 'Play the train to its last pulse' }); T.approach.update({ value: null, sub: 'Play the train to its last pulse' }); }
    }
  }

  // ---------------------------------------------------------------- the echo log and the mystery sample (spin echo)
  function buildLog(wb) {
    const ui = U(), L = V.log = {};
    L.table = ui.table({ id: P + '-log', columns: [{ key: 'te', label: 'TE (ms)', num: true, format: x => fmt.sig(x, 4) }, { key: 'amp', label: 'Echo amplitude (M0)', num: true, format: x => fmt.fix(x, 4) }],
      rows: [], empty: 'No echoes yet: play a run through its echo.' });
    L.myt2 = ui.number({ id: P + '-myt2', label: 'Your T2', unit: 'ms', min: 1, max: 5000, step: 1, value: null, empty: true });
    L.out = h('p', { class: 'mrphys-text', id: P + '-myout' }); L.say = t => { L.out.textContent = t; ui.announce(t); };
    const check = ui.button({ id: P + '-check', label: 'Check my T2', icon: 'check', onClick: checkT2 });
    const fresh = ui.button({ id: P + '-newsample', label: 'New mystery sample', icon: 'repeat', kind: 'quiet', onClick: () => {
      const s = (V.ctx.get('seed', 1) % 97) + 1; V.ctx.set('seed', s); V.echoLog = []; L.table.setRows([]); setMystery(s); applyConfigToControls(); L.say('A new sample is loaded. Its values are hidden.'); changed('tissue'); } });
    L.box = h('div', { class: 'mrphys-stack', id: P + '-logbox' }, L.table,
      h('p', { class: 'mrphys-text', text: 'Each echo you play through is listed here (the latest at each TE). With the mystery sample chosen, work out T2 from two of them and check it.' }),
      L.myt2, h('div', { class: 'mrphys-row' }, check, fresh), L.out);
    wb.panels.appendChild(ui.panel('Echo log', L.box, { id: P + '-log-panel' }));
  }
  function logEcho(te, amp) {
    const L = V.log; if (!L) return;
    const i = V.echoLog.findIndex(e => Math.abs(e.te - te) < 1e-9);
    if (i >= 0) V.echoLog[i] = { te: te, amp: amp }; else V.echoLog.push({ te: te, amp: amp });
    V.echoLog.sort((a, b) => a.te - b.te);
    L.table.setRows(V.echoLog.map(e => ({ te: e.te, amp: e.amp })));
    if (V.cfg.tissue === 'mystery' && BL.missions) { BL.missions.step(M_MYST, 0); if (V.echoLog.length >= 2) BL.missions.step(M_MYST, 1); }
  }
  function checkT2() {
    const L = V.log, C = V.cfg, v = L.myt2.value;
    if (C.tissue !== 'mystery') { L.say('Choose the mystery sample as the tissue first: for the others T2 is on the slider.'); return; }
    if (V.echoLog.length < 2) { L.say('Make echoes at two different echo times first.'); return; }
    if (!(v > 0)) { L.say('Type your T2 in milliseconds.'); return; }
    const err = Math.abs(v - C.t2) / C.t2;
    if (BL.missions) BL.missions.step(M_MYST, 2);
    if (err <= 0.10) {
      L.say('Well measured: the sample’s T2 is ' + fmt.fix(C.t2, 0) + ' ms; you were ' + fmt.sig(100 * err, 2) + ' % away.');
      if (BL.missions) BL.missions.complete(M_MYST, { stars: err <= 0.02 ? 3 : err <= 0.05 ? 2 : 1, value: +(100 * err).toFixed(1), unit: '% from the true T2' });
    } else L.say('Not yet: your T2 is more than 10 % from the sample’s. Check which echo amplitudes you used, and that you took the logarithm of their ratio.');
  }

  // ---------------------------------------------------------------- the 3D view (WebGL 2)
  const G3 = q => [q[0], q[2], -q[1]];               // physics (x, y, z with z along B0) to the view's axes (y up)
  // the 3D view keeps the height the workbench gives its pane (--stage-h, written in pixels on a pane), at most `want`
  function stageOf(el, want) { let b = NaN; try { b = parseFloat(getComputedStyle(el).getPropertyValue('--stage-h')); } catch (e) { /* not in the page */ } return isFinite(b) && b > 0 ? b : want; }
  function make3d(holder) {
    const G = BL.gl;
    if (!G || !G.supported()) return null;
    const v = G.view(holder, { id: P + '-3d', studio: document.documentElement.dataset.desktop === 'studio', height: cw => stageOf(holder, cw * 0.72), minH: 160, maxH: 760, dprMax: 2, radius: 1.7, label: 'Magnetisation in 3D',
      // yaw 120: x' comes towards the viewer and to the left, y' goes to the right, z (B0) is up, as in the 2D view
      camera: { target: [0, 0.05, 0], dist: 4.6, yaw: 120, pitch: 20, fov: 36, minDist: 2, maxDist: 10, minPitch: -60, maxPitch: 89 } });
    if (!v) return null;
    const geo = G.geo, dim = G.col('--screen-dim'), s = G.segs(), circ = f => { const o = []; for (let k = 0; k < 96; k++) { const a = 2 * Math.PI * k / 96; o.push(G3(f(a))); } return o; };
    const FR = { id: 'frame', name: 'Axes and disc', weak: true };          // the frame is picked only where nothing else is
    v.mesh(geo.cylinder(1, 1, 0.004, 72), { color: '--ss1', alpha: 0.08, mode: 'flat', cull: false, order: 1, pick: FR });
    s.path(circ(a => [Math.cos(a), Math.sin(a), 0]), dim, 0.8, 1.3, true);
    s.path(circ(a => [Math.cos(a), 0, Math.sin(a)]), dim, 0.22, 1, true);
    s.path(circ(a => [0, Math.cos(a), Math.sin(a)]), dim, 0.22, 1, true);
    s.add(G3([-1.25, 0, 0]), G3([1.25, 0, 0]), dim, 0.7, 1.3); s.add(G3([0, -1.25, 0]), G3([0, 1.25, 0]), dim, 0.7, 1.3); s.add(G3([0, 0, -1.25]), G3([0, 0, 1.35]), dim, 0.7, 1.3);
    v.lines(s.done(), { pick: FR });
    // an empty line (nothing to draw yet) is hidden, so it is not picked at the origin; the arrow heads are picked with their lines
    const empty = () => G.segs().add([0, 0, 0], [0, 0, 1e-6], [0, 0, 0], 0, 1).done();
    const pk = (id, name) => ({ id: id, name: name });
    const g = { v: v, fan: v.lines(empty(), { pick: pk('fan', 'Isochromat fan') }), trace: v.lines(empty(), { pick: pk('trace', 'Path of the tip') }), net: v.lines(empty(), { pick: pk('net', 'Net magnetisation') }), b1: v.lines(empty(), { pick: pk('b1', 'B1 field') }),
      tips: v.points(G.pts().add([0, 0, 0], [0, 0, 0], 0, 1).done(), {}),
      head: v.mesh(geo.cone(0.06, 0.17, 20), { color: '--screen-ink', emit: '--screen-ink', emitK: 0.3, spec: [0.3, 30], pick: pk('net', 'Net magnetisation') }),
      b1head: v.mesh(geo.cone(0.05, 0.14, 16), { color: '--ss2', emit: '--ss2', emitK: 0.3, pick: pk('b1', 'B1 field') }),
      lx: v.label('x′', G3([1.4, 0, 0]), { class: 'dim' }), ly: v.label('y′', G3([0, 1.4, 0]), { class: 'dim' }), lz: v.label('z, along B0', G3([0, 0, 1.5]), { class: 'dim' }),
      lm: v.label('M', [0, 1, 0]) };
    for (const k of ['fan', 'trace', 'net', 'b1']) g[k].show(false);
    g.b1head.show(false);
    access3d(v, g);
    return g;
  }
  // the words of the 3D view's object list (pure: tests call them). The scene has no lengths: positions are the magnetisation
  // (a fraction of its equilibrium value) in the frame shown. A view point (x, y up, z towards the viewer) is physics (x, -z, y).
  const P3 = q => [q[0], -q[2], q[1]];
  const MR3 = BL.mrSpins3d = {
    toPhys: P3,
    mText: (q, lab) => 'M' + (lab ? 'x' : 'x′') + ' ' + fmt.fix(q[0], 2) + ', M' + (lab ? 'y' : 'y′') + ' ' + fmt.fix(q[1], 2) + ', Mz ' + fmt.fix(q[2], 2),
    net: (net, lab) => '|Mxy| ' + fmt.fix(Math.hypot(net[0], net[1]), 2) + ', Mz ' + fmt.fix(net[2], 2) + ', ' + (lab ? 'laboratory' : 'rotating') + ' frame',
    fan: n => n + ' isochromats drawn; the net magnetisation is the mean of all those simulated, not only of these',
    b1: (b1, lab) => (b1 ? 'on, ' + fmt.fix(Math.atan2(b1[1], b1[0]) / D2R, 0) + '° from ' + (lab ? 'x' : 'x′') + ' in the transverse plane' : 'off: no RF pulse now'),
    trace: (n, on) => (on ? 'path of the tip of M, ' + n + ' points so far' : 'switched off in the settings'),
    frame: lab => (lab ? 'laboratory frame: x and y fixed, z along B0' : 'rotating frame: x′ and y′ turn at the Larmor frequency, z along B0')
  };
  // scene access: the parts that can be picked, the list in the page, the viewpoints and a clip of Play
  function access3d(v, g) {
    const D = () => (V && V.disp) || null, lab = () => !!(D() && D().lab), mf = p => MR3.mText(P3(p), lab());
    v.objectInfo('net', { name: 'Net magnetisation', position: () => (D() ? G3(D().net) : [0, 0, 0]), format: mf, state: () => (D() ? MR3.net(D().net, lab()) : '') });
    v.objectInfo('fan', { name: 'Isochromat fan', position: () => { const d = D(); if (!d || !d.iso.length) return [0, 0, 0]; const m = [0, 0, 0]; for (const q of d.iso) for (let a = 0; a < 3; a++) m[a] += q[a] / d.iso.length; return G3(m); }, format: mf, state: () => (D() ? MR3.fan(D().iso.length) : '') });
    v.objectInfo('b1', { name: 'B1 field', position: () => (D() && D().b1 ? G3([D().b1[0] * 1.2, D().b1[1] * 1.2, 0]) : [0, 0, 0]), format: () => (D() && D().b1 ? 'along ' + (lab() ? 'x ' : 'x′ ') + fmt.fix(D().b1[0], 2) + ', ' + (lab() ? 'y ' : 'y′ ') + fmt.fix(D().b1[1], 2) : 'no direction: off'), state: () => MR3.b1(D() && D().b1, lab()) });
    v.objectInfo('trace', { name: 'Path of the tip', position: () => (D() ? G3(D().net) : [0, 0, 0]), format: mf, state: () => MR3.trace(D() ? D().trace.length : 0, !!(V && V.view.trace)) });
    v.objectInfo('frame', { name: 'Axes and disc', position: () => [0, 0, 0], format: () => 'origin: M = 0', state: () => MR3.frame(lab()) + (document.documentElement.dataset.desktop === 'studio' ? '. Unit reference circles have radius 1 M0; axis ticks are 0.1 M0 apart, longer every 0.5 M0. The base is a display support, with no physical length scale.' : '') });
    const home = () => ({ target: v.home.target.slice(), dist: v.home.dist });
    v.presets([{ id: 'front', label: 'Front', sub: 'Along y′, B0 up', title: 'Look along the y axis: x to the right, B0 up', camera: () => Object.assign(home(), { yaw: 0, pitch: 0 }) },
      { id: 'side', label: 'Side', sub: 'Along x′, B0 up', title: 'Look along the x axis: y to the right, B0 up', camera: () => Object.assign(home(), { yaw: 90, pitch: 0 }) },
      { id: 'top', label: 'Top', sub: 'Down B0, the transverse plane', title: 'Look down B0 at the transverse plane, as the 2D view shows it', camera: () => Object.assign(home(), { yaw: 0, pitch: 89 }) }]);
    // the clip is Play from the start to the end of the sequence, at the speed set; it runs even under reduced motion because the person asked for it
    v.clipSource({ seconds: 90, fps: 30, file: 'spins-and-signal', title: 'Record Play from the start to the end and save it', check: () => (V && V.ready ? null : 'The simulation is still being computed.'),
      start: () => { pause(); seekP(0); play(true); }, isDone: () => !V || !V.playing, stop: () => { if (V && V.playing) pause(); } });
    v.enableObjects({ frame: false, format: mf, axes: 'This view has no lengths. Positions are the magnetisation as a fraction of its equilibrium value: Mx′, My′ in the rotating frame (Mx, My in the laboratory frame), Mz along B0, as in the 2D transverse plane. Isochromats are picked by their lines, the net magnetisation by its arrow.' });
  }
  function headM(tip, len) {
    const m4 = BL.gl.m4, v3 = BL.gl.v3, d = v3.norm(tip), ref = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], a = v3.norm(v3.cross(d, ref)), b = v3.cross(a, d);
    return m4.frame(a, d, b, v3.sub(tip, v3.scale(d, len / 2)));
  }
  function update3d(D) {
    const G = BL.gl, g = V.gl, cI = G.col('--ss1'), cN = G.col('--screen-ink'), cT = G.col('--ss3'), cB = G.col('--ss2'), o = [0, 0, 0];
    const fan = G.segs(), tips = G.pts();
    for (const q of D.iso) { const p = G3(q); fan.add(o, p, cI, 0.7, 1.5); tips.add(p, cI, 0.9, 6); }
    if (!D.iso.length) fan.add(o, [0, 0, 1e-6], cI, 0, 1);
    g.fan.setData(fan.done()); g.tips.setData(tips.done()); g.fan.show(D.iso.length > 0);
    const tip = G3(D.net), L = Math.hypot(tip[0], tip[1], tip[2]), net = G.segs();
    if (L > 0.02) { const d = G.v3.scale(tip, 1 / L), end = G.v3.sub(tip, G.v3.scale(d, Math.min(0.17, L) * 0.6)); net.add(o, end, cN, 1, 4.5); g.head.setM(headM(tip, 0.17)); g.head.show(true); }
    else { net.add(o, [0, 0, 1e-6], cN, 0, 1); g.head.show(false); }
    g.net.setData(net.done()); g.net.show(L > 0.02);
    g.lm.move(G.v3.add(tip, [0, 0.12, 0])).show(L > 0.05);
    const tr = G.segs();
    if (D.trace.length > 1) tr.path(D.trace.map(G3), cT, 0.85, 2); else tr.add(o, [0, 0, 1e-6], cT, 0, 1);
    g.trace.setData(tr.done()); g.trace.show(D.trace.length > 1);
    const b1 = G.segs();
    if (D.b1) { const p = G3([D.b1[0] * 1.2, D.b1[1] * 1.2, 0]); b1.add(o, G.v3.scale(p, 0.9), cB, 1, 3); g.b1head.setM(headM(p, 0.14)); g.b1head.show(true); }
    else { b1.add(o, [0, 0, 1e-6], cB, 0, 1); g.b1head.show(false); }
    g.b1.setData(b1.done()); g.b1.show(!!D.b1);
    g.lx.set(D.lab ? 'x' : 'x′'); g.ly.set(D.lab ? 'y' : 'y′');
    if (g.studioVectors) g.studioVectors(D);
    g.v.updateObjects();                     // an open list keeps up with the simulation (a short pause between redraws; nothing while it is closed)
  }

  // ---------------------------------------------------------------- the 2D view (no WebGL 2): an oblique view and the transverse plane
  function draw2d(c, s) {
    if (!V) return;
    const D = V.disp, ink = BL.css('--screen-ink'), dim = BL.css('--screen-dim'), netC = BL.css('--screen-ink'), c1 = BL.css('--ss1'), c2 = BL.css('--ss2'), c3 = BL.css('--ss3'), line = BL.css('--screen-line');
    if (!D) { s.text(V.ready ? '' : 'Computing the simulation…', s.w / 2, s.h / 2, { align: 'center', baseline: 'middle', color: dim }); return; }
    const wide = s.w >= 560, A = wide ? { x: 0, y: 0, w: s.w * 0.6, h: s.h } : { x: 0, y: 0, w: s.w, h: s.h * 0.56 }, B = wide ? { x: s.w * 0.6, y: 0, w: s.w * 0.4, h: s.h } : { x: 0, y: s.h * 0.56, w: s.w, h: s.h * 0.44 };
    const xl = D.lab ? 'x' : 'x′', yl = D.lab ? 'y' : 'y′';
    // oblique view: x towards the viewer and to the left, y to the right, z up
    const R = Math.min(A.w, A.h) * 0.33, cx = A.x + A.w / 2, cy = A.y + A.h * 0.56, ps = 30 * D2R, pt = 20 * D2R;
    const pr = q => { const u = q[1] * Math.cos(ps) - q[0] * Math.sin(ps), d = q[0] * Math.cos(ps) + q[1] * Math.sin(ps), w = q[2] * Math.cos(pt) - d * Math.sin(pt); return [cx + u * R, cy - w * R]; };
    const poly = (pts, col, wdt, alpha, closed) => { if (pts.length < 2) return; c.save(); c.strokeStyle = col; c.lineWidth = wdt; c.globalAlpha = alpha; c.lineJoin = 'round'; c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); if (closed) c.closePath(); c.stroke(); c.restore(); };
    const ring = f => { const o = []; for (let k = 0; k < 72; k++) { const a = 2 * Math.PI * k / 72; o.push(f(a)); } return o; };
    poly(ring(a => pr([Math.cos(a), Math.sin(a), 0])), line, 1.2, 1, true);
    poly(ring(a => pr([Math.cos(a), 0, Math.sin(a)])), line, 1, 0.5, true);
    for (const [q0, q1, lab] of [[[-1.2, 0, 0], [1.25, 0, 0], xl], [[0, -1.2, 0], [0, 1.25, 0], yl], [[0, 0, -1.15], [0, 0, 1.3], 'z, B0']]) {
      const a = pr(q0), b = pr(q1); poly([a, b], dim, 1, 0.8);
      s.text(lab, b[0] + 4, b[1] - 4, { color: dim });
    }
    if (D.trace.length > 1) poly(D.trace.map(pr), c3, 1.6, 0.9);
    const o = pr([0, 0, 0]);
    for (const q of D.iso) { const p = pr(q); poly([o, p], c1, 1.2, 0.6); c.save(); c.fillStyle = c1; c.globalAlpha = 0.85; c.beginPath(); c.arc(p[0], p[1], 2.2, 0, 2 * Math.PI); c.fill(); c.restore(); }
    if (D.b1) { const p = pr([D.b1[0] * 1.2, D.b1[1] * 1.2, 0]); s.arrow(o[0], o[1], p[0], p[1], { color: c2, width: 2 }); s.text('B1', p[0] + 4, p[1] + 12, { size: 12, color: c2 }); }
    const n = pr(D.net); if (Math.hypot(n[0] - o[0], n[1] - o[1]) > 2) s.arrow(o[0], o[1], n[0], n[1], { color: netC, width: 3.2, head: 9 });
    s.text('M', n[0] + 6, n[1] - 6, { size: 13, color: netC, weight: 600 });
    s.text(D.lab ? 'Laboratory frame, oblique view' : 'Rotating frame, oblique view', A.x + 10, A.y + 18, { color: dim });
    // the transverse plane seen from +z: x to the right, y up; precession is clockwise here
    const RB = Math.min(B.w, B.h) * 0.36, bx = B.x + B.w / 2, by = B.y + B.h * 0.55, tp = q => [bx + q[0] * RB, by - q[1] * RB];
    poly(ring(a => tp([Math.cos(a), Math.sin(a)])), line, 1.2, 1, true);
    poly([tp([-1.15, 0]), tp([1.15, 0])], dim, 1, 0.8); poly([tp([0, -1.15]), tp([0, 1.15])], dim, 1, 0.8);
    s.text(xl, tp([1.18, 0])[0] + 2, tp([1.18, 0])[1] + 4, { color: dim }); s.text(yl, tp([0, 1.2])[0] + 4, tp([0, 1.2])[1], { color: dim });
    if (D.trace.length > 1) poly(D.trace.map(tp), c3, 1.4, 0.8);
    const ob = tp([0, 0]);
    for (const q of D.iso) { const p = tp(q); poly([ob, p], c1, 1.2, 0.6); }
    if (D.b1) { const p = tp([D.b1[0] * 1.1, D.b1[1] * 1.1]); s.arrow(ob[0], ob[1], p[0], p[1], { color: c2, width: 2 }); }
    const nb = tp(D.net); if (Math.hypot(nb[0] - ob[0], nb[1] - ob[1]) > 2) s.arrow(ob[0], ob[1], nb[0], nb[1], { color: netC, width: 3.2, head: 9 });
    s.text('Transverse plane, seen from above (along B0)', B.x + 10, B.y + 18, { color: dim });
    s.text('|Mxy| ' + fmt.fix(Math.hypot(D.net[0], D.net[1]), 3) + '   Mz ' + fmt.fix(D.net[2], 3), B.x + 10, B.y + B.h - 12, { size: 12, color: ink, mono: true });
  }

  // ================================================================ registration
  (BL.MRPARTS = BL.MRPARTS || []).push({
    id: PART, order: 2, title: 'Spins and signal', tab: 'Spins',
    blurb: 'RF pulses, precession, relaxation and echoes, simulated isochromat by isochromat with the Bloch equation.',
    purpose: 'A fan of isochromats under the Bloch equation: tip them with an RF pulse, watch them precess, relax and dephase, and see an echo form only when their phases come back together.',
    limits: 'One voxel of identical spins with a single T1 and T2. The spread of frequencies that gives T2* is Lorentzian and fixed in time, so a spin echo undoes it completely; real tissue has several compartments, diffusion during the echo time and a field spread that is not Lorentzian. Pulses other than the one in the free induction decay are instantaneous and exact, and spoiling is ideal. The gradient echo has one read gradient across a 1 mm voxel. The laboratory frame is shown with precession slowed by a factor of millions. The receiver coil, noise and the slice profile are not modelled. Because a finite number of isochromats is simulated (2000 frequencies for the free induction decay and the spin echo), anything that depends on T2* agrees with its closed form to within about 5 % up to two or three T2*, and less well later; the spin echo, the inversion and the steady state do not depend on it and agree closely.',
    about() {
      return [h('p', { text: 'Each isochromat is a small group of spins that all see the same field. The engine rotates every one of them through each RF pulse, lets each precess at its own frequency, and applies T1 recovery and T2 decay exactly over each time step. The net magnetisation is their mean, and the signal is its transverse part.' }),
        h('p', { text: 'Sign convention: the Bloch equation is used as dM/dt = γ M × B with γ > 0, so protons precess clockwise seen from above (+z). A pulse along +x′ tips +z towards +y′. In the rotating frame, which turns at the Larmor frequency, an isochromat that is off resonance by f hertz turns clockwise by 360 f degrees each second.' }),
        h('p', { text: 'The spread of off-resonance frequencies is a Lorentzian line sampled at evenly spaced quantiles. That makes the free induction decay fall as exp(−t/T2*), with 1/T2* = 1/T2 + π times the full width of the line, and it makes the spin echo refocus exactly, because the spread does not change with time. The gradient-echo set-up adds eight positions across a 1 mm voxel under a ' + GRE_G + ' mT/m read gradient.' }),
        h('p', { text: 'Playback: the simulation is computed first, in short slices, then played back. A pulse of finite length is slowed so its nutation can be followed; an instantaneous pulse shows as a step. With reduced motion, Play moves the cursor to the next moment of interest instead of animating.' }),
        h('p', { text: 'Recommended reading for this part: the early chapters of McRobbie and colleagues, MRI from Picture to Proton, on spins, relaxation and echoes.' })];
    },
    presets: PRESETS,
    enter: enter,
  });

})();
