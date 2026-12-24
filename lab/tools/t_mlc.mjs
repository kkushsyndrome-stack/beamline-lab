// Tests for src/mods/mlc.js (BL.mlc). node tools/t_mlc.mjs
import { boot } from './dom.mjs';
const app = boot({ mods: ['mods/a_beams.js', 'mods/mlc.js'], quiet: true });
if (app.errors.length) { console.log(app.errors.map(e => (e.error && e.error.stack) || e.error)); process.exit(1); }
const BL = app.BL, M = BL.mlc;
let bad = 0;
const ok = (c, msg, extra) => { if (!c) bad++; console.log((c ? 'ok    ' : 'FAIL  ') + msg + (extra !== undefined ? '   ' + extra : '')); };
const f = (x, d = 4) => Number(x).toFixed(d);
const maxAbs = (a, b) => { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; };
const scale = (arr, k) => Float64Array.from(arr, v => v * k);
const N = 20, ROWS = 10, d = 0.5;

// --- 1. leaf-end transmission ---
{
  const g = M.mkGeo();
  const t0 = M.leafEndTransmission(0, g), tin = M.leafEndTransmission(g.dz * 2, g), tneg = M.leafEndTransmission(-1, g);
  ok(Math.abs(t0 - 1) < 1e-9 && Math.abs(tneg - 1) < 1e-12, 'leaf end: transmission is 1 at the apex and on the open side', f(t0));
  ok(Math.abs(tin - g.tIntra) < 1e-12, 'leaf end: far inside the leaf the transmission is the intra-leaf value', f(tin, 5));
  let mono = true, p = 1; for (let x = 0; x < 1; x += 0.005) { const t = M.leafEndTransmission(x, g); if (t > p + 1e-12) mono = false; p = t; }
  ok(mono, 'leaf end: transmission falls monotonically into the leaf');
  const a = M.dlg(M.mkGeo({ R: 8 })), b = M.dlg(M.mkGeo({ R: 32 })), c = M.dlg(M.mkGeo({ ideal: true }));
  ok(a > b && b > 0 && c === 0, 'DLG: positive, falls as the end radius grows (flatter ends), zero for ideal leaves', `R=8: ${f(a * 10, 2)} mm, R=32: ${f(b * 10, 2)} mm`);
  const I1 = M.gapIntegral(1, g, 12), I2 = M.gapIntegral(2, g, 12), bg = g.tIntra + g.tInter * (1 - g.tIntra);
  const slope = (I2 - I1) / 1, dl = (I1 - bg * 12) / (1 - bg) - 1;
  ok(Math.abs(slope - (1 - bg)) < 2e-3 && Math.abs(dl - M.dlg(g)) < 2e-3, 'DLG: agrees with the offset found from the gap integral against gap width', `slope ${f(slope)} (1 - background ${f(1 - bg)}), offset ${f(dl * 10, 3)} mm, DLG ${f(M.dlg(g) * 10, 3)} mm`);
}

// --- 2. sliding window with ideal leaves delivers the target exactly ---
{
  const geo = M.mkGeo({ ideal: true }), G = M.mkGrid(N, d, ROWS, 0.5);
  for (const kind of ['wedge', 'step', 'parotid', 'concave']) {
    const I = scale(M.targetMap(kind, ROWS, N), 50);
    const plan = M.slidingPlan(I, ROWS, N, d, 0, G.mapX0);
    const F = M.deliverSliding(plan, geo, G);
    const xs = new Float64Array(N); for (let j = 0; j < N; j++) xs[j] = G.mapX0 + (j + 0.5) * d;
    let worst = 0;
    for (let r = 0; r < ROWS; r++) { const o = M.slidingIdealRow(plan.rows[r], xs); for (let j = 0; j < N; j++) worst = Math.max(worst, Math.abs(o[j] - I[r * N + j])); }
    const samp = M.sampleBeamlets(F, G);
    ok(worst < 1e-9 && maxAbs(samp, I) < 1e-9, `sliding window, ideal leaves, r=0, pattern ${kind}: delivered = target at the beamlet centres`, `max error ${worst.toExponential(1)} MU, image ${maxAbs(samp, I).toExponential(1)}`);
    let wrong = 0, mxrow = 0;
    for (let r = 0; r < ROWS; r++) { const s = M.positiveGradientMU(I.subarray(r * N, (r + 1) * N)); mxrow = Math.max(mxrow, s); if (Math.abs(plan.rows[r].mu - s) > 1e-9) wrong++; }
    ok(wrong === 0 && Math.abs(plan.MU - mxrow) < 1e-9, `sliding window: row MU equals the sum of positive fluence steps (${kind})`, `plan MU ${f(plan.MU, 3)}`);
  }
  const I = scale(M.targetMap('wedge', ROWS, N), 50), p0 = M.slidingPlan(I, ROWS, N, d, 0, G.mapX0), p1 = M.slidingPlan(I, ROWS, N, d, 4, G.mapX0);
  ok(p1.MU > p0.MU && Math.abs(p1.MU - p0.MU - 4 * d * (N + 1)) < 1e-9, 'sliding window: a leaf-speed limit adds (N+1) r d monitor units', `${f(p0.MU, 2)} -> ${f(p1.MU, 2)} MU`);
  const plan = p1, Fx = M.deliverSliding(plan, geo, G), Fn = M.fluence2D(M.slidingSegments(plan, geo, G, { maxSteps: 2500 }), geo, G);
  let e = 0, mx = 0; for (let i = 0; i < Fx.length; i++) { e = Math.max(e, Math.abs(Fx[i] - Fn[i])); mx = Math.max(mx, Fx[i]); }
  ok(e / mx < 0.02, 'sliding window: time-stepped delivery agrees with the exact arrival-time result', `max difference ${f(100 * e / mx, 2)}% of max`);
  ok(maxAbs(M.sampleBeamlets(Fx, G), I) < 1e-9, 'sliding window with a leaf-speed limit and ideal leaves: still exact at the beamlet centres');
  let vmax = 0; for (const row of plan.rows) for (let k = 1; k < row.x.length; k++) vmax = Math.max(vmax, d / (row.L[k] - row.L[k - 1]), d / (row.T[k] - row.T[k - 1]));
  ok(vmax <= 1 / 4 + 1e-9, 'sliding window: no leaf moves faster than the limit', `max ${f(vmax, 4)} cm/MU vs limit ${f(1 / 4, 4)}`);
}

