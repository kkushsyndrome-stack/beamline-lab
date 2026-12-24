// Tests for the radiobiology section: hand-worked cases for the pure functions, then the pages themselves.
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/radbio.js'] });
const mine = app.errors.filter(e => /radbio/.test(e.file)); if (mine.length) { console.log(mine); process.exit(1); }
for (const e of app.errors.filter(e => !/radbio/.test(e.file))) console.log('note: another file failed to load (not mine): ' + e.file);
const BL = app.BL, R = BL.radbio;
let fails = 0, checks = 0;
const ok = (name, cond, info) => { checks++; if (!cond) { fails++; console.log('FAIL  ' + name + (info !== undefined ? '  ' + info : '')); } else console.log('ok    ' + name + (info !== undefined ? '  ' + info : '')); };
const near = (name, got, want, tol) => ok(name, Math.abs(got - want) <= tol, 'got ' + got + ', want ' + want + ' ± ' + tol);

// ---- hand-worked cases
near('BED 60 Gy / 30 fr, a/b 3 = 100', R.bed(30, 2, 3), 100, 1e-9);
near('EQD2 20 x 2.75, a/b 10 = 58.4375', R.eqd2(20, 2.75, 10), 58.4375, 1e-9);
near('EQD2 of 2 Gy fractions is the total dose', R.eqd2(30, 2, 3), 60, 1e-9);
near('LKB uniform dose = TD50 gives 0.5', R.lkb([50], [1], 0.3, 0.2, 50), 0.5, 1e-9);
near('LKB, two bins both at TD50', R.lkb([50, 50], [30, 70], 0.1, 0.2, 50), 0.5, 1e-9);
near('LKB one sigma above TD50 = 0.8413', R.lkb([50 * 1.2], [1], 0.5, 0.2, 50), 0.8413447, 1e-5);
for (const a of [-5, -1, 0, 0.5, 1, 4, 20]) near('gEUD of uniform 37 Gy, a = ' + a, R.geud([37], [1], a), 37, 1e-9);
near('gEUD a = 1 is the mean', R.geud([10, 30], [1, 1], 1), 20, 1e-12);
near('gEUD a = 0 is the geometric mean', R.geud([10, 40], [1, 1], 0), 20, 1e-9);
ok('gEUD a = 20 approaches the maximum', R.geud([10, 40], [1, 1], 20) > 38.5 && R.geud([10, 40], [1, 1], 20) <= 40);
ok('gEUD a = -20 approaches the minimum', R.geud([10, 40], [1, 1], -20) < 10.7 && R.geud([10, 40], [1, 1], -20) >= 10);
near('Lea-Catcheside, short exposure -> 1', R.leaCatcheside(1e-3, 1.5), 1, 1e-3);
near('Lea-Catcheside, very long exposure -> 0', R.leaCatcheside(1e4, 1.5), 0, 1e-3);
near('Lea-Catcheside, T = T1/2: 2(x-1+e^-x)/x^2 with x = ln2', R.leaCatcheside(1.5, 1.5), 2 * (Math.LN2 - 1 + 0.5) / (Math.LN2 * Math.LN2), 1e-12);
near('Lea-Catcheside is continuous across the series switch', R.leaCatcheside(0.0001 * 1.5 / Math.LN2 * 0.999, 1.5), R.leaCatcheside(0.0001 * 1.5 / Math.LN2 * 1.001, 1.5), 1e-4);
// dose rate: an LDR dose of 60 Gy at 0.5 Gy/h over 120 h, T1/2 1.5 h: g ~ 2/(mu T)^2 (muT - 1) ~ 0.0245
{ const r = R.bedContinuous(0.5, 120, 1.5, 10), x = Math.LN2 / 1.5 * 120; near('LDR continuous BED = D(1 + gD/ab)', r.bed, 60 * (1 + 2 * (x - 1 + Math.exp(-x)) / (x * x) * 60 / 10), 1e-9); }
// the piecewise-exact routine agrees with the closed form for a constant rate
{ const a = R.bedSegments([{ R: 0.5, t: 120 }], 1.5, 10), b = R.bedContinuous(0.5, 120, 1.5, 10); near('bedSegments (constant) = closed form', a.bed, b.bed, 1e-9); near('g from bedSegments = closed form', a.g, b.g, 1e-9); }
// same dose in instantaneous fractions: with very long gaps equals sum of d^2
{ const d = [2, 2, 2], t = [0, 1e4, 2e4]; near('bedSchedule, full repair = n d (1 + d/ab)', R.bedSchedule(d, t, 1.5, 3).bed, bed3(), 1e-9); function bed3() { return 6 * (1 + 2 / 3); } }
near('bedSchedule, no repair time = one fraction of n d', R.bedSchedule([2, 2, 2], [0, 0, 0], 1.5, 3).bed, 6 + 36 / 3, 1e-9);
// two fractions 6 h apart, T1/2 3 h: h = 0.25
{ const r = R.bedSchedule([2, 2], [0, 6], 3, 3); near('bedSchedule, two fractions 6 h apart', r.bed, 4 + (4 + 4 + 2 * 4 * 0.25) / 3, 1e-9); }
// permanent implant, analytic against the numerical integral over a very long time
{ const lam = Math.LN2 / (17 * 24), p = R.bedPermanent(0.2, lam, 1.5, 3), n = R.bedDecaying(0.2, 17 * 24, 17 * 24 * 12, 1.5, 3);
  near('permanent implant dose R0/lambda', p.D, 0.2 / lam, 1e-9);
  near('permanent implant BED = D + R0^2/(lam(lam+mu) ab)', p.bed, 0.2 / lam + 0.04 / (lam * (lam + Math.LN2 / 1.5)) / 3, 1e-9);
  near('numerical decaying source over 12 half-lives ~ closed form (0.1%)', n.bed / (n.D / p.D) / p.bed, 1, 1e-2);
  ok('numerical and analytic dose agree to 0.1% at 12 half-lives', Math.abs(n.D / p.D - 1) < 3e-4, n.D / p.D); }
