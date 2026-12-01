import sys, io
p = 'lab/src/engine.js'
s = io.open(p, encoding='utf-8').read()

def rep(old, new):
    global s
    c = s.count(old)
    if c != 1:
        print('COUNT', c, 'for:', old[:90].replace('\n', ' | '))
        sys.exit(1)
    s = s.replace(old, new)

# constants
rep("const NREG = 15, NTAG = 4, NCH = 5 + NTAG + 4 * NTAG, NSPEC = 120;",
    "const NREG = 15, NTAG = 4, NCH = 5 + NTAG + 4 * NTAG, NSPEC = 120;\n  const NCS = 100;                       // bins of the energy spectrum scored where particles reach a collector")

# Z/A for phosphorus and sulfur (NIST table 1)
rep("14: 0.49848, 18: 0.45059,", "14: 0.49848, 15: 0.48428, 16: 0.49897, 18: 0.45059,")

# a gas that must have its liquid's stopping power per gram (Fano test)
rep("m.st = sternheimer(d.I, d.rho, m.zOverA, !!d.gas);",
    "m.st = sternheimer(d.I, d.stRho || d.rho, m.zOverA, !!d.gas && !d.stRho);")
rep("const m = { index: index, key: d.key, name: d.name, rho: d.rho, detector: !!d.detector, crystal: !!d.crystal, ideal: !!d.ideal, gas: !!d.gas };",
    "const m = { index: index, key: d.key, name: d.name, rho: d.rho, detector: !!d.detector, crystal: !!d.crystal, ideal: !!d.ideal, gas: !!d.gas, note: d.note || '' };")

# world
rep("""  function createWorld(nx, ny, h) {
    const n = nx * ny, nc = (NREG + 1) * NCH;
    return { nx: nx, ny: ny, h: h, mat: new Uint8Array(n), bz: new Float32Array(n), reg: new Uint8Array(n),""",
"""  /* Options: kerma (score kerma and the part of it radiated away, cell by cell), plane (score the photons that
   * reach each collector cell). Set afterwards as needed: W.pt = { x, y, ref } treats the bench as the central
   * slice of a beam from a point source, so intensity falls as 1/r2 and not 1/r; W.ecut is the energy below
   * which electrons stop; W.fluReg is the region whose fluence spectra are scored; W.cspecMax and W.cspecU set
   * the top of the collector spectra and the smallest direction cosine along +x that counts. */
  function createWorld(nx, ny, h, opts) {
    const n = nx * ny, nc = (NREG + 1) * NCH, o = opts || {};
    return { nx: nx, ny: ny, h: h, mat: new Uint8Array(n), bz: new Float32Array(n), reg: new Uint8Array(n),
      pt: null, ecut: ECUT, fluReg: 0, fluE: new Float64Array(NG), fluP: new Float64Array(NG),
      kerma: o.kerma ? new Float64Array(n) : null, krad: o.kerma ? new Float64Array(n) : null,
      colN: o.plane ? new Float64Array(n) : null, colE: o.plane ? new Float64Array(n) : null,
      cspec: new Float64Array((NREG + 1) * 2 * NCS), cspecMax: 0, cspecU: -1,""")
rep("""    W.hist.fill(0); W.hits.fill(0); W.full.fill(0); W.spec.fill(0); W.tagIn.fill(0); W.tagN.fill(0);
  }""",
"""    W.hist.fill(0); W.hits.fill(0); W.full.fill(0); W.spec.fill(0); W.tagIn.fill(0); W.tagN.fill(0);
    W.fluE.fill(0); W.fluP.fill(0); W.cspec.fill(0);
    if (W.kerma) { W.kerma.fill(0); W.krad.fill(0); }
    if (W.colN) { W.colN.fill(0); W.colE.fill(0); }
  }""")

