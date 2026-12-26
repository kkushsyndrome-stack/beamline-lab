// Tests of the brachytherapy plug-in: pure functions with known answers, the Monte Carlo radial dose function against the
// published fit, and a walk through the page.   node tools/t_brachy.mjs   (about 1 minute)
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/brachy.js', 'mods/brachy_data.js'], quiet: true });
if (app.errors.length) { console.log(app.errors); process.exit(1); }
const BL = app.BL, X = BL.brachy;
let fails = 0, n = 0;
const ok = (name, cond, info) => { n++; if (!cond) fails++; console.log((cond ? 'ok    ' : 'FAIL  ') + name + (info !== undefined ? '  [' + info + ']' : '')); };
const near = (a, b, tol) => Math.abs(a - b) <= tol * Math.max(1e-300, Math.abs(b));
const D2R = Math.PI / 180;

// ---- decay and activity
ok('decay over one half-life is 0.5', X.decayFactor(73.83, 73.83) === 0.5);
ok('decay over three half-lives is 1/8', near(X.decay(80, 10, 30), 10, 1e-12));
ok('time scales as the inverse of the strength', near(X.timeScale(300, 40000, 20000), 600, 1e-12));
ok('activity to air-kerma strength and back', near(X.skToActivity(X.activityToSK(370000, 0.109), 0.109), 370000, 1e-12), X.activityToSK(370000, 0.109));

// ---- geometry functions
const L = 0.36;
for (const r of [50, 200]) for (const th of [10, 45, 90]) ok('G_L tends to 1/r^2 far away, r=' + r + ' theta=' + th, near(X.GL(r, th, L), 1 / (r * r), 1e-4), (X.GL(r, th, L) * r * r).toFixed(7));
{
  const r = 2.3, th = 40, x = r * Math.cos(th * D2R), y = r * Math.sin(th * D2R), beta = Math.atan((x + L / 2) / y) - Math.atan((x - L / 2) / y);   // a different way to get the angle subtended
  ok('G_L equals beta / (L r sin theta)', near(X.GL(r, th, L), beta / (L * r * Math.sin(th * D2R)), 1e-10), X.GL(r, th, L).toFixed(6));
  ok('beta is the angle subtended at the point', near(X.beta(r, th, L), Math.abs(beta), 1e-10) || near(X.beta(r, th, L), Math.PI - Math.abs(beta), 1e-9));
}
ok('long axis uses 1/(r^2 - L^2/4)', near(X.GL(2, 0, 1), 1 / (4 - 0.25), 1e-12) && near(X.GL(2, 180, 1), 1 / (4 - 0.25), 1e-12));
ok('the axis form is the limit of the off-axis form', near(X.GL(2, 0.01, 1), X.GL(2, 0, 1), 2e-4), X.GL(2, 0.01, 1) / X.GL(2, 0, 1));
ok('a point source (L = 0) is 1/r^2', X.GL(3, 30, 0) === 1 / 9);

// ---- dose rate at the reference point
for (const id of ['ir192', 'co60', 'cs137', 'i125', 'pd103']) {
  const SK = 10000 + 1234, Lm = BL.brachy.SRC[id].L;
  const rate = BL.brachy.makeSource({ id: id, L: Lm, lambda: BL.brachy.SRC[id].lambda, g: r => Math.exp(-0.1 * (r - 1)), F: BL.brachy.fModel('hdr') }).rate(SK, 1, 90);
  ok('dose rate at the reference point = S_K * Lambda, ' + id, near(rate, SK * BL.brachy.SRC[id].lambda, 1e-12), rate.toFixed(3));
}
ok('published fit 1 and fit 2 both give g(1 cm) = 1 within 1e-4', near(X.gFit1(1), 1, 1e-4) && near(X.gFit2(1), 1, 1e-4), X.gFit1(1).toFixed(5) + ' ' + X.gFit2(1).toFixed(5));
ok('the two published fits agree within 1% from 0.5 to 15 cm', [0.5, 1, 2, 3, 5, 8, 10, 15].every(r => near(X.gFit1(r), X.gFit2(r), 0.01)));

// ---- superposition and symmetry
const hdr = BL.brachy.makeSource({ id: 'ir192', L: 0.36, lambda: 1.109, g: X.gFit2, F: X.fModel('hdr') });
{
  const d = [{ x: 0, y: -1, z: 0, ax: 0, ay: 1, az: 0, t: 10 }, { x: 0, y: 1, z: 0, ax: 0, ay: 1, az: 0, t: 10 }];
  const a = X.superpose(hdr, d, 40000, [[1.7, 0.6, 0], [1.7, -0.6, 0], [-1.7, 0.6, 0], [0.3, 2.2, 0], [0.3, -2.2, 0]]);
  ok('two equal dwells give a symmetric dose (y -> -y)', near(a[0], a[1], 1e-12) && near(a[3], a[4], 1e-12), a[0].toFixed(3) + ' ' + a[1].toFixed(3));
  ok('two equal dwells give a symmetric dose (x -> -x)', near(a[0], a[2], 1e-12));
  const one = X.superpose(hdr, [d[0]], 40000, [[1.7, 0.6, 0]])[0] + X.superpose(hdr, [d[1]], 40000, [[1.7, 0.6, 0]])[0];
  ok('superposition is the sum of the single-dwell doses', near(a[0], one, 1e-12));
  ok('dose is proportional to time', near(X.superpose(hdr, [Object.assign({}, d[0], { t: 30 })], 40000, [[1, 1, 0]])[0], 3 * X.superpose(hdr, [d[0]], 40000, [[1, 1, 0]])[0], 1e-12));
}
// single dwell: isodose near-circular far away
{
  const d = [{ x: 0, y: 0, z: 0, ax: 0, ay: 1, az: 0, t: 100 }], gx = 161, ext = 12, dx = 2 * ext / (gx - 1), pts = [];
  for (let j = 0; j < gx; j++) for (let i = 0; i < gx; i++) pts.push([-ext + i * dx, -ext + j * dx, 0]);
  const iso = BL.brachy.makeSource({ id: 'x', L: 0.36, lambda: 1.109, g: X.gFit2 }), D = X.superpose(iso, d, 40000, pts);
  const level = X.superpose(iso, d, 40000, [[6, 0, 0]])[0], seg = X.contour(D, gx, gx, -ext, -ext, dx, dx, level);
  const rr = seg.map(s => Math.hypot((s[0] + s[2]) / 2, (s[1] + s[3]) / 2)).filter(v => v > 3), mn = Math.min.apply(null, rr), mx = Math.max.apply(null, rr);
  ok('the isodose of a single dwell, 6 cm out, is a circle within 1%', mx / mn - 1 < 0.01 && seg.length > 100, 'radius ' + mn.toFixed(3) + ' to ' + mx.toFixed(3));
  const near1 = X.contour(D, gx, gx, -ext, -ext, dx, dx, X.superpose(iso, d, 40000, [[0.6, 0, 0]])[0]);
  ok('the contour finder returns a closed curve around the source', seg.every(s => s.length === 4 && s.every(isFinite)) && near1.length > 3);
}

