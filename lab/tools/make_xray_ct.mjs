// Offline run of the program's own Monte Carlo engine for the CT dosimetry tab of the x-ray imaging lab.
// A broad parallel beam of one photon energy crosses a PMMA cylinder (head 16 cm, body 32 cm diameter) that is uniform along z
// (so the 2D slice stands for an infinitely wide beam: this is the dose that the pencil-chamber integral measures when the
// whole scatter tail is collected). The dose in cells at the centre and 1 cm under the surface is averaged over all view
// directions (rotating the dose map about the axis), and divided by the free-in-air kerma of the same beam.
// Usage: node tools/make_xray_ct.mjs [histories per energy] [--write]
import { boot } from './dom.mjs';
import { writeFileSync } from 'node:fs';
const app = boot({ mods: ['mods/kv.js'] });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, B = BL.B;
const N = +process.argv[2] || 200000, write = process.argv.includes('--write');
const ENERGIES = [30, 40, 50, 60, 70, 80, 100, 120];     // keV
const hh = 0.25, NA = 6.02214076e23;
// The engine treats coherent scattering as absorption. As on the kilovoltage page, rebuild the PMMA table without it:
// photoelectric = NIST mu_en/rho minus the Klein-Nishina energy transfer; total = that plus Klein-Nishina.
function pmmaTable() {
  const e = B.MATS[BL.ID.pmma], n = B.EGRID.length, ne = NA * e.zOverA, mu = new Float64Array(n), pC = new Float64Array(n);
  for (let i = 0; i < n; i++) { const E = Math.max(B.EGRID[i], 0.01); if (E > 0.6) { mu[i] = e.mu[i]; pC[i] = e.pC[i]; continue; }
    const kn = BL.kv.kleinNishina(E * 1000), c = kn.total * ne, pe = Math.max(0, e.muEn(E) - kn.transfer * ne); mu[i] = (c + pe) * e.rho; pC[i] = c / (c + pe); }
  return { mu, pC };
}
const TAB = process.argv.includes('--engine') ? null : pmmaTable();
function run(Ekev, diam, n) {
  const R = diam / 2, wid = diam + 2, nx = Math.round((diam + 2) / hh), ny = Math.round(wid / hh), xc = nx * hh / 2, yc = ny * hh / 2;
  const W = B.createWorld(nx, ny, hh, {});
  W.mat.fill(0);
  for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) { const x = (ix + 0.5) * hh - xc, y = (iy + 0.5) * hh - yc; if (x * x + y * y <= R * R) W.mat[iy * nx + ix] = BL.ID.pmma; }
  W.ecut = 1;
  const beam = { q: 0, lines: [[Ekev / 1000, 1, 0]], x: 1e-7, y: yc, width: wid };
  // the engine's coherent share (pR, since 14 Dec 2026) is zeroed with the swap: the swapped total leaves coherent out
  const e = B.MATS[BL.ID.pmma], mu0 = e.mu, pC0 = e.pC, pR0 = e.pR; if (TAB) { e.mu = TAB.mu; e.pC = TAB.pC; if (pR0) e.pR = new Float64Array(pR0.length); }
  const batches = 20, per = Math.round(n / batches), rows = [];
  for (let b = 0; b < batches; b++) { B.run(W, beam, per); rows.push(Float64Array.from(W.edep)); }
  e.mu = mu0; e.pC = pC0; if (pR0) e.pR = pR0;
  // per-batch cumulative -> differences
  const cells = [];
  for (let b = 0; b < batches; b++) { const d = new Float64Array(nx * ny); for (let i = 0; i < d.length; i++) d[i] = rows[b][i] - (b ? rows[b - 1][i] : 0); cells.push(d); }
  const rho = B.MATS[BL.ID.pmma].rho, mass = hh * hh * rho;   // g per cm of z
  const flu = per / wid;                                       // photons per cm2 per batch (z length 1 cm)
  const ring = (d, r0, r1) => { let s = 0, c = 0; for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) { const x = (ix + 0.5) * hh - xc, y = (iy + 0.5) * hh - yc, r = Math.hypot(x, y); if (r >= r0 && r < r1) { s += d[iy * nx + ix]; c++; } } return s / c / mass / flu; };  // MeV/g per (photon/cm2)
  const Kair = Ekev / 1000 * B.MATS[BL.ID.air].muEn(Ekev / 1000);     // MeV/g per photon/cm2
  const out = {};
  for (const [name, r0, r1] of [['c', 0, 1.0], ['p', R - 1.5, R - 0.5]]) {
    const v = cells.map(d => ring(d, r0, r1) / Kair), m = v.reduce((a, b) => a + b) / v.length, sd = Math.sqrt(v.reduce((a, b) => a + (b - m) * (b - m), 0) / (v.length - 1) / v.length);
    out[name] = [+m.toFixed(4), +sd.toFixed(4)];
  }
  return out;
}
const res = { head: {}, body: {} };
const t0 = Date.now();
for (const [nm, d] of [['head', 16], ['body', 32]]) for (const E of ENERGIES) { const o = run(E, d, N); res[nm][E] = o; console.log(nm, E, 'keV', 'centre', o.c.join(' +- '), 'periphery', o.p.join(' +- '), ((Date.now() - t0) / 1000).toFixed(0) + ' s'); }
if (write) writeFileSync(new URL('./xray_ct_table.json', import.meta.url), JSON.stringify({ N: N, energies: ENERGIES, hh: hh, res: res }));
process.exit(0);
