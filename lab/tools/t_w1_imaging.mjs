// Wave 1, owner F (imaging dose): one CT dose scale, tube output against published values, the adipose insert, the ambient dose coefficient.
// Run from the lab folder: node tools/t_w1_imaging.mjs
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/a_beams.js', 'mods/kv.js', 'mods/ct.js', 'mods/xray.js', 'mods/xray_data.js', 'mods/hpdose.js'], content: 'all' });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, X = BL.xray, C = BL.ct, H = BL.hpdose;
let fails = 0;
const ok = (name, cond, info) => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info !== undefined ? '  [' + info + ']' : '')); if (!cond) fails++; };
const within = (a, b, f) => Math.abs(a / b - 1) <= f;

// ---- 1. one CT dose scale (R4 D1, I4): the X-ray page and the CT simulator agree
{
  for (const ph of ['head', 'body']) {
    const a = X.ctdi({ kvp: 120, mas: 100, phantom: ph, pitch: 1 }).ctdivol, b = C.ctdi(120, 8, 100, ph, 1);
    ok('CT dose anchor, ' + ph + ': both pages give the same CTDIvol at 120 kV, 100 mAs, pitch 1 (to 0.1 %)', within(a, b, 0.001), a.toFixed(3) + ' vs ' + b.toFixed(3) + ' mGy');
    ok('CT dose anchor, ' + ph + ': the anchor is the typical 15 / 7.5 mGy per 100 mAs', C.CTDI100[ph] === (ph === 'head' ? 15 : 7.5));
    const raw = X.ctdiModel({ kvp: 120, mas: 100, phantom: ph, pitch: 1 }).ctdivol;
    ok('without the anchor the X-ray page model is more than 20 % off the CT simulator (so this test would fail if the anchor were removed)', raw < 0.8 * C.CTDI100[ph], raw.toFixed(2) + ' mGy, factor ' + X.ctAnchor(ph).toFixed(3));
    for (const kv of [80, 100, 140]) {
      const x = X.ctdi({ kvp: kv, mas: 200, phantom: ph, pitch: 1 }).ctdivol, c = C.ctdi(kv, 8, 200, ph, 1);
      ok('cross-check ' + ph + ' at ' + kv + ' kV, 200 mAs: the two pages stay within 20 %', within(x, c, 0.2), x.toFixed(2) + ' vs ' + c.toFixed(2) + ' mGy (' + (100 * (x / c - 1)).toFixed(0) + ' %)');
    }
    for (const p of [0.6, 1.5]) {
      const x = X.ctdi({ kvp: 120, mas: 200, phantom: ph, pitch: p }).ctdivol, c = C.ctdi(120, 8, 200, ph, p);
      ok('pitch ' + p + ' divides CTDIvol on both pages, ' + ph, within(x, c, 0.001), x.toFixed(2) + ' vs ' + c.toFixed(2));
    }
  }
  ok('the numbers the limits text quotes for the anchor factors (1.53 head, 1.31 body)', near(X.ctAnchor('head'), 1.53, 0.01) && near(X.ctAnchor('body'), 1.31, 0.01), X.ctAnchor('head').toFixed(3) + ' / ' + X.ctAnchor('body').toFixed(3));
  // the CT simulator's dose tab has a pitch input and uses it
  app.visit('ct'); app.click('#ct-tab-dose');
  const el = app.document.getElementById('ct-pitch');
  ok('CT simulator dose tab: a pitch input exists', !!el);
  const t1 = () => parseFloat(/\(typical\)([0-9.]+)/.exec(String(app.text('#ct-tile-ctdi')))[1]);
  if (el) { const a = t1(); app.input('#ct-pitch', '1.5'); const b = t1(); ok('CT simulator: pitch 1.5 gives two thirds of the CTDIvol tile (200 mAs body: 15 -> 10 mGy)', near(a, 15, 0.1) && near(b, 10, 0.1), a + ' -> ' + b); }
  const ctText = app.document.body.textContent || '';
  ok('CT simulator dose tab states the anchor and calls it typical', /anchor of the dose scale/.test(ctText) && /typical of a modern multi-slice scanner/.test(ctText) && /X-ray imaging lab/.test(ctText));
  app.visit('xray-ct-body');
  const xText = app.document.body.textContent || '';
  ok('X-ray page CT dosimetry states the anchor, its factors and that it is typical', /anchor/.test(xText) && /1\.53 for the head and 1\.31 for the body/.test(xText) && /typical of a modern scanner/.test(xText));
}
function near(a, b, t) { return Math.abs(a - b) <= t; }