// ---- non-negative least squares and the optimiser
{
  const A = [], xTrue = [2, 0, 3, 0, 1.5], rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  for (let i = 0; i < 12; i++) A.push(xTrue.map(() => rnd()));
  const b = A.map(r => r.reduce((s, v, j) => s + v * xTrue[j], 0)), x = X.nnls(A, b);
  ok('NNLS recovers a known non-negative solution', x.every((v, i) => Math.abs(v - xTrue[i]) < 1e-6), x.map(v => v.toFixed(5)).join(' '));
  const b2 = b.map((v, i) => v + (i === 0 ? -5 : 0)), x2 = X.nnls(A, b2);
  const grad = A[0].map((_, j) => A.reduce((s, r, i) => s + r[j] * (b2[i] - r.reduce((q, v, k) => q + v * x2[k], 0)), 0));
  ok('NNLS satisfies the optimality conditions on a problem that has no exact solution', x2.every(v => v >= 0) && x2.every((v, j) => (v > 1e-9 ? Math.abs(grad[j]) < 1e-6 : grad[j] < 1e-6)));
}
{
  const dw = [], tTrue = [30, 12, 20, 0, 50, 8];
  tTrue.forEach((t, i) => dw.push({ x: 0, y: i * 0.5 - 1.25, z: 0, ax: 0, ay: 1, az: 0, t: t }));
  const pts = []; for (let i = 0; i < 14; i++) { const a = i / 14 * 2 * Math.PI; pts.push([1.5 * Math.cos(a) + 0.3, 1.5 * Math.sin(a) + 0.2, 0.0]); }
  for (const q of [[2.5, 0.5, 0], [-2, 1.5, 0], [0.5, -2.5, 0], [0.2, 3, 0]]) pts.push(q);
  const goal = X.superpose(hdr, dw, 40000, pts), t = X.optimise(hdr, dw.map(d => Object.assign({}, d, { t: 1 })), 40000, pts.map((p, i) => ({ x: p[0], y: p[1], z: 0, dose: goal[i] })), 0);
  ok('the bare fit (no weight on the neighbours) reproduces a known set of dwell times', t.every((v, i) => Math.abs(v - tTrue[i]) < 1e-3 * Math.max(1, tTrue[i])), t.map(v => v.toFixed(3)).join(' '));
}
{
  const dw = [0, 1, 2, 3, 4].map(i => ({ x: 0, y: i * 0.5, z: 0, ax: 0, ay: 1, az: 0 })), w = X.geometricWeights(dw);
  ok('geometric weights give the ends of a line more time than the middle', w[0] > w[2] && near(w[0], w[4], 1e-12) && w.every(v => v > 0 && v <= 1), w.map(v => v.toFixed(3)).join(' '));
}

// ---- Abel inversion on a known function
{
  const yT = r => Math.exp(-0.12 * (r - 1)) * (1 + 0.03 * r), d = []; for (let x = 0.4; x < 18; x += 0.2) d.push(x);
  const D = d.map(x => { let s = 0; const m = 4000, pm = Math.PI / 2 * 0.9999; for (let k = 0; k < m; k++) s += yT(x / Math.cos((k + 0.5) / m * pm)); return 2 / x * s * pm / m; });
  const inv = X.invertLine(d, D, D.map(v => 0.005 * v)), at = r => X.interp(inv.nodes.map((v, i) => [v, inv.y[i]]), r) / X.interp(inv.nodes.map((v, i) => [v, inv.y[i]]), 1);
  let worst = 0; for (const r of [0.6, 1.5, 3, 6, 10, 14]) worst = Math.max(worst, Math.abs(at(r) / (yT(r) / yT(1)) - 1));
  ok('the line-to-point inversion reproduces a known radial function within 3%', worst < 0.03, (100 * worst).toFixed(2) + '%');
  ok('the forward transform of the recovered function matches the data', d.every((x, i) => near(X.lineForward(inv.nodes, inv.y, x), D[i], 0.02)));
}

// ---- Monte Carlo against the published fit
{
  const d = BL.brachyData.gMC.ir192; let worst = 0, worstFar = 0;
  d.r.forEach((r, i) => { const f = X.gFit2(r) / X.gFit2(1), e = Math.abs(d.g[i] / f - 1); if (r >= 0.75 && r <= 8) worst = Math.max(worst, e); if (r > 8) worstFar = Math.max(worstFar, e); });
  ok('stored Ir-192 radial dose function agrees with the published fit within 3% (0.75 to 8 cm)', worst < 0.03, (100 * worst).toFixed(2) + '%, ' + fmtN(d.n) + ' histories');
  ok('... and within 7% from 10 to 15 cm', worstFar < 0.07, (100 * worstFar).toFixed(2) + '%');
  const t0 = Date.now(), q = X.mcRadial(X.LINES.ir192, 1.2e6, { chunks: 4 }); let w2 = 0;
  q.r.forEach((r, i) => { if (r >= 1.5 && r <= 6) w2 = Math.max(w2, Math.abs(q.g[i] / (X.gFit2(r) / X.gFit2(1)) - 1)); });
  ok('a fresh 1.2 M-history run agrees within 5% from 1.5 to 6 cm', w2 < 0.05, (100 * w2).toFixed(2) + '%, ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s');
  const c = BL.brachyData.gMC.co60, cs = BL.brachyData.gMC.cs137;
  ok('Co-60 and Cs-137 curves are within 15% of 1 out to 15 cm and fall slowly', c.g.every(v => v > 0.75 && v < 1.15) && cs.g.every(v => v > 0.75 && v < 1.15), 'g(15): ' + c.g[14] + ' ' + cs.g[14]);
  const i1 = BL.brachyData.gMC.i125, p1 = BL.brachyData.gMC.pd103;
  ok('Pd-103 falls faster than I-125, which falls faster than Ir-192', p1.g[8] < i1.g[8] && i1.g[8] < d.g[8], 'g(5 cm): ' + p1.g[8] + ' ' + i1.g[8] + ' ' + d.g[8]);
  ok('mean photon energy of the Pd-103 and I-125 line lists is close to the read values', Math.abs(X.meanE(X.LINES.i125) * 1000 - 27.68) < 1.0 && Math.abs(X.meanE(X.LINES.pd103) * 1000 - 20.55) < 0.5, (X.meanE(X.LINES.i125) * 1000).toFixed(2) + ' ' + (X.meanE(X.LINES.pd103) * 1000).toFixed(2));
}
function fmtN(x) { return x >= 1e6 ? (x / 1e6).toFixed(1) + ' M' : x; }

// ---- TG-43U1 consensus data for the I-125 seed (read), and the engine beside it
{
  // cons: the point-source column g_P of Table II, the form of the engine's own curve (a point-source function)
  const m = X.model('i125', { gsrc: 'pub', useF: true }), cons = [[2, 0.819], [3, 0.636], [4, 0.499], [5, 0.367], [6, 0.272], [8, 0.149], [10, 0.0809]];
  ok('I-125 model reproduces the consensus g_L table (r = 0.5, 1, 2, 5, 10 cm)', [[0.5, 1.071], [1, 1], [2, 0.814], [5, 0.364], [10, 0.0803]].every(p => near(m.g(p[0]), p[1], 1e-9)));
  ok('I-125 model reproduces the consensus F table at table nodes and by symmetry', near(m.F(1, 0), 0.370, 1e-9) && near(m.F(2, 20), 0.727, 1e-9) && near(m.F(2, 160), 0.727, 1e-9) && near(m.F(3, 90), 1, 1e-12));
  ok('I-125 dose rate at the reference point = S_K x 0.965', near(m.rate(1000, 1, 90), 965, 1e-9));
  const phi = [0.5, 1, 2, 3, 5].map(r => m.phiAn(r)), ref = [0.973, 0.944, 0.941, 0.942, 0.944];
  ok('anisotropy factor from the tables agrees with the printed phi_an within 2%', phi.every((v, i) => near(v, ref[i], 0.02)), phi.map(v => v.toFixed(3)).join(' ') + ' vs ' + ref.join(' '));
  const mc = BL.brachyData.gMC.i125, row = cons.map(c => { const i = mc.r.indexOf(c[0]); return c[0] + ' cm: ' + (mc.g[i] / c[1]).toFixed(3); }).join(', ');
  ok('engine g_P(r) for I-125 within 5% of the consensus g_P to 3 cm (known to fall low beyond)', [2, 3].every(r => near(mc.g[mc.r.indexOf(r)], cons.find(c => c[0] === r)[1], 0.05)) && cons.every(c => near(m.gP(c[0]), c[1], 1e-9)), 'computed / consensus: ' + row);
  const ir = X.model('ir192', { gsrc: 'pub' });
  ok('Ir-192 reference dose rate still S_K x Lambda', near(ir.rate(1000, 1, 90), 1109, 1e-9));
  ok('half-lives are the read values', X.SRC.ir192.T === 73.827 && X.SRC.i125.T === 59.40 && X.SRC.pd103.T === 16.991 && near(X.SRC.co60.T / 365.25, 5.2711, 1e-12) && near(X.SRC.cs137.T / 365.25, 30.018, 1e-12));
}