# weights
rep("""  let curTag = 0;                        // source tag of the history being followed
  // s: particle that carries the energy (0 photon, 1 electron, 2 positron, 3 proton)
  function deposit(W, cell, m, e, s) {
    W.edep[cell] += e; W.matE[m] += e;
    const r = W.reg[cell];
    if (r) { const c = W.cur, o = r * NCH; c[o] += e; c[o + 1 + s] += e; c[o + 5 + curTag] += e; c[o + 9 + 4 * s + curTag] += e; W.hist[r] += e; }
  }
  function out(W, e, s) { const c = W.cur; c[0] += e; c[1 + s] += e; c[5 + curTag] += e; c[9 + 4 * s + curTag] += e; }""",
"""  let curTag = 0;                        // source tag of the history being followed
  let wgt = 1;                           // statistical weight of the history (not 1 only with a point source, W.pt)
  let ptW = null;                        // W.pt of the world being run
  function ptWeight(x, y) {
    const dx = x - ptW.x, dy = y - ptW.y, d = Math.sqrt(dx * dx + dy * dy);
    return ptW.ref / (d > 0.5 ? d : 0.5);
  }
  // s: particle that carries the energy (0 photon, 1 electron, 2 positron, 3 proton)
  function deposit(W, cell, m, e, s) {
    const r = W.reg[cell];
    if (r) W.hist[r] += e;
    e *= wgt;
    W.edep[cell] += e; W.matE[m] += e;
    if (r) { const c = W.cur, o = r * NCH; c[o] += e; c[o + 1 + s] += e; c[o + 5 + curTag] += e; c[o + 9 + 4 * s + curTag] += e; }
  }
  function out(W, e, s) { e *= wgt; const c = W.cur; c[0] += e; c[1 + s] += e; c[5 + curTag] += e; c[9 + 4 * s + curTag] += e; }
  // a particle absorbed by a collector: its count and energy cell by cell, and its place in the region's spectrum
  function collect(W, cell, E, u, s) {
    if (W.colN && s === 0) { W.colN[cell] += wgt; W.colE[cell] += E * wgt; }
    const r = W.reg[cell];
    if (r && W.cspecMax > 0 && u >= W.cspecU) {
      let b = (E / W.cspecMax * NCS) | 0;
      if (b >= NCS) b = NCS - 1;
      W.cspec[(r * 2 + s) * NCS + b] += wgt;
    }
  }""")
rep("""    if (ix < 0) W.esc[0] += e; else if (ix >= W.nx) W.esc[1] += e; else if (iy < 0) W.esc[2] += e; else W.esc[3] += e;
    out(W, e, s);
  }
  function lose(W, e, s) { W.lost += e; out(W, e, s); }""",
"""    const ew = e * wgt;
    if (ix < 0) W.esc[0] += ew; else if (ix >= W.nx) W.esc[1] += ew; else if (iy < 0) W.esc[2] += ew; else W.esc[3] += ew;
    out(W, e, s);
  }
  function lose(W, e, s) { W.lost += e * wgt; out(W, e, s); }""")
rep("function push(q, E, x, y, ix, iy, u, v, w, first) { stack.push({ q: q, E: E, x: x, y: y, ix: ix, iy: iy, u: u, v: v, w: w, first: first }); }",
    "// kc: for an electron or positron set moving by a photon, the cell where that happened (for collision kerma)\n  function push(q, E, x, y, ix, iy, u, v, w, first, kc) { stack.push({ q: q, E: E, x: x, y: y, ix: ix, iy: iy, u: u, v: v, w: w, first: first, kc: kc === undefined ? -1 : kc }); }")

# photon flight: collector tallies and fluence
rep("""    const h = W.h, nx = W.nx, ny = W.ny, mat = W.mat, u = p.u, v = p.v;
    let x = p.x, y = p.y, ix = p.ix, iy = p.iy;
    const x0 = x, y0 = y, gx = gi(p.E), gI = gx | 0, gF = gx - gI;
    let tau = -Math.log(rand());
    for (let guard = 0; guard < 100000; guard++) {
      const m = mat[iy * nx + ix];
      if (m === COL) {
        if (W.trace) W.trace(0, x0, y0, x, y);
        deposit(W, iy * nx + ix, COL, p.E, 0);
        return -1;
      }""",
"""    const h = W.h, nx = W.nx, ny = W.ny, mat = W.mat, u = p.u, v = p.v, fr = W.fluReg, reg = W.reg;
    let x = p.x, y = p.y, ix = p.ix, iy = p.iy;
    const x0 = x, y0 = y, gx = gi(p.E), gI = gx | 0, gF = gx - gI;
    let tau = -Math.log(rand());
    for (let guard = 0; guard < 100000; guard++) {
      const m = mat[iy * nx + ix];
      if (m === COL) {
        if (W.trace) W.trace(0, x0, y0, x, y);
        if (p.first && ptW) wgt = ptWeight(x, y);
        collect(W, iy * nx + ix, p.E, u, 0);
        deposit(W, iy * nx + ix, COL, p.E, 0);
        return -1;
      }""")
