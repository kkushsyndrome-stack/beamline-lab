// node words_numbers.mjs <lab>   the numbers that tutorials t_hpdose, t_iq, t_set3 and the CT limits text quote, from the page's own functions
const root = process.argv[2]; const { boot } = await import('file:///' + root + '/tools/dom.mjs');
const app = boot({ mods: ['mods/a_beams.js', 'mods/a_machines.js', 'mods/kv.js', 'mods/iq.js', 'mods/hpdose.js', 'mods/ct.js', 'mods/xray_data.js', 'mods/xray.js', 'mods/learn.js'], quiet: true });
const { kv: K, iq, hpdose: H, xray: X, B } = app.BL, o = (k, v) => console.log(k.padEnd(46), v), f = (v, n) => +v.toPrecision(n || 4);
const w = K.mat('water'), b = K.mat('bone'), r = e => b.en(e) / w.en(e); let pk = [0, 0]; for (let e = 10; e <= 300; e += 2) if (r(e) > pk[1]) pk = [e, r(e)];
o('bone/water: peak, at keV; 100; 300 keV', [f(pk[1]), pk[0], f(r(100)), f(r(300))].join('  '));
o('bone/water k50, k70, k100, k250', ['k50', 'k70', 'k100', 'k250'].map(q => f(K.enRatio(K.qBeam(q).beam, 'bone', 'water'))).join('  '));
o('mean energy k250, bone/water there', [K.meanEnergy(K.qBeam('k250').beam)].map(e => f(e) + '  ' + f(r(e))).join()); o('muscle/water k100', f(K.enRatio(K.qBeam('k100').beam, 'muscle', 'water'))); o('4 Gy x k100', f(4 * K.enRatio(K.qBeam('k100').beam, 'bone', 'water')));
for (const c of [{ nuc: 'Cs-137', act: 0.3, form: 'normal', a: 20, mat: 'lead', cm: 8 }, { nuc: 'Ir-192', act: 1.5, form: 'special', a: 20, mat: 'lead', cm: 7 }]) { const t = H.transportAnswer(c, true, H.CONV), n = H.transportAnswer(c, false, H.CONV); o(c.nuc + ' surface, 1 m, TI, bare (mSv/h)', [t.rates.surface, t.rates.oneM, t.TI, t.rates.bare].map(v => f(v)).join('  ')); o('   surface/bare with, without build-up', f(t.rates.surface / t.rates.bare) + '  ' + f(n.rates.surface / n.rates.bare)); }
const fl = iq.fluence({ kvp: 70, al: 21 }), q = fl.q, N = k => .7 * q * k * .0225; o('70 kV + 21 mm Al: q, mean keV, HVL', [q, fl.meanE, fl.hvl1].map(v => f(v, 5)).join('  ')); o('qK, N at 2.5, N at 0.25, DQE(0)', [q * 2.5, N(2.5), N(.25), .7 / (1 + 225 / N(2.5))].map(v => f(v, 5)).join('  '));
o('CT anchor head, body', f(X.ctAnchor('head')) + '  ' + f(X.ctAnchor('body')));
process.exit(0);