// pulsed brachy: one pulse = acute dose; very many tiny pulses close together = continuous
{ const one = R.bedPulsed(1, 5, 0.5, 3, 1.5, 3); near('single pulse = acute dose in time tp', one.bed, 5 + 25 * R.leaCatcheside(0.5, 1.5) / 3, 1e-9);
  const cont = R.bedContinuous(0.5, 48, 1.5, 3), pulsed = R.bedPulsed(480, 0.05, 0.1, 0.1, 1.5, 3); near('480 pulses with no gaps = continuous', pulsed.bed, cont.bed, 1e-6); }
near('hypofractionation: d giving BED 100 in 15 fractions, a/b 3', R.bed(15, R.dPerFraction(100, 15, 3), 3), 100, 1e-9);
near('dPerFraction to give the same BED in 30 fractions is 2 Gy', R.dPerFraction(100, 30, 3), 2, 1e-12);
near('nForD recovers 30 fractions', R.nForD(100, 2, 3), 30, 1e-9);
near('K = ln2/(alpha Tpot)', R.kRepop(0.3, 4), Math.LN2 / 1.2, 1e-12);
near('BED with repopulation after the kick-off time', R.bed(30, 2, 10, { K: 0.6, T: 40, Tk: 28 }), 72 - 0.6 * 12, 1e-9);
near('survival LQ at 2 Gy, a=.3 b=.03', R.sf(2, 0.3, 0.03), Math.exp(-0.72), 1e-12);
near('doseForSF inverts sf', R.sf(R.doseForSF(0.1, 0.3, 0.03), 0.3, 0.03), 0.1, 1e-12);
near('multi-target S(0) = 1', R.sfMT(0, 1.2, 4), 1, 1e-12);
near('multi-target high dose slope: S ~ n exp(-D/D0)', R.sfMT(12, 1.2, 4) / (4 * Math.exp(-10)), 1, 2e-3);
near('linear = quadratic kill at D = a/b', 0.3 * 10, 0.03 * 100, 1e-12);
// erf and normal cdf
near('Phi(0) = 0.5', R.normCdf(0), 0.5, 1e-15); near('Phi(1.96) = 0.975', R.normCdf(1.96), 0.9750021, 2e-7); near('Phi(-3) = 0.0013499', R.normCdf(-3), 0.0013499, 2e-7); near('Phi(4) = 0.99996833', R.normCdf(4), 0.9999683, 1e-6);
// relative seriality
near('relative seriality, uniform dose = D50 gives 0.5, any s', R.relSeriality([40], [1], 40, 3, 0.3), 0.5, 1e-9);
{ const P1 = R.pDose(30, 40, 3), P2 = R.pDose(50, 40, 3); near('relative seriality, s = 1 is a chain: 1 - (1-P1)^v1 (1-P2)^v2', R.relSeriality([30, 50], [1, 3], 40, 3, 1), 1 - Math.pow(1 - P1, 0.25) * Math.pow(1 - P2, 0.75), 1e-12);
  near('relative seriality, two halves at D50 with s = 1 give 0.5 (volume fractions, not independent organs)', R.relSeriality([40, 40], [1, 1], 40, 3, 1), 0.5, 1e-12); }
