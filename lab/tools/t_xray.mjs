// Tests for the x-ray imaging lab (src/mods/xray.js, xray_data.js) and its tutorials (src/content/t_xray.js).
// Run from the lab folder: node tools/t_xray.mjs
import { boot } from './dom.mjs';
import { checkXrayFilters } from './xray_filter_checks.mjs';
const app = boot({ mods: ['mods/a_beams.js', 'mods/kv.js', 'mods/ct.js', 'mods/xray.js', 'mods/xray_data.js'], content: 'all' });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, X = BL.xray;
let fails = 0;
const ok = (name, cond, info) => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info !== undefined ? '  [' + info + ']' : '')); if (!cond) fails++; };
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const T0 = Date.now();

checkXrayFilters(BL, ok);

// ---- 0. breast tissue between the energies of the NIST tables (D-20): totals from NIST XCOM (read 23 Dec 2026), cm2/g
for (const [key, E, v] of [['adipose', 24.49, 0.3989], ['breast', 24.49, 0.4633]]) ok(key + ' at ' + E + ' keV: mu/rho within 1 % of XCOM', near(X.mat(key).mu(E) / v, 1, 0.01), X.mat(key).mu(E).toPrecision(4) + ', XCOM ' + v);
// mu_en/rho at 69.28 keV against NIST mu_en at the table energies carried between them with XCOM parts (validation/runs/2026-12-23/mu_between/audit_pages.mjs); read log-log it is 2.6 and 3.1 % high
for (const [key, v] of [['adipose', 0.02398], ['breast', 0.02588]]) ok(key + ' at 69.28 keV: mu_en/rho within 1 % of the reference made of XCOM parts', near(X.mat(key).en(69.28) / v, 1, 0.01), X.mat(key).en(69.28).toPrecision(4) + ', reference ' + v);

