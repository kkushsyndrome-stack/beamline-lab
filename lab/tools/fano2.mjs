// Fano test at several energies and step limits, with the dose in water away from the cavity as a second reference.
// node tools/fano2.mjs <thMax>
import '../src/engine.js';
const B = globalThis.BeamEngine;
const M = Object.fromEntries(B.MATS.map(m => [m.key, m]));
const f = (x, n = 4) => Number(x).toPrecision(n);
const thMax = +(process.argv[2] || 0.3);
function fill(W, key, x0, x1) { const id = M[key].index; for (let iy = 0; iy < W.ny; iy++) for (let ix = 0; ix < W.nx; ix++) { const x = (ix + 0.5) * W.h; if (x >= x0 && x < x1) W.mat[iy * W.nx + ix] = id; } }
function region(W, r, x0, x1) { for (let iy = 0; iy < W.ny; iy++) for (let ix = 0; ix < W.nx; ix++) { const x = (ix + 0.5) * W.h; if (x >= x0 && x < x1) W.reg[iy * W.nx + ix] = r; } }
function massIn(W, r) { let m = 0; for (let i = 0; i < W.reg.length; i++) if (W.reg[i] === r) m += B.MATS[W.mat[i]].rho * W.h * W.h; return m; }
function doseIn(W, r) { const a = B.reading(W, r, 0), m = massIn(W, r); return { mean: a.mean / m, err: a.err / m }; }
console.log('thMax', thMax);
for (const [E, gap, h, n, wall] of [[0.3, 0.2, 0.025, 3000000, 0.3], [0.6, 0.2, 0.025, 2000000, 0.5], [1, 0.2, 0.025, 2000000, 0.7], [2, 0.2, 0.025, 1200000, 1.3], [3, 0.2, 0.025, 900000, 1.9]]) {
  const range = B.tab(M.water.range, E);
  const nx = Math.round((2 * wall + gap) / h), W = B.createWorld(nx, 20, h);
  fill(W, 'water', 0, Infinity); fill(W, 'vapour', wall, wall + gap);
  W.mirrorY = true; W.thMax = thMax;
  const d = Math.min(0.15, range / 2);
  region(W, 1, wall, wall + gap);
  region(W, 2, wall - d, wall); region(W, 3, wall + gap, wall + gap + d);                 // water touching the gas
  region(W, 4, wall - 2 * d, wall - d); region(W, 5, wall + gap + d, wall + gap + 2 * d);   // water one layer further away
  B.seed(31); const t0 = performance.now(); B.run(W, { q: -1, E, fano: true }, n);
  const g = doseIn(W, 1), near = (doseIn(W, 2).mean + doseIn(W, 3).mean) / 2, far = (doseIn(W, 4).mean + doseIn(W, 5).mean) / 2;
  console.log(`${E} MeV (range ${f(range, 3)} cm): gas/near ${f(g.mean / near)}  gas/far ${f(g.mean / far)}  near/far ${f(near / far)}  +- ${f(g.err / g.mean, 2)}  ${Math.round(n / ((performance.now() - t0) / 1000))}/s`);
}
