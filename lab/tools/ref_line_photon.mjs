// A second photon Monte Carlo of our own for Ir-192 in water: the reference for the skin check
// (BM-SKIN-001, D-17; compared by tools/skin_paired.mjs).
//   node tools/ref_line_photon.mjs test                                       checks of this code by itself (seconds)
//   node tools/ref_line_photon.mjs zehtabian <histories> <seed>               validation: Zehtabian et al. 2013, Table 4b
//   node tools/ref_line_photon.mjs bench <histories> <seed> [nist|engine] [cone|thomson|absorb]
//        the page's geometry: a line source along z, the surface 1 cm above it; prints a PROFILE line for skin_paired.mjs
// No file is shared with the engine. Four routines are the engine's formulas written out again, nearly statement for statement:
// the Klein-Nishina total (knTotal), its sampler (knSample), the coherent cone (coneCos) and the coherent angle. An error of
// method in one of these would be in both codes. 'test' checks the Klein-Nishina sampler against a quadrature.
// Separate: random numbers, flight, rotation, geometry and scoring. The kerma of each flight is scored as its expected value
// along the ray (integral of exp(-mu t)), not where a photon happens to interact.
// Shared as well: the data and the model of the interactions, so an error in these stays unseen. NIST mu/rho of water; XCOM
// coherent of H and O; the Ir-192 lines of src/mods/brachy.js; free-electron Compton (Klein-Nishina); coherent scattering into a
// forward cone; what is left of mu is absorption; 10 keV cut-off.
// Kerma stands for dose: no electrons. Above the surface is vacuum: a photon that has passed it does not return.
// deposit 'nist': E mu_en (NIST). 'engine': the energy that the interaction model above gives to electrons (lower than NIST
// below about 0.15 MeV, D-16); only this one can be compared with the engine as code against code.
// coherent 'absorb': a coherent event ends the photon and (deposit 'engine') leaves all its energy, as the engine did before
// 14 December 2026; 'thomson': the free-electron angles in place of the cone.
import { pathToFileURL } from 'node:url';

// MeV, mu/rho, mu_en/rho of water, cm2/g (NIST, Hubbell and Seltzer)
const WATER = [[0.01, 5.329, 4.944], [0.015, 1.673, 1.374], [0.02, 0.8096, 0.5503], [0.03, 0.3756, 0.1557], [0.04, 0.2683, 0.06947], [0.05, 0.2269, 0.04223], [0.06, 0.2059, 0.0319], [0.08, 0.1837, 0.02597], [0.1, 0.1707, 0.02546], [0.15, 0.1505, 0.02764], [0.2, 0.137, 0.02967], [0.3, 0.1186, 0.03192], [0.4, 0.1061, 0.03279], [0.5, 0.09687, 0.03299], [0.6, 0.08956, 0.03284], [0.8, 0.07865, 0.03206], [1, 0.07072, 0.03103]];
// coherent scattering of hydrogen and oxygen, cm2/g (NIST XCOM), at the energies above
const COH_H = [2.462e-2, 1.161e-2, 6.686e-3, 3.024e-3, 1.712e-3, 1.099e-3, 7.648e-4, 4.308e-4, 2.76e-4, 1.228e-4, 6.907e-5, 3.07e-5, 1.727e-5, 1.105e-5, 7.677e-6, 4.318e-6, 2.763e-6];
const COH_O = [2.565e-1, 1.486e-1, 9.888e-2, 5.247e-2, 3.215e-2, 2.166e-2, 1.558e-2, 9.139e-3, 5.988e-3, 2.734e-3, 1.554e-3, 6.96e-4, 3.926e-4, 2.516e-4, 1.748e-4, 9.843e-5, 6.301e-5];
// Ir-192: MeV, photons per decay (LNHB)
const IR192 = [[0.2057943, 0.0334], [0.2832668, 0.00266], [0.2959565, 0.2872], [0.30845507, 0.2968], [0.31650618, 0.8275], [0.3744852, 0.00726], [0.4164688, 0.00669], [0.4680688, 0.4781], [0.4845751, 0.03189], [0.588581, 0.04517], [0.60441105, 0.082], [0.6124621, 0.0534], [0.8845365, 0.00291], [0.1363426, 0.00199]];
const ME = 0.51099895, RE2 = 7.940787e-26, NA = 6.02214076e23, Z_A = 0.55508, W_H = 0.111898, W_O = 0.888102;
const ENERGIES = WATER.map(r => r[0]);
const loglog = (ys, E) => { let i = 0; while (i < ENERGIES.length - 2 && ENERGIES[i + 1] < E) i++; const t = Math.log(E / ENERGIES[i]) / Math.log(ENERGIES[i + 1] / ENERGIES[i]); return ys[i] * Math.pow(ys[i + 1] / ys[i], t); };
// Klein-Nishina: total cross-section per electron, cm2; mean share of the energy that the electron takes
const knTotal = E => { const k = E / ME, a = 1 + 2 * k, l = Math.log(a); return 2 * Math.PI * RE2 * ((1 + k) / (k * k) * (2 * (1 + k) / a - l / k) + l / (2 * k) - (1 + 3 * k) / (a * a)); };
function knShare(E) { const k = E / ME, n = 600; let a = 0, b = 0; for (let j = 0; j < n; j++) { const c = -1 + (j + 0.5) * 2 / n, r = 1 / (1 + k * (1 - c)), q = r * r * (r + 1 / r - 1 + c * c); a += q * (1 - r); b += q; } return a / b; }
// Cosine of the cone that holds coherent scattering: (1 + cos2) over the cone, times Z2, gives the XCOM total per atom.
function coneCos(sigmaAtom, Z) { const f = sigmaAtom / (Math.PI * RE2 * Z * Z); if (f >= 8 / 3) return -1; let lo = 0, hi = 2; for (let k = 0; k < 60; k++) { const x = (lo + hi) / 2; if (2 * x - x * x + x * x * x / 3 < f) lo = x; else hi = x; } return 1 - (lo + hi) / 2; }

