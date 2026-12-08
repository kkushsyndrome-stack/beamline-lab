// Writes src/spectra.js from the chosen head runs in tools/spec. node tools/make_spectra.mjs
import { writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { loadSpectrum } from './pdd.mjs';
const CHOSEN = [
  ['mv6', '6 MV', 'mv6_66f25', '6.6 MeV electrons; target 1 mm tungsten on 2.5 mm copper; 2.5 cm copper flattening filter'],
  ['mv10', '10 MV', 'mv10_105f45', '10.5 MeV electrons; target 1.5 mm tungsten on 4 mm copper; 4.5 cm copper flattening filter'],
  ['mv15', '15 MV', 'mv15_140', '14 MeV electrons; target 2 mm tungsten on 6 mm copper; 4 cm copper flattening filter'],
  ['mv18', '18 MV', 'mv18_190', '19 MeV electrons; target 2 mm tungsten on 8 mm copper; 5 cm copper flattening filter'],
  ['fff6', '6 MV, no flattening filter', 'fff6_66', '6.6 MeV electrons; target 1 mm tungsten on 2.5 mm copper; 2 mm copper plate in place of the filter'],
  ['fff10', '10 MV, no flattening filter', 'fff10_115', '11.5 MeV electrons; target 1.5 mm tungsten on 4 mm copper; 2 mm copper plate in place of the filter'],
];
// The run data hold NCS = 100 scoring bins. The lines must be whole groups of bins: 40 groups of 2.5 bins gave
// alternately 3 and 2 bins per line and a saw-tooth in the shares (7 December 2026 review). 50 groups = 2 bins each; a group with no photons gives no line, so each spectrum in src/spectra.js has 49 lines (counted on 8 December 2026).
const NLINES = 50;
{
  const f0 = readdirSync(new URL('./spec/', import.meta.url)).find(f => f.startsWith(CHOSEN[0][2] + '_'));
  const nb = JSON.parse(readFileSync(new URL('./spec/' + f0, import.meta.url), 'utf8')).bins.length;
  if (nb % NLINES !== 0) throw new Error(`${NLINES} lines do not divide the ${nb} scoring bins evenly`);
}
let out = `/* Photon spectra of a generic linac head, computed with this engine (tools/spectrum.mjs): electrons on a tungsten and
 * copper target, a copper flattening filter, photons scored 20 cm from the target within 7 degrees of the axis.
 * The electron energies were chosen so that the depth dose in water matches a typical beam of each nominal energy,
 * which is how a beam is named in the clinic. No manufacturer's data is involved. [energy MeV, share of photons] */
(function () {
  'use strict';
  window.BL.SPECTRA = {
    co60: { name: 'Cobalt-60', q: 0, lines: [[1.173, 1], [1.332, 1]], max: 1.332, note: 'two gamma rays, 1.173 and 1.332 MeV' },
    cs137: { name: 'Caesium-137', q: 0, lines: [[0.662, 1]], max: 0.662, note: 'one gamma ray, 0.662 MeV' },
`;
for (const [key, name, label, note] of CHOSEN) {
  const sp = loadSpectrum(label, NLINES);
  out += `    ${key}: { name: '${name}', q: 0, max: ${sp.E0}, mean: ${sp.mean.toFixed(3)}, note: '${note}',\n      lines: ${JSON.stringify(sp.lines)} },\n`;
  console.log(key, label, 'photons', sp.photons, 'mean', sp.mean.toFixed(3));
}
out += '  };\n})();\n';
writeFileSync(new URL('../src/spectra.js', import.meta.url), out);