rep("""      if (mu * t >= tau) {
        const s = tau / mu; x += u * s; y += v * s;
        if (W.trace) W.trace(0, x0, y0, x, y);
        p.x = x; p.y = y; p.ix = ix; p.iy = iy;
        return m;
      }
      tau -= mu * t;""",
"""      if (mu * t >= tau) {
        const s = tau / mu;
        if (fr && reg[iy * nx + ix] === fr) W.fluP[gI] += s * (p.first && ptW ? ptWeight(x, y) : wgt);
        x += u * s; y += v * s;
        if (W.trace) W.trace(0, x0, y0, x, y);
        p.x = x; p.y = y; p.ix = ix; p.iy = iy;
        return m;
      }
      if (fr && reg[iy * nx + ix] === fr) W.fluP[gI] += t * (p.first && ptW ? ptWeight(x, y) : wgt);
      tau -= mu * t;""")

# photon history: weights, kerma, cut-off
rep("""  function photonHistory(W, p) {
    for (;;) {
      if (p.E < PCUT) {
        const m0 = W.mat[p.iy * W.nx + p.ix];
        if (m0) deposit(W, p.iy * W.nx + p.ix, m0, p.E, 0); else lose(W, p.E, 0);
        return;
      }
      const m = flyPhoton(W, p);
      if (m < 0) return;
      p.first = false;
      const M = MATS[m], E = p.E, cell = p.iy * W.nx + p.ix, r = rand(), pC = tab(M.pC, E);""",
"""  function photonHistory(W, p) {
    const ECUT = W.ecut, kerma = W.kerma;
    for (;;) {
      if (p.E < PCUT) {
        const c0 = p.iy * W.nx + p.ix, m0 = W.mat[c0];
        if (m0) { deposit(W, c0, m0, p.E, 0); if (kerma) kerma[c0] += p.E * wgt; } else lose(W, p.E, 0);
        return;
      }
      const m = flyPhoton(W, p);
      if (m < 0) return;
      if (p.first) { if (ptW) wgt = ptWeight(p.x, p.y); p.first = false; }
      const M = MATS[m], E = p.E, cell = p.iy * W.nx + p.ix, r = rand(), pC = tab(M.pC, E);""")
rep("""        p.E = E1;
        if (T > ECUT) {
          let eu = E * ou - E1 * p.u, ev = E * ov - E1 * p.v, ew = E * ow - E1 * p.w;
          const n = Math.sqrt(eu * eu + ev * ev + ew * ew) || 1;
          push(-1, T, p.x, p.y, p.ix, p.iy, eu / n, ev / n, ew / n, false);
        } else deposit(W, cell, m, T, 1);""",
"""        p.E = E1;
        if (kerma) kerma[cell] += T * wgt;
        if (T > ECUT) {
          let eu = E * ou - E1 * p.u, ev = E * ov - E1 * p.v, ew = E * ow - E1 * p.w;
          const n = Math.sqrt(eu * eu + ev * ev + ew * ew) || 1;
          push(-1, T, p.x, p.y, p.ix, p.iy, eu / n, ev / n, ew / n, false, cell);
        } else deposit(W, cell, m, T, 1);""")
