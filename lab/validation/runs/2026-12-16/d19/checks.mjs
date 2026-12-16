// D-19 pre-registration 2: checks P, H, C with the engine option boundIncoh ON. See NOTES.md, "Pre-registration 2".
// Run from lab/ (stages optional; default all; N12 overrides 12e6, N3 overrides the 3e6 sanity run):
//   node validation/runs/2026-12-16/d19/checks.mjs [sanity] [P] [H] [C] > validation/runs/2026-12-16/d19/checks.txt
// sanity: copy of lineJob/mcRadial WITHOUT the air change against d16/gen_on.json (3e6 histories, 2 s.e.).
// P: the same copy with the world set to air for cells whose centre is more than 15 cm from the source centre.
// H: Pd-103 lines at or below 30 keV only, via the module's own mcRadial.  C: inversion closure, no Monte Carlo.
// The copy follows src/mods/brachy.js lineJob (lines ~311-335), gFromChunks (~337-349) and mcRadial (~350-354).
import { readFileSync } from 'node:fs';
globalThis.BeamEngineOptions = { boundIncoh: true };
const { boot } = await import('../../../../tools/dom.mjs');
const app = boot({ mods: ['mods/brachy.js'], quiet: true }); const BL = app.BL, X = BL.brachy;
BL.B.configure({ boundIncoh: true });
const N12 = +(process.env.N12 || 12e6), N3 = +(process.env.N3 || 3e6);
const stages = process.argv.slice(2).length ? process.argv.slice(2) : ['sanity', 'P', 'H', 'C'];
const base = JSON.parse(readFileSync(new URL('../2026-12-16/../../2026-12-16/d16/gen_on.json', import.meta.url), 'utf8'));
const br = readFileSync(new URL('../../../../src/mods/brachy.js', import.meta.url), 'utf8');
const cons = { i125: eval(br.match(/const G125P = (\[[^;]+\]);/)[1]), pd103: eval(br.match(/const G103P = (\[[^;]+\]);/)[1]) };
const consAt = (id, r) => { const c = cons[id].find(q => q[0] === r); return c ? c[1] : NaN; };
const SHOW = [2, 3, 5, 10], RI = r => X.G_RADII.indexOf(r);
const log = s => console.log(s);

// copy of lineJob with optional air outside airR (cm) around the source centre
function lineJobCopy(lines, o, airR) {
  const B = BL.B, nx = o.nx || 200, hh = o.h || 0.2, c = nx * hh / 2;
  const W = B.createWorld(nx, nx, hh, {}); W.mat.fill(BL.ID.water);
  if (airR) for (let iy = 0; iy < nx; iy++) for (let ix = 0; ix < nx; ix++)
    if (Math.hypot((ix + 0.5) * hh - c, (iy + 0.5) * hh - c) > airR) W.mat[iy * nx + ix] = BL.ID.air;
  const beam = { q: 0, iso: true, x: c, y: c, lines: lines.map(l => [l[0], l[1]]) };
  const dmax = o.dmax || 18, nb = Math.floor(dmax / hh), cells = [];
  for (let iy = 0; iy < nx; iy++) for (let ix = 0; ix < nx; ix++) {
    const d = Math.hypot((ix + 0.5) * hh - c, (iy + 0.5) * hh - c), b = Math.floor(d / hh);
    if (b >= 2 && b < nb) cells.push([iy * nx + ix, b, d]);
  }
  const sumD = new Float64Array(nb), cnt = new Float64Array(nb), sd = new Float64Array(nb);
  for (const q of cells) { cnt[q[1]]++; sd[q[1]] += q[2]; }
  const bins = []; for (let b = 2; b < nb; b++) if (cnt[b]) bins.push(b);
  const dBin = bins.map(b => sd[b] / cnt[b]);
  function chunk(n) {
    B.resetTallies(W); B.run(W, beam, n);
    sumD.fill(0); for (const q of cells) sumD[q[1]] += W.edep[q[0]];
    return bins.map(b => sumD[b] / cnt[b] / n);
  }
  return { d: dBin, chunk: chunk, W: W };
}
function mcCopy(lines, n, airR) {
  const K = 8, job = lineJobCopy(lines, {}, airR), chunks = [];
  for (let k = 0; k < K; k++) chunks.push(job.chunk(Math.round(n / K)));
  const res = X.gFromChunks(job.d, chunks, undefined); res.n = Math.round(n / K) * K; res.chunks = chunks; res.dd = job.d; return res;
}
const fmtRow = (id, r, extra) => SHOW.map(x => { const i = RI(x), c = consAt(id, x); return `${x}cm ${(r.g[i] / c).toFixed(3)}(${(r.se[i] / c).toFixed(3)})`; }).join('  ');
const baseRow = id => SHOW.map(x => { const i = RI(x), c = consAt(id, x); return `${x}cm ${(base[id].g[i] / c).toFixed(3)}(${(base[id].se[i] / c).toFixed(3)})`; }).join('  ');
log(`# checks.mjs ${new Date().toISOString()} node ${process.version} boundIncoh ${JSON.stringify(BL.B.opts)} N12 ${N12} N3 ${N3}`);
log('# format: g/consensus (standard error / consensus). Baseline = d16/gen_on.json (12e6).');
let noiseRel = {};
const t0 = Date.now(), el = () => ((Date.now() - t0) / 60000).toFixed(1) + ' min';

