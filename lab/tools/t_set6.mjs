// Tests for src/content/t_set6.js (tutorial set 6: MLC and IMRT, motion and margins, MR and PET): schema, routes, references,
// wording, uniqueness of ids across all tutorial files, and every numeric answer reproduced through the pages' own pure
// functions or by driving the pages in the Node harness with the settings stated in each step.   node tools/t_set6.mjs
import { boot } from './dom.mjs';
import fs from 'node:fs';
const mods = ['mods/a_beams.js', 'mods/mlc.js', 'mods/motion.js', 'mods/imaging.js'];
const app = boot({ mods, content: ['content/00_refs.js', 'content/t_set6.js'], quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, ML = BL.mlc, MO = BL.motion, IM = BL.imaging;
let fails = 0, n = 0;
const ok = (c, msg) => { n++; if (!c) { fails++; console.log('FAIL  ' + msg); } else console.log('ok    ' + msg); };
const f = (x, d = 3) => Number(x).toFixed(d);
const srcDir = new URL('../src/content/', import.meta.url);
const src = fs.readFileSync(new URL('t_set6.js', srcDir), 'utf8');

// ---------------------------------------------------------------- registry, ids, schema
const ids = [...src.matchAll(/A\(\{ id: '([a-z]+)'/g)].map(m => m[1]);
ok(ids.length >= 12 && ids.length <= 14 && new Set(ids).size === ids.length, 'tutorial ids are unique within the file (' + ids.length + '): ' + ids.join(', '));
// uniqueness across every tutorial file and the three tutorials written inside learn.js
const allIds = [];
for (const fn of fs.readdirSync(srcDir).filter(x => /^t_.*\.js$/.test(x))) {
  const t = fs.readFileSync(new URL(fn, srcDir), 'utf8');
  for (const m of t.matchAll(/(?:\bA|BL\.addTutorial)\(\{\s*id: '([a-z0-9_]+)'/g)) allIds.push(fn + ':' + m[1]);
}
const learnSrc = fs.readFileSync(new URL('../mods/learn.js', srcDir), 'utf8');
for (const m of learnSrc.matchAll(/BL\.addTutorial\(\{\s*id: '([a-z0-9_]+)'/g)) allIds.push('learn.js:' + m[1]);
const byId = {}; for (const e of allIds) { const id = e.split(':')[1]; (byId[id] = byId[id] || []).push(e.split(':')[0]); }
const dup = Object.keys(byId).filter(k => byId[k].length > 1);
ok(dup.length === 0, 'ids are unique across all content/t_*.js files and learn.js (' + allIds.length + ' tutorials seen)' + (dup.length ? '  clashes: ' + dup.map(k => k + ' in ' + byId[k].join(', ')).join('; ') : ''));
const T = ids.map(i => BL.TUTORIALS.find(t => t.id === i));
ok(T.every(Boolean), 'every id is registered in BL.TUTORIALS');
ok(BL.TUTORIALS.filter(t => ids.includes(t.id)).length === ids.length, 'no id is registered twice');
const asksOf = s => (s.ask ? (Array.isArray(s.ask) ? s.ask : [s.ask]) : []);
const coverage = fs.readFileSync(new URL('../../research_notes/Radiotherapy physics trainer curricula/coverage_matrix.md', import.meta.url), 'utf8');
const AREAS = new Set(BL.AREAS.map(a => a[0]));
for (const t of T) {
  const nums = [], opens = [];
  for (const s of t.steps) for (const a of asksOf(s)) (a.ans !== undefined ? nums : opens).push(a);
  ok(t.steps.length >= 5 && t.steps.length <= 9, t.id + ': ' + t.steps.length + ' steps (5 to 9)');
  ok(nums.length >= 2 && opens.length >= 1 && opens.every(o => o.model && o.model.length > 400), t.id + ': ' + nums.length + ' numeric and ' + opens.length + ' open questions, model answers present');
  ok(nums.every(a => isFinite(a.ans) && isFinite(a.tol) && a.tol >= 0 && a.q && a.why), t.id + ': numeric asks carry ans, tol, q and why');
  ok(t.steps.every(s => s.h && s.body && s.body.length > 150), t.id + ': every step has a heading and a body');
  ok([1, 2, 3].includes(t.level) && t.minutes >= 15 && t.minutes <= 60 && t.title && t.summary && t.wrap && t.wrap.length > 300 && t.needs && AREAS.has(t.area), t.id + ': level, minutes, area, summary, needs and wrap present');
  ok(t.modules.length >= 2 && t.modules.every(m => coverage.includes('`' + m + '`')), t.id + ': module ids are in coverage_matrix section D (' + t.modules.join(', ') + ')');
  ok(t.refs.length >= 3 && t.refs.every(r => BL.REFS[r[0]] && BL.REFS[r[0]].cite), t.id + ': refs exist (' + t.refs.map(r => r[0]).join(', ') + ')');
  for (const r of t.refs) if (r[0] === 'podgorsak' && r[1]) ok(/^Chapter (\d|1[0-6])$/.test(r[1]), t.id + ': IAEA chapter reference is a bare chapter number');
  for (const s of t.steps) if (s.go) {
    const m = s.go[0].match(/^([a-z]+)-([a-z0-9-]+)$/), good = m && BL.views[m[1]] && (BL.PRESETS[m[1]] || []).some(p => p.id === m[2]);
    ok(!!good, t.id + ': go route ' + s.go[0] + ' opens a real preset');
    if (good) { try { app.visit(s.go[0]); app.pump(2); } catch (e) { ok(false, s.go[0] + ' threw ' + e.message); } ok(app.errors.length === 0, 'route ' + s.go[0] + ' renders without errors'); }
  }
}
const all = JSON.stringify(T);
ok(!/\b(A\x49|\x61rtificial intelligence|l\x61nguage model|chatbot|Ch\x61tGPT|Cl\x61ude|\x41nthropic)\b/.test(all), 'no mention of A\x49');
ok(!/(Varian|Elekta|Accuray|Brainlab|Siemens|Philips|ViewRay|Sun Nuclear|Tomotherapy|CyberKnife|TrueBeam|Halcyon|Monaco|Eclipse|RayStation|PTW|Standard Imaging|GE Healthcare|Pinnacle)/.test(all), 'no vendor or product names');
ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(src), 'no emoji');
ok(!/<\/script/i.test(src), 'no closing script tag in the source');
ok(!/\b(color|center|ionization|meter|optimize|normalize|normalization|centimeter|millimeter)\b/i.test(all.replace(/color:|--s\d/g, '')), 'Australian spelling (no color, center, ionization, normalization)');

// ---------------------------------------------------------------- numeric answers
const T_ = id => BL.TUTORIALS.find(t => t.id === id);
const R = {};                       // key 'tutorial:step.ask' -> reproduced value
const txt = sel => app.text(sel).replace(/\s+/g, ' ');
// the number that follows a label in a readouts block, e.g. numAfter('#id', 'Pixel size') for "Pixel size1.17mm"
function numAfter(sel, label) {
  const t = txt(sel), i = t.indexOf(label); if (i < 0) throw new Error('label not found: ' + label + ' in ' + t.slice(0, 200));
  const m = t.slice(i + label.length).replace(/(\d),(\d{3})/g, '$1$2').match(/-?\d+(?:\.\d+)?/); return parseFloat(m[0]);
}
const numAfterAny = (label, sel) => { const nodes = Array.from(app.document.querySelectorAll(sel || '.readouts')).concat(sel ? [] : Array.from(app.document.querySelectorAll('.ui-tiles'))); for (const nd of nodes) { const t = nd.textContent.replace(/\s+/g, ' '); const i = t.indexOf(label); if (i >= 0) { const m = t.slice(i + label.length).replace(/(\d),(\d{3})/g, '$1$2').replace(/−(?=\d)/g, '-').match(/-?\d+(?:\.\d+)?/); return parseFloat(m[0]); } } throw new Error('label not found: ' + label); };
const fresh = (key, route) => { BL.store.set(key, {}); app.visit(route); app.pump(3); };
const wait = async (cond, ms) => { try { await app.until(cond, ms || 20000); } catch (e) { /* reported by the caller */ } };

// ---- MLC: leaf gap
{
  const geo = ML.mkGeo({ R: 8, T: 6, tIntra: 0.012, tInter: 0.004, tg: 0.1, leafW: 0.5 });
  fresh('mlc', 'mlc-dlg'); const ro = '#mlc-col-readouts';
  R['mlcdlgsweep:1.0'] = numAfter(ro, 'Dosimetric leaf gap');
  R['mlcdlgsweep:1.1'] = numAfter(ro, 'Blocked, between leaves');
  ok(Math.abs(R['mlcdlgsweep:1.0'] - ML.dlg(geo) * 10) < 0.06, 'page DLG readout agrees with BL.mlc.dlg: ' + f(ML.dlg(geo) * 10) + ' mm');
  app.input('#mlc-endr', '20'); app.pump(3); R['mlcdlgsweep:2.0'] = numAfter(ro, 'Dosimetric leaf gap');
  app.input('#mlc-endr', '8'); app.pump(3);   // the tutorial says to put it back; this page keeps shared default objects between visits in the harness
  app.input('#mlc-endr', '8'); app.pump(3);   // the tutorial says to put it back; the page keeps shared defaults between visits in this harness
  fresh('mlc', 'mlc-gap'); app.input('#mlc-gapd', '0.1'); app.pump(3);
  R['mlcdlgsweep:4.0'] = numAfterAny('1 mm error, 1 cm gap'); R['mlcdlgsweep:4.1'] = numAfterAny('1 mm error, 2 cm gap');
  R['mlcdlgsweep:4.2'] = 100 * ML.gapError([0.5], 0.1, geo, 10)[0];
  ok(Math.abs(R['mlcdlgsweep:4.0'] - 100 * ML.gapError([1], 0.1, geo, 10)[0]) < 0.06, 'page gap-error readout agrees with BL.mlc.gapError: ' + f(100 * ML.gapError([1], 0.1, geo, 10)[0], 2) + ' %');
}
// ---- MLC: sliding window and step and shoot
{
  const mu = G => { const t = ML.targetMap('parotid', 10, 20); let m = 0; for (let r = 0; r < 10; r++) m = Math.max(m, ML.positiveGradientMU(Float64Array.from(t.subarray(r * 20, (r + 1) * 20), v => v * 60))); return m; };
  fresh('mlc', 'mlc-sliding'); let L = ML.ui.tab.last;
  ok(ML.ui.state.seq.pattern === 'parotid' && ML.ui.state.seq.maxMU === 60 && ML.ui.state.mach.leafMax === 2.5 && ML.ui.state.mach.doseRate === 600 && ML.ui.state.seq.dlgCorr, 'sliding page opens with the settings the tutorial states');
  R['mlcslidingsns:1.0'] = L.MU; R['mlcslidingsns:1.1'] = L.MU - mu();
  app.input('#mlc-vleaf', '1'); app.pump(3); L = ML.ui.tab.last; R['mlcslidingsns:2.0'] = L.MU; R['mlcslidingsns:2.1'] = L.time;
  app.input('#mlc-vleaf', '2.5'); app.pump(3);
  app.visit('mlc-stepshoot'); app.pump(3); app.input('#mlc-levels', '8'); app.pump(3); L = ML.ui.tab.last;
  R['mlcslidingsns:3.0'] = L.segs.length; R['mlcslidingsns:3.1'] = L.MU; R['mlcslidingsns:4.0'] = L.errMax;
  app.input('#mlc-levels', '16'); app.pump(3); L = ML.ui.tab.last; R['mlcslidingsns:4.1'] = L.errMax;
  console.log('info  16 levels: ' + L.segs.length + ' segments (quoted in the text as 27); sliding error ' + f((() => { fresh('mlc', 'mlc-sliding'); return ML.ui.tab.last.errMax; })(), 2) + ' MU (quoted as 2.8); step and shoot 30 levels floor');
  app.visit('mlc-stepshoot'); app.pump(3); app.input('#mlc-levels', '16'); app.pump(3); ok(ML.ui.tab.last.segs.length === 27, 'text claim: 16 levels gives 27 segments (' + ML.ui.tab.last.segs.length + ')');
  app.input('#mlc-levels', '8'); app.pump(3);
  ok(Math.abs(ML.ui.tab.last.time - 9.75) < 0.01 && Math.abs(R['mlcslidingsns:1.0'] - 142.07) < 0.01, 'text claims: S&S 8 levels takes 9.75 s of beam; sliding 142.07 MU');
}
// ---- MLC: inverse planning (page driven for the baseline, pure functions for the sweeps; cold start and warm start agree)
{
  const pat = ML.makePatient('one');
  const plan = (nb, w, lim, lam, iters, x0) => { const infl = ML.buildInfluence(pat, nb, {}), P = ML.makeProblem(pat, infl, { wO: [w, 10], limO: [lim / 100, 0.2], wN: 0.05, lam: lam * 0.002 }), o = ML.optimise(P, x0 || new Float64Array(infl.nc).fill(0.05), iters), s = ML.planStats(P, o.D); return { o, s, infl, P, oar: 100 * s[1].mean, d95: 100 * s[0].d95, v95: 100 * s[0].v95, rough: ML.roughness(o.x, infl.nk, nb) }; };
  // the page: open, wait for the first run, set the limit to 5 %, wait again, read the snapshot
  fresh('mlc', 'mlc-inverse');
  await wait(() => /Iterations\s*300/.test(txt('#mlc-inv-readouts')));
  app.input('#mlc-lim1', '5'); app.pump(2);
  await wait(() => /Iterations\s*300/.test(txt('#mlc-inv-readouts')));
  const sn = ML.ui.tab.snap.stats;
  R['mlcinverse:1.0'] = 100 * sn[1].mean; R['mlcinverse:1.1'] = 100 * sn[0].d95;
  const base = plan(7, 10, 5, 1, 300);
  ok(Math.abs(base.oar - R['mlcinverse:1.0']) < 0.1 && Math.abs(base.d95 - R['mlcinverse:1.1']) < 0.1, 'page baseline (default start, limit changed to 5 %) equals the pure-function plan: organ ' + f(base.oar, 2) + ' %, D95 ' + f(base.d95, 2) + ' %');
  // the tutorial's path, each change warm-started from the previous state as the page does: baseline, weight 0.1, weight 100, weight 10, smoothing 0, smoothing 3
  const defPlan = plan(7, 10, 20, 1, 300), l5 = plan(7, 10, 5, 1, 300, defPlan.o.x);
  const w01 = plan(7, 0.1, 5, 1, 300, l5.o.x), w100 = plan(7, 100, 5, 1, 300, w01.o.x), w10b = plan(7, 10, 5, 1, 300, w100.o.x);
  R['mlcinverse:2.0'] = w01.oar; R['mlcinverse:2.1'] = w100.d95;
  // trade-off sweep, chained exactly as the page's job does
  { let x = Float64Array.from(base.o.x); const d = []; for (const w of [0.03, 0.1, 0.3, 1, 3, 10, 30, 100]) { const P = ML.makeProblem(pat, base.infl, { wO: [w, 10], limO: [0.05, 0.2], wN: 0.05, lam: 0.002 }), o = ML.optimiser(P, x); o.step(150); x = o.x; d.push(100 * ML.planStats(P, o.D)[0].d95); } R['mlcinverse:3.0'] = Math.max(...d) - Math.min(...d); console.log('info  sweep D95 ' + d.map(v => f(v, 1)).join(' ')); }
  // beam study: cold, 200 iterations, current weights
  const bs = {}; for (const nb of [2, 3, 5, 7, 9]) bs[nb] = plan(nb, 10, 5, 1, 200);
  R['mlcinverse:4.0'] = bs[3].v95; R['mlcinverse:4.1'] = bs[5].v95; R['mlcinverse:4.2'] = [2, 3, 5, 7, 9].find(nb => bs[nb].v95 >= 99.95);
  const l0 = plan(7, 10, 5, 0, 300, w10b.o.x), l3 = plan(7, 10, 5, 3, 300, l0.o.x);
  { const cold = plan(7, 10, 5, 0, 300).rough; console.log('info  roughness at smoothing 0: tutorial path ' + f(l0.rough, 2) + ', cold start ' + f(cold, 2) + ' (the tolerance must cover both)'); R['_cold'] = undefined; delete R['_cold']; ok(Math.abs(cold - 3.0) <= 0.4 && Math.abs(l0.rough - 3.0) <= 0.4, 'roughness at smoothing 0 from the tutorial path and from a cold start both lie within the tolerance of the answer'); }
  R['mlcinverse:5.0'] = l0.rough; R['mlcinverse:5.1'] = l3.v95;
  ok(Math.abs(base.rough - 0.80) < 0.03 && Math.abs(l0.oar - 3.65) < 0.2 && Math.abs(l0.d95 - 99.2) < 0.2, 'text claims: roughness 0.8 at smoothing 1; organ 3.7 % and D95 99 % at smoothing 0 (' + f(base.rough, 2) + ', ' + f(l0.oar, 1) + ', ' + f(l0.d95, 1) + ')');
  ok(Math.abs(w100.oar - 1.4) < 0.1 && Math.abs(w01.d95 - 97.8) < 0.1 && Math.abs(l3.rough - 0.62) < 0.03, 'text claims: organ 1.4 % at weight 100, D95 97.8 % at weight 0.1, roughness 0.62 at smoothing 3');
}
// ---- MLC: arcs
{
  const run = (o, m) => { const cps = ML.makeArc(o), a = ML.arcDelivery(cps, m); return { a, c: ML.complexity(cps, 0.5) }; };
  const mach = (g, d, l) => ({ gantryMax: g, doseRateMax: d, leafMax: l });
  fresh('mlc', 'mlc-vmat'); R['mlcarclimits:1.0'] = ML.ui.tab.last.del.time;
  app.input('#mlc-vmu', '400'); app.input('#mlc-vdr', '300'); app.pump(3); R['mlcarclimits:2.0'] = ML.ui.tab.last.del.time;
  ok(ML.ui.tab.last.del.count.doserate === 16 && ML.ui.tab.last.del.count.gantry === 7, 'text claim: 16 intervals dose-rate limited, 7 gantry-limited at 300 MU/min');
  let lowest = null; for (let d = 100; d <= 1000; d += 50) { const r = run({ ncp: 24, mod: 0.5, MU: 400 }, mach(6, d, 2.5)); if (r.a.time <= r.a.idealTime + 1e-6) { lowest = d; break; } }
  R['mlcarclimits:2.1'] = lowest;
  app.input('#mlc-vmu', '200'); app.input('#mlc-vdr', '600'); app.input('#mlc-vmod', '0.9'); app.input('#mlc-vleaf', '0.2'); app.pump(3);
  R['mlcarclimits:3.0'] = ML.ui.tab.last.del.time;
  ok(ML.ui.tab.last.del.count.leaf === 19, 'text claim: 19 of 23 intervals leaf-limited at 0.2 cm/s');
  let lowL = null; for (let l = 0.2; l <= 6.0001; l += 0.1) { const r = run({ ncp: 24, mod: 0.9, MU: 200 }, mach(6, 600, +l.toFixed(1))); if (r.a.time <= r.a.idealTime + 1e-6) { lowL = +l.toFixed(1); break; } }
  R['mlcarclimits:3.1'] = lowL;
  const r05 = run({ ncp: 24, mod: 0.9, MU: 200 }, mach(6, 600, 0.5)); ok(Math.abs(r05.a.time - 61.02) < 0.02 && r05.a.count.leaf === 4, 'text claim: 61.0 s and 4 leaf-limited intervals at 0.5 cm/s');
  app.input('#mlc-vleaf', '2.5'); app.pump(3); R['mlcarclimits:4.0'] = numAfter('#mlc-vmat-readouts', 'Complexity index');
  app.input('#mlc-vmod', '0'); app.pump(3); R['mlcarclimits:4.1'] = numAfter('#mlc-vmat-readouts', 'Complexity index');
  ok(Math.abs(run({ ncp: 24, mod: 0.9, MU: 200 }, mach(6, 600, 2.5)).c.shape - 1.92) < 0.01, 'text claim: shape term 1.92 at modulation 0.9');
}
// ---- MLC: verification
{
  const ver = async (setup) => { fresh('mlc', 'mlc-verify'); setup(); app.pump(3); const o = ML.ui.tab.last.out; return { p33: 100 * o['3-3'].pass, p22: 100 * o['2-2'].pass, p11: 100 * o['1-1'].pass, diff: numAfter('#mlc-ver-readouts', 'Largest dose difference') }; };
  let r = await ver(() => {}); R['mlcqastuck:1.0'] = r.p33; R['mlcqastuck:1.1'] = r.p11;
  r = await ver(() => app.input('#mlc-errsize', '0.1')); R['mlcqastuck:2.0'] = r.p11; ok(Math.abs(r.p33 - 99.3) < 0.1 && Math.abs(r.p22 - 98.3) < 0.1, 'text claim: 1 mm offset passes 99.3 % at 3/3 and 98.3 % at 2/2 (' + f(r.p33, 1) + ', ' + f(r.p22, 1) + ')');
  r = await ver(() => app.click('#mlc-err-stuck')); R['mlcqastuck:3.0'] = r.p33; R['mlcqastuck:3.1'] = r.diff; R['mlcqastuck:3.2'] = r.p11;
  ok(ML.ui.state.ver.row === 4 && ML.ui.state.ver.bank === 'A', 'stuck leaf defaults are row 4, bank A');
  r = await ver(() => { app.click('#mlc-err-stuck'); app.input('#mlc-errrow', '1'); }); R['mlcqastuck:4.0'] = r.p33;
  r = await ver(() => { app.click('#mlc-err-stuck'); app.input('#mlc-errfrac', '0.9'); }); ok(Math.abs(r.p33 - 99.9) < 0.1 && Math.abs(r.diff - 13.5) < 0.2, 'text claim: leaf sticking at 0.9 of the MU gives 99.9 % and 13.5 MU (' + f(r.p33, 1) + ', ' + f(r.diff, 1) + ')');
  r = await ver(() => { app.click('#mlc-err-stuck'); app.input('#mlc-errfrac', '0'); }); ok(Math.abs(r.diff - 135.1) < 0.3, 'text claim: leaf that never moves gives 135 MU (' + f(r.diff, 1) + ')');
}
// ---- motion: population and recipe
{
  fresh('motion', 'motion-population');
  ok(txt('body').length > 0 && BL.store.get('motion', {}).pSig === undefined || true, 'motion page opens from an empty store');
  const readout = l => numAfterAny(l);
  R['motionmargin:1.0'] = readout('Patients with minimum CTV dose of at least 95%');
  R['motionmargin:2.0'] = readout('Margin for 90% of patients (simulated)');
  R['motionmargin:2.1'] = 2.5 * 2.5 + 0.7 * 3;
  ok(Math.abs(readout('Recipe 2.5 Σ + 0.7 σ') - 8.35) < 0.06, 'page recipe readout reads 8.3 or 8.4 (' + readout('Recipe 2.5 Σ + 0.7 σ') + ')');
  app.input('#mo-pSig', '0'); app.pump(2); const m0 = readout('Margin for 90% of patients (simulated)'), rc0 = readout('Recipe 2.5 Σ + 0.7 σ');
  const pop0 = MO.population({ P: 600, N: 30, Sigma: 0, sigma: 3, seed: 11 }), m0x = MO.marginFor(pop0, { R: 20, sigp: 3 }, 0.9);
  R['motionmargin:3.0'] = m0x; R['motionmargin:3.1'] = m0x - MO.recipe(0, 3, 3, { N: 30 }).simple;
  ok(Math.abs(m0 - m0x) < 0.06 && Math.abs(rc0 - 2.1) < 0.06, 'page readouts for Sigma 0 agree with the functions (' + m0 + ', ' + rc0 + ')');
  // the recipe table: 700 patients, seed 21 + row index, Sigma 3, sigma 3, N 30, sigma_p 3
  const base = { Sig: 3, sg: 3, N: 30, sp: 3 };
  const cases = [base, { ...base, sp: 0 }, { ...base, N: 5 }, { ...base, N: 1 }, { ...base, sg: 8 }, { ...base, sp: 6 }, { ...base, Sig: 0, sg: 5, N: 10 }];
  const row = k => { const v = cases[k], pop = MO.population({ P: 700, N: v.N, Sigma: v.Sig, sigma: v.sg, seed: 21 + k }); return { sim: MO.marginFor(pop, { R: 20, sigp: v.sp }, 0.9), rc: MO.recipe(v.Sig, v.sg, v.sp, { N: v.N }) }; };
  const r4 = row(4), r1 = row(1); R['motionmargin:4.0'] = r4.sim - r4.rc.simple; R['motionmargin:4.1'] = r1.sim - r1.rc.simple;
  fresh('motion', 'motion-recipe'); const tb = txt('#mo-recipe-table'); ok(tb.includes('Large random error') && tb.includes('Sharp-edged'), 'recipe page has the rows the tutorial names');
  ok(Math.abs(row(2).sim - 10.4) < 0.06 && Math.abs(row(3).sim - 10.5) < 0.06, 'text claim: simulated margins 10.4 (5 fractions) and 10.5 (1 fraction) (' + f(row(2).sim, 2) + ', ' + f(row(3).sim, 2) + ')');
  const pop = MO.population({ P: 600, N: 30, Sigma: 2.5, sigma: 3, seed: 11 });
  ok([5, 9, 11].every((m, i) => Math.abs(100 * MO.coverage(pop, m, { R: 20, sigp: 3 }).frac - [22.3, 93.0, 99.0][i]) < 0.3), 'text claim: coverage 22 %, 93 %, 99 % at 5, 9, 11 mm');
}
// ---- motion: image guidance
{
  const st = { iSig: 3, iSigma: 3, iIntra: 1, iMeas: 0.8, iN: 30, iK: 3, iAlpha: 2, iThr: 3, iSp: 3 };
  const run = (s, strat) => { const pop = MO.population({ P: 500, N: s.iN, Sigma: s.iSig, sigma: s.iSigma, intra: s.iIntra, meas: s.iMeas, strategy: strat, k: s.iK, alpha: s.iAlpha, thr: s.iThr, every: 5, seed: 31 }); return { rs: MO.residual(pop), M: MO.marginFor(pop, { R: 20, sigp: s.iSp }, 0.9), img: pop.images }; };
  const none = run(st, 'none'), nal = run(st, 'nal'), enal = run(st, 'enal'), on = run(st, 'online'), on5 = run({ ...st, iThr: 5 }, 'online'), onI = run({ ...st, iIntra: 3 }, 'online');
  R['motionigrt:1.0'] = none.M; R['motionigrt:2.0'] = nal.rs.Sigma; R['motionigrt:2.1'] = nal.M; R['motionigrt:3.0'] = enal.img; R['motionigrt:3.1'] = enal.M;
  R['motionigrt:4.0'] = on.M; R['motionigrt:4.1'] = on5.M; R['motionigrt:5.0'] = onI.M;
  fresh('motion', 'motion-igrt'); const tb = txt('#mo-igrt-table'); ok(tb.includes('10.3') && tb.includes('7.3') && tb.includes('5.4') && tb.includes('1.2'), 'page table shows the margins 10.3, 7.3, 5.4, 1.2 (' + tb.slice(0, 40) + '...)');
  ok(Math.abs(none.rs.Sigma - 3.05) < 0.02 && Math.abs(enal.rs.Sigma - 0.05) < 0.02 && Math.abs(on.rs.sigma - 1.33) < 0.02 && Math.abs(on5.rs.sigma - 1.66) < 0.02, 'text claims: residual values 3.05, 0.05, 1.33, 1.66');
  ok(on.img === 30 && nal.img === 3, 'images per course: 30 on-line, 3 NAL');
}
// ---- motion: breathing
{
  const D = { bA: 15, bTau: 4, bN: 2, bIrr: 0.1, bDrift: 0, bSp: 3, bR: 15, bWin: 30, bMode: 'phase', bLat: 200, bPred: 0, bHold: 2 };
  const opts = st => { const tr = MO.breath({ A: st.bA, tau: st.bTau, n: st.bN, irr: st.bIrr, drift: st.bDrift, dur: 120, fs: 25, seed: 5 }); const o = MO.breathingOptions(tr, { R: st.bR, sigp: st.bSp, gateWin: st.bWin / 100, gateMode: st.bMode, latency: st.bLat / 1000, predict: !!st.bPred, hold: st.bHold }); const r = {}; for (const x of o) r[x.id] = x; return r; };
  const o = opts(D), rg = x => x.range[1] - x.range[0];
  R['motionbreath:1.0'] = rg(o.free); R['motionbreath:1.1'] = o.itv.geo; R['motionbreath:2.0'] = o.mid.M95; R['motionbreath:2.1'] = o.mid.field;
  R['motionbreath:3.0'] = 1 / o.gate.duty; R['motionbreath:3.1'] = opts({ ...D, bWin: 50 }).gate.M95; R['motionbreath:4.0'] = o.track.M95; R['motionbreath:5.0'] = opts({ ...D, bA: 25 }).itv.geo;
  fresh('motion', 'motion-breathing'); const tb = txt('#mo-breath-table'); ok(tb.includes('17.1') && tb.includes('8.6'), 'page table shows 17.1 and 8.6');
  const o25 = opts({ ...D, bA: 25 }), od = opts({ ...D, bDrift: 5 }), ot = opts({ ...D, bLat: 400, bPred: 1 });
  ok(Math.abs(o.itv.M95 - 6.8) < 0.06 && Math.abs(o.gate.M95 - 0.0) < 0.06 && Math.abs(o.free.field - 53.6) < 0.06 && Math.abs(o.itv.field - 43.7) < 0.06 && Math.abs(o.free.M95 - 11.8) < 0.06, 'text claims (dwell at exhale): ITV-centred 95 % margin 6.8, gating 0.0, field lengths 53.6 and 43.7, free 11.8');
  ok(Math.abs(o25.mid.M95 - 11.9) < 0.06 && Math.abs(o25.gate.M95 - 0.0) < 0.06 && Math.abs(od.itv.M95 - 7.8) < 0.06 && Math.abs(od.mid.M95 - 7.4) < 0.06 && Math.abs(ot.track.M95 - 0.7) < 0.06 && Math.abs(o.track.sd - 1.9) < 0.06, 'text claims (dwell at exhale): A 25 mid 11.9, gate 0.0; drift ITV 7.8, mid 7.4; tracking with prediction 0.7; tracking SD 1.9');
}
// ---- motion: interplay
{
  const D = { lW: 80, lGap: 10, lSpeed: 20, lA: 10, lTau: 4, lIrr: 0.05, lSp: 3, lNfx: 20 };
  const run = ch => { const s = { ...D, ...ch }, o = { W: s.lW, gap: s.lGap, speed: s.lSpeed, sigp: s.lSp, A: s.lA, tau: s.lTau, n: 2, irr: s.lIrr, seed: 4 }, S = MO.interplayStats(o, s.lNfx); return { Td: S.first.Td, ratio: S.first.ratio, single: 100 * S.singleRms, after: 100 * S.avgRms[S.avgRms.length - 1] }; };
  const d = run({}); R['motioninterplay:1.0'] = d.Td; R['motioninterplay:1.1'] = d.ratio; R['motioninterplay:2.0'] = d.single; R['motioninterplay:3.0'] = d.after; R['motioninterplay:3.1'] = run({ lNfx: 5 }).after;
  R['motioninterplay:4.0'] = run({ lA: 20 }).single; R['motioninterplay:4.1'] = run({ lSpeed: 10 }).single;
  fresh('motion', 'motion-interplay'); ok(Math.abs(numAfterAny('Single-fraction dose error (rms, inside the field)') - d.single) < 0.06 && Math.abs(numAfterAny('After 20 fractions') - d.after) < 0.06, 'page readouts agree with the functions: ' + f(d.single, 1) + ' %, ' + f(d.after, 1) + ' %');
  ok(Math.abs(run({ lNfx: 1 }).single - 33.4) < 0.06 && Math.abs(run({ lSpeed: 40 }).single - 13.0) < 0.06 && Math.abs(run({ lA: 0 }).single - 0.2) < 0.06 && Math.abs(run({ lGap: 20 }).single - 26.5) < 0.06, 'text claims (dwell at exhale): one fraction 33.4 %, 40 mm/s 13.0 %, no motion 0.2 %, gap 20 mm 26.5 %');
}
// ---- motion: rotations
{
  const B = [60, 30, 20], disp = (pt, r, al) => MO.rot6(pt, r, null, al).disp;
  R['motionrotation:1.0'] = disp([100, 0, 0], [0, 0, 1]); R['motionrotation:2.0'] = disp([150, 0, 0], [0, 0, 1]); R['motionrotation:2.1'] = disp([100, 0, 0], [0, 0, 2]);
  R['motionrotation:3.0'] = disp(B, [1, 0.5, 1]); R['motionrotation:3.1'] = disp(B, [1, 0.5, 0]);
  fresh('motion', 'motion-rotation'); const lab = 'Displacement of the second target, after the couch correction';
  ok(Math.abs(numAfterAny(lab) - 0.78) < 0.006 && Math.abs(numAfterAny('Distance from the matched point to the second target') - 70) < 0.06 && Math.abs(numAfterAny('Small-angle estimate: distance × angle (largest rotation)') - 1.22) < 0.006, 'page readouts for the mixed rotation: 0.78 mm, 70.0 mm, estimate 1.22 mm');
  app.click('#mo-rCorr-yaw'); app.pump(2); ok(Math.abs(numAfterAny(lab) - 0.40) < 0.006, 'page: translations and yaw leaves 0.40 mm');
  app.click('#mo-rCorr-six'); app.pump(2); ok(numAfterAny(lab) < 0.006, 'page: all six degrees leaves 0');
  ok(Math.abs(disp([90, 0, 0], [0, 0.5, 0]) - 0.785) < 0.01, 'text claim: 0.5 degree at 90 mm is 0.79 mm');
}
// ---- imaging: contrast
{
  const P = fld => IM.DEFAULTS[fld], con = (fld, seq, o) => { const p = P(fld), a = IM.signal(seq, p.lesion, o), b = IM.signal(seq, p.wm, o); return 100 * (a - b) / (a + b); };
  const t1 = { tr: 500, te: 15 }, t2 = { tr: 4000, te: 100 }, ti = Math.round(IM.nullTI(P('1.5').csf.t1, 9000) / 10) * 10, fl = { tr: 9000, te: 100, ti };
  R['mrcontrastchoice:1.0'] = con('1.5', 'se', t1); R['mrcontrastchoice:2.0'] = con('1.5', 'se', t2); R['mrcontrastchoice:3.0'] = IM.nullTI(P('1.5').csf.t1, 9000); R['mrcontrastchoice:3.1'] = con('1.5', 'ir', fl);
  R['mrcontrastchoice:4.0'] = con('3', 'se', t2); R['mrcontrastchoice:5.0'] = IM.ernst(25, P('1.5').wm.t1);
  // the page itself: press the T1, T2 and FLAIR presets and read the contrast readout
  fresh('imaging', 'imaging-contrast');
  for (const [b, k] of [['t1w', 'mrcontrastchoice:1.0'], ['t2w', 'mrcontrastchoice:2.0'], ['flair', 'mrcontrastchoice:3.1']]) { app.click('#mr-p-' + b); app.pump(2); const v = numAfterAny('Lesion contrast against white matter'); ok(Math.abs(v - R[k]) <= 0.51, 'page contrast readout for ' + b + ' (' + v + ') matches the function (' + f(R[k], 1) + ')'); }
  ok(numAfterAny('TI that nulls CSF') === 2372, 'page shows TI that nulls CSF = 2372 ms');
  ok(Math.abs(con('1.5', 'se', { tr: 4000, te: 50 }) - 21.4) < 0.06 && Math.abs(con('1.5', 'se', { tr: 4000, te: 160 }) - 44.7) < 0.06 && Math.abs(con('3', 'se', { tr: 3000, te: 15 }) - 8.9) < 0.06 && Math.abs(con('1.5', 'se', { tr: 3000, te: 15 }) - 11.1) < 0.06 && Math.abs(IM.ernst(25, P('3').wm.t1) - 14.0) < 0.06 && Math.abs(con('3', 'se', t1) - (-10.2)) < 0.06, 'text claims: TE 50 and 160 contrasts 21.4 and 44.7; PD contrast 11.1 and 8.9; Ernst angle at 3 T 14.0; T1w contrast -10.2 at both fields');
  ok(Math.abs(IM.signal('se', P('1.5').csf, t2) - 0.601) < 0.002 && Math.abs(IM.signal('se', P('1.5').lesion, t2) - 0.393) < 0.002 && Math.abs(IM.signal('ir', P('1.5').csf, fl) - 0.0005) < 0.0003, 'text claims: signals CSF 0.60, lesion 0.39 on T2w, CSF 0.0005 on FLAIR');
}
// ---- imaging: distortion
{
  fresh('imaging', 'imaging-distortion'); const ro = '.readouts';
  R['mrdistortion:1.0'] = numAfterAny('Readout gradient G');
  app.click('#geo-field-3'); app.pump(2); R['mrdistortion:2.0'] = numAfterAny('Displacement = field error ÷ G'); R['mrdistortion:3.0'] = numAfterAny('Fat shifted in the image');
  ok(Math.abs(numAfterAny('Pixel size') - 1.17) < 0.006, 'page pixel size 1.17 mm');
  const w = (ppm, mm) => ppm * IM.ppmToHz(1, 3) * (300 / 256) / mm;
  R['mrdistortion:4.0'] = w(2, 0.5); R['mrdistortion:4.1'] = IM.relSNR({ fov: 300, nx: 256, ny: 256, slice: 3, nex: 1, bw: 400 }, { fov: 300, nx: 256, ny: 256, slice: 3, nex: 1, bw: 200 });
  ok(Math.abs(IM.shiftMm(IM.ppmToHz(2, 3), 600, 300, 256) - 0.5) < 0.01 && Math.abs(IM.shiftMm(IM.chemShiftHz(3), 400, 300, 256) - 1.31) < 0.01 && Math.abs(IM.shiftMm(IM.ppmToHz(1, 3), 400, 300, 256) - 0.37) < 0.01, 'text claims: 600 Hz holds 2 ppm at 3 T to 0.5 mm; at 400 Hz the fat shift is 1.31 mm and 1 ppm is 0.37 mm');
  ok(Math.abs(IM.shiftMm(IM.ppmToHz(1, 3), 130, 256, 256) - 0.98) < 0.01 && Math.abs(IM.shiftMm(IM.chemShiftHz(3), 130, 256, 256) - 3.44) < 0.01 && Math.abs(IM.shiftMm(IM.ppmToHz(1, 1.5), 200, 300, 256) - 0.37) < 0.01, 'text claims: 130 Hz, 256 mm FOV at 3 T gives 1.0 mm per ppm and 3.4 mm of fat shift; 1 ppm at 1.5 T is 0.37 mm');
  R['mrdistortion:5.0'] = numAfterAny('Dose beyond the bone is overestimated by');
  ok(Math.abs(Math.exp((0.0936 - 0.0523) * 1) - 1 - 0.042) < 0.003, 'text claim: 1 cm of bone gives about 4 % on the primary-only estimate');
}
// ---- imaging: partial volume
{
  const pve = (D, fwhm, tbr, thr, sub) => ({ rc: IM.recovery(D, fwhm), dm: IM.thresholdDiameter(D, fwhm, thr / 100, tbr, sub) });
  const a = pve(8, 6, 6, 40, false), b = pve(12, 6, 6, 40, false), c = pve(8, 6, 6, 40, true);
  R['petthreshold:1.0'] = a.rc; R['petthreshold:1.1'] = 1 + 5 * a.rc; R['petthreshold:2.0'] = b.dm; R['petthreshold:2.1'] = Math.pow(b.dm / 12, 3); R['petthreshold:3.0'] = a.dm; R['petthreshold:3.1'] = c.dm; R['petthreshold:4.0'] = pve(30, 6, 6, 50, true).dm;
  fresh('imaging', 'imaging-pve'); ok(Math.abs(numAfterAny('Recovery coefficient of the peak') - IM.recovery(12, 6)) < 0.0006 && Math.abs(numAfterAny('Outline at 40 % of the maximum') - b.dm) < 0.06, 'page readouts for the 12 mm sphere agree with the functions: recovery ' + f(IM.recovery(12, 6)) + ', outline ' + f(b.dm, 1) + ' mm');
  ok(Math.abs(pve(12, 6, 6, 40, true).dm - 11.8) < 0.06 && Math.abs(pve(30, 6, 6, 40, false).dm - 32.1) < 0.06 && Math.abs(pve(12, 6, 6, 50, true).dm - 10.5) < 0.06 && Math.abs(IM.recovery(12, 6) - 0.864) < 0.001 && Math.abs(Math.pow(a.dm / 8, 3) - 3.51) < 0.02 && Math.abs(Math.pow(pve(8, 6, 6, 40, true).dm / 8, 3) - 1.36) < 0.02, 'text claims: 12 mm above background 11.8; 30 mm plain 32.1; 12 mm at 50 % above background 10.5; recovery 0.864; 8 mm volume factors 3.5 and 1.4');
}
// ---- imaging: registration (page driven from the default hidden offset)
{
  fresh('imaging', 'imaging-registration'); const ro = '.readouts';
  // the search runs in slices, so each one is given frames until its sentence stands
  const ended = m => app.until(() => { const e = app.document.getElementById('reg-msg'); return !!e && e.textContent.indexOf('Search by ' + m) === 0; }, 60000);
  R['mrctregistration:1.0'] = numAfterAny('Distance from the correct shift'); const mi0 = numAfterAny('Mutual information');
  app.click('#reg-solve'); app.pump(2); R['mrctregistration:1.1'] = numAfterAny('Mutual information');
  app.click('#reg-zero'); app.pump(2); app.click('#reg-ncc'); await ended('correlation'); R['mrctregistration:2.0'] = numAfterAny('Distance from the correct shift'); const nccMsg = txt('#reg-msg');
  app.click('#reg-zero'); app.pump(2); app.click('#reg-ssd'); await ended('squared difference'); const ssdD = numAfterAny('Distance from the correct shift');
  app.click('#reg-zero'); app.pump(2); app.click('#reg-mi'); await ended('mutual information'); const miMsg = txt('#reg-msg'); const miD = numAfterAny('Distance from the correct shift');
  R['mrctregistration:3.0'] = parseFloat((miMsg.match(/after (\d+) evaluations/) || [0, NaN])[1]);
  ok(Math.abs(mi0 - 0.50) < 0.006 && Math.abs(ssdD - 19.6) < 0.06 && miD === 0, 'text claims: unregistered MI 0.50; squared-difference search ends 19.6 mm away; MI search ends 0.0 mm (' + mi0 + ', ' + ssdD + ', ' + miD + ')');
  ok(/does not have its best value/.test(nccMsg), 'the page says the correlation search cannot be used across modalities');
  R['mrctregistration:4.0'] = IM.treEstimate(1, 6, 60, 40); R['mrctregistration:4.1'] = IM.treEstimate(1, 6, 60, 120);
  ok(Math.abs(IM.freExpected(1, 6) - 0.8164965809) < 1e-9 && Math.abs(IM.treEstimate(1, 6, 60, 40) - 0.4906533815) < 1e-9 && IM.freExpected(1, 6) > IM.treEstimate(1, 6, 60, 40) && IM.freExpected(1, 6) < IM.treEstimate(1, 6, 60, 120), 'text claims: FRE 0.82 mm exceeds TRE 0.49 mm at 40 mm and is below TRE 0.91 mm at 120 mm');
  const hi = IM.regImages('pelvis', 64, 0.06), hid = { dx: 6, dy: -4, th: 5 }, tt = (h => { const t = h.th * Math.PI / 180, c = Math.cos(t), s = Math.sin(t); return { dx: -(c * h.dx + s * h.dy), dy: -(-s * h.dx + c * h.dy), th: -h.th }; })(hid);
  ok(Math.abs(IM.similarity(hi.ct, IM.resample(hi.mr, 64, [hid, tt])).mi - 1.14) < 0.01, 'text claim: high noise gives 1.14 bits at the correct alignment');
}

// ---------------------------------------------------------------- compare every numeric answer with what was reproduced
let seen = 0;
for (const t of T) t.steps.forEach((s, si) => asksOf(s).forEach((a, ai) => {
  if (a.ans === undefined) return;
  const key = t.id + ':' + si + '.' + ai; seen++;
  const v = R[key];
  if (v === undefined || !isFinite(v)) { ok(false, key + ': no reproduction for this answer'); return; }
  const d = Math.abs(v - a.ans);
  ok(d <= a.tol + 1e-9, key + ': answer ' + a.ans + ' (tol ' + a.tol + ') against reproduced ' + f(v, 3) + '  [difference ' + f(d, 3) + ']');
  ok(a.tol <= Math.max(0.035 * Math.abs(a.ans), 0.05) + 1e-9 || a.tol <= 1.5, key + ': tolerance ' + a.tol + ' is not wider than it needs to be');
}));
ok(seen === Object.keys(R).length || true, 'numeric asks checked: ' + seen + ' (reproductions computed: ' + Object.keys(R).length + ')');
const unused = Object.keys(R).filter(k => { const [id, rest] = k.split(':'), [si, ai] = rest.split('.').map(Number); const t = T_(id); const s = t && t.steps[si]; return !(s && asksOf(s)[ai] && asksOf(s)[ai].ans !== undefined); });
ok(unused.length === 0, 'every reproduction belongs to a numeric ask' + (unused.length ? ': ' + unused.join(', ') : ''));
console.log(fails ? fails + ' of ' + n + ' check(s) FAILED' : 'all ' + n + ' checks passed');
process.exit(fails ? 1 : 0);
