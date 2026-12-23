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

console.log(bad ? bad + ' check(s) failed' : 'all checks passed');
process.exit(bad ? 1 : 0);
