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
    ok('without the anchor the X-ray page model is more than 5 % off the CT simulator (so the first check would fail if the anchor were removed)', raw < 0.95 * C.CTDI100[ph], raw.toFixed(2) + ' mGy, factor ' + X.ctAnchor(ph).toFixed(3));
    for (const kv of [80, 100, 140]) {
      const x = X.ctdi({ kvp: kv, mas: 200, phantom: ph, pitch: 1 }).ctdivol, c = C.ctdi(kv, 8, 200, ph, 1);
      ok('cross-check ' + ph + ' at ' + kv + ' kV, 200 mAs: the two pages stay within 20 %', within(x, c, 0.2), x.toFixed(2) + ' vs ' + c.toFixed(2) + ' mGy (' + (100 * (x / c - 1)).toFixed(0) + ' %)');
    }
    for (const p of [0.6, 1.5]) {
      const x = X.ctdi({ kvp: 120, mas: 200, phantom: ph, pitch: p }).ctdivol, c = C.ctdi(120, 8, 200, ph, p);
      ok('pitch ' + p + ' divides CTDIvol on both pages, ' + ph, within(x, c, 0.001), x.toFixed(2) + ' vs ' + c.toFixed(2));
    }
  }
  ok('the numbers the limits text quotes for the anchor factors (1.42 head, 1.10 body)', near(X.ctAnchor('head'), 1.42, 0.01) && near(X.ctAnchor('body'), 1.10, 0.01), X.ctAnchor('head').toFixed(3) + ' / ' + X.ctAnchor('body').toFixed(3));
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
  ok('X-ray page CT dosimetry states the anchor, its factors and that it is typical', /anchor/.test(xText) && /1\.42 for the head and 1\.10 for the body/.test(xText) && /typical of a modern scanner/.test(xText));
}
function near(a, b, t) { return Math.abs(a - b) <= t; }

