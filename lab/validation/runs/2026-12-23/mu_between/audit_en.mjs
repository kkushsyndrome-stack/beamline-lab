// node audit_en.mjs <lab folder>   mu_en/rho of every engine material between the NIST table points.
// XCOM has no mu_en. Reference: G(E) q(E), G = photoelectric (XCOM read) + incoherent (XCOM read) x Klein-Nishina mean transferred share
// + pair (XCOM read) x (1 - 2m/E); q = NIST mu_en / G at the table points, linear in 1/E between them (fluorescence and radiative loss are smooth in 1/E).
// Independent of that model: Seltzer et al. 2003, Table 5, p. 351 (read): water mu_en and air mu_tr at the I-125 and Pd-103 energies.
import { readFileSync } from 'node:fs';
import { engine, xcom, asked, comps, rowsOf } from './lib.mjs';
const root = process.argv[2], B = await engine(root), CP = comps(readFileSync(root + '/src/engine.js', 'utf8')), ME = 0.51099895;
const SH = {}; const share = E => SH[E] || (SH[E] = share0(E));
function share0(E) { const k = E / ME; let s = 0, t = 0; const n = 400; for (let i = 0; i < n; i++) { const c = -1 + (i + 0.5) * 2 / n, r = 1 / (1 + k * (1 - c)), d = r * r * (r + 1 / r - 1 + c * c); s += d; t += d * (1 - r); } return t / s; }
const G = (cp, E, up) => { const v = k => { let s = 0; for (const Z of Object.keys(cp)) { const r = rowsOf(+Z).filter(q => Math.abs(q[0] / E - 1) < 1e-3 * 0.7); if (!r.length) return NaN; const q = r.length > 1 && r.some((v, i) => i && r[i - 1][0] === v[0]) && Math.abs(r[0][3] / r[r.length - 1][3] - 1) > 0.05 ? (up ? r.reduce((a, b) => b[3] > a[3] ? b : a) : r.reduce((a, b) => b[3] < a[3] ? b : a)) : r.reduce((a, b) => Math.abs(b[0] - E) < Math.abs(a[0] - E) ? b : a); s += cp[Z] * q[k]; } return s; }; return v(3) + v(2) * share(E) + (E > 2 * ME ? v(4) * (1 - 2 * ME / E) : 0); };
const p = v => (100 * v).toFixed(2).padStart(6);
console.log('material    worst E   error %   energies over 1 % (E:error)');
for (const m of B.MATS) if (m.muEn && m.rho && CP[m.key]) {
  const T = m.enSrc.split(';').map(q => q.split(' ').map(Number)); let w = [0, 0], o = [];
  for (const E of asked) {
    let j = 0; while (j < T.length - 2 && T[j + 1][0] <= E) j++;
    const a = T[j], b = T[j + 1]; if (Math.abs(E / a[0] - 1) < 0.005 && j && T[j - 1][0] === a[0] || Math.abs(E / b[0] - 1) < 0.005 && T[j + 2] && T[j + 2][0] === b[0]) continue;
    const qa = a[1] / G(CP[m.key], a[0], true), qb = b[1] / G(CP[m.key], b[0], false), f = (1 / E - 1 / a[0]) / (1 / b[0] - 1 / a[0]), ref = G(CP[m.key], E) * (qa + f * (qb - qa));
    const d = m.muEn(E) / ref - 1; if (!isFinite(d)) { console.log('no reference', m.key, E, qa, qb); continue; }
    if (Math.abs(d) > Math.abs(w[1])) w = [E, d]; if (Math.abs(d) > 0.01) o.push(E + ':' + (100 * d).toFixed(1));
  }
  console.log(m.key.padEnd(11), String(w[0]).padEnd(8), p(w[1]), '  ', o.length, o.slice(0, 9).join(' '));
}
const W = B.MATS.find(m => m.key === 'water'), A = B.MATS.find(m => m.key === 'air');
console.log('Seltzer 2003 Table 5: E, water mu_en engine/table, air mu_en engine / mu_tr table');
for (const [E, w, a] of [[.020074, .544, .533], [.020216, .532, .521], [.02272, .367, .361], [.02318, .345, .339], [.027202, .210, .207], [.027472, .203, .201], [.03098, .141, .140], [.03171, .132, .130], [.035492, .0956, .0943], [.03975, .0706, .0695]]) console.log(E, (W.muEn(E) / w).toFixed(4), (A.muEn(E) / a).toFixed(4));
