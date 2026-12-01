// Plays every level the way the game does: the open reference, then the level's own solution, then nothing at all.
// A level is sound if its solution passes within budget and an empty bench fails. Run: node test_levels.mjs [id ...]
import './src/engine.js';
import './src/levels.js';
const B = globalThis.BeamEngine, G = globalThis.BeamLevels;

function play(L, ops, seed, ref) {
  const W = B.createWorld(G.NX, G.NY, G.H), edit = G.setup(W, L);
  if (ops) G.applyDesign(W, L, edit, ops);
  G.prepare(W, L, edit);
  B.seed(seed);
  const t0 = performance.now();
  let res = null, rounds = 0;
  for (let r = 1; r <= 3; r++) { B.run(W, L.beams, L.n); rounds = r; if (!ref && G.needsReference(L)) break; res = G.evaluate(W, L, ref); if (!res.close) break; }
  return { W, res, rounds, cost: G.cost(W, edit), secs: (performance.now() - t0) / 1000 };
}
const pct = x => (Math.abs(x) >= 0.1 ? (100 * x).toFixed(1) : (100 * x).toFixed(2)) + '%';
const ids = process.argv.slice(2);
let bad = 0, slow = 0;
const seen = new Set();
for (const L of G.LEVELS) {
  if (seen.has(L.id)) { console.log('FAIL duplicate id ' + L.id); bad++; }
  seen.add(L.id);
  if (ids.length && ids.indexOf(L.id) < 0) continue;
  const problems = [];
  if (!(L.stars[0] >= L.stars[1] && L.stars[1] >= L.stars[2])) problems.push('star limits out of order');
  if (!L.solution || !L.solution.length) problems.push('no solution');
  if (L.regions.length > B.NREG) problems.push('too many regions');
  let line = '';
  try {
    const ref = G.needsReference(L) ? play(L, null, 4001, null).W : null;
    const sol = play(L, L.solution, 4002, ref), empty = play(L, [], 4003, ref);
    const stars = sol.res.pass ? G.starsFor(L, sol.cost) : 0;
    if (!sol.res.pass) problems.push('solution does not pass');
    else if (!stars) problems.push('solution is over budget');
    if (empty.res.pass) problems.push('an empty bench passes');
    if (sol.secs / sol.rounds > 6) slow++;
    line = `${'*'.repeat(stars).padEnd(3)} cost ${String(sol.cost).padStart(5)} of ${String(L.stars[0]).padStart(5)}  ` +
      sol.res.goals.filter(g => !g.info).map(g => pct(g.v)).join(' | ') + `   [${sol.rounds} round(s), ${(sol.secs / sol.rounds).toFixed(1)} s each]`;
  } catch (e) { problems.push(e.message); }
  if (problems.length) bad++;
  console.log(`${problems.length ? 'FAIL' : 'ok  '} ${L.id.padEnd(12)} ${line}${problems.length ? '   <-- ' + problems.join('; ') : ''}`);
}
console.log(bad ? `\n${bad} LEVEL(S) FAILED` : `\nall levels sound${slow ? ` (${slow} take more than 6 s a round here)` : ''}`);
process.exit(bad ? 1 : 0);
