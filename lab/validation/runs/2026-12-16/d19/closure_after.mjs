// D-19 pre-registration 3: the closure test C of checks.mjs, run with the corrected inversion in src/mods/brachy.js
// (module R_NODES and invertLine) and, for comparison, with a verbatim copy of the inversion as it was before (OLD below).
// Run from lab/:  node validation/runs/2026-12-16/d19/closure_after.mjs > validation/runs/2026-12-16/d19/closure_after.txt
// Procedure as checks.mjs: the per-bin noise comes from the chunk spread of a 3e6-history run of each nuclide (the
// "sanity" stage, here through the module's lineJob, which the checks.mjs copy follows line for line) scaled to 12e6;
// the TG-43U1 consensus g_P is put on the nodes as y = g_P(r)/r^2 (log g linear in r), pushed forward to the line-source
// bins, inverted with sig = max(noise, 1 % of D, 1e-4 of max D), and g read as y r^2 / y(1); 20 noisy seeds 1001-1020.
// Acceptance (NOTES.md, pre-registration 3): noise-free closure within 0.5 % at 2, 3 and 10 cm for I-125 and Pd-103.
import { readFileSync } from 'node:fs';
globalThis.BeamEngineOptions = { boundIncoh: true };
const { boot } = await import('../../../../tools/dom.mjs');
const app = boot({ mods: ['mods/brachy.js'], quiet: true }); const BL = app.BL, X = BL.brachy;
BL.B.configure({ boundIncoh: true });
const br = readFileSync(new URL('../../../../src/mods/brachy.js', import.meta.url), 'utf8');
const cons = { i125: eval(br.match(/const G125P = (\[[^;]+\]);/)[1]), pd103: eval(br.match(/const G103P = (\[[^;]+\]);/)[1]) };
const consAt = (id, r) => { const c = cons[id].find(q => q[0] === r); return c ? c[1] : NaN; };
const SHOW = [0.5, 1, 2, 3, 5, 7, 10], GATE = [2, 3, 10], LIMIT = 0.005, RI = r => X.G_RADII.indexOf(r);
const log = s => console.log(s);

// OLD: the inversion before the D-19 correction (copied from src/mods/brachy.js as committed at 88f7027)
const OLD_NODES = (() => { const a = []; for (let j = 0; j <= 38; j++) a.push(0.25 * Math.pow(60 / 0.25, j / 38)); return a; })();
function oldInvertLine(d, D, sig, lam) {
  const nodes = OLD_NODES, M = nodes.length, m = d.length;
  const A = d.map(x => X.abelRow(x, nodes));
  const N = []; for (let i = 0; i < M; i++) N.push(new Array(M).fill(0));
  const b = new Array(M).fill(0);
  for (let k = 0; k < m; k++) { const w = 1 / (sig[k] * sig[k]); for (let i = 0; i < M; i++) { const ai = A[k][i]; if (!ai) continue; b[i] += w * ai * D[k]; for (let j = 0; j < M; j++) N[i][j] += w * ai * A[k][j]; } }
  let tr = 0; for (let i = 0; i < M; i++) tr += N[i][i]; const s = (lam === undefined ? 3e-3 : lam) * tr / M;
  for (let i = 1; i < M - 1; i++) { const c = [1, -2, 1]; for (let p = 0; p < 3; p++) for (let q = 0; q < 3; q++) N[i - 1 + p][i - 1 + q] += s * c[p] * c[q]; }
  for (let i = 0; i < M; i++) N[i][i] += 1e-9 * tr / M;
  const y = X.solve(N, b);
  return y ? { nodes: nodes, y: y } : null;
}
const METHODS = [['old', OLD_NODES, oldInvertLine], ['new', X.R_NODES, X.invertLine]];

