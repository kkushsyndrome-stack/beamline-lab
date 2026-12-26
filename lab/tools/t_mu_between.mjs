// D-20: total attenuation and energy absorption between the energies of the NIST tables. Run: node tools/t_mu_between.mjs
// Set ENGINE=<path to an engine.js> to run the checks against another copy (the engine before 23 Dec 2026 fails 1, 2, 4, 5 and 6).
// Reference: NIST XCOM (SRD 8), element pages read on 23 Dec 2026 at 59 energies that are not in the NIST tables, 11 keV to 17 MeV
// (validation/runs/2026-12-23/mu_between/xcom_between.txt). An energy within 0.5 % of an absorption edge is left out.
//  1. mu/rho of every material and of the elements O, Ge and Bi within 1 % of XCOM, as read and as used in transport
//     (240-point grid, or exact in a cell with an edge);
//  2. mu_en/rho of every material within 1 % of a reference made of XCOM parts: photoelectric + incoherent x Klein-Nishina energy
//     share + pair x (1 - 2m/E), scaled to the NIST mu_en at the two table energies around it, the factor linear in 1/E;
//  3. at every energy of a table the table's own value comes back, on both sides of each edge;
//  4. one NIST point left out and read from its neighbours, total and mu_en: within 3 %. This does not use the model of 2, and the
//     interval is twice as wide as in use, so it is a guard and not the accuracy;
//  5. mu_en/rho of water within 1 % of Seltzer et al. 2003 at the photon energies of I-125 and Pd-103;
//  6. a table that ends below 1 MeV is read like the full one (tableMaterial, used by the pages with tables of their own);
//  7. the parts add up: photoelectric, Compton, pair and coherent shares are between 0 and 1 and do not exceed 1 together.
// Not covered: tungsten between its L edges at 11.54 and 12.10 keV, where the NIST table itself is above XCOM (3.8 % at its point at 11.82 keV).
import { readFileSync } from 'node:fs';
const enginePath = process.env.ENGINE || new URL('../src/engine.js', import.meta.url).href;
await import(enginePath.startsWith('file:') ? enginePath : 'file:///' + enginePath.replace(/\\/g, '/'));
const B = globalThis.BeamEngine;
let failures = 0;
function check(name, ok, detail) { if (!ok) failures++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (detail ? '  ' + detail : '')); }

// XCOM rows by element: [E, coherent, incoherent, photoelectric, pair, total], cm2/g; an edge energy has two rows (below, above)
const X = {};
{ let Z = 0; for (const l of readFileSync(new URL('../validation/runs/2026-12-23/mu_between/xcom_between.txt', import.meta.url), 'utf8').split(/\r?\n/)) {
  if (l.startsWith('# Z ')) X[Z = +l.slice(4)] = []; else if (/^\d/.test(l)) X[Z].push(l.split(' ').map(Number)); } }
const ASKED = [0.01107, 0.01225, 0.01355, 0.01612, 0.01732, 0.01861, 0.02007, 0.02022, 0.02213, 0.02272, 0.02318, 0.024, 0.02449, 0.02711, 0.0272, 0.02747, 0.03098, 0.03171, 0.03224, 0.03464,
  0.03549, 0.03722, 0.04229, 0.04472, 0.04729, 0.05233, 0.05477, 0.05733, 0.06447, 0.06928, 0.07445, 0.08459, 0.08944, 0.09457, 0.1107, 0.1225, 0.1355, 0.1405, 0.1612, 0.1732, 0.1861, 0.2449,
  0.3464, 0.4472, 0.5477, 0.662, 0.6928, 0.8944, 1.118, 1.369, 1.732, 2.449, 3.464, 4.472, 5.477, 6.928, 8.944, 12.25, 17.32];