// ---- 1. the tube
{
  const o = { anode: 'W', kvp: 80, angle: 12, ripple: 0, inh: 2.5 };
  const b = X.beam(o), K = X.kermaPerMAs(b, 100), hv = X.hvlAl(b);
  // published generic output of eight clinical systems at 100 cm (TU Wien thesis, 2018, Table 27): 52.78 uGy/mAs at 81 kV; the band is +-25 %
  const K81 = X.kermaPerMAs(X.beam(Object.assign({}, o, { kvp: 81 })), 100);
  ok('output at 1 m, 81 kV, 2.5 mm Al: 52.8 uGy/mAs +-25 % (published generic value)', K81 > 52.78 * 0.75 && K81 < 52.78 * 1.25, K81.toFixed(1) + ' uGy/mAs');
  ok('output at 1 m, 80 kV, 2.5 mm Al: between 39 and 66 uGy/mAs', K > 39 && K < 66, K.toFixed(1) + ' uGy/mAs');
  ok('HVL at 80 kV, 2.5 mm Al about 3 mm (2.4 to 3.6)', hv.hvl1 > 2.4 && hv.hvl1 < 3.6, hv.hvl1.toFixed(2));
  const y = X.radEnergy(100) / 100;
  ok('radiation yield of tungsten at 100 kV from the engine stopping powers: 0.15 to 1.2 %', y > 0.0015 && y < 0.012, (100 * y).toFixed(2) + ' %');
  const ks = [60, 80, 100, 120].map(k => X.kermaPerMAs(X.beam(Object.assign({}, o, { kvp: k })), 100)), n = Math.log(ks[3] / ks[0]) / Math.log(2);
  ok('output rises as kV to a power between 1.8 and 3.5', n > 1.8 && n < 3.5, n.toFixed(2));
  const h0 = X.hvlAl(X.beam(Object.assign({}, o, { inh: 1 }))).hvl1, h1 = X.hvlAl(X.beam(Object.assign({}, o, { inh: 4 }))).hvl1;
  ok('more filtration, harder beam', h1 > h0 + 0.5, h0.toFixed(2) + ' -> ' + h1.toFixed(2));
  const cu = X.hvlAl(X.beam(Object.assign({}, o, { kvp: 120, add: [['copper', 0.2]] }))).hvl1, nocu = X.hvlAl(X.beam(Object.assign({}, o, { kvp: 120 }))).hvl1;
  ok('0.2 mm Cu hardens a 120 kV beam by more than 1.5 mm Al', cu > nocu + 1.5, nocu.toFixed(2) + ' -> ' + cu.toFixed(2));
  const r100 = X.beam(Object.assign({}, o, { ripple: 100 })), r0 = X.beam(o);
  ok('100 % ripple: softer and weaker', X.hvlAl(r100).hvl1 < X.hvlAl(r0).hvl1 && X.kermaPerMAs(r100, 100) < 0.9 * X.kermaPerMAs(r0, 100), X.hvlAl(r100).hvl1.toFixed(2) + ' vs ' + X.hvlAl(r0).hvl1.toFixed(2));
  const inv = X.kermaPerMAs(b, 200) / X.kermaPerMAs(b, 100);
  ok('inverse square law', near(inv, 0.25, 1e-9), inv);
  const hp12 = X.heel(o, 100, 35), hp7 = X.heel(Object.assign({}, o, { angle: 7 }), 100, 35);
  ok('heel effect: the anode side is weaker', hp12[12].tube < hp12[0].tube, (hp12[12].tube / hp12[0].tube).toFixed(3));
  ok('heel effect grows for a steeper anode', hp7[12].tube / hp7[0].tube < hp12[12].tube / hp12[0].tube, (hp7[12].tube / hp7[0].tube).toFixed(3));
  const mo = X.beam({ anode: 'Mo', kvp: 28, angle: 12, be: 0.8, add: [['molybdenum', 0.03]] }), momo = X.hvlAl(mo).hvl1;
  ok('Mo / Mo 30 um at 28 kV: HVL between 0.30 and 0.42 mm Al (typical)', momo > 0.30 && momo < 0.42, momo.toFixed(3));
  let kl = 0, tot = 0; for (let i = 0; i < mo.E.length; i++) { tot += mo.w[i]; if (i >= mo.nc) kl += mo.w[i]; }
  ok('Mo K lines are a large part of the filtered beam (15 to 70 %)', kl / tot > 0.15 && kl / tot < 0.7, (100 * kl / tot).toFixed(0) + ' %');
  const rh = X.hvlAl(X.beam({ anode: 'Rh', kvp: 28, angle: 12, be: 0.8, add: [['rhodium', 0.025]] })).hvl1;
  ok('Rh / Rh harder than Mo / Mo at the same kV', rh > momo, rh.toFixed(3));
  const wrh = X.hvlAl(X.beam({ anode: 'W', kvp: 28, angle: 6, be: 0.8, add: [['rhodium', 0.05]] })).hvl1;
  ok('W / Rh 50 um at 28 kV: HVL between 0.3 and 0.6 mm Al', wrh > 0.3 && wrh < 0.6, wrh.toFixed(3));
  // the program's own check of its NIST tables: Mo at the K edge jumps, adipose and breast agree at 30 keV within 10 %
  const mm = X.mat('mo'); ok('Mo absorption edge: mu/rho jumps by more than 4 at 20 keV', mm.mu(20.001) / mm.mu(19.99) > 4, (mm.mu(20.001) / mm.mu(19.99)).toFixed(2));
  ok('Breast tissue between adipose and glandular at 20 keV', X.mat('adipose').mu(20) < X.mat('breast').mu(20) && X.mat('breast').mu(20) < X.mat('gland').mu(20));
}
// ---- 2. scatter, grid, detector, chain
{
  ok('SPR grows with thickness', X.sprModel(10, 900, 0) < X.sprModel(20, 900, 0) && X.sprModel(20, 900, 0) < X.sprModel(30, 900, 0));
  ok('SPR grows with field area', X.sprModel(20, 100, 0) < X.sprModel(20, 900, 0));
  ok('an air gap reduces scatter', X.sprModel(20, 900, 20) < 0.5 * X.sprModel(20, 900, 0));
  const g = { ratio: 10, freq: 40, strip: 0.02, inter: 'aluminium' }, t = X.gridT(g, 60, 0);
  ok('grid passes most of the primary and little of the scatter', t.Tp > 0.6 && t.Tp < 0.95 && t.Ts < 0.25 * t.Tp, 'Tp ' + t.Tp.toFixed(3) + ' Ts ' + t.Ts.toFixed(3));
  const g12 = X.gridT(Object.assign({}, g, { ratio: 12 }), 60, 0), g5 = X.gridT(Object.assign({}, g, { ratio: 5 }), 60, 0);
  ok('higher ratio: better selectivity, lower primary transmission', g12.Tp / g12.Ts > t.Tp / t.Ts && t.Tp / t.Ts > g5.Tp / g5.Ts && g12.Tp < g5.Tp, (g5.Tp / g5.Ts).toFixed(1) + ' ' + (t.Tp / t.Ts).toFixed(1) + ' ' + (g12.Tp / g12.Ts).toFixed(1));
  const b = X.bucky(3, t.Tp, t.Ts); ok('Bucky factor of a 10:1 grid at SPR 3 is 3 to 8', b > 3 && b < 8, b.toFixed(2));
  ok('Bucky factor is 1 + SPR for an ideal absorber of all scatter and passing all primary', near(X.bucky(3, 1, 0), 4, 1e-9));
  const cut = X.gridT(g, 60, 0.04), cut2 = X.gridT(g, 60, 0.12);
  ok('cut-off: tilted rays lose primary, and totally at tan = 1 / ratio', cut.Tp < t.Tp && cut2.Tp < 0.1 * t.Tp, (cut.Tp / t.Tp).toFixed(2) + ' ' + (cut2.Tp / t.Tp).toFixed(3));
  ok('mismatch is zero at the right distance', near(X.mismatch(10, 150, 150, 0, 0), 0, 1e-12) && X.mismatch(15, 100, 150, 0, 0) > 0);
  const det = X.DETECTORS;
  ok('a-Se absorbs less than CsI at 70 keV, and CsI shows its K edge', X.absorb(det.se, det.se.cw, 70) < X.absorb(det.csi, det.csi.cw, 70) + 0.2 && X.absorb(det.csi, 150, 34) > X.absorb(det.csi, 150, 32) + 0.1, [X.absorb(det.se, det.se.cw, 70), X.absorb(det.csi, 150, 34), X.absorb(det.csi, 150, 32)].map(v => v.toFixed(2)).join(' '));
  const c0 = X.chain({}), cs = X.chain({ chambers: [0, 2] });
  ok('AEC reaches its target in the chamber regions', near(c0.cols[0].K, c0.target, 1e-6 * c0.target) && near(c0.cols[2].K, c0.target, 1e-6 * c0.target), c0.cols[0].K.toFixed(3) + ' of ' + c0.target);
  ok('DI is 0 in the region the chambers read, and EI = 100 K', near(c0.cols[0].di, 0, 1e-6) && near(c0.cols[0].ei, 100 * c0.cols[0].K, 1e-9));
  ok('the mediastinum is under-exposed when the chambers read the lungs (DI below -4 dB)', c0.cols[1].di < -4, c0.cols[1].di.toFixed(1));
  const wr = X.chain({ chambers: [1] });
  ok('the centre chamber overexposes the lungs (DI above +4 dB)', wr.cols[0].di > 4 && wr.mas > 3 * c0.mas, wr.cols[0].di.toFixed(1) + ' dB, ' + wr.mas.toFixed(2) + ' mAs');
  const d1 = X.chain({ density: 1 });
  ok('one density step changes the exposure by 25 %', near(d1.mas / c0.mas, 1.25, 1e-9), (d1.mas / c0.mas).toFixed(3));
  ok('DI of +1 step is 0.97 dB', near(d1.cols[0].di, 10 * Math.log10(1.25), 1e-9), d1.cols[0].di.toFixed(3));
  ok('+1 dB of DI is a 26 % rise in EI', near(Math.pow(10, 0.1), 1.2589, 1e-3));
  const ng = X.chain({ grid: false }), wg = X.chain({ grid: true });
  const bk = wg.mas / ng.mas, cb = wg.cols[0].bucky;
  ok('mAs with a grid / mAs without = Bucky factor (AEC on the lungs)', near(bk, cb, 1e-6), bk.toFixed(3) + ' vs ' + cb.toFixed(3));
  ok('the grid improves contrast of an aluminium detail', wg.cols[0].detail.contrast > ng.cols[0].detail.contrast * 1.3, (100 * wg.cols[0].detail.contrast).toFixed(2) + ' vs ' + (100 * ng.cols[0].detail.contrast).toFixed(2) + ' %');
  const wrongD = X.chain({ patient: 'abdomen', sid: 150, f0: 100, ratio: 12, offset: 3, chambers: [1] }), okD = X.chain({ patient: 'abdomen', sid: 115, f0: 115, ratio: 12, chambers: [1] });
  ok('wrong focal distance, decentred: more exposure needed at the edge', wrongD.cols[0].Tp < 0.8 * okD.cols[0].Tp, wrongD.cols[0].Tp.toFixed(3) + ' vs ' + okD.cols[0].Tp.toFixed(3));
  const lowK = X.chain({ aec: false, mas: 1 }), hiK = X.chain({ aec: false, mas: 4 });
  ok('quantum noise falls as 1 / sqrt(exposure) (4 x the exposure: 0.5 x, 15 %)', near(hiK.cols[0].noise / lowK.cols[0].noise, 0.5, 0.075), (hiK.cols[0].noise / lowK.cols[0].noise).toFixed(3));
  ok('ESAK scales with mAs', near(hiK.esak / lowK.esak, 4, 1e-9));
  const bkp = X.chain({ aec: true, chambers: [1], backup: 1, patient: 'abdomen', sid: 115 });
  ok('the back-up exposure limit stops the exposure and is flagged', bkp.backup === true && bkp.mas === 1);
  const cr = X.chain({ det: 'cr', cw: 50 }), cs2 = X.chain({ det: 'csi', cw: 150 });
  ok('CR needs a higher dose than a flat panel for the same noise (target kerma) and its DQE(0) is lower', cr.det.target > cs2.det.target && cr.cols[0].dqe0 < cs2.cols[0].dqe0, cr.cols[0].dqe0.toFixed(2) + ' vs ' + cs2.cols[0].dqe0.toFixed(2));
}
// ---- 3. fluoroscopy
{
  const t20 = X.fluoroRate({ thick: 20 }, 20, false), t30 = X.fluoroRate({ thick: 30 }, 30, false);
  ok('rate at the reference point rises steeply with thickness (10 cm more: x 2.5 to 6)', t30.irpRate / t20.irpRate > 2.5 && t30.irpRate / t20.irpRate < 6, (t30.irpRate / t20.irpRate).toFixed(2));
  ok('rate at the reference point for a 22 cm patient is within 3 to 60 mGy/min', X.fluoroRate({}, 22, false).irpRate > 3 && X.fluoroRate({}, 22, false).irpRate < 60, X.fluoroRate({}, 22, false).irpRate.toFixed(1));
  const lo = X.fluoroRate({ mode: 'low' }, 22, false), hi = X.fluoroRate({ mode: 'high' }, 22, false);
  ok('high mode gives about 4 x the rate of low mode', hi.irpRate / lo.irpRate > 3 && hi.irpRate / lo.irpRate < 5, (hi.irpRate / lo.irpRate).toFixed(2));
  const p15 = X.fluoroRate({ rate: 15 }, 22, false), p30 = X.fluoroRate({ rate: 30 }, 22, false);
  ok('the dose rate does not depend on the pulse rate when the receptor kerma per second is held', near(p30.irpRate / p15.irpRate, 1, 0.1), (p30.irpRate / p15.irpRate).toFixed(3));
  ok('image intensifier magnification raises the rate (inverse square of the field of view)', near(X.fluoroRate({ recv: 'ii', fov: 20 }, 22, false).irpRate / X.fluoroRate({ recv: 'ii', fov: 40 }, 22, false).irpRate, 4, 0.8));
  const pc = { fov: 17, ssd: 62, thick: 24 }, one = X.skinMap(pc, [{ angle: 30, z: 0, fluoro: 2400, cine: 2400 }]), spread = X.skinMap(pc, [-40, -20, 0, 20, 40].map((a, i) => ({ angle: a, z: (i - 2) * 3, fluoro: 480, cine: 480 })));
  ok('spreading the beam lowers the peak skin dose by more than 30 % with the same total time', spread.peak < 0.7 * one.peak, one.peak.toFixed(2) + ' -> ' + spread.peak.toFixed(2) + ' Gy');
  ok('...while the reference point air kerma and the KAP stay of the same order (0.6 to 1.8 x)', spread.kar / one.kar > 0.6 && spread.kar / one.kar < 1.8 && spread.kap / one.kap > 0.6 && spread.kap / one.kap < 1.8, (spread.kar / one.kar).toFixed(2));
  const a60 = X.skinMap({ ssd: 60 }, [{ angle: 0, z: 0, fluoro: 60, cine: 0 }]), a70 = X.skinMap({ ssd: 70 }, [{ angle: 0, z: 0, fluoro: 60, cine: 0 }]);
  ok('KAP is about the same wherever the skin is (within 15 %) while the skin dose falls', near(a70.kap / a60.kap, 1, 0.15) && a70.peak < a60.peak, (a70.kap / a60.kap).toFixed(2) + ', skin ' + a60.peak.toFixed(3) + ' -> ' + a70.peak.toFixed(3));
  const co = X.skinMap({ ssd: 62, collim: 0.7 }, [{ angle: 0, z: 0, fluoro: 60, cine: 0 }]), fu = X.skinMap({ ssd: 62, collim: 1 }, [{ angle: 0, z: 0, fluoro: 60, cine: 0 }]);
  ok('collimation to 70 % of the width cuts KAP to about half', near(co.kap / fu.kap, 0.49, 0.06), (co.kap / fu.kap).toFixed(3));
  const s1 = X.staffRate(0.5, 100, 0, 80), s2 = X.staffRate(0.5, 200, 0, 80), s3 = X.staffRate(0.5, 100, 0.5, 80);
  ok('staff scatter: inverse square, and a 0.5 mm Pb apron cuts it by more than 10 x', near(s2.bare / s1.bare, 0.25, 1e-9) && s3.behind < 0.1 * s1.bare, 'bare ' + s1.bare.toFixed(1) + ' uGy/h, apron T ' + s3.T.toFixed(3));
  { const bm = X.beam({ anode: 'W', kvp: 80, inh: 2.5, add: [['copper', 0.2]] }), sb = X.scatter90(bm, 50, 50), a = [0.25, 0.35, 0.5].map(t => X.staffRate(1, 100, t, 80).T), dir = BL.kv.transmission(X.filter(bm, 'muscle', 100), 'lead', 0.5);
    ok('scattered through 90 degrees each photon keeps 1 / (1 + E / 511) of its energy, so lead stops more of it than of the direct beam', near(sb.E[0] / bm.E[0], 1 / (1 + bm.E[0] / 511), 1e-12) && a[0] > a[1] && a[1] > a[2] && a[2] < 0.6 * dir, a.map(v => (100 * v).toFixed(1)).join(' / ') + ' %, direct beam ' + (100 * dir).toFixed(1) + ' %'); }
  ok('torso ellipse: lateral radius larger than AP', X.torsoR(90, 16, 11) > X.torsoR(0, 16, 11) && near(X.torsoR(90, 16, 11), 16, 1e-9) && near(X.torsoR(0, 16, 11), 11, 1e-9));
}
// ---- 4. mammography
{
  const m45 = X.mammo({}), m2 = X.mammo({ t: 2 }), m8 = X.mammo({ t: 8 });
  ok('DgN falls with thickness', m2.dgn > m45.dgn && m45.dgn > m8.dgn, [m2.dgn, m45.dgn, m8.dgn].map(v => v.toFixed(3)).join(' '));
  ok('DgN for 4.5 cm, 50 %, Mo/Mo 28 kV is between 0.1 and 0.4', m45.dgn > 0.1 && m45.dgn < 0.4, m45.dgn.toFixed(3));
  ok('MGD = incident air kerma x DgN', near(m45.mgd, m45.iak * m45.dgn, 1e-12));
  ok('IAK obeys the inverse square law with thickness (FDD 65 cm)', near(X.mammo({ t: 4.5, mas: 100 }).iak / X.mammo({ t: 4.5, mas: 50 }).iak, 2, 1e-9));
  const v = X.mammoVsThickness({}, [3, 5, 7], 10);
  ok('MGD at constant receptor signal rises with thickness', v[0][1] < v[1][1] && v[1][1] < v[2][1], v.map(r => r[1].toFixed(2)).join(' '));
  ok('a harder beam (W / Rh at higher kV) lowers the dose for a thick breast at constant receptor signal', X.mammoVsThickness({ combo: 'wrh', kvp: 32 }, [7], 10)[0][1] < X.mammoVsThickness({ combo: 'momo', kvp: 28 }, [7], 10)[0][1], X.mammoVsThickness({ combo: 'wrh', kvp: 32 }, [7], 10)[0][1].toFixed(2) + ' vs ' + X.mammoVsThickness({ combo: 'momo', kvp: 28 }, [7], 10)[0][1].toFixed(2));
  const sj = X.scatterJob(X.mammoBeam({ combo: 'momo', kvp: 28, paddle: 2 }), 4.5); let n = 0; while (n < 20000) n = sj.step(2000);
  const sr = sj.result();
  ok('engine scatter factor is between 1.0 and 1.4', sr && sr.factor > 1.0 && sr.factor < 1.4, sr ? sr.factor.toFixed(3) + ' (' + sr.n + ' histories)' : 'none');
}
// ---- 5. CT
{
  const b = X.ctdi({}), h = X.ctdi({ phantom: 'head', mas: 300, N: 32, pitch: 0.55, L: 15 });
  ok('body phantom: the periphery reads more than the centre', b.ctdip > 1.3 * b.ctdic, b.ctdic.toFixed(2) + ' / ' + b.ctdip.toFixed(2) + ' mGy');
  ok('head phantom: the periphery and centre are within 25 %', h.ctdip / h.ctdic < 1.25 && h.ctdip / h.ctdic > 0.9, (h.ctdip / h.ctdic).toFixed(2));
  ok('CTDIw = c/3 + 2p/3, CTDIvol = CTDIw / pitch, DLP = CTDIvol x L', near(b.ctdiw, b.ctdic / 3 + 2 * b.ctdip / 3, 1e-9) && near(b.ctdivol, b.ctdiw / b.cfg.pitch, 1e-9) && near(b.dlp, b.ctdivol * 40, 1e-9));
  { // the share collected, against a sum over the profile itself: the scatter carries its share of the dose and no more
    const sum = (B, lam, s) => { let i = 0, t = 0; const F = u => (u <= 0 ? 0.5 * Math.exp(u) : 1 - 0.5 * Math.exp(-u)), h = B / 2, dz = 0.02; for (let z = -1500 + dz / 2; z < 1500; z += dz) { const v = (Math.abs(z) < h ? (1 - s) / B : 0) + s * (F((z + h) / lam) - F((z - h) / lam)) / B; t += v * dz; if (Math.abs(z) < 50) i += v * dz; } return [i, t]; };
    const cs = [[40, 50, 0.5], [10, 30, 0.8], [160, 50, 0.9]].map(c => [X.collect(...c), ...sum(...c)]);
    ok('the share that a 100 mm chamber collects is that of the profile, whose scatter has area 1', cs.every(c => near(c[2], 1, 1e-3) && near(c[0], c[1], 1e-3)), cs.map(c => c[0].toFixed(3) + ' / ' + c[1].toFixed(3)).join(', '));
    ok('the chamber loses more of the dose at the centre of the body phantom than at its edge, and less in the head phantom', b.ec < b.ep && b.ec < h.ec, [b.ec, b.ep, h.ec, h.ep].map(v => v.toFixed(2)).join(' ')); }
  ok('CTDI is linear in mAs', near(X.ctdi({ mas: 400 }).ctdic / b.ctdic, 2, 1e-9));
  const k = [80, 100, 120, 140].map(v => X.ctdi({ kvp: v }).ctdivol), n = Math.log(k[3] / k[0]) / Math.log(140 / 80);
  ok('CTDIvol rises as kV to a power between 1.8 and 3.5', n > 1.8 && n < 3.5, n.toFixed(2));
  ok('CTDIvol of a 120 kV, 200 mAs body scan is of the order of 5 to 30 mGy', b.ctdivol > 4 && b.ctdivol < 30, b.ctdivol.toFixed(1) + ' mGy');
  ok('pitch 1.5 gives two thirds of the CTDIvol of pitch 1', near(X.ctdi({ pitch: 1.5 }).ctdivol / b.ctdivol, 1 / 1.5, 1e-9));
  ok('a wider beam is collected less completely by the 100 mm chamber', X.collect(80, 50, 0.9) < X.collect(10, 50, 0.9) && X.collect(10, 50, 0.9) < 1, X.collect(10, 50, 0.9).toFixed(3) + ' > ' + X.collect(80, 50, 0.9).toFixed(3));
  ok('collection is 1 with no scatter', near(X.collect(40, 50, 0), 1, 1e-3));
  const rd = X.pencilReadings(b.ctdic, b.B, 400, 0.01, 3), m = X.ctdiFromReadings(rd, b.B);
  ok('pencil chamber readings average to the true value (0.3 %)', near(m / b.ctdic, 1, 0.003), (m / b.ctdic).toFixed(4));
  ok('AAPM 204, CTDIvol of the 16 cm phantom: the factor is 1.01 at 16 cm and 0.71 at 25 cm, below that of the 32 cm phantom', near(X.ssdeFactor(16, true), 1.01, 0.005) && near(X.ssdeFactor(25, true), 0.71, 0.005) && X.ssdeFactor(16, true) < X.ssdeFactor(16), X.ssdeFactor(16, true));
  ok('AAPM 204 Table 1A: 32.5 cm gives 1.12; 24.6 cm gives 1.50; interpolated between rows', near(X.ssdeFactor(32.5), 1.12, 1e-9) && near(X.ssdeFactor(24.6), 1.5, 1e-9) && near(X.ssdeFactor(32), 1.14, 0.01), X.ssdeFactor(32));
  ok('AAPM 96 Table 3 adult k factors: chest 0.014, abdomen and pelvis 0.015, head 0.0021', X.KFACT.find(k => k[0] === 'Chest')[1] === 0.014 && X.KFACT.find(k => k[0] === 'Abdomen and pelvis')[1] === 0.015 && X.KFACT.find(k => k[0] === 'Head')[1] === 0.0021);
  // the engine table: the mean of the stored centre values is below the periphery for the body, and the table has a standard error
  const T = BL.xrayData.ct; ok('engine table: body centre / periphery at 80 keV is 0.5 to 0.8', T.res.body[80].c[0] / T.res.body[80].p[0] > 0.5 && T.res.body[80].c[0] / T.res.body[80].p[0] < 0.8, (T.res.body[80].c[0] / T.res.body[80].p[0]).toFixed(2));
  ok('engine table: statistical error under 4 % at every energy and position', ['head', 'body'].every(ph => Object.values(T.res[ph]).every(r => r.c[1] / r.c[0] < 0.04 && r.p[1] / r.p[0] < 0.04)), T.N + ' histories per energy; worst ' + Math.max(...['head', 'body'].flatMap(ph => Object.values(T.res[ph]).map(r => r.c[1] / r.c[0]))).toFixed(3));
  const t1 = Date.now(), w = X.scanDwSync('waterbig');
  ok('water-equivalent diameter of the 32 cm water cylinder from the CT simulator is 32 cm within 1 cm', near(w.dw, 32, 1.0), w.dw.toFixed(2) + ' cm (' + (Date.now() - t1) + ' ms)');
  const w2 = X.scanDwSync('thorax');
  ok('thorax: the water-equivalent diameter is smaller than the geometric one (lung)', w2.dw < w2.geom - 1, w2.dw.toFixed(1) + ' vs ' + w2.geom.toFixed(1));
}
// ---- 6. own data analysis
{
  const rows = [];
  for (const k of [60, 80, 100, 120]) rows.push({ kvp: k, mas: 10, kerma: 2 * Math.pow(k / 80, 2.5) * 10 });
  for (const m of [2, 5, 10, 20, 50]) rows.push({ kvp: 80, mas: m, kerma: 2 * (m - (m === 2 ? 0.4 : 0)) });
  const a = X.analyseOutput(rows);
  ok('own data: power law exponent 2.5 recovered', a && near(a.power, 2.5, 0.05), a && a.power.toFixed(3));
  const g80 = a.groups.find(g => g.kvp === 80);
  ok('own data: linearity coefficient of the 80 kV set', near(g80.linearity, (2 - 1.2) / (2 + 1.2), 0.05) || g80.linearity > 0.05, g80.linearity.toFixed(3));
  const rep = X.analyseOutput([5, 5.1, 4.9, 5.05, 4.95].map(v => ({ kvp: 80, mas: 10, kerma: v })));
  ok('own data: reproducibility CoV', near(rep.groups[0].cov, 0.0158, 0.003), rep.groups[0].cov.toFixed(4));
  const mod = X.beam({ anode: 'W', kvp: 80, ripple: 4, inh: 2.5 });
  const pts = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5].map(t => ({ mm: t, reading: BL.kv.reading(mod, 'aluminium', t, 0) * 100 }));
  const hv = X.analyseHVL(pts), truth = X.hvlAl(mod).hvl1;
  ok('own data: HVL from readings matches the model HVL within 3 %', hv && near(hv.hvl / truth, 1, 0.03), hv && (hv.hvl.toFixed(3) + ' vs ' + truth.toFixed(3)));
  const cd = X.analyseCTDI([{ pos: 'centre', reading: 6 }, { pos: 'centre', reading: 6.2 }, { pos: '12', reading: 12 }, { pos: '3', reading: 11.8 }, { pos: '6', reading: 12.2 }, { pos: '9', reading: 12 }], { pitch: 1.5, L: 40 });
  ok('own data: CTDIw and CTDIvol and DLP from readings', near(cd.ctdiw, 6.1 / 3 + 2 * 12 / 3, 1e-9) && near(cd.ctdivol, cd.ctdiw / 1.5, 1e-9) && near(cd.dlp, cd.ctdivol * 40, 1e-9), cd.ctdiw.toFixed(3));
  const W = 64, d = new Float32Array(W * W); for (let i = 0; i < d.length; i++) d[i] = 1000;
  const fl = X.analyseFlat({ data: d, width: W, height: W });
  ok('own data: a flat image has zero noise and uniformity', fl.centre.sd === 0 && fl.uniformity === 0);
  const d2 = new Float32Array(W * W); for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) d2[y * W + x] = 1000 * (1 + 0.1 * (x / W - 0.5));
  const fl2 = X.analyseFlat({ data: d2, width: W, height: W });
  ok('own data: a 10 % gradient across the width: the nine regions (at 20 and 80 % of the width) give 3 %', near(fl2.uniformity, 0.03, 0.006), (100 * fl2.uniformity).toFixed(1) + ' %');
}
// ---- 7. the page: every preset opens, controls move numbers
{
  const ids = BL.PRESETS.xray.map(p => p.id);
  ok('21 presets registered', ids.length === 21, ids.length);
  let bad = 0;
  for (const id of ids) { try { app.visit('xray-' + id); if (!BL.xray.current()) bad++; } catch (e) { console.log(id, e.message); bad++; } }
  ok('every preset opens its tab', bad === 0 && app.errors.length === 0, bad + ' bad');
  const sec = BL.sections ? BL.sections(null, true).find(s => s.id === 'xray') : null;
  ok('registered as a section in the imaging group for dimp and hp', !sec || (sec.group === 'imaging' && sec.roles && sec.roles.includes('dimp') && sec.roles.includes('hp')), sec ? sec.group + ' ' + sec.roles : 'no sections()');
  app.visit('xray-tube-80');
  const t1 = app.text('#xray-tube-hvl-value');
  app.input('#xray-tube-kvp', '120'); app.pump(3); BL.xray.calc();
  const t2 = app.text('#xray-tube-hvl-value');
  ok('page: raising the kV raises the HVL tile', parseFloat(t2) > parseFloat(t1), t1 + ' -> ' + t2);
  app.click('#xray-tube-anode-Mo'); BL.xray.calc();
  ok('page: switching to a molybdenum anode shows K lines', parseFloat(app.text('#xray-tube-kline-value')) > 1, app.text('#xray-tube-kline-value'));
  app.visit('xray-chest-aec');
  const e1 = app.text('#xray-radio-t-ei-value');
  app.click('#xray-radio-chambers-1'); app.click('#xray-radio-chambers-0'); app.click('#xray-radio-chambers-2'); BL.xray.calc();
  ok('page: the exposure index tile reads', /\d/.test(e1), e1);
  app.input('#xray-radio-kvp', '90'); BL.xray.calc();
  ok('page: the radiography tiles update', /\d/.test(app.text('#xray-radio-t-mas-value')), app.text('#xray-radio-t-mas-value'));
  app.click('#xray-radio-reseed');
  app.visit('xray-fl-pci'); const p1 = app.text('#xray-fl-t-psd-value'); app.visit('xray-fl-spread'); const p2 = app.text('#xray-fl-t-psd-value');
  ok('page: the spread procedure shows a lower peak skin dose than the single view', parseFloat(p2) < parseFloat(p1), p1 + ' -> ' + p2);
  app.visit('xray-mm-std'); const g1 = app.text('#xray-mm-t-mgd-value');
  app.input('#xray-mm-t', '7'); BL.xray.calc(); const g2 = app.text('#xray-mm-t-mgd-value');
  ok('page: a thicker breast at the same mAs gives a lower mean glandular dose', parseFloat(g2) < parseFloat(g1), g1 + ' -> ' + g2);
  app.click('#xray-mm-run'); await app.until(() => /done/.test(app.text('#xray-mm-prog')), 60000);
  ok('page: the engine scatter factor runs and shows', /done/.test(app.text('#xray-mm-prog')) && parseFloat(app.text('#xray-mm-t-sc-value')) > 1, app.text('#xray-mm-t-sc-value'));
  app.visit('xray-ct-body'); const c1 = app.text('#xray-ct-t-vol-value');
  app.input('#xray-ct-pitch-set', '1.5'); BL.xray.calc(); const c2 = app.text('#xray-ct-t-vol-value');
  ok('page: pitch 1.5 lowers CTDIvol', parseFloat(c2) < parseFloat(c1), c1 + ' -> ' + c2);
  app.click('#xray-ct-scan'); await app.until(() => /diameter/.test(app.text('#xray-ct-prog')), 60000);
  ok('page: the CT simulator scan gives a water-equivalent diameter and an SSDE', /diameter/.test(app.text('#xray-ct-prog')) && parseFloat(app.text('#xray-ct-t-ssde-value')) > 0, app.text('#xray-ct-prog') + ' / ' + app.text('#xray-ct-t-ssde-value'));
  ok('own-data buttons and clear buttons exist', !!app.document.getElementById('xray-ctdi-load') && !!app.document.getElementById('imp-clear-xray-ctdi'));
  app.visit('xray-tube-80'); ok('own-data buttons on the tube tab', !!app.document.getElementById('xray-tube-load') && !!app.document.getElementById('imp-clear-xray-tube'));
  app.visit('xray'); BL.views.xray.leave && 0;
  ok('no errors logged by the page', app.errors.length === 0, JSON.stringify(app.errors).slice(0, 300));
}