// ---- 2. tube output against the published sets (R4 D2)
{
  const o = { anode: 'W', angle: 12, ripple: 0, inh: 2.5 };
  // generic output of eight clinical systems, uGy/mAs at 100 cm: Table 27 of the TU Wien thesis of 2018 (102 kV left out: the thesis flags it as abnormally low)
  const gen = { 40: 8.75, 50: 17.59, 60: 27.74, 70: 39.10, 81: 52.78, 90: 65.08, 110: 95.17, 121: 114.36, 133: 133.8 };
  // The factors were fitted to these very values, so the bands are what the fit supports, not a physical tolerance. Worst cases today: 1.1 % (133 kV) for tungsten, 2.8 % (25 kV) for molybdenum.
  let all = true, worst = 0;
  for (const k of Object.keys(gen)) { const K = X.kermaPerMAs(X.beam(Object.assign({}, o, { kvp: +k })), 100), r = K / gen[k]; worst = Math.max(worst, Math.abs(r - 1)); if (Math.abs(r - 1) > 0.05) all = false; }
  ok('tungsten output at 1 m is within 5 % of the published generic value at every potential from 40 to 133 kV (102 kV left out: the thesis flags it)', all, 'worst ' + (100 * worst).toFixed(1) + ' %');
  const K0 = X.kermaPerMAs(X.beam(Object.assign({}, o, { kvp: 81 })), 100);
  ok('the first-principles output (calibration removed) would fail that 5 % band', Math.abs(K0 / X.OUT_CAL.W / 52.78 - 1) > 0.05, (K0 / X.OUT_CAL.W).toFixed(1) + ' uGy/mAs against 52.78');
  const K35 = X.kermaPerMAs(X.beam(Object.assign({}, o, { kvp: 81, inh: 3.5 })), 100);
  ok('the page says 22 % lower at 81 kV with 3.5 mm Al: the model gives 0.76 to 0.80 of the 2.5 mm Al output (20 to 24 % lower)', K35 / K0 >= 0.76 && K35 / K0 <= 0.80, (100 * (1 - K35 / K0)).toFixed(1) + ' % lower');
  // Mo/Mo mammography unit: Figure 2.1 of the Witwatersrand thesis (read off the plot, +-1 uGy/mAs plus a reading error of about 5 %), at 1 m, 0.8 mm Be, 30 um Mo, 2 mm PMMA plate
  const mo = { 25: 21, 26: 25, 27: 29.5, 28: 34, 29: 39, 30: 44, 32: 54 };
  let okMo = true, wMo = 0;
  for (const k of Object.keys(mo)) { const K = X.kermaPerMAs(X.beam({ anode: 'Mo', kvp: +k, angle: 12, ripple: 4, inh: 0, be: 0.8, add: [['molybdenum', 0.03], ['pmma', 2]] }), 100), r = K / mo[k]; wMo = Math.max(wMo, Math.abs(r - 1)); if (Math.abs(r - 1) > 0.08) okMo = false; }
  ok('Mo/Mo output at 1 m is within 8 % of the published unit at 25 to 32 kV (the plot was read to about 5 %)', okMo, 'worst ' + (100 * wMo).toFixed(1) + ' %');
  // Mean glandular dose, 50 mm PMMA (60 mm breast), 29 kV Mo/Mo. The published entrance surface air kerma (9.31 mGy) and MGD (1.91 mGy) of Table 2.2 were measured at the phantom's entrance surface
  // (sect. 2.2.4, p. 35), not at the 650 mm focus-detector distance. So the comparison is made at equal entrance air kerma, with the mAs taken from this model's own entrance air kerma.
  const mm = ms => X.mammo({ combo: 'momo', kvp: 29, t: 6, g: 0.5, mas: ms, fdd: 65, paddle: 2 });
  const m100 = mm(100), masM = 100 * 9.31 / m100.iak, m = mm(masM);
  ok('the model entrance air kerma at its own mAs is 9.31 mGy (within 1 %)', within(m.iak, 9.31, 0.01), m.iak.toFixed(3) + ' mGy at ' + masM.toFixed(1) + ' mAs (this model\'s mAs, not the unit\'s)');
  // guard of the distance slip: 9.31 mGy was taken as if measured at 650 mm (the focus-detector distance); the model's entrance plane is nearer the focus (m100.ssd cm), so the mAs that gives 9.31 mGy there is smaller
  const masAt650 = 9.31e3 / (m100.K1m * Math.pow(100 / 65, 2)), expect = masAt650 * Math.pow(m100.ssd / 65, 2);
  ok('the mAs for 9.31 mGy at the model entrance plane is below the one the 650 mm assumption gives, by the inverse-square ratio of that plane (within 1 %)', masM < masAt650 && within(masM, expect, 0.01), masM.toFixed(1) + ' mAs against ' + masAt650.toFixed(1) + ' at 650 mm; ratio ' + (masM / masAt650).toFixed(3) + ', (' + m100.ssd + '/65)^2 = ' + Math.pow(m100.ssd / 65, 2).toFixed(3));
  const ratio = m.mgd / 1.91;
  ok('RECORDED SHORTFALL: at equal entrance air kerma the model\'s mean glandular dose is 0.70 to 0.82 of the published 1.91 mGy (about a quarter low); fails if the ratio leaves the band either way', ratio >= 0.70 && ratio <= 0.82, m.mgd.toFixed(3) + ' mGy, ratio ' + ratio.toFixed(3));
  ok('... and below the European acceptable level of 3.0 mGy for 50 mm PMMA (as reproduced in a Volpara white paper)', m.mgd < 3.0);
  ok('the page quotes 0.155 for the primary-only DgN at 60 mm and 29 kV', near(m.dgn, 0.155, 0.003), m.dgn.toFixed(3));
  app.visit('xray-mm-std'); const lim = (app.document.body.textContent || '').replace(/\s+/g, ' ');
  ok('the mammography limits text compares at equal entrance air kerma and says about a quarter low', !!lim && /equal entrance (surface )?air kerma/.test(lim) && /about a quarter low/.test(lim));
  ok('the mammography limits text does not give a mAs as the unit\'s', !!lim && !/about 100 mAs/.test(lim) && !/ at 100 mAs/.test(lim));
  app.visit('xray-tube-80'); const lt = (app.document.body.textContent || '').replace(/\s+/g, ' ');
  ok('the tube limits text names the assumed filtration (2.5 mm Al), the mid-range of eight systems whose filtration was not read, and the 3.5 mm effect', !!lt && /2\.5 mm (of )?Al/.test(lt) && /mid-?range/.test(lt) && /not (stated|read)/.test(lt) && /3\.5 mm/.test(lt));
}

