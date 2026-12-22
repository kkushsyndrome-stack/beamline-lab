/* Beamline Lab accelerator physics: the working principles behind the parts of the linac, as small interactive models.
 * Pure functions are exposed as BL.accel (tested in tools/t_accel.mjs); the page is BL.views.accel. All machine values
 * are "typical" teaching values, editable on the page; none is the specification of any product. */
(function () {
  'use strict';
  const BL = window.BL, h = BL.h, fmt = BL.fmt;

  // ====================================================================================================
  // 1. Pure physics
  // ====================================================================================================
  const MEC2 = 0.51099895, MPC2 = 938.27208816;      // rest energies, MeV
  const C0 = 299792458;                              // m/s
  const KAP = 299.792458;                            // momentum in MeV/c per tesla metre
  const TWO_PI = 2 * Math.PI, DEG = Math.PI / 180;
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const W3 = () => BL.accelW3 || null;
  const A = {};

  A.MEC2 = MEC2; A.MPC2 = MPC2;
  A.pcOf = (T, m0) => Math.sqrt(T * T + 2 * T * (m0 === undefined ? MEC2 : m0));             // MeV, from kinetic energy
  A.gammaOf = (T, m0) => 1 + T / (m0 === undefined ? MEC2 : m0);
  A.betaOf = (T, m0) => { const g = A.gammaOf(T, m0); return Math.sqrt(1 - 1 / (g * g)); };
  // radius of curvature in metres: r = p / (q B), with p c in MeV and B in tesla
  A.bendRadius = (T, B, m0) => A.pcOf(T, m0) / (KAP * B);
  A.dutyCycle = (prf, pw) => prf * pw;                  // prf in Hz, pw in s
  // cyclotron frequency f = q B / (2 pi gamma m) in Hz, with B in tesla, T in MeV (kinetic) and m0 in MeV
  A.cycFreq = (B, T, m0) => { const m = m0 === undefined ? MPC2 : m0; return B * C0 * C0 / (TWO_PI * (m + (T || 0)) * 1e6); };
  A.rfWavelength = f => C0 / f;

  // ---- pulse-forming network: duration = 2 sqrt(L C) for the whole line, impedance sqrt(L / C) ----
  A.pfn = (tauUs, Z) => { const s = tauUs * 1e-6 / 2; return { L: Z * s, C: s / Z, tau: tauUs * 1e-6, Z: Z }; };   // L henry, C farad
  A.pfnDuration = (L, C) => 2 * Math.sqrt(L * C);

  // ---- the pulse chain and the dose per pulse ----
  // The RF field in the guide fills as a(t) = 1 - exp(-t / tau) after the pulse starts and empties the same way after it ends.
  // An electron pulse is captured and given full energy only once the field is near full: a teaching model with a linear
  // capture ramp between 50% and 95% of the full field. Dose per pulse is taken as proportional to the captured charge.
  A.field = (t, pw, tau) => (t < 0 ? 0 : t <= pw ? 1 - Math.exp(-t / tau) : (1 - Math.exp(-pw / tau)) * Math.exp(-(t - pw) / tau));
  A.capture = a => clamp((a - 0.5) / 0.45, 0, 1);
  A.pulseRefParams = { prf: 250, pw: 4.5, tau: 0.5, gd: 1.5, gw: 2.5, peak: 3, ig: 1, fff: false, tf: 0.4, mu: 600 };
  let _ref = null;
  A.pulseRef = () => {
    if (_ref) return _ref;
    const p = A.pulseRefParams, n = 400, dt = p.gw / n; let q = 0;
    for (let i = 0; i < n; i++) q += A.capture(A.field(p.gd + (i + 0.5) * dt, p.pw, p.tau)) * dt;
    return (_ref = { q: q, mu: p.mu, prf: p.prf });
  };
  A.pulseModel = o => {
    // o: prf Hz, pw us (RF), tau us (fill), gd us (gun delay), gw us (gun width), peak MW, ig (relative gun current), fff, tf (filter transmission on axis)
    const n = 400, dt = o.gw / n; let q = 0, aSum = 0;
    for (let i = 0; i < n; i++) { const a = A.field(o.gd + (i + 0.5) * dt, o.pw, o.tau), c = A.capture(a); q += c * dt; aSum += a * c * dt; }
    const REF = A.pulseRef();
    const doseRel = o.ig * q / REF.q;                    // relative to the reference pulse
    const gain = o.fff ? 1 / o.tf : 1;                   // the filter is out: the beam on the axis is no longer attenuated by it
    const duty = A.dutyCycle(o.prf, o.pw * 1e-6);
    const rate = REF.mu * doseRel * (o.prf / REF.prf) * gain;              // MU per minute (1 MU = 1 cGy at the reference point)
    return { duty: duty, meanKW: o.peak * duty * 1000, peakMW: o.peak, usable: q, usableFrac: q / o.gw, doseRel: doseRel,
      meanE: q > 0 ? aSum / q : 0, muPerMin: rate, cGyPerPulse: rate / 60 / o.prf };
  };

  // ---- the accelerating structure ----
  // Particle tracking. State per particle: phase phi (0 = crest of the accelerating field) and gamma.
  //   d gamma / dz = (e E / m c^2) cos(phi)      d phi / dz = (2 pi / lambda) (1 / beta - 1 / beta_p(z))
  // with beta_p the phase velocity of the wave. A particle slower than the wave slips back through the wave. Phase stability
  // holds for phi between -90 and 0 degrees (the bunch rides ahead of the crest). The buncher section grades beta_p from
  // bp0 up to 1 over length Lb; beyond it the structure is a plain relativistic guide. Fields in MV/m, lengths in m, T0 in keV.
  A.trackDefaults = { T0: 25, nPart: 72, Eb: 12, E: 12, Lb: 0.12, bp0: 0.5, L: 0.6, f: 2.998e9, dz: 0.0004, keep: 0 };
  A.betaP = (z, o) => (z >= o.Lb ? 1 : o.bp0 + (1 - o.bp0) * (3 * Math.pow(z / o.Lb, 2) - 2 * Math.pow(z / o.Lb, 3)));
  A.track = opt => {
    const o = Object.assign({}, A.trackDefaults, opt || {});
    const k = TWO_PI * o.f / C0, g0 = 1 + o.T0 * 1e-3 / MEC2, nz = Math.ceil(o.L / o.dz);
    const nsave = o.keep ? Math.min(nz, o.keep) : 0, every = nsave ? Math.max(1, Math.floor(nz / nsave)) : 0;
    const out = { o: o, parts: [], phi0: [], T: [], phi: [], captured: [], lost: [], nz: nz };
    const phases = o.phases || Array.from({ length: o.nPart }, (_, i) => -Math.PI + TWO_PI * (i + 0.5) / o.nPart);
    for (const p0 of phases) {
      let g = g0, phi = p0, t = 0, z = 0, dead = false; const sv = nsave ? { z: [0], g: [g0], phi: [p0], t: [0] } : null;
      for (let i = 0; i < nz; i++) {
        const bp = A.betaP(z + 0.5 * o.dz, o), E = (z < o.Lb ? o.Eb : o.E), a = E / MEC2;
        const b = Math.sqrt(1 - 1 / (g * g));
        const gm = g + 0.5 * o.dz * a * Math.cos(phi); if (gm <= 1.0000001) { dead = true; break; }
        const bm = Math.sqrt(1 - 1 / (gm * gm)), pm = phi + 0.5 * o.dz * k * (1 / b - 1 / bp);
        g += o.dz * a * Math.cos(pm); phi += o.dz * k * (1 / bm - 1 / bp); t += o.dz / (bm * C0); z += o.dz;
        if (g <= 1.0000001) { dead = true; break; }
        if (sv && (i + 1) % every === 0) { sv.z.push(z); sv.g.push(g); sv.phi.push(phi); sv.t.push(t); }
      }
      out.phi0.push(p0);
      if (dead) { out.T.push(0); out.phi.push(NaN); out.lost.push(true); if (sv) out.parts.push(sv); continue; }
      out.T.push((g - 1) * MEC2); out.phi.push(phi); out.lost.push(false); if (sv) out.parts.push(sv);
    }
    return A.trackStats(out);
  };
  // captured: reaches at least 70% of the energy of the best particle (and is not stopped on the way)
  A.trackStats = out => {
    const T = out.T, n = T.length; let best = 0; for (const v of T) if (v > best) best = v;
    const thr = 0.7 * best; let cap = 0; const caps = [];
    for (let i = 0; i < n; i++) { const c = !out.lost[i] && T[i] >= thr && best > 0; out.captured[i] = c; if (c) { cap++; caps.push(i); } }
    let s = 0, s2 = 0, sp = 0, cp = 0; for (const i of caps) { s += T[i]; s2 += T[i] * T[i]; sp += Math.sin(out.phi[i]); cp += Math.cos(out.phi[i]); }
    const mean = cap ? s / cap : 0, sd = cap ? Math.sqrt(Math.max(0, s2 / cap - mean * mean)) : 0, mp = Math.atan2(sp, cp);
    let v = 0; for (const i of caps) { let d = out.phi[i] - mp; d = Math.atan2(Math.sin(d), Math.cos(d)); v += d * d; }
    out.capturedFrac = cap / n; out.meanT = mean; out.sdT = sd; out.relSpread = mean > 0 ? sd / mean : 0; out.bestT = best; out.meanPhi = mp / DEG; out.phiRms = cap ? Math.sqrt(v / cap) / DEG : 0;
    return out;
  };
  // energy spectrum of the captured electrons as a histogram
  A.spectrum = (out, bins, tmax) => {
    const hst = new Array(bins).fill(0), top = tmax || out.bestT * 1.05 || 1;
    for (let i = 0; i < out.T.length; i++) if (out.captured[i]) hst[clamp(Math.floor(out.T[i] / top * bins), 0, bins - 1)]++;
    return { top: top, counts: hst };
  };
  // Energy from a structure fed with power P (MW) with shunt impedance r (MOhm/m), length L (m), no beam.
  A.swGain = (r, P, L) => Math.sqrt(r * P * L);                           // MV, standing wave (all cells at the same field)
  A.twFactor = tau => (tau < 1e-6 ? 1 : Math.sqrt(2 / tau) * (1 - Math.exp(-tau)));   // constant-impedance travelling wave: V = sqrt(r P L) * factor, tau = total attenuation (nepers)
  A.twGain = (r, P, L, tau) => A.swGain(r, P, L) * A.twFactor(tau);
  // beam loading by power balance: P = V^2 / (r L) + I V   ->   V = (r L / 2) (sqrt(I^2 + 4 P / (r L)) - I). r L in MOhm, I in A, P in MW: V in MV
  A.loaded = (r, L, P, I) => { const R = r * L; return R / 2 * (Math.sqrt(I * I + 4 * P / R) - I); };
  A.lengthFor = (V, r, P, kind, tau) => (kind === 'sw' ? V * V / (r * P) : V * V / (r * P * Math.pow(A.twFactor(tau || 1.26), 2)));

  // ---- bending magnets: exact arcs in the plane ----
  // elements: { b: angle in degrees (positive turns left) } or { d: length in m }. Each magnet is a sector with straight edges
  // square to the central ray; the field is fixed, so a ray of different momentum follows a circle of radius rho (1 + delta)
  // and leaves through the nominal exit edge at a different angle. A drift is followed up to the nominal end line.
  A.nominal = (els, rho) => {
    let x = 0, y = 0, hd = 0; const nom = [];
    for (const e of els) {
      if (e.d !== undefined) { x += e.d * Math.cos(hd); y += e.d * Math.sin(hd); }
      else { const phi = e.b * DEG, Rr = rho * (e.r || 1), s = phi < 0 ? -1 : 1, cx = x - s * Rr * Math.sin(hd), cy = y + s * Rr * Math.cos(hd); hd += phi; x = cx + s * Rr * Math.sin(hd); y = cy - s * Rr * Math.cos(hd); }
      nom.push({ x: x, y: y, h: hd });
    }
    return nom;
  };
  A.trace = (els, rho, delta, x0, th0) => {
    const nom = A.nominal(els, rho), R = rho * (1 + (delta || 0));
    let x = 0, y = x0 || 0, hd = th0 || 0; const path = [[x, y]], marks = [];
    for (let i = 0; i < els.length; i++) {
      const e = els[i], P = nom[i], ux = Math.cos(P.h), uy = Math.sin(P.h);
      if (e.d !== undefined) {
        const dx = Math.cos(hd), dy = Math.sin(hd), t = ((P.x - x) * ux + (P.y - y) * uy) / (dx * ux + dy * uy);
        x += t * dx; y += t * dy; path.push([x, y]);
      } else {
        const Rr = R * (e.r || 1), s = e.b < 0 ? -1 : 1, cx = x - s * Rr * Math.sin(hd), cy = y + s * Rr * Math.cos(hd);
        const q = clamp(s * ((P.x - cx) * ux + (P.y - cy) * uy) / Rr, -1, 1), hh = P.h + Math.asin(q), n = Math.max(2, Math.ceil(Math.abs(hh - hd) / (4 * DEG)));
        for (let j = 1; j <= n; j++) { const g = hd + (hh - hd) * j / n; path.push([cx + s * Rr * Math.sin(g), cy - s * Rr * Math.cos(g)]); }
        hd = hh; x = path[path.length - 1][0]; y = path[path.length - 1][1];
      }
      marks.push({ x: x, y: y, h: hd, i: path.length - 1 });
    }
    return { path: path, x: x, y: y, h: hd, marks: marks, nom: nom };
  };
  // b90: one 90-degree sector; b270: 45 + 180 + 45 degrees with drifts of rho between (a first-order achromat); b270s: 270 degrees in one magnet
  A.elements = (kind, rho, driftAfter) => {
    const d = driftAfter === undefined ? rho : driftAfter;
    if (kind === 'b90') return [{ b: 90 }, { d: d }];
    if (kind === 'b270') return [{ b: 45 }, { d: rho }, { b: 90 }, { b: 90 }, { d: rho }, { b: 45 }, { d: d }];   // the 180-degree magnet is two 90-degree halves so that the slit can sit at its middle
    return [{ b: 270 }, { d: d }];
  };
  // Position and angle of the exit ray relative to the ideal central ray, across the exit direction (m, rad); x0 (m) and th0 (rad) are the steering error on entry
  A.exitError = (kind, rho, delta, x0, th0, drift) => {
    const els = A.elements(kind, rho, drift), ref = A.trace(els, rho, 0, 0, 0), r = A.trace(els, rho, delta, x0 || 0, th0 || 0);   // the reference is the ideal ray: nominal momentum, no steering error
    const nx = -Math.sin(ref.h), ny = Math.cos(ref.h);
    return { dx: (r.x - ref.x) * nx + (r.y - ref.y) * ny, dth: r.h - ref.h, ref: ref, ray: r };
  };
  // Offset across the central ray at the middle of the 180-degree magnet, where the energy slit sits
  A.midOffset = (rho, delta, x0, th0) => {
    const els = [{ b: 45 }, { d: rho }, { b: 90 }], ref = A.trace(els, rho, 0, x0 || 0, th0 || 0), r = A.trace(els, rho, delta, x0 || 0, th0 || 0);
    const nx = -Math.sin(ref.h), ny = Math.cos(ref.h);
    return (r.x - ref.x) * nx + (r.y - ref.y) * ny;
  };
  A.midDispersion = rho => { const d = 1e-4; return A.midOffset(rho, d, 0, 0) / d; };       // metres per unit fractional momentum offset

  // ---- scattering foils: the Highland formula, and the dual-foil field at the isocentre plane ----
  // Radiation lengths in cm from the Particle Data Group's table of atomic and nuclear properties (rounded; typical values).
  A.X0 = { Pb: 0.561, W: 0.350, Cu: 1.436, Al: 8.897, Ta: 0.4094, Fe: 1.757 };
  // Plane-projected rms angle, radians (Highland 1975; Lynch and Dahl 1991). pcBeta in MeV; x and X0 in the same unit.
  A.highland = (pcBeta, xOverX0) => (xOverX0 <= 0 ? 0 : 13.6 / pcBeta * Math.sqrt(xOverX0) * (1 + 0.038 * Math.log(xOverX0)));
  A.foilTheta = (T, mat, t) => A.highland(A.pcOf(T) * A.betaOf(T), t / A.X0[mat]);
  // Intensity at the plane against distance X from the axis. A pencil beam hits foil 1; its Gaussian cloud (angle th1 per axis,
  // width s1 = th1 d12 at foil 2) falls on foil 2, whose thickness is a Gaussian hump on a base: t(r) = to + (tc - to) exp(-r^2 / 2 ac^2);
  // each point of foil 2 scatters into a Gaussian of width th2(r) d2 at the plane. Lengths in cm, thicknesses in cm.
  A.foilProfile = o => {
    const th1 = A.foilTheta(o.T, o.mat1, o.t1), s1 = Math.sqrt(Math.pow(th1 * o.d12, 2) + Math.pow(o.src || 0, 2)), d2 = o.d2;
    const xs = [], out = [], nr = 50, rmax = Math.max(4 * s1, 1);
    const th2 = r => A.foilTheta(o.T, o.mat2, o.to + (o.tc - o.to) * Math.exp(-r * r / (2 * o.ac * o.ac)));
    for (let i = 0; i <= o.nx; i++) {
      const X = o.xmax * i / o.nx; let sum = 0;
      for (let ir = 0; ir < nr; ir++) {
        const r = (ir + 0.5) * rmax / nr, w1 = Math.exp(-r * r / (2 * s1 * s1)) / (TWO_PI * s1 * s1) * (TWO_PI * r) * (rmax / nr), s2 = Math.max(th2(r) * d2, 1e-6);
        const na = 20; let acc = 0;
        for (let ia = 0; ia < na; ia++) { const ph = TWO_PI * (ia + 0.5) / na, dx = X - r * Math.cos(ph), dy = -r * Math.sin(ph); acc += Math.exp(-(dx * dx + dy * dy) / (2 * s2 * s2)) / (TWO_PI * s2 * s2); }
        sum += w1 * acc / na;
      }
      xs.push(X); out.push(sum);
    }
    const c = out[0] || 1; return { x: xs, y: out.map(v => v / c), i0: c, th1: th1, s1: s1 };
  };
  // share of all the electrons that fall inside a circle of radius R (needs the profile to extend to R); i0 is the central intensity per cm^2
  A.foilEff = (prof, R) => { let s = 0; for (let i = 1; i < prof.x.length; i++) { const a = prof.x[i - 1], b = Math.min(prof.x[i], R); if (b <= a) break; s += 0.5 * (prof.y[i - 1] * a + prof.y[i] * b) * (b - a) * TWO_PI; } return s * prof.i0; };
  // flatness over the part of the profile inside xw: (max - min) / (max + min)
  A.flatness = (prof, xw) => { let mx = -1e9, mn = 1e9; for (let i = 0; i < prof.x.length; i++) if (prof.x[i] <= xw) { mx = Math.max(mx, prof.y[i]); mn = Math.min(mn, prof.y[i]); } return (mx - mn) / (mx + mn); };
  // Fraction of the beam energy radiated as bremsstrahlung in thickness t: about t / X0 (an upper bound at these energies)
  A.foilBrem = (mat, t) => t / A.X0[mat];

  // ---- steering error on the target: an illustrative model of the flattened profile ----
  // The unflattened beam falls as U(theta) = exp(-theta^2 / 2 sigma^2); the filter's transmission is the inverse of U across its face
  // (so a centred beam is flat out to the edge angle thE). A beam spot displaced by pos (cm) or a beam tilted by ang (rad) no longer
  // sees the filter symmetrically. zf is the distance from target to filter (cm), sad the distance to the plane (cm). Returns the profile at the plane.
  A.steerProfile = o => {
    const sg2 = o.sigma * o.sigma, U = th => Math.exp(-th * th / (2 * sg2)), thE = o.thE, rE = o.zf * Math.tan(thE), U0 = U(thE);
    const Tf = r => (r >= rE ? 1 : U0 / U(Math.atan(r / o.zf))), xs = [], ys = [];
    const xmax = o.sad * Math.tan(thE) * 1.05, n = 80;
    for (let i = 0; i <= n; i++) {
      const X = -xmax + 2 * xmax * i / n, th = Math.atan((X - o.pos) / o.sad), xf = o.pos + o.zf * Math.tan(th);
      xs.push(X); ys.push(U(th - o.ang) * Tf(Math.abs(xf)) / U0);
    }
    // asymmetry over the central 80% of the field: largest |P(x) - P(-x)| / (P(x) + P(-x))
    let asym = 0; const half = xmax / 1.05 * 0.8;
    for (let i = 0; i <= n; i++) { if (Math.abs(xs[i]) > half) continue; const j = n - i; asym = Math.max(asym, Math.abs(ys[i] - ys[j]) / (ys[i] + ys[j])); }
    return { x: xs, y: ys, asym: asym };
  };

  // ---- target ----
  A.targetPower = (peakA, T, duty) => peakA * T * 1e6 * duty;        // watts: peak current (A) x energy (eV) x duty cycle
  A.peakCurrentFromPower = (P, T, duty) => P / (T * 1e6 * duty);

  // ---- RF: resonance of the guide and automatic frequency control ----
  A.CU_EXP = 16.5e-6;                                                // linear expansion of copper per kelvin (typical handbook value)
  A.resFreq = (f0, dT) => f0 * (1 - A.CU_EXP * dT);                  // a cavity's frequency falls as it expands
  A.resp = (df, f0, Q) => 1 / (1 + Math.pow(2 * Q * df / f0, 2));    // power response of a resonator, Lorentzian in detuning
  // Time-stepped model: the guide warms by a step dT at tstep with time constant tw; a tuner moves the source frequency.
  A.afcSim = o => {
    const dt = o.dt || 0.05, n = Math.round(o.tmax / dt), out = [];
    let T = 0, tuner = 0, integ = 0;
    for (let i = 0; i <= n; i++) {
      const t = i * dt;
      const Ttarget = o.step * (t >= o.tstep ? 1 : 0) + (o.ramp || 0) * Math.max(0, t - o.tstep);
      T += (Ttarget - T) * (1 - Math.exp(-dt / o.tw));
      const fres = A.resFreq(o.f0, T), fsrc = o.f0 + o.pull + (o.afc ? tuner : 0);
      const df = fsrc - fres;                                       // the discriminator reads the detuning with its sign
      if (o.afc) { integ += df * dt; tuner = clamp(-(o.kp * df + o.ki * integ), -o.range, o.range); }
      out.push({ t: t, T: T, fres: fres, fsrc: fsrc, df: df, power: A.resp(df, o.f0, o.Q) });
    }
    return out;
  };

  // ---- monitoring: transmission chamber, dose-rate servo and the back-up counters ----
  A.kTP = (T, P, T0, P0) => ((273.15 + T) / (273.15 + (T0 === undefined ? 20 : T0))) * ((P0 === undefined ? 101.325 : P0) / P);
  A.segSignals = (xOff, tilt, curv) => {
    // beam profile across the chamber (x in cm): centred at xOff with a linear tilt per cm and a curvature term; plates left, right, centre, edge
    const n = 200, w = 10; let L = 0, Rr = 0, Cc = 0, Ee = 0, tot = 0;
    for (let i = 0; i < n; i++) {
      const x = -w + 2 * w * (i + 0.5) / n, u = x - xOff, v = Math.max(0, 1 + tilt * x + curv * (0.5 - u * u / 100));
      tot += v; if (x < 0) L += v; else Rr += v; if (Math.abs(x) < 4) Cc += v; else Ee += v;
    }
    return { left: L / n, right: Rr / n, centre: Cc / n, edge: Ee / n, sym: (Rr - L) / (Rr + L), total: tot / n };
  };
  // Dose-rate servo on the gun current: the rate follows the current with a lag; a PI controller holds the monitor reading at the set rate.
  A.servoSim = o => {
    const dt = 0.05, n = Math.round(o.tmax / dt), out = []; let I = 1, rate = o.set, integ = 0;
    for (let i = 0; i <= n; i++) {
      const t = i * dt, gain = 1 + (t >= o.t1 && t < o.t2 ? o.dist : 0);
      rate += (o.set * I * gain - rate) * (1 - Math.exp(-dt / 0.4));
      if (o.servo) { const e = (o.set - rate) / o.set; integ += e * dt; I = clamp(1 + o.kp * e + o.ki * integ, 0.1, 2); }
      out.push({ t: t, rate: rate, I: I });
    }
    return out;
  };
  // Delivery when the primary channel under-reads by errP: the primary terminates at its preset, the secondary at preset (1 + margin), the timer when timerMU have been delivered.
  A.terminate = o => {
    const prim = o.preset / (1 - o.errP), sec = o.preset * (1 + o.margin) / (1 - o.errS), time = o.timerMU;
    const best = Math.min(prim, sec, time);
    return { delivered: best, by: best === prim ? 'primary channel' : best === sec ? 'secondary channel' : 'timer', primAt: prim, secAt: sec, timeAt: time, excess: best / o.preset - 1 };
  };

  // ---- cyclotron and synchrotron ----
  // Proton cyclotron: each crossing of the gap adds q V cos(phi). Between crossings the RF phase moves on by w_rf t_half - pi.
  // mode: 'classic' (B and f fixed), 'iso' (B rises as gamma: isochronous), 'sync' (B fixed, f falls as 1 / gamma). Energies in MeV, gap voltage in MV.
  A.cyclotron = o => {
    const B0 = o.B0, f0 = A.cycFreq(B0, 0);
    let T = o.Tinj || 0.05, phi = o.phi0 === undefined ? -0.3 : o.phi0; const rec = [];
    for (let n = 0; n < o.maxCross; n++) {
      const g = 1 + T / MPC2, p = A.pcOf(T, MPC2), Bloc = o.mode === 'iso' ? B0 * g : B0, frf = o.mode === 'sync' ? f0 / g : f0;
      rec.push({ n: n, T: T, phi: phi, r: p / (KAP * Bloc), f: frf, B: Bloc });
      T += o.Vgap * Math.cos(phi); if (T <= 0.001) break;
      const g2 = 1 + T / MPC2, B2 = o.mode === 'iso' ? B0 * g2 : B0, fr2 = o.mode === 'sync' ? f0 / g2 : f0;
      const thalf = Math.PI * g2 * (MPC2 * 1e6) / (C0 * C0 * B2);          // half a turn, seconds: pi gamma m / (q B)
      phi += TWO_PI * fr2 * thalf - Math.PI; phi = Math.atan2(Math.sin(phi), Math.cos(phi));
      if (T >= o.Tmax) break;
    }
    return rec;
  };
  // proton synchrotron: bending radius rho (m), circumference C (m), harmonic number h; the field follows B = p / (q rho)
  A.syncRamp = o => {
    const n = 120, out = [];
    for (let i = 0; i <= n; i++) {
      const T = o.Tinj + (o.Tmax - o.Tinj) * i / n, p = A.pcOf(T, MPC2), b = A.betaOf(T, MPC2), frev = b * C0 / o.C;
      out.push({ T: T, B: p / (KAP * o.rho), frev: frev, frf: o.h * frev, b: b });
    }
    return out;
  };
  A.betatronField = Borbit => 2 * Borbit;                            // the betatron 2:1 rule: mean field inside the orbit is twice the field at it

  BL.accel = A;


  // ====================================================================================================
  // 2. Page framework: canvases, sliders, the shared animation clock
  // ====================================================================================================
  const reduced = () => (BL.ui && BL.ui.reduced ? BL.ui.reduced() : !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches));
  const FALL = { '--screen': '#070b12', '--screen-2': '#0e1522', '--screen-ink': '#dfe7f3', '--screen-dim': '#8f9db6', '--screen-line': '#1f2c40', '--s1': '#3987e5', '--s2': '#d95926', '--s3': '#199e70', '--s4': '#9085e9', '--lamp': '#f2b759', '--good': '#199e70', '--bad': '#d9534f' };
  let PAL = null;
  const pal = () => { if (!PAL) { PAL = {}; for (const k of Object.keys(FALL)) PAL[k] = (BL.css && BL.css(k)) || FALL[k]; } return PAL; };
  const C = k => pal()['--' + k];
  const f1 = (x, d) => fmt.fix(x, d === undefined ? 1 : d), sg = (x, n) => fmt.sig(x, n || 3);
  const UI = () => BL.ui;
  // the page that is open: where the controls of the current tab go, and how a canvas asks for a redraw
  let RAIL = null, REDRAW = null, MADE = null, CURK = 1;

  BL.addStyle('accel', [
    '.accel-cv { display:block; width:100%; height:auto; background:var(--screen); border-radius:var(--r-s); }',
    '.accel-fig { margin:0; min-width:0; } .accel-fig figcaption { font-size:var(--t-s); color:var(--ink-3); margin-top:6px; max-width:80ch; }',
    '.wb-stage .accel-fig figcaption { color:var(--screen-dim); padding:0 var(--sp-3) var(--sp-2); }',
    '.wb-stage .accel-fig .scroll-x { padding:var(--sp-2); }',
    '.accel-eq { font-family:var(--font-m); font-size:var(--t-s); background:var(--well); border-radius:var(--r-s); padding:8px 12px; line-height:1.75; overflow-x:auto; }',
    '.accel-ctl { display:grid; grid-template-columns:1fr; gap:10px; }',
    '.accel-host { display:block; } .accel-host > .ui-tiles { margin:0; }',
    '.accel-body { grid-column:1 / -1; min-width:0; }',
    '.accel-lampbox { display:flex; flex-wrap:wrap; gap:8px; }',
    '.accel-il { display:grid; grid-template-columns:minmax(120px,1.2fr) 2fr auto; gap:6px 12px; align-items:center; padding:7px 4px; border-bottom:1px solid var(--line); }',
    '.accel-il.bad { background:var(--bad-bg); }',
    '.accel-two { display:grid; grid-template-columns:repeat(auto-fit,minmax(300px,1fr)); gap:14px; align-items:start; }',
    '.accel-opt { text-align:left; width:100%; }',
    '.accel-tbl td, .accel-tbl th { vertical-align:top; }',
    '.accel-link { font-size:var(--t-s); }'
  ].join('\n'));

  // A slider from the design system. The old call gives a formatter (show) that may scale the value (a fraction shown as a percentage), so the
  // unit and the scale are read back from it; the box then holds the number as shown, and the model still receives its own units.
  function slider(id, label, val, o, on) {
    const num = s => { const m = String(s).replace(/,/g, '').match(/-?\d+(?:\.\d+)?/); return m ? parseFloat(m[0]) : NaN; };
    const sv = String(o.show ? o.show(val) : val), s0 = String(o.show ? o.show(o.min) : o.min), s1 = String(o.show ? o.show(o.max) : o.max);
    const d0 = num(s0), d1 = num(s1), unit = String(sv).replace(/-?\d+(?:\.\d+)?/, '').replace(/^[±\s]+/, '').trim();
    let a = 1, b = 0;
    if (isFinite(d0) && isFinite(d1) && Math.abs(o.max - o.min) > 0) { const aa = (d1 - d0) / (o.max - o.min); if (aa > 0 && Math.abs(aa - 1) > 1e-9) { a = aa; b = d0 - a * o.min; } else if (Math.abs(d0 - o.min) > 1e-9 && Math.abs(aa - 1) <= 1e-9) b = d0 - o.min; }
    let unitOut = unit; if (Math.abs(a - 100) < 1e-9 && b === 0 && unit === 'cm') { a = 1; unitOut = 'm'; }
    const dec = Math.max(((s0.match(/\.(\d+)/) || [])[1] || '').length, ((sv.match(/\.(\d+)/) || [])[1] || '').length);
    const w = UI().slider({ id: id, label: label, min: a * o.min + b, max: a * o.max + b, step: +(o.step * a).toFixed(10), value: a * val + b, unit: unitOut, decimals: Math.min(4, unitOut === 'm' ? 2 : dec), onChange: v => on(+((v - b) / a).toFixed(10)) });
    return w;
  }
  const segf = (id, label, items, val, on) => UI().seg({ id: id, label: label, items: items, value: val, size: 'small', onChange: on });
  const button = (id, text, on, cls) => UI().button({ id: id, label: text, onClick: () => on(), kind: /quiet/.test(cls || '') ? 'quiet' : null, size: /small/.test(cls || '') ? 'small' : null });
  const P = html => h('p', { class: 'prose', html: html });
  const eq = html => h('div', { class: 'accel-eq', html: html });
  const note = text => h('p', { class: 'small dim prose', text: text });
  // controls go to the rail, in the group of the open tab; the page keeps an empty slot where they were
  const ctl = kids => { if (RAIL) { for (const k of kids) RAIL.appendChild(k); return h('span', { class: 'accel-slot' }); } return h('div', { class: 'accel-ctl' }, kids); };
  const ro = (label, v, u) => UI().tile({ label: label, value: v, unit: u });
  const card = (title, body, extra) => BL.card(title, body, extra);

  // A canvas on the stage kit: sharp at any pixel ratio, themed, ctrl-wheel zoom. The drawing code works in a fixed w x h space; bg() starts a frame.
  function makeCv(w, hgt, label) {
    const el = h('canvas', { class: 'accel-cv', role: 'img', 'aria-label': label, style: 'min-width:' + Math.round(w * 0.95) + 'px' });
    const cv = { el: el, g: null, w: w, h: hgt, st: null, inBg: false };
    cv.st = UI().stage(el, { world: { x0: 0, x1: w, y0: 0, y1: hgt }, pad: 0, aspect: hgt / w, minH: 40, maxH: 4000, maxZoom: 6,
      draw: (c, st) => { const o = st.toScreen(0, 0), k = st.len(1); c.translate(o[0], o[1]); c.scale(k, k); cv.k = k; CURK = k; if (!cv.inBg && REDRAW) REDRAW(); } });
    cv.g = cv.st.ctx; if (MADE) MADE.push(cv);
    return cv;
  }
  const fig = (cv, cap) => h('figure', { class: 'accel-fig' }, h('div', { class: 'scroll-x' }, cv.el), cap ? h('figcaption', { text: cap }) : null);
  function bg(cv) { cv.inBg = true; cv.st.drawNow(); cv.inBg = false; cv.g = cv.st.ctx; }
  function txt(g, s, x, y, col, size, align, weight) { g.fillStyle = col || C('screen-dim'); g.font = (weight || '') + ' ' + Math.max(size || 11.5, 11 / (CURK || 1)) + 'px ' + (BL.css('--font-m') || 'monospace'); g.textAlign = align || 'left'; g.textBaseline = 'alphabetic'; g.fillText(s, x, y); }
  function line(g, pts, col, w, dash, close) { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); if (close) g.closePath(); g.strokeStyle = col; g.lineWidth = w || 1.5; g.setLineDash(dash || []); g.stroke(); g.setLineDash([]); }
  function dot(g, x, y, r, col, a) { g.globalAlpha = a === undefined ? 1 : a; g.beginPath(); g.arc(x, y, r, 0, TWO_PI); g.fillStyle = col; g.fill(); g.globalAlpha = 1; }
  function rect(g, x, y, w, hh, fill, stroke, lw, r) {
    g.beginPath(); if (r && g.roundRect) g.roundRect(x, y, w, hh, r); else g.rect(x, y, w, hh);
    if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw || 1; g.stroke(); }
  }
  // colour from energy fraction 0..1: blue to amber
  const eCol = u => { u = clamp(u, 0, 1); const a = [57, 135, 229], b = [242, 183, 89]; return 'rgb(' + a.map((v, i) => Math.round(v + (b[i] - v) * u)).join(',') + ')'; };

  // ====================================================================================================
  // 3. Tab: the pulse chain
  // ====================================================================================================
  function tabPulses(box, ctx) {
    const st = ctx.st;
    const out = h('div', { class: 'ui-tiles readouts' }), ctlBox = h('div'), pfnOut = h('div', { class: 'small muted' });
    const blk = makeCv(760, 120, 'Block diagram of the pulse chain, from mains power to the accelerating guide'), tim = makeCv(760, 300, 'Timing diagram of the RF pulse, the gun pulse and the captured beam in one pulse'), trn = makeCv(760, 84, 'A train of beam pulses on a slow time scale, to show the duty cycle');
    let m = A.pulseModel(st);
    const pr = W3() ? W3().predFff() : { el: null };
    function update() {
      m = A.pulseModel(st); ctx.save(); if (W3()) W3().pulses(m, st);
      BL.clear(out);
      const ref = A.pulseModel(Object.assign({}, A.pulseRefParams));
      for (const r of [['Duty cycle', f1(100 * m.duty, 3), '%'], ['Mean RF power', f1(m.meanKW, 2), 'kW'], ['Peak : mean power', fmt.int(Math.round(1 / m.duty)), ': 1'], ['Usable part of the gun pulse', f1(100 * m.usableFrac, 0), '%'],
        ['Dose per pulse', f1(m.cGyPerPulse * 10, 3), 'mGy'], ['Dose rate', fmt.int(Math.round(m.muPerMin)), 'MU/min'], ['Compared with the reference set-up', f1(m.muPerMin / ref.muPerMin, 2), '×']]) out.appendChild(ro(r[0], r[1], r[2]));
      const pf = A.pfn(st.pw, st.zpfn);
      BL.clear(pfnOut); pfnOut.appendChild(h('span', { html: 'A pulse-forming network for ' + f1(st.pw, 1) + ' µs at ' + st.zpfn + ' Ω needs L = ' + f1(pf.L * 1e6, 1) + ' µH and C = ' + f1(pf.C * 1e6, 3) + ' µF in total (duration = 2√(LC), impedance = √(L/C)).' }));
      ctx.redraw();
    }
    const set = k => v => { st[k] = v; update(); };
    ctlBox.appendChild(ctl([
      slider('accel-prf', 'Pulse repetition frequency', st.prf, { min: 50, max: 400, step: 5, show: v => v + ' Hz' }, set('prf')),
      slider('accel-pw', 'RF pulse width', st.pw, { min: 2, max: 7, step: 0.1, show: v => f1(v) + ' µs' }, set('pw')),
      slider('accel-tau', 'Guide fill time constant', st.tau, { min: 0.2, max: 1.2, step: 0.05, show: v => f1(v, 2) + ' µs' }, set('tau')),
      slider('accel-gd', 'Gun pulse delay', st.gd, { min: 0, max: 5, step: 0.1, show: v => f1(v) + ' µs' }, set('gd')),
      slider('accel-gw', 'Gun pulse width', st.gw, { min: 0.5, max: 5, step: 0.1, show: v => f1(v) + ' µs' }, set('gw')),
      slider('accel-peak', 'Peak RF power', st.peak, { min: 1, max: 7, step: 0.1, show: v => f1(v) + ' MW' }, set('peak')),
      slider('accel-ig', 'Gun current (relative)', st.ig, { min: 0.3, max: 1.5, step: 0.05, show: v => f1(v, 2) }, set('ig')),
      slider('accel-tf', 'Filter transmission on the axis', st.tf, { min: 0.2, max: 0.8, step: 0.02, show: v => f1(v, 2) }, set('tf')),
      segf('accel-fff', 'Flattening filter', [['in', 'In'], ['out', 'Out (FFF)']], st.fff ? 'out' : 'in', v => { st.fff = v === 'out'; update(); }),
      slider('accel-zp', 'PFN impedance', st.zpfn, { min: 4, max: 25, step: 1, show: v => v + ' Ω' }, set('zpfn'))]));
    box.appendChild(h('div', { class: 'stack' },
      h('div', { class: 'accel-two' }, fig(blk, 'Energy goes left to right. Mains charges the pulse-forming network (PFN) slowly; the switch (thyratron or a solid-state stack) dumps it in a few microseconds through a pulse transformer into the RF source. Both the RF pulse and the gun pulse are timed by the same trigger.'),
        h('div', { class: 'stack' }, ctlBox)),
      fig(tim, 'One pulse. Blue: the RF field building up in the guide. Orange: the gun pulse. Green: the beam that is actually captured and accelerated. Electrons injected before the field has built up are lost or leave at low energy. The dashed line is the full field.'),
      out, pfnOut, pr.el, fig(trn, 'Many pulses, on a time scale 10 000 times slower: each pulse is a thin spike, and the beam is on for a very small part of the time.'),
      h('div', { class: 'accel-two' },
        h('div', { class: 'stack' }, h('h3', { text: 'What the numbers mean' }),
          eq('duty cycle = PRF × pulse width<br>mean power = peak power × duty cycle<br>dose rate = dose per pulse × PRF'),
          P('At a repetition rate of 250 Hz and an RF pulse of 4.5 µs the duty cycle is about 0.11%. A 3 MW peak therefore costs only about 3 kW of mean RF power, which is why a medical linac can run from an ordinary supply and needs modest cooling. The peak power is what sets the accelerating field; the mean power is what the cooling and the supply see.'),
          P('The dose rate is the dose per pulse times the pulse rate. Move the gun pulse before the field has built up, or after the RF pulse has ended, and the usable fraction and the dose per pulse fall; a shift in the gun timing shows as lower output and a broader energy spectrum before it shows as a fault.')),
        h('div', { class: 'stack' }, h('h3', { text: 'Why FFF beams have a high dose per pulse' }),
          P('The flattening filter absorbs a large share of the photons on the axis (typically half or more). Take it out and the same electron pulse gives a higher dose on the axis, here by the factor 1 ÷ filter transmission, at an unchanged pulse rate: the dose per pulse rises by that factor. Published reports put the gain from removing the filter at a factor of 2 to 4 (Xiao et al. 2015, AAPM Therapy Emerging Technology Assessment Work Group report on flattening filter-free accelerators, J Appl Clin Med Phys 16(3)); the 0.4 here gives 2.5. A high dose per pulse increases ion recombination in the chamber, so the correction for an FFF beam must be measured (see the detectors section).'),
          note('Limits: the field build-up and the capture ramp are simple teaching models (exponential fill; linear capture between half and 95% of the full field). All values are typical. The dose rate is scaled from a reference of 600 MU per minute at a pulse rate of 250 Hz, which is a choice made here, not a measurement.')))));
    // drawing
    const tmaxOf = () => Math.max(8, st.pw + 3.5);
    ctx.add(function (t) {
      // ---- block diagram ----
      let g = blk.g; bg(blk);
      const names = ['Mains', 'HV supply', 'PFN + switch', 'Pulse transformer', 'Magnetron or klystron', 'Waveguide + circulator', 'Accelerating guide'];
      const n = names.length, bw = 92, gap = (760 - 20 - n * bw) / (n - 1), y0 = 36, bh = 40, ph = (t * 0.55) % 1;
      for (let i = 0; i < n; i++) {
        const x = 10 + i * (bw + gap), lit = clamp(1 - Math.abs(ph * (n - 0.5) - i - 0.5), 0, 1);
        rect(g, x, y0, bw, bh, lit > 0.2 ? 'rgba(242,183,89,' + (0.15 + 0.4 * lit) + ')' : C('screen-2'), lit > 0.2 ? C('lamp') : C('screen-line'), 1.2, 5);
        const w2 = names[i].split(' '); const mid = Math.ceil(w2.length / 2);
        txt(g, w2.slice(0, mid).join(' '), x + bw / 2, y0 + 17, C('screen-ink'), 10.5, 'center'); if (w2.length > 1) txt(g, w2.slice(mid).join(' '), x + bw / 2, y0 + 31, C('screen-ink'), 10.5, 'center');
        if (i < n - 1) { line(g, [[x + bw, y0 + bh / 2], [x + bw + gap, y0 + bh / 2]], C('screen-dim'), 1.2); dot(g, x + bw + gap * ((ph * 3 + i * 0.13) % 1), y0 + bh / 2, 3, i < 2 ? C('s1') : C('lamp')); }
      }
      txt(g, 'slow charging', 10 + 1.5 * (bw + gap), y0 - 10, C('screen-dim'), 10.5, 'center'); txt(g, 'microsecond pulses', 10 + 4.5 * (bw + gap) + 20, y0 - 10, C('screen-dim'), 10.5, 'center');
      const gx = 10 + 6 * (bw + gap);
      rect(g, gx, y0 + 62, bw, 28, C('screen-2'), C('screen-line'), 1, 5); txt(g, 'Electron gun', gx + bw / 2, y0 + 80, C('screen-ink'), 10.5, 'center'); line(g, [[gx + bw / 2, y0 + 62], [gx + bw / 2, y0 + bh]], C('s2'), 1.5, [3, 3]);
      txt(g, 'gun pulse, timed to the RF', gx - 8, y0 + 80, C('s2'), 10.5, 'right');
      // ---- timing diagram ----
      g = tim.g; bg(tim); const tmax = tmaxOf(), X = u => 46 + u / tmax * (tim.w - 66);
      const rows = { rf: [20, 118], gun: [138, 176], beam: [196, 270] };
      for (let u = 0; u <= tmax + 1e-9; u++) { line(g, [[X(u), 12], [X(u), 276]], C('screen-line'), 1); txt(g, u + '', X(u), 292, C('screen-dim'), 10.5, 'center'); }
      txt(g, 'time, µs', tim.w - 8, 292, C('screen-dim'), 10.5, 'right');
      // modulator pulse
      line(g, [[X(0), rows.rf[1]], [X(0), rows.rf[0] + 6], [X(st.pw), rows.rf[0] + 6], [X(st.pw), rows.rf[1]]], C('screen-dim'), 1, [4, 4]);
      txt(g, 'RF drive pulse', X(st.pw) + 6, rows.rf[0] + 12, C('screen-dim'), 10.5);
      const pts = [], N = 220; for (let i = 0; i <= N; i++) { const u = tmax * i / N; pts.push([X(u), rows.rf[1] - A.field(u, st.pw, st.tau) * (rows.rf[1] - rows.rf[0] - 10)]); }
      g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.lineTo(X(tmax), rows.rf[1]); g.lineTo(X(0), rows.rf[1]); g.closePath(); g.globalAlpha = 0.28; g.fillStyle = C('s1'); g.fill(); g.globalAlpha = 1; line(g, pts, C('s1'), 2);
      txt(g, 'field in the guide', 52, rows.rf[0] + 12, C('s1'), 11);
      line(g, [[X(0), rows.rf[1] - (rows.rf[1] - rows.rf[0] - 10)], [X(tmax), rows.rf[1] - (rows.rf[1] - rows.rf[0] - 10)]], C('screen-line'), 1, [2, 4]);
      rect(g, X(st.gd), rows.gun[0] + 6, X(st.gd + st.gw) - X(st.gd), rows.gun[1] - rows.gun[0] - 12, 'rgba(217,89,38,0.25)', C('s2'), 1.5); txt(g, 'gun pulse', 52, rows.gun[0] + 22, C('s2'), 11);
      const bp = []; for (let i = 0; i <= N; i++) { const u = tmax * i / N, inG = u >= st.gd && u <= st.gd + st.gw, v = inG ? st.ig * A.capture(A.field(u, st.pw, st.tau)) : 0; bp.push([X(u), rows.beam[1] - Math.min(1.5, v) / 1.5 * (rows.beam[1] - rows.beam[0] - 4)]); }
      g.beginPath(); bp.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.lineTo(X(tmax), rows.beam[1]); g.lineTo(X(0), rows.beam[1]); g.closePath(); g.globalAlpha = 0.45; g.fillStyle = C('s3'); g.fill(); g.globalAlpha = 1; line(g, bp, C('s3'), 2);
      txt(g, 'captured beam (area = dose per pulse)', 52, rows.beam[0] + 12, C('s3'), 11);
      txt(g, 'mean energy while on: ' + f1(100 * m.meanE, 0) + '% of full', X(Math.min(tmax - 0.5, st.gd + st.gw)) , rows.beam[1] - 8, C('screen-ink'), 10.5, st.gd + st.gw > tmax - 3 ? 'right' : 'left');
      const sweep = (t * 0.35 % 1) * tmax; line(g, [[X(sweep), 10], [X(sweep), 278]], 'rgba(242,183,89,0.55)', 1.5);
      // ---- pulse train ----
      g = trn.g; bg(trn); const win = 0.04, nP = Math.floor(win * st.prf);
      line(g, [[20, 60], [trn.w - 20, 60]], C('screen-line'), 1);
      for (let i = 0; i <= nP; i++) { const x = 20 + (i / st.prf) / win * (trn.w - 40), live = (i === Math.floor(t * 4 % (nP + 1))); line(g, [[x, 60], [x, live ? 14 : 24]], live ? C('lamp') : C('s3'), live ? 3 : 2); }
      txt(g, 'one pulse every ' + f1(1000 / st.prf, 1) + ' ms, each lasting ' + f1(st.pw, 1) + ' µs: the duty cycle is ' + f1(100 * m.duty, 3) + '%', 20, 78, C('screen-dim'), 10.5);
      txt(g, '40 ms', trn.w - 20, 40, C('screen-dim'), 10.5, 'right');
    });
    update();
  }

  // ====================================================================================================
  // 4. Tab: the accelerating waveguide (structures, bunching and capture, beam loading)
  // ====================================================================================================
  function tabWaveguide(box, ctx) {
    const st = ctx.st;
    const body = h('div', { class: 'stack' });
    box.appendChild(h('div', { class: 'stack' }, h('div', { class: 'row' }, segf('accel-wg-sub', 'Topic', [['struct', 'Structures'], ['bunch', 'Bunching and capture'], ['load', 'Beam loading']], st.sub, v => { st.sub = v; ctx.save(); ctx.rebuild(); })), body));
    if (st.sub === 'struct') wgStruct(body, ctx); else if (st.sub === 'bunch') wgBunch(body, ctx); else wgLoad(body, ctx);
  }

  function wgStruct(body, ctx) {
    const st = ctx.st, pr = W3() ? W3().predLen() : { el: null }, cv = makeCv(760, 250, 'Two accelerating structures drawn side by side: a travelling-wave guide with a water load and a standing-wave guide with side-coupled cavities'), chartBox = h('div'), out = h('div', { class: 'ui-tiles readouts' });
    const chart = new BL.Chart(chartBox, { aspect: 0.5, maxH: 300 }); ctx.onLeave(() => chart.destroy());
    function update() {
      ctx.save(); BL.clear(out);
      const alpha = st.alpha, tauAt = L => alpha * L;
      const Ltw = A.lengthFor(st.V, st.rtw, st.P, 'tw', 1.26), Lsw = A.lengthFor(st.V, st.rsw, st.P, 'sw');
      if (W3()) W3().guide(st, Lsw);
      // travelling wave with the attenuation set by the user: gain against length
      const gainTW = L => Math.sqrt(2 * st.rtw * st.P / alpha) * (1 - Math.exp(-alpha * L)), gainSW = L => A.swGain(st.rsw, st.P, L), pts1 = [], pts2 = [];
      for (let i = 0; i <= 60; i++) { const L = 1.6 * i / 60; pts1.push([L, gainTW(L)]); pts2.push([L, gainSW(L)]); }
      chart.set({ x: { label: 'length of guide, m', name: 'length', unit: 'm', min: 0, max: 1.6 }, y: { label: 'energy gain with no beam, MV', unit: 'MV', min: 0 },
        series: [{ name: 'Travelling wave (constant impedance)', color: '--s1', pts: pts1 }, { name: 'Standing wave', color: '--s2', pts: pts2 }], marks: [], label: 'Energy gain against guide length for the two structures' });
      for (const r of [['Length for ' + st.V + ' MeV, travelling wave', f1(Ltw, 2), 'm'], ['Length for ' + st.V + ' MeV, standing wave', f1(Lsw, 2), 'm'], ['Standing wave is shorter by', f1(100 * (1 - Lsw / Ltw), 0), '%'],
        ['Travelling wave: power left for the load', f1(100 * Math.exp(-2 * tauAt(Ltw)), 0), '%'], ['Typical gradient', f1(st.V / Ltw, 1) + ' and ' + f1(st.V / Lsw, 1), 'MV/m']]) out.appendChild(ro(r[0], r[1], r[2]));
      ctx.redraw();
    }
    body.appendChild(h('div', { class: 'stack' },
      fig(cv, 'Top: a travelling-wave guide. The wave enters at the left, gives up energy to the beam and to the copper walls as it goes, and what is left is absorbed in a water load. Bottom: a standing-wave guide in the π/2 mode. The accelerating cells (large) are coupled through small side cells that carry almost no field; the whole structure is one resonator and the field pulses in place, alternate accelerating cells having opposite sign.'),
      ctl([slider('accel-wg-v', 'Target energy gain', st.V, { min: 4, max: 20, step: 0.5, show: v => f1(v) + ' MeV' }, v => { st.V = v; update(); }),
        slider('accel-wg-p', 'RF power into the guide', st.P, { min: 1, max: 7, step: 0.1, show: v => f1(v) + ' MW' }, v => { st.P = v; update(); }),
        slider('accel-wg-rtw', 'Shunt impedance, travelling wave', st.rtw, { min: 30, max: 90, step: 1, show: v => v + ' MΩ/m' }, v => { st.rtw = v; update(); }),
        slider('accel-wg-rsw', 'Shunt impedance, standing wave', st.rsw, { min: 50, max: 140, step: 1, show: v => v + ' MΩ/m' }, v => { st.rsw = v; update(); }),
        slider('accel-wg-al', 'Travelling-wave attenuation', st.alpha, { min: 0.3, max: 2, step: 0.05, show: v => f1(v, 2) + ' Np/m' }, v => { st.alpha = v; update(); })]),
      out, pr.el, chartBox,
      h('div', { class: 'accel-two' },
        h('div', { class: 'stack' }, h('h3', { text: 'How the electron rides the wave' }),
          P('A microwave in a plain tube has a phase velocity faster than light and cannot accelerate anything. Irises (discs with holes) slow the wave until its phase velocity equals the speed of the electron, which is then pushed forward by the longitudinal field of the wave all the way along. Electrons on the forward-pointing part of the wave gain energy; the others gain less or are pushed back.'),
          eq('energy gain per metre = e E &nbsp;(for an electron on the crest; typical gradients are 10 to 15 MeV per metre)<br>dγ/dz = (e E / m c<sup>2</sup>) cos φ<br>V = √(r P L) &nbsp;(standing wave, no beam)<br>V = √(r P L) · √(2/τ) (1 − e<sup>−τ</sup>) &nbsp;(constant-impedance travelling wave, τ = α L)'),
          P('r is the shunt impedance per metre, P the RF power fed in, L the length, α the attenuation per metre. The travelling-wave factor peaks at about 0.90 near τ = 1.26: a longer guide wastes power in the walls and a shorter one throws it into the load.')),
        h('div', { class: 'stack' }, h('h3', { text: 'Travelling wave or standing wave' }),
          P('In a travelling-wave guide the power enters at one end and is used up as it moves; the remainder (typically a tenth to a third) is dumped in a load. In a standing-wave guide the wave is reflected at both ends and the structure stores energy as a resonator, so nothing is lost in a load; the π/2 mode with side-coupled cells has a high shunt impedance and tolerates small tuning errors. The price is a longer fill time and a circulator to protect the source from the reflection during the fill.'),
          P('For the same RF power a standing-wave guide gives the same energy in a shorter length, which is why compact guides for lower energies are of this type.'),
          note('Limits: shunt impedances and attenuation are typical orders of magnitude, chosen to give 10 to 15 MeV per metre, not the values of any product. No beam is present here (see the beam loading page).')))));
    ctx.add(function (t) {
      const g = cv.g; bg(cv); const x0 = 24, x1 = cv.w - 24;
      // travelling-wave guide: discs with a field envelope that decays
      txt(g, 'Travelling wave', x0, 20, C('screen-ink'), 12, 'left', 'bold'); txt(g, 'RF in →', x0, 44, C('lamp'), 11); txt(g, '→ water load', x1, 44, C('screen-dim'), 11, 'right');
      const yc = 82, nd = 26, dw = (x1 - x0 - 80) / nd, ax = x0 + 44;
      rect(g, ax, yc - 26, nd * dw, 52, null, C('screen-dim'), 1.5);
      for (let i = 0; i <= nd; i++) { const x = ax + i * dw; line(g, [[x, yc - 26], [x, yc - 9]], C('screen-dim'), 2); line(g, [[x, yc + 9], [x, yc + 26]], C('screen-dim'), 2); }
      const env = x => Math.exp(-st.alpha * 1.0 * (x - ax) / (nd * dw) * 0.9), ph = t * 2.2;
      const wv = []; for (let x = ax; x <= ax + nd * dw; x += 3) { const u = (x - ax) / dw; wv.push([x, yc - 18 * env(x) * Math.cos(TWO_PI * (u / 3 - ph))]); }
      line(g, wv, C('s1'), 2);
      for (let k = 0; k < 6; k++) { const u = ((t * 0.5 + k / 6) % 1) * nd * dw + ax, a = 0.25 + 0.75 * (1 - (u - ax) / (nd * dw)); dot(g, u, yc, 3, eCol(((u - ax) / (nd * dw))), a + 0.2); }
      rect(g, ax + nd * dw + 4, yc - 18, 28, 36, 'rgba(57,135,229,0.25)', C('s1'), 1.2, 4); txt(g, 'load', ax + nd * dw + 18, yc + 4, C('screen-ink'), 10, 'center');
      // standing wave: alternate big cells and small coupling cells
      txt(g, 'Standing wave, π/2 mode', x0, 140, C('screen-ink'), 12, 'left', 'bold'); txt(g, 'RF in → (through the side cell)', x0, 162, C('lamp'), 11);
      const yb = 205, nc = 9, cw = (x1 - x0 - 40) / (nc * 1.0), osc = Math.sin(TWO_PI * t * 0.55);
      for (let i = 0; i < nc; i++) {
        const x = x0 + 20 + i * cw, big = i % 2 === 0, sgn = Math.floor(i / 2) % 2 === 0 ? 1 : -1;
        if (big) { rect(g, x + 3, yb - 26, cw - 6, 52, null, C('screen-dim'), 1.5, 6); const a = osc * sgn; rect(g, x + 8, yb - 22, cw - 16, 44, a > 0 ? 'rgba(57,135,229,' + Math.abs(a) * 0.55 + ')' : 'rgba(217,89,38,' + Math.abs(a) * 0.55 + ')', null, 0, 4); line(g, [[x + cw / 2, yb - 20], [x + cw / 2, yb + 20]], C('screen-line'), 1, [2, 3]); }
        else { rect(g, x + 8, yb - 36, cw - 16, 14, null, C('screen-dim'), 1.2, 3); rect(g, x + 8, yb + 22, cw - 16, 14, null, C('screen-dim'), 1.2, 3); line(g, [[x + cw / 2, yb - 26], [x + cw / 2, yb + 26]], C('screen-line'), 1, [1, 3]); }
        if (big) dot(g, x + cw / 2, yb, 2.5, eCol(i / nc), 0.9);
      }
      const bx = ((t * 0.35) % 1); dot(g, x0 + 20 + bx * nc * cw, yb, 4, C('lamp'), 0.95);
      txt(g, 'accelerating cells: field alternates in sign (+ blue, − orange); coupling cells: nearly no field', x0, 246, C('screen-dim'), 10.5);
    });
    update();
  }

  // ---- bunching and capture ----
  function wgBunch(body, ctx) {
    const st = ctx.st, scene = makeCv(760, 270, 'Electrons injected at all phases of a microwave: they slip, bunch and are accelerated'), ps = makeCv(370, 250, 'Phase against energy of the electrons at a chosen position along the guide'), sp = makeCv(370, 250, 'Energy spectrum of the captured electrons at the exit');
    const out = h('div', { class: 'ui-tiles readouts' }), zRead = h('span', { class: 'num' });
    let res = null, zSel = 1, PH = null;
    function run() {
      const o = { T0: st.T0, Eb: st.Eb, E: st.E, bp0: st.bp0, Lb: st.Lb, L: st.L, nPart: 96, keep: 240, dz: 0.0005 };
      res = A.track(o); ctx.save(); if (W3()) W3().bunch(res);
      // wave phase against position for drawing: Phi(z) = k integral dz / beta_p
      const k = TWO_PI * res.o.f / C0, n = 240; PH = []; let s = 0;
      for (let i = 0; i <= n; i++) { const z = res.o.L * i / n; if (i) { const za = res.o.L * (i - 0.5) / n; s += k * (res.o.L / n) / A.betaP(za, res.o); } PH.push(s); }
      BL.clear(out);
      const b0 = A.betaOf(st.T0 * 1e-3);
      for (const r of [['Injection speed', f1(b0, 2), 'c'], ['Captured', f1(100 * res.capturedFrac, 0), '% of the injected phases'], ['Mean energy out', f1(res.meanT, 2), 'MeV'],
        ['Energy spread (rms)', f1(100 * res.relSpread, 1), '%'], ['Bunch width (rms phase)', f1(res.phiRms, 0), '°'], ['Mean phase of the bunch', f1(res.meanPhi, 0), '° from the crest'], ['Crest energy e E L', f1(st.Eb * Math.min(st.Lb, st.L) + st.E * Math.max(0, st.L - st.Lb), 1), 'MeV']]) out.appendChild(ro(r[0], r[1], r[2]));
      ctx.redraw();
    }
    const set = k => v => { st[k] = v; run(); };
    body.appendChild(h('div', { class: 'stack' },
      ctl([slider('accel-b-t0', 'Gun voltage (injection energy)', st.T0, { min: 5, max: 100, step: 1, show: v => v + ' keV' }, set('T0')),
        slider('accel-b-bp0', 'Phase velocity at the start', st.bp0, { min: 0.2, max: 1, step: 0.02, show: v => f1(v, 2) + ' c' }, set('bp0')),
        slider('accel-b-lb', 'Buncher length', st.Lb, { min: 0.03, max: 0.3, step: 0.01, show: v => f1(100 * v, 0) + ' cm' }, set('Lb')),
        slider('accel-b-eb', 'Field in the buncher', st.Eb, { min: 4, max: 30, step: 0.5, show: v => f1(v) + ' MV/m' }, set('Eb')),
        slider('accel-b-e', 'Field in the rest of the guide', st.E, { min: 4, max: 25, step: 0.5, show: v => f1(v) + ' MV/m' }, set('E')),
        slider('accel-b-l', 'Total length', st.L, { min: 0.2, max: 1.2, step: 0.05, show: v => f1(v, 2) + ' m' }, set('L'))]),
      fig(scene, 'Slow motion: a wave (blue curve) travels to the right while a continuous stream of electrons, injected at all phases, is pulled along. Dot colour shows energy (blue low, amber high); each dot rides at its own phase on the wave. Phase velocity of the wave is shown as the shading of the guide wall: dark is slow. Early cells hold the wave back to the speed of the electrons; the electrons that slip into the right phase are pulled forward and squeezed into a short bunch.'),
      out,
      h('div', { class: 'accel-two' }, h('div', { class: 'stack' }, slider('accel-b-z', 'Look at position', zSel, { min: 0, max: 1, step: 0.01, show: v => f1(100 * v * st.L, 0) + ' cm' }, v => { zSel = v; ctx.redraw(); }), fig(ps, 'Each dot is an electron: phase across, energy up. At the start the dots fill a band of all phases at one low energy; along the guide they gather into a small group near the crest.')),
        fig(sp, 'Spectrum of the electrons that leave the guide with at least 70% of the best energy. The tail on the low side belongs to electrons that were captured late.')),
      h('div', { class: 'accel-two' },
        h('div', { class: 'stack' }, h('h3', { text: 'Why a buncher' }),
          P('A thermionic gun emits a continuous stream, but the accelerating field is positive for only about a third of each microwave period, so a uniform guide would lose most of it. The first cells have a phase velocity that starts near the electron speed and rises to c. Early electrons see a weaker push than late ones, so the late ones catch up: the stream is squeezed into a bunch of a few tens of degrees, just ahead of the crest. After 10 to 20 cm the electrons are near the speed of light and the structure can be uniform.'),
          eq('dγ/dz = (e E/m c<sup>2</sup>) cos φ<br>dφ/dz = (2π/λ) (1/β − 1/β<sub>p</sub>)')),
        h('div', { class: 'stack' },
          note('Limits: one-dimensional, no space charge, no radial motion (a real guide needs focusing coils), a constant field along each section. Capture is counted by energy and not by transverse acceptance, so the percentage is a trend, not a prediction. A smooth buncher profile is assumed.')))));
    ctx.add(function (t) {
      if (!res) return;
      const o = res.o, L = o.L, f = o.f, Trf = 1 / f, tEnd = res.parts[0].t[res.parts[0].t.length - 1];
      // ---------- scene ----------
      let g = scene.g; bg(scene); const x0 = 30, x1 = scene.w - 30, yc = 138, Z = z => x0 + z / L * (x1 - x0);
      // guide wall shaded by phase velocity
      for (let i = 0; i < 60; i++) { const z = L * (i + 0.5) / 60, bp = A.betaP(z, o), w = (x1 - x0) / 60 + 1; g.fillStyle = 'rgba(143,157,182,' + (0.12 + 0.55 * (1 - bp)) + ')'; g.fillRect(Z(L * i / 60), yc - 70, w, 8); g.fillRect(Z(L * i / 60), yc + 62, w, 8); }
      line(g, [[x0, yc - 62], [x1, yc - 62]], C('screen-line'), 1); line(g, [[x0, yc + 62], [x1, yc + 62]], C('screen-line'), 1); line(g, [[x0, yc], [x1, yc]], C('screen-line'), 1, [3, 5]);
      line(g, [[Z(o.Lb), yc - 70], [Z(o.Lb), yc + 70]], C('screen-dim'), 1, [3, 4]); txt(g, 'buncher', Z(o.Lb / 2), yc - 76, C('screen-dim'), 10.5, 'center'); txt(g, 'uniform guide', Z((o.Lb + L) / 2), yc - 76, C('screen-dim'), 10.5, 'center');
      const s = t * 1.4;                                                    // time in RF periods
      const wv = []; for (let i = 0; i <= 240; i++) { const z = L * i / 240, E = (z < o.Lb ? o.Eb : o.E) / Math.max(o.Eb, o.E); wv.push([Z(z), yc - 40 * E * Math.cos(TWO_PI * s - PH[i])]); }
      line(g, wv, C('s1'), 2);
      txt(g, '+ accelerating', x1, yc - 46, C('s1'), 10.5, 'right'); txt(g, '− decelerating', x1, yc + 54, C('s1'), 10.5, 'right');
      const Tmax = Math.max(res.bestT, 0.01);
      for (let j = 0; j < res.parts.length; j++) {
        const pj = res.parts[j]; if (!pj.t.length) continue; const tj = pj.t, tend = tj[tj.length - 1], lost = res.lost[j];
        const ph0 = res.phi0[j] / TWO_PI;                                  // injection time within the period, in periods
        const tendP = tend / Trf;
        for (let c = Math.floor(s - ph0 - tendP) - 1; c <= Math.ceil(s - ph0) + 1; c++) {
          const tau = (s - (ph0 + c)) * Trf;
          if (tau < 0 || tau > tend) continue;
          let lo = 0, hi = tj.length - 1; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (tj[mid] <= tau) lo = mid; else hi = mid; }
          const u = (tau - tj[lo]) / Math.max(1e-30, tj[hi] - tj[lo]), z = pj.z[lo] + u * (pj.z[hi] - pj.z[lo]), gam = pj.g[lo] + u * (pj.g[hi] - pj.g[lo]), phi = pj.phi[lo] + u * (pj.phi[hi] - pj.phi[lo]);
          const Ep = (gam - 1) * MEC2 / Tmax, zi = clamp(Math.round(z / L * 240), 0, 240), Ez = (z < o.Lb ? o.Eb : o.E) / Math.max(o.Eb, o.E);
          if (lost && Ep < 0.02 && z > 0.5 * L) continue;
          dot(g, Z(z), yc - 40 * Ez * Math.cos(phi), 2.8, eCol(Ep), lost ? 0.4 : 0.95);
        }
      }
      txt(g, 'gun', x0, yc + 84, C('screen-dim'), 10.5); txt(g, 'exit', x1, yc + 84, C('screen-dim'), 10.5, 'right'); txt(g, 'one RF period is 0.33 ns: the picture is slowed by a factor of about a billion', scene.w / 2, scene.h - 10, C('screen-dim'), 10.5, 'center');
      // ---------- phase space at the chosen position ----------
      g = ps.g; bg(ps); const pad = [44, 14, 14, 34], pw2 = ps.w - pad[0] - pad[1], ph2 = ps.h - pad[2] - pad[3];
      const idx = Math.round(zSel * (res.parts[0].z.length - 1));
      let tm = 0; for (const pj of res.parts) tm = Math.max(tm, (pj.g[idx] - 1) * MEC2); tm = Math.max(tm * 1.1, 0.05);
      line(g, [[pad[0], ps.h - pad[3]], [ps.w - pad[1], ps.h - pad[3]]], C('screen-dim'), 1); line(g, [[pad[0], pad[2]], [pad[0], ps.h - pad[3]]], C('screen-dim'), 1);
      const wrap = p => { p = p % TWO_PI; if (p > Math.PI) p -= TWO_PI; if (p < -Math.PI) p += TWO_PI; return p; };
      line(g, [[pad[0] + pw2 / 2, pad[2]], [pad[0] + pw2 / 2, ps.h - pad[3]]], C('screen-line'), 1, [3, 4]); txt(g, 'crest', pad[0] + pw2 / 2, pad[2] + 10, C('screen-dim'), 10, 'center');
      for (let j = 0; j < res.parts.length; j++) { const pj = res.parts[j], p = wrap(pj.phi[idx]), E = (pj.g[idx] - 1) * MEC2; dot(g, pad[0] + (p + Math.PI) / TWO_PI * pw2, ps.h - pad[3] - E / tm * ph2, 2.6, res.captured[j] ? C('lamp') : C('s1'), res.captured[j] ? 0.95 : 0.6); }
      txt(g, 'phase, −180° to +180°', pad[0] + pw2 / 2, ps.h - 10, C('screen-dim'), 10.5, 'center'); txt(g, f1(tm, 1) + ' MeV', pad[0] - 4, pad[2] + 8, C('screen-dim'), 10.5, 'right'); txt(g, '0', pad[0] - 4, ps.h - pad[3], C('screen-dim'), 10.5, 'right');
      txt(g, 'kinetic energy at ' + f1(100 * zSel * L, 0) + ' cm', pad[0] + 6, pad[2] + 22, C('screen-ink'), 10.5);
      // ---------- spectrum ----------
      g = sp.g; bg(sp); const sx = A.spectrum(res, 32, res.bestT * 1.05), mx = Math.max(1, ...sx.counts);
      line(g, [[pad[0], sp.h - pad[3]], [sp.w - pad[1], sp.h - pad[3]]], C('screen-dim'), 1);
      const bwid = pw2 / 32; sx.counts.forEach((c, i) => { rect(g, pad[0] + i * bwid + 1, sp.h - pad[3] - c / mx * ph2, bwid - 2, c / mx * ph2, eCol(i / 32), null); });
      txt(g, 'kinetic energy, 0 to ' + f1(sx.top, 1) + ' MeV', pad[0] + pw2 / 2, sp.h - 10, C('screen-dim'), 10.5, 'center'); txt(g, 'number of electrons', pad[0] + 4, pad[2] + 10, C('screen-dim'), 10.5);
      txt(g, 'mean ' + f1(res.meanT, 2) + ' MeV, spread ' + f1(100 * res.relSpread, 1) + '%', sp.w - pad[1], pad[2] + 22, C('screen-ink'), 10.5, 'right');
    });
    run();
  }

  // ---- beam loading and the energy switch ----
  function wgLoad(body, ctx) {
    const st = ctx.st, chartBox = h('div'), out = h('div', { class: 'ui-tiles readouts' }), cv = makeCv(760, 130, 'Energy gain and beam current in the two modes');
    const chart = new BL.Chart(chartBox, { aspect: 0.5, maxH: 300 }); ctx.onLeave(() => chart.destroy());
    function update() {
      ctx.save(); BL.clear(out);
      const rL = st.r * st.Lg * (st.low ? st.lowFrac : 1), pts = [], pts2 = [];
      for (let i = 0; i <= 60; i++) { const I = 0.4 * i / 60; pts.push([I * 1000, A.loaded(st.r * (st.low ? st.lowFrac : 1), st.Lg, st.P, I)]); pts2.push([I * 1000, A.loaded(st.r, st.Lg, st.P * 0.5, I)]); }
      const Vx = A.loaded(st.r * (st.low ? st.lowFrac : 1), st.Lg, st.P, st.Ix / 1000), V0 = A.swGain(st.r * (st.low ? st.lowFrac : 1), st.P, st.Lg), Ve = A.loaded(st.r * (st.low ? st.lowFrac : 1), st.Lg, st.P, st.Ie / 1000);
      chart.set({ x: { label: 'beam current in the guide, mA', name: 'current', unit: 'mA', min: 0, max: 400 }, y: { label: 'energy of the beam leaving the guide, MeV', unit: 'MeV', min: 0 },
        series: [{ name: 'Load line at full RF power', color: '--s1', pts: pts }, { name: 'Load line at half RF power', color: '--s2', pts: pts2, dash: [5, 4] }], marks: [{ x: st.Ie, label: 'electron mode' }, { x: st.Ix, label: 'X-ray mode' }], label: 'Output energy against beam current' });
      for (const r of [['Unloaded energy', f1(V0, 2), 'MeV'], ['X-ray mode, ' + st.Ix + ' mA', f1(Vx, 2), 'MeV'], ['Loss from loading, X-ray', f1(100 * (1 - Vx / V0), 1), '%'], ['Electron mode, ' + st.Ie + ' mA', f1(Ve, 2), 'MeV'], ['Beam power, X-ray mode', f1(Vx * st.Ix / 1000, 2), 'MW'], ['RF power into the walls', f1(st.P - Vx * st.Ix / 1000, 2), 'MW']]) out.appendChild(ro(r[0], r[1], r[2]));
      ctx.redraw();
    }
    body.appendChild(h('div', { class: 'stack' },
      ctl([slider('accel-l-p', 'RF power into the guide', st.P, { min: 1, max: 7, step: 0.1, show: v => f1(v) + ' MW' }, v => { st.P = v; update(); }),
        slider('accel-l-r', 'Shunt impedance', st.r, { min: 50, max: 140, step: 1, show: v => v + ' MΩ/m' }, v => { st.r = v; update(); }),
        slider('accel-l-len', 'Guide length', st.Lg, { min: 0.2, max: 1.5, step: 0.05, show: v => f1(v, 2) + ' m' }, v => { st.Lg = v; update(); }),
        slider('accel-l-ix', 'Beam current, X-ray mode', st.Ix, { min: 20, max: 400, step: 5, show: v => v + ' mA' }, v => { st.Ix = v; update(); }),
        slider('accel-l-ie', 'Beam current, electron mode', st.Ie, { min: 1, max: 100, step: 1, show: v => v + ' mA' }, v => { st.Ie = v; update(); }),
        segf('accel-l-sw', 'Energy switch', [['high', 'High energy'], ['low', 'Low energy']], st.low ? 'low' : 'high', v => { st.low = v === 'low'; update(); }),
        slider('accel-l-lf', 'Low-energy setting: fraction of the guide in use', st.lowFrac, { min: 0.3, max: 0.9, step: 0.05, show: v => f1(100 * v, 0) + '%' }, v => { st.lowFrac = v; update(); })]),
      out, chartBox, fig(cv, 'The beam current takes power from the field: more current, lower energy.'),
      h('div', { class: 'accel-two' },
        h('div', { class: 'stack' }, h('h3', { text: 'The load line' }),
          P('Every electron that is accelerated carries energy out of the field. If the RF power is fixed, the field falls as the beam current rises. Balancing the power gives the load line:'),
          eq('P = V<sup>2</sup>/(r L) + I V<br>V = (r L / 2) [ √(I<sup>2</sup> + 4P/(r L)) − I ]'),
          P('(Power in = power lost in the walls + power given to the beam; r L in MΩ, I in A, P in MW, V in MV.) With the X-ray current of about 100 to 200 mA the energy falls by a tenth or more below its no-beam value; with the small current used for electron beams it hardly changes. This is why the energy of a linac can be set with the RF power and the gun current together, and why a changed gun current moves the energy and the profile as well as the dose rate.'),
          P('Beam loading also depends on the coupling and the pulse time structure; this is the steady-state limit.')),
        h('div', { class: 'stack' }, h('h3', { text: 'X-ray and electron modes' }),
          P('In X-ray mode the electrons strike a thin target and only a small fraction of their energy becomes useful photons, so the current is high (of the order of 100 mA in the pulse). In electron mode the target is out of the way and the foils scatter the beam, so far less current is used, the loading is small and the energy is higher for the same RF power.'),
          h('h3', { text: 'The energy switch' }),
          P('A linac with two X-ray energies has a mechanism that changes the field pattern: in a standing-wave guide a cavity near the middle is detuned, so the cells after it carry less field. In the model the low-energy setting uses only part of the guide. After any change of energy the bending magnet current must change with it, or the beam will not reach the target.'),
          note('Limits: teaching model of power balance only. The detuned fraction and the currents are typical values and are not the settings of any product. Electron mode here shows the loading only; the real mode also adds the foils (see Target and foils).')))));
    ctx.add(function (t) {
      const g = cv.g; bg(cv); const xr = 20, wbar = cv.w - 40;
      const V0 = A.swGain(st.r * (st.low ? st.lowFrac : 1), st.P, st.Lg), rr = st.r * (st.low ? st.lowFrac : 1);
      const rows = [['X-ray mode', st.Ix, 30], ['Electron mode', st.Ie, 80]];
      for (const [name, I, y] of rows) {
        const V = A.loaded(rr, st.Lg, st.P, I / 1000), top = 20;
        rect(g, xr, y, wbar * 0.55, 18, C('screen-2'), C('screen-line'), 1, 4); rect(g, xr, y, wbar * 0.55 * V / Math.max(top, V0), 18, eCol(V / Math.max(top, V0)), null, 0, 4);
        txt(g, name + ': ' + f1(V, 1) + ' MeV (' + I + ' mA)', xr, y - 6, C('screen-ink'), 11);
        const nd = Math.max(1, Math.round(I / 12)); for (let k = 0; k < nd; k++) { const x = xr + wbar * 0.6 + ((t * 120 + k * 35) % (wbar * 0.4)); dot(g, x, y + 9 + ((k * 7) % 11 - 5) * 0.7, 2.2, C('lamp'), 0.9); }
      }
    });
    update();
  }

  // ====================================================================================================
  // 5. Tab: RF sources (magnetron, klystron) and automatic frequency control
  // ====================================================================================================
  function tabRF(box, ctx) {
    const st = ctx.st, mag = makeCv(370, 300, 'A magnetron in cross-section with rotating charge spokes'), kly = makeCv(370, 300, 'A klystron: a velocity-modulated beam drifting and forming bunches');
    const xOut = h('div', { class: 'ui-tiles readouts' }), aOut = h('div', { class: 'ui-tiles readouts' }), bx1 = h('div'), bx2 = h('div');
    const c1 = new BL.Chart(bx1, { aspect: 0.45, maxH: 280 }), c2 = new BL.Chart(bx2, { aspect: 0.4, maxH: 240 }); ctx.onLeave(() => { c1.destroy(); c2.destroy(); });
    const F0 = 2998e6; let sim = null;
    function params() { return { f0: F0, pull: st.pull * 1e3, step: st.hot, tstep: 20, tw: st.tw, tmax: 200, dt: 0.5, Q: st.Q, afc: st.afc, kp: 0.5, ki: st.ki, range: 2e6 }; }
    function runAfc() {
      ctx.save(); sim = A.afcSim(params()); const off = A.afcSim(Object.assign(params(), { afc: false }));
      BL.clear(aOut);
      const end = sim[sim.length - 1], minP = Math.min(...sim.map(s => s.power)), worst = off.reduce((m, s) => Math.max(m, Math.abs(s.df)), 0);
      for (const r of [['Guide resonance shift', f1((end.fres - F0) / 1e3, 0), 'kHz'], ['Resonance width (f / Q)', f1(F0 / st.Q / 1e3, 0), 'kHz'], ['Final detuning', f1(end.df / 1e3, 1), 'kHz'], ['Lowest field power', f1(100 * minP, 0), '% of tuned'], ['Without AFC: worst detuning', f1(worst / 1e3, 0), 'kHz']]) aOut.appendChild(ro(r[0], r[1], r[2]));
      ctx.redraw();
    }
    function drawAfc(t) {
      if (!sim) return;
      const frac = reduced() ? 1 : clamp(((t * 0.1) % 1.2), 0.02, 1), n = Math.max(2, Math.round(frac * sim.length)), part = sim.slice(0, n);
      c1.set({ x: { label: 'time, s', name: 'time', unit: 's', min: 0, max: 200 }, y: { label: 'frequency minus 2998 MHz, kHz', unit: 'kHz' },
        series: [{ name: 'Guide resonance', color: '--s1', pts: part.map(s => [s.t, (s.fres - F0) / 1e3]) }, { name: 'Source frequency', color: '--s2', pts: part.map(s => [s.t, (s.fsrc - F0) / 1e3]), dash: [5, 4] }],
        marks: [{ x: 20, label: 'guide starts to warm' }], label: 'Guide resonance and source frequency against time' });
      c2.set({ x: { label: 'time, s', name: 'time', unit: 's', min: 0, max: 200 }, y: { label: 'field power, % of tuned', unit: '%', min: 0, max: 100 },
        series: [{ name: 'Power in the guide', color: '--s3', pts: part.map(s => [s.t, 100 * s.power]), fill: true }], label: 'Field power against time' });
    }
    box.appendChild(h('div', { class: 'stack' },
      h('div', { class: 'accel-two' }, fig(mag, 'Magnetron: electrons leave the central cathode, are bent by the magnetic field (out of the page) and form rotating spokes that excite the ring of cavities in the anode block. It is a self-excited oscillator: the cavities set the frequency and the spokes keep it running.'),
        h('div', { class: 'stack' }, fig(kly, 'Klystron: an RF signal (from a small, stable oscillator) modulates the speed of a continuous beam in the input cavity; in the drift tube the faster electrons catch the slower ones and form bunches; the bunches give up their energy to the output cavity.'),
          slider('accel-rf-drive', 'Input drive (speed modulation depth)', st.drive, { min: 0, max: 0.2, step: 0.005, show: v => f1(100 * v, 1) + '%' }, v => { st.drive = v; ctx.save(); updX(); ctx.redraw(); }))),
      xOut,
      h('div', { class: 'scroll-x' }, h('table', { class: 'tbl accel-tbl' }, h('thead', null, h('tr', null, ['', 'Magnetron', 'Klystron'].map(x => h('th', { text: x })))),
        h('tbody', null, [
          ['What it is', 'A self-excited oscillator: it makes its own RF.', 'An amplifier: it boosts a small RF input by 40 to 50 dB (typical).'],
          ['Frequency is set by', 'The cavities in the anode block, pulled a little by the load and the temperature. A tuner (plunger) adjusts it, which is why it needs automatic frequency control.', 'The low-power driver, so it is fixed and stable. The cavities only have to be tuned once.'],
          ['Typical peak power', 'About 2 to 3 MW (lower and medium energies).', 'About 5 to 7.5 MW and more (medium and high energies).'],
          ['Size and weight', 'Small and light: it can sit in the gantry.', 'Long, heavy, with a focusing coil and an oil tank: usually in the stand or the gantry base, with a longer waveguide.'],
          ['Cost and life', 'Cheaper; life measured in a year or two of clinical use (typical).', 'Dearer; longer life (typical).'],
          ['In clinical terms', 'Frequency drift gives energy and dose rate drift unless AFC works. Arcing and a short life are the usual faults.', 'Stable output and well suited to high energy; needs a driver, a high-voltage modulator and careful cooling.']
        ].map(r => h('tr', null, h('td', null, h('b', { text: r[0] })), h('td', { text: r[1] }), h('td', { text: r[2] })))))),
      note('Values are typical orders of magnitude and are not the specification of any product.'),
      h('h3', { text: 'Automatic frequency control (AFC)' }),
      P('A copper guide that warms by a few degrees grows by a few parts in 10<sup>5</sup> and its resonant frequency falls with it. A guide with a loaded quality factor Q accepts only a band of width f/Q around its resonance, so a small drift moves the magnetron outside the band: the field falls, the energy and the dose rate drop, and the reflected power rises. A discriminator compares the frequency of the source with the guide and a motor moves the magnetron tuner until the two agree.'),
      eq('f<sub>res</sub> = f<sub>0</sub> (1 − α<sub>Cu</sub> ΔT) &nbsp; with α<sub>Cu</sub> ≈ 16.5 × 10<sup>−6</sup> per kelvin (about −50 kHz per degree at 2998 MHz)<br>field power ∝ 1 / [ 1 + (2 Q Δf / f<sub>0</sub>)<sup>2</sup> ]'),
      ctl([slider('accel-rf-hot', 'Guide warms by', st.hot, { min: 0, max: 10, step: 0.5, show: v => f1(v) + ' °C' }, v => { st.hot = v; runAfc(); }),
        slider('accel-rf-tw', 'Warm-up time constant', st.tw, { min: 10, max: 120, step: 5, show: v => v + ' s' }, v => { st.tw = v; runAfc(); }),
        slider('accel-rf-q', 'Loaded Q of the guide', st.Q, { min: 2000, max: 12000, step: 250, show: v => v }, v => { st.Q = v; runAfc(); }),
        slider('accel-rf-pull', 'Source starts off tune by', st.pull, { min: -300, max: 300, step: 10, show: v => v + ' kHz' }, v => { st.pull = v; runAfc(); }),
        slider('accel-rf-ki', 'AFC loop gain', st.ki, { min: 0.02, max: 0.5, step: 0.01, show: v => f1(v, 2) + ' per s' }, v => { st.ki = v; runAfc(); }),
        segf('accel-rf-afc', 'Automatic frequency control', [['on', 'On'], ['off', 'Off']], st.afc ? 'on' : 'off', v => { st.afc = v === 'on'; runAfc(); })]),
      aOut, h('div', { class: 'accel-two' }, bx1, bx2),
      P('With the control off the field power falls as the guide warms and the dose rate and energy follow it; with it on the tuner follows the guide, and the loop gain sets how fast. A change of dose rate or a cold start is the usual cause in practice.'),
      note('Limits: a first-order model of heating and a simple integral controller; a real discriminator and motor have dead zones and limited speed. The warm-up time constant and the quality factor are typical.')));
    const M = 0.1;
    function updX() {
      BL.clear(xOut); const X = st.drive * 2 * Math.PI * 1.6;
      for (const r of [['Bunching parameter X = M ω L / v', f1(X, 2), ''], ['Bunching at the output cavity', X < 0.3 ? 'weak' : X < 0.9 ? 'building' : X < 1.3 ? 'strong' : 'over-bunched', ''], ['Output cavity drive', f1(100 * clamp(X / 1.1, 0, 1), 0), '% of the best']]) xOut.appendChild(ro(r[0], r[1], r[2]));
    }
    updX();
    ctx.add(function (t) {
      drawAfc(t);
      // ---------- magnetron ----------
      let g = mag.g; bg(mag); const cx = 185, cy = 150, ns = 8, ang = t * 0.9;
      g.beginPath(); g.arc(cx, cy, 118, 0, TWO_PI); g.fillStyle = C('screen-2'); g.fill(); g.strokeStyle = C('screen-dim'); g.lineWidth = 2; g.stroke();
      for (let i = 0; i < ns; i++) {
        const a = TWO_PI * i / ns, ca = Math.cos(a), sa = Math.sin(a), phase = Math.sin(TWO_PI * t * 0.7) * (i % 2 ? 1 : -1);
        g.save(); g.translate(cx + ca * 90, cy + sa * 90); g.rotate(a); rect(g, -22, -9, 44, 18, phase > 0 ? 'rgba(57,135,229,' + (0.15 + 0.45 * Math.abs(phase)) + ')' : 'rgba(217,89,38,' + (0.15 + 0.45 * Math.abs(phase)) + ')', C('screen-dim'), 1, 3); g.restore();
      }
      g.beginPath(); g.arc(cx, cy, 66, 0, TWO_PI); g.fillStyle = C('screen'); g.fill(); g.strokeStyle = C('screen-dim'); g.lineWidth = 1.5; g.stroke();
      g.beginPath(); g.arc(cx, cy, 20, 0, TWO_PI); g.fillStyle = C('screen-line'); g.fill(); g.strokeStyle = C('lamp'); g.lineWidth = 1.5; g.stroke();
      for (let k = 0; k < 4; k++) for (let j = 0; j < 9; j++) { const r = 24 + j * 4.6, a = ang + k * Math.PI / 2 - (r - 24) * 0.035 + (j % 2) * 0.03; dot(g, cx + r * Math.cos(a), cy + r * Math.sin(a), 2, C('lamp'), 0.9); }
      txt(g, 'cathode', cx, cy + 4, C('screen-ink'), 10, 'center'); txt(g, 'anode cavities (8)', cx, 24, C('screen-ink'), 11, 'center'); txt(g, 'B out of the page', 12, 292, C('screen-dim'), 10.5);
      txt(g, 'four spokes, in step with the cavity fields', cx, 282, C('screen-dim'), 10.5, 'center');
      line(g, [[cx + 118, cy], [cx + 150, cy]], C('lamp'), 3); txt(g, 'RF out', cx + 150, cy - 8, C('lamp'), 10.5, 'right');
      // ---------- klystron ----------
      g = kly.g; bg(kly); const xi = 95, xo = 262, yb = 150, xe = 332, perLen = xo - xi, v0 = perLen / 1.6, s = t * 0.5;
      rect(g, 10, yb - 28, 40, 56, C('screen-2'), C('screen-dim'), 1.2, 4); txt(g, 'gun', 30, yb + 4, C('screen-ink'), 10.5, 'center');
      line(g, [[50, yb - 12], [xe, yb - 12]], C('screen-dim'), 1.5); line(g, [[50, yb + 12], [xe, yb + 12]], C('screen-dim'), 1.5);
      rect(g, xi - 14, yb - 36, 28, 72, 'rgba(57,135,229,0.18)', C('s1'), 1.2, 4); txt(g, 'input cavity', xi, yb - 44, C('s1'), 10.5, 'center');
      rect(g, xo - 14, yb - 36, 28, 72, 'rgba(242,183,89,' + (0.1 + 0.4 * clamp(st.drive * 10 * Math.sin(Math.PI * clamp(2 * Math.PI * 1.6 * st.drive / 1.1, 0, 1)), 0, 1)) + ')', C('lamp'), 1.2, 4); txt(g, 'output cavity', xo, yb - 44, C('lamp'), 10.5, 'center');
      rect(g, xe, yb - 22, 20, 44, C('screen-line'), C('screen-dim'), 1.2, 3); txt(g, 'collector', xe + 10, yb + 38, C('screen-dim'), 9.5, 'center');
      txt(g, 'drift tube', (xi + xo) / 2, yb + 38, C('screen-dim'), 10.5, 'center'); line(g, [[xi - 50, yb - 62], [xi - 14, yb - 62]], C('s1'), 2); txt(g, 'RF in', xi - 52, yb - 59, C('s1'), 10.5, 'right'); line(g, [[xo + 14, yb - 62], [xo + 60, yb - 62]], C('lamp'), 3); txt(g, 'RF out', xo + 62, yb - 59, C('lamp'), 10.5);
      for (let k = Math.floor((s - 4) * 24); k <= Math.ceil((s + 1.1) * 24); k++) {
        const s0 = k / 24, dtp = s - s0;
        if (dtp < 0) { const x = xi + v0 * dtp; if (x > 50) dot(g, x, yb + ((k * 7) % 9 - 4), 2.2, C('s1'), 0.75); continue; }
        const v = v0 * (1 + st.drive * Math.sin(TWO_PI * s0)), x = xi + v * dtp;
        if (x > xe + 18) continue; dot(g, x, yb + ((k * 7) % 9 - 4), 2.2, x < xo ? C('s1') : C('lamp'), 0.9);
      }
      g.setLineDash([]); txt(g, 'ballistic bunching, no space charge', 12, 292, C('screen-dim'), 10.5);
    });
    runAfc();
  }

  // ====================================================================================================
  // 6. Tab: beam transport (bending magnets, the 270 degree achromat, steering)
  // ====================================================================================================
  function tabBend(box, ctx) {
    const st = ctx.st, cv = makeCv(760, 420, 'Electron paths through the bending magnet system, for three momenta'), out = h('div', { class: 'ui-tiles readouts' }), tbl = h('div', { class: 'scroll-x' }), pbox = h('div');
    const chart = new BL.Chart(pbox, { aspect: 0.4, maxH: 260 }); ctx.onLeave(() => chart.destroy());
    let geo = null;
    const rho = () => A.bendRadius(st.T, st.B);
    function calc() {
      ctx.save(); const r = rho(), sp = st.spread / 100, d = st.drift / 100, x0 = st.x0 / 1000, th0 = st.th0 / 1000;
      const els = A.elements(st.kind, r, d), rays = [[-sp, C('s1')], [0, C('lamp')], [sp, C('s2')]].map(a => ({ delta: a[0], col: a[1], tr: A.trace(els, r, a[0], x0, th0) }));
      const ideal = A.trace(els, r, 0, 0, 0);
      // slit at the middle of the 180 degree magnet (after the 3rd element)
      const slitIdx = 2, wslit = st.slit / 1000; let Dm = 0;
      if (st.kind === 'b270') {
        Dm = A.midDispersion(r);
        for (const ry of rays) { const m = ry.tr.marks[slitIdx], nm = ry.tr.nom[slitIdx], nx = -Math.sin(nm.h), ny = Math.cos(nm.h); const off = (m.x - nm.x) * nx + (m.y - nm.y) * ny; ry.slitOff = off; ry.stopped = Math.abs(off) > wslit; }
      }
      geo = { r: r, rays: rays, ideal: ideal, Dm: Dm, wslit: wslit, els: els };
      BL.clear(out);
      const e0 = A.exitError(st.kind, r, 0, x0, th0, d), ep = A.exitError(st.kind, r, sp, x0, th0, d), em = A.exitError(st.kind, r, -sp, x0, th0, d);
      for (const q of [['Momentum p c', f1(A.pcOf(st.T), 2), 'MeV'], ['Radius of curvature', f1(100 * r, 2), 'cm'], ['Bend radius = p / (e B)', '', ''], ['Slit passes momentum within', st.kind === 'b270' ? f1(100 * wslit / Math.abs(Dm), 1) : '–', st.kind === 'b270' ? '%' : ''],
        ['Beam at the target: offset', f1(1000 * e0.dx, 2), 'mm'], ['Beam at the target: angle', f1(1000 * e0.dth, 1), 'mrad']]) if (q[1] !== '') out.appendChild(ro(q[0], q[1], q[2]));
      // table of exit error against momentum for the two systems
      BL.clear(tbl);
      const rows = [['b90', '90° magnet'], ['b270', '270° achromat'], ['b270s', '270° in one magnet']].map(k => {
        const a = A.exitError(k[0], r, sp, 0, 0, d), b = A.exitError(k[0], r, -sp, 0, 0, d);
        return h('tr', null, h('td', { text: k[1] }), h('td', { class: 'n', text: f1(1000 * a.dx, 2) }), h('td', { class: 'n', text: f1(1000 * b.dx, 2) }), h('td', { class: 'n', text: f1(1000 * a.dth, 1) }), h('td', { class: 'n', text: f1(1000 * b.dth, 1) }));
      });
      tbl.appendChild(h('table', { class: 'tbl' }, h('thead', null, h('tr', null, [['System', false], ['x at +' + f1(st.spread, 0) + '%, mm', true], ['x at −' + f1(st.spread, 0) + '%, mm', true], ['angle at +, mrad', true], ['angle at −, mrad', true]].map(c => h('th', { class: c[1] ? 'n' : null, text: c[0] })))), h('tbody', null, rows)));
      // steering error on the profile
      const sp0 = A.steerProfile({ sigma: 0.2, zf: 10, sad: 100, thE: 14 * DEG, pos: 0, ang: 0 }), spE = A.steerProfile({ sigma: 0.2, zf: 10, sad: 100, thE: 14 * DEG, pos: 100 * e0.dx, ang: e0.dth });
      chart.set({ x: { label: 'distance from the axis at 100 cm, cm', name: 'position', unit: 'cm' }, y: { label: 'relative dose, flattened beam', unit: '', min: 0.5, max: 1.15 },
        series: [{ name: 'Beam centred', color: '--s1', pts: sp0.x.map((x, i) => [x, sp0.y[i]]) }, { name: 'With the steering error', color: '--s2', pts: spE.x.map((x, i) => [x, spE.y[i]]) }], label: 'Profile with and without a steering error' });
      out.appendChild(ro('Asymmetry from this error', f1(100 * spE.asym, 1), '%'));
      ctx.redraw();
    }
    const set = k => v => { st[k] = v; calc(); };
    box.appendChild(h('div', { class: 'stack' },
      ctl([segf('accel-bend-kind', 'System', [['b90', '90° magnet'], ['b270', '270° achromat'], ['b270s', '270° single magnet']], st.kind, v => { st.kind = v; ctx.save(); calc(); }),
        slider('accel-bend-t', 'Electron energy at the magnet', st.T, { min: 4, max: 20, step: 0.5, show: v => f1(v) + ' MeV' }, set('T')),
        slider('accel-bend-b', 'Magnet field', st.B, { min: 0.1, max: 1.5, step: 0.05, show: v => f1(v, 2) + ' T' }, set('B')),
        slider('accel-bend-sp', 'Energy spread shown', st.spread, { min: 0.5, max: 8, step: 0.5, show: v => '±' + f1(v) + '%' }, set('spread')),
        slider('accel-bend-slit', 'Slit half-width (270° system)', st.slit, { min: 1, max: 20, step: 0.5, show: v => f1(v) + ' mm' }, set('slit')),
        slider('accel-bend-d', 'Drift to the target', st.drift, { min: 0, max: 30, step: 1, show: v => v + ' cm' }, set('drift')),
        slider('accel-bend-x0', 'Steering error: beam offset on entry', st.x0, { min: -3, max: 3, step: 0.1, show: v => f1(v) + ' mm' }, set('x0')),
        slider('accel-bend-th0', 'Steering error: beam angle on entry', st.th0, { min: -20, max: 20, step: 0.5, show: v => f1(v) + ' mrad' }, set('th0'))]),
      fig(cv, 'Three momenta leave the guide together: low (blue), nominal (amber) and high (orange); the dashed grey line is the central ray with no steering error. In the 90° magnet the rays leave at different angles and positions. In the 270° system (45° + 180° + 45° with drifts of one radius between them) the spread is largest at the slit in the middle and is cancelled again by the end: all three rays meet at the exit at nearly the same point and angle. The magnet drawn is a sector with fixed field; the field regions are shaded.'),
      out, h('h3', { text: 'Where the electrons end up' }), tbl,
      note('Positions are across the central ray at the end of the drift; angles are relative to the central ray. Residual at the achromat is second order: it grows as the square of the momentum offset.'),
      h('div', { class: 'accel-two' },
        h('div', { class: 'stack' }, h('h3', { text: 'Bending, and why 270°' }),
          eq('r = p / (e B) &nbsp; or &nbsp; r [m] = p c [MeV] / (299.8 B [T])<br>p c = √( T<sup>2</sup> + 2 T m c<sup>2</sup> )'),
          P('A 6 MeV electron has p c = 6.49 MeV, so in 1 T its radius is 2.2 cm; real magnets use a few tenths of a tesla and a radius of a few centimetres. A 90° magnet bends higher momenta less, so a beam with an energy spread leaves as a fan and the spot on the target moves with the energy.'),
          P('The 270° system is built so that its dispersion is zero at the exit: the dispersion (displacement per unit fractional momentum) is 1.7 ρ at the middle, where the slit sits and passes only a band ±w / D, and returns to zero. The model is the simplest first-order achromat: 45°, a drift of ρ, 180°, a drift of ρ, 45°. Real machines also use edge focusing or quadrupoles.')),
        h('div', { class: 'stack' }, h('h3', { text: 'Steering, focusing and the profile' }),
          P('Steering coils shift and tilt the beam before the magnet; the system maps this to an offset and tilt at the target. The flattening filter is centred and shaped to cancel the forward peak, so a moved spot is cut more on one side and the profile tilts. The chart is an illustrative model (a Gaussian forward peak of 0.2 rad width, filter 10 cm from the target): it shows the size of the effect, about a percent or two per millimetre, not the response of a machine.'),
          P('Machine QA checks the symmetry for this reason: see <a href="#qa">Machine QA</a>. The monitor chamber (see Monitoring) feeds back to the steering coils to null the error.'),
          note('Limits: the magnets are ideal sectors with sharp edges and no focusing out of the plane; the beam is a single ray. Energy spread and the positions are for ray tracing, not a beam envelope.'))), pbox));
    ctx.add(function (t) {
      if (!geo) return;
      const g = cv.g; bg(cv);
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (const ry of geo.rays.concat([{ tr: geo.ideal }])) for (const p of ry.tr.path) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
      const pad = 40, sc = Math.min((cv.w - 2 * pad) / Math.max(1e-6, x1 - x0), (cv.h - 2 * pad) / Math.max(1e-6, y1 - y0));
      const ox = (cv.w - sc * (x1 - x0)) / 2 - sc * x0, oy = (cv.h + sc * (y1 - y0)) / 2 + sc * y0, X = p => [ox + sc * p[0], oy - sc * p[1]];
      // field regions: wide translucent strokes along the central path of the magnets
      const nom = geo.ideal.path; let idx = 0;
      geo.els.forEach((e, i) => {
        const n = e.d !== undefined ? 1 : Math.max(2, Math.ceil(Math.abs(e.b) / 4)); const seg = geo.ideal.path.slice(idx, idx + n + 1); idx += n;
        if (e.d === undefined) { g.lineCap = 'butt'; line(g, seg.map(X), 'rgba(143,157,182,0.22)', Math.max(8, sc * geo.r * 0.9)); }
      });
      line(g, geo.ideal.path.map(X), C('screen-dim'), 1, [4, 4]);
      for (const ry of geo.rays) {
        let path = ry.tr.path;
        if (ry.stopped) path = path.slice(0, ry.tr.marks[2].i + 1);
        line(g, path.map(X), ry.col, 2); const L = path.length;
        if (!ry.stopped) for (let k = 0; k < 3; k++) { const u = ((t * 0.25 + k / 3) % 1) * (L - 1), i = Math.floor(u), f = u - i, a = path[i], b = path[Math.min(L - 1, i + 1)]; const q = X([a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1])]); dot(g, q[0], q[1], 3.5, ry.col); }
        else { const q = X(path[path.length - 1]); line(g, [[q[0] - 5, q[1] - 5], [q[0] + 5, q[1] + 5]], C('bad'), 2); line(g, [[q[0] - 5, q[1] + 5], [q[0] + 5, q[1] - 5]], C('bad'), 2); }
      }
      // slit jaws at the middle of the 180 degree magnet
      if (st.kind === 'b270') { const m = geo.rays[1].tr.nom[2], p = X([m.x, m.y]), nx = -Math.sin(m.h), ny = Math.cos(m.h), w = geo.wslit; const a = X([m.x + (w) * nx, m.y + w * ny]), b = X([m.x - w * nx, m.y - w * ny]);
        line(g, [[a[0], a[1]], [a[0] + (a[0] - p[0]) * 3, a[1] + (a[1] - p[1]) * 3]], C('screen-ink'), 3); line(g, [[b[0], b[1]], [b[0] + (b[0] - p[0]) * 3, b[1] + (b[1] - p[1]) * 3]], C('screen-ink'), 3); txt(g, 'energy slit', p[0] + 8, p[1] - 12, C('screen-ink'), 10.5); }
      const s0 = X([0, 0]); txt(g, 'from the guide', Math.max(6, s0[0] - 4), s0[1] - 12, C('screen-dim'), 10.5); const e = X([geo.ideal.x, geo.ideal.y]); dot(g, e[0], e[1], 5, C('lamp')); txt(g, 'target', e[0] + 8, e[1] + 4, C('lamp'), 10.5);
      txt(g, 'radius ' + f1(100 * geo.r, 1) + ' cm; scale bar 5 cm', 10, cv.h - 10, C('screen-dim'), 10.5); line(g, [[cv.w - 20 - sc * 0.05, cv.h - 14], [cv.w - 20, cv.h - 14]], C('screen-ink'), 2);
    });
    calc();
  }

  // ====================================================================================================
  // 7. Tab: target, bremsstrahlung and the electron foils
  // ====================================================================================================
  const BREM_BEAMS = [['mv6', '6 MV'], ['mv10', '10 MV'], ['mv15', '15 MV'], ['mv18', '18 MV']], BREM_COL = { mv6: '--s1', mv10: '--s2', mv15: '--s3', mv18: '--s4' };
  const BREM = { runs: {} };
  // A short run of the engine: electrons on the head's target and primary collimator, no flattening filter; photon energy fluence across a plane 37 cm away.
  A.bremStart = (beam, n) => {
    const sc = BL.headScene({ beam: beam, filter: false, field: 40 }); BL.bench.load(sc); const W = BL.bench.W, B = BL.B; B.seed(1000 + n % 97);
    const job = { beam: beam, n: n, done: 0, W: W, sc: sc, finished: false };
    job.step = k => { const m = Math.min(k, n - job.done); if (m > 0) { B.run(W, BL.bench.beams, m); job.done += m; } if (job.done >= n) job.finished = true; return job.finished; };
    return job;
  };
  A.bremResult = job => {
    const W = job.W, nx = W.nx, ny = W.ny, yc = 12.5, dist = 37.4, bin = 15, sumE = [], sumN = [];
    for (let iy = 0; iy < ny; iy++) { let e = 0, c = 0; for (let ix = 0; ix < nx; ix++) { e += W.colE[iy * nx + ix]; c += W.colN[iy * nx + ix]; } sumE.push(e); sumN.push(c); }
    const pts = []; let e0 = 0, n0 = 0, cnt = 0;
    const cell = Math.round(yc / W.h);                       // the row nearest the axis
    for (let d = 0; d < Math.floor(11 / (bin * W.h)); d++) {
      let e = 0, c = 0; for (let k = 0; k < bin; k++) for (const s of [1, -1]) { const iy = cell + s * (d * bin + k) - (s < 0 ? 1 : 0); if (iy >= 0 && iy < ny) { e += sumE[iy]; c += sumN[iy]; } }
      const yoff = (d + 0.5) * bin * W.h; pts.push({ ang: Math.atan(yoff / dist) / DEG, e: e, n: c });
      if (d === 0) { e0 = e; n0 = c; }
    }
    return { pts: pts.map(p => ({ ang: p.ang, v: e0 > 0 ? p.e / e0 : 0, unc: p.n > 0 && n0 > 0 ? (p.e / e0) * Math.sqrt(1 / p.n + 1 / n0) : 0 })), n0: n0, histories: job.done };
  };

  function tabTarget(box, ctx) {
    const st = ctx.st, body = h('div', { class: 'stack' });
    box.appendChild(h('div', { class: 'stack' }, h('div', { class: 'row' }, segf('accel-t-sub', 'Topic', [['brem', 'X-ray target'], ['foils', 'Electron foils']], st.sub, v => { st.sub = v; ctx.save(); ctx.rebuild(); })), body));
    if (st.sub === 'brem') targetBrem(body, ctx); else targetFoils(body, ctx);
  }

  function targetBrem(body, ctx) {
    const st = ctx.st, pbox = h('div'), status = h('p', { class: 'small muted', text: 'No run yet. Choose an energy and run it: each takes a few seconds.' }), out = h('div', { class: 'ui-tiles readouts' }), heat = h('div', { class: 'ui-tiles readouts' }), cv = makeCv(760, 170, 'A pulse of electrons on the target and the forward-peaked photon cone');
    const chart = new BL.Chart(pbox, { aspect: 0.5, maxH: 320 }); ctx.onLeave(() => chart.destroy());
    let job = null, token = 0;
    const E0 = { mv6: 6.6, mv10: 10.5, mv15: 14, mv18: 19 };
    function show() {
      const series = [], marks = [];
      for (const b of BREM_BEAMS) { const r = BREM.runs[b[0]]; if (!r) continue; const pts = [[0, 1]].concat(r.pts.map(p => [p.ang, p.v])); series.push({ name: b[1] + ' (' + E0[b[0]] + ' MeV on the target)', color: BREM_COL[b[0]], pts: pts }); }
      chart.set({ x: { label: 'angle from the axis, degrees', name: 'angle', unit: '°', min: 0 }, y: { label: 'photon energy fluence, relative to the axis', unit: '', min: 0, max: 1.1 }, series: series, marks: marks, empty: 'Run an energy to see its angular distribution.', label: 'Photon fluence against angle for the target without a filter' });
      BL.clear(out);
      for (const b of BREM_BEAMS) { const r = BREM.runs[b[0]]; if (!r) continue; const edge = r.pts.find(p => p.ang > 6.5) || r.pts[r.pts.length - 1]; out.appendChild(ro(b[1] + ': at ' + f1(edge.ang, 1) + '°', f1(edge.v, 2) + ' ± ' + f1(edge.unc, 2), 'of the axis value')); }
      if (!series.length) out.appendChild(ro('Characteristic angle m c² / (T + m c²) at ' + st.E + ' MeV', f1(MEC2 / (st.E + MEC2) / DEG, 1), '°'));
    }
    function run(beam) {
      token++; const my = token; job = A.bremStart(beam, st.n || 60000); status.textContent = 'Running ' + BREM_BEAMS.find(b => b[0] === beam)[1] + ': 0 of ' + job.n + ' histories.';
      const stepper = () => { if (my !== token || !job) return; const done = job.step(150); status.textContent = 'Running ' + BREM_BEAMS.find(b => b[0] === beam)[1] + ': ' + job.done + ' of ' + job.n + ' histories.'; if (done) { BREM.runs[beam] = A.bremResult(job); status.textContent = 'Finished: ' + job.done + ' histories at ' + E0[beam] + ' MeV on the target; the error figures are one standard deviation from the photon counts.'; BL.calmL2.say(status.textContent); show(); job = null; return; } ctx.timer = requestAnimationFrame(stepper); };
      ctx.timer = requestAnimationFrame(stepper);
    }
    ctx.onLeave(() => { token++; if (ctx.timer) cancelAnimationFrame(ctx.timer); });
    function updHeat() {
      ctx.save(); BL.clear(heat);
      const duty = A.dutyCycle(st.prf, st.pw * 1e-6), Pm = A.targetPower(st.Ipk / 1000, st.E, duty), Ep = st.Ipk / 1000 * st.E * 1e6 * st.pw * 1e-6, r = st.spot / 10, vol = Math.PI * r * r * 0.1, mass = vol * 19.3, dT = Ep / (mass * 0.132);
      const flow = Pm / (4186 * 5) * 60;
      for (const q of [['Duty cycle', f1(100 * duty, 3), '%'], ['Mean beam power', f1(Pm, 0), 'W'], ['Energy per pulse', f1(Ep, 2), 'J'], ['Mean power density on the spot', f1(Pm / (Math.PI * st.spot * st.spot), 0), 'W/mm²'], ['Temperature rise in one pulse, no cooling', f1(dT, 0), 'K'], ['Water flow for a 5 K rise', f1(flow, 1), 'L/min']]) heat.appendChild(ro(q[0], q[1], q[2]));
      ctx.redraw();
    }
    body.appendChild(h('div', { class: 'stack' },
      h('div', { class: 'row' }, BREM_BEAMS.map(b => button('accel-brem-' + b[0], 'Run ' + b[1], () => run(b[0]), 'small')), button('accel-brem-all', 'Run all four', () => { const q = BREM_BEAMS.map(b => b[0]); const next = () => { const k = q.shift(); if (!k) return; run(k); const w = () => { if (!job) next(); else setTimeout(w, 200); }; setTimeout(w, 300); }; next(); }, 'small quiet')),
      status, pbox, out,
      P('Each curve is a run of this program\'s own Monte Carlo engine (2D slice with 3D directions): electrons strike a tungsten target backed by copper, with the primary collimator that limits the cone to 14° from the axis, and the photon energy that reaches a plane 37 cm below is counted in bins of angle. The flattening filter is removed. The higher the energy, the more the photons are thrown forward, and the more strongly the filter must be peaked in the middle to flatten the beam.'),
      h('div', { class: 'accel-two' },
        h('div', { class: 'stack' }, h('h3', { text: 'Why the beam is forward-peaked' }),
          P('A fast electron deflected by a nucleus radiates a photon mostly within an angle of the order of m c² / (T + m c²) of its own direction (about 4° at 6 MeV, 2.5° at 10 MeV). A thick target widens this, but the trend holds: higher energy, narrower cone. This is why the flattening filter is a cone, thickest on the axis, and why removing it makes the profile peaked.'),
          eq('θ<sub>char</sub> ≈ m c<sup>2</sup> / (T + m c<sup>2</sup>) &nbsp; (radians; a rule of thumb)'),
          h('p', { class: 'small dim prose' }, h('span', { html: 'See the head with the real parts in place in the <a href="#linac">Linac</a> section.' }))),
        h('div', { class: 'stack' }, h('h3', { text: 'How hot does the target get?' }),
          ctl([slider('accel-t-e', 'Electron energy', st.E, { min: 4, max: 20, step: 0.5, show: v => f1(v) + ' MeV' }, v => { st.E = v; updHeat(); }),
            slider('accel-t-i', 'Peak current in the pulse', st.Ipk, { min: 20, max: 250, step: 5, show: v => v + ' mA' }, v => { st.Ipk = v; updHeat(); }),
            slider('accel-t-prf', 'Pulse repetition frequency', st.prf, { min: 50, max: 400, step: 10, show: v => v + ' Hz' }, v => { st.prf = v; updHeat(); }),
            slider('accel-t-pw', 'Beam pulse width', st.pw, { min: 1, max: 6, step: 0.1, show: v => f1(v) + ' µs' }, v => { st.pw = v; updHeat(); }),
            slider('accel-t-spot', 'Spot radius on the target', st.spot, { min: 0.5, max: 4, step: 0.1, show: v => f1(v) + ' mm' }, v => { st.spot = v; updHeat(); })]),
          heat, eq('P<sub>mean</sub> = I<sub>peak</sub> × T(eV) × duty cycle'),
          P('Nearly all of the beam power becomes heat in the target; only about a tenth (rising with energy) is bremsstrahlung and most of that is not used. A typical mean power is some hundreds of watts in a spot a few millimetres across, so the target is a thin plate cooled by water on its back. If the water stops it fails in seconds, which is why the flow interlock is a beam-off interlock.'),
          note('The temperature rise assumes that the energy is deposited in a disc 1 mm deep in tungsten (19.3 g/cm³, 0.132 J/g/K) with no heat conduction away: an upper bound for one pulse. The mean power is the same for X-ray modes of the same current, energy and pulse structure.'))),
      fig(cv, 'Electrons (blue) hit the target; the photon intensity (amber) is a forward cone whose width falls as the energy rises.'),
      note('Limits: the slice geometry counts only photons within about 5° of the plane of the slice, so the curves are cuts through the beam and not area integrals; coherent (Rayleigh) scattering has approximate angles and there is no fluorescence. Run-to-run noise is shown. The head model here is the same one as the Linac section; its target and copper layer are an engine test model, not a real design.')));
    ctx.add(function (t) {
      const g = cv.g; bg(cv); const ex = 90, yc = 85, E = st.E, w = clamp(MEC2 / (E + MEC2) * 5.5, 0.08, 0.6);
      rect(g, ex - 4, yc - 30, 8, 60, C('screen-dim'), null); txt(g, 'target', ex, yc + 46, C('screen-dim'), 10.5, 'center');
      for (let k = 0; k < 8; k++) { const x = 8 + (((t * 90 + k * 22) % 176)); if (x < ex - 6) dot(g, x, yc, 3, C('s1')); }
      g.beginPath(); g.moveTo(ex, yc); for (let a = -1; a <= 1.001; a += 0.1) g.lineTo(ex + 520, yc + Math.tan(a * w * 1.6) * 520 * 0.6); g.closePath(); const gr = g.createLinearGradient ? g.createLinearGradient(ex, 0, ex + 520, 0) : null; g.fillStyle = 'rgba(242,183,89,0.22)'; g.fill();
      line(g, [[ex, yc], [ex + 520, yc - Math.tan(w) * 520 * 0.6]], C('lamp'), 1.2); line(g, [[ex, yc], [ex + 520, yc + Math.tan(w) * 520 * 0.6]], C('lamp'), 1.2);
      txt(g, 'characteristic angle ' + f1(MEC2 / (E + MEC2) / DEG, 1) + '° at ' + E + ' MeV', 740, 24, C('screen-ink'), 11, 'right');
    });
    show(); updHeat();
  }

  function targetFoils(body, ctx) {
    const st = ctx.st, cv = makeCv(760, 190, 'Two scattering foils: the first spreads the beam, the second is thicker in the middle and flattens it'), pbox = h('div'), out = h('div', { class: 'ui-tiles readouts' });
    const chart = new BL.Chart(pbox, { aspect: 0.45, maxH: 300 }); ctx.onLeave(() => chart.destroy());
    let res = null;
    function calc() {
      ctx.save(); BL.clear(out);
      const o = { T: st.foilT, mat1: st.mat1, t1: st.t1, mat2: st.mat2, tc: st.tc, to: st.to, ac: st.ac, d12: st.d12, d2: st.d2, nx: 60, xmax: 30, src: 0.2 };
      const p = A.foilProfile(o), th2c = A.foilTheta(o.T, o.mat2, o.tc), th2o = A.foilTheta(o.T, o.mat2, o.to);
      const sA = th2c * 0 + p.th1 * (o.d12 + o.d2), a = [], b = [];
      for (let i = 60; i >= 1; i--) { a.push([-p.x[i], p.y[i]]); b.push([-p.x[i], Math.exp(-p.x[i] * p.x[i] / (2 * sA * sA))]); }
      for (let i = 0; i <= 60; i++) { a.push([p.x[i], p.y[i]]); b.push([p.x[i], Math.exp(-p.x[i] * p.x[i] / (2 * sA * sA))]); }
      res = { o: o, p: p, th2c: th2c, th2o: th2o };
      chart.set({ x: { label: 'distance from the axis at the plane, cm', name: 'position', unit: 'cm', min: -30, max: 30 }, y: { label: 'relative intensity', unit: '', min: 0, max: 1.1 },
        series: [{ name: 'First foil only', color: '--s2', pts: b, dash: [5, 4] }, { name: 'Both foils', color: '--s1', pts: a }], label: 'Profile at the plane with one foil and with two' });
      const fl = A.flatness(p, 10.5), eff = A.foilEff(p, 12.5);
      for (const q of [['First foil: rms angle', f1(1000 * p.th1, 0), 'mrad (' + f1(p.th1 / DEG, 1) + '°)'], ['Beam radius at foil 2', f1(p.s1, 1), 'cm'], ['Second foil, centre: rms angle', f1(1000 * th2c, 0), 'mrad'], ['Second foil, outer: rms angle', f1(1000 * th2o, 0), 'mrad'],
        ['Flatness over ±10.5 cm', f1(100 * fl, 1), '% (max − min) / (max + min)'], ['Edge of a 25 cm field', f1(100 * p.y[Math.round(12.5 / 0.5)], 0), '% of the axis'], ['Electrons inside a 25 cm field', f1(100 * eff, 1), '%'],
        ['Energy radiated in the foils, at most', f1(100 * (A.foilBrem(st.mat1, st.t1) + A.foilBrem(st.mat2, st.tc)), 0), '% (upper bound)']]) out.appendChild(ro(q[0], q[1], q[2]));
      ctx.redraw();
    }
    const set = k => v => { st[k] = v; calc(); };
    const mats = [['Pb', 'Lead'], ['Cu', 'Copper'], ['Al', 'Aluminium']];
    body.appendChild(h('div', { class: 'stack' },
      ctl([slider('accel-f-e', 'Electron energy', st.foilT, { min: 6, max: 20, step: 0.5, show: v => f1(v) + ' MeV' }, set('foilT')),
        segf('accel-f-m1', 'First foil', mats, st.mat1, v => { st.mat1 = v; calc(); }),
        slider('accel-f-t1', 'First foil thickness', st.t1, { min: 0.002, max: 0.1, step: 0.002, show: v => f1(10 * v, 2) + ' mm' }, set('t1')),
        segf('accel-f-m2', 'Second foil', mats, st.mat2, v => { st.mat2 = v; calc(); }),
        slider('accel-f-tc', 'Second foil, thickness at the centre', st.tc, { min: 0.005, max: 0.15, step: 0.005, show: v => f1(10 * v, 2) + ' mm' }, set('tc')),
        slider('accel-f-to', 'Second foil, thickness at the edge', st.to, { min: 0.002, max: 0.08, step: 0.002, show: v => f1(10 * v, 2) + ' mm' }, set('to')),
        slider('accel-f-ac', 'Width of the thick middle', st.ac, { min: 0.5, max: 5, step: 0.1, show: v => f1(v) + ' cm' }, set('ac')),
        slider('accel-f-d12', 'Distance between the foils', st.d12, { min: 3, max: 30, step: 1, show: v => v + ' cm' }, set('d12')),
        slider('accel-f-d2', 'Distance from foil 2 to the plane', st.d2, { min: 50, max: 120, step: 5, show: v => v + ' cm' }, set('d2')),
        h('div', { class: 'field' }, h('label', { text: 'Start again' }), button('accel-f-reset', 'Flat 9 MeV design', () => { Object.assign(st, { foilT: 9, mat1: 'Pb', t1: 0.01, mat2: 'Pb', tc: 0.06, to: 0.01, ac: 3, d12: 10, d2: 100 }); ctx.save(); ctx.rebuild(); }, 'small'))]),
      fig(cv, 'Electrons enter from the left. Foil 1 (thin) turns the pencil beam into a diverging cone; by foil 2 it is a patch a few centimetres across. Foil 2 is thicker on the axis, so the electrons in the middle are scattered further than those at the edge: the middle is thinned out and the edges are filled in.'),
      out, pbox,
      h('div', { class: 'accel-two' },
        h('div', { class: 'stack' }, h('h3', { text: 'Multiple scattering in a foil' }),
          eq('θ<sub>0</sub> = [ 13.6 MeV / (β c p) ] √(x/X<sub>0</sub>) [ 1 + 0.038 ln(x/X<sub>0</sub>) ]<br>(rms angle projected on a plane; x thickness, X<sub>0</sub> radiation length)'),
          P('Each electron passing a foil suffers many small deflections that add to a Gaussian spread of angle. The formula is the standard fit (Highland; Lynch and Dahl), good to about 10% for a thin foil. A short radiation length X<sub>0</sub> scatters more per unit energy lost (typical: lead 0.56 cm, copper 1.44 cm, aluminium 8.9 cm), so lead is the usual second foil. A foil also radiates about a fraction x/X<sub>0</sub> of the beam energy, so foils are as thin as the flatness allows.'),
          P('Why two foils? A single foil gives a Gaussian, flat only near the middle; a flat field of useful size would need so broad a spread that almost all the beam is wasted. With a shaped second foil the middle is scattered more than the edges and the field is flat to its edge with much less waste. A small error in the beam position at the foils tilts the electron profile just as a steering error tilts the X-ray profile.')),
        h('div', { class: 'stack' }, h('h3', { text: 'Things to try' }),
          h('ul', { class: 'prose' }, h('li', { text: 'Make foil 2 uniform (the same thickness at centre and edge): the profile becomes a Gaussian and the flatness is lost.' }),
            h('li', { text: 'Increase the beam energy at fixed foils: scattering falls as 1/(β c p), the field narrows and the middle peaks.' }),
            h('li', { text: 'Move the foils apart: the patch on foil 2 grows and the profile flattens because the shaped part acts on a wider region.' }),
            h('li', { text: 'Make the first foil thicker: the patch on foil 2 broadens and the shaped part has less effect.' })),
          note('Limits: each foil is thin and treated as one scattering event with a Gaussian angle; no energy loss, no range straggling, no scatter off the applicator or jaws, a point source of 2 mm. Real foil sets are designed with the full Fermi-Eyges theory or a Monte Carlo code, and the second foil is a smooth shaped profile; the Gaussian hump here is a stand-in.')))));
    ctx.add(function (t) {
      if (!res) return;
      const g = cv.g; bg(cv); const yc = 95, x1 = 80, x2 = 80 + clamp(st.d12 / 30, 0.1, 1) * 200 + 40, x3 = 700, p = res.p, sc2 = 38;
      line(g, [[10, yc], [x1, yc]], C('s1'), 2); for (let k = 0; k < 4; k++) dot(g, 10 + ((t * 60 + k * 18) % 70), yc, 3, C('s1'));
      rect(g, x1 - 2, yc - 26, 4, 52, C('screen-dim'), null); txt(g, 'foil 1', x1, yc - 32, C('screen-dim'), 10.5, 'center');
      const sp = Math.min(1.5, p.th1 * 3);
      g.beginPath(); g.moveTo(x1, yc); g.lineTo(x2, yc - sp * (x2 - x1) * 0.6); g.lineTo(x2, yc + sp * (x2 - x1) * 0.6); g.closePath(); g.fillStyle = 'rgba(57,135,229,0.22)'; g.fill();
      g.beginPath(); g.moveTo(x2 - 3, yc - 28); g.bezierCurveTo(x2 + 9, yc - 14, x2 + 12, yc - 6, x2 + 12, yc); g.bezierCurveTo(x2 + 12, yc + 6, x2 + 9, yc + 14, x2 - 3, yc + 28); g.lineTo(x2 - 3, yc - 28); g.fillStyle = C('screen-dim'); g.fill(); txt(g, 'foil 2', x2, yc - 34, C('screen-dim'), 10.5, 'center');
      const w2 = Math.min(1.8, Math.max(0.1, res.th2c * 3));
      g.beginPath(); g.moveTo(x2 + 12, yc); g.lineTo(x3, yc - w2 * (x3 - x2) * 0.55); g.lineTo(x3, yc + w2 * (x3 - x2) * 0.55); g.closePath(); g.fillStyle = 'rgba(57,135,229,0.12)'; g.fill();
      rect(g, x3, yc - 70, 4, 140, C('screen-line'), null); txt(g, 'plane', x3, yc + 84, C('screen-dim'), 10.5, 'center');
      const prof = []; for (let i = 0; i <= 60; i++) prof.push([x3 + 8 + p.y[i] * 30, yc - p.x[i] * 2.3]); const prof2 = prof.map(q => [q[0], 2 * yc - q[1]]);
      line(g, prof.concat(prof2.reverse()), C('lamp'), 2); txt(g, 'profile', x3 + 20, yc - 76, C('lamp'), 10.5);
    });
    calc();
  }

  // ====================================================================================================
  // 8. Tab: monitoring, control and interlocks
  // ====================================================================================================
  A.spillDuty = ripple => 1 / (1 + ripple * ripple / 2);          // (mean spill rate)^2 / mean of (spill rate)^2 for a sinusoidal ripple of relative size `ripple`

  function tabMonitor(box, ctx) {
    const st = ctx.st, body = h('div', { class: 'stack' });
    box.appendChild(h('div', { class: 'stack' }, h('div', { class: 'row' }, segf('accel-m-sub', 'Topic', [['chamber', 'Monitor chamber and the monitor unit'], ['interlocks', 'Interlocks and fault finding']], st.sub, v => { st.sub = v; ctx.save(); ctx.rebuild(); })), body));
    if (st.sub === 'chamber') monChamber(body, ctx); else monInterlocks(body, ctx);
  }

  function monChamber(body, ctx) {
    const st = ctx.st, cv = makeCv(760, 260, 'Two transmission ion chambers with segmented plates, and the beam profile above them'), out = h('div', { class: 'ui-tiles readouts' }), kOut = h('div', { class: 'ui-tiles readouts' }), sOut = h('div', { class: 'ui-tiles readouts' }), bOut = h('div', { class: 'ui-tiles readouts' }), sbox = h('div');
    const chart = new BL.Chart(sbox, { aspect: 0.4, maxH: 260 }); ctx.onLeave(() => chart.destroy());
    let sig = null;
    function upd() {
      ctx.save(); sig = A.segSignals(st.off, st.tilt / 100, st.curv / 100); if (W3()) W3().sym(sig, st); BL.clear(out);
      const fail = st.fail === 'ch1' ? st.errP : 0, bad = Math.abs(sig.sym) * 100 > st.symLim;
      for (const q of [['Symmetry (right − left) / (right + left)', f1(100 * sig.sym, 1), '%'], ['Centre / edge', f1(sig.centre / 8 / (sig.edge / 12), 3), ''], ['Channel 1 reads', f1(100 * (1 - fail), 0), '% of the dose'], ['Channel 2 reads', '100', '% of the dose'], ['Symmetry interlock', bad ? 'TRIPPED' : 'ok', '']]) out.appendChild(ro(q[0], q[1], q[2]));
      // sealed against vented
      const k = A.kTP(st.Tc, st.Pk), ref = A.kTP(20, 101.325); BL.clear(kOut);
      for (const q of [['Air density relative to 20 °C, 101.325 kPa', f1(1 / k, 4), ''], ['Vented monitor: charge per unit dose', f1(100 * (1 / k - 1), 2), '% change'], ['So the dose per MU changes by', f1(100 * (k - 1), 2), '%'], ['Sealed monitor', '0.00', '% (until the seal leaks)']]) kOut.appendChild(ro(q[0], q[1], q[2]));
      // servo
      const sv = A.servoSim({ tmax: 30, set: 1, servo: st.servo, dist: st.dist, t1: 8, t2: 20, kp: 1.2, ki: 1.5 });
      chart.set({ x: { label: 'time, s', name: 'time', unit: 's', min: 0, max: 30 }, y: { label: 'dose rate, relative to the set rate', unit: '', min: 0, max: 1.6 },
        series: [{ name: 'Dose rate', color: '--s1', pts: sv.map(s => [s.t, s.rate]) }, { name: 'Gun current (relative)', color: '--s2', pts: sv.map(s => [s.t, s.I]), dash: [5, 4] }], marks: [{ x: 8, label: 'output changes' }, { x: 20, label: 'back' }], label: 'Dose rate servo' });
      BL.clear(sOut); const worst = sv.reduce((m, s) => Math.max(m, Math.abs(s.rate - 1)), 0); sOut.appendChild(ro('Largest dose-rate error', f1(100 * worst, 1), '%'));
      // termination
      const r2 = A.terminate({ preset: st.preset, errP: fail, errS: 0, margin: st.margin, timerMU: st.timer });
      BL.clear(bOut);
      for (const q of [['Preset', fmt.int(st.preset), 'MU'], ['True dose delivered at termination', f1(r2.delivered, 0), 'MU'], ['Terminated by', r2.by, ''], ['Excess over the preset', f1(100 * r2.excess, 1), '%'], ['Timer would end the beam at', f1(r2.timeAt, 0), 'MU']]) bOut.appendChild(ro(q[0], q[1], q[2]));
      ctx.redraw();
    }
    const set = k => v => { st[k] = v; upd(); };
    body.appendChild(h('div', { class: 'stack' },
      fig(cv, 'The beam passes through two independent chambers. Each has its own high-voltage supply and electrometer (channel 1, channel 2), and each collector is split into segments. The sum gives the dose (monitor units); the left–right difference gives symmetry; the centre against the edge gives flatness. Segments are read out at pulse rate, so a fault is caught within a few pulses.'),
      ctl([slider('accel-m-off', 'Beam offset on the chamber', st.off, { min: -3, max: 3, step: 0.1, show: v => f1(v) + ' cm' }, set('off')),
        slider('accel-m-tilt', 'Profile tilt', st.tilt, { min: -4, max: 4, step: 0.1, show: v => f1(v) + ' %/cm' }, set('tilt')),
        slider('accel-m-curv', 'Profile curvature (centre against edge)', st.curv, { min: -20, max: 20, step: 1, show: v => v + '%' }, set('curv')),
        slider('accel-m-lim', 'Symmetry limit', st.symLim, { min: 1, max: 6, step: 0.5, show: v => '±' + f1(v) + '%' }, set('symLim')),
        segf('accel-m-fail', 'Fault in the channels', [['none', 'None'], ['ch1', 'Channel 1 reads low (size set below)']], st.fail, v => { st.fail = v; upd(); })]), out,
      h('div', { class: 'accel-two' },
        h('div', { class: 'stack' }, h('h3', { text: 'What the monitor measures' }),
          P('The transmission chamber sits after the flattening filter and reads the radiation that leaves the head. One monitor unit (MU) is a number of counts of its charge, set at calibration so that 1 MU gives a stated dose (usually 1 cGy) in water under reference conditions. When channel 1 counts to the preset the beam ends; channel 2 counts independently and ends it at a slightly larger preset; a timer is the last resort. Each channel has its own electrometer and supply, so one fault cannot disable both.'),
          eq('MU = charge collected / calibration constant<br>dose = MU × output (cGy/MU) × (field and depth factors)'),
          P('The monitor reading is a proxy for dose: anything that changes the charge collected per unit dose changes the output, so the output is checked daily.')),
        h('div', { class: 'stack' }, h('h3', { text: 'Sealed against vented' }),
          P('A vented chamber breathes room air: on a warm, low-pressure day there is less air, less charge per dose, fewer MU counted and more dose per MU. A sealed chamber keeps a fixed mass of gas, but a slow leak looks like an output drift. Either way the daily output check finds the problem.'),
          ctl([slider('accel-m-tc', 'Room temperature', st.Tc, { min: 15, max: 35, step: 0.5, show: v => f1(v) + ' °C' }, set('Tc')),
            slider('accel-m-pk', 'Air pressure', st.Pk, { min: 95, max: 105, step: 0.1, show: v => f1(v, 1) + ' kPa' }, set('Pk'))]), kOut, eq('k<sub>TP</sub> = [ (273.15 + T) / (273.15 + T<sub>0</sub>) ] × (P<sub>0</sub> / P) &nbsp; (T<sub>0</sub> = 20 °C, P<sub>0</sub> = 101.325 kPa)'))),
      h('h3', { text: 'The dose-rate servo' }),
      P('The dose rate is held by feedback: the monitor reading is compared with the set rate and the gun current adjusted to match, so MU per second stays steady when the output drifts, until the current reaches its limit.'),
      ctl([slider('accel-m-dist', 'Change in output', st.dist, { min: -0.5, max: 0.5, step: 0.05, show: v => f1(100 * v, 0) + '%' }, set('dist')), segf('accel-m-servo', 'Servo', [['on', 'On'], ['off', 'Off']], st.servo ? 'on' : 'off', v => { st.servo = v === 'on'; upd(); })]),
      sOut, sbox,
      h('h3', { text: 'If the primary channel fails: the back-up counters' }),
      P('Set the first channel to read low (above), then see which counter ends the beam, and how much extra dose has been given. The margin of the second channel and the timer are set by the manufacturer and the physicist; the values here are illustrative.'),
      ctl([slider('accel-m-pre', 'Preset', st.preset, { min: 50, max: 500, step: 10, show: v => v + ' MU' }, set('preset')),
        slider('accel-m-err', 'Primary channel reads low by', st.errP, { min: 0.02, max: 0.5, step: 0.01, show: v => f1(100 * v, 0) + '%' }, set('errP')),
        slider('accel-m-mar', 'Secondary channel margin', st.margin, { min: 0.02, max: 0.3, step: 0.01, show: v => f1(100 * v, 0) + '%' }, set('margin')),
        slider('accel-m-timer', 'Timer, MU worth of time', st.timer, { min: 100, max: 800, step: 10, show: v => v + ' MU' }, set('timer'))]), bOut,
      note('Limits: first-order models. The segmented chamber is shown with a single row of plates; real chambers use several sets for the two axes and for the radial profile, and the symmetry limit and margins are set per machine. The servo is a simple controller with a first-order lag.')));
    ctx.add(function (t) {
      if (!sig) return;
      const g = cv.g; bg(cv); const X = x => 40 + (x + 10) / 20 * 440, base = 150;
      // profile
      const pts = []; for (let i = 0; i <= 80; i++) { const x = -10 + 20 * i / 80, v = Math.max(0, 1 + st.tilt / 100 * x + st.curv / 100 * (0.5 - (x - st.off) * (x - st.off) / 100)); pts.push([X(x), 90 - 55 * v]); }
      line(g, pts, C('lamp'), 2); txt(g, 'beam profile', X(-10), 28, C('lamp'), 11); line(g, [[X(0), 30], [X(0), 200]], C('screen-line'), 1, [3, 4]);
      for (let k = 0; k < 14; k++) { const x = -9 + (k * 1.4); line(g, [[X(x), 92], [X(x), 112]], C('lamp'), 1, [2, 3]); dot(g, X(x), 100 + ((t * 80 + k * 17) % 26), 2, C('lamp'), 0.7); }
      for (let c = 0; c < 2; c++) {
        const y = 128 + c * 50; rect(g, X(-10), y, X(10) - X(-10), 34, 'rgba(57,135,229,0.10)', C('screen-dim'), 1.2, 3);
        const segs = [[-10, -4], [-4, 0], [0, 4], [4, 10]]; for (const s of segs) { line(g, [[X(s[0]), y + 26], [X(s[1]) - 2, y + 26]], c === 0 ? C('s1') : C('s3'), 3); }
        txt(g, 'channel ' + (c + 1) + (c === 0 && st.fail === 'ch1' ? ' (reads ' + f1(100 * st.errP, 0) + '% low)' : ''), X(-10) + 6, y + 14, C('screen-ink'), 10.5);
      }
      // bars
      const bx = 520, bars = [['left', sig.left, C('s1')], ['right', sig.right, C('s2')], ['centre', sig.centre / 8 * 10 / 10, C('s3')], ['edge', sig.edge / 12, C('s4')]];
      txt(g, 'segment signals', bx, 28, C('screen-ink'), 11);
      bars.forEach((b, i) => { const hh = clamp(b[1], 0, 1.5) * 90; rect(g, bx + i * 56, 200 - hh, 40, hh, b[2], null); txt(g, b[0], bx + i * 56 + 20, 216, C('screen-dim'), 10.5, 'center'); });
      const bad = Math.abs(sig.sym) * 100 > st.symLim; dot(g, bx + 8, 244, 6, bad ? C('bad') : C('good')); txt(g, 'symmetry ' + f1(100 * sig.sym, 1) + '%  ' + (bad ? 'INTERLOCK: beam off' : 'within ±' + f1(st.symLim, 1) + '%'), bx + 22, 248, bad ? C('bad') : C('screen-ink'), 11);
    });
    upd();
  }

  const ILK = [
    { id: 'door', name: 'Door and search-and-secure chain', senses: 'Door switch; room search and the emergency stops.', act: 'Prevents the beam from starting; ends it at once if the door opens.', why: 'Nobody may be in the room with the primary beam on: this is the radiation protection interlock, and it is independent of the machine controls.' },
    { id: 'dose', name: 'Dose: channel 1, channel 2, timer', senses: 'Integrated monitor counts against the preset; the back-up timer.', act: 'Ends the beam at the preset (channel 1), at preset plus margin (channel 2) or when the time is up.', why: 'The only thing that stops the delivery at the prescribed dose; the back-ups exist because the dose counter can fail.' },
    { id: 'rate', name: 'Dose rate too high', senses: 'Monitor counts per unit time.', act: 'Ends the beam if the rate exceeds a limit above the set rate.', why: 'A fault in the gun, the RF or the servo can raise the rate many times: the whole preset could be delivered in a second.' },
    { id: 'sym', name: 'Symmetry and flatness', senses: 'Segments of the monitor chamber.', act: 'Ends the beam if the profile changes by more than the limit.', why: 'Catches steering, energy and filter problems that dose counting alone would not see.' },
    { id: 'vac', name: 'Vacuum', senses: 'Ion pump currents and the gauge on the guide and gun.', act: 'Inhibits the high voltage and RF, and ends the beam.', why: 'A poor vacuum causes arcing in the guide and poisons the cathode; without a vacuum there is no beam.' },
    { id: 'water', name: 'Cooling water', senses: 'Flow and temperature at the target, magnet, guide and load.', act: 'Ends the beam when the flow is low or the temperature is high.', why: 'Hundreds of watts of beam power in a small target and kilowatts of RF in the guide have nowhere to go without the water.' },
    { id: 'gas', name: 'Waveguide gas pressure', senses: 'Pressure of the dielectric gas in the waveguide.', act: 'Inhibits the RF if the pressure is low.', why: 'The gas stops arcing in the waveguide; with it gone, a pulse can breakdown inside and destroy the window or the source.' },
    { id: 'target', name: 'Target and foil position, mode', senses: 'Switches on the target, filter and foil carousel against the selected mode.', act: 'Prevents the beam if the parts do not match the mode.', why: 'If the target is not in the beam in X-ray mode, or the foil is not in the beam in electron mode, the dose rate to the patient could be hundreds of times too high or the beam far too narrow.' },
    { id: 'energy', name: 'Bending magnet current (energy)', senses: 'Magnet current against the value for the selected energy.', act: 'Ends the beam if the current is out of tolerance.', why: 'Electrons of the wrong energy miss the target or foil, or the beam is delivered at the wrong energy.' }
  ];
  const SCEN = [
    { q: 'The beam starts and then stops after a few seconds with a Symmetry fault. The profile check shows a 4% left–right difference. The current in the steering coil that corrects left–right shows zero, but the setting is not zero.', o: ['A steering-coil supply has failed, so a steering error reaches the target and tilts the profile.', 'The flattening filter has fallen out of the beam.', 'The cooling water flow is low.', 'The door switch is intermittent.'], a: 0, x: 'A steering error moves the beam on the target and the filter then cuts one side more than the other. A missing filter would give a high, peaked profile; low water flow would trip a water interlock.' },
    { q: 'On every field, the second dose channel reads 12% less than the first, which ends the beam at the preset. The machine otherwise works and the daily output is within 1%.', o: ['The first channel is fine and the second is mis-calibrated or drifting: take it out of use until it is fixed, because the back-up margin is now wrong.', 'Nothing is wrong, since the beam ends at the right dose.', 'The beam energy is too high.', 'The vacuum is poor.'], a: 0, x: 'The channels are independent, so a disagreement means one has drifted. The beam still ends correctly, but the second channel is the safeguard and its margin can no longer be trusted: stop clinical use until it is checked.' },
    { q: 'The daily output check on a warm day gives 1.4% more dose per MU than yesterday. The room is 4 K warmer, the pressure has not changed, and nothing else has changed. The monitor chamber is of the vented type.', o: ['The vented chamber has fewer air molecules per cm³ when warm, so it counts fewer MU for the same dose: dose per MU rises.', 'The gun current is too high.', 'The guide has lost vacuum.', 'The sealed chamber has leaked.'], a: 0, x: 'The air density falls by about 4/293, or 1.4%, so the charge per dose falls by the same amount and the dose per MU rises. A sealed-chamber leak is possible but the facts point to temperature; a k_TP correction (or a sealed chamber) removes it.' },
    { q: 'After a night off, the beam trips with a Waveguide pressure fault a few seconds after start. The gas pressure gauge reads 20 kPa lower than the day before, and a hissing is heard near the circulator.', o: ['A leak in the gas system or a window: stop and find the leak before running.', 'The target is out of position.', 'The monitor chamber is miscalibrated.', 'The bending magnet current is out of tolerance.'], a: 0, x: 'The dielectric gas holds off breakdown of the high-field RF in the waveguide; with less gas an arc can damage the window and the source. The interlock is doing its job: do not defeat it.' },
    { q: 'In X-ray mode the beam will not start. The console shows a Target interlock and the carousel display shows the target between two positions.', o: ['The target carriage has stuck: the beam is inhibited because with no target a low-energy electron beam would reach the flattening filter and head at X-ray current.', 'The vacuum is too good.', 'The water flow is too high.', 'The dose rate servo has failed.'], a: 0, x: 'The mode interlock compares the target, filter and foil positions with the selected mode. In X-ray mode without the target, the electron beam, at X-ray current, would hit the head directly. This is one of the most critical interlocks.' },
    { q: 'Through the day the dose rate sags slowly and recovers when the machine rests. The frequency-control tuner is at its end stop and the guide cooling water has been 3 K warmer than usual since the morning.', o: ['The guide has warmed and its resonance has moved beyond the range of the automatic frequency control, so the source is off tune.', 'The target is too thick.', 'The door chain is open.', 'The sealed chamber has gained gas.'], a: 0, x: 'About 50 kHz per kelvin at 3 GHz: 3 K is 150 kHz, a good part of the resonance width (f/Q, about 500 kHz at Q = 6000). A tuner at the end of its range cannot follow, so the field and dose rate fall. Cool the water back to its set point and check the chiller.' }
  ];

  function monInterlocks(body, ctx) {
    const st = ctx.st, board = h('div'), lampBox = h('div'), exBox = h('div', { class: 'stack' });
    const faults = {};
    function drawBoard() {
      BL.clear(board); BL.clear(lampBox);
      const tripped = ILK.filter(i => faults[i.id]);
      lampBox.appendChild(h('span', { class: 'chip ' + (tripped.length ? 'bad' : 'good'), id: 'accel-ilk-state', text: tripped.length ? 'BEAM OFF: ' + tripped.length + ' interlock' + (tripped.length > 1 ? 's' : '') + ' open' : 'READY: beam on allowed' }));
      for (const i of ILK) {
        const on = !!faults[i.id];
        board.appendChild(h('div', { class: 'accel-il' + (on ? ' bad' : '') },
          h('div', null, h('b', { text: i.name }), h('div', { class: 'small dim', text: i.senses })),
          h('div', { class: 'small' }, h('div', { text: i.act }), on ? h('div', { class: 'muted', text: i.why }) : null),
          h('button', { class: 'btn small' + (on ? ' danger' : ''), type: 'button', id: 'accel-ilk-' + i.id, 'aria-pressed': String(on), text: on ? 'Fault: clear' : 'Inject fault', on: { click: () => { faults[i.id] = !faults[i.id]; drawBoard(); } } })));
      }
    }
    let sc = typeof st.sc === 'number' ? st.sc : 0, done = false, score = [0, 0];
    function drawEx() {
      BL.clear(exBox); const s = SCEN[sc % SCEN.length]; done = false;
      exBox.appendChild(h('div', { class: 'callout' }, h('div', { class: 'legend', text: 'Fault finding ' + (sc % SCEN.length + 1) + ' of ' + SCEN.length }), h('p', { class: 'prose', text: s.q })));
      const fb = h('div', { id: 'accel-ex-fb' });
      s.o.forEach((o, k) => exBox.appendChild(h('button', { class: 'btn accel-opt', type: 'button', id: 'accel-ex-' + k, text: String.fromCharCode(65 + k) + '. ' + o, on: { click: () => {
        if (done) return; done = true; score[1]++; if (k === s.a) score[0]++;
        BL.clear(fb); fb.appendChild(h('div', { class: 'callout' + (k === s.a ? '' : ' warn') }, h('b', { text: k === s.a ? 'Right. ' : 'Not the best answer. The best is ' + String.fromCharCode(65 + s.a) + '. ' }), h('span', { text: s.x }), h('p', { class: 'small dim', text: 'Score so far: ' + score[0] + ' of ' + score[1] })));
      } } })));
      exBox.appendChild(fb);
      exBox.appendChild(h('div', { class: 'row' }, button('accel-ex-next', 'Next fault', () => { sc++; st.sc = sc % SCEN.length; ctx.save(); drawEx(); }, 'small')));
    }
    body.appendChild(h('div', { class: 'stack' },
      P('A linac delivers the beam only when every interlock is closed. Each guards one way the machine could harm the patient, the staff or itself, independently of the dose control. Inject a fault to see what is lost.'),
      lampBox, board,
      h('div', { class: 'callout' }, h('p', { class: 'prose', text: 'Reading a trip: the console names the interlock, which tells you which sensor saw the problem, not what broke. A Symmetry trip means the profile changed: steering, energy, filter or target could be the cause. Never defeat an interlock to finish a treatment.' })),
      h('h3', { text: 'Fault-finding exercise' }), exBox,
      note('Limits: generic list; real machines have many more interlocks (gantry and collimator limits, MLC position, couch, imaging arms, emergency stops) and different names and latching.')));
    drawBoard(); drawEx();
  }

  // ====================================================================================================
  // 9. Tab: supporting systems
  // ====================================================================================================
  const SYS = [
    { id: 'vacuum', name: 'Vacuum', purpose: 'Electrons must travel from the gun to the target without hitting gas molecules, and the cathode and the RF cavities must not be poisoned or arc. The gun, the guide and the bending magnet are one sealed, evacuated system, kept at a very high vacuum by ion pumps (no moving parts, and the pump current is also a vacuum gauge).',
      values: ['Ion pumps run all the time, even when the machine is off, so that the guide stays clean.', 'A current rise means a leak or outgassing: the pump current is the first check.'],
      fail: 'A leak or outgassing shows as a rising pump current, then as RF arcing, unstable dose rate and a vacuum interlock. A cathode exposed to air is damaged and the gun emission falls.' },
    { id: 'cooling', name: 'Cooling water and temperature stability', purpose: 'The mean RF power (kilowatts) and the beam power in the target (hundreds of watts) become heat. A closed water circuit with a chiller takes it away and holds the guide at a fixed temperature, because the guide is a resonator and its frequency moves with temperature.',
      values: ['The guide resonance moves by about 50 kHz per kelvin at 3 GHz; the width of the resonance is a few hundred kilohertz, so the temperature must be held within a fraction of a degree (typical).', 'Separate loops usually serve the guide, the target and the bending magnet, the RF load and the source.'],
      fail: 'A warm guide detunes it: AFC works near its end stop, dose rate and energy drift, particularly after a change of dose rate. No flow to the target is an emergency: it can melt in seconds.' },
    { id: 'gas', name: 'Dielectric gas in the waveguide', purpose: 'The waveguide from the source to the guide carries megawatts: the electric field is close to the breakdown field of air. It is filled with an insulating gas under pressure (sulphur hexafluoride or dry nitrogen), which raises the breakdown strength and keeps out moisture. A ceramic window separates the gas from the evacuated guide.',
      values: ['Pressure is above atmospheric, a bar or two (typical), and monitored.', 'The gas is dry; moisture or dirt in the guide lowers the breakdown strength.'],
      fail: 'A leak or a damp or dirty gas gives arcs in the waveguide, a reflected pulse and a damaged window or source. The pressure interlock inhibits the RF before it happens.' },
    { id: 'circ', name: 'Circulator and water load', purpose: 'The guide reflects power back during the fill time and when it is badly tuned; reflected power would damage the source and pull a magnetron off frequency. A ferrite circulator passes forward power on to the guide and sends reflected power round to a water-cooled load.',
      values: ['A three-port ferrite device biased by magnets; it has a small loss of the forward power.', 'The load is a water-cooled absorber; its outlet temperature and the reflected power are monitored.'],
      fail: 'A circulator fault or a hot load shows as high reflected power, frequency pulling and arcing in the source; the dose rate is unstable, and the source is damaged if the problem continues.' }
  ];
  function tabSystems(box, ctx) {
    const st = ctx.st, det = h('div', { class: 'stack' });
    function draw() {
      BL.clear(det); const s = SYS.find(x => x.id === st.sel) || SYS[0];
      det.appendChild(h('div', { class: 'card pad stack' }, h('h3', { text: s.name }), h('p', { class: 'prose', text: s.purpose }), h('div', { class: 'legend', text: 'Worth knowing (typical)' }), h('ul', { class: 'prose' }, s.values.map(v => h('li', { text: v }))),
        h('div', { class: 'callout warn' }, h('div', { class: 'legend', text: 'When it goes wrong' }), h('p', { text: s.fail }))));
    }
    box.appendChild(h('div', { class: 'stack' }, h('p', { class: 'muted prose', text: 'The parts that make the beam possible without being in the beam. Each has a purpose, a typical set-up, and a symptom that tells you it is failing before the interlock does.' }),
      h('div', { class: 'row' }, BL.field('System', BL.seg('accel-sys', SYS.map(s => [s.id, s.name.split(' and ')[0]]), st.sel, v => { st.sel = v; ctx.save(); draw(); }))), det,
      note('Values are typical and qualitative; the settings of a real machine are in its service documentation.')));
    draw();
  }

  // ====================================================================================================
  // 10. Tab: other accelerators
  // ====================================================================================================
  function tabOther(box, ctx) {
    const st = ctx.st, body = h('div', { class: 'stack' });
    box.appendChild(h('div', { class: 'stack' }, h('div', { class: 'row' }, segf('accel-o-sub', 'Machine', [['cyclotron', 'Cyclotron'], ['synchrotron', 'Synchrotron'], ['more', 'Betatron and microtron']], st.sub, v => { st.sub = v; ctx.save(); ctx.rebuild(); })), body));
    if (st.sub === 'cyclotron') otherCyc(body, ctx); else if (st.sub === 'synchrotron') otherSyn(body, ctx); else otherMore(body);
  }

  function otherCyc(body, ctx) {
    const st = ctx.st, cv = makeCv(760, 340, 'A cyclotron seen from above: two D-shaped electrodes, a gap, and a proton spiralling outwards'), out = h('div', { class: 'ui-tiles readouts' }), cbox = h('div');
    const chart = new BL.Chart(cbox, { aspect: 0.45, maxH: 300 }); ctx.onLeave(() => chart.destroy());
    let rec = [], all = {}, rm = 1;
    function calc() {
      ctx.save();
      const o = { B0: st.B0, Vgap: st.Vg / 1000, Tmax: st.Tmax, maxCross: 30000, Tinj: 0.05 };
      all = {}; for (const m of ['classic', 'iso', 'sync']) all[m] = A.cyclotron(Object.assign({}, o, { mode: m }));
      rec = all[st.mode]; rm = Math.max(0.01, rec.reduce((a, r) => Math.max(a, r.r), 0));
      const maxT = m => all[m].reduce((a, r) => Math.max(a, r.T), 0), series = [['classic', 'Fixed field, fixed frequency', '--s2'], ['iso', 'Isochronous (field rises with radius)', '--s1'], ['sync', 'Synchrocyclotron (frequency falls)', '--s3']].map(s => ({ name: s[1], color: s[2], pts: all[s[0]].filter((r, i) => i % 6 === 0).map(r => [r.n / 2, r.T]) }));
      chart.set({ x: { label: 'turns', name: 'turns', unit: '', min: 0 }, y: { label: 'kinetic energy, MeV', unit: 'MeV', min: 0 }, series: series, label: 'Energy against the number of turns for three kinds of cyclotron' });
      BL.clear(out);
      const last = rec[rec.length - 1], f0 = A.cycFreq(st.B0, 0);
      for (const q of [['Proton cyclotron frequency at ' + f1(st.B0, 2) + ' T (low energy)', f1(f0 / 1e6, 2), 'MHz'], ['Same at 10 MeV (γ = 1.011)', f1(A.cycFreq(st.B0, 10) / 1e6, 2), 'MHz'], ['Same at 230 MeV (γ = 1.245)', f1(A.cycFreq(st.B0, 230) / 1e6, 2), 'MHz'], ['Fixed-field maximum energy', f1(maxT('classic'), 1), 'MeV'], ['Isochronous reaches', f1(maxT('iso'), 0), 'MeV'], ['Synchrocyclotron reaches', f1(maxT('sync'), 0), 'MeV'], ['Largest orbit radius (this type)', f1(rm, 2), 'm']]) out.appendChild(ro(q[0], q[1], q[2]));
      ctx.redraw();
    }
    const set = k => v => { st[k] = v; calc(); };
    body.appendChild(h('div', { class: 'stack' },
      ctl([segf('accel-c-mode', 'Type', [['classic', 'Fixed field'], ['iso', 'Isochronous'], ['sync', 'Synchro-cyclotron']], st.mode, v => { st.mode = v; calc(); }),
        slider('accel-c-vg', 'Voltage across the gap', st.Vg, { min: 20, max: 400, step: 10, show: v => v + ' kV' }, set('Vg')), slider('accel-c-b', 'Central magnetic field', st.B0, { min: 0.8, max: 3, step: 0.05, show: v => f1(v, 2) + ' T' }, set('B0')),
        slider('accel-c-t', 'Target energy', st.Tmax, { min: 30, max: 250, step: 10, show: v => v + ' MeV' }, set('Tmax'))]),
      fig(cv, 'The proton crosses the gap twice per turn. The RF voltage reverses between crossings, so each crossing gives energy. As the proton gains energy it moves out to a larger radius, and the time for a half turn stays the same only if the mass is constant and the field does not change: when the proton becomes heavier (relativistic mass) it takes longer, falls behind the RF, and in a plain cyclotron the energy stops growing. Right: the RF voltage; the marker is the proton at its gap crossing (green: it gains, red: it loses).'),
      out, cbox,
      h('div', { class: 'accel-two' },
        h('div', { class: 'stack' }, h('h3', { text: 'The equation' }),
          eq('f = q B / (2π γ m) &nbsp;&nbsp; r = p / (q B)<br>proton at rest, B = 1 T: f = 15.2 MHz<br>γ = 1 + T / (m c<sup>2</sup>)'),
          P('At low energy the time for half a turn does not depend on the radius or the speed, so one fixed RF frequency can accelerate a proton all the way out. The relativistic mass breaks this: at 10 MeV the mass has risen by 1%, the proton is late at each crossing and the phase slips by π(γ − 1) per crossing, so after about a hundred crossings it is at the wrong phase. A fixed-field cyclotron is limited to a few tens of MeV at most.')),
        h('div', { class: 'stack' }, h('h3', { text: 'Two fixes' }),
          P('<b>Isochronous cyclotron.</b> Raise the field with radius, B(r) = γ B<sub>0</sub>, so the extra mass is cancelled and the period stays constant; the vertical focusing this costs is restored by hills and valleys in the poles. Proton-therapy cyclotrons of this kind reach about 230 to 250 MeV with a continuous beam at fixed energy.'),
          P('<b>Synchrocyclotron.</b> Keep the field constant (simple, compact, can be superconducting) and lower the RF frequency with the relativistic mass: f = f<sub>0</sub> / γ. Each sweep accelerates a bunch, so the beam is pulsed at the sweep rate.'),
          note('Limits: no vertical or horizontal focusing, no space charge, no injection or extraction; one particle, a single gap voltage, a fixed starting phase. Equal gap voltages in all three types are used in the graph, so the turn counts are comparable. Typical energies of therapy machines are in the text, not in the model.')))));
    ctx.add(function (t) {
      const g = cv.g; bg(cv); const cx = 230, cy = 170, R = 150;
      for (const s of [-1, 1]) { g.beginPath(); g.arc(cx + s * 4, cy, R, s < 0 ? Math.PI / 2 : -Math.PI / 2, s < 0 ? 1.5 * Math.PI : Math.PI / 2); g.closePath(); g.fillStyle = 'rgba(143,157,182,0.14)'; g.fill(); g.strokeStyle = C('screen-dim'); g.lineWidth = 1.5; g.stroke(); }
      txt(g, 'dee', cx - R + 20, cy + 4, C('screen-dim'), 11); txt(g, 'dee', cx + R - 20, cy + 4, C('screen-dim'), 11, 'right'); txt(g, 'gap (RF voltage)', cx, cy - R - 8, C('lamp'), 10.5, 'center');
      txt(g, 'B into the page', 10, 330, C('screen-dim'), 10.5);
      const n = rec.length; if (n < 2) return; const speed = n / 14, u = (t * speed) % (n - 1 + speed * 0.8), uc = Math.min(u, n - 1.001), i = Math.floor(uc), f = uc - i, comp = Math.min(1, 120 / n);
      const rAt = uu => { const k = Math.min(n - 2, Math.floor(uu)), fr = uu - k; return (rec[k].r + (rec[k + 1].r - rec[k].r) * fr) / rm * (R - 8); };
      const nv = 500, pts = []; for (let j = 0; j <= nv; j++) { const uu = uc * j / nv, rr = rAt(uu), an = Math.PI * uu * comp + Math.PI / 2; pts.push([cx + rr * Math.cos(an), cy - rr * Math.sin(an)]); }
      line(g, pts, C('s1'), 1.5); const pe = pts[pts.length - 1]; dot(g, pe[0], pe[1], 5, C('lamp'));
      // RF panel
      const x0 = 450, w = 290, yb = 170, ph = rec[i].phi, gain = Math.cos(ph);
      line(g, [[x0, yb], [x0 + w, yb]], C('screen-line'), 1); const wv = []; for (let k = 0; k <= 80; k++) wv.push([x0 + w * k / 80, yb - 60 * Math.cos(TWO_PI * (k / 80 - 0.5))]); line(g, wv, C('s1'), 2);
      const mx = x0 + w * (0.5 + ph / TWO_PI); dot(g, mx, yb - 60 * Math.cos(ph), 6, gain > 0 ? C('good') : C('bad')); line(g, [[mx, yb - 60 * Math.cos(ph)], [mx, yb]], gain > 0 ? C('good') : C('bad'), 1, [3, 3]);
      txt(g, 'RF voltage at the crossing', x0, 60, C('screen-ink'), 11); txt(g, 'crossing ' + i + ': phase ' + f1(ph / DEG, 0) + '°, energy ' + f1(rec[i].T, 1) + ' MeV', x0, 270, C('screen-ink'), 11);
      txt(g, 'gain per crossing = q V cos(phase) = ' + f1(st.Vg * gain, 0) + ' keV', x0, 290, gain > 0 ? C('good') : C('bad'), 11); txt(g, 'RF frequency ' + f1(rec[i].f / 1e6, 2) + ' MHz; field ' + f1(rec[i].B, 2) + ' T', x0, 310, C('screen-dim'), 10.5);
    });
    calc();
  }

  function otherSyn(body, ctx) {
    const st = ctx.st, cv = makeCv(760, 330, 'A synchrotron ring with dipole magnets, an RF cavity and a bunch'), out = h('div', { class: 'ui-tiles readouts' }), b1 = h('div'), b2 = h('div'), b3 = h('div');
    const c1 = new BL.Chart(b1, { aspect: 0.5, maxH: 260 }), c2 = new BL.Chart(b2, { aspect: 0.5, maxH: 260 }), c3 = new BL.Chart(b3, { aspect: 0.4, maxH: 220 }); ctx.onLeave(() => { c1.destroy(); c2.destroy(); c3.destroy(); });
    let ramp = [];
    function calc() {
      ctx.save(); ramp = A.syncRamp({ Tinj: st.Tinj, Tmax: st.Tmax, rho: st.rho, C: st.C, h: st.h });
      const a = ramp[0], z = ramp[ramp.length - 1]; BL.clear(out);
      for (const q of [['Momentum p c at injection → extraction', f1(A.pcOf(st.Tinj, MPC2), 0) + ' → ' + f1(A.pcOf(st.Tmax, MPC2), 0), 'MeV'], ['Dipole field B = p / (e ρ)', f1(a.B, 2) + ' → ' + f1(z.B, 2), 'T'], ['Revolution frequency', f1(a.frev / 1e6, 2) + ' → ' + f1(z.frev / 1e6, 2), 'MHz'], ['RF frequency (harmonic ' + st.h + ')', f1(a.frf / 1e6, 2) + ' → ' + f1(z.frf / 1e6, 2), 'MHz'], ['Speed β', f1(a.b, 3) + ' → ' + f1(z.b, 3), '']]) out.appendChild(ro(q[0], q[1], q[2]));
      out.appendChild(ro('Spill duty factor (ripple ' + f1(100 * st.ripple, 0) + '%)', f1(100 * A.spillDuty(st.ripple), 0), '%'));
      c1.set({ x: { label: 'kinetic energy, MeV', name: 'energy', unit: 'MeV', min: st.Tinj, max: st.Tmax }, y: { label: 'dipole field, T', unit: 'T', min: 0 }, series: [{ name: 'Field B', color: '--s1', pts: ramp.map(r => [r.T, r.B]) }], label: 'Dipole field against energy' });
      c2.set({ x: { label: 'kinetic energy, MeV', name: 'energy', unit: 'MeV', min: st.Tinj, max: st.Tmax }, y: { label: 'RF frequency, MHz', unit: 'MHz', min: 0 }, series: [{ name: 'RF frequency', color: '--s2', pts: ramp.map(r => [r.T, r.frf / 1e6]) }], label: 'RF frequency against energy' });
      const sp = []; for (let i = 0; i <= 200; i++) { const t = 2 * i / 200; sp.push([t, 1 + st.ripple * Math.sin(2 * Math.PI * 6 * t) + (st.ripple * 0.5) * Math.sin(2 * Math.PI * 17 * t + 1)]); }
      c3.set({ x: { label: 'time during the flat top, s', name: 'time', unit: 's', min: 0, max: 2 }, y: { label: 'extracted beam, relative to the mean', unit: '', min: 0 }, series: [{ name: 'Spill', color: '--s3', pts: sp, fill: true }], label: 'Spill during the flat top, with ripple' });
      ctx.redraw();
    }
    const set = k => v => { st[k] = v; calc(); };
    body.appendChild(h('div', { class: 'stack' },
      ctl([slider('accel-s-t', 'Extraction energy', st.Tmax, { min: 70, max: 250, step: 10, show: v => v + ' MeV' }, set('Tmax')), slider('accel-s-ti', 'Injection energy', st.Tinj, { min: 2, max: 20, step: 1, show: v => v + ' MeV' }, set('Tinj')),
        slider('accel-s-rho', 'Bending radius of the dipoles', st.rho, { min: 1, max: 5, step: 0.05, show: v => f1(v, 2) + ' m' }, set('rho')), slider('accel-s-c', 'Ring circumference', st.C, { min: 12, max: 40, step: 1, show: v => v + ' m' }, set('C')),
        slider('accel-s-h', 'RF harmonic number', st.h, { min: 1, max: 4, step: 1, show: v => v }, set('h')), slider('accel-s-rip', 'Spill ripple (power supply noise)', st.ripple, { min: 0, max: 0.6, step: 0.05, show: v => f1(100 * v, 0) + '%' }, set('ripple'))]),
      fig(cv, 'A cycle: the bunch is injected (left) at low energy and circulates while the field and the RF frequency rise together; the energy is held on a flat top while a slow extraction drains the ring into the treatment line (the spill); then the field drops and the cycle starts again. The bunch spins faster as it gains speed, but the radius stays fixed.'),
      out, h('div', { class: 'accel-two' }, b1, b2), b3,
      h('div', { class: 'accel-two' },
        h('div', { class: 'stack' }, h('h3', { text: 'The principle' }),
          eq('B(t) = p(t) / (e ρ) &nbsp; (the orbit radius ρ is fixed)<br>f<sub>RF</sub> = h f<sub>rev</sub> = h β c / C'),
          P('A synchrotron uses a ring of dipoles that keep the beam on the same circle while the field rises with the momentum, and a cavity whose frequency rises with the speed so that the bunch is pushed at the same phase each turn. A proton ring for 70 to 250 MeV is a few metres across, and its energy can be changed from cycle to cycle, which suits therapy: a pulse of the energy for each depth. The price is a complex machine, a cycle of a few seconds and a beam that arrives as a spill.')),
        h('div', { class: 'stack' }, h('h3', { text: 'Spill' }),
          P('The beam is extracted slowly by pushing it onto a resonance of the ring (usually third order), so that particles leave a few at a time over a second or more. Ripple in the magnet supplies at 50 or 100 Hz appears in the spill. The spill duty factor is (mean rate)² over the mean of rate squared: 1 for a smooth spill, falling with ripple. It matters for scanned beams, because the dose per spot depends on the beam arriving on time.'),
          note('Limits: a point-like bunch on the ideal orbit, linear ramp of the energy, no focusing structure, no transverse dynamics or extraction model; the ring parameters are typical of a compact proton ring, not of a product. The spill curve is an illustration of ripple.')))));
    ctx.add(function (t) {
      const g = cv.g; bg(cv); const cx = 230, cy = 165, R = 120, cyc = (t * 0.2) % 1, ph = cyc;
      // stages: 0-0.12 injection flat, 0.12-0.4 ramp, 0.4-0.8 flat top and spill, 0.8-1 ramp down
      let u, ie; if (ph < 0.12) { u = 0; ie = 1; } else if (ph < 0.4) { u = (ph - 0.12) / 0.28; ie = 1; } else if (ph < 0.8) { u = 1; ie = 1 - (ph - 0.4) / 0.4; } else { u = 1 - (ph - 0.8) / 0.2; ie = 0; }
      const stage = ph < 0.12 ? 'injection' : ph < 0.4 ? 'ramp: the field and the RF frequency rise' : ph < 0.8 ? 'flat top: slow extraction (spill)' : 'ramp down';
      g.beginPath(); g.arc(cx, cy, R, 0, TWO_PI); g.strokeStyle = C('screen-dim'); g.lineWidth = 2; g.stroke();
      for (let k = 0; k < 8; k++) { const a = TWO_PI * k / 8 + 0.2; g.save(); g.translate(cx + R * Math.cos(a), cy + R * Math.sin(a)); g.rotate(a + Math.PI / 2); rect(g, -26, -8, 52, 16, 'rgba(57,135,229,' + (0.2 + 0.4 * u) + ')', C('s1'), 1, 3); g.restore(); }
      g.save(); g.translate(cx, cy + R); rect(g, -10, -14, 20, 28, 'rgba(242,183,89,0.25)', C('lamp'), 1.2, 3); g.restore(); txt(g, 'RF cavity', cx, cy + R + 28, C('lamp'), 10.5, 'center');
      txt(g, 'injection', cx - R - 8, cy - R + 8, C('screen-dim'), 10.5, 'right'); line(g, [[cx - R - 6, cy - R + 14], [cx - R * 0.72, cy - R * 0.72]], C('screen-dim'), 1.5);
      const a0 = ramp[Math.round(u * (ramp.length - 1))]; const spin = (t * (1.2 + 5 * (a0 ? a0.b : 0.2))); const nb = 3;
      for (let k = 0; k < nb; k++) { const a = spin * 2 + k * 0.12; dot(g, cx + R * Math.cos(a), cy + R * Math.sin(a), 4.2, eCol(u), 0.9 * Math.max(0.15, ie)); }
      if (ph >= 0.4 && ph < 0.8) { line(g, [[cx + R, cy], [cx + R + 150, cy]], C('s3'), 3 * ie + 0.5, [5, 3]); txt(g, 'to the treatment room', cx + R + 150, cy - 10, C('s3'), 10.5, 'right'); for (let k = 0; k < 4; k++) dot(g, cx + R + ((t * 150 + k * 40) % 150), cy, 2.5, C('s3'), ie); }
      txt(g, stage, 10, 24, C('screen-ink'), 11.5); txt(g, 'field ' + f1(a0 ? a0.B : 0, 2) + ' T, RF ' + f1(a0 ? a0.frf / 1e6 : 0, 2) + ' MHz, ' + f1(a0 ? a0.T : 0, 0) + ' MeV', 10, 42, C('screen-dim'), 10.5);
      rect(g, 520, 40, 200, 12, C('screen-2'), C('screen-line'), 1, 3); rect(g, 520, 40, 200 * ph, 12, C('lamp'), null, 0, 3); txt(g, 'cycle (a few seconds)', 620, 72, C('screen-dim'), 10.5, 'center');
    });
    calc();
  }

  function otherMore(body) {
    body.appendChild(h('div', { class: 'stack' },
      h('div', { class: 'accel-two' },
        card('Betatron', [P('A betatron accelerates electrons with the electric field that a changing magnetic flux induces, like a transformer whose secondary is the beam. The orbit radius stays constant if the average field inside the orbit is twice the field at the orbit (the 2:1 rule). It was used for electron beams and X-rays of some tens of MeV in the early years of megavoltage therapy and has been replaced by the linac.'), eq('B<sub>average inside the orbit</sub> = 2 B<sub>orbit</sub>'), note('Limit: low beam current and a bulky iron core.')]),
        card('Microtron', [P('A microtron sends electrons round circular orbits in a uniform field, back through a single RF cavity each turn: the orbits are circles that touch at the cavity, and each orbit takes exactly one (or a whole number of) RF periods longer than the one before, so the electrons stay in phase. It gives a narrow energy spread and a high-quality beam, and was used in some electron-beam and intra-operative machines.'), eq('ΔT<sub>orbit</sub> = 2π ΔE / (e B c<sup>2</sup>) = n / f<sub>RF</sub>'), note('Limit: the number of orbits is limited by the size of the magnet; the energy gain per turn is fixed by the field and the frequency.')])),
      note('Protons at therapy energies are covered in the particle sections of this program.')));
  }

  // ====================================================================================================
  // 9. The page
  // ====================================================================================================
  const TABS = [['pulses', 'Pulse chain'], ['waveguide', 'Waveguide'], ['rf', 'RF sources'], ['bend', 'Beam transport'], ['target', 'Target and foils'], ['monitor', 'Monitoring and interlocks'], ['systems', 'Support systems'], ['other', 'Other accelerators']];
  const DEF = {
    tab: 'pulses',
    pulses: { prf: 250, pw: 4.5, tau: 0.5, gd: 1.5, gw: 2.5, peak: 3, ig: 1, fff: false, tf: 0.4, zpfn: 10 },
    waveguide: { sub: 'struct', V: 6, P: 2, rtw: 40, rsw: 70, alpha: 0.9, T0: 25, Eb: 12, E: 12, bp0: 0.5, Lb: 0.12, L: 0.6, r: 90, Lg: 0.4, Ix: 120, Ie: 10, low: false, lowFrac: 0.6 },
    rf: { drive: 0.1, hot: 4, tw: 60, Q: 6000, afc: true, pull: 0, ki: 0.12 },
    bend: { kind: 'b270', T: 6, B: 0.5, spread: 3, slit: 3, x0: 0, th0: 0, drift: 10 },
    target: { sub: 'brem', E: 6, Ipk: 100, prf: 250, pw: 4.5, spot: 1.5, foilT: 9, mat1: 'Pb', t1: 0.01, mat2: 'Pb', tc: 0.06, to: 0.01, ac: 3, d12: 10, d2: 100 },
    monitor: { sub: 'chamber', off: 0, tilt: 0, curv: 0, symLim: 3, Tc: 24, Pk: 101.3, dist: -0.25, servo: true, preset: 200, errP: 0.15, margin: 0.1, timer: 300, fail: 'none', open: 'none' },
    systems: { sel: 'vacuum' },
    other: { sub: 'cyclotron', mode: 'classic', Vg: 100, B0: 1.5, Tmax: 230, C: 24, rho: 1.65, h: 1, Tinj: 7, ripple: 0.2 }
  };
  const PRESETS = { pulses: ['pulses', {}], waveguide: ['waveguide', { sub: 'struct' }], bunching: ['waveguide', { sub: 'bunch' }], loading: ['waveguide', { sub: 'load' }], rfsources: ['rf', {}], bending: ['bend', {}], target: ['target', { sub: 'brem' }],
    foils: ['target', { sub: 'foils' }], monitor: ['monitor', { sub: 'chamber' }], interlocks: ['monitor', { sub: 'interlocks' }], cyclotron: ['other', { sub: 'cyclotron' }], synchrotron: ['other', { sub: 'synchrotron' }], systems: ['systems', {}] };
  BL.addPresets('accel', [{ id: 'pulses', title: 'The pulse chain: PRF, pulse width, dose rate' }, { id: 'waveguide', title: 'Travelling wave against standing wave' }, { id: 'bunching', title: 'Bunching and capture in the guide' },
    { id: 'loading', title: 'Beam loading and the energy switch' }, { id: 'rfsources', title: 'Magnetron, klystron and automatic frequency control' }, { id: 'bending', title: 'Bending magnets: 90° and the 270° achromat' },
    { id: 'target', title: 'Bremsstrahlung, forward peaking and target heating' }, { id: 'foils', title: 'Dual scattering foils for electron beams' }, { id: 'monitor', title: 'The transmission chamber and the monitor unit' },
    { id: 'interlocks', title: 'Interlock logic and fault finding' }, { id: 'cyclotron', title: 'The cyclotron' }, { id: 'synchrotron', title: 'The synchrotron' }, { id: 'systems', title: 'Supporting systems' }]);
  BL.addSection('physics', 'accel', 'Accelerator physics', 25);
  // Starting a mission puts its tab back to the page's own set-up (the page keeps what the trainee last set, and a value left from
  // an earlier visit is not the trainee's answer). The mission's preset names the tab and the sub-page; the view is entered again after this.
  if (BL.missions && BL.missions.on) BL.missions.on(ev => {
    if (!ev || ev.type !== 'start' || !ev.mission || ev.mission.section !== 'accel' || !PRESETS[ev.mission.preset]) return;
    const p = PRESETS[ev.mission.preset], sv = BL.store.get('accel', {}) || {};
    sv.tab = p[0]; sv[p[0]] = Object.assign({}, DEF[p[0]], p[1]);
    try { BL.store.set('accel', sv); } catch (e) { /* storage may be unavailable */ }
  });

  let stopView = null;
  const TAB_INFO = { pulses: 'Pulse timing and dose rate', waveguide: 'Waveguide: structures, bunching and loading', rf: 'RF sources and frequency control', bend: 'Bending magnets', target: 'Target and scattering foils', monitor: 'Monitor chamber and interlocks', systems: 'Support systems', other: 'Cyclotron and synchrotron' };
  BL.views.accel = {
    enter(root, arg) {
      PAL = null;
      const saved = BL.store.get('accel', {}) || {}, st = { tab: saved.tab || DEF.tab };
      for (const k of Object.keys(DEF)) if (k !== 'tab') st[k] = Object.assign({}, DEF[k], saved[k] && typeof saved[k] === 'object' ? saved[k] : {});
      if (!TABS.some(t => t[0] === st.tab)) st.tab = 'pulses';
      if (arg && PRESETS[arg]) { st.tab = PRESETS[arg][0]; Object.assign(st[st.tab], PRESETS[arg][1]); }
      const ux = BL.ui;
      const wb = ux.workbench({ id: 'accel', eyebrow: 'Physics lab', title: 'Accelerator physics', stageTitle: 'Accelerator model',
        purpose: 'Why a medical linac is built as it is: the pulses, the wave that carries the electrons, the magnets, the target and foils, the dose chambers and interlocks, and other kinds of accelerator, as small models you can change.',
        presets: { view: 'accel', current: arg },
        limits: 'These are teaching models with typical machine values, not those of any product: the field build-up, capture, bunching and loading are simple models, the beam transport is a first-order optics calculation, and the target runs use this program’s own transport code in a reduced geometry. Nothing here replaces a manufacturer’s documentation.',
        about: [h('p', { html: 'The <a href="#linac">Linac</a> section walks through the parts of the machine; this section explains the physics behind them. For the effect of a steering error on the beam see <a href="#qa">Machine QA</a>. Further reading: the IAEA handbook <i>Radiation Oncology Physics</i>, chapter 5.' }),
          h('p', { html: 'The machine drawn and modelled here is a generic isocentric linac. Where named designs differ, for example in the bending system (a 270° achromat, a slalom or none at all), see <a href="#machines-bending">Treatment machines: bending systems</a> and the <a href="#machines-gallery">machine gallery</a>.' })] });
      BL.calmL2.setup(wb);
      root.appendChild(wb.root);
      const body = h('div', { class: 'stack accel-body' });
      let draws = [], leaves = [], raf = 0, last = 0, simT = 0, playing = !reduced(), dirty = true, alive = true;
      const paused = () => !!(ux.motionPaused && ux.motionPaused());     // reduced motion or "Pause motion": the model stands still on one frame
      const save = () => { try { BL.store.set('accel', st); } catch (e) { /* storage may be unavailable */ } };
      const FN = { pulses: tabPulses, waveguide: tabWaveguide, rf: tabRF, bend: tabBend, target: tabTarget, monitor: tabMonitor, systems: tabSystems, other: tabOther };
      REDRAW = () => { dirty = true; };
      const playBtn = ux.button({ id: 'accel-play', label: playing ? 'Pause' : 'Play', icon: playing ? 'pause' : 'play', kind: 'primary', onClick: () => { playing = !playing; playBtn.setLabel(playing ? 'Pause' : 'Play'); dirty = true; } });
      const stepBtn = ux.button({ id: 'accel-step', label: 'Step', icon: 'step', kind: 'quiet', size: 'small', onClick: () => { simT += 0.12; dirty = true; } });
      wb.toolbar.appendChild(playBtn); wb.toolbar.appendChild(stepBtn);
      wb.toolbar.appendChild(h('span', { class: 'wb-status' }, h('span', { class: 'lamp' + (playing ? ' on' : ''), id: 'accel-lamp' }, h('i'), h('span', { text: reduced() ? 'Still (reduced motion)' : 'Slow motion' }))));
      wb.toolbar.appendChild(h('span', { class: 'sep' }));
      const topic = ux.select({ id: 'accel-topic', label: 'Model', items: TABS, value: st.tab, onChange: v => { st.tab = v; save(); build(); } });
      wb.rail.appendChild(ux.group('Topic', [topic]));
      const railTab = h('div', { class: 'stack', id: 'accel-railbody' });
      wb.rail.appendChild(railTab);
      wb.stage.appendChild(h('div', { class: 'accel-stagehold', id: 'accel-stagehold' }));
      wb.panels.appendChild(body);
      const stageHold = wb.stage.lastChild;
      const ctxFor = tab => ({ st: st[tab], save: save, add: fn => { draws.push(fn); dirty = true; }, onLeave: fn => leaves.push(fn), redraw: () => { dirty = true; }, rebuild: () => build() });
      function teardown() {
        for (const f of leaves) { try { f(); } catch (e) { /* ignore */ } } leaves = []; draws = [];
        BL.clear(body); BL.clear(stageHold); BL.clear(railTab);
        for (const c of cvs.splice(0)) { try { c.st.destroy(); } catch (e) { /* ignore */ } }
      }
      const cvs = [];
      function build() {
        teardown();
        const label = (TABS.find(t => t[0] === st.tab) || [])[1] || '';
        const grp = ux.group(TAB_INFO[st.tab] || label, []); railTab.appendChild(grp);
        RAIL = grp.body; MADE = cvs;
        FN[st.tab](body, ctxFor(st.tab));
        RAIL = null; MADE = null;
        if (!grp.body.childNodes.length) railTab.removeChild(grp);
        // the first picture goes on the stage, and the first row of readouts into the tiles strip
        const f0 = body.querySelector('.accel-fig'); if (f0) stageHold.appendChild(f0);
        const r0 = body.querySelector('.readouts'); BL.clear(wb.tiles);
        if (r0) { wb.tiles.classList.add('accel-host'); wb.tiles.appendChild(r0); } else wb.tiles.classList.remove('accel-host');
        const key = st.tab + (st[st.tab] && st[st.tab].sub ? ':' + st[st.tab].sub : ''), tl = W3() && (W3().TRYLINE[key] || W3().TRYLINE[st.tab]);
        BL.calmL2.hint(wb, 'accel-try', tl ? tl.charAt(0).toLowerCase() + tl.slice(1) : '');
        dirty = true;
      }
      const loop = ts => {
        if (!alive) return;
        raf = requestAnimationFrame(loop);
        const dt = last ? Math.min(0.1, (ts - last) / 1000) : 0; last = ts;
        const going = playing && !paused();
        if (going) simT += dt;
        if (going || dirty) { dirty = false; for (const f of draws) f(simT); }
      };
      build();
      raf = requestAnimationFrame(loop);
      if (ux.animates) ux.animates();
      const lampEl = () => BL.$('accel-lamp'), lampText = () => { const l = lampEl(); if (l && l.lastChild) l.lastChild.textContent = paused() ? 'Still (motion paused)' : 'Slow motion'; };
      const offMotion = ux.onMotion ? ux.onMotion(() => { dirty = true; lampText(); }) : () => {};
      lampText();
      const offTheme = BL.onTheme(() => { PAL = null; dirty = true; });
      stopView = () => { alive = false; cancelAnimationFrame(raf); offTheme(); offMotion(); teardown(); REDRAW = null; RAIL = null; MADE = null; };
    },
    leave() { if (stopView) { stopView(); stopView = null; } }
  };

  // @@NEXT
})();