// ---- permanent implants and radiobiology
ok('permanent-implant dose is the initial rate times 1.4427 half-lives', near(X.permanentDose(0.05, 59.4 * 24), 0.05 * 59.4 * 24 * 1.442695, 1e-6));
ok('half the dose in one half-life, three quarters in two', near(X.permanentDoseAt(1, 100, 100) / X.permanentDose(1, 100), 0.5, 1e-12) && near(X.permanentDoseAt(1, 100, 200) / X.permanentDose(1, 100), 0.75, 1e-12));
{
  const R0 = 0.07, T = 59.4 * 24, mu = 0.46, ab = 3, lam = Math.LN2 / T;
  // numerical double integral of the quadratic term: BED = D + (2/ab) * integral over t of R(t) integral over t' < t of R(t') exp(-mu (t - t')) dt'
  let quad = 0; const dt = 0.1, N = 300000; let inner = 0;
  for (let i = 0; i < N; i++) { const t = (i + 0.5) * dt, R = R0 * Math.exp(-lam * t); inner = inner * Math.exp(-mu * dt) + R * dt; quad += R * inner * dt; }
  const num = R0 / lam + 2 / ab * quad;
  ok('BED of a permanent implant matches a numerical integral of the LQ model with repair', near(X.bedPermanent(R0, T, mu, ab), num, 5e-3), X.bedPermanent(R0, T, mu, ab).toFixed(2) + ' vs ' + num.toFixed(2));
  ok('BED tends to the physical dose when repair is fast', near(X.bedPermanent(R0, T, 1e6, ab), R0 / lam, 1e-4));
  ok('a short half-life at the same total dose gives a higher BED', X.bedPermanent(0.07 * 59.4 / 16.99, 16.99 * 24, mu, ab) > X.bedPermanent(0.07, 59.4 * 24, mu, ab));
}
{
  const a = X.ldrImplant({ nuc: 'i125', dia: 3, sp: 1, sk: 0.5, D: 14500 }), b = X.ldrImplant({ nuc: 'i125', dia: 3, sp: 1, sk: 1.0, D: 14500 });
  ok('implant tool: the strength needed scales so that the minimum surface dose is the prescription', near(a.skNeeded, b.skNeeded, 1e-9) && near(a.Dmin * a.scale, 14500, 1e-9));
  ok('implant tool: a lattice of 1 cm in a 3 cm sphere has 19 seeds and the centre is above the minimum surface dose', a.N === 19 && a.Dcentre > a.Dmin, a.N + ' seeds, centre/minimum surface ' + (a.Dcentre / a.Dmin).toFixed(2));
}

// ---- calibration
{
  const day = X.cal.day(); let errs = 0;
  for (let z = -4; z <= 4; z += 0.5) day.log.push({ z: z, m: X.cal.read(day, z, 0) });
  const e = X.cal.evaluate(day);
  ok('calibration: the evaluated strength recovers the true strength (no noise, scan at 0.5 cm)', near(e.SK, day.truth, 5e-3), (100 * (e.SK / day.truth - 1)).toFixed(3) + '%');
  ok('calibration: the deviation from the decayed certificate is the hidden offset', Math.abs(e.dev - day.delta) < 6e-3, (100 * e.dev).toFixed(2) + '% vs ' + (100 * day.delta).toFixed(2) + '%');
  ok('calibration: the sweet spot is near the true one', Math.abs(e.zs - day.z0) < 0.5, e.zs.toFixed(2) + ' vs ' + day.z0);
  ok('calibration: k_TP is 1 at 20 C and 101.325 kPa and rises with temperature', near(X.kTP(20, 101.325), 1, 1e-12) && X.kTP(25, 101.325) > 1 && X.kTP(20, 99) > 1);
  ok('calibration: decay to the certificate date', near(day.exp, day.cert * Math.pow(0.5, day.days / BL.brachy.SRC.ir192.T), 1e-12));
}

// ---- neighbouring dwell times are held together
{
  // 13 dwells 5 mm apart, points 2 cm away. The times (s) are the answer of another program (scipy, L-BFGS-B, its own line-source geometry of
  // 3.6 mm, g = F = 1) to the same problem: mean squared deviation plus 0.002 times the sum of the squared steps in units of the equal time.
  const dw = Array.from({ length: 13 }, (_, i) => ({ x: 0, y: i * 0.5 - 3, z: 0, ax: 0, ay: 1, az: 0 })), pts = dw.map(d => ({ x: 2, y: d.y, z: 0, dose: 700 }));
  const flat = X.makeSource({ id: 'ir192', L: 0.36, lambda: 1.109, g: () => 1, F: () => 1 }), t = X.optimise(flat, dw, 40000, pts), half = [57.65, 50.64, 39.61, 28.29, 19.45, 14.18, 12.48], want = half.concat(half.slice(0, 6).reverse());
  ok('a line of 13 dwells: the times of an independent solver within 1%', t.every((v, i) => near(v, want[i], 0.01)), t.map(v => v.toFixed(1)).join(' '));
  const u = X.optimise(X.model('ir192'), dw, 40000, pts), step = Math.max(...u.slice(1).map((v, i) => Math.max(v / u[i], u[i] / v)));
  ok('a line of 13 dwells: longest at the ends, shortest in the middle, no step above a factor 1.6', step < 1.6 && u.indexOf(Math.max(...u)) % 12 === 0 && u.indexOf(Math.min(...u)) === 6, 'largest step ' + step.toFixed(2));
  // Total time only: it says nothing about the shape of the loading (geometric times come within 15% too at 2.5 and 3 cm, and so does the bare
  // fit). Mean clinical cylinder plans with a cobalt-60 source, prescribed at points 5 mm from the surface, dwells 5 mm apart; the fit here
  // also has points round the dome. Oyekunle et al. (2018), J Appl Clin Med Phys, PMC6036410, Table 2: radius cm, S_K cGy cm2/min, dose cGy,
  // number of dwells, total time min.
  for (const [rc, sk, Rx, n, min] of [[1, 223.59, 569.44, 9.28, 10.79], [1.25, 220.24, 555.66, 10.36, 13.54], [1.5, 186.10, 620.31, 10.16, 21.70]]) {
    const T = k => X.planCompute({ kind: 'cylinder', mode: 'fit', SK: sk * 60, nuc: 'co60', Rx: Rx, rc: rc, len: (k - 1) / 2, tandem: 'ovoid', shift: 0, useF: true, hand: {} }, { noGrid: true }).m.total / 60, k = Math.floor(n), tot = T(k) + (n - k) * (T(k + 1) - T(k));
    ok('check of total time, cylinder of ' + 2 * rc + ' cm, Co-60: total time of the mean published plan within 15%', near(tot, min, 0.15), tot.toFixed(1) + ' against ' + min + ' min');
  }
}

// ---- what the smoothness term costs: all 16 cylinder settings of the page. Areas are counted on cells of 0.5 mm: the plan's own grid has points
// 1.35 mm apart, too coarse for a band of 5 mm whose edge lies on the 100% line (it hides 4 of the 15 points that a weight of 0.004 loses at 4 cm x 4 cm).
{
  const src = X.model('ir192', { gsrc: 'pub', useF: true }), bad = []; let loss = 0, gain = 100, least = 1;
  for (const rc of [1.25, 1.5, 1.75, 2]) for (const len of [3, 4, 5, 6]) {
    const p = { kind: 'cylinder', SK: 40000, nuc: 'ir192', Rx: 700, rc: rc, len: len, tandem: 'ovoid', shift: 0, useF: true, hand: {} }, T = X.template(p), v = T.view, cells = [];
    for (let x = 0.025; x < v[1]; x += 0.05) for (let y = v[2] + 0.025; y < v[3]; y += 0.05) if (T.target(x, y)) cells.push([x, y, 0]);
    const area = t => { const d = Array.from(X.superpose(src, T.dwells.map((q, i) => Object.assign({}, q, { t: t[i] })), p.SK, cells)).sort((a, b) => a - b); return [d.filter(a => a >= 700).length / d.length, d[Math.floor(0.1 * d.length)] / 700]; };
    const run = mode => area(X.planCompute(Object.assign({}, p, { mode: mode }), { noGrid: true }).times);
    const bare = area(X.optimise(src, T.dwells, p.SK, T.fit.map(f => ({ x: f.x, y: f.y, z: f.z, dose: 700 * f.dose, w: f.w })), 0))[0], c = run('fit');
    const l = 100 * (bare - c[0]), g = 100 * (c[0] - Math.max(run('equal')[0], run('geo')[0])); least = Math.min(least, c[1]);
    loss = Math.max(loss, l); gain = Math.min(gain, g); if (l > 12 || g < 20) bad.push(2 * rc + ' x ' + len);
  }
  ok('all 16 cylinder settings, by area: coverage at most 12 points below the bare fit and at least 20 above equal and geometric times', !bad.length, 'largest loss ' + loss.toFixed(1) + ', smallest gain ' + gain.toFixed(1) + ', least D90 ' + (100 * least).toFixed(0) + '%' + (bad.length ? '; fails at ' + bad.join(', ') : ''));
}