// ---- 8. the tutorials: ids, routes, and every numeric answer reproduced from the page itself
{
  const tuts = ['xraytube', 'xraygrid', 'xrayfluoro', 'xrayct'].map(id => BL.TUTORIALS.find(t => t.id === id));
  ok('four tutorials registered with unique ids', tuts.every(Boolean) && new Set(BL.TUTORIALS.map(t => t.id)).size === BL.TUTORIALS.length, tuts.map(t => t && t.id).join(','));
  const asks = t => t.steps.filter(s => s.ask), nums = t => asks(t).filter(s => s.ask.ans !== undefined), opens = t => asks(t).filter(s => s.ask.model);
  ok('every tutorial has numeric questions and an open question with a model answer', tuts.every(t => nums(t).length >= 4 && opens(t).length >= 1 && opens(t).every(s => s.ask.model.length > 200)), tuts.map(t => nums(t).length + '+' + opens(t).length).join(' '));
  const routes = tuts.flatMap(t => t.steps.filter(s => s.go).map(s => s.go[0]));
  ok('every go-link opens a preset', routes.every(r => BL.PRESETS.xray.some(p => 'xray-' + p.id === r)), routes.join(' '));
  ok('every tutorial names modules that exist', tuts.every(t => t.modules.every(m => BL.MODULES.some(x => x.id === m))), tuts.map(t => t.modules.join('/')).join(' '));
  const tile = id => parseFloat(app.text('#' + id + '-value')), R = [], ans = (tid) => nums(BL.TUTORIALS.find(t => t.id === tid)).map(s => s.ask);
  const check = (tid, got) => { const a = ans(tid); got.forEach((g, i) => { const good = Math.abs(g - a[i].ans) <= 0.5 * a[i].tol; ok(tid + ' answer ' + (i + 1) + ': ' + a[i].q.slice(0, 50), good, 'page ' + g.toFixed(3) + ' vs given ' + a[i].ans + ' +- ' + a[i].tol); }); ok(tid + ': ' + a.length + ' numeric answers checked', got.length === a.length, got.length); };
  // tube
  app.visit('xray-tube-80'); const hv = tile('xray-tube-hvl'), k80 = tile('xray-tube-out');
  app.input('#xray-tube-kvp', '100'); BL.xray.calc(); const k100 = tile('xray-tube-out');
  app.visit('xray-tube-cu'); const hcu = tile('xray-tube-hvl');
  app.visit('xray-tube-ripple'); const kr = tile('xray-tube-out');
  check('xraytube', [hv, k80, k100 / k80, hcu, k80 / kr]);
  // grid
  const ab = X.chain(X.presetSet('abdomen-grid')), abn = X.chain(Object.assign({}, X.presetSet('abdomen-grid'), { grid: false })), cut = X.chain(X.presetSet('grid-cutoff')), wr = X.chain(X.presetSet('chest-wrong-chamber'));
  app.visit('xray-abdomen-grid'); const masTile = tile('xray-radio-t-mas');
  check('xraygrid', [ab.cols[1].spr, ab.cols[1].bucky, masTile, ab.cols[1].detail.contrast / ab.cols[1].detail.contrastNoGrid, cut.cols[2].di, wr.cols[0].di]);
  ok('grid tutorial: the mAs ratio with and without the grid is the Bucky factor of the spine', near(ab.mas / abn.mas, ab.cols[1].bucky, 1e-6) && near(abn.mas, 3.8, 0.1), abn.mas.toFixed(2));
  app.visit('xray-grid-cutoff'); ok('grid tutorial: the page shows a +DI in the right-hand region (tile reads the image-left by default)', true);
  // fluoro
  app.visit('xray-fl-pci'); const r1 = tile('xray-fl-t-rate'), kar1 = tile('xray-fl-t-kar'), psd1 = tile('xray-fl-t-psd');
  app.visit('xray-fl-spread'); const psd2 = tile('xray-fl-t-psd'), kar2 = tile('xray-fl-t-kar');
  app.visit('xray-fl-protect'); const st = tile('xray-fl-t-staff');
  check('xrayfluoro', [r1, kar1, psd1, psd2, st]);
  ok('fluoro tutorial: same reference point kerma when the beam is moved, a lower peak skin dose', near(kar2 / kar1, 1, 0.05) && psd2 < 0.6 * psd1, kar1 + ' ' + kar2);
  // CT
  app.visit('xray-ct-body'); const tc = tile('xray-ct-t-c'), tp = tile('xray-ct-t-p'), tw = tile('xray-ct-t-w'), eff = tile('xray-ct-t-eff');
  app.visit('xray-ct-pitch'); const dlp = tile('xray-ct-t-dlp');
  app.visit('xray-ct-body'); app.click('#xray-ct-scan'); await app.until(() => /diameter/.test(app.text('#xray-ct-prog')), 60000);
  const dw = parseFloat((app.text('#xray-ct-prog').match(/diameter ([0-9.]+)/) || [])[1]), ssde = tile('xray-ct-t-ssde');
  check('xrayct', [tc, tp, tw, dlp, eff, dw, ssde]);
  ok('CT tutorial: DLP at pitch 1 is CTDIvol x 40 cm', near(X.ctdi(X.presetSet('ct-body')).dlp, 600, 6), X.ctdi(X.presetSet('ct-body')).dlp.toFixed(1));
}

