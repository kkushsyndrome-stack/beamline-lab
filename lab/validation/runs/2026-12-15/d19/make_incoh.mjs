// D-19 step 1: build the INCOH strings for src/engine.js from the XCOM element tables, in the same format as COH.
// The same builder applied to the coh column must reproduce the engine's embedded COH strings exactly (checked here).
// Run from lab/:  node validation/runs/2026-12-15/d19/make_incoh.mjs   (prints the INCOH block; check result on stderr)
import { readFileSync } from 'node:fs';
const X = {}; let Z = null;
for (const l of readFileSync(new URL('../../2026-12-14/xcom/xcom_elements.txt', import.meta.url), 'utf8').split(/\r?\n/)) {
  const m = l.match(/^# Z (\d+) [A-Za-z]+\s*$/); if (m) { Z = +m[1]; X[Z] = []; continue; }
  if (/^# SANITY/.test(l)) Z = null;
  if (!l.trim() || l[0] === '#' || Z === null) continue;
  X[Z].push(l.split('#')[0].trim().split(/\s+/).map(Number));
}
const src = readFileSync(new URL('../../../../src/engine.js', import.meta.url), 'utf8');
const COH_E = src.match(/const COH_E = '([^']+)'/)[1].split(' ').map(Number);
const cohBlock = src.match(/const COH = \{([\s\S]*?)\n  \};/)[1];
const COH = {}; for (const m of cohBlock.matchAll(/(\d+): '([^']+)'/g)) COH[+m[1]] = m[2];
// one value per COH_E grid energy (the first row at that energy); rows at energies off the grid are edge rows, E:value
// (an edge energy is kept once: the column is continuous there)
function build(Z, col) {
  const rows = X[Z], main = [], extra = [], seen = new Set();
  for (const r of rows) {
    if (seen.has(r[0])) continue; seen.add(r[0]);
    if (COH_E.includes(r[0])) main.push(r); else extra.push(r);
  }
  if (main.length !== COH_E.length) throw new Error('Z ' + Z + ': grid rows ' + main.length);
  const fmt = v => v.toExponential().replace('e+', 'e');
  let s = main.map(r => fmt(r[col])).join(' ');
  if (extra.length) s += ' | ' + extra.map(r => String(r[0]) + ':' + fmt(r[col])).join(' ');
  return s;
}
let bad = 0;
for (const z of Object.keys(COH)) if (build(+z, 1) !== COH[z]) { bad++; console.error('COH mismatch Z', z, '\n ', build(+z, 1).slice(0, 200), '\n ', COH[z].slice(0, 200)); }
console.error(`COH reproduced exactly for ${Object.keys(COH).length - bad} of ${Object.keys(COH).length} elements`);
// incoherent continuity at edge rows (both rows equal), checked
let disc = 0;
for (const z of Object.keys(X)) { const r = X[z]; for (let j = 0; j + 1 < r.length; j++) if (r[j][0] === r[j + 1][0] && r[j][2] !== r[j + 1][2]) disc++; }
console.error(`incoh rows that differ at a duplicated edge energy: ${disc}`);
console.log('  const INCOH = {');
for (const z of Object.keys(COH)) console.log(`    ${z}: '${build(+z, 2)}',`);
console.log('  };');
