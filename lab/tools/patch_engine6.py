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

# the longest path an electron can still travel: with no delta ray and no hard photon, only the continuous loss
rep("""    // protons: stopping power (MeV/cm), residual range (cm) and the straggling constant (MeV2/cm)""",
"""    // The longest path still possible (cm): continuous losses only, as if no delta ray or hard photon were emitted.
    // Range rejection must use this and not the mean range, or it would stop the few electrons that go furthest.
    m.rmaxE = new Float64Array(NG); m.rmaxP = new Float64Array(NG);
    m.rmaxE[0] = EGRID[0] / m.sContE[0] / 2; m.rmaxP[0] = EGRID[0] / m.sContP[0] / 2;
    for (let i = 1; i < NG; i++) {
      m.rmaxE[i] = m.rmaxE[i - 1] + (EGRID[i] - EGRID[i - 1]) * 0.5 * (1 / m.sContE[i] + 1 / m.sContE[i - 1]);
      m.rmaxP[i] = m.rmaxP[i - 1] + (EGRID[i] - EGRID[i - 1]) * 0.5 * (1 / m.sContP[i] + 1 / m.sContP[i - 1]);
    }

    // protons: stopping power (MeV/cm), residual range (cm) and the straggling constant (MeV2/cm)""")

rep("""        if (M.range[gI] + gF * (M.range[gI + 1] - M.range[gI]) < dmin) break;
        const sa = pos ? M.sContP : M.sContE;""",
"""        const rg = pos ? M.rmaxP : M.rmaxE;
        if (rg[gI] + gF * (rg[gI + 1] - rg[gI]) < dmin) break;
        const sa = pos ? M.sContP : M.sContE;""")

# energy loss and scattering at the energy in the middle of the step
rep("""      let xn = x + cu * g, yn = y + cv * g;
      if (fr && reg[cell] === fr) W.fluE[m ? gI : gi(E) | 0] += t * wgt;
      if (m) { const dE = S * t; deposit(W, cell, m, dE, sp); E -= dE; }""",
"""      let xn = x + cu * g, yn = y + cv * g, dEs = 0;
      if (fr && reg[cell] === fr) W.fluE[m ? gI : gi(E) | 0] += t * wgt;
      if (m) {
        // the stopping power at the energy in the middle of the step, so a long step loses what many short ones would
        const half = 0.5 * S * t;
        if (half > 0.004 * E) { const sa = pos ? M.sContP : M.sContE, gm = gi(E - half), im = gm | 0; S = sa[im] + (gm - im) * (sa[im + 1] - sa[im]); }
        dEs = S * t;
        if (dEs > E) dEs = E;
        deposit(W, cell, m, dEs, sp); E -= dEs;
      }""")
rep("""        const pc2 = E * (E + 2 * ME), bp = pc2 / (E + ME), b2 = pc2 / ((E + ME) * (E + ME));
        const r = t / M.x0cm;
        let corr = 1 + 0.038 * Math.log(rRef / (b2 > 1e-6 ? b2 : 1e-6));
        if (corr < 0.25) corr = 0.25;
        const th0 = 13.6 / bp * Math.sqrt(r) * corr;""",
"""        const Em = E + 0.5 * dEs, pc2 = Em * (Em + 2 * ME), bp = pc2 / (Em + ME), b2 = pc2 / ((Em + ME) * (Em + ME));
        const r = t / M.x0cm;
        let corr = 1 + 0.038 * Math.log(rRef / (b2 > 1e-6 ? b2 : 1e-6));
        if (corr < 0.25) corr = 0.25;
        const th0 = 13.6 / bp * Math.sqrt(r) * corr;""")
io.open(p, 'w', encoding='utf-8', newline='\n').write(s)
print('patched', len(s))
