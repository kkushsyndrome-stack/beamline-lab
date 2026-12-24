// Wave 1, clinical physics (owner C): regression checks for the four fixes of reviews/full_review/R1_clinical_physics.md
// (D2 leakage tenth-value layers, D5 weekly design limits, D3 monitor units at fixed SSD, D4 and D6 the Pd-103 seed data and the
// line and point forms, I5 the unit of the seed air-kerma rate constants). Every check below fails on the code before the fix.
//   node tools/t_w1_clinical.mjs   (a few seconds)
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/a_beams.js', 'mods/a_machines.js', 'mods/mucalc.js', 'mods/shielding.js', 'mods/brachy.js', 'mods/brachy_data.js'],
  content: ['content/00_refs.js', 'content/c_protection_a.js', 'content/c_protection_b.js'], quiet: true });
const mine = app.errors.filter(e => /mucalc|shielding|brachy|a_beams|c_protection/.test(e.file));
if (mine.length) { console.log(mine.map(e => e.file + ': ' + e.error)); process.exit(1); }
const BL = app.BL;
let bad = 0, n = 0;
const ok = (c, msg, extra) => { n++; if (!c) bad++; console.log((c ? 'ok   ' : 'FAIL ') + msg + (extra !== undefined ? '  [' + extra + ']' : '')); };
const near = (a, b, rel) => Math.abs(a - b) <= rel * Math.abs(b);

// ---------------------------------------------------------------------------------------------------------------------------
// 1. Leakage tenth-value layers follow the concrete data set (R1 D2)
{
  const S = BL.shielding, T = S.tables;
  const want = { '4': [33, 28], '6': [34, 29], '10': [35, 31], '15': [36, 33], '18': [36, 34], '20': [36, 34] };   // Biggs 2014, "Data from NCRP #151"
  const got = Object.keys(want).map(e => [e, T.leak('concrete', e, 'ncrp')]);
  ok(got.every(([e, t]) => t && t.t1 === want[e][0] && t.te === want[e][1] && /NCRP 151/.test(t.src) && /Biggs 2014/.test(t.src)),
    'NCRP set: leakage pairs 4 to 20 MV equal the NCRP 151 pairs as typed here from Biggs 2014 (this locks the transcription; it cannot show a wrong one)', got.map(([e, t]) => e + ' MV ' + (t ? t.t1 + '/' + t.te : 'none')).join(', '));
  // a check that does not restate the table: the equilibrium layer is below the first at every energy, and both rise with energy
  const ord = ['4', '6', '10', '15', '18', '20'].map(e => T.leak('concrete', e, 'ncrp'));
  ok(ord.every(t => t && t.te < t.t1) && ord.every((t, k) => k === 0 || (t.t1 >= ord[k - 1].t1 && t.te >= ord[k - 1].te)) && ord[5].t1 > ord[0].t1 && ord[5].te > ord[0].te,
    'NCRP leakage pairs: the equilibrium layer is below the first at every energy and both rise with energy from 4 to 20 MV', ord.map(t => t ? t.t1 + '/' + t.te : 'none').join(' '));
  const i6 = T.leak('concrete', '6', 'iaea'), i10 = T.leak('concrete', '10', 'iaea');
  ok(i6 && i6.t1 === 27.9 && i6.te === 27.9 && i10 && i10.t1 === 30.5 && /No\. 47 \(2006\), Table 4/.test(i6.src), 'single-value set keeps 27.9 and 30.5 cm under their true source (SRS-47, Table 4)');
  const c60 = T.leak('concrete', 'co60', 'ncrp'), m24 = T.leak('concrete', '24', 'ncrp');
  ok(c60.t1 === 21.8 && /No\. 47/.test(c60.src) && /no Co-60 row/.test(c60.src) && m24.t1 === 37 && m24.te === 35 && /25 MV row/.test(m24.src), 'NCRP set, Co-60 and 24 MV: the source says that the value is that of SRS-47, or of the 25 MV row');
  // the lesson's worked secondary wall: P = 0.02 mSv/wk, d_L = 6 m, W_L = 450 Gy/wk, T = 0.2
  const B = S.leakageB(0.02, 6, 450, 0.2, 1e-3), nT = S.ntvl(B), tN = S.thickness(nT, 34, 29), tI = S.thickness(nT, 27.9, 27.9);
  ok(near(B, 8.0e-3, 1e-9) && Math.abs(tN - 65.8) < 0.05 && Math.abs(tI - 58.5) < 0.05, 'worked wall: 65.8 cm with the NCRP pair against 58.5 cm with 27.9 cm', 'n = ' + nT.toFixed(3) + ', ' + tN.toFixed(2) + ' cm vs ' + tI.toFixed(2) + ' cm');
  const short = Math.pow(10, nT - (1 + (tI - 34) / 29));
  ok(Math.abs(short - 1.79) < 0.01, '58.5 cm judged by the NCRP values transmits 1.8 times the design goal', short.toFixed(3));
  const mod = BL.MODULES.find(m => m.id === 'linacshielding'), les = mod ? mod.lesson.map(s => s[1]).join(' ') : '';
  ok(/65\.8 cm/.test(les) && /34 \+ 1\.097 × 29/.test(les) && !/585 mm/.test(les) && /Biggs 2014/.test(les), 'the lesson works the wall with the NCRP pair (65.8 cm) and names the source of the pair');
  // the page: the data-set switch changes the leakage layers in the design report and on the plan page
  app.visit('shielding-example'); app.pump(2);
  app.input('#shield-set', 'iaea'); app.pump(2); const repI = S.report();
  app.input('#shield-set', 'ncrp'); app.pump(2); const repN = S.report(), tvN = app.text('#shield-leaktvl');
  const lsrc = T.leak('concrete', '6', 'ncrp').src;
  ok(/Martin 2008, page 74/.test(lsrc) && /2350 kg\/m³/.test(lsrc), 'NCRP leakage source: names Martin 2008, page 74, which prints the concrete density (2.35 g/cm3)', lsrc.slice(0, 120));
  ok(/Leakage: 27\.9 cm/.test(repI) && /Leakage: first 34 cm, equilibrium 29 cm\. Source: NCRP 151/.test(repN), 'report: leakage 27.9 cm under the single-value set, 34 and 29 cm under the NCRP set');
  ok(/first 34 cm, equilibrium 29 cm/.test(tvN), 'plan page shows the NCRP leakage pair', tvN.slice(0, 70));
  const thick = rep => { const m = rep.match(/BARRIER: North wall[\s\S]*?Leakage: B = [^,]*, n = [^,]*, thickness ([\d.]+) cm/); return m ? parseFloat(m[1]) : NaN; };
  ok(thick(repN) > thick(repI) + 3, 'the north-wall leakage thickness of the example rises under the NCRP set', thick(repI) + ' cm -> ' + thick(repN) + ' cm');
  app.input('#shield-energy', 'co60'); app.pump(2);
  ok(/NCRP 151 has no Co-60 row/.test(app.text('#shield-leaktvl')), 'Co-60 under the NCRP set: the page says that NCRP 151 has no row for it');
  app.input('#shield-energy', '6'); app.input('#shield-set', 'iaea'); app.pump(2);
}

