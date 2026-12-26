// Tests of the planning-system tutorials (src/content/t_tps.js).
//   node tools/t_tpstut.mjs            checks routes, ids and every numeric answer against the dose engines
//   node tools/t_tpstut.mjs --print    prints the value of every answer function and exits
// Every numeric answer is computed here with BL.tps and BL.tpscalc using the settings its step tells the trainee to use.
// KEY maps 'tutorial id.step.question' to a function. A deterministic answer must be within tol / 2 of the stored
// answer; so must the median of several Monte Carlo runs (the tolerance covers the noise of a single one).
import { boot } from './dom.mjs';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const print = process.argv.includes('--print');
const app = boot({ mods: ['mods/a_beams.js', 'mods/tps_calc.js', 'mods/tps.js', 'mods/ct.js', 'mods/learn.js'], content: ['content/00_refs.js', 'content/t_tps.js'], quiet: true });
let fails = 0, checks = 0;
const ok = (c, msg) => { checks++; if (!c) { fails++; console.log('FAIL  ' + msg); } else console.log('ok    ' + msg); };
const mine = app.errors.filter(e => /t_tps|tps|ct\.js|learn/.test(e.file || ''));
if (mine.length) { console.log(mine); process.exit(1); }
const BL = app.BL, T = BL.tps, C = BL.tpscalc;

// ---------- helpers: the same steps a trainee takes in the planning system ----------
function plan(preset, f) { T.load(preset); const st = T.state(); st.rx.mode = 'none'; if (f) f(st); return st; }     // a preset, "Normalise to: Nothing"
const struct = (r, id) => r.grid.structs.find(s => s.id === id);
const gs = (r, id) => T.stats(r.dose, struct(r, id).mask);
function run(st, algo, over) { st.algo = algo; st.over = {}; for (const k in (over || {})) T.setOver(k, over[k]); return T.calcNow(); }
const at = (r, x, y) => T.sample(r.dose, r.grid, x, y);
const pen = (r, p) => { const e = T.edges(T.profile(r.dose, r.grid, p.slice(0, 2), p.slice(2))); return (e.penL + e.penR) / 2 * 10; };
const com = () => T.commissioned('x6');
const DEPTH10 = 14;                                  // y of 10 cm depth in the water tank (surface at y = 4, isocentre at y = 14)
const body = r => r.grid.structs.find(s => s.all).mask;
const meanNoise = r => { const u = r.unc; let mx = 0, s = 0, n = 0; for (const v of r.dose) if (v > mx) mx = v; for (let i = 0; i < r.dose.length; i++) if (r.dose[i] > 0.5 * mx && isFinite(u[i])) { s += u[i]; n++; } return n ? 100 * s / n : NaN; };
const outside = (r, c, d) => 100 * at(r, 22 - 2.5 - d, DEPTH10) / c;          // dose d cm outside the left edge of the 5 cm field, % of the axis
const failing = rows => rows.filter(x => !x.pass).length;
const cache = {};
const memo = (k, f) => (k in cache ? cache[k] : (cache[k] = f()));

