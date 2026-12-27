// Tests for the kilovoltage section: node tools/t_kv.mjs
import { boot } from './dom.mjs';
import { ASKED, part, enReference } from './xcom_reference.mjs';
const app = boot({ mods: ['mods/a_beams.js', 'mods/a_machines.js', 'mods/kv.js'], quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, K = BL.kv;
let bad = 0;
const ok = (c, msg) => { if (!c) bad++; console.log((c ? 'ok    ' : 'FAIL  ') + msg); };
const near = (a, b, tol) => Math.abs(a / b - 1) <= tol;

// 1. a single-energy beam: HVL = ln 2 / mu from the table
for (const [E, key] of [[30, 'aluminium'], [60, 'aluminium'], [100, 'aluminium'], [60, 'copper'], [150, 'copper']]) {
  const m = K.mat(key), want = 10 * Math.LN2 / (m.mu(E) * m.rho), h = K.hvl(K.mono(E), key);
  ok(near(h.hvl1, want, 1e-4) && near(h.hvl2, want, 1e-3) && near(h.hc, 1, 1e-3), 'monoenergetic ' + E + ' keV in ' + key + ': HVL ' + h.hvl1.toFixed(4) + ' mm, ln2/mu = ' + want.toFixed(4) + ', HC ' + h.hc.toFixed(3));
}
// 2. filtration hardens the beam; second HVL exceeds the first
{
  const o = { kvp: 100, be: 0.8 }, a = K.build(o).beam, b = K.build({ ...o, al: 2 }).beam, c = K.build({ ...o, cu: 0.5 }).beam;
  const ha = K.hvl(a, 'aluminium'), hb = K.hvl(b, 'aluminium'), hc = K.hvl(c, 'aluminium');
  ok(hb.hvl1 > ha.hvl1 && hc.hvl1 > hb.hvl1 * 0.9 && hb.hc > ha.hc && hc.hc > ha.hc, 'filtration hardens: HVL ' + ha.hvl1.toFixed(2) + ' -> ' + hb.hvl1.toFixed(2) + ' (2 mm Al) -> ' + hc.hvl1.toFixed(2) + ' (0.5 mm Cu); HC ' + ha.hc.toFixed(2) + ' -> ' + hb.hc.toFixed(2) + ' -> ' + hc.hc.toFixed(2));
  ok(K.meanEnergy(b) > K.meanEnergy(a), 'mean energy rises with filtration: ' + K.meanEnergy(a).toFixed(1) + ' -> ' + K.meanEnergy(b).toFixed(1) + ' keV');
  for (const q of K.QUALS) { const h = K.hvl(K.qBeam(q.id).beam, 'aluminium'); ok(h.hvl2 > h.hvl1 && h.hc > 0 && h.hc < 1.05, q.short + ': HVL1 ' + h.hvl1.toFixed(2) + ' mm Al, HVL2 ' + h.hvl2.toFixed(2) + ', HC ' + h.hc.toFixed(2)); }
  ok(K.spectrum({ kvp: 150 }).kLines > 0 && K.spectrum({ kvp: 60 }).kLines === 0, 'tungsten K lines only above the 69.5 keV edge');
}
// 3. HVLs against READ published values (Johnstone 2015, Table 1; 0.8 mm Be, 30 degrees)
{
  console.log('Comparison with Johnstone et al. 2015, Table 1 (150 kV unit):');
  for (const [kv, f, pub] of K.PUB.johnstone) {
    const h = K.hvl(K.build({ kvp: kv, be: 0.8, ...f }).beam, 'aluminium').hvl1, d = 100 * (h / pub - 1);
    ok(Math.abs(d) < 15, '  ' + kv + ' kV ' + JSON.stringify(f) + ': model ' + h.toFixed(2) + ' mm Al, published ' + pub.toFixed(2) + ' (' + (d >= 0 ? '+' : '') + d.toFixed(1) + '%)');
  }
  for (const kv of [50, 70, 100]) {
    const q = K.QUALS.find(x => x.pub === kv), h = K.hvl(K.qBeam(q.id).beam, 'aluminium').hvl1, p = K.qParams(q.id);
    ok(near(h, K.PUB.hvl[kv], 0.005), '  matched ' + kv + ' kV: added Al ' + p.al.toFixed(2) + ' mm gives HVL ' + h.toFixed(3) + ' (vendor ' + K.PUB.hvl[kv] + ')');
  }
  // IPEMB ranges (READ abstract): in-air method for 1 to 8 mm Al; in-phantom for 0.5 to 4 mm Cu
  const h250 = K.hvl(K.qBeam('k250').beam, 'copper').hvl1, h150 = K.hvl(K.qBeam('k150').beam, 'copper').hvl1;
  ok(h250 > 0.5 && h250 < 4 && h150 > 0.5 && h150 < 4, 'orthovoltage qualities fall in the IPEMB 0.5 to 4 mm Cu range: 150 kV ' + h150.toFixed(2) + ', 250 kV ' + h250.toFixed(2) + ' mm Cu');
}
// 4. the K edge of tin shows in the spectrum; filter order and tin fluorescence
{
  const o = { kvp: 150, be: 0.8 }, a = K.build(o).beam, b = K.build({ ...o, sn: 0.4 }).beam;
  const ratio = s => { let lo = 0, hi = 0, nl = 0, nh = 0; for (let i = 0; i < s.nc; i++) { if (s.E[i] > 26 && s.E[i] < 29.1) { lo += s.w[i]; nl++; } if (s.E[i] > 29.3 && s.E[i] < 32.4) { hi += s.w[i]; nh++; } } return (hi / nh) / (lo / nl); };
  ok(ratio(b) < 0.5 * ratio(a), 'tin K edge at 29.2 keV: counts above / below the edge ' + ratio(a).toFixed(3) + ' without tin, ' + ratio(b).toFixed(3) + ' with 0.4 mm tin');
  const good = K.build({ ...o, sn: 0.4, cu: 0.25, al: 1 }), rev = K.build({ ...o, sn: 0.4, cu: 0.25, al: 1, rev: true });
  ok(rev.fluor > 5 * good.fluor && rev.fluor > 0.001, 'reversed order lets tin K x-rays out: fraction of photons ' + (100 * good.fluor).toExponential(1) + '% (correct order) against ' + (100 * rev.fluor).toFixed(2) + '% (reversed)');
}
// D-20. Published tin values, MeV, mu/rho and mu_en/rho in cm2/g. The two identical energies
// give the lower and upper K limits. https://physics.nist.gov/PhysRefData/XrayMassCoef/ElemTab/z50.html
{
  const sn = K.mat('tin'), comp = { 50: 1 };
  const rows = [[0.01, 138.4, 132.7], [0.015, 46.64, 44.13], [0.02, 21.46, 19.9], [0.0292001, 7.76, 6.876],
    [0.0292001, 43.6, 15.14], [0.03, 41.21, 14.9], [0.04, 19.42, 9.835], [0.05, 10.7, 6.314],
    [0.06, 6.564, 4.211], [0.08, 3.029, 2.101], [0.1, 1.676, 1.189], [0.15, 0.6091, 0.4119],
    [0.2, 0.326, 0.199], [0.3, 0.1639, 0.08179], [0.4, 0.1156, 0.05138], [0.5, 0.09374, 0.0398]];
  const absorption = rows.map(([E, mu, en]) => [E, en]);
  let anchor = 0, worstMu = 0, worstEn = 0;
  for (const [i, [E, mu, en]] of rows.entries()) {
    const keV = 1000 * (rows[i + 1]?.[0] === E ? E * (1 - 1e-12) : E);
    anchor = Math.max(anchor, Math.abs(sn.mu(keV) / mu - 1), Math.abs(sn.en(keV) / en - 1));
  }
  ok(anchor < 1e-7, 'tin: all 16 NIST rows including both K-edge limits, max relative difference ' + anchor.toExponential(2));
  const grid = ASKED.filter(E => E > rows[0][0] && E < rows.at(-1)[0]);
  for (const E of grid) {
    worstMu = Math.max(worstMu, Math.abs(sn.mu(1000 * E) / part(comp, E, 5) - 1));
    worstEn = Math.max(worstEn, Math.abs(sn.en(1000 * E) / enReference(comp, absorption, E) - 1));
  }
  ok(grid.length === 44 && worstMu < 0.01, 'tin: 44 XCOM attenuation comparisons, worst ' + (100 * worstMu).toFixed(4) + '%');
  ok(grid.length === 44 && worstEn < 0.01, 'tin: 44 derived absorption comparisons, worst ' + (100 * worstEn).toFixed(4) + '%');
  let valid = true, last = Infinity;
  for (let i = 0; i <= 10000; i++) {
    const E = 29.2001 * Math.pow(500 / 29.2001, i / 10000), mu = sn.mu(E), en = sn.en(E);
    if (!(mu <= last * (1 + 1e-12) && en > 0 && en <= mu && Number.isFinite(mu))) valid = false;
    last = mu;
  }
  ok(valid, 'tin: positive coefficients, absorption at most total, and falling attenuation from the K edge to 500 keV');
}
// 5. tissue and shielding functions
{
  const w = K.mat('water'), b = K.mat('bone'), m = K.mat('muscle');
  ok(b.en(30) / w.en(30) > 3 && b.en(300) / w.en(300) < 1.1 && Math.abs(m.en(60) / w.en(60) - 1) < 0.1, 'bone / water mu_en at 30 keV ' + (b.en(30) / w.en(30)).toFixed(2) + ', at 300 keV ' + (b.en(300) / w.en(300)).toFixed(2) + '; muscle / water at 60 keV ' + (m.en(60) / w.en(60)).toFixed(3));
  // between the energies of the NIST tables (D-20): totals from NIST XCOM (read 23 Dec 2026), cm2/g; the ratio from XCOM parts scaled to the NIST mu_en
  for (const [key, E, v] of [['muscle', 24.49, 0.5342], ['muscle', 69.28, 0.1924], ['tin', 244.9, 0.2243], ['beryllium', 12.25, 0.4251], ['beryllium', 24.49, 0.1965]]) ok(near(K.mat(key).mu(E), v, 0.01), key + ' at ' + E + ' keV: mu/rho ' + K.mat(key).mu(E).toPrecision(4) + ', XCOM ' + v);
  ok(near(m.en(69.28) / w.en(69.28), 1.0138, 0.01), 'muscle / water mu_en at 69.28 keV ' + (m.en(69.28) / w.en(69.28)).toFixed(4) + ', reference 1.0138');
  const s = K.qBeam('k100').beam, t5 = K.thicknessFor(s, 'lead', 0.05);
  ok(near(K.transmission(s, 'lead', t5), 0.05, 1e-3) && K.transmission(s, 'lead', 1) < K.transmission(s, 'lead', 0.5), 'lead for 5% at 100 kV: ' + t5.toFixed(3) + ' mm; transmission falls with thickness');
  ok(near(K.standOff(15, 3), (15 / 18) ** 2, 1e-12) && K.standOff(15, -1) > 1, 'stand-off 3 cm at SSD 15: ' + K.standOff(15, 3).toFixed(4) + '; stand-in raises the rate');
  const mw = K.muenWaterAir(s, 0), m2 = K.muenWaterAir(s, 2);
  ok(mw > 1.0 && mw < 1.12 && m2 > mw * 0.98 && m2 < 1.12, 'water / air mu_en: surface ' + mw.toFixed(4) + ', at 2 cm ' + m2.toFixed(4) + ' (100 kV, computed here from NIST); the READ in-air values are 1.018 to 1.019');
}
// 6. virtual HVL measurement: good geometry reads the narrow-beam value, poor geometry reads high
{
  const s = K.qBeam('k100').beam, truth = K.hvl(s, 'aluminium').hvl1;
  const run = geom => { const pts = [[0, 1]]; for (let t = 0.25; t <= 6; t += 0.25) pts.push([t, K.measure(s, 'aluminium', t, geom, 1)]); return K.hvlFromPoints(pts); };
  const good = run({ diam: 2, dist: 50 }), poor = run({ diam: 12, dist: 4 });
  ok(near(good, truth, 0.03), 'good geometry: measured HVL ' + good.toFixed(3) + ' mm Al, true ' + truth.toFixed(3));
  ok(poor > good * 1.03 && poor < truth * 1.4, 'poor (broad-beam) geometry reads high: ' + poor.toFixed(3) + ' mm Al (' + (100 * (poor / truth - 1)).toFixed(1) + '% above the true value)');
}
// 7. worksheets and problems
{
  for (const mode of ['air', 'phantom']) for (const qid of ['k50', 'k70', 'k100']) {
    const sc = K.scenario(mode, qid, 3), key = K.worksheetKey(sc);
    ok(near(key.D0, sc.truthD0, 0.004) && near(key.kTP, sc.truthKTP, 1e-9) && near(key.kpol, sc.truthKpol, 0.002) && near(key.kion, sc.truthKion, 0.002), mode + ' ' + qid + ': worksheet D0 ' + key.D0.toFixed(4) + ' Gy/min against hidden true ' + sc.truthD0 + '; kion ' + key.kion.toFixed(4) + ' (true ' + sc.truthKion.toFixed(4) + ')');
  }
  const sc = K.scenario('air', 'k70', 5), key = K.worksheetKey(sc), good = {}; for (const k of Object.keys(key)) good[k] = String(key[k]);
  const chk = K.checkEntries(sc, good), bad2 = K.checkEntries(sc, { ...good, kTP: String(key.kTP * 1.02), D0: String(key.D0 * 1.05) });
  ok(Object.values(chk).every(c => c.ok) && !bad2.kTP.ok && !bad2.D0.ok && bad2.M.ok, 'checked entries: right values pass; 2% error in k_TP and 5% in D fail');
  ok(JSON.stringify(K.scenario('air', 'k70', 5).readings) === JSON.stringify(sc.readings), 'a measurement is reproducible from its seed');
  for (let s = 1; s <= 6; s++) { const p = K.problem(s), r = p.K0 * p.mw * p.bw * p.af * p.inv * p.cf * p.pdd / 100; if (!near(p.seconds, 60 * p.Rx / r, 1e-9)) { ok(false, 'problem ' + s); } }
  const p = K.problem(2); ok(true, 'problem 2: ' + p.text.slice(0, 90) + '... answer ' + p.seconds.toFixed(1) + ' s');
}
// 8. Monte Carlo against the published values that were read
{
  console.log('Monte Carlo, 5 cm applicator, SSD 15 cm, 400 000 histories each (published: Sheu 2015, Tables 4 and 7):');
  for (const kv of [50, 70, 100]) {
    const q = K.QUALS.find(x => x.pub === kv), t0 = Date.now(), r = K.mcQuick({ spec: K.qBeam(q.id).beam, diam: 5, ssd: 15, depth: 6 }, 400000);
    const pb = K.PUB.bw[kv], z = [0.5, 1, 2, 3, 4].map(d => K.pddAt(r, d).v), pubz = [0.5, 1, 2, 3, 4].map(d => K.pubPDD(kv, d, 5));
    ok(r.bsf > 1 && Math.abs(r.bsf / ((pb[0] + pb[1]) / 2) - 1) < 0.08, kv + ' kV: B_w MC ' + r.bsf.toFixed(3) + ' +- ' + r.bsfErr.toFixed(3) + ' (published ' + pb[0] + ' to ' + pb[1] + '), ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
    console.log('      PDD MC  ' + z.map(v => v.toFixed(1)).join(' / ') + '   published ' + pubz.map(v => v.toFixed(1)).join(' / '));
    ok(z.every((v, i) => i === 0 || v < z[i - 1]) && z[0] < 100, kv + ' kV: depth dose falls with depth');
  }
  // TG-61 tables (READ via the chair's slides): water / air ratio and B_w for the higher qualities
  for (const id of ['k50', 'k70', 'k100', 'k150', 'k250']) {
    const bm = K.qBeam(id).beam, hv = K.hvl(bm, 'aluminium').hvl1, t2 = K.tg61Mu(hv, 'inAir'), t3 = K.tg61Mu(hv, 'at2cm'), m0 = K.muenWaterAir(bm, 0), m2 = K.muenWaterAir(bm, 2);
    if (isFinite(t2)) ok(near(m0, t2, 0.02) && near(m2, t3, 0.02), id + ': water / air mu_en in air ' + m0.toFixed(4) + ' (TG-61 Table 2, ' + t2.toFixed(4) + '), at 2 cm ' + m2.toFixed(4) + ' (Table 3, ' + t3.toFixed(4) + ')');
    else console.log('      ' + id + ': HVL ' + hv.toFixed(2) + ' mm Al is outside the TG-61 Table 2 rows read; computed ratios ' + m0.toFixed(4) + ' and ' + m2.toFixed(4));
  }
  for (const id of ['k150', 'k250']) {
    const bm = K.qBeam(id).beam, hcu = K.hvl(bm, 'copper').hvl1, a = K.tg61Bw(hcu, 5, 10), b = K.tg61Bw(hcu, 5, 100), r = K.mcQuick({ spec: bm, diam: 5, ssd: 15, depth: 8 }, 400000);
    const lo = Math.min(a, b), hi = Math.max(a, b);
    ok(r.bsf > lo * 0.94 && r.bsf < hi * 1.06, id + ': HVL ' + hcu.toFixed(2) + ' mm Cu, B_w MC ' + r.bsf.toFixed(3) + ' +- ' + r.bsfErr.toFixed(3) + ', TG-61 Table IVb subset, 5 cm: ' + lo.toFixed(3) + ' to ' + hi.toFixed(3));
  }
  const a = K.mcQuick({ spec: K.qBeam('k100').beam, diam: 5, ssd: 15, depth: 6 }, 300000), b = K.mcQuick({ spec: K.qBeam('k100').beam, diam: 5, ssd: 15, depth: 6 }, 300000);
  ok(Math.abs(a.bsf - b.bsf) < 4 * Math.hypot(a.bsfErr, b.bsfErr) + 0.005, 'two independent runs agree within their uncertainties: ' + a.bsf.toFixed(3) + ' and ' + b.bsf.toFixed(3));
  // lead edge
  const spec = K.qBeam('k100').beam, o = { spec: spec, diam: 5, ssd: 15, tmm: 0.5, depth: 1.5, win: [0.1, 0.6] }, jl = K.shieldJob(o, true), jo = K.shieldJob(o, false);
  K.shieldRun(jl, 150000); K.shieldRun(jo, 150000);
  const half = 0.5 * jl.wid, R = K.shieldResult(jl, jo, 2.5), under = R.r.filter((v, i) => R.x[i] > 0.3 && R.x[i] < half - 0.2), open = R.r.filter((v, i) => R.x[i] < -0.1 && R.x[i] > -0.4), tp = K.transmission(spec, 'lead', 0.5);
  const au = under.reduce((s, v) => s + v, 0) / under.length, ao = open.reduce((s, v) => s + v, 0) / open.length;
  ok(au > 0.9 * tp && au < 0.5 && ao > 0.5 && ao < 1.0, 'lead edge (0.5 mm, 100 kV): under the lead ' + (100 * au).toFixed(1) + '% of open (narrow-beam primary alone ' + (100 * tp).toFixed(2) + '%); open side near the edge ' + ao.toFixed(3) + ' of open');
}
// 9. the page
{
  const BLk = BL.kv;
  for (const r of ['kv', 'kv-spectrum', 'kv-hvl', 'kv-depthdose', 'kv-backscatter', 'kv-bone', 'kv-lead', 'kv-tg61air', 'kv-tg61phantom', 'kv-trs398', 'kv-timer']) {
    app.visit(r); const t = app.text('#view'); ok(t.length > 200 && app.errors.length === 0, 'opens #' + r + ' (' + t.length + ' characters of text)');
  }
  app.visit('kv-spectrum'); app.input('#kv-sn', '0.4'); ok(BLk.state.sn === 0.4 && /K/.test(app.text('#view')), 'changing the tin thickness updates the beam page');
  app.click('#kv-order-rev'); ok(BLk.state.rev === true, 'reversed filter order can be chosen');
  // HVL measurement flow
  app.visit('kv-hvl');
  for (let i = 0; i < 12; i++) app.click('#kv-add-2');
  const msg = app.text('#kv-hmsg'); ok(/Within 3%/.test(msg), 'HVL page, good geometry: ' + msg);
  app.click('#kv-hgeom-poor'); app.click('#kv-hreset'); for (let i = 0; i < 12; i++) app.click('#kv-add-2');
  ok(/Too high|Within 3%/.test(app.text('#kv-hmsg')), 'HVL page, poor geometry: ' + app.text('#kv-hmsg').slice(0, 60));
  // dose page: run the Monte Carlo through the page
  app.visit('kv-depthdose'); BL.kv.state.mn = 200000; app.click('#kv-mn-200000');
  app.click('#kv-run');
  const done = await app.until(() => /Done/.test(app.text('#kv-progtxt')), 120000);
  ok(done && /Quality/.test(app.text('#kv-doseout')) && app.text('#kv-doseout').includes('±'), 'dose page: three qualities run in slices and finish with uncertainties');
  // shield run
  app.visit('kv-lead'); app.click('#kv-shield-run');
  const sd = await app.until(() => /Done/.test(app.text('#kv-sprog')), 120000);
  ok(sd, 'lead page: edge profile runs in slices and finishes');
  // the status line tells the truth about a run: whose set-up it is, and that a run ended by a control or by leaving the topic has stopped
  ok(/0\.5 mm of lead\.$/.test(app.text('#kv-sprog')), 'a finished edge profile names its lead: ' + app.text('#kv-sprog'));
  app.input('#kv-pb', '1'); ok(/0\.5 mm of lead\. The set-up has changed: run again\.$/.test(app.text('#kv-sprog')), 'after a change of the lead it says that the set-up has changed');
  app.click('#kv-shield-run'); app.pump(3); const on = app.text('#kv-sprog'); app.input('#kv-pb', '0.2');
  ok(/^Running/.test(on) && /^Stopped/.test(app.text('#kv-sprog')), 'an edge profile ended by a change of the lead says that it stopped');
  app.visit('kv-depthdose'); app.click('#kv-run'); app.pump(3); const on2 = app.text('#kv-progtxt'); app.click('#kv-sel-k50');
  ok(/^Running/.test(on2) && /^Stopped/.test(app.text('#kv-progtxt')), 'a depth-dose run ended by a change of the qualities says that it stopped'); app.click('#kv-sel-k50');
  app.click('#kv-run'); app.pump(3); app.click('#kv-tab-beam'); app.click('#kv-tab-dose'); ok(/^Stopped/.test(app.text('#kv-progtxt')), 'and so does one that was left for another topic');
  app.click('#kv-run'); app.pump(3); app.input('#kv-mssd', '20'); ok(/^Not run yet/.test(app.text('#kv-progtxt')), 'a change of the distance clears the run'); app.input('#kv-mssd', '15');
  // worksheet through the page
  app.visit('kv-tg61air'); const sc = K.scenario('air', BL.kv.state.wq, BL.kv.state.wseed), key = K.worksheetKey(sc);
  for (const k of ['M', 'kTP', 'kpol', 'kion', 'bw', 'ratio', 'D0']) app.input('#kv-ws-' + k, String(key[k]));
  app.click('#kv-wscheck'); ok(/D0 ok/.test(app.text('#kv-wsres')) && /matches the hidden true output/.test(app.text('#kv-wsres')), 'worksheet page accepts correct entries');
  app.input('#kv-ws-kTP', '1.0'); app.click('#kv-wscheck'); ok(/kTP is off/.test(app.text('#kv-wsres')), 'worksheet page flags a wrong correction factor');
  app.click('#kv-wswork'); ok(/k_TP/.test(app.text('#kv-work')), 'show working prints the chain');
  app.visit('kv-tg61phantom'); const sp = K.scenario('phantom', BL.kv.state.wq, BL.kv.state.wseed), kp = K.worksheetKey(sp);
  for (const k of ['M', 'kTP', 'kpol', 'kion', 'ratio', 'D2', 'D0']) app.input('#kv-ws-' + k, String(kp[k]));
  app.click('#kv-wscheck'); ok(/D0 ok/.test(app.text('#kv-wsres')), 'in-phantom worksheet accepts correct entries');
  // timer
  app.visit('kv-timer'); const p = K.problem(BL.kv.state.pseed);
  app.input('#kv-prob-answer', String(p.seconds)); app.click('#kv-prob-check'); ok(/Correct/.test(app.text('#kv-prob-chip')), 'treatment-time problem accepts the right answer');
  app.input('#kv-prob-answer', String(p.seconds * 1.1)); app.click('#kv-prob-check'); ok(/Not within/.test(app.text('#kv-prob-chip')), 'and rejects an answer 10% out');
  app.click('#kv-prob-show'); ok(/Answer:/.test(app.text('#kv-prob-work')), 'worked answer shown');
  app.visit('home');
}

// 9a. what the page says belongs to the beam, the set-up and the entries it stands beside
{
  const fresh = r => { BL.store.reset(); app.visit(r); app.pump(2); }, msg = () => app.text('#kv-hmsg');
  // the reason for a wrong half-value layer: for each sign and each cause
  fresh('kv-hvl'); app.click('#kv-hmat-copper'); const stack = (i, n) => { app.click('#kv-hreset'); for (let k = 0; k < n; k++) app.click('#kv-add-' + i); };
  const label = i => app.text('#kv-add-' + i), at = mm => [0, 1, 2, 3].find(i => label(i).includes(' ' + mm + ' mm'));
  stack(at('0.25'), 2); ok(/^Too high\. The sheets/.test(msg()) && !/[Ss]cattered/.test(msg()), 'HVL, copper, good geometry, thick sheets: the sheets are named, not scatter');
  stack(0, 5); ok(/^Within 3%/.test(msg()), 'HVL, copper: the thinnest sheets come within 3% (' + label(0) + ')');
  app.click('#kv-hgeom-poor'); app.click('#kv-hmat-aluminium'); stack(1, 14); ok(/^Too high\. Scattered/.test(msg()) && !/sheets/.test(msg()), 'HVL, aluminium, poor geometry, thin sheets: scatter is named, not the sheets');
  ok(/Scattered.*sheets/.test(K.hvlVerdict(1.2, 1, 0.1)) && /^Lower/.test(K.hvlVerdict(0.9, 1, 0)) && !/sheets|Scatter/.test(K.hvlVerdict(0.9, 1, 0)), 'HVL: two causes are both named, and a low value gets neither');
  // a soft beam in copper: the advice is one that can be followed
  app.click('#kv-hgeom-good'); app.input('#kv-beam-beamH', 'k50'); app.click('#kv-hmat-copper'); stack(0, 2); ok(/use aluminium/.test(msg()), 'HVL, 50 kV in copper: with the thinnest sheet too thick the page sends you to aluminium');
  // readings of one beam are not kept for another
  for (const [id, v] of [['al0', '5'], ['angle', '12'], ['be', '3']]) { fresh('kv-spectrum'); app.input('#kv-al', '1.5'); app.click('#kv-tab-hvl'); for (let i = 0; i < 3; i++) app.click('#kv-add-3'); const n = app.text('#kv-tile-hstack'); app.click('#kv-tab-beam'); app.input('#kv-' + id, v); app.click('#kv-tab-hvl');
    ok(/3\.00/.test(n) && /0\.00/.test(app.text('#kv-tile-hstack')), 'HVL: a change of ' + id + ' of a custom beam starts the readings again'); }
  // a second guess
  { const wait = () => new Promise(r => setTimeout(r, 5)), go = async v => { app.input('#kv-predict-poor-input', v); app.click('#kv-predict-poor-lock'); await wait(); return app.text('#kv-predict-poor-result'); };
    fresh('kv-hvl'); const one = await go('5'); app.click('#kv-predict-poor-lock'); await wait(); const two = await go('9'); ok(/You said 5/.test(one) && /You said 9/.test(two), 'HVL: a guess made after Change gets its answer'); }
  // a run keeps the name of its own beam, and the page says when the set-up has moved on
  fresh('kv-depthdose'); app.input('#kv-qrail', 'k150'); app.input('#kv-qrail', 'k100'); app.click('#kv-sel-cur'); for (const q of ['k50', 'k70', 'k100']) app.click('#kv-sel-' + q); app.click('#kv-mn-200000'); let names = [];
  const set1 = BL.Chart.prototype.set; BL.Chart.prototype.set = function (s) { if (s && s.label === 'Percentage depth dose') names = s.series.map(q => q.name); return set1.apply(this, arguments); };
  app.click('#kv-run'); await app.until(() => /^Done/.test(app.text('#kv-progtxt')), 120000); const row = () => { const m = /HVL, mm Cu([\s\S]*?)Monte Carlo: B_w/.exec(app.text('#kv-doseout')); return m ? m[1] : ''; }, r0 = row(), n0 = names.join();
  ok(/100 kV/.test(n0) && r0.length > 10 && !/changed/.test(app.text('#kv-progtxt')), 'dose: the run of the built beam is named by its kV: ' + n0);
  app.input('#kv-qrail', 'k250'); ok(names.join() === n0 && row() === r0 && /^Done.*The set-up has changed: run again\.$/.test(app.text('#kv-progtxt')), 'dose: after a change of the built beam the results keep their own name and numbers, and the page says that the set-up has changed');
  app.input('#kv-qrail', 'k100'); ok(!/changed/.test(app.text('#kv-progtxt')), 'dose: back at the beam of the run the sentence goes');
  app.click('#kv-sel-k150'); ok(/changed: run again/.test(app.text('#kv-progtxt')), 'dose: a change of the qualities says so too');
  // published values only for the applicators of the table
  for (const [d, inside] of [['10', false], ['1', false], ['5', true]]) { fresh('kv-depthdose'); app.click('#kv-sel-k50'); app.click('#kv-sel-k70'); app.input('#kv-mdiam', d); app.click('#kv-mn-200000'); app.click('#kv-run'); await app.until(() => /^Done/.test(app.text('#kv-progtxt')), 120000);
    const table = app.document.getElementById('kv-pddtable'), note = app.document.getElementById('kv-pddrange');
    const rows = Array.from(table.querySelectorAll('tbody tr')).map(r => Array.from(r.querySelectorAll('td')).map(c => c.textContent));
    const valid = rows.length === 5 && rows.every(c => inside ? isFinite(parseFloat(c[c.length - 2])) && isFinite(parseFloat(c[c.length - 1])) : c[c.length - 2] === 'no reference value' && c[c.length - 1] === '–');
    ok(valid && (inside ? !note : /1\.5 to 5 cm/.test(note ? note.textContent : '') && /not extrapolated/.test(note ? note.textContent : '')), 'dose: applicator ' + d + ' cm, ' + (inside ? 'published values stand beside the run' : 'no published value and no difference, and the page says what the table covers')); }
  fresh('kv-spectrum');
  ok(/no established error bound/.test(app.text('#kv-specnote')) && !/lower estimate/.test(app.text('#kv-specnote')), 'spectrum: approximate line intensities are not presented as a lower bound');
  fresh('kv-depthdose');
  ok(/recorded checks/.test(app.text('#kv-p-engine')) && /not an error bound/.test(app.text('#kv-p-engine')), 'dose geometry: the recorded internal difference is not a general accuracy bound');
  BL.Chart.prototype.set = set1;
  // a decimal comma
  { const sc = K.scenario('air', 'k70', 5), key = K.worksheetKey(sc), e = {}; for (const k of Object.keys(key)) e[k] = String(+key[k].toPrecision(5)).replace('.', ','); const c = K.checkEntries(sc, e); ok(Object.values(c).every(x => x.ok), 'worksheet: entries with a decimal comma are read'); ok(K.checkEntries(sc, key).D0.ok && !K.checkEntries(sc, {}).D0.ok, 'worksheet: numbers are taken as they are, an empty box is missing'); }
  // the working closes with its quality, and its button says which it is
  fresh('kv-tg61air'); app.click('#kv-wswork'); app.click('#kv-wq-k100'); ok(!app.document.getElementById('kv-work') && /Show working/.test(app.text('#kv-wswork')), 'worksheet: a change of quality closes the working');
  app.click('#kv-wswork'); app.click('#kv-tab-time'); app.click('#kv-tab-dosim'); ok(!!app.document.getElementById('kv-work') === /Hide working/.test(app.text('#kv-wswork')), 'worksheet: the button says what the page shows');
  // own calibration: the tick, and Clear
  { const O = K.own; app.visit('kv-own'); app.input('#kv-own-NK', '44'); app.input('#kv-own-T', '21'); app.visit('home'); app.visit('kv-own'); ok(O.cal.NK === 44 && O.keep === false && !BL.importer.kept().some(x => x.key === 'kv-own'), 'own calibration: numbers kept in memory alone come back without the tick');
    O.keep = true; app.input('#kv-own-T', '22'); O.keep = false; BL.importer.mem = {}; app.visit('home'); app.visit('kv-own'); ok(O.keep === true && O.cal.T === 22, 'own calibration: a stored copy comes back with it');
    app.click('#kv-ownexample'); app.click('#kv-ownclear'); ok(!isFinite(O.cal.NK) && O.cal.readings === '' && app.$('#kv-own-NK').value === '' && !app.document.getElementById('kv-own-d0') && O.keep === false, 'Clear my data empties the calibration too');
    app.visit('home'); app.visit('kv-own'); ok(!isFinite(O.cal.NK), 'and it stays empty'); }
  // the lead set-up gives its headline number; a narrow applicator gives the true reason
  fresh('kv-lead'); app.click('#kv-shield-run'); await app.until(() => /^Done/.test(app.text('#kv-sprog')), 120000); ok(/\d/.test(app.text('#kv-tile-under .ui-tile-num')), 'lead edge: the set-up gives the dose under the lead: ' + app.text('#kv-tile-under'));
  app.input('#kv-sdiam', '2'); app.click('#kv-shield-run'); await app.until(() => /^Done/.test(app.text('#kv-sprog')), 120000); ok(app.text('#kv-tile-under').includes('ends ' + (5 * K.stripWidth(2, K.qBeam('k100').beam)).toFixed(1) + ' mm under the lead'), 'lead edge: with 2 cm the page gives the distance that is too short');
  BL.store.reset();
}

// 9. your own readings (upgrade)
{
  // a pure exponential with HVL 2 mm: HVL1 = 2, HVL2 = 2, homogeneity coefficient 1
  const mu = Math.LN2 / 2, ex = [0, 1, 2, 3, 4, 6].map(t => [t, 100 * Math.exp(-mu * t)]);
  let r = K.ownHVL({ rows: ex, material: 'aluminium' });
  ok(r.ok && near(r.hvl1, 2, 1e-6) && near(r.hvl2, 2, 1e-6) && near(r.hc, 1, 1e-6), 'own HVL: an exponential gives HVL1 = HVL2 = 2 mm and HC = 1 (' + r.hvl1.toFixed(4) + ', ' + r.hvl2.toFixed(4) + ')');
  r = K.ownHVL({ rows: ex.slice(1), material: 'aluminium' }); ok(!r.ok && /zero absorber/.test(r.error), 'no open-beam reading is refused');
  r = K.ownHVL({ rows: ex.slice(0, 2), material: 'aluminium' }); ok(!r.ok && /three readings/.test(r.error), 'fewer than three readings are refused');
  r = K.ownHVL({ rows: [[0, 100], [1, 90], [2, 80]], material: 'aluminium' }); ok(!r.ok && /half/.test(r.error), 'readings that never reach half give the reason');
  r = K.ownHVL({ rows: [[0, 100], [1, 95], [2, 98], [4, 40]], material: 'aluminium' }); ok(r.ok && r.warnings.some(w => /rises/.test(w)), 'a reading that rises with thickness is flagged');
  r = K.ownHVL({ rows: ex.map(p => [p[0], p[1]]).concat([[0, 100]]), material: 'aluminium' }); ok(r.ok && near(r.hvl1, 2, 1e-6), 'repeated readings at one thickness are averaged');
  r = K.ownHVL({ rows: [[0, 100], [1, -4], [3, 20]], material: 'aluminium' }); ok(!r.ok, 'a negative reading is refused');
  const spec = K.qBeam('k100').beam, smp = K.ownHVLSample(spec, 'aluminium'); r = K.ownHVL({ rows: smp.rows, material: 'aluminium', spec: spec });
  ok(r.ok && Math.abs(r.diff) < 3 && r.hc > 0.4 && r.hc < 1, 'the sample HVL is within 3% of the model: ' + r.hvl1.toFixed(3) + ' against ' + r.truth.hvl1.toFixed(3) + ' mm Al, HC ' + r.hc.toFixed(3));
  // the TG-61 in-air chain on the trainee numbers reproduces the worksheet key
  for (const q of ['k50', 'k70', 'k100']) {
    const sc = K.scenario('air', q, 3), key = K.worksheetKey(sc), t = K.ownTG61({ qid: q, NK: sc.NK, T: sc.T, P: sc.P, Pu: 'kPa', T0: sc.T0, P0: sc.P0, readings: sc.readings.join(', '), V1: sc.V1, V2: sc.V2, Mneg: sc.Mneg, M2: sc.M2, pst: 1 });
    ok(t.ok && near(t.N.D0, key.D0, 1e-9) && near(t.N.kion, key.kion, 1e-9) && t.checks.filter(c => c.level === 'bad').length === 0, 'own TG-61 chain, ' + q + ': D0 ' + t.N.D0.toFixed(4) + ' Gy/min equals the worksheet key ' + key.D0.toFixed(4));
  }
  { const sc = K.scenario('air', 'k70', 3), base = { qid: 'k70', NK: sc.NK, T: sc.T, P: sc.P, Pu: 'kPa', T0: sc.T0, P0: sc.P0, readings: sc.readings.join(', '), V1: sc.V1, V2: sc.V2, Mneg: sc.Mneg, M2: sc.M2, pst: 1 };
    ok(K.ownTG61(Object.assign({}, base, { P: 760 })).checks.some(c => c.level === 'bad' && /pressure/.test(c.text)), 'a pressure of 760 entered as kPa is flagged');
    ok(K.ownTG61(Object.assign({}, base, { M2: sc.readings[0] * 1.2 })).checks.some(c => c.level === 'bad' && /lower voltage/.test(c.text)), 'M2 above M1 is flagged');
    ok(K.ownTG61(Object.assign({}, base, { NK: 4300 })).checks.some(c => /N_K/.test(c.text)), 'an N_K that is 100 times too large is flagged (unit)');
    ok(!K.ownTG61(Object.assign({}, base, { readings: '' })).ok, 'no readings, no result'); }
  // the page
  app.visit('kv-own'); ok(!!app.document.getElementById('kv-ownempty') && /not affiliated/.test(app.text('#kv-machnote')), 'the own-readings page opens empty with the machines notice');
  K.own.rows = smp.rows; app.click('#kv-tab-beam'); app.click('#kv-tab-own');
  ok(/\d/.test(app.text('#kv-own-hvl1')) && !!app.document.getElementById('kv-owntable'), 'the page shows the HVL tiles and the table for the loaded readings');
  app.click('#kv-ownexample'); ok(/\d/.test(app.text('#kv-own-d0')) && app.text('#kv-own-work-D0').length > 20, 'the example in-air calibration shows the dose rate and the working');
  { const lab = k => app.text('#kv-own-' + k + '-label'), form = app.text('#kv-owncalpanel');
    ok(/^Air-kerma calibration coefficient NK$/.test(lab('NK')) && /^Backscatter factor Bw /.test(lab('bw')) && /^Energy-absorption ratio/.test(lab('ratio')) && /^Stem correction Pstem,air$/.test(lab('pst')) && !/[A-Za-z]_[A-Za-z]/.test(form), 'the calibration form names each quantity in words, its symbols with true subscripts');
    const hint = id => { app.visit('kv-' + id); app.pump(2); const e = app.document.getElementById('kv-try'); return e && !e.hidden ? e.textContent : ''; };
    ok(/tube potential/.test(hint('spectrum')) && /copper/.test(hint('hvl')) && hint('depthdose') === '' && hint('timer') === '' && /Load my HVL readings/.test(hint('own')), 'each hint belongs to its topic, and a topic without one shows none');
    ok(!/project notes/.test(app.$('#view').textContent), 'the page does not speak of project notes'); }
  app.click('#kv-ownclear'); ok(K.own.rows.length === 0, 'Clear my data empties the readings');
  ok(/50 kV/.test(app.text('#kv-qrail')), 'the quality picker is grouped'); ok(/\d/.test(app.text('#kv-tile-hvl1')), 'the headline tiles are on every page');
}

// The two views share the 250 kV Sn curve. Recomputed after the D-20 K-edge change on
// 27 December 2026. The coefficient comparisons above are separate from this plot regression.
// Reproduce with validation/runs/2026-12-26/deferred/kv_snapshot.mjs.
{
  const digest = s => { let a = 2166136261; for (const ch of JSON.stringify(s)) { a ^= ch.charCodeAt(0); a = Math.imul(a, 16777619) >>> 0; } return a.toString(16); };
  const sig = pts => pts.length + ':' + digest(pts.map(p => p.map(v => (typeof v === 'number' && isFinite(v) ? Number(v.toPrecision(8)) : 'gap'))));
  const WAS = {
  "kv": {
    "X-ray spectrum before and after filtration | Tube, inherent filter": "180:176679e0",
    "X-ray spectrum before and after filtration | After the filters": "180:4984fb36",
    "Transmission against aluminium thickness | Air-kerma transmission": "61:e5a0e3ee",
    "Transmission against aluminium thickness | Single energy with the same first HVL": "2:a7134338"
  },
  "kv-spectrum": {
    "X-ray spectrum before and after filtration | Tube, inherent filter": "180:176679e0",
    "X-ray spectrum before and after filtration | After the filters": "180:12ba16ab",
    "Transmission against aluminium thickness | Air-kerma transmission": "61:5daaafb2",
    "Transmission against aluminium thickness | Single energy with the same first HVL": "2:de2a9219"
  },
  "kv-hvl": {
    "Half-value layer measurement | Your readings": "1:4675ee48",
    "Half-value layer measurement | Narrow-beam truth": "51:4194b0d8"
  },
  "kv-bone": {
    "Bone and muscle to water energy-absorption ratios | Bone / water": "146:cb25131f",
    "Bone and muscle to water energy-absorption ratios | Muscle / water": "146:9ff4de62",
    "Lead transmission | Selected beam": "41:a0e8b3c3",
    "Lead transmission | 50 kV": "41:ecadb6d1",
    "Lead transmission | 100 kV": "41:a0e8b3c3",
    "Lead transmission | 250 kV Sn": "41:49586a11"
  },
  "kv-lead": {
    "Lead transmission | Selected beam": "41:a0e8b3c3",
    "Lead transmission | 50 kV": "41:ecadb6d1",
    "Lead transmission | 100 kV": "41:a0e8b3c3",
    "Lead transmission | 250 kV Sn": "41:49586a11",
    "Bone and muscle to water energy-absorption ratios | Bone / water": "146:cb25131f",
    "Bone and muscle to water energy-absorption ratios | Muscle / water": "146:9ff4de62"
  }
};
  let got = {}; const set0 = BL.Chart.prototype.set;
  BL.Chart.prototype.set = function (s) { for (const q of (s && s.series) || []) if (q.pts && q.pts.length) got[(s.label || '?') + ' | ' + q.name] = sig(q.pts); return set0.apply(this, arguments); };
  for (const r of Object.keys(WAS)) {
    got = {}; for (const x of [r].concat({ 'kv-bone': 'kv-lead', 'kv-lead': 'kv-bone' }[r] || [])) { BL.store.reset(); app.visit(x); app.pump(4); }     // the two pictures of Tissue and lead are one a set-up
    const off = Object.keys(WAS[r]).filter(k => got[k] !== WAS[r][k]); ok(!off.length, r + ': the ' + Object.keys(WAS[r]).length + ' plotted curves keep every value' + (off.length ? ' (not: ' + off.join('; ') + ')' : ''));
  }
  BL.Chart.prototype.set = set0;
}
console.log(bad ? 'FAILED: ' + bad + ' check(s)' : 'all kilovoltage checks passed');
process.exit(bad ? 1 : 0);