// ---------------------------------------------------------------------------------------------------------------------------
// 2. Weekly design limits: both published sets, each with its source, and the regulator sentence (R1 D5)
{
  const G = BL.shielding.DESIGN_GOALS;
  ok(G && G.ncrp.controlled === 0.1 && G.ncrp.uncontrolled === 0.02 && G.iaea.occupational === 0.2 && G.iaea.public === 0.01, 'design values: NCRP 151 0.1 and 0.02 mSv/week; IAEA handbook 0.2 and 0.01 mSv/week');
  app.visit('shielding-example'); app.pump(2);
  const t = app.text('#shield-goals');
  ok(/NCRP Report 151/.test(t) && /0\.1 mSv\/week for controlled/.test(t) && /0\.02 mSv\/week for uncontrolled/.test(t) && /Vu 2007/.test(t), 'callout shows the NCRP 151 values the lessons teach, with their source');
  ok(/16\.17\.1/.test(t) && /0\.2 mSv\/week for an occupational/.test(t) && /0\.01 mSv\/week for a member of the public/.test(t) && /p\. 598/.test(t), 'callout keeps the handbook values, now with section and page');
  ok(/set by your regulator/.test(t) && /ARPANSA/.test(t), 'callout keeps: the regulator sets the limit that applies');
  const les = BL.MODULES.find(m => m.id === 'linacshielding').lesson[0][1];
  ok(/0\.1 mSv per week/.test(les) && /0\.2 mSv per week for an occupational worker/.test(les), 'the lesson names both sets and why they differ');
}

