// Mechanism and boundary checks for the deferred beam corrections; run through the normal app loader.
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/a_beams.js', 'mods/a_machines.js'], quiet: true });
if (app.errors.length) throw new Error(JSON.stringify(app.errors));
const B = app.BL.beams; let bad = 0;
const check = (name, pass, value) => { console.log((pass ? 'PASS ' : 'FAIL ') + name + ': ' + value); if (!pass) bad++; };
for (const id of ['x6', 'tb6x', 'vhd6x']) {
  const m = B.get(id), a = m.tpr(20, 2), b = m.pdd(10, 1, 100);
  check(id + ' finite secondary-electron range prevents depth-loss collapse', a > 0.58 && a < 0.72 && b > 45 && b < 65, [a, b]);
}
// Sigamani et al. 2016, doi:10.4103/0971-6203.181648, Results, Build-up dose curves:
// corrected NACP-02 values, SSD 100 cm, 10 cm square; not the detector's effective depth of 1 mm.
for (const [id, surface] of [['x6', 17.3], ['x10', 13.4]]) {
  const m = B.get(id), p = m.pdd(0, 10, 100);
  check(id + ' approximate entrance boundary within 4 percentage points', Math.abs(p - surface) < 4, p);
  check(id + ' reference normalisation', Math.abs(m.pdd(m.dmax(10), 10, 100) - 100) < 1e-8, m.dmax(10));
}
// Independent midpoint integration of a normal density. No erf implementation is shared with the model.
const integral = (half, sigma) => { const n = 40000, dx = 2 * half / n; let q = 0; for (let i = 0; i < n; i++) { const x = -half + (i + 0.5) * dx; q += Math.exp(-x*x/(2*sigma*sigma)) * dx / (sigma * Math.sqrt(2*Math.PI)); } return q; };
for (const id of ['e6', 'e12', 'e20']) {
  const m = B.get(id), s = 3, p = B.ELECTRON[id], ratio = z => { const sigma = m.penumbra(z, s) / 16.832, g = (100 + z) / 100; return (integral(s*g/2, sigma) / integral(10*g/2, sigma)) ** 2; };
  const predicted = 100 * m.scp(s) / (1 + 0.01*Math.log(s/10)) * m.pdd(3, s, 100) / m.pdd(3, 10, 100);
  check(id + ' profile Gaussian integrates to the axis loss', Math.abs(predicted / (100*ratio(3)) - 1) < 0.001, [predicted, 100*ratio(3)]);
}
const e = B.get('e12'); let z = e.dmax(3); while (e.pdd(z, 3, 100) > 90 && z < 8) z += 0.001;
check('12 MeV 3 cm R90 recorded as a typical estimate', z > 3 && z < 3.7, z);
// A4 has no matching 3 cm data. This checks the actual definition, not an assumed trend across energies.
for (const s of [1, 3, 6, 10, 20]) { const m = B.get('x10'); check('10 MV Scp = Sc Sp, ' + s + ' cm', Math.abs(m.scp(s) - m.sc(s)*m.sp(s)) < 1e-9, m.sp(s)); }
console.log(bad ? bad + ' failures' : 'all deferred mechanism checks passed');
process.exitCode = bad ? 1 : 0;
