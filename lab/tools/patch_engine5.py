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

# header
rep(""" *   Electrons continuous slowing down with the Bethe collision stopping power (ICRU 37 form) and the
 *             Sternheimer-Peierls density effect; discrete bremsstrahlung from the screened
 *             Bethe-Heitler cross-section with a Coulomb correction; Gaussian multiple scattering
 *             (Highland). No delta rays and no energy-loss straggling.
 *   Positrons as electrons with the positron collision formula; two 0.511 MeV photons at rest.""",
""" *   Electrons collision losses from the Bethe formula (ICRU 37 form) with the Sternheimer-Peierls density
 *             effect: collisions that give an atomic electron more than DCUT are followed one by one as
 *             delta rays (Moller cross-section) and the rest is a continuous loss at the restricted
 *             stopping power; discrete bremsstrahlung from the screened Bethe-Heitler cross-section with
 *             a Coulomb correction; Gaussian multiple scattering (Highland) with a path-length correction.
 *             No energy-loss straggling below DCUT.
 *   Positrons as electrons with the positron collision formula and the Bhabha cross-section; two
 *             0.511 MeV photons at rest (no annihilation in flight).""")

rep("  const KC = 0.010;                      // bremsstrahlung photons below this are a continuous loss, MeV",
    "  const KC = 0.010;                      // bremsstrahlung photons below this are a continuous loss, MeV\n  const DCUT = 0.030;                    // collisions that transfer more than this make a delta ray, MeV")

# tables
rep("""    m.sColE = new Float64Array(NG); m.sColP = new Float64Array(NG); m.sRad = new Float64Array(NG);
    m.sContE = new Float64Array(NG); m.sContP = new Float64Array(NG); m.sig = new Float64Array(NG);""",
"""    m.sColE = new Float64Array(NG); m.sColP = new Float64Array(NG); m.sRad = new Float64Array(NG);
    m.sContE = new Float64Array(NG); m.sContP = new Float64Array(NG); m.sig = new Float64Array(NG);
    // restricted collision stopping power (MeV cm2/g) and the cross-section for delta rays (1/cm)
    m.lColE = new Float64Array(NG); m.lColP = new Float64Array(NG); m.sigDE = new Float64Array(NG); m.sigDP = new Float64Array(NG);""")
rep("""      m.sColE[i] = collisionStopping(T, m, false);
      m.sColP[i] = collisionStopping(T, m, true);
      m.sRad[i] = rad;                                       // MeV cm2/g
      m.sContE[i] = (m.sColE[i] + soft) * d.rho;             // MeV/cm, continuous part
      m.sContP[i] = (m.sColP[i] + soft) * d.rho;
      m.sig[i] = sig * d.rho;                                // cm-1""",
"""      m.sColE[i] = collisionStopping(T, m, false);
      m.sColP[i] = collisionStopping(T, m, true);
      m.sRad[i] = rad;                                       // MeV cm2/g
      // Collisions that transfer more than DCUT: their share of the stopping power and their cross-section,
      // from the Moller (electron) and Bhabha (positron) formulas integrated in closed form.
      let hE = 0, hP = 0, xE = 0, xP = 0;
      {
        const tau = T / ME, g1 = tau + 1, b2 = 1 - 1 / (g1 * g1), eta = DCUT / T, kz = K_COL * m.zOverA;
        if (eta < 0.5) {
          const a = (tau / g1) * (tau / g1), b = (2 * tau + 1) / (g1 * g1);
          hE = kz / b2 * (2 - Math.log(4 * eta * (1 - eta)) - 1 / (1 - eta)
            + (1 - b2) * (tau * tau / 8 - tau * tau * eta * eta / 2 - (2 * tau + 1) * (Math.LN2 + Math.log(1 - eta))));
          xE = kz / (b2 * T) * (1 / eta - 1 / (1 - eta) + a * (0.5 - eta) + b * Math.log(eta / (1 - eta)));
        }
        if (eta < 1) {
          const y = 1 / (tau + 2), y12 = 1 - 2 * y, B1 = 2 - y * y, B2 = y12 * (3 + y * y), B3 = y12 * y12 * (1 + y12), B4 = y12 * y12 * y12;
          hP = kz * (-Math.log(eta) / b2 - B1 * (1 - eta) + B2 * (1 - eta * eta) / 2 - B3 * (1 - eta * eta * eta) / 3 + B4 * (1 - eta * eta * eta * eta) / 4);
          xP = kz / T * ((1 / eta - 1) / b2 + B1 * Math.log(eta) + B2 * (1 - eta) - B3 * (1 - eta * eta) / 2 + B4 * (1 - eta * eta * eta) / 3);
        }
        if (hE < 0) hE = 0; if (hP < 0) hP = 0; if (xE < 0) xE = 0; if (xP < 0) xP = 0;
      }
      m.lColE[i] = m.sColE[i] - hE; m.lColP[i] = m.sColP[i] - hP;
      m.sContE[i] = (m.lColE[i] + soft) * d.rho;             // MeV/cm, continuous part
      m.sContP[i] = (m.lColP[i] + soft) * d.rho;
      m.sig[i] = sig * d.rho;                                // cm-1
      m.sigDE[i] = xE * d.rho; m.sigDP[i] = xP * d.rho;""")