const H2O = { 1: 0.111898, 8: 0.888102 }, CH = { 1: 0.085, 6: 0.915 };
const COMP = { air: { 6: 0.000124, 7: 0.755268, 8: 0.231781, 18: 0.012827 }, water: H2O, plastic: CH, graphite: { 6: 1 },
  concrete: { 1: 0.0221, 6: 0.002484, 8: 0.57493, 11: 0.015208, 12: 0.001266, 13: 0.019953, 14: 0.304627, 19: 0.010045, 20: 0.042951, 26: 0.006435 },
  aluminium: { 13: 1 }, iron: { 26: 1 }, copper: { 29: 1 }, lead: { 82: 1 }, tungsten: { 74: 1 }, detector: CH, crystal: { 8: 0.154126, 32: 0.17482, 83: 0.671054 },
  lung: { 1: 0.103, 6: 0.105, 7: 0.031, 8: 0.749, 11: 0.002, 15: 0.002, 16: 0.003, 17: 0.003, 19: 0.002 },
  bone: { 1: 0.034, 6: 0.155, 7: 0.042, 8: 0.435, 11: 0.001, 12: 0.002, 15: 0.103, 16: 0.003, 20: 0.225 }, pmma: { 1: 0.080541, 6: 0.599846, 8: 0.319613 }, vapour: H2O };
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
const pct = v => (v >= 0 ? '+' : '') + (100 * v).toFixed(2) + ' %';
const mat = k => B.MATS.find(m => m.key === k);
const table = s => s.split(';').map(p => p.split(' ').map(Number));
const text = T => T.map(p => p.join(' ')).join(';');
const gridValue = (m, E) => (m.edgeCell[B.gi(E) | 0] ? m.muX(E) : B.tab(m.mu, E)) / m.rho;
const elementMu = B.elementMu || ((Z, E) => B.muAt(table(B.ELEMENT_MU[Z]), E));
const read = B.tableMaterial || (d => ({ muRho: E => B.muAt(table(d.mu), E), muEn: d.en ? E => B.muAt(table(d.en), E) : null }));
let n = 0, nEn = 0;
function worst(comp, f, ref) {
  let w = [0, 0], k = 0;
  for (const E of ASKED) { if (nearEdge(comp, E)) continue; const r = ref(E); if (!(r > 0)) continue; k++; const d = f(E) / r - 1; if (!(Math.abs(d) <= Math.abs(w[1]))) w = [E, d]; }
  return { w: w, k: k };
}
const say = w => 'worst ' + pct(w[1]) + ' at ' + w[0] + ' MeV';
for (const m of B.MATS) {
  if (!m.muRho || !m.rho) continue;
  const c = COMP[m.key];
  if (!c) { check(m.name + ' has a composition in this test', false); continue; }
  const a = worst(c, m.muRho, E => part(c, E, 5)), g = worst(c, E => gridValue(m, E), E => part(c, E, 5));
  n += a.k + g.k;
  check(m.name + ': mu/rho between the table energies within 1 % of XCOM', Math.abs(a.w[1]) < 0.01 && a.k > 50, say(a.w));
  check(m.name + ': the value used in transport within 1 % of XCOM', Math.abs(g.w[1]) < 0.01, say(g.w));
  if (!m.muEn) continue;
  const T = table(m.enSrc), e = worst(c, m.muEn, E => enReference(c, T, E));
  nEn += e.k;
  check(m.name + ': mu_en/rho between the table energies within 1 % of the reference made of XCOM parts', Math.abs(e.w[1]) < 0.01 && e.k > 50, say(e.w));
}
for (const Z of [8, 32, 83]) { const c = { [Z]: 1 }, a = worst(c, E => elementMu(Z, E), E => part(c, E, 5)); n += a.k; check('element ' + Z + ': mu/rho within 1 % of XCOM', Math.abs(a.w[1]) < 0.01, say(a.w)); }

let off = 0, k = 0;
for (const m of B.MATS) if (m.muSrc && m.muSrc.length === 1) for (const [src, f] of [[m.muSrc[0], m.muRho], [m.enSrc, m.muEn]]) {
  const T = table(src);
  T.forEach((p, i) => { const low = T[i + 1] && T[i + 1][0] === p[0]; off = Math.max(off, Math.abs(f(low ? p[0] * (1 - 1e-12) : p[0]) / p[1] - 1)); k++; });
}
check('the tables come back at their own energies, both sides of an edge', off < 1e-7, k + ' values, largest relative difference ' + off.toExponential(1));

