/* Beamline Lab CT simulator: one slice of a parallel-beam CT scanner, for teaching CT simulation in radiotherapy.
 *
 * Phantoms are ellipses and rectangles of real materials (attenuation from the engine's NIST tables). Rays are
 * traced analytically through the shapes and the detector signal is summed over a computed tungsten spectrum, so
 * beam hardening, photon starvation and partial-volume averaging are real, not painted on. Reconstruction is a
 * filtered back-projection written here. BL.ct exposes the calculations so they can be tested with known answers.
 *
 *   BL.ct.project(opts)            -> sinogram   opts: phantom, kvp, filt (mm Al), mas, ndet, nproj, sfov (cm),
 *                                               slice (mm), bowtie, noise, seed, metal, motion, ring, nsub
 *   BL.ct.reconstruct(sino, opts)  -> image      opts: n, fov (cm), cx, cy, kernel, bhc, mar
 *   BL.ct.hu(image, x, y, r)       -> { mean, sd, n } in a circle (cm)
 *   also: scan, spectrum, expectedHU, red, phantom, profile, wire, fitCurve, redOf, ctdi, PRESETS, state
 */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt;
  const ZA_W = 0.55508;          // Z/A of water (NIST), as in the engine
  const K_EDGE = 69.525;         // tungsten K edge, keV (the edge in the engine's NIST table)
  const K_LINE = 16;             // strength of the K lines against the Kramers continuum: an approximate setting
  const PHI_REF = 4e6;           // photons per mm2 per mAs at the isocentre, 120 kV and 8 mm Al: typical order of magnitude
  const SIGMA_E = 5;             // electronic noise, in photons per reading: illustrative
  const BT_STEP = 0.05;          // bow-tie thickness is handled in steps of this many cm of aluminium
  const METAL_HU = 3000;         // threshold for the metal artefact reduction

  // ---------- materials ----------
  // parts: [engine material, grams of it in each cm3]. Tissue substitutes are water scaled in density; the two
  // bone-like inserts are mixtures of the engine's cortical bone and water by volume.
  const MDEF = {
    air: { name: 'Air', parts: [['air', 0.001205]] },
    water: { name: 'Water', parts: [['water', 1]] },
    lungin: { name: 'Lung, inhale', parts: [['lung', 0.20]], note: 'lung tissue at 0.20 g/cm³' },
    lung: { name: 'Lung', parts: [['lung', 0.26]], note: 'lung tissue at 0.26 g/cm³' },
    lungex: { name: 'Lung, exhale', parts: [['lung', 0.50]], note: 'lung tissue at 0.50 g/cm³' },
    // Fat in a patient reads about -100 HU (the lessons teach this). Water scaled to 0.95 g/cm3 (the density of ICRU 44 adipose) reads only -50 HU, so this insert is
    // water scaled to 0.90 g/cm3, which reads -100 HU at every tube potential. It is a substitute built to give the CT number of fat, not a fat composition (real fat is
    // richer in hydrogen); its relative electron density is therefore 0.90, a little below that of fat (about 0.93 to 0.95).
    adipose: { name: 'Adipose-like', parts: [['water', 0.90]], note: 'water scaled to 0.90 g/cm³ so that it reads about −100 HU, as fat does; not a fat composition' },
    lc05: { name: 'Water + 0.5%', parts: [['water', 1.005]], note: 'water scaled to 1.005 g/cm³' },
    lc10: { name: 'Water + 1%', parts: [['water', 1.01]], note: 'water scaled to 1.010 g/cm³' },
    muscle: { name: 'Muscle-like', parts: [['water', 1.05]], note: 'water scaled to 1.05 g/cm³' },
    trab: { name: 'Trabecular bone-like', parts: [['bone', 0.384], ['water', 0.8]], note: '20% cortical bone, 80% water by volume' },
    dense: { name: 'Dense bone-like', parts: [['bone', 0.96], ['water', 0.5]], note: '50% cortical bone, 50% water by volume' },
    bone: { name: 'Cortical bone', parts: [['bone', 1.92]], note: 'ICRU 44 cortical bone, 1.92 g/cm³' },
    pmma: { name: 'PMMA', parts: [['pmma', 1.19]] },
    al: { name: 'Aluminium', parts: [['aluminium', 2.699]] },
    iron: { name: 'Iron', parts: [['iron', 7.874]] },
    copper: { name: 'Copper', parts: [['copper', 8.96]] },
  };
  const MKEYS = Object.keys(MDEF), MIDX = {};
  MKEYS.forEach((k, i) => { MIDX[k] = i; });
  const eng = key => BL.B.MATS.find(m => m.key === key);
  function red(key) { let ne = 0; for (const p of MDEF[key].parts) ne += p[1] * eng(p[0]).zOverA; return ne / ZA_W; }
  function density(key) { let r = 0; for (const p of MDEF[key].parts) r += p[1]; return r; }
  // linear attenuation coefficients on the energy nodes, cm-1, less that of air: the air scan is the reference
  function matTable(E) {
    const NE = E.length, air = eng('air'), mu = new Float64Array(MKEYS.length * NE);
    MKEYS.forEach((k, i) => {
      for (const p of MDEF[k].parts) { const m = eng(p[0]); for (let e = 0; e < NE; e++) mu[i * NE + e] += p[1] * m.muRho(E[e]); }
      for (let e = 0; e < NE; e++) mu[i * NE + e] -= 0.001205 * air.muRho(E[e]);
    });
    return mu;
  }

  // ---------- the X-ray spectrum ----------
  // Kramers' law for the bremsstrahlung of a thick target, N(E) dE proportional to (E0 - E) / E dE, plus the
  // tungsten K lines above the K edge with strength (E0 / E_K - 1)^1.63, filtered by aluminium. Approximate.
  const specCache = {};
  function spectrum(kvp, filt) {
    kvp = +kvp; filt = filt === undefined ? 8 : +filt;
    const key = kvp + '|' + filt;
    if (specCache[key]) return specCache[key];
    const al = eng('aluminium'), air = eng('air'), NB = 32, lo = 10, w = (kvp - lo) / NB, keV = [], n = [];
    for (let i = 0; i < NB; i++) { const e = lo + (i + 0.5) * w; keV.push(e); n.push(w * (kvp - e) / e); }
    if (kvp > K_EDGE) { const s = K_LINE * Math.pow(kvp / K_EDGE - 1, 1.63); for (const L of [[59.0, 0.78], [67.4, 0.22]]) { keV.push(L[0]); n.push(s * L[1]); } }
    const NE = keV.length, E = new Float64Array(NE), N = new Float64Array(NE), muAl = new Float64Array(NE), ken = new Float64Array(NE);
    let sum = 0, es = 0, ks = 0, kerma = 0;
    for (let i = 0; i < NE; i++) {
      E[i] = keV[i] / 1000; muAl[i] = al.muRho(E[i]) * al.rho;
      N[i] = n[i] * Math.exp(-muAl[i] * filt / 10);
      ken[i] = N[i] * keV[i] * air.muEn(E[i]);
      sum += N[i]; es += N[i] * keV[i]; kerma += ken[i]; if (i >= NB) ks += N[i];
    }
    // first half-value layer in aluminium, by air kerma
    let a = 0, b = 3;
    for (let it = 0; it < 40; it++) { const t = (a + b) / 2; let k = 0; for (let i = 0; i < NE; i++) k += ken[i] * Math.exp(-muAl[i] * t); if (k > kerma / 2) a = t; else b = t; }
    return (specCache[key] = { kvp: kvp, filt: filt, NB: NB, binW: w, keV: keV, E: E, n: N, muAl: muAl, sum: sum, meanE: es / sum, kshare: ks / sum, kerma: kerma, hvl: 10 * (a + b) / 2 });
  }

  // ---------- phantoms ----------
  // A shape: t 0 ellipse, 1 rectangle; m material; centre x, y; half-axes a, b (cm); rot (degrees);
  // z: [z0, z1] limits along the couch (cm); sph: [zc, rz] makes an ellipse the slice of a sphere; mv: [ax, ay, az].
  // Later shapes replace earlier ones where they overlap.
  const el = (m, x, y, a, b, rot) => ({ t: 0, m: m, x: x, y: y, a: a, b: b === undefined ? a : b, rot: rot || 0 });
  const rc = (m, x, y, a, b, rot) => ({ t: 1, m: m, x: x, y: y, a: a, b: b, rot: rot || 0 });
  const ins = (name, m, x, y, r) => ({ name: name, m: m, x: x, y: y, r: r });
  const PH = {
    water: { name: 'Water cylinder, 20 cm', make() {
      return { shapes: [el('water', 0, 0, 10)], inserts: [ins('Water, centre', 'water', 0, 0, 3), ins('Water, near the edge', 'water', 7.5, 0, 2.5)] }; } },
    waterbig: { name: 'Water cylinder, 32 cm', make() {
      return { shapes: [el('water', 0, 0, 16)], inserts: [ins('Water, centre', 'water', 0, 0, 3), ins('Water, near the edge', 'water', 13, 0, 3)] }; } },
    ed: { name: 'Electron-density phantom', make() {
      const L = [['lungin', 0, 9], ['lungex', 4.6, -4.6], ['adipose', 4.6, 4.6], ['muscle', -4.6, 4.6], ['trab', -4.6, -4.6], ['dense', 0, -9], ['bone', -11.5, 0], ['air', 11.5, 0]];
      const shapes = [el('water', 0, 0, 16, 13)], inserts = [];
      for (const q of L) { shapes.push(el(q[0], q[1], q[2], 1.5)); inserts.push(ins(MDEF[q[0]].name, q[0], q[1], q[2], 1.5)); }
      inserts.push(ins('Water (the body)', 'water', 0, 0, 1.5));
      return { shapes: shapes, inserts: inserts, ed: true }; } },
    res: { name: 'Resolution and low-contrast phantom', make() {
      const shapes = [el('water', 0, 0, 10)], F = [2, 3, 4, 5, 6, 8, 10], bars = [];
      F.forEach((f, g) => { const w = 0.5 / f, x0 = -7.2 + 2.4 * g; bars.push({ f: f, x: x0 }); for (let b = 0; b < 4; b++) shapes.push(rc('al', x0 + (b - 1.5) * 2 * w, 0, w / 2, 0.6)); });
      const D = [['lc10', -6, -5.5, 1.0], ['lc10', -3.2, -5.5, 0.6], ['lc10', -1.2, -5.5, 0.4], ['lc10', 0.3, -5.5, 0.25], ['lc05', 6, -5.5, 1.0], ['lc05', 3.2, -5.5, 0.6]];
      for (const q of D) shapes.push(el(q[0], q[1], q[2], q[3]));
      shapes.push(el('iron', 0, 5.5, 0.015));
      return { shapes: shapes, bars: bars, wire: { x: 0, y: 5.5, dia: 0.03 },
        inserts: [ins('Disc, water + 1%', 'lc10', -6, -5.5, 1.0), ins('Disc, water + 0.5%', 'lc05', 6, -5.5, 1.0), ins('Water', 'water', 0, -2.5, 1.2)] }; } },
    thorax: { name: 'Thorax', make(o) {
      const s = [el('adipose', 0, 0, 17, 12), el('muscle', 0, 0, 16, 11), el('lung', -7.5, 0.5, 5.5, 8), el('lung', 7.5, 0.5, 5.5, 8), el('muscle', 0, 0.5, 3.2, 8.6), el('muscle', 2, 2, 4.6, 3.8),
        el('bone', 0, -6.5, 2.2, 1.9), el('trab', 0, -6.5, 1.9, 1.6), el('bone', 0, -9.1, 1.3), el('muscle', 0, -9.1, 0.8), el('bone', 0, 9.7, 1.6, 0.5), el('trab', 0, 9.7, 1.3, 0.28)];
      for (const a of [25, 55, 125, 155, 205, 235, 305, 335]) { const r = a * Math.PI / 180, x = 15.3 * Math.cos(r), y = 10.3 * Math.sin(r); s.push(el('bone', x, y, 1.0, 0.38, Math.atan2(10.3 * Math.cos(r), -15.3 * Math.sin(r)) * 180 / Math.PI)); }
      const t = el('muscle', -7.5, 1, 1.5); t.sph = [0, 1.5]; if (o && o.motion) t.mv = [0, 1.2, 0.8]; s.push(t);
      return { shapes: s, inserts: [ins('Lung', 'lung', 8, -3, 1.6), ins('Heart (muscle-like)', 'muscle', 2.5, 2, 1.6), ins('Vertebral body', 'trab', 0, -6.5, 1.0), ins('Tumour (muscle-like)', 'muscle', -7.5, 1, 0.9)] }; } },
    pelvis: { name: 'Pelvis', make(o) {
      const s = [el('adipose', 0, 0, 19, 12), el('muscle', 0, 0, 17.5, 10.5)], metal = o && o.metal;
      for (const sg of [-1, 1]) {
        s.push(el('bone', sg * 7.2, 1.2, 0.6, 3.1, -sg * 18)); s.push(el('bone', sg * 3.6, 4.6, 2.2, 0.6, sg * 14)); s.push(el('bone', sg * 5.6, -3.6, 0.7, 1.7, sg * 24));
        if ((metal === 'one' && sg > 0) || metal === 'two') s.push(el('iron', sg * 10, 0.5, 1.6)); else { s.push(el('bone', sg * 10, 0.5, 2.4)); s.push(el('trab', sg * 10, 0.5, 2.0)); }
      }
      s.push(el('bone', 0, -6.6, 3.2, 1.5)); s.push(el('trab', 0, -6.6, 2.9, 1.2)); s.push(el('water', 0, 3, 3.2, 2.6)); s.push(el('air', 0, -2.4, 1.3, 1.1));
      return { shapes: s, inserts: [ins('Bladder (water)', 'water', 0, 3, 1.6), ins('Muscle-like, between the hips', 'muscle', 0, 0, 1.0), ins('Muscle-like, lateral', 'muscle', 14, -3, 1.2), ins('Sacrum', 'trab', 0, -6.6, 0.8)] }; } },
    head: { name: 'Head at the level of the teeth', make(o) {
      const s = [el('muscle', 0, 0, 7.5, 9.5)], metal = o && o.metal;
      for (let a = 20; a <= 160; a += 20) { const r = a * Math.PI / 180; s.push(el('bone', 5.1 * Math.cos(r), 1 + 6.6 * Math.sin(r), 1.0, 0.5, Math.atan2(6.6 * Math.cos(r), -5.1 * Math.sin(r)) * 180 / Math.PI)); }
      for (let a = 30; a <= 150; a += 15) { const r = a * Math.PI / 180, x = 4.1 * Math.cos(r), y = 1 + 5.5 * Math.sin(r); s.push(el('bone', x, y, 0.42));
        if ((metal === 'one' && a === 45) || (metal === 'two' && (a === 45 || a === 135 || a === 60))) s.push(el('copper', x, y, 0.22)); }
      s.push(el('bone', 0, -5, 1.6, 1.3)); s.push(el('trab', 0, -5, 1.3, 1.0)); s.push(el('bone', 0, -6.9, 1.1)); s.push(el('muscle', 0, -6.9, 0.7)); s.push(el('air', 0, -1.6, 1.1, 0.8));
      return { shapes: s, inserts: [ins('Muscle-like, tongue', 'muscle', 0, 2.5, 1.2), ins('Muscle-like, back of the neck', 'muscle', 4, -5.5, 1.0), ins('Vertebral body', 'trab', 0, -5, 0.6)] }; } },
    ball: { name: 'Sphere in water (it can move)', make(o) {
      const a = el('dense', 3.5, 0, 1.5), b = el('dense', -4, 0, 1.5); a.sph = [0, 1.5]; b.sph = [0, 1.5]; if (o && o.motion) a.mv = [0, 1.5, 0];
      return { shapes: [el('water', 0, 0, 10), b, a], inserts: [ins('Still sphere', 'dense', -4, 0, 0.9), ins('Moving sphere, rest position', 'dense', 3.5, 0, 0.9), ins('Water', 'water', 0, -5, 2)] }; } },
    partial: { name: 'Rods that end inside the slice', make() {
      const r1 = el('bone', -4, 0, 1), r2 = el('bone', 4, 0, 1), sp = el('dense', 0, -5, 0.4); r1.z = [-50, 0.2]; r2.z = [-50, 0.2]; sp.sph = [0, 0.4];
      return { shapes: [el('water', 0, 0, 10), el('bone', 0, 5, 1), r1, r2, sp], inserts: [ins('Rod through the whole slice', 'bone', 0, 5, 0.6), ins('Rod ending 2 mm past the slice centre', 'bone', -4, 0, 0.6), ins('Water between the rods', 'water', 0, 0, 1.2), ins('Sphere, 8 mm', 'dense', 0, -5, 0.2)] }; } },
  };
  function phantom(id, o) {
    const def = PH[id] || PH.water, p = def.make(o || {});
    p.id = PH[id] ? id : 'water'; p.name = def.name;
    return p;
  }

  // ---------- the scanner: spectrum, bow-tie, calibration tables ----------
  const ACQ = { phantom: 'water', metal: 'none', motion: 0, kvp: 120, filt: 8, mas: 200, ndet: 256, nproj: 360, sfov: 30, slice: 5, bowtie: false, noise: true, seed: 1, ring: null, nsub: 2 };
  // aluminium bow-tie: nothing on the axis, thicker towards the edge of the fan (shape and size are illustrative)
  function bowtieT(s) { const R = 18, a = Math.abs(s), chord = a < R ? 2 * Math.sqrt(R * R - a * a) : 0; return Math.min(3.5, 0.15 * (2 * R - chord)); }
  function setup(o) {
    const sp = spectrum(o.kvp, o.filt), NE = sp.E.length, ndet = o.ndet, d = o.sfov / ndet, mu = matTable(sp.E);
    const cls = new Uint16Array(ndet);
    let ncls = 1;
    for (let ch = 0; ch < ndet; ch++) { cls[ch] = o.bowtie ? Math.round(bowtieT((ch + 0.5 - ndet / 2) * d) / BT_STEP) : 0; if (cls[ch] + 1 > ncls) ncls = cls[ch] + 1; }
    // per bow-tie step: the detector weighting of each energy (energy-integrating) and the photon numbers
    const sw = new Float64Array(ncls * NE), nw = new Float64Array(ncls * NE), out = new Float64Array(ncls);
    for (let c = 0; c < ncls; c++) {
      let ns = 0, es = 0;
      for (let e = 0; e < NE; e++) { const a = sp.n[e] * Math.exp(-sp.muAl[e] * c * BT_STEP); nw[c * NE + e] = a; sw[c * NE + e] = a * sp.E[e]; ns += a; es += a * sp.E[e]; }
      for (let e = 0; e < NE; e++) { nw[c * NE + e] /= ns; sw[c * NE + e] /= es; }
      out[c] = ns;
    }
    // photons per detector element, per view and per mAs, in air
    const ref = spectrum(120, 8).sum, N1 = new Float64Array(ndet);
    for (let ch = 0; ch < ndet; ch++) N1[ch] = PHI_REF * out[cls[ch]] / ref * (d * 10) * o.slice / o.nproj;
    // water tables: the polyenergetic reading p against the thickness of water, and its inverse on an even p grid
    const W = MIDX.water * NE, NL = 201, LS = 0.5, DP = 0.02, pL = new Float64Array(NL);
    let NP = 0;
    const inv = [];
    for (let c = 0; c < ncls; c++) {
      for (let j = 0; j < NL; j++) { let s = 0; for (let e = 0; e < NE; e++) s += sw[c * NE + e] * Math.exp(-mu[W + e] * j * LS); pL[j] = -Math.log(s); }
      if (!NP) NP = Math.ceil(pL[NL - 1] / DP) + 2;
      const t = new Float32Array(NP);
      for (let i = 0, j = 0; i < NP; i++) { const p = i * DP; while (j < NL - 2 && pL[j + 1] < p) j++; t[i] = (j + (p - pL[j]) / (pL[j + 1] - pL[j])) * LS; }
      inv.push(t);
      if (c === 0) { S0.p20 = pL[40]; }
    }
    let muRef = 0;
    for (let e = 0; e < NE; e++) muRef += sw[e] * mu[W + e];
    return { sp: sp, NE: NE, d: d, mu: mu, cls: cls, ncls: ncls, sw: sw, nw: nw, N1: N1, inv: inv, DP: DP, NP: NP, muRef: muRef, muRefOff: S0.p20 / 20 };
  }
  const S0 = { p20: 0 };

  // ---------- projection ----------
  function projector(opt) {
    const o = Object.assign({}, ACQ, opt), S = setup(o), ph = typeof o.phantom === 'string' ? phantom(o.phantom, o) : o.phantom;
    const ndet = o.ndet, nproj = o.nproj, NE = S.NE, d = S.d, MU = S.mu, nsub = Math.max(1, o.nsub | 0), sw = S.sw, nw = S.nw;
    let hasZ = false;
    const sh = ph.shapes.map(s => {
      const r = (s.rot || 0) * Math.PI / 180, c = { t: s.t, m: MIDX[s.m], x: s.x, y: s.y, a: s.a, b: s.b, c: Math.cos(r), s: Math.sin(r), zm: 0, z0: 0, z1: 0, zc: 0, rz: 1, mv: s.mv || null };
      if (c.m === undefined) throw new Error('CT phantom: unknown material ' + s.m);
      if (s.z) { c.zm = 1; c.z0 = s.z[0]; c.z1 = s.z[1]; hasZ = true; }
      if (s.sph) { c.zm = 2; c.zc = s.sph[0]; c.rz = s.sph[1]; hasZ = true; }
      return c;
    });
    const ns = sh.length, nz = hasZ ? Math.max(3, Math.min(8, Math.ceil(o.slice))) : 1, zs = [];
    for (let k = 0; k < nz; k++) zs.push(((k + 0.5) / nz - 0.5) * o.slice / 10);
    const T = new Float64Array(nproj * ndet), Q = new Float64Array(nproj * ndet);
    const T0 = new Float64Array(ns), T1 = new Float64Array(ns), IM = new Int32Array(ns), EP = new Float64Array(2 * ns), L = new Float64Array(MKEYS.length), um = new Int32Array(MKEYS.length);
    const job = { view: 0, done: false, ndet: ndet, nproj: nproj, T: T, nz: nz,
      step(n) {
        for (let it = 0; it < (n || 1) && job.view < nproj; it++) {
          const v = job.view++, th = 2 * Math.PI * v / nproj, cs = Math.cos(th), sn = Math.sin(th), mph = Math.sin(2 * Math.PI * (o.motion || 0) * v / nproj);
          for (let ch = 0; ch < ndet; ch++) {
            const c0 = S.cls[ch] * NE;
            let aE = 0, aN = 0;
            for (let u = 0; u < nsub; u++) {
              const s = (ch + (u + 0.5) / nsub - ndet / 2) * d;
              for (let iz = 0; iz < nz; iz++) {
                const zk = zs[iz];
                let k = 0;
                for (let i = 0; i < ns; i++) {
                  const q = sh[i];
                  let f = 1, cx = q.x, cy = q.y, zc = q.zc;
                  if (q.mv) { cx += q.mv[0] * mph; cy += q.mv[1] * mph; zc += q.mv[2] * mph; }
                  if (q.zm === 1) { if (zk < q.z0 || zk > q.z1) continue; } else if (q.zm === 2) { const w = (zk - zc) / q.rz; if (w * w >= 1) continue; f = Math.sqrt(1 - w * w); }
                  const ox = s * cs - cx, oy = s * sn - cy, px = ox * q.c + oy * q.s, py = oy * q.c - ox * q.s, dx = cs * q.s - sn * q.c, dy = sn * q.s + cs * q.c;
                  let t0, t1;
                  if (q.t === 0) {
                    const a = q.a * f, b = q.b * f, qx = px / a, qy = py / b, ex = dx / a, ey = dy / b, A = ex * ex + ey * ey, Bq = qx * ex + qy * ey, D = Bq * Bq - A * (qx * qx + qy * qy - 1);
                    if (D <= 0) continue;
                    const r = Math.sqrt(D); t0 = (-Bq - r) / A; t1 = (-Bq + r) / A;
                  } else {
                    t0 = -1e9; t1 = 1e9;
                    if (Math.abs(dx) < 1e-12) { if (Math.abs(px) >= q.a) continue; } else { let u0 = (-q.a - px) / dx, u1 = (q.a - px) / dx; if (u0 > u1) { const w = u0; u0 = u1; u1 = w; } if (u0 > t0) t0 = u0; if (u1 < t1) t1 = u1; }
                    if (Math.abs(dy) < 1e-12) { if (Math.abs(py) >= q.b) continue; } else { let u0 = (-q.b - py) / dy, u1 = (q.b - py) / dy; if (u0 > u1) { const w = u0; u0 = u1; u1 = w; } if (u0 > t0) t0 = u0; if (u1 < t1) t1 = u1; }
                    if (t1 <= t0) continue;
                  }
                  T0[k] = t0; T1[k] = t1; IM[k] = q.m; k++;
                }
                if (k === 0) { aE += 1; aN += 1; continue; }
                // path length in each material; where shapes overlap the later one counts
                if (k === 1) L[IM[0]] += T1[0] - T0[0];
                else {
                  for (let i = 0; i < k; i++) { EP[2 * i] = T0[i]; EP[2 * i + 1] = T1[i]; }
                  for (let i = 1; i < 2 * k; i++) { const x = EP[i]; let j = i - 1; while (j >= 0 && EP[j] > x) { EP[j + 1] = EP[j]; j--; } EP[j + 1] = x; }
                  for (let j = 0; j < 2 * k - 1; j++) {
                    const a = EP[j], b = EP[j + 1];
                    if (b - a < 1e-10) continue;
                    const tm = 0.5 * (a + b);
                    for (let i = k - 1; i >= 0; i--) if (T0[i] < tm && tm < T1[i]) { L[IM[i]] += b - a; break; }
                  }
                }
                let nu = 0;
                for (let m = 1; m < L.length; m++) if (L[m] > 0) um[nu++] = m;      // material 0 is air: no attenuation
                if (nu === 0) { aE += 1; aN += 1; L[0] = 0; continue; }
                let sE = 0, sN = 0;
                for (let e = 0; e < NE; e++) {
                  let tau = 0;
                  for (let m = 0; m < nu; m++) tau += MU[um[m] * NE + e] * L[um[m]];
                  const x = Math.exp(-tau);
                  sE += sw[c0 + e] * x; sN += nw[c0 + e] * x;
                }
                aE += sE; aN += sN;
                for (let m = 0; m < nu; m++) L[um[m]] = 0;
                L[0] = 0;
              }
            }
            T[v * ndet + ch] = aE / (nsub * nz); Q[v * ndet + ch] = aN / (nsub * nz);
          }
        }
        if (job.view >= nproj) job.done = true;
        return !job.done;
      },
      result() { const sino = { o: o, S: S, phantom: ph, ndet: ndet, nproj: nproj, d: d, T: T, Q: Q, p: new Float32Array(nproj * ndet), nz: nz }; applyNoise(sino, o); return sino; },
    };
    return job;
  }
  // a small seeded generator (xorshift) with Gaussian and Poisson samples
  function rng(seed) {
    let s = ((seed | 0) * 2654435761 >>> 0) || 88172645, spare = null;
    const u = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return (s + 0.5) / 4294967296; };
    const g = () => { if (spare !== null) { const x = spare; spare = null; return x; } const r = Math.sqrt(-2 * Math.log(u())), a = 2 * Math.PI * u(); spare = r * Math.sin(a); return r * Math.cos(a); };
    const poisson = m => { if (m > 40) return m + Math.sqrt(m) * g(); const lim = Math.exp(-m); let k = 0, p = u(); while (p > lim) { k++; p *= u(); } return k; };
    return { u: u, g: g, poisson: poisson };
  }
  // The detector reading: photon statistics on the number of photons, electronic noise, a miscalibrated element.
  function applyNoise(sino, q) {
    const ndet = sino.ndet, nproj = sino.nproj, T = sino.T, Q = sino.Q, p = sino.p, N1 = sino.S.N1, mas = q.mas === undefined ? sino.o.mas : q.mas;
    const noise = q.noise !== false, R = rng(q.seed === undefined ? 1 : q.seed), ring = q.ring || null;
    const rch = ring ? Math.max(0, Math.min(ndet - 1, Math.round(ring.s / sino.d + ndet / 2 - 0.5))) : -1, lg = ring ? Math.log(ring.gain) : 0;
    let low = 0;
    for (let v = 0; v < nproj; v++) for (let ch = 0; ch < ndet; ch++) {
      const i = v * ndet + ch;
      let x = T[i];
      if (noise) {
        const m = N1[ch] * mas * Q[i];
        let c = R.poisson(m) + SIGMA_E * R.g();
        if (c < 0.5) { c = 0.5; low++; }
        x = m > 0 ? x * c / m : 0.5 / (N1[ch] * mas);
      }
      p[i] = -Math.log(x > 1e-300 ? x : 1e-300) - (ch === rch ? lg : 0);
    }
    sino.mas = mas; sino.noise = noise; sino.starved = low / (nproj * ndet); sino.ring = ring;
    return sino;
  }
  function project(opt) { const j = projector(opt); while (j.step(16)); return j.result(); }

  // ---------- reconstruction ----------
  function fft(re, im, inv) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = (inv ? 2 : -2) * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang), half = len >> 1;
      for (let i = 0; i < n; i += len) {
        let cr = 1, ci = 0;
        for (let k = 0; k < half; k++) {
          const a = i + k, b = a + half, xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
          re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
          const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
        }
      }
    }
    if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
  }
  // Windows on the ramp, against u = frequency / Nyquist frequency of the detector.
  const KERNELS = {
    ramlak: { name: 'Ram-Lak', win: () => 1, note: 'the bare ramp, cut off at the Nyquist frequency' },
    shepp: { name: 'Shepp-Logan', win: u => (u === 0 ? 1 : Math.sin(Math.PI * u / 2) / (Math.PI * u / 2)), note: 'ramp times a sinc: a standard kernel' },
    soft: { name: 'Hann, soft', win: u => 0.5 * (1 + Math.cos(Math.PI * u)), note: 'ramp times a Hann window: smooth, low noise' },
    bone: { name: 'Bone, edge-enhancing', win: u => 1 + 0.8 * Math.pow(Math.sin(Math.PI * u / 2), 2), note: 'ramp boosted by up to 1.8 at the Nyquist frequency: sharp, noisy' },
  };
  function rampResponse(P, d, kernel) {
    const re = new Float64Array(P), im = new Float64Array(P), win = (KERNELS[kernel] || KERNELS.shepp).win;
    re[0] = 1 / (4 * d);                                     // the band-limited ramp sampled at the detector pitch, times d
    for (let n = 1; n < P / 2; n += 2) { const v = -1 / (Math.PI * Math.PI * n * n * d); re[n] = v; re[P - n] = v; }
    fft(re, im, false);
    const H = new Float64Array(P);
    for (let k = 0; k < P; k++) H[k] = re[k] * win((k <= P / 2 ? k : P - k) / (P / 2));
    return H;
  }
  const REC = { n: 256, fov: 0, cx: 0, cy: 0, kernel: 'shepp', bhc: true, mar: false };
  function reconstructor(sino, opt) {
    const r = Object.assign({}, REC, opt), S = sino.S, ndet = sino.ndet, nproj = sino.nproj, d = sino.d, sfov = ndet * d;
    const n = r.n, fov = r.fov || sfov, dx = fov / n, off = ndet / 2 - 0.5;
    let P = 2; while (P < 2 * ndet) P <<= 1;
    const H = rampResponse(P, d, r.kernel), re = new Float64Array(P), im = new Float64Array(P);
    // the readings that go into the reconstruction: water beam-hardening correction or not
    const pu = new Float32Array(nproj * ndet), muRef = r.bhc ? S.muRef : S.muRefOff;
    if (r.bhc) {
      const DP = S.DP, NP = S.NP;
      for (let v = 0; v < nproj; v++) for (let ch = 0; ch < ndet; ch++) {
        const t = S.inv[S.cls[ch]], p = sino.p[v * ndet + ch];
        let x = p / DP, i = x | 0;
        if (x < 0) { i = 0; } else if (i > NP - 2) i = NP - 2;
        pu[v * ndet + ch] = S.muRef * (t[i] + (x - i) * (t[i + 1] - t[i]));
      }
    } else pu.set(sino.p);
    function view(v, img, m, x0, y0, px) {                   // filter one projection and smear it back across img
      re.fill(0); im.fill(0);
      for (let k = 0; k < ndet; k++) re[k] = pu[v * ndet + k];
      fft(re, im, false);
      for (let k = 0; k < P; k++) { re[k] *= H[k]; im[k] *= H[k]; }
      fft(re, im, true);
      const th = 2 * Math.PI * v / nproj, c = Math.cos(th) / d, s = Math.sin(th) / d, dt = px * c, top = ndet - 1;
      for (let j = 0; j < m; j++) {
        let t = x0 * c + (y0 - j * px) * s + off, o = j * m;
        for (let i = 0; i < m; i++, t += dt, o++) if (t >= 0 && t < top) { const k = t | 0; img[o] += re[k] + (t - k) * (re[k + 1] - re[k]); }
      }
    }
    const img = new Float32Array(n * n), x0 = r.cx + (0.5 - n / 2) * dx, y0 = r.cy + (n / 2 - 0.5) * dx;
    // metal artefact reduction: a first image of the whole scan field finds the metal; its shadow in each
    // projection is replaced by a straight line between the readings either side; the metal is put back at the end
    const NC = 192, dc = sfov / NC, coarse = r.mar ? new Float32Array(NC * NC) : null;
    let metal = null, nmetal = 0;
    function inpaint() {
      metal = new Uint8Array(NC * NC);
      const k = Math.PI / nproj, list = [];
      for (let i = 0; i < NC * NC; i++) { coarse[i] = 1000 * (coarse[i] * k / muRef - 1); if (coarse[i] > METAL_HU) { metal[i] = 1; list.push(i); } }
      nmetal = list.length;
      if (!nmetal) return;
      const mark = new Uint8Array(ndet), w = 0.75 * dc / d + 1;
      for (let v = 0; v < nproj; v++) {
        const th = 2 * Math.PI * v / nproj, c = Math.cos(th) / d, s = Math.sin(th) / d;
        mark.fill(0);
        for (const i of list) { const x = ((i % NC) + 0.5 - NC / 2) * dc, y = (NC / 2 - Math.floor(i / NC) - 0.5) * dc, t = x * c + y * s + off; for (let q = Math.max(0, Math.floor(t - w)); q <= Math.min(ndet - 1, Math.ceil(t + w)); q++) mark[q] = 1; }
        for (let a = 0; a < ndet; a++) {
          if (!mark[a]) continue;
          let b = a; while (b + 1 < ndet && mark[b + 1]) b++;
          const lo = a - 1, hi = b + 1;
          const avg = (i0, dir) => { let sum = 0, c2 = 0; for (let q = 0; q < 3; q++) { const i = i0 + dir * q; if (i >= 0 && i < ndet && !mark[i]) { sum += pu[v * ndet + i]; c2++; } } return c2 ? sum / c2 : NaN; };
          let va = avg(lo, -1), vb = avg(hi, 1);
          if (isNaN(va)) va = isNaN(vb) ? 0 : vb; if (isNaN(vb)) vb = va;
          for (let q = a; q <= b; q++) pu[v * ndet + q] = va + (vb - va) * (q - lo) / (hi - lo);
          a = b;
        }
      }
    }
    const job = { stage: r.mar ? 'find' : 'main', view: 0, done: false, n: n, nproj: nproj,
      step(nv) {
        for (let it = 0; it < (nv || 1) && !job.done; it++) {
          if (job.stage === 'find') {
            view(job.view++, coarse, NC, (0.5 - NC / 2) * dc, (NC / 2 - 0.5) * dc, dc);
            if (job.view >= nproj) { inpaint(); job.stage = 'main'; job.view = 0; }
          } else {
            view(job.view++, img, n, x0, y0, dx);
            if (job.view >= nproj) job.done = true;
          }
        }
        return !job.done;
      },
      // the image so far, in HU (scaled as if the views done so far were all of them)
      image() {
        const done = job.stage === 'main' ? job.view : 0, k = done ? Math.PI / done : 0, hu = new Float32Array(n * n), R2 = sfov * sfov / 4;
        for (let j = 0; j < n; j++) {
          const y = y0 - j * dx;
          for (let i = 0; i < n; i++) {
            const x = x0 + i * dx, o = j * n + i;
            if (x * x + y * y > R2) { hu[o] = -1000; continue; }
            hu[o] = 1000 * (img[o] * k / muRef - 1);
            if (nmetal && job.done) { const ic = Math.floor(x / dc + NC / 2), jc = Math.floor(NC / 2 - y / dc); if (ic >= 0 && ic < NC && jc >= 0 && jc < NC && metal[jc * NC + ic]) hu[o] = Math.max(hu[o], coarse[jc * NC + ic]); }
          }
        }
        return { hu: hu, n: n, fov: fov, dx: dx, cx: r.cx, cy: r.cy, muRef: muRef, kernel: r.kernel, bhc: r.bhc, mar: r.mar, metal: nmetal, views: done, nproj: nproj, sfov: sfov, kvp: sino.o.kvp };
      },
    };
    return job;
  }
  function reconstruct(sino, opt) { const j = reconstructor(sino, opt); while (j.step(32)); return j.image(); }
  function scan(a, r) { const s = project(a); return { sino: s, image: reconstruct(s, r) }; }

  // ---------- measurement ----------
  function hu(img, x, y, r) {                                // mean and standard deviation in a circle, cm
    const n = img.n, dx = img.dx, ic = (x - img.cx) / dx + n / 2 - 0.5, jc = n / 2 - 0.5 - (y - img.cy) / dx, rp = r / dx;
    let s = 0, s2 = 0, c = 0;
    for (let j = Math.max(0, Math.ceil(jc - rp)); j <= Math.min(n - 1, Math.floor(jc + rp)); j++) for (let i = Math.max(0, Math.ceil(ic - rp)); i <= Math.min(n - 1, Math.floor(ic + rp)); i++) {
      if ((i - ic) * (i - ic) + (j - jc) * (j - jc) > rp * rp) continue;
      const v = img.hu[j * n + i]; s += v; s2 += v * v; c++;
    }
    if (!c) { const i = Math.round(ic), j = Math.round(jc); if (i >= 0 && i < n && j >= 0 && j < n) return { mean: img.hu[j * n + i], sd: NaN, n: 1 }; return { mean: NaN, sd: NaN, n: 0 }; }
    const mean = s / c;
    return { mean: mean, sd: c > 1 ? Math.sqrt(Math.max(0, (s2 - c * mean * mean) / (c - 1))) : NaN, n: c };
  }
  function profile(img, y) {                                 // [x, HU] along a horizontal line at height y
    const n = img.n, j = Math.max(0, Math.min(n - 1, Math.round(n / 2 - 0.5 - (y - img.cy) / img.dx))), out = [];
    for (let i = 0; i < n; i++) out.push([img.cx + (i + 0.5 - n / 2) * img.dx, img.hu[j * n + i]]);
    return out;
  }
  // HU of a thin sample of a material in this beam behind `lw` cm of water, as the water-corrected scanner reads it
  function expectedHU(key, kvp, filt, lw) {
    const sp = spectrum(kvp, filt), NE = sp.E.length, mu = matTable(sp.E), W = MIDX.water * NE, M = MIDX[key] * NE, L = lw === undefined ? 20 : lw;
    let a = 0, b = 0;
    for (let e = 0; e < NE; e++) { const w = sp.n[e] * sp.E[e] * Math.exp(-mu[W + e] * L); a += w * mu[M + e]; b += w * mu[W + e]; }
    return 1000 * (a / b - 1);
  }
  const halfWidth = l => {                                   // full width at half maximum of a sampled peak, in samples
    let pk = 0; for (let i = 1; i < l.length; i++) if (l[i] > l[pk]) pk = i;
    const hm = l[pk] / 2;
    let a = pk, b = pk;
    while (a > 0 && l[a - 1] > hm) a--; while (b < l.length - 1 && l[b + 1] > hm) b++;
    const xa = a > 0 ? a - (l[a] - hm) / (l[a] - l[a - 1]) : a, xb = b < l.length - 1 ? b + (l[b] - hm) / (l[b] - l[b + 1]) : b;
    return xb - xa;
  };
  // The response to a thin wire: a small image around it, the line spread function and its Fourier transform.
  function wire(sino, r, x, y, dia) {
    const n = 64, dx = 0.02, im = reconstruct(sino, { n: n, fov: n * dx, cx: x, cy: y, kernel: r.kernel, bhc: r.bhc, mar: false });
    let bg = 0, nb = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (i < 6 || j < 6 || i >= n - 6 || j >= n - 6) { bg += im.hu[j * n + i]; nb++; }
    bg /= nb;
    const lx = new Float64Array(n), ly = new Float64Array(n);
    let peak = -Infinity;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const v = im.hu[j * n + i] - bg; lx[i] += v; ly[j] += v; if (v > peak) peak = v; }
    let mx = 0, asym = 0;
    for (let i = 0; i < n; i++) { if (Math.abs(lx[i]) > mx) mx = Math.abs(lx[i]); }
    for (let i = 0; i < n / 2; i++) asym = Math.max(asym, Math.abs(lx[i] - lx[n - 1 - i]) / mx, Math.abs(ly[i] - ly[n - 1 - i]) / mx);
    const P = 256, re = new Float64Array(P), ig = new Float64Array(P);
    for (let i = 0; i < n; i++) re[i] = lx[i];
    fft(re, ig, false);
    const m0 = Math.hypot(re[0], ig[0]), pts = [];
    for (let k = 0; k <= P / 2; k++) {
      const f = k / (P * dx), z = Math.PI * (dia || 0) * f / 2;
      let wf = 1;
      if (z > 0) { let term = 1; wf = 1; for (let q = 1; q < 12; q++) { term *= -z * z / (q * (q + 1)); wf += term; } }   // 2 J1(2z) / (2z): the wire's own size
      if (wf < 0.3) break;
      pts.push([f, Math.hypot(re[k], ig[k]) / m0 / wf]);
    }
    const cross = lv => { for (let i = 1; i < pts.length; i++) if (pts[i][1] < lv) return pts[i - 1][0] + (pts[i - 1][1] - lv) / (pts[i - 1][1] - pts[i][1]) * (pts[i][0] - pts[i - 1][0]); return NaN; };
    const lsf = []; for (let i = 0; i < n; i++) lsf.push([(i + 0.5 - n / 2) * dx * 10, lx[i] / mx]);
    return { mtf: pts, f50: cross(0.5), f10: cross(0.1), fwhm: halfWidth(lx) * dx * 10, fwhmY: halfWidth(ly) * dx * 10, asym: asym, peak: peak, lsf: lsf, nyq: 1 / (2 * sino.d) };
  }

  // ---------- calibration: CT number to relative electron density ----------
  const line = pts => { const n = pts.length; let sx = 0, sy = 0, sxx = 0, sxy = 0; for (const p of pts) { sx += p[0]; sy += p[1]; sxx += p[0] * p[0]; sxy += p[0] * p[1]; } const b = (n * sxy - sx * sy) / (n * sxx - sx * sx); return { a: (sy - b * sx) / n, b: b }; };
  // The usual two-segment line: one fit through air, lung and the soft tissues, one through the bone-like inserts.
  function fitCurve(points) {
    const pts = points.filter(p => isFinite(p[0]) && isFinite(p[1])).sort((a, b) => a[0] - b[0]);
    const lo = pts.filter(p => p[1] <= 1.1), hi = pts.filter(p => p[1] > 1.1);
    if (lo.length < 2) return null;
    const A = line(lo), top = pts[pts.length - 1][0];
    if (hi.length < 2) return { lower: A, upper: A, knee: top, points: [[-1000, Math.max(0, A.a - 1000 * A.b)], [top, A.a + A.b * top]], resid: 0 };
    const U = line(hi), knee = (U.a - A.a) / (A.b - U.b);
    const nodes = [[-1000, Math.max(0, A.a - 1000 * A.b)], [knee, A.a + A.b * knee], [top, U.a + U.b * top]];
    let resid = 0;
    for (const p of pts) resid = Math.max(resid, Math.abs(redOf(nodes, p[0]) - p[1]));
    return { lower: A, upper: U, knee: knee, points: nodes, resid: resid };
  }
  function redOf(nodes, x) {                                 // straight lines between the nodes, continued beyond the ends
    let i = 0;
    while (i < nodes.length - 2 && x > nodes[i + 1][0]) i++;
    const a = nodes[i], b = nodes[i + 1];
    return Math.max(0, a[1] + (x - a[0]) * (b[1] - a[1]) / (b[0] - a[0]));
  }
  const ED_KEYS = ['air', 'lungin', 'lungex', 'adipose', 'water', 'muscle', 'trab', 'dense', 'bone'];
  function predictedCurve(kvp, filt) { return fitCurve(ED_KEYS.map(k => [expectedHU(k, kvp, filt, 20), red(k)])); }
  /* THE CT DOSE ANCHOR (shared with the X-ray imaging lab, which scales its own CT dosimetry model to these two numbers at this reference): typical CTDIvol per 100 mAs
   * of tube loading per rotation at 120 kV, pitch 1: 15 mGy in the 16 cm head phantom and 7.5 mGy in the 32 cm body phantom. They are typical of a modern multi-slice
   * scanner, a teaching value of this program, not a measurement of any product and not a quotation. The value at other tube potentials and filtrations scales with this model's
   * air kerma per mAs; CTDIvol = CTDIw / pitch, so a pitch of 1.5 gives two thirds of the value. mAs here is per rotation (the effective mAs is mAs divided by pitch). */
  const CTDI100 = { head: 15, body: 7.5 };
  const CTDI_REF = { kvp: 120, filt: 8, mas: 100, pitch: 1 };
  function ctdi(kvp, filt, mas, size, pitch) { return CTDI100[size || 'body'] * mas / 100 * spectrum(kvp, filt).kerma / spectrum(120, 8).kerma / (pitch > 0 ? pitch : 1); }

  // ---------- presets ----------
  const DEF = { preset: 'water', phantom: 'water', metal: 'none', motion: 0, kvp: 120, filt: 8, mas: 200, ndet: 512, nproj: 720, sfov: 40, slice: 5, bowtie: true, noise: true, seed: 1, ring: false,
    n: 384, fov: 0, cx: 0, cy: 0, kernel: 'shepp', bhc: true, mar: false, stepmode: false, ww: 400, wl: 40, tool: 'roi', rx: 0, ry: 0, rr: 2, py: 0, labels: true, tab: 'setup', len: 40, pitch: 1, body: 'body',
    sbT: 'bone', sbL: 3, sbScan: 120, sbCal: 120, sbOff: 0 };
  const PRESETS = [
    { id: 'water', title: 'Water cylinder: the daily check', set: { phantom: 'water', sfov: 30, ww: 200, wl: 0, rr: 3 },
      note: ['Water should read 0 HU', 'A 20 cm cylinder of water at 120 kV. The circle is a region of interest: its mean should be 0 HU and the same at the centre and near the edge. Move it, change the mAs and watch the standard deviation. A common tolerance for water in a CT simulator is a few HU (typical: ±5 HU); use the one in your own protocol.'] },
    { id: 'edphantom', title: 'Electron-density phantom: calibration', set: { phantom: 'ed', sfov: 40, mas: 400, ww: 1600, wl: 0, tab: 'cal', rx: 0, ry: 0, rr: 1 },
      note: ['Build the calibration curve', 'Eight inserts in an elliptical water body. Each is read with a region of interest and plotted against its relative electron density in the Calibration tab. Change the tube potential and scan again: the bone inserts move, the lung and soft-tissue inserts hardly at all.'] },
    { id: 'resolution', title: 'Resolution and low contrast', set: { phantom: 'res', sfov: 25, fov: 0, n: 512, mas: 400, ww: 600, wl: 100, tab: 'quality', rx: 0, ry: -2.5, rr: 1.2 },
      note: ['Bars, a wire and faint discs', 'Aluminium bar patterns from 2 to 10 line pairs per cm, a 0.3 mm iron wire and discs 1% and 0.5% denser than water. Try the kernels: the bone kernel resolves finer bars and the soft kernel shows fainter discs, never both. Narrow the window (width 100) to look for the discs. The wire gives the MTF in the Image quality tab.'] },
    { id: 'thorax', title: 'Thorax', set: { phantom: 'thorax', sfov: 40, ww: 1500, wl: -600, rx: 8, ry: -3, rr: 1.6 }, note: ['A thorax', 'Lungs, heart, spine, ribs and a 3 cm tumour in one lung. Switch between the lung and soft-tissue windows. The tumour is a sphere: let it move during the scan (Phantom, motion) and see what breathing does to a slow scan.'] },
    { id: 'pelvis', title: 'Pelvis', set: { phantom: 'pelvis', sfov: 50, ww: 400, wl: 40, rx: 0, ry: 0, rr: 1 }, note: ['A pelvis', 'The widest part of the patient: 38 cm of tissue and two hips in the lateral direction. Look at the noise between the hips against the noise in front of the bladder, with the bow-tie filter on and off.'] },
    { id: 'step', title: 'Step through a reconstruction', set: { phantom: 'thorax', sfov: 40, ndet: 256, nproj: 180, n: 256, stepmode: true, ww: 1600, wl: -200, noise: false },
      note: ['One projection at a time', 'Each row of the sinogram on the right is one projection. Press Next projection: the row is filtered and smeared back across the image along its own direction. One view gives stripes; the object appears only as the views from all round add up. Play runs through the rest.'] },
    { id: 'cupping', title: 'Artefact: cupping', set: { phantom: 'waterbig', sfov: 40, bhc: false, noise: false, bowtie: false, ww: 150, wl: 0, tool: 'profile', py: 0, rx: 0, ry: 0, rr: 3 },
      note: ['Cupping from beam hardening', 'A 32 cm water cylinder reconstructed with the water correction switched off. The beam hardens as it goes through, so the long paths through the middle attenuate less per centimetre than the short ones near the edge: the profile sags in the middle. Switch the water correction on (Reconstruction) and the profile goes flat.'] },
    { id: 'metal', title: 'Artefact: streaks from a metal hip', set: { phantom: 'pelvis', metal: 'two', sfov: 50, ww: 600, wl: 40, rx: 0, ry: 0, rr: 1 },
      note: ['Metal: starvation and hardening together', 'Two iron hip prostheses. Almost nothing gets through both, and what does is much harder than the correction for water assumes: a dark band joins the hips and bright streaks fan out. Switch on the metal artefact reduction (Reconstruction): the shadow of the metal in each projection is replaced by interpolation. The band fills in, but tissue next to the metal is now partly invented.'] },
    { id: 'dental', title: 'Artefact: dental fillings', set: { phantom: 'head', metal: 'two', sfov: 25, ndet: 512, ww: 600, wl: 40, rx: 0, ry: 2.5, rr: 1.2 },
      note: ['Streaks from fillings', 'Three small fillings (modelled as copper; amalgam is denser still). The streaks run along the lines that join them. Try the metal artefact reduction, and compare 140 kV with 80 kV.'] },
    { id: 'starvation', title: 'Artefact: photon starvation', set: { phantom: 'pelvis', sfov: 50, mas: 10, slice: 1, bowtie: false, ww: 500, wl: 40, rx: 0, ry: 0, rr: 1 },
      note: ['Photon starvation', '10 mAs and a 1 mm slice through the pelvis. Along the lateral paths through both hips only a few photons reach each detector element in each view, electronic noise takes over, and the logarithm of an almost empty reading is very noisy. The result is streaks along the long axis of the patient. Raise the mAs or the slice thickness, or go to 140 kV.'] },
    { id: 'partial', title: 'Artefact: partial volume', set: { phantom: 'partial', sfov: 25, slice: 10, noise: false, ww: 600, wl: 0, rx: -4, ry: 0, rr: 0.6 },
      note: ['Partial volume', 'Two bone rods end 2 mm past the middle of the slice; the third goes right through. With a 10 mm slice the two rods fill 70% of the thickness, so they read low, and because the detector averages intensity, not attenuation, a streak joins them. Go to a 1 mm slice: the rods read true and the streak goes.'] },
    { id: 'motion', title: 'Artefact: motion', set: { phantom: 'ball', motion: 1, sfov: 25, noise: false, ww: 800, wl: 100, rx: 3.5, ry: 0, rr: 0.9 },
      note: ['Motion during the scan', 'The sphere on the right moves 1.5 cm each way, once per rotation; the one on the left is still. The projections no longer agree with each other about where the sphere is, so it comes out smeared and doubled, with streaks from its edges. Try half a cycle and two cycles per rotation.'] },
    { id: 'truncation', title: 'Artefact: truncation', set: { phantom: 'pelvis', sfov: 30, ww: 500, wl: 40, rx: 0, ry: 0, rr: 1 },
      note: ['The patient is wider than the scan field', 'A 38 cm pelvis in a 30 cm scan field of view. Every projection is missing tissue at both ends, and the reconstruction piles it up as a bright rim at the edge of the field and shifts the CT numbers inside. A planning CT must contain the whole outline: widen the scan field to 50 cm.'] },
    { id: 'ring', title: 'Artefact: ring', set: { phantom: 'water', sfov: 30, ring: true, mas: 400, ww: 100, wl: 0, rx: 0, ry: 0, rr: 3 },
      note: ['A ring from one detector element', 'One detector element, 4 cm from the centre, reads 5% high in every view. Back-projection turns the same error at the same distance from the centre in every direction into a ring. Third-generation scanners live with this risk, which is why the detector calibration is checked daily.'] },
    { id: 'noise', title: 'Noise against dose', set: { phantom: 'water', sfov: 30, mas: 50, ww: 200, wl: 0, tab: 'quality', rx: 0, ry: 0, rr: 3, after: 'noise' },
      note: ['Noise against dose', 'Quantum noise: the standard deviation in a uniform region falls as one over the square root of the mAs, and so of the dose. Halving the noise costs four times the dose. The Image quality tab measures it on this phantom; the Dose tab shows the cost.'] },
    { id: 'own', title: 'Your own phantom images', set: { phantom: 'water', sfov: 30, ww: 400, wl: 0, tab: 'own', rx: 0, ry: 0, rr: 1 },
      note: ['Measure your own CT phantom', 'Load images of a CT phantom (or the built-in sample) in the My phantom tab. Place the region marker on an insert, add it to the table, and measure CT numbers, noise, uniformity and the MTF; give the inserts their nominal relative electron densities to build a calibration curve for the planning system.'] },
  ];
  BL.addPresets('ct', PRESETS.map(p => ({ id: p.id, title: p.title })));
  BL.addSection('imaging', 'ct', 'CT simulator', 30, ['romp', 'dimp']);
  // the page's own rules: marks over the image, the grid of the open topic, the two parts of the status line; the frame, the panes and
  // the pictures are the kit's
  BL.addStyle('ct', `
.ct-topic { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 400px), 1fr)); gap: var(--sp-4); align-items: start; min-width: 0; grid-column: 1 / -1; }
.ct-topic > .span-all { grid-column: 1 / -1; }
.ct-topic:focus:not(:focus-visible) { outline: none; }
.ct-two { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr)); gap: var(--sp-4); align-items: end; }
.ct-line b { font: var(--w-num) 1em/1.2 var(--font-m); color: var(--screen-ink); }
.ct-tech { margin-left: var(--sp-3); color: var(--screen-dim); }
#view[data-tier="compact"] .ct-tech { display: none; }
.ct-gl { position: relative; height: 100%; min-width: 0; }
.ct-gl-host, .ct-chart { height: 100%; min-width: 0; }
.ct-gl-tools { position: absolute; left: var(--sp-2); bottom: var(--sp-2); z-index: 2; display: flex; flex-wrap: wrap; gap: var(--sp-1); background: var(--screen); border: 1px solid var(--screen-line); border-radius: var(--r-s); }
.ct-gl-tools:empty { display: none; }
/* Keep the scanner labels above the floating controls on narrow phones.
   Leave wrapping available for larger text and the extra recording control. */
@media (max-width: 399.98px) {
  #ct-room-stage .ct-gl-tools { left: var(--sp-1); right: var(--sp-1); column-gap: 0; justify-content: space-between; }
  #ct-room-stage .ct-gl-tools .btn:not(.icon-only) { padding-inline: var(--sp-1); column-gap: var(--sp-1); }
}
.ct-mark { fill: none; stroke: var(--ss3); stroke-width: 1.5; stroke-dasharray: 3 3; }
.img-over text.ct-mark-n { fill: var(--ss3); stroke: var(--screen); stroke-width: 3; paint-order: stroke; }
.ct-own-drop { min-height: 64px; }
`);

  const U = BL.ui;
  const hu0 = v => (isFinite(v) ? sgn(v, Math.abs(v) < 100 ? 1 : 0) : '–');
  // a signed number with a true minus, and no sign on a value that rounds to zero
  const sgn = (v, d) => { const t = fmt.fix(Math.abs(v), d); return (v < 0 && +t !== 0 ? '−' : '') + t; };
  const mkTable = (head, rows, id) => U.table({ id: id, columns: head.map((t, i) => ({ label: t, num: i > 0 })), rows: rows });
  // the calendar day of a stored time where the trainee is (the store keeps the full ISO time, whose first ten letters are the UTC day)
  const localDay = when => { const d = new Date(when); return isFinite(d.getTime()) ? d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') : ''; };
  const RO = list => U.tiles(list.map(r => U.tile({ label: r[0], value: r[1], unit: r[2] || '', sub: r[3] || '', state: r[4] || '', id: r[5] || undefined })), { dense: true });

  // ====================================================================================================================
  // Your own phantom images. Pure functions first, so a test can check them against known answers.
  // ====================================================================================================================
  // An imported image as the structure the simulator measures: n x n, fov and dx in cm, HU row-major with the top row first.
  function ownImage(res, pxMm) {
    if (!res || !res.data) return null;
    const w = res.width, hh = res.height, n = Math.min(w, hh), ox = Math.floor((w - n) / 2), oy = Math.floor((hh - n) / 2);
    const px = (pxMm > 0 ? pxMm : res.spacing && res.spacing[0] > 0 ? res.spacing[0] : 0);
    if (!(px > 0)) return null;
    const a = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) a[j * n + i] = res.data[(j + oy) * w + i + ox];
    return { n: n, dx: px / 10, fov: n * px / 10, cx: 0, cy: 0, hu: a, cropped: w !== hh, fromFile: !(pxMm > 0) };
  }
  // The object in the image (everything above -500 HU): centre and equivalent radius, cm, from the first moments.
  function autoCentre(img) {
    const n = img.n; let s = 0, sx = 0, sy = 0, edge = false;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (img.hu[j * n + i] > -500) { s++; sx += i; sy += j; if (i === 0 || j === 0 || i === n - 1 || j === n - 1) edge = true; }
    if (!s) return null;
    let ci = sx / s, cj = sy / s;
    const ext = [];                                           // distance to the outermost pixel above -500 HU along each ray (pixels): holes inside do not count
    for (let k = 0; k < 24; k++) { const t = k * Math.PI / 12; let last = 0; for (let r = 0; r < n; r += 0.5) { const i = Math.round(ci + r * Math.cos(t)), j = Math.round(cj - r * Math.sin(t)); if (i < 0 || j < 0 || i >= n || j >= n) break; if (img.hu[j * n + i] > -500) last = r; } ext.push(last); }
    let sh = [0, 0]; for (let k = 0; k < 12; k++) { const t = k * Math.PI / 12, d = (ext[k] - ext[k + 12]) / 2; sh[0] += d * Math.cos(t) / 6; sh[1] -= d * Math.sin(t) / 6; }
    ci += sh[0]; cj += sh[1];
    const srt = ext.slice().sort((x, y) => x - y), R = 0.5 * (srt[11] + srt[12]);
    return { cx: img.cx + (ci + 0.5 - n / 2) * img.dx, cy: img.cy - (cj + 0.5 - n / 2) * img.dx, R: (R + 0.5) * img.dx, touchesEdge: edge };
  }
  // The usual uniformity test: one region at the centre and four at the edge of a water phantom. o: { cx, cy, R, rr, inset } in cm.
  function uniformity(img, o) {
    const inset = o.inset === undefined ? 1 : o.inset, d = Math.max(0, o.R - inset - o.rr), c = hu(img, o.cx, o.cy, o.rr);
    const per = [['12 o’clock', 0, 1], ['3 o’clock', 1, 0], ['6 o’clock', 0, -1], ['9 o’clock', -1, 0]].map(q => Object.assign({ name: q[0] }, hu(img, o.cx + q[1] * d, o.cy + q[2] * d, o.rr)));
    const diffs = per.map(p => p.mean - c.mean);
    return { centre: c, per: per, diffs: diffs, maxDiff: Math.max.apply(null, diffs.map(Math.abs)), d: d, noise: c.sd };
  }
  // Local standard deviation in 5 x 5 pixels (a noise map).
  function noiseMap(img) {
    const n = img.n, a = img.hu, out = new Float32Array(n * n), r = 2;
    for (let j = r; j < n - r; j++) for (let i = r; i < n - r; i++) {
      let s = 0, s2 = 0;
      for (let q = -r; q <= r; q++) for (let p = -r; p <= r; p++) { const v = a[(j + q) * n + i + p]; s += v; s2 += v * v; }
      const m = s / 25; out[j * n + i] = Math.sqrt(Math.max(0, (s2 - 25 * m * m) / 24));
    }
    return out;
  }
  // MTF from a thin wire (the line spread function from the summed rows and columns of a patch) or from an edge (slanted-edge
  // method: the edge is fitted row by row, every pixel is placed at its distance from that line, and the oversampled edge
  // spread function is differentiated). o: { kind: 'wire' | 'edge', x, y, half (cm), dia (mm, wire only) }. Frequencies in lp/cm.
  function ownMtf(img, o) {
    const n = img.n, dx = img.dx, half = Math.max(3 * dx, o.half || 1.5), np = Math.max(8, Math.round(2 * half / dx));
    const ic = Math.round((o.x - img.cx) / dx + n / 2 - 0.5), jc = Math.round(n / 2 - 0.5 - (o.y - img.cy) / dx), h2 = Math.floor(np / 2);
    const i0 = Math.max(0, ic - h2), j0 = Math.max(0, jc - h2), i1 = Math.min(n, ic + h2), j1 = Math.min(n, jc + h2), W = i1 - i0, H = j1 - j0;
    if (W < 8 || H < 8) return null;
    const px = (i, j) => img.hu[(j0 + j) * n + i0 + i], nyq = 1 / (2 * dx);
    const finish = (lsf, step, wireDia, maxF) => {                                     // lsf: array sampled every `step` cm
      const L = lsf.length, P = Math.max(256, Math.pow(2, Math.ceil(Math.log2(L * 4)))), re = new Float64Array(P), im = new Float64Array(P);
      let mx = 0; for (const v of lsf) if (Math.abs(v) > mx) mx = Math.abs(v);
      if (!(mx > 0)) return null;
      for (let i = 0; i < L; i++) re[i] = lsf[i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * (i + 0.5) / L));   // Hann window
      fft(re, im, false);
      const m0 = Math.hypot(re[0], im[0]), pts = [];
      if (!(m0 > 0)) return null;
      for (let k = 0; k <= P / 2; k++) {
        const f = k / (P * step), z = Math.PI * (wireDia || 0) / 10 * f / 2;
        if (f > maxF * 1.0001) break;
        let wf = 1; if (z > 0) { let term = 1; wf = 1; for (let q = 1; q < 12; q++) { term *= -z * z / (q * (q + 1)); wf += term; } }
        if (wf < 0.3) break;
        pts.push([f, Math.hypot(re[k], im[k]) / m0 / wf]);
      }
      const cross = lv => { for (let i = 1; i < pts.length; i++) if (pts[i][1] < lv) return pts[i - 1][0] + (pts[i - 1][1] - lv) / (pts[i - 1][1] - pts[i][1]) * (pts[i][0] - pts[i - 1][0]); return NaN; };
      return { mtf: pts, f50: cross(0.5), f10: cross(0.1), nyq: nyq, kind: o.kind, step: step };
    };
    if (o.kind === 'edge') {
      const vals = []; for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) vals.push(px(i, j));
      vals.sort((a, b) => a - b);
      const lo = vals[Math.floor(0.1 * vals.length)], hi = vals[Math.floor(0.9 * vals.length)], mid = (lo + hi) / 2;
      if (!(Math.abs(hi - lo) > 1e-6)) return null;
      let gx = 0, gy = 0;
      for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) { gx += Math.abs(px(i + 1, j) - px(i - 1, j)); gy += Math.abs(px(i, j + 1) - px(i, j - 1)); }
      const vert = gx >= gy, A = vert ? H : W, B = vert ? W : H, at = (a, b) => (vert ? px(b, a) : px(a, b));   // a runs along the edge, b across it
      const pos = [];
      for (let a = 0; a < A; a++) {
        let best = null;
        for (let b = 0; b < B - 1; b++) { const p = at(a, b) - mid, q = at(a, b + 1) - mid; if (p * q < 0 || p === 0) { const t = p / (p - q || 1), c = b + t; if (best === null || Math.abs(c - B / 2) < Math.abs(best - B / 2)) best = c; } }
        if (best !== null) pos.push([a, best]);
      }
      if (pos.length < 6) return null;
      let sa = 0, sb = 0, saa = 0, sab = 0; for (const p of pos) { sa += p[0]; sb += p[1]; saa += p[0] * p[0]; sab += p[0] * p[1]; }
      const m = pos.length, slope = (m * sab - sa * sb) / (m * saa - sa * sa), icpt = (sb - slope * sa) / m, cs = 1 / Math.sqrt(1 + slope * slope), ov = 4, nb = Math.ceil(B * ov) + 8;
      const sum = new Float64Array(nb), cnt = new Float64Array(nb);
      for (let a = 0; a < A; a++) for (let b = 0; b < B; b++) { const d = (b + 0.5 - (icpt + slope * a) - 0.5) * cs, k = Math.round((d + B / 2) * ov); if (k >= 0 && k < nb) { sum[k] += at(a, b); cnt[k]++; } }
      let k0 = 0; while (k0 < nb && !cnt[k0]) k0++; let k1 = nb - 1; while (k1 > k0 && !cnt[k1]) k1--;
      const esf = []; for (let k = k0; k <= k1; k++) esf.push(cnt[k] ? sum[k] / cnt[k] : NaN);
      for (let i = 0; i < esf.length; i++) if (esf[i] !== esf[i]) { let l = i - 1, r = i + 1; while (l >= 0 && esf[l] !== esf[l]) l--; while (r < esf.length && esf[r] !== esf[r]) r++; esf[i] = l < 0 ? esf[r] : r >= esf.length ? esf[l] : esf[l] + (esf[r] - esf[l]) * (i - l) / (r - l); }
      const sm = esf.map((v, i) => (esf[Math.max(0, i - 1)] + 2 * v + esf[Math.min(esf.length - 1, i + 1)]) / 4);
      const lsf = []; for (let i = 1; i < sm.length; i++) lsf.push(sm[i] - sm[i - 1]);
      const r = finish(lsf, dx / ov, 0, 1.5 * nyq);
      if (r) { r.edgeAngle = Math.atan(slope) * 180 / Math.PI; r.esf = esf; r.vertical = vert; }
      return r;
    }
    let bg = 0, nbg = 0; const rim = Math.max(2, Math.round(0.15 * Math.min(W, H)));
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (i < rim || j < rim || i >= W - rim || j >= H - rim) { bg += px(i, j); nbg++; }
    bg /= nbg;
    const lx = new Float64Array(W), ly = new Float64Array(H);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const v = px(i, j) - bg; lx[i] += v; ly[j] += v; }
    const rx = finish(Array.from(lx), dx, o.dia, nyq), ry = finish(Array.from(ly), dx, o.dia, nyq);
    if (!rx || !ry) return null;
    const m = rx.mtf.map((p, i) => [p[0], ry.mtf[i] ? 0.5 * (p[1] + ry.mtf[i][1]) : p[1]]);
    const cross = lv => { for (let i = 1; i < m.length; i++) if (m[i][1] < lv) return m[i - 1][0] + (m[i - 1][1] - lv) / (m[i - 1][1] - m[i][1]) * (m[i][0] - m[i - 1][0]); return NaN; };
    return { mtf: m, f50: cross(0.5), f10: cross(0.1), nyq: nyq, kind: 'wire', step: dx, f50x: rx.f50, f50y: ry.f50 };
  }
  // CT number against nominal relative electron density from a table of regions: the same two-segment fit as the simulator.
  function calibrate(rows) {
    const pts = rows.filter(r => isFinite(r.mean) && typeof r.red === 'number' && isFinite(r.red) && r.red >= 0).map(r => [r.mean, r.red]);
    if (pts.length < 3) return null;
    const fit = fitCurve(pts);
    if (!fit) return null;
    return { fit: fit, pts: pts, resid: pts.map(p => redOf(fit.points, p[0]) - p[1]) };
  }
  // A synthetic phantom for trainees without images: 20 cm water cylinder in air, eight inserts at 6 cm radius with the
  // simulator's nominal CT numbers at 120 kV, a thin wire at (0, -3) cm, Gaussian blur of sigma 0.55 mm, noise SD 4 HU.
  const SAMPLE = { sigmaMm: 0.55, noiseSd: 4, pxMm: 0.7, n: 384, R: 10, wire: [0, -3], keys: ['lungin', 'lungex', 'adipose', 'muscle', 'trab', 'dense', 'bone', 'air'], ringR: 6, insR: 1.3 };
  function samplePhantom(seed) {
    const n = SAMPLE.n, dx = SAMPLE.pxMm / 10, s = SAMPLE.sigmaMm / 10, a = new Float32Array(n * n), r = rng(seed === undefined ? 5 : seed);
    const ei = x => 0.5 * (1 + erfn(x / (s * Math.SQRT2)));
    const inserts = SAMPLE.keys.map((k, q) => { const t = (q + 0.5) * Math.PI / 4; return { key: k, name: MDEF[k].name, x: SAMPLE.ringR * Math.cos(t), y: SAMPLE.ringR * Math.sin(t), hu: expectedHU(k, 120, 8, 20), red: red(k) }; });
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = (i + 0.5 - n / 2) * dx, y = (n / 2 - 0.5 - j) * dx;
      let v = -1000 + 1000 * ei(SAMPLE.R - Math.hypot(x, y));
      for (const q of inserts) { const w = ei(SAMPLE.insR - Math.hypot(x - q.x, y - q.y)) * ei(SAMPLE.R - Math.hypot(x, y)); v += (q.hu - 0) * w; }
      const rw = Math.hypot(x - SAMPLE.wire[0], y - SAMPLE.wire[1]), st = Math.sqrt(s * s + 0.03 * 0.03 / 16);
      v += 1.0e5 * (0.03 * 0.03 / 16 / (st * st)) * Math.exp(-rw * rw / (2 * st * st));
      a[j * n + i] = v + SAMPLE.noiseSd * r.g();
    }
    return { kind: 'image', name: 'Synthetic electron-density phantom (sample)', width: n, height: n, data: a, spacing: [SAMPLE.pxMm, SAMPLE.pxMm], meta: { format: 'synthetic', sample: true }, privacy: { identifiers: false, count: 0 }, truth: { inserts: inserts, sigmaMm: SAMPLE.sigmaMm, noiseSd: SAMPLE.noiseSd, wire: SAMPLE.wire.slice(), R: SAMPLE.R } };
  }
  function erfn(x) { const s = x < 0 ? -1 : 1, a = Math.abs(x), t = 1 / (1 + 0.3275911 * a); return s * (1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a)); }

  // ---------- the page ----------
  let V = null;
  const OWN = { slices: [], idx: 0, img: null, noise: null, px: 0, rois: [], kvp: 120, tol: 5, kind: 'wire', half: 1.5, dia: 0.3, inset: 1, rr: 1, keep: false, last: {}, sample: null, note: '' };
  const acqOf = st => ({ phantom: st.phantom, metal: st.metal, motion: st.motion, kvp: st.kvp, filt: st.filt, mas: st.mas, ndet: st.ndet, nproj: st.nproj, sfov: st.sfov, slice: st.slice, bowtie: st.bowtie, noise: st.noise, seed: st.seed, ring: st.ring ? { s: 4, gain: 1.05 } : null, nsub: 2 });
  const recOf = st => ({ n: st.n, fov: Math.min(st.fov || st.sfov, st.sfov), cx: st.cx, cy: st.cy, kernel: st.kernel, bhc: st.bhc, mar: st.mar });
  const sinoKey = st => [st.phantom, st.metal, st.motion, st.kvp, st.filt, st.ndet, st.nproj, st.sfov, st.slice, st.bowtie].join('|');
  const curImg = () => (V && V.src === 'own' && OWN.img ? OWN.img : V && V.img);
  const WIN = { lung: [1500, -600], soft: [400, 40], bone: [2000, 400], brain: [80, 40], narrow: [100, 0] };

  // Still: motion is paused or reduced. A scan goes on (it is a computation the trainee asked for) but only its end is drawn.
  const still = () => U.motionPaused();
  let begins = false;      // a mission starts from its set-up as it was made, whatever the trainee did to it before
  if (BL.missions && BL.missions.on) BL.missions.on(ev => { if (ev && ev.type === 'start' && ev.mission && ev.mission.section === 'ct') begins = true; });
  function enter(root, arg) {
    const saved = BL.store.get('ct', null), ok = !!saved && typeof saved === 'object', st = Object.assign({}, DEF, ok ? saved : null);
    V = { st: st, wb: null, charts: {}, folds: {}, on: false, raf: 0, job: null, sino: null, key: '', img: null, play: false, once: false, series: null, noisePts: null, mtf: null, src: 'sim', zoom: { k: 1, x: 0, y: 0, of: '' }, first: true, stamp: 0, shown: 0, every: 60, drew: false };
    const id = arg || (ok ? null : 'water');
    V.wb = frame(id || st.preset);
    // a set-up is applied when it is picked or first opened; going back to it finds the values the trainee left, unless what is kept
    // belongs to another set-up. The plain address keeps the last state of the lab.
    const went = V.wb.setup(arg || null, () => { if (id) usePreset(id, true); });
    if (!went && id && (begins || V.st.preset !== id)) usePreset(id, true);
    begins = false;
    if (V.st.tab === 'own') V.src = OWN.img ? 'own' : 'sim';
    build(root);
    // the frame and an empty image are on screen first; the two 3D views and the scan that opens the lab come after that
    const me = V;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (V !== me) return;
      mount3d();
      if (BL.missions && BL.missions.active && BL.missions.active() === 'ct-tumour3d') V.panes.show(PANE.volume);
      startScan();
    }));
  }
  function leave() {
    if (!V) return;
    if (V.raf) cancelAnimationFrame(V.raf);
    for (const k of Object.keys(V.charts)) V.charts[k].destroy();
    if (V.vol3d) { try { V.vol3d.destroy(); } catch (e) { /* gone */ } }
    if (V.room3d) { try { V.room3d.destroy(); } catch (e) { /* gone */ } }
    if (V.panes) { try { V.wb.panes(null); } catch (e) { /* gone */ } }
    V = null;
  }
  function usePreset(id, quiet) {
    const p = PRESETS.find(x => x.id === id) || PRESETS[0], keep = { len: V.st.len, pitch: V.st.pitch, body: V.st.body, sbT: V.st.sbT, sbL: V.st.sbL, sbScan: V.st.sbScan, sbCal: V.st.sbCal, sbOff: V.st.sbOff };
    for (const k of Object.keys(V.st)) delete V.st[k];
    Object.assign(V.st, DEF, keep, p.set, { preset: p.id });
    V.after = p.set.after || null;
    if (!quiet) { renderAll(); startScan(); }
  }
  const save = () => { const o = Object.assign({}, V.st); delete o.after; BL.store.set('ct', o); };
  function set(patch, what) {                                // what: 'acq' rescans, 'rec' reconstructs again, 'view' redraws
    Object.assign(V.st, patch); save();
    const fid = document.activeElement && document.activeElement.id;
    if (what === 'view') { syncView(); measure(); showImage(); renderTab(); } else { buildScanRail(); renderTab(); startScan(); }
    renderTop();
    if (V.vol3d) V.vol3d.update();
    if (fid) { const e = BL.$(fid); if (e && e.focus && document.activeElement !== e) e.focus(); }
  }

  function frame(current) {
    return U.workbench({ id: 'ct', eyebrow: 'Imaging lab', title: 'CT simulator',
      purpose: 'Scan a phantom, watch the image build from its projections, measure it, find the artefacts, and make the CT-number-to-electron-density curve that the planning system depends on. Then do the same measurements on your own phantom images.',
      presets: { view: 'ct', current: current }, stageTitle: 'CT scan',
      limits: 'One slice of a parallel-beam scanner turning through 360°. No scattered radiation, no detector physics beyond a little electronic noise, no helical scanning and no iterative reconstruction. The spectrum is Kramers’ law with approximate tungsten K lines; attenuation is the NIST total coefficient. CTDI values are typical, not measured. Not for clinical use.',
      about: [h('p', { text: 'Phantoms are ellipses and rectangles of real materials (attenuation from the engine’s NIST tables). Rays are traced analytically through the shapes and the detector signal is summed over a computed spectrum, so beam hardening, photon starvation and partial-volume averaging are real, not painted on. The image is made by filtered back-projection written for this program.' }),
        h('p', { text: 'What a fan beam changes: a clinical scanner uses a fan of rays from a point source. Each view then mixes directions, so the ramp filter needs a weighting for the fan angle (or the data are re-sorted into parallel rays first); opposite views interleave rather than repeat, which a quarter-detector offset uses to double the sampling; magnification makes the focal-spot size matter; and the bow-tie works along the fan angle. Hardening, starvation, rings, truncation and noise behave as they do here.' }),
        h('p', { text: 'Soft-tissue substitutes are water scaled in density, which misses the lower atomic number of real fat; coherent scattering counts as absorption. Your own images are analysed by the same functions that measure the simulated ones: CT numbers are taken as stored in the file (after the rescale slope and intercept), and pixel size is read from the file or entered by you.' })] });
  }
  function build(root) {
    const st = V.st, wb = V.wb;
    BL.calmL2.setup(wb, { fold: { open: ['Phantom', 'Acquisition'] } });      // what is scanned stands open; Display and Measure fold
    root.appendChild(wb.root);
    // the status line is not a live region (it changes every frame of a reconstruction); the frame says the end once
    V.status = h('span', { id: 'ct-status', class: 'ct-line' }); V.tech = h('span', { class: 'ct-tech' }); V.probe = h('span', { id: 'ct-probe', class: 'ct-line', hidden: true });
    wb.status(h('span', null, V.status, V.probe, V.tech));
    V.bScan = U.button({ id: 'ct-scan', label: 'Scan', icon: 'scan', kind: 'primary', onClick: () => { V.st.seed = (V.st.seed | 0) + 1; save(); V.sino = null; startScan(); } });
    V.cStep = U.button({ id: 'ct-stepmode', label: 'Step through', icon: 'layers', kind: 'quiet', size: 'small', pressed: !!st.stepmode, title: 'Stop after the scan and add one projection at a time', onClick: () => set({ stepmode: !V.st.stepmode }, 'rec') });
    V.bNext = U.button({ id: 'ct-next', label: 'Next projection', icon: 'step', kind: 'quiet', size: 'small', onClick: () => { V.once = true; kick(); } });
    V.bPlay = U.button({ id: 'ct-play', label: 'Play', icon: 'play', kind: 'quiet', size: 'small', onClick: () => { V.play = !V.play; playIcon(); kick(); } });
    V.cSrc = U.seg({ id: 'ct-src', ariaLabel: 'Image shown', size: 'small', items: [['sim', 'Simulated'], ['own', 'My phantom']], value: V.src, onChange: v => { V.src = v === 'own' && OWN.img ? 'own' : 'sim'; if (v === 'own' && !OWN.img) { BL.toast('Load a phantom image in the My phantom tab first.'); V.cSrc.value = 'sim'; } fitWorld(); renderTab(); measure(); } });
    V.bNext.setAttribute('data-short', 'Next');
    for (const b of [V.bScan, V.bNext, V.bPlay, V.cStep, V.cSrc]) wb.toolbar.appendChild(b);
    // the pictures: the image, its sinogram, and the two 3D views (their hosts are filled after the first frame)
    V.cTool = U.seg({ id: 'ct-tool', ariaLabel: 'Tool on the image', size: 'small', items: [['roi', 'Region'], ['wl', 'Window'], ['profile', 'Profile']], value: st.tool, onChange: t => { set({ tool: t }, 'view'); if (V.st.tab === 'setup' && wide()) showTopic(); } });
    V.pI = U.imagePane({ id: 'ct-image', title: 'Image', label: 'Reconstructed CT image', unit: 'cm', valueUnit: 'HU', minW: 400, tools: [V.cTool], W: st.ww, L: st.wl, format: v => fmt.fix(v, 0),
      keys: 'The arrow keys move the region or the profile line; with the Window tool, right widens the window and up gives a higher level. Plus and minus zoom; 0 shows the whole image.',
      onPointer: onPointer, onKey: onKey, describe: S => { drawMarks(S); return sayImage(); } });
    V.wlS = h('span'); V.pS = U.imagePane({ id: 'ct-sinogram', title: 'Sinogram', label: 'Sinogram', wl: V.wlS, minW: 400, map: 'gray', describe: saySino });
    // each 3D view has its host and its own row of tools in one element, so nothing of the pane around it is touched
    V.glV = h('div', { class: 'ct-gl-host' }); V.glR = h('div', { class: 'ct-gl-host' });
    V.glVt = h('div', { class: 'ct-gl-tools', role: 'group', 'aria-label': 'Volume tools' }); V.glRt = h('div', { class: 'ct-gl-tools', role: 'group', 'aria-label': 'Room tools' });
    V.chartBox = h('div', { class: 'ct-chart', id: 'ct-chart' });
    // the chart of the open topic first: two-up it stands beside the image, and four-up over the volume; the page opens on the image
    V.panes = wb.panes([{ id: 'chart', title: 'Chart', el: V.chartBox, min: 400 }, V.pI, V.pS,
      { id: 'volume', title: 'Volume', short: '3D', el: h('div', { class: 'ct-gl', id: 'ct-3d-stage' }, V.glV, V.glVt), min: 400, caption: 'The phantom as the model defines it, not the scan. Drag to turn it.', onShow: () => { if (V && V.vol3d) V.vol3d.seen(); } },
      { id: 'room', title: 'Room', el: h('div', { class: 'ct-gl', id: 'ct-room-stage' }, V.glR, V.glRt), min: 400, caption: 'Generic CT scanner, schematic. Sizes are typical. Drag to turn it.', onShow: () => { if (V && V.room3d) V.room3d.seen(); } }], { layouts: ['single', 'two', 'four'], layout: 'two' });
    V.pI.short = 'Image'; V.pS.short = 'Sino';
    // the primary action before the switch of the panes: on a phone the row is wider than the screen, and it opens on the two
    for (const b of [V.bPlay, V.bNext, V.bScan]) wb.toolbar.insertBefore(b, wb.toolbar.firstChild);
    V.pI.image.canvas.addEventListener('wheel', ev => { if (!ev.ctrlKey && !ev.metaKey) return; ev.preventDefault(); const p = pointAt(ev); zoomTo(V.zoom.k * (ev.deltaY < 0 ? 1.25 : 0.8), p[0], p[1]); }, { passive: false });
    for (const b of [U.button({ id: 'ct-zoom-out', icon: 'zoom-out', kind: 'quiet', size: 'small', ariaLabel: 'Zoom out (or -)', onClick: () => zoomTo(V.zoom.k * 0.8) }),
      U.button({ id: 'ct-zoom-in', icon: 'zoom-in', kind: 'quiet', size: 'small', ariaLabel: 'Zoom in on the region (Ctrl and the wheel, or +)', onClick: () => zoomTo(V.zoom.k * 1.25) }),
      U.button({ id: 'ct-fit', icon: 'fit', kind: 'quiet', size: 'small', ariaLabel: 'Show the whole image (or 0)', onClick: () => zoomTo(1) }),
      U.button({ id: 'ct-export', icon: 'download', kind: 'quiet', size: 'small', ariaLabel: 'Save the image as a PNG', onClick: savePng })]) wb.toolbar.appendChild(b);
    BL.calmL2.tidy(wb, 'ct', { ids: ['ct-export'] });
    V.t = { mean: U.tile({ id: 'ct-tile-mean', label: 'Region mean', unit: 'HU', help: 'The mean CT number inside the circle placed with the region tool.' }), sd: U.tile({ id: 'ct-tile-sd', label: 'Standard deviation', unit: 'HU', help: 'Image noise: the standard deviation of the CT numbers in a uniform region.' }),
      area: U.tile({ id: 'ct-tile-area', label: 'Region area', unit: 'cm²' }), ctdi: U.tile({ id: 'ct-tile-ctdi', label: 'CTDIvol (typical)', unit: 'mGy' }) };
    wb.strip.set([V.t.mean, V.t.sd, V.t.area, V.t.ctdi], { lead: V.t.mean });
    V.rs = h('div'); V.rv = h('div'); V.r3 = h('div'); for (const r of [V.rs, V.rv, V.r3]) wb.rail.appendChild(r);
    V.noteBox = h('div', { class: 'span-all' });
    V.profBox = h('div');
    V.panel = h('div', { class: 'ct-topic', id: 'ct-analysis', tabindex: '0' });
    V.tabs = U.tabs({ id: 'ct-tab', label: 'Topics', items: [['setup', 'Scanner'], ['quality', 'Image quality'], ['cal', 'Calibration'], ['dose', 'Dose'], ['own', 'My phantom']], value: st.tab, panel: V.panel, onChange: t => { V.st.tab = t; save(); renderTab(); showTopic(); } });
    wb.topics(V.tabs);
    wb.panels.appendChild(V.noteBox);
    wb.panels.appendChild(V.panel);
    // the line profile: on the stage where the topic has no chart of its own there, else here, while the Profile tool is chosen
    V.profPanel = U.panel('Line profile', V.profBox, { id: 'ct-profile-panel', span: 'all', help: 'CT numbers along a horizontal line through the image at the height set under Measure. Use the Profile tool, or drag on the image.' });
    wb.panels.appendChild(V.profPanel);
    V.charts.prof = new BL.Chart(V.profBox, { aspect: 0.36, maxH: 240, minH: 150 });
    V.charts.main = new BL.Chart(V.chartBox, { screen: true, fill: true, aspect: 0.62, minH: 160, maxH: 760 });
    wb.trace({ chart: V.charts.main });
    V.vol3d = null; V.room3d = null;
    buildViewRail(); buildScanRail(); renderTop(); renderTab(); fitWorld(); measure();
    if (wide()) showTopic(); else V.panes.show(PANE.image);      // one picture at a time (a phone): the image comes first
  }
  // the two 3D views, once the frame has been drawn: their panes, their notes under the stage and the volume's controls in the dock
  function mount3d() {
    try { V.vol3d = vol3dMount(V.wb); } catch (e) { console.error(e); V.vol3d = null; }
    try { V.room3d = room3dMount(V.wb); } catch (e) { console.error(e); V.room3d = null; }
    for (const M of [V.vol3d, V.room3d]) if (M) M.el.hidden = V.st.tab !== 'setup';
  }
  // the pictures of the stage, by their place in the list given to wb.panes
  const PANE = { chart: 0, image: 1, sino: 2, volume: 3, room: 4 };
  const wide = () => V.panes.layout() !== 'single' && V.wb.stage.clientWidth >= 800;      // two pictures side by side
  // the chart on the stage shows the line profile where the open topic has no curve of its own
  const profOnStage = () => V.st.tab === 'own' || (V.st.tab === 'setup' && V.st.tool === 'profile');
  // the pictures the open topic needs: its curve beside the image, or the image beside its sinogram (or its noise map)
  function showTopic() { V.panes.show(V.st.tab === 'own' || (V.st.tab === 'setup' && V.st.tool !== 'profile') ? PANE.image : PANE.chart); }
  const playIcon = () => { V.bPlay.setLabel(V.play ? 'Pause' : 'Play', V.play ? 'pause' : 'play'); };
  function savePng() {      // the image at its own matrix and in the present window, without the marks
    const img = curImg(); if (!img) { BL.toast('There is no image to save yet.'); return; }
    try {
      const n = img.n, b = document.createElement('canvas'); b.width = b.height = n;
      const c = b.getContext('2d'), id = c.createImageData(n, n), lo = V.st.wl - V.st.ww / 2, k = 255 / Math.max(1, V.st.ww);
      for (let i = 0, o = 0; i < n * n; i++, o += 4) { const g = (img.hu[i] - lo) * k; id.data[o] = id.data[o + 1] = id.data[o + 2] = g; id.data[o + 3] = 255; }
      c.putImageData(id, 0, 0);
      const a = document.createElement('a'); a.href = b.toDataURL('image/png'); a.download = 'ct-image.png'; a.click();
    } catch (e) { BL.toast('The image could not be saved here.'); }
  }
  function syncView() {
    const st = V.st, c = V.cv; if (!c) return;
    c.ww.value = st.ww; c.wl.value = st.wl; c.rx.value = st.rx; c.ry.value = st.ry; c.rr.value = st.rr; c.py.value = st.py; c.tool.value = st.tool;
    V.pI.image.canvas.style.touchAction = st.tool === 'wl' ? 'none' : 'pan-y';
    c.win.value = Object.keys(WIN).find(k => WIN[k][0] === st.ww && WIN[k][1] === st.wl) || '';
  }
  function buildViewRail() {
    const st = V.st, c = V.cv = {}, Sv = (patch) => set(patch, 'view');
    c.win = U.seg({ id: 'ct-win', label: 'Window preset', size: 'small', items: [['lung', 'Lung'], ['soft', 'Soft tissue'], ['bone', 'Bone'], ['brain', 'Brain'], ['narrow', 'Narrow']], value: Object.keys(WIN).find(k => WIN[k][0] === st.ww && WIN[k][1] === st.wl) || '', onChange: k => Sv({ ww: WIN[k][0], wl: WIN[k][1] }) });
    c.ww = U.number({ id: 'ct-ww', label: 'Window width', value: st.ww, min: 10, max: 6000, step: 50, unit: 'HU', onChange: v => Sv({ ww: v }) });
    c.wl = U.number({ id: 'ct-wl', label: 'Window level', value: st.wl, min: -1000, max: 4000, step: 10, unit: 'HU', onChange: v => Sv({ wl: v }) });
    c.tool = V.cTool; c.tool.value = st.tool;
    c.rx = U.number({ id: 'ct-roi-x', label: 'Region centre x', value: st.rx, min: -25, max: 25, step: 0.5, unit: 'cm', onChange: v => Sv({ rx: v }) });
    c.ry = U.number({ id: 'ct-roi-y', label: 'Region centre y', value: st.ry, min: -25, max: 25, step: 0.5, unit: 'cm', onChange: v => Sv({ ry: v }) });
    c.rr = U.number({ id: 'ct-roi-r', label: 'Region radius', value: st.rr, min: 0.1, max: 15, step: 0.1, unit: 'cm', onChange: v => Sv({ rr: v }) });
    c.py = U.number({ id: 'ct-prof-y', label: 'Profile height, y', value: st.py, min: -25, max: 25, step: 0.5, unit: 'cm', onChange: v => Sv({ py: v }) });
    c.lab = U.toggle({ id: 'ct-labels', label: 'Show the regions on the image', value: st.labels, check: true, onChange: v => Sv({ labels: v }) });
    BL.clear(V.rv);
    V.rv.appendChild(U.group('Display', [c.win, c.ww, c.wl, h('p', { class: 'ui-hint', text: 'Drag on the image with the Window tool (or hold Shift while dragging): right widens the window, down gives a higher level. On the keyboard, right widens it and the up arrow gives a higher level.' })], { id: 'ct-g-display' }));
    V.rv.appendChild(U.group('Measure', [c.rx, c.ry, c.rr, c.py, c.lab, h('p', { class: 'ui-hint', text: 'Click or drag on the image to place the region or the profile line. With the image focused, the arrow keys move it (Shift for 1 cm).' })], { id: 'ct-g-measure' }));
  }
  function buildScanRail() {
    const st = V.st, A = v => set(v, 'acq'), R = v => set(v, 'rec'), sp = spectrum(st.kvp, st.filt), d = st.sfov / st.ndet, pm = PH[st.phantom] || PH.water;
    const hasMetal = st.phantom === 'pelvis' || st.phantom === 'head', canMove = st.phantom === 'ball' || st.phantom === 'thorax', used = {};
    for (const s of phantom(st.phantom, st).shapes) used[s.m] = 1;
    const N0 = PHI_REF * sp.sum / spectrum(120, 8).sum * (d * 10) * st.slice * st.mas / st.nproj, fovs = [10, 15, 20, 25, 30, 40, 50].filter(v => v < st.sfov), fov = Math.min(st.fov || st.sfov, st.sfov);
    const sel = (id, label, items, value, on, numeric) => U.select({ id: id, label: label, items: items, value: value, numeric: numeric !== false, onChange: on });
    BL.clear(V.rs);
    V.rs.appendChild(U.group('Phantom', [sel('ct-phantom', 'Phantom', Object.keys(PH).map(k => [k, PH[k].name]), st.phantom, v => A({ phantom: v, metal: 'none', motion: 0, cx: 0, cy: 0 }), false),
      hasMetal ? U.seg({ id: 'ct-metal-kind', label: st.phantom === 'head' ? 'Fillings (copper)' : 'Hip prostheses (iron)', items: [['none', 'None'], ['one', 'One'], ['two', st.phantom === 'head' ? 'Three' : 'Two']], value: st.metal, onChange: v => A({ metal: v }) }) : null,
      canMove ? U.seg({ id: 'ct-motion-rate', label: 'Motion, cycles per rotation', items: [[0, 'Still'], [0.5, '½'], [1, '1'], [2, '2']], value: st.motion, onChange: v => A({ motion: +v }) }) : null,
      h('p', { class: 'ui-hint', text: pm.name + '. Materials: ' + Object.keys(used).map(k => MDEF[k].name + (MDEF[k].note ? ' (' + MDEF[k].note + ')' : '')).join('; ') + '.' })], { id: 'ct-g-phantom' }));
    V.rs.appendChild(U.group('Acquisition', [U.seg({ id: 'ct-kvp', label: 'Tube potential (kV)', items: [[80, '80'], [100, '100'], [120, '120'], [140, '140']], value: st.kvp, onChange: v => A({ kvp: +v }) }),
      sel('ct-mas', 'Tube current × time (mAs)', [10, 25, 50, 100, 200, 400, 800].map(v => [v, v + ' mAs']), st.mas, v => A({ mas: v })),
      sel('ct-slice', 'Slice thickness', [1, 2.5, 5, 10].map(v => [v, v + ' mm']), st.slice, v => A({ slice: v })),
      sel('ct-ndet', 'Detector elements', [128, 256, 512, 768].map(v => [v, String(v)]), st.ndet, v => A({ ndet: v })),
      sel('ct-nproj', 'Projections per rotation', [45, 90, 180, 360, 720, 1440].map(v => [v, String(v)]), st.nproj, v => A({ nproj: v })),
      sel('ct-sfov', 'Scan field of view', [25, 30, 40, 50].map(v => [v, v + ' cm']), st.sfov, v => A({ sfov: v, fov: 0, cx: 0, cy: 0 })),
      sel('ct-filt', 'Filtration', [4, 8, 12].map(v => [v, v + ' mm Al']), st.filt, v => A({ filt: v })),
      U.toggle({ id: 'ct-bowtie', label: 'Bow-tie filter', value: st.bowtie, onChange: v => A({ bowtie: v }) }), U.toggle({ id: 'ct-noise-on', label: 'Quantum noise', value: st.noise, onChange: v => A({ noise: v }) }),
      U.toggle({ id: 'ct-ring-on', label: 'One element reads 5% high', value: st.ring, onChange: v => A({ ring: v }) }),
      h('p', { class: 'ui-hint', text: 'Detector pitch ' + fmt.fix(d * 10, 2) + ' mm; mean photon energy ' + fmt.fix(sp.meanE, 1) + ' keV; half-value layer ' + fmt.fix(sp.hvl, 1) + ' mm Al; about ' + fmt.sig(N0, 2) + ' photons per reading in air (typical order of magnitude).' })], { id: 'ct-g-acq' }));
    V.rs.appendChild(U.group('Reconstruction', [U.seg({ id: 'ct-kernel', label: 'Kernel', items: Object.keys(KERNELS).map(k => [k, KERNELS[k].name]), value: st.kernel, onChange: v => R({ kernel: v }) }),
      sel('ct-fov', 'Field of view', [[0, 'Whole scan field']].concat(fovs.map(v => [v, v + ' cm'])), st.fov && st.fov < st.sfov ? st.fov : 0, v => R({ fov: v })),
      sel('ct-n', 'Matrix', [128, 256, 384, 512].map(v => [v, v + ' × ' + v]), st.n, v => R({ n: v })),
      U.number({ id: 'ct-cx', label: 'Centre x', value: st.cx, min: -20, max: 20, step: 0.5, unit: 'cm', onChange: v => R({ cx: v }) }), U.number({ id: 'ct-cy', label: 'Centre y', value: st.cy, min: -20, max: 20, step: 0.5, unit: 'cm', onChange: v => R({ cy: v }) }),
      U.toggle({ id: 'ct-bhc', label: 'Water beam-hardening correction', value: st.bhc, onChange: v => R({ bhc: v }) }), U.toggle({ id: 'ct-mar', label: 'Metal artefact reduction', value: st.mar, onChange: v => R({ mar: v }) }),
      h('p', { class: 'ui-hint', text: 'Pixel ' + fmt.fix(fov / st.n * 10, 2) + ' mm; detector Nyquist limit ' + fmt.fix(1 / (2 * d), 1) + ' lp/cm. ' + (KERNELS[st.kernel] || KERNELS.shepp).name + ': ' + (KERNELS[st.kernel] || KERNELS.shepp).note + '. With the water correction off the scale is set by a 20 cm water path. The metal artefact reduction replaces readings behind anything above ' + METAL_HU + ' HU.' })], { id: 'ct-g-rec', collapsible: true, open: true }));
  }
  function renderAll() { buildViewRail(); buildScanRail(); renderTop(); renderTab(); syncView(); measure(); showImage(); if (V.vol3d) V.vol3d.update(); }
  function renderTop() {
    const st = V.st, p = PRESETS.find(x => x.id === st.preset) || PRESETS[0];
    BL.clear(V.noteBox);
    V.noteBox.appendChild(U.callout('note', h('p', { text: p.note[1] }), { title: p.note[0], id: 'ct-note' }));
    V.cStep.setPressed(!!st.stepmode);
    V.bNext.hidden = V.bPlay.hidden = !st.stepmode;
    // one main button: Scan, or Next projection while the trainee steps through
    for (const [b, on] of [[V.bNext, !!st.stepmode], [V.bScan, !st.stepmode]]) { b.classList.toggle('primary', on); b.classList.toggle('quiet', !on); }
    V.tech.textContent = st.kvp + ' kV · ' + st.mas + ' mAs · ' + st.slice + ' mm · ' + (KERNELS[st.kernel] || KERNELS.shepp).name;
    if (V.wb.chips) V.wb.chips.setCurrent(st.preset);
    V.t.ctdi.update({ value: ctdi(st.kvp, st.filt, st.mas, st.body, st.pitch), sub: (st.body === 'head' ? '16 cm head' : '32 cm body') + ', pitch ' + fmt.fix(st.pitch, 2) });
  }
  function fitWorld() {
    const own = V.src === 'own' && OWN.img, img = curImg(), key = img ? [img.cx, img.cy, img.fov].join() : '';
    if (key && key !== V.zoom.of) V.zoom = { k: 1, x: 0, y: 0, of: key };
    V.pI.setTitle(own ? 'My phantom' : 'Image'); V.pS.setTitle(own ? 'Noise map' : 'Sinogram');
    showImage(); showSino();
  }

  // ---------- the scan pipeline, a few milliseconds per frame ----------
  // A browser gives no frames to a hidden tab, so a scan rests while the page is hidden and goes on when it is seen again.
  function kick() { if (V && !V.raf) V.raf = requestAnimationFrame(tick); }
  // the run line: the projections are the first half of a new scan, the back-projection the second
  function busy(f, label, o) { V.on = true; V.wb.busy(true, Object.assign({ label: label, value: 100 * f, max: 100 }, o)); }
  function startScan() {
    const st = V.st, key = sinoKey(st), fresh = !V.sino || V.key !== key;
    V.job = { stage: fresh ? 'project' : 'noise', pj: fresh ? projector(acqOf(st)) : null, rj: null, key: key, from: fresh ? 0.5 : 0 };
    V.play = false; V.once = false; playIcon(); V.noisePts = null; V.mtf = null; V.series = null; showProbe(null);
    if (fresh) { V.sino = null; V.img = null; V.sv = null; showImage(); measure(); }
    busy(0, fresh ? 'Scan' : 'Reconstruction');
    kick();
  }
  function tick() {
    if (!V) return;
    V.raf = 0;
    const j = V.job, st = V.st, t0 = performance.now(), BUD = 8, rest = still();
    // the pictures follow about 15 times a second, or less often where drawing them is slow, so that most of the time goes to the scan
    if (V.drew) V.every = Math.max(60, Math.min(600, 5 * (t0 - V.shown)));
    const show = V.drew = t0 - V.shown > V.every;
    if (show) V.shown = t0;
    let more = false;
    if (j && j.stage === 'project') {
      do { j.pj.step(1); } while (!j.pj.done && performance.now() - t0 < BUD);
      V.status.textContent = 'Acquiring: projection ' + j.pj.view + ' of ' + j.pj.nproj;
      busy(j.from * j.pj.view / j.pj.nproj, 'Scan');
      if ((show && !rest) || j.pj.done) drawSino(j.pj.T, j.pj.ndet, j.pj.nproj, j.pj.view, true, -1);
      if (j.pj.done) { V.sino = j.pj.result(); V.key = j.key; j.stage = 'recon0'; }
      more = true;
    } else if (j && (j.stage === 'noise' || j.stage === 'recon0')) {
      if (j.stage === 'noise') applyNoise(V.sino, acqOf(st));
      j.rj = reconstructor(V.sino, recOf(st)); j.stage = 'recon';
      drawSino(V.sino.p, V.sino.ndet, V.sino.nproj, V.sino.nproj, false, -1);
      more = true;
    } else if (j && j.stage === 'recon') {
      const rj = j.rj, stepping = st.stepmode && rj.stage === 'main';
      if (stepping && !V.play && !V.once) {      // held until the trainee adds a projection: nothing runs, so the frame says Ready
        V.on = false; V.wb.busy(false, { done: false });
        V.status.textContent = 'Step through: ' + rj.view + ' of ' + rj.nproj + ' projections back-projected. Press Next projection or Play.';
        if (!rj.view) { V.img = rj.image(); drawNow(); BL.calmL2.say(V.status.textContent); }
        V.first = false;
        return;
      }
      if (stepping && !(V.play && rest)) { rj.step(1); V.once = false; } else do { rj.step(1); } while (!rj.done && performance.now() - t0 < BUD);
      V.status.textContent = rj.stage === 'find' ? 'Looking for metal: ' + rj.view + ' of ' + rj.nproj : 'Reconstructing: ' + rj.view + ' of ' + rj.nproj + ' projections';
      if (!stepping || V.play) busy(j.from + (1 - j.from) * rj.view / rj.nproj, 'Reconstruction', stepping ? { stop: true } : null);
      if (rj.done) { V.img = rj.image(); V.job = null; V.play = false; playIcon(); finish(); }
      else { if (((show && !rest) || (stepping && !V.play)) && rj.stage === 'main') { V.img = rj.image(); drawNow(); if (stepping) drawSino(V.sino.p, V.sino.ndet, V.sino.nproj, V.sino.nproj, false, rj.view - 1); } more = !stepping || V.play; if (stepping && !V.play) V.status.textContent = 'Step through: ' + rj.view + ' of ' + rj.nproj + ' projections back-projected.'; }
    } else if (V.series) {
      more = seriesStep();
    }
    if (more) kick();
  }
  function drawNow() { if (!V) return; const im = V.img; if (V.src !== 'own' && im && V.zoom.of !== [im.cx, im.cy, im.fov].join()) fitWorld(); else showImage(); }
  function finish() {
    const s = V.sino, b = t => h('b', { text: t }), first = V.first;
    V.first = false;
    BL.clear(V.status);
    for (const x of [b(String(s.nproj)), ' projections × ', b(String(s.ndet)), ' elements, ', b(V.img.n + ' × ' + V.img.n), ' image' + (s.starved > 0.001 ? ' · ' + fmt.pct(s.starved, 1) + ' of readings starved of photons' : '') + (V.img.mar ? (V.img.metal ? ' · metal replaced in the sinogram' : ' · no metal found') : '')]) V.status.appendChild(typeof x === 'string' ? document.createTextNode(x) : x);
    drawSino(s.p, s.ndet, s.nproj, s.nproj, false, -1);
    fitWorld(); measure(); renderTab();
    // said once, by the frame. The scan that opens the lab is not the trainee's own run: it does not take the focus to the read-outs
    // and is not kept as the last run
    const roi = V.roi || {}, say = 'Scan done: ' + V.status.textContent + '. Region mean ' + hu0(roi.mean) + ' HU, standard deviation ' + (isFinite(roi.sd) ? fmt.fix(roi.sd, 1) : '–') + ' HU.';
    if (!first && V.on) V.wb.busy(false, { done: true, say: say }); else { V.wb.busy(false, { done: false }); BL.calmL2.say(say); }
    V.on = false;
    if (V.after === 'noise') { V.after = null; startSeries(); }
  }
  // sinogram: the line integrals of the rows measured so far, as an image of values (a transmission is turned into its logarithm once)
  function drawSino(a, ndet, nproj, rows, isT, mark) {
    const N = ndet * nproj, to = rows * ndet;
    if (!V.sv || V.sv.length !== N || V.svOf !== a) { V.sv = new Float32Array(N); V.svN = 0; V.svOf = a; }
    const v = V.sv;
    if (isT) for (let i = V.svN; i < to; i++) v[i] = -Math.log(a[i] > 1e-12 ? a[i] : 1e-12); else v.set(a.length > N ? a.subarray(0, N) : a);
    V.svN = to;
    let mx = 1e-6; for (let i = 0; i < to; i += 7) if (v[i] > mx) mx = v[i];
    V.smeta = { ndet: ndet, nproj: nproj, rows: rows, mark: mark, max: Math.min(mx, 12) };
    showSino();
  }
  function showSino() {
    if (!V || !V.pS) return;
    const m = V.smeta, own = V.src === 'own' && OWN.img;
    BL.clear(V.wlS);
    if (own) {
      if (!OWN.noise) OWN.noise = noiseMap(OWN.img);
      const n = OWN.img.n, dx = OWN.img.dx;
      V.wlS.appendChild(document.createTextNode('Standard deviation in 5 × 5 pixels'));
      V.pS.set({ image: { v: OWN.noise, nx: n, ny: n, dx: dx, dy: dx, stamp: ++V.stamp }, plot: null, map: 'hot', unit: 'cm', valueUnit: 'HU', min: 0, max: 40, roi: null, format: v => fmt.fix(v, 0) });
      return;
    }
    const nd = m ? m.ndet : V.st.ndet, np = m ? m.nproj : V.st.nproj;
    V.wlS.appendChild(h('b', { text: np + ' × ' + nd })); V.wlS.appendChild(document.createTextNode('  line integral, −ln(I/I₀)'));
    V.pS.set({ image: { v: V.sv || new Float32Array(nd * np), nx: nd, ny: np, dx: 1, dy: 1, x0: 0.5, y0: 0.5, stamp: ++V.stamp }, map: 'gray', min: 0, max: m ? m.max : 1, valueUnit: '', format: v => fmt.fix(v, 1),
      plot: { x: { label: 'Detector element', ticks: [[0, '0'], [0.5, String(nd / 2)], [1, String(nd)]] }, y: { label: 'Gantry angle', ticks: [[0, '0°'], [0.5, '180°'], [1, '360°']] } },
      roi: m && m.mark >= 0 ? [{ x: nd / 2, y: m.mark + 0.5, w: nd, h: Math.max(1, np / 200) }] : null });
  }
  function saySino() {
    const m = V && V.smeta;
    if (V && V.src === 'own' && OWN.img) return 'Noise map of your image: the standard deviation of the CT numbers in 5 by 5 pixels, from 0 to 40 HU.';
    if (!m) return 'Sinogram. No projections yet.';
    return 'Sinogram: detector element across, gantry angle down from 0 to 360 degrees; ' + m.rows + ' of ' + m.nproj + ' projections of ' + m.ndet + ' elements. Bright is a large line integral, up to ' + fmt.fix(m.max, 1) + '.' + (m.mark >= 0 ? ' Projection ' + (m.mark + 1) + ' is marked.' : '');
  }

  // ---------- the image ----------
  // The pane draws an image of values with its rows running down the screen, so the page's y (up) is given to it with its sign turned.
  // Zooming shows a smaller square of whole pixels, so an enlarged image is still the image and not a blur of it.
  function windowOf(img) {
    const n = img.n, m = Math.max(16, Math.min(n, Math.round(n / V.zoom.k))), dx = img.dx, lim = a => Math.max(0, Math.min(n - m, a));
    const i0 = lim(Math.round((V.zoom.x - img.cx) / dx + n / 2 - m / 2)), j0 = lim(Math.round(n / 2 - (V.zoom.y - img.cy) / dx - m / 2));
    let v = img.hu;
    if (m < n) { v = new Float32Array(m * m); for (let j = 0; j < m; j++) v.set(img.hu.subarray((j0 + j) * n + i0, (j0 + j) * n + i0 + m), j * m); }
    return { v: v, nx: m, ny: m, dx: dx, dy: dx, x0: img.cx + (i0 + 0.5 - n / 2) * dx, y0: -(img.cy + (n / 2 - 0.5 - j0) * dx) };
  }
  function showImage() {
    if (!V || !V.pI) return;
    const st = V.st, img = curImg();
    let im;
    if (img) im = V.win = windowOf(img);
    else { const r = recOf(st), n = 64; V.win = null; im = { v: V.blank || (V.blank = new Float32Array(n * n).fill(-1e4)), nx: n, ny: n, dx: r.fov / n, dy: r.fov / n, x0: r.cx - r.fov / 2 + r.fov / n / 2, y0: -r.cy - r.fov / 2 + r.fov / n / 2 }; }
    im.stamp = ++V.stamp;
    const w = im.nx * im.dx, roi = st.tool === 'profile' ? { x: im.x0 - im.dx / 2 + w / 2, y: -st.py, w: w, h: im.dx * 0.3 } : { x: st.rx, y: -st.ry, r: st.rr };
    V.pI.set({ image: im, W: st.ww, L: st.wl, roi: [roi] });
  }
  function zoomTo(k, x, y) {
    if (!curImg()) return;
    k = Math.max(1, Math.min(8, k)); if (k < 1.05) k = 1;
    V.zoom = { k: k, x: x === undefined ? V.st.rx : x, y: y === undefined ? (V.st.tool === 'profile' ? V.st.py : V.st.ry) : y, of: V.zoom.of };
    showImage();
  }
  // a mark moved out of an enlarged image brings the image with it
  function follow() {
    const w = V.win, st = V.st; if (!w || V.zoom.k === 1) return;
    const x = st.tool === 'profile' ? V.zoom.x : st.rx, y = st.tool === 'profile' ? st.py : st.ry, L = w.nx * w.dx, x0 = w.x0 - w.dx / 2, y1 = -(w.y0 - w.dy / 2);
    if (st.tool === 'profile' ? y > y1 || y < y1 - L : x < x0 || x > x0 + L || y > y1 || y < y1 - L) { V.zoom.x = x; V.zoom.y = y; }
  }
  // the numbered inserts (Image quality and Calibration) and the regions of your own table, over the image
  function drawMarks(S) {
    if (!V || !V.win || !V.st.labels) return;
    const st = V.st, own = V.src === 'own' && OWN.img, ph = V.sino && V.sino.phantom, w = V.win;
    const list = own ? OWN.rois.map(q => [q.x, q.y, q.r, q.r]) : ph && ph.inserts && (st.tab === 'quality' || st.tab === 'cal') ? ph.inserts.map(q => [q.x, q.y, 0.6 * q.r, q.r]) : [];
    if (!list.length) return;
    let a0, a1; try { a0 = S.toScreen(w.x0 - w.dx / 2, w.y0 - w.dy / 2); a1 = S.toScreen(w.x0 + (w.nx - 0.5) * w.dx, w.y0 + (w.ny - 0.5) * w.dy); } catch (e) { return; }      // no size yet
    const per = (a1[0] - a0[0]) / (w.nx * w.dx);      // screen pixels a centimetre
    const put = (tag, a, t) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in a) e.setAttribute(k, a[k]); if (t) e.textContent = t; S.over.appendChild(e); };
    list.forEach((q, i) => {
      const p = S.toScreen(q[0], -q[1]);
      if (p[0] < a0[0] || p[0] > a1[0] || p[1] < a0[1] || p[1] > a1[1]) return;
      put('circle', { class: 'ct-mark', cx: p[0].toFixed(1), cy: p[1].toFixed(1), r: Math.max(2, q[2] * per).toFixed(1) });
      put('text', { class: 'ct-mark-n', x: p[0].toFixed(1), y: Math.max(a0[1] + U.px(12), p[1] - q[3] * per - 4).toFixed(1), 'text-anchor': 'middle' }, String(i + 1));
    });
  }
  function sayImage() {
    const st = V && V.st, img = V && curImg(); if (!st) return '';
    if (!img) return V.job ? 'Reconstructed CT image. Scanning: no image yet.' : 'Reconstructed CT image. No image yet.';
    const own = V.src === 'own' && OWN.img, r = V.roi || {};
    return (own ? 'Your phantom image, ' : (PH[st.phantom] || PH.water).name + ', ') + img.n + ' by ' + img.n + ' pixels, shown from ' + hu0(st.wl - st.ww / 2) + ' to ' + hu0(st.wl + st.ww / 2) + ' HU' + (V.zoom.k > 1 ? ', zoomed in ' + fmt.fix(V.zoom.k, 1) + ' times' : '') + '. '
      + (st.tool === 'profile' ? 'Profile line at y ' + sgn(st.py, 1) + ' cm.' : 'Region of ' + fmt.fix(st.rr, 1) + ' cm radius at x ' + sgn(st.rx, 1) + ', y ' + sgn(st.ry, 1) + ' cm' + (isFinite(r.mean) ? ': mean ' + hu0(r.mean) + ' HU.' : '.'));
  }
  // where a pointer event is on the image, in the page's own centimetres (y up)
  function pointAt(ev) { const S = V.pI.image, b = S.host.getBoundingClientRect(), p = S.toWorld(ev.clientX - b.left, ev.clientY - b.top); return [p[0], -p[1]]; }
  function placeAt(p) {
    const st = V.st;
    if (st.tool === 'profile') st.py = +p[1].toFixed(2); else { st.rx = +p[0].toFixed(2); st.ry = +p[1].toFixed(2); }
    syncView(); measure(); showImage();
  }
  let drag = null;
  function onPointer(kind, q, ev) {
    if (!V) return false;
    const st = V.st, img = curImg(), p = [q[0], -q[1]];
    if (kind === 'down') {
      if (!img) return false;
      if (st.tool === 'wl' || ev.shiftKey) { drag = { x: ev.clientX, y: ev.clientY, ww: st.ww, wl: st.wl, wl_mode: true }; return true; }
      // a finger may be scrolling the page: its tap places the mark when it lifts
      if (ev.pointerType === 'touch') { drag = { tap: true, x: ev.clientX, y: ev.clientY, p: p }; return true; }
      drag = { tool: true }; placeAt(p); return true;
    }
    if (kind === 'move' && drag) {
      if (drag.wl_mode) { const k = Math.max(1, drag.ww / 200); st.ww = Math.max(10, Math.round(drag.ww + (ev.clientX - drag.x) * k * 2)); st.wl = Math.round(drag.wl + (ev.clientY - drag.y) * k * 2); syncView(); showImage(); if (V.vol3d) V.vol3d.update(); return true; }
      if (!drag.tap) placeAt(p);
      return true;
    }
    if (kind === 'up' && drag) {
      const d = drag; drag = null;
      if (d.tap) { if (ev.type !== 'pointerup' || Math.hypot(ev.clientX - d.x, ev.clientY - d.y) > 10) return true; placeAt(d.p); }
      save(); measure(); renderTab(); return true;
    }
    if (kind === 'leave') { showProbe(null); return false; }
    if (kind === 'hover' && img) { const s = hu(img, p[0], p[1], 0); showProbe(isFinite(s.mean) ? 'x ' + sgn(p[0], 1) + ' cm, y ' + sgn(p[1], 1) + ' cm: ' + hu0(s.mean) + ' HU' : null); }
    return false;
  }
  // the reading under the pointer stands in the status line while the pointer is on the image and nothing runs
  function showProbe(t) { const on = !!t && !V.job; V.probe.textContent = on ? t : ''; V.probe.hidden = !on; V.status.hidden = on; }
  function onKey(ev) {
    if (!V || ev.ctrlKey || ev.metaKey || ev.altKey) return false;
    if (ev.key === '+' || ev.key === '=') { zoomTo(V.zoom.k * 1.25); return true; }
    if (ev.key === '-') { zoomTo(V.zoom.k * 0.8); return true; }
    if (ev.key === '0') { zoomTo(1); return true; }
    const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[ev.key]; if (!k) return false;
    const st = V.st, stp = ev.shiftKey ? 1 : 0.2;
    if (st.tool === 'wl') { const q = (ev.shiftKey ? 5 : 1) * Math.max(1, Math.round(st.ww / 50)); st.ww = Math.max(10, st.ww + k[0] * q); st.wl += k[1] * q; if (V.vol3d) V.vol3d.update(); }
    else if (st.tool === 'roi') { st.rx = +(st.rx + k[0] * stp).toFixed(2); st.ry = +(st.ry + k[1] * stp).toFixed(2); } else st.py = +(st.py + k[1] * stp).toFixed(2);
    save(); syncView(); follow(); measure(); showImage(); return true;
  }

  // ---------- region of interest and profile ----------
  // what the region sits on, in the model's own words: the last shape painted over its centre (the phantom at rest)
  function whereIs(st) {
    const at = Math.hypot(st.rx, st.ry) < 0.05 ? 'at the centre' : 'at x ' + sgn(st.rx, 1) + ', y ' + sgn(st.ry, 1) + ' cm';
    if (V.src === 'own' && OWN.img) return at.charAt(0).toUpperCase() + at.slice(1);
    let m = 'air';
    for (const q of phantom(st.phantom, st).shapes) { const r = (q.rot || 0) * Math.PI / 180, x = st.rx - q.x, y = st.ry - q.y, u = (x * Math.cos(r) + y * Math.sin(r)) / q.a, w = (y * Math.cos(r) - x * Math.sin(r)) / q.b; if (q.t === 0 ? u * u + w * w <= 1 : Math.abs(u) <= 1 && Math.abs(w) <= 1) m = q.m; }
    return MDEF[m].name + ', ' + at;
  }
  function measure() {
    if (!V || !V.t) return;
    const st = V.st, img = curImg();
    const s = img ? hu(img, st.rx, st.ry, st.rr) : { mean: NaN, sd: NaN, n: 0 };
    V.roi = s;
    V.t.mean.update({ value: isFinite(s.mean) ? hu0(s.mean) : null, sub: whereIs(st) }); V.t.sd.update({ value: isFinite(s.sd) ? fmt.fix(s.sd, 1) : null, sub: s.n ? fmt.int(s.n) + ' pixels' : 'in the region' }); V.t.area.update({ value: img ? fmt.sig(s.n * img.dx * img.dx, 3) : null, sub: 'circle, radius ' + fmt.fix(st.rr, 1) + ' cm' });
    profiles();
  }
  // the line profile, where it is in sight: on the stage, and in its panel while the Profile tool is chosen and the stage shows a topic's curve
  function profiles() {
    const st = V.st, on = profOnStage(), below = st.tool === 'profile' && !on;
    V.profPanel.hidden = !below;
    if (on) V.charts.main.set(profileOf('--ss1'));
    if (below) V.charts.prof.set(profileOf('--s1'));
  }
  function profileOf(color) {
    const st = V.st, img = curImg(), y = st.tool === 'profile' ? st.py : st.ry, pts = img ? profile(img, y) : [], lo = st.wl - st.ww / 2, hi = st.wl + st.ww / 2;
    return { x: { label: 'Position across the image (cm)', name: 'x', unit: 'cm' }, y: { label: 'CT number (HU)', unit: 'HU', min: Math.min(lo, -50), max: hi },
      series: [{ name: 'Profile at y = ' + sgn(y, 1) + ' cm', color: color, pts: pts.map(p => [p[0], Math.max(lo, Math.min(hi, p[1]))]) }], legendAlways: true, label: 'CT number along a horizontal line', empty: 'Scan to see a profile.' };
  }

  // ---------- the tabs ----------
  function renderTab() {
    if (!V) return;
    const st = V.st, box = V.panel;
    for (const k of Object.keys(V.charts)) if (k !== 'prof' && k !== 'main') { V.charts[k].destroy(); delete V.charts[k]; }
    V.tabs.value = st.tab;
    BL.clear(box);
    V.cSrc.hidden = !(OWN.img || st.tab === 'own');      // the choice of image is there once there are two to choose from
    ({ setup: tabSetup, quality: tabQuality, cal: tabCal, dose: tabDose, own: tabOwn }[st.tab] || tabSetup)(box);
    profiles();
    // the set-up's own note leads the Scanner topic and follows the topic the set-up opens on; elsewhere it is not about what is shown
    const p = PRESETS.find(x => x.id === st.preset) || PRESETS[0], scan = st.tab === 'setup', own = (p.set.tab || 'setup') === st.tab;
    V.noteBox.hidden = !scan && !own;
    for (const M of [V.vol3d, V.room3d]) if (M) M.el.hidden = !scan;      // the words and the lists of the two 3D views: under Scanner, so that a topic's page is its own
    V.wb.panels.insertBefore(V.noteBox, scan ? V.panel : V.profPanel);
    showImage();
  }
  const chart = (key, box, opts) => (V.charts[key] = new BL.Chart(box, opts || { aspect: 0.6, maxH: 300, minH: 190 }));
  // one part of the open topic: a panel of its own; o.span 'all' gives it the whole width
  const sub = (title, kids, o) => U.panel(title, kids, Object.assign({ id: 'ct-p-' + U.safeId(title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)) }, o));
  const WIDE = { span: 'all' };
  // detail that is there on request: a table of a chart's values, the words about a view
  // (opened, it stays open when the topic is drawn again)
  const fold = (title, kids, id) => { const d = U.group(title, kids, { id: id, collapsible: true, open: !!V.folds[id] }), me = V; d.addEventListener('toggle', () => { me.folds[id] = d.open; }); return d; };
  const note = t => h('p', { class: 'small dim', text: t });

  function tabSetup(box) {
    const st = V.st, sp = spectrum(st.kvp, st.filt);
    box.appendChild(sub('Spectrum before and after 30 cm of water', [RO([['Mean photon energy', fmt.fix(sp.meanE, 1), 'keV'], ['Half-value layer', fmt.fix(sp.hvl, 1), 'mm Al'], ['K lines, share of photons', fmt.fix(100 * sp.kshare, 1), '%']]), h('div', { class: 'row' }, U.button({ id: 'ct-spec-show', label: 'Show the spectrum on the stage', icon: 'chart', kind: 'quiet', size: 'small', onClick: () => { if (V.st.tool === 'profile') set({ tool: 'roi' }, 'view'); V.panes.show(PANE.chart); } })), note('Kramers’ law with approximate tungsten K lines near 59 and 67 keV, after the aluminium filter. A thinner slice or a finer detector collects fewer photons per reading, so more noise. The scanner controls are under Set up.')], WIDE));
    const mu = matTable(sp.E), W = MIDX.water * sp.E.length, bins = (L) => { const o = []; let mx = 0; const v = []; for (let i = 0; i < sp.NB; i++) { v.push(sp.n[i] * Math.exp(-mu[W + i] * L) / sp.binW); } for (let i = sp.NB; i < sp.keV.length; i++) { const b = Math.min(sp.NB - 1, Math.floor((sp.keV[i] - 10) / sp.binW)); v[b] += sp.n[i] * Math.exp(-mu[W + i] * L) / sp.binW; } for (const x of v) if (x > mx) mx = x; for (let i = 0; i < sp.NB; i++) o.push([10 + (i + 0.5) * sp.binW, v[i] / mx]); return o; };
    if (!profOnStage()) V.charts.main.set({ x: { label: 'Photon energy (keV)', name: 'energy', unit: 'keV', min: 0, max: 140 }, y: { label: 'Photons per keV, each scaled to its peak', min: 0 },
      series: [{ name: 'Leaving the filter', color: '--ss1', type: 'step', pts: bins(0) }, { name: 'Behind 30 cm of water', color: '--ss4', type: 'step', dash: [5, 3], pts: bins(30) }], legendAlways: true, label: 'X-ray spectrum before and after 30 cm of water' });
  }

  function startSeries() {
    if (!V.sino || !V.img || V.job) return;
    const st = V.st, dx = V.img.dx, n = 96;
    V.series = { list: [25, 50, 100, 200, 400, 800], i: 0, out: [], rec: { n: n, fov: n * dx, cx: st.rx, cy: st.ry, kernel: st.kernel, bhc: st.bhc, mar: false }, r: Math.min(st.rr, 0.42 * n * dx) };
    const by = BL.$('ct-noise-run'); V.hadNoise = !!by && document.activeElement === by;
    V.status.textContent = 'Measuring noise against mAs…';
    V.wb.busy(true, { label: 'Noise measurement', value: 0, max: V.series.list.length, by: by || undefined });
    kick();
  }
  function seriesStep() {
    const q = V.series, st = V.st;
    if (q.i < q.list.length) {
      const mas = q.list[q.i++];
      V.wb.busy(true, { value: q.i, max: q.list.length });
      applyNoise(V.sino, { mas: mas, noise: true, seed: 100 + q.i });
      q.out.push([mas, hu(reconstruct(V.sino, q.rec), st.rx, st.ry, q.r).sd]);
      return true;
    }
    applyNoise(V.sino, acqOf(st));                           // put the scan back as it was
    V.noisePts = q.out; V.series = null;
    V.status.textContent = 'Noise measured at ' + q.out.length + ' settings.';
    V.wb.busy(false, { done: false }); BL.calmL2.say(V.status.textContent);      // its result stands in the topic, not in the strip
    renderTab();
    if (V.hadNoise) { const b = BL.$('ct-noise-run'); if (b) b.focus(); }
    return false;
  }
  function tabQuality(box) {
    const st = V.st, img = V.img, ph = V.sino && V.sino.phantom;
    // one of the two curves stands on the stage: the MTF where the phantom has a wire, else the noise
    const wired = !!(ph && ph.wire && V.sino && !V.job), nb = wired ? h('div') : null, pts = V.noisePts, outs = h('div'), c1 = wired ? '--s1' : '--ss1', c2 = wired ? '--s2' : '--ss4';
    box.appendChild(sub('Noise against mAs', [h('div', { class: 'row' }, U.button({ id: 'ct-noise-run', label: 'Measure in the region of interest', icon: 'chart', onClick: startSeries })), nb, outs,
      note('The same projections are given fresh quantum noise at six mAs settings and the region of interest is reconstructed each time. Put the region in something uniform. Photon statistics predict a slope of −0.5 on these logarithmic axes.')]));
    const series = [];
    if (pts) {
      const lf = line(pts.map(p => [Math.log(p[0]), Math.log(p[1])])), ref = pts[pts.length - 1];
      series.push({ name: 'Measured', color: c1, pts: pts, width: 2.4, markers: true });
      series.push({ name: '1 / √mAs through the last point', color: c2, dash: [5, 3], pts: pts.map(p => [p[0], ref[1] * Math.sqrt(ref[0] / p[0])]) });
      outs.appendChild(RO([['Fitted slope', fmt.fix(lf.b, 2), '', 'photon statistics: −0.50'], ['SD at ' + pts[0][0] + ' mAs', fmt.fix(pts[0][1], 1), 'HU'], ['SD at ' + ref[0] + ' mAs', fmt.fix(ref[1], 1), 'HU']]));
    }
    (wired ? chart('noise', nb) : V.charts.main).set({ x: { label: 'Tube current × time (mAs)', name: 'mAs', unit: 'mAs', log: true, min: 20, max: 1000 }, y: { label: 'Standard deviation (HU)', unit: 'HU', log: true, decades: 2 }, series: series, legendAlways: true, label: 'Noise against mAs', empty: wired ? 'Press Measure to fill this in.' : 'Press “Measure in the region of interest” under the pictures.' });
    const mb = wired ? null : h('div', { class: 'stack' }), mo = h('div'), wn = h('div'), wc = sub('Wire response and MTF', [mb, mo, wn]);
    box.appendChild(wc);
    if (wired) {
      if (!V.mtf) V.mtf = wire(V.sino, recOf(st), ph.wire.x, ph.wire.y, ph.wire.dia);
      const m = V.mtf;
      V.charts.main.set({ x: { label: 'Spatial frequency (lp/cm)', name: 'frequency', unit: 'lp/cm', min: 0, max: Math.min(20, 1.6 * m.nyq) }, y: { label: 'MTF', min: 0, max: 1.6 }, series: [{ name: 'MTF from the wire', color: '--ss1', pts: m.mtf }],
        marks: [{ x: m.nyq, label: 'detector Nyquist' }, { x: m.f50, label: '50%' }, { x: m.f10, label: '10%' }], label: 'Modulation transfer function from the wire' });
      mo.appendChild(RO([['MTF 50%', fmt.fix(m.f50, 1), 'lp/cm'], ['MTF 10%', fmt.fix(m.f10, 1), 'lp/cm'], ['Line spread, FWHM', fmt.fix(m.fwhm, 2), 'mm'], ['Peak above water', hu0(m.peak), 'HU']]));
      wn.appendChild(note('A 2.6 cm patch around the 0.3 mm wire is reconstructed on 0.2 mm pixels with the current kernel; the rows are summed into a line spread function and its Fourier transform, corrected for the size of the wire, is the MTF. Noise lifts the tail: use a high mAs or switch the noise off.'));
    } else {
      mb.appendChild(h('p', { class: 'small muted', text: V.job ? 'Scanning…' : 'This needs the wire in the resolution phantom.' }));
      if (!V.job) mb.appendChild(U.button({ id: 'ct-mtf-load', label: 'Load the resolution phantom', onClick: () => usePreset('resolution') }));
    }
    const rows = [];
    if (img && ph && ph.inserts && !V.job) ph.inserts.forEach((q, i) => { const s = hu(img, q.x, q.y, 0.6 * q.r), e = expectedHU(q.m, st.kvp, st.filt, 20); rows.push([(i + 1) + '  ' + q.name, fmt.fix(red(q.m), 3), hu0(e), hu0(s.mean), isFinite(s.sd) ? fmt.fix(s.sd, 1) : '–', hu0(s.mean - e)]); });
    box.appendChild(sub('CT numbers of the inserts', [rows.length ? mkTable(['Region', 'Rel. electron density', 'Nominal HU', 'Measured HU', 'SD (HU)', 'Difference (HU)'], rows, 'ct-inserts') : h('p', { class: 'small muted', text: 'Scan a phantom to fill this in.' }),
      note('Nominal: a thin sample of the material behind 20 cm of water in this beam, as a water-corrected scanner reads it. The measured value also depends on where the insert sits and how big the phantom is, because the beam that reaches it has been hardened differently. Relative electron densities are typical values for these stand-in materials.')], WIDE));
  }

  function tabCal(box) {
    const st = V.st, img = V.img, ph = V.sino && V.sino.phantom, isEd = !!(ph && ph.ed && img && !V.job);
    const outs = h('div'), saved = BL.store.get('ctcal', null);
    let fit = null, rows = [], pts = [];
    if (isEd) {
      ph.inserts.forEach((q, i) => { const s = hu(img, q.x, q.y, 0.6 * q.r); pts.push([s.mean, red(q.m)]); rows.push([(i + 1) + '  ' + q.name, fmt.fix(red(q.m), 3), hu0(s.mean), isFinite(s.sd) ? fmt.fix(s.sd, 1) : '–']); });
      fit = fitCurve(pts);
    }
    V.fit = fit;
    box.appendChild(sub('CT number to relative electron density', [
      isEd ? null : h('div', { class: 'row' }, h('p', { class: 'small muted grow', text: V.job ? 'Scanning…' : 'The curve is built from a scan of the electron-density phantom.' }), V.job ? null : U.button({ id: 'ct-cal-scan', label: 'Scan the electron-density phantom', onClick: () => { const kv = V.st.kvp; usePreset('edphantom', true); V.st.kvp = kv; V.st.tab = 'cal'; save(); renderAll(); startScan(); } })),
      outs, rows.length ? fold('The ' + rows.length + ' inserts', [mkTable(['Insert', 'Rel. electron density (typical)', 'Measured HU', 'SD (HU)'], rows, 'ct-cal-table')], 'ct-cal-rows') : null,
      h('div', { class: 'row' }, U.button({ id: 'ct-cal-save', label: 'Save for the planning system', disabled: !fit, onClick: () => {
        if (!V.fit) return;
        BL.store.set('ctcal', { points: V.fit.points.map(p => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10000) / 10000]), kvp: V.st.kvp, when: new Date().toISOString(), measured: pts.map(p => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10000) / 10000]) });
        BL.toast('Calibration curve saved: ' + V.st.kvp + ' kV'); renderTab();
      } }), h('span', { class: 'small muted', id: 'ct-cal-saved', text: saved && saved.points ? 'Saved: ' + saved.kvp + ' kV, ' + saved.points.length + ' points, ' + localDay(saved.when) + (saved.source ? ' (' + saved.source + ')' : '') + '.' : 'Nothing saved yet.' })),
      fold('How the curve is made', [note('The usual two-segment line: one straight line fitted through air, the lungs and the soft tissues, another through the bone-like inserts, joined where they cross. The curve belongs to one tube potential and one scanner; a planning system needs one for every tube potential in clinical use.')], 'ct-cal-how')]));
    const series = [];
    if (fit) {
      series.push({ name: 'Inserts, measured at ' + st.kvp + ' kV', color: '--ss1', pts: pts.slice().sort((a, b) => a[0] - b[0]), width: 1.2, markers: true });
      series.push({ name: 'Two-segment fit', color: '--ss4', dash: [6, 3], pts: fit.points, width: 2.4 });
      outs.appendChild(RO([['Lower slope', fmt.fix(1000 * fit.lower.b, 3), 'per 1000 HU'], ['Bone slope', fmt.fix(1000 * fit.upper.b, 3), 'per 1000 HU'], ['Segments join at', hu0(fit.knee), 'HU'], ['Largest misfit', fmt.fix(fit.resid, 3)]]));
    }
    V.charts.main.set({ x: { label: 'CT number (HU)', name: 'CT number', unit: 'HU', min: -1100 }, y: { label: 'Relative electron density', min: 0 }, series: series, legendAlways: true, label: 'Relative electron density against CT number', empty: 'Scan the electron-density phantom to fill this in.' });
    const b2 = h('div'), cols = ['--s1', '--s2', '--s3', '--s4'], KV = [80, 100, 120, 140];
    box.appendChild(sub('How the bone end moves with tube potential', [b2,
      fold('The values, and why they move', [mkTable(['Tube potential', 'Cortical bone (HU)', 'Trabecular bone-like (HU)', 'Lung, inhale (HU)'], KV.map(kv => [kv + ' kV', hu0(expectedHU('bone', kv, st.filt, 20)), hu0(expectedHU('trab', kv, st.filt, 20)), hu0(expectedHU('lungin', kv, st.filt, 20))]), 'ct-kv-table'),
        note('Nominal CT numbers from the spectrum model (thin samples behind 20 cm of water). Calcium and phosphorus absorb by the photoelectric effect, which falls steeply with energy, so bone reads much higher at 80 kV than at 140 kV. Lung and soft tissue attenuate almost entirely by Compton scattering, like water, and stay put.')], 'ct-kv-rows')]));
    chart('kv', b2, { aspect: 0.45, maxH: 180, minH: 160 }).set({ x: { label: 'CT number (HU)', name: 'CT number', unit: 'HU', min: -1100 }, y: { label: 'Relative electron density', min: 0 },
      series: KV.map((kv, i) => ({ name: kv + ' kV', color: cols[i], dash: i % 2 ? [5, 3] : null, pts: predictedCurve(kv, st.filt).points })), legendAlways: true, label: 'Calibration curves at four tube potentials' });
    const T = { bone: 'Cortical bone', dense: 'Dense bone-like', trab: 'Trabecular bone-like', lungin: 'Lung, inhale', lungex: 'Lung, exhale' };
    const curve = predictedCurve(st.sbCal, st.filt).points, huT = expectedHU(st.sbT, st.sbScan, st.filt, 20) + st.sbOff, L = Math.min(20, st.sbL);
    const tru = red(st.sbT) * L + (20 - L), est = redOf(curve, huT) * L + redOf(curve, st.sbOff) * (20 - L), err = est - tru, S = v => set(v, 'view');
    let doseLine = 'Megavoltage photon dose changes by a few per cent for each centimetre of water-equivalent depth (typical), so every centimetre of error here is a dose error of that size beyond the path.';
    try { const bm = BL.beams && BL.beams.get('x6'); if (bm && bm.tpr) { const r = bm.tpr(tru, 10) / bm.tpr(est, 10) - 1; doseLine = 'For the 6 MV beam model, a point just beyond this path gets ' + fmt.fix(Math.abs(100 * r), 1) + '% ' + (r < 0 ? 'less' : 'more') + ' dose than the plan says (ratio of tissue-phantom ratios at the true and the computed depth, 10 × 10 cm² field).'; } } catch (e) { /* the beam models are optional here */ }
    box.appendChild(sub('What an error in the curve does', [h('div', { class: 'ct-two' },
      U.select({ id: 'ct-sb-t', label: '20 cm of water containing', items: Object.keys(T).map(k => [k, T[k]]), value: st.sbT, onChange: v => S({ sbT: v }) }),
      U.number({ id: 'ct-sb-l', label: 'Thickness of it', value: st.sbL, min: 0, max: 20, step: 0.5, unit: 'cm', onChange: v => S({ sbL: v }) }), U.number({ id: 'ct-sb-off', label: 'Offset of all CT numbers', value: st.sbOff, min: -200, max: 200, step: 5, unit: 'HU', onChange: v => S({ sbOff: v }) }),
      U.seg({ id: 'ct-sb-scan', label: 'Patient scanned at (kV)', items: KV.map(k => [k, String(k)]), value: st.sbScan, onChange: v => S({ sbScan: +v }) }), U.seg({ id: 'ct-sb-cal', label: 'Curve made at (kV)', items: KV.map(k => [k, String(k)]), value: st.sbCal, onChange: v => S({ sbCal: +v }) })),
      h('div', { id: 'ct-sb-out' }, RO([['CT number of the tissue', hu0(huT), 'HU'], ['Density the curve gives', fmt.fix(redOf(curve, huT), 3)], ['True density', fmt.fix(red(st.sbT), 3)], ['True radiological path', fmt.fix(tru, 2), 'cm'], ['Path the plan uses', fmt.fix(est, 2), 'cm'], ['Error', (Math.abs(err) < 0.005 ? '' : err > 0 ? '+' : '−') + fmt.fix(Math.abs(err) * 10, 1), 'mm']])),
      U.callout(Math.abs(err) > 0.2 ? 'warn' : 'note', h('p', { text: 'The plan uses a radiological path that is ' + fmt.fix(Math.abs(100 * err / tru), 1) + '% too ' + (err >= 0 ? 'long' : 'short') + '. ' + doseLine })),
      fold('How it is worked out', [note('Radiological path = sum of thickness × relative electron density. Nominal CT numbers and the two-segment curves from the spectrum model are used here, so the answer is immediate. Try bone scanned at 80 kV with a 120 kV curve, then lung: only tissues with a higher atomic number than water are sensitive to the tube potential.')], 'ct-sb-how')], WIDE));
  }

  function tabDose(box) {
    const st = V.st, c = ctdi(st.kvp, st.filt, st.mas, st.body, st.pitch), s = V.roi && isFinite(V.roi.sd) && V.img && st.noise && V.src !== 'own' ? V.roi.sd : NaN, S = v => set(v, 'view'), KV = [80, 100, 120, 140];
    box.appendChild(sub('Dose indices (typical values)', [h('div', { class: 'ct-two' }, U.seg({ id: 'ct-body', label: 'Phantom for CTDI', items: [['head', 'Head, 16 cm'], ['body', 'Body, 32 cm']], value: st.body, onChange: v => S({ body: v }) }), U.number({ id: 'ct-len', label: 'Scan length', value: st.len, min: 1, max: 200, step: 1, unit: 'cm', onChange: v => S({ len: v }) }), U.number({ id: 'ct-pitch', label: 'Pitch (helical)', value: st.pitch, min: 0.5, max: 2, step: 0.05, unit: '', onChange: v => S({ pitch: v }) })),
      RO([['CTDIvol', fmt.sig(c, 3), 'mGy', 'pitch ' + fmt.fix(st.pitch, 2)], ['DLP', fmt.sig(c * st.len, 3), 'mGy·cm'], ['Noise in your region', isFinite(s) ? fmt.fix(s, 1) : '–', 'HU'], ['Air kerma per mAs against 120 kV', fmt.fix(spectrum(st.kvp, st.filt).kerma / spectrum(120, 8).kerma, 2)]]),
      mkTable(['Tube potential', 'CTDIvol at ' + st.mas + ' mAs (mGy)', 'Relative'], KV.map(kv => [kv + ' kV', fmt.sig(ctdi(kv, st.filt, st.mas, st.body, st.pitch), 3), fmt.fix(ctdi(kv, st.filt, 100, st.body, st.pitch) / ctdi(120, st.filt, 100, st.body, st.pitch), 2)]), 'ct-ctdi-table'),
      note('Typical and approximate: ' + CTDI100.head + ' mGy per 100 mAs in the 16 cm head phantom and ' + CTDI100.body + ' mGy per 100 mAs in the 32 cm body phantom at 120 kV, pitch 1: this is the anchor of the dose scale, typical of a modern multi-slice scanner and not any product’s value. The X-ray imaging lab’s CT dosimetry tab is scaled to the same two numbers. mAs is per rotation; CTDIvol = CTDIw ÷ pitch, so the pitch above divides the value (pitch 1.5 gives two thirds). The values scale in proportion to mAs, and with tube potential and filtration as this model’s air kerma per mAs does. Real scanners differ, some by a factor of two: use the value the scanner reports and check it against a measurement. DLP = CTDIvol × scan length.')]));
    const pts = [];
    if (isFinite(s)) for (const m of [10, 25, 50, 100, 200, 400, 800]) pts.push([ctdi(st.kvp, st.filt, m, st.body, st.pitch), s * Math.sqrt(st.mas / m)]);
    box.appendChild(sub('The trade: noise against dose', [note('Anchored to the standard deviation in your region of interest in the current image, and continued as one over the square root of the dose. Halving the noise costs four times the dose; a thinner slice, or a sharper kernel, costs noise too. For a diagnostic examination the question is whether the noise hides the lowest-contrast thing you must see; for a planning CT, CT numbers that are right and an outline that is complete matter more than low noise.')]));
    V.charts.main.set({ x: { label: 'CTDIvol (mGy)', name: 'CTDIvol', unit: 'mGy', min: 0 }, y: { label: 'Standard deviation (HU)', unit: 'HU', min: 0 }, series: [{ name: 'Noise, 1 / √dose', color: '--ss1', pts: pts }], marks: isFinite(s) ? [{ x: c, label: st.mas + ' mAs' }] : [], label: 'Noise against dose', empty: 'Scan with quantum noise on and put the region of interest in something uniform.' });
  }

  // ---------- my phantom ----------
  function loadOwnSlices(list, keep) {
    OWN.slices = list; OWN.idx = Math.min(OWN.idx, list.length - 1); setOwnSlice(OWN.idx);
    if (keep !== undefined && list.length) try { BL.importer.remember('ct', list[OWN.idx], keep); } catch (e) { /* storage is optional */ }
  }
  function setOwnSlice(i) {
    OWN.idx = i; const s = OWN.slices[i];
    OWN.img = s ? ownImage(s, OWN.px) : null; OWN.noise = null; OWN.last = {};
    if (OWN.img && !OWN.rois.length) { const a = autoCentre(OWN.img); if (a) OWN.centre = a; }
    if (OWN.img) { const a = autoCentre(OWN.img); OWN.centre = a; }
  }
  function clearOwn() { OWN.slices = []; OWN.img = null; OWN.noise = null; OWN.rois = []; OWN.idx = 0; OWN.last = {}; OWN.sample = null; OWN.centre = null; try { BL.importer.forget('ct'); } catch (e) { /* none kept */ } if (V) { V.src = 'sim'; if (V.cSrc) V.cSrc.value = 'sim'; fitWorld(); measure(); } }
  function tabOwn(box) {
    const imp = BL.importer, img = OWN.img, st = V.st;
    box.appendChild(h('div', { class: 'span-all' }, U.callout('note', h('p', { text: 'Load images of a CT phantom (a single DICOM slice, or several slices one after another; TIFF and PNG also work), then measure them with the same tools as the simulated scan. Use phantom or QA images only. A sample phantom is built in for trying the tools.' }), { title: 'Your own CT phantom' })));
    const drop = h('div', { class: 'ct-own-drop', id: 'ct-own-drop' });
    imp.dropZone(drop, { accept: ['image'], multiple: true, hint: 'Drop phantom images here, or press Enter to choose files', onData: r => {
      if (r.privacy && r.privacy.identifiers) BL.toast(imp.IDENTIFIER_NOTICE);
      OWN.sample = null; OWN.px = 0; const list = OWN.slices.concat([r]); OWN.idx = list.length - 1; loadOwnSlices(list); V.src = 'own'; V.cSrc.value = 'own'; fitWorld(); renderTab(); measure();
    } });
    const keep = U.toggle({ id: 'ct-own-keep', label: 'Keep the current slice on this device', value: OWN.keep, check: true, onChange: v => { OWN.keep = v; if (OWN.slices.length) try { imp.remember('ct', OWN.slices[OWN.idx], v); } catch (e) { /* ok */ } } });
    box.appendChild(sub('1. Load', [drop, h('div', { class: 'row' }, U.button({ id: 'ct-own-sample', label: 'Load a sample phantom', icon: 'flask', onClick: () => { const s = samplePhantom(); OWN.sample = s.truth; OWN.px = 0; loadOwnSlices([s]); V.src = 'own'; V.cSrc.value = 'own'; fitWorld(); renderTab(); measure(); } }),
      imp.clearButton('ct', () => { clearOwn(); renderTab(); }), keep), imp.privacyNote(),
      OWN.slices.length > 1 ? U.stepper({ id: 'ct-own-slice', label: 'Slice (in the order loaded)', value: OWN.idx + 1, min: 1, max: OWN.slices.length, step: 1, onChange: v => { setOwnSlice(v - 1); fitWorld(); renderTab(); measure(); } }) : null,
      img ? h('p', { class: 'small', id: 'ct-own-info', text: OWN.slices[OWN.idx].name + ': ' + img.n + ' × ' + img.n + ' pixels, ' + fmt.fix(img.dx * 10, 3) + ' mm' + (img.fromFile ? ' (from the file)' : ' (entered)') + (img.cropped ? '; cropped to a square about the centre' : '') + '.' + (OWN.sample ? ' Synthetic: its true values are known.' : '') }) : h('p', { class: 'small muted', text: OWN.slices.length ? 'This file has no pixel size: enter it below.' : 'No image loaded.' }),
      OWN.slices.length && (OWN.slices[OWN.idx].spacing === null || OWN.px > 0) ? U.number({ id: 'ct-own-px', label: 'Pixel size (the file gives none, or override)', value: OWN.px || 1, min: 0.05, max: 5, step: 0.05, unit: 'mm', onChange: v => { OWN.px = v; setOwnSlice(OWN.idx); fitWorld(); renderTab(); measure(); } }) : null]));
    if (!img) return;
    // 2. regions
    const cen = OWN.centre || { cx: 0, cy: 0, R: 10 }, last = OWN.last;
    const tbl = h('div', { id: 'ct-own-rois' });
    const redrawRois = () => { BL.clear(tbl); tbl.appendChild(roiTable()); };
    function roiTable() {
      const rows = OWN.rois.map((q, i) => { const s = hu(img, q.x, q.y, q.r); q.mean = s.mean; q.sd = s.sd; return [h('span', { text: (i + 1) + '  ' + q.label }), sgn(q.x, 1) + ', ' + sgn(q.y, 1) + ', r ' + fmt.fix(q.r, 1), hu0(s.mean), isFinite(s.sd) ? fmt.fix(s.sd, 1) : '–',
        U.number({ id: 'ct-own-red-' + i, value: q.red === undefined ? null : q.red, empty: true, min: 0, max: 5, step: 0.01, decimals: 3, width: '84px', ariaLabel: 'Nominal relative electron density of region ' + (i + 1), onChange: v => { q.red = v; renderTab(); } }),
        U.button({ id: 'ct-own-del-' + i, icon: 'close', kind: 'quiet', size: 'small', ariaLabel: 'Remove region ' + (i + 1), onClick: () => { OWN.rois.splice(i, 1); renderTab(); showImage(); } })]; });
      return U.table({ id: 'ct-own-roi-table', columns: [{ label: 'Region' }, { label: 'x, y, radius (cm)' }, { label: 'Mean (HU)', num: true }, { label: 'SD (HU)', num: true }, { label: 'Nominal rel. electron density' }, { label: '' }], rows: rows, empty: 'No regions yet. Place the region tool on an insert and press Add.' });
    }
    redrawRois();
    box.appendChild(sub('2. Regions of interest: CT numbers and noise', [h('p', { class: 'small', text: 'Place the region marker on the image (Region tool, or the numbers under Measure), then add it to the table. Enter each insert’s nominal relative electron density from the phantom’s documentation to use it for the calibration below.' }),
      h('div', { class: 'row' }, U.button({ id: 'ct-own-addroi', label: 'Add the region at the marker', icon: 'plus', kind: 'primary', onClick: () => { OWN.rois.push({ label: 'Region', x: st.rx, y: st.ry, r: st.rr }); renderTab(); showImage(); } }),
        U.button({ id: 'ct-own-clearroi', label: 'Remove all regions', kind: 'quiet', onClick: () => { OWN.rois = []; renderTab(); showImage(); } })), tbl]));
    // 3. uniformity
    const un = last.unif;
    const uOut = h('div', { id: 'ct-own-unif-out' });
    if (un) uOut.appendChild(RO([['Largest edge-to-centre difference', fmt.fix(un.maxDiff, 1), 'HU', un.maxDiff <= OWN.tol ? 'within ±' + OWN.tol + ' HU' : 'outside ±' + OWN.tol + ' HU', un.maxDiff <= OWN.tol ? 'good' : 'warn', 'ct-own-unif-tile'], ['Noise at the centre (SD)', fmt.fix(un.noise, 1), 'HU'], ['Centre mean', hu0(un.centre.mean), 'HU'], ['Edge means', un.per.map(p => hu0(p.mean)).join(', '), 'HU']]));
    box.appendChild(sub('3. Uniformity and noise (water phantom)', [h('div', { class: 'ct-two' },
      U.number({ id: 'ct-own-R', label: 'Phantom radius (found from the image)', value: +cen.R.toFixed(2), min: 1, max: 30, step: 0.1, unit: 'cm', onChange: v => { OWN.centre = Object.assign({}, cen, { R: v }); } }),
      U.number({ id: 'ct-own-rr', label: 'Region radius', value: OWN.rr, min: 0.2, max: 5, step: 0.1, unit: 'cm', onChange: v => { OWN.rr = v; } }),
      U.number({ id: 'ct-own-tol', label: 'Tolerance on the difference (typical ±5 HU for water; use your own protocol)', value: OWN.tol, min: 0.5, max: 50, step: 0.5, unit: 'HU', onChange: v => { OWN.tol = v; renderTab(); } })),
      h('div', { class: 'row' }, U.button({ id: 'ct-own-unif', label: 'Measure uniformity', kind: 'primary', icon: 'target', onClick: () => { const c = OWN.centre || cen; OWN.last.unif = uniformity(img, { cx: c.cx, cy: c.cy, R: c.R, rr: OWN.rr, inset: OWN.inset }); renderTab(); } })), uOut,
      note('One region at the centre and four at 12, 3, 6 and 9 o’clock, one centimetre in from the edge of the phantom. Uniformity is the largest difference between an edge region and the centre; noise is the standard deviation in the centre region. The tolerance shown is a typical figure for water, not a requirement: use the value in your own protocol or the manufacturer’s acceptance test. Assumes a uniform water-equivalent phantom and that the phantom is centred in the image.')]));
    // 4. MTF
    const mt = last.mtf, mOut = h('div', { id: 'ct-own-mtf-out' }), mCh = h('div');
    if (mt) mOut.appendChild(RO([['MTF 50%', fmt.fix(mt.f50, 2), 'lp/cm', '', '', 'ct-own-mtf50'], ['MTF 10%', fmt.fix(mt.f10, 2), 'lp/cm'], ['Image Nyquist limit', fmt.fix(mt.nyq, 1), 'lp/cm', 'set by the pixel size']]));
    else if (last.mtfFail) mOut.appendChild(U.callout('warn', 'The patch around the marker did not give a usable ' + OWN.kind + ' response. Put the marker on the ' + OWN.kind + ' and try a patch of 1 to 2 cm.'));
    box.appendChild(sub('4. Resolution: MTF from a wire or an edge', [h('div', { class: 'ct-two' },
      U.seg({ id: 'ct-own-kind', label: 'Object', items: [['wire', 'Wire or point'], ['edge', 'Edge']], value: OWN.kind, onChange: v => { OWN.kind = v; renderTab(); } }),
      U.number({ id: 'ct-own-half', label: 'Half-width of the patch', value: OWN.half, min: 0.3, max: 6, step: 0.1, unit: 'cm', onChange: v => { OWN.half = v; } }),
      OWN.kind === 'wire' ? U.number({ id: 'ct-own-dia', label: 'Wire diameter (0 if unknown)', value: OWN.dia, min: 0, max: 3, step: 0.05, unit: 'mm', onChange: v => { OWN.dia = v; } }) : null),
      h('div', { class: 'row' }, U.button({ id: 'ct-own-mtf', label: 'Measure MTF at the marker', kind: 'primary', icon: 'chart', onClick: () => { const r = ownMtf(img, { kind: OWN.kind, x: st.rx, y: st.ry, half: OWN.half, dia: OWN.dia }); OWN.last.mtf = r; OWN.last.mtfFail = !r; renderTab(); } })), mOut, mCh,
      note('Wire: the patch around the marker is background-subtracted, the rows and columns are summed to line spread functions, and the magnitude of their Fourier transforms, divided by the transform of the wire’s own width, is the MTF. Edge: the edge is located in every row, each pixel is placed by its distance from the fitted line (a slightly slanted edge samples more finely than the pixel), and the oversampled edge response is differentiated. The image is already sampled on its pixel grid and carries its reconstruction kernel: this is the MTF of the image you loaded, not of the detector alone. There is no universal tolerance; compare with your own acceptance value.')]));
    if (mt) chart('own-mtf', mCh).set({ x: { label: 'Spatial frequency (lp/cm)', name: 'frequency', unit: 'lp/cm', min: 0, max: mt.mtf[mt.mtf.length - 1][0] }, y: { label: 'MTF', min: 0, max: 1.2 },
      series: [{ name: 'Your image (' + mt.kind + ')', color: '--s1', pts: mt.mtf }].concat(OWN.sample ? [{ name: 'True MTF of the sample', color: '--s2', dash: [5, 3], pts: mt.mtf.map(p => [p[0], Math.exp(-2 * Math.PI * Math.PI * Math.pow(OWN.sample.sigmaMm / 10, 2) * p[0] * p[0])]) }] : []),
      marks: [{ x: mt.f50, label: '50%' }], legendAlways: true, label: 'MTF measured on your image' });
    // 5. calibration
    const rowsC = OWN.rois.map(q => ({ mean: q.mean, red: q.red })), cal = calibrate(rowsC), cb = h('div');
    box.appendChild(sub('5. CT number to electron density from your phantom', [h('div', { class: 'ct-two' },
      U.number({ id: 'ct-own-kvp', label: 'Tube potential used', value: OWN.kvp, min: 60, max: 200, step: 10, unit: 'kV', onChange: v => { OWN.kvp = v; } })),
      cal ? [RO([['Lower slope', fmt.fix(1000 * cal.fit.lower.b, 3), 'per 1000 HU'], ['Bone slope', fmt.fix(1000 * cal.fit.upper.b, 3), 'per 1000 HU'], ['Segments join at', hu0(cal.fit.knee), 'HU'], ['Largest misfit', fmt.fix(cal.fit.resid, 3), '', cal.fit.resid < 0.06 ? 'within 0.06 (typical)' : 'check the entries', cal.fit.resid < 0.06 ? 'good' : 'warn', 'ct-own-cal-misfit']]), cb] : h('p', { class: 'small muted', text: 'Add at least three regions with a nominal relative electron density to fit the curve.' }),
      h('div', { class: 'row' }, U.button({ id: 'ct-own-cal-save', label: 'Save for the planning system', disabled: !cal, onClick: () => {
        if (!cal) return;
        BL.store.set('ctcal', { points: cal.fit.points.map(p => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10000) / 10000]), kvp: OWN.kvp, when: new Date().toISOString(), measured: cal.pts.map(p => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10000) / 10000]), source: 'own phantom' });
        BL.toast('Calibration curve saved from your phantom: ' + OWN.kvp + ' kV'); renderTab();
      } })),
      note('The same two-segment fit as the simulator. The curve is saved exactly as the simulator saves it, so the planning system uses it from then on. A real calibration needs the phantom’s documented electron densities, a scan with the protocol used clinically, and one curve for each tube potential. The dashed curve is the simulator’s prediction at the same tube potential, for comparison only.')]));
    if (cal) chart('own-cal', cb).set({ x: { label: 'CT number (HU)', name: 'CT number', unit: 'HU', min: -1100 }, y: { label: 'Relative electron density', min: 0 },
      series: [{ name: 'Your regions', color: '--s1', pts: cal.pts.slice().sort((a, b) => a[0] - b[0]), width: 1.2, markers: true }, { name: 'Your two-segment fit', color: '--s2', pts: cal.fit.points, width: 2.4 }, { name: 'Simulator, ' + OWN.kvp + ' kV (120 if not 80, 100 or 140)', color: '--s3', dash: [5, 3], pts: predictedCurve([80, 100, 120, 140].indexOf(OWN.kvp) >= 0 ? OWN.kvp : 120, 8).points }], legendAlways: true, label: 'Relative electron density against CT number from your phantom' });
  }

  // ====================================================================================================================
  // The phantom as a volume, and its 3D view. A shape is the same all along the couch unless the model gives it z limits (a
  // rod that ends) or makes it the slice of a sphere; motion is left out (the phantom at rest). Each material takes the CT
  // number this scanner model predicts for it at the scan's tube potential and filtration behind 20 cm of water
  // (expectedHU), and air fills the rest. The 3D view ray-marches it: maximum intensity projection, or compositing in which
  // the window is the transfer function (below the window clear, above it opaque white).
  // ====================================================================================================================
  const VOL = { n: 112, nz: 48, len: 12 }, OUTSIDE = -3000;      // outside the phantom: below any window
  function volumeOf(o) {
    o = Object.assign({ phantom: 'water', metal: 'none', kvp: 120, filt: 8, sfov: 40, n: VOL.n, nz: VOL.nz, len: VOL.len }, o);
    const ph = phantom(o.phantom, { metal: o.metal }), n = o.n, nz = o.nz, dx = o.sfov / n, dz = o.len / nz, x0 = -o.sfov / 2, z0 = -o.len / 2;
    const huOf = {}; for (const s of ph.shapes) if (!(s.m in huOf)) huOf[s.m] = expectedHU(s.m, o.kvp, o.filt, 20);
    const AIR = expectedHU('air', o.kvp, o.filt, 20);
    const sh = ph.shapes.map(s => { const r = (s.rot || 0) * Math.PI / 180, R = Math.max(s.a, s.b); return { t: s.t, hu: huOf[s.m], x: s.x, y: s.y, a: s.a, b: s.b, c: Math.cos(r), s: Math.sin(r), z: s.z || null, sph: s.sph || null, x0: s.x - R * 1.42, x1: s.x + R * 1.42, y0: s.y - R * 1.42, y1: s.y + R * 1.42 }; });
    const inside = (q, x, y, k) => { const ox = x - q.x, oy = y - q.y, u = (ox * q.c + oy * q.s) / (q.a * k), w = (oy * q.c - ox * q.s) / (q.b * k); return q.t === 0 ? u * u + w * w <= 1 : Math.abs(u) <= 1 && Math.abs(w) <= 1; };
    // painted on a grid twice as fine and averaged in 2 x 2 blocks, so an edge voxel holds its share of each material (as a
    // scanner's partial volume does). Shapes that do not change along the couch are painted once; rods and spheres slice by slice.
    const m = 2 * n, ds = dx / 2, flat = new Float32Array(m * m).fill(OUTSIDE), top = new Int16Array(m * m).fill(-1), zdep = [];
    const span = q => [Math.max(0, Math.floor((q.x0 - x0) / ds)), Math.min(m - 1, Math.ceil((q.x1 - x0) / ds)), Math.max(0, Math.floor((q.y0 - x0) / ds)), Math.min(m - 1, Math.ceil((q.y1 - x0) / ds))];
    sh.forEach((q, i) => {
      if (q.z || q.sph) { zdep.push(i); return; }
      const b = span(q);
      for (let j = b[2]; j <= b[3]; j++) for (let ii = b[0]; ii <= b[1]; ii++) if (inside(q, x0 + (ii + 0.5) * ds, x0 + (j + 0.5) * ds, 1)) { flat[j * m + ii] = q.hu; top[j * m + ii] = i; }
    });
    const down = (src, dst, off) => { for (let j = 0; j < n; j++) for (let ii = 0; ii < n; ii++) { const a = 2 * j * m + 2 * ii; dst[off + j * n + ii] = 0.25 * (src[a] + src[a + 1] + src[a + m] + src[a + m + 1]); } };
    const flatN = new Float32Array(n * n); down(flat, flatN, 0);
    const v = new Float32Array(n * n * nz), tmp = new Float32Array(m * m);
    for (let k = 0; k < nz; k++) {
      const z = z0 + (k + 0.5) * dz, base = k * n * n, act = [];
      for (const i of zdep) { const q = sh[i]; if (q.z && (z < q.z[0] || z > q.z[1])) continue; if (q.sph) { const w = (z - q.sph[0]) / q.sph[1]; if (w * w >= 1) continue; act.push([i, Math.sqrt(1 - w * w)]); } else act.push([i, 1]); }
      if (!act.length) { v.set(flatN, base); continue; }
      tmp.set(flat);
      for (const [i, f] of act) {
        const q = sh[i], b = span(q);
        for (let j = b[2]; j <= b[3]; j++) for (let ii = b[0]; ii <= b[1]; ii++) { const c = j * m + ii; if (top[c] > i) continue; if (inside(q, x0 + (ii + 0.5) * ds, x0 + (j + 0.5) * ds, f)) tmp[c] = q.hu; }
      }
      down(tmp, v, base);
    }
    return { nx: n, ny: n, nz: nz, x0: x0, y0: x0, z0: z0, dx: dx, dy: dx, dz: dz, v: v, hu: huOf, air: AIR, phantom: ph };
  }
  // what the window does to a CT number in the 3D view: 0 below the window (clear), 1 above it (opaque, white)
  const tfOf = (hu, st) => Math.max(0, Math.min(1, (hu - (st.wl - st.ww / 2)) / Math.max(1, st.ww)));
  // the words of the 3D view's object list (pure: tests call them); c: { phantom (name), mode, wl, ww, slice (mm), sfov, len, clip, pos }
  const f1v = x => fmt.fix(x, 1);
  const vol3dText = {
    phantom: c => c.phantom + ', ' + (c.mode === 'mip' ? 'maximum intensity projection' : 'composite rendering') + ', window ' + Math.round(c.ww) + ' HU at ' + Math.round(c.wl) + ' HU',
    slice: c => 'thickness ' + f1v(c.slice) + ' mm, centred at z 0 cm (the scan position)',
    cut: c => (c.clip === 'transverse' ? 'transverse plane at z ' + f1v(c.pos) + ' cm: the part nearer the feet is cut away' : c.clip === 'coronal' ? 'coronal plane at y ' + f1v(c.pos) + ' cm: the anterior part is cut away' : c.clip === 'sagittal' ? 'sagittal plane at x ' + f1v(c.pos) + ' cm: the right of the image is cut away' : 'none: nothing is cut away'),
    box: c => 'field of view ' + f1v(c.sfov) + ' × ' + f1v(c.sfov) + ' cm, ' + f1v(c.len) + ' cm long along the couch'
  };
  // the thorax tumour: a 3 cm sphere of muscle-like tissue in the right lung (the model's own shape)
  const TUMOUR = { x: -7.5, y: 1, z: 0, r: 1.5 };
  // a 3D view: its tools stand over its lower left corner, and the list of what is in the scene (made next to the view, under the
  // view's id) stands with its note under the stage
  function furnish(v, id, bar, tools, host) { for (const t of tools) bar.appendChild(t); const d = BL.$(id + '-objects'); if (d) host.appendChild(d); }
  // a label is measured once, at its first drawing: one drawn while its pane was hidden is given its words again when it is seen
  const remeasure = list => { for (const L of list) if (L) { const t = L.el.textContent; L.set(' '); L.set(t); } };
  function vol3dMount(wb) {
    const st = V.st, S = Object.assign({ mode: 'composite', clip: 'transverse', pos: 0, slab: true }, BL.store.get('ct3d', null) || {});
    const save3 = () => BL.store.set('ct3d', S);
    const box = V.glV, ctl = h('div', { class: 'stack', id: 'ct-3d-ctl' }), foot = h('p', { class: 'small', id: 'ct-3d-foot' }), list = h('div', { id: 'ct-3d-list' });
    V.r3.appendChild(U.group('Phantom in 3D', [ctl], { id: 'ct-g-3d', collapsible: true, open: false }));
    const panel = U.panel('The phantom in 3D', [foot, fold('About this view', [h('p', { class: 'small dim', id: 'ct-3d-note', text: 'The volume is the phantom as the model defines it, at the CT numbers this scanner gives each material: it is not reconstructed from projections, so it has no noise or artefacts. Shapes run the length of the volume unless the model makes them spheres or rods that end; the scanned slice is marked in amber. The window and level under Display are the transfer function: below the window is clear, above it opaque; in between, brightness follows the window and opacity rises with its square, so the bottom of the window stays nearly clear. The air round the phantom is left out of the volume, so that a wide window does not fill the box with haze.' })], 'ct-3d-about'), list], { id: 'ct-3d', help: 'Maximum intensity projection shows the highest CT number along each ray. Compositing builds up colour and opacity front to back, so the window decides what you see through and what you see.' });
    wb.panels.appendChild(panel);
    const v = BL.gl && BL.gl.view(box, { id: 'ct-3d-view', studio: document.documentElement.dataset.desktop === 'studio', fill: true, hint: false, aspect: 0.56, minH: 160, maxH: 760, radius: 30, dprMax: 1.5, camera: { target: [0, 0, 0], dist: 78, yaw: 38, pitch: 22, fov: 36, minDist: 20, maxDist: 300 }, label: 'The CT phantom in 3D', vignette: 0.3 });
    const M = { v: v, el: panel, key: '', used: { mip: S.mode === 'mip' } };
    if (!v) box.appendChild(BL.gl ? BL.gl.note('This browser does not offer WebGL 2, so there is no 3D view; the image is the scan.', { id: 'ct-3d-nogl' }) : h('p', { text: '3D view not available.' }));
    else { access(); furnish(v, 'ct-3d-view', V.glVt, v.tools('ct-3d', 'ct-phantom-3d.png'), list); }
    // scene access: the scan field and the scanned slice can be picked (they are lines); the volume is ray-marched, there are no
    // triangles to hit, so it is listed (with its rendering and window) but not picked. Nothing animates: Save stays a picture.
    function access() {
      const T = BL.ct.vol3dText, now = () => ({ phantom: PH[V.st.phantom] ? PH[V.st.phantom].name : V.st.phantom, mode: S.mode, wl: V.st.wl, ww: V.st.ww, slice: V.st.slice, sfov: V.st.sfov, len: VOL.len, clip: S.clip, pos: S.pos, slab: S.slab });
      // the two virtual entries have no node to frame: the camera keeps its distance and looks at the volume or at the cut
      const homeD = () => v.home.dist, cutAt = () => (S.clip === 'transverse' ? [0, 0, S.pos] : S.clip === 'coronal' ? [0, S.pos, 0] : S.clip === 'sagittal' ? [S.pos, 0, 0] : [0, 0, 0]);
      v.objectInfo('phantom', { name: 'Phantom (volume)', virtual: true, position: () => [0, 0, 0], frame: () => ({ target: [0, 0, 0], dist: homeD() }), state: () => T.phantom(now()) });
      v.objectInfo('slice', { name: 'Scanned slice', state: () => T.slice(now()) });
      v.objectInfo('cut', { name: 'Cut plane', virtual: true, visible: () => true, position: cutAt, frame: () => ({ target: cutAt(), dist: homeD() }), state: () => T.cut(now()) });
      // the field's edges are drawn over the volume's pixels (plain lines come after volumes), so their hover lifts nothing: tint: false, and the label "Along the couch" shows it
      v.objectInfo('box', { name: 'Scan field', state: () => T.box(now()), highlight: L => { if (M.labF) M.labF.set('Along the couch', L ? 'lamp' : 'dim'); } });
      const home = () => ({ target: v.home.target.slice(), dist: v.home.dist });
      v.presets([{ id: 'front', label: 'Front', sub: 'Along the couch, as the axial image', title: 'Look along the couch from the feet: the phantom as the axial image shows it', camera: () => Object.assign(home(), { yaw: 0, pitch: 0 }) },
        { id: 'side', label: 'Side', sub: 'Across the couch, from the right of the image', title: 'Look across the couch from the right of the axial image', camera: () => Object.assign(home(), { yaw: 90, pitch: 0 }) },
        { id: 'top', label: 'Top', sub: 'Down onto the phantom from above', title: 'Look down onto the phantom from above', camera: () => Object.assign(home(), { yaw: 0, pitch: 89 }) }]);
      v.enableObjects({ units: 'cm', format: p => 'x ' + fmt.fix(p[0], 1) + ', y ' + fmt.fix(p[1], 1) + ', z ' + fmt.fix(p[2], 1) + ' cm', axes: 'Positions are in centimetres from the centre of the scanned slice: x to the right and y up (anterior) as in the axial image, z along the couch. The volume is drawn by ray marching, so it has no surface to click: use the list for it. The amber slice outlines and the grey scan field can be picked.' });
    }
    function buildCtl() {
      BL.clear(ctl);
      ctl.appendChild(U.seg({ id: 'ct-3d-mode', label: 'Rendering', items: [['composite', 'Composite'], ['mip', 'Maximum intensity']], value: S.mode, onChange: m => { S.mode = m; if (m === 'mip') M.used.mip = true; save3(); apply(); } }));
      ctl.appendChild(U.seg({ id: 'ct-3d-clip', label: 'Cut away', items: [['none', 'Nothing'], ['transverse', 'Transverse'], ['coronal', 'Coronal'], ['sagittal', 'Sagittal']], value: S.clip, onChange: c => { S.clip = c; S.pos = 0; save3(); buildCtl(); apply(); } }));
      if (S.clip !== 'none') ctl.appendChild(U.slider({ id: 'ct-3d-pos', label: S.clip === 'transverse' ? 'Cut along the couch' : S.clip === 'coronal' ? 'Cut front to back' : 'Cut left to right', min: S.clip === 'transverse' ? -VOL.len / 2 : -V.st.sfov / 2, max: S.clip === 'transverse' ? VOL.len / 2 : V.st.sfov / 2, step: 0.25, value: S.pos, unit: 'cm', onChange: x => { S.pos = x; save3(); apply(); } }));
      ctl.appendChild(U.toggle({ id: 'ct-3d-slab', label: 'Mark the scanned slice', value: S.slab, onChange: x => { S.slab = x; save3(); apply(); } }));
    }
    buildCtl();
    if (v && document.documentElement.dataset.desktop === 'studio' && BL.studio?.ctVolume)
      V.glVt.appendChild(M.reference = BL.studio.ctVolume(v, () => ({ sfov: V.st.sfov, len: VOL.len })));
    // the volume (rebuilt when the phantom or the beam quality changes) and what the window and the cut do to it
    function apply() {
      if (M.reference) M.reference.refreshGeometry();
      const s = V.st, key = [s.phantom, s.metal, s.kvp, s.filt, s.sfov].join('|');
      if (key !== M.key) {
        M.key = key; M.vol = volumeOf({ phantom: s.phantom, metal: s.metal, kvp: s.kvp, filt: s.filt, sfov: s.sfov });
        if (v) { if (M.node) M.node.setVolume(M.vol); else M.node = v.volume(M.vol, {}); const r = s.sfov / 2; v.setHome({ dist: Math.max(40, r * 3.3) }); if (!M.homed) { M.homed = true; v.reset(false); } }
      }
      const lo = s.wl - s.ww / 2, hi = s.wl + s.ww / 2, R = s.sfov / 2;
      let clip = null;
      if (S.clip === 'transverse') clip = [0, 0, 1, -S.pos]; else if (S.clip === 'coronal') clip = [0, 1, 0, -S.pos]; else if (S.clip === 'sagittal') clip = [1, 0, 0, -S.pos];
      if (v) {
        M.node.set({ lo: lo, hi: hi, mode: S.mode, density: 2.2, opacityPower: 2, clip: clip });
        // the scanned slice: two amber outlines at the edges of the slice thickness, at the couch position of the scan
        const G3 = BL.gl, sg = G3.segs(), lamp = G3.col('--lamp'), t = s.slice / 20;
        if (S.slab) for (const z of [-t, t]) sg.path([[-R, -R, z], [R, -R, z], [R, R, z], [-R, R, z]], lamp, 0.95, 1.6, true);
        const bx = G3.segs(), dim = G3.col('--screen-dim'), L = VOL.len / 2;
        for (const a of [[-R, -R], [R, -R], [R, R], [-R, R]]) bx.add([a[0], a[1], -L], [a[0], a[1], L], dim, 0.5, 1);
        for (const z of [-L, L]) bx.path([[-R, -R, z], [R, -R, z], [R, R, z], [-R, R, z]], dim, 0.5, 1, true);
        // the outlines are lines: picked within 7 px; the slice's outline is left out of the scene (and the list) while it is not marked
        if (!S.slab) { if (M.slab) { M.slab.remove(); M.slab = null; } }
        else if (M.slab) M.slab.setData(sg.done()); else M.slab = v.lines(sg.done(), { depthTest: false, pick: { id: 'slice', name: 'Scanned slice' } });
        if (M.box) M.box.setData(bx.done()); else M.box = v.lines(bx.done(), { pick: { id: 'box', name: 'Scan field', weak: true, tint: false } });
        if (!M.lab) { M.lab = v.label('Scanned slice', [R, R, 0], { class: 'lamp', align: 'left', dx: 6, priority: 3 }); M.labA = v.label('Anterior', [0, R, -L], { class: 'dim', priority: 1 }); M.labF = v.label('Along the couch', [R, -R, L], { class: 'dim', align: 'left', priority: 1 }); }
        M.lab.move([R, R, 0]); M.lab.show(S.slab); M.labA.move([0, R, -L]); M.labF.move([R, -R, L]);
        v.setLabel('The ' + (PH[s.phantom] || PH.water).name.toLowerCase() + ' in 3D, ' + (S.mode === 'mip' ? 'maximum intensity projection' : 'composite rendering') + ', window ' + Math.round(s.ww) + ' HU at ' + Math.round(s.wl) + ' HU' + (clip ? ', cut ' + S.clip : '') + '.');
      }
      const hu = M.vol.hu, names = Object.keys(hu).sort((a, b) => hu[a] - hu[b]);
      foot.textContent = 'Window ' + sgn(lo, 0) + ' to ' + sgn(hi, 0) + ' HU. ' + names.filter(k => k !== 'air').map(k => MDEF[k].name + ' ' + sgn(hu[k], 0) + ' HU: ' + (tfOf(hu[k], s) <= 0 ? 'clear' : tfOf(hu[k], s) >= 1 ? 'opaque' : Math.round(100 * tfOf(hu[k], s)) + '%')).join(' · ');
      mission();
      if (v) v.updateObjects();                   // an open list keeps up with the window, the rendering and the cut (cheap while it is closed)
    }
    // the mission: the tumour in the thorax, seen in 3D with the lung cleared away
    function mission() {
      if (!BL.missions || BL.missions.active() !== 'ct-tumour3d') return;
      const s = V.st, Mi = BL.missions, id = 'ct-tumour3d';
      if (s.phantom !== 'thorax') return;
      const hu = M.vol.hu, lung = tfOf(hu.lung, s), tum = tfOf(hu.muscle, s), comp = S.mode === 'composite';
      // What the trainee does. The set-up at Start is composite rendering with nothing cut away and the preset's window, which the lung
      // blocks, so none of the three steps is met by it: clear the lung with the window, cut through the tumour, and press the maximum
      // intensity projection to compare. Earlier the view kept its last settings and started in composite with a transverse cut
      // through the tumour, so two of the steps were credited by the set-up; the 'start' event below now puts the view back.
      const cleared = comp && lung < 0.02;
      if (cleared) Mi.step(id, 0);
      const through = S.clip === 'transverse' ? Math.abs(S.pos - TUMOUR.z) < TUMOUR.r : S.clip === 'coronal' ? Math.abs(S.pos - TUMOUR.y) < TUMOUR.r : S.clip === 'sagittal' ? Math.abs(S.pos - TUMOUR.x) < TUMOUR.r : false;
      if (through) Mi.step(id, 1);
      if (M.used.mip) Mi.step(id, 2);
      if (cleared && tum > 0.1 && through) {
        const soft = tum >= 0.3 && tum <= 0.9;
        Mi.complete(id, { stars: soft ? (M.used.mip ? 3 : 2) : 1, value: Math.round(s.ww), unit: 'HU', note: 'Window width with the tumour in view' });
      } else Mi.progress(id, ((cleared ? 1 : 0) + (through ? 1 : 0) + (cleared && tum > 0.1 ? 1 : 0)) / 3, comp ? (cleared ? (through ? 'Raise the level until the tumour shows' : 'Now cut through the tumour') : 'The lung still blocks the view: raise the bottom of the window above it') : 'Switch the rendering to composite');
    }
    M.update = apply; M.seen = () => remeasure([M.lab, M.labA, M.labF]);
    M.destroy = () => { if (v) v.destroy(); };
    apply();
    return M;
  }
  // ====================================================================================================================
  // The scanner room in 3D (own panel, after "The phantom in 3D"): a generic CT scanner, schematic, built from the kit's own
  // shapes, with no manufacturer's look. It draws geometry and states the page's own numbers (the phantom, the slice thickness, the
  // scan field, the tube potential); it computes nothing that the scan scores. The page's scan model traces parallel rays, so the
  // fan is the geometry of a clinical scanner, drawn as light; the tube turns once over a scan, following the projection the page
  // is acquiring (read from the running job, never written to it), and stays still with reduced motion.
  // Axes: x to the right and y up as seen from the foot of the couch (the axial image's own), z along the couch, towards its foot.
  // ====================================================================================================================
  const ROOM = { floor: -100, bore: 35, outer: 92, half: 30, gap: 6, src: 57, sid: 97, rotIn: 38, rotOut: 86, plane: 37, len: 100, zc: 20, couchW: 46, exag: 4, rest: 20 };
  const roomOutline = (id, metal) => { const s = phantom(id, { metal: metal }).shapes[0]; return { a: s.a, b: s.b }; };
  const roomMotion = c => (c.mode === 'turning' ? 'turning with the scan: projection ' + c.view + ' of ' + c.nproj : c.mode === 'still' ? 'scanning (projection ' + c.view + ' of ' + c.nproj + '); not animated, because motion is reduced' : c.mode === 'done' ? 'stopped after the last projection of ' + c.nproj : 'at rest, no scan running');
  const room3dText = {
    fanHalf: sfov => Math.asin(Math.min(0.95, sfov / 2 / ROOM.src)) * 180 / Math.PI,
    angle: (view, n) => (n > 0 ? 360 * Math.max(0, Math.min(view, n)) / n : 0),
    outline: roomOutline,
    drawn: slice => ROOM.exag * slice / 10,                                         // cm: the slice as drawn, exaggerated so that it shows
    gantry: () => 'bore ' + fmt.fix(2 * ROOM.bore, 0) + ' cm across, housing ' + fmt.fix(2 * ROOM.outer, 0) + ' cm across and ' + fmt.fix(2 * ROOM.half + 2 * ROOM.gap, 0) + ' cm deep, split in two, the front half drawn clear so the turning part shows (typical sizes)',
    tube: c => 'x-ray tube at ' + fmt.fix(c.angle, 0) + '° (0° is straight above the patient, clockwise seen from the foot of the couch), ' + fmt.fix(ROOM.src, 0) + ' cm from the isocentre, ' + fmt.fix(c.kvp, 0) + ' kV; ' + roomMotion(c),
    detector: c => 'arc of detector modules opposite the tube, ' + fmt.fix(ROOM.sid, 0) + ' cm from it, wide enough for the fan of ±' + fmt.fix(room3dText.fanHalf(c.sfov), 1) + '°',
    fan: c => 'fan of ±' + fmt.fix(room3dText.fanHalf(c.sfov), 1) + '° from the tube to the detector, drawn as light (x-rays are invisible); the page’s model traces parallel rays',
    scanplane: c => 'slice thickness ' + f1v(c.slice) + ' mm (drawn ' + ROOM.exag + ' times thicker so that it shows), centred at z 0 cm, the scan position',
    sfov: c => 'diameter ' + f1v(c.sfov) + ' cm: the scan field of view set on this page',
    couch: c => 'top ' + fmt.fix(ROOM.couchW, 0) + ' cm wide, raised to put the phantom’s centre on the isocentre (its surface ' + fmt.fix(c.b, 1) + ' cm below it)',
    phantom: c => c.phantom + ', drawn as an elliptic cylinder ' + f1v(2 * c.a) + ' × ' + f1v(2 * c.b) + ' cm and ' + fmt.fix(ROOM.len, 0) + ' cm long (the model scans one slice of it)',
    lasers: () => 'on: three planes through the isocentre, as lines on the couch and the phantom; the axial one marks the scan plane'
  };
  function room3dMount(wb) {
    const G = BL.gl, st = V.st, m = G && G.m4, g = G && G.geo, D2R = Math.PI / 180, R = ROOM;
    const box = V.glR, list = h('div', { id: 'ct-room-list' });
    const foot = h('p', { class: 'small', id: 'ct-room-foot' }, h('span', { text: 'Generic CT scanner, schematic: not any manufacturer’s machine. Sizes are typical, in centimetres.' }));
    const panel = U.panel('The scanner room in 3D', [foot, fold('About this view', [h('p', { class: 'small dim', id: 'ct-room-note', text: 'A generic scanner drawn for this page. The front half of the gantry is drawn clear, as in a cut-away, so that the turning tube and detector show; the amber disc is the scanned slice, drawn four times thicker than its thickness under Acquisition so that it can be seen, and the glowing wedge is the fan of x-rays, drawn as light. The scan model on this page traces parallel rays; the fan is the geometry of a clinical scanner. While the page acquires its projections the tube turns once round the bore, and it stays still if motion is reduced. The phantom is drawn as a long elliptic cylinder of the outline the page uses; the model scans one slice of it.' })], 'ct-room-about'), list], { id: 'ct-room', help: 'The room shows where the parts of a CT scanner are and which of them the page’s numbers describe: the slice thickness, the scan field of view and the phantom. Nothing here changes the scan.' });
    wb.panels.appendChild(panel);
    const v = G && G.view(box, { id: 'ct-room-view', studio: true, fill: true, hint: false, aspect: 0.6, minH: 160, maxH: 760, radius: 330, dprMax: 1.5,
      camera: { target: [0, -10, 20], dist: BL.desktop ? 482 : 392, yaw: BL.desktop ? 34 : 48, pitch: 15, fov: 34, minDist: 50, maxDist: 900, minPitch: -5, maxPitch: 89 },
      shadows: { center: [0, -40, 20], radius: 240, dir: [0.18, 1, 0.32] }, fog: [470, 1250, 0.5], label: 'The CT scanner room in 3D', vignette: 0.3 });
    const M = { v: v, el: panel, angle: R.rest, mode: 'rest', view: 0, nproj: 0, N: {}, L: {}, key: '', gkey: '', a: 0, b: 0 };
    if (!v) box.appendChild(BL.gl ? BL.gl.note('This browser does not offer WebGL 2, so there is no 3D room; the image is the scan.', { id: 'ct-room-nogl' }) : h('p', { text: '3D room not available.' }));
    const N = M.N, L = M.L, reduced = still;
    const ctx = () => { const s = V.st, j = V.job && V.job.pj; return { phantom: PH[s.phantom] ? PH[s.phantom].name : s.phantom, a: M.a, b: M.b, slice: s.slice, sfov: s.sfov, kvp: s.kvp, angle: M.angle, mode: M.mode, view: M.mode === 'done' ? M.nproj : M.view, nproj: M.nproj || (j ? j.nproj : 0) }; };
    const rotPart = k => k === 'tube' || k === 'coll' || k === 'det' || k === 'fan';
    const PK = { gantry: { id: 'gantry', name: 'Gantry' }, tube: { id: 'tube', name: 'X-ray tube' }, detector: { id: 'detector', name: 'Detector' }, couch: { id: 'couch', name: 'Couch' }, phantom: { id: 'phantom', name: 'Phantom' },
        fan: { id: 'fan', name: 'Fan of x-rays', weak: true }, scanplane: { id: 'scanplane', name: 'Scan plane', weak: true }, sfov: { id: 'sfov', name: 'Scan field of view', weak: true } };
    if (v) {
      const hw = { spec: [0.32, 46], rim: 0.16, lasers: false }, F = R.floor;
      const mk = (key, geom, mat, pk) => { N[key] = v.mesh(geom, Object.assign({}, hw, mat, pk ? { pick: pk } : {})); return N[key]; };
      const arc = (cx, cy, r, a0, a1, n) => { const o = []; for (let i = 0; i <= n; i++) { const a = (a0 + (a1 - a0) * i / n) * D2R; o.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } return o; };
      const front = geom => g.merge([[geom, m.chain(m.T(0, 0, R.gap), m.RX(Math.PI / 2))]]), back = geom => g.merge([[geom, m.chain(m.T(0, 0, -R.gap), m.RX(-Math.PI / 2))]]);
      const both = geom => g.merge([[geom, m.chain(m.T(0, 0, R.gap), m.RX(Math.PI / 2))], [geom, m.chain(m.T(0, 0, -R.gap), m.RX(-Math.PI / 2))]]);
      // the room: floor (with the kit's grid), the wall behind the gantry and the wall to the left; the lasers fall on them
      mk('floor', g.plane(1100, 1100, 1, 1), { color: '#161e2a', grid: [50, 0.34], spec: [0.12, 16], rim: 0, cast: false, lasers: true }).setM(m.T(0, F, 0));
      mk('wallB', g.plane(1100, 380, 1, 1), { color: '#1b2533', spec: [0.04, 8], rim: 0, cast: false }).setM(m.chain(m.T(0, F + 190, -300), m.RX(Math.PI / 2)));
      mk('wallL', g.plane(380, 1100, 1, 1), { color: '#19222f', spec: [0.04, 8], rim: 0, cast: false }).setM(m.chain(m.T(-380, F + 190, 0), m.RZ(-Math.PI / 2)));
      // the gantry: two rounded rings with a gap between them, a plinth, a darker bore liner and a recessed ring on each front
      const c = 7, Ri = R.bore, Ro = R.outer, d = R.half;
      const housing = g.lathe([[Ri, 0]].concat(arc(Ro - c, c, c, -90, 0, 6), arc(Ro - c, d - c, c, 0, 90, 6), [[Ri + 16, d], [Ri + 16, d - 1.5], [Ri + 5, d - 1.5], [Ri, d - 5]]), 96);
      // the back half is solid; the front half is clear, as in a cut-away drawing, so that the turning parts show through it
      mk('housing', back(housing), { color: '#cfd4da' }, PK.gantry);
      mk('housingF', front(housing), { color: '#cfd4da', alpha: 0.26, cull: false, cast: false, rim: 0.3, spec: [0.4, 40], order: 2 }, PK.gantry);
      mk('liner', both(g.lathe([[Ri, d - 5], [Ri, 0]], 96)), { color: '#9aa2ac', spec: [0.2, 20] }, PK.gantry);
      mk('trim', both(g.lathe([[Ri + 15.8, d - 1.45], [Ri + 5.2, d - 1.45]], 96)), { color: '#434a55', spec: [0.1, 10] }, PK.gantry);
      mk('plinth', g.roundBox(150, 14, 76, 4, 4), { color: '#b3bac3' }, PK.gantry).setM(m.T(0, F + 7, 0));
      // the turning frame: a clear plate (so that the tube and the detector show through) with a rim at each edge
      mk('rotor', g.lathe([[R.rotIn, -2.5], [R.rotOut, -2.5], [R.rotOut, 2.5], [R.rotIn, 2.5], [R.rotIn, -2.5]], 96), { color: '#b8bfc9', alpha: 0.3, cull: false, cast: false, rim: 0, spec: [0.1, 10] }, PK.gantry).setM(m.RX(Math.PI / 2));
      mk('rotorRim', g.merge([[g.torus(R.rotOut, 1.1, 96, 8), m.RX(Math.PI / 2)], [g.torus(R.rotIn, 0.9, 96, 8), m.RX(Math.PI / 2)]]), { color: '#8e96a1' }, PK.gantry);
      // the turning parts, drawn with the tube straight above the isocentre: the tube, its slit, the detector arc and the fan
      mk('tube', g.merge([[g.roundBox(17, 20, 11, 4, 4), m.T(0, 69, 0)]]), { color: '#d6dade' }, PK.tube);
      mk('coll', g.merge([[g.roundBox(11, 5, 8, 1.5, 4), m.T(0, 56, 0)]]), { color: '#434a55' }, PK.tube);
      mk('det', g.roundBox(4, 6, 8, 1.2, 4), { color: '#4d5560', spec: [0.25, 30] }, PK.detector);
      mk('fan', g.roundBox(1, 1, 1, 0.2, 2), { mode: 'glow', color: '--lamp', alpha: 0.9, cast: false, spec: [0, 1] }, PK.fan);
      // the scan plane: a thin amber disc (and two outlines) at the scan position, and the scan field's circle
      mk('plane', g.roundBox(1, 1, 1, 0.2, 2), { color: '--lamp', alpha: 0.18, emit: '--lamp', emitK: 0.25, cast: false, cull: false, rim: 0, spec: [0, 1] }, PK.scanplane);
      // the couch and the phantom (rebuilt when the phantom's outline changes)
      mk('top', g.box(1, 1, 1), { color: '#343b46', spec: [0.5, 70], lasers: true, rim: 0.1 }, PK.couch);
      mk('carriage', g.box(1, 1, 1), { color: '#cfd4da' }, PK.couch);
      mk('column', g.box(1, 1, 1), { color: '#a7aeb7' }, PK.couch);
      mk('base', g.roundBox(64, 14, 92, 6, 4), { color: '#c3c8ce' }, PK.couch).setM(m.T(0, F + 7, 105));
      mk('phantom', g.box(1, 1, 1), { color: '#8fbbe8', alpha: 0.5, spec: [0.9, 90], rim: 0.55, lasers: true, cast: false, order: 1 }, PK.phantom);
      N.iso = v.points(G.pts().add([0, 0, 0], [1, 1, 1], 0.95, 9).done(), { depthTest: false });
      // labels: [anchor, options]; the tube's and the detector's follow the turn
      const lab = (key, text, p, o) => { L[key] = v.label(text, p, o); L[key].anchor = p; };
      lab('gantry', 'Gantry', [-R.outer * 0.62, R.outer * 0.62, R.gap + R.half], { align: 'right', dx: -4, priority: 4 });
      lab('tube', 'X-ray tube', [0, 84, 0], { priority: 4 });
      lab('detector', 'Detector', [0, -R.sid + R.src - 8, 0], { priority: 3 });
      lab('couch', 'Couch', [R.couchW / 2 + 2, -30, 150], { align: 'left', dx: 6, priority: 4 });
      lab('phantom', 'Phantom', [-14, 0, 38], { align: 'right', dx: -6, priority: 3 });
      lab('plane', 'Scanned slice', [R.plane * 0.7, R.plane * 0.7, 0], { class: 'lamp', align: 'left', dx: 8, priority: 5 });
      lab('iso', 'Isocentre', [0, 0, 0], { class: 'lamp', align: 'left', dx: 12, dy: 18, priority: 6 });
      lab('lasers', 'Lasers', [-70, F, 0], { class: 'dim', align: 'right', dx: -8, priority: 1 });
    }
    // what depends on the phantom's outline (the couch rises to put its centre on the isocentre) and on the page's slice and field
    function place() {
      const s = V.st, o = roomOutline(s.phantom, s.metal), a = o.a, b = o.b, F = R.floor;
      if (a !== M.a || b !== M.b || !M.placed) {
        M.a = a; M.b = b; M.placed = true;
        N.phantom.setData(g.merge([[g.cylinder(1, 1, R.len, 72), m.chain(m.T(0, 0, R.zc), m.S(a, b, 1), m.RX(Math.PI / 2))]]));
        const top = -b, yc = top - 2, slabTop = top - 4, colTop = slabTop - 9, colBot = F + 14;
        N.top.setData(g.merge([[g.roundBox(R.couchW, 4, 215, 1.8, 4), m.T(0, yc, 40)]]));
        N.carriage.setData(g.merge([[g.roundBox(40, 9, 96, 3, 4), m.T(0, slabTop - 4.5, 105)]]));
        N.column.setData(g.merge([[g.roundBox(24, colTop - colBot, 28, 5, 4), m.T(0, (colTop + colBot) / 2, 105)]]));
        L.couch.move([R.couchW / 2 + 2, top - 30, 150]); L.couch.anchor = [R.couchW / 2 + 2, top - 30, 150];
        L.phantom.move([-a * 0.55, b * 0.2, 38]);
      }
      const gk = s.sfov + '|' + s.slice;
      if (gk !== M.gkey) {
        M.gkey = gk;
        const half = room3dText.fanHalf(s.sfov), t = room3dText.drawn(s.slice), Rd = R.plane, K = 28, P = [], pos = [], nrm = [], idx = [];
        // the detector arc: modules every 3° on a circle round the tube, covering the fan and a little more
        const step = 3, n = Math.ceil((half + 2) / step), parts = [];
        for (let i = -n; i <= n; i++) { const f = i * step * D2R; parts.push([g.roundBox(R.sid * step * D2R - 0.35, 6, 8, 1.2, 4), m.chain(m.T(R.sid * Math.sin(f), R.src - R.sid * Math.cos(f), 0), m.RZ(f))]); }
        N.det.setData(g.merge(parts));
        // the fan: a wedge (two sheets, the arc face and the two sides) from the focal spot to the detector, 0.6 of the slice thick
        for (let i = 0; i <= K; i++) { const f = (-half + 2 * half * i / K) * D2R; P.push([R.sid * Math.sin(f), R.src - R.sid * Math.cos(f), Math.sin(f), -Math.cos(f)]); }
        const z = 0.3 * t, vx = (p, zz, nx, ny, nz) => { pos.push(p[0], p[1], zz); nrm.push(nx, ny, nz); return pos.length / 3 - 1; };
        for (const sg of [1, -1]) { const a0 = vx([0, R.src], sg * z, 0, 0, sg), ids = P.map(p => vx(p, sg * z, 0, 0, sg)); for (let i = 0; i < K; i++) idx.push(a0, ids[i], ids[i + 1]); }
        for (let i = 0; i < K; i++) { const a1 = vx(P[i], z, P[i][2], P[i][3], 0), b1 = vx(P[i + 1], z, P[i + 1][2], P[i + 1][3], 0), b2 = vx(P[i + 1], -z, P[i + 1][2], P[i + 1][3], 0), a2 = vx(P[i], -z, P[i][2], P[i][3], 0); idx.push(a1, b1, b2, a1, b2, a2); }
        for (const e of [P[0], P[K]]) { const ex = e[0], ey = e[1] - R.src, l = Math.hypot(ex, ey) || 1; let nx = ey / l, ny = -ex / l; if (nx * (e === P[0] ? 1 : -1) > 0) { nx = -nx; ny = -ny; }
          const q = [vx([0, R.src], z, nx, ny, 0), vx(e, z, nx, ny, 0), vx(e, -z, nx, ny, 0), vx([0, R.src], -z, nx, ny, 0)]; idx.push(q[0], q[1], q[2], q[0], q[2], q[3]); }
        N.fan.setData(g.fixWinding({ pos: new Float32Array(pos), nrm: new Float32Array(nrm), uv: new Float32Array(pos.length / 3 * 2), idx: new Uint32Array(idx) }));
        // the scan plane: the disc and its two outlines, and the scan field's circle (dashed)
        N.plane.setData(g.merge([[g.cylinder(Rd, Rd, t, 96), m.RX(Math.PI / 2)]]));
        const ring = (r, zz) => { const o = []; for (let i = 0; i < 96; i++) o.push([r * Math.cos(2 * Math.PI * i / 96), r * Math.sin(2 * Math.PI * i / 96), zz]); return o; };
        const sp = G.segs(), lamp = G.col('--lamp'); for (const zz of [-t / 2, t / 2]) sp.path(ring(Rd, zz), lamp, 0.95, 1.6, true);
        if (N.planeL) N.planeL.setData(sp.done()); else N.planeL = v.lines(sp.done(), { pick: PK.scanplane });
        const sf = G.segs(); sf.path(ring(s.sfov / 2, 0), G.col('--lightfield'), 0.9, 1.5, true);
        if (N.sfovL) N.sfovL.setData(sf.done()); else N.sfovL = v.lines(sf.done(), { dash: [2, 1.4], pick: PK.sfov });
      }
    }
    // the turn: the tube, its slit, the detector and the fan share one matrix; the fan's glow falls off from the focal spot
    function turn(angle) {
      M.angle = ((angle % 360) + 360) % 360;
      const Rm = m.RZ(-M.angle * D2R);
      for (const k of ['tube', 'coll', 'det', 'fan']) N[k].setM(Rm);
      N.fan.set({ glow: m.apply(Rm, [0, R.src, 0]).concat([95]) });
      for (const k of ['tube', 'detector']) L[k].move(m.apply(Rm, L[k].anchor));
    }
    const jobOn = () => !!(V && V.job && V.job.stage === 'project' && V.job.pj);
    function follow() {
      if (!v || M.stop || !jobOn()) return;
      if (reduced()) { M.mode = 'still'; M.view = V.job.pj.view; M.nproj = V.job.pj.nproj; return; }
      M.mode = 'turning'; M.nproj = V.job.pj.nproj; M.view = V.job.pj.view; turn(room3dText.angle(M.view, M.nproj)); N.fan.set({ alpha: 1.6 });
      M.stop = v.animate(() => {
        if (!V || !jobOn()) { M.stop = null; M.mode = 'done'; N.fan.set({ alpha: 0.9 }); v.updateObjects(); return false; }
        M.view = V.job.pj.view; M.nproj = V.job.pj.nproj; turn(room3dText.angle(M.view, M.nproj)); v.updateObjects(); return true;
      });
    }
    function update() {
      if (!v || !V) return;
      place();
      if (M.mode === 'still' && !jobOn()) M.mode = 'rest';
      follow();
      if (M.mode === 'rest' && !M.turned) { turn(R.rest); M.turned = true; }
      v.setLasers({ iso: [0, 0, 0] });
      const c = ctx();
      v.setLabel('The CT scanner room in 3D, a generic scanner, schematic: gantry with a ' + fmt.fix(2 * R.bore, 0) + ' cm bore, couch, the ' + c.phantom.toLowerCase() + ' on it, the scanned slice ' + f1v(c.slice) + ' mm thick at the isocentre, scan field ' + f1v(c.sfov) + ' cm, tube at ' + fmt.fix(M.angle, 0) + ' degrees.');
      v.updateObjects();
    }
    if (v) {
      const T = room3dText;
      const pos = id => { if (id === 'tube') return m.apply(m.RZ(-M.angle * D2R), [0, 69, 0]); if (id === 'detector') return m.apply(m.RZ(-M.angle * D2R), [0, R.src - R.sid, 0]); if (id === 'fan') return m.apply(m.RZ(-M.angle * D2R), [0, (R.src + (R.src - R.sid)) / 2, 0]); return null; };
      const info = (id, name, state, extra) => v.objectInfo(id, Object.assign({ name: name, state: () => state(ctx()) }, extra || {}));
      info('gantry', 'Gantry', T.gantry, { position: () => [0, 0, 0] });
      info('tube', 'X-ray tube', T.tube, { position: () => pos('tube') });
      info('detector', 'Detector', T.detector, { position: () => pos('detector') });
      info('fan', 'Fan of x-rays', T.fan, { position: () => pos('fan') });
      info('scanplane', 'Scan plane', T.scanplane, { position: () => [0, 0, 0] });
      info('sfov', 'Scan field of view', T.sfov, { position: () => [0, 0, 0] });
      info('couch', 'Couch', T.couch, { position: () => [0, -M.b - 2, 40] });
      info('phantom', 'Phantom', T.phantom, { position: () => [0, 0, R.zc] });
      info('lasers', 'Lasers', T.lasers, { virtual: true, position: () => [0, 0, 0], highlight: lv => { L.lasers.set('Lasers', lv ? 'lamp' : 'dim'); } });
      v.presets(['front', 'side', 'top', { id: 'bore', label: 'Down the bore', sub: 'Along the couch, through the gantry', title: 'Look along the couch, through the bore, at the scan plane', camera: () => ({ target: [0, 0, 0], dist: 150, yaw: 4, pitch: 5 }) }]);
      v.clipSource({ seconds: 9, fps: 30, file: 'ct-scanner-room', title: 'Record a turn round the room as a video and save it' });
      v.enableObjects({ units: 'cm', axes: 'Positions are in centimetres from the isocentre, the centre of the scanned slice: x to the right and y up as seen from the foot of the couch (the axial image’s own axes), z along the couch, positive towards its foot and away from the gantry. The lasers are an effect on surfaces, so they are listed and not clicked.' });
      furnish(v, 'ct-room-view', V.glRt, v.tools('ct-room', 'ct-scanner-room.png'), list);
      if (document.documentElement.dataset.desktop === 'studio') {
        let visible = false;
        const labels = U.button({ id: 'ct-room-labels', label: 'Labels', kind: 'quiet', size: 'small',
          title: 'Show the scanner part names', pressed: false, onClick: () => {
            visible = !visible; labels.setPressed(visible);
            for (const l of Object.values(L)) l.show(visible);
          } });
        for (const l of Object.values(L)) l.show(false);
        V.glRt.appendChild(labels);
      }
      if (BL.studio && BL.studio.scanner) V.glRt.appendChild(BL.studio.attach(v, 'ct-room-studio', (B, scene, software) =>
        BL.studio.scanner(B, scene, software, N, R, () => M)));
    }
    // the page's other 3D view updates this one (the phantom, the scan field, the slice thickness), and a press on Scan starts a turn
    const vm = V.vol3d;
    if (vm && !vm.roomChained) { vm.roomChained = true; const u = vm.update; vm.update = function () { const r = u.apply(this, arguments); try { M.update(); } catch (e) { console.error(e); } return r; }; }
    const onScan = () => { M.t = setTimeout(() => { try { M.update(); } catch (e) { console.error(e); } }, 0); }, scanBtn = V.bScan;
    if (scanBtn) scanBtn.addEventListener('click', onScan);
    M.update = update; M.turn = turn; M.seen = () => remeasure(Object.keys(L).map(k => L[k]));
    M.destroy = () => { if (scanBtn) scanBtn.removeEventListener('click', onScan); clearTimeout(M.t); clearTimeout(M.t0); if (M.stop) { M.stop(); M.stop = null; } if (v) v.destroy(); };
    M.t0 = setTimeout(() => { try { M.update(); } catch (e) { console.error(e); } }, 0);      // the first scan starts after the page is built
    update();
    if (v) v.reset(false);
    return M;
  }
  if (BL.addMission) BL.addMission({ id: 'ct-tumour3d', section: 'ct', title: 'Find the lung tumour in 3D', level: 2, roles: ['romp', 'dimp'], preset: 'thorax',
    goal: 'In the 3D view of the thorax, use the window as a transfer function: clear the lung away so that the tumour stands out, and cut through it.',
    steps: ['Clear the lung with the window', 'Cut through the tumour', 'Compare with a maximum intensity projection'],
    hint: 'In composite rendering everything below the window is clear. Lung is near −740 HU and soft tissue near +40 HU: put the bottom of the window between them. The tumour sits in the right lung, at the scanned slice.',
    learn: 'The window maps CT number to brightness in a slice and to opacity in a volume rendering. A soft-tissue window clears the lung, so a tumour in it shows as a solid sphere; a maximum intensity projection instead shows the densest thing on each ray, which here is bone.',
    stars: ['Tumour in view, lung cleared', 'With a soft-tissue window that keeps tissue grey, not white', 'Compared with a maximum intensity projection'] });

  // Starting the mission puts the 3D view back to the mission's own set-up: composite rendering, nothing cut away, the scanned slice marked
  // (the view keeps its last settings, and a cut or a rendering chosen before Start is not the trainee's work). The page is entered again
  // right after this event.
  if (BL.missions && BL.missions.on) BL.missions.on(ev => { if (ev && ev.type === 'start' && ev.id === 'ct-tumour3d') BL.store.set('ct3d', { mode: 'composite', clip: 'none', pos: 0, slab: true }); });
  BL.views.ct = { enter: enter, leave: leave };
  BL.ct = { volume: volumeOf, tfOf: tfOf, vol3dText: vol3dText, room3dText: room3dText, ROOM: ROOM, VOL: VOL, project: project, reconstruct: reconstruct, hu: hu, scan: scan, projector: projector, reconstructor: reconstructor, applyNoise: applyNoise, spectrum: spectrum, expectedHU: expectedHU, red: red, density: density,
    showVolume: () => {
      if (!V || !V.panes) return false;
      const available = !!V.vol3d?.v;
      V.panes.show(available ? PANE.volume : PANE.image);
      return available;
    },
    showRoom: () => {
      if (!V || !V.panes) return false;
      const available = !!V.room3d?.v;
      V.panes.show(available ? PANE.room : PANE.image);
      return available;
    },
    phantom: phantom, profile: profile, wire: wire, fitCurve: fitCurve, redOf: redOf, predictedCurve: predictedCurve, ctdi: ctdi, CTDI100: CTDI100, CTDI_REF: CTDI_REF, bowtie: bowtieT, MATERIALS: MDEF, KERNELS: KERNELS, PHANTOMS: PH, PRESETS: PRESETS, state: () => V,
    own: { image: ownImage, autoCentre: autoCentre, uniformity: uniformity, mtf: ownMtf, calibrate: calibrate, noiseMap: noiseMap, sample: samplePhantom, SAMPLE: SAMPLE, data: OWN, clear: clearOwn } };
})();