// --- 3. step and shoot converges ---
{
  const I = scale(M.targetMap('parotid', ROWS, N), 50), G = M.mkGrid(N, d, ROWS, 0.5), errs = [];
  for (const L of [2, 4, 8, 16, 32, 64]) {
    const ss = M.stepAndShoot(I, ROWS, N, d, G.mapX0, L), map = M.segmentsIdealMap(ss.segs, ROWS, N, d, G.mapX0), e = M.mapError(map, I).max;
    errs.push(e);
    ok(e <= 50 / L / 2 + 1e-9, `step and shoot, ${L} levels: error is at most half a level`, `max error ${f(e, 3)} MU, bound ${f(25 / L, 3)}, segments ${ss.segs.length}, MU ${f(ss.MU, 2)}`);
  }
  ok(errs[5] < errs[0] / 10 && errs[4] < errs[2], 'step and shoot: error falls as the number of levels rises', errs.map(v => f(v, 2)).join(', '));
  const ss = M.stepAndShoot(I, ROWS, N, d, G.mapX0, 25);
  let mxrow = 0; for (let r = 0; r < ROWS; r++) mxrow = Math.max(mxrow, M.positiveGradientMU(Float64Array.from(ss.quant.subarray(r * N, (r + 1) * N))) * ss.unit);
  ok(Math.abs(ss.MU - mxrow) < 1e-9, 'step and shoot: total MU equals the sliding-window MU of the quantised map', `${f(ss.MU, 2)} MU`);
  const lim = M.stepAndShoot(I, ROWS, N, d, G.mapX0, 25, { minArea: 6 });
  ok(lim.dropped > 0 && lim.segs.length < ss.segs.length, 'step and shoot: a segment-area limit removes small segments', `${lim.dropped} dropped of ${ss.segs.length}`);
}

// --- 4. tongue and groove only between abutting segments ---
{
  const G = M.mkGrid(N, d, 4, 0.5), mk = tg => M.mkGeo({ tg });
  const open = (r0, r1, a, b) => { const A = new Float64Array(4), B = new Float64Array(4); for (let r = r0; r <= r1; r++) { A[r] = a; B[r] = b; } return { a: A, b: B }; };
  const ix0 = Math.round(-G.x0 / G.dx);
  const strip = (F, r) => F[((r + 1) * G.sub - 1) * G.nx + ix0];      // the groove bin just below row r (boundary between r and r+1)
  const mid = (F, r) => F[Math.floor((r + 0.5) * G.sub) * G.nx + ix0];
  const s1 = open(0, 1, -3, 3), s2 = open(2, 3, -3, 3), segsA = [Object.assign({ w: 10 }, s1), Object.assign({ w: 10 }, s2)];
  const FA = M.fluence2D(segsA, mk(0.1), G), FA0 = M.fluence2D(segsA, mk(0), G);
  const dip = strip(FA, 1) / mid(FA, 1), dip0 = strip(FA0, 1) / mid(FA0, 1);
  ok(dip < 0.35 && Math.abs(dip0 - 1) < 0.05, 'tongue and groove: abutting segments underdose the junction; with no groove there is no underdose', `junction/centre ${f(dip, 3)} with groove, ${f(dip0, 3)} without`);
  ok(Math.abs(strip(FA, 0) / mid(FA, 0) - 1) < 0.02, 'tongue and groove: no dip between two rows that are open together in the same segment', f(strip(FA, 0) / mid(FA, 0), 4));
  const segsB = [{ w: 10, a: new Float64Array(4).fill(-3), b: new Float64Array(4).fill(3) }, { w: 10, a: new Float64Array(4).fill(-2), b: new Float64Array(4).fill(4) }];
  const FB = M.fluence2D(segsB, mk(0.1), G);
  ok(Math.abs(strip(FB, 1) / mid(FB, 1) - 1) < 0.01, 'tongue and groove: segments that are the same in every row give no underdose', f(strip(FB, 1) / mid(FB, 1), 4));
  const D = M.blur2D(FA, G.nx, G.ny, G.dx, G.dy, 0.3), dd = D[(2 * G.sub - 1) * G.nx + ix0] / D[Math.floor(0.5 * G.sub) * G.nx + ix0];
  ok(dd < 0.97 && dd > 0.6, 'tongue and groove: after a 3 mm penumbra the junction dose is a few to ten percent low', f(dd, 3));
}

