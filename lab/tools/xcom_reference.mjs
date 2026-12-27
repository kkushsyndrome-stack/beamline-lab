// Shared D-20 comparison data. Energies in MeV and mass coefficients in cm2/g.
// enReference is an estimate from XCOM components normalized to the two surrounding NIST
// absorption values. XCOM does not tabulate mass energy-absorption coefficients.
import { readFileSync } from 'node:fs';
// XCOM rows by element: [E, coherent, incoherent, photoelectric, pair, total], cm2/g; an edge energy has two rows (below, above)
const X = {};
{ let Z = 0; for (const l of readFileSync(new URL('../validation/runs/2026-12-23/mu_between/xcom_between.txt', import.meta.url), 'utf8').split(/\r?\n/)) {
  if (l.startsWith('# Z ')) X[Z = +l.slice(4)] = []; else if (/^\d/.test(l)) X[Z].push(l.split(' ').map(Number)); } }
const ASKED = [0.01107, 0.01225, 0.01355, 0.01612, 0.01732, 0.01861, 0.02007, 0.02022, 0.02213, 0.02272, 0.02318, 0.024, 0.02449, 0.02711, 0.0272, 0.02747, 0.03098, 0.03171, 0.03224, 0.03464,
  0.03549, 0.03722, 0.04229, 0.04472, 0.04729, 0.05233, 0.05477, 0.05733, 0.06447, 0.06928, 0.07445, 0.08459, 0.08944, 0.09457, 0.1107, 0.1225, 0.1355, 0.1405, 0.1612, 0.1732, 0.1861, 0.2449,
  0.3464, 0.4472, 0.5477, 0.662, 0.6928, 0.8944, 1.118, 1.369, 1.732, 2.449, 3.464, 4.472, 5.477, 6.928, 8.944, 12.25, 17.32];
const EDGES = {}; for (const Z of Object.keys(X)) EDGES[Z] = X[Z].filter((r, i, a) => i && a[i - 1][0] === r[0]).map(r => r[0]);
const nearEdge = (comp, E) => Object.keys(comp).some(Z => EDGES[Z].some(e => Math.abs(E / e - 1) < 0.005));
// one column of a material at an energy of the pages (0.07 %: XCOM prints edges with 4 digits); at an edge the lower or the upper row
function part(comp, E, col, below) {
  let s = 0;
  for (const Z of Object.keys(comp)) {
    const r = X[Z].filter(q => Math.abs(q[0] / E - 1) < 7e-4), d = Math.min(...r.map(q => Math.abs(q[0] / E - 1))), q = r.filter(v => Math.abs(v[0] / E - 1) === d);
    if (!q.length) return NaN;
    s += comp[Z] * (below ? q[0] : q[q.length - 1])[col];
  }
  return s;
}
const ME = 0.51099895;
function comptonShare(E) {             // mean share of the photon energy that the electron gets, Klein-Nishina, by quadrature
  const k = E / ME, n = 400; let s = 0, t = 0;
  for (let i = 0; i < n; i++) { const c = -1 + (i + 0.5) * 2 / n, r = 1 / (1 + k * (1 - c)), d = r * r * (r + 1 / r - 1 + c * c); s += d; t += d * (1 - r); }
  return t / s;
}
const model = (comp, E, below) => part(comp, E, 3, below) + part(comp, E, 2, below) * comptonShare(E) + (E > 2 * ME ? part(comp, E, 4, below) * (1 - 2 * ME / E) : 0);
function enReference(comp, T, E) {
  let j = 0; while (j < T.length - 2 && T[j + 1][0] <= E) j++;
  const a = T[j], b = T[j + 1], qa = a[1] / model(comp, a[0], false), qb = b[1] / model(comp, b[0], true);
  return model(comp, E) * (qa + (qb - qa) * (1 / E - 1 / a[0]) / (1 / b[0] - 1 / a[0]));
}

export { ASKED, nearEdge, part, enReference };