if (stages.includes('sanity')) {
  log('\n## sanity: copy with no air change, ' + N3 + ' histories vs gen_on.json g, all radii, difference in combined s.e.');
  for (const id of ['i125', 'pd103']) {
    const r = mcCopy(X.LINES[id], N3, 0); let worst = 0, line = [];
    r.r.forEach((rr, i) => { if (rr === 1) return; const s = Math.hypot(r.se[i], base[id].se[i]), z = (r.g[i] - base[id].g[i]) / s; line.push(`${rr}:${z.toFixed(1)}`); worst = Math.max(worst, Math.abs(z)); });
    log(`${id}: z per radius  ${line.join(' ')}   max |z| ${worst.toFixed(2)}  [${el()}]`);
    log(`   ratio-to-consensus ${fmtRow(id, r)}`);
    // relative per-bin noise of the 12e6 run, from the chunk spread of this run (scaled by sqrt(N3/N12))
    const K = r.chunks.length, d = r.dd, mean = d.map((_, i) => r.chunks.reduce((s, c) => s + c[i], 0) / K);
    noiseRel[id] = d.map((_, i) => { const v = r.chunks.reduce((s, c) => s + (c[i] - mean[i]) ** 2, 0) / (K - 1); return Math.sqrt(v / K) / mean[i] * Math.sqrt(N3 / N12); });
  }
}
if (stages.includes('P')) {
  log('\n## P: water inside 15 cm radius, air outside; ' + N12 + ' histories');
  for (const id of ['i125', 'pd103']) {
    const r = mcCopy(X.LINES[id], N12, 15);
    log(`${id} P        ${fmtRow(id, r)}  [${el()}]`); log(`${id} baseline ${baseRow(id)}`);
    log(`   full g: ${r.g.map((v, i) => r.r[i] + ':' + v.toFixed(4) + '(' + r.se[i].toFixed(4) + ')').join(' ')}`);
  }
}
if (stages.includes('H')) {
  log('\n## H: Pd-103 lines at or below 30 keV only (module mcRadial, default world); ' + N12 + ' histories');
  const lines = X.LINES.pd103.filter(l => l[0] <= 0.030); log('lines kept (MeV, intensity): ' + JSON.stringify(lines));
  const r = X.mcRadial(lines, N12, { chunks: 8 });
  log(`pd103 H        ${fmtRow('pd103', r)}  [${el()}]`); log(`pd103 baseline ${baseRow('pd103')}`);
  log(`   full g: ${r.g.map((v, i) => r.r[i] + ':' + v.toFixed(4) + '(' + r.se[i].toFixed(4) + ')').join(' ')}`);
}
if (stages.includes('C')) {
  log('\n## C: inversion closure (no Monte Carlo)');
  // gaussian generator
  const rng = seed => { let s = seed >>> 0; const u = () => { s = (s * 1664525 + 1013904223) >>> 0; return (s + 0.5) / 4294967296; }; return () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u()); };
  for (const id of ['i125', 'pd103']) {
    const cp = cons[id], n = cp.length;
    const logGr = r => { let i = 0; while (i < n - 2 && r > cp[i + 1][0]) i++; const [r0, g0] = cp[i], [r1, g1] = cp[i + 1]; return Math.log(g0) + (r - r0) / (r1 - r0) * (Math.log(g1) - Math.log(g0)); };
    const y = X.R_NODES.map(r => Math.exp(logGr(r)) / (r * r) * 1);       // D(r) = g_P(r)/r^2, log g linear in r
    const job = X.lineJob(X.LINES[id], {}), d = job.d, Dtrue = d.map(x => X.lineForward(X.R_NODES, y, x));
    const recover = (rel, seed) => {
      const gn = rng(seed), D = Dtrue.map((v, i) => v * (1 + (rel ? rel[i] * gn() : 0)));
      const se = Dtrue.map((v, i) => (rel ? rel[i] : 0) * v), floor = Math.max.apply(null, D) * 1e-4, sg = se.map((s, i) => Math.max(s, 0.01 * D[i], floor));
      const inv = X.invertLine(d, D, sg, undefined), at = r => { const p = inv.nodes.map((x, i) => [x, inv.y[i]]); return X.interp(p, r); };
      return X.G_RADII.map(r => at(r) * r * r / at(1)); };   // y = g/r^2 on the nodes, so g = y r^2 / y(1)
    const okN = noiseRel[id] && noiseRel[id].length === d.length && noiseRel[id].every(isFinite), relNoise = okN ? noiseRel[id] : d.map(() => 0.005);
    log(`${id}: noise per bin ${okN ? 'derived from the sanity run chunk spread scaled to 12e6 (min ' + Math.min(...relNoise).toExponential(2) + ', max ' + Math.max(...relNoise).toExponential(2) + ')' : '0.5 % per bin (sanity run not available or non-finite)'}`);
    const g0 = recover(null, 1), runs = []; for (let s = 1; s <= 20; s++) runs.push(recover(relNoise, 1000 + s));
    // input consistency: the pushed-forward truth at the nodes vs consensus (i.e. interpolation of g_P onto R_NODES)
    log(`  noise-free: ${SHOW.map(x => `${x}cm ${(g0[RI(x)] / consAt(id, x)).toFixed(4)}`).join('  ')}`);
    log(`  20 seeds  : ${SHOW.map(x => { const i = RI(x), v = runs.map(g => g[i] / consAt(id, x)), m = v.reduce((a, b) => a + b, 0) / 20, sd = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / 19); return `${x}cm ${m.toFixed(4)}+-${sd.toFixed(4)}`; }).join('  ')}`);
    log(`  all radii noise-free / consensus: ${X.G_RADII.map(r => isNaN(consAt(id, r)) ? '' : r + ':' + (g0[RI(r)] / consAt(id, r)).toFixed(3)).filter(Boolean).join(' ')}`);
  }
}
log(`\n# done ${el()}`);
process.exit(0);
