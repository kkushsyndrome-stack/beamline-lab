// Rebase the preserved printed point-source calculation; no transport changes or fitted corrections.
// Run from any directory: node path/to/compare.mjs
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const ref = JSON.parse(read('references.json'));
const historical = read('../../2026-12-23/mu_between/pd_ff.txt');
const run = read('pd_ff_rerun.txt').replace(/^\uFEFF/, '');
const lines = historical.split(/\r?\n/).filter(l => /^(cone|ff),/.test(l));
const numerical = text => text.split(/\r?\n/).filter(l => /^(cone|ff),/.test(l));
assert.equal(lines.length, 6, 'expect all six model combinations');
assert.deepEqual(numerical(run), lines, 'printed ratios and standard errors reproduce exactly');
assert.match(run, /rejection weight above 1 \(must be 0\): 0/);
console.log('Historical pd_ff.txt SHA256:', createHash('sha256').update(historical).digest('hex'));
console.log('Rerun: node lab/validation/runs/2026-12-23/mu_between/pd_ff.mjs 4000000 20261230');
console.log('All six printed ratio/SE rows reproduced exactly; rejection weight above 1 = 0.');
console.log('Radii: 3, 5, 7, 10 cm. Printed ratio q = point-source g / historical consensus gL.');
const cons = [.302, .0887, .0262, .00615];
const pct = x => (100 * (x - 1)).toFixed(3);
for (const model of ['light', 'heavy', 'taylor2007']) {
  const rows = ref[model].radial_dose;
  console.log('\n' + model + ': reference gL / historical consensus gL - 1 (%):', rows.map((a,i) => pct(a[1]/cons[i])).join(', '));
  for (const line of lines) {
    const values = [...line.matchAll(/(3|5|7|10) cm ([\d.]+) \(([\d.]+)\)/g)];
    assert.equal(values.length, 4);
    // gP comparison matches the point-source tally; direct gL rebasing is retained only as reference sensitivity.
    assert.deepEqual(values.map(v => +v[1]), rows.map(r => r[0]), 'radii in source and reference must agree');
    const gp = values.map((v,i) => `${(+v[2]*cons[i]/rows[i][2]).toFixed(6)} (${(+v[3]*cons[i]/rows[i][2]).toFixed(6)})`);
    const gl = values.map((v,i) => (+v[2]*cons[i]/rows[i][1]).toFixed(6));
    console.log(line.slice(0, line.indexOf('3 cm')).trim());
    console.log('  point g / reference gP (scaled printed SE):', gp.join(', '));
    console.log('  point g / reference gL (unmatched geometry):', gl.join(', '));
  }
}
const to = ref.light['TO Dose'];
const implied = 100 * to.Y30 / to.L30, radial = ref.light.radial_dose[3][2];
console.log('\nLight TO Dose implied gP10 = 100*Y30/L30 =', implied.toPrecision(14));
console.log('Light radial_dose C38 =', radial, '; TO implied / C38 - 1 (%) =', pct(implied/radial));
console.log('Rounded inputs only: q is printed to .001; q rounding adds at most .0005*cons/reference to each rebased ratio.');
console.log('SE is likewise printed, then rescaled; it excludes reference uncertainty and systematic model error.');
console.log('No PSS dose values used as matching radial-dose references. D-19 stays open; no pass gate is claimed.');
