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

# world fields
rep("      pt: null, ecut: ECUT, fluReg: 0,", "      pt: null, ecut: ECUT, mirrorY: false, fanoCum: null, fluReg: 0,")
rep("""   * the top of the collector spectra and the smallest direction cosine along +x that counts. */""",
"""   * the top of the collector spectra and the smallest direction cosine along +x that counts; W.mirrorY makes
   * the top and bottom edges of the bench mirrors, so a layered scene behaves as if it were infinitely wide
   * (not meaningful with a magnetic field). */""")

# photons: mirror edges
rep("    const h = W.h, nx = W.nx, ny = W.ny, mat = W.mat, u = p.u, v = p.v, fr = W.fluReg, reg = W.reg;",
    "    const h = W.h, nx = W.nx, ny = W.ny, mat = W.mat, u = p.u, fr = W.fluReg, reg = W.reg, mir = W.mirrorY;\n    let v = p.v;")
rep("""      else { x += u * t; if (v > 0) { iy++; y = iy * h; } else { y = iy * h; iy--; } }
      if (ix < 0 || ix >= nx || iy < 0 || iy >= ny) {
        if (W.trace) W.trace(0, x0, y0, x, y);""",
"""      else { x += u * t; if (v > 0) { iy++; y = iy * h; } else { y = iy * h; iy--; } }
      if (mir && (iy < 0 || iy >= ny)) { iy = iy < 0 ? 0 : ny - 1; v = -v; p.v = v; }
      if (ix < 0 || ix >= nx || iy < 0 || iy >= ny) {
        if (W.trace) W.trace(0, x0, y0, x, y);""")

# electrons and positrons: mirror edges
rep("""      if (ix < 0 || ix >= nx || iy < 0 || iy >= ny) { leave(W, ix, iy, E + rest, sp); return; }""",
"""      if (W.mirrorY && (iy < 0 || iy >= ny)) { iy = iy < 0 ? 0 : ny - 1; p.v = -p.v; }
      if (ix < 0 || ix >= nx || iy < 0 || iy >= ny) { leave(W, ix, iy, E + rest, sp); return; }""")
# protons: mirror edges
rep("""      if (ix < 0 || ix >= nx || iy < 0 || iy >= ny) { leave(W, ix, iy, E, 3); return; }""",
"""      if (W.mirrorY && (iy < 0 || iy >= ny)) { iy = iy < 0 ? 0 : ny - 1; p.v = -p.v; }
      if (ix < 0 || ix >= nx || iy < 0 || iy >= ny) { leave(W, ix, iy, E, 3); return; }""")

# the Fano source: particles born uniformly per unit mass, in all directions
rep("""      let u, v, w = 0, x = beam.x, y = beam.y;
      if (beam.iso) {""",
"""      let u, v, w = 0, x = beam.x, y = beam.y;
      if (beam.fano) {
        // born anywhere, with a chance proportional to the mass there, in any direction (the source of a Fano test)
        if (!W.fanoCum) {
          const c = new Float64Array(W.nx * W.ny);
          let a = 0;
          for (let i = 0; i < c.length; i++) { a += MATS[W.mat[i]].rho; c[i] = a; }
          W.fanoCum = c;
        }
        const c = W.fanoCum, r = rand() * c[c.length - 1];
        let lo = 0, hi = c.length - 1;
        while (lo < hi) { const mid = (lo + hi) >> 1; if (c[mid] < r) lo = mid + 1; else hi = mid; }
        x = ((lo % W.nx) + rand()) * h; y = (((lo / W.nx) | 0) + rand()) * h;
        const cz = 2 * rand() - 1, sz = Math.sqrt(1 - cz * cz), phi = 2 * Math.PI * rand();
        u = sz * Math.cos(phi); v = sz * Math.sin(phi); w = cz;
      }
      else if (beam.iso) {""")
io.open(p, 'w', encoding='utf-8', newline='\n').write(s)
print('patched', len(s))