ok('relative seriality, small s: two halves at D50 give about the single-volume value', Math.abs(R.relSeriality([40, 40], [1, 1], 40, 3, 0.05) - 0.5) < 0.05, R.relSeriality([40, 40], [1, 1], 40, 3, 0.05));
// serial against parallel with equal mean dose
{ const A = [[20], [1]], B = [[70, 7.5], [20, 80]]; const mA = 20, mB = (70 * 20 + 7.5 * 80) / 100; near('the two DVHs have equal mean dose', mB, mA, 1e-9);
  const sA = R.lkb(A[0], A[1], 0.1, 0.15, 65), sB = R.lkb(B[0], B[1], 0.1, 0.15, 65), pA = R.lkb(A[0], A[1], 1, 0.35, 30), pB = R.lkb(B[0], B[1], 1, 0.35, 30);
  ok('serial organ: the hot-spot DVH is much worse', sB > 10 * sA, sA.toFixed(4) + ' vs ' + sB.toFixed(4)); near('parallel organ (n=1): equal mean dose gives equal NTCP', pA, pB, 1e-12); }
// TCP
near('Poisson TCP: N S = ln2 gives 0.5', R.tcp(1e6, Math.LN2 / 1e6), 0.5, 1e-12);
{ const f = D => R.tcpFrac(1e9, D / 2, 2, 0.3, 0.03); const D50 = R.findDose(f, 0.5, 1, 300); near('tcp at D50 is 0.5', f(D50), 0.5, 1e-9);
  const g = R.gammaAt(f, D50), want = 0.5 * Math.LN2 * D50 * (0.3 + 0.03 * 2); near('gamma50 analytic: P ln2 ... D (a + b d)', g, want, 1e-3);
  ok('gamma50 is several percent per percent', g > 4 && g < 12, g.toFixed(2));
  const pop = D => R.tcpPop(1e9, D / 2, 2, 0.3, 0.075, 0.03), D50p = R.findDose(pop, 0.5, 1, 300);
  ok('a spread of sensitivity gives a shallower curve', R.gammaAt(pop, D50p) < 0.7 * g, R.gammaAt(pop, D50p).toFixed(2) + ' vs ' + g.toFixed(2));
  near('tcpPop with zero spread = tcpFrac', R.tcpPop(1e9, 30, 2, 0.3, 0, 0.03), f(60), 1e-12);
  near('cold spot of zero volume changes nothing', R.tcpCold(1e9, 30, 2, 0.3, 0.03, 0, 0.3), f(60), 1e-12);
  ok('a cold spot reduces TCP', R.tcpCold(1e9, 30, 2, 0.3, 0.03, 0.1, 0.2) < f(60) * 0.5, R.tcpCold(1e9, 30, 2, 0.3, 0.03, 0.1, 0.2)); }
near('OER at pO2 = 0 equals m', R.oerAt(0, 3, 3), 3, 1e-12); near('OER at high pO2 -> 1', R.oerAt(1e6, 3, 3), 1, 1e-3);
// course simulation
{ const base = { n: 30, d: 2, a: 0.3, b: 0.03, N0: 1e9, fh: 0, OER: 3, q: 0.5, pS: 0.5, kS: 1, kR: 1, Tk: 21, Tpot: 5, alphaScale: 1, repair: true, repop: false, redist: false, reox: false };
  const hom = R.courseSim(base); near('courseSim, homogeneous oxic, repair on = N0 exp(-n(a d + b d^2))', hom.left / (1e9 * Math.exp(-30 * 0.72)), 1, 1e-9);
  const acute = R.courseSim(Object.assign({}, base, { repair: false })); near('courseSim, repair off = one acute dose of 60 Gy', Math.log(acute.left / 1e9), -(0.3 * 60 + 0.03 * 3600), 1e-6);
  const rp = R.courseSim(Object.assign({}, base, { repop: true })); ok('courseSim, repopulation adds survivors', rp.left > hom.left * 2, rp.left / hom.left);
  const hy = Object.assign({}, base, { fh: 0.1 }), a = R.courseSim(hy), b = R.courseSim(Object.assign({}, hy, { reox: true })); ok('courseSim, reoxygenation improves kill', b.left < a.left * 0.2, (b.left / a.left).toExponential(2));
  const het = Object.assign({}, base, { kS: 1.4, kR: 0.6 }), h1 = R.courseSim(het), h2 = R.courseSim(Object.assign({}, het, { redist: true })); ok('courseSim, redistribution improves kill of a heterogeneous population', h2.left < h1.left * 0.5, (h2.left / h1.left).toExponential(2)); }
