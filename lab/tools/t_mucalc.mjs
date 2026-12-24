// Tests of the monitor-unit calculator: node tools/t_mucalc.mjs
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/a_beams.js', 'mods/a_machines.js', 'mods/mucalc.js'] });
const mine = app.errors.filter(e => /mucalc|a_beams/.test(e.file));
if (mine.length) { console.log(mine.map(e => e.file + ': ' + e.error)); process.exit(1); }
const BL = app.BL, C = BL.mucalc;
let bad = 0;
const ok = (c, msg, extra) => { console.log((c ? 'ok   ' : 'FAIL ') + msg + (extra !== undefined ? '  ' + extra : '')); if (!c) bad++; };
const rel = (a, b) => 100 * (a / b - 1);

// 1. every factor at reference: MU = D / D'0
for (const id of ['x6', 'x10', 'x15']) {
  const m = BL.beams.get(id);
  for (const norm of ['TMR', 'TPR']) {
    const r = C.muSAD({ model: id, norm, d: m.cal.depth, fx: 10, fy: 10, D: 150 });
    const f = r.factors, ref = norm === 'TPR' ? 3 : -1, others = f.slice(1).filter((x, i) => i + 1 !== ref).map(x => x.val);
    const D0 = f[0].val * (norm === 'TPR' ? f[3].val : 1);   // TPR normalised at 10 cm: the reference depth carries TPR(dref, 10)
    ok(Math.abs(r.mu - 150 / D0) < 1e-6 * r.mu && others.every(v => Math.abs(v - 1) < 2e-3), id + ' ' + norm + ': all factors at reference, MU = D / D0', 'MU ' + r.mu.toFixed(3) + ', D/D0 ' + (150 / D0).toFixed(3) + ', factors ' + others.map(v => v.toFixed(4)).join(' '));
  }
}
// 2. SSD set-up at the calibration geometry
for (const id of ['x6', 'x6fff', 'x10', 'x15', 'x18', 'co60']) {
  const m = BL.beams.get(id), r = C.muSSD({ model: id, d: m.cal.depth, fx: m.cal.fs, fy: m.cal.fs, ssd: m.cal.ssd, D: 100, exact: false });
  ok(Math.abs(r.mu - 100) < 0.5, id + ': SSD set-up at calibration gives 100 MU for 100 cGy (interpolated tables)', r.mu.toFixed(3));
  const e = C.muSSD({ model: id, d: m.cal.depth, fx: m.cal.fs, fy: m.cal.fs, ssd: m.cal.ssd, D: 100, exact: true });
  ok(Math.abs(e.mu - 100) < 0.15, id + ': same, exact look-ups', e.mu.toFixed(3));
}
// 3. equivalent square and Mayneord
ok(Math.abs(C.eqSquare(10, 20) - 13.333) < 0.001, 'equivalent square of 10 x 20 is 13.3', C.eqSquare(10, 20).toFixed(3));
ok(Math.abs(C.eqAP(200, 60) - 13.333) < 0.001, '4A/P with A = 200, P = 60');
ok(C.mayneord(100, 100, 10, 1.5) === 1 && C.mayneord(100, 120, 10, 1.5) > 1, 'Mayneord factor is 1 at the same SSD and above 1 for a longer SSD at depth', C.mayneord(100, 120, 10, 1.5).toFixed(4));
{
  const m = BL.beams.get('x6'); let worst = 0;
  for (const [s, d, f2] of [[10, 10, 120], [20, 15, 130], [6, 5, 110]]) { const est = m.pdd(d, s, 100) * C.mayneord(100, f2, d, 1.5), tru = m.pdd(d, s, f2); worst = Math.max(worst, Math.abs(rel(est, tru))); }
  ok(worst < 1, 'Mayneord against the model PDD at the longer SSD, three cases, within 1%', worst.toFixed(3) + '%');
}

