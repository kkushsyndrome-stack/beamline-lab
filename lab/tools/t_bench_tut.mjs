// Reproduces the numeric answers of the tutorial "benchowncurve" (src/content/t_bench.js) on the bench itself, and checks the tutorial's schema
// and that its id is unique. Uses the 6 million histories of the bench's full run (two to three minutes): at 1.5 million the TPR
// scatters by about 0.016 from seed to seed, as much as its tolerance, so that count passed or failed by the seed.
//   node tools/t_bench_tut.mjs [histories]
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/a_beams.js', 'mods/learn.js'], content: 'all', quiet: true });
const BL = app.BL, B = BL.B, bench = BL.bench, M = BL.metrics;
let bad = 0, n = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('FAIL  ' + m + (x ? ' (' + x + ')' : '')); } else console.log('ok    ' + m + (x ? ' (' + x + ')' : '')); };
const T = BL.TUTORIALS.filter(t => t.id === 'benchowncurve');
ok(T.length === 1, 'the tutorial is registered once');
const t = T[0];
ok(BL.TUTORIALS.map(x => x.id).filter((v, i, a) => a.indexOf(v) !== i).length === 0, 'tutorial ids are unique');
ok(t.steps.length === 4 && t.steps.every(s => s.h && s.body) && t.steps.some(s => s.go && s.go[0] === 'bench-pdd'), 'four steps, each with heading and body; one links to bench-pdd');
ok(BL.MODULES.some(m => m.id === 'photonbeams') && t.refs.every(r => BL.REFS[r[0]]), 'its module and references exist');
const N = Number(process.argv[2]) || 6000000;
bench.load(BL.resolveScene(BL.sceneById('pdd'))); B.seed(21);
const t0 = Date.now(); for (let k = 0; k < N / 100000; k++) B.run(bench.W, bench.beams, 100000);
const c = bench.depthCurve(), pk = M.peak(c.dose), sm = M.smooth(c.dose), at = d => 100 * M.at(sm, d) / pk.v;
const d10 = at(10), d20 = at(20), tpr = 1.2661 * d20 / d10 - 0.0595;
console.log(`(${N} histories, ${((Date.now() - t0) / 1000).toFixed(0)} s: dmax ${pk.x.toFixed(2)}, D5 ${at(5).toFixed(1)}, D10 ${d10.toFixed(1)}, D20 ${d20.toFixed(1)}, TPR ${tpr.toFixed(3)})`);
const a1 = t.steps[0].ask, a2 = t.steps[1].ask;
ok(Math.abs(d10 - a1.ans) <= a1.tol, 'step 1: dose at 10 cm is ' + a1.ans + ' within ' + a1.tol, d10.toFixed(2));
ok(Math.abs(tpr - a2.ans) <= a2.tol, 'step 2: TPR20,10 is ' + a2.ans + ' within ' + a2.tol, tpr.toFixed(4));
ok(typeof t.steps[2].ask.model === 'string' && typeof t.steps[3].ask.model === 'string', 'steps 3 and 4 are open questions with model answers');
// Attenuation in 1 cm of lead: the tutorial "attenlead" and the first assignment must accept what the bench gives. Until 24 December 2026 both
// expected exp(-mu x) of the full coefficient, 28.4 %, and marked the bench's own 30.6 % wrong: coherently scattered photons reach the collector.
{
  const share = (E, lead) => { const s = JSON.parse(JSON.stringify(BL.resolveScene(BL.sceneById('atten')))); s.source.E = E; if (!lead) s.ops = s.ops.filter(o => o[1] !== 'lead');
    bench.load(s); B.seed(5); for (let k = 0; k < 3; k++) B.run(bench.W, bench.beams, 100000); return 100 * bench.regionReading(3).share; };
  const open = share(0.662, false), slab = share(0.662, true), hard = share(1.25, true), T1 = slab / open, mu = -Math.log(T1), A = BL.TUTORIALS.find(x => x.id === 'attenlead').steps;
  const near = (q, v, what) => ok(Math.abs(v - q.ans) <= (q.tol || q.abs), 'attenlead: ' + what + ' is ' + q.ans + ' within ' + (q.tol || q.abs), v.toFixed(4));
  near(A[0].ask, open, 'the open share'); near(A[1].ask[0], slab, 'the share behind 1 cm of lead'); near(A[1].ask[1], T1, 'the transmission'); near(A[2].ask[0], mu, 'the coefficient'); near(A[2].ask[1], Math.LN2 / mu, 'the half-value layer'); near(A[3].ask[1], hard, 'the share at 1.25 MeV');
  const H = (BL.ASSIGNMENTS || []).find(x => x.id === 'hvl'); ok(!!H && Math.abs(slab - H.steps[1].ans) <= H.steps[1].tol * H.steps[1].ans, 'the assignment on attenuation accepts the bench reading behind lead', H ? slab.toFixed(2) + ' against ' + H.steps[1].ans : 'not found');
}
console.log(n + ' checks, ' + bad + ' failed');
process.exit(bad ? 1 : 0);
