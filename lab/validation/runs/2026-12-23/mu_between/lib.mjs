// The XCOM values of xcom_between.txt as rows [E, coh, inc, pe, pair, total] per element; loader of an engine.
import { readFileSync } from 'node:fs';
const here = f => new URL(f, import.meta.url);
const ALL = {}; let z = 0;
for (const l of readFileSync(here('xcom_between.txt'), 'utf8').split(/\r?\n/)) { const m = l.match(/^# Z (\d+)/); if (m) ALL[z = +m[1]] = []; else if (l && l[0] !== '#') ALL[z].push(l.split(' ').map(Number)); }
const page = Z => ALL[Z];
const C = {};
const IX = {};
export const rowsOf = Z => C[Z] || (C[Z] = page(Z));
// XCOM value at a requested energy, no interpolation: k 1 coh 2 inc 3 pe 4 pair 5 total; upper branch if the energy is an edge
export function xcom(comp, E, k) { let s = 0; for (const Z of Object.keys(comp)) { const r = (IX[Z + ":" + E] || (IX[Z + ":" + E] = rowsOf(+Z).filter(q => Math.abs(q[0] / E - 1) < 1e-6))); if (!r.length) return NaN; s += comp[Z] * r[r.length - 1][k]; } return s; }
export const asked = readFileSync(here('energies.txt'), 'utf8').trim().split(/\s+/).map(Number);
export async function engine(root) { globalThis.window = globalThis; await import('file:///' + root + '/src/engine.js'); return globalThis.BeamEngine; }
export const comps = src => { const o = {}; for (const b of src.split(/\{ key: '/).slice(1)) { const k = b.match(/^\w+/)[0], c = b.match(/comp: (\{[^}]*\})/); if (c && !o[k]) o[k] = eval('(' + c[1] + ')'); } return o; };