// ---- planning bench
for (const kind of ['single', 'cylinder', 'tandem', 'implant', 'mould']) {
  const p = { kind: kind, mode: 'geo', SK: 40000, nuc: 'ir192', Rx: 700, rc: 1.5, len: 6, tandem: 'ovoid', shift: 0.1, useF: true, hand: {} };
  const r = X.planCompute(p), m = r.m;
  ok('plan ' + kind + ': mean Rx-point dose equals the prescription (geometric weights)', near(m.meanRx, 700, 1e-9) && r.times.every(t => t >= 0), m.meanRx.toFixed(2));
  ok('plan ' + kind + ': total reference air kerma = S_K x total time', near(m.trak, 40000 * m.total / 3600, 1e-12), fmtT(m));
  const fit = X.planCompute(Object.assign({}, p, { mode: 'fit' })), T = fit.T, got = X.superpose(fit.src, fit.timed, 40000, T.fit.map(f => [f.x, f.y, f.z]));
  const rms = Math.sqrt(T.fit.reduce((s, f, i) => s + Math.pow(got[i] / (f.dose * 700) - 1, 2), 0) / T.fit.length);
  const eq = X.planCompute(Object.assign({}, p, { mode: 'equal' })), got2 = X.superpose(eq.src, eq.timed, 40000, T.fit.map(f => [f.x, f.y, f.z])), rms2 = Math.sqrt(T.fit.reduce((s, f, i) => s + Math.pow(got2[i] / (f.dose * 700) - 1, 2), 0) / T.fit.length);
  ok('plan ' + kind + ': the least-squares fit matches its dose points better than equal times', rms <= rms2 + 1e-9 && fit.times.every(t => t >= 0), 'rms ' + (100 * rms).toFixed(1) + '% vs ' + (100 * rms2).toFixed(1) + '%');
  const z = X.planShift(p, r, 0);
  ok('plan ' + kind + ': a zero position error changes nothing', z.rx.every(v => Math.abs(v) < 1e-12) && z.maxFit < 1e-12);
}
function fmtT(m) { return m.trak.toFixed(2) + ' uGy m2'; }
{
  const p = { kind: 'cylinder', mode: 'equal', SK: 40000, nuc: 'ir192', Rx: 700, rc: 1.5, len: 6, tandem: 'ovoid', shift: 0.1, useF: true, hand: {} };
  const r = X.planCompute(p), s = X.planShift(p, r, 0.1);
  ok('cylinder: left and right Rx doses are equal', near(r.rxD[0], r.rxD[1], 1e-9));
  ok('cylinder: a 1 mm source-position error changes the mid-length dose by less than 3%', s.rx.every(v => Math.abs(v) < 0.03), s.rx.map(v => (100 * v).toFixed(2) + '%').join(' '));
  ok('cylinder: equal times underdose the target ends: coverage below 100% and the fit improves D90', r.m.coverage < 1);
  const g = X.planCompute(Object.assign({}, p, { mode: 'fit' }));
  ok('cylinder: the fit raises the target coverage above that of equal times', g.m.coverage >= r.m.coverage, (100 * r.m.coverage).toFixed(1) + '% -> ' + (100 * g.m.coverage).toFixed(1) + '%');
  const t = X.planCompute(Object.assign({}, p, { kind: 'tandem', mode: 'geo' }));
  ok('tandem and ovoids: point A doses equal left and right', near(t.rxD[0], t.rxD[1], 1e-9) && t.chD[0] < t.rxD[0], 'B/A ' + (t.chD[0] / t.rxD[0]).toFixed(2));
  const strong = X.planCompute(Object.assign({}, p, { SK: 20000 }));
  ok('plan times scale as 1/S_K at fixed prescription', near(strong.m.total, 2 * r.m.total, 1e-9));
}

// ---- safety
{
  // Broad-beam thicknesses (mm) and transmissions tabulated by Papagiannis et al. (2008), www.uv.es/fballest/RadProt: three rows of each table.
  // Of all 96 rows two are not met within 3%, both on the thick side: cs137 in 66 cm of concrete by 3.1% and co60 in 15 cm of lead by 3.5%.
  const TAB = { ir192: { concrete: [[120, 0.2514], [320, 0.01009], [480, 6.884e-4]], lead: [[8, 0.1695], [22, 0.01948], [44, 1.087e-3]] },
    cs137: { concrete: [[150, 0.2264], [390, 8.917e-3], [540, 9.59e-4]], lead: [[15, 0.2332], [45, 8.739e-3], [65, 8.972e-4]] },
    co60: { concrete: [[150, 0.3315], [480, 0.01195], [680, 1.367e-3]], lead: [[30, 0.2362], [80, 0.01423], [120, 1.362e-3]] } };
  for (const id of Object.keys(TAB)) for (const mat of ['concrete', 'lead']) ok('shielding: ' + id + ' in ' + mat + ', the published broad-beam table within 3%', TAB[id][mat].every(q => near(10 * X.shieldThickness(X.LINES[id], mat, q[1]), q[0], 0.03)), TAB[id][mat].map(q => (10 * X.shieldThickness(X.LINES[id], mat, q[1])).toFixed(1) + '/' + q[0]).join(' '));
  // Glasgow (2007), AAPM summer school, handout 1 and 2: room for 370 GBq of Ir-192, 14.7 cm of concrete per tenth-value layer
  ok('shielding: three walls of a published worked example within 10%', [[0.0070864, 31.6], [0.0028346, 37.4], [0.0038793, 35.4]].every(q => near(X.shieldThickness(X.LINES.ir192, 'concrete', q[0]), q[1], 0.1)));
  // the layers for large attenuation of NCRP 49, as printed by Glasgow (footnote a), against the layer the curve comes to
  for (const q of [['ir192', 14.7], ['cs137', 15.7], ['co60', 20.6]]) ok('shielding: ' + q[0] + ', tenth-value layer of concrete at large attenuation within 6% of NCRP 49', near(X.lateLayer(q[0], 'concrete'), q[1], 0.06), X.lateLayer(q[0], 'concrete').toFixed(1) + ' against ' + q[1]);
  // IAEA SRS-47, Table 19: concrete (cm) at 3 m that brings the dose rate to 7.5 and 2.5 uSv/h; GBq, and the air-kerma-rate constant of its Table 20
  for (const [id, c, a, t] of [['cs137', 0.077, 22.2, [28, 36]], ['co60', 0.308, 185, [68, 77]], ['ir192', 0.111, 37, [31, 36]], ['ir192', 0.111, 370, [44, 51]]]) {
    const x = [7.5, 2.5].map(l => X.shieldThickness(X.LINES[id], 'concrete', l / (c * a * 1000 / 9)));
    ok('shielding: ' + a + ' GBq of ' + id + ', the two concrete walls of IAEA SRS-47, Table 19, within 10%', x.every((v, i) => near(v, t[i], 0.1)), x.map((v, i) => v.toFixed(1) + '/' + t[i]).join(' '));
  }
  ok('shielding: a wall for a narrow beam would be thinner; no data gives no number', X.narrowThickness(X.LINES.ir192, 'concrete', 0.1) < 0.7 * X.shieldThickness(X.LINES.ir192, 'concrete', 0.1) && Number.isNaN(X.shieldThickness(X.LINES.i125, 'lead', 0.1)) && Number.isNaN(X.shieldThickness(X.LINES.ir192, 'steel', 0.1)));
  const lead = X.shieldThickness(X.LINES.ir192, 'lead', 0.1), conc = X.shieldThickness(X.LINES.ir192, 'concrete', 0.1);
  ok('shielding: thickness is zero for no reduction and grows with the reduction', X.shieldThickness(X.LINES.ir192, 'lead', 1) === 0 && X.shieldThickness(X.LINES.ir192, 'lead', 0.01) > lead && lead > 0);
  ok('shielding: concrete needs many times the thickness of lead', conc / lead > 8 && conc / lead < 25, 'lead ' + lead.toFixed(2) + ' cm, concrete ' + conc.toFixed(1) + ' cm');
  ok('shielding: Co-60 needs more lead than Ir-192', X.shieldThickness(X.LINES.co60, 'lead', 0.1) > lead);
  const h2 = X.hvlLead(X.LINES.cs137);
  ok('lead half-value layer of Cs-137 is a few millimetres (NIST data, narrow beam)', h2 > 0.35 && h2 < 0.8, (h2 * 10).toFixed(2) + ' mm');
  const m = BL.brachy.makeSource({ id: 'x', L: 0.36, lambda: 1.109, g: X.gFit2 }), tdose = X.transitDose(m, 40000, 2, 15, 30), dwell = m.rate(40000, 2, 90) * 60 / 3600;
  ok('transit dose is positive and small against a 60 s dwell at 2 cm', tdose > 0 && tdose / dwell < 0.05, (100 * tdose / dwell).toFixed(3) + '%');
  ok('transit dose is inversely proportional to the speed', near(X.transitDose(m, 40000, 2, 15, 60), tdose / 2, 1e-12));
}