log(`# closure_after.mjs ${new Date().toISOString()} node ${process.version} boundIncoh ${JSON.stringify(BL.B.opts)}`);
log('# format: recovered g / consensus; 20 seeds: mean+-sd over seeds');
log('# OLD nodes: ' + OLD_NODES.length + ' log-spaced 0.25-60 cm; NEW nodes: ' + X.R_NODES.join(' '));
// noise per bin, as the checks.mjs sanity stage (3e6 histories, 8 chunks, scaled to 12e6)
const N3 = 3e6, N12 = 12e6, noiseRel = {};
for (const id of ['i125', 'pd103']) {
  const job = X.lineJob(X.LINES[id], {}), K = 8, chunks = [];
  for (let k = 0; k < K; k++) chunks.push(job.chunk(Math.round(N3 / K)));
  const d = job.d, mean = d.map((_, i) => chunks.reduce((s, c) => s + c[i], 0) / K);
  noiseRel[id] = d.map((_, i) => { const v = chunks.reduce((s, c) => s + (c[i] - mean[i]) ** 2, 0) / (K - 1); return Math.sqrt(v / K) / mean[i] * Math.sqrt(N3 / N12); });
}
const rng = seed => { let s = seed >>> 0; const u = () => { s = (s * 1664525 + 1013904223) >>> 0; return (s + 0.5) / 4294967296; }; return () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u()); };
let pass = true;
for (const id of ['i125', 'pd103']) {
  const cp = cons[id], n = cp.length, relNoise = noiseRel[id];
  const logGr = r => { let i = 0; while (i < n - 2 && r > cp[i + 1][0]) i++; const [r0, g0] = cp[i], [r1, g1] = cp[i + 1]; return Math.log(g0) + (r - r0) / (r1 - r0) * (Math.log(g1) - Math.log(g0)); };
  log(`\n## ${id}: noise per bin from the 3e6 chunk spread scaled to 12e6 (min ${Math.min(...relNoise).toExponential(2)}, max ${Math.max(...relNoise).toExponential(2)})`);
  for (const [name, NODES, inv] of METHODS) {
    const y = NODES.map(r => Math.exp(logGr(r)) / (r * r) * 1);
    const job = X.lineJob(X.LINES[id], {}), d = job.d, Dtrue = d.map(x => X.lineForward(NODES, y, x));
    const recover = (rel, seed) => {
      const gn = rng(seed), D = Dtrue.map((v, i) => v * (1 + (rel ? rel[i] * gn() : 0)));
      const se = Dtrue.map((v, i) => (rel ? rel[i] : 0) * v), floor = Math.max.apply(null, D) * 1e-4, sg = se.map((s, i) => Math.max(s, 0.01 * D[i], floor));
      const r0 = inv(d, D, sg, undefined), at = r => { const p = r0.nodes.map((x, i) => [x, r0.y[i]]); return X.interp(p, r); };
      return X.G_RADII.map(r => at(r) * r * r / at(1)); };
    const g0 = recover(null, 1), runs = []; for (let s = 1; s <= 20; s++) runs.push(recover(relNoise, 1000 + s));
    log(`  ${name} noise-free: ${SHOW.map(x => `${x}cm ${(g0[RI(x)] / consAt(id, x)).toFixed(4)}`).join('  ')}`);
    log(`  ${name} 20 seeds  : ${SHOW.map(x => { const i = RI(x), v = runs.map(g => g[i] / consAt(id, x)), m = v.reduce((a, b) => a + b, 0) / 20, sd = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / 19); return `${x}cm ${m.toFixed(4)}+-${sd.toFixed(4)}`; }).join('  ')}`);
    if (name === 'new') { const worst = Math.max(...GATE.map(x => Math.abs(g0[RI(x)] / consAt(id, x) - 1))); const ok = worst <= LIMIT; pass = pass && ok;
      log(`  new, pre-registered limit (noise-free within 0.5 % at 2, 3, 10 cm): worst ${(100 * worst).toFixed(2)} % -> ${ok ? 'PASS' : 'FAIL'}`); }
  }
}
log(`\n# closure limit of pre-registration 3: ${pass ? 'PASS' : 'FAIL'} for both nuclides`);

// Supplementary, not part of the pre-registered test: the test above puts y = g_P / r^2 on the nodes. In the module
// D_point(r) = y(r) / r^2 and gFromChunks reads g = y(r) / y(1), so the function it inverts from a real run is y = g_P
// (D_point = g_P / r^2), less steep by r^2. The same closure in that convention (g read as y / y(1)), old and new:
log('\n## supplementary: module convention y = g_P (D_point = g_P / r^2); same noise, seeds, sig and floor');
for (const id of ['i125', 'pd103']) {
  const cp = cons[id], n = cp.length, relNoise = noiseRel[id];
  const logGr = r => { let i = 0; while (i < n - 2 && r > cp[i + 1][0]) i++; const [r0, g0] = cp[i], [r1, g1] = cp[i + 1]; return Math.log(g0) + (r - r0) / (r1 - r0) * (Math.log(g1) - Math.log(g0)); };
  for (const [name, NODES, inv] of METHODS) {
    const y = NODES.map(r => Math.exp(logGr(r)));
    const job = X.lineJob(X.LINES[id], {}), d = job.d, Dtrue = d.map(x => X.lineForward(NODES, y, x));
    const recover = (rel, seed) => {
      const gn = rng(seed), D = Dtrue.map((v, i) => v * (1 + (rel ? rel[i] * gn() : 0)));
      const se = Dtrue.map((v, i) => (rel ? rel[i] : 0) * v), floor = Math.max.apply(null, D) * 1e-4, sg = se.map((s, i) => Math.max(s, 0.01 * D[i], floor));
      const r0 = inv(d, D, sg, undefined), at = r => { const p = r0.nodes.map((x, i) => [x, r0.y[i]]); return X.interp(p, r); };
      return X.G_RADII.map(r => at(r) / at(1)); };
    const g0 = recover(null, 1), runs = []; for (let s = 1; s <= 20; s++) runs.push(recover(relNoise, 1000 + s));
    log(`  ${id} ${name} noise-free: ${SHOW.map(x => `${x}cm ${(g0[RI(x)] / consAt(id, x)).toFixed(4)}`).join('  ')}`);
    log(`  ${id} ${name} 20 seeds  : ${SHOW.map(x => { const i = RI(x), v = runs.map(g => g[i] / consAt(id, x)), m = v.reduce((a, b) => a + b, 0) / 20, sd = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / 19); return `${x}cm ${m.toFixed(4)}+-${sd.toFixed(4)}`; }).join('  ')}`);
  }
}
process.exit(0);
