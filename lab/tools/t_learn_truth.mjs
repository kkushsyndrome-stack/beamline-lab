// Reference answers for the three tutorials in src/mods/learn.js: the simulators' own scenes, run at the settings the
// tutorial states and read with the same functions the panels use. It is slow, and it is not a pass/fail test.
//   node tools/t_learn_truth.mjs atten | pdd | cavity
import { boot } from './dom.mjs';
const app = boot({ mods: 'none', quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, B = BL.B, bench = BL.bench, M = BL.metrics;
const f = (x, d = 3) => Number(x).toFixed(d);
const which = process.argv[2];
function run(scene, n, seed) { bench.load(scene); B.seed(seed); const t0 = Date.now(); B.run(bench.W, bench.beams, n); return ((Date.now() - t0) / 1000).toFixed(0) + ' s'; }
const withSource = (sc, patch) => Object.assign({}, sc, { source: Object.assign({}, sc.source, patch || {}) });

if (which === 'atten') {
  const sc = BL.sceneById('atten'), open = Object.assign({}, sc, { ops: sc.ops.filter(o => o[1] !== 'lead') });
  for (const E of [0.662, 1.25]) {
    const mu = B.MATS[BL.ID.lead].muRho(E) * 11.35;
    for (const seed of [1, 2, 3, 4]) {
      const t = run(withSource(sc, { E }), sc.target, seed), r = bench.regionReading(3);
      console.log(`atten ${E} MeV, 1 cm lead, seed ${seed}: share ${f(100 * r.share, 2)}% +- ${f(100 * r.rel, 2)}% (relative)   table exp(-mu x) ${f(100 * Math.exp(-mu), 2)}%, mu ${f(mu, 4)} /cm, HVL ${f(Math.LN2 / mu, 4)} cm  (${t})`);
    }
    for (const seed of [1, 2]) { const t = run(withSource(open, { E }), sc.target, seed), r = bench.regionReading(3); console.log(`atten ${E} MeV, no slab, seed ${seed}: share ${f(100 * r.share, 2)}%  (${t})`); }
  }
} else if (which === 'pdd') {
  const sc = BL.sceneById('pdd');
  const nH = Number(process.argv[3]) || sc.target;
  for (const [width, seeds] of [[5, [1, 2, 3]]]) for (const seed of seeds) {
    const t = run(withSource(sc, { width, ssd: Number(process.argv[4]) || 100 }), nH, seed), c = bench.depthCurve(), pk = M.peak(c.dose), s = M.smooth(c.dose), at = z => 100 * M.at(s, z) / pk.v;
    console.log(`pdd 6 MV, strip ${width} cm, SSD ${process.argv[4] || 100}, seed ${seed}: dmax ${f(pk.x, 2)} cm, D5 ${f(at(5), 1)}%, D10 ${f(at(10), 1)}%, D20 ${f(at(20), 1)}%, ratio 20/10 ${f(at(20) / at(10), 3)}, TPR20,10 ${f(1.2661 * at(20) / at(10) - 0.0595, 3)}  (${t})`);
  }
} else if (which === 'cavity') {
  // the chamber lab builds its scenes itself, so drive the page: pick the experiment, then run histories on its bench
  BL.store.set('chamberTab', 'cav'); BL.store.set('cavity', {});
  app.visit('chamber');
  const pick = (group, v) => app.click('#' + group + ' button[data-v=' + JSON.stringify(String(v)) + ']');
  const read = () => { const g = bench.regionReading(1), a = bench.regionReading(2), b = bench.regionReading(3), w = (a.dose + b.dose) / 2; return { g, w, rel: Math.hypot(g.rel, Math.hypot(a.rel * a.dose, b.rel * b.dose) / 2 / w) }; };
  const go = (n, seed) => { B.seed(seed); const t0 = Date.now(); B.run(bench.W, bench.beams, n); return ((Date.now() - t0) / 1000).toFixed(0) + ' s'; };
  // node tools/t_learn_truth.mjs cavity [histories] [fano | co60-air | co60-vapour | mv18-air] [seed]
  const n = Number(process.argv[3]) || 3000000, only = process.argv[4] || '', seeds = process.argv[5] ? [Number(process.argv[5])] : [1, 2];
  for (const seed of seeds) {
    if (only && only !== 'fano') break;
    pick('cav-kind', 'fano'); pick('cav-e', 1); pick('cav-gap', 0.2);
    const t = go(n, seed), r = read();
    console.log(`fano 1 MeV, 2 mm gap, seed ${seed}: gas/wall ${f(r.g.dose / r.w, 4)} +- ${f(r.g.dose / r.w * r.rel, 4)}  (${bench.W.nPrim} histories, ${t})`);
  }
  for (const [beam, gas] of [['co60', 'air'], ['co60', 'vapour'], ['mv18', 'air']]) for (const seed of seeds) {
    if (only && only !== beam + '-' + gas) continue;
    pick('cav-kind', 'slab'); pick('cav-beam', beam); pick('cav-gas', gas); pick('cav-wall', 'water'); pick('cav-gap', 0.2);
    const t = go(n, seed), r = read(), x = r.w / r.g.dose;
    console.log(`slab ${beam}, ${gas}, no wall, 2 mm, seed ${seed}: Dw/Dgas ${f(x, 4)} +- ${f(x * r.rel, 4)}, Spencer-Attix ${f(bench.stoppingRatio('water', gas, true), 4)}, Bragg-Gray ${f(bench.stoppingRatio('water', gas, false), 4)}  (${bench.W.nPrim} histories, ${t})`);
  }
}
process.exit(0);