// --- 5. leaf gap error against gap width ---
{
  const g = M.mkGeo(), gaps = [0.5, 1, 1.5, 2, 3, 4], e = M.gapError(gaps, 0.1, g, 10);
  let dec = true; for (let i = 1; i < e.length; i++) if (e[i] >= e[i - 1]) dec = false;
  ok(dec, 'gap error: the dose error from a 1 mm gap error falls as the gap widens', e.map(v => f(100 * v, 1) + '%').join(' '));
  const ei = M.gapError([1], 0.1, M.mkGeo({ ideal: true }), 10)[0];
  ok(Math.abs(ei - 0.1) < 1e-3, 'gap error: for ideal leaves 1 mm in a 1 cm gap is 10%', f(100 * ei, 2) + '%');
  const e1 = M.gapError([1], 0.1, g, 10)[0];
  ok(e1 > 0.06 && e1 < 0.1, 'gap error: with the DLG and transmission, 1 mm in a 1 cm gap changes the dose by 6 to 10% (computed)', f(100 * e1, 2) + '%');
}

// --- 6. dose ---
{
  const G = M.mkGrid(N, d, ROWS, 0.5), geo = M.mkGeo(), seg = [{ w: 1, a: new Float64Array(ROWS).fill(-5), b: new Float64Array(ROWS).fill(5) }];
  const F = M.fluence2D(seg, geo, G), r = M.doseFromFluence(F, G, 'x6', 5, 10);
  const at = D => D[Math.floor(ROWS * G.sub / 2) * G.nx + Math.floor(G.nx / 2)];
  ok(Math.abs(at(r.D) / r.pdd - 1) < 0.01 && r.sigma > 0.1 && r.sigma < 1, 'dose: the centre of an open 10 cm field gets the depth-dose value', `sigma ${f(r.sigma, 3)} cm, pdd ${f(r.pdd, 3)}`);
  const slit = w => { const s = [{ w: 1, a: new Float64Array(ROWS).fill(-w / 2), b: new Float64Array(ROWS).fill(w / 2) }]; return at(M.doseFromFluence(M.fluence2D(s, geo, G), G, 'x6', 5, 10).D); };
  ok(slit(0.5) < slit(1) && slit(1) < slit(3), 'dose: a narrow slit loses its peak to the penumbra', `${f(slit(0.5), 3)}, ${f(slit(1), 3)}, ${f(slit(3), 3)}`);
}

// --- 7. gamma ---
{
  const G = M.mkGrid(N, d, ROWS, 0.5), geo = M.mkGeo({ tg: 0 }), I = scale(M.targetMap('parotid', ROWS, N), 50);
  const plan = M.slidingPlan(I, ROWS, N, d, 4, G.mapX0), F0 = M.deliverSliding(plan, geo, G, { dlgCorr: true });
  const g0 = M.gamma2D(F0, F0, G, { dta: 0.3, dpct: 3 });
  ok(g0.pass === 1 && g0.max === 0, 'gamma: identical images pass everywhere', f(g0.pass, 3));
  const Fb = M.deliverSliding(plan, geo, G, { dlgCorr: true, err: { bankOff: 0.2 } }), gb = M.gamma2D(F0, Fb, G, { dta: 0.3, dpct: 3 }), gb1 = M.gamma2D(F0, Fb, G, { dta: 0.1, dpct: 1 });
  ok(gb1.pass < gb.pass && gb1.pass < 0.95, 'gamma: a 2 mm bank offset is found by 1%/1 mm and is milder at 3%/3 mm', `${f(100 * gb.pass, 1)}% vs ${f(100 * gb1.pass, 1)}%`);
  const Fs = M.deliverSliding(plan, geo, G, { dlgCorr: true, err: { stuck: { row: 4, bank: 'A', frac: 0.3 } } }), gs = M.gamma2D(F0, Fs, G, { dta: 0.3, dpct: 3 });
  ok(gs.pass < 0.99, 'gamma: a stuck leaf lowers the pass rate at 3%/3 mm', f(100 * gs.pass, 1) + '%');
  const Ft = M.deliverSliding(plan, geo, G, { dlgCorr: true, err: { tScale: 4 } }), gt = M.gamma2D(F0, Ft, G, { dta: 0.3, dpct: 3, threshold: 0.05 });
  console.log('info  transmission x4: pass ' + f(100 * gt.pass, 1) + '% at 3%/3 mm');
}

