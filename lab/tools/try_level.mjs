// Try alternative designs on a level: node tools/try_level.mjs <level id>
import '../src/engine.js';
import '../src/levels.js';
const B = globalThis.BeamEngine, G = globalThis.BeamLevels;
const id = process.argv[2];
const L = G.LEVELS.find(l => l.id === id);
const TRIES = {
  target: [
    L && L.solution,
    [['mat', 'lead', 12.25, 12.5, 12, 13], ['mat', 'graphite', 12.5, 14, 11.5, 13.5]],
    [['mat', 'lead', 12, 12.25, 12, 13], ['mat', 'graphite', 12.25, 14, 11.5, 13.5]],
    [['mat', 'lead', 12.25, 12.5, 12, 13], ['mat', 'graphite', 12.5, 14, 11.25, 13.75]],
    [['mat', 'tungsten', 12.25, 12.5, 12.25, 12.75], ['mat', 'graphite', 12.5, 14, 11.5, 13.5]],
    [['mat', 'lead', 12, 12.25, 12, 13], ['mat', 'graphite', 12.25, 14, 11.25, 13.75]],
  ],
};
for (const ops of TRIES[id]) {
  const W = B.createWorld(G.NX, G.NY, G.H), edit = G.setup(W, L);
  G.applyDesign(W, L, edit, ops); G.prepare(W, L, edit);
  B.seed(7); B.run(W, L.beams, L.n * 2);
  const r = G.evaluate(W, L, null), c = G.cost(W, edit);
  console.log(r.pass ? 'pass' : 'FAIL', 'cost', c, 'stars', G.starsFor(L, c), r.goals.map(g => (100 * g.v).toFixed(2) + '%').join(' | '), JSON.stringify(ops));
}
