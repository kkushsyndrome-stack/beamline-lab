// Tests of the uncertainty and statistics section: node tools/t_uncert.mjs
// Pure functions are checked against known values or analytic limits; pages are opened and driven through the DOM stand-in.
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/uncert.js'], quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, S = BL.stats, U = BL.uncert;
let fails = 0, passes = 0;
function ok(name, cond, detail) { if (cond) passes++; else fails++; console.log((cond ? 'ok    ' : 'FAIL  ') + name + (detail !== undefined ? '   ' + detail : '')); }
function near(name, got, want, tol) { ok(name, Math.abs(got - want) <= tol, 'got ' + (+got).toPrecision(7) + ', want ' + want + ' (tol ' + tol + ')'); }
const rel = (a, b) => Math.abs(a - b) / Math.abs(b);

// ---------------------------------------------------------------- 1. distributions
near('normal 97.5% point', S.normalInv(0.975), 1.959964, 1e-5);
near('normal CDF at 1', S.normalCdf(1), 0.8413447, 1e-6);
near('normal 99.5% point', S.normalInv(0.995), 2.575829, 1e-5);
near('t, 9 d.o.f., 97.5% point', S.tInv(0.975, 9), 2.262157, 1e-5);
near('t, 1 d.o.f., 97.5% point', S.tInv(0.975, 1), 12.7062, 1e-3);
near('t, 30 d.o.f., 97.5% point', S.tInv(0.975, 30), 2.042272, 1e-5);
near('t, 4 d.o.f., 99.5% point', S.tInv(0.995, 4), 4.604095, 1e-4);
near('chi-square, 4 d.o.f., 95% point', S.chi2Inv(0.95, 4), 9.487729, 1e-5);
near('chi-square, 1 d.o.f., 95% point', S.chi2Inv(0.95, 1), 3.841459, 1e-5);
near('chi-square, 10 d.o.f., 5% point', S.chi2Inv(0.05, 10), 3.940299, 1e-5);
near('F, (3,10), 95% point', S.fInv(0.95, 3, 10), 3.708265, 1e-4);
near('F, (5,20), 99% point', S.fInv(0.99, 5, 20), 4.1027, 1e-3);
near('Poisson CDF P(k<=3 | 2.5)', S.poissonCdf(3, 2.5), 0.7575761, 1e-6);
near('Poisson pmf P(k=4 | 4)', S.poissonPmf(4, 4), 0.1953668, 1e-6);
near('log-gamma(10) = ln 9!', S.lgamma(10), Math.log(362880), 1e-10);
near('t CDF is symmetric', S.tCdf(-1.3, 7) + S.tCdf(1.3, 7), 1, 1e-12);
let worst = 0;
for (const nu of [1, 2, 3, 5, 10, 40]) for (const p of [0.6, 0.9, 0.975, 0.999]) worst = Math.max(worst, Math.abs(S.tCdf(S.tInv(p, nu), nu) - p));
ok('t inverse round trip over a grid', worst < 1e-10, 'worst error ' + worst.toExponential(1));
worst = 0; for (const k of [1, 3, 7, 20]) for (const p of [0.01, 0.5, 0.95]) worst = Math.max(worst, Math.abs(S.chi2Cdf(S.chi2Inv(p, k), k) - p));
ok('chi-square inverse round trip', worst < 1e-10, worst.toExponential(1));
const gar = S.poissonCI(10, 0.95); near('exact Poisson interval for 10 counts, lower', gar[0], 4.795389, 1e-4); near('exact Poisson interval for 10 counts, upper', gar[1], 18.390356, 1e-3);

// ---------------------------------------------------------------- 2. samplers
{
  const R = S.rng(42), a = []; for (let i = 0; i < 200000; i++) a.push(R.n());
  near('normal sampler mean', S.mean(a), 0, 0.01); near('normal sampler variance', S.variance(a), 1, 0.015);
  for (const mu of [0.7, 4.5, 9.9, 10.1, 37, 400]) {
    const b = []; for (let i = 0; i < 100000; i++) b.push(R.poisson(mu));
    ok('Poisson sampler mean and variance, mu = ' + mu, rel(S.mean(b), mu) < 0.01 && rel(S.variance(b), mu) < 0.03, S.mean(b).toFixed(3) + ' / ' + S.variance(b).toFixed(3));
  }
  // chi-square goodness of fit of the sampler against the exact pmf (mu = 37)
  const N = 200000, cnt = {}; for (let i = 0; i < N; i++) { const k = R.poisson(37); cnt[k] = (cnt[k] || 0) + 1; }
  let chi = 0, bins = 0; for (let k = 20; k <= 56; k++) { const e = N * S.poissonPmf(k, 37); chi += Math.pow((cnt[k] || 0) - e, 2) / e; bins++; }
  ok('Poisson sampler fits the pmf', chi < S.chi2Inv(0.999, bins - 1), 'chi2 = ' + chi.toFixed(1) + ' for ' + (bins - 1) + ' d.o.f.');
  const t5 = []; for (let i = 0; i < 100000; i++) t5.push(R.t(5)); near('t sampler variance, nu = 5', S.variance(t5), 5 / 3, 0.1);
  ok('seeded generator repeats', S.rng(5).n() === S.rng(5).n() && S.rng(5).n() !== S.rng(6).n());
}

// ---------------------------------------------------------------- 3. the formula parser
{
  const f = (s, v, names) => { const p = U.formula(s, names); return p.ok ? p.fn(v || []) : NaN; };
  near('precedence', f('2 + 3 * 4'), 14, 1e-12); near('unary minus and power: -2^2', f('-2^2'), -4, 1e-12); near('right-associative power', f('2^3^2'), 512, 1e-12);
  near('power of a negative', f('2^-1'), 0.5, 1e-12); near('sqrt, ln, exp', f('sqrt(16) + ln(exp(2)) + log(1000)'), 9, 1e-12);
  near('named inputs', f('x * y - z / 2', [3, 4, 6], ['x', 'y', 'z']), 9, 1e-12);
  near('unicode operators', f('6 × 3 ÷ 2 − 1'), 8, 1e-12); near('pi and e', f('pi + e'), Math.PI + Math.E, 1e-12);
  near('equation with a left-hand side', f('D = 2 * x', [5], ['x']), 10, 1e-12);
  near('scientific notation', f('1.5e-3 * 2000'), 3, 1e-12);
  ok('names the output', U.formula('MU = 3').name === 'MU');
  ok('rejects an unknown name', !U.formula('x + q', ['x']).ok && /q/.test(U.formula('x + q', ['x']).error));
  ok('rejects a missing bracket', !U.formula('(1 + 2').ok); ok('rejects a trailing operator', !U.formula('1 +').ok);
  ok('rejects an unknown function', !U.formula('system(1)').ok);
  for (const bad of ['process.exit(1)', 'constructor', '1; 2', 'a.b', '(()=>1)()', 'globalThis']) ok('never evaluates code: ' + bad, !U.formula(bad, []).ok);
}

// ---------------------------------------------------------------- 4. the budget
const mkIn = (sym, x, dist, a, extra) => Object.assign({ sym: sym, x: x, type: 'B', dist: dist, a: a, rel: false, n: '', nu: '', c: '' }, extra || {});
{
  near('rectangular: a / sqrt 3', U.stdUnc(mkIn('x', 1, 'rect', 0.3)).u, 0.3 / Math.sqrt(3), 1e-12);
  near('triangular: a / sqrt 6', U.stdUnc(mkIn('x', 1, 'tri', 0.3)).u, 0.3 / Math.sqrt(6), 1e-12);
  near('U-shaped: a / sqrt 2', U.stdUnc(mkIn('x', 1, 'u', 0.3)).u, 0.3 / Math.SQRT2, 1e-12);
  near('normal quoted at k = 2', U.stdUnc(mkIn('x', 1, 'norm2', 0.3)).u, 0.15, 1e-12);
  near('relative entry', U.stdUnc(mkIn('x', 200, 'norm', 0.5, { rel: true })).u, 1, 1e-12);
  const tA = U.stdUnc({ sym: 'x', x: 10, type: 'A', a: 0.2, n: 4 }); near('type A: s / sqrt n', tA.u, 0.1, 1e-12); ok('type A degrees of freedom n - 1', tA.nu === 3);
  // linear: y = 2a + 3b, independent: u = sqrt(4 ua^2 + 9 ub^2)
  const lin = U.budget({ eq: 'y = 2*a + 3*b', cover: 0.95, inputs: [mkIn('a', 1, 'norm', 0.1), mkIn('b', 2, 'norm', 0.2)] });
  near('linear equation: combined u', lin.uc, Math.sqrt(4 * 0.01 + 9 * 0.04), 1e-8); near('linear equation: c_a', lin.rows[0].c, 2, 1e-6); near('linear equation: c_b', lin.rows[1].c, 3, 1e-6);
  near('all-infinite d.o.f. gives k = 1.96', lin.k, 1.959964, 1e-5); ok('shares add to 1', Math.abs(lin.rows[0].share + lin.rows[1].share - 1) < 1e-12);
  // a product: relative uncertainties add in quadrature; derivative is numerical
  const pr = U.budget({ eq: 'R = a * b / c', cover: 0.95, inputs: [mkIn('a', 4, 'norm', 0.04), mkIn('b', 5, 'norm', 0.1), mkIn('c', 2, 'norm', 0.03)] });
  near('product: relative u from the numerical derivative', pr.uc / pr.y, Math.sqrt(0.01 ** 2 + 0.02 ** 2 + 0.015 ** 2), 1e-7);
  // Welch-Satterthwaite against a hand calculation
  const ws = U.budget({ eq: 'y = a + b', cover: 0.95, inputs: [{ sym: 'a', x: 1, type: 'A', a: 0.2, n: 5 }, { sym: 'b', x: 1, type: 'A', a: 0.1, n: 10 }] });
  const u1 = 0.2 / Math.sqrt(5), u2 = 0.1 / Math.sqrt(10), uc = Math.sqrt(u1 * u1 + u2 * u2), nu = Math.pow(uc, 4) / (Math.pow(u1, 4) / 4 + Math.pow(u2, 4) / 9);
  near('Welch-Satterthwaite d.o.f.', ws.nuEff, nu, 1e-6); near('expanded uncertainty uses t at floor(nu_eff)', ws.k, S.tInv(0.975, Math.floor(nu)), 1e-9);
  const ov = U.budget({ cover: 0.95, inputs: [mkIn('a', 1, 'norm', 0.1, { c: 4 })] }); near('no equation: y = sum c x, own sensitivity coefficient', ov.y, 4, 1e-12);
  ok('bad equation is reported, not thrown', !U.budget({ eq: 'y = a +', cover: 0.95, inputs: [mkIn('a', 1, 'norm', 0.1)] }).ok);
  // worked budgets all evaluate; each is labelled typical and each input is editable (has a number)
  for (const id of Object.keys(U.BUDGETS)) {
    const m = U.cloneModel(id), g = U.budget(m);
    ok('worked budget evaluates: ' + id, g.ok && g.uc > 0 && g.U > 0, g.ok ? 'y = ' + g.y.toPrecision(5) + ', u_c = ' + g.uc.toPrecision(3) + ' (' + (100 * g.uc / Math.abs(g.y)).toFixed(2) + '%)' : g.error);
  }
  // the reference-dosimetry budget by hand: the dominant terms are N and kQ
  const rd = U.budget(U.cloneModel('refdos')); const top = rd.rows.slice().sort((a, b) => b.share - a.share)[0].sym; ok('reference dosimetry: the calibration coefficient or kQ dominates', top === 'N' || top === 'kQ', top);
}

