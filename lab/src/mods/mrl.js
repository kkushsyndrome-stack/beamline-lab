/* Beamline Lab MR-linac lab: dose and dosimetry in a magnetic field.
 *
 * Where the numbers come from:
 *   - gyroradius, momentum, orbits: relativistic kinematics (r = p / (eB)) and the engine's own electron stopping
 *     powers, read at run time through BL.B (the spiral is the mean path with no scattering);
 *   - every dose number on the Monte Carlo pages: the engine's Monte Carlo (src/engine.js) run on worlds built here,
 *     with the field in tesla set on the cells (W.bz). The engine is a 2D slice with 3D directions and a field
 *     that points into the slice for positive B (x right, y down), at right angles to the beam, as in a transverse-field MR-linac;
 *   - published values: only from the notes in published_beam_data.md, marked "full text" when the value was read in the
 *     paper and "abstract only" (approximate) otherwise; nothing is quoted from memory;
 *   - MR distortion, the helix and the dosimetry formula: arithmetic, with typical numbers labelled typical.
 * BL.mrl exposes the pure functions (gyroradius in metres, momentum in MeV/c, ...) for the tests in tools/t_mrl.mjs.
 */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt;
  const mrl = BL.mrl = {};
  const S2 = BL.s2;
  // missions (wave 3)
  S2.mission({ id: 'mrl-radius', section: 'mrl', title: 'Tune a 5 mm circle', level: 1, preset: 'gyro',
    goal: 'Choose the electron energy and the field strength so that the circle the electron travels on has a radius of 5 mm.',
    // each step is ticked by what the trainee does: a field strength pressed, then the goal reached
    steps: ['Pick a field strength', 'Move the energy until the radius tile reads 5 mm'],
    hint: 'Radius grows with momentum and falls with field: at 1.5 T you need a momentum of about 2.25 MeV/c.',
    learn: 'The radius of an electron’s circle is its momentum divided by the field: a few MeV electrons turn on millimetre circles at the field of an MR-linac, which is why they come back to the surface they left.',
    stars: ['Within 10% of 5 mm', 'Within 5%', 'Within 2%'] });
  S2.mission({ id: 'mrl-return', section: 'mrl', title: 'Measure the electron return effect', level: 3, preset: 'ere',
    goal: 'Run the field sweep and find how much the dose at the exit face of the slab rises at 1.5 T compared with no field.',
    // the preset already shows "Against field strength", so the first step is the run itself
    steps: ['Press Run the Monte Carlo', 'Read the exit-face ratio at 1.5 T in the result table'],
    hint: 'The result table gives the exit face ratio to 0 T for each field strength.',
    learn: 'Electrons leaving tissue into air are turned back by the field and re-enter the surface they left, so the dose at an exit face rises by tens of percent at 1.5 T.',
    stars: ['Exit dose up by 10% or more', 'Up by 40% or more', 'Uncertainty under 3%'] });
  S2.mission({ id: 'mrl-edge', section: 'mrl', title: 'Find the edge of three tolerances', level: 2,
    goal: 'On the QA page, for three different tests, set a deviation just inside the tolerance and then just outside it, and watch the verdict change.',
    // ticked by what the trainee does: a test chosen; one test bracketed (a deviation typed within 25 % inside its tolerance, then one within 25 %
    // outside it); three tests bracketed. The last step is the goal, so a part-way run never shows every step taken.
    steps: ['Choose a test', 'Bracket one tolerance: a deviation just under it, then just over it', 'Do the same for three different tests'],
    hint: 'The number is in the unit of the test: percent, millimetres or degrees. Stay within 25% of the tolerance.',
    learn: 'A tolerance is a line, not a gradient: a result a hair inside it passes and a hair outside it triggers action, so the trend of the readings matters more than the single verdict.',
    stars: ['Three tests', 'Five tests', 'Eight tests'] });
  const EDGE = {};
  // Starting "mrl-edge" forgets the tests already bracketed (EDGE is kept for the life of the page) and the test chosen last time.
  if (BL.missions && BL.missions.on) BL.missions.on(ev => {
    if (!ev || ev.type !== 'start' || ev.id !== 'mrl-edge') return;
    for (const k of Object.keys(EDGE)) delete EDGE[k];
    try { const sv = BL.store.get('mrl', null); if (sv && typeof sv === 'object') { delete sv.qa; BL.store.set('mrl', sv); } } catch (e) { /* no storage */ }
  });
  const ME = 0.51099895;                       // electron rest energy, MeV
  const KAP = 2.99792458;                      // MeV/c per tesla and per centimetre: r[cm] = p[MeV/c] / (KAP B[T])
  const PGY = 160.2;                           // 1 MeV/g = 160.2 pGy
  const TWO_PI = 2 * Math.PI;
  const FIELDS = [0.35, 0.5, 1, 1.5, 3];
  const TMIN = 0.03;                           // the engine stops following an electron below this, MeV

  // ---------- pure physics ----------
  /* Momentum times c, MeV, of an electron of kinetic energy T (MeV): pc = sqrt(T^2 + 2 T m c^2). */
  mrl.momentum = T => Math.sqrt(T * T + 2 * T * ME);
  mrl.gamma = T => 1 + T / ME;
  mrl.beta = T => mrl.momentum(T) / (T + ME);
  /* Radius of the circle of an electron (or positron) moving at right angles to a uniform field, in METRES:
   * r = p / (e B), which with p in GeV/c is r = p / (0.2998 B). T in MeV, B in tesla. */
  mrl.gyroradius = (T, B) => (B !== 0 ? mrl.momentum(T) / (KAP * Math.abs(B)) / 100 : Infinity);
  mrl.gyroradiusCm = (T, B) => mrl.gyroradius(T, B) * 100;
  mrl.gyroradiusMm = (T, B) => mrl.gyroradius(T, B) * 1000;
  /* Cyclotron frequency in GHz: f = e B / (2 pi gamma m). */
  mrl.cyclotronGHz = (T, B) => 28.0249 * Math.abs(B) / mrl.gamma(T);
  /* Radius and pitch (cm) of the helix of a particle whose momentum makes the angle theta (degrees) with the field. */
  mrl.helix = (T, B, thetaDeg) => {
    const p = mrl.momentum(T), th = thetaDeg * Math.PI / 180;
    return { radius: B === 0 ? Infinity : p * Math.sin(th) / (KAP * Math.abs(B)), pitch: B === 0 ? Infinity : TWO_PI * p * Math.cos(th) / (KAP * Math.abs(B)), direction: Math.sign(B) };
  };
  /* Position error of an MR image in the readout direction (mm) from a field error (microtesla) and the gradient
   * strength (millitesla per metre): displacement = field error / gradient. */
  mrl.displacement = (dB_uT, G_mTm) => dB_uT / G_mTm;
  mrl.fieldError = (ppm, B0) => ppm * B0;      // microtesla: 1 ppm of 1 T is 1 microtesla
  /* Reference dosimetry: D = M N_D,w k_Q k_B,Q and the magnetic-field correction from two responses. */
  mrl.doseToWater = (M, N, kQ, kB) => M * N * kQ * kB;
  mrl.kBFromResponse = (r0, rB) => r0 / rB;    // r = reading per unit dose to water
  mrl.combine = (a, b) => Math.hypot(a, b);

  // The engine's tables (read when called, never at load).
  const mat = key => BL.B.MATS[BL.ID[key]];
  /* Total (collision + radiative) stopping power of the engine, MeV/cm. */
  mrl.stopping = (T, key) => { const m = mat(key); return m.rho ? (BL.B.tab(m.sColE, T) + BL.B.tab(m.sRad, T)) * m.rho : 0; };
  /* Range along the path (continuous slowing down) from T down to the engine's 30 keV cut-off, cm. */
  mrl.csdaRange = (T, key) => {
    if (!mat(key).rho) return Infinity;
    if (T <= TMIN) return 0;
    const n = 300, lr = Math.log(T / TMIN);
    let s = 0, E0 = TMIN, f0 = 1 / mrl.stopping(E0, key);
    for (let i = 1; i <= n; i++) { const E1 = TMIN * Math.exp(lr * i / n), f1 = 1 / mrl.stopping(E1, key); s += 0.5 * (f0 + f1) * (E1 - E0); E0 = E1; f0 = f1; }
    return s;
  };
  /* The mean path of an electron of kinetic energy T0 that starts at the origin heading along +x in a medium, with the
   * field at right angles to the plane: it turns on a circle whose radius shrinks as it slows down. No scattering. */
  mrl.spiral = (T0, B, key, o) => {
    const m = mat(key), maxPts = (o && o.maxPts) || 1500;
    if (B === 0 && !m.rho) return { vacuum: true, path: Infinity, turn: 0, loops: 0, extent: Infinity, endX: Infinity, endY: 0, pts: [[0, 0], [5, 0]], radius: Infinity };
    if (!m.rho) { const r = mrl.gyroradiusCm(T0, B), pts = []; for (let i = 0; i <= 90; i++) { const a = TWO_PI * i / 90; pts.push([r * Math.sin(a), Math.sign(B) * r * (1 - Math.cos(a))]); } return { vacuum: true, path: Infinity, turn: Infinity, loops: Infinity, extent: 2 * r, endX: 0, endY: 0, pts: pts, radius: r }; }
    let E = T0, x = 0, y = 0, th = 0, path = 0, ext = 0, k = 0;
    const all = [[0, 0]];
    for (let g = 0; g < 3e6 && E > TMIN; g++) {
      const S = mrl.stopping(E, key), r = mrl.gyroradiusCm(E, B), ds = Math.min(0.08 * r, 0.04 * E / S), dphi = Math.sign(B) * ds / r, tm = th + 0.5 * dphi;
      x += ds * Math.cos(tm); y += ds * Math.sin(tm); th += dphi; E -= S * ds; path += ds;
      const d = Math.hypot(x, y); if (d > ext) ext = d;
      all.push([x, y]);
    }
    const step = Math.max(1, Math.ceil(all.length / maxPts)), pts = [];
    for (let i = 0; i < all.length; i += step) pts.push(all[i]);
    pts.push(all[all.length - 1]);
    return { vacuum: false, path: path, turn: th, loops: Math.abs(th) / TWO_PI, extent: ext, endX: x, endY: y, pts: pts };
  };

  // ---------- the engine's bench, as a world we build ourselves ----------
  const batchSums = W => { const m = new Array(16).fill(0); for (let i = 0; i < W.mat.length; i++) { const r = W.reg[i]; if (r) m[r] += BL.B.MATS[W.mat[i]].rho * W.h * W.h; } return m; };
  function worldFromScene(sc) {
    const g = sc.grid, W = BL.B.createWorld(g[0], g[1], g[2], {});
    W.mat.fill(BL.ID[sc.fill || 'water']);
    BL.applyOps(W, sc.ops);
    const beams = sc.beams || BL.makeBeams(sc.source);
    if (!sc.beams && sc.source.geom === 'point') { const b = beams[0]; W.pt = { x: b.pt.x, y: b.pt.y, ref: sc.source.ssd }; }
    if (sc.world) for (const k of Object.keys(sc.world)) W[k] = sc.world[k];
    return { W: W, beams: beams };
  }
  mrl.worldFromScene = worldFromScene;
  /* Run a scene to the end on the calling thread (tests, and a fallback). */
  mrl.runScene = (sc, n, seed) => { const w = worldFromScene(sc); BL.B.seed(seed || 1); const step = 20000; while (w.W.nPrim < n) BL.B.run(w.W, w.beams, Math.min(step, n - w.W.nPrim)); return w.W; };
  /* Run in the page: the worker threads when there are any, a slice of a frame at a time otherwise. */
  function simulate(sc, n, tick) {
    const w = worldFromScene(sc), W = w.W;
    let dead = false, raf = 0;
    const promise = new Promise(resolve => {
      BL.sim.start({ W: W, beams: w.beams, target: n, onDone: () => resolve(W) });
      const loop = () => { if (dead) return; const more = BL.sim.frame(); if (tick) tick(Math.min(1, W.nPrim / n)); if (more) raf = requestAnimationFrame(loop); };
      raf = requestAnimationFrame(loop);
    });
    return { promise: promise, cancel() { dead = true; cancelAnimationFrame(raf); BL.sim.stop(); } };
  }
  /* Jobs one after the other. jobs: [{ label, scene, analyse(W) }]. ui: { status, progress, partial, done }. */
  function runJobs(jobs, n, ui) {
    const tok = { dead: false, cur: null, cancel() { this.dead = true; if (this.cur) this.cur.cancel(); } };
    const out = [];
    if (BL.bench && BL.bench.running) BL.bench.stop();
    (async () => {
      for (let i = 0; i < jobs.length; i++) {
        if (tok.dead) return;
        ui.status('Run ' + (i + 1) + ' of ' + jobs.length + ': ' + jobs[i].label);
        const r = simulate(jobs[i].scene, jobs[i].n || n, f => ui.progress((i + f) / jobs.length));
        tok.cur = r;
        const W = await r.promise;
        if (tok.dead) return;
        out.push(jobs[i].analyse(W, jobs[i]));
        if (ui.partial) ui.partial(out.slice());
      }
      ui.progress(1); ui.done(out);
    })().catch(e => { ui.status('Stopped: ' + (e && e.message)); });
    return tok;
  }
  const REL = (a, b) => Math.hypot(a, b);
  // one scoring region: dose-like number (energy per mass per source particle), and its relative uncertainty
  function regionOf(W, r, masses) {
    const a = BL.B.reading(W, r, 0), mass = masses[r];
    return { e: a.mean, d: mass ? a.mean / mass : NaN, rel: a.mean > 0 && isFinite(a.err) ? a.err / a.mean : Infinity };
  }
  const ratio = (a, b) => ({ v: a.d / b.d, rel: REL(a.rel, b.rel) });
  const mult = (p, q) => ({ v: p.v * q.v, rel: REL(p.rel, q.rel) });
  const pm = (x, d) => (isFinite(x.rel) ? fmt.fix(x.v * x.rel * (d === undefined ? 1 : 1), 3) : '?');
  const pct = (x, d) => fmt.fix(100 * x.v, d === undefined ? 1 : d) + (isFinite(x.rel) ? ' ± ' + fmt.fix(100 * x.v * x.rel, d === undefined ? 1 : d) : '');
  const fx = (x, d) => fmt.fix(x.v, d === undefined ? 3 : d) + (isFinite(x.rel) ? ' ± ' + fmt.fix(x.v * x.rel, d === undefined ? 3 : d) : '');

  // depth curve, lateral profile: relative dose along a band of the world
  function depthCurveW(W, y0, y1) {
    const hh = W.h, a = Math.max(0, Math.round(y0 / hh)), b = Math.min(W.ny, Math.round(y1 / hh)), out = [], n = W.nPrim || 1;
    for (let ix = 0; ix < W.nx; ix++) {
      let e = 0, m = 0;
      for (let iy = a; iy < b; iy++) { const i = iy * W.nx + ix, rho = BL.B.MATS[W.mat[i]].rho; if (!rho) continue; e += W.edep[i]; m += rho * hh * hh; }
      out.push([(ix + 0.5) * hh, m ? e / m * PGY / n : NaN]);
    }
    return out;
  }
  function profileW(W, xd, half) {
    const hh = W.h, ia = Math.max(0, Math.round((xd - half) / hh)), ib = Math.min(W.nx, Math.round((xd + half) / hh)), out = [], n = W.nPrim || 1;
    for (let iy = 0; iy < W.ny; iy++) {
      let e = 0, m = 0;
      for (let ix = ia; ix < ib; ix++) { const i = iy * W.nx + ix, rho = BL.B.MATS[W.mat[i]].rho; if (!rho) continue; e += W.edep[i]; m += rho * hh * hh; }
      out.push([(iy + 0.5) * hh, m ? e / m * PGY / n : NaN]);
    }
    return out;
  }
  mrl.depthCurveW = depthCurveW; mrl.profileW = profileW;
  const SPEC = k => (BL.SPECTRA && BL.SPECTRA[k] ? k : null);

  // ---------- scenes ----------
  /* Water, an optional bolus layer, a gap of air or lung, then more water; the field everywhere. o: { B, gap, gapMat,
   * slab, bolus, after, spec, geom, width, h, ny } (cm, tesla). Regions: 1 last 2 mm before the gap (the exit face),
   * 2 reference band in the slab, 3 first 2 mm after the gap (re-entry face), 4 the zone of the dose maximum, 5 the skin
   * under a bolus, 6 and 7 the exit face outside the field edge on the two sides. */
  function ereScene(o) {
    const hh = o.h || 0.1, S = o.slab === undefined ? 12 : o.slab, bol = o.bolus || 0, gap = o.gap === undefined ? 5 : o.gap, after = o.after === undefined ? 8 : o.after;
    const xe = S + bol, xg = xe + gap, L = xg + after, nx = Math.round(L / hh), ny = Math.round((o.ny || 16) / hh), cy = ny * hh / 2, Hh = ny * hh;
    const ops = [], y0 = cy - 2, y1 = cy + 2, width = o.width || 6, ssd = 100, xs = bol > 0 ? S : xe, hw = 0.5 * width * (ssd + xs) / ssd;
    if (gap > 0) ops.push(['mat', o.gapMat || 'air', xe, xg, 0, Hh]);
    if (o.B) ops.push(['field', o.B, 0, nx * hh, 0, Hh]);
    ops.push(['reg', 4, 1.0, 2.2, y0, y1]);
    const rx = Math.max(2.5, S - 3);
    ops.push(['reg', 2, rx, rx + 1, y0, y1]);
    ops.push(['reg', 1, xe - 0.2, xe, y0, y1]);
    if (gap > 0) ops.push(['reg', 3, xg, xg + 0.2, y0, y1]);
    if (bol > 0) ops.push(['reg', 5, S - 0.2, S, y0, y1]);
    ops.push(['reg', 6, xs - 0.2, xs, Math.max(0, cy - hw - 3.3), cy - hw - 0.3]);
    ops.push(['reg', 7, xs - 0.2, xs, cy + hw + 0.3, Math.min(Hh, cy + hw + 3.3)]);
    const spec = o.spec === undefined ? SPEC('mv6') : o.spec;
    const source = o.geom === 'parallel' ? { q: 0, spec: spec, E: 2, geom: 'parallel', y: cy, width: width, x: 0.0001 } : { q: 0, spec: spec, E: 2, geom: 'point', ssd: ssd, y: cy, width: width, x: 0.01 };
    const sc = { id: 'mrl-ere', title: 'Water, a gap, water: the electron return effect', grid: [nx, ny, hh], fill: 'water', ops: ops, source: source, edit: 'none', lockSource: true, autoRegions: false,
      regions: [{ id: 1, name: 'exit face' }, { id: 2, name: 'reference' }, { id: 3, name: 're-entry face' }],
      depth: { y0: cy - 1, y1: cy + 1, x0: 0, marks: [Math.min(S, 10) - 0.5, xe - 0.1, xg + 0.1] }, profile: { x: Math.max(0.5, xe - 0.1) }, target: 2000000, show: { tracks: true, dose: true },
      geo: { xe: xe, xg: xg, cy: cy, hw: hw, S: S, bolus: bol, gap: gap, L: L }, tools: [], magnets: [] };
    return sc;
  }
  mrl.ereScene = ereScene;
  /* Two opposed parallel beams through water | gap | water, equal halves of the histories. */
  function opposedScene(o) {
    const sc = ereScene(Object.assign({}, o, { geom: 'parallel', slab: o.slab || 8, after: o.slab || 8 }));
    const g = sc.geo, spec = SPEC('mv6'), a = BL.makeBeams({ q: 0, spec: spec, E: 2, geom: 'parallel', y: g.cy, width: 6, x: 0.0001 })[0], b = BL.makeBeams({ q: 0, spec: spec, E: 2, geom: 'parallel', y: g.cy, width: 6, x: g.L - 0.0001 })[0];
    b.angle = Math.PI; a.w = 1; b.w = 1;
    sc.beams = [a, b];
    // the reference band and maximum zone of the second beam are not needed: the faces are what we read
    return sc;
  }
  mrl.opposedScene = opposedScene;
  function analyseERE(W) {
    const m = batchSums(W), r1 = regionOf(W, 1, m), r2 = regionOf(W, 2, m), r3 = regionOf(W, 3, m), r4 = regionOf(W, 4, m), r5 = regionOf(W, 5, m), r6 = regionOf(W, 6, m), r7 = regionOf(W, 7, m);
    return { n: W.nPrim, exit: r1, ref: r2, reentry: r3, max: r4, skin: r5, outL: r6, outR: r7, exitPct: ratio(r1, r4), rePct: ratio(r3, r4), refPct: ratio(r2, r4), skinPct: ratio(r5, r4), outLPct: ratio(r6, r4), outRPct: ratio(r7, r4) };
  }
  mrl.analyseERE = analyseERE;
  /* The face dose at the exit surface as a share of the dose maximum on the axis, from the depth curve (the program's older
   * check of the bench experiment `ere` read the curve this way). */
  mrl.exitOfMax = (W, xe) => { const c = depthCurveW(W, W.ny * W.h / 2 - 1, W.ny * W.h / 2 + 1), M = BL.metrics, pk = M.peak(c), s = M.smooth(c); return { exit: M.at(s, xe - 0.25) / pk.v, dmax: pk.x }; };

  /* A chamber cross-section in the field. o: { B, orient: 'par' | 'perpy' | 'perpx', depth, gap (cm of air around the chamber),
   * phantom, wall, radius }. The field points into the slice for positive B (x right, y down): 'par' is a chamber with its axis along the field (seen end on),
   * 'perpy' and 'perpx' have the axis in the plane, across the beam and along it. The slice is uniform along z, so a chamber
   * in the plane is a strip of air as wide as the bench in z: an approximation of a cylinder of finite length. */
  function chamberScene(o) {
    const hh = 0.025, dep = o.depth || 5, ph = o.phantom || 'water', wall = o.wall || 'graphite', r = o.radius || 0.31, wt = 0.05, gp = o.gap || 0, len = 1.0;
    const nx = Math.round((dep + 2.5) / hh), ny = Math.round(10 / hh), cy = ny * hh / 2, cx = dep, Hh = ny * hh, ops = [];
    const rect = (key, ax, ay, bx, by) => ops.push(['mat', key, ax, bx, ay, by]);
    if (o.orient === 'par') {
      if (gp > 0) ops.push(['disc', 'air', cx, cy, r + wt + gp]);
      ops.push(['disc', wall, cx, cy, r + wt]); ops.push(['disc', 'air', cx, cy, r]); ops.push(['disc', 'aluminium', cx, cy, 0.05]);
      ops.push(['regdisc', 1, cx, cy, r]); ops.push(['regdisc', 0, cx, cy, 0.05]);
    } else {
      const ax = o.orient === 'perpx' ? [len, r] : [r, len];           // half sizes along x and y
      if (gp > 0) rect('air', cx - ax[0] - wt - gp, cy - ax[1] - wt - gp, cx + ax[0] + wt + gp, cy + ax[1] + wt + gp);
      rect(wall, cx - ax[0] - wt, cy - ax[1] - wt, cx + ax[0] + wt, cy + ax[1] + wt);
      rect('air', cx - ax[0], cy - ax[1], cx + ax[0], cy + ax[1]);
      if (o.orient === 'perpx') rect('aluminium', cx - len, cy - 0.05, cx + len - 0.2, cy + 0.05); else rect('aluminium', cx - 0.05, cy - len, cx + 0.05, cy + len - 0.2);
      ops.push(['reg', 1, cx - ax[0], cx + ax[0], cy - ax[1], cy + ax[1]]);
      if (o.orient === 'perpx') ops.push(['reg', 0, cx - len, cx + len - 0.2, cy - 0.05, cy + 0.05]); else ops.push(['reg', 0, cx - 0.05, cx + 0.05, cy - len, cy + len - 0.2]);
    }
    ops.push(['reg', 2, cx - 0.3, cx + 0.3, cy - 2.5, cy - 1.9]); ops.push(['reg', 3, cx - 0.3, cx + 0.3, cy + 1.9, cy + 2.5]);
    // the field goes on after the chamber is built, over everything
    const all = [];
    if (o.B) all.push(['field', o.B, 0, nx * hh, 0, Hh]);
    return { id: 'mrl-chamber', title: 'A chamber in a magnetic field', grid: [nx, ny, hh], fill: ph, ops: ops.concat(all), edit: 'none', lockSource: true, autoRegions: false,
      source: { q: 0, spec: o.spec === undefined ? SPEC('mv6') : o.spec, E: 2, geom: 'parallel', y: cy, width: 6.5, x: 0.0001 }, target: 3000000, show: { tracks: true, dose: true }, tools: [], magnets: [],
      regions: [{ id: 1, name: 'cavity' }, { id: 2, name: 'water, same depth' }, { id: 3, name: 'water, same depth' }], depth: { y0: cy - 0.5, y1: cy + 0.5, x0: 0 }, geo: { cx: cx, cy: cy } };
  }
  mrl.chamberScene = chamberScene;
  function analyseChamber(W) {
    const m = batchSums(W), g = regionOf(W, 1, m), a = regionOf(W, 2, m), b = regionOf(W, 3, m), w = { d: (a.d + b.d) / 2, rel: REL(a.rel, b.rel) / 2 * 1.0 };
    return { n: W.nPrim, cav: g, wat: w, resp: ratio(g, w) };
  }
  mrl.analyseChamber = analyseChamber;

  /* A strip beam into water: depth dose and a profile at depth. o: { B, spec, width }. */
  function profileScene(o) {
    const hh = 0.1, nx = 300, ny = 160, cy = 8, ops = [];
    if (o.B) ops.push(['field', o.B, 0, nx * hh, 0, ny * hh]);
    return { id: 'mrl-profile', title: 'A strip beam in a field', grid: [nx, ny, hh], fill: 'water', ops: ops, edit: 'none', lockSource: true, autoRegions: false,
      source: { q: 0, spec: SPEC(o.spec || 'mv6'), E: 2, geom: 'point', ssd: 100, y: cy, width: o.width || 5, x: 0.01 }, target: 2000000, show: { tracks: false, dose: true }, tools: [], magnets: [],
      depth: { y0: cy - 1, y1: cy + 1, x0: 0, marks: [1, 5, 10] }, profile: { x: 10 }, geo: { cy: cy } };
  }
  function analyseProfile(W) {
    const M = BL.metrics, cy = W.ny * W.h / 2, d = depthCurveW(W, cy - 1, cy + 1), p = profileW(W, 10, 0.5), s = M.smooth(M.smooth(M.smooth(d))), pk = M.peak(s), f = M.field(p);
    // the dose maximum is a flat top, so its depth is noisy: normalise to the mean of the smoothed curve over 1.0 to 2.2 cm
    // and find the build-up depth where the curve first reaches 90% of that
    let zs = 0, zn = 0; for (const q of s) if (q[0] >= 1.0 && q[0] <= 2.2) { zs += q[1]; zn++; }
    const zone = zn ? zs / zn : pk.v;
    let d90 = NaN;
    for (let i = 0; i < s.length - 1; i++) if (s[i][1] < 0.9 * zone && s[i + 1][1] >= 0.9 * zone) { d90 = s[i][0] + (0.9 * zone - s[i][1]) / (s[i + 1][1] - s[i][1]) * (s[i + 1][0] - s[i][0]); break; }
    return { n: W.nPrim, depth: d, prof: p, dmax: pk.x, d90: d90, peakV: pk.v, dd10: zone > 0 ? 100 * M.at(s, 10) / zone : NaN, dd5: zone > 0 ? 100 * M.at(s, 5) / zone : NaN, centre: f ? f.centre : NaN, width: f ? f.width : NaN, penL: f ? f.penL : NaN, penR: f ? f.penR : NaN, cv: f ? f.central : NaN };
  }
  mrl.profileScene = profileScene; mrl.analyseProfile = analyseProfile;
  /* A narrow pencil of photons: where the dose goes. */
  function kernelScene(o) {
    const hh = 0.1, nx = 160, ny = 120, cy = 6, ops = [];
    if (o.B) ops.push(['field', o.B, 0, nx * hh, 0, ny * hh]);
    return { id: 'mrl-kernel', title: 'A pencil beam in a field', grid: [nx, ny, hh], fill: 'water', ops: ops, edit: 'none', lockSource: true, autoRegions: false,
      source: { q: 0, spec: SPEC(o.spec || 'mv6'), E: 2, geom: 'pencil', y: cy, width: 0.3, x: 0.0001 }, target: 2000000, show: { tracks: false, dose: true }, tools: [], magnets: [], depth: { y0: cy - 0.5, y1: cy + 0.5, x0: 0 }, geo: { cy: cy } };
  }
  function analyseKernel(W) {
    const cy = W.ny * W.h / 2, hh = W.h, cent = [], map = new Float32Array(W.nx * W.ny);
    for (let i = 0; i < map.length; i++) { const rho = BL.B.MATS[W.mat[i]].rho; map[i] = rho ? W.edep[i] / (rho * hh * hh) * PGY / (W.nPrim || 1) : 0; }
    for (let ix = 0; ix < W.nx; ix++) {
      let s = 0, sy = 0;
      for (let iy = 0; iy < W.ny; iy++) { const d = map[iy * W.nx + ix]; s += d; sy += d * ((iy + 0.5) * hh - cy); }
      cent.push([(ix + 0.5) * hh, s > 0 ? sy / s : NaN, s]);
    }
    return { n: W.nPrim, map: map, nx: W.nx, ny: W.ny, hh: hh, cent: cent, prof5: profileW(W, 5, 0.25) };
  }

  // ---------- small page helpers (on the design system) ----------
  const U = () => BL.ui;
  let X = null;                                 // the workbench regions of the page now shown: { wb, rail, stage(canvas, opts), setTiles(list) }
  const RAIL = (title, ...kids) => { if (X) X.rail.appendChild(U().group(title, kids)); };
  const P = (text, cls) => h('p', { class: cls || 'prose', text: text });
  const PH = (html, cls) => h('p', { class: cls || 'prose', html: html });
  const H3 = text => { const e = h('h3', { text: text }); e.__t = text; return e; };
  let panelSeq = 0, halfNext = false;
  // a titled panel (first kid made by H3) or a bare stack; spans the width unless it is one of a pair
  const CARD = (...kids) => {
    const f = kids[0];
    if (f && f.__t) return U().panel(f.__t, kids.slice(1), { id: 'mrl-panel-' + (++panelSeq), span: halfNext ? null : 'all' });
    return h('div', { class: 'ui-panel panel span-all' }, h('div', { class: 'body stack' }, kids));
  };
  const HALF = (...kids) => { halfNext = true; try { return CARD(...kids); } finally { halfNext = false; } };
  const PAIR = (...kids) => h('div', { class: 'wb-slot' }, kids);
  const chip = (text, kind) => U().badge(text, kind === 'good' ? 'good' : kind === 'bad' ? 'bad' : kind === 'warn' ? 'warn' : 'accent');
  const FULL = () => chip('full text', 'good'), ABST = () => chip('abstract only, approximate', 'warn');
  const SEG = (id, items, value, on, label) => U().seg({ id: id, label: label || null, items: items, value: value, size: 'small', block: true, onChange: v => on(v) });
  const numField = (id, label, unit, value, step, min, max, on) => U().number({ id: id, label: label, unit: unit || null, value: value, min: min, max: max, step: step, decimals: step >= 1 ? 0 : step >= 0.1 ? 1 : 3, onChange: v => on(v) });
  function table(head, rows, cls) {
    const cols = head.map((t, i) => ({ key: 'c' + i, label: t, num: !!(i && cls && cls[i]) }));
    const data = rows.map(r => { const o = {}; r.forEach((c, i) => { o['c' + i] = c; }); return o; });
    return U().table({ columns: cols.map(c => Object.assign(c, { html: false })), rows: data });
  }
  const QUAL = [[300000, 'Quick, 0.3 million'], [1000000, 'Standard, 1 million'], [3000000, 'Fine, 3 million']];
  mrl.nOverride = 0;
  const nOf = st => mrl.nOverride || st.n;
  const cm1 = v => (isFinite(v) ? fmt.fix(v, 1) : '–');
  function saveState() { try { BL.store.set('mrl', mrl.state); } catch (e) { /* nothing saved */ } }
  const DEF = { tab: 'gyro', T: 1, B: 1.5, medium: 'water', n: 1000000, ereMode: 'field', gap: 5, ereB: 1.5, lungB: 1.5, opB: 1.5, qa: 'out-day', dB: 3, G: 5, mrT: 'ppm', helixA: 20, strB: 1.5 };
  mrl.state = Object.assign({}, DEF);
  let cleanup = [], jobTok = null, charts = [];
  const track = c => { charts.push(c); return c; };
  function dropAll() {
    if (jobTok) { jobTok.cancel(); jobTok = null; }
    for (const f of cleanup) { try { f(); } catch (e) { /* ignore */ } }
    cleanup = [];
    for (const c of charts) { try { c.destroy(); } catch (e) { /* ignore */ } }
    charts = [];
  }
  // a run panel for the rail: quality, run and stop buttons, a status line and a bar
  function runPanel(idp, st, jobsFn, handlers) {
    const status = h('span', { class: 'small muted', id: idp + '-status', role: 'status', text: 'Ready.' }), bar = h('div', { class: 'bar' }, h('i', { id: idp + '-bar', style: 'width:0%' }));
    const run = U().button({ id: idp + '-run', label: 'Run the Monte Carlo', icon: 'play', kind: 'primary' });
    const stop = U().button({ id: idp + '-stop', label: 'Stop', icon: 'stop' });
    const q = U().seg({ id: idp + '-q', label: 'Histories per run', items: QUAL, value: st.n, size: 'small', block: true, onChange: v => { st.n = +v; saveState(); } });
    const ui = { status: t => { status.textContent = t; }, progress: f => { const i = bar.firstChild; if (i) i.style.width = fmt.fix(100 * f, 0) + '%'; }, partial: handlers.partial, done: out => { run.disabled = false; status.textContent = 'Done: ' + fmt.count(nOf(st)) + ' histories per run.'; handlers.done(out); } };
    run.addEventListener('click', () => {
      if (idp === 'mrl-ere' && st.ereMode === 'field') S2.step('mrl-return', 0);       // the trainee pressed Run on the field sweep
      if (jobTok) { jobTok.cancel(); if (jobTok.reset) jobTok.reset(); }
      run.disabled = true;
      jobTok = runJobs(jobsFn(), nOf(st), ui);
      jobTok.owner = idp; jobTok.reset = () => { run.disabled = false; status.textContent = 'Stopped.'; };
    });
    stop.addEventListener('click', () => { if (jobTok && jobTok.owner === idp) { jobTok.cancel(); jobTok = null; } run.disabled = false; status.textContent = 'Stopped.'; });
    return { el: h('div', { class: 'stack' }, q, h('div', { class: 'row' }, run, stop), status, bar), status: status };
  }
  // the embedded bench, loaded with a scene, for the tracks
  function benchCard(title, blurb, scene) {
    const stage = h('div'), ins = h('div', { class: 'stack' });
    const card = CARD(H3(title), P(blurb, 'small muted'), stage, ins);
    BL.bench.mount(stage);
    BL.bench.load(scene);
    const off = BL.instruments(BL.bench, ins, ['depth']);
    let live = true;
    return { el: card, reload(sc) { if (live) BL.bench.load(sc); }, off() { live = false; off(); BL.bench.unmount(); } };
  }

  // Geometry and scoring are drawn separately from transported histories on the bench.
  function setupStage(sceneFn) {
    const cv = h('canvas', { id: 'mrl-geometry', role: 'img', 'aria-label': 'Geometry of the beam and the magnetic field' });
    const sg = X.stage(cv, { aspect: 0.30, minH: 220, maxH: 300, draw(c, s) {
      const sc = sceneFn(), L = sc.grid[0] * sc.grid[2], H = sc.grid[1] * sc.grid[2], x0 = 35, x1 = s.w - 20, y0 = 58, y1 = s.h - 50;
      const xx = x => x0 + x / L * (x1 - x0), yy = y => y0 + y / H * (y1 - y0);
      c.fillStyle = BL.css('--water'); c.globalAlpha = 0.3; c.fillRect(x0, y0, x1 - x0, y1 - y0); c.globalAlpha = 1;
      for (const op of sc.ops || []) if (op[0] === 'mat') {
        c.fillStyle = BL.css('--screen-2'); c.fillRect(xx(op[2]), yy(op[4]), xx(op[3]) - xx(op[2]), yy(op[5]) - yy(op[4]));
        s.text(op[1], (xx(op[2]) + xx(op[3])) / 2, y0 + 18, { align: 'center', size: 12 });
      }
      c.strokeStyle = BL.css('--ss2'); c.lineWidth = 2; c.setLineDash([5, 4]);
      const depth = sc.profile && sc.profile.x;
      if (depth !== undefined) { c.beginPath(); c.moveTo(xx(depth), y0); c.lineTo(xx(depth), y1); c.stroke(); }
      c.setLineDash([]);
      if (sc.geo && isFinite(sc.geo.xe)) for (const depth of [sc.geo.xe, sc.geo.xg]) { c.strokeStyle = BL.css('--ss2'); c.strokeRect(xx(depth - 0.1), yy(H / 2 - 2), Math.max(2, xx(depth + 0.1) - xx(depth - 0.1)), yy(H / 2 + 2) - yy(H / 2 - 2)); }
      s.arrow(x0, yy(H / 2), x0 + 55, yy(H / 2), { color: BL.css('--lamp') });
      const field = (sc.ops || []).find(op => op[0] === 'field'), B = field ? field[1] : 0;
      const desc = (B === 0 ? '0 T: no field' : B + ' T: ' + (B < 0 ? 'out of' : 'into') + ' the slice') + '. Water phantom; orange lines mark the scoring plane or interface bands.';
      cv.setAttribute('aria-label', desc + ' Geometry only; transported tracks are shown on the bench.');
      s.text(desc.split('. ')[0], 12, 22, { size: 12 });
      s.text('Orange: scoring plane / interface bands', 12, s.h - 30, { size: 12 }); s.text('Geometry only; tracks are on the bench', 12, s.h - 12, { size: 12 });
    } });
    return sg;
  }

  // ---------- references ----------
  const REFS = {
    roberts2021: { cite: 'Roberts DA, Sandin C, Vesanen PT, et al. Machine QA for the Elekta Unity system: a report from the Elekta MR-linac consortium. Medical Physics 2021;48(5):e67-e85. doi:10.1002/mp.14764', kind: 'report', free: true, checked: true },
    woodings2021: { cite: 'Woodings SJ, et al. Acceptance procedure for the linear accelerator component of the 1.5 T MRI-linac. Journal of Applied Clinical Medical Physics 2021;22(8):45-59. doi:10.1002/acm2.13068', kind: 'paper', free: true, checked: true },
    woodings2018: { cite: 'Woodings SJ, Bluemink JJ, de Vries JHW, et al. Beam characterisation of the 1.5 T MRI-linac. Physics in Medicine and Biology 2018;63(8):085015. doi:10.1088/1361-6560/aab566', kind: 'paper', free: false, checked: true },
    snyder2020: { cite: 'Snyder JE, St-Aubin J, Yaddanapudi S, et al. Commissioning of a 1.5T Elekta Unity MR-linac: a single institution experience. Journal of Applied Clinical Medical Physics 2020;21(7):160-172. doi:10.1002/acm2.12902', kind: 'paper', free: true, checked: true },
    powers2022: { cite: 'Powers M, et al. Commissioning measurements on an Elekta Unity MR-Linac. Physical and Engineering Sciences in Medicine 2022;45(2):457-473.', kind: 'paper', free: true, checked: true },
    depooter2021: { cite: 'de Pooter JA, et al. Reference dosimetry in MRI-linacs: evaluation of available protocols and data to establish a Code of Practice. Physics in Medicine and Biology 2021;66:05TR02. doi:10.1088/1361-6560/ab9efe', kind: 'review', free: false, checked: true },
    vanasselen2018: { cite: 'van Asselen B, Woodings SJ, Hackett SL, et al. A formalism for reference dosimetry in photon beams in the presence of a magnetic field. Physics in Medicine and Biology 2018;63(12):125008. doi:10.1088/1361-6560/aac70e', kind: 'paper', free: false, checked: true },
    obrien2016: { cite: "O'Brien DJ, Roberts DA, Ibbott GS, Sawakuchi GO. Reference dosimetry in magnetic fields: formalism and ionization chamber correction factors. Medical Physics 2016;43(8):4915. doi:10.1118/1.4959785", kind: 'paper', free: false, checked: true },
    raaymakers2004: { cite: 'Raaymakers BW, Raaijmakers AJ, Kotte AN, Jette D, Lagendijk JJ. Integrating a MRI scanner with a 6 MV radiotherapy accelerator: dose deposition in a transverse magnetic field. Physics in Medicine and Biology 2004;49(17):4109-4118. doi:10.1088/0031-9155/49/17/019', kind: 'paper', free: false, checked: true },
    raaijmakers2005: { cite: 'Raaijmakers AJ, Raaymakers BW, Lagendijk JJ. Integrating a MRI scanner with a 6 MV radiotherapy accelerator: dose increase at tissue-air interfaces in a lateral magnetic field due to returning electrons. Physics in Medicine and Biology 2005;50(7):1363-1376. doi:10.1088/0031-9155/50/7/002', kind: 'paper', free: false, checked: true },
    raaijmakers2008: { cite: 'Raaijmakers AJ, Raaymakers BW, Lagendijk JJ. Magnetic-field-induced dose effects in MR-guided radiotherapy systems: dependence on the magnetic field strength. Physics in Medicine and Biology 2008;53(4):909-923. doi:10.1088/0031-9155/53/4/006', kind: 'paper', free: false, checked: true },
    chen2016: { cite: 'Chen X, et al. Technical Note: Dose effects of 1.5 T transverse magnetic field on tissue interfaces in MRI-guided radiotherapy. Medical Physics 2016;43(8):4797. doi:10.1118/1.4959534', kind: 'paper', free: false, checked: true },
    xia2020: { cite: 'Xia W, Zhang K, Li M, et al. Impact of magnetic field on dose distribution in MR-guided radiotherapy of head and neck cancer. Frontiers in Oncology 2020;10:1739. doi:10.3389/fonc.2020.01739', kind: 'paper', free: true, checked: true },
    malkov2019: { cite: 'Malkov VN, Hackett SL, van Asselen B, Raaymakers BW, Wolthaus JWH. Monte Carlo simulations of out-of-field skin dose due to spiralling contaminant electrons in a perpendicular magnetic field. Medical Physics 2019;46(3):1467-1477. doi:10.1002/mp.13392', kind: 'paper', free: true, checked: true },
    graves2019: { cite: 'Graves SA, et al. Commissioning and performance evaluation of RadCalc for the Elekta Unity MRI-linac. Journal of Applied Clinical Medical Physics 2019;20(12):54-62. doi:10.1002/acm2.12760', kind: 'paper', free: true, checked: true },
    khalifa2026: { cite: 'Khalifa MA, Ma T, Aljuaid H, Kim S, Song WY. Acceptance testing of a 0.35 T MR-Linac: procedures, QA baseline, and system limitations. Journal of Applied Clinical Medical Physics 2026;27(2):e70488. doi:10.1002/acm2.70488', kind: 'paper', free: true, checked: true },
  };
  BL.addRefs(REFS);
  const cite = (...keys) => h('span', { class: 'small dim', text: ' [' + keys.map(k => k.replace(/([a-z]+)(\d+)/, (m, a, b) => a.charAt(0).toUpperCase() + a.slice(1) + ' ' + b).replace('Depooter', 'de Pooter').replace('Vanasselen', 'van Asselen').replace('Obrien', "O'Brien")).join('; ') + ']' });

  // ---------- 1. gyroradius ----------
  function buildGyro(box) {
    const st = mrl.state;
    const orbit = h('canvas', { id: 'mrl-orbit', role: 'img', 'aria-label': 'The path of an electron in a magnetic field at right angles to the page' });
    const chartBox = h('div'), chart = track(new BL.Chart(chartBox, { aspect: 0.5, maxH: 340, minH: 220 })), tbl = h('div'), worked = h('div', { class: 'stack', id: 'mrl-worked' });
    let sp = mrl.spiral(st.T, st.B, st.medium);
    const pr = S2.predictNow({ id: 'mrl-predict-r', prompt: 'Predict the radius of the circle of a 6 MeV electron in a field of 0.35 T, in millimetres.', unit: 'mm', tolerance: 0.1, relative: true }, () => mrl.gyroradiusMm(6, 0.35));
    const stg = X.stage(orbit, { aspect: 0.42, minH: 250, maxH: 420, zoom: true, draw: (c, s) => drawOrbit(c, s, sp, st) });
    const tl = {};
    for (const [k, lab] of [['p', 'Momentum, pc'], ['g', 'Gamma, 1 + T/mc²'], ['v', 'Speed, v/c'], ['r', 'Radius, r = p/(eB)'], ['f', 'Circling frequency'], ['R', 'Range in the medium'], ['n', 'Turns before it stops'], ['e', 'Farthest from the start']]) tl[k] = U().tile({ id: 'mrl-tile-' + k, label: lab });
    X.setTiles(Object.keys(tl).map(k => tl[k]));
    box.appendChild(CARD(H3('Radius of the circle, and the range, against energy'), chartBox, P('The solid line is the radius of the circle in the chosen field. The other three lines are how far the electron can travel in water, lung and air. Where a range line lies far above the radius line, the electron can complete many turns; where it lies below, the electron stops before it has turned much.', 'small muted')));
    box.appendChild(CARD(H3('All five field strengths at this energy'), tbl));
    box.appendChild(CARD(H3('Worked through'), worked));
    box.appendChild(CARD(H3('Why the effect shows in air and lung, and hardly in water'),
      PH('A charged particle in a field <b>B</b> at right angles to its motion moves on a circle of radius <i>r</i> = <i>p</i>/(<i>eB</i>). With <i>p</i> the momentum, and for an electron in practical units, <i>r</i> [m] = <i>p</i> [GeV/<i>c</i>] ÷ (0.2998 <i>B</i> [T]). At the energies that matter here the electron is relativistic, so <i>pc</i> = √(<i>T</i>² + 2<i>T mc</i>²), not √(2<i>Tm</i>): at 6 MeV the non-relativistic momentum is more than 10% too small.'),
      PH('In <b>water</b> a 1 MeV electron travels about 4 mm before it stops, and the circle at 1.5 T has a radius of 3.2 mm. The electron is stopped before it has completed half a turn (the table shows 0.4 of a turn at 1.5 T), and multiple scattering randomises its direction as well: the field bends the paths and shifts the dose by about a millimetre, but nothing comes back. In <b>air</b> the same electron can travel for metres, so it completes hundreds of turns. An electron that leaves the surface of the patient into air is therefore turned round by the field and comes back to the surface, with nothing in between to stop it. In <b>lung</b>, at about a quarter of the density of water, it completes a turn or two inside the lung itself (the table gives the turns for each field). That is the whole reason the electron return effect, and the loss of dose at the far side of a cavity, need an air gap or low-density tissue.'),
      PH('<b>Limits.</b> The orbit drawn above is the mean path with no scattering and no delta rays: the engine\'s Monte Carlo includes both. The range is the continuous-slowing-down range of this engine, which stops following an electron at 30 keV.', 'small muted')));
    const medOpts = [['vacuum', 'Vacuum'], ['air', 'Air'], ['lung', 'Lung'], ['water', 'Water']];
    function update() {
      saveState();
      const T = st.T, B = st.B, p = mrl.momentum(T), r = mrl.gyroradiusMm(T, B);
      { const e = Math.abs(r - 5) / 5; if (e <= 0.1) S2.step('mrl-radius', 1); if (e <= 0.1) S2.done('mrl-radius', { stars: S2.stars([true, e <= 0.05, e <= 0.02]), value: r, unit: 'mm', note: fmt.fix(T, 1) + ' MeV at ' + B + ' T' }); }
      sp = mrl.spiral(T, B, st.medium);
      const vac = st.medium === 'vacuum';
      tl.p.update({ value: fmt.fix(p, 3), unit: 'MeV' }); tl.g.update({ value: fmt.fix(mrl.gamma(T), 3) }); tl.v.update({ value: fmt.fix(mrl.beta(T), 4) });
      tl.r.update({ value: B === 0 ? 'unbounded' : r < 100 ? fmt.fix(r, 2) : fmt.fix(r, 0), unit: B === 0 ? '' : 'mm' }); tl.f.update({ value: fmt.sig(mrl.cyclotronGHz(T, B), 3), unit: 'GHz' });
      tl.R.update({ value: vac ? 'unlimited' : fmt.sig(mrl.csdaRange(T, st.medium), 3), unit: vac ? '' : 'cm', sub: 'in ' + st.medium });
      tl.n.update({ value: B === 0 ? '0' : vac ? 'endless' : fmt.sig(sp.loops, 3) }); tl.e.update({ value: isFinite(sp.extent) ? fmt.sig(sp.extent * 10, 3) : 'unbounded', unit: isFinite(sp.extent) ? 'mm' : '' });
      BL.clear(worked);
      if (B === 0) worked.appendChild(P('At zero field the magnetic force is zero. The analytic path is straight; a gyroradius and a circling period do not apply. Scattering and energy loss still affect transported electrons in matter.'));
      else worked.appendChild(PH('<b>Worked.</b> <i>pc</i> = √(' + fmt.fix(T, 3) + '² + 2 × ' + fmt.fix(T, 3) + ' × 0.511) = ' + fmt.fix(p, 3) + ' MeV. <i>r</i> = ' + fmt.fix(p / 1000, 5) + ' GeV/<i>c</i> ÷ (0.2998 × ' + fmt.sig(Math.abs(B), 3) + ' T) = ' + fmt.fix(r / 1000, 5) + ' m = ' + fmt.fix(r, 2) + ' mm. A circle of this radius is drawn as a dashed line on the picture; in a medium the electron loses energy, so its analytic path winds in as a spiral, with scattering omitted.'));
      orbit.setAttribute('aria-label', B === 0 ? 'Analytic straight electron path at zero field in ' + st.medium + '; scattering omitted.' : 'Path of a ' + fmt.fix(T, 2) + ' MeV electron in ' + st.medium + ' at ' + B + ' tesla: radius ' + fmt.fix(r, 2) + ' mm' + (vac ? '' : ', ' + fmt.sig(sp.loops, 2) + ' turns before it stops'));
      stg.redraw();
      const rs = [], ww = [], ll = [], aa = [];
      for (let i = 0; i <= 36; i++) { const E = 0.1 * Math.pow(100, i / 36); rs.push([E, mrl.gyroradiusCm(E, B)]); ww.push([E, mrl.csdaRange(E, 'water')]); ll.push([E, mrl.csdaRange(E, 'lung')]); aa.push([E, mrl.csdaRange(E, 'air')]); }
      chart.set({ x: { label: 'Kinetic energy', name: 'energy', unit: 'MeV', min: 0.1, max: 10, log: true }, y: { label: 'Distance', unit: 'cm', min: 0.01, max: 20000, log: true },
        series: [{ name: 'Radius of the circle at ' + B + ' T', color: '--s1', pts: B === 0 ? [] : rs, width: 2.5 }, { name: 'Range in water', color: '--s2', pts: ww }, { name: 'Range in lung', color: '--s3', pts: ll, dash: [6, 3] }, { name: 'Range in air', color: '--s4', pts: aa, dash: [2, 3] }],
        marks: [{ x: Math.min(10, Math.max(0.1, T)), label: 'chosen' }], legendAlways: true, label: 'Gyroradius and electron ranges against kinetic energy' });
      BL.clear(tbl);
      const rows = FIELDS.map(Bf => { const w = mrl.spiral(T, Bf, 'water'), l = mrl.spiral(T, Bf, 'lung'), a = mrl.spiral(T, Bf, 'air'); return [fmt.sig(Bf, 3) + ' T', fmt.fix(mrl.gyroradiusMm(T, Bf), 2), fmt.sig(w.loops, 2), fmt.sig(l.loops, 2), fmt.sig(a.loops, 2)]; });
      tbl.appendChild(table(['Field', 'Radius (mm)', 'Turns in water', 'Turns in lung', 'Turns in air'], rows, [0, 1, 1, 1, 1]));
    }
    RAIL('Electron and field', U().slider({ id: 'mrl-T', label: 'Kinetic energy', unit: 'MeV', min: 0.1, max: 20, step: 0.1, log: true, value: st.T, decimals: 2, onChange: v => { st.T = v; update(); } }),
      SEG('mrl-B', [0, -1.5].concat(FIELDS).map(f => [f, f + ' T']), st.B, v => { st.B = +v; S2.step('mrl-radius', 0); update(); }, 'Field strength'),
      SEG('mrl-medium', medOpts, st.medium, v => { st.medium = v; update(); }, 'Medium'),
      h('p', { class: 'ui-hint', text: 'A 1 MeV electron at 1.5 T has a radius of about 3.2 mm. Check it by hand, then change the field.' }), pr.el);
    update();
    return () => {};
  }
  // the orbit on the stage kit: the mean path (cm), the ideal circle, the field marker and a scale bar
  function drawOrbit(c, s, sp, st) {
    const pts = sp.pts;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const q of pts) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
    const r = mrl.gyroradiusCm(st.T, st.B), pad = 0.12 * Math.max(x1 - x0, y1 - y0, 1e-3);
    x0 = Math.min(x0, 0) - pad; y0 = Math.min(y0, 0) - pad; x1 += pad; y1 += pad;
    const w0 = s.world();
    if (Math.abs(w0.x0 - x0) + Math.abs(w0.x1 - x1) + Math.abs(w0.y0 - y0) + Math.abs(w0.y1 - y1) > 1e-9) { s.setWorld({ x0: x0, x1: x1, y0: y0, y1: y1 }); return; }
    const ink = BL.css('--screen-ink'), dim = BL.css('--screen-dim'), O = s.toScreen(0, 0);
    c.save(); c.strokeStyle = BL.css('--screen-line'); c.lineWidth = 1; c.beginPath(); c.moveTo(O[0], 8); c.lineTo(O[0], s.h - 8); c.moveTo(8, O[1]); c.lineTo(s.w - 8, O[1]); c.stroke();
    if (isFinite(r)) { const C = s.toScreen(0, Math.sign(st.B) * r); c.setLineDash([4, 4]); c.strokeStyle = dim; c.beginPath(); c.arc(C[0], C[1], s.len(r), 0, TWO_PI); c.stroke(); c.setLineDash([]); }
    c.lineJoin = 'round'; c.lineCap = 'round'; c.beginPath();
    pts.forEach((q, i) => { const P2 = s.toScreen(q[0], q[1]); if (i === 0) c.moveTo(P2[0], P2[1]); else c.lineTo(P2[0], P2[1]); });
    c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.22; c.strokeStyle = BL.css('--ss1'); c.lineWidth = 9; c.stroke(); c.globalAlpha = 0.35; c.lineWidth = 4.5; c.stroke(); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    c.strokeStyle = BL.css('--ss1'); c.lineWidth = 2; c.stroke();
    c.fillStyle = ink; c.beginPath(); c.arc(O[0], O[1], 4, 0, TWO_PI); c.fill();
    c.restore();
    s.arrow(O[0], O[1], O[0] + 34, O[1], { color: ink, width: 1.5 });
    s.text('start, heading right', O[0] + 10, O[1] + 18, { size: 12 });
    s.text(st.B === 0 ? 'Analytic path: no magnetic deflection' : sp.vacuum ? 'Vacuum: a full circle of radius ' + fmt.sig(r * 10, 3) + ' mm' : st.medium.charAt(0).toUpperCase() + st.medium.slice(1) + ': the electron stops after ' + fmt.sig(sp.loops, 2) + ' turns', 12, 20, { size: 12 });
    const fx0 = s.w - 28, fy0 = 50; c.save(); c.strokeStyle = ink; c.fillStyle = ink; c.lineWidth = 1.5; c.beginPath(); c.arc(fx0, fy0, 9, 0, TWO_PI); c.stroke(); c.beginPath(); if (st.B < 0) { c.arc(fx0, fy0, 2.5, 0, TWO_PI); c.fill(); } else if (st.B > 0) { c.moveTo(fx0 - 5, fy0 - 5); c.lineTo(fx0 + 5, fy0 + 5); c.moveTo(fx0 - 5, fy0 + 5); c.lineTo(fx0 + 5, fy0 - 5); c.stroke(); } c.restore();
    s.text(st.B === 0 ? 'B = 0: straight path' : st.B < 0 ? 'B out of the page' : 'B into the page', fx0 - 14, fy0 + 4, { size: 12, align: 'right' });
    s.scaleBar({ unit: 'cm' });
  }

  // ---------- 2. the electron return effect ----------
  const PUB_ERE = [
    ['Dose rise at tissue-air boundaries: about 40%', 'a second-hand summary of the Raaijmakers group papers of 2005 and 2008', 'abstract', ['raaijmakers2005', 'raaijmakers2008']],
    ['Dose rise at the exit point of a single beam on a highly oblique surface: up to 56%', 'quoted in the introduction of Xia 2020, citing Raaijmakers 2007; field strength not named', 'full', ['xia2020']],
    ['Electron-type practical range at the beam exit: 1.2 ± 0.1 cm', '7 MV beam without a flattening filter, 1.5 T', 'abstract', ['woodings2018']],
    ['Skin dose (maximum and 1 cm³) in clinical plans higher, mostly by 10% to 35%; dose at air-cavity walls changing by up to 15%', 'plans recalculated at 1.5 T', 'abstract', ['chen2016']],
    ['Head and neck, nine-field plans: skin maximum +5.4 ± 2.3 Gy on recalculation, +1.7 ± 1.4 Gy after re-optimisation', 'ten patients, 1.5 T; prescription not extracted', 'full', ['xia2020']],
    ['Opposed beams compensate the effect at interfaces perpendicular to the beams', 'qualitative statement, citing Raaijmakers 2005 and 2007', 'full', ['xia2020']],
  ];
  function pubTable(rows) {
    return table(['Published value', 'Conditions and source', 'How it was read'], rows.map(r => [r[0], h('span', null, r[1], cite(...r[3])), r[2] === 'full' ? FULL() : ABST()]));
  }
  // one standard error, as a band about a percentage ratio of the run
  const bandOf = (x, q) => { const e = isFinite(q.rel) ? 100 * q.v * q.rel : 0; return [x, 100 * q.v - e, 100 * q.v + e]; };
  function buildERE(box) {
    const st = mrl.state, ctl = h('div', { class: 'row' }), out = h('div', { class: 'stack', id: 'mrl-ere-out' }), benchBox = h('div'), chartBox = h('div'), chart = track(new BL.Chart(chartBox, { aspect: 0.5, maxH: 330 }));
    let bc = null;
    const geometry = setupStage(() => ereScene({ B: st.ereMode === 'field' ? 1.5 : st.ereMode === 'lung' ? st.lungB : st.ereMode === 'opposed' ? st.opB : st.ereB, gap: st.gap, gapMat: st.ereMode === 'lung' ? 'lung' : 'air' }));
    const setBench = () => { const sc = ereScene({ B: st.ereMode === 'field' ? 1.5 : (st.ereMode === 'lung' ? st.lungB : st.ereMode === 'opposed' ? st.opB : st.ereB), gap: st.gap, gapMat: st.ereMode === 'lung' ? 'lung' : 'air' }); if (bc) bc.reload(sc); geometry.redraw(); return sc; };
    box.appendChild(CARD(H3('Water, a gap, water'), P('A 12 cm slab of water, a gap of air (or lung), and more water, in a 6 MV beam from a point source 100 cm away. The field, in tesla, is uniform and points into the slice for positive B (x right, y down), at right angles to the beam. Electrons leave the slab into the gap, circle in the field and come back. The Monte Carlo reads the dose at the exit face and the re-entry face as a share of the dose in the build-up maximum on the axis.', 'small muted')));
    RAIL('Experiment and run', ctl);
    const modeSeg = SEG('mrl-ere-mode', [['field', 'Against field strength'], ['cavity', 'Against cavity size'], ['lung', 'Lung'], ['opposed', 'Opposed beams']], st.ereMode, v => { st.ereMode = v; saveState(); drawCtl(); resetOut(); setBench(); });
    function resetOut() { if (jobTok && jobTok.owner === 'mrl-ere') { jobTok.cancel(); jobTok = null; } const btn = BL.$('mrl-ere-run'); if (btn) btn.disabled = false; BL.clear(out); out.appendChild(P('Press “Run the Monte Carlo”. The runs go one after another; the numbers and the chart fill in as each finishes.', 'small muted')); chart.set({ x: { label: '', min: 0, max: 1 }, series: [], empty: 'No runs yet.' }); }
    let panel = null;
    function drawCtl() {
      BL.clear(ctl);
      ctl.appendChild(BL.field('Experiment', modeSeg));
      for (const b of modeSeg.children) b.setAttribute('aria-pressed', String(b.dataset.v === st.ereMode));
      if (st.ereMode === 'field') ctl.appendChild(numField('mrl-ere-gap', 'Gap of air', 'cm', st.gap, 0.5, 0.2, 10, v => { st.gap = v; saveState(); resetOut(); setBench(); }));
      else {
        const key = st.ereMode === 'cavity' ? 'ereB' : st.ereMode === 'lung' ? 'lungB' : 'opB';
        ctl.appendChild(BL.field('Field', SEG('mrl-ere-b', [-1.5].concat(FIELDS).map(f => [f, f + ' T']), st[key], v => { st[key] = +v; saveState(); resetOut(); setBench(); })));
        if (st.ereMode === 'opposed') ctl.appendChild(numField('mrl-ere-gap', 'Gap of air', 'cm', st.gap, 0.5, 0.5, 10, v => { st.gap = v; saveState(); resetOut(); setBench(); }));
      }
      panel = runPanel('mrl-ere', st, jobsFor, { partial: render, done: render });
      ctl.appendChild(panel.el);
    }
    let cur = null;
    function jobsFor() {
      const mode = st.ereMode, jobs = [], mk = (label, o, kind) => jobs.push({ label: label, scene: (kind === 'opp' ? opposedScene : ereScene)(o), analyse: W => Object.assign(analyseERE(W), { o: o, label: label }) });
      if (mode === 'field') for (const B of [0, 0.35, 0.5, 1, 1.5, 3]) mk(B + ' T', { B: B, gap: st.gap });
      else if (mode === 'cavity') for (const g of [0.3, 1, 2.5, 5, 10]) for (const B of [0, st.ereB]) mk(g + ' cm gap, ' + B + ' T', { B: B, gap: g });
      else if (mode === 'lung') for (const g of [1, 3, 8]) for (const B of [0, st.lungB]) mk(g + ' cm lung, ' + B + ' T', { B: B, gap: g, gapMat: 'lung' });
      else for (const o of [{ B: 0, kind: 'one' }, { B: st.opB, kind: 'one' }, { B: 0, kind: 'opp' }, { B: st.opB, kind: 'opp' }]) mk((o.kind === 'opp' ? 'two opposed beams, ' : 'one beam, ') + o.B + ' T', { B: o.B, gap: st.gap, slab: 8 }, o.kind);
      return jobs;
    }
    const prE = S2.predict({ id: 'mrl-predict-ere', prompt: 'Predict by what factor the dose at the exit face of the slab rises at 1.5 T compared with no field (5 cm air gap, 6 MV).', unit: '×', tolerance: 0.15, relative: true });
    function render(res) {
      cur = res; BL.clear(out);
      if (st.ereMode === 'field' && res.length >= 5 && res[0].o.B === 0) {
        const r15 = res.find(r => r.o.B === 1.5);
        if (r15 && r15.exit.d > 0 && res[0].exit.d > 0) {
          const rise = r15.exit.d / res[0].exit.d, unc = Math.hypot(r15.exit.rel, res[0].exit.rel);
          prE.reveal(rise);
          if (rise >= 1.1) S2.step('mrl-return', 1);
          if (rise >= 1.1) S2.done('mrl-return', { stars: S2.stars([true, rise >= 1.4, unc < 0.03]), value: rise, unit: '× at the exit face', note: '± ' + fmt.fix(100 * unc, 1) + '%' });
        }
      }
      if (!res.length) { resetOut(); return; }
      const mode = st.ereMode;
      if (mode === 'field') {
        const r0 = res[0];
        const rows = res.map(r => [r.o.B + ' T', pct(r.exitPct), fx(ratio(r.exit, r0.exit), 2), pct(r.rePct), fx(ratio(r.reentry, r0.reentry), 2)]);
        out.appendChild(table(['Field', 'Exit face, % of maximum', 'Exit face, ratio to 0 T', 'Re-entry face, % of maximum', 'Re-entry face, ratio to 0 T'], rows, [0, 1, 1, 1, 1]));
        chart.set({ x: { label: 'field, T', name: 'field', unit: 'T', min: 0, max: 3 }, y: { label: 'dose at the face, % of the maximum', unit: '%', min: 0 },
          series: [{ name: 'Exit face', color: '--s1', pts: res.map(r => [r.o.B, 100 * r.exitPct.v]), band: res.map(r => bandOf(r.o.B, r.exitPct)), markers: true, width: 2.5 }, { name: 'Re-entry face', color: '--s2', pts: res.map(r => [r.o.B, 100 * r.rePct.v]), band: res.map(r => bandOf(r.o.B, r.rePct)), markers: 'square', dash: [5, 3] }], legendAlways: true, label: 'Face doses against field' });
        out.appendChild(P('The dose at the exit face climbs steeply between 0 and 0.35 T, is highest at about 0.5 to 1 T and is lower again at 3 T (the numbers are in the table): the fall at the strongest field is probably because the circles are then only a millimetre or two across, so the electrons that return land mostly closer to the surface than the 2 mm band that is read, and the dose they leave in the band is smaller (this page does not separate the causes). The dose at the far face falls with any field, because the electrons that would have carried on into the second slab are turned back to the first. One standard uncertainty is shown; the quadrature sum of the two regions is a little too large, because the two share histories.', 'small muted'));
      } else if (mode === 'cavity' || mode === 'lung') {
        const sizes = mode === 'cavity' ? [0.3, 1, 2.5, 5, 10] : [1, 3, 8], have = Math.floor(res.length / 2), pts = (key, B0) => res.filter((r, i) => (i % 2 === (B0 ? 0 : 1))).map(r => [r.o.gap, 100 * r[key].v]), bands = (key, B0) => res.filter((r, i) => (i % 2 === (B0 ? 0 : 1))).map(r => bandOf(r.o.gap, r[key]));
        const rows = [];
        for (let i = 0; i < have; i++) { const a = res[2 * i], b = res[2 * i + 1]; rows.push([sizes[i] + ' cm', pct(a.exitPct), pct(b.exitPct), fx(ratio(b.exit, a.exit), 2), pct(a.rePct), pct(b.rePct)]); }
        const B = mode === 'cavity' ? st.ereB : st.lungB;
        out.appendChild(table([(mode === 'lung' ? 'Lung' : 'Air') + ' thickness', 'Exit, 0 T, %', 'Exit, ' + B + ' T, %', 'Exit ratio', 'Re-entry, 0 T, %', 'Re-entry, ' + B + ' T, %'], rows, [0, 1, 1, 1, 1, 1]));
        chart.set({ x: { label: (mode === 'lung' ? 'lung' : 'air') + ' thickness, cm', name: 'thickness', unit: 'cm', min: 0.1, max: 12, log: true }, y: { label: 'dose at the face, % of the maximum', unit: '%', min: 0 },
          series: [{ name: 'Exit face, ' + B + ' T', color: '--s1', pts: pts('exitPct', false), band: bands('exitPct', false), markers: true, width: 2.5 }, { name: 'Exit face, 0 T', color: '--s1', pts: pts('exitPct', true), dash: [5, 3] }, { name: 'Re-entry face, ' + B + ' T', color: '--s2', pts: pts('rePct', false), band: bands('rePct', false), markers: 'square', width: 2.5 }, { name: 'Re-entry face, 0 T', color: '--s2', pts: pts('rePct', true), dash: [5, 3] }], legendAlways: true, label: 'Face doses against cavity size' });
        out.appendChild(P(mode === 'cavity' ? 'A gap thinner than the circles gives the electrons nowhere to turn: in this run a 1 mm gap at 1.5 T made little difference, a 3 mm gap already gave most of the rise at the exit face, and by about 1 cm the effect no longer grew much (see the table for the numbers and their uncertainties).' : 'Lung is a quarter of the density of water, so an electron travels four times as far in it. The returning electrons are fewer than from air, because some of them are stopped in the lung, and the effect needs a thicker layer before it saturates.', 'small muted'));
      } else {
        const [s0, sB, o0, oB] = res.concat([null, null, null, null]).slice(0, 4);
        const rowsA = [];
        if (s0 && sB) { rowsA.push(['One beam: exit face', pct(sB.exitPct), fx(ratio(sB.exit, s0.exit), 2)]); rowsA.push(['One beam: re-entry face', pct(sB.rePct), fx(ratio(sB.reentry, s0.reentry), 2)]); }
        if (o0 && oB) { rowsA.push(['Two opposed beams: left face of the gap', pct(oB.exitPct), fx(ratio(oB.exit, o0.exit), 2)]); rowsA.push(['Two opposed beams: right face of the gap', pct(oB.rePct), fx(ratio(oB.reentry, o0.reentry), 2)]); }
        out.appendChild(table(['Position', 'Dose with the field, % of the 0 T maximum zone', 'Ratio to the same face at 0 T'], rowsA, [0, 1, 1]));
        out.appendChild(P('With one beam the exit face gains and the re-entry face loses. A second beam from the other side swaps the two, so each face receives one half-weight beam that has gained and one that has lost: the net change is much smaller. The ratios in the last column are the test. (Each face here is read in the dose of the beams on the same bench at 0 T; the maximum zone of the opposed set-up includes both beams.)', 'small muted'));
        chart.set({ x: { label: '', min: 0, max: 1 }, series: [], empty: 'The table is the result.' });
      }
      out.appendChild(P('Histories: ' + fmt.count(res[res.length - 1].n) + ' per run. Uncertainties are one standard error from batches of 500 histories.', 'small dim'));
    }
    if (prE.el) box.appendChild(CARD(H3('Predict before you run'), prE.el));
    box.appendChild(PAIR(HALF(H3('Result'), out), HALF(H3('Chart'), chartBox)));
    box.appendChild(CARD(H3('How big is it? Published values'), pubTable(PUB_ERE),
      P('Our slice is a different geometry from a patient: the beam crosses the gap at right angles, there is no oblique incidence, and the engine\'s point source is a strip. The size of the rise at the exit face is therefore comparable with the published range of tens of percent, not a prediction of it. The pattern, a large rise at the exit face at fields of about 0.5 T and above, a smaller one at 0.35 T, and a drop at the far face, is what the published studies describe.', 'small muted')));
    box.appendChild(h('div', { id: 'mrl-ere-bench' }, benchBox));
    drawCtl(); resetOut();
    bc = benchCard('On the bench: the electrons turning round', 'The bench below is the same slab and gap. Press Run on the bench and watch the electron tracks (cyan) curve back to the exit face in the gap. Without a field they leave in a straight line.', setBench());
    benchBox.appendChild(bc.el);
    cleanup.push(() => bc.off());
  }

  // ---------- 3. dose kernel and profiles ----------
  const PUB_PROF = [
    ['Shift of the crossline profile: 1 mm for a 1 × 1 cm² field at 15 mm depth, up to 1.7 mm for 10 × 10 cm² at 150 mm', 'direction perpendicular to both beam and field', 'full', ['roberts2021']],
    ['Shift of the 50% isodose line: about 1 mm; penumbra wider by about 1 mm', '6 MV prototype, 1.5 T', 'abstract', ['raaymakers2004']],
    ['Average profile shift +0.24 cm', 'fields 1 × 1 to 57 × 22 cm²; definition not reconciled with the 1 to 1.7 mm above', 'abstract', ['woodings2018']],
    ['Depth of dose maximum reduced by about 5 mm', '6 MV prototype, 1.5 T', 'abstract', ['raaymakers2004']],
    ['Depth of dose maximum 1.3 cm; dose at 10 cm depth 70.1% of the maximum', '10 × 10 cm², 7 MV beam at 1.5 T', 'full', ['woodings2021']],
    ['%dd(10)x falls by 1.89% at 1.5 T (2.4% in a second Monte Carlo study); TPR20,10 changes by less than 0.4%', 'beam from a 1.5 T MR-linac model', 'full', ['depooter2021']],
    ['TPR20,10 0.705 ± 0.001 at 1.5 T, 0.703 at 0 T', '7 MV beam', 'full', ['powers2022']],
    ['Penumbra: the two sides can differ by 1 mm', '10 × 10 cm² field', 'full', ['roberts2021']],
  ];
  function combineChunks(list) {
    const n = list.length, mean = k => list.reduce((s, r) => s + r[k], 0) / n, se = k => { const m = mean(k); return Math.sqrt(list.reduce((s, r) => s + (r[k] - m) * (r[k] - m), 0) / Math.max(1, n - 1) / n); };
    const avg = key => list[0][key].map((p, i) => [p[0], list.reduce((s, r) => s + r[key][i][1], 0) / n]);
    const o = { depth: avg('depth'), prof: avg('prof'), n: list.reduce((s, r) => s + r.n, 0), chunks: n };
    for (const k of ['dmax', 'd90', 'dd10', 'dd5', 'centre', 'width', 'penL', 'penR']) { o[k] = mean(k); o[k + 'Se'] = se(k); }
    return o;
  }
  mrl.combineChunks = combineChunks;
  function buildProfile(box) {
    const st = mrl.state, ctl = h('div', { class: 'row' }), out = h('div', { class: 'stack', id: 'mrl-prof-out' }), dBox = h('div'), pBox = h('div'), cBox = h('div'), kOut = h('div', { class: 'stack' });
    const dChart = track(new BL.Chart(dBox, { aspect: 0.5, maxH: 300 })), pChart = track(new BL.Chart(pBox, { aspect: 0.5, maxH: 300 })), kChart = track(new BL.Chart(cBox, { aspect: 0.5, maxH: 300 }));
    const mapA = h('canvas', { id: 'mrl-map-0', role: 'img', 'aria-label': 'Dose map of a pencil beam, no field' }), mapB = h('canvas', { id: 'mrl-map-b', role: 'img', 'aria-label': 'Dose map of a pencil beam, with the field' });
    st.profB = st.profB || 1.5; st.profSpec = st.profSpec || 'mv6';
    const geometry = setupStage(() => profileScene({ B: st.profB, spec: st.profSpec }));
    box.appendChild(CARD(H3('A strip beam in water, with and without the field'), P('A 5 cm strip from a point source at 100 cm, as on the bench experiment “A photon beam in a magnetic field”. Two runs, 0 T and the field you choose, each in four groups of histories so that the scatter between groups gives the uncertainty. The depth dose is read on the axis, the profile at 10 cm depth.', 'small muted')));
    RAIL('Strip-beam runs', ctl);
    ctl.appendChild(BL.field('Field', SEG('mrl-prof-b', [[-1.5, '-1.5 T (out of slice)'], [0.35, '0.35 T'], [1.5, '1.5 T (into slice)'], [3, '3 T']], st.profB, v => { st.profB = +v; saveState(); invalidate(); })));
    ctl.appendChild(BL.field('Beam', SEG('mrl-prof-spec', [['mv6', '6 MV'], ['fff6', '6 MV, no flattening filter']], st.profSpec, v => { st.profSpec = v; saveState(); invalidate(); })));
    function invalidate() { geometry.redraw(); if (jobTok && jobTok.owner === 'mrl-prof') { jobTok.cancel(); jobTok = null; } for (const ch of [dChart, pChart]) ch.set({ series: [], empty: 'Settings changed. Run again.' }); BL.clear(out); out.appendChild(P('Settings changed. Previous results cleared; run again for the current beam and signed field.', 'small muted')); const btn = BL.$('mrl-prof-run'); if (btn) btn.disabled = false; }
    const jobsFor = () => { const jobs = [], n = nOf(st) / 4; for (const B of [0, st.profB]) for (let k = 0; k < 4; k++) jobs.push({ label: (B || 'no') + ' T, group ' + (k + 1), scene: profileScene({ B: B, spec: st.profSpec }), n: n, analyse: W => Object.assign(analyseProfile(W), { B: B }) }); return jobs; };
    const panel = runPanel('mrl-prof', st, jobsFor, { partial: () => {}, done: render });
    ctl.appendChild(panel.el);
    box.appendChild(PAIR(HALF(H3('Depth dose on the axis'), dBox), HALF(H3('Profile at 10 cm depth'), pBox)));
    box.appendChild(CARD(H3('Numbers from the runs'), out));
    function render(res) {
      const a = combineChunks(res.filter(r => r.B === 0)), b = combineChunks(res.filter(r => r.B !== 0)), M = BL.metrics;
      const norm = (pts, v) => pts.map(p => [p[0], 100 * p[1] / v]);
      const pk = M.peak(a.depth).v, pkB = M.peak(b.depth).v, cvA = M.field(a.prof), cvB = M.field(b.prof);
      dChart.set({ x: { label: 'depth, cm', name: 'depth', unit: 'cm', min: 0, max: 20 }, y: { label: '% of each maximum', unit: '%', min: 0 }, series: [{ name: '0 T', color: '--s1', pts: norm(a.depth, pk), width: 2.2 }, { name: st.profB + ' T', color: '--s2', pts: norm(b.depth, pkB), width: 2.2 }], legendAlways: true, label: 'Depth dose with and without the field' });
      const cvA0 = cvA ? cvA.central : 1, cvB0 = cvB ? cvB.central : 1;
      pChart.set({ x: { label: 'position across the beam, cm', name: 'position', unit: 'cm', min: 0, max: 16 }, y: { label: '% of the central value', unit: '%', min: 0 }, series: [{ name: '0 T', color: '--s1', pts: norm(a.prof, cvA0), width: 2.2 }, { name: st.profB + ' T', color: '--s2', pts: norm(b.prof, cvB0), width: 2.2 }], legendAlways: true, label: 'Profile at 10 cm depth with and without the field' });
      const sh = { v: (b.centre - a.centre) * 10, se: Math.hypot(a.centreSe, b.centreSe) * 10 }, dm = { v: (b.dmax - a.dmax) * 10, se: Math.hypot(a.dmaxSe, b.dmaxSe) * 10 };
      const f1 = (v, s, d) => fmt.fix(v, d === undefined ? 1 : d) + ' ± ' + fmt.fix(s, d === undefined ? 1 : d);
      const rows = [
        ['Build-up: depth of the 90% dose, cm', f1(a.d90, a.d90Se, 2), f1(b.d90, b.d90Se, 2), f1((b.d90 - a.d90) * 10, Math.hypot(a.d90Se, b.d90Se) * 10) + ' mm'],
        ['Depth of the broad maximum, cm (flat top: noisy)', f1(a.dmax, a.dmaxSe, 2), f1(b.dmax, b.dmaxSe, 2), f1(dm.v, dm.se) + ' mm'],
        ['Dose at 10 cm, % of the maximum zone (1.0 to 2.2 cm)', f1(a.dd10, a.dd10Se), f1(b.dd10, b.dd10Se), f1(b.dd10 - a.dd10, Math.hypot(a.dd10Se, b.dd10Se)) + ' points'],
        ['Centre of the profile, cm', f1(a.centre, a.centreSe, 3), f1(b.centre, b.centreSe, 3), f1(sh.v, sh.se) + ' mm (shift)'],
        ['Width at half height, cm', f1(a.width, a.widthSe, 2), f1(b.width, b.widthSe, 2), f1((b.width - a.width) * 10, Math.hypot(a.widthSe, b.widthSe) * 10) + ' mm'],
        ['Penumbra 80 to 20%, left (low y), mm', f1(a.penL * 10, a.penLSe * 10), f1(b.penL * 10, b.penLSe * 10), f1((b.penL - a.penL) * 10, Math.hypot(a.penLSe, b.penLSe) * 10) + ' mm'],
        ['Penumbra 80 to 20%, right (high y), mm', f1(a.penR * 10, a.penRSe * 10), f1(b.penR * 10, b.penRSe * 10), f1((b.penR - a.penR) * 10, Math.hypot(a.penRSe, b.penRSe) * 10) + ' mm'],
      ];
      BL.clear(out);
      out.appendChild(table(['Quantity', '0 T', st.profB + ' T', 'Change'], rows, [0, 1, 1, 1]));
      out.appendChild(P('Histories: ' + fmt.count(a.n) + ' at 0 T and ' + fmt.count(b.n) + ' with the field, each in ' + a.chunks + ' groups; the ± is the standard error of the mean of the groups. With positive field into the bench, an electron initially moving right curves towards increasing y; reversing the field reverses that bend. The profile uses the engine y coordinate; the “left” and “right” penumbrae are the two ends of the profile (low and high y). The 2D engine gives the shift in the plane at right angles to the field.', 'small muted'));
      out.appendChild(P('Compare the shift and the shortened build-up with the published values below. The depth of the maximum, and the fall in dose at 10 cm, depend on the spectrum: this program\'s 6 MV spectrum is not the 7 MV beam of the published machine, so agreement in size is what to look for.', 'small muted'));
    }
    box.appendChild(CARD(H3('Published values for a 1.5 T beam'), pubTable(PUB_PROF)));
    // the model the rest of the program uses for this machine
    const mdl = BL.beams && BL.beams.get('x7mrl');
    const mrows = [];
    if (mdl) {
      let q = ''; try { q = mdl.quality ? 'TPR20,10 ' + fmt.fix(mdl.quality.tpr2010, 3) + ', %dd(10)x ' + fmt.fix(mdl.quality.dd10x, 1) : ''; } catch (e) { q = ''; }
      let dm = NaN, d10 = NaN; try { dm = mdl.dmax(10); d10 = mdl.pdd(10, 10, mdl.ssd0); } catch (e) { /* not available */ }
      mrows.push([mdl.name + (mdl.machine ? ', ' + mdl.machine : ''), 'Depth of maximum ' + fmt.fix(dm, 2) + ' cm (10 × 10 cm²); dose at 10 cm ' + fmt.fix(d10, 1) + '%; ' + q, 'Powers 2022: TPR20,10 0.705 (0.704 in Snyder 2020); Woodings 2021: maximum at 1.3 cm (1.30 cm in Graves 2019), 70.1% at 10 cm']);
    }
    box.appendChild(CARD(H3('The program\'s beam model for the generic 1.5 T MR-linac'), mdl ? table(['Model', 'What it gives, read at run time', 'Published, full text'], mrows) : P('The beam model for this machine is not loaded.', 'small muted'),
      P('The beam model gives symmetric profiles through the interface: it does not carry the sideways shift and the lopsided penumbra of the field. These are what the Monte Carlo above shows.', 'small muted')));
    // kernel
    box.appendChild(CARD(H3('The dose kernel: where the dose from one narrow beam goes'), P('A pencil beam 3 mm wide enters water from the left. Without a field the dose spreads equally up and down the screen. With the field the electrons set moving by the photons are turned the same way, so the dose around the beam is skewed: the centre of the dose drifts to one side as the depth increases. This is the tilted, asymmetric point-spread of dose that a treatment planning system for an MR-linac has to model.', 'small muted')));
    st.kn = st.kn || 1.5;
    const kctl = h('div', { class: 'row' });
    kctl.appendChild(BL.field('Field', SEG('mrl-ker-b', [[0.35, '0.35 T'], [1.5, '1.5 T'], [3, '3 T']], st.kn, v => { st.kn = +v; saveState(); })));
    const kjobs = () => [0, st.kn].map(B => ({ label: (B || 'no') + ' T', scene: kernelScene({ B: B }), analyse: W => Object.assign(analyseKernel(W), { B: B }) }));
    const kpanel = runPanel('mrl-ker', st, kjobs, { partial: () => {}, done: renderKernel });
    kctl.appendChild(kpanel.el);
    RAIL('Pencil-beam kernel', kctl); box.appendChild(CARD(H3('Dose maps and the centre of the dose'), h('div', { class: 'row' }, h('div', { class: 'stack grow' }, h('span', { class: 'legend', text: 'No field' }), mapA), h('div', { class: 'stack grow' }, h('span', { class: 'legend', text: 'With the field' }), mapB)), kOut, cBox));
    function renderKernel(res) {
      const a = res.find(r => r.B === 0), b = res.find(r => r.B !== 0);
      drawMap(mapA, a, Math.max(...a.map)); drawMap(mapB, b, Math.max(...a.map));
      const cs = r => r.cent.filter(p => isFinite(p[1]) && p[2] > 0.03 * Math.max(...r.cent.map(q => q[2])));
      const at = (r, d) => { const p = r.cent[Math.round(d / r.hh - 0.5)]; return p ? p[1] : NaN; };
      kChart.set({ x: { label: 'depth, cm', name: 'depth', unit: 'cm', min: 0, max: 16 }, y: { label: 'centre of the dose across the beam, mm', unit: 'mm' }, series: [{ name: '0 T', color: '--s1', pts: cs(a).map(p => [p[0], 10 * p[1]]) }, { name: st.kn + ' T', color: '--s2', pts: cs(b).map(p => [p[0], 10 * p[1]]), width: 2.4 }], legendAlways: true, label: 'Centre of the dose against depth' });
      BL.clear(kOut);
      kOut.appendChild(h('div', { class: 'readouts' }, BL.readout('Centre at 2 cm, 0 T', fmt.fix(10 * at(a, 2), 2), 'mm'), BL.readout('Centre at 2 cm, ' + st.kn + ' T', fmt.fix(10 * at(b, 2), 2), 'mm'), BL.readout('Centre at 6 cm, 0 T', fmt.fix(10 * at(a, 6), 2), 'mm'), BL.readout('Centre at 6 cm, ' + st.kn + ' T', fmt.fix(10 * at(b, 6), 2), 'mm')));
      kOut.appendChild(P('Histories: ' + fmt.count(a.n) + ' per run. The centre is the dose-weighted mean position across the beam in each column of cells (0.1 cm wide), shown where the column holds at least 3% of the largest column dose; it is noisy at the deepest columns.', 'small dim'));
    }
    return () => {};
  }
  function drawMap(cv, r, vmax) {
    cv.__d = { r: r, vmax: vmax };
    if (!cv.__stg) {
      cv.__stg = U().stage(cv, { world: { x0: 0, x1: r.nx * r.hh, y0: 0, y1: r.ny * r.hh }, zoom: false, aspect: 0.75, minH: 180, maxH: 320, pad: { l: 6, r: 6, t: 6, b: 20 }, draw: (c, s) => {
        const d = cv.__d, sq = new Float32Array(d.r.map.length), vm = d.vmax || 1;
        for (let i = 0; i < sq.length; i++) sq[i] = Math.sqrt(Math.max(0, d.r.map[i]) / vm);
        s.image({ nx: d.r.nx, ny: d.r.ny, x0: d.r.hh / 2, y0: d.r.hh / 2, dx: d.r.hh, dy: d.r.hh, v: sq }, U().colormap('dose'), { min: 0, max: 1, alpha: t => Math.min(1, 0.15 + 3 * t) });
        s.text('beam in', 10, 16, { size: 12 }); s.text('depth', s.w - 8, s.h - 6, { size: 11, align: 'right' }); s.scaleBar({ x: 12, y: s.h - 10, maxPx: 70 });
      } });
      cleanup.push(() => { cv.__stg.destroy(); });
    }
    cv.__stg.redraw();
  }

  // the dose along the exit face (last 2 mm of the slab): a row of cells across the bench, positions from the axis
  function faceLine(W, sc) {
    const g = sc.geo, hh = W.h, xs = g.bolus > 0 ? g.S : g.xe, ix = Math.max(0, Math.round(xs / hh) - 2), ix1 = Math.round(xs / hh), out = [], n = W.nPrim || 1;
    for (let iy = 0; iy < W.ny; iy++) { let e = 0, m = 0; for (let k = ix; k < ix1; k++) { const i = iy * W.nx + k, rho = BL.B.MATS[W.mat[i]].rho; e += W.edep[i]; m += rho * hh * hh; } out.push([(iy + 0.5) * hh - g.cy, m ? e / m * PGY / n : NaN]); }
    return out;
  }
  mrl.faceLine = faceLine;

  // ---------- 4. electron streaming and out-of-field dose ----------
  function buildStreaming(box) {
    const st = mrl.state, out = h('div', { class: 'stack', id: 'mrl-str-out' }), c1 = h('div'), c2 = h('div'), benchBox = h('div');
    const ch1 = track(new BL.Chart(c1, { aspect: 0.5, maxH: 320 })), ch2 = track(new BL.Chart(c2, { aspect: 0.5, maxH: 320 }));
    box.appendChild(CARD(H3('Electrons leaving the patient'),
      P('Electrons that leave the surface of the patient into air are turned by the field and come back to the surface, displaced sideways by up to about two circle radii. Near the beam edge that puts dose outside the field. On this page the exit face of a 12 cm slab faces a wide gap of air. The Monte Carlo reads the dose in the last 2 mm of water beside the field edge, on both sides, and then does it again with a layer of bolus over the surface.', 'small muted'),
      h('div', { class: 'callout warn' }, PH('<b>What this 2D model cannot show.</b> In a real MR-linac the field points along the patient, in the head-to-foot direction, and the electrons that leave the surface in air also travel <i>along</i> the field: they move in helices and can deposit dose many centimetres away along the body, outside the plane of the beam. The engine\'s world is a slice that is uniform along that direction, so the electrons\' motion along the field is invisible. What the slice does show is the circle, seen end on: how far sideways the electrons return and how much dose they put on the surface. The published statement of streaming in air is qualitative: electrons spiral along the field and deposit dose in the head-foot direction (Roberts 2021, full text).', 'small'))));
    box.appendChild(CARD(H3('Published values'), pubTable([
      ['Largest simulated out-of-field skin dose on surfaces perpendicular to the field, in panels 5 cm from the beam edge: 3.77 ± 0.01% of the photon dose maximum in water at 1.5 T, and 3.55 ± 0.01% at 0.35 T', 'Monte Carlo of the spiralling electrons that come from the head of the machine (a 7 MV beam, mostly 10 × 10 cm²)', 'full', ['malkov2019']],
      ['Electrons spiral along the field, mainly at oblique surfaces, and deposit dose in the head-foot direction', 'qualitative statement', 'full', ['roberts2021']]]),
      P('Those out-of-field electrons come from the head of the machine and from the air, and travel along the field lines out of the plane of the beam. This page\'s slab has no head and no third dimension: what it shows is the other part, the electrons that leave the patient\'s own exit surface and return beside the field edge. Do not compare the percentages directly.', 'small muted')));
    const panel = runPanel('mrl-str', st, () => {
      const cfg = [[0, 0], [0.35, 0], [1.5, 0], [3, 0], [1.5, 0.5], [1.5, 1]], jobs = [];
      for (const c of cfg) { const sc = ereScene({ B: c[0], gap: 10, bolus: c[1] }); jobs.push({ label: c[0] + ' T, bolus ' + c[1] + ' cm', scene: sc, analyse: W => Object.assign(analyseERE(W), { B: c[0], bolus: c[1], face: faceLine(W, sc) }) }); }
      return jobs;
    }, { partial: () => {}, done: render });
    RAIL('Runs', panel.el);
    box.appendChild(PAIR(HALF(H3('Dose along the exit face, outside the field'), c1), HALF(H3('The same, with bolus'), c2)));
    box.appendChild(CARD(H3('Numbers from the runs'), out));
    box.appendChild(CARD(H3('Why bolus helps'), PH('Bolus is a layer of tissue-equivalent material on the skin. The returning electrons deposit their dose in the first millimetres of whatever surface they meet. With bolus on, that surface is the bolus, not the skin, and the skin lies a centimetre or so inside, in dose that is close to the ordinary dose at that depth. The price is that the bolus must lie smoothly on the skin: an air gap under it is a new cavity in which the electrons turn again, which is the reason the published practice is to remove air gaps in solid phantoms (Roberts 2021, full text).')));
    box.appendChild(benchBox);
    const bc = benchCard('On the bench: the circles beside the field edge', 'The same slab with a 10 cm gap of air at 1.5 T. Press Run on the bench and watch the tracks that leave the surface: they curve and return to the exit face displaced sideways. The chart on the left of each run would otherwise be the only evidence.', ereScene({ B: 1.5, gap: 10 }));
    benchBox.appendChild(bc.el);
    cleanup.push(() => bc.off());
    ch1.set({ x: { label: '', min: 0, max: 1 }, series: [], empty: 'Press “Run the Monte Carlo”.' }); ch2.set({ x: { label: '', min: 0, max: 1 }, series: [], empty: 'Press “Run the Monte Carlo”.' });
    function smooth3(p) { return p.map((q, i) => { let s = 0, w = 0; for (let j = i - 1; j <= i + 1; j++) if (p[j] && isFinite(p[j][1])) { const k = j === i ? 2 : 1; s += p[j][1] * k; w += k; } return [q[0], s / w]; }); }
    function render(res) {
      // face lines are computed from the worlds' edep during the run: redo them here from the tallies kept in each result
      const ref = res[0], mx = ref.max.d;
      const lines = res.map(r => ({ r: r, line: smooth3(r.face) }));
      const norm = l => l.map(p => [p[0], 100 * p[1] / (mx * PGY)]);
      const sel = (B, bol) => lines.find(l => l.r.B === B && l.r.bolus === bol);
      const take = l => norm(l.line).filter((p, i) => i % 2 === 0);
      ch1.set({ x: { label: 'across the beam from its axis, cm', name: 'position', unit: 'cm', min: -8, max: 8 }, y: { label: 'dose at the exit face, % of the 0 T maximum zone', unit: '%', min: 0 },
        series: [[0, '--s1', 'No field'], [0.35, '--s3', '0.35 T'], [1.5, '--s2', '1.5 T'], [3, '--s4', '3 T']].map(c => ({ name: c[2], color: c[1], pts: take(sel(c[0], 0)), width: c[0] === 1.5 ? 2.5 : 1.6 })), legendAlways: true, label: 'Dose along the exit face' });
      ch2.set({ x: { label: 'across the beam from its axis, cm', name: 'position', unit: 'cm', min: -8, max: 8 }, y: { label: 'dose in the skin, % of the 0 T maximum zone', unit: '%', min: 0 },
        series: [[0, 0, '--s1', 'No field, no bolus'], [1.5, 0, '--s2', '1.5 T, no bolus'], [1.5, 0.5, '--s3', '1.5 T, 0.5 cm bolus'], [1.5, 1, '--s4', '1.5 T, 1 cm bolus']].map(c => ({ name: c[3], color: c[2], pts: take(sel(c[0], c[1])), width: c[0] === 1.5 && !c[1] ? 2.5 : 1.8, dash: c[1] ? [5, 3] : null })), legendAlways: true, label: 'Dose along the skin with bolus' });
      const rows = res.map(r => { const o = ratio(r.outL, r.max), q = ratio(r.outR, r.max); return [r.B + ' T', r.bolus + ' cm', pct(o, 2), pct(q, 2), pct(r.bolus ? r.skinPct : r.exitPct, 1)]; });
      BL.clear(out);
      out.appendChild(table(['Field', 'Bolus', 'Dose 3 to 6 mm beyond the edge, low-y side, %', '... high-y side, %', 'Dose in the skin inside the field, %'], rows, [0, 0, 1, 1, 1]));
      out.appendChild(P('All as a percentage of the 0 T dose in the maximum zone of the same run. The two sides are not equal with the field on: the electrons are turned one way. Histories: ' + fmt.count(ref.n) + ' per run.', 'small dim'));
    }
    return () => {};
  }

  // ---------- 5. chambers in a field ----------
  const KB_ROWS = [
    ['PTW 30013, axis parallel to the field', '0.985 to 0.998', '0.9957 to 0.9970', 'de Pooter 2021, Tables 5 and 6'],
    ['PTW 30013, axis perpendicular to the field', '0.954 to 0.970', '0.9649 to 0.9830', 'de Pooter 2021, Tables 5 and 6'],
    ['IBA FC65-G, axis parallel to the field', '0.992 to 1.003', '', 'de Pooter 2021, Table 6'],
    ['IBA FC65-G, axis perpendicular to the field', '0.951 to 0.957', '', 'de Pooter 2021, Table 6'],
  ];
  const PUB_CH = [
    ['Reference dosimetry uses the usual k_Q formalism multiplied by a magnetic-field correction k_B,Q; water phantom, sensitive volume fully immersed; solid phantoms and waterproof sleeves are not adequate', '', 'full', ['depooter2021']],
    ['Cylindrical chamber with the axis parallel to the field and perpendicular to the beam, at 10 g/cm² depth, gantry 90 degrees', 'the arrangement of the reference measurements in the commissioning papers', 'full', ['depooter2021', 'roberts2021']],
    ['Air gaps: the response rose by 0.7% to 1.2% when the gap was removed; it varied from 1.1% to 8.5% as an asymmetric gap moved at 1.5 T; above 2.5% for 0.2 mm gaps in a simulation', 'summary of three studies', 'full', ['depooter2021']],
    ['Response of Farmer-type chambers with the axis perpendicular to the field near 1 T: about +7% to +9%', 'to be checked against the original studies', 'full', ['depooter2021']],
    ['Mean correction for a PTW 30013 parallel to the field: 0.993, with a 1% standard deviation across experiments and Monte Carlo', '1.5 T', 'full', ['roberts2021']],
    ['kB used clinically for the same chamber and orientation: 0.994; kQ 0.986', '1.5 T, 10 cm depth', 'full', ['snyder2020']],
    ['Reading correction from one study: 0.967 ± 0.002 (PTW 30013, perpendicular), 0.997 ± 0.001 (parallel); the full k_B,Q is that times the dose change of the beam, 0.995', '', 'abstract', ['vanasselen2018', 'powers2022']],
    ['0.35 T system: field correction 0.9957 used with a PTW 30013 (the review lists that value for the parallel orientation, the paper describes the chamber as perpendicular)', '', 'full', ['khalifa2026', 'depooter2021']],
  ];
  function buildChamber(box) {
    const st = mrl.state, out = h('div', { class: 'stack', id: 'mrl-ch-out' }), outG = h('div', { class: 'stack', id: 'mrl-gap-out' }), calc = h('div', { class: 'stack' });
    st.chB = st.chB || 1.5;
    box.appendChild(CARD(H3('An ionisation chamber in the field'), P('A Farmer-type chamber (graphite wall, air cavity 3.1 mm in radius, aluminium electrode) in water at 5 cm depth in a 6 MV beam. The chamber response is the dose in its cavity divided by the dose to water in two bands of water at the same depth beside it. The ratio of that response with the field to the response without it is 1/k_B: the factor the field adds to the chamber correction. The field points into the slice for positive B (x right, y down), so a chamber with its axis along the field is seen end on (“parallel”); the two “perpendicular” chambers lie in the plane of the screen, across the beam and along it.', 'small muted'),
      h('div', { class: 'callout warn' }, P('Limits. The slice is uniform in the third direction, so a chamber lying in the plane is a strip of air as wide as the bench, not a cylinder of finite length, and the stem, the electrode ends and the real shape are not modelled. Treat the perpendicular results as showing the direction and the order of size of the effect, not as a value of k_B for a real chamber. Small cavities need many histories: the uncertainty of each response is shown.', 'small'))));
    const ctl = h('div', { class: 'row' });
    ctl.appendChild(BL.field('Field', SEG('mrl-ch-b', [[0.35, '0.35 T'], [1.5, '1.5 T'], [3, '3 T']], st.chB, v => { st.chB = +v; saveState(); })));
    const ors = [['par', 'Axis parallel to the field'], ['perpy', 'Axis across the beam'], ['perpx', 'Axis along the beam']];
    const jobsFor = () => { const jobs = []; for (const o of ors) for (const B of [0, st.chB]) jobs.push({ label: o[1] + ', ' + B + ' T', scene: chamberScene({ B: B, orient: o[0] }), analyse: W => Object.assign(analyseChamber(W), { B: B, orient: o[0], name: o[1] }) }); return jobs; };
    const panel = runPanel('mrl-ch', st, jobsFor, { partial: render, done: render });
    ctl.appendChild(panel.el);
    RAIL('Chamber runs', ctl); box.appendChild(CARD(H3('Chamber response in the field'), out));
    function render(res) {
      BL.clear(out);
      const rows = [];
      for (const o of ors) {
        const a = res.find(r => r.orient === o[0] && r.B === 0), b = res.find(r => r.orient === o[0] && r.B !== 0);
        if (!a) continue;
        if (!b) { rows.push([o[1], fx(a.resp, 3), '…', '…', '…']); continue; }
        const rr = ratio({ d: b.resp.v, rel: b.resp.rel }, { d: a.resp.v, rel: a.resp.rel }), kb = { v: 1 / rr.v, rel: rr.rel };
        rows.push([o[1], fx(a.resp, 3), fx(b.resp, 3), fx(rr, 3), fx(kb, 3)]);
      }
      out.appendChild(table(['Chamber', 'Response at 0 T', 'Response with the field', 'Ratio, field to no field', 'k_B = 1 / ratio'], rows, [0, 1, 1, 1, 1]));
      if (res.length) out.appendChild(P('Histories: ' + fmt.count(res[res.length - 1].n) + ' per run. One standard uncertainty from batches; the ratio combines the two in quadrature.', 'small dim'));
    }
    render([]);
    box.appendChild(CARD(H3('Published magnetic-field correction factors, Farmer-type chambers'), table(['Chamber and orientation', 'k_B,Q at 1.5 T', 'k_B,Q at 0.35 T', 'Source (full text)'], KB_ROWS), P('The ranges are the lowest and highest of the values the review tabulates from separate studies; the spread between studies is itself a measure of the uncertainty. The review gives no single averaged factor. Chamber-to-chamber spread within one type was 0.13% to 0.19%.', 'small muted'), pubTable(PUB_CH)));
    // the formalism
    const f = { M: 20, N: 0.054, kQ: 0.986, kB: 0.994 };
    function drawCalc() {
      const D = mrl.doseToWater(f.M, f.N, f.kQ, f.kB), D0 = mrl.doseToWater(f.M, f.N, f.kQ, 1);
      BL.clear(calc);
      calc.appendChild(h('div', { class: 'row' }, numField('mrl-f-M', 'Corrected reading, M', 'nC', f.M, 0.1, 0.1, 500, v => { f.M = v; drawCalc(); }), numField('mrl-f-N', 'Calibration coefficient, N_D,w', 'Gy/nC', f.N, 0.001, 0.001, 1, v => { f.N = v; drawCalc(); }),
        numField('mrl-f-kq', 'Beam quality factor, k_Q', '', f.kQ, 0.001, 0.8, 1.2, v => { f.kQ = v; drawCalc(); }), numField('mrl-f-kb', 'Field correction, k_B,Q', '', f.kB, 0.001, 0.8, 1.2, v => { f.kB = v; drawCalc(); })));
      calc.appendChild(h('div', { class: 'readouts' }, BL.readout('Dose to water, D = M N k_Q k_B,Q', fmt.fix(D, 4), 'Gy'), BL.readout('With k_B left out', fmt.fix(D0, 4), 'Gy'), BL.readout('Error from leaving it out', fmt.fix(100 * (D0 / D - 1), 2), '%')));
      calc.appendChild(P('The numbers in the boxes are typical, not a calibration: the default k_Q and k_B are the clinical values of one commissioning paper for a PTW 30013 with its axis parallel to the field at 1.5 T (Snyder 2020, full text); N_D,w and M are made up. Put in 0.963 for k_B to see what a perpendicular chamber, uncorrected, would do.', 'small muted'));
    }
    box.appendChild(CARD(H3('Reference dosimetry in a field'),
      PH('In a field the formalism of the usual protocols (AAPM TG-51, IAEA TRS-398, NCS-18) is kept and one factor is added: <b>D</b><sub>w</sub> = <i>M</i> · <i>N</i><sub>D,w</sub> · <i>k</i><sub>Q</sub> · <i>k</i><sub>B,Q</sub>. <i>M</i> is the corrected reading, <i>N</i><sub>D,w</sub> the calibration coefficient in the reference beam without a field, <i>k</i><sub>Q</sub> the beam quality factor, and <i>k</i><sub>B,Q</sub> the magnetic-field correction: the factor by which the chamber\'s response per unit dose to water changes when the field is on. It is the inverse of the ratio the Monte Carlo above reads. The beam quality is specified by TPR<sub>20,10</sub>, which the field leaves almost unchanged, and not by %dd(10)<sub>x</sub>, which it changes (de Pooter 2021, full text).'), calc,
      PH('<b>Why air gaps matter.</b> The electrons that carry the signal are the ones that come back to the chamber. An air layer around the chamber, or between a solid phantom and the chamber, is a cavity in which electrons turn round: it changes the fluence of electrons at the wall by a few percent for a gap of a fraction of a millimetre. Hence the recommendation to measure in water, with the sensitive volume fully immersed, and to remove air gaps in solid phantoms and gel (Roberts 2021; de Pooter 2021, full text). The test below puts a thin air shell round the chamber in a solid plastic phantom.')));
    const gctl = h('div', { class: 'row' });
    const gjobs = () => { const jobs = []; for (const g of [0, 0.05, 0.1]) for (const B of [0, 1.5]) jobs.push({ label: (g * 10) + ' mm gap, ' + B + ' T', scene: chamberScene({ B: B, orient: 'par', phantom: 'plastic', gap: g }), analyse: W => Object.assign(analyseChamber(W), { B: B, gap: g }) }); return jobs; };
    const gpanel = runPanel('mrl-gap', st, gjobs, { partial: renderGap, done: renderGap });
    gctl.appendChild(gpanel.el);
    function renderGap(res) {
      BL.clear(outG);
      const base = res.find(r => r.gap === 0 && r.B === 0), rows = [];
      if (base) for (const g of [0, 0.05, 0.1]) { const a = res.find(r => r.gap === g && r.B === 0), b = res.find(r => r.gap === g && r.B === 1.5); rows.push([fmt.fix(g * 10, 1) + ' mm', a ? fx(ratio({ d: a.resp.v, rel: a.resp.rel }, { d: base.resp.v, rel: base.resp.rel }), 3) : '…', b ? fx(ratio({ d: b.resp.v, rel: b.resp.rel }, { d: base.resp.v, rel: base.resp.rel }), 3) : '…']); }
      outG.appendChild(table(['Air shell round the chamber', 'Response relative to no gap, 0 T', 'Response relative to no gap and no field, 1.5 T'], rows, [0, 1, 1]));
      outG.appendChild(P('Chamber with axis parallel to the field in a plastic (polystyrene-like) phantom. The grid has cells of 0.25 mm, so the thinnest shell is two cells. A gap round a chamber is a few tenths of a millimetre in practice; the published studies above give the size for real chambers.', 'small dim'));
    }
    RAIL('Air-gap runs', gctl); box.appendChild(CARD(H3('An air gap round the chamber'), outG));
    renderGap([]);
    drawCalc();
    return () => {};
  }

  // ---------- 6. inline against perpendicular ----------
  function buildInline(box) {
    const st = mrl.state, out = h('div', { class: 'stack' }), cv = h('canvas', { id: 'mrl-helix', role: 'img', 'aria-label': 'The helix of an electron in a field along its direction' });
    box.appendChild(CARD(H3('Perpendicular and inline designs'),
      PH('In a <b>perpendicular</b> (transverse) design the field is at right angles to the beam. Electrons are turned across their direction of travel, so all of the effects on the other pages arise: the return effect, the shifted profile, the skewed kernel. In an <b>inline</b> (longitudinal) design the field is along the beam. An electron moving exactly along a field is not deflected at all. One that is scattered sideways turns in a circle about the field line, with a radius <i>r</i> = <i>p</i> sin θ / (<i>eB</i>) that is small for small angles θ, and so spirals forward in a helix. The electrons are held close to the beam axis: the lateral spread of the dose (the penumbra) is reduced, and the electrons leaving the patient surface travel back along the beam instead of curving away across it, so the large exit-surface rise of the transverse design goes.'),
      PH('Longitudinal fields have their own price: the electrons produced in the air and the head of the machine are focused onto the patient along the field lines, so the dose at the surface of the patient can rise. No published value for the size of that rise was read for this page, so none is quoted here. Which design a clinic has is fixed by the machine; the two differ in the magnet layout as well, because the beam has to pass through (or between) the magnet coils.'),
      h('div', { class: 'callout warn' }, P('The engine has only a field at right angles to the slice, that is, a transverse field. It cannot model a longitudinal field, and nothing on this site shows an inline result from the Monte Carlo. The calculator below is the geometry of the helix only.', 'small'))));
    const left = h('div', { class: 'stack' });
    left.appendChild(numField('mrl-h-T', 'Kinetic energy', 'MeV', st.T, 0.1, 0.1, 20, v => { st.T = v; update(); }));
    left.appendChild(BL.field('Field', SEG('mrl-h-b', [0, -1.5].concat(FIELDS).map(f => [f, f + ' T']), st.B, v => { st.B = +v; update(); })));
    left.appendChild(numField('mrl-h-a', 'Angle between momentum and field', 'degrees', st.helixA, 5, 0, 90, v => { st.helixA = v; update(); }));
    RAIL('The helix', left); const hs = X.stage(cv, { aspect: 0.3, minH: 190, maxH: 280, zoom: false, draw: (c, s2) => drawHelix(c, s2, mrl.helix(st.T, st.B, st.helixA)) }); box.appendChild(CARD(H3('The helix, in numbers'), out));
    function update() {
      saveState();
      const hx = mrl.helix(st.T, st.B, st.helixA), rt = mrl.gyroradiusCm(st.T, st.B);
      BL.clear(out);
      out.appendChild(h('div', { class: 'readouts' }, BL.readout('Radius of the helix, p sin θ / (eB)', st.B === 0 ? 'not applicable' : fmt.fix(hx.radius * 10, 2), 'mm'), BL.readout('Pitch, forward distance per turn', st.B === 0 ? 'not applicable' : fmt.fix(hx.pitch * 10, 1), 'mm'), BL.readout('For a transverse field, radius', st.B === 0 ? 'not applicable' : fmt.fix(rt * 10, 2), 'mm')));
      out.appendChild(P('At a scattering angle of 20 degrees, 1 MeV and 1.5 T, the electron stays within about 1 mm of its field line; at 90 degrees (a transverse field) it needs a circle of 3 mm. Set the angle to 0 to see that an electron moving along the field goes straight on.', 'small muted'));
      hs.redraw();
    }
    update();
    return () => {};
  }

  function drawHelix(c, s, hx) {
    const w = s.w, hgt = s.h;
    if (!isFinite(hx.radius)) { s.text('Analytic geometry: B = 0; straight motion, no helix.', 12, 18, { size: 12 }); c.save(); c.strokeStyle = BL.css('--ss1'); c.beginPath(); c.moveTo(30, hgt / 2); c.lineTo(w - 30, hgt / 2); c.stroke(); c.restore(); return; }
    c.save(); c.strokeStyle = BL.css('--screen-line'); c.lineWidth = 1; c.setLineDash([5, 4]); c.beginPath(); c.moveTo(20, hgt / 2); c.lineTo(w - 20, hgt / 2); c.stroke(); c.setLineDash([]);
    const turns = 4, L = turns * hx.pitch, sc = L > 0 ? (w - 60) / L : 1, rad = hx.radius * sc;
    c.strokeStyle = BL.css('--ss1'); c.lineWidth = 2; c.beginPath();
    for (let i = 0; i <= 400; i++) { const t = i / 400 * turns * TWO_PI, x = 30 + (L > 0 ? t / TWO_PI * hx.pitch * sc : i / 400 * (w - 60)), y = hgt / 2 - Math.min(hgt / 2 - 10, rad) * Math.sin(t) * (hx.direction || 1); if (i === 0) c.moveTo(x, y); else c.lineTo(x, y); }
    c.stroke(); c.restore();
    s.text('Side view: the field lies along the dashed line. The path is four turns of the helix.', 12, 18, { size: 12 });
    s.arrow(hx.direction < 0 ? w - 30 : w - 90, hgt - 14, hx.direction < 0 ? w - 90 : w - 30, hgt - 14, { color: BL.css('--screen-ink') }); s.text('B', w - 24, hgt - 10, { size: 12 });
  }

  // ---------- 7. the MR side ----------
  const GANTRY = { ang: [0, 45, 90, 135, 180, 225, 270, 315], meas: [0.996, 0.989, 1.000, 0.835, 0.903, 0.844, 1.000, 0.995], tps: [1.011, 1.002, 1.000, 0.820, 0.887, 0.821, 1.006, 1.001] };
  function buildMR(box) {
    const st = mrl.state, out = h('div', { class: 'stack', id: 'mrl-dist-out' }), lay = h('canvas', { id: 'mrl-layout', role: 'img', 'aria-label': 'Schematic of an MR-linac in cross-section' });
    const gBox = h('div'), gChart = track(new BL.Chart(gBox, { aspect: 0.5, maxH: 300 })), budget = h('div', { class: 'stack' });
    box.appendChild(CARD(H3('Geometric distortion of the MR image'), PH('In an MR image the position of a voxel is read from its frequency. Along the readout direction a field error Δ<i>B</i> shifts the frequency exactly as a displacement Δ<i>x</i> would in the gradient <i>G</i>, so a spin is drawn at the wrong place by <b>Δx = Δ<i>B</i> / <i>G</i></b>. With Δ<i>B</i> in microtesla and <i>G</i> in millitesla per metre the answer comes out in millimetres. The error has several sources: the imperfect uniformity of the main field, the shift of the tissue by susceptibility at air and bone, the difference in resonant frequency of fat and water (a chemical shift), and the non-linearity of the gradients away from the centre.'),
      h('div', { class: 'row' },
        numField('mrl-d-B', 'Field error, ΔB', 'µT', st.dB, 0.5, 0, 100, v => { st.dB = v; drawDist(); }), numField('mrl-d-G', 'Readout gradient, G', 'mT/m', st.G, 0.5, 0.5, 40, v => { st.G = v; drawDist(); }),
        BL.field('Examples (typical)', SEG('mrl-d-ex', [['ppm', '2 ppm at 1.5 T'], ['fat', 'Fat-water, 3.5 ppm, 1.5 T'], ['susc', '10 µT at an air pocket']], st.mrT, v => { st.mrT = v; if (v === 'ppm') st.dB = mrl.fieldError(2, 1.5); else if (v === 'fat') st.dB = mrl.fieldError(3.5, 1.5); else st.dB = 10; BL.$('mrl-d-B').value = String(st.dB); drawDist(); }))), out,
      P('The three examples are typical orders of magnitude, not measurements of any machine: 1 ppm of 1.5 T is 1.5 µT; the fat-water shift is about 3.5 ppm; a readout gradient of a few millitesla per metre is typical of a diagnostic sequence with a moderate receiver bandwidth. The gradient sets the sensitivity: halving it doubles the shift, which is why distortion-sensitive images use strong readout gradients.', 'small muted')));
    function drawDist() {
      saveState();
      const d = mrl.displacement(st.dB, st.G), tol = d <= 1 ? 'good' : d <= 2 ? 'accent' : d <= 4 ? 'warn' : 'bad';
      BL.clear(out);
      out.appendChild(h('div', { class: 'readouts' }, BL.readout('Displacement, ΔB / G', fmt.fix(d, 2), 'mm'), BL.readout('Field error in ppm of 1.5 T', fmt.fix(st.dB / 1.5, 2), 'ppm')));
      out.appendChild(h('div', { class: 'row' }, chip(d <= 1 ? 'within the 1 mm at 200 mm tolerance' : 'above the 1 mm of the 200 mm sphere test', tol), P('The consortium report gives a monthly geometric-fidelity tolerance of 1, 2 and 4 mm or less over spheres of 200, 300 and 400 mm diameter (Roberts 2021, full text).', 'small muted')));
      drawBudget();
    }
    function drawBudget() {
      const d = mrl.displacement(st.dB, st.G), a = 0.5, rot = 0.3, rss = Math.sqrt(d * d + a * a);
      BL.clear(budget);
      budget.appendChild(P('The image is the set-up reference on the day: the target is found on the MR image, and the MR image is tied to the treatment beam by a weekly test of the MR-to-MV alignment, tolerance ±0.5 mm in translation and a maximum of ±0.3 degrees in rotation (Roberts 2021, full text). Independent errors add in quadrature: the distortion above with a 0.5 mm alignment error gives ' + fmt.fix(rss, 2) + ' mm.', 'small'));
      void rot;
    }
    box.appendChild(CARD(H3('The image as a set-up reference'), budget));
    box.appendChild(CARD(H3('Layout of the machine'), P('A schematic cross-section, not to scale. A cylindrical magnet and its gradient coils surround the patient; the linac is on a ring that turns round the outside, so the beam always passes through the magnet\'s outer wall on its way in. Move the gantry angle to see where the beam goes.', 'small muted'), numField('mrl-lay-a', 'Gantry angle', 'degrees', st.gantry || 90, 15, 0, 345, v => { st.gantry = v; drawLayout(lay, v); }), lay,
      PH('<b>What the structure does to the beam.</b> The beam must cross the cryostat wall, the helium vessel and the gradient coil. In the 1.5 T design in the notes this scatters about 1% of the dose at the isocentre (Woodings 2018, abstract only), the helium attenuates the beam by less than 0.9%, and the output changes with the angle of the gantry only when the space holds both gas and liquid helium (Roberts 2021, full text). The couch and the receiver coil are also in the beam: the couch attenuates by up to 16.5% at some angles, and an anterior coil by about 0.6% (Snyder 2020; Powers 2022, full text). Machines therefore carry a measured output against gantry angle, and the planning system is checked against it (below).'),
      h('div', { class: 'row' }, h('div', { class: 'grow' }, gBox))));
    gChart.set({ x: { label: 'gantry angle, degrees', name: 'angle', unit: 'degrees', min: 0, max: 315 }, y: { label: 'relative output (90 degrees = 1)', min: 0.7, max: 1.05 }, series: [{ name: 'Measured', color: '--s1', pts: GANTRY.ang.map((a, i) => [a, GANTRY.meas[i]]), width: 2.4 }, { name: 'Planning system', color: '--s2', pts: GANTRY.ang.map((a, i) => [a, GANTRY.tps[i]]), dash: [5, 3] }], legendAlways: true, label: 'Output against gantry angle' });
    box.appendChild(CARD(P('Relative output of the 1.5 T machine against gantry angle: measured and planned, normalised to 90 degrees. The dips between 135 and 225 degrees are the posterior beams through the couch (Snyder 2020, Table 5, full text; the largest difference between the two sets was 2.76% at 225 degrees).', 'small muted')));
    drawDist(); drawLayout(lay, st.gantry || 90);
    return () => {};
  }
  function drawLayout(cv, deg) {
    if (!cv.__stg) { cv.__stg = U().stage(cv, { zoom: false, aspect: 0.5, minH: 230, maxH: 340, draw: (c2, s2) => drawLayoutBody(c2, s2.w, s2.h, cv.__deg) }); cleanup.push(() => cv.__stg.destroy()); }
    cv.__deg = deg; cv.__stg.redraw();
  }
  function drawLayoutBody(c, w, hgt, deg) {
    const cx = w / 2, cy = hgt / 2, R = Math.min(w, hgt) * 0.42;
    c.fillStyle = BL.css('--screen') || '#0b1220'; c.fillRect(0, 0, w, hgt);
    const ring = (r, col, lw) => { c.strokeStyle = col; c.lineWidth = lw; c.beginPath(); c.arc(cx, cy, r, 0, TWO_PI); c.stroke(); };
    ring(R, '#8b95a3', 14); ring(R * 0.80, '#5c6fd0', 6); ring(R * 0.62, '#a98a4e', 8);
    c.strokeStyle = BL.css('--screen-ink') || '#e6edf8'; c.lineWidth = 1; c.fillStyle = '#33415a';
    c.beginPath(); c.ellipse(cx, cy - 4, R * 0.28, R * 0.20, 0, 0, TWO_PI); c.fill(); c.stroke();
    c.fillStyle = '#4a5568'; c.fillRect(cx - R * 0.4, cy + R * 0.2, R * 0.8, 6);
    const a = deg * Math.PI / 180, hx = cx + Math.sin(a) * (R + 36), hy = cy - Math.cos(a) * (R + 36);
    c.strokeStyle = '#f2b759'; c.lineWidth = 2; c.beginPath(); c.moveTo(hx, hy); c.lineTo(cx, cy); c.stroke();
    c.fillStyle = '#f2b759'; c.beginPath(); c.arc(hx, hy, 9, 0, TWO_PI); c.fill();
    c.fillStyle = BL.css('--screen-ink') || '#e6edf8'; c.font = '12px sans-serif';
    c.fillText('outer wall (cryostat)', cx + R + 8 - 90, cy - R - 6); c.fillText('helium vessel and superconducting coils', 14, 18); c.fillText('gradient coil', 14, 36); c.fillText('patient and couch', cx - 40, cy + R * 0.2 + 26); c.fillText('linac head on the rotating ring', 14, hgt - 12);
  }

  // ---------- 8. QA ----------
  const QA = [
    ['out-day', 'Output constancy', 'daily', '±3%', 3], ['out-wk', 'Output check', 'weekly', '±2%', 2], ['out-yr', 'Output check', 'annual', '±1%', 1],
    ['prof-m', 'Profile constancy', 'monthly', '±2%', 2], ['prof-y', 'Profile comparison with baseline', 'annual', '±1%', 1], ['tpr', 'Beam quality, TPR20,10', 'monthly and annual', '±1%', 1],
    ['gant-out', 'Output against gantry angle, and against dose rate', 'annual', '±2% from baseline', 2], ['gant-ang', 'Gantry angle', 'monthly', '±0.3 degrees', 0.3],
    ['leaf-pos', 'Leaf position accuracy', 'monthly', '±1 mm', 1], ['leaf-rep', 'Leaf position repeatability', 'annual', '±0.5 mm', 0.5], ['field', 'Field size', 'monthly', '±2 mm', 2],
    ['iso', 'Radiation isocentre', 'monthly', 'radius 0.5 mm or less', 0.5], ['fid200', 'MR geometric fidelity, 200 mm sphere', 'monthly', '1 mm or less', 1], ['fid300', 'MR geometric fidelity, 300 mm sphere', 'monthly', '2 mm or less', 2],
    ['fid400', 'MR geometric fidelity, 400 mm sphere', 'monthly', '4 mm or less', 4], ['mrmv-t', 'MR-to-MV translation', 'weekly', '±0.5 mm to baseline', 0.5], ['mrmv-r', 'MR-to-MV rotation', 'weekly', 'maximum ±0.3 degrees', 0.3],
  ];
  mrl.QA = QA;
  function buildQA(box) {
    const st = mrl.state, res = h('div', { class: 'stack', id: 'mrl-qa-res' });
    box.appendChild(CARD(H3('QA that is particular to an MR-linac'), P('The beam, the leaves and the output are checked as on any linac, with tolerances set for this machine. What is new is the pair of image tests: the geometric fidelity of the MR image, and the alignment of the MR image with the treatment beam. The table lists only the tolerances of one consortium report, read in full for the 1.5 T machine (Roberts 2021, Tables II to V). Local protocols and later reports may differ.', 'small muted'),
      table(['Test', 'Frequency', 'Tolerance', 'Read'], QA.map(r => [r[1], r[2], r[3], FULL()])),
      P('Acceptance example from a second paper: the symmetry specification of the beam is 3%, and acceptance values of 100.4 to 100.9 (in-line) and 100.7 to 102.1 (cross-line) were found with an array detector at every 30 degrees of the gantry (Woodings 2021, full text). The 0.35 T system\'s published results (flatness and symmetry within ±2% on its acceptance, penumbra 7.8 mm measured at 5 cm depth) are results of one machine, not tolerances (Khalifa 2026, full text); no tolerance table for that system was read for this program.', 'small muted')));
    const sel = h('select', { class: 'input', id: 'mrl-qa-test' });
    for (const r of QA) sel.appendChild(h('option', { value: r[0], text: r[1] + ' (' + r[2] + ', ' + r[3] + ')' }));
    sel.value = st.qa;
    let val = 1, typed = false;       // the deviation counts only once the trainee has typed one: the starting 1 is not an answer
    const chk = () => {
      const r = QA.find(x => x[0] === sel.value) || QA[0]; st.qa = r[0]; saveState();
      BL.clear(res);
      const ok = Math.abs(val) <= r[4] + 1e-9;
      if (typed) { const a = Math.abs(val), e = EDGE[r[0]] || (EDGE[r[0]] = {}); if (ok && a >= 0.75 * r[4] - 1e-9) e.in = true; else if (!ok && a <= 1.25 * r[4] + 1e-9) e.out = true; const ks = Object.keys(EDGE); if (ks.some(k => EDGE[k].in && EDGE[k].out)) S2.step('mrl-edge', 1); const n = Object.keys(EDGE).filter(k => EDGE[k].in && EDGE[k].out).length; S2.progress('mrl-edge', Math.min(1, n / 3), n + ' of 3 tests bracketed'); if (n >= 3) S2.step('mrl-edge', 2); if (n >= 3) S2.done('mrl-edge', { stars: S2.stars([true, n >= 5, n >= 8]), value: n, unit: 'tests' }); }
      res.appendChild(h('div', { class: 'row' }, chip(ok ? 'within tolerance' : 'out of tolerance', ok ? 'good' : 'bad'), P('A deviation of ' + fmt.sig(val, 3) + ' (in the unit of the test: percent, millimetres or degrees) against ' + r[3] + '.', 'small')));
    };
    sel.addEventListener('change', () => { S2.step('mrl-edge', 0); chk(); });
    box.appendChild(CARD(H3('Check a result against a tolerance'), BL.field('Test', sel, 'mrl-qa-test'), numField('mrl-qa-val', 'Deviation from baseline', 'unit of the test', val, 0.1, -50, 50, v => { val = v; typed = true; chk(); }), res));
    chk();
    return () => {};
  }

  // ---------- the view ----------
  const TABS = [['gyro', 'Electrons in a field'], ['ere', 'Electron return effect'], ['profile', 'Kernel and profiles'], ['streaming', 'Streaming and bolus'], ['chamber', 'Chambers'], ['inline', 'Inline designs'], ['mr', 'The MR side'], ['qa', 'QA']];
  const BUILD = { gyro: buildGyro, ere: buildERE, profile: buildProfile, streaming: buildStreaming, chamber: buildChamber, inline: buildInline, mr: buildMR, qa: buildQA };
  const PRESET = {
    gyro: { tab: 'gyro', T: 1, B: 1.5, medium: 'water' }, ere: { tab: 'ere', ereMode: 'field', gap: 5 }, cavity: { tab: 'ere', ereMode: 'cavity', ereB: 1.5 }, lung: { tab: 'ere', ereMode: 'lung', lungB: 1.5 }, opposed: { tab: 'ere', ereMode: 'opposed', opB: 1.5 },
    profile: { tab: 'profile', profB: 1.5 }, streaming: { tab: 'streaming' }, chamber: { tab: 'chamber', chB: 1.5 }, distortion: { tab: 'mr', dB: 3, G: 5, mrT: 'ppm' },
  };
  let V = null;
  BL.views.mrl = {
    enter(root, arg) {
      const saved = BL.store.get('mrl', {});
      mrl.state = Object.assign({}, DEF, saved);
      if (PRESET[arg]) Object.assign(mrl.state, PRESET[arg]);
      const st = mrl.state;
      if (!BUILD[st.tab]) st.tab = 'gyro';
      const ux = U();
      const wb = ux.workbench({ id: 'mrl', eyebrow: 'Physics lab', title: 'MR-linac lab', stageTitle: 'Picture',
        purpose: 'What a magnetic field at right angles to the beam does to electrons, dose, profiles and chambers: the engine’s Monte Carlo, the published values, and the MR side of the machine.',
        presets: { view: 'mrl', current: arg },
        limits: 'The Monte Carlo is the program’s 2D engine: a slice that is uniform in the third direction, with 3D directions, one field strength at a time and a field that points into the slice for positive B (x right, y down) (transverse to the beam). It has no cryostat, couch, coil or patient surface shape, no field along the beam, and no electron motion along the field. Published values are marked “full text” when they were read in the paper and “abstract only, approximate” when they come from an abstract or a summary; where a value is typical rather than sourced it says so. A real machine is commissioned by measurement.',
        about: [P('The orbit pictures are the mean path of an electron slowing down in a uniform field, with no scattering and no delta rays. The Monte Carlo pages run the engine on a world built here, with the field set on every cell. Uncertainties are one standard error from batches of histories, and the results of a run fill in as each run finishes.'),
          BL.ui.notice({ id: 'mrl-machnote', text: BL.machines && BL.machines.notice ? BL.machines.notice : 'Machine names in the references are used only to identify the published work; the program is not affiliated with any manufacturer.' }),
          h('p', { class: 'small' }, 'How the real MR-linacs are built, and what differs from this generic picture: ', h('a', { href: '#machines-ring', text: 'Treatment machines, Halcyon and Unity' }), '.')] });
      BL.calmL2.setup(wb, { announce: true });
      root.appendChild(wb.root);
      V = { wb: wb, stages: [], dyn: null };
      const tabBox = h('div', { class: 'stack' });
      wb.rail.appendChild(ux.group('Page', [ux.select({ id: 'mrl-tab', label: 'What to explore', items: TABS, value: st.tab, onChange: v => show(v) })]));
      V.dyn = h('div', { class: 'stack', id: 'mrl-rail-dyn' });
      wb.rail.appendChild(V.dyn);
      wb.panels.id = wb.panels.id || 'mrl-body';
      const tools = h('div', { class: 'row', id: 'mrl-stage-tools' });
      function show(t) {
        dropAll();
        for (const sg of V.stages) { try { sg.destroy(); } catch (e) { /* gone */ } }
        V.stages = [];
        st.tab = t; saveState();
        BL.clear(V.dyn); BL.clear(wb.stage); BL.clear(wb.tiles); BL.clear(wb.panels); BL.clear(wb.toolbar);
        wb.stageEl.style.display = 'none';
        X = { wb: wb, rail: V.dyn,
          stage(cv, o) {
            wb.stageEl.style.display = '';
            wb.stage.appendChild(cv);
            const sg = ux.stage(cv, Object.assign({ zoom: false }, o));
            V.stages.push(sg);
            return sg;
          },
          setTiles(list) { BL.clear(wb.tiles); for (const x of list) wb.tiles.appendChild(x); } };
        const c = BUILD[t](wb.panels);
        if (typeof c === 'function') cleanup.push(c);
        wb.stageEl.setAttribute('aria-label', (TABS.find(x => x[0] === t) || [0, 'Picture'])[1]);
        if (V.stages.length) { for (const b of V.stages[0].tools('mrl')) wb.toolbar.appendChild(b); }
      }
      void tabBox; void tools;
      show(st.tab);
    },
    leave() {
      dropAll();
      if (V) { for (const sg of V.stages) { try { sg.destroy(); } catch (e) { /* gone */ } } V = null; }
      X = null;
    },
  };
  BL.addSection('physics', 'mrl', 'MR-linac lab', 70);
  BL.addPresets('mrl', [
    { id: 'gyro', title: 'Gyroradius against energy and field, and the electron range' }, { id: 'ere', title: 'The electron return effect against field strength' }, { id: 'cavity', title: 'The return effect against cavity size' },
    { id: 'lung', title: 'Lung in a field' }, { id: 'opposed', title: 'Cancellation by opposed beams' }, { id: 'profile', title: 'Profile shift, penumbra and dose kernel' },
    { id: 'streaming', title: 'Electron streaming, out-of-field dose and bolus' }, { id: 'chamber', title: 'An ionisation chamber in a field' }, { id: 'distortion', title: 'MR geometric distortion' },
  ]);
})();
