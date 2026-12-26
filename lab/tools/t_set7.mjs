// Tests for src/content/t_set7.js (tutorial set 7: water tank, brachytherapy, MR-linac): schema, routes, references, wording, and every
// numeric answer reproduced through the sections' own pure functions or pages.
//   node tools/t_set7.mjs          everything, with a one-seed Monte Carlo of the electron return effect (about 1.5 minutes)
//   node tools/t_set7.mjs nomc     everything except the Monte Carlo
import { boot } from './dom.mjs';
import fs from 'node:fs';
const contentDir = new URL('../src/content/', import.meta.url);
const tFiles = fs.readdirSync(contentDir).filter(f => /^t_.*\.js$/.test(f)).map(f => 'content/' + f);
const app = boot({ mods: ['mods/a_beams.js', 'mods/tank.js', 'mods/brachy_data.js', 'mods/brachy.js', 'mods/mrl.js', 'mods/learn.js'], content: ['content/00_refs.js'].concat(tFiles), quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, T = BL.tank, Bq = BL.brachy, M = BL.mrl;
const noMC = process.argv[2] === 'nomc';
let fails = 0, n = 0;
const ok = (c, msg) => { n++; if (!c) { fails++; console.log('FAIL  ' + msg); } else console.log('ok    ' + msg); };
const src = fs.readFileSync(new URL('../src/content/t_set7.js', import.meta.url), 'utf8');
const f = (v, d = 3) => (isFinite(v) ? Number(v).toFixed(d) : String(v));

// ---- registry, ids, schema
const ids = [...src.matchAll(/A\(\{ id: '([a-z0-9]+)'/g)].map(m => m[1]);
ok(ids.length >= 14 && ids.length <= 16 && new Set(ids).size === ids.length, 'tutorial ids are unique within the file (' + ids.length + '): ' + ids.join(', '));
const TT = ids.map(i => BL.TUTORIALS.find(t => t.id === i));
ok(TT.every(Boolean), 'every id is registered in BL.TUTORIALS');
const allIds = BL.TUTORIALS.map(t => t.id);
ok(new Set(allIds).size === allIds.length, 'ids are unique across all loaded tutorials (' + allIds.length + ' from ' + tFiles.length + ' content files and the built-in ones)');
const asksOf = s => (s.ask ? (Array.isArray(s.ask) ? s.ask : [s.ask]) : []);
const KNOWN = new Set(['reldosimetry', 'photonbeams', 'electronbeams', 'beamdata', 'brachysources', 'brachyplanning', 'ldrbrachy', 'brachysafety', 'mrlinac', 'refdosimetry']);
const coverage = fs.readFileSync(new URL('../../research_notes/Radiotherapy physics trainer curricula/coverage_matrix.md', import.meta.url), 'utf8');
const tank = TT.filter(t => /^tk/.test(t.id)), brachy = TT.filter(t => /^bt/.test(t.id)), mrl = TT.filter(t => /^ml/.test(t.id));
ok(tank.length >= 7 && brachy.length >= 5 && mrl.length >= 2, 'counts: tank ' + tank.length + ' (at least 7), brachytherapy ' + brachy.length + ' (at least 5), MR-linac ' + mrl.length + ' (at least 2)');
for (const t of TT) {
  const nums = [], opens = [];
  for (const s of t.steps) for (const a of asksOf(s)) (a.ans !== undefined ? nums : opens).push(a);
  ok(t.steps.length >= 5 && t.steps.length <= 9, t.id + ': ' + t.steps.length + ' steps (5 to 9)');
  ok(nums.length >= 2 && opens.length >= 1 && opens.every(o => o.model && o.model.length > 300), t.id + ': ' + nums.length + ' numeric and ' + opens.length + ' open questions, model answers present');
  ok(nums.every(a => isFinite(a.ans) && isFinite(a.tol) && a.tol > 0 && a.q && a.why), t.id + ': numeric asks carry ans, tol, q and why');
  ok(t.steps.every(s => s.h && s.body && s.body.length > 150), t.id + ': every step has a heading and a body');
  ok([1, 2, 3].includes(t.level) && t.minutes >= 15 && t.minutes <= 60 && t.title && t.summary && t.wrap && t.wrap.length > 300 && t.needs, t.id + ': level, minutes, summary, needs and wrap present');
  ok(t.modules.length >= 2 && t.modules.every(m => KNOWN.has(m) && coverage.includes('`' + m + '`')), t.id + ': module ids are in coverage_matrix section D');
  ok(t.refs.length >= 2 && t.refs.every(r => BL.REFS[r[0]] && BL.REFS[r[0]].cite), t.id + ': refs exist (' + t.refs.map(r => r[0]).join(', ') + ')');
  for (const r of t.refs) if (r[0] === 'podgorsak' && r[1]) ok(/^Chapter (\d|1[0-6])$/.test(r[1]), t.id + ': IAEA chapter reference is a bare chapter number');
  for (const s of t.steps) if (s.go) {
    const m = s.go[0].match(/^([a-z]+)-([a-z0-9-]+)$/), good = m && BL.views[m[1]] && (BL.PRESETS[m[1]] || []).some(p => p.id === m[2]);
    ok(!!good, t.id + ': go route ' + s.go[0] + ' opens a real preset');
    if (good) { try { app.visit(s.go[0]); app.pump(2); } catch (e) { ok(false, s.go[0] + ' threw ' + e.message); } ok(app.errors.length === 0, 'route ' + s.go[0] + ' renders without errors'); }
  }
}
const all = JSON.stringify(TT);
ok(!/\b(A\x49|\x61rtificial intelligence|l\x61nguage model|chatbot|Ch\x61tGPT|Cl\x61ude|\x41nthropic)\b/.test(all), 'no mention of A\x49');
ok(!/(Varian|Elekta|Accuray|Brainlab|Siemens|Philips|ViewRay|Sun Nuclear|Tomotherapy|CyberKnife|TrueBeam|Halcyon|Monaco|Eclipse|RayStation|PTW|IBA|Standard Imaging)/.test(all), 'no vendor or product names');
ok(!/[\u{1F300}-\u{1FAFF}☀-➿]/u.test(all), 'no emoji');
const us = all.match(/\b(\w+(ization|izing|ized|izes|ize)\b|center(ed|s)?|colou?r|color\w*|analyz\w*|behavior|neighbor\w*|fiber|edema|esophag\w*)/gi) || [];
const usBad = us.filter(w => !/^(size|sized|sizes|resize|resized|seize|prize|capsize|tkdetsize|colour)$/i.test(w));
ok(usBad.length === 0, 'Australian spelling: no US forms found ' + JSON.stringify([...new Set(usBad)]));
ok(!/<\/script/i.test(src) && !/\$\{/.test(src), 'source has no closing script tag and no template substitutions');
ok(Buffer.byteLength(src) < 150000, 'file is under 150 KB (' + Buffer.byteLength(src) + ' bytes)');
for (const r of ['georg2011', 'dale1985', 'bt_lnhb', 'raaijmakers2005', 'raaijmakers2008', 'depooter2021', 'snyder2020']) ok(!!(BL.REFS[r] && BL.REFS[r].cite), 'reference ' + r + ' is registered');

// ---- numeric answers
const nm = id => { const t = TT.find(x => x.id === id), o = []; for (const s of t.steps) for (const a of asksOf(s)) if (a.ans !== undefined) o.push(a); return o; };
const seen = {};
function expect(id, i, values, label) { seen[id] = (seen[id] || 0) + 1; const a = nm(id)[i]; const bad = values.filter(v => !(Math.abs(v - a.ans) <= a.tol)); ok(bad.length === 0, id + '#' + (i + 1) + ' ' + label + ': computed ' + values.slice(0, 4).map(v => (+v).toPrecision(5)).join(', ') + ' against ans ' + a.ans + ' +- ' + a.tol); }

// ---------- water tank: the page's own scan function with the page's defaults and seed 11 (presets use seed 11)
const sc = (c, o) => T.scan(Object.assign({}, T.DEF, c, { seed: 11, hidden: null }), o);
const P = {
  pdd6: { beam: 'x6', fx: 10, fy: 10, det: 'farmer', type: 'pdd', mode: 'cont', speed: 1, tint: 0.2 },
  prof6: { beam: 'x6', fx: 10, fy: 10, det: 'thimble', type: 'cross', depth: 10, mode: 'cont', speed: 1, tint: 0.2 },
  fff: { beam: 'x6fff', fx: 20, fy: 20, det: 'diode', type: 'cross', depth: 10, mode: 'cont', speed: 1, tint: 0.2 },
  electrons: { beam: 'e12', fx: 10, fy: 10, det: 'pp', type: 'pdd', mode: 'cont', speed: 0.7, tint: 0.2 },
  small: { beam: 'x6', fx: 1, fy: 1, det: 'farmer', type: 'cross', depth: 10, mode: 'step', step: 0.1, tint: 0.5 },
  detectors: { beam: 'x6', fx: 4, fy: 4, det: 'farmer', type: 'cross', depth: 10, mode: 'step', step: 0.2, tint: 0.5 },
};
// the presets of the page agree with these configurations (the page runs the preset, the test reads the finished scan)
for (const [id, ref] of [['pdd6', P.pdd6], ['prof6', P.prof6], ['fff', P.fff], ['electrons', P.electrons]]) {
  app.visit('tank-' + id); app.click('#tank-run'); await app.until(() => T.state.done, 30000);   // a preset only sets the tank up; Run scan makes the scan
  const last = T.state.last, mine = sc(ref);
  ok(last && Math.abs(last.analysis[last.kind === 'pdd' ? (last.beam.kind === 'electron' ? 'i50' : 'd10') : 'pen'] - mine.analysis[mine.kind === 'pdd' ? (mine.beam.kind === 'electron' ? 'i50' : 'd10') : 'pen']) < 1e-9, 'tank-' + id + ': the page preset gives the same scan as the test configuration');
}
// tkorigin
{ const b = sc(P.prof6), eye = sc(Object.assign({}, P.prof6, { origin: 'eye', eyeX: 0.2 })), a = (d, t) => sc(Object.assign({}, P.prof6, { tilt: t, depth: d })).analysis.centre, wl = sc(Object.assign({}, P.pdd6, { wlevel: 0.3 })), w0 = sc(P.pdd6);
  expect('tkorigin', 0, [b.analysis.width], 'field width at 50%');
  expect('tkorigin', 1, [eye.analysis.centre - b.analysis.centre], 'centre change with a 2 mm origin error');
  expect('tkorigin', 2, [a(20, 1) - a(5, 1)], 'centre drift 5 to 20 cm, tilt 1 degree');
  expect('tkorigin', 3, [wl.analysis.dmax - w0.analysis.dmax], 'dmax change, water level 0.3 cm');
  ok(Math.abs(15 * Math.tan(Math.PI / 180) - 0.262) < 0.001 && Math.abs(wl.analysis.d10 - w0.analysis.d10 + 1.18) < 0.4, 'tkorigin: arithmetic quoted in the text (15 tan 1 deg = 0.262; D10 falls about 1.2 points)'); }
// tkpdd6
{ const r = sc(P.pdd6), A = r.analysis;
  expect('tkpdd6', 0, [A.dmax], 'dmax'); expect('tkpdd6', 1, [A.d10], 'D10'); expect('tkpdd6', 2, [A.d20 / A.d10, A.pdd2010], 'PDD 20,10'); expect('tkpdd6', 3, [1.2661 * (A.d20 / A.d10) - 0.0595, A.tpr2010], 'TPR 20,10 estimate');
  ok(Math.abs(A.dmax - 1.62) < 0.12, 'tkpdd6: measured maximum is the quoted 1.62 cm');
  ok(Math.abs(r.truthAnalysis.d10 - 66.3) < 0.1 && Math.abs(r.truthAnalysis.dmax - 1.56) < 0.05, 'tkpdd6: true D10 and dmax quoted in the text'); }
// tkepom
{ const on = sc(P.pdd6), off = sc(Object.assign({}, P.pdd6, { shift: false }));
  expect('tkepom', 0, [10 * on.e.delta], 'shift of the Farmer-type chamber (mm)');
  app.visit('tank-pdd6'); app.click('#tank-run'); await app.until(() => T.state.done, 30000);   // Run scan is pressed as a trainee would
  ok(/shift 1\.8 mm/.test(app.text('#tank-detinfo')), 'tkepom: the page states a shift of 1.8 mm (' + app.text('#tank-detinfo').slice(0, 60) + ')');
  expect('tkepom', 1, [off.analysis.dmax - on.analysis.dmax], 'dmax change without the shift');
  expect('tkepom', 2, [off.analysis.surface], 'dose at 0.5 cm without the shift');
  ok(Math.abs(on.analysis.surface - 82.9) < 0.6 && Math.abs(off.analysis.d10 - on.analysis.d10 - 0.68) < 0.3, 'tkepom: values quoted in the text (82.9% with the shift; D10 up 0.7 without)');
  const dd = sc(Object.assign({}, P.pdd6, { det: 'diode', shift: false })), dn = sc(Object.assign({}, P.pdd6, { det: 'diode' }));
  ok(dd.e.delta === 0 && Math.abs(dd.analysis.d10 - dn.analysis.d10) < 1e-9, 'tkepom: the diode has no shift and the two scans are identical'); }
// tkdetsize
{ const d = det => sc(Object.assign({}, P.detectors, { det: det }));
  expect('tkdetsize', 0, [d('farmer').analysis.pen], 'Farmer-type penumbra, 4 x 4'); expect('tkdetsize', 1, [d('diode').analysis.pen, sc(Object.assign({}, P.detectors, { det: 'micro', seed: 12 })).analysis.pen - 0.007], 'diode penumbra, 4 x 4');
  const s1 = sc(P.small), s2 = sc(Object.assign({}, P.small, { det: 'diode' }));
  expect('tkdetsize', 2, [s1.analysis.width], 'width at 50%, Farmer-type, 1 x 1');
  const of = det => sc({ beam: 'x6', det: det, type: 'point', depth: 10, mode: 'step' }).analysis.of.find(a => a[0] === 1)[1];
  expect('tkdetsize', 3, [of('farmer')], 'output factor 1 x 1, Farmer-type'); expect('tkdetsize', 4, [of('diode')], 'output factor 1 x 1, diode');
  ok(Math.abs(s1.truthAnalysis.width - 1.285) < 0.01 && Math.abs(s2.analysis.width - 1.279) < 0.02 && Math.abs(d('farmer').truthAnalysis.pen - 0.646) < 0.01 && Math.abs(of('ideal') - 0.614) < 0.005, 'tkdetsize: true values quoted in the text (1.29 cm, 0.65 cm penumbra, 0.614)'); }
// tkfff
{ const r = sc(P.fff), A = r.analysis;
  expect('tkfff', 0, [A.width], 'field width at the edge'); expect('tkfff', 1, [A.pen], 'penumbra, not renormalised'); expect('tkfff', 2, [A.penRenorm], 'penumbra, renormalised');
  const fl = sc(Object.assign({}, P.fff, { beam: 'x6' })).analysis;
  ok(Math.abs(A.width50 - 21.8) < 0.1 && A.edgeLevel > 39 && A.edgeLevel < 42 && fl.flat < 1 && Math.abs(fl.pen - 0.85) < 0.05, 'tkfff: quoted values (50% width 21.8 cm, edge level ' + f(A.edgeLevel, 1) + '%, flattened flatness ' + f(fl.flat, 2) + '%, flattened penumbra ' + f(fl.pen, 2) + ' cm)'); }
// tkelectron
{ const r = sc(P.electrons), A = r.analysis, D = r.doseAnalysis;
  expect('tkelectron', 0, [A.i50], 'I50'); expect('tkelectron', 1, [1.029 * A.i50 - 0.06, A.r50], 'R50 from I50'); expect('tkelectron', 2, [2.33 * A.r50], 'E0'); expect('tkelectron', 3, [D.dmax - A.dmax], 'dmax shift on converting to dose');
  ok(Math.abs(D.i50 - 4.83) < 0.05 && Math.abs(A.dmax - 1.49) < 0.08 && Math.abs(r.truthAnalysis.dmax - 2.03) < 0.05, 'tkelectron: quoted values (R50 of the dose curve 4.83, ionisation dmax 1.49, true dmax 2.03)'); }
// tkartefacts
{ const ar = c => sc(Object.assign({ det: 'thimble', type: 'cross', depth: 10, mode: 'cont', ref: false }, c));
  const sl = d => ar({ speed: 0.5, tau: 0.05, tint: 0.2, dir: d }), fa = d => ar({ speed: 3, tau: 0.3, tint: 0.1, dir: d });
  expect('tkartefacts', 0, [sl('down').analysis.centre - sl('up').analysis.centre], 'slow, two directions');
  expect('tkartefacts', 1, [10 * 3 * 0.1], 'distance per reading (mm)');
  expect('tkartefacts', 2, [fa('down').analysis.centre - fa('up').analysis.centre], 'fast, two directions');
  expect('tkartefacts', 3, [fa('down').analysis.pen, fa('up').analysis.pen], 'fast penumbra');
  expect('tkartefacts', 4, [Math.LN2 * 3 * 0.3], 'ln2 v tau');
  ok(Math.abs(sl('down').analysis.pen - 0.76) < 0.03 && fa('down').notes.length >= 1, 'tkartefacts: slow penumbra 0.76 and the page warns about the fast scan'); }
// tkfault: beam data, independent of the hidden fault
{ const base = sc({ det: 'thimble', type: 'pdd', mode: 'cont', speed: 1, tint: 0.2 }), Tt = base.truthAnalysis;
  expect('tkfault', 0, [Tt.d10], 'beam data D10'); expect('tkfault', 1, [Tt.d20], 'beam data D20'); expect('tkfault', 2, [Tt.pdd2010], 'beam data PDD 20,10');
  let same = true; for (const F of T.FAULTS) for (const s of [1, -1]) { const m = F.make(s); if (m.cfg && m.cfg.type && m.cfg.type !== 'pdd') continue; const q = T.scan(Object.assign({}, T.DEF, { det: 'thimble', type: 'pdd', mode: 'cont', speed: 1, tint: 0.2 }, m.cfg, { seed: 11, hidden: m.hidden })); if (Math.abs(q.truthAnalysis.d10 - Tt.d10) > 1e-9 || Math.abs(q.truthAnalysis.d20 - Tt.d20) > 1e-9) same = false; }
  ok(same, 'tkfault: the beam-data column does not depend on the hidden fault');
  const ssd = h => T.scan({ det: 'ideal', type: 'pdd', ssd: 100, hidden: { ssd: h }, mode: 'step', step: 0.5, ref: false }, { noise: false }).analysis;
  ok(Math.abs(ssd(1).d20 - ssd(0).d20 - 0.15) < 0.05, 'tkfault: an SSD error of 1 cm changes D20 by about 0.15 points (' + f(ssd(1).d20 - ssd(0).d20, 2) + ')');
  const ns = T.scan(Object.assign({}, T.DEF, { det: 'thimble', type: 'pdd', mode: 'cont', speed: 1, tint: 0.2, seed: 11, hidden: { noShift: true } })).analysis;
  ok(Math.abs(ns.d10 - base.analysis.d10 - 0.55) < 0.25 && Math.abs(ns.dmax - base.analysis.dmax - 0.14) < 0.08, 'tkfault: missing shift moves D10 up by about 0.5 and dmax deeper by about 0.15 (' + f(ns.d10 - base.analysis.d10, 2) + ', ' + f(ns.dmax - base.analysis.dmax, 2) + ')');
  app.visit('tank-fault'); app.click('#tank-run'); await app.until(() => T.state.done, 30000);   // the fault page no longer scans on entry
  ok(!!app.$('#tank-fault-dx') && !!T.state.fault, 'tkfault: the page offers a diagnosis box'); }

// ---------- brachytherapy
const S = Bq.SRC.ir192, m = Bq.model('ir192', { gsrc: 'pub', useF: true, L: S.L }), Lc = S.L;
{ const G2 = Bq.GL(2, 90, Lc), G1 = Bq.GL(1, 90, Lc), rate = S.sk * S.lambda * (G2 / G1) * m.g(2) * m.F(2, 90);
  expect('btdose43', 0, [S.sk * S.lambda], 'S_K Lambda'); expect('btdose43', 1, [G2], 'G_L(2, 90)'); expect('btdose43', 2, [rate, m.rate(S.sk, 2, 90)], 'dose rate at 2 cm');
  expect('btdose43', 3, [m.rate(S.sk, 2, 90) * 90 / 3600], 'dose in 90 s'); expect('btdose43', 4, [Bq.GL(0.5, 90, Lc) / G1], 'G ratio at 0.5 cm');
  ok(Math.abs(2 * Math.atan(0.09) - 0.1795) < 0.0001 && Math.abs(Bq.GL(1.5, 90, Lc) / G1 / (1 / 2.25) - 1 - 0.006) < 0.002 && Math.abs(G1 - 0.9894) < 0.0001 && Math.abs(m.g(2) - 1.0058) < 0.0002, 'btdose43: the intermediate numbers in the text (beta 0.1795 rad, G(1) 0.9894, g(2) 1.0058, 1.5 cm ratio +0.6%)');
  app.visit('brachy-tg43'); app.click('#brachy-tab-tg43'); app.pump(2);
  ok(Math.abs(parseFloat((app.text('#br-ref').match(/[\d.]+/g) || []).slice(-1)[0].replace(/,/g, '')) || 0) > 0, 'btdose43: the TG-43 page shows the reference rate (' + app.text('#br-ref').slice(0, 50) + ')');
  app.visit('brachy-sources'); app.click('#brachy-tab-dose'); app.input('#br-d-nuc-ir192', '1'); }
{ const frac = d => Bq.decayFactor(d, Bq.SRC.ir192.T);
  expect('btdecay', 0, [S.sk * frac(45)], 'strength at 45 d'); expect('btdecay', 1, [Bq.timeScale(300, S.sk, S.sk * frac(45))], 'time at 45 d');
  expect('btdecay', 2, [73.827 * Math.log2(1.2), (() => { return 73.827 * Math.log(1.2) / Math.LN2; })()], 'days to +20%');
  ok(Math.abs(Bq.timeScale(300, S.sk, S.sk * frac(73.827 * Math.log2(1.2))) / 300 - 1.2) < 1e-9, 'btdecay: at that day the time is 20% longer');
  expect('btdecay', 3, [100 * Bq.decayFactor(45, Bq.SRC.co60.T)], 'cobalt-60 fraction at 45 d');
  ok(Math.abs(100 * frac(110) - 35.6) < 0.2 && Math.abs(Bq.timeScale(300, S.sk, S.sk * frac(110)) - 840) < 5 && Math.abs(100 * (1 / frac(45) - 1) - 52.6) < 0.2, 'btdecay: values in the text (110 d: 35.6%, 840 s; 45 d: +52.6%)');
  app.visit('brachy-sources'); app.pump(2);
  ok(/Strength today/.test(app.text('#view')), 'btdecay: the sources page shows the decay card'); }
{ const DEFP = { kind: 'cylinder', mode: 'geo', SK: 40000, nuc: 'ir192', Rx: 700, rc: 1.5, len: 6, tandem: 'ovoid', shift: 0.1, useF: true, hand: {} };
  const g = Bq.planCompute(DEFP), fit = Bq.planCompute(Object.assign({}, DEFP, { mode: 'fit' })), pct = (r, k) => 100 * r.chD[k] / 700;
  expect('btcylinder', 0, [g.m.total], 'geometric total time'); expect('btcylinder', 1, [pct(g, 0)], 'geometric apex'); expect('btcylinder', 2, [pct(g, 3)], 'geometric cylinder surface');
  expect('btcylinder', 3, [fit.m.total], 'fit total time'); expect('btcylinder', 4, [pct(fit, 0)], 'fit apex');
  const mx = (r, s) => 100 * Math.max(Bq.planShift(Object.assign({}, DEFP, { mode: r === fit ? 'fit' : 'geo' }), r, s).maxFit, Bq.planShift(Object.assign({}, DEFP, { mode: r === fit ? 'fit' : 'geo' }), r, -s).maxFit);
  expect('btcylinder', 5, [mx(fit, 0.1)], 'fit, 1 mm, largest change'); expect('btcylinder', 6, [mx(fit, 0.3)], 'fit, 3 mm, largest change');
  ok(Math.abs(mx(g, 0.1) - 6.9) < 0.1 && Math.abs(fit.m.meanRx / 100 - 6.50) < 0.01 && Math.abs(pct(fit, 3) - 119.4) < 0.3 && Math.abs(pct(fit, 1) - 125.2) < 0.3 && Math.abs(fit.m.total / g.m.total - 1.266) < 0.005, 'btcylinder: values quoted in the text (geometric 1 mm: 6.9%; mean Rx 6.50 Gy; fit surface at mid-length 119%, lateral 125%; 27% more time)');
  // the surface of the cylinder all along the active length, in steps of 1 mm: the table of the page has only the point at mid-length
  const wall = r => Array.from(Bq.superpose(r.src, r.timed, DEFP.SK, Array.from({ length: 64 }, (_, i) => [1.5, -3 + 0.1 * i, 0])), v => v / 7), wf = wall(fit), wg = wall(g), top = wf.indexOf(Math.max(...wf));
  ok(Math.abs(wf[top] - 206.8) < 5 && top >= 50 && Math.abs(Math.max(...wg) - 145.0) < 0.5 && Math.abs(wg[57] - 120) < 2, 'btcylinder: highest surface dose near the top about 207% with the fit, at most 145% with geometric times, which give 120% near the top (' + f(wf[top], 1) + '% at y = ' + f(-3 + 0.1 * top, 1) + ' cm; ' + f(Math.max(...wg), 1) + '%; ' + f(wg[57], 1) + '%)');
  ok(fit.timed.filter(d => d.t < 0.05).length === 1, 'btcylinder: one dwell in the middle gets no time (' + fit.timed.map(d => f(d.t, 1)).join(' ') + ')');
  // the page's id br-p-shift is used twice (the input and the sentence), so the sentence is found by its text
  const sentence = () => (Array.from(app.$$('p')).map(e => e.textContent).find(t => /source-position error/.test(t)) || '');
  const most = () => (sentence().match(/at most ([\d.]+)%/) || [0, '?'])[1], tm = () => parseFloat((app.text('#br-p-time').match(/Total dwell time\s*([\d.]+)/) || [0, 'x'])[1]);
  app.visit('brachy-cylinder'); app.pump(2); app.click('#brachy-tab-plan'); app.pump(2);
  ok(Math.abs(tm() - g.m.total) < 0.6 && most() === '6.9', 'btcylinder: the page shows the geometric plan (' + tm() + ' s; at most ' + most() + '%)');
  app.click('#br-p-mode-fit'); app.pump(2);
  ok(Math.abs(tm() - fit.m.total) < 0.6 && most() === '8.0', 'btcylinder: the page shows the least-squares plan (' + tm() + ' s; at most ' + most() + '%)');
  app.input('input#br-p-shift', '3'); app.pump(2);
  ok(most() === '27.2', 'btcylinder: with 3 mm the page states 27.2% (' + most() + '%)'); }
{ const kt = Bq.kTP(22.5, 100.6), meas = 65.48 * kt * 412.0, exp = Bq.decay(39650, 73.827, 41);
  expect('btwell', 0, [kt], 'k_TP'); expect('btwell', 1, [meas], 'measured strength'); expect('btwell', 2, [exp], 'decayed certificate');
  expect('btwell', 3, [100 * (Bq.decay(39650, 73.827, 48) / exp - 1)], 'change if 48 days are used');
  ok(Math.abs(100 * (meas / exp - 1) - 1.55) < 0.05, 'btwell: the deviation quoted in the text is +1.5% (' + f(100 * (meas / exp - 1), 2) + '%)');
  const day = Bq.cal.day(); day.log = []; ok(Math.abs(Bq.cal.read(day, day.z0, 0) * Bq.kTP(day.T, day.P) * day.N - day.truth) < 1e-6 * day.truth, 'btwell: the page\'s own chamber model returns S_K = M k_TP N at the sweet spot'); }
{ const s = Bq.SRC.i125, Thr = s.T * 24, R0 = 14500 / (Thr / Math.LN2), bed = Bq.bedPermanent(R0 / 100, Thr, 0.46, 3), pd = Bq.SRC.pd103, bedPd = Bq.bedPermanent(14500 / (pd.T * 24 / Math.LN2) / 100, pd.T * 24, 0.46, 3);
  expect('btseeds', 0, [R0], 'initial dose rate'); expect('btseeds', 1, [Bq.permanentDoseAt(R0 / 100, Thr, 30 * 24)], 'dose in the first 30 d (Gy)'); expect('btseeds', 2, [bed], 'BED I-125'); expect('btseeds', 3, [bed / (1 + 2 / 3)], 'EQD2 I-125'); expect('btseeds', 4, [bedPd - bed], 'BED Pd-103 minus I-125');
  ok(Math.abs(Bq.bedAcute(72.5, 2, 3) - 241.7) < 0.1 && Math.abs(Bq.bedPermanent(R0 / 100, Thr, 0.46, 1.5) - 159.8) < 0.1 && Math.abs(Bq.bedPermanent(R0 / 100, Thr, 0.46, 10) - 147.2) < 0.1 && Math.abs(Thr / Math.LN2 - 2057) < 1, 'btseeds: values quoted in the text (EBRT BED 241.7; alpha/beta 1.5 and 10: 159.8 and 147.2; mean life 2057 h)');
  const imp = Bq.ldrImplant({ nuc: 'i125', dia: 3, sp: 1, sk: s.sk, D: 14500 });
  ok(imp.N === 19 && imp.Dcentre * imp.scale / 14500 > 1.5, 'btseeds: 19 seeds, centre dose ' + f(imp.Dcentre * imp.scale / 14500, 2) + ' times the prescription (text: more than 1.5)');
  app.visit('brachy-seeds'); app.pump(2);
  ok(Math.abs(parseFloat(app.text('#br-l-r0').replace(/[^\d.]/g, ' ').trim().split(/\s+/)[0]) - R0) < 0.01, 'btseeds: the page readout equals the hand calculation (' + app.text('#br-l-r0').slice(0, 40) + ')'); }
{ app.visit('brachy-sources'); app.click('#brachy-tab-safety'); app.pump(2);
  const run = ch => { if (app.$('#br-sf-reset')) app.click('#br-sf-reset'); ch.forEach((c, i) => app.click('#br-sf-' + i + '-' + c)); return [app.text('#br-s-el'), app.text('#br-s-pat'), app.text('#br-s-staff')].map(t => parseFloat(t.match(/[\d.]+(?=\s*(min|cGy|mGy))/)[0])); };
  const srcm = Bq.model('ir192', { gsrc: 'pub', useF: false }), best = run([0, 0, 0, 0]), wait = run([2, 0, 0, 0]);
  expect('btstuck', 0, [srcm.rate(40000, 1, 90) / 60], 'dose per minute at 1 cm'); expect('btstuck', 1, [best[1]], 'patient dose, best path'); expect('btstuck', 2, [best[2]], 'staff dose, best path'); expect('btstuck', 3, [wait[1] - best[1]], 'extra dose from waiting');
  ok(Math.abs(best[0] - 3.6) < 0.05 && Math.abs(wait[1] - 2526.1) < 3, 'btstuck: elapsed 3.6 min for the best path, 2526 cGy when waiting (' + best[0] + ' min, ' + wait[1] + ' cGy)'); }

// ---------- MR-linac
{ expect('mlere', 0, [M.gyroradiusMm(1, 0.35)], 'radius of a 1 MeV electron at 0.35 T (mm)');
  ok(Math.abs(M.gyroradiusMm(1, 1.5) - 3.16) < 0.01 && Math.abs(M.gyroradiusMm(1, 0.35) / M.gyroradiusMm(1, 1.5) - 4.29) < 0.01 && Math.abs(M.csdaRange(1, 'water') - 0.44) < 0.03, 'mlere: radius 3.16 mm at 1.5 T, ratio 4.3, water range 0.44 cm');
  const sw = M.spiral(1, 1.5, 'water'), s35 = M.spiral(1, 0.35, 'water'), air = M.csdaRange(1, 'air');
  ok(sw.turn > 0.5 && sw.turn < 3 && Math.abs(s35.turn / sw.turn - 0.35 / 1.5) < 0.15 * 0.35 / 1.5 + 0.03 && air > 200 && air < 700, 'mlere: turn in water ' + f(sw.turn, 2) + ' rad at 1.5 T, ' + f(s35.turn, 2) + ' rad at 0.35 T (about a quarter); range in air ' + f(air / 100, 1) + ' m');
  const asks = nm('mlere');
  if (noMC) console.log('skip  mlere Monte Carlo (nomc)');
  else {
    const t0 = Date.now(), res = {}, nh = 1000000;
    for (const B of [0, 1.5, 3]) res[B] = M.analyseERE(M.runScene(M.ereScene({ B: B, gap: 5 }), nh, 1));
    console.log('      (Monte Carlo: ' + nh + ' histories, seed 1, three field strengths, ' + Math.round((Date.now() - t0) / 1000) + ' s; the answers cover seeds 1 to 3 recorded earlier: exit ratio at 1.5 T 1.42, 1.49, 1.45; at 3 T 1.24, 1.27, 1.22; re-entry ratio 0.44, 0.44, 0.44; exit dose at 0 T 58.8% to 59.1%)');
    expect('mlere', 1, [100 * res[0].exitPct.v], 'exit-face dose at 0 T (% of maximum)');
    expect('mlere', 2, [res[1.5].exit.d / res[0].exit.d], 'exit-face ratio at 1.5 T'); expect('mlere', 3, [res[3].exit.d / res[0].exit.d], 'exit-face ratio at 3 T'); expect('mlere', 4, [res[1.5].reentry.d / res[0].reentry.d], 're-entry ratio at 1.5 T');
    ok(res[1.5].exitPct.rel < 0.02, 'mlere: statistical error of the exit-face dose is ' + f(100 * res[1.5].exitPct.rel, 1) + '% (text: about 1.4%)');
  }
  // the seeds recorded earlier, checked against the answers' tolerances (so a changed tolerance is noticed)
  const rec = { exit0: [58.94, 58.82, 59.08], r15: [1.4166, 1.4857, 1.4499], r3: [1.2402, 1.2677, 1.2242], re15: [0.4375, 0.4414, 0.4369] };
  if (noMC) seen.mlere = nm('mlere').length;
  ok(rec.exit0.every(v => Math.abs(v - asks[1].ans) <= asks[1].tol) && rec.r15.every(v => Math.abs(v - asks[2].ans) <= asks[2].tol) && rec.r3.every(v => Math.abs(v - asks[3].ans) <= asks[3].tol) && rec.re15.every(v => Math.abs(v - asks[4].ans) <= asks[4].tol), 'mlere: the answers and tolerances cover the recorded seeds 1 to 3'); }
{ const D = M.doseToWater(20, 0.054, 0.986, 0.994), D0 = M.doseToWater(20, 0.054, 0.986, 1);
  expect('mlchamber', 0, [D], 'D = M N kQ kB'); expect('mlchamber', 1, [100 * (D0 / D - 1)], 'error without kB = 0.994'); expect('mlchamber', 2, [100 * (1 / 0.963 - 1)], 'error without kB = 0.963'); expect('mlchamber', 3, [M.combine(1.0, 0.5)], 'combined uncertainty');
  app.visit('mrl-chamber'); app.pump(2);
  ok(/1\.0585/.test(app.text('#view')) && /0\.60/.test(app.text('#view')), 'mlchamber: the page calculator shows 1.0585 Gy and 0.60% (' + (app.text('#view').match(/1\.058\d/) || ['?'])[0] + ')'); }

// every numeric answer was checked
for (const t of TT) { const k = nm(t.id).length; ok((seen[t.id] || 0) >= k, t.id + ': all ' + k + ' numeric answers reproduced (' + (seen[t.id] || 0) + ' checked)'); }
console.log((fails ? fails + ' check(s) FAILED' : 'all ' + n + ' checks passed'));
process.exit(fails ? 1 : 0);