const NG = 3000, G0 = Math.log(0.01), DG = (Math.log(1) - G0) / NG;
export function tables(deposit, coherent) {
  const T = {}; for (const k of ['mu', 'en', 'compton', 'coherent', 'hShare', 'cosH', 'cosO']) T[k] = new Float64Array(NG + 2);
  for (let i = 0; i < NG + 2; i++) {
    const E = Math.exp(G0 + i * DG), mu = loglog(WATER.map(r => r[1]), E), kn = Math.min(mu, knTotal(E) * NA * Z_A), h = loglog(COH_H, E), o = loglog(COH_O, E), coh = Math.min(W_H * h + W_O * o, Math.max(0, mu - kn));
    T.mu[i] = mu; T.compton[i] = kn / mu; T.coherent[i] = coh / mu; T.hShare[i] = W_H * h / (W_H * h + W_O * o);
    T.cosH[i] = coneCos(h * 1.00794 / NA, 1); T.cosO[i] = coneCos(o * 15.9994 / NA, 8);
    T.en[i] = deposit === 'engine' ? kn * knShare(E) + Math.max(0, mu - kn - (coherent === 'absorb' ? 0 : coh)) : loglog(WATER.map(r => r[2]), E);
  }
  return T;
}
// xoshiro128**, its state filled by splitmix32
export function generator(seed) {
  let z = seed >>> 0; const sm = () => { z = (z + 0x9e3779b9) >>> 0; let t = z ^ (z >>> 16); t = Math.imul(t, 0x21f0aaad); t ^= t >>> 15; t = Math.imul(t, 0x735a2d97); return (t ^ (t >>> 15)) >>> 0; };
  const S = new Int32Array(4); S[0] = sm(); S[1] = sm(); S[2] = sm(); S[3] = sm() | 1;
  return () => { let a = S[0], b = S[1], c = S[2], d = S[3]; const r = Math.imul(b, 5), q = Math.imul((r << 7) | (r >>> 25), 9) >>> 0, t = b << 9; c ^= a; d ^= b; b ^= c; a ^= d; c ^= t; S[0] = a; S[1] = b; S[2] = c; S[3] = (d << 11) | (d >>> 21); return (q + 0.5) / 4294967296; };
}
// ratio e of the scattered to the incident energy (Butcher and Messel)
function knSample(k, rnd) { const e0 = 1 / (1 + 2 * k), a1 = -Math.log(e0), a2 = 0.5 * (1 - e0 * e0); for (;;) { const e = a1 > (a1 + a2) * rnd() ? Math.exp(-a1 * rnd()) : Math.sqrt(e0 * e0 + (1 - e0 * e0) * rnd()), t = (1 - e) / (k * e); if (1 - e * t * (2 - t) / (1 + e * e) >= rnd()) return e; } }