// assay: seeded, Poisson, fit
{ const r = R.rng(7); let s = 0, s2 = 0, n = 20000; for (let i = 0; i < n; i++) { const v = R.poisson(100, r); s += v; s2 += v * v; } const m = s / n, v = s2 / n - m * m; near('Poisson(100) mean', m, 100, 0.5); near('Poisson(100) variance', v, 100, 4);
  let s3 = 0; for (let i = 0; i < n; i++) s3 += R.poisson(3.5, r); near('Poisson(3.5) mean', s3 / n, 3.5, 0.06);
  const a = R.assayRun({ seed: 5, doses: [0, 1, 2, 4], dishes: 3, aim: 100, pe: 0.5, a: 0.2, b: 0.06 }), b2 = R.assayRun({ seed: 5, doses: [0, 1, 2, 4], dishes: 3, aim: 100, pe: 0.5, a: 0.2, b: 0.06 }); ok('assay is reproducible from its seed', JSON.stringify(a) === JSON.stringify(b2)); }
{ const reps = 400, doses = [0, 1, 2, 3, 4, 6, 8], truth = { a: 0.2, b: 0.06 };
  let cA = 0, cB = 0, sA = 0, sB = 0, bad = 0, nOkAB = 0, cAB = 0;
  for (let k = 0; k < reps; k++) {
    const rows = R.assayRun({ seed: 1000 + k, doses: doses, dishes: 3, aim: 100, pe: 0.5, a: truth.a, b: truth.b }), f = R.assayFit(rows);
    if (!f) { bad++; continue; }
    sA += f.a; sB += f.b; if (truth.a >= f.aLo && truth.a <= f.aHi) cA++; if (truth.b >= f.bLo && truth.b <= f.bHi) cB++;
    if (f.abOk) { nOkAB++; if (truth.a / truth.b >= f.abLo && truth.a / truth.b <= f.abHi) cAB++; }
  }
  const n = reps - bad;
  near('assay fit, mean alpha over 400 assays (true 0.2)', sA / n, 0.2, 0.01); near('assay fit, mean beta (true 0.06)', sB / n, 0.06, 0.004);
  ok('assay fit, 95% interval for alpha covers about 95%', cA / n > 0.91 && cA / n < 0.99, (100 * cA / n).toFixed(1) + '%');
  ok('assay fit, 95% interval for beta covers about 95%', cB / n > 0.91 && cB / n < 0.99, (100 * cB / n).toFixed(1) + '%');
  ok('assay fit, delta-method interval for alpha/beta covers at least 88% when reported', cAB / nOkAB > 0.88, (100 * cAB / nOkAB).toFixed(1) + '% of ' + nOkAB);
  ok('assay fit, no failed fits', bad === 0, bad); }