// ---------------------------------------------------------------------------------------------------------------------------
// 3. Monitor units at fixed SSD: Sp for the field at the normalisation depth (R1 D3); the review's cases at 0.05 %
{
  const C = BL.mucalc;
  let worst = 0; const rows = [];
  for (const [id, fs, d, ssd] of [['x6', 10, 10, 100], ['x6', 10, 25, 100], ['x6', 5, 20, 100], ['x6', 10, 10, 120], ['x10', 20, 15, 100], ['x18', 6, 8, 110], ['co60', 10, 5, 80]]) {
    const m = BL.beams.get(id), r = C.muSSD({ model: id, d: d, fx: fs, fy: fs, ssd: ssd, D: 100, exact: true }), iso = fs * m.sad / ssd;
    const e = 100 * (r.mu / (100 / m.dose(0, 0, d, { fx: iso, fy: iso, ssd: ssd })) - 1); worst = Math.max(worst, Math.abs(e)); rows.push(id + ' ' + fs + '/' + d + '/' + ssd + ' ' + e.toFixed(3) + '%');
  }
  ok(worst < 0.05, 'fixed-SSD hand calculation within 0.05% of the beam model\'s own dose (the review\'s cases; 0.13 to 0.31% before)', rows.join(', '));
  const f = C.muSSD({ model: 'x6', d: 10, fx: 10, fy: 10, ssd: 100, D: 100, exact: true }).factors.find(x => x.sym === 'Sp');
  ok(/^field at the normalisation depth d0 = [\d.]+ cm, [\d.]+ cm/.test(f.how) && /not the field at the depth of the point/.test(f.how), 'factor table: Sp is described as the field at the normalisation depth', f.how.slice(0, 90));
  app.visit('mu-ssd'); app.pump(2); app.click('#mu-tech-SSD'); app.pump(2);
  const txt = app.text('#view');
  ok(/Sp the field at the normalisation depth d0/.test(txt) && !/Sp and PDD use the field at depth/.test(txt), 'calculator page: the PDD uses the surface field and Sp the field at d0');
}