// 4. the two formalisms and the model
// 4a. Fixed SSD at the reference SSD, every photon model, exact look-ups: with Sp taken for the field at the normalisation depth
// the hand calculation reproduces the model's own dose; with Sp at the field at the depth of the point it was 0.13 to 0.34 % off.
{
  let worst = 0, at = '';
  for (const m of BL.beams.list().filter(x => x.kind === 'photon')) for (const fs of [4, 6, 10, 15, 20, 30]) for (const d of [3, 5, 10, 15, 20, 25]) {
    const r = C.muSSD({ model: m.id, d: d, fx: fs, fy: fs, ssd: m.ssd0, D: 100, exact: true }), iso = fs * m.sad / m.ssd0;
    const e = Math.abs(rel(r.mu, 100 / m.dose(0, 0, d, { fx: iso, fy: iso, ssd: m.ssd0 })));
    if (e > worst) { worst = e; at = m.id + ', ' + fs + ' cm, ' + d + ' cm deep'; }
  }
  ok(worst < 0.05, 'SSD hand calculation at the reference SSD within 0.05% of model.dose, every photon model, 36 set-ups each (exact look-ups)', worst.toFixed(4) + '% (' + at + ')');
}
// 4b. Random set-ups (three seeds of 20; the SSD set-up has SSD = SAD - d, 80 to 97 cm).
for (const exact of [true, false]) {
  let a = 0, b = 0, c = 0;
  for (const seed of [7, 8, 9]) for (const x of C.consistency(seed, 20, exact)) { a = Math.max(a, Math.abs(x.dSadModel)); b = Math.max(b, Math.abs(x.dSsdModel)); c = Math.max(c, Math.abs(x.dSadSsd)); }
  console.log((exact ? 'exact look-ups' : 'interpolated tables') + ': largest |difference| over 60 set-ups: SAD hand vs model.dose ' + a.toFixed(3) + '%, SSD hand vs model.dose ' + b.toFixed(3) + '%, SAD vs SSD ' + c.toFixed(3) + '%');
  if (exact) ok(b < 0.1, 'SSD hand calculation within 0.1% of model.dose at SSD 80 to 97 cm (exact look-ups)', b.toFixed(3));
  ok(a < 1 && b < 1 && c < 1, (exact ? 'exact' : 'tables') + ': SAD and SSD each within 1% of the model, and SAD vs SSD within 1%');
  if (exact) console.log('NOTE away from the reference SSD the fixed-SSD formalism takes the inverse-square factor at the fixed reference depth (the depth of maximum of 10 x 10 cm), while a large high-energy field peaks a few millimetres shallower; that, not the beam model, is the remaining ' + b.toFixed(3) + '% (it vanishes at the reference SSD, check 4a, and when the factor is taken at the field\'s own maximum).');
}
// 5. electrons
{
  let worst = 0; const r = C.rng(5);
  for (const id of ['e6', 'e9', 'e12', 'e16', 'e20']) {
    const m = BL.beams.get(id), cal = C.electrons({ model: id, cone: 10, D: 100, d: m.cal.depth });
    ok(Math.abs(cal.mu - 100) < 0.2, id + ': electron calibration geometry gives 100 MU', cal.mu.toFixed(3));
    for (let i = 0; i < 8; i++) {
      const cone = [10, 15, 20][Math.floor(r() * 3)], cx = 4 + Math.floor(r() * (cone - 5)), cy = 4 + Math.floor(r() * (cone - 5)), ssd = 100 + Math.floor(r() * 3) * 5, d = 0.5 + 0.5 * Math.floor(r() * m.quality.Rp);
      const e = C.electrons({ model: id, cone, cx, cy, ssd, d, D: 200 }); worst = Math.max(worst, Math.abs(e.diffPct));
    }
  }
  ok(worst < 1.5, 'electron hand calculation against model.dose, 40 set-ups, largest difference within 1.5%', worst.toFixed(2) + '%');
  const lv = C.electrons({ model: 'e12', cone: 10, level: 90, D: 200 });
  ok(Math.abs(lv.pdd - 90) < 0.2 && lv.depth > BL.beams.get('e12').cal.depth, 'prescription to the 90% line finds a depth where PDD = 90', lv.depth.toFixed(2) + ' cm');
}
{
  const ex = C.effSSDExercise(3, 0.003), f = C.fitEffSSD(ex.gaps, ex.M);
  ok(Math.abs(f.ssdEff / ex.trueSSD - 1) < 0.03, 'effective SSD from noisy readings recovered within 3%', f.ssdEff.toFixed(1) + ' vs ' + ex.trueSSD);
  const ex0 = C.effSSDExercise(4, 0), f0 = C.fitEffSSD(ex0.gaps, ex0.M);
  ok(Math.abs(f0.ssdEff / ex0.trueSSD - 1) < 0.01, 'noise-free readings recover the effective SSD within 1%', f0.ssdEff.toFixed(2));
}
// 6. cobalt and kV
{
  ok(Math.abs(C.decay(100, 5.27) - 50) < 1e-9, 'cobalt decays to half in one half-life');
  const c = C.cobalt({ rate0: 150, years: 5.27, D: 200, d: 5, fx: 10, fy: 10, timerErr: 0.02 });
  ok(Math.abs(c.rateToday - 75) < 1e-9 && Math.abs(c.time - (c.calcTime - 0.02)) < 1e-12, 'cobalt rate halves and the timer error is subtracted', c.time.toFixed(3) + ' min');
  const k = C.kv({ out: 200, ssdCal: 30, ssd: 30, af: 1, D: 400, timerErr: 1 / 60 });
  ok(Math.abs(k.calcTime - 2) < 1e-9 && Math.abs(k.time * 60 - 119) < 1e-6, 'kV time: 400 cGy at 200 cGy/min is 2 min, less a 1 s timer error');
}
// 7. several fields
{
  const p = C.pair({ model: 'x6', T: 20, a: 10, wA: 0.5, D: 200, fx: 10, fy: 10 });
  const dose = p.beams.reduce((s, b) => s + b.mu * b.rate, 0);
  ok(Math.abs(dose - 200) < 1e-6 && Math.abs(p.beams[0].mu - p.beams[1].mu) < 1e-9, 'pair: equal weights at the mid-plane, the two doses add to D', p.beams[0].mu.toFixed(1) + ' MU each; entrance ' + p.beams[0].entrance.toFixed(1) + ', exit ' + p.beams[0].exit.toFixed(1) + ', anterior dmax total ' + p.frontDmax.toFixed(1) + ' cGy');
  ok(p.beams[0].entrance > 0 && p.beams[0].exit > 0 && p.frontDmax > p.beams[0].entrance, 'pair: entrance, exit and combined entrance doses are positive');
  const bx = C.box({ model: 'x6', T1: 20, T2: 36, D: 200, fxA: 10, fyA: 12, fxL: 10, fyL: 12 });
  ok(Math.abs(bx.beams.reduce((s, b) => s + b.mu * b.rate, 0) - 200) < 1e-6 && bx.beams[2].mu > bx.beams[0].mu, 'box: doses add to D and the deeper lateral fields need more MU', bx.mu.map(v => v.toFixed(1)).join(', '));
}
// 8. check my plan
{
  const o = { model: 'x10', tech: 'SAD', norm: 'TMR', d: 8, fx: 12, fy: 12, D: 200 }, i = C.muSAD(o).mu;
  ok(Math.abs(C.checkPlan(Object.assign({ mu: i }, o)).pct) < 1e-9, 'check: a plan equal to the independent value shows 0%');
  const hi = C.checkPlan(Object.assign({ mu: i * 1.06 }, o)), mid = C.checkPlan(Object.assign({ mu: i * 1.04 }, o)), lo = C.checkPlan(Object.assign({ mu: i * 0.99 }, o));
  ok(hi.verdict.level === 'bad' && mid.verdict.level === 'warn' && lo.verdict.level === 'good', 'check: 6% bad, 4% warn, 1% good', hi.pct.toFixed(1) + ' ' + mid.pct.toFixed(1) + ' ' + lo.pct.toFixed(1));
}
// 9. wedge, tray, blocking, lung, off axis
{
  const base = { model: 'x6', d: 10, fx: 10, fy: 10, D: 200 }, b = C.muSAD(base).mu;
  ok(C.muSAD(Object.assign({ wedge: 45 }, base)).mu > b * 1.4, 'wedge raises MU by 1 / WF');
  ok(C.muSAD(Object.assign({ tray: 'block' }, base)).mu > b, 'tray raises MU');
  const big = Object.assign({}, base, { fx: 18, fy: 18 }), blk = Object.assign({}, big, { fe: 10 });
  ok(C.muSAD(blk).mu > C.muSAD(big).mu && C.muSAD(blk).mu < 1.2 * C.muSAD(big).mu, 'a blocked field needs more MU than the open collimator field (smaller Sp), by a few per cent', rel(C.muSAD(blk).mu, C.muSAD(big).mu).toFixed(2) + '%');
  ok(C.muSAD(Object.assign({ lung: { t: 5, rho: 0.25 } }, base)).mu < b, 'lung above the point lowers MU (less attenuation)');
  const w = Object.assign({}, base, { fx: 20, fy: 20 });
  ok(Math.abs(rel(C.muSAD(Object.assign({ x: 5 }, w)).mu, C.muSAD(w).mu)) < 3, 'an off-axis point 5 cm out in a flat beam needs about the same MU', rel(C.muSAD(Object.assign({ x: 5 }, w)).mu, C.muSAD(w).mu).toFixed(2) + '%');
}
// 10. generated problems reproduce their own answers
{
  let n = 0, worst = 0, fail = false;
  for (const cat of C.CATS.map(c => c[0])) for (const level of [1, 2, 3]) for (let seed = 1; seed <= 40; seed++) {
    const P = C.problem(seed, cat, level); n++;
    const re = C.recompute(P), er = Math.abs(re / P.answer - 1);
    worst = Math.max(worst, er);
    if (!(isFinite(P.answer) && P.answer > 0) || er > 0.003 || !C.accept(P, P.answer) || !P.stem || !P.steps.length) { ok(false, 'problem ' + cat + ' L' + level + ' seed ' + seed, 'answer ' + P.answer + ' recomputed ' + re); fail = true; break; }
    if (C.accept(P, P.answer * 1.03) && !(P.unit === 'MU' && P.answer * 0.03 <= 1)) { ok(false, 'a 3% wrong answer was accepted in ' + cat); fail = true; break; }
  }
  if (!fail) ok(true, n + ' generated problems: worked solution reproduces the answer', 'worst ' + (100 * worst).toFixed(3) + '%');
  const a = C.problem(12, 'sad', 2), b2 = C.problem(12, 'sad', 2); ok(a.stem === b2.stem && a.answer === b2.answer, 'the same seed gives the same problem');
}

