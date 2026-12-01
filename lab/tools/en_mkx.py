# Builds tools/en_engine_x.js, the experimental engine with switches, from src/engine.js.
# Every switch is off by default, so with no options it must reproduce src/engine.js exactly.
import io, sys, os
here = os.path.dirname(os.path.abspath(__file__))
s = io.open(os.path.join(here, '..', 'src', 'engine.js'), encoding='utf8', newline='').read()
n0 = len(s)
def rep(a, b, count=1):
    global s
    if s.count(a) != count:
        sys.exit('pattern found %d times, expected %d: %r' % (s.count(a), count, a[:70]))
    s = s.replace(a, b)

# 1. constants that the experiments change
rep("  const KC = 0.010; ", "  const OPT = root.EN_OPTS || {};\n  const KC = OPT.KC !== undefined ? OPT.KC : 0.010; ")
rep("  const DCUT = 0.030; ", "  const DCUT = OPT.DCUT !== undefined ? OPT.DCUT : 0.030; ")
rep("  const F_ELOSS = 0.08; ", "  const F_ELOSS = OPT.F_ELOSS !== undefined ? OPT.F_ELOSS : 0.08; ")

# 2. world fields
rep("pt: null, ecut: ECUT, thMax: TH_MAX,", "pt: null, xp: null, near: null, diag: null, ecut: ECUT, thMax: TH_MAX,")

# 3. the distance map and the switches
rep("  function chargedHistory(W, p) {\n", """  // Chebyshev distance, in cells, from each cell to the nearest cell that holds another material (255: none near)
  function buildNear(W) {
    const nx = W.nx, ny = W.ny, mat = W.mat, n = nx * ny;
    const d = (W.near && W.near.length === n) ? W.near : (W.near = new Uint8Array(n));
    for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) {
      const c = iy * nx + ix, m = mat[c];
      let v = 255;
      for (let jy = iy > 0 ? iy - 1 : 0; jy <= iy + 1 && jy < ny; jy++) for (let jx = ix > 0 ? ix - 1 : 0; jx <= ix + 1 && jx < nx; jx++) if (mat[jy * nx + jx] !== m) v = 1;
      d[c] = v;
    }
    for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) {
      const c = iy * nx + ix;
      let v = d[c];
      if (ix > 0 && d[c - 1] + 1 < v) v = d[c - 1] + 1;
      if (iy > 0) {
        if (d[c - nx] + 1 < v) v = d[c - nx] + 1;
        if (ix > 0 && d[c - nx - 1] + 1 < v) v = d[c - nx - 1] + 1;
        if (ix < nx - 1 && d[c - nx + 1] + 1 < v) v = d[c - nx + 1] + 1;
      }
      d[c] = v;
    }
    for (let iy = ny - 1; iy >= 0; iy--) for (let ix = nx - 1; ix >= 0; ix--) {
      const c = iy * nx + ix;
      let v = d[c];
      if (ix < nx - 1 && d[c + 1] + 1 < v) v = d[c + 1] + 1;
      if (iy < ny - 1) {
        if (d[c + nx] + 1 < v) v = d[c + nx] + 1;
        if (ix < nx - 1 && d[c + nx + 1] + 1 < v) v = d[c + nx + 1] + 1;
        if (ix > 0 && d[c + nx - 1] + 1 < v) v = d[c + nx - 1] + 1;
      }
      d[c] = v;
    }
    return d;
  }
  const XP0 = {};

  function chargedHistory(W, p) {
    const xp = W.xp || XP0, noScat = xp.noScat === true, noRR = xp.noRR === true, noPLC = xp.noPLC === true;
    const nearK2 = xp.nearK ? xp.nearK * xp.nearK : 0, nearF = xp.nearF || 0.01, nearP = xp.nearP || 0, near = W.near, dg = W.diag;
    const hingeOn = xp.hinge === true;
""")

# range rejection switch
rep("        if (rg[gI] + gF * (rg[gI + 1] - rg[gI]) < dmin) break;", "        if (!noRR && rg[gI] + gF * (rg[gI + 1] - rg[gI]) < dmin) break;")