// ---------------------------------------------------------------- 5. Monte Carlo propagation
{
  const lin = { eq: 'y = a + 2*b - c', cover: 0.95, inputs: [mkIn('a', 10, 'norm', 0.3), mkIn('b', 5, 'norm', 0.2), mkIn('c', 3, 'norm', 0.1)] };
  const g = U.budget(lin), mc = U.mc(lin, 400000, 5);
  ok('linear equation: GUM and Monte Carlo agree on u', rel(mc.sd, g.uc) < 0.005, g.uc.toFixed(5) + ' vs ' + mc.sd.toFixed(5)); near('linear equation: Monte Carlo mean', mc.mean, g.y, 4 * g.uc / Math.sqrt(400000));
  ok('linear equation: GUM interval validated by Monte Carlo (JCGM 101 test)', U.validate(g, mc).agree, JSON.stringify(U.validate(g, mc)));
  near('linear equation: skewness near zero', mc.skew, 0, 0.02);
  const mc2 = U.mc(lin, 20000, 5), mc3 = U.mc(lin, 20000, 5), mc4 = U.mc(lin, 20000, 6); ok('same seed, same result; other seed, other result', mc2.mean === mc3.mean && mc2.mean !== mc4.mean);
  // rectangular input: a/sqrt(3) as the Monte Carlo standard deviation, and the U-shaped and triangular inputs
  for (const [d, div] of [['rect', Math.sqrt(3)], ['tri', Math.sqrt(6)], ['u', Math.SQRT2]]) { const m = U.mc({ eq: 'y = a', inputs: [mkIn('a', 0, d, 1)] }, 300000, 9); near('sampled ' + d + ' distribution has sd a / ' + div.toFixed(3), m.sd, 1 / div, 0.004); }
  // non-linear: y = x^2, x = 0.5 +- 0.5 -> the law of propagation (u = 0.5) and the true sd (0.606) differ
  const sq = { eq: 'y = x^2', cover: 0.95, inputs: [mkIn('x', 0.5, 'norm', 0.5)] }, gs = U.budget(sq), ms = U.mc(sq, 300000, 3);
  ok('strongly non-linear: GUM u = 0.5 while Monte Carlo sd is clearly larger', rel(ms.sd, gs.uc) > 0.15, 'GUM ' + gs.uc.toFixed(3) + ', MC ' + ms.sd.toFixed(3) + ' (analytic 0.612)'); near('x^2 of N(0.5, 0.5): analytic sd', ms.sd, Math.sqrt(2 * 0.5 ** 4 + 4 * 0.25 * 0.25), 0.01);
  ok('strongly non-linear: GUM interval is rejected', !U.validate(gs, ms).agree); ok('strongly non-linear: result is skewed', ms.skew > 1);
  const iv = U.cloneModel('inv2'), gi = U.budget(iv), mi = U.mc(iv, 200000, 4); ok('inverse-square case: interval not validated and mean above the estimate', !U.validate(gi, mi).agree && mi.mean > gi.y + 0.05, 'mean ' + mi.mean.toFixed(3));
  const h1 = U.histogram(mc.sorted, 50); near('histogram integrates to 1 (less the 0.1% in the clipped tails)', h1.density.reduce((s, d) => s + d * h1.w, 0), 1, 2.5e-3);
}