// 11. user interface
const tabs = ['databook', 'calc', 'multi', 'electrons', 'timers', 'practice', 'check', 'limits'];
for (const t of tabs) { app.visit('mu'); app.click('#mu-tab-' + t); ok(app.document.getElementById('view').childNodes.length > 0 && app.errors.filter(e => /mucalc/.test(e.file)).length === 0, 'tab ' + t + ' opens'); }
for (const p of BL.PRESETS.mu) { app.visit('mu-' + p.id); ok(app.errors.filter(e => /mucalc/.test(e.file)).length === 0, 'preset #mu-' + p.id + ' opens'); }
app.visit('mu-sad'); app.input('#mu-d', '12'); app.input('#mu-D', '300');
{ const txt = app.text('#mu-eq'); ok(/MU = D/.test(txt), 'calculator writes the equation', txt); }
app.click('#mu-tech-SSD'); app.input('#mu-ssd', '115'); ok(/F/.test(app.text('#mu-eq')), 'SSD 115 shows the Mayneord factor in the equation', app.text('#mu-eq'));
app.visit('mu-practice'); app.click('#mu-prnext');
{
  const stem = app.text('#mu-prstem'); ok(stem.length > 20, 'practice problem shown', stem.slice(0, 80));
  const P = C.problem(C.state.prSeed, C.state.prCat, C.state.prLevel); app.input('#mu-pranswer', String(P.answer)); app.click('#mu-prcheck');
  ok(/Correct/.test(app.text('#mu-prverdict')), 'a correct answer is accepted in the page', app.text('#mu-prverdict'));
  ok(C.state.prRes[P.cat].ok >= 1, 'the result is recorded');
}
app.visit('mu-check'); app.input('#mu-ckmu', '250'); ok(/Above|Between|Within/.test(app.text('#mu-ckverdict')), 'check page gives a verdict', app.text('#mu-ckverdict'));
app.visit('mu-electrons'); ok(app.text('#mu-eeq').length > 5, 'electron equation shown'); app.click('#mu-effcheck'); ok(/SSD\(eff\)/.test(app.text('#mu-effres')), 'effective SSD exercise answers');
app.visit('mu-databook'); app.click('#mu-copy');

