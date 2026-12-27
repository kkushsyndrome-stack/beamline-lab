/* Beamline Lab proton and ion lab, the 3D particle tracks (split from particles.js, whose Tracks tab calls P.buildTracks).
 * The engine's own tracks (W.trace) for the first histories of a pencil beam on water, drawn in a 3D view (BL.gl): glowing
 * charged-particle tracks, dashed photons, a replay in the order the engine followed them and fog with distance; then many more
 * histories, untraced, for a relief of the energy deposited. The engine keeps positions in the plane of the bench only (its
 * geometry is the same along the third axis), so the tracks lie in that plane and the page says so. Without WebGL 2 the tracks
 * are drawn in 2D. A prediction asks for the depth (or the share of photons through 20 cm of water) before the run.
 *   BL.particles.trackJob(spec), BL.particles.buildTracks(ctx, lib), BL.particles.TRACK_KINDS */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt, P = BL.particles;
  if (!P) return;
  const U = () => BL.ui;
  const M = key => { const m = BL.B.MATS.find(x => x.key === (key || 'water')); if (!m) throw new Error('Unknown material: ' + key); return m; };

  // ---------- particle tracks in 3D ----------
  // The engine's own tracks (W.trace) for the first histories of a pencil beam on water, then many more histories, untraced,
  // for the energy deposited. The engine keeps positions in the plane of the bench only (its geometry is the same along the
  // third axis), so the tracks are drawn in that plane and the third dimension is used for the relief of the energy deposited.
  const TK = { p: { q: 2, name: 'Protons', key: 'tEp', min: 50, max: 250, step: 10, nDose: 4000 }, e: { q: -1, name: 'Electrons', key: 'tEe', min: 4, max: 20, step: 1, nDose: 1500 }, g: { q: 0, name: 'Photons', key: 'tEg', min: 1, max: 20, step: 1, nDose: 8000 } };
  P.TRACK_KINDS = TK;
  // trackJob({ kind: 'p' | 'e' | 'g', E (MeV), nTrack, nDose, seed }): step(ms) runs for about that long; segs() gives
  // [q, x0, y0, x1, y1, history] for every traced segment; stats() reads the quantity the page asks about
  P.trackJob = function (spec) {
    const B = BL.B, o = Object.assign({ kind: 'p', E: 150, nTrack: 40, nDose: 4000, seed: 11 }, spec), K = TK[o.kind] || TK.p;
    const L = o.kind === 'p' ? Math.ceil(P.rangeOf(o.E, 'water') * 1.15 + 2) : o.kind === 'e' ? Math.ceil(o.E * 0.6 + 3) : 30, Wd = o.kind === 'g' ? 16 : 12, hh = 0.2;
    const nx = Math.round(L / hh), ny = Math.round(Wd / hh), W = B.createWorld(nx, ny, hh, {});
    W.mat.fill(M('water').index);
    if (o.seed !== undefined) B.seed(o.seed);
    const beam = { q: K.q, E: o.E, x: 1e-6, y: Wd / 2, width: 0, angle: 0 };
    let segs = new Float32Array(6 * 4096), ns = 0, hist = 0;
    const rec = (q, x0, y0, x1, y1) => { if (6 * (ns + 1) > segs.length) { const b = new Float32Array(segs.length * 2); b.set(segs); segs = b; } const k = 6 * ns++; segs[k] = q; segs[k + 1] = x0; segs[k + 2] = y0; segs[k + 3] = x1; segs[k + 4] = y1; segs[k + 5] = hist; };
    const job = { o: o, L: L, Wd: Wd, h: hh, nx: nx, ny: ny, W: W, n: 0, done: false };
    job.step = function (ms) {
      const t0 = performance.now();
      while (job.n < o.nTrack && performance.now() - t0 < ms) { W.trace = rec; hist = job.n; B.run(W, beam, 1); W.trace = null; job.n++; }
      while (job.n >= o.nTrack && job.n < o.nTrack + o.nDose && performance.now() - t0 < ms) { const k = Math.min(40, o.nTrack + o.nDose - job.n); B.run(W, beam, k); job.n += k; }
      job.done = job.n >= o.nTrack + o.nDose;
      return job;
    };
    job.run = () => { while (!job.done) job.step(1e9); return job; };
    job.traced = () => job.n >= o.nTrack;
    job.segs = () => segs.subarray(0, 6 * ns);
    // protons: the median depth where a history's last proton step ends; electrons: the deepest point a primary electron reaches
    // (the engine follows the primary to its end before its secondaries, so its steps are the history's first unbroken chain);
    // photons: the share of histories whose first flight passes 20 cm of water
    job.stats = function () {
      const s = job.segs(), N = s.length / 6, last = new Float64Array(o.nTrack).fill(NaN), first = new Float64Array(o.nTrack).fill(NaN);
      let deep = 0, cur = -1, chain = false, ex = 0, ey = 0;
      for (let i = 0; i < N; i++) {
        const k = 6 * i, q = s[k], hI = s[k + 5];
        if (q === 2) last[hI] = s[k + 3];
        if (q === -1 && o.kind === 'e') {
          if (hI !== cur) { cur = hI; chain = true; } else if (chain && (s[k + 1] !== ex || s[k + 2] !== ey)) chain = false;
          if (chain) { deep = Math.max(deep, s[k + 1], s[k + 3]); ex = s[k + 3]; ey = s[k + 4]; }
        } else if (o.kind === 'e' && hI === cur) chain = false;
        if (q === 0 && isNaN(first[hI])) first[hI] = s[k + 3];
      }
      const ends = Array.from(last).filter(isFinite).sort((a, b) => a - b), med = ends.length ? ends[Math.floor(ends.length / 2)] : NaN;
      const fl = Array.from(first).filter(isFinite), cross = fl.length ? fl.filter(x => x >= 20 - 1e-9).length / fl.length : NaN;
      return { segments: N, medianStop: med, deepest: deep, cross: cross, nPhot: fl.length, csda: o.kind === 'p' ? P.rangeOf(o.E, 'water') : NaN, mu: o.kind === 'g' ? M('water').muRho(o.E) * M('water').rho : NaN };
    };
    return job;
  };
  P.buildTracks = function (ctx, lib) {
    const prose = lib.prose, S = ctx.S, live = ctx.live, ux = U(), G = BL.gl;
    const K = () => TK[S.tK] || TK.p, Ek = () => S[K().key];
    const status = h('span', { id: 'pt-tr-status', text: 'Press Run to start.' }), lamp = h('span', { class: 'lamp', id: 'pt-tr-lamp' }, h('i'), status);
    const bar = h('div', { class: 'bar' }, h('i', { style: 'width:0%' }));
    const tl = h('div', { class: 'wb-slot', id: 'pt-tr-tiles' }), predBox = h('div', { id: 'pt-tr-predict-box' }), explain = h('div', { id: 'pt-tr-explain' });
    const holder = h('div', { class: 'pt-tr-stage', id: 'pt-tr-stage' });
    let job = null, view = null, st2 = null, pred = null, replayOff = null, segs = null, stats = null, relief = null, built = '', counts = {};
    const N = {}, LB = {};
    const isP = () => S.tK === 'p', isE = () => S.tK === 'e';
    function makePredict() {
      BL.clear(predBox); pred = null;
      if (!ux.predict) return;
      const E = Ek();
      const spec = isP() ? { prompt: 'How deep will ' + E + ' MeV protons go in water before they stop?', unit: 'cm', tolerance: 1, format: x => fmt.fix(x, 1) }
        : isE() ? { prompt: 'How deep will the deepest of these ' + E + ' MeV electrons reach in water?', unit: 'cm', tolerance: 1, format: x => fmt.fix(x, 1) }
          : { prompt: 'What share of these ' + E + ' MeV photons will cross 20 cm of water without interacting?', unit: '%', tolerance: 10, format: x => fmt.fix(x, 0) };
      pred = ux.predict(Object.assign({ id: 'pt-tr-predict', label: 'Predict, then run' }, spec));
      predBox.appendChild(pred.el);
    }
    function observed(s) { return isP() ? s.medianStop : isE() ? s.deepest : 100 * s.cross; }
    // short, so the toolbar stays one row; the title says it in full
    function setStatus(t, on, full) { status.textContent = t; lamp.title = full || ''; lamp.classList.toggle('on', !!on); }
    // ---- the scene
    const W3 = () => (job ? { L: job.L, Wd: job.Wd } : { L: isP() ? Math.ceil(P.rangeOf(Ek(), 'water') * 1.15 + 2) : isE() ? Math.ceil(Ek() * 0.6 + 3) : 30, Wd: S.tK === 'g' ? 16 : 12 });
    function sceneBase() {
      if (!view) return;
      const g = G.geo, m4 = G.m4, d = W3(), L = d.L, Wd = d.Wd, key = [L, Wd, S.tK, Ek()].join('|');
      if (built === key) return;
      built = key;
      for (const k of ['slab', 'ticks', 'beam']) if (N[k]) { N[k].remove(); N[k] = null; }
      for (const k of Object.keys(LB)) { LB[k].remove(); delete LB[k]; }
      N.slab = view.mesh(g.box(L, 1.6, Wd), { color: '#2a5d96', alpha: 0.2, spec: [0.6, 60], rim: 0.5, order: 0, transform: m4.T(0, -0.85, 0), pick: { id: 'water', name: 'Water', weak: true, tint: false } });      // under the relief (data): its label lights up, not the slab
      const t = G.segs(), dim = G.col('--screen-dim'), lampC = G.col('--lamp');
      for (let x = 0; x <= L + 1e-9; x += 1) { const k = x % 5 === 0 ? 0.9 : 0.4; t.add([x - L / 2, 0.02, Wd / 2], [x - L / 2, 0.02, Wd / 2 - k], dim, 0.8, 1); }
      t.add([-L / 2, 0.02, Wd / 2], [L / 2, 0.02, Wd / 2], dim, 0.6, 1);
      N.ticks = view.lines(t.done(), {});
      const b = G.segs(); b.add([-L / 2 - 6, 0.05, 0], [-L / 2, 0.05, 0], lampC, 0.9, 3); N.beam = view.lines(b.done(), { add: true, glow: 0.6, pick: { id: 'source', name: 'Beam source' } });
      for (let x = 0; x <= L + 1e-9; x += 5) LB['t' + x] = view.label(x ? x + ' cm' : '0', [x - L / 2, 0, Wd / 2 + 0.8], { class: 'plain', dy: 16, priority: 1 });
      LB.beam = view.label(K().name + ', ' + Ek() + ' MeV', [-L / 2 - 6, 0.05, 0], { class: 'lamp', align: 'right', dx: -6, dy: -19, leader: true, priority: 5 });
      LB.water = view.label('Water', [L / 2 - 1, -0.8, -Wd / 2], { class: 'dim', align: 'right', priority: 1 });
      view.setHome({ target: [0, 1.5, 0], dist: 1.15 * L + 12 }); view.reset(false);
    }
    const COLS = { 2: ['--lamp', 2.2, 0.3], [-1]: ['#5fd7ff', 1.7, 0.62], 1: ['#ff7ad9', 1.7, 0.7], 0: ['#b9d4ff', 1.1, 0.45] };
    function sceneTracks() {
      if (!view || !segs) return;
      for (const k of ['p', 'e', 'pos', 'g']) if (N[k]) { N[k].remove(); N[k] = null; }
      const d = W3(), L = d.L, Wd = d.Wd, n = segs.length / 6, dt = 6 / Math.max(1, n), acc = { 2: G.segs(), [-1]: G.segs(), 1: G.segs(), 0: G.segs() };
      for (let i = 0; i < n; i++) {
        const k = 6 * i, q = segs[k], c = COLS[q] || COLS[0], A = [segs[k + 1] - L / 2, 0.06, segs[k + 2] - Wd / 2], B2 = [segs[k + 3] - L / 2, 0.06, segs[k + 4] - Wd / 2];
        (acc[q] || acc[0]).add(A, B2, G.col(c[0]), c[2], c[1], i * dt, (i + 1) * dt);
      }
      const mk = (q, extra) => (acc[q].count() ? view.lines(acc[q].done(), Object.assign({ add: true, timed: true, time: 1e9 }, extra)) : null);
      const pk = (id, name) => ({ id: id, name: name });
      N.p = mk(2, { glow: 0.8, pick: pk('tracks-p', 'Proton tracks') }); N.e = mk(-1, { glow: 0.85, pick: pk('tracks-e', 'Electron tracks') }); N.pos = mk(1, { glow: 0.85, pick: pk('tracks-pos', 'Positron tracks') }); N.g = mk(0, { glow: 0, dash: [0.5, 0.35], pick: pk('tracks-g', 'Photon tracks') });
      counts = {};
      for (let i = 0; i < n; i++) { const q = segs[6 * i], c = counts[q] || (counts[q] = { n: 0, h: new Set() }); c.n++; c.h.add(segs[6 * i + 5]); }
      replay();
    }
    let replayForced = false;      // a recorded clip runs its replay even while motion is paused: the person asked for it
    const still = () => (ux.motionPaused ? ux.motionPaused() : !!(ux.reduced && ux.reduced()));
    function replay(force) {
      if (!view || !segs) return;
      if (replayOff) { replayOff(); replayOff = null; }
      const nodes = [N.p, N.e, N.pos, N.g].filter(Boolean);
      if (still() && !force) { for (const nd of nodes) nd.set({ time: 1e9, decay: null }); return; }      // reduced motion or "Pause motion": the tracks stand complete on one frame
      replayForced = !!force;
      let t = 0; const T = 6.4;
      for (const nd of nodes) nd.set({ time: 0, decay: [0.9, 0.3] });
      replayOff = view.animate(dt => { t += dt; for (const nd of nodes) nd.set({ time: t }); if (t >= T) { for (const nd of nodes) nd.set({ time: 1e9, decay: null }); replayOff = null; return false; } return true; });
    }
    // the relief: the energy deposited in each cell, smoothed over 3 x 3 cells, as height and colour
    function sceneRelief() {
      if (!view || !job) return;
      if (N.relief) { N.relief.remove(); N.relief = null; } if (LB.peak) { LB.peak.remove(); delete LB.peak; }
      if (!S.tRelief) return;
      const nx = job.nx, ny = job.ny, e = job.W.edep, sm = new Float32Array(nx * ny);
      let mx = 0, at = 0;
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { let s = 0, c = 0; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const x = i + di, y = j + dj; if (x >= 0 && y >= 0 && x < nx && y < ny) { s += e[y * nx + x]; c++; } } const v = s / c; sm[j * nx + i] = v; if (v > mx) { mx = v; at = j * nx + i; } }
      if (!(mx > 0)) return;
      const Hh = Math.min(7, 0.45 * job.Wd), pos = [], nrm = [], uv = [], idx = [], L = job.L, Wd = job.Wd, hh = job.h;
      const ht = (i, j) => Hh * sm[Math.min(ny - 1, Math.max(0, j)) * nx + Math.min(nx - 1, Math.max(0, i))] / mx;
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const nx_ = -(ht(i + 1, j) - ht(i - 1, j)) / (2 * hh), nz_ = -(ht(i, j + 1) - ht(i, j - 1)) / (2 * hh), l = Math.hypot(nx_, 1, nz_);
        pos.push((i + 0.5) * hh - L / 2, ht(i, j) + 0.1, (j + 0.5) * hh - Wd / 2); nrm.push(nx_ / l, 1 / l, nz_ / l); uv.push((i + 0.5) / nx, (j + 0.5) / ny);
      }
      for (let j = 0; j + 1 < ny; j++) for (let i = 0; i + 1 < nx; i++) { const a = j * nx + i; idx.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1); }
      const cv = document.createElement('canvas'); cv.width = nx; cv.height = ny;
      const x = cv.getContext('2d'), im = x.createImageData(nx, ny), lut = ux.colormap('dose').lut;
      for (let k = 0; k < nx * ny; k++) { const q = Math.round(255 * Math.min(1, 0.12 + 0.88 * sm[k] / mx)); im.data[4 * k] = lut[3 * q]; im.data[4 * k + 1] = lut[3 * q + 1]; im.data[4 * k + 2] = lut[3 * q + 2]; im.data[4 * k + 3] = 255; }
      x.putImageData(im, 0, 0);
      N.relief = view.mesh({ pos: new Float32Array(pos), nrm: new Float32Array(nrm), uv: new Float32Array(uv), idx: new Uint32Array(idx) }, { mode: 'litTex', texture: cv, alpha: 0.72, spec: [0.4, 40], rim: 0.25, order: 2, cull: false, data: true, pick: { id: 'relief', name: 'Energy deposited', weak: true } });
      const px = (at % nx + 0.5) * hh - L / 2, pz = (Math.floor(at / nx) + 0.5) * hh - Wd / 2;
      LB.peak = view.label(isP() ? 'Bragg peak' : 'Most energy left here', [px, Hh + 0.3, pz], { class: isP() ? 'lamp' : null, priority: 4 });
    }
    // ---- the 2D picture when there is no WebGL: the engine's own plane, tracks over the bench
    function draw2d(c, Sg) {
      const d = W3(), L = d.L, Wd = d.Wd, dim = BL.css('--screen-dim');
      const a = Sg.toScreen(0, 0), b = Sg.toScreen(L, Wd);
      c.fillStyle = 'rgba(47,120,196,0.18)'; c.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
      if (segs) for (const q of [0, -1, 1, 2]) {
        const col = COLS[q]; c.strokeStyle = col[0].indexOf('--') === 0 ? BL.css(col[0]) : col[0]; c.globalAlpha = col[2]; c.lineWidth = col[1] * 0.7; c.setLineDash(q === 0 ? [4, 3] : []); c.beginPath();
        for (let i = 0; i < segs.length; i += 6) if (segs[i] === q) { const p0 = Sg.toScreen(segs[i + 1], segs[i + 2]), p1 = Sg.toScreen(segs[i + 3], segs[i + 4]); c.moveTo(p0[0], p0[1]); c.lineTo(p1[0], p1[1]); }
        c.stroke(); c.setLineDash([]); c.globalAlpha = 1;
      }
      Sg.axis({ edge: 'bottom', from: 0, to: L, at: Wd, step: 5, label: 'Depth in water', unit: 'cm' });
      if (!segs) Sg.text('Press Run to follow the particles into water.', Sg.w / 2, Sg.h / 2, { align: 'center', color: dim });
    }
    // ---- tiles, the explanation, the prediction
    function after() {
      stats = job.stats();
      BL.clear(tl);
      const s = stats, E = Ek(), nT = job.o.nTrack;
      tl.appendChild(ux.tile({ id: 'pt-tr-t-n', label: 'Histories traced', value: nT, unit: '', sub: fmt.int(s.segments) + ' track segments' }));
      if (isP()) {
        tl.appendChild(ux.tile({ id: 'pt-tr-t-stop', label: 'Median stopping depth', value: fmt.fix(s.medianStop, 2), unit: 'cm', sub: 'of the ' + nT + ' traced protons' }));
        tl.appendChild(ux.tile({ id: 'pt-tr-t-csda', label: 'Range in the engine’s table (CSDA)', value: fmt.fix(s.csda, 2), unit: 'cm', sub: E + ' MeV in water' }));
      } else if (isE()) {
        tl.appendChild(ux.tile({ id: 'pt-tr-t-deep', label: 'Deepest primary electron', value: fmt.fix(s.deepest, 2), unit: 'cm', sub: 'of the ' + nT + ' traced histories' }));
        tl.appendChild(ux.tile({ id: 'pt-tr-t-rule', label: 'Rule of thumb, E/2', value: fmt.fix(E / 2, 1), unit: 'cm', sub: 'practical range in water (typical)' }));
      } else {
        const se = Math.sqrt(Math.max(1e-9, s.cross * (1 - s.cross)) / Math.max(1, s.nPhot));
        tl.appendChild(ux.tile({ id: 'pt-tr-t-cross', label: 'Crossed 20 cm without interacting', value: fmt.fix(100 * s.cross, 0), unit: '%', sub: '± ' + fmt.fix(100 * se, 0) + '% (1 SD, ' + s.nPhot + ' photons)' }));
        tl.appendChild(ux.tile({ id: 'pt-tr-t-exp', label: 'Expected, e^(−20μ)', value: fmt.fix(100 * Math.exp(-20 * s.mu), 1), unit: '%', sub: 'μ = ' + fmt.sig(s.mu, 3) + ' cm⁻¹ from the engine’s table' }));
      }
      BL.clear(explain);
      const fit = isP() ? P.fitPower(Math.max(10, E * 0.5), Math.min(330, E * 1.5), 'water') : null;
      explain.appendChild(prose(isP() ? 'Protons travel almost straight and stop together: the median of the traced protons stops at ' + fmt.fix(stats.medianStop, 1) + ' cm, close to the continuous-slowing-down range of ' + fmt.fix(stats.csda, 1) + ' cm in the engine’s table. Near this energy the range rises about as the ' + fmt.fix(fit.p, 2) + ' power of the energy (fitted to the same table). The few that stop early had a nuclear collision. A proton loses the most energy per centimetre just before it stops, where it is slowest: that is the Bragg peak in the relief.'
        : isE() ? 'Electrons scatter at every step, so their tracks wander and they do not stop together. The deepest of the primary electrons reached ' + fmt.fix(stats.deepest, 1) + ' cm; about E/2 in centimetres (here ' + fmt.fix(Ek() / 2, 1) + ' cm) is a typical rule of thumb for the practical range in water. The faint dashed lines are bremsstrahlung photons, which leave the bench.'
          : 'A photon goes straight until it interacts; where it does (mostly Compton scattering at these energies) an electron sets off with part of its energy and leaves the dose. ' + fmt.fix(100 * stats.cross, 0) + '% of these crossed 20 cm without interacting, against e^(−20μ) = ' + fmt.fix(100 * Math.exp(-20 * stats.mu), 1) + '% from the engine’s attenuation coefficient; with ' + stats.nPhot + ' photons the difference is mostly chance.'));
      if (pred && (pred.state() === 'locked' || (pred.state() === 'open' && BL.$('pt-tr-predict-input') && String(BL.$('pt-tr-predict-input').value).trim() !== ''))) pred.reveal(observed(stats));
    }
    // ---- running
    function stopRun() { if (live.raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(live.raf); live.raf = 0; live.job = null; }
    function startRun() {
      stopRun();
      const k = K();
      job = P.trackJob({ kind: S.tK, E: Ek(), nTrack: S.tN, nDose: k.nDose, seed: 11 + Math.floor(Math.random() * 1000) });
      live.job = job; segs = null; built = ''; sceneBase();
      for (const key of ['p', 'e', 'pos', 'g', 'relief']) if (N[key]) { N[key].remove(); N[key] = null; }
      const tick = () => {
        if (!live.alive || live.job !== job) return;
        job.step(10);
        const tot = job.o.nTrack + job.o.nDose; bar.firstChild.style.width = (100 * job.n / tot).toFixed(0) + '%';
        if (!segs && job.traced()) { segs = job.segs(); sceneTracks(); after(); if (st2) st2.redraw(); }
        setStatus(job.traced() ? 'Relief: ' + fmt.count(job.n - job.o.nTrack) + ' of ' + fmt.count(job.o.nDose) + ' more' : 'Tracing: ' + job.n + ' of ' + job.o.nTrack, true,
          job.traced() ? 'Energy deposited: ' + fmt.count(job.n - job.o.nTrack) + ' of ' + fmt.count(job.o.nDose) + ' more histories' : 'Following the particles: ' + job.n + ' of ' + job.o.nTrack + ' histories');
        if (job.done) { live.job = null; live.raf = 0; sceneRelief(); setStatus('Done: ' + job.o.nTrack + ' traced, ' + fmt.count(job.o.nDose) + ' more', false, 'Done: ' + job.o.nTrack + ' histories traced, ' + fmt.count(job.o.nDose) + ' more for the energy deposited.'); return; }
        live.raf = requestAnimationFrame(tick);
      };
      live.raf = requestAnimationFrame(tick);
    }
    const changed = () => { stopRun(); job = null; segs = null; built = ''; for (const key of ['p', 'e', 'pos', 'g', 'relief']) if (N[key]) { N[key].remove(); N[key] = null; } sceneBase(); makePredict(); BL.clear(tl); BL.clear(explain); bar.firstChild.style.width = '0%'; setStatus('Settings changed: press Run.', false); if (st2) { st2.setWorld({ x0: -2, x1: W3().L + 1, y0: 0, y1: W3().Wd }); st2.redraw(); } };
    const eBox = h('div');
    const eField = () => { BL.clear(eBox); const k = K(); eBox.appendChild(ux.number({ id: 'pt-tr-E', label: k.name + ': energy', unit: 'MeV', min: k.min, max: k.max, step: k.step, value: Ek(), onChange: v => { S[k.key] = v; changed(); } })); };
    eField();
    ctx.rail('Particles', [ux.seg({ id: 'pt-tr-kind', label: 'Into water', items: [['p', 'Protons'], ['e', 'Electrons'], ['g', 'Photons']], value: S.tK, onChange: v => { S.tK = v; eField(); changed(); } }), eBox,
      ux.select({ id: 'pt-tr-n', label: 'Histories traced', items: [[10, '10'], [20, '20'], [40, '40'], [80, '80']], value: S.tN, numeric: true, onChange: v => { S.tN = +v; changed(); } }),
      ux.toggle({ id: 'pt-tr-relief', label: 'Relief of the energy deposited', value: S.tRelief, onChange: v => { S.tRelief = v; if (job && job.done) sceneRelief(); } })]);
    ctx.toolbar(ux.button({ id: 'pt-tr-run', label: 'Run', icon: 'play', kind: 'primary', onClick: startRun }));
    ctx.toolbar(ux.button({ id: 'pt-tr-replay', label: 'Replay', icon: 'reset', kind: 'quiet', size: 'small', onClick: () => { if (segs) replay(); else BL.toast('Run first: there are no tracks yet.'); } }));
    ctx.toolbar(h('span', { class: 'wb-status' }, lamp));
    ctx.toolbar(h('span', { class: 'sep' }));
    ctx.stage(holder);
    view = G && G.view(holder, { id: 'pt-tr-view', studio: true, hint: 'Drag to turn · Double-click to reset', aspect: 0.56, minH: 260, maxH: 560, radius: 30, dprMax: 2, camera: { target: [0, 1.5, 0], dist: 30, yaw: 16, pitch: 31, fov: 36, minDist: 6, maxDist: 200 }, fog: [24, 90, 0.55], label: 'Particle tracks in water, in 3D', vignette: 0.32 });
    // scene access: what the view lists, its viewpoints and the clip of the replay
    function access() {
      const d = () => W3(), kinds = { p: ['tracks-p', 'proton', 2], e: ['tracks-e', 'electron', -1], pos: ['tracks-pos', 'positron', 1], g: ['tracks-g', 'photon', 0] };
      view.objectInfo('source', { state: () => K().name + ', ' + Ek() + ' MeV, entering the water at depth 0' });
      view.objectInfo('water', { state: () => 'water, ' + d().L + ' cm deep, ' + d().Wd + ' cm wide', highlight: L => { if (LB.water) LB.water.set('Water', L ? 'lamp' : 'dim'); } });
      for (const k of Object.keys(kinds)) {
        const [id, word, q] = kinds[k];
        view.objectInfo(id, { state: () => { const c = counts[q]; return c ? fmt.int(c.n) + ' ' + word + ' track segments, from ' + c.h.size + ' histories' : 'none'; } });
      }
      view.objectInfo('relief', { state: () => 'energy per cell, smoothed 3 × 3; the colour carries the value' });
      view.presets(['front', 'side', 'top', { id: 'bev', label: 'Along the beam', sub: 'From the source', title: 'Look along the incident beam from its source', camera: () => ({ target: view.home.target.slice(), dist: view.home.dist, yaw: -90, pitch: 0 }) }]);
      view.clipSource({ seconds: 14, fps: 30, file: 'particle-tracks', title: 'Record the replay of the tracks as a video and save it', check: () => (segs ? null : 'Run first: there are no tracks to replay yet.'),
        start: () => replay(true), isDone: () => !replayOff, stop: () => { if (replayOff) { replayOff(); replayOff = null; for (const nd of [N.p, N.e, N.pos, N.g]) if (nd) nd.set({ time: 1e9, decay: null }); } } });
      view.enableObjects({ units: 'cm', format: p => 'depth ' + fmt.fix(p[0] + d().L / 2, 1) + ', across ' + fmt.fix(p[2] + d().Wd / 2, 1) + ', height ' + fmt.fix(p[1], 1) + ' cm', axes: 'Depth runs along the beam from the surface of the water, across runs over the bench and height is the relief of the energy deposited. The tracks lie in the plane the engine follows them in.' });
    }
    if (view) {
      access();
      if (view.gl && BL.studio && BL.studio.tracks) {
        ctx.toolbar(BL.studio.attach(view, 'pt-tr-studio', (B, scene, software) =>
          BL.studio.tracks(B, scene, software, W3)));
      }
      for (const b of view.tools('pt-tr-3d', 'particle-tracks.png')) ctx.toolbar(b);
      const offMotion = ux.onMotion ? ux.onMotion(() => { if (replayOff && !replayForced && still()) replay(); }) : null;
      live.charts.push({ destroy: () => { if (offMotion) offMotion(); if (replayOff) replayOff(); view.destroy(); } });
    }
    else {
      if (G) holder.appendChild(G.note('This browser does not offer WebGL 2, so the tracks are drawn in 2D, in the plane the engine follows them in.', { id: 'pt-tr-nogl' }));
      const cv = h('canvas', { id: 'pt-tr-2d', role: 'img', 'aria-label': 'Particle tracks in the plane of the bench' }); holder.appendChild(cv);
      st2 = ux.stage(cv, { world: { x0: -2, x1: W3().L + 1, y0: 0, y1: W3().Wd }, aspect: 0.5, minH: 220, maxH: 460, pad: { l: 10, r: 10, t: 10, b: 34 }, zoom: false, draw: draw2d });
      live.charts.push({ destroy: () => st2.destroy() });
    }
    ctx.wb.stageEl.appendChild(h('div', { class: 'wb-stage-foot' }, bar, h('span', { class: 'small', text: 'Protons amber, electrons blue, positrons pink, photons dashed. The tracks lie in the plane the engine follows them in; the relief is the energy left in each cell.' })));
    ctx.tiles(tl);
    sceneBase(); makePredict();
    BL.addStyle('pttr', '.pt-tr-stage{position:relative}.pt-tr-stage canvas#pt-tr-2d{display:block;width:100%}');
    return h('div', { class: 'wb-slot' },
      ctx.card('Predict, then run', [predBox], { id: 'pt-tr-predict-card' }),
      ctx.card('What the engine shows', [explain, prose('The tracks are the engine’s own: every step it takes is drawn. Replay shows them in the order it followed them. The Studio stand and source guide are visual aids outside the water. The relief is built from many more histories than are drawn, so that it is smooth enough to read; it is the energy deposited per cell, smoothed over 3 × 3 cells of 2 mm.')], { id: 'pt-tr-explain-card' }));
  };

})();
