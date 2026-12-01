// On-axis photon spectrum of a generic linac head, computed with the engine itself.
// node tools/spectrum.mjs <E0 MeV> <tungsten cm> <copper cm> <filter material|none> <filter cm> <electrons> <seed>
// Prints one JSON line: { E0, bins: [counts in 100 equal bins up to 1.02 E0], n, photons, seconds }.
// Geometry (a 1 mm wide electron beam, everything a slab across the axis):
//   target at 1 cm: tungsten, then copper; flattening filter slab starting 10 cm from the target;
//   scoring plane 20 cm from the target, within 2.5 cm of the axis and within 7 degrees of its direction.
// Electrons are followed down to 0.5 MeV: below that they radiate almost nothing that leaves the target.
import '../src/engine.js';
const B = globalThis.BeamEngine;
const ID = Object.fromEntries(B.MATS.map(m => [m.key, m.index]));
const [E0, tW, tCu, ffMat, tFF, nEl, seed] = [+process.argv[2], +process.argv[3], +process.argv[4], process.argv[5], +process.argv[6], +process.argv[7], +process.argv[8]];
const h = 0.05, nx = 440, ny = 120, yc = ny * h / 2, W = B.createWorld(nx, ny, h);
const slab = (key, x0, x1) => { for (let iy = 0; iy < ny; iy++) for (let ix = Math.round(x0 / h); ix < Math.round(x1 / h); ix++) W.mat[iy * nx + ix] = ID[key]; };
slab('tungsten', 1, 1 + tW); slab('copper', 1 + tW, 1 + tW + tCu);
if (ffMat !== 'none') slab(ffMat, 11, 11 + tFF);
for (let iy = 0; iy < ny; iy++) for (let ix = Math.round(21 / h); ix < nx; ix++) {
  W.mat[iy * nx + ix] = B.COL;
  if (Math.abs((iy + 0.5) * h - yc) < 2.5) W.reg[iy * nx + ix] = 1;
}
W.cspecMax = E0 * 1.02; W.cspecU = Math.cos(7 * Math.PI / 180); W.ecut = 0.5;
B.seed(seed);
const t0 = performance.now();
B.run(W, { q: -1, E: E0, x: 0.5, y: yc, width: 0.1 }, nEl);
const bins = Array.from(W.cspec.subarray(2 * B.NCS, 3 * B.NCS));
console.log(JSON.stringify({ E0, tW, tCu, ffMat, tFF, n: nEl, photons: bins.reduce((a, b) => a + b, 0), seconds: (performance.now() - t0) / 1000, bins }));
