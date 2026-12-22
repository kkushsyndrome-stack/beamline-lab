// Orbit diameters, proton sag, 90 degree bend and field-free hashes for one engine.
//   node validation/runs/2026-12-22/b1/measure_orbits.mjs [path to an engine.js]      (run from lab; default src/engine.js)
import { createHash } from 'node:crypto';
import { loadEngine } from './load_engine.mjs';
const B = await loadEngine(process.argv[2], false), ID = Object.fromEntries(B.MATS.map((m, i) => [m.key, i]));
const f = (x, n = 7) => Number(x).toPrecision(n), hash = a => createHash('sha256').update(Buffer.from(a.buffer)).digest('hex').slice(0, 16);
function orbit(q, E, Bz, mass, seed) {
  const W = B.createWorld(160, 120, 0.25); W.bz.fill(Bz);
  let xmin = Infinity, xmax = -Infinity, ymin = Infinity, ymax = -Infinity;
  W.trace = (qq, x0, y0, x1, y1) => { xmin = Math.min(xmin, x0, x1); xmax = Math.max(xmax, x0, x1); ymin = Math.min(ymin, y0, y1); ymax = Math.max(ymax, y0, y1); };
  B.seed(seed); B.run(W, { q, E, x: 20, y: 15, width: 0 }, 1);
  const p = Math.sqrt(E * (E + 2 * mass)); return { dx: xmax - xmin, dy: ymax - ymin, r: p / (B.KAPPA * Math.abs(Bz)) };
}
for (const seed of [6, 7]) {
  const a = orbit(-1, 6, 1.5, B.ME, seed), b = orbit(1, 6, 1.5, B.ME, seed), c = orbit(2, 150, 3, B.MP, seed), sag = c.r - Math.sqrt(c.r * c.r - 400);
  console.log(`orbit seed ${seed} (1 history, 6 MeV, 1.5 T, start (20,15)): e- x ${f(a.dx)} y ${f(a.dy)} (2r ${f(2 * a.r)}); e+ x ${f(b.dx)} y ${f(b.dy)}; p 150 MeV 3 T sag ${f(c.dy)} (analytic ${f(sag)})`);
}
{ const E6 = 6, Bz = -1.0, r = Math.sqrt(E6 * (E6 + 2 * B.ME)) / B.KAPPA, W = B.createWorld(160, 120, 0.25);
  for (let iy = 0; iy < 120; iy++) for (let ix = 0; ix < 160; ix++) if (ix * 0.25 >= 10 && (iy + 0.5) * 0.25 > 20 - r) W.bz[iy * 160 + ix] = Bz;
  for (let ix = 0; ix < 160; ix++) { W.mat[ix] = B.COL; W.reg[ix] = 1; }
  B.seed(7); B.run(W, { q: -1, E: E6, x: 0.01, y: 20, width: 0 }, 2000);
  console.log('90 degree bend (seed 7, 2000 histories): fraction', f(B.reading(W, 1, 2).mean / E6, 9)); }
{ const W = B.createWorld(160, 100, 0.25); W.mat.fill(ID.water); for (let i = 0; i < 160 * 100; i++) if (i % 160 >= 48 && i % 160 < 68) W.mat[i] = ID.air;
  B.seed(5); B.run(W, [{ q: 0, E: 2, x: 0.01, y: 12.5, width: 6 }, { q: -1, E: 6, x: 0.01, y: 12.5, width: 0 }, { q: 1, E: 3, iso: true, x: 20, y: 12.5 }], 20000);
  console.log('field-free water/air scene (seed 5, 3 sources, 20000 histories each): edep', hash(W.edep), 'cur', hash(W.cur), 'lost', W.lost); }
{ const W = B.createWorld(160, 100, 0.25); W.mat.fill(ID.water);
  B.seed(8); B.run(W, [{ q: -1, E: 10, x: 0.01, y: 12.5, width: 0 }, { q: 2, E: 100, x: 0.01, y: 12.5, width: 0 }], 3000);
  console.log('field-free water electron+proton (seed 8, 3000 histories each): edep', hash(W.edep), 'lost', W.lost); }
