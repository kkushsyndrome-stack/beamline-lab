// Tests for src/content/t_set5.js (tutorial set 5: monitor units, shielding, radiobiology): schema, routes, references, wording,
// and every numeric answer reproduced through the sections' own pure functions or pages.   node tools/t_set5.mjs
import { boot } from './dom.mjs';
import fs from 'node:fs';
const contentDir = new URL('../src/content/', import.meta.url);
const tFiles = fs.readdirSync(contentDir).filter(f => /^t_.*\.js$/.test(f)).map(f => 'content/' + f);
const app = boot({ mods: ['mods/a_beams.js', 'mods/mucalc.js', 'mods/shielding.js', 'mods/radbio.js'], content: ['content/00_refs.js', 'content/c_qa_b.js'].concat(tFiles), quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, C = BL.mucalc, S = BL.shielding, R = BL.radbio;
let fails = 0, n = 0;
const ok = (c, msg) => { n++; if (!c) { fails++; console.log('FAIL  ' + msg); } else console.log('ok    ' + msg); };
const src = fs.readFileSync(new URL('../src/content/t_set5.js', import.meta.url), 'utf8');

// ---- registry, ids, schema
const ids = [...src.matchAll(/A\(\{ id: '([a-z]+)'/g)].map(m => m[1]);
ok(ids.length >= 12 && ids.length <= 14 && new Set(ids).size === ids.length, 'tutorial ids are unique within the file (' + ids.length + '): ' + ids.join(', '));
const T = ids.map(i => BL.TUTORIALS.find(t => t.id === i));
ok(T.every(Boolean), 'every id is registered in BL.TUTORIALS');
const allIds = BL.TUTORIALS.map(t => t.id);
ok(new Set(allIds).size === allIds.length, 'ids are unique across all loaded tutorials (' + allIds.length + ' in ' + tFiles.length + ' content files plus the built-in ones)');
const asksOf = s => (s.ask ? (Array.isArray(s.ask) ? s.ask : [s.ask]) : []);
const KNOWN_MODS = new Set(['photonbeams', 'electronbeams', 'plancheck', 'linacshielding', 'roomshielding', 'protectionpractice', 'cellradbio', 'fractionation', 'brachyplanning', 'ldrbrachy']);
const coverage = fs.readFileSync(new URL('../../research_notes/Radiotherapy physics trainer curricula/coverage_matrix.md', import.meta.url), 'utf8');
for (const t of T) {
  const nums = [], opens = [];
  for (const s of t.steps) for (const a of asksOf(s)) (a.ans !== undefined ? nums : opens).push(a);
  ok(t.steps.length >= 5 && t.steps.length <= 9, t.id + ': ' + t.steps.length + ' steps (5 to 9)');
  ok(nums.length >= 2 && opens.length >= 1 && opens.every(o => o.model && o.model.length > 200), t.id + ': ' + nums.length + ' numeric and ' + opens.length + ' open questions, model answers present');
  ok(nums.every(a => isFinite(a.ans) && isFinite(a.tol) && a.tol > 0 && a.q && a.why), t.id + ': numeric asks carry ans, tol, q and why');
  ok(t.steps.every(s => s.h && s.body && s.body.length > 150), t.id + ': every step has a heading and a body');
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
const us = all.match(/\b(\w*(ization|izing)|\w+iz(e|ed|es)|center(ed|s)?|color\w*|analyz\w*|behavior|neighbor\w*|fiber)\b/gi) || [];
const usBad = us.filter(w => !/^(sizes?|sized|resize[sd]?|seize[sd]?|prize[sd]?)$/i.test(w));
ok(usBad.length === 0, 'Australian spelling: no US forms found ' + JSON.stringify([...new Set(usBad)]));
ok(!/<\/script/i.test(src) && !/\$\{/.test(src), 'source has no closing script tag and no template substitutions');

// ---- numeric answers
const nm = id => { const t = T.find(x => x.id === id), o = []; for (const s of t.steps) for (const a of asksOf(s)) if (a.ans !== undefined) o.push(a); return o; };
const seen = {};
function expect(id, i, values, label) { seen[id] = (seen[id] || 0) + 1; const a = nm(id)[i]; const bad = values.filter(v => !(Math.abs(v - a.ans) <= a.tol)); ok(bad.length === 0, id + '#' + (i + 1) + ' ' + label + ': computed ' + values.slice(0, 4).map(v => (+v).toPrecision(4)).join(', ') + ' against ans ' + a.ans + ' +- ' + a.tol); }

// ---------- monitor units
const x6 = BL.beams.get('x6'), sad = x6.sad;
const base = { model: 'x6', norm: 'TMR', D: 200 };
{ const sadR = C.muSAD(Object.assign({}, base, { d: 10, fx: 10, fy: 15 })), tpr = C.muSAD(Object.assign({}, base, { norm: 'TPR', d: 10, fx: 10, fy: 15 }));
  expect('muisocentre', 0, [x6.cal.depth], 'reference depth (cm)');
  expect('muisocentre', 1, [sadR.factors[0].val], "D'0");
  expect('muisocentre', 2, [C.eqSquare(10, 15)], 'equivalent square 10 x 15');
  expect('muisocentre', 3, [sadR.factors.find(f => f.sym === 'Sc').val], 'Sc at 12 cm');
  expect('muisocentre', 4, [sadR.factors.find(f => f.sym === 'TMR').val], 'TMR 10 cm, 12 cm field');
  expect('muisocentre', 5, [sadR.mu], 'MU, TMR');
  expect('muisocentre', 6, [tpr.mu], 'MU, TPR');
  expect('muisocentre', 7, [sadR.diffPct], 'hand against model (%)');
  expect('muisocentre', 8, [Math.round(sadR.mu)], 'rounded MU');
  ok(Math.abs(C.muSAD(Object.assign({}, base, { d: 10, fx: 10, fy: 15, exact: true })).mu - sadR.mu) < 1, 'muisocentre: exact look-up within 1 MU of the interpolated result');
  // the page itself: set the fields as the steps say, and read the readout
  app.visit('mu-sad'); app.input('#mu-D', '200'); app.input('#mu-d', '10'); app.input('#mu-fx', '10'); app.input('#mu-fy', '15'); app.pump(2);
  ok(app.text('#mu-eq').includes('D′0') && Math.abs(parseFloat((app.text('#view').match(/Monitor units\s*([\d.]+)/) || [0, 'x'])[1]) - sadR.mu) < 0.15, 'muisocentre: the page readout equals the pure function (' + (app.text('#view').match(/Monitor units\s*([\d.]+)/) || [0, '?'])[1] + ')');
  const ssdR = C.muSSD({ model: 'x6', D: 200, d: 10, fx: 9, fy: 13.5, ssd: 90 });
  const ssd100 = C.muSSD({ model: 'x6', D: 200, d: 8, fx: 12, fy: 12, ssd: 120 }), ssd100e = C.muSSD({ model: 'x6', D: 200, d: 8, fx: 12, fy: 12, ssd: 120, exact: true });
  expect('mussdextended', 0, [sad - 10], 'SSD for the 10 cm point');
  expect('mussdextended', 1, [15 * 90 / 100], 'surface Y');
  expect('mussdextended', 2, [ssdR.factors.find(f => f.sym === 'F').val], 'Mayneord factor, SSD 90, 10 cm');
  expect('mussdextended', 3, [ssdR.mu], 'MU, SSD 90');
  expect('mussdextended', 4, [100 * Math.abs(ssdR.mu / sadR.mu - 1)], 'SSD against SAD (%)');
  expect('mussdextended', 5, [ssd100.factors.find(f => f.sym === 'F').val], 'Mayneord factor, SSD 120, 8 cm');
  expect('mussdextended', 6, [ssd100.factors.find(f => f.sym === 'ISF').val], 'ISF, SSD 120');
  expect('mussdextended', 7, [ssd100.mu], 'MU, SSD 120');
  expect('mussdextended', 8, [100 * ssd100e.factors.find(f => f.sym === 'PDD').val], 'exact PDD at SSD 120 (%)');
  const far = { model: 'x6', D: 200, d: 15, fx: 20, fy: 20, ssd: 150 }, farI = C.muSSD(far), farE = C.muSSD(Object.assign({}, far, { exact: true }));
  expect('mussdextended', 9, [100 * (farE.mu / farI.mu - 1)], 'exact above interpolated at SSD 150, 15 cm, 20 x 20 (%)');
  ok(farI.mu < farE.mu && Math.abs(100 * (ssd100e.mu / ssd100.mu - 1)) < 0.5, 'mussdextended: interpolated is below exact at 150 cm (' + farI.mu.toFixed(1) + ' against ' + farE.mu.toFixed(1) + ') and the 120 cm pair agrees within 0.5%');
  app.visit('mu-extended'); app.input('#mu-D', '200'); app.pump(2);
  ok(Math.abs(parseFloat((app.text('#view').match(/Monitor units\s*([\d.]+)/) || [0, 'x'])[1]) - ssd100.mu) < 0.15, 'mussdextended: the page readout for the extended-SSD preset equals the pure function');
  // blocked
  const bl = { model: 'x6', norm: 'TMR', D: 200, d: 8 }, bR = C.muSAD(Object.assign({}, bl, { fx: 18, fy: 18, fe: 11.2 })), e1 = C.muSAD(Object.assign({}, bl, { fx: 18, fy: 18 })), e2 = C.muSAD(Object.assign({}, bl, { fx: 11.2, fy: 11.2 }));
  expect('mublocked', 0, [C.eqAP(105, 37.5)], 'equivalent square 4A/P');
  expect('mublocked', 1, [bR.factors.find(f => f.sym === 'Sc').val], 'Sc 18 cm');
  expect('mublocked', 2, [bR.factors.find(f => f.sym === 'TMR').val], 'TMR 8 cm, 11.2 cm');
  expect('mublocked', 3, [bR.mu], 'MU blocked');
  expect('mublocked', 4, [100 * (bR.mu / e1.mu - 1)], 'dose error if blocks forgotten (%)');
  expect('mublocked', 5, [100 * Math.abs(bR.mu / e2.mu - 1)], 'dose error, shaped square for Sc as well (size, %)');
  ok(e2.mu > bR.mu && e1.mu < bR.mu, 'mublocked: forgotten blocks give too few MU, shaped square for Sc gives too many');
  // wedge
  const wd = { model: 'x6', norm: 'TMR', D: 200, d: 7, fx: 10, fy: 12 };
  const w0 = C.muSAD(wd), w45 = C.muSAD(Object.assign({}, wd, { wedge: 45 })), wt = C.muSAD(Object.assign({}, wd, { wedge: 45, tray: 'block' })), wx = C.muSAD(Object.assign({}, wd, { wedge: 45, x: 4 }));
  const eqs = C.eqSquare(10, 12), grad = 100 * (x6.tpr(6, eqs) - x6.tpr(8, eqs)) / 2 / x6.tpr(7, eqs);
  expect('muwedgeoffaxis', 0, [w0.mu], 'open MU'); expect('muwedgeoffaxis', 1, [w45.mu], 'wedge MU'); expect('muwedgeoffaxis', 2, [wt.mu], 'wedge and tray MU');
  expect('muwedgeoffaxis', 3, [wx.factors.find(f => f.sym === 'OAR').val], 'open-beam OAR at 4 cm');
  expect('muwedgeoffaxis', 4, [grad], 'TMR gradient at 7 cm (% per cm)');
  expect('muwedgeoffaxis', 5, [4 * grad], '4 cm times the gradient (%)');
  ok(Math.abs(wx.mu - w45.mu) < 1 && Math.abs(100 * (w45.mu / w0.mu - 1) - 47.06) < 0.1, 'muwedgeoffaxis: OAR changes MU by under 1, wedge gives +47% against open');
  // electrons
  const ex = C.effSSDExercise(1), fit = C.fitEffSSD(ex.gaps, ex.M);
  ok(ex.M.join(' ') === '100 93.73 88.27 81.41 73.6 67.26' && ex.gaps.join(' ') === '0 3 6 10 15 20', 'muelectronssd: the readings quoted in the step are those of the exercise at seed 1 (' + ex.M.join(', ') + ')');
  const el = o => C.electrons(Object.assign({ model: 'e12', cone: 10, cx: 4, cy: 5, D: 200, level: 90 }, o));
  const e100 = el({ ssd: 100 }), e110 = el({ ssd: 110, ssdEff: fit.ssdEff }), e110n = el({ ssd: 110, ssdEff: 100 });
  expect('muelectronssd', 0, [e100.depth], 'depth of the 90% line (cm)'); expect('muelectronssd', 1, [e100.mu], 'MU at SSD 100');
  expect('muelectronssd', 2, [fit.ssdEff], 'effective SSD (cm)');
  expect('muelectronssd', 3, [e110.factors.find(f => f.sym === 'AGF').val], 'air-gap factor');
  expect('muelectronssd', 4, [e110.mu], 'MU at SSD 110'); expect('muelectronssd', 5, [100 * Math.abs(e110n.mu / e110.mu - 1)], 'nominal SSD error (size, %)');
  ok(Math.abs(e100.factors.find(f => f.sym === 'COF').val - 0.977) < 0.002, 'muelectronssd: cut-out factor 0.977 as in the answer text');
  app.visit('mu-electrons'); ok(!!app.document.getElementById('mu-effres') || !!app.document.getElementById('mu-effbox'), 'muelectronssd: the effective-SSD exercise box exists on the page');
  // independent check
  const ck = (o, mu) => C.checkPlan(Object.assign({ model: 'x6', tech: 'SAD', norm: 'TMR', D: 200, exact: false, mu: mu }, o));
  const ca = ck({ d: 10, fx: 10, fy: 10 }, 255), cb = ck({ d: 7, fx: 10, fy: 12, wedge: 45, tray: 'block' }, 352), cc = ck({ d: 9, fx: 14, fy: 14, fe: 8 }, 262);
  expect('muindependent', 0, [ca.indep], 'plan A independent MU'); expect('muindependent', 1, [ca.pct], 'plan A difference (%)');
  expect('muindependent', 2, [cb.indep], 'plan B independent MU'); expect('muindependent', 3, [cb.pct], 'plan B difference (%)');
  expect('muindependent', 4, [cc.indep], 'plan C independent MU'); expect('muindependent', 5, [cc.pct], 'plan C difference (%)');
  expect('muindependent', 6, [cc.indep * 1.03], '3% above the independent value');
  ok(ca.verdict.level === 'good' && cb.verdict.level === 'warn' && cc.verdict.level === 'bad', 'muindependent: verdicts good, warn, bad as the text says (' + [ca, cb, cc].map(c => c.verdict.level).join(', ') + ')');
  ok(/Between 3 and 5%/.test(cb.verdict.text) && /Above about 5%/.test(cc.verdict.text), 'muindependent: the verdict wording matches the text'); }

// ---------- shielding
const Wk = S.workload(40, 3, 5), tv = 34.3;
const prim = { P: 0.02, W: Wk, U: 0.25, T: 1, dIso: 5.35, x: 0.3, sad: 1, t1: tv, te: tv };
{ const B0 = S.primaryB(0.02, 1 + 5.35 + 0.3, Wk, 0.25, 1), n0 = S.ntvl(B0), dp = S.designPrimary(prim);
  expect('shieldprimary', 0, [Wk], 'workload (Gy/week)'); expect('shieldprimary', 1, [n0], 'first-pass TVLs'); expect('shieldprimary', 2, [S.thickness(n0, tv, tv)], 'first-pass thickness (cm)');
  expect('shieldprimary', 3, [100 * dp.t], 'converged thickness (cm)');
  expect('shieldprimary', 4, [S.barrierWidth(40, 1, 5.35 + dp.t, 0.3, false)], 'barrier width (m)');
  expect('shieldprimary', 5, [100 * S.designPrimary(Object.assign({}, prim, { T: 0.25 })).t], 'thickness for T = 0.25 (cm)');
  expect('shieldprimary', 6, [100 * S.designPrimary(Object.assign({}, prim, { W: 2 * Wk })).t], 'thickness for double workload (cm)');
  ok(Math.abs(Math.ceil(dp.t * 20 - 1e-9) / 20 - 1.75) < 1e-9 && S.primaryDose(prim, 1.75) < 0.02 && Math.abs(S.primaryDose(prim, 1.75) - 0.0168) < 0.0003, 'shieldprimary: built 175 cm gives ' + S.primaryDose(prim, 1.75).toFixed(4) + ' mSv/week (text 0.017)');
  ok(Math.abs(S.ntvl(S.primaryB(0.02, 8.375, Wk, 0.25, 1)) - 5.029) < 0.002 && Math.abs(S.primaryB(0.02, 6.65, Wk, 0.25, 1) - 5.9e-6) < 0.05e-6, 'shieldprimary: B = 5.9e-6 at 6.65 m, n = 5.03 at 8.375 m');
  app.visit('shielding-primary'); app.pump(2); const rep = S.report();
  ok(/BARRIER: West wall \(primary\)[\s\S]*TVLe = 172\.5 cm[\s\S]*3\.83 m[\s\S]*Built thickness 175 cm/.test(rep), 'shieldprimary: the page report gives 172.5 cm, width 3.83 m, built 175 cm');
  // secondary
  const WL = S.leakageWorkload(Wk, 0.5, 5), so = { P: 0.02, W: Wk, WL: WL, T: 1, dIso: 4.8, x: 0.3, sad: 1, a: 0.00277, F: 1600, F0: 400, Us: 1, k1: 27.9, ke: 27.9, s1: 26.1, se: 26.1, leak: 1e-3 }, ds = S.designSecondary(so);
  expect('shieldsecondary', 0, [WL], 'leakage workload'); expect('shieldsecondary', 1, [ds.nl], 'leakage TVLs'); expect('shieldsecondary', 2, [100 * ds.tl], 'leakage thickness (cm)');
  expect('shieldsecondary', 3, [ds.ns], 'scatter TVLs'); expect('shieldsecondary', 4, [100 * ds.ts], 'scatter thickness (cm)');
  expect('shieldsecondary', 5, [100 * ds.added], 'half-value layer added (cm)'); expect('shieldsecondary', 6, [100 * ds.t], 'required thickness (cm)');
  const dose115 = S.secondaryDose(so, 1.15);
  expect('shieldsecondary', 7, [dose115.total], 'dose behind 115 cm (mSv/week)');
  ok(Math.abs(100 * (ds.tl - ds.ts)) < 26.1 && Math.abs(Math.ceil(ds.t * 20 - 1e-9) / 20 - 1.15) < 1e-9, 'shieldsecondary: leakage and scatter within one TVL (' + (100 * (ds.ts - ds.tl)).toFixed(1) + ' cm apart), built 115 cm');
  ok(/BARRIER: North wall \(secondary\)[\s\S]*thickness 94\.0 cm[\s\S]*thickness 102\.7 cm[\s\S]*Required thickness 110\.6 cm[\s\S]*Built thickness 115 cm: dose 0\.0102 mSv/.test(rep), 'shieldsecondary: the page report gives 94.0, 102.7, 110.6 cm and 0.0102 mSv/week at 115 cm');
  // maze
  const mz = S.maze({ W: Wk, WL: WL, sad: 1, leak: 1e-3, c1: { U: 0.25, dh: 3.5, alpha: 0.0005, A: 4, dr: 6 }, c2: { a: 0.00277, F: 1600, F0: 400, dp: 3, alpha: 0.0005, A: 4, dr: 6 }, c3: { dL: 3.5, alpha: 0.0005, A: 4, dr: 6 }, c4: { dL: 6, t: 1.1, t1: 27.9, te: 27.9 } });
  const door = S.door({ photons: mz.total, capture: 0, neutrons: NaN, P: 0.02 / 0.25, pbTvl: NaN, bpeTvl: NaN });
  const mz8 = S.maze({ W: Wk, WL: WL, sad: 1, leak: 1e-3, c1: { U: 0.25, dh: 3.5, alpha: 0.0005, A: 4, dr: 8 }, c2: { a: 0.00277, F: 1600, F0: 400, dp: 3, alpha: 0.0005, A: 4, dr: 6 }, c3: { dL: 3.5, alpha: 0.0005, A: 4, dr: 6 }, c4: { dL: 6, t: 1.1, t1: 27.9, te: 27.9 } });
  expect('shieldmaze', 0, [mz.parts[0].mSv], 'component 1'); expect('shieldmaze', 1, [mz.total], 'total at the door');
  expect('shieldmaze', 2, [100 * mz.parts[0].mSv / mz.total], 'share of component 1 (%)'); expect('shieldmaze', 3, [door.Bpb], 'door transmission'); expect('shieldmaze', 4, [door.nPb], 'door TVLs');
  expect('shieldmaze', 5, [mz8.total], 'total with d_r = 8 m');
  ok(/Total photon dose at the door before the door: 0\.735 mSv\/week/.test(rep) && /0\.68 mSv\/week/.test(rep), 'shieldmaze: the page report gives 0.68 and 0.735 mSv/week');
  // survey: north wall, fault 11
  const P_N = 0.02, wallN = 4.8 + 5.35 + 2 * 1, built = 1.15, dN = 4.8 + built + 0.3;
  const idr = S.idrLeak(6, dN, S.transmission(built * 100, 27.9, 27.9), 1e-3) + S.idrScatter(6, 1, dN, 0.00277, 1600, 400, S.transmission(built * 100, 26.1, 26.1));
  ok(/North wall \(secondary\)[\s\S]*instantaneous 4\.7 microSv\/h/.test(rep) && Math.abs(idr - 4.7) < 0.05, 'shieldsurvey: design background behind the north wall ' + idr.toFixed(2) + ' microSv/h (page report 4.7)');
  const model = S.surveyModel(11, wallN, idr), reading = v => S.surveyReading(model, v / 100 * wallN, 11);
  const coarse = []; for (let v = 0; v <= 100; v += 10) coarse.push(reading(v));
  let best = 10, bestR = 0; for (let v = 10; v <= 25; v++) if (reading(v) > bestR) { bestR = reading(v); best = v; }
  const doseN = dose115.total;
  expect('shieldsurvey', 0, [idr], 'background by design (microSv/h)'); expect('shieldsurvey', 1, [Math.max.apply(null, coarse)], 'highest coarse reading');
  expect('shieldsurvey', 2, [best / 100 * wallN], 'position of the highest fine reading (m)'); expect('shieldsurvey', 3, [bestR / idr], 'peak over background');
  expect('shieldsurvey', 4, [doseN * (bestR / idr) / P_N], 'weekly dose at the gap over the limit');
  ok(Math.abs(model.at - 2.4) < 0.4 && model.width * 2 > 0.3 && model.width * 2 < 0.6 && model.factor > 50 && model.factor < 60, 'shieldsurvey: hidden gap at ' + model.at.toFixed(2) + ' m, width ' + (2 * model.width).toFixed(2) + ' m, factor ' + model.factor.toFixed(1)); }

// ---------- radiobiology
{ const g = Object.assign({ n: 35, d: 2, abT: 10, abL: 3, alpha: 0.3, Tpot: 4, Tk: 28, thT: 1.5, thL: 3, gap: 4, after: 15, interval: 6 }, {}), rows = R.gapFix(g), by = id => rows.find(r => r.id === id);
  expect('rbtreatmentgap', 0, [R.kRepop(0.3, 4)], 'K (Gy/day)'); expect('rbtreatmentgap', 1, [by('plan').r.eqd2T], 'planned tumour EQD2');
  expect('rbtreatmentgap', 2, [by('plan').r.eqd2T - by('none').r.eqd2T], 'tumour EQD2 lost by the delay');
  expect('rbtreatmentgap', 3, [by('weekend').extra.weekends], 'weekends'); expect('rbtreatmentgap', 4, [by('bid').extra.bidDays], 'two-a-day days');
  expect('rbtreatmentgap', 5, [by('bid').r.eqd2L - by('plan').r.eqd2L], 'late EQD2 rise, two a day, 6 h');
  expect('rbtreatmentgap', 6, [by('extra').extra.extra], 'extra fractions'); expect('rbtreatmentgap', 7, [by('extra').r.eqd2L], 'late EQD2 with extra fractions');
  ok(by('plan').r.T === 47 && by('none').r.T === 53 && by('plan').r.eqd2L.toFixed(2) === '70.18' && Math.abs(by('weekend').r.eqd2T - by('plan').r.eqd2T) < 0.01, 'rbtreatmentgap: planned time 47 days, delayed 53 days, planned late EQD2 70.18, weekend restores the tumour');
  const bid = iv => R.gapFix(Object.assign({}, g, { interval: iv })).find(r => r.id === 'bid').r.eqd2L - by('plan').r.eqd2L;
  ok(Math.abs(bid(8) - 1.11) < 0.05 && Math.abs(bid(12) - 0.68) < 0.05, 'rbtreatmentgap: the rise at 8 h and 12 h is ' + bid(8).toFixed(2) + ' and ' + bid(12).toFixed(2) + ' (text 1.1 and 0.7)');
  app.visit('radbio-gap'); app.pump(2); ok(app.text('#view').includes('60.9') && app.text('#view').includes('0.58'), 'rbtreatmentgap: the page shows the planned EQD2 60.9 and K 0.58');
  // fractionation
  const e = (n, d, ab) => R.eqd2(n, d, ab), K = R.kRepop(0.3, 4), tday = (n, f) => Math.floor((n - 1) / f) * 7 + ((n - 1) % f) + 1;
  const dm = R.dPerFraction(R.bed(30, 2, 3), 20, 3);
  expect('rbfractionation', 0, [R.dPerFraction(R.bed(30, 2, 3), 15, 3)], 'd2 for 15 fractions');
  expect('rbfractionation', 1, [e(20, 2.75, 3)], 'late EQD2 of B'); expect('rbfractionation', 2, [e(20, 2.75, 10)], 'tumour EQD2 of B');
  expect('rbfractionation', 3, [dm], 'matched dose per fraction'); expect('rbfractionation', 4, [e(20, dm, 10)], 'tumour EQD2 at the matched schedule');
  expect('rbfractionation', 5, [R.eqdFromBed(R.bed(30, 2, 10) - K * Math.max(0, tday(30, 5) - 28), 10)], 'tumour EQD2 of A with repopulation');
  expect('rbfractionation', 6, [e(30, 2, 1.5)], 'tumour EQD2 of A, alpha/beta 1.5'); expect('rbfractionation', 7, [e(20, 2.75, 1.5)], 'tumour EQD2 of B, alpha/beta 1.5');
  ok(tday(30, 5) === 40 && tday(20, 5) === 26 && Math.abs(R.eqdFromBed(R.bed(20, 2.75, 10) - K * Math.max(0, tday(20, 5) - 28), 10) - 58.44) < 0.01, 'rbfractionation: overall times 40 and 26 days, B has no repopulation loss');
  app.visit('radbio-compare'); app.pump(2); ok(app.text('#view').includes('63.3') && app.text('#view').includes('58.4'), 'rbfractionation: the compare page shows 63.3 (late B) and 58.4 (tumour B)');
  // LDR
  const c = (Rr, D, th, ab) => R.bedContinuous(Rr, D / Rr, th, ab), pm = R.bedPermanent(0.07, Math.LN2 / (59.4 * 24), 1.5, 10);
  expect('rbldrimplant', 0, [c(0.5, 60, 1.5, 10).g], 'g'); expect('rbldrimplant', 1, [c(0.5, 60, 1.5, 10).bed], 'BED, alpha/beta 10');
  expect('rbldrimplant', 2, [c(0.5, 60, 1.5, 3).bed], 'BED, alpha/beta 3'); expect('rbldrimplant', 3, [R.eqdFromBed(c(0.5, 60, 1.5, 3).bed, 3)], 'EQD2, alpha/beta 3');
  expect('rbldrimplant', 4, [R.eqdFromBed(c(1.2, 60, 1.5, 3).bed, 3)], 'EQD2 at 1.2 Gy/h'); expect('rbldrimplant', 5, [R.eqdFromBed(c(0.3, 60, 1.5, 3).bed, 3)], 'EQD2 at 0.3 Gy/h');
  expect('rbldrimplant', 6, [R.eqdFromBed(c(0.5, 60, 3, 3).bed, 3)], 'EQD2, half-time 3 h');
  expect('rbldrimplant', 7, [pm.D], 'permanent total dose'); expect('rbldrimplant', 8, [R.eqdFromBed(pm.bed, 10)], 'permanent EQD2');
  ok(Math.abs(pm.g - 0.00105) < 0.0002 && Math.abs(c(1.2, 60, 1.5, 3).g - 0.083) < 0.002 && Math.abs(c(0.3, 60, 1.5, 3).g - 0.021) < 0.002 && Math.abs(c(0.5, 60, 3, 3).g - 0.0696) < 0.001, 'rbldrimplant: g values quoted in the answers (0.001, 0.083, 0.021, 0.0696): ' + [pm.g, c(1.2, 60, 1.5, 3).g, c(0.3, 60, 1.5, 3).g, c(0.5, 60, 3, 3).g].map(v => v.toFixed(4)).join(' '));
  app.visit('radbio-doserate'); app.pump(2); ok(app.text('#view').includes('72.8') || app.text('#view').includes('72.7'), 'rbldrimplant: the page shows BED 72.8 at the defaults');
  // serial and parallel
  const A_ = { D: [20], V: [100] }, B_ = { D: [70, 7.5], V: [20, 80] }, ser = { n: 0.1, m: 0.15, TD50: 65, D50: 65, g: 3, s: 1 }, par = { n: 1, m: 0.35, TD50: 30, D50: 30, g: 2, s: 0.1 };
  const mean = x => x.D.reduce((p, q, i) => p + q * x.V[i], 0) / x.V.reduce((p, q) => p + q, 0);
  expect('rbserialparallel', 0, [mean(B_)], 'mean dose B'); expect('rbserialparallel', 1, [Math.max.apply(null, B_.D)], 'maximum dose B');
  expect('rbserialparallel', 2, [R.geud(B_.D, B_.V, 1 / ser.n)], 'gEUD B serial'); expect('rbserialparallel', 3, [100 * R.lkb(B_.D, B_.V, ser.n, ser.m, ser.TD50)], 'LKB NTCP B serial (%)');
  expect('rbserialparallel', 4, [100 * R.lkb(A_.D, A_.V, par.n, par.m, par.TD50), 100 * R.lkb(B_.D, B_.V, par.n, par.m, par.TD50)], 'LKB NTCP A and B parallel (%)');
  expect('rbserialparallel', 5, [100 * R.relSeriality(B_.D, B_.V, par.D50, par.g, par.s)], 'relative-seriality NTCP B parallel (%)');
  ok(Math.abs(R.geud(A_.D, A_.V, 10) - 20) < 1e-9 && R.lkb(A_.D, A_.V, ser.n, ser.m, ser.TD50) < 1e-3 && Math.abs(100 * R.relSeriality(A_.D, A_.V, par.D50, par.g, par.s) - 1.4) < 0.2, 'rbserialparallel: A has gEUD 20, serial NTCP near 0 and relative-seriality NTCP 1.4% as the text says');
  app.visit('radbio-ntcp'); app.pump(2); ok(/29\.0%/.test(app.text('#view')) && /17\.1%|17\.0%/.test(app.text('#view')), 'rbserialparallel: the page shows 29.0% and 17.1% for the equal-mean pair'); }

// every numeric ask was matched by a check above
for (const id of ids) { const have = nm(id).length; ok(have >= 2 && seen[id] === have, id + ': ' + have + ' numeric answers, ' + (seen[id] || 0) + ' reproduced'); }
ok(app.errors.length === 0, 'no page errors overall');
console.log(fails ? fails + ' of ' + n + ' checks FAILED' : 'all ' + n + ' checks passed');
process.exit(fails ? 1 : 0);