// 12. your own beam data (upgrade)
{
  const m = BL.beams.get('x6'), dref = m.cal.depth, DEPS = [1.5, 3, 5, 10, 15, 20], FSS = [4, 6, 10, 15, 20];
  const rowsFor = (q, k) => { const r = []; for (const d of DEPS) for (const s of FSS) r.push([d, s, q === 'PDD' ? m.pdd(d, s, m.ssd0) * k : q === 'TMR' ? m.tpr(d, s) / m.tpr(dref, s) * k : m.tpr(d, s) * k]); return r; };
  const fac = FSS.map(s => [s, m.sc(s), m.sp(s)]);
  let r = C.buildUserBook({ quantity: 'TMR', depthRows: rowsFor('TMR', 1), factorRows: fac }); ok(r.ok && r.book.DEP.length === 6 && r.book.FS.length === 5 && r.book.hasSc && r.book.hasSp, 'a complete TMR table and Sc and Sp are accepted');
  r = C.buildUserBook({ quantity: 'PDD', depthRows: rowsFor('TMR', 1) }); ok(!r.ok && /ratios/.test(r.error), 'ratios given as a PDD are refused with the reason', r.error);
  r = C.buildUserBook({ quantity: 'TMR', depthRows: rowsFor('PDD', 1) }); ok(!r.ok && /percentages/.test(r.error), 'percentages given as a TMR are refused', r.error);
  r = C.buildUserBook({ quantity: 'TMR', depthRows: rowsFor('TMR', 1).filter((x, i) => i % 7 !== 3) }); ok(r.ok && r.book.filled > 0 && r.warnings.some(w => /filled/.test(w)), 'a few empty cells are filled and the trainee is told (' + (r.book && r.book.filled) + ')');
  r = C.buildUserBook({ quantity: 'TMR', depthRows: rowsFor('TMR', 1).filter((x, i) => i % 2 === 0) }); ok(!r.ok, 'a table with too many empty cells is refused', r.error);
  r = C.buildUserBook({ quantity: 'TMR', factorRows: [[4, 0.4, 0.9], [10, 1, 1]] }); ok(!r.ok && /near 1/.test(r.error), 'an Sc of 0.4 is refused');
  r = C.buildUserBook({ quantity: 'TMR', factorRows: [[4, 0.95, 0.96], [10, 1.05, 1.04], [20, 1.1, 1.06]] }); ok(r.ok && r.warnings.some(w => /normalise/.test(w)), 'Sc and Sp that are not 1.000 at 10 cm are flagged');
  r = C.buildUserBook({ quantity: 'TMR', depthRows: [[3, 10, 0.9]] }); ok(!r.ok, 'one cell is not a table');
  r = C.buildUserBook({}); ok(!r.ok, 'nothing in, nothing out');
  // the calculator uses the trainee's numbers instead of the model
  const o = { model: 'x6', norm: 'TMR', d: 10, fx: 10, fy: 15, D: 200 };
  const base = C.muSAD(o);
  C.setMine(rowsFor('TMR', 1.05), fac, 'TMR', 'test');
  const a = C.muSAD(Object.assign({ mine: C.mine.book }, o));
  ok(a.mineInfo && a.mineInfo.used.indexOf('TMR') >= 0 && a.mineInfo.used.indexOf('Sc') >= 0 && a.mineInfo.fell.length === 0, 'the factors used come from the loaded tables', JSON.stringify(a.mineInfo));
  ok(Math.abs(a.mu / base.mu - 1 / 1.05) < 0.004, 'a TMR table 5% higher than the model needs 5% fewer MU', (a.mu / base.mu).toFixed(4) + ' against ' + (1 / 1.05).toFixed(4));
  const tr = []; C.muSAD(Object.assign({ mine: C.mine.book, trace: tr }, o)); ok(tr.some(t => t.mine && t.name === 'TMR'), 'the look-up trace marks the values read from the trainee data');
  C.setMine(rowsFor('PDD', 1), [], 'PDD', 'test'); const b = C.muSAD(Object.assign({ mine: C.mine.book }, o));
  ok(b.mineInfo.fell.indexOf('TMR') >= 0 && b.mineInfo.fell.indexOf('Sc') >= 0, 'a PDD table cannot serve an isocentric TMR calculation: the model is used and said to be');
  const c2 = C.muSSD({ model: 'x6', d: 10, fx: 10, fy: 10, ssd: 100, D: 200, mine: C.mine.book }); ok(c2.mineInfo.used.indexOf('PDD') >= 0, 'the same PDD table serves a fixed-SSD calculation');
  ok(C.muSAD(Object.assign({ mine: C.mine.book, exact: true }, o)).mineInfo === null, 'exact mode ignores the trainee data');
  // the sample data and the page
  const dep = C.sampleMine('x6', 'TMR'), fc = C.sampleFactors('x6'); C.setMine(dep.rows, fc.rows, 'TMR', 'sample');
  const s1 = C.muSAD(Object.assign({ mine: C.mine.book }, o)); ok(Math.abs(s1.mu / base.mu - 1) < 0.01, 'the synthetic sample is within 1% of the model (' + (100 * (s1.mu / base.mu - 1)).toFixed(2) + '%)');
  ok(C.machItems(BL.beams.list().filter(x => x.kind === 'photon')).map(g => g.group).join('|').indexOf('Varian TrueBeam') > 0, 'the beam picker items are grouped by vendor and machine');
  app.visit('mu-sad'); ok(/TrueBeam 6 MV/.test(app.text('#mu-mbeam')) && /not affiliated/.test(app.text('#mu-machnote')), 'the rail has the grouped beam picker and the notice');
  // the line under the list is the chosen beam's, also right after another choice
  { const tpr = id => 'TPR20,10 ' + BL.beams.get(id).quality.tpr2010.toFixed(3), l0 = app.text('#mu-beaminfo'), l1 = (app.input('#mu-mbeam', 'x6fff'), app.text('#mu-beaminfo')), l2 = (app.input('#mu-mbeam', 'x6'), app.text('#mu-beaminfo'));
    ok(tpr('x6') !== tpr('x6fff') && l0.includes(tpr('x6')) && l1.includes(tpr('x6fff')) && l2.includes(tpr('x6')), 'the line under the beam list gives the data of the beam that is chosen now', [l0, l1, l2].join(' | ')); }
  C.state.mine = true; app.click('#mu-tab-databook'); app.click('#mu-tab-calc');
  ok(!!app.document.getElementById('mu-minecmp') && /\d/.test(app.text('#mu-mine-diff')), 'with the trainee data on, the calculator shows them against the model');
  ok(/Monitor units\s*[\d.]+/.test(app.text('#mu-tiles')), 'the headline MU is a tile above the tabs');
  C.state.book = 'mine'; app.click('#mu-tab-databook'); ok(!!app.document.getElementById('mu-minetable'), 'the data book page shows the loaded tables');
  app.click('#mu-mineclear'); ok(C.mine.book === null && !C.state.mine, 'Clear my data removes them');
}