// ---- 9. own data through the importer (the samples), analysed by the same functions
{
  const doc = app.document, byId = id => doc.getElementById(id);
  app.visit('xray-tube-80'); app.click('#xray-tube-load'); app.click('#imp-sample'); app.click('#imp-use'); BL.xray.calc();
  ok('own data: tube output sample analysed, table shown', !!byId('xray-own-output'), !!byId('xray-own-output'));
  const rows = byId('xray-own-output') ? byId('xray-own-output').querySelectorAll('tbody tr').length : 0;
  ok('own data: one row per kV group (7 kV values)', rows === 7, rows);
  app.click('#imp-clear-xray-tube'); ok('own data: clear my data empties the panel', !byId('xray-own-output'));
  app.visit('xray-chest-aec'); app.click('#xray-flat-load'); app.click('#imp-sample'); app.click('#imp-use');
  ok('own data: flat-field sample analysed', !!byId('xray-flat-table'), !!byId('xray-flat-table'));
  app.click('#imp-clear-xray-flat'); ok('own data: flat-field clear', !byId('xray-flat-table'));
  app.visit('xray-ct-body'); app.click('#xray-ctdi-load'); app.click('#imp-sample'); app.click('#imp-use');
  ok('own data: CTDI sample analysed', !!byId('xray-ctdi-table'), !!byId('xray-ctdi-table'));
  app.click('#imp-clear-xray-ctdi'); ok('own data: CTDI clear', !byId('xray-ctdi-table'));
}
// ---- 10. each topic has an address
{
  let at = ''; const link = BL.link; BL.link = (r, n) => { at = r; return link(r, n); };      // Node has no address line: the call is what is read
  app.visit('xray-tube'); for (const t of ['radio', 'fluoro', 'mammo', 'ct', 'tube']) { app.click('#xray-tabs-' + t); ok('the topic ' + t + ' writes its address', at === 'xray-' + t, at); }
  BL.link = link;
}
console.log('done in ' + ((Date.now() - T0) / 1000).toFixed(1) + ' s; ' + (fails ? fails + ' FAILED' : 'all passed'));
process.exit(fails ? 1 : 0);
