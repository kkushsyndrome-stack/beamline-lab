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
  // 2. Page framework: pictures on the stage, controls in the dock, the read-out strip
  // ====================================================================================================
  const UI = () => BL.ui;
  let PAL = {};
  const C = k => PAL[k] || (PAL[k] = BL.css('--' + k) || BL.css('--screen-ink') || 'white');
  const f1 = (x, d) => fmt.fix(x, d === undefined ? 1 : d), nb = (v, u) => v + '\u00a0' + u;

  const switchRow = q => q + ' .wb-toolbar { flex-wrap:wrap; } ' + q + ' .wb-toolbar-label { display:none; } ' + q + ' #accel-pane-switch { order:100; flex:1 1 100%; flex-wrap:wrap; margin-bottom:var(--sp-1); } ' + q + ' #accel-pane-switch button { flex:1 1 auto; }';
  BL.addStyle('accel', [
    '.accel-cv { display:block; width:100%; background:var(--screen); }',
    '.accel-eq { font-family:var(--font-b); background:var(--well); border-radius:var(--r-s); padding:var(--sp-2) var(--sp-3); line-height:1.75; overflow-wrap:anywhere; }',
    '.accel-faults { display:grid; grid-template-columns:minmax(0,1fr); gap:var(--sp-2); }',
    '.accel-faults .btn, .btn.accel-opt { text-align:left; width:100%; height:auto; min-height:var(--hit); white-space:normal; justify-content:flex-start; }',
    '.accel-reads { margin:0; }',
    '.accel-asis { text-transform:none; }',
    // an open contact is red in the list as it is in the picture
    '.accel-faults .btn.danger[aria-pressed="true"] { background:var(--bad-bg); border-color:var(--bad); color:var(--bad); }',
    '.btn.accel-opt { flex-wrap:wrap; } .accel-opt .btn-label { flex:1 1 14em; }',
    // under the width of two pictures only one fits, so the choice of a layout has nothing to do
    '#accel-pane-layout[hidden] { display:none; }',
    // on a wide window the stage takes the free line under the first row of read-outs
    '@media (min-width:1024px) { #accel:not(.lab-focused) .wb-stage-body.has-panes { height:calc(var(--stage-h) + var(--sp-2)); } }',
    '#accel-pane-switch { flex-wrap:nowrap; max-width:none; }',
    // on a phone, and with the largest text, the switch of the pictures has a row of its own under the other keys, so none of its choices is ever cut
    '@media (max-width:767px) { ' + switchRow('#accel') + ' }', switchRow('html[data-text="150"] #accel'),
    // beside the bottom bar two play signs must not stand alone: the run keeps its words where they fit, the clock its word only
    '@media (min-width:600px) and (max-width:1023px) { #accel #accel-brem-all { padding-inline:var(--sp-3); gap:var(--sp-2); } #accel #accel-brem-all > .btn-label { position:static; width:auto; height:auto; overflow:visible; clip-path:none; } }',
    '@media (max-width:599px) { #accel-play.quiet > svg, #accel-step > svg { display:none; } #accel .wb-toolbar { gap:0; padding-inline:var(--sp-1); } #accel-play, #accel-step { padding-inline:var(--sp-2); }',
    // the Missions key keeps its count and drops its word, as the frame does in a row that is too narrow
    ' #accel .wb-toolbar .ms-word { position:absolute; width:1px; height:1px; overflow:hidden; clip-path:inset(50%); white-space:nowrap; } }',    // the pictures keep room for their words on a narrow screen and with larger text
    '#accel .wb-stage-body { min-height:calc(240px + 456px * (var(--ts) - 1)); } @media (max-width:767px) { #accel .wb-stage-body { min-height:calc(312px * var(--ts)); } }',
    // on a phone a chart keeps its plot of 240 px under its legend: the pane is as tall as the two
    '@media (max-width:767px) { #accel .wb-stage-body:has(> .wb-pane:not([hidden]) .accel-chart) { height:auto; } }',
    '#accel .wb-stage-body[data-layout="four"] { min-height:calc(400px * var(--ts)); }'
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
  const button = (id, text, on, o) => UI().button(Object.assign({ id: id, label: text, onClick: () => on(), size: 'small' }, o));
  const P = html => h('p', { class: 'prose', html: html });
  const eq = html => h('div', { class: 'accel-eq', html: html });
  const note = text => h('p', { class: 'small dim prose', text: text });
  // a read-out: [label, value, unit, line under it]
  // a label is set in capitals; units and symbols in it keep their own case
  const AS_IS = /(\d[\d.]* (?:MeV|mA|cm|kPa|°C|K|T)(?![a-z])|X = M ω L \/ v|B = p \/ \(e ρ\)|f \/ Q|e E L|\bp c\b|[βγ])/;
  const lab = s => { const a = String(s).split(AS_IS); return a.length < 2 ? s : a.map((x, i) => (i % 2 ? h('span', { class: 'accel-asis', text: x }) : x)); };
  const ro = q => UI().tile({ label: lab(q[0]), value: q[1], unit: q[2], sub: q[3] });
  const rgb = s => (s.charAt(0) === '#' ? [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16) || 0) : (s.match(/[\d.]+/g) || [0, 0, 0]).slice(0, 3).map(Number));
  // colour from energy fraction 0..1: blue to amber
  const eCol = u => { const a = rgb(C('ss1')), b = rgb(C('lamp')); u = clamp(u, 0, 1); return 'rgb(' + a.map((v, i) => Math.round(v + (b[i] - v) * u)).join(',') + ')'; };

  // A picture on the stage kit. It fills its pane and is laid out again for the size it gets: draw(p, w, h, t) works in CSS pixels
  // with the pen p, and t is the page's own clock in seconds. say() gives its state in a sentence.
  function picture(ctx, id, label, draw, say) {
    const el = h('canvas', { class: 'accel-cv', id: 'accel-pic-' + id }), p = { el: el };
    const inner = () => { const v = p.st.view; p.lh = UI().px(12) * 1.35; c.save(); c.translate(v.x, v.y); c.scale(v.k, v.k); draw(p, p.st.w, p.st.h, ctx.time()); c.restore(); };
    p.st = UI().stage(el, { label: label, describe: say, pad: 0, height: () => 4000, minH: 120, maxH: 4000, maxZoom: 6, draw: () => inner() });
    const c = p.st.ctx;
    p.full = () => p.st.drawNow();
    // a frame of the animation: the size is the same, so nothing is measured again
    p.next = () => { const S = p.st; if (!S.w) return S.drawNow(); c.setTransform(S.dpr, 0, 0, S.dpr, 0, 0); c.fillStyle = C('screen'); c.fillRect(0, 0, S.w, S.h); inner(); };
    p.tw = (s, o) => p.st.textWidth(s, o);
    // text never leaves the picture: it is moved in from the edge it would cross
    p.text = (s, x, y, o) => {
      o = o || {}; const w = p.tw(s, o), al = o.align;
      // a line wider than the picture goes on in a second line, up from the lower edge
      if (w > p.st.w - 8 && !o.whole) { const L = p.wrap(s, p.st.w - 10, o), y0 = y + (L.length - 1) * p.lh > p.st.h - 4 ? y - (L.length - 1) * p.lh : y; L.forEach((q, i) => p.text(q, x, y0 + i * p.lh, Object.assign({}, o, { whole: true }))); return; }
      const l = Math.max(4, Math.min(al === 'right' ? x - w : al === 'center' ? x - w / 2 : x, p.st.w - w - 4));
      p.st.text(s, l, Math.max(p.lh * 0.85, Math.min(y, p.st.h - 4)), Object.assign({ color: C('screen-dim') }, o, { align: 'left' }));
    };
    p.wrap = (s, w, o) => { const out = ['']; for (const q of String(s).split(' ')) { const n = out.length - 1, a = out[n] ? out[n] + ' ' + q : q; if (out[n] && p.tw(a, o) > w) out.push(q); else out[n] = a; } return out; };
    // lines of text from y down (with up: ending at y)
    p.para = (s, x, y, w, o) => { const L = p.wrap(s, w, o), y0 = o && o.up ? y - (L.length - 1) * p.lh : y; L.forEach((q, i) => p.text(q, x, y0 + i * p.lh, o)); return L.length * p.lh; };
    const way = pts => { c.beginPath(); pts.forEach((q, i) => (i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]))); };
    p.line = (pts, col, w, dash, a) => { c.globalAlpha = a === undefined ? 1 : a; way(pts); c.strokeStyle = col; c.lineWidth = w || 1.5; c.setLineDash(dash || []); c.stroke(); c.setLineDash([]); c.globalAlpha = 1; };
    p.area = (pts, col, a) => { c.globalAlpha = a; way(pts); c.closePath(); c.fillStyle = col; c.fill(); c.globalAlpha = 1; };
    p.dot = (x, y, r, col, a) => { c.globalAlpha = a === undefined ? 1 : a; c.beginPath(); c.arc(x, y, r, 0, TWO_PI); c.fillStyle = col; c.fill(); c.globalAlpha = 1; };
    p.ring = (x, y, r, col, w, fill) => { c.beginPath(); c.arc(x, y, r, 0, TWO_PI); if (fill) { c.fillStyle = fill; c.fill(); } c.strokeStyle = col; c.lineWidth = w || 1.5; c.stroke(); };
    p.rect = (x, y, w, hh, fill, a, stroke, lw, r) => {
      c.beginPath(); if (r && c.roundRect) c.roundRect(x, y, w, hh, r); else c.rect(x, y, w, hh);
      if (fill) { c.globalAlpha = a === undefined || a === null ? 1 : a; c.fillStyle = fill; c.fill(); c.globalAlpha = 1; } if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw || 1; c.stroke(); }
    };
    // draws fn turned by a round (x, y)
    p.turned = (x, y, a, fn) => { c.save(); c.translate(x, y); c.rotate(a); fn(); c.restore(); };
    // a box with its name in it, wrapped to its width
    p.box = (x, y, w, hh, name, o) => {
      o = o || {}; p.rect(x, y, w, hh, C('screen-2'), 1, null, 0, 5); if (o.lit) p.rect(x, y, w, hh, o.col, 0.3 * o.lit, null, 0, 5); p.rect(x, y, w, hh, null, 1, o.lit ? o.col : C('screen-line'), o.lit ? 1.6 : 1.2, 5);
      const L = p.wrap(name, w - 6), y0 = y + hh / 2 - (L.length - 1) * p.lh / 2 + p.lh * 0.27; L.forEach((q, i) => p.text(q, x + w / 2, y0 + i * p.lh, { align: 'center', halo: false, color: o.ink || C('screen-ink') }));
    };
    // boxes in reading order over cols columns: at(i) gives a box, link(i) the way from box i to the next (round the corner at a row's end)
    p.grid = (cols, x, y, w, bw, bh, rowH) => {
      const gap = cols > 1 ? (w - cols * bw) / (cols - 1) : 0, at = i => [x + (i % cols) * (bw + gap), y + Math.floor(i / cols) * rowH];
      const link = i => { const a = at(i), b = at(i + 1); if (a[1] === b[1]) return [[a[0] + bw, a[1] + bh / 2], [b[0], b[1] + bh / 2]]; const m = a[1] + bh + 6; return [[a[0] + bw / 2, a[1] + bh], [a[0] + bw / 2, m], [b[0] + bw / 2, m], [b[0] + bw / 2, b[1]]]; };
      return { at: at, link: link };
    };
    // the point at the fraction f of the way pts
    p.along = (pts, f) => {
      const d = pts.slice(1).map((q, i) => Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1])); let s = f * d.reduce((a, b) => a + b, 0), i = 0;
      while (i < d.length - 1 && s > d[i]) { s -= d[i]; i++; }
      const u = d[i] ? s / d[i] : 0; return [pts[i][0] + u * (pts[i + 1][0] - pts[i][0]), pts[i][1] + u * (pts[i + 1][1] - pts[i][1])];
    };
    // a key: [colour, words, dash] on one or more lines
    p.key = (list, x, y, w) => { let cx = x, cy = y; for (const k of list) { const n = p.tw(k[1]) + 34; if (cx > x && cx + n - 13 > x + w) { cx = x; cy += p.lh; } p.line([[cx, cy - p.lh * 0.28], [cx + 16, cy - p.lh * 0.28]], k[0], 2.5, k[2]); p.text(k[1], cx + 21, cy, { color: C('screen-ink') }); cx += n; } };
    ctx.pics.push(p); return p;
  }
  // a chart as a pane of the stage
  function chart(ctx) { const el = h('div', { class: 'accel-chart' }), ch = new BL.Chart(el, { aspect: 0.6, minH: 120, fill: true }); ctx.leave(() => ch.destroy()); return ch; }

  // ====================================================================================================
  // 3. The pulse chain
  // ====================================================================================================
  const CHAIN = ['Mains', 'HV supply', 'PFN + switch', 'Pulse transformer', 'Magnetron or klystron', 'Waveguide + circulator', 'Accelerating guide', 'Electron gun'];
  function tabPulses(ctx) {
    const st = ctx.st; let m = A.pulseModel(st);
    const chain = picture(ctx, 'chain', 'Block diagram of the pulse chain, from mains power to the accelerating guide, with the train of beam pulses under it', (p, w, H, t) => {
      const lh = p.lh, words = 'one pulse every ' + nb(f1(1000 / st.prf, 1), 'ms') + ', each lasting ' + nb(f1(st.pw, 1), 'µs') + ': the duty cycle is ' + f1(100 * m.duty, 3) + '%';
      const nl = p.wrap(words, w - 24).length, tall = clamp(H * (w < 420 ? 0.08 : 0.12), 22, 60), trainH = lh * (nl + 1.5) + tall, room = H - trainH;
      // as many boxes in a row as their longest word allows: one row with the gun under the guide, else rows with the gun last
      const need = Math.max(...CHAIN.map(q => Math.max(...q.split(' ').map(s => p.tw(s))))) + 6, fit = Math.floor((w - 4) / (need + 12)), one = fit >= 7, cols = one ? 7 : fit >= 4 ? 4 : Math.max(2, fit), rows = one ? 2 : Math.ceil(8 / cols);
      const bw = Math.min(132, (w - 16 - (cols - 1) * 12) / cols), rowH = room / rows, two = lh * Math.max(...CHAIN.map(q => p.wrap(q, bw - 6).length)) + 6, bh = clamp(rowH - lh - 14, Math.min(two, rowH - lh - 3), lh * 4.4), y0 = lh + 4 + (rowH - lh - 14 - bh) / 2, G = p.grid(cols, 8, y0, w - 16, bw, bh, rowH);
      const pos = i => (one && i === 7 ? [G.at(6)[0], y0 + rowH] : G.at(i)), ph = (t * 0.55) % 1;
      p.line(one ? [[pos(7)[0] + bw / 2, pos(7)[1]], [pos(7)[0] + bw / 2, y0 + bh]] : G.link(6), C('ss2'), 1.5, [3, 3]);
      for (let i = 0; i < 6; i++) { const L = G.link(i), q = p.along(L, (ph * 3 + i * 0.13) % 1); p.line(L, C('screen-dim'), 1.2); p.dot(q[0], q[1], 3, i < 2 ? C('ss1') : C('ss3')); }
      for (let i = 0; i < 8; i++) { const q = pos(i), lit = i < 7 ? clamp(1 - Math.abs(ph * 6.5 - i - 0.5), 0, 1) : 0; p.box(q[0], q[1], bw, bh, CHAIN[i], { lit: lit > 0.2 ? lit : 0, col: i === 6 ? C('lamp') : C('ss1') }); }
      const free = bh >= two && y0 >= lh + 2 && (one || rowH - bh >= lh + 7);      // the words over the boxes, where they have room
      if (one) { if (free) { p.text('slow charging', pos(1)[0] + bw / 2, y0 - 7, { align: 'center' }); p.text('microsecond pulses', pos(4)[0] + bw / 2, y0 - 7, { align: 'center' }); } p.text('gun pulse, timed to the RF', pos(7)[0] - 8, pos(7)[1] + bh / 2 + lh * 0.3, { align: 'right', color: C('ss2') }); }
      else if (free) { p.text('slow charging', pos(0)[0], y0 - 7); p.text('microsecond pulses', pos(cols > 2 ? 3 : 4)[0], pos(cols > 2 ? 3 : 4)[1] - 7); }
      // the train of pulses
      const win = 0.04, nP = Math.floor(win * st.prf), base = H - lh * nl - 9;
      p.line([[8, room], [w - 8, room]], C('screen-line'), 1); p.line([[12, base], [w - 12, base]], C('screen-dim'), 1);
      for (let i = 0; i <= nP; i++) { const x = 12 + (i / st.prf) / win * (w - 24), live = (i === Math.floor(t * 4 % (nP + 1))); p.line([[x, base], [x, base - (live ? tall : tall * 0.75)]], live ? C('lamp') : C('ss3'), live ? 3 : 2); }
      p.text(nb('40', 'ms'), w - 12, room + lh, { align: 'right' }); p.text('many pulses', 12, room + lh); p.para(words, 12, H - 6, w - 24, { up: true });
    }, () => 'Seven blocks from the mains to the accelerating guide, and the electron gun. ' + st.prf + ' pulses a second, each ' + f1(st.pw) + ' microseconds long.');
    const pulse = picture(ctx, 'pulse', 'Timing diagram of the RF pulse, the gun pulse and the captured beam in one pulse', (p, w, H, t) => {
      const lh = p.lh, tmax = Math.max(8, st.pw + 3.5), x0 = 12, X = u => x0 + u / tmax * (w - 24), slim = p.tw('captured beam (area = dose per pulse)') > w - 8, eT = (slim ? 'mean energy: ' : 'mean energy while on: ') + f1(100 * m.meanE, 0) + '% of full', bT = slim ? 'captured beam' : 'captured beam (area = dose per pulse)', wide = p.tw(bT) + p.tw(eT) + 40 < w;
      const free = H - lh * (wide ? 5.4 : 6.4) - 26, r1 = free * 0.46, r2 = free * 0.16, r3 = free * 0.38, a0 = lh + 6, a1 = a0 + r1, g0 = a1 + lh + 8, g1 = g0 + r2, b0 = g1 + lh * (wide ? 1 : 2) + 8, b1 = b0 + r3, step = Math.ceil((p.tw('10', { mono: true }) + 8) / ((w - 24) / tmax));
      for (let u = 0; u <= tmax + 1e-9; u++) { p.line([[X(u), a0 - 2], [X(u), b1 + 4]], C('screen-grid'), 1); if (u % step === 0) p.text(String(u), X(u), b1 + lh + 2, { align: 'center', mono: true }); }
      p.text('time, µs', w / 2, b1 + 2 * lh + 1, { align: 'center' });
      const N = 220, fy = v => a1 - v * (r1 - 6), pts = [], bp = [], shut = (q, y) => q.concat([[X(tmax), y], [X(0), y]]);
      for (let i = 0; i <= N; i++) { const u = tmax * i / N, fl = A.field(u, st.pw, st.tau), v = u >= st.gd && u <= st.gd + st.gw ? st.ig * A.capture(fl) : 0; pts.push([X(u), fy(fl)]); bp.push([X(u), b1 - Math.min(1.5, v) / 1.5 * (r3 - 2)]); }
      p.line([[X(0), a1], [X(0), a0], [X(st.pw), a0], [X(st.pw), a1]], C('screen-dim'), 1, [4, 4]);
      p.area(shut(pts, a1), C('ss1'), 0.28); p.line(pts, C('ss1'), 2); p.line([[X(0), fy(1)], [X(tmax), fy(1)]], C('screen-dim'), 1, [2, 4]);
      p.text('field in the guide', x0, lh, { color: C('ss1') }); const drive = x0 + p.tw('field in the guide') + p.tw('RF drive pulse') + 43 > w ? 'RF drive' : 'RF drive pulse'; p.key([[C('screen-dim'), drive, [4, 4]]], w - 33 - p.tw(drive), lh, 200);
      p.line([[X(0), g1], [X(tmax), g1]], C('screen-line'), 1); p.rect(X(st.gd), g0, X(st.gd + st.gw) - X(st.gd), g1 - g0, C('ss2'), 0.25, C('ss2'), 1.5); p.text('gun pulse', x0, g0 - 6, { color: C('ss2') });
      p.area(shut(bp, b1), C('ss3'), 0.45); p.line(bp, C('ss3'), 2); p.text(bT, x0, b0 - 6 - (wide ? 0 : lh), { color: C('ss3') }); p.text(eT, wide ? w - 12 : x0, b0 - 6, { color: C('screen-ink'), align: wide ? 'right' : 'left' });
      const sw = X((t * 0.35 % 1) * tmax); p.line([[sw, a0 - 4], [sw, b1 + 4]], C('screen-ink'), 1.5, null, 0.5);
    }, () => 'The gun pulse runs from ' + f1(st.gd) + ' to ' + f1(st.gd + st.gw) + ' microseconds in an RF pulse of ' + f1(st.pw) + ' microseconds; ' + f1(100 * m.usableFrac, 0) + ' per cent of it is usable.');
    function update() {
      m = A.pulseModel(st); ctx.save(); if (W3()) W3().pulses(m, st);
      const ref = A.pulseModel(Object.assign({}, A.pulseRefParams)), pf = A.pfn(st.pw, st.zpfn);
      ctx.tiles([['Duty cycle', f1(100 * m.duty, 3), '%'], ['Mean RF power', f1(m.meanKW, 2), 'kW'], ['Peak : mean power', fmt.int(Math.round(1 / m.duty)), ': 1'], ['Usable part of the gun pulse', f1(100 * m.usableFrac, 0), '%'],
        ['Dose per pulse', f1(m.cGyPerPulse * 10, 3), 'mGy'], ['Dose rate', fmt.int(Math.round(m.muPerMin)), 'MU/min'], ['Compared with the reference set-up', f1(m.muPerMin / ref.muPerMin, 2), '×']]);
      ctx.words('A pulse-forming network for ' + nb(f1(st.pw, 1), 'µs') + ' at ' + nb(st.zpfn, 'Ω') + ' needs L = ' + nb(f1(pf.L * 1e6, 1), 'µH') + ' and C = ' + nb(f1(pf.C * 1e6, 3), 'µF') + ' in total (duration = 2√(LC), impedance = √(L/C)).');
      ctx.redraw();
    }
    const set = k => v => { st[k] = v; update(); };
    ctx.dock('RF pulse', [
      slider('accel-prf', 'Pulse repetition frequency', st.prf, { min: 50, max: 400, step: 5, show: v => v + ' Hz' }, set('prf')),
      slider('accel-pw', 'RF pulse width', st.pw, { min: 2, max: 7, step: 0.1, show: v => f1(v) + ' µs' }, set('pw')),
      slider('accel-peak', 'Peak RF power', st.peak, { min: 1, max: 7, step: 0.1, show: v => f1(v) + ' MW' }, set('peak')),
      slider('accel-tau', 'Guide fill time constant', st.tau, { min: 0.2, max: 1.2, step: 0.05, show: v => f1(v, 2) + ' µs' }, set('tau')),
      slider('accel-zp', 'PFN impedance', st.zpfn, { min: 4, max: 25, step: 1, show: v => v + ' Ω' }, set('zpfn'))]);
    ctx.dock('Gun pulse', [
      slider('accel-gd', 'Gun pulse delay', st.gd, { min: 0, max: 5, step: 0.1, show: v => f1(v) + ' µs' }, set('gd')),
      slider('accel-gw', 'Gun pulse width', st.gw, { min: 0.5, max: 5, step: 0.1, show: v => f1(v) + ' µs' }, set('gw')),
      slider('accel-ig', 'Gun current (relative)', st.ig, { min: 0.3, max: 1.5, step: 0.05, show: v => f1(v, 2) }, set('ig'))]);
    ctx.dock('Filter', [
      segf('accel-fff', 'Flattening filter', [['in', 'In'], ['out', 'Out (FFF)']], st.fff ? 'out' : 'in', v => { st.fff = v === 'out'; update(); }),
      slider('accel-tf', 'Filter transmission on the axis', st.tf, { min: 0.2, max: 0.8, step: 0.02, show: v => f1(v, 2) }, set('tf'))]);
    ctx.stage([['chain', 'The pulse chain', chain.el, 'Chain'], ['pulse', 'One pulse', pulse.el, 'Pulse']]);
    ctx.predict(W3() && W3().predFff());
    ctx.about([['The pulse chain', 'Energy goes in the direction of the lines, from the mains to the accelerating guide. Mains charges the pulse-forming network (PFN) slowly; the switch (thyratron or a solid-state stack) dumps it in a few microseconds through a pulse transformer into the RF source. Both the RF pulse and the gun pulse are timed by the same trigger.'],
      ['Many pulses', 'On a time scale 10 000 times slower each pulse is a thin spike, and the beam is on for a very small part of the time.'],
      ['One pulse', 'Blue: the RF field building up in the guide. Orange: the gun pulse. Green: the beam that is actually captured and accelerated. Electrons injected before the field has built up are lost or leave at low energy. The dashed line is the full field.']]);
    ctx.panel('What the numbers mean', [
      eq('duty cycle = PRF × pulse width<br>mean power = peak power × duty cycle<br>dose rate = dose per pulse × PRF'),
      P('At a repetition rate of 250 Hz and an RF pulse of 4.5 µs the duty cycle is about 0.11%. A 3 MW peak therefore costs only about 3 kW of mean RF power, which is why a medical linac can run from an ordinary supply and needs modest cooling. The peak power is what sets the accelerating field; the mean power is what the cooling and the supply see.'),
      P('The dose rate is the dose per pulse times the pulse rate. Move the gun pulse before the field has built up, or after the RF pulse has ended, and the usable fraction and the dose per pulse fall; a shift in the gun timing shows as lower output and a broader energy spectrum before it shows as a fault.')]);
    ctx.panel('Why FFF beams have a high dose per pulse', [
      P('The flattening filter absorbs a large share of the photons on the axis (typically half or more). Take it out and the same electron pulse gives a higher dose on the axis, here by the factor 1 ÷ filter transmission, at an unchanged pulse rate: the dose per pulse rises by that factor. Published reports put the gain from removing the filter at a factor of 2 to 4 (Xiao et al. 2015, AAPM Therapy Emerging Technology Assessment Work Group report on flattening filter-free accelerators, J Appl Clin Med Phys 16(3)); the 0.4 here gives 2.5. A high dose per pulse increases ion recombination in the chamber, so the correction for an FFF beam must be measured (see the detectors section).'),
      note('Limits: the field build-up and the capture ramp are simple teaching models (exponential fill; linear capture between half and 95% of the full field). All values are typical. The dose rate is scaled from a reference of 600 MU per minute at a pulse rate of 250 Hz, which is a choice made here, not a measurement.')]);
    update();
  }

  // ====================================================================================================
  // 4. The accelerating waveguide (structures, bunching and capture, beam loading)
  // ====================================================================================================
  function tabWaveguide(ctx) {
    ctx.part('accel-wg-sub', [['struct', 'Structures'], ['bunch', 'Bunching and capture'], ['load', 'Beam loading']]);
    ({ struct: wgStruct, bunch: wgBunch, load: wgLoad }[ctx.st.sub] || wgStruct)(ctx);
  }

  function wgStruct(ctx) {
    const st = ctx.st, ch = chart(ctx);
    const cv = picture(ctx, 'guides', 'Two accelerating structures, one above the other: a travelling-wave guide with a water load and a standing-wave guide with side-coupled cavities', (p, w, H, t) => {
      const lh = p.lh, x0 = 10, x1 = w - 10, foot = 'accelerating cells: field alternates in sign (+ blue, − orange); coupling cells: nearly no field', nl = p.wrap(foot, w - 20).length;
      const hd = { color: C('screen-ink'), weight: '600' }, room = H - lh * (4 + nl) - 34, r = clamp(room / 5.1, 12, 44), more = Math.max(0, room - 5.1 * r) / 3;
      // travelling-wave guide: discs with a field envelope that decays
      let y = lh + more * 0.5; p.text('Travelling wave', x0, y, hd); y += lh; p.text('RF in →', x0, y, { color: C('ss1') }); p.text('→ water load', x1, y, { align: 'right' });
      const nd = clamp(Math.round(w / 27), 10, 26), lw = Math.max(32, p.tw('load') + 8), ax = x0 + 6, len = x1 - ax - lw - 6, dw = len / nd, yc = y + 8 + r, wv = [];
      p.rect(ax, yc - r, len, 2 * r, null, 1, C('screen-dim'), 1.5);
      for (let i = 0; i <= nd; i++) { const x = ax + i * dw; p.line([[x, yc - r], [x, yc - r * 0.35]], C('screen-dim'), 2); p.line([[x, yc + r * 0.35], [x, yc + r]], C('screen-dim'), 2); }
      for (let x = ax; x <= ax + len; x += 3) wv.push([x, yc - 0.7 * r * Math.exp(-st.alpha * (x - ax) / len * 0.9) * Math.cos(TWO_PI * ((x - ax) / dw / 3 - t * 2.2))]);
      p.line(wv, C('ss1'), 2);
      for (let k = 0; k < 6; k++) { const u = (t * 0.5 + k / 6) % 1; p.dot(ax + u * len, yc, 3, eCol(u), 0.45 + 0.55 * (1 - u)); }
      p.rect(x1 - lw, yc - r * 0.7, lw, r * 1.4, C('ss1'), 0.25, C('ss1'), 1.2, 4); p.text('load', x1 - lw / 2, yc + lh * 0.3, { color: C('screen-ink'), align: 'center', halo: false });
      // standing wave: alternate big cells and small coupling cells
      y = yc + r + lh + 6 + more; p.text('Standing wave, π/2 mode', x0, y, hd); y += lh; p.text('RF in → (through the side cell)', x0, y, { color: C('ss1') });
      const nc = w < 420 ? 7 : 9, cw = (x1 - x0) / nc, e = r * 0.42, yb = y + 8 + r + e, osc = Math.sin(TWO_PI * t * 0.55);
      for (let i = 0; i < nc; i++) {
        const x = x0 + i * cw, a = osc * (Math.floor(i / 2) % 2 === 0 ? 1 : -1);
        if (i % 2 === 0) { p.rect(x + 3, yb - r, cw - 6, 2 * r, null, 1, C('screen-dim'), 1.5, 6); p.rect(x + 7, yb - r + 4, cw - 14, 2 * r - 8, a > 0 ? C('ss1') : C('ss2'), Math.abs(a) * 0.55, null, 0, 4); p.dot(x + cw / 2, yb, 2.5, eCol(i / nc), 0.9); }
        else for (const q of [-r - e, r - e * 0.3]) p.rect(x + 7, yb + q, cw - 14, e * 1.3, null, 1, C('screen-dim'), 1.2, 3);
      }
      p.dot(x0 + (t * 0.35 % 1) * nc * cw, yb, 4, C('lamp'), 0.95);
      p.para(foot, x0, yb + r + e + lh + 2, w - 20);
    }, () => 'The travelling wave falls along its guide and what is left goes to the load; the standing wave pulses in place.');
    function update() {
      ctx.save();
      const alpha = st.alpha, tauAt = L => alpha * L;
      const Ltw = A.lengthFor(st.V, st.rtw, st.P, 'tw', 1.26), Lsw = A.lengthFor(st.V, st.rsw, st.P, 'sw');
      if (W3()) W3().guide(st, Lsw);
      // travelling wave with the attenuation set by the user: gain against length
      const gainTW = L => Math.sqrt(2 * st.rtw * st.P / alpha) * (1 - Math.exp(-alpha * L)), gainSW = L => A.swGain(st.rsw, st.P, L), pts1 = [], pts2 = [];
      for (let i = 0; i <= 60; i++) { const L = 1.6 * i / 60; pts1.push([L, gainTW(L)]); pts2.push([L, gainSW(L)]); }
      ch.set({ x: { label: 'length of guide, m', name: 'length', unit: 'm', min: 0, max: 1.6 }, y: { label: 'energy gain with no beam, MV', unit: 'MV', min: 0 },
        series: [{ name: 'Travelling wave (constant impedance)', pts: pts1 }, { name: 'Standing wave', pts: pts2, dash: [6, 4] }], marks: [], label: 'Energy gain against guide length for the two structures' });
      ctx.tiles([['Length for ' + st.V + ' MeV, standing wave', f1(Lsw, 2), 'm'], ['Length for ' + st.V + ' MeV, travelling wave', f1(Ltw, 2), 'm'], ['Standing wave is shorter by', f1(100 * (1 - Lsw / Ltw), 0), '%'],
        ['Power left for the load', f1(100 * Math.exp(-2 * tauAt(Ltw)), 0), '%', 'travelling wave'], ['Typical gradient, travelling wave', f1(st.V / Ltw, 1), 'MV/m'], ['Typical gradient, standing wave', f1(st.V / Lsw, 1), 'MV/m']]);
      ctx.redraw();
    }
    const set = k => v => { st[k] = v; update(); };
    ctx.dock('Guide', [slider('accel-wg-v', 'Target energy gain', st.V, { min: 4, max: 20, step: 0.5, show: v => f1(v) + ' MeV' }, set('V')),
      slider('accel-wg-p', 'RF power into the guide', st.P, { min: 1, max: 7, step: 0.1, show: v => f1(v) + ' MW' }, set('P')),
      slider('accel-wg-rtw', 'Shunt impedance, travelling wave', st.rtw, { min: 30, max: 90, step: 1, show: v => v + ' MΩ/m' }, set('rtw')),
      slider('accel-wg-rsw', 'Shunt impedance, standing wave', st.rsw, { min: 50, max: 140, step: 1, show: v => v + ' MΩ/m' }, set('rsw')),
      slider('accel-wg-al', 'Travelling-wave attenuation', st.alpha, { min: 0.3, max: 2, step: 0.05, show: v => f1(v, 2) + ' Np/m' }, set('alpha'))]);
    ctx.stage([['guides', 'The two guides', cv.el, 'Guides'], ['gain', 'Energy gain', ch.el, 'Gain']], ch);
    ctx.predict(W3() && W3().predLen());
    ctx.about([['The two guides', 'Top: a travelling-wave guide. The wave enters at the left, gives up energy to the beam and to the copper walls as it goes, and what is left is absorbed in a water load. Bottom: a standing-wave guide in the π/2 mode. The accelerating cells (large) are coupled through small side cells that carry almost no field; the whole structure is one resonator and the field pulses in place, alternate accelerating cells having opposite sign.']]);
    ctx.panel('How the electron rides the wave', [
      P('A microwave in a plain tube has a phase velocity faster than light and cannot accelerate anything. Irises (discs with holes) slow the wave until its phase velocity equals the speed of the electron, which is then pushed forward by the longitudinal field of the wave all the way along. Electrons on the forward-pointing part of the wave gain energy; the others gain less or are pushed back.'),
      eq('energy gain per metre = e E &nbsp;(for an electron on the crest; typical gradients are 10 to 15 MeV per metre)<br>dγ/dz = (e E / m c<sup>2</sup>) cos φ<br>V = √(r P L) &nbsp;(standing wave, no beam)<br>V = √(r P L) · √(2/τ) (1 − e<sup>−τ</sup>) &nbsp;(constant-impedance travelling wave, τ = α L)'),
      P('r is the shunt impedance per metre, P the RF power fed in, L the length, α the attenuation per metre. The travelling-wave factor peaks at about 0.90 near τ = 1.26: a longer guide wastes power in the walls and a shorter one throws it into the load.')]);
    ctx.panel('Travelling wave or standing wave', [
      P('In a travelling-wave guide the power enters at one end and is used up as it moves; the remainder (typically a tenth to a third) is dumped in a load. In a standing-wave guide the wave is reflected at both ends and the structure stores energy as a resonator, so nothing is lost in a load; the π/2 mode with side-coupled cells has a high shunt impedance and tolerates small tuning errors. The price is a longer fill time and a circulator to protect the source from the reflection during the fill.'),
      P('For the same RF power a standing-wave guide gives the same energy in a shorter length, which is why compact guides for lower energies are of this type.'),
      note('Limits: shunt impedances and attenuation are typical orders of magnitude, chosen to give 10 to 15 MeV per metre, not the values of any product. No beam is present here (see the beam loading page).')]);
    update();
  }

  // ---- bunching and capture ----
  // the electrons where they cross z: [phase, kinetic energy] of each, or null for one that was lost before it
  A.trackAt = (res, z) => {
    const near = res.o.dz * Math.max(1, Math.floor(res.nz / 240));             // a trace may end up to one saved step short of the exit
    return res.parts.map((q, j) => {
      const Z = q.z, n = Z.length - 1; if (Z[n] < z - 1e-9 && (res.lost[j] || Z[n] < z - near)) return null;
      let i = 0; while (i < n - 1 && Z[i + 1] < z) i++;
      const k = Math.min(n, i + 1), u = k > i ? clamp((z - Z[i]) / (Z[k] - Z[i]), 0, 1) : 0, at = a => a[i] + u * (a[k] - a[i]);
      return [at(q.phi), (at(q.g) - 1) * MEC2];
    });
  };
  function wgBunch(ctx) {
    const st = ctx.st; let res = null, PH = null, there = [];
    const scene = picture(ctx, 'bunch', 'Electrons injected at all phases of a microwave: they slip, bunch and are accelerated', (p, w, H, t) => {
      if (!res) return;
      const o = res.o, L = o.L, Trf = 1 / o.f, lh = p.lh, foot = 'one RF period is ' + nb('0.33', 'ns') + ': the picture is slowed by a factor of about a billion', nl = p.wrap(foot, w - 20).length;
      const x0 = 12, x1 = w - 12, top = lh * 1.5 + 12, bot = H - lh * (nl + 1.4) - 12, yc = (top + bot) / 2, hw = clamp((bot - top) / 2 - 6, 30, 150), am = hw * 0.6, Z = z => x0 + z / L * (x1 - x0);
      // guide wall shaded by phase velocity
      for (let i = 0; i < 60; i++) { const a = 0.12 + 0.55 * (1 - A.betaP(L * (i + 0.5) / 60, o)), bw = (x1 - x0) / 60 + 1; for (const y of [yc - hw - 8, yc + hw]) p.rect(Z(L * i / 60), y, bw, 8, C('screen-dim'), a); }
      for (const y of [yc - hw, yc + hw]) p.line([[x0, y], [x1, y]], C('screen-line'), 1);
      p.line([[x0, yc], [x1, yc]], C('screen-line'), 1, [3, 5]); p.line([[Z(o.Lb), yc - hw - 8], [Z(o.Lb), yc + hw + 8]], C('screen-dim'), 1, [3, 4]);
      p.text('buncher', x0, yc - hw - 14); p.text('uniform guide', x1, yc - hw - 14, { align: 'right' });
      const s = t * 1.4, Em = Math.max(o.Eb, o.E), wv = [];                 // time in RF periods
      for (let i = 0; i <= 240; i++) { const z = L * i / 240, E = (z < o.Lb ? o.Eb : o.E) / Em; wv.push([Z(z), yc - am * E * Math.cos(TWO_PI * s - PH[i])]); }
      p.line(wv, C('ss1'), 2);
      const Tmax = Math.max(res.bestT, 0.01);
      for (let j = 0; j < res.parts.length; j++) {
        const pj = res.parts[j]; if (!pj.t.length) continue; const tj = pj.t, tend = tj[tj.length - 1], lost = res.lost[j];
        const ph0 = res.phi0[j] / TWO_PI;                                  // injection time within the period, in periods
        for (let q = Math.floor(s - ph0 - tend / Trf) - 1; q <= Math.ceil(s - ph0) + 1; q++) {
          const tau = (s - (ph0 + q)) * Trf;
          if (tau < 0 || tau > tend) continue;
          let lo = 0, hi = tj.length - 1; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (tj[mid] <= tau) lo = mid; else hi = mid; }
          const u = (tau - tj[lo]) / Math.max(1e-30, tj[hi] - tj[lo]), z = pj.z[lo] + u * (pj.z[hi] - pj.z[lo]), gam = pj.g[lo] + u * (pj.g[hi] - pj.g[lo]), phi = pj.phi[lo] + u * (pj.phi[hi] - pj.phi[lo]);
          const Ep = (gam - 1) * MEC2 / Tmax, Ez = (z < o.Lb ? o.Eb : o.E) / Em;
          if (lost && Ep < 0.02 && z > 0.5 * L) continue;
          p.dot(Z(z), yc - am * Ez * Math.cos(phi), 2.8, eCol(Ep), lost ? 0.4 : 0.95);
        }
      }
      p.text('+ accelerating', x1, yc - hw + lh, { align: 'right', color: C('ss1') }); p.text('− decelerating', x1, yc + hw - 6, { align: 'right', color: C('ss1') });
      p.text('gun', x0, yc + hw + 8 + lh); p.text('exit', x1, yc + hw + 8 + lh, { align: 'right' }); p.para(foot, w / 2, H - 6, w - 20, { align: 'center', up: true });
    }, () => (res ? f1(100 * res.capturedFrac, 0) + ' per cent of the injected phases are captured and leave with a mean energy of ' + f1(res.meanT, 2) + ' MeV.' : ''));
    // the frame of a small plot: its heading, its axis and the words under it
    const axes = (p, w, H, head, xl) => { const l = 14, b = H - 2 * p.lh, tp = p.lh * 2.4 + 6; p.text(head, l, p.lh, { color: C('screen-ink') }); p.line([[l, b], [w - 12, b]], C('screen-dim'), 1); p.text(xl, w / 2, H - p.lh * 0.6, { align: 'center' }); return { l: l, b: b, t: tp, w: w - 12 - l, h: b - tp }; };
    const ps = picture(ctx, 'phase', 'Phase against energy of the electrons at a chosen position along the guide', (p, w, H) => {
      if (!res) return;
      const q = axes(p, w, H, 'kinetic energy at ' + nb(f1(100 * st.z * res.o.L, 0), 'cm'), 'phase, −180° to +180°');
      there = A.trackAt(res, st.z * res.o.L); let tm = 0; for (const e of there) if (e) tm = Math.max(tm, e[1]); tm = Math.max(tm * 1.1, 0.05);
      p.line([[q.l, q.t], [q.l, q.b]], C('screen-dim'), 1); p.line([[q.l + q.w / 2, q.t], [q.l + q.w / 2, q.b]], C('screen-line'), 1, [3, 4]); p.text('crest', q.l + q.w / 2, q.t - 4, { align: 'center' });
      const wrap = a => { a = a % TWO_PI; if (a > Math.PI) a -= TWO_PI; if (a < -Math.PI) a += TWO_PI; return a; };
      for (let j = 0; j < there.length; j++) { const e = there[j]; if (e) p.dot(q.l + (wrap(e[0]) + Math.PI) / TWO_PI * q.w, q.b - e[1] / tm * q.h, 2.8, res.captured[j] ? C('lamp') : C('ss1'), res.captured[j] ? 0.95 : 0.7); }
      p.text(nb(f1(tm, 1), 'MeV'), q.l, q.t - 4); p.text('0', q.l + 5, q.b - 5, { mono: true });
    }, () => (res ? there.filter(Boolean).length + ' of ' + res.parts.length + ' electrons get as far as ' + f1(100 * st.z * st.L, 0) + ' centimetres along the guide.' : ''));
    const sp = picture(ctx, 'spectrum', 'Energy spectrum of the captured electrons at the exit', (p, w, H) => {
      if (!res) return;
      const sx = A.spectrum(res, 32, res.bestT * 1.05), mx = Math.max(1, ...sx.counts), q = axes(p, w, H, 'number of electrons', 'kinetic energy, 0 to ' + nb(f1(sx.top, 1), 'MeV')), bw = q.w / 32;
      sx.counts.forEach((n, i) => { const hh = n / mx * q.h; p.rect(q.l + i * bw + 1, q.b - hh, bw - 2, hh, eCol(i / 32)); });
      p.text('mean ' + nb(f1(res.meanT, 2), 'MeV') + ', spread ' + f1(100 * res.relSpread, 1) + '%', q.l, q.t - 4, { color: C('screen-ink') });
    }, () => (res ? 'Mean ' + f1(res.meanT, 2) + ' MeV with an energy spread of ' + f1(100 * res.relSpread, 1) + ' per cent.' : ''));
    function run() {
      const o = { T0: st.T0, Eb: st.Eb, E: st.E, bp0: st.bp0, Lb: st.Lb, L: st.L, nPart: 96, keep: 240, dz: 0.0005 };
      res = A.track(o); ctx.save(); if (W3()) W3().bunch(res);
      // wave phase against position for drawing: Phi(z) = k integral dz / beta_p
      const k = TWO_PI * res.o.f / C0, n = 240; PH = []; let s = 0;
      for (let i = 0; i <= n; i++) { if (i) s += k * (res.o.L / n) / A.betaP(res.o.L * (i - 0.5) / n, res.o); PH.push(s); }
      const b0 = A.betaOf(st.T0 * 1e-3);
      ctx.tiles([['Captured', f1(100 * res.capturedFrac, 0), '%', 'of the injected phases'], ['Injection speed', f1(b0, 2), 'c'], ['Mean energy out', f1(res.meanT, 2), 'MeV'],
        ['Energy spread (rms)', f1(100 * res.relSpread, 1), '%'], ['Bunch width (rms phase)', f1(res.phiRms, 0), '°'], ['Mean phase of the bunch', f1(res.meanPhi, 0), '°', 'from the crest'], ['Crest energy e E L', f1(st.Eb * Math.min(st.Lb, st.L) + st.E * Math.max(0, st.L - st.Lb), 1), 'MeV']]);
      ctx.redraw();
    }
    const set = k => v => { st[k] = v; run(); };
    ctx.dock('Gun and buncher', [slider('accel-b-t0', 'Gun voltage (injection energy)', st.T0, { min: 5, max: 100, step: 1, show: v => v + ' keV' }, set('T0')),
      slider('accel-b-bp0', 'Phase velocity at the start', st.bp0, { min: 0.2, max: 1, step: 0.02, show: v => f1(v, 2) + ' c' }, set('bp0')),
      slider('accel-b-lb', 'Buncher length', st.Lb, { min: 0.03, max: 0.3, step: 0.01, show: v => f1(100 * v, 0) + ' cm' }, set('Lb')),
      slider('accel-b-eb', 'Field in the buncher', st.Eb, { min: 4, max: 30, step: 0.5, show: v => f1(v) + ' MV/m' }, set('Eb'))]);
    ctx.dock('Rest of the guide', [slider('accel-b-e', 'Field in the rest of the guide', st.E, { min: 4, max: 25, step: 0.5, show: v => f1(v) + ' MV/m' }, set('E')),
      slider('accel-b-l', 'Total length', st.L, { min: 0.2, max: 1.2, step: 0.05, show: v => f1(v, 2) + ' m' }, set('L')),
      slider('accel-b-z', 'Look at position', st.z, { min: 0, max: 1, step: 0.01, show: v => f1(100 * v * st.L, 0) + ' cm' }, v => { st.z = v; ctx.save(); ctx.redraw(); })]);
    ctx.stage([['bunch', 'Along the guide', scene.el, 'Guide'], ['phase', 'Phase and energy', ps.el, 'Phase'], ['spectrum', 'Energy spectrum', sp.el, 'Spectrum']], null, 'two');
    ctx.about([['Along the guide', 'Slow motion: a wave (blue curve) travels to the right while a continuous stream of electrons, injected at all phases, is pulled along. Dot colour shows energy (blue low, amber high); each dot rides at its own phase on the wave. Phase velocity of the wave is shown as the shading of the guide wall: light is slow. Early cells hold the wave back to the speed of the electrons; the electrons that slip into the right phase are pulled forward and squeezed into a short bunch.'],
      ['Phase and energy', 'Each dot is an electron: phase across, energy up. Captured electrons are amber, the others blue. At the start the dots fill a band of all phases at one low energy; along the guide they gather into a small group near the crest. Electrons that are lost before the chosen position are left out.'],
      ['Energy spectrum', 'Spectrum of the electrons that leave the guide with at least 70% of the best energy. The tail on the low side belongs to electrons that were captured late.']]);
    ctx.panel('Why a buncher', [
      P('A thermionic gun emits a continuous stream, but the accelerating field is positive for only about a third of each microwave period, so a uniform guide would lose most of it. The first cells have a phase velocity that starts near the electron speed and rises to c. Early electrons see a weaker push than late ones, so the late ones catch up: the stream is squeezed into a bunch of a few tens of degrees, just ahead of the crest. After 10 to 20 cm the electrons are near the speed of light and the structure can be uniform.'),
      eq('dγ/dz = (e E/m c<sup>2</sup>) cos φ<br>dφ/dz = (2π/λ) (1/β − 1/β<sub>p</sub>)'),
      note('Limits: one-dimensional, no space charge, no radial motion (a real guide needs focusing coils), a constant field along each section. Capture is counted by energy and not by transverse acceptance, so the percentage is a trend, not a prediction. A smooth buncher profile is assumed.')]);
    run();
  }

  // ---- beam loading and the energy switch ----
  function wgLoad(ctx) {
    const st = ctx.st, ch = chart(ctx), rr = () => st.r * (st.low ? st.lowFrac : 1);
    const cv = picture(ctx, 'loading', 'Energy gain and beam current in the two modes', (p, w, H, t) => {
      const lh = p.lh, V0 = A.swGain(rr(), st.P, st.Lg), top = Math.max(20, V0), x0 = 12, bw = (w - 24) * 0.58, xb = x0 + bw + (w - 24) * 0.05, wb = w - 12 - xb, rowH = (H - 2.6 * lh) / 2, bh = clamp(rowH - 2 * lh, 16, 54);
      [['X-ray mode', st.Ix], ['Electron mode', st.Ie]].forEach((q, i) => {
        const V = A.loaded(rr(), st.Lg, st.P, q[1] / 1000), y = i * rowH + (rowH - bh - lh) / 2 + lh + 4;
        p.text(q[0] + ': ' + nb(f1(V, 1), 'MeV') + ' (' + nb(q[1], 'mA') + ')', x0, y - 7, { color: C('screen-ink') });
        p.rect(x0, y, bw, bh, C('screen-2'), 1, C('screen-line'), 1, 4); p.rect(x0, y, bw * V / top, bh, eCol(V / top), 1, null, 0, 4);
        p.line([[x0 + bw * V0 / top, y - 3], [x0 + bw * V0 / top, y + bh + 3]], C('screen-ink'), 1.5, [3, 3]);
        const nd = Math.max(1, Math.round(q[1] / 12)); for (let k = 0; k < nd; k++) p.dot(xb + ((t * 120 + k * 35) % wb), y + bh / 2 + ((k * 7) % 11 - 5) / 11 * bh * 0.8, 2.4, C('lamp'), 0.9);
      });
      const y = H - 1.6 * lh; for (const v of [0, 0.5, 1]) p.text(v === 1 ? nb(f1(v * top, 0), 'MeV') : f1(v * top, 0), x0 + v * bw, y, { align: v ? 'center' : 'left', mono: v !== 1 });
      p.text(p.tw('dashed: with no beam') + p.tw('beam current') + 40 > w ? 'dashed: no beam' : 'dashed: with no beam', x0, y + lh); p.text('beam current', w - 12, y + lh, { align: 'right' });
    }, () => 'X-ray mode at ' + st.Ix + ' mA gives ' + f1(A.loaded(rr(), st.Lg, st.P, st.Ix / 1000), 1) + ' MeV; electron mode at ' + st.Ie + ' mA gives ' + f1(A.loaded(rr(), st.Lg, st.P, st.Ie / 1000), 1) + ' MeV.');
    function update() {
      ctx.save();
      const pts = [], pts2 = [];
      for (let i = 0; i <= 60; i++) { const I = 0.4 * i / 60; pts.push([I * 1000, A.loaded(rr(), st.Lg, st.P, I)]); pts2.push([I * 1000, A.loaded(st.r, st.Lg, st.P * 0.5, I)]); }
      const Vx = A.loaded(rr(), st.Lg, st.P, st.Ix / 1000), V0 = A.swGain(rr(), st.P, st.Lg), Ve = A.loaded(rr(), st.Lg, st.P, st.Ie / 1000);
      ch.set({ x: { label: 'beam current in the guide, mA', name: 'current', unit: 'mA', min: 0, max: 400 }, y: { label: 'energy of the beam leaving the guide, MeV', unit: 'MeV', min: 0 },
        series: [{ name: 'Load line at full RF power', pts: pts }, { name: 'Load line at half RF power', pts: pts2, dash: [5, 4] }], marks: [{ x: st.Ie, label: 'electron mode' }, { x: st.Ix, label: 'X-ray mode' }], label: 'Output energy against beam current' });
      ctx.tiles([['X-ray mode, ' + st.Ix + ' mA', f1(Vx, 2), 'MeV'], ['Unloaded energy', f1(V0, 2), 'MeV'], ['Loss from loading, X-ray', f1(100 * (1 - Vx / V0), 1), '%'], ['Electron mode, ' + st.Ie + ' mA', f1(Ve, 2), 'MeV'], ['Beam power, X-ray mode', f1(Vx * st.Ix / 1000, 2), 'MW'], ['RF power into the walls', f1(st.P - Vx * st.Ix / 1000, 2), 'MW']]);
      ctx.redraw();
    }
    const set = k => v => { st[k] = v; update(); };
    ctx.dock('Guide', [slider('accel-l-p', 'RF power into the guide', st.P, { min: 1, max: 7, step: 0.1, show: v => f1(v) + ' MW' }, set('P')),
      slider('accel-l-r', 'Shunt impedance', st.r, { min: 50, max: 140, step: 1, show: v => v + ' MΩ/m' }, set('r')),
      slider('accel-l-len', 'Guide length', st.Lg, { min: 0.2, max: 1.5, step: 0.05, show: v => f1(v, 2) + ' m' }, set('Lg')),
      segf('accel-l-sw', 'Energy switch', [['high', 'High energy'], ['low', 'Low energy']], st.low ? 'low' : 'high', v => { st.low = v === 'low'; update(); }),
      slider('accel-l-lf', 'Low-energy setting: fraction of the guide in use', st.lowFrac, { min: 0.3, max: 0.9, step: 0.05, show: v => f1(100 * v, 0) + '%' }, set('lowFrac'))]);
    ctx.dock('Beam current', [slider('accel-l-ix', 'Beam current, X-ray mode', st.Ix, { min: 20, max: 400, step: 5, show: v => v + ' mA' }, set('Ix')),
      slider('accel-l-ie', 'Beam current, electron mode', st.Ie, { min: 1, max: 100, step: 1, show: v => v + ' mA' }, set('Ie'))]);
    ctx.stage([['loading', 'The two modes', cv.el, 'Modes'], ['line', 'Load line', ch.el, 'Load']], ch);
    ctx.about([['The two modes', 'The beam current takes power from the field: more current, lower energy.']]);
    ctx.panel('The load line', [
      P('Every electron that is accelerated carries energy out of the field. If the RF power is fixed, the field falls as the beam current rises. Balancing the power gives the load line:'),
      eq('P = V<sup>2</sup>/(r L) + I V<br>V = (r L / 2) [ √(I<sup>2</sup> + 4P/(r L)) − I ]'),
      P('(Power in = power lost in the walls + power given to the beam; r L in MΩ, I in A, P in MW, V in MV.) With the X-ray current of about 100 to 200 mA the energy falls by a tenth or more below its no-beam value; with the small current used for electron beams it hardly changes. This is why the energy of a linac can be set with the RF power and the gun current together, and why a changed gun current moves the energy and the profile as well as the dose rate.'),
      P('Beam loading also depends on the coupling and the pulse time structure; this is the steady-state limit.')]);
    ctx.panel('X-ray and electron modes', [
      P('In X-ray mode the electrons strike a thin target and only a small fraction of their energy becomes useful photons, so the current is high (of the order of 100 mA in the pulse). In electron mode the target is out of the way and the foils scatter the beam, so far less current is used, the loading is small and the energy is higher for the same RF power.')]);
    ctx.panel('The energy switch', [
      P('A linac with two X-ray energies has a mechanism that changes the field pattern: in a standing-wave guide a cavity near the middle is detuned, so the cells after it carry less field. In the model the low-energy setting uses only part of the guide. After any change of energy the bending magnet current must change with it, or the beam will not reach the target.'),
      note('Limits: teaching model of power balance only. The detuned fraction and the currents are typical values and are not the settings of any product. Electron mode here shows the loading only; the real mode also adds the foils (see Target and foils).')]);
    update();
  }

  // ====================================================================================================
  // 5. RF sources (magnetron, klystron) and automatic frequency control
  // ====================================================================================================
  function tabRF(ctx) {
    const st = ctx.st, c1 = chart(ctx), c2 = chart(ctx), F0 = 2998e6; let x = [], a = [];
    const mag = picture(ctx, 'magnetron', 'A magnetron in cross-section with rotating charge spokes', (p, w, H, t) => {
      const lh = p.lh, R = Math.max(30, Math.min(w / 2 - p.tw('RF out') - 12, (H - 3.4 * lh) / 2 - 4)), k = R / 118, cx = w / 2, cy = lh * 1.4 + R, ns = 8, ang = t * 0.9;
      p.ring(cx, cy, R, C('screen-dim'), 2, C('screen-2'));
      for (let i = 0; i < ns; i++) {
        const q = TWO_PI * i / ns, ph = Math.sin(TWO_PI * t * 0.7) * (i % 2 ? 1 : -1);
        p.turned(cx + Math.cos(q) * 90 * k, cy + Math.sin(q) * 90 * k, q, () => p.rect(-22 * k, -9 * k, 44 * k, 18 * k, ph > 0 ? C('ss1') : C('ss2'), 0.15 + 0.45 * Math.abs(ph), C('screen-dim'), 1, 3));
      }
      p.ring(cx, cy, 66 * k, C('screen-dim'), 1.5, C('screen')); p.ring(cx, cy, 20 * k, C('lamp'), 1.5, C('screen-line'));
      for (let n = 0; n < 4; n++) for (let j = 0; j < 9; j++) { const r = 24 + j * 4.6, q = ang + n * Math.PI / 2 - (r - 24) * 0.035 + (j % 2) * 0.03; p.dot(cx + r * k * Math.cos(q), cy + r * k * Math.sin(q), Math.max(1.6, 2 * k), C('lamp'), 0.9); }
      p.line([[cx + R, cy], [Math.min(w - 6, cx + R + 32), cy]], C('ss3'), 3); p.text('RF out', w - cx - R - 38 > p.tw('RF out') ? cx + R + 32 : w - 6 - p.tw('RF out'), cy - 8, { color: C('ss3') });
      p.text('cathode', cx, cy + lh * 0.3, { color: C('screen-ink'), align: 'center' }); p.text('anode cavities (8)', cx, lh, { color: C('screen-ink'), align: 'center' });
      p.text(p.tw('four spokes, in step with the cavity fields') > w - 8 ? 'four spokes, in step' : 'four spokes, in step with the cavity fields', cx, H - 6 - lh, { align: 'center' }); p.text('B out of the page', cx, H - 6, { align: 'center' });
    }, () => 'Four spokes of electrons turn in step with the fields of the eight cavities.');
    const kly = picture(ctx, 'klystron', 'A klystron: a velocity-modulated beam drifting and forming bunches', (p, w, H, t) => {
      const lh = p.lh, k = (w - 12) / 360, X = q => 6 + (q - 6) * k, xi = X(95), xo = X(262), xe = X(332), yb = (H + lh * 0.4) / 2, u = clamp(H / 300, 0.6, 1.3), v0 = (xo - xi) / 1.6, s = t * 0.5, hc = 36 * u, up = yb - hc - lh * 1.6;
      p.rect(X(10), yb - 28 * u, 40 * k, 56 * u, C('screen-2'), 1, C('screen-dim'), 1.2, 4); p.text('gun', X(30), yb + lh * 0.3, { color: C('screen-ink'), align: 'center', halo: false });
      for (const y of [-12 * u, 12 * u]) p.line([[X(50), yb + y], [xe, yb + y]], C('screen-dim'), 1.5);
      p.rect(xi - 14, yb - hc, 28, 2 * hc, C('ss1'), 0.18, C('ss1'), 1.2, 4); p.text('input cavity', xi, yb - hc - 7, { color: C('ss1'), align: 'center' });
      p.rect(xo - 14, yb - hc, 28, 2 * hc, C('ss3'), 0.1 + 0.4 * clamp(st.drive * 10 * Math.sin(Math.PI * clamp(2 * Math.PI * 1.6 * st.drive / 1.1, 0, 1)), 0, 1), C('ss3'), 1.2, 4); p.text('output cavity', xo, yb - hc - 7, { color: C('ss3'), align: 'center' });
      p.rect(xe, yb - 22 * u, 20 * k, 44 * u, C('screen-line'), 1, C('screen-dim'), 1.2, 3); p.text('collector', w - 6, yb + hc + lh, { align: 'right' });
      p.text('drift tube', (xi + xo) / 2, yb + hc + lh, { align: 'center' });
      p.line([[xi - 34, up], [xi, up], [xi, yb - hc - lh - 3]], C('ss1'), 2); p.text('RF in', xi - 38, up + lh * 0.3, { color: C('ss1'), align: 'right' });
      p.line([[xo, yb - hc - lh - 3], [xo, up], [xo + 34, up]], C('ss3'), 3); p.text('RF out', xo + 38, up + lh * 0.3, { color: C('ss3') });
      for (let n = Math.floor((s - 4) * 24); n <= Math.ceil((s + 1.1) * 24); n++) {
        const s0 = n / 24, d = s - s0, px = d < 0 ? xi + v0 * d : xi + v0 * (1 + st.drive * Math.sin(TWO_PI * s0)) * d;
        if (px > X(50) && px <= xe + 14 * k) p.dot(px, yb + ((n * 7) % 9 - 4) * u, 2.2, C('lamp'), 0.9);
      }
      p.text('ballistic bunching, no space charge', w / 2, H - 6, { align: 'center' });
    }, () => 'At ' + f1(100 * st.drive, 1) + ' per cent speed modulation the bunching at the output cavity is ' + (x.length ? x[1][1] : 'weak') + '.');
    const show = () => ctx.tiles(a.concat(x));
    function runAfc() {
      const o = { f0: F0, pull: st.pull * 1e3, step: st.hot, tstep: 20, tw: st.tw, tmax: 200, dt: 0.5, Q: st.Q, afc: st.afc, kp: 0.5, ki: st.ki, range: 2e6 };
      ctx.save(); const sim = A.afcSim(o), off = A.afcSim(Object.assign({}, o, { afc: false }));
      const end = sim[sim.length - 1], minP = Math.min(...sim.map(s => s.power)), worst = off.reduce((m, s) => Math.max(m, Math.abs(s.df)), 0);
      a = [['Lowest field power', f1(100 * minP, 0), '%', 'of tuned'], ['Guide resonance shift', f1((end.fres - F0) / 1e3, 0), 'kHz'], ['Resonance width (f / Q)', f1(F0 / st.Q / 1e3, 0), 'kHz'], ['Final detuning', f1(end.df / 1e3, 1), 'kHz'], ['Without AFC: worst detuning', f1(worst / 1e3, 0), 'kHz']];
      const ax = { label: 'time, s', name: 'time', unit: 's', min: 0, max: 200 };
      c1.set({ x: ax, y: { label: 'frequency minus 2998 MHz, kHz', unit: 'kHz' }, series: [{ name: 'Guide resonance', pts: sim.map(s => [s.t, (s.fres - F0) / 1e3]) }, { name: 'Source frequency', pts: sim.map(s => [s.t, (s.fsrc - F0) / 1e3]), dash: [5, 4] }],
        marks: [{ x: 20, label: 'warming starts' }], label: 'Guide resonance and source frequency against time' });
      c2.set({ x: ax, y: { label: 'field power, % of tuned', unit: '%', min: 0, max: 100 }, series: [{ name: 'Power in the guide', pts: sim.map(s => [s.t, 100 * s.power]), fill: true }], label: 'Field power against time' });
      show();
    }
    function updX() {
      const X = st.drive * 2 * Math.PI * 1.6;
      x = [['Bunching parameter X = M ω L / v', f1(X, 2)], ['Bunching at the output cavity', X < 0.3 ? 'weak' : X < 0.9 ? 'building' : X < 1.3 ? 'strong' : 'over-bunched'], ['Output cavity drive', f1(100 * clamp(X / 1.1, 0, 1), 0), '%', 'of the best']];
    }
    const set = k => v => { st[k] = v; runAfc(); };
    ctx.dock('Frequency control', [segf('accel-rf-afc', 'Automatic frequency control', [['on', 'On'], ['off', 'Off']], st.afc ? 'on' : 'off', v => { st.afc = v === 'on'; runAfc(); }),
      slider('accel-rf-hot', 'Guide warms by', st.hot, { min: 0, max: 10, step: 0.5, show: v => f1(v) + ' °C' }, set('hot')),
      slider('accel-rf-tw', 'Warm-up time constant', st.tw, { min: 10, max: 120, step: 5, show: v => v + ' s' }, set('tw')),
      slider('accel-rf-q', 'Loaded Q of the guide', st.Q, { min: 2000, max: 12000, step: 250, show: v => v }, set('Q')),
      slider('accel-rf-pull', 'Source starts off tune by', st.pull, { min: -300, max: 300, step: 10, show: v => v + ' kHz' }, set('pull')),
      slider('accel-rf-ki', 'AFC loop gain', st.ki, { min: 0.02, max: 0.5, step: 0.01, show: v => f1(v, 2) + ' per s' }, set('ki'))]);
    ctx.dock('Klystron', [slider('accel-rf-drive', 'Input drive (speed modulation depth)', st.drive, { min: 0, max: 0.2, step: 0.005, show: v => f1(100 * v, 1) + '%' }, v => { st.drive = v; ctx.save(); updX(); show(); ctx.redraw(); })]);
    ctx.stage([['magnetron', 'Magnetron', mag.el], ['klystron', 'Klystron', kly.el], ['afc', 'Frequency', c1.el, 'Tuning'], ['power', 'Field power', c2.el, 'Power']], c1);
    ctx.about([['Magnetron', 'Electrons leave the central cathode, are bent by the magnetic field (out of the page) and form rotating spokes that excite the ring of cavities in the anode block. It is a self-excited oscillator: the cavities set the frequency and the spokes keep it running.'],
      ['Klystron', 'An RF signal (from a small, stable oscillator) modulates the speed of a continuous beam in the input cavity; in the drift tube the faster electrons catch the slower ones and form bunches; the bunches give up their energy to the output cavity.']]);
    ctx.panel('Magnetron or klystron', [UI().table({ id: 'accel-rf-table', caption: 'Magnetron and klystron compared', stack: true, columns: [{ label: 'Property', rowHeader: true }, { label: 'Magnetron', wide: true }, { label: 'Klystron', wide: true }], rows: [
      ['What it is', 'A self-excited oscillator: it makes its own RF.', 'An amplifier: it boosts a small RF input by 40 to 50 dB (typical).'],
      ['Frequency is set by', 'The cavities in the anode block, pulled a little by the load and the temperature. A tuner (plunger) adjusts it, which is why it needs automatic frequency control.', 'The low-power driver, so it is fixed and stable. The cavities only have to be tuned once.'],
      ['Typical peak power', 'About 2 to 3 MW (lower and medium energies).', 'About 5 to 7.5 MW and more (medium and high energies).'],
      ['Size and weight', 'Small and light: it can sit in the gantry.', 'Long, heavy, with a focusing coil and an oil tank: usually in the stand or the gantry base, with a longer waveguide.'],
      ['Cost and life', 'Cheaper; life measured in a year or two of clinical use (typical).', 'Dearer; longer life (typical).'],
      ['In clinical terms', 'Frequency drift gives energy and dose rate drift unless AFC works. Arcing and a short life are the usual faults.', 'Stable output and well suited to high energy; needs a driver, a high-voltage modulator and careful cooling.']] }),
      note('Values are typical orders of magnitude and are not the specification of any product.')], true);
    ctx.panel('Automatic frequency control (AFC)', [
      P('A copper guide that warms by a few degrees grows by a few parts in 10<sup>5</sup> and its resonant frequency falls with it. A guide with a loaded quality factor Q accepts only a band of width f/Q around its resonance, so a small drift moves the magnetron outside the band: the field falls, the energy and the dose rate drop, and the reflected power rises. A discriminator compares the frequency of the source with the guide and a motor moves the magnetron tuner until the two agree.'),
      eq('f<sub>res</sub> = f<sub>0</sub> (1 − α<sub>Cu</sub> ΔT) &nbsp; with α<sub>Cu</sub> ≈ 16.5 × 10<sup>−6</sup> per kelvin (about −50 kHz per degree at 2998 MHz)<br>field power ∝ 1 / [ 1 + (2 Q Δf / f<sub>0</sub>)<sup>2</sup> ]'),
      P('With the control off the field power falls as the guide warms and the dose rate and energy follow it; with it on the tuner follows the guide, and the loop gain sets how fast. A change of dose rate or a cold start is the usual cause in practice.'),
      note('Limits: a first-order model of heating and a simple integral controller; a real discriminator and motor have dead zones and limited speed. The warm-up time constant and the quality factor are typical.')]);
    updX(); runAfc();
  }

  // ====================================================================================================
  // 6. Beam transport (bending magnets, the 270 degree achromat, steering)
  // ====================================================================================================
  function tabBend(ctx) {
    const st = ctx.st, ch = chart(ctx); let geo = null;
    const cv = picture(ctx, 'bend', 'Electron paths through the bending magnet system, for three momenta', (p, w, H, t) => {
      if (!geo) return;
      const lh = p.lh; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (const ry of geo.rays.concat([{ tr: geo.ideal }])) for (const q of ry.tr.path) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
      const px = 34, top = lh * 2.6, bot = lh * 2.4, sc = Math.min((w - 2 * px) / Math.max(1e-6, x1 - x0), (H - top - bot) / Math.max(1e-6, y1 - y0));
      const ox = (w - sc * (x1 - x0)) / 2 - sc * x0, oy = top + (H - top - bot + sc * (y1 - y0)) / 2 + sc * y0, X = q => [ox + sc * q[0], oy - sc * q[1]];
      // field regions: wide translucent strokes along the central path of the magnets
      let idx = 0;
      geo.els.forEach(e => { const n = e.d !== undefined ? 1 : Math.max(2, Math.ceil(Math.abs(e.b) / 4)), seg = geo.ideal.path.slice(idx, idx + n + 1); idx += n; if (e.d === undefined) p.line(seg.map(X), C('screen-dim'), Math.max(8, sc * geo.r * 0.9), null, 0.22); });
      p.line(geo.ideal.path.map(X), C('screen-dim'), 1, [4, 4]);
      for (const ry of geo.rays) {
        const path = ry.stopped ? ry.tr.path.slice(0, ry.tr.marks[2].i + 1) : ry.tr.path, L = path.length;
        p.line(path.map(X), C(ry.col), 2);
        if (!ry.stopped) for (let k = 0; k < 3; k++) { const u = ((t * 0.25 + k / 3) % 1) * (L - 1), i = Math.floor(u), f = u - i, a = path[i], b = path[Math.min(L - 1, i + 1)], q = X([a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1])]); p.dot(q[0], q[1], 3.5, C(ry.col)); }
        else { const q = X(path[L - 1]); for (const s of [1, -1]) p.line([[q[0] - 5, q[1] - 5 * s], [q[0] + 5, q[1] + 5 * s]], C('screen-bad'), 2); }
      }
      // slit jaws at the middle of the 180 degree magnet
      if (st.kind === 'b270') {
        const m = geo.rays[1].tr.nom[2], q = X([m.x, m.y]), nx = -Math.sin(m.h), ny = Math.cos(m.h);
        for (const s of [geo.wslit, -geo.wslit]) { const a = X([m.x + s * nx, m.y + s * ny]); p.line([a, [a[0] + (a[0] - q[0]) * 3, a[1] + (a[1] - q[1]) * 3]], C('screen-ink'), 3); }
        p.text('energy slit', q[0] + 8, q[1] - 12, { color: C('screen-ink') });
      }
      const s0 = X([0, 0]), e = X([geo.ideal.x, geo.ideal.y]); const gy = s0[1] + (st.kind === 'b270' ? sc * geo.r * 0.45 + lh : -sc * geo.r * 0.45 - 6), gx = Math.max(4, s0[0] - 4); p.text('from the guide', gx, gy);
      const tx = e[0] + 9, ty = e[1] + lh * 0.3, hit = Math.abs(ty - gy) < lh && tx < gx + p.tw('from the guide') + 4 && gx < tx + p.tw('target') + 4;   // a small picture: the two words do not share a line
      p.dot(e[0], e[1], 5, C('lamp')); p.text('target', tx, hit ? gy + (ty < gy ? -lh : lh) : ty, { color: C('lamp') });
      const pc = nb('±' + f1(st.spread), '%'); p.key([[C('ss1'), 'momentum ' + pc.replace('±', '−')], [C('lamp'), 'nominal'], [C('ss2'), pc.replace('±', '+')]], 10, lh, w - 20);
      p.text('radius ' + nb(f1(100 * geo.r, 1), 'cm'), 10, H - 8); p.line([[w - 12 - sc * 0.05, H - 10], [w - 12, H - 10]], C('screen-ink'), 2); p.text(nb('5', 'cm'), w - 12, H - 16, { align: 'right' });
    }, () => (geo ? 'The central ray bends with a radius of ' + f1(100 * geo.r, 1) + ' centimetres. ' + (geo.rays.some(q => q.stopped) ? 'The slit stops some of the rays.' : 'All three rays reach the target.') : ''));
    const tbl = UI().table({ id: 'accel-bend-table', caption: 'Position and angle at the target for the three systems', dense: true, columns: [{ label: 'System', rowHeader: true }, { label: 'x, momentum high', unit: 'mm', num: true }, { label: 'x, momentum low', unit: 'mm', num: true }, { label: 'angle, momentum high', unit: 'mrad', num: true }, { label: 'angle, momentum low', unit: 'mrad', num: true }], rows: [] });
    function calc() {
      ctx.save(); const r = A.bendRadius(st.T, st.B), sp = st.spread / 100, d = st.drift / 100, x0 = st.x0 / 1000, th0 = st.th0 / 1000;
      const els = A.elements(st.kind, r, d), rays = [[-sp, 'ss1'], [0, 'lamp'], [sp, 'ss2']].map(a => ({ delta: a[0], col: a[1], tr: A.trace(els, r, a[0], x0, th0) }));
      const ideal = A.trace(els, r, 0, 0, 0);
      // slit at the middle of the 180 degree magnet (after the 3rd element)
      const slitIdx = 2, wslit = st.slit / 1000; let Dm = 0;
      if (st.kind === 'b270') {
        Dm = A.midDispersion(r);
        for (const ry of rays) { const m = ry.tr.marks[slitIdx], nm = ry.tr.nom[slitIdx], nx = -Math.sin(nm.h), ny = Math.cos(nm.h); const off = (m.x - nm.x) * nx + (m.y - nm.y) * ny; ry.stopped = Math.abs(off) > wslit; }
      }
      geo = { r: r, rays: rays, ideal: ideal, wslit: wslit, els: els };
      const e0 = A.exitError(st.kind, r, 0, x0, th0, d);
      // exit error against momentum for the systems
      tbl.setRows([['b90', '90° magnet'], ['b270', '270° achromat'], ['b270s', '270° in one magnet']].map(k => {
        const a = A.exitError(k[0], r, sp, 0, 0, d), b = A.exitError(k[0], r, -sp, 0, 0, d);
        return [k[1], f1(1000 * a.dx, 2), f1(1000 * b.dx, 2), f1(1000 * a.dth, 1), f1(1000 * b.dth, 1)];
      }));
      // steering error on the profile
      const sp0 = A.steerProfile({ sigma: 0.2, zf: 10, sad: 100, thE: 14 * DEG, pos: 0, ang: 0 }), spE = A.steerProfile({ sigma: 0.2, zf: 10, sad: 100, thE: 14 * DEG, pos: 100 * e0.dx, ang: e0.dth });
      ch.set({ x: { label: 'distance from the axis at 100 cm, cm', name: 'position', unit: 'cm' }, y: { label: 'relative dose, flattened beam', unit: '', min: 0.5, max: 1.15 },
        series: [{ name: 'Beam centred', pts: sp0.x.map((x, i) => [x, sp0.y[i]]) }, { name: 'With the steering error', pts: spE.x.map((x, i) => [x, spE.y[i]]), dash: [6, 4] }], label: 'Profile with and without a steering error' });
      ctx.tiles([['Radius of curvature', f1(100 * r, 2), 'cm'], ['Momentum p c', f1(A.pcOf(st.T), 2), 'MeV'], ['Slit passes momentum within', st.kind === 'b270' ? f1(100 * wslit / Math.abs(Dm), 1) : '–', st.kind === 'b270' ? '%' : '', st.kind === 'b270' ? '' : 'no slit in this system'],
        ['Beam at the target: offset', f1(1000 * e0.dx, 2), 'mm'], ['Beam at the target: angle', f1(1000 * e0.dth, 1), 'mrad'], ['Asymmetry from this error', f1(100 * spE.asym, 1), '%']]);
      ctx.redraw();
    }
    const set = k => v => { st[k] = v; calc(); };
    ctx.dock('Magnet', [segf('accel-bend-kind', 'System', [['b90', '90° magnet'], ['b270', '270° achromat'], ['b270s', '270° single magnet']], st.kind, v => { st.kind = v; ctx.save(); calc(); }),
      slider('accel-bend-t', 'Electron energy at the magnet', st.T, { min: 4, max: 20, step: 0.5, show: v => f1(v) + ' MeV' }, set('T')),
      slider('accel-bend-b', 'Magnet field', st.B, { min: 0.1, max: 1.5, step: 0.05, show: v => f1(v, 2) + ' T' }, set('B')),
      slider('accel-bend-sp', 'Energy spread shown', st.spread, { min: 0.5, max: 8, step: 0.5, show: v => '±' + f1(v) + '%' }, set('spread')),
      slider('accel-bend-slit', 'Slit half-width (270° system)', st.slit, { min: 1, max: 20, step: 0.5, show: v => f1(v) + ' mm' }, set('slit')),
      slider('accel-bend-d', 'Drift to the target', st.drift, { min: 0, max: 30, step: 1, show: v => v + ' cm' }, set('drift'))]);
    ctx.dock('Steering error', [slider('accel-bend-x0', 'Steering error: beam offset on entry', st.x0, { min: -3, max: 3, step: 0.1, show: v => f1(v) + ' mm' }, set('x0')),
      slider('accel-bend-th0', 'Steering error: beam angle on entry', st.th0, { min: -20, max: 20, step: 0.5, show: v => f1(v) + ' mrad' }, set('th0'))]);
    ctx.stage([['bend', 'Through the magnet', cv.el, 'Magnet'], ['profile', 'Beam profile', ch.el, 'Profile']], ch);
    ctx.about([['Through the magnet', 'Three momenta leave the guide together: low (blue), nominal (amber) and high (orange); the dashed grey line is the central ray with no steering error. In the 90° magnet the rays leave at different angles and positions. In the 270° system (45° + 180° + 45° with drifts of one radius between them) the spread is largest at the slit in the middle and is cancelled again by the end: all three rays meet at the exit at nearly the same point and angle. The magnet drawn is a sector with fixed field; the field regions are shaded.']]);
    ctx.panel('Where the electrons end up', [tbl, note('Positions are across the central ray at the end of the drift; angles are relative to the central ray. High and low are the two ends of the energy spread shown. Residual at the achromat is second order: it grows as the square of the momentum offset.')]);
    ctx.panel('Bending, and why 270°', [
      eq('r = p / (e B) &nbsp; or &nbsp; r [m] = p c [MeV] / (299.8 B [T])<br>p c = √( T<sup>2</sup> + 2 T m c<sup>2</sup> )'),
      P('A 6 MeV electron has p c = 6.49 MeV, so in 1 T its radius is 2.2 cm; real magnets use a few tenths of a tesla and a radius of a few centimetres. A 90° magnet bends higher momenta less, so a beam with an energy spread leaves as a fan and the spot on the target moves with the energy.'),
      P('The 270° system is built so that its dispersion is zero at the exit: the dispersion (displacement per unit fractional momentum) is 1.7 ρ at the middle, where the slit sits and passes only a band ±w / D, and returns to zero. The model is the simplest first-order achromat: 45°, a drift of ρ, 180°, a drift of ρ, 45°. Real machines also use edge focusing or quadrupoles.')]);
    ctx.panel('Steering, focusing and the profile', [
      P('Steering coils shift and tilt the beam before the magnet; the system maps this to an offset and tilt at the target. The flattening filter is centred and shaped to cancel the forward peak, so a moved spot is cut more on one side and the profile tilts. The chart is an illustrative model (a Gaussian forward peak of 0.2 rad width, filter 10 cm from the target): it shows the size of the effect, about a percent or two per millimetre, not the response of a machine.'),
      P('Machine QA checks the symmetry for this reason: see <a href="#qa">Machine QA</a>. The monitor chamber (see Monitoring) feeds back to the steering coils to null the error.'),
      note('Limits: the magnets are ideal sectors with sharp edges and no focusing out of the plane; the beam is a single ray. Energy spread and the positions are for ray tracing, not a beam envelope.')]);
    calc();
  }

  // ====================================================================================================
  // 7. Target, bremsstrahlung and the electron foils
  // ====================================================================================================
  // each beam keeps its colour and dash, whichever of them have been run
  const BREM_BEAMS = [['mv6', '6 MV', '--s1', null], ['mv10', '10 MV', '--s4', [6, 4]], ['mv15', '15 MV', '--s3', [2, 3]], ['mv18', '18 MV', '--s2', [8, 3, 2, 3]]];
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

  function tabTarget(ctx) {
    ctx.part('accel-t-sub', [['brem', 'X-ray target'], ['foils', 'Electron foils']]);
    if (ctx.st.sub === 'foils') targetFoils(ctx); else targetBrem(ctx);
  }

  function targetBrem(ctx) {
    const st = ctx.st, ch = chart(ctx), E0 = { mv6: 6.6, mv10: 10.5, mv15: 14, mv18: 19 }, nameOf = b => BREM_BEAMS.find(q => q[0] === b)[1];
    let job = null, raf = 0, heat = [], last = '';
    const cv = picture(ctx, 'target', 'A pulse of electrons on the target and the forward-peaked photon cone', (p, w, H, t) => {
      const lh = p.lh, E = st.E, a = clamp(MEC2 / (E + MEC2) * 5.5, 0.08, 0.6), ex = Math.max(p.tw('electrons') + 16, w * 0.17), len = w - ex - 8, words = 'characteristic angle ' + f1(MEC2 / (E + MEC2) / DEG, 1) + '° at ' + nb(E, 'MeV') + ' (cone drawn wider than it is)', top = lh * (p.wrap(words, w - 20).length + 0.8), yc = (top + H) / 2, k = Math.min(0.6, ((H - top) / 2 - 8) / (len * Math.tan(0.6)));
      const y = f => len * k * Math.tan(f);
      const cone = f => [[ex, yc], [ex + len, yc - y(f)], [ex + len, yc + y(f)]];
      p.area(cone(a), C('lamp'), 0.22); p.line([[ex + len, yc - y(a)], [ex, yc], [ex + len, yc + y(a)]], C('lamp'), 1.4);
      p.rect(ex - 4, yc - 30, 8, 60, C('screen-dim')); p.text('target', ex, yc + 34 + lh, { align: 'center' });
      for (let i = 0; i < 6; i++) p.dot(8 + ((t * 60 + i * (ex - 14) / 6) % (ex - 14)), yc, 3, C('ss1'));
      p.text('electrons', 8, yc - 14, { color: C('ss1') }); p.text('photons', w - 12, yc + lh * 0.3, { align: 'right', color: C('lamp') });
      p.para(words, 10, lh, w - 20, { color: C('screen-ink') });
    }, () => 'The photon cone narrows as the energy rises: characteristic angle ' + f1(MEC2 / (st.E + MEC2) / DEG, 1) + ' degrees at ' + st.E + ' MeV.');
    const ran = () => BREM_BEAMS.filter(b => BREM.runs[b[0]]);
    const edge = b => { const r = BREM.runs[b], q = r.pts.find(s => s.ang > 6.5) || r.pts[r.pts.length - 1]; return { ang: f1(q.ang, 1), v: f1(q.v, 2) + ' ± ' + f1(q.unc, 2) }; };
    function show() {
      ch.set({ x: { label: 'angle from the axis, degrees', name: 'angle', unit: '°', min: 0 }, y: { label: 'photon energy fluence, relative to the axis', unit: '', min: 0, max: 1.1 },
        legendAlways: ran().length > 0, series: ran().map(b => ({ name: b[1] + ' (' + E0[b[0]] + ' MeV on the target)', color: b[2], dash: b[3], pts: [[0, 1]].concat(BREM.runs[b[0]].pts.map(q => [q.ang, q.v])) })), marks: [], empty: 'Run an energy to see its angular distribution.', label: 'Photon fluence against angle for the target without a filter' });
      const list = ran().map(b => { const e = edge(b[0]); return [b[1] + ': at ' + e.ang + '°', e.v, '', 'of the axis value']; });
      ctx.tiles((list.length ? list : [['Characteristic angle at ' + st.E + ' MeV', f1(MEC2 / (st.E + MEC2) / DEG, 1), '°', 'm c² / (T + m c²)']]).concat(heat));
    }
    function updHeat() {
      ctx.save();
      const duty = A.dutyCycle(st.prf, st.pw * 1e-6), Pm = A.targetPower(st.Ipk / 1000, st.E, duty), Ep = st.Ipk / 1000 * st.E * 1e6 * st.pw * 1e-6, r = st.spot / 10, vol = Math.PI * r * r * 0.1, mass = vol * 19.3, dT = Ep / (mass * 0.132);
      const flow = Pm / (4186 * 5) * 60;
      heat = [['Mean beam power', f1(Pm, 0), 'W'], ['Duty cycle', f1(100 * duty, 3), '%'], ['Energy per pulse', f1(Ep, 2), 'J'], ['Mean power density on the spot', f1(Pm / (Math.PI * st.spot * st.spot), 0), 'W/mm²'], ['Temperature rise in one pulse', f1(dT, 0), 'K', 'no cooling'], ['Water flow for a 5 K rise', f1(flow, 1), 'L/min']];
      show(); ctx.redraw();
    }
    // the runs: a list of beams, one after the other; each step of the engine is 150 histories, as many steps a frame as fit
    const runs = {}, idle = 'No run yet. Choose an energy and run it: each takes a few seconds.';
    const lock = on => { for (const b of BREM_BEAMS) { if (on) runs[b[0]].setAttribute('aria-disabled', 'true'); else runs[b[0]].removeAttribute('aria-disabled'); } all.setLabel(on ? 'Stop' : 'Run all four'); ctx.sign(all, on ? 'stop' : 'play'); };
    // how a run ends: 'done', 'stop' (the trainee's Stop) or 'leave' (another page or topic: nothing to say)
    function stop(how, say) {
      const at = how === 'stop' && job ? 'Stopped at ' + job.done + ' of ' + job.n + ' histories of ' + nameOf(job.beam) + (ran().length ? '; the curves of finished runs are kept.' : '; no run has finished yet.') : null;
      if (raf) cancelAnimationFrame(raf); raf = 0; job = null; lock(false); ctx.wb.busy(false, { done: how === 'done', say: say });
      if (at) { ctx.words(at); UI().announce(at); }
      ctx.tell(at ? 'Stopped, earlier results kept' : how === 'done' ? 'Finished: ' + last : '');
    }
    function start(list, name) {
      if (job) return;
      let k = 0; const total = list.length; last = list.map(nameOf).join(', ');
      const next = () => { job = A.bremStart(list[k], st.n || 60000); };
      const text = () => 'Running ' + nameOf(list[k]) + ': ' + job.done + ' of ' + job.n + ' histories.';
      next(); lock(true); ctx.show(1); ctx.wb.busy(true, { label: name, stop: true, text: text(), value: 0, max: total });
      const step = () => {
        raf = 0; if (!job) return;
        const until = performance.now() + 12; let done = false; do done = job.step(150); while (!done && performance.now() < until);
        ctx.wb.busy(true, { value: k + job.done / job.n, max: total, text: text() });
        if (done) {
          BREM.runs[list[k]] = A.bremResult(job); show(); ctx.words('Finished: ' + job.done + ' histories at ' + nb(E0[list[k]], 'MeV') + ' on the target; the error figures are one standard deviation from the photon counts.'); k++;
          if (k >= total) { stop('done', list.map(b => nameOf(b) + ': at ' + edge(b).ang + ' degrees the photon energy fluence is ' + edge(b).v.replace('±', 'plus or minus') + ' of the axis value').join('. ') + '.'); return; }
          next();
        }
        raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    }
    const all = button('accel-brem-all', 'Run all four', () => { if (job) stop('stop'); else start(BREM_BEAMS.map(b => b[0]), 'Run of the four energies'); }, { kind: 'primary', icon: 'play', size: null });
    ctx.primary(all);
    for (const b of BREM_BEAMS) runs[b[0]] = button('accel-brem-' + b[0], 'Run ' + b[1], () => start([b[0]], 'Run of ' + b[1]));
    ctx.leave(() => { if (job) stop('leave'); });
    ctx.dock('Run one energy', [h('div', { class: 'row' }, BREM_BEAMS.map(b => runs[b[0]]))]);
    const set = k => v => { st[k] = v; updHeat(); };
    ctx.dock('Beam on the target', [slider('accel-t-e', 'Electron energy', st.E, { min: 4, max: 20, step: 0.5, show: v => f1(v) + ' MeV' }, set('E')),
      slider('accel-t-i', 'Peak current in the pulse', st.Ipk, { min: 20, max: 250, step: 5, show: v => v + ' mA' }, set('Ipk')),
      slider('accel-t-prf', 'Pulse repetition frequency', st.prf, { min: 50, max: 400, step: 10, show: v => v + ' Hz' }, set('prf')),
      slider('accel-t-pw', 'Beam pulse width', st.pw, { min: 1, max: 6, step: 0.1, show: v => f1(v) + ' µs' }, set('pw')),
      slider('accel-t-spot', 'Spot radius on the target', st.spot, { min: 0.5, max: 4, step: 0.1, show: v => f1(v) + ' mm' }, set('spot'))]);
    ctx.stage([['target', 'The target', cv.el, 'Target'], ['angle', 'Photons against angle', ch.el, 'Angle']], ch);
    ctx.words(ran().length ? null : idle);
    ctx.about([['The target', 'Electrons (blue) hit the target; the photon intensity (amber) is a forward cone whose width falls as the energy rises. The cone is drawn several times wider than it is, so that the change can be seen; the angle in the words is the true one.'],
      ['Photons against angle', 'Each curve is a run of this program\'s own Monte Carlo engine (2D slice with 3D directions): electrons strike a tungsten target backed by copper, with the primary collimator that limits the cone to 14° from the axis, and the photon energy that reaches a plane 37 cm below is counted in bins of angle. The flattening filter is removed. The higher the energy, the more the photons are thrown forward, and the more strongly the filter must be peaked in the middle to flatten the beam.']]);
    ctx.panel('Why the beam is forward-peaked', [
      P('A fast electron deflected by a nucleus radiates a photon mostly within an angle of the order of m c² / (T + m c²) of its own direction (about 4° at 6 MeV, 2.5° at 10 MeV). A thick target widens this, but the trend holds: higher energy, narrower cone. This is why the flattening filter is a cone, thickest on the axis, and why removing it makes the profile peaked.'),
      eq('θ<sub>char</sub> ≈ m c<sup>2</sup> / (T + m c<sup>2</sup>) &nbsp; (radians; a rule of thumb)'),
      P('See the head with the real parts in place in the <a href="#linac">Linac</a> section.'),
      note('Limits: the slice geometry counts only photons within about 5° of the plane of the slice, so the curves are cuts through the beam and not area integrals; coherent (Rayleigh) scattering has approximate angles and there is no fluorescence. Run-to-run noise is shown. The head model here is the same one as the Linac section; its target and copper layer are an engine test model, not a real design.')]);
    ctx.panel('How hot does the target get?', [
      eq('P<sub>mean</sub> = I<sub>peak</sub> × T(eV) × duty cycle'),
      P('Nearly all of the beam power becomes heat in the target; only about a tenth (rising with energy) is bremsstrahlung and most of that is not used. A typical mean power is some hundreds of watts in a spot a few millimetres across, so the target is a thin plate cooled by water on its back. If the water stops it fails in seconds, which is why the flow interlock is a beam-off interlock.'),
      note('The temperature rise assumes that the energy is deposited in a disc 1 mm deep in tungsten (19.3 g/cm³, 0.132 J/g/K) with no heat conduction away: an upper bound for one pulse. The mean power is the same for X-ray modes of the same current, energy and pulse structure.')]);
    updHeat();
  }

  function targetFoils(ctx) {
    const st = ctx.st, ch = chart(ctx); let res = null;
    const cv = picture(ctx, 'foils', 'Two scattering foils: the first spreads the beam, the second is thicker in the middle and flattens it', (p, w, H, t) => {
      if (!res) return;
      const lh = p.lh, q = res.p, x1 = w * 0.12, x3 = w - 58, x2 = x1 + (0.1 + 0.28 * clamp(st.d12 / 30, 0.1, 1)) * w, yc = H / 2, half = H / 2 - lh * 1.6, k = Math.min(1, half / 100);
      p.line([[6, yc], [x1, yc]], C('ss1'), 2); for (let i = 0; i < 4; i++) p.dot(6 + ((t * 60 + i * (x1 - 6) / 4) % (x1 - 6)), yc, 3, C('ss1'));
      p.area([[x1, yc], [x2, yc - Math.min(1.5, q.th1 * 3) * (x2 - x1) * 0.6], [x2, yc + Math.min(1.5, q.th1 * 3) * (x2 - x1) * 0.6]], C('ss1'), 0.22);
      const w2 = Math.min(half, Math.min(1.8, Math.max(0.1, res.th2c * 3)) * (x3 - x2) * 0.55); p.area([[x2 + 6, yc], [x3, yc - w2], [x3, yc + w2]], C('ss1'), 0.12);
      p.rect(x1 - 2, yc - 26, 4, 52, C('screen-dim')); p.text('foil 1', x1, yc - 32, { align: 'center' });
      const hump = []; for (let i = -14; i <= 14; i++) hump.push([x2 + 15 * Math.exp(-i * i / 60) - 3, yc + i * 2]); p.area([[x2 - 3, yc - 28]].concat(hump, [[x2 - 3, yc + 28]]), C('screen-dim'), 1); p.text('foil 2', x2, yc - 34, { align: 'center' });
      const s = half / 32; p.rect(x3, yc - half, 4, 2 * half, C('screen-line')); p.text('plane', x3 - 6, yc + half + lh, { align: 'center' });
      const side = v => q.x.map((x, i) => [x3 + 8 + q.y[i] * 38, yc + v * x * s]).filter(a => Math.abs(a[1] - yc) <= half); p.line(side(-1).reverse().concat(side(1)), C('lamp'), 2); p.text('profile', w - 6, yc - half - 5, { align: 'right', color: C('lamp') });
    }, () => (res ? 'Foil 1 spreads the beam to a radius of ' + f1(res.p.s1, 1) + ' centimetres at foil 2.' : ''));
    function calc() {
      ctx.save();
      const o = { T: st.foilT, mat1: st.mat1, t1: st.t1, mat2: st.mat2, tc: st.tc, to: st.to, ac: st.ac, d12: st.d12, d2: st.d2, nx: 60, xmax: 30, src: 0.2 };
      const p = A.foilProfile(o), th2c = A.foilTheta(o.T, o.mat2, o.tc), th2o = A.foilTheta(o.T, o.mat2, o.to);
      const sA = p.th1 * (o.d12 + o.d2), a = [], b = [];
      for (let i = -60; i <= 60; i++) { const j = Math.abs(i), x = i < 0 ? -p.x[j] : p.x[j]; a.push([x, p.y[j]]); b.push([x, Math.exp(-p.x[j] * p.x[j] / (2 * sA * sA))]); }
      res = { p: p, th2c: th2c };
      ch.set({ x: { label: 'distance from the axis at the plane, cm', name: 'position', unit: 'cm', min: -30, max: 30 }, y: { label: 'relative intensity', unit: '', min: 0, max: 1.1 },
        series: [{ name: 'Both foils', pts: a }, { name: 'First foil only', pts: b, dash: [5, 4] }], label: 'Profile at the plane with one foil and with two' });
      const fl = A.flatness(p, 10.5), eff = A.foilEff(p, 12.5);
      ctx.tiles([['Flatness over ±10.5 cm', f1(100 * fl, 1), '%', '(max − min) / (max + min)'], ['First foil: rms angle', f1(1000 * p.th1, 0), 'mrad', f1(p.th1 / DEG, 1) + '°'], ['Beam radius at foil 2', f1(p.s1, 1), 'cm'], ['Second foil, centre: rms angle', f1(1000 * th2c, 0), 'mrad'], ['Second foil, outer: rms angle', f1(1000 * th2o, 0), 'mrad'],
        ['Edge of a 25 cm field', f1(100 * p.y[Math.round(12.5 / 0.5)], 0), '%', 'of the axis'], ['Electrons inside a 25 cm field', f1(100 * eff, 1), '%'],
        ['Energy radiated in the foils, at most', f1(100 * (A.foilBrem(st.mat1, st.t1) + A.foilBrem(st.mat2, st.tc)), 0), '%', 'upper bound']]);
      ctx.redraw();
    }
    const set = k => v => { st[k] = v; calc(); }, mats = [['Pb', 'Lead'], ['Cu', 'Copper'], ['Al', 'Aluminium']];
    ctx.dock('Beam and first foil', [slider('accel-f-e', 'Electron energy', st.foilT, { min: 6, max: 20, step: 0.5, show: v => f1(v) + ' MeV' }, set('foilT')),
      segf('accel-f-m1', 'First foil', mats, st.mat1, set('mat1')),
      slider('accel-f-t1', 'First foil thickness', st.t1, { min: 0.002, max: 0.1, step: 0.002, show: v => f1(10 * v, 2) + ' mm' }, set('t1')),
      button('accel-f-reset', 'Flat 9 MeV design', () => { Object.assign(st, { foilT: 9, mat1: 'Pb', t1: 0.01, mat2: 'Pb', tc: 0.06, to: 0.01, ac: 3, d12: 10, d2: 100 }); ctx.save(); ctx.rebuild(); })]);
    ctx.dock('Second foil', [segf('accel-f-m2', 'Second foil', mats, st.mat2, set('mat2')),
      slider('accel-f-tc', 'Second foil, thickness at the centre', st.tc, { min: 0.005, max: 0.15, step: 0.005, show: v => f1(10 * v, 2) + ' mm' }, set('tc')),
      slider('accel-f-to', 'Second foil, thickness at the edge', st.to, { min: 0.002, max: 0.08, step: 0.002, show: v => f1(10 * v, 2) + ' mm' }, set('to')),
      slider('accel-f-ac', 'Width of the thick middle', st.ac, { min: 0.5, max: 5, step: 0.1, show: v => f1(v) + ' cm' }, set('ac'))]);
    ctx.dock('Distances', [slider('accel-f-d12', 'Distance between the foils', st.d12, { min: 3, max: 30, step: 1, show: v => v + ' cm' }, set('d12')),
      slider('accel-f-d2', 'Distance from foil 2 to the plane', st.d2, { min: 50, max: 120, step: 5, show: v => v + ' cm' }, set('d2'))]);
    ctx.stage([['foils', 'The two foils', cv.el, 'Foils'], ['profile', 'Profile at the plane', ch.el, 'Profile']], ch);
    ctx.about([['The two foils', 'Electrons enter from the left. Foil 1 (thin) turns the pencil beam into a diverging cone; by foil 2 it is a patch a few centimetres across. Foil 2 is thicker on the axis, so the electrons in the middle are scattered further than those at the edge: the middle is thinned out and the edges are filled in.']]);
    ctx.panel('Multiple scattering in a foil', [
      eq('θ<sub>0</sub> = [ 13.6 MeV / (β c p) ] √(x/X<sub>0</sub>) [ 1 + 0.038 ln(x/X<sub>0</sub>) ]<br>(rms angle projected on a plane; x thickness, X<sub>0</sub> radiation length)'),
      P('Each electron passing a foil suffers many small deflections that add to a Gaussian spread of angle. The formula is the standard fit (Highland; Lynch and Dahl), good to about 10% for a thin foil. A short radiation length X<sub>0</sub> scatters more per unit energy lost (typical: lead 0.56 cm, copper 1.44 cm, aluminium 8.9 cm), so lead is the usual second foil. A foil also radiates about a fraction x/X<sub>0</sub> of the beam energy, so foils are as thin as the flatness allows.'),
      P('Why two foils? A single foil gives a Gaussian, flat only near the middle; a flat field of useful size would need so broad a spread that almost all the beam is wasted. With a shaped second foil the middle is scattered more than the edges and the field is flat to its edge with much less waste. A small error in the beam position at the foils tilts the electron profile just as a steering error tilts the X-ray profile.')]);
    ctx.panel('Things to try', [
      h('ul', { class: 'prose' }, ['Make foil 2 uniform (the same thickness at centre and edge): the profile becomes a Gaussian and the flatness is lost.', 'Increase the beam energy at fixed foils: scattering falls as 1/(β c p), the field narrows and the middle peaks.',
        'Move the foils apart: the patch on foil 2 grows and the profile flattens because the shaped part acts on a wider region.', 'Make the first foil thicker: the patch on foil 2 broadens and the shaped part has less effect.'].map(q => h('li', { text: q }))),
      note('Limits: each foil is thin and treated as one scattering event with a Gaussian angle; no energy loss, no range straggling, no scatter off the applicator or jaws, a point source of 2 mm. Real foil sets are designed with the full Fermi-Eyges theory or a Monte Carlo code, and the second foil is a smooth shaped profile; the Gaussian hump here is a stand-in.')]);
    calc();
  }

  // ====================================================================================================
  // 8. Monitoring, control and interlocks
  // ====================================================================================================
  A.spillDuty = ripple => 1 / (1 + ripple * ripple / 2);          // (mean spill rate)^2 / mean of (spill rate)^2 for a sinusoidal ripple of relative size `ripple`

  function tabMonitor(ctx) {
    ctx.part('accel-m-sub', [['chamber', 'Monitor chamber'], ['interlocks', 'Interlocks']]);
    if (ctx.st.sub === 'interlocks') wordPage('interlocks')(ctx); else monChamber(ctx);
  }

  function monChamber(ctx) {
    const st = ctx.st, ch = chart(ctx), kOut = h('div', { class: 'ui-tiles readouts accel-reads' }), bOut = h('div', { class: 'ui-tiles readouts accel-reads' }); let sig = null;
    const isBad = () => Math.abs(sig.sym) * 100 > st.symLim;
    const cv = picture(ctx, 'chamber', 'Two transmission ion chambers with segmented plates, and the beam profile above them', (p, w, H, t) => {
      if (!sig) return;
      const lh = p.lh, side = w > 420 && w / H > 1.15, lw = side ? w * 0.56 : w, foot = lh * 1.8, hb = lh * 5 + 8, hp = side ? H - foot : H - foot - hb, X = x => 10 + (x + 10) / 20 * (lw - 20);
      const chH = clamp(hp * 0.2, lh * 1.5, 46), y2 = hp - chH - 6, y1 = y2 - chH - 8, base = y1 - 10, span = Math.max(14, base - lh * 1.6), pts = [];
      for (let i = 0; i <= 80; i++) { const x = -10 + 20 * i / 80, v = Math.max(0, 1 + st.tilt / 100 * x + st.curv / 100 * (0.5 - (x - st.off) * (x - st.off) / 100)); pts.push([X(x), base - span * 0.62 * v]); }
      p.area(pts.concat([[X(10), base], [X(-10), base]]), C('lamp'), 0.1); p.line(pts, C('lamp'), 2); p.text('beam profile', X(-10), lh, { color: C('lamp') }); p.line([[X(0), lh * 1.3], [X(0), y2 + chH + 4]], C('screen-line'), 1, [3, 4]);
      for (let k = 0; k < 14; k++) p.dot(X(-9 + k * 1.4), base - 8 + ((t * 80 + k * 17) % 26), 2, C('lamp'), 0.7);
      [y1, y2].forEach((y, c) => {
        p.rect(X(-10), y, X(10) - X(-10), chH, C('ss1'), 0.1, C('screen-dim'), 1.2, 3);
        for (const s of [[-10, -4], [-4, 0], [0, 4], [4, 10]]) p.line([[X(s[0]) + 2, y + chH - 6], [X(s[1]) - 2, y + chH - 6]], c === 0 ? C('ss1') : C('ss3'), 3);
        p.text('channel ' + (c + 1) + (c === 0 && st.fail === 'ch1' ? ' (reads ' + f1(100 * st.errP, 0) + '% low)' : ''), X(-10) + 6, y + (chH - 8 + lh * 0.7) / 2, { color: C('screen-ink'), halo: false });
      });
      // the segment signals as bars, with their names in front
      const bx = side ? lw + 8 : 10, by = side ? lh : hp + lh * 0.9, nw = p.tw('centre') + 8, bw = w - bx - nw - 12, row = side ? Math.min(40, (H - foot - by - lh * 0.6) / 4) : lh;
      p.text('segment signals', bx, by, { color: C('screen-ink') });
      [['left', sig.left, 'ss1'], ['right', sig.right, 'ss2'], ['centre', sig.centre / 8, 'ss3'], ['edge', sig.edge / 12, 'ss4']].forEach((b, i) => { const y = by + 7 + i * row, bh = Math.min(20, row * 0.7); p.text(b[0], bx, y + bh / 2 + lh * 0.3); p.rect(bx + nw, y, bw * clamp(b[1], 0, 1.5) / 1.5, bh, C(b[2])); });
      const bad = isBad(); p.dot(16, H - lh * 0.75, 6, bad ? C('screen-bad') : C('screen-good')); p.text('symmetry ' + f1(100 * sig.sym, 1) + '%: ' + (bad ? 'INTERLOCK, beam off' : 'within ±' + f1(st.symLim, 1) + '%'), 28, H - lh * 0.45, { color: bad ? C('screen-bad') : C('screen-ink') });
    }, () => (sig ? 'Symmetry ' + f1(100 * sig.sym, 1) + ' per cent; ' + (isBad() ? 'the interlock has tripped.' : 'inside the limit.') : ''));
    const fill = (el, list) => { BL.clear(el); for (const q of list) el.appendChild(ro(q)); };
    function upd() {
      ctx.save(); sig = A.segSignals(st.off, st.tilt / 100, st.curv / 100); if (W3()) W3().sym(sig, st);
      const fail = st.fail === 'ch1' ? st.errP : 0;
      // sealed against vented
      const k = A.kTP(st.Tc, st.Pk);
      fill(kOut, [['Air density relative to 20 °C, 101.325 kPa', f1(1 / k, 4)], ['Vented monitor: charge per unit dose', f1(100 * (1 / k - 1), 2), '%', 'change'], ['So the dose per MU changes by', f1(100 * (k - 1), 2), '%'], ['Sealed monitor', '0.00', '%', 'until the seal leaks']]);
      // servo
      const sv = A.servoSim({ tmax: 30, set: 1, servo: st.servo, dist: st.dist, t1: 8, t2: 20, kp: 1.2, ki: 1.5 }), worst = sv.reduce((m, s) => Math.max(m, Math.abs(s.rate - 1)), 0);
      ch.set({ x: { label: 'time, s', name: 'time', unit: 's', min: 0, max: 30 }, y: { label: 'dose rate, relative to the set rate', unit: '', min: 0, max: 1.6 },
        series: [{ name: 'Dose rate', pts: sv.map(s => [s.t, s.rate]) }, { name: 'Gun current (relative)', pts: sv.map(s => [s.t, s.I]), dash: [5, 4] }], marks: [{ x: 8, label: 'output changes' }, { x: 20, label: 'back' }], label: 'Dose rate servo' });
      // termination
      const r2 = A.terminate({ preset: st.preset, errP: fail, errS: 0, margin: st.margin, timerMU: st.timer });
      fill(bOut, [['True dose delivered at termination', f1(r2.delivered, 0), 'MU'], ['Terminated by', r2.by], ['Preset', fmt.int(st.preset), 'MU'], ['Excess over the preset', f1(100 * r2.excess, 1), '%'], ['Timer would end the beam at', f1(r2.timeAt, 0), 'MU']]);
      ctx.tiles([['Symmetry (right − left) / (right + left)', f1(100 * sig.sym, 1), '%'], ['Symmetry interlock', isBad() ? 'TRIPPED' : 'ok'], ['Centre / edge', f1(sig.centre / 8 / (sig.edge / 12), 3)], ['Channel 1 reads', f1(100 * (1 - fail), 0), '%', 'of the dose'], ['Channel 2 reads', '100', '%', 'of the dose'], ['Largest dose-rate error', f1(100 * worst, 1), '%']]);
      ctx.words('With these settings the beam is ended by the ' + r2.by + ' after ' + nb(f1(r2.delivered, 0), 'MU') + ' for a preset of ' + nb(fmt.int(st.preset), 'MU') + ', and the room air changes the dose per MU of a vented chamber by ' + f1(100 * (k - 1), 2) + '%.');
      ctx.redraw();
    }
    const set = k => v => { st[k] = v; upd(); };
    ctx.dock('Beam on the chamber', [slider('accel-m-off', 'Beam offset on the chamber', st.off, { min: -3, max: 3, step: 0.1, show: v => f1(v) + ' cm' }, set('off')),
      slider('accel-m-tilt', 'Profile tilt', st.tilt, { min: -4, max: 4, step: 0.1, show: v => f1(v) + ' %/cm' }, set('tilt')),
      slider('accel-m-curv', 'Profile curvature (centre against edge)', st.curv, { min: -20, max: 20, step: 1, show: v => v + '%' }, set('curv')),
      slider('accel-m-lim', 'Symmetry limit', st.symLim, { min: 1, max: 6, step: 0.5, show: v => '±' + f1(v) + '%' }, set('symLim'))]);
    ctx.dock('Room air', [slider('accel-m-tc', 'Room temperature', st.Tc, { min: 15, max: 35, step: 0.5, show: v => f1(v) + ' °C' }, set('Tc')),
      slider('accel-m-pk', 'Air pressure', st.Pk, { min: 95, max: 105, step: 0.1, show: v => f1(v, 1) + ' kPa' }, set('Pk'))]);
    ctx.dock('Dose-rate servo', [segf('accel-m-servo', 'Servo', [['on', 'On'], ['off', 'Off']], st.servo ? 'on' : 'off', v => { st.servo = v === 'on'; upd(); }), slider('accel-m-dist', 'Change in output', st.dist, { min: -0.5, max: 0.5, step: 0.05, show: v => f1(100 * v, 0) + '%' }, set('dist'))]);
    ctx.dock('Back-up counters', [segf('accel-m-fail', 'Fault in the channels', [['none', 'None'], ['ch1', 'Channel 1 reads low']], st.fail, set('fail')),
      slider('accel-m-err', 'Primary channel reads low by', st.errP, { min: 0.02, max: 0.5, step: 0.01, show: v => f1(100 * v, 0) + '%' }, set('errP')),
      slider('accel-m-pre', 'Preset', st.preset, { min: 50, max: 500, step: 10, show: v => v + ' MU' }, set('preset')),
      slider('accel-m-mar', 'Secondary channel margin', st.margin, { min: 0.02, max: 0.3, step: 0.01, show: v => f1(100 * v, 0) + '%' }, set('margin')),
      slider('accel-m-timer', 'Timer, MU worth of time', st.timer, { min: 100, max: 800, step: 10, show: v => v + ' MU' }, set('timer'))]);
    ctx.stage([['chamber', 'The two chambers', cv.el, 'Chambers'], ['servo', 'Dose-rate servo', ch.el, 'Servo']], ch);
    ctx.about([['The two chambers', 'The beam passes through two independent chambers. Each has its own high-voltage supply and electrometer (channel 1, channel 2), and each collector is split into segments. The sum gives the dose (monitor units); the left–right difference gives symmetry; the centre against the edge gives flatness. Segments are read out at pulse rate, so a fault is caught within a few pulses.'],
      ['Dose-rate servo', 'The dose rate is held by feedback: the monitor reading is compared with the set rate and the gun current adjusted to match, so MU per second stays steady when the output drifts, until the current reaches its limit.']]);
    ctx.panel('If the primary channel fails: the back-up counters', [bOut,
      P('Set the first channel to read low, then see which counter ends the beam, and how much extra dose has been given. The margin of the second channel and the timer are set by the manufacturer and the physicist; the values here are illustrative.')]);
    ctx.panel('Sealed against vented', [kOut,
      P('A vented chamber breathes room air: on a warm, low-pressure day there is less air, less charge per dose, fewer MU counted and more dose per MU. A sealed chamber keeps a fixed mass of gas, but a slow leak looks like an output drift. Either way the daily output check finds the problem.'),
      eq('k<sub>TP</sub> = [ (273.15 + T) / (273.15 + T<sub>0</sub>) ] × (P<sub>0</sub> / P) &nbsp; (T<sub>0</sub> = 20 °C, P<sub>0</sub> = 101.325 kPa)')]);
    ctx.panel('What the monitor measures', [
      P('The transmission chamber sits after the flattening filter and reads the radiation that leaves the head. One monitor unit (MU) is a number of counts of its charge, set at calibration so that 1 MU gives a stated dose (usually 1 cGy) in water under reference conditions. When channel 1 counts to the preset the beam ends; channel 2 counts independently and ends it at a slightly larger preset; a timer is the last resort. Each channel has its own electrometer and supply, so one fault cannot disable both.'),
      eq('MU = charge collected / calibration constant<br>dose = MU × output (cGy/MU) × (field and depth factors)'),
      P('The monitor reading is a proxy for dose: anything that changes the charge collected per unit dose changes the output, so the output is checked daily.'),
      note('Limits: first-order models. The segmented chamber is shown with a single row of plates; real chambers use several sets for the two axes and for the radial profile, and the symmetry limit and margins are set per machine. The servo is a simple controller with a first-order lag.')]);
    upd();
  }

  // ====================================================================================================
  // 9. The pages without a model: interlocks, supporting systems, betatron and microtron. They are in accel_w3.js with their words.
  // ====================================================================================================
  const wordPage = name => ctx => { if (W3()) W3().pages[name](ctx); };
  BL.accelKit = { picture: picture, button: button, C: C, P: P, eq: eq, note: note };

  // ====================================================================================================
  // 10. Other accelerators
  // ====================================================================================================
  function tabOther(ctx) {
    ctx.part('accel-o-sub', [['cyclotron', 'Cyclotron'], ['synchrotron', 'Synchrotron'], ['more', 'Betatron and microtron']]);
    ({ synchrotron: otherSyn, more: wordPage('more') }[ctx.st.sub] || otherCyc)(ctx);
  }

  function otherCyc(ctx) {
    const st = ctx.st, ch = chart(ctx); let rec = [], all = {}, rm = 1;
    const cv = picture(ctx, 'cyclotron', 'A cyclotron seen from above: two D-shaped electrodes, a gap, and a proton spiralling outwards', (p, w, H, t) => {
      const lh = p.lh, title = 'RF voltage at the crossing', side = w / H > 1.2 && w * 0.44 - 12 > p.tw(title), dw = side ? w * 0.56 : w, two = !side && w - 28 > 2 * p.tw('crossing 100: phase -100°') + 12, dh = side ? H : H * (two ? 0.62 : 0.5), R = Math.max(30, Math.min(dw / 2 - 12, (dh - 2.6 * lh) / 2)), cx = dw / 2, cy = lh * 1.5 + R, c = p.st.ctx;
      for (const s of [-1, 1]) { c.beginPath(); c.arc(cx + s * 4, cy, R, s < 0 ? Math.PI / 2 : -Math.PI / 2, s < 0 ? 1.5 * Math.PI : Math.PI / 2); c.closePath(); c.globalAlpha = 0.14; c.fillStyle = C('screen-dim'); c.fill(); c.globalAlpha = 1; c.strokeStyle = C('screen-dim'); c.lineWidth = 1.5; c.stroke(); }
      p.text('gap (RF voltage)', cx, lh, { align: 'center', color: C('ss1') });
      const n = rec.length; if (n < 2) return; const speed = n / 14, u = (t * speed) % (n - 1 + speed * 0.8), uc = Math.min(u, n - 1.001), i = Math.floor(uc), comp = Math.min(1, 120 / n);
      const rAt = uu => { const k = Math.min(n - 2, Math.floor(uu)); return (rec[k].r + (rec[k + 1].r - rec[k].r) * (uu - k)) / rm * (R - 8); };
      const nv = 500, pts = []; for (let j = 0; j <= nv; j++) { const uu = uc * j / nv, rr = rAt(uu), an = Math.PI * uu * comp + Math.PI / 2; pts.push([cx + rr * Math.cos(an), cy - rr * Math.sin(an)]); }
      p.line(pts, C('ss1'), 1.5); const pe = pts[nv]; p.dot(pe[0], pe[1], 5, C('lamp'));
      p.text('dee', cx - R + 14, cy + lh * 0.3); p.text('dee', cx + R - 14, cy + lh * 0.3, { align: 'right' }); p.text('B into the page', cx, cy + R + lh, { align: 'center' });
      // the RF wave at the crossing, and what the proton gets
      const x0 = side ? dw + 8 : 14, ww = w - x0 - 14, ph = rec[i].phi, gain = Math.cos(ph), col = gain > 0 ? C('screen-good') : C('screen-bad'), rows = ['crossing ' + i + ': phase ' + f1(ph / DEG, 0) + '°', 'energy ' + nb(f1(rec[i].T, 1), 'MeV'), (gain > 0 ? 'gains ' : 'loses ') + nb(f1(Math.abs(st.Vg * gain), 0), 'keV'), 'RF ' + nb(f1(rec[i].f / 1e6, 2), 'MHz') + ', field ' + nb(f1(rec[i].B, 2), 'T')];
      const tl = two ? 2 : 4, y0 = side ? lh : cy + R + 2.2 * lh, wh = H - y0 - tl * lh - 18, am = clamp(wh / 2, 8, 60), yb = y0 + 8 + am, wv = [];
      p.text(title, x0, y0, { color: C('screen-ink') }); p.line([[x0, yb], [x0 + ww, yb]], C('screen-line'), 1);
      for (let k = 0; k <= 80; k++) wv.push([x0 + ww * k / 80, yb - am * Math.cos(TWO_PI * (k / 80 - 0.5))]); p.line(wv, C('ss1'), 2);
      const mx = x0 + ww * (0.5 + ph / TWO_PI), my = yb - am * gain; p.line([[mx, my], [mx, yb]], col, 1, [3, 3]); p.dot(mx, my, 6, col);
      const tx = Math.min(x0, w - 6 - Math.max(...rows.map(s => p.tw(s))));
      rows.forEach((s, k) => p.text(s, two ? (k % 2 ? x0 + ww / 2 : x0) : tx, H - 8 - (tl - 1 - (two ? k >> 1 : k)) * lh, { color: k === 2 ? col : C('screen-ink') }));
    }, () => 'The orbit grows to ' + f1(rm, 2) + ' metres as the proton gains energy.');
    function calc() {
      ctx.save();
      const o = { B0: st.B0, Vgap: st.Vg / 1000, Tmax: st.Tmax, maxCross: 30000, Tinj: 0.05 };
      all = {}; for (const m of ['classic', 'iso', 'sync']) all[m] = A.cyclotron(Object.assign({}, o, { mode: m }));
      rec = all[st.mode]; rm = Math.max(0.01, rec.reduce((a, r) => Math.max(a, r.r), 0));
      const maxT = m => all[m].reduce((a, r) => Math.max(a, r.T), 0);
      ch.set({ x: { label: 'turns', name: 'turns', unit: '', min: 0 }, y: { label: 'kinetic energy, MeV', unit: 'MeV', min: 0 }, label: 'Energy against the number of turns for three kinds of cyclotron',
        series: [['iso', 'Isochronous (field rises with radius)'], ['sync', 'Synchrocyclotron (frequency falls)', [6, 4]], ['classic', 'Fixed field, fixed frequency', [2, 3]]].map(s => ({ name: s[1], dash: s[2], pts: all[s[0]].filter((r, i) => i % 6 === 0).map(r => [r.n / 2, r.T]) })) });
      const mhz = T => f1(A.cycFreq(st.B0, T) / 1e6, 2);
      ctx.tiles([['Fixed-field maximum energy', f1(maxT('classic'), 1), 'MeV'], ['Isochronous reaches', f1(maxT('iso'), 0), 'MeV'], ['Synchrocyclotron reaches', f1(maxT('sync'), 0), 'MeV'], ['Largest orbit radius (this type)', f1(rm, 2), 'm'],
        ['Proton cyclotron frequency at ' + f1(st.B0, 2) + ' T (low energy)', mhz(0), 'MHz'], ['Same at 10 MeV (γ = 1.011)', mhz(10), 'MHz'], ['Same at 230 MeV (γ = 1.245)', mhz(230), 'MHz']]);
      ctx.redraw();
    }
    const set = k => v => { st[k] = v; calc(); };
    ctx.dock('Cyclotron', [segf('accel-c-mode', 'Type', [['classic', 'Fixed field'], ['iso', 'Isochronous'], ['sync', 'Synchro-cyclotron']], st.mode, set('mode')),
      slider('accel-c-vg', 'Voltage across the gap', st.Vg, { min: 20, max: 400, step: 10, show: v => v + ' kV' }, set('Vg')), slider('accel-c-b', 'Central magnetic field', st.B0, { min: 0.8, max: 3, step: 0.05, show: v => f1(v, 2) + ' T' }, set('B0')),
      slider('accel-c-t', 'Target energy', st.Tmax, { min: 30, max: 250, step: 10, show: v => v + ' MeV' }, set('Tmax'))]);
    ctx.stage([['cyclotron', 'Seen from above', cv.el, 'Orbit'], ['turns', 'Energy against turns', ch.el, 'Energy']], ch);
    ctx.about([['Seen from above', 'The proton crosses the gap twice per turn. The RF voltage reverses between crossings, so each crossing gives energy. As the proton gains energy it moves out to a larger radius, and the time for a half turn stays the same only if the mass is constant and the field does not change: when the proton becomes heavier (relativistic mass) it takes longer, falls behind the RF, and in a plain cyclotron the energy stops growing. The wave is the RF voltage; the marker is the proton at its gap crossing (green: it gains, red: it loses). The gain per crossing is q V cos(phase).']]);
    ctx.panel('The equation', [
      eq('f = q B / (2π γ m) &nbsp;&nbsp; r = p / (q B)<br>proton at rest, B = 1 T: f = 15.2 MHz<br>γ = 1 + T / (m c<sup>2</sup>)'),
      P('At low energy the time for half a turn does not depend on the radius or the speed, so one fixed RF frequency can accelerate a proton all the way out. The relativistic mass breaks this: at 10 MeV the mass has risen by 1%, the proton is late at each crossing and the phase slips by π(γ − 1) per crossing, so after about a hundred crossings it is at the wrong phase. A fixed-field cyclotron is limited to a few tens of MeV at most.')]);
    ctx.panel('Two fixes', [
      P('<b>Isochronous cyclotron.</b> Raise the field with radius, B(r) = γ B<sub>0</sub>, so the extra mass is cancelled and the period stays constant; the vertical focusing this costs is restored by hills and valleys in the poles. Proton-therapy cyclotrons of this kind reach about 230 to 250 MeV with a continuous beam at fixed energy.'),
      P('<b>Synchrocyclotron.</b> Keep the field constant (simple, compact, can be superconducting) and lower the RF frequency with the relativistic mass: f = f<sub>0</sub> / γ. Each sweep accelerates a bunch, so the beam is pulsed at the sweep rate.'),
      note('Limits: no vertical or horizontal focusing, no space charge, no injection or extraction; one particle, a single gap voltage, a fixed starting phase. Equal gap voltages in all three types are used in the graph, so the turn counts are comparable. Typical energies of therapy machines are in the text, not in the model.')]);
    calc();
  }

  function otherSyn(ctx) {
    const st = ctx.st, c1 = chart(ctx), c2 = chart(ctx), c3 = chart(ctx); let ramp = [];
    const cv = picture(ctx, 'ring', 'A synchrotron ring with dipole magnets, an RF cavity and a bunch', (p, w, H, t) => {
      // stages: 0-0.12 injection flat, 0.12-0.4 ramp, 0.4-0.8 flat top and spill, 0.8-1 ramp down
      const ph = (t * 0.2) % 1, u = ph < 0.12 ? 0 : ph < 0.4 ? (ph - 0.12) / 0.28 : ph < 0.8 ? 1 : 1 - (ph - 0.8) / 0.2, ie = ph < 0.4 ? 1 : ph < 0.8 ? 1 - (ph - 0.4) / 0.4 : 0;
      const stage = ph < 0.12 ? 'injection' : ph < 0.4 ? 'ramp: the field and the RF frequency rise' : ph < 0.8 ? 'flat top: slow extraction (spill)' : 'ramp down', r = ramp[Math.round(u * (ramp.length - 1))]; if (!r) return;
      // the words stand beside the ring where the pane is wide and low, else above it
      const lh = p.lh, side = w / H > 1.5, state = 'field ' + nb(f1(r.B, 2), 'T') + ', RF ' + nb(f1(r.frf / 1e6, 2), 'MHz') + ', ' + nb(f1(r.T, 0), 'MeV');
      const rowsOf = s => p.wrap(s, w - 18).length, out = p.tw('to the room'), top = side ? 14 : lh * (rowsOf('ramp: the field and the RF frequency rise') + rowsOf('field 0.00 T, RF 00.00 MHz, 000 MeV') + 0.4) + 8, R = Math.max(26, Math.min((H - top - 1.6 * lh - 26 - (side ? 0 : lh * 1.8)) / 2, side ? w * 0.3 : (w - out - 62) / 2)), k = R / 120, cx = side ? R + 14 : R + (w - out - 24 - 2 * R) / 2, cy = top + 8 + R, tx = side ? cx + R + 26 : 10, tw = w - tx - 8;
      p.ring(cx, cy, R, C('screen-dim'), 2);
      for (let i = 0; i < 8; i++) { const a = TWO_PI * i / 8 + 0.2; p.turned(cx + R * Math.cos(a), cy + R * Math.sin(a), a + Math.PI / 2, () => { p.rect(-26 * k, -7, 52 * k, 14, C('screen-2'), 1); p.rect(-26 * k, -7, 52 * k, 14, C('ss1'), 0.2 + 0.4 * u, C('ss1'), 1, 3); }); }
      p.rect(cx - 9, cy + R - 12, 18, 24, C('screen-2'), 1, C('ss3'), 1.6, 3); p.text('RF cavity', cx, cy + R + 13 + lh, { align: 'center', color: C('ss3') });
      p.line([[cx - R * 0.98, cy - R * 0.98], [cx - R * 0.74, cy - R * 0.74]], C('screen-dim'), 1.5); p.text('injection', cx - R - 4, cy - R * 0.98 - 3);
      const spin = t * (1.2 + 5 * r.b); for (let i = 0; i < 3; i++) { const a = spin * 2 + i * 0.12; p.dot(cx + R * Math.cos(a), cy + R * Math.sin(a), 4.2, eCol(u), 0.9 * Math.max(0.15, ie)); }
      const xe = w - 10; if (ph >= 0.4 && ph < 0.8) { p.line([[cx + R, cy], [xe, cy]], C('lamp'), 3 * ie + 0.5, [5, 3]); for (let i = 0; i < 4; i++) p.dot(cx + R + ((t * 150 + i * 40) % (xe - cx - R)), cy, 2.5, C('lamp'), ie); }
      const h1 = p.para(stage, tx, lh, tw, { color: C('screen-ink') }), h2 = p.para(state, tx, lh + h1, tw), clear = !side || cy - 9 - lh > h1 + h2;
      p.text(side ? 'to the treatment room' : 'to the room', xe, clear ? cy - 9 : cy + lh, { align: 'right' });
      const by = H - 10 - lh, bx = side ? tx : 10, bw = w - bx - 10; p.text('cycle (a few seconds)', bx, H - 6); p.rect(bx, by - 8, bw, 8, C('screen-2'), 1, C('screen-line'), 1, 3); p.rect(bx, by - 8, bw * ph, 8, C('ss1'), 1, null, 0, 3);
    }, () => (ramp.length ? 'The dipole field rises from ' + f1(ramp[0].B, 2) + ' to ' + f1(ramp[ramp.length - 1].B, 2) + ' tesla in each cycle.' : ''));
    function calc() {
      ctx.save(); ramp = A.syncRamp({ Tinj: st.Tinj, Tmax: st.Tmax, rho: st.rho, C: st.C, h: st.h });
      const a = ramp[0], z = ramp[ramp.length - 1], to = (x, y) => x + ' → ' + y, ax = { label: 'kinetic energy, MeV', name: 'energy', unit: 'MeV', min: st.Tinj, max: st.Tmax };
      ctx.tiles([['Dipole field B = p / (e ρ)', to(f1(a.B, 2), f1(z.B, 2)), 'T'], ['Momentum p c at injection → extraction', to(f1(A.pcOf(st.Tinj, MPC2), 0), f1(A.pcOf(st.Tmax, MPC2), 0)), 'MeV'], ['Revolution frequency', to(f1(a.frev / 1e6, 2), f1(z.frev / 1e6, 2)), 'MHz'], ['RF frequency (harmonic ' + st.h + ')', to(f1(a.frf / 1e6, 2), f1(z.frf / 1e6, 2)), 'MHz'], ['Speed β', to(f1(a.b, 3), f1(z.b, 3))],
        ['Spill duty factor (ripple ' + f1(100 * st.ripple, 0) + '%)', f1(100 * A.spillDuty(st.ripple), 0), '%']]);
      c1.set({ x: ax, y: { label: 'dipole field, T', unit: 'T', min: 0 }, series: [{ name: 'Field B', pts: ramp.map(r => [r.T, r.B]) }], label: 'Dipole field against energy' });
      c2.set({ x: ax, y: { label: 'RF frequency, MHz', unit: 'MHz', min: 0 }, series: [{ name: 'RF frequency', pts: ramp.map(r => [r.T, r.frf / 1e6]) }], label: 'RF frequency against energy' });
      const sp = []; for (let i = 0; i <= 200; i++) { const t = 2 * i / 200; sp.push([t, 1 + st.ripple * Math.sin(2 * Math.PI * 6 * t) + (st.ripple * 0.5) * Math.sin(2 * Math.PI * 17 * t + 1)]); }
      c3.set({ x: { label: 'time during the flat top, s', name: 'time', unit: 's', min: 0, max: 2 }, y: { label: 'extracted beam, relative to the mean', unit: '', min: 0 }, series: [{ name: 'Spill', pts: sp, fill: true }], label: 'Spill during the flat top, with ripple' });
      ctx.redraw();
    }
    const set = k => v => { st[k] = v; calc(); };
    ctx.dock('Beam', [slider('accel-s-t', 'Extraction energy', st.Tmax, { min: 70, max: 250, step: 10, show: v => v + ' MeV' }, set('Tmax')), slider('accel-s-ti', 'Injection energy', st.Tinj, { min: 2, max: 20, step: 1, show: v => v + ' MeV' }, set('Tinj')),
      slider('accel-s-rip', 'Spill ripple (power supply noise)', st.ripple, { min: 0, max: 0.6, step: 0.05, show: v => f1(100 * v, 0) + '%' }, set('ripple'))]);
    ctx.dock('Ring', [slider('accel-s-rho', 'Bending radius of the dipoles', st.rho, { min: 1, max: 5, step: 0.05, show: v => f1(v, 2) + ' m' }, set('rho')), slider('accel-s-c', 'Ring circumference', st.C, { min: 12, max: 40, step: 1, show: v => v + ' m' }, set('C')),
      slider('accel-s-h', 'RF harmonic number', st.h, { min: 1, max: 4, step: 1, show: v => v }, set('h'))]);
    ctx.stage([['ring', 'The ring', cv.el, 'Ring'], ['field', 'Dipole field', c1.el, 'Field'], ['rf', 'RF frequency', c2.el, 'RF'], ['spill', 'Spill', c3.el]], c1);
    ctx.about([['The ring', 'A cycle: the bunch is injected (left) at low energy and circulates while the field and the RF frequency rise together; the energy is held on a flat top while a slow extraction drains the ring into the treatment line (the spill); then the field drops and the cycle starts again. The bunch spins faster as it gains speed, but the radius stays fixed.']]);
    ctx.panel('The principle', [
      eq('B(t) = p(t) / (e ρ) &nbsp; (the orbit radius ρ is fixed)<br>f<sub>RF</sub> = h f<sub>rev</sub> = h β c / C'),
      P('A synchrotron uses a ring of dipoles that keep the beam on the same circle while the field rises with the momentum, and a cavity whose frequency rises with the speed so that the bunch is pushed at the same phase each turn. A proton ring for 70 to 250 MeV is a few metres across, and its energy can be changed from cycle to cycle, which suits therapy: a pulse of the energy for each depth. The price is a complex machine, a cycle of a few seconds and a beam that arrives as a spill.')]);
    ctx.panel('Spill', [
      P('The beam is extracted slowly by pushing it onto a resonance of the ring (usually third order), so that particles leave a few at a time over a second or more. Ripple in the magnet supplies at 50 or 100 Hz appears in the spill. The spill duty factor is (mean rate)² over the mean of rate squared: 1 for a smooth spill, falling with ripple. It matters for scanned beams, because the dose per spot depends on the beam arriving on time.'),
      note('Limits: a point-like bunch on the ideal orbit, linear ramp of the energy, no focusing structure, no transverse dynamics or extraction model; the ring parameters are typical of a compact proton ring, not of a product. The spill curve is an illustration of ripple.')]);
    calc();
  }

  // ====================================================================================================
  // 11. The page
  // ====================================================================================================
  const TABS = [['pulses', 'Pulse chain'], ['waveguide', 'Waveguide'], ['rf', 'RF sources'], ['bend', 'Beam transport'], ['target', 'Target and foils'], ['monitor', 'Monitoring and interlocks'], ['systems', 'Support systems'], ['other', 'Other accelerators']];
  const DEF = {
    tab: 'pulses',
    pulses: { prf: 250, pw: 4.5, tau: 0.5, gd: 1.5, gw: 2.5, peak: 3, ig: 1, fff: false, tf: 0.4, zpfn: 10 },
    waveguide: { sub: 'struct', V: 6, P: 2, rtw: 40, rsw: 70, alpha: 0.9, T0: 25, Eb: 12, E: 12, bp0: 0.5, Lb: 0.12, L: 0.6, z: 1, r: 90, Lg: 0.4, Ix: 120, Ie: 10, low: false, lowFrac: 0.6 },
    rf: { drive: 0.1, hot: 4, tw: 60, Q: 6000, afc: true, pull: 0, ki: 0.12 },
    bend: { kind: 'b270', T: 6, B: 0.5, spread: 3, slit: 3, x0: 0, th0: 0, drift: 10 },
    target: { sub: 'brem', E: 6, Ipk: 100, prf: 250, pw: 4.5, spot: 1.5, foilT: 9, mat1: 'Pb', t1: 0.01, mat2: 'Pb', tc: 0.06, to: 0.01, ac: 3, d12: 10, d2: 100 },
    monitor: { sub: 'chamber', off: 0, tilt: 0, curv: 0, symLim: 3, Tc: 24, Pk: 101.3, dist: -0.25, servo: true, preset: 200, errP: 0.15, margin: 0.1, timer: 300, fail: 'none', open: 'none' },
    systems: { sel: 'vacuum' },
    other: { sub: 'cyclotron', mode: 'classic', Vg: 100, B0: 1.5, Tmax: 230, C: 24, rho: 1.65, h: 1, Tinj: 7, ripple: 0.2 }
  };
  // the set-ups: each names its topic and the part of it. more has an address of its own but is not a set-up.
  const PRESETS = { pulses: ['pulses', {}], waveguide: ['waveguide', { sub: 'struct' }], bunching: ['waveguide', { sub: 'bunch' }], loading: ['waveguide', { sub: 'load' }], rfsources: ['rf', {}], bending: ['bend', {}], target: ['target', { sub: 'brem' }],
    foils: ['target', { sub: 'foils' }], monitor: ['monitor', { sub: 'chamber' }], interlocks: ['monitor', { sub: 'interlocks' }], systems: ['systems', {}], cyclotron: ['other', { sub: 'cyclotron' }], synchrotron: ['other', { sub: 'synchrotron' }], more: ['other', { sub: 'more' }] };
  const TITLES = { pulses: 'The pulse chain: PRF, pulse width, dose rate', waveguide: 'Travelling wave against standing wave', bunching: 'Bunching and capture in the guide', loading: 'Beam loading and the energy switch', rfsources: 'Magnetron, klystron and automatic frequency control',
    bending: 'Bending magnets: 90° and the 270° achromat', target: 'Bremsstrahlung, forward peaking and target heating', foils: 'Dual scattering foils for electron beams', monitor: 'The transmission chamber and the monitor unit', interlocks: 'Interlock logic and fault finding', systems: 'Supporting systems', cyclotron: 'The cyclotron', synchrotron: 'The synchrotron' };
  // shorter names for the switcher on a narrow window
  const SHORT = { pulses: 'Pulse chain', rfsources: 'RF sources', bending: 'Bending magnets', target: 'X-ray target', foils: 'Scattering foils', monitor: 'Monitor chamber', interlocks: 'Interlocks', bunching: 'Bunching', loading: 'Beam loading', waveguide: 'Two guides' };
  // the values that belong to a set-up, where the set-ups of a topic share its record; else all of the record
  const OWN = { waveguide: 'V P rtw rsw alpha', bunching: 'T0 Eb E bp0 Lb L z', loading: 'P r Lg Ix Ie low lowFrac', target: 'E Ipk prf pw spot', foils: 'foilT mat1 t1 mat2 tc to ac d12 d2', interlocks: '', cyclotron: 'mode Vg B0 Tmax', synchrotron: 'C rho h Tinj Tmax ripple', more: '' };
  const keysOf = k => (OWN[k] === undefined ? Object.keys(DEF[PRESETS[k][0]]) : OWN[k].split(' ').filter(Boolean));
  BL.addPresets('accel', Object.keys(TITLES).map(k => ({ id: k, title: TITLES[k], short: SHORT[k], group: TABS.find(t => t[0] === PRESETS[k][0])[1] })));
  BL.addSection('physics', 'accel', 'Accelerator physics', 25);
  // the set-up that a topic shows now (its part counts), so the address and the switcher can follow a change of topic
  const placeOf = (st, tab) => Object.keys(PRESETS).find(k => PRESETS[k][0] === tab && (!PRESETS[k][1].sub || PRESETS[k][1].sub === st[tab].sub));
  // Starting a mission puts its tab back to the page's own set-up (the page keeps what the trainee last set, and a value left from
  // an earlier visit is not the trainee's answer). The mission's preset names the tab and the sub-page; the view is entered again after this.
  if (BL.missions && BL.missions.on) BL.missions.on(ev => {
    if (!ev || ev.type !== 'start' || !ev.mission || ev.mission.section !== 'accel' || !PRESETS[ev.mission.preset]) return;
    const p = PRESETS[ev.mission.preset], sv = BL.store.get('accel', {}) || {};
    sv.tab = p[0]; sv[p[0]] = Object.assign({}, DEF[p[0]], p[1]);
    try { BL.store.set('accel', sv); } catch (e) { /* storage may be unavailable */ }
  });

  let stopView = null, asked = false;                                  // asked: Reset set-up was pressed, and the page opens again for it
  const FN = { pulses: tabPulses, waveguide: tabWaveguide, rf: tabRF, bend: tabBend, target: tabTarget, monitor: tabMonitor, systems: wordPage('systems'), other: tabOther };
  BL.views.accel = {
    enter(root, arg) {
      PAL = {};
      const ux = BL.ui, saved = BL.store.get('accel', {}) || {}, st = { tab: saved.tab || DEF.tab };
      for (const k of Object.keys(DEF)) if (k !== 'tab') st[k] = Object.assign({}, DEF[k], saved[k] && typeof saved[k] === 'object' ? saved[k] : {});
      if (!TABS.some(t => t[0] === st.tab)) st.tab = 'pulses';
      // the address names the place; the values are the ones the trainee last set
      const known = arg && Object.prototype.hasOwnProperty.call(PRESETS, arg);
      if (known) { st.tab = PRESETS[arg][0]; Object.assign(st[st.tab], PRESETS[arg][1]); }
      const store = () => { try { BL.store.set('accel', st); } catch (e) { /* storage may be unavailable */ } };
      if (known && asked) { for (const k of keysOf(arg)) st[st.tab][k] = DEF[st.tab][k]; store(); }
      const again = known && asked; asked = false;
      const presets = { view: 'accel', current: placeOf(st, st.tab) };         // current follows the topic and its part: the kit reads it afresh (Reset, the last run)
      const wb = ux.workbench({ id: 'accel', eyebrow: 'Physics lab', title: 'Accelerator physics', stageTitle: 'Accelerator',
        purpose: 'Why a medical linac is built as it is: the pulses, the wave that carries the electrons, the magnets, the target and foils, the dose chambers and interlocks, and other kinds of accelerator, as small models you can change.',
        presets: presets,
        limits: 'These are teaching models with typical machine values, not those of any product: the field build-up, capture, bunching and loading are simple models, the beam transport is a first-order optics calculation, and the target runs use this program’s own transport code in a reduced geometry. Nothing here replaces a manufacturer’s documentation.',
        about: [h('p', { html: 'The <a href="#linac">Linac</a> section walks through the parts of the machine; this section explains the physics behind them. For the effect of a steering error on the beam see <a href="#qa">Machine QA</a>. Further reading: the IAEA handbook <i>Radiation Oncology Physics</i>, chapter 5.' }),
          h('p', { html: 'The machine drawn and modelled here is a generic isocentric linac. Where named designs differ, for example in the bending system (a 270° achromat, a slalom or none at all), see <a href="#machines-bending">Treatment machines: bending systems</a> and the <a href="#machines-gallery">machine gallery</a>.' })] });
      BL.calmL2.setup(wb); wb.tiles.classList.add('readouts');
      root.appendChild(wb.root);
      if (arg && !known && BL.unknownArg) BL.unknownArg('accel', arg);
      // Reset set-up puts back the set-up's own values, also those changed on an earlier visit or after a change of topic. So the
      // switcher's mark and its Reset rest on the values, not on what the dock showed when the page opened.
      const chips = wb.chips, alike = (a, b) => a === b || (typeof a === 'number' && Math.abs(a - b) < 1e-9);
      const moved = () => { const k = placeOf(st, st.tab); return !!TITLES[k] && keysOf(k).some(q => !alike(st[st.tab][q], DEF[st.tab][q])); };
      let mark = () => {};
      if (chips && chips.setChanged && chips.setResettable) {
        const can = chips.setResettable, chg = chips.setChanged, reset = chips.onReset;
        mark = () => { const on = moved(); can(on); chg(on); };
        chips.setResettable = chips.setChanged = mark;
        chips.onReset = () => { asked = true; presets.current = null; if (reset) reset(); };      // no set-up named: the kit then keeps its own record out of it
        mark();
      }
      let told = '';                                                           // how the last run ended: in the status line until the next change
      const save = () => { store(); mark(); if (told) { told = ''; wb.status(statusWords()); } };

      // ---- the clock. It runs only while the trainee has it playing and motion is allowed; else a change draws one still picture.
      // It starts at a moment when the standing wave is strong, and a still step is about half its period.
      let simT = 0.45, playing = !ux.reduced(), loop = null, last = 0, once = 0, dirty = false, pics = [], leaves = [], paneSet = null;
      const going = () => playing && !ux.motionPaused();
      const seen = p => { const e = p.el.closest && p.el.closest('.wb-pane'); return p.el.isConnected !== false && !(e && e.hidden); };
      const paint = full => { for (const p of pics) if (seen(p)) { if (full) p.full(); else p.next(); } };
      const redraw = () => { dirty = true; if (loop && loop.running && going()) return; if (!once) once = requestAnimationFrame(() => { once = 0; dirty = false; paint(true); }); };
      function halt() { if (loop) { loop.off(); loop = null; } last = 0; }
      function runClock() {
        if (!playing || !pics.some(seen)) { halt(); redraw(); return; }
        if (loop) { loop.wake(); return; }
        loop = ux.loop((ts, s) => {
          if (going() && !s.still) { simT += last ? Math.min(0.1, Math.max(0, ts - last) / 1000) : 0; last = ts; } else last = 0;
          if (s.draw) { const f = dirty || s.fresh; dirty = false; paint(f); }
        }, { host: wb.stage });
      }
      const playBtn = ux.button({ id: 'accel-play', label: 'Play', icon: 'play', onClick: () => {
        told = '';
        if (going()) playing = false;
        // with reduced or paused motion a press moves the picture on by one still step; the trainee's own setting is left alone
        else if (ux.reduced() || ux.motionPaused()) { simT += 0.9; state(); redraw(); return; }
        else playing = true;
        state(); runClock();
      } });
      const stepBtn = ux.button({ id: 'accel-step', label: 'Step', icon: 'step', kind: 'quiet', size: 'small', onClick: () => { simT += 0.12; redraw(); } });
      // the run or the clock stands first in the row, before the switches of the pictures
      const endBox = wb.toolbar.querySelector('.wb-toolbar-end'); wb.toolbar.insertBefore(playBtn, endBox); wb.toolbar.insertBefore(stepBtn, endBox);
      const statusWords = () => told || (going() ? 'Slow motion' : ux.reduced() ? 'Still: reduced motion is on, Play moves it one step' : ux.motionPaused() ? 'Still: motion is paused in the top bar, Play moves it one step' : 'Paused');
      const sign = (b, name) => { const ic = b.querySelector && b.querySelector('svg'); if (ic && ic.parentNode) ic.parentNode.replaceChild(ux.icon(name, { size: 18 }), ic); };
      function state() {
        const on = going(); playBtn.setLabel(on ? 'Pause' : 'Play', on ? 'pause' : 'play'); sign(playBtn, on ? 'pause' : 'play');
        wb.status(statusWords());
      }

      // the choice of a layout shows only where two pictures fit side by side (340 px each)
      const fits = () => { const l = BL.$('accel-pane-layout'), slim = wb.stage.clientWidth > 0 && wb.stage.clientWidth < 680; if (l && l.hidden !== slim) l.hidden = slim; };
      let sizes = null; try { if (window.ResizeObserver) { sizes = new ResizeObserver(fits); sizes.observe(wb.stage); } } catch (e) { /* the choice then stays */ }

      // ---- what a topic is given: its values, and the places its parts go
      const groups = [];
      const ctx = {
        wb: wb, sign: sign, tell: s => { told = s; state(); }, pics: pics, save: save, redraw: redraw, time: () => simT, rebuild: () => build(), leave: fn => leaves.push(fn),
        dock: (title, kids) => { groups.push([title, kids]); },
        // one part of a topic with several: the first control in the dock; the address and the switcher follow it
        part: (id, items) => { const sw = ux.seg({ id: id, ariaLabel: 'Part of this topic', items: items, value: ctx.st.sub, size: 'small', onChange: v => { ctx.st.sub = v; save(); follow(); build(); } });
          sw.addEventListener('bl:control', ev => ev.stopPropagation());        // a change of place is not a change of the set-up
          groups.push(['Part of this topic', [sw], true]); },
        stage: (list, trace, layout) => { paneSet = wb.panes(list.map(q => ({ id: q[0], title: q[1], el: q[2], min: 340, onShow: () => runClock() })), layout ? { layout: layout } : {}); 
          // the switch of the pictures has short words, so that all of it is seen on a phone
          list.forEach((q, i) => { const b = q[3] && BL.$('accel-pane-switch-' + i); if (b) { b.textContent = q[3]; b.setAttribute('aria-label', q[3] + ': ' + q[1]); } });
          fits(); if (trace) wb.trace({ chart: trace }); },
        show: i => { if (paneSet && paneSet.panes[i] && paneSet.panes[i].hidden) { const b = BL.$('accel-pane-switch-' + i); if (b) b.click(); else paneSet.show(i); } },
        tiles: list => wb.strip.set(list.map(ro), { lead: 0 }), words: s => wb.words(s || null), predict: q => wb.predictSlot(q && q.el ? q.el : null),
        primary: b => { playBtn.classList.add('quiet'); wb.toolbar.insertBefore(b, wb.toolbar.querySelector('.wb-pane-switch') || playBtn); wb.primary(b); ctx.own = b; },
        panel: (title, kids, wide, id) => { wb.panels.appendChild(ux.panel(title, kids, { span: wide ? 'all' : null, id: id || null })); },
        about: list => { ctx.panel(list.length > 1 ? 'Reading the pictures' : 'Reading the picture', list.map(q => h('p', { class: 'prose' }, h('b', { text: q[0] + '. ' }), q[1]))); },
      };
      // the chosen topic stays in view beside the arrows of the row (they take their room only once the row is cut)
      const showTopic = n => requestAnimationFrame(() => {
        const t = BL.$('accel-topic-' + st.tab), sc = t && t.parentNode; if (!sc || !(sc.scrollWidth > sc.clientWidth + 1)) return;
        sc.scrollLeft = Math.max(0, t.getBoundingClientRect().left - sc.getBoundingClientRect().left + sc.scrollLeft - (sc.clientWidth - t.offsetWidth) / 2); if (n > 0) showTopic(n - 1);
      });
      const follow = () => { const k = placeOf(st, st.tab); presets.current = TITLES[k] ? k : null; BL.link('accel-' + k, TITLES[k]); if (wb.chips && wb.chips.setCurrent) wb.chips.setCurrent(TITLES[k] ? k : null); };
      function teardown() {
        for (const f of leaves.splice(0)) { try { f(); } catch (e) { console.error(e); } }
        for (const p of pics.splice(0)) p.st.destroy();
        if (ctx.own) { ctx.own.remove(); ctx.own = null; wb.primary(null); }
      }
      function build() {
        const had = document.activeElement && document.activeElement.id; teardown();
        wb.panes(null); wb.strip.clear(); wb.words(null); wb.predictSlot(null); wb.trace(null); if (BL.trace && BL.trace.clear) BL.trace.clear(wb.root); BL.clear(wb.rail); BL.clear(wb.panels); groups.length = 0;
        playBtn.classList.remove('quiet'); told = '';                          // only a page with a run has a primary: a clock is not a Run
        ctx.st = st[st.tab];
        FN[st.tab](ctx);
        const many = groups.filter(g => !g[2]).length > 1; for (const g of groups) wb.rail.appendChild(ux.group(g[0], g[1], { collapsible: many && !g[2], open: true }));
        const key = st.tab + (st[st.tab].sub ? ':' + st[st.tab].sub : ''), tl = W3() && (W3().TRYLINE[key] || W3().TRYLINE[st.tab]);
        BL.calmL2.hint(wb, 'accel-try', tl ? tl.charAt(0).toLowerCase() + tl.slice(1) : '');
        // the row reads: the run, the clock, the switches of the pictures, then the smaller keys; where the switch has its own row it comes last
        const sw = wb.toolbar.querySelector('.wb-pane-switch') || endBox, slim = (window.innerWidth || 1280) < 768 || ux.px(1) >= 1.5;
        if (ctx.own) wb.toolbar.insertBefore(ctx.own, sw); wb.toolbar.insertBefore(playBtn, ctx.own && !slim ? endBox : sw); wb.toolbar.insertBefore(stepBtn, slim ? sw : endBox);
        state(); runClock(); showTopic(3);
        const f = had && BL.$(had); if (f && f !== document.activeElement && wb.rail.contains(f)) f.focus({ preventScroll: true });
      }
      wb.topics(ux.tabs({ id: 'accel-topic', label: 'Topic', items: TABS, value: st.tab, panel: false, onChange: v => { st.tab = v; save(); follow(); build(); } }));
      wb.setup(arg, () => { /* a set-up names a place; its values stay the trainee's until Reset set-up */ });
      build();
      if (again) {      // the page put its own values back: as after any Reset the focus goes to the set-up switcher, once the title has had it, and one sentence says so
        let n = 4; const back = () => {
          if (!wb.root.isConnected) return; if (n-- > 0) { requestAnimationFrame(back); return; }
          const a = document.activeElement, b = wb.chips && wb.chips.button; if (b && (!a || a === document.body || a.localName === 'h1')) b.focus({ preventScroll: true });
          ux.announce('Set-up restored.', { keep: true, tag: 'reset' });
        }; requestAnimationFrame(back);
      }
      const offMotion = ux.onMotion(() => { state(); runClock(); }), offTheme = BL.onTheme(() => { PAL = {}; });
      stopView = () => { halt(); offTheme(); offMotion(); if (sizes) sizes.disconnect(); teardown(); wb.panes(null); if (once) cancelAnimationFrame(once); };
    },
    leave() { if (stopView) { stopView(); stopView = null; } }
  };

  // @@NEXT
})();