// ---------------------------------------------------------------------------------------------------------------------------
// 4. Brachytherapy: Pd-103 consensus data, the line and point forms kept apart, the unit of the seed constants (R1 D4, D6, I5)
{
  const X = BL.brachy, GL = X.GL;
  const p = X.model('pd103', { gsrc: 'pub', useF: true });
  const g3L = [[0.1, 0.911], [0.5, 1.30], [2, 0.555], [5, 0.0887], [10, 0.00615]], g3P = [[0.1, 0.494], [0.5, 1.248], [2, 0.561], [5, 0.0900], [10, 0.00624]], phi = [[0.25, 1.130], [1, 0.855], [5, 0.897], [7.5, 0.918]];
  ok(g3L.every(q => near(p.g(q[0]), q[1], 1e-9)) && g3P.every(q => near(p.gP(q[0]), q[1], 1e-9)) && phi.every(q => near(p.phiPoint(q[0]), q[1], 1e-9)) && p.L === 0.423,
    'Pd-103 model holds TG-43U1 Table III (g_L, L = 4.23 mm; g_P) and Table X (phi_an) as typed here (this locks the transcription and cannot show a wrong one; the g_P against g_L check below does not restate the table)');
  // transcription check: both published columns describe the same transverse-axis dose, g_P = g_L [G_L(r)/G_L(1)] r²
  const nodes = [0.1, 0.15, 0.25, 0.3, 0.4, 0.5, 0.75, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 7, 10];
  let w = 0; for (const r of nodes) w = Math.max(w, Math.abs(p.g(r) * GL(r, 90, 0.423) / GL(1, 90, 0.423) * r * r / p.gP(r) - 1));
  ok(w < 0.005, 'Pd-103: published g_P equals g_L times the geometry ratio at every node (transcription check)', (100 * w).toFixed(2) + '% worst');
  const i = X.model('i125', { gsrc: 'pub', useF: true }); let wi = 0;
  for (const r of [0.15, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 5, 6, 7, 8, 9, 10]) wi = Math.max(wi, Math.abs(i.g(r) * GL(r, 90, 0.3) / GL(1, 90, 0.3) * r * r / i.gP(r) - 1));
  ok(wi < 0.006, 'I-125: published g_P equals g_L times the geometry ratio at the nodes from 0.15 cm (transcription check)', (100 * wi).toFixed(2) + '% worst');
  // the point form uses g_P (TG-43U1 Eq. 10), not g_L
  const SK = 1, r25 = 0.25, rp = i.ratePoint(SK, r25), eq10 = SK * 0.965 / (r25 * r25) * 0.982 * i.phiPoint(r25), mixed = SK * 0.965 / (r25 * r25) * 1.082 * i.phiPoint(r25);
  ok(near(rp, eq10, 1e-9) && mixed / rp > 1.09, 'I-125 point form at 0.25 cm uses g_P = 0.982, not g_L = 1.082 (the mixed form is 10% high)', (100 * (mixed / rp - 1)).toFixed(1) + '%');
  // with a g derived by the geometry ratio, the point form differs from the line form on the transverse axis by phi_an alone
  const ir = X.model('ir192', { gsrc: 'pub', useF: true });
  ok([0.5, 1, 2, 5].every(r => near(ir.ratePoint(1e4, r) / ir.rate(1e4, r, 90), ir.phiPoint(r), 1e-9)), 'Ir-192: point form / line form on the transverse axis = phi_an (no geometry left over)');
  // the engine's curves are point-source functions: as g_P they are used as they are, and the line form is derived from them
  const mc = BL.brachyData.gMC.co60, c = X.model('co60', { gsrc: 'mc', useF: false });
  ok([2, 5, 10].every(r => near(c.gP(r), mc.g[mc.r.indexOf(r)], 1e-9)) && near(c.g(0.5) * GL(0.5, 90, c.L) / GL(1, 90, c.L) * 0.25, c.gP(0.5), 1e-9), 'engine curves are used as g_P with 1/r², and as g_L only after the geometry ratio');
  // the implant sum uses the consensus point form for Pd-103
  const imp = X.ldrImplant({ nuc: 'pd103', dia: 3, sp: 1, sk: 1, D: 12500 }), q = [0, 0, 1.5], Thr = X.SRC.pd103.T * 24;
  let man = 0; for (const s of imp.seeds) { const r = Math.max(0.2, Math.hypot(q[0] - s[0], q[1] - s[1], q[2] - s[2])); man += 0.686 / (r * r) * p.gP(r) * p.phiPoint(r); }
  man *= Thr / Math.LN2;
  ok(near(imp.Dpoint(q, 1), man, 1e-9), 'Pd-103 implant: the seed sum is S_K Λ (r0/r)² g_P(r) phi_an(r) with the consensus tables', imp.skNeeded.toFixed(3) + ' U per seed');
  // I5: per MBq by arithmetic (TG-43U1 Appendix E: 1.270 and 1.293 µGy m² h⁻¹ per mCi; 1 mCi = 37 MBq)
  const S = X.SRC;
  ok(near(1.270 / 37, S.i125.gamma, 0.04) && near(1.293 / 37, S.pd103.gamma, 0.04) && near(S.ir192.sk / 370000, S.ir192.gamma, 0.02), 'seed constants are per MBq: Appendix E gives 0.0343 and 0.0349 per MBq; the Ir-192 pair gives 0.108 per MBq',
    (1.270 / 37).toFixed(4) + ' ' + (1.293 / 37).toFixed(4) + ' ' + (S.ir192.sk / 370000).toFixed(4));
  app.visit('brachy-sources'); app.pump(2);
  const st = app.text('#view');
  ok(!/should be checked against TG-43U1 Table XIII/.test(st) && /per MBq is the unit that fits, by arithmetic/.test(st), 'sources page: the hedge on the unit is replaced by the arithmetic');
  app.visit('brachy-seeds'); app.pump(2);
  ok(/g<sub>P<\/sub>|g_P|gP/.test(app.text('#view')) || /point-source radial dose function/.test(app.text('#view')), 'implant page says it uses the point-source radial dose function');
  // the implant limits say what the code does (W1R-06) and the Table X italics (W1R-15)
  const vw = app.text('#view');
  ok(!/radial dose function is computed by this program/.test(vw) && !/the engine has no Rayleigh scattering\)/.test(vw) && /radial dose function and anisotropy are the TG-43U1 consensus values/.test(vw), 'implant limits: the radial dose function and anisotropy are consensus values, not computed by this program');
  ok(/italic/.test(vw) && /0\.25 and 0\.5 cm/.test(vw) && /candidate/.test(vw), 'implant page says the Pd-103 phi_an at 0.25 and 0.5 cm are italic (candidate-dataset) values in Table X');
}

console.log(bad ? 'FAILED: ' + bad + ' of ' + n + ' check(s)' : 'all ' + n + ' checks passed');
process.exit(bad ? 1 : 0);
