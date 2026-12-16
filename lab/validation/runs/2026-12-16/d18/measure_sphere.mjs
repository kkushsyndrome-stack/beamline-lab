// measure every number the water-sphere photon walk feeds; run from the lab folder with the dom.mjs path as argument
const dom = process.argv[2];
const { boot } = await import(new URL('file:///' + dom.replace(/\\/g, '/')).href);
const app = boot({ mods: ['mods/a_beams.js', 'mods/a_machines.js', 'mods/imaging.js', 'mods/a_nm.js', 'mods/nm.js'], content: ['content/00_refs.js', 'content/t_nm.js'], quiet: true });
const N = app.BL.nm, e = globalThis.BeamEngine, w = e.MATS.find(m => m.key === 'water');
const f = (v, d) => (+v).toFixed(d);
console.log('== test and page values (same calls, same seeds)');
for (const R of [0.5, 3, 20]) { const a = N.sphereAF(208.4, R, 20000, 3); console.log('t_nm escape R=' + R, f(a.escUncollided, 4), 'quad', f(N.escapeUncollided(208.4, R), 4), 'phi', f(a.phi, 5)); }
for (const R of [0.5, 3, 20]) { const a = N.sphereAF(208.4, R, 4000, 3); console.log('page check table escape R=' + R, f(a.escUncollided, 4)); }
console.log('t_nm p1 208.4 R3 n8000', f(N.sphereAF(208.4, 3, 8000, 3).phi, 4), 'p2 R20', f(N.sphereAF(208.4, 20, 8000, 3).phi, 4), 'p3 R150 n3000', f(N.sphereAF(208.4, 150, 3000, 3).phi, 4));
console.log('t_nm lo 30 keV R0.5 n8000', f(N.sphereAF(30, 0.5, 8000, 3).phi, 4));
const s30 = N.sphereS('lu177', 30, 6000, 11), s300 = N.sphereS('lu177', 300, 6000, 11), i30 = N.sphereS('i131', 30, 6000, 11);
const ph = s => 100 * s.parts.slice(1).reduce((a, p) => a + p.n * p.E * p.phi, 0) / s.MeVperDecay;
console.log('S lu177 30 mL (6000,11) mGy/MBq h', f(s30.S * 3.6e12, 4), 'photon share %', f(ph(s30), 3), 'parts', s30.parts.map(p => f(p.phi, 5)).join(' '));
console.log('S lu177 300 mL (6000,11)', f(s300.S * 3.6e12, 4), 'ratio S300*10/S30', f(s300.S * 10 / s30.S, 4));
console.log('S i131 30 mL (6000,11) = tutorial', f(i30.S * 3.6e12, 4), 'MeV/decay', f(i30.MeVperDecay, 5), 'photon share %', f(ph(i30), 3), 'parts', i30.parts.map(p => f(p.phi, 5)).join(' '));
const c30 = N.sphereS('lu177', 30, 2500, 5), c300 = N.sphereS('lu177', 300, 2500, 5);
const lam = Math.LN2 / Math.min(60, N.SCHEME.lu177.hl * 0.98), area = 7400 * 1.2 / 100 / lam;
console.log('case lesion lu177 30 mL (2500,5) S', f(c30.S * 3.6e12, 4), 'area', f(area, 1), 'D Gy', f(N.doseGy(area, c30.S), 3));
const lamk = Math.LN2 / Math.min(40, N.SCHEME.lu177.hl * 0.98), areak = 7400 * 3 / 100 / lamk;
console.log('case kidneys lu177 300 mL (2500,5) S', f(c300.S * 3.6e12, 4), 'D Gy', f(N.doseGy(areak, c300.S), 3));
const m30 = N.sphereS('lu177', 30, 1500, 5); console.log('MIRD page lu177 30 mL (1500,5) S', f(m30.S * 3.6e12, 4));
console.log('== chart lines (hist 3000 seed 3), volumes 0.2..3000 mL');
const vols = [0.2, 0.5, 1, 3, 10, 30, 100, 300, 1000, 3000], rad = v => Math.cbrt(3 * v / (4 * Math.PI));
for (const k of ['lu177', 'i131']) for (const g of N.SCHEME[k].gam.slice(0, 2)) console.log(k + ' ' + g[0] + ' keV', vols.map(v => f(N.sphereAF(g[0], rad(v), 3000, 3).phi, 4)).join(' '));
console.log('== high-statistics absorbed fractions (200000 histories, seed 7): phi +- 1 sd');
for (const keV of [30, 112.9, 208.4, 364.5, 637]) console.log(keV + ' keV', [0.5, 1.93, 4.15, 20].map(R => { const a = N.sphereAF(keV, R, 200000, 7); return 'R' + R + ' ' + f(a.phi, 5) + '+-' + f(a.err, 5); }).join('  '));
console.log('== thin sphere (R 0.02 cm, 2e6 histories): phi/(1-esc0) against first-collision mu_tr/mu and NIST mu_en/mu');
for (const keV of [30, 60, 140.5]) {
  const E = keV / 1000, a = N.sphereAF(keV, 0.02, 2000000, 5), r = a.phi / (1 - a.escUncollided);
  const k = E / 0.51099895; let num = 0, den = 0; const K = 4000;
  for (let i = 0; i < K; i++) { const c = -1 + 2 * (i + 0.5) / K, eps = 1 / (1 + k * (1 - c)), d = eps * eps * (eps + 1 / eps - (1 - c * c)); num += d * (1 - eps); den += d; }
  const pC = e.tab(w.pC, E), pR = e.tab(w.pR, E), tr = 1 - pC - pR + pC * num / den, trOld = 1 - pC + pC * num / den, en = w.muEn(E) / w.muRho(E);
  console.log(keV + ' keV ratio', f(r, 4), 'interacting', Math.round(2e6 * (1 - a.escUncollided)), 'mu_tr/mu (coherent not absorbed)', f(tr, 4), '(coherent absorbed)', f(trOld, 4), 'pC', f(pC, 4), 'pR', f(pR, 4), 'NIST mu_en/mu', f(en, 4));
}
