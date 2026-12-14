// D-04: how the engine's proton CSDA range in water is built, and how much it depends on the mean excitation energy.
// pRange (src/engine.js, buildMaterial) is the trapezoid integral of 1 / S(T) over the proton grid, with S(T) from the
// engine's own Bethe formula (protonStopping: water I = 75 eV, density effect, no shell, Barkas or Bloch terms). No
// PSTAR numbers enter it. This script loads the engine as shipped and a copy with water I = 78 eV (written to the
// system temporary folder; src/engine.js is not changed) and prints both ranges.   node tools/prange_ivalue.mjs
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { lab } from './files.mjs';
const src = readFileSync(join(lab, 'src', 'engine.js'), 'utf8');
const key = "key: 'water', name: 'Water', rho: 1.0, I: 75.0";
if (src.split(key).length !== 2) { console.log('water entry not found once in src/engine.js'); process.exit(1); }
const dir = mkdtempSync(join(tmpdir(), 'prange-')), variant = join(dir, 'engine_I78.js');
writeFileSync(variant, src.replace(key, key.replace('I: 75.0', 'I: 78.0')));
globalThis.window = globalThis;
const load = async p => { delete globalThis.BeamEngine; await import(pathToFileURL(p).href + '?v=' + Math.random()); return globalThis.BeamEngine; };
const A = await load(join(lab, 'src', 'engine.js')), wA = A.MATS.find(m => m.key === 'water');
const B = await load(variant), wB = B.MATS.find(m => m.key === 'water');
const T = [10, 50, 100, 150, 200, 250];
console.log('engine proton CSDA range in water, g/cm2: I = ' + wA.I + ' eV (shipped) and I = ' + wB.I + ' eV (variant)');
for (const t of T) { const a = A.ptab(wA.pRange, t), b = B.ptab(wB.pRange, t); console.log(`prange T ${t} MeV: I75 ${a.toPrecision(5)}  I78 ${b.toPrecision(5)}  change ${(100 * (b / a - 1)).toFixed(2)} %`); }