// --- 8. inverse planning ---
{
  const pat = M.makePatient('symmetric'), infl = M.buildInfluence(pat, 8, {});
  const P = M.makeProblem(pat, infl, { wT: 1, wN: 0, lam: 0 });
  const o = M.optimiser(P, new Float64Array(infl.nc).fill(0.02)); const t0 = Date.now(); o.step(150);
  let mono = true; for (let i = 1; i < o.hist.length; i++) if (o.hist[i] > o.hist[i - 1] + 1e-15) mono = false;
  ok(mono && o.hist[o.hist.length - 1] < o.hist[0] * 0.01, 'optimiser: the objective never rises and falls by two orders of magnitude', `${o.hist[0].toExponential(2)} -> ${o.hist[o.hist.length - 1].toExponential(2)} in ${Date.now() - t0} ms`);
  const st = M.planStats(P, o.D)[0];
  ok(st.cv < 0.02 && st.mean > 0.99 && st.mean < 1.06, 'optimiser: a symmetric case gives a uniform target dose', `mean ${f(st.mean, 3)}, CV ${f(100 * st.cv, 2)}%, min ${f(st.min, 3)}, max ${f(st.max, 3)}`);
  let sd = 0, sm = 0, sy = 0; for (let k = 0; k < infl.nk; k++) { const a = o.x[k], b = o.x[4 * infl.nk + k]; sd = Math.max(sd, Math.abs(a - b)); sm = Math.max(sm, a); sy = Math.max(sy, Math.abs(o.x[k] - o.x[infl.nk - 1 - k])); }
  ok(sd / sm < 0.1, 'optimiser: opposed beams get the same fluence', `max difference ${f(100 * sd / sm, 1)}% of peak`);
  ok(sy / sm < 0.1, 'optimiser: each profile is symmetric about the beam axis', `${f(100 * sy / sm, 1)}%`);
}
{
  const pat = M.makePatient('one'), res = {};
  for (const nb of [3, 7]) {
    const infl = M.buildInfluence(pat, nb, {});
    for (const w of [0.1, 10]) { const P = M.makeProblem(pat, infl, { wO: [w], limO: [0.3], wN: 0.05, lam: 0 }), o = M.optimise(P, new Float64Array(infl.nc).fill(0.05), 120), st = M.planStats(P, o.D); res[nb + '_' + w] = { v95: st[0].v95, oar: st[1].mean, f: o.f }; }
  }
  const s = k => res[k].v95.toFixed(3) + '/' + res[k].oar.toFixed(3);
  ok(res['7_10'].oar < res['7_0.1'].oar && res['7_10'].v95 <= res['7_0.1'].v95 + 0.02, 'trade-off: raising the organ weight lowers the organ dose and costs coverage', `(V95/organ mean) w=0.1 ${s('7_0.1')}, w=10 ${s('7_10')}`);
  ok(res['7_10'].f < res['3_10'].f, 'beams: seven beams reach a lower objective than three', `${res['3_10'].f.toExponential(2)} vs ${res['7_10'].f.toExponential(2)}`);
}
{
  const pat = M.makePatient('one'), infl = M.buildInfluence(pat, 5, {}), r = [];
  for (const lam of [0, 0.05]) { const P = M.makeProblem(pat, infl, { wO: [3], limO: [0.3], wN: 0.05, lam }), o = M.optimise(P, new Float64Array(infl.nc).fill(0.05), 300); r.push(M.roughness(o.x, infl.nk, infl.nb)); }
  ok(r[0] > 1.5 * r[1], 'smoothing: without a smoothness term the fluence is rougher', `roughness ${f(r[0], 3)} vs ${f(r[1], 3)}`);
}

// --- 9. arcs ---
{
  const cps = M.makeArc({ ncp: 24, mod: 0.5, MU: 200 }), mach = { gantryMax: 6, doseRateMax: 600, leafMax: 2.5 };
  const a = M.arcDelivery(cps, mach), slowG = M.arcDelivery(cps, { gantryMax: 3, doseRateMax: 600, leafMax: 2.5 }), slowL = M.arcDelivery(cps, { gantryMax: 6, doseRateMax: 600, leafMax: 0.1 }), slowD = M.arcDelivery(cps, { gantryMax: 6, doseRateMax: 100, leafMax: 2.5 });
  ok(a.time >= a.idealTime - 1e-9 && slowG.time > a.time && slowL.time > a.time && slowD.time > a.time, 'arc: each machine limit lengthens the delivery time', `${f(a.time, 1)} s (gantry-only ${f(a.idealTime, 1)} s); slow gantry ${f(slowG.time, 1)}, slow leaves ${f(slowL.time, 1)}, low dose rate ${f(slowD.time, 1)}`);
  let tot = 0; for (const r of a.rows) tot += r.dMU; ok(Math.abs(tot - 200) < 1e-6, 'arc: the control-point MU add up to the plan MU', f(tot, 3));
  const c0 = M.complexity(M.makeArc({ mod: 0 }), 0.5), c1 = M.complexity(M.makeArc({ mod: 0.9 }), 0.5);
  ok(c1.mci > c0.mci && c0.shape >= 1, 'arc: the complexity index rises with modulation; the shape term is at least 1', `${f(c0.mci, 2)} -> ${f(c1.mci, 2)}`);
  const sh = M.apertureShape(new Float64Array([-1, -1]), new Float64Array([1, 1]), 0.5); ok(Math.abs(sh.area - 2) < 1e-9 && Math.abs(sh.perim - 6) < 1e-9, 'aperture shape: a 2 x 1 cm rectangle has area 2 and perimeter 6', `${sh.area}, ${sh.perim}`);
}

