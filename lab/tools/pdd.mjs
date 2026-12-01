// Depth dose in water for candidate spectra: node tools/pdd.mjs <label> [label ...]
// Adds up the seeds of each label in tools/spec, rebins to 40 lines, and runs a 5 cm strip beam from a point
// source at 100 cm on a water phantom. Prints the depth of maximum and the dose at 5, 10 and 20 cm.
import '../src/engine.js';
import { readFileSync, readdirSync } from 'node:fs';
const B = globalThis.BeamEngine;
const WATER = B.MATS.findIndex(m => m.key === 'water');
export function loadSpectrum(label, nLines = 40) {
  const files = readdirSync(new URL('./spec/', import.meta.url)).filter(f => f.startsWith(label + '_'));
  let bins = null, E0 = 0, n = 0, photons = 0;
  for (const f of files) {
    const txt = readFileSync(new URL('./spec/' + f, import.meta.url), 'utf8').trim();
    if (!txt) continue;
    const o = JSON.parse(txt);
    E0 = o.E0; n += o.n; photons += o.photons;
    if (!bins) bins = o.bins.slice(); else for (let i = 0; i < bins.length; i++) bins[i] += o.bins[i];
  }
  const top = E0 * 1.02, per = bins.length / nLines, lines = [];
  for (let k = 0; k < nLines; k++) {
    let w = 0, e = 0;
    for (let i = Math.round(k * per); i < Math.round((k + 1) * per); i++) { const E = (i + 0.5) / bins.length * top; w += bins[i]; e += bins[i] * E; }
    if (w > 0) lines.push([+(e / w).toFixed(4), +(w / photons).toFixed(6)]);
  }
  let mean = 0; for (const l of lines) mean += l[0] * l[1];
  return { label, E0, n, photons, lines, mean };
}
export function pdd(lines, n, ssd = 100, width = 5) {
  const W = B.createWorld(160, 100, 0.25); W.mat.fill(WATER);
  W.pt = { x: 0.01 - ssd, y: 12.5, ref: ssd };
  B.seed(77);
  B.run(W, { q: 0, lines: lines.map(l => [l[0], l[1], 0]), x: 0.01, y: 12.5, width, pt: { x: 0.01 - ssd, y: 12.5 } }, n);
  const d = [];
  for (let ix = 0; ix < 160; ix++) { let e = 0; for (let iy = 47; iy < 53; iy++) e += W.edep[iy * 160 + ix]; d.push(e); }
  const s = d.map((v, i) => (i > 0 && i < 159 ? (d[i - 1] + 2 * v + d[i + 1]) / 4 : v));
  let im = 0; for (let i = 1; i < 80; i++) if (s[i] > s[im]) im = i;
  const at = z => { const x = z / 0.25 - 0.5, i = Math.floor(x); return (s[i] + (x - i) * (s[i + 1] - s[i])) / s[im] * 100; };
  return { dmax: (im + 0.5) * 0.25, d5: at(5), d10: at(10), d20: at(20) };
}
if (process.argv[1] && process.argv[1].endsWith('pdd.mjs')) {
  for (const label of process.argv.slice(2)) {
    const sp = loadSpectrum(label), t0 = performance.now(), r = pdd(sp.lines, 1500000);
    console.log(`${label}: E0 ${sp.E0} MeV, ${sp.photons} photons from ${sp.n} electrons, mean ${sp.mean.toFixed(2)} MeV | dmax ${r.dmax.toFixed(2)} cm, D5 ${r.d5.toFixed(1)}%, D10 ${r.d10.toFixed(1)}%, D20 ${r.d20.toFixed(1)}%, TPR20,10 ${(1.2661 * r.d20 / r.d10 - 0.0595).toFixed(3)}  (${((performance.now() - t0) / 1000).toFixed(0)} s)`);
  }
}