# the interface restriction: after kq, before the discrete distances
rep("        kq = (13.6 / bp) * (13.6 / bp) * c0 * c0 / M.x0cm;\n", """        kq = (13.6 / bp) * (13.6 / bp) * c0 * c0 / M.x0cm;
        if (nearK2 > 0) {
          const nc = near[cell];
          let dI;
          if (nc > 1) dI = (nc - 1) * h + dmin;
          else {
            dI = Infinity;
            const fx = x - ix * h, gx2 = (ix + 1) * h - x, fy = y - iy * h, gy2 = (iy + 1) * h - y;
            const L = ix > 0, R = ix < nx - 1, D = iy > 0, U = iy < ny - 1;
            if (L && mat[cell - 1] !== m) dI = fx;
            if (R && mat[cell + 1] !== m && gx2 < dI) dI = gx2;
            if (D && mat[cell - nx] !== m && fy < dI) dI = fy;
            if (U && mat[cell + nx] !== m && gy2 < dI) dI = gy2;
            let c;
            if (L && D && mat[cell - nx - 1] !== m) { c = Math.sqrt(fx * fx + fy * fy); if (c < dI) dI = c; }
            if (R && D && mat[cell - nx + 1] !== m) { c = Math.sqrt(gx2 * gx2 + fy * fy); if (c < dI) dI = c; }
            if (L && U && mat[cell + nx - 1] !== m) { c = Math.sqrt(fx * fx + gy2 * gy2); if (c < dI) dI = c; }
            if (R && U && mat[cell + nx + 1] !== m) { c = Math.sqrt(gx2 * gx2 + gy2 * gy2); if (c < dI) dI = c; }
          }
          let tI;
          if (nearP === 1) tI = dI * xp.nearK;                   // step proportional to the distance
          else { const lim = 3 * dI * dI / (nearK2 * kq); tI = lim < tl * tl * tl ? Math.cbrt(lim) : tl; }
          if (tI < tl) { const tmin = nearF * tl; tl = tI < tmin ? tmin : tI; if (dg) dg.cut++; }
        }
        if (noPLC) kq = 0;
""")

# diagnostics on the continuous loss
rep("        deposit(W, cell, m, dEs, sp); E -= dEs;\n", """        deposit(W, cell, m, dEs, sp); E -= dEs;
        if (dg) {
          dg.steps++;
          const r = reg[cell];
          if (r === 1 || r === 2) { let b = ((cu < 0 ? -cu : cu) * dg.nu) | 0; if (b >= dg.nu) b = dg.nu - 1; dg.byU[(r - 1) * dg.nu + b] += dEs; dg.len[(r - 1) * dg.nu + b] += t * M.rho; }
        }
""")
# scattering switch
rep("        rotate(p, Math.cos(th < 3.1 ? th : 3.1), 2 * Math.PI * rand());\n        if (kind === 2 && E > KC) {",
    "        if (!noScat) rotate(p, Math.cos(th < 3.1 ? th : 3.1), 2 * Math.PI * rand());\n        if (kind === 2 && E > KC) {")
# local deposits
rep("          if (Wd > ECUT) push(-1, Wd, x, y, ix, iy, dl.u, dl.v, dl.w, false, p.kc); else deposit(W, cell, m, Wd, 1);",
    "          if (Wd > ECUT) push(-1, Wd, x, y, ix, iy, dl.u, dl.v, dl.w, false, p.kc); else { deposit(W, cell, m, Wd, 1); if (dg && (reg[cell] === 1 || reg[cell] === 2)) dg.loc[reg[cell] - 1] += Wd; }")
rep("    if (m) deposit(W, cell, m, E, sp); else lose(W, E, sp);\n    if (pos) {",
    "    if (m) deposit(W, cell, m, E, sp); else lose(W, E, sp);\n    if (dg && m && (reg[cell] === 1 || reg[cell] === 2)) dg.loc[reg[cell] - 1] += E;\n    if (pos) {")

