// Fano test and electron depth-dose probes, for tuning the electron step. node tools/fano.mjs [thMax]
import '../src/engine.js';
const B = globalThis.BeamEngine;
const M = Object.fromEntries(B.MATS.map(m => [m.key, m]));
const f = (x, n = 4) => Number(x).toPrecision(n);
const thMax = process.argv[2] ? +process.argv[2] : 0.3;
function fill(W, key, x0, x1) { const id = M[key].index; for (let iy = 0; iy < W.ny; iy++) for (let ix = 0; ix < W.nx; ix++) { const x = (ix + 0.5) * W.h; if (x >= x0 && x < x1) W.mat[iy * W.nx + ix] = id; } }
function region(W, r, x0, x1) { for (let iy = 0; iy < W.ny; iy++) for (let ix = 0; ix < W.nx; ix++) { const x = (ix + 0.5) * W.h; if (x >= x0 && x < x1) W.reg[iy * W.nx + ix] = r; } }
function massIn(W, r) { let m = 0; for (let i = 0; i < W.reg.length; i++) if (W.reg[i] === r) m += B.MATS[W.mat[i]].rho * W.h * W.h; return m; }
function doseIn(W, r) { const a = B.reading(W, r, 0), m = massIn(W, r); return { mean: a.mean / m, err: a.err / m }; }
function fano(E, gap, h, n) {
  const nx = Math.round((1.4 + gap) / h), W = B.createWorld(nx, 40, h);
  fill(W, 'water', 0, Infinity); fill(W, 'vapour', 0.7, 0.7 + gap);
  W.mirrorY = true; W.thMax = thMax;
  region(W, 1, 0.7, 0.7 + gap); region(W, 2, 0.55, 0.7); region(W, 3, 0.7 + gap, 0.85 + gap);
  B.seed(25); const t0 = performance.now(); B.run(W, { q: -1, E, fano: true }, n);
  const g = doseIn(W, 1), a = doseIn(W, 2), b = doseIn(W, 3), w = (a.mean + b.mean) / 2;
  const ratio = g.mean / w, err = ratio * Math.hypot(g.err / g.mean, Math.hypot(a.err, b.err) / 2 / w);
  return `${f(ratio)} +- ${f(err, 2)}  (${Math.round(n / ((performance.now() - t0) / 1000))}/s)`;
}
console.log('thMax', thMax);
for (const [E, gap, h, n] of [[1, 0.2, 0.025, 1000000], [1, 0.2, 0.05, 1000000], [1, 0.2, 0.1, 1000000], [0.3, 0.2, 0.025, 1000000], [3, 0.2, 0.025, 600000]])
  console.log(`Fano ${E} MeV, gap ${gap} cm, cells ${h * 10} mm: gas/wall ${fano(E, gap, h, n)}`);

// electron depth dose in water, broad parallel beam, fine depth bins; reference: E0 = 0.656 + 2.059 R50 + 0.022 R50^2
function r50ref(E) { const a = 0.022, b = 2.059, c = 0.656 - E; return (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a); }
for (const E of [4, 6, 10, 15, 20]) {
  const h = 0.05, nx = Math.round((0.62 * E + 1) / h), W = B.createWorld(nx, 40, h);
  W.mat.fill(M.water.index); W.mirrorY = true; W.thMax = thMax;
  B.seed(2); const n = 40000, t0 = performance.now(); B.run(W, { q: -1, E, x: 1e-6, y: 1, width: 2 }, n);
  const d = new Float64Array(nx);
  for (let iy = 0; iy < W.ny; iy++) for (let ix = 0; ix < nx; ix++) d[ix] += W.edep[iy * nx + ix];
  // smooth the maximum over five bins
  let max = 0, imax = 0;
  for (let i = 2; i < nx - 2; i++) { const v = (d[i - 2] + d[i - 1] + d[i] + d[i + 1] + d[i + 2]) / 5; if (v > max) { max = v; imax = i; } }
  const at = fr => { for (let i = imax; i < nx - 1; i++) if (d[i + 1] < fr * max) return (i + 0.5 + (d[i] - fr * max) / (d[i] - d[i + 1])) * h; return NaN; };
  const r50 = at(0.5), r80 = at(0.8), r20 = at(0.2), surf = (d[0] + d[1]) / 2 / max;
  console.log(`${E} MeV electrons: R100 ${f((imax + 0.5) * h, 3)}  R80 ${f(r80, 3)}  R50 ${f(r50, 4)} (reference ${f(r50ref(E), 4)}, ${((r50 / r50ref(E) - 1) * 100).toFixed(1)}%)  R20 ${f(r20, 3)}  surface ${f(surf * 100, 3)}%  ${Math.round(n / ((performance.now() - t0) / 1000))}/s`);
}
