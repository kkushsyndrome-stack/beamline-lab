// Tests for src/content/t_set1.js (tutorial set 1): schema, routes, references, wording, and every numeric answer
// reproduced through the simulators' own functions or pages.   node tools/t_set1.mjs
import { boot } from './dom.mjs';
import fs from 'node:fs';
const app = boot({ mods: ['mods/a_beams.js', 'mods/small.js', 'mods/qa.js', 'mods/qa_tests.js', 'mods/beamview.js'], content: ['content/00_refs.js', 'content/c_qa_b.js', 'content/t_set1.js'], quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, S = BL.small, qa = BL.qa, C = BL.curves, V = BL.beamview;
let fails = 0, n = 0;
const ok = (c, msg) => { n++; if (!c) { fails++; console.log('FAIL  ' + msg); } else console.log('ok    ' + msg); };
const src = fs.readFileSync(new URL('../src/content/t_set1.js', import.meta.url), 'utf8');

// ---- registry, ids, schema
const ids = [...src.matchAll(/A\(\{ id: '([a-z]+)'/g)].map(m => m[1]);
ok(ids.length >= 10 && ids.length <= 12 && new Set(ids).size === ids.length, 'tutorial ids are unique (' + ids.length + '): ' + ids.join(', '));
const T = ids.map(i => BL.TUTORIALS.find(t => t.id === i));
ok(T.every(Boolean), 'every id is registered in BL.TUTORIALS');
ok(BL.TUTORIALS.filter(t => ids.includes(t.id)).length === ids.length, 'no id is registered twice or clashes with another file');
const asksOf = s => (s.ask ? (Array.isArray(s.ask) ? s.ask : [s.ask]) : []);
const KNOWN_MODS = new Set(['smallfields', 'reldosimetry', 'stereotactic', 'linacqa', 'linacacceptance', 'beamshaping', 'imrtplanning', 'plancheck', 'tpsqa', 'beamdata', 'photonbeams', 'igrt', 'positioning']);
const coverage = fs.readFileSync(new URL('../../research_notes/Radiotherapy physics trainer curricula/coverage_matrix.md', import.meta.url), 'utf8');
for (const t of T) {
  const nums = [], opens = [];
  for (const s of t.steps) for (const a of asksOf(s)) (a.ans !== undefined ? nums : opens).push(a);
  ok(t.steps.length >= 5 && t.steps.length <= 9, t.id + ': ' + t.steps.length + ' steps (5 to 9)');
  ok(nums.length >= 2 && opens.length >= 1 && opens.every(o => o.model && o.model.length > 200), t.id + ': ' + nums.length + ' numeric and ' + opens.length + ' open questions, model answers present');
  ok(nums.every(a => isFinite(a.ans) && isFinite(a.tol) && a.tol >= 0 && a.q && a.why), t.id + ': numeric asks carry ans, tol, q and why');
  ok(t.steps.every(s => s.h && s.body && s.body.length > 80), t.id + ': every step has a heading and a body');
  ok([1, 2, 3].includes(t.level) && t.minutes >= 15 && t.minutes <= 60 && t.title && t.summary && t.wrap && t.wrap.length > 300 && t.needs, t.id + ': level, minutes, summary, needs and wrap present');
  ok(t.modules.length >= 2 && t.modules.every(m => KNOWN_MODS.has(m) && coverage.includes('`' + m + '`')), t.id + ': module ids are in coverage_matrix section D');
  ok(t.refs.length >= 2 && t.refs.every(r => BL.REFS[r[0]] && BL.REFS[r[0]].cite), t.id + ': refs exist (' + t.refs.map(r => r[0]).join(', ') + ')');
  for (const r of t.refs) if (r[0] === 'podgorsak' && r[1]) ok(/^Chapter (\d|1[0-6])$/.test(r[1]), t.id + ': IAEA chapter reference is a bare chapter number');
  for (const s of t.steps) if (s.go) {
    const m = s.go[0].match(/^([a-z]+)-([a-z0-9-]+)$/), good = m && BL.views[m[1]] && (BL.PRESETS[m[1]] || []).some(p => p.id === m[2]);
    ok(!!good, t.id + ': go route ' + s.go[0] + ' opens a real preset');
    if (good) { try { app.visit(s.go[0]); app.pump(2); } catch (e) { ok(false, s.go[0] + ' threw ' + e.message); } ok(app.errors.length === 0, 'route ' + s.go[0] + ' renders without errors'); }
  }
}
const all = JSON.stringify(T);
ok(!/\b(A\x49|\x61rtificial intelligence|l\x61nguage model|chatbot|Ch\x61tGPT|Cl\x61ude|\x41nthropic)\b/.test(all), 'no mention of A\x49');
ok(!/(Varian|Elekta|Accuray|Brainlab|Siemens|Philips|ViewRay|Sun Nuclear|Tomotherapy|CyberKnife|TrueBeam|Halcyon|Monaco|Eclipse|RayStation|PTW|Standard Imaging)/.test(all), 'no vendor or product names');
ok(!/[\u{1F300}-\u{1FAFF}☀-➿]/u.test(all), 'no emoji');
const us = all.match(/\b\w*(?<!s)(ization|ized|izing)\b|\b(centers?|centered|colors?|behaviors?|analyz\w+|neighbors?)\b/gi) || [];
ok(us.length === 0, 'Australian spelling: no US forms found ' + JSON.stringify([...new Set(us)]));
ok(!/<\/script/i.test(src) && !/\$\{/.test(src), 'source has no closing script tag and no template substitutions');

// ---- numeric answers
const nm = id => { const t = T.find(x => x.id === id), o = []; for (const s of t.steps) for (const a of asksOf(s)) if (a.ans !== undefined) o.push(a); return o; };
const seen = {};
function expect(id, i, values, label) { seen[id] = (seen[id] || 0) + 1; const a = nm(id)[i]; const bad = values.filter(v => !(Math.abs(v - a.ans) <= a.tol)); ok(bad.length === 0, id + '#' + (i + 1) + ' ' + label + ': computed ' + values.slice(0, 4).map(v => (+v).toPrecision(4)).join(', ') + (values.length > 4 ? ' ... (' + values.length + ' values, range ' + Math.min(...values).toPrecision(3) + ' to ' + Math.max(...values).toPrecision(3) + ')' : '') + ' against ans ' + a.ans + ' +- ' + a.tol); }
const K6 = S.KERNELS.mv6, F = (w, src = 0.15, scd = 40) => S.fieldOf(K6, w, src, scd), det = id => S.detectors.find(d => d.id === id);

// smalloutput: drive the exercise page on machines with the source sizes the page can draw
{ const rows = [];
  for (const fw of [0.1, 0.17, 0.24]) {
    const ex = () => ({ ex: { fw, setup: 'scan', ox: -0.09, oy: 0.05, log: {}, ans: '', shown: false, checked: null } });
    BL.store.set('small', ex()); app.visit('small-output'); app.click('#small-fire-all'); app.click('#small-fire-all'); app.click('#small-fire-all');
    const e = S.state.ex, wk = S.exWork(e), tr = S.exTruth(e);
    rows.push({ ch: 100 * (1 - wk.ic125.direct / tr), di: 100 * (1 - wk.diodeu.direct / tr), dc: 100 * Math.abs(wk.diodeu.chain / tr - 1), full: 100 * (wk.ic125.full / tr - 1) });
  }
  BL.store.set('small', {});
  expect('smalloutput', 0, [S.kvol(det('ic125'), F(1))], 'volume averaging, 0.125 cm3 chamber, 1 cm, 1.5 mm source');
  expect('smalloutput', 1, rows.map(r => r.ch), 'chamber plain ratio below truth (%), three source sizes');
  expect('smalloutput', 2, rows.map(r => r.di), 'diode plain ratio below truth (%)');
  expect('smalloutput', 3, rows.map(r => r.dc), 'diode through 4 cm, size of deviation (%)');
  expect('smalloutput', 4, rows.map(r => r.full), 'chamber corrected against truth (%)'); }

// smallcentring: the page itself
{ app.visit('small-fwhm'); app.visit('small-centring');
  const d = det('diodeu'), c = det('ic125'), Fc = F(0.5), m0 = S.detMean(d, Fc, 0, 0), loss = (dt, o) => 100 * (1 - S.detMean(dt, Fc, o, 0) / S.detMean(dt, Fc, 0, 0));
  const first = parseFloat(app.text('#small-cenread'));
  expect('smallcentring', 0, [first, 100 * S.detMean(d, Fc, 0.12, -0.08) / m0], 'starting reading read from the page (%)');
  expect('smallcentring', 1, [loss(d, 0.1)], 'diode loss at 1 mm (%)');
  expect('smallcentring', 2, [loss(c, 0.1)], 'chamber loss at 1 mm (%)');
  app.click('#small-scanx'); app.click('#small-scany'); app.click('#small-scanx');
  expect('smallcentring', 3, [parseFloat(app.text('#small-cenread'))], 'reading after scanning x, y, x on the page (%)'); }

// smalllateral
{ const t6 = BL.beams.get('x6').quality.tpr2010, st = w => S.dose({ kern: K6, w: w, wy: Infinity }, 0, 0);
  expect('smalllateral', 0, [S.lcpeRange(t6)], 'r_LCPE for 6 MV (cm)');
  expect('smalllateral', 1, [st(0.4) / st(4)], 'fitted strip dose, 0.4 cm over 4 cm');
  const o = f => S.occlusion({ fwhm: 0.2, scd: 40, field: f, shape: 'square' });
  expect('smalllateral', 2, [100 * o(0.5).drop], 'occlusion loss, 0.5 cm, 2 mm source (%)');
  expect('smalllateral', 3, [100 * o(0.3).drop], 'occlusion loss, 0.3 cm (%)');
  expect('smalllateral', 4, [S.dose(F(0.5, 0.2), 0, 0) / S.dose(F(10, 0.2), 0, 0)], 'output factor of the 0.5 cm field, 2 mm source');
  ok(o(0.3).overlap, 'smalllateral: penumbrae overlap at 0.3 cm, as the text says');
  ok(Math.abs(100 * S.occlusion({ fwhm: 0.2, scd: 40, field: 0.5, shape: 'slit' }).drop - 5) < 0.2 && Math.abs(100 * S.occlusion({ fwhm: 0.2, scd: 40, field: 0.5, shape: 'circle' }).drop - 14.6) < 0.3, 'smalllateral: slit loses 5%, circle 14.6% (text)'); }

// smallaveraging
{ const meas = (id, w) => { const d = det(id), Fx = F(w), L = d.face === 'rect' ? d.lx : d.d; return x => { let v = 0; for (let i = 0; i < S.SD.length; i++) { if (!Fx.kern.a[i]) continue; const s = Math.sqrt(S.SD[i] ** 2 + Fx.sp ** 2); v += Fx.kern.a[i] * S.avgEdge(x, L, Fx.w, s) * S.edge(0, Fx.w, s); } return v; }; };
  expect('smallaveraging', 0, [10 * S.penOf(meas('ic125', 1))], 'recorded penumbra, 0.125 cm3 chamber (mm)');
  expect('smallaveraging', 1, [10 * S.penOf(meas('ic015', 1))], 'recorded penumbra, micro-chamber (mm)');
  expect('smallaveraging', 2, [1 / S.kvol(det('farmer'), F(1))], 'Farmer reading over true central dose');
  let w = 0.5; while (S.kvol(det('ic125'), F(w)) > 1.02) w += 0.01;
  expect('smallaveraging', 3, [w], 'field where the 0.125 cm3 correction falls to 1.02 (cm)');
  ok(S.kvol(det('ic125'), F(1.2)) > 1.02 && S.kvol(det('ic125'), F(1.3)) < 1.02, 'smallaveraging: 1.2 cm is above 1.02 and 1.3 cm below it');
  ok(Math.abs(10 * S.fwhmOf(meas('farmer', 1)) - 23.2) < 0.5 && Math.abs(10 * S.penOf(F(1) && S.profileFn(F(1))) - 2.6) < 0.1, 'smallaveraging: Farmer FWHM 23 mm and true penumbra 2.6 mm (text)'); }

// wlcouch: drive the page, set the faults as the steps say
{ app.visit('qa-wl');
  const set = o => { for (const k of Object.keys(o)) app.input('#qa-wl-f-' + k, String(o[k])); app.click('#qa-wl-set'); app.pump(2); return qa.iso.solve(); };
  const A = set({ bx: 0.8, by: -0.6, bz: 0.4, sag: 0, eu: 0, ev: 0, cx: 0, cy: 0 });
  expect('wlcouch', 0, [A.shift[0]], 'couch correction x (mm)'); expect('wlcouch', 1, [A.shift[1]], 'couch correction y (mm)');
  expect('wlcouch', 2, [A.maxRaw], 'largest raw distance (mm)'); expect('wlcouch', 3, [A.isoRadius], 'isocentre radius with only the ball out (mm)');
  ok(/Couch correction/.test(app.text('#qa-wl-shift')), 'wlcouch: page text "' + app.text('#qa-wl-shift') + '"');
  const B = set({ bx: 0, by: 0, bz: 0, sag: 0, eu: 0.4, ev: 0, cx: 0.5, cy: 0.3 });
  expect('wlcouch', 4, [B.isoRadius], 'isocentre radius, collimator fault (mm)'); expect('wlcouch', 5, [B.maxAll], 'largest miss, all images (mm)');
  expect('wlcouch', 6, [Math.hypot(B.couch[0], B.couch[1])], 'couch axis radius (mm)');
  const Cc = set({ bx: 0.3, by: 0.2, bz: 0, sag: 0.5, eu: 0, ev: 0, cx: 0, cy: 0 });
  expect('wlcouch', 7, [Cc.sag], 'gantry sag found (mm)');
  ok(Math.abs(Cc.isoRadius - 0.5) < 0.05 && B.isoRadius < qa.tol('iso-radius') && B.maxAll < qa.tol('iso-radius'), 'wlcouch: iso radius 0.5 for the sag scenario, scenario B under the 1 mm tolerance'); }

// starshot: pure functions over many films, and the page for the zero-spread film
{ const films = [], seeds = Array.from({ length: 24 }, (_, i) => 1 + i * 7919);
  for (const sd of seeds) { const m = qa.starMachine(sd, 1.0), f = qa.starFind(qa.starImage(m.lines, { noise: 0.01, seed: sd })), r = qa.starSolve(f.lines), t = qa.starSolve(m.lines).radius; films.push({ r: r, t: t, n: f.lines.length }); }
  app.visit('qa-star'); app.input('#qa-star-f-scatter', '0'); app.click('#qa-star-analyse'); app.pump(2);
  expect('starshot', 0, [qa.iso.star.res.radius], 'radius found with zero spread (mm, page)');
  expect('starshot', 1, films.map(f => f.r.radius), 'radius with 1.0 mm spread over 24 films (mm)');
  expect('starshot', 2, films.map(f => f.r.radius - f.t), 'found minus true radius (mm)');
  ok(films.every(f => f.n === 6), 'starshot: six spokes found on every film');
  const mean = films.reduce((a, f) => a + f.t, 0) / films.length; ok(Math.abs(mean - 0.59) < 0.15, 'starshot: mean true radius for 1 mm spread over 24 films ' + mean.toFixed(2) + ' (text 0.59 over 600 films)'); }

// picketdlg
{ const pf = (faults, g, seed) => { const f0 = Object.assign({ noise: 0.04, leaf: null, bank: null, sag: 0 }, faults); return qa.picketAnalyse(qa.picketImage(null, qa.picketErrors(f0, null, g, seed), { noise: 0.004, seed: seed + g }), null); };
  const seeds = [4401, 12345, 99991], leaf = seeds.map(s => pf({ leaf: { pair: 12, bank: 'A', mm: 1.0 } }, 0, s));
  const over = r => { let k = 0; for (let p = 0; p < 40; p++) { if (Math.max(...r.A[p].map(Math.abs)) > 0.5) k++; if (Math.max(...r.B[p].map(Math.abs)) > 0.5) k++; } return k; };
  expect('picketdlg', 0, leaf.map(r => Math.abs(r.worst.mm)), 'largest tip error with leaf 13A 1.0 mm out (mm)');
  ok(leaf.every(r => r.worst.pair === 12 && r.worst.bank === 'A'), 'picketdlg: the worst leaf is 13A in every run');
  expect('picketdlg', 1, leaf.map(over), 'tips over the 0.5 mm tolerance');
  expect('picketdlg', 2, seeds.map(s => pf({ sag: 0.8 }, 90, s).bankA), 'bank A mean at gantry 90 with 0.8 mm gravity shift (mm)');
  ok(seeds.every(s => Math.abs(pf({ sag: 0.8 }, 270, s).bankA + 0.8) < 0.1 && Math.abs(pf({ sag: 0.8 }, 0, s).bankA) < 0.1), 'picketdlg: shift reverses at 270 and vanishes at 0');
  ok(seeds.every(s => { const r = pf({ bank: { bank: 'B', mm: -0.7 } }, 0, s); return Math.abs(r.bankB + 0.7) < 0.1 && Math.abs(r.bankA) < 0.1; }), 'picketdlg: bank B offset of -0.7 mm found, bank A unaffected');
  app.visit('qa-picket'); app.input('#qa-pf-f-pair', '13'); app.click('#qa-pf-f-bank [data-v=A]'); app.input('#qa-pf-f-leaf', '1'); app.input('#qa-pf-f-bankmm', '0'); app.input('#qa-pf-f-sag', '0'); app.click('#qa-pf-analyse'); app.pump(2);
  ok(!!qa.mlc.res && qa.mlc.res.worst.pair === 12 && Math.abs(Math.abs(qa.mlc.res.worst.mm) - 1) < 0.2, 'picketdlg: on the page the worst tip is 13' + (qa.mlc.res ? qa.mlc.res.worst.bank + ' at ' + qa.mlc.res.worst.mm.toFixed(2) + ' mm' : ''));
  const gaps = [2, 4, 6, 10, 14, 20], R = [0.895, 1.223, 1.552, 2.208, 2.865, 3.850], fit = qa.dlgFit(gaps, R, 0.3, 120);
  expect('picketdlg', 3, [fit.dlg], 'dosimetric leaf gap from the data in the step (mm)');
  ok(fit.corrected.map(v => v.toFixed(3)).join(' ') === '0.600 0.933 1.267 1.933 2.600 3.600', 'picketdlg: corrected readings quoted in the answer match (' + fit.corrected.map(v => v.toFixed(3)).join(' ') + ')');
  const dd = qa.sweepReadings({ open: 20, trans: 0.015, dlg: 1.6, L: 120, noise: 0 }, gaps, 1); ok(gaps.every((g, i) => Math.abs(dd.R[i] - R[i]) < 5e-4), 'picketdlg: the data in the step are the noise-free readings of a 1.6 mm gap');
  expect('picketdlg', 4, [100 * ((15 + 1.9) / (15 + 1.6) - 1)], 'dose error from a 0.3 mm gap error in a 15 mm gap (%)'); }

// outputcontrol
{ const cl = qa.controlLimits([100.3, 99.8, 100.4, 99.6, 100.1, 100.5, 99.9, 100.2]);
  expect('outputcontrol', 0, [cl.sigma], 'sigma from the moving range (%)'); expect('outputcontrol', 1, [cl.ucl], 'upper control limit (%)');
  const tol = qa.tol('out-daily'), days = [];
  for (let s = 1; s <= 300; s++) { const v = qa.outputSeries({ n: 60, seed: s * 104729, drift: { start: 34, rate: 0.15 } }); const i = v.findIndex(y => Math.abs(y - 100) > tol); if (i >= 0) days.push(i + 1); }
  expect('outputcontrol', 2, days, 'first day over the 3% tolerance, 300 runs (' + days.length + ' crossed)');
  expect('outputcontrol', 3, [2 / 0.15], 'days to 2% at 0.15%/day');
  app.visit('qa-output'); ok(/day/.test(app.text('#qa-out-tolday')), 'outputcontrol: page says "' + app.text('#qa-out-tolday') + '"'); }

// flatsym
{ const st = (id, tilt, en) => { const b = qa.profileStats(qa.beamProfile(id, {})), c = qa.profileStats(qa.beamProfile(id, { tilt: tilt, energy: en })); return { dSym: c.sym - b.sym, dFlat: c.flat - b.flat }; };
  expect('flatsym', 0, [st('x6', 2, 0).dSym], 'symmetry change, tilt 2 (%)');
  expect('flatsym', 1, [Math.abs(st('x6', 0, 0.03).dFlat)], 'size of the flatness change, +3% energy (%)');
  expect('flatsym', 2, [100 * (qa.beamQuality('x6', 0.03) / qa.beamQuality('x6', 0) - 1)], 'TPR20,10 change, +3% energy (%)');
  expect('flatsym', 3, [st('x6fff', 0, -0.03).dFlat], 'flatness change, 6 MV FFF, -3% energy (%)');
  ok(Math.abs(st('x6', 0, 0.03).dFlat) < 1 && st('x6fff', 0, 0.03).dFlat > 0 && st('x6fff', 0, -0.03).dFlat < 0, 'flatsym: flattened change under 1% for +3% energy; FFF flatness follows the sign of the energy change');
  ok(qa.tol('profile') === 2 && qa.tol('quality') === 1, 'flatsym: tolerances 2% (profile) and 1% (beam quality) as the text says');
  const t14 = st('x6', 1.4, 0); ok(Math.abs(t14.dSym - 2.5) < 0.2 && t14.dFlat < 1 && t14.dFlat > 0, 'flatsym: the decision scenario (symmetry 2.5, flatness up by less than 1) is a tilt of 1.4: ' + t14.dSym.toFixed(2) + ', ' + t14.dFlat.toFixed(2));
  app.visit('qa-symmetry'); app.input('#qa-pro-tilt', '2'); ok(/3\.5/.test(app.text('#qa-pro-change')), 'flatsym: page says "' + app.text('#qa-pro-change') + '"'); }

// gammacriteria
{ const g = (e, dd, dta) => 100 * qa.gammaRun('2d', e, { dd: dd, dta: dta, thr: 10, local: false }).pass;
  expect('gammacriteria', 0, [g('output', 3, 3)], 'output error at 3%/3 mm (%)'); expect('gammacriteria', 1, [g('output', 2, 2)], 'output error at 2%/2 mm (%)');
  expect('gammacriteria', 2, [g('shift', 2, 2)], '3 mm shift at 2%/2 mm (%)'); expect('gammacriteria', 3, [g('leaf', 1, 1)], 'leaf error at 1%/1 mm (%)');
  ok(g('shift', 3, 3) > 99.5, 'gammacriteria: the 3 mm shift passes 3%/3 mm (' + g('shift', 3, 3).toFixed(1) + '%)');
  app.visit('qa-gamma'); app.click('#qa-g-table'); app.pump(2); ok(!!app.document.getElementById('qa-g-compare'), 'gammacriteria: the comparison table appears on the page'); }

// fffbeams
{ const m6 = BL.beams.get('x6'), mf = BL.beams.get('x6fff'), P = (m, fs) => C.profileStats(V.profile(m, fs, 10, m.ssd0, 'x')), D = (m, fs) => C.depthStats(V.pdd(m, fs, m.ssd0));
  expect('fffbeams', 0, [P(mf, 20).flat], 'FFF flatness, 20 x 20 at 10 cm (%)');
  expect('fffbeams', 1, [P(mf, 20).unflat], 'FFF unflatness, 20 x 20 at 10 cm');
  expect('fffbeams', 2, [D(mf, 10).tpr2010], 'FFF TPR20,10 from the PDD, 10 x 10');
  const f10 = P(mf, 10), f20 = P(mf, 20), a20 = P(m6, 20);
  ok(a20.flat < 1 && Math.abs(a20.unflat - 1) < 0.03, 'fffbeams: the flattened beam is flat (flatness ' + a20.flat.toFixed(2) + ', unflatness ' + a20.unflat.toFixed(3) + ')');
  ok(f10.flat > 2.5 && f10.flat < 5 && f10.unflat > 1.05 && f10.unflat < 1.1, 'fffbeams: 10 x 10 flatness ' + f10.flat.toFixed(2) + ' (text: 3 to 4) and unflatness ' + f10.unflat.toFixed(3) + ' (text 1.07 to 1.08)');
  ok(f20.penL > f20.ipPenL && f20.penL / f20.ipPenL > f10.penL / f10.ipPenL, 'fffbeams: the 20-80% penumbra exceeds the inflection-point penumbra, more so for the larger field (' + (10 * f20.penL).toFixed(1) + ' against ' + (10 * f20.ipPenL).toFixed(1) + ' mm at 20 cm)');
  const dd = D(mf, 10), d6 = D(m6, 10);
  ok(dd.tpr2010 < d6.tpr2010 && dd.d10 < d6.d10 - 2 && dd.dmax < d6.dmax + 0.01, 'fffbeams: FFF is softer: TPR ' + dd.tpr2010.toFixed(3) + ' against ' + d6.tpr2010.toFixed(3) + ', D10 ' + dd.d10.toFixed(1) + ' against ' + d6.d10.toFixed(1)); }

// depthgamma: through the page, as the steps say
{ app.visit('beams-import'); app.click('#beams-m-x6'); const m = BL.beams.get('x6');
  V.addCurve(V.exampleText(m, { kind: 'pdd', fs: 10 }), 'Example'); app.pump(2);
  const gam = (fs, dd, dta) => { app.input('#beams-imp-fs', String(fs)); app.input('#beams-gam-dd', String(dd)); app.input('#beams-gam-dta', String(dta)); app.pump(2);
    const c = V.session.curves[V.session.curves.length - 1], u = V.matchUp(c, m), g = C.gamma1d(u.inside, u.model, { dd: dd, dta: dta / 10, local: false, cut: 10 }), cmp = C.compare(u.inside, u.model); return { pass: 100 * g.pass, n: g.n, max: cmp.max, at: cmp.at, shown: app.text('#beams-gam-pass') }; };
  const a = gam(10, 2, 2), b = gam(10, 1, 1), c15 = gam(15, 2, 2), c15b = gam(15, 1, 1), c5 = gam(5, 2, 2);
  console.log('      page readout after the last change: "' + c5.shown + '"');
  expect('depthgamma', 0, [a.pass], 'pass rate 2%/2 mm (%)'); expect('depthgamma', 1, [a.max], 'largest difference (%)');
  expect('depthgamma', 2, [b.pass], 'pass rate 1%/1 mm (%)');
  expect('depthgamma', 3, [c15.pass], 'model field 15, 2%/2 mm (%)'); expect('depthgamma', 4, [c15b.pass], 'model field 15, 1%/1 mm (%)');
  expect('depthgamma', 5, [c5.pass], 'model field 5, 2%/2 mm (%)');
  ok(a.n === 61 && Math.abs(a.at - 0.5) < 0.1, 'depthgamma: 61 points tested, largest difference at ' + a.at.toFixed(2) + ' cm'); }

// every numeric ask was matched by a check above
for (const id of ids) { const have = nm(id).length; ok(have >= 2 && seen[id] === have, id + ': ' + have + ' numeric answers, ' + (seen[id] || 0) + ' reproduced'); }
ok(app.errors.length === 0, 'no page errors overall');
console.log(fails ? fails + ' of ' + n + ' checks FAILED' : 'all ' + n + ' checks passed');
process.exit(fails ? 1 : 0);