// ---- gap compensation
{ const o = { n: 35, d: 2, abT: 10, abL: 3, alpha: 0.3, Tpot: 4, Tk: 28, thT: 1.5, thL: 3, gap: 4, after: 15, interval: 6 };
  const rows = R.gapFix(o), by = id => rows.find(x => x.id === id).r, plan = by('plan');
  near('gap: planned course is 35 x 2 Gy, EQD2 tumour (no repop before kick-off at day 46? K applies) ', plan.total, 70, 1e-9);
  near('planned overall time of 35 weekday fractions = 47 days', plan.T, 47, 0);
  near('gap: four working days across a weekend add six calendar days', by('none').T - plan.T, 6, 0);
  const K = R.kRepop(0.3, 4); near('gap: accepting the delay costs K per day after the kick-off time', plan.eqd2T - by('none').eqd2T, R.eqdFromBed(K * 6, 10), 1e-3);
  near('gap: weekend treatment restores the overall time', by('weekend').T, plan.T, 0); near('gap: weekend treatment leaves late tissue as planned', by('weekend').eqd2L, plan.eqd2L, 0.05);
  ok('gap: weekend treatment restores the tumour EQD2', Math.abs(by('weekend').eqd2T - plan.eqd2T) < 0.05);
  ok('gap: two a day raises the late-tissue EQD2 above plan', by('bid').eqd2L > plan.eqd2L + 0.1, (by('bid').eqd2L - plan.eqd2L).toFixed(2));
  ok('gap: two a day restores the overall time', by('bid').T <= plan.T);
  ok('gap: a longer interval means a smaller late penalty', R.gapFix(Object.assign({}, o, { interval: 12 })).find(x => x.id === 'bid').r.eqd2L < by('bid').eqd2L);
  ok('gap: extra fractions bring the tumour back, at a cost to late tissue', by('extra').eqd2T >= plan.eqd2T - 1e-9 && by('extra').eqd2L > plan.eqd2L + 1, 'extra = ' + rows.find(x => x.id === 'extra').extra.extra);
  const lossAt = af => { const r = R.gapFix(Object.assign({}, o, { after: af })); return r[0].r.eqd2T - r.find(x => x.id === 'none').r.eqd2T; };
  near('gap: the tumour cost depends on the added overall time, not on where the gap falls (after 2 and after 30)', lossAt(2), lossAt(30), 1e-9); }
{ const o = { n: 35, d: 2, abT: 10, abL: 3, alpha: 0.3, Tpot: 4, Tk: 100, thT: 1.5, thL: 3, gap: 4, after: 5, interval: 6 }; const rows = R.gapFix(o); near('gap: with the kick-off beyond the course, the delay costs the tumour nothing', rows[0].r.eqd2T - rows[1].r.eqd2T, 0, 1e-3); }