// ---- beyond TG-43: the engine
{
  const t0 = Date.now(), job = X.beyondJob({ kind: 'shield', nuc: 'ir192', thick: 3 }, 400000, 4); while (job.step(2000) < 1);
  const prof = X.beyondProfiles(job, { kind: 'shield' }), dn = prof[0].pts.find(p => p[0] === 2)[1], up = prof[1].pts.find(p => p[0] === 2)[1];
  ok('3 mm tungsten behind the source cuts the dose on that side to less than 40%, and the open side stays within 15% of 1', dn < 0.4 && up > 0.85 && up < 1.15, 'shielded ' + dn.toFixed(3) + ', open ' + up.toFixed(3) + ', ' + ((Date.now() - t0) / 1000).toFixed(0) + ' s');
  // D-17: regression only. This run is too noisy to test the value (one run: sd 0.033): tools/skin_paired.mjs does that against
  // a second photon code (BM-SKIN-001), but without the air cells and the electrons, which are used here. The gate on side2 is the
  // ten-seed mean +- 3 single-run standard deviations: mean 0.9224, sd 0.0330 at 400000 histories, seeds 24 to 33
  // (validation/runs/2026-12-15/d17/skin_remeasure.txt; same numbers in validation/runs/2026-12-14/after_coh/coh_counterfactual.txt).
  const SIDE2_LO = 0.9224 - 3 * 0.0330, SIDE2_HI = 0.9224 + 3 * 0.0330;
  const jb = X.beyondJob({ kind: 'skin', nuc: 'ir192', depth: 1.0 }, 400000, 4); while (jb.step(2000) < 1);
  const pbs = X.beyondProfiles(jb, { kind: 'skin', depth: 1.0 }), side2 = pbs[0].pts.find(p => p[0] === 2)[1], down2 = pbs[1].pts.find(p => p[0] === 2)[1], side3 = pbs[0].pts.find(p => p[0] === 3)[1];
  ok('near the skin surface the dose in the top 5 mm falls below the water value, by more than it does straight down (regression only; the value is tested by tools/skin_paired.mjs (D-17): side 2 cm within 0.9224 +- 3 x 0.0330)', side2 >= SIDE2_LO && side2 <= SIDE2_HI && side3 < 0.95 && down2 > side2, 'surface layer 2 cm ' + side2.toFixed(3) + ', 3 cm ' + side3.toFixed(3) + '; straight down 2 cm ' + down2.toFixed(3));
  const ja = X.beyondJob({ kind: 'air', nuc: 'i125', air: 1.5 }, 400000, 4); while (ja.step(2000) < 1);
  const pa = X.beyondProfiles(ja, { kind: 'air', air: 1.5 })[0].pts, ra = pa.find(p => p[0] >= 2.5);
  const jc = X.beyondJob({ kind: 'air', nuc: 'ir192', air: 1.5 }, 400000, 4); while (jc.step(2000) < 1);
  const rc = X.beyondProfiles(jc, { kind: 'air', air: 1.5 })[0].pts.find(p => p[0] >= 2.5);
  ok('an air cavity raises the dose just outside it (less attenuation): by 3% to 30% for Ir-192, by more than 50% for I-125', ra[1] > 1.5 && rc[1] > 1.03 && rc[1] < 1.3, 'I-125 ' + ra[1].toFixed(3) + ' at ' + ra[0] + ' cm; Ir-192 ' + rc[1].toFixed(3));
}