const lerp = (a, i, f) => a[i] + f * (a[i + 1] - a[i]);

// Transport. geo.start() begins a history; geo.score(x, y, z, u, v, w, mu, K) scores one ray; geo.at(x, y, z) is told of each
// interaction point and returns false when no region needs the photon any more.
export function transport(n, geo, T, rnd, coherent) {
  const cum = []; let sum = 0; for (const l of IR192) cum.push(sum += l[1]);
  for (let h = 0; h < n; h++) {
    const r = rnd() * sum; let li = 0; while (cum[li] < r) li++;
    let E = IR192[li][0], x = 0, y = 0, z = 0, w = 2 * rnd() - 1; const s = Math.sqrt(1 - w * w), ph = 2 * Math.PI * rnd(); let u = s * Math.cos(ph), v = s * Math.sin(ph);
    geo.start();
    for (;;) {
      const gx = (Math.log(E) - G0) / DG, i = gx | 0, f = gx - i, mu = lerp(T.mu, i, f);
      geo.score(x, y, z, u, v, w, mu, E * lerp(T.en, i, f));
      const L = -Math.log(rnd()) / mu; x += u * L; y += v * L; z += w * L;
      if (!geo.at(x, y, z)) break;
      const q = rnd(), pC = lerp(T.compton, i, f); let c;
      if (q < pC) { const k = E / ME, e = knSample(k, rnd); c = 1 - (1 - e) / (k * e); E *= e; if (E < 0.0101) break; }
      else if (coherent !== 'absorb' && q < pC + lerp(T.coherent, i, f)) { const lo = coherent === 'thomson' ? -1 : (rnd() < T.hShare[i] ? T.cosH[i] : T.cosO[i]); do c = lo + (1 - lo) * rnd(); while (2 * rnd() > 1 + c * c); }
      else break;
      // new direction: an orthonormal pair built on the old one
      const sn = Math.sqrt(Math.max(0, 1 - c * c)), fi = 2 * Math.PI * rnd(), a = sn * Math.cos(fi), b = sn * Math.sin(fi), sg = w >= 0 ? 1 : -1, g = -1 / (sg + w), p = u * v * g;
      const nu = a * (1 + sg * u * u * g) + b * p + c * u, nv = a * sg * p + b * (sg + v * v * g) + c * v, nw = -a * sg * u - b * v + c * w, nn = 1 / Math.sqrt(nu * nu + nv * nv + nw * nw);
      u = nu * nn; v = nv * nn; w = nw * nn;
    }
  }
}