// one point left out; not next to an edge, and not 0.6 or 1 MeV, which fix the power law above 1 MeV
const lone = [[0, 0, ''], [0, 0, '']]; let left = 0;
for (const m of B.MATS) {
  if (!m.muSrc || m.muSrc.length !== 1 || !m.enSrc || m.key === 'vapour' || m.key === 'detector') continue;
  [m.muSrc[0], m.enSrc].forEach((src, en) => {
    const T = table(src), edge = E => T.filter(p => p[0] === E).length > 1;
    for (let j = 1; j < T.length - 1; j++) {
      if (T[j][0] === 0.6 || T[j][0] === 1 || [-1, 0, 1].some(i => edge(T[j + i][0]))) continue;
      const s = text(T.filter((_, i) => i !== j)), r = read({ mu: en ? m.muSrc[0] : s, en: en ? s : null, comp: COMP[m.key] });
      const d = (en ? r.muEn : r.muRho)(T[j][0]) / T[j][1] - 1; left++;
      if (Math.abs(d) > Math.abs(lone[en][1])) lone[en] = [T[j][0], d, m.key];
    }
  });
}
check('mu/rho at a NIST point that was left out, within 3 %', Math.abs(lone[0][1]) < 0.03, say(lone[0]) + ', ' + lone[0][2]);
check('mu_en/rho at a NIST point that was left out, within 3 %', Math.abs(lone[1][1]) < 0.03, say(lone[1]) + ', ' + lone[1][2] + '; ' + left + ' points');

// Seltzer et al. 2003, J. Res. NIST 108:337, Table 5, p. 351 (read 23 Dec 2026): keV, mu_en/rho of water, cm2/g
const EN_WATER = [[20.074, 0.544], [20.216, 0.532], [22.72, 0.367], [23.18, 0.345], [27.202, 0.210], [27.472, 0.203], [30.98, 0.141], [31.71, 0.132], [35.492, 0.0956], [39.75, 0.0706]];
let we = [0, 0]; for (const [E, v] of EN_WATER) { const d = mat('water').muEn(E / 1000) / v - 1; if (Math.abs(d) > Math.abs(we[1])) we = [E / 1000, d]; }
check('water: mu_en/rho within 1 % of the published values at the I-125 and Pd-103 energies', Math.abs(we[1]) < 0.01, say(we));

let cut = [0, 0];
for (const key of ['water', 'bone', 'lead']) {
  const m = mat(key), low = s => text(table(s).filter(p => p[0] <= 0.5)), r = read({ mu: low(m.muSrc[0]), en: low(m.enSrc), comp: COMP[key] });
  for (const E of ASKED) if (E < 0.5) for (const d of [r.muRho(E) / m.muRho(E) - 1, r.muEn(E) / m.muEn(E) - 1]) if (!(Math.abs(d) <= Math.abs(cut[1]))) cut = [E, d];
}
check('a table that ends at 0.5 MeV is read like the full one', !!B.tableMaterial && Math.abs(cut[1]) < 1e-9, B.tableMaterial ? 'largest difference ' + cut[1].toExponential(1) : 'this engine has no tableMaterial');

let bad = 0;
for (const m of B.MATS) if (m.mu) for (let i = 0; i < B.NG; i++) { const c = m.pC[i], p = m.pP[i], r = m.pR[i]; if (!(m.mu[i] > 0 && c >= 0 && p >= 0 && r >= 0 && c + p + r <= 1 + 1e-12)) bad++; }
check('the shares of the interactions are sound on the whole grid', bad === 0, bad + ' bad');

console.log(n + ' comparisons with XCOM, ' + nEn + ' with the mu_en reference');
console.log(failures ? failures + ' FAILED' : 'all passed');
process.exit(failures ? 1 : 0);