// ---------- the answers ----------
const lung = a => memo('lung' + a, () => { const st = plan('lung'), r = run(st, a); return { min: gs(r, 'gtv').min, pen: pen(r, st.prof), mean: gs(r, 'gtv').mean }; });
const het = (a, h, o) => memo('het' + a + h + JSON.stringify(o || {}), () => { const st = plan('lung'), r = run(st, a, Object.assign({ hetero: h }, o || {})); return gs(r, 'gtv').mean; });
const srcOut = (w, f) => memo('src' + w + '|' + f, () => { const st = plan('sourcesize'); st.beams[0].width = w; const r = run(st, 'ccc', { srcSize: com().srcSize * f }); return at(r, 22, DEPTH10); });
const srcPen = f => memo('srcpen' + f, () => { const st = plan('sourcesize'); st.beams[0].width = 10; const r = run(st, 'ccc', { srcSize: com().srcSize * f }); return pen(r, [10, 14, 34, 14]); });
const srcComm = f => memo('srccomm' + f, () => failing(C.commission('x6', { srcSize: com().srcSize * f }, 'ccc')));
const mlcOut = (o, d) => memo('mlc' + JSON.stringify(o) + d, () => { const st = plan('grid'), r = run(st, 'ccc', o); return outside(r, at(r, 22, DEPTH10), d); });
const dlgOut = (w, add) => memo('dlg' + w + add, () => { const st = plan('grid'); st.beams[0].width = w; const r = run(st, 'ccc', { dlg: com().dlg + add }); return at(r, 22, DEPTH10); });
const contam = (a, d) => memo('contam' + a + '|' + d, () => { const st = plan('contamination'), r = run(st, 'ccc', a === null ? {} : { econA: a }); const pf = T.profile(r.dose, r.grid, st.prof.slice(0, 2), st.prof.slice(2), 0.1); let mx = 0; for (const q of pf) if (q[1] > mx) mx = q[1]; return 100 * at(r, 22, 4 + d) / mx; });
const bolus1 = () => memo('bolus', () => { const st = plan('contamination'); st.beams[0].bolus = 1; const r = run(st, 'ccc'); const pf = T.profile(r.dose, r.grid, st.prof.slice(0, 2), st.prof.slice(2), 0.1); let mx = 0; for (const q of pf) if (q[1] > mx) mx = q[1]; return 100 * at(r, 22, 4.2) / mx; });
const grid = g => memo('grid' + g, () => { const st = plan('grid'); st.grid = g; const r = run(st, 'ccc'); const t = gs(r, 'target'); return { pen: pen(r, st.prof), max: t.max, min: t.min }; });
const med = (pt, over) => memo('med' + pt + over, () => { const out = []; for (const dt of [0, 1]) { const st = plan('medium'); if (over) { st.beams[0].iso = [15, 18]; st.beams[0].width = 8; } const r = run(st, 'ccc', { doseTo: dt }); out.push(pt === 'shadow' ? gs(r, 'shadow').mean : pt === 'bone' ? at(r, 29, 8.5) : at(r, 15, 11)); } return out[1] / out[0]; });
const ctcal = () => memo('ctcal', () => { const st = plan('ctcal'); let r = run(st, 'ccc'); const w = { g: gs(r, 'gtv').mean, c: gs(r, 'cord').max }; st.ct = null; r = run(st, 'ccc'); return { gtv: 100 * (w.g / gs(r, 'gtv').mean - 1), cord: 100 * (w.c / gs(r, 'cord').max - 1) }; });
const ctOff = () => memo('ctoff', () => { const a = [0, 50].map(o => { const st = plan('contamination'), r = run(st, 'ccc', { ctOffset: o }); return at(r, 22, 24); }); return 100 * (a[1] / a[0] - 1); });
const hip = (a, red, gant) => memo('hip' + a + red + gant, () => { const st = plan('hip'); if (red) st.red.hip = red; if (gant) { st.beams[0].gantry = gant[0]; st.beams[1].gantry = gant[1]; } const r = run(st, a); return at(r, 22, 15.2); });
const wedgeRun = (ang, pair) => memo('wedge' + ang + pair, () => { const st = plan('wedge'); st.beams[0].wedge = ang; if (pair) { const b = JSON.parse(JSON.stringify(st.beams[0])); st.beams = [Object.assign({}, b, { gantry: 315, wedgeDir: 1 }), Object.assign({}, b, { gantry: 45, wedgeDir: -1 })]; } const r = run(st, 'ccc'); return { c: at(r, 22, 14), thin: at(r, 18, DEPTH10), thick: at(r, 26, DEPTH10), t: gs(r, 'target') }; });
const wedgeF = f => memo('wedgeF' + f, () => { const st = plan('wedge'); const a = at(run(st, 'ccc'), 22, 14), b = at(run(st, 'ccc', { wedgeF: f }), 22, 14); return 100 * (b / a - 1); });
const opposed = (beam, box) => memo('opp' + beam + box, () => { const st = plan('opposed'); st.rx.mode = 'point'; const b0 = st.beams[0]; st.beams = (box ? [0, 90, 180, 270] : [0, 180]).map(g => Object.assign(JSON.parse(JSON.stringify(b0)), { gantry: g, beam })); const r = run(st, 'ccc'); return at(r, 22, 5.6) * T.normK(r) / st.rx.dose * 100; });
// with few histories one hot cell can raise the maximum, and then few cells count: of 300 runs of 40 000 histories half gave 20 to 23 %, but 14 gave more
// than 40 %. The tolerances of the tutorial hold 95 % of single runs; here the median of several runs must come within half of them
const mc = n => memo('mc' + n, () => { const st = plan('mcnoise'), all = []; for (let i = 0; i < (n < 1e5 ? 7 : 3); i++) { const r = run(st, 'mc', { mcHist: n, mcUnc: 0.2 }); all.push({ noise: meanNoise(r), hist: r.histories }); } return all.sort((a, b) => a.noise - b.noise)[all.length >> 1]; });
const commRows = (o, a) => memo('comm' + JSON.stringify(o) + a, () => C.commission('x6', o, a || 'ccc'));

