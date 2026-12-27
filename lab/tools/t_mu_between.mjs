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
import { ASKED, nearEdge, part, enReference } from './xcom_reference.mjs';
const enginePath = process.env.ENGINE || new URL('../src/engine.js', import.meta.url).href;
await import(enginePath.startsWith('file:') ? enginePath : 'file:///' + enginePath.replace(/\\/g, '/'));
const B = globalThis.BeamEngine;
let failures = 0;
function check(name, ok, detail) { if (!ok) failures++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (detail ? '  ' + detail : '')); }

const H2O = { 1: 0.111898, 8: 0.888102 }, CH = { 1: 0.085, 6: 0.915 };
const COMP = { air: { 6: 0.000124, 7: 0.755268, 8: 0.231781, 18: 0.012827 }, water: H2O, plastic: CH, graphite: { 6: 1 },
  concrete: { 1: 0.0221, 6: 0.002484, 8: 0.57493, 11: 0.015208, 12: 0.001266, 13: 0.019953, 14: 0.304627, 19: 0.010045, 20: 0.042951, 26: 0.006435 },
  aluminium: { 13: 1 }, iron: { 26: 1 }, copper: { 29: 1 }, lead: { 82: 1 }, tungsten: { 74: 1 }, detector: CH, crystal: { 8: 0.154126, 32: 0.17482, 83: 0.671054 },
  lung: { 1: 0.103, 6: 0.105, 7: 0.031, 8: 0.749, 11: 0.002, 15: 0.002, 16: 0.003, 17: 0.003, 19: 0.002 },
  bone: { 1: 0.034, 6: 0.155, 7: 0.042, 8: 0.435, 11: 0.001, 12: 0.002, 15: 0.103, 16: 0.003, 20: 0.225 }, pmma: { 1: 0.080541, 6: 0.599846, 8: 0.319613 }, vapour: H2O };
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
