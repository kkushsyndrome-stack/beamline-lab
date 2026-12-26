// node speed.mjs <lab>: CPU seconds to load, and per run: 6 MeV in water, 120 keV in water, 70 to 100 keV in lead and tungsten (cells with an edge)
import { readFileSync } from 'node:fs'; const c = () => process.cpuUsage().user / 1e6, src = process.argv[2] + '/src/engine.js'; globalThis.window = globalThis;
let t = c(); await import('file:///' + src); const load = c() - t, B = globalThis.BeamEngine, id = k => B.MATS.findIndex(m => m.key === k), out = ['load ' + load.toFixed(2)];
for (const [k, lines, n] of [['water', [[6, 1]], 30000], ['water', [[.12, 1]], 400000], ['lead', [[.0885, 1], [.1, 1]], 1500000], ['tungsten', [[.0697, 1], [.09, 1]], 1500000]]) {
  const W = B.createWorld(100, 60, 0.25); W.mat.fill(id(k)); let best = 1e9; for (let i = 0; i < 4; i++) { B.seed(5); t = c(); B.run(W, { q: 0, lines, x: 0.01, y: 7.5, width: 2 }, n); best = Math.min(best, c() - t); } out.push(k + ' ' + lines[0][0] + ' MeV ' + best.toFixed(2)); }
console.log(out.join('; '));
