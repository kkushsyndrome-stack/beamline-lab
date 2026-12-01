import sys, io
p = 'lab/src/engine.js'
s = io.open(p, encoding='utf-8').read()

def rep(old, new, n=1):
    global s
    c = s.count(old)
    if c != n:
        print('COUNT', c, 'for:', old[:90].replace('\n', ' | '))
        sys.exit(1)
    s = s.replace(old, new)

rep("      pt: null, ecut: ECUT, mirrorY: false,", "      pt: null, ecut: ECUT, thMax: TH_MAX, mirrorY: false,")

rep("""    const ECUT = W.ecut, fr = W.fluReg, reg = W.reg, prim = p.first && ptW !== null;
    let x = p.x, y = p.y, ix = p.ix, iy = p.iy, E = p.E, turn = 0;""",
"""    const ECUT = W.ecut, fr = W.fluReg, reg = W.reg, prim = p.first && ptW !== null, TH = W.thMax;
    let x = p.x, y = p.y, ix = p.ix, iy = p.iy, E = p.E, turn = 0;""")
rep("      let M = null, gI = 0, gF = 0, S = 0, rRef = 0;", "      let M = null, gI = 0, gF = 0, S = 0, rRef = 0, kq = 0;")
rep("""        const tM = M.x0cm * (TH_MAX * bp / 13.6) * (TH_MAX * bp / 13.6);
        if (tM < tl) tl = tM;
        rRef = tl / M.x0cm;                                  // the step physics allows, in radiation lengths""",
"""        const tM = M.x0cm * (TH * bp / 13.6) * (TH * bp / 13.6);
        if (tM < tl) tl = tM;
        rRef = tl / M.x0cm;                                  // the step physics allows, in radiation lengths
        // growth of the squared scattering width per centimetre of path, for the path-length correction
        let c0 = 1 + 0.038 * Math.log(rRef * (E + ME) * (E + ME) / (pc * pc));
        if (c0 < 0.25) c0 = 0.25;
        kq = (13.6 / bp) * (13.6 / bp) * c0 * c0 / M.x0cm;""")
rep("""      let cu = u, cv = v, tx, ty, t;
      if (kap !== 0) {
        let L = tl;
        for (let pass = 0; ; pass++) {
          const a = 0.5 * kap * L, ca = Math.cos(a), sa = Math.sin(a);
          cu = u * ca + v * sa; cv = v * ca - u * sa;
          tx = cu > 0 ? ((ix + 1) * h - x) / cu : (cu < 0 ? (ix * h - x) / cu : Infinity);
          ty = cv > 0 ? ((iy + 1) * h - y) / cv : (cv < 0 ? (iy * h - y) / cv : Infinity);
          const tb = tx < ty ? tx : ty;
          if (tb >= tl) { t = tl; break; }
          if (pass) { t = tb; kind = 0; break; }
          L = tb;
        }
      } else {
        tx = u > 0 ? ((ix + 1) * h - x) / u : (u < 0 ? (ix * h - x) / u : Infinity);
        ty = v > 0 ? ((iy + 1) * h - y) / v : (v < 0 ? (iy * h - y) / v : Infinity);
        const tb = tx < ty ? tx : ty;
        if (tb < tl) { t = tb; kind = 0; } else t = tl;
      }
      if (t === Infinity) { lose(W, E + rest, sp); return; } // along z in empty space
      let xn = x + cu * t, yn = y + cv * t;""",
"""      // t is the path travelled in this step and g the straight distance it covers
      let cu = u, cv = v, tx, ty, t, g;
      if (kap !== 0) {
        let L = tl;
        for (let pass = 0; ; pass++) {
          const a = 0.5 * kap * L, ca = Math.cos(a), sa = Math.sin(a);
          cu = u * ca + v * sa; cv = v * ca - u * sa;
          tx = cu > 0 ? ((ix + 1) * h - x) / cu : (cu < 0 ? (ix * h - x) / cu : Infinity);
          ty = cv > 0 ? ((iy + 1) * h - y) / cv : (cv < 0 ? (iy * h - y) / cv : Infinity);
          const tb = tx < ty ? tx : ty;
          if (tb >= tl) { t = tl; break; }
          if (pass) { t = tb; kind = 0; break; }
          L = tb;
        }
        g = t;
      } else {
        tx = u > 0 ? ((ix + 1) * h - x) / u : (u < 0 ? (ix * h - x) / u : Infinity);
        ty = v > 0 ? ((iy + 1) * h - y) / v : (v < 0 ? (iy * h - y) / v : Infinity);
        const tb = tx < ty ? tx : ty;
        // A scattered path is longer than the straight line joining its ends: over a path t the particle
        // advances t (1 - kq t / 2) on average. Without this the step would carry it too far.
        const gl = kq > 0 ? tl * (1 - 0.5 * kq * tl) : tl;
        if (tb < gl) {
          g = tb; kind = 0;
          const q = kq * tb;
          t = q < 1e-4 ? tb * (1 + 0.5 * q) : (1 - Math.sqrt(1 - 2 * q)) / kq;
        } else { g = gl; t = tl; }
      }
      if (t === Infinity) { lose(W, E + rest, sp); return; } // along z in empty space
      let xn = x + cu * g, yn = y + cv * g;""")
io.open(p, 'w', encoding='utf-8', newline='\n').write(s)
print('patched', len(s))