# 3b. scattering as kicks at random points along the path (xp.pk): no kick at a cell edge, no path-length correction
rep("    const hingeOn = xp.hinge === true;\n", """    const pk = xp.pk === true, pkCapGas = xp.pkCapGas || 0, pkCapNear = xp.pkCapNear || 0, pkNearN = xp.pkNearN || 1, pkHard = xp.pkHard || 0, pkMid = xp.pkMid === true, pkRay = xp.pkRay === true;
    let lam = 0, stK = 0, sgK = 0;
""")
rep("        if (st > 0) { const tB = -Math.log(rand()) / st; if (tB < tl) { tl = tB; kind = rand() * st < sg ? 2 : 3; } }\n",
"""        if (pk) {
          lam = tl;                                            // mean path between kicks
          if (pkCapGas > 0 && M.gas && pkCapGas < lam) lam = pkCapGas;
          if (pkCapNear > 0 && near[cell] <= pkNearN && pkCapNear < lam) lam = pkCapNear;
          kq = 0;                                              // the kinked path is the path: nothing to correct
          stK = 1 / lam + st; sgK = sg;
          tl = -Math.log(rand()) / stK; kind = 6;              // 6: an event whose kind is drawn if the flight ends there
          if (pkHard > 0) { const tc = pkHard * F_ELOSS * E / S; if (tc < tl) { tl = tc; kind = 1; } }
        } else
        if (st > 0) { const tB = -Math.log(rand()) / st; if (tB < tl) { tl = tB; kind = rand() * st < sg ? 2 : 3; } }
""")
rep("""        const Em = E + 0.5 * dEs, pc2 = Em * (Em + 2 * ME), bp = pc2 / (Em + ME), b2 = pc2 / ((Em + ME) * (Em + ME));
        const r = t / M.x0cm;
        let corr = 1 + 0.038 * Math.log(rRef / (b2 > 1e-6 ? b2 : 1e-6));
        if (corr < 0.25) corr = 0.25;
        const th0 = 13.6 / bp * Math.sqrt(r) * corr;
        const th = th0 * Math.sqrt(-2 * Math.log(rand()));
        if (!noScat) rotate(p, Math.cos(th < 3.1 ? th : 3.1), 2 * Math.PI * rand());
""", """        if (pk) {
          if (kind === 6) {
            const rk = rand() * stK - 1 / lam;
            if (rk >= 0) kind = rk < sgK ? 2 : 3;
            else if (E > ECUT) {
              const Em = pkMid ? E + 0.5 * dEs : E, pc2 = Em * (Em + 2 * ME), bp = pc2 / (Em + ME), b2 = pc2 / ((Em + ME) * (Em + ME));
              let corr = 1 + 0.038 * Math.log(rRef / (b2 > 1e-6 ? b2 : 1e-6));
              if (corr < 0.25) corr = 0.25;
              const a = (13.6 / bp) * (13.6 / bp) * (lam / M.x0cm) * corr * corr;      // squared width of the kick
              if (dg) dg.kicks++;
              if (pkRay) { const th = Math.sqrt(-2 * a * Math.log(rand())); rotate(p, Math.cos(th < 3.1 ? th : 3.1), 2 * Math.PI * rand()); }
              else { let ct = 1 + a * Math.log(rand()); if (ct < -1) ct = -1; rotate(p, ct, 2 * Math.PI * rand()); }
            }
          }
        } else {
        const Em = E + 0.5 * dEs, pc2 = Em * (Em + 2 * ME), bp = pc2 / (Em + ME), b2 = pc2 / ((Em + ME) * (Em + ME));
        const r = t / M.x0cm;
        let corr = 1 + 0.038 * Math.log(rRef / (b2 > 1e-6 ? b2 : 1e-6));
        if (corr < 0.25) corr = 0.25;
        const th0 = 13.6 / bp * Math.sqrt(r) * corr;
        const th = th0 * Math.sqrt(-2 * Math.log(rand()));
        if (!noScat) rotate(p, Math.cos(th < 3.1 ? th : 3.1), 2 * Math.PI * rand());
        }
""")

# 4. run(): the map
rep("    ptW = W.pt || null;\n", "    ptW = W.pt || null;\n    if (W.xp && W.xp.nearK) buildNear(W);\n")
# 5. exports
rep("    muAt: muAt, kleinNishina: kleinNishina,\n", "    muAt: muAt, kleinNishina: kleinNishina, buildNear: buildNear, F_ELOSS: F_ELOSS,\n")
io.open(os.path.join(here, 'en_engine_x.js'), 'w', encoding='utf8', newline='').write(s)
print('en_engine_x.js written:', n0, '->', len(s), 'chars')
