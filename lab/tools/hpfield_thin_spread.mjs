// Seed spread of the hpfield test "a very thin slab: buildup close to 1" (Cs-137, lead 0.1 cm), gate 1 +- 0.12.
//   node tools/hpfield_thin_spread.mjs [histories ...]   10 seeds each, seeds 12345 + 1000 k
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/hpfield.js', 'mods/uncert.js'], content: [], quiet: true });
const P = app.BL.hpfield;
const Ns = process.argv.slice(2).map(Number); if (!Ns.length) Ns.push(20000, 80000);
for (const n of Ns) {
  const t0 = Date.now(), B = [];
  for (let k = 0; k < 10; k++) B.push(P.slabMC({ nuc: 'cs137', mat: 'lead', t: 0.1, n, seed: 12345 + 1000 * k }).B);
  const m = B.reduce((a, b) => a + b) / 10, sd = Math.sqrt(B.reduce((a, b) => a + (b - m) ** 2, 0) / 9);
  console.log(`n ${n}: B ${B.map(x => x.toFixed(3)).join(' ')}`);
  console.log(`n ${n}: mean ${m.toFixed(3)}, sd ${sd.toFixed(3)}, gate edge 1.12 is ${((1.12 - m) / sd).toFixed(1)} sd above the mean, ${B.filter(x => Math.abs(x - 1) >= 0.12).length} of 10 seeds fail, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
