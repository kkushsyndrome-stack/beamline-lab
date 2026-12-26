// Existing two-shell Monte Carlo references from the hpdose validation, checked without relaxing its gate.
import { boot } from '../../../../tools/dom.mjs';
const app = boot({ mods: ['mods/hpfield.js', 'mods/hpdose.js'], quiet: true });
if (app.errors.length) throw new Error(JSON.stringify(app.errors));
let bad = 0;
for (const [E, cm, ref] of [[0.316, 0.5, 0.01158], [0.468, 2, 0.00291], [0.661655, 2, 0.01694], [1.25, 4, 0.02542]]) {
  const calc = app.BL.hpdose.lineT(E, [{ mat: 'lead', cm }, { mat: 'concrete', cm: 20 }], true), ratio = calc / ref, pass = ratio > 1 && ratio < 1.25;
  if (!pass) bad++;
  console.log(JSON.stringify({ E_MeV: E, lead_cm: cm, concrete_cm: 20, reference: ref, calculated: calc, ratio, error_percent: 100*(ratio-1), fixed_gate: '1 < ratio < 1.25', pass }));
}
process.exitCode = bad ? 1 : 0;
