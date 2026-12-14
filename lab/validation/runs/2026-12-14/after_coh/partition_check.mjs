// D-03 coherent change, check (a): partition of the engine's photon attenuation against NIST XCOM, totals against the
// engine at HEAD, clipping of the coherent share, and composition coverage. Run from lab/:
//   node validation/runs/2026-12-14/after_coh/partition_check.mjs
// Writes partition.txt next to this file. XCOM columns: element tables in ../xcom/xcom_elements.txt; water and bone by
// the mixture rule over the elements (the weight fractions in MATERIAL_DATA), as XCOM forms compounds.
import { readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

const load = src => { const c = {}; new Function('globalThis', src.replace(/\r\n/g, '\n'))(c); return c.BeamEngine; };
const NEW = load(readFileSync(new URL('../../../../src/engine.js', import.meta.url), 'utf8'));
const OLD = load(execSync('git show HEAD:lab/src/engine.js', { encoding: 'utf8', maxBuffer: 1 << 26 }));
const lines = []; const out = s => { lines.push(s); console.log(s); };

// XCOM element tables
const X = {}; let Z = null;
for (const l of readFileSync(new URL('../xcom/xcom_elements.txt', import.meta.url), 'utf8').split(/\r?\n/)) {
  const m = l.match(/^# Z (\d+) [A-Za-z]+\s*$/); if (m) { Z = +m[1]; X[Z] = []; continue; }
  if (!l.trim() || l[0] === '#') continue;
  X[Z].push(l.split('#')[0].trim().split(/\s+/).map(Number));
}
function xel(Z, col, E) {                     // log-log; at a duplicated edge energy the upper row
  const r = X[Z]; let j = 0; while (j < r.length - 2 && r[j + 1][0] <= E) j++;
  const a = r[j], b = r[j + 1]; if (b[0] === a[0]) return b[col];
  if (a[col] > 0 && b[col] > 0) return a[col] * Math.pow(b[col] / a[col], Math.log(E / a[0]) / Math.log(b[0] / a[0]));
  return a[col] + (b[col] - a[col]) * Math.log(E / a[0]) / Math.log(b[0] / a[0]);
}
const comps = { water: { 1: 0.111898, 8: 0.888102 }, lead: { 82: 1 },
  bone: { 1: 0.034, 6: 0.155, 7: 0.042, 8: 0.435, 11: 0.001, 12: 0.002, 15: 0.103, 16: 0.003, 20: 0.225 } };
const xmix = (key, col, E) => Object.entries(comps[key]).reduce((s, [z, w]) => s + w * xel(+z, col, E), 0);

const head = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim();
out(`# partition_check.mjs  ${new Date().toISOString()}  node ${process.version}  HEAD ${head} with uncommitted engine change`);
out('# cm2/g. Engine values exact at E (muX, pCx, pPx, pRx); photo = mu - KN - pair - coh. XCOM: incoh, pair_total, coh, photo, total.');
const f = x => x.toExponential(3).padStart(10);
for (const key of ['water', 'lead', 'bone']) {
  const mN = NEW.MATS.find(m => m.key === key), mO = OLD.MATS.find(m => m.key === key);
  out(`\n${key}`);
  out('  E(MeV)  | engine: KN        pair       coh        photo      total     | XCOM: incoh      pair       coh        photo      total');
  for (const E of [0.03, 0.1, 1, 10]) {
    const tot = mN.muX(E) / mN.rho, c = tot * mN.pCx(E), p = tot * mN.pPx(E), r = tot * mN.pRx(E), ph = tot - c - p - r;
    out(`  ${String(E).padEnd(7)} | ${f(c)} ${f(p)} ${f(r)} ${f(ph)} ${f(tot)} | ${f(xmix(key, 2, E))} ${f(xmix(key, 4, E))} ${f(xmix(key, 1, E))} ${f(xmix(key, 3, E))} ${f(xmix(key, 5, E))}`);
  }
}

// totals, Compton and pair shares unchanged, every material, every grid point and the exact accessors at 200 energies
out('\nchanges against HEAD (max relative difference over the grid and 200 log-spaced energies, 0.01 to 20 MeV):');
let worst = 0;
for (const mN of NEW.MATS) {
  const mO = OLD.MATS.find(m => m.key === mN.key); if (!mN.rho || !mN.mu) continue;
  let d = 0;
  for (let i = 0; i < NEW.NG; i++) for (const k of ['mu', 'pC', 'pP']) { const a = mN[k][i], b = mO[k][i]; if (a !== b) d = Math.max(d, Math.abs(a - b) / Math.max(Math.abs(b), 1e-300)); }
  for (let i = 0; i < 200; i++) { const E = 0.01 * Math.pow(2000, i / 199); for (const k of ['muX', 'pCx', 'pPx']) { const a = mN[k](E), b = mO[k](E); if (a !== b) d = Math.max(d, Math.abs(a - b) / Math.max(Math.abs(b), 1e-300)); } }
  worst = Math.max(worst, d);
}
out(`  mu, pC, pP (grid) and muX, pCx, pPx (exact), all materials: ${worst}`);

// coverage and clipping
out('\nmaterials with a density and their composition:');
const noComp = NEW.MATS.filter(m => m.rho && !m.cohRho).map(m => m.key);
out(`  ${NEW.MATS.filter(m => m.rho).length} with a density; without comp: ${noComp.length ? noComp.join(', ') : 'none'}`);
out('\ncoherent cut back (XCOM coh above mu - KN - pair), 400 log-spaced energies 0.01 to 20 MeV:');
for (const m of NEW.MATS) {
  if (!m.rho || !m.cohRho) continue;
  let n = 0, maxAbs = 0, maxRel = 0, at = 0, lo = Infinity, hi = 0;
  for (let i = 0; i < 400; i++) {
    const E = 0.01 * Math.pow(2000, i / 399), tot = m.muX(E) / m.rho, r = tot * m.pRx(E), x = m.cohRho(E);
    if (x - r > 1e-12 * x) { n++; lo = Math.min(lo, E); hi = Math.max(hi, E); if ((x - r) / x > maxRel) { maxRel = (x - r) / x; maxAbs = (x - r) / tot; at = E; } }
  }
  out(`  ${m.key.padEnd(10)} ${n ? `${n} energies in ${lo.toPrecision(3)}-${hi.toPrecision(3)} MeV; worst at ${at.toPrecision(3)} MeV: coherent cut by ${(100 * maxRel).toFixed(2)} % of coh = ${(100 * maxAbs).toFixed(4)} % of mu` : 'none'}`);
}

// cone of the angular model
out('\ncone cosine c of the coherent model (and the angle acos c, degrees):');
for (const key of ['water', 'lead']) {
  const m = NEW.MATS.find(x => x.key === key);
  for (let j = 0; j < m.cohN; j++) out(`  ${key} element ${j}: ` + [0.03, 0.1, 1, 10].map(E => { const i = NEW.gi(E) | 0, c = m.cohCos[j * NEW.NG + i]; return `${E} MeV ${c.toFixed(5)} (${(Math.acos(c) * 180 / Math.PI).toPrecision(3)})`; }).join('  '));
}
writeFileSync(new URL('partition.txt', import.meta.url), lines.join('\n') + '\n');