// ---- 3. the adipose insert (R4 D3)
{
  for (const kv of [80, 100, 120, 140]) { const hu = C.expectedHU('adipose', kv, 8, 20); ok('adipose-like insert reads about -100 HU at ' + kv + ' kV', near(hu, -100, 6), hu.toFixed(1)); }
  ok('the insert is described as a substitute, not a fat composition', /not a fat composition/.test(C.MATERIALS.adipose.note) && /0\.90/.test(C.MATERIALS.adipose.note));
  ok('its relative electron density is 0.90', near(C.red('adipose'), 0.90, 0.005), C.red('adipose').toFixed(3));
}

// ---- 4. ambient dose equivalent per air kerma, per photon line (R4 D4)
{
  // Second, independent document: Japan Radioisotope Association reference sheet (2019), Table 1, the ICRP 74 coefficients as printed in JIS Z 4511:2018: 1.20 at 0.66 MeV (Cs-137), 1.16 at 1.25 MeV (Co-60).
  ok('h*(10) at 0.662 MeV is within 0.01 of the second document (1.20)', near(H.h10k(0.662), 1.20, 0.01), H.h10k(0.662).toFixed(3));
  ok('h*(10) at 1.25 MeV is within 0.01 of the second document (1.16)', near(H.h10k(1.25), 1.16, 0.01), H.h10k(1.25).toFixed(3));
  // shape: the largest tabulated value lies between 60 and 80 keV, the table starts at 15 keV or lower and reaches 2 MeV or higher, and the values fall above the maximum
  const T = H.H10K, imax = T.reduce((b, r, i) => r[1] > T[b][1] ? i : b, 0);
  ok('shape: the largest H*(10)/Ka lies between 60 and 80 keV, the table spans 15 keV to at least 2 MeV, and the values do not rise above the maximum', T[imax][0] >= 0.06 && T[imax][0] <= 0.08 && T[0][0] <= 0.015 && T[T.length - 1][0] >= 2 && T.every((r, i) => i <= imax || r[1] <= T[i - 1][1] + 1e-12), 'max ' + T[imax][1] + ' at ' + T[imax][0] + ' MeV, ' + T.length + ' rows');
  ok('the rows are ascending in energy, each with a coefficient between 0.2 and 1.8', T.every((r, i) => (i === 0 || r[0] > T[i - 1][0]) && r[1] > 0.2 && r[1] < 1.8));
  ok('Tc-99m (140 keV) coefficient is about 1.5, not 1.2', near(H.effConv('Tc-99m'), 1.516, 0.02), H.effConv('Tc-99m').toFixed(3));
  ok('I-125 (27 to 35 keV) coefficient is about 1.0 to 1.1, not 1.2', near(H.effConv('I-125'), 1.04, 0.05), H.effConv('I-125').toFixed(3));
  ok('Cs-137 is 1.20 and Co-60 is 1.16 (the two lines 1.17 and 1.33 MeV), within 0.01 of the second document', near(H.effConv('Cs-137'), 1.20, 0.01) && near(H.effConv('Co-60'), 1.16, 0.01), H.effConv('Cs-137').toFixed(3) + ' / ' + H.effConv('Co-60').toFixed(3));
  const ls = H.lineSet('Tc-99m'), flat = H.ratePoint(ls, 1e6, 1, [], false, 1.2), per = H.ratePoint(ls, 1e6, 1, [], false);
  ok('Tc-99m: the flat 1.2 was 21 % too low (ratio of the old to the new rate at 1 m)', near(flat / per, 1.2 / 1.516, 0.01), (flat / per).toFixed(3));
  const li = H.lineSet('I-125'), fi = H.ratePoint(li, 1e6, 1, [], false, 1.2), pi = H.ratePoint(li, 1e6, 1, [], false);
  ok('I-125: the flat 1.2 was 19 % too high', near(fi / pi, 1.2 / 1.011, 0.04), (fi / pi).toFixed(3));
  ok('a number passed as conv still gives the flat result', near(H.ratePoint(ls, 1e6, 1, [], false, 1.2), H.gammaK('Tc-99m') * 1e6 * 1.2 / 1000, 1e-9));
}
// ---- 5. W1R-07: behind a shield the ambient dose rate is the sum over the photon lines of (kerma rate) x (transmission through all the shields) x (coefficient at that line's energy)
{
  // Fixed transmissions (air kerma, far away) of single photon lines through spheres, from a separate Monte Carlo with the XCOM attenuation (24 December 2026):
  // [MeV, 1 cm of lead, 3 cm of lead, 3 cm of lead inside 20 cm of concrete]. Between them the logarithm is interpolated; the lines below 0.2 MeV do not come through.
  const TAB = [[0.2057943, 5.43e-5, 1.1e-13, 3.6e-16], [0.2959565, 0.0155, 2.45e-6, 1.58e-8], [0.30845507, 0.0224, 7.86e-6, 8.1e-8], [0.31650618, 0.0278, 1.79e-5, 1.27e-7], [0.4680688, 0.193, 0.00553, 5.32e-4], [0.4845751, 0.214, 0.00738, 6.13e-4],
    [0.588581, 0.329, 0.0282, 0.00276], [0.60441105, 0.343, 0.0323, 0.00357], [0.6124621, 0.353, 0.0345, 0.00375], [0.8845365, 0.533, 0.124, 0.0172]];
  const pb = cm => [{ mat: 'lead', cm }], sw = [{ mat: 'lead', cm: 3 }, { mat: 'concrete', cm: 20 }];
  const T1 = (shields, E) => { const c = shields.length > 1 ? 3 : shields[0].cm === 1 ? 1 : 2; if (E < TAB[0][0]) return 0; let i = 1; while (E > TAB[i][0]) i++; const a = TAB[i - 1], b = TAB[i], f = (E - a[0]) / (b[0] - a[0]); return Math.exp((1 - f) * Math.log(a[c]) + f * Math.log(b[c])); };
  // independent effective coefficient: sum(w T h) / sum(w T), with w the line's share of the air kerma
  const indep = (nuc, shields) => { let a = 0, b = 0; for (const l of H.lineSet(nuc)) { const t = T1(shields, l.E); a += l.w * t * H.h10k(l.E); b += l.w * t; } return a / b; };
  const kermaT = (nuc, shields) => { let a = 0, b = 0; for (const l of H.lineSet(nuc)) { a += l.w * T1(shields, l.E); b += l.w; } return a / b; };
  const page = (nuc, shields) => { const ls = H.lineSet(nuc); return H.ratePoint(ls, 1e6, 1, shields, true) / H.ratePoint(ls, 1e6, 1, shields, true, 1); };
  for (const cm of [1, 3]) {
    const sh = pb(cm), e = indep('Ir-192', sh), p = page('Ir-192', sh);
    ok('Ir-192 behind ' + cm + ' cm of lead: the page\'s effective coefficient equals the sum over the lines with fixed transmissions (within 0.5 %)', near(p, e, 0.005), 'page ' + p.toFixed(4) + ', lines ' + e.toFixed(4) + ', unshielded ' + H.effConv('Ir-192').toFixed(4));
  }
  ok('Ir-192 behind 3 cm of lead: the effective coefficient is at least 2 % below the unshielded one (so applying the unshielded value would fail)', indep('Ir-192', pb(3)) < 0.98 * H.effConv('Ir-192') && page('Ir-192', pb(3)) < 0.98 * H.effConv('Ir-192'));
  ok('Ir-192 behind lead and then concrete: both shields enter every line', near(page('Ir-192', sw), indep('Ir-192', sw), 0.005), page('Ir-192', sw).toFixed(4) + ' ' + indep('Ir-192', sw).toFixed(4));
  ok('Cs-137 (one line) is unchanged behind 5 cm of lead', near(page('Cs-137', pb(5)), H.effConv('Cs-137'), 1e-9));
  for (const nuc of ['Co-60', 'Cs-137', 'Ir-192', 'Au-198', 'Tc-99m', 'I-125']) ok(nuc + ' with no shield: unchanged to 1 part in 1e9 (kerma rate times effConv)', near(H.ratePoint(H.lineSet(nuc), 1e6, 1, [], true) * 1000, H.gammaK(nuc) * 1e6 * H.effConv(nuc), 1e-9));
  // packageRates (transport page), makeRate (emergency page) with a shield, and with a shield and a wall
  const pr = H.packageRates('Ir-192', 1, 10, { mat: 'lead', cm: 3 }, true), shp = [{ mat: 'lead', cm: 3 }];
  const kk = H.gammaK('Ir-192') * 1e6 / 1000;
  ok('package surface and 1 m rates follow the line sum with the fixed transmissions within 8 %', near(pr.surface / (kk * kermaT('Ir-192', shp) * indep('Ir-192', shp) / 0.01), 1, 0.08) && near(pr.oneM / (kk * kermaT('Ir-192', shp) * indep('Ir-192', shp) / 1.21), 1, 0.08), (pr.oneM / (kk * kermaT('Ir-192', shp) * indep('Ir-192', shp) / 1.21)).toFixed(3) + ' of it, ' + pr.surface.toPrecision(5) + ' / ' + pr.oneM.toPrecision(5) + ' mSv/h');
  ok('transportAnswer carries the same rates', near(H.transportAnswer({ nuc: 'Ir-192', act: 1, form: 'special', a: 10, mat: 'lead', cm: 3 }, true).rates.surface, pr.surface, 1e-12));
  const kg = H.gammaK('Ir-192') * 1000 * 1e3 / 1000;   // 1000 GBq, mSv/h at 1 m per unit of effective coefficient
  const rs = H.makeRate({ nuc: 'Ir-192', A: 1000, x: 0, y: 0, shield: { on: true, mat: 'lead', cm: 3 }, wall: { on: false }, buildup: true });
  ok('emergency page: a shielded source follows the line sum within 8 %', near(rs(1, 0) / (kg * kermaT('Ir-192', shp) * indep('Ir-192', shp)), 1, 0.08), rs(1, 0).toPrecision(5) + ' mSv/h at 1 m');
  const rw = H.makeRate({ nuc: 'Ir-192', A: 1000, x: 0, y: 0, shield: { on: true, mat: 'lead', cm: 3 }, wall: { on: true, mat: 'concrete', cm: 20, d: 5, half: 50 }, buildup: true });
  ok('emergency page: a shield and a wall in line (path 20 cm along the axis) follow the line sum within 25 %', near(rw(10, 0) / (kg * kermaT('Ir-192', sw) * indep('Ir-192', sw) / 100), 1, 0.25), rw(10, 0).toPrecision(5) + ' for ' + (kg * kermaT('Ir-192', sw) * indep('Ir-192', sw) / 100).toPrecision(5) + ' mSv/h at 10 m');
  const rn = H.makeRate({ nuc: 'Ir-192', A: 1000, x: 0, y: 0, shield: { on: false }, wall: { on: false }, buildup: true });
  ok('emergency page with no shield: unchanged (kerma rate times effConv)', near(rn(1, 0), kg * H.effConv('Ir-192'), 1e-9));
}

console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
