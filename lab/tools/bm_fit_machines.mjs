// Fits the free parameters of the named photon beams in src/mods/a_machines.js to the published values in its TARGETS table, with the fitting
// machinery of tools/bm_fit_models.mjs (each stage is a Nelder-Mead search over a few parameters; the residual of a row is (model - published) / tolerance).
//   node tools/bm_fit_machines.mjs [id ...] [--report] [--write]
// --report prints the residuals of the parameters now in the file and fits nothing; --write (with no ids) rewrites the PARAMS block of the file.
// A stage is used only if its rows exist, so a beam with few published values has few fitted parameters; the rest stay at the values of the generic beam
// it started from (BASE in the file), which are typical.
import { readFileSync, writeFileSync } from 'node:fs';
import vm from 'node:vm';
import { fitStage, rows } from './bm_fit_models.mjs';
const dir = decodeURIComponent(new URL('../src/mods/', import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1');
const args = process.argv.slice(2), ids = args.filter(a => !a.startsWith('--')), report = args.includes('--report');
const BL = { REFS: {}, addRefs(m) { Object.assign(BL.REFS, m); } };
const ctx = vm.createContext({ window: { BL }, Math, console });
for (const f of ['a_beams.js', 'a_machines.js']) vm.runInContext(readFileSync(dir + f, 'utf8'), ctx);
const M = BL.machines, T = M.targets, make = BL.beams.makePhoton;
const clone = o => JSON.parse(JSON.stringify(o));
const A = [['mu', 'nu', 'ka'], ['pdd', 'tpr']], A2 = [['mu', 'nu'], ['pdd', 'tpr']], B3 = [['lam1', 'c10', 'kc'], ['dm', 'pdd']], B2 = [['lam1', 'c10'], ['dm', 'pdd']], K = [['k1', 'so', 'kz'], ['of', 'pdd']], K1 = [['k1'], ['of']];
const PEN4 = [['pen_a', 'pen_b', 'pen_kd0', 'pen_kd1'], ['pen']], PEN3 = [['pen_a', 'pen_b', 'pen_c'], ['pen']], PEN2 = [['pen_a', 'pen_b'], ['pen']];
const PLAN = {
  tb6x: [A, B3, K, PEN4], tb6fff: [A, B3, K, PEN3, [['kr'], ['oar']]], tb10x: [A, B3, K, [['H', 'r0', 'p'], ['oar']]], tb10fff: [A, B3, K, PEN3, [['c', 'p', 'q'], ['oar']]], tb15x: [A, B3, K, PEN4],
  hal6fff: [A, [['lam1'], ['dm', 'pdd']], PEN2],
  vhd6x: [A2, B2, K1], vhd6fff: [A2, B2, K1, [['kr'], ['oar']]], vhd10x: [A2, B2, K1], vhd10fff: [A2, B2, K1, [['kr'], ['oar']]], vhd18x: [A2, B2, K1],
  uni7fff: [[['mu', 'nu'], ['pdd', 'tpr']], [['lam1', 'c10', 'pb'], ['dm', 'pdd']]],
};
const start = id => { const p = clone((report && M.PARAMS[id]) || BL.beams.PHOTON[M.BASE[id]]); p.id = id; p.name = M.NAMES[id]; delete p.machine; return p; };
// a beam with no published dose near the surface is kept near the generic beam's value there (typical), so that the build-up fit cannot invent a large contamination
const surfPen = id => {
  if ((T[id].pdd || []).some(r => r[0] < 1 && r[r.length - 1] !== 'info')) return undefined;
  const s0 = BL.beams.get(M.BASE[id]) ? BL.beams.get(M.BASE[id]).pdd(0.1, 10, 100) : null; if (s0 === null) return undefined;
  return (q, m) => ((m.pdd(0.1, 10, 100) - s0) / 15) ** 2;
};
const todo = Object.keys(PLAN).filter(id => !ids.length || ids.includes(id));
const result = {};
for (const id of Object.keys(M.BASE)) result[id] = start(id);
for (const id of todo) {
  let p = start(id); const t = T[id], t0 = performance.now();
  if (!report) for (let rep = 0; rep < 2; rep++) for (const [names, kinds] of PLAN[id]) {
    if (!rows(make(p), t, kinds).length) continue;
    p = fitStage(p, names, kinds, t, surfPen(id));
  }
  const m = make(p), rs = rows(m, t), bad = rs.filter(r => Math.abs(r.res) > 1);
  console.log('== ' + id + '  (' + Math.round((performance.now() - t0) / 1000) + ' s)  rows ' + rs.length + ', rms residual ' + Math.sqrt(rs.reduce((s, r) => s + r.res * r.res, 0) / Math.max(1, rs.length)).toFixed(2) + ', outside tolerance ' + bad.length);
  for (const r of bad) console.log('     ' + r.label + ': model ' + r.model.toFixed(3) + ' published ' + r.pub + ' (' + r.res.toFixed(2) + ' x tolerance)');
  console.log('     dmax10 ' + m.dmax(10).toFixed(3) + ', PDD10 ' + m.pdd(10, 10, 100).toFixed(2) + ', TPR20,10 ' + m.tpr(20, 10).toFixed(4));
  result[id] = p;
}
if (process.argv.includes('--write') && !ids.length && !report) {
  const r5 = (k, v) => (typeof v === 'number' ? +v.toPrecision(5) : v);
  const body = Object.keys(result).map(id => '    ' + id + ': ' + JSON.stringify(result[id], r5).replace(/"([a-zA-Z0-9]+)":/g, '$1:').replace(/,/g, ', ').replace(/"/g, "'")).join(',\n');
  const file = dir + 'a_machines.js', src = readFileSync(file, 'utf8'), a = src.indexOf('// BEGIN MACHINE PARAMS'), b = src.indexOf('// END MACHINE PARAMS');
  writeFileSync(file, src.slice(0, src.indexOf('\n', a) + 1) + '  const PARAMS = {\n' + body + ',\n  };\n  ' + src.slice(b));
  console.log('parameters written to ' + file);
}