// --- 10. machine limits on segments ---
{
  const a = Float64Array.from([-2, 3, -2, 3]), b = Float64Array.from([2, 6, 2, 6]);
  const v = M.checkSegment({ a, b, w: 1 }, { overTravel: 15, minGap: 0.5, interdigitate: false }), v2 = M.checkSegment({ a, b, w: 1 }, { overTravel: 15, minGap: 0.5, interdigitate: true });
  ok(v.interdig === 3 && v2.interdig === 0, 'machine limits: interdigitation is found when it is not allowed', v.interdig + ' vs ' + v2.interdig);
}

// --- 11. pages ---
{
  const vis = r => { const n0 = app.errors.length, c0 = app.consoleErrors.length; try { app.visit(r); app.pump(3); } catch (e) { ok(false, 'page ' + r + ' threw', String(e && e.stack).split('\n').slice(0, 3).join(' | ')); return false; }
    const good = app.errors.length === n0 && app.consoleErrors.length === c0; ok(good, 'page ' + r + ' opens without errors', good ? '' : String((app.errors[n0] && app.errors[n0].error && app.errors[n0].error.stack) || app.consoleErrors[c0]).split('\n').slice(0, 3).join(' | ')); return good; };
  for (const r of ['mlc', 'mlc-leaf', 'mlc-tongue', 'mlc-dlg', 'mlc-sliding', 'mlc-stepshoot', 'mlc-inverse', 'mlc-vmat', 'mlc-verify', 'mlc-gap']) vis(r);
  const txt = s => { try { return app.text(s); } catch (e) { return '(missing ' + s + ')'; } };
  const act = (what, fn) => { const n0 = app.errors.length, c0 = app.consoleErrors.length; try { fn(); app.pump(3); } catch (e) { ok(false, what + ' threw', String(e && e.stack).split('\n').slice(0, 3).join(' | ')); return; } ok(app.errors.length === n0 && app.consoleErrors.length === c0, what, (app.errors[n0] && String(app.errors[n0].error && app.errors[n0].error.stack).split('\n').slice(0, 2).join(' | ')) || ''); };
  vis('mlc-sliding');
  act('sliding: change the leaf-speed limit', () => app.input('#mlc-vleaf', '1.5'));
  const mu1 = txt('#mlc-seq-readouts'); act('sliding: lower the leaf speed again', () => app.input('#mlc-vleaf', '1'));
  ok(txt('#mlc-seq-readouts') !== mu1, 'sliding: the readouts change when the leaf speed changes');
  for (const p of ['wedge', 'step', 'concave', 'custom']) act('sequencing: pattern ' + p, () => app.click('#mlc-pattern-' + p));
  act('sequencing: brush', () => { app.click('#mlc-brush-1'); });
  act('sequencing: step and shoot', () => app.click('#mlc-delivery-step'));
  act('step and shoot: 20 levels', () => app.input('#mlc-levels', '20'));
  act('step and shoot: area limit', () => app.input('#mlc-minarea', '4'));
  act('step and shoot: interdigitation allowed', () => { const el = app.document.getElementById('mlc-interdig'); el.checked = true; app.click(el); });
  console.log('info  step and shoot readouts: ' + txt('#mlc-seq-readouts').replace(/\s+/g, ' ').slice(0, 260) + ' | ' + txt('#mlc-seg-limits'));
  act('dose tab', () => app.click('#mlc-tab-dose')); act('dose: depth', () => app.input('#mlc-depth', '10')); act('dose: gap error', () => app.input('#mlc-gapd', '0.2'));
  console.log('info  dose readouts: ' + txt('#mlc-dose-readouts').replace(/\s+/g, ' ').slice(0, 240));
  act('inverse tab', () => app.click('#mlc-tab-inv'));
  await app.until(() => /Iterations\s*[1-9]/.test(txt('#mlc-inv-readouts').replace(/\n/g, ' ')), 20000).catch(() => {});
  console.log('info  inverse readouts: ' + txt('#mlc-inv-readouts').replace(/\s+/g, ' ').slice(0, 260));
  act('inverse: more beams', () => app.input('#mlc-nb', '9')); act('inverse: weight', () => app.input('#mlc-w1', '2')); act('inverse: smoothing', () => app.input('#mlc-lam', '0'));
  act('inverse: two organs', () => app.click('#mlc-case-two')); act('inverse: trade-off', () => app.click('#mlc-trade'));
  await app.until(() => /8 of 8/.test(txt('#mlc-inv-note')), 90000).catch(() => {});
  ok(/8 of 8/.test(txt('#mlc-inv-note')), 'inverse: the trade-off sweep completes', txt('#mlc-inv-note').slice(0, 60));
  act('inverse: beam study', () => app.click('#mlc-beamstudy'));
  await app.until(() => (txt('#mlc-inv-table').match(/\d/g) || []).length > 60, 90000).catch(() => {});
  console.log('info  beam study: ' + txt('#mlc-inv-table').replace(/\s+/g, ' ').slice(0, 300));
  act('arcs tab', () => app.click('#mlc-tab-vmat')); act('arcs: modulation', () => app.input('#mlc-vmod', '0.9')); act('arcs: leaf speed', () => app.input('#mlc-vleaf', '0.3'));
  console.log('info  arc readouts: ' + txt('#mlc-vmat-readouts').replace(/\s+/g, ' ').slice(0, 300));
  act('verify tab', () => app.click('#mlc-tab-ver'));
  for (const e of ['none', 'bank', 'stuck', 'trans']) { act('verify: ' + e, () => app.click('#mlc-err-' + e)); console.log('info  verify ' + e + ': ' + txt('#mlc-ver-chip')); }
  act('verify: criterion 1/1', () => app.click('#mlc-crit-1-1'));
  act('collimator tab', () => app.click('#mlc-tab-col')); for (const m of ['leaf', 'tongue', 'dlg']) act('collimator: ' + m, () => app.click('#mlc-mode-' + m));
  act('collimator: leaf width', () => app.click('#mlc-leafw-1')); act('collimator: radius', () => app.input('#mlc-endr', '20'));
  console.log('info  collimator readouts: ' + txt('#mlc-col-readouts').replace(/\s+/g, ' ').slice(0, 200));
  app.visit('home'); app.pump(2);
  ok(app.errors.length === 0, 'leaving the page is clean');
}