rep("""        if (Tm > ECUT) push(-1, Tm, p.x, p.y, p.ix, p.iy, b.u, b.v, b.w, false); else deposit(W, cell, m, Tm, 1);
        push(1, Tp, p.x, p.y, p.ix, p.iy, a.u, a.v, a.w, false);     // positrons always tracked: they annihilate
        return;""",
"""        if (kerma) kerma[cell] += Tsum * wgt;
        if (Tm > ECUT) push(-1, Tm, p.x, p.y, p.ix, p.iy, b.u, b.v, b.w, false, cell); else deposit(W, cell, m, Tm, 1);
        push(1, Tp, p.x, p.y, p.ix, p.iy, a.u, a.v, a.w, false, cell);     // positrons always tracked: they annihilate
        return;""")
rep("""        if (E > ECUT) push(-1, E, p.x, p.y, p.ix, p.iy, p.u, p.v, p.w, false); else deposit(W, cell, m, E, 1);
        return;""",
"""        if (kerma) kerma[cell] += E * wgt;
        if (E > ECUT) push(-1, E, p.x, p.y, p.ix, p.iy, p.u, p.v, p.w, false, cell); else deposit(W, cell, m, E, 1);
        return;""")

# charged history
rep("""    const sp = pos ? 2 : 1, rest = pos ? 2 * ME : 0, sgn = pos ? 1 : -1;
    let x = p.x, y = p.y, ix = p.ix, iy = p.iy, E = p.E, turn = 0;
    for (let guard = 0; guard < 400000 && E > ECUT; guard++) {
      const cell = iy * nx + ix, m = mat[cell];
      if (m === COL) { deposit(W, cell, COL, E + rest, sp); return; }
      const u = p.u, v = p.v;
      let tl = Infinity, kind = 0;                           // 0 boundary, 1 step limit, 2 bremsstrahlung
      let M = null, gI = 0, gF = 0, S = 0;""",
"""    const sp = pos ? 2 : 1, rest = pos ? 2 * ME : 0, sgn = pos ? 1 : -1;
    const ECUT = W.ecut, fr = W.fluReg, reg = W.reg, prim = p.first && ptW !== null;
    let x = p.x, y = p.y, ix = p.ix, iy = p.iy, E = p.E, turn = 0;
    for (let guard = 0; guard < 400000 && E > ECUT; guard++) {
      const cell = iy * nx + ix, m = mat[cell];
      if (prim) wgt = ptWeight(x, y);
      if (m === COL) { collect(W, cell, E, p.u, 1); deposit(W, cell, COL, E + rest, sp); return; }
      const u = p.u, v = p.v;
      let tl = Infinity, kind = 0;                           // 0 boundary, 1 step limit, 2 bremsstrahlung
      let M = null, gI = 0, gF = 0, S = 0, rRef = 0;""")
rep("""        const tM = M.x0cm * (TH_MAX * bp / 13.6) * (TH_MAX * bp / 13.6);
        if (tM < tl) tl = tM;
        const sg = M.sig[gI] + gF * (M.sig[gI + 1] - M.sig[gI]);""",
"""        const tM = M.x0cm * (TH_MAX * bp / 13.6) * (TH_MAX * bp / 13.6);
        if (tM < tl) tl = tM;
        rRef = tl / M.x0cm;                                  // the step physics allows, in radiation lengths
        const sg = M.sig[gI] + gF * (M.sig[gI + 1] - M.sig[gI]);""")
rep("""      if (t === Infinity) { lose(W, E + rest, sp); return; } // along z in empty space
      let xn = x + cu * t, yn = y + cv * t;
      if (m) { const dE = S * t; deposit(W, cell, m, dE, sp); E -= dE; }""",
"""      if (t === Infinity) { lose(W, E + rest, sp); return; } // along z in empty space
      let xn = x + cu * t, yn = y + cv * t;
      if (fr && reg[cell] === fr) W.fluE[m ? gI : gi(E) | 0] += t * wgt;
      if (m) { const dE = S * t; deposit(W, cell, m, dE, sp); E -= dE; }""")
