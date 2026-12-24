// Cobalt-60, like for like with a published table: an infinitely wide parallel beam on deep water.
//   node tools/co60_broad.mjs [--n 3000000] [--seed 61001] [--spectrum lines|unit]
//   node tools/co60_broad.mjs --norm          prints and judges the free-air normalisation only (no Monte Carlo)
// The bench's top and bottom edges are mirrors (world.mirrorY), so the slab of water, 50 cm deep, is infinitely wide.
// Quantity: a tissue-air ratio, TAR(d) = dose to water at depth d / dose to a small mass of water in free air at the
// same place in the same beam. A parallel beam has no inverse-square term, so the two are at the same fluence.
//   Dose at d: energy deposited per gram in the cells within 1 cm of d, per photon per cm2.
//   Dose in free air: fluence x E x mu_en/rho of water, worked out here without random numbers from the engine's OWN
//   photon tables (Klein-Nishina mean transfer, photoelectric, pair) and its own radiative losses, so an error of the
//   photon data common to both cancels. The NIST table gives a second value for comparison.
//   A real buildup cap or small mass is thick enough for charged-particle equilibrium and weakens the beam a little:
//   k = 0.985 for cobalt-60 (IAEA handbook 2005, section 6.2, p. 166). Both forms are printed; the rule is for both.
// Reference: AAPM Report 17 (1986), Table 4, p. 23, 122 x 122 cm: 1.02 and 1.02 at 5 cm, 0.89 and 0.89 at 10 cm,
// 0.77 and 0.75 at 15 cm, and 1.07 and 1.09 at 0.6 cm (Faw and Glenn; Van Dyk et al., extrapolated). The mean of the two is
// used. Page 17 of the report advises against tissue-air ratios for such fields: scatter from the room raises the reading in
// air. So the dose relative to that at 0.6 cm is judged too: it needs no dose in air and no k.
// Rule (fixed before the run), all three parts:
//   1. the engine's own free-air dose within 1 % of the one from the NIST table;
//   2. the tissue-air ratio within 2 % at 5 and 10 cm and 3 % at 15 cm, with either form of the free-air dose;
//   3. the ratio to the value at 0.6 cm within the same 2, 2 and 3 %.
// The dose at 0.6 cm is the mean from 0.375 to 0.875 cm.
// Standard error: from ten equal batches.  --spectrum unit: a sensitivity run with the spectrum of a real unit.
globalThis.window = globalThis;
await import('../src/engine.js');
const B = globalThis.BeamEngine, ME = B.ME, M = B.MATS.find(m => m.key === 'water');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const N = +arg('n', 3000000), seed = +arg('seed', 61001), spectrum = arg('spectrum', 'lines'), NB = 10, K = 0.985;
const REF = [[5, 1.02, 2], [10, 0.89, 2], [15, 0.76, 3]], REF06 = 1.08, TOLAIR = 1;

// Photon fluence spectrum: the program's cobalt-60 (two lines), or the 10 x 10 cm2 on-axis spectrum of a teletherapy unit
// (Mora, Maio and Rogers 1999, Med Phys 26, Table I: top of bin in MeV, fluence per MeV; the two lines share their bins).
const UNIT = '.05 6.6e-8;.1 3.36e-7;.15 3.324e-6;.2 5.67e-6;.25 8.778e-6;.3 7.41e-6;.35 5.952e-6;.4 5.64e-6;.45 5.118e-6;.5 5.784e-6;.55 4.14e-6;.6 4.002e-6;.65 4.338e-6;.7 3.804e-6;.75 3.834e-6;.8 3.768e-6;.85 3.672e-6;.9 3.852e-6;.95 3.6e-6;1 3.684e-6;1.05 3.168e-6;1.1 3.696e-6;1.175 1.128e-4;1.2 1.434e-6;1.25 1.86e-6;1.335 1.131e-4';
let lines = [[1.173, 1, 0], [1.332, 1, 0]];
if (spectrum === 'unit') {
  const b = UNIT.split(';').map(s => s.split(' ').map(Number));
  lines = b.map(([t, p], i) => { const lo = i ? b[i - 1][0] : 0; return [t === 1.175 ? 1.173 : t === 1.335 ? 1.332 : 0.5 * (lo + t), p * (t - lo), 0]; });
}