// ---- 2. tube output against the published sets (R4 D2)
{
  const o = { anode: 'W', angle: 12, ripple: 0, inh: 2.5 };
  // generic output of eight clinical systems, uGy/mAs at 100 cm: Table 27 of the TU Wien thesis of 2018 (102 kV left out: the thesis flags it as abnormally low)
  const gen = { 40: 8.75, 50: 17.59, 60: 27.74, 70: 39.10, 81: 52.78, 90: 65.08, 110: 95.17, 121: 114.36, 133: 133.8 };
  let all = true, worst = 0;
  for (const k of Object.keys(gen)) { const K = X.kermaPerMAs(X.beam(Object.assign({}, o, { kvp: +k })), 100), r = K / gen[k]; worst = Math.max(worst, Math.abs(r - 1)); if (Math.abs(r - 1) > 0.25) all = false; }
  ok('tungsten output at 1 m is within +-25 % of the published generic value at every potential from 40 to 133 kV', all, 'worst ' + (100 * worst).toFixed(0) + ' %');
  const K0 = X.kermaPerMAs(X.beam(Object.assign({}, o, { kvp: 81 })), 100);
  ok('the first-principles output (calibration removed) would fail that band', K0 / X.OUT_CAL.W < 0.75 * 52.78, (K0 / X.OUT_CAL.W).toFixed(1) + ' uGy/mAs');
  // Mo/Mo mammography unit: Figure 2.1 of the Witwatersrand thesis (read off the plot, +-1 uGy/mAs plus a reading error of about 5 %), at 1 m, 0.8 mm Be, 30 um Mo, 2 mm PMMA plate
  const mo = { 25: 21, 26: 25, 27: 29.5, 28: 34, 29: 39, 30: 44, 32: 54 };
  let okMo = true, wMo = 0;
  for (const k of Object.keys(mo)) { const K = X.kermaPerMAs(X.beam({ anode: 'Mo', kvp: +k, angle: 12, ripple: 4, inh: 0, be: 0.8, add: [['molybdenum', 0.03], ['pmma', 2]] }), 100), r = K / mo[k]; wMo = Math.max(wMo, Math.abs(r - 1)); if (Math.abs(r - 1) > 0.25) okMo = false; }
  ok('Mo/Mo output at 1 m is within +-25 % of the published unit at 25 to 32 kV', okMo, 'worst ' + (100 * wMo).toFixed(0) + ' %');
  // mean glandular dose: 50 mm PMMA (60 mm breast), 29 kV Mo/Mo, ESAK 9.31 mGy and MGD 1.91 mGy at 650 mm (Table 2.2 of the same thesis); the mAs follows from the unit's own output
  const mas = 9.31e3 / (39 * Math.pow(100 / 65, 2)), m = X.mammo({ combo: 'momo', kvp: 29, t: 6, g: 0.5, mas: mas, fdd: 65, paddle: 2 });
  ok('mean glandular dose, 60 mm breast, 29 kV Mo/Mo, at the mAs implied by the published ESAK: within 25 % of 1.91 mGy', within(m.mgd, 1.91, 0.25), m.mgd.toFixed(2) + ' mGy at ' + mas.toFixed(0) + ' mAs');
  ok('... and below the European acceptable level of 3.0 mGy for 50 mm PMMA (as reproduced in a Volpara white paper)', m.mgd < 3.0);
  ok('the page quotes 0.155 for the primary-only DgN at 60 mm and 29 kV', near(m.dgn, 0.155, 0.003), m.dgn.toFixed(3));
}

// ---- 3. the adipose insert (R4 D3)
{
  for (const kv of [80, 100, 120, 140]) { const hu = C.expectedHU('adipose', kv, 8, 20); ok('adipose-like insert reads about -100 HU at ' + kv + ' kV', near(hu, -100, 6), hu.toFixed(1)); }
  ok('the insert is described as a substitute, not a fat composition', /not a fat composition/.test(C.MATERIALS.adipose.note) && /0\.90/.test(C.MATERIALS.adipose.note));
  ok('its relative electron density is 0.90', near(C.red('adipose'), 0.90, 0.005), C.red('adipose').toFixed(3));
}

// ---- 4. ambient dose equivalent per air kerma, per photon line (R4 D4)
{
  // ICRP 74 values as reproduced in Table 3 of Al Kanti et al. 2018 (the column headed ICRP74)
  const pub = { 0.03: 1.09, 0.06: 1.75, 0.1: 1.65, 0.15: 1.49, 0.3: 1.29, 0.6: 1.18, 1: 1.14 };
  for (const E of Object.keys(pub)) ok('h*(10) at ' + E + ' MeV equals the read value', near(H.h10k(+E), pub[E], 1e-9), H.h10k(+E).toFixed(3));
  ok('Tc-99m (140 keV) coefficient is about 1.5, not 1.2', near(H.effConv('Tc-99m'), 1.516, 0.02), H.effConv('Tc-99m').toFixed(3));
  ok('I-125 (27 to 35 keV) coefficient is about 1.0, not 1.2', near(H.effConv('I-125'), 1.011, 0.03), H.effConv('I-125').toFixed(3));
  ok('Co-60 about 1.13 and Cs-137 about 1.17', near(H.effConv('Co-60'), 1.13, 0.01) && near(H.effConv('Cs-137'), 1.17, 0.01));
  const ls = H.lineSet('Tc-99m'), flat = H.ratePoint(ls, 1e6, 1, [], false, 1.2), per = H.ratePoint(ls, 1e6, 1, [], false);
  ok('Tc-99m: the flat 1.2 was 21 % too low (ratio of the old to the new rate at 1 m)', near(flat / per, 1.2 / 1.516, 0.01), (flat / per).toFixed(3));
  const li = H.lineSet('I-125'), fi = H.ratePoint(li, 1e6, 1, [], false, 1.2), pi = H.ratePoint(li, 1e6, 1, [], false);
  ok('I-125: the flat 1.2 was 19 % too high', near(fi / pi, 1.2 / 1.011, 0.04), (fi / pi).toFixed(3));
  ok('a number passed as conv still gives the flat result', near(H.ratePoint(ls, 1e6, 1, [], false, 1.2), H.gammaK('Tc-99m') * 1e6 * 1.2 / 1000, 1e-9));
}
console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
