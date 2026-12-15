// D-01 check: electron backscatter from thick slabs, the setup the Data page states
// (1 MeV electrons, normal incidence, thick slab, 60 000 histories each).
// Counted: electrons (q = -1, primaries and delta rays) whose step ends on the world's front face (x = 0)
// moving back towards the source. World 100 x 100 cells of 0.01 cm; vacuum 0 to 0.05 cm, slab 0.05 to 1 cm.
// Run from lab:  node validation/runs/2026-12-15/d01/backscatter.mjs
import '../../../../src/engine.js';
const B = globalThis.BeamEngine;
const M = Object.fromEntries(B.MATS.map(m => [m.key, m]));
const n = 60000, page = { graphite: 0.009, aluminium: 0.062, copper: 0.181, lead: 0.37 };
const t0 = performance.now();
for (const key of Object.keys(page)) {
  const W = B.createWorld(100, 100, 0.01), id = M[key].index;
  for (let iy = 0; iy < W.ny; iy++) for (let ix = 5; ix < W.nx; ix++) W.mat[iy * W.nx + ix] = id;
  let back = 0;
  W.trace = (q, x, y, xn, yn) => { if (q === -1 && xn <= 1e-12 && xn < x) back++; };
  B.seed(1);
  B.run(W, { q: -1, E: 1, x: 0.001, y: 0.5, width: 0 }, n);
  const f = back / n, se = Math.sqrt(f * (1 - f) / n);
  console.log(`${key.padEnd(10)} backscattered electrons per incident electron ${f.toFixed(4)} +- ${se.toFixed(4)}  (Data page ${page[key]})`);
}
console.log(`wall ${((performance.now() - t0) / 1000).toFixed(1)} s`);
