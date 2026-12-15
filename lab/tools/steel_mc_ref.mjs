// Reference for the t_shielding.mjs Monte Carlo check (6 MV, 10 cm steel, transmitted share) after the coherent-
// scattering change of 14 December 2026: eight seeds with the engine as it is, and eight with every material's
// coherent share set to zero ('nocoh', coherent booked as absorption, as before the change).
//   node tools/steel_mc_ref.mjs [as-is|nocoh] [seeds=8] [n=300000]
import { boot } from './dom.mjs';
const mode = process.argv[2] || 'as-is', ns = +(process.argv[3] || 8), n = +(process.argv[4] || 300000);
const app = boot({ mods: ['mods/shielding.js'], quiet: true }), BL = app.BL, S = BL.shielding, B = BL.B;
if (mode === 'nocoh') for (const m of B.MATS) if (m && m.pR) m.pR = new Float64Array(m.pR.length);
const v = [];
for (let s = 5; s < 5 + ns; s++) { const r = S.mcTransmission('steel', 'mv6', 10, n, s); v.push(r.share); console.log(`${mode} seed ${s}: share ${(100 * r.share).toFixed(3)} % +- ${(100 * r.rel).toFixed(2)} % (relative)`); }
const m = v.reduce((a, b) => a + b, 0) / v.length, sd = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1));
console.log(`${mode}: mean of ${v.length} seeds x ${n} histories ${(100 * m).toFixed(3)} % +- ${(100 * sd / Math.sqrt(v.length)).toFixed(3)} % (s.e., absolute)`);