// The bench: everything uniform along z, so the dose per cell of the x-y plane is that of a line source along z.
// Cells of 1 mm: 0..139 the layer y 0.5 to 1 cm (x -7 to 7), 140..279 the column |x| < 0.6 cm (y -7 to 7).
// Tallies: 0 unlimited water, 1 the same with the surface at y = 1 cm, 2 the 14 cm bench of water, 3 the same with the surface.
const CELLS = 280, BENCH_R = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6];
export function benchGeometry(batches) {
  const A = Array.from({ length: batches }, () => [0, 1, 2, 3].map(() => new Float64Array(CELLS))); let [c0, c1, c2, c3] = A[0], below = true, inside = true;
  const add = (c, s) => { c0[c] += s; if (below) c1[c] += s; if (inside) { c2[c] += s; if (below) c3[c] += s; } };
  // a slab q0 < q < q1 cut into 140 cells along p
  function walk(p, q, dp, dq, q0, q1, mu, K, off) {
    let ta = 0, tb = Infinity;
    if (Math.abs(dq) > 1e-12) { const a = (q0 - q) / dq, b = (q1 - q) / dq; ta = Math.max(0, Math.min(a, b)); tb = Math.max(a, b); } else if (q < q0 || q > q1) return;
    if (Math.abs(dp) > 1e-12) { const a = (-7 - p) / dp, b = (7 - p) / dp; ta = Math.max(ta, Math.min(a, b)); tb = Math.min(tb, Math.max(a, b)); } else if (p < -7 || p > 7) return;
    if (!(tb > ta)) return;
    let t = ta, e = Math.exp(-mu * t), i = Math.floor((p + dp * (ta + 1e-9) + 7) * 10); const st = dp > 0 ? 1 : -1;
    for (let g = 0; g < 200; g++) {
      let tn = Math.abs(dp) > 1e-12 ? ((dp > 0 ? i + 1 : i) / 10 - 7 - p) / dp : Infinity; if (!(tn < tb)) tn = tb;
      const e2 = tn === Infinity ? 0 : Math.exp(-mu * tn);
      if (i >= 0 && i < 140) add(off + i, K * (e - e2) / mu);
      if (tn >= tb) return; t = tn; e = e2; i += st;
    }
  }
  return { A, batch: k => { [c0, c1, c2, c3] = A[k]; }, start: () => { below = inside = true; },
    score: (x, y, z, u, v, w, mu, K) => { walk(x, y, u, v, 0.5, 1, mu, K, 0); walk(y, x, v, u, -0.6, 0.6, mu, K, 140); },
    at: (x, y) => { if (y > 1) below = false; if (Math.abs(x) > 7 || Math.abs(y) > 7) inside = false; return x * x + y * y < 1600; } };
}
// The distance bins of the page (beyondProfiles in src/mods/brachy.js): cells whose centre is within 0.25 cm of the distance.
export function benchBins() {
  const out = {}; for (const r of BENCH_R) { out['side ' + r] = []; out['down ' + r] = []; for (let i = 0; i < 140; i++) { const p = (i + 0.5) * 0.1 - 7; if (Math.abs(Math.abs(p) - r) < 0.25) out['side ' + r].push(i); if (Math.abs(-p - r) < 0.25) out['down ' + r].push(140 + i); } }
  return out;
}

// The validation: a point source in a 30 cm cube of water; rings of 3 mm round the y axis at the height of the source.
// Regions: 0 source at the centre, 1 source 2 cm under the face y = 2, 2 source 5 cm under the face y = 5.
const RING = [1, 2, 3, 4, 5, 6, 7], HALF = 0.15, FACE = [15, 2, 5];
// integral of exp(-mu t) over the part of lo < t < hi inside the cylinder of radius R round the y axis
function inCylinder(R, a, b, r2, lo, hi, mu) {
  if (a < 1e-14) { if (r2 >= R * R) return 0; } else { const q = b * b - a * (r2 - R * R); if (q <= 0) return 0; const s = Math.sqrt(q); lo = Math.max(lo, (-b - s) / a); hi = Math.min(hi, (-b + s) / a); }
  return hi > lo ? (Math.exp(-mu * lo) - (hi === Infinity ? 0 : Math.exp(-mu * hi))) / mu : 0;
}
export function cubeGeometry(batches) {
  const A = Array.from({ length: batches }, () => FACE.map(() => new Float64Array(RING.length))), alive = [true, true, true]; let cur = A[0];
  function score(x, y, z, u, v, w, mu, K) {
    let lo = 0, hi = Infinity;
    if (Math.abs(v) > 1e-12) { const a = (-HALF - y) / v, b = (HALF - y) / v; lo = Math.max(0, Math.min(a, b)); hi = Math.max(a, b); } else if (Math.abs(y) > HALF) return;
    if (!(hi > lo)) return;
    const a = u * u + w * w, b = x * u + z * w, r2 = x * x + z * z;
    // the ray's distances from the y axis inside the slab: only rings between the smallest and the largest are reached
    const far = t => r2 + 2 * b * t + a * t * t, tm = a > 1e-14 ? Math.min(hi, Math.max(lo, -b / a)) : lo, near = Math.sqrt(Math.max(0, far(tm))), most = hi === Infinity ? Infinity : Math.sqrt(Math.max(far(lo), far(hi)));
    for (let j = 0; j < RING.length; j++) {
      if (RING[j] + HALF <= near || RING[j] - HALF >= most) continue;
      const s = K * (inCylinder(RING[j] + HALF, a, b, r2, lo, hi, mu) - inCylinder(RING[j] - HALF, a, b, r2, lo, hi, mu));
      if (s > 0) for (let g = 0; g < 3; g++) if (alive[g]) cur[g][j] += s;
    }
  }
  return { A, batch: k => { cur = A[k]; }, start: () => { alive[0] = alive[1] = alive[2] = true; }, score,
    at: (x, y, z) => { const side = Math.abs(x) > 15 || Math.abs(z) > 15; let any = false; for (let g = 0; g < 3; g++) { if (side || y > FACE[g] || y < FACE[g] - 30) alive[g] = false; any = any || alive[g]; } return any; } };
}
// value and standard error (jackknife) of f(sums) from the batches; pick(batch) gives the numbers to sum
export function jackknife(A, pick, f) {
  const P = A.map(pick), n = P.length, tot = P[0].map((_, i) => P.reduce((s, p) => s + p[i], 0)), v = f(tot), d = P.map(p => f(tot.map((t, i) => t - p[i])) - v);
  const m = d.reduce((a, b) => a + b, 0) / n; return [v, Math.sqrt(d.reduce((a, b) => a + (b - m) ** 2, 0) * (n - 1) / n)];
}
const BATCHES = 24;
function run(geo, histories, seed, deposit, coherent) { const T = tables(deposit, coherent), rnd = generator(seed), per = Math.round(histories / BATCHES); for (let k = 0; k < BATCHES; k++) { geo.batch(k); transport(per, geo, T, rnd, coherent); } return per * BATCHES; }
const pm = (q, d = 4) => q[0].toFixed(d) + ' +- ' + q[1].toFixed(d);