// 12b. what a trainee reads from the data book gives the accepted answer, and practice counts what was worked out
{
  const $ = q => app.document.querySelector(q), txt = q => ($(q) ? $(q).textContent.replace(/\s+/g, ' ').trim() : ''), st = C.state;
  // the electron problems, worked from their words and the printed tables only (three decimals, straight lines between the rows)
  { const r3 = x => +x.toFixed(3), at = (xs, ys, v) => { let i = 1; while (i < xs.length - 1 && xs[i] < v) i++; return ys[i - 1] + (v - xs[i - 1]) / (xs[i] - xs[i - 1]) * (ys[i] - ys[i - 1]); }, off = [];
    for (const cat of ['electron', 'electronext']) for (const level of [1, 2, 3]) for (let seed = 1; seed <= 300; seed++) {
      const P = C.problem(seed, cat, level), t = P.stem, m = BL.beams.list().find(b => b.name === P.model), cone = +/with a (\d+)/.exec(t)[1], c = /and a (\d+) × (\d+) cm cut-out/.exec(t), ssd = +/SSD (\d+) cm/.exec(t)[1], D = +/(\d+) cGy is/.exec(t)[1];
      const pd = /depth dose of this cut-out at that depth is ([\d.]+)%/.exec(t) || /to the (\d+)% depth-dose line/.exec(t), E = [4, 5, 6, 7, 8, 9, 10, 12, 15, 20].filter(e => e <= cone), dm = m.cal.depth;
      const cof = at(E, E.map(e => r3(m.scp(e) / m.scp(cone))), C.eqSquare(+c[1], +c[2])), mu = D / (r3(m.scp(cone)) * cof * pd[1] / 100 * Math.pow((m.cal.ssd + dm) / (ssd + dm), 2));
      if (!C.accept(P, mu)) off.push([cat, level, seed, mu.toFixed(1), P.answer.toFixed(1)].join(' '));
    }
    ok(!off.length, 'electron problems: the printed cone and cut-out factors with the depth dose of the problem give the accepted answer, 1800 problems', off.length + ' refused ' + off.slice(0, 2).join('; ')); }
  { BL.store.reset(); app.visit('home'); app.visit('mu'); app.input('#mu-book', 'elec'); app.pump(2); const m = BL.beams.get(st.eBeam);
    ok($('#mu-bookcut') && txt('#mu-bookcut').includes((m.scp(8) / m.scp(15)).toFixed(3)) && /10 × 10 cm only/.test(txt('#view')), 'the electron data book has the cut-out factors for each cone and says what its depth dose is for'); }
  // blocked fields that can exist
  { let imp = 0; for (let seed = 1; seed <= 1000; seed++) { const t = C.problem(seed, 'blocked', 1).stem, A = +/area of (\d+)/.exec(t)[1], p = +/perimeter of (\d+)/.exec(t)[1], q = /collimator is (\d+) × (\d+)/.exec(t); if (A > p * p / (4 * Math.PI) || A > q[1] * q[2]) imp++; } ok(imp === 0, 'blocked fields: no area larger than its perimeter or its collimator allows', String(imp)); }
  // practice: one problem counts once, and not after its solution
  const tried = () => Object.values(st.prRes).reduce((n, r) => n + r.n, 0), answer = () => app.input('#mu-pranswer', String(C.problem(st.prSeed, st.prCat, st.prLevel).answer));
  BL.store.reset(); BL.missions.reset(); C.streak.n = 0; app.visit('home'); app.visit('mu-practice'); app.click('#mu-prnext');
  answer(); app.click('#mu-prcheck'); app.click('#mu-prcheck'); app.click('#mu-prcheck'); ok(tried() === 1 && C.streak.n === 1 && /does not count/.test(txt('#mu-prverdict')), 'practice: the same problem checked three times counts once', tried() + ' tried, ' + C.streak.n + ' in a row');
  app.click('#mu-prnext'); app.click('#mu-prshow'); answer(); app.click('#mu-prcheck'); ok(tried() === 1 && C.streak.n === 0 && /Correct/.test(txt('#mu-prverdict')), 'practice: after "Show the solution" the problem does not count, and the row starts again', tried() + ' tried, ' + C.streak.n + ' in a row');
  { const seed = st.prSeed; app.visit('home'); app.visit('mu-practice'); answer(); app.click('#mu-prcheck'); ok(st.prSeed === seed && tried() === 1, 'practice: nor when the page is left and opened again');
    app.click('#mu-prlevel-2'); app.click('#mu-prlevel-1'); ok(st.prSeed !== seed && !st.prShown, 'practice: another level and back gives a new problem'); app.click('#mu-prshow'); const s2 = st.prSeed; BL.missions.start('mu-practice'); app.pump(3); ok(st.prSeed !== s2, 'practice: nor does the start of the challenge bring a shown problem back'); BL.missions.stop(); }
  // the verdict shows a difference it speaks of
  app.visit('home'); app.visit('mu-practice'); app.input('#mu-prcat', 'cobalt'); { const P = C.problem(st.prSeed, 'cobalt', st.prLevel), v = (P.answer * 1.012).toFixed(3); app.input('#mu-pranswer', v); app.click('#mu-prcheck'); const t = txt('#mu-prverdict'), n = /answer is ([\d.]+) min; you entered ([\d.]+)\./.exec(t); ok(n && n[1] !== n[2] && !/1 MU/.test(t), 'a cobalt time just outside 1% reads as two different numbers', t); }
  // the effective SSD: no answer waits in the box, and none counts once the fit is known
  BL.store.reset(); BL.missions.reset(); BL.store.set('mucalc', { effGuess: 90, effSeed: 1 }); app.visit('home'); BL.missions.start('mu-effssd'); app.pump(3); const eff = () => BL.missions.state('mu-effssd').stars || 0;
  ok($('#mu-effguess').value === '', 'effective SSD: the box opens empty, also with an older visit in the store', $('#mu-effguess').value); app.click('#mu-effcheck'); ok(eff() === 0 && !/Your answer/.test(txt('#mu-effres')), 'effective SSD: Show the fit without an answer completes nothing', String(eff()));
  const fitNow = () => { const e = C.effSSDExercise(st.effSeed); return C.fitEffSSD(e.gaps, e.M).ssdEff.toFixed(1); };
  app.input('#mu-effguess', fitNow()); app.click('#mu-effcheck'); ok(eff() === 0, 'effective SSD: the fit typed back does not count'); app.click('#mu-effnew'); ok($('#mu-effguess').value === '', 'effective SSD: new readings empty the box'); app.input('#mu-effguess', fitNow()); app.click('#mu-effcheck'); ok(eff() === 3, 'effective SSD: an answer before the fit counts', String(eff())); BL.missions.stop();
  // a set-up shows the calculation of its title
  { const lone = {}, mix = []; const mu = () => txt('#mu-tile-mu'); for (const p of ['sad', 'ssd', 'blocked', 'extended', 'wedge']) { BL.store.reset(); app.visit('home'); app.visit('mu-' + p); lone[p] = mu(); }
    for (const p of Object.keys(lone)) { BL.store.reset(); app.visit('home'); app.visit(p === 'wedge' ? 'mu-sad' : 'mu-wedge'); app.input('#mu-tray', 'block'); app.input('#mu-lungt', '5'); app.input('#mu-x', '3'); app.input('#mu-y', '2'); app.input('#mu-dist', '110'); app.visit('mu-' + p); if (mu() !== lone[p]) mix.push(p + ': ' + mu() + ' for ' + lone[p]); }
    ok(!mix.length, 'a photon set-up leaves nothing of the calculation before it', mix.join('; ')); }
  // the plan check has a control for every value it uses
  BL.store.reset(); app.visit('home'); app.visit('mu-sad'); app.input('#mu-lungt', '5'); app.input('#mu-dist', '105'); app.click('#mu-tab-check'); ok(['#mu-lungt', '#mu-lungrho', '#mu-y', '#mu-x', '#mu-dist', '#mu-norm'].every(q => $(q)) && $('#mu-lungt').value === '5' && $('#mu-dist').value === '105', 'the plan check shows the lung, the off-axis values and the distance it calculates with');
  // the wedge list: None is an open field
  BL.store.reset(); app.visit('home'); app.visit('mu-sad'); { const a = txt('#mu-tile-check'); app.input('#mu-wedge', '45'); app.input('#mu-wedge', '0'); ok(txt('#mu-tile-check') === a && /\d%/.test(a) && !/0 degree wedge/.test(txt('#mu-factors')), 'a wedge chosen and taken away leaves an open field', txt('#mu-tile-check')); }
  // the wedge prediction answers a changed guess too
  { const wait = () => new Promise(r => setTimeout(r, 5)); app.input('#mu-predict-wedge-input', '50'); app.click('#mu-predict-wedge-lock'); app.pump(2); await wait(); const a = txt('#mu-predict-wedge-result'); app.click('#mu-predict-wedge-lock'); app.pump(2); await wait(); app.input('#mu-predict-wedge-input', '80'); app.click('#mu-predict-wedge-lock'); app.pump(2); await wait(); const b = txt('#mu-predict-wedge-result'); ok(/You said 50/.test(a) && /You said 80/.test(b), 'the wedge prediction: a guess after Change is answered as well', b.slice(0, 60)); }
  // the switch for keeping data: only a copy on the device turns it on
  { BL.store.reset(); C.clearMine(); app.visit('home'); app.visit('mu-sad'); BL.importer.remember('mu-mine', { kind: 'table', name: 'x', columns: [], rows: [], depthRows: [[5, 10, 0.9], [10, 10, 0.7]], factorRows: [], quantity: 'PDD' }, false); app.visit('home'); app.visit('mu-sad');
    ok(C.mine.keep === false && !$('#mu-minekeep').checked, 'data in memory only does not turn on "Keep my data on this device"'); C.clearMine(); BL.importer.forget('mu-mine'); }
  // Copy table: the trainee's own tables, or a word that there is none
  { const copied = [], c0 = BL.copy; BL.copy = t => { copied.push(t); }; app.visit('home'); app.visit('mu-databook'); app.input('#mu-book', 'mine'); app.click('#mu-copy'); ok(!copied.length, 'Copy table with nothing loaded leaves the clipboard alone'); C.setMine(C.sampleMine('x6', 'PDD').rows, C.sampleFactors('x6').rows, 'PDD', 'sample'); app.input('#mu-book', 'pdd'); app.input('#mu-book', 'mine'); app.click('#mu-copy'); ok(copied.length === 1 && /Your PDD table\n/.test(copied[0]) && copied[0].split('\n').length > 20 && /\t/.test(copied[0]), 'and with tables loaded it copies them', String(copied[0]).slice(0, 40)); BL.copy = c0; C.clearMine(); }
  // the four-field box says how wide its lateral fields are
  BL.store.reset(); app.visit('home'); app.visit('mu'); app.click('#mu-tab-multi'); app.click('#mu-kind-box'); app.input('#mu-pfx', '18'); app.input('#mu-pfy', '15'); ok(/18\.0 × 15\.0/.test(txt('#mu-fieldtable')) && /12\.0 × 15\.0/.test(txt('#mu-fieldtable')) && /never wider than 12 cm/.test(txt('#view')), 'the four-field box shows the size of every field');
  BL.store.reset(); app.visit('home'); ok(app.errors.filter(e => /mucalc/.test(e.file)).length === 0, 'these checks leave no error');
}