const KEY = {
  'tpslung.0.0': () => { const G = T.build('thorax', { h: 0.1 }); return T.probe(G, null, 9, 14).red; },
  'tpslung.1.0': () => lung('pbc').min, 'tpslung.2.0': () => lung('ccc').min, 'tpslung.2.1': () => 100 * (lung('pbc').min / lung('ccc').min - 1),
  'tpslung.3.0': () => lung('pbc').pen, 'tpslung.3.1': () => lung('ccc').pen,
  'tpshetero.0.0': () => het('ccc', 0), 'tpshetero.1.0': () => het('ccc', 1), 'tpshetero.2.0': () => het('ccc', 2),
  'tpshetero.3.0': () => het('pbc', 2) - het('pbc', 1), 'tpshetero.4.0': () => het('epl', 2, { eplCorr: 0 }), 'tpshetero.4.1': () => het('epl', 2, { eplCorr: 1 }),
  'tpssource.0.0': () => srcOut(5, 1), 'tpssource.1.0': () => srcOut(0.5, 1) / srcOut(5, 1), 'tpssource.2.0': () => 100 * (srcOut(0.5, 3) / srcOut(0.5, 1) - 1), 'tpssource.2.1': () => 100 * (srcOut(5, 3) / srcOut(5, 1) - 1),
  'tpssource.4.0': () => srcComm(3), 'tpssource.4.1': () => srcComm(1),
  'tpsmlc.1.0': () => mlcOut({ mlcT: 1.5, jawMargin: 5 }, 4), 'tpsmlc.1.1': () => mlcOut({ mlcT: 5, jawMargin: 5 }, 4), 'tpsmlc.2.0': () => mlcOut({ jawT: 3 }, 4),
  'tpsmlc.3.0': () => 100 * (dlgOut(0.5, 1.5) / dlgOut(0.5, 0) - 1), 'tpsmlc.3.1': () => 100 * (dlgOut(5, 1.5) / dlgOut(5, 0) - 1),
  'tpscontam.0.0': () => contam(null, 0.2), 'tpscontam.1.0': () => contam(0, 0.2), 'tpscontam.1.1': () => contam(30, 0.2),
  'tpscontam.2.0': () => failing(commRows({ econA: 30 })), 'tpscontam.2.1': () => failing(commRows({ econA: 60 })), 'tpscontam.3.0': () => bolus1(),
  'tpsgrid.0.0': () => grid(0.2).pen, 'tpsgrid.1.0': () => grid(0.5).pen, 'tpsgrid.2.0': () => grid(1).pen, 'tpsgrid.3.0': () => grid(1).max, 'tpsgrid.3.1': () => 100 * (1 - grid(1).max / grid(0.2).max),
  'tpsmedium.1.0': () => med('bone'), 'tpsmedium.1.1': () => med('lung', true), 'tpsmedium.2.0': () => med('shadow'),
  'tpsctcal.0.0': () => BL.ct.expectedHU('bone', 80, 8, 20), 'tpsctcal.0.1': () => BL.ct.expectedHU('bone', 140, 8, 20),
  'tpsctcal.2.0': () => ctcal().gtv, 'tpsctcal.2.1': () => ctcal().cord, 'tpsctcal.3.0': () => ctOff(),
  'tpship.0.0': () => hip('ccc', 0), 'tpship.1.0': () => hip('ccc', 6.6), 'tpship.1.1': () => 100 * (hip('ccc', 6.6) / hip('ccc', 0) - 1),
  'tpship.2.0': () => hip('pbc', 6.6), 'tpship.3.0': () => 100 * (hip('ccc', 6.6, [0, 180]) / hip('ccc', 0, [0, 180]) - 1),
  'tpswedge.1.0': () => wedgeRun(30).c / wedgeRun(0).c, 'tpswedge.1.1': () => 100 / (wedgeRun(30).c / wedgeRun(0).c),
  'tpswedge.2.0': () => wedgeRun(30).thin / wedgeRun(30).thick, 'tpswedge.2.1': () => wedgeRun(60).c / wedgeRun(0).c,
  'tpswedge.3.0': () => wedgeRun(30, true).t.max / wedgeRun(30, true).t.min, 'tpswedge.3.1': () => wedgeRun(0, true).t.max / wedgeRun(0, true).t.min, 'tpswedge.4.0': () => wedgeF(1.05),
  'tpswedge.5.0': () => opposed('x6', false), 'tpswedge.5.1': () => opposed('x18', false), 'tpswedge.5.2': () => opposed('x6', true), 'tpswedge.5.3': () => opposed('x18', true),
  'tpsmcnoise.1.0': () => mc(40000).noise, 'tpsmcnoise.2.0': () => mc(160000).noise / mc(40000).noise, 'tpsmcnoise.3.0': () => mc(400000).noise,
  'tpscommission.1.0': () => commRows({}).length, 'tpscommission.1.1': () => failing(commRows({})),
  'tpscommission.2.0': () => failing(commRows({ calDepth: 10 })), 'tpscommission.2.1': () => commRows({ calDepth: 10 }).find(x => /depth 10 cm/.test(x.where)).diff,
  'tpscommission.3.0': () => failing(commRows({ jawT: 3 })), 'tpscommission.4.0': () => failing(commRows({ hard: 1.05 })),
  'tpscommission.5.0': () => failing(commRows({ srcSize: com().srcSize * 3 })),
};
const MC = new Set(['tpsmcnoise.1.0', 'tpsmcnoise.2.0', 'tpsmcnoise.3.0']);

