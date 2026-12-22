// Steps that stay off the exact helix, and the exit angle from a field half-plane at grazing incidence.
//   node validation/runs/2026-12-22/b1/measure_residuals.mjs [path to an engine.js]   (run from lab; default src/engine.js)
import { loadEngine } from './load_engine.mjs';
let pend = null;
globalThis.__H = (kap, t, u, v) => { pend = { kap, t, u, v }; };
const B = await loadEngine(process.argv[2], true), h = 0.25, E = 3, R = Math.sqrt(E * (E + 2 * B.ME)) / (B.KAPPA * 0.5);
// 1. 1000 histories of a 3 MeV electron in vacuum at 0.5 T, from random points of a 20 x 20 cell block, in random directions (seed 4):
// every step against the chord of the exact helix of the same path and tangent
{
  let steps = 0, bad = 0, worst = 0;
  const W = B.createWorld(160, 100, h); W.bz.fill(0.5);
  W.trace = (qq, x0, y0, x1, y1) => {
    if (!pend) return; const p = pend; pend = null; if (p.t === 0) return;
    const a = 0.5 * p.kap * p.t, ff = 2 * Math.sin(a) / p.kap, dx = ff * (p.u * Math.cos(a) + p.v * Math.sin(a)), dy = ff * (p.v * Math.cos(a) - p.u * Math.sin(a));
    const e = Math.hypot(x1 - x0 - dx, y1 - y0 - dy); steps++; if (e > 1e-3) bad++; if (e > worst) worst = e;
  };
  B.seed(4);
  for (let k = 0; k < 1000; k++) { const ix = 70 + ((B.rand() * 20) | 0), iy = 40 + ((B.rand() * 20) | 0), x = (ix + B.rand()) * h, y = (iy + B.rand()) * h, an = 2 * Math.PI * B.rand(); B.run(W, { q: -1, E, x, y, angle: an }, 1); }
  console.log(`1000 vacuum histories (seed 4), ${steps} steps: steps more than 1e-3 cm off the exact helix ${bad}; worst step ${worst.toExponential(2)} cm`);
}
// 2. grazing entry into, and exit from, the half-plane y >= 12.5 cm (-0.5 T), from 200 start positions across a cell
function run(x0, y0, angle) {
  const W = B.createWorld(160, 100, h); for (let i = 50 * 160; i < 160 * 100; i++) W.bz[i] = -0.5;
  let last = null; W.trace = (q, a, b, c, d) => { if (c !== a || d !== b) last = [a, b, c, d]; };
  B.seed(9); B.run(W, { q: -1, E, x: x0, y: y0, width: 0, angle }, 1);
  return Math.atan2(last[3] - last[1], last[2] - last[0]);
}
for (const th of [0.003, 0.01, 0.03]) {
  let bad = 0, worst = 0;
  for (let k = 0; k < 200; k++) { const xc = 15 + h * (k + 0.5) / 200, e = Math.abs(run(xc - 10, 12.5 - 10 * Math.tan(th), th) + th); if (e > 0.005) bad++; worst = Math.max(worst, e); }
  console.log(`entry at ${th} rad: ${bad} of 200 crossing positions off by more than 0.005 rad, worst ${worst.toFixed(4)} rad`);
}
for (const d of [1e-5, 1e-4, 1e-3]) {
  let bad = 0, worst = 0; const truth = -Math.acos(1 - d / R);
  for (let k = 0; k < 200; k++) { const e = Math.abs(run(5 + h * (k + 0.5) / 200, 12.5 + d, 0) - truth); if (e > 0.005) bad++; worst = Math.max(worst, e); }
  console.log(`exit from d = ${d} cm: ${bad} of 200 start positions off by more than 0.005 rad, worst ${worst.toFixed(4)} rad`);
}