rep("""      if (turn > TURN_MAX) { W.trapped += E + rest; return; }
      if (m && t > 0) {
        // multiple scattering over this step (Highland width)
        const pc2 = E * (E + 2 * ME), bp = pc2 / (E + ME), b2 = pc2 / ((E + ME) * (E + ME));
        const r = t / M.x0cm;
        let corr = 1 + 0.038 * Math.log(r / (b2 > 1e-6 ? b2 : 1e-6));
        if (corr < 0.25) corr = 0.25;
        const th0 = 13.6 / bp * Math.sqrt(r) * corr;""",
"""      if (turn > TURN_MAX) { W.trapped += (E + rest) * wgt; return; }
      if (m && t > 0) {
        // Multiple scattering over this step (Highland width). The logarithm is taken at the step that physics
        // allows, not at the step actually taken, so cutting a step at a cell edge does not change the scattering
        // per centimetre: the result does not depend on the grid, and a gas scatters like its liquid per gram.
        const pc2 = E * (E + 2 * ME), bp = pc2 / (E + ME), b2 = pc2 / ((E + ME) * (E + ME));
        const r = t / M.x0cm;
        let corr = 1 + 0.038 * Math.log(rRef / (b2 > 1e-6 ? b2 : 1e-6));
        if (corr < 0.25) corr = 0.25;
        const th0 = 13.6 / bp * Math.sqrt(r) * corr;""")
rep("""          E -= k;
          push(0, k, x, y, ix, iy, ph.u, ph.v, ph.w, false);""",
"""          E -= k;
          if (W.krad && p.kc >= 0) W.krad[p.kc] += k * wgt;
          push(0, k, x, y, ix, iy, ph.u, ph.v, ph.w, false);""")

# proton history
rep("""    let x = p.x, y = p.y, ix = p.ix, iy = p.iy, E = p.E, turn = 0;
    for (let guard = 0; guard < 200000 && E > HCUT; guard++) {
      const cell = iy * nx + ix, m = mat[cell];
      if (m === COL) { deposit(W, cell, COL, E, 3); return; }
      const u = p.u, v = p.v;
      let tl = Infinity, kind = 0, M = null, R = 0;          // 0 boundary, 1 step limit, 2 nuclear, 3 end of range
      if (m) {
        M = MATS[m];
        R = ptab(M.pRange, E);
        tl = 0.2 * R + 0.002; kind = 1;""",
"""    const prim = p.first && ptW !== null;
    let x = p.x, y = p.y, ix = p.ix, iy = p.iy, E = p.E, turn = 0;
    for (let guard = 0; guard < 200000 && E > HCUT; guard++) {
      const cell = iy * nx + ix, m = mat[cell];
      if (prim) wgt = ptWeight(x, y);
      if (m === COL) { deposit(W, cell, COL, E, 3); return; }
      const u = p.u, v = p.v;
      let tl = Infinity, kind = 0, M = null, R = 0, rRef = 0;   // 0 boundary, 1 step limit, 2 nuclear, 3 end of range
      if (m) {
        M = MATS[m];
        R = ptab(M.pRange, E);
        tl = 0.2 * R + 0.002; kind = 1;
        rRef = tl / M.x0cm;""")
rep("""      if (turn > TURN_MAX) { W.trapped += E; return; }
      if (m && t > 0 && E > HCUT) {
        const pc2 = E * (E + 2 * MP), bp = pc2 / (E + MP), b2 = pc2 / ((E + MP) * (E + MP));
        const r = t / M.x0cm;
        let corr = 1 + 0.038 * Math.log(r / (b2 > 1e-6 ? b2 : 1e-6));""",
"""      if (turn > TURN_MAX) { W.trapped += E * wgt; return; }
      if (m && t > 0 && E > HCUT) {
        const pc2 = E * (E + 2 * MP), bp = pc2 / (E + MP), b2 = pc2 / ((E + MP) * (E + MP));
        const r = t / M.x0cm;
        let corr = 1 + 0.038 * Math.log(rRef / (b2 > 1e-6 ? b2 : 1e-6));""")
rep("W.nuc += rem * (1 - NUC_LOCAL);", "W.nuc += rem * (1 - NUC_LOCAL) * wgt;")