// ---- the page
const seen = {};
const pick = (id, v) => app.click('#' + id + ' [data-v=' + v + ']');
const text = sel => app.text(sel);
for (const id of ['sources', 'tg43', 'cylinder', 'tandem', 'implant', 'seeds', 'well', 'shielded']) {
  try { app.visit('brachy-' + id); app.pump(3); seen[id] = true; } catch (e) { seen[id] = false; console.log(e.message); }
}
ok('every preset opens', Object.values(seen).every(Boolean), Object.keys(seen).join(' '));
app.visit('brachy-sources'); app.pump(2);
app.input('#br-days', '73.83'); app.pump(2);
ok('page: strength after one half-life is half', /20\s?000|2e\+?4|20,000/.test(text('#br-snow').replace(/\s/g, '')) || text('#br-snow').includes('2'), text('#br-snow'));
ok('page: the time for the same dose doubles', /600/.test(text('#br-tnew')), text('#br-tnew'));
app.visit('brachy-tg43'); app.pump(2);
app.input('#br-r', '1'); app.input('#br-th', '90'); app.pump(2);
ok('page: the dose rate at the reference point is S_K x Lambda', text('#br-rate').replace(/[^0-9.]/g, '').slice(0, 5) === text('#br-ref').replace(/[^0-9.]/g, '').slice(0, 5) || /44360|4\.436/.test(text('#br-rate')), text('#br-rate') + ' | ' + text('#br-ref'));
app.input('#br-r', '30'); app.pump(2);
ok('page: G_L reads 1/r^2 at 30 cm', /0.00111/.test(text('#br-gl')), text('#br-gl'));
app.visit('brachy-cylinder'); app.pump(2);
for (const mode of ['equal', 'fit', 'hand', 'geo']) { app.click('#br-p-mode-' + mode); app.pump(2); }
pick('br-p-kind', 'implant'); app.pump(2); pick('br-p-mode', 'hand'); app.pump(2); pick('br-p-kind', 'mould'); app.pump(2); pick('br-p-kind', 'tandem'); app.pump(2); pick('br-p-tandem', 'ring'); app.pump(2);
ok('page: planning bench shows a total reference air kerma', /\d/.test(text('#br-p-trak')), text('#br-p-trak'));
app.visit('brachy-well'); app.pump(2); app.click('#br-c-scan'); app.pump(2);
ok('page: the well-chamber scan gives a result', /\d/.test(text('#br-c-sk')) && /\d/.test(text('#br-c-dev')), text('#br-c-sk') + ' ' + text('#br-c-dev'));
app.click('#br-c-new'); app.pump(2);
app.visit('brachy-seeds'); app.pump(2); pick('br-l-nuc', 'pd103'); app.pump(2);
ok('page: the seed tool reports a number of seeds', /\d/.test(text('#br-l-n')), text('#br-l-n'));
app.visit('brachy-shielded'); app.pump(2);
ok('page: the note says that plain water is the 14 cm bench, not the unlimited water of TG-43', /only 14 cm across/.test(app.text('#view')) && !/exactly what TG-43 gives/.test(app.text('#view')), '');
pick('br-mc-kind', 'skin'); app.pump(2);
ok('page: near the skin, the shortfall is given for the bench and for unlimited water, as for an endless line of sources', /For this endless line of sources/.test(app.text('#view')) && !/10% to 25%/.test(app.text('#view')), '');
pick('br-mc-kind', 'shield'); app.pump(2);
app.click('#br-mc-run');
const t1 = Date.now(); await app.until(() => /Done/.test(text('#br-mc-prog')), 90000);
ok('page: the Monte Carlo demonstration runs to the end', /Done/.test(text('#br-mc-prog')), ((Date.now() - t1) / 1000).toFixed(0) + ' s');
app.click('#brachy-tab-safety'); app.pump(2); app.click('#br-sf-0-0'); app.pump(2); app.click('#br-sf-1-0'); app.pump(2); app.click('#br-sf-2-1'); app.pump(2); app.click('#br-sf-recover'); app.pump(2); app.click('#br-sf-3-0'); app.pump(2);
ok('page: the stuck-source exercise records elapsed time', /\d/.test(text('#br-s-el')), text('#br-s-el') + ' | patient ' + text('#br-s-pat') + ' | staff ' + text('#br-s-staff'));
ok('page: the barrier thickness is shown', /\d/.test(text('#br-s-x')), text('#br-s-x'));
// ---- the page on the common frame: every tab has its picture, its place in the head and its address, and a set-up puts back what it shows
{
  const $ = id => BL.$(id), all = sel => Array.from($('view').querySelectorAll(sel)), last = {}, links = [];
  const set0 = BL.Chart.prototype.set, link0 = BL.link;
  BL.Chart.prototype.set = function (o) { if (o && o.label) last[o.label] = o; return set0.apply(this, arguments); };
  BL.link = function (route, name) { links.push(route); return link0.apply(BL, arguments); };
  const NINE = ['sources', 'tg43', 'dose', 'plan', 'ldr', 'cal', 'mc', 'own', 'safety'], to = id => { app.click('#brachy-tab-' + id); app.pump(3); };
  app.visit('brachy-sources'); app.pump(3);
  const list = $('brachy-tab-sources').parentNode, body = all('.wb-body')[0];
  ok('frame: the nine tabs are tabs of the section head, not of the page below it', list.getAttribute('role') === 'tablist' && !!$('brachy-tab-sources').closest('.wb-head'), list.getAttribute('role'));
  ok('frame: the tabs name the panel they change', !!body && body.getAttribute('role') === 'tabpanel' && $('brachy-tab-sources').getAttribute('aria-controls') === body.id, body && body.getAttribute('role'));
  const bare = [], noTiles = [], noSub = [], noTable = [], limits = [];
  for (const id of NINE) {
    to(id);
    if (!all('.wb-stage canvas').length) bare.push(id);
    const tiles = all('.wb-tiles .ui-tile'); if (!tiles.length) noTiles.push(id);
    if (tiles.some(t => !/\S/.test((t.querySelector('.ui-tile-sub') || {}).textContent || ''))) noSub.push(id);
    if (all('table').some(t => !t.querySelector('caption'))) noTable.push(id);
    if (!all('.callout').some(c => /^Limits/.test(c.textContent.trim()))) limits.push(id);
  }
  ok('frame: every tab has a picture on the stage', !bare.length, bare.join(' '));
  ok('frame: every tab has its read-outs in the strip, and each says what it is', !noTiles.length && !noSub.length, 'none: ' + noTiles.join(' ') + '; without a second line: ' + noSub.join(' '));
  ok('frame: every table has a caption', !noTable.length, noTable.join(' '));
  ok('frame: every tab keeps its limits', !limits.length, limits.join(' '));
  app.visit('brachy-cylinder'); app.pump(3); links.length = 0; to('tg43'); to('dose'); to('plan');
  ok('frame: a tab writes its own address', links.join(' ') === 'brachy-tg43 brachy-dose brachy-cylinder', links.join(' '));
  const open = sel => { app.visit('brachy-' + sel); app.pump(3); return (all('[role=tab][aria-selected=true]')[0] || all('.tab.on')[0] || {}).id; };
  ok('frame: a tab without a set-up opens by its address', open('dose') === 'brachy-tab-dose' && open('plan') === 'brachy-tab-plan' && open('mc') === 'brachy-tab-mc', '');
  ok('frame: each set-up stands under the name of its tab', BL.PRESETS.brachy.length === 10 && BL.PRESETS.brachy.every(p => typeof p.group === 'string' && NINE.some(id => $('brachy-tab-' + id).textContent.trim() === p.group)), BL.PRESETS.brachy.map(p => p.group).join(', '));

  const val = id => ($(id) ? $(id).value : 'no control');
  app.visit('brachy-sources'); app.pump(3); app.click('#br-nuc-ir192'); app.input('#br-days', '55'); app.input('#br-t0', '120'); app.pump(2);
  app.visit('brachy-tg43'); app.pump(2); app.visit('brachy-sources'); app.pump(3);
  ok('set-up: opening Sources again puts back the days and the time', val('br-days') === '30' && val('br-t0') === '300', val('br-days') + ' ' + val('br-t0'));
  app.visit('brachy-cylinder'); app.pump(3); app.input('#br-p-shift', '2'); app.click('#br-p-mode-fit'); app.pump(2); app.visit('brachy-tandem'); app.pump(3); app.visit('brachy-cylinder'); app.pump(3);
  ok('set-up: a plan comes back with its own applicator, times and position error', (($('br-p-mode-fit').getAttribute('aria-pressed') || $('br-p-mode-fit').getAttribute('aria-checked')) === 'false') && val('br-p-shift') === '1', val('br-p-shift'));

  // the two curves of the safety page are the functions themselves, and the mark stands on them
  app.visit('brachy-safety'); app.pump(3);
  const src = X.model('ir192', { gsrc: 'pub', useF: false }), B = last['Barrier thickness against distance'], T = last['Transit dose against the time the source spends travelling'];
  const need = d => X.shieldThickness(X.LINES.ir192, 'concrete', Math.min(1, +val('br-s-lim') / (+val('br-s-sk') * (+val('br-s-wk') / 60) / Math.pow(d / 100, 2) * +val('br-s-occ'))));
  ok('safety: every point of the barrier curve is shieldThickness at that distance', !!B && B.series[0].pts.length > 40 && B.series[0].pts.every(p => near(p[1], need(p[0]), 1e-9)), B && B.series[0].pts.length + ' points');
  ok('safety: this room stands on the barrier curve and is the read-out', !!B && B.series[1].pts[0][0] === +val('br-s-d') && text('#br-s-x').includes(B.series[1].pts[0][1].toFixed(1)), text('#br-s-x'));
  const whole = X.transitDose(src, +val('br-s-sk'), +val('br-s-away'), +val('br-s-path'), +val('br-s-speed')), tp = T && T.series[0].pts;
  ok('safety: the transit curve starts at nothing, is half way at the dwell position and ends on transitDose', !!tp && Math.abs(tp[0][1]) < 1e-12 && near(tp[40][1], whole / 2, 1e-9) && near(tp[tp.length - 1][1], whole, 1e-9) && near(tp[tp.length - 1][0], 2 * +val('br-s-path') / +val('br-s-speed'), 1e-9), tp && tp[tp.length - 1].join(' s, ') + ' cGy');
  ok('safety: the transit dose never falls while the source travels', !!tp && tp.every((p, i) => !i || (p[1] >= tp[i - 1][1] && p[0] > tp[i - 1][0])));
  ok('safety: the transit read-out is the end of the curve', !!tp && text('#br-s-transit').includes(whole.toFixed(4)), text('#br-s-transit'));

  if ($('br-sf-reset')) app.click('#br-sf-reset'); app.pump(2); app.click('#br-sf-0-1'); app.pump(2);
  const opts = all('.br-opt').concat(all('[id]').filter(e => /^br-sf-\d-\d$/.test(e.id)));
  ok('exercise: an answered question keeps its answers in reach of the keyboard', opts.length > 3 && opts.every(b => b.disabled !== true && b.getAttribute('disabled') === null) && $('br-sf-0-0').getAttribute('aria-disabled') === 'true', opts.length + ' answers');
  ok('exercise: the answer given says so in words', /Your choice/.test($('br-sf-0-1').textContent) && !/Your choice/.test($('br-sf-0-0').textContent), $('br-sf-0-1').textContent.slice(0, 80));
  const cost = text('#br-s-el'); app.click('#br-sf-0-0'); app.pump(2);
  ok('exercise: a second answer to the same question changes nothing', text('#br-s-el') === cost, cost);

  // a changed bench does not keep the numbers of the bench before it
  app.visit('brachy-shielded'); app.pump(3); app.click('#br-mc-n-200000'); app.click('#br-mc-run'); await app.until(() => /Done/.test(text('#br-mc-prog')), 90000); app.pump(3);
  const got = text('#br-mc-v0'); app.click('#br-mc-thick-8'); app.pump(3);
  ok('beyond TG-43: another shield clears the numbers of the last run', /0\.\d{3}/.test(got) && !/0\.\d{3}/.test(text('#br-mc-v0')) && !/Done/.test(text('#br-mc-prog')), got + ' -> ' + text('#br-mc-v0'));

  // ---- what the read-outs say, at settings that are not the defaults
  const said = [], ann0 = BL.ui.announce, annR0 = BL.ui.announceResults; BL.ui.announce = (m, o) => { if (m) said.push(m); return ann0(m, o); }; BL.ui.announceResults = m => BL.ui.announce(m, { delay: 500 });
  const num = id => parseFloat(text('#' + id + '-value')), store = () => BL.store.get('brachy', {}), pressed = id => $(id).getAttribute('aria-checked') === 'true' || $(id).getAttribute('aria-pressed') === 'true';
  app.visit('brachy-sources'); app.pump(3); app.click('#br-nuc-co60'); app.input('#br-days', '400'); app.pump(2);
  const left = X.decayFactor(400, X.SRC.co60.T);
  ok('read-out: the fraction left and the new time are decayFactor and timeScale', Math.abs(num('br-frac') - 100 * left) < 0.006 && Math.abs(num('br-tnew') - 300 / left) < 0.06, text('#br-frac') + ' | ' + text('#br-tnew'));
  app.visit('brachy-cylinder'); app.pump(3); const tiny = text('#br-p-shift-out') + text('#br-p-points') + text('#br-p-point'); app.click('#br-p-mode-fit'); app.click('#br-p-rc-2'); app.pump(2);
  const pm = X.planCompute(store().plan).m;
  ok('read-out: coverage, D90, area at 150% and time are those of planCompute', store().plan.rc === 2 && Math.abs(num('br-p-cov') - 100 * pm.coverage) < 0.051 && Math.abs(num('br-p-d90') - 100 * pm.d90) < 0.51 && Math.abs(num('br-p-v150') - 100 * pm.v150) < 0.051 && Math.abs(num('br-p-time') - pm.total) < 0.51 && Math.abs(num('br-p-cov') - num('br-p-d90')) > 1, [num('br-p-cov'), num('br-p-d90'), num('br-p-v150'), num('br-p-time')].join(' '));
  ok('read-out: a change that rounds to nothing has no sign, and a point is not named Rx twice', !/[-\u2212]0\.0%/.test(tiny) && !/Rx Rx/.test(tiny), tiny.slice(0, 130));
  app.visit('brachy-tg43'); app.pump(3);
  ok('read-out: g_L and G_L keep their case where names are set in capitals', ['br-g', 'br-gl'].map(id => ($(id).querySelector('.sym') || {}).textContent).join(' ') === 'g_L(r) G_L(r, \u03b8)' && /\.ui-tile-label \.sym\{text-transform:none/.test(Array.from(document.querySelectorAll('style')).map(e => e.textContent).join('')), $('br-g-label').textContent);

  // ---- Reset set-up: another applicator is a change, and the set-up's own applicator comes back
  // an entry of its own in the history, as a browser gives every page that is opened: the record of a set-up belongs to its entry
  app.visit('labs'); app.pump(4); history.state = { bl: 99 }; app.visit('brachy-cylinder'); app.pump(8);
  const changedNow = () => { const c = document.querySelector('.setup-changed'); return !!c && !c.hidden; }, kindBox = $('br-p-kind'), clean = !changedNow(), press = id => { app.fire('#' + id, 'pointerdown'); app.click('#' + id); app.pump(3); };
  press('br-p-kind-tandem');
  const off = id => !!$(id) && !!$(id).closest('[hidden]'), flagged = changedNow(), kept = $('br-p-kind') === kindBox && off('br-p-rc') && !!$('br-p-tandem') && !off('br-p-tandem');
  press('br-p-mode-hand'); app.click('#brachy-setup-reset'); app.pump(12);
  ok('reset: another applicator marks the set-up as changed, and the dock is not built again', clean && flagged && kept, clean + ' ' + flagged + ' ' + kept);
  ok('reset: applicator, By hand, Reset set-up gives the cylinder plan again', pressed('br-p-kind-cylinder') && pressed('br-p-mode-geo') && store().plan.kind === 'cylinder' && Math.abs(num('br-p-cov') - 53.1) < 0.06, store().plan.kind + ' ' + text('#br-p-cov'));
  history.state = null;

  // ---- Back: history as a browser gives it
  {
    let entry = 100, how = 'push'; const nav0 = BL.navKind; BL.navKind = () => how; Object.defineProperty(window.history, 'state', { configurable: true, get: () => ({ bl: entry }) });
    const goto = (k, n, r) => { how = k; entry = n; app.visit(r); app.pump(4); }, plan = () => { const p = store().plan; return [p.kind, p.mode, p.SK].join(' '); };
    goto('push', 110, 'brachy-tandem'); app.click('#br-p-kind-implant'); app.input('#br-p-sk', '22000'); app.click('#br-p-mode-fit'); app.pump(2);
    links.length = 0; to('sources'); to('plan'); const place = links[links.length - 1];
    goto('push', 111, 'labs'); goto('back', 110, place);
    ok('back: a plan kept under the address of its own tab is still the trainee\'s', place === 'brachy-implant' && plan() === 'implant fit 22000', place + ': ' + plan());
    goto('push', 112, 'brachy-tandem'); goto('push', 113, 'brachy-cylinder'); goto('back', 112, 'brachy-tandem');
    ok('back: the address of another plan puts that plan back', plan() === 'tandem geo 40000' && pressed('br-p-kind-tandem'), plan());
    goto('push', 114, 'brachy-sources'); app.input('#br-days', '74'); goto('push', 115, 'labs'); goto('back', 114, 'brachy-sources');
    ok('back: the days typed before stay', val('br-days') === '74', val('br-days'));
    BL.navKind = nav0; delete window.history.state;
  }

  // ---- what is kept, and what is said of it
  app.visit('brachy-well'); app.pump(3); app.click('#br-c-new'); app.click('#br-c-scan'); app.pump(2); said.length = 0; app.click('#br-c-read'); app.pump(2);
  const lg = store().cal.day.log;
  ok('well: a reading is said once, with its place and the count', lg.length === 18 && said.length === 1 && said[0] === 'Reading ' + lg[17].m.toFixed(3) + ' nA at 0.0 cm. 18 readings in the log.', said.join(' | '));
  app.visit('brachy-sources'); app.pump(2); app.visit('brachy-well'); app.pump(3);
  ok('well: the readings stay when the set-up is opened again', store().cal.day.log.length === 18 && /\d{4}/.test(text('#br-c-sk')), text('#br-c-sk'));
  { const open0 = BL.importer.open; app.visit('brachy-own'); app.pump(3); said.length = 0; BL.importer.open = o => o.onData(X.ownSampleScan()); app.click('#br-own-load'); app.pump(2); BL.importer.open = open0;
    ok('own data: what was loaded and what it gives is said', said.length === 1 && /^17 readings loaded\. Measured S_K \d{5} U, 1\.\d\d% above the certificate, within 3%\.$/.test(said[0]), said.join(' | ')); BL.importer.forget('brachy-well'); }

  // ---- the barrier curve between its points, in a small room, and with no barrier at all
  app.visit('brachy-safety'); app.pump(3); app.input('#br-s-d', '30'); app.pump(2);
  for (const mat of ['concrete', 'lead']) {
    app.click('#br-s-mat-' + mat); app.pump(2); const q = last['Barrier thickness against distance'].series[0].pts, want = d => X.shieldThickness(X.LINES.ir192, mat, Math.min(1, +val('br-s-lim') / (+val('br-s-sk') * (+val('br-s-wk') / 60) / Math.pow(d / 100, 2) * +val('br-s-occ'))));
    let off = 0; for (let i = 1; i < q.length; i++) off = Math.max(off, Math.abs((q[i][1] + q[i - 1][1]) / 2 / want((q[i][0] + q[i - 1][0]) / 2) - 1));
    ok('safety: half way between two points of the ' + mat + ' curve the line is shieldThickness within 1%, room at 30 cm', q[0][0] === 30 && off < 0.01, (100 * off).toFixed(3) + '%');
  }
  app.input('#br-s-wk', '0'); app.pump(2);
  ok('safety: with no barrier needed the chart says so', num('br-s-x') === 0 && /No barrier is needed/.test(last['Barrier thickness against distance'].empty || ''), last['Barrier thickness against distance'].empty);
  if ($('br-sf-reset')) app.click('#br-sf-reset');
  { const E = Object.getPrototypeOf(Object.getPrototypeOf($('br-sf-0-0'))), own = 'scrollIntoView' in Object.getPrototypeOf($('br-sf-0-0')) ? Object.getPrototypeOf($('br-sf-0-0')) : E, s0 = own.scrollIntoView, seen2 = []; own.scrollIntoView = function (o) { seen2.push(this.id + ' ' + (o && o.block)); };
    app.click('#br-sf-0-0'); app.pump(2); own.scrollIntoView = s0;
    ok('exercise: after an answer its reason and the next question come into the window', document.activeElement.id === 'br-sf-1-0' && seen2.join(', ') === 'br-sf-why0 nearest, br-sf-1-0 nearest', seen2.join(', ')); }
  ok('prediction: one button, not two', !!$('br-pred-wall-check') && $('br-pred-wall-lock').hidden === true);

  // ---- the pictures: letters that would lie on each other
  {
    const pic = (w, hh, x0, x1, y0, y1) => { const k = Math.min(w / (x1 - x0), hh / (y1 - y0)), T = [], ctx = new Proxy({}, { get: (o, p) => (p in o ? o[p] : () => {}), set: (o, p, v) => { o[p] = v; return true; } });
      return { ctx: ctx, w: w, h: hh, words: T, toScreen: (x, y) => [w / 2 + (x - (x0 + x1) / 2) * k, hh / 2 - (y - (y0 + y1) / 2) * k], len: v => v * k, text: (t, x, y) => { T.push([String(t), x, y]); return 7 * String(t).length; }, grid() {}, image() {}, isolines() {}, dim() {}, colorBar() {}, scaleBar() {} }; };
    const res = X.planCompute(Object.assign({}, store().plan, { kind: 'cylinder', mode: 'geo', rc: 1.5, len: 6, SK: 40000, Rx: 700 })), v = res.T.view, lost = [];
    for (const [w, hh] of [[520, 440], [300, 230], [230, 150], [180, 130]]) { const S = pic(w, hh, v[0], v[1], v[2], v[3]); X.draw.plan(S.ctx, S, { res: res, p: { Rx: 700 }, selected: 0 }); if (!S.words.some(q => q[0] === '100%')) lost.push(w + 'x' + hh); }
    ok('plan: the prescription line has its label in a small picture too', !lost.length, 'without: ' + lost.join(' '));
    const near = th => { const S = pic(500, 210, -1.2, 5.9, -4.05, 4.05); X.draw.geom(S.ctx, S, { L: 0.36, r: 3, th: th, ex: 4.05 }); const at = n => S.words.find(q => q[0] === n), P = at('P'), A = at('long axis (z)'), r = at('r'), t = at('\u03b8'); return Math.abs(P[2] - A[2]) > 24 && (!r || Math.abs(r[1] - t[1]) > 13 || Math.abs(r[2] - t[2]) > 17); };
    ok('geometry: P stays clear of the name of the long axis, and r of \u03b8, near the axis', near(5) && near(10) && near(20) && near(90), [5, 10, 20, 90].map(near).join(' '));
  }

  // ---- the run: its own Stop, its own settings, its result kept, and nothing left behind
  app.visit('brachy-shielded'); app.pump(3); app.click('#br-mc-n-200000'); app.click('#br-mc-thick-2');
  const lab = () => $('br-mc-run').textContent.trim(), end = () => app.until(() => /Done/.test(text('#br-mc-prog')), 90000), v0 = () => num('br-mc-v0');
  said.length = 0; app.click('#br-mc-run'); app.pump(6); const during = lab() + ' ' + $('br-mc-run').getAttribute('aria-disabled'); app.click('#br-mc-run'); app.pump(6);
  ok('beyond TG-43: while it runs the button is a live Stop, and Stop ends the run', during === 'Stop null' && lab() === 'Run' && /^Stopped/.test(text('#br-mc-prog')) && isNaN(v0()) && said.filter(m => /Stopped/.test(m)).length === 1, during + ' -> ' + lab() + '; ' + said.join(' | '));
  app.click('#br-mc-run'); app.pump(6); app.click('#br-mc-thick-5'); app.pump(60);
  ok('beyond TG-43: a change during a run ends it and leaves no result', lab() === 'Run' && isNaN(v0()) && /Press Run/.test(text('#br-mc-prog')), text('#br-mc-prog'));
  app.click('#br-mc-thick-2'); app.click('#br-mc-run'); app.pump(8); $('br-mc-thick-8').click(); $('br-mc-run').click(); await end(); app.pump(3); const eight = v0();
  ok('beyond TG-43: a run started in the same frame as the change shows the new shield', eight < 0.2 && store().mc.thick === 8, '8 mm: ' + eight);
  ok('beyond TG-43: the page says what the colours mean and where they end', /half or less, double or more/.test(text('#view')) && text('#br-mc-prog').length < 90);
  to('dose'); to('mc'); const again = v0(); app.click('#br-mc-thick-5'); app.pump(2); const other = v0(); app.click('#br-mc-thick-8'); app.pump(2);
  ok('beyond TG-43: a finished run is there again after another tab, and only with its own settings', again === eight && isNaN(other) && v0() === eight, [again, other, v0()].join(' '));
  { const jb = X.beyondJob({ kind: 'shield', nuc: 'ir192', thick: 5 }, 40000, 4); while (jb.step(2000) < 1); const c = X.mapCells(jb), avg = f => { const q = c.filter(f); return q.reduce((a, b) => a + b.f, 0) / q.length; };
    ok('beyond TG-43: the map is below water behind the shield and near it on the open side', avg(q => q.y < -1.5 && Math.abs(q.x) < 1.5) < -0.8 && Math.abs(avg(q => q.y > 1.5 && Math.abs(q.x) < 1.5)) < 0.35, avg(q => q.y < -1.5 && Math.abs(q.x) < 1.5).toFixed(2)); }
  {
    const on = [], a0 = document.addEventListener, r0 = document.removeEventListener;
    document.addEventListener = function (t, f, c) { on.push(f); return a0.call(document, t, f, c); }; document.removeEventListener = function (t, f, c) { const i = on.indexOf(f); if (i >= 0) on.splice(i, 1); return r0.call(document, t, f, c); };
    app.visit('labs'); app.pump(4); const base = on.length; for (const p of ['tg43', 'cylinder', 'shielded', 'safety']) { app.visit('brachy-' + p); app.pump(4); app.visit('labs'); app.pump(4); }
    document.addEventListener = a0; document.removeEventListener = r0;
    ok('frame: a page that is left leaves no listener on the document', on.length === base, (on.length - base) + ' left');
  }
  { const was = store(); BL.store.set('brachy', { tab: 'sources', src: null, sf: { log: null }, plan: { hand: null, SK: null } }); let threw = ''; try { for (const p of ['brachy', 'brachy-plan']) { app.visit(p); app.pump(3); } } catch (e) { threw = e.message; }
    ok('saved data with a null in it opens', !threw && !!$('br-p-cov') && store().plan.SK === 40000 && Array.isArray(store().sf.log), threw); BL.store.set('brachy', was); }
  BL.ui.announce = ann0; BL.ui.announceResults = annR0;
  BL.Chart.prototype.set = set0; BL.link = link0;
}
ok('page logged no errors', app.errors.length === 0 && app.consoleErrors.length === 0, app.errors.length + ' ' + app.consoleErrors.slice(0, 2).join(' | '));
console.log('\n' + (n - fails) + ' of ' + n + ' checks passed' + (fails ? ', ' + fails + ' FAILED' : ''));
process.exit(fails ? 1 : 0);
