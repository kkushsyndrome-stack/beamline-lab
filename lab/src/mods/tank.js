/* Beamline Lab water tank: a scanning water phantom. The trainee sets up the tank, chooses a detector and a scan, watches
 * the measurement happen, and analyses the curve, including what goes wrong in real beam scanning.
 *
 * The true dose in water comes from BL.beams (a_beams.js). Everything between that dose and the number on the screen is
 * modelled here, from physics that can be defended: volume averaging over the sensitive volume, the effective point of
 * measurement, noise, leakage, recombination, polarity, stem signal, silicon over-response, lag in a continuous scan,
 * machine output fluctuation and the reference detector, and the geometry of a tilted tank or a wrong SSD.
 * The pure functions are in BL.tank so that tests and tutorials can reproduce numbers. */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt;

  // wave 3: missions, predictions and the first-screen hint. Every call is guarded, so the page works without the framework.
  const W3 = {
    missions(list) { for (const m of list) { try { if (BL.addMission) BL.addMission(m); } catch (e) { /* the page works without missions */ } } },
    done(id, o) { try { if (BL.missions && BL.missions.complete) BL.missions.complete(id, o || {}); } catch (e) { /* ignore */ } },
    step(id, i) { try { if (BL.missions && BL.missions.step) BL.missions.step(id, i); } catch (e) { /* ignore */ } },
    progress(id, f, n) { try { if (BL.missions && BL.missions.progress) BL.missions.progress(id, f, n); } catch (e) { /* ignore */ } },
    predict(o) { try { return BL.ui && BL.ui.predict ? BL.ui.predict(o) : null; } catch (e) { return null; } },
    // a prediction about something the page can work out at once: it is revealed when the trainee locks the guess in (a click or Enter)
    predictNow(o, actualFn, onReveal) {
      const p = W3.predict(o); if (!p || !p.el || !p.el.addEventListener) return p;
      let shown = false; const reset0 = p.reset;
      p.reset = function () { shown = false; try { return reset0 ? reset0.apply(p, arguments) : undefined; } catch (e) { return undefined; } };
      const go = () => setTimeout(() => {
        if (shown) return; let g = null; try { g = W3.num(p.value()); } catch (e) { g = null; } if (g === null) return;
        let a = NaN; try { a = actualFn(); } catch (e) { a = NaN; }
        if (!isFinite(a)) return;
        try { p.reveal(a); shown = true; } catch (e) { return; }
        if (onReveal) { try { onReveal(g, a); } catch (e) { /* a mission never breaks a page */ } }
      }, 0);
      p.el.addEventListener('click', go); p.el.addEventListener('keydown', ev => { if (ev.key === 'Enter') go(); });
      return p;
    },
    celebrate(el, k) { try { if (el && BL.ui && BL.ui.celebrate) BL.ui.celebrate(el, k || 'small'); } catch (e) { /* ignore */ } },
    num(v) { return typeof v === 'number' && isFinite(v) ? v : null; },
    stars(n) { return Math.max(1, Math.min(3, n)); },
    // one quiet line under the stage: what to do now (the workbench's own hint line when it has one)
    hint(wb, id, text) { try { if (wb && typeof wb.hint === 'function') { const q = wb.hint('Try this: ' + text); if (q) { if (id) q.id = id; return q; } } } catch (e) { /* fall back to the callout */ } return W3.hintBox(wb, id, text); },
    hintBox(wb, id, text) { try { const p = h('p', { id: id, style: 'margin:0 0 12px;padding:9px 14px;border-left:3px solid var(--accent);background:var(--tint);border-radius:var(--r-s);font-size:calc(13.5px * var(--ts));line-height:1.45;color:var(--ink)' }, h('b', { text: 'Try this: ' }), text); wb.stageEl.parentNode.insertBefore(p, wb.stageEl); return p; } catch (e) { return null; } },
  };

  // ---------------------------------------------------------------- random numbers (seeded, so a scan can be repeated)
  function rng(seed) {
    let a = (seed * 2654435761 + 12345) >>> 0, spare = null;
    const u = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    for (let i = 0; i < 4; i++) u();
    return { u: u, g() { if (spare !== null) { const s = spare; spare = null; return s; } let x, y, r; do { x = 2 * u() - 1; y = 2 * u() - 1; r = x * x + y * y; } while (r >= 1 || r === 0); const f = Math.sqrt(-2 * Math.log(r) / r); spare = y * f; return x * f; } };
  }

  // ---------------------------------------------------------------- detectors: generic types with typical properties
  // r, L: radius and length of the sensitive volume (cm), axis along L. S: signal per dose (nC/Gy). inoise: electrometer
  // noise (pA per root hertz, i.e. rms current noise of a one-second average). leak: leakage (pA). gap: collecting gap
  // (cm; chambers only). pol0: intrinsic polarity effect. stem: extracameral signal as a fraction of the cavity signal when
  // the stem lies in a uniform field. over: scale of the over-response to low-energy scatter. dppExp: exponent of the
  // dose-per-pulse dependence. epom: effective point of measurement lies 0.6 r (photons) or 0.5 r (electrons) upstream when
  // the axis is across the beam. All values are typical for the type, not those of a particular product.
  const DET = {
    farmer: { id: 'farmer', name: 'Farmer-type chamber, 0.6 cm³', kind: 'cyl', ion: true, epom: true, r: 0.30, L: 2.3, vol: 0.6, S: 18, inoise: 0.03, leak: 0.01, gap: 0.25, pol0: 0.001, stem: 0.0015, over: 0, dppExp: 0, orient: 'perp',
      use: 'Reference dosimetry and large-field depth dose. Cheap, stable, hardly any energy dependence. Too long and too wide for penumbrae and small fields.' },
    thimble: { id: 'thimble', name: 'Scanning thimble chamber, 0.125 cm³', kind: 'cyl', ion: true, epom: true, r: 0.275, L: 0.65, vol: 0.125, S: 4, inoise: 0.03, leak: 0.01, gap: 0.22, pol0: 0.001, stem: 0.002, over: 0, dppExp: 0, orient: 'perp',
      use: 'The usual choice for commissioning profiles and depth doses of fields from about 4 × 4 cm² upwards.' },
    micro: { id: 'micro', name: 'Micro chamber, about 0.015 cm³', kind: 'cyl', ion: true, epom: true, r: 0.10, L: 0.5, vol: 0.0157, S: 0.5, inoise: 0.03, leak: 0.01, gap: 0.10, pol0: 0.002, stem: 0.004, over: 0, dppExp: 0, orient: 'perp',
      use: 'Penumbrae and small fields down to about 2 cm. Little signal, so noise and leakage matter; the stem and cable add a larger share of the signal.' },
    pp: { id: 'pp', name: 'Plane-parallel chamber, about 0.02 cm³', kind: 'pp', ion: true, epom: false, r: 0.25, L: 0, vol: 0.02, S: 0.6, inoise: 0.03, leak: 0.01, gap: 0.10, pol0: 0.003, stem: 0.002, over: 0, dppExp: 0, orient: 'end',
      use: 'Electron depth doses and the build-up region. Its reference point is the inside of the front window, so there is no shift to apply. Faces the beam.' },
    diode: { id: 'diode', name: 'Unshielded diode', kind: 'diode', ion: false, epom: false, r: 0.03, L: 0, vol: 0.00001, S: 10, inoise: 0.1, leak: 0.05, gap: 0, pol0: 0, stem: 0, over: 1, dppExp: 0.01, orient: 'end',
      use: 'Penumbrae, small fields and profiles. Tiny, high signal. Over-responds to low-energy scattered photons, so it reads high at depth and in large fields.' },
    sdiode: { id: 'sdiode', name: 'Shielded diode', kind: 'diode', ion: false, epom: false, r: 0.05, L: 0, vol: 0.00002, S: 10, inoise: 0.1, leak: 0.05, gap: 0, pol0: 0, stem: 0, over: 0.25, dppExp: 0.008, orient: 'end',
      use: 'Depth doses and profiles of photon beams. A thin high-atomic-number shield removes most of the low-energy over-response; the shield perturbs the field very slightly.' },
    diamond: { id: 'diamond', name: 'Synthetic diamond detector', kind: 'diode', ion: false, epom: false, r: 0.11, L: 0, vol: 0.000004, S: 1, inoise: 0.08, leak: 0.02, gap: 0, pol0: 0, stem: 0, over: 0.06, dppExp: -0.03, orient: 'end',
      use: 'Small fields and penumbrae. Nearly tissue-equivalent, so it needs little energy correction, but its sensitivity depends a little on dose rate.' },
    scint: { id: 'scint', name: 'Plastic scintillator', kind: 'cyl', ion: false, epom: false, r: 0.05, L: 0.1, vol: 0.0008, S: 0.3, inoise: 0.06, leak: 0, gap: 0, pol0: 0, stem: 0.002, over: 0, dppExp: 0, orient: 'perp',
      use: 'Small fields and penumbrae with almost no energy dependence. A fibre carries the light out, and light made in the fibre by the beam (a Cherenkov signal) must be subtracted.' },
    ideal: { id: 'ideal', name: 'Ideal point detector (for tests)', kind: 'diode', ion: false, epom: false, r: 0, L: 0, vol: 0, S: 1e9, inoise: 0, leak: 0, gap: 0, pol0: 0, stem: 0, over: 0, dppExp: 0, orient: 'end', hidden: true, use: 'A point with no noise and no perturbation. Used by the tests.' },
  };
  const DET_LIST = ['farmer', 'thimble', 'micro', 'pp', 'diode', 'sdiode', 'diamond', 'scint'];
  const ORIENT = { perp: 'Axis along inline, across the beam', perpx: 'Axis along crossline, across the beam', end: 'Axis along the beam (end-on)' };

  // The effective point of measurement: how far upstream of the centre the reading belongs (cm).
  function epomShift(det, orient, kind) { return det.epom && orient !== 'end' ? (kind === 'electron' ? 0.5 : 0.6) * det.r : 0; }

  // ---------------------------------------------------------------- quadrature nodes for volume averaging
  const kcache = {};
  function discNodes(r) {
    if (r < 0.02) return [[0, 0]];
    const K = r < 0.08 ? 1 : r < 0.2 ? 2 : 3, na = 8, out = [];
    for (let i = 0; i < K; i++) { const rho = r * Math.sqrt((i + 0.5) / K); for (let j = 0; j < na; j++) { const a = 2 * Math.PI * (j + (i % 2 ? 0.5 : 0)) / na; out.push([rho * Math.cos(a), rho * Math.sin(a)]); } }
    return out;
  }
  // Equal-weight nodes over the sensitive volume of a detector with its axis in the given orientation, and nodes along
  // the stem (beyond the cavity, along the axis). dx: crossline, dy: inline, dz: depth (towards the surface is negative).
  function kernel(detId, orient) {
    const key = detId + '|' + orient;
    if (kcache[key]) return kcache[key];
    const d = DET[detId] || DET.farmer, disc = discNodes(d.r), nl = d.L < 0.05 ? 1 : Math.min(9, Math.ceil(d.L / 0.15)), K = { dx: [], dy: [], dz: [], sx: [], sy: [], sz: [], n: 0, ns: 3, axis: orient };
    const map = (a, b, c, arr) => { // a, b in the disc plane, c along the axis
      if (orient === 'perp') { arr[0].push(a); arr[1].push(c); arr[2].push(b); } else if (orient === 'perpx') { arr[0].push(c); arr[1].push(a); arr[2].push(b); } else { arr[0].push(a); arr[1].push(b); arr[2].push(c); }
    };
    for (const p of disc) for (let k = 0; k < nl; k++) map(p[0], p[1], ((k + 0.5) / nl - 0.5) * d.L, [K.dx, K.dy, K.dz]);
    K.n = K.dx.length;
    for (let k = 0; k < 3; k++) { const c = d.L / 2 + 0.5 + k, arr = [K.sx, K.sy, K.sz]; if (orient === 'end') { arr[0].push(0); arr[1].push(0); arr[2].push(-c); } else map(0, 0, c, arr); }
    return (kcache[key] = K);
  }

  // ---------------------------------------------------------------- the beam and the machine
  const MACH = { x6: [10, 360], x6fff: [23.3, 360], x10: [10, 360], x10fff: [40, 360], x15: [10, 360], x18: [10, 360], x7mrl: [7.7, 200], co60: [1.67, 0], e6: [16.7, 360], e9: [16.7, 360], e12: [16.7, 360], e16: [16.7, 360], e20: [16.7, 360] };
  function machine(id) { const m = MACH[id] || [10, 360]; return { mur: m[0], prf: m[1], rate0: m[0] * 0.01 }; } // rate0: Gy per second per (cGy per MU)
  function beamOf(id) { return BL.beams.get(id) || BL.beams.get('x6') || BL.beams.list()[0]; }
  const energyScale = b => (b.id === 'co60' ? 1.3 : b.nominal <= 7 ? 1 : b.nominal <= 12 ? 0.8 : 0.7);

  // Water-to-air restricted (Spencer-Attix, Delta = 10 keV) stopping-power ratio against depth in an electron beam, computed by this
  // program: the engine's electron fluence spectrum in water was tallied at ten depths for beams with R50 = 2.35, 4.95 and 8.3 cm
  // (mean surface energy 2.33 R50, broad parallel beam, monoenergetic at that energy) and weighted with the engine's restricted
  // collision stopping powers for water and air (cut-off moved from 30 to 10 keV with the Moller delta-ray term; the track-end
  // term is left out). A quadratic in z/R50 was fitted at each energy (tools/t_tank_sw.mjs); the coefficients are interpolated in ln R50.
  // Largest residual of the fits 0.01. It is an estimate: the real beam has a spectrum and head scatter, and it is not the protocol fit.
  const SW = [[2.35, 1.0244, 0.1281, -0.0289], [4.95, 0.9736, 0.1345, -0.0023], [8.3, 0.9359, 0.1466, 0.0069]];
  function swAir(q, z) {
    const R = q && q.R50 > 0 ? q.R50 : 4.95, u = Math.max(0, Math.min(1.25, (z || 0) / R)), lr = Math.log(Math.max(SW[0][0], Math.min(SW[2][0], R)));
    const i = lr < Math.log(SW[1][0]) ? 0 : 1, a = SW[i], b = SW[i + 1], f = (lr - Math.log(a[0])) / (Math.log(b[0]) - Math.log(a[0]));
    const c = [1, 2, 3].map(k => a[k] + f * (b[k] - a[k]));
    return c[0] + c[1] * u + c[2] * u * u;
  }

  // ---------------------------------------------------------------- the set-up
  const DEF = { beam: 'x6', fx: 10, fy: 10, ssd: 100, gantry: 0, tilt: 0, wlevel: 0, det: 'farmer', orient: '', origin: 'scan', eyeX: 0.2, eyeY: 0, type: 'pdd', depth: 10, range: 0, dir: 'down',
    mode: 'cont', speed: 1, tau: 0.05, step: 0.2, tint: 0.2, ref: true, bias: 300, pol: 1, shift: true, seed: 1, hidden: null };
  const TYPES = [['pdd', 'Depth dose'], ['cross', 'Crossline profile'], ['inline', 'Inline profile'], ['diag', 'Diagonal profile'], ['point', 'Field sizes'], ['tpr', 'TPR']];
  const HIDDEN0 = { ssd: 0, ox: 0, oy: 0, tilt: 0, wl: 0, noShift: false, refNoise: 0, speedMult: 1, tau: 0 };

  function effective(cfg) {
    const c = Object.assign({}, DEF, cfg), H = Object.assign({}, HIDDEN0, c.hidden || {}), b = beamOf(c.beam), det = DET[c.det] || DET.farmer;
    const e = Object.assign({}, c);
    e.b = b; e.det = det; e.detId = det.id; e.H = H; e.mach = machine(b.id); e.orient = det.kind === 'pp' ? 'end' : (c.orient || det.orient);
    e.ssdA = c.ssd + H.ssd; e.tiltA = (c.tilt + H.tilt) * Math.PI / 180; e.gamma = c.gantry * Math.PI / 180; e.wl = c.wlevel + H.wl;
    e.shiftOn = !!c.shift && !H.noShift; e.delta = epomShift(det, e.orient, b.kind);
    e.speedA = Math.max(0.05, c.speed * (H.speedMult || 1)); e.tau = c.mode === 'cont' ? Math.max(0, c.tau || 0) + (H.tau || 0) : 0;
    e.fx = Math.max(0.3, c.fx); e.fy = Math.max(0.3, c.fy || c.fx); e.sad = b.sad || 100;
    e.ox = H.ox; e.oy = H.oy; // true position of the system zero, crossline and inline (cm)
    if (c.origin === 'eye') { e.ox += c.eyeX || 0; e.oy += c.eyeY || 0; }
    else { // the system zero was found by a crossline scan at a depth of 10 cm: a tilted tank or an off-vertical beam then shows as a drift of the centre with depth
      const t = e.tiltA, g = e.gamma; e.ox += 10 * (Math.cos(t) * Math.tan(g) - Math.sin(t)) / (Math.cos(t) + Math.sin(t) * Math.tan(g));
    }
    return e;
  }

  // Dose-rate and dose-per-pulse dependent pieces of the detector signal, for a volume-averaged dose D (cGy/MU).
  const KREC = 103; // scales Boag's pulsed-beam recombination to about 0.3% for a Farmer-type chamber at 300 V, 6 MV, typical dose per pulse
  function chain(e, D, Ds, dEff, fsEq, o) {
    const det = e.det, mach = e.mach, b = e.b, nf = o && o.nofx;
    let M = D, dpp = mach.prf > 0 ? mach.rate0 * D / mach.prf * 1000 : 0; // mGy per pulse
    if (nf) return M;
    if (det.over) M *= 1 + 0.022 * det.over * energyScale(b) * (1 - Math.exp(-Math.max(0, dEff) / 8)) * (fsEq / 10); // about 2% at 20 cm in 10 × 10 cm², 6 MV, for an unshielded diode (typical)
    if (det.dppExp && dpp > 0) M *= Math.pow(Math.max(dpp, 0.01) / 0.28, det.dppExp);
    if (det.gap) {
      const V = Math.max(10, e.bias);
      let f = 1; if (dpp > 0) { const u = KREC * dpp * det.gap * det.gap / V; f = u < 1e-9 ? 1 : Math.log(1 + u) / u; } else f = 1 - 0.0003 * 300 / V;
      M *= f * (1 + det.pol0 * e.pol);
      M += e.pol * det.stem * Ds;
    } else if (det.stem) M += det.stem * Ds;
    if (det.ion && b.kind === 'electron' && b.quality) M /= swAir(b.quality, dEff); // a chamber reads ionisation, not dose
    return M;
  }

  // Average the beam model's dose over the detector's sensitive volume, centred at the drive position (u, v, w) in the
  // tank, through the tilt of the tank, the gantry angle, the origin error and the water-level error.
  function volumeDose(e, K, u, v, w, ssd, fx, fy) {
    const o = { fx: fx, fy: fy, ssd: ssd }, m = e.b, cT = Math.cos(e.tiltA), sT = Math.sin(e.tiltA), cG = Math.cos(e.gamma), tG = Math.tan(e.gamma);
    let sum = 0, st = 0;
    const one = (du, dv, dw) => {
      const U = u + e.ox + du, V = v + e.oy + dv, W = w + e.wl + dw, X = U * cT + W * sT, Z = W * cT - U * sT;
      if (Z < 0) return 0;
      const q = m.dose((X - Z * tG) * cG, V, Z / cG, o);
      return isFinite(q) ? q : 0;
    };
    for (let i = 0; i < K.n; i++) sum += one(K.dx[i], K.dy[i], K.dz[i] - e.delta);
    for (let i = 0; i < K.ns; i++) st += one(K.sx[i], K.sy[i], K.sz[i] - e.delta);
    return { D: sum / K.n, Ds: st / K.ns };
  }

  // ---------------------------------------------------------------- the scan
  // The geometry of each scan type: how the parameter s (0 to L, in plot order) maps onto the detector's drive position.
  function plan(e) {
    const b = e.b, t = e.type, q = b.quality || {}, dS = e.shiftOn ? e.delta : 0, mag = (e.ssdA + e.depth) / e.sad;
    if (t === 'pdd') {
      const hi = e.range > 0 ? e.range : (b.kind === 'electron' ? Math.min(30, (q.Rp || 6) + 2.5) : 30);
      return { L: hi, xp: s => s, pos: s => ({ u: 0, v: 0, w: s + dS, ssd: e.ssdA, fx: e.fx, fy: e.fy }), xlab: 'Depth (cm)', ylab: 'Per cent of the maximum', norm: 'peak' };
    }
    if (t === 'tpr') {
      const hi = e.range > 0 ? e.range : 25;
      return { L: hi - 1, xp: s => s + 1, pos: s => ({ u: 0, v: 0, w: s + 1 + dS, ssd: e.sad - (s + 1 + dS), fx: e.fx, fy: e.fy }), xlab: 'Depth of water over the detector (cm)', ylab: 'Ratio to the reading at 10 cm', norm: 'at10' };
    }
    if (t === 'point') {
      const list = b.kind === 'electron' ? [3, 4, 5, 6, 8, 10, 12, 15, 20] : [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30];
      return { L: list.length - 1, list: list, discrete: true, xp: s => list[s], pos: s => ({ u: 0, v: 0, w: e.depth + dS, ssd: e.ssdA, fx: list[s], fy: list[s] }), xlab: 'Field side (cm)', ylab: 'Relative to 10 × 10 cm²', norm: 'at10' };
    }
    const ext = t === 'cross' ? e.fx : t === 'inline' ? e.fy : Math.hypot(e.fx, e.fy), H = e.range > 0 ? e.range / 2 : Math.max(4, Math.min(30, 0.5 * ext * mag + (b.kind === 'electron' ? 4 : 3))), ca = t === 'cross' ? [1, 0] : t === 'inline' ? [0, 1] : [Math.SQRT1_2, Math.SQRT1_2];
    return { L: 2 * H, H: H, xp: s => s - H, pos: s => ({ u: (s - H) * ca[0], v: (s - H) * ca[1], w: e.depth + dS, ssd: e.ssdA, fx: e.fx, fy: e.fy }), xlab: (t === 'cross' ? 'Crossline' : t === 'inline' ? 'Inline' : 'Diagonal') + ' position (cm)', ylab: 'Per cent of the central axis', norm: 'cax' };
  }

  // The true curve: the beam model's dose in the nominal geometry (nominal SSD, level tank, on the axis, a point).
  function truthCurve(e, P) {
    const o = { fx: e.fx, fy: e.fy, ssd: e.ssd }, m = e.b, t = e.type, xs = [], ys = [];
    if (P.discrete) { for (let i = 0; i <= P.L; i++) { xs.push(P.list[i]); ys.push(m.dose(0, 0, e.depth, { fx: P.list[i], fy: P.list[i], ssd: e.ssd })); } return { x: xs, y: ys }; }
    const n = Math.max(40, Math.round(P.L / 0.1));
    for (let i = 0; i <= n; i++) {
      const s = P.L * i / n, x = P.xp(s); let v;
      if (t === 'pdd') v = m.dose(0, 0, x, o);
      else if (t === 'tpr') v = m.dose(0, 0, x, { fx: e.fx, fy: e.fy, ssd: e.sad - x });
      else v = m.dose(t === 'cross' ? x : t === 'diag' ? x * Math.SQRT1_2 : 0, t === 'inline' ? x : t === 'diag' ? x * Math.SQRT1_2 : 0, e.depth, o);
      xs.push(x); ys.push(isFinite(v) ? v : 0);
    }
    return { x: xs, y: ys };
  }

  function normalise(kind, x, y, ref) { // returns the factor that makes the curve 100 (or 1 for ratios)
    if (kind === 'peak') { const p = peakOf(x, y); return p.y > 0 ? 100 / p.y : 0; }
    if (kind === 'cax') { const c = caxValue(x, y); return c > 0 ? 100 / c : 0; }
    const v = lin(x, y, 10); return v > 0 ? 1 / v : 0;
  }

  // Run a scan. cfg is a set-up (see DEF; fields left out take the defaults). opts: { noise: false } removes every random part,
  // { fluct: false } removes the machine output fluctuation only, { raw: true } keeps the unnormalised signal.
  const c0tau = e => Math.max(0, e.tau - (e.H.tau || 0));
  function scan(cfg, opts) {
    opts = opts || {};
    const e = effective(cfg), P = plan(e), det = e.det, K = kernel(det.id, e.orient), R = rng(e.seed), mach = e.mach, noisy = opts.noise !== false;
    const dir = e.dir === 'up' ? -1 : 1, notes = [], t = e.type;
    const sig = s => {
      const p = P.pos(s), vd = volumeDose(e, K, p.u, p.v, p.w, p.ssd, p.fx, p.fy), fsEq = Math.sqrt(p.fx * p.fy);
      return chain(e, vd.D, vd.Ds, p.w - e.delta, fsEq);
    };
    const rate0 = mach.rate0, sNoise = t0 => (det.inoise > 0 ? det.inoise / (Math.sqrt(t0) * det.S * 1000 * rate0) : 0), leakD = det.leak / (det.S * 1000 * rate0);
    const tint = Math.max(0.01, e.tint);
    // machine output: slow drift plus pulse-to-pulse variation, common to the field detector and the reference detector
    const slow = [], dtm = 0.1; let sv = R.g();
    const mAt = (tt, idx) => { const k = Math.max(0, Math.floor(tt / dtm)); while (slow.length <= k + 1) { sv = Math.exp(-dtm / 20) * sv + Math.sqrt(1 - Math.exp(-2 * dtm / 20)) * R.g(); slow.push(sv); } const f = tt / dtm - k; return opts.fluct === false || !noisy ? 0 : 0.004 * (slow[k] * (1 - f) + slow[k + 1] * f) + (mach.prf > 0 ? 0.01 / Math.sqrt(Math.max(1, tint * mach.prf)) : 0.0003) * R.g(); };
    const refSig = e.H.refNoise > 0 ? e.H.refNoise : 0.0005 / Math.sqrt(Math.max(0.05, tint) / 0.2);
    const reading = (g, tt) => { // one electrometer reading from the noiseless signal g at time tt
      if (!noisy) return g + leakD;
      const m = mAt(tt), field = g * (1 + m) + leakD + sNoise(tint) * R.g() + 0.0002 * g * R.g();
      return e.ref ? field / ((1 + m) * (1 + refSig * R.g())) : field;
    };
    const sx = [], sv2 = [], tt = [];
    let dur = 0, sOfT;
    if (P.discrete) {
      const perRead = tint + 2; // a field-size change takes a moment to settle
      for (let i = 0; i <= P.L; i++) { tt.push((i + 1) * perRead); sx.push(i); sv2.push(reading(sig(i), (i + 1) * perRead)); }
      dur = (P.L + 1) * perRead; sOfT = tm => Math.min(P.L, Math.max(0, Math.floor(tm / perRead)));
    } else if (e.mode === 'step') {
      const step = Math.max(0.01, e.step), n = Math.floor(P.L / step + 1e-9), perRead = tint + step / 5 + 0.15;
      for (let i = 0; i <= n; i++) {
        const s = dir > 0 ? i * step : P.L - i * step, tm = (i + 1) * perRead;
        sx.push(s); sv2.push(reading(sig(s), tm)); tt.push(tm);
      }
      dur = (n + 1) * perRead; sOfT = tm => { const i = Math.min(n, Math.max(0, Math.floor(tm / perRead))); return dir > 0 ? i * step : P.L - i * step; };
    } else {
      // continuous: the detector moves at a steady speed, the signal is smoothed by the electrometer (time constant tau) and
      // each reading is the mean over one integration time, assigned to the middle of the path covered in that time
      const ds = Math.max(0.025, Math.min(0.1, P.L / 800)), ng = Math.round(P.L / ds), G = new Float64Array(ng + 1);
      for (let i = 0; i <= ng; i++) G[i] = sig(i * ds);
      const Gs = s => { const f = Math.min(ng, Math.max(0, s / ds)), i = Math.min(ng - 1, Math.floor(f)); return G[i] + (G[i + 1] - G[i]) * (f - i); };
      const v = e.speedA, T = P.L / v, n = Math.min(6000, Math.floor(T / tint)), nsub = 8, dtf = tint / nsub, a = e.tau > 0 ? 1 - Math.exp(-dtf / e.tau) : 1;
      let y = Gs(dir > 0 ? 0 : P.L);
      for (let k = 0; k < n; k++) {
        let acc = 0;
        for (let j = 0; j < nsub; j++) { const tm = (k * nsub + j + 0.5) * dtf, s = Math.min(P.L, v * tm), g = Gs(dir > 0 ? s : P.L - s); y += (g - y) * a; acc += y; }
        const smid = Math.min(P.L, v * (k + 0.5) * tint), tm = (k + 1) * tint;
        sx.push(dir > 0 ? smid : P.L - smid); sv2.push(reading(acc / nsub, tm)); tt.push(tm);
      }
      dur = n * tint; sOfT = tm => { const s = Math.min(P.L, v * tm); return dir > 0 ? s : P.L - s; };
      if (T / tint > 6000) notes.push('The integration time is too short for a scan this long: only the first 6000 readings were taken.');
      if (e.speed * tint > 0.35) notes.push('The detector moves ' + fmt.sig(e.speed * tint * 10, 2) + ' mm during each reading, so every point is an average over that distance and the penumbra is smoothed.');
      if (c0tau(e) > 0.1) notes.push('The signal is smoothed with a time constant of ' + fmt.sig(c0tau(e), 2) + ' s: at ' + fmt.sig(e.speed * 10, 2) + ' mm/s the curve lags the detector by about ' + fmt.sig(e.speed * c0tau(e) * 10, 2) + ' mm in the direction of travel.');
    }
    if (sx.length < 3) throw new Error('Too few readings: lower the integration time, the step or the speed.');
    // plot positions, sorted
    const idx = sx.map((_, i) => i).sort((p, q) => P.xp(sx[p]) - P.xp(sx[q]));
    const x = idx.map(i => P.xp(sx[i])), raw = idx.map(i => sv2[i]), tm = idx.map(i => tt[i]);
    const T0 = truthCurve(e, P), fm = normalise(P.norm, x, raw), ft = normalise(P.norm, T0.x, T0.y);
    const res = { cfg: Object.assign({}, cfg), e: e, P: P, kind: t === 'pdd' ? 'pdd' : t === 'tpr' ? 'tpr' : t === 'point' ? 'point' : 'prof', x: x, raw: raw, y: raw.map(v => v * fm), t: tm, dur: dur, sOfT: sOfT,
      truth: { x: T0.x, y: T0.y.map(v => v * ft) }, xlab: P.xlab, ylab: P.ylab, quantity: det.ion && e.b.kind === 'electron' ? 'ionisation' : 'dose', notes: notes, beam: e.b, det: det };
    if (opts.raw) res.rawTruth = T0;
    res.analysis = analyse(res, res.x, res.y); res.truthAnalysis = analyse(res, res.truth.x, res.truth.y, true);
    if (res.quantity === 'ionisation') { res.dose = ionToDose(res.x, res.y, res.analysis); res.doseAnalysis = analyse(res, res.dose.x, res.dose.y); }
    return res;
  }

  // ---------------------------------------------------------------- curve helpers and analysis
  function lin(x, y, x0) {
    const n = x.length; if (!n || x0 < x[0] - 1e-9 || x0 > x[n - 1] + 1e-9) return NaN;
    let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (x[m] <= x0) lo = m; else hi = m; }
    const d = x[hi] - x[lo]; return d > 0 ? y[lo] + (x0 - x[lo]) / d * (y[hi] - y[lo]) : y[lo];
  }
  function sm(y) { return y.map((v, i) => { let s = 0, w = 0; for (let j = -1; j <= 1; j++) { const k = i + j; if (k >= 0 && k < y.length) { const c = j === 0 ? 2 : 1; s += c * y[k]; w += c; } } return s / w; }); }
  // the maximum of a depth-dose curve: parabola through the points within 3% of the top, around the highest point
  function peakOf(x, y) {
    const s = sm(y); let im = 0; for (let i = 1; i < s.length; i++) if (s[i] > s[im]) im = i;
    const lim = 0.97 * s[im]; let a = im, b = im; while (a > 0 && s[a - 1] >= lim) a--; while (b < s.length - 1 && s[b + 1] >= lim) b++;
    if (b - a < 2) return { x: x[im], y: s[im], i: im };
    const xc = x[im]; let S0 = 0, S1 = 0, S2 = 0, S3 = 0, S4 = 0, T0 = 0, T1 = 0, T2 = 0;
    for (let i = a; i <= b; i++) { const u = x[i] - xc, v = s[i]; S0++; S1 += u; S2 += u * u; S3 += u ** 3; S4 += u ** 4; T0 += v; T1 += u * v; T2 += u * u * v; }
    const D = S0 * (S2 * S4 - S3 * S3) - S1 * (S1 * S4 - S2 * S3) + S2 * (S1 * S3 - S2 * S2);
    if (Math.abs(D) < 1e-12) return { x: x[im], y: s[im], i: im };
    const M = [[S0, S1, S2], [S1, S2, S3], [S2, S3, S4]], rhs = [T0, T1, T2], det3 = m => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    const d0 = det3(M), rep = k => M.map((row, i) => row.map((v, j) => (j === k ? rhs[i] : v))), c0 = det3(rep(0)) / d0, c1 = det3(rep(1)) / d0, c2 = det3(rep(2)) / d0;
    if (!(c2 < 0)) return { x: x[im], y: s[im], i: im };
    const u = -c1 / (2 * c2); if (Math.abs(u) > Math.max(1.5 * (x[b] - x[a]), 0.2)) return { x: x[im], y: s[im], i: im };
    return { x: xc + u, y: c0 + c1 * u + c2 * u * u, i: im };
  }
  function caxValue(x, y) { // value on the axis: mean of points within 0.4 cm, or interpolation when there are fewer than two
    let s = 0, n = 0; for (let i = 0; i < x.length; i++) if (Math.abs(x[i]) <= 0.4) { s += y[i]; n++; }
    return n >= 2 ? s / n : lin(x, y, 0);
  }
  // first crossing of a level, looking from x0 in direction sgn (+1 right, -1 left)
  function cross(x, y, level, x0, sgn) {
    let i = 0, best = Infinity; for (let k = 0; k < x.length; k++) { const d = Math.abs(x[k] - x0); if (d < best) { best = d; i = k; } }
    for (let k = i; k + sgn >= 0 && k + sgn < x.length; k += sgn) {
      const a = y[k], b = y[k + sgn];
      if ((a - level) * (b - level) <= 0 && a !== b) return x[k] + (level - a) / (b - a) * (x[k + sgn] - x[k]);
    }
    return NaN;
  }
  // the first fall through a level beyond a start position (depth-dose curves)
  function fall(x, y, level, from) {
    for (let k = 0; k < x.length - 1; k++) if (x[k] >= from && y[k] >= level && y[k + 1] < level) return x[k] + (level - y[k]) / (y[k + 1] - y[k]) * (x[k + 1] - x[k]);
    return NaN;
  }
  function analyse(res, x, y, isTruth) {
    const A = {}, kind = res.kind, e = res.e, b = res.beam;
    if (kind === 'pdd') {
      const pk = peakOf(x, y), ys = sm(y); A.dmax = pk.x;
      if (b.kind === 'electron') {
        const lvl = f => fall(x, ys.map(v => v * 100 / pk.y), f, pk.x);
        A.i50 = lvl(50); A.r80 = lvl(80); A.r90 = lvl(90);
        A.r50 = A.i50 >= 2 && A.i50 <= 10 ? 1.029 * A.i50 - 0.06 : A.i50;
        // practical range: tangent at the steepest fall meets the bremsstrahlung tail
        let gi = -1, gm = 0; for (let i = 1; i < x.length - 1; i++) { if (x[i] < A.i50 - 1) continue; const g = (ys[i + 1] - ys[i - 1]) / (x[i + 1] - x[i - 1]); if (g < gm) { gm = g; gi = i; } }
        const nt = Math.max(3, Math.round(x.length * 0.06)), tail = ys.slice(-nt).reduce((p, q) => p + q, 0) / nt;
        A.rp = gi > 0 && gm < 0 ? x[gi] + (tail - ys[gi]) / gm : NaN; A.tail = tail * 100 / pk.y;
        A.surface = lin(x, ys, 0.5) * 100 / pk.y;
      } else {
        A.d10 = lin(x, y, 10) * 100 / pk.y; A.d20 = lin(x, y, 20) * 100 / pk.y; A.pdd2010 = A.d20 / A.d10; A.tpr2010 = 1.2661 * A.pdd2010 - 0.0595;
        A.surface = lin(x, y, 0.5) * 100 / pk.y;
      }
    } else if (kind === 'tpr') {
      const pk = peakOf(x, y); A.dmax = pk.x; A.t20 = lin(x, y, 20); A.t10 = lin(x, y, 10); A.tpr2010 = A.t20 / A.t10;
    } else if (kind === 'point') {
      A.of = x.map((fs, i) => [fs, y[i]]);
    } else {
      const flt = b.fff, xs = x, ys = y; // no smoothing: smoothing would widen the penumbra
      const l50 = cross(xs, ys, 50, 0, -1), r50 = cross(xs, ys, 50, 0, 1);
      A.width50 = r50 - l50; A.centre50 = (l50 + r50) / 2;
      let el = l50, er = r50, f = 1;
      if (flt) { // field edge at the steepest gradient, then renormalise so that the edge dose is 50%
        const w = r50 - l50, grad = i => (ys[i + 1] - ys[i - 1]) / (xs[i + 1] - xs[i - 1]); let gl = 0, gr = 0;
        for (let i = 1; i < xs.length - 1; i++) { const g = grad(i); if (xs[i] < -0.2 * w && g > gr) { gr = g; el = xs[i]; } if (xs[i] > 0.2 * w && -g > gl) { gl = -g; er = xs[i]; } }
        const ye = (lin(xs, ys, el) + lin(xs, ys, er)) / 2; f = 50 / ye; A.edgeLevel = ye; A.width = er - el; A.centre = (el + er) / 2;
      } else { A.width = A.width50; A.centre = A.centre50; }
      const yn = ys.map(v => v * f), pen = (arr, lo, hi) => { const a = cross(xs, arr, lo, A.centre, -1), c = cross(xs, arr, hi, A.centre, -1), d = cross(xs, arr, lo, A.centre, 1), g = cross(xs, arr, hi, A.centre, 1); return { l: c - a, r: d - g }; };
      const pc = pen(ys, 20, 80); A.penL = pc.l; A.penR = pc.r; A.pen = (pc.l + pc.r) / 2;
      if (flt) { const pr = pen(yn, 20, 80); A.penRenorm = (pr.l + pr.r) / 2; }
      const hw = 0.4 * A.width, c0 = A.centre, inner = []; for (let i = 0; i < xs.length; i++) if (Math.abs(xs[i] - c0) <= hw) inner.push(y[i]);
      if (inner.length > 2) {
        const mx = Math.max.apply(null, inner), mn = Math.min.apply(null, inner); A.flat = (mx - mn) / (mx + mn) * 100; A.flatRatio = mx / mn;
        let AL = 0, AR = 0, ps = 0; const n = 80;
        for (let i = 0; i < n; i++) { const s = (i + 0.5) / n * hw, l = lin(xs, y, c0 - s), r = lin(xs, y, c0 + s); if (isFinite(l) && isFinite(r)) { AL += l; AR += r; ps = Math.max(ps, Math.abs(l / r - 1), Math.abs(r / l - 1)); } }
        A.symArea = Math.abs(AL - AR) / (AL + AR) * 100; A.symPoint = ps * 100;
      }
    }
    return A;
  }

  // ionisation to dose in an electron beam: multiply by the water-to-air stopping-power ratio at each depth, using the R50 and
  // Rp found from the ionisation curve itself (R50 = 1.029 I50 - 0.06 cm for I50 between 2 and 10 cm; AAPM TG-51)
  function ionToDose(x, y, A) {
    const q = { R50: A.r50, Rp: A.rp, E0: 2.33 * A.r50 }, v = y.map((val, i) => val * swAir(q, x[i])), pk = peakOf(x, v), f = 100 / pk.y;
    return { x: x.slice(), y: v.map(val => val * f) };
  }

  // ---------------------------------------------------------------- faults to find
  const FAULTS = [
    { id: 'ssd', name: 'SSD wrong by 1 cm', make: s => ({ hidden: { ssd: s } }), hint: 'A small effect, as in real life: the build-up and the depth of maximum look normal, but beyond the maximum the curve sits a few tenths of a per cent away from the beam data, more at depth, and the field width at depth is wrong by about 1% (the magnification).' },
    { id: 'offaxis', name: 'Detector 2 mm off axis', make: s => ({ hidden: { ox: 0.2 * s }, cfg: { origin: 'eye', eyeX: 0, eyeY: 0 } }), hint: 'Depth dose is hardly changed. A crossline profile is shifted as a whole, with the same centre offset at every depth, and is not distorted. The inline profile is on axis.' },
    { id: 'tilt', name: 'Tank tilted by 1 degree', make: s => ({ hidden: { tilt: s } }), hint: 'The centre of the crossline profile drifts with depth, by about 1.7 mm for every 10 cm, because the beam axis is not parallel to the drive. The inline profile does not drift. Scan the crossline profile at 5 cm and at 20 cm and compare the centres.' },
    { id: 'noshift', name: 'Effective-point shift not applied', make: () => ({ hidden: { noShift: true } }), hint: 'The whole depth-dose curve is displaced deeper by a fixed distance that depends on the detector: change to a diode and the displacement goes away. Profiles are fine.' },
    { id: 'wrongdet', name: 'Wrong detector for the field', make: () => ({ cfg: { fx: 1.5, fy: 1.5, depth: 10, type: 'cross', det: 'farmer' } }), hint: 'The set-up is a very small field. Repeat the profile with a small detector: the first curve is too wide at the edges, too low in the middle, and the penumbra is far wider.' },
    { id: 'noisyref', name: 'Noisy reference detector', make: () => ({ hidden: { refNoise: 0.012 } }), hint: 'The curve is noisier than the signal can explain, and the scatter gets worse (not better) with the reference on. Switch the reference off and compare.' },
    { id: 'fast', name: 'Scanning too fast', make: () => ({ hidden: { speedMult: 3, tau: 0.25 }, cfg: { type: 'cross', mode: 'cont' } }), hint: 'A profile scanned left to right and then right to left disagrees: each edge is displaced in the direction of travel, and the penumbra is wider than expected. Step-by-step scans do not show it.' },
    { id: 'origin', name: 'Depth origin wrong by 3 mm', make: s => ({ hidden: { wl: 0.3 * s } }), hint: 'The depth-dose curve is displaced in depth by the same distance for every detector, including a diode. Compare dmax and the fall-off with the beam data; change detector to separate this from the effective-point shift.' },
  ];

  // ---------------------------------------------------------------- the pure interface
  BL.tank = {
    DET: DET, DET_LIST: DET_LIST, FAULTS: FAULTS, faultSeed: faultSeed, DEF: DEF, rng: rng, kernel: kernel, epomShift: epomShift, effective: effective, plan: plan, scan: scan, analyse: analyse, swAir: swAir, ionToDose: ionToDose,
    lin: lin, peakOf: peakOf, volumeDose: volumeDose, machine: machine, state: { cfg: Object.assign({}, DEF), running: false, done: false, last: null, log: [], fault: null },
  };

  // ================================================================ the page (built on BL.ui: see DESIGN.md; this is a reference section)
  const TYPE_NAME = { pdd: 'Depth dose', cross: 'Crossline profile', inline: 'Inline profile', diag: 'Diagonal profile', point: 'Output factors', tpr: 'TPR' };
  const TYPE_SHORT = [['pdd', 'Depth dose'], ['cross', 'Crossline'], ['inline', 'Inline'], ['diag', 'Diagonal'], ['point', 'Field sizes'], ['tpr', 'TPR']];
  const S = BL.tank.state;
  const U = () => BL.ui;
  const reduced = () => { try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; } };

  const PRESETS = [
    { id: 'pdd6', title: '6 MV depth dose, 10 × 10', cfg: { beam: 'x6', fx: 10, fy: 10, det: 'farmer', type: 'pdd', mode: 'cont', speed: 1, tint: 0.2 } },
    { id: 'prof6', title: '6 MV profile at 10 cm', cfg: { beam: 'x6', fx: 10, fy: 10, det: 'thimble', type: 'cross', depth: 10, mode: 'cont', speed: 1, tint: 0.2 } },
    { id: 'fff', title: '6 MV FFF profile, 20 × 20', cfg: { beam: 'x6fff', fx: 20, fy: 20, det: 'diode', type: 'cross', depth: 10, mode: 'cont', speed: 1, tint: 0.2 } },
    { id: 'electrons', title: '12 MeV electron depth dose', cfg: { beam: 'e12', fx: 10, fy: 10, det: 'pp', type: 'pdd', mode: 'cont', speed: 0.7, tint: 0.2 } },
    { id: 'small', title: '1 cm field: large chamber against a diode', cfg: { beam: 'x6', fx: 1, fy: 1, det: 'farmer', type: 'cross', depth: 10, mode: 'step', step: 0.1, tint: 0.5 }, extra: [{ det: 'diode' }] },
    { id: 'detectors', title: 'The same profile with three detectors', cfg: { beam: 'x6', fx: 4, fy: 4, det: 'farmer', type: 'cross', depth: 10, mode: 'step', step: 0.2, tint: 0.5 }, extra: [{ det: 'micro' }, { det: 'diode' }] },
    { id: 'fault', title: 'Find the fault', cfg: { beam: 'x6', fx: 10, fy: 10, det: 'thimble', type: 'pdd', mode: 'cont', speed: 1, tint: 0.2 }, fault: true },
  ];
  BL.addSection('beamlab', 'tank', 'Water tank', 20);
  BL.addPresets('tank', PRESETS.map(p => ({ id: p.id, title: p.title })));
  const MISSIONS = [
    { id: 'tank-dmax', section: 'tank', title: 'Measure dmax of a 6 MV beam', level: 1, preset: 'pdd6',
      goal: 'Scan the 6 MV depth dose, then read the depth of maximum dose. It counts when your scan agrees with the beam data to 2 mm.',
      steps: ['Guess the dose at 10 cm', 'Run the scan', 'Read dmax in the tiles'], hint: 'A chamber is large, so apply the effective-point shift (it is on by default).',
      learn: 'Photon dose peaks where electrons set in motion upstream stop building up: for 6 MV that is about 1.5 cm. A cylindrical chamber in a photon beam reads the dose about 0.6 of its cavity radius upstream of its centre (0.5 of the radius in an electron beam), so the curve must be shifted to be right.',
      stars: ['Scan done', 'dmax within 2 mm of the beam data', 'Your guess of the dose at 10 cm was within 3 points'] },
    { id: 'tank-small', section: 'tank', title: 'Catch the small-field error', level: 2, preset: 'small',
      goal: 'Scan a 1 × 1 cm profile with a large chamber and again with a small detector. The small detector must give the narrower penumbra and the width nearer the truth.',
      steps: ['Scan with the Farmer-type chamber', 'Change to a diode or micro chamber', 'Scan again and compare'], hint: 'Use a step scan with a small step (0.1 cm).',
      learn: 'A detector that is not small against the penumbra averages the dose over its volume: the profile is blurred, the peak falls and the field looks wider. Choose a detector at most a third as wide as the penumbra.',
      stars: ['Both scans done', 'Small detector has the narrower penumbra', 'Its width is within 1 mm of the truth'] },
    { id: 'tank-fault', section: 'tank', title: 'Find the hidden set-up error', level: 3, preset: 'fault',
      goal: 'The tank has one error you cannot see in the controls. Scan, compare with the beam data and name it.',
      steps: ['Scan and compare with the beam data', 'Change one thing and scan again', 'Name the fault'], hint: 'Change detector, scan direction or depth and see what moves with it.',
      learn: 'A fault is separated from the others by what it depends on: depth, detector, scan direction or field size. Change one thing at a time.',
      stars: ['Correct diagnosis', 'Within two tries', 'Within two tries and without a hint'] },
    { id: 'tank-electron', section: 'tank', title: 'Turn ionisation into dose', level: 2, preset: 'electrons',
      goal: 'Scan a 12 MeV electron depth dose with the plane-parallel chamber, then convert the ionisation to dose. R50 must agree with the true dose curve to 1 mm.',
      steps: ['Run the electron scan', 'Switch on Convert ionisation to dose', 'Compare R50 with the true value'],
      learn: 'A chamber reads ionisation. The water-to-air stopping-power ratio falls with depth in an electron beam, so I50 is deeper than R50 by about 3 per cent until you convert.',
      stars: ['Electron scan done', 'Converted to dose', 'Converted R50 within 1 mm'] },
  ];
  W3.missions(MISSIONS); BL.tank.missions = MISSIONS;
  BL.addRefs({ tg106: { kind: 'report', cite: 'Das I J et al. (2008). Accelerator beam data commissioning equipment and procedures: report of the TG-106 of the Therapy Physics Committee of the AAPM. Medical Physics 35, 4186–4215.' },
    tg51: { kind: 'protocol', cite: 'Almond P R et al. (1999). AAPM\'s TG-51 protocol for clinical reference dosimetry of high-energy photon and electron beams. Medical Physics 26, 1847–1870.', checked: true },
    trs398: { kind: 'protocol', free: true, cite: 'IAEA (2000). Absorbed Dose Determination in External Beam Radiotherapy. Technical Reports Series No. 398. IAEA, Vienna. (Revised edition 2024.)', checked: true },
    trs483: { kind: 'protocol', free: true, cite: 'IAEA (2017). Dosimetry of Small Static Fields Used in External Beam Radiotherapy: An International Code of Practice for Reference and Relative Dose Determination. Technical Reports Series No. 483. IAEA, Vienna.', checked: true } });

  BL.addStyle('tank', `
.tank-stage { display: grid; grid-template-columns: minmax(0, 1fr); }
@media (min-width: 1240px) { .tank-stage { grid-template-columns: minmax(0, 1.12fr) minmax(0, 1fr); } .tank-chartbox { border-left: 1px solid var(--screen-line); } }
@media (max-width: 1239px) { .tank-chartbox { border-top: 1px solid var(--screen-line); } }
.tank-cv { display: block; width: 100%; background: var(--screen); }
.tank-chartbox { padding: 12px 14px 10px; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.tank-chart-title { font-family: var(--font-d); font-weight: 600; font-size: var(--t-s); letter-spacing: .08em; text-transform: uppercase; color: var(--screen-dim); }
.tank-tbl td.n { white-space: nowrap; }
.tank-bad { color: var(--bad); font-weight: 600; } .tank-ok { color: var(--good); }
.tank-note { font-size: calc(13.5px * var(--ts)); color: var(--ink-2); }
.tank-note li { margin: 3px 0; }
.tank-notes { display: flex; flex-direction: column; gap: 8px; }
.tank-notes:empty { display: none; }
`);

  // ---------------------------------------------------------------- the picture: side view of the scanning system and a beam's-eye view
  // World units are cm; y is depth below the nominal water surface (the laser plane), increasing downwards. The head sits above
  // the water on a shortened scale (the air gap is drawn with a break), so that the tank can be drawn true to size.
  const HEAD_Y = -27, COLL_Y = -19.5, BREAK_Y = -11;
  function scenePos(res, simT, e) {
    let pp = { u: 0, v: 0, w: e.shiftOn ? e.delta : 0 };
    const P = res ? res.P : plan(e);
    if (res) pp = P.pos(res.sOfT(Math.max(0, simT)));
    else if (e.type === 'pdd') pp.w = 5;
    else if (e.type !== 'tpr' && e.type !== 'point') pp = P.pos(P.L / 2);
    else pp.w = e.type === 'tpr' ? 10 : e.depth;
    return { pp: pp, P: P };
  }
  function drawScene(c, st, res, simT, cfg) {
    const e = effective(Object.assign({}, cfg, { hidden: null })), css = k => BL.css(k);
    const ink = css('--screen-ink') || '#e3eaf4', dim = css('--screen-dim') || '#97a5bb', line = css('--screen-line') || '#243046', lamp = css('--lamp') || '#f2b759';
    const laser = css('--laser') || '#ff4d5e', lf = css('--lightfield') || '#ffe7a3';
    const P = (x, y) => st.toScreen(x, y), k = st.len(1);
    const { pp, P: plan0 } = scenePos(res, simT, e);
    const tiltDraw = e.tiltA * 5, wl = -e.wl;
    // --- the room: a faint floor line and the isocentre plane
    c.save();
    // --- the gantry head (schematic, not to scale)
    const hx0 = P(-15, HEAD_Y - 2.5), hx1 = P(15, COLL_Y - 1.8), r6 = Math.max(4, 0.6 * k);
    const g = c.createLinearGradient(0, hx0[1], 0, hx1[1]); g.addColorStop(0, '#2a3550'); g.addColorStop(1, '#1b2436');
    c.fillStyle = g; c.strokeStyle = '#41537a'; c.lineWidth = 1.2;
    c.beginPath(); if (c.roundRect) c.roundRect(hx0[0], hx0[1], hx1[0] - hx0[0], hx1[1] - hx0[1], r6); else c.rect(hx0[0], hx0[1], hx1[0] - hx0[0], hx1[1] - hx0[1]); c.fill(); c.stroke();
    // collimator and jaws: the aperture follows the field size
    const ap = Math.max(0.35, Math.min(9, e.fx / 2 * 0.42 * (e.ssd / e.sad))), cy0 = P(0, COLL_Y - 1.8)[1], cy1 = P(0, COLL_Y)[1];
    c.fillStyle = '#121a29'; const cl = P(-11, 0)[0], cr = P(11, 0)[0]; c.fillRect(cl, cy0, cr - cl, cy1 - cy0);
    c.fillStyle = '#5b6b8c'; const ja = P(-ap, 0)[0], jb = P(ap, 0)[0];
    c.fillRect(cl, cy1 - 0.9 * k, ja - cl, 0.9 * k); c.fillRect(jb, cy1 - 0.9 * k, cr - jb, 0.9 * k);
    const src = P(0, HEAD_Y);
    { const gl = c.createRadialGradient(src[0], src[1], 0, src[0], src[1], Math.max(14, 2.4 * k)); gl.addColorStop(0, 'rgba(255,214,120,0.75)'); gl.addColorStop(1, 'rgba(255,214,120,0)'); c.fillStyle = gl; c.fillRect(src[0] - 3 * k - 14, src[1] - 3 * k - 14, 6 * k + 28, 6 * k + 28); }
    c.fillStyle = lamp; c.beginPath(); c.arc(src[0], src[1], Math.max(2.2, 0.35 * k), 0, 6.2832); c.fill();
    st.text('Source', src[0] + 0.9 * k, src[1] + 4, { size: 11, color: dim, halo: false });
    // --- the beam: from the aperture to the (nominal) surface, then on through the water at the true angle
    const halfAt = d => e.fx / 2 * (e.ssd + d) / e.sad, bottomD = 37.2, aL = P(-ap, COLL_Y), aR = P(ap, COLL_Y), sL = P(-halfAt(0), 0), sR = P(halfAt(0), 0), bL = P(-halfAt(bottomD), bottomD), bR = P(halfAt(bottomD), bottomD);
    { const bg = c.createLinearGradient(0, aL[1], 0, sL[1]); bg.addColorStop(0, 'rgba(255,231,163,0.30)'); bg.addColorStop(1, 'rgba(255,231,163,0.08)');
      c.fillStyle = bg; c.beginPath(); c.moveTo(aL[0], aL[1]); c.lineTo(aR[0], aR[1]); c.lineTo(sR[0], sR[1]); c.lineTo(sL[0], sL[1]); c.closePath(); c.fill(); }
    c.fillStyle = lf;
    c.globalAlpha = 0.05; c.beginPath(); c.moveTo(sL[0], sL[1]); c.lineTo(sR[0], sR[1]); c.lineTo(bR[0], bR[1]); c.lineTo(bL[0], bL[1]); c.closePath(); c.fill(); c.globalAlpha = 1;
    c.strokeStyle = lamp; c.globalAlpha = 0.85; c.lineWidth = 1.1; c.beginPath(); c.moveTo(aL[0], aL[1]); c.lineTo(sL[0], sL[1]); c.moveTo(aR[0], aR[1]); c.lineTo(sR[0], sR[1]); c.stroke();
    c.globalAlpha = 0.45; c.setLineDash([4, 4]); c.beginPath(); c.moveTo(sL[0], sL[1]); c.lineTo(bL[0], bL[1]); c.moveTo(sR[0], sR[1]); c.lineTo(bR[0], bR[1]); c.stroke(); c.setLineDash([]); c.globalAlpha = 1;
    // the central axis, and the break that shortens the air gap
    const ax0 = P(0, COLL_Y), ax1 = P(0, bottomD);
    c.strokeStyle = dim; c.globalAlpha = 0.55; c.lineWidth = 1; c.setLineDash([6, 4]); c.beginPath(); c.moveTo(ax0[0], ax0[1]); c.lineTo(ax1[0], ax1[1]); c.stroke(); c.setLineDash([]); c.globalAlpha = 1;
    const bk = P(0, BREAK_Y), bw = Math.max(halfAt(-8) + 2, 4) * k;
    c.fillStyle = css('--screen'); c.fillRect(bk[0] - bw, bk[1] - 3, 2 * bw, 6);
    c.strokeStyle = dim; c.lineWidth = 1.2; c.beginPath(); for (const d of [-3, 3]) { c.moveTo(bk[0] - bw, bk[1] + d + 2); c.lineTo(bk[0] + bw, bk[1] + d - 2); } c.stroke();
    // the SSD, as a dimension line on the left (the beam's-eye view sits top right)
    const dx = -30.5, d0 = P(dx, HEAD_Y), d1 = P(dx, 0);
    st.dim(d0[0], d0[1], d1[0], d1[1], '', { color: dim });
    const mid = P(dx, (HEAD_Y + BREAK_Y) / 2 + 2);
    st.text('SSD', mid[0] + 7, mid[1] - 7, { size: 11, color: dim, mono: true });
    st.text(fmt.sig(e.ssd, 4) + ' cm', mid[0] + 7, mid[1] + 8, { size: 12, color: ink, mono: true });
    // --- the tank: acrylic walls, water, the surface; drawn tilted five times too much so a tilt can be seen
    const piv = P(0, 0);
    c.translate(piv[0], piv[1]); c.rotate(tiltDraw); c.translate(-piv[0], -piv[1]);
    const W0 = -34, W1 = 34, TOP = -5.2, BOT = 38, wt = 0.8;
    const o0 = P(W0, TOP), o1 = P(W1, BOT), i0 = P(W0 + wt, wl), i1 = P(W1 - wt, BOT - wt);
    const wg = c.createLinearGradient(0, i0[1], 0, i1[1]); wg.addColorStop(0, 'rgba(47,120,196,0.34)'); wg.addColorStop(1, 'rgba(24,72,140,0.58)');
    c.fillStyle = wg; c.fillRect(i0[0], i0[1], i1[0] - i0[0], i1[1] - i0[1]);
    c.fillStyle = 'rgba(150,190,255,0.10)'; c.strokeStyle = 'rgba(175,208,255,0.62)'; c.lineWidth = 1.4;
    c.beginPath(); c.moveTo(o0[0], o0[1]); c.lineTo(o0[0], o1[1]); c.lineTo(o1[0], o1[1]); c.lineTo(o1[0], o0[1]); c.lineTo(i1[0], o0[1]); c.lineTo(i1[0], i1[1]); c.lineTo(i0[0], i1[1]); c.lineTo(i0[0], o0[1]); c.closePath(); c.fill(); c.stroke();
    c.strokeStyle = '#9fd0ff'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(i0[0], i0[1]); c.lineTo(i1[0], i0[1]); c.stroke();
    c.strokeStyle = 'rgba(200,230,255,0.5)'; c.lineWidth = 1; c.beginPath(); c.moveTo(i0[0], i0[1] - 1.5); c.quadraticCurveTo(i0[0] + 3, i0[1] - 0.2, i0[0] + 7, i0[1]); c.moveTo(i1[0], i0[1] - 1.5); c.quadraticCurveTo(i1[0] - 3, i0[1] - 0.2, i1[0] - 7, i0[1]); c.stroke();
    // depth scale on the left wall
    c.strokeStyle = 'rgba(200,220,255,0.55)'; c.lineWidth = 1; c.beginPath();
    for (let d = 0; d <= 35; d++) { const p = P(W0 + wt, d); const L5 = d % 10 === 0 ? 1.6 : d % 5 === 0 ? 1.1 : 0.6; c.moveTo(p[0], Math.round(p[1]) + 0.5); c.lineTo(p[0] + L5 * k, Math.round(p[1]) + 0.5); }
    c.stroke();
    for (const d of [10, 20, 30]) { const p = P(W0 + wt + 2, d); st.text(String(d), p[0], p[1] + 4, { size: 11, color: dim, mono: true }); }
    const pcm = P(W0 + wt + 2, 35); st.text('cm', pcm[0], pcm[1] + 4, { size: 11, color: dim, mono: true });
    // the drive: a rail over the water, the carriage at the detector's crossline position, the rod down to the detector
    const du = Math.max(W0 + 3, Math.min(W1 - 3, pp.u)), r0 = P(W0 + 1.5, TOP - 1.4), r1 = P(W1 - 1.5, TOP - 0.3);
    const rg = c.createLinearGradient(0, r0[1], 0, r1[1]); rg.addColorStop(0, '#7d8ba6'); rg.addColorStop(1, '#465572');
    c.fillStyle = rg; c.fillRect(r0[0], r0[1], r1[0] - r0[0], r1[1] - r0[1]);
    const ca = P(du - 1.6, TOP - 2.6), cb = P(du + 1.6, TOP + 0.4);
    c.fillStyle = '#b9c6de'; c.strokeStyle = '#34425e'; c.lineWidth = 1; c.fillRect(ca[0], ca[1], cb[0] - ca[0], cb[1] - ca[1]); c.strokeRect(ca[0] + 0.5, ca[1] + 0.5, cb[0] - ca[0] - 1, cb[1] - ca[1] - 1);
    const rod0 = P(du, TOP + 0.4), det = P(du, pp.w);
    c.strokeStyle = '#a9b7d2'; c.lineWidth = Math.max(1.5, 0.35 * k); c.beginPath(); c.moveTo(rod0[0], rod0[1]); c.lineTo(det[0], det[1] - Math.max(3, e.det.r * k)); c.stroke();
    // the scan path, and the points already read
    c.strokeStyle = 'rgba(255,255,255,0.32)'; c.lineWidth = 1; c.setLineDash([3, 4]); c.beginPath();
    if (e.type === 'pdd' || e.type === 'tpr') { const a = P(0, 0), b = P(0, plan0.L + (e.type === 'tpr' ? 1 : 0)); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); }
    else if (e.type === 'cross' || e.type === 'diag') { const H = plan0.H || 10, a = P(-H, e.depth), b = P(H, e.depth); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); }
    c.stroke(); c.setLineDash([]);
    if (res && res.x && simT >= 0) {
      c.fillStyle = lamp; c.globalAlpha = 0.55;
      const step = Math.max(1, Math.floor(res.x.length / 220));
      for (let i = 0; i < res.x.length; i += step) { if (res.t[i] > simT) continue; const q = res.kind === 'pdd' || res.kind === 'tpr' ? P(0, res.x[i]) : res.kind === 'prof' && e.type === 'cross' ? P(res.x[i], e.depth) : null; if (q) c.fillRect(q[0] - 1, q[1] - 1, 2, 2); }
      c.globalAlpha = 1;
    }
    // the detector, drawn a little larger than life so it can be seen, in its orientation
    const dr = Math.max(3.2, e.det.r * k), dl = Math.max(5, (e.det.L || 0.2) * k * 0.9);
    c.fillStyle = lamp; c.strokeStyle = '#1a1204'; c.lineWidth = 1;
    if (e.det.kind === 'pp') { c.fillRect(det[0] - Math.max(5, dr * 1.4), det[1] - 2.5, 2 * Math.max(5, dr * 1.4), 5); c.strokeRect(det[0] - Math.max(5, dr * 1.4), det[1] - 2.5, 2 * Math.max(5, dr * 1.4), 5); }
    else if (e.orient === 'end') { c.beginPath(); if (c.roundRect) c.roundRect(det[0] - dr, det[1] - dl / 2, 2 * dr, dl, dr); else c.rect(det[0] - dr, det[1] - dl / 2, 2 * dr, dl); c.fill(); c.stroke(); }
    else if (e.orient === 'perpx') { c.beginPath(); if (c.roundRect) c.roundRect(det[0] - dl / 2, det[1] - dr, dl, 2 * dr, dr); else c.rect(det[0] - dl / 2, det[1] - dr, dl, 2 * dr); c.fill(); c.stroke(); }
    else { c.beginPath(); c.arc(det[0], det[1], dr, 0, 6.2832); c.fill(); c.stroke(); c.fillStyle = '#1a1204'; c.beginPath(); c.arc(det[0], det[1], Math.max(1, dr * 0.25), 0, 6.2832); c.fill(); }
    c.shadowBlur = 0;
    // the reference detector in the corner of the field, 3 cm deep
    const rx = Math.min(W1 - 3, halfAt(3) * 0.86 + 0.4), rp = P(rx, 3);
    c.fillStyle = '#7fb6ff'; c.fillRect(rp[0] - 3.5, rp[1] - 3.5, 7, 7);
    st.text('ref', rp[0] + 6, rp[1] + 4, { size: 11, color: dim });
    c.setTransform(st.dpr, 0, 0, st.dpr, 0, 0);
    // --- the room lasers: lines in the plane of the nominal surface, emitters at the walls, the cross on the surface
    const y0s = P(0, 0)[1];
    c.strokeStyle = laser; c.globalAlpha = 0.85; c.lineWidth = 1; c.setLineDash([7, 5]);
    c.beginPath(); c.moveTo(10, Math.round(y0s) + 0.5); c.lineTo(P(W0, 0)[0] - 4, Math.round(y0s) + 0.5); c.moveTo(P(W1, 0)[0] + 4, Math.round(y0s) + 0.5); c.lineTo(st.w - 10, Math.round(y0s) + 0.5); c.stroke(); c.setLineDash([]);
    c.fillStyle = laser; for (const xs of [4, st.w - 4]) { c.beginPath(); c.moveTo(xs, y0s - 5); c.lineTo(xs + (xs < 10 ? 7 : -7), y0s); c.lineTo(xs, y0s + 5); c.closePath(); c.fill(); }
    const cx0 = P(0, 0); c.lineWidth = 1.4; c.beginPath(); c.moveTo(cx0[0] - 5, cx0[1]); c.lineTo(cx0[0] + 5, cx0[1]); c.moveTo(cx0[0], cx0[1] - 5); c.lineTo(cx0[0], cx0[1] + 5); c.stroke(); c.globalAlpha = 1;
    st.text('lasers', 16, y0s - 8, { size: 11, color: '#ff8a95' });
    // --- captions
    st.text('Side view, crossline', 14, 22, { size: 12, color: ink, weight: 600 });
    if (st.w >= 640) st.text('Head not to scale; the water and the field are.', 14, 39, { size: 11, color: dim, halo: false });
    if (Math.abs(e.tilt) > 0.01 || Math.abs(e.gantry) > 0.01) st.text('tilt drawn × 5', P(W0, BOT)[0], P(0, BOT)[1] + 16, { size: 11, color: dim });
    if (res && simT >= 0) st.text('Time ' + fmt.fix(Math.min(simT, res.dur), 0) + ' of ' + fmt.fix(res.dur, 0) + ' s', 14, st.h - 14, { size: 12, color: ink, mono: true });
    // --- the beam's-eye view, top right
    const bs = Math.round(Math.min(st.w * 0.26, st.h * 0.3, 170)), bx = st.w - bs - 14, by = 14, R = Math.max(e.fx, e.fy) / 2 * 1.35 + 3, kb = (bs / 2 - 10) / R, cxb = bx + bs / 2, cyb = by + bs / 2 + 8;
    c.fillStyle = css('--screen-2'); c.strokeStyle = line; c.lineWidth = 1;
    c.beginPath(); if (c.roundRect) c.roundRect(bx + 0.5, by + 0.5, bs, bs + 16, 8); else c.rect(bx + 0.5, by + 0.5, bs, bs + 16); c.fill(); c.stroke();
    st.text('Beam’s-eye view', bx + 10, by + 17, { size: 12, color: ink, weight: 600, halo: false });
    const hxb = e.fx / 2 * kb, hyb = e.fy / 2 * kb;
    c.fillStyle = lf; c.globalAlpha = 0.14; c.fillRect(cxb - hxb, cyb - hyb, 2 * hxb, 2 * hyb); c.globalAlpha = 1;
    c.strokeStyle = lamp; c.lineWidth = 1.2; c.strokeRect(cxb - hxb, cyb - hyb, 2 * hxb, 2 * hyb);
    c.strokeStyle = dim; c.globalAlpha = 0.6; c.lineWidth = 1; c.beginPath(); c.moveTo(cxb - bs / 2 + 8, cyb); c.lineTo(cxb + bs / 2 - 8, cyb); c.moveTo(cxb, cyb - bs / 2 + 12); c.lineTo(cxb, cyb + bs / 2 - 4); c.stroke(); c.globalAlpha = 1;
    c.strokeStyle = 'rgba(255,255,255,0.4)'; c.setLineDash([3, 3]); c.beginPath(); const sp = bs / 2 - 12;
    if (e.type === 'cross') { c.moveTo(cxb - sp, cyb); c.lineTo(cxb + sp, cyb); } else if (e.type === 'inline') { c.moveTo(cxb, cyb - sp); c.lineTo(cxb, cyb + sp); } else if (e.type === 'diag') { c.moveTo(cxb - sp * 0.7, cyb + sp * 0.7); c.lineTo(cxb + sp * 0.7, cyb - sp * 0.7); }
    c.stroke(); c.setLineDash([]);
    const rcx = cxb + hxb * 0.8, rcy = cyb - hyb * 0.8; c.fillStyle = '#7fb6ff'; c.fillRect(rcx - 3, rcy - 3, 6, 6);
    const pxb = cxb + (pp.u + e.ox) * kb, pyb = cyb - (pp.v + e.oy) * kb, rr = Math.max(2.5, e.det.r * kb), ll = Math.max(3, e.det.L * kb);
    c.fillStyle = lamp; c.save(); c.beginPath(); c.rect(bx, by + 22, bs, bs - 8); c.clip();
    if (e.orient === 'perp') c.fillRect(pxb - rr, pyb - ll / 2, 2 * rr, ll); else if (e.orient === 'perpx') c.fillRect(pxb - ll / 2, pyb - rr, ll, 2 * rr); else { c.beginPath(); c.arc(pxb, pyb, rr, 0, 6.2832); c.fill(); }
    c.restore();
    st.text(fmt.sig(e.fx, 3) + ' × ' + fmt.sig(e.fy, 3) + ' cm', bx + 10, by + bs + 10, { size: 11, color: dim, mono: true, halo: false });
    c.restore();
    BL.tank.fonts = st.fonts.slice();
  }

  // ---------------------------------------------------------------- the view
  let ui = null;
  function seed0() { return 1 + Math.floor(Math.random() * 9000); }
  BL.views.tank = {
    enter(root, arg) {
      ui = { root: root, raf: 0, chart: null, stage: null, off: null, sim: 0, last: 0, shown: 0, res: null, run: 0 };
      const saved = BL.store.get('tank', null), pre = PRESETS.find(p => p.id === arg);
      S.cfg = Object.assign({}, DEF, saved && saved.cfg && !pre ? saved.cfg : {}, { hidden: null });
      S.log = []; S.last = null; S.done = false; S.running = false; S.fault = null; S.showTruth = saved && saved.truth === false ? false : true; S.convert = false;
      S.own = null;
      try { const r = BL.importer && BL.importer.recall ? BL.importer.recall('tank') : null; if (r) S.own = own.fromTable(r, S.ownOpts); } catch (e) { S.own = null; }
      build(arg);
      if (pre) loadPreset(pre);
      else { if (arg && BL.unknownArg) BL.unknownArg('tank', arg); drawIdle(); }
    },
    leave() {
      if (!ui) return;
      stopAnim();
      if (ui.chart) { ui.chart.destroy(); ui.chart = null; }
      if (ui.stage) { ui.stage.destroy(); ui.stage = null; }
      if (ui.off) ui.off();
      ui.root = null; ui = null; S.running = false;
    },
  };
  function stopAnim() { if (ui && ui.raf) { cancelAnimationFrame(ui.raf); ui.raf = 0; } }
  const saveCfg = () => { const c = Object.assign({}, S.cfg); delete c.hidden; const old = BL.store.get('tank', null) || {}; BL.store.set('tank', Object.assign({}, old, { cfg: c, truth: S.showTruth, fn: old.fn | 0 })); };
  // The fault a "Find the fault" page opens with follows a fixed rotation, not a chance draw at each opening: a fault changes some controls (the
  // detector, the scan type, the field), so a draw made the set-up after Start differ from run to run, and a mission test could not tell that from a
  // set-up that was not put back. The rotation is (fo + 5 fn) mod 16: fn counts the openings and is kept with the page's settings; fo is an offset
  // from 0 to 15, drawn once for each saved record on first use (no personal data), so trainees meet the faults in different orders while each
  // trainee's order is the same every time. A test sets fo in the record to fix the order. A record with a count but no offset (made before the
  // offset existed) takes 3, the start of the rotation it was using, so it carries on as before.
  function faultSeed(fo, n) { return ((fo | 0) + (n | 0) * 5 + 160) % 16; }
  function nextFaultSeed() {
    const old = BL.store.get('tank', null) || {}, n = old.fn | 0;
    const fo = Number.isInteger(old.fo) && old.fo >= 0 && old.fo <= 15 ? old.fo : (n > 0 ? 3 : Math.floor(Math.random() * 16));
    try { BL.store.set('tank', Object.assign({}, old, { fn: n + 1, fo: fo })); } catch (e) { /* storage may be unavailable */ }
    return faultSeed(fo, n);
  }

  function loadPreset(p) {
    stopAnim(); S.log = []; S.fault = null;
    S.cfg = Object.assign({}, DEF, p.cfg, { seed: 11, hidden: null });
    if (p.fault) newFault(nextFaultSeed(), true);
    S.showTruth = !p.fault;
    rebuild();
    // A preset only sets the tank up. It never scans by itself: a scan the trainee did not start must not read as a result
    // (or earn a mission star). The page says what to press, and what the preset wants compared.
    S.done = false; S.running = false; S.last = null; ui.res = null;
    drawIdle(); setRunBtn(); renderResults();
    const more = (p.extra || []).map(x => (DET[x.det] ? DET[x.det].name.split(',')[0].toLowerCase() : x.det));
    setProbe('Nothing scanned yet. Press Run scan' + (more.length ? ', then change the detector to the ' + more.join(' and the ') + ' and scan again to compare' : '') + '.');
  }
  function newFault(seed, keep) {
    const f = FAULTS[seed % FAULTS.length], sign = (seed >> 3) & 1 ? 1 : -1, m = f.make(sign);
    S.fault = { id: f.id, hidden: m.hidden || null, seed: seed, guessed: null, revealed: false, tries: 0 };
    if (m.cfg) Object.assign(S.cfg, m.cfg);
    S.cfg.hidden = m.hidden || null; S.showTruth = false;
    if (!keep) { S.log = []; rebuild(); drawIdle(); }
  }

  // The mission, and the run of it, that is live when a scan starts. A scan earns mission credit only if it was started
  // while that mission was active and the mission has not been restarted since (BL.missions keeps the run's start time).
  function missionRun() {
    try {
      const id = BL.missions && BL.missions.active && BL.missions.active(); if (!id) return null;
      const s = BL.store.get(BL.missions.KEY || 'missions', null), e = s && s.m && s.m[id];
      return { id: id, r: e && e.r ? e.r : 0 };
    } catch (err) { return null; }
  }
  function counts(res, id) { const m = res && res.mission, now = m ? missionRun() : null; return !!(m && now && m.id === id && now.id === id && now.r === m.r); }
  function startScan(cfg) {
    stopAnim();
    cfg = Object.assign({}, cfg, { hidden: S.cfg.hidden });
    let res;
    try { res = scan(cfg); } catch (err) { BL.toast('That set-up cannot be scanned: ' + err.message); S.running = false; setRunBtn(); return; }
    res.mission = missionRun();
    S.done = false; S.stale = false; S.running = true; ui.selected = null; if (ui.sampleBox) BL.clear(ui.sampleBox); ui.res = res; ui.sim = 0; ui.last = 0; ui.shown = 0;
    ui.predGiven = null; ui.predOK = false; if (ui.pred) { try { ui.predGiven = W3.num(ui.pred.value()); } catch (e) { ui.predGiven = null; } }
    if (reduced()) { finish(res); return; }
    const show = 7, speedup = Math.max(1, res.dur / show);
    const tick = ts => {
      if (!ui || ui.res !== res) return;
      if (!ui.last) ui.last = ts; const dt = Math.min(0.1, Math.max(0, (ts - ui.last) / 1000)); ui.last = ts;
      ui.sim += dt * speedup;
      if (ui.sim >= res.dur) { finish(res); return; }
      frame(res, ui.sim, ts); ui.raf = requestAnimationFrame(tick);
    };
    ui.raf = requestAnimationFrame(tick);
    frame(res, 0); setRunBtn();
  }
  function frame(res, t, ts) {
    let n = 0; while (n < res.t.length && res.t[n] <= t) n++;
    paint(res, t);
    // the chart follows the readings about twenty times a second; the picture moves every frame
    if (n !== ui.shown && (!ts || !ui.chartT || ts - ui.chartT >= 45)) { ui.shown = n; ui.chartT = ts || 0; drawChart(res, n); }
    const pos = scenePos(res, t, res.e).pp;
    setProbe('Detector at ' + (res.kind === 'pdd' || res.kind === 'tpr' ? 'depth ' + fmt.fix(pos.w, 1) + ' cm' : 'x ' + fmt.fix(pos.u, 1) + ', y ' + fmt.fix(pos.v, 1) + ' cm, depth ' + fmt.fix(pos.w, 1) + ' cm') + '. ' + n + ' of ' + res.x.length + ' readings.');
  }
  function finish(res) {
    stopAnim(); S.running = false; S.done = true; S.last = res; ui.res = res;
    addResult(res, false);
    paint(res, res.dur); drawChart(res, res.x.length); setRunBtn(); renderResults();
    try { afterScan(res); } catch (err) { /* a mission check never stops a scan */ }
    sampleControl(res);
    setProbe(res.x.length + ' readings in ' + fmt.fix(res.dur, 0) + ' s of scanning (shown faster than real time).');
    // the status region hears the headline numbers of the finished scan (the first three rows of the analysis table)
    try {
      if (BL.ui && BL.ui.announceResults) {
        const rr = rowsFor(res).filter(x => isFinite(x.m)).slice(0, 3);
        BL.ui.announceResults('Scan finished: ' + (rr.length ? rr.map(x => x.name + ' ' + x.f(x.m) + (x.unit ? ' ' + x.unit : '')).join(', ') : res.x.length + ' readings'));
      }
    } catch (err) { /* an announcement never stops a scan */ }
  }
  function sampleControl(res) {
    BL.clear(ui.sampleBox);
    if (res.kind === 'point' || res.kind === 'tpr') return;
    ui.sampleBox.appendChild(U().slider({ id: 'tank-sample', label: 'Inspect reading', min: 1, max: res.x.length, step: 1, value: 1, onChange: v => {
      if (S.stale || S.running) return;
      const i = Math.max(0, Math.min(res.x.length - 1, Math.round(v) - 1)); ui.selected = i;
      const path = res.P, span = path.xp(path.L) - path.xp(0), distance = span ? (res.x[i] - path.xp(0)) / span * path.L : 0;
      const pos = path.pos(distance), sampleRes = Object.assign({}, res, { sOfT: () => distance });
      paint(sampleRes, 0); drawChart(res);
      setProbe('Reading ' + (i + 1) + ': x ' + fmt.fix(pos.u, 2) + ', y ' + fmt.fix(pos.v, 2) + ', depth ' + fmt.fix(pos.w, 2) + ' cm; signal ' + fmt.fix(res.y[i], 2) + '. Synthetic detector noise; individual uncertainty is not estimated.');
    } }));
  }
  // ---- predictions and missions: judged on the finished scan
  const predKey = () => { const c = S.cfg, b = beamOf(c.beam); if (c.type === 'pdd' && b.kind !== 'electron') return 'd10'; if (c.type === 'cross' || c.type === 'inline') return 'pen'; return null; };
  function renderPredict() {
    if (!ui || !ui.predBox) return;
    const k = predKey();
    if (ui.predKey === k && (ui.pred || !k)) return;
    BL.clear(ui.predBox); ui.pred = null; ui.predKey = k; ui.predGiven = null;
    if (!k) return;
    const p = W3.predict(k === 'd10'
      ? { id: 'tank-predict-d10', prompt: 'Before you scan: what will the dose be at 10 cm depth, as a percentage of the maximum?', unit: '%', tolerance: 3, format: v => fmt.fix(v, 1) }
      : { id: 'tank-predict-pen', prompt: 'Before you scan: how wide will the penumbra (80 to 20 per cent) be at this depth?', unit: 'cm', tolerance: 0.15, format: v => fmt.fix(v, 2) });
    if (p && p.el) { ui.pred = p; ui.predBox.appendChild(p.el); }
  }
  function afterScan(res) {
    const A = res.analysis, T = res.truthAnalysis, bid = res.beam.id;
    const k = predKey();
    if (ui.pred && ui.predGiven !== null && ((k === 'd10' && res.kind === 'pdd') || (k === 'pen' && res.kind === 'prof'))) {
      const actual = k === 'd10' ? A.d10 : A.pen;
      if (W3.num(actual) !== null) { try { ui.pred.reveal(actual); } catch (e) { /* ignore */ } ui.predOK = Math.abs(ui.predGiven - actual) <= (k === 'd10' ? 3 : 0.15); }
      ui.predGiven = null;
    }
    if (res.kind === 'pdd' && bid === 'x6' && !S.fault && isFinite(A.dmax) && isFinite(T.dmax) && counts(res, 'tank-dmax')) {
      const close = Math.abs(A.dmax - T.dmax) <= 0.2;
      W3.step('tank-dmax', 0); W3.step('tank-dmax', 1); W3.step('tank-dmax', 2);
      W3.done('tank-dmax', { stars: W3.stars(1 + (close ? 1 : 0) + (close && ui.predOK ? 1 : 0)), value: A.dmax, unit: 'cm', note: 'dmax ' + fmt.fix(A.dmax, 2) + ' cm against ' + fmt.fix(T.dmax, 2) + ' cm in the beam data' });
    }
    if (res.kind === 'prof' && res.cfg.type === 'cross' && res.e.fx <= 1.5 && res.e.fy <= 1.5 && !S.fault) smallCheck(res);
    if (res.kind === 'pdd' && res.beam.kind === 'electron') electronCheck(res);
  }
  const SMALLDET = { micro: 1, diode: 1, sdiode: 1, diamond: 1, scint: 1 };
  function smallCheck() {
    const big = S.log.filter(r => r.kind === 'prof' && r.e.fx <= 1.5 && !SMALLDET[r.det.id] && r.det.id !== 'pp' && counts(r, 'tank-small'));
    const small = S.log.filter(r => r.kind === 'prof' && r.e.fx <= 1.5 && SMALLDET[r.det.id] && counts(r, 'tank-small'));
    if (big.length) W3.step('tank-small', 0);
    if (small.length) W3.step('tank-small', 1);
    if (!big.length || !small.length) { W3.progress('tank-small', big.length || small.length ? 0.5 : 0, 'One more scan with the other kind of detector'); return; }
    W3.step('tank-small', 2);
    const b = big[big.length - 1], sm = small[small.length - 1], narrower = sm.analysis.pen < b.analysis.pen, near = Math.abs(sm.analysis.width - sm.truthAnalysis.width) <= 0.1;
    W3.done('tank-small', { stars: W3.stars((narrower ? 2 : 1) + (narrower && near ? 1 : 0)), value: sm.analysis.pen, unit: 'cm', note: 'Penumbra ' + fmt.fix(sm.analysis.pen, 2) + ' cm with the ' + sm.det.name.split(',')[0].toLowerCase() + ' against ' + fmt.fix(b.analysis.pen, 2) + ' cm with the ' + b.det.name.split(',')[0].toLowerCase() });
  }
  function electronCheck(res) {
    if (!res || res.kind !== 'pdd' || res.beam.kind !== 'electron' || !res.doseAnalysis || !counts(res, 'tank-electron')) return;
    W3.step('tank-electron', 0);
    if (!S.convert) { W3.done('tank-electron', { stars: 1, note: 'Now switch on Convert ionisation to dose' }); return; }
    W3.step('tank-electron', 1);
    const close = Math.abs(res.doseAnalysis.i50 - res.truthAnalysis.i50) <= 0.1;
    W3.step('tank-electron', 2);
    W3.done('tank-electron', { stars: close ? 3 : 2, value: res.doseAnalysis.i50, unit: 'cm', note: 'R50 ' + fmt.fix(res.doseAnalysis.i50, 2) + ' cm against ' + fmt.fix(res.truthAnalysis.i50, 2) + ' cm true' });
  }
  function addResult(res, quiet) {
    res.id = (S.log.length ? S.log[S.log.length - 1].id : 0) + 1; res.show = true; S.log.push(res); S.last = res;
    while (S.log.length > 12) S.log.shift();
    const shown = S.log.filter(r => r.show); while (shown.length > 4) { shown.shift().show = false; }
    if (!quiet) saveCfg();
  }
  function setProbe(t) { const p = BL.$('tank-probe'); if (p) p.textContent = t; }
  // draw the picture now (the stage kit does the sizing; drawing at once keeps the scan smooth)
  function paint(res, t) { if (!ui || !ui.stage) return; ui.picRes = res; ui.picT = t; ui.stage.drawNow(); }

  // ---- the chart beside the picture
  const colours = ['--s1', '--s2', '--s3', '--s4'];
  function curveOf(res, n) {
    const useDose = res.quantity === 'ionisation' && S.convert && res.dose;
    const xs = useDose ? res.dose.x : res.x, ys = useDose ? res.dose.y : res.y;
    let pts = xs.map((x, i) => [x, ys[i]]);
    if (n !== undefined && n < res.x.length) { // while the scan runs, show the readings taken so far, in the order of time
      if (!res.order) res.order = res.x.map((x, i) => i).sort((p, q) => res.t[p] - res.t[q]);
      pts = res.order.slice(0, n).map(i => [res.x[i], res.y[i]]).sort((p, q) => p[0] - q[0]);
    }
    return pts.filter(p => p[0] >= (res.kind === 'pdd' ? -0.001 : -1e9));
  }
  function drawChart(res, n) {
    if (!ui || !ui.chart) return;
    const live = n !== undefined && n < res.x.length, mine = S.own && ownFits(S.own, res) ? S.own : null;
    const room = 4 - (S.showTruth ? 1 : 0) - (mine ? 1 : 0), series = [];
    const others = S.log.filter(r => r.show && r !== res).slice(-(Math.max(0, room - 1)));
    for (const r of others) series.push({ name: '#' + r.id + ' ' + r.det.name.split(',')[0], color: colours[(r.id - 1) % 3], pts: curveOf(r), width: 1.6 });
    const curName = (live || S.log.indexOf(res) < 0 ? 'Scan ' : '#' + res.id + ' ') + res.det.name.split(',')[0] + (res.quantity === 'ionisation' && !S.convert ? ' (ionisation)' : '');
    const cur = curveOf(res, live ? n : undefined);
    series.push({ name: curName, color: colours[((res.id || S.log.length + 1) - 1) % 3], pts: cur, width: 2.2 });
    if (S.showTruth) series.push({ name: 'True dose (beam model)', color: '--screen-ink', dash: [6, 4], width: 1.4, pts: res.truth.x.map((x, i) => [x, res.truth.y[i]]) });
    if (mine) series.push({ name: 'My data: ' + mine.name, color: '--s4', dash: [2, 3], width: 1.6, markers: mine.x.length <= 90 ? 'circle' : false, markerSize: 2.6, pts: mine.x.map((x, i) => [x, mine.y[i]]) });
    const A = res.analysis, marks = [];
    if (ui.selected !== null && ui.selected !== undefined) marks.push({ x: res.x[ui.selected], label: 'detector sample' });
    if (res.kind === 'pdd' && isFinite(A.dmax)) marks.push({ x: A.dmax, label: 'dmax' });
    if (res.kind === 'prof' && isFinite(A.width) && !live) { marks.push({ x: A.centre - A.width / 2, label: 'edge' }); marks.push({ x: A.centre + A.width / 2 }); }
    const xmax = res.kind === 'point' ? undefined : res.x[res.x.length - 1];
    const spec = { x: { label: res.xlab.replace(/ \(cm\)$/, ''), name: res.kind === 'point' ? 'field' : res.kind === 'pdd' || res.kind === 'tpr' ? 'depth' : 'position', unit: 'cm', min: res.kind === 'pdd' || res.kind === 'tpr' || res.kind === 'point' ? 0 : undefined, max: xmax },
      y: { label: res.ylab, unit: res.kind === 'tpr' || res.kind === 'point' ? '' : '%', min: 0 }, series: series, marks: marks, legendAlways: true, keepZoom: true, file: 'tank-' + res.cfg.type,
      label: TYPE_NAME[res.cfg.type || 'pdd'] + ' measured with ' + res.det.name + (S.showTruth ? ', with the true curve' : '') + '.', empty: 'Press Run scan.' };
    // the difference from the true curve, in its own panel, once the scan is complete
    if (S.showTruth && !live && (res.kind === 'pdd' || res.kind === 'prof')) {
      const tp = res.truth.x.map((x, i) => [x, res.truth.y[i]]), dp = [];
      for (const p of cur) { const t = BL.chartTicks ? BL.chartTicks.valueAt(tp, p[0]) : NaN; if (isFinite(t) && t > 5) dp.push([p[0], p[1] - t]); }
      if (dp.length > 3) spec.diff = { label: 'Measured minus true', name: 'difference', unit: '%', series: [{ name: 'Measured minus true', color: '--s2', width: 1.4, pts: dp }] };
    }
    ui.chart.set(spec);
  }
  function drawIdle() {
    if (!ui) return;
    ui.picRes = S.last && ui.res === S.last ? S.last : null; ui.picT = ui.picRes ? ui.picRes.dur : -1;
    if (ui.stage) ui.stage.redraw();
    if (S.last && ui.res === S.last) { drawChart(S.last); return; }
    const mine = S.own;
    ui.chart.set({ x: { label: 'Position', unit: 'cm' }, y: { label: '' }, series: mine ? [{ name: 'My data: ' + mine.name, color: '--s4', dash: [2, 3], pts: mine.x.map((x, i) => [x, mine.y[i]]) }] : [], legendAlways: !!mine, empty: 'Set up the tank and press Run scan.', label: 'Scan chart, empty until a scan is run' });
  }

  // ---- build the page
  function build(arg) {
    const ux = U();
    BL.clear(ui.root);
    const wb = ui.wb = ux.workbench({ id: 'tank', eyebrow: 'Beam lab', title: 'Water tank',
      purpose: 'A scanning water phantom. Set up the tank, choose a detector and a scan, watch the measurement, then compare it with the true dose and find out where any difference comes from.',
      presets: { view: 'tank', current: arg }, stageTitle: 'Scanning tank',
      limits: 'The true dose is this program’s beam model, which is approximate. Detector properties are typical values for each type, not those of any product; no perturbation correction is modelled beyond volume averaging and the effective point of measurement; the tilt is in the crossline plane only; polarity and stem effects are a fixed small share of the signal.',
      about: explainer() });
    ui.root.appendChild(wb.root);
    // the stage: picture and live chart side by side
    ui.cv = h('canvas', { class: 'tank-cv', id: 'tank-cv', role: 'img', 'aria-label': 'Side view of the scanning water tank under the beam, with the detector on its drive, and a beam’s-eye view' });
    ui.chartBox = h('div', { id: 'tank-chart' });
    const picBox = h('div', { class: 'tank-pic' }, ui.cv);
    wb.stage.appendChild(h('div', { class: 'tank-stage' }, picBox, h('div', { class: 'tank-chartbox' }, h('div', { class: 'tank-chart-title', text: 'Measured curve' }), ui.chartBox)));
    wb.stageEl.appendChild(h('div', { class: 'wb-stage-foot' }, h('span', { id: 'tank-probe', text: '' })));
    ui.stage = ux.stage(ui.cv, { world: { x0: -46, x1: 46, y0: -31, y1: 41 }, pad: { l: 8, r: 8, t: 30, b: 10 }, aspect: 1.02, minH: 300, maxH: 640, draw: (c, st) => drawScene(c, st, ui.picRes, ui.picT === undefined ? -1 : ui.picT, S.cfg) });
    ui.chart = new BL.Chart(ui.chartBox, { aspect: 0.95, maxH: 560, minH: 240, screen: true });
    // toolbar
    ui.runBtn = ux.button({ id: 'tank-run', label: 'Run scan', icon: 'play', kind: 'primary', onClick: () => { if (!S.running) startScan(S.cfg); } });
    const tb = wb.toolbar;
    ui.sampleBox = h('div', { id: 'tank-samples' }); wb.stageEl.appendChild(ui.sampleBox);
    tb.appendChild(ui.runBtn);
    tb.appendChild(ux.button({ id: 'tank-stop', label: 'Stop', icon: 'stop', size: 'small', onClick: () => { if (S.running) { stopAnim(); S.running = false; setRunBtn(); } } }));
    tb.appendChild(h('span', { class: 'wb-status' }, h('span', { class: 'lamp', id: 'tank-lamp' }, h('i'), h('span', { id: 'tank-status', text: 'Ready' }))));
    // the right-hand end: zoom, fit, then Missions and Focus (the workbench's own), then the "More" menu for the quiet actions
    const endEl = tb.querySelector('.wb-toolbar-end') || tb;
    const tools = ui.stage.tools('tank');
    for (let i = tools.length - 1; i >= 0; i--) endEl.insertBefore(tools[i], endEl.firstChild);
    const moreBtn = ux.button({ id: 'tank-more', icon: 'more', kind: 'quiet', size: 'small', title: 'More', ariaLabel: 'More: load my own scans, copy as text, clear the log' });
    const moreItems = [
      { id: 'tank-own-load', label: 'Load my own scans', onSelect: () => { if (BL.importer && BL.importer.open) openImporter(); else BL.toast('Loading your own scans is not available here.'); } },
      { id: 'tank-copy', label: 'Copy as text', onSelect: () => { if (S.last) BL.copy(reportText(S.last), 'Copied the results as text'); else BL.toast('Run a scan first.'); } },
      { id: 'tank-clear', label: 'Clear the log', onSelect: () => { S.log = []; S.last = null; ui.res = null; renderResults(); drawIdle(); } }];
    endEl.appendChild(moreBtn);
    ux.menu(moreBtn, { id: 'tank-more-menu', label: 'More actions', items: moreItems });
    // tiles, panels
    ui.tiles = wb.tiles;
    ui.notes = h('div', { class: 'tank-notes span-all', id: 'tank-notes' });
    // each slot is display: contents, so the panels inside are the grid items (analysis and log side by side, own data across)
    ui.fault = h('div', { class: 'wb-slot', id: 'tank-fault' }); ui.predBox = h('div', { class: 'wb-slot', id: 'tank-predict' });
    W3.hint(wb, 'tank-try', 'guess the dose at 10 cm, then press Run scan.');
    ui.results = h('div', { class: 'wb-slot', id: 'tank-results' }); ui.log = h('div', { class: 'wb-slot', id: 'tank-logbox' }); ui.ownBox = h('div', { class: 'wb-slot', id: 'tank-own' });
    wb.panels.appendChild(ui.predBox); wb.panels.appendChild(ui.fault); wb.panels.appendChild(ui.notes); wb.panels.appendChild(ui.results); wb.panels.appendChild(ui.log); wb.panels.appendChild(ui.ownBox);
    ui.off = BL.onTheme(() => { if (ui && ui.stage) ui.stage.redraw(); });
    controls(); setRunBtn(); renderResults(); renderFault(); renderOwn(); renderPredict();
  }
  function rebuild() {
    if (!ui) return;
    const id = document.activeElement && document.activeElement.id;
    controls(); renderFault(); renderPredict();
    if (id) { const el = BL.$(id); if (el && el.focus && document.activeElement !== el) { try { el.focus({ preventScroll: true }); } catch (e) { /* focus is a nicety */ } } }
  }

  // ---- the controls in the rail
  function changed(rb) {
    saveCfg();
    if (ui) {
      stopAnim(); S.running = false; S.done = false; S.stale = !!S.last; ui.res = null; ui.selected = null;
      if (ui.sampleBox) BL.clear(ui.sampleBox);
      if (rb) rebuild();
      drawIdle(); setRunBtn(); renderResults();
      setProbe('Settings changed. Run a new scan; earlier scans remain in the log with their original settings.');
    }
    if (S.own) renderOwn();
  }
  const setKey = (key, rb) => v => { S.cfg[key] = v; changed(rb); };
  function controls() {
    const ux = U(), c = S.cfg, el = ui.wb.rail, e = effective(c), det = DET[c.det] || DET.farmer, electron = e.b.kind === 'electron';
    BL.clear(el);
    const beamItems = (() => { const fam = { photon: [], electron: [] }; for (const m of BL.beams.list()) (m.kind === 'electron' ? fam.electron : fam.photon).push([m.id, m.name]); return [{ group: 'Photons', items: fam.photon }, { group: 'Electrons', items: fam.electron }].filter(g => g.items.length); })();
    // every group but Beam and field (and the scan type) is folded; one holding a value the trainee changed stays open for the visit
    const openState = ui.open || (ui.open = {});
    const differs = keys => keys.some(k => c[k] !== DEF[k]);
    const grp = (title, id, kids, nondefault) => {
      if (nondefault && openState[id] === undefined) openState[id] = true;
      const g = ux.group(title, kids, { collapsible: true, open: !!openState[id], id: id });
      try { if (g.firstChild) g.firstChild.addEventListener('click', () => { openState[id] = !g.open; }); } catch (e) { /* a folded group is a nicety */ }
      return g;
    };
    el.appendChild(ux.group('Beam and field', [
      ux.select({ id: 'tank-beam', label: 'Beam', items: beamItems, value: c.beam, onChange: v => { S.cfg.beam = v; const bm = beamOf(v); S.cfg.ssd = bm.ssd0 || 100; if (bm.kind === 'electron' && S.cfg.type === 'tpr') S.cfg.type = 'pdd'; changed(true); } }),
      // the beam list names machines, so the statement about names travels with it
      ux.notice({ id: 'tank-notice', textId: 'tank-notice-text', open: true }),
      ux.slider({ id: 'tank-fx', label: 'Field size, X (crossline)', min: 0.5, max: 40, step: 0.1, log: true, value: c.fx, unit: 'cm', decimals: 1, onChange: setKey('fx', false) }),
      ux.slider({ id: 'tank-fy', label: 'Field size, Y (inline)', min: 0.5, max: 40, step: 0.1, log: true, value: c.fy, unit: 'cm', decimals: 1, onChange: setKey('fy', false) }),
    ], { hint: 'Field sizes are set at the isocentre distance (' + fmt.sig(e.sad, 3) + ' cm).' }));
    const orientSeg = det.kind === 'pp' ? h('p', { class: 'ui-hint', text: 'A plane-parallel chamber faces the beam.' }) : ux.seg({ id: 'tank-orient', label: 'Orientation', items: [['perp', 'Across, inline'], ['perpx', 'Across, crossline'], ['end', 'End-on']], value: e.orient, block: true, size: 'small', onChange: setKey('orient', true) });
    el.appendChild(grp('Detector', 'tank-g-detector', [
      ux.select({ id: 'tank-det', label: 'Detector', items: DET_LIST.map(k => [k, DET[k].name]), value: c.det, onChange: v => { S.cfg.det = v; S.cfg.orient = ''; changed(true); } }),
      orientSeg,
      ux.toggle({ id: 'tank-shift', label: 'Apply the effective-point shift', value: !!c.shift, help: 'A cylindrical chamber across the beam reads the dose about 0.6 r upstream of its centre in a photon beam (0.5 r in electrons). With the shift on, the drive places the chamber deeper by that distance so the reading belongs to the plotted depth.', onChange: setKey('shift', false) }),
      h('p', { class: 'ui-hint', id: 'tank-detinfo', text: 'Typical: radius ' + fmt.sig(det.r * 10, 2) + ' mm' + (det.L > 0.05 ? ', length ' + fmt.sig(det.L * 10, 2) + ' mm' : '') + '; shift ' + fmt.fix(e.delta * 10, 1) + ' mm. ' + det.use }),
    ], differs(['det', 'orient', 'shift'])));
    const types = TYPE_SHORT.filter(t => !(electron && t[0] === 'tpr'));
    // the scan type and direction stay in sight; range, mode, speed, smoothing, step, integration time and seed are one fold away
    const scanKids = [ux.seg({ id: 'tank-type', label: 'Scan', items: types, value: c.type, block: true, size: 'small', onChange: v => { S.cfg.type = v; S.cfg.range = 0; changed(true); } })];
    const moreKids = [];
    if (c.type !== 'point') scanKids.push(ux.seg({ id: 'tank-dir', label: 'Direction', items: c.type === 'pdd' || c.type === 'tpr' ? [['down', 'Away from the surface'], ['up', 'Towards it']] : [['down', 'Left to right'], ['up', 'Right to left']], value: c.dir, block: true, size: 'small', onChange: setKey('dir', false) }));
    else scanKids.push(h('p', { class: 'ui-hint', text: 'One reading at each field side, with the detector on the axis at the profile depth.' }));
    if (c.type !== 'tpr' && c.type !== 'point') moreKids.push(ux.number({ id: 'tank-range', label: c.type === 'pdd' ? 'Depth range (0 = automatic)' : 'Scan length (0 = automatic)', value: c.range, min: 0, max: c.type === 'pdd' ? 40 : 60, step: 1, unit: 'cm', onChange: setKey('range', false) }));
    if (c.type !== 'point') moreKids.push(ux.seg({ id: 'tank-mode', label: 'Mode', items: [['cont', 'Continuous'], ['step', 'Step by step']], value: c.mode, block: true, size: 'small', onChange: setKey('mode', true) }));
    if (c.mode === 'cont' && c.type !== 'point') {
      moreKids.push(ux.slider({ id: 'tank-speed', label: 'Speed', min: 0.1, max: 6, step: 0.1, value: c.speed, unit: 'cm/s', decimals: 1, onChange: setKey('speed', false) }));
      moreKids.push(ux.slider({ id: 'tank-tau', label: 'Electrometer smoothing', min: 0, max: 2, step: 0.01, value: c.tau, unit: 's', decimals: 2, help: 'The time constant of the electrometer’s filter. The curve lags the detector by about speed × time constant in the direction of travel.', onChange: setKey('tau', false) }));
    } else moreKids.push(ux.number({ id: 'tank-step', label: 'Step', value: c.step, min: 0.02, max: 2, step: 0.05, unit: 'cm', onChange: setKey('step', false) }));
    moreKids.push(ux.slider({ id: 'tank-tint', label: 'Integration time', min: 0.02, max: 5, step: 0.01, log: true, value: c.tint, unit: 's', decimals: 2, help: 'Each reading averages the signal over this time. Noise falls with its square root; in a continuous scan the detector also moves during it.', onChange: setKey('tint', false) }));
    moreKids.push(ux.number({ id: 'tank-seed', label: 'Random seed', value: c.seed, min: 1, max: 99999, step: 1, hint: 'The same seed gives the same noise, so a scan can be repeated exactly.', onChange: setKey('seed', false) }));
    if (differs(['range', 'mode', 'speed', 'tau', 'step', 'tint', 'seed']) && openState['tank-scan-more'] === undefined) openState['tank-scan-more'] = true;
    const scanMore = ux.disclosure('More scan settings', moreKids, { id: 'tank-scan-more', open: !!openState['tank-scan-more'] });
    try { if (scanMore.firstChild) scanMore.firstChild.addEventListener('click', () => { openState['tank-scan-more'] = !scanMore.open; }); } catch (e) { /* a folded group is a nicety */ }
    scanKids.push(scanMore);
    el.appendChild(grp('Scan', 'tank-g-scan', scanKids, true));
    const tankKids = [
      ux.slider({ id: 'tank-ssd', label: 'SSD', min: 70, max: 130, step: 0.5, value: c.ssd, unit: 'cm', decimals: 1, onChange: setKey('ssd', false) }),
      ux.slider({ id: 'tank-depth', label: 'Depth for profiles', min: 0, max: 35, step: 0.1, value: c.depth, unit: 'cm', decimals: 1, onChange: setKey('depth', false) }),
      ux.seg({ id: 'tank-origin', label: 'Origin of the drive', items: [['scan', 'Found by scanning'], ['eye', 'Set by eye']], value: c.origin, block: true, size: 'small', onChange: setKey('origin', true) }),
    ];
    if (c.origin === 'eye') tankKids.push(h('div', { class: 'ui-pair' }, ux.number({ id: 'tank-eyeX', label: 'Error, crossline', value: c.eyeX, min: -1, max: 1, step: 0.05, unit: 'cm', onChange: setKey('eyeX', false) }), ux.number({ id: 'tank-eyeY', label: 'Error, inline', value: c.eyeY, min: -1, max: 1, step: 0.05, unit: 'cm', onChange: setKey('eyeY', false) })));
    el.appendChild(grp('Tank', 'tank-g-tank', tankKids, differs(['ssd', 'depth', 'origin', 'eyeX', 'eyeY'])));
    el.appendChild(ux.group('Set-up errors', [
      ux.slider({ id: 'tank-gantry', label: 'Gantry error', min: -5, max: 5, step: 0.1, value: c.gantry, unit: '°', decimals: 1, onChange: setKey('gantry', false) }),
      ux.slider({ id: 'tank-tilt', label: 'Tank tilt', min: -3, max: 3, step: 0.1, value: c.tilt, unit: '°', decimals: 1, onChange: setKey('tilt', false) }),
      ux.slider({ id: 'tank-wlevel', label: 'Water level error', min: -1, max: 1, step: 0.05, value: c.wlevel, unit: 'cm', decimals: 2, onChange: setKey('wlevel', false) }),
    ], { collapsible: true, open: !!(c.gantry || c.tilt || c.wlevel || openState['tank-errors']), id: 'tank-errors' }));
    el.appendChild(grp('Reference and electrometer', 'tank-g-ref', [
      ux.toggle({ id: 'tank-ref', label: 'Reference detector on', value: !!c.ref, onChange: setKey('ref', false) }),
      det.gap ? h('div', { class: 'ui-pair' }, ux.number({ id: 'tank-bias', label: 'Bias', value: c.bias, min: 10, max: 600, step: 10, unit: 'V', onChange: setKey('bias', false) }), ux.seg({ id: 'tank-pol', label: 'Polarity', items: [[1, '+'], [-1, '−']], value: c.pol, block: true, onChange: v => { S.cfg.pol = +v; changed(false); } })) : h('p', { class: 'ui-hint', text: 'This detector has no bias voltage.' }),
    ], differs(['ref', 'bias', 'pol'])));
    el.appendChild(grp('Display', 'tank-g-display', [
      ux.toggle({ id: 'tank-truth', label: 'Show the true curve', value: S.showTruth, hint: 'A tutor can hide it.', onChange: v => { S.showTruth = v; if (S.last) drawChart(S.last); renderResults(); saveCfg(); } }),
      electron ? ux.toggle({ id: 'tank-convert', label: 'Convert ionisation to dose', value: S.convert, onChange: v => { S.convert = v; if (S.last) { drawChart(S.last); renderResults(); electronCheck(S.last); } } }) : null,
    ], !S.showTruth || S.convert));
  }
  function setRunBtn() {
    const b = BL.$('tank-run'); if (b) { if (b.setLabel) b.setLabel(S.running ? 'Scanning…' : 'Run scan'); else b.textContent = S.running ? 'Scanning…' : 'Run scan'; b.disabled = !!S.running; }
    const st = BL.$('tank-status'); if (st) st.textContent = S.running ? 'Scanning' : S.done ? 'Done' : 'Ready';
    const lamp = BL.$('tank-lamp'); if (lamp) lamp.classList.toggle('on', !!S.running);
  }

  // ---- results: tiles for the headline numbers, the full analysis table, notes and the scan log
  const TOL = { dmax: 0.2, d10: 1, d20: 1, pdd2010: 0.01, tpr2010: 0.01, surface: 2, i50: 0.2, r50: 0.2, r80: 0.2, r90: 0.2, rp: 0.2, tail: 0.5, width: 0.2, centre: 0.2, pen: 0.2, penRenorm: 0.2, flat: 1, symArea: 1, symPoint: 1 };
  function rowsFor(res) {
    const A = S.convert && res.doseAnalysis ? res.doseAnalysis : res.analysis, T = res.truthAnalysis, f1 = v => fmt.fix(v, 1), f2 = v => fmt.fix(v, 2), f3 = v => fmt.fix(v, 3), r = [];
    const add = (key, name, a, t, f, unit) => r.push({ key: key, name: name, m: a, t: t, f: f, unit: unit || '' });
    if (res.kind === 'pdd') {
      add('dmax', 'Depth of maximum', A.dmax, T.dmax, f2, 'cm');
      if (res.beam.kind === 'electron') {
        if (res.quantity === 'ionisation' && !S.convert) add('i50', 'I50, depth of 50% ionisation', A.i50, NaN, f2, 'cm');
        add('r50', res.quantity === 'ionisation' && !S.convert ? 'R50 from I50 (TG-51)' : 'R50, depth of 50% dose', res.quantity === 'ionisation' && !S.convert ? 1.029 * A.i50 - 0.06 : A.i50, T.i50, f2, 'cm');
        add('r80', 'R80', A.r80, T.r80, f2, 'cm'); add('r90', 'R90', A.r90, T.r90, f2, 'cm'); add('rp', 'Rp, practical range', A.rp, T.rp, f2, 'cm'); add('tail', 'Bremsstrahlung tail', A.tail, T.tail, f1, '%');
      } else { add('d10', 'Dose at 10 cm', A.d10, T.d10, f1, '%'); add('d20', 'Dose at 20 cm', A.d20, T.d20, f1, '%'); add('pdd2010', 'PDD 20,10', A.pdd2010, T.pdd2010, f3); add('tpr2010', 'TPR 20,10 (estimate from PDD 20,10)', A.tpr2010, T.tpr2010, f3); }
      add('surface', 'Dose at 0.5 cm depth', A.surface, T.surface, f1, '%');
    } else if (res.kind === 'tpr') { add('dmax', 'Depth of maximum', A.dmax, T.dmax, f2, 'cm'); add('tpr2010', 'TPR 20,10', A.tpr2010, T.tpr2010, f3); }
    else if (res.kind === 'point') { for (let i = 0; i < A.of.length; i++) add('of' + A.of[i][0], 'Output factor, ' + A.of[i][0] + ' × ' + A.of[i][0] + ' cm²', A.of[i][1], T.of[i][1], f3); }
    else {
      add('width', res.beam.fff ? 'Field width (at the edge)' : 'Field width (50%)', A.width, T.width, f2, 'cm'); add('centre', 'Centre offset', A.centre, T.centre, f2, 'cm');
      add('pen', 'Penumbra, 80–20%', A.pen, T.pen, f2, 'cm');
      if (res.beam.fff) add('penRenorm', 'Penumbra, renormalised to the edge dose', A.penRenorm, T.penRenorm, f2, 'cm');
      add('flat', res.beam.fff ? 'Flatness (not meaningful for FFF)' : 'Flatness, (max−min)/(max+min)', A.flat, T.flat, f2, '%'); add('symArea', 'Symmetry, area', A.symArea, T.symArea, f2, '%'); add('symPoint', 'Symmetry, largest point ratio', A.symPoint, T.symPoint, f2, '%');
    }
    return r;
  }
  function reportText(res) {
    const lines = ['Water tank scan #' + (res.id || '') + ': ' + TYPE_NAME[res.cfg.type || 'pdd'] + ', ' + res.beam.name + ', field ' + res.e.fx + ' × ' + res.e.fy + ' cm, SSD ' + res.e.ssd + ' cm' + (res.kind === 'prof' || res.kind === 'point' ? ', depth ' + res.e.depth + ' cm' : ''),
      'Detector: ' + res.det.name + ', ' + (res.e.mode === 'cont' && res.kind !== 'point' ? 'continuous at ' + res.e.speed + ' cm/s' : 'step ' + res.e.step + ' cm') + ', integration ' + res.e.tint + ' s, reference ' + (res.e.ref ? 'on' : 'off') + ', shift ' + (res.cfg.shift === false ? 'not applied' : 'applied')];
    for (const r of rowsFor(res)) lines.push(r.name + ': ' + (isFinite(r.m) ? r.f(r.m) : '–') + (r.unit ? ' ' + r.unit : '') + (S.showTruth && isFinite(r.t) ? '   (true ' + r.f(r.t) + ')' : S.fault && isFinite(r.t) ? '   (beam data ' + r.f(r.t) + ')' : ''));
    for (const n of res.notes) lines.push('Note: ' + n);
    lines.push('Duration of the scan: ' + fmt.fix(res.dur, 0) + ' s; ' + res.x.length + ' readings.');
    return lines.join('\n');
  }
  const TILE_KEYS = { pdd: ['dmax', 'd10', 'd20', 'pdd2010', 'tpr2010'], pdde: ['dmax', 'r50', 'r80', 'rp'], tpr: ['dmax', 'tpr2010'], prof: ['width', 'centre', 'pen', 'flat', 'symPoint'] };
  const TILE_NAME = { dmax: 'Depth of maximum', d10: 'Dose at 10 cm', d20: 'Dose at 20 cm', pdd2010: 'PDD 20,10', tpr2010: 'TPR 20,10', r50: 'R50', r80: 'R80', rp: 'Practical range', width: 'Field width', centre: 'Centre offset', pen: 'Penumbra 80–20%', flat: 'Flatness', symPoint: 'Symmetry (point)' };
  function renderTiles(res) {
    const ux = U(), box = ui.tiles; BL.clear(box);
    if (!res) return;
    const rows = rowsFor(res), showT = S.showTruth || !!S.fault, word = S.fault && !S.showTruth ? 'beam data' : 'true';
    const keys = res.kind === 'pdd' ? (res.beam.kind === 'electron' ? TILE_KEYS.pdde : TILE_KEYS.pdd) : res.kind === 'tpr' ? TILE_KEYS.tpr : res.kind === 'prof' ? TILE_KEYS.prof : [];
    for (const k of keys) {
      const r = rows.find(x => x.key === k); if (!r) continue;
      const diff = isFinite(r.m) && isFinite(r.t) ? r.m - r.t : NaN, tol = TOL[k];
      box.appendChild(ux.tile({ id: 'tank-tile-' + k, label: k === 'r50' && res.quantity === 'ionisation' && !S.convert ? 'R50 from I50' : TILE_NAME[k] || r.name, value: isFinite(r.m) ? r.f(r.m) : null, unit: r.unit,
        sub: showT && isFinite(r.t) ? word + ' ' + r.f(r.t) + (r.unit ? (r.unit === '%' ? '%' : ' ' + r.unit) : '') : '', state: showT && isFinite(diff) && tol ? (Math.abs(diff) <= tol ? 'good' : 'warn') : '', stateLabel: showT && isFinite(diff) && tol ? (Math.abs(diff) <= tol ? 'Agrees' : 'Differs') : '' }));
    }
    if (res.kind === 'point') { const A = res.analysis.of, sm = A[0], i10 = A.find(a => a[0] === 10); box.appendChild(ux.tile({ id: 'tank-tile-of', label: 'Output factor, ' + sm[0] + ' × ' + sm[0] + ' cm²', value: fmt.fix(sm[1], 3), sub: S.showTruth ? 'true ' + fmt.fix(res.truthAnalysis.of[0][1], 3) : '' })); if (i10) box.appendChild(ux.tile({ id: 'tank-tile-of10', label: 'Reference field', value: '10 × 10', unit: 'cm²' })); }
    box.appendChild(ux.tile({ id: 'tank-tile-readings', label: 'Readings', value: String(res.x.length), sub: fmt.fix(res.dur, 0) + ' s of scanning, ' + res.det.name.split(',')[0].toLowerCase() }));
  }
  function renderResults() {
    if (!ui) return;
    const ux = U();
    BL.clear(ui.results); BL.clear(ui.notes); BL.clear(ui.log);
    const res = S.last;
    renderTiles(S.stale ? null : res);
    if (S.stale) ui.notes.appendChild(ux.callout('warn', 'Settings changed. Analysis below belongs to the earlier scan and its original settings. Run a new scan to update.', { title: 'Earlier scan' }));
    if (res) {
      for (const n of res.notes) ui.notes.appendChild(ux.callout('warn', n, { title: 'Check the scan settings' }));
      if (res.quantity === 'ionisation') ui.notes.appendChild(ux.callout('note', 'A chamber in an electron beam reads ionisation, not dose. The depth of 50% ionisation (I50) is deeper than the depth of 50% dose (R50) by about 3%, and the water-to-air stopping-power ratio changes with depth, so the dose curve is not the ionisation curve. Turn on “Convert ionisation to dose” to apply the TG-51 relation for R50 and the stopping-power ratio at each depth (computed by this program from its own electron fluence and stopping powers; an estimate).', { title: 'Ionisation is not dose' }));
      const inFault = S.fault && !S.fault.revealed && !S.showTruth, showT = S.showTruth || !!S.fault;
      const cols = [{ key: 'name', label: 'Quantity' }, { key: 'mt', label: 'Measured', num: true, cellId: r => 'tank-m-' + r.key }];
      if (showT) cols.push({ key: 'tt', label: inFault ? 'Beam data' : 'True', num: true, cellId: r => 'tank-t-' + r.key }, { key: 'dt', label: 'Difference', num: true, cls: r => (r.bad ? 'tank-bad' : '') });
      const rows = rowsFor(res).map(r => ({ key: r.key, name: r.name, mt: isFinite(r.m) ? r.f(r.m) + (r.unit ? ' ' + r.unit : '') : '–', tt: isFinite(r.t) ? r.f(r.t) + (r.unit ? ' ' + r.unit : '') : '–',
        dt: isFinite(r.m) && isFinite(r.t) ? (r.m - r.t >= 0 ? '+' : '−') + r.f(Math.abs(r.m - r.t)) : '', bad: isFinite(r.m) && isFinite(r.t) && Math.abs(r.m - r.t) > 0.03 * Math.max(1, Math.abs(r.t)) }));
      const table = ux.table({ id: 'tank-analysis', columns: cols, rows: rows, dense: false });
      table.table.classList.add('tank-tbl');
      ui.results.appendChild(ux.panel('Analysis of scan #' + res.id + ': ' + TYPE_NAME[res.cfg.type || 'pdd'], [table,
        h('p', { class: 'small dim', text: res.det.name + '. ' + res.x.length + ' readings in ' + fmt.fix(res.dur, 0) + ' s. ' + (res.kind === 'prof' ? 'Penumbra and flatness follow the usual definitions: 80–20% of the central-axis dose; flatness over the central 80% of the width; the largest ratio of mirrored points for the point symmetry.' : res.kind === 'pdd' && res.beam.kind !== 'electron' ? 'TPR 20,10 is estimated as 1.2661 PDD 20,10 − 0.0595 (IAEA TRS-398), valid for a 10 × 10 cm² field at an SSD of 100 cm.' : '') })],
      { id: 'tank-analysis-panel', help: 'Measured: this scan, analysed. True: the same analysis on the beam model’s dose in the nominal geometry. A difference larger than 3% of the true value is marked.' }));
    }
    if (S.log.length) {
      const rows = S.log.slice().reverse().map(r => {
        const cb = h('input', { type: 'checkbox', class: 'ui-check', id: 'tank-show-' + r.id, 'aria-label': 'Show scan ' + r.id + ' on the chart' }); cb.checked = !!r.show;
        cb.addEventListener('change', () => { r.show = cb.checked; const sh = S.log.filter(q => q.show); while (sh.length > 4) { const o = sh.shift(); if (o !== r) o.show = false; else { sh.push(sh.shift()); } } if (S.last) drawChart(S.last); renderResults(); });
        const key = r.kind === 'pdd' ? (r.beam.kind === 'electron' ? 'R50 ' + fmt.fix(r.analysis.r50, 2) + ' cm' : 'dmax ' + fmt.fix(r.analysis.dmax, 2) + ' cm') : r.kind === 'prof' ? 'width ' + fmt.fix(r.analysis.width, 2) + ', pen. ' + fmt.fix(r.analysis.pen, 2) + ' cm' : r.kind === 'tpr' ? 'TPR 20,10 ' + fmt.fix(r.analysis.tpr2010, 3) : 'point readings';
        return [cb, '#' + r.id, TYPE_NAME[r.cfg.type || 'pdd'], r.beam.name, r.det.name.split(',')[0], r.x.length + ' pts, ' + fmt.fix(r.dur, 0) + ' s', key,
          U().button({ id: 'tank-del-' + r.id, label: 'Remove', kind: 'quiet', size: 'small', onClick: () => { S.log = S.log.filter(q => q !== r); if (S.last === r) S.last = S.log[S.log.length - 1] || null; ui.res = S.last; renderResults(); if (S.last) drawChart(S.last); else drawIdle(); } })];
      });
      const t = ux.table({ id: 'tank-log', columns: [{ label: 'Show' }, { label: 'No.', num: true }, { label: 'Scan' }, { label: 'Beam' }, { label: 'Detector' }, { label: 'Size', num: true }, { label: 'Result' }, { label: '' }], rows: rows, dense: true });
      ui.log.appendChild(ux.panel('Scan log', t, { id: 'tank-log-panel', help: 'Tick up to four scans to overlay them on the chart.' }));
    }
  }

  // ---- find the fault
  function renderFault() {
    if (!ui) return;
    const ux = U();
    BL.clear(ui.fault);
    const F = S.fault; if (!F) return;
    const def = FAULTS.find(f => f.id === F.id);
    const sel = ux.select({ id: 'tank-fault-dx', label: 'Your diagnosis', items: [['', 'Choose a diagnosis…']].concat(FAULTS.map(f => [f.id, f.name])), value: F.guessed || '' });
    const msg = h('div', { id: 'tank-fault-msg', class: 'stack' });
    if (F.revealed) msg.appendChild(ux.callout('note', h('p', null, h('b', { text: 'The fault was: ' + def.name + '. ' }), def.hint)));
    else if (F.guessed) msg.appendChild(ux.callout(F.guessed === F.id ? 'good' : 'warn', F.guessed === F.id ? 'Correct. ' + def.name + '. Tries: ' + F.tries + '.' : 'Not that one. Look again at what changes with depth, with detector, and with scan direction.'));
    ui.fault.appendChild(ux.panel('Find the fault', [h('p', { class: 'prose', text: 'The tank has one set-up error that you cannot see in the controls. Scan, compare with the beam data and with each other, and name the error. The true curve is hidden until you reveal the answer.' }),
      h('div', { class: 'row', style: 'align-items:flex-end' }, h('div', { class: 'grow', style: 'flex:1 1 240px' }, sel),
        ux.button({ id: 'tank-fault-check', label: 'Check', kind: 'primary', onClick: () => { const v = sel.value; if (!v) { BL.toast('Choose a diagnosis first.'); return; } F.guessed = v; F.tries++; renderFault(); const live = missionRun(), scanned = S.log.some(r => counts(r, 'tank-fault')); if (v === F.id && !F.revealed && live && live.id === 'tank-fault' && !scanned) BL.toast('That is the right fault, but the mission counts only after you have run a scan yourself.'); if (v === F.id && !F.revealed && scanned) W3.done('tank-fault', { stars: W3.stars(1 + (F.tries <= 2 ? 1 : 0) + (F.tries <= 2 && !F.hinted ? 1 : 0)), value: F.tries, unit: F.tries === 1 ? 'try' : 'tries', note: 'Found: ' + def.name }); } }),
        ux.button({ id: 'tank-fault-hint', label: 'Hint', onClick: () => { F.hinted = true; BL.toast(def.hint); const m = BL.$('tank-fault-msg'); if (m && !F.revealed) m.appendChild(h('p', { class: 'small muted', text: 'Hint: ' + def.hint })); } }),
        ux.button({ id: 'tank-fault-reveal', label: 'Reveal', onClick: () => { F.revealed = true; S.showTruth = true; const t = BL.$('tank-truth'); if (t) t.checked = true; renderFault(); renderResults(); if (S.last) drawChart(S.last); } }),
        ux.button({ id: 'tank-fault-new', label: 'New fault', kind: 'quiet', onClick: () => { stopAnim(); S.running = false; const sd = Math.floor(Math.random() * 16); S.cfg = Object.assign({}, DEF, { det: 'thimble', seed: seed0(), hidden: null }); newFault(sd, true); S.log = []; S.last = null; ui.res = null; rebuild(); renderResults(); drawIdle(); } })),
      msg], { id: 'tank-fault-panel', span: 'all' }));
  }

  // ---------------------------------------------------------------- your own scans (DEV.md 4b): the same analysis on measured data
  // fromTable(result, { kind, quantity, centre }) turns an importer table (columns mapped to position and dose) into a curve;
  // analyse(curve, cfg) runs this page's own analysis on it and on the beam model for the set-up in cfg.
  const own = BL.tank.own = {};
  S.ownOpts = { kind: 'auto', quantity: 'dose', centre: true };
  own.fromTable = function (res, o) {
    o = Object.assign({ kind: 'auto', quantity: 'dose', centre: true }, o || {});
    if (!res || res.kind !== 'table') throw new Error('Choose a table with a position column and a dose column.');
    let xs, ys;
    if (res.map && res.map.pos && res.map.dose) { xs = res.map.pos.values; ys = res.map.dose.values; }
    else { const r0 = res.rows || [], unit = String(res.columns && res.columns[0] && res.columns[0].unit || '').toLowerCase(), f = unit === 'mm' ? 0.1 : 1; xs = r0.map(r => +r[0] * f); ys = r0.map(r => +r[1]); }
    const pairs = [];
    for (let i = 0; i < xs.length; i++) { const x = +xs[i], y = +ys[i]; if (isFinite(x) && isFinite(y)) pairs.push([x, y]); }
    pairs.sort((a, b) => a[0] - b[0]);
    const pts = [];
    for (const p of pairs) { const q = pts[pts.length - 1]; if (q && Math.abs(q[0] - p[0]) < 1e-9) { q[1] = (q[1] * q[2] + p[1]) / (q[2] + 1); q[2]++; } else pts.push([p[0], p[1], 1]); }
    if (pts.length < 5) throw new Error('At least five readings are needed; ' + pts.length + ' were found.');
    const neg = pts.some(p => p[0] < -0.5), kind = o.kind === 'pdd' || o.kind === 'prof' ? o.kind : neg ? 'prof' : 'pdd';
    let x = pts.map(p => p[0]), y = pts.map(p => p[1]), shift = 0;
    if (kind === 'prof' && o.centre) {
      const mx = Math.max.apply(null, y), l = cross(x, y, mx / 2, x[y.indexOf(mx)], -1), r = cross(x, y, mx / 2, x[y.indexOf(mx)], 1);
      if (isFinite(l) && isFinite(r)) { shift = (l + r) / 2; x = x.map(v => v - shift); }
    }
    const f = normalise(kind === 'pdd' ? 'peak' : 'cax', x, y);
    if (!(f > 0)) throw new Error(kind === 'pdd' ? 'The curve has no maximum to normalise to.' : 'There is no reading near the centre of the profile to normalise to.');
    return { name: String(res.name || 'my scan').replace(/\.[a-z0-9]+$/i, ''), kind: kind, quantity: o.quantity, x: x, y: y.map(v => v * f), shift: shift, n: x.length, fromSample: !!res.fromSample };
  };
  // the same analysis as a simulated scan gets; model: the beam model in the nominal geometry for this set-up
  own.analyse = function (curve, cfg) {
    const e = effective(Object.assign({}, DEF, cfg, { hidden: null, type: curve.kind === 'pdd' ? 'pdd' : (cfg.type === 'inline' || cfg.type === 'diag' ? cfg.type : 'cross') }));
    const like = { kind: curve.kind, beam: e.b, e: e }, A = analyse(like, curve.x, curve.y);
    const P = plan(e), T0 = truthCurve(e, P), ft = normalise(P.norm, T0.x, T0.y), model = { x: T0.x, y: T0.y.map(v => v * ft) }, MA = analyse(like, model.x, model.y, true);
    return { A: A, model: model, MA: MA, e: e, electron: e.b.kind === 'electron' };
  };
  own.rows = function (curve, an) {
    const A = an.A, T = an.MA, f1 = v => fmt.fix(v, 1), f2 = v => fmt.fix(v, 2), f3 = v => fmt.fix(v, 3), r = [], add = (key, name, a, t, f, unit) => r.push({ key: key, name: name, m: a, t: t, f: f, unit: unit || '', tol: TOL[key] });
    if (curve.kind === 'pdd') {
      add('dmax', 'Depth of maximum', A.dmax, T.dmax, f2, 'cm');
      if (an.electron) {
        const ion = curve.quantity === 'ionisation';
        add('r50', ion ? 'R50 from I50 (TG-51)' : 'R50, depth of 50% dose', ion ? A.r50 : A.i50, T.i50, f2, 'cm');
        add('r80', 'R80', A.r80, T.r80, f2, 'cm'); add('rp', 'Rp, practical range', A.rp, T.rp, f2, 'cm');
      } else { add('d10', 'Dose at 10 cm', A.d10, T.d10, f1, '%'); add('d20', 'Dose at 20 cm', A.d20, T.d20, f1, '%'); add('pdd2010', 'PDD 20,10', A.pdd2010, T.pdd2010, f3); add('tpr2010', 'TPR 20,10 (estimate from PDD 20,10)', A.tpr2010, T.tpr2010, f3); }
    } else {
      const fff = !!an.e.b.fff;
      add('width', fff ? 'Field width (at the edge)' : 'Field width (50%)', A.width, T.width, f2, 'cm'); add('pen', 'Penumbra, 80–20%', A.pen, T.pen, f2, 'cm');
      if (fff) add('penRenorm', 'Penumbra, renormalised to the edge dose', A.penRenorm, T.penRenorm, f2, 'cm');
      add('flat', fff ? 'Flatness (not meaningful for FFF)' : 'Flatness', A.flat, T.flat, f2, '%'); add('symPoint', 'Symmetry, largest point ratio', A.symPoint, T.symPoint, f2, '%');
    }
    return r;
  };
  // a realistic synthetic scan to try the feature with: this page's own simulated measurement, exported like a scanning system would
  own.sample = function () {
    const c = S.cfg, kind = c.type === 'pdd' || c.type === 'tpr' || c.type === 'point' ? 'pdd' : 'cross', small = Math.min(c.fx, c.fy) < 3;
    const r = scan(Object.assign({}, c, { type: kind, det: small ? 'diode' : 'thimble', mode: 'cont', speed: 0.5, tint: 0.2, seed: seed0(), hidden: null }));
    const rows = r.x.map((x, i) => [+(10 * x).toFixed(1), +r.y[i].toFixed(2)]);
    return { kind: 'table', name: 'Synthetic ' + (kind === 'pdd' ? 'depth dose' : 'profile') + ' (not a measurement)', columns: [{ name: kind === 'pdd' ? 'depth' : 'position', unit: 'mm' }, { name: 'dose', unit: '%' }], rows: rows, fromSample: true, meta: { format: 'synthetic', delimiter: 'tab', header: true } };
  };
  const ownFits = (curve, res) => !!res && ((curve.kind === 'pdd' && res.kind === 'pdd') || (curve.kind === 'prof' && res.kind === 'prof'));
  const OWN_COLUMNS = [{ id: 'pos', label: 'Depth or position', match: /depth|pos|dist|off|^x|^y|^z/i, index: 0, units: [['cm', 1], ['mm', 0.1]] }, { id: 'dose', label: 'Dose or reading', match: /dose|signal|read|ion|rel|value|%/i, index: 1 }];
  function openImporter() {
    if (!BL.importer || !BL.importer.open) { BL.toast('The importer is not part of this build.'); return; }
    BL.importer.open({ accept: ['table'], title: 'Load my own scans', columns: OWN_COLUMNS, sample: own.sample, onData: addOwn,
      help: 'A depth-dose curve or a profile from your scanning system, as a table: a column of depth or position and a column of dose or reading. Say whether positions are in mm or cm. A profile is recognised by negative positions. The curve is compared with the beam model for the beam, field size and SSD set in the controls.' });
  }
  function addOwn(res) {
    try { S.own = own.fromTable(res, S.ownOpts); } catch (e) { BL.toast(e.message); return; }
    if (BL.importer && BL.importer.remember) BL.importer.remember('tank', res, !!res.keep);
    S.ownRaw = res;
    renderOwn(); if (S.last && ui.res === S.last) drawChart(S.last); else drawIdle();
    BL.toast('Loaded ' + S.own.n + ' readings: ' + (S.own.kind === 'pdd' ? 'a depth dose' : 'a profile') + '.');
  }
  own.add = addOwn;
  function clearOwn() { S.own = null; S.ownRaw = null; if (BL.importer && BL.importer.forget) BL.importer.forget('tank'); renderOwn(); if (S.last && ui.res === S.last) drawChart(S.last); else drawIdle(); }
  function renderOwn() {
    if (!ui) return;
    const ux = U(), box = ui.ownBox; BL.clear(box);
    const have = !!(BL.importer && BL.importer.open), cur = S.own, kids = [];
    if (!cur) {
      kids.push(h('p', { class: 'prose', text: 'Load a depth dose or a profile measured on your own machine, and this page runs exactly the same analysis on it as on a simulated scan, and sets it against the beam model and your last scan.' }));
      kids.push(h('div', { class: 'row' }, ux.button({ id: 'tank-own-open', label: 'Load my own scans', icon: 'download', kind: 'primary', disabled: !have, onClick: openImporter }),
        have ? null : h('span', { class: 'small dim', text: 'The importer is not part of this build.' })));
    } else {
      let an = null, err = '';
      try { an = own.analyse(cur, S.cfg); } catch (e) { err = e.message; }
      const rel = S.last && ownFits(cur, S.last) ? S.last : null, simA = rel ? (S.convert && rel.doseAnalysis ? rel.doseAnalysis : rel.analysis) : null;
      kids.push(h('div', { class: 'row' }, ux.badge(cur.kind === 'pdd' ? 'Depth dose' : 'Profile', 'accent'), h('b', { text: cur.name }), h('span', { class: 'small dim', text: cur.n + ' readings' + (cur.shift ? '; centred (moved ' + fmt.sig(-cur.shift * 10, 3) + ' mm)' : '') }), h('span', { class: 'grow' }),
        ux.button({ id: 'tank-own-replace', label: 'Load another', icon: 'download', size: 'small', disabled: !have, onClick: openImporter }),
        BL.importer && BL.importer.clearButton ? BL.importer.clearButton('tank', clearOwn) : ux.button({ id: 'imp-clear-tank', label: 'Clear my data', size: 'small', kind: 'quiet', onClick: clearOwn })));
      kids.push(h('div', { class: 'row', style: 'gap:10px 16px;align-items:flex-end' },
        ux.seg({ id: 'tank-own-kind', label: 'The curve is a', items: [['pdd', 'Depth dose'], ['prof', 'Profile']], value: cur.kind, size: 'small', onChange: v => { S.ownOpts.kind = v; refreshOwn(); } }),
        cur.kind === 'prof' ? ux.toggle({ id: 'tank-own-centre', label: 'Centre on its 50% points', value: S.ownOpts.centre !== false, onChange: v => { S.ownOpts.centre = v; refreshOwn(); } }) : null,
        cur.kind === 'pdd' && an && an.electron ? ux.seg({ id: 'tank-own-quantity', label: 'Measured as', items: [['ionisation', 'Ionisation (chamber)'], ['dose', 'Dose (diode)']], value: cur.quantity, size: 'small', onChange: v => { S.ownOpts.quantity = v; refreshOwn(); } }) : null));
      if (err) kids.push(ux.callout('warn', err));
      if (an) {
        const rows = own.rows(cur, an).map(r => {
          const d = isFinite(r.m) && isFinite(r.t) ? r.m - r.t : NaN, inside = isFinite(d) && r.tol ? Math.abs(d) <= r.tol : null, sim = simA ? simA[r.key === 'r50' && cur.quantity !== 'ionisation' ? 'i50' : r.key] : NaN;
          const u = v => (isFinite(v) ? r.f(v) + (r.unit ? (r.unit === '%' ? '%' : ' ' + r.unit) : '') : '–');
          return { key: r.key, name: r.name, mine: u(r.m), model: u(r.t), sim: rel ? u(sim) : '', diff: isFinite(d) ? (d >= 0 ? '+' : '−') + r.f(Math.abs(d)) : '–', tol: r.tol ? '± ' + r.f(r.tol) : '', state: inside === null ? '' : ux.badge(inside ? 'Within' : 'Outside', inside ? 'good' : 'warn') };
        });
        const cols = [{ key: 'name', label: 'Quantity' }, { key: 'mine', label: 'My data', num: true, cellId: r => 'tank-own-m-' + r.key }, { key: 'model', label: 'Beam model', num: true }].concat(rel ? [{ key: 'sim', label: 'Last scan #' + rel.id, num: true }] : [], [{ key: 'diff', label: 'Mine − model', num: true }, { key: 'tol', label: 'Typical tolerance', num: true }, { key: 'state', label: '' }]);
        kids.push(ux.table({ id: 'tank-own-table', columns: cols, rows: rows }));
        kids.push(h('p', { class: 'small dim', text: 'Compared with the ' + an.e.b.name + ' model, field ' + fmt.sig(an.e.fx, 3) + ' × ' + fmt.sig(an.e.fy, 3) + ' cm, SSD ' + fmt.sig(an.e.ssd, 4) + ' cm' + (cur.kind === 'prof' ? ', depth ' + fmt.sig(an.e.depth, 3) + ' cm' : '') + ': change the controls to match your measurement. The tolerances are typical teaching values (2 mm for depths and widths, 1 point for doses), not those of a protocol; a model is not your machine.' }));
      }
    }
    kids.push(h('p', { class: 'small dim', text: 'What the analysis assumes: positions in the unit you chose (converted to cm); a curve with negative positions is a profile; a depth dose is normalised to its maximum (a parabola through the top 3%), a profile to the mean within 4 mm of its centre; R50 comes from I50 by the TG-51 relation for an electron ionisation curve and is the depth of 50% for a dose curve.' }));
    if (BL.importer && BL.importer.privacyNote) kids.push(BL.importer.privacyNote());
    box.appendChild(ux.panel('My own scans', kids, { id: 'tank-own-panel', span: 'all', help: 'Your file stays in this browser. It is not uploaded, and it is forgotten when you leave the page unless you ticked “keep on this device”.' }));
  }
  function refreshOwn() {
    if (!S.ownRaw && BL.importer && BL.importer.recall) S.ownRaw = BL.importer.recall('tank');
    if (S.ownRaw) { try { S.own = own.fromTable(S.ownRaw, S.ownOpts); } catch (e) { BL.toast(e.message); } }
    renderOwn(); if (S.last && ui.res === S.last) drawChart(S.last); else drawIdle();
  }

  function explainer() {
    return [h('ul', { class: 'prose tank-note' },
      h('li', { text: 'Volume averaging: the reading is the dose averaged over the detector’s sensitive volume, so a large chamber rounds off a penumbra and under-reads a small field. Turn the chamber so its axis lies along the scan and the blur gets worse.' }),
      h('li', { text: 'Effective point of measurement: a cylindrical chamber across the beam reads the dose about 0.6 r upstream of its centre in a photon beam (0.5 r in an electron beam). Without the shift the depth-dose curve sits too deep by that distance.' }),
      h('li', { text: 'Noise falls with the square root of the integration time and with the size of the signal; a reference detector in the corner of the field removes the machine’s own output fluctuation but adds its own noise.' }),
      h('li', { text: 'A scan that is too fast smooths the points over the distance moved during one reading, and the electrometer’s time constant makes the curve lag the detector in the direction of travel.' }),
      h('li', { text: 'Unshielded silicon over-responds to low-energy scattered photons, more so at depth and in large fields. Chambers lose a little charge to recombination, more at low bias voltage and at high dose per pulse.' })),
    h('p', { class: 'prose', text: 'What a real tank adds: the water surface ripples after the carriage moves and the meniscus climbs the stem, so the surface position is uncertain by a fraction of a millimetre. The chamber must sit in the water for about twenty minutes to reach the water temperature, and bubbles cling to it. The drive has backlash, the cable drags, and the tank walls and carriage scatter a little. Light-field and radiation-field coincidence, collimator rotation and the field edges are never as sharp as the model’s. The commissioning data must also be cross-checked against point measurements: see AAPM TG-106, IAEA TRS-398 and, for small fields, IAEA TRS-483.' }),
    h('p', { class: 'small muted', text: 'The picture: the head and the air gap above the water are shortened (the break on the beam axis); the tank, the water, the field and the detector’s drive are drawn to scale, and the detector a little larger than life so it can be seen. A tilt of the tank is drawn five times too large.' })];
  }
})();