function selfTest() {
  let bad = 0; const ok = (n, c, t) => { if (!c) bad++; console.log((c ? 'ok   ' : 'FAIL ') + n + '  ' + t); };
  // rays scored in closed form against a sum over short steps
  const R = [[0, 0, 0, 0.8, 0.3, 0.52], [3, 4, -2, -0.31, -0.77, 0.56], [-5, -6, 1, 0.6, 0.62, -0.5], [2, 0.7, 0, 0.05, 0.01, 0.99], [0.1, -3, 0.2, -0.02, 0.9, 0.43], [8, 0.9, 0, -0.9, -0.02, 0.43], [-0.3, 5, 3, 0.01, -0.99, -0.14]];
  let w1 = 0, w2 = 0; const mu = 0.12, dt = 2e-4, D = CELLS;
  for (const q of R) {
    const n = Math.hypot(q[3], q[4], q[5]), [x, y, z] = q, u = q[3] / n, v = q[4] / n, w = q[5] / n, b = benchGeometry(1), c = cubeGeometry(1), B = new Float64Array(D), C = new Float64Array(RING.length);
    b.start(); b.score(x, y, z, u, v, w, mu, 1); c.start(); c.score(x, y, z, u, v, w, mu, 1);
    for (let t = dt / 2; t < 60; t += dt) { const X = x + u * t, Y = y + v * t, Z = z + w * t, e = Math.exp(-mu * t) * dt, rho = Math.hypot(X, Z); if (Y > 0.5 && Y < 1 && Math.abs(X) < 7) B[Math.floor((X + 7) * 10)] += e; if (Math.abs(X) < 0.6 && Math.abs(Y) < 7) B[140 + Math.floor((Y + 7) * 10)] += e; if (Math.abs(Y) < HALF) RING.forEach((r, j) => { if (Math.abs(rho - r) < HALF) C[j] += e; }); }
    for (let i = 0; i < D; i++) w1 = Math.max(w1, Math.abs(B[i] - b.A[0][0][i])); for (let j = 0; j < RING.length; j++) w2 = Math.max(w2, Math.abs(C[j] - c.A[0][0][j]));
  }
  ok('ray scoring in the bench cells against a step sum', w1 < 5e-4, 'largest difference ' + w1.toExponential(1) + ' cm'); ok('ray scoring in the rings against a step sum', w2 < 5e-4, 'largest difference ' + w2.toExponential(1) + ' cm');
  const rnd = generator(5); for (const E of [0.06, 0.3165]) { const n = 400000; let s = 0, s2 = 0; for (let i = 0; i < n; i++) { const e = 1 - knSample(E / ME, rnd); s += e; s2 += e * e; } const m = s / n, se = Math.sqrt((s2 / n - m * m) / n), q = knShare(E); ok('Klein-Nishina sampling at ' + E + ' MeV: mean energy share of the electron against quadrature', Math.abs(m - q) < 4 * se, m.toFixed(5) + ' +- ' + se.toFixed(5) + ' against ' + q.toFixed(5)); }
  console.log(bad ? bad + ' failed' : 'all checks passed'); return bad;
}
function zehtabian(histories, seed) {
  const geo = cubeGeometry(BATCHES), n = run(geo, histories, seed, 'nist', 'cone'), J = r => RING.indexOf(r);
  const PUB = { 1: { 2: 0.97, 3: 2.37, 4: 3.91, 5: 5.78, 6: 7.63, 7: 9.61 }, 2: { 2: 0.29, 3: 0.70, 4: 1.19, 5: 1.79, 6: 2.44, 7: 3.20 } }, TOL = 0.3; let bad = 0;
  console.log('ref_line_photon zehtabian: ' + n + ' histories, seed ' + seed + ', deposit nist, coherent cone');
  console.log('Point Ir-192 source in a 30 cm cube of water; deficit of g(r), 100 (1 - g/g_centre), g normalised at 1 cm, sideways at the depth of the source.');
  for (const [g, name, gate] of [[1, 'V(28,2) source 2 cm under the face', true], [2, 'V(25,5) source 5 cm under the face', false]]) for (const r of [2, 3, 4, 5, 6, 7]) {
    const q = jackknife(geo.A, b => [b[g][J(r)], b[0][J(r)], b[g][J(1)], b[0][J(1)]], s => 100 * (1 - s[0] / s[1] / (s[2] / s[3]))), d = q[0] - PUB[g][r], rule = gate && r <= 5; if (rule && Math.abs(d) > TOL) bad++;
    console.log((rule ? (Math.abs(d) <= TOL ? 'ok   ' : 'FAIL ') : 'info ') + name + ', r ' + r + ' cm: deficit ' + pm(q, 2) + ' %, published ' + PUB[g][r].toFixed(2) + ' %, difference ' + (d >= 0 ? '+' : '') + d.toFixed(2)); }
  console.log(bad ? 'validation FAILED (' + bad + ' of 4 outside ' + TOL + ' percentage points)' : 'validation passed: 4 of 4 within ' + TOL + ' percentage points (V(28,2), 2 to 5 cm)'); return bad;
}
function bench(histories, seed, deposit, coherent) {
  const geo = benchGeometry(BATCHES), n = run(geo, histories, seed, deposit, coherent), bins = benchBins(), sum = (a, s) => s.reduce((p, i) => p + a[i], 0), rat = (h, u, s) => jackknife(geo.A, b => [sum(b[h], s), sum(b[u], s)], t => t[0] / t[1]);
  console.log('ref_line_photon bench: ' + n + ' histories, seed ' + seed + ', deposit ' + deposit + ', coherent ' + coherent);
  console.log('Line source of Ir-192 along z, 1 cm under the surface. side: top 5 mm, distance sideways; down: straight below the source.');
  for (const k of Object.keys(bins)) if (!k.endsWith('.5')) console.log(k + ' cm: surface/water in the 14 cm bench ' + pm(rat(3, 2, bins[k])) + '; in unlimited water ' + pm(rat(1, 0, bins[k])) + '; bench with surface / unlimited water ' + pm(rat(3, 0, bins[k])) + '; bench water / unlimited water ' + pm(rat(2, 0, bins[k])));
  console.log('PROFILE ' + JSON.stringify({ histories: n, seed, deposit, coherent, bins: Object.fromEntries(Object.keys(bins).map(k => [k, rat(3, 2, bins[k]).map(q => +q.toFixed(5))])) }));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [mode, n, seed, deposit = 'engine', coherent = 'cone'] = process.argv.slice(2), t0 = Date.now(); let bad = 0;
  if (mode === 'test') bad = selfTest();
  else if (mode === 'zehtabian' && +n > 0 && +seed > 0) bad = zehtabian(+n, +seed);
  else if (mode === 'bench' && +n > 0 && +seed > 0 && ['nist', 'engine'].includes(deposit) && ['cone', 'thomson', 'absorb'].includes(coherent)) bench(+n, +seed, deposit, coherent);
  else { console.log('usage: see the head of this file'); bad = 1; }
  if (mode !== 'test') { const c = process.cpuUsage(); console.log('time ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s, processor time ' + ((c.user + c.system) / 1e6).toFixed(0) + ' s'); }
  process.exit(bad ? 1 : 0);
}
