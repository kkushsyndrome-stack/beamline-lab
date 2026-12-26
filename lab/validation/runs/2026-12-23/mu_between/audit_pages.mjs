// node audit_pages.mjs <lab>   the tables that the kilovoltage and x-ray pages hold themselves, as those pages read them, against XCOM (total)
// and against the mu_en reference of audit_en.mjs (XCOM parts), 10 to 200 keV (kv.js: to 500); and the ratio of mu_en to water or air
import { xcom, asked, rowsOf } from './lib.mjs';
const root = process.argv[2]; const { boot } = await import('file:///' + root + '/tools/dom.mjs');
const app = boot({ mods: ['mods/a_beams.js', 'mods/a_machines.js', 'mods/kv.js', 'mods/xray_data.js', 'mods/xray.js'], quiet: true }), K = app.BL.kv, XR = app.BL.xray, B = app.BL.B, ME = .51099895;
const { readFileSync } = await import('node:fs'), kv = readFileSync(root + '/src/mods/kv.js', 'utf8'), xd = readFileSync(root + '/src/mods/xray_data.js', 'utf8');
const enOf = (s, k) => s.match(new RegExp("\\n    " + k + ": \\{ name:[\\s\\S]*?en: '([^']+)'"))[1].split(';').map(p => p.split(' ').map(Number));
const wat = { 1: .111898, 8: .888102 }, air = { 6: .000124, 7: .755268, 8: .231781, 18: .012827 }, eng = k => B.MATS.find(m => m.key === k).enSrc.split(';').map(p => p.split(' ').map(Number));
const T = { muscle: [K, { 1: .102, 6: .143, 7: .034, 8: .71, 11: .001, 15: .002, 16: .003, 17: .001, 19: .004 }, enOf(kv, 'muscle')], tin: [K, { 50: 1 }, enOf(kv, 'tin')], beryllium: [K, { 4: 1 }, enOf(kv, 'beryllium')],
  adipose: [XR, { 1: .114, 6: .598, 7: .007, 8: .278, 11: .001, 16: .001, 17: .001 }, enOf(xd, 'adipose')], breast: [XR, { 1: .106, 6: .332, 7: .03, 8: .527, 11: .001, 15: .001, 16: .002, 17: .001 }, enOf(xd, 'breast')] };
const share = E => { const k = E / ME; let s = 0, t = 0; for (let i = 0; i < 400; i++) { const c = -1 + (i + .5) / 200, r = 1 / (1 + k * (1 - c)), d = r * r * (r + 1 / r - 1 + c * c); s += d; t += d * (1 - r); } return t / s; };
const G = (c, E, low) => { let s = 0; for (const Z of Object.keys(c)) { const r = rowsOf(+Z).filter(q => Math.abs(q[0] / E - 1) < 7e-4), d = Math.min(...r.map(q => Math.abs(q[0] / E - 1))), q = r.filter(v => Math.abs(v[0] / E - 1) === d), v = low ? q[0] : q[q.length - 1]; s += c[Z] * (v[3] + v[2] * share(E)); } return s; };
const ref = (c, t, E) => { let j = 0; while (j < t.length - 2 && t[j + 1][0] <= E) j++; const a = t[j], b = t[j + 1], qa = a[1] / G(c, a[0]), qb = b[1] / G(c, b[0], true); return G(c, E) * (qa + (qb - qa) * (1 / E - 1 / a[0]) / (1 / b[0] - 1 / a[0])); };
const p = v => (100 * v).toFixed(2).padStart(6) + ' %';
console.log('table        total against XCOM   mu_en against the reference   mu_en ratio to water   to air   (worst, at MeV)');
for (const k of Object.keys(T)) { const [M, c, t] = T[k], m = M.mat(k), w = K.mat('water'), a = K.mat('air'), W = [[0, 0], [0, 0], [0, 0], [0, 0]], put = (i, E, d) => { if (!(Math.abs(d) <= Math.abs(W[i][1]))) W[i] = [E, d]; };
  for (const E of asked) { if (E > t[t.length - 1][0] || k === 'tin' && Math.abs(E / .0292 - 1) < .005) continue; const e = 1000 * E, r = ref(c, t, E), rw = ref(wat, eng('water'), E), ra = ref(air, eng('air'), E);
    put(0, E, m.mu(e) / xcom(c, E, 5) - 1); put(1, E, m.en(e) / r - 1); put(2, E, m.en(e) / w.en(e) / (r / rw) - 1); put(3, E, m.en(e) / a.en(e) / (r / ra) - 1); }
  console.log(k.padEnd(12), W.map(q => p(q[1]) + ' (' + q[0] + ')').join('    ')); }
const e = 69.28, E = .06928; console.log('muscle/water mu_en at 69.28 keV: page ' + (K.mat('muscle').en(e) / K.mat('water').en(e)).toFixed(4) + ', reference ' + (ref(T.muscle[1], T.muscle[2], E) / ref(wat, eng('water'), E)).toFixed(4) + '; 100 kV beam, page: ' + K.enRatio(K.qBeam('k100').beam, 'muscle', 'water').toFixed(4));
process.exit(0);
