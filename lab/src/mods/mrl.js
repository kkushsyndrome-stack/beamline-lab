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
  S2.mission({ id: 'mrl-edge', section: 'mrl', title: 'Find the edge of three tolerances', level: 2, preset: 'qa',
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
      })().catch(e => { ui.status('Stopped: ' + (e && e.message)); if (ui.failed) ui.failed(); });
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
  const P = (text, cls) => h('p', { class: cls || 'prose', text: text });
  const PH = (html, cls) => h('p', { class: cls || 'prose', html: html });
  const chip = (text, kind) => U().badge(text, kind === 'good' ? 'good' : kind === 'bad' ? 'bad' : kind === 'warn' ? 'warn' : 'accent');
  const FULL = () => chip('full text', 'good'), ABST = () => chip('abstract only, approximate', 'warn');
  const SEG = (id, items, value, on, label) => U().seg({ id: id, label: label || null, items: items, value: value, size: 'small', block: true, onChange: v => on(v) });
  const numField = (id, label, unit, value, step, min, max, on) => U().number({ id: id, label: label, unit: unit || null, value: value, min: min, max: max, step: step, decimals: step >= 1 ? 0 : step >= 0.1 ? 1 : 3, onChange: v => on(v) });
  // table(id, caption, heads, rows, { num: a 1 for each column of numbers }): the first column names the row
  const table = (id, caption, head, rows, num) => U().table({ id: id, caption: caption, columns: head.map((t, i) => ({ key: 'c' + i, label: t, num: !!(num && num[i]), rowHeader: i === 0 })), rows: rows.map(r => r.reduce((o, c, i) => { o['c' + i] = c; return o; }, {})) });
  const QUAL = [[300000, 'Quick, 0.3 million'], [1000000, 'Standard, 1 million'], [3000000, 'Fine, 3 million']];
  mrl.nOverride = 0;
  const nOf = st => mrl.nOverride || st.n;
  const cm1 = v => (isFinite(v) ? fmt.fix(v, 1) : '–');
  function saveState() { try { BL.store.set('mrl', mrl.state); } catch (e) { /* nothing saved */ } }
  const DEF = { tab: 'gyro', T: 1, B: 1.5, medium: 'water', n: 1000000, ereMode: 'field', gap: 5, ereB: 1.5, lungB: 1.5, opB: 1.5, profB: 1.5, profSpec: 'mv6', kn: 1.5, chB: 1.5, qa: 'out-day', dB: 3, G: 5, mrT: 'ppm', gantry: 90, helixA: 20, strB: 1.5 };
  // the values of a page: the ones "Reset set-up", a link or the list of set-ups puts back
  const KEYS = { gyro: ['T', 'B', 'medium'], ere: ['ereMode', 'gap', 'ereB', 'lungB', 'opB'], profile: ['profB', 'profSpec', 'kn'], streaming: [], chamber: ['chB'], inline: ['T', 'B', 'helixA'], mr: ['dB', 'G', 'mrT', 'gantry'], qa: ['qa'] };
  mrl.state = Object.assign({}, DEF);
  let cleanup = [], jobTok = null, charts = [];
  const track = c => { charts.push(c); return c; };
  function dropAll() {
    if (jobTok) { const j = jobTok; jobTok = null; j.cancel(); if (j.reset) j.reset(); }
    for (const f of cleanup) { try { f(); } catch (e) { /* ignore */ } }
    cleanup = [];
    for (const c of charts) { try { c.destroy(); } catch (e) { /* ignore */ } }
    charts = [];
  }
  // ---- read-outs: ro() describes one; readouts(put) draws a list of them and, while the labels stay, only writes what changed
  const ro = (label, value, unit, sub, id) => ({ label: label, value: typeof value === 'string' ? value.replace(/^-(?=0(\.0+)?$)/, '').replace(/^-/, '−') : value, unit: unit || '', sub: sub || '', id: id });
  const lab = t => (typeof t === 'string' && t.indexOf('{') >= 0 ? t.split(/[{}]/).map((q, i) => (i % 2 ? h('span', { class: 'sym' }, q.split('_').map((z, j) => (j ? h('sub', { text: z }) : z))) : q)) : t);     // a symbol keeps its case where labels are set in capitals; after _ stands its subscript
  function readouts(put) {
    let key = null, els = [];
    return list => {
      const k = list.map(t => t.label).join('|');
      if (k === key) { list.forEach((t, i) => els[i].update({ value: t.value, unit: t.unit, sub: t.sub })); return; }
      key = k; els = list.map(t => U().tile({ id: t.id || null, label: lab(t.label), value: t.value, unit: t.unit, sub: t.sub })); put(els);
    };
  }
  // a measured value for a tile: its number, and its uncertainty for the line under it
  const val = (x, k, d) => (x && isFinite(x.v) ? fmt.fix(k * x.v, d) : '–');
  const unc = (x, k, d) => (x && isFinite(x.v) && isFinite(x.rel) ? '± ' + fmt.fix(k * Math.abs(x.v) * x.rel, d) + ', one standard error' : '');
  const compact = () => !!(U().tier && U().tier() === 'compact');
  // the height a picture asks for: on a phone a share of its width, elsewhere all that the stage gives it
  const tall = f => w => (compact() ? Math.max(250, w * f) : 1400);
  const wrap = (s, t, m, o) => { const out = []; let cur = ''; for (const q of t.split(' ')) { const z = cur ? cur + ' ' + q : q; if (cur && s.textWidth(z, o) > m) { out.push(cur); cur = q; } else cur = z; } if (cur) out.push(cur); return out; };
  // ---- a page places its parts through G (see page()): pictures on the stage, controls in the dock, numbers in the strip
  function page(wb, st) {
    const G = { wb: wb, st: st, f: {} }, runs = [], line = h('span');
    G.rail = (title, kids, o) => { const g = U().group(title, kids, o); wb.rail.appendChild(g); return g; };
    G.panel = (title, body, o) => { const p = U().panel(title, body, o); wb.panels.appendChild(p); return p; };
    G.all = (title, body, id) => G.panel(title, body, { span: 'all', id: id });
    // pictures: [{ id, title, caption, chart: true } or { ..., canvas: id, name, draw, ... }]; the first ones show, the rest are a press away
    G.stage = (list, layout) => {
      const out = [], panes = list.map(q => {
        const el = h('div', { id: 'mrl-pic-' + q.id });
        if (q.canvas) {
          const cv = h('canvas', { id: q.canvas }); el.appendChild(cv);
          out.push(track(U().stage(cv, Object.assign({ label: q.name, zoom: false, height: tall(q.ratio || 0.72), minH: 200, maxH: 1400 }, q.opts, { draw: q.draw, describe: q.describe }))));
        } else out.push(track(q.chart === 'bars' ? new Bars(el, { id: 'mrl-cv-' + q.id, name: q.title }) : new BL.Chart(el, { screen: true, fill: true, aspect: 0.6, minH: 200, maxH: 1400 })));
        return { id: q.id, title: q.title, short: q.short, el: el, caption: q.caption };
      });
      const pn = wb.panes(panes, layout ? { layout: layout } : undefined);
      G.show = i => { if (pn && pn.show) pn.show(i); };
      const main = list.findIndex(q => q.main), ch = out[main < 0 ? list.findIndex(q => q.chart === true) : main]; if (ch) wb.trace({ chart: ch });
      return out;
    };
    const put = readouts(els => { if (els.length) wb.strip.set(els, { lead: 0 }); else wb.strip.clear(); });
    let first = null; G.strip = list => { first = list[0] || null; put(list); };
    // the first number of the strip as a sentence, for the end of a run: the value, its uncertainty where the line under it gives one, the unit (none for a ratio)
    const outcome = () => { if (!first || first.value === '–') return ''; const u = /±\s*[\d.]+/.exec(first.sub); return first.label.replace(/[{}_]/g, '') + ': ' + first.value + (u ? ' ' + u[0] : '') + (!first.unit || first.unit === '×' ? '' : (first.unit === '%' ? '' : ' ') + first.unit) + '.'; };
    G.more = title => { const el = U().tiles([], { dense: true }); G.panel(title || 'More read-outs', [el]); return readouts(els => { BL.clear(el); for (const e of els) el.appendChild(e); }); };
    G.say = (text, c) => wb.status(h('span', { id: 'mrl-say', text: text }), c ? { chip: c } : null);
    const speak = r => { for (const q of runs) q.status.hidden = q !== r; if (line.parentNode === null) wb.status(line); };
    /* A run of the Monte Carlo: a Run and a Stop button, and its words in the status line. o: { label, name (of the run, for the
     * announcement), jobs(), partial(res), done(res), say(res), before() }. The first run of a page has its buttons in the toolbar and is the
     * page's main button; another run stands with its own controls in the dock (o.second). One job at a time: starting one stops the other. */
    G.run = (idp, o) => {
      const ready = 'Press “' + (o.label || 'Run the Monte Carlo') + '” to fill in the numbers.', status = h('span', { id: idp + '-status', text: ready }), size = o.second ? undefined : 'small';
      const run = U().button({ id: idp + '-run', label: o.label || 'Run the Monte Carlo', icon: 'play', kind: o.second ? undefined : 'primary', size: size }), stop = U().button({ id: idp + '-stop', label: 'Stop', icon: 'stop', size: size });
      const me = { status: status, ready: ready }, held = (b, on) => { if (on) b.setAttribute('aria-disabled', 'true'); else b.removeAttribute('aria-disabled'); };
      const mine = () => !!(jobTok && jobTok.owner === idp), idle = words => { held(stop, true); status.textContent = words; };
      // give the frame back: the job has ended, been stopped or failed
      me.cancel = words => { if (!mine()) { if (words) status.textContent = words; return; } const j = jobTok; jobTok = null; j.cancel(); idle(words || 'Stopped.'); wb.busy(false, { done: false }); };
      held(stop, true); runs.push(me); line.appendChild(status); status.hidden = runs.length > 1; if (runs.length === 1) wb.status(line);
      run.addEventListener('click', () => {
        if (run.getAttribute('aria-disabled') === 'true') return;
        if (jobTok) { const j = jobTok; jobTok = null; j.cancel(); if (j.reset) j.reset(); }
        if (o.before) o.before();
        speak(me); held(stop, false);
        const name = o.name || 'Monte Carlo run'; wb.busy(true, { label: name, value: 0, max: 100, by: run });
        const tok = runJobs(o.jobs(), nOf(st), {
          status: t => { status.textContent = t; }, progress: f => { if (mine()) wb.busy(true, { label: name, value: 100 * f, max: 100 }); }, partial: o.partial,
          failed: () => { if (jobTok === tok) jobTok = null; held(stop, true); wb.busy(false, { done: false }); },
          done: out => { jobTok = null; o.done(out); const end = o.say ? o.say(out) : outcome(); idle(fmt.count(nOf(st)) + ' histories per run.' + (end ? ' ' + end : '')); wb.busy(false, { say: end || undefined }); },
        });
        tok.owner = idp; tok.reset = () => { idle('Stopped.'); wb.busy(false, { done: false }); }; jobTok = tok;
      });
      stop.addEventListener('click', () => { if (stop.getAttribute('aria-disabled') !== 'true') me.cancel('Stopped.'); });
      if (!o.second) { wb.own(run); wb.own(stop); } else me.el = h('div', { class: 'row' }, run, stop);
      return me;
    };
    G.histories = idp => U().seg({ id: idp + '-q', label: 'Histories per run', items: QUAL, value: st.n, size: 'small', block: true, onChange: v => { st.n = +v; saveState(); } });
    return G;
  }
  // the embedded bench, loaded with a scene, for the tracks
  function benchCard(G, title, blurb, scene) {
    const stage = h('div'), ins = h('div', { class: 'stack' });
    G.all(title, [P(blurb, 'small muted'), stage, ins], 'mrl-ere-bench');
    BL.bench.mount(stage);
    BL.bench.load(scene);
    const off = BL.instruments(BL.bench, ins, ['depth']);
    let live = true;
    cleanup.push(() => { live = false; off(); BL.bench.unmount(); });
    return { reload(sc) { if (live) BL.bench.load(sc); } };
  }
  /* A picture of bars, for a result that is a few numbers to compare: rows of named groups, each with one bar per item, drawn from
   * values the page has already computed. set({ label, unit, axis, line, items: [{ name, c }], groups: [{ name, v: [..], t: [..] }] }):
   * c is a stage colour token, v the lengths, t the words at the ends of the bars, line a value marked by a dashed line. */
  class Bars {
    constructor(el, o) {
      this.spec = null; const cv = h('canvas', { id: o.id || null }); el.appendChild(cv);
      this.S = U().stage(cv, { label: o.name, zoom: false, height: w => this.tall(w), minH: 200, maxH: 1400, describe: () => this.describe(), draw: (c, S) => this.paint(c, S) });
    }
    set(spec) { this.spec = spec; this.S.redraw(); this.S.say(); }
    destroy() { this.S.destroy(); }
    // on a phone the height its rows ask for (the stage caps it), elsewhere all the stage has
    tall(w) { const s = this.spec, n = s && s.items ? s.items.length : 1, px = U().px; return compact() ? Math.max(250, w * 0.72, px(56) + (s && s.groups ? s.groups.length : 1) * px(26 + 17 * n)) : 1400; }
    word(g, i) { return g.t && g.t[i] !== undefined ? g.t[i] : fmt.fix(g.v[i], 2); }
    // the rows there is room for: all of them, or first the chosen one, then those marked keep, then the rest, in their own order
    rows(m) { const g = this.spec.groups, rank = q => (q.on ? 0 : q.keep ? 1 : 2); return g.length <= m ? g : g.map((q, i) => [q, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).slice(0, m).sort((a, b) => a[1] - b[1]).map(q => q[0]); }
    // words cut to the room they have
    cut(t, room, o) { if (this.S.textWidth(t, o) <= room) return t; let k = t.length; while (k > 1 && this.S.textWidth(t.slice(0, k).trim() + '…', o) > room) k--; return t.slice(0, k).trim() + '…'; }
    describe() { const s = this.spec; return s && s.groups && s.groups.length ? s.label + '. ' + s.groups.map(g => g.name + ': ' + s.items.map((q, i) => this.word(g, i)).join(', ')).join('. ') + '.' : (s && s.empty) || 'Nothing to show yet.'; }
    paint(c, S) {
      const s = this.spec, px = U().px, fs = px(12), w = S.w, hh = S.h, ink = BL.css('--screen-ink'), dim = BL.css('--screen-dim'); if (!s) return;
      if (!s.groups || !s.groups.length) { S.text(s.empty || '', w / 2, hh / 2, { align: 'center', baseline: 'middle', color: dim, halo: false }); return; }
      // a row needs its name and bars of a few pixels; where the stage is too low for every row some are left to the table
      const n = s.items.length, top = px(14), bottom = hh - px(30) - fs, side = w > px(520), head = { size: 13, weight: 600 }, hd = side ? 0 : fs + 6, thin = px(4), num = { mono: true, size: 13 }, G = this.rows(Math.max(1, Math.floor((bottom - top) / (side ? fs + 6 : hd + n * thin + px(2)))));
      const step = (bottom - top) / G.length, gap = Math.max(px(2), Math.min(px(8), step - hd - n * thin)), bh = Math.max(px(3), Math.min(px(34), (step - hd - gap) / n));
      const names = G.map(g => (side ? wrap(S, g.name, w * 0.34, head) : [g.name])), L = side ? Math.max.apply(null, names.map(q => Math.max.apply(null, q.map(t => S.textWidth(t, head))))) + 34 : 16;
      const all = [].concat.apply([], G.map(g => g.v)).filter(isFinite), max = Math.max.apply(null, all.concat([s.line || 0, 1e-9])), tight = bh < px(14), both = g => s.items.map((q, i) => this.word(g, i)).join('  '),
        endW = Math.max.apply(null, G.map(g => (tight ? (side ? S.textWidth(both(g), num) : 0) : Math.max.apply(null, g.v.map((v, i) => S.textWidth(this.word(g, i), { mono: true, size: 13 })))))) + 14;      // bars too thin for a number each share one line, in the order of the key (beside the name on a phone)
      const pw = Math.max(40, w - L - endW - 10), sx = v => L + pw * Math.max(0, v) / max, step0 = U().nice(max / Math.max(2, Math.floor(pw / px(80))));
      c.lineWidth = 1;
      for (let v = 0; v <= max * 1.0001; v += step0) { const gx = Math.round(sx(v)) + 0.5; c.strokeStyle = BL.css(v ? '--screen-grid' : '--screen-line'); c.beginPath(); c.moveTo(gx, top); c.lineTo(gx, bottom); c.stroke(); S.text(fmt.sig(v, 3), gx, bottom + 6, { baseline: 'top', align: 'center', mono: true, weight: 400, color: dim, halo: false }); }
      // the name of the axis ends with the plot, or further right where it is longer than the plot; its short form where the picture has no room for it
      const ax = { baseline: 'top', align: 'right', weight: 400, color: dim, halo: false }, long = s.axis || s.unit || '', name = s.brief && S.textWidth(long, ax) > w - 28 ? s.brief : long;
      S.text(name, Math.min(w - 12, Math.max(L + pw, 16 + S.textWidth(name, ax))), bottom + 8 + fs, ax);
      if (G.length < s.groups.length) S.text(G.length + ' of ' + s.groups.length + ' shown', 16, bottom + 8 + fs, { baseline: 'top', weight: 400, color: dim, halo: false });
      if (s.line) { const gx = Math.round(sx(s.line)) + 0.5; c.save(); c.strokeStyle = ink; c.setLineDash([5, 4]); c.lineWidth = 1.5; c.beginPath(); c.moveTo(gx, top); c.lineTo(gx, bottom); c.stroke(); c.restore(); }
      G.forEach((g, j) => {
        const y0 = top + j * step, yb = y0 + hd + (step - hd - bh * n) / 2, nl = names[j].length;
        if (side) names[j].forEach((t, q) => S.text(t, L - 14, y0 + step / 2 + (q - (nl - 1) / 2) * (fs + 4), { align: 'right', baseline: 'middle', size: 13, weight: 500, color: ink, halo: false })); else { const to = { baseline: 'middle', size: 13, weight: 500, color: ink, halo: false }; S.text(this.cut(g.name, w - 28 - (tight ? S.textWidth(both(g), num) + 12 : 0), to), 16, yb - 4 - fs / 2, to); }
        for (let i = 0; i < n; i++) if (isFinite(g.v[i])) { const x1 = sx(g.v[i]), by = yb + i * bh; c.fillStyle = BL.css(g.c || s.items[i].c); c.fillRect(L + 1, by + bh * 0.12, Math.max(1, x1 - L - 1), bh * 0.76); if (!tight) S.text(this.word(g, i), x1 + 8, by + bh / 2, { baseline: 'middle', mono: true, size: 13, color: ink }); }
        if (tight && !side) S.text(both(g), w - 12, yb - 4 - fs / 2, { align: 'right', baseline: 'middle', mono: true, size: 13, color: ink });
        else if (tight) S.text(both(g), sx(Math.max.apply(null, g.v.filter(isFinite).concat(0))) + 8, yb + bh * n / 2, { baseline: 'middle', mono: true, size: 13, color: ink });
      });
    }
  }

  // ---- the geometry of a run, to scale: the water, the gap, the beam, the field and the bands that are read. The transported
  // histories are drawn on the bench, not here.
  const fieldWords = B => (B === 0 ? '0 T: no field' : B + ' T: ' + (B < 0 ? 'out of' : 'into') + ' the slice');
  // the sign of a field at right angles to the picture: a cross for into the page, a dot for out of it
  function fieldMark(c, x, y, r, B, col) {
    if (!B) return;
    c.save(); c.strokeStyle = c.fillStyle = col; c.lineWidth = 1.25; c.beginPath(); c.arc(x, y, r, 0, TWO_PI); c.stroke(); c.beginPath();
    if (B < 0) { c.arc(x, y, r * 0.3, 0, TWO_PI); c.fill(); } else { const q = r * 0.6; c.moveTo(x - q, y - q); c.lineTo(x + q, y + q); c.moveTo(x - q, y + q); c.lineTo(x + q, y - q); c.stroke(); }
    c.restore();
  }
  const fieldOf = sc => { const f = (sc.ops || []).find(op => op[0] === 'field'); return f ? f[1] : 0; };
  function geometryPane(sceneFn, o) {
    const px = U().px;
    return Object.assign({ id: 'geometry', title: 'Geometry', canvas: 'mrl-geometry', name: 'Geometry of the beam and the magnetic field', caption: 'Geometry only; tracks are on the bench.', ratio: 0.8,
      opts: { pad: { l: 12, r: 12, t: px(30), b: px(30) } }, draw: (c, s) => drawGeometry(c, s, sceneFn()),
      describe: () => fieldWords(fieldOf(sceneFn())) + '. Water phantom; orange lines mark the scoring plane or interface bands. Geometry only; transported tracks are shown on the bench.' }, o);
  }
  function drawGeometry(c, s, sc) {
    const hh = sc.grid[2], L = sc.grid[0] * hh, H = sc.grid[1] * hh, w0 = s.world(), px = U().px;
    if (Math.abs(w0.x1 - L) + Math.abs(w0.y1 - H) + Math.abs(w0.x0) + Math.abs(w0.y0) > 1e-9) { s.setWorld({ x0: 0, x1: L, y0: 0, y1: H }); return; }
    const X1 = x => s.toScreen(x, 0)[0], Y1 = y => s.toScreen(0, y)[1], box = (x0, x1, y0, y1) => [X1(x0), Y1(y0), X1(x1) - X1(x0), Y1(y1) - Y1(y0)], ink = BL.css('--screen-ink'), dim = BL.css('--screen-dim'), B = fieldOf(sc), src = sc.source, cy = src.y;
    c.save(); c.fillStyle = BL.css('--water'); c.globalAlpha = 0.34; c.fillRect.apply(c, box(0, L, 0, H)); c.restore();
    for (const op of sc.ops) if (op[0] === 'mat') { c.fillStyle = BL.css(op[1] === 'air' ? '--screen' : '--screen-2'); c.fillRect.apply(c, box(op[2], op[3], op[4], op[5])); }
    // the beam: its edges spread from a point source 100 cm away, or run parallel; two opposed beams cover each other
    const half = x => src.width / 2 * (src.geom === 'point' ? (src.ssd + x) / src.ssd : 1), two = !!(sc.beams && sc.beams.length > 1), lamp = BL.css('--lamp');
    c.save(); c.fillStyle = lamp; c.globalAlpha = 0.13; c.beginPath(); c.moveTo(X1(0), Y1(cy - half(0))); c.lineTo(X1(L), Y1(cy - half(L))); c.lineTo(X1(L), Y1(cy + half(L))); c.lineTo(X1(0), Y1(cy + half(0))); c.closePath(); c.fill();
    c.globalAlpha = 0.7; c.strokeStyle = lamp; c.lineWidth = 1; for (const q of [-1, 1]) { c.beginPath(); c.moveTo(X1(0), Y1(cy + q * half(0))); c.lineTo(X1(L), Y1(cy + q * half(L))); c.stroke(); } c.restore();
    for (const q of [-0.6, 0, 0.6]) { const y = Y1(cy + q * half(0)); s.arrow(X1(0) + 4, y, X1(0) + 4 + px(34), y, { color: lamp, width: 2 }); if (two) s.arrow(X1(L) - 4, y, X1(L) - 4 - px(34), y, { color: lamp, width: 2 }); }
    // the field, as marks over the whole slice (the field covers all of it)
    if (B) {
      // no mark stands behind a word: the names of the materials along the top, and the bands named beside the field
      const r = px(5), top = Y1(0) + px(24), words = [[X1(0), X1(0) + 12 + s.textWidth('water'), top]];
      for (const op of sc.ops) if (op[0] === 'mat') { const m = (X1(op[2]) + X1(op[3])) / 2, q = s.textWidth('air, 10 cm') / 2 + 4; words.push([m - q, m + q, top]); }
      if (sc.beside) words.push([X1(sc.geo.xe) - 14 - s.textWidth('beside the field'), X1(sc.geo.xe) + 6, Infinity]);
      const low = sc.profile ? [X1(sc.profile.x) - 2, X1(sc.profile.x) + 12 + s.textWidth('profile, ' + sc.profile.x + ' cm deep'), Y1(H) - 12 - px(14)] : null;      // the name of the profile, along the bottom
      for (let x = 2; x < L; x += 4) for (const y of [cy - 6, cy + 6]) { const sx = X1(x), sy = Y1(y); if (!words.some(w => sx + r > w[0] && sx - r < w[1] && sy - r < w[2]) && !(low && sx + r > low[0] && sx - r < low[1] && sy + r > low[2])) fieldMark(c, sx, sy, r, B, dim); }
    }
    for (const op of sc.ops) if (op[0] === 'mat') { const t = op[1] + ', ' + fmt.sig(op[3] - op[2], 2) + ' cm', bw = X1(op[3]) - X1(op[2]); if (bw > s.textWidth(t) + 6) s.text(t, (X1(op[2]) + X1(op[3])) / 2, Y1(0) + px(15), { align: 'center', color: ink, halo: false }); }
    s.text('water', X1(0) + 8, Y1(0) + px(15), { color: ink, halo: false });
    // what is read: the bands at the faces (and beside the field, on the streaming page), or the plane of the profile
    const band = BL.css('--ss2'); c.save(); c.strokeStyle = band; c.lineWidth = 2;
    if (sc.geo && isFinite(sc.geo.xe)) {
      const show = sc.beside ? [[6, 'beside the field'], [7, 'beside the field']] : [[1, 'exit face'], [3, 're-entry face']];
      show.forEach((q, k) => { const op = sc.ops.find(p => p[0] === 'reg' && p[1] === q[0]); if (!op) return; const b = box(op[2], op[3], op[4], op[5]), w = Math.max(4, b[2]); c.fillStyle = band; c.fillRect(b[0] + (b[2] - w) / 2, b[1], w, b[3]); if (sc.beside) s.text(q[1], b[0] - 8, b[1] + b[3] / 2 + 4, { align: 'right', color: ink }); else s.text(q[1], k ? b[0] + b[2] + 8 : b[0] - 8, b[1] + b[3] + px(16), { align: k ? 'left' : 'right', color: ink }); });
    } else if (sc.profile) { c.setLineDash([6, 4]); c.beginPath(); c.moveTo(X1(sc.profile.x), Y1(0)); c.lineTo(X1(sc.profile.x), Y1(H)); c.stroke(); s.text('profile, ' + sc.profile.x + ' cm deep', X1(sc.profile.x) + 8, Y1(H) - 10, { color: ink }); }
    c.restore();
    // to scale, the circle of a 1 MeV electron that leaves the middle of the exit face into the gap
    if (B && sc.geo && isFinite(sc.geo.xe) && sc.geo.gap > 0) {
      const r = mrl.gyroradiusCm(1, B), d = Math.sign(B), x0 = X1(sc.geo.xe), g = sc.geo.gap, a1 = r > g ? Math.asin(g / r) : Math.PI, R = s.len(r), y0 = Y1(cy), col = BL.css('--ss1');
      c.save(); c.lineCap = 'round'; c.beginPath(); for (let i = 0; i <= 40; i++) { const a = a1 * i / 40, x = x0 + R * Math.sin(a), y = y0 + d * R * (1 - Math.cos(a)); if (i) c.lineTo(x, y); else c.moveTo(x, y); }
      c.strokeStyle = col; c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.3; c.lineWidth = 7; c.stroke(); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.lineWidth = 2; c.stroke(); c.restore();
      const t = '1 MeV electron', room = X1(sc.geo.xg) - x0 - R; if (room > s.textWidth(t) + 14) s.text(t, x0 + Math.min(R, s.len(g)) + 8, y0 + d * R + 4, { color: ink });
    }
    s.text(fieldWords(B), X1(0), Y1(0) - 9, { color: ink, weight: 600, halo: false });
    s.scaleBar({ unit: 'cm', x: X1(0), y: Y1(H) + px(16), maxPx: 90 });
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
  function buildGyro(G) {
    const st = G.st;
    let sp = mrl.spiral(st.T, st.B, st.medium), guess = NaN;
    const says = () => { const T = st.T, B = st.B; return B === 0 ? 'Analytic straight electron path at zero field in ' + st.medium + '; scattering omitted.' : 'Path of a ' + fmt.fix(T, 2) + ' MeV electron in ' + st.medium + ' at ' + B + ' tesla: radius ' + fmt.fix(mrl.gyroradiusMm(T, B), 2) + ' mm' + (st.medium === 'vacuum' ? '' : ', ' + fmt.sig(sp.loops, 2) + ' turns before it stops'); };
    const [stg, chart] = G.stage([{ id: 'orbit', title: 'Path of the electron', short: 'Path', canvas: 'mrl-orbit', name: 'The path of an electron in a magnetic field at right angles to the page', ratio: 0.8, opts: { zoom: true }, draw: (c, s) => drawOrbit(c, s, sp, st), describe: says },
      { id: 'range', title: 'Radius and range', short: 'Range', chart: true }], 'two');
    for (const b of stg.tools('mrl')) G.wb.own(b);
    const tbl = h('div'), worked = h('div', { class: 'stack', id: 'mrl-worked' });
    const pr = S2.predictNow({ id: 'mrl-predict-r', prompt: 'Predict the radius of the circle of a 6 MeV electron in a field of 0.35 T, in millimetres.', unit: 'mm', tolerance: 0.1, relative: true, onReveal: r => { if (r && isFinite(r.predicted)) { guess = r.predicted; update(); } } }, () => mrl.gyroradiusMm(6, 0.35));
    if (pr.el) G.wb.predictSlot(pr.el);
    G.rail('Electron and field', [U().slider({ id: 'mrl-T', label: 'Kinetic energy', unit: 'MeV', min: 0.1, max: 20, step: 0.1, log: true, value: st.T, decimals: 2, onChange: v => { st.T = v; update(); } }),
      SEG('mrl-B', [0, -1.5].concat(FIELDS).map(f => [f, String(f).replace('-', '−')]), st.B, v => { st.B = +v; S2.step('mrl-radius', 0); update(); }, 'Field strength, T'),
      SEG('mrl-medium', [['vacuum', 'Vacuum'], ['air', 'Air'], ['lung', 'Lung'], ['water', 'Water']], st.medium, v => { st.medium = v; update(); }, 'Medium'),
      h('p', { class: 'ui-hint', text: 'A 1 MeV electron at 1.5 T has a radius of about 3.2 mm. Check it by hand, then change the field.' })]);
    G.all('Why the effect shows in air and lung, and hardly in water', [
      PH('A charged particle in a field <b>B</b> at right angles to its motion moves on a circle of radius <i>r</i> = <i>p</i>/(<i>eB</i>). With <i>p</i> the momentum, and for an electron in practical units, <i>r</i> [m] = <i>p</i> [GeV/<i>c</i>] ÷ (0.2998 <i>B</i> [T]). At the energies that matter here the electron is relativistic, so <i>pc</i> = √(<i>T</i>² + 2<i>T mc</i>²), not √(2<i>Tm</i>): at 6 MeV the non-relativistic momentum is more than 10% too small.'),
      PH('In <b>water</b> a 1 MeV electron travels about 4 mm before it stops, and the circle at 1.5 T has a radius of 3.2 mm. The electron is stopped before it has completed half a turn (the table shows 0.4 of a turn at 1.5 T), and multiple scattering randomises its direction as well: the field bends the paths and shifts the dose by about a millimetre, but nothing comes back. In <b>air</b> the same electron can travel for metres, so it completes hundreds of turns. An electron that leaves the surface of the patient into air is therefore turned round by the field and comes back to the surface, with nothing in between to stop it. In <b>lung</b>, at about a quarter of the density of water, it completes a turn or two inside the lung itself (the table gives the turns for each field). That is the whole reason the electron return effect, and the loss of dose at the far side of a cavity, need an air gap or low-density tissue.'),
      PH('<b>Limits.</b> The orbit drawn above is the mean path with no scattering and no delta rays: the engine\'s Monte Carlo includes both. The range is the continuous-slowing-down range of this engine, which stops following an electron at 30 keV.', 'small muted')]);
    G.all('Radius of the circle, and the range, against energy', [
      P('The solid line is the radius of the circle in the chosen field. The other three lines are how far the electron can travel in water, lung and air. Where a range line lies far above the radius line, the electron can complete many turns; where it lies below, the electron stops before it has turned much.', 'small muted')]);
    G.panel('Worked through', [worked]);
    G.panel('All five field strengths at this energy', [tbl]);
    const more = G.more();
    function update() {
      saveState();
      const T = st.T, B = st.B, p = mrl.momentum(T), r = mrl.gyroradiusMm(T, B);
      { const e = Math.abs(r - 5) / 5; if (e <= 0.1) S2.step('mrl-radius', 1); if (e <= 0.1) S2.done('mrl-radius', { stars: S2.stars([true, e <= 0.05, e <= 0.02]), value: r, unit: 'mm', note: fmt.fix(T, 1) + ' MeV at ' + B + ' T' }); }
      sp = mrl.spiral(T, B, st.medium);
      const vac = st.medium === 'vacuum', R = vac ? Infinity : mrl.csdaRange(T, st.medium);      // cm; shown in mm, the unit of the radius, below 10 cm
      G.strip([ro('Radius, {r = p/(eB)}', B === 0 ? 'unbounded' : r < 100 ? fmt.fix(r, 2) : fmt.fix(r, 0), B === 0 ? '' : 'mm', fmt.fix(T, 2) + ' MeV at ' + B + ' T', 'mrl-tile-r'), ro('Range in the medium', vac ? 'unlimited' : fmt.sig(R < 10 ? 10 * R : R, 3), vac ? '' : R < 10 ? 'mm' : 'cm', 'in ' + st.medium, 'mrl-tile-R'),
        ro('Turns to a stop', B === 0 ? '0' : vac ? 'endless' : fmt.sig(sp.loops, 3), '', B === 0 ? 'A straight path' : vac ? 'Nothing slows it' : 'Of the winding path', 'mrl-tile-n'), ro('Farthest reach', isFinite(sp.extent) ? fmt.sig(sp.extent * 10, 3) : 'unbounded', isFinite(sp.extent) ? 'mm' : '', 'Along the mean path', 'mrl-tile-e'),
        ro('Momentum, {pc}', fmt.fix(p, 3), 'MeV', 'Relativistic', 'mrl-tile-p')]);
      more([ro('{Gamma}, {1 + T/mc²}', fmt.fix(mrl.gamma(T), 3), '', 'Total over rest energy', 'mrl-tile-g'), ro('Speed, {v/c}', fmt.fix(mrl.beta(T), 4), '', 'Share of the speed of light', 'mrl-tile-v'), ro('Circling frequency', fmt.sig(mrl.cyclotronGHz(T, B), 3), 'GHz', 'Turns in a nanosecond', 'mrl-tile-f')]);
      G.say(B === 0 ? 'No field: the path is straight.' : 'A ' + fmt.fix(T, 2) + ' MeV electron at ' + Math.abs(B) + ' T turns on a circle of ' + (r < 100 ? fmt.fix(r, 2) : fmt.fix(r, 0)) + ' mm radius' + (vac ? '.' : ' and stops after ' + fmt.sig(sp.loops, 2) + ' turns in ' + st.medium + '.'));
      BL.clear(worked);
      if (B === 0) worked.appendChild(P('At zero field the magnetic force is zero. The analytic path is straight; a gyroradius and a circling period do not apply. Scattering and energy loss still affect transported electrons in matter.'));
      else worked.appendChild(PH('<b>Worked.</b> <i>pc</i> = √(' + fmt.fix(T, 3) + '² + 2 × ' + fmt.fix(T, 3) + ' × 0.511) = ' + fmt.fix(p, 3) + ' MeV. <i>r</i> = ' + fmt.fix(p / 1000, 5) + ' GeV/<i>c</i> ÷ (0.2998 × ' + fmt.sig(Math.abs(B), 3) + ' T) = ' + fmt.fix(r / 1000, 5) + ' m = ' + fmt.fix(r, 2) + ' mm. A circle of this radius is drawn as a dashed line on the picture; in a medium the electron loses energy, so its analytic path winds in as a spiral, with scattering omitted.'));
      stg.redraw(); stg.say();
      const rs = [], ww = [], ll = [], aa = [];
      for (let i = 0; i <= 42; i++) { const E = 0.1 * Math.pow(200, i / 42); rs.push([E, mrl.gyroradiusCm(E, B)]); ww.push([E, mrl.csdaRange(E, 'water')]); ll.push([E, mrl.csdaRange(E, 'lung')]); aa.push([E, mrl.csdaRange(E, 'air')]); }
      const series = [{ name: 'Radius of the circle at ' + B + ' T', color: '--s1', pts: B === 0 ? [] : rs, width: 2.5 }, { name: 'Range in water', color: '--s2', pts: ww }, { name: 'Range in lung', color: '--s3', pts: ll, dash: [6, 3] }, { name: 'Range in air', color: '--s4', pts: aa, dash: [2, 3] }];
      if (guess > 0) series.push({ name: 'Your prediction, 6 MeV at 0.35 T', color: '--s1', markers: 'diamond', markerSize: 6.5, width: 0.001, pts: [[6, guess / 10]] });
      chart.set({ x: { label: 'Kinetic energy', name: 'energy', unit: 'MeV', min: 0.1, max: 20, log: true }, y: { label: 'Distance', unit: 'cm', min: 0.01, max: 20000, log: true },
        series: series, marks: [{ x: T, label: 'chosen' }], legendAlways: true, label: 'Gyroradius and electron ranges against kinetic energy' });
      BL.clear(tbl);
      const rows = FIELDS.map(Bf => { const w = mrl.spiral(T, Bf, 'water'), l = mrl.spiral(T, Bf, 'lung'), a = mrl.spiral(T, Bf, 'air'); return [fmt.sig(Bf, 3) + ' T', fmt.fix(mrl.gyroradiusMm(T, Bf), 2), fmt.sig(w.loops, 2), fmt.sig(l.loops, 2), fmt.sig(a.loops, 2)]; });
      tbl.appendChild(table('mrl-fields', 'Radius and turns at the five field strengths', ['Field', 'Radius (mm)', 'Turns in water', 'Turns in lung', 'Turns in air'], rows, [0, 1, 1, 1, 1]));
    }
    update();
  }
  // the orbit on the stage kit: the mean path (cm), the ideal circle, the field marker and a scale bar
  function drawOrbit(c, s, sp, st) {
    const pts = sp.pts, px = U().px;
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
    s.text('start', O[0] + 10, O[1] + (st.B < 0 ? -px(16) : px(28)));
    const head = st.B === 0 ? 'Analytic path: no magnetic deflection' : sp.vacuum ? 'Vacuum: a full circle of radius ' + fmt.sig(r * 10, 3) + ' mm' : st.medium.charAt(0).toUpperCase() + st.medium.slice(1) + ': the electron stops after ' + fmt.sig(sp.loops, 2) + ' turns';
    s.text(s.textWidth(head) > s.w - 24 ? head.replace('the electron ', '').replace('Analytic path: no magnetic', 'No') : head, 12, 20);
    const fx0 = s.w - 28, fy0 = U().px(42); if (st.B) fieldMark(c, fx0, fy0, 9, st.B, ink); else { c.save(); c.strokeStyle = ink; c.lineWidth = 1.5; c.beginPath(); c.arc(fx0, fy0, 9, 0, TWO_PI); c.stroke(); c.restore(); }
    s.text(st.B === 0 ? 'B = 0: straight path' : s.w < px(300) ? 'B' : st.B < 0 ? 'B out of the page' : 'B into the page', fx0 - 14, fy0 + 4, { align: 'right' });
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
  const pubTable = (id, caption, rows) => table(id, caption, ['Published value', 'Conditions and source', 'How it was read'], rows.map(r => [r[0], h('span', null, r[1], cite(...r[3])), r[2] === 'full' ? FULL() : ABST()]));
  // one standard error, as a band about a percentage ratio of the run
  const bandOf = (x, q) => { const e = isFinite(q.rel) ? 100 * q.v * q.rel : 0; return [x, 100 * q.v - e, 100 * q.v + e]; };
  function buildERE(G) {
    const st = G.st, out = h('div', { class: 'stack', id: 'mrl-ere-out' }), ctl = h('div', { class: 'stack' });
    const fieldNow = () => (st.ereMode === 'field' ? 1.5 : st.ereMode === 'lung' ? st.lungB : st.ereMode === 'opposed' ? st.opB : st.ereB), gapMat = () => (st.ereMode === 'lung' ? 'lung' : 'air');
    let bc = null, pic = null, isBars = false;
    const run = G.run('mrl-ere', { jobs: jobsFor, partial: render, done: render, name: 'Monte Carlo run', before: () => { if (st.ereMode === 'field') S2.step('mrl-return', 0); G.show(0); } });       // the trainee pressed Run on the field sweep
    const [geometry, first] = G.stage([geometryPane(() => (st.ereMode === 'opposed' ? opposedScene({ B: st.opB, gap: st.gap }) : ereScene({ B: fieldNow(), gap: st.gap, gapMat: gapMat() }))), { id: 'result', title: 'Dose at the faces', short: 'Dose', chart: true }], 'two');
    pic = first;
    // the opposed beams compare four faces: bars. The other experiments give curves.
    const picture = bars => { if (bars === isBars) return pic; isBars = bars; const el = BL.$('mrl-pic-result'); pic.destroy(); charts = charts.filter(q => q !== pic); BL.clear(el); G.wb.trace(null); pic = track(bars ? new Bars(el, { id: 'mrl-cv-result', name: 'Dose at the faces of the gap' }) : new BL.Chart(el, { screen: true, fill: true, aspect: 0.6, minH: 200, maxH: 1400 })); if (!bars) G.wb.trace({ chart: pic }); return pic; };
    const setBench = () => { const sc = ereScene({ B: fieldNow(), gap: st.gap, gapMat: gapMat() }); if (bc) bc.reload(sc); geometry.redraw(); geometry.say(); return sc; };
    const blank = () => G.strip(st.ereMode === 'field' ? tilesField(null, null) : st.ereMode === 'opposed' ? tilesOpposed([]) : tilesSize(null, null));
    const tilesField = (a, b) => [ro('Exit face at 1.5 T, ratio to 0 T', a && b ? val(ratio(b.exit, a.exit), 1, 2) : '–', a && b ? '×' : '', a && b ? unc(ratio(b.exit, a.exit), 1, 2) : 'Run to measure it'), ro('Exit face at 1.5 T', b ? val(b.exitPct, 100, 1) : '–', b ? '%' : '', 'Of the dose maximum'), ro('Exit face at 0 T', a ? val(a.exitPct, 100, 1) : '–', a ? '%' : '', 'Of the dose maximum'),
      ro('Re-entry face, ratio', a && b ? val(ratio(b.reentry, a.reentry), 1, 2) : '–', a && b ? '×' : '', a && b ? unc(ratio(b.reentry, a.reentry), 1, 2) : 'At 1.5 T, to no field')];
    const tilesSize = (a, b) => { const thing = st.ereMode === 'lung' ? 'lung' : 'air', B = fieldNow(); return [ro('Exit face, ratio to 0 T', a && b ? val(ratio(b.exit, a.exit), 1, 2) : '–', a && b ? '×' : '', a && b ? b.o.gap + ' cm of ' + thing + ', ' + unc(ratio(b.exit, a.exit), 1, 2) : 'Run to measure it'), ro('Exit face with the field', b ? val(b.exitPct, 100, 1) : '–', b ? '%' : '', 'At ' + B + ' T'), ro('Exit face without it', a ? val(a.exitPct, 100, 1) : '–', a ? '%' : '', 'At 0 T'), ro('Re-entry face, ratio', a && b ? val(ratio(b.reentry, a.reentry), 1, 2) : '–', a && b ? '×' : '', a && b ? unc(ratio(b.reentry, a.reentry), 1, 2) : 'To no field')]; };
    const tilesOpposed = r => { const [s0, sB, o0, oB] = r.concat([null, null, null, null]).slice(0, 4), t = (l, a, b, k, sub) => { const q = a && b ? ratio(b[k], a[k]) : null; return ro(l, q ? val(q, 1, 2) : '–', q ? '×' : '', q ? unc(q, 1, 2) : sub); }; return [t('Two beams, left face, ratio', o0, oB, 'exit', 'Run to measure it'), t('Two beams, right face', o0, oB, 'reentry', 'To no field'), t('One beam, exit face', s0, sB, 'exit', 'To no field'), t('One beam, re-entry', s0, sB, 'reentry', 'To no field')]; };
    G.rail('Experiment', [SEG('mrl-ere-mode', [['field', 'Against field strength'], ['cavity', 'Against cavity size'], ['lung', 'Lung'], ['opposed', 'Opposed beams']], st.ereMode, v => { st.ereMode = v; saveState(); drawCtl(); resetOut(); setBench(); }, 'Experiment'), ctl]);
    function resetOut() {
      run.cancel(run.ready); BL.clear(out); out.appendChild(P('Press “Run the Monte Carlo”. The runs go one after another; the numbers and the chart fill in as each finishes.', 'small muted'));
      picture(st.ereMode === 'opposed').set(st.ereMode === 'opposed' ? { label: 'Dose at the faces of the gap', empty: 'Press “Run the Monte Carlo” to measure it.' } : { x: { label: '', min: 0, max: 1 }, series: [], empty: 'Press “Run the Monte Carlo” to measure it.' }); blank(); G.show(0);
    }
    function drawCtl() {
      BL.clear(ctl);
      const gapIn = min => numField('mrl-ere-gap', 'Gap of air', 'cm', st.gap, 0.5, min, 10, v => { st.gap = v; saveState(); resetOut(); setBench(); });
      if (st.ereMode === 'field') { ctl.appendChild(gapIn(0.2)); return; }
      const key = st.ereMode === 'cavity' ? 'ereB' : st.ereMode === 'lung' ? 'lungB' : 'opB';
      ctl.appendChild(SEG('mrl-ere-b', [-1.5].concat(FIELDS).map(f => [f, String(f).replace('-', '−') + ' T']), st[key], v => { st[key] = +v; saveState(); resetOut(); setBench(); }, 'Field'));
      if (st.ereMode === 'opposed') ctl.appendChild(gapIn(0.5));
    }
    function jobsFor() {
      const mode = st.ereMode, jobs = [], mk = (label, o, kind) => jobs.push({ label: label, scene: (kind === 'opp' ? opposedScene : ereScene)(o), analyse: W => Object.assign(analyseERE(W), { o: o, label: label }) });
      if (mode === 'field') for (const B of [0, 0.35, 0.5, 1, 1.5, 3]) mk(B + ' T', { B: B, gap: st.gap });
      else if (mode === 'cavity') for (const g of [0.3, 1, 2.5, 5, 10]) for (const B of [0, st.ereB]) mk(g + ' cm gap, ' + B + ' T', { B: B, gap: g });
      else if (mode === 'lung') for (const g of [1, 3, 8]) for (const B of [0, st.lungB]) mk(g + ' cm lung, ' + B + ' T', { B: B, gap: g, gapMat: 'lung' });
      else for (const o of [{ B: 0, kind: 'one' }, { B: st.opB, kind: 'one' }, { B: 0, kind: 'opp' }, { B: st.opB, kind: 'opp' }]) mk((o.kind === 'opp' ? 'two opposed beams, ' : 'one beam, ') + o.B + ' T', { B: o.B, gap: st.gap, slab: 8 }, o.kind);
      return jobs;
    }
    const prE = S2.predict({ id: 'mrl-predict-ere', prompt: 'Predict by what factor the dose at the exit face of the slab rises at 1.5 T compared with no field (5 cm air gap, 6 MV).', unit: '×', tolerance: 0.15, relative: true });
    G.rail('Histories', [G.histories('mrl-ere')]);
    if (prE.el) G.wb.predictSlot(prE.el);
    function render(res) {
      BL.clear(out);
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
      if (res.length === 1) G.show(1);                 // the first result only: after that the trainee may be looking at another picture
      const mode = st.ereMode, chart = picture(mode === 'opposed');
      if (mode === 'field') {
        const r0 = res[0];
        const rows = res.map(r => [r.o.B + ' T', pct(r.exitPct), fx(ratio(r.exit, r0.exit), 2), pct(r.rePct), fx(ratio(r.reentry, r0.reentry), 2)]);
        out.appendChild(table('mrl-ere-table', 'Dose at the two faces against field strength', ['Field', 'Exit face, % of maximum', 'Exit face, ratio to 0 T', 'Re-entry face, % of maximum', 'Re-entry face, ratio to 0 T'], rows, [0, 1, 1, 1, 1]));
        const series = [{ name: 'Exit face', color: '--s1', pts: res.map(r => [r.o.B, 100 * r.exitPct.v]), band: res.map(r => bandOf(r.o.B, r.exitPct)), markers: true, width: 2.5 }, { name: 'Re-entry face', color: '--s2', pts: res.map(r => [r.o.B, 100 * r.rePct.v]), band: res.map(r => bandOf(r.o.B, r.rePct)), markers: 'square', dash: [5, 3] }], g = prE.value();
        if (g > 0) series.push({ name: 'Your prediction', color: '--s1', markers: 'diamond', markerSize: 6.5, width: 0.001, pts: [[1.5, 100 * r0.exitPct.v * g]] });
        chart.set({ x: { label: 'field, T', name: 'field', unit: 'T', min: 0, max: 3 }, y: { label: 'dose at the face, % of the maximum', unit: '%', min: 0 }, series: series, legendAlways: true, label: 'Face doses against field' });
        G.strip(tilesField(r0, res.find(r => r.o.B === 1.5)));
        out.appendChild(P('The dose at the exit face climbs steeply between 0 and 0.35 T, is highest at about 0.5 to 1 T and is lower again at 3 T (the numbers are in the table): the fall at the strongest field is probably because the circles are then only a millimetre or two across, so the electrons that return land mostly closer to the surface than the 2 mm band that is read, and the dose they leave in the band is smaller (this page does not separate the causes). The dose at the far face falls with any field, because the electrons that would have carried on into the second slab are turned back to the first. One standard uncertainty is shown; the quadrature sum of the two regions is a little too large, because the two share histories.', 'small muted'));
      } else if (mode === 'cavity' || mode === 'lung') {
        const sizes = mode === 'cavity' ? [0.3, 1, 2.5, 5, 10] : [1, 3, 8], have = Math.floor(res.length / 2), pts = (key, B0) => res.filter((r, i) => (i % 2 === (B0 ? 0 : 1))).map(r => [r.o.gap, 100 * r[key].v]), bands = (key, B0) => res.filter((r, i) => (i % 2 === (B0 ? 0 : 1))).map(r => bandOf(r.o.gap, r[key]));
        const rows = [];
        for (let i = 0; i < have; i++) { const a = res[2 * i], b = res[2 * i + 1]; rows.push([sizes[i] + ' cm', pct(a.exitPct), pct(b.exitPct), fx(ratio(b.exit, a.exit), 2), pct(a.rePct), pct(b.rePct)]); }
        const B = mode === 'cavity' ? st.ereB : st.lungB;
        out.appendChild(table('mrl-ere-table', 'Dose at the two faces against thickness', [(mode === 'lung' ? 'Lung' : 'Air') + ' thickness', 'Exit, 0 T, %', 'Exit, ' + B + ' T, %', 'Exit ratio', 'Re-entry, 0 T, %', 'Re-entry, ' + B + ' T, %'], rows, [0, 1, 1, 1, 1, 1]));
        chart.set({ x: { label: (mode === 'lung' ? 'lung' : 'air') + ' thickness, cm', name: 'thickness', unit: 'cm', min: 0.1, max: 12, log: true }, y: { label: 'dose at the face, % of the maximum', unit: '%', min: 0 },
          series: [{ name: 'Exit face, ' + B + ' T', color: '--s1', pts: pts('exitPct', false), band: bands('exitPct', false), markers: true, width: 2.5 }, { name: 'Exit face, 0 T', color: '--s1', pts: pts('exitPct', true), dash: [5, 3] }, { name: 'Re-entry face, ' + B + ' T', color: '--s2', pts: pts('rePct', false), band: bands('rePct', false), markers: 'square', width: 2.5 }, { name: 'Re-entry face, 0 T', color: '--s2', pts: pts('rePct', true), dash: [5, 3] }], legendAlways: true, label: 'Face doses against cavity size' });
        if (have) G.strip(tilesSize(res[2 * have - 2], res[2 * have - 1]));
        out.appendChild(P(mode === 'cavity' ? 'A gap thinner than the circles gives the electrons nowhere to turn: in this run a 1 mm gap at 1.5 T made little difference, a 3 mm gap already gave most of the rise at the exit face, and by about 1 cm the effect no longer grew much (see the table for the numbers and their uncertainties).' : 'Lung is a quarter of the density of water, so an electron travels four times as far in it. The returning electrons are fewer than from air, because some of them are stopped in the lung, and the effect needs a thicker layer before it saturates.', 'small muted'));
      } else {
        const [s0, sB, o0, oB] = res.concat([null, null, null, null]).slice(0, 4);
        const rowsA = [];
        if (s0 && sB) { rowsA.push(['One beam: exit face', pct(sB.exitPct), fx(ratio(sB.exit, s0.exit), 2)]); rowsA.push(['One beam: re-entry face', pct(sB.rePct), fx(ratio(sB.reentry, s0.reentry), 2)]); }
        if (o0 && oB) { rowsA.push(['Two opposed beams: left face of the gap', pct(oB.exitPct), fx(ratio(oB.exit, o0.exit), 2)]); rowsA.push(['Two opposed beams: right face of the gap', pct(oB.rePct), fx(ratio(oB.reentry, o0.reentry), 2)]); }
        out.appendChild(table('mrl-ere-table', 'One beam and two opposed beams', ['Position', 'Dose with the field, % of the 0 T maximum zone', 'Ratio to the same face at 0 T'], rowsA, [0, 1, 1]));
        out.appendChild(P('With one beam the exit face gains and the re-entry face loses. A second beam from the other side swaps the two, so each face receives one half-weight beam that has gained and one that has lost: the net change is much smaller. The ratios in the last column are the test. (Each face here is read in the dose of the beams on the same bench at 0 T; the maximum zone of the opposed set-up includes both beams.)', 'small muted'));
        const bar = (name, a, b, k, col) => { const q = a && b ? ratio(b[k], a[k]) : null; return q ? { name: name, c: col, v: [q.v], t: [fx(q, 2)] } : null; };
        chart.set({ label: 'Dose with the field as a ratio to the same face at 0 T', axis: 'ratio to the same face at 0 T; dashed line: no change', brief: 'ratio to 0 T; dashed: no change', line: 1, empty: 'The first pair of runs is under way.', items: [{ name: 'Ratio', c: '--ss1' }],
          groups: [bar('One beam: exit face', s0, sB, 'exit', '--ss1'), bar('One beam: re-entry face', s0, sB, 'reentry', '--ss1'), bar('Two beams: left face', o0, oB, 'exit', '--ss2'), bar('Two beams: right face', o0, oB, 'reentry', '--ss2')].filter(Boolean) });
        G.strip(tilesOpposed(res));
      }
      out.appendChild(P('Histories: ' + fmt.count(res[res.length - 1].n) + ' per run. Uncertainties are one standard error from batches of 500 histories.', 'small dim'));
    }
    G.all('Water, a gap, water', [
      P('A 12 cm slab of water, a gap of air (or lung), and more water, in a 6 MV beam from a point source 100 cm away. The field, in tesla, is uniform and points into the slice for positive B (x right, y down), at right angles to the beam. Electrons leave the slab into the gap, circle in the field and come back. The Monte Carlo reads the dose at the exit face and the re-entry face as a share of the dose in the build-up maximum on the axis.', 'small muted')]);
    G.all('Result', [out]);
    G.all('How big is it? Published values', [pubTable('mrl-ere-pub', 'Published sizes of the electron return effect', PUB_ERE),
      P('Our slice is a different geometry from a patient: the beam crosses the gap at right angles, there is no oblique incidence, and the engine\'s point source is a strip. The size of the rise at the exit face is therefore comparable with the published range of tens of percent, not a prediction of it. The pattern, a large rise at the exit face at fields of about 0.5 T and above, a smaller one at 0.35 T, and a drop at the far face, is what the published studies describe.', 'small muted')]);
    drawCtl(); resetOut();
    bc = benchCard(G, 'On the bench: the electrons turning round', 'The bench below is the same slab and gap. Press Run on the bench and watch the electron tracks (cyan) curve back to the exit face in the gap. Without a field they leave in a straight line.', setBench());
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
  function buildProfile(G) {
    const st = G.st, out = h('div', { class: 'stack', id: 'mrl-prof-out' }), kOut = h('div', { class: 'stack' }), press = 'Press “Run the Monte Carlo”.', kPress = 'Press “Run the pencil beam”.';
    const runP = G.run('mrl-prof', { jobs: () => jobsFor(), partial: () => {}, done: render, before: () => G.show(0) });
    const maps = { a: null, b: null, max: 1 }, mapPane = (id, k, title, name, B) => ({ id: id, title: title, caption: id === 'map0' ? 'Pencil beam, no field' : 'Pencil beam, with the field', canvas: id === 'map0' ? 'mrl-map-0' : 'mrl-map-b', name: name, ratio: 0.75, opts: { world: { x0: 0, x1: 16, y0: 0, y1: 12 }, pad: { l: 6, r: 6, t: 6, b: 26 } }, draw: (c, s) => drawMap(c, s, maps[k], maps.max, kPress),
      describe: () => (maps[k] ? name + (B() ? ', ' + B() + ' T' : '') + ': the dose spreads ' + (B() ? 'more to one side of the beam than the other.' : 'equally to both sides of the beam.') : 'No map yet. ' + kPress) });
    const [geometry, dChart, pChart, sA, sB, kChart] = G.stage([geometryPane(() => profileScene({ B: st.profB, spec: st.profSpec }), { caption: 'Geometry only; the dashed line is the depth of the profile.', describe: () => fieldWords(st.profB) + '. Water phantom; the dashed line marks the depth at which the profile is read. Geometry only: no tracks are drawn.' }), { id: 'depth', title: 'Depth dose', caption: 'Depth dose on the axis', chart: true, main: true }, { id: 'cross', title: 'Profile', caption: 'Profile at 10 cm depth', chart: true },
      mapPane('map0', 'a', 'Pencil beam', 'Dose map of a pencil beam, no field', () => 0), mapPane('mapB', 'b', 'With the field', 'Dose map of a pencil beam, with the field', () => (maps.b ? maps.b.B : st.kn)), { id: 'centre', title: 'Its centre', caption: 'The centre of the dose of the pencil beam against depth', chart: true }], 'two');
    G.rail('Strip beam', [SEG('mrl-prof-b', [[-1.5, '−1.5 T (out of slice)'], [0.35, '0.35 T'], [1.5, '1.5 T (into slice)'], [3, '3 T']], st.profB, v => { st.profB = +v; saveState(); invalidate(); }, 'Field'),
      SEG('mrl-prof-spec', [['mv6', '6 MV'], ['fff6', '6 MV, no flattening filter']], st.profSpec, v => { st.profSpec = v; saveState(); invalidate(); }, 'Beam')]);
    const tilesP = (a, b) => { const q = (k, f, d) => { if (!a) return ['–', '']; const se = Math.hypot(a[k + 'Se'], b[k + 'Se']) * f; return [fmt.fix((b[k] - a[k]) * f, d), '± ' + fmt.fix(se, se < 0.05 ? d + 1 : d)]; }, c = q('centre', 10, 1), d = q('d90', 10, 1), e = q('dd10', 1, 1), w = q('width', 10, 1);
      return [ro('Sideways shift of the profile', c[0], a ? 'mm' : '', c[1] ? c[1] + ', one standard error' : 'Run to measure it'), ro('90% build-up depth', d[0], a ? 'mm' : '', d[1] ? 'Change, ' + d[1] : 'Change with the field'), ro('Dose at 10 cm', e[0], a ? 'points' : '', e[1] ? 'Change, ' + e[1] : 'Change with the field'), ro('Width at half height', w[0], a ? 'mm' : '', w[1] ? 'Change, ' + w[1] : 'Change with the field')]; };
    function invalidate() {
      geometry.redraw(); geometry.say(); runP.cancel(); for (const ch of [dChart, pChart]) ch.set({ series: [], empty: 'Settings changed. Run again.' });
      BL.clear(out); out.appendChild(P('Settings changed. Previous results cleared; run again for the current beam and signed field.', 'small muted')); if (!jobTok) { G.strip(tilesP(null)); G.show(0); }
    }
    const jobsFor = () => { const jobs = [], n = nOf(st) / 4; for (const B of [0, st.profB]) for (let k = 0; k < 4; k++) jobs.push({ label: (B || 'no') + ' T, group ' + (k + 1), scene: profileScene({ B: B, spec: st.profSpec }), n: n, analyse: W => Object.assign(analyseProfile(W), { B: B }) }); return jobs; };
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
      out.appendChild(table('mrl-prof-table', 'What the field changes in depth dose and profile', ['Quantity', '0 T', st.profB + ' T', 'Change'], rows, [0, 1, 1, 1]));
      out.appendChild(P('Histories: ' + fmt.count(a.n) + ' at 0 T and ' + fmt.count(b.n) + ' with the field, each in ' + a.chunks + ' groups; the ± is the standard error of the mean of the groups. With positive field into the bench, an electron initially moving right curves towards increasing y; reversing the field reverses that bend. The profile uses the engine y coordinate; the “left” and “right” penumbrae are the two ends of the profile (low and high y). The 2D engine gives the shift in the plane at right angles to the field.', 'small muted'));
      out.appendChild(P('Compare the shift and the shortened build-up with the published values below. The depth of the maximum, and the fall in dose at 10 cm, depend on the spectrum: this program\'s 6 MV spectrum is not the 7 MV beam of the published machine, so agreement in size is what to look for.', 'small muted'));
      G.strip(tilesP(a, b)); G.show(1);
    }
    const kjobs = () => { const kn = st.kn; return [0, kn].map(B => ({ label: (B || 'no') + ' T', scene: kernelScene({ B: B }), analyse: W => Object.assign(analyseKernel(W), { B: B }) })); };
    const runK = G.run('mrl-ker', { second: true, label: 'Run the pencil beam', name: 'Pencil-beam run', jobs: kjobs, partial: () => {}, done: renderKernel, before: () => G.show(3) });
    G.rail('Pencil-beam kernel', [SEG('mrl-ker-b', [[0.35, '0.35 T'], [1.5, '1.5 T'], [3, '3 T']], st.kn, v => { st.kn = +v; saveState(); }, 'Field'), runK.el]);
    G.rail('Histories', [G.histories('mrl-prof')]);
    function renderKernel(res) {
      const a = res.find(r => r.B === 0), b = res.find(r => r.B !== 0);
      maps.a = a; maps.b = b; maps.max = Math.max(...a.map); sA.redraw(); sA.say(); sB.redraw(); sB.say();
      const cs = r => r.cent.filter(p => isFinite(p[1]) && p[2] > 0.03 * Math.max(...r.cent.map(q => q[2])));
      const at = (r, d) => { const p = r.cent[Math.round(d / r.hh - 0.5)]; return p ? p[1] : NaN; };
      kChart.set({ x: { label: 'depth, cm', name: 'depth', unit: 'cm', min: 0, max: 16 }, y: { label: 'centre of the dose across the beam, mm', unit: 'mm' }, series: [{ name: '0 T', color: '--s1', pts: cs(a).map(p => [p[0], 10 * p[1]]) }, { name: b.B + ' T', color: '--s2', pts: cs(b).map(p => [p[0], 10 * p[1]]), width: 2.4 }], legendAlways: true, label: 'Centre of the dose against depth' });
      const c4 = [[b, 6], [b, 2], [a, 6], [a, 2]].map(q => ro('Centre at ' + q[1] + ' cm, ' + q[0].B + ' T', fmt.fix(10 * at(q[0], q[1]), 2), 'mm', q[0].B ? 'Across the beam' : 'No field'));
      G.strip(c4); BL.clear(kOut);
      kOut.appendChild(table('mrl-ker-table', 'Centre of the dose across the beam, mm', ['Depth', '0 T', b.B + ' T'], [[2, '2 cm'], [6, '6 cm']].map(q => [q[1], fmt.fix(10 * at(a, q[0]), 2), fmt.fix(10 * at(b, q[0]), 2)]), [0, 1, 1]));
      kOut.appendChild(P('Histories: ' + fmt.count(a.n) + ' per run. The centre is the dose-weighted mean position across the beam in each column of cells (0.1 cm wide), shown where the column holds at least 3% of the largest column dose; it is noisy at the deepest columns.', 'small dim'));
      G.show(3);
    }
    G.all('A strip beam in water, with and without the field', [
      P('A 5 cm strip from a point source at 100 cm, as on the bench experiment “A photon beam in a magnetic field”. Two runs, 0 T and the field you choose, each in four groups of histories so that the scatter between groups gives the uncertainty. The depth dose is read on the axis, the profile at 10 cm depth.', 'small muted')]);
    G.all('Numbers from the runs', [out]);
    G.all('The dose kernel: where the dose from one narrow beam goes', [
      P('A pencil beam 3 mm wide enters water from the left. Without a field the dose spreads equally up and down the screen. With the field the electrons set moving by the photons are turned the same way, so the dose around the beam is skewed: the centre of the dose drifts to one side as the depth increases. This is the tilted, asymmetric point-spread of dose that a treatment planning system for an MR-linac has to model.', 'small muted'), kOut]);
    G.all('Published values for a 1.5 T beam', [pubTable('mrl-prof-pub', 'Published values for a 1.5 T beam', PUB_PROF)]);
    // the model the rest of the program uses for this machine
    const mdl = BL.beams && BL.beams.get('x7mrl');
    const mrows = [];
    if (mdl) {
      let q = ''; try { q = mdl.quality ? 'TPR20,10 ' + fmt.fix(mdl.quality.tpr2010, 3) + ', %dd(10)x ' + fmt.fix(mdl.quality.dd10x, 1) : ''; } catch (e) { q = ''; }
      let dm = NaN, d10 = NaN; try { dm = mdl.dmax(10); d10 = mdl.pdd(10, 10, mdl.ssd0); } catch (e) { /* not available */ }
      mrows.push([mdl.name + (mdl.machine ? ', ' + mdl.machine : ''), 'Depth of maximum ' + fmt.fix(dm, 2) + ' cm (10 × 10 cm²); dose at 10 cm ' + fmt.fix(d10, 1) + '%; ' + q, 'Powers 2022: TPR20,10 0.705 (0.704 in Snyder 2020); Woodings 2021: maximum at 1.3 cm (1.30 cm in Graves 2019), 70.1% at 10 cm']);
    }
    G.all('The program\'s beam model for the generic 1.5 T MR-linac', [mdl ? table('mrl-model', 'The beam model, and published values', ['Model', 'What it gives, read at run time', 'Published, full text'], mrows) : P('The beam model for this machine is not loaded.', 'small muted'),
      P('The beam model gives symmetric profiles through the interface: it does not carry the sideways shift and the lopsided penumbra of the field. These are what the Monte Carlo above shows.', 'small muted')]);
    kOut.appendChild(P('No map yet. ' + kPress, 'small muted')); out.appendChild(P('No runs yet. ' + press, 'small muted'));
    G.strip(tilesP(null)); for (const ch of [dChart, pChart]) ch.set({ x: { label: '', min: 0, max: 1 }, series: [], empty: press }); kChart.set({ x: { label: '', min: 0, max: 1 }, series: [], empty: kPress });
  }
  function drawMap(c, s, r, vmax, press) {
    if (!r) { s.text('No map yet.', s.w / 2, s.h / 2 - U().px(9), { align: 'center', baseline: 'middle', color: BL.css('--screen-dim'), halo: false }); s.text(press, s.w / 2, s.h / 2 + U().px(9), { align: 'center', baseline: 'middle', color: BL.css('--screen-dim'), halo: false }); return; }
    const sq = new Float32Array(r.map.length), vm = vmax || 1;
    for (let i = 0; i < sq.length; i++) sq[i] = Math.sqrt(Math.max(0, r.map[i]) / vm);
    s.image({ nx: r.nx, ny: r.ny, x0: r.hh / 2, y0: r.hh / 2, dx: r.hh, dy: r.hh, v: sq }, U().colormap('dose'), { min: 0, max: 1, alpha: t => Math.min(1, 0.15 + 3 * t) });
    s.text((r.B ? r.B + ' T. ' : 'No field. ') + 'Beam in from the left', 12, 18); s.text('depth', s.w - 10, s.h - 8, { align: 'right' }); s.scaleBar({ x: 12, y: s.h - 10, maxPx: 70, unit: 'cm' });
  }

  // the dose along the exit face (last 2 mm of the slab): a row of cells across the bench, positions from the axis
  function faceLine(W, sc) {
    const g = sc.geo, hh = W.h, xs = g.bolus > 0 ? g.S : g.xe, ix = Math.max(0, Math.round(xs / hh) - 2), ix1 = Math.round(xs / hh), out = [], n = W.nPrim || 1;
    for (let iy = 0; iy < W.ny; iy++) { let e = 0, m = 0; for (let k = ix; k < ix1; k++) { const i = iy * W.nx + k, rho = BL.B.MATS[W.mat[i]].rho; e += W.edep[i]; m += rho * hh * hh; } out.push([(iy + 0.5) * hh - g.cy, m ? e / m * PGY / n : NaN]); }
    return out;
  }
  mrl.faceLine = faceLine;

  // ---------- 4. electron streaming and out-of-field dose ----------
  function buildStreaming(G) {
    const st = G.st, out = h('div', { class: 'stack', id: 'mrl-str-out' }), press = 'Press “Run the Monte Carlo”.';
    G.run('mrl-str', { jobs: () => jobsFor(), partial: () => {}, done: render, before: () => G.show(0) });
    const [, ch1, ch2] = G.stage([geometryPane(() => Object.assign(ereScene({ B: 1.5, gap: 10 }), { beside: true })), { id: 'exit', title: 'Dose beside the field', short: 'Dose', caption: 'Dose along the exit face, outside the field', chart: true, main: true }, { id: 'bolus', title: 'With bolus', short: 'Bolus', caption: 'The same face with a layer of bolus over it', chart: true }], 'two');
    const tiles = res => { const g = (B, b) => res && res.find(r => r.B === B && r.bolus === b), t = (l, r, k, d, sub) => { const q = r ? ratio(r[k], r.max) : null; return ro(l, q ? val(q, 100, d) : '–', q ? '%' : '', q ? sub + ', ± ' + fmt.fix(100 * q.v * q.rel, d) : sub); };
      return [t('Dose beside the field, 1.5 T', g(1.5, 0), 'outR', 2, 'High-y side'), t('Low-y side, 1.5 T', g(1.5, 0), 'outL', 2, '3 to 6 mm out'), t('High-y side, no field', g(0, 0), 'outR', 2, '3 to 6 mm out'), t('High-y side, 1 cm of bolus', g(1.5, 1), 'outR', 2, 'At 1.5 T')]; };
    const jobsFor = () => {
      const cfg = [[0, 0], [0.35, 0], [1.5, 0], [3, 0], [1.5, 0.5], [1.5, 1]], jobs = [];
      for (const c of cfg) { const sc = ereScene({ B: c[0], gap: 10, bolus: c[1] }); jobs.push({ label: c[0] + ' T, bolus ' + c[1] + ' cm', scene: sc, analyse: W => Object.assign(analyseERE(W), { B: c[0], bolus: c[1], face: faceLine(W, sc) }) }); }
      return jobs;
    };
    function smooth3(p) { return p.map((q, i) => { let s = 0, w = 0; for (let j = i - 1; j <= i + 1; j++) if (p[j] && isFinite(p[j][1])) { const k = j === i ? 2 : 1; s += p[j][1] * k; w += k; } return [q[0], s / w]; }); }
    G.rail('Histories', [G.histories('mrl-str')]);
    G.all('Electrons leaving the patient', [
      P('Electrons that leave the surface of the patient into air are turned by the field and come back to the surface, displaced sideways by up to about two circle radii. Near the beam edge that puts dose outside the field. On this page the exit face of a 12 cm slab faces a wide gap of air. The Monte Carlo reads the dose in the last 2 mm of water beside the field edge, on both sides, and then does it again with a layer of bolus over the surface.', 'small muted'),
      U().callout('warn', h('div', null,
      PH('<b>What this 2D model cannot show.</b> In a real MR-linac the field points along the patient, in the head-to-foot direction, and the electrons that leave the surface in air also travel <i>along</i> the field: they move in helices and can deposit dose many centimetres away along the body, outside the plane of the beam. The engine\'s world is a slice that is uniform along that direction, so the electrons\' motion along the field is invisible. What the slice does show is the circle, seen end on: how far sideways the electrons return and how much dose they put on the surface. The published statement of streaming in air is qualitative: electrons spiral along the field and deposit dose in the head-foot direction (Roberts 2021, full text).', 'small')))]);
    G.all('Numbers from the runs', [out]);
    G.all('Why bolus helps', [
      PH('Bolus is a layer of tissue-equivalent material on the skin. The returning electrons deposit their dose in the first millimetres of whatever surface they meet. With bolus on, that surface is the bolus, not the skin, and the skin lies a centimetre or so inside, in dose that is close to the ordinary dose at that depth. The price is that the bolus must lie smoothly on the skin: an air gap under it is a new cavity in which the electrons turn again, which is the reason the published practice is to remove air gaps in solid phantoms (Roberts 2021, full text).')]);
    G.all('Published values', [pubTable('mrl-str-pub', 'Published out-of-field doses', [
      ['Largest simulated out-of-field skin dose on surfaces perpendicular to the field, in panels 5 cm from the beam edge: 3.77 ± 0.01% of the photon dose maximum in water at 1.5 T, and 3.55 ± 0.01% at 0.35 T', 'Monte Carlo of the spiralling electrons that come from the head of the machine (a 7 MV beam, mostly 10 × 10 cm²)', 'full', ['malkov2019']],
      ['Electrons spiral along the field, mainly at oblique surfaces, and deposit dose in the head-foot direction', 'qualitative statement', 'full', ['roberts2021']]]),
      P('Those out-of-field electrons come from the head of the machine and from the air, and travel along the field lines out of the plane of the beam. This page\'s slab has no head and no third dimension: what it shows is the other part, the electrons that leave the patient\'s own exit surface and return beside the field edge. Do not compare the percentages directly.', 'small muted')]);
    benchCard(G, 'On the bench: the circles beside the field edge', 'The same slab with a 10 cm gap of air at 1.5 T. Press Run on the bench and watch the tracks that leave the surface: they curve and return to the exit face displaced sideways. The charts above would otherwise be the only evidence.', ereScene({ B: 1.5, gap: 10 }));
    for (const ch of [ch1, ch2]) ch.set({ x: { label: '', min: 0, max: 1 }, series: [], empty: press });
    out.appendChild(P('No runs yet. ' + press, 'small muted')); G.strip(tiles(null));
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
      out.appendChild(table('mrl-str-table', 'Dose beside the field and in the skin', ['Field', 'Bolus', 'Dose 3 to 6 mm beyond the edge, low-y side, %', '... high-y side, %', 'Dose in the skin inside the field, %'], rows, [0, 0, 1, 1, 1]));
      out.appendChild(P('All as a percentage of the 0 T dose in the maximum zone of the same run. The two sides are not equal with the field on: the electrons are turned one way. Histories: ' + fmt.count(ref.n) + ' per run.', 'small dim'));
      G.strip(tiles(res)); G.show(1);
    }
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
  const ORIENT = [['par', 'Axis parallel to the field'], ['perpy', 'Axis across the beam'], ['perpx', 'Axis along the beam']];
  // the three chambers side by side, each as its run is built: the wall, the cavity and the electrode in water, with the result under it once there is one
  function drawChambers(c, s, B, ph, words) {
    const px = U().px, ink = BL.css('--screen-ink'), dim = BL.css('--screen-dim'), COL = { graphite: '--screen-dim', air: '--screen', aluminium: '--ss3' }, colW = s.w / 3, hd = { size: 13, weight: 600 };
    const names = ORIENT.map(o => wrap(s, o[1], colW - 16, hd)), top = 8 + Math.max.apply(null, names.map(n => n.length)) * px(17) + 4, bottom = px(words.some(Boolean) ? 24 : 6) + px(26), q = Math.max(60, Math.min(colW - px(20), s.h - top - bottom)), k = q / 3.4, up = Math.max(0, (s.h - top - q - bottom) / 2 - px(4));
    ORIENT.forEach((o, i) => {
      const sc = chamberScene({ B: B, orient: o[0] }), cx = sc.geo.cx, cy = sc.geo.cy, x0 = colW * (i + 0.5) - q / 2, y0 = top + up, X1 = x => x0 + (x - cx + 1.7) * k, Y1 = y => y0 + (y - cy + 1.7) * k;
      names[i].forEach((t, n) => s.text(t, colW * (i + 0.5), up + 8 + px(13) + n * px(17), Object.assign({ align: 'center', color: ink, halo: false }, hd)));
      c.save(); c.beginPath(); c.rect(x0, y0, q, q); c.clip(); c.save(); c.fillStyle = BL.css('--water'); c.globalAlpha = 0.34; c.fillRect(x0, y0, q, q); c.restore();
      for (const op of sc.ops) {
        if (op[0] !== 'mat' && op[0] !== 'disc') continue;
        c.fillStyle = BL.css(COL[op[1]] || '--screen-2'); c.beginPath();
        if (op[0] === 'disc') c.arc(X1(op[2]), Y1(op[3]), op[4] * k, 0, TWO_PI); else c.rect(X1(op[2]), Y1(op[4]), (op[3] - op[2]) * k, (op[5] - op[4]) * k);
        c.fill();
      }
      for (const u of [-1.25, 1.25]) for (const v of [-1.25, 1.25]) fieldMark(c, X1(cx + u), Y1(cy + v), Math.min(px(5), k * 0.2), B, dim);
      c.restore(); c.strokeStyle = BL.css('--screen-line'); c.lineWidth = 1; c.strokeRect(Math.round(x0) + 0.5, Math.round(y0) + 0.5, Math.round(q), Math.round(q));
      for (const v of [-0.5, 0, 0.5]) s.arrow(x0 + 3, Y1(cy + v), x0 + 3 + Math.min(px(26), q * 0.2), Y1(cy + v), { color: BL.css('--lamp'), width: 2 });
      if (words[i]) s.text(words[i], colW * (i + 0.5), y0 + q + px(16), { align: 'center', mono: true, size: 13, color: ink, halo: false });
    });
    const key = [['--screen-dim', 'graphite wall'], ['--screen', 'air cavity'], ['--ss3', 'aluminium electrode']], tw = key.reduce((a, t) => a + s.textWidth(t[1]) + 36, 0); let x = Math.max(8, (s.w - tw) / 2); const y = Math.min(s.h - px(8), up + top + q + bottom - px(6));
    for (const t of key) { c.fillStyle = BL.css(t[0]); c.strokeStyle = dim; c.fillRect(x, y - 10, 12, 10); c.strokeRect(x + 0.5, y - 9.5, 11, 9); s.text(t[1], x + 18, y, { color: ink, halo: false }); x += s.textWidth(t[1]) + 36; }
  }
  function buildChamber(G) {
    const st = G.st, out = h('div', { class: 'stack', id: 'mrl-ch-out' }), outG = h('div', { class: 'stack', id: 'mrl-gap-out' }), calc = h('div', { class: 'stack' });
    let words = ['', '', ''], drawnB = 0;
    G.run('mrl-ch', { jobs: () => { drawnB = st.chB; words = ['', '', '']; pic.redraw(); return jobsFor(); }, partial: render, done: render, name: 'Chamber run' });
    const [pic] = G.stage([{ id: 'chambers', title: 'The three chambers, to scale, in water', canvas: 'mrl-chambers', name: 'Three ionisation chambers in water in a magnetic field', ratio: 0.72, draw: (c, s) => drawChambers(c, s, words.some(Boolean) ? drawnB : st.chB, 'water', words),
      describe: () => ORIENT.map((o, i) => o[1] + (words[i] ? ': ' + words[i] : '')).join('. ') + '. Field ' + fieldWords(st.chB) + '.' }]);
    G.rail('Chamber', [SEG('mrl-ch-b', [[0.35, '0.35 T'], [1.5, '1.5 T'], [3, '3 T']], st.chB, v => { st.chB = +v; saveState(); if (!words.some(Boolean)) { pic.redraw(); pic.say(); } }, 'Field')]);
    const ors = ORIENT;
    const jobsFor = () => { const jobs = []; for (const o of ors) for (const B of [0, st.chB]) jobs.push({ label: o[1] + ', ' + B + ' T', scene: chamberScene({ B: B, orient: o[0] }), analyse: W => Object.assign(analyseChamber(W), { B: B, orient: o[0], name: o[1] }) }); return jobs; };
    let ratios = [null, null, null], dose = null;
    const strip = () => { const t = (i, l) => { const q = ratios[i]; return ro(l, q ? val(q, 1, 3) : '–', '', q ? unc(q, 1, 3) : i ? 'Field to no field' : 'Run to measure it'); };
      G.strip([t(0, 'Response ratio, axis parallel to the field'), t(1, 'Across the beam'), t(2, 'Along the beam')].concat(dose ? [ro('Dose to water', fmt.fix(dose[0], 4), 'Gy', fmt.fix(dose[1], 4) + ' Gy, field ignored')] : [])); };
    function render(res) {
      BL.clear(out);
      const rows = []; ratios = [null, null, null];
      ors.forEach((o, i) => {
        const a = res.find(r => r.orient === o[0] && r.B === 0), b = res.find(r => r.orient === o[0] && r.B !== 0);
        if (!a) return;
        if (!b) { rows.push([o[1], fx(a.resp, 3), '…', '…', '…']); return; }
        const rr = ratio({ d: b.resp.v, rel: b.resp.rel }, { d: a.resp.v, rel: a.resp.rel }), kb = { v: 1 / rr.v, rel: rr.rel };
        rows.push([o[1], fx(a.resp, 3), fx(b.resp, 3), fx(rr, 3), fx(kb, 3)]); ratios[i] = rr; words[i] = 'ratio ' + fx(rr, 3);
      });
      out.appendChild(rows.length ? table('mrl-ch-table', 'Response of the three chambers with and without the field', ['Chamber', 'Response at 0 T', 'Response with the field', 'Ratio, field to no field', 'k_B = 1 / ratio'], rows, [0, 1, 1, 1, 1]) : P('No runs yet. Press “Run the Monte Carlo”.', 'small muted'));
      if (res.length) out.appendChild(P('Histories: ' + fmt.count(res[res.length - 1].n) + ' per run. One standard uncertainty from batches; the ratio combines the two in quadrature.', 'small dim'));
      pic.redraw(); pic.say(); strip();
    }
    // the formalism
    const f = { M: 20, N: 0.054, kQ: 0.986, kB: 0.994 };
    function drawCalc() {
      const D = mrl.doseToWater(f.M, f.N, f.kQ, f.kB), D0 = mrl.doseToWater(f.M, f.N, f.kQ, 1);
      BL.clear(calc);
      calc.appendChild(U().tiles([ro('Dose to water, {D} = {M} {N_D,w} {k_Q} {k_B,Q}', fmt.fix(D, 4), 'Gy', 'With the four numbers'), ro('With {k_B} left out', fmt.fix(D0, 4), 'Gy', 'The same reading'), ro('Error from leaving it out', fmt.fix(100 * (D0 / D - 1), 2), '%', 'Of the dose')].map(t => U().tile({ label: lab(t.label), value: t.value, unit: t.unit, sub: t.sub })), { dense: true }));
      calc.appendChild(P('The numbers in the boxes are typical, not a calibration: the default k_Q and k_B are the clinical values of one commissioning paper for a PTW 30013 with its axis parallel to the field at 1.5 T (Snyder 2020, full text); N_D,w and M are made up. Put in 0.963 for k_B to see what a perpendicular chamber, uncorrected, would do.', 'small muted'));
      dose = [D, D0]; strip();
    }
    const fin = (id, k, l, unit, step, lo, hi) => numField(id, l, unit, f[k], step, lo, hi, v => { f[k] = v; drawCalc(); });
    const gjobs = () => { const jobs = []; for (const g of [0, 0.05, 0.1]) for (const B of [0, 1.5]) jobs.push({ label: (g * 10) + ' mm gap, ' + B + ' T', scene: chamberScene({ B: B, orient: 'par', phantom: 'plastic', gap: g }), analyse: W => Object.assign(analyseChamber(W), { B: B, gap: g }) }); return jobs; };
    const gap = G.run('mrl-gap', { second: true, label: 'Run the air gaps', name: 'Air-gap run', jobs: gjobs, partial: renderGap, done: renderGap, say: () => 'The air-gap runs are finished: the table is under "An air gap round the chamber".' });
    G.rail('Air gap round the chamber', [gap.el, h('p', { class: 'ui-hint', text: 'Six runs with an air shell of 0, 0.5 and 1 mm. The table is in the analysis below.' })]);
    G.rail('Histories', [G.histories('mrl-ch')]);
    G.rail('Reference dosimetry', [fin('mrl-f-M', 'M', 'Corrected reading, M', 'nC', 0.1, 0.1, 500), fin('mrl-f-N', 'N', lab('Calibration coefficient, {N_D,w}'), 'Gy/nC', 0.001, 0.001, 1), fin('mrl-f-kq', 'kQ', lab('Beam quality factor, {k_Q}'), '', 0.001, 0.8, 1.2), fin('mrl-f-kb', 'kB', lab('Field correction, {k_B,Q}'), '', 0.001, 0.8, 1.2)]);
    G.all('An ionisation chamber in the field', [
      P('A Farmer-type chamber (graphite wall, air cavity 3.1 mm in radius, aluminium electrode) in water at 5 cm depth in a 6 MV beam. The chamber response is the dose in its cavity divided by the dose to water in two bands of water at the same depth beside it. The ratio of that response with the field to the response without it is 1/k_B: the factor the field adds to the chamber correction. The field points into the slice for positive B (x right, y down), so a chamber with its axis along the field is seen end on (“parallel”); the two “perpendicular” chambers lie in the plane of the screen, across the beam and along it.', 'small muted'),
      U().callout('warn', h('div', null,
      P('Limits. The slice is uniform in the third direction, so a chamber lying in the plane is a strip of air as wide as the bench, not a cylinder of finite length, and the stem, the electrode ends and the real shape are not modelled. Treat the perpendicular results as showing the direction and the order of size of the effect, not as a value of k_B for a real chamber. Small cavities need many histories: the uncertainty of each response is shown.', 'small')))]);
    G.all('Chamber response in the field', [out]);
    G.all('Published magnetic-field correction factors, Farmer-type chambers', [table('mrl-kb', 'Published correction factors for four chambers and orientations', ['Chamber and orientation', 'k_B,Q at 1.5 T', 'k_B,Q at 0.35 T', 'Source (full text)'], KB_ROWS), P('The ranges are the lowest and highest of the values the review tabulates from separate studies; the spread between studies is itself a measure of the uncertainty. The review gives no single averaged factor. Chamber-to-chamber spread within one type was 0.13% to 0.19%.', 'small muted'), pubTable('mrl-kb-pub', 'Published findings on chambers in a field', PUB_CH)]);
    G.all('Reference dosimetry in a field', [
      PH('In a field the formalism of the usual protocols (AAPM TG-51, IAEA TRS-398, NCS-18) is kept and one factor is added: <b>D</b><sub>w</sub> = <i>M</i> · <i>N</i><sub>D,w</sub> · <i>k</i><sub>Q</sub> · <i>k</i><sub>B,Q</sub>. <i>M</i> is the corrected reading, <i>N</i><sub>D,w</sub> the calibration coefficient in the reference beam without a field, <i>k</i><sub>Q</sub> the beam quality factor, and <i>k</i><sub>B,Q</sub> the magnetic-field correction: the factor by which the chamber\'s response per unit dose to water changes when the field is on. It is the inverse of the ratio the Monte Carlo above reads. The beam quality is specified by TPR<sub>20,10</sub>, which the field leaves almost unchanged, and not by %dd(10)<sub>x</sub>, which it changes (de Pooter 2021, full text).'), calc,
      PH('<b>Why air gaps matter.</b> The electrons that carry the signal are the ones that come back to the chamber. An air layer around the chamber, or between a solid phantom and the chamber, is a cavity in which electrons turn round: it changes the fluence of electrons at the wall by a few percent for a gap of a fraction of a millimetre. Hence the recommendation to measure in water, with the sensitive volume fully immersed, and to remove air gaps in solid phantoms and gel (Roberts 2021; de Pooter 2021, full text). The test below puts a thin air shell round the chamber in a solid plastic phantom.')]);
    function renderGap(res) {
      BL.clear(outG);
      const base = res.find(r => r.gap === 0 && r.B === 0), rows = [];
      if (base) for (const g of [0, 0.05, 0.1]) { const a = res.find(r => r.gap === g && r.B === 0), b = res.find(r => r.gap === g && r.B === 1.5); rows.push([fmt.fix(g * 10, 1) + ' mm', a ? fx(ratio({ d: a.resp.v, rel: a.resp.rel }, { d: base.resp.v, rel: base.resp.rel }), 3) : '…', b ? fx(ratio({ d: b.resp.v, rel: b.resp.rel }, { d: base.resp.v, rel: base.resp.rel }), 3) : '…']); }
      outG.appendChild(base ? table('mrl-gap-table', 'Response with an air shell round the chamber', ['Air shell round the chamber', 'Response relative to no gap, 0 T', 'Response relative to no gap and no field, 1.5 T'], rows, [0, 1, 1]) : P('No runs yet. Press “Run the air gaps”.', 'small muted'));
      outG.appendChild(P('Chamber with axis parallel to the field in a plastic (polystyrene-like) phantom. The grid has cells of 0.25 mm, so the thinnest shell is two cells. A gap round a chamber is a few tenths of a millimetre in practice; the published studies above give the size for real chambers.', 'small dim'));
    }
    G.all('An air gap round the chamber', [outG]);
    render([]); renderGap([]); drawCalc();
  }

  // ---------- 6. inline against perpendicular ----------
  function buildInline(G) {
    const st = G.st, now = () => mrl.helix(st.T, st.B, st.helixA);
    const [hs] = G.stage([{ id: 'helix', title: 'The helix, from the side', canvas: 'mrl-helix', name: 'The helix of an electron in a field along its direction', ratio: 0.7, caption: 'Side view: the field lies along the dashed line. One scale in both directions.', draw: (c, s) => drawHelix(c, s, now()),
      describe: () => { const x = now(); return st.B === 0 ? 'No field: straight motion, no helix.' : 'A helix of radius ' + fmt.fix(x.radius * 10, 2) + ' mm and pitch ' + fmt.fix(x.pitch * 10, 1) + ' mm along the field.'; } }]);
    G.rail('The helix', [numField('mrl-h-T', 'Kinetic energy', 'MeV', st.T, 0.1, 0.1, 20, v => { st.T = v; update(); }),
      SEG('mrl-h-b', [0, -1.5].concat(FIELDS).map(f => [f, String(f).replace('-', '−')]), st.B, v => { st.B = +v; update(); }, 'Field, T'),
      numField('mrl-h-a', 'Angle between momentum and field', 'degrees', st.helixA, 5, 0, 90, v => { st.helixA = v; update(); })]);
    G.all('Perpendicular and inline designs', [
      PH('In a <b>perpendicular</b> (transverse) design the field is at right angles to the beam. Electrons are turned across their direction of travel, so all of the effects on the other pages arise: the return effect, the shifted profile, the skewed kernel. In an <b>inline</b> (longitudinal) design the field is along the beam. An electron moving exactly along a field is not deflected at all. One that is scattered sideways turns in a circle about the field line, with a radius <i>r</i> = <i>p</i> sin θ / (<i>eB</i>) that is small for small angles θ, and so spirals forward in a helix. The electrons are held close to the beam axis: the lateral spread of the dose (the penumbra) is reduced, and the electrons leaving the patient surface travel back along the beam instead of curving away across it, so the large exit-surface rise of the transverse design goes.'),
      PH('Longitudinal fields have their own price: the electrons produced in the air and the head of the machine are focused onto the patient along the field lines, so the dose at the surface of the patient can rise. The size of that rise is not quoted here. Which design a clinic has is fixed by the machine; the two differ in the magnet layout as well, because the beam has to pass through (or between) the magnet coils.'),
      U().callout('warn', h('div', null,
      P('The engine has only a field at right angles to the slice, that is, a transverse field. It cannot model a longitudinal field, and nothing on this site shows an inline result from the Monte Carlo. The calculator on this page is the geometry of the helix only.', 'small')))]);
    G.all('The helix, in numbers', [
      P('At a scattering angle of 20 degrees, 1 MeV and 1.5 T, the electron stays within about 1 mm of its field line; at 90 degrees (a transverse field) it needs a circle of 3 mm. Set the angle to 0 to see that an electron moving along the field goes straight on.', 'small muted')]);
    function update() {
      saveState();
      const hx = mrl.helix(st.T, st.B, st.helixA), rt = mrl.gyroradiusCm(st.T, st.B);
      const na = st.B === 0, n = (v, d) => (na ? 'not applicable' : fmt.fix(v * 10, d)), u = na ? '' : 'mm';
      G.strip([ro('Radius of the helix, {p sin θ / (eB)}', n(hx.radius, 2), u, 'At ' + st.helixA + ' degrees to the field'), ro('Pitch, forward distance per turn', n(hx.pitch, 1), u, 'Along the field'), ro('For a transverse field, radius', n(rt, 2), u, 'The same electron at 90 degrees')]);
      G.say(na ? 'No field: straight motion, no helix.' : 'At ' + st.helixA + ' degrees the electron stays within ' + fmt.fix(2 * hx.radius * 10, 2) + ' mm while it moves ' + fmt.fix(hx.pitch * 10, 1) + ' mm forward each turn.');
      hs.redraw(); hs.say();
    }
    update();
  }

  function drawHelix(c, s, hx) {
    const w = s.w, hgt = s.h;
    if (!isFinite(hx.radius)) { s.text('B = 0: straight motion, no helix', 12, 20); c.save(); c.strokeStyle = BL.css('--ss1'); c.lineWidth = 2; c.beginPath(); c.moveTo(30, hgt / 2); c.lineTo(w - 30, hgt / 2); c.stroke(); c.restore(); return; }
    c.save(); c.strokeStyle = BL.css('--screen-line'); c.lineWidth = 1; c.setLineDash([5, 4]); c.beginPath(); c.moveTo(20, hgt / 2); c.lineTo(w - 20, hgt / 2); c.stroke(); c.setLineDash([]);
    const px = U().px, ink = BL.css('--screen-ink');
    if (!(hx.pitch > 1e-6)) { const R = Math.min(hgt * 0.3, px(150)); c.restore(); c.save(); c.strokeStyle = BL.css('--ss1'); c.lineWidth = 2; c.lineCap = 'round'; c.beginPath(); c.moveTo(w / 2, hgt / 2 - R); c.lineTo(w / 2, hgt / 2 + R); c.stroke(); c.restore(); s.text('A circle across the field, seen edge on', w / 2 + 14, hgt / 2 - R * 0.6, { color: ink }); return; }
    // to scale: from two turns up to four, as many as keep the helix inside the picture
    let turns = 2; while (turns < 4 && hx.radius * (w - 60) / (turns * hx.pitch) > 0.34 * hgt) turns++;
    const L = turns * hx.pitch, sc = (w - 60) / L, rad = hx.radius * sc;
    c.strokeStyle = BL.css('--ss1'); c.lineWidth = 2; c.beginPath();
    for (let i = 0; i <= 400; i++) { const t = i / 400 * turns * TWO_PI, x = 30 + (L > 0 ? t / TWO_PI * hx.pitch * sc : i / 400 * (w - 60)), y = hgt / 2 - Math.min(hgt / 2 - 10, rad) * Math.sin(t) * (hx.direction || 1); if (i === 0) c.moveTo(x, y); else c.lineTo(x, y); }
    c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.25; c.lineWidth = 8; c.stroke(); c.restore(); c.stroke(); c.restore();
    const yd = Math.min(hgt - px(44), hgt / 2 + Math.min(hgt / 2 - 10, rad) + px(26)), xe = 30 + hx.pitch * sc, word = 'one turn, ' + fmt.fix(hx.pitch * 10, 1) + ' mm'; c.save(); c.strokeStyle = BL.css('--screen-dim'); c.lineWidth = 1; c.beginPath(); c.moveTo(30.5, yd - 5); c.lineTo(30.5, yd + 5); c.moveTo(30.5, yd); c.lineTo(xe, yd); c.moveTo(xe, yd - 5); c.lineTo(xe, yd + 5); c.stroke(); c.restore();
    s.text(word, (30 + xe) / 2, yd + px(18), { align: 'center', color: ink });
    s.arrow(hx.direction < 0 ? w - 34 : w - 94, hgt - 16, hx.direction < 0 ? w - 94 : w - 34, hgt - 16, { color: BL.css('--screen-ink') }); s.text('B', w - 24, hgt - 12);
  }

  // ---------- 7. the MR side ----------
  const GANTRY = { ang: [0, 45, 90, 135, 180, 225, 270, 315], meas: [0.996, 0.989, 1.000, 0.835, 0.903, 0.844, 1.000, 0.995], tps: [1.011, 1.002, 1.000, 0.820, 0.887, 0.821, 1.006, 1.001] };
  function buildMR(G) {
    const st = G.st, out = h('div', { class: 'stack', id: 'mrl-dist-out' }), budget = h('div', { class: 'stack' });
    const [dChart, lay, gChart] = G.stage([{ id: 'shift', title: 'Displacement', short: 'Shift', caption: 'Displacement of the image against the readout gradient', chart: true, main: true }, { id: 'machine', title: 'Machine layout', short: 'Layout', caption: 'A schematic in cross-section, not to scale', canvas: 'mrl-layout', name: 'Schematic of an MR-linac in cross-section', ratio: 0.9, draw: (c, s) => drawLayout(c, s, st.gantry), describe: () => 'The linac head at a gantry angle of ' + st.gantry + ' degrees; its beam crosses the cryostat wall, the helium vessel and the gradient coil to the patient.' },
      { id: 'output', title: 'Output and gantry', short: 'Output', caption: 'Output against gantry angle', chart: true }], 'two');
    G.rail('Image distortion', [(G.f.dB = numField('mrl-d-B', 'Field error, ΔB', 'µT', st.dB, 0.5, 0, 100, v => { st.dB = v; drawDist(); })), numField('mrl-d-G', 'Readout gradient, G', 'mT/m', st.G, 0.5, 0.5, 40, v => { st.G = v; drawDist(); }),
      SEG('mrl-d-ex', [['ppm', '2 ppm at 1.5 T'], ['fat', 'Fat-water, 3.5 ppm, 1.5 T'], ['susc', '10 µT at an air pocket']], st.mrT, v => { st.mrT = v; if (v === 'ppm') st.dB = mrl.fieldError(2, 1.5); else if (v === 'fat') st.dB = mrl.fieldError(3.5, 1.5); else st.dB = 10; G.f.dB.value = st.dB; drawDist(); }, 'Examples (typical)')]);
    G.rail('Layout of the machine', [numField('mrl-lay-a', 'Gantry angle', 'degrees', st.gantry, 15, 0, 345, v => { st.gantry = v; saveState(); lay.redraw(); lay.say(); drawOutput(); })]);
    G.all('Geometric distortion of the MR image', [
      PH('In an MR image the position of a voxel is read from its frequency. Along the readout direction a field error Δ<i>B</i> shifts the frequency exactly as a displacement Δ<i>x</i> would in the gradient <i>G</i>, so a spin is drawn at the wrong place by <b>Δx = Δ<i>B</i> / <i>G</i></b>. With Δ<i>B</i> in microtesla and <i>G</i> in millitesla per metre the answer comes out in millimetres. The error has several sources: the imperfect uniformity of the main field, the shift of the tissue by susceptibility at air and bone, the difference in resonant frequency of fat and water (a chemical shift), and the non-linearity of the gradients away from the centre.'), out,
      P('The three examples are typical orders of magnitude, not measurements of any machine: 1 ppm of 1.5 T is 1.5 µT; the fat-water shift is about 3.5 ppm; a readout gradient of a few millitesla per metre is typical of a diagnostic sequence with a moderate receiver bandwidth. The gradient sets the sensitivity: halving it doubles the shift, which is why distortion-sensitive images use strong readout gradients.', 'small muted')]);
    function drawDist() {
      saveState();
      const d = mrl.displacement(st.dB, st.G), tol = d <= 1 ? 'good' : d <= 2 ? 'accent' : d <= 4 ? 'warn' : 'bad', rss = Math.sqrt(d * d + 0.25), top = Math.max(6, 1.5 * d);
      G.strip([ro('Displacement, {ΔB / G}', fmt.fix(d, 2), 'mm', st.dB + ' µT over ' + st.G + ' mT/m'), ro('Field error in {ppm} of 1.5 {T}', fmt.fix(st.dB / 1.5, 2), 'ppm', 'Of the main field'), ro('With the alignment error', fmt.fix(rss, 2), 'mm', '0.5 mm added in quadrature')]);
      const words = d <= 1 ? 'within the 1 mm at 200 mm tolerance' : 'above the 1 mm of the 200 mm sphere test';
      G.say('A field error of ' + st.dB + ' µT moves the image by ' + fmt.fix(d, 2) + ' mm, ' + words + '.', { text: d <= 1 ? 'Within 1 mm' : 'Above 1 mm', kind: d <= 1 ? 'good' : 'warn' });
      BL.clear(out);
      out.appendChild(PH('<b>Worked.</b> Δx = ' + st.dB + ' µT ÷ ' + st.G + ' mT/m = ' + fmt.fix(d, 2) + ' mm.'));
      out.appendChild(h('div', { class: 'row' }, chip(d <= 1 ? 'within the 1 mm at 200 mm tolerance' : 'above the 1 mm of the 200 mm sphere test', tol), P('The consortium report gives a monthly geometric-fidelity tolerance of 1, 2 and 4 mm or less over spheres of 200, 300 and 400 mm diameter (Roberts 2021, full text).', 'small muted')));
      const xs = [], pts = []; for (let i = 0; i <= 100; i++) xs.push(0.5 * Math.pow(80, i / 100)); for (const g of xs) { const v = mrl.displacement(st.dB, g); if (v <= top) pts.push([g, v]); }
      dChart.set({ x: { label: 'readout gradient, mT/m', name: 'gradient', unit: 'mT/m', min: 0, max: 40 }, y: { label: 'displacement, mm', unit: 'mm', min: 0, max: top }, series: [{ name: 'Field error of ' + st.dB + ' µT', color: '--s1', width: 2.4, pts: pts }, { name: 'Tolerances over spheres of 200, 300 and 400 mm', color: '--s3', dash: [5, 4], width: 1.25, pts: [[0, 1], [40, 1], [40, NaN], [0, 2], [40, 2], [40, NaN], [0, 4], [40, 4]] }, { name: 'This gradient', color: '--s2', markers: 'circle', markerSize: 5.5, width: 0.001, pts: [[st.G, d]] }], legendAlways: true, label: 'Displacement of the image against the readout gradient' });
      BL.clear(budget);
      budget.appendChild(P('The image is the set-up reference on the day: the target is found on the MR image, and the MR image is tied to the treatment beam by a weekly test of the MR-to-MV alignment, tolerance ±0.5 mm in translation and a maximum of ±0.3 degrees in rotation (Roberts 2021, full text). Independent errors add in quadrature: the distortion above with a 0.5 mm alignment error gives ' + fmt.fix(rss, 2) + ' mm.', 'small'));
    }
    G.all('The image as a set-up reference', [budget]);
    G.all('Layout of the machine', [P('A schematic cross-section, not to scale. A cylindrical magnet and its gradient coils surround the patient; the linac is on a ring that turns round the outside, so the beam always passes through the magnet\'s outer wall on its way in. Move the gantry angle to see where the beam goes.', 'small muted'),
      PH('<b>What the structure does to the beam.</b> The beam must cross the cryostat wall, the helium vessel and the gradient coil. In the 1.5 T design in the notes this scatters about 1% of the dose at the isocentre (Woodings 2018, abstract only), the helium attenuates the beam by less than 0.9%, and the output changes a little with the angle of the gantry: when the space holds both gas and liquid helium (Roberts 2021, full text), and probably also at the weld seams of the cryostat (Riis 2023). The couch and the receiver coil are also in the beam: the couch attenuates by up to 16.5% at some angles, and an anterior coil by about 0.6% (Snyder 2020; Powers 2022, full text). Machines therefore carry a measured output against gantry angle, and the planning system is checked against it (below).'),
      P('Relative output of the 1.5 T machine against gantry angle: measured and planned, normalised to 90 degrees. The dips between 135 and 225 degrees are the posterior beams through the couch (Snyder 2020, Table 5, full text; the largest difference between the two sets was 2.76% at 225 degrees).', 'small muted')]);
    function drawOutput() {
      gChart.set({ x: { label: 'gantry angle, degrees', name: 'angle', unit: 'degrees', min: 0, max: 315 }, y: { label: 'relative output (90 degrees = 1)', min: 0.7, max: 1.05 }, series: [{ name: 'Measured', color: '--s1', pts: GANTRY.ang.map((a, i) => [a, GANTRY.meas[i]]), width: 2.4 }, { name: 'Planning system', color: '--s2', pts: GANTRY.ang.map((a, i) => [a, GANTRY.tps[i]]), dash: [5, 3] }], marks: st.gantry <= 315 ? [{ x: st.gantry, label: 'chosen' }] : [], legendAlways: true, label: 'Output against gantry angle' });
    }
    drawDist(); drawOutput();
  }
  // the machine in cross-section: the parts the beam crosses, each named in the key
  function drawLayout(c, s, deg) {
    const px = U().px, w = s.w, key = [['--screen-dim', 'outer wall (cryostat)'], ['--ss1', 'helium vessel and superconducting coils'], ['--ss3', 'gradient coil'], ['--screen-ink', 'patient and couch'], ['--lamp', 'linac head on the rotating ring']];
    const ink = BL.css('--screen-ink'), line = px(18), side = w > px(620), kw = side ? Math.max.apply(null, key.map(k => s.textWidth(k[1]))) + 34 : 0, kh = side ? 0 : key.length * line + 6;
    const cx = (w - kw) / 2, cy = (s.h - kh) / 2, R = Math.max(40, (Math.min(w - kw, s.h - kh) / 2 - 12) / 1.32), ring = (r, col, lw) => { c.strokeStyle = BL.css(col); c.lineWidth = lw * R; c.beginPath(); c.arc(cx, cy, r * R, 0, TWO_PI); c.stroke(); };
    c.save(); c.strokeStyle = BL.css('--screen-line'); c.lineWidth = 1; c.setLineDash([3, 5]); c.beginPath(); c.arc(cx, cy, R * 1.22, 0, TWO_PI); c.stroke(); c.restore();
    ring(1, '--screen-dim', 0.08); ring(0.8, '--ss1', 0.04); ring(0.62, '--ss3', 0.05);
    c.fillStyle = BL.css('--screen-2'); c.strokeStyle = ink; c.lineWidth = 1.25; c.beginPath(); c.ellipse(cx, cy - 0.02 * R, R * 0.28, R * 0.20, 0, 0, TWO_PI); c.fill(); c.stroke(); c.fillStyle = ink; c.fillRect(cx - R * 0.4, cy + R * 0.2, R * 0.8, Math.max(3, R * 0.03));
    // the beam: from the head through every ring to the isocentre
    const a = deg * Math.PI / 180, ux = Math.sin(a), uy = -Math.cos(a), hx = cx + ux * R * 1.22, hy = cy + uy * R * 1.22, lamp = BL.css('--lamp'), half = R * 0.09;
    c.save(); c.fillStyle = lamp; c.globalAlpha = 0.28; c.beginPath(); c.moveTo(hx, hy); c.lineTo(cx - uy * half - ux * R * 0.2, cy + ux * half - uy * R * 0.2); c.lineTo(cx + uy * half - ux * R * 0.2, cy - ux * half - uy * R * 0.2); c.closePath(); c.fill(); c.globalAlpha = 1; c.strokeStyle = lamp; c.lineWidth = 2; c.beginPath(); c.moveTo(hx, hy); c.lineTo(cx, cy); c.stroke(); c.beginPath(); c.arc(hx, hy, Math.max(7, R * 0.07), 0, TWO_PI); c.fill(); c.restore();
    key.forEach((k, i) => { const x = side ? w - kw + 6 : 12, y = side ? s.h / 2 + (i - (key.length - 1) / 2) * (line + 4) : s.h - kh + (i + 0.5) * line; c.fillStyle = BL.css(k[0]); c.fillRect(x, y - 5, 14, 10); s.text(k[1], x + 22, y, { baseline: 'middle', color: ink, halo: false }); });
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
  // the tolerance as a line: the zone that passes, the deviation, and the deviations tried before on this test
  function drawTolerance(c, s, r, dev, tried) {
    const px = U().px, T = r[4], ink = BL.css('--screen-ink'), dim = BL.css('--screen-dim'), ok = Math.abs(dev) <= T + 1e-9, L = px(28), W = s.w - 2 * L, y = s.h * 0.56, X1 = v => L + W * (Math.max(-2, Math.min(2, v / T)) + 2) / 4, bh = Math.min(px(70), s.h * 0.2);
    const name = wrap(s, r[1], s.w - 24, { size: 16, weight: 600 }); name.forEach((t, i) => s.text(t, s.w / 2, px(26) + i * px(21), { align: 'center', size: 16, weight: 600, color: ink, halo: false }));
    s.text(r[2] + ', tolerance ' + r[3], s.w / 2, px(26) + name.length * px(21), { align: 'center', color: dim, halo: false });
    c.save(); c.fillStyle = BL.css('--ss3'); c.globalAlpha = 0.22; c.fillRect(X1(-T), y - bh / 2, X1(T) - X1(-T), bh); c.restore();
    c.strokeStyle = BL.css('--screen-line'); c.lineWidth = 1; c.beginPath(); c.moveTo(L, y); c.lineTo(L + W, y); c.stroke();
    for (const k of [-2, -1, 0, 1, 2]) { const x = Math.round(X1(k * T)) + 0.5, edge = Math.abs(k) === 1; c.strokeStyle = edge ? BL.css('--ss3') : BL.css('--screen-line'); c.lineWidth = edge ? 2 : 1; c.beginPath(); c.moveTo(x, y - (edge ? bh / 2 : px(6))); c.lineTo(x, y + (edge ? bh / 2 : px(6))); c.stroke(); s.text((k > 0 ? '+' : k < 0 ? '−' : '') + fmt.sig(Math.abs(k * T), 2), x, y + bh / 2 + px(18), { align: 'center', mono: true, color: edge ? ink : dim, halo: false }); }
    s.text('passes', X1(0), y - bh / 2 - 8, { align: 'center', color: dim, halo: false }); s.text('deviation, in the unit of the test', s.w / 2, y + bh / 2 + px(38), { align: 'center', color: dim, halo: false });
    for (const v of tried) { c.fillStyle = dim; c.beginPath(); c.arc(X1(v), y, 3, 0, TWO_PI); c.fill(); }
    const x = X1(dev), q = px(9), col = BL.css(ok ? '--ss1' : '--ss2'); c.fillStyle = col; c.strokeStyle = BL.css('--screen'); c.lineWidth = 2; c.beginPath(); c.moveTo(x, y - q); c.lineTo(x + q, y); c.lineTo(x, y + q); c.lineTo(x - q, y); c.closePath(); c.fill(); c.stroke();
    const t = fmt.sig(dev, 3) + (Math.abs(dev) > 2 * T ? ', off this scale' : ''), tw = s.textWidth(t, { mono: true, size: 14, weight: 600 }) / 2; s.text(t, Math.max(8 + tw, Math.min(s.w - 8 - tw, x)), y - bh / 2 - px(26), { align: 'center', mono: true, size: 14, weight: 600, color: ink });
  }
  function buildQA(G) {
    const st = G.st, res = h('div', { class: 'stack', id: 'mrl-qa-res' }), tried = {};
    let val = 1, typed = false;       // the deviation counts only once the trainee has typed one: the starting 1 is not an answer
    const test = () => QA.find(x => x[0] === st.qa) || QA[0];
    const [pic] = G.stage([{ id: 'tolerance', title: 'The deviation against the tolerance', canvas: 'mrl-qa-line', name: 'The deviation against the tolerance of the test', ratio: 0.72, draw: (c, s) => drawTolerance(c, s, test(), val, tried[st.qa] || []), describe: () => { const r = test(); return r[1] + ', tolerance ' + r[3] + ': a deviation of ' + fmt.sig(val, 3) + ' is ' + (Math.abs(val) <= r[4] + 1e-9 ? 'within' : 'out of') + ' tolerance.'; } }]);
    G.rail('A result to check', [U().select({ id: 'mrl-qa-test', label: 'Test', items: QA.map(r => [r[0], r[1] + ' (' + r[2] + ', ' + r[3] + ')']), value: st.qa, onChange: v => { if (v !== st.qa) S2.step('mrl-edge', 0); st.qa = v; chk(); } }),
      numField('mrl-qa-val', 'Deviation from baseline', 'unit of the test', val, 0.1, -50, 50, v => { val = v; typed = true; const t = tried[st.qa] || (tried[st.qa] = []); t.push(v); if (t.length > 12) t.shift(); chk(); })]);
    const chk = () => {
      const r = test(); st.qa = r[0]; saveState();
      BL.clear(res);
      const ok = Math.abs(val) <= r[4] + 1e-9;
      if (typed) { const a = Math.abs(val), e = EDGE[r[0]] || (EDGE[r[0]] = {}); if (ok && a >= 0.75 * r[4] - 1e-9) e.in = true; else if (!ok && a <= 1.25 * r[4] + 1e-9) e.out = true; const ks = Object.keys(EDGE); if (ks.some(k => EDGE[k].in && EDGE[k].out)) S2.step('mrl-edge', 1); const n = Object.keys(EDGE).filter(k => EDGE[k].in && EDGE[k].out).length; S2.progress('mrl-edge', Math.min(1, n / 3), n + ' of 3 tests bracketed'); if (n >= 3) S2.step('mrl-edge', 2); if (n >= 3) S2.done('mrl-edge', { stars: S2.stars([true, n >= 5, n >= 8]), value: n, unit: 'tests' }); }
      res.appendChild(h('div', { class: 'row' }, chip(ok ? 'within tolerance' : 'out of tolerance', ok ? 'good' : 'bad'), P('A deviation of ' + fmt.sig(val, 3) + ' (in the unit of the test: percent, millimetres or degrees) against ' + r[3] + '.', 'small')));
      const n = Object.keys(EDGE).filter(k => EDGE[k].in && EDGE[k].out).length;
      G.strip([ro('Deviation, share of the tolerance', fmt.fix(100 * Math.abs(val) / r[4], 0), '%', r[1]), ro('Deviation', fmt.sig(val, 3), '', 'Percent, mm or degrees'), ro('Tolerance', r[3], '', r[2]), ro('Tests bracketed', String(n), '', 'Just inside, then just outside')]);
      G.say('A deviation of ' + fmt.sig(val, 3) + ' against ' + r[3] + ' is ' + (ok ? 'within' : 'out of') + ' tolerance.', { text: ok ? 'Within tolerance' : 'Out of tolerance', kind: ok ? 'good' : 'bad' });
      pic.redraw(); pic.say();
    };
    G.all('Check a result against a tolerance', [res]);
    G.all('QA that is particular to an MR-linac', [
      P('The beam, the leaves and the output are checked as on any linac, with tolerances set for this machine. What is new is the pair of image tests: the geometric fidelity of the MR image, and the alignment of the MR image with the treatment beam. The table lists only the tolerances of one consortium report, read in full for the 1.5 T machine (Roberts 2021, Tables II to V). Local protocols and later reports may differ.', 'small muted'),
      table('mrl-qa-table', 'Tolerances of one consortium report for the 1.5 T machine', ['Test', 'Frequency', 'Tolerance', 'Read'], QA.map(r => [r[1], r[2], r[3], FULL()])),
      P('Acceptance example from a second paper: the symmetry specification of the beam is 3%, and acceptance values of 100.4 to 100.9 (in-line) and 100.7 to 102.1 (cross-line) were found with an array detector at every 30 degrees of the gantry (Woodings 2021, full text). The 0.35 T system\'s published results (flatness and symmetry within ±2% on its acceptance, penumbra 7.8 mm measured at 5 cm depth) are results of one machine, not tolerances (Khalifa 2026, full text); take tolerances from the documents of the system.', 'small muted')]);
    chk();
  }

  // ---------- the view ----------
  const TABS = [['gyro', 'Electrons in a field'], ['ere', 'Electron return effect'], ['profile', 'Kernel and profiles'], ['streaming', 'Streaming and bolus'], ['chamber', 'Chambers'], ['inline', 'Inline designs'], ['mr', 'The MR side'], ['qa', 'QA']];
  const BUILD = { gyro: buildGyro, ere: buildERE, profile: buildProfile, streaming: buildStreaming, chamber: buildChamber, inline: buildInline, mr: buildMR, qa: buildQA };
  const PRESET = {
    gyro: { tab: 'gyro', T: 1, B: 1.5, medium: 'water' }, ere: { tab: 'ere', ereMode: 'field', gap: 5 }, cavity: { tab: 'ere', ereMode: 'cavity', ereB: 1.5 }, lung: { tab: 'ere', ereMode: 'lung', lungB: 1.5 }, opposed: { tab: 'ere', ereMode: 'opposed', opB: 1.5 },
    profile: { tab: 'profile', profB: 1.5 }, streaming: { tab: 'streaming' }, chamber: { tab: 'chamber', chB: 1.5 }, distortion: { tab: 'mr', dB: 3, G: 5, mrT: 'ppm' },
    inline: { tab: 'inline' }, qa: { tab: 'qa' },
  };
  // the set-up a page opens with when its name is pressed, and the one the list shows for the values in use
  const ROUTE = { gyro: 'gyro', profile: 'profile', streaming: 'streaming', chamber: 'chamber', inline: 'inline', mr: 'distortion', qa: 'qa' };
  const routeOf = st => (st.tab === 'ere' ? (st.ereMode === 'field' ? 'ere' : st.ereMode) : ROUTE[st.tab]);
  BL.addStyle('mrl', `
    #mrl .sym { text-transform: none; letter-spacing: 0; }
    #view[data-tier="compact"] #mrl :is(.chart-top .chart-legend > button, .ui-predict .input) { min-height: 36px; }`);
  // The page a press on its name opens keeps the values set there; a set-up from the list, a link or "Reset set-up" starts it
  // afresh. A page opened by its name, or with no set-up in the address, may so hold values that are not the set-up's: it then
  // claims no set-up's name (LOOSE: such a page's history entry, for Back), and the list or a link still starts one afresh.
  let picked = null; const LOOSE = new Set();
  const entry = () => { try { return (history.state && history.state.bl) || 0; } catch (e) { return 0; } };
  // the values each set-up of the electron return effect uses, of those its page keeps; every other set-up uses all of its page's
  const USES = { ere: ['ereMode', 'gap'], cavity: ['ereMode', 'ereB'], lung: ['ereMode', 'lungB'], opposed: ['ereMode', 'opB', 'gap'] };
  const asSetup = (id, st) => { const want = Object.assign({}, DEF, PRESET[id]); return (USES[id] || KEYS[PRESET[id].tab]).every(k => st[k] === want[k]); };
  BL.views.mrl = {
    enter(root, arg) {
      const saved = BL.store.get('mrl', {}), own = !!arg && (picked === arg || (LOOSE.has(entry()) && !!BL.navKind && BL.navKind() === 'back')); picked = null;
      const st = mrl.state = Object.assign({}, DEF, saved && typeof saved === 'object' ? saved : null);
      const odd = arg && !PRESET[arg] ? arg : ''; if (odd) arg = undefined;
      const name = arg || (BUILD[st.tab] ? routeOf(st) : 'gyro'), loose = (own || !arg) && !asSetup(name, st);
      if (loose && entry()) LOOSE.add(entry()); else LOOSE.delete(entry());
      const wb = U().workbench({ id: 'mrl', eyebrow: 'Physics lab', title: 'MR-linac lab', stage: 'screen', stageTitle: 'Pictures', missions: true,
        purpose: 'What a magnetic field at right angles to the beam does to electrons, dose, profiles and chambers: the engine’s Monte Carlo, the published values, and the MR side of the machine.',
        presets: { view: 'mrl', current: loose ? null : name },
        limits: 'The Monte Carlo is the program’s 2D engine: a slice that is uniform in the third direction, with 3D directions, one field strength at a time and a field that points into the slice for positive B (x right, y down) (transverse to the beam). It has no cryostat, couch, coil or patient surface shape, no field along the beam, and no electron motion along the field. Published values are marked “full text” when they were read in the paper and “abstract only, approximate” when they come from an abstract or a summary; where a value is typical rather than sourced it says so. A real machine is commissioned by measurement.',
        about: [P('The orbit pictures are the mean path of an electron slowing down in a uniform field, with no scattering and no delta rays. The Monte Carlo pages run the engine on a world built here, with the field set on every cell. Uncertainties are one standard error from batches of histories, and the results of a run fill in as each run finishes.'),
          h('p', { class: 'small' }, 'How the real MR-linacs are built, and what differs from this generic picture: ', h('a', { href: '#machines-ring', text: 'Treatment machines, Halcyon and Unity' }), '.')] });
      if (arg && !loose) wb.setup(arg, () => { const t = PRESET[arg].tab; for (const k of KEYS[t]) st[k] = DEF[k]; Object.assign(st, PRESET[arg]); });
      if (arg) st.tab = PRESET[arg].tab;                 // Back: the page of this address, with the values the trainee left there
      if (!BUILD[st.tab]) st.tab = 'gyro';
      saveState();
      wb.notice(BL.ui.notice({ id: 'mrl-machnote', text: BL.machines && BL.machines.notice ? BL.machines.notice : 'Machine names in the references are used only to identify the published work; the program is not affiliated with any manufacturer.' }));
      wb.topics(U().tabs({ id: 'mrl-tab', label: 'What to explore', items: TABS, value: st.tab, onChange: v => { picked = v === 'ere' ? (st.ereMode === 'field' ? 'ere' : st.ereMode) : ROUTE[v]; BL.go('mrl-' + picked); } }));
      root.appendChild(wb.root);
      BUILD[st.tab](page(wb, st));
      if (odd && BL.unknownArg) BL.unknownArg('mrl', odd);
    },
    leave() { dropAll(); },
  };
  BL.addSection('physics', 'mrl', 'MR-linac lab', 70);
  BL.addPresets('mrl', [
    { id: 'gyro', title: 'Gyroradius against energy and field, and the electron range' }, { id: 'ere', title: 'The electron return effect against field strength' }, { id: 'cavity', title: 'The return effect against cavity size' },
    { id: 'lung', title: 'Lung in a field' }, { id: 'opposed', title: 'Cancellation by opposed beams' }, { id: 'profile', title: 'Profile shift, penumbra and dose kernel' },
    { id: 'streaming', title: 'Electron streaming, out-of-field dose and bolus' }, { id: 'chamber', title: 'An ionisation chamber in a field' }, { id: 'distortion', title: 'MR geometric distortion' },
    { id: 'inline', title: 'Inline designs: the helix along the field' }, { id: 'qa', title: 'QA of an MR-linac and its tolerances' },
  ]);
})();