// ---- dose to a small mass of water in free air, per photon per cm2 (MeV/g) ----
const simpson = (f, a, b, n = 400) => { const h = (b - a) / n; let s = f(a) + f(b); for (let i = 1; i < n; i++) s += (i % 2 ? 4 : 2) * f(a + i * h); return s * h / 3; };
const gT = T => B.tab(M.sRad, T) / (B.tab(M.sRad, T) + B.tab(M.sColE, T));
const yieldOf = T => T > 0.002 ? simpson(gT, 0.001, T, 60) / T : 0;              // share of T radiated while slowing down
function freeAir(E) {
  const k = E / ME, kn = c => { const p = 1 / (1 + k * (1 - c)); return p * p * (p + 1 / p - 1 + c * c); }, T = c => E * (1 - 1 / (1 + k * (1 - c)));
  const tot = simpson(kn, -1, 1), col = simpson(c => kn(c) * T(c) * (1 - yieldOf(T(c))), -1, 1) / tot;
  const mu = M.muX(E) / M.rho, pC = M.pCx(E), pP = M.pPx(E), pR = M.pRx(E), pairT = Math.max(0, E - 2 * ME);
  return mu * (pC * col + pP * pairT * (1 - yieldOf(pairT / 2)) + (1 - pC - pP - pR) * E * (1 - yieldOf(E)));
}
const wsum = lines.reduce((s, l) => s + l[1], 0), mean = f => lines.reduce((s, l) => s + l[1] * f(l[0]), 0) / wsum;
const D0 = mean(freeAir), D0nist = mean(E => E * M.muEn(E));
console.log(`free air (${spectrum}): engine's own ${D0.toFixed(6)} MeV/g per photon/cm2, NIST mu_en/rho ${D0nist.toFixed(6)}, engine/NIST ${(D0 / D0nist).toFixed(4)}`);
const airOk = Math.abs(D0 / D0nist - 1) <= TOLAIR / 100;
console.log(`free air, engine against NIST: tolerance ${TOLAIR} %: ${airOk ? 'inside' : 'OUTSIDE'}`);
if (process.argv.includes('--norm')) process.exit(airOk ? 0 : 1);

// ---- the run ----
const h = 0.125, nx = 400, ny = 8, W = B.createWorld(nx, ny, h);
W.mat.fill(B.MATS.indexOf(M)); W.mirrorY = true;
B.seed(seed);
const t0 = performance.now(), per = Math.round(N / NB), batch = [];
let prev = new Float64Array(nx);
for (let b = 0; b < NB; b++) {
  B.run(W, { q: 0, lines, x: 0.0001, y: ny * h / 2, width: ny * h }, per);
  const d = new Float64Array(nx);
  for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) d[ix] += W.edep[iy * nx + ix];
  batch.push(Array.from(d, (v, i) => (v - prev[i]) / (per * h * M.rho)));         // MeV/g per photon/cm2: the beam is ny h wide and 1 cm deep
  prev = d;
}
const stat = v => { const m = v.reduce((a, b) => a + b, 0) / v.length; return [m, Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1) / v.length)]; };
const band = (r, a, b) => { let s = 0, n = 0; for (let i = Math.round(a / h); i < Math.round(b / h); i++) { s += r[i]; n++; } return s / n; };
const deep = (r, d) => band(r, d - 1, d + 1), top = r => band(r, 0.375, 0.875);
console.log(`cobalt-60 broad beam (${spectrum}): water 50 cm deep, mirrored edges, ${per * NB} histories in ${NB} batches, seed ${seed}  (${((performance.now() - t0) / 1000).toFixed(0)} s)`);
const s = x => (x < 0 ? '-' : '+') + Math.abs(x).toFixed(1) + ' %';
const [m06, e06] = stat(batch.map(top)), t06 = m06 / D0;
console.log(`TAR ${spectrum} 0.6 cm: ${t06.toFixed(3)} +- ${(e06 / D0).toFixed(3)}; with k = ${K}: ${(t06 / K).toFixed(3)}; reference ${REF06.toFixed(3)} (${s(100 * (t06 / REF06 - 1))}, with k ${s(100 * (t06 / K / REF06 - 1))}); not judged`);
let bad = airOk ? 0 : 1;
for (const [d, ref, tol] of REF) {
  const [m, e] = stat(batch.map(r => deep(r, d))), a = m / D0, c = a / K, dev = x => 100 * (x / ref - 1), ok = Math.abs(dev(a)) <= tol && Math.abs(dev(c)) <= tol;
  if (!ok) bad++;
  console.log(`TAR ${spectrum} ${d} cm: ${a.toFixed(3)} +- ${(e / D0).toFixed(3)}; with k = ${K}: ${c.toFixed(3)}; with NIST mu_en/rho: ${(m / D0nist).toFixed(3)}; reference ${ref.toFixed(3)} (${s(dev(a))}, with k ${s(dev(c))}); tolerance ${tol} %: ${ok ? 'inside' : 'OUTSIDE'}`);
}
for (const [d, ref, tol] of REF) {
  // error of the ratio from the batches: both doses come from the same histories
  const m = stat(batch.map(r => deep(r, d)))[0] / m06, e = stat(batch.map(r => deep(r, d) / m06 - m * top(r) / m06))[1], rr = ref / REF06, dev = 100 * (m / rr - 1), ok = Math.abs(dev) <= tol;
  if (!ok) bad++;
  console.log(`dose ${spectrum} ${d} cm over 0.6 cm: ${m.toFixed(3)} +- ${e.toFixed(3)}; reference ${rr.toFixed(3)} (${s(dev)}); tolerance ${tol} %: ${ok ? 'inside' : 'OUTSIDE'}`);
}
console.log(spectrum === 'lines' ? (bad ? bad + ' comparison(s) outside the tolerance' : 'all seven comparisons inside the tolerance') : 'sensitivity run: not judged by the rule');
process.exit(spectrum === 'lines' && bad ? 1 : 0);
