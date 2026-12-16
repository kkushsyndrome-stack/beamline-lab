// D-16 gate 2 (pre-registered in NOTES.md): thin water sphere (R = 0.02 cm, 1e7 histories), energy absorbed per interacting
// photon against the NIST mu_en/mu of water held by the engine, switch on and off. Gate: within 3 % at 30, 60, 100, 140.5 keV.
// Run from lab/: node validation/runs/2026-12-16/d16/thin_sphere_gate.mjs
const { boot } = await import('../../../../tools/dom.mjs');
const app = boot({ mods: ['mods/a_nm.js'], content: [], quiet: true });
const e = globalThis.BeamEngine, N = app.BL.nm, f = (v, d) => (+v).toFixed(d);
for (const on of [true, false]) {
  e.configure({ boundIncoh: on }); const w = e.MATS.find(m => m.key === 'water');
  console.log('switch ' + (on ? 'ON' : 'off') + ', engine opts ' + JSON.stringify(e.opts));
  for (const keV of [20, 30, 60, 100, 140.5]) {
    const a = N.sphereAF(keV, 0.02, 1e7, 5), nInt = a.n * (1 - a.escUncollided), r = a.phi / (1 - a.escUncollided), se = a.err / (1 - a.escUncollided), en = w.muEn(keV / 1000) / w.muRho(keV / 1000);
    const ok = Math.abs(r / en - 1) <= 0.03;
    console.log('  ' + keV + ' keV  absorbed/interacting ' + f(r, 4) + ' +- ' + f(se, 4) + '  NIST mu_en/mu ' + f(en, 4) + '  ratio ' + f(r / en, 4) + ' +- ' + f(se / en, 4) + '  interacting ' + Math.round(nInt) + '  pC ' + f(e.tab(w.pC, keV / 1000), 4) + '  ' + (keV === 20 ? '(diagnostic, not a gate)' : on ? (ok ? 'PASS' : 'FAIL') : '(off: reference)'));
  }
}
process.exit(0);