# particles carry their weight
rep("stack.push({ q: q, E: E, x: x, y: y, ix: ix, iy: iy, u: u, v: v, w: w, first: first, kc: kc === undefined ? -1 : kc }); }",
    "stack.push({ q: q, E: E, x: x, y: y, ix: ix, iy: iy, u: u, v: v, w: w, first: first, kc: kc === undefined ? -1 : kc, wt: wgt }); }")
rep("""        const p = stack.pop();
        if (p.q === 0) photonHistory(W, p);""",
"""        const p = stack.pop();
        wgt = p.wt;
        if (p.q === 0) photonHistory(W, p);""")

# choosing the discrete event
rep("""        const sg = M.sig[gI] + gF * (M.sig[gI + 1] - M.sig[gI]);
        if (sg > 0) { const tB = -Math.log(rand()) / sg; if (tB < tl) { tl = tB; kind = 2; } }""",
"""        const sg = M.sig[gI] + gF * (M.sig[gI + 1] - M.sig[gI]), sdA = pos ? M.sigDP : M.sigDE;
        const st = sg + sdA[gI] + gF * (sdA[gI + 1] - sdA[gI]);
        if (st > 0) { const tB = -Math.log(rand()) / st; if (tB < tl) { tl = tB; kind = rand() * st < sg ? 2 : 3; } }""")
rep("      let tl = Infinity, kind = 0;                           // 0 boundary, 1 step limit, 2 bremsstrahlung\n      let M = null, gI = 0, gF = 0, S = 0, rRef = 0, kq = 0;",
    "      let tl = Infinity, kind = 0;                           // 0 boundary, 1 step limit, 2 bremsstrahlung, 3 delta ray\n      let M = null, gI = 0, gF = 0, S = 0, rRef = 0, kq = 0;")

# the delta ray itself
rep("""          E -= k;
          if (W.krad && p.kc >= 0) W.krad[p.kc] += k * wgt;
          push(0, k, x, y, ix, iy, ph.u, ph.v, ph.w, false);
        }""",
"""          E -= k;
          if (W.krad && p.kc >= 0) W.krad[p.kc] += k * wgt;
          push(0, k, x, y, ix, iy, ph.u, ph.v, ph.w, false);
        } else if (kind === 3 && E > (pos ? DCUT : 2 * DCUT)) {
          // a hard collision with an atomic electron, which leaves as a delta ray: sample the share of the
          // energy it takes from 1/eps2 and correct by rejection (Moller; Bhabha for a positron)
          const tau = E / ME, g1 = tau + 1, eta = DCUT / E;
          let eps = eta;
          if (!pos) {
            const a = (tau / g1) * (tau / g1), b = (2 * tau + 1) / (g1 * g1), gm = 2 + a / 4;
            for (let tr = 0; tr < 200; tr++) {
              eps = eta / (1 - (1 - 2 * eta) * rand());
              const xx = eps / (1 - eps);
              if (rand() * gm <= 1 + xx * xx + a * eps * eps - b * xx) break;
            }
          } else {
            const y1 = 1 / (tau + 2), y12 = 1 - 2 * y1, B1 = 2 - y1 * y1, B2 = y12 * (3 + y1 * y1), B3 = y12 * y12 * (1 + y12), B4 = y12 * y12 * y12;
            const bb = 1 - 1 / (g1 * g1);
            for (let tr = 0; tr < 200; tr++) {
              eps = eta / (1 - (1 - eta) * rand());
              if (rand() <= 1 - bb * eps * (B1 - eps * (B2 - eps * (B3 - eps * B4)))) break;
            }
          }
          const Wd = eps * E, Ep = E - Wd, phi = 2 * Math.PI * rand();
          const c1 = Math.sqrt(Ep * (E + 2 * ME) / (E * (Ep + 2 * ME))), c2 = Math.sqrt(Wd * (E + 2 * ME) / (E * (Wd + 2 * ME)));
          const dl = { u: p.u, v: p.v, w: p.w };
          rotate(dl, c2, phi + Math.PI);
          rotate(p, c1, phi);
          E = Ep;
          if (Wd > ECUT) push(-1, Wd, x, y, ix, iy, dl.u, dl.v, dl.w, false, p.kc); else deposit(W, cell, m, Wd, 1);
        }""")
rep("    ME: ME, MP: MP, PCUT: PCUT, ECUT: ECUT, HCUT: HCUT, MATS: MATS,", "    ME: ME, MP: MP, PCUT: PCUT, ECUT: ECUT, HCUT: HCUT, DCUT: DCUT, KC: KC, MATS: MATS,")
io.open(p, 'w', encoding='utf-8', newline='\n').write(s)
print('patched', len(s))