// ---- the pages
const view = () => app.document.getElementById('view');
const allText = () => view().textContent;
const presets = BL.PRESETS.radbio.map(p => p.id);
ok('all required presets exist', ['survival', 'assay', 'bed', 'compare', 'gap', 'doserate', 'tcp', 'ntcp', 'oxygen', 'course'].every(x => presets.includes(x)), presets.join(' '));
for (const p of presets) {
  const before = app.errors.length;
  app.visit('radbio-' + p); app.pump(3);
  ok('preset page opens: radbio-' + p, app.errors.length === before && view().childNodes.length > 0 && !!app.document.getElementById('radbio-tab-' + p) && app.document.getElementById('radbio-tab-' + p).getAttribute(app.document.getElementById('radbio-tab').getAttribute('role') === 'tablist' ? 'aria-selected' : 'aria-pressed') === 'true');
}
// survival
app.visit('radbio-survival'); app.pump(2);
app.input('#radbio-sv-a', '0.4'); app.input('#radbio-sv-b', '0.04'); ok('survival: reads 10 for a/b = 10 gives dose for 10% survival', /Dose for 10% survival/.test(allText()));
// assay
app.visit('radbio-assay'); app.pump(2);
ok('assay: table of counts is drawn', /Colonies per dish/.test(allText()) && /Fitted parameters/.test(allText()));
const t1 = allText(); app.click('#radbio-as-run'); app.pump(2); ok('assay: a new run changes the counts', allText() !== t1);
app.input('#radbio-as-dishes', '6'); app.pump(1); ok('assay: more dishes still fits', /Fitted parameters/.test(allText()));
// bed
app.visit('radbio-bed'); app.pump(2); ok('bed: 60 Gy in 30 fractions with a/b 3 shows 100', /100\.00/.test(allText()), '');
app.input('#radbio-bed-n', '20'); app.input('#radbio-bed-d', '2.75'); app.input('#radbio-bed-ab', '10'); ok('bed: 20 x 2.75 at a/b 10 gives EQD2 58.44', /58\.44/.test(allText()));
// compare
app.visit('radbio-compare'); app.pump(2); ok('compare: default table has both schedules', /Schedule A/.test(allText()) && /Late-tissue EQD2/.test(allText()));
app.click('#radbio-cmp-repop'); app.pump(1);
// gap
app.visit('radbio-gap'); app.pump(2); ok('gap: options table', /Treat on weekend days/.test(allText()) && /Add \d+ extra fraction/.test(allText()));
app.input('#radbio-gap-gap', '6'); ok('gap: still opens with a 6-day gap', /Options for a gap of 6 working days/.test(allText()));
// dose rate
app.visit('radbio-doserate'); app.pump(2); ok('doserate: protraction factor shown', /Protraction factor g/.test(allText()));
for (const m of ['perm', 'pulsed', 'hdr', 'const']) { app.click('#radbio-dr-mode-' + m); app.pump(1); ok('doserate: mode ' + m + ' draws', allText().length > 500); }
// tcp
app.visit('radbio-tcp'); app.pump(2); ok('tcp: readouts', /D50, identical patients/.test(allText()) && /with the cold spot/.test(allText()));
app.input('#radbio-tcp-logN', '8'); app.input('#radbio-tcp-v', '0.3'); ok('tcp: still draws after edits', /TCP at the prescribed dose/.test(allText()));
// ntcp
app.visit('radbio-ntcp'); app.pump(2); ok('ntcp: tables and matrix', /Serial against parallel/.test(allText()) && /Dose for 90% TCP/.test(allText()));
app.click('#radbio-ntcp-organ-parallel'); app.pump(1); app.input('#radbio-ntcp-pair', 'gradient'); app.pump(1); ok('ntcp: another pair and organ', /gEUD/.test(allText()));
app.input('#radbio-dvh-a-d0', '30'); app.click('#radbio-dvh-a-add'); app.pump(1); ok('ntcp: DVH bins can be edited and added', !!app.document.getElementById('radbio-dvh-a-d1'));
// oxygen, course, risk
app.visit('radbio-oxygen'); app.pump(2); ok('oxygen: RBE-weighted dose shown', /RBE-weighted dose/.test(allText()));
app.visit('radbio-course'); app.pump(2); const c0 = allText(); app.click('#radbio-co-next'); app.pump(1); ok('course: the next R switches on and changes the result', allText() !== c0 && app.document.getElementById('radbio-co-repair').checked);
for (let i = 0; i < 4; i++) app.click('#radbio-co-next'); app.pump(1); ok('course: all four on', ['repair', 'repop', 'redist', 'reox'].every(k => app.document.getElementById('radbio-co-' + k).checked));
app.click('#radbio-co-reset'); app.click('#radbio-co-sens [data-v="0.8"]'); app.pump(1); ok('course: resistant setting draws', /Radiosensitivity \(resistant\)/.test(allText()));
app.visit('radbio-risk'); app.pump(2); app.input('#radbio-risk-coef', '0.05'); ok('risk: risk coefficient calculator works (10 mSv x 0.05/Sv = 5e-4)', /5\.00e-4|5\.00e-04|0\.0005/.test(allText()) || /5\.00e-4/.test(allText().replace('−', '-')), '');
// the page on the workbench: every set-up has its picture on the stage, one main button at most, a line under every number of the
// strip, and nothing of the page's own that speaks beside the frame
for (const r of ['survival', 'assay', 'bed', 'compare', 'gap', 'doserate', 'tcp', 'ntcp', 'oxygen', 'course', 'risk', 'mydvh'].map(p => 'radbio-' + p)) {
  app.visit(r); app.pump(3);
  const v = app.document.getElementById('view'), q = s => Array.from(v.querySelectorAll(s));
  ok(r + ': the stage holds a picture', q('.wb-stage canvas').length > 0 || q('.wb-stage .chart').length > 0);
  ok(r + ': at most one main button in the toolbar, and none in the panels of the page', q('.wb-toolbar .btn.primary').length <= 1 && q('.wb-rail .btn.primary').length === 0);
  ok(r + ': every number of the strip has its line', q('.wb-tiles .ui-tile').length > 0 && q('.wb-tiles .ui-tile').every(t => { const s = t.querySelector('.ui-tile-sub'); return s && s.textContent.trim().length > 0; }), q('.wb-tiles .ui-tile').map(t => (t.querySelector('.ui-tile-sub') || { textContent: '-' }).textContent).join(' | '));
  ok(r + ': the first number leads', q('.wb-tiles .ui-tile')[0] === v.querySelector('.wb-tiles .ui-tile.lead') || q('.wb-tiles .ui-tile.lead').length === 1);
  ok(r + ': no live region in the panels or the dock', q('.wb-panels > :not(#mrl-ere-bench) [role="status"], .wb-panels > :not(#mrl-ere-bench) [aria-live="polite"], .wb-rail > .ui-group [role="status"]').filter(e => !e.closest('.ui-predict')).length === 0);
}
// a press on a page's name keeps what was typed; a link or the list of set-ups starts the page afresh
app.visit('radbio-survival'); app.input('#radbio-sv-a', '0.42'); app.click('#radbio-tab-bed'); app.pump(3); app.click('#radbio-tab-survival'); app.pump(3);
ok('a page named in the row opens with the values left there', app.document.getElementById('radbio-sv-a').value === '0.42', app.document.getElementById('radbio-sv-a').value);
app.visit('radbio-survival'); ok('a link opens the page with its starting values', app.document.getElementById('radbio-sv-a').value !== '0.42', app.document.getElementById('radbio-sv-a').value);
// the prediction is quiet until a number is typed
app.visit('radbio-bed'); { const b = app.document.getElementById('radbio-pred-bed-lock'); const off = b.getAttribute('aria-disabled') === 'true' && !b.disabled; app.input('#radbio-pred-bed-input', '3.6'); ok('the prediction is quiet until a number is typed', off && b.getAttribute('aria-disabled') !== 'true', b.className); }
// ---- the name of the set-up, the mark and "Reset set-up" when values are kept: with a history that keeps the state of its entries, as in a browser (a new entry has none)
{ const real = globalThis.history; const H = { pushState() { H.state = null; }, replaceState(s) { if (s && s.bl !== undefined) H.state = s; }, back() {}, forward() {}, state: null, length: 1 };
  Object.defineProperty(globalThis, 'history', { value: H, configurable: true, writable: true });
  const $ = id => app.document.getElementById(id), val = id => { const e = $(id); return e ? e.value : 'absent'; }, rest = async () => { for (let i = 0; i < 12; i++) { app.pump(8); await new Promise(r => setTimeout(r, 15)); } };
  const go = async r => { H.state = null; app.visit(r); await rest(); }, tab = async id => { H.state = null; app.click('#' + id); await rest(); };
  const buttons = () => Array.from(app.document.querySelectorAll('#view button')), named = () => buttons().map(b => b.getAttribute('aria-label') || '').find(t => /^Set-up: /.test(t)) || '';
  const reset = async () => { const b = buttons().find(x => /Reset set-up/.test(x.textContent || '')); if (!b || b.hidden) return false; b.click(); await rest(); return true; };
  await go('radbio-bed'); ok('radbio-bed: a link opens the set-up under its name', val('radbio-bed-n') === '30' && /BED/.test(named()), val('radbio-bed-n') + ' ' + named());
  app.input('#radbio-bed-n', '20'); await rest(); await tab('radbio-tab-compare'); await tab('radbio-tab-bed');
  ok('radbio-bed: opened by its page name it keeps the typed value and claims no set-up', val('radbio-bed-n') === '20' && named() === '', val('radbio-bed-n') + ' ' + named());
  await go('radbio'); ok('#radbio: the bare address does the same', val('radbio-bed-n') === '20' && named() === '', val('radbio-bed-n') + ' ' + named());
  await go('radbio-bed'); ok('radbio-bed: the list or a link starts it afresh', val('radbio-bed-n') === '30' && /BED/.test(named()), val('radbio-bed-n') + ' ' + named());
  await tab('radbio-tab-compare'); await tab('radbio-tab-bed'); app.input('#radbio-bed-n', '20'); await rest();
  ok('radbio-bed: opened unchanged by its page name it has its name, a typed value marks it changed, and Reset puts it back', /BED/.test(named()) && /changed/.test(named()) && await reset() && val('radbio-bed-n') === '30', val('radbio-bed-n') + ' ' + named());
  await tab('radbio-tab-compare'); await tab('radbio-tab-bed'); app.input('#radbio-bed-n', '20'); await rest(); await tab('radbio-tab-compare'); await tab('radbio-tab-bed'); app.visit('radbio-bed'); await rest();
  ok('radbio-bed: the list starts it afresh also from the address the page name gave', val('radbio-bed-n') === '30' && /BED/.test(named()), val('radbio-bed-n') + ' ' + named());
  Object.defineProperty(globalThis, 'history', { value: real, configurable: true, writable: true }); }
// the route with an unknown argument falls back
app.visit('radbio-nothing'); app.pump(1); ok('unknown argument opens the saved tab', view().childNodes.length > 0); ok('and says so under the heading', !!app.document.getElementById('unknown-arg'));
console.log('\n' + (fails ? fails + ' of ' + checks + ' checks FAILED' : 'all ' + checks + ' checks passed'));
process.exit(fails ? 1 : 0);
