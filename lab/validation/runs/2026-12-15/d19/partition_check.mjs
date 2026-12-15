// D-19 step 1 check: partition of the photon attenuation with OPTS.boundIncoh on, against NIST XCOM; switch off against
// HEAD (every table, bit for bit); switch on against HEAD for the total. Run from lab/:
//   node validation/runs/2026-12-15/d19/partition_check.mjs      (writes partition.txt next to this file)
import { readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const engSrc = readFileSync(new URL('../../../../src/engine.js', import.meta.url), 'utf8');
const load = (src, opts) => { const c = {}; if (opts) c.BeamEngineOptions = opts; new Function('globalThis', src.replace(/\r\n/g, '\n'))(c); return c.BeamEngine; };
const OFF = load(engSrc), ON = load(engSrc, { boundIncoh: true });
const CFG = load(engSrc); CFG.configure({ boundIncoh: true });            // the configure() path, after load
const OLD = load(execSync('git show HEAD:lab/src/engine.js', { encoding: 'utf8', maxBuffer: 1 << 26 }));
const lines = []; const out = s => { lines.push(s); console.log(s); };

const X = {}; let Z = null;
for (const l of readFileSync(new URL('../../2026-12-14/xcom/xcom_elements.txt', import.meta.url), 'utf8').split(/\r?\n/)) {
  const m = l.match(/^# Z (\d+) [A-Za-z]+\s*$/); if (m) { Z = +m[1]; X[Z] = []; continue; }
  if (/^# SANITY/.test(l)) Z = null;
  if (!l.trim() || l[0] === '#' || Z === null) continue;
  X[Z].push(l.split('#')[0].trim().split(/\s+/).map(Number));
}
function xel(Z, col, E) {
  const r = X[Z]; let j = 0; while (j < r.length - 2 && r[j + 1][0] <= E) j++;
  const a = r[j], b = r[j + 1]; if (b[0] === a[0]) return b[col];
  if (a[col] > 0 && b[col] > 0) return a[col] * Math.pow(b[col] / a[col], Math.log(E / a[0]) / Math.log(b[0] / a[0]));
  return a[col] + (b[col] - a[col]) * Math.log(E / a[0]) / Math.log(b[0] / a[0]);
}
const comps = { water: { 1: 0.111898, 8: 0.888102 }, lead: { 82: 1 },
  bone: { 1: 0.034, 6: 0.155, 7: 0.042, 8: 0.435, 11: 0.001, 12: 0.002, 15: 0.103, 16: 0.003, 20: 0.225 } };
const xmix = (key, col, E) => Object.entries(comps[key]).reduce((s, [z, w]) => s + w * xel(+z, col, E), 0);

const head = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim();
const sha = createHash('sha256').update(readFileSync(new URL('../../../../src/engine.js', import.meta.url))).digest('hex');
out(`# partition_check.mjs (d19)  ${new Date().toISOString()}  node ${process.version}  HEAD ${head} with uncommitted change; src/engine.js sha256 ${sha}`);
out('# cm2/g. Engine, switch ON (boundIncoh), exact at E: incoh = mu*pCx, pair, coh, photo = rest. XCOM: incoh, pair_total, coh, photo, total. Last column: engine photo / XCOM photo.');
const f = x => x.toExponential(3).padStart(10);
for (const key of ['water', 'lead', 'bone']) {
  const m = ON.MATS.find(q => q.key === key);
  out(`\n${key}`);
  out('  E(MeV)  | engine: incoh     pair       coh        photo      total     | XCOM: incoh      pair       coh        photo      total     | photo ratio');
  for (const E of [0.02, 0.03, 0.1, 1, 10]) {
    const tot = m.muX(E) / m.rho, c = tot * m.pCx(E), p = tot * m.pPx(E), r = tot * m.pRx(E), ph = tot - c - p - r;
    out(`  ${String(E).padEnd(7)} | ${f(c)} ${f(p)} ${f(r)} ${f(ph)} ${f(tot)} | ${f(xmix(key, 2, E))} ${f(xmix(key, 4, E))} ${f(xmix(key, 1, E))} ${f(xmix(key, 3, E))} ${f(xmix(key, 5, E))} | ${(ph / xmix(key, 3, E)).toFixed(4)}`);
  }
}
function diff(A, B, keysGrid, keysX) {
  let d = 0;
  for (const mA of A.MATS) {
    const mB = B.MATS.find(q => q.key === mA.key); if (!mA.rho || !mA.mu) continue;
    for (let i = 0; i < A.NG; i++) for (const k of keysGrid) { const a = mA[k][i], b = mB[k][i]; if (a !== b) d = Math.max(d, Math.abs(a - b) / Math.max(Math.abs(b), 1e-300)); }
    for (let i = 0; i < 400; i++) { const E = 0.01 * Math.pow(2000, i / 399); for (const k of keysX) { const a = mA[k](E), b = mB[k](E); if (a !== b) d = Math.max(d, Math.abs(a - b) / Math.max(Math.abs(b), 1e-300)); } }
  }
  return d;
}
const all = ['mu', 'pC', 'pP', 'pR', 'cohCum', 'cohCos', 'sColE', 'sRad', 'sig'], allX = ['muX', 'pCx', 'pPx', 'pRx'];
out('\nmax relative difference over all materials, the 240-point grid and 400 log-spaced energies 0.01-20 MeV:');
out(`  switch OFF vs HEAD, ${all.join(' ')} ${allX.join(' ')}: ${diff(OFF, OLD, all, allX)}`);
out(`  switch ON  vs HEAD, mu muX (total) and pP pPx (pair): ${diff(ON, OLD, ['mu', 'pP'], ['muX', 'pPx'])}`);
out(`  switch ON via configure() after load vs ON set before load, ${all.join(' ')} ${allX.join(' ')}: ${diff(CFG, ON, all, allX)}`);
out(`  switch ON vs HEAD, pC (Compton share) max relative change: ${diff(ON, OLD, ['pC'], ['pCx'])}`);
// incoh cut back (XCOM incoh above mu - pair)
out('\nincoherent cut back (XCOM incoh above mu - pair), switch ON, 400 energies:');
for (const m of ON.MATS) {
  if (!m.rho || !m.incohRho) continue; let n = 0, w = 0;
  for (let i = 0; i < 400; i++) { const E = 0.01 * Math.pow(2000, i / 399), tot = m.muX(E) / m.rho, c = tot * m.pCx(E), inc = m.incohRho(E); if (inc - c > 1e-15 * inc) { n++; w = Math.max(w, (inc - c) / tot); } }
  out(`  ${m.key.padEnd(10)} ${n} energies; worst cut ${(100 * w).toFixed(4)} % of mu`);
}
writeFileSync(new URL('./partition.txt', import.meta.url), lines.join('\n') + '\n');
