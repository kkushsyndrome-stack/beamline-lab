// How often the on-edge branch is entered, in the Orbits lab and the ERE lab (needs an engine with the branch).
//   node validation/runs/2026-12-22/b1/measure_frequency.mjs [path to an engine.js]   (run from lab; default src/engine.js)
import { loadEngine } from './load_engine.mjs';
let bcT = 0, bcP = 0, bcI = 0;
globalThis.__B = n => { if (n > 0) bcI++; else if (n === 0) bcP++; else bcT++; };
const B = await loadEngine(process.argv[2], true), ID = Object.fromEntries(B.MATS.map((m, i) => [m.key, i])), f = (x, n = 3) => Number(x).toPrecision(n);
function scene(name, W, beam, n, seed) {
  let ch = 0; W.trace = q => { if (q !== 0) ch++; };
  B.seed(seed); let hits = 0;
  for (let i = 0; i < n; i++) { const b0 = bcI + bcP; B.run(W, beam, 1); if (bcI + bcP > b0) hits++; }
  console.log(`${name}: seed ${seed}, ${n} histories, charged chords ${ch}, branch entered ${bcI + bcP + bcT} times: tangent into the cell ${bcI}, parallel ${bcP}, out of the cell (plain crossing) ${bcT}; histories with an into-the-cell or parallel entry ${hits} (${f(100 * hits / n)} %)`);
  bcT = bcP = bcI = 0;
}
{ const W = B.createWorld(160, 100, 0.25); W.bz.fill(0.5); scene('Orbits (iso e- 3 MeV from the corner (20, 12.5), vacuum, 0.5 T)', W, { q: -1, E: 3, iso: true, x: 20, y: 12.5 }, 2000, 1); }
for (const bz of [1.5, 0.35]) { const W = B.createWorld(160, 100, 0.25); W.mat.fill(ID.water); W.bz.fill(bz);
  for (let iy = 0; iy < 100; iy++) for (let ix = 48; ix < 68; ix++) W.mat[iy * 160 + ix] = ID.air;
  scene(`ERE ${bz} T (2 MeV photons, point source SSD 100, width 6, water with a 5 cm air gap)`, W, { q: 0, E: 2, x: 0.01, y: 12.5, width: 6, pt: { x: 0.01 - 100, y: 12.5 } }, 20000, 2); }