# run: point-source beams and weights
rep("""    const specScale = W.specMax > 0 ? NSPEC / W.specMax : 0;
    for (let k = 0; k < n; k++) {""",
"""    const specScale = W.specMax > 0 ? NSPEC / W.specMax : 0;
    ptW = W.pt || null;
    for (let k = 0; k < n; k++) {
      wgt = 1;""")
rep("""      if (beam.iso) { const c = 2 * rand() - 1, s = Math.sqrt(1 - c * c), phi = 2 * Math.PI * rand(); u = s * Math.cos(phi); v = s * Math.sin(phi); w = c; }
      else {""",
"""      if (beam.iso) { const c = 2 * rand() - 1, s = Math.sqrt(1 - c * c), phi = 2 * Math.PI * rand(); u = s * Math.cos(phi); v = s * Math.sin(phi); w = c; }
      else if (beam.pt) {
        // A point source at beam.pt, which may lie off the bench. The beam enters at x = beam.x, where it is
        // beam.width wide about beam.y. With a source of width spot (sigma) and a collimator at scd from it,
        // the edge of the field gets its geometric penumbra.
        const ps = beam.pt, L = beam.x - ps.x, half = (beam.width || 0) / 2;
        let ys = ps.y, ye = beam.y + (2 * rand() - 1) * half;
        if (ps.spot > 0 && ps.scd > 0 && ps.scd < L) {
          const mg = 3 * ps.spot * (L - ps.scd) / ps.scd, ac = half * ps.scd / L, yc0 = ps.y + (beam.y - ps.y) * ps.scd / L;
          for (let tr = 0; tr < 60; tr++) {
            ys = ps.y + ps.spot * gauss();
            ye = beam.y + (2 * rand() - 1) * (half + mg);
            if (Math.abs(ys + (ye - ys) * ps.scd / L - yc0) <= ac) break;
          }
        }
        const dy = ye - ys, nrm = Math.sqrt(L * L + dy * dy);
        u = L / nrm; v = dy / nrm; y = ye;
      }
      else {""")

# tallies that add
rep("""  const SUMS = ['edep', 'matE', 'esc', 'cur', 'sum', 'sum2', 'hits', 'full', 'spec', 'tagIn', 'tagN'];""",
"""  const SUMS = ['edep', 'matE', 'esc', 'cur', 'sum', 'sum2', 'hits', 'full', 'spec', 'tagIn', 'tagN', 'fluE', 'fluP', 'cspec'];
  const OPTIONAL = ['kerma', 'krad', 'colN', 'colE'];""")
rep("""    for (const k of SUMS) t[k] = W[k].slice();
    for (const k of NUMS) t[k] = W[k];
    return t;""",
"""    for (const k of SUMS) t[k] = W[k].slice();
    for (const k of OPTIONAL) if (W[k]) t[k] = W[k].slice();
    for (const k of NUMS) t[k] = W[k];
    return t;""")
rep("""    for (const k of SUMS) { const a = W[k], b = t[k]; for (let i = 0; i < a.length; i++) a[i] += b[i]; }
    for (const k of NUMS) W[k] += t[k];""",
"""    for (const k of SUMS) { const a = W[k], b = t[k]; for (let i = 0; i < a.length; i++) a[i] += b[i]; }
    for (const k of OPTIONAL) if (W[k] && t[k]) { const a = W[k], b = t[k]; for (let i = 0; i < a.length; i++) a[i] += b[i]; }
    for (const k of NUMS) W[k] += t[k];""")
rep("""    EGRID: EGRID, PGRID: PGRID, BATCH: BATCH, NREG: NREG, NCH: NCH, NTAG: NTAG, NSPEC: NSPEC, KAPPA: KAPPA,""",
"""    EGRID: EGRID, PGRID: PGRID, BATCH: BATCH, NREG: NREG, NCH: NCH, NTAG: NTAG, NSPEC: NSPEC, NCS: NCS, NG: NG, KAPPA: KAPPA,
    gi: gi,""")
io.open(p, 'w', encoding='utf-8', newline='\n').write(s)
print('patched', len(s))