// 13. the page on the workbench: one frame, named pictures and controls, the strip, the set-ups
{
  const $ = q => app.document.querySelector(q), $$ = q => Array.from(app.document.querySelectorAll(q)), txt = q => ($(q) ? $(q).textContent.replace(/\s+/g, ' ').trim() : '');
  const sent = []; app.window.history.replaceState = (st, t, u) => { sent.push(String(u)); };     // the addresses the page writes
  const routes = ['mu'].concat(BL.PRESETS.mu.map(p => 'mu-' + p.id)); let dup = [], refs = [], bare = [], pics = [], lead = [], subs = [];
  BL.store.reset();
  const look = r => {
    const ids = $$('#view [id]').map(e => e.id); dup = dup.concat(ids.filter((x, i) => ids.indexOf(x) !== i).map(x => r + ' ' + x));
    for (const e of $$('#view [aria-controls], #view [aria-labelledby], #view [aria-describedby]')) for (const a of ['aria-controls', 'aria-labelledby', 'aria-describedby']) for (const id of String(e.getAttribute(a) || '').split(' ').filter(Boolean)) if (!app.document.getElementById(id)) refs.push(r + ' ' + a + ' ' + id);
    for (const e of $$('#view input, #view select')) if (!e.getAttribute('aria-label') && !e.getAttribute('aria-labelledby') && !e.closest('label') && !(e.id && $('#view label[for="' + e.id + '"]'))) bare.push(r + ' ' + e.id);
    const c = $('#mu-canvas'); if (!c || c.getAttribute('tabindex') !== '0' || !/Calculation geometry/.test(c.getAttribute('aria-label') || '') || txt('#mu-canvas-state').length < 12) pics.push(r);
    for (const t of $$('#mu-tiles .ui-tile')) if (!/\S/.test((t.querySelector('.sub, .ui-tile-sub') || { textContent: '' }).textContent)) subs.push(r + ' ' + t.textContent.slice(0, 30));
    if (/^mu(-sad|-ssd|-blocked|-extended|-wedge|-electrons)$/.test(r) && !/^(Read-outs)?\s*Monitor units/i.test(txt('#mu-tiles'))) lead.push(r + ' ' + txt('#mu-tiles').slice(0, 30));
  };
  for (const r of routes) { app.visit(r); app.pump(2); look(r); }
  app.visit('mu'); for (const t of tabs) { app.click('#mu-tab-' + t); app.pump(2); look('tab ' + t); }
  ok(!dup.length, 'every page: no id twice', dup.slice(0, 4).join('; ')); ok(!refs.length, 'every page: no ARIA reference to a missing id', refs.slice(0, 4).join('; ')); ok(!bare.length, 'every page: every control has a name', bare.slice(0, 4).join('; '));
  ok(!pics.length, 'every page: the picture is a Tab stop with a name and the set-up as its description', pics.join('; ')); ok(!subs.length, 'every page: every tile keeps its sub line', subs.slice(0, 4).join('; ')); ok(!lead.length, 'the lead tile is the monitor units on every page that calculates them', lead.join('; '));
  // the data book leads with what its table holds, at the depth the dashed line marks
  { const m = BL.beams.get('x6'), bad = []; BL.store.reset(); app.visit('home'); app.visit('mu-sad'); app.input('#mu-d', '10'); app.click('#mu-tab-databook');
    const want = { pdd: m.pdd(10, 10, m.ssd0).toFixed(1) + '%', tmr: (m.tpr(10, 10) / m.tpr(m.cal.depth, 10)).toFixed(3), tpr: '1.000', sc: 'side of ' + C.eqSquare(C.state.fx, C.state.fy).toFixed(1), oar: '', acc: C.WEDGES[60].toFixed(3), elec: '', mine: '' };
    for (const k of Object.keys(want)) { app.input('#mu-book', k); app.pump(2); const t = txt('#mu-tile-book'), subs = $$('#mu-tiles .ui-tile').every(e => /\S/.test((e.querySelector('.sub, .ui-tile-sub') || { textContent: '' }).textContent)); if (!t || !subs || t.replace(/\s/g, '').indexOf(want[k].replace(/\s/g, '')) < 0 || $('#mu-tile-mu')) bad.push(k + ': ' + t); }
    ok(!bad.length, 'the data book leads with the value of its own table, not with monitor units', bad.join('; ')); app.input('#mu-book', 'pdd'); }
  // the beam of the picture: one scale, straight edges from the top edge of the pane, the divergence true above and below the surface
  { const side = C.sideView, off = [];
    for (const [w, h] of [[300, 260], [343, 300], [485, 400], [700, 520], [1100, 700]]) for (const g of [{ ssd: 90, d: 10, fx: 10 }, { ssd: 100, d: 1.5, fx: 4 }, { ssd: 100, d: 30, fx: 40 }, { ssd: 93, d: 7, fx: 10, wedge: 60, tray: true }, { ssd: 110, d: 2.5, fx: 6, cone: 10, gap: 10, electron: true }, { ssd: 80, d: null, fx: 10 }]) {
      const V = side(w, h, g, 12), up = V.half(V.top - 20) - V.half(V.top - 40), down = V.half(V.top + 40) - V.half(V.top + 20), true1 = 20 * g.fx / 2 / g.ssd, z = V.half(V.top) * 2 / V.k, foot = V.half(0) > 1 ? 0 : 1;
      if (!(Math.abs(up - down) < 1e-9 && Math.abs(up - true1) < 1e-9 && Math.abs(z - g.fx) < 1e-9 && V.half(0) >= 1 && (V.k * (g.d || 0)) <= V.bot - V.top && V.top - V.gap * V.k >= V.jaw && (!g.tray || V.yt < V.top) && !foot)) off.push([w, h, JSON.stringify(g), up, down].join(' '));
    }
    ok(!off.length, 'the beam is drawn true: the same divergence above and below the surface, to one scale, from the top edge', off.slice(0, 2).join(' | ')); }
  // the difference from the model stands for an open field without a tray
  { BL.store.reset(); app.visit('home'); app.visit('mu-sad'); const t = txt('#mu-tile-check'); ok(/\d\.\d%/.test(t) && /^Difference from the model/.test(t), 'an open field shows its difference from the model', t);
    app.visit('mu-wedge'); ok(!/\d\.\d%/.test(txt('#mu-tile-check')), 'and a wedged field shows none', txt('#mu-tile-check')); }
  // Back: the values shown are the set-up's of the address; what was changed on one set-up is kept when a page is left and gone back to
  { BL.store.reset(); app.visit('home'); app.visit('mu-wedge'); app.visit('mu-ssd'); const kind = BL.navKind; const was = [C.state.tech, C.state.wedge]; BL.navKind = () => 'back'; app.visit('mu-wedge');
    ok(was.join() === 'SSD,0' && C.state.tech === 'SAD' && C.state.wedge === 45, 'Back from one photon set-up to another shows the values of the one gone back to', C.state.tech + ' ' + C.state.wedge);
    BL.navKind = kind; app.input('#mu-d', '13'); app.visit('mu-databook'); BL.navKind = () => 'back'; app.visit('mu-wedge'); ok(C.state.d === 13 && C.state.wedge === 45, 'and Back from another page keeps the changed values', String(C.state.d)); BL.navKind = kind; }
  // practice where the dock is a sheet: the question stands on paper, first under the read-outs, and nothing is offered as Run
  { const tier = BL.ui.tier; for (const t of ['compact', 'medium', 'wide']) { BL.ui.tier = () => t; app.visit('home'); app.visit('mu-practice'); app.pump(3); const q = $('#mu-prstem'), paper = !!(q && q.closest('.wb-panels')), first = $('.wb-panels') && $('.wb-panels').querySelector('.ui-panel'), P = BL.ui.workbenchNow().primary();
      ok(t === 'wide' ? !paper && !!q : paper && first && first.contains(q) && !P && $$('#mu-pranswer').length === 1, 'practice at ' + t + ': ' + (t === 'wide' ? 'the question stands in the dock beside the picture' : 'the question is the first panel and there is no Run'), String(P && P.id)); }
    BL.ui.tier = tier; app.visit('home'); }
  // a control that builds its page again still marks the set-up as changed
  { const seen = []; BL.store.reset(); for (const [route, q] of [['mu-electrons', '#mu-emode-level'], ['mu-sad', '#mu-norm-TPR']]) { app.visit('home'); app.visit(route); app.pump(8); let on = null; const c = BL.ui.workbenchNow().wb.chips, f = c.setChanged; c.setChanged = v => { on = v; return f.call(c, v); }; BL.ui.workbenchNow().snapNow(); app.fire(q, 'pointerdown', { button: 0 }); app.click(q); app.pump(8); if (on !== true) seen.push(route); }
    ok(!seen.length, 'a choice that builds the page again marks the set-up as changed', seen.join()); app.visit('home'); }
  app.visit('home'); app.visit('mu-sad'); app.input('#mu-d', '13'); app.click('#mu-tab-check'); ok(sent[sent.length - 1] === '#mu-check', 'a page picked from the row writes its address', sent[sent.length - 1]);
  app.click('#mu-tab-calc'); ok(C.state.d === 13 && sent[sent.length - 1] === '#mu-sad', 'and keeps the values');
  ok($$('#view .notice, #view .ui-notice').filter(e => /not affiliated/.test(e.textContent)).length === 1, 'the machine notice stands once');
  for (const cat of C.CATS.map(c => c[0])) { const P = C.problem(3, cat, 2); ok(!!P.show && !/[\d.]*undefined|NaN/.test(P.show.words) && P.show.words.indexOf(String(P.answer.toFixed(1))) < 0, 'practice picture for ' + cat + ': drawn from the problem, without the answer', P.show.words.slice(0, 70)); }
  app.visit('mu-nonsense'); ok(/nonsense/.test(txt('#view')), 'an unknown set-up is said'); app.visit('home');
  ok(app.errors.filter(e => /mucalc/.test(e.file)).length === 0, 'the frame checks leave no error');
}

console.log(bad ? bad + ' check(s) failed' : 'all checks passed');
process.exit(bad ? 1 : 0);