// --- the page on the workbench: one frame, named pictures, the leaf editor's keys and click, one id once, Back keeps values ---
{
  const $ = q => app.document.querySelector(q), $$ = q => Array.from(app.document.querySelectorAll(q)), txt = q => ($(q) ? $(q).textContent.replace(/\s+/g, ' ').trim() : '');
  const key = (q, k, x) => app.fire(q, 'keydown', Object.assign({ key: k, code: k }, x || {})), near = (a, b) => Math.abs(a - b) < 1e-9;
  const sent = []; app.window.history.replaceState = (st, t, u) => { sent.push(String(u)); };     // the addresses the page writes
  const routes = ['mlc'].concat(BL.PRESETS.mlc.map(p => 'mlc-' + p.id)); let dup = [], naked = [], head = [], refs = [], tiles = [];
  BL.store.reset();
  for (const r of routes) {
    app.visit(r); app.pump(3);
    const ids = $$('#view [id]').map(e => e.id); dup = dup.concat(ids.filter((x, i) => ids.indexOf(x) !== i).map(x => r + ' ' + x));
    naked = naked.concat($$('#view .wb-stage canvas.mlc-img').filter(c => c.getAttribute('tabindex') !== '0' || !c.getAttribute('aria-label') || !$('#' + String(c.getAttribute('aria-describedby') || 'none').split(' ')[0])).map(c => r + ' ' + c.id));
    if ($$('#view h1').length !== 1 || !/MLC/.test(txt('#view h1')) || !$('#view .wb-eyebrow')) head.push(r);
    for (const e of $$('#view [aria-controls], #view [aria-labelledby], #view [aria-describedby]')) for (const a of ['aria-controls', 'aria-labelledby', 'aria-describedby']) for (const id of String(e.getAttribute(a) || '').split(' ').filter(Boolean)) if (!app.document.getElementById(id)) refs.push(r + ' ' + a + ' ' + id);
    if (!/own/.test(r)) for (const t of $$('#mlc-tiles .ui-tile')) if (!/\S/.test((t.querySelector('.sub, .ui-tile-sub') || { textContent: '' }).textContent)) tiles.push(r + ' ' + t.textContent.slice(0, 30));
  }
  ok(!dup.length, 'every page: no id twice (mlc-limits was)', dup.slice(0, 4).join('; ')); ok(!naked.length, 'every page: every picture is a Tab stop with a name and a description', naked.slice(0, 4).join('; '));
  ok(!head.length, 'every page: one h1 with the section name, and an eyebrow', head.join()); ok(!refs.length, 'every page: no ARIA reference to a missing id', refs.slice(0, 4).join('; ')); ok(!tiles.length, 'every page: every tile of the strip keeps its sub line', tiles.slice(0, 4).join('; '));
  // the leaf editor
  BL.store.reset(); app.visit('home'); app.visit('mlc'); app.pump(3);
  const S = () => BL.mlc.ui.state, ex = M.makeArc({ ncp: 24, mod: 0.6, leafW: 0.5, rows: 10 })[5];
  ok(S().bev === null && !/Your opening/.test(txt('#mlc-bev-state')), 'leaf editor: the page opens with the example opening and moves no leaf by itself', txt('#mlc-bev-state').slice(0, 90));
  ok(/Beam/.test($('#mlc-bev').getAttribute('aria-label')) && /Left and Right move the leaf/.test($('#mlc-bev').getAttribute('aria-label')) && /Leaf pair 5 of 10, bank A/.test(txt('#mlc-bev-state')), 'leaf editor: its name lists the keys and its description says the state');
  key('#mlc-bev', 'ArrowLeft'); ok(near(S().bev.a[4], Math.round((ex.a[4] - 0.1) * 10) / 10) && S().bev.b.every((v, i) => near(v, ex.b[i])), 'leaf editor: Left moves the chosen leaf by 1 mm and no other', ex.a[4].toFixed(2) + ' to ' + S().bev.a[4]);
  key('#mlc-bev', 'b'); key('#mlc-bev', 'ArrowDown'); const b0 = S().bev.b[5]; key('#mlc-bev', 'ArrowRight', { shiftKey: true });
  ok(near(S().bev.b[5], Math.round((Math.max(b0, S().bev.a[5]) + 1) * 10) / 10) && /Leaf pair 6 of 10, bank B/.test(txt('#mlc-bev-state')), 'leaf editor: B, Down and Shift with Right move bank B of the next pair by 1 cm', b0.toFixed(2) + ' to ' + S().bev.b[5]);
  for (let i = 0; i < 30; i++) key('#mlc-bev', 'ArrowLeft', { shiftKey: true });
  ok(near(S().bev.b[5], S().bev.a[5]), 'leaf editor: a leaf stops at its partner');
  const before = JSON.stringify(S().bev), at = { button: 0, clientX: 300, clientY: 200, pointerId: 1 }; app.fire('#mlc-bev', 'pointerdown', at); app.fire('#mlc-bev', 'pointerup', at);
  ok(JSON.stringify(S().bev) !== before, 'leaf editor: a click alone sets a leaf (no drag needed)');
  const mine = JSON.stringify(S().bev); app.visit('home'); app.visit('mlc'); ok(JSON.stringify(S().bev) === mine, 'the opening is kept when the page is left and opened again');
  app.click('#mlc-bev-reset'); ok(S().bev === null, 'leaf editor: Example opening puts the example back');
  key('#mlc-bev', 'End'); ok(/Leaf pair 10 of 10/.test(txt('#mlc-bev-state')), 'leaf editor: End goes to the last pair'); key('#mlc-bev', 'Home'); ok(/Leaf pair 1 of 10/.test(txt('#mlc-bev-state')) && /Home and End/.test($('#mlc-bev').getAttribute('aria-label')), 'leaf editor: Home goes to the first, and its name lists both keys');
  // a finger on the picture: a scroll and a tap move no leaf, a sideways drag does, and what the browser takes back is undone
  { app.visit('home'); BL.store.reset(); app.visit('mlc'); app.pump(3); const v = BL.mlc.view, x0 = v.x + v.half * v.k + 3, y0 = v.y + 2.5 * v.rh, t = (type, x, y) => app.fire('#mlc-bev', type, { button: 0, pointerType: 'touch', pointerId: 7, isPrimary: true, clientX: x, clientY: y }), same = [];
    t('pointerdown', x0, y0); same.push(S().bev === null); t('pointermove', x0 + 4, y0 - 60); t('pointercancel', 0, 0); same.push(S().bev === null);
    t('pointerdown', x0, y0); t('pointermove', x0 + 9, y0 - 80); t('pointerup', x0 + 9, y0 - 90); same.push(S().bev === null); t('pointerdown', x0, y0); t('pointerup', x0, y0); same.push(S().bev === null && /Leaf pair 3 of 10/.test(txt('#mlc-bev-state')));
    ok(same.every(Boolean), 'leaf editor, touch: a scroll moves no leaf, and a tap only chooses one', same.join());
    t('pointerdown', x0, y0); t('pointermove', x0 + 20, y0 + 3); const live = S().bev !== null; t('pointercancel', 0, 0); ok(live && S().bev === null, 'leaf editor, touch: a drag the browser takes back is undone');
    t('pointerdown', x0, y0); t('pointermove', x0 + 20, y0); t('pointerup', x0 + 30, y0); ok(!!S().bev && [S().bev.a[2], S().bev.b[2]].some(q => near(q, Math.round((33 / v.k) * 10) / 10)), 'leaf editor, touch: a sideways drag moves the leaf to the finger', S().bev && S().bev.a[2] + ' ' + S().bev.b[2]);
    app.visit('home'); BL.store.set('mlc', { bev: { w: 0.5, a: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] } }); const n0 = app.errors.length; let threw = ''; try { app.visit('mlc'); app.pump(3); } catch (e) { threw = String(e); } ok(!threw && app.errors.length === n0 && S().bev === null, 'a damaged opening in the store does not stop the page', threw); }
  // the leaf speed of the arcs reads the same on the other pages
  { BL.store.reset(); app.visit('home'); app.visit('mlc-vmat'); app.input('#mlc-vleaf', '0.2'); app.click('#mlc-tab-seq'); ok($('#mlc-vleaf').value === '0.2' && near(S().mach.leafMax, 0.2), 'a leaf speed of 0.2 cm/s shows as that on every page', $('#mlc-vleaf').value); }
  // the number of beams changed while the trade-off curve is on its way
  { BL.store.reset(); app.visit('home'); app.visit('mlc-inverse'); app.pump(3); const CH = BL.Chart.prototype.set, pts = []; BL.Chart.prototype.set = function (o) { if (/^Trade-off/.test(o.label || '') && o.series[0]) { pts.length = 0; pts.push(...o.series[0].pts); } return CH.apply(this, arguments); };
    app.click('#mlc-trade'); await app.until(() => /\(3 of 8/.test(txt('#mlc-inv-note')), 60000).catch(() => {}); app.input('#mlc-nb', '9'); await app.until(() => /8 of 8/.test(txt('#mlc-inv-note')), 90000).catch(() => {});
    BL.Chart.prototype.set = CH; ok(pts.length === 8 && pts.every(q => q.every(Number.isFinite)), 'the trade-off curve starts again for another number of beams, every point a number', pts.length + ' ' + JSON.stringify(pts.slice(-1))); BL.store.reset(); app.visit('home'); app.visit('mlc'); app.pump(3); }
  // the beam's-eye view has one scale in both directions, and the whole opening is in it
  { const off = []; for (const [w, h, n, lw, reach, jaw] of [[300, 260, 10, 0.5, 1.8, 6], [440, 130, 10, 0.5, 1.8, 6], [440, 130, 10, 1, 1.8, 6], [640, 460, 10, 0.25, 6, 6], [1100, 600, 10, 0.5, 9.5, 10], [250, 200, 10, 1, 4, 6]]) { const v = BL.mlc.bevScale(w, h, n, lw, reach, jaw); if (!(v.k > 0 && n * lw * v.k <= h + 1e-9 && 2 * v.half * v.k <= w + 1e-9 && v.half >= Math.min(11, reach) - 1e-9 && v.half <= 11)) off.push(JSON.stringify([w, h, v])); }
    app.visit('home'); app.visit('mlc'); app.pump(3); const V = BL.mlc.view; ok(!off.length && V.id === 'mlc-bev' && near(V.rh, V.leafW * V.k), 'the beam’s-eye view is to one scale: a leaf is as high as its width at the scale of its travel', off.join(' ') || V.rh.toFixed(2) + ' px for ' + V.leafW + ' cm at ' + V.k.toFixed(2) + ' px/cm'); }
  // the switch between the panes has short names
  { const names = {}; for (const r of ['mlc', 'mlc-vmat', 'mlc-verify']) { app.visit(r); app.pump(3); names[r] = $$('#mlc-pane-switch button, #mlc-pane-switch [role="radio"]').map(b => b.textContent.trim()).filter((x, i, l) => l.indexOf(x) === i); } ok(Object.keys(names).every(r => names[r].length > 1 && names[r].every(t => t.length <= 10)), 'the pane switch: every name is short', JSON.stringify(names)); }
  // a control that builds its page again still marks the set-up as changed
  { const seen = []; BL.store.reset(); for (const [route, q] of [['mlc-inverse', '#mlc-case-two'], ['mlc-leaf', '#mlc-leafw-1'], ['mlc-sliding', '#mlc-pattern-wedge'], ['mlc-verify', '#mlc-err-stuck'], ['mlc-gap', '#mlc-beam-x10']]) { app.visit('home'); app.visit(route); app.pump(8); let on = null; const c = BL.ui.workbenchNow().wb.chips, f = c.setChanged; c.setChanged = v => { on = v; return f.call(c, v); }; BL.ui.workbenchNow().snapNow(); app.fire(q, 'pointerdown', { button: 0 }); app.click(q); app.pump(8); if (on !== true) seen.push(route); }
    ok(!seen.length, 'a choice that builds the page again marks the set-up as changed', seen.join()); BL.store.reset(); app.visit('home'); app.visit('mlc'); app.pump(3); }
  // topics and the address
  app.click('#mlc-tab-ver'); ok(app.window.location.hash === '#mlc' || /verify/.test(app.window.location.hash), 'a topic keeps the address in step', app.window.location.hash);
  app.visit('mlc-gap'); app.input('#mlc-gapd', '0.27'); app.click('#mlc-tab-seq'); ok(sent[sent.length - 1] === '#mlc-sliding', 'a topic picked from the row writes its address', sent[sent.length - 1]);
  app.click('#mlc-tab-dose'); ok(near(S().dose.gapErr, 0.27), 'and keeps the values');
  // a page chosen in the dock is a set-up of its own: opened with nothing changed it has its Reset, and a change marks it
  { const seen = () => { const c = $('.setup-changed'), r = $('[id$="-setup-reset"]'); return [!!r && !r.hidden, !!c && !c.hidden].join(); }, was = history.state; history.state = { bl: 99 };
    app.visit('mlc-leaf'); app.pump(8); app.fire('#mlc-mode-tongue', 'pointerdown', {}); app.click('#mlc-mode-tongue'); app.pump(8); const a = seen(), v = $('#mlc-endr').value; app.fire('#mlc-endr', 'keydown', { key: '1' }); app.input('#mlc-endr', '12'); app.pump(6); const b = seen(); app.click('#mlc-setup-reset'); app.pump(20); history.state = was;
    ok(a === 'true,false' && b === 'true,true' && $('#mlc-endr').value === v, 'a page chosen in the dock offers Reset set-up, a change marks it, and Reset puts it back', [a, b, v, $('#mlc-endr').value].join(' ')); }
  app.visit('mlc-nonsense'); ok(/nonsense/.test(txt('#view')), 'an unknown set-up is said'); app.visit('home');
  ok(app.errors.length === 0, 'the frame checks leave no error', app.errors.map(e => String(e.error)).slice(0, 3).join(' | '));
}
console.log(bad ? bad + ' check(s) FAILED' : 'all checks passed');
process.exit(bad ? 1 : 0);