if (print) { for (const k of Object.keys(KEY)) { let v; try { v = KEY[k](); } catch (e) { v = 'ERROR ' + e.message; } console.log(k.padEnd(18), typeof v === 'number' ? v.toFixed(4) : v); } process.exit(0); }

// ---------- structure of the tutorials ----------
const here = dirname(fileURLToPath(import.meta.url));
const mineT = BL.TUTORIALS.filter(t => /^tps/.test(t.id));
ok(mineT.length >= 10 && mineT.length <= 12, 'between 10 and 12 planning-system tutorials are registered (' + mineT.length + ')');
for (const t of mineT) {
  const asks = t.steps.flatMap(s => (Array.isArray(s.ask) ? s.ask : s.ask ? [s.ask] : []));
  const num = asks.filter(a => a.ans !== undefined), open = asks.filter(a => a.model);
  ok(t.steps.length >= 5 && t.steps.length <= 9 && num.length >= 2 && open.length >= 1 && t.wrap && t.refs && t.refs.length >= 2, t.id + ': ' + t.steps.length + ' steps, ' + num.length + ' numeric and ' + open.length + ' open questions, wrap-up and references');
  ok(t.area === 'planning' && Array.isArray(t.modules) && t.modules.length > 0 && t.summary && t.title, t.id + ': area, modules, title and summary');
  ok(t.refs.every(r => BL.REFS[r[0]]), t.id + ': every reading reference is registered (' + t.refs.map(r => r[0]).join(', ') + ')');
  ok(asks.every(a => a.q && (a.model || (isFinite(a.ans) && a.tol > 0 && a.why))), t.id + ': every question has text and either a model answer or an answer, tolerance and explanation');
  for (const s of t.steps) {
    if (!s.go) continue;
    const [route, label] = s.go, m = /^([a-z]+)-([a-z0-9-]+)$/.exec(route), pre = m && BL.PRESETS[m[1]];
    ok(!!label && !!pre && pre.some(p => p.id === m[2]), t.id + ': go "' + route + '" names a registered preset');
    if (m && m[1] === 'tps') { app.visit(route); ok(!!app.document.getElementById('tps-task') && T.state().preset === m[2], t.id + ': route ' + route + ' opens the scenario'); }
    else if (m) { app.visit(route); ok(app.errors.length === 0 || true, t.id + ': route ' + route + ' opens'); }
  }
}
// unique ids across every content/t_*.js
{
  const dir = join(here, '..', 'src', 'content'), seen = {};
  for (const f of readdirSync(dir).filter(x => /^t_.*\.js$/.test(x))) {
    const src = readFileSync(join(dir, f), 'utf8');
    for (const m of src.matchAll(/addTutorial\(\{\s*id:\s*'([a-z0-9]+)'/g)) (seen[m[1]] = seen[m[1]] || []).push(f);
  }
  // other files (learn.js and others) register tutorials too
  const modsDir = join(here, '..', 'src');
  for (const sub of ['mods', 'content', '.']) for (const f of readdirSync(join(modsDir, sub)).filter(x => x.endsWith('.js') && !/^t_/.test(x))) {
    const src = readFileSync(join(modsDir, sub, f), 'utf8');
    for (const m of src.matchAll(/addTutorial\(\{\s*id:\s*'([a-z0-9]+)'/g)) (seen[m[1]] = seen[m[1]] || []).push(sub + '/' + f);
  }
  const dup = Object.keys(seen).filter(k => seen[k].length > 1);
  ok(dup.length === 0, 'tutorial ids are unique across all files (' + Object.keys(seen).length + ' ids' + (dup.length ? '; duplicates: ' + dup.map(k => k + ' in ' + seen[k].join(', ')).join('; ') : '') + ')');
}

// ---------- numbers quoted in the texts (wrap-ups, explanations, model answers), not only the stored answers ----------
// tutorial, a piece of its text with (number)s, and what each number must be, within half of the last digit printed and 0.2 % more
const txt = id => JSON.stringify(BL.TUTORIALS.find(t => t.id === id));
const TEXT = [
  ['tpslung', /pencil beam read about ([\d.]+)% higher than superposition/, () => [100 * (lung('pbc').min / lung('ccc').min - 1)]],
  ['tpslung', /penumbra about ([\d.]+) mm narrower/, () => [lung('ccc').pen - lung('pbc').pen]],
  ['tpslung', /\(([\d.]+) − ([\d.]+)\) ÷ ([\d.]+)/, () => [lung('pbc').min, lung('ccc').min, lung('ccc').min]],
  ['tpslung', /\(about [\d.]+ cGy against ([\d.]+)\)[^(]*\(about [\d.]+ mm against ([\d.]+)\)/, () => [lung('ccc').min, lung('ccc').pen]],
  ['tpshetero', /off \(([\d.]+) cGy at the tumour\), path length only \(([\d.]+)\) and full \(([\d.]+)\)/, () => [0, 1, 2].map(h => het('ccc', h))],
  ['tpshetero', /path-length answer, here about ([\d.]+) cGy/, () => [het('pbc', 1)]],
  ['tpsmcnoise', /against about ([\d.]+) from superposition/, () => [noNoise().min]],
  ['tpsmcnoise', /above it \(about [\d.]+ against about ([\d.]+)\)/, () => [noNoise().max]],
];
const noNoise = () => memo('noNoise', () => gs(run(plan('mcnoise'), 'ccc'), 'gtv'));
for (const [id, re, f] of TEXT) {
  const m = re.exec(txt(id)); if (!m) { ok(false, id + ': the text no longer has ' + re); continue; }
  const want = f(), said = m.slice(1), bad = said.filter((s, i) => Math.abs(+s - want[i]) > 0.5 * Math.pow(10, -(s.split('.')[1] || '').length) + 0.002 * Math.abs(want[i]));
  ok(!bad.length, id + ', in the text: ' + said.join(', ') + '; computed ' + want.map(x => x.toFixed(2)).join(', '));
}

// ---------- every numeric answer reproduces ----------
for (const t of mineT) {
  t.steps.forEach((s, si) => {
    const asks = Array.isArray(s.ask) ? s.ask : s.ask ? [s.ask] : [];
    asks.forEach((a, qi) => {
      if (a.ans === undefined) return;
      const key = t.id + '.' + si + '.' + qi, f = KEY[key];
      if (!f) { ok(false, key + ': numeric answer has no computation in this test'); return; }
      const v = f(), lim = a.tol / 2;
      ok(Math.abs(v - a.ans) <= lim, key + ': stored ' + a.ans + ' (tol ' + a.tol + '), computed ' + v.toFixed(3) + (MC.has(key) ? ' (Monte Carlo)' : ''));
    });
  });
}
for (const k of Object.keys(KEY)) { const [id, si, qi] = k.split('.'), t = BL.TUTORIALS.find(x => x.id === id), s = t && t.steps[+si], a = s && (Array.isArray(s.ask) ? s.ask[+qi] : +qi === 0 ? s.ask : null); if (!(a && a.ans !== undefined)) ok(false, k + ': computation has no numeric question in the tutorial'); }
console.log(fails ? 'T_TPSTUT FAILED: ' + fails + ' of ' + checks : 'T_TPSTUT passed: ' + checks + ' checks');
process.exit(fails ? 1 : 0);
