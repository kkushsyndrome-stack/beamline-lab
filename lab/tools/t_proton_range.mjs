// Proton range interpolation and boundary-step regression. Run: node tools/t_proton_range.mjs
// These checks concern numerical consistency, not an independent physics reference.
import '../src/engine.js';
import { readFileSync } from 'node:fs';
import { boot } from './dom.mjs';
const B = globalThis.BeamEngine, grid = B.PGRID;
let failures = 0;
const check = (name, pass, detail = '') => { console.log((pass ? 'ok   ' : 'FAIL ') + name + (detail ? '  ' + detail : '')); if (!pass) failures++; };
const rel = (a, b) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-30);
const next = (x, up) => { const a = new Float64Array([x]), b = new BigUint64Array(a.buffer); b[0] += up ? 1n : -1n; return a[0]; };
let worstE = 0, worstR = 0, worstAnchor = 0;
for (const m of B.MATS.filter(m => m.pRange)) {
  for (let i = 0; i < grid.length; i++) {
    worstAnchor = Math.max(worstAnchor, rel(B.ptab(m.pRange, grid[i]), m.pRange[i]));
    for (const f of [0, 0.13, 0.5, 0.87]) {
      if (i === grid.length - 1 && f) continue;
      const E = f ? grid[i] * Math.pow(grid[i + 1] / grid[i], f) : grid[i];
      const R = B.ptab(m.pRange, E), backE = B.pinv(m.pRange, R);
      worstE = Math.max(worstE, rel(backE, E));
      worstR = Math.max(worstR, rel(B.ptab(m.pRange, backE), R));
    }
  }
  check(m.key + ' endpoint anchors and clamps', B.ptab(m.pRange, 0) === m.pRange[0] && B.ptab(m.pRange, Infinity) === m.pRange.at(-1) && B.pinv(m.pRange, Infinity) === grid.at(-1));
  check(m.key + ' subcutoff terminal range remains linear and nonnegative', B.pinv(m.pRange, 0) === 0 && B.pinv(m.pRange, -1) === 0 && Math.abs(B.pinv(m.pRange, m.pRange[0] / 2) - B.HCUT / 2) < 1e-12);
  const top = grid.at(-1), energies = [330, top];
  let below = top, above = top;
  for (let k = 0; k < 4; k++) { below = next(below, false); above = next(above, true); energies.push(below, above); }
  check(m.key + ' upper energy ULP neighbors stay finite and bounded', energies.every(E => Number.isFinite(B.ptab(m.pRange, E)) && B.ptab(m.pRange, E) <= m.pRange.at(-1) && B.pinv(m.pRange, B.ptab(m.pRange, E)) <= top));
  const r0 = B.ptab(m.pRange, 150);
  check(m.key + ' exact-step and ULP-overstep residuals never become negative', B.pinv(m.pRange, r0 - r0) === 0 && B.pinv(m.pRange, r0 - next(r0, true)) === 0);
}
console.log('upper tabulated energy ' + grid.at(-1).toPrecision(17) + ' MeV; nominal 330 MeV');
check('all material range table anchors retained to rounding precision', worstAnchor < 2e-13, String(worstAnchor));
check('all material energy roundtrips on active proton domain', worstE < 2e-13, String(worstE));
check('all material range roundtrips on active proton domain', worstR < 2e-13, String(worstR));
// An arbitrary series of physical range decrements must telescope to the same range,
// independent of how many boundary steps divide the path, above the transport cutoff.
for (const key of ['water', 'bone', 'lung', 'aluminium', 'lead']) {
  const m = B.MATS.find(m => m.key === key);
  for (const E0 of [1.000001, 10, 70.2, 150.2, 228.7, grid.at(-1)]) {
    const R0 = B.ptab(m.pRange, E0), Rcut = m.pRange[0], paths = [];
    for (const divisions of [10, 100, 1000]) {
      let E = E0, path = 0;
      const t = (R0 - Rcut) / divisions;
      for (let k = 0; k < divisions; k++) { E = B.pinv(m.pRange, B.ptab(m.pRange, E) - t); path += t; }
      const residual = B.ptab(m.pRange, E);
      paths.push(path);
      check(key + ' ' + E0.toFixed(6) + ' MeV: ' + divisions + ' range decrements conserve path', Math.abs(path + residual - R0) < 1e-10 * Math.max(1, R0) && Math.abs(E - B.HCUT) < 1e-8, 'terminal ' + E.toPrecision(10) + ' MeV');
    }
    check(key + ' ' + E0.toFixed(6) + ' MeV: step-size convergence', Math.max(...paths) - Math.min(...paths) < 1e-10 * Math.max(1, R0));
  }
}
// Use the recorded bench readings here. The separate fine-grid tutorial has a
// different scoring band and its own calibration in t_set2.mjs.
const log = readFileSync(new URL('../validation/runs/2026-12-27/proton/truth_proton.txt', import.meta.url), 'utf8');
const readings = ['none', 'bone', 'lung'].map(id => Number(log.match(new RegExp('insert ' + id + ': R80 ([0-9.]+)'))?.[1]));
const app = boot({ mods: [], quiet: true, start: false });
const keys = app.BL.ASSIGNMENTS.find(a => a.id === 'bragg').steps;
check('bench assignment loads without errors', app.errors.length === 0);
check('water and inserts use the recorded bench ranges', [0, 1, 3].every((k, i) => keys[k].ans === readings[i]));
check('bone stopping power follows the shift in the two measurements', Math.abs(keys[2].ans(readings) - 1.68) < 1e-10);
console.log(failures ? failures + ' checks failed' : 'all proton range checks passed');
process.exitCode = failures ? 1 : 0;