// ---------------------------------------------------------------- 6. repeated readings
{
  const rd = U.readings, a = [20.01, 19.98, 20.03, 20.00, 19.99, 20.02, 20.01, 19.97, 20.00, 20.02], A = rd.analyse(a);
  near('mean', A.sum.mean, 20.003, 1e-9); near('standard error', A.sum.se, S.sd(a) / Math.sqrt(10), 1e-12); near('t interval half-width', (A.sum.hi - A.sum.lo) / 2, 2.262157 * A.sum.se, 1e-6);
  near('Grubbs critical value, n = 10, alpha = 0.05 (two-sided)', S.grubbs([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 0.05).crit, 2.290, 0.001);
  near('Grubbs critical value, n = 20', S.grubbs(Array.from({ length: 20 }, (_, i) => i), 0.05).crit, 2.709, 0.001);
  ok('no outlier in clean readings', !A.grubbs.outlier);
  const gen = rd.generate({ n: 10, mean: 20, cv: 0.15, drift: 0, outlier: true, seed: 7 }), B = rd.analyse(gen); ok('an injected bad reading is found by Grubbs', B.grubbs.outlier && B.grubbs.index === 6, 'index ' + B.grubbs.index + ', G = ' + B.grubbs.G.toFixed(2));
  ok('and by the Tukey fences', B.tukey.indexOf(6) >= 0);
  ok('readings are reproducible from the seed', rd.generate({ n: 10, mean: 20, cv: 0.15, drift: 0, outlier: false, seed: 3 }).join() === rd.generate({ n: 10, mean: 20, cv: 0.15, drift: 0, outlier: false, seed: 3 }).join());
  ok('readings needed for a standard error: (CV / target)^2', rd.nForSE(0.15, 0.05) === 9, String(rd.nForSE(0.15, 0.05)));
  const n95 = rd.nForCI(0.2, 0.1, 0.95); ok('readings for an interval half-width use t (18), not 1.96 (16)', n95 === 18 && Math.ceil(Math.pow(1.96 * 0.2 / 0.1, 2)) === 16, 'n = ' + n95);
  // coverage of the 95% t interval, by simulation
  const R = S.rng(77); let hit = 0; const T = 4000; for (let i = 0; i < T; i++) { const x = []; for (let k = 0; k < 5; k++) x.push(R.n()); const s = S.summary(x); if (s.lo <= 0 && s.hi >= 0) hit++; }
  near('coverage of the t interval, n = 5', hit / T, 0.95, 0.012);
  let hitz = 0; const R2 = S.rng(78); for (let i = 0; i < T; i++) { const x = []; for (let k = 0; k < 5; k++) x.push(R2.n()); const m = S.mean(x), se = S.sd(x) / Math.sqrt(5); if (Math.abs(m) <= 1.96 * se) hitz++; }
  ok('the normal factor 1.96 under-covers for n = 5', hitz / T < 0.90, (hitz / T).toFixed(3));
}

// ---------------------------------------------------------------- 7. counting statistics
{
  const C = U.counting, r = C.net(1250, 60, 300, 120); near('gross rate', r.rg, 1250 / 60, 1e-12); near('net rate', r.net, 1250 / 60 - 2.5, 1e-12);
  near('uncertainty of the net rate', r.u, Math.sqrt(1250 / 3600 + 300 / 14400), 1e-12);
  // optimal division of a fixed time: the analytic ratio sqrt(rg / rb) is the minimiser
  const rg = 20, rb = 5, T = 100, ropt = C.optimalRatio(rg, rb), fopt = ropt / (1 + ropt); let best = 1, bf = 0; for (let f = 0.01; f < 0.995; f += 0.001) { const u = C.netAt(rg, rb, T, f); if (u < best) { best = u; bf = f; } }
  near('optimal share of the time on the gross count (analytic against a scan)', fopt, bf, 0.002);
  // Currie
  const cu = C.currie(100, 0.05, 0.05, 1); near('Currie critical level, B = 100, equal times: 2.33 sqrt(B)', cu.Lc, 23.26, 0.01); near('Currie detection limit: 2.71 + 4.65 sqrt(B)', cu.Ld, 2.71 + 4.65 * 10, 0.1);
  const c0 = C.currie(0, 0.05, 0.05, 1); near('Currie detection limit with no background: 2.71', c0.Ld, 2.706, 0.01);
  // Monte Carlo check of the false-positive and detection rates implied
  const R = S.rng(5), B = 100, reps = 40000; let fp = 0, det = 0;
  for (let i = 0; i < reps; i++) { const bg = R.poisson(B), s0 = R.poisson(B), net = s0 - bg; if (net > cu.Lc) fp++; const s1 = R.poisson(B + cu.Ld); if (s1 - R.poisson(B) > cu.Lc) det++; }
  near('false positive rate at L_C', fp / reps, 0.05, 0.01); near('detection probability at L_D', det / reps, 0.95, 0.012);
  // dead time
  const tau = 20e-6; near('non-paralysable model: loss at n tau = 0.1', C.nonPar(5000, tau), 5000 / 1.1, 1e-9); near('paralysable maximum', C.par(1 / tau, tau), 1 / (Math.E * tau), 1e-6);
  near('inverse of the non-paralysable model', C.trueFromNonPar(C.nonPar(30000, tau), tau), 30000, 1e-6); near('inverse of the paralysable model (low branch)', C.trueFromPar(C.par(20000, tau), tau), 20000, 1e-3);
  ok('paralysable model has no inverse above its maximum', isNaN(C.trueFromPar(1.01 / (Math.E * tau), tau)));
  const nb = 100, n1 = 15000, n2 = 12000, f = n => C.nonPar(n, tau), th = C.twoSource(f(n1 + nb), f(n2 + nb), f(n1 + n2 + nb), f(nb));
  near('two-source method recovers the dead time (noise-free)', th * 1e6, 20, 1e-6);
}

// ---------------------------------------------------------------- 8. comparisons
{
  const d = [1, 2, 3, 4, 5], t = S.tPaired(d); near('paired t', t.t, 3 / (Math.sqrt(2.5) / Math.sqrt(5)), 1e-9); near('paired t p value, 4 d.o.f.', t.p, 0.01324, 5e-5);
  near('Welch, equal groups: same t as pooled', S.tWelch([1, 2, 3, 4], [2, 3, 4, 5]).t, S.tPooled([1, 2, 3, 4], [2, 3, 4, 5]).t, 1e-12);
  const w = S.tWelch([5.1, 4.9, 5.3, 5.0, 5.2], [4.0, 4.4, 3.9, 4.6, 4.1, 4.3, 4.2]); near('Welch d.o.f. (hand calculation)', w.df, (() => { const a = S.variance([5.1, 4.9, 5.3, 5.0, 5.2]) / 5, b = S.variance([4.0, 4.4, 3.9, 4.6, 4.1, 4.3, 4.2]) / 7; return (a + b) ** 2 / (a * a / 4 + b * b / 6); })(), 1e-9);
  near('Mann-Whitney exact p, 4 against 3 with no overlap = 2/35', S.mannWhitney([1.1, 2.2, 3.3, 4.4], [5.5, 6.6, 7.7]).p, 2 / 35, 1e-12);
  near('Wilcoxon signed-rank exact p, six positive = 2/64', S.wilcoxonSigned([1, 2, 3, 4, 5, 6]).p, 2 / 64, 1e-12);
  ok('Mann-Whitney uses the exact distribution without ties', S.mannWhitney([1, 2, 3], [4, 5, 6]).exact);
  const R = S.rng(9), a = [], b = []; for (let i = 0; i < 200; i++) { a.push(R.n()); b.push(R.n() + 0.5); } ok('Mann-Whitney, large samples (normal approximation) detects a shift', S.mannWhitney(a, b).p < 0.01);
  // Bland-Altman on a case built to have bias 0.3 and sd 0.5
  const x = [], y = [], R2 = S.rng(3); for (let i = 0; i < 400; i++) { const v = 10 + 3 * R2.n(); x.push(v + 0.3 + 0.5 * R2.n() * 0 + 0); y.push(v); }
  const ba = S.blandAltman(x, y); near('Bland-Altman bias of a pure offset', ba.bias, 0.3, 1e-9); near('limits of agreement collapse when the offset is exact', ba.loa[1] - ba.loa[0], 0, 1e-9);
  const dd = U.compare.data('agree'), A = dd.a.split('\n').map(Number), B = dd.b.split('\n').map(Number);
  ok('example: correlation above 0.999 although the methods disagree', S.correlation(A, B) > 0.999 && Math.abs(S.mean(A) - S.mean(B)) > 0.05, 'r = ' + S.correlation(A, B).toFixed(5) + ', mean difference ' + (S.mean(A) - S.mean(B)).toFixed(3));
  ok('example: concordance is lower than correlation', S.concordance(A, B) < S.correlation(A, B) - 0.003, S.concordance(A, B).toFixed(4));
  // multiple testing: the false positive rate and Holm
  let anyRaw = 0, anyHolm = 0, reps = 400; for (let i = 0; i < reps; i++) { const m = U.compare.multipleNull(20, 10, 1000 + i, 0.05); if (m.raw > 0) anyRaw++; if (m.holm > 0) anyHolm++; }
  near('chance of at least one p < 0.05 in 20 null tests', anyRaw / reps, 1 - Math.pow(0.95, 20), 0.07); ok('Holm keeps the family-wise error near 5%', anyHolm / reps < 0.09, (anyHolm / reps).toFixed(3));
}

// ---------------------------------------------------------------- 9. fitting
{
  const x = [1, 2, 3, 4, 5, 6], y = x.map(v => 2 + 3 * v), f = S.polyfit(x, y, 1); near('exact line: intercept', f.beta[0], 2, 1e-9); near('exact line: slope', f.beta[1], 3, 1e-9); near('exact line: zero residual', f.s, 0, 1e-9);
  const y2 = [2.1, 3.9, 6.2, 7.8, 10.1], x2 = [1, 2, 3, 4, 5], g = S.polyfit(x2, y2, 1); const sxx = 10, s = g.s; near('slope standard error = s / sqrt(Sxx)', g.se[1], s / Math.sqrt(sxx), 1e-9); near('intercept standard error', g.se[0], s * Math.sqrt(1 / 5 + 9 / sxx), 1e-9);
  near('slope from the textbook formula', g.beta[1], 1.99, 1e-9);
  // weighted fit with equal sigmas equals the unweighted slope; with absolute sigmas covariance is (X'WX)^-1
  const gw = S.polyfit(x2, y2, 1, [0.2, 0.2, 0.2, 0.2, 0.2], true); near('weighted fit with equal weights: slope', gw.beta[1], g.beta[1], 1e-9); near('absolute sigma: slope uncertainty = sigma / sqrt(Sxx)', gw.se[1], 0.2 / Math.sqrt(10), 1e-9);
  const gq = S.polyfit([0, 1, 2, 3, 4], [1, 2, 5, 10, 17], 2); near('exact quadratic: a2', gq.beta[2], 1, 1e-9); near('exact quadratic: a0', gq.beta[0], 1, 1e-9);
  // coverage of the parameter uncertainty by simulation: about 68% of fitted slopes lie within 1 se of the truth
  const R = S.rng(12); let within = 0, reps = 3000; for (let i = 0; i < reps; i++) { const yy = x2.map(v => 1 + 2 * v + 0.3 * R.n()), ft = S.polyfit(x2, yy, 1, [0.3, 0.3, 0.3, 0.3, 0.3], true); if (Math.abs(ft.beta[1] - 2) <= ft.se[1]) within++; }
  near('slope within one standard uncertainty of the truth', within / reps, 0.6827, 0.025);
  // read-back from a straight line against the classical inverse-prediction formula
  const rb = S.readBack(g, 7.0, 0.2, 1, 5), xbar = 3, cl = Math.sqrt((0.2 ** 2 + g.s ** 2 * (1 / 5 + (rb.x - xbar) ** 2 / sxx)) / g.beta[1] ** 2); near('read-back uncertainty matches the classical formula', rb.u, cl, 1e-6);
  ok('read-back outside the calibration range is refused', !S.readBack(g, 50, 0.2, 1, 5).inside);
  const d = U.fitData('film'), rows = d.rows.split('\n').map(l => l.trim().split(/\s+/).map(Number)), ff = S.polyfit(rows.map(r => r[0]), rows.map(r => r[1]), 2); ok('film example: quadratic recovers the generating curve', Math.abs(ff.beta[1] - 0.092) < 0.01 && Math.abs(ff.beta[2] + 0.0042) < 0.0015, ff.beta.map(v => v.toPrecision(3)).join(', '));
}

// ---------------------------------------------------------------- 10. process control
{
  const P = U.spc, base = { n: 120, mu: 100, sd: 0.3, start: 400, rate: 0, seed: 5, base: 60, lsl: 98, usl: 102, k: 0.5, h: 5, lam: 0.2, L: 3 };
  const x0 = P.generate(base), A0 = P.analyse(x0, base); { const ss = []; for (let s = 1; s <= 60; s++) { const o = Object.assign({}, base, { seed: s, n: 60 }); ss.push(P.analyse(P.generate(o), o).sigma); } near('sigma from the moving range recovers the spread (mean of 60 series)', S.mean(ss), 0.3, 0.012); } ok('moving-range constants: UCL of MR = 3.267 MRbar', Math.abs(A0.mrUcl / A0.mrbar - 3.267) < 1e-9); ok('individuals limits = centre +- 2.66 MRbar', Math.abs((A0.imrU - A0.centre) / A0.mrbar - 2.66) < 1e-9);
  const dr = Object.assign({}, base, { start: 70, rate: 0.03, n: 130, base: 60 }), xd = P.generate(dr), Ad = P.analyse(xd, dr);
  ok('injected drift is caught by the CUSUM', Ad.cusum.first > 70, 'at point ' + (Ad.cusum.first + 1)); ok('injected drift is caught by the EWMA', Ad.ewma.first > 70, 'at point ' + (Ad.ewma.first + 1));
  ok('the CUSUM signals no later than the 3-sigma rule', Ad.cusum.first >= 0 && (Ad.firstRule[0] < 0 || Ad.cusum.first <= Ad.firstRule[0]), 'cusum ' + (Ad.cusum.first + 1) + ', 3 sigma ' + (Ad.firstRule[0] + 1));
  // rules on a made-up series
  const mk = v => P.analyse(Array.from({ length: 12 }, () => 0).concat(v), { base: 12, k: 0.5, h: 5, lam: 0.2, L: 3, lsl: -1, usl: 1 });
  near('capability: Cp = (USL - LSL) / 6 sigma', A0.cap.cp, (102 - 98) / (6 * A0.sigma), 1e-9); near('capability: Cpk = min distance / 3 sigma', A0.cap.cpk, Math.min(102 - A0.centre, A0.centre - 98) / (3 * A0.sigma), 1e-9);
  const arl0 = P.arl(0, 2000, 3, base); near('Shewhart 3 sigma average run length at zero shift (about 370)', arl0.shew, 370, 55); ok('CUSUM(0.5, 5) in-control run length is of the order of 400 or more', arl0.cusum > 250, arl0.cusum.toFixed(0));
  const a1 = P.arl(1, 800, 4, base); ok('at a 1-sigma shift the CUSUM and EWMA are much faster than the 3-sigma rule', a1.cusum < a1.shew / 2 && a1.ewma < a1.shew / 2, 'Shewhart ' + a1.shew.toFixed(0) + ', CUSUM ' + a1.cusum.toFixed(1) + ', EWMA ' + a1.ewma.toFixed(1));
  near('Shewhart ARL at a 1-sigma shift, analytic 1 / P(|z + 1| > 3)', a1.shew, 1 / (S.normalSf(2) + S.normalCdf(-4)), 6);
}

// ---------------------------------------------------------------- 11. Monte Carlo dose statistics, on the program's engine
{
  const M = U.mcstats, set = M.setup({ field: 4 }), t0 = Date.now(), gen = M.run(set, { total: 60000, seed: 17, nb: 10, snaps: [2000, 5000, 10000, 20000, 40000] }); let r; do { r = gen.next(); } while (!r.done);
  const sn = r.value.snaps; console.log('      (60 000 histories took ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s)');
  ok('snapshots are returned', sn.length === 6 && sn[5].N === 60000);
  const lx = sn.map(s => Math.log(s.N)), ly = sn.map(s => Math.log(s.blkHbh)), mx = S.mean(lx), my = S.mean(ly); let sl = 0, den = 0; for (let i = 0; i < lx.length; i++) { sl += (lx[i] - mx) * (ly[i] - my); den += (lx[i] - mx) ** 2; }
  near('relative uncertainty of a 1 cm block falls as N^-1/2 (log-log slope)', sl / den, -0.5, 0.08);
  const last = sn[5]; ok('history-by-history and batch estimates agree within batch noise', rel(last.blkBatch, last.blkHbh) < 0.6 && last.blkHbh < sn[1].blkHbh, 'h-by-h ' + (100 * last.blkHbh).toFixed(2) + '%, batch ' + (100 * last.blkBatch).toFixed(2) + '%');
  const eff = sn.slice(2).map(s => s.eff); ok('efficiency 1/(s2 T) is roughly constant with run length', Math.max.apply(null, eff) / Math.min.apply(null, eff) < 2.2, eff.map(v => v.toFixed(0)).join(', '));
  ok('maximum dose in the target is biased high at few histories and falls with more', sn[0].dmax > sn[5].dmax && sn[5].dmax > 1, sn.map(s => s.dmax.toFixed(2)).join(', '));
  // the one-cell estimate: compare the h-by-h standard error with the scatter of independent runs
  // The band is a factor of 2 either way. Derivation (7 Dec 2026, 150 runs of 3000 histories, seeds 100 to 249): the scatter of the
  // block means was 20.0% of their mean and the mean h-by-h estimate 19.3%, so the expected ratio is 1.04 (the committed engine
  // and spectra gave 20.4% and 19.4%, 1.05: the estimate is unchanged). One check uses 12 runs, so the scatter itself has a relative
  // standard error of 1 / sqrt(2 x 11) = 0.21, and the single-run estimate varies by 8% between runs (measured); the ratio has a
  // relative standard error of sqrt(0.21^2 + 0.08^2) = 0.23, so a band of 0.5 to 2 is about 3 standard errors, where the former
  // 0.625 to 1.6 was 1.8 and failed one fair draw in about twelve (regenerating the spectra moved this draw from 1.29 to 0.61).
  // A real error of the estimate of 2 times or more still fails.
  const means = []; for (let k = 0; k < 12; k++) { const s2 = M.setup({ field: 4 }), g2 = M.run(s2, { total: 3000, seed: 100 + k, nb: 10, snaps: [] }); let q; do { q = g2.next(); } while (!q.done); means.push(q.value.snaps[0].blkMean); }
  const s3 = M.setup({ field: 4 }), g3 = M.run(s3, { total: 3000, seed: 100, nb: 10, snaps: [] }); let q3; do { q3 = g3.next(); } while (!q3.done);
  ok('history-by-history uncertainty matches the scatter of 12 independent runs (within a factor 2)', (() => { const act = S.sd(means), est = q3.value.snaps[0].blkHbh * S.mean(means); return act / est < 2 && act / est > 1 / 2; })(), 'scatter ' + (S.sd(means) / S.mean(means) * 100).toFixed(1) + '%, estimate ' + (q3.value.snaps[0].blkHbh * 100).toFixed(1) + '%');
  const lat = M.latent(M.setup({ field: 4 }), { K: 100, reuse: [1, 20, 100], reps: 12, seed: 17 }); let lr; do { lr = lat.next(); } while (!lr.done); const L = lr.value;
  ok('reuse: with no reuse the naive and grouped errors agree', Math.abs(L[0].naive - L[0].grouped) / L[0].naive < 0.02, 'reuse 1: ' + L[0].naive.toExponential(2) + ' vs ' + L[0].grouped.toExponential(2));
  ok('reuse: the naive error falls with reuse but the true scatter does not follow it', L[2].naive < 0.6 * L[0].naive && L[2].actual > 1.3 * L[2].naive, 'actual/naive at 100 uses = ' + (L[2].actual / L[2].naive).toFixed(2));
  ok('reuse: treating the stored particle as the history gives the right error', Math.abs(L[2].grouped - L[2].actual) / L[2].actual < 0.35, 'grouped ' + L[2].grouped.toExponential(2) + ', actual ' + L[2].actual.toExponential(2));
}

// ---------------------------------------------------------------- 12. diagnostic tests
{
  const R = U.roc, p = { m0: 97.5, s0: 1.5, m1: 92, s1: 3, prev: 5 };
  near('AUC from the model', R.auc(p), S.normalCdf(5.5 / Math.sqrt(1.5 ** 2 + 9)), 1e-12); const r = R.rates(p, 95); near('sensitivity at 95%', r.sens, S.normalCdf((95 - 92) / 3), 1e-12); near('specificity at 95%', r.spec, S.normalCdf((97.5 - 95) / 1.5), 1e-12);
  const ppv = r.sens * 0.05 / (r.sens * 0.05 + (1 - r.spec) * 0.95); near('predictive value (Bayes)', r.ppv, ppv, 1e-12); near('likelihood ratio +', r.lrPos, r.sens / (1 - r.spec), 1e-9);
  ok('low prevalence gives a poor predictive value despite good sens and spec', r.sens > 0.8 && r.spec > 0.9 && r.ppv < 0.5, 'sens ' + r.sens.toFixed(2) + ', spec ' + r.spec.toFixed(2) + ', ppv ' + r.ppv.toFixed(2));
  const sm = R.sample(p, 4000, 1000, 5); near('empirical AUC (Mann-Whitney) near the model AUC', sm.auc, R.auc(p), 0.02);
  const t95 = R.threshold(p, 0.95); near('threshold for 95% specificity', R.rates(p, t95).spec, 0.95, 1e-9); const bt = R.bestThreshold(p); ok('Youden level lies between the group means', bt.thr > 92 && bt.thr < 97.5, bt.thr.toFixed(2));
  const cv = R.curve(p, 100); ok('ROC curve is monotone', cv.every((q, i) => i === 0 || (q[0] >= cv[i - 1][0] - 1e-12 && q[1] >= cv[i - 1][1] - 1e-12)));
}

// ---------------------------------------------------------------- 13. the pages
// the long case pickers are selects now; each option keeps the id of the button it replaced (#un-bud-case-film)
const choose = sel => { const op = app.$(sel), s = op.parentNode; s.value = op.value; app.fire(s, 'change'); };
// the budget and the diagnostic tests keep their answer back until it is predicted or asked for: "Show the answer"
const showAnswer = (a, id) => { const b = a.document.getElementById(id + '-skip'); if (b) a.click('#' + id + '-skip'); a.pump(2); };
{
  const seen = {};
  for (const id of ['budget', 'montecarlo', 'readings', 'counting', 'compare', 'fit', 'spc', 'mcstats', 'roc']) {
    const before = app.errors.length; app.visit('uncert-' + id); ok('page opens: #uncert-' + id, app.errors.length === before && app.document.getElementById('view').childNodes.length > 0 && !!app.document.getElementById('un-tab-' + id));
  }
  ok('presets registered', ['budget', 'montecarlo', 'readings', 'counting', 'compare', 'fit', 'spc', 'mcstats', 'roc'].every(i => BL.PRESETS.uncert.some(p => p.id === i)));
  ok('section registered in the reference group', BL.sections('ref').some(s => s.id === 'uncert'));
  app.visit('uncert-budget'); showAnswer(app, 'un-pred-bud'); ok('budget page shows a result and a statement', /Result/.test(app.text('#view')) && /expanded uncertainty/.test(app.text('#un-bud-stmt')), app.text('#un-bud-stmt').slice(0, 90));
  choose('#un-bud-case-film'); ok('loading the film budget changes the equation', /c1/.test(BL.$('un-bud-eq').value));
  app.input('#un-bud-eq', 'D = s * t * (c1 * X +'); ok('a bad equation shows an error, not a crash', !!BL.$('un-bud-error'), app.text('#un-bud-error'));
  app.input('#un-bud-eq', 'D = s * t * (c1 * X + c2 * X^3)'); ok('and recovers', !BL.$('un-bud-error'));
  choose('#un-bud-case-refdos'); app.input('#un-bud-a-1', '0.0'); ok('editing an input updates the statement', /refdos|D = /.test(app.text('#un-bud-stmt')));
  app.click('#un-bud-add'); ok('an input can be added', !!BL.$('un-bud-sym-9'));
  app.visit('uncert-montecarlo'); choose('#un-mc-case-lin'); ok('Monte Carlo page, linear case: validated', /validated by Monte Carlo/.test(app.text('#un-mc-verdict')) && !/not validated/.test(app.text('#un-mc-verdict')), app.text('#un-mc-verdict'));
  choose('#un-mc-case-sq'); ok('Monte Carlo page, square case: not validated', /not validated/.test(app.text('#un-mc-verdict')), app.text('#un-mc-verdict'));
  app.visit('uncert-readings'); app.click('#un-rd-outl'); ok('readings page: injected bad reading is flagged', /flagged/.test(app.text('#view')));
  app.input('#un-rd-data', '20.01 20.02 19.99'); ok('readings page accepts typed data', /Standard error/.test(app.text('#view')) || /standard error/i.test(app.text('#view')));
  app.input('#un-rd-data', '1 2'); ok('too few readings are refused politely', /at least three/.test(app.text('#view')));
  app.visit('uncert-counting'); ok('counting page shows the Currie limits', /Detection limit/.test(app.text('#view')));
  app.input('#un-ct-b', '100'); ok('Currie limits update', /49\.2|49\.3/.test(app.text('#view')));
  app.visit('uncert-compare'); choose('#un-cm-set-unpaired'); ok('compare page, unpaired: Welch and Mann-Whitney reported', /Mann-Whitney/.test(app.text('#view')) && /Welch/.test(app.text('#view')));
  choose('#un-cm-set-paired'); ok('compare page, paired: Bland-Altman limits shown', /limits? of agreement|Lower limit of agreement/.test(app.text('#view')));
  app.input('#un-cm-b', '1\n2\n3'); ok('mismatched paired columns are refused', !!BL.$('un-cm-error'));
  app.visit('uncert-fit'); ok('fit page: parameters and read-back shown', /Standard uncertainty/.test(app.text('#view')) && /read back/i.test(app.text('#view')));
  app.input('#un-ft-y0', '9'); ok('fit page: a reading outside the calibration is refused', !!BL.$('un-ft-outside'));
  app.visit('uncert-spc'); ok('spc page: charts, capability and first signals shown', /Process capability/.test(app.text('#view')) && /First signal/.test(app.text('#view')));
  app.click('#un-sp-arl'); ok('spc page: run-length table appears', /Shewhart/.test(app.text('#view')));
  app.visit('uncert-roc'); showAnswer(app, 'un-pred-ppv'); ok('roc page: predictive value stated', /flagged plan has a real error/.test(app.text('#un-rc-text')), app.text('#un-rc-text').slice(0, 100));
  app.input('#un-rc-thr', '90'); ok('roc page: moving the action level changes the text', /90\.0%/.test(app.text('#un-rc-text')));
  app.visit('uncert-mcstats'); app.click('#un-ms-total-20000'); app.click('#un-ms-run'); ok('mcstats page: run starts, run button is held (aria-disabled, so the focus stays on it)', BL.$('un-ms-run').getAttribute('aria-disabled') === 'true' && !BL.$('un-ms-run').disabled && BL.$('un-stage').getAttribute('aria-busy') === 'true');
  const done = await app.until(() => /^Done/.test(app.text('#un-ms-status')), 60000); ok('mcstats page: 20 000-history run finishes in the page', done, app.text('#un-ms-status'));
  ok('mcstats page: results shown', /Efficiency/.test(app.text('#view')));
  app.visit('uncert-roc'); app.visit('uncert-mcstats'); app.click('#un-ms-run'); app.visit('uncert-budget'); ok('leaving a running simulation stops it cleanly', app.errors.length === 0, String(app.errors.length));
  ok('no console errors during the tour', app.consoleErrors.length === 0, app.consoleErrors.slice(0, 2).join(' | '));
}

// ---------------------------------------------------------------- 14. the pages on the workbench
{
  const IDS = ['budget', 'montecarlo', 'readings', 'counting', 'compare', 'fit', 'spc', 'mcstats', 'roc'], fs = await import('node:fs'), src = fs.readFileSync(new URL('../src/mods/uncert.js', import.meta.url), 'utf8');
  const sq = s => String(s || '').replace(/\s+/g, ' ').trim();
  // a fresh copy of the program: every page at the values it is written with
  const fresh = boot({ mods: ['mods/uncert.js'], quiet: true }), F = q => Array.from(fresh.document.getElementById('view').querySelectorAll(q));
  const byId = id => fresh.document.getElementById(id), take = sel => { const op = fresh.$(sel), s = op.parentNode; s.value = op.value; fresh.fire(s, 'change'); };
  // what each page read before it moved to the workbench (every value and unit, spaces removed): each one is still on the page
  const PINS = {
    budget: ['1.0857Gy', '0.0071Gy', '∞', '1.960', '0.0139Gy'],
    montecarlo: ['1', '0.404', '1.139', '0.492', '0.77'],
    readings: ['20.01', '0.0343', '0.171%', '0.0108', '2.262', '19.986to20.035', '12', '14'],
    counting: ['20.83±0.589s⁻¹', '2.5±0.144s⁻¹', '18.33±0.607s⁻¹', '3.31%', '30.2', '2.89', '0.458s⁻¹', '19.94', '19.33', '0.970', '22.1%', '23', '14.6to34.5', '18.2to27.8(68%)', '28.3counts', '46.5counts', '95.8counts', '1.6s⁻¹', '95.7counts', '14,286s⁻¹', '28.57%', '13,406s⁻¹', '32.97%', '18,394s⁻¹', '11,581s⁻¹', '9,749s⁻¹', '17,570s⁻¹', '50s⁻¹', '20.1µs', '20.0µs'],
    compare: ['-0.01277', '0.0048', '-9.95', '<0.0001', '-0.0155to-0.01', '0.0001', '-0.0128', '-0.0222', '-0.00335', '-0.0030', '0.787', '0.9993', '0.9941', '64.2%', '0.0025', '0.106'],
    fit: ['8', '5', '0.00458', '0.99948', '-0.772', '2.3866', '0.0627', '0.0549', '0.0303', '2.63%'],
    spc: ['99.912', '0.185', '0.351', '99.36to100.47', 'point21', 'point24'],
    roc: ['84.1%', '95.2%', '48.1%', '99.13%', '17.6', '0.167', '0.949', '0.993', '95.0%']
  };
  const HELD = { budget: { p: 'un-pred-bud', words: 'un-bud-stmt', no: [/0\.0139/, /± 0\.014/] }, roc: { p: 'un-pred-ppv', words: 'un-rc-text', no: [/48\.1/, /flagged plan has a real error/, /Flagged \(below the level\)/] } };
  const LEAD = { budget: 'Result D', montecarlo: 'Monte Carlo standard deviation', readings: 'Mean', counting: 'Net rate', compare: 'Mean difference A − B', fit: 'Value read back x₀', spc: 'First signal, Shewhart rules', roc: 'Positive predictive value' };
  for (const id of IDS) {
    fresh.visit('uncert-' + id); fresh.pump(4);
    if (HELD[id]) { const H = HELD[id], t = fresh.text('#view'); ok(id + ': the answer to the prediction is nowhere on the page before the guess', H.no.every(q => !q.test(t)) && !!byId(H.p + '-input') && !!byId(H.p + '-skip'), H.no.map(q => String(q) + (q.test(t) ? ' shows' : ' held')).join(', ')); showAnswer(fresh, H.p); ok(id + ': "Show the answer" gives it, and leaves a way back to the question', H.no.every(q => q.test(fresh.text('#view'))) && !!byId(H.words) && !!byId(H.p + '-ask')); }
    const I = fresh.BL.ui.workbenchNow && fresh.BL.ui.workbenchNow();
    ok(id + ': the page is a workbench of the kit, set-up ' + id + ' of nine', fresh.document.documentElement.getAttribute('data-page') === 'simulator' && !!I && I.wb.root.id === 'un' && F('.wb').length === 1);
    const tabs = F('.wb-topics .tabs button').filter(b => /^un-tab-/.test(b.id)), on = tabs.filter(t => t.getAttribute('aria-selected') === 'true' || t.getAttribute('aria-pressed') === 'true');
    ok(id + ': nine tabs in the topics row, this one chosen', tabs.length === 9 && on.length === 1 && on[0].id === 'un-tab-' + id);
    const panes = F('.wb-stage-body .wb-pane'), stray = F('.wb-stage-body canvas').filter(c => !c.closest('.wb-pane'));
    ok(id + ': every picture on the stage stands in a pane', panes.length >= 1 && stray.length === 0, panes.length + ' panes');
    const tiles = F('.wb-tiles .ui-tile'), got = new Set(F('.ui-tile').map(t => (sq(t.querySelector('.ui-tile-num').textContent) + sq((t.querySelector('.ui-tile-unit') || {}).textContent)).replace(/[\s ]/g, '')));
    if (PINS[id]) { const miss = PINS[id].filter(v => !got.has(v)); ok(id + ': every read-out keeps its value to the last digit', miss.length === 0, PINS[id].length + ' values' + (miss.length ? ', missing ' + miss.join(' ') : '')); }
    if (LEAD[id]) {
      ok(id + ': the strip has four or five tiles, the main result first and each with its line under it', tiles.length >= 4 && tiles.length <= 5 && sq(tiles[0].querySelector('.ui-tile-label').children[0].textContent) === LEAD[id] && tiles.every(t => sq((t.querySelector('.ui-tile-sub') || {}).textContent)), tiles.map(t => sq(t.querySelector('.ui-tile-label').textContent)).join(' | '));
    } else ok(id + ': no read-out before the first run', tiles.length === 0);
    ok(id + ': no button is disabled outright', F('button').every(b => !b.disabled && !b.hasAttribute('disabled')));
    ok(id + ': the page says what the model leaves out and what to try', !!F('#un-try').length && F('#un-limits, [id^="un-limits"]').length > 0);
  }
  ok('the fresh tour left no error', fresh.errors.length === 0 && fresh.consoleErrors.length === 0, String(fresh.errors[0] || fresh.consoleErrors[0] || ''));

  // the budget table: a header for every row and column, a caption, and names on the inputs
  fresh.visit('uncert-budget'); ok('budget: the relative uncertainty stands under the combined one', F('.wb-tiles .ui-tile-sub').some(e => /0\.65%/.test(e.textContent)));
  const tb = fresh.document.getElementById('un-bud-table');
  ok('budget: the table of results has a caption, column heads and a head in every row', !!tb && !!tb.querySelector('caption') && Array.from(tb.querySelectorAll('thead th')).every(t => t.getAttribute('scope') === 'col') && Array.from(tb.querySelectorAll('tbody tr')).every(r => !!r.querySelector('th[scope="row"]')));
  const inp = F('#un-wide input, #un-wide select, #un-wide textarea');
  ok('budget: every input of the table has a name', inp.length > 50 && inp.every(e => e.getAttribute('aria-label') || e.getAttribute('aria-labelledby') || e.closest('label') || F('label').some(l => l.getAttribute('for') === e.id)), inp.length + ' inputs');
  ok('budget: the meaning of an input stands in a box that wraps', F('#un-wide .un-what').length === 9 && F('#un-wide .un-what').every(e => e.localName === 'textarea'));

  // on a phone each input is one closed row: its button says symbol, meaning, estimate and share, and opens one input at a time
  { const B = F('#un-wide .un-open'), rows = F('#un-wide .un-in tbody tr'), shut = () => rows.map(r => (r.classList.contains('un-shut') ? '-' : 'o')).join(''), told = i => B[i].textContent.replace(/\s+/g, ' ').trim();
    const share = Array.from(byId('un-bud-table').querySelectorAll('tbody tr')).map(r => r.children[5].textContent.trim());
    ok('budget: every input has a real button that opens it, all closed at first', B.length === 9 && B.every(b => b.localName === 'button' && b.getAttribute('aria-expanded') === 'false') && shut() === '---------');
    ok('budget: the closed row says symbol, meaning, estimate and the share of the results table', B.every((b, i) => { const q = byId('un-bud-sym-' + i).value, w = byId('un-bud-what-' + i).value; return told(i).startsWith(q + ', ' + w) && /Estimate [\d.−]+/.test(told(i)) && told(i).endsWith(share[i]); }), told(0));
    fresh.click('#un-bud-open-2'); const one = shut(); fresh.click('#un-bud-open-4'); const two = shut(); ok('budget: one input is open at a time, and a second press closes it', one === '--o------' && two === '----o----' && B[2].getAttribute('aria-expanded') === 'false' && B[4].getAttribute('aria-expanded') === 'true' && (fresh.click('#un-bud-open-4'), shut() === '---------'));
    const s0 = told(0), x0 = byId('un-bud-a-0').value; fresh.input('#un-bud-a-0', String(+x0 * 3 + 1)); ok('budget: the share in the row follows what is typed', told(0) !== s0 && told(0).endsWith(byId('un-bud-table').querySelector('tbody tr').children[5].textContent.trim()), s0 + ' | ' + told(0)); fresh.input('#un-bud-a-0', x0);
    fresh.click('#un-bud-add'); ok('budget: a new input stands open', !byId('un-bud-sym-9').closest('tr').classList.contains('un-shut') && byId('un-bud-open-9').getAttribute('aria-expanded') === 'true'); fresh.click('#un-bud-del-9');
    ok('budget: and all are closed after one is removed', F('#un-wide .un-in tbody tr').length === 9 && F('#un-wide .un-in tbody tr').every(r => r.classList.contains('un-shut'))); }

  // the points of the difference plot: they were never drawn before, because the pairs were written into a number array
  const C = fresh.BL.uncert.UPlot, set0 = C.prototype.set; let ba = null;
  C.prototype.set = function (s) { if (/Bland-Altman/.test(s.label || '')) ba = s; return set0.call(this, s); };
  fresh.visit('uncert-compare'); take('#un-cm-set-agree'); ba = null; take('#un-cm-set-paired'); C.prototype.set = set0;
  const pts = ba && ba.layers.find(l => l.t === 'pts');
  ok('compare: the difference plot draws one point a pair, each at finite numbers', !!pts && pts.pts.length === 14 && pts.pts.every(p => p.length >= 2 && isFinite(p[0]) && isFinite(p[1])), pts ? pts.pts.length + ' points' : 'none');

  // Draw again brings its own picture into view, and the switch of pictures says so
  fresh.visit('uncert-counting'); fresh.click('#un-ct-draw'); fresh.pump(3);
  const pois = byId('un-pane-poisson'); ok('counting: Draw again brings the Poisson picture into view', !!pois && !pois.hidden);
  // values survive leaving the page; an unknown set-up says so
  fresh.input('#un-ct-ng', '2000'); fresh.visit('uncert-fit'); fresh.visit('uncert-counting'); ok('counting: a value entered is still there after another page', byId('un-ct-ng').value === '2000', byId('un-ct-ng').value);
  const e0 = fresh.errors.length; fresh.visit('uncert-nosuchpage'); fresh.pump(3); ok('an unknown set-up is named, not guessed', fresh.errors.length === e0 && /nosuchpage/.test(fresh.text('#view')));
  ok('and the first page stands under that line, whole: one h1, one workbench, Budget chosen', F('h1').length === 1 && F('.wb').length === 1 && [byId('un-tab-budget')].every(t => t.getAttribute('aria-selected') === 'true' || t.getAttribute('aria-pressed') === 'true') && F('.wb-tiles .ui-tile').length >= 4);
  // the prediction: locking in gives the answer and the verdict together; asking again puts the answer away; a first run gives it too
  const rocTiles = () => F('.wb-tiles .ui-tile').length;
  fresh.visit('uncert-roc'); fresh.click('#un-pred-ppv-ask'); fresh.pump(2); ok('roc: Make a prediction puts the answer away', rocTiles() === 0);
  fresh.input('#un-pred-ppv-input', '50'); fresh.click('#un-pred-ppv-lock'); const told = await fresh.until(() => /You said/.test(fresh.text('#un-pred-ppv')), 2000); ok('roc: Lock in reveals the answer at once', told && rocTiles() === 4, fresh.text('#un-pred-ppv').slice(-150));
  fresh.click('#un-pred-ppv-again'); fresh.pump(2); ok('roc: Predict again puts the answer away', rocTiles() === 0 && !byId('un-rc-text') && byId('un-pred-ppv-input').value === '');
  fresh.click('#un-rc-new'); fresh.pump(2); ok('roc: the first run shows the answer', rocTiles() === 4 && !!byId('un-rc-text'));
  fresh.visit('uncert-fit'); fresh.visit('uncert-roc'); ok('roc: an answer already shown stays shown on the next visit', rocTiles() === 4 && !!byId('un-pred-ppv-ask'));
  // "Put the values back" builds the table again and keeps the focus
  for (const [pg, pre] of [['budget', 'un-bud'], ['montecarlo', 'un-mc']]) { fresh.visit('uncert-' + pg); fresh.pump(2); const b = byId(pre + '-restore'); b.focus(); fresh.click('#' + pre + '-restore'); fresh.pump(2); ok(pg + ': the focus is on Put the values back after the press', byId(pre + '-restore') !== b && fresh.document.activeElement === byId(pre + '-restore')); }
  // an equation that cannot be read marks its box, points at the message and is said once
  const said = [], ann = fresh.BL.ui.announce, wait = ms => new Promise(q => setTimeout(q, ms)); fresh.BL.ui.announce = t => { said.push(String(t)); return ann.call(fresh.BL.ui, t); };
  fresh.visit('uncert-budget'); const eq = byId('un-bud-eq'), good = eq.value; said.length = 0;
  fresh.input('#un-bud-eq', 'D = M * (N'); fresh.input('#un-bud-eq', 'D = M * (N *'); await wait(1000); fresh.pump(2);
  ok('budget: a bad equation is marked, described by its message and said once', eq.getAttribute('aria-invalid') === 'true' && String(eq.getAttribute('aria-describedby')).split(' ').includes('un-bud-error') && !!byId('un-bud-error') && said.length === 1 && said[0] === fresh.text('#un-bud-error'), said.join(' | '));
  fresh.input('#un-bud-eq', good); ok('budget: and free again when it can be read', !eq.hasAttribute('aria-invalid') && !String(eq.getAttribute('aria-describedby') || '').includes('un-bud-error'));
  // the main button of each page says its result
  for (const [pg, b] of [['montecarlo', 'un-mc-run'], ['readings', 'un-rd-new'], ['counting', 'un-ct-draw'], ['spc', 'un-sp-new'], ['roc', 'un-rc-new']]) { fresh.visit('uncert-' + pg); fresh.pump(2); said.length = 0; fresh.click('#' + b); fresh.pump(2); ok(pg + ': the main button says what came of it', said.length === 1 && /\d/.test(said[0]), said.join(' | ')); }
  // Monte Carlo dose: while one calculation runs both buttons are held, and Stop ends either
  fresh.visit('uncert-mcstats'); const off = id => byId(id).getAttribute('aria-disabled') === 'true';
  fresh.click('#un-ms-lat'); ok('mcstats: during the reuse test both buttons are held and Stop is there', off('un-ms-lat') && off('un-ms-run') && !byId('un-ms-stop').hidden);
  fresh.click('#un-ms-stop'); ok('mcstats: Stop ends the reuse test and frees both', !off('un-ms-lat') && !off('un-ms-run') && byId('un-ms-stop').hidden && /Stopped/.test(fresh.text('#un-ms-status')));
  fresh.click('#un-ms-total-20000'); fresh.click('#un-ms-run'); ok('mcstats: during a run both buttons are held', off('un-ms-lat') && off('un-ms-run')); fresh.click('#un-ms-stop');
  ok('mcstats: and free after Stop', !off('un-ms-lat') && !off('un-ms-run'));
  fresh.BL.ui.announce = ann;
  // the names of the reference lines cover no point and no other name; every plot keeps the boxes it drew
  { const plots = [], set1 = C.prototype.set; C.prototype.set = function (q) { if (!plots.includes(this)) plots.push(this); return set1.call(this, q); };
    fresh.visit('uncert-compare'); fresh.pump(3); const over = [];
    for (const p of plots) for (const n of p.names || []) { if ((p.dots || []).some(d => d[0] + d[2] > n.x0 && d[0] - d[2] < n.x1 && d[1] + d[2] > n.y0 && d[1] - d[2] < n.y1)) over.push(n.t); if (p.names.some(m => m !== n && m.x1 > n.x0 && m.x0 < n.x1 && m.y1 > n.y0 && m.y0 < n.y1)) over.push(n.t + ' (name)'); }
    const count = plots.reduce((t, p) => t + (p.names || []).length, 0); ok('compare: no name of a reference line covers a point or another name', count >= 3 && over.length === 0, count + ' names' + (over.length ? ', covering: ' + over.join(', ') : ''));
    // what a plot says of itself: the data first, a curve by its name and never as so many points
    plots.length = 0; fresh.visit('uncert-fit'); fresh.pump(3); C.prototype.set = set1; const say = plots.map(p => p.describe()).join(' '); ok('fit: the plot is described as its data and a named curve', /8 data points/.test(say) && /Curve/.test(say) && !/\b(?:60|61|80|81|100|101|120|121|200|201) points/.test(say), say.slice(0, 220)); }
  // settings: motion and text size come from the kit
  ok('no listener for keys on the document, no motion of its own, no bare text size', !/document\.addEventListener\('key/.test(src) && !/prefers-reduced-motion/.test(src) && !/font-size:\s*[\d.]+px/.test(src) && !/\.disabled\s*=/.test(src));
  fresh.visit('uncert-budget'); const px0 = fresh.BL.ui.px(12); document_text('150'); const px1 = fresh.BL.ui.px(12); document_text(null);
  ok('at 150 % text a 12 px label of a picture is 1.5 times as large', Math.abs(px1 / px0 - 1.5) < 0.001, px0 + ' to ' + px1);
  function document_text(v) { const e = fresh.document.documentElement; if (v) e.setAttribute('data-text', v); else e.removeAttribute('data-text'); try { fresh.BL.store.set('text', v || '100'); } catch (x) { /* the attribute is enough */ } fresh.pump(2); }
}

// ---------------------------------------------------------------- 15. entries that are empty or impossible, own data, and settings kept with their results
{
  const app = boot({ mods: ['mods/uncert.js'], quiet: true }), BL = app.BL, S = BL.stats, U = BL.uncert, $ = id => app.document.getElementById(id), T = id => app.text('#' + id);
  // every check stands alone: one that throws is a failure of its own and does not stop the rest
  const check = (name, f) => { let r = false, d; try { r = f(); } catch (e) { d = String(e && e.message || e); } if (Array.isArray(r)) { d = r[1]; r = r[0]; } ok(name, !!r, d); };
  const pick = id => { const op = $(id), s = op.parentNode; s.value = op.value; app.fire(s, 'change'); };
  const strip = () => Array.from($('view').querySelectorAll('.wb-tiles .ui-tile-num')).map(e => e.textContent.trim()), dashed = () => strip().length > 0 && strip().every(t => t === '–');
  const page = id => { app.visit('uncert-' + id); app.pump(2); }, say = () => T('view').replace(/\s+/g, ' ');
  const inp = (sym, x, a, extra) => Object.assign({ sym: sym, x: x, type: 'B', dist: 'norm', a: a, rel: false, n: '', nu: '', c: '' }, extra || {});
  const mission = () => BL.missions.state('uncert-budget-halve');
  // a file of the trainee, given to the page as the import window gives it
  const load = (id, map, name) => { const imp = BL.importer, open = imp.open; let use = null; imp.open = o => { use = o.onData; }; try { app.click('#un-own-' + id); } finally { imp.open = open; } const m = {}; for (const k in map) m[k] = { values: map[k], label: k, index: 0 }; use({ kind: 'table', name: name || 'my.csv', map: m }); app.pump(2); };

  // the number of readings
  check('readings needed for the interval: a spread of 5 % is worked out at once, and is the smallest number that will do', () => { const t0 = performance.now(), n = U.readings.nForCI(5, 0.1, 0.95), ms = performance.now() - t0, hw = k => S.tInv(0.975, k - 1) * 5 / Math.sqrt(k); return [ms < 100 && hw(n) <= 0.1 && hw(n - 1) > 0.1, n + ' readings in ' + ms.toFixed(0) + ' ms']; });
  check('readings needed: the same numbers as a search from 2', () => [[0.05, 0.95], [0.171, 0.95], [0.4, 0.99], [0.8, 0.95]].every(([cv, lv]) => { let n = 2; while (S.tInv(0.5 + lv / 2, n - 1) * cv / Math.sqrt(n) > 0.1) n++; return U.readings.nForCI(cv, 0.1, lv) === n; }));
  check('readings needed: a very large spread and none at all', () => U.readings.nForCI(50, 0.1, 0.95) > 1e5 && isFinite(U.readings.nForCI(50, 0.1, 0.95)) && U.readings.nForCI(0, 0.1, 0.95) === 2 && Number.isNaN(U.readings.nForCI(NaN, 0.1, 0.95)));
  check('t for a very large number of degrees of freedom is the normal value', () => Math.abs(S.tInv(0.975, 1e12) - 1.959964) < 1e-5 && Math.abs(S.tInv(0.975, 1e6) - 1.959966) < 1e-5);

  // numbers as they are typed
  check('a number is read whole: thousands, decimal comma, true minus', () => { const c = [['20 000', 20000], ['1 234 567.5', 1234567.5], ['52\u00a0000', 52000], ['100\u2009000', 100000], ['0,5', 0.5], ['12,75', 12.75], ['1,234.5', 1234.5], ['−3', -3], ['2e-10', 2e-10], ['0.0', 0], ['.5', 0.5], ['5.', 5]]; const bad = c.filter(q => U.num(q[0]) !== q[1]); return [!bad.length, bad.map(q => q[0]).join(' | ')]; });
  check('and never in part: empty, words and unclear numbers are no number', () => { const c = ['', '  ', 'abc', '12abc', '1.2.3', '20,000', '1 2', '5 %']; const bad = c.filter(q => !Number.isNaN(U.num(q))); return [!bad.length, bad.join(' | ')]; });

  // the budget says what is missing
  const one = (extra, x, a) => U.budget({ eq: 'y = q', cover: 0.95, inputs: [inp('q', x === undefined ? 1 : x, a === undefined ? 0.1 : a, extra)] });
  check('budget: an uncertainty that is empty or a word gives no result and is named', () => ['', 'abc', undefined].every(a => { const g = U.budget({ eq: 'y = q', cover: 0.95, inputs: [Object.assign(inp('q', 1, ''), { a: a })] }); return !g.ok && /q: the uncertainty is/.test(g.error); }));
  check('budget: a typed 0 is an exact input; a negative uncertainty is refused', () => one({}, 1, '0').ok && one({}, 1, '0').uc === 0 && !one({}, 1, '-0.1').ok);
  check('budget: a type A input needs two readings or more', () => ['', '0', '1', '2.5'].every(n => !one({ type: 'A', n: n }).ok) && one({ type: 'A', n: '2' }).ok);
  check('budget: degrees of freedom of 0, below 0 or a word are refused; empty and ∞ are infinite', () => ['0', '-3', 'many'].every(v => !one({ nu: v }).ok) && ['', undefined, '∞', Infinity].every(v => one({ nu: v }).ok && one({ nu: v }).nuEff === Infinity) && one({ nu: '4' }).nuEff === 4);
  check('budget: an own sensitivity coefficient that cannot be read is refused', () => !one({ c: 'x' }).ok && one({ c: '2' }).rows[0].c === 2);
  check('budget and propagation: an empty equation is asked for, not taken as a sum', () => { const m = { eq: '', cover: 0.95, inputs: [inp('a', 1, 0.1), inp('b', 2, 0.1)] }; return !U.budget(m).ok && !U.mc(m, 1000, 1).ok; });
  check('the propagation refuses the same entries', () => !U.mc({ eq: 'y = q', cover: 0.95, inputs: [inp('q', 1, '')] }, 1000, 1).ok && !U.mc({ eq: 'y = q', cover: 0.95, inputs: [inp('q', 1, 0.1, { nu: '0' })] }, 1000, 1).ok);
  check('a ratio of charges of 1e-10 C has the uncertainty of the hand calculation', () => { const g = U.budget({ eq: 'k = M1 / M2', cover: 0.95, inputs: [inp('M1', 2e-10, 2e-12), inp('M2', 2e-10, 2e-12)] }); return [rel(g.uc, 0.01 * Math.SQRT2) < 1e-5, g.uc]; });

  // the Monte Carlo side
  const lin4 = { eq: 'y = a + b', cover: 0.95, inputs: [inp('a', 1, 0.1, { nu: '6' })].concat(inp('b', 1, 0, {})) };
  check('propagation: a type B input with 6 degrees of freedom is drawn from the t distribution', () => { const m = U.mc(lin4, 400000, 3), h = (m.shortest95[1] - m.shortest95[0]) / 2; return [Math.abs(h - 0.1 * S.tInv(0.975, 6)) < 0.003 && rel(m.sd, 0.1 * Math.sqrt(6 / 4)) < 0.02 && U.validate(U.budget(lin4), m).dLow < 0.003, 'half-width ' + h.toFixed(4) + ', t gives ' + (0.1 * S.tInv(0.975, 6)).toFixed(4)]; });
  check('propagation: infinite degrees of freedom stay normal, number for number', () => { const m = { eq: 'y = q', cover: 0.95, inputs: [inp('q', 0, 1)] }, R = S.rng(8); let s = 0; for (let i = 0; i < 2000; i++) s += R.n(); return Math.abs(U.mc(m, 2000, 8).mean - s / 2000) < 1e-12; });
  check('propagation: the intervals have the coverage chosen, and that one is compared', () => { const m = { eq: 'y = q', cover: 0.9545, inputs: [inp('q', 0, 1)] }, r = U.mc(m, 400000, 4), g = U.budget(m), v = U.validate(g, r); return [Math.abs(r.shortest[1] - r.shortest[0] - 4) < 0.03 && Math.abs(r.central[1] - r.central[0] - 4) < 0.03 && Math.abs(v.dLow - Math.abs(g.y - g.U - r.shortest[0])) < 1e-12 && r.shortest95[1] - r.shortest95[0] < 3.96, (r.shortest[1] - r.shortest[0]).toFixed(3)]; });

  // the budget page
  page('budget'); if ($('un-pred-bud-skip')) app.click('#un-pred-bud-skip'); app.pump(2);
  { const a0 = $('un-bud-a-0').value; app.input('#un-bud-a-0', '');
    check('budget page: with an empty uncertainty every result is a dash', () => [dashed(), strip().join(' ')]);
    check('budget page: the row and its box say what is missing', () => /is missing/.test(T('un-bud-miss-0')) && !$('un-bud-miss-0').hidden && $('un-bud-a-0').getAttribute('aria-invalid') === 'true' && /is missing/.test(T('un-bud-error')));
    app.input('#un-bud-a-0', a0); check('budget page: and the result is back with the number', () => !dashed() && $('un-bud-miss-0').hidden && !$('un-bud-error') && !$('un-bud-a-0').hasAttribute('aria-invalid')); }
  { const eq = $('un-bud-eq').value; app.input('#un-bud-eq', ''); check('budget page: an empty equation gives dashes and marks the equation', () => dashed() && $('un-bud-eq').getAttribute('aria-invalid') === 'true'); app.input('#un-bud-eq', eq); }

  // the mission is not completed by a box on its way to a number, nor by another equation
  const begin = () => { if (BL.missions.reset) BL.missions.reset(); BL.missions.start('uncert-budget-halve'); app.pump(2); if ($('un-pred-bud-skip')) app.click('#un-pred-bud-skip'); app.pump(2); }, n = () => U.cloneModel('refdos').inputs.length;
  begin(); for (let i = 0; i < n(); i++) app.input('#un-bud-a-' + i, ''); check('mission: empty boxes complete nothing', () => !mission().done);
  for (let i = 0; i < n(); i++) app.input('#un-bud-a-' + i, '0.'); check('mission: boxes at 0 complete nothing', () => !mission().done && mission().progress < 0.5);
  begin(); app.input('#un-bud-eq', 'D = g'); check('mission: another equation completes nothing', () => !mission().done);
  begin(); for (let i = 0; i < n(); i++) app.input('#un-bud-a-' + i, '0.0001'); check('mission: smaller uncertainties complete it', () => mission().done);

  // Reset set-up, from the address without a page name
  check('Reset set-up at #uncert gives the first inputs back', () => { app.visit('uncert'); app.pump(2); app.input('#un-bud-a-0', '0.7'); app.click('#un-bud-del-1'); const was = $('un-bud-a-0').value; app.click('#un-setup-reset'); app.pump(4); const m = U.cloneModel('refdos'); return [was === '0.7' && $('un-bud-a-0').value === String(m.inputs[0].a) && !!$('un-bud-sym-' + (m.inputs.length - 1)) && $('un-bud-sym-1').value === m.inputs[1].sym, $('un-bud-a-0').value]; });
  check('Reset set-up at #uncert-budget too, also after another visit', () => { page('budget'); app.input('#un-bud-a-0', '0.7'); page('readings'); page('budget'); const was = $('un-bud-a-0').value; app.click('#un-setup-reset'); app.pump(4); return was === '0.7' && $('un-bud-a-0').value === String(U.cloneModel('refdos').inputs[0].a); });
  check('and the inputs of the other pages stay', () => { page('counting'); app.input('#un-ct-ng', '1999'); page('budget'); app.click('#un-setup-reset'); app.pump(4); page('counting'); return $('un-ct-ng').value === '1999'; });
  check('a number entered in a box of the page marks the set-up as changed, and typed back it is no change', () => {
    const mark = () => { const c = document.querySelector('.setup-changed'); return !!c && !c.hidden; }, enter = v => { app.fire('#un-rc-thr', 'keydown', { key: '1' }); app.input('#un-rc-thr', v); app.fire('#un-rc-thr', 'keyup', { key: '1' }); app.pump(6); };
    page('budget'); page('roc'); app.click('#un-setup-reset'); app.pump(6); const was = $('un-rc-thr').value, a = mark(); enter(String(+was + 1)); const b = mark(), v = $('un-rc-thr').value; enter(was); return [!a && b && v !== was && !mark(), [was, v, a, b, mark()].join(' ')]; });
  check('a second new input never takes a symbol that is in use', () => { page('budget'); let k = 0; while ($('un-bud-sym-' + k)) k++; app.click('#un-bud-add'); app.click('#un-bud-add'); app.click('#un-bud-del-' + k); app.click('#un-bud-add'); const s = []; for (let i = 0; $('un-bud-sym-' + i); i++) s.push($('un-bud-sym-' + i).value); return [new Set(s).size === s.length, s.join(' ')]; });
  page('budget'); app.click('#un-setup-reset'); app.pump(4);

  // the copy of the budget follows the budget
  page('montecarlo'); pick('un-mc-case-budget'); app.pump(2);
  check('propagation: a copy that was not touched is made again when the budget has changed, and the page says so', () => { page('budget'); app.input('#un-bud-a-0', '0.77'); page('montecarlo'); return $('un-mc-a-0').value === '0.77' && !$('un-mc-old').hidden && /copied again/.test(T('un-mc-old')); });
  check('propagation: a copy the trainee changed stays, with a way to copy again', () => { app.input('#un-mc-a-1', '0.33'); page('budget'); app.input('#un-bud-a-0', '0.55'); page('montecarlo'); const kept = $('un-mc-a-0').value === '0.77' && $('un-mc-a-1').value === '0.33' && /has changed since/.test(T('un-mc-old')); app.click('#un-mc-recopy'); app.pump(2); return kept && $('un-mc-a-0').value === '0.55' && $('un-mc-old').hidden; });
  app.input('#un-mc-a-0', '');
  await new Promise(q => setTimeout(q, 900)); app.pump(2); check('propagation: an empty uncertainty gives dashes and is named', () => [dashed() && /is missing/.test(T('un-mc-error')), strip().join(' ')]);
  pick('un-mc-case-lin'); app.input('#un-mc-eq', 'y = sqrt(a - 9.5)'); await new Promise(q => setTimeout(q, 900)); app.pump(2);
  check('propagation: trials without a finite result are counted on the page', () => { const m = say().match(/([\d\s]+) trials gave no finite result and are left out/); return [!!m, m && m[0]]; });

  // readings
  page('readings'); app.input('#un-rd-cv', ''); check('readings page: an empty spread gives dashes and is named', () => dashed() && /missing/.test(T('un-rd-cv-miss')));
  app.input('#un-rd-cv', '0.15'); app.input('#un-rd-setarget', ''); check('readings page: no target, no number of readings', () => { const t = Array.from($('un-rd-need').querySelectorAll('.ui-tile-num')).map(e => e.textContent.trim()); return [t[0] === '–' && /^\d+$/.test(t[1]), t.join(' ')]; }); app.input('#un-rd-setarget', '0.05');
  const mine = [20, 20.02, 19.98, 20.04, 19.96, 20.6];
  check('own readings: what was changed in the box is still there after another page', () => { load('readings', { reading: mine }); app.input('#un-rd-data', '20\n20.02\n19.98\n20.04\n19.96'); page('budget'); page('readings'); return [$('un-rd-data').value.split('\n').length === 5 && /Your data: my\.csv/.test(T('un-own-note-readings')), T('un-own-note-readings').slice(0, 60)]; });
  check('own readings: after new readings the page says that the file is kept but not shown', () => { app.click('#un-rd-new'); return /kept but not shown/.test(T('un-own-note-readings')) && !$('un-own-show-readings').hidden && !$('un-own-clear-readings').hidden; });
  check('own readings: another visit leaves the new readings, and Show my data gives the file back', () => { const t = $('un-rd-data').value; page('budget'); page('readings'); const same = $('un-rd-data').value === t; app.click('#un-own-show-readings'); return same && $('un-rd-data').value.split('\n').length === 6 && /Your data: my\.csv/.test(T('un-own-note-readings')); });

  // counting
  page('counting'); app.input('#un-ct-ntrue', '20 000'); const spaced = say(); app.input('#un-ct-ntrue', '20000'); check('counting: a rate of 20 000 is the same with and without the space', () => spaced === say());
  for (const [id, name] of [['un-ct-ng', 'gross counts'], ['un-ct-mu', 'mean counts'], ['un-ct-tau', 'dead time'], ['un-ct-b', 'background']]) check('counting: an empty box for the ' + name + ' is named and gives a dash', () => { const v = $(id).value; app.input('#' + id, ''); const r = /missing/.test(T('un-ct-error')) && /missing/.test(T(id + '-miss')) && Array.from($('view').querySelectorAll('.ui-tile-num')).some(e => e.textContent.trim() === '–'); app.input('#' + id, v); return r && !$('un-ct-error'); });

  // comparing
  check('pairs: a row with a gap leaves both columns; a column that ends early is another group', () => { const a = [1, 2, null, 4, 5, 6, 7, 8], b = [11, 12, 13, 14, 15, 16, null, 18], p = U.compare.pairUp(a, b), q = U.compare.pairUp([1, 2, 3, 4, 5], [1, 2, 3, null, null]); return p.mode === 'paired' && p.left === 2 && p.a.join() === '1,2,4,5,6,8' && p.b.join() === '11,12,14,15,16,18' && q.mode === 'unpaired' && q.a.length === 5 && q.b.length === 3; });
  check('own comparison: the pairs stay together and the page says how many rows were left out', () => { page('compare'); load('compare', { a: [1, 2, null, 4, 5, 6, 7, 8], b: [11, 12, 13, 14, 15, 16, null, 18] }); return [$('un-cm-a').value.split('\n').join() === '1,2,4,5,6,8' && $('un-cm-b').value.split('\n').join() === '11,12,14,15,16,18' && /2 rows with a missing value were left out/.test(T('un-own-note-compare')), $('un-cm-b').value.split('\n').join()]; });
  check('comparison: a line without a number is named in a paired comparison', () => { app.input('#un-cm-a', '1\n2\nx\n4\n5\n6'); return [/Line 3 of column A/.test(T('un-cm-error')) && dashed(), $('un-cm-error') && T('un-cm-error')]; });

  // fitting
  page('fit'); pick('un-ft-set-linear'); app.pump(2); check('fit: the classical formula is named for a line with equal weights', () => /the same number/.test(say()));
  pick('un-ft-set-hetero'); app.pump(2); check('fit: and not for a weighted line', () => !/the same number/.test(say()));
  app.input('#un-ft-y0', ''); check('fit: without y₀ nothing is read back, and it is not called outside the range', () => strip()[0] === '–' && !$('un-ft-outside'));

  // control charts
  page('spc'); check('control charts: the box counts the points before the drift', () => /Points before the drift/.test(say()) && /drift starts at point 37/.test(say()));
  app.input('#un-sp-rate', '0'); check('control charts: no drift is named when none is added', () => !/injected drift starts/.test(say())); app.input('#un-sp-rate', '0.03');
  check('control charts: no drift is named in the data of the trainee', () => { const v = Array.from({ length: 40 }, (q, i) => 100 + 0.1 * Math.sin(i * 1.7)); load('spc', { value: v }); return !/injected drift starts|no drift is injected/.test(say()) && /Baseline/.test(say()); });
  app.input('#un-sp-h', ''); check('control charts: an empty limit gives dashes and is named', () => dashed() && /missing/.test(T('un-sp-h-miss'))); app.input('#un-sp-h', '5');
  app.click('#un-sp-arl'); await app.until(() => /EWMA \(λ, L = /.test(say()), 60000); app.input('#un-sp-h', '4'); check('control charts: the run lengths keep the settings they were made with', () => /CUSUM \(k, h = 0\.5, 5\)/.test(say()));

  // Monte Carlo dose
  page('mcstats'); app.click('#un-ms-total-20000'); app.click('#un-ms-run'); app.click('#un-ms-total-400000');
  await app.until(() => /^Done/.test(T('un-ms-status')), 60000); page('budget'); page('mcstats'); check('Monte Carlo dose: a result keeps its number of histories, and the line names the last run', () => [/^Last run: 20/.test(T('un-ms-status')), T('un-ms-status')]);

  // diagnostic tests
  page('roc'); app.click('#un-pred-ppv-skip'); app.pump(2); app.input('#un-rc-prev', ''); check('diagnostic tests: an empty prevalence gives dashes and is named', () => dashed() && /missing/.test(T('un-rc-prev-miss')));
  ok('this tour left no error', app.errors.length === 0 && app.consoleErrors.length === 0, String(app.errors[0] || app.consoleErrors[0] || ''));
}

console.log('\n' + passes + ' passed, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
